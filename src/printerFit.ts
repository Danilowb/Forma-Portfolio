export type PrintDimensions = { width: number; height: number; depth: number };

/** Volume útil nominal da Ender-3 V3 SE: X=220, Y=220, Z=250 mm. */
export const ENDER_3_V3_SE_BUILD_VOLUME_MM = { width: 220, depth: 220, height: 250 } as const;

export function fitsEnder3V3SE(dimensions: PrintDimensions): boolean {
  const { width, height, depth } = dimensions;
  if (![width, height, depth].every(value => Number.isFinite(value) && value > 0)) return false;
  return (
    width <= ENDER_3_V3_SE_BUILD_VOLUME_MM.width
    && depth <= ENDER_3_V3_SE_BUILD_VOLUME_MM.depth
    && height <= ENDER_3_V3_SE_BUILD_VOLUME_MM.height
  );
}
