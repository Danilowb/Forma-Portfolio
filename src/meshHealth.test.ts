import { describe, expect, it } from "vitest";
import { getMeshHealthMessage, isMeshReady } from "./meshHealth";
import type { MeshAnalysis } from "./meshRepair";

const healthy: MeshAnalysis = {
  triangles: 60,
  vertices: 32,
  degenerateTriangles: 0,
  boundaryEdges: 0,
  nonManifoldEdges: 0,
  components: 1,
  duplicateVertexRatio: 0,
  finite: true,
  printable: true,
  dimensions: { x: 90, y: 140, z: 173 },
};

describe("estado de integridade da malha", () => {
  it("marca o modelo paramétrico saudável como pronto para exportação", () => {
    expect(isMeshReady(healthy)).toBe(true);
    expect(getMeshHealthMessage({ analysis: healthy, outputMode: "parametric", volumeReady: true, viewsTooSimilar: false }))
      .toContain("pronto para exportação");
  });

  it("não classifica uma malha com borda aberta como pronta", () => {
    expect(isMeshReady({ ...healthy, boundaryEdges: 2 })).toBe(false);
  });

  it("explica que uma referência única não cria uma malha exportável", () => {
    expect(getMeshHealthMessage({ analysis: healthy, outputMode: "reference", volumeReady: false, viewsTooSimilar: false }))
      .toContain("Nenhuma malha de silhueta foi criada");
  });
});

describe("modo reconstrução", () => {
  it("aponta para o preparo em vez de julgar a imprimibilidade sozinho", () => {
    // Quem decide se imprime é o sidecar, que mede em milímetros. Uma segunda
    // avaliação só por topologia daria duas respostas para a mesma pergunta.
    const message = getMeshHealthMessage({
      analysis: { printable: true, degenerateTriangles: 0, boundaryEdges: 0, nonManifoldEdges: 0, components: 1 } as never,
      outputMode: "reconstruction",
      volumeReady: false,
      viewsTooSimilar: false,
    });
    expect(message).toContain("Preparar para impressão");
    expect(message).not.toContain("pronta para exportação");
  });
});
