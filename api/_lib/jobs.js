// Consultancy jobs and income recorded by the Owner. Stored only in the private store.
import { getJSON, setJSON, storeKind } from "./store.js";
import { PREFIX } from "./analytics.js";

const KEY = PREFIX + "jobs";
export const STATUSES = ["Enquiry", "Quoted", "In progress", "Completed", "Cancelled"];
const MAX_JOBS = 2000;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const text = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function readJobs() {
  const list = await getJSON(KEY, []);
  return Array.isArray(list) ? list : [];
}

export function summariseJobs(jobs) {
  const s = { count: jobs.length, feeGbp: 0, invoicedGbp: 0, paidGbp: 0, outstandingGbp: 0, byStatus: {} };
  for (const st of STATUSES) s.byStatus[st] = 0;
  for (const j of jobs) {
    s.byStatus[j.status] = (s.byStatus[j.status] || 0) + 1;
    if (j.status === "Cancelled") continue;
    s.feeGbp += Number(j.feeGbp) || 0;
    s.invoicedGbp += Number(j.invoicedGbp) || 0;
    s.paidGbp += Number(j.paidGbp) || 0;
  }
  s.feeGbp = round2(s.feeGbp);
  s.invoicedGbp = round2(s.invoicedGbp);
  s.paidGbp = round2(s.paidGbp);
  s.outstandingGbp = round2(Math.max(0, s.invoicedGbp - s.paidGbp));
  return s;
}

function validate(body, existing = {}) {
  const job = {
    client: text(body.client ?? existing.client, 120),
    title: text(body.title ?? existing.title, 200),
    status: STATUSES.includes(body.status) ? body.status : (existing.status || "Enquiry"),
    feeGbp: round2(body.feeGbp ?? existing.feeGbp ?? 0),
    invoicedGbp: round2(body.invoicedGbp ?? existing.invoicedGbp ?? 0),
    paidGbp: round2(body.paidGbp ?? existing.paidGbp ?? 0),
    startDate: isDate(body.startDate) ? body.startDate : (body.startDate === "" ? "" : (existing.startDate || "")),
    endDate: isDate(body.endDate) ? body.endDate : (body.endDate === "" ? "" : (existing.endDate || "")),
    notes: text(body.notes ?? existing.notes, 1000),
  };
  if (!job.client && !job.title) return { error: "Enter a client or a job title." };
  for (const k of ["feeGbp", "invoicedGbp", "paidGbp"]) {
    if (!Number.isFinite(job[k]) || job[k] < 0) return { error: "Amounts must be zero or more, in GBP." };
  }
  return { job };
}

export async function saveJob(body) {
  if (!storeKind()) return { error: "No private store is configured.", status: 503 };
  const jobs = await readJobs();
  const now = new Date().toISOString();
  if (body.id) {
    const idx = jobs.findIndex((j) => j.id === body.id);
    if (idx < 0) return { error: "Job not found.", status: 404 };
    const v = validate(body, jobs[idx]);
    if (v.error) return { error: v.error, status: 400 };
    jobs[idx] = { ...jobs[idx], ...v.job, updatedAt: now };
  } else {
    const v = validate(body);
    if (v.error) return { error: v.error, status: 400 };
    jobs.unshift({ id: crypto.randomUUID(), ...v.job, createdAt: now, updatedAt: now });
  }
  await setJSON(KEY, jobs.slice(0, MAX_JOBS));
  return { jobs };
}

export async function deleteJob(id) {
  if (!storeKind()) return { error: "No private store is configured.", status: 503 };
  const jobs = await readJobs();
  const next = jobs.filter((j) => j.id !== id);
  if (next.length === jobs.length) return { error: "Job not found.", status: 404 };
  await setJSON(KEY, next);
  return { jobs: next };
}
