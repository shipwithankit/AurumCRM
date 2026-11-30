// ---------- chatbot flows: list ----------
const NT = {
  start: ["Start", "#1f8f5f"], message: ["Send messages", "#2d98da"], ask: ["Ask a question", "#8854d0"], menu: ["Menu", "#8854d0"], ai: ["AI reply", "#c2478d"],
  condition: ["Condition", "#e08e0b"], hours: ["Business hours", "#e08e0b"], split: ["Random split", "#e08e0b"], delay: ["Wait", "#6b7278"],
  contact: ["Update contact", "#0fb9b1"], label: ["WhatsApp label", "#0fb9b1"], group: ["Add to group", "#0fb9b1"], http: ["HTTP request", "#4b7bec"],
  handoff: ["Hand over to me", "#d64545"], goto: ["Go to flow", "#6b7278"], end: ["End", "#6b7278"],
};
function ports(n) {
  const d = n.data || {};
  switch (n.type) {
    case "ask": return [["out", "Answered"], ["timeout", "No answer"]];
    case "menu": return [...(d.options || []).filter(Boolean).map((o, i) => ["o" + i, `${i + 1}. ${o}`]), ["other", "Something else"], ["timeout", "No answer"]];
    case "condition": return [["yes", "Yes"], ["no", "No"]];
    case "hours": return [["open", "Open"], ["closed", "Closed"]];
    case "split": return [["a", `A (${d.percent || 50}%)`], ["b", `B (${100 - (d.percent || 50)}%)`]];
    case "http": return [["ok", "Worked"], ["error", "Failed"]];
    case "ai": return [["out", "Answered"], ["handoff", "Not sure or failed"]];
    case "handoff": case "goto": case "end": return [];
    default: return [["out", "Next"]];
  }
}
const newFlow = (name) => ({ id: uid(), name, enabled: false, trigger: { match: "contains", words: [] }, nodes: [{ id: "n1", type: "start", x: 40, y: 120, data: {} }], edges: [], createdAt: Date.now() });
function sampleFlow() {
  const f = newFlow("Website enquiry");
  f.trigger = { match: "contains", words: ["website", "web design", "site banwani"] };
  const N = (id, type, x, y, data) => ({ id, type, x, y, data }), E = (from, port, to) => ({ from, port, to });
  const tag = D.conf.tags[0]?.name || "", stage = D.conf.stages.find((s) => s.id === "interested")?.id || D.conf.stages[0].id;
  f.nodes = [
    N("n1", "start", 40, 140, {}), N("n2", "ask", 300, 60, { text: "{greeting}! Thanks for asking about a website. May I know your name?", save: "name", asName: true, timeout: 720 }),
    N("n3", "menu", 570, 60, { text: "Nice to meet you, {name}! What do you need?", options: ["New website", "Redesign", "Talk to someone"], save: "need", timeout: 720 }),
    N("n4", "ask", 860, 20, { text: "What is your approximate budget in rupees?", save: "budget", check: "number", retry: "Please send a number, for example 15000.", timeout: 720 }),
    N("n5", "contact", 1140, 20, { addTag: tag, stage, deal: "{budget}", note: "Needs: {need}. Budget: {budget}" }), N("n6", "message", 1410, 20, { msgs: [{ type: "text", text: "Perfect, {name}. I have noted: {need}, budget ₹{budget}. I will call you shortly!" }] }),
    N("n7", "handoff", 1680, 20, { note: "New website lead" }), N("n8", "handoff", 860, 300, { note: "Wants to talk" }),
  ];
  f.edges = [E("n1", "out", "n2"), E("n2", "out", "n3"), E("n3", "o0", "n4"), E("n3", "o1", "n4"), E("n3", "o2", "n8"), E("n3", "other", "n8"), E("n4", "out", "n5"), E("n5", "out", "n6"), E("n6", "out", "n7")];
  return f;
}
function flowsPage(m) {
  const make = (f) => act(async () => { await put(PREFIX.flow + f.id, f); await load(); location.hash = "#flow/" + f.id; });
  const imp = act(async () => { const file = await pickFile(".json"); if (!file) return; let d; try { d = JSON.parse(await file.text()); } catch { throw new Error("This file is not valid"); } if (d.app !== "wp-crm-flow" || !Array.isArray(d.flow?.nodes) || d.flow.nodes.some((n) => !NT[n.type])) throw new Error("This is not a flow file"); for (const [id, v] of Object.entries(d.files || {})) if (v) await put(PREFIX.file + id, v); const names = new Set(D.conf.tags.map((t) => t.name)), fresh = [...new Set(d.flow.nodes.flatMap((n) => [n.data?.addTag, n.data?.removeTag, n.type === "condition" && n.data?.what === "tag" ? n.data.value : ""]))].filter((t) => t && !names.has(t));
    if (fresh.length) { D.conf.tags = [...D.conf.tags, ...fresh.map((name, i) => ({ name, color: TAG_COLORS[(D.conf.tags.length + i) % TAG_COLORS.length] }))]; await patch("cfg", { tags: D.conf.tags }); }
    for (const n of d.flow.nodes) { if (n.data?.stage && !D.conf.stages.some((s) => s.id === n.data.stage)) n.data.stage = ""; if (n.data?.field && !D.conf.fields.some((x) => x.id === n.data.field)) n.data.field = ""; }
    await make({ ...d.flow, id: uid(), enabled: false, createdAt: Date.now() })(); });
  m.append(head("Chatbot flows", h("button", { onclick: imp }, "Import"), h("button", { onclick: make(sampleFlow()) }, "Add sample flow"), h("button", { class: "p", onclick: make(newFlow("New flow")) }, "New flow")), botCard());
  if (!D.flows.length) return m.append(empty("Build conversations that ask questions, branch on answers, call AI, and update your CRM.", h("button", { class: "p", onclick: make(sampleFlow()) }, "Start from a sample")));
  m.append(...D.flows.map((f) => { const t = f.trigger || {}, running = D.runs.filter((r) => r.flowId === f.id && ["waiting", "delayed", "running"].includes(r.status)).length;
    return h("div", { class: "card" }, h("div", { class: "row" }, h("b", { class: "grow" }, f.name), h("label", { class: "row sm" }, h("input", { type: "checkbox", class: "sw", checked: f.enabled, onchange: act(async (e) => { const p = e.target.checked ? flowProblem(f) : ""; if (p) { e.target.checked = false; throw new Error(p); } await patch(PREFIX.flow + f.id, { enabled: e.target.checked }); await refresh(); }) }), "On")),
      h("div", { class: "mut sm" }, t.match === "manual" ? "Started by you" : MATCH.find((x) => x[0] === t.match)?.[1] + (["welcome", "any"].includes(t.match) ? "" : ": " + (t.words || []).join(", "))), h("div", { class: "mut sm" }, `${f.nodes.length} steps · ${f.started || 0} started · ${f.finished || 0} finished · ${running} in progress`), f.lastError ? h("div", { class: "bad sm" }, "Last stop: " + f.lastError) : null,
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "p", onclick: () => { location.hash = "#flow/" + f.id; } }, "Open builder"), h("button", { onclick: make({ ...structuredClone(f), id: uid(), name: f.name + " copy", enabled: false, started: 0, finished: 0 }) }, "Duplicate"), h("button", { onclick: act(async () => { const files = {}; for (const n of f.nodes) for (const x of n.data?.msgs || []) if (x.fileId) files[x.fileId] = await get(PREFIX.file + x.fileId); download(`flow-${f.name}.json`, JSON.stringify({ app: "wp-crm-flow", flow: f, files }), "application/json"); }) }, "Export"), h("button", { class: "g d", onclick: () => confirmDo(`Delete the flow "${f.name}"?`, "Delete", async () => { await del(PREFIX.flow + f.id); await load(); }) }, "Delete"))); }));
}
function flowProblem(f) {
  if (!["welcome", "any", "manual"].includes(f.trigger?.match) && !(f.trigger?.words || []).length) return "Click the Start step and add at least one keyword";
  const s = f.nodes.find((n) => n.type === "start");
  if (!s || !f.edges.some((e) => e.from === s.id)) return "Connect the Start step to another step";
  for (const n of f.nodes) {
    const d = n.data || {}, nm = NT[n.type][0];
    if (n.type === "message") { const p = msgProblem(d.msgs || []); if (p) return `${nm}: ${p}`; }
    if (n.type === "ask" && !d.text) return nm + ": write the question";
    if (n.type === "menu" && (!d.text || (d.options || []).filter(Boolean).length < 2)) return nm + ": add a question and at least two options";
    if (n.type === "http") { try { new URL(String(d.url).replace(/\{[^}]*\}/g, "x")); } catch { return nm + ": enter a full address"; } }
    if (n.type === "goto" && !D.flows.some((x) => x.id === d.flow)) return nm + ": choose a flow";
    if (n.type === "label" && !d.label) return nm + ": choose a label";
    if (n.type === "group" && !d.group) return nm + ": choose a group";
  }
  return "";
}
function nodeText(n) {
  const d = n.data || {};
  switch (n.type) {
    case "start": return builder ? triggerText(builder.f) : "";
    case "message": return (d.msgs || []).map(msgText).join("\n") || "Nothing to send yet";
    case "ask": case "menu": return d.text || "Write the question";
    case "ai": return d.prompt || "Answers from your business information";
    case "condition": return { text: "Reply", var: "{" + (d.var || "?") + "}", tag: "Has tag", stage: "Stage is", saved: "Saved in my phone" }[d.what || "text"] + (["text", "var"].includes(d.what || "text") ? " " + (OPS.find((o) => o[0] === (d.op || "contains"))[1]) : "") + " " + (d.what === "stage" ? D.conf.stages.find((s) => s.id === d.value)?.name || "" : d.value || "");
    case "hours": return `${d.start ?? 10}:00 to ${d.end ?? 19}:00`;
    case "delay": return `${d.value || 1} ${({ s: "seconds", m: "minutes", h: "hours", d: "days" })[d.unit || "s"]}`;
    case "contact": return [d.addTag && "Tag " + d.addTag, d.removeTag && "Remove " + d.removeTag, d.stage && D.conf.stages.find((s) => s.id === d.stage)?.name, d.field && "Set " + D.conf.fields.find((x) => x.id === d.field)?.name, d.deal && "Value " + d.deal, d.note && "Note"].filter(Boolean).join(", ") || "Nothing chosen";
    case "http": return (d.method || "GET") + " " + (d.url || "");
    case "handoff": return d.note || "Notifies you and pauses the bot";
    case "goto": return D.flows.find((x) => x.id === d.flow)?.name || "Choose a flow";
    case "label": return (d.op === "remove" ? "Remove " : "Add ") + (d.labelName || "a label");
    case "group": return d.groupName || "Choose a group";
    default: return "";
  }
}
const triggerText = (f) => f.trigger.match === "manual" ? "Started by you" : f.trigger.match === "welcome" ? "First message from someone new" : f.trigger.match === "any" ? "Any other message" : (f.trigger.words || []).join(", ") || "Add keywords";
const OPS = [["contains", "contains"], ["equals", "is exactly"], ["starts", "starts with"], ["more", "is more than"], ["less", "is less than"], ["empty", "is empty"]];

