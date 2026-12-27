// Private data store for the Construct Con Owner dashboard.
// Production: Upstash Redis through its REST API (KV_REST_API_URL / KV_REST_API_TOKEN, or
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). Local development only: a JSON file.
import fs from "node:fs";
import path from "node:path";

function redisConfig() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

function localFile() {
  if (process.env.VERCEL) return null; // never fall back to a file on Vercel
  return process.env.CC_LOCAL_STORE || null;
}

export function storeKind() {
  if (redisConfig()) return "redis";
  if (localFile()) return "local-file";
  return null;
}

async function redisPipeline(commands) {
  const cfg = redisConfig();
  const res = await fetch(cfg.url + "/pipeline", {
    method: "POST",
    headers: { Authorization: "Bearer " + cfg.token, "Content-Type": "application/json" },
    body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error("Store request failed (" + res.status + ")");
  const data = await res.json();
  return data.map((d) => {
    if (d && d.error) throw new Error("Store error");
    return d ? d.result : null;
  });
}

function readLocal(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return {}; }
}
function writeLocal(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file);
}

export async function getMany(keys) {
  if (!keys.length) return [];
  if (redisConfig()) return redisPipeline(keys.map((k) => ["GET", k]));
  const file = localFile();
  if (!file) return keys.map(() => null);
  const data = readLocal(file);
  return keys.map((k) => (k in data ? data[k] : null));
}

export async function getJSON(key, fallback) {
  const [raw] = await getMany([key]);
  if (raw == null) return fallback;
  try { return typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return fallback; }
}

export async function setJSON(key, value) {
  const raw = JSON.stringify(value);
  if (redisConfig()) { await redisPipeline([["SET", key, raw]]); return; }
  const file = localFile();
  if (!file) throw new Error("No store configured");
  const data = readLocal(file);
  data[key] = raw;
  writeLocal(file, data);
}

// Increment counters and hash fields atomically where the store allows it.
// counters: [key, ...]; hashes: [[key, field], ...]; expiries: [[key, seconds], ...]
export async function increment({ counters = [], hashes = [], expiries = [] }) {
  if (redisConfig()) {
    const cmds = [
      ...counters.map((k) => ["INCR", k]),
      ...hashes.map(([k, f]) => ["HINCRBY", k, f, 1]),
      ...expiries.map(([k, s]) => ["EXPIRE", k, s]),
    ];
    if (cmds.length) await redisPipeline(cmds);
    return;
  }
  const file = localFile();
  if (!file) return;
  const data = readLocal(file);
  for (const k of counters) data[k] = String((Number(data[k]) || 0) + 1);
  for (const [k, f] of hashes) {
    const h = data[k] && typeof data[k] === "object" ? data[k] : {};
    h[f] = (Number(h[f]) || 0) + 1;
    data[k] = h;
  }
  writeLocal(file, data);
}

export async function getHashes(keys) {
  if (!keys.length) return [];
  if (redisConfig()) {
    const res = await redisPipeline(keys.map((k) => ["HGETALL", k]));
    return res.map((r) => {
      const out = {};
      if (Array.isArray(r)) { for (let i = 0; i < r.length; i += 2) out[r[i]] = r[i + 1]; }
      else if (r && typeof r === "object") Object.assign(out, r);
      return out;
    });
  }
  const file = localFile();
  if (!file) return keys.map(() => ({}));
  const data = readLocal(file);
  return keys.map((k) => (data[k] && typeof data[k] === "object" ? data[k] : {}));
}

export async function del(key) {
  if (redisConfig()) { await redisPipeline([["DEL", key]]); return; }
  const file = localFile();
  if (!file) return;
  const data = readLocal(file);
  delete data[key];
  writeLocal(file, data);
}

// Counter with expiry, used for simple rate limiting. Returns the new count.
export async function bumpWithExpiry(key, seconds) {
  if (redisConfig()) {
    const [n] = await redisPipeline([["INCR", key]]);
    if (Number(n) === 1) await redisPipeline([["EXPIRE", key, seconds]]);
    return Number(n) || 0;
  }
  const file = localFile();
  if (!file) return 0;
  const data = readLocal(file);
  const now = Date.now();
  const cur = data[key] && typeof data[key] === "object" ? data[key] : null;
  const next = cur && cur.exp > now ? { n: cur.n + 1, exp: cur.exp } : { n: 1, exp: now + seconds * 1000 };
  data[key] = next;
  writeLocal(file, data);
  return next.n;
}
