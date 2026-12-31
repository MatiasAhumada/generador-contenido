interface RenderMemory {
  geometries: number;
  textures: number;
}

export interface SpatialCapture {
  capture(second: number): {
    png: string;
    triangles: number;
    labels: string[];
    resolution: number;
    memory: RenderMemory;
  };
  dispose(): RenderMemory;
}
