import type {
  CostGroupId,
  FsMetrics,
  FsResult,
  PeriodBucket,
  ProjectModel,
} from '../types/fs';
import type {
  C1IntegrationResult,
  FinancialDeltaMetric,
  FinancialIntegrationMode,
  IFsIntegrationPreferencesStore,
  PeriodBridgeRow,
  ThreeWayBridgeItem,
  ThreeWayReconciliationSummary,
} from '../types/financialIntegration';
import type { CostAllocationResult, CpmScheduleResult } from '../types/schedule';
import {
  addCalendarDays,
  calendarDaysBetween,
  formatIsoDate,
  parseIsoDate,
} from './cpmEngine';

function addMonthsIso(iso: string, monthsDelta: number): string {
  const d = parseIsoDate(iso);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + monthsDelta;
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(year, month, 1));
  const maxDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, maxDay));
  return formatIsoDate(target);
}

const PREF_STORAGE_PREFIX = 'fs_c1_fin_mode_';

/** Default browser preference store for C1 toggle (does NOT alter schema v5 model data!) */
export const localIntegrationPreferencesStore: IFsIntegrationPreferencesStore = {
  getMode(projectId: string): FinancialIntegrationMode {
    try {
      const val = typeof localStorage !== 'undefined' ? localStorage.getItem(`${PREF_STORAGE_PREFIX}${projectId}`) : null;
      return val === 'integrated' ? 'integrated' : 'legacy';
    } catch {
      return 'legacy';
    }
  },
  setMode(projectId: string, mode: FinancialIntegrationMode): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(`${PREF_STORAGE_PREFIX}${projectId}`, mode);
      }
    } catch {
      // Ignore quota errors
    }
  },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(4));
}

/** Deterministic lightweight checksum (FNV-1a 32-bit) for Cloud-ready audit & conflict checks */
function computeSimpleChecksum(parts: Array<string | number>): string {
  const str = parts.join('|');
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Robust periodic IRR solver supporting real estate cashflows with small negative tail taxes */
function solvePeriodicIrr(flows: number[]): number | null {
  const hasPos = flows.some((f) => f > 1e-6);
  const hasNeg = flows.some((f) => f < -1e-6);
  if (!hasPos || !hasNeg) return null;

  const npvAt = (r: number) => {
    let s = 0;
    for (let i = 0; i < flows.length; i++) {
      s += flows[i] / Math.pow(1 + r, i);
    }
    return s;
  };

  const bisect = (loIn: number, hiIn: number): number => {
    let lo = loIn;
    let hi = hiIn;
    let fLo = npvAt(lo);
    for (let iter = 0; iter < 100; iter++) {
      const mid = (lo + hi) / 2;
      const fMid = npvAt(mid);
      if (Math.abs(fMid) < 1e-7 || hi - lo < 1e-9) return mid;
      if (fLo * fMid <= 0) {
        hi = mid;
      } else {
        lo = mid;
        fLo = fMid;
      }
    }
    return (lo + hi) / 2;
  };

  // Scan from 0% upward first so standard positive downward-crossing economic IRRs win
  const posGrid: number[] = [];
  for (let r = 0; r <= 1.0 + 1e-9; r += 0.01) posGrid.push(Number(r.toFixed(4)));
  for (let r = 1.1; r <= 20.0 + 1e-9; r += 0.1) posGrid.push(Number(r.toFixed(4)));

  let prevR = posGrid[0];
  let prevF = npvAt(prevR);
  if (Math.abs(prevF) < 1e-7) return prevR;
  for (let k = 1; k < posGrid.length; k++) {
    const r = posGrid[k];
    const f = npvAt(r);
    if (prevF * f <= 0) {
      return bisect(prevR, r);
    }
    prevR = r;
    prevF = f;
  }

  // Fallback: scan negative rates down to -0.95 (nearest to 0 first)
  const negGrid: number[] = [];
  for (let r = -0.01; r >= -0.95; r -= 0.01) negGrid.push(Number(r.toFixed(4)));
  prevR = 0;
  prevF = npvAt(0);
  for (let k = 0; k < negGrid.length; k++) {
    const r = negGrid[k];
    const f = npvAt(r);
    if (prevF * f <= 0) {
      return bisect(r, prevR);
    }
    prevR = r;
    prevF = f;
  }

  return null;
}

function computeNpv(flows: number[], annualRatePct: number, periodsPerYear: number): number {
  const r = annualRatePct / 100;
  let s = 0;
  for (let i = 0; i < flows.length; i++) {
    s += flows[i] / Math.pow(1 + r, i / periodsPerYear);
  }
  return s;
}

function annualizePeriodicRate(rPer: number | null, periodsPerYear: number): number | null {
  if (rPer === null || !Number.isFinite(rPer) || rPer <= -0.999) return null;
  const ann = (Math.pow(1 + rPer, periodsPerYear) - 1) * 100;
  return Number.isFinite(ann) && Math.abs(ann) < 5000 ? ann : null;
}

function computePaybackYears(flows: number[], discountRatePct: number | null, periodsPerYear: number): number | null {
  let cum = 0;
  let seenNeg = false;
  for (let i = 0; i < flows.length; i++) {
    const pv =
      discountRatePct === null
        ? flows[i]
        : flows[i] / Math.pow(1 + discountRatePct / 100, i / periodsPerYear);
    const prev = cum;
    cum += pv;
    if (cum < 0) seenNeg = true;
    if (seenNeg && prev < 0 && cum >= 0 && pv > 1e-9) {
      const frac = -prev / pv;
      return (i - 1 + frac) / periodsPerYear;
    }
  }
  return null;
}

/** Allocate funding using exact 9-combo rules from fsEngine.ts without modifying fsEngine.ts */
function allocateFundingByComboLocal(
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
    const u = Math.min(rem, Math.max(0, custInPeriod - custUsed));
    custUsed += u;
    rem -= u;
  };
  const takeE = () => {
    const u = Math.min(rem, Math.max(0, equityRemaining - eq));
    eq += u;
    rem -= u;
  };
  const takeD = () => {
    const u = Math.min(rem, Math.max(0, debtRoomRemaining - debt));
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
      const eUse = Math.min(eWant, Math.max(0, equityRemaining - eq));
      eq += eUse;
      rem -= eUse;
      takeD();
      takeE();
      break;
    }
    case 'ALL_PAR': {
      const custMaxRatio = custInPeriod > 0 ? 0.35 : 0;
      const cWant = rem * custMaxRatio;
      const cUse = Math.min(cWant, Math.max(0, custInPeriod - custUsed));
      custUsed += cUse;
      rem -= cUse;
      const edSum = Math.max(0.05, equityTargetRatio + debtTargetRatio);
      const eWant = rem * (equityTargetRatio / edSum);
      const eUse = Math.min(eWant, Math.max(0, equityRemaining - eq));
      eq += eUse;
      rem -= eUse;
      takeD();
      takeC();
      takeE();
      break;
    }
  }

  if (rem > 1e-6) {
    eq += rem;
  }

  return { eq, debt, custUsed };
}

