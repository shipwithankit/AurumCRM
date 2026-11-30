// ---------- shared editors ----------
const HOURS = (v) => h("input", { type: "number", min: 0, max: 24, value: v });
const addOpts = (e, v = {}) => Object.assign(e, v);
const cancelBtn = (get) => h("button", { onclick: () => get().close() }, "Cancel");
const toggles = (items, set, onchange) => h("div", { class: "chips" }, items.map(([id, label, col]) => { const b = h("button", { class: "chip pick", type: "button", style: `--c:${col || "var(--mut)"}`, "aria-pressed": String(set.has(id)), onclick: () => { set.has(id) ? set.delete(id) : set.add(id); b.setAttribute("aria-pressed", String(set.has(id))); onchange?.(); } }, label); return b; }));
const stageT = () => D.conf.stages.map((s) => [s.id, s.name, s.color]);
const tagT = () => D.conf.tags.map((t) => [t.name, t.name, t.color]);
const UNITS = [["m", "minutes"], ["h", "hours"], ["d", "days"]];
async function askHost(url) {
  const u = new URL(url);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))) throw new Error("The address must start with https (http works only for this computer)");
  const p = { origins: [u.origin.replace(/:\d+$/, "") + "/*"] };
  if (!(await chrome.permissions.contains(p)) && !(await chrome.permissions.request(p))) throw new Error("Permission to contact " + u.host + " was not given");
}
async function storeFile(accept) {
  const f = await pickFile(accept || "");
  if (!f) return null;
  if (f.size > 16 * 1048576) throw new Error("Files can be up to 16 MB");
  const id = uid();
  await put(PREFIX.file + id, { id, name: f.name, size: f.size, data: await dataURL(f) });
  return id;
}
const VARS = () => ["first_name", "name", "greeting", "value", "date", ...D.conf.fields.map((f) => f.name.toLowerCase().replace(/\s+/g, "_"))];
function textBox(value, placeholder, onInput, vars = VARS()) {
  const ta = h("textarea", { value: value || "", placeholder, "aria-label": placeholder || "Message", oninput: () => onInput(ta.value) });
  return h("div", {}, ta, h("div", { class: "chips" }, vars.map((v) => h("button", { class: "chip pick", style: "--c:var(--mut)", type: "button", onclick: () => { ta.setRangeText("{" + v + "}", ta.selectionStart, ta.selectionEnd, "end"); ta.focus(); onInput(ta.value); } }, "{" + v + "}"))));
}
// Edits a list of typed messages: text, media, voice, poll, contact, location, list.
function msgEditor(init, { multi = true, placeholder = "{greeting} {first_name}, …", vars, onchange } = {}) {
  let list = init?.length ? structuredClone(init) : [{ type: "text", text: "" }];
  const box = h("div", {});
  const changed = () => onchange?.();
  const fileRow = (m, accept) => {
    const row = h("div", { class: "row sm", style: "margin-top:6px" });
    const draw = async () => {
      const f = m.fileId && (await get(PREFIX.file + m.fileId));
      row.replaceChildren();
      add(row, h("button", { type: "button", onclick: act(async () => { const id = await storeFile(accept); if (id) { m.fileId = id; changed(); draw(); } }) }, f ? "Replace file" : "Choose file"), f ? h("span", {}, f.name) : h("span", { class: "mut" }, "No file yet"),
        accept === "audio/*" ? h("button", { type: "button", onclick: act(() => record(m, draw)) }, "Record") : null);
    };
    draw();
    return row;
  };
  async function record(m, done) {
    const st = await navigator.mediaDevices.getUserMedia({ audio: true });
    const mime = ["audio/mp4", "audio/webm;codecs=opus"].find((x) => MediaRecorder.isTypeSupported(x));
    const rec = new MediaRecorder(st, { mimeType: mime }), parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    rec.onstop = async () => { st.getTracks().forEach((t) => t.stop()); const id = uid(); await put(PREFIX.file + id, { id, name: "voice." + (mime.includes("mp4") ? "m4a" : "webm"), data: await dataURL(new Blob(parts, { type: mime.split(";")[0] })) }); m.fileId = id; changed(); done(); };
    rec.start();
    const dlg = modalOver("Recording…", h("button", { class: "p", onclick: () => { rec.stop(); dlg.close(); } }, "Stop and use"));
  }
  const inp = (m, k, ph, extra = {}) => h("input", { value: m[k] ?? "", placeholder: ph, "aria-label": ph, oninput: (e) => { m[k] = e.target.value; changed(); }, ...extra });
  function block(m, i) {
    const b = [];
    if (m.type === "text") b.push(textBox(m.text, placeholder, (v) => { m.text = v; changed(); }, vars), aiRow(m));
    if (m.type === "media") b.push(fileRow(m, ""), h("div", { style: "height:6px" }), textBox(m.text, "Caption", (v) => { m.text = v; changed(); }, vars));
    if (m.type === "voice") b.push(fileRow(m, "audio/*"));
    if (m.type === "poll" || m.type === "list") b.push(inp(m, "text", m.type === "poll" ? "Poll question" : "Message above the list"), h("textarea", { style: "min-height:84px;margin-top:6px", placeholder: "One option per line", "aria-label": "Options", value: (m.options || []).join("\n"), oninput: (e) => { m.options = e.target.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 12); changed(); } }),
      m.type === "poll" ? h("label", { class: "row sm", style: "margin-top:6px" }, h("input", { type: "checkbox", checked: !!m.multi, onchange: (e) => { m.multi = e.target.checked; changed(); } }), "Allow several answers") : inp(m, "button", "Button text"));
    if (m.type === "contact") b.push(h("div", { class: "grid" }, inp(m, "name", "Name"), inp(m, "phone", "Phone")));
    if (m.type === "location") b.push(h("div", { class: "grid" }, inp(m, "lat", "Latitude"), inp(m, "lng", "Longitude"), inp(m, "name", "Place name")), inp(m, "text", "Address"));
    return h("div", { class: "msg" }, h("div", { class: "row nw", style: "margin-bottom:6px" },
      h("select", { "aria-label": "Message type", onchange: (e) => { list[i] = { type: e.target.value, text: m.text || "" }; changed(); draw(); } }, opts(MSG_TYPES, m.type)),
      multi && i ? h("button", { type: "button", class: "g", "aria-label": "Move up", onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; changed(); draw(); } }, "↑") : null,
      list.length > 1 ? h("button", { type: "button", class: "g d", onclick: () => { list.splice(i, 1); changed(); draw(); } }, "Remove") : null), b);
  }
  function aiRow(m) {
    const idea = h("input", { placeholder: "Describe the message for AI to write", "aria-label": "AI instruction" });
    const go = (kind) => act(async (e) => {
      const b = e.currentTarget, t = kind === "write" ? idea.value.trim() : m.text;
      if (!t) throw new Error(kind === "write" ? "Describe the message first" : "Write a message first");
      b.disabled = true;
      try { m.text = await call("ai", { kind, data: { text: t } }); changed(); draw(); } finally { b.disabled = false; }
    });
    return h("div", { class: "row nw", style: "margin-top:6px" }, idea, h("button", { type: "button", onclick: go("write") }, "Write"), h("button", { type: "button", onclick: go("improve") }, "Improve"));
  }
  function draw() {
    box.replaceChildren();
    add(box, list.map(block), multi ? h("button", { type: "button", onclick: () => { list.push({ type: "text", text: "" }); changed(); draw(); } }, "Add another message") : null);
  }
  draw();
  return {
    el: h("div", { class: "fld" }, box),
    get value() { return list.map((m) => ({ ...m, text: (m.text || "").trim() })); },
    set value(v) { list = structuredClone(v); changed(); draw(); },
  };
}
function modalOver(title, body) { const d = h("dialog", {}, h("div", { class: "dhead" }, h("h1", {}, title), h("button", { class: "g x", "aria-label": "Close", onclick: () => d.close() }, "×")), h("div", { class: "dbody" }, body)); d.addEventListener("close", () => d.remove()); $("#layer").append(d); d.showModal(); return d; }
const tplSelect = (ed, kind) => D.tpls.length ? fld("Start from a template", h("select", { onchange: (e) => { const t = D.tpls.find((x) => x.id === e.target.value); if (t) ed.value = msgsOf(t); } }, opts([["", "Choose…"], ...D.tpls.map((t) => [t.id, (t.folder ? t.folder + ": " : "") + t.title])], ""))) : null;
const need = (msgs) => { const p = msgProblem(msgs); if (p) throw new Error(p); return msgs; };
const hint = (t) => h("p", { class: "mut sm" }, t);

