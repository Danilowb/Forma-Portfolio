/**
 * PIPELINE HERDADO — extrusão de relevo por luminância.
 *
 * Este módulo deriva profundidade da luminância da imagem: sombra vira sulco e
 * reflexo vira saliência. Não é reconstrução geométrica, e nenhum ajuste de
 * suavização ou perfil muda isso, porque o sinal de entrada está errado.
 *
 * Continua em uso, e de propósito: ele é a implementação do **tier web**, onde
 * não há sidecar nem GPU. O que mudou no Chunk 6 foi a hierarquia — com o
 * sidecar disponível, quem lidera é a reconstrução real (ver activeOutput.ts).
 *
 * Não adicione recursos aqui. Correções de bug, sim.
 */

import * as THREE from "three";

export type CropSettings = {
  zoom: number;
  offsetX: number;
  offsetY: number;
  detail: number;
  isolateBackground: boolean;
  backgroundThreshold: number;
  invertMask: boolean;
  invertRelief: boolean;
  outlineRecovery?: boolean;
};

export type ReliefSurfaceMode = "silhouette" | "photo-relief";

export type ReliefSettings = {
  width: number;
  height: number;
  depth: number;
  thickness: number;
  surfaceMode?: ReliefSurfaceMode;
  smoothing?: number;
  reliefStrength?: number;
};

export type HeightMapData = {
  heights: number[][];
  mask: number[][];
  activeCells: number;
};

export type ProcessedReference = HeightMapData & {
  previewUrl: string;
};

type Point = [number, number, number];
type MaskCell = [number, number];

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const isVisible = (value: number | undefined) => (value ?? 0) > 0.12;

function drawCroppedImage(
  context: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number,
  crop: CropSettings,
) {
  const coverScale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const scale = coverScale * crop.zoom;
  const drawWidth = image.naturalWidth * scale;
  const drawHeight = image.naturalHeight * scale;
  const offsetX = (crop.offsetX / 100) * width * 0.65;
  const offsetY = (crop.offsetY / 100) * height * 0.65;

  context.clearRect(0, 0, width, height);
  context.drawImage(image, (width - drawWidth) / 2 + offsetX, (height - drawHeight) / 2 + offsetY, drawWidth, drawHeight);
}

function averageCornerColor(data: Uint8ClampedArray, width: number, height: number) {
  const samples: [number, number][] = [[1, 1], [Math.max(1, width - 2), 1], [1, Math.max(1, height - 2)], [Math.max(1, width - 2), Math.max(1, height - 2)]];
  const sum = samples.reduce((acc, [x, y]) => {
    const index = (y * width + x) * 4;
    acc[0] += data[index] ?? 255;
    acc[1] += data[index + 1] ?? 255;
    acc[2] += data[index + 2] ?? 255;
    return acc;
  }, [0, 0, 0]);
  return sum.map(value => value / samples.length) as [number, number, number];
}

function pixelMask(red: number, green: number, blue: number, background: [number, number, number], crop: CropSettings) {
  if (!crop.isolateBackground) return 1;
  const distance = Math.sqrt((red - background[0]) ** 2 + (green - background[1]) ** 2 + (blue - background[2]) ** 2);
  const feather = 54;
  let mask = clamp((distance - crop.backgroundThreshold) / feather);
  if (crop.invertMask) mask = 1 - mask;
  return mask;
}

function dilateMask(mask: boolean[][]) {
  const rows = mask.length;
  const columns = mask[0]?.length ?? 0;
  return mask.map((row, rowIndex) => row.map((value, columnIndex) => value || neighbors(rowIndex, columnIndex, rows, columns)
    .some(([nextRow, nextColumn]) => mask[nextRow]?.[nextColumn])));
}

/**
 * Recupera uma área clara delimitada por linhas ou bordas escuras. É um fallback para
 * desenhos de produto em fundo branco, nos quais a distância de cor para o fundo é baixa.
 */
