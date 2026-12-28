import {
  FS_COST_LABELS,
  inferTaxonomiesFromCostItem,
  INTERNAL_COST_LABELS,
  LEGAL_COST_LABELS,
} from '../data/regulationProfiles';
import type {
  BuildingBlockDef,
  CostItem,
  FormulaTestResult,
  FsCostCategory,
  FsResult,
  InternalCostCategory,
  LegalCostCategory,
  ProjectModel,
  QtoLineItem,
  WbsNode,
} from '../types/fs';
import { computeBlockMetrics, computeProjectPlanningSummary } from './planningSync';

export interface EvaluatedQtoLine {
  item: QtoLineItem;
  derivedQty: number | null;
  effectiveQty: number | null;
  qtyFormula: string;
  qtySourceNote: string;
  hasMissingDesignBasis: boolean;
  isPriceConfirmed: boolean;
  amountBeforeVatBillion: number;
  vatBillion: number;
  amountWithVatBillion: number;
  traceChain: string;
}

export interface TmdtReconciliationRow {
  key: string;
  label: string;
  legacyBillion: number;
  qtoBillion: number;
  deltaBillion: number;
  status: 'match' | 'pending' | 'variance';
  cause: string;
}

export interface CostEstimationSummary {
  evaluatedLines: EvaluatedQtoLine[];
  totalConfirmedBeforeVat: number;
  totalConfirmedVat: number;
  totalConfirmedWithVat: number;
  totalIfSuggestedAppliedWithVat: number;
  pendingCount: number;
  missingBasisCount: number;
  byLegal: Array<{ key: LegalCostCategory; code: string; name: string; color: string; amountWithVat: number }>;
  byInternal: Array<{ key: InternalCostCategory; code: string; name: string; inTmdtDefault: boolean; amountWithVat: number }>;
  byFs: Array<{ key: FsCostCategory; code: string; name: string; note: string; amountWithVat: number }>;
  byTarget: Array<{ targetId: string; targetLabel: string; targetType: string; totalGfaOrQty: number; amountWithVat: number; pendingItems: number }>;
  byWbs: Array<{ wbsCode: string; wbsName: string; level: number; amountWithVat: number; itemCount: number }>;
  taxonomyBalanceCheck: {
    legalInTmdt: number;
    internalInTmdt: number;
    fsInTmdt: number;
    isBalanced: boolean;
    maxDiff: number;
  };
}

