import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  History,
  Languages,
  Layers,
  Link2,
  Plus,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { G8_COST_GROUPS } from '../../data/vnLegalNorms';
import type {
  CostGroupId,
  DistributionCurve,
  FsResult,
  PeriodGranularity,
  ProjectModel,
} from '../../types/fs';
import type {
  ControlAlertItem,
  CostAllocationRule,
  CostAllocationWorkspaceConfig,
  PaymentTermsConfig,
  ProjectTimelineConfig,
  ScheduleGranularity,
  ScheduleImpactPreview,
  ScheduleLang,
  ScheduleTask,
  SettlementStatus,
  WorkingDaysPerWeek,
} from '../../types/schedule';
import {
  buildTimelinePeriodBuckets,
  computeCpmSchedule,
  createImmutableBaselineVersion,
  formatDateDdMmYyyy,
  generateDefaultMasterSchedule,
  getDefaultTimelineConfig,
  saveCurrentAsBaseline,
} from '../../utils/cpmEngine';
import { BUILT_IN_WBS_TEMPLATES, instantiateWbsFromTemplate } from '../../data/wbsTemplates';
import {
  computeCrossModuleAlerts,
  computeScheduleImpactPreview,
  computeTaskCurveWarnings,
  computeTwoLayerCostAllocation,
  getDefaultCostAllocationConfig,
  resolvePaymentTerms,
} from '../../utils/costAllocationEngine';
import { type CurrencyDisplayUnit, fmtBillion, fmtMoney, unitLabel } from '../../utils/format';
import { SCHEDULE_I18N } from '../../utils/scheduleI18n';
import { AllocationView } from '../AllocationView';
import { DateDdMmYyyyInput } from './DateDdMmYyyyInput';
import { MasterScheduleGantt } from './MasterScheduleGantt';
import { ProjectControlPanel } from './ProjectControlPanel';

interface ScheduleCostWorkspaceProps {
  model: ProjectModel;
  result: FsResult;
  granularity: PeriodGranularity;
  onChangeGranularity: (g: PeriodGranularity) => void;
  onChangeModel: (next: ProjectModel, detail?: string) => void;
}

const CURVE_OPTIONS: Array<{ id: DistributionCurve; label: string }> = [
  { id: 'bell', label: 'S-Curve' },
  { id: 'ascending', label: 'Ramp-up ↑' },
  { id: 'descending', label: 'Front-loaded ↓' },
  { id: 'even', label: 'Even' },
  { id: 'random', label: 'Seeded Var' },
];

type PendingChange = {
  preview: ScheduleImpactPreview;
  nextModel: ProjectModel;
  detail: string;
};

function SectionHeader({
  index,
  title,
  subtitle,
  open,
  onToggle,
  rightBadge,
}: {
  index: string;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  rightBadge?: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-800 transition-colors"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {open ? <ChevronDown className="w-4 h-4 text-teal-400 shrink-0" /> : <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />}
        <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-300 font-mono text-[10px] font-bold shrink-0">
          {index}
        </span>
        <div className="min-w-0">
          <div className="text-sm font-bold leading-tight truncate">{title}</div>
          <div className="text-[11px] text-slate-300 truncate">{subtitle}</div>
        </div>
      </div>
      {rightBadge}
    </button>
  );
}

