import type {
  BuildingArchetypeId,
  BuildingBlockDef,
  LandAssumptions,
  PolyPoint2D,
  ProjectModel,
  QtoLineItem,
} from '../types/fs';
import {
  makeRectPolygon,
  polygonAreaM2,
  polygonBounds,
  scalePolygonFactor,
  scalePolygonToDims,
} from './polygonGeometry';

export interface SiteDimensionsM {
  widthM: number;
  depthM: number;
  areaM2: number;
  setbackM: number;
  minBlockSpacingM: number;
}

export interface ResolvedBlockPolygons {
  /** Outer polygon of podium (or main block body when podiumFloors === 0) */
  podiumPoly: PolyPoint2D[];
  podiumHoles?: PolyPoint2D[][];
  /** Outer polygon of tower (when podiumFloors > 0 and tower differs from podium) */
  towerPoly: PolyPoint2D[];
  towerHoles?: PolyPoint2D[][];
  /** Offset of tower relative to block center (m) */
  towerOffsetXM: number;
  towerOffsetZM: number;
  /** Optional second tower polygon for twin/offset tower templates */
  twinTowerPoly?: PolyPoint2D[];
  twinTowerFloors?: number;
}

export interface BlockComputedMetrics {
  podiumFloors: number;
  towerFloors: number;
  podiumFloorH: number;
  stdFloorH: number;
  /** Bounding-box length (X) & width (Z) of main tower/body (m) */
  lengthM: number;
  widthM: number;
  /** Bounding-box length (X) & width (Z) of podium (m) */
  podiumLengthM: number;
  podiumWidthM: number;
  /** Tọa độ tâm Block (m) so với tâm khu đất (0,0,0) */
  posXM: number;
  posZM: number;
  rotationDeg: number;
  /** Exact Shoelace area (minus holes) of podium / base layer (m²) */
  podiumFootprintM2: number;
  /** Exact Shoelace area (minus holes, incl. twin tower if any) of tower layer (m²) */
  towerFootprintM2: number;
  /** Diện tích chiếm đất thực tế của Block (m²) */
  effectiveFootprintM2: number;
  heightM: number;
  podiumGfaM2: number;
  towerGfaM2: number;
  totalGfaM2: number;
  /** Trọng số footprint để quy đổi ra widthScale/depthScale khi vẽ Overview3DScene cũ */
  derivedScale: number;
  /** True when the block carries custom editable polygon vertices */
  hasCustomPolygon: boolean;
}

export interface ProjectPlanningSummary {
  site: SiteDimensionsM;
  totalPodiumFootprintM2: number;
  totalTowerFootprintM2: number;
  /** MĐXD khối đế thực tế tính từ ∑ Block / Tổng DT khu đất (%) */
  actualPodiumDensityPct: number;
  /** MĐXD khối tháp thực tế tính từ ∑ Block / Tổng DT khu đất (%) */
  actualTowerDensityPct: number;
  /** MĐXD trên đất xây dựng / thương phẩm (%) */
  netPodiumDensityPct: number;
  totalGfaM2: number;
  /** Hệ số sử dụng đất thực tế tính từ ∑ Block / Tổng DT khu đất */
  actualFar: number;
  maxHeightM: number;
  maxFloorsAbove: number;
  maxPodiumFloors: number;
  perBlock: Array<{ block: BuildingBlockDef; metrics: BlockComputedMetrics }>;
}

/** Tính kích thước hình chữ nhật khu đất (m) từ siteWidthM/siteDepthM hoặc siteAreaM2 (tỷ lệ mặc định 4:3) */
export function getSiteDimensionsM(land: LandAssumptions): SiteDimensionsM {
  const rawArea = Math.max(100, land.siteAreaM2 || 10000);
  if (
    typeof land.siteWidthM === 'number' &&
    land.siteWidthM >= 10 &&
    typeof land.siteDepthM === 'number' &&
    land.siteDepthM >= 10
  ) {
    return {
      widthM: Number(land.siteWidthM.toFixed(1)),
      depthM: Number(land.siteDepthM.toFixed(1)),
      areaM2: Math.round(land.siteWidthM * land.siteDepthM),
      setbackM: Math.max(0, land.setbackM ?? 6),
      minBlockSpacingM: Math.max(0, land.minBlockSpacingM ?? 8),
    };
  }
  const widthM = Math.max(12, Math.round(Math.sqrt(rawArea * (4 / 3))));
  const depthM = Math.max(12, Math.round(rawArea / widthM));
  return {
    widthM,
    depthM,
    areaM2: rawArea,
    setbackM: Math.max(0, land.setbackM ?? 6),
    minBlockSpacingM: Math.max(0, land.minBlockSpacingM ?? 8),
  };
}

