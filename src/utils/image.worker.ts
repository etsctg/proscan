/// <reference lib="webworker" />
import { runJob, type Job } from './jobs';

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  const { id, job } = e.data;
  try {
    const result = runJob(job);
    const transfer = result && 'data' in result ? [result.data.buffer as ArrayBuffer] : [];
    (self as unknown as Worker).postMessage({ id, result }, transfer);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
