import crypto from "node:crypto";
import { authConfigured, checkCredentials, sessionCookie, json, readBody, sameOrigin, SESSION_TTL_SECONDS } from "../_lib/auth.js";
import { connectBrandsAtLogin } from "../_lib/brands.js";

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Invalid request." }, 403);
  if (!authConfigured()) return json({ ok: false, error: "Owner sign-in is not configured yet." }, 503);
  const body = await readBody(request);
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) return json({ ok: false, error: "Enter both username and password." }, 400);
  if (!checkCredentials(username, password)) {
    await new Promise((r) => setTimeout(r, 600));
    return json({ ok: false, error: "Invalid username or password." }, 401);
  }
  // Use the credentials just entered to sign in to the brand dashboards. The password is not stored.
  const sid = crypto.randomUUID();
  try { await connectBrandsAtLogin(sid, username, password, SESSION_TTL_SECONDS); } catch {}
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, username, sid) });
}
