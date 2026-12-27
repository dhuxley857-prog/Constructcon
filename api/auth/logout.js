import { clearCookie, currentSession, json } from "../_lib/auth.js";
import { clearBrandSessions } from "../_lib/brands.js";

export async function POST(request) {
  const s = currentSession(request);
  if (s && s.sid) { try { await clearBrandSessions(s.sid); } catch {} }
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(request) });
}
