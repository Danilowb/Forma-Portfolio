import { describe, expect, it } from "vitest";
import { formatSupportPercent, printPrepStatus, supportLevel } from "./printDecision";

describe("printDecision", () => {
  it("não arredonda 0,2% para zero", () => {
    expect(formatSupportPercent(0.00204)).toBe("0.2%");
  });

  it("classifica apoio crítico, baixo e suficiente", () => {
    expect(supportLevel(0.002)).toBe("critical");
    expect(supportLevel(0.03)).toBe("low");
    expect(supportLevel(0.05)).toBe("good");
  });

  it("recomenda reposicionamento sem dizer que já o aplicou", () => {
    expect(printPrepStatus({ hasBlockers: false, support: 0.002, decisionStatus: "reposition", poseMode: "preserved" }).text)
      .toContain("posição mais estável");
  });

  it("uma pose otimizada com apoio suficiente fica pronta", () => {
    expect(printPrepStatus({ hasBlockers: false, support: 0.2, decisionStatus: "reposition", poseMode: "optimized" }))
      .toEqual({ kind: "ok", text: "Pronta para imprimir" });
  });
});
