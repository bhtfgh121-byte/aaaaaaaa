import type { BuildingBlockDef, LandAssumptions, PolyPoint2D } from '../types/fs';
import { computeProjectPlanningSummary, resolveBlockFootprintPolys, type SiteDimensionsM } from './planningSync';
import { polygonsMinDistance, polygonToWorld } from './polygonGeometry';

export type SpatialIssueSeverity = 'error' | 'warn' | 'info';

export type SpatialIssueCode =
  | 'OUT_OF_SITE'
  | 'SETBACK_VIOLATION'
  | 'BLOCK_OVERLAP'
  | 'SPACING_TOO_CLOSE'
  | 'FOOTPRINT_EXCEEDS_LAND'
  | 'GFA_EXCEEDS_FAR_LIMIT'
  | 'HEIGHT_EXCEEDS_LIMIT'
  | 'FLOORS_EXCEED_LIMIT'
  | 'QTO_REVIEW_REQUIRED';

export interface SpatialIssue {
  id: string;
  code: SpatialIssueCode;
  severity: SpatialIssueSeverity;
  blockIds: string[];
  title: string;
  detail: string;
  measuredValue?: number;
  limitValue?: number;
  unit?: string;
}

export interface BlockWorldPoly {
  blockId: string;
  blockName: string;
  worldPoly: PolyPoint2D[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BlockPairDistance {
  blockAId: string;
  blockBId: string;
  blockAName: string;
  blockBName: string;
  distanceM: number;
  overlaps: boolean;
  pointA: PolyPoint2D;
  pointB: PolyPoint2D;
}

export interface SpatialValidationReport {
  site: SiteDimensionsM;
  worldPolys: BlockWorldPoly[];
  issues: SpatialIssue[];
  errorCount: number;
  warnCount: number;
  overlappingBlockIds: Set<string>;
  outOfSiteBlockIds: Set<string>;
  setbackBlockIds: Set<string>;
  pairDistances: BlockPairDistance[];
}

/**
 * Pure polygon geometric & planning compliance validator.
 * Uses real transformed polygon vertices (L/U/H/T/O/Z/custom) with fast AABB rejection
 * so 50+ Blocks validate in milliseconds.
 * STRICT RULE: ONLY returns warnings/errors — NEVER auto-modifies user numbers!
 */
export function validateProjectSpatialLayout(
  blocks: BuildingBlockDef[],
  land: LandAssumptions,
  options?: {
    maxFarLimit?: number;
    maxFloorsLimit?: number;
    qtoReviewCount?: number;
  }
): SpatialValidationReport {
  const summary = computeProjectPlanningSummary(blocks, land);
  const { site } = summary;
  const halfSiteW = site.widthM / 2;
  const halfSiteD = site.depthM / 2;
  const innerW = Math.max(2, halfSiteW - site.setbackM);
  const innerD = Math.max(2, halfSiteD - site.setbackM);

  const worldPolys: BlockWorldPoly[] = summary.perBlock.map(({ block, metrics }) => {
    const polys = resolveBlockFootprintPolys(block);
    const localPoly = polys.podiumPoly;
    const wp = polygonToWorld(localPoly, metrics.posXM, metrics.posZM, metrics.rotationDeg);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const pt of wp) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    return { blockId: block.id, blockName: block.name, worldPoly: wp, minX, maxX, minZ, maxZ };
  });

  const issues: SpatialIssue[] = [];
  const overlappingBlockIds = new Set<string>();
  const outOfSiteBlockIds = new Set<string>();
  const setbackBlockIds = new Set<string>();
  const pairDistances: BlockPairDistance[] = [];

  // 1. Site boundary & setback checks using REAL polygon vertices
  worldPolys.forEach((wp) => {
    if (
      Math.abs(wp.minX) > halfSiteW + 0.05 ||
      Math.abs(wp.maxX) > halfSiteW + 0.05 ||
      Math.abs(wp.minZ) > halfSiteD + 0.05 ||
      Math.abs(wp.maxZ) > halfSiteD + 0.05
    ) {
      outOfSiteBlockIds.add(wp.blockId);
      issues.push({
        id: `out-${wp.blockId}`,
        code: 'OUT_OF_SITE',
        severity: 'error',
        blockIds: [wp.blockId],
        title: `${wp.blockName} vượt ranh khu đất`,
        detail: `Ít nhất 1 đỉnh đa giác nằm ngoài biên khu đất ${site.widthM}×${site.depthM}m.`,
      });
    } else if (
      site.setbackM > 0 &&
      (Math.abs(wp.minX) > innerW + 0.05 ||
        Math.abs(wp.maxX) > innerW + 0.05 ||
        Math.abs(wp.minZ) > innerD + 0.05 ||
        Math.abs(wp.maxZ) > innerD + 0.05)
    ) {
      setbackBlockIds.add(wp.blockId);
      issues.push({
        id: `sb-${wp.blockId}`,
        code: 'SETBACK_VIOLATION',
        severity: 'warn',
        blockIds: [wp.blockId],
        title: `${wp.blockName} xâm phạm chỉ giới lùi`,
        detail: `Đa giác vượt khoảng lùi xây dựng ${site.setbackM}m tính từ ranh đất.`,
      });
    }
  });

  // 2. Pairwise polygon overlap & minimum spacing (with fast AABB filter for 50+ blocks)
  const blockMap = new Map(blocks.map((b) => [b.id, b]));
  for (let i = 0; i < worldPolys.length; i++) {
    for (let j = i + 1; j < worldPolys.length; j++) {
      const a = worldPolys[i];
      const b = worldPolys[j];
      const blkA = blockMap.get(a.blockId);
      const blkB = blockMap.get(b.blockId);
      const minReq = Math.max(site.minBlockSpacingM, blkA?.minSpacingM ?? 0, blkB?.minSpacingM ?? 0);

      // Fast skip for distant blocks (only compute exact edge distances when potentially close or <= 15 blocks)
      const gapX = Math.max(0, Math.max(a.minX - b.maxX, b.minX - a.maxX));
      const gapZ = Math.max(0, Math.max(a.minZ - b.maxZ, b.minZ - a.maxZ));
      const lbDist = Math.hypot(gapX, gapZ);
      if (worldPolys.length > 15 && lbDist > minReq + 2) continue;

      const res = polygonsMinDistance(a.worldPoly, b.worldPoly);
      pairDistances.push({
        blockAId: a.blockId,
        blockBId: b.blockId,
        blockAName: a.blockName,
        blockBName: b.blockName,
        distanceM: res.distanceM,
        overlaps: res.overlaps,
        pointA: res.pointA,
        pointB: res.pointB,
      });

      if (res.overlaps) {
        overlappingBlockIds.add(a.blockId);
        overlappingBlockIds.add(b.blockId);
        issues.push({
          id: `ovl-${a.blockId}-${b.blockId}`,
          code: 'BLOCK_OVERLAP',
          severity: 'error',
          blockIds: [a.blockId, b.blockId],
          title: `Chồng lấn: ${a.blockName} ↔ ${b.blockName}`,
          detail: `Hai đa giác mặt bằng cắt nhau (chỉ cảnh báo, không tự dịch chuyển).`,
          measuredValue: 0,
          limitValue: 0,
          unit: 'm',
        });
      } else if (minReq > 0 && res.distanceM < minReq) {
        issues.push({
          id: `spc-${a.blockId}-${b.blockId}`,
          code: 'SPACING_TOO_CLOSE',
          severity: 'warn',
          blockIds: [a.blockId, b.blockId],
          title: `Khoảng cách nhỏ: ${a.blockName} ↔ ${b.blockName}`,
          detail: `Khoảng hở thực tế ${res.distanceM}m < ngưỡng tối thiểu ${minReq}m.`,
          measuredValue: res.distanceM,
          limitValue: minReq,
          unit: 'm',
        });
      }
    }
  }

  // 3. Total footprint vs commercial/buildable land area
  const commercialLimit = land.commercialLandAreaM2 > 0 ? land.commercialLandAreaM2 : land.siteAreaM2;
  if (summary.totalPodiumFootprintM2 > commercialLimit + 1) {
    issues.push({
      id: 'fp-limit',
      code: 'FOOTPRINT_EXCEEDS_LAND',
      severity: 'error',
      blockIds: [],
      title: 'Tổng DT xây dựng vượt đất thương phẩm/xây dựng',
      detail: `∑ Footprint = ${summary.totalPodiumFootprintM2.toLocaleString('vi-VN')} m² > quỹ đất XD ${commercialLimit.toLocaleString('vi-VN')} m².`,
      measuredValue: summary.totalPodiumFootprintM2,
      limitValue: commercialLimit,
      unit: 'm²',
    });
  }

  // 4. Height limit check
  if (land.maxBuildingHeightM > 0 && summary.maxHeightM > land.maxBuildingHeightM + 0.1) {
    const tallBlocks = summary.perBlock.filter((x) => x.metrics.heightM > land.maxBuildingHeightM + 0.1).map((x) => x.block.id);
    issues.push({
      id: 'height-limit',
      code: 'HEIGHT_EXCEEDS_LIMIT',
      severity: 'error',
      blockIds: tallBlocks,
      title: 'Chiều cao Block vượt giới hạn quy hoạch',
      detail: `Cao nhất ${summary.maxHeightM}m > giới hạn tối đa ${land.maxBuildingHeightM}m.`,
      measuredValue: summary.maxHeightM,
      limitValue: land.maxBuildingHeightM,
      unit: 'm',
    });
  }

  // 5. Optional FAR & Floors limit check
  if (options?.maxFarLimit && options.maxFarLimit > 0 && summary.actualFar > options.maxFarLimit + 0.01) {
    issues.push({
      id: 'far-limit',
      code: 'GFA_EXCEEDS_FAR_LIMIT',
      severity: 'warn',
      blockIds: [],
      title: 'Hệ số sử dụng đất (FAR) vượt ngưỡng đối chiếu',
      detail: `FAR thực tế ${summary.actualFar} > ngưỡng ${options.maxFarLimit}.`,
      measuredValue: summary.actualFar,
      limitValue: options.maxFarLimit,
      unit: 'lần',
    });
  }

  if (options?.maxFloorsLimit && options.maxFloorsLimit > 0 && summary.maxFloorsAbove > options.maxFloorsLimit) {
    issues.push({
      id: 'floors-limit',
      code: 'FLOORS_EXCEED_LIMIT',
      severity: 'warn',
      blockIds: [],
      title: 'Số tầng nổi vượt giới hạn đối chiếu',
      detail: `Cao nhất ${summary.maxFloorsAbove} tầng > ngưỡng ${options.maxFloorsLimit} tầng.`,
      measuredValue: summary.maxFloorsAbove,
      limitValue: options.maxFloorsLimit,
      unit: 'tầng',
    });
  }

  if (options?.qtoReviewCount && options.qtoReviewCount > 0) {
    issues.push({
      id: 'qto-review',
      code: 'QTO_REVIEW_REQUIRED',
      severity: 'info',
      blockIds: [],
      title: `${options.qtoReviewCount} dòng QTO cần rà soát lại khối lượng`,
      detail: `Thay đổi hình khối đã cập nhật m² nhưng giữ nguyên đơn giá đã xác nhận — kiểm tra tại 03. Cost Estimation.`,
      measuredValue: options.qtoReviewCount,
      unit: 'dòng',
    });
  }

  return {
    site,
    worldPolys,
    issues,
    errorCount: issues.filter((i) => i.severity === 'error').length,
    warnCount: issues.filter((i) => i.severity === 'warn').length,
    overlappingBlockIds,
    outOfSiteBlockIds,
    setbackBlockIds,
    pairDistances,
  };
}