// ---------- templates ----------
function tplForm(t) {
  const title = h("input", { value: t?.title || "", placeholder: "Website pricing" }), folder = h("input", { value: t?.folder || "", list: "folders", placeholder: "Sales" }), sc = h("input", { value: t?.shortcut || "", placeholder: "price" });
  const ed = msgEditor(t ? msgsOf(t) : null);
  const ck = (k, d) => h("input", { type: "checkbox", checked: t?.[k] ?? d });
  const active = ck("active", true), pinned = ck("pinned", false), conf = ck("confirm", false), shuffle = ck("shuffle", false), a = h("input", { type: "number", min: 1, max: 20, value: t?.gapMin ?? 2 }), b = h("input", { type: "number", min: 1, max: 20, value: t?.gapMax ?? 4 });
  const dlg = modal(t ? "Edit template" : "New template", h("div", {}, h("datalist", { id: "folders" }, [...new Set(D.tpls.map((x) => x.folder).filter(Boolean))].map((f) => h("option", { value: f }))),
    h("div", { class: "grid" }, fld("Title", title), fld("Folder", folder), fld("Shortcut, typed as /price", sc)), ed.el,
    hint("Random wording: {Hi|Hello|Namaste}. Several messages are sent one after another."),
    h("div", { class: "grid" }, fld("Shortest gap between messages (seconds)", a), fld("Longest gap (seconds)", b)),
    h("div", { class: "row sm", style: "margin-bottom:14px;gap:16px" }, [[active, "Active"], [pinned, "Pin to top"], [conf, "Ask before sending"], [shuffle, "Shuffle order"]].map(([i, l]) => h("label", { class: "row" }, i, l))),
    h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => {
      if (!title.value.trim()) throw new Error("Give it a title");
      const id = t?.id || uid();
      await put(PREFIX.tpl + id, { id, title: title.value.trim(), folder: folder.value.trim(), shortcut: sc.value.trim().replace(/^\//, "").replace(/\s+/g, ""), msgs: need(ed.value), active: active.checked, pinned: pinned.checked, confirm: conf.checked, shuffle: shuffle.checked, gapMin: Number(a.value) || 2, gapMax: Number(b.value) || 4, createdAt: t?.createdAt || Date.now() });
      await load(); dlg.close();
    }) }, "Save"), cancelBtn(() => dlg))));
}
function templates(m) {
  const exp = act(async () => { const files = {}; for (const t of D.tpls) for (const x of msgsOf(t)) if (x.fileId) files[x.fileId] = await get(PREFIX.file + x.fileId); download(`aurumcrm-templates-${dayKey()}.json`, JSON.stringify({ app: "wp-crm-templates", tpls: D.tpls, files }), "application/json"); });
  const imp = act(async () => { const f = await pickFile(".json"); if (!f) return; let d; try { d = JSON.parse(await f.text()); } catch { throw new Error("This file is not valid"); } if (d.app !== "wp-crm-templates") throw new Error("This is not a template file"); for (const [id, v] of Object.entries(d.files || {})) if (v) await put(PREFIX.file + id, v); for (const t of d.tpls || []) await put(PREFIX.tpl + t.id, t); await refresh(); toast((d.tpls || []).length + " templates imported"); });
  m.append(head("Message templates", h("button", { onclick: imp }, "Import"), D.tpls.length ? h("button", { onclick: exp }, "Export") : "", h("button", { class: "p", onclick: () => tplForm() }, "New template")));
  if (!D.tpls.length) return m.append(empty("Save messages you send often: text, images, documents, voice notes, polls, contacts, and locations.", h("button", { class: "p", onclick: () => tplForm() }, "New template")));
  const folders = [...new Set(D.tpls.map((t) => t.folder || ""))].sort();
  for (const f of folders) {
    if (folders.length > 1) m.append(h("h2", { style: "margin-top:14px" }, f || "No folder"));
    m.append(...D.tpls.filter((t) => (t.folder || "") === f).map((t) => h("div", { class: "card" }, h("div", { class: "row" }, h("b", { class: "grow" }, (t.pinned ? "★ " : "") + t.title), t.shortcut ? h("span", { class: "mut sm" }, "/" + t.shortcut) : null, t.active === false ? h("span", { class: "due sm" }, "Off") : null), h("pre", {}, preview(t)), h("div", { class: "row" }, h("button", { onclick: () => tplForm(t) }, "Edit"), h("button", { onclick: () => tplForm({ ...t, id: undefined, title: t.title + " copy", shortcut: "" }) }, "Duplicate"), h("button", { class: "g d", onclick: () => confirmDo(`Delete "${t.title}"?`, "Delete", async () => { await del(PREFIX.tpl + t.id); await load(); }) }, "Delete")))));
  }
}

// ---------- reminders, scheduled messages, calendar ----------
function taskForm(c, day) {
  const people = D.contacts.filter((x) => !x.id.startsWith("name:"));
  if (!people.length) return toast("Add a contact first");
  const base = day ? new Date(day + "T10:00").getTime() : 0;
  const who = h("select", {}, opts(people.map((x) => [x.id, x.name]), c?.id || people[0].id)), kind = h("select", { onchange: () => sync() }, opts([["reminder", "Remind me"], ["message", "Send a message"], ["appointment", "Appointment"]], "reminder"));
  const at = h("input", { type: "datetime-local", value: localInput(base > Date.now() ? base : Date.now() + 3600000) }), rep = h("select", {}, opts([["", "Once"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]], ""));
  const note = h("textarea", { style: "min-height:70px", placeholder: "What is this about?" }), link = h("input", { placeholder: "https://meet.google.com/…" }), lead = h("input", { type: "number", min: 0, value: 15 });
  const ed = msgEditor(null), ts = tplSelect(ed), nf = fld("Note", note), lf = fld("Meeting link", link), df = fld("Remind me this many minutes before", lead), warn = hint("Scheduled messages need this browser and WhatsApp Web open at that time.");
  const sync = () => { const k = kind.value; for (const [e, on] of [[ed.el, k === "message"], [ts, k === "message"], [warn, k === "message"], [nf, k !== "message"], [lf, k === "appointment"], [df, k === "appointment"]]) if (e) e.style.display = on ? "" : "none"; };
  sync();
  const dlg = modal("Schedule", add(h("div", {}), fld("Contact", who), h("div", { class: "grid" }, fld("What", kind), fld("When", at), fld("Repeat", rep)), nf, lf, df, ts, ed.el, warn, h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => {
    const t = new Date(at.value).getTime(), p = D.contacts.find((x) => x.id === who.value), k = kind.value;
    if (!t || t <= Date.now()) throw new Error("Pick a time in the future");
    const id = uid();
    await put(PREFIX.task + id, { id, kind: k, key: p.id, waId: p.waId, phone: p.phone, name: p.name, at: t, repeat: rep.value, status: "pending", createdAt: Date.now(),
      ...(k === "message" ? { msgs: need(ed.value) } : { text: note.value.trim() + (k === "appointment" && link.value.trim() ? "\n" + link.value.trim() : "") }), ...(k === "appointment" ? { leadMin: Math.max(0, Number(lead.value) || 0) } : {}) });
    await load(); dlg.close();
  }) }, "Schedule"), cancelBtn(() => dlg))));
}
const TASKTEXT = { pending: "Planned", due: "Due", missed: "Missed", failed: "Failed", unknown: "Check chat", sending: "Sending", done: "Done", sent: "Sent" };
function tasks(m) {
  const open = D.tasks.filter((t) => !["done", "sent"].includes(t.status)), past = D.tasks.filter((t) => ["done", "sent"].includes(t.status)).reverse().slice(0, 200);
  const list = ui.taskView === "open" ? open : past;
  m.append(head("Reminders and scheduled messages", h("button", { onclick: () => { ui.taskView = ui.taskView === "open" ? "past" : "open"; render(); } }, ui.taskView === "open" ? "Show finished" : "Show open"), h("button", { class: "p", onclick: () => taskForm() }, "Schedule")));
  if (!list.length) return m.append(empty(ui.taskView === "open" ? "Nothing scheduled. Set a follow-up so no lead goes cold." : "Nothing finished yet.", ui.taskView === "open" ? h("button", { class: "p", onclick: () => taskForm() }, "Schedule") : ""));
  m.append(h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["When", "Contact", "What", "Status", ""].map((x) => h("th", {}, x)))), h("tbody", {}, list.map((t) => h("tr", {}, h("td", { class: "num" }, when(t.at), t.repeat ? h("div", { class: "mut sm" }, "Repeats " + t.repeat) : null), h("td", {}, t.name), h("td", { style: "white-space:pre-wrap;overflow-wrap:anywhere" }, h("div", { class: "mut sm" }, { message: "Message", appointment: "Appointment" }[t.kind] || "Reminder"), preview(t)), h("td", {}, pill(TASKTEXT[t.status], { due: "warnp", missed: "badp", failed: "badp", unknown: "badp", done: "okp", sent: "okp" }[t.status]), t.error ? h("div", { class: "mut sm" }, t.error) : null),
    h("td", {}, h("div", { class: "row" }, ["due", "missed", "failed", "unknown"].includes(t.status) ? h("button", { onclick: act(async () => { await patch(PREFIX.task + t.id, { status: "done" }); await refresh(); }) }, "Done") : null,
      t.key.startsWith("name:") ? null : h("button", { onclick: openChat({ id: t.key, waId: t.waId, phone: t.phone }) }, "Open chat"), h("button", { class: "g d", onclick: act(async () => { await del(PREFIX.task + t.id); await refresh(); }) }, "Delete")))))))));
}
function calendar(m) {
  ui.month = ui.month || new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const d0 = new Date(ui.month), y = d0.getFullYear(), mo = d0.getMonth(), move = (n) => { ui.month = new Date(y, mo + n, 1).getTime(); render(); };
  const items = {};
  const put1 = (k, text, cls, fn) => (items[k] = items[k] || []).push([text, cls, fn]);
  for (const t of D.tasks) put1(dayKey(t.at), new Date(t.at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) + " " + t.name, t.kind === "message" ? "ev msgx" : t.kind === "appointment" ? "ev appt" : "ev", () => modal(t.name, h("div", {}, h("p", { class: "mut" }, when(t.at) + " · " + TASKTEXT[t.status]), h("div", { class: "note" }, preview(t) || "No note"), h("div", { class: "row", style: "margin-top:12px" }, h("button", { onclick: openChat({ id: t.key, waId: t.waId, phone: t.phone }) }, "Open chat")))));
  for (const c of D.contacts) if (c.closeDate && c.stage) put1(c.closeDate, "Close: " + c.name, "ev deal", () => contactForm(c));
  for (const s of D.stats) put1(dayKey(s.at), "Status: " + (s.text || s.kind).slice(0, 18), "ev msgx", () => { location.hash = "#status"; });
  for (const c of D.camps) if (c.startAt) put1(dayKey(c.startAt), "Bulk: " + c.name, "ev msgx", () => { location.hash = "#bulk"; });
  const first = new Date(y, mo, 1), pad = (first.getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate(), today = dayKey(), cells = [];
  for (let i = 0; i < pad; i++) cells.push(h("div", { class: "day off" }));
  for (let i = 1; i <= days; i++) {
    const k = `${y}-${String(mo + 1).padStart(2, "0")}-${String(i).padStart(2, "0")}`, ev = items[k] || [];
    cells.push(h("div", { class: "day" + (k === today ? " today" : "") }, h("button", { class: "g dn", "aria-label": "Schedule on " + k, onclick: () => taskForm(null, k) }, i), ev.slice(0, 4).map(([t, cl, fn]) => h("button", { class: cl, onclick: fn }, t)), ev.length > 4 ? h("div", { class: "mut sm" }, "+" + (ev.length - 4) + " more") : null));
  }
  m.append(head(d0.toLocaleDateString("en-IN", { month: "long", year: "numeric" }), h("button", { onclick: () => move(-1), "aria-label": "Previous month" }, "←"), h("button", { onclick: () => { ui.month = 0; render(); } }, "Today"), h("button", { onclick: () => move(1), "aria-label": "Next month" }, "→"), h("button", { class: "p", onclick: () => taskForm() }, "Schedule")),
    h("div", { class: "cal" }, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => h("div", { class: "wd" }, x)), cells));
}

