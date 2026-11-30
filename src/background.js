importScripts("lib.js");
const { PREFIX, uid, get, all, cfg, emptyContact, fill, dayKey, cleanPhone, msgsOf } = CRM;
const L = chrome.storage.local;
const WA_URL = "https://web.whatsapp.com/*";
importScripts("ai.js", "flow.js", "auto.js");

// ---------- single writer ----------
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));
const put = (key, value) => serial(async () => { await L.set({ [key]: value }); return value; });
const patch = (key, value) => serial(async () => {
  const next = { ...(await get(key, {})), ...value };
  await L.set({ [key]: next });
  return next;
});
const update = (key, fn) => serial(async () => {
  const cur = await get(key);
  if (!cur) return null;
  const next = fn(cur);
  if (next) await L.set({ [key]: next });
  return next;
});

async function patchContact(info, value = {}) {
  const ev = [];
  const out = await serial(async () => {
    const key = PREFIX.contact + info.key;
    let cur = await get(key);
    if (!cur) {
      // Adopt a record saved before the phone number was known, or migrated from v1 by display name.
      const olds = [PREFIX.contact + (info.waId || "-"), PREFIX.contact + "name:" + info.name].filter((k) => k !== key);
      for (const k of olds) {
        const o = await get(k);
        if (!o) continue;
        cur = { ...o, id: info.key, waId: info.waId || info.key, phone: info.phone || o.phone, isGroup: !!info.isGroup };
        await L.remove(k);
        break;
      }
    }
    if (!cur) ev.push(["contact.created", {}]);
    cur = { ...emptyContact(info), ...(cur || {}) };
    const { addTag, removeTag, addNote, removeNote, fields, ...plain } = value;
    const next = { ...cur, ...plain, updatedAt: Date.now() };
    const log = [];
    if (info.waId) next.waId = info.waId;
    if (info.phone && !next.phone) next.phone = info.phone;
    if (fields) next.fields = { ...cur.fields, ...fields };
    if (addTag) next.tags = [...new Set([...next.tags, addTag])];
    if (removeTag) next.tags = next.tags.filter((t) => t !== removeTag);
    if (addNote) { next.notes = [{ id: uid(), text: addNote, at: Date.now() }, ...next.notes]; ev.push(["note.added", { note: addNote }]); }
    if (removeNote) next.notes = next.notes.filter((n) => n.id !== removeNote);
    if (plain.deals) next.value = plain.deals.filter((d) => d.status !== "lost").reduce((a, d) => a + (Number(d.value) || 0), 0);
    for (const t of next.tags) if (!cur.tags.includes(t)) { ev.push(["tag.added", { tag: t }]); log.push("Tag added: " + t); }
    for (const t of cur.tags) if (!next.tags.includes(t)) { ev.push(["tag.removed", { tag: t }]); log.push("Tag removed: " + t); }
    if (next.stage !== cur.stage) {
      next.stageAt = Date.now();
      const nm = (id) => DEFAULTS_STAGE(id);
      ev.push(["stage.changed", { from: cur.stage, to: next.stage }]);
      log.push("Stage: " + ((await nm(cur.stage)) || "none") + " to " + ((await nm(next.stage)) || "none"));
    }
    if (next.value !== cur.value) log.push("Value: " + (cur.value || 0) + " to " + (next.value || 0));
    if (next.optOut && !cur.optOut) ev.push(["contact.optout", {}]);
    if (log.length) next.history = [...log.map((text) => ({ at: Date.now(), text })), ...(cur.history || [])].slice(0, 100);
    await L.set({ [key]: next });
    return next;
  });
  for (const [name, data] of ev) emit(name, { contact: out, ...data });
  return out;
}
const DEFAULTS_STAGE = async (id) => (await cfg()).stages.find((s) => s.id === id)?.name;

