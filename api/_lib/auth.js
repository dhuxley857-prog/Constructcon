// Owner sign-in: username plus salted SHA-256 password hash, both held only in environment
// variables, and an HMAC-signed HttpOnly session cookie. Same approach as the brand dashboards.
import crypto from "node:crypto";

export const COOKIE_NAME = "cc_owner_session";
const SESSION_MAX_AGE = 60 * 60 * 12; // 12 hours

export function authConfigured() {
  return Boolean(process.env.DASHBOARD_USER && process.env.DASHBOARD_SALT && process.env.DASHBOARD_PASS_HASH && process.env.SESSION_SECRET);
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function sign(payload) {
  return crypto.createHmac("sha256", process.env.SESSION_SECRET).update(payload).digest("hex");
}

export function checkCredentials(username, password) {
  const hash = crypto.createHash("sha256").update(String(password) + process.env.DASHBOARD_SALT).digest("hex");
  const userOk = safeEqual(String(username).trim().toLowerCase(), String(process.env.DASHBOARD_USER).trim().toLowerCase());
  const passOk = safeEqual(hash, String(process.env.DASHBOARD_PASS_HASH).trim().toLowerCase());
  return userOk && passOk;
}

function isSecure(request) {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return new URL(request.url).protocol === "https:";
}

export const SESSION_TTL_SECONDS = SESSION_MAX_AGE;

export function sessionCookie(request, username, sid) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE;
  const payload = Buffer.from(JSON.stringify({ u: username, exp, sid })).toString("base64url");
  const token = payload + "." + sign(payload);
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MAX_AGE}${isSecure(request) ? "; Secure" : ""}`;
}

export function clearCookie(request) {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${isSecure(request) ? "; Secure" : ""}`;
}

export function currentSession(request) {
  if (!process.env.SESSION_SECRET) return null;
  const header = request.headers.get("cookie") || "";
  let token = null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > -1 && part.slice(0, i).trim() === COOKIE_NAME) token = part.slice(i + 1).trim();
  }
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig || !safeEqual(sig, sign(payload))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.u !== "string" || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return { user: parsed.u, sid: typeof parsed.sid === "string" ? parsed.sid : null };
  } catch { return null; }
}

export function currentUser(request) {
  const s = currentSession(request);
  return s ? s.user : null;
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      ...headers,
    },
  });
}

export function requireOwner(request) {
  const s = currentSession(request);
  if (!s) return { user: null, sid: null, response: json({ ok: false, error: "Unauthorised." }, 401) };
  return { user: s.user, sid: s.sid, response: null };
}

// Reject cross-site writes to the dashboard API.
export function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host;
    return new URL(origin).host === host;
  } catch { return false; }
}

export async function readBody(request) {
  try { return await request.json(); } catch { return {}; }
}
