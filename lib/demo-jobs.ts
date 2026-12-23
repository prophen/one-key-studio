type DemoJob = {
  id: string;
  createdAt: number;
  model: string;
};

// Demo IDs describe only a public sample clip, never ownership of live media.
export function createDemoJob(model: string): DemoJob {
  const createdAt = Date.now();
  const nonce = crypto.randomUUID().slice(0, 8);
  const id = `demo-vid-${createdAt}-${nonce}-${Buffer.from(model).toString("base64url")}`;
  return { id, createdAt, model };
}

export function getDemoJob(id: string): DemoJob | undefined {
  const match = /^demo-vid-([1-9]\d{12})-[a-f0-9]{8}-([\w-]+)$/.exec(id);
  if (!match) return undefined;
  const createdAt = Number(match[1]);
  if (createdAt > Date.now() + 5000) return undefined;
  const model = Buffer.from(match[2], "base64url").toString();
  if (!model.trim() || Buffer.from(model).toString("base64url") !== match[2]) return undefined;
  return { id, createdAt, model };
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
