import type { BuildingBlockDef, CostGroupId, DistributionCurve, FsResult } from '../types/fs';
import type {
  AllocatedCostRow,
  ControlAlertItem,
  CostAllocationResult,
  CostAllocationWorkspaceConfig,
  CpmScheduleResult,
  PaymentTermsConfig,
  PeriodAllocationSummary,
  ProjectTimelineConfig,
  ReconciliationBridge,
  ScheduleImpactPreview,
  ScheduleTask,
  SettlementStatus,
  TimelinePeriodBucket,
} from '../types/schedule';
import {
  buildCurveWeights,
  buildTimelinePeriodBuckets,
  calendarDaysBetween,
  computeCpmSchedule,
  workingDaysOffset,
} from './cpmEngine';

export const DEFAULT_PAYMENT_TERMS: PaymentTermsConfig = {
  advancePct: 15,
  billingCycleMonths: 1,
  paymentLagDays: 30,
  retentionPct: 5,
  retentionReleaseMonthsAfterCompletion: 12,
  settlementLagMonthsAfterCompletion: 1,
};

export const DEFAULT_GROUP_PAYMENT_TERMS: Partial<Record<CostGroupId, Partial<PaymentTermsConfig>>> = {
  land: { advancePct: 100, billingCycleMonths: 1, paymentLagDays: 0, retentionPct: 0, retentionReleaseMonthsAfterCompletion: 0 },
  construction: { advancePct: 15, billingCycleMonths: 1, paymentLagDays: 30, retentionPct: 5, retentionReleaseMonthsAfterCompletion: 12 },
  equipment: { advancePct: 20, billingCycleMonths: 2, paymentLagDays: 30, retentionPct: 5, retentionReleaseMonthsAfterCompletion: 12 },
  qlda: { advancePct: 0, billingCycleMonths: 1, paymentLagDays: 15, retentionPct: 0, retentionReleaseMonthsAfterCompletion: 0 },
  consulting: { advancePct: 20, billingCycleMonths: 2, paymentLagDays: 15, retentionPct: 0, retentionReleaseMonthsAfterCompletion: 0 },
  other: { advancePct: 0, billingCycleMonths: 1, paymentLagDays: 15, retentionPct: 0, retentionReleaseMonthsAfterCompletion: 0 },
};

/** Domain-appropriate default Accrual curve (NOT blindly even!) */
export function defaultAccrualCurveForGroup(group: CostGroupId): DistributionCurve {
  switch (group) {
    case 'land':
      return 'descending';
    case 'construction':
      return 'bell';
    case 'equipment':
      return 'ascending';
    case 'consulting':
      return 'ascending';
    case 'qlda':
      return 'bell';
    default:
      return 'bell';
  }
}

export function getDefaultCostAllocationConfig(): CostAllocationWorkspaceConfig {
  return {
    defaultPaymentTerms: { ...DEFAULT_PAYMENT_TERMS },
    byGroupPaymentTerms: JSON.parse(JSON.stringify(DEFAULT_GROUP_PAYMENT_TERMS)),
    rules: {},
    manualAccrualOverrides: {},
  };
}

export function resolvePaymentTerms(
  group: CostGroupId,
  config: CostAllocationWorkspaceConfig,
  override?: Partial<PaymentTermsConfig>
): PaymentTermsConfig {
  return {
    ...DEFAULT_PAYMENT_TERMS,
    ...config.defaultPaymentTerms,
    ...(config.byGroupPaymentTerms?.[group] ?? {}),
    ...(override ?? {}),
  };
}

/** Find index of the period bucket overlapping [startIso, endIso], clamped cleanly to [0, len-1] */
function findBucketIndexForDate(buckets: TimelinePeriodBucket[], iso: string): number {
  for (let i = 0; i < buckets.length; i++) {
    if (iso <= buckets[i].endDate) return i;
  }
  return Math.max(0, buckets.length - 1);
}

/** Overlap calendar days between two inclusive ISO date spans */
function overlapDays(aStart: string, aEnd: string, bStart: string, bEnd: string): number {
  const s = aStart > bStart ? aStart : bStart;
  const e = aEnd < bEnd ? aEnd : bEnd;
  if (e < s) return 0;
  return calendarDaysBetween(s, e) + 1;
}

/** Advance a bucket index by approximate months based on granularity */
function shiftBucketByMonths(
  idx: number,
  months: number,
  buckets: TimelinePeriodBucket[],
  granularity: 'month' | 'quarter' | 'year'
): number {
  if (buckets.length === 0) return 0;
  const step =
    granularity === 'year'
      ? Math.round(months / 12)
      : granularity === 'quarter'
      ? Math.round(months / 3)
      : Math.round(months);
  return Math.max(0, Math.min(buckets.length - 1, idx + step));
}

function emptyGroupRecord(): Record<CostGroupId, number> {
  return { land: 0, construction: 0, equipment: 0, qlda: 0, consulting: 0, other: 0 };
}

/**
 * Allocate ONE single source total over periods using exact linked task calendar spans & curve.
 * Preserves exact sum === total (rounding adjustment absorbed on last active bucket).
 */