export function recoverOutlineMask(luminance: number[][], edgeThreshold = 0.075) {
  const rows = luminance.length;
  const columns = luminance[0]?.length ?? 0;
  if (!rows || !columns) return [] as boolean[][];
  const edges = luminance.map((row, rowIndex) => row.map((value, columnIndex) => {
    const horizontal = Math.max(Math.abs(value - (luminance[rowIndex]?.[columnIndex - 1] ?? value)), Math.abs(value - (luminance[rowIndex]?.[columnIndex + 1] ?? value)));
    const vertical = Math.max(Math.abs(value - (luminance[rowIndex - 1]?.[columnIndex] ?? value)), Math.abs(value - (luminance[rowIndex + 1]?.[columnIndex] ?? value)));
    return Math.max(horizontal, vertical) >= edgeThreshold;
  }));
  // Linhas de catálogo podem ser anti-aliased ou conter intervalos de um pixel.
  const barriers = dilateMask(edges);
  const exterior = Array.from({ length: rows }, () => Array(columns).fill(false));
  const queue: MaskCell[] = [];
  const enqueue = (row: number, column: number) => {
    if (row < 0 || column < 0 || row >= rows || column >= columns || barriers[row]?.[column] || exterior[row]?.[column]) return;
    exterior[row][column] = true;
    queue.push([row, column]);
  };
  for (let column = 0; column < columns; column += 1) { enqueue(0, column); enqueue(rows - 1, column); }
  for (let row = 0; row < rows; row += 1) { enqueue(row, 0); enqueue(row, columns - 1); }
  while (queue.length) {
    const [row, column] = queue.shift() as MaskCell;
    orthogonalNeighbors(row, column, rows, columns).forEach(([nextRow, nextColumn]) => enqueue(nextRow, nextColumn));
  }
  const interiorCoverage = exterior.flatMap((row, rowIndex) => row.map((outside, columnIndex) => !outside && !barriers[rowIndex]?.[columnIndex]))
    .filter(Boolean).length / (rows * columns);
  const recovered = exterior.map(row => row.map(outside => !outside));
  // Um contorno sem interior ou que isola praticamente toda a foto é pior que a segmentação por cor.
  return interiorCoverage < 0.002 || interiorCoverage > 0.72
    ? Array.from({ length: rows }, () => Array(columns).fill(false))
    : recovered;
}

function neighbors(row: number, column: number, rows: number, columns: number) {
  const output: MaskCell[] = [];
  for (let deltaRow = -1; deltaRow <= 1; deltaRow += 1) {
    for (let deltaColumn = -1; deltaColumn <= 1; deltaColumn += 1) {
      if (!deltaRow && !deltaColumn) continue;
      const nextRow = row + deltaRow;
      const nextColumn = column + deltaColumn;
      if (nextRow >= 0 && nextColumn >= 0 && nextRow < rows && nextColumn < columns) output.push([nextRow, nextColumn]);
    }
  }
  return output;
}

function orthogonalNeighbors(row: number, column: number, rows: number, columns: number) {
  return [[row - 1, column], [row + 1, column], [row, column - 1], [row, column + 1]]
    .filter(([nextRow, nextColumn]) => nextRow >= 0 && nextColumn >= 0 && nextRow < rows && nextColumn < columns) as MaskCell[];
}

function cleanBinaryMask(source: boolean[][]) {
  const rows = source.length;
  const columns = source[0]?.length ?? 0;
  if (!rows || !columns) return source;
  const visited = Array.from({ length: rows }, () => Array(columns).fill(false));
  const components: MaskCell[][] = [];

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!source[row]?.[column] || visited[row]?.[column]) continue;
      const queue: MaskCell[] = [[row, column]];
      const component: MaskCell[] = [];
      visited[row][column] = true;
      while (queue.length) {
        const [currentRow, currentColumn] = queue.shift() as MaskCell;
        component.push([currentRow, currentColumn]);
        orthogonalNeighbors(currentRow, currentColumn, rows, columns).forEach(([nextRow, nextColumn]) => {
          if (source[nextRow]?.[nextColumn] && !visited[nextRow]?.[nextColumn]) {
            visited[nextRow][nextColumn] = true;
            queue.push([nextRow, nextColumn]);
          }
        });
      }
      components.push(component);
    }
  }

  const largest = Math.max(0, ...components.map(component => component.length));
  const minimumMeaningfulArea = Math.max(4, Math.round(largest * 0.018));
  const cleaned = Array.from({ length: rows }, () => Array(columns).fill(false));
  components.filter(component => component.length >= minimumMeaningfulArea).forEach(component => component.forEach(([row, column]) => {
    cleaned[row][column] = true;
  }));

  const bridged = cleaned.map(row => [...row]);
  for (let row = 1; row < rows - 1; row += 1) {
    for (let column = 1; column < columns - 1; column += 1) {
      if (cleaned[row][column]) continue;
      const surrounding = neighbors(row, column, rows, columns).filter(([nextRow, nextColumn]) => cleaned[nextRow]?.[nextColumn]).length;
      const bridgesHorizontal = cleaned[row]?.[column - 1] && cleaned[row]?.[column + 1];
      const bridgesVertical = cleaned[row - 1]?.[column] && cleaned[row + 1]?.[column];
      if ((bridgesHorizontal || bridgesVertical) && surrounding >= 3) bridged[row][column] = true;
    }
  }

  const seen = Array.from({ length: rows }, () => Array(columns).fill(false));
  const maxHoleArea = Math.max(3, Math.round(rows * columns * 0.003));
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (bridged[row]?.[column] || seen[row]?.[column]) continue;
      const queue: MaskCell[] = [[row, column]];
      const hole: MaskCell[] = [];
      let touchesEdge = false;
      seen[row][column] = true;
      while (queue.length) {
        const [currentRow, currentColumn] = queue.shift() as MaskCell;
        hole.push([currentRow, currentColumn]);
        touchesEdge ||= currentRow === 0 || currentColumn === 0 || currentRow === rows - 1 || currentColumn === columns - 1;
        neighbors(currentRow, currentColumn, rows, columns).forEach(([nextRow, nextColumn]) => {
          if (!bridged[nextRow]?.[nextColumn] && !seen[nextRow]?.[nextColumn]) {
            seen[nextRow][nextColumn] = true;
            queue.push([nextRow, nextColumn]);
          }
        });
      }
      if (!touchesEdge && hole.length <= maxHoleArea) hole.forEach(([holeRow, holeColumn]) => { bridged[holeRow][holeColumn] = true; });
    }
  }
  return bridged;
}

