type DemoJob = {
  id: string;
  createdAt: number;
  model: string;
};

const jobs = new Map<string, DemoJob>();

export function createDemoJob(model: string): DemoJob {
  const id = `demo-vid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const job = { id, createdAt: Date.now(), model };
  jobs.set(id, job);
  return job;
}

export function getDemoJob(id: string): DemoJob | undefined {
  return jobs.get(id);
}

export function demoJobStatus(job: DemoJob): {
  status: "pending" | "in_progress" | "completed";
  progress: number;
} {
  const elapsed = Date.now() - job.createdAt;
  if (elapsed < 900) return { status: "pending", progress: 8 };
  if (elapsed < 2200) return { status: "in_progress", progress: 46 };
  return { status: "completed", progress: 100 };
}