// ---------- talking to the WhatsApp tab ----------
async function waTab() {
  for (const t of await chrome.tabs.query({ url: WA_URL })) {
    try { const r = await chrome.tabs.sendMessage(t.id, { type: "wa", op: "ping" }); if (r?.value?.ready) return t; } catch {}
  }
  return null;
}
async function wa(op, args) {
  const t = await waTab();
  if (!t) throw new Error("Open WhatsApp Web and wait for it to load");
  const r = await chrome.tabs.sendMessage(t.id, { type: "wa", op, args });
  if (!r || r.error) throw new Error(r?.error || "No answer from WhatsApp");
  if (op === "open") { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); }
  return r.value;
}
// Sends a list of typed messages to one chat, in order.
async function sendMsgs(c, msgs, conf, o = {}) {
  msgs = (msgs || []).filter(Boolean);
  if (!msgs.length) throw new Error("The message is empty");
  if (o.shuffle) msgs = msgs.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < msgs.length; i++) {
    const m = { ...msgs[i] };
    if (!m.raw) {
      m.text = fill(m.text, c, conf);
      if (m.name) m.name = fill(m.name, c, conf);
      if (m.options) m.options = m.options.map((x) => fill(x, c, conf));
    }
    if (o.prefix && i === 0 && ["text", "media"].includes(m.type)) m.text = o.prefix + m.text;
    if (o.suffix && i === msgs.length - 1 && ["text", "media"].includes(m.type)) m.text += o.suffix;
    if (m.type === "media" || m.type === "voice") {
      m.file = await get(PREFIX.file + m.fileId);
      if (!m.file) throw new Error("The attachment was deleted");
    } else if ((!m.type || m.type === "text") && !m.text) throw new Error("The message is empty");
    if (m.type === "contact") m.phone = cleanPhone(m.phone, conf.countryCode);
    await wa("send", { id: c.waId || c.id, phone: c.phone, msg: m, typing: o.typing });
    if (i < msgs.length - 1) { const a = Number(o.gapMin ?? 2), b = Math.max(a, Number(o.gapMax ?? 4)); await sleep(Math.min(20, a + Math.random() * (b - a)) * 1000); }
  }
  return true;
}
const notify = (id, title, message) =>
  chrome.notifications.create(id, { type: "basic", iconUrl: chrome.runtime.getURL("icons/icon.png"), title, message: message || " " });

// ---------- reminders and scheduled messages ----------
function nextRepeat(t) {
  const d = new Date(t.at), day = t.monthDay || d.getDate();
  do {
    if (t.repeat === "daily") d.setDate(d.getDate() + 1);
    else if (t.repeat === "weekly") d.setDate(d.getDate() + 7);
    else if (t.repeat === "monthly") {
      d.setDate(1);
      d.setMonth(d.getMonth() + 1);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    } else return null;
  } while (d.getTime() <= Date.now());
  return { at: d.getTime(), monthDay: day };
}
async function scheduleNext(t) {
  const n = nextRepeat(t);
  if (!n) return;
  const id = uid();
  await put(PREFIX.task + id, { ...t, ...n, id, status: "pending", error: "", claimedAt: 0, createdAt: Date.now() });
}
async function runTasks(conf) {
  const now = Date.now();
  for (const t of (await all(PREFIX.task)).sort((a, b) => a.at - b.at)) {
    const key = PREFIX.task + t.id;
    // The browser closed mid-send: never resend blindly.
    if (t.status === "sending" && now - (t.claimedAt || 0) > 180000) {
      await patch(key, { status: "unknown", error: "Browser closed while sending. Check the chat." });
      await scheduleNext(t);
      continue;
    }
    if (t.status !== "pending" || t.at - (t.kind === "appointment" ? (t.leadMin || 0) * 60000 : 0) > now) continue;
    if (t.kind !== "message") {
      await patch(key, { status: "due" });
      notify(key, (t.kind === "appointment" ? "Appointment: " : "Follow up: ") + t.name, (t.kind === "appointment" ? CRM.when(t.at) + " " : "") + (t.text || ""));
      emit("task.due", { contact: (await get(PREFIX.contact + t.key)) || { id: t.key, name: t.name }, task: t.text, time: t.at });
      await scheduleNext(t);
      continue;
    }
    if (now - t.at > conf.sendGraceMin * 60000) {
      await patch(key, { status: "missed", error: "WhatsApp Web was not open in time" });
      notify(key, "Scheduled message missed", t.name + ": WhatsApp Web was not open");
      await scheduleNext(t);
      continue;
    }
    const c = (await get(PREFIX.contact + t.key)) || { ...emptyContact({ key: t.key, waId: t.waId, name: t.name, phone: t.phone }) };
    if (c.optOut) { await patch(key, { status: "failed", error: "Contact opted out" }); continue; }
    if (!(await waTab())) continue;
    const claimed = await update(key, (x) => (x.status === "pending" ? { ...x, status: "sending", claimedAt: Date.now() } : null));
    if (!claimed) continue;
    try {
      await sendMsgs(c, msgsOf(t), conf);
      await patch(key, { status: "sent", sentAt: Date.now() });
    } catch (e) {
      await patch(key, { status: "failed", error: e.message });
      notify(key, "Scheduled message failed", t.name + ": " + e.message);
    }
    await scheduleNext(t);
  }
}

