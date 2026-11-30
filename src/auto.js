// Follow-up sequences, webhooks, status updates, WooCommerce order updates and the local API.

// ---------- follow-up sequences ----------
const UNIT = { m: 60000, h: 3600000, d: 86400000 };
const stepWait = (s) => Math.max(1, Number(s.value) || 1) * (UNIT[s.unit] || UNIT.d);
async function enroll(seq, c) {
  if (!seq?.steps?.length || c.optOut || c.isGroup || String(c.id).startsWith("name:")) return false;
  const key = PREFIX.enr + seq.id + ":" + c.id, cur = await get(key);
  if (cur?.status === "active") return false;
  await put(key, { id: seq.id + ":" + c.id, seqId: seq.id, key: c.id, name: c.name, step: 0, nextAt: Date.now() + stepWait(seq.steps[0]), status: "active", startedAt: Date.now() });
  return true;
}
async function seqTriggers(event, p) {
  if (event !== "tag.added" && event !== "stage.changed") return;
  for (const s of await all(PREFIX.seq)) {
    if (!s.enabled) continue;
    if ((event === "tag.added" && s.trigger === "tag" && s.value === p.tag) || (event === "stage.changed" && s.trigger === "stage" && s.value === p.contact.stage)) await enroll(s, p.contact);
    else if (event === "stage.changed" && s.stopOnStage) await stopEnrolments(p.contact.id, "Stage changed", s.id);
  }
}
async function stopEnrolments(key, why, only) {
  for (const e of await all(PREFIX.enr)) if (e.key === key && e.status === "active" && (!only || e.seqId === only)) await patch(PREFIX.enr + e.id, { status: "stopped", note: why });
}
async function seqReply(info) {
  const mine = (await all(PREFIX.enr)).filter((e) => e.status === "active" && (e.key === info.key || e.key === info.waId));
  for (const e of mine) if ((await get(PREFIX.seq + e.seqId))?.stopOnReply !== false) await patch(PREFIX.enr + e.id, { status: "stopped", note: "Replied" });
}
async function runSeqs(conf) {
  const now = Date.now(), hr = new Date().getHours();
  for (const e of (await all(PREFIX.enr)).filter((x) => ["active", "sending"].includes(x.status) && x.nextAt <= now)) {
    const key = PREFIX.enr + e.id, s = await get(PREFIX.seq + e.seqId), c = await get(PREFIX.contact + e.key);
    if (e.status === "sending") { if (now - (e.claimedAt || 0) > 180000) await patch(key, { status: "stopped", note: "Browser closed while sending" }); continue; }
    if (!s || !c || c.optOut) { await patch(key, { status: "stopped", note: !s ? "Sequence deleted" : c ? "Opted out" : "Contact deleted" }); continue; }
    if (!s.enabled || hr < (s.start ?? 9) || hr >= (s.end ?? 20) || !(await waTab())) continue;
    const claim = await update(key, (x) => (x.status === "active" ? { ...x, status: "sending", claimedAt: Date.now() } : null));
    if (!claim) continue;
    try {
      await sendMsgs(c, msgsOf(s.steps[e.step]), conf, { typing: 1500 });
      const next = s.steps[e.step + 1];
      await patch(key, next ? { status: "active", step: e.step + 1, nextAt: Date.now() + stepWait(next), lastAt: Date.now() } : { status: "done", lastAt: Date.now() });
    } catch (err) { await patch(key, { status: "stopped", note: err.message }); }
    return; // one follow-up per tick keeps a natural gap
  }
}

