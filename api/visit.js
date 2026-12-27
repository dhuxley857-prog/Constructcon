import { storeKind, increment } from "./_lib/store.js";
import { json, readBody } from "./_lib/auth.js";
import { PREFIX, londonDay, normalisePath, normaliseReferrer } from "./_lib/analytics.js";

const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit/i;

export async function POST(request) {
  const ua = request.headers.get("user-agent") || "";
  if (BOT.test(ua)) return json({ ok: true, stored: false });
  if (!storeKind()) return json({ ok: true, stored: false });
  const body = await readBody(request);
  const p = normalisePath(body.path);
  if (p.startsWith("/dashboard") || p.startsWith("/api")) return json({ ok: true, ignored: true });
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const ref = normaliseReferrer(body.referrer, host);
  const day = londonDay();
  try {
    await increment({
      counters: [PREFIX + "visits:total", PREFIX + "visits:day:" + day],
      hashes: [[PREFIX + "visits:pages", p], [PREFIX + "visits:refs", ref]],
      expiries: [[PREFIX + "visits:day:" + day, 60 * 60 * 24 * 400]],
    });
  } catch { return json({ ok: true, stored: false }); }
  return json({ ok: true, stored: true });
}
