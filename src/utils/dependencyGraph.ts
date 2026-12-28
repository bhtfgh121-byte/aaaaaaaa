import { calcMaxDensityQcvn01 } from '../data/vnLegalNorms';
import type { BuildingBlockDef, FsResult, ProjectModel } from '../types/fs';
import { computeProjectPlanningSummary } from './planningSync';

export type EntityKind =
  | 'site'
  | 'qcvn'
  | 'block'
  | 'basement'
  | 'metric_density'
  | 'metric_gfa'
  | 'metric_far'
  | 'metric_height_parking'
  | 'product';

export type EntityId = string; // e.g. 'site', 'qcvn', 'block:<id>', 'basement', 'metric:density', 'product:<id>'

export function makeBlockEntityId(blockId: string): EntityId {
  return `block:${blockId}`;
}

export function makeProductEntityId(productId: string): EntityId {
  return `product:${productId}`;
}

export function parseEntityId(id: EntityId | null): { kind: EntityKind; rawId?: string } | null {
  if (!id) return null;
  if (id === 'site') return { kind: 'site' };
  if (id === 'qcvn') return { kind: 'qcvn' };
  if (id === 'basement') return { kind: 'basement' };
  if (id === 'metric:density') return { kind: 'metric_density' };
  if (id === 'metric:gfa') return { kind: 'metric_gfa' };
  if (id === 'metric:far') return { kind: 'metric_far' };
  if (id === 'metric:height_parking') return { kind: 'metric_height_parking' };
  if (id.startsWith('block:')) return { kind: 'block', rawId: id.slice(6) };
  if (id.startsWith('product:')) return { kind: 'product', rawId: id.slice(8) };
  return null;
}

export interface DependencyNodeMeta {
  id: EntityId;
  kind: EntityKind;
  column: 0 | 1 | 2 | 3; // 0: Input, 1: Block/Basement, 2: Metrics, 3: Product
  label: string;
  subtitle?: string;
  primaryValue: string;
  badge?: string;
  badgeTone?: 'ok' | 'warn' | 'error' | 'neutral';
  formula?: string;
  rawId?: string;
}

export interface DependencyEdge {
  id: string;
  from: EntityId;
  to: EntityId;
  label: string;
}

export interface CrossCheckItem {
  id: string;
  category: string;
  title: string;
  expected: string;
  actual: string;
  status: 'pass' | 'warn' | 'error';
  location: string;
  cause: string;
  relatedEntityId: EntityId;
}

export interface DependencyGraph {
  nodes: DependencyNodeMeta[];
  edges: DependencyEdge[];
  nodeMap: Record<EntityId, DependencyNodeMeta>;
  upstreamOf: Record<EntityId, EntityId[]>;
  downstreamOf: Record<EntityId, EntityId[]>;
}

