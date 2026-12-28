import type { PolyPoint2D } from '../types/fs';

/** Signed area using Shoelace formula (positive when vertices are CCW in X-Z plane) */
export function polygonSignedArea(poly: PolyPoint2D[]): number {
  const n = poly.length;
  if (n < 3) return 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum / 2;
}

/** Absolute area in m² (supports optional courtyard holes subtracted from outer ring) */
export function polygonAreaM2(poly: PolyPoint2D[], holes?: PolyPoint2D[][]): number {
  const outer = Math.abs(polygonSignedArea(poly));
  if (!holes || holes.length === 0) return outer;
  const holeSum = holes.reduce((s, h) => s + Math.abs(polygonSignedArea(h)), 0);
  return Math.max(0, outer - holeSum);
}

/** Geometric centroid of a simple polygon */
export function polygonCentroid(poly: PolyPoint2D[]): PolyPoint2D {
  const n = poly.length;
  if (n === 0) return { x: 0, z: 0 };
  if (n < 3) {
    return {
      x: poly.reduce((s, p) => s + p.x, 0) / n,
      z: poly.reduce((s, p) => s + p.z, 0) / n,
    };
  }
  let cx = 0;
  let cz = 0;
  let signedArea2 = 0;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cross = a.x * b.z - b.x * a.z;
    signedArea2 += cross;
    cx += (a.x + b.x) * cross;
    cz += (a.z + b.z) * cross;
  }
  if (Math.abs(signedArea2) < 1e-6) {
    return {
      x: poly.reduce((s, p) => s + p.x, 0) / n,
      z: poly.reduce((s, p) => s + p.z, 0) / n,
    };
  }
  return { x: cx / (3 * signedArea2), z: cz / (3 * signedArea2) };
}

/** Axis-aligned bounding box of polygon vertices */
export function polygonBounds(poly: PolyPoint2D[]): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  lengthM: number;
  widthM: number;
} {
  if (!poly.length) {
    return { minX: 0, maxX: 0, minZ: 0, maxZ: 0, lengthM: 0, widthM: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    lengthM: Number(Math.max(0, maxX - minX).toFixed(2)),
    widthM: Number(Math.max(0, maxZ - minZ).toFixed(2)),
  };
}

/** Build a centered rectangle polygon of lengthM (X) × widthM (Z) */
export function makeRectPolygon(lengthM: number, widthM: number, offsetX = 0, offsetZ = 0): PolyPoint2D[] {
  const hx = Math.max(1, lengthM) / 2;
  const hz = Math.max(1, widthM) / 2;
  return [
    { x: Number((-hx + offsetX).toFixed(2)), z: Number((-hz + offsetZ).toFixed(2)) },
    { x: Number((hx + offsetX).toFixed(2)), z: Number((-hz + offsetZ).toFixed(2)) },
    { x: Number((hx + offsetX).toFixed(2)), z: Number((hz + offsetZ).toFixed(2)) },
    { x: Number((-hx + offsetX).toFixed(2)), z: Number((hz + offsetZ).toFixed(2)) },
  ];
}

/** Scale a polygon proportionally around its center to new target bounding length/width */
export function scalePolygonToDims(poly: PolyPoint2D[], targetLengthM: number, targetWidthM: number): PolyPoint2D[] {
  const b = polygonBounds(poly);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  const sx = b.lengthM > 0.1 ? Math.max(1, targetLengthM) / b.lengthM : 1;
  const sz = b.widthM > 0.1 ? Math.max(1, targetWidthM) / b.widthM : 1;
  return poly.map((p) => ({
    x: Number((cx + (p.x - cx) * sx).toFixed(2)),
    z: Number((cz + (p.z - cz) * sz).toFixed(2)),
  }));
}

/** Uniformly scale polygon around origin (0,0) */
export function scalePolygonFactor(poly: PolyPoint2D[], factor: number, offsetX = 0, offsetZ = 0): PolyPoint2D[] {
  return poly.map((p) => ({
    x: Number((p.x * factor + offsetX).toFixed(2)),
    z: Number((p.z * factor + offsetZ).toFixed(2)),
  }));
}

/** Shift polygon so its bbox center is (0, 0) and return the shift vector in local coords */
export function recenterPolygon(poly: PolyPoint2D[]): { poly: PolyPoint2D[]; shiftX: number; shiftZ: number } {
  const b = polygonBounds(poly);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minZ + b.maxZ) / 2;
  return {
    poly: poly.map((p) => ({ x: Number((p.x - cx).toFixed(2)), z: Number((p.z - cz).toFixed(2)) })),
    shiftX: cx,
    shiftZ: cz,
  };
}

