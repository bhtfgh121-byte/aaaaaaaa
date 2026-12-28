import { classifyProjectGroup, interpolateNormDetail } from '../data/vnLegalNorms';
import type {
  ComputedCostRow,
  ComputedScheduleTask,
  CostGroupId,
  CostItem,
  DistributionCurve,
  FsMetrics,
  FsResult,
  InvestmentPhaseId,
  PeriodBucket,
  PeriodGranularity,
  PhaseTiming,
  ProjectModel,
  ScenarioId,
  ScenarioOverrides,
  Surface3DData,
  SurfaceAxisKey,
} from '../types/fs';
import { clamp } from './format';

/** Deterministic seeded PRNG for reproducible random cost allocation */
function seededRandom(seed: number): () => number {
  let s = (Math.floor(seed) || 1) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Generate normalized distribution weights across `count` active period slots */
function buildCurveWeights(curve: DistributionCurve, count: number, seed: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [1];
  const raw: number[] = [];

  if (curve === 'ascending') {
    for (let i = 0; i < count; i++) raw.push(i + 1);
  } else if (curve === 'descending') {
    for (let i = 0; i < count; i++) raw.push(count - i);
  } else if (curve === 'bell') {
    const mu = (count - 1) / 2;
    const sigma = Math.max(0.8, count / 4.2);
    for (let i = 0; i < count; i++) {
      const z = (i - mu) / sigma;
      raw.push(Math.exp(-0.5 * z * z) + 0.08);
    }
  } else if (curve === 'random') {
    const rnd = seededRandom(seed * 997 + count * 13);
    for (let i = 0; i < count; i++) raw.push(0.25 + rnd() * 1.5);
  } else {
    // 'even' or 'manual' default fallback
    for (let i = 0; i < count; i++) raw.push(1);
  }

  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  return raw.map((w) => w / sum);
}

/** Solve IRR using Newton-Raphson + Bisection fallback */
function solvePeriodicIrr(cashFlows: number[]): number | null {
  const hasPos = cashFlows.some((c) => c > 1e-6);
  const hasNeg = cashFlows.some((c) => c < -1e-6);
  if (!hasPos || !hasNeg) return null;

  const npvAt = (r: number) => {
    let sum = 0;
    for (let i = 0; i < cashFlows.length; i++) {
      sum += cashFlows[i] / Math.pow(1 + r, i);
    }
    return sum;
  };

  let rate = 0.04;
  for (let iter = 0; iter < 50; iter++) {
    let f = 0;
    let df = 0;
    for (let i = 0; i < cashFlows.length; i++) {
      const denom = Math.pow(1 + rate, i);
      f += cashFlows[i] / denom;
      if (i > 0) df -= (i * cashFlows[i]) / Math.pow(1 + rate, i + 1);
    }
    if (Math.abs(f) < 1e-6) return rate;
    if (Math.abs(df) < 1e-10) break;
    const next = rate - f / df;
    if (!Number.isFinite(next) || next <= -0.95 || next > 5) break;
    rate = next;
  }

  let low = -0.5;
  let high = 2.5;
  let fLow = npvAt(low);
  let fHigh = npvAt(high);
  if (fLow * fHigh > 0) {
    for (let r = -0.45; r <= 2.5; r += 0.05) {
      const val = npvAt(r);
      if (fLow * val <= 0) {
        high = r;
        fHigh = val;
        break;
      }
    }
  }
  if (fLow * fHigh > 0) return null;

  for (let iter = 0; iter < 70; iter++) {
    const mid = (low + high) / 2;
    const fMid = npvAt(mid);
    if (Math.abs(fMid) < 1e-5) return mid;
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return (low + high) / 2;
}

function annualizePeriodicRate(periodicRate: number | null, periodsPerYear: number): number | null {
  if (periodicRate === null || !Number.isFinite(periodicRate)) return null;
  if (periodicRate <= -0.99) return -99;
  const ann = (Math.pow(1 + periodicRate, periodsPerYear) - 1) * 100;
  if (!Number.isFinite(ann) || ann > 500 || ann < -99) return null;
  return ann;
}

function computeNpv(cashFlows: number[], annualRatePct: number, periodsPerYear: number): number {
  const periodicRate = Math.pow(1 + annualRatePct / 100, 1 / periodsPerYear) - 1;
  let npv = 0;
  for (let i = 0; i < cashFlows.length; i++) {
    npv += cashFlows[i] / Math.pow(1 + periodicRate, i);
  }
  return npv;
}

function computePaybackYears(
  cashFlows: number[],
  annualDiscountPct: number | null,
  periodsPerYear: number
): number | null {
  const periodicDiscount =
    annualDiscountPct !== null
      ? Math.pow(1 + annualDiscountPct / 100, 1 / periodsPerYear) - 1
      : 0;
  let cum = 0;
  let seenNegative = false;
  for (let i = 0; i < cashFlows.length; i++) {
    const cf = cashFlows[i] / Math.pow(1 + periodicDiscount, i);
    const prev = cum;
    cum += cf;
    if (cum < 0) seenNegative = true;
    if (seenNegative && prev < 0 && cum >= 0 && cf > 0) {
      return (i + Math.abs(prev) / cf) / periodsPerYear;
    }
  }
  return null;
}

/**
 * Resolve CPM Schedule across all CostItems supporting FS / SS / FF / SF + lag/lead + dynamic scenario delays
 */
function resolveCpmSchedule(
  items: CostItem[],
  scenario: ScenarioOverrides
): Map<string, { start: number; end: number; duration: number }> {
  const resolved = new Map<string, { start: number; end: number; duration: number }>();
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const visiting = new Set<string>();

  const compute = (id: string): { start: number; end: number; duration: number } => {
    const hit = resolved.get(id);
    if (hit) return hit;

    const item = itemMap.get(id);
    if (!item) return { start: 0, end: 6, duration: 6 };

    // Prevent circular dependency infinite loop
    if (visiting.has(id)) {
      const dur = Math.max(1, item.schedule.durationMonths);
      return { start: Math.max(0, item.schedule.startMonth), end: Math.max(1, item.schedule.startMonth + dur), duration: dur };
    }
    visiting.add(id);

    const sc = item.schedule;
    let extraDuration = 0;
    let extraShift = 0;
    if (sc.phaseId === 'prep') extraShift += Math.round(scenario.prepDelayMonths || 0);
    if (item.group === 'construction' || item.group === 'equipment') {
      extraDuration += Math.round(scenario.execDelayMonths || 0);
    }

    const duration = Math.max(1, sc.durationMonths + extraDuration);
    let start = Math.max(0, sc.startMonth + extraShift);

    if (sc.predecessorId && sc.predecessorId !== id && itemMap.has(sc.predecessorId)) {
      const pred = compute(sc.predecessorId);
      const lag = sc.lagMonths || 0;
      switch (sc.linkType) {
        case 'FS':
          start = Math.max(0, pred.end + lag);
          break;
        case 'SS':
          start = Math.max(0, pred.start + lag);
          break;
        case 'FF':
          start = Math.max(0, pred.end + lag - duration);
          break;
        case 'SF':
          start = Math.max(0, pred.start + lag - duration);
          break;
      }
    }

    const end = start + duration;
    const out = { start, end, duration };
    resolved.set(id, out);
    visiting.delete(id);
    return out;
  };

  for (const it of items) {
    compute(it.id);
  }
  return resolved;
}

export function buildEffectivePhases(
  basePhases: PhaseTiming[],
  cpmMap: Map<string, { start: number; end: number; duration: number }>,
  scenario: ScenarioOverrides
): PhaseTiming[] {
  const prepDelay = Math.round(scenario.prepDelayMonths || 0);
  const execDelay = Math.round(scenario.execDelayMonths || 0);

  // Derive actual max end from CPM execution items if present
  const maxCpmEnd = Array.from(cpmMap.values()).reduce((m, v) => Math.max(m, v.end), 0);
  const baseHandover = basePhases.find((p) => p.id === 'handover');
  const handoverBaseStart = baseHandover ? baseHandover.startMonth + prepDelay + execDelay : 36;
  const actualHandoverStart = Math.max(handoverBaseStart, maxCpmEnd - 3);

  return basePhases.map((p) => {
    if (p.id === 'prep') {
      return { ...p, durationMonths: Math.max(3, p.durationMonths + prepDelay) };
    }
    if (p.id === 'exec') {
      return {
        ...p,
        startMonth: Math.max(0, p.startMonth + prepDelay),
        durationMonths: Math.max(6, p.durationMonths + execDelay),
      };
    }
    if (p.id === 'handover') {
      return { ...p, startMonth: Math.max(6, actualHandoverStart) };
    }
    // ops
    const hoDur = baseHandover?.durationMonths ?? 6;
    return { ...p, startMonth: Math.max(12, actualHandoverStart + hoDur) };
  });
}

function formatPeriodLabel(
  startMonthOffset: number,
  granularity: PeriodGranularity,
  projectStartYear: number,
  projectStartQuarter: number
): { label: string; shortLabel: string; yearOffset: number } {
  const baseMonthIdx = (projectStartQuarter - 1) * 3 + startMonthOffset;
  const calYear = projectStartYear + Math.floor(baseMonthIdx / 12);
  const calMonth = (baseMonthIdx % 12) + 1;
  const calQuarter = Math.floor((calMonth - 1) / 3) + 1;
  const yy = String(calYear).slice(-2);
  const yearOffset = Math.floor(startMonthOffset / 12);

  if (granularity === 'day') {
    const dayOffset = Math.round((startMonthOffset % 1) * 30);
    const dNum = dayOffset === 0 ? 1 : 16;
    const mInt = Math.floor(baseMonthIdx);
    const cy = projectStartYear + Math.floor(mInt / 12);
    const cm = (mInt % 12) + 1;
    const cYy = String(cy).slice(-2);
    return {
      label: `N${dNum}/T${cm}/${cYy}`,
      shortLabel: `${dNum}/${cm}`,
      yearOffset: Math.floor(Math.floor(startMonthOffset) / 12),
    };
  }
  if (granularity === 'month') {
    return { label: `T${calMonth}/${yy}`, shortLabel: `T${calMonth}/${yy}`, yearOffset };
  }
  if (granularity === 'quarter') {
    return { label: `Q${calQuarter}/${yy}`, shortLabel: `Q${calQuarter}/${yy}`, yearOffset };
  }
  return { label: `Năm ${calYear}`, shortLabel: `${calYear}`, yearOffset };
}

function getDominantPhase(startM: number, endM: number, phases: PhaseTiming[]): InvestmentPhaseId {
  let bestId: InvestmentPhaseId = 'prep';
  let bestOverlap = -1;
  const rank: Record<InvestmentPhaseId, number> = { exec: 4, handover: 3, ops: 2, prep: 1 };
  const ordered = [...phases].sort((a, b) => rank[b.id] - rank[a.id]);
  for (const p of ordered) {
    const pEnd = p.startMonth + p.durationMonths;
    const overlap = Math.min(endM, pEnd) - Math.max(startM, p.startMonth);
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestId = p.id;
    }
  }
  return bestId;
}

/** Allocate netFundingNeed across 3 sources [Equity, Debt, Customer] per chosen combination */
function allocateFundingByCombo(
  comboId: ProjectModel['capital']['comboId'],
  netNeedBeforeCust: number,
  custInPeriod: number,
  equityRemaining: number,
  debtRoomRemaining: number,
  equityTargetRatio: number,
  debtTargetRatio: number
): { eq: number; debt: number; custUsed: number } {
  if (netNeedBeforeCust <= 0) return { eq: 0, debt: 0, custUsed: 0 };

  let rem = netNeedBeforeCust;
  let eq = 0;
  let debt = 0;
  let custUsed = 0;

  const takeC = () => {
    const u = Math.min(rem, custInPeriod - custUsed);
    custUsed += u;
    rem -= u;
  };
  const takeE = () => {
    const u = Math.min(rem, equityRemaining - eq);
    eq += u;
    rem -= u;
  };
  const takeD = () => {
    const u = Math.min(rem, debtRoomRemaining - debt);
    debt += u;
    rem -= u;
  };

  switch (comboId) {
    case 'OPTIMAL_IDC':
    case 'C_E_D':
      takeC();
      takeE();
      takeD();
      break;
    case 'E_D_C':
      takeE();
      takeD();
      takeC();
      break;
    case 'E_C_D':
      takeE();
      takeC();
      takeD();
      break;
    case 'C_D_E':
      takeC();
      takeD();
      takeE();
      break;
    case 'D_E_C':
      takeD();
      takeE();
      takeC();
      break;
    case 'D_C_E':
      takeD();
      takeC();
      takeE();
      break;
    case 'C_ED_PAR': {
      takeC();
      const edSum = Math.max(0.05, equityTargetRatio + debtTargetRatio);
      const eWant = rem * (equityTargetRatio / edSum);
      const eUse = Math.min(eWant, equityRemaining - eq);
      eq += eUse;
      rem -= eUse;
      takeD();
      takeE();
      break;
    }
    case 'ALL_PAR': {
      const custMaxRatio = custInPeriod > 0 ? 0.35 : 0;
      const cWant = rem * custMaxRatio;
      const cUse = Math.min(cWant, custInPeriod);
      custUsed += cUse;
      rem -= cUse;
      const edSum = Math.max(0.05, equityTargetRatio + debtTargetRatio);
      const eWant = rem * (equityTargetRatio / edSum);
      const eUse = Math.min(eWant, equityRemaining - eq);
      eq += eUse;
      rem -= eUse;
      takeD();
      takeC();
      takeE();
      break;
    }
  }

  // Fallback: bất kỳ phần thiếu vượt trần vẫn phải bù bằng vốn chủ để đảm bảo cân đối
  if (rem > 1e-6) {
    eq += rem;
  }

  return { eq, debt, custUsed };
}

export function calculateFsModel(
  model: ProjectModel,
  granularity: PeriodGranularity,
  scenarioOverride?: ScenarioOverrides
): FsResult {
  const scenario = scenarioOverride ?? model.scenarios[model.activeScenarioId] ?? model.scenarios.base;

  // 1. Giải tiến độ CPM động (liên kết FS/SS/FF/SF + trễ/sớm + lệch kịch bản)
  const cpmMap = resolveCpmSchedule(model.costItems, scenario);
  const phasesEffective = buildEffectivePhases(model.phases, cpmMap, scenario);

  const monthsPerPeriod =
    granularity === 'day' ? 0.5 : granularity === 'month' ? 1 : granularity === 'quarter' ? 3 : 12;
  const periodsPerYear = 12 / monthsPerPeriod;

  const maxTaskEnd = Array.from(cpmMap.values()).reduce((m, v) => Math.max(m, v.end), 0);
  const totalDurationMonths = Math.max(
    ...phasesEffective.map((p) => p.startMonth + p.durationMonths),
    maxTaskEnd + 18,
    36
  );
  const periodCount = Math.min(180, Math.ceil(totalDurationMonths / monthsPerPeriod));

  // 2. Hệ số biến động chi phí theo nhóm từ kịch bản động
  const landMult = 1 + (scenario.landCostDeltaPct || 0) / 100;
  const buildMult = 1 + (scenario.buildCostDeltaPct || 0) / 100;
  const equipMult = 1 + (scenario.equipCostDeltaPct ?? scenario.buildCostDeltaPct ?? 0) / 100;
  const softMult = 1 + (scenario.softCostDeltaPct || 0) / 100;
  const priceMult = 1 + (scenario.salePriceDeltaPct || 0) / 100;
  const absDelta = scenario.absorptionDeltaPct || 0;

  // Tính chi phí đất từ bảng mục 01
  const totalLandFromDesign =
    model.land.landCostMode === 'lump_sum'
      ? model.land.lumpSumLandBillion
      : (model.land.siteAreaM2 *
          (model.land.landUseFeePerM2 + model.land.compensationPerM2 + (model.land.resettlementPerM2 || 0))) /
          1000 +
        model.land.otherLandCostBillion;

  const totalBasementCost = (model.land.basementAreaM2 * model.land.basementUnitCost) / 1000;
  const totalProductBuild = model.products.reduce((s, p) => s + (p.areaM2 * p.unitBuildCost) / 1000, 0);
  const totalBuildFromDesign = totalProductBuild + totalBasementCost;
  const totalEquipFromDesign = model.products.reduce((s, p) => s + (p.areaM2 * p.unitEquipmentCost) / 1000, 0);

  const totalGfaM2 =
    model.products.reduce((s, p) => s + p.areaM2, 0) + (model.land.basementAreaM2 || 0);
  const totalSellableAreaM2 = model.products.reduce(
    (s, p) => s + p.areaM2 * (p.sellableRatio / 100),
    0
  );
  const totalUnits = model.products.reduce((s, p) => {
    const sellable = p.areaM2 * (p.sellableRatio / 100);
    return s + (p.avgUnitAreaM2 > 0 ? Math.round(sellable / p.avgUnitAreaM2) : 0);
  }, 0);

  // Pass 1: Tính giá trị cơ sở của Land, XD, TB trước để làm mẫu số nội suy TT12 / % cơ sở
  const evalGroupMult = (g: CostGroupId) => {
    if (g === 'land') return landMult;
    if (g === 'construction') return buildMult;
    if (g === 'equipment') return equipMult;
    return softMult;
  };

  let gLandRef = totalLandFromDesign * landMult;
  let gXdRef = totalBuildFromDesign * buildMult;
  let gTbRef = totalEquipFromDesign * equipMult;

  const evalDirectItemValue = (item: CostItem): { value: number; formula: string } => {
    const mult = evalGroupMult(item.group);
    if (item.calcMethod === 'design_qty') {
      if (item.normKey === 'land_total') {
        return {
          value: totalLandFromDesign * mult,
          formula:
            model.land.landCostMode === 'lump_sum'
              ? `Trọn gói đất = ${totalLandFromDesign.toFixed(1)} tỷ`
              : `${model.land.siteAreaM2.toLocaleString('vi-VN')} m² × ĐG đất + Khác`,
        };
      }
      if (item.normKey === 'design_product') {
        return {
          value: totalBuildFromDesign * mult,
          formula: `Σ(Diện tích sàn SP × ĐG XD) + Sàn hầm × ĐG hầm`,
        };
      }
      if (item.normKey === 'equip_product') {
        return {
          value: totalEquipFromDesign * mult,
          formula: `Σ(Diện tích sàn SP × ĐG thiết bị)`,
        };
      }
      const q = item.qty ?? 0;
      const u = item.unitPriceMillion ?? 0;
      const val = ((q * u) / 1000) * mult;
      return {
        value: val,
        formula: `${q.toLocaleString('vi-VN')} × ${u} tr ÷ 1.000`,
      };
    }

    if (item.calcMethod === 'investment_rate') {
      const q = item.qty ?? totalGfaM2;
      const rate = item.investmentRateMillion ?? 11.5;
      const kRegion = item.regionFactor ?? 1.0;
      const kScale = item.scaleFactor ?? 1.0;
      const val = ((q * rate * kRegion * kScale) / 1000) * mult;
      return {
        value: val,
        formula: `${q.toLocaleString('vi-VN')} m² × ${rate} tr × K_kv(${kRegion}) × K_tđ(${kScale})`,
      };
    }

    if (item.calcMethod === 'similar_project') {
      const base = item.similarCostBillion ?? item.manualBaseValue;
      const kScale = item.scaleFactor ?? 1.0;
      const kRegion = item.regionFactor ?? 1.0;
      const idxF = item.priceIndexFactor ?? 1.0;
      return {
        value: base * kScale * kRegion * idxF * mult,
        formula: `${base.toFixed(1)} × K_qm(${kScale}) × K_kv(${kRegion}) × I_giá(${idxF})`,
      };
    }

    return {
      value: item.manualBaseValue * mult,
      formula: `Trọn gói / Báo giá = ${item.manualBaseValue.toFixed(2)} tỷ`,
    };
  };

  // Update reference totals from items in land/xd/tb groups
  const sumRefByGroup = (g: CostGroupId) =>
    model.costItems
      .filter((c) => c.group === g && c.calcMethod !== 'norm_tt12' && c.calcMethod !== 'percent_base')
      .reduce((s, c) => s + evalDirectItemValue(c).value, 0);

  const lSum = sumRefByGroup('land');
  const xSum = sumRefByGroup('construction');
  const tSum = sumRefByGroup('equipment');
  if (lSum > 0) gLandRef = lSum;
  if (xSum > 0) gXdRef = xSum;
  if (tSum > 0) gTbRef = tSum;
  const gXdTbRef = gXdRef + gTbRef;
  const subtotalRef = gLandRef + gXdRef + gTbRef;

  // 3. Pass 2: Tính đầy đủ tất cả khoản mục (bao gồm nội suy TT12 & % cơ sở)
  const costRowsBase = model.costItems.map((item) => {
    let baseBeforeVat = 0;
    let normPercent: number | undefined;
    let formulaText = '';
    let normDetails: string | undefined;

    if (item.calcMethod === 'norm_tt12' && item.normKey && !['land_total', 'design_product', 'equip_product'].includes(item.normKey)) {
      const isXdOnly =
        item.normKey === 'design_2step' ||
        item.normKey === 'design_verify' ||
        item.normKey === 'boq_verify' ||
        item.normKey === 'supervision' ||
        item.normKey === 'survey_geotech';
      const baseRef = isXdOnly ? gXdRef : gXdTbRef;
      const baseLabel = isXdOnly ? 'G_XD' : '(G_XD + G_TB)';
      const customRates = model.customNormRates?.[item.normKey]?.[model.category];
      const detail = interpolateNormDetail(item.normKey, model.category, baseRef, customRates);
      normPercent = detail.rate;
      baseBeforeVat = ((baseRef * normPercent) / 100) * softMult;
      formulaText = `${detail.rate.toFixed(3)}% × ${baseLabel} (${baseRef.toFixed(1)} tỷ)${customRates ? ' [Tùy chỉnh]' : ''}`;
      normDetails = `Nội suy giữa G_b=${detail.gb} tỷ (N_b=${detail.nb}%) và G_a=${detail.ga} tỷ (N_a=${detail.na}%)`;
    } else if (item.calcMethod === 'percent_base') {
      const target = item.percentBaseTarget ?? 'G_XD_TB';
      const pct = item.percentRate ?? 2.0;
      const baseRef =
        target === 'G_XD'
          ? gXdRef
          : target === 'G_TB'
          ? gTbRef
          : target === 'G_LAND'
          ? gLandRef
          : target === 'SUBTOTAL'
          ? subtotalRef
          : gXdTbRef;
      normPercent = pct;
      baseBeforeVat = ((baseRef * pct) / 100) * evalGroupMult(item.group);
      formulaText = `${pct.toFixed(2)}% × ${target} (${baseRef.toFixed(1)} tỷ)`;
    } else {
      const d = evalDirectItemValue(item);
      baseBeforeVat = d.value;
      formulaText = d.formula;
    }

    const vatAmount = (baseBeforeVat * item.vatRate) / 100;
    const baseWithVat = baseBeforeVat + vatAmount;
    const sched = cpmMap.get(item.id) ?? {
      start: item.schedule.startMonth,
      end: item.schedule.startMonth + item.schedule.durationMonths,
      duration: item.schedule.durationMonths,
    };

    return { item, baseBeforeVat, normPercent, formulaText, normDetails, vatAmount, baseWithVat, sched };
  });

  // 4. Khởi tạo các kỳ (Tháng / Quý / Năm)
  const periodsMeta = Array.from({ length: periodCount }, (_, idx) => {
    const startMonth = idx * monthsPerPeriod;
    const endMonth = Math.min(totalDurationMonths, startMonth + monthsPerPeriod);
    const { label, shortLabel, yearOffset } = formatPeriodLabel(
      startMonth,
      granularity,
      model.startYear,
      model.startQuarter
    );
    return {
      index: idx,
      key: `${granularity[0]}-${idx}`,
      label,
      shortLabel,
      startMonth,
      endMonth,
      durationMonths: Math.max(1, endMonth - startMonth),
      dominantPhase: getDominantPhase(startMonth, endMonth, phasesEffective),
      yearOffset,
    };
  });

  // 5. Phân bổ chi phí từng khoản mục vào từng kỳ theo Đường cong + CÂN ĐỐI TỰ ĐỘNG khi ghi đè thủ công
  const costMatrixBase: Record<string, number[]> = {};
  const overrideOverflowItems: Array<{ itemId: string; code: string; manualSum: number; budget: number }> = [];

  for (const row of costRowsBase) {
    const arr = new Array(periodCount).fill(0);
    const manualMap = model.manualPeriodOverrides[row.item.id] ?? {};
    const activeIndices: number[] = [];
    const overlaps: number[] = [];

    for (let i = 0; i < periodCount; i++) {
      const pm = periodsMeta[i];
      const ov = Math.min(pm.endMonth, row.sched.end) - Math.max(pm.startMonth, row.sched.start);
      if (ov > 0) {
        activeIndices.push(i);
        overlaps.push(ov);
      }
    }

    // Separate manually pinned cells from unpinned active cells
    const pinnedIndices = new Set<number>();
    let pinnedSum = 0;
    for (let i = 0; i < periodCount; i++) {
      const pk = periodsMeta[i].key;
      if (manualMap[pk] !== undefined && Number.isFinite(manualMap[pk])) {
        const v = Math.max(0, manualMap[pk]);
        arr[i] = v;
        pinnedIndices.add(i);
        pinnedSum += v;
      }
    }

    if (pinnedSum > row.baseWithVat + 0.05) {
      overrideOverflowItems.push({
        itemId: row.item.id,
        code: row.item.code,
        manualSum: pinnedSum,
        budget: row.baseWithVat,
      });
    }

    const remainingBudget = Math.max(0, row.baseWithVat - pinnedSum);
    const unpinnedActive: number[] = [];
    const unpinnedOverlaps: number[] = [];
    for (let k = 0; k < activeIndices.length; k++) {
      if (!pinnedIndices.has(activeIndices[k])) {
        unpinnedActive.push(activeIndices[k]);
        unpinnedOverlaps.push(overlaps[k]);
      }
    }

    if (unpinnedActive.length > 0 && remainingBudget > 0) {
      const shapeWeights = buildCurveWeights(
        row.item.schedule.curve,
        unpinnedActive.length,
        row.item.schedule.randomSeed || 1
      );
      const combined = shapeWeights.map((sw, idx) => sw * unpinnedOverlaps[idx]);
      const sumComb = combined.reduce((a, b) => a + b, 0) || 1;
      for (let k = 0; k < unpinnedActive.length; k++) {
        arr[unpinnedActive[k]] = remainingBudget * (combined[k] / sumComb);
      }
    } else if (pinnedIndices.size === 0 && activeIndices.length === 0 && row.baseWithVat > 0 && periodCount > 0) {
      arr[0] = row.baseWithVat;
    }

    costMatrixBase[row.item.id] = arr;
  }

  // 6. Tính toán Hệ số Trượt giá (4 phương pháp)
  const avgRate = Math.max(0, model.escalation.avgAnnualIndexPct + (scenario.escalationDeltaPct || 0));
  const deltaI = Math.max(0, model.escalation.indexDeltaPct);
  const maxYearIdx = Math.max(...periodsMeta.map((p) => p.yearOffset), 0);

  const yearlyEscalationFactors: FsResult['yearlyEscalationFactors'] = [];
  let cumFactor = 1;
  for (let y = 0; y <= maxYearIdx; y++) {
    let rateForYear = avgRate;
    if (model.escalation.method === 'avg_index') {
      rateForYear = avgRate + (y > 0 ? deltaI : 0);
      cumFactor = Math.pow(1 + rateForYear / 100, y);
    } else if (model.escalation.method === 'yearly_index') {
      rateForYear = Math.max(0, (model.escalation.yearlyIndicesPct[y] ?? avgRate) + (scenario.escalationDeltaPct || 0));
      cumFactor = y === 0 ? 1 + (rateForYear / 100) * 0.25 : cumFactor * (1 + rateForYear / 100);
    } else {
      rateForYear = avgRate;
      cumFactor = Math.pow(1 + rateForYear / 100, y + 0.5);
    }
    yearlyEscalationFactors.push({
      yearIndex: y,
      yearLabel: `Năm ${model.startYear + y}`,
      ratePct: Number(rateForYear.toFixed(2)),
      cumulativeFactor: Number(cumFactor.toFixed(4)),
    });
  }

  const escFactorFor = (pm: (typeof periodsMeta)[number], group: CostGroupId): number => {
    const midYear = (pm.startMonth + pm.endMonth) / 24;
    if (model.escalation.method === 'avg_index') {
      const r = (avgRate + (midYear > 0.75 ? deltaI : 0)) / 100;
      return Math.max(0, Math.pow(1 + r, Math.max(0, midYear - 0.5)) - 1);
    }
    if (model.escalation.method === 'yearly_index') {
      const yf = yearlyEscalationFactors[pm.yearOffset]?.cumulativeFactor ?? 1;
      return Math.max(0, yf - 1);
    }
    if (model.escalation.method === 'by_group') {
      const gRate =
        group === 'land'
          ? avgRate
          : Math.max(0, (model.escalation.groupIndicesPct?.[group] ?? avgRate) + (scenario.escalationDeltaPct || 0));
      return Math.max(0, Math.pow(1 + gRate / 100, midYear) - 1);
    }
    return Math.max(0, Math.pow(1 + avgRate / 100, midYear) - 1);
  };

  // 7. Tổng hợp TMĐT từng dòng & lịch CPM output
  const dp1Pct = Math.max(0, model.escalation.contingencyQtyPct) / 100;
  const costRows: ComputedCostRow[] = [];
  const costMatrixFinal: Record<string, number[]> = {};
  const maxEndForCritical = Math.max(...costRowsBase.map((r) => r.sched.end), 1);

  const scheduleTasks: ComputedScheduleTask[] = costRowsBase.map((row) => ({
    itemId: row.item.id,
    code: row.item.code,
    name: row.item.name,
    group: row.item.group,
    phaseId: row.item.schedule.phaseId,
    startMonth: row.sched.start,
    endMonth: row.sched.end,
    durationMonths: row.sched.duration,
    predecessorId: row.item.schedule.predecessorId,
    linkType: row.item.schedule.linkType,
    lagMonths: row.item.schedule.lagMonths,
    curve: row.item.schedule.curve,
    totalWithVat: row.baseWithVat,
    isCritical: row.sched.end >= maxEndForCritical - 2,
  }));

  for (const row of costRowsBase) {
    const arr = costMatrixBase[row.item.id];
    costMatrixFinal[row.item.id] = arr;
    let totalEsc = 0;
    let sumWithVat = 0;
    const phaseAmounts: Record<InvestmentPhaseId, number> = { prep: 0, exec: 0, handover: 0, ops: 0 };

    for (let i = 0; i < periodCount; i++) {
      const val = arr[i];
      sumWithVat += val;
      phaseAmounts[periodsMeta[i].dominantPhase] += val;
      const isLand = row.item.group === 'land';
      const applyEsc = isLand ? model.escalation.applyToLand : true;
      const ef = applyEsc ? escFactorFor(periodsMeta[i], row.item.group) : 0;
      totalEsc += val * (model.escalation.applyToContingency && !isLand ? 1 + dp1Pct : 1) * ef;
    }

    const effBeforeVat = sumWithVat / (1 + row.item.vatRate / 100);
    costRows.push({
      item: row.item,
      baseBeforeVat: effBeforeVat,
      normPercent: row.normPercent,
      formulaText: row.formulaText,
      normDetails: row.normDetails,
      vatAmount: sumWithVat - effBeforeVat,
      baseWithVat: sumWithVat,
      phaseAmounts,
      escalationAmount: totalEsc,
      totalWithEscalationAndVat: sumWithVat + totalEsc,
      effectiveStartMonth: row.sched.start,
      effectiveEndMonth: row.sched.end,
    });
  }

  const sumGroup = (grp: CostGroupId) =>
    costRows.filter((r) => r.item.group === grp).reduce((s, r) => s + r.baseBeforeVat, 0);

  const gLand = sumGroup('land');
  const gConstruction = sumGroup('construction');
  const gEquipment = sumGroup('equipment');
  const gQlda = sumGroup('qlda');
  const gConsulting = sumGroup('consulting');
  const gOther = sumGroup('other');
  const subtotalBeforeContingency = gLand + gConstruction + gEquipment + gQlda + gConsulting + gOther;
  const subtotalVat = costRows.reduce((s, r) => s + r.vatAmount, 0);
  const subtotalBeforeContingencyWithVat = subtotalBeforeContingency + subtotalVat;

  const totalDp2All = costRows.reduce((s, r) => s + r.escalationAmount, 0);
  const totalDp1All = (subtotalBeforeContingencyWithVat - gLand) * dp1Pct;
  const prelimTmdtEst = subtotalBeforeContingencyWithVat + totalDp1All + totalDp2All;

  // 8. Tính Giá bán Hòa vốn & Xác định Doanh thu theo 4 chế độ định giá
  const hasDetailedMkt =
    model.opex.mktAdsDigitalPct !== undefined ||
    model.opex.mktEventLaunchPct !== undefined ||
    model.opex.mktModelHousePct !== undefined ||
    model.opex.mktBonusKpiPct !== undefined;
  const effSalesMktRatePct = hasDetailedMkt
    ? (model.opex.mktAdsDigitalPct ?? 0) +
      (model.opex.mktEventLaunchPct ?? 0) +
      (model.opex.mktModelHousePct ?? 0) +
      (model.opex.mktBonusKpiPct ?? 0)
    : model.opex.salesMarketingPct;

  const hasDetailedWar =
    model.opex.warrantyDefectPct !== undefined ||
    model.opex.maintenanceFundPct !== undefined ||
    model.opex.handoverOpsCertPct !== undefined;
  const effWarrantyRatePct = hasDetailedWar
    ? (model.opex.warrantyDefectPct ?? 0) +
      (model.opex.maintenanceFundPct ?? 0) +
      (model.opex.handoverOpsCertPct ?? 0)
    : model.opex.warrantyMaintenancePct;

  const salesMktPctEff =
    model.opex.salesMktMode === 'pct_revenue'
      ? (effSalesMktRatePct + model.opex.brokeragePct + model.opex.discountPct) / 100
      : (model.opex.brokeragePct + model.opex.discountPct) / 100;
  const gaPctEff = model.opex.gaMode === 'pct_revenue' ? model.opex.gaPct / 100 : 0;
  const warPctEff = model.opex.warrantyMode === 'pct_revenue' ? effWarrantyRatePct / 100 : 0;

  const fixedOpexApprox =
    (model.opex.salesMktMode === 'lump_sum'
      ? model.opex.salesMarketingLumpSum
      : model.opex.salesMktMode === 'pct_tmdt'
      ? prelimTmdtEst * (effSalesMktRatePct / 100)
      : 0) +
    (model.opex.gaMode === 'lump_sum'
      ? model.opex.gaLumpSum
      : model.opex.gaMode === 'pct_tmdt'
      ? prelimTmdtEst * (model.opex.gaPct / 100)
      : 0) +
    (model.opex.warrantyMode === 'lump_sum'
      ? model.opex.warrantyLumpSum
      : model.opex.warrantyMode === 'pct_tmdt'
      ? prelimTmdtEst * (effWarrantyRatePct / 100)
      : 0);

  const avgAbsRatio =
    totalSellableAreaM2 > 0
      ? model.products.reduce(
          (s, p) => s + p.areaM2 * (p.sellableRatio / 100) * clamp(p.absorptionRate + absDelta, 20, 100),
          0
        ) /
        totalSellableAreaM2 /
        100
      : 0.95;

  const effectiveSoldAreaM2 = Math.max(1, totalSellableAreaM2 * avgAbsRatio);
  const interestEstForBreakeven =
    prelimTmdtEst *
    clamp((model.capital.maxDebtRatioPct + scenario.debtRatioDeltaPct) / 100, 0, 0.85) *
    ((model.capital.debtInterestRatePct + scenario.interestRateDeltaPct) / 100) *
    1.6;
  const denomFactor = Math.max(0.25, 1 - salesMktPctEff - gaPctEff - warPctEff);
  const breakevenRevRequired = (prelimTmdtEst + fixedOpexApprox + interestEstForBreakeven) / denomFactor;
  const breakevenPriceNoVatMillion = (breakevenRevRequired * 1000) / effectiveSoldAreaM2;
  const breakevenPriceWithVatMillion = breakevenPriceNoVatMillion * (1 + model.opex.vatOnSalesPct / 100);

  let grossPotentialRevenue = 0;
  if (model.capital.pricingMode === 'breakeven_markup') {
    const markup = 1 + (model.capital.targetNetMarginPct || 20) / 100;
    grossPotentialRevenue = breakevenRevRequired * markup * priceMult;
  } else if (model.capital.pricingMode === 'market_benchmark') {
    grossPotentialRevenue =
      ((effectiveSoldAreaM2 * (model.capital.marketBenchmarkPrice || 60) * priceMult) / 1000);
  } else if (model.capital.pricingMode === 'lump_sum_target') {
    grossPotentialRevenue = (model.capital.lumpSumTargetRevenue || breakevenRevRequired * 1.2) * priceMult;
  } else {
    grossPotentialRevenue = model.products.reduce((s, p) => {
      const sellable = p.areaM2 * (p.sellableRatio / 100);
      const abs = clamp(p.absorptionRate + absDelta, 10, 100) / 100;
      return s + ((sellable * p.unitSalePrice * priceMult) / 1000) * abs;
    }, 0);
  }

  const effectiveAvgSalePriceMillion = (grossPotentialRevenue * 1000) / effectiveSoldAreaM2;

  // 9. Lịch thu tiền khách hàng (hỗ trợ nhóm số lượng SP tùy chọn & tiến độ riêng theo sản phẩm)
  const rawProdRevs = model.products.map((p) => {
    const sellable = p.areaM2 * (p.sellableRatio / 100);
    const abs = clamp(p.absorptionRate + absDelta, 10, 100) / 100;
    return { productId: p.id, rawRev: ((sellable * p.unitSalePrice * priceMult) / 1000) * abs };
  });
  const totalRawProdRev = rawProdRevs.reduce((s, r) => s + r.rawRev, 0) || 1;

  const customGroups = model.capital.salesPaymentGroups;
  const productSchedules =
    customGroups && customGroups.length > 0
      ? (() => {
          const out: Array<{ productId: string; revAlloc: number; execRatio: number; hoRatio: number; opsRatio: number }> = [];
          const byProd = new Map<string, typeof customGroups>();
          for (const g of customGroups) {
            const arr = byProd.get(g.productId) ?? [];
            arr.push(g);
            byProd.set(g.productId, arr);
          }
          model.products.forEach((p, idx) => {
            const revAllocProd = grossPotentialRevenue * (rawProdRevs[idx].rawRev / totalRawProdRev);
            const gList = byProd.get(p.id);
            if (gList && gList.length > 0) {
              const unitTotal = gList.reduce((s, g) => s + Math.max(0, g.unitCount), 0);
              for (const g of gList) {
                const share = unitTotal > 0 ? Math.max(0, g.unitCount) / unitTotal : 1 / gList.length;
                const list = g.installments?.length ? g.installments : model.capital.installments;
                const sum = list.reduce((s, it) => s + it.pct, 0) || 100;
                const execRatio = list.filter((it) => it.phase === 'during_exec').reduce((s, it) => s + it.pct, 0) / sum;
                const hoRatio = list.filter((it) => it.phase === 'handover').reduce((s, it) => s + it.pct, 0) / sum;
                const opsRatio = Math.max(0, 1 - execRatio - hoRatio);
                out.push({ productId: p.id, revAlloc: revAllocProd * share, execRatio, hoRatio, opsRatio });
              }
            } else {
              const plan = model.capital.productPaymentPlans?.[p.id];
              const list = plan?.installments?.length ? plan.installments : model.capital.installments;
              const sum = list.reduce((s, it) => s + it.pct, 0) || 100;
              const execRatio = list.filter((it) => it.phase === 'during_exec').reduce((s, it) => s + it.pct, 0) / sum;
              const hoRatio = list.filter((it) => it.phase === 'handover').reduce((s, it) => s + it.pct, 0) / sum;
              const opsRatio = Math.max(0, 1 - execRatio - hoRatio);
              out.push({ productId: p.id, revAlloc: revAllocProd, execRatio, hoRatio, opsRatio });
            }
          });
          return out;
        })()
      : model.products.map((p, idx) => {
          const plan = model.capital.productPaymentPlans?.[p.id];
          const list = plan?.installments?.length ? plan.installments : model.capital.installments;
          const sum = list.reduce((s, it) => s + it.pct, 0) || 100;
          const execRatio = list.filter((it) => it.phase === 'during_exec').reduce((s, it) => s + it.pct, 0) / sum;
          const hoRatio = list.filter((it) => it.phase === 'handover').reduce((s, it) => s + it.pct, 0) / sum;
          const opsRatio = Math.max(0, 1 - execRatio - hoRatio);
          const revShare = rawProdRevs[idx].rawRev / totalRawProdRev;
          return { productId: p.id, revAlloc: grossPotentialRevenue * revShare, execRatio, hoRatio, opsRatio };
        });

  const execPhase = phasesEffective.find((p) => p.id === 'exec')!;
  const handoverPhase = phasesEffective.find((p) => p.id === 'handover')!;
  const opsPhase = phasesEffective.find((p) => p.id === 'ops')!;

  const salesStartMonth = clamp(
    execPhase.startMonth + model.capital.salesStartOffsetMonths + (scenario.salesDelayMonths || 0),
    0,
    Math.max(0, totalDurationMonths - 3)
  );
  const handoverStartMonth = handoverPhase.startMonth;
  const handoverEndMonth = handoverPhase.startMonth + handoverPhase.durationMonths;
  const opsEndMonth = opsPhase.startMonth + opsPhase.durationMonths;

  const salesExecDuration = Math.max(3, handoverStartMonth - salesStartMonth);
  const handoverDur = Math.max(1, handoverEndMonth - handoverStartMonth);
  const opsDur = Math.max(3, opsEndMonth - handoverEndMonth);

  // 10. Chạy mô phỏng Waterfall Nguồn vốn (9 tổ hợp), Lãi vay & Dòng tiền từng kỳ
  const interestRateAnnual = Math.max(0, model.capital.debtInterestRatePct + (scenario.interestRateDeltaPct || 0));
  const periodicInterestRate = interestRateAnnual / 100 / periodsPerYear;
  const equityTargetRatio = clamp(model.capital.equityRatioPct, 5, 100) / 100;
  const maxDebtRatioEff = clamp(model.capital.maxDebtRatioPct + (scenario.debtRatioDeltaPct || 0), 0, 90) / 100;

  const maxDebtCap = prelimTmdtEst * maxDebtRatioEff;
  const targetEquityTotal = prelimTmdtEst * equityTargetRatio;

  const taxPct = model.opex.corporateTaxPct / 100;
  const debtRepayPeriodsTotal = Math.max(
    1,
    Math.round(model.capital.debtTermYears * periodsPerYear) -
      Math.round(model.capital.gracePeriodMonths / monthsPerPeriod)
  );
  const graceEndMonth = execPhase.startMonth + model.capital.gracePeriodMonths;

  const periods: PeriodBucket[] = [];
  let cumCapex = 0;
  let cumTip = 0;
  let cumEpv = 0;
  let equityRemaining = targetEquityTotal;
  let debtBalance = 0;
  let totalDebtDrawn = 0;
  let totalEquityDrawn = 0;
  let totalCustomerCashIn = 0;
  let totalCustUsed = 0;
  let totalIdc = 0;
  let totalInterestAll = 0;
  let totalTaxAll = 0;
  let totalOpexAll = 0;
  let peakDebt = 0;
  let peakCapitalNeed = 0;
  let taxLossCarryForward = 0;
  let cashBalance = 0;
  let equityUnreturned = 0;
  let totalProvisionalTaxPaid = 0;
  let accruedEndTax = 0;
  const citMethod = model.opex.citMethod ?? 'on_handover';

  // Compute total salesMkt budget for optional manual override table balancing
  const manualMktMap = model.salesMktManualOverrides ?? {};
  const hasMktOverrides = Object.keys(manualMktMap).length > 0;
  const baseTotalMktBudget =
    model.opex.salesMktMode === 'pct_revenue'
      ? grossPotentialRevenue * salesMktPctEff
      : (model.opex.salesMktMode === 'lump_sum'
          ? model.opex.salesMarketingLumpSum
          : prelimTmdtEst * (effSalesMktRatePct / 100)) +
        grossPotentialRevenue * ((model.opex.brokeragePct + model.opex.discountPct) / 100);

  // Pre-compute customer cash-in & revenue recognition arrays for balanced manual BH/MKT overrides
  const preCustIn: number[] = [];
  const preRevRec: number[] = [];
  const preCustByProd: Array<Record<string, number>> = [];
  for (let i = 0; i < periodCount; i++) {
    const pm = periodsMeta[i];
    let custIn = 0;
    const customerCashInByProduct: Record<string, number> = {};
    const execOverlap = Math.min(pm.endMonth, handoverStartMonth) - Math.max(pm.startMonth, salesStartMonth);
    const hoOverlap = Math.min(pm.endMonth, handoverEndMonth) - Math.max(pm.startMonth, handoverStartMonth);
    const opsOverlap = Math.min(pm.endMonth, opsEndMonth) - Math.max(pm.startMonth, handoverEndMonth);
    for (const ps of productSchedules) {
      let pCash = 0;
      if (execOverlap > 0) pCash += ps.revAlloc * ps.execRatio * (execOverlap / salesExecDuration);
      if (hoOverlap > 0) pCash += ps.revAlloc * ps.hoRatio * (hoOverlap / handoverDur);
      if (opsOverlap > 0) pCash += ps.revAlloc * ps.opsRatio * (opsOverlap / opsDur);
      customerCashInByProduct[ps.productId] = (customerCashInByProduct[ps.productId] ?? 0) + pCash;
      custIn += pCash;
    }
    preCustIn.push(custIn);
    preCustByProd.push(customerCashInByProduct);

    let revenueRec = 0;
    if (hoOverlap > 0) revenueRec += grossPotentialRevenue * 0.72 * (hoOverlap / handoverDur);
    if (opsOverlap > 0) revenueRec += grossPotentialRevenue * 0.28 * (opsOverlap / opsDur);
    preRevRec.push(revenueRec);
  }

  const mktPeriodWeights = (() => {
    const out = new Array(periodCount).fill(0);
    if (!hasMktOverrides) return out;
    let pinnedSum = 0;
    const unpinnedIdx: number[] = [];
    for (let i = 0; i < periodCount; i++) {
      const ov = manualMktMap[periodsMeta[i].key];
      if (ov !== undefined && Number.isFinite(ov)) {
        out[i] = Math.max(0, ov);
        pinnedSum += out[i];
      } else if (preCustIn[i] > 0.01 || preRevRec[i] > 0.01) {
        unpinnedIdx.push(i);
      }
    }
    const rem = Math.max(0, baseTotalMktBudget - pinnedSum);
    const denom = unpinnedIdx.reduce((s, idx) => s + preCustIn[idx] + preRevRec[idx] * 0.1, 0) || 1;
    if (rem > 0 && unpinnedIdx.length > 0) {
      for (const idx of unpinnedIdx) {
        out[idx] = rem * ((preCustIn[idx] + preRevRec[idx] * 0.1) / denom);
      }
    }
    return out;
  })();

  for (let i = 0; i < periodCount; i++) {
    const pm = periodsMeta[i];
    const costByGroup: Record<CostGroupId, number> = {
      land: 0,
      construction: 0,
      equipment: 0,
      qlda: 0,
      consulting: 0,
      other: 0,
    };
    let periodEsc = 0;
    let periodNonLandBase = 0;

    for (const row of costRowsBase) {
      const val = costMatrixFinal[row.item.id][i];
      costByGroup[row.item.group] += val;
      const isLand = row.item.group === 'land';
      if (!isLand) periodNonLandBase += val;
      const applyEsc = isLand ? model.escalation.applyToLand : true;
      const ef = applyEsc ? escFactorFor(pm, row.item.group) : 0;
      periodEsc += val * (model.escalation.applyToContingency && !isLand ? 1 + dp1Pct : 1) * ef;
    }

    const periodDp1 = periodNonLandBase * dp1Pct;
    const periodCapex =
      costByGroup.land +
      costByGroup.construction +
      costByGroup.equipment +
      costByGroup.qlda +
      costByGroup.consulting +
      costByGroup.other +
      periodDp1 +
      periodEsc;
    cumCapex += periodCapex;

    const custIn = preCustIn[i];
    const customerCashInByProduct = preCustByProd[i];
    totalCustomerCashIn += custIn;

    const revenueRec = preRevRec[i];
    const revShare = grossPotentialRevenue > 0 ? revenueRec / grossPotentialRevenue : 0;
    const custShare = grossPotentialRevenue > 0 ? custIn / grossPotentialRevenue : 0;

    const opexSalesMkt = hasMktOverrides
      ? mktPeriodWeights[i]
      : model.opex.salesMktMode === 'pct_revenue'
      ? custIn * salesMktPctEff
      : (model.opex.salesMktMode === 'lump_sum'
          ? model.opex.salesMarketingLumpSum
          : prelimTmdtEst * (effSalesMktRatePct / 100)) *
          custShare +
        custIn * ((model.opex.brokeragePct + model.opex.discountPct) / 100);

    const opexGa =
      model.opex.gaMode === 'pct_revenue'
        ? revenueRec * gaPctEff + (pm.dominantPhase === 'exec' ? periodCapex * 0.004 : 0)
        : (model.opex.gaMode === 'lump_sum'
            ? model.opex.gaLumpSum
            : prelimTmdtEst * (model.opex.gaPct / 100)) /
          Math.max(1, periodCount);

    const opexWarranty =
      model.opex.warrantyMode === 'pct_revenue'
        ? revenueRec * warPctEff
        : (model.opex.warrantyMode === 'lump_sum'
            ? model.opex.warrantyLumpSum
            : prelimTmdtEst * (effWarrantyRatePct / 100)) * revShare;

    const opexTotal = opexSalesMkt + opexGa + opexWarranty;
    totalOpexAll += opexTotal;

    const debtOpening = debtBalance;
    const isConstructionWindow = pm.startMonth < handoverStartMonth;
    const interest = debtOpening * periodicInterestRate;
    const idc = model.capital.capitalizeIdc && isConstructionWindow ? interest : 0;
    const interestExpensed = interest - idc;
    totalIdc += idc;
    totalInterestAll += interest;

    // Thuế TNDN theo 3 chế độ ghi nhận (TT 78/2014)
    const ebtBase = revenueRec - periodCapex * revShare * 0.88 - opexTotal - interestExpensed;
    let taxable = ebtBase;
    if (taxable < 0) {
      taxLossCarryForward += Math.abs(taxable);
      taxable = 0;
    } else if (taxLossCarryForward > 0) {
      const used = Math.min(taxable, taxLossCarryForward);
      taxable -= used;
      taxLossCarryForward -= used;
    }
    const rawCitDue = taxable > 0 ? taxable * taxPct : 0;
    let taxProvisional = 0;
    let taxAmount = 0;

    if (citMethod === 'provisional_1pct') {
      if (isConstructionWindow && custIn > 0) {
        taxProvisional = custIn * 0.01;
        totalProvisionalTaxPaid += taxProvisional;
        taxAmount = taxProvisional;
      } else {
        const credit = Math.min(rawCitDue, totalProvisionalTaxPaid);
        totalProvisionalTaxPaid -= credit;
        taxAmount = Math.max(0, rawCitDue - credit);
      }
    } else if (citMethod === 'end_of_project') {
      accruedEndTax += rawCitDue;
      taxAmount = i === periodCount - 1 ? accruedEndTax : 0;
    } else {
      taxAmount = rawCitDue;
    }
    totalTaxAll += taxAmount;

    // Cân đối quỹ tiền mặt đầu kỳ -> KHÔNG BAO GIỜ ÂM
    const cashOpening = cashBalance;
    const totalOutBeforePrincipal = periodCapex + opexTotal + interestExpensed + taxAmount;
    const cashNeedBeforeFunding = Math.max(0, totalOutBeforePrincipal - cashOpening);
    const custAvail = model.capital.usePreSalesForFunding ? Math.min(custIn, cashNeedBeforeFunding) : 0;

    let alloc = { eq: 0, debt: 0, custUsed: 0 };
    if (model.capital.comboId === 'CUSTOM_MANUAL') {
      const man = model.capital.customPeriodInjections?.[pm.key] ?? {};
      const mEq = Math.max(0, man.equity ?? 0);
      const mDebt = Math.max(0, man.debt ?? 0);
      const mCust = Math.min(custIn, Math.max(0, man.custUsed ?? custAvail));
      // Nếu thiếu tiền mặt trong kỳ, tự động bù phần còn thiếu bằng Vốn tự có để số dư không âm
      const cashCheck = cashOpening + custIn + mEq + mDebt - totalOutBeforePrincipal;
      const autoTopUpEq = cashCheck < 0 ? -cashCheck : 0;
      alloc = { eq: mEq + autoTopUpEq, debt: mDebt, custUsed: mCust };
    } else {
      alloc = allocateFundingByCombo(
        model.capital.comboId,
        cashNeedBeforeFunding,
        custAvail,
        equityRemaining,
        Math.max(0, maxDebtCap - debtBalance),
        equityTargetRatio,
        maxDebtRatioEff
      );
      // Đảm bảo nếu cashOpening + custIn + eq + debt vẫn thiếu (ví dụ khi usePreSalesForFunding = false nhưng custIn chưa trừ)
      const cashCheck = cashOpening + custIn + alloc.eq + alloc.debt - totalOutBeforePrincipal;
      if (cashCheck < 0) {
        alloc.eq += -cashCheck;
      }
    }

    equityRemaining = Math.max(0, equityRemaining - alloc.eq);
    totalEquityDrawn += alloc.eq;
    totalDebtDrawn += alloc.debt;
    totalCustUsed += alloc.custUsed;
    equityUnreturned += alloc.eq;

    const cashAfterFunding = Math.max(0, cashOpening + custIn + alloc.eq + alloc.debt - totalOutBeforePrincipal);

    // Phương pháp trả gốc nợ vay (luôn giữ số dư tiền >= 0)
    let principalRepaid = 0;
    const availDebtPrincipal = debtOpening + alloc.debt + idc;
    if (availDebtPrincipal > 0 && pm.startMonth >= graceEndMonth) {
      let schedPrincipal = 0;
      if (model.capital.repaymentMethod === 'equal_principal') {
        schedPrincipal = totalDebtDrawn / debtRepayPeriodsTotal;
      } else if (model.capital.repaymentMethod === 'annuity') {
        const r = periodicInterestRate;
        const n = Math.max(1, debtRepayPeriodsTotal);
        const annuityPay = r > 0 ? (totalDebtDrawn * r) / (1 - Math.pow(1 + r, -n)) : totalDebtDrawn / n;
        schedPrincipal = Math.max(0, annuityPay - interestExpensed);
      } else {
        // cash_sweep: trả tối đa bằng tiền mặt dư hiện có
        schedPrincipal = cashAfterFunding;
      }
      if (i === periodCount - 1) {
        schedPrincipal = Math.max(schedPrincipal, cashAfterFunding);
      }
      principalRepaid = Math.min(availDebtPrincipal, schedPrincipal, cashAfterFunding);
    }

    debtBalance = Math.max(0, availDebtPrincipal - principalRepaid);
    peakDebt = Math.max(peakDebt, debtBalance);

    // Hoàn vốn tự có & Chia lợi nhuận khi đã trả hết nợ (hoặc kỳ cuối)
    const surplusAfterDebt = Math.max(0, cashAfterFunding - principalRepaid);
    let equityReturn = 0;
    let dividendPaid = 0;
    const canDistribute =
      debtBalance <= 0.05 && (pm.startMonth >= handoverStartMonth || i === periodCount - 1);

    if (canDistribute && surplusAfterDebt > 0.01) {
      if (model.capital.equityReturnEnabled !== false && equityUnreturned > 0.01) {
        equityReturn = Math.min(surplusAfterDebt, equityUnreturned);
        equityUnreturned = Math.max(0, equityUnreturned - equityReturn);
      }
      const remAfterReturn = Math.max(0, surplusAfterDebt - equityReturn);
      if (equityUnreturned <= 0.05 && remAfterReturn > 0.01 && (pm.dominantPhase === 'ops' || i === periodCount - 1)) {
        dividendPaid = remAfterReturn;
      }
    }

    const cashClosing = Math.max(0, cashAfterFunding - principalRepaid - equityReturn - dividendPaid);
    cashBalance = cashClosing;

    const tipCf = custIn - periodCapex - opexTotal - taxAmount;
    cumTip += tipCf;
    peakCapitalNeed = Math.max(peakCapitalNeed, -cumTip);

    const epvCf = tipCf + alloc.debt - principalRepaid - interestExpensed;
    cumEpv += epvCf;

    const debtService = principalRepaid + interestExpensed;
    const cfads = custIn - opexTotal - taxAmount - (pm.dominantPhase === 'ops' ? periodCapex : 0);
    const dscr = debtService > 0.5 && pm.startMonth >= handoverStartMonth ? cfads / debtService : null;

    periods.push({
      index: i,
      key: pm.key,
      label: pm.label,
      shortLabel: pm.shortLabel,
      startMonth: pm.startMonth,
      endMonth: pm.endMonth,
      durationMonths: pm.durationMonths,
      dominantPhase: pm.dominantPhase,
      yearOffset: pm.yearOffset,
      costByGroup,
      contingencyQty: periodDp1,
      escalation: periodEsc,
      totalCapexNoIdc: periodCapex,
      totalCapexNoIdcCumulative: cumCapex,
      revenueRecognized: revenueRec,
      customerCashIn: custIn,
      customerCashInByProduct,
      opexSalesMkt,
      opexGa,
      opexWarranty,
      opexTotal,
      taxAmount,
      taxProvisional,
      equityDrawdown: alloc.eq,
      debtDrawdown: alloc.debt,
      customerUsedForFunding: alloc.custUsed,
      debtOpening,
      debtInterest: interest,
      debtInterestCapitalized: idc,
      debtInterestExpensed: interestExpensed,
      debtPrincipalRepaid: principalRepaid,
      debtClosing: debtBalance,
      cashOpening,
      cashClosing,
      equityReturn,
      dividendPaid,
      dscr,
      tipCashFlow: tipCf,
      tipCumulative: cumTip,
      epvCashFlow: epvCf,
      epvCumulative: cumEpv,
      fundingGap: 0,
    });
  }

  const prelimTmdtWithVat = cumCapex;
  const fullTmdt = prelimTmdtWithVat + totalIdc;

  const eqWeight = totalEquityDrawn / Math.max(1, totalEquityDrawn + totalDebtDrawn);
  const waccPct = eqWeight * model.capital.costOfEquityPct + (1 - eqWeight) * interestRateAnnual * (1 - taxPct);

  const tipFlows = periods.map((p) => p.tipCashFlow);
  const epvFlows = periods.map((p) => p.epvCashFlow);

  const projectNpv = computeNpv(tipFlows, waccPct, periodsPerYear);
  const projectIrrPct = annualizePeriodicRate(solvePeriodicIrr(tipFlows), periodsPerYear);
  const equityNpv = computeNpv(epvFlows, model.capital.costOfEquityPct, periodsPerYear);
  const equityIrrPct = annualizePeriodicRate(solvePeriodicIrr(epvFlows), periodsPerYear);

  const ebitda = grossPotentialRevenue - prelimTmdtWithVat * 0.92 - totalOpexAll;
  const netProfitAfterTax = grossPotentialRevenue - prelimTmdtWithVat - totalOpexAll - totalInterestAll - totalTaxAll;
  const roePct = (netProfitAfterTax / Math.max(1, totalEquityDrawn)) * 100;
  const roiPct = (netProfitAfterTax / Math.max(1, fullTmdt)) * 100;

  const pvOutflows = tipFlows
    .map((cf, i) => (cf < 0 ? -cf / Math.pow(1 + waccPct / 100, i / periodsPerYear) : 0))
    .reduce((a, b) => a + b, 0);
  const pi = pvOutflows > 0 ? (pvOutflows + projectNpv) / pvOutflows : 0;

  const paybackYearsStatic = computePaybackYears(tipFlows, null, periodsPerYear);
  const paybackYearsDiscounted = computePaybackYears(tipFlows, waccPct, periodsPerYear);
  const validDscrs = periods.map((p) => p.dscr).filter((d): d is number => d !== null && Number.isFinite(d));
  const minDscr = validDscrs.length ? Math.min(...validDscrs) : null;
  const avgDscr = validDscrs.length ? validDscrs.reduce((a, b) => a + b, 0) / validDscrs.length : null;

  const breakevenPriceDeltaPct =
    effectiveAvgSalePriceMillion > 0
      ? ((breakevenPriceNoVatMillion - effectiveAvgSalePriceMillion) / effectiveAvgSalePriceMillion) * 100
      : 0;

  const afterTaxDebtCostPct = interestRateAnnual * (1 - taxPct);
  const grossProfit = grossPotentialRevenue - prelimTmdtWithVat;
  const grossMarginPct = grossPotentialRevenue > 0 ? (grossProfit / grossPotentialRevenue) * 100 : 0;
  const ebit = grossProfit - totalOpexAll;
  const ebtTotal = ebit - totalInterestAll;
  const roaPct = (netProfitAfterTax / Math.max(1, fullTmdt + totalOpexAll)) * 100;
  const roicPct = (ebit * (1 - taxPct) / Math.max(1, totalEquityDrawn + peakDebt)) * 100;
  const bcRatio =
    pvOutflows > 0
      ? periods
          .map((p, i) => (p.customerCashIn / Math.pow(1 + waccPct / 100, i / periodsPerYear)))
          .reduce((a, b) => a + b, 0) /
        Math.max(
          1,
          periods
            .map((p, i) => ((p.totalCapexNoIdc + p.opexTotal + p.taxAmount) / Math.pow(1 + waccPct / 100, i / periodsPerYear)))
            .reduce((a, b) => a + b, 0)
        )
      : 0;
  const icrRatio = totalInterestAll > 0.1 ? ebit / totalInterestAll : null;
  const debtToEquityRatio = totalEquityDrawn > 0 ? peakDebt / totalEquityDrawn : 0;
  const debtToTmdtPct = fullTmdt > 0 ? (totalDebtDrawn / fullTmdt) * 100 : 0;
  const breakevenVolumePct = grossPotentialRevenue > 0 ? (breakevenRevRequired / grossPotentialRevenue) * 100 : 0;

  // MIRR (Modified Internal Rate of Return)
  const waccPeriodic = Math.pow(1 + waccPct / 100, 1 / periodsPerYear) - 1;
  const financePeriodic = Math.pow(1 + Math.max(0.01, afterTaxDebtCostPct) / 100, 1 / periodsPerYear) - 1;
  let pvNeg = 0;
  let fvPos = 0;
  const nLast = Math.max(1, tipFlows.length - 1);
  for (let i = 0; i < tipFlows.length; i++) {
    if (tipFlows[i] < 0) pvNeg += -tipFlows[i] / Math.pow(1 + financePeriodic, i);
    else fvPos += tipFlows[i] * Math.pow(1 + waccPeriodic, nLast - i);
  }
  const mirrPeriodic = pvNeg > 0 && fvPos > 0 ? Math.pow(fvPos / pvNeg, 1 / nLast) - 1 : null;
  const projectMirrPct = annualizePeriodicRate(mirrPeriodic, periodsPerYear);

  const metrics: FsMetrics = {
    gLand,
    gConstruction,
    gEquipment,
    gQlda,
    gConsulting,
    gOther,
    subtotalBeforeContingency,
    subtotalVat,
    subtotalBeforeContingencyWithVat,
    gDp1: totalDp1All,
    gDp2: totalDp2All,
    prelimTmdtWithVat,
    totalIdc,
    fullTmdt,
    totalEquity: totalEquityDrawn,
    totalDebt: totalDebtDrawn,
    totalCustomerFunding: totalCustomerCashIn,
    totalCustomerUsedForFunding: totalCustUsed,
    peakDebt,
    peakCapitalNeed,
    totalRevenue: grossPotentialRevenue,
    effectiveAvgSalePriceMillion,
    breakevenPriceNoVatMillion,
    breakevenPriceWithVatMillion,
    breakevenPriceDeltaPct,
    breakevenVolumePct,
    totalOpex: totalOpexAll,
    totalInterestAll,
    totalTax: totalTaxAll,
    grossProfit,
    grossMarginPct,
    ebitda,
    ebitdaMarginPct: grossPotentialRevenue > 0 ? (ebitda / grossPotentialRevenue) * 100 : 0,
    ebit,
    ebtTotal,
    netProfitAfterTax,
    netMarginPct: grossPotentialRevenue > 0 ? (netProfitAfterTax / grossPotentialRevenue) * 100 : 0,
    waccPct,
    afterTaxDebtCostPct,
    projectNpv,
    projectIrrPct,
    projectMirrPct,
    equityNpv,
    equityIrrPct,
    roePct,
    roiPct,
    roaPct,
    roicPct,
    pi,
    bcRatio,
    icrRatio,
    debtToEquityRatio,
    debtToTmdtPct,
    paybackYearsStatic,
    paybackYearsDiscounted,
    minDscr,
    avgDscr,
    projectGroup: classifyProjectGroup(model.category, fullTmdt),
    totalDurationMonths,
    totalSellableAreaM2,
    totalGfaM2,
    totalUnits,
    unitTmdtPerGfaMillion: totalGfaM2 > 0 ? (fullTmdt * 1000) / totalGfaM2 : 0,
    overrideOverflowItems,
  };

  return {
    scenario,
    granularity,
    phasesEffective,
    scheduleTasks,
    costRows,
    periods,
    metrics,
    costMatrixByItem: costMatrixFinal,
    yearlyEscalationFactors,
  };
}

export function calculateAllScenarios(
  model: ProjectModel,
  granularity: PeriodGranularity
): Record<ScenarioId, FsResult> {
  return {
    base: calculateFsModel(model, granularity, model.scenarios.base),
    downside: calculateFsModel(model, granularity, model.scenarios.downside),
    upside: calculateFsModel(model, granularity, model.scenarios.upside),
    custom: calculateFsModel(model, granularity, model.scenarios.custom),
  };
}

const AXIS_CONFIG: Record<SurfaceAxisKey, { label: string; values: number[]; apply: (sc: ScenarioOverrides, v: number) => ScenarioOverrides }> = {
  build_cost: {
    label: 'Chi phí XD (%)',
    values: [-15, -10, -5, 0, 5, 10, 15, 20],
    apply: (sc, v) => ({ ...sc, buildCostDeltaPct: sc.buildCostDeltaPct + v }),
  },
  sale_price: {
    label: 'Giá bán (%)',
    values: [-15, -10, -5, 0, 5, 10, 15, 20],
    apply: (sc, v) => ({ ...sc, salePriceDeltaPct: sc.salePriceDeltaPct + v }),
  },
  exec_delay: {
    label: 'Trễ tiến độ XD (tháng)',
    values: [-3, 0, 3, 6, 9, 12, 15, 18],
    apply: (sc, v) => ({ ...sc, execDelayMonths: sc.execDelayMonths + v }),
  },
  interest_rate: {
    label: 'Lãi suất vay (%)',
    values: [-2, -1, 0, 1, 2, 3, 4, 5],
    apply: (sc, v) => ({ ...sc, interestRateDeltaPct: sc.interestRateDeltaPct + v }),
  },
  land_cost: {
    label: 'Chi phí đất (%)',
    values: [-10, -5, 0, 5, 10, 15, 20, 25],
    apply: (sc, v) => ({ ...sc, landCostDeltaPct: sc.landCostDeltaPct + v }),
  },
  escalation: {
    label: 'Trượt giá (%/năm)',
    values: [-2, -1, 0, 1, 2, 3, 4, 5],
    apply: (sc, v) => ({ ...sc, escalationDeltaPct: sc.escalationDeltaPct + v }),
  },
};

export function computeSensitivity3DSurface(
  model: ProjectModel,
  granularity: PeriodGranularity,
  xKey: SurfaceAxisKey,
  zKey: SurfaceAxisKey
): Surface3DData {
  const xCfg = AXIS_CONFIG[xKey];
  const zCfg = AXIS_CONFIG[zKey];
  const baseSc = model.scenarios.base;

  const npvGrid: number[][] = [];
  const irrGrid: Array<Array<number | null>> = [];
  const roeGrid: number[][] = [];
  let minNpv = Infinity;
  let maxNpv = -Infinity;

  for (let zi = 0; zi < zCfg.values.length; zi++) {
    const npvRow: number[] = [];
    const irrRow: Array<number | null> = [];
    const roeRow: number[] = [];
    for (let xi = 0; xi < xCfg.values.length; xi++) {
      let sc = xCfg.apply({ ...baseSc }, xCfg.values[xi]);
      sc = zCfg.apply(sc, zCfg.values[zi]);
      const r = calculateFsModel(model, granularity, sc);
      const npv = r.metrics.projectNpv;
      npvRow.push(npv);
      irrRow.push(r.metrics.projectIrrPct);
      roeRow.push(r.metrics.roePct);
      if (npv < minNpv) minNpv = npv;
      if (npv > maxNpv) maxNpv = npv;
    }
    npvGrid.push(npvRow);
    irrGrid.push(irrRow);
    roeGrid.push(roeRow);
  }

  return {
    xKey,
    zKey,
    xLabel: xCfg.label,
    zLabel: zCfg.label,
    xValues: xCfg.values,
    zValues: zCfg.values,
    npvGrid,
    irrGrid,
    roeGrid,
    minNpv: Number.isFinite(minNpv) ? minNpv : 0,
    maxNpv: Number.isFinite(maxNpv) ? maxNpv : 0,
  };
}
