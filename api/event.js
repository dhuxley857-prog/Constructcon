import { storeKind, increment } from "./_lib/store.js";
import { json, readBody } from "./_lib/auth.js";
import { PREFIX, londonDay, ENQUIRY_TYPES } from "./_lib/analytics.js";

export async function POST(request) {
  if (!storeKind()) return json({ ok: true, stored: false });
  const body = await readBody(request);
  const type = typeof body.type === "string" ? body.type : "";
  if (!ENQUIRY_TYPES.includes(type)) return json({ ok: false, error: "Unknown event." }, 400);
  const day = londonDay();
  try {
    await increment({
      hashes: [[PREFIX + "enq:total", type], [PREFIX + "enq:day:" + day, type]],
      expiries: [[PREFIX + "enq:day:" + day, 60 * 60 * 24 * 400]],
    });
  } catch { return json({ ok: true, stored: false }); }
  return json({ ok: true, stored: true });
}