function allocateAccrualAcrossBuckets(
  sourceTotal: number,
  linkedTasks: ScheduleTask[],
  cpm: CpmScheduleResult,
  buckets: TimelinePeriodBucket[],
  curve: DistributionCurve,
  basis: 'progress_curve' | 'wbs_weight' | 'qty_ratio',
  taskWeights: Record<string, number> | undefined,
  manualOverrides?: Record<string, number>
): number[] {
  const out = new Array(buckets.length).fill(0);
  if (buckets.length === 0 || Math.abs(sourceTotal) < 1e-9) return out;

  // Apply task-weighted split if multiple tasks linked
  const validTasks = linkedTasks
    .map((t) => ({ task: t, comp: cpm.taskMap.get(t.id) }))
    .filter((x): x is { task: ScheduleTask; comp: NonNullable<typeof x.comp> } => Boolean(x.comp));

  if (validTasks.length === 0) {
    // Fallback to entire project span using chosen curve (never silent uniform drop)
    const ws = buildCurveWeights(curve, buckets.length);
    for (let i = 0; i < buckets.length; i++) out[i] = sourceTotal * ws[i];
  } else {
    const rawWeights = validTasks.map((x) => {
      if (taskWeights && typeof taskWeights[x.task.id] === 'number' && taskWeights[x.task.id] > 0) {
        return taskWeights[x.task.id];
      }
      if (basis === 'wbs_weight') return Math.max(0.1, x.task.weight ?? 1);
      if (basis === 'qty_ratio') return Math.max(1, x.comp.durationDays || 1);
      return Math.max(0.1, x.task.weight ?? x.comp.durationDays ?? 1);
    });
    const wSum = rawWeights.reduce((a, b) => a + b, 0) || 1;

    validTasks.forEach(({ task, comp }, tIdx) => {
      const share = sourceTotal * (rawWeights[tIdx] / wSum);
      const activeIdxs: number[] = [];
      const overlaps: number[] = [];

      for (let bi = 0; bi < buckets.length; bi++) {
        const b = buckets[bi];
        const ov = overlapDays(comp.esDate, comp.efDate, b.startDate, b.endDate);
        if (ov > 0) {
          activeIdxs.push(bi);
          overlaps.push(ov);
        }
      }

      if (activeIdxs.length === 0) {
        const fallbackIdx = findBucketIndexForDate(buckets, comp.esDate);
        out[fallbackIdx] += share;
        return;
      }

      // Combine calendar overlap fraction with chosen curve weight!
      const effectiveCurve = curve || task.accrualCurve || 'bell';
      const curveW = buildCurveWeights(effectiveCurve, activeIdxs.length, tIdx + 1);
      const combined = overlaps.map((ov, i) => ov * curveW[i]);
      const combSum = combined.reduce((a, b) => a + b, 0) || 1;
      activeIdxs.forEach((bi, i) => {
        out[bi] += share * (combined[i] / combSum);
      });
    });
  }

  // Respect optional manual Accrual overrides while rebalancing remaining buckets to preserve exact sourceTotal!
  if (manualOverrides && Object.keys(manualOverrides).length > 0) {
    let lockedSum = 0;
    const lockedSet = new Set<number>();
    buckets.forEach((b, i) => {
      if (Object.prototype.hasOwnProperty.call(manualOverrides, b.key)) {
        const val = Math.max(0, manualOverrides[b.key]);
        out[i] = val;
        lockedSum += val;
        lockedSet.add(i);
      }
    });
    const remainingBudget = Math.max(0, sourceTotal - lockedSum);
    const unlockedIdxs = buckets.map((_, i) => i).filter((i) => !lockedSet.has(i));
    const unlockedCurSum = unlockedIdxs.reduce((s, i) => s + out[i], 0);
    if (unlockedIdxs.length > 0) {
      if (unlockedCurSum > 1e-9) {
        unlockedIdxs.forEach((i) => {
          out[i] = (out[i] / unlockedCurSum) * remainingBudget;
        });
      } else {
        const share = remainingBudget / unlockedIdxs.length;
        unlockedIdxs.forEach((i) => {
          out[i] = share;
        });
      }
    }
  }

  // Exact reconciliation guard (no floating drift!)
  const sum = out.reduce((a, b) => a + b, 0);
  const diff = sourceTotal - sum;
  if (Math.abs(diff) > 1e-10) {
    let lastActive = out.length - 1;
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i] > 0) {
        lastActive = i;
        break;
      }
    }
    out[lastActive] = Math.max(0, out[lastActive] + diff);
  }
  return out;
}

/**
 * Layer 2: Transform Layer 1 Accrual into actual Payment / Cash Outflow schedule.
 * Models:
 *   1. Advance payment (paid at start bucket of work)
 *   2. Progress billing (grouped by billingCycleMonths, delayed by paymentLagDays)
 *      with proportional advance recoupment & warranty retention holdback
 *   3. Retention release (after retentionReleaseMonthsAfterCompletion from final work period)
 * Strictly preserves sum(paymentByPeriod) === sum(accrualByPeriod) === sourceTotal!
 */
