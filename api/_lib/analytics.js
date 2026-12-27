// First-party, cookieless aggregate analytics for constructcon.co.uk.
// Stores counts only: no IP addresses, no user agents, no identifiers.
import { getMany, getHashes, storeKind } from "./store.js";

export const PREFIX = "cc:";

export function londonDay(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function pastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(londonDay(-i));
  return out;
}

export function normalisePath(raw) {
  if (typeof raw !== "string" || !raw.startsWith("/")) return "/";
  let p = raw.split("?")[0].split("#")[0].slice(0, 120);
  if (p.length > 1) p = p.replace(/\/+$/, "");
  if (p === "/index.html") p = "/";
  return p || "/";
}

export function normaliseReferrer(raw, ownHost) {
  if (!raw || typeof raw !== "string") return "Direct";
  try {
    const host = new URL(raw).hostname.replace(/^www\./, "");
    if (!host || host === "constructcon.co.uk" || (ownHost && host === ownHost.replace(/^www\./, ""))) return "Direct";
    return host.slice(0, 100);
  } catch { return "Direct"; }
}

export const ENQUIRY_TYPES = ["email", "phone", "whatsapp"];

function top(obj, n = 8) {
  return Object.entries(obj || {})
    .map(([k, v]) => [k, Number(v) || 0])
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
}

export async function readAnalytics() {
  const kind = storeKind();
  const days = pastDays(30);
  const base = {
    storeConnected: Boolean(kind),
    hasData: false,
    totalVisits: 0,
    todayVisits: 0,
    last7Days: 0,
    last30Days: 0,
    dailySeries: days.map((date) => ({ date, visits: 0 })),
    topPages: [],
    topReferrers: [],
    enquiries: { email: 0, phone: 0, whatsapp: 0, total: 0, last30Days: 0 },
  };
  if (!kind) return base;
  const [total, ...dayVals] = await getMany([PREFIX + "visits:total", ...days.map((d) => PREFIX + "visits:day:" + d)]);
  const [pages, refs, enq, ...enqDays] = await getHashes([
    PREFIX + "visits:pages",
    PREFIX + "visits:refs",
    PREFIX + "enq:total",
    ...days.map((d) => PREFIX + "enq:day:" + d),
  ]);
  base.totalVisits = Number(total) || 0;
  base.dailySeries = days.map((date, i) => ({ date, visits: Number(dayVals[i]) || 0 }));
  base.todayVisits = base.dailySeries[base.dailySeries.length - 1].visits;
  base.last7Days = base.dailySeries.slice(-7).reduce((s, d) => s + d.visits, 0);
  base.last30Days = base.dailySeries.reduce((s, d) => s + d.visits, 0);
  base.topPages = top(pages).map(([p, visits]) => ({ path: p, visits }));
  base.topReferrers = top(refs).map(([r, visits]) => ({ referrer: r, visits }));
  for (const t of ENQUIRY_TYPES) base.enquiries[t] = Number(enq[t]) || 0;
  base.enquiries.total = ENQUIRY_TYPES.reduce((s, t) => s + base.enquiries[t], 0);
  base.enquiries.last30Days = enqDays.reduce((s, h) => s + ENQUIRY_TYPES.reduce((x, t) => x + (Number(h[t]) || 0), 0), 0);
  base.hasData = base.totalVisits > 0 || base.enquiries.total > 0;
  return base;
}