export function buildDependencyGraph(
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[],
  result: FsResult
): DependencyGraph {
  const land = model.land;
  const summary = computeProjectPlanningSummary(activeBlocks, land);
  const maxGfaByFar = Math.round(land.siteAreaM2 * land.far);
  const maxAllowedDensity = calcMaxDensityQcvn01(land.siteAreaM2, summary.maxHeightM);
  const densityOk = summary.actualPodiumDensityPct <= maxAllowedDensity + 0.1;
  const farOk = maxGfaByFar <= 0 || summary.totalGfaM2 <= maxGfaByFar * 1.01;
  const heightOk = !land.maxBuildingHeightM || summary.maxHeightM <= land.maxBuildingHeightM + 0.1;
  const totalNsa = result.metrics.totalSellableAreaM2;
  const reqParking = Math.round((totalNsa / 100) * (land.parkingAreaPer100M2 ?? 20));
  const parkingOk = land.basementAreaM2 >= reqParking * 0.9;
  const estCars = Math.floor(land.basementAreaM2 / 30);

  const nodes: DependencyNodeMeta[] = [];
  const edges: DependencyEdge[] = [];

  // Column 0: Inputs
  nodes.push({
    id: 'site',
    kind: 'site',
    column: 0,
    label: 'DT Khu đất & Cơ cấu',
    subtitle: `Đất XD ${land.commercialLandAreaM2.toLocaleString('vi-VN')} m²`,
    primaryValue: `${land.siteAreaM2.toLocaleString('vi-VN')} m²`,
    badge:
      Math.abs(
        land.siteAreaM2 -
          ((land.commercialLandAreaM2 || 0) +
            (land.greenInfraAreaM2 || 0) +
            (land.trafficAreaM2 || 0) +
            (land.publicInfraAreaM2 || 0))
      ) < 1
        ? 'Cân bằng'
        : 'Lệch',
    badgeTone:
      Math.abs(
        land.siteAreaM2 -
          ((land.commercialLandAreaM2 || 0) +
            (land.greenInfraAreaM2 || 0) +
            (land.trafficAreaM2 || 0) +
            (land.publicInfraAreaM2 || 0))
      ) < 1
        ? 'ok'
        : 'warn',
    formula: 'DT khu đất = Đất XD + Cây xanh + Giao thông + HTKT',
  });

  nodes.push({
    id: 'qcvn',
    kind: 'qcvn',
    column: 0,
    label: 'Trần QCVN 01 & QH 1/500',
    subtitle: `Cao max ${land.maxBuildingHeightM}m · DS ${land.plannedPopulation.toLocaleString('vi-VN')}`,
    primaryValue: `FAR ≤ ${land.far}`,
    badge: `${maxGfaByFar.toLocaleString('vi-VN')} m²`,
    badgeTone: 'neutral',
    formula: 'GFA trần QH = DT khu đất × FAR quy hoạch',
  });

  // Column 1: Blocks & Basement
  for (const { block: b, metrics: bm } of summary.perBlock) {
    const bid = makeBlockEntityId(b.id);
    nodes.push({
      id: bid,
      kind: 'block',
      column: 1,
      label: b.name,
      subtitle: `${b.floorsAbove}T · ${bm.heightM.toFixed(1)}m · Đế ${bm.podiumFloors}T`,
      primaryValue: `${bm.totalGfaM2.toLocaleString('vi-VN')} m²`,
      badge: `${b.floorsAbove}T`,
      badgeTone: bm.heightM <= (land.maxBuildingHeightM || 999) ? 'ok' : 'error',
      formula: `(${bm.podiumFloors}T × ${bm.podiumFootprintM2.toLocaleString('vi-VN')}) + (${bm.towerFloors}T × ${bm.towerFootprintM2.toLocaleString('vi-VN')})`,
      rawId: b.id,
    });
    edges.push({ id: `e-site-${bid}`, from: 'site', to: bid, label: 'Đất' });
    edges.push({ id: `e-qcvn-${bid}`, from: 'qcvn', to: bid, label: 'Trần' });
  }

  nodes.push({
    id: 'basement',
    kind: 'basement',
    column: 1,
    label: `Phần hầm (${land.floorsBasement}T)`,
    subtitle: `~${estCars.toLocaleString('vi-VN')} chỗ ô tô`,
    primaryValue: `${land.basementAreaM2.toLocaleString('vi-VN')} m²`,
    badge: parkingOk ? 'Đủ xe' : 'Thiếu',
    badgeTone: parkingOk ? 'ok' : 'warn',
    formula: 'Sức chứa ≈ DT hầm ÷ 30 m²/xe ô tô',
  });
  edges.push({ id: 'e-site-basement', from: 'site', to: 'basement', label: 'Ngầm' });

  // Column 2: Architectural Metrics
  nodes.push({
    id: 'metric:density',
    kind: 'metric_density',
    column: 2,
    label: 'MĐXD Đế / Tháp',
    subtitle: `Trần QCVN 01: ${maxAllowedDensity}%`,
    primaryValue: `${summary.actualPodiumDensityPct}% / ${summary.actualTowerDensityPct}%`,
    badge: densityOk ? 'ĐẠT' : 'VƯỢT',
    badgeTone: densityOk ? 'ok' : 'error',
    formula: `∑ DT đế (${summary.totalPodiumFootprintM2.toLocaleString('vi-VN')}) ÷ DT đất (${land.siteAreaM2.toLocaleString('vi-VN')})`,
  });
  nodes.push({
    id: 'metric:gfa',
    kind: 'metric_gfa',
    column: 2,
    label: '∑ GFA nổi',
    subtitle: `Trần QH: ${maxGfaByFar.toLocaleString('vi-VN')} m²`,
    primaryValue: `${summary.totalGfaM2.toLocaleString('vi-VN')} m²`,
    badge: farOk ? 'ĐẠT' : 'VƯỢT',
    badgeTone: farOk ? 'ok' : 'error',
    formula: '∑ GFA nổi = Tổng GFA các Block trên mặt đất',
  });
  nodes.push({
    id: 'metric:far',
    kind: 'metric_far',
    column: 2,
    label: 'Hệ số SDĐ (FAR)',
    subtitle: `Quy định trần: ${land.far}`,
    primaryValue: `${summary.actualFar}`,
    badge: farOk ? 'ĐẠT' : 'VƯỢT',
    badgeTone: farOk ? 'ok' : 'error',
    formula: 'FAR thực tế = ∑ GFA nổi ÷ DT khu đất',
  });
  nodes.push({
    id: 'metric:height_parking',
    kind: 'metric_height_parking',
    column: 2,
    label: 'Cao độ & Đỗ xe',
    subtitle: `YC đỗ xe: ${reqParking.toLocaleString('vi-VN')} m²`,
    primaryValue: `${summary.maxHeightM.toFixed(1)}m`,
    badge: heightOk && parkingOk ? 'ĐẠT' : 'RÀ SOÁT',
    badgeTone: heightOk && parkingOk ? 'ok' : 'warn',
    formula: 'Cao max ≤ Trần QH · DT hầm ≥ 20 m² / 100 m² DTSD',
  });

  edges.push({ id: 'e-site-density', from: 'site', to: 'metric:density', label: 'Mẫu số' });
  edges.push({ id: 'e-site-far', from: 'site', to: 'metric:far', label: 'Mẫu số' });
  edges.push({ id: 'e-gfa-far', from: 'metric:gfa', to: 'metric:far', label: 'Tử số' });
  edges.push({ id: 'e-basement-hp', from: 'basement', to: 'metric:height_parking', label: 'Đỗ xe' });
  edges.push({ id: 'e-qcvn-hp', from: 'qcvn', to: 'metric:height_parking', label: 'Trần cao' });

  for (const { block: b } of summary.perBlock) {
    const bid = makeBlockEntityId(b.id);
    edges.push({ id: `e-${bid}-density`, from: bid, to: 'metric:density', label: 'Đế' });
    edges.push({ id: `e-${bid}-gfa`, from: bid, to: 'metric:gfa', label: 'GFA' });
    edges.push({ id: `e-${bid}-hp`, from: bid, to: 'metric:height_parking', label: 'Cao' });
  }

  // Column 3: Design Products (pure design, NO prices/revenue!)
  for (const p of model.products) {
    const pid = makeProductEntityId(p.id);
    const nsa = p.areaM2 * ((p.sellableRatio || 0) / 100);
    const units = p.avgUnitAreaM2 > 0 ? Math.max(1, Math.round(nsa / p.avgUnitAreaM2)) : 0;
    nodes.push({
      id: pid,
      kind: 'product',
      column: 3,
      label: p.name,
      subtitle: `${p.allocationPct}% GFA · DTSD ${Math.round(nsa).toLocaleString('vi-VN')} m²`,
      primaryValue: `${units.toLocaleString('vi-VN')} căn/SP`,
      badge: `${p.areaM2.toLocaleString('vi-VN')} m²`,
      badgeTone: 'neutral',
      formula: `(${p.areaM2.toLocaleString('vi-VN')} × ${p.sellableRatio}%) ÷ ${p.avgUnitAreaM2} m²/căn`,
      rawId: p.id,
    });
    edges.push({ id: `e-gfa-${pid}`, from: 'metric:gfa', to: pid, label: `${p.allocationPct}%` });
    // Direct block->product semantic link if explicitly linked or matched by linkedProductId
    const explicitBlock = activeBlocks.find(
      (b) => b.id === p.linkedBlockId || b.linkedProductId === p.id
    );
    if (explicitBlock) {
      edges.push({
        id: `e-blklink-${explicitBlock.id}-${pid}`,
        from: makeBlockEntityId(explicitBlock.id),
        to: pid,
        label: 'Thuộc Block',
      });
    }
  }

  const nodeMap: Record<EntityId, DependencyNodeMeta> = {};
  const upstreamOf: Record<EntityId, EntityId[]> = {};
  const downstreamOf: Record<EntityId, EntityId[]> = {};
  for (const n of nodes) {
    nodeMap[n.id] = n;
    upstreamOf[n.id] = [];
    downstreamOf[n.id] = [];
  }
  for (const e of edges) {
    if (upstreamOf[e.to] && !upstreamOf[e.to].includes(e.from)) upstreamOf[e.to].push(e.from);
    if (downstreamOf[e.from] && !downstreamOf[e.from].includes(e.to)) downstreamOf[e.from].push(e.to);
  }

  return { nodes, edges, nodeMap, upstreamOf, downstreamOf };
}

