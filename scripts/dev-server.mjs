// Local development server that mimics Vercel: static files plus the /api functions.
// Usage: node scripts/dev-server.mjs   (reads optional ../.env.local for local-only settings)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envFile = path.resolve(root, "..", ".env.local");
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
const port = Number(process.env.PORT) || 8795;
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".ttf": "font/ttf", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".jpg": "image/jpeg", ".webp": "image/webp", ".json": "application/json" };

async function handleApi(req, res, url) {
  const rel = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
  if (!/^[a-z0-9/_-]+$/i.test(rel) || rel.split("/").some((p) => p.startsWith("_") || p.startsWith("."))) { res.writeHead(404); return res.end("Not found"); }
  const file = path.join(root, "api", rel + ".js");
  if (!fs.existsSync(file)) { res.writeHead(404, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ ok: false, error: "Not found." })); }
  const mod = await import(pathToFileURL(file).href);
  const fn = mod[req.method];
  if (!fn) { res.writeHead(405, { Allow: Object.keys(mod).join(", ") }); return res.end(); }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v != null) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  const init = { method: req.method, headers };
  if (!['GET', 'HEAD'].includes(req.method) && chunks.length) init.body = Buffer.concat(chunks);
  const request = new Request("http://" + (req.headers.host || "localhost") + req.url, init);
  const response = await fn(request);
  const out = {};
  response.headers.forEach((v, k) => { out[k] = v; });
  const cookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  if (cookies.length) out["set-cookie"] = cookies;
  res.writeHead(response.status, out);
  res.end(Buffer.from(await response.arrayBuffer()));
}

function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith("/")) p += "index.html";
  let file = path.join(root, p);
  if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(file) && fs.existsSync(file + ".html")) file += ".html";
  if (fs.existsSync(file) && fs.statSync(file).isDirectory() && fs.existsSync(path.join(file, "index.html"))) file = path.join(file, "index.html");
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory() || /(^|\/)(\.|api\/|scripts\/)/.test(path.relative(root, file))) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found"); }
  const ext = path.extname(file);
  const h = { "Content-Type": types[ext] || "application/octet-stream" };
  if (p.startsWith("/dashboard")) { h["X-Robots-Tag"] = "noindex, nofollow"; h["Cache-Control"] = "no-store"; }
  res.writeHead(200, h);
  fs.createReadStream(file).pipe(res);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "Server error." }));
  }
}).listen(port, () => console.log("Construct Con dev server on http://localhost:" + port));