// ---------- bulk messages ----------
async function runCampaign(conf) {
  const now = Date.now();
  const running = (await all(PREFIX.camp)).filter((c) => c.status === "running").sort((a, b) => a.createdAt - b.createdAt);
  for (const c of running) {
    if (!c.recipients.some((r) => r.status === "sending" && now - (r.at || 0) > 180000)) continue;
    await update(PREFIX.camp + c.id, (x) => ({ ...x, recipients: x.recipients.map((r) => (r.status === "sending" ? { ...r, status: "unknown", error: "Browser closed while sending" } : r)) }));
  }
  const camp = running.find((c) => (c.startAt || 0) <= now);
  if (!camp || (camp.nextAt || 0) > now) return;
  const key = PREFIX.camp + camp.id;
  const hr = new Date().getHours();
  if (hr < camp.startHour || hr >= camp.endHour) return;
  const sentKey = "sent:" + dayKey();
  if ((await get(sentKey, 0)) >= conf.campaignDailyCap) return;
  if (!(await waTab())) return;

  for (;;) {
    let picked = null;
    const claim = await update(key, (x) => {
      if (x.status !== "running") return null;
      const i = x.recipients.findIndex((r) => r.status === "pending");
      if (i < 0) return { ...x, status: "done", finishedAt: Date.now() };
      picked = x.recipients[i];
      const rs = x.recipients.slice();
      rs[i] = { ...picked, status: "sending", at: Date.now() };
      return { ...x, recipients: rs };
    });
    if (!claim) return;
    if (!picked) { notify(key, "Campaign finished", camp.name); emit("campaign.finished", { campaign: camp.name }); return; }

    const settle = (v, more = () => ({})) =>
      update(key, (x) => ({ ...x, ...more(x), recipients: x.recipients.map((r) => (r.key === picked.key ? { ...r, ...v } : r)) }));
    const saved = await get(PREFIX.contact + picked.key);
    // Recipients from pasted numbers, labels or groups carry their own details and need not be in the CRM.
    const outside = !saved && (picked.phone || picked.waId);
    if (saved?.optOut || (!saved && !outside)) { await settle({ status: "skipped", error: saved ? "Opted out" : "Removed from CRM" }); continue; }
    const c = { ...(saved || emptyContact({ key: picked.key, waId: picked.waId || picked.key, phone: picked.phone, name: picked.name, isGroup: picked.isGroup })), vars: picked.vars || {} };

    const wait = (camp.minDelay + Math.random() * Math.max(0, camp.maxDelay - camp.minDelay)) * 1000;
    const done = camp.recipients.filter((r) => ["sent", "failed"].includes(r.status)).length + 1;
    const rest = camp.pauseEvery > 0 && done % camp.pauseEvery === 0 ? (camp.pauseSec || 0) * 1000 : 0;
    const nextAt = Date.now() + Math.max(30000, wait) + rest;
    try {
      const list = msgsOf(camp);
      await sendMsgs(c, camp.randomOne ? [list[Math.floor(Math.random() * list.length)]] : list, conf, { typing: 1500, suffix: camp.footer ? "\n\n" + camp.footer : "" });
      await serial(async () => L.set({ [sentKey]: (await get(sentKey, 0)) + 1 }));
      await settle({ status: "sent", at: Date.now() }, () => ({ nextAt, fails: 0 }));
      if ((camp.afterTag || camp.afterStage) && !c.isGroup) await patchContact({ key: c.id, waId: c.waId, phone: c.phone, name: c.name }, { ...(camp.afterTag ? { addTag: camp.afterTag } : {}), ...(camp.afterStage ? { stage: camp.afterStage } : {}) });
    } catch (e) {
      await settle({ status: "failed", error: e.message }, (x) => {
        const fails = (x.fails || 0) + 1;
        return { nextAt, fails, ...(fails >= 5 ? { status: "paused", note: "Paused after 5 failures in a row" } : {}) };
      });
    }
    chrome.alarms.create("camp", { when: nextAt });
    return;
  }
}