/** Generate standardized multi-level WBS tree from existing blocks + cost groups (non-destructive) */
export function generateInitialWbsNodes(
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[]
): WbsNode[] {
  const nodes: WbsNode[] = [
    { id: 'wbs-1', code: '1.0', level: 1, name: 'Đất đai, GPMB & Pháp lý đầu tư', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-1-1', code: '1.1', parentCode: '1.0', level: 2, name: 'Tiền sử dụng đất & bồi thường GPMB', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-1-2', code: '1.2', parentCode: '1.0', level: 2, name: 'Hồ sơ pháp lý, quy hoạch & thủ tục', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-2', code: '2.0', level: 1, name: 'Chi phí xây dựng & Hạ tầng (G_XD)', targetType: 'project', targetId: 'project', active: true },
  ];

  // Add explicit Block & Basement WBS nodes
  activeBlocks.forEach((b, idx) => {
    const code = `2.${idx + 1}`;
    nodes.push({
      id: `wbs-blk-${b.id}`,
      code,
      parentCode: '2.0',
      level: 2,
      name: `Xây dựng ${b.name} (${b.floorsAbove}T nổi)`,
      targetType: 'block',
      targetId: b.id,
      active: true,
    });
    nodes.push({
      id: `wbs-blk-${b.id}-pod`,
      code: `${code}.1`,
      parentCode: code,
      level: 3,
      name: `Phần khối đế ${b.name}`,
      targetType: 'block',
      targetId: b.id,
      active: b.podiumFloors > 0,
    });
    nodes.push({
      id: `wbs-blk-${b.id}-tow`,
      code: `${code}.2`,
      parentCode: code,
      level: 3,
      name: `Phần khối tháp ${b.name}`,
      targetType: 'block',
      targetId: b.id,
      active: b.floorsAbove > b.podiumFloors,
    });
  });

  const baseIdx = activeBlocks.length + 1;
  nodes.push(
    { id: 'wbs-basement', code: `2.${baseIdx}`, parentCode: '2.0', level: 2, name: `Phần ngầm / Tầng hầm (${model.land.floorsBasement}T)`, targetType: 'basement', targetId: 'basement', active: model.land.floorsBasement > 0 || model.land.basementAreaM2 > 0 },
    { id: 'wbs-infra', code: `2.${baseIdx + 1}`, parentCode: '2.0', level: 2, name: 'Hạ tầng kỹ thuật & cảnh quan ngoài nhà', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-3', code: '3.0', level: 1, name: 'Thiết bị & hệ thống MEP (G_TB)', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-4', code: '4.0', level: 1, name: 'Quản lý dự án (G_QLDA)', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-5', code: '5.0', level: 1, name: 'Tư vấn đầu tư xây dựng (G_TV)', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-6', code: '6.0', level: 1, name: 'Chi phí khác (G_K)', targetType: 'project', targetId: 'project', active: true },
    { id: 'wbs-7', code: '7.0', level: 1, name: 'Chi phí dự phòng (G_DP1 + G_DP2)', targetType: 'project', targetId: 'project', active: true }
  );

  return nodes;
}

/**
 * Generate initial QTO items STRICTLY following Rule #2:
 * - Derived quantities are computed ONLY where explicit geometric source exists (Block, Basement, Site).
 * - Unit prices are stored as `suggestedUnitPriceMillion` with `unitPriceMillion: null` & `pending_confirmation`
 *   so users explicitly confirm prices rather than silently assuming new numbers.
 */
export function generateInitialQtoItems(
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[]
): QtoLineItem[] {
  const items: QtoLineItem[] = [];
  const landCostItem = model.costItems.find((c) => c.group === 'land');
  const xdCostItem = model.costItems.find((c) => c.group === 'construction' && c.normKey === 'design_product') ?? model.costItems.find((c) => c.group === 'construction');
  const tbCostItem = model.costItems.find((c) => c.group === 'equipment' && c.normKey === 'equip_product') ?? model.costItems.find((c) => c.group === 'equipment');
  const avgBuildRef =
    model.products.length > 0
      ? Number((model.products.reduce((s, p) => s + p.unitBuildCost * Math.max(1, p.areaM2), 0) / Math.max(1, model.products.reduce((s, p) => s + Math.max(1, p.areaM2), 0))).toFixed(2))
      : null;
  const avgEquipRef =
    model.products.length > 0
      ? Number((model.products.reduce((s, p) => s + p.unitEquipmentCost * Math.max(1, p.areaM2), 0) / Math.max(1, model.products.reduce((s, p) => s + Math.max(1, p.areaM2), 0))).toFixed(2))
      : null;

  // 1. Land QTO
  const landUnitRef =
    model.land.landCostMode === 'unit_area'
      ? Number((model.land.landUseFeePerM2 + model.land.compensationPerM2 + (model.land.resettlementPerM2 || 0)).toFixed(2))
      : model.land.siteAreaM2 > 0
      ? Number(((model.land.lumpSumLandBillion * 1000) / model.land.siteAreaM2).toFixed(2))
      : null;

  items.push({
    id: 'qto-land-site',
    code: 'QTO-1.1',
    wbsCode: '1.1',
    name: 'Diện tích khu đất (tiền SDĐ, GPMB & nghĩa vụ đất)',
    targetType: 'project',
    targetId: 'project',
    targetLabel: 'Toàn dự án',
    basisSource: 'site_area',
    confirmationStatus: 'pending_confirmation',
    formulaText: 'DT khu đất từ bảng quy hoạch (m²)',
    qty: model.land.siteAreaM2 || null,
    unit: 'm²',
    suggestedUnitPriceMillion: landUnitRef,
    unitPriceMillion: null,
    vatRate: landCostItem?.vatRate ?? 0,
    linkedCostItemId: landCostItem?.id,
    legalCategory: 'G_BT_TDC',
    internalCategory: 'INT_LAND',
    fsCategory: 'FS_CAPEX_LAND',
    costStatus: 'preliminary',
    expectedTimingNote: 'Giai đoạn chuẩn bị & giải phóng mặt bằng',
    evidenceNote: 'Tham chiếu từ Thông số khu đất & Luật Đất đai 31/2024',
    methodOrigin: 'internal_fs',
    includeInTmdt: true,
  });

  // 2. Per-Block Podium & Tower QTO (strictly derived from Block geometry!)
  activeBlocks.forEach((b, idx) => {
    const bm = computeBlockMetrics(b, model.land, activeBlocks);
    const wbsBase = `2.${idx + 1}`;
    const linkedProd = model.products.find((p) => p.id === b.linkedProductId || p.linkedBlockId === b.id);
    const prodBuildRef = linkedProd?.unitBuildCost ?? avgBuildRef;
    const prodEquipRef = linkedProd?.unitEquipmentCost ?? avgEquipRef;

    if (bm.podiumFloors > 0) {
      items.push({
        id: `qto-blk-${b.id}-pod`,
        code: `QTO-${wbsBase}.1`,
        wbsCode: `${wbsBase}.1`,
        name: `Xây lắp khối đế ${b.name} (${bm.podiumFloors} tầng)`,
        targetType: 'block',
        targetId: b.id,
        targetLabel: b.name,
        basisSource: 'block_podium_gfa',
        confirmationStatus: 'pending_confirmation',
        formulaText: `${bm.podiumFloors} tầng × ${bm.podiumFootprintM2.toLocaleString('vi-VN')} m²/tầng`,
        qty: bm.podiumGfaM2,
        unit: 'm² sàn',
        suggestedUnitPriceMillion: prodBuildRef,
        unitPriceMillion: null,
        vatRate: xdCostItem?.vatRate ?? 8,
        linkedCostItemId: xdCostItem?.id,
        legalCategory: 'G_XD',
        internalCategory: 'INT_CONSTRUCTION',
        fsCategory: 'FS_CAPEX_HARD',
        costStatus: 'preliminary',
        expectedTimingNote: `Theo tiến độ ${b.name}`,
        evidenceNote: 'Truy xuất từ hình học Block (khối đế) — chờ CĐT xác nhận đơn giá',
        methodOrigin: 'internal_fs',
        includeInTmdt: true,
      });
    }

    if (bm.towerFloors > 0) {
      items.push({
        id: `qto-blk-${b.id}-tow`,
        code: `QTO-${wbsBase}.2`,
        wbsCode: `${wbsBase}.2`,
        name: `Xây lắp khối tháp ${b.name} (${bm.towerFloors} tầng)`,
        targetType: 'block',
        targetId: b.id,
        targetLabel: b.name,
        basisSource: 'block_tower_gfa',
        confirmationStatus: 'pending_confirmation',
        formulaText: `${bm.towerFloors} tầng × ${bm.towerFootprintM2.toLocaleString('vi-VN')} m²/tầng`,
        qty: bm.towerGfaM2,
        unit: 'm² sàn',
        suggestedUnitPriceMillion: prodBuildRef,
        unitPriceMillion: null,
        vatRate: xdCostItem?.vatRate ?? 8,
        linkedCostItemId: xdCostItem?.id,
        legalCategory: 'G_XD',
        internalCategory: 'INT_CONSTRUCTION',
        fsCategory: 'FS_CAPEX_HARD',
        costStatus: 'preliminary',
        expectedTimingNote: `Theo tiến độ ${b.name}`,
        evidenceNote: 'Truy xuất từ hình học Block (khối tháp) — chờ CĐT xác nhận đơn giá',
        methodOrigin: 'internal_fs',
        includeInTmdt: true,
      });
    }

    items.push({
      id: `qto-blk-${b.id}-eq`,
      code: `QTO-3.${idx + 1}`,
      wbsCode: '3.0',
      name: `Thiết bị & MEP ${b.name}`,
      targetType: 'block',
      targetId: b.id,
      targetLabel: b.name,
      basisSource: 'block_total_gfa',
      confirmationStatus: 'pending_confirmation',
      formulaText: `∑ GFA nổi ${b.name} (đế + tháp)`,
      qty: bm.totalGfaM2,
      unit: 'm² sàn',
      suggestedUnitPriceMillion: prodEquipRef,
      unitPriceMillion: null,
      vatRate: tbCostItem?.vatRate ?? 8,
      linkedCostItemId: tbCostItem?.id,
      legalCategory: 'G_TB',
      internalCategory: 'INT_EQUIPMENT',
      fsCategory: 'FS_CAPEX_HARD',
      costStatus: 'preliminary',
      expectedTimingNote: `Lắp đặt giai đoạn hoàn thiện ${b.name}`,
      evidenceNote: 'Đề xuất tham chiếu đơn giá TB từ danh mục cũ — cần xác nhận theo thiết bị thực tế',
      methodOrigin: 'internal_fs',
      includeInTmdt: true,
    });
  });

  // 3. Basement QTO
  if (model.land.basementAreaM2 > 0 || model.land.floorsBasement > 0) {
    items.push({
      id: 'qto-basement',
      code: `QTO-2.${activeBlocks.length + 1}`,
      wbsCode: `2.${activeBlocks.length + 1}`,
      name: `Kết cấu & hoàn thiện phần hầm (${model.land.floorsBasement} tầng hầm)`,
      targetType: 'basement',
      targetId: 'basement',
      targetLabel: 'Phần hầm',
      basisSource: 'basement_area',
      confirmationStatus: 'pending_confirmation',
      formulaText: 'DT sàn hầm nhập tại Thông số quy hoạch',
      qty: model.land.basementAreaM2 > 0 ? model.land.basementAreaM2 : null,
      unit: 'm² hầm',
      suggestedUnitPriceMillion: model.land.basementUnitCost || null,
      unitPriceMillion: null,
      vatRate: xdCostItem?.vatRate ?? 8,
      linkedCostItemId: xdCostItem?.id,
      legalCategory: 'G_XD',
      internalCategory: 'INT_CONSTRUCTION',
      fsCategory: 'FS_CAPEX_HARD',
      costStatus: 'preliminary',
      expectedTimingNote: 'Giai đoạn móng & tầng hầm',
      evidenceNote: 'Cần xác nhận số tầng hầm, độ sâu & biện pháp tường vây trước khi chốt đơn giá',
      methodOrigin: 'internal_fs',
      includeInTmdt: true,
    });
  }

  return items;
}

/** Attach default WBS & 3-system taxonomy metadata to existing CostItems without changing any financial numbers */
export function enrichCostItemsWithTaxonomy(
  costItems: CostItem[],
  activeBlocks: BuildingBlockDef[]
): CostItem[] {
  const baseIdx = activeBlocks.length;
  return costItems.map((it) => {
    const tax = inferTaxonomiesFromCostItem(it);
    const defaultWbs =
      it.group === 'land'
        ? '1.1'
        : it.group === 'construction'
        ? '2.0'
        : it.group === 'equipment'
        ? '3.0'
        : it.group === 'qlda'
        ? '4.0'
        : it.group === 'consulting'
        ? tax.internalCategory === 'INT_DESIGN'
          ? '5.0'
          : '1.2'
        : `6.0`;
    return {
      ...it,
      wbsCode: it.wbsCode ?? defaultWbs,
      unit: it.unit ?? (it.calcMethod === 'design_qty' ? 'm²' : it.calcMethod === 'norm_tt12' ? '%' : 'hạng mục'),
      targetType: it.targetType ?? 'project',
      targetId: it.targetId ?? 'project',
      targetLabel: it.targetLabel ?? `Toàn dự án (${baseIdx} Block)`,
      legalCategory: tax.legalCategory,
      internalCategory: tax.internalCategory,
      fsCategory: tax.fsCategory,
      includeInTmdt: tax.includeInTmdt,
      methodOrigin: tax.methodOrigin,
      costStatus: it.costStatus ?? 'preliminary',
    };
  });
}

/** Live evaluation of a single QTO line directly traced to Block / Basement / Site / Product */
export function evaluateQtoLine(
  item: QtoLineItem,
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[]
): EvaluatedQtoLine {
  let derivedQty: number | null = null;
  let qtyFormula = item.formulaText;
  let qtySourceNote = 'Nhập thủ công';
  let hasMissingDesignBasis = false;

  if (item.basisSource === 'site_area') {
    derivedQty = model.land.siteAreaM2 > 0 ? model.land.siteAreaM2 : null;
    qtyFormula = 'DT khu đất (model.land.siteAreaM2)';
    qtySourceNote = derivedQty ? 'Đủ căn cứ từ Quy hoạch đất' : 'Thiếu DT khu đất';
    hasMissingDesignBasis = derivedQty === null;
  } else if (item.basisSource === 'basement_area') {
    derivedQty = model.land.basementAreaM2 > 0 ? model.land.basementAreaM2 : null;
    qtyFormula = `DT sàn hầm (${model.land.floorsBasement}T)`;
    qtySourceNote = derivedQty ? 'Đủ căn cứ từ Quy hoạch hầm' : 'Chưa khai báo DT sàn hầm';
    hasMissingDesignBasis = derivedQty === null;
  } else if (
    item.basisSource === 'block_podium_gfa' ||
    item.basisSource === 'block_tower_gfa' ||
    item.basisSource === 'block_total_gfa' ||
    item.basisSource === 'block_footprint'
  ) {
    const blk = activeBlocks.find((b) => b.id === item.targetId);
    if (!blk) {
      hasMissingDesignBasis = true;
      qtySourceNote = `Không tìm thấy Block (${item.targetId})`;
    } else {
      const bm = computeBlockMetrics(blk, model.land, activeBlocks);
      if (item.basisSource === 'block_podium_gfa') {
        derivedQty = bm.podiumGfaM2;
        qtyFormula = `${bm.podiumFloors}T đế × ${bm.podiumFootprintM2.toLocaleString('vi-VN')} m²`;
      } else if (item.basisSource === 'block_tower_gfa') {
        derivedQty = bm.towerGfaM2;
        qtyFormula = `${bm.towerFloors}T tháp × ${bm.towerFootprintM2.toLocaleString('vi-VN')} m²`;
      } else if (item.basisSource === 'block_footprint') {
        derivedQty = bm.podiumFloors > 0 ? bm.podiumFootprintM2 : bm.towerFootprintM2;
        qtyFormula = `Footprint 1 tầng ${blk.name}`;
      } else {
        derivedQty = bm.totalGfaM2;
        qtyFormula = `Đế ${bm.podiumGfaM2.toLocaleString('vi-VN')} + Tháp ${bm.towerGfaM2.toLocaleString('vi-VN')} m²`;
      }
      qtySourceNote = `Tự động từ ${blk.name} (${blk.floorsAbove}T nổi)`;
    }
  } else if (item.basisSource === 'product_gfa' || item.basisSource === 'product_nsa') {
    const prod = model.products.find((p) => p.id === item.targetId);
    if (!prod) {
      hasMissingDesignBasis = true;
      qtySourceNote = `Không tìm thấy sản phẩm (${item.targetId})`;
    } else if (item.basisSource === 'product_gfa') {
      derivedQty = prod.areaM2 > 0 ? prod.areaM2 : null;
      qtyFormula = `GFA ${prod.name}`;
      qtySourceNote = derivedQty ? 'Đủ căn cứ từ Cơ cấu SP' : 'SP chưa có diện tích sàn';
      hasMissingDesignBasis = derivedQty === null;
    } else {
      derivedQty = prod.areaM2 > 0 ? Math.round(prod.areaM2 * (prod.sellableRatio / 100)) : null;
      qtyFormula = `${prod.areaM2.toLocaleString('vi-VN')} × ${prod.sellableRatio}%`;
      qtySourceNote = derivedQty ? 'DTSD dẫn xuất từ Cơ cấu SP' : 'SP chưa có diện tích sàn';
      hasMissingDesignBasis = derivedQty === null;
    }
  } else {
    derivedQty = item.qty;
    hasMissingDesignBasis = item.qty === null || item.qty <= 0;
    qtySourceNote = hasMissingDesignBasis ? 'Chờ người dùng nhập khối lượng' : 'Khối lượng nhập/xác nhận tay';
  }

  const effectiveQty = item.confirmationStatus === 'manual_override' ? item.qty : derivedQty;
  const isPriceConfirmed =
    item.unitPriceMillion !== null && Number.isFinite(item.unitPriceMillion) && item.unitPriceMillion >= 0;

  const amountBeforeVatBillion =
    item.includeInTmdt && effectiveQty !== null && effectiveQty > 0 && isPriceConfirmed
      ? (effectiveQty * (item.unitPriceMillion ?? 0)) / 1000
      : 0;
  const vatBillion = amountBeforeVatBillion * ((item.vatRate || 0) / 100);
  const amountWithVatBillion = amountBeforeVatBillion + vatBillion;

  const traceChain = `${item.targetLabel} → ${qtyFormula} → ${effectiveQty !== null ? `${effectiveQty.toLocaleString('vi-VN')} ${item.unit}` : 'Thiếu KL'} × ${isPriceConfirmed ? `${item.unitPriceMillion} tr` : '[Chưa xác nhận ĐG]'} → ${item.wbsCode}`;

  return {
    item,
    derivedQty,
    effectiveQty,
    qtyFormula,
    qtySourceNote,
    hasMissingDesignBasis,
    isPriceConfirmed,
    amountBeforeVatBillion,
    vatBillion,
    amountWithVatBillion,
    traceChain,
  };
}

export function computeCostEstimationSummary(
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[]
): CostEstimationSummary {
  const qtoItems = model.qtoItems ?? [];
  const wbsNodes = model.wbsNodes ?? [];
  const evaluatedLines = qtoItems.map((it) => evaluateQtoLine(it, model, activeBlocks));

  let totalConfirmedBeforeVat = 0;
  let totalConfirmedVat = 0;
  let totalConfirmedWithVat = 0;
  let totalIfSuggestedAppliedWithVat = 0;
  let pendingCount = 0;
  let missingBasisCount = 0;

  const legalAcc: Record<string, number> = {};
  const internalAcc: Record<string, number> = {};
  const fsAcc: Record<string, number> = {};
  const targetAcc = new Map<string, { targetId: string; targetLabel: string; targetType: string; totalGfaOrQty: number; amountWithVat: number; pendingItems: number }>();
  const wbsAcc = new Map<string, { amountWithVat: number; itemCount: number }>();

  for (const ev of evaluatedLines) {
    if (ev.hasMissingDesignBasis) missingBasisCount += 1;
    if (!ev.isPriceConfirmed || ev.item.confirmationStatus === 'pending_confirmation') pendingCount += 1;

    totalConfirmedBeforeVat += ev.amountBeforeVatBillion;
    totalConfirmedVat += ev.vatBillion;
    totalConfirmedWithVat += ev.amountWithVatBillion;

    const unitForSim = ev.isPriceConfirmed ? ev.item.unitPriceMillion ?? 0 : ev.item.suggestedUnitPriceMillion ?? 0;
    const simWithVat =
      ev.item.includeInTmdt && ev.effectiveQty && ev.effectiveQty > 0
        ? ((ev.effectiveQty * unitForSim) / 1000) * (1 + (ev.item.vatRate || 0) / 100)
        : 0;
    totalIfSuggestedAppliedWithVat += simWithVat;

    if (ev.item.includeInTmdt) {
      legalAcc[ev.item.legalCategory] = (legalAcc[ev.item.legalCategory] ?? 0) + ev.amountWithVatBillion;
      internalAcc[ev.item.internalCategory] = (internalAcc[ev.item.internalCategory] ?? 0) + ev.amountWithVatBillion;
      fsAcc[ev.item.fsCategory] = (fsAcc[ev.item.fsCategory] ?? 0) + ev.amountWithVatBillion;
    }

    const tKey = `${ev.item.targetType}:${ev.item.targetId}`;
    const prevT = targetAcc.get(tKey) ?? {
      targetId: ev.item.targetId,
      targetLabel: ev.item.targetLabel,
      targetType: ev.item.targetType,
      totalGfaOrQty: 0,
      amountWithVat: 0,
      pendingItems: 0,
    };
    prevT.amountWithVat += ev.amountWithVatBillion;
    if (ev.item.basisSource.includes('gfa') || ev.item.basisSource === 'basement_area' || ev.item.basisSource === 'site_area') {
      prevT.totalGfaOrQty = Math.max(prevT.totalGfaOrQty, ev.effectiveQty ?? 0);
    }
    if (!ev.isPriceConfirmed) prevT.pendingItems += 1;
    targetAcc.set(tKey, prevT);

    const prevW = wbsAcc.get(ev.item.wbsCode) ?? { amountWithVat: 0, itemCount: 0 };
    prevW.amountWithVat += ev.amountWithVatBillion;
    prevW.itemCount += 1;
    wbsAcc.set(ev.item.wbsCode, prevW);
  }

  const byLegal = (Object.keys(LEGAL_COST_LABELS) as LegalCostCategory[]).map((key) => ({
    key,
    code: LEGAL_COST_LABELS[key].code,
    name: LEGAL_COST_LABELS[key].name,
    color: LEGAL_COST_LABELS[key].color,
    amountWithVat: legalAcc[key] ?? 0,
  }));

  const byInternal = (Object.keys(INTERNAL_COST_LABELS) as InternalCostCategory[]).map((key) => ({
    key,
    code: INTERNAL_COST_LABELS[key].code,
    name: INTERNAL_COST_LABELS[key].name,
    inTmdtDefault: INTERNAL_COST_LABELS[key].inTmdtDefault,
    amountWithVat: internalAcc[key] ?? 0,
  }));

  const byFs = (Object.keys(FS_COST_LABELS) as FsCostCategory[]).map((key) => ({
    key,
    code: FS_COST_LABELS[key].code,
    name: FS_COST_LABELS[key].name,
    note: FS_COST_LABELS[key].note,
    amountWithVat: fsAcc[key] ?? 0,
  }));

  const legalInTmdt = byLegal.reduce((s, r) => s + r.amountWithVat, 0);
  const internalInTmdt = byInternal.filter((r) => r.inTmdtDefault).reduce((s, r) => s + r.amountWithVat, 0);
  const fsInTmdt = byFs
    .filter((r) => ['FS_CAPEX_LAND', 'FS_CAPEX_HARD', 'FS_CAPEX_SOFT', 'FS_CAPEX_CONTINGENCY'].includes(r.key))
    .reduce((s, r) => s + r.amountWithVat, 0);
  const maxDiff = Math.max(
    Math.abs(legalInTmdt - internalInTmdt),
    Math.abs(legalInTmdt - fsInTmdt),
    Math.abs(internalInTmdt - fsInTmdt)
  );

  const byWbs = wbsNodes.map((n) => {
    // Include child WBS totals for level 1/2 rollup
    let sum = 0;
    let cnt = 0;
    wbsAcc.forEach((v, code) => {
      if (code === n.code || (n.code.endsWith('.0') && code.startsWith(n.code.slice(0, 2))) || code.startsWith(`${n.code}.`)) {
        sum += v.amountWithVat;
        cnt += v.itemCount;
      }
    });
    return { wbsCode: n.code, wbsName: n.name, level: n.level, amountWithVat: sum, itemCount: cnt };
  });

  return {
    evaluatedLines,
    totalConfirmedBeforeVat,
    totalConfirmedVat,
    totalConfirmedWithVat,
    totalIfSuggestedAppliedWithVat,
    pendingCount,
    missingBasisCount,
    byLegal,
    byInternal,
    byFs,
    byTarget: Array.from(targetAcc.values()),
    byWbs,
    taxonomyBalanceCheck: {
      legalInTmdt,
      internalInTmdt,
      fsInTmdt,
      isBalanced: maxDiff < 0.001,
      maxDiff,
    },
  };
}

/** Side-by-side comparison: Legacy G8/Product-based TMĐT vs New Block/QTO-based estimation */
export function reconcileTmdtLegacyVsQto(
  legacyResult: FsResult,
  qtoSummary: CostEstimationSummary
): TmdtReconciliationRow[] {
  const rows: TmdtReconciliationRow[] = [];
  const legByGroup: Record<string, number> = {
    G_BT_TDC: legacyResult.costRows.filter((r) => r.item.group === 'land').reduce((s, r) => s + r.baseWithVat, 0),
    G_XD: legacyResult.costRows.filter((r) => r.item.group === 'construction').reduce((s, r) => s + r.baseWithVat, 0),
    G_TB: legacyResult.costRows.filter((r) => r.item.group === 'equipment').reduce((s, r) => s + r.baseWithVat, 0),
    G_QLDA: legacyResult.costRows.filter((r) => r.item.group === 'qlda').reduce((s, r) => s + r.baseWithVat, 0),
    G_TV: legacyResult.costRows.filter((r) => r.item.group === 'consulting').reduce((s, r) => s + r.baseWithVat, 0),
    G_K: legacyResult.costRows.filter((r) => r.item.group === 'other').reduce((s, r) => s + r.baseWithVat, 0),
  };

  for (const key of ['G_BT_TDC', 'G_XD', 'G_TB', 'G_QLDA', 'G_TV', 'G_K'] as LegalCostCategory[]) {
    const leg = legByGroup[key] ?? 0;
    const qto = qtoSummary.byLegal.find((b) => b.key === key)?.amountWithVat ?? 0;
    const delta = qto - leg;
    const isDirectQto = key === 'G_BT_TDC' || key === 'G_XD' || key === 'G_TB';
    const hasPendingForCat = qtoSummary.evaluatedLines.some((l) => l.item.legalCategory === key && !l.isPriceConfirmed);

    rows.push({
      key,
      label: `${LEGAL_COST_LABELS[key].code} — ${LEGAL_COST_LABELS[key].name}`,
      legacyBillion: leg,
      qtoBillion: qto,
      deltaBillion: delta,
      status: !isDirectQto
        ? 'pending'
        : hasPendingForCat && qto === 0
        ? 'pending'
        : Math.abs(delta) <= Math.max(0.5, leg * 0.01)
        ? 'match'
        : 'variance',
      cause: !isDirectQto
        ? 'Nhóm %/tư vấn/QLDA hiện vẫn giữ nguyên công thức định mức gốc (không thay đổi ở GĐ 1).'
        : hasPendingForCat
        ? 'Còn dòng QTO chưa xác nhận đơn giá nên chưa cộng vào tổng QTO đã chốt.'
        : Math.abs(delta) <= Math.max(0.5, leg * 0.01)
        ? 'Khớp tốt giữa dữ liệu cũ và bóc tách QTO theo Block.'
        : 'Khác biệt do GFA tính trực tiếp từ Block vs Sản phẩm hoặc đơn giá CĐT xác nhận khác đơn giá cũ.',
    });
  }

  const legSubtotal = legacyResult.metrics.subtotalBeforeContingencyWithVat;
  rows.push({
    key: 'SUBTOTAL',
    label: 'Cộng chi phí trước DP & IDC (đối chiếu phần trực tiếp QTO + phần mềm gốc)',
    legacyBillion: legSubtotal,
    qtoBillion:
      qtoSummary.totalConfirmedWithVat +
      legByGroup.G_QLDA +
      legByGroup.G_TV +
      legByGroup.G_K,
    deltaBillion:
      qtoSummary.totalConfirmedWithVat +
      legByGroup.G_QLDA +
      legByGroup.G_TV +
      legByGroup.G_K -
      legSubtotal,
    status: qtoSummary.pendingCount > 0 ? 'pending' : 'match',
    cause:
      qtoSummary.pendingCount > 0
        ? `Còn ${qtoSummary.pendingCount} dòng QTO đang chờ xác nhận đơn giá.`
        : 'Đã xác nhận toàn bộ dòng QTO trực tiếp; giữ nguyên phần QLDA/TV/Khác/DP1/DP2/IDC cũ để đối chiếu.',
  });

  rows.push({
    key: 'FULL_LEGACY',
    label: 'TMĐT đầy đủ gốc (gồm DP1 + DP2 + IDC — Financial Model cũ giữ nguyên)',
    legacyBillion: legacyResult.metrics.fullTmdt,
    qtoBillion:
      qtoSummary.totalConfirmedWithVat +
      legByGroup.G_QLDA +
      legByGroup.G_TV +
      legByGroup.G_K +
      legacyResult.metrics.gDp1 +
      legacyResult.metrics.gDp2 +
      legacyResult.metrics.totalIdc,
    deltaBillion:
      qtoSummary.totalConfirmedWithVat +
      legByGroup.G_QLDA +
      legByGroup.G_TV +
      legByGroup.G_K -
      legSubtotal,
    status: qtoSummary.pendingCount > 0 ? 'pending' : 'variance',
    cause: 'Công thức Financial Model & DP1/DP2/IDC cũ được bảo toàn 100% để đối chiếu.',
  });

  return rows;
}

/** Deterministic formula & Block -> QTO -> CostItem -> TMĐT traceability test suite */
export function runCostEstimationFormulaTests(
  model: ProjectModel,
  activeBlocks: BuildingBlockDef[],
  legacyResult: FsResult
): FormulaTestResult[] {
  const planning = computeProjectPlanningSummary(activeBlocks, model.land);
  const qtoSummary = computeCostEstimationSummary(model, activeBlocks);

  const test1Expected = activeBlocks.reduce((s, b) => {
    const bm = computeBlockMetrics(b, model.land, activeBlocks);
    return s + bm.podiumGfaM2 + bm.towerGfaM2;
  }, 0);
  const test1Actual = planning.totalGfaM2;

  const qtoBlockGfa = qtoSummary.evaluatedLines
    .filter((l) => l.item.basisSource === 'block_podium_gfa' || l.item.basisSource === 'block_tower_gfa')
    .reduce((s, l) => s + (l.effectiveQty ?? 0), 0);

  const legSum =
    legacyResult.metrics.gLand +
    legacyResult.metrics.gConstruction +
    legacyResult.metrics.gEquipment +
    legacyResult.metrics.gQlda +
    legacyResult.metrics.gConsulting +
    legacyResult.metrics.gOther;

  return [
    {
      id: 't-block-gfa',
      name: 'Kiểm thử 1: Block → Tổng GFA nổi',
      expected: `${test1Expected.toLocaleString('vi-VN')} m²`,
      actual: `${test1Actual.toLocaleString('vi-VN')} m²`,
      passed: Math.abs(test1Expected - test1Actual) < 1,
      detail: '∑(Tầng đế × DT đế + Tầng tháp × DT tháp) khớp planningSummary.totalGfaM2.',
    },
    {
      id: 't-qto-link',
      name: 'Kiểm thử 2: Liên kết Block → QTO (không mất m²)',
      expected: `${test1Actual.toLocaleString('vi-VN')} m²`,
      actual: `${qtoBlockGfa.toLocaleString('vi-VN')} m²`,
      passed: Math.abs(test1Actual - qtoBlockGfa) < 2,
      detail: 'Tổng khối lượng QTO khối đế + tháp phải bằng đúng tổng GFA nổi các Block.',
    },
    {
      id: 't-tax-balance',
      name: 'Kiểm thử 3: Cân bằng 3 hệ thống phân loại chi phí (Pháp lý = Nội bộ = FS)',
      expected: `${qtoSummary.taxonomyBalanceCheck.legalInTmdt.toFixed(2)} tỷ`,
      actual: `NB: ${qtoSummary.taxonomyBalanceCheck.internalInTmdt.toFixed(2)} · FS: ${qtoSummary.taxonomyBalanceCheck.fsInTmdt.toFixed(2)} tỷ`,
      passed: qtoSummary.taxonomyBalanceCheck.isBalanced,
      detail: 'Không trùng lặp hoặc bỏ sót khoản mục khi ánh xạ giữa 3 hệ thống phân loại.',
    },
    {
      id: 't-legacy-tmdt',
      name: 'Kiểm thử 4: Bảo toàn công thức TMĐT gốc (Legacy G8)',
      expected: `${legacyResult.metrics.subtotalBeforeContingency.toFixed(2)} tỷ`,
      actual: `${legSum.toFixed(2)} tỷ`,
      passed: Math.abs(legacyResult.metrics.subtotalBeforeContingency - legSum) < 0.05,
      detail: 'Tổng 6 nhóm chi phí trước VAT khớp chính xác subtotalBeforeContingency.',
    },
    {
      id: 't-no-silent-price',
      name: 'Kiểm thử 5: Không tự động áp đơn giá chưa xác nhận',
      expected: 'Dòng chưa xác nhận = 0 tỷ trong tổng đã chốt',
      actual: `${qtoSummary.evaluatedLines.filter((l) => !l.isPriceConfirmed).every((l) => l.amountWithVatBillion === 0) ? 'ĐẠT (0 tỷ)' : 'LỖI'}`,
      passed: qtoSummary.evaluatedLines.filter((l) => !l.isPriceConfirmed).every((l) => l.amountWithVatBillion === 0),
      detail: 'Đơn giá tham chiếu chỉ hiển thị gợi ý — chỉ cộng tổng khi người dùng xác nhận.',
    },
  ];
}
