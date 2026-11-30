// ---------- shell ----------
const PAGES = [
  ["Sales"], ["pipeline", "Pipeline", pipeline], ["contacts", "Contacts", contacts], ["calendar", "Calendar", calendar], ["tasks", "Reminders", tasks],
  ["Messages"], ["templates", "Templates", templates], ["bulk", "Bulk messages", bulk], ["followups", "Follow-ups", followups], ["status", "Status", statusPage],
  ["Automation"], ["flows", "Chatbot flows", flowsPage], ["chatbot", "Keyword rules", chatbot], ["ai", "AI", aiPage], ["orders", "Order updates", orders], ["webhooks", "Webhooks", webhooks], ["api", "Local API", apiPage],
  ["Tools"], ["leads", "Map leads", leads], ["validator", "Number check", validator], ["tools", "Link and signature", tools], ["tabs", "Custom tabs", tabs], ["settings", "Settings", settings],
];
const OLD = { replies: "templates", campaigns: "bulk" };
const route = () => { const [p, id] = location.hash.slice(1).split("/"); return [OLD[p] || p, id]; };
const page = () => PAGES.find((p) => p.length > 1 && p[0] === (route()[0] === "flow" ? "flows" : route()[0])) || PAGES[1];

async function load() {
  const [conf, contacts, tpls, tasks, camps, rules, tabs, flows, seqs, enrs, hooks, stats, leads, runs, sentToday, secret, woo, apiState, aiLast] = await Promise.all([cfg(), ...["contact", "tpl", "task", "camp", "rule", "tab", "flow", "seq", "enr", "hook", "stat", "lead", "run"].map((k) => all(PREFIX[k])), get("sent:" + dayKey(), 0), get("secret", {}), get("woo"), get("apiState"), get("aiLast")]);
  const byTime = (a, b) => (a.createdAt || 0) - (b.createdAt || 0);
  Object.assign(D, {
    conf, contacts: contacts.map((c) => ({ ...c, fields: c.fields || {}, notes: c.notes || [], tags: c.tags || [] })).sort((a, b) => a.name.localeCompare(b.name)), tpls: tpls.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || a.title.localeCompare(b.title)), tasks: tasks.sort((a, b) => a.at - b.at),
    camps: camps.sort((a, b) => b.createdAt - a.createdAt), rules: rules.sort((a, b) => (a.order || 0) - (b.order || 0)), tabs: tabs.sort(byTime), flows: flows.sort(byTime), seqs: seqs.sort(byTime), enrs, hooks: hooks.sort(byTime), stats: stats.sort((a, b) => b.at - a.at), leads: leads.sort((a, b) => b.at - a.at), runs, sentToday, secret, woo, apiState, aiLast,
  });
}
function drawNav() {
  const due = D.tasks.filter((t) => ["due", "missed", "unknown"].includes(t.status)).length, stale = D.contacts.length && Date.now() - D.conf.lastBackup > 7 * 864e5;
  $("#nav").replaceChildren(h("div", { class: "brand" }, h("span", { class: "logo" }, icon("chat")), "AurumCRM"), ...PAGES.map((p) => p.length === 1 ? h("div", { class: "sect" }, p[0]) : h("a", { href: "#" + p[0], "aria-current": page()[0] === p[0] ? "page" : null }, icon(p[0]), h("span", { class: "grow" }, p[1]), p[0] === "tasks" && due ? h("span", { class: "count" }, due) : null)),
    h("div", { class: "foot" }, stale ? h("div", { class: "due", style: "margin-bottom:8px" }, h("a", { href: "#settings", style: "padding:0;color:inherit" }, "Back up your data")) : null, h("span", { class: "dot" + (D.online ? " on" : "") }), D.online ? "WhatsApp connected" : h("a", { href: "https://web.whatsapp.com/", target: "_blank", style: "padding:0;display:inline" }, "Open WhatsApp Web"),
      h("div", { class: "theme", role: "group", "aria-label": "Theme" }, [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]].map(([k, l]) => h("button", { "aria-pressed": String((localStorage.theme || "auto") === k), onclick: () => { localStorage.theme = k; applyTheme(); drawNav(); } }, l)))));
}
let navAt = "";
function showCurrent() { if (navAt === page()[0]) return; navAt = page()[0]; $("#nav [aria-current=page]")?.scrollIntoView({ block: "nearest" }); }
function applyTheme() { document.documentElement.dataset.theme = localStorage.theme || "auto"; }
applyTheme();
function render() {
  if (document.querySelector("dialog[open]")) return;
  const [p, id] = route(), m = $("#main");
  drawNav(); showCurrent();
  if (p === "flow") {
    if (builder?.id === id && m.querySelector(".fb")) return; // never redraw over unsaved work
    m.className = "full"; m.replaceChildren();
    return flowBuilder(m, id);
  }
  builder = null;
  m.className = "";
  const x = m.querySelector(".board")?.scrollLeft || 0, y = scrollY;
  m.replaceChildren();
  page()[2](m);
  const b = m.querySelector(".board");
  if (b) b.scrollLeft = x;
  scrollTo(0, y);
}
async function refresh() { await load(); render(); }
let soon, lastHash = location.hash;
const editing = () => ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName) && document.activeElement.type !== "checkbox";
chrome.storage.onChanged.addListener((_, area) => {
  if (area !== "local") return;
  clearTimeout(soon);
  soon = setTimeout(async () => { await load(); if (document.querySelector(".drag") || editing() || check.running) drawNav(); else render(); }, 400);
});
window.addEventListener("hashchange", () => {
  if (builder?.dirty && route()[1] !== builder.id && !confirm("Leave without saving your changes?")) { history.replaceState(null, "", lastHash); return; }
  lastHash = location.hash;
  if (route()[1] !== builder?.id) builder = null;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  render(); scrollTo(0, 0);
});
async function ping() {
  let on = false;
  try { on = !!(await wa("ping")).ready; } catch {}
  if (on !== D.online) { D.online = on; drawNav(); }
}
refresh().then(() => { ping(); setInterval(ping, 10000); });
