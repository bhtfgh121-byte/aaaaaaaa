import type { CostGroupId, CpmLinkType, DistributionCurve, InvestmentPhaseId } from './fs';

export type WorkingDaysPerWeek = 5 | 6 | 7;
export type ScheduleGranularity = 'day' | 'week' | 'month' | 'quarter' | 'year';
export type ScheduleLang = 'vi' | 'en';
export type ScheduleTaskStatus = 'not_started' | 'in_progress' | 'completed' | 'delayed' | 'on_hold';
export type TaskRiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type SettlementStatus = 'pending' | 'in_progress' | 'settled';

/** Immutable locked baseline snapshot (BL00, BL01, BL02, ...) — NEVER overwritten */
export interface BaselineVersionRecord {
  id: string;
  /** Sequential immutable code e.g. 'BL00', 'BL01', 'BL02' */
  code: string;
  name: string;
  createdAt: string;
  note?: string;
  locked: true;
  projectStartDate: string;
  projectFinishDate: string;
  projectDurationWorkingDays: number;
  taskSnapshots: Record<
    string,
    {
      startDate: string;
      finishDate: string;
      durationDays: number;
    }
  >;
}

/** Extensible WBS Template classification for future multi-template library */
export type WbsTemplateCategory =
  | 'highrise'
  | 'townhouse'
  | 'urban'
  | 'industrial'
  | 'mixed_use'
  | 'custom';

/** Normalized blueprint task inside a reusable WBS template (independent of live project dates/IDs) */
export interface WbsTemplateTaskDef {
  key: string;
  wbsCode: string;
  parentKey?: string;
  level: 1 | 2 | 3;
  name: string;
  taskType: ScheduleTaskType;
  durationDays: number;
  predecessors: Array<{ predecessorKey: string; type: CpmLinkType; lagDays: number }>;
  accrualCurve: DistributionCurve;
  weight?: number;
  /** Heuristic CostGroup hints mapped to live project CostItems at instantiation time */
  costGroupHints?: CostGroupId[];
  costSliceRange?: { group: CostGroupId; startIdx: number; endIdx?: number };
  phaseId?: InvestmentPhaseId;
  isStandardMilestone?: boolean;
  defaultProgressPct?: number;
  milestoneShape?: MilestoneShape;
}

/** Versionable WBS Template entity (clones independently into each project) */
export interface WbsTemplateRecord {
  id: string;
  code: string;
  name: string;
  category: WbsTemplateCategory;
  version: string;
  description: string;
  isBuiltIn: boolean;
  createdAt: string;
  updatedAt: string;
  tasks: WbsTemplateTaskDef[];
}

/** Tracks which template & version a project's independent WBS was initialized from */
export interface AppliedWbsTemplateMeta {
  templateId: string;
  templateCode: string;
  templateName: string;
  templateVersion: string;
  appliedAt: string;
}

/** Single source of time for Master Schedule, Gantt, S-Curve, Accrual & Payment */
export interface ProjectTimelineConfig {
  /** YYYY-MM-DD */
  projectStartDate: string;
  /** Progress cutoff date (YYYY-MM-DD) */
  dataDate: string;
  workingDaysPerWeek: WorkingDaysPerWeek;
  /** ISO dates YYYY-MM-DD excluded as non-working holidays */
  holidays: string[];
  baselineStartDate?: string;
  baselineFinishDate?: string;
  actualStartDate?: string;
  actualFinishDate?: string;
  /** B1: Immutable multi-version baselines (BL00, BL01, BL02...) */
  baselineVersions?: BaselineVersionRecord[];
  /** Currently selected baseline ID for variance comparison */
  activeBaselineId?: string;
  /** B1: Bilingual VI / EN toggle for Đợt B workspace */
  language?: ScheduleLang;
  /** Optional metadata recording which WBS template version seeded this independent project WBS */
  appliedWbsTemplate?: AppliedWbsTemplateMeta;
}

export type ScheduleTaskType = 'summary' | 'task' | 'milestone';
export type MilestoneShape = 'diamond' | 'flag' | 'star' | 'triangle' | 'circle' | 'hexagon';
export type BarNamePosition = 'above' | 'right' | 'left' | 'inside';

/** Step 1: Explicit CPM scheduling constraint modes (backwards-compatible optional on v5) */
export type ScheduleConstraintType = 'ASAP' | 'SNET' | 'FNLT' | 'MSO' | 'MFO';
/** Step 1: Explicit provenance distinguishing CPM auto-calculated dates vs manual user override */
export type ScheduleDateSource = 'auto_cpm' | 'manual_override';

