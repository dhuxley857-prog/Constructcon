import { currentUser, authConfigured, json } from "../_lib/auth.js";

export async function GET(request) {
  const user = currentUser(request);
  return json({ ok: true, authenticated: Boolean(user), configured: authConfigured() });
}