// ---------- bulk messages ----------
function bulkForm() {
  const name = h("input", { placeholder: "Diwali offer" }), ed = msgEditor(null), footer = h("input", { value: "Reply STOP to opt out" });
  const src = h("select", { onchange: () => sync() }, opts([["crm", "CRM contacts by stage and tag"], ["tab", "A custom tab"], ["numbers", "Pasted numbers or CSV"], ["label", "A WhatsApp label"], ["groups", "WhatsApp groups"]], "crm"));
  const stages = new Set(), tags = new Set(), groups = new Set(), box = h("div", { class: "fld" }), count = h("b", {}, "0 recipients");
  const nums = h("textarea", { placeholder: "One per line: number, name\n9876543210, Riya\nOr paste a CSV with a header row", oninput: () => upd() }), tabSel = h("select", { onchange: () => upd() }, opts(D.tabs.map((t) => [t.id, t.name]), D.tabs[0]?.id));
  let labelChats = [], groupList = [];
  const min = h("input", { type: "number", min: 30, value: 45 }), max = h("input", { type: "number", min: 30, value: 120 }), sh = HOURS(10), eh = HOURS(19), pe = h("input", { type: "number", min: 0, value: 20 }), ps = h("input", { type: "number", min: 0, value: 300 }), start = h("input", { type: "datetime-local" }), rnd = h("input", { type: "checkbox" });
  const aTag = h("select", {}, opts([["", "No tag"], ...D.conf.tags.map((t) => [t.name, t.name])], "")), aStage = h("select", {}, opts(stageOpts("No change"), ""));
  const fromC = (c) => ({ key: c.id, name: c.name, phone: c.phone, waId: c.waId, status: "pending" });
  const fromChat = (c) => ({ key: c.key, name: c.name, phone: c.phone, waId: c.waId, isGroup: c.isGroup, status: "pending" });
  function pasted() {
    const rows = parseCSV(nums.value), hd = (rows[0] || []).map((x) => x.trim().toLowerCase()), ip = hd.findIndex((x) => ["phone", "mobile", "number", "whatsapp", "phone number"].includes(x)), out = [];
    const has = ip >= 0;
    for (const r of has ? rows.slice(1) : rows) {
      const p = cleanPhone(r[has ? ip : 0], D.conf.countryCode);
      if (!p) continue;
      const vars = has ? Object.fromEntries(hd.map((k, i) => [k.replace(/[^a-z0-9]+/g, "_"), (r[i] || "").trim()]).filter(([k]) => k)) : {};
      const nm = (has ? vars.name : r[1] || "").trim?.() || "";
      if (nm) { vars.name = nm; vars.first_name = nm.split(/\s+/)[0]; }
      out.push({ key: p + "@c.us", waId: p + "@c.us", phone: p, name: nm || "+" + p, vars, status: "pending" });
    }
    return out;
  }
  function audience() {
    let l = [];
    if (src.value === "crm") l = D.contacts.filter((c) => !c.isGroup && (stages.size || tags.size) && (!stages.size || stages.has(c.stage)) && (!tags.size || c.tags.some((t) => tags.has(t)))).map(fromC);
    if (src.value === "tab") { const t = D.tabs.find((x) => x.id === tabSel.value); l = t ? D.contacts.filter((c) => !c.isGroup && CRM.tabMatch({ ...t, unread: false }, c)).map(fromC) : []; }
    if (src.value === "numbers") l = pasted();
    if (src.value === "label") l = labelChats.filter((c) => !c.isGroup).map(fromChat);
    if (src.value === "groups") l = groupList.filter((g) => groups.has(g.waId)).map(fromChat);
    const out = new Set(D.contacts.filter((c) => c.optOut).map((c) => c.id)), seen = new Set();
    return l.filter((r) => !String(r.key).startsWith("name:") && !out.has(r.key) && !seen.has(r.key) && seen.add(r.key));
  }
  const upd = () => { const n = audience().length; count.textContent = n + (n === 1 ? " recipient" : " recipients"); };
  const sync = act(async () => {
    const v = src.value;
    box.replaceChildren();
    if (v === "crm") add(box, h("span", { class: "mut sm" }, "In these stages"), toggles(stageT(), stages, upd), h("div", { class: "mut sm", style: "margin-top:8px" }, "And with any of these tags"), toggles(tagT(), tags, upd));
    if (v === "tab") add(box, D.tabs.length ? tabSel : hint("Create a custom tab first."));
    if (v === "numbers") add(box, nums, hint("Column names become variables: a City column fills {city}. Only message people who agreed to hear from you."), h("button", { type: "button", onclick: act(async () => { const f = await pickFile(".csv,text/csv"); if (f) { nums.value = await f.text(); upd(); } }) }, "Load CSV file"));
    if (v === "label") { add(box, hint("Loading labels…")); const ls = await wa("labels"); if (src.value !== v) return; box.replaceChildren(ls.length ? h("select", { "aria-label": "Label", onchange: act(async (e) => { labelChats = e.target.value ? await wa("labelChats", { id: e.target.value }) : []; upd(); }) }, opts([["", "Choose a label"], ...ls.map((l) => [l.id, `${l.name} (${l.count})`])], "")) : hint("No labels found. Labels need WhatsApp Business.")); }
    if (v === "groups") { add(box, hint("Loading groups…")); groupList = await wa("groups"); if (src.value !== v) return; box.replaceChildren(h("div", { style: "max-height:200px;overflow:auto" }, groupList.map((g) => h("label", { class: "row nw", style: "padding:3px 0" }, h("input", { type: "checkbox", onchange: (e) => { e.target.checked ? groups.add(g.waId) : groups.delete(g.waId); upd(); } }), g.name)))); }
    upd();
  });
  sync();
  const save = (run) => act(async () => {
    const list = audience(), a = Math.max(30, Number(min.value) || 45), b = Math.max(a, Number(max.value) || a), s = Number(sh.value), e = Number(eh.value);
    if (!name.value.trim()) throw new Error("Give the campaign a name");
    if (!list.length) throw new Error("No recipients yet");
    if (!(s >= 0 && e <= 24 && s < e)) throw new Error("The end hour must be after the start hour");
    const at = start.value ? new Date(start.value).getTime() : 0, msgs = need(ed.value);
    const rec = { id: uid(), name: name.value.trim(), msgs, randomOne: rnd.checked, footer: src.value === "groups" ? "" : footer.value.trim(), minDelay: a, maxDelay: b, pauseEvery: Number(pe.value) || 0, pauseSec: Number(ps.value) || 0, startHour: s, endHour: e, startAt: at, afterTag: aTag.value, afterStage: aStage.value, status: "draft", nextAt: 0, fails: 0, createdAt: Date.now(), recipients: list };
    await put(PREFIX.camp + rec.id, rec);
    await load(); dlg.close();
    if (run) startCamp(rec);
  });
  const dlg = modal("New bulk message", add(h("div", {}), fld("Name", name), fld("Send to", src), box, h("p", {}, count, h("span", { class: "mut" }, " without duplicates or anyone who opted out")), tplSelect(ed), ed.el,
    h("label", { class: "row sm", style: "margin-bottom:12px" }, rnd, "Send one of these messages at random to each person"), fld("Last line", footer),
    h("div", { class: "grid" }, fld("Shortest gap (seconds)", min), fld("Longest gap (seconds)", max), fld("Rest after this many", pe), fld("Rest for (seconds)", ps), fld("Start hour", sh), fld("End hour", eh), fld("Start on (optional)", start)),
    h("div", { class: "grid" }, fld("After sending, add tag", aTag), fld("After sending, move to stage", aStage)),
    h("div", { class: "row" }, h("button", { class: "p", onclick: save(true) }, "Review and start"), h("button", { onclick: save(false) }, "Save as draft"), cancelBtn(() => dlg))));
}
const startCamp = (c) => confirmDo(`Send "${c.name}" to ${c.recipients.filter((r) => r.status === "pending").length} recipients from your WhatsApp number${c.startAt > Date.now() ? ", starting " + when(c.startAt) : ""}?`, c.startAt > Date.now() ? "Schedule" : "Start sending", async () => { await patch(PREFIX.camp + c.id, { status: "running", note: "", fails: 0 }); call("tick").catch(() => {}); await load(); });
function bulk(m) {
  m.append(head("Bulk messages", h("button", { class: "p", onclick: bulkForm }, "New bulk message")),
    h("div", { class: "warn" }, "Bulk sending is against WhatsApp's terms and can get a number banned. Only message people who expect to hear from you. ", h("b", {}, `${D.sentToday} of ${D.conf.campaignDailyCap} sent today.`)));
  if (!D.camps.length) return m.append(empty("Send to stages, tags, tabs, labels, groups, or a pasted list, with a gap between each.", h("button", { class: "p", onclick: bulkForm }, "New bulk message")));
  m.append(...D.camps.map((c) => {
    const n = (s) => c.recipients.filter((r) => r.status === s).length, done = c.recipients.length - n("pending") - n("sending");
    const sample = c.recipients[0] && { ...(D.contacts.find((x) => x.id === c.recipients[0].key) || { name: c.recipients[0].name, fields: {} }), vars: c.recipients[0].vars };
    const retry = act(async () => { await patch(PREFIX.camp + c.id, { recipients: c.recipients.map((r) => (r.status === "failed" ? { ...r, status: "pending", error: "" } : r)), status: "paused", note: "" }); await refresh(); });
    return h("div", { class: "card" }, h("div", { class: "row" }, h("b", { class: "grow" }, c.name), h("span", { class: "pill " + ({ running: "okp", paused: "warnp", done: "okp" }[c.status] || "") }, c.status === "running" && c.startAt > Date.now() ? "Starts " + when(c.startAt) : { draft: "Draft", running: "Running", paused: "Paused", done: "Finished" }[c.status])),
      h("div", { class: "bar" }, h("i", { style: `width:${c.recipients.length ? (done / c.recipients.length) * 100 : 0}%` })), h("div", { class: "sm mut num" }, `${n("sent")} sent · ${n("failed")} failed · ${n("skipped")} skipped${n("unknown") ? ` · ${n("unknown")} to check` : ""} · ${n("pending")} left`), c.note ? h("div", { class: "bad sm" }, c.note) : null,
      c.status === "running" && !D.online ? h("div", { class: "bad sm" }, "Waiting for WhatsApp Web to be open.") : null,
      h("pre", {}, (sample ? fill(preview(c), sample, D.conf) : preview(c)) + (c.footer ? "\n\n" + c.footer : "")),
      h("div", { class: "row" }, c.status === "running" ? h("button", { class: "p", onclick: act(async () => { await patch(PREFIX.camp + c.id, { status: "paused" }); await refresh(); }) }, "Pause") : n("pending") ? h("button", { class: "p", onclick: () => startCamp(c) }, c.status === "draft" ? "Start" : "Resume") : null,
        n("failed") && c.status !== "running" ? h("button", { onclick: retry }, "Retry failed") : null,
        h("button", { onclick: () => download(`aurumcrm-${c.name}.csv`, "﻿" + [["Name", "Phone", "Status", "Detail"], ...c.recipients.map((r) => [r.name, r.phone || "", r.status, r.error || (r.at ? when(r.at) : "")])].map((r) => r.map(csvCell).join(",")).join("\r\n"), "text/csv") }, "Report"),
        c.status === "running" ? null : h("button", { class: "g d", onclick: () => confirmDo(`Delete "${c.name}" and its sending history?`, "Delete", async () => { await del(PREFIX.camp + c.id); await load(); }) }, "Delete")));
  }));
}

