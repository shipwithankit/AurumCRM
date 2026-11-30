// Local API for AurumCRM. Listens on this computer only and needs the token from the Local API page.
// Start: node tools/local-api.mjs <token> [port]
import http from "node:http";
import crypto from "node:crypto";

const token = process.argv[2] || process.env.WPCRM_TOKEN || "", port = Number(process.argv[3]) || 8787;
if (token.length < 20) { console.error("Pass the access token shown on the Local API page."); process.exit(1); }

const queue = [], jobs = new Map();
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const reply = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const read = (req) => new Promise((ok, no) => { let s = ""; req.on("data", (c) => { s += c; if (s.length > 100000) { no(new Error("Too large")); req.destroy(); } }); req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch { no(new Error("The body must be JSON")); } }); });

http.createServer(async (req, res) => {
  try {
    // Reject other host names so a website cannot reach this through DNS tricks.
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return reply(res, 403, { error: "Forbidden" });
    if (!same(String(req.headers.authorization || ""), "Bearer " + token)) return reply(res, 401, { error: "Wrong or missing token" });
    const path = req.url.split("?")[0];
    if (req.method === "POST" && path === "/send") {
      const b = await read(req);
      if (!b.to || !b.message) return reply(res, 400, { error: "Send { to, message }" });
      if (queue.length >= 500) return reply(res, 429, { error: "The queue is full" });
      const job = { id: crypto.randomUUID(), to: String(b.to), message: String(b.message).slice(0, 4000), name: b.name ? String(b.name) : "", vars: b.vars && typeof b.vars === "object" ? b.vars : {}, status: "queued" };
      queue.push(job); jobs.set(job.id, job);
      if (jobs.size > 2000) jobs.delete(jobs.keys().next().value);
      return reply(res, 202, { id: job.id, status: job.status });
    }
    if (req.method === "GET" && path.startsWith("/jobs/")) { const j = jobs.get(path.slice(6)); return j ? reply(res, 200, { id: j.id, status: j.status, error: j.error }) : reply(res, 404, { error: "Not found" }); }
    if (req.method === "POST" && path === "/pull") { const out = queue.splice(0, 10); out.forEach((j) => (j.status = "sending")); return reply(res, 200, { jobs: out.map(({ id, to, message, name, vars }) => ({ id, to, message, name, vars })) }); }
    if (req.method === "POST" && path === "/ack") { const b = await read(req), j = jobs.get(b.id); if (j) { j.status = b.ok ? "sent" : "failed"; j.error = b.error; console.log(j.status, j.to, j.error || ""); } return reply(res, 200, { ok: true }); }
    reply(res, 404, { error: "Not found" });
  } catch (e) { reply(res, 400, { error: e.message }); }
}).listen(port, "127.0.0.1", () => console.log(`AurumCRM local API on http://127.0.0.1:${port}. Keep this window open.`));