let ticking = false;
async function tick() {
  if (ticking) return;
  ticking = true;
  try {
    const conf = await cfg();
    for (const job of [runTasks, runCampaign, runSeqs, runFlows, runStatus, runHooks, pollWoo, pollApi, badge]) {
      try { await job(conf); } catch (e) { console.warn(job.name, e.message); } // one failing job must not stop the rest
    }
  } finally { ticking = false; }
}
async function badge() {
  const n = (await all(PREFIX.task)).filter((t) => ["due", "missed", "unknown"].includes(t.status)).length;
  chrome.action.setBadgeBackgroundColor({ color: "#c77700" });
  chrome.action.setBadgeText({ text: n ? String(n) : "" });
}

// ---------- incoming messages ----------
const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
function ruleHit(rule, text, isNew) {
  if (rule.match === "welcome") return isNew;
  if (rule.match === "any") return true;
  const t = norm(text);
  if (!t) return false;
  return (rule.words || []).map(norm).filter(Boolean).some((w) =>
    rule.match === "exact" ? t === w : rule.match === "starts" ? (t + " ").startsWith(w + " ") : (" " + t + " ").includes(" " + w + " "));
}
async function allowReply(conf, key) {
  return serial(async () => {
    const { botlog = {} } = await chrome.storage.session.get("botlog");
    const recent = (botlog[key] || []).filter((t) => Date.now() - t < 3600000);
    if (recent.length >= conf.bot.maxPerHour) return false;
    botlog[key] = [...recent, Date.now()];
    await chrome.storage.session.set({ botlog });
    return true;
  });
}
async function onMessage(m) {
  if (!m?.msgId || !m.info || Date.now() - m.ts > 90000) return;
  const fresh = await serial(async () => {
    const { seen = [] } = await chrome.storage.session.get("seen");
    if (seen.includes(m.msgId)) return false;
    await chrome.storage.session.set({ seen: [...seen, m.msgId].slice(-300) });
    return true;
  });
  if (!fresh) return;
  const key = m.info.key;
  let c = (await get(PREFIX.contact + key)) || (await get(PREFIX.contact + (m.info.waId || "-")));
  emit("message.received", { contact: c || m.info, text: m.text, messageType: m.type });
  if (!m.info.isGroup) {
    if (/^(stop|unsubscribe|opt out)$/.test(norm(m.text))) {
      // Remember the opt-out even for people who only got a bulk message and are not in the CRM.
      const known = c || (await all(PREFIX.camp)).some((x) => x.recipients.some((r) => r.key === key)) || (await all(PREFIX.lead)).some((l) => l.sentTo === key);
      if (known) await patchContact(m.info, { optOut: true });
      await stopEnrolments(key, "Opted out");
      const r = await get(PREFIX.run + key);
      if (r && ["waiting", "delayed"].includes(r.status)) await finishRun(r, "stopped", "Opted out");
      return;
    }
    await seqReply(m.info);
  }
  const conf = await cfg();
  if (c?.optOut || (m.info.isGroup && !conf.bot.groups)) return;
  if (!m.info.isGroup && (await get(PREFIX.run + key))?.status === "waiting") {
    if (await botPaused(key)) return;
    if (await allowReply({ bot: { maxPerHour: 60 } }, "flow " + key)) await flowInput(key, m);
    return;
  }
  if (await botPaused(key)) return;
  const hr = new Date().getHours();
  if (hr < conf.bot.start || hr >= conf.bot.end) return;
  const isNew = !c && !m.info.isMyContact;

  // Order: keyword flows, keyword rules, welcome flow, welcome rule, then AI.
  const flows = conf.bot.enabled ? (await all(PREFIX.flow)).filter((f) => f.enabled) : [];
  const rules = conf.bot.enabled ? (await all(PREFIX.rule)).filter((r) => r.enabled).sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
  const broad = (x) => x.match === "welcome" || x.match === "any";
  const flowHit = (wide) => flows.find((f) => { const t = f.trigger || {}; return t.match !== "manual" && broad(t) === wide && ruleHit(t, m.text, isNew); });
  const ruleFor = (wide) => rules.find((r) => broad(r) === wide && ruleHit(r, m.text, isNew));
  let flow = flowHit(false), rule = flow ? null : ruleFor(false);
  if (!flow && !rule) { flow = flowHit(true); if (!flow) rule = ruleFor(true); }

  if (flow) {
    if (!(await allowReply(conf, key))) return;
    if (!m.info.isGroup) await patchContact(m.info, {});
    await startFlow(flow, m.info, m.text);
  } else if (rule) {
    if (!(await allowReply(conf, key))) return;
    // A welcome always saves the contact, otherwise it would greet the same person again.
    if (!m.info.isGroup && (c || rule.save || rule.tag || rule.stage || rule.match === "welcome")) {
      c = await patchContact(m.info, { ...(rule.tag ? { addTag: rule.tag } : {}), ...(rule.stage ? { stage: rule.stage } : {}) });
    }
    const who = c || emptyContact(m.info);
    try {
      await sendMsgs(who, msgsOf(rule), conf, { typing: 1500 + Math.round(Math.random() * 2500) });
      await update(PREFIX.rule + rule.id, (r) => ({ ...r, hits: (r.hits || 0) + 1, lastError: "" }));
    } catch (e) { await update(PREFIX.rule + rule.id, (r) => ({ ...r, lastError: e.message })); }
  } else if (m.text) await aiReply(m, c, conf);
}
// You typed a reply yourself: the bot steps back in that chat.
async function onOutgoing(m) {
  if (!m?.info) return;
  emit("message.sent", { contact: (await get(PREFIX.contact + m.info.key)) || m.info, text: m.text, automatic: !!m.auto });
  if (m.auto || m.info.isGroup || Date.now() - m.ts > 90000) return;
  const conf = await cfg();
  if (conf.bot.takeoverMin > 0) await pauseBot(m.info.key, conf.bot.takeoverMin);
  const r = await get(PREFIX.run + m.info.key);
  if (r && ["waiting", "delayed"].includes(r.status)) await finishRun(r, "stopped", "You replied");
}

