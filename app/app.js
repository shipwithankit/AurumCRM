const { add, msgsOf, MSG_TYPES, msgText, preview, msgProblem, PREFIX, TAG_COLORS, uid, get, all, cfg, put, patch, del, patchContact, wa, call, money, when, localInput, dayKey, cleanPhone, fill, parseCSV, csvCell, h, opts } = CRM;
const $ = (s) => document.querySelector(s);
const D = { conf: null, contacts: [], tpls: [], tasks: [], camps: [], rules: [], tabs: [], flows: [], seqs: [], enrs: [], hooks: [], stats: [], leads: [], runs: [], secret: {}, online: false, sentToday: 0 };
const ui = { q: "", tag: "", stage: "", taskView: "open", showClosed: true };

function toast(msg) { $("#layer .toast")?.remove(); const t = h("div", { class: "toast", role: "status" }, msg); (document.querySelector("dialog[open]") || $("#layer")).append(t); setTimeout(() => t.remove(), 3800); }
const act = (fn) => async (e) => { try { await fn(e); } catch (err) { toast(err.message); } };
const colour = (t) => D.conf.tags.find((x) => x.name === t)?.color || "#6b7278";
const chip = (t) => h("span", { class: "chip", style: `--c:${colour(t)}` }, t);
const fld = (label, input) => { const id = input.id || "i" + uid(); input.id = id; return h("div", { class: "fld" }, h("label", { class: "lab", for: id }, label), input); };
const infoOf = (c) => ({ key: c.id, waId: c.waId, phone: c.phone, name: c.name, isGroup: c.isGroup });
const stageOpts = (none) => [["", none], ...D.conf.stages.map((s) => [s.id, s.name])];
const head = (title, ...right) => h("div", { class: "head" }, h("h1", {}, title), right);
const ICON = {
  pipeline: "M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z", contacts: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.6 3.2-5.5 6.500-5.500s5.900 1.900 6.500 5.500M16 4.300a3.500 3.500 0 0 1 0 6.400M18 14.800c2 .7 3.200 2.500 3.500 5.200",
  calendar: "M4 6.500h16V20H4zM4 10.500h16M8 3.500v4M16 3.500v4", tasks: "M12 20.500a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v5l3 2", templates: "M4 4.500h16v12H9l-5 4zM8 9h8M8 12.500h5", bulk: "M3 10v4l11 4.500v-13zM14 8.500c2 0 3.500 1.500 3.500 3.500s-1.500 3.500-3.500 3.500M6 14.500l1 5h2.500l-1-4.200",
  followups: "M4 12a8 8 0 0 1 14-5.300M20 12a8 8 0 0 1-14 5.300M18 3v4h-4M6 21v-4h4", status: "M12 20.500a8.500 8.500 0 0 0 8.500-8.500M12 3.500A8.500 8.500 0 0 0 3.500 12M16.500 4.800c1.500.9 2.600 2 3.300 3.400M4.300 15.500c.8 1.700 2 3 3.700 3.900M12 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z",
  flows: "M3.500 4h6v5h-6zM14.500 4h6v5h-6zM9 15h6v5H9zM6.500 9v3h11V9M12 12v3", chatbot: "M5 8.500h14V19H5zM12 8.500V5M12 5a1.200 1.200 0 1 0 0-2.400A1.200 1.200 0 0 0 12 5zM9 13v1.500M15 13v1.500M2.500 12.500v3M21.500 12.500v3", ai: "M11 3.500l1.800 5.200 5.200 1.800-5.200 1.800L11 17.500l-1.800-5.200L4 10.500l5.200-1.800zM18 15l.9 2.600 2.600.9-2.600.9L18 22l-.9-2.600-2.600-.9 2.600-.9z",
  orders: "M4 7.500l8-4 8 4v9l-8 4-8-4zM4 7.500l8 4 8-4M12 11.500v9", webhooks: "M9 15l6-6M8 11l-2.500 2.500a3.700 3.700 0 0 0 5.200 5.200L13 16.500M16 13l2.500-2.500a3.700 3.700 0 0 0-5.200-5.200L11 7.500", api: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 4.500l-3 15", leads: "M12 21c4.500-4.800 7-8.200 7-11.500a7 7 0 1 0-14 0c0 3.300 2.500 6.700 7 11.500zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  validator: "M6.500 3.500h11v17h-11zM9.500 12l2 2 3.500-4", tools: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6M18 17.500h.1", tabs: "M3.500 8.500h17V20h-17zM3.500 8.500V4.500h7l1.500 4", settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  chat: "M12 20.500a8.500 8.500 0 1 0-7.500-4.500L3.500 20.500l4.600-1a8.500 8.500 0 0 0 3.900 1z", send: "M4 12l16-8-5 16-3.500-6.500zM11.500 13.500L20 4", userplus: "M9.500 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c.6-3.600 3.200-5.500 6.500-5.500 1.800 0 3.400.6 4.600 1.700M18 14v6M15 17h6", ticks: "M2 12.500l4 4L14 8M10 16l.8.800L19.500 8", download: "M12 4v11M7.500 11l4.500 4.500 4.500-4.500M4.500 20h15", file: "M6 3.500h8l4 4v13H6zM14 3.500v4h4", mic: "M12 14.500a3 3 0 0 0 3-3v-5a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3",
};
ICON.pin = ICON.leads;
function icon(name) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", class: "ic", "aria-hidden": "true" })) s.setAttribute(k, v);
  p.setAttribute("d", ICON[name] || ICON.chat);
  s.append(p);
  return s;
}
const AVC = ["#02a698", "#1fa855", "#7f66ff", "#ff9a3d", "#d1497a", "#009de2", "#a5682a", "#5e6f7a"];
function avatar(name) {
  const t = String(name || "?").replace(/[^\p{L}\p{N} ]/gu, "").trim(), w = t.split(/\s+/);
  let k = 0;
  for (const ch of t) k = (k * 31 + ch.codePointAt(0)) >>> 0;
  return h("span", { class: "av", style: `--a:${AVC[k % AVC.length]}`, "aria-hidden": "true" }, /^\d/.test(t) || !t ? "#" : ((w[0]?.[0] || "") + (w.length > 1 ? w.at(-1)[0] : "")).toUpperCase());
}
const pill = (text, cls) => h("span", { class: "pill " + (cls || "") }, text);
const empty = (text, btn, ic) => h("div", { class: "empty" }, h("span", { class: "eic" }, icon(ic || (typeof route === "function" ? route()[0] : "chat"))), h("p", {}, text), btn);
const openChat = (c) => act(() => { if (c.id.startsWith("name:")) throw new Error("Open this chat in WhatsApp once so its number can be linked"); return wa("open", { id: c.waId || c.id, phone: c.phone }); });