function neighborhoodHeight(heights: number[][], mask: boolean[][], row: number, column: number) {
  const samples: number[] = [];
  neighbors(row, column, heights.length, heights[0]?.length ?? 0).concat([[row, column]]).forEach(([sampleRow, sampleColumn]) => {
    if (mask[sampleRow]?.[sampleColumn]) samples.push(heights[sampleRow]?.[sampleColumn] ?? 0.5);
  });
  return samples.length ? samples.reduce((sum, value) => sum + value, 0) / samples.length : 0.5;
}

export function cleanHeightMap(map: HeightMapData): HeightMapData {
  const rawMask = map.mask.map(row => row.map(value => isVisible(value)));
  const cleanedMask = cleanBinaryMask(rawMask);
  const heights = map.heights.map((row, rowIndex) => row.map((height, columnIndex) => {
    if (!cleanedMask[rowIndex]?.[columnIndex]) return 0;
    return rawMask[rowIndex]?.[columnIndex] ? height : neighborhoodHeight(map.heights, cleanedMask, rowIndex, columnIndex);
  }));
  const mask = cleanedMask.map(row => row.map(active => active ? 1 : 0));
  const activeCells = mask.flat().filter(Boolean).length;
  return { heights, mask, activeCells };
}

export function processReferenceImage(image: HTMLImageElement, crop: CropSettings): ProcessedReference {
  const size = Math.max(16, Math.min(72, Math.round(crop.detail)));
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = size;
  sampleCanvas.height = size;
  const context = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Não foi possível processar a imagem neste navegador.");
  drawCroppedImage(context, image, size, size, crop);
  const imageData = context.getImageData(0, 0, size, size);
  const background = averageCornerColor(imageData.data, size, size);
  const heights: number[][] = [];
  const mask: number[][] = [];
  const luminanceMap = Array.from({ length: size }, (_, row) => Array.from({ length: size }, (_, column) => {
    const index = (row * size + column) * 4;
    return (0.2126 * (imageData.data[index] ?? 255) + 0.7152 * (imageData.data[index + 1] ?? 255) + 0.0722 * (imageData.data[index + 2] ?? 255)) / 255;
  }));
  const outlineMask = crop.isolateBackground && crop.outlineRecovery ? recoverOutlineMask(luminanceMap) : null;

  for (let row = 0; row < size; row += 1) {
    const heightRow: number[] = [];
    const maskRow: number[] = [];
    for (let column = 0; column < size; column += 1) {
      const index = (row * size + column) * 4;
      const red = imageData.data[index] ?? 255;
      const green = imageData.data[index + 1] ?? 255;
      const blue = imageData.data[index + 2] ?? 255;
      const alpha = (imageData.data[index + 3] ?? 255) / 255;
      const luminance = luminanceMap[row]?.[column] ?? 1;
      const relief = crop.invertRelief ? luminance : 1 - luminance;
      const cellMask = (outlineMask ? (outlineMask[row]?.[column] ? 1 : 0) : pixelMask(red, green, blue, background, crop)) * alpha;
      const active = cellMask > 0.12;
      maskRow.push(active ? cellMask : 0);
      heightRow.push(active ? 0.18 + relief * 0.82 : 0);
    }
    heights.push(heightRow);
    mask.push(maskRow);
  }

  const cleaned = cleanHeightMap({ heights, mask, activeCells: 0 });
  const previewCanvas = document.createElement("canvas");
  previewCanvas.width = 520;
  previewCanvas.height = 520;
  const previewContext = previewCanvas.getContext("2d", { willReadFrequently: true });
  if (!previewContext) throw new Error("Não foi possível gerar a prévia.");
  drawCroppedImage(previewContext, image, 520, 520, crop);
  const previewData = previewContext.getImageData(0, 0, 520, 520);
  const previewBackground = averageCornerColor(previewData.data, 520, 520);
  if (crop.isolateBackground) {
    for (let index = 0; index < previewData.data.length; index += 4) {
      const pixel = index / 4;
      const row = Math.min(size - 1, Math.floor((Math.floor(pixel / 520) / 520) * size));
      const column = Math.min(size - 1, Math.floor(((pixel % 520) / 520) * size));
      const cellMask = outlineMask
        ? (cleaned.mask[row]?.[column] ?? 0)
        : pixelMask(previewData.data[index] ?? 255, previewData.data[index + 1] ?? 255, previewData.data[index + 2] ?? 255, previewBackground, crop);
      previewData.data[index + 3] = Math.round(cellMask * 255);
    }
    previewContext.putImageData(previewData, 0, 0);
  }
  return { ...cleaned, previewUrl: previewCanvas.toDataURL("image/png") };
}

