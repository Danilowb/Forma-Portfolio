export type OutputMode = "volume" | "relief" | "parametric" | "reference" | "single-photo" | "reconstruction";

/** Apenas sólidos paramétricos ou volume multivista validado podem virar arquivo final. */
export function canExportOutputMode(outputMode: OutputMode, volumeIsExportable: boolean, singlePhotoIsExportable = false) {
  return outputMode === "parametric"
    || (outputMode === "volume" && volumeIsExportable)
    || (outputMode === "single-photo" && singlePhotoIsExportable);
}

/**
 * Por que a malha reconstruída ainda não vira arquivo.
 *
 * O provider Image → 3D devolve *forma*, não peça: sem escala métrica, com
 * possíveis fragmentos soltos, sem garantia de manifold, base não plana e
 * espessura de parede arbitrária. Exportar isso como STL entrega uma peça com
 * dimensões erradas — e o usuário só descobre depois de gastar filamento.
 *
 * A liberação acontece junto com o pós-processamento compartilhado (escala,
 * solda, watertight, espessura), não antes.
 */
export const RECONSTRUCTION_EXPORT_BLOCK =
  "A malha reconstruída ainda não tem escala métrica nem verificação de impressão. "
  + "Visualize e valide a forma; a exportação entra com o pós-processamento.";