// ---------- chatbot rules ----------
const MATCH = [["contains", "Message contains a keyword"], ["exact", "Message is exactly a keyword"], ["starts", "Message starts with a keyword"], ["welcome", "First message from someone new"], ["any", "Any message not matched by something else"]];
function ruleForm(r) {
  const name = h("input", { value: r?.name || "", placeholder: "Price enquiry" }), match = h("select", { onchange: () => sync() }, opts(MATCH, r?.match || "contains")), words = h("input", { value: (r?.words || []).join(", "), placeholder: "price, cost, kitna" });
  const ed = msgEditor(r ? msgsOf(r) : null), tag = h("select", {}, opts([["", "No tag"], ...D.conf.tags.map((t) => [t.name, t.name])], r?.tag || "")), stage = h("select", {}, opts(stageOpts("No change"), r?.stage || "")), sv = h("input", { type: "checkbox", checked: r?.save ?? true });
  const wf = fld("Keywords, separated by commas", words), sync = () => { wf.style.display = ["welcome", "any"].includes(match.value) ? "none" : ""; };
  sync();
  const dlg = modal(r ? "Edit rule" : "New rule", add(h("div", {}), fld("Name", name), fld("When", match), wf, tplSelect(ed), ed.el, h("div", { class: "grid" }, fld("Add tag", tag), fld("Move to stage", stage)), h("label", { class: "row", style: "margin-bottom:14px" }, sv, "Save the person to the CRM"), h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => {
    const w = words.value.split(",").map((x) => x.trim()).filter(Boolean);
    if (!name.value.trim()) throw new Error("Give the rule a name");
    if (!["welcome", "any"].includes(match.value) && !w.length) throw new Error("Add at least one keyword");
    const id = r?.id || uid();
    await put(PREFIX.rule + id, { id, name: name.value.trim(), match: match.value, words: w, msgs: need(ed.value), tag: tag.value, stage: stage.value, save: sv.checked, enabled: r?.enabled ?? true, order: r?.order ?? Date.now(), hits: r?.hits || 0 });
    await load(); dlg.close();
  }) }, "Save"), cancelBtn(() => dlg))));
}
const setBot = (v) => act(async () => { D.conf.bot = { ...D.conf.bot, ...v }; await patch("cfg", { bot: D.conf.bot }); await refresh(); });
function botCard() {
  const b = D.conf.bot, num = (k, min, max) => h("input", { type: "number", min, max, value: b[k], style: "width:90px", onchange: (e) => setBot({ [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })() });
  return h("div", { class: "card" }, h("label", { class: "row" }, h("input", { type: "checkbox", class: "sw", checked: b.enabled, onchange: (e) => setBot({ enabled: e.target.checked })() }), h("b", {}, b.enabled ? "Flows and rules are on" : "Flows and rules are off")),
    hint("Works while WhatsApp Web is open, and never for people who opted out. Order: keyword flows, keyword rules, welcome flows and rules, then the AI bot."),
    h("div", { class: "row" }, fld("From hour", num("start", 0, 23)), fld("Until hour", num("end", 1, 24)), fld("Replies per chat each hour", num("maxPerHour", 1, 60)), fld("Pause after I reply (minutes)", num("takeoverMin", 0, 1440))),
    h("label", { class: "row sm" }, h("input", { type: "checkbox", class: "sw", checked: b.groups, onchange: (e) => setBot({ groups: e.target.checked })() }), "Also answer in groups"));
}
function chatbot(m) {
  m.append(head("Keyword rules", h("button", { class: "p", onclick: () => ruleForm() }, "New rule")), botCard());
  if (!D.rules.length) return m.append(empty("Reply to common questions without typing.", h("button", { class: "p", onclick: () => ruleForm() }, "New rule")));
  m.append(...D.rules.map((r) => h("div", { class: "card" }, h("div", { class: "row" }, h("b", { class: "grow" }, r.name), h("span", { class: "mut sm" }, (r.hits || 0) + " replies"), h("label", { class: "row sm" }, h("input", { type: "checkbox", class: "sw", checked: r.enabled, onchange: act(async (e) => { await patch(PREFIX.rule + r.id, { enabled: e.target.checked }); await refresh(); }) }), "On")),
    h("div", { class: "mut sm" }, MATCH.find((x) => x[0] === r.match)[1] + (["welcome", "any"].includes(r.match) ? "" : ": " + r.words.join(", "))), r.lastError ? h("div", { class: "bad sm" }, "Last attempt failed: " + r.lastError) : null, h("pre", {}, preview(r)), h("div", { class: "row" }, h("button", { onclick: () => ruleForm(r) }, "Edit"), h("button", { class: "g d", onclick: () => confirmDo(`Delete "${r.name}"?`, "Delete", async () => { await del(PREFIX.rule + r.id); await load(); }) }, "Delete")))));
}

// ---------- AI ----------
const PROVIDERS = [["claude", "Claude (Anthropic)"], ["openai", "OpenAI"], ["gemini", "Google Gemini"], ["deepseek", "DeepSeek"], ["custom", "Other (OpenAI-compatible or local)"]];
const KEYURL = { claude: "https://platform.claude.com/", openai: "https://platform.openai.com/api-keys", gemini: "https://aistudio.google.com/apikey", deepseek: "https://platform.deepseek.com/" };
function aiPage(m) {
  const a = D.conf.ai, set = (v) => act(async () => { D.conf.ai = { ...D.conf.ai, ...v }; await patch("cfg", { ai: D.conf.ai }); });
  const setR = (v) => act(async () => { await set(v)(); await refresh(); });
  const key = h("input", { type: "password", autocomplete: "off", placeholder: D.secret["ai_" + a.provider] ? "Saved. Paste a new key to replace it" : "Paste your API key" });
  const models = h("datalist", { id: "models" }), model = h("input", { value: a.model, list: "models", placeholder: a.provider === "claude" ? "claude-opus-5-5" : "Load the list, then choose", onchange: (e) => set({ model: e.target.value.trim() })() });
  const out = h("div", { class: "sm mut", role: "status" });
  const saveKey = act(async () => { if (!key.value.trim()) throw new Error("Paste a key first"); await patch("secret", { ["ai_" + a.provider]: key.value.trim() }); await refresh(); toast("Key saved"); });
  const url = h("input", { value: a.baseUrl, placeholder: "http://localhost:11434/v1", onchange: act(async (e) => { const v = e.target.value.trim(); if (v) await askHost(v); await set({ baseUrl: v })(); }) });
  const know = h("textarea", { style: "min-height:190px", value: a.knowledge, placeholder: "Services, prices, timings, address, delivery, FAQs…", onchange: (e) => set({ knowledge: e.target.value })() });
  const words = h("input", { value: a.handoffWords, onchange: (e) => set({ handoffWords: e.target.value })() }), num = (k, min, max) => h("input", { type: "number", min, max, value: a[k], onchange: (e) => set({ [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })() });
  m.append(head("AI"),
    h("div", { class: "card" }, h("h2", {}, "Provider"), h("div", { class: "grid" }, fld("Service", h("select", { onchange: (e) => setR({ provider: e.target.value, model: "" })() }, opts(PROVIDERS, a.provider))), a.provider === "custom" ? fld("Server address", url) : null),
      h("div", { class: "row nw" }, key, h("button", { onclick: saveKey }, "Save key"), D.secret["ai_" + a.provider] ? h("button", { class: "g d", onclick: act(async () => { await patch("secret", { ["ai_" + a.provider]: "" }); await refresh(); }) }, "Remove") : null),
      KEYURL[a.provider] ? h("p", { class: "sm", style: "margin-top:6px" }, h("a", { href: KEYURL[a.provider], target: "_blank", rel: "noreferrer" }, "Get a key")) : null,
      fld("Model", h("div", { class: "row nw" }, model, models, h("button", { onclick: act(async () => { out.textContent = "Loading…"; const l = await call("ai", { kind: "models" }).finally(() => (out.textContent = "")); models.replaceChildren(...l.map((x) => h("option", { value: x }))); out.textContent = l.length + " models. Click the box to choose."; }) }, "Load list"), h("button", { onclick: act(async () => { out.textContent = "Testing…"; try { out.textContent = "Working: " + (await call("ai", { kind: "test" })); } catch (e) { out.textContent = e.message; } }) }, "Test"))), out,
      hint("You pay the provider directly. Keys stay in this browser and are left out of backups. When AI is used, recent messages from that chat and your business information go to the provider.")),
    h("div", { class: "card" }, h("h2", {}, "What the AI knows"), fld("How it should behave", h("textarea", { style: "min-height:90px", value: a.prompt, placeholder: "You are the assistant of Your Business Name. Be friendly, use Hinglish, and try to book a call.", onchange: (e) => set({ prompt: e.target.value })() })), fld("Business information", know),
      h("button", { onclick: act(async () => { const f = await pickFile(".txt,.md,.csv,.json,text/*"); if (!f) return; if (f.size > 400000) throw new Error("Use a text file under 400 KB"); know.value = (know.value ? know.value + "\n\n" : "") + (await f.text()); await set({ knowledge: know.value })(); toast("Added"); }) }, "Add a text file")),
    h("div", { class: "card" }, h("label", { class: "row" }, h("input", { type: "checkbox", class: "sw", checked: a.enabled, onchange: (e) => setR({ enabled: e.target.checked })() }), h("b", {}, a.enabled ? "AI bot is replying to customers" : "AI bot is off")), hint("Answers when no flow or rule matched, in one-to-one chats, during the bot hours on the Keyword rules page. It hands over to you when it is unsure."),
      h("div", { class: "grid" }, fld("Reply to", h("select", { onchange: (e) => setR({ audience: e.target.value })() }, opts([["unsaved", "Numbers not in my phone contacts"], ["tag", "Contacts with a tag"], ["all", "Everyone"]], a.audience))), a.audience === "tag" ? fld("Tag", h("select", { onchange: (e) => set({ tag: e.target.value })() }, opts([["", "Choose"], ...D.conf.tags.map((t) => [t.name, t.name])], a.tag))) : null, fld("Messages of context", num("context", 1, 40)), fld("AI replies per chat each day", num("maxPerDay", 1, 200))),
      fld("Hand over when they say", words), fld("Message when handing over", h("input", { value: a.handoffText, onchange: (e) => set({ handoffText: e.target.value })() })),
      D.aiLast ? h("div", { class: "sm " + (D.aiLast.ok ? "mut" : "bad") }, (D.aiLast.ok ? "Last reply: " : "Last attempt failed: " + D.aiLast.error + " · ") + D.aiLast.name + ", " + when(D.aiLast.at)) : null));
}

// ---------- follow-up sequences ----------
function seqForm(s) {
  const name = h("input", { value: s?.name || "", placeholder: "Proposal follow-up" }), trig = h("select", { onchange: () => sync() }, opts([["manual", "I start it myself"], ["stage", "Contact enters a stage"], ["tag", "Contact gets a tag"]], s?.trigger || "manual"));
  const stage = h("select", {}, opts(D.conf.stages.map((x) => [x.id, x.name]), s?.trigger === "stage" ? s.value : D.conf.stages[0].id)), tag = h("select", {}, opts(D.conf.tags.map((x) => [x.name, x.name]), s?.trigger === "tag" ? s.value : D.conf.tags[0]?.name));
  const sf = fld("Stage", stage), tf = fld("Tag", tag), sync = () => { sf.style.display = trig.value === "stage" ? "" : "none"; tf.style.display = trig.value === "tag" ? "" : "none"; };
  sync();
  const steps = (s?.steps || [{ value: 1, unit: "d", msgs: null }]).map((x) => ({ value: x.value, unit: x.unit, ed: msgEditor(x.msgs) })), box = h("div", {});
  const draw = () => box.replaceChildren(...steps.map((x, i) => h("div", { class: "card" }, h("div", { class: "row nw", style: "margin-bottom:8px" }, h("b", { style: "white-space:nowrap" }, i ? "Then wait" : "Wait"), h("input", { type: "number", min: 1, value: x.value, style: "width:80px", "aria-label": "Wait", onchange: (e) => { x.value = Math.max(1, Number(e.target.value) || 1); } }), h("select", { style: "width:110px", "aria-label": "Unit", onchange: (e) => { x.unit = e.target.value; } }, opts(UNITS, x.unit)), h("span", { class: "grow" }), steps.length > 1 ? h("button", { class: "g d", onclick: () => { steps.splice(i, 1); draw(); } }, "Remove step") : ""), x.ed.el)));
  draw();
  const rep = h("input", { type: "checkbox", checked: s?.stopOnReply !== false }), stg = h("input", { type: "checkbox", checked: !!s?.stopOnStage }), sh = HOURS(s?.start ?? 10), eh = HOURS(s?.end ?? 19);
  const dlg = modal(s ? "Edit follow-up" : "New follow-up", h("div", {}, fld("Name", name), fld("Start when", trig), sf, tf, box, h("button", { style: "margin-bottom:14px", onclick: () => { steps.push({ value: 2, unit: "d", ed: msgEditor(null) }); draw(); } }, "Add step"),
    h("div", { class: "grid" }, fld("Send from hour", sh), fld("Until hour", eh)), h("label", { class: "row sm" }, rep, "Stop when they reply"), h("label", { class: "row sm", style: "margin:6px 0 14px" }, stg, "Stop when their stage changes"),
    h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => {
      if (!name.value.trim()) throw new Error("Give it a name");
      const id = s?.id || uid();
      await put(PREFIX.seq + id, { id, name: name.value.trim(), trigger: trig.value, value: trig.value === "stage" ? stage.value : trig.value === "tag" ? tag.value : "", steps: steps.map((x) => ({ value: x.value, unit: x.unit, msgs: need(x.ed.value) })), stopOnReply: rep.checked, stopOnStage: stg.checked, start: Number(sh.value), end: Number(eh.value), enabled: s?.enabled ?? true, createdAt: s?.createdAt || Date.now() });
      await load(); dlg.close();
    }) }, "Save"), cancelBtn(() => dlg))));
}
function followups(m) {
  m.append(head("Follow-ups", h("button", { class: "p", onclick: () => seqForm() }, "New follow-up")));
  if (!D.seqs.length) return m.append(empty("A series of messages sent over days until the person replies.", h("button", { class: "p", onclick: () => seqForm() }, "New follow-up")));
  m.append(...D.seqs.map((s) => {
    const en = D.enrs.filter((e) => e.seqId === s.id), n = (x) => en.filter((e) => e.status === x).length;
    const start = () => { const st = new Set(), tg = new Set(), c = h("b", {}, "0 contacts"), list = () => D.contacts.filter((x) => !x.isGroup && !x.optOut && (st.size || tg.size) && (!st.size || st.has(x.stage)) && (!tg.size || x.tags.some((t) => tg.has(t)))), u = () => { c.textContent = list().length + " contacts"; };
      const dlg = modal("Start " + s.name, h("div", {}, h("span", { class: "mut sm" }, "In these stages"), toggles(stageT(), st, u), h("div", { class: "mut sm", style: "margin-top:8px" }, "And with any of these tags"), toggles(tagT(), tg, u), h("p", { style: "margin-top:10px" }, c), h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => { if (!list().length) throw new Error("Choose a stage or tag"); const k = await call("seq.enroll", { id: s.id, keys: list().map((x) => x.id) }); await load(); dlg.close(); toast(k + " contacts started"); }) }, "Start"), cancelBtn(() => dlg)))); };
    const people = () => modal(s.name, h("div", { class: "tw" }, h("table", {}, h("tbody", {}, en.map((e) => h("tr", {}, h("td", {}, e.name), h("td", {}, e.status === "active" ? `Step ${e.step + 1}, ${when(e.nextAt)}` : e.status + (e.note ? ": " + e.note : "")), h("td", {}, e.status === "active" ? h("button", { onclick: act(async (ev) => { await call("seq.stop", { id: s.id, key: e.key }); ev.target.remove(); await load(); }) }, "Stop") : "")))))));
    return h("div", { class: "card" }, h("div", { class: "row" }, h("b", { class: "grow" }, s.name), h("label", { class: "row sm" }, h("input", { type: "checkbox", class: "sw", checked: s.enabled, onchange: act(async (e) => { await patch(PREFIX.seq + s.id, { enabled: e.target.checked }); await refresh(); }) }), "On")),
      h("div", { class: "mut sm" }, (s.trigger === "stage" ? "Starts when stage is " + (D.conf.stages.find((x) => x.id === s.value)?.name || "deleted") : s.trigger === "tag" ? "Starts with tag " + s.value : "Started by you") + ` · ${s.steps.length} steps · ${n("active")} active, ${n("done")} finished, ${n("stopped")} stopped`),
      h("pre", { class: "plain" }, s.steps.map((x) => `After ${x.value} ${UNITS.find((u) => u[0] === x.unit)[1]}: ${preview(x).slice(0, 110)}`).join("\n")), h("div", { class: "row" }, h("button", { class: "p", onclick: start }, "Add people"), h("button", { onclick: people }, "People"), h("button", { onclick: () => seqForm(s) }, "Edit"), h("button", { class: "g d", onclick: () => confirmDo(`Delete "${s.name}"? Anyone in it stops.`, "Delete", async () => { await del([PREFIX.seq + s.id, ...en.map((e) => PREFIX.enr + e.id)]); await load(); }) }, "Delete")));
  }));
}