/** Transform a local Block polygon point into world (X, Z) meters matching Three.js rotation.y */
export function localToWorldPoint(
  p: PolyPoint2D,
  posXM: number,
  posZM: number,
  rotationDeg: number
): PolyPoint2D {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: posXM + p.x * c + p.z * s,
    z: posZM - p.x * s + p.z * c,
  };
}

/** Transform a world (X, Z) meter point back into local Block coordinates */
export function worldToLocalPoint(
  w: PolyPoint2D,
  posXM: number,
  posZM: number,
  rotationDeg: number
): PolyPoint2D {
  const dx = w.x - posXM;
  const dz = w.z - posZM;
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: dx * c - dz * s,
    z: dx * s + dz * c,
  };
}

/** Transform entire polygon to world coordinates */
export function polygonToWorld(
  poly: PolyPoint2D[],
  posXM: number,
  posZM: number,
  rotationDeg: number
): PolyPoint2D[] {
  return poly.map((p) => localToWorldPoint(p, posXM, posZM, rotationDeg));
}

/** Snap scalar value to grid increment */
export function snapValue(v: number, snapM: number): number {
  if (!snapM || snapM <= 0) return Number(v.toFixed(2));
  return Number((Math.round(v / snapM) * snapM).toFixed(2));
}

/** Insert a midpoint vertex on edge index (i -> i+1) */
export function insertVertexOnEdge(poly: PolyPoint2D[], edgeIndex: number): PolyPoint2D[] {
  const n = poly.length;
  if (n < 2) return poly;
  const i = ((edgeIndex % n) + n) % n;
  const a = poly[i];
  const b = poly[(i + 1) % n];
  const mid: PolyPoint2D = {
    x: Number(((a.x + b.x) / 2).toFixed(2)),
    z: Number(((a.z + b.z) / 2).toFixed(2)),
  };
  return [...poly.slice(0, i + 1), mid, ...poly.slice(i + 1)];
}

/** Remove vertex if polygon keeps at least 3 points */
export function deleteVertexAt(poly: PolyPoint2D[], idx: number): PolyPoint2D[] {
  if (poly.length <= 3) return poly;
  return poly.filter((_, i) => i !== idx);
}

/** Move edge endpoints (i and i+1) by world/local delta (dx, dz) — exact edge push/pull! */
export function translateEdge(
  poly: PolyPoint2D[],
  edgeIndex: number,
  dx: number,
  dz: number
): PolyPoint2D[] {
  const n = poly.length;
  const i0 = ((edgeIndex % n) + n) % n;
  const i1 = (i0 + 1) % n;
  return poly.map((p, i) =>
    i === i0 || i === i1
      ? { x: Number((p.x + dx).toFixed(2)), z: Number((p.z + dz).toFixed(2)) }
      : p
  );
}

/** Move edge strictly along its outward perpendicular normal by signed distance deltaN */
export function offsetEdgeNormal(
  poly: PolyPoint2D[],
  edgeIndex: number,
  deltaX: number,
  deltaZ: number
): PolyPoint2D[] {
  const n = poly.length;
  const i0 = ((edgeIndex % n) + n) % n;
  const i1 = (i0 + 1) % n;
  const a = poly[i0];
  const b = poly[i1];
  const ex = b.x - a.x;
  const ez = b.z - a.z;
  const len = Math.hypot(ex, ez);
  if (len < 1e-4) return poly;
  // Perpendicular unit vector
  const nx = -ez / len;
  const nz = ex / len;
  const proj = deltaX * nx + deltaZ * nz;
  return poly.map((p, i) =>
    i === i0 || i === i1
      ? { x: Number((p.x + nx * proj).toFixed(2)), z: Number((p.z + nz * proj).toFixed(2)) }
      : p
  );
}

