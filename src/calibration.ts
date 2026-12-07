import type { HeightMapData } from "./relief";

export type NormalizedPoint = { x: number; y: number };

export type CalibratedDimensions = {
  width: number;
  height: number;
  millimetersPerImageUnit: number;
  calibratesDepth: false;
};

export function normalizedDistance(first: NormalizedPoint, second: NormalizedPoint, imageAspectRatio = 1) {
  return Math.hypot((second.x - first.x) * imageAspectRatio, second.y - first.y);
}

export function getMaskBounds(map: HeightMapData) {
  const rows = map.mask.length;
  const columns = map.mask[0]?.length ?? 0;
  let minRow = rows;
  let maxRow = -1;
  let minColumn = columns;
  let maxColumn = -1;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if ((map.mask[row]?.[column] ?? 0) <= 0.12) continue;
      minRow = Math.min(minRow, row);
      maxRow = Math.max(maxRow, row);
      minColumn = Math.min(minColumn, column);
      maxColumn = Math.max(maxColumn, column);
    }
  }
  return {
    width: maxColumn >= minColumn ? (maxColumn - minColumn + 1) / Math.max(1, columns) : 0,
    height: maxRow >= minRow ? (maxRow - minRow + 1) / Math.max(1, rows) : 0,
  };
}

export function calibrateFromReference(
  map: HeightMapData,
  first: NormalizedPoint,
  second: NormalizedPoint,
  referenceMillimeters: number,
  imageAspectRatio = 1,
): CalibratedDimensions {
  const imageDistance = normalizedDistance(first, second, imageAspectRatio);
  if (!Number.isFinite(referenceMillimeters) || referenceMillimeters <= 0 || imageDistance < 0.002) {
    throw new Error("Defina dois pontos diferentes e uma medida real maior que zero.");
  }
  const millimetersPerImageUnit = referenceMillimeters / imageDistance;
  const bounds = getMaskBounds(map);
  return {
    width: bounds.width * imageAspectRatio * millimetersPerImageUnit,
    height: bounds.height * millimetersPerImageUnit,
    millimetersPerImageUnit,
    calibratesDepth: false,
  };
}