// ---------- status ----------
function statusForm() {
  const kind = h("select", { onchange: () => sync() }, opts([["text", "Text"], ["image", "Image"], ["video", "Video"]], "text")), text = h("textarea", { placeholder: "Status text or caption" }), bg = h("input", { type: "color", value: "#0b6b4f" }), at = h("input", { type: "datetime-local", value: localInput(Date.now() + 600000) }), rep = h("select", {}, opts([["", "Once"], ["daily", "Daily"], ["weekly", "Weekly"]], ""));
  let fileId = ""; const fl = h("span", { class: "mut sm" }, "No file yet"), fr = h("div", { class: "row fld" }, h("button", { onclick: act(async () => { const id = await storeFile(kind.value + "/*"); if (id) { fileId = id; fl.textContent = (await get(PREFIX.file + id)).name; } }) }, "Choose file"), fl), bf = fld("Background", bg);
  const sync = () => { fr.style.display = kind.value === "text" ? "none" : ""; bf.style.display = kind.value === "text" ? "" : "none"; };
  sync();
  const save = (now) => act(async () => {
    const t = now ? Date.now() : new Date(at.value).getTime();
    if (!now && (!t || t <= Date.now())) throw new Error("Pick a time in the future");
    if (kind.value === "text" && !text.value.trim()) throw new Error("Write the status");
    if (kind.value !== "text" && !fileId) throw new Error("Choose a file");
    const id = uid();
    await put(PREFIX.stat + id, { id, kind: kind.value, text: text.value.trim(), fileId, bg: bg.value, at: t, repeat: rep.value, status: "pending" });
    if (now) call("tick").catch(() => {});
    await load(); dlg.close();
  });
  const dlg = modal("New status", h("div", {}, fld("Type", kind), fr, fld("Text", text), bf, h("div", { class: "grid" }, fld("Post at", at), fld("Repeat", rep)), h("div", { class: "row" }, h("button", { class: "p", onclick: save(false) }, "Schedule"), h("button", { onclick: save(true) }, "Post now"), cancelBtn(() => dlg))));
}
function statusPage(m) {
  m.append(head("Status", h("button", { class: "p", onclick: statusForm }, "New status")));
  if (!D.stats.length) return m.append(empty("Schedule text, image, or video status updates.", h("button", { class: "p", onclick: statusForm }, "New status")));
  m.append(h("div", { class: "tw" }, h("table", {}, h("tbody", {}, D.stats.map((s) => h("tr", {}, h("td", { class: "num" }, when(s.at), s.repeat ? h("div", { class: "mut sm" }, "Repeats " + s.repeat) : null), h("td", {}, s.kind), h("td", { style: "white-space:pre-wrap" }, s.text), h("td", {}, pill({ pending: "Planned", sending: "Posting", posted: "Posted", failed: "Failed" }[s.status], { posted: "okp", failed: "badp" }[s.status]), s.error ? h("div", { class: "mut sm" }, s.error) : null), h("td", {}, h("button", { class: "g d", onclick: act(async () => { await del(PREFIX.stat + s.id); await refresh(); }) }, "Delete"))))))));
}

