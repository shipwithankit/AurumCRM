// The tab bar and side panel inside WhatsApp Web. Lives in a closed shadow root so styles never collide.
(() => {
  if (document.getElementById("wpcrm-host")) return;
  const { PREFIX, TAG_COLORS, uid, get, all, cfg, put, del, patchContact, call, money, when, localInput, fill, tabMatch, h, add, opts, msgsOf, preview } = CRM;

  // ---------- bridge to the page ----------
  const waiting = new Map();
  let seq = 0;
  const run = Math.random().toString(36).slice(2);
  function bridge(op, args, timeout = 60000) {
    return new Promise((res, rej) => {
      const id = run + ++seq;
      const t = setTimeout(() => { waiting.delete(id); rej(new Error("WhatsApp did not respond")); }, timeout);
      waiting.set(id, { res, rej, t });
      window.postMessage({ lwc: true, dir: "req", id, op, args }, location.origin);
    });
  }
  window.addEventListener("message", (e) => {
    const m = e.data;
    if (e.source !== window || !m || !m.lwc) return;
    if (m.dir === "res" && waiting.has(m.id)) {
      const w = waiting.get(m.id);
      waiting.delete(m.id); clearTimeout(w.t);
      m.error ? w.rej(new Error(m.error)) : w.res(m.value);
    } else if (m.dir === "evt") {
      if (m.name === "ready") { S.ready = true; refreshAll(); }
      if (m.name === "active") loadActive();
      if (m.name === "outgoing") { call("evt.outgoing", { data: m.data }).catch(() => {}); refreshSoon(); }
      if (m.name === "message") { call("evt.message", { data: m.data }).catch(() => {}); refreshSoon(); }
    }
  });
  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (m?.type !== "wa") return;
    bridge(m.op, m.args, m.op === "ping" ? 3000 : 90000).then((value) => reply({ value }), (e) => reply({ error: e.message }));
    return true;
  });
  const alive = () => !!chrome.runtime?.id;

  // ---------- state ----------
  const S = { ready: false, open: true, view: "contact", active: null, contact: null, conf: null, chats: [], contacts: new Map(), tabs: [], tpls: [], tasks: [], flows: [], seqs: [], enrs: [], run: null, aiOut: "", folder: "", tab: "all", q: "", menu: null, fallback: null };

  const css = `
:host{all:initial}*{box-sizing:border-box}
.r{--ink:#111b21;--mut:#5b6b75;--line:#e3e7ea;--bg:#fff;--soft:#f0f2f5;--go:#008069;--goh:#017561;--goink:#fff;--tint:#d9fdd3;--tintink:#005c4b;--due:#a15c00;--bad:#c5283d;--wall:#efeae2;--bub:#d9fdd3;font:13.5px/1.45 "Segoe UI Variable Text","Segoe UI","Helvetica Neue",system-ui,sans-serif;color:var(--ink)}
.r.dark{--ink:#e9edef;--mut:#9aa9b2;--line:#2a3942;--bg:#111b21;--soft:#202c33;--go:#00a884;--goh:#06bf97;--goink:#0b141a;--tint:#0a332c;--tintink:#7fe3c8;--due:#ffbc5e;--bad:#f58d98;--wall:#0b141a;--bub:#005c4b}
.r>*{pointer-events:auto}
.bar{position:fixed;top:0;left:0;right:0;height:46px;background:var(--bg);border-bottom:1px solid var(--line);display:flex;align-items:center;gap:6px;padding:0 12px}
.brand{font-weight:700;letter-spacing:-.01em;margin-right:8px;white-space:nowrap;color:var(--go);font-size:15px}
.tabs{display:flex;gap:6px;overflow-x:auto;flex:1;scrollbar-width:none;padding:2px}
button{font:inherit;color:inherit;border:1px solid var(--line);background:var(--bg);border-radius:99px;padding:6px 13px;cursor:pointer;white-space:nowrap;flex:none;transition:background .12s}
button:hover{background:var(--soft)}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--go);outline-offset:1px}
button:disabled{opacity:.55;cursor:default}
button.p{background:var(--go);border-color:var(--go);color:var(--goink);font-weight:600}button.p:hover{background:var(--goh)}
button.g{border-color:transparent;background:transparent}button.g:hover{background:var(--soft)}
.tab{border-color:var(--line);color:var(--mut);padding:4px 12px}.tab[aria-selected=true]{background:var(--tint);border-color:transparent;color:var(--tintink);font-weight:600}
.n{font-size:11.5px;margin-left:6px;font-variant-numeric:tabular-nums;font-weight:600}
.side{position:fixed;top:46px;right:0;bottom:0;width:340px;background:var(--bg);border-left:1px solid var(--line);display:flex;flex-direction:column}
.views{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid var(--line)}
.views button{border:0;border-radius:0;padding:12px 4px;color:var(--mut)}.views button[aria-selected=true]{color:var(--go);font-weight:600;box-shadow:inset 0 -3px var(--go)}
.body{flex:1;overflow-y:auto;padding:16px;scrollbar-width:thin}
h2{font-size:17px;line-height:1.25;margin:0;overflow-wrap:anywhere}.mut{color:var(--mut)}.sm{font-size:12.5px}
.av{flex:none;width:44px;height:44px;border-radius:50%;background:var(--a);color:#fff;display:grid;place-items:center;font-weight:600;font-size:16px}
.sec{border-top:1px solid var(--line);margin-top:16px;padding-top:14px}
.lab{display:block;font-size:12.5px;color:var(--mut);margin:0 0 4px}
input,select,textarea{font:inherit;color:inherit;background:var(--soft);border:1px solid transparent;border-radius:9px;padding:8px 10px;width:100%}
input:focus,select:focus,textarea:focus{background:var(--bg);border-color:var(--go)}
select option{background:var(--bg);color:var(--ink)}::placeholder{color:var(--mut);opacity:1}
input[type=checkbox]{width:17px;height:17px;accent-color:var(--go);flex:none}textarea{resize:vertical;min-height:62px}
.row{display:flex;gap:8px;align-items:center}.row>*{min-width:0}.grow{flex:1}.two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.fld{margin-bottom:10px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px}
.chip{border-radius:99px;padding:2px 10px;font-size:12.5px;border:1px solid transparent;color:var(--ink);background:color-mix(in srgb,var(--c) 20%,var(--bg))}
.chip:hover{text-decoration:line-through}
.note{background:var(--soft);border-radius:10px;padding:9px 11px;margin-top:8px;white-space:pre-wrap;overflow-wrap:anywhere}
.note .sm{display:flex;justify-content:space-between;margin-top:4px}
.x{border:0;background:none;padding:0 4px;color:var(--mut)}.x:hover{color:var(--bad);background:none}
.card{border:1px solid var(--line);border-radius:12px;padding:11px;margin-bottom:10px}.card p{background:var(--bub);color:var(--ink);border-radius:10px 2px 10px 10px;padding:7px 10px;margin:7px 0 10px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:8.4em;overflow:auto}.card p:empty{display:none}
.due{color:var(--due);font-weight:600}.bad{color:var(--bad)}
.li{display:flex;width:100%;justify-content:space-between;border:0;border-bottom:1px solid var(--line);border-radius:0;padding:11px 4px;text-align:left;overflow:hidden}.li .n{background:#25d366;color:#0b141a;border-radius:99px;min-width:20px;text-align:center;padding:1px 6px}
.menu{position:fixed;top:50px;right:130px;background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:12px 14px;box-shadow:0 8px 28px #0b141a33;width:220px}
.menu label{display:flex;gap:9px;align-items:center;padding:6px 0}
.slash{position:fixed;background:var(--bg);border:1px solid var(--line);border-radius:14px;box-shadow:0 8px 28px #0b141a33;overflow:hidden}.slash button{display:block;width:100%;text-align:left;border:0;border-radius:0;white-space:normal;padding:9px 14px}.slash button[aria-selected=true]{background:var(--tint)}
.toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#111b21;color:#fff;border-radius:10px;padding:10px 16px;max-width:420px}.dark .toast{background:#e9edef;color:#111b21}
.empty{color:var(--mut);padding:26px 10px;text-align:center}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;

  const host = h("div", { id: "wpcrm-host" });
  const shadow = host.attachShadow({ mode: "closed" });
  const root = h("div", { class: "r" });
  shadow.append(h("style", {}, css), root);
  // WhatsApp has global shortcuts; keep typing in the panel from reaching them.
  for (const ev of ["keydown", "keypress", "keyup", "paste"]) host.addEventListener(ev, (e) => e.stopPropagation());
  document.documentElement.append(host);

  const bar = h("div", { class: "bar" }), side = h("div", { class: "side" }), layer = h("div", {});
  root.append(bar, side, layer);

  function toast(msg) { layer.querySelector(".toast")?.remove(); const t = h("div", { class: "toast", role: "status" }, msg); layer.append(t); setTimeout(() => t.remove(), 3500); }
  const act = (fn) => async (e) => { try { await fn(e); } catch (err) { toast(err.message); } };

  // ---------- loading ----------
  async function loadData() {
    if (!alive()) return;
    const [conf, cs, tabs, tpls, tasks, flows, seqs, enrs] = await Promise.all([cfg(), all(PREFIX.contact), all(PREFIX.tab), all(PREFIX.tpl), all(PREFIX.task), all(PREFIX.flow), all(PREFIX.seq), all(PREFIX.enr)]);
    S.flows = flows.filter((f) => f.enabled); S.seqs = seqs; S.enrs = enrs;
    S.conf = conf;
    S.contacts = new Map(cs.map((c) => [c.id, c]));
    S.tabs = tabs.sort((a, b) => a.createdAt - b.createdAt);
    S.tpls = tpls.filter((t) => t.active !== false).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || a.title.localeCompare(b.title));
    S.tasks = tasks.sort((a, b) => a.at - b.at);
    S.contact = find(S.active);
    S.run = S.active ? await get(PREFIX.run + S.active.key) : null;
    S.pausedTill = S.active ? (await get("pauses", {}))[S.active.key] || 0 : 0;
    const cl = document.documentElement.classList;
    for (const k of ["names", "photos", "previews", "messages", "chat"]) cl.toggle("wpcrm-" + k, !!conf.privacy[k]);
  }
  const find = (i) => i && (S.contacts.get(i.key) || S.contacts.get(i.waId) || S.contacts.get("name:" + i.name) || null);
  async function loadChats() { if (S.ready) try { S.chats = await bridge("chats"); } catch {} }
  async function loadActive() {
    if (!S.ready) return;
    try {
      const a = await bridge("active", {}, 5000);
      if (a?.key === S.active?.key) return;
      S.active = a; S.contact = find(a); drafts.clear(); S.aiOut = "";
      S.run = a ? await get(PREFIX.run + a.key) : null;
      S.pausedTill = a ? (await get("pauses", {}))[a.key] || 0 : 0;
      drawSide();
    } catch {}
  }
  async function refreshAll() { await loadData(); await loadChats(); S.active = null; await loadActive(); draw(); }
  let soon;
  function refreshSoon() { clearTimeout(soon); soon = setTimeout(async () => { if (!alive()) return; await loadData(); await loadChats(); drawBar(); if (!typing()) drawSide(); if (S.tab.startsWith("t:") || ["unreplied", "radar"].includes(S.tab)) applyTab(false); }, 700); }
  const typing = () => ["INPUT", "TEXTAREA", "SELECT"].includes(shadow.activeElement?.tagName);

  // ---------- tab bar ----------
  const tabChats = (t) => S.chats.filter((c) => !c.archived && tabMatch(t, find(c), c));
  async function applyTab(redraw = true) {
    S.fallback = null;
    const t = S.tabs.find((x) => "t:" + x.id === S.tab);
    const pickBar = { unreplied: (c) => !c.mine && !c.isGroup, radar: (c) => find(c)?.pinned }[S.tab];
    try {
      if (pickBar) await bridge("filter", { type: "custom", ids: S.chats.filter((c) => !c.archived && pickBar(c)).map((c) => c.waId) });
      else if (S.tab === "personal") await bridge("filter", { type: "personal" });
      else if (S.tab === "unread") await bridge("filter", { type: "unread" });
      else if (S.tab === "groups") await bridge("filter", { type: "group" });
      else if (t) await bridge("filter", { type: "custom", ids: tabChats(t).map((c) => c.waId) });
      else await bridge("filter", { type: "all" });
    } catch {
      // If WhatsApp changes its list internals, show the matches in the side panel instead.
      S.fallback = pickBar ? S.chats.filter(pickBar) : S.tab === "personal" ? S.chats.filter((c) => !c.isGroup) : S.tab === "unread" ? S.chats.filter((c) => c.unread) : S.tab === "groups" ? S.chats.filter((c) => c.isGroup) : t ? tabChats(t) : null;
      S.open = true;
      redraw = true;
    }
    if (redraw) draw();
  }
  function tabBtn(id, label, n) {
    return h("button", { class: "tab", role: "tab", "aria-selected": String(S.tab === id), onclick: act(() => { S.tab = id; drawBar(); return applyTab(); }) }, label, n ? h("span", { class: "n" }, n) : null);
  }
  function drawBar() {
    root.classList.toggle("dark", document.body.classList.contains("dark"));
    const due = S.tasks.filter((t) => ["due", "missed", "unknown"].includes(t.status)).length;
    bar.replaceChildren();
    add(bar,
      h("span", { class: "brand" }, "AurumCRM"),
      h("div", { class: "tabs", role: "tablist" },
        tabBtn("all", "All"), S.conf?.bar.unread ? tabBtn("unread", "Unread", S.chats.filter((c) => c.unread && !c.archived).length) : null,
        S.conf?.bar.unreplied ? tabBtn("unreplied", "Needs reply", S.chats.filter((c) => !c.archived && !c.isGroup && !c.mine).length) : null,
        S.conf?.bar.radar ? tabBtn("radar", "Radar", S.chats.filter((c) => find(c)?.pinned).length) : null,
        S.conf?.bar.personal ? tabBtn("personal", "Personal") : null, S.conf?.bar.groups ? tabBtn("groups", "Groups") : null,
        S.tabs.map((t) => tabBtn("t:" + t.id, t.name, tabChats(t).length)),
        h("button", { class: "g", title: "Create a custom tab", "aria-label": "Create a custom tab", onclick: () => call("dashboard", { hash: "#tabs" }) }, "+")),
      S.ready ? null : h("span", { class: "mut sm" }, "Waiting for WhatsApp…"),
      due ? h("button", { class: "g due", onclick: () => { S.open = true; S.view = "tasks"; draw(); } }, due + " due") : null,
      h("button", { class: "g", "aria-expanded": String(!!S.menu), onclick: () => { S.menu = !S.menu; drawMenu(); } }, "Privacy"),
      h("button", { class: "g", onclick: () => call("dashboard", { hash: "#pipeline" }) }, "Dashboard"),
      h("button", { class: "g", onclick: () => { S.open = !S.open; draw(); } }, S.open ? "Hide panel" : "Show panel"));
  }
  function drawMenu() {
    layer.querySelector(".menu")?.remove();
    if (!S.menu || !S.conf) return;
    const p = S.conf.privacy;
    layer.append(h("div", { class: "menu" }, [["names", "Blur names"], ["photos", "Blur photos"], ["previews", "Blur chat previews"], ["messages", "Blur messages"], ["chat", "Hide the open chat"]].map(([k, l]) =>
      h("label", {}, h("input", { type: "checkbox", checked: p[k], onchange: act(async (e) => { S.conf.privacy = { ...S.conf.privacy, [k]: e.target.checked }; await CRM.patch("cfg", { privacy: S.conf.privacy }); }) }), l)),
      h("div", { class: "mut sm" }, "Hover an item to reveal it.")));
  }

  // ---------- side panel ----------
  const drafts = new Map(); // keeps half-typed notes when the panel redraws
  const draft = (k) => ({ value: drafts.get(k) || "", oninput: (e) => drafts.set(k, e.target.value) });

  function drawSide() {
    side.style.display = S.open ? "" : "none";
    document.documentElement.classList.add("wpcrm-on");
    document.documentElement.style.setProperty("--wpcrm-w", S.open ? "340px" : "0px");
    if (!S.open) return;
    const top = side.querySelector(".body")?.scrollTop || 0, same = side.dataset.k === S.view + S.active?.key;
    side.dataset.k = S.view + S.active?.key;
    const body = h("div", { class: "body" });
    if (S.fallback) body.append(h("div", {}, h("div", { class: "row" }, h("h2", { class: "grow" }, "Matching chats"), h("button", { class: "g", onclick: () => { S.fallback = null; drawSide(); } }, "Close")),
      S.fallback.length ? S.fallback.map(chatLi) : h("div", { class: "empty" }, "No chats match this tab yet.")));
    else if (!S.conf) body.append(h("div", { class: "empty" }, "Loading…"));
    else ({ contact: viewContact, replies: viewReplies, tasks: viewTasks, ai: viewAI })[S.view](body);
    side.replaceChildren(h("div", { class: "views", role: "tablist" }, [["contact", "Contact"], ["replies", "Replies"], ["tasks", "Reminders"], ["ai", "AI"]].map(([k, l]) =>
      h("button", { role: "tab", "aria-selected": String(S.view === k), onclick: () => { S.view = k; S.fallback = null; drawSide(); } }, l))), body);
    if (same) body.scrollTop = top;
  }
  function draw() { drawBar(); drawMenu(); drawSide(); }
  const chatLi = (c) => h("button", { class: "li", onclick: act(() => bridge("open", { id: c.waId, phone: c.phone })) }, h("span", {}, c.name), c.unread ? h("span", { class: "n" }, c.unread) : null);

  function avatar(name) {
    const t = String(name || "?").replace(/[^\p{L}\p{N} ]/gu, "").trim(), w = t.split(/\s+/), C = ["#02a698", "#1fa855", "#7f66ff", "#ff9a3d", "#d1497a", "#009de2", "#a5682a", "#5e6f7a"];
    let k = 0;
    for (const ch of t) k = (k * 31 + ch.codePointAt(0)) >>> 0;
    return h("span", { class: "av", style: `--a:${C[k % C.length]}`, "aria-hidden": "true" }, /^\d/.test(t) || !t ? "#" : ((w[0]?.[0] || "") + (w.length > 1 ? w.at(-1)[0] : "")).toUpperCase());
  }
  const noChat = () => h("div", { class: "empty" }, S.ready ? "Open a chat to see its CRM record." : "Waiting for WhatsApp to finish loading.");
  async function save(value) {
    const who = S.active;
    if (!who) return;
    const c = await patchContact(who, value);
    S.contacts.set(c.id, c);
    if (S.active?.key === who.key) S.contact = c;
  }

  function viewContact(body) {
    const a = S.active;
    if (!a) return body.append(noChat());
    const c = S.contact || CRM.emptyContact(a), conf = S.conf;
    const colour = (t) => conf.tags.find((x) => x.name === t)?.color || "#6b7278";
    const upd = (v) => act(async () => { await save(typeof v === "function" ? v() : v); drawSide(); drawBar(); });
    const change = (k, f = (x) => x) => act(async (e) => save({ [k]: f(e.target.value) }));

    add(body,
      h("div", { class: "row" }, avatar(c.name), h("div", { class: "grow" }, h("h2", {}, c.name), h("div", { class: "mut sm" }, a.isGroup ? "Group" : a.phone ? "+" + a.phone : "Number hidden by WhatsApp", S.contact ? "" : " · not in CRM yet")),
        h("button", { class: "g", title: c.pinned ? "Remove from radar" : "Keep on radar", "aria-pressed": String(c.pinned), onclick: upd({ pinned: !c.pinned }) }, c.pinned ? "★" : "☆")),
      S.contact ? null : h("button", { class: "p", style: "margin-top:10px;width:100%", onclick: upd({}) }, "Add to CRM"),
      c.optOut ? h("div", { class: "bad sm", style: "margin-top:8px" }, "Opted out: no chatbot, scheduled or campaign messages.") : null,
      h("div", { class: "sec" },
        h("div", { class: "fld" }, h("label", { class: "lab", for: "st" }, "Stage"), h("select", { id: "st", onchange: act(async (e) => { await save({ stage: e.target.value }); drawBar(); }) }, opts([["", "Not in pipeline"], ...conf.stages.map((s) => [s.id, s.name])], c.stage))),
        h("div", { class: "two" },
          h("div", { class: "fld" }, h("label", { class: "lab", for: "dv" }, "Deal value"), h("input", { id: "dv", type: "number", min: 0, value: c.value || "", onchange: change("value", (v) => Math.max(0, Number(v) || 0)) })),
          h("div", { class: "fld" }, h("label", { class: "lab", for: "cd" }, "Expected close"), h("input", { id: "cd", type: "date", value: c.closeDate || "", onchange: change("closeDate") })))),
      h("div", { class: "sec" }, h("span", { class: "lab" }, "Deals"),
        (c.deals || []).map((d) => h("div", { class: "row", style: "margin-bottom:6px" }, h("span", { class: "grow" }, d.title, " · ", money(d.value, conf.currency)),
          h("select", { style: "width:78px", "aria-label": "Status of " + d.title, onchange: act(async (e) => { await save({ deals: c.deals.map((x) => (x.id === d.id ? { ...x, status: e.target.value } : x)) }); drawSide(); }) }, opts([["open", "Open"], ["won", "Won"], ["lost", "Lost"]], d.status)),
          h("button", { class: "x", "aria-label": "Delete deal", onclick: upd({ deals: c.deals.filter((x) => x.id !== d.id) }) }, "×"))),
        h("div", { class: "row" }, h("input", { placeholder: "New deal", "aria-label": "Deal title", ...draft("dt") }), h("input", { type: "number", min: 0, placeholder: "Value", "aria-label": "Deal value", style: "width:84px;flex:none", ...draft("dn") }),
          h("button", { onclick: act(async () => { const t = (drafts.get("dt") || "").trim(), v = Number(drafts.get("dn")) || 0; if (!t) return; await save({ deals: [...(c.deals || []), { id: uid(), title: t, value: v, status: "open", at: Date.now() }] }); drafts.delete("dt"); drafts.delete("dn"); drawSide(); }) }, "Add"))),
      h("div", { class: "sec" }, h("span", { class: "lab" }, "Tags"),
        h("div", { class: "chips" }, c.tags.map((t) => h("button", { class: "chip", style: `--c:${colour(t)}`, title: "Remove " + t, onclick: upd({ removeTag: t }) }, t))),
        h("input", { list: "taglist", placeholder: "Add a tag and press Enter", "aria-label": "Add a tag", onkeydown: act(async (e) => {
          const t = e.target.value.trim().slice(0, 30);
          if (e.key !== "Enter" || !t) return;
          if (!conf.tags.some((x) => x.name === t)) await CRM.patch("cfg", { tags: [...conf.tags, { name: t, color: TAG_COLORS[conf.tags.length % TAG_COLORS.length] }] });
          await save({ addTag: t });
          await loadData(); drawSide(); drawBar();
        }) }),
        h("datalist", { id: "taglist" }, conf.tags.map((t) => h("option", { value: t.name })))),
      h("div", { class: "sec" }, conf.fields.map((f) => h("div", { class: "fld" }, h("label", { class: "lab", for: "f" + f.id }, f.name),
        h("input", { id: "f" + f.id, value: c.fields[f.id] || "", onchange: act((e) => save({ fields: { [f.id]: e.target.value } })) })))),
      h("div", { class: "sec" }, h("span", { class: "lab" }, "Notes"),
        h("textarea", { id: "nt", placeholder: "What did you discuss?", "aria-label": "New note", ...draft("note") }),
        h("button", { style: "margin-top:6px", onclick: act(async () => { const t = (drafts.get("note") || "").trim(); if (!t) return; await save({ addNote: t }); drafts.delete("note"); drawSide(); }) }, "Save note"),
        c.notes.map((n) => h("div", { class: "note" }, n.text, h("div", { class: "sm mut" }, when(n.at), h("button", { class: "x", "aria-label": "Delete note", onclick: upd({ removeNote: n.id }) }, "Delete"))))),
      a.isGroup ? null : h("div", { class: "sec" }, h("span", { class: "lab" }, "Automation"),
        S.run && ["waiting", "delayed", "running"].includes(S.run.status) ? h("div", { class: "row", style: "margin-bottom:8px" }, h("span", { class: "grow" }, "Flow running: " + S.run.flowName), h("button", { onclick: act(async () => { await call("flow.stop", { key: a.key }); await loadData(); drawSide(); }) }, "Stop")) : null,
        S.flows.length ? h("select", { "aria-label": "Start a chatbot flow", style: "margin-bottom:6px", onchange: act(async (e) => { if (!e.target.value) return; await call("flow.start", { id: e.target.value, info: a }); toast("Flow started"); setTimeout(() => loadData().then(drawSide), 800); }) }, opts([["", "Start a chatbot flow…"], ...S.flows.map((f) => [f.id, f.name])], "")) : null,
        S.seqs.length ? h("select", { "aria-label": "Start a follow-up sequence", style: "margin-bottom:6px", onchange: act(async (e) => { if (!e.target.value) return; await save({}); const n = await call("seq.enroll", { id: e.target.value, keys: [a.key] }); toast(n ? "Follow-up started" : "Already in this follow-up"); await loadData(); drawSide(); }) }, opts([["", "Start a follow-up…"], ...S.seqs.map((x) => [x.id, x.name])], "")) : null,
        S.enrs.filter((e) => e.key === a.key && e.status === "active").map((e) => h("div", { class: "row sm", style: "margin-bottom:6px" }, h("span", { class: "grow" }, (S.seqs.find((x) => x.id === e.seqId)?.name || "Follow-up") + ": step " + (e.step + 1) + " at " + when(e.nextAt)), h("button", { onclick: act(async () => { await call("seq.stop", { id: e.seqId, key: a.key }); await loadData(); drawSide(); }) }, "Stop"))),
        S.pausedTill > Date.now() ? h("div", { class: "row sm" }, h("span", { class: "grow mut" }, "Bot paused until " + when(S.pausedTill)), h("button", { onclick: act(async () => { await call("bot.pause", { key: a.key, minutes: -1 }); await loadData(); drawSide(); }) }, "Resume")) : h("button", { onclick: act(async () => { await call("bot.pause", { key: a.key, minutes: 1440 }); await loadData(); drawSide(); }) }, "Pause bot here for a day"),
        h("label", { class: "row", style: "margin-top:8px" }, h("input", { type: "checkbox", checked: !!c.aiOff, onchange: act((e) => save({ aiOff: e.target.checked })) }), "Never use the AI bot here")),
      c.history?.length ? h("details", { class: "sec" }, h("summary", { class: "mut" }, "Activity"), c.history.slice(0, 30).map((x) => h("div", { class: "sm", style: "margin-top:5px" }, x.text, h("span", { class: "mut" }, " · " + when(x.at))))) : null,
      h("div", { class: "sec" }, h("label", { class: "row" }, h("input", { type: "checkbox", checked: c.optOut, onchange: act(async (e) => { await save({ optOut: e.target.checked }); drawSide(); }) }), "Opted out of automated messages")));
  }

  const composerBox = () => document.querySelector("#main footer [contenteditable='true']");
  const boxText = () => (composerBox()?.innerText || "").replace(/\u200b/g, "").trim();
  async function insert(text, replace) {
    const box = composerBox();
    if (!box) throw new Error("Open a chat first");
    box.focus();
    if (replace) {
      document.execCommand("selectAll");
      await new Promise((r) => setTimeout(r, 60));
      if (!text) { document.execCommand("delete"); return; }
    }
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    const handled = !box.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    if (!handled) document.execCommand("insertText", false, text);
  }
  async function sendTpl(t, btn) {
    const a = S.active;
    if (!a) throw new Error("Open a chat first");
    if (t.confirm && !confirm(`Send "${t.title}" to ${a.name}?`)) return;
    if (btn) btn.disabled = true;
    try { await call("contact.send", { info: a, tpl: t }); toast("Sent to " + a.name); } finally { if (btn) btn.disabled = false; }
  }
  // Type "/" in WhatsApp's message box to search templates.
  let pick = null, sel = 0;
  function slashDraw() {
    layer.querySelector(".slash")?.remove();
    const t = boxText(), box = composerBox();
    pick = null;
    if (!box || !t.startsWith("/") || t.includes("\n") || t.length > 30 || document.activeElement !== box) return;
    const q = t.slice(1).toLowerCase();
    const hits = S.tpls.filter((x) => (x.shortcut || "").toLowerCase().startsWith(q) || x.title.toLowerCase().includes(q)).sort((x, y) => ((y.shortcut || "").toLowerCase() === q) - ((x.shortcut || "").toLowerCase() === q)).slice(0, 7);
    if (!hits.length) return;
    sel = Math.min(sel, hits.length - 1);
    pick = hits;
    const r = box.getBoundingClientRect();
    layer.append(h("div", { class: "slash", role: "listbox", style: `left:${r.left}px;bottom:${innerHeight - r.top + 14}px;width:${Math.min(440, r.width)}px` }, hits.map((x, i) => h("button", { role: "option", "aria-selected": String(i === sel), onmousedown: (e) => { e.preventDefault(); slashUse(x); } }, h("b", {}, x.title), x.shortcut ? h("span", { class: "mut sm" }, "  /" + x.shortcut) : null, h("div", { class: "mut sm" }, preview(x).slice(0, 70))))));
  }
  function slashUse(t) {
    layer.querySelector(".slash")?.remove();
    pick = null; sel = 0;
    const one = msgsOf(t).length === 1 && msgsOf(t)[0].type === "text";
    act(async () => {
      if (one) return insert(fill(msgsOf(t)[0].text, S.contact || CRM.emptyContact(S.active), S.conf), true);
      await insert("", true);
      await sendTpl(t);
    })();
  }
  document.addEventListener("input", () => { if (composerBox()?.contains(document.activeElement)) setTimeout(slashDraw, 30); }, true);
  document.addEventListener("focusout", () => setTimeout(slashDraw, 150), true);
  document.addEventListener("keydown", (e) => {
    if (!pick || document.activeElement !== composerBox()) return;
    if (!["ArrowDown", "ArrowUp", "Enter", "Escape", "Tab"].includes(e.key)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === "ArrowDown") sel = (sel + 1) % pick.length;
    else if (e.key === "ArrowUp") sel = (sel + pick.length - 1) % pick.length;
    else if (e.key === "Escape") { layer.querySelector(".slash")?.remove(); pick = null; return; }
    else return slashUse(pick[sel]);
    slashDraw();
  }, true);

  function viewAI(body) {
    const a = S.active;
    const out = h("textarea", { style: "min-height:150px;margin-top:10px", "aria-label": "AI result", value: S.aiOut, oninput: (e) => { S.aiOut = e.target.value; } });
    const note = h("div", { class: "mut sm", role: "status" });
    const lang = h("input", { placeholder: "Language, for example Hindi", "aria-label": "Translate to", ...draft("lang") });
    const runAI = (kind, data) => act(async () => {
      if (!a) throw new Error("Open a chat first");
      note.textContent = "Thinking…";
      try { S.aiOut = await call("ai", { kind, data: { info: a, ...(data ? data() : {}) } }); if (S.active?.key === a.key) out.value = S.aiOut; } finally { note.textContent = ""; }
    });
    const draftText = () => { const t = S.aiOut || boxText(); if (!t) throw new Error("Type something in the message box first"); return t; };
    body.append(a ? h("h2", { style: "margin-bottom:10px" }, a.name) : noChat(),
      h("div", { class: "chips" },
        h("button", { class: "p", onclick: runAI("suggest") }, "Suggest a reply"), h("button", { onclick: runAI("summary") }, "Summarise chat"),
        h("button", { onclick: runAI("improve", () => ({ text: draftText() })) }, "Improve my text"), h("button", { onclick: runAI("transcribe") }, "Transcribe last voice note")),
      h("div", { class: "row" }, lang, h("button", { onclick: runAI("translate", () => ({ text: draftText(), lang: drafts.get("lang") || "English" })) }, "Translate")),
      note, out,
      h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "p", onclick: act(() => S.aiOut && insert(S.aiOut, true)) }, "Put in message box"),
        h("button", { onclick: act(async () => { if (!S.aiOut) return; await save({ addNote: S.aiOut }); toast("Saved as a note"); }) }, "Save as note")),
      h("p", { class: "mut sm" }, "These buttons send recent messages from this chat to the AI provider you set up."));
  }
  function viewReplies(body) {
    const a = S.active, c = a && (S.contact || CRM.emptyContact(a));
    const list = h("div", { style: "margin-top:10px" });
    const fillList = () => {
      const q = S.q.toLowerCase();
      const hits = S.tpls.filter((t) => (!S.folder || t.folder === S.folder) && (t.title + " " + (t.shortcut || "") + " " + preview(t)).toLowerCase().includes(q));
      list.replaceChildren(...(hits.length ? hits.map((t) => {
        const one = msgsOf(t).length === 1 && msgsOf(t)[0].type === "text";
        return h("div", { class: "card" }, h("b", {}, (t.pinned ? "★ " : "") + t.title), t.shortcut ? h("span", { class: "mut sm" }, " /" + t.shortcut) : null, h("p", {}, c ? fill(preview(t), c, S.conf) : preview(t)),
          h("div", { class: "row" },
            one ? h("button", { class: "p", onclick: act(() => { if (!a) throw new Error("Open a chat first"); return insert(fill(msgsOf(t)[0].text, c, S.conf)); }) }, "Insert") : null,
            h("button", { class: one ? "" : "p", onclick: act((e) => sendTpl(t, e.currentTarget)) }, "Send now")));
      }) : [h("div", { class: "empty" }, S.tpls.length ? "No template matches." : "No templates yet.")]));
    };
    const folders = [...new Set(S.tpls.map((t) => t.folder).filter(Boolean))];
    if (folders.length) body.append(h("select", { "aria-label": "Folder", style: "margin-bottom:8px", onchange: (e) => { S.folder = e.target.value; fillList(); } }, opts([["", "All folders"], ...folders.map((f) => [f, f])], S.folder)));
    body.append(h("input", { type: "search", placeholder: "Search, or type / in the message box", "aria-label": "Search templates", value: S.q, oninput: (e) => { S.q = e.target.value; fillList(); } }), list,
      h("button", { onclick: () => call("dashboard", { hash: "#templates" }) }, "Manage templates"));
    fillList();
  }

  function viewTasks(body) {
    const a = S.active;
    if (a) {
      const at = h("input", { id: "ta", type: "datetime-local", value: drafts.get("at") || localInput(Date.now() + 3600000), oninput: (e) => drafts.set("at", e.target.value) });
      const kind = h("select", { id: "tk", onchange: (e) => drafts.set("kind", e.target.value) }, opts([["reminder", "Remind me"], ["message", "Send a message"], ["appointment", "Appointment"]], drafts.get("kind") || "reminder"));
      const rep = h("select", { id: "tr" }, opts([["", "Once"], ["daily", "Daily"], ["weekly", "Weekly"], ["monthly", "Monthly"]], ""));
      body.append(h("h2", {}, S.contact?.name || a.name),
        h("div", { class: "fld", style: "margin-top:10px" }, h("label", { class: "lab", for: "tk" }, "What"), kind),
        h("div", { class: "two" }, h("div", { class: "fld" }, h("label", { class: "lab", for: "ta" }, "When"), at), h("div", { class: "fld" }, h("label", { class: "lab", for: "tr" }, "Repeat"), rep)),
        h("textarea", { placeholder: "Follow-up note, or the message to send", "aria-label": "Text", ...draft("task") }),
        h("button", { class: "p", style: "margin-top:6px", onclick: act(async () => {
          const t = new Date(at.value).getTime(), text = (drafts.get("task") || "").trim();
          if (!t || t <= Date.now()) throw new Error("Pick a time in the future");
          if (kind.value === "message" && !text) throw new Error("Write the message to send");
          const id = uid();
          await save({});
          await put(PREFIX.task + id, { id, kind: kind.value, leadMin: kind.value === "appointment" ? 15 : 0, key: a.key, waId: a.waId, phone: a.phone, name: S.contact?.name || a.name, text, at: t, repeat: rep.value, status: "pending", createdAt: Date.now() });
          drafts.clear(); toast("Scheduled for " + when(t)); await loadData(); draw();
        }) }, "Schedule"),
        h("div", { class: "mut sm", style: "margin-top:6px" }, "Scheduled messages need this browser and WhatsApp Web open at that time."));
    } else body.append(noChat());
    const mine = S.tasks.filter((t) => ["pending", "due", "missed", "unknown", "failed"].includes(t.status) && (["due", "missed", "unknown"].includes(t.status) || t.key === a?.key));
    body.append(h("div", { class: "sec" }, h("span", { class: "lab" }, "Due now, and planned for this chat"), mine.length ? mine.map((t) => h("div", { class: "card" },
      h("b", {}, t.name), h("div", { class: "sm " + (t.status === "due" ? "due" : ["missed", "failed", "unknown"].includes(t.status) ? "bad" : "mut") }, (t.kind === "message" ? "Message · " : "Reminder · ") + when(t.at) + (t.status === "pending" ? "" : " · " + t.status)),
      t.error ? h("div", { class: "sm bad" }, t.error) : null, h("p", {}, t.text),
      h("div", { class: "row" },
        t.status !== "pending" ? h("button", { class: "p", onclick: act(() => CRM.patch(PREFIX.task + t.id, { status: "done" })) }, "Done") : null,
        t.key !== a?.key && !t.key.startsWith("name:") ? h("button", { onclick: act(() => bridge("open", { id: t.waId || t.key, phone: t.phone })) }, "Open chat") : null,
        h("button", { onclick: act(() => del(PREFIX.task + t.id)) }, "Delete")))) : h("div", { class: "empty" }, "Nothing due.")));
  }

  // ---------- go ----------
  chrome.storage.onChanged.addListener((ch, area) => { if (area === "local") refreshSoon(); });
  new MutationObserver(() => root.classList.toggle("dark", document.body.classList.contains("dark"))).observe(document.body, { attributes: true, attributeFilter: ["class"] });
  loadData().then(draw);
  const timer = setInterval(async () => {
    if (!alive()) { // the extension was reloaded or removed
      clearInterval(timer); host.remove(); document.documentElement.classList.remove("wpcrm-on");
      return;
    }
    if (S.ready) return loadActive();
    try { if ((await bridge("ping", {}, 1500)).ready) { S.ready = true; refreshAll(); } } catch {}
  }, 2000);
  setInterval(() => { if (alive() && S.ready) loadChats().then(drawBar); }, 60000);
})();