/** BFS trace returning all connected upstream + downstream nodes for a given entity */
export function traceRelatedEntities(
  graph: DependencyGraph,
  rootId: EntityId | null
): {
  active: Set<EntityId>;
  upstream: Set<EntityId>;
  downstream: Set<EntityId>;
  activeEdgeIds: Set<string>;
} {
  const active = new Set<EntityId>();
  const upstream = new Set<EntityId>();
  const downstream = new Set<EntityId>();
  const activeEdgeIds = new Set<string>();
  if (!rootId || !graph.nodeMap[rootId]) {
    return { active, upstream, downstream, activeEdgeIds };
  }
  active.add(rootId);

  const upQ: EntityId[] = [rootId];
  while (upQ.length > 0) {
    const cur = upQ.shift()!;
    for (const prev of graph.upstreamOf[cur] ?? []) {
      if (!upstream.has(prev)) {
        upstream.add(prev);
        active.add(prev);
        upQ.push(prev);
      }
    }
  }

  const dnQ: EntityId[] = [rootId];
  while (dnQ.length > 0) {
    const cur = dnQ.shift()!;
    for (const nxt of graph.downstreamOf[cur] ?? []) {
      if (!downstream.has(nxt)) {
        downstream.add(nxt);
        active.add(nxt);
        dnQ.push(nxt);
      }
    }
  }

  for (const e of graph.edges) {
    if (active.has(e.from) && active.has(e.to)) {
      activeEdgeIds.add(e.id);
    }
  }

  return { active, upstream, downstream, activeEdgeIds };
}

