import { describe, expect, it } from "vitest";
import { calibrateFromReference, normalizedDistance } from "./calibration";

describe("calibração por referência", () => {
  it("calcula a escala entre dois pontos normalizados", () => {
    expect(normalizedDistance({ x: 0.1, y: 0.2 }, { x: 0.4, y: 0.2 })).toBeCloseTo(0.3);
    expect(normalizedDistance({ x: 0.1, y: 0.2 }, { x: 0.4, y: 0.2 }, 2)).toBeCloseTo(0.6);
  });

  it("converte a silhueta em dimensões reais a partir de uma medida conhecida", () => {
    const map = { heights: [[1, 1], [1, 1]], mask: [[1, 1], [1, 1]], activeCells: 4 };
    const result = calibrateFromReference(map, { x: 0, y: 0 }, { x: 0.5, y: 0 }, 50);
    expect(result.width).toBeCloseTo(100);
    expect(result.height).toBeCloseTo(100);
    expect(result.calibratesDepth).toBe(false);
  });

  it("mantém a escala correta ao calibrar uma referência em imagem retangular", () => {
    const map = { heights: [[1, 1], [1, 1]], mask: [[1, 1], [1, 1]], activeCells: 4 };
    const result = calibrateFromReference(map, { x: 0, y: 0 }, { x: 0.5, y: 0 }, 50, 2);
    expect(result.width).toBeCloseTo(100);
    expect(result.height).toBeCloseTo(50);
  });
});