function computePaymentFromAccrual(
  accrual: number[],
  sourceTotal: number,
  terms: PaymentTermsConfig,
  buckets: TimelinePeriodBucket[],
  granularity: 'month' | 'quarter' | 'year'
): {
  payment: number[];
  advance: number[];
  progressPaid: number[];
  retentionHeld: number[];
  retentionReleased: number[];
} {
  const n = buckets.length;
  const payment = new Array(n).fill(0);
  const advance = new Array(n).fill(0);
  const progressPaid = new Array(n).fill(0);
  const retentionHeld = new Array(n).fill(0);
  const retentionReleased = new Array(n).fill(0);

  if (n === 0 || Math.abs(sourceTotal) < 1e-9) {
    return { payment, advance, progressPaid, retentionHeld, retentionReleased };
  }

  const advPct = Math.max(0, Math.min(100, terms.advancePct || 0)) / 100;
  const retPct = Math.max(0, Math.min(30, terms.retentionPct || 0)) / 100;
  const effectiveRetPct = Math.min(retPct, Math.max(0, 1 - advPct));
  const lagMonths = Math.round((terms.paymentLagDays || 0) / 30);
  const cycleBuckets =
    granularity === 'year'
      ? 1
      : granularity === 'quarter'
      ? Math.max(1, Math.round((terms.billingCycleMonths || 1) / 3))
      : Math.max(1, Math.round(terms.billingCycleMonths || 1));

  const firstActive = Math.max(0, accrual.findIndex((v) => v > 1e-9));
  let lastActive = n - 1;
  for (let i = n - 1; i >= 0; i--) {
    if (accrual[i] > 1e-9) {
      lastActive = i;
      break;
    }
  }

  // 1. Advance payment at work start
  const advanceAmt = sourceTotal * advPct;
  if (advanceAmt > 1e-9) {
    advance[firstActive] += advanceAmt;
    payment[firstActive] += advanceAmt;
  }

  // 2. Progress billing cycles (recoup advance & withhold retention proportionally)
  let totalRetHeld = 0;
  let cycleAcc = 0;
  for (let i = firstActive; i <= lastActive; i++) {
    cycleAcc += accrual[i];
    const isCycleEnd = ((i - firstActive + 1) % cycleBuckets === 0) || i === lastActive;
    if (isCycleEnd && cycleAcc > 1e-9) {
      const heldThis = cycleAcc * effectiveRetPct;
      const recoupThis = cycleAcc * advPct;
      const netProgressCash = Math.max(0, cycleAcc - recoupThis - heldThis);
      const payIdx = shiftBucketByMonths(i, lagMonths, buckets, granularity);

      progressPaid[payIdx] += netProgressCash;
      payment[payIdx] += netProgressCash;
      retentionHeld[i] += heldThis;
      totalRetHeld += heldThis;
      cycleAcc = 0;
    }
  }

  // 3. Release warranty retention after completion
  if (totalRetHeld > 1e-9) {
    const releaseMonths = Math.max(0, terms.retentionReleaseMonthsAfterCompletion || 0);
    const releaseIdx = shiftBucketByMonths(lastActive, releaseMonths, buckets, granularity);
    retentionReleased[releaseIdx] += totalRetHeld;
    payment[releaseIdx] += totalRetHeld;
  }

  // Exact reconciliation guard so ∑ Payment === sourceTotal
  const pSum = payment.reduce((a, b) => a + b, 0);
  const diff = sourceTotal - pSum;
  if (Math.abs(diff) > 1e-9) {
    const adjIdx = totalRetHeld > 1e-9
      ? shiftBucketByMonths(lastActive, Math.max(0, terms.retentionReleaseMonthsAfterCompletion || 0), buckets, granularity)
      : shiftBucketByMonths(lastActive, lagMonths, buckets, granularity);
    payment[adjIdx] = Math.max(0, payment[adjIdx] + diff);
    if (totalRetHeld <= 1e-9) progressPaid[adjIdx] = Math.max(0, progressPaid[adjIdx] + diff);
  }

  return { payment, advance, progressPaid, retentionHeld, retentionReleased };
}

/**
 * Compute full two-layer Cost Allocation (Layer 1: Accrual vs Layer 2: Payment)
 * strictly aligned with Master Schedule CPM & single ProjectTimelineConfig.
 * Source totals come READ-ONLY from legacy `FsResult.costRows` (never mutates fsEngine.ts!).
 */
