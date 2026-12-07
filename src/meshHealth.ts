import type { MeshAnalysis } from "./meshRepair";
import type { OutputMode } from "./outputPolicy";

/**
 * Alias do tipo canônico.
 *
 * Esta união já esteve duplicada em três arquivos, e a divergência quebrou a
 * compilação quando o modo "reconstruction" foi adicionado em apenas um deles.
 * Mantido como alias só para não quebrar quem já importa `MeshOutputMode`.
 */
export type MeshOutputMode = OutputMode;

export function isMeshReady(analysis: MeshAnalysis) {
  return analysis.printable
    && analysis.degenerateTriangles === 0
    && analysis.boundaryEdges === 0
    && analysis.nonManifoldEdges === 0
    && analysis.components === 1;
}

export function getMeshHealthMessage(input: {
  analysis: MeshAnalysis;
  outputMode: MeshOutputMode;
  volumeReady: boolean;
  viewsTooSimilar: boolean;
}) {
  const { analysis, outputMode, volumeReady, viewsTooSimilar } = input;
  if (outputMode === "reconstruction") {
    // A imprimibilidade da malha reconstruída é decidida pelo sidecar, que mede
    // escala, espessura e balanço em milímetros. Repetir aqui uma avaliação
    // baseada só na topologia daria duas respostas para a mesma pergunta.
    return "Malha reconstruída a partir da foto. Use \u201cPreparar para impressão\u201d para dar escala e verificar se ela imprime.";
  }
  if (outputMode === "reference") {
    return "Referência única em análise visual. Nenhuma malha de silhueta foi criada ou liberada para exportação; escolha um modelo funcional ou adicione uma lateral real.";
  }
  if (outputMode === "volume" && !volumeReady) {
    return "O volume ainda não foi formado. Envie frente e lateral para ativar uma malha 3D real.";
  }
  if (outputMode === "volume" && viewsTooSimilar) {
    return "As vistas carregadas são muito parecidas. O volume é apenas uma prévia: capture uma lateral real antes de exportar.";
  }
  if (isMeshReady(analysis)) {
    return outputMode === "parametric"
      ? "Modelo funcional pronto para exportação. A malha está fechada, sem faces degeneradas e sem arestas não-manifold."
      : outputMode === "single-photo"
        ? "Malha por foto única pronta para exportação. Revise profundidade, furos e encaixes que não aparecem na imagem."
      : "Malha pronta para exportação. Confirme apenas as medidas críticas no fatiador antes de fabricar.";
  }
  return "Há pontos que merecem revisão. A exportação executará o reparo novamente e preservará a escala em milímetros.";
}
