import { requireOwner, json } from "../_lib/auth.js";
import { storeKind } from "../_lib/store.js";
import { readAnalytics } from "../_lib/analytics.js";
import { readJobs, summariseJobs } from "../_lib/jobs.js";
import { readAllBrands } from "../_lib/brands.js";
import { getJSON } from "../_lib/store.js";
import { ENQUIRIES_KEY } from "../contact.js";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export async function GET(request) {
  const { sid, response } = requireOwner(request);
  if (response) return response;
  const [analytics, jobs, brands, enquiriesRaw] = await Promise.all([readAnalytics(), readJobs(), readAllBrands(sid), getJSON(ENQUIRIES_KEY, [])]);
  const enquiries = Array.isArray(enquiriesRaw) ? enquiriesRaw : [];
  const jobSummary = summariseJobs(jobs);
  const connected = brands.filter((b) => b.connected);
  const overall = {
    consultancyPaidGbp: jobSummary.paidGbp,
    consultancyInvoicedGbp: jobSummary.invoicedGbp,
    brandSalesGbp: round2(connected.reduce((s, b) => s + b.sales.grossGbp, 0)),
    brandSalesUnits: connected.reduce((s, b) => s + b.sales.units, 0),
    brandVisitsTotal: connected.reduce((s, b) => s + b.analytics.totalVisits, 0),
    brandVisits30Days: connected.reduce((s, b) => s + b.analytics.last30Days, 0),
    constructConVisitsTotal: analytics.totalVisits,
    constructConVisits30Days: analytics.last30Days,
    enquiryClicks: analytics.enquiries.total,
    brandsConnected: connected.length,
    brandsTotal: brands.length,
  };
  overall.totalIncomeGbp = round2(overall.consultancyPaidGbp + overall.brandSalesGbp);
  overall.siteVisitsTotal = overall.constructConVisitsTotal + overall.brandVisitsTotal;
  return json({
    ok: true,
    store: storeKind() ? (storeKind() === "redis" ? "connected" : "local development store") : "not configured",
    overall,
    constructCon: { analytics, jobs, jobSummary, enquiries },
    brands,
    generatedAt: new Date().toISOString(),
  });
}
