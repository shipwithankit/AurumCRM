// Shared by the background worker, the WhatsApp panel and the dashboard.
(() => {
  const PREFIX = { contact: "c:", tpl: "tpl:", task: "task:", camp: "camp:", rule: "rule:", tab: "tab:", file: "file:", flow: "flow:", run: "run:", seq: "seq:", enr: "enr:", hook: "hook:", stat: "stat:", lead: "lead:" };

  const DEFAULT_CFG = {
    currency: "INR",
    countryCode: "91",
    stages: [
      { id: "new", name: "New lead", color: "#4b7bec", kind: "open" },
      { id: "contacted", name: "Contacted", color: "#2d98da", kind: "open" },
      { id: "interested", name: "Interested", color: "#0fb9b1", kind: "open" },
      { id: "proposal", name: "Proposal sent", color: "#8854d0", kind: "open" },
      { id: "negotiating", name: "Negotiating", color: "#e08e0b", kind: "open" },
      { id: "won", name: "Won", color: "#1f8f5f", kind: "won" },
      { id: "lost", name: "Lost", color: "#8a8f94", kind: "lost" },
    ],
    tags: [{ name: "Hot", color: "#d64545" }, { name: "Client", color: "#1f8f5f" }],
    fields: [{ id: "business", name: "Business" }, { id: "city", name: "City" }, { id: "source", name: "Lead source" }],
    privacy: { names: false, photos: false, previews: false, messages: false },
    bot: { enabled: false, start: 9, end: 21, maxPerHour: 5, groups: false, takeoverMin: 30 },
    ai: { enabled: false, provider: "claude", model: "", baseUrl: "", prompt: "", knowledge: "", context: 12, audience: "unsaved", tag: "", maxPerDay: 20, handoffWords: "human, agent, call me", handoffText: "Thanks! A team member will reply here shortly." },
    sign: { on: false, name: "" },
    bar: { unread: true, unreplied: true, personal: false, groups: true, radar: true },
    woo: { enabled: false, url: "", templates: {} },
    api: { enabled: false, port: 8787 },
    sendGraceMin: 60,
    campaignDailyCap: 40,
    lastBackup: 0,
  };
  const TAG_COLORS = ["#d64545", "#e08e0b", "#1f8f5f", "#0fb9b1", "#2d98da", "#4b7bec", "#8854d0", "#c2478d", "#6b7278"];

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const local = () => chrome.storage.local;

  async function get(key, dflt) { const o = await local().get(key); return o[key] ?? dflt; }
  async function all(prefix) {
    const keys = local().getKeys ? (await local().getKeys()).filter((k) => k.startsWith(prefix)) : null;
    const o = keys ? (keys.length ? await local().get(keys) : {}) : await local().get(null);
    return Object.entries(o).filter(([k]) => k.startsWith(prefix)).map(([, v]) => v);
  }
  async function cfg() {
    const c = await get("cfg", {});
    return { ...DEFAULT_CFG, ...c, privacy: { ...DEFAULT_CFG.privacy, ...c.privacy }, bot: { ...DEFAULT_CFG.bot, ...c.bot },
      ai: { ...DEFAULT_CFG.ai, ...c.ai }, sign: { ...DEFAULT_CFG.sign, ...c.sign }, bar: { ...DEFAULT_CFG.bar, ...c.bar },
      woo: { ...DEFAULT_CFG.woo, ...c.woo }, api: { ...DEFAULT_CFG.api, ...c.api } };
  }

  // Every write goes through the background worker so two pages can never overwrite each other.
  async function call(type, data = {}) {
    const r = await chrome.runtime.sendMessage({ type, ...data });
    if (!r) throw new Error("No reply from the extension. Reload this page.");
    if (r.error) throw new Error(r.error);
    return r.value;
  }
  const put = (key, value) => call("db.put", { key, value });
  const patch = (key, value) => call("db.patch", { key, value });
  const del = (keys) => call("db.del", { keys: [].concat(keys) });
  const patchContact = (info, value) => call("contact.patch", { info, value });
  const wa = (op, args) => call("wa", { op, args });

  const emptyContact = (info) => ({
    id: info.key, waId: info.waId || info.key, name: info.name || info.phone || "Unnamed", phone: info.phone || "",
    isGroup: !!info.isGroup, tags: [], stage: "", value: 0, closeDate: "", fields: {}, notes: [],
    deals: [], history: [], optOut: false, pinned: false, createdAt: Date.now(), updatedAt: Date.now(), stageAt: 0,
  });

  function money(n, c = "INR") {
    try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n || 0); }
    catch { return String(Math.round(n || 0)); }
  }
  const when = (t) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  const localInput = (t) => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const dayKey = (t = Date.now()) => localInput(t).slice(0, 10);

  function cleanPhone(raw, cc = "91") {
    let d = String(raw || "").replace(/\D/g, "").replace(/^00/, "");
    if (d.length === 11 && d[0] === "0") d = d.slice(1);
    if (d.length === 10) d = cc + d;
    return d.length >= 8 && d.length <= 15 ? d : "";
  }

  function fill(text, c, conf) {
    const now = new Date(), hr = now.getHours();
    const stage = conf.stages.find((s) => s.id === c.stage);
    // A contact saved only as a phone number has no usable first name.
    const named = c.name && !/^[+\d\s()-]+$/.test(c.name) && c.name !== "Unnamed";
    const vars = {
      name: named ? c.name : "", first_name: named ? c.name.trim().split(/\s+/)[0] : "", phone: c.phone || "",
      stage: stage ? stage.name : "", value: c.value ? money(c.value, conf.currency) : "",
      date: now.toLocaleDateString("en-IN"), time: now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }),
      greeting: hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening",
    };
    for (const f of conf.fields) vars[f.name.toLowerCase().replace(/\s+/g, "_")] = (c.fields || {})[f.id] || "";
    Object.assign(vars, c.vars || {});
    // {Hi|Hello|Namaste} picks one at random.
    text = String(text || "").replace(/\{([^{}|]*\|[^{}]*)\}/g, (_, o) => { const l = o.split("|"); return l[Math.floor(Math.random() * l.length)]; });
    // Only tidy the gap an empty variable leaves behind; the rest of the text is untouched.
    return String(text || "").replace(/([ \t]?)\{([a-z0-9_]+)\}/gi, (m, sp, k) => {
      k = k.toLowerCase();
      if (!(k in vars)) return m;
      return vars[k] === "" || vars[k] == null ? "" : sp + vars[k];
    });
  }

  // Older records hold {text, fileId}; newer ones hold a list of typed messages.
  const msgsOf = (o) => (o?.msgs?.length ? o.msgs : o && (o.text || o.reply || o.fileId) ? [{ type: o.fileId ? "media" : "text", text: o.text || o.reply || "", fileId: o.fileId || "" }] : []);
  const MSG_TYPES = [["text", "Text"], ["media", "Image, video or document"], ["voice", "Voice note"], ["poll", "Poll"], ["contact", "Contact card"], ["location", "Location"], ["list", "List menu (business numbers only)"]];
  const msgText = (m) => ({ media: "[file] ", voice: "[voice note] ", poll: "[poll] ", contact: "[contact] ", location: "[location] ", list: "[list] " }[m.type] || "") + (m.text || m.name || "");
  const preview = (o) => msgsOf(o).map(msgText).join("\n");
  function msgProblem(msgs) {
    if (!msgs.length) return "Write at least one message";
    for (const m of msgs) {
      if (m.type === "text" && !m.text) return "A text message is empty";
      if ((m.type === "media" || m.type === "voice") && !m.fileId) return "Attach a file";
      if ((m.type === "poll" || m.type === "list") && (!m.text || (m.options || []).length < 2)) return "Polls and lists need a question and at least two options";
      if (m.type === "contact" && !m.phone) return "The contact card needs a phone number";
      if (m.type === "location" && (m.lat === "" || m.lng === "" || isNaN(m.lat) || isNaN(m.lng))) return "The location needs latitude and longitude";
    }
    return "";
  }

  function tabMatch(tab, c, chat) {
    if (tab.unread && !(chat && chat.unread)) return false;
    if (tab.pinned && !(c && c.pinned)) return false;
    if (tab.stages?.length && !(c && tab.stages.includes(c.stage))) return false;
    if (tab.tags?.length && !(c && c.tags.some((t) => tab.tags.includes(t)))) return false;
    return !!(tab.unread || tab.pinned || tab.stages?.length || tab.tags?.length);
  }

  function parseCSV(text) {
    const rows = [];
    let row = [], cell = "", q = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
      } else if (ch === '"') q = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell); cell = "";
        if (row.some((x) => x.trim())) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some((x) => x.trim())) rows.push(row);
    return rows;
  }
  // Leading = + - @ would run as a formula in Excel, so neutralise it.
  const csvCell = (v) => { let s = String(v ?? ""); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };

  // DOM builder. Text is always set as text, never parsed as HTML.
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "class") el.className = v;
      else if (k === "style") el.style.cssText = v;
      else if (k === "checked" || k === "selected" || k === "disabled") el[k] = v;
      else if (k === "value") continue;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    if (props && props.value != null) el.value = props.value; // after children, so <select> works
    return el;
  }
  // Like append, but skips null and false instead of printing them.
  const add = (el, ...kids) => { el.append(...kids.flat(Infinity).filter((k) => k != null && k !== false)); return el; };
  const opts = (list, sel) => list.map(([v, t]) => h("option", { value: v, selected: v === sel }, t));

  self.CRM = { PREFIX, DEFAULT_CFG, TAG_COLORS, uid, get, all, cfg, call, put, patch, del, patchContact, wa, emptyContact, money, when, localInput, dayKey, cleanPhone, fill, tabMatch, parseCSV, csvCell, h, add, opts, msgsOf, MSG_TYPES, msgText, preview, msgProblem };
})();