export interface ScheduleConstraintConflict {
  taskId: string;
  taskWbsCode: string;
  constraintType: ScheduleConstraintType;
  constraintDate: string;
  kind:
    | 'pred_pushes_after_mso'
    | 'pred_pushes_after_fnlt'
    | 'pred_pushes_after_mfo'
    | 'snet_earlier_than_pred'
    | 'before_project_start';
  earliestValidByPredDate: string;
  earliestFinishByPredDate: string;
  violationDays: number;
  conflictingPredCodes: string[];
  message: string;
}

export interface TaskPredecessorLink {
  predecessorId: string;
  type: CpmLinkType;
  /** Positive = Lag (working days), Negative = Lead (working days) */
  lagDays: number;
}

/** Independent Master Schedule task entity (decoupled from CostItem) */
export interface ScheduleTask {
  id: string;
  wbsCode: string;
  parentId?: string;
  level: 1 | 2 | 3;
  name: string;
  taskType: ScheduleTaskType;
  /** Working days (0 for milestones) */
  durationDays: number;
  /** Optional start constraint (YYYY-MM-DD) — legacy SNET lower bound kept for v5 compatibility */
  constraintStartDate?: string;
  /** Step 1: Explicit constraint type (defaults to 'ASAP', or 'SNET' when legacy constraintStartDate exists) */
  constraintType?: ScheduleConstraintType;
  /** Step 1: Constraint target date ISO YYYY-MM-DD (used by SNET / FNLT / MSO / MFO) */
  constraintDate?: string;
  /** Step 1: Distinguishes auto CPM calculation vs manual user date edit */
  dateSource?: ScheduleDateSource;
  predecessors: TaskPredecessorLink[];
  baselineStartDate?: string;
  baselineFinishDate?: string;
  actualStartDate?: string;
  actualFinishDate?: string;
  /** 0..100 */
  actualProgressPct: number;
  /** Default work-progress curve when allocating linked costs (Accrual Layer 1) */
  accrualCurve: DistributionCurve;
  /** Relative weight used when distributing a CostItem across multiple tasks */
  weight?: number;
  /** Links to CostItem.id(s) for Accrual & Payment allocation */
  linkedCostItemIds: string[];
  /** B3: Optional links to BuildingBlockDef.id(s) from 02. Design & Planning */
  linkedBlockIds?: string[];
  phaseId?: InvestmentPhaseId;
  note?: string;
  isStandardMilestone?: boolean;
  // B1: Optional extended task management fields (backwards-compatible v5)
  responsible?: string;
  statusOverride?: ScheduleTaskStatus;
  riskLevel?: TaskRiskLevel;
  remarks?: string;
  actualDurationDays?: number;
  forecastStartDate?: string;
  forecastFinishDate?: string;
  /** B1: Optional custom visual styling per task bar / milestone */
  barColor?: string;
  milestoneShape?: MilestoneShape;
}

export interface ComputedScheduleTaskCpm {
  task: ScheduleTask;
  /** Working-day offsets from projectStartDate */
  esDay: number;
  efDay: number;
  lsDay: number;
  lfDay: number;
  durationDays: number;
  totalFloatDays: number;
  freeFloatDays: number;
  isCritical: boolean;
  /** Resolved calendar ISO dates (YYYY-MM-DD) */
  esDate: string;
  efDate: string;
  lsDate: string;
  lfDate: string;
  /** Roll-up progress % (for summary tasks weighted by child durationDays) */
  effectiveProgressPct: number;
  hasCycleError: boolean;
  isSummary: boolean;
  isMilestone: boolean;
  // B1: Extended computed tracking & automated delay diagnostics
  remainingDurationDays: number;
  forecastStartDate: string;
  forecastFinishDate: string;
  baselineStartDate?: string;
  baselineFinishDate?: string;
  status: ScheduleTaskStatus;
  riskLevel: TaskRiskLevel;
  /** Positive = slipping behind baseline (working days), Negative = ahead */
  varianceVsBaselineDays: number | null;
  delayReasons: string[];
  alerts: string[];
  linkedBlockIds: string[];
  // Step 1: Resolved constraint provenance & conflict diagnostics
  effectiveConstraintType: ScheduleConstraintType;
  effectiveConstraintDate?: string;
  dateSource: ScheduleDateSource;
  predDrivenEsDate: string;
  predDrivenEfDate: string;
  constraintConflict: ScheduleConstraintConflict | null;
}

export interface TimelinePeriodBucket {
  index: number;
  /** Stable key e.g. '2026-01', '2026-W05', '2026-Q1', '2026', '2026-01-15' */
  key: string;
  label: string;
  shortLabel: string;
  startDate: string;
  endDate: string;
  /** Total calendar days in bucket */
  calendarDays: number;
  /** Total working days in bucket respecting workingDaysPerWeek & holidays */
  workingDays: number;
}