// ---------- builder ----------
let builder = null;
function flowBuilder(m, id) {
  const src = D.flows.find((x) => x.id === id);
  if (!src) { builder = null; return m.append(empty("This flow was deleted.", h("a", { href: "#flows" }, "Back to flows"))); }
  const f = structuredClone(src), S = { x: 20, y: 20, z: 1, sel: "n1", dirty: false };
  builder = { id, f, get dirty() { return S.dirty; } };
  const canvas = h("div", { class: "wf" }), world = h("div", { class: "world" }), side = h("aside", { class: "insp" }), note = h("span", { class: "mut sm", role: "status" });
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "edges");
  world.append(svg); canvas.append(world);
  const touch = () => { S.dirty = true; note.textContent = "Unsaved changes"; };
  const nextId = () => "n" + (Math.max(0, ...f.nodes.map((n) => Number(n.id.slice(1)) || 0)) + 1);
  const view = () => { world.style.transform = `translate(${S.x}px,${S.y}px) scale(${S.z})`; canvas.style.backgroundPosition = `${S.x}px ${S.y}px`; };
  const toWorld = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - S.x) / S.z, y: (e.clientY - r.top - S.y) / S.z }; };

  function addNode(type, at) {
    const r = canvas.getBoundingClientRect(), p = at || { x: (r.width / 2 - S.x) / S.z - 105, y: (r.height / 3 - S.y) / S.z };
    const n = { id: nextId(), type, x: Math.round(p.x), y: Math.round(p.y), data: type === "message" ? { msgs: [{ type: "text", text: "" }] } : type === "menu" ? { options: ["", ""] } : {} };
    f.nodes.push(n); S.sel = n.id; touch(); draw(); inspect();
    return n;
  }
  function removeNode(n) {
    if (n.type === "start") return toast("Every flow needs its Start step");
    f.nodes = f.nodes.filter((x) => x !== n); f.edges = f.edges.filter((e) => e.from !== n.id && e.to !== n.id); S.sel = "n1"; touch(); draw(); inspect();
  }
  function draw() {
    for (const el of world.querySelectorAll(".node")) el.remove();
    for (const n of f.nodes) {
      const ps = ports(n);
      const el = h("div", { class: "node" + (S.sel === n.id ? " sel" : ""), style: `left:${n.x}px;top:${n.y}px;--c:${NT[n.type][1]}`, "data-id": n.id, tabindex: 0, onkeydown: (e) => { if (e.target === el && (e.key === "Delete" || e.key === "Backspace")) removeNode(n); if (e.target === el && e.key === "Enter") { S.sel = n.id; mark(); inspect(); } } },
        n.type === "start" ? null : h("span", { class: "in" }), h("header", {}, NT[n.type][0]), h("div", { class: "nt" }, nodeText(n).slice(0, 130)),
        ps.map(([p, label]) => h("div", { class: "port" }, h("span", {}, label), h("span", { class: "out", "data-port": p, title: "Drag to the next step" }))));
      el.addEventListener("pointerdown", (e) => e.target.classList.contains("out") ? wire(e, n, e.target.dataset.port) : drag(e, n, el));
      world.append(el);
    }
    edges();
  }
  const mark = () => { for (const el of world.querySelectorAll(".node")) el.classList.toggle("sel", el.dataset.id === S.sel); };
  function anchor(id, port) {
    const el = world.querySelector(`.node[data-id="${id}"]`), n = f.nodes.find((x) => x.id === id);
    if (!el) return null;
    if (!port) return { x: n.x, y: n.y + 18 };
    const o = [...el.querySelectorAll(".out")].find((x) => x.dataset.port === port);
    const row = o?.parentElement;
    return o ? { x: n.x + el.offsetWidth, y: n.y + row.offsetTop + row.offsetHeight / 2 } : null;
  }
  const curve = (a, b) => { const d = Math.max(40, Math.abs(b.x - a.x) / 2); return `M${a.x} ${a.y} C${a.x + d} ${a.y} ${b.x - d} ${b.y} ${b.x} ${b.y}`; };
  function path(dv, cls) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", dv); p.setAttribute("class", cls); return p; }
  function edges() {
    svg.replaceChildren();
    f.edges = f.edges.filter((e) => { const n = f.nodes.find((x) => x.id === e.from); return n && f.nodes.some((x) => x.id === e.to) && ports(n).some(([p]) => p === e.port); });
    for (const e of f.edges) {
      const a = anchor(e.from, e.port), b = anchor(e.to);
      if (!a || !b) continue;
      const hit = path(curve(a, b), "hit");
      hit.append(Object.assign(document.createElementNS(NS, "title"), { textContent: "Click to remove this connection" }));
      hit.addEventListener("click", () => { f.edges = f.edges.filter((x) => x !== e); touch(); edges(); });
      svg.append(path(curve(a, b), "edge"), hit);
    }
  }
  function drag(e, n, el) {
    if (e.button) return;
    e.stopPropagation();
    S.sel = n.id; mark(); inspect();
    const p0 = toWorld(e), x0 = n.x, y0 = n.y;
    const mv = (ev) => { const p = toWorld(ev); n.x = Math.round(x0 + p.x - p0.x); n.y = Math.round(y0 + p.y - p0.y); el.style.left = n.x + "px"; el.style.top = n.y + "px"; if (n.x !== x0 || n.y !== y0) touch(); edges(); };
    listen(mv);
  }
  function wire(e, n, port) {
    e.stopPropagation(); e.preventDefault();
    const a = anchor(n.id, port), tmp = path("", "edge tmp");
    svg.append(tmp);
    listen((ev) => tmp.setAttribute("d", curve(a, toWorld(ev))), (ev) => {
      tmp.remove();
      const over = document.elementFromPoint(ev.clientX, ev.clientY), t = over?.closest?.(".node");
      if (t && t.dataset.id !== n.id && f.nodes.find((x) => x.id === t.dataset.id)?.type !== "start") connect(n, port, t.dataset.id);
      else if (!t && over && canvas.contains(over)) quickAdd(n, port, toWorld(ev));
    });
  }
  function connect(n, port, to) { f.edges = f.edges.filter((x) => !(x.from === n.id && x.port === port)); f.edges.push({ from: n.id, port, to }); touch(); edges(); }
  function quickAdd(n, port, at) {
    const d = modalOver("Add the next step", h("div", { class: "chips" }, Object.entries(NT).filter(([t]) => t !== "start").map(([t, [l, c]]) => h("button", { class: "chip pick", style: `--c:${c}`, onclick: () => { d.close(); const k = addNode(t, { x: at.x, y: at.y - 18 }); connect(n, port, k.id); } }, l))));
  }
  function listen(mv, up) {
    const end = (ev) => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", end); up?.(ev); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", end);
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (e.target !== canvas && e.target !== world && e.target !== svg) return;
    const x0 = e.clientX - S.x, y0 = e.clientY - S.y;
    listen((ev) => { S.x = ev.clientX - x0; S.y = ev.clientY - y0; view(); });
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!e.ctrlKey) { S.x -= e.shiftKey ? e.deltaY : e.deltaX; S.y -= e.shiftKey ? 0 : e.deltaY; return view(); }
    zoom(e.deltaY < 0 ? 1.1 : 0.9, e);
  }, { passive: false });
  function zoom(k, e) { const r = canvas.getBoundingClientRect(), cx = e ? e.clientX - r.left : r.width / 2, cy = e ? e.clientY - r.top : r.height / 2, z = Math.min(1.6, Math.max(0.3, S.z * k)); S.x = cx - ((cx - S.x) * z) / S.z; S.y = cy - ((cy - S.y) * z) / S.z; S.z = z; view(); }

  // ----- settings for the selected step
  function inspect() {
    const n = f.nodes.find((x) => x.id === S.sel);
    side.replaceChildren();
    if (!n) return;
    const d = (n.data = n.data || {});
    const set = (k, v, re) => { d[k] = v; touch(); refreshNode(n); if (re) inspect(); };
    const I = (k, ph, x = {}) => h("input", { value: d[k] ?? "", placeholder: ph, oninput: (e) => set(k, x.type === "number" ? Number(e.target.value) : e.target.value), ...x });
    const T = (k, ph) => textBox(d[k], ph, (v) => set(k, v), vars);
    const Sel = (k, o, dv, re) => h("select", { onchange: (e) => set(k, e.target.value, re) }, opts(o, d[k] ?? dv));
    const C = (k, l, dv) => h("label", { class: "row sm fld" }, h("input", { type: "checkbox", checked: d[k] ?? dv ?? false, onchange: (e) => set(k, e.target.checked) }), l);
    const own = f.nodes.map((x) => x.data?.save).filter(Boolean).map((x) => x.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    const vars = [...new Set(["first_name", "name", "greeting", "last_message", ...own, ...VARS().slice(5)])];
    const tagO = [["", "None"], ...D.conf.tags.map((t) => [t.name, t.name])], fieldO = [["", "None"], ...D.conf.fields.map((x) => [x.id, x.name])];
    const waPick = (op, k, label) => { const sel = h("select", {}, opts([[d[k] || "", d[label] || "Loading…"]], d[k] || "")); wa(op).then((l) => { sel.replaceChildren(...opts([["", "Choose"], ...l.map((x) => [x.id || x.waId, x.name])], d[k] || "")); sel.value = d[k] || ""; }).catch((e) => sel.replaceChildren(h("option", {}, e.message))); sel.addEventListener("change", () => { d[label] = sel.selectedOptions[0].textContent; set(k, sel.value); }); return sel; };
    const body = {
      start: () => { const t = f.trigger; const w = h("input", { value: (t.words || []).join(", "), placeholder: "price, website", oninput: (e) => { t.words = e.target.value.split(",").map((x) => x.trim()).filter(Boolean); touch(); refreshNode(n); } }); return [fld("Start when", h("select", { onchange: (e) => { t.match = e.target.value; touch(); refreshNode(n); inspect(); } }, opts([...MATCH, ["manual", "I start it from a chat"]], t.match))), ["welcome", "any", "manual"].includes(t.match) ? null : fld("Keywords, separated by commas", w)]; },
      message: () => { const ed = msgEditor(d.msgs, { vars, onchange: () => { d.msgs = ed.value; touch(); refreshNode(n); } }); return [ed.el, C("random", "Send only one of these, at random")]; },
      ask: () => [fld("Question", T("text", "What is your name?")), fld("Save the answer as", I("save", "name")), fld("Also save to contact field", Sel("field", fieldO, "")), C("asName", "Use as the contact's name"), fld("Answer must be", Sel("check", [["", "Anything"], ["number", "A number"], ["email", "An email"], ["phone", "A phone number"]], "")), fld("If the answer is not valid", I("retry", "Please send that again.")), fld("Wait for a reply (minutes)", I("timeout", "1440", { type: "number", min: 1 }))],
      menu: () => [fld("Question", T("text", "What do you need?")), fld("Options, one per line", h("textarea", { style: "min-height:110px", value: (d.options || []).join("\n"), oninput: (e) => set("options", e.target.value.split("\n").slice(0, 10)) })), C("poll", "Show as a WhatsApp poll"), fld("Save the choice as", I("save", "choice")), fld("If the reply is not an option", I("retry", "Please reply with a number.")), fld("Wait for a reply (minutes)", I("timeout", "1440", { type: "number", min: 1 })), hint("Connect “Something else” to handle other replies yourself.")],
      ai: () => [fld("Instructions for this step", T("prompt", "Answer the question, then ask for their city.")), C("send", "Send the answer to the customer", true), fld("Save the answer as", I("save", "ai_answer")), hint("Uses the provider and business information from the AI page.")],
      condition: () => [fld("Check", Sel("what", [["text", "The last reply"], ["var", "A saved answer"], ["tag", "Contact has a tag"], ["stage", "Contact is in a stage"], ["saved", "Number is in my phone contacts"]], "text", true)), d.what === "var" ? fld("Saved answer", I("var", "budget")) : null, ["tag", "stage", "saved"].includes(d.what) ? null : fld("Test", Sel("op", OPS, "contains")), d.what === "tag" ? fld("Tag", Sel("value", tagO, "")) : d.what === "stage" ? fld("Stage", Sel("value", [["", "Choose"], ...D.conf.stages.map((s) => [s.id, s.name])], "")) : d.what === "saved" ? null : fld("Value, commas mean or", I("value", "yes, haan, ok"))],
      hours: () => [h("div", { class: "grid" }, fld("From hour", I("start", "10", { type: "number", min: 0, max: 23 })), fld("Until hour", I("end", "19", { type: "number", min: 1, max: 24 }))), h("div", { class: "fld" }, h("span", { class: "mut sm" }, "Open on"), (() => { const set7 = new Set(d.days || [1, 2, 3, 4, 5, 6]); return toggles(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((x, i) => [i, x]), set7, () => set("days", [...set7])); })())],
      split: () => [fld("Chance of path A (%)", I("percent", "50", { type: "number", min: 1, max: 99 }))],
      delay: () => [h("div", { class: "grid" }, fld("Wait", I("value", "1", { type: "number", min: 1 })), fld("Unit", Sel("unit", [["s", "seconds"], ["m", "minutes"], ["h", "hours"], ["d", "days"]], "s")))],
      contact: () => [fld("Add tag", Sel("addTag", tagO, "")), fld("Remove tag", Sel("removeTag", tagO, "")), fld("Move to stage", Sel("stage", [["", "No change"], ...D.conf.stages.map((s) => [s.id, s.name])], "")), fld("Set field", Sel("field", fieldO, "", true)), d.field ? fld("Field value", I("fieldValue", "{city}")) : null, fld("Deal value", I("deal", "{budget}")), fld("Add note", T("note", "Needs: {need}"))],
      label: () => [fld("Action", Sel("op", [["add", "Add label"], ["remove", "Remove label"]], "add")), fld("Label", waPick("labels", "label", "labelName")), hint("Labels need WhatsApp Business.")],
      group: () => [fld("Group", waPick("groups", "group", "groupName")), hint("You must be an admin. Only add people who asked to join.")],
      http: () => [fld("Method", Sel("method", [["GET", "GET"], ["POST", "POST"], ["PUT", "PUT"], ["PATCH", "PATCH"]], "GET", true)), fld("Address", I("url", "https://example.com/api?name={name}")), fld("Headers, one per line", h("textarea", { style: "min-height:60px", value: d.headers || "", placeholder: "Authorization: Bearer …", oninput: (e) => set("headers", e.target.value) })), d.method && d.method !== "GET" ? fld("JSON body", T("body", '{"name":"{name}","need":"{need}"}')) : null, fld("Save the answer as", I("save", "result")), fld("Take this part of the answer", I("path", "data.price"))],
      handoff: () => [fld("Notification text", I("note", "New lead")), fld("Pause the bot for (minutes)", I("minutes", "720", { type: "number", min: 1 }))],
      goto: () => [fld("Flow", Sel("flow", [["", "Choose"], ...D.flows.filter((x) => x.id !== f.id).map((x) => [x.id, x.name])], ""))],
      end: () => [hint("The flow stops here.")],
    }[n.type]();
    add(side, h("h2", {}, NT[n.type][0]), body, n.type === "start" ? null : h("div", { class: "row" }, h("button", { onclick: () => { const c = structuredClone(n); addNode(n.type, { x: n.x + 40, y: n.y + 60 }); const k = f.nodes.at(-1); k.data = c.data; draw(); inspect(); } }, "Duplicate"), h("button", { class: "g d", onclick: () => removeNode(n) }, "Delete step")));
  }
  function refreshNode(n) { draw(); }

  const name = h("input", { value: f.name, "aria-label": "Flow name", style: "max-width:230px;font-weight:600", oninput: (e) => { f.name = e.target.value; touch(); } });
  const on = h("input", { type: "checkbox", class: "sw", checked: f.enabled, onchange: (e) => { f.enabled = e.target.checked; touch(); } });
  const save = act(async () => {
    f.name = f.name.trim() || "Untitled flow";
    const p = flowProblem(f);
    if (p && f.enabled) { on.checked = f.enabled = false; toast(p + ". Saved as off."); }
    for (const n of f.nodes) if (n.type === "http" && n.data?.url) await askHost(String(n.data.url).replace(/\{[^}]*\}/g, "x"));
    const cur = (await get(PREFIX.flow + f.id)) || {};
    await put(PREFIX.flow + f.id, { ...cur, name: f.name, enabled: f.enabled, trigger: f.trigger, nodes: f.nodes, edges: f.edges });
    S.dirty = false; note.textContent = "Saved"; await load(); drawNav();
  });
  m.append(h("div", { class: "fb" }, h("div", { class: "row", style: "padding:10px 14px" }, h("button", { onclick: () => leave("#flows") }, "← Flows"), name, h("label", { class: "row sm" }, on, "On"), h("button", { class: "p", onclick: save }, "Save"), note, h("span", { class: "grow" }), h("button", { class: "g", "aria-label": "Zoom out", onclick: () => zoom(0.85) }, "−"), h("button", { class: "g", "aria-label": "Zoom in", onclick: () => zoom(1.18) }, "+")),
    h("div", { class: "pal" }, Object.entries(NT).filter(([t]) => t !== "start").map(([t, [l, c]]) => h("button", { class: "chip pick", style: `--c:${c}`, onclick: () => addNode(t) }, "+ " + l))),
    h("div", { class: "fbody" }, canvas, side)));
  view(); draw(); inspect();
}
function leave(to) {
  if (builder?.dirty && !confirm("Leave without saving your changes?")) return false;
  builder = null;
  location.hash = to;
  return true;
}
window.addEventListener("beforeunload", (e) => { if (builder?.dirty) e.preventDefault(); });