/** Suy diễn archetype mặc định tương ứng với hình khối cũ (chỉ dùng khi migrate) */
export function inferArchetypeFromBlock(b: BuildingBlockDef): BuildingArchetypeId {
  if (b.buildingArchetype) return b.buildingArchetype;
  if (b.shapeType === 'industrial_hall') return 'industrial';
  if (b.shapeType === 'villa_cluster') return 'villa';
  if (b.shapeType === 'twin_tower') return b.podiumFloors > 0 ? 'mixed_use' : 'apt_highrise';
  if (b.shapeType === 'hex_tower' || b.shapeType === 'cylinder' || b.shapeType === 'setback') return 'office';
  if (b.floorsAbove >= 16) return 'apt_highrise';
  if (b.floorsAbove >= 6) return 'apt_midrise';
  if (b.floorsAbove <= 2) return 'amenity';
  return 'townhouse';
}

function defaultShapePolygon(shapeType: BuildingBlockDef['shapeType'], l: number, w: number): {
  outer: PolyPoint2D[];
  holes?: PolyPoint2D[][];
} {
  const hx = l / 2;
  const hz = w / 2;
  const p = (x: number, z: number): PolyPoint2D => ({ x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) });

  if (shapeType === 'l_shape') {
    return { outer: [p(-hx, -hz), p(hx, -hz), p(hx, -hz + w * 0.42), p(-hx + l * 0.44, -hz + w * 0.42), p(-hx + l * 0.44, hz), p(-hx, hz)] };
  }
  if (shapeType === 'u_shape') {
    return {
      outer: [
        p(-hx, -hz), p(hx, -hz), p(hx, hz), p(hx - l * 0.28, hz),
        p(hx - l * 0.28, -hz + w * 0.4), p(-hx + l * 0.28, -hz + w * 0.4),
        p(-hx + l * 0.28, hz), p(-hx, hz),
      ],
    };
  }
  if (shapeType === 'h_shape') {
    return {
      outer: [
        p(-hx, -hz), p(-hx + l * 0.28, -hz), p(-hx + l * 0.28, -w * 0.16), p(hx - l * 0.28, -w * 0.16),
        p(hx - l * 0.28, -hz), p(hx, -hz), p(hx, hz), p(hx - l * 0.28, hz),
        p(hx - l * 0.28, w * 0.16), p(-hx + l * 0.28, w * 0.16), p(-hx + l * 0.28, hz), p(-hx, hz),
      ],
    };
  }
  if (shapeType === 't_shape') {
    return {
      outer: [
        p(-hx, -hz), p(hx, -hz), p(hx, -hz + w * 0.4), p(l * 0.22, -hz + w * 0.4),
        p(l * 0.22, hz), p(-l * 0.22, hz), p(-l * 0.22, -hz + w * 0.4), p(-hx, -hz + w * 0.4),
      ],
    };
  }
  if (shapeType === 'o_courtyard') {
    return {
      outer: makeRectPolygon(l, w),
      holes: [makeRectPolygon(Math.max(2, l * 0.48), Math.max(2, w * 0.46))],
    };
  }
  if (shapeType === 'hex_tower') {
    return {
      outer: Array.from({ length: 6 }, (_, i) => {
        const a = (i * Math.PI) / 3;
        return p(Math.cos(a) * hx, Math.sin(a) * hz);
      }),
    };
  }
  if (shapeType === 'cylinder') {
    return {
      outer: Array.from({ length: 16 }, (_, i) => {
        const a = (i * Math.PI * 2) / 16;
        return p(Math.cos(a) * hx, Math.sin(a) * hz);
      }),
    };
  }
  return { outer: makeRectPolygon(l, w) };
}

/**
 * Resolve exact editable polygon layers for a Block.
 * Single source of truth for 2D Top View, 3D Massing Extrusion, Shoelace Area, and Spatial Validation!
 */