// ---------- webhooks ----------
const EVENT_NAMES = [["message.received", "Message received"], ["message.sent", "Message sent"], ["contact.created", "Contact created"], ["stage.changed", "Stage changed"], ["tag.added", "Tag added"], ["tag.removed", "Tag removed"], ["note.added", "Note added"], ["contact.optout", "Opted out"], ["task.due", "Reminder due"], ["campaign.finished", "Bulk finished"], ["flow.finished", "Flow finished"], ["bot.handoff", "Bot handed over"]];
function hookForm(k) {
  const name = h("input", { value: k?.name || "", placeholder: "Google Sheet via n8n" }), url = h("input", { value: k?.url || "", placeholder: "https://…" }), secret = h("input", { value: k?.secret || "", placeholder: "Optional" }), ev = new Set(k?.events || ["contact.created", "stage.changed"]);
  const dlg = modal(k ? "Edit webhook" : "New webhook", h("div", {}, fld("Name", name), fld("Address", url), fld("Secret, sent as x-wpcrm-secret", secret), h("div", { class: "fld" }, h("span", { class: "mut sm" }, "Send these events"), toggles(EVENT_NAMES, ev)), hint("Message events send the message text to this address."), h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => {
    if (!name.value.trim()) throw new Error("Give it a name");
    if (!ev.size) throw new Error("Choose at least one event");
    let u; try { u = new URL(url.value.trim()); } catch { throw new Error("Enter a full address starting with https"); }
    await askHost(u.href);
    const id = k?.id || uid();
    await put(PREFIX.hook + id, { id, name: name.value.trim(), url: u.href, secret: secret.value.trim(), events: [...ev], enabled: true, fails: 0, log: k?.log || [], createdAt: k?.createdAt || Date.now() });
    await load(); dlg.close();
  }) }, "Save"), cancelBtn(() => dlg))));
}
function webhooks(m) {
  m.append(head("Webhooks", h("button", { class: "p", onclick: () => hookForm() }, "New webhook")));
  if (!D.hooks.length) return m.append(empty("Send CRM events to n8n, Make, Zapier, Google Sheets, or your own site.", h("button", { class: "p", onclick: () => hookForm() }, "New webhook")));
  m.append(...D.hooks.map((k) => h("div", { class: "card" }, h("div", { class: "row" }, h("b", { class: "grow" }, k.name), h("label", { class: "row sm" }, h("input", { type: "checkbox", class: "sw", checked: k.enabled, onchange: act(async (e) => { await patch(PREFIX.hook + k.id, { enabled: e.target.checked, fails: 0 }); await refresh(); }) }), "On")), h("div", { class: "mut sm", style: "overflow-wrap:anywhere" }, k.url), h("div", { class: "mut sm" }, k.events.map((e) => EVENT_NAMES.find((x) => x[0] === e)?.[1]).join(", ")), !k.enabled && k.fails >= 10 ? h("div", { class: "bad sm" }, "Turned off after 10 failures in a row") : null,
    h("details", {}, h("summary", { class: "sm mut" }, "Recent deliveries"), (k.log || []).map((l) => h("div", { class: "sm " + (l.ok ? "mut" : "bad") }, `${when(l.at)} · ${l.event} · ${l.note}`))),
    h("div", { class: "row", style: "margin-top:8px" }, h("button", { onclick: act(async () => { const ok = await call("hook.test", { id: k.id }); await refresh(); toast(ok ? "Delivered" : "Failed. See recent deliveries."); }) }, "Send test"), h("button", { onclick: () => hookForm(k) }, "Edit"), h("button", { class: "g d", onclick: () => confirmDo(`Delete "${k.name}"?`, "Delete", async () => { await del(PREFIX.hook + k.id); await load(); }) }, "Delete")))));
}

// ---------- order updates ----------
const WOO_STATUS = [["pending", "Pending payment"], ["processing", "Processing"], ["on-hold", "On hold"], ["completed", "Completed"], ["cancelled", "Cancelled"], ["refunded", "Refunded"], ["failed", "Failed"]];
function orders(m) {
  const w = D.conf.woo, set = (v) => act(async () => { D.conf.woo = { ...D.conf.woo, ...v }; await patch("cfg", { woo: D.conf.woo }); });
  const url = h("input", { value: w.url, placeholder: "https://yourstore.com" }), k = h("input", { type: "password", autocomplete: "off", placeholder: D.secret.wooKey ? "Saved" : "ck_…" }), s = h("input", { type: "password", autocomplete: "off", placeholder: D.secret.wooSecret ? "Saved" : "cs_…" });
  const vars = ["first_name", "order_id", "order_total", "order_items", "order_status", "order_date"];
  m.append(head("Order updates"), h("div", { class: "card" }, h("h2", {}, "WooCommerce store"), hint("In WordPress open WooCommerce, Settings, Advanced, REST API and create a read-only key."), fld("Store address", url), h("div", { class: "grid" }, fld("Consumer key", k), fld("Consumer secret", s)),
    h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => { let u; try { u = new URL(url.value.trim()); } catch { throw new Error("Enter the full store address"); } if (u.protocol !== "https:") throw new Error("The store address must start with https"); await askHost(u.href); if (k.value || s.value) await patch("secret", { ...(k.value ? { wooKey: k.value.trim() } : {}), ...(s.value ? { wooSecret: s.value.trim() } : {}) }); await set({ url: u.href.replace(/\/+$/, "") })(); await call("woo.poll"); await refresh(); toast("Connected"); }) }, "Save and connect"),
      h("label", { class: "row sm" }, h("input", { type: "checkbox", class: "sw", checked: w.enabled, onchange: act(async (e) => { await set({ enabled: e.target.checked })(); await refresh(); }) }), "Check every 5 minutes and message customers")),
    D.woo?.error ? h("div", { class: "bad sm", style: "margin-top:8px" }, D.woo.error) : D.woo?.last ? h("div", { class: "mut sm", style: "margin-top:8px" }, "Last checked " + when(D.woo.last)) : ""),
  h("div", { class: "card" }, h("h2", {}, "Message for each status"), hint("Leave one empty to send nothing. Existing orders are not messaged."), WOO_STATUS.map(([id, label]) => h("div", { class: "fld" }, h("span", { class: "mut sm" }, label), textBox(w.templates[id], id === "processing" ? "Hi {first_name}, we received order #{order_id} for {order_total}." : "No message", (v) => set({ templates: { ...D.conf.woo.templates, [id]: v.trim() } })(), vars)))),
  D.woo?.log?.length ? h("div", { class: "card" }, h("h2", {}, "Recent"), D.woo.log.map((l) => h("div", { class: "sm mut" }, `${when(l.at)} · #${l.order} · ${l.note}`))) : "");
}

