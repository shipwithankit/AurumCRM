// Chatbot flow engine. One saved "run" per chat, so a flow survives the browser closing between steps.
const locks = new Map();
function lock(key, fn) {
  const p = (locks.get(key) || Promise.resolve()).then(fn, fn);
  locks.set(key, p);
  p.finally(() => { if (locks.get(key) === p) locks.delete(key); }).catch(() => {});
  return p;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flowNext = (flow, id, port) => flow.edges.find((e) => e.from === id && e.port === port)?.to || null;
const saveRun = (r) => put(PREFIX.run + r.key, { ...r, at: Date.now() });

async function startFlow(flow, info, text = "", vars = {}) {
  return lock(info.key, async () => {
    const start = flow.nodes.find((n) => n.type === "start");
    if (!start) return false;
    const run = { key: info.key, info, flowId: flow.id, flowName: flow.name, node: flowNext(flow, start.id, "out"), vars: { last_message: text, ...vars }, status: "running", startedAt: Date.now(), steps: 0 };
    await saveRun(run);
    await update(PREFIX.flow + flow.id, (f) => ({ ...f, started: (f.started || 0) + 1 }));
    return advance(run);
  });
}
async function person(run) { const c = (await get(PREFIX.contact + run.key)) || emptyContact(run.info); return { ...c, vars: { ...(c.vars || {}), ...run.vars } }; }

async function finishRun(run, status, error = "") {
  await saveRun({ ...run, status, error, node: null });
  await update(PREFIX.flow + run.flowId, (f) => ({ ...f, [status === "done" ? "finished" : "stopped"]: (f[status === "done" ? "finished" : "stopped"] || 0) + 1, lastError: error || f.lastError || "" }));
  if (status === "done") emit("flow.finished", { contact: await person(run), flow: run.flowName });
}

async function advance(run) {
  for (;;) {
    const flow = await get(PREFIX.flow + run.flowId);
    if (!flow?.enabled && !run.manual) return finishRun(run, "stopped", "The flow was turned off");
    const node = flow && flow.nodes.find((n) => n.id === run.node);
    if (!node) return finishRun(run, "done");
    if (++run.steps > 200) return finishRun(run, "stopped", "Stopped after 200 steps. Check for a loop.");
    run.status = "running";
    await saveRun(run);
    let out;
    try { out = await NODES[node.type](node.data || {}, run, node); }
    catch (e) { return finishRun(run, "stopped", `${node.type}: ${e.message}`); }
    if (out.end) return finishRun(run, out.end);
    if (out.wait) { await saveRun({ ...run, status: "waiting", resumeAt: Date.now() + out.wait }); return true; }
    if (out.delay) {
      run.node = flowNext(flow, node.id, "out");
      if (out.delay <= 15000) { await sleep(out.delay); continue; }
      await saveRun({ ...run, status: "delayed", resumeAt: Date.now() + out.delay });
      return true;
    }
    if (out.flow) { run.flowId = out.flow.id; run.flowName = out.flow.name; run.node = flowNext(out.flow, out.flow.nodes.find((n) => n.type === "start").id, "out"); continue; }
    run.node = flowNext(flow, node.id, out.port || "out");
  }
}

// A reply arrived while a flow is waiting on a question or menu.
async function flowInput(key, m) {
  return lock(key, async () => {
    const run = await get(PREFIX.run + key);
    if (!run || run.status !== "waiting") return false;
    const flow = await get(PREFIX.flow + run.flowId), node = flow?.nodes.find((n) => n.id === run.node);
    if (!node) { await finishRun(run, "stopped", "The flow was edited"); return false; }
    const conf = await cfg(), d = node.data || {}, text = String(m.text || "").trim();
    run.vars.last_message = text;
    let port = "out";
    if (node.type === "ask") {
      const bad = d.check === "number" ? !/\d/.test(text) || isNaN(Number(text.replace(/[,\s₹$]/g, ""))) : d.check === "email" ? !/^\S+@\S+\.\S+$/.test(text) : d.check === "phone" ? !cleanPhone(text, conf.countryCode) : !text;
      if (bad) {
        run.tries = (run.tries || 0) + 1;
        if (run.tries <= 3) { await sendMsgs(await person(run), [{ type: "text", text: d.retry || "Sorry, I didn't get that. Could you send it again?" }], conf, { typing: 1200 }); await saveRun(run); return true; }
      } else {
        if (d.save) run.vars[varName(d.save)] = text;
        if (d.field) await patchContact(run.info, { fields: { [d.field]: text } });
        if (d.asName) await patchContact(run.info, { name: text.slice(0, 60) });
      }
      run.tries = 0;
    } else if (node.type === "menu") {
      const list = (d.options || []).filter(Boolean), t = norm(text), num = parseInt(text, 10);
      const i = /^\d+\D?$/.test(text) && num >= 1 && num <= list.length ? num - 1 : list.findIndex((o) => norm(o) === t || (t.length > 2 && (" " + t + " ").includes(" " + norm(o) + " ")));
      port = i >= 0 ? "o" + i : "other";
      if (i >= 0 && d.save) run.vars[varName(d.save)] = list[i];
      if (i < 0 && !flowNext(flow, node.id, "other")) {
        run.tries = (run.tries || 0) + 1;
        if (run.tries <= 2) { await sendMsgs(await person(run), [{ type: "text", text: d.retry || `Please reply with a number from 1 to ${list.length}.` }], conf, { typing: 1200 }); await saveRun(run); return true; }
        const c = await person(run);
        notify("handoff:" + key, "Needs you: " + c.name, "Could not match a menu reply: " + text.slice(0, 80));
        await finishRun(run, "stopped", "No matching menu option");
        return true;
      } else run.tries = 0;
    }
    run.node = flowNext(flow, node.id, port);
    await advance(run);
    return true;
  });
}
async function runFlows() {
  for (const r of await all(PREFIX.run)) {
    if (r.status === "running" && Date.now() - (r.at || 0) > 240000 && !locks.has(r.key)) { await finishRun(r, "stopped", "Browser closed during a step"); continue; }
    if (["done", "stopped"].includes(r.status) && Date.now() - (r.at || 0) > 7 * 864e5) { await serial(() => L.remove(PREFIX.run + r.key)); continue; }
    if (!["waiting", "delayed"].includes(r.status) || r.resumeAt > Date.now() || !(await waTab())) continue;
    await lock(r.key, async () => {
      const run = await get(PREFIX.run + r.key);
      if (!run || run.resumeAt > Date.now() || !["waiting", "delayed"].includes(run.status)) return;
      if ((await get(PREFIX.contact + run.key))?.optOut) return finishRun(run, "stopped", "Opted out");
      if (run.status === "waiting") {
        const flow = await get(PREFIX.flow + run.flowId);
        run.node = flow ? flowNext(flow, run.node, "timeout") : null;
        if (!run.node) return finishRun(run, "stopped", "No reply");
      }
      await advance(run);
    });
  }
}
const varName = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
const mins = (v, d) => Math.max(1, Number(v) || d) * 60000;

const NODES = {
  start: async () => ({}),
  message: async (d, run) => { const list = msgsOf(d); await sendMsgs(await person(run), d.random && list.length ? [list[Math.floor(Math.random() * list.length)]] : list, await cfg(), { typing: 1200 }); return {}; },
  ask: async (d, run) => { await sendMsgs(await person(run), [{ type: "text", text: d.text }], await cfg(), { typing: 1200 }); return { wait: mins(d.timeout, 1440) }; },
  menu: async (d, run) => {
    const list = (d.options || []).filter(Boolean);
    const msg = d.poll ? { type: "poll", text: d.text, options: list } : { type: "text", text: d.text + "\n\n" + list.map((o, i) => `${i + 1}. ${o}`).join("\n") };
    await sendMsgs(await person(run), [msg], await cfg(), { typing: 1200 });
    return { wait: mins(d.timeout, 1440) };
  },
  condition: async (d, run) => {
    const c = await person(run), conf = await cfg(), val = norm(d.value);
    if (d.what === "tag") return { port: c.tags.some((t) => norm(t) === val) ? "yes" : "no" };
    if (d.what === "stage") return { port: c.stage === d.value ? "yes" : "no" };
    if (d.what === "saved") return { port: run.info.isMyContact ? "yes" : "no" };
    const left = norm(d.what === "var" ? run.vars[varName(d.var)] : run.vars.last_message), raw = fill(d.value, c, conf), right = norm(raw);
    const ln = parseFloat(String(d.what === "var" ? run.vars[varName(d.var)] : run.vars.last_message).replace(/[,₹$\s]/g, "")), rn = parseFloat(d.value);
    const hit = { contains: raw.split(",").map(norm).filter(Boolean).some((w) => (" " + left + " ").includes(" " + w + " ")), equals: left === right, starts: left.startsWith(right), empty: !left, more: ln > rn, less: ln < rn }[d.op || "contains"];
    return { port: hit ? "yes" : "no" };
  },
  split: async (d) => ({ port: Math.random() * 100 < (Number(d.percent) || 50) ? "a" : "b" }),
  hours: async (d) => {
    const n = new Date(), h = n.getHours(), days = d.days?.length ? d.days : [1, 2, 3, 4, 5, 6];
    return { port: days.includes(n.getDay()) && h >= Number(d.start ?? 10) && h < Number(d.end ?? 19) ? "open" : "closed" };
  },
  delay: async (d) => ({ delay: Math.max(1, Number(d.value) || 1) * ({ s: 1000, m: 60000, h: 3600000, d: 86400000 }[d.unit || "s"]) }),
  contact: async (d, run) => {
    const c = await person(run), conf = await cfg(), v = {};
    if (d.addTag) v.addTag = d.addTag;
    if (d.removeTag) v.removeTag = d.removeTag;
    if (d.stage) v.stage = d.stage;
    if (d.field) v.fields = { [d.field]: fill(d.fieldValue, c, conf) };
    if (d.note) v.addNote = fill(d.note, c, conf);
    if (d.deal) { const n = parseFloat(String(fill(d.deal, c, conf)).replace(/[^\d.]/g, "")); if (n > 0) v.value = n; }
    await patchContact(run.info, v);
    return {};
  },
  label: async (d, run) => { if (d.label) await wa("label", { id: run.info.waId, phone: run.info.phone, label: d.label, remove: d.op === "remove" }); return {}; },
  group: async (d, run) => { if (d.group) await wa("groupAdd", { group: d.group, id: run.info.waId, phone: run.info.phone }); return {}; },
  http: async (d, run) => {
    const c = await person(run), conf = await cfg(), base = new URL(String(d.url).replace(/\{[^}]*\}/g, "x"));
    const enc = { ...c, vars: Object.fromEntries(Object.entries(c.vars).map(([k, v]) => [k, encodeURIComponent(v)])) };
    const url = new URL(fill(d.url, enc, conf));
    // A customer's reply must never be able to change which server is called.
    if (url.origin !== base.origin) throw new Error("The address may not change with a variable");
    const jsonEsc = { ...c, vars: Object.fromEntries(Object.entries(c.vars).map(([k, v]) => [k, JSON.stringify(String(v)).slice(1, -1)])) };
    let headers = { "content-type": "application/json" };
    for (const line of String(d.headers || "").split("\n")) { const i = line.indexOf(":"); if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
    try {
      const r = await httpJSON(url.href, { method: d.method || "GET", headers, ...(d.method && d.method !== "GET" ? { body: fill(d.body || "{}", jsonEsc, conf) } : {}) }, 25000);
      if (d.save) run.vars[varName(d.save)] = typeof r === "object" ? String((d.path || "").split(".").filter(Boolean).reduce((o, k) => o?.[k], r) ?? JSON.stringify(r)).slice(0, 2000) : String(r).slice(0, 2000);
      return { port: "ok" };
    } catch (e) { run.vars.error = e.message; return { port: "error" }; }
  },
  ai: async (d, run) => {
    try {
      const conf = await cfg(), c = await person(run), h = await history(run.info, conf.ai.context);
      if (h.at(-1)?.role !== "user") h.push({ role: "user", content: run.vars.last_message || "Hello" });
      const out = await aiChat(conf, businessSystem(conf, c) + (d.prompt ? "\n\n## For this step\n" + fill(d.prompt, c, conf) : ""), h);
      if (!out || out.includes("[[HANDOFF]]")) return { port: "handoff" };
      if (d.save) run.vars[varName(d.save)] = out;
      if (d.send !== false) await sendMsgs(c, [{ type: "text", text: out, raw: true }], conf, { typing: 2000 });
      return { port: "out" };
    } catch (e) { run.vars.error = e.message; return { port: "handoff" }; }
  },
  handoff: async (d, run) => {
    const c = await person(run);
    await pauseBot(run.key, Number(d.minutes) || 720);
    notify("handoff:" + run.key, "Needs you: " + c.name, d.note || run.vars.last_message || "");
    emit("bot.handoff", { contact: c, text: run.vars.last_message });
    return { end: "done" };
  },
  goto: async (d) => {
    const f = d.flow && (await get(PREFIX.flow + d.flow));
    if (!f) throw new Error("The next flow was deleted");
    return { flow: f };
  },
  end: async () => ({ end: "done" }),
};