export function resolveBlockFootprintPolys(b: BuildingBlockDef): ResolvedBlockPolygons {
  const towL = Math.max(3, b.lengthM ?? 20);
  const towW = Math.max(3, b.widthM ?? 14);
  const podL = Math.max(3, b.podiumFloors > 0 ? b.podiumLengthM ?? towL : towL);
  const podW = Math.max(3, b.podiumFloors > 0 ? b.podiumWidthM ?? towW : towW);

  let podiumPoly: PolyPoint2D[];
  let podiumHoles: PolyPoint2D[][] | undefined = b.footprintHoles;

  if (b.footprintPoly && b.footprintPoly.length >= 3) {
    podiumPoly = b.footprintPoly;
  } else if (b.customPoints && b.customPoints.length >= 3) {
    podiumPoly = b.customPoints;
  } else if (b.podiumFloors > 0) {
    // Legacy podium defaults to rectangle unless user picked a custom podium shape
    podiumPoly = makeRectPolygon(podL, podW);
  } else {
    const gen = defaultShapePolygon(b.shapeType, towL, towW);
    podiumPoly = gen.outer;
    podiumHoles = gen.holes;
  }

  let towerPoly: PolyPoint2D[];
  let towerHoles: PolyPoint2D[][] | undefined = b.towerHoles;
  if (b.towerPoly && b.towerPoly.length >= 3) {
    towerPoly = b.towerPoly;
  } else if (b.podiumFloors > 0) {
    const gen = defaultShapePolygon(b.shapeType === 'podium_tower' ? 'rect' : b.shapeType, towL, towW);
    towerPoly = gen.outer;
    towerHoles = gen.holes;
  } else {
    towerPoly = podiumPoly;
    towerHoles = podiumHoles;
  }

  return {
    podiumPoly,
    podiumHoles,
    towerPoly,
    towerHoles,
    towerOffsetXM: b.towerOffsetXM ?? 0,
    towerOffsetZM: b.towerOffsetZM ?? 0,
    twinTowerPoly: b.twinTowerPoly && b.twinTowerPoly.length >= 3 ? b.twinTowerPoly : undefined,
    twinTowerFloors: b.twinTowerFloors,
  };
}

function getBlockWeights(blocks: BuildingBlockDef[]): { totalW: number; map: Map<string, number> } {
  const map = new Map<string, number>();
  let totalW = 0;
  for (const b of blocks) {
    const w = Math.max(0.2, (b.widthScale || 0.8) * (b.depthScale || 0.8));
    map.set(b.id, w);
    totalW += w;
  }
  return { totalW: Math.max(0.2, totalW), map };
}

export function syncLegacyNormalizedFromMeters(
  b: BuildingBlockDef,
  site: SiteDimensionsM
): Pick<BuildingBlockDef, 'offsetX' | 'offsetZ' | 'widthScale' | 'depthScale'> {
  const halfW = Math.max(5, site.widthM / 2);
  const halfD = Math.max(5, site.depthM / 2);
  const posX = b.posXM ?? 0;
  const posZ = b.posZM ?? 0;
  const len = b.podiumFloors > 0 ? b.podiumLengthM ?? b.lengthM ?? 20 : b.lengthM ?? 20;
  const wid = b.podiumFloors > 0 ? b.podiumWidthM ?? b.widthM ?? 14 : b.widthM ?? 14;
  return {
    offsetX: Number(Math.max(-10, Math.min(10, (posX / halfW) * 8)).toFixed(2)),
    offsetZ: Number(Math.max(-8, Math.min(8, (posZ / halfD) * 6)).toFixed(2)),
    widthScale: Number(Math.max(0.35, Math.min(2.2, len / Math.max(12, site.widthM * 0.22))).toFixed(2)),
    depthScale: Number(Math.max(0.35, Math.min(2.2, wid / Math.max(10, site.depthM * 0.22))).toFixed(2)),
  };
}

function dimsFromArea(areaM2: number, aspectHint: number): { lengthM: number; widthM: number } {
  const safeArea = Math.max(25, areaM2);
  const ratio = Math.max(0.45, Math.min(2.4, aspectHint || 1.3));
  const lengthM = Math.max(4, Number(Math.sqrt(safeArea * ratio).toFixed(1)));
  const widthM = Math.max(4, Number((safeArea / lengthM).toFixed(1)));
  return { lengthM, widthM };
}

/**
 * Chuẩn hóa Single Source of Truth cho mọi Block:
 * Giữ nguyên mọi `footprintPoly` / `towerPoly` đã vẽ hoặc chọn từ thư viện,
 * chỉ suy ra kích thước mặc định cho Block legacy chưa có trường mét thực.
 */