// ---------- local API ----------
function apiPage(m) {
  const a = D.conf.api, tok = D.secret.apiToken, set = (v) => act(async () => { await patch("cfg", { api: { ...D.conf.api, ...v } }); await refresh(); });
  const code = (t) => h("pre", { class: "code" }, t);
  m.append(head("Local API"), h("div", { class: "card" }, h("p", {}, "Let other programs on this PC (n8n, a script, a form) send WhatsApp messages through AurumCRM. It listens on this computer only. Messages go out within about 30 seconds while WhatsApp Web is open."),
    tok ? "" : h("button", { class: "p", onclick: act(async () => { await patch("secret", { apiToken: [...crypto.getRandomValues(new Uint8Array(24))].map((x) => x.toString(16).padStart(2, "0")).join("") }); await set({ enabled: true })(); }) }, "Create access token"),
    tok ? h("div", {}, h("label", { class: "row", style: "margin-bottom:10px" }, h("input", { type: "checkbox", class: "sw", checked: a.enabled, onchange: (e) => set({ enabled: e.target.checked })() }), "API is on"), h("div", { class: "fld" }, h("span", { class: "mut sm" }, "1. Start the server (needs Node.js), in the AurumCRM folder"), code(`node tools/local-api.mjs ${tok} ${a.port}`)), h("div", { class: "fld" }, h("span", { class: "mut sm" }, "2. Send a message"), code(`curl -X POST http://127.0.0.1:${a.port}/send -H "Authorization: Bearer ${tok}" -H "Content-Type: application/json" -d "{\\"to\\":\\"919876543210\\",\\"message\\":\\"Hello from my PC\\"}"`)), h("div", { class: "sm " + (D.apiState?.ok ? "mut" : "bad") }, D.apiState ? (D.apiState.ok ? "Connected, last checked " : "Not connected: " + D.apiState.error + ", ") + when(D.apiState.at) : "Not checked yet"),
      h("button", { class: "g d", onclick: () => confirmDo("Delete the token? Programs using it stop working.", "Delete", async () => { await patch("secret", { apiToken: "" }); await patch("cfg", { api: { ...a, enabled: false } }); await load(); }) }, "Delete token")) : ""));
}

// ---------- number check ----------
const check = { rows: [], running: false };
function validator(m) {
  const ta = h("textarea", { style: "min-height:150px", placeholder: "One number per line", value: check.text || "", oninput: (e) => { check.text = e.target.value; } }), body = h("tbody"), st = h("span", { class: "mut sm", role: "status" });
  const row = (r) => h("tr", {}, h("td", { class: "num" }, "+" + r.phone), h("td", { class: r.ok === false ? "bad" : "" }, r.ok === undefined ? (r.err || "Waiting") : r.ok ? (r.business ? "On WhatsApp (business)" : "On WhatsApp") : "Not on WhatsApp"));
  const draw = () => { body.replaceChildren(...check.rows.map(row)); const d = check.rows.filter((r) => r.ok !== undefined || r.err).length; st.textContent = check.rows.length ? `${d} of ${check.rows.length} checked, ${check.rows.filter((r) => r.ok).length} on WhatsApp` : ""; };
  const run = act(async () => {
    if (check.running) { check.running = false; return; }
    const list = [...new Set(ta.value.split(/[\n,;]+/).map((x) => cleanPhone(x, D.conf.countryCode)).filter(Boolean))];
    if (!list.length) throw new Error("Paste some numbers first");
    if (list.length > 300) throw new Error("Check up to 300 numbers at a time, so WhatsApp does not block yours");
    check.rows = list.map((phone) => ({ phone })); check.running = true; btn.textContent = "Stop"; draw();
    for (const r of check.rows) {
      if (!check.running) break;
      try { const x = await wa("exists", { phone: r.phone }); r.ok = !!x; r.business = x?.business; } catch (e) { r.err = e.message; if (/Open WhatsApp/.test(e.message)) { check.running = false; toast(e.message); } }
      if (body.isConnected) draw();
      await new Promise((ok) => setTimeout(ok, 1800 + Math.random() * 1500));
    }
    check.running = false; btn.textContent = "Check numbers"; draw();
  });
  const btn = h("button", { class: "p", onclick: run }, check.running ? "Stop" : "Check numbers"), good = () => check.rows.filter((r) => r.ok);
  m.append(head("Number check", btn), h("p", { class: "mut" }, "Find out which numbers are on WhatsApp before messaging them. Keep this page open while it runs."), h("div", { class: "fld" }, ta),
    h("div", { class: "row", style: "margin-bottom:10px" }, st, h("button", { onclick: () => download("aurumcrm-numbers.csv", [["Phone", "On WhatsApp"], ...check.rows.map((r) => [r.phone, r.ok === undefined ? "" : r.ok ? "yes" : "no"])].map((r) => r.map(csvCell).join(",")).join("\r\n"), "text/csv") }, "Download"), h("button", { onclick: act(async () => { if (!good().length) throw new Error("No valid numbers yet"); for (const r of good()) await patchContact({ key: r.phone + "@c.us", waId: r.phone + "@c.us", phone: r.phone, name: "+" + r.phone }, {}); await refresh(); toast(good().length + " added to contacts"); }) }, "Add valid to contacts")), h("div", { class: "tw" }, h("table", {}, body)));
  draw();
}

// ---------- map leads ----------
const leadPhone = (l) => cleanPhone(l.phone, D.conf.countryCode);
const leadInfo = (l) => { const p = leadPhone(l); return { key: p + "@c.us", waId: p + "@c.us", phone: p, name: l.name }; };
const leadContact = (l) => { const p = leadPhone(l); return p && D.contacts.find((c) => c.phone === p); };
async function leadToCrm(l, stage) {
  if (!leadPhone(l)) throw new Error("No usable phone number");
  const f = {}, has = (id) => D.conf.fields.some((x) => x.id === id);
  if (has("business")) f.business = l.name;
  if (has("source")) f.source = "Google Maps";
  return patchContact(leadInfo(l), { name: l.name, stage: stage ?? D.conf.stages[0].id, fields: f, ...(l.about || l.website ? { addNote: [l.about, l.website, l.rating].filter(Boolean).join("\n") } : {}) });
}
// WhatsApp-style preview of what the person will receive.
function chatPreview(name, phone) {
  const body = h("div", { class: "wall" });
  return {
    el: h("div", { class: "phone", "aria-label": "Message preview" }, h("div", { class: "phead" }, avatar(name), h("div", { class: "grow" }, h("b", {}, name), h("div", { class: "sm" }, "+" + phone))), body),
    show(msgs, c) {
      body.replaceChildren(...msgs.map((m) => {
        const t = fill(m.text, c, D.conf), time = new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
        const extra = m.type === "media" ? "Attachment" : m.type === "voice" ? "Voice note" : m.type === "contact" ? "Contact: " + (m.name || "") : m.type === "location" ? "Location: " + (m.name || "") : "";
        return h("div", { class: "bub" }, extra ? h("div", { class: "att" }, icon(m.type === "voice" ? "mic" : "file"), extra) : null, t || (extra ? "" : h("span", { class: "mut" }, "Your message appears here")), (m.options || []).map((o) => h("div", { class: "opt" }, o)), h("span", { class: "time" }, time, icon("ticks")));
      }));
    },
  };
}
function leadMessage(l) {
  const info = leadInfo(l), known = leadContact(l);
  if (!info.phone) return toast("This lead has no usable phone number");
  const who = { ...(known || CRM.emptyContact(info)), name: l.name, vars: { business: l.name, first_name: l.name, name: l.name, rating: (l.rating || "").match(/[\d.]+/)?.[0] || "", website: l.website || "" } };
  const pv = chatPreview(l.name, info.phone);
  const ed = msgEditor(ui.leadMsgs || null, { placeholder: "{greeting} {business}, I saw you on Google Maps…", vars: ["business", "greeting", "rating", "website", "date"], onchange: () => pv.show(ed.value, who) });
  const add1 = h("input", { type: "checkbox", class: "sw", checked: !known }), stage = h("select", { "aria-label": "Stage" }, opts(stageOpts("Not in pipeline"), D.conf.stages.find((x) => x.id === "contacted")?.id || D.conf.stages[0].id));
  const keep = h("input", { type: "checkbox", class: "sw", checked: !!ui.leadMsgs });
  const open = h("button", { onclick: act(async () => { await wa("open", { id: info.waId, phone: info.phone }); }) }, icon("chat"), "Open chat");
  const send = h("button", { class: "p", onclick: act(async () => {
    const msgs = need(ed.value);
    send.disabled = true;
    try {
      await call("lead.send", { lead: l.id, info, msgs, vars: who.vars });
      ui.leadMsgs = keep.checked ? msgs : null;
      if (!known && add1.checked) await leadToCrm(l, stage.value);
      await load(); dlg.close(); toast("Sent to " + l.name);
    } finally { send.disabled = false; }
  }) }, icon("send"), "Send now");
  const dlg = modal("Message " + l.name, h("div", { class: "split" },
    add(h("div", {}), l.messagedAt ? h("div", { class: "warn" }, "You already messaged this lead on " + when(l.messagedAt) + ".") : null, known?.optOut ? h("div", { class: "warn" }, "This person opted out, so nothing can be sent.") : null, tplSelect(ed), ed.el,
      h("label", { class: "row sm", style: "margin-bottom:8px" }, keep, "Keep this message for the next lead"),
      known ? h("p", { class: "mut sm" }, "Already in your CRM.") : h("div", { class: "row sm", style: "margin-bottom:14px" }, h("label", { class: "row" }, add1, "Add to CRM in"), h("div", { style: "width:170px" }, stage)),
      h("div", { class: "row" }, send, open, cancelBtn(() => dlg))), pv.el));
  dlg.classList.add("wide");
  pv.show(ed.value, who);
}
function leads(m) {
  const exp = () => download("aurumcrm-leads.csv", "\uFEFF" + [["Name", "Phone", "Website", "Rating", "About", "Map", "Messaged"], ...D.leads.map((l) => [l.name, l.phone, l.website, l.rating, l.about, l.url, l.messagedAt ? when(l.messagedAt) : ""])].map((r) => r.map(csvCell).join(",")).join("\r\n"), "text/csv");
  m.append(head("Map leads", D.leads.length ? h("button", { onclick: exp }, icon("download"), "Export CSV") : "", D.leads.length ? h("button", { class: "g d", onclick: () => confirmDo("Delete all leads in this list? Contacts already added stay.", "Delete all", async () => { await del(D.leads.map((l) => PREFIX.lead + l.id)); await load(); }) }, "Clear list") : "", h("a", { class: "btn p", href: "https://www.google.com/maps", target: "_blank", rel: "noreferrer" }, icon("pin"), "Open Google Maps")));
  if (!D.leads.length) return m.append(empty("Search Google Maps for a business type and city, then press Collect leads in the corner.", h("a", { class: "btn p", href: "https://www.google.com/maps", target: "_blank", rel: "noreferrer" }, "Open Google Maps"), "pin"));
  const F = { all: ["All", () => true], new: ["Not messaged", (l) => leadPhone(l) && !l.messagedAt], sent: ["Messaged", (l) => l.messagedAt], site: ["No website", (l) => !l.website], phone: ["No phone", (l) => !leadPhone(l)] };
  ui.lead = ui.lead || "all";
  const body = h("tbody"), q = h("input", { type: "search", placeholder: "Search leads", "aria-label": "Search leads", value: ui.leadQ || "", style: "max-width:280px", oninput: (e) => { ui.leadQ = e.target.value; draw(); } });
  const chips = h("div", { class: "filters", role: "tablist" });
  function draw() {
    chips.replaceChildren(...Object.entries(F).map(([k, [t, f]]) => h("button", { class: "fchip", role: "tab", "aria-selected": String(ui.lead === k), onclick: () => { ui.lead = k; draw(); } }, t, h("span", { class: "n" }, D.leads.filter(f).length))));
    const list = D.leads.filter(F[ui.lead][1]).filter((l) => (l.name + " " + l.phone + " " + l.about).toLowerCase().includes((ui.leadQ || "").toLowerCase()));
    body.replaceChildren(...(list.length ? list.slice(0, 500).map((l) => {
      const p = leadPhone(l);
      return h("tr", {}, h("td", {}, h("div", { class: "who" }, avatar(l.name), h("div", {}, h("b", {}, l.name), h("div", { class: "mut sm" }, [l.rating, l.about].filter(Boolean).join(" · "))))),
        h("td", { class: "num nowrap" }, l.phone || "–"),
        h("td", { class: "sm", style: "overflow-wrap:anywhere;max-width:220px" }, l.website ? h("a", { href: /^https?:/.test(l.website) ? l.website : "#", target: "_blank", rel: "noreferrer" }, l.website.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) : h("span", { class: "pill warnp" }, "No website")),
        h("td", {}, h("div", { class: "row nw acts" }, p ? h("button", { class: l.messagedAt ? "" : "p", onclick: () => leadMessage(l) }, icon("chat"), l.messagedAt ? "Message again" : "Message") : null,
          leadContact(l) ? h("span", { class: "pill okp" }, "In CRM") : p ? h("button", { onclick: act(async () => { await leadToCrm(l); await refresh(); }) }, icon("userplus"), "Add to CRM") : null),
          l.messagedAt ? h("div", { class: "sent sm" }, icon("ticks"), "Sent " + when(l.messagedAt)) : null));
    }) : [h("tr", {}, h("td", { colspan: 4, class: "mut" }, "No leads match."))]));
  }
  m.append(h("div", { class: "row", style: "margin-bottom:14px" }, q, chips), h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["Business", "Phone", "Website", "Actions"].map((x) => h("th", {}, x)))), body)));
  draw();
}