export function createDemoHeightMap(detail = 42): HeightMapData {
  const size = Math.max(18, Math.round(detail));
  const heights: number[][] = [];
  const mask: number[][] = [];
  for (let row = 0; row < size; row += 1) {
    const heightRow: number[] = [];
    const maskRow: number[] = [];
    for (let column = 0; column < size; column += 1) {
      const x = (column / (size - 1)) * 2 - 1;
      const y = (row / (size - 1)) * 2 - 1;
      const ring = Math.abs(Math.sqrt(x * x + y * y) - 0.56) < 0.17;
      const center = Math.abs(x) < 0.15 || Math.abs(y) < 0.15;
      const active = ring || (center && Math.sqrt(x * x + y * y) < 0.72);
      heightRow.push(active ? clamp(0.32 + (1 - Math.sqrt(x * x + y * y)) * 0.68) : 0);
      maskRow.push(active ? 1 : 0);
    }
    heights.push(heightRow);
    mask.push(maskRow);
  }
  return cleanHeightMap({ heights, mask, activeCells: 0 });
}

function smoothedHeights(map: HeightMapData, settings: ReliefSettings) {
  const mode = settings.surfaceMode ?? "silhouette";
  if (mode === "silhouette") return map.mask.map(row => row.map(value => isVisible(value) ? 0.56 : 0));
  const strength = clamp((settings.reliefStrength ?? 45) / 100);
  const blend = clamp((settings.smoothing ?? 70) / 100);
  let surface = map.heights.map((row, rowIndex) => row.map((value, columnIndex) => isVisible(map.mask[rowIndex]?.[columnIndex]) ? value : 0));
  const passes = Math.max(1, Math.round(blend * 3));
  for (let pass = 0; pass < passes; pass += 1) {
    surface = surface.map((row, rowIndex) => row.map((value, columnIndex) => {
      if (!isVisible(map.mask[rowIndex]?.[columnIndex])) return 0;
      const adjacent = neighbors(rowIndex, columnIndex, map.heights.length, map.heights[0]?.length ?? 0)
        .filter(([nextRow, nextColumn]) => isVisible(map.mask[nextRow]?.[nextColumn]))
        .map(([nextRow, nextColumn]) => surface[nextRow]?.[nextColumn] ?? value);
      const average = adjacent.length ? adjacent.reduce((sum, adjacentValue) => sum + adjacentValue, 0) / adjacent.length : value;
      return value * (1 - blend) + average * blend;
    }));
  }
  return surface.map((row, rowIndex) => row.map((value, columnIndex) => {
    if (!isVisible(map.mask[rowIndex]?.[columnIndex])) return 0;
    return clamp(0.56 + (value - 0.56) * strength, 0.18, 0.94);
  }));
}