export function ensureBlockArchitecturalParams(
  blocks: BuildingBlockDef[],
  land: LandAssumptions
): BuildingBlockDef[] {
  const site = getSiteDimensionsM(land);
  const commArea = Math.max(100, land.commercialLandAreaM2 || land.siteAreaM2 || 10000);
  const targetTotalPod = Math.round((commArea * Math.max(5, land.buildingDensityPct || 40)) / 100);
  const targetTotalTow = Math.round((commArea * Math.max(5, land.towerDensityPct || 30)) / 100);
  const { totalW, map } = getBlockWeights(blocks);

  return blocks.map((b, idx) => {
    const ratio = (map.get(b.id) ?? 1) / totalW;
    const rawPodArea = b.podiumAreaM2 ?? Math.max(80, Math.round(targetTotalPod * ratio));
    const rawTowArea = b.towerAreaM2 ?? Math.max(60, Math.round(targetTotalTow * ratio));
    const aspectHint =
      b.widthScale && b.depthScale ? Math.max(0.6, Math.min(2.1, (b.widthScale / b.depthScale) * 1.25)) : 1.35;

    // If user has explicit polygon(s), compute bounding dims directly from polygon!
    const hasPodPoly = Boolean(b.footprintPoly && b.footprintPoly.length >= 3);
    const hasTowPoly = Boolean(b.towerPoly && b.towerPoly.length >= 3);
    const hasPod = (b.podiumFloors ?? 0) > 0;

    const towDims = hasTowPoly
      ? (() => {
          const bb = polygonBounds(b.towerPoly!);
          return { lengthM: Math.max(3, bb.lengthM), widthM: Math.max(3, bb.widthM) };
        })()
      : !hasPod && hasPodPoly
      ? (() => {
          const bb = polygonBounds(b.footprintPoly!);
          return { lengthM: Math.max(3, bb.lengthM), widthM: Math.max(3, bb.widthM) };
        })()
      : typeof b.lengthM === 'number' && b.lengthM >= 3 && typeof b.widthM === 'number' && b.widthM >= 3
      ? { lengthM: Number(b.lengthM.toFixed(1)), widthM: Number(b.widthM.toFixed(1)) }
      : dimsFromArea(rawTowArea, aspectHint);

    const podDims = hasPodPoly
      ? (() => {
          const bb = polygonBounds(b.footprintPoly!);
          return { lengthM: Math.max(3, bb.lengthM), widthM: Math.max(3, bb.widthM) };
        })()
      : typeof b.podiumLengthM === 'number' && b.podiumLengthM >= 3 && typeof b.podiumWidthM === 'number' && b.podiumWidthM >= 3
      ? { lengthM: Number(b.podiumLengthM.toFixed(1)), widthM: Number(b.podiumWidthM.toFixed(1)) }
      : hasPod
      ? dimsFromArea(Math.max(rawPodArea, towDims.lengthM * towDims.widthM), aspectHint)
      : { lengthM: towDims.lengthM, widthM: towDims.widthM };

    let posXM: number;
    let posZM: number;
    if (typeof b.posXM === 'number' && Number.isFinite(b.posXM)) {
      posXM = Number(b.posXM.toFixed(1));
    } else {
      const legacyScaleX = (site.widthM * 0.42) / 8;
      posXM = Number(((b.offsetX || (idx - (blocks.length - 1) / 2) * 3.5) * legacyScaleX).toFixed(1));
    }
    if (typeof b.posZM === 'number' && Number.isFinite(b.posZM)) {
      posZM = Number(b.posZM.toFixed(1));
    } else {
      const legacyScaleZ = (site.depthM * 0.4) / 6;
      posZM = Number(((b.offsetZ || 0) * legacyScaleZ).toFixed(1));
    }

    const normalized: BuildingBlockDef = {
      ...b,
      buildingArchetype: inferArchetypeFromBlock(b),
      lengthM: towDims.lengthM,
      widthM: towDims.widthM,
      podiumLengthM: podDims.lengthM,
      podiumWidthM: podDims.widthM,
      posXM,
      posZM,
      podiumFloorHeightM: b.podiumFloorHeightM ?? (land.podiumFloorHeightM || 4.5),
      floorHeightM: b.floorHeightM ?? (land.floorHeightM || 3.3),
    };

    const polys = resolveBlockFootprintPolys(normalized);
    const podArea = Math.round(polygonAreaM2(polys.podiumPoly, polys.podiumHoles));
    const twinArea = polys.twinTowerPoly ? Math.round(polygonAreaM2(polys.twinTowerPoly)) : 0;
    const towArea = Math.round(polygonAreaM2(polys.towerPoly, polys.towerHoles)) + twinArea;

    return {
      ...normalized,
      podiumAreaM2: hasPod ? podArea : towArea,
      towerAreaM2: towArea,
    };
  });
}