// ---------- link and QR ----------
function tools(m) {
  const phone = h("input", { placeholder: "98765 43210", oninput: () => upd() }), text = h("textarea", { style: "min-height:80px", placeholder: "Hi, I want to know about…", oninput: () => upd() }), out = h("input", { readonly: true, "aria-label": "Link" }), cv = h("canvas", { width: 10, height: 10, style: "max-width:260px;background:#fff;border-radius:8px" });
  const upd = () => {
    const p = cleanPhone(phone.value, D.conf.countryCode);
    out.value = p ? "https://wa.me/" + p + (text.value.trim() ? "?text=" + encodeURIComponent(text.value.trim()) : "") : "";
    cv.style.display = out.value ? "" : "none";
    if (!out.value) return;
    try { drawQR(cv, out.value); } catch (e) { cv.style.display = "none"; }
  };
  const s = D.conf.sign, b = D.conf.bar, setS = (v) => act(async () => { await patch("cfg", { sign: { ...D.conf.sign, ...v } }); await refresh(); });
  m.append(head("Link, signature, and tabs"), h("div", { class: "card" }, h("h2", {}, "WhatsApp link and QR code"), fld("Phone", phone), fld("Message", text), h("div", { class: "row nw fld" }, out, h("button", { onclick: act(async () => { if (!out.value) throw new Error("Enter a phone number"); await navigator.clipboard.writeText(out.value); toast("Link copied"); }) }, "Copy"), h("button", { onclick: act(() => { if (!out.value) throw new Error("Enter a phone number"); h("a", { href: cv.toDataURL("image/png"), download: "whatsapp-qr.png" }).click(); }) }, "Download QR")), cv),
    h("div", { class: "card" }, h("h2", {}, "Signature"), h("label", { class: "row fld" }, h("input", { type: "checkbox", class: "sw", checked: s.on, onchange: (e) => setS({ on: e.target.checked })() }), "Put my name above templates I send from the panel"), fld("Name", h("input", { value: s.name, onchange: (e) => setS({ name: e.target.value.trim() })() }))),
    h("div", { class: "card" }, h("h2", {}, "Built-in tabs"), [["unread", "Unread"], ["unreplied", "Needs reply"], ["radar", "Radar (starred)"], ["personal", "Personal"], ["groups", "Groups"]].map(([k, l]) => h("label", { class: "row", style: "padding:3px 0" }, h("input", { type: "checkbox", class: "sw", checked: !!b[k], onchange: act(async (e) => { await patch("cfg", { bar: { ...D.conf.bar, [k]: e.target.checked } }); await refresh(); }) }), l))));
  upd();
}
// Small QR encoder: byte mode, error correction L, versions 1 to 10.
function qrMatrix(str) {
  const data = [...new TextEncoder().encode(str)], ECC = [7, 10, 15, 20, 26, 18, 20, 24, 30, 18], BLK = [1, 1, 1, 1, 1, 2, 2, 2, 2, 4];
  const raw = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return Math.floor(r / 8); };
  let v = 1;
  for (; v <= 10; v++) if (4 + (v > 9 ? 16 : 8) + data.length * 8 <= (raw(v) - ECC[v - 1] * BLK[v - 1]) * 8) break;
  if (v > 10) throw new Error("Too long for a QR code");
  const cap = (raw(v) - ECC[v - 1] * BLK[v - 1]) * 8, bits = [], push = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push((x >> i) & 1); };
  push(4, 4); push(data.length, v > 9 ? 16 : 8); data.forEach((b) => push(b, 8)); push(0, Math.min(4, cap - bits.length)); while (bits.length % 8) bits.push(0);
  for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) push(p, 8);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  const mul = (a, b) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >> 7) * 0x11d); z ^= ((b >> i) & 1) * a; } return z; };
  const el = ECC[v - 1], nb = BLK[v - 1], div = Array(el).fill(0); div[el - 1] = 1;
  for (let i = 0, root = 1; i < el; i++, root = mul(root, 2)) for (let j = 0; j < el; j++) { div[j] = mul(div[j], root); if (j + 1 < el) div[j] ^= div[j + 1]; }
  const rs = (d) => { const r = Array(el).fill(0); for (const b of d) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => (r[i] ^= mul(c, f))); } return r; };
  const total = raw(v), short = nb - (total % nb), sl = Math.floor(total / nb) - el, blocks = [];
  for (let i = 0, k = 0; i < nb; i++) { const d = cw.slice(k, (k += sl + (i < short ? 0 : 1))); blocks.push([d, rs(d)]); }
  const all = []; for (let i = 0; i <= sl; i++) for (const [d] of blocks) if (i < d.length) all.push(d[i]); for (let i = 0; i < el; i++) for (const [, e] of blocks) all.push(e[i]);
  const n = v * 4 + 17, M = [...Array(n)].map(() => Array(n).fill(0)), F = [...Array(n)].map(() => Array(n).fill(false)), set = (x, y, b) => { if (x >= 0 && y >= 0 && x < n && y < n) { M[y][x] = b ? 1 : 0; F[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  if (v > 1) { const c = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (c * 2 - 2)) * 2, pos = [6]; for (let p = n - 7; pos.length < c; p -= step) pos.splice(1, 0, p); pos.forEach((y, i) => pos.forEach((x, j) => { if ((i === 0 && j === 0) || (i === 0 && j === c - 1) || (i === c - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); })); }
  let f = 1 << 3; let rem = f; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537); const fb = ((f << 10) | rem) ^ 0x5412, bit = (i) => (fb >> i) & 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i)); set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i)); for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i)); for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i)); set(8, n - 8, 1);
  if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >> 11) * 0x1f25); const vb = (v << 12) | r; for (let i = 0; i < 18; i++) { const b = (vb >> i) & 1, a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); } }
  let k = 0; for (let right = n - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert; if (!F[y][x]) { let b = 0; if (k < all.length * 8) { b = (all[k >> 3] >> (7 - (k & 7))) & 1; k++; } M[y][x] = b ^ ((x + y) % 2 === 0 ? 1 : 0); } } }
  return M;
}
function drawQR(cv, str) {
  const M = qrMatrix(str), q = 4, s = 8, n = M.length + q * 2, g = cv.getContext("2d");
  cv.width = cv.height = n * s; g.fillStyle = "#fff"; g.fillRect(0, 0, n * s, n * s); g.fillStyle = "#000";
  M.forEach((r, y) => r.forEach((b, x) => b && g.fillRect((x + q) * s, (y + q) * s, s, s)));
}