// ---------- backup and migration ----------
const KNOWN = (k) => k === "cfg" || k === "woo" || k.startsWith("sent:") || Object.values(PREFIX).some((p) => k.startsWith(p));
async function restore(data) {
  if (!data || data.app !== "wp-crm" || !data.data || typeof data.data !== "object") throw new Error("This is not an AurumCRM backup");
  const out = {};
  for (const [k, v] of Object.entries(data.data)) if (KNOWN(k)) out[k] = v;
  for (const [k, v] of Object.entries(out)) if (k.startsWith(PREFIX.camp) && v.status === "running") out[k] = { ...v, status: "paused", note: "Paused after restore" };
  await serial(() => L.set(out));
  return Object.keys(out).length;
}
async function migrateV1() {
  const old = await L.get(["contacts", "templates", "reminders"]);
  if (!old.contacts && !old.templates && !old.reminders) return;
  const conf = await cfg(), out = {};
  for (const [name, c] of Object.entries(old.contacts || {})) {
    const id = "name:" + name, st = conf.stages.find((s) => s.name === c.stage);
    out[PREFIX.contact + id] = { ...emptyContact({ key: id, name }), tags: c.tags || [], stage: st ? st.id : "", notes: c.notes ? [{ id: uid(), text: c.notes, at: c.updated || Date.now() }] : [] };
  }
  for (const t of old.templates || []) { const id = uid(); out[PREFIX.tpl + id] = { id, title: t.title, text: t.body, createdAt: Date.now() }; }
  for (const r of old.reminders || []) {
    const id = uid();
    out[PREFIX.task + id] = { id, kind: "reminder", key: "name:" + r.contact, name: r.contact, text: r.text || "", at: r.when, status: "pending", repeat: "", createdAt: Date.now() };
  }
  await serial(async () => { await L.set(out); await L.remove(["contacts", "templates", "reminders"]); });
}

