import { requireOwner, json, readBody, sameOrigin } from "../_lib/auth.js";
import { storeKind, getJSON, setJSON } from "../_lib/store.js";
import { ENQUIRIES_KEY } from "../contact.js";

async function read() {
  const list = await getJSON(ENQUIRIES_KEY, []);
  return Array.isArray(list) ? list : [];
}

export async function GET(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  return json({ ok: true, enquiries: await read() });
}

// Mark as read / new: { id, status: "New" | "Read" }
export async function POST(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  if (!sameOrigin(request)) return json({ ok: false, error: "Invalid request." }, 403);
  if (!storeKind()) return json({ ok: false, error: "No private store is configured." }, 503);
  const body = await readBody(request);
  const status = body.status === "Read" ? "Read" : "New";
  const list = await read();
  const idx = list.findIndex((e) => e.id === body.id);
  if (idx < 0) return json({ ok: false, error: "Enquiry not found." }, 404);
  list[idx] = { ...list[idx], status };
  await setJSON(ENQUIRIES_KEY, list);
  return json({ ok: true, enquiries: list });
}

export async function DELETE(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  if (!sameOrigin(request)) return json({ ok: false, error: "Invalid request." }, 403);
  const id = new URL(request.url).searchParams.get("id") || "";
  const list = await read();
  const next = list.filter((e) => e.id !== id);
  if (next.length === list.length) return json({ ok: false, error: "Enquiry not found." }, 404);
  await setJSON(ENQUIRIES_KEY, next);
  return json({ ok: true, enquiries: next });
}
