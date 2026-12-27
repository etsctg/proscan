export type FilterMode = 'auto' | 'color' | 'bw' | 'photostat';
export type Rotation = 0 | 90 | 180 | 270;
export type DocKind = 'id' | 'page';
export interface Point { x: number; y: number }
/** Corners in normalised (0..1) source-image coordinates: TL, TR, BR, BL. */
export type Quad = [Point, Point, Point, Point];

export interface EnhanceSettings {
  filter: FilterMode;
  brightness: number; // -100..100
  contrast: number; // -100..100
  darkness: number; // 0..100 (photostat ink density)
}

export interface DocItem extends EnhanceSettings {
  id: string;
  name: string;
  kind: DocKind;
  width: number;
  height: number;
  quad: Quad;
  rotation: Rotation;
  /** Layout-only rotation and drag offset (mm). */
  layoutRotation: Rotation;
  offset: { x: number; y: number };
}

export type PageSizeId = 'a4' | 'a5' | 'letter' | 'legal' | '4x6' | '5x7' | 'custom';
export type LayoutPreset = 'id' | 'fit' | 'one' | 'two' | 'four';
export type TargetId = 'best' | '100' | '200' | '300' | '500' | '1024' | '2048';

export interface OutputSettings {
  pageSize: PageSizeId;
  custom: { w: number; h: number };
  preset: LayoutPreset;
  dpi: 300 | 600;
  target: TargetId;
  filename: string;
}
