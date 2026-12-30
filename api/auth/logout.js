import { clearCookie, currentSession, json } from "../_lib/auth.js";
import { del } from "../_lib/store.js";

export async function POST(request) {
  const s = currentSession(request);
  if (s && s.sid) { try { await del("cc:brandsession:" + s.sid); } catch {} }
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(request) });
}