export function computeTwoLayerCostAllocation(
  fsResult: FsResult,
  cpm: CpmScheduleResult,
  tasks: ScheduleTask[],
  config: CostAllocationWorkspaceConfig,
  granularity: 'month' | 'quarter' | 'year'
): CostAllocationResult {
  // Ensure tail covers longest retention release window across all groups
  const maxTailMonths = Math.max(
    12,
    (config.defaultPaymentTerms?.retentionReleaseMonthsAfterCompletion ?? 12) + 3,
    ...Object.values(config.byGroupPaymentTerms ?? {}).map(
      (t) => (t?.retentionReleaseMonthsAfterCompletion ?? 0) + 3
    )
  );
  const buckets = buildTimelinePeriodBuckets(cpm.config, cpm.projectFinishDate, granularity, maxTailMonths);

  // Reverse index: costItemId -> tasks linking it
  const autoTasksByCost = new Map<string, ScheduleTask[]>();
  for (const t of tasks) {
    if (t.taskType === 'summary') continue;
    for (const cid of t.linkedCostItemIds ?? []) {
      const arr = autoTasksByCost.get(cid) ?? [];
      arr.push(t);
      autoTasksByCost.set(cid, arr);
    }
  }

  const rows: AllocatedCostRow[] = fsResult.costRows.map((cr) => {
    const item = cr.item;
    const rule = config.rules[item.id];
    const sourceTotal = Math.max(0, cr.baseWithVat);

    const linkedTasks =
      rule?.taskIds && rule.taskIds.length > 0
        ? tasks.filter((t) => rule.taskIds.includes(t.id) && t.taskType !== 'summary')
        : autoTasksByCost.get(item.id) ?? [];

    const basis = rule?.basis ?? 'progress_curve';
    const hasOverride = Boolean(rule?.curveOverride && rule?.curve);
    const taskDefaultCurve = linkedTasks[0]?.accrualCurve;
    const curve: DistributionCurve = hasOverride
      ? rule!.curve
      : taskDefaultCurve ?? defaultAccrualCurveForGroup(item.group);
    const effectiveCurveSource: AllocatedCostRow['effectiveCurveSource'] = hasOverride
      ? 'cost_override'
      : taskDefaultCurve
      ? 'task_default'
      : 'group_default';
    const terms = resolvePaymentTerms(item.group, config, rule?.paymentTermsOverride);

    const accrualByPeriod = allocateAccrualAcrossBuckets(
      sourceTotal,
      linkedTasks,
      cpm,
      buckets,
      curve,
      basis,
      rule?.taskWeights,
      config.manualAccrualOverrides?.[item.id]
    );
    const payRes = computePaymentFromAccrual(accrualByPeriod, sourceTotal, terms, buckets, granularity);

    const accrualTotal = accrualByPeriod.reduce((a, b) => a + b, 0);
    const paymentTotal = payRes.payment.reduce((a, b) => a + b, 0);
    const hasCustomPaymentTerms = Boolean(
      rule?.paymentTermsOverride && Object.keys(rule.paymentTermsOverride).length > 0
    );

    // 5-tier cost control + honest Actual/Forecast series (zero synthetic data!)
    const approvedBudget = sourceTotal;
    const revisedBudget =
      typeof rule?.revisedBudget === 'number' && Number.isFinite(rule.revisedBudget) && rule.revisedBudget >= 0
        ? rule.revisedBudget
        : approvedBudget;
    const committedCost =
      typeof rule?.committedCost === 'number' && Number.isFinite(rule.committedCost) && rule.committedCost >= 0
        ? rule.committedCost
        : 0;
    const settlementStatus: SettlementStatus = rule?.settlementStatus ?? 'pending';

    // Determine cutoff bucket index from Data Date
    const cutoffIdx = findBucketIndexForDate(buckets, cpm.config.dataDate);

    // Actual Accrual per period (explicit per-period map -> scalar total spread over elapsed -> 0)
    const actualAccrualByPeriod = new Array(buckets.length).fill(0);
    if (rule?.actualAccrualByPeriod && Object.keys(rule.actualAccrualByPeriod).length > 0) {
      buckets.forEach((b, i) => {
        if (typeof rule.actualAccrualByPeriod?.[b.key] === 'number') {
          actualAccrualByPeriod[i] = Math.max(0, rule.actualAccrualByPeriod[b.key]);
        }
      });
    } else if (typeof rule?.actualAccrual === 'number' && rule.actualAccrual > 0) {
      const elapsedSum = accrualByPeriod.slice(0, cutoffIdx + 1).reduce((a, b) => a + b, 0);
      if (elapsedSum > 1e-9) {
        for (let i = 0; i <= cutoffIdx; i++) {
          actualAccrualByPeriod[i] = (accrualByPeriod[i] / elapsedSum) * rule.actualAccrual;
        }
      } else {
        actualAccrualByPeriod[cutoffIdx] = rule.actualAccrual;
      }
    }

    // Actual Payment per period (explicit per-period map -> scalar total spread over elapsed -> 0)
    const actualPaymentByPeriod = new Array(buckets.length).fill(0);
    if (rule?.actualPaymentByPeriod && Object.keys(rule.actualPaymentByPeriod).length > 0) {
      buckets.forEach((b, i) => {
        if (typeof rule.actualPaymentByPeriod?.[b.key] === 'number') {
          actualPaymentByPeriod[i] = Math.max(0, rule.actualPaymentByPeriod[b.key]);
        }
      });
    } else if (typeof rule?.actualPayment === 'number' && rule.actualPayment > 0) {
      const elapsedSum = payRes.payment.slice(0, cutoffIdx + 1).reduce((a, b) => a + b, 0);
      if (elapsedSum > 1e-9) {
        for (let i = 0; i <= cutoffIdx; i++) {
          actualPaymentByPeriod[i] = (payRes.payment[i] / elapsedSum) * rule.actualPayment;
        }
      } else {
        actualPaymentByPeriod[cutoffIdx] = rule.actualPayment;
      }
    }

    const actualAccrualTotal = actualAccrualByPeriod.reduce((a, b) => a + b, 0);
    const actualPaymentTotal = actualPaymentByPeriod.reduce((a, b) => a + b, 0);

    // Forecast Accrual per period = Actual up to cutoff + remaining planned (re-scaled to revisedBudget when no overrun yet)
    const remainingPlannedAccrual = accrualByPeriod.slice(cutoffIdx + 1).reduce((a, b) => a + b, 0);
    const forecastAccrualTotal = Math.max(revisedBudget, actualAccrualTotal + remainingPlannedAccrual);
    const etcAccrual = Math.max(0, forecastAccrualTotal - actualAccrualTotal);
    const forecastAccrualByPeriod = new Array(buckets.length).fill(0);
    for (let i = 0; i < buckets.length; i++) {
      if (i <= cutoffIdx) {
        // Past/current period uses Actual if entered, else Planned Accrual as baseline expectation
        forecastAccrualByPeriod[i] = actualAccrualTotal > 0 ? actualAccrualByPeriod[i] : accrualByPeriod[i];
      } else if (remainingPlannedAccrual > 1e-9) {
        forecastAccrualByPeriod[i] = (accrualByPeriod[i] / remainingPlannedAccrual) * (actualAccrualTotal > 0 ? etcAccrual : remainingPlannedAccrual);
      }
    }
    const forecastAccrualNormTotal =
      actualAccrualTotal > 0
        ? actualAccrualTotal + forecastAccrualByPeriod.slice(cutoffIdx + 1).reduce((a, b) => a + b, 0)
        : Math.max(revisedBudget, accrualTotal);

    // Forecast Payment per period = Actual paid up to cutoff + remaining planned payment
    const remainingPlannedPayment = payRes.payment.slice(cutoffIdx + 1).reduce((a, b) => a + b, 0);
    const forecastPaymentTotal =
      actualPaymentTotal > 0
        ? Math.max(revisedBudget, actualPaymentTotal + remainingPlannedPayment)
        : Math.max(revisedBudget, paymentTotal);
    const etcPayment = Math.max(0, forecastPaymentTotal - actualPaymentTotal);
    const forecastPaymentByPeriod = new Array(buckets.length).fill(0);
    for (let i = 0; i < buckets.length; i++) {
      if (i <= cutoffIdx) {
        forecastPaymentByPeriod[i] = actualPaymentTotal > 0 ? actualPaymentByPeriod[i] : payRes.payment[i];
      } else if (remainingPlannedPayment > 1e-9) {
        forecastPaymentByPeriod[i] = (payRes.payment[i] / remainingPlannedPayment) * (actualPaymentTotal > 0 ? etcPayment : remainingPlannedPayment);
      }
    }

    const effectiveFac = Math.max(revisedBudget, actualAccrualTotal > 0 ? forecastAccrualNormTotal : accrualTotal);
    const remainingCost = Math.max(0, effectiveFac - actualAccrualTotal);

    // Linked 3D blocks (explicit rule -> task links -> CostItem.targetId if targetType==='block')
    const blockIds = Array.from(
      new Set([
        ...(rule?.linkedBlockIds ?? []),
        ...linkedTasks.flatMap((t) => t.linkedBlockIds ?? []),
        ...(item.targetType === 'block' && item.targetId ? [item.targetId] : []),
      ])
    );

    return {
      costItemId: item.id,
      code: item.code,
      name: item.name,
      group: item.group,
      packageCode: rule?.packageCode,
      sourceTotal,
      linkedTaskIds: linkedTasks.map((t) => t.id),
      linkedTaskLabels: linkedTasks.map((t) => `${t.wbsCode} ${t.name}`),
      linkedBlockIds: blockIds,
      basis,
      curve,
      curveIsOverridden: hasOverride,
      linkedTaskDefaultCurve: taskDefaultCurve,
      effectiveCurveSource,
      paymentTerms: terms,
      hasCustomPaymentTerms,
      accrualByPeriod,
      accrualTotal,
      accrualDiff: Number((accrualTotal - sourceTotal).toFixed(6)),
      paymentByPeriod: payRes.payment,
      paymentTotal,
      paymentDiff: Number((paymentTotal - sourceTotal).toFixed(6)),
      advanceByPeriod: payRes.advance,
      progressPaidByPeriod: payRes.progressPaid,
      retentionHeldByPeriod: payRes.retentionHeld,
      retentionReleasedByPeriod: payRes.retentionReleased,
      approvedBudget,
      revisedBudget,
      committedCost,
      plannedAccrualTotal: accrualTotal,
      actualAccrualTotal,
      forecastAccrualTotal: effectiveFac,
      remainingCost,
      varianceVsApproved: effectiveFac - approvedBudget,
      varianceVsRevised: effectiveFac - revisedBudget,
      plannedPaymentTotal: paymentTotal,
      actualPaymentTotal,
      forecastPaymentTotal,
      actualAccrualByPeriod,
      forecastAccrualByPeriod,
      actualPaymentByPeriod,
      forecastPaymentByPeriod,
      settlementStatus,
    };
  });

  // Aggregate per-period summaries (Accrual vs Payment strictly separated!)
  const periodSummaries: PeriodAllocationSummary[] = [];
  let accCum = 0;
  let payCum = 0;
  let actAccCum = 0;
  let fcstAccCum = 0;
  let actPayCum = 0;
  let fcstPayCum = 0;
  let retHeldCum = 0;
  const sourceGrandTotal = rows.reduce((s, r) => s + r.sourceTotal, 0);

  // Precompute planned & actual cumulative progress curve across buckets
  const workComps = cpm.computedTasks.filter((c) => !c.isSummary && !c.isMilestone);
  const totalWorkDur = workComps.reduce((s, c) => s + Math.max(1, c.durationDays), 0) || 1;

  for (let i = 0; i < buckets.length; i++) {
    const b = buckets[i];
    const byGrp = emptyGroupRecord();
    let acc = 0;
    let pay = 0;
    let actAcc = 0;
    let fcstAcc = 0;
    let actPay = 0;
    let fcstPay = 0;
    let adv = 0;
    let progPaid = 0;
    let retHeld = 0;
    let retRel = 0;

    for (const r of rows) {
      acc += r.accrualByPeriod[i] ?? 0;
      byGrp[r.group] += r.accrualByPeriod[i] ?? 0;
      pay += r.paymentByPeriod[i] ?? 0;
      actAcc += r.actualAccrualByPeriod[i] ?? 0;
      fcstAcc += r.forecastAccrualByPeriod[i] ?? 0;
      actPay += r.actualPaymentByPeriod[i] ?? 0;
      fcstPay += r.forecastPaymentByPeriod[i] ?? 0;
      adv += r.advanceByPeriod[i] ?? 0;
      progPaid += r.progressPaidByPeriod[i] ?? 0;
      retHeld += r.retentionHeldByPeriod[i] ?? 0;
      retRel += r.retentionReleasedByPeriod[i] ?? 0;
    }

    accCum += acc;
    payCum += pay;
    actAccCum += actAcc;
    fcstAccCum += fcstAcc;
    actPayCum += actPay;
    fcstPayCum += fcstPay;
    retHeldCum += retHeld - retRel;

    // Planned S-curve % at end of bucket b
    let plannedSum = 0;
    let actualSum = 0;
    for (const c of workComps) {
      const span = Math.max(1, calendarDaysBetween(c.esDate, c.efDate) + 1);
      const doneCal =
        b.endDate < c.esDate
          ? 0
          : b.endDate >= c.efDate
          ? span
          : calendarDaysBetween(c.esDate, b.endDate) + 1;
      plannedSum += (doneCal / span) * 100 * c.durationDays;

      // Actual S-curve stops progressing past Data Date
      if (b.startDate <= cpm.config.dataDate) {
        actualSum += c.effectiveProgressPct * c.durationDays * (b.endDate >= cpm.config.dataDate ? 1 : Math.min(1, doneCal / span));
      } else {
        actualSum += c.effectiveProgressPct * c.durationDays;
      }
    }

    periodSummaries.push({
      period: b,
      accrual: Number(acc.toFixed(4)),
      accrualCumulative: Number(accCum.toFixed(4)),
      accrualByGroup: byGrp,
      payment: Number(pay.toFixed(4)),
      paymentCumulative: Number(payCum.toFixed(4)),
      actualAccrual: Number(actAcc.toFixed(4)),
      actualAccrualCumulative: Number(actAccCum.toFixed(4)),
      forecastAccrual: Number(fcstAcc.toFixed(4)),
      forecastAccrualCumulative: Number(fcstAccCum.toFixed(4)),
      actualPayment: Number(actPay.toFixed(4)),
      actualPaymentCumulative: Number(actPayCum.toFixed(4)),
      forecastPayment: Number(fcstPay.toFixed(4)),
      forecastPaymentCumulative: Number(fcstPayCum.toFixed(4)),
      advancePaid: Number(adv.toFixed(4)),
      progressPaid: Number(progPaid.toFixed(4)),
      retentionHeld: Number(retHeld.toFixed(4)),
      retentionHeldCumulative: Number(Math.max(0, retHeldCum).toFixed(4)),
      retentionReleased: Number(retRel.toFixed(4)),
      accruedUnpaidBalance: Number((accCum - payCum).toFixed(4)),
      plannedProgressPct: Number((plannedSum / totalWorkDur).toFixed(1)),
      actualProgressPct: Number(Math.min(100, actualSum / totalWorkDur).toFixed(1)),
    });
  }

  let peakPaymentPeriod: { label: string; amount: number } | null = null;
  let peakAccrualPeriod: { label: string; amount: number } | null = null;
  for (const ps of periodSummaries) {
    if (!peakPaymentPeriod || ps.payment > peakPaymentPeriod.amount) {
      peakPaymentPeriod = { label: ps.period.shortLabel, amount: ps.payment };
    }
    if (!peakAccrualPeriod || ps.accrual > peakAccrualPeriod.amount) {
      peakAccrualPeriod = { label: ps.period.shortLabel, amount: ps.accrual };
    }
  }

  const accrualGrandTotal = rows.reduce((s, r) => s + r.accrualTotal, 0);
  const paymentGrandTotal = rows.reduce((s, r) => s + r.paymentTotal, 0);
  const approvedBudgetTotal = rows.reduce((s, r) => s + r.approvedBudget, 0);
  const revisedBudgetTotal = rows.reduce((s, r) => s + r.revisedBudget, 0);
  const committedCostTotal = rows.reduce((s, r) => s + r.committedCost, 0);
  const actualAccrualGrandTotal = rows.reduce((s, r) => s + r.actualAccrualTotal, 0);
  const actualPaymentGrandTotal = rows.reduce((s, r) => s + r.actualPaymentTotal, 0);
  const forecastAccrualGrandTotal = rows.reduce((s, r) => s + r.forecastAccrualTotal, 0);
  const forecastPaymentGrandTotal = rows.reduce((s, r) => s + r.forecastPaymentTotal, 0);
  const remainingCostTotal = rows.reduce((s, r) => s + r.remainingCost, 0);
  const varianceVsApprovedTotal = forecastAccrualGrandTotal - approvedBudgetTotal;
  const varianceVsRevisedTotal = forecastAccrualGrandTotal - revisedBudgetTotal;
  const maxDiffAccrual = Math.max(0, ...rows.map((r) => Math.abs(r.accrualDiff)));
  const maxDiffPayment = Math.max(0, ...rows.map((r) => Math.abs(r.paymentDiff)));

  // B2: Exact read-only Reconciliation Bridge directly from FsResult.metrics (zero fake balancing items!)
  const gDp1 = fsResult.metrics.gDp1 ?? 0;
  const gDp2 = fsResult.metrics.gDp2 ?? 0;
  const totalContingency = gDp1 + gDp2;
  const prelimTmdtWithVat = fsResult.metrics.prelimTmdtWithVat ?? 0;
  const totalIdc = fsResult.metrics.totalIdc ?? 0;
  const fullTmdt = fsResult.metrics.fullTmdt ?? 0;

  const reconciliationBridge: ReconciliationBridge = {
    allocatedBaseSource: sourceGrandTotal,
    gDp1,
    gDp2,
    totalContingency,
    prelimTmdtWithVat,
    diffPrelim: Number((prelimTmdtWithVat - (sourceGrandTotal + gDp1 + gDp2)).toFixed(6)),
    totalIdc,
    fullTmdt,
    diffFull: Number((fullTmdt - (prelimTmdtWithVat + totalIdc)).toFixed(6)),
    gapToPrelim: Number((prelimTmdtWithVat - sourceGrandTotal).toFixed(4)),
    gapToFull: Number((fullTmdt - sourceGrandTotal).toFixed(4)),
  };

  return {
    periods: buckets,
    rows,
    periodSummaries,
    sourceGrandTotal,
    accrualGrandTotal,
    paymentGrandTotal,
    approvedBudgetTotal,
    revisedBudgetTotal,
    committedCostTotal,
    actualAccrualGrandTotal,
    actualPaymentGrandTotal,
    forecastAccrualGrandTotal,
    forecastPaymentGrandTotal,
    remainingCostTotal,
    varianceVsApprovedTotal,
    varianceVsRevisedTotal,
    totalAdvance: rows.reduce((s, r) => s + r.advanceByPeriod.reduce((a, b) => a + b, 0), 0),
    totalRetentionHeld: rows.reduce((s, r) => s + r.retentionHeldByPeriod.reduce((a, b) => a + b, 0), 0),
    totalRetentionReleased: rows.reduce((s, r) => s + r.retentionReleasedByPeriod.reduce((a, b) => a + b, 0), 0),
    peakPaymentPeriod,
    peakAccrualPeriod,
    reconciledAccrual: Math.abs(accrualGrandTotal - sourceGrandTotal) < 0.005,
    reconciledPayment: Math.abs(paymentGrandTotal - sourceGrandTotal) < 0.005,
    maxDiffAccrual,
    maxDiffPayment,
    reconciliationBridge,
  };
}

