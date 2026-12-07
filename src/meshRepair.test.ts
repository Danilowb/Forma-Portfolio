import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { analyzeMesh, repairMesh } from "./meshRepair";
import { createDemoHeightMap, createReliefGeometry } from "./relief";

describe("análise e reparo de malha", () => {
  it("retorna diagnóstico seguro para uma geometria vazia", () => {
    const analysis = analyzeMesh(new THREE.BufferGeometry());
    expect(analysis.printable).toBe(false);
    expect(analysis.triangles).toBe(0);
    expect(analysis.dimensions).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("não falha ao reparar uma geometria vazia", () => {
    const repaired = repairMesh(new THREE.BufferGeometry());
    expect(repaired.after.triangles).toBe(0);
    expect(repaired.geometry.getAttribute("position")).toBeUndefined();
  });

  it("detecta e remove triângulo degenerado", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute([
        0, 0, 0, 1, 0, 0, 0, 1, 0,
        0, 0, 0, 0, 0, 0, 0, 0, 0,
      ], 3),
    );
    const before = analyzeMesh(geometry);
    const repaired = repairMesh(geometry);
    expect(before.degenerateTriangles).toBe(1);
    expect(repaired.after.degenerateTriangles).toBe(0);
    expect(repaired.removedTriangles).toBe(1);
  });

  it("analisa uma geometria fechada como imprimível", () => {
    const geometry = new THREE.BoxGeometry(20, 10, 5).toNonIndexed();
    const analysis = analyzeMesh(geometry);
    expect(analysis.finite).toBe(true);
    expect(analysis.boundaryEdges).toBe(0);
    expect(analysis.nonManifoldEdges).toBe(0);
    expect(analysis.printable).toBe(true);
  });

  it("mantém o relevo gerado como uma malha fechada", () => {
    const geometry = createReliefGeometry(createDemoHeightMap(24), {
      width: 120,
      height: 120,
      depth: 10,
      thickness: 2.4,
    });
    const analysis = analyzeMesh(geometry);
    const repaired = repairMesh(geometry);
    expect(analysis.degenerateTriangles).toBe(0);
    expect(repaired.after.degenerateTriangles).toBe(0);
    expect(repaired.after.nonManifoldEdges).toBe(0);
    expect(repaired.after.printable).toBe(true);
  });
});