export interface CpmScheduleResult {
  config: ProjectTimelineConfig;
  computedTasks: ComputedScheduleTaskCpm[];
  taskMap: Map<string, ComputedScheduleTaskCpm>;
  projectStartDate: string;
  projectFinishDate: string;
  projectDurationWorkingDays: number;
  criticalTaskIds: string[];
  cycleTaskIds: string[];
  delayedTaskIds: string[];
  overallActualProgressPct: number;
  overallPlannedProgressPct: number;
  totalMilestones: number;
  activeBaseline: BaselineVersionRecord | null;
  constraintConflicts: ScheduleConstraintConflict[];
}

export interface PaymentTermsConfig {
  /** Advance payment % paid upon task/cost start (0..60) */
  advancePct: number;
  /** Progress billing cycle in months (1, 2, 3, ...) */
  billingCycleMonths: number;
  /** Payment delay after billing/work certification (calendar days) */
  paymentLagDays: number;
  /** Retention % held back for warranty (0..20) */
  retentionPct: number;
  /** Months after linked work completion when retention is released */
  retentionReleaseMonthsAfterCompletion: number;
  /** Months after linked work completion for final settlement billing */
  settlementLagMonthsAfterCompletion: number;
}

export type CostAllocationBasis = 'progress_curve' | 'wbs_weight' | 'qty_ratio';

export interface CostAllocationRule {
  costItemId: string;
  taskIds: string[];
  basis: CostAllocationBasis;
  /** Layer 1 Accrual distribution curve override (only honored when curveOverride === true; otherwise inherits linked Task default) */
  curve: DistributionCurve;
  /** Explicit flag distinguishing custom per-CostItem curve override from inherited Task default */
  curveOverride?: boolean;
  taskWeights?: Record<string, number>;
  /** B2: Per-cost-item / bid-package payment terms override */
  paymentTermsOverride?: Partial<PaymentTermsConfig>;
  // B2 & B3: Optional 5-tier control, actuals, settlement & block links
  packageCode?: string;
  revisedBudget?: number;
  committedCost?: number;
  actualAccrual?: number;
  actualPayment?: number;
  actualAccrualByPeriod?: Record<string, number>;
  actualPaymentByPeriod?: Record<string, number>;
  linkedBlockIds?: string[];
  settlementStatus?: SettlementStatus;
}

export interface CostAllocationWorkspaceConfig {
  defaultPaymentTerms: PaymentTermsConfig;
  byGroupPaymentTerms?: Partial<Record<CostGroupId, Partial<PaymentTermsConfig>>>;
  rules: Record<string, CostAllocationRule>;
  /** Optional manual Accrual overrides (periodKey -> billion VND) */
  manualAccrualOverrides?: Record<string, Record<string, number>>;
}

export interface AllocatedCostRow {
  costItemId: string;
  code: string;
  name: string;
  group: CostGroupId;
  packageCode?: string;
  /** Source cost total (billion VND, with VAT) read from FsResult.costRows */
  sourceTotal: number;
  linkedTaskIds: string[];
  linkedTaskLabels: string[];
  linkedBlockIds: string[];
  basis: CostAllocationBasis;
  curve: DistributionCurve;
  /** True when this CostItem explicitly overrides its linked Task's default curve */
  curveIsOverridden?: boolean;
  /** Default curve of the primary linked Task (for mismatch comparison & reset) */
  linkedTaskDefaultCurve?: DistributionCurve;
  /** Source of effective curve actually used during allocation */
  effectiveCurveSource?: 'cost_override' | 'task_default' | 'group_default';
  paymentTerms: PaymentTermsConfig;
  hasCustomPaymentTerms: boolean;
  /** Layer 1: Planned work progress / Accrual per period (billion VND) */
  accrualByPeriod: number[];
  accrualTotal: number;
  accrualDiff: number;
  /** Layer 2: Planned Cash Outflow / Payment per period (billion VND) */
  paymentByPeriod: number[];
  paymentTotal: number;
  paymentDiff: number;
  /** Layer 2 breakdown per period */
  advanceByPeriod: number[];
  progressPaidByPeriod: number[];
  retentionHeldByPeriod: number[];
  retentionReleasedByPeriod: number[];
  // B2: 5-tier cost control + Actual/Forecast series (billion VND)
  approvedBudget: number;
  revisedBudget: number;
  committedCost: number;
  plannedAccrualTotal: number;
  actualAccrualTotal: number;
  forecastAccrualTotal: number;
  remainingCost: number;
  varianceVsApproved: number;
  varianceVsRevised: number;
  plannedPaymentTotal: number;
  actualPaymentTotal: number;
  forecastPaymentTotal: number;
  actualAccrualByPeriod: number[];
  forecastAccrualByPeriod: number[];
  actualPaymentByPeriod: number[];
  forecastPaymentByPeriod: number[];
  settlementStatus: SettlementStatus;
}