function modal(title, body, { drawer } = {}) {
  const dlg = h("dialog", { class: drawer ? "drawer" : "" }, h("div", { class: "dhead" }, h("h1", {}, title), h("button", { class: "g x", "aria-label": "Close", onclick: () => dlg.close() }, "×")), h("div", { class: "dbody" }, body));
  dlg.addEventListener("close", () => { dlg.remove(); render(); });
  dlg.addEventListener("mousedown", (e) => { if (e.target === dlg && drawer) dlg.close(); });
  $("#layer").append(dlg);
  dlg.showModal();
  return dlg;
}
function confirmDo(text, label, fn) {
  const dlg = modal("Please confirm", h("div", {}, h("p", {}, text), h("div", { class: "row" },
    h("button", { class: "p", onclick: act(async () => { await fn(); dlg.close(); }) }, label), h("button", { onclick: () => dlg.close() }, "Cancel"))));
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  h("a", { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
const pickFile = (accept) => new Promise((res) => { const i = h("input", { type: "file", accept, onchange: () => res(i.files[0]) }); i.click(); });
const dataURL = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

// ---------- pipeline ----------
function pipeline(m) {
  const { stages, currency } = D.conf, deals = D.contacts.filter((c) => c.stage);
  const sum = (l) => l.reduce((a, c) => a + (c.value || 0), 0);
  const of = (k) => deals.filter((c) => stages.find((s) => s.id === c.stage)?.kind === k);
  const mStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const wonM = of("won").filter((c) => c.stageAt >= mStart), lost = of("lost").length, won = of("won").length;
  const due = D.tasks.filter((t) => ["due", "missed", "unknown"].includes(t.status)).length;
  const stat = (v, l, cl) => h("div", { class: "stat" }, h("b", { class: cl || "" }, v), h("span", { class: "mut sm" }, l));
  const cols = stages.filter((s) => ui.showClosed || s.kind === "open");
  m.append(head("Pipeline", h("label", { class: "row sm" }, h("input", { type: "checkbox", checked: ui.showClosed, onchange: (e) => { ui.showClosed = e.target.checked; render(); } }), "Show won and lost"), h("button", { onclick: importChats }, "Add from WhatsApp"), h("button", { class: "p", onclick: () => contactForm() }, "Add contact")),
    h("div", { class: "stats" }, stat(money(sum(of("open")), currency), of("open").length + " open deals"), stat(money(sum(wonM), currency), "won this month (" + wonM.length + ")"), stat(won + lost ? Math.round((won / (won + lost)) * 100) + "%" : "–", "win rate"), stat(due, "follow-ups due", due ? "due" : "")));
  if (!deals.length) m.append(empty("No deals yet. Open a chat in WhatsApp and choose a stage, or add people here.", h("button", { class: "p", onclick: importChats }, "Add from WhatsApp")));
  m.append(h("div", { class: "board" }, cols.map((s) => {
    const list = deals.filter((c) => c.stage === s.id).sort((a, b) => b.updatedAt - a.updatedAt);
    const col = h("section", { class: "col", style: `--c:${s.color}`, "data-stage": s.id, "aria-label": s.name },
      h("header", {}, h("div", {}, h("span", {}, s.name), h("span", { class: "mut" }, list.length)), h("span", { class: "mut sm num" }, money(sum(list), currency))),
      h("div", { class: "items" }, list.map(dealCard)));
    col.addEventListener("dragover", (e) => { e.preventDefault(); col.classList.add("over"); });
    col.addEventListener("dragleave", (e) => { if (!col.contains(e.relatedTarget)) col.classList.remove("over"); });
    col.addEventListener("drop", act(async (e) => {
      e.preventDefault(); col.classList.remove("over");
      const c = D.contacts.find((x) => x.id === e.dataTransfer.getData("text/plain"));
      if (c && c.stage !== s.id) { await patchContact(infoOf(c), { stage: s.id }); await refresh(); }
    }));
    return col;
  })));
}
function dealCard(c) {
  const next = D.tasks.find((t) => t.key === c.id && ["pending", "due"].includes(t.status));
  const el = h("div", { class: "deal", draggable: "true", tabindex: 0, role: "button", onclick: () => contactForm(c), onkeydown: (e) => { if (e.key === "Enter") contactForm(c); } },
    h("div", { class: "who t" }, avatar(c.name), h("span", {}, c.name, c.pinned ? " ★" : "")), c.value ? h("div", { class: "num" }, money(c.value, D.conf.currency)) : null,
    c.closeDate ? h("div", { class: "sm " + (c.closeDate < dayKey() && D.conf.stages.find((s) => s.id === c.stage)?.kind === "open" ? "due" : "mut") }, "Close by " + new Date(c.closeDate + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })) : null,
    next ? h("div", { class: "sm " + (next.status === "due" ? "due" : "mut") }, "Next: " + when(next.at)) : null,
    c.tags.length ? h("div", { class: "chips" }, c.tags.map(chip)) : null);
  el.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/plain", c.id); e.dataTransfer.effectAllowed = "move"; el.classList.add("drag"); });
  el.addEventListener("dragend", () => el.classList.remove("drag"));
  return el;
}

// ---------- contacts ----------
function contactForm(c) {
  const isNew = !c;
  const name = h("input", { value: c?.name || "", placeholder: "Riya Sharma" }), phone = h("input", { value: c?.phone || "", inputmode: "tel", placeholder: "98765 43210", disabled: !isNew && !!c.phone });
  const stage = h("select", {}, opts(stageOpts("Not in pipeline"), c?.stage || "")), value = h("input", { type: "number", min: 0, value: c?.value || "" }), close = h("input", { type: "date", value: c?.closeDate || "" });
  const tags = new Set(c?.tags || []), tagBox = h("div", { class: "chips" });
  const drawTags = () => tagBox.replaceChildren(...[...new Set([...D.conf.tags.map((t) => t.name), ...tags])].map((t) => h("button", { class: "chip pick", type: "button", style: `--c:${colour(t)}`, "aria-pressed": String(tags.has(t)), onclick: () => { tags.has(t) ? tags.delete(t) : tags.add(t); drawTags(); } }, t)));
  drawTags();
  const fields = D.conf.fields.map((f) => [f, h("input", { value: c?.fields[f.id] || "" })]);
  const note = h("textarea", { placeholder: "What did you discuss?", style: "min-height:64px" });
  const opt = h("input", { type: "checkbox", checked: !!c?.optOut });
  const save = act(async () => {
    const v = { name: name.value.trim() || "Unnamed", stage: stage.value, value: Math.max(0, Number(value.value) || 0), closeDate: close.value, tags: [...tags], optOut: opt.checked, fields: Object.fromEntries(fields.map(([f, i]) => [f.id, i.value.trim()])) };
    if (note.value.trim()) v.addNote = note.value.trim();
    let info = c && infoOf(c);
    if (isNew) {
      const p = cleanPhone(phone.value, D.conf.countryCode);
      if (!p) throw new Error("Enter a valid phone number");
      if (D.contacts.some((x) => x.phone === p)) throw new Error("This number is already in your CRM");
      info = { key: p + "@c.us", waId: p + "@c.us", phone: p, name: v.name };
    }
    await patchContact(info, v); await load(); dlg.close();
  });
  const dlg = modal(isNew ? "Add contact" : c.name, h("div", {},
    fld("Name", name), fld("Phone", phone), h("div", { class: "grid" }, fld("Stage", stage), fld("Deal value", value), fld("Expected close", close)),
    h("div", { class: "fld" }, h("span", { class: "lab mut sm" }, "Tags"), tagBox), h("div", { class: "grid" }, fields.map(([f, i]) => fld(f.name, i))),
    fld("New note", note), (c?.notes || []).map((n) => h("div", { class: "note" }, n.text, h("div", { class: "mut sm" }, when(n.at)))),
    h("label", { class: "row", style: "margin:14px 0" }, opt, "Opted out of automated messages"),
    h("div", { class: "row" }, h("button", { class: "p", onclick: save }, "Save"), isNew ? null : h("button", { onclick: openChat(c) }, "Open chat"), isNew ? null : h("button", { onclick: () => { dlg.close(); taskForm(c); } }, "Schedule"),
      h("button", { onclick: () => dlg.close() }, "Cancel"),
      isNew ? null : h("button", { class: "g d", onclick: () => { dlg.close(); confirmDo(`Delete ${c.name} from the CRM? Notes and deal details are removed. The WhatsApp chat is not touched.`, "Delete contact", async () => { await del(PREFIX.contact + c.id); await load(); }); } }, "Delete"))), { drawer: true });
}
const importChats = act(async () => {
  const chats = (await wa("chats")).filter((c) => !c.isGroup && !D.contacts.some((x) => x.id === c.key || x.id === c.waId)).sort((a, b) => b.last - a.last);
  const picked = new Set(), list = h("div", { style: "max-height:46vh;overflow-y:auto" }), q = h("input", { type: "search", placeholder: "Search chats", oninput: () => draw() });
  const stage = h("select", {}, opts(stageOpts("Not in pipeline"), "new"));
  const btn = h("button", { class: "p", onclick: act(async () => {
    if (!picked.size) throw new Error("Choose at least one chat");
    btn.disabled = true;
    for (const c of chats) if (picked.has(c.key)) await patchContact(c, { stage: stage.value });
    await load(); dlg.close();
  }) }, "Add to CRM");
  const draw = () => list.replaceChildren(...chats.filter((c) => (c.name + c.phone).toLowerCase().includes(q.value.toLowerCase())).slice(0, 300).map((c) => h("label", { class: "row nw", style: "padding:5px 2px" }, h("input", { type: "checkbox", checked: picked.has(c.key), onchange: (e) => e.target.checked ? picked.add(c.key) : picked.delete(c.key) }), h("span", { class: "grow" }, c.name), h("span", { class: "mut sm" }, c.phone ? "+" + c.phone : ""))));
  const dlg = modal("Add from WhatsApp", h("div", {}, h("div", { class: "fld" }, q), list, h("div", { style: "height:12px" }), fld("Put them in stage", stage), h("div", { class: "row" }, btn, h("button", { onclick: () => dlg.close() }, "Cancel"))));
  draw();
});
const importCSV = act(async () => {
  const f = await pickFile(".csv,text/csv");
  if (!f) return;
  const rows = parseCSV(await f.text()), hd = (rows.shift() || []).map((x) => x.trim().toLowerCase());
  const at = (...n) => hd.findIndex((x) => n.includes(x));
  const iP = at("phone", "mobile", "number", "phone number", "whatsapp"), iN = at("name", "full name"), iS = at("stage"), iV = at("value", "deal value"), iT = at("tags", "tag"), iO = at("notes", "note");
  if (iP < 0) throw new Error("The CSV needs a column called Phone");
  let ok = 0, bad = 0;
  for (const r of rows) {
    const p = cleanPhone(r[iP], D.conf.countryCode);
    if (!p) { bad++; continue; }
    const v = {}, has = (i) => i >= 0 && (r[i] || "").trim(), known = D.contacts.find((c) => c.phone === p);
    if (has(iN)) v.name = r[iN].trim();
    if (has(iS)) { const s = D.conf.stages.find((x) => x.name.toLowerCase() === r[iS].trim().toLowerCase()); if (s) v.stage = s.id; }
    if (has(iV)) v.value = Number(r[iV].replace(/[^\d.]/g, "")) || 0;
    if (has(iT)) v.tags = [...new Set([...(known?.tags || []), ...r[iT].split(/[;|]/).map((x) => x.trim()).filter(Boolean)])];
    if (has(iO)) v.addNote = r[iO].trim();
    const fields = {};
    for (const fl of D.conf.fields) { const i = at(fl.name.toLowerCase()); if (has(i)) fields[fl.id] = r[i].trim(); }
    if (Object.keys(fields).length) v.fields = fields;
    await patchContact(known ? infoOf(known) : { key: p + "@c.us", waId: p + "@c.us", phone: p, name: v.name || "+" + p }, v);
    ok++;
  }
  const names = new Set(D.conf.tags.map((t) => t.name)), fresh = [...new Set((await all(PREFIX.contact)).flatMap((c) => c.tags))].filter((t) => !names.has(t));
  if (fresh.length) await patch("cfg", { tags: [...D.conf.tags, ...fresh.map((name, i) => ({ name, color: TAG_COLORS[(D.conf.tags.length + i) % TAG_COLORS.length] }))] });
  await refresh(); toast(`${ok} contacts imported` + (bad ? `, ${bad} rows had no valid phone` : ""));
});
function exportCSV() {
  const F = D.conf.fields, rows = [["Name", "Phone", "Stage", "Value", "Expected close", "Tags", ...F.map((f) => f.name), "Notes", "Opted out"], ...D.contacts.map((c) => [c.name, c.phone, D.conf.stages.find((s) => s.id === c.stage)?.name || "", c.value || "", c.closeDate, c.tags.join("; "), ...F.map((f) => c.fields[f.id] || ""), c.notes.map((n) => n.text).join(" | "), c.optOut ? "yes" : ""])];
  download(`aurumcrm-contacts-${dayKey()}.csv`, "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n"), "text/csv");
}
function contacts(m) {
  const body = h("tbody"), count = h("span", { class: "mut sm" });
  const draw = () => {
    const q = ui.q.toLowerCase();
    const list = D.contacts.filter((c) => (!ui.tag || c.tags.includes(ui.tag)) && (!ui.stage || c.stage === ui.stage) && (c.name + " " + c.phone + " " + Object.values(c.fields).join(" ") + " " + c.notes.map((n) => n.text).join(" ")).toLowerCase().includes(q));
    count.textContent = list.length + " of " + D.contacts.length;
    body.replaceChildren(...list.slice(0, 500).map((c) => h("tr", { class: "click", tabindex: 0, onclick: () => contactForm(c), onkeydown: (e) => { if (e.key === "Enter") contactForm(c); } },
      h("td", {}, h("div", { class: "who" }, avatar(c.name), h("div", {}, h("b", {}, c.name), c.optOut ? h("div", { class: "bad sm" }, "Opted out") : null))), h("td", { class: "num" }, c.phone ? "+" + c.phone : "–"), h("td", {}, D.conf.stages.find((s) => s.id === c.stage)?.name || "–"), h("td", { class: "num" }, c.value ? money(c.value, D.conf.currency) : "–"), h("td", {}, h("div", { class: "chips", style: "margin:0" }, c.tags.map(chip))))));
  };
  m.append(head("Contacts", h("button", { onclick: importCSV }, "Import CSV"), h("button", { onclick: exportCSV }, "Export CSV"), h("button", { onclick: importChats }, "Add from WhatsApp"), h("button", { class: "p", onclick: () => contactForm() }, "Add contact")),
    h("div", { class: "row", style: "margin-bottom:12px" }, h("input", { type: "search", style: "max-width:280px", placeholder: "Search name, number, or notes", "aria-label": "Search contacts", value: ui.q, oninput: (e) => { ui.q = e.target.value; draw(); } }),
      h("select", { style: "width:auto", "aria-label": "Filter by stage", onchange: (e) => { ui.stage = e.target.value; draw(); } }, opts(stageOpts("Any stage"), ui.stage)),
      h("select", { style: "width:auto", "aria-label": "Filter by tag", onchange: (e) => { ui.tag = e.target.value; draw(); } }, opts([["", "Any tag"], ...D.conf.tags.map((t) => [t.name, t.name])], ui.tag)), count),
    D.contacts.length ? h("div", { class: "tw" }, h("table", {}, h("thead", {}, h("tr", {}, ["Name", "Phone", "Stage", "Value", "Tags"].map((x) => h("th", {}, x)))), body)) : empty("Your contacts will show up here.", h("button", { class: "p", onclick: importChats }, "Add from WhatsApp")));
  draw();
}

// ---------- custom tabs ----------
function tabForm(t) {
  const name = h("input", { value: t?.name || "", placeholder: "Hot leads" }), st = new Set(t?.stages || []), tg = new Set(t?.tags || []), un = h("input", { type: "checkbox", checked: !!t?.unread }), pin = h("input", { type: "checkbox", checked: !!t?.pinned });
  const toggles = (items, set) => h("div", { class: "chips" }, items.map(([id, label, col]) => { const b = h("button", { class: "chip pick", type: "button", style: `--c:${col}`, "aria-pressed": String(set.has(id)), onclick: () => { set.has(id) ? set.delete(id) : set.add(id); b.setAttribute("aria-pressed", String(set.has(id))); } }, label); return b; }));
  const dlg = modal(t ? "Edit tab" : "New tab", h("div", {}, fld("Name", name), h("div", { class: "fld" }, h("span", { class: "mut sm" }, "In any of these stages"), toggles(D.conf.stages.map((s) => [s.id, s.name, s.color]), st)), h("div", { class: "fld" }, h("span", { class: "mut sm" }, "With any of these tags"), toggles(D.conf.tags.map((x) => [x.name, x.name, x.color]), tg)), h("label", { class: "row" }, un, "Only unread"), h("label", { class: "row", style: "margin:6px 0 14px" }, pin, "Only on radar (starred)"), h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => {
    if (!name.value.trim()) throw new Error("Give the tab a name");
    if (!st.size && !tg.size && !un.checked && !pin.checked) throw new Error("Choose at least one filter");
    const id = t?.id || uid();
    await put(PREFIX.tab + id, { id, name: name.value.trim().slice(0, 24), stages: [...st], tags: [...tg], unread: un.checked, pinned: pin.checked, createdAt: t?.createdAt || Date.now() });
    await load(); dlg.close();
  }) }, "Save"), h("button", { onclick: () => dlg.close() }, "Cancel"))));
}
function tabs(m) {
  m.append(head("Custom tabs", h("button", { class: "p", onclick: () => tabForm() }, "New tab")));
  if (!D.tabs.length) return m.append(empty("Tabs appear above WhatsApp and filter your chat list by stage, tag, unread, or radar.", h("button", { class: "p", onclick: () => tabForm() }, "New tab")));
  m.append(...D.tabs.map((t) => h("div", { class: "card row" }, h("div", { class: "grow" }, h("b", {}, t.name), h("div", { class: "mut sm" }, [...t.stages.map((s) => D.conf.stages.find((x) => x.id === s)?.name), ...t.tags, t.unread && "Unread", t.pinned && "On radar"].filter(Boolean).join(" · "))), h("button", { onclick: () => tabForm(t) }, "Edit"), h("button", { class: "g d", onclick: () => confirmDo(`Delete the "${t.name}" tab?`, "Delete", async () => { await del(PREFIX.tab + t.id); await load(); }) }, "Delete"))));
}