/**
 * B4: Compute traceable Control Alerts across Schedule, Cost, Cash Flow & Cross-Module Integration.
 * Clicking any alert traces directly to its source Task, CostItem, or Block 3D!
 */
export function computeCrossModuleAlerts(
  cpm: CpmScheduleResult,
  allocation: CostAllocationResult,
  blocks?: BuildingBlockDef[]
): ControlAlertItem[] {
  const alerts: ControlAlertItem[] = [];

  // 1. Schedule cycle errors (highest severity)
  for (const tid of cpm.cycleTaskIds) {
    const c = cpm.taskMap.get(tid);
    if (!c) continue;
    alerts.push({
      id: `cycle-${tid}`,
      severity: 'critical',
      category: 'schedule',
      title: `Vòng lặp phụ thuộc: ${c.task.wbsCode} ${c.task.name}`,
      detail: 'CPM không thể xác định ES/EF/LS/LF chính xác cho công việc đang nằm trong chu trình.',
      rootCause: 'Liên kết Predecessor tạo thành vòng khép kín.',
      targetType: 'task',
      targetId: tid,
      wbsGroup: c.task.parentId ?? c.task.id,
      blockId: c.linkedBlockIds[0],
    });
  }

  // 2. Delayed & critical-path slipping tasks
  for (const c of cpm.computedTasks) {
    if (c.isSummary || c.hasCycleError) continue;
    if (c.status === 'delayed') {
      const severity = c.isCritical ? 'critical' : 'high';
      alerts.push({
        id: `delay-${c.task.id}`,
        severity,
        category: 'schedule',
        title: `${c.isCritical ? '[Đường găng] ' : ''}Chậm tiến độ: ${c.task.wbsCode} ${c.task.name}`,
        detail:
          c.varianceVsBaselineDays !== null && c.varianceVsBaselineDays > 0
            ? `Dự báo hoàn thành ${c.forecastFinishDate} (trễ +${c.varianceVsBaselineDays} ngày LV so với ${cpm.activeBaseline?.code ?? 'Baseline'}).`
            : `Mới đạt ${c.effectiveProgressPct}% tại Data Date ${cpm.config.dataDate}.`,
        rootCause: c.delayReasons[0] ?? 'Cần rà soát năng lực thi công & phụ thuộc.',
        targetType: 'task',
        targetId: c.task.id,
        wbsGroup: c.task.parentId ?? c.task.id,
        blockId: c.linkedBlockIds[0],
      });
    } else if (c.status === 'on_hold') {
      alerts.push({
        id: `hold-${c.task.id}`,
        severity: 'medium',
        category: 'schedule',
        title: `Đang tạm dừng: ${c.task.wbsCode} ${c.task.name}`,
        detail: `Công việc đang ở trạng thái Tạm dừng (On Hold), Total Float = ${c.totalFloatDays} ngày LV.`,
        rootCause: c.task.remarks || 'Chờ xác nhận hồ sơ hoặc phê duyệt.',
        targetType: 'task',
        targetId: c.task.id,
        wbsGroup: c.task.parentId ?? c.task.id,
        blockId: c.linkedBlockIds[0],
      });
    }
  }

  // 3. Cost variance & unlinked cost items
  for (const r of allocation.rows) {
    if (r.varianceVsApproved > 0.05) {
      alerts.push({
        id: `var-${r.costItemId}`,
        severity: r.varianceVsApproved / Math.max(0.1, r.approvedBudget) > 0.1 ? 'critical' : 'high',
        category: 'cost',
        title: `Vượt ngân sách dự báo (EAC): ${r.code} ${r.name}`,
        detail: `FAC/EAC ${r.forecastAccrualTotal.toFixed(2)} tỷ > NS duyệt ${r.approvedBudget.toFixed(2)} tỷ (+${r.varianceVsApproved.toFixed(2)} tỷ).`,
        rootCause: 'NS điều chỉnh (Revised) hoặc chi phí thực tế cộng ETC vượt ngưỡng được duyệt.',
        targetType: 'cost',
        targetId: r.costItemId,
        costGroup: r.group,
        blockId: r.linkedBlockIds[0],
      });
    }
    if (r.sourceTotal > 0.01 && r.linkedTaskIds.length === 0) {
      alerts.push({
        id: `unlink-${r.costItemId}`,
        severity: 'medium',
        category: 'integration',
        title: `Khoản mục chưa gắn WBS Task: ${r.code} ${r.name}`,
        detail: `Giá trị ${r.sourceTotal.toFixed(2)} tỷ đang phân bổ dự phòng theo toàn thời gian dự án.`,
        rootCause: 'Thiếu ánh xạ CostItem ↔ ScheduleTask trong bảng Dependency Mapping.',
        targetType: 'cost',
        targetId: r.costItemId,
        costGroup: r.group,
        blockId: r.linkedBlockIds[0],
      });
    }
    if (r.actualPaymentTotal > r.actualAccrualTotal + 0.05 && r.actualAccrualTotal > 0) {
      alerts.push({
        id: `overpay-${r.costItemId}`,
        severity: 'medium',
        category: 'cashflow',
        title: `Thực chi vượt giá trị ghi nhận: ${r.code} ${r.name}`,
        detail: `Thực chi ${r.actualPaymentTotal.toFixed(2)} tỷ > Accrual thực tế ${r.actualAccrualTotal.toFixed(2)} tỷ (có thể do tạm ứng).`,
        rootCause: 'Tạm ứng chưa được khấu trừ hết hoặc cần cập nhật nghiệm thu thực tế.',
        targetType: 'cost',
        targetId: r.costItemId,
        costGroup: r.group,
        blockId: r.linkedBlockIds[0],
      });
    }
  }

  // 4. Reconciliation bridge informational notice (explains TMĐT vs CostItems gap honestly)
  const br = allocation.reconciliationBridge;
  if (Math.abs(br.gapToPrelim) > 0.05 || Math.abs(br.totalIdc) > 0.05) {
    alerts.push({
      id: 'bridge-info',
      severity: 'info',
      category: 'integration',
      title: `Giải trình chênh lệch TMĐT ↔ Phân bổ: ${br.gapToPrelim.toFixed(2)} tỷ (sơ bộ) / ${br.gapToFull.toFixed(2)} tỷ (đầy đủ)`,
      detail: `G_DP1 (${br.gDp1.toFixed(2)}) + G_DP2 (${br.gDp2.toFixed(2)}) = ${br.totalContingency.toFixed(2)} tỷ; IDC = ${br.totalIdc.toFixed(2)} tỷ.`,
      rootCause: 'Dự phòng và Lãi vay XD được tách ngoài các dòng CostItems nguồn — kiểm tra đối chiếu = 0.00.',
      targetType: 'cost',
      targetId: allocation.rows[0]?.costItemId ?? '',
    });
  }

  // 5. Blocks without any linked Task or CostItem
  if (blocks && blocks.length > 0) {
    const linkedBlockSet = new Set<string>([
      ...cpm.computedTasks.flatMap((c) => c.linkedBlockIds),
      ...allocation.rows.flatMap((r) => r.linkedBlockIds),
    ]);
    for (const blk of blocks) {
      if (!linkedBlockSet.has(blk.id)) {
        alerts.push({
          id: `blk-unlink-${blk.id}`,
          severity: 'info',
          category: 'integration',
          title: `Block 3D chưa gắn tiến độ/chi phí: ${blk.name}`,
          detail: 'Chưa có WBS Task hoặc CostItem nào trỏ về Block ID này.',
          rootCause: 'Có thể gán liên kết trong mục Cross-Module Dependency Mapping.',
          targetType: 'block',
          targetId: blk.id,
          blockId: blk.id,
        });
      }
    }
  }

  const order: Record<ControlAlertItem['severity'], number> = {
    critical: 0,
    high: 1,
    medium: 2,
    info: 3,
  };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

/**
 * B3: Compute exact Impact Analysis preview BEFORE committing major schedule mutations.
 * Never mutates locked baselines, actuals, or QTO unit prices!
 */
export function computeScheduleImpactPreview(
  actionLabel: string,
  oldTasks: ScheduleTask[],
  newTasks: ScheduleTask[],
  oldConfig: ProjectTimelineConfig,
  newConfig: ProjectTimelineConfig,
  fsResult: FsResult,
  allocConfig: CostAllocationWorkspaceConfig,
  granularity: 'month' | 'quarter' | 'year'
): ScheduleImpactPreview {
  const oldCpm = computeCpmSchedule(oldTasks, oldConfig);
  const newCpm = computeCpmSchedule(newTasks, newConfig);
  const oldAlloc = computeTwoLayerCostAllocation(fsResult, oldCpm, oldTasks, allocConfig, granularity);
  const newAlloc = computeTwoLayerCostAllocation(fsResult, newCpm, newTasks, allocConfig, granularity);

  return {
    actionLabel,
    oldFinishDate: oldCpm.projectFinishDate,
    newFinishDate: newCpm.projectFinishDate,
    finishDeltaWorkingDays: workingDaysOffset(oldCpm.projectFinishDate, newCpm.projectFinishDate, newConfig),
    oldDurationDays: oldCpm.projectDurationWorkingDays,
    newDurationDays: newCpm.projectDurationWorkingDays,
    durationDeltaDays: newCpm.projectDurationWorkingDays - oldCpm.projectDurationWorkingDays,
    oldCriticalCount: oldCpm.criticalTaskIds.length,
    newCriticalCount: newCpm.criticalTaskIds.length,
    oldDelayedCount: oldCpm.delayedTaskIds.length,
    newDelayedCount: newCpm.delayedTaskIds.length,
    oldPeakPaymentLabel: oldAlloc.peakPaymentPeriod?.label ?? '—',
    newPeakPaymentLabel: newAlloc.peakPaymentPeriod?.label ?? '—',
    oldPeakPaymentAmount: oldAlloc.peakPaymentPeriod?.amount ?? 0,
    newPeakPaymentAmount: newAlloc.peakPaymentPeriod?.amount ?? 0,
    oldForecastTotal: oldAlloc.forecastAccrualGrandTotal,
    newForecastTotal: newAlloc.forecastAccrualGrandTotal,
    forecastDelta: newAlloc.forecastAccrualGrandTotal - oldAlloc.forecastAccrualGrandTotal,
    protectedNotice:
      'Baseline đã khóa (BLxx), dữ liệu Actual và đơn giá QTO đã xác nhận sẽ KHÔNG bị tự động thay đổi.',
  };
}

/**
 * Identify Tasks whose linked CostItems resolve to 2+ distinct effective Curves
 * (e.g., some inherited Task default while others have custom per-CostItem overrides).
 * Never auto-overwrites — surfaces clear advisory warning so the user chooses explicitly!
 */
export function computeTaskCurveWarnings(
  allocation: CostAllocationResult
): Map<string, { curves: DistributionCurve[]; mismatchedCostIds: string[]; overriddenCostIds: string[] }> {
  const byTask = new Map<
    string,
    { curves: Set<DistributionCurve>; costIds: string[]; overriddenIds: string[] }
  >();

  for (const row of allocation.rows) {
    for (const tid of row.linkedTaskIds) {
      let entry = byTask.get(tid);
      if (!entry) {
        entry = { curves: new Set(), costIds: [], overriddenIds: [] };
        byTask.set(tid, entry);
      }
      entry.curves.add(row.curve);
      entry.costIds.push(row.costItemId);
      if (row.curveIsOverridden) entry.overriddenIds.push(row.costItemId);
    }
  }

  const warnings = new Map<
    string,
    { curves: DistributionCurve[]; mismatchedCostIds: string[]; overriddenCostIds: string[] }
  >();
  for (const [tid, entry] of byTask.entries()) {
    if (entry.curves.size > 1) {
      warnings.set(tid, {
        curves: Array.from(entry.curves),
        mismatchedCostIds: entry.costIds,
        overriddenCostIds: entry.overriddenIds,
      });
    }
  }
  return warnings;
}