/** Tính chỉ tiêu kiến trúc chính xác cho từng Block từ polygon Shoelace thực (Single Source of Truth) */
export function computeBlockMetrics(
  blk: BuildingBlockDef,
  land: LandAssumptions,
  allBlocks?: BuildingBlockDef[]
): BlockComputedMetrics {
  const list = allBlocks && allBlocks.length > 0 ? allBlocks : [blk];
  const site = getSiteDimensionsM(land);
  const normalized = ensureBlockArchitecturalParams([blk], land)[0];
  const polys = resolveBlockFootprintPolys(normalized);

  const podiumFloors = Math.max(0, Math.round(normalized.podiumFloors ?? 0));
  const floorsAbove = Math.max(1, Math.round(normalized.floorsAbove ?? 1));
  const towerFloors = Math.max(0, floorsAbove - podiumFloors);

  const podiumFloorH = Math.max(2.6, normalized.podiumFloorHeightM ?? land.podiumFloorHeightM ?? 4.5);
  const stdFloorH = Math.max(2.4, normalized.floorHeightM ?? land.floorHeightM ?? 3.3);

  const podBounds = polygonBounds(polys.podiumPoly);
  const towBounds = polygonBounds(polys.towerPoly);

  const hasCustomPolygon = Boolean(
    (blk.footprintPoly && blk.footprintPoly.length >= 3) ||
      (blk.towerPoly && blk.towerPoly.length >= 3) ||
      (blk.customPoints && blk.customPoints.length >= 3)
  );

  // Exact Shoelace area (subtracts holes for courtyard O shapes!)
  const basePodiumArea = Math.round(polygonAreaM2(polys.podiumPoly, polys.podiumHoles));
  const primaryTowerArea = Math.round(polygonAreaM2(polys.towerPoly, polys.towerHoles));
  const twinTowerArea = polys.twinTowerPoly ? Math.round(polygonAreaM2(polys.twinTowerPoly)) : 0;

  const towerFootprintM2 = primaryTowerArea + twinTowerArea;
  const podiumFootprintM2 = podiumFloors > 0 ? basePodiumArea : basePodiumArea;
  const effectiveFootprintM2 = podiumFloors > 0 ? Math.max(basePodiumArea, towerFootprintM2) : basePodiumArea;

  const podiumGfaM2 = Math.round(podiumFloors * basePodiumArea);

  // Tower GFA handles stepped tiers & independent twin tower heights accurately
  let towerGfaM2: number;
  if (normalized.tierSteps && normalized.tierSteps.length > 0 && towerFloors > 0) {
    let remaining = towerFloors;
    let sum = 0;
    for (const step of normalized.tierSteps) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, Math.max(0, Math.round(step.floors)));
      const scaledPoly = scalePolygonFactor(polys.towerPoly, step.scale);
      sum += take * polygonAreaM2(scaledPoly, polys.towerHoles);
      remaining -= take;
    }
    if (remaining > 0) {
      const lastScale = normalized.tierSteps[normalized.tierSteps.length - 1].scale;
      sum += remaining * polygonAreaM2(scalePolygonFactor(polys.towerPoly, lastScale), polys.towerHoles);
    }
    towerGfaM2 = Math.round(sum);
  } else if (polys.twinTowerPoly && towerFloors > 0) {
    const t2Floors = Math.max(1, Math.round((normalized.twinTowerFloors ?? floorsAbove) - podiumFloors));
    towerGfaM2 = Math.round(towerFloors * primaryTowerArea + t2Floors * twinTowerArea);
  } else if (podiumFloors === 0) {
    // Pure single-layer block: all above-ground floors share footprintPoly
    towerGfaM2 = Math.round(towerFloors * basePodiumArea);
  } else {
    towerGfaM2 = Math.round(towerFloors * primaryTowerArea);
  }

  const totalGfaM2 = podiumGfaM2 + towerGfaM2;
  const maxTowerFloors = polys.twinTowerPoly
    ? Math.max(towerFloors, Math.max(0, Math.round((normalized.twinTowerFloors ?? floorsAbove) - podiumFloors)))
    : towerFloors;
  const heightM = Number((podiumFloors * podiumFloorH + maxTowerFloors * stdFloorH).toFixed(1));

  const avgFootprint = Math.max(
    100,
    (Math.max(100, site.areaM2) * Math.max(5, land.buildingDensityPct || 35)) / (100 * Math.max(1, list.length))
  );
  const derivedScale = Math.max(0.45, Math.min(1.65, Math.sqrt(Math.max(50, effectiveFootprintM2) / avgFootprint)));

  return {
    podiumFloors,
    towerFloors,
    podiumFloorH,
    stdFloorH,
    lengthM: Math.max(3, towBounds.lengthM),
    widthM: Math.max(3, towBounds.widthM),
    podiumLengthM: Math.max(3, podBounds.lengthM),
    podiumWidthM: Math.max(3, podBounds.widthM),
    posXM: normalized.posXM ?? 0,
    posZM: normalized.posZM ?? 0,
    rotationDeg: normalized.rotationDeg ?? 0,
    podiumFootprintM2,
    towerFootprintM2: podiumFloors === 0 ? basePodiumArea : towerFootprintM2,
    effectiveFootprintM2,
    heightM,
    podiumGfaM2,
    towerGfaM2,
    totalGfaM2,
    derivedScale,
    hasCustomPolygon,
  };
}