// ---------- settings ----------
function settings(m) {
  const c = D.conf, save = (v) => act(async () => { await patch("cfg", v); await refresh(); });
  const num = (k, min, max) => h("input", { type: "number", min, max, value: c[k], style: "width:110px", onchange: (e) => save({ [k]: Math.min(max, Math.max(min, Number(e.target.value) || min)) })() });
  const used = (f) => D.contacts.filter(f).length;
  const editable = (title, items, key, make, guard, extra) => h("div", { class: "card" }, h("h2", {}, title), items.map((it, i) => h("div", { class: "row nw", style: "margin-bottom:6px" }, it.color ? h("input", { type: "color", value: it.color, "aria-label": "Colour of " + it.name, onchange: (e) => save({ [key]: items.map((x, j) => (j === i ? { ...x, color: e.target.value } : x)) })() }) : null,
    h("input", { value: it.name, "aria-label": "Name", class: "grow", disabled: key === "tags", onchange: (e) => { const v = e.target.value.trim(); if (v) save({ [key]: items.map((x, j) => (j === i ? { ...x, name: v } : x)) })(); } }), extra ? extra(it, i) : null,
    h("button", { class: "g d", onclick: act(async () => { const why = guard(it); if (why) throw new Error(why); await save({ [key]: items.filter((_, j) => j !== i) })(); }) }, "Remove"))),
    h("input", { placeholder: "Add and press Enter", "aria-label": "Add to " + title, onkeydown: (e) => { const v = e.target.value.trim(); if (e.key === "Enter" && v && !items.some((x) => x.name.toLowerCase() === v.toLowerCase())) save({ [key]: [...items, make(v)] })(); } }));
  const kind = (it, i) => h("div", { class: "row nw" }, h("select", { style: "width:90px", "aria-label": "Type of " + it.name, onchange: (e) => save({ stages: c.stages.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)) })() }, opts([["open", "Open"], ["won", "Won"], ["lost", "Lost"]], it.kind)),
    h("button", { class: "g", "aria-label": "Move up", disabled: !i, onclick: () => { const s = c.stages.slice(); [s[i - 1], s[i]] = [s[i], s[i - 1]]; save({ stages: s })(); } }, "↑"));
  m.append(head("Settings"),
    h("div", { class: "card" }, h("h2", {}, "Backup"), h("p", { class: "mut" }, "Your data lives only in this browser. Removing the extension deletes it, so keep a backup. API keys are not included. ", c.lastBackup ? "Last backup: " + when(c.lastBackup) + "." : "No backup yet."), h("div", { class: "row" }, h("button", { class: "p", onclick: act(async () => { await patch("cfg", { lastBackup: Date.now() }); const { secret, pauses, hookq, apiState, aiLast, ...data } = await chrome.storage.local.get(null); download(`aurumcrm-backup-${dayKey()}.json`, JSON.stringify({ app: "wp-crm", at: Date.now(), data }), "application/json"); await refresh(); }) }, "Download backup"),
      h("button", { onclick: act(async () => { const f = await pickFile(".json"); if (!f) return; let data; try { data = JSON.parse(await f.text()); } catch { throw new Error("This file is not a valid backup"); } confirmDo("Restore this backup? Records with the same ID are replaced. Anything newer stays.", "Restore", async () => { const n = await call("restore", { data }); await load(); toast(n + " records restored"); }); }) }, "Restore backup"))),
    editable("Pipeline stages", c.stages, "stages", (name) => ({ id: uid(), name, color: TAG_COLORS[c.stages.length % TAG_COLORS.length], kind: "open" }), (s) => c.stages.length < 2 ? "Keep at least one stage" : used((x) => x.stage === s.id) ? "Move the contacts out of this stage first" : "", kind),
    editable("Tags", c.tags, "tags", (name) => ({ name, color: TAG_COLORS[c.tags.length % TAG_COLORS.length] }), (t) => used((x) => x.tags.includes(t.name)) ? "Remove this tag from contacts first" : ""),
    editable("Custom fields", c.fields, "fields", (name) => ({ id: uid(), name }), (f) => used((x) => x.fields[f.id]) ? "Some contacts use this field. Clear it there first." : ""),
    h("div", { class: "card" }, h("h2", {}, "Sending"), h("div", { class: "grid" }, fld("Campaign messages per day", num("campaignDailyCap", 1, 200)), fld("Send a scheduled message late by up to (minutes)", num("sendGraceMin", 1, 1440)), fld("Country code for 10-digit numbers", h("input", { value: c.countryCode, style: "width:110px", onchange: (e) => save({ countryCode: e.target.value.replace(/\D/g, "").slice(0, 4) || "91" })() })), fld("Currency code", h("input", { value: c.currency, style: "width:110px", onchange: (e) => save({ currency: e.target.value.trim().toUpperCase().slice(0, 3) || "INR" })() })))));
}

