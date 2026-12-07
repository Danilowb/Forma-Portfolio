import { describe, expect, it } from "vitest";
import { ENDER_3_V3_SE_BUILD_VOLUME_MM, fitsEnder3V3SE } from "./printerFit";

describe("Ender-3 V3 SE", () => {
  it("usa X=220, Y=220 e Z=250 — altura não é confundida com profundidade", () => {
    expect(ENDER_3_V3_SE_BUILD_VOLUME_MM).toEqual({ width: 220, depth: 220, height: 250 });
    expect(fitsEnder3V3SE({ width: 220, depth: 220, height: 250 })).toBe(true);
    expect(fitsEnder3V3SE({ width: 220, depth: 221, height: 240 })).toBe(false);
    expect(fitsEnder3V3SE({ width: 220, depth: 210, height: 251 })).toBe(false);
  });

  it("recusa medidas inválidas em vez de declarar que cabem", () => {
    expect(fitsEnder3V3SE({ width: 0, depth: 20, height: 30 })).toBe(false);
    expect(fitsEnder3V3SE({ width: Number.NaN, depth: 20, height: 30 })).toBe(false);
  });
});