/** Point-in-polygon ray casting test */
export function pointInPolygon(pt: PolyPoint2D, poly: PolyPoint2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > pt.z !== zj > pt.z && pt.x < ((xj - xi) * (pt.z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Check if two line segments (a-b) and (c-d) properly intersect */
export function segmentsIntersect(a: PolyPoint2D, b: PolyPoint2D, c: PolyPoint2D, d: PolyPoint2D): boolean {
  const orient = (p: PolyPoint2D, q: PolyPoint2D, r: PolyPoint2D) =>
    (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return ((o1 > 1e-6 && o2 < -1e-6) || (o1 < -1e-6 && o2 > 1e-6)) &&
    ((o3 > 1e-6 && o4 < -1e-6) || (o3 < -1e-6 && o4 > 1e-6));
}

/** Check if two polygons overlap (any edge intersection OR containment either way) */
export function polygonsOverlap(a: PolyPoint2D[], b: PolyPoint2D[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  // Fast AABB reject first (critical for 50-block perf!)
  const ba = polygonBounds(a);
  const bb = polygonBounds(b);
  if (ba.maxX <= bb.minX + 0.05 || bb.maxX <= ba.minX + 0.05 || ba.maxZ <= bb.minZ + 0.05 || bb.maxZ <= ba.minZ + 0.05) {
    return false;
  }
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      if (segmentsIntersect(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return pointInPolygon(a[0], b) || pointInPolygon(b[0], a);
}

function closestPointOnSegment(p: PolyPoint2D, a: PolyPoint2D, b: PolyPoint2D): PolyPoint2D {
  const abx = b.x - a.x;
  const abz = b.z - a.z;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-8) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.z - a.z) * abz) / lenSq));
  return { x: a.x + abx * t, z: a.z + abz * t };
}

/** Shortest edge-to-edge distance between two arbitrary polygons */
export function polygonsMinDistance(
  a: PolyPoint2D[],
  b: PolyPoint2D[]
): { distanceM: number; overlaps: boolean; pointA: PolyPoint2D; pointB: PolyPoint2D } {
  const overlaps = polygonsOverlap(a, b);
  if (overlaps) {
    return {
      distanceM: 0,
      overlaps: true,
      pointA: polygonCentroid(a),
      pointB: polygonCentroid(b),
    };
  }
  let bestSq = Infinity;
  let bestA = a[0] ?? { x: 0, z: 0 };
  let bestB = b[0] ?? { x: 0, z: 0 };

  for (const p of a) {
    for (let i = 0; i < b.length; i++) {
      const q = closestPointOnSegment(p, b[i], b[(i + 1) % b.length]);
      const dSq = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (dSq < bestSq) {
        bestSq = dSq;
        bestA = p;
        bestB = q;
      }
    }
  }
  for (const p of b) {
    for (let i = 0; i < a.length; i++) {
      const q = closestPointOnSegment(p, a[i], a[(i + 1) % a.length]);
      const dSq = (p.x - q.x) ** 2 + (p.z - q.z) ** 2;
      if (dSq < bestSq) {
        bestSq = dSq;
        bestA = q;
        bestB = p;
      }
    }
  }
  return {
    distanceM: Number(Math.sqrt(bestSq).toFixed(2)),
    overlaps: false,
    pointA: bestA,
    pointB: bestB,
  };
}

/** Check if a simple polygon has self-intersecting edges */
export function hasSelfIntersection(poly: PolyPoint2D[]): boolean {
  const n = poly.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a1 = poly[i];
    const a2 = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect(a1, a2, poly[j], poly[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Ensure polygon is centered properly and edge lengths are positive */
export function edgeLengthM(poly: PolyPoint2D[], edgeIdx: number): number {
  const n = poly.length;
  if (n < 2) return 0;
  const a = poly[edgeIdx % n];
  const b = poly[(edgeIdx + 1) % n];
  return Number(Math.hypot(b.x - a.x, b.z - a.z).toFixed(2));
}