export function createReliefGeometry(inputMap: HeightMapData, settings: ReliefSettings) {
  const map = cleanHeightMap(inputMap);
  const rows = map.heights.length;
  const columns = map.heights[0]?.length ?? 0;
  const vertices: number[] = [];
  let minRow = rows;
  let maxRow = -1;
  let minColumn = columns;
  let maxColumn = -1;
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!isVisible(map.mask[row]?.[column])) continue;
      minRow = Math.min(minRow, row); maxRow = Math.max(maxRow, row);
      minColumn = Math.min(minColumn, column); maxColumn = Math.max(maxColumn, column);
    }
  }
  const geometry = new THREE.BufferGeometry();
  if (maxRow < 0 || maxColumn < 0) return geometry;
  const activeColumns = Math.max(1, maxColumn - minColumn + 1);
  const activeRows = Math.max(1, maxRow - minRow + 1);
  const dx = settings.width / activeColumns;
  const dz = settings.height / activeRows;
  const surface = smoothedHeights(map, settings);
  const addTriangle = (a: Point, b: Point, c: Point) => vertices.push(...a, ...b, ...c);
  const addQuad = (a: Point, b: Point, c: Point, d: Point) => { addTriangle(a, b, c); addTriangle(a, c, d); };
  const cellHeight = (row: number, column: number) => isVisible(map.mask[row]?.[column]) ? settings.thickness + (surface[row]?.[column] ?? 0.56) * settings.depth : 0;
  const cornerHeight = (row: number, column: number, fallback: number) => {
    const candidates: MaskCell[] = [[row - 1, column - 1], [row - 1, column], [row, column - 1], [row, column]];
    const values = candidates.filter(([candidateRow, candidateColumn]) => isVisible(map.mask[candidateRow]?.[candidateColumn]))
      .map(([candidateRow, candidateColumn]) => cellHeight(candidateRow, candidateColumn));
    return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;
  };

  for (let row = minRow; row <= maxRow; row += 1) {
    for (let column = minColumn; column <= maxColumn; column += 1) {
      if (!isVisible(map.mask[row]?.[column])) continue;
      const fallback = cellHeight(row, column);
      const northWest = cornerHeight(row, column, fallback);
      const northEast = cornerHeight(row, column + 1, fallback);
      const southWest = cornerHeight(row + 1, column, fallback);
      const southEast = cornerHeight(row + 1, column + 1, fallback);
      const x0 = -settings.width / 2 + (column - minColumn) * dx;
      const x1 = x0 + dx;
      const z0 = -settings.height / 2 + (row - minRow) * dz;
      const z1 = z0 + dz;
      const northWestPoint: Point = [x0, northWest, z0];
      const southWestPoint: Point = [x0, southWest, z1];
      const southEastPoint: Point = [x1, southEast, z1];
      const northEastPoint: Point = [x1, northEast, z0];
      addQuad(northWestPoint, southWestPoint, southEastPoint, northEastPoint);
      addQuad([x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]);

      if (!isVisible(map.mask[row]?.[column - 1])) addQuad([x0, 0, z0], [x0, 0, z1], southWestPoint, northWestPoint);
      if (!isVisible(map.mask[row]?.[column + 1])) addQuad([x1, 0, z1], [x1, 0, z0], northEastPoint, southEastPoint);
      if (!isVisible(map.mask[row - 1]?.[column])) addQuad([x1, 0, z0], [x0, 0, z0], northWestPoint, northEastPoint);
      if (!isVisible(map.mask[row + 1]?.[column])) addQuad([x0, 0, z1], [x1, 0, z1], southEastPoint, southWestPoint);
    }
  }
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function geometryStats(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute("position");
  const triangles = positions ? Math.floor(positions.count / 3) : 0;
  return { triangles, vertices: positions?.count ?? 0 };
}

/** Retorna a razão altura/largura da área realmente ativa da máscara. */
export function getMaskAspectRatio(map: HeightMapData) {
  let minRow = map.mask.length;
  let maxRow = -1;
  let minColumn = map.mask[0]?.length ?? 0;
  let maxColumn = -1;
  map.mask.forEach((row, rowIndex) => row.forEach((value, columnIndex) => {
    if (!isVisible(value)) return;
    minRow = Math.min(minRow, rowIndex);
    maxRow = Math.max(maxRow, rowIndex);
    minColumn = Math.min(minColumn, columnIndex);
    maxColumn = Math.max(maxColumn, columnIndex);
  }));
  if (maxRow < 0 || maxColumn < 0) return 1;
  return Math.max(1, maxRow - minRow + 1) / Math.max(1, maxColumn - minColumn + 1);
}
