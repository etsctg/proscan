import type { EnhanceSettings, FilterMode, Quad } from '../types';
import { applyFilter, detectDocument, warpPerspective, type Raster } from './imageProcessing';

export type Job =
  | { op: 'detect'; image: Raster }
  | {
      op: 'render'; image: Raster; corners: Quad; outW: number; outH: number;
      settings: Omit<EnhanceSettings, 'filter'> & { filter: FilterMode | 'none' };
    };

export function runJob(job: Job): Raster | Quad | null {
  if (job.op === 'detect') return detectDocument(job.image);
  return applyFilter(warpPerspective(job.image, job.corners, job.outW, job.outH), job.settings);
}
