import { mkdirSync, writeFileSync } from "node:fs";
import { Mesh } from "three";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { createDemoHeightMap, createReliefGeometry } from "./relief";
import { analyzeMesh, repairMesh } from "./meshRepair";
import { fitsEnder3V3SE } from "./printerFit";

const geometry = createReliefGeometry(createDemoHeightMap(32), {
  width: 120,
  height: 120,
  depth: 10,
  thickness: 2.4,
});
const before = analyzeMesh(geometry);
const repaired = repairMesh(geometry);
const { x, y, z } = repaired.after.dimensions;
const report = {
  source: "synthetic-height-map",
  before,
  after: repaired.after,
  fitsEnder3V3SE: fitsEnder3V3SE({ width: x, height: y, depth: z }),
  removedTriangles: repaired.removedTriangles,
};
if (!repaired.after.printable) {
  throw new Error("A malha sintética não passou na verificação.");
}
mkdirSync("demo-output", { recursive: true });
writeFileSync("demo-output/forma-demo.stl", new STLExporter().parse(new Mesh(repaired.geometry)));
writeFileSync("demo-output/diagnostico.json", JSON.stringify(report, null, 2) + "\n");
console.log("Criados: demo-output/forma-demo.stl e demo-output/diagnostico.json");