// ---------- webhooks ----------
const EVENTS = ["message.received", "message.sent", "contact.created", "stage.changed", "tag.added", "tag.removed", "note.added", "contact.optout", "task.due", "campaign.finished", "flow.finished", "bot.handoff"];
function emit(event, data = {}) {
  seqTriggers(event, data).catch((e) => console.warn("seq", e));
  sendHooks(event, data).catch((e) => console.warn("hook", e));
}
const slim = (c) => c && { id: c.id || c.key, name: c.name, phone: c.phone, stage: c.stage, tags: c.tags, value: c.value, fields: c.fields, isGroup: c.isGroup };
async function sendHooks(event, data) {
  for (const k of (await all(PREFIX.hook)).filter((x) => x.enabled && x.events.includes(event))) {
    await postHook(k, event, { event, at: new Date().toISOString(), ...data, contact: slim(data.contact) });
  }
}
async function postHook(hook, event, body, tries = 1) {
  let ok = false, note = "";
  try {
    await httpJSON(hook.url, { method: "POST", headers: { "content-type": "application/json", ...(hook.secret ? { "x-wpcrm-secret": hook.secret } : {}) }, body: JSON.stringify(body) }, 15000);
    ok = true; note = "Delivered";
  } catch (e) { note = e.message; }
  await update(PREFIX.hook + hook.id, (h) => {
    const fails = ok ? 0 : (h.fails || 0) + 1;
    return { ...h, fails, enabled: fails >= 10 ? false : h.enabled, log: [{ at: Date.now(), event, ok, note: note + (tries > 1 ? ` (try ${tries})` : "") }, ...(h.log || [])].slice(0, 30) };
  });
  if (!ok && tries < 3) await serial(async () => { const q = await get("hookq", []); await L.set({ hookq: [...q, { hook: hook.id, event, body, tries: tries + 1, at: Date.now() + tries * 60000 }].slice(-200) }); });
  return ok;
}
async function runHooks() {
  const due = await serial(async () => { const q = await get("hookq", []), now = Date.now(); const d = q.filter((x) => x.at <= now); if (d.length) await L.set({ hookq: q.filter((x) => x.at > now) }); return d; });
  for (const x of due) { const h = await get(PREFIX.hook + x.hook); if (h?.enabled) await postHook(h, x.event, x.body, x.tries); }
}

// ---------- status ----------
async function runStatus() {
  const now = Date.now();
  for (const s of await all(PREFIX.stat)) {
    const key = PREFIX.stat + s.id;
    if (s.status === "sending" && now - (s.claimedAt || 0) > 180000) { await patch(key, { status: "failed", error: "Browser closed while posting" }); continue; }
    if (s.status !== "pending" || s.at > now || !(await waTab())) continue;
    if (now - s.at > 12 * 3600000) { await patch(key, { status: "failed", error: "WhatsApp Web was not open in time" }); continue; }
    const claim = await update(key, (x) => (x.status === "pending" ? { ...x, status: "sending", claimedAt: Date.now() } : null));
    if (!claim) continue;
    try {
      const file = s.fileId ? await get(PREFIX.file + s.fileId) : null;
      if (s.kind !== "text" && !file) throw new Error("The file was deleted");
      await wa("status", { kind: s.kind, text: s.text, file, bg: s.bg });
      await patch(key, { status: "posted", postedAt: Date.now() });
    } catch (e) { await patch(key, { status: "failed", error: e.message }); }
    const n = nextRepeat(s);
    if (n) { const id = uid(); await put(PREFIX.stat + id, { ...s, ...n, id, status: "pending", error: "", claimedAt: 0 }); }
  }
}

