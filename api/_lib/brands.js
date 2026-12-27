// Reads each brand's own Owner dashboard data, server to server, using the same endpoints the
// brand dashboards use (POST /api/auth/login, GET /api/dashboard/summary, GET /api/dashboard/sales).
//
// The Owner uses the same username and password on Construct Con and on the four brands. When the
// Owner signs in to Construct Con, the credentials just entered are used once, server-side, to sign
// in to each brand. The plaintext password is never stored. The brand session cookies that come
// back are encrypted (AES-256-GCM, key derived from SESSION_SECRET) and kept in the private store,
// tied to the Construct Con session, so the brand data can be refreshed while the Owner is signed in.
import crypto from "node:crypto";
import { getJSON, setJSON, del, storeKind } from "./store.js";

export const BRANDS = [
  { id: "fernwell", name: "Fernwell", url: "https://fernwell.co.uk", site: "fernwell.co.uk" },
  { id: "rightswell", name: "Rightswell", url: "https://rightswell.co.uk", site: "rightswell.co.uk" },
  { id: "classwell", name: "Classwell", url: "https://classwell.co.uk", site: "classwell.co.uk" },
  { id: "hearthwell", name: "Hearthwell Prints", url: "https://hearthwellprints.co.uk", site: "hearthwellprints.co.uk" },
];

// Local testing only: point a brand at a local mock. Ignored on Vercel.
function brandUrl(b) {
  if (!process.env.VERCEL && process.env["CC_TEST_" + b.id.toUpperCase() + "_URL"]) {
    return process.env["CC_TEST_" + b.id.toUpperCase() + "_URL"].replace(/\/$/, "");
  }
  return b.url;
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const CACHE_PREFIX = "cc:brandsession:";

async function timedFetch(url, opts = {}, ms = 8000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctl.signal, redirect: "manual" }); }
  finally { clearTimeout(t); }
}

function cookieFrom(res) {
  const list = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  return list.map((c) => c.split(";")[0].trim()).filter(Boolean).join("; ");
}

function encKey() {
  return crypto.createHash("sha256").update("cc-brand-sessions:" + process.env.SESSION_SECRET).digest();
}
function encrypt(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
function decrypt(str) {
  try {
    const buf = Buffer.from(str, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", encKey(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8"));
  } catch { return null; }
}

function base(b) {
  return { id: b.id, name: b.name, site: b.site, configured: true, connected: false, error: null };
}

async function brandLogin(b, username, password) {
  const url = brandUrl(b);
  const login = await timedFetch(url + "/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: url },
    body: JSON.stringify({ username, password }),
  });
  if (!login.ok) {
    return { error: login.status === 401 ? "The brand dashboard did not accept the Owner sign-in" : "Brand dashboard sign-in failed (" + login.status + ")" };
  }
  const cookie = cookieFrom(login);
  if (!cookie) return { error: "Brand dashboard did not start a session" };
  return { cookie };
}

async function fetchBrandData(b, cookie) {
  const url = brandUrl(b);
  const headers = { Cookie: cookie };
  const [sRes, lRes] = await Promise.all([
    timedFetch(url + "/api/dashboard/summary", { headers }),
    timedFetch(url + "/api/dashboard/sales", { headers }),
  ]);
  if (sRes.status === 401) return { expired: true, error: "The brand dashboard session has ended" };
  if (!sRes.ok) return { error: "Brand dashboard summary unavailable (" + sRes.status + ")" };
  const summary = await sRes.json();
  const sales = lRes.ok ? await lRes.json() : { entries: [] };
  return { data: shape(b, summary, sales) };
}