/** Map a Module 04 date-window vector onto Module 07 period buckets by exact calendar day overlap */
function mapAllocationSeriesToFsPeriods(
  sourceBuckets: Array<{ startDate: string; endDate: string }>,
  sourceValues: number[],
  fsStartDate: string,
  fsPeriods: PeriodBucket[]
): { mapped: number[]; tailRollIn: number } {
  const n = fsPeriods.length;
  const mapped = new Array(n).fill(0);
  if (n === 0 || sourceBuckets.length === 0) return { mapped, tailRollIn: 0 };

  const fsRanges = fsPeriods.map((p) => {
    const startIso = addMonthsIso(fsStartDate, Math.floor(p.startMonth));
    const endExclusive = addMonthsIso(fsStartDate, Math.ceil(p.endMonth));
    const endDate = endExclusive > startIso ? addCalendarDays(endExclusive, -1) : startIso;
    return { startIso, endDate };
  });

  const firstFsStart = fsRanges[0].startIso;
  const lastFsEnd = fsRanges[n - 1].endDate;
  let tailRollIn = 0;

  for (let s = 0; s < sourceBuckets.length; s++) {
    const val = sourceValues[s] ?? 0;
    if (Math.abs(val) < 1e-9) continue;
    const sb = sourceBuckets[s];
    const sbSpan = Math.max(1, calendarDaysBetween(sb.startDate, sb.endDate) + 1);

    // Entire source bucket before FS start -> roll into period 0
    if (sb.endDate <= firstFsStart) {
      mapped[0] += val;
      continue;
    }
    // Entire source bucket past FS end -> roll into last period AND track explicitly as tailRollIn
    if (sb.startDate >= lastFsEnd) {
      mapped[n - 1] += val;
      tailRollIn += val;
      continue;
    }

    let allocated = 0;
    for (let i = 0; i < n; i++) {
      const fr = fsRanges[i];
      const ovStart = sb.startDate > fr.startIso ? sb.startDate : fr.startIso;
      const ovEnd = sb.endDate < fr.endDate ? sb.endDate : fr.endDate;
      if (ovEnd >= ovStart) {
        const ovDays = Math.max(0, calendarDaysBetween(ovStart, ovEnd) + 1);
        const share = ovDays / sbSpan;
        const amt = val * share;
        mapped[i] += amt;
        allocated += amt;
      }
    }

    // Any residual outside FS right boundary is explicitly rolled into last period & counted in tailRollIn
    const residual = val - allocated;
    if (Math.abs(residual) > 1e-7) {
      if (sb.endDate >= lastFsEnd) {
        mapped[n - 1] += residual;
        tailRollIn += residual;
      } else {
        mapped[0] += residual;
      }
    }
  }

  return { mapped, tailRollIn };
}