// ---------- WooCommerce order updates ----------
async function pollWoo(conf, force) {
  if (!conf.woo.enabled && !force) return 0;
  const st = await get("woo", { known: null, last: 0 });
  if (!force && Date.now() - st.last < 300000) return 0;
  const sec = await get("secret", {});
  if (!conf.woo.url || !sec.wooKey || !sec.wooSecret) throw new Error("Add the store address and both keys");
  const u = new URL(conf.woo.url);
  if (u.protocol !== "https:") throw new Error("The store address must start with https");
  let orders;
  try {
    orders = await httpJSON(conf.woo.url.replace(/\/+$/, "") + "/wp-json/wc/v3/orders?per_page=50&orderby=modified&order=desc", { headers: { authorization: "Basic " + btoa(sec.wooKey + ":" + sec.wooSecret) } }, 30000);
    if (!Array.isArray(orders)) throw new Error("The store did not return an order list");
  } catch (e) { await patch("woo", { last: Date.now(), error: e.message }); throw e; }
  // First run only remembers current orders, so old customers are not messaged.
  if (!st.known) { await put("woo", { known: Object.fromEntries(orders.map((o) => [o.id, o.status])), last: Date.now(), error: "", log: [] }); return 0; }
  const known = { ...st.known }, log = [...(st.log || [])];
  let n = 0;
  const online = await waTab();
  for (const o of orders.reverse()) {
    if (known[o.id] === o.status) continue;
    const tpl = conf.woo.templates[o.status];
    if (!tpl) { known[o.id] = o.status; continue; }
    if (!online) break; // try again when WhatsApp is open
    const phone = cleanPhone(o.billing?.phone, conf.countryCode);
    known[o.id] = o.status;
    await patch("woo", { known, last: Date.now() }); // remember before sending so nobody gets it twice
    if (!phone) { log.unshift({ at: Date.now(), order: o.number, note: "No valid phone" }); continue; }
    const key = phone + "@c.us", saved = await get(PREFIX.contact + key);
    if (saved?.optOut) { log.unshift({ at: Date.now(), order: o.number, note: "Opted out" }); continue; }
    const name = [o.billing.first_name, o.billing.last_name].filter(Boolean).join(" ");
    const c = { ...(saved || emptyContact({ key, waId: key, phone, name })), name: name || saved?.name || "" };
    c.vars = { order_id: o.number, order_total: `${o.currency_symbol || o.currency || ""}${o.total}`, order_status: o.status, order_items: (o.line_items || []).map((i) => `${i.name} x${i.quantity}`).join(", "), order_date: String(o.date_created || "").slice(0, 10) };
    try { await sendMsgs(c, [{ type: "text", text: tpl }], conf, { typing: 1500 }); n++; log.unshift({ at: Date.now(), order: o.number, note: `${o.status}: sent to ${c.name || phone}` }); await sleep(4000); }
    catch (e) { log.unshift({ at: Date.now(), order: o.number, note: e.message }); }
  }
  await patch("woo", { known: Object.fromEntries(Object.entries(known).slice(-1500)), last: Date.now(), error: "", log: log.slice(0, 50) });
  return n;
}

// ---------- local API (tools/local-api.mjs) ----------
async function pollApi(conf) {
  if (!conf.api.enabled) return;
  const token = (await get("secret", {})).apiToken;
  if (!token || !(await waTab())) return;
  const base = `http://127.0.0.1:${Number(conf.api.port) || 8787}`, headers = { authorization: "Bearer " + token, "content-type": "application/json" };
  let jobs;
  try { jobs = (await httpJSON(base + "/pull", { method: "POST", headers }, 5000)).jobs || []; await L.set({ apiState: { at: Date.now(), ok: true } }); }
  catch (e) { await L.set({ apiState: { at: Date.now(), ok: false, error: e.message } }); return; }
  for (const j of jobs.slice(0, 10)) {
    let res = { id: j.id, ok: true };
    try {
      const phone = cleanPhone(j.to, conf.countryCode);
      if (!phone) throw new Error("Invalid phone number");
      const key = phone + "@c.us", c = (await get(PREFIX.contact + key)) || emptyContact({ key, waId: key, phone, name: j.name || "" });
      if (c.optOut) throw new Error("Contact opted out");
      await sendMsgs({ ...c, vars: j.vars || {} }, [{ type: "text", text: String(j.message || "") }], conf, { typing: 1000 });
      await sleep(2500);
    } catch (e) { res = { id: j.id, ok: false, error: e.message }; }
    try { await httpJSON(base + "/ack", { method: "POST", headers, body: JSON.stringify(res) }, 5000); } catch {}
  }
}
