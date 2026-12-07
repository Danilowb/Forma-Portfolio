import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type MeshAnalysis = {
  triangles: number;
  vertices: number;
  degenerateTriangles: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  components: number;
  duplicateVertexRatio: number;
  finite: boolean;
  printable: boolean;
  dimensions: { x: number; y: number; z: number };
};

export type MeshRepairResult = {
  geometry: THREE.BufferGeometry;
  before: MeshAnalysis;
  after: MeshAnalysis;
  removedTriangles: number;
  mergedVertices: number;
  sealedLoops: number;
};

type BoundaryEdge = {
  first: number;
  second: number;
  key: string;
  count: number;
};

const vertexKey = (x: number, y: number, z: number, tolerance = 1e-4) =>
  `${Math.round(x / tolerance)},${Math.round(y / tolerance)},${Math.round(z / tolerance)}`;

function triangleAreaSquared(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  return new THREE.Vector3().crossVectors(ab, ac).lengthSq() * 0.25;
}

function nonIndexedPositions(geometry: THREE.BufferGeometry) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  return {
    geometry: source,
    attribute: source.getAttribute("position") as THREE.BufferAttribute,
  };
}

function indexedEdgeData(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const index = geometry.getIndex();
  const edgeMap = new Map<string, BoundaryEdge>();
  const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
  const indexAt = (offset: number) => index ? index.getX(offset) : offset;

  const addEdge = (first: number, second: number) => {
    const key = first < second ? `${first}|${second}` : `${second}|${first}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      edgeMap.set(key, { first, second, key, count: 1 });
    }
  };

  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const offset = triangle * 3;
    const first = indexAt(offset);
    const second = indexAt(offset + 1);
    const third = indexAt(offset + 2);
    addEdge(first, second);
    addEdge(second, third);
    addEdge(third, first);
  }

  return {
    position,
    index,
    boundaryEdges: Array.from(edgeMap.values()).filter(edge => edge.count === 1),
  };
}

function boundaryLoops(geometry: THREE.BufferGeometry) {
  const { boundaryEdges } = indexedEdgeData(geometry);
  const adjacency = new Map<number, BoundaryEdge[]>();
  boundaryEdges.forEach(edge => {
    const first = adjacency.get(edge.first) ?? [];
    const second = adjacency.get(edge.second) ?? [];
    first.push(edge);
    second.push(edge);
    adjacency.set(edge.first, first);
    adjacency.set(edge.second, second);
  });

  const visited = new Set<string>();
  const loops: number[][] = [];
  boundaryEdges.forEach(edge => {
    if (visited.has(edge.key)) return;
    const loop = [edge.first, edge.second];
    visited.add(edge.key);
    let previous = edge.first;
    let current = edge.second;
    let closed = false;

    for (let attempts = 0; attempts <= boundaryEdges.length; attempts += 1) {
      const candidates = (adjacency.get(current) ?? []).filter(candidate => !visited.has(candidate.key));
      const nextEdge = candidates.find(candidate => {
        const next = candidate.first === current ? candidate.second : candidate.first;
        return next !== previous;
      }) ?? candidates[0];
      if (!nextEdge) break;
      visited.add(nextEdge.key);
      const next = nextEdge.first === current ? nextEdge.second : nextEdge.first;
      if (next === loop[0]) {
        closed = true;
        break;
      }
      loop.push(next);
      previous = current;
      current = next;
    }

    if (closed && loop.length >= 3) loops.push(loop);
  });
  return loops;
}

function pushPosition(target: number[], position: THREE.BufferAttribute, index: number) {
  target.push(position.getX(index), position.getY(index), position.getZ(index));
}

function loopNormal(loop: number[], position: THREE.BufferAttribute) {
  const normal = new THREE.Vector3();
  for (let pointer = 0; pointer < loop.length; pointer += 1) {
    const current = loop[pointer];
    const next = loop[(pointer + 1) % loop.length];
    const currentPoint = new THREE.Vector3(position.getX(current), position.getY(current), position.getZ(current));
    const nextPoint = new THREE.Vector3(position.getX(next), position.getY(next), position.getZ(next));
    normal.x += (currentPoint.y - nextPoint.y) * (currentPoint.z + nextPoint.z);
    normal.y += (currentPoint.z - nextPoint.z) * (currentPoint.x + nextPoint.x);
    normal.z += (currentPoint.x - nextPoint.x) * (currentPoint.y + nextPoint.y);
  }
  return normal;
}

function capBoundaryLoops(geometry: THREE.BufferGeometry) {
  const loops = boundaryLoops(geometry);
  if (!loops.length) return { geometry, sealedLoops: 0 };

  const { position, index } = indexedEdgeData(geometry);
  const positions: number[] = [];
  const triangleCount = index ? Math.floor(index.count / 3) : Math.floor(position.count / 3);
  const indexAt = (offset: number) => index ? index.getX(offset) : offset;

  for (let triangle = 0; triangle < triangleCount; triangle += 1) {
    const offset = triangle * 3;
    pushPosition(positions, position, indexAt(offset));
    pushPosition(positions, position, indexAt(offset + 1));
    pushPosition(positions, position, indexAt(offset + 2));
  }

  let sealedLoops = 0;
  loops.forEach(loop => {
    if (loopNormal(loop, position).lengthSq() < 1e-8) return;
    const center = new THREE.Vector3();
    loop.forEach(vertex => {
      center.x += position.getX(vertex);
      center.y += position.getY(vertex);
      center.z += position.getZ(vertex);
    });
    center.multiplyScalar(1 / loop.length);
    for (let pointer = 0; pointer < loop.length; pointer += 1) {
      pushPosition(positions, position, loop[pointer]);
      pushPosition(positions, position, loop[(pointer + 1) % loop.length]);
      positions.push(center.x, center.y, center.z);
    }
    sealedLoops += 1;
  });

  const capped = new THREE.BufferGeometry();
  capped.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.dispose();
  return { geometry: capped, sealedLoops };
}

export function analyzeMesh(geometry: THREE.BufferGeometry): MeshAnalysis {
  const inputVertexCount = geometry.getAttribute("position")?.count ?? 0;
  if (inputVertexCount < 3) {
    return {
      triangles: 0,
      vertices: inputVertexCount,
      degenerateTriangles: 0,
      boundaryEdges: 0,
      nonManifoldEdges: 0,
      components: 0,
      duplicateVertexRatio: 0,
      finite: true,
      printable: false,
      dimensions: { x: 0, y: 0, z: 0 },
    };
  }
  const { geometry: source, attribute } = nonIndexedPositions(geometry);
  const triangles = Math.floor((attribute?.count ?? 0) / 3);
  let degenerateTriangles = 0;
  let finite = true;
  const uniqueVertices = new Set<string>();
  const edgeCounts = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  const addEdge = (first: string, second: string) => {
    const edge = first < second ? `${first}|${second}` : `${second}|${first}`;
    edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1);
    const firstNeighbors = adjacency.get(first) ?? new Set<string>();
    const secondNeighbors = adjacency.get(second) ?? new Set<string>();
    firstNeighbors.add(second);
    secondNeighbors.add(first);
    adjacency.set(first, firstNeighbors);
    adjacency.set(second, secondNeighbors);
  };

  for (let index = 0; index < attribute.count; index += 3) {
    a.fromBufferAttribute(attribute, index);
    b.fromBufferAttribute(attribute, index + 1);
    c.fromBufferAttribute(attribute, index + 2);
    finite = finite && [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z].every(Number.isFinite);
    if (triangleAreaSquared(a, b, c) < 1e-10) degenerateTriangles += 1;
    const keys = [vertexKey(a.x, a.y, a.z), vertexKey(b.x, b.y, b.z), vertexKey(c.x, c.y, c.z)];
    keys.forEach(key => uniqueVertices.add(key));
    addEdge(keys[0], keys[1]);
    addEdge(keys[1], keys[2]);
    addEdge(keys[2], keys[0]);
  }

  let components = 0;
  const visited = new Set<string>();
  Array.from(adjacency.keys()).forEach(vertex => {
    if (visited.has(vertex)) return;
    components += 1;
    const queue = [vertex];
    visited.add(vertex);
    while (queue.length) {
      const current = queue.pop();
      if (!current) continue;
      Array.from(adjacency.get(current) ?? []).forEach(neighbor => {
        if (visited.has(neighbor)) return;
        visited.add(neighbor);
        queue.push(neighbor);
      });
    }
  });

  source.computeBoundingBox();
  const size = new THREE.Vector3();
  source.boundingBox?.getSize(size);
  const boundaryEdges = Array.from(edgeCounts.values()).filter(count => count === 1).length;
  const nonManifoldEdges = Array.from(edgeCounts.values()).filter(count => count > 2).length;
  const duplicateVertexRatio = inputVertexCount
    ? Math.max(0, 1 - uniqueVertices.size / inputVertexCount)
    : 0;
  const printable = finite && triangles > 0 && degenerateTriangles === 0 && nonManifoldEdges === 0;
  source.dispose();

  return {
    triangles,
    vertices: inputVertexCount,
    degenerateTriangles,
    boundaryEdges,
    nonManifoldEdges,
    components,
    duplicateVertexRatio,
    finite,
    printable,
    dimensions: { x: size.x, y: size.y, z: size.z },
  };
}

export function repairMesh(geometry: THREE.BufferGeometry): MeshRepairResult {
  const before = analyzeMesh(geometry);
  if (before.triangles === 0) {
    return {
      geometry: geometry.clone(),
      before,
      after: before,
      removedTriangles: 0,
      mergedVertices: 0,
      sealedLoops: 0,
    };
  }
  const { geometry: source, attribute } = nonIndexedPositions(geometry);
  const positions: number[] = [];
  let removedTriangles = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  for (let index = 0; index < attribute.count; index += 3) {
    a.fromBufferAttribute(attribute, index);
    b.fromBufferAttribute(attribute, index + 1);
    c.fromBufferAttribute(attribute, index + 2);
    if (![a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z].every(Number.isFinite)) {
      removedTriangles += 1;
      continue;
    }
    if (triangleAreaSquared(a, b, c) < 1e-10) {
      removedTriangles += 1;
      continue;
    }
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  source.dispose();

  const clean = new THREE.BufferGeometry();
  clean.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const welded = mergeVertices(clean, 1e-4);
  clean.dispose();
  const capped = capBoundaryLoops(welded);
  const repaired = mergeVertices(capped.geometry, 1e-4);
  capped.geometry.dispose();
  repaired.deleteAttribute("normal");
  repaired.computeVertexNormals();
  repaired.computeBoundingBox();
  repaired.computeBoundingSphere();
  const after = analyzeMesh(repaired);

  return {
    geometry: repaired,
    before,
    after,
    removedTriangles,
    mergedVertices: Math.max(0, before.vertices - after.vertices),
    sealedLoops: capped.sealedLoops,
  };
}