/** Tổng hợp chỉ tiêu quy hoạch toàn dự án từ ∑ tất cả Block (Single Source of Truth) */
export function computeProjectPlanningSummary(
  blocks: BuildingBlockDef[],
  land: LandAssumptions
): ProjectPlanningSummary {
  const site = getSiteDimensionsM(land);
  const siteArea = Math.max(1, land.siteAreaM2 || site.areaM2 || 1);
  const commArea = Math.max(1, land.commercialLandAreaM2 || siteArea);

  const perBlock = blocks.map((block) => ({
    block,
    metrics: computeBlockMetrics(block, land, blocks),
  }));

  const totalPodiumFootprintM2 = perBlock.reduce((s, x) => s + x.metrics.effectiveFootprintM2, 0);
  const totalTowerFootprintM2 = perBlock.reduce((s, x) => s + x.metrics.towerFootprintM2, 0);
  const totalGfaM2 = perBlock.reduce((s, x) => s + x.metrics.totalGfaM2, 0);

  const maxHeightM = perBlock.reduce((m, x) => Math.max(m, x.metrics.heightM), 0);
  const maxFloorsAbove = perBlock.reduce((m, x) => Math.max(m, x.block.floorsAbove || 1), 1);
  const maxPodiumFloors = perBlock.reduce((m, x) => Math.max(m, x.block.podiumFloors || 0), 0);

  return {
    site,
    totalPodiumFootprintM2: Math.round(totalPodiumFootprintM2),
    totalTowerFootprintM2: Math.round(totalTowerFootprintM2),
    actualPodiumDensityPct: Number(((totalPodiumFootprintM2 / siteArea) * 100).toFixed(1)),
    actualTowerDensityPct: Number(((totalTowerFootprintM2 / siteArea) * 100).toFixed(1)),
    netPodiumDensityPct: Number(((totalPodiumFootprintM2 / commArea) * 100).toFixed(1)),
    totalGfaM2: Math.round(totalGfaM2),
    actualFar: Number((totalGfaM2 / siteArea).toFixed(2)),
    maxHeightM: Number(maxHeightM.toFixed(1)),
    maxFloorsAbove,
    maxPodiumFloors,
    perBlock,
  };
}

export function buildSyncedLandPatchFromBlocks(
  blocks: BuildingBlockDef[],
  land: LandAssumptions
): Partial<LandAssumptions> {
  if (!blocks.length) return {};
  const summary = computeProjectPlanningSummary(blocks, land);
  return {
    buildingDensityPct: summary.actualPodiumDensityPct,
    podiumCoveragePct: summary.actualPodiumDensityPct,
    towerDensityPct: summary.actualTowerDensityPct,
    towerCoveragePct: summary.actualTowerDensityPct,
    far: Math.max(0.1, summary.actualFar),
    floorsAbove: summary.maxFloorsAbove,
    podiumFloors: summary.maxPodiumFloors,
  };
}

/**
 * Sync linked QTO line item quantities when Block polygon/floors change.
 * STRICT RULE: NEVER overwrites confirmed `unitPriceMillion`! Only updates `qty` / `formulaText`
 * and raises `qtyChangedWarning: true`.
 */