// ---------- requests from the panel and dashboard ----------
const contactOf = async (info) => ({ ...emptyContact(info), ...(await get(PREFIX.contact + info.key)) });
const handlers = {
  "db.put": (m) => put(m.key, m.value),
  "db.patch": (m) => patch(m.key, m.value),
  "db.del": (m) => serial(() => L.remove(m.keys)),
  "contact.patch": (m) => patchContact(m.info, m.value),
  "contact.send": async (m) => {
    const conf = await cfg(), o = m.tpl || m;
    await sendMsgs(await contactOf(m.info), msgsOf(o), conf, { shuffle: o.shuffle, gapMin: o.gapMin, gapMax: o.gapMax, prefix: conf.sign.on && conf.sign.name ? `*${conf.sign.name}:*\n` : "" });
    return true;
  },
  "lead.send": async (m) => {
    const c = { ...(await contactOf(m.info)), vars: m.vars || {} };
    if (c.optOut) throw new Error("This person asked not to be messaged");
    await sendMsgs(c, m.msgs, await cfg(), { typing: 800 });
    await update(PREFIX.lead + m.lead, (l) => ({ ...l, messagedAt: Date.now(), sentTo: m.info.key, times: (l.times || 0) + 1 }));
    return true;
  },
  "flow.start": async (m) => { const f = await get(PREFIX.flow + m.id); if (!f) throw new Error("The flow was deleted"); if (!f.enabled) throw new Error("Turn the flow on first"); startFlow(f, m.info).catch((e) => console.warn(e)); return true; },
  "flow.stop": async (m) => { const r = await get(PREFIX.run + m.key); if (r) await finishRun(r, "stopped", "Stopped by you"); return true; },
  "bot.pause": (m) => pauseBot(m.key, m.minutes),
  "seq.enroll": async (m) => { const s = await get(PREFIX.seq + m.id); let n = 0; for (const k of m.keys) { const c = await get(PREFIX.contact + k); if (c && (await enroll(s, c))) n++; } return n; },
  "seq.stop": (m) => stopEnrolments(m.key, "Stopped by you", m.id),
  "ai": (m) => aiAssist(m.kind, m.data || {}),
  "hook.test": async (m) => postHook(await get(PREFIX.hook + m.id), "test", { event: "test", at: new Date().toISOString(), message: "Hello from AurumCRM" }, 3),
  "woo.poll": async () => pollWoo(await cfg(), true),
  "lead.add": (m) => serial(async () => { const out = {}; for (const l of m.leads.slice(0, 300)) { const id = String(l.id || l.name).slice(0, 200); if (!(await get(PREFIX.lead + id))) out[PREFIX.lead + id] = { ...l, id, at: Date.now() }; } await L.set(out); return Object.keys(out).length; }),
  "wa": (m) => wa(m.op, m.args),
  "tick": () => tick(),
  "restore": (m) => restore(m.data),
  "dashboard": (m) => openDashboard(m.hash),
  "evt.message": (m) => onMessage(m.data),
  "evt.outgoing": (m) => onOutgoing(m.data),
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m || !Object.hasOwn(handlers, m.type)) return;
  // The Google Maps page may only hand over leads.
  if (/^https:\/\/www\.google\./.test(sender.url || "") && m.type !== "lead.add") return;
  Promise.resolve().then(() => handlers[m.type](m)).then((value) => reply({ value: value ?? null }), (e) => reply({ error: e.message || String(e) }));
  return true;
});

async function openDashboard(hash = "") {
  const url = chrome.runtime.getURL("app/index.html");
  const open = (await chrome.runtime.getContexts({ contextTypes: ["TAB"] })).find((x) => x.documentUrl?.startsWith(url));
  if (open) {
    await chrome.tabs.update(open.tabId, { active: true, ...(hash ? { url: url + hash } : {}) });
    await chrome.windows.update(open.windowId, { focused: true });
  } else await chrome.tabs.create({ url: url + hash });
  return true;
}
chrome.action.onClicked.addListener(() => openDashboard());
chrome.notifications.onClicked.addListener(async (id) => {
  chrome.notifications.clear(id);
  if (id.startsWith("handoff:")) {
    const key = id.slice(8), c = await get(PREFIX.contact + key);
    try { await wa("open", { id: c?.waId || key, phone: c?.phone || (/@c\.us$/.test(key) ? key.split("@")[0] : "") }); return; } catch {}
  }
  openDashboard(id.startsWith(PREFIX.camp) ? "#bulk" : "#tasks");
});
chrome.alarms.onAlarm.addListener(tick);
chrome.storage.onChanged.addListener((ch) => { if (Object.keys(ch).some((k) => k.startsWith(PREFIX.task))) badge(); });
const arm = () => chrome.alarms.create("tick", { periodInMinutes: 0.5 });
chrome.runtime.onInstalled.addListener(async () => { arm(); await migrateV1(); });
chrome.runtime.onStartup.addListener(() => { arm(); tick(); });