/**
 * C1 CORE ENGINE:
 * Pure, stateless adapter that feeds Module 04's **Payment** cash outflows (plus explicitly separated
 * G_DP1 & G_DP2 contingency streams) into Module 07's debt/IDC/tax/TIP/EPV loop WITHOUT modifying
 * `src/utils/fsEngine.ts` or schema `v5`.
 */
export function runFinancialIntegrationAdapter(
  model: ProjectModel,
  legacyResult: FsResult,
  cpm: CpmScheduleResult,
  allocation: CostAllocationResult,
  mode: FinancialIntegrationMode
): C1IntegrationResult {
  const fsPeriods = legacyResult.periods;
  const n = fsPeriods.length;
  const periodsPerYear =
    legacyResult.granularity === 'month' ? 12 : legacyResult.granularity === 'quarter' ? 4 : 1;
  const monthsPerPeriod = 12 / periodsPerYear;
  const fsStartDate = cpm.config.projectStartDate;

  // 1. Extract exact Accrual (pre-VAT / VAT / with-VAT) & Payment components per Module 04 bucket
  const srcBuckets = allocation.periods;
  const srcAccWithVat = allocation.periodSummaries.map((p) => p.accrual);
  const srcPay = allocation.periodSummaries.map((p) => p.payment);
  const srcAdv = allocation.periodSummaries.map((p) => p.advancePaid);
  const srcProg = allocation.periodSummaries.map((p) => p.progressPaid);
  const srcRetHeld = allocation.periodSummaries.map((p) => p.retentionHeld);
  const srcRetRel = allocation.periodSummaries.map((p) => p.retentionReleased);

  // Exact VAT share across project base cost rows (derived strictly from Module 03/04 costRows!)
  const totalBasePreVat = legacyResult.costRows.reduce((s, r) => s + r.baseBeforeVat, 0);
  const totalVat = legacyResult.costRows.reduce((s, r) => s + r.vatAmount, 0);
  const totalBaseWithVat = legacyResult.costRows.reduce((s, r) => s + r.baseWithVat, 0);
  const vatShareRatio = totalBaseWithVat > 0 ? totalVat / totalBaseWithVat : 0;

  const accMap = mapAllocationSeriesToFsPeriods(srcBuckets, srcAccWithVat, fsStartDate, fsPeriods);
  const payMap = mapAllocationSeriesToFsPeriods(srcBuckets, srcPay, fsStartDate, fsPeriods);
  const advMap = mapAllocationSeriesToFsPeriods(srcBuckets, srcAdv, fsStartDate, fsPeriods);
  const progMap = mapAllocationSeriesToFsPeriods(srcBuckets, srcProg, fsStartDate, fsPeriods);
  const retHeldMap = mapAllocationSeriesToFsPeriods(srcBuckets, srcRetHeld, fsStartDate, fsPeriods);
  const retRelMap = mapAllocationSeriesToFsPeriods(srcBuckets, srcRetRel, fsStartDate, fsPeriods);

  // Map per-group Accrual so costByGroup stays meaningful on integratedPeriod rows
  const groups: CostGroupId[] = ['land', 'construction', 'equipment', 'qlda', 'consulting', 'other'];
  const mappedPayByGroup: Record<CostGroupId, number[]> = {
    land: new Array(n).fill(0),
    construction: new Array(n).fill(0),
    equipment: new Array(n).fill(0),
    qlda: new Array(n).fill(0),
    consulting: new Array(n).fill(0),
    other: new Array(n).fill(0),
  };
  for (const r of allocation.rows) {
    const gm = mapAllocationSeriesToFsPeriods(srcBuckets, r.paymentByPeriod, fsStartDate, fsPeriods);
    for (let i = 0; i < n; i++) mappedPayByGroup[r.group][i] += gm.mapped[i];
  }

  // 2. Re-run Module 07 Waterfall (Debt / IDC / Cash Balance / Tax / TIP / EPV) using Module 04 PAYMENT + G_DP1 + G_DP2
  const sc = legacyResult.scenario;
  const interestRateAnnual = Math.max(0, model.capital.debtInterestRatePct + (sc.interestRateDeltaPct || 0));
  const periodicInterestRate = interestRateAnnual / 100 / periodsPerYear;
  const equityTargetRatio = clamp(model.capital.equityRatioPct, 5, 100) / 100;
  const maxDebtRatioEff = clamp(model.capital.maxDebtRatioPct + (sc.debtRatioDeltaPct || 0), 0, 90) / 100;

  const execPhase = legacyResult.phasesEffective.find((p) => p.id === 'exec') ?? legacyResult.phasesEffective[0];
  const handoverPhase =
    legacyResult.phasesEffective.find((p) => p.id === 'handover') ??
    legacyResult.phasesEffective[legacyResult.phasesEffective.length - 1];
  const handoverStartMonth = handoverPhase.startMonth;
  const graceEndMonth = execPhase.startMonth + model.capital.gracePeriodMonths;
  const debtRepayPeriodsTotal = Math.max(
    1,
    Math.round(model.capital.debtTermYears * periodsPerYear) -
      Math.round(model.capital.gracePeriodMonths / monthsPerPeriod)
  );

  // Integrated prelim TMĐT (Payment base + G_DP1 + G_DP2)
  const totalDp1 = legacyResult.metrics.gDp1 ?? 0;
  const totalDp2 = legacyResult.metrics.gDp2 ?? 0;
  const integratedPrelimEst =
    payMap.mapped.reduce((s, v) => s + v, 0) + totalDp1 + totalDp2;
  const maxDebtCap = integratedPrelimEst * maxDebtRatioEff;
  const targetEquityTotal = integratedPrelimEst * equityTargetRatio;

  const taxPct = model.opex.corporateTaxPct / 100;
  const citMethod = model.opex.citMethod ?? 'on_handover';
  const grossPotentialRevenue = legacyResult.metrics.totalRevenue;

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

  const integratedPeriods: PeriodBucket[] = [];
  const periodRows: PeriodBridgeRow[] = [];
  let cumAccrualRun = 0;
  let cumPaymentRun = 0;
  let peakAccruedUnpaidBalance = 0;

  for (let i = 0; i < n; i++) {
    const legP = fsPeriods[i];
    const payBase = payMap.mapped[i];
    const dp1 = legP.contingencyQty;
    const dp2 = legP.escalation;
    // Period cash outflow for Module 07 Integrated = Module 04 Payment + G_DP1 + G_DP2
    const periodCapex = payBase + dp1 + dp2;
    cumCapex += periodCapex;

    const costByGroup: Record<CostGroupId, number> = {
      land: mappedPayByGroup.land[i],
      construction: mappedPayByGroup.construction[i],
      equipment: mappedPayByGroup.equipment[i],
      qlda: mappedPayByGroup.qlda[i],
      consulting: mappedPayByGroup.consulting[i],
      other: mappedPayByGroup.other[i],
    };

    // Preserve customer cash-in, revenue recognition & OPEX streams from Module 06/07 (C2 will link Milestones to 06!)
    const custIn = legP.customerCashIn;
    const revenueRec = legP.revenueRecognized;
    totalCustomerCashIn += custIn;
    const revShare = grossPotentialRevenue > 0 ? revenueRec / grossPotentialRevenue : 0;

    // OPEX stays identical to Legacy (except tiny G&A construction overhead if pct_revenue mode tracks capex)
    const opexSalesMkt = legP.opexSalesMkt;
    const opexGa =
      model.opex.gaMode === 'pct_revenue'
        ? legP.opexGa + (legP.dominantPhase === 'exec' ? (periodCapex - legP.totalCapexNoIdc) * 0.004 : 0)
        : legP.opexGa;
    const opexWarranty = legP.opexWarranty;
    const opexTotal = Math.max(0, opexSalesMkt + opexGa + opexWarranty);
    totalOpexAll += opexTotal;

    // IDC & Interest — identical logic to fsEngine.ts, driven by Integrated debt balance!
    const debtOpening = debtBalance;
    const isConstructionWindow = legP.startMonth < handoverStartMonth;
    const interest = debtOpening * periodicInterestRate;
    const idc = model.capital.capitalizeIdc && isConstructionWindow ? interest : 0;
    const interestExpensed = interest - idc;
    totalIdc += idc;
    totalInterestAll += interest;

    // CIT tax (TT 78/2014)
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
      taxAmount = i === n - 1 ? accruedEndTax : 0;
    } else {
      taxAmount = rawCitDue;
    }
    totalTaxAll += taxAmount;

    // Cash balance waterfall (never negative)
    const cashOpening = cashBalance;
    const totalOutBeforePrincipal = periodCapex + opexTotal + interestExpensed + taxAmount;
    const cashNeedBeforeFunding = Math.max(0, totalOutBeforePrincipal - cashOpening);
    const custAvail = model.capital.usePreSalesForFunding ? Math.min(custIn, cashNeedBeforeFunding) : 0;

    let alloc = { eq: 0, debt: 0, custUsed: 0 };
    if (model.capital.comboId === 'CUSTOM_MANUAL') {
      const man = model.capital.customPeriodInjections?.[legP.key] ?? {};
      const mEq = Math.max(0, man.equity ?? 0);
      const mDebt = Math.max(0, man.debt ?? 0);
      const mCust = Math.min(custIn, Math.max(0, man.custUsed ?? custAvail));
      const cashCheck = cashOpening + custIn + mEq + mDebt - totalOutBeforePrincipal;
      const autoTopUpEq = cashCheck < 0 ? -cashCheck : 0;
      alloc = { eq: mEq + autoTopUpEq, debt: mDebt, custUsed: mCust };
    } else {
      alloc = allocateFundingByComboLocal(
        model.capital.comboId,
        cashNeedBeforeFunding,
        custAvail,
        equityRemaining,
        Math.max(0, maxDebtCap - debtBalance),
        equityTargetRatio,
        maxDebtRatioEff
      );
      const cashCheck = cashOpening + custIn + alloc.eq + alloc.debt - totalOutBeforePrincipal;
      if (cashCheck < 0) alloc.eq += -cashCheck;
    }

    equityRemaining = Math.max(0, equityRemaining - alloc.eq);
    totalEquityDrawn += alloc.eq;
    totalDebtDrawn += alloc.debt;
    totalCustUsed += alloc.custUsed;
    equityUnreturned += alloc.eq;

    const cashAfterFunding = Math.max(0, cashOpening + custIn + alloc.eq + alloc.debt - totalOutBeforePrincipal);

    let principalRepaid = 0;
    const availDebtPrincipal = debtOpening + alloc.debt + idc;
    if (availDebtPrincipal > 0 && legP.startMonth >= graceEndMonth) {
      let schedPrincipal = 0;
      if (model.capital.repaymentMethod === 'equal_principal') {
        schedPrincipal = totalDebtDrawn / debtRepayPeriodsTotal;
      } else if (model.capital.repaymentMethod === 'annuity') {
        const r = periodicInterestRate;
        const nRep = Math.max(1, debtRepayPeriodsTotal);
        const annuityPay = r > 0 ? (totalDebtDrawn * r) / (1 - Math.pow(1 + r, -nRep)) : totalDebtDrawn / nRep;
        schedPrincipal = Math.max(0, annuityPay - interestExpensed);
      } else {
        schedPrincipal = cashAfterFunding;
      }
      if (i === n - 1) schedPrincipal = Math.max(schedPrincipal, cashAfterFunding);
      principalRepaid = Math.min(availDebtPrincipal, schedPrincipal, cashAfterFunding);
    }

    debtBalance = Math.max(0, availDebtPrincipal - principalRepaid);
    peakDebt = Math.max(peakDebt, debtBalance);

    const surplusAfterDebt = Math.max(0, cashAfterFunding - principalRepaid);
    let equityReturn = 0;
    let dividendPaid = 0;
    const canDistribute = debtBalance <= 0.05 && (legP.startMonth >= handoverStartMonth || i === n - 1);
    if (canDistribute && surplusAfterDebt > 0.01) {
      if (model.capital.equityReturnEnabled !== false && equityUnreturned > 0.01) {
        equityReturn = Math.min(surplusAfterDebt, equityUnreturned);
        equityUnreturned = Math.max(0, equityUnreturned - equityReturn);
      }
      const remAfterReturn = Math.max(0, surplusAfterDebt - equityReturn);
      if (equityUnreturned <= 0.05 && remAfterReturn > 0.01 && (legP.dominantPhase === 'ops' || i === n - 1)) {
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
    const cfads = custIn - opexTotal - taxAmount - (legP.dominantPhase === 'ops' ? periodCapex : 0);
    const dscr = debtService > 0.5 && legP.startMonth >= handoverStartMonth ? cfads / debtService : null;

    integratedPeriods.push({
      ...legP,
      costByGroup,
      contingencyQty: dp1,
      escalation: dp2,
      totalCapexNoIdc: periodCapex,
      totalCapexNoIdcCumulative: cumCapex,
      opexGa,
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

    const accWithVat = accMap.mapped[i];
    const accVat = accWithVat * vatShareRatio;
    const accPreVat = accWithVat - accVat;
    cumAccrualRun += accWithVat;
    cumPaymentRun += payBase;
    peakAccruedUnpaidBalance = Math.max(peakAccruedUnpaidBalance, cumAccrualRun - cumPaymentRun);

    periodRows.push({
      key: legP.key,
      label: legP.label,
      shortLabel: legP.shortLabel,
      dominantPhase: legP.dominantPhase,
      accrualPreVat: round4(accPreVat),
      accrualVat: round4(accVat),
      accrualWithVat: round4(accWithVat),
      advancePaid: round4(advMap.mapped[i]),
      progressPaid: round4(progMap.mapped[i]),
      retentionHeld: round4(retHeldMap.mapped[i]),
      retentionReleased: round4(retRelMap.mapped[i]),
      paymentTotal: round4(payBase),
      paymentVsAccrualDelta: round4(payBase - accWithVat),
      contingencyDp1: round4(dp1),
      escalationDp2: round4(dp2),
      tailRetentionRollIn: i === n - 1 ? round4(payMap.tailRollIn) : 0,
      legacyCapexNoIdc: round4(legP.totalCapexNoIdc),
      integratedCapexNoIdc: round4(periodCapex),
      legacyIdc: round4(legP.debtInterestCapitalized),
      integratedIdc: round4(idc),
      legacyDebtClosing: round4(legP.debtClosing),
      integratedDebtClosing: round4(debtBalance),
    });
  }

  // 3. Recompute headline KPIs for Integrated mode
  const prelimTmdtWithVat = cumCapex;
  const fullTmdt = prelimTmdtWithVat + totalIdc;
  const eqWeight = totalEquityDrawn / Math.max(1, totalEquityDrawn + totalDebtDrawn);
  const waccPct = eqWeight * model.capital.costOfEquityPct + (1 - eqWeight) * interestRateAnnual * (1 - taxPct);
  const tipFlows = integratedPeriods.map((p) => p.tipCashFlow);
  const epvFlows = integratedPeriods.map((p) => p.epvCashFlow);

  const projectNpv = computeNpv(tipFlows, waccPct, periodsPerYear);
  const projectIrrPct = annualizePeriodicRate(solvePeriodicIrr(tipFlows), periodsPerYear);
  const equityNpv = computeNpv(epvFlows, model.capital.costOfEquityPct, periodsPerYear);
  const equityIrrPct = annualizePeriodicRate(solvePeriodicIrr(epvFlows), periodsPerYear);

  const ebitda = grossPotentialRevenue - prelimTmdtWithVat * 0.92 - totalOpexAll;
  const netProfitAfterTax = grossPotentialRevenue - prelimTmdtWithVat - totalOpexAll - totalInterestAll - totalTaxAll;
  const grossProfit = grossPotentialRevenue - prelimTmdtWithVat;
  const ebit = grossProfit - totalOpexAll;
  const validDscrs = integratedPeriods.map((p) => p.dscr).filter((d): d is number => d !== null && Number.isFinite(d));
  const minDscr = validDscrs.length ? Math.min(...validDscrs) : null;
  const avgDscr = validDscrs.length ? validDscrs.reduce((a, b) => a + b, 0) / validDscrs.length : null;
  const pvOutflows = tipFlows
    .map((cf, i) => (cf < 0 ? -cf / Math.pow(1 + waccPct / 100, i / periodsPerYear) : 0))
    .reduce((a, b) => a + b, 0);
  const pi = pvOutflows > 0 ? (pvOutflows + projectNpv) / pvOutflows : 0;

  const integratedMetrics: FsMetrics = {
    ...legacyResult.metrics,
    prelimTmdtWithVat,
    totalIdc,
    fullTmdt,
    totalEquity: totalEquityDrawn,
    totalDebt: totalDebtDrawn,
    totalCustomerFunding: totalCustomerCashIn,
    totalCustomerUsedForFunding: totalCustUsed,
    peakDebt,
    peakCapitalNeed,
    totalOpex: totalOpexAll,
    totalInterestAll,
    totalTax: totalTaxAll,
    grossProfit,
    grossMarginPct: grossPotentialRevenue > 0 ? (grossProfit / grossPotentialRevenue) * 100 : 0,
    ebitda,
    ebitdaMarginPct: grossPotentialRevenue > 0 ? (ebitda / grossPotentialRevenue) * 100 : 0,
    ebit,
    ebtTotal: ebit - totalInterestAll,
    netProfitAfterTax,
    netMarginPct: grossPotentialRevenue > 0 ? (netProfitAfterTax / grossPotentialRevenue) * 100 : 0,
    waccPct,
    projectNpv,
    projectIrrPct,
    equityNpv,
    equityIrrPct,
    roePct: (netProfitAfterTax / Math.max(1, totalEquityDrawn)) * 100,
    roiPct: (netProfitAfterTax / Math.max(1, fullTmdt)) * 100,
    roaPct: (netProfitAfterTax / Math.max(1, fullTmdt + totalOpexAll)) * 100,
    roicPct: ((ebit * (1 - taxPct)) / Math.max(1, totalEquityDrawn + peakDebt)) * 100,
    pi,
    icrRatio: totalInterestAll > 0.1 ? ebit / totalInterestAll : null,
    debtToEquityRatio: totalEquityDrawn > 0 ? peakDebt / totalEquityDrawn : 0,
    debtToTmdtPct: fullTmdt > 0 ? (totalDebtDrawn / fullTmdt) * 100 : 0,
    paybackYearsStatic: computePaybackYears(tipFlows, null, periodsPerYear),
    paybackYearsDiscounted: computePaybackYears(tipFlows, waccPct, periodsPerYear),
    minDscr,
    avgDscr,
  };

  const integratedResult: FsResult = {
    ...legacyResult,
    periods: integratedPeriods,
    metrics: integratedMetrics,
  };

  // 4. Build explicit 3-Way Reconciliation Bridge: Accrual <-> Payment <-> CapEx
  const totalAccrualWithVat = allocation.accrualGrandTotal;
  const totalPayment = allocation.paymentGrandTotal;
  const totalAdvancePaid = allocation.totalAdvance;
  const totalRetentionHeld = allocation.totalRetentionHeld;
  const totalRetentionReleased = allocation.totalRetentionReleased;
  const totalProgressPaid = totalPayment - totalAdvancePaid - totalRetentionReleased;
  const totalNetRetentionUnsettled = totalRetentionHeld - totalRetentionReleased;

  const diffAccrualVsBaseWithVat = totalAccrualWithVat - totalBaseWithVat;
  const diffPaymentVsBaseWithVat = totalPayment - totalBaseWithVat;
  const diffIntegratedCapexVsPaymentPlusCont = prelimTmdtWithVat - (totalPayment + totalDp1 + totalDp2);
  const diffIntegratedVsLegacyPrelim = prelimTmdtWithVat - legacyResult.metrics.prelimTmdtWithVat;

  const bridgeItems: ThreeWayBridgeItem[] = [
    {
      code: 'B1',
      label: 'Chi phí gốc chưa VAT (Base Excl. VAT)',
      category: 'base',
      accrualValue: round4(totalBasePreVat),
      paymentValue: round4(totalBasePreVat),
      capexValue: round4(totalBasePreVat),
      explanation: 'Nguồn gốc duy nhất từ 03. Cost Estimation (QTO × Đơn giá trước VAT).',
    },
    {
      code: 'B2',
      label: 'Thuế GTGT đầu vào (VAT)',
      category: 'vat',
      accrualValue: round4(totalVat),
      paymentValue: round4(totalVat),
      capexValue: round4(totalVat),
      explanation: 'VAT được tách rõ để phân biệt giá trị trước thuế vs tổng chi phí/dòng tiền bao gồm VAT.',
    },
    {
      code: 'B3',
      label: 'Tạm ứng hợp đồng (Advance Paid)',
      category: 'timing',
      accrualValue: 0,
      paymentValue: round4(totalAdvancePaid),
      capexValue: 0,
      explanation: 'Tiền chi trước khi phát sinh khối lượng ghi nhận (lệch thời điểm, không làm tăng tổng chi phí).',
    },
    {
      code: 'B4',
      label: 'Giữ lại bảo hành (Retention Held)',
      category: 'timing',
      accrualValue: 0,
      paymentValue: round4(-totalRetentionHeld),
      capexValue: 0,
      explanation: 'Phần khối lượng đã Accrual nhưng giữ lại chưa thanh toán theo điều khoản hợp đồng.',
    },
    {
      code: 'B5',
      label: 'Giải tỏa bảo hành (Retention Released)',
      category: 'timing',
      accrualValue: 0,
      paymentValue: round4(totalRetentionReleased),
      capexValue: 0,
      explanation: `Chi trả giữ lại sau hoàn thành.${payMap.tailRollIn > 0.001 ? ` Trong đó ${round4(payMap.tailRollIn)} tỷ vượt khung kỳ 07 được gộp vào kỳ cuối.` : ''}`,
    },
    {
      code: 'B6',
      label: 'Thanh toán khối lượng & độ trễ (Progress Net)',
      category: 'timing',
      accrualValue: 0,
      paymentValue: round4(totalProgressPaid - totalBaseWithVat),
      capexValue: 0,
      explanation: 'Chênh lệch cấn trừ tạm ứng/giữ lại để đối soát về đúng tổng Payment = Base + VAT.',
    },
    {
      code: 'B7',
      label: 'Dự phòng khối lượng (G_DP1)',
      category: 'contingency',
      accrualValue: 0,
      paymentValue: 0,
      capexValue: round4(totalDp1),
      explanation: 'Chưa gắn vào từng CostItem; giữ tách biệt khi vốn hóa vào TMĐT & dòng tiền chi.',
    },
    {
      code: 'B8',
      label: 'Dự phòng trượt giá (G_DP2)',
      category: 'contingency',
      accrualValue: 0,
      paymentValue: 0,
      capexValue: round4(totalDp2),
      explanation: 'Trượt giá theo năm thi công từ mô hình gốc; bảo toàn độc lập khi tích hợp.',
    },
    {
      code: 'T1',
      label: 'Cộng trước lãi vay IDC (Prelim TMĐT)',
      category: 'total',
      accrualValue: round4(totalAccrualWithVat),
      paymentValue: round4(totalPayment),
      capexValue: round4(prelimTmdtWithVat),
      explanation: 'Accrual = Payment = Base+VAT; CapEx (Prelim TMĐT) = Payment + G_DP1 + G_DP2.',
    },
    {
      code: 'B9',
      label: 'Lãi vay trong thời gian XD (IDC — Vốn hóa)',
      category: 'idc',
      accrualValue: 0,
      paymentValue: 0,
      capexValue: round4(totalIdc),
      explanation: 'Tính động trong vòng lặp dư nợ của module 07 (chế độ Integrated tính lại từ dòng Payment!).',
    },
    {
      code: 'T2',
      label: 'Tổng mức đầu tư đầy đủ (Full TMĐT)',
      category: 'total',
      accrualValue: round4(totalAccrualWithVat),
      paymentValue: round4(totalPayment),
      capexValue: round4(fullTmdt),
      explanation: 'Full TMĐT = Prelim TMĐT + IDC vốn hóa (Legacy gốc: ' + round4(legacyResult.metrics.fullTmdt) + ' tỷ).',
    },
    {
      code: 'CHK',
      label: 'Sai số đối soát (Target = 0.000)',
      category: 'check',
      accrualValue: round4(diffAccrualVsBaseWithVat),
      paymentValue: round4(diffPaymentVsBaseWithVat),
      capexValue: round4(diffIntegratedCapexVsPaymentPlusCont),
      explanation: 'Kiểm chứng không rơi vãi hoặc tính trùng bất kỳ đồng nào giữa 03, 04 và 07.',
    },
  ];

  const distinctCurvesUsed = Array.from(new Set(allocation.rows.map((r) => r.curve)));
  const isFullyReconciled =
    Math.abs(diffAccrualVsBaseWithVat) < 0.01 &&
    Math.abs(diffPaymentVsBaseWithVat) < 0.01 &&
    Math.abs(diffIntegratedCapexVsPaymentPlusCont) < 0.01 &&
    Math.abs(diffIntegratedVsLegacyPrelim) < 0.01;

  const reconciliation: ThreeWayReconciliationSummary = {
    totalBasePreVat: round4(totalBasePreVat),
    totalVat: round4(totalVat),
    totalBaseWithVat: round4(totalBaseWithVat),
    totalAccrualWithVat: round4(totalAccrualWithVat),
    totalAdvancePaid: round4(totalAdvancePaid),
    totalProgressPaid: round4(totalProgressPaid),
    totalRetentionHeld: round4(totalRetentionHeld),
    totalRetentionReleased: round4(totalRetentionReleased),
    totalPayment: round4(totalPayment),
    totalNetRetentionUnsettled: round4(totalNetRetentionUnsettled),
    peakAccruedUnpaidBalance: round4(peakAccruedUnpaidBalance),
    totalDp1: round4(totalDp1),
    totalDp2: round4(totalDp2),
    tailRetentionRollInTotal: round4(payMap.tailRollIn),
    diffAccrualVsBaseWithVat: round4(diffAccrualVsBaseWithVat),
    diffPaymentVsBaseWithVat: round4(diffPaymentVsBaseWithVat),
    diffIntegratedCapexVsPaymentPlusCont: round4(diffIntegratedCapexVsPaymentPlusCont),
    diffIntegratedVsLegacyPrelim: round4(diffIntegratedVsLegacyPrelim),
    distinctCurvesUsed,
    bridgeItems,
    periodRows,
    isFullyReconciled,
  };

  // 5. Delta Comparison Strip (Legacy vs Integrated)
  const mkDelta = (
    key: string,
    label: string,
    unit: FinancialDeltaMetric['unit'],
    leg: number | null,
    integ: number | null,
    betterDirection: FinancialDeltaMetric['betterDirection']
  ): FinancialDeltaMetric => ({
    key,
    label,
    unit,
    legacy: leg,
    integrated: integ,
    delta: leg !== null && integ !== null ? Number((integ - leg).toFixed(4)) : null,
    betterDirection,
  });

  const lm = legacyResult.metrics;
  const im = integratedMetrics;
  const deltas: FinancialDeltaMetric[] = [
    mkDelta('prelimTmdt', 'Prelim TMĐT (trước IDC)', 'billion', lm.prelimTmdtWithVat, im.prelimTmdtWithVat, 'neutral'),
    mkDelta('idc', 'Lãi vay vốn hóa (IDC)', 'billion', lm.totalIdc, im.totalIdc, 'lower'),
    mkDelta('fullTmdt', 'Full TMĐT (gồm IDC)', 'billion', lm.fullTmdt, im.fullTmdt, 'lower'),
    mkDelta('peakDebt', 'Đỉnh dư nợ vay', 'billion', lm.peakDebt, im.peakDebt, 'lower'),
    mkDelta('peakCapital', 'Nhu cầu vốn đỉnh', 'billion', lm.peakCapitalNeed, im.peakCapitalNeed, 'lower'),
    mkDelta('projectIrr', 'IRR Dự án (TIP)', 'pct', lm.projectIrrPct, im.projectIrrPct, 'higher'),
    mkDelta('equityIrr', 'IRR Vốn chủ (EPV)', 'pct', lm.equityIrrPct, im.equityIrrPct, 'higher'),
    mkDelta('projectNpv', 'NPV Dự án', 'billion', lm.projectNpv, im.projectNpv, 'higher'),
    mkDelta('minDscr', 'DSCR thấp nhất', 'ratio', lm.minDscr, im.minDscr, 'higher'),
  ];

  const checksum = computeSimpleChecksum([
    model.id,
    legacyResult.granularity,
    cpm.projectStartDate,
    cpm.projectFinishDate,
    round4(totalBaseWithVat),
    round4(totalPayment),
    round4(totalIdc),
    round4(im.projectIrrPct ?? 0),
    mode,
  ]);

  return {
    metadata: {
      adapterVersion: 'C1.0',
      sourceSchemaVersion: 5,
      mode,
      granularity: legacyResult.granularity,
      projectId: model.id,
      computedAt: new Date().toISOString(),
      inputChecksum: checksum,
      legacyEnginePreserved: true,
    },
    legacyResult,
    integratedResult,
    activeResult: mode === 'integrated' ? integratedResult : legacyResult,
    reconciliation,
    deltas,
    legacyMetrics: lm,
    integratedMetrics: im,
  };
}
