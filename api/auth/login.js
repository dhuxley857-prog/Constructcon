import crypto from "node:crypto";
import { authConfigured, checkCredentials, sessionCookie, json, readBody, sameOrigin } from "../_lib/auth.js";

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
  const sid = crypto.randomUUID();
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(request, username, sid) });
}