function shape(b, summary, sales) {
  const out = base(b);
  const a = summary.analytics || {};
  const entries = Array.isArray(sales.entries) ? sales.entries : [];
  const bySite = {};
  for (const e of entries) {
    const k = typeof e.site === "string" ? e.site : "other";
    if (!bySite[k]) bySite[k] = { site: k, orders: 0, units: 0, grossGbp: 0 };
    bySite[k].orders += 1;
    bySite[k].units += Number(e.quantity) || 0;
    bySite[k].grossGbp += Number(e.grossGbp ?? e.amountGbp) || 0;
  }
  const ledgerGross = entries.reduce((s, e) => s + (Number(e.grossGbp ?? e.amountGbp) || 0), 0);
  const ledgerUnits = entries.reduce((s, e) => s + (Number(e.quantity) || 0), 0);
  out.connected = true;
  out.sourceConnected = summary.kvConnected !== false;
  out.analytics = {
    totalVisits: Number(a.totalVisits) || 0,
    todayVisits: Number(a.todayVisits) || 0,
    last7Days: Number(a.last7Days) || 0,
    last30Days: Number(a.last30Days) || 0,
    dailySeries: Array.isArray(a.dailySeries) ? a.dailySeries.map((d) => ({ date: d.date, visits: Number(d.visits) || 0 })) : [],
    topPages: Array.isArray(a.topPages) ? a.topPages.slice(0, 8) : [],
    topReferrers: Array.isArray(a.topReferrers) ? a.topReferrers.slice(0, 8) : [],
  };
  out.sales = {
    entries: entries.length,
    units: ledgerUnits,
    grossGbp: round2(ledgerGross),
    bySite: Object.values(bySite).map((x) => ({ ...x, grossGbp: round2(x.grossGbp) })).sort((x, y) => y.grossGbp - x.grossGbp),
    recent: entries.slice(0, 10).map((e) => ({
      date: e.date || "",
      site: e.site || "",
      itemTitle: e.itemTitle || e.itemId || "",
      quantity: Number(e.quantity) || 0,
      grossGbp: round2(e.grossGbp ?? e.amountGbp),
    })),
  };
  out.leads = summary.leads && typeof summary.leads.count === "number" ? summary.leads.count : null;
  out.hasData = out.analytics.totalVisits > 0 || entries.length > 0;
  return out;
}

function describeError(e) {
  return e && e.name === "AbortError" ? "Brand dashboard did not respond in time" : "Brand dashboard could not be reached";
}

// Called at Owner sign-in. Returns nothing sensitive.
export async function connectBrandsAtLogin(sid, username, password, ttlSeconds) {
  const results = await Promise.all(BRANDS.map(async (b) => {
    try {
      const l = await brandLogin(b, username, password);
      if (l.error) return { id: b.id, error: l.error };
      const d = await fetchBrandData(b, l.cookie);
      return { id: b.id, cookie: l.cookie, data: d.data || null, error: d.error || null };
    } catch (e) {
      return { id: b.id, error: describeError(e) };
    }
  }));
  if (!storeKind()) return;
  const cookies = {};
  const snapshot = {};
  for (const r of results) {
    if (r.cookie) cookies[r.id] = r.cookie;
    snapshot[r.id] = { data: r.data || null, error: r.error || null };
  }
  await setJSON(CACHE_PREFIX + sid, { v: encrypt(cookies), snapshot, savedAt: new Date().toISOString(), exp: Date.now() + ttlSeconds * 1000 });
}

export async function clearBrandSessions(sid) {
  if (sid) await del(CACHE_PREFIX + sid);
}

export async function readAllBrands(sid) {
  if (!storeKind() || !sid) {
    return BRANDS.map((b) => ({ ...base(b), configured: false, error: "Not connected" }));
  }
  const saved = await getJSON(CACHE_PREFIX + sid, null);
  if (!saved || (saved.exp && saved.exp < Date.now())) {
    return BRANDS.map((b) => ({ ...base(b), error: "Sign in again to refresh the brand data" }));
  }
  const cookies = decrypt(saved.v) || {};
  return Promise.all(BRANDS.map(async (b) => {
    const snap = (saved.snapshot && saved.snapshot[b.id]) || {};
    const cookie = cookies[b.id];
    if (!cookie) return { ...base(b), error: snap.error || "Not connected" };
    try {
      const d = await fetchBrandData(b, cookie);
      if (d.data) return d.data;
      if (snap.data) return { ...snap.data, stale: true };
      return { ...base(b), error: d.error };
    } catch (e) {
      if (snap.data) return { ...snap.data, stale: true };
      return { ...base(b), error: describeError(e) };
    }
  }));
}