export function syncQtoItemsOnGeometryChange(
  qtoItems: QtoLineItem[] | undefined,
  blocks: BuildingBlockDef[],
  land: LandAssumptions
): QtoLineItem[] | undefined {
  if (!qtoItems || qtoItems.length === 0) return qtoItems;
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  const nowIso = new Date().toISOString();

  return qtoItems.map((item) => {
    if (item.basisSource === 'manual_input') return item;
    let nextQty: number | null = item.qty;
    let nextFormula = item.formulaText;

    if (item.basisSource === 'site_area') {
      nextQty = Math.round(land.siteAreaM2 || 0);
      nextFormula = 'DT khu đất từ bảng quy hoạch (m²)';
    } else if (item.basisSource === 'basement_area') {
      nextQty = Math.round(land.basementAreaM2 || 0);
      nextFormula = 'Tổng DT sàn tầng hầm (m²)';
    } else if (item.targetType === 'block' && item.targetId) {
      const blk = blockMap.get(item.targetId);
      if (!blk) return item;
      const bm = computeBlockMetrics(blk, land, blocks);
      if (item.basisSource === 'block_podium_gfa') {
        nextQty = bm.podiumGfaM2;
        nextFormula = `${bm.podiumFloors}T × ${bm.podiumFootprintM2.toLocaleString('vi-VN')} m² (polygon)`;
      } else if (item.basisSource === 'block_tower_gfa') {
        nextQty = bm.towerGfaM2;
        nextFormula = `${bm.towerFloors}T × ${bm.towerFootprintM2.toLocaleString('vi-VN')} m² (polygon)`;
      } else if (item.basisSource === 'block_total_gfa') {
        nextQty = bm.totalGfaM2;
        nextFormula = `Tổng GFA ${blk.name} (${bm.podiumGfaM2.toLocaleString('vi-VN')} + ${bm.towerGfaM2.toLocaleString('vi-VN')} m²)`;
      } else if (item.basisSource === 'block_footprint') {
        nextQty = bm.effectiveFootprintM2;
        nextFormula = `DT xây dựng footprint ${blk.name}`;
      }
    }

    const oldQty = item.qty;
    const qtyChanged =
      typeof oldQty === 'number' && typeof nextQty === 'number' && Math.abs(oldQty - nextQty) >= 1;
    const hasConfirmedPrice = typeof item.unitPriceMillion === 'number' && Number.isFinite(item.unitPriceMillion);

    if (!qtyChanged && nextFormula === item.formulaText) return item;

    return {
      ...item,
      qty: nextQty,
      formulaText: nextFormula,
      lastConfirmedQty:
        item.lastConfirmedQty !== undefined ? item.lastConfirmedQty : hasConfirmedPrice ? oldQty : null,
      qtyChangedWarning: qtyChanged && hasConfirmedPrice ? true : item.qtyChangedWarning,
      qtyChangedAt: qtyChanged ? nowIso : item.qtyChangedAt,
      updatedAt: nowIso,
    };
  });
}

/** Áp dụng thay đổi Block và trả về patch đồng bộ blocks (mét thực + legacy), land và cảnh báo QTO */
export function patchModelWithSyncedBlocks(
  model: ProjectModel,
  nextBlocks: BuildingBlockDef[],
  nextPhases = model.constructionPhases
): Partial<ProjectModel> {
  const site = getSiteDimensionsM(model.land);
  const syncedBlocks = nextBlocks.map((raw) => {
    const normalized = ensureBlockArchitecturalParams([raw], model.land)[0];
    const metrics = computeBlockMetrics(normalized, model.land, nextBlocks);
    const legacy = syncLegacyNormalizedFromMeters(normalized, site);
    return {
      ...normalized,
      lengthM: metrics.lengthM,
      widthM: metrics.widthM,
      podiumLengthM: metrics.podiumLengthM,
      podiumWidthM: metrics.podiumWidthM,
      towerAreaM2: metrics.towerFootprintM2,
      podiumAreaM2: metrics.podiumFootprintM2,
      ...legacy,
    };
  });

  const landPatch = buildSyncedLandPatchFromBlocks(syncedBlocks, model.land);
  const nextLand = { ...model.land, ...landPatch };
  const qtoItems = syncQtoItemsOnGeometryChange(model.qtoItems, syncedBlocks, nextLand);

  return {
    constructionPhases: nextPhases,
    blocks: syncedBlocks,
    land: nextLand,
    qtoItems,
  };
}

/** Co giãn tỷ lệ polygon/kích thước các Block khi chỉnh MĐXD tổng ở Mục B */
export function scaleBlocksToTargetDensity(
  blocks: BuildingBlockDef[],
  land: LandAssumptions,
  targetPct: number,
  kind: 'podium' | 'tower'
): BuildingBlockDef[] {
  const normalized = ensureBlockArchitecturalParams(blocks, land);
  const site = getSiteDimensionsM(land);
  const siteArea = Math.max(100, land.siteAreaM2 || site.areaM2 || 10000);
  const targetTotalM2 = Math.max(100, (siteArea * Math.max(5, targetPct)) / 100);
  const curTotal = normalized.reduce((s, b) => {
    const m = computeBlockMetrics(b, land, normalized);
    return s + (kind === 'podium' ? m.podiumFootprintM2 : m.towerFootprintM2);
  }, 0);
  const linearFactor = Math.sqrt(curTotal > 0 ? targetTotalM2 / curTotal : 1);

  return normalized.map((b) => {
    const polys = resolveBlockFootprintPolys(b);
    if (kind === 'podium') {
      const nextPoly = scalePolygonFactor(polys.podiumPoly, linearFactor);
      const nextHoles = polys.podiumHoles?.map((h) => scalePolygonFactor(h, linearFactor));
      const bb = polygonBounds(nextPoly);
      return {
        ...b,
        footprintPoly: nextPoly,
        footprintHoles: nextHoles,
        podiumLengthM: bb.lengthM,
        podiumWidthM: bb.widthM,
        podiumAreaM2: Math.round(polygonAreaM2(nextPoly, nextHoles)),
        ...syncLegacyNormalizedFromMeters({ ...b, podiumLengthM: bb.lengthM, podiumWidthM: bb.widthM }, site),
      };
    }
    const nextPoly = scalePolygonFactor(polys.towerPoly, linearFactor);
    const nextHoles = polys.towerHoles?.map((h) => scalePolygonFactor(h, linearFactor));
    const bb = polygonBounds(nextPoly);
    return {
      ...b,
      towerPoly: nextPoly,
      towerHoles: nextHoles,
      lengthM: bb.lengthM,
      widthM: bb.widthM,
      towerAreaM2: Math.round(polygonAreaM2(nextPoly, nextHoles)),
      ...syncLegacyNormalizedFromMeters({ ...b, lengthM: bb.lengthM, widthM: bb.widthM }, site),
    };
  });
}

