import { requireOwner, json, readBody, sameOrigin } from "../_lib/auth.js";
import { readJobs, summariseJobs, saveJob, deleteJob } from "../_lib/jobs.js";

export async function GET(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  const jobs = await readJobs();
  return json({ ok: true, jobs, summary: summariseJobs(jobs) });
}

export async function POST(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  if (!sameOrigin(request)) return json({ ok: false, error: "Invalid request." }, 403);
  const body = await readBody(request);
  const r = await saveJob(body || {});
  if (r.error) return json({ ok: false, error: r.error }, r.status || 400);
  return json({ ok: true, jobs: r.jobs, summary: summariseJobs(r.jobs) });
}

export async function DELETE(request) {
  const { response } = requireOwner(request);
  if (response) return response;
  if (!sameOrigin(request)) return json({ ok: false, error: "Invalid request." }, 403);
  const id = new URL(request.url).searchParams.get("id") || "";
  const r = await deleteJob(id);
  if (r.error) return json({ ok: false, error: r.error }, r.status || 400);
  return json({ ok: true, jobs: r.jobs, summary: summariseJobs(r.jobs) });
}
