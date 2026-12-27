// Contact us enquiry form. Stores enquiries in the private store for the Owner dashboard.
import crypto from "node:crypto";
import { storeKind, getJSON, setJSON, bumpWithExpiry } from "./_lib/store.js";
import { json, readBody, sameOrigin } from "./_lib/auth.js";
import { PREFIX } from "./_lib/analytics.js";

export const ENQUIRIES_KEY = PREFIX + "contact:enquiries";
const MAX_ENQUIRIES = 1000;
const RATE_LIMIT = 5; // submissions per IP hash per hour
const RATE_WINDOW = 60 * 60;

const text = (v, max) => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim().slice(0, max) : "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ipHash(request) {
  const ip = (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || request.headers.get("x-real-ip") || "unknown";
  const salt = process.env.SESSION_SECRET || "cc-rate-limit";
  return crypto.createHash("sha256").update(salt + ":" + ip).digest("hex").slice(0, 24);
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Invalid request." }, 403);
  const body = await readBody(request);
  // Honeypot: real visitors never fill this hidden field. Pretend success for bots.
  if (text(body.website, 200)) return json({ ok: true });
  const name = text(body.name, 120);
  const email = text(body.email, 200);
  const company = text(body.company, 160);
  const message = text(body.message, 4000);
  if (!name || !email || !message) return json({ ok: false, error: "Please enter your name, email and message." }, 400);
  if (!EMAIL.test(email)) return json({ ok: false, error: "Please enter a valid email address." }, 400);
  if (!storeKind()) return json({ ok: false, error: "The enquiry form is not available at the moment." }, 503);
  try {
    const n = await bumpWithExpiry(PREFIX + "contact:rate:" + ipHash(request), RATE_WINDOW);
    if (n > RATE_LIMIT) return json({ ok: false, error: "Too many enquiries have been sent. Please try again later." }, 429);
    const list = await getJSON(ENQUIRIES_KEY, []);
    const entries = Array.isArray(list) ? list : [];
    entries.unshift({ id: crypto.randomUUID(), name, email, company, message, receivedAt: new Date().toISOString(), status: "New" });
    await setJSON(ENQUIRIES_KEY, entries.slice(0, MAX_ENQUIRIES));
  } catch {
    return json({ ok: false, error: "Your enquiry could not be sent. Please try again later." }, 500);
  }
  return json({ ok: true });
}