/** Full cross-check validation reporting exact mismatch location & cause */
export function runPlanningCrossChecks(
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[],
  result: FsResult
): CrossCheckItem[] {
  const land = model.land;
  const summary = computeProjectPlanningSummary(activeBlocks, land);
  const totalLandBalance =
    (land.commercialLandAreaM2 || 0) +
    (land.greenInfraAreaM2 || 0) +
    (land.trafficAreaM2 || 0) +
    (land.publicInfraAreaM2 || 0);
  const landDiff = land.siteAreaM2 - totalLandBalance;
  const maxGfaByFar = Math.round(land.siteAreaM2 * land.far);
  const maxAllowedDensity = calcMaxDensityQcvn01(land.siteAreaM2, summary.maxHeightM);
  const totalProdGfa = model.products.reduce((s, p) => s + (p.areaM2 || 0), 0);
  const prodPctSum = model.products.reduce((s, p) => s + (p.allocationPct || 0), 0);
  const gfaDiff = summary.totalGfaM2 - totalProdGfa;
  const totalNsa = result.metrics.totalSellableAreaM2;
  const totalUnits = result.metrics.totalUnits;
  const reqParking = Math.round((totalNsa / 100) * (land.parkingAreaPer100M2 ?? 20));
  const estPop = Math.round(totalUnits * 3.1);
  const greenPct = land.siteAreaM2 > 0 ? (land.greenInfraAreaM2 / land.siteAreaM2) * 100 : 0;
  const greenMin = land.greenRatioMinPct ?? 20;

  return [
    {
      id: 'cc-land-balance',
      category: 'Cân bằng sử dụng đất',
      title: 'Tổng cơ cấu đất = Tổng diện tích khu đất',
      expected: `${land.siteAreaM2.toLocaleString('vi-VN')} m²`,
      actual: `${totalLandBalance.toLocaleString('vi-VN')} m² (lệch ${landDiff.toLocaleString('vi-VN')} m²)`,
      status: Math.abs(landDiff) < 1 ? 'pass' : 'warn',
      location: 'Bảng 1 — Cân bằng sử dụng đất',
      cause:
        Math.abs(landDiff) < 1
          ? 'Các thành phần đất XD, cây xanh, giao thông, hạ tầng đã cân đối khớp 100%.'
          : landDiff > 0
          ? `Thiếu phân bổ ${Math.abs(landDiff).toLocaleString('vi-VN')} m² so với tổng diện tích khu đất.`
          : `Đang phân bổ vượt ${Math.abs(landDiff).toLocaleString('vi-VN')} m² so với ranh khu đất.`,
      relatedEntityId: 'site',
    },
    {
      id: 'cc-boundary-area',
      category: 'Ranh giới địa điểm',
      title: 'Đối chiếu DT polygon bản đồ vs DT khu đất nhập liệu',
      expected: `${land.siteAreaM2.toLocaleString('vi-VN')} m²`,
      actual: model.projectInfo?.boundaryAreaM2
        ? `${Math.round(model.projectInfo.boundaryAreaM2).toLocaleString('vi-VN')} m²`
        : 'Chưa vẽ polygon ranh đất',
      status: !model.projectInfo?.boundaryAreaM2
        ? 'warn'
        : Math.abs(model.projectInfo.boundaryAreaM2 - land.siteAreaM2) <= land.siteAreaM2 * 0.05
        ? 'pass'
        : 'warn',
      location: 'Thông tin dự án → Bản đồ & Ranh giới',
      cause: !model.projectInfo?.boundaryAreaM2
        ? 'Bạn có thể vẽ polygon ranh đất hoặc nhập tọa độ góc để đối chiếu tự động.'
        : 'Chênh lệch so với diện tích polygon thực tế (tính theo công thức shoelace WGS-84).',
      relatedEntityId: 'site',
    },
    {
      id: 'cc-density',
      category: 'Mật độ xây dựng',
      title: 'MĐXD khối đế thực tế ≤ Trần QCVN 01:2021 (Bảng 2.8)',
      expected: `≤ ${maxAllowedDensity}%`,
      actual: `${summary.actualPodiumDensityPct}% (DT đế ${summary.totalPodiumFootprintM2.toLocaleString('vi-VN')} m²)`,
      status: summary.actualPodiumDensityPct <= maxAllowedDensity + 0.1 ? 'pass' : 'error',
      location: 'Bảng 2a & Bảng 2b — ∑ DT sàn 1T đế các Block',
      cause:
        summary.actualPodiumDensityPct <= maxAllowedDensity + 0.1
          ? 'Tổng diện tích khối đế nằm trong ngưỡng quy định QCVN 01:2021.'
          : `Tổng footprint các Block đang vượt ${(summary.actualPodiumDensityPct - maxAllowedDensity).toFixed(1)}% so với trần cho phép theo quy mô khu đất và chiều cao.`,
      relatedEntityId: 'metric:density',
    },
    {
      id: 'cc-gfa-sync',
      category: 'Đồng bộ GFA',
      title: '∑ GFA nổi các Block khớp với ∑ GFA Cơ cấu sản phẩm',
      expected: `${summary.totalGfaM2.toLocaleString('vi-VN')} m²`,
      actual: `${totalProdGfa.toLocaleString('vi-VN')} m² (lệch ${gfaDiff > 0 ? `+${gfaDiff.toLocaleString('vi-VN')}` : gfaDiff.toLocaleString('vi-VN')} m²)`,
      status: Math.abs(gfaDiff) <= Math.max(50, summary.totalGfaM2 * 0.02) ? 'pass' : 'error',
      location: 'Bảng 2b (Block 3D) ↔ Module Cơ cấu sản phẩm',
      cause:
        Math.abs(gfaDiff) <= Math.max(50, summary.totalGfaM2 * 0.02)
          ? 'Tổng sàn thiết kế Block và tổng sàn phân bổ sản phẩm đồng bộ chặt chẽ.'
          : 'Bạn đã sửa số tầng/diện tích Block hoặc tỷ trọng sản phẩm mà chưa bấm Đồng bộ ∑ GFA.',
      relatedEntityId: 'metric:gfa',
    },
    {
      id: 'cc-product-pct',
      category: 'Cơ cấu sản phẩm',
      title: 'Tổng tỷ trọng phân bổ sản phẩm = 100%',
      expected: '100.0%',
      actual: `${prodPctSum.toFixed(1)}%`,
      status: Math.abs(prodPctSum - 100) <= 0.5 ? 'pass' : 'warn',
      location: 'Module Cơ cấu sản phẩm',
      cause:
        Math.abs(prodPctSum - 100) <= 0.5
          ? 'Tỷ trọng các dòng sản phẩm đã chuẩn hóa 100%.'
          : `Tỷ trọng hiện đang lệch ${(prodPctSum - 100).toFixed(1)}% — kiểm tra cột Tỷ trọng (%) từng sản phẩm.`,
      relatedEntityId: 'metric:gfa',
    },
    {
      id: 'cc-far',
      category: 'Hệ số sử dụng đất',
      title: 'FAR thực tế ≤ FAR trần quy hoạch 1/500',
      expected: `≤ ${land.far} (${maxGfaByFar.toLocaleString('vi-VN')} m²)`,
      actual: `${summary.actualFar} (${summary.totalGfaM2.toLocaleString('vi-VN')} m²)`,
      status: maxGfaByFar <= 0 || summary.totalGfaM2 <= maxGfaByFar * 1.01 ? 'pass' : 'error',
      location: 'Bảng 2a — Chỉ tiêu Quy hoạch tổng thể',
      cause:
        maxGfaByFar <= 0 || summary.totalGfaM2 <= maxGfaByFar * 1.01
          ? 'Tổng GFA nổi nằm trong hạn mức hệ số sử dụng đất.'
          : 'Tổng số tầng hoặc diện tích sàn điển hình các Block vượt chỉ tiêu FAR đã duyệt.',
      relatedEntityId: 'metric:far',
    },
    {
      id: 'cc-height',
      category: 'Chiều cao công trình',
      title: 'Chiều cao Block cao nhất ≤ Trần QH',
      expected: `≤ ${land.maxBuildingHeightM} m`,
      actual: `${summary.maxHeightM.toFixed(1)} m`,
      status: !land.maxBuildingHeightM || summary.maxHeightM <= land.maxBuildingHeightM + 0.1 ? 'pass' : 'error',
      location: 'Bảng 2b — Block cao nhất',
      cause:
        !land.maxBuildingHeightM || summary.maxHeightM <= land.maxBuildingHeightM + 0.1
          ? 'Chiều cao thiết kế đáp ứng khống chế tầng cao/cao độ tĩnh không.'
          : 'Có Block vượt chiều cao tối đa — cần giảm số tầng hoặc chiều cao tầng điển hình.',
      relatedEntityId: 'metric:height_parking',
    },
    {
      id: 'cc-parking',
      category: 'Bãi đỗ xe (QCVN 04:2021)',
      title: 'Diện tích sàn hầm đáp ứng nhu cầu đỗ xe tối thiểu',
      expected: `≥ ${reqParking.toLocaleString('vi-VN')} m²`,
      actual: `${land.basementAreaM2.toLocaleString('vi-VN')} m²`,
      status: land.basementAreaM2 >= reqParking * 0.9 ? 'pass' : 'warn',
      location: 'Phần hầm ↔ Bảng nhu cầu đỗ xe',
      cause:
        land.basementAreaM2 >= reqParking * 0.9
          ? 'Diện tích sàn hầm đáp ứng chỉ tiêu tối thiểu theo DTSD (20 m² / 100 m²).'
          : `Đang thiếu khoảng ${(reqParking - land.basementAreaM2).toLocaleString('vi-VN')} m² sàn đỗ xe — cần tăng tầng hầm hoặc mở rộng diện tích hầm.`,
      relatedEntityId: 'basement',
    },
    {
      id: 'cc-green',
      category: 'Cây xanh & mặt nước',
      title: `Tỷ lệ đất cây xanh ≥ ${greenMin}% (QCVN 01:2021)`,
      expected: `≥ ${greenMin}%`,
      actual: `${greenPct.toFixed(1)}% (${land.greenInfraAreaM2.toLocaleString('vi-VN')} m²)`,
      status: greenPct >= greenMin - 0.1 ? 'pass' : 'warn',
      location: 'Bảng 1 — Cân bằng sử dụng đất',
      cause:
        greenPct >= greenMin - 0.1
          ? 'Đảm bảo quỹ đất cây xanh, cảnh quan, mặt nước theo QCVN 01:2021.'
          : `Đất cây xanh thấp hơn ngưỡng ${(greenMin - greenPct).toFixed(1)}%.`,
      relatedEntityId: 'site',
    },
    {
      id: 'cc-population',
      category: 'Dân số quy hoạch',
      title: 'Đối chiếu dân số ước tính theo số căn vs dân số QH',
      expected: `${land.plannedPopulation.toLocaleString('vi-VN')} người`,
      actual: `~${estPop.toLocaleString('vi-VN')} người (${totalUnits.toLocaleString('vi-VN')} căn × 3.1 ng/căn)`,
      status:
        land.plannedPopulation <= 0 || estPop <= land.plannedPopulation * 1.15 ? 'pass' : 'warn',
      location: 'Cơ cấu sản phẩm ↔ Trần dân số QH 1/500',
      cause:
        land.plannedPopulation <= 0 || estPop <= land.plannedPopulation * 1.15
          ? 'Quy mô dân số phù hợp năng lực hạ tầng xã hội và quy hoạch 1/500.'
          : 'Số lượng căn hộ có thể làm phát sinh dân số vượt quá ngưỡng quy hoạch duyệt (cân nhắc tăng diện tích căn BQ).',
      relatedEntityId: 'qcvn',
    },
  ];
}
