import type { FsMetrics, FsResult, PeriodGranularity } from './fs';
import type { DistributionCurve } from './fs';

/** Toggle between untouched legacy cost timing (`fsEngine.ts`) and CPM/Payment-driven integrated mode */
export type FinancialIntegrationMode = 'legacy' | 'integrated';

/**
 * Cloud-ready execution metadata attached to every C1 integration snapshot.
 * Decoupled from browser globals so C4 can persist identically to PostgreSQL or Firestore.
 */
export interface IntegrationRunMetadata {
  adapterVersion: 'C1.0';
  sourceSchemaVersion: 5;
  mode: FinancialIntegrationMode;
  granularity: PeriodGranularity;
  projectId: string;
  computedAt: string;
  /** Lightweight deterministic hash of key inputs for audit & optimistic conflict detection */
  inputChecksum: string;
  /** Explicit flag proving fsEngine.ts legacy output remains unmutated */
  legacyEnginePreserved: true;
}

/**
 * Cloud-ready Repository Contract (implemented via localStorage in v5;
 * ready for PostgreSQL or Firestore adapter swap in C4 without rewriting C1 logic).
 */
export interface IFsIntegrationPreferencesStore {
  getMode(projectId: string): FinancialIntegrationMode;
  setMode(projectId: string, mode: FinancialIntegrationMode): void;
}

/** Single row in the 3-Way Reconciliation Bridge explaining Accrual vs Payment vs CapEx */
export interface ThreeWayBridgeItem {
  code: string;
  label: string;
  category: 'base' | 'vat' | 'timing' | 'contingency' | 'idc' | 'total' | 'check';
  /** Incurred / earned cost basis (Module 04 Layer 1) */
  accrualValue: number;
  /** Actual cash outflow basis (Module 04 Layer 2) */
  paymentValue: number;
  /** Capitalized investment basis (Module 07 Financial Model) */
  capexValue: number;
  explanation: string;
}

/** Period-by-period comparison across Accrual, Payment, Legacy CapEx, and Integrated Outflow */
export interface PeriodBridgeRow {
  key: string;
  label: string;
  shortLabel: string;
  dominantPhase: string;
  accrualPreVat: number;
  accrualVat: number;
  accrualWithVat: number;
  advancePaid: number;
  progressPaid: number;
  retentionHeld: number;
  retentionReleased: number;
  paymentTotal: number;
  /** Payment minus Accrual(with VAT) in this period — isolates Advance/Retention/Lag timing effect */
  paymentVsAccrualDelta: number;
  contingencyDp1: number;
  escalationDp2: number;
  /** Portion of tail retention release after Module 07's last period rolled into final period */
  tailRetentionRollIn: number;
  legacyCapexNoIdc: number;
  integratedCapexNoIdc: number;
  legacyIdc: number;
  integratedIdc: number;
  legacyDebtClosing: number;
  integratedDebtClosing: number;
}

/** Summary of exact mathematical reconciliations across all 3 bases */
export interface ThreeWayReconciliationSummary {
  totalBasePreVat: number;
  totalVat: number;
  totalBaseWithVat: number;
  totalAccrualWithVat: number;
  totalAdvancePaid: number;
  totalProgressPaid: number;
  totalRetentionHeld: number;
  totalRetentionReleased: number;
  totalPayment: number;
  totalNetRetentionUnsettled: number;
  /** Peak unpaid balance (cumAccrual - cumPayment) reflecting working capital / contractor float */
  peakAccruedUnpaidBalance: number;
  /** Total G_DP1 (quantity contingency) carried from Legacy / FsMetrics */
  totalDp1: number;
  /** Total G_DP2 (escalation) carried from Legacy / FsMetrics */
  totalDp2: number;
  /** Any Module 04 tail retention release beyond Module 07 horizon rolled into final period */
  tailRetentionRollInTotal: number;
  /** Difference: totalAccrualWithVat - totalBaseWithVat (target ≈ 0) */
  diffAccrualVsBaseWithVat: number;
  /** Difference: totalPayment - totalBaseWithVat (target ≈ 0) */
  diffPaymentVsBaseWithVat: number;
  /** Difference: integratedPrelimTmdt - (totalPayment + G_DP1 + G_DP2) (target ≈ 0) */
  diffIntegratedCapexVsPaymentPlusCont: number;
  /** Difference: integratedPrelimTmdt - legacyPrelimTmdt (target ≈ 0) */
  diffIntegratedVsLegacyPrelim: number;
  /** Active curve summary for transparency */
  distinctCurvesUsed: DistributionCurve[];
  bridgeItems: ThreeWayBridgeItem[];
  periodRows: PeriodBridgeRow[];
  isFullyReconciled: boolean;
}

/** Side-by-side KPI comparison between Legacy (untouched fsEngine) and Integrated (04 Payment -> 07) */
export interface FinancialDeltaMetric {
  key: string;
  label: string;
  unit: 'billion' | 'pct' | 'ratio' | 'years';
  legacy: number | null;
  integrated: number | null;
  delta: number | null;
  /** Positive means higher is better (e.g. IRR/NPV), negative means lower is better (e.g. IDC/PeakDebt) */
  betterDirection: 'higher' | 'lower' | 'neutral';
}

export interface C1IntegrationResult {
  metadata: IntegrationRunMetadata;
  legacyResult: FsResult;
  integratedResult: FsResult;
  activeResult: FsResult;
  reconciliation: ThreeWayReconciliationSummary;
  deltas: FinancialDeltaMetric[];
  /** Quick reference metrics snapshots */
  legacyMetrics: FsMetrics;
  integratedMetrics: FsMetrics;
}
