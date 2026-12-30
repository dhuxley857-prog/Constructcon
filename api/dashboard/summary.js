import { requireOwner, json } from "../_lib/auth.js";
import { storeKind } from "../_lib/store.js";
import { readAnalytics } from "../_lib/analytics.js";
import { readJobs, summariseJobs } from "../_lib/jobs.js";
import { getJSON } from "../_lib/store.js";
import { ENQUIRIES_KEY } from "../contact.js";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export async function GET(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  const [analytics, jobs, enquiriesRaw] = await Promise.all([readAnalytics(), readJobs(), getJSON(ENQUIRIES_KEY, [])]);
  const enquiries = Array.isArray(enquiriesRaw) ? enquiriesRaw : [];
  const jobSummary = summariseJobs(jobs);
  const overall = {
    consultancyPaidGbp: jobSummary.paidGbp,
    consultancyInvoicedGbp: jobSummary.invoicedGbp,
    constructConVisitsTotal: analytics.totalVisits,
    constructConVisits30Days: analytics.last30Days,
    enquiryClicks: analytics.enquiries.total,
  };
  overall.totalIncomeGbp = round2(overall.consultancyPaidGbp);
  overall.siteVisitsTotal = overall.constructConVisitsTotal;
  return json({
    ok: true,
    store: storeKind() ? (storeKind() === "redis" ? "connected" : "local development store") : "not configured",
    overall,
    constructCon: { analytics, jobs, jobSummary, enquiries },
    generatedAt: new Date().toISOString(),
  });
}
