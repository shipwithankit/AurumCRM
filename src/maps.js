// Collects the businesses listed in a Google Maps search into the Leads page.
(() => {
  const { h, call } = CRM;
  const found = new Map();
  let running = false;
  const host = h("div", { style: "position:fixed;right:16px;bottom:24px;z-index:2147483000" });
  const shadow = host.attachShadow({ mode: "closed" });
  const info = h("div", { role: "status" }), list = h("button", { class: "p" }, "Collect leads"), save = h("button", {}, "Save to AurumCRM");
  shadow.append(h("style", {}, `.b{font:13px "Segoe UI",system-ui,sans-serif;background:#fff;color:#111b21;border:1px solid #e3e7ea;border-radius:12px;padding:12px 14px;box-shadow:0 8px 28px #0003;width:220px}b{display:block;margin-bottom:6px}button{font:inherit;margin:8px 6px 0 0;padding:6px 10px;border-radius:99px;border:1px solid #e3e7ea;background:#fff;color:inherit;cursor:pointer}.p{background:#008069;color:#fff;border-color:#008069}`),
    h("div", { class: "b" }, h("b", {}, "AurumCRM leads"), info, list, save));
  document.documentElement.append(host);

  const PHONE = /(?:\+?\d[\d\s()-]{7,16}\d)/;
  function read() {
    for (const a of document.querySelectorAll('a[href*="/maps/place/"]')) {
      const name = (a.getAttribute("aria-label") || "").trim();
      if (!name) continue;
      const card = a.closest('[role="article"]') || a.parentElement;
      const text = (card?.innerText || "").split("\n").map((x) => x.trim()).filter(Boolean);
      const rating = card?.querySelector('[role="img"][aria-label*="star"]')?.getAttribute("aria-label") || "";
      const site = [...(card?.querySelectorAll('a[href^="http"]') || [])].map((x) => x.href).find((u) => !/google\.|\/maps\//.test(u)) || "";
      const line = text.find((x) => x.includes("·") && !PHONE.test(x)) || "";
      const phone = (text.map((x) => x.match(PHONE)?.[0]).find((x) => x && x.replace(/\D/g, "").length >= 9) || "").trim();
      const id = (a.href.match(/!1s([^!?]+)/) || [])[1] || name;
      const old = found.get(id) || {};
      found.set(id, { id, name, phone: phone || old.phone || "", website: site || old.website || "", rating: rating || old.rating || "", about: line.replace(/·/g, ", ") || old.about || "", url: a.href.split("?")[0] });
    }
    info.textContent = `${found.size} businesses, ${[...found.values()].filter((x) => x.phone).length} with a phone`;
  }
  list.onclick = async () => {
    if (running) { running = false; return; }
    running = true; list.textContent = "Stop";
    let still = 0, last = 0;
    while (running && still < 4 && found.size < 120) {
      read();
      const feed = document.querySelector('[role="feed"]');
      if (!feed) break;
      feed.scrollTo({ top: feed.scrollHeight, behavior: "smooth" });
      await new Promise((r) => setTimeout(r, 2200 + Math.random() * 1200));
      still = found.size === last ? still + 1 : 0;
      last = found.size;
    }
    read();
    running = false; list.textContent = "Collect leads";
    if (!found.size) info.textContent = "Search for businesses first, then collect.";
  };
  save.onclick = async () => {
    try { const n = await call("lead.add", { leads: [...found.values()] }); info.textContent = `${n} new leads saved`; }
    catch (e) { info.textContent = e.message; }
  };
  info.textContent = "Search for businesses, then collect.";
})();