export function ScheduleCostWorkspace({
  model,
  result,
  granularity,
  onChangeGranularity,
  onChangeModel,
}: ScheduleCostWorkspaceProps) {
  // Collapsible sections inside unified workspace (NOT separate sidebar tabs)
  const [openDashboard, setOpenDashboard] = useState(true);
  const [openTimeline, setOpenTimeline] = useState(true);
  const [openGantt, setOpenGantt] = useState(true);
  const [openSCurve, setOpenSCurve] = useState(true);
  const [openAlloc, setOpenAlloc] = useState(true);
  const [openMapping, setOpenMapping] = useState(false);
  const [openLegacyRef, setOpenLegacyRef] = useState(false);

  // Schedule axis supports all 5: day / week / month / quarter / year
  const [axisGran, setAxisGran] = useState<ScheduleGranularity>(
    granularity === 'year' ? 'year' : granularity === 'quarter' ? 'quarter' : granularity === 'day' ? 'day' : 'month'
  );
  useEffect(() => {
    const mapped: ScheduleGranularity =
      granularity === 'year' ? 'year' : granularity === 'quarter' ? 'quarter' : granularity === 'day' ? 'day' : 'month';
    setAxisGran((prev) => (prev === 'week' && granularity === 'month' ? prev : mapped));
  }, [granularity]);
  const [sCurveMode, setSCurveMode] = useState<'both' | 'periodic' | 'cumulative'>('both');
  const [allocTab, setAllocTab] = useState<'control' | 'compare' | 'accrual' | 'payment'>('control');
  const [unit, setUnit] = useState<CurrencyDisplayUnit>('billion');
  const [colWidth, setColWidth] = useState<number>(64);
  const [newHoliday, setNewHoliday] = useState('');
  const [activeTermsGroup, setActiveTermsGroup] = useState<'default' | CostGroupId>('default');
  const [editingCostItemId, setEditingCostItemId] = useState<string | null>(null);
  const [requireImpactConfirm, setRequireImpactConfirm] = useState(true);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);

  // B3 Bidirectional selection & B4 Filters
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [selectedCostItemId, setSelectedCostItemId] = useState<string | null>(null);
  const [wbsGroupFilter, setWbsGroupFilter] = useState<string>('all');
  const [blockFilter, setBlockFilter] = useState<string>('all');
  const [costGroupFilter, setCostGroupFilter] = useState<'all' | CostGroupId>('all');
  const [timeRangeStart, setTimeRangeStart] = useState<string>('');
  const [timeRangeEnd, setTimeRangeEnd] = useState<string>('');

  // B4 Trace alert scrolling state & section refs
  const [traceTaskRequest, setTraceTaskRequest] = useState<{ taskId: string; seq: number } | null>(null);
  const [flashCostItemId, setFlashCostItemId] = useState<string | null>(null);
  const [traceBanner, setTraceBanner] = useState<string | null>(null);
  const [confirmResetWbs, setConfirmResetWbs] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);
  const ganttSectionRef = useRef<HTMLElement | null>(null);
  const allocSectionRef = useRef<HTMLElement | null>(null);
  const mappingSectionRef = useRef<HTMLElement | null>(null);

  // Financial allocation bucket granularity (month / quarter / year)
  const allocGranularity: 'month' | 'quarter' | 'year' =
    axisGran === 'year' ? 'year' : axisGran === 'quarter' ? 'quarter' : 'month';

  const timelineConfig: ProjectTimelineConfig = useMemo(
    () => model.timelineConfig ?? getDefaultTimelineConfig(model),
    [model.timelineConfig, model.startYear, model.startQuarter]
  );

  const lang: ScheduleLang = timelineConfig.language ?? 'vi';
  const t = SCHEDULE_I18N[lang];
  const blocks = model.blocks ?? [];

  const masterTasks: ScheduleTask[] = useMemo(
    () =>
      model.masterTasks && model.masterTasks.length > 0
        ? model.masterTasks
        : generateDefaultMasterSchedule(model, timelineConfig),
    [model.masterTasks, model.costItems.length, timelineConfig.projectStartDate] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const allocConfig: CostAllocationWorkspaceConfig = useMemo(
    () => model.costAllocationConfig ?? getDefaultCostAllocationConfig(),
    [model.costAllocationConfig]
  );

  // Pure CPM calculation (Forward/Backward Pass + Float + Baseline Variance + Delay Root Causes)
  const cpm = useMemo(
    () => computeCpmSchedule(masterTasks, timelineConfig),
    [masterTasks, timelineConfig]
  );

  // Gantt period buckets support ALL 5 granularities (Day/Week/Month/Quarter/Year) + 10-period lead-in buffer so first bar Start Date never clips
  const ganttPeriods = useMemo(
    () => buildTimelinePeriodBuckets(timelineConfig, cpm.projectFinishDate, axisGran, 6, 10),
    [timelineConfig, cpm.projectFinishDate, axisGran]
  );

  // Pure two-layer Cost Allocation + 5-tier control + exact TMĐT Reconciliation Bridge
  const allocation = useMemo(
    () => computeTwoLayerCostAllocation(result, cpm, masterTasks, allocConfig, allocGranularity),
    [result, cpm, masterTasks, allocConfig, allocGranularity]
  );

  // B4 Traceable cross-module alerts
  const alerts = useMemo(
    () => computeCrossModuleAlerts(cpm, allocation, blocks),
    [cpm, allocation, blocks]
  );

  // Curve mismatch warnings per Task (when linked CostItems use different effective curves)
  const taskCurveWarnings = useMemo(() => computeTaskCurveWarnings(allocation), [allocation]);
  const costCurveInfoById = useMemo(() => {
    const map = new Map<string, { curve: DistributionCurve; isOverridden: boolean }>();
    for (const r of allocation.rows) {
      map.set(r.costItemId, { curve: r.curve, isOverridden: Boolean(r.curveIsOverridden) });
    }
    return map;
  }, [allocation.rows]);

  // Bidirectional highlighting sets (B3)
  const highlightedTaskIds = useMemo(() => {
    const s = new Set<string>();
    if (selectedCostItemId) {
      const row = allocation.rows.find((r) => r.costItemId === selectedCostItemId);
      row?.linkedTaskIds.forEach((id) => s.add(id));
    }
    if (blockFilter !== 'all') {
      cpm.computedTasks.forEach((c) => {
        if (c.linkedBlockIds.includes(blockFilter)) s.add(c.task.id);
      });
    }
    return s;
  }, [selectedCostItemId, allocation.rows, blockFilter, cpm.computedTasks]);

  const highlightedCostIds = useMemo(() => {
    const s = new Set<string>();
    if (selectedTaskId) {
      allocation.rows.forEach((r) => {
        if (r.linkedTaskIds.includes(selectedTaskId)) s.add(r.costItemId);
      });
    }
    if (blockFilter !== 'all') {
      allocation.rows.forEach((r) => {
        if (r.linkedBlockIds.includes(blockFilter)) s.add(r.costItemId);
      });
    }
    return s;
  }, [selectedTaskId, allocation.rows, blockFilter]);

  // Axis change syncs legacy FS granularity when compatible
  const handleSelectAxis = (g: ScheduleGranularity) => {
    setAxisGran(g);
    if (g !== 'week') onChangeGranularity(g);
  };

  // Mutators (with optional B3 Impact Analysis confirmation for major edits!)
  const updateTimeline = (patch: Partial<ProjectTimelineConfig>, detail: string, major = false) => {
    const nextCfg: ProjectTimelineConfig = { ...timelineConfig, ...patch };
    const nextModel: ProjectModel = { ...model, timelineConfig: nextCfg, masterTasks };
    if (major && requireImpactConfirm) {
      const preview = computeScheduleImpactPreview(
        detail,
        masterTasks,
        masterTasks,
        timelineConfig,
        nextCfg,
        result,
        allocConfig,
        allocGranularity
      );
      setPendingChange({ preview, nextModel, detail });
      return;
    }
    onChangeModel(nextModel, detail);
  };

  const updateTasks = (nextTasks: ScheduleTask[], detail: string, major = false) => {
    const nextModel: ProjectModel = { ...model, timelineConfig, masterTasks: nextTasks };
    if (major && requireImpactConfirm) {
      const preview = computeScheduleImpactPreview(
        detail,
        masterTasks,
        nextTasks,
        timelineConfig,
        timelineConfig,
        result,
        allocConfig,
        allocGranularity
      );
      // Only prompt modal when there is a meaningful date/critical/cost impact
      if (
        preview.finishDeltaWorkingDays !== 0 ||
        preview.durationDeltaDays !== 0 ||
        preview.oldCriticalCount !== preview.newCriticalCount ||
        preview.oldDelayedCount !== preview.newDelayedCount
      ) {
        setPendingChange({ preview, nextModel, detail });
        return;
      }
    }
    onChangeModel(nextModel, detail);
  };

  const updateAllocConfig = (nextCfg: CostAllocationWorkspaceConfig, detail: string) => {
    onChangeModel({ ...model, timelineConfig, masterTasks, costAllocationConfig: nextCfg }, detail);
  };

  // B1: Lock NEW immutable baseline version (BL00, BL01, BL02...) — NEVER overwrites prior versions!
  const handleLockNewBaseline = (customName?: string) => {
    const { versions, created } = createImmutableBaselineVersion(
      timelineConfig.baselineVersions,
      cpm,
      customName
    );
    const nextTasks = saveCurrentAsBaseline(masterTasks, cpm);
    onChangeModel(
      {
        ...model,
        timelineConfig: {
          ...timelineConfig,
          baselineStartDate: created.projectStartDate,
          baselineFinishDate: created.projectFinishDate,
          baselineVersions: versions,
          activeBaselineId: created.id,
        },
        masterTasks: nextTasks,
      },
      `Khóa phiên bản Baseline mới ${created.code}`
    );
  };

  const handleSelectBaseline = (baselineId: string) => {
    updateTimeline({ activeBaselineId: baselineId || undefined }, 'Chuyển phiên bản Baseline so sánh');
  };

  const showNotice = (msg: string) => {
    setWorkspaceNotice(msg);
    window.setTimeout(() => setWorkspaceNotice(null), 4500);
  };

  // Clone an INDEPENDENT WBS from built-in template registry (WBS-STD-01 v1.0)
  // Always confirmed in-place right beside the button (no hidden top-page banner!)
  const handleConfirmResetDefaultWbs = () => {
    const stdTpl = BUILT_IN_WBS_TEMPLATES[0];
    const { tasks: nextTasks, appliedMeta } = instantiateWbsFromTemplate(stdTpl, model, timelineConfig);
    const nextCfg: ProjectTimelineConfig = {
      ...timelineConfig,
      appliedWbsTemplate: appliedMeta,
    };
    onChangeModel(
      { ...model, timelineConfig: nextCfg, masterTasks: nextTasks },
      `Khởi tạo lại WBS chuẩn ${stdTpl.code} v${stdTpl.version}`
    );
    setConfirmResetWbs(false);
    setSelectedTaskId(null);
    const msCount = nextTasks.filter((tk) => tk.taskType === 'milestone').length;
    showNotice(
      lang === 'vi'
        ? `Đã khởi tạo WBS chuẩn ${stdTpl.code} v${stdTpl.version} (${nextTasks.length} dòng · ${msCount} Milestone) độc lập cho dự án.`
        : `Initialized independent WBS from ${stdTpl.code} v${stdTpl.version} (${nextTasks.length} rows · ${msCount} milestones).`
    );
  };

  // Explicit push: apply a Task's default curve to ALL its linked CostItems (clears their custom curveOverride)
  const handleApplyTaskCurveToCosts = (taskId: string, curve: DistributionCurve) => {
    const task = masterTasks.find((tk) => tk.id === taskId);
    if (!task) return;
    const nextTasks = masterTasks.map((tk) => (tk.id === taskId ? { ...tk, accrualCurve: curve } : tk));
    const linkedIds = new Set<string>(task.linkedCostItemIds ?? []);
    allocation.rows.forEach((r) => {
      if (r.linkedTaskIds.includes(taskId)) linkedIds.add(r.costItemId);
    });
    const nextRules: Record<string, CostAllocationRule> = { ...allocConfig.rules };
    linkedIds.forEach((cid) => {
      const baseRow = allocation.rows.find((r) => r.costItemId === cid);
      const existing: CostAllocationRule = nextRules[cid] ?? {
        costItemId: cid,
        taskIds: baseRow?.linkedTaskIds ?? [taskId],
        basis: 'progress_curve',
        curve,
      };
      nextRules[cid] = { ...existing, curve, curveOverride: false };
    });
    onChangeModel(
      {
        ...model,
        timelineConfig,
        masterTasks: nextTasks,
        costAllocationConfig: { ...allocConfig, rules: nextRules },
      },
      `Áp dụng Curve ${curve} của Task [${task.wbsCode}] cho ${linkedIds.size} CostItem liên kết`
    );
    showNotice(
      lang === 'vi'
        ? `Đã áp dụng Curve "${curve}" của [${task.wbsCode}] cho ${linkedIds.size} CostItem liên kết (đặt lại về theo Task).`
        : `Applied Task [${task.wbsCode}] curve "${curve}" to ${linkedIds.size} linked CostItems.`
    );
  };

  const handleResetCostCurveOverride = (costItemId: string) => {
    const row = allocation.rows.find((r) => r.costItemId === costItemId);
    if (!row) return;
    const existing = allocConfig.rules[costItemId];
    if (!existing) return;
    updateAllocConfig(
      {
        ...allocConfig,
        rules: {
          ...allocConfig.rules,
          [costItemId]: {
            ...existing,
            curve: row.linkedTaskDefaultCurve ?? existing.curve,
            curveOverride: false,
          },
        },
      },
      `Reset Curve khoản mục ${row.code} về mặc định của Task`
    );
    showNotice(
      lang === 'vi'
        ? `Đã reset Curve của ${row.code} về theo Task mặc định.`
        : `Reset ${row.code} curve back to Task default.`
    );
  };

  // Active Payment Terms editor (default or group)
  const activePaymentTerms: PaymentTermsConfig = useMemo(() => {
    if (activeTermsGroup === 'default') return allocConfig.defaultPaymentTerms;
    return resolvePaymentTerms(activeTermsGroup, allocConfig);
  }, [activeTermsGroup, allocConfig]);

  const updateActivePaymentTerms = (patch: Partial<PaymentTermsConfig>) => {
    if (activeTermsGroup === 'default') {
      updateAllocConfig(
        {
          ...allocConfig,
          defaultPaymentTerms: { ...allocConfig.defaultPaymentTerms, ...patch },
        },
        'Cập nhật điều khoản thanh toán mặc định'
      );
    } else {
      updateAllocConfig(
        {
          ...allocConfig,
          byGroupPaymentTerms: {
            ...(allocConfig.byGroupPaymentTerms ?? {}),
            [activeTermsGroup]: {
              ...(allocConfig.byGroupPaymentTerms?.[activeTermsGroup] ?? {}),
              ...patch,
            },
          },
        },
        `Cập nhật điều khoản thanh toán nhóm ${activeTermsGroup}`
      );
    }
  };

  const updateItemRule = (costItemId: string, patch: Partial<CostAllocationRule>) => {
    const baseRow = allocation.rows.find((r) => r.costItemId === costItemId);
    const existing: CostAllocationRule = allocConfig.rules[costItemId] ?? {
      costItemId,
      taskIds: baseRow?.linkedTaskIds ?? [],
      basis: 'progress_curve',
      curve: baseRow?.curve ?? 'bell',
    };
    updateAllocConfig(
      {
        ...allocConfig,
        rules: {
          ...allocConfig.rules,
          [costItemId]: { ...existing, ...patch },
        },
      },
      'Cập nhật quy tắc phân bổ khoản mục'
    );
  };

  // B4 Trace alert drill-down — ACTUALLY clears filters, opens section, scrolls smoothly & flashes exact target row!
  const handleTraceAlert = (alert: ControlAlertItem) => {
    setWbsGroupFilter('all');
    setCostGroupFilter('all');
    if (alert.targetType !== 'block') setBlockFilter('all');

    setTraceBanner(
      lang === 'vi'
        ? `Đang truy vết cảnh báo → ${alert.title}`
        : `Tracing alert → ${alert.title}`
    );
    window.setTimeout(() => setTraceBanner(null), 4000);

    if (alert.targetType === 'task') {
      setOpenGantt(true);
      setSelectedTaskId(alert.targetId);
      setSelectedCostItemId(null);
      setTraceTaskRequest({ taskId: alert.targetId, seq: Date.now() });
      window.setTimeout(() => {
        ganttSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else if (alert.targetType === 'cost') {
      setOpenAlloc(true);
      setSelectedCostItemId(alert.targetId);
      setEditingCostItemId(alert.targetId);
      setSelectedTaskId(null);
      setFlashCostItemId(alert.targetId);
      window.setTimeout(() => setFlashCostItemId(null), 2600);
      window.setTimeout(() => {
        allocSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const costRow = allocSectionRef.current?.querySelector(
          `[data-cost-row-id="${alert.targetId}"]`
        ) as HTMLElement | null;
        costRow?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 120);
    } else if (alert.targetType === 'block') {
      setBlockFilter(alert.targetId);
      setOpenMapping(true);
      window.setTimeout(() => {
        mappingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    }
  };

  // Chart data (synchronized 1-to-1 with allocation.periods)
  const chartData = useMemo(
    () =>
      allocation.periodSummaries
        .filter((ps) => {
          if (timeRangeStart && ps.period.key < timeRangeStart) return false;
          if (timeRangeEnd && ps.period.key > timeRangeEnd) return false;
          return true;
        })
        .map((ps) => ({
          label: ps.period.shortLabel,
          accrual: Number(ps.accrual.toFixed(2)),
          payment: Number(ps.payment.toFixed(2)),
          actualAccrual: Number(ps.actualAccrual.toFixed(2)),
          actualPayment: Number(ps.actualPayment.toFixed(2)),
          accrualCum: Number(ps.accrualCumulative.toFixed(2)),
          paymentCum: Number(ps.paymentCumulative.toFixed(2)),
          forecastAccCum: Number(ps.forecastAccrualCumulative.toFixed(2)),
          forecastPayCum: Number(ps.forecastPaymentCumulative.toFixed(2)),
          unpaidGap: Number(ps.accruedUnpaidBalance.toFixed(2)),
        })),
    [allocation.periodSummaries, timeRangeStart, timeRangeEnd]
  );

  // Filtered rows for allocation matrix
  const visibleCostRows = useMemo(
    () =>
      allocation.rows.filter((r) => {
        if (costGroupFilter !== 'all' && r.group !== costGroupFilter) return false;
        if (blockFilter !== 'all' && !r.linkedBlockIds.includes(blockFilter)) return false;
        return true;
      }),
    [allocation.rows, costGroupFilter, blockFilter]
  );

  const editingCostRow = editingCostItemId
    ? allocation.rows.find((r) => r.costItemId === editingCostItemId) ?? null
    : null;
  const editingCostRule = editingCostItemId ? allocConfig.rules[editingCostItemId] : undefined;
  const bridge = allocation.reconciliationBridge;
  const legacyOverrideCount = Object.values(model.manualPeriodOverrides ?? {}).reduce(
    (s, r) => s + Object.keys(r).length,
    0
  );
  const dp = unit === 'billion' ? 2 : 0;

  return (
    <div className="space-y-4">
      {/* Shared Single-Timeline Toolbar + VI/EN Toggle + Impact Analysis Guard */}
      <div className="bg-white border border-slate-300 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-900">{t.timelineAxis}</span>
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
            {(
              [
                { id: 'day', label: t.day },
                { id: 'week', label: t.week },
                { id: 'month', label: t.month },
                { id: 'quarter', label: t.quarter },
                { id: 'year', label: t.year },
              ] as const
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => handleSelectAxis(g.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                  axisGran === g.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 border border-slate-200 rounded-lg px-1.5 py-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setColWidth((w) => Math.max(36, w - 10))}
              className="p-0.5 text-slate-600 hover:text-slate-900"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono w-9 text-center">{colWidth}px</span>
            <button
              type="button"
              onClick={() => setColWidth((w) => Math.min(130, w + 10))}
              className="p-0.5 text-slate-600 hover:text-slate-900"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          {/* B3 Impact Analysis Confirmation Toggle */}
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-700 cursor-pointer" title="Xem trước tác động khi dời Start Date, Duration hoặc Predecessor">
            <input
              type="checkbox"
              checked={requireImpactConfirm}
              onChange={(e) => setRequireImpactConfirm(e.target.checked)}
            />
            <ShieldCheck className="w-3.5 h-3.5 text-teal-700" />
            <span>Impact Preview</span>
          </label>

          {/* Currency Unit */}
          <div className="flex items-center gap-1">
            <span className="text-slate-500">{t.unit}</span>
            {(['million', 'billion'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => setUnit(u)}
                className={`px-2 py-0.5 rounded font-medium ${
                  unit === u ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {u === 'billion' ? t.billion : t.million}
              </button>
            ))}
          </div>

          {/* Bilingual VI / EN Toggle */}
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
            <Languages className="w-3.5 h-3.5 text-slate-500 mx-1" />
            {(['vi', 'en'] as const).map((lc) => (
              <button
                key={lc}
                type="button"
                onClick={() => updateTimeline({ language: lc }, 'Switch UI language')}
                className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                  lang === lc ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lc}
              </button>
            ))}
          </div>

          <div className="font-mono text-[11px] text-slate-700">
            {cpm.projectStartDate} → {cpm.projectFinishDate} ({cpm.projectDurationWorkingDays}d)
          </div>
        </div>
      </div>

      {/* B3: IMPACT ANALYSIS PREVIEW BANNER (before confirming major schedule changes) */}
      {pendingChange && (
        <div className="p-4 rounded-xl bg-amber-50 border-2 border-amber-500 shadow-sm text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-amber-950 text-sm inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-amber-700" />
              {t.impactTitle}: <span className="text-slate-900">{pendingChange.preview.actionLabel}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingChange(null)}
                className="px-3 py-1 rounded border border-slate-400 bg-white text-slate-800 hover:bg-slate-100 font-semibold"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeModel(pendingChange.nextModel, pendingChange.detail);
                  setPendingChange(null);
                }}
                className="px-3 py-1 rounded bg-teal-700 text-white hover:bg-teal-800 font-semibold"
              >
                {t.impactConfirm}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 font-mono text-[11px]">
            <div className="p-2 rounded bg-white border border-amber-200">
              <div className="text-[10px] text-slate-500 font-sans">Finish Date</div>
              <div>
                {pendingChange.preview.oldFinishDate} → <strong>{pendingChange.preview.newFinishDate}</strong>
              </div>
              <div className={pendingChange.preview.finishDeltaWorkingDays > 0 ? 'text-rose-700 font-bold' : 'text-emerald-700 font-bold'}>
                {pendingChange.preview.finishDeltaWorkingDays >= 0 ? '+' : ''}
                {pendingChange.preview.finishDeltaWorkingDays}d
              </div>
            </div>
            <div className="p-2 rounded bg-white border border-amber-200">
              <div className="text-[10px] text-slate-500 font-sans">Duration</div>
              <div>
                {pendingChange.preview.oldDurationDays}d → <strong>{pendingChange.preview.newDurationDays}d</strong>
              </div>
              <div className="text-slate-700">
                {pendingChange.preview.durationDeltaDays >= 0 ? '+' : ''}
                {pendingChange.preview.durationDeltaDays}d
              </div>
            </div>
            <div className="p-2 rounded bg-white border border-amber-200">
              <div className="text-[10px] text-slate-500 font-sans">Critical / Delayed</div>
              <div>
                {pendingChange.preview.oldCriticalCount}/{pendingChange.preview.oldDelayedCount} →{' '}
                <strong>
                  {pendingChange.preview.newCriticalCount}/{pendingChange.preview.newDelayedCount}
                </strong>
              </div>
            </div>
            <div className="p-2 rounded bg-white border border-amber-200">
              <div className="text-[10px] text-slate-500 font-sans">Peak Payment</div>
              <div>
                {pendingChange.preview.oldPeakPaymentLabel} ({pendingChange.preview.oldPeakPaymentAmount.toFixed(1)}) →{' '}
                <strong>
                  {pendingChange.preview.newPeakPaymentLabel} ({pendingChange.preview.newPeakPaymentAmount.toFixed(1)})
                </strong>
              </div>
            </div>
            <div className="p-2 rounded bg-white border border-amber-200">
              <div className="text-[10px] text-slate-500 font-sans">Forecast EAC</div>
              <div>
                {pendingChange.preview.oldForecastTotal.toFixed(2)} → <strong>{pendingChange.preview.newForecastTotal.toFixed(2)}</strong>
              </div>
            </div>
          </div>
          <div className="text-[11px] text-amber-900 font-medium">{t.impactProtected}</div>
        </div>
      )}

      {/* ── SECTION 00: B4 PROJECT CONTROL DASHBOARD ─────────────────────── */}
      <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <SectionHeader
          index="00"
          title={t.sec00Title}
          subtitle={t.sec00Sub}
          open={openDashboard}
          onToggle={() => setOpenDashboard((v) => !v)}
          rightBadge={
            <span className="text-[11px] font-mono text-amber-300">
              {alerts.filter((a) => a.severity === 'critical').length} critical · {alerts.length} alerts
            </span>
          }
        />
        {openDashboard && (
          <ProjectControlPanel
            lang={lang}
            unit={unit}
            cpm={cpm}
            tasks={masterTasks}
            allocation={allocation}
            blocks={blocks}
            alerts={alerts}
            wbsGroupFilter={wbsGroupFilter}
            blockFilter={blockFilter}
            costGroupFilter={costGroupFilter}
            timeRangeStart={timeRangeStart}
            timeRangeEnd={timeRangeEnd}
            onChangeWbsGroupFilter={setWbsGroupFilter}
            onChangeBlockFilter={setBlockFilter}
            onChangeCostGroupFilter={setCostGroupFilter}
            onChangeTimeRange={(s, e) => {
              setTimeRangeStart(s);
              setTimeRangeEnd(e);
            }}
            onTraceAlert={handleTraceAlert}
          />
        )}
      </section>

      {/* ── SECTION 01: PROJECT TIMELINE CONFIGURATION ───────────────────── */}
      <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <SectionHeader
          index="01"
          title={t.sec01Title}
          subtitle={t.sec01Sub}
          open={openTimeline}
          onToggle={() => setOpenTimeline((v) => !v)}
          rightBadge={
            <span className="text-[11px] font-mono text-teal-200">
              Plan {cpm.overallPlannedProgressPct}% · Act {cpm.overallActualProgressPct}% · Crit {cpm.criticalTaskIds.length}
            </span>
          }
        />
        {openTimeline && (
          <div className="p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <label className="block">
                <span className="text-[11px] font-semibold text-slate-700">{t.projectStart}</span>
                <div className="mt-1">
                  <DateDdMmYyyyInput
                    value={timelineConfig.projectStartDate}
                    onChange={(iso) => {
                      if (iso) updateTimeline({ projectStartDate: iso }, 'Đổi Project Start Date', true);
                    }}
                    className="w-full"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-slate-700">{t.dataDate}</span>
                <div className="mt-1">
                  <DateDdMmYyyyInput
                    value={timelineConfig.dataDate}
                    onChange={(iso) => {
                      if (iso) updateTimeline({ dataDate: iso }, 'Đổi Data Date');
                    }}
                    className="w-full"
                  />
                </div>
              </label>

              <label className="block">
                <span className="text-[11px] font-semibold text-slate-700">{t.workingCalendar}</span>
                <select
                  value={timelineConfig.workingDaysPerWeek}
                  onChange={(e) =>
                    updateTimeline(
                      { workingDaysPerWeek: Number(e.target.value) as WorkingDaysPerWeek },
                      'Đổi lịch làm việc',
                      true
                    )
                  }
                  className="mt-1 w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-medium"
                >
                  <option value={5}>{t.cal5}</option>
                  <option value={6}>{t.cal6}</option>
                  <option value={7}>{t.cal7}</option>
                </select>
              </label>

              <div className="p-2 rounded bg-slate-50 border border-slate-200">
                <div className="text-[10px] text-slate-500 font-semibold">
                  {t.baselineRange} ({cpm.activeBaseline?.code ?? 'Init'})
                </div>
                <div className="font-mono text-[11px] text-slate-900 mt-1">
                  {formatDateDdMmYyyy(cpm.activeBaseline?.projectStartDate ?? timelineConfig.baselineStartDate ?? cpm.projectStartDate)}
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  → {formatDateDdMmYyyy(cpm.activeBaseline?.projectFinishDate ?? timelineConfig.baselineFinishDate ?? cpm.projectFinishDate)}
                </div>
              </div>

              <div className="p-2 rounded bg-teal-50/60 border border-teal-200 space-y-1">
                <div className="text-[10px] text-teal-800 font-semibold">{t.actualRange}</div>
                <DateDdMmYyyyInput
                  compact
                  allowClear
                  value={timelineConfig.actualStartDate}
                  onChange={(iso) => updateTimeline({ actualStartDate: iso }, 'Cập nhật Actual Start')}
                  className="w-full"
                />
                <DateDdMmYyyyInput
                  compact
                  allowClear
                  value={timelineConfig.actualFinishDate}
                  onChange={(iso) => updateTimeline({ actualFinishDate: iso }, 'Cập nhật Actual Finish')}
                  className="w-full"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-700">
                  {t.holidays} ({timelineConfig.holidays.length}):
                </span>
                {timelineConfig.holidays.map((h) => (
                  <span
                    key={h}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px]"
                  >
                    {formatDateDdMmYyyy(h)}
                    <button
                      type="button"
                      onClick={() =>
                        updateTimeline(
                          { holidays: timelineConfig.holidays.filter((x) => x !== h) },
                          'Xóa ngày nghỉ lễ'
                        )
                      }
                      className="text-slate-400 hover:text-rose-600"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <DateDdMmYyyyInput
                  compact
                  allowClear
                  value={newHoliday || undefined}
                  onChange={(iso) => setNewHoliday(iso ?? '')}
                  className="w-[104px]"
                />
                <button
                  type="button"
                  disabled={!newHoliday}
                  onClick={() => {
                    if (!newHoliday || timelineConfig.holidays.includes(newHoliday)) return;
                    updateTimeline(
                      { holidays: [...timelineConfig.holidays, newHoliday].sort() },
                      'Thêm ngày nghỉ lễ'
                    );
                    setNewHoliday('');
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 text-white hover:bg-slate-700 disabled:opacity-40 text-[10px] inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" /> {t.addHoliday}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {timelineConfig.appliedWbsTemplate && (
                  <span className="text-[10px] font-mono text-slate-500" title="Phiên bản mẫu WBS đã khởi tạo độc lập cho dự án">
                    {timelineConfig.appliedWbsTemplate.templateCode} v{timelineConfig.appliedWbsTemplate.templateVersion}
                  </span>
                )}
                {confirmResetWbs ? (
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-amber-50 border border-amber-400 text-[11px]">
                    <span className="font-semibold text-amber-950">
                      {lang === 'vi'
                        ? 'Khởi tạo lại từ WBS-STD-01 v1.0? (Thay WBS hiện tại)'
                        : 'Reset from WBS-STD-01 v1.0?'}
                    </span>
                    <button
                      type="button"
                      onClick={handleConfirmResetDefaultWbs}
                      className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-700 font-bold"
                    >
                      {lang === 'vi' ? 'Xác nhận' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetWbs(false)}
                      className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    >
                      {t.cancel}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmResetWbs(true)}
                    className="px-2.5 py-1 rounded border border-slate-300 text-slate-700 hover:bg-slate-100 text-[11px] inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" /> {t.resetWbs}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Workspace success/info toast (visible right after WBS reset or explicit Curve push!) */}
      {workspaceNotice && (
        <div className="sticky top-2 z-40 px-3.5 py-2 rounded-lg bg-emerald-50 border-2 border-emerald-500 text-emerald-950 text-xs font-semibold shadow-md flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {workspaceNotice}
          </span>
          <button
            type="button"
            onClick={() => setWorkspaceNotice(null)}
            className="px-2 py-0.5 rounded bg-white border border-emerald-300 text-[10px]"
          >
            {t.close}
          </button>
        </div>
      )}

      {/* Trace navigation banner (visible right after clicking any alert!) */}
      {traceBanner && (
        <div className="sticky top-2 z-40 px-3.5 py-2 rounded-lg bg-amber-100 border-2 border-amber-500 text-amber-950 text-xs font-bold shadow-md flex items-center justify-between gap-2">
          <span>{traceBanner}</span>
          <button
            type="button"
            onClick={() => setTraceBanner(null)}
            className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[10px]"
          >
            {t.close}
          </button>
        </div>
      )}

      {/* ── SECTION 02: MASTER SCHEDULE — WBS & GANTT ────────────────────── */}
      <section ref={ganttSectionRef} className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs scroll-mt-4">
        <SectionHeader
          index="02"
          title={t.sec02Title}
          subtitle={t.sec02Sub}
          open={openGantt}
          onToggle={() => setOpenGantt((v) => !v)}
          rightBadge={
            <span className="text-[11px] font-mono text-amber-300 inline-flex items-center gap-1">
              <GitBranch className="w-3.5 h-3.5" /> {cpm.computedTasks.length} rows · {cpm.totalMilestones} MS ·{' '}
              {(timelineConfig.baselineVersions ?? []).length} BL
            </span>
          }
        />
        {openGantt && (
          <div className="p-3">
            <MasterScheduleGantt
              lang={lang}
              axisGran={axisGran}
              config={timelineConfig}
              tasks={masterTasks}
              cpm={cpm}
              periods={ganttPeriods}
              costItems={model.costItems}
              blocks={blocks}
              colWidth={colWidth}
              selectedTaskId={selectedTaskId}
              highlightedTaskIds={highlightedTaskIds}
              wbsGroupFilter={wbsGroupFilter}
              blockFilter={blockFilter}
              traceTaskRequest={traceTaskRequest}
              onSelectTask={(tid) => {
                setSelectedTaskId(tid);
                if (tid) setSelectedCostItemId(null);
              }}
              onChangeTasks={updateTasks}
              onLockNewBaseline={handleLockNewBaseline}
              onSelectBaseline={handleSelectBaseline}
              taskCurveWarnings={taskCurveWarnings}
              costCurveInfoById={costCurveInfoById}
              onApplyTaskCurveToCosts={handleApplyTaskCurveToCosts}
              onResetCostCurveOverride={handleResetCostCurveOverride}
            />
          </div>
        )}
      </section>

      {/* ── SECTION 03: PROJECT CASH FLOW & S-CURVE ──────────────────────── */}
      <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <SectionHeader
          index="03"
          title={t.sec03Title}
          subtitle={t.sec03Sub}
          open={openSCurve}
          onToggle={() => setOpenSCurve((v) => !v)}
          rightBadge={
            <span className="text-[11px] font-mono text-emerald-300 inline-flex items-center gap-1">
              <TrendingUp className="w-3.5 h-3.5" /> Peak: {allocation.peakPaymentPeriod?.label ?? '—'} (
              {fmtBillion(allocation.peakPaymentPeriod?.amount ?? 0, 1)} tỷ)
            </span>
          }
        />
        {openSCurve && (
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs">
                {(
                  [
                    { id: 'both', label: t.bothMode },
                    { id: 'periodic', label: t.periodicMode },
                    { id: 'cumulative', label: t.cumulativeMode },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSCurveMode(m.id)}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      sCurveMode === m.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="font-mono text-[11px] text-slate-600">
                Advance {fmtMoney(allocation.totalAdvance, unit, dp)} · Ret Held/Rel{' '}
                {fmtMoney(allocation.totalRetentionHeld, unit, 1)} / {fmtMoney(allocation.totalRetentionReleased, unit, 1)}{' '}
                {unitLabel(unit)}
              </div>
            </div>

            <div className="h-[310px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                  {(sCurveMode === 'both' || sCurveMode === 'periodic') && (
                    <YAxis yAxisId="left" tick={{ fontSize: 10 }} />
                  )}
                  {(sCurveMode === 'both' || sCurveMode === 'cumulative') && (
                    <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} />
                  )}
                  <Tooltip formatter={(val: unknown, name: unknown) => [`${Number(val).toFixed(2)} tỷ`, String(name)]} />

                  {(sCurveMode === 'both' || sCurveMode === 'periodic') && (
                    <>
                      <Bar yAxisId="left" dataKey="accrual" name={t.plannedAccrual} fill="#7dd3fc" radius={[2, 2, 0, 0]} />
                      <Bar yAxisId="left" dataKey="payment" name={t.plannedPayment} fill="#0f766e" radius={[2, 2, 0, 0]} />
                      <Bar yAxisId="left" dataKey="actualPayment" name={t.actualPayment} fill="#f59e0b" radius={[2, 2, 0, 0]} />
                    </>
                  )}
                  {(sCurveMode === 'both' || sCurveMode === 'cumulative') && (
                    <>
                      <Line yAxisId="right" type="monotone" dataKey="accrualCum" name={`${t.plannedAccrual} (Cum)`} stroke="#0284c7" strokeWidth={2.2} dot={false} />
                      <Line yAxisId="right" type="monotone" dataKey="paymentCum" name={`${t.plannedPayment} (Cum)`} stroke="#0f766e" strokeWidth={2.2} dot={false} />
                      <Line yAxisId="right" type="monotone" dataKey="forecastPayCum" name={`${t.forecastPayment} (Cum)`} stroke="#d97706" strokeWidth={1.8} strokeDasharray="4 3" dot={false} />
                      <Line yAxisId="right" type="monotone" dataKey="unpaidGap" name="Accrual − Payment" stroke="#9333ea" strokeWidth={1.3} strokeDasharray="2 2" dot={false} />
                    </>
                  )}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </section>

      {/* ── SECTION 04: COST ALLOCATION, RECONCILIATION BRIDGE & 5-TIER CONTROL ─ */}
      <section ref={allocSectionRef} className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs scroll-mt-4">
        <SectionHeader
          index="04"
          title={t.sec04Title}
          subtitle={t.sec04Sub}
          open={openAlloc}
          onToggle={() => setOpenAlloc((v) => !v)}
          rightBadge={
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${
                allocation.reconciledAccrual &&
                allocation.reconciledPayment &&
                Math.abs(bridge.diffPrelim) < 0.01 &&
                Math.abs(bridge.diffFull) < 0.01
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'bg-rose-500/30 text-rose-200'
              }`}
            >
              <CheckCircle2 className="w-3 h-3" />
              Diff Prelim: {bridge.diffPrelim.toFixed(2)} · Full: {bridge.diffFull.toFixed(2)}
            </span>
          }
        />
        {openAlloc && (
          <div className="p-4 space-y-4 text-xs">
            {/* B2: EXACT RECONCILIATION BRIDGE (ZERO FAKE DATA) */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-300 space-y-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {t.reconciliationTitle}
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">{t.reconciliationExplain}</p>
              <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2 font-mono text-[11px]">
                <div className="p-2 rounded bg-white border border-slate-200">
                  <div className="text-[9.5px] font-sans text-slate-500">{t.allocatedBaseLabel}</div>
                  <div className="font-bold text-slate-900">{fmtMoney(bridge.allocatedBaseSource, unit, dp)}</div>
                </div>
                <div className="p-2 rounded bg-amber-50/70 border border-amber-200">
                  <div className="text-[9.5px] font-sans text-amber-800">{t.gdp1Label}</div>
                  <div className="font-bold text-amber-950">{fmtMoney(bridge.gDp1, unit, dp)}</div>
                </div>
                <div className="p-2 rounded bg-amber-50/70 border border-amber-200">
                  <div className="text-[9.5px] font-sans text-amber-800">{t.gdp2Label}</div>
                  <div className="font-bold text-amber-950">{fmtMoney(bridge.gDp2, unit, dp)}</div>
                </div>
                <div className="p-2 rounded bg-sky-50 border border-sky-300">
                  <div className="text-[9.5px] font-sans text-sky-800">{t.prelimTmdtLabel}</div>
                  <div className="font-bold text-sky-950">{fmtMoney(bridge.prelimTmdtWithVat, unit, dp)}</div>
                </div>
                <div className="p-2 rounded bg-purple-50/70 border border-purple-200">
                  <div className="text-[9.5px] font-sans text-purple-800">{t.idcLabel}</div>
                  <div className="font-bold text-purple-950">{fmtMoney(bridge.totalIdc, unit, dp)}</div>
                </div>
                <div className="p-2 rounded bg-slate-900 text-white">
                  <div className="text-[9.5px] font-sans text-slate-300">{t.fullTmdtLabel}</div>
                  <div className="font-bold text-teal-300">{fmtMoney(bridge.fullTmdt, unit, dp)}</div>
                </div>
                <div className="p-2 rounded bg-emerald-50 border border-emerald-300">
                  <div className="text-[9.5px] font-sans text-emerald-800">{t.diffCheckLabel}</div>
                  <div className="font-bold text-emerald-900">
                    {bridge.diffPrelim.toFixed(2)} / {bridge.diffFull.toFixed(2)}
                  </div>
                </div>
              </div>
            </div>

            {/* Group / Default Payment Terms */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">{t.paymentTermsGroupTitle}</div>
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setActiveTermsGroup('default')}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                      activeTermsGroup === 'default' ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-700'
                    }`}
                  >
                    Default
                  </button>
                  {G8_COST_GROUPS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setActiveTermsGroup(g.id)}
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        activeTermsGroup === g.id ? 'bg-teal-700 text-white' : 'bg-white border border-slate-300 text-slate-700'
                      }`}
                    >
                      {g.symbol}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <label className="block">
                  <span className="text-[10px] text-slate-600">{t.advancePct}</span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={activePaymentTerms.advancePct}
                    onChange={(e) => updateActivePaymentTerms({ advancePct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })}
                    className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-600">{t.billingCycle}</span>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={activePaymentTerms.billingCycleMonths}
                    onChange={(e) => updateActivePaymentTerms({ billingCycleMonths: Math.max(1, Math.round(Number(e.target.value) || 1)) })}
                    className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-600">{t.paymentLag}</span>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    step={5}
                    value={activePaymentTerms.paymentLagDays}
                    onChange={(e) => updateActivePaymentTerms({ paymentLagDays: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                    className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-600">{t.retentionPct}</span>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    value={activePaymentTerms.retentionPct}
                    onChange={(e) => updateActivePaymentTerms({ retentionPct: Math.max(0, Math.min(25, Number(e.target.value) || 0)) })}
                    className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-600">{t.retentionRelease}</span>
                  <input
                    type="number"
                    min={0}
                    max={36}
                    value={activePaymentTerms.retentionReleaseMonthsAfterCompletion}
                    onChange={(e) => updateActivePaymentTerms({ retentionReleaseMonthsAfterCompletion: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                    className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] text-slate-600">{t.settlementLag}</span>
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={activePaymentTerms.settlementLagMonthsAfterCompletion}
                    onChange={(e) => updateActivePaymentTerms({ settlementLagMonthsAfterCompletion: Math.max(0, Math.round(Number(e.target.value) || 0)) })}
                    className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                  />
                </label>
              </div>
            </div>

            {/* Matrix Mode Switch */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                {(
                  [
                    { id: 'control', label: '5-Tier Cost Control (EAC/ETC)' },
                    { id: 'compare', label: 'Accrual vs Payment' },
                    { id: 'accrual', label: 'Accrual' },
                    { id: 'payment', label: 'Payment' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAllocTab(tab.id)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold ${
                      allocTab === tab.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <span className="text-[10.5px] text-slate-500">
                {lang === 'vi'
                  ? 'Nhấp vào dòng khoản mục để highlight Task trên Gantt & sửa điều khoản riêng / Actual / Block 3D.'
                  : 'Click a row to highlight linked Gantt tasks & customize package payment terms / actuals / blocks.'}
              </span>
            </div>

            {/* Allocation & 5-Tier Control Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                  <tr>
                    <th className="px-2 py-1.5 text-left sticky left-0 bg-slate-100 z-10 min-w-[200px]">Cost Item / Package</th>
                    <th className="px-2 py-1.5 text-left min-w-[108px]">Curve</th>
                    {allocTab === 'control' ? (
                      <>
                        <th className="px-2 py-1.5 text-right">{t.approvedBudget}</th>
                        <th className="px-2 py-1.5 text-right bg-indigo-50/70">{t.revisedBudget}</th>
                        <th className="px-2 py-1.5 text-right bg-amber-50/70">{t.committedCost}</th>
                        <th className="px-2 py-1.5 text-right bg-sky-50">{t.actualAccrual}</th>
                        <th className="px-2 py-1.5 text-right bg-teal-50">{t.actualPayment}</th>
                        <th className="px-2 py-1.5 text-right">{t.forecastAtCompletion}</th>
                        <th className="px-2 py-1.5 text-right">{t.remainingCost}</th>
                        <th className="px-2 py-1.5 text-right">{t.varianceApproved}</th>
                        <th className="px-2 py-1.5 text-center">{t.settlementStatus}</th>
                      </>
                    ) : allocTab === 'compare' ? (
                      <>
                        <th className="px-2 py-1.5 text-right">Source</th>
                        <th className="px-2 py-1.5 text-right bg-sky-50">∑ Acc</th>
                        <th className="px-2 py-1.5 text-right bg-teal-50">∑ Pay</th>
                        {allocation.periods.map((p) => (
                          <th key={p.key} className="px-1.5 py-1.5 text-right font-mono min-w-[82px] border-l border-slate-200">
                            <div>{p.shortLabel}</div>
                            <div className="text-[9px] font-normal text-slate-500">Acc/Pay</div>
                          </th>
                        ))}
                      </>
                    ) : (
                      <>
                        <th className="px-2 py-1.5 text-right">Source</th>
                        <th className="px-2 py-1.5 text-right">Total</th>
                        {allocation.periods.map((p) => (
                          <th key={p.key} className="px-1.5 py-1.5 text-right font-mono min-w-[64px] border-l border-slate-200">
                            {p.shortLabel}
                          </th>
                        ))}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibleCostRows.map((r) => {
                    const isSel = selectedCostItemId === r.costItemId;
                    const isHi = highlightedCostIds.has(r.costItemId);
                    const isFlash = flashCostItemId === r.costItemId;
                    return (
                      <tr
                        key={r.costItemId}
                        data-cost-row-id={r.costItemId}
                        onClick={() => {
                          setSelectedCostItemId(r.costItemId);
                          setEditingCostItemId(r.costItemId);
                          setSelectedTaskId(null);
                        }}
                        className={`cursor-pointer transition-colors ${
                          isFlash
                            ? 'bg-amber-200 ring-2 ring-inset ring-amber-600'
                            : isSel
                            ? 'bg-teal-50 ring-1 ring-inset ring-teal-500'
                            : isHi
                            ? 'bg-amber-50/90'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="px-2 py-1.5 sticky left-0 bg-inherit z-10 border-r border-slate-200">
                          <div className="font-semibold text-slate-900 truncate max-w-[220px] flex items-center gap-1" title={r.name}>
                            <span className="font-mono text-slate-500">{r.code}</span>
                            <span className="truncate">{r.name}</span>
                            {r.hasCustomPaymentTerms && (
                              <span className="px-1 rounded bg-purple-100 text-purple-800 text-[9px] font-bold shrink-0">
                                {t.customTermsBadge}
                              </span>
                            )}
                          </div>
                          <div className="text-[9.5px] text-slate-500 truncate max-w-[220px]">
                            {r.packageCode ? `[${r.packageCode}] ` : ''}
                            {r.linkedTaskLabels.length > 0 ? r.linkedTaskLabels.join(', ') : '—'}
                          </div>
                        </td>
                        <td className="px-1.5 py-1" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-col gap-0.5">
                            <div className="flex items-center gap-1">
                              <select
                                value={r.curve}
                                onChange={(e) =>
                                  updateItemRule(r.costItemId, {
                                    curve: e.target.value as DistributionCurve,
                                    curveOverride: true,
                                  })
                                }
                                className={`w-full px-1 py-0.5 border rounded text-[10px] bg-white ${
                                  r.curveIsOverridden ? 'border-purple-400 bg-purple-50/60 font-semibold' : 'border-slate-200'
                                }`}
                              >
                                {CURVE_OPTIONS.map((cv) => (
                                  <option key={cv.id} value={cv.id}>
                                    {cv.label}
                                  </option>
                                ))}
                              </select>
                              {r.curveIsOverridden && (
                                <button
                                  type="button"
                                  onClick={() => handleResetCostCurveOverride(r.costItemId)}
                                  title={
                                    lang === 'vi'
                                      ? `Reset về Curve mặc định của Task (${r.linkedTaskDefaultCurve ?? 'group'})`
                                      : 'Reset to Task default curve'
                                  }
                                  className="px-1 py-0.5 rounded border border-purple-300 bg-white text-purple-800 hover:bg-purple-100 text-[9px] font-bold shrink-0"
                                >
                                  ↺
                                </button>
                              )}
                            </div>
                            <span
                              className={`text-[8.5px] font-medium ${
                                r.effectiveCurveSource === 'cost_override'
                                  ? 'text-purple-700'
                                  : r.effectiveCurveSource === 'task_default'
                                  ? 'text-teal-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {r.effectiveCurveSource === 'cost_override'
                                ? lang === 'vi'
                                  ? 'Riêng (ưu tiên)'
                                  : 'Custom override'
                                : r.effectiveCurveSource === 'task_default'
                                ? lang === 'vi'
                                  ? 'Theo Task'
                                  : 'From Task'
                                : lang === 'vi'
                                ? 'Mặc định nhóm'
                                : 'Group default'}
                            </span>
                          </div>
                        </td>

                        {allocTab === 'control' ? (
                          <>
                            <td className="px-2 py-1.5 text-right font-mono">{fmtMoney(r.approvedBudget, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono bg-indigo-50/40">{fmtMoney(r.revisedBudget, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono bg-amber-50/40">{fmtMoney(r.committedCost, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono bg-sky-50/40 text-sky-900">{fmtMoney(r.actualAccrualTotal, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono bg-teal-50/40 text-teal-900">{fmtMoney(r.actualPaymentTotal, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono font-bold text-slate-900">{fmtMoney(r.forecastAccrualTotal, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono text-slate-600">{fmtMoney(r.remainingCost, unit, dp)}</td>
                            <td className={`px-2 py-1.5 text-right font-mono font-semibold ${r.varianceVsApproved > 0.05 ? 'text-rose-700' : 'text-emerald-700'}`}>
                              {r.varianceVsApproved >= 0 ? '+' : ''}
                              {fmtMoney(r.varianceVsApproved, unit, dp)}
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${
                                  r.settlementStatus === 'settled'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : r.settlementStatus === 'in_progress'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {r.settlementStatus === 'settled'
                                  ? t.settlementSettled
                                  : r.settlementStatus === 'in_progress'
                                  ? t.settlementInProgress
                                  : t.settlementPending}
                              </span>
                            </td>
                          </>
                        ) : allocTab === 'compare' ? (
                          <>
                            <td className="px-2 py-1.5 text-right font-mono font-semibold">{fmtMoney(r.sourceTotal, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono bg-sky-50/40 text-sky-900">{fmtMoney(r.accrualTotal, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono bg-teal-50/40 text-teal-900">{fmtMoney(r.paymentTotal, unit, dp)}</td>
                            {allocation.periods.map((p, idx) => {
                              const a = r.accrualByPeriod[idx] ?? 0;
                              const pay = r.paymentByPeriod[idx] ?? 0;
                              return (
                                <td key={p.key} className="px-1.5 py-1 text-right font-mono text-[10px] border-l border-slate-100 whitespace-nowrap">
                                  <span className={a > 0.005 ? 'text-sky-700' : 'text-slate-300'}>{a > 0.005 ? fmtMoney(a, unit, 1) : '—'}</span>
                                  <span className="text-slate-300 mx-0.5">/</span>
                                  <span className={pay > 0.005 ? 'text-teal-800 font-semibold' : 'text-slate-300'}>{pay > 0.005 ? fmtMoney(pay, unit, 1) : '—'}</span>
                                </td>
                              );
                            })}
                          </>
                        ) : (
                          <>
                            <td className="px-2 py-1.5 text-right font-mono">{fmtMoney(r.sourceTotal, unit, dp)}</td>
                            <td className="px-2 py-1.5 text-right font-mono font-bold">
                              {fmtMoney(allocTab === 'accrual' ? r.accrualTotal : r.paymentTotal, unit, dp)}
                            </td>
                            {allocation.periods.map((p, idx) => {
                              const v = (allocTab === 'accrual' ? r.accrualByPeriod[idx] : r.paymentByPeriod[idx]) ?? 0;
                              return (
                                <td key={p.key} className="px-1.5 py-1 text-right font-mono text-[10px] border-l border-slate-100">
                                  {v > 0.005 ? fmtMoney(v, unit, dp) : '—'}
                                </td>
                              );
                            })}
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* B2: PER-COST-ITEM / PACKAGE PAYMENT TERMS & 5-TIER CONTROL DRAWER */}
            {editingCostRow && (
              <div className="p-3.5 rounded-lg bg-indigo-50/60 border border-indigo-300 text-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-indigo-950">
                    {t.editItemTermsTitle}: <span className="font-mono">{editingCostRow.code}</span> {editingCostRow.name}
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingCostItemId(null)}
                    className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[11px] font-medium"
                  >
                    {t.close}
                  </button>
                </div>

                {/* 5-Tier Inputs + Actual Accrual vs Actual Payment */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-600">Package Code</span>
                    <input
                      type="text"
                      value={editingCostRule?.packageCode ?? ''}
                      placeholder="PKG-01"
                      onChange={(e) => updateItemRule(editingCostRow.costItemId, { packageCode: e.target.value })}
                      className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-600">{t.revisedBudget} (tỷ)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={editingCostRule?.revisedBudget ?? editingCostRow.approvedBudget}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, { revisedBudget: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-600">{t.committedCost} (tỷ)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={editingCostRule?.committedCost ?? 0}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, { committedCost: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-sky-700 font-semibold">{t.actualAccrual} (tỷ)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={editingCostRule?.actualAccrual ?? 0}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, { actualAccrual: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-sky-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-teal-700 font-semibold">{t.actualPayment} (tỷ)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={editingCostRule?.actualPayment ?? 0}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, { actualPayment: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-teal-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-600">{t.settlementStatus}</span>
                    <select
                      value={editingCostRow.settlementStatus}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, { settlementStatus: e.target.value as SettlementStatus })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-slate-300 bg-white"
                    >
                      <option value="pending">{t.settlementPending}</option>
                      <option value="in_progress">{t.settlementInProgress}</option>
                      <option value="settled">{t.settlementSettled}</option>
                    </select>
                  </label>
                </div>

                {/* Per-item Payment Terms Override */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-indigo-200">
                  <label className="block">
                    <span className="text-[10px] text-indigo-800">{t.advancePct}</span>
                    <input
                      type="number"
                      value={editingCostRow.paymentTerms.advancePct}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, {
                          paymentTermsOverride: {
                            ...(editingCostRule?.paymentTermsOverride ?? {}),
                            advancePct: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-indigo-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-indigo-800">{t.billingCycle}</span>
                    <input
                      type="number"
                      value={editingCostRow.paymentTerms.billingCycleMonths}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, {
                          paymentTermsOverride: {
                            ...(editingCostRule?.paymentTermsOverride ?? {}),
                            billingCycleMonths: Math.max(1, Math.round(Number(e.target.value) || 1)),
                          },
                        })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-indigo-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-indigo-800">{t.paymentLag}</span>
                    <input
                      type="number"
                      value={editingCostRow.paymentTerms.paymentLagDays}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, {
                          paymentTermsOverride: {
                            ...(editingCostRule?.paymentTermsOverride ?? {}),
                            paymentLagDays: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-indigo-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-indigo-800">{t.retentionPct}</span>
                    <input
                      type="number"
                      value={editingCostRow.paymentTerms.retentionPct}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, {
                          paymentTermsOverride: {
                            ...(editingCostRule?.paymentTermsOverride ?? {}),
                            retentionPct: Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-indigo-300 bg-white font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-indigo-800">{t.retentionRelease}</span>
                    <input
                      type="number"
                      value={editingCostRow.paymentTerms.retentionReleaseMonthsAfterCompletion}
                      onChange={(e) =>
                        updateItemRule(editingCostRow.costItemId, {
                          paymentTermsOverride: {
                            ...(editingCostRule?.paymentTermsOverride ?? {}),
                            retentionReleaseMonthsAfterCompletion: Math.max(0, Math.round(Number(e.target.value) || 0)),
                          },
                        })
                      }
                      className="mt-0.5 w-full px-2 py-1 rounded border border-indigo-300 bg-white font-mono"
                    />
                  </label>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => updateItemRule(editingCostRow.costItemId, { paymentTermsOverride: undefined })}
                      className="w-full px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10.5px] font-medium"
                    >
                      Reset Terms
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Legacy Preservation Drawer */}
            <div className="border border-amber-200 rounded-lg overflow-hidden bg-amber-50/60">
              <button
                type="button"
                onClick={() => setOpenLegacyRef((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between text-left text-xs text-amber-950 hover:bg-amber-100/60"
              >
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <History className="w-3.5 h-3.5 text-amber-700" />
                  Legacy `fsEngine.ts` Reference ({legacyOverrideCount} manual overrides preserved)
                </span>
                <span className="inline-flex items-center gap-1 text-[11px]">
                  {openLegacyRef ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </span>
              </button>
              {openLegacyRef && (
                <div className="p-3 bg-white border-t border-amber-200 space-y-2">
                  <div className="p-2 rounded bg-amber-50 text-[11px] text-amber-900 flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>`src/utils/fsEngine.ts` is untouched and preserved verbatim.</span>
                  </div>
                  <AllocationView
                    model={model}
                    result={result}
                    granularity={granularity}
                    onChangeGranularity={onChangeGranularity}
                    onChange={(n) => onChangeModel(n, 'Cập nhật phân bổ Legacy FS')}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* ── SECTION 05: B3 CROSS-MODULE DEPENDENCY MAPPING ───────────────── */}
      <section ref={mappingSectionRef} className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs scroll-mt-4">
        <SectionHeader
          index="05"
          title={t.sec05Title}
          subtitle={t.sec05Sub}
          open={openMapping}
          onToggle={() => setOpenMapping((v) => !v)}
          rightBadge={
            <span className="text-[11px] font-mono text-indigo-300 inline-flex items-center gap-1">
              <Link2 className="w-3.5 h-3.5" /> {blocks.length} Blocks · {allocation.rows.length} Costs ·{' '}
              {masterTasks.filter((tk) => tk.taskType !== 'summary').length} Tasks
            </span>
          }
        />
        {openMapping && (
          <div className="p-4 overflow-x-auto text-xs">
            <table className="w-full text-[11px] border-collapse border border-slate-200">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="px-2 py-1.5 text-left border-b border-slate-300">CostItem (ID)</th>
                  <th className="px-2 py-1.5 text-left border-b border-slate-300">{t.linkedTasks}</th>
                  <th className="px-2 py-1.5 text-left border-b border-slate-300">{t.linkedBlocks}</th>
                  <th className="px-2 py-1.5 text-right border-b border-slate-300">{t.approvedBudget}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allocation.rows.map((r) => (
                  <tr key={r.costItemId} className="hover:bg-slate-50">
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCostItemId(r.costItemId);
                          setOpenGantt(true);
                        }}
                        className="text-left font-semibold text-teal-800 hover:underline"
                      >
                        <span className="font-mono text-slate-500 mr-1">{r.code}</span>
                        {r.name}
                      </button>
                      <div className="font-mono text-[9.5px] text-slate-400">{r.costItemId}</div>
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap gap-1">
                        {r.linkedTaskIds.length === 0 ? (
                          <span className="text-amber-700 italic text-[10px]">Unlinked</span>
                        ) : (
                          r.linkedTaskIds.map((tid) => {
                            const tk = masterTasks.find((x) => x.id === tid);
                            return (
                              <button
                                key={tid}
                                type="button"
                                onClick={() => {
                                  setSelectedTaskId(tid);
                                  setOpenGantt(true);
                                }}
                                className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 font-mono text-[9.5px] hover:bg-sky-100"
                              >
                                {tk ? `${tk.wbsCode} ${tk.name.slice(0, 22)}` : tid}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap gap-1">
                        {blocks.length === 0 ? (
                          <span className="text-slate-400 italic text-[10px]">—</span>
                        ) : (
                          blocks.map((blk) => {
                            const active = r.linkedBlockIds.includes(blk.id);
                            return (
                              <button
                                key={blk.id}
                                type="button"
                                onClick={() => {
                                  const nextBlocks = active
                                    ? r.linkedBlockIds.filter((id) => id !== blk.id)
                                    : [...r.linkedBlockIds, blk.id];
                                  updateItemRule(r.costItemId, { linkedBlockIds: nextBlocks });
                                }}
                                className={`px-1.5 py-0.5 rounded border text-[9.5px] ${
                                  active
                                    ? 'bg-indigo-600 text-white border-indigo-700'
                                    : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                {blk.name}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold">
                      {fmtMoney(r.approvedBudget, unit, dp)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