export interface PeriodAllocationSummary {
  period: TimelinePeriodBucket;
  /** Layer 1 (Accrual — Planned) */
  accrual: number;
  accrualCumulative: number;
  accrualByGroup: Record<CostGroupId, number>;
  /** Layer 2 (Payment / Cash Outflow — Planned) */
  payment: number;
  paymentCumulative: number;
  /** B2: Actual & Forecast Accrual / Payment */
  actualAccrual: number;
  actualAccrualCumulative: number;
  forecastAccrual: number;
  forecastAccrualCumulative: number;
  actualPayment: number;
  actualPaymentCumulative: number;
  forecastPayment: number;
  forecastPaymentCumulative: number;
  advancePaid: number;
  progressPaid: number;
  retentionHeld: number;
  retentionHeldCumulative: number;
  retentionReleased: number;
  /** Working capital timing gap = cumulative Accrual - cumulative Payment */
  accruedUnpaidBalance: number;
  /** Planned vs Actual S-Curve % (0..100) based on CPM progress */
  plannedProgressPct: number;
  actualProgressPct: number;
}

/** Exact read-only reconciliation bridge from Allocated CostItems to FS TMĐT */
export interface ReconciliationBridge {
  /** Sum of allocated CostItems (FsResult.costRows.baseWithVat = subtotalBeforeContingencyWithVat) */
  allocatedBaseSource: number;
  /** Dự phòng khối lượng (G_DP1) — intentionally outside CostItem rows */
  gDp1: number;
  /** Dự phòng trượt giá (G_DP2) — intentionally outside CostItem rows */
  gDp2: number;
  /** Sum G_DP1 + G_DP2 */
  totalContingency: number;
  /** TMĐT sơ bộ chưa IDC (allocatedBaseSource + gDp1 + gDp2) */
  prelimTmdtWithVat: number;
  /** Must be 0.00 (prelimTmdtWithVat - (allocatedBaseSource + gDp1 + gDp2)) */
  diffPrelim: number;
  /** Lãi vay trong thời gian XD (IDC) */
  totalIdc: number;
  /** TMĐT đầy đủ (prelimTmdtWithVat + totalIdc) */
  fullTmdt: number;
  /** Must be 0.00 (fullTmdt - (prelimTmdtWithVat + totalIdc)) */
  diffFull: number;
  /** Total outside baseWithVat relative to prelim TMĐT */
  gapToPrelim: number;
  /** Total outside baseWithVat relative to full TMĐT */
  gapToFull: number;
}

export interface CostAllocationResult {
  periods: TimelinePeriodBucket[];
  rows: AllocatedCostRow[];
  periodSummaries: PeriodAllocationSummary[];
  sourceGrandTotal: number;
  accrualGrandTotal: number;
  paymentGrandTotal: number;
  // B2: Grand 5-tier control totals
  approvedBudgetTotal: number;
  revisedBudgetTotal: number;
  committedCostTotal: number;
  actualAccrualGrandTotal: number;
  actualPaymentGrandTotal: number;
  forecastAccrualGrandTotal: number;
  forecastPaymentGrandTotal: number;
  remainingCostTotal: number;
  varianceVsApprovedTotal: number;
  varianceVsRevisedTotal: number;
  totalAdvance: number;
  totalRetentionHeld: number;
  totalRetentionReleased: number;
  peakPaymentPeriod: { label: string; amount: number } | null;
  peakAccrualPeriod: { label: string; amount: number } | null;
  reconciledAccrual: boolean;
  reconciledPayment: boolean;
  maxDiffAccrual: number;
  maxDiffPayment: number;
  reconciliationBridge: ReconciliationBridge;
}

export type AlertSeverity = 'critical' | 'high' | 'medium' | 'info';
export type AlertCategory = 'schedule' | 'cost' | 'cashflow' | 'integration';

export interface ControlAlertItem {
  id: string;
  severity: AlertSeverity;
  category: AlertCategory;
  title: string;
  detail: string;
  rootCause: string;
  targetType: 'task' | 'cost' | 'block';
  targetId: string;
  wbsGroup?: string;
  costGroup?: CostGroupId;
  blockId?: string;
}

export interface ScheduleImpactPreview {
  actionLabel: string;
  oldFinishDate: string;
  newFinishDate: string;
  finishDeltaWorkingDays: number;
  oldDurationDays: number;
  newDurationDays: number;
  durationDeltaDays: number;
  oldCriticalCount: number;
  newCriticalCount: number;
  oldDelayedCount: number;
  newDelayedCount: number;
  oldPeakPaymentLabel: string;
  newPeakPaymentLabel: string;
  oldPeakPaymentAmount: number;
  newPeakPaymentAmount: number;
  oldForecastTotal: number;
  newForecastTotal: number;
  forecastDelta: number;
  protectedNotice: string;
}