/**
 * When user edits footprint area (m²) directly in the Planning table,
 * scale existing polygon proportionally (preserving L/U/H/O shape!).
 */
export function applyFootprintAreaToBlockMeters(
  block: BuildingBlockDef,
  areaM2: number,
  kind: 'podium' | 'tower'
): Partial<BuildingBlockDef> {
  const safeArea = Math.max(16, areaM2);
  const polys = resolveBlockFootprintPolys(block);
  if (kind === 'podium') {
    const curArea = Math.max(1, polygonAreaM2(polys.podiumPoly, polys.podiumHoles));
    const factor = Math.sqrt(safeArea / curArea);
    const nextPoly = scalePolygonFactor(polys.podiumPoly, factor);
    const nextHoles = polys.podiumHoles?.map((h) => scalePolygonFactor(h, factor));
    const bb = polygonBounds(nextPoly);
    return {
      footprintPoly: nextPoly,
      footprintHoles: nextHoles,
      podiumLengthM: bb.lengthM,
      podiumWidthM: bb.widthM,
      podiumAreaM2: Math.round(polygonAreaM2(nextPoly, nextHoles)),
    };
  }
  const curArea = Math.max(1, polygonAreaM2(polys.towerPoly, polys.towerHoles));
  const factor = Math.sqrt(safeArea / curArea);
  const nextPoly = scalePolygonFactor(polys.towerPoly, factor);
  const nextHoles = polys.towerHoles?.map((h) => scalePolygonFactor(h, factor));
  const bb = polygonBounds(nextPoly);
  return {
    towerPoly: nextPoly,
    towerHoles: nextHoles,
    lengthM: bb.lengthM,
    widthM: bb.widthM,
    towerAreaM2: Math.round(polygonAreaM2(nextPoly, nextHoles)),
  };
}

/** Scale polygon to explicit bounding box Length X × Width Z (preserves L/U/H/O shape!) */
export function resizeBlockPolygonToDims(
  block: BuildingBlockDef,
  layer: 'podium' | 'tower',
  targetLengthM: number,
  targetWidthM: number
): Partial<BuildingBlockDef> {
  const polys = resolveBlockFootprintPolys(block);
  if (layer === 'podium') {
    const nextPoly = scalePolygonToDims(polys.podiumPoly, targetLengthM, targetWidthM);
    const nextHoles = polys.podiumHoles?.map((h) => {
      const bb = polygonBounds(polys.podiumPoly);
      const sx = bb.lengthM > 0.1 ? targetLengthM / bb.lengthM : 1;
      const sz = bb.widthM > 0.1 ? targetWidthM / bb.widthM : 1;
      return h.map((p) => ({ x: Number((p.x * sx).toFixed(2)), z: Number((p.z * sz).toFixed(2)) }));
    });
    const bb = polygonBounds(nextPoly);
    return {
      footprintPoly: nextPoly,
      footprintHoles: nextHoles,
      podiumLengthM: bb.lengthM,
      podiumWidthM: bb.widthM,
      podiumAreaM2: Math.round(polygonAreaM2(nextPoly, nextHoles)),
    };
  }
  const nextPoly = scalePolygonToDims(polys.towerPoly, targetLengthM, targetWidthM);
  const bb = polygonBounds(nextPoly);
  return {
    towerPoly: nextPoly,
    lengthM: bb.lengthM,
    widthM: bb.widthM,
    towerAreaM2: Math.round(polygonAreaM2(nextPoly, polys.towerHoles)),
  };
}
