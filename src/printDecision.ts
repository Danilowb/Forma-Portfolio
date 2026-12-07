export type DecisionStatus = "ready" | "supports" | "reposition" | string;
export type PoseMode = "preserved" | "optimized" | undefined;

export type PrintPrepStatus = {
  kind: "ok" | "warning" | "error";
  text: string;
};

export function formatSupportPercent(value: number): string {
  const percent = value * 100;
  if (percent === 0) return "0%";
  if (percent < 1) return `${percent.toFixed(1)}%`;
  return `${percent.toFixed(0)}%`;
}

export function supportLevel(value: number | null): "good" | "low" | "critical" | null {
  if (value === null) return null;
  if (value >= 0.05) return "good";
  if (value >= 0.02) return "low";
  return "critical";
}

export function printPrepStatus(input: {
  hasBlockers: boolean;
  support: number | null;
  decisionStatus?: DecisionStatus | null;
  poseMode?: PoseMode;
}): PrintPrepStatus {
  if (input.hasBlockers) return { kind: "error", text: "Precisa de atenção antes de imprimir" };
  if (input.support !== null && input.support >= 0.05) {
    return { kind: "ok", text: "Pronta para imprimir" };
  }
  if (input.decisionStatus === "reposition" && input.poseMode !== "optimized") {
    return { kind: "warning", text: "Modelo preparado — o Forma encontrou uma posição mais estável" };
  }
  return { kind: "warning", text: "Modelo preparado — suporte de impressão recomendado" };
}
