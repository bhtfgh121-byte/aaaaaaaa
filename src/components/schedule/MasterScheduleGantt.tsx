import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Columns3,
  Diamond,
  Flag,
  Folder,
  FolderPlus,
  FolderMinus,
  GripVertical,
  HelpCircle,
  Indent,
  Link2,
  Lock,
  Maximize2,
  Minimize2,
  Outdent,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { BuildingBlockDef, CostItem, CpmLinkType, DistributionCurve } from '../../types/fs';
import type {
  BarNamePosition,
  BaselineVersionRecord,
  ComputedScheduleTaskCpm,
  CpmScheduleResult,
  MilestoneShape,
  ProjectTimelineConfig,
  ScheduleConstraintType,
  ScheduleGranularity,
  ScheduleLang,
  ScheduleTask,
  ScheduleTaskStatus,
  ScheduleTaskType,
  TaskRiskLevel,
  TimelinePeriodBucket,
} from '../../types/schedule';
import {
  addWorkingDays,
  applyGroupColorCascade,
  axisUnitToWorkingDays,
  calendarDaysBetween,
  computeCpmSchedule,
  countWorkingDaysInclusive,
  durationToAxisUnit,
  formatDateDdMmYyyy,
  formatDurationByAxis,
  formatPredecessorsText,
  groupTasksIntoSummary,
  indentTasksUnderPrevious,
  normalizeToWorkingDay,
  outdentTasks,
  parsePredecessorsText,
  renumberWbsHierarchy,
  reorderScheduleTask,
  syncTasksFromCostItems,
  ungroupTaskOrSummary,
  validateTaskScheduleConsistency,
} from '../../utils/cpmEngine';
import { SCHEDULE_I18N } from '../../utils/scheduleI18n';
import { DateDdMmYyyyInput } from './DateDdMmYyyyInput';

interface ViolatedPredLinkInfo {
  code: string;
  name: string;
  linkType: CpmLinkType;
  lagDays: number;
  predStart: string;
  predFinish: string;
}

interface ConflictImpactedTask {
  id: string;
  code: string;
  name: string;
  role: 'self' | 'predecessor' | 'successor';
  oldStart: string;
  oldFinish: string;
  newStart: string;
  newFinish: string;
  oldFloat: number;
  newFloat: number;
}

type PendingDateConflict =
  | {
      kind: 'start_before_pred';
      taskId: string;
      taskCode: string;
      taskName: string;
      rawRequestedIso: string;
      requestedIso: string;
      predDrivenEsDate: string;
      predCodes: string[];
      violatedLinks: ViolatedPredLinkInfo[];
      impactedTasks: ConflictImpactedTask[];
      projectFinishBefore: string;
      projectFinishAfter: string;
      violationDays: number;
      source: 'wbs' | 'inspector' | 'drag';
    }
  | {
      kind: 'finish_before_start';
      taskId: string;
      taskCode: string;
      taskName: string;
      rawRequestedFinishIso: string;
      requestedFinishIso: string;
      currentStartIso: string;
      durationDays: number;
      shiftedStartIso: string;
      impactedTasks: ConflictImpactedTask[];
      projectFinishBefore: string;
      projectFinishAfter: string;
    }
  | {
      kind: 'finish_before_pred';
      taskId: string;
      taskCode: string;
      taskName: string;
      rawRequestedFinishIso: string;
      requestedFinishIso: string;
      predDrivenEfDate: string;
      predDrivenEsDate: string;
      currentStartIso: string;
      predCodes: string[];
      violatedLinks: ViolatedPredLinkInfo[];
      impactedTasks: ConflictImpactedTask[];
      projectFinishBefore: string;
      projectFinishAfter: string;
      violationDays: number;
    };

const CONSTRAINT_LABELS: Record<ScheduleConstraintType, { short: string; labelVi: string; labelEn: string }> = {
  ASAP: { short: 'ASAP', labelVi: 'Tự động sớm nhất (ASAP)', labelEn: 'As Soon As Possible' },
  SNET: { short: 'SNET', labelVi: 'Không sớm hơn (SNET)', labelEn: 'Start No Earlier Than' },
  FNLT: { short: 'FNLT', labelVi: 'Không trễ hơn (FNLT)', labelEn: 'Finish No Later Than' },
  MSO: { short: 'MSO', labelVi: 'Bắt buộc bắt đầu (MSO)', labelEn: 'Must Start On' },
  MFO: { short: 'MFO', labelVi: 'Bắt buộc kết thúc (MFO)', labelEn: 'Must Finish On' },
};

// No red swatch by default — red is strictly reserved for opt-in "Hiện đường găng" mode & cycle errors
const BAR_COLOR_PALETTE: Array<{ hex: string; label: string }> = [
  { hex: '#0284c7', label: 'Xanh dương' },
  { hex: '#0891b2', label: 'Xanh ngọc' },
  { hex: '#0f766e', label: 'Teal' },
  { hex: '#059669', label: 'Xanh lá' },
  { hex: '#16a34a', label: 'Lục tươi' },
  { hex: '#d97706', label: 'Hổ phách' },
  { hex: '#ea580c', label: 'Cam' },
  { hex: '#4f46e5', label: 'Chàm' },
  { hex: '#7c3aed', label: 'Tím' },
  { hex: '#475569', label: 'Xám đậm' },
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(15, 23, 42, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgba(15, 23, 42, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Build deterministic non-red default colors for top-level Summary groups so groups/owners are immediately distinguishable */
function buildRootGroupDefaultColors(tasks: ScheduleTask[]): Map<string, string> {
  const map = new Map<string, string>();
  let idx = 0;
  for (const tk of tasks) {
    if (!tk.parentId && tk.taskType === 'summary') {
      map.set(tk.id, tk.barColor || BAR_COLOR_PALETTE[idx % BAR_COLOR_PALETTE.length].hex);
      idx++;
    }
  }
  return map;
}

/** Resolve own barColor, owning ancestor group barColor, or root group's deterministic non-red default */
function resolveEffectiveGroupColor(
  task: ScheduleTask,
  byId: Map<string, ScheduleTask>,
  rootDefaults?: Map<string, string>
): string | undefined {
  if (task.barColor) return task.barColor;
  let rootId = task.id;
  let p = task.parentId;
  let guard = 0;
  while (p && guard < 12) {
    const parent = byId.get(p);
    if (!parent) break;
    if (parent.barColor) return parent.barColor;
    rootId = parent.id;
    p = parent.parentId;
    guard++;
  }
  return rootDefaults?.get(rootId);
}

const MILESTONE_SHAPES: Array<{ id: MilestoneShape; labelVi: string; labelEn: string }> = [
  { id: 'diamond', labelVi: 'Thoi (Diamond)', labelEn: 'Diamond' },
  { id: 'flag', labelVi: 'Cờ (Flag)', labelEn: 'Flag' },
  { id: 'star', labelVi: 'Ngôi sao (Star)', labelEn: 'Star' },
  { id: 'triangle', labelVi: 'Tam giác', labelEn: 'Triangle' },
  { id: 'circle', labelVi: 'Tròn (Circle)', labelEn: 'Circle' },
  { id: 'hexagon', labelVi: 'Lục giác', labelEn: 'Hexagon' },
];

const NAME_POS_OPTIONS: Array<{ id: BarNamePosition; labelVi: string; labelEn: string }> = [
  { id: 'above', labelVi: 'Trên', labelEn: 'Above' },
  { id: 'right', labelVi: 'Phải', labelEn: 'Right' },
  { id: 'left', labelVi: 'Trái', labelEn: 'Left' },
  { id: 'inside', labelVi: 'Trong', labelEn: 'Inside' },
];

const CURVE_SHORT: Record<DistributionCurve, string> = {
  bell: 'S-Curve',
  ascending: 'Ramp↑',
  descending: 'Ramp↓',
  even: 'Even',
  random: 'Var',
  manual: 'Manual',
};

const STATUS_STYLE: Record<ScheduleTaskStatus, string> = {
  not_started: 'bg-slate-100 text-slate-600 border-slate-200',
  in_progress: 'bg-sky-50 text-sky-800 border-sky-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  delayed: 'bg-rose-50 text-rose-800 border-rose-300 font-bold',
  on_hold: 'bg-amber-50 text-amber-800 border-amber-300',
};

const RISK_STYLE: Record<TaskRiskLevel, string> = {
  low: 'bg-slate-100 text-slate-600',
  medium: 'bg-amber-100 text-amber-800',
  high: 'bg-orange-100 text-orange-800',
  critical: 'bg-rose-600 text-white',
};

interface MasterScheduleGanttProps {
  lang: ScheduleLang;
  axisGran: ScheduleGranularity;
  config: ProjectTimelineConfig;
  tasks: ScheduleTask[];
  cpm: CpmScheduleResult;
  periods: TimelinePeriodBucket[];
  costItems: CostItem[];
  blocks: BuildingBlockDef[];
  colWidth: number;
  selectedTaskId: string | null;
  highlightedTaskIds: Set<string>;
  wbsGroupFilter: string;
  blockFilter: string;
  traceTaskRequest?: { taskId: string; seq: number } | null;
  onSelectTask: (taskId: string | null) => void;
  onChangeTasks: (next: ScheduleTask[], label: string, majorChange?: boolean) => void;
  onLockNewBaseline: (name?: string) => void;
  onSelectBaseline: (baselineId: string) => void;
  taskCurveWarnings?: Map<
    string,
    { curves: DistributionCurve[]; mismatchedCostIds: string[]; overriddenCostIds: string[] }
  >;
  costCurveInfoById?: Map<string, { curve: DistributionCurve; isOverridden: boolean }>;
  onApplyTaskCurveToCosts?: (taskId: string, curve: DistributionCurve) => void;
  onResetCostCurveOverride?: (costItemId: string) => void;
}

type DragInfo =
  | {
      kind: 'move';
      taskId: string;
      startX: number;
      origEsDate: string;
      origDur: number;
    }
  | {
      kind: 'resize';
      taskId: string;
      startX: number;
      origDur: number;
    };

type ClickedLink = {
  successorId: string;
  predIndex: number;
};

type ColGroupMode = 'basic' | 'cpm' | 'control';

function fmtShortDate(iso?: string): string {
  return formatDateDdMmYyyy(iso);
}

/** Render one of the 6 selectable Milestone shapes centered at (cx, cy) */
function renderMilestoneSvg(
  shape: MilestoneShape,
  cx: number,
  cy: number,
  fill: string,
  stroke: string,
  strokeWidth: number
) {
  switch (shape) {
    case 'flag':
      return (
        <g>
          <line x1={cx} y1={cy - 9} x2={cx} y2={cy + 9} stroke={stroke} strokeWidth={2} />
          <polygon points={`${cx},${cy - 9} ${cx + 11},${cy - 4.5} ${cx},${cy}`} fill={fill} stroke={stroke} strokeWidth={0.9} />
        </g>
      );
    case 'star': {
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 9 : 4;
        const a = (Math.PI / 5) * i - Math.PI / 2;
        pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`);
      }
      return <polygon points={pts.join(' ')} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
    }
    case 'triangle':
      return (
        <polygon
          points={`${cx},${cy - 8.5} ${cx + 8.5},${cy + 7} ${cx - 8.5},${cy + 7}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
    case 'circle':
      return <circle cx={cx} cy={cy} r={7.5} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
    case 'hexagon': {
      const pts: string[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        pts.push(`${cx + 8 * Math.cos(a)},${cy + 8 * Math.sin(a)}`);
      }
      return <polygon points={pts.join(' ')} fill={fill} stroke={stroke} strokeWidth={strokeWidth} />;
    }
    case 'diamond':
    default:
      return (
        <polygon
          points={`${cx},${cy - 8.5} ${cx + 8.5},${cy} ${cx},${cy + 8.5} ${cx - 8.5},${cy}`}
          fill={fill}
          stroke={stroke}
          strokeWidth={strokeWidth}
        />
      );
  }
}

export function MasterScheduleGantt({
  lang,
  axisGran,
  config,
  tasks,
  cpm,
  periods,
  costItems,
  blocks,
  colWidth,
  selectedTaskId,
  highlightedTaskIds,
  wbsGroupFilter,
  blockFilter,
  traceTaskRequest,
  onSelectTask,
  onChangeTasks,
  onLockNewBaseline,
  onSelectBaseline,
  taskCurveWarnings,
  costCurveInfoById,
  onApplyTaskCurveToCosts,
  onResetCostCurveOverride,
}: MasterScheduleGanttProps) {
  const t = SCHEDULE_I18N[lang];
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [colMode, setColMode] = useState<ColGroupMode>('cpm');
  const [expandedHeight, setExpandedHeight] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showColMenu, setShowColMenu] = useState(false);
  const [leftPanePct, setLeftPanePct] = useState<number>(58);
  const [colVis, setColVis] = useState({
    wbsCode: true,
    costBadge: true,
    blockBadge: true,
    actualStartCol: false,
    curveCol: false,
    statusCol: false,
    cpmDates: true,
  });

  // Bar label positioning & visual toggles
  const [showBarName, setShowBarName] = useState(true);
  const [barNamePos, setBarNamePos] = useState<BarNamePosition>('above');
  const [showBarStart, setShowBarStart] = useState(true);
  const [showBarFinish, setShowBarFinish] = useState(true);
  const [showBarPct, setShowBarPct] = useState(true);
  const [showBaselineLayer, setShowBaselineLayer] = useState(true);
  const [showActualLayer, setShowActualLayer] = useState(true);
  const [showForecastLayer, setShowForecastLayer] = useState(true);
  const [showFloatBars, setShowFloatBars] = useState(true);
  const [showArrows, setShowArrows] = useState(true);
  const [showDataDate, setShowDataDate] = useState(true);
  const [showCriticalPath, setShowCriticalPath] = useState(false);
  const [showInspectorStyle, setShowInspectorStyle] = useState(false);
  const [showInspectorLinks, setShowInspectorLinks] = useState(false);

  // Inline keyboard draft states (FIXES keyboard typing bug in Ngày LV & Predecessors!)
  const [durationDrafts, setDurationDrafts] = useState<Record<string, string>>({});
  const [predDrafts, setPredDrafts] = useState<Record<string, string>>({});
  const [predErrors, setPredErrors] = useState<Record<string, string>>({});

  // Multi-select checkboxes for Group / Ungroup
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [showGroupInput, setShowGroupInput] = useState(false);
  const [groupNameDraft, setGroupNameDraft] = useState('');

  // Row Drag-and-Drop state
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; pos: 'before' | 'after' | 'inside' } | null>(null);

  // Delete inline confirmation (for summary groups — no window.confirm!)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Editors & Inspector Draft
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [taskDraft, setTaskDraft] = useState<ScheduleTask | null>(null);
  const [taskDraftDirty, setTaskDraftDirty] = useState(false);
  const [editingLinkTaskId, setEditingLinkTaskId] = useState<string | null>(null);
  const [clickedLink, setClickedLink] = useState<ClickedLink | null>(null);
  const [newPredId, setNewPredId] = useState('');
  const [newPredType, setNewPredType] = useState<CpmLinkType>('FS');
  const [newPredLag, setNewPredLag] = useState(0);
  const [newBaselineNote, setNewBaselineNote] = useState('');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{ taskId: string; dxPx: number; mode: 'move' | 'resize' } | null>(null);
  const [flashTaskId, setFlashTaskId] = useState<string | null>(null);

  const dragRef = useRef<DragInfo | null>(null);
  const leftHeadRef = useRef<HTMLDivElement | null>(null);
  const rightHeadRef = useRef<HTMLDivElement | null>(null);
  const leftBodyRef = useRef<HTMLDivElement | null>(null);
  const rightBodyRef = useRef<HTMLDivElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const activeScrollerRef = useRef<'left' | 'right' | null>(null);
  const scrollResetTimerRef = useRef<number | null>(null);
  const inspectorRef = useRef<HTMLDivElement | null>(null);
  const [axisDurDraft, setAxisDurDraft] = useState<string>('');
  const [actualDateError, setActualDateError] = useState<string | null>(null);
  const [pendingDateConflict, setPendingDateConflict] = useState<PendingDateConflict | null>(null);

  // Sync draft when selectedTaskId changes
  useEffect(() => {
    if (!selectedTaskId) {
      setTaskDraft(null);
      setTaskDraftDirty(false);
      return;
    }
    const found = tasks.find((tk) => tk.id === selectedTaskId);
    if (found) {
      setTaskDraft({
        ...found,
        linkedCostItemIds: [...(found.linkedCostItemIds ?? [])],
        linkedBlockIds: [...(found.linkedBlockIds ?? [])],
        predecessors: [...(found.predecessors ?? [])],
      });
      setAxisDurDraft(String(durationToAxisUnit(found.durationDays, axisGran, config.workingDaysPerWeek)));
      setActualDateError(null);
      setTaskDraftDirty(false);
    }
  }, [selectedTaskId, tasks, axisGran, config.workingDaysPerWeek]);

  // Visible rows honoring collapsed groups + B4 filters
  const visibleRows = useMemo(() => {
    const out: ComputedScheduleTaskCpm[] = [];
    const byId = new Map(tasks.map((task) => [task.id, task]));
    const isHidden = (task: ScheduleTask): boolean => {
      let p = task.parentId;
      let guard = 0;
      while (p && guard < 10) {
        if (collapsedIds.has(p)) return true;
        p = byId.get(p)?.parentId;
        guard++;
      }
      return false;
    };
    for (const c of cpm.computedTasks) {
      if (isHidden(c.task)) continue;
      if (wbsGroupFilter !== 'all') {
        const rootId = c.task.parentId ?? c.task.id;
        if (c.task.id !== wbsGroupFilter && rootId !== wbsGroupFilter) continue;
      }
      if (blockFilter !== 'all') {
        if (!c.isSummary && !c.linkedBlockIds.includes(blockFilter)) continue;
      }
      out.push(c);
    }
    return out;
  }, [cpm.computedTasks, tasks, collapsedIds, wbsGroupFilter, blockFilter]);

  const rowH = 44; // Generous height so Start/Finish/Name-above never clip!
  const ganttBodyH = Math.max(180, visibleRows.length * rowH + 16);
  const rowYMap = useMemo(() => {
    const map = new Map<string, number>();
    visibleRows.forEach((r, idx) => map.set(r.task.id, idx * rowH + rowH / 2 + 4));
    return map;
  }, [visibleRows]);

  // B4 Trace alert auto-expand collapsed parents + scroll row directly into view + flash!
  useEffect(() => {
    if (!traceTaskRequest) return;
    const { taskId } = traceTaskRequest;
    const target = tasks.find((tk) => tk.id === taskId);
    if (!target) return;

    // Expand all ancestor summary groups
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      let p = target.parentId;
      let guard = 0;
      while (p && guard < 10) {
        next.delete(p);
        p = tasks.find((tk) => tk.id === p)?.parentId;
        guard++;
      }
      return next;
    });

    setInspectorOpen(true);
    setFlashTaskId(taskId);
    const timer = window.setTimeout(() => setFlashTaskId(null), 2600);

    // Scroll BOTH synchronized vertical scrollers after DOM paints expanded rows
    window.setTimeout(() => {
      const container = leftBodyRef.current;
      const rowEl = container?.querySelector(`[data-task-row-id="${taskId}"]`) as HTMLElement | null;
      if (container && rowEl) {
        const targetTop = Math.max(0, rowEl.offsetTop - container.clientHeight / 2 + rowH / 2);
        container.scrollTo({ top: targetTop, behavior: 'smooth' });
        if (rightBodyRef.current) rightBodyRef.current.scrollTo({ top: targetTop, behavior: 'smooth' });
      }
      // Also center Gantt bar horizontally
      const comp = cpm.taskMap.get(taskId);
      if (comp && rightBodyRef.current) {
        const barX = dateToX(comp.esDate);
        rightBodyRef.current.scrollTo({ left: Math.max(0, barX - 180), behavior: 'smooth' });
      }
    }, 120);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traceTaskRequest]);

  const baselineVersions: BaselineVersionRecord[] = config.baselineVersions ?? [];
  const totalWidthPx = Math.max(640, periods.length * colWidth);
  const firstStart = periods[0]?.startDate ?? cpm.projectStartDate;
  const lastEnd = periods[periods.length - 1]?.endDate ?? cpm.projectFinishDate;
  const totalCalSpan = Math.max(14, calendarDaysBetween(firstStart, lastEnd) + 1);
  const pxPerCalDay = totalWidthPx / totalCalSpan;

  const dateToX = (iso: string) => {
    const d = calendarDaysBetween(firstStart, iso);
    return Math.max(0, Math.min(totalWidthPx, d * pxPerCalDay));
  };

  // Position Gantt horizontally so ~2 lead-in periods stay visible left of projectStartDate (still scrollable back all 10 periods!)
  const hasLeadInBuffer = firstStart < config.projectStartDate;
  const projectStartX = hasLeadInBuffer ? dateToX(config.projectStartDate) : 0;
  useEffect(() => {
    const el = rightBodyRef.current;
    if (!el || !hasLeadInBuffer) return;
    const targetLeft = Math.max(0, projectStartX - colWidth * 2);
    el.scrollLeft = targetLeft;
    if (rightHeadRef.current) rightHeadRef.current.scrollLeft = targetLeft;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [axisGran, config.projectStartDate]);

  const taskById = useMemo(() => new Map(tasks.map((tk) => [tk.id, tk])), [tasks]);
  const rootGroupDefaults = useMemo(() => buildRootGroupDefaultColors(tasks), [tasks]);

  const updateTask = (taskId: string, patch: Partial<ScheduleTask>, label: string, major = false) => {
    onChangeTasks(
      tasks.map((task) => (task.id === taskId ? { ...task, ...patch } : task)),
      label,
      major
    );
  };

  const handleQuickGroupColor = (taskId: string, color: string | undefined) => {
    const next = applyGroupColorCascade(tasks, taskId, color);
    onChangeTasks(next, color ? `Đổi màu cả nhóm → ${color}` : 'Đặt lại màu mặc định nhóm', false);
    if (taskDraft) {
      const updatedSelf = next.find((x) => x.id === taskDraft.id);
      if (updatedSelf) setTaskDraft({ ...taskDraft, barColor: updatedSelf.barColor });
    }
    setSyncNotice(
      lang === 'vi'
        ? color
          ? 'Đã đổi màu cho toàn bộ nhóm (Summary, các Bar, Milestone và nền WBS đậm → nhạt theo cấp).'
          : 'Đã đặt lại màu phân nhóm mặc định (không dùng màu đỏ).'
        : 'Updated color for the entire group and WBS hierarchy tint.'
    );
    window.setTimeout(() => setSyncNotice(null), 2800);
  };

  const handleApplyTaskDraft = () => {
    if (!taskDraft) return;
    if (taskDraft.actualStartDate && taskDraft.actualFinishDate && taskDraft.actualFinishDate < taskDraft.actualStartDate) {
      setActualDateError(
        lang === 'vi'
          ? `TT KT (${taskDraft.actualFinishDate}) không được trước TT BĐ (${taskDraft.actualStartDate}).`
          : `Actual Finish (${taskDraft.actualFinishDate}) cannot be earlier than Actual Start (${taskDraft.actualStartDate}).`
      );
      return;
    }
    setActualDateError(null);
    const origTask = tasks.find((tk) => tk.id === taskDraft.id);
    const cleaned: ScheduleTask = {
      ...taskDraft,
      name: taskDraft.name.trim() || taskDraft.wbsCode || 'Công việc',
      durationDays:
        taskDraft.taskType === 'milestone'
          ? 0
          : taskDraft.taskType === 'summary'
          ? 0
          : Math.max(1, Math.round(Number(taskDraft.durationDays) || 1)),
      actualProgressPct: Math.max(0, Math.min(100, Number(taskDraft.actualProgressPct) || 0)),
    };
    let next = renumberWbsHierarchy(tasks.map((tk) => (tk.id === cleaned.id ? cleaned : tk)));
    // Changing barColor on ANY row inside a group (Summary, Task bar, OR Milestone) cascades to the ENTIRE group!
    if (cleaned.barColor !== origTask?.barColor) {
      next = applyGroupColorCascade(next, cleaned.id, cleaned.barColor);
    }
    onChangeTasks(next, `Áp dụng chỉnh sửa: ${cleaned.wbsCode} ${cleaned.name}`, false);
    setTaskDraftDirty(false);
    setSyncNotice(
      lang === 'vi'
        ? `Đã áp dụng chỉnh sửa cho [${cleaned.wbsCode}] ${cleaned.name}.`
        : `Applied edits to [${cleaned.wbsCode}] ${cleaned.name}.`
    );
    window.setTimeout(() => setSyncNotice(null), 3000);
  };

  const handleCommitDuration = (taskId: string) => {
    const raw = durationDrafts[taskId];
    if (raw === undefined) return;
    const parsed = Math.round(Number(raw.replace(',', '.')));
    setDurationDrafts((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
    if (!Number.isFinite(parsed) || parsed < 1) return;
    const orig = tasks.find((tk) => tk.id === taskId);
    if (!orig || orig.durationDays === parsed) return;
    updateTask(taskId, { durationDays: parsed }, `Sửa thời lượng → ${parsed} ngày LV`, false);
  };

  // Step 1: Reset task back to pure CPM auto-calculation (ASAP)
  const handleResetTaskAutoDate = (taskId: string) => {
    const target = tasks.find((tk) => tk.id === taskId);
    if (!target) return;
    updateTask(
      taskId,
      {
        constraintType: 'ASAP',
        constraintDate: undefined,
        constraintStartDate: undefined,
        dateSource: 'auto_cpm',
      },
      `Đặt lại ngày tự động (ASAP): ${target.wbsCode}`,
      false
    );
    setSyncNotice(
      lang === 'vi'
        ? `Đã đặt lại [${target.wbsCode}] về tính ngày tự động theo CPM (ASAP).`
        : `Reset [${target.wbsCode}] to automatic CPM scheduling (ASAP).`
    );
    window.setTimeout(() => setSyncNotice(null), 2600);
  };

  // Step 1: Pure dry-run CPM impact preview when user proposes a conflicting date
  const computeConflictImpactPreview = (
    targetId: string,
    patch: Partial<ScheduleTask>
  ): { impactedTasks: ConflictImpactedTask[]; projectFinishBefore: string; projectFinishAfter: string } => {
    const nextTasks = tasks.map((tk) => (tk.id === targetId ? { ...tk, ...patch } : tk));
    const simCpm = computeCpmSchedule(nextTasks, config);
    const impacted: ConflictImpactedTask[] = [];
    for (const oldC of cpm.computedTasks) {
      if (oldC.isSummary) continue;
      const newC = simCpm.taskMap.get(oldC.task.id);
      if (!newC) continue;
      const dateChanged = oldC.esDate !== newC.esDate || oldC.efDate !== newC.efDate;
      const floatTurnedBad = newC.totalFloatDays < 0 && newC.totalFloatDays !== oldC.totalFloatDays;
      if (oldC.task.id === targetId || dateChanged || floatTurnedBad) {
        impacted.push({
          id: oldC.task.id,
          code: oldC.task.wbsCode,
          name: oldC.task.name,
          role: oldC.task.id === targetId ? 'self' : floatTurnedBad && !dateChanged ? 'predecessor' : 'successor',
          oldStart: oldC.esDate,
          oldFinish: oldC.efDate,
          newStart: newC.esDate,
          newFinish: newC.efDate,
          oldFloat: oldC.totalFloatDays,
          newFloat: newC.totalFloatDays,
        });
      }
    }
    return {
      impactedTasks: impacted,
      projectFinishBefore: cpm.projectFinishDate,
      projectFinishAfter: simCpm.projectFinishDate,
    };
  };

  // Step 1: Direct Start date edit with explicit SNET vs MSO conflict handling & live impact preview (NEVER deletes Predecessor!)
  const handleEditTaskStartDate = (
    comp: ComputedScheduleTaskCpm,
    newIso: string | undefined,
    source: 'wbs' | 'inspector' | 'drag' = 'wbs'
  ) => {
    if (!newIso || comp.isSummary) return;
    const normalized = normalizeToWorkingDay(newIso, config);
    const wasNormalized = normalized !== newIso;
    const preds = comp.task.predecessors ?? [];
    const hasPreds = preds.length > 0;
    const predCodes = preds.map((p) => tasks.find((tk) => tk.id === p.predecessorId)?.wbsCode ?? p.predecessorId);

    if (hasPreds && normalized < comp.predDrivenEsDate) {
      const viol = Math.max(1, countWorkingDaysInclusive(normalized, comp.predDrivenEsDate, config) - 1);
      const violatedLinks: ViolatedPredLinkInfo[] = [];
      for (const lk of preds) {
        const pComp = cpm.taskMap.get(lk.predecessorId);
        if (!pComp) continue;
        // Identify every predecessor relation whose required start exceeds normalized
        const pStart = lk.type === 'SS' || lk.type === 'SF' ? pComp.esDate : pComp.efDate;
        const reqApprox =
          lk.type === 'FS'
            ? addWorkingDays(pComp.efDate, 1 + lk.lagDays, config)
            : lk.type === 'SS'
            ? addWorkingDays(pComp.esDate, lk.lagDays, config)
            : lk.type === 'FF'
            ? addWorkingDays(pComp.efDate, lk.lagDays - Math.max(0, comp.durationDays - 1), config)
            : addWorkingDays(pComp.esDate, lk.lagDays - Math.max(0, comp.durationDays - 1), config);
        if (normalized < reqApprox || pStart >= normalized) {
          violatedLinks.push({
            code: pComp.task.wbsCode,
            name: pComp.task.name,
            linkType: lk.type,
            lagDays: lk.lagDays,
            predStart: pComp.esDate,
            predFinish: pComp.efDate,
          });
        }
      }
      if (violatedLinks.length === 0) {
        for (const lk of preds) {
          const pComp = cpm.taskMap.get(lk.predecessorId);
          if (pComp) {
            violatedLinks.push({
              code: pComp.task.wbsCode,
              name: pComp.task.name,
              linkType: lk.type,
              lagDays: lk.lagDays,
              predStart: pComp.esDate,
              predFinish: pComp.efDate,
            });
          }
        }
      }
      const sim = computeConflictImpactPreview(comp.task.id, {
        constraintType: 'MSO',
        constraintDate: normalized,
        constraintStartDate: undefined,
        dateSource: 'manual_override',
      });
      setPendingDateConflict({
        kind: 'start_before_pred',
        taskId: comp.task.id,
        taskCode: comp.task.wbsCode,
        taskName: comp.task.name,
        rawRequestedIso: newIso,
        requestedIso: normalized,
        predDrivenEsDate: comp.predDrivenEsDate,
        predCodes,
        violatedLinks,
        impactedTasks: sim.impactedTasks,
        projectFinishBefore: sim.projectFinishBefore,
        projectFinishAfter: sim.projectFinishAfter,
        violationDays: viol,
        source,
      });
      return;
    }

    const activeType = comp.effectiveConstraintType === 'MSO' ? 'MSO' : 'SNET';
    updateTask(
      comp.task.id,
      {
        constraintType: activeType,
        constraintDate: normalized,
        constraintStartDate: activeType === 'SNET' ? normalized : comp.task.constraintStartDate,
        dateSource: 'manual_override',
      },
      `Chỉnh tay Start (${activeType}) → ${formatDateDdMmYyyy(normalized)}`,
      source === 'drag'
    );
    if (wasNormalized) {
      setSyncNotice(
        `Ngày ${formatDateDdMmYyyy(newIso)} rơi vào ngày nghỉ — đã chuẩn hóa sang ngày LV ${formatDateDdMmYyyy(normalized)} và tính lại CPM.`
      );
      window.setTimeout(() => setSyncNotice(null), 4000);
    }
  };

  // Step 1: Direct Finish date edit with conflict detection, impact preview & duration recalculation
  const handleEditTaskFinishDate = (comp: ComputedScheduleTaskCpm, newIso: string | undefined) => {
    if (!newIso || comp.isSummary) return;
    const normalized = normalizeToWorkingDay(newIso, config);
    const wasNormalized = normalized !== newIso;
    if (comp.isMilestone) {
      handleEditTaskStartDate(comp, newIso, 'wbs');
      return;
    }
    if (normalized < comp.esDate) {
      const shiftedStart = normalizeToWorkingDay(
        addWorkingDays(normalized, -Math.max(0, comp.durationDays - 1), config),
        config
      );
      const sim = computeConflictImpactPreview(comp.task.id, {
        constraintType: 'MSO',
        constraintDate: shiftedStart,
        constraintStartDate: undefined,
        dateSource: 'manual_override',
      });
      setPendingDateConflict({
        kind: 'finish_before_start',
        taskId: comp.task.id,
        taskCode: comp.task.wbsCode,
        taskName: comp.task.name,
        rawRequestedFinishIso: newIso,
        requestedFinishIso: normalized,
        currentStartIso: comp.esDate,
        durationDays: comp.durationDays,
        shiftedStartIso: shiftedStart,
        impactedTasks: sim.impactedTasks,
        projectFinishBefore: sim.projectFinishBefore,
        projectFinishAfter: sim.projectFinishAfter,
      });
      return;
    }

    const preds = comp.task.predecessors ?? [];
    const hasPreds = preds.length > 0;
    if (
      hasPreds &&
      (comp.effectiveConstraintType === 'MFO' || comp.effectiveConstraintType === 'FNLT') &&
      normalized < comp.predDrivenEfDate
    ) {
      const viol = Math.max(1, countWorkingDaysInclusive(normalized, comp.predDrivenEfDate, config) - 1);
      const predCodes = preds.map((p) => tasks.find((tk) => tk.id === p.predecessorId)?.wbsCode ?? p.predecessorId);
      const violatedLinks: ViolatedPredLinkInfo[] = preds
        .map((lk) => {
          const pComp = cpm.taskMap.get(lk.predecessorId);
          return pComp
            ? {
                code: pComp.task.wbsCode,
                name: pComp.task.name,
                linkType: lk.type,
                lagDays: lk.lagDays,
                predStart: pComp.esDate,
                predFinish: pComp.efDate,
              }
            : null;
        })
        .filter((x): x is ViolatedPredLinkInfo => x !== null);
      const sim = computeConflictImpactPreview(comp.task.id, {
        constraintType: 'MFO',
        constraintDate: normalized,
        dateSource: 'manual_override',
      });
      setPendingDateConflict({
        kind: 'finish_before_pred',
        taskId: comp.task.id,
        taskCode: comp.task.wbsCode,
        taskName: comp.task.name,
        rawRequestedFinishIso: newIso,
        requestedFinishIso: normalized,
        predDrivenEfDate: comp.predDrivenEfDate,
        predDrivenEsDate: comp.predDrivenEsDate,
        currentStartIso: comp.esDate,
        predCodes,
        violatedLinks,
        impactedTasks: sim.impactedTasks,
        projectFinishBefore: sim.projectFinishBefore,
        projectFinishAfter: sim.projectFinishAfter,
        violationDays: viol,
      });
      return;
    }

    const nextWd = Math.max(1, countWorkingDaysInclusive(comp.esDate, normalized, config));
    if (comp.effectiveConstraintType === 'MFO' || comp.effectiveConstraintType === 'FNLT') {
      updateTask(
        comp.task.id,
        {
          constraintType: comp.effectiveConstraintType,
          constraintDate: normalized,
          dateSource: 'manual_override',
          durationDays: nextWd,
        },
        `Chỉnh Finish (${comp.effectiveConstraintType}) → ${formatDateDdMmYyyy(normalized)} (${nextWd}ng)`,
        false
      );
    } else {
      updateTask(
        comp.task.id,
        { durationDays: nextWd },
        `Chỉnh Finish → ${formatDateDdMmYyyy(normalized)} (${nextWd} ngày LV)`,
        false
      );
    }
    if (wasNormalized) {
      setSyncNotice(
        `Ngày ${formatDateDdMmYyyy(newIso)} rơi vào ngày nghỉ — đã chuẩn hóa sang ngày LV ${formatDateDdMmYyyy(normalized)} và tính lại CPM.`
      );
      window.setTimeout(() => setSyncNotice(null), 4000);
    }
  };

  // Step 1: Apply explicit constraint type from Inspector
  const handleChangeConstraint = (
    comp: ComputedScheduleTaskCpm,
    nextType: ScheduleConstraintType,
    nextDate?: string
  ) => {
    if (nextType === 'ASAP') {
      handleResetTaskAutoDate(comp.task.id);
      return;
    }
    const targetIso = normalizeToWorkingDay(
      nextDate ??
        comp.effectiveConstraintDate ??
        (nextType === 'FNLT' || nextType === 'MFO' ? comp.efDate : comp.esDate),
      config
    );
    updateTask(
      comp.task.id,
      {
        constraintType: nextType,
        constraintDate: targetIso,
        constraintStartDate: nextType === 'SNET' ? targetIso : undefined,
        dateSource: 'manual_override',
      },
      `Đặt ràng buộc ${nextType} (${formatDateDdMmYyyy(targetIso)})`,
      false
    );
  };

  const handleCommitInlinePred = (taskId: string) => {
    const raw = predDrafts[taskId];
    if (raw === undefined) return;
    const { links, errors } = parsePredecessorsText(raw, tasks, taskId);
    if (errors.length > 0) {
      setPredErrors((prev) => ({ ...prev, [taskId]: `${t.invalidPredSyntax}: ${errors.join(', ')}` }));
      return;
    }
    setPredErrors((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
    setPredDrafts((prev) => {
      const next = { ...prev };
      delete next[taskId];
      return next;
    });
    updateTask(taskId, { predecessors: links }, 'Sửa Predecessor trực tiếp', false);
  };

  const handleAddTask = (kind: 'task' | 'milestone') => {
    const selTask = selectedTaskId ? tasks.find((tk) => tk.id === selectedTaskId) : null;
    const targetParent =
      selTask?.taskType === 'summary'
        ? selTask
        : selTask?.parentId
        ? tasks.find((tk) => tk.id === selTask.parentId)
        : tasks.find((tk) => tk.taskType === 'summary');
    const id = `${kind === 'milestone' ? 'ms' : 't'}-${Date.now()}`;
    const nextTask: ScheduleTask = {
      id,
      wbsCode: '0',
      parentId: targetParent?.id,
      level: targetParent ? 2 : 1,
      name:
        kind === 'milestone'
          ? lang === 'vi'
            ? 'Mốc kiểm soát mới'
            : 'New Milestone'
          : lang === 'vi'
          ? 'Công việc mới'
          : 'New Task',
      taskType: kind,
      durationDays: kind === 'milestone' ? 0 : 25,
      predecessors: [],
      actualProgressPct: 0,
      accrualCurve: 'bell',
      weight: 1,
      linkedCostItemIds: [],
      linkedBlockIds: [],
      phaseId: 'exec',
      barColor: targetParent?.barColor,
      milestoneShape: kind === 'milestone' ? 'diamond' : undefined,
    };
    const nextList = renumberWbsHierarchy([...tasks, nextTask]);
    onChangeTasks(nextList, kind === 'milestone' ? 'Thêm Milestone mới' : 'Thêm công việc mới', false);
    if (targetParent) {
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(targetParent.id);
        return next;
      });
    }
    onSelectTask(id);
    setInspectorOpen(true);
    setSyncNotice(
      lang === 'vi'
        ? `Đã tạo ${kind === 'milestone' ? 'Milestone' : 'công tác'} mới — hãy chỉnh thông tin bên dưới và bấm "Áp dụng chỉnh sửa".`
        : `Created new ${kind} — edit details below and click "Apply".`
    );
    window.setTimeout(() => {
      inspectorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
  };

  const handleSyncFromCost = () => {
    const { tasks: nextTasks, addedCount, summaryId } = syncTasksFromCostItems(tasks, costItems);
    if (addedCount === 0) {
      setSyncNotice(
        lang === 'vi'
          ? 'Tất cả khoản mục trong 03. Cost Estimation đã được liên kết với tiến độ.'
          : 'All 03. Cost Estimation items are already linked.'
      );
      window.setTimeout(() => setSyncNotice(null), 3500);
      return;
    }
    onChangeTasks(nextTasks, `Đồng bộ ${addedCount} công tác từ 03. Cost Estimation`, false);
    if (summaryId) {
      setCollapsedIds((prev) => {
        const next = new Set(prev);
        next.delete(summaryId);
        return next;
      });
    }
    setSyncNotice(
      lang === 'vi'
        ? `Đã đồng bộ thêm ${addedCount} công tác từ 03. Cost Estimation (không ghi đè Baseline hay công tác cũ).`
        : `Synced ${addedCount} new tasks from 03. Cost Estimation.`
    );
    window.setTimeout(() => setSyncNotice(null), 4000);
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find((tk) => tk.id === taskId);
    if (!target) return;
    // Collect subtree if deleting a summary group
    const toRemove = new Set<string>([taskId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const tk of tasks) {
        if (tk.parentId && toRemove.has(tk.parentId) && !toRemove.has(tk.id)) {
          toRemove.add(tk.id);
          changed = true;
        }
      }
    }
    const next = renumberWbsHierarchy(
      tasks
        .filter((tk) => !toRemove.has(tk.id))
        .map((tk) => ({
          ...tk,
          predecessors: tk.predecessors.filter((p) => !toRemove.has(p.predecessorId)),
        }))
    );
    if (selectedTaskId && toRemove.has(selectedTaskId)) onSelectTask(null);
    setCheckedIds((prev) => {
      const n = new Set(prev);
      toRemove.forEach((id) => n.delete(id));
      return n;
    });
    setConfirmDeleteId(null);
    onChangeTasks(next, `Xóa công việc: ${target.wbsCode} ${target.name}`, false);
  };

  const handleGroupChecked = () => {
    const ids = checkedIds.size > 0 ? Array.from(checkedIds) : selectedTaskId ? [selectedTaskId] : [];
    if (ids.length === 0) return;
    const { tasks: next } = groupTasksIntoSummary(tasks, ids, groupNameDraft || (lang === 'vi' ? 'Nhóm công tác mới' : 'New Group'));
    onChangeTasks(next, `Nhóm ${ids.length} công việc`, false);
    setCheckedIds(new Set());
    setShowGroupInput(false);
    setGroupNameDraft('');
  };

  const handleUngroupSelected = () => {
    const targetId = selectedTaskId ?? Array.from(checkedIds)[0];
    if (!targetId) return;
    const next = ungroupTaskOrSummary(tasks, targetId);
    onChangeTasks(next, 'Bỏ nhóm công việc (Ungroup)', false);
    setCheckedIds(new Set());
  };

  const handleIndentSelected = () => {
    const ids = checkedIds.size > 0 ? Array.from(checkedIds) : selectedTaskId ? [selectedTaskId] : [];
    if (ids.length === 0) return;
    const { tasks: next, parentId } = indentTasksUnderPrevious(tasks, ids);
    if (!parentId) {
      setSyncNotice(lang === 'vi' ? 'Không có dòng ngay phía trên cùng cấp để thụt lề vào.' : 'No preceding row to indent under.');
      window.setTimeout(() => setSyncNotice(null), 2500);
      return;
    }
    setCollapsedIds((prev) => {
      const n = new Set(prev);
      n.delete(parentId);
      return n;
    });
    onChangeTasks(next, `Thụt lề (Indent) ${ids.length} công việc`, false);
  };

  const handleOutdentSelected = () => {
    const ids = checkedIds.size > 0 ? Array.from(checkedIds) : selectedTaskId ? [selectedTaskId] : [];
    if (ids.length === 0) return;
    const next = outdentTasks(tasks, ids);
    onChangeTasks(next, `Nâng cấp (Outdent) ${ids.length} công việc`, false);
  };

  // Synced dual-scroller helper (prevents feedback loop!)
  const handleSyncVerticalScroll = (source: 'left' | 'right', e: React.UIEvent<HTMLDivElement>) => {
    if (activeScrollerRef.current && activeScrollerRef.current !== source) return;
    activeScrollerRef.current = source;
    const el = e.currentTarget;
    if (source === 'left') {
      if (leftHeadRef.current) leftHeadRef.current.scrollLeft = el.scrollLeft;
      if (rightBodyRef.current && Math.abs(rightBodyRef.current.scrollTop - el.scrollTop) > 1) {
        rightBodyRef.current.scrollTop = el.scrollTop;
      }
    } else {
      if (rightHeadRef.current) rightHeadRef.current.scrollLeft = el.scrollLeft;
      if (leftBodyRef.current && Math.abs(leftBodyRef.current.scrollTop - el.scrollTop) > 1) {
        leftBodyRef.current.scrollTop = el.scrollTop;
      }
    }
    if (scrollResetTimerRef.current) window.clearTimeout(scrollResetTimerRef.current);
    scrollResetTimerRef.current = window.setTimeout(() => {
      activeScrollerRef.current = null;
    }, 45);
  };

  // Draggable split-pane divider between WBS & Gantt
  const handleSplitPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    const container = splitContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: PointerEvent) => {
      const pct = ((ev.clientX - rect.left) / Math.max(200, rect.width)) * 100;
      setLeftPanePct(Math.max(25, Math.min(78, pct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleBarPointerDown = (
    e: React.PointerEvent,
    comp: ComputedScheduleTaskCpm,
    mode: 'move' | 'resize'
  ) => {
    onSelectTask(comp.task.id);
    if (comp.isSummary) return;
    e.stopPropagation();
    e.preventDefault();
    dragRef.current =
      mode === 'move'
        ? {
            kind: 'move',
            taskId: comp.task.id,
            startX: e.clientX,
            origEsDate: comp.esDate,
            origDur: comp.durationDays,
          }
        : {
            kind: 'resize',
            taskId: comp.task.id,
            startX: e.clientX,
            origDur: comp.durationDays,
          };

    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      setDragPreview({
        taskId: dragRef.current.taskId,
        dxPx: ev.clientX - dragRef.current.startX,
        mode: dragRef.current.kind,
      });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      const drag = dragRef.current;
      dragRef.current = null;
      setDragPreview(null);
      if (!drag) return;
      const dxPx = ev.clientX - drag.startX;
      if (Math.abs(dxPx) < 4) return;
      const calDelta = Math.round(dxPx / Math.max(0.05, pxPerCalDay));
      const workDelta = Math.round(calDelta * (config.workingDaysPerWeek / 7));

      if (drag.kind === 'move') {
        if (workDelta === 0) return;
        const shiftedIso = normalizeToWorkingDay(
          addWorkingDays(drag.origEsDate, workDelta, config),
          config
        );
        const targetComp = cpm.taskMap.get(drag.taskId);
        if (targetComp) {
          handleEditTaskStartDate(targetComp, shiftedIso, 'drag');
        } else {
          updateTask(
            drag.taskId,
            {
              constraintType: 'SNET',
              constraintDate: shiftedIso,
              constraintStartDate: shiftedIso,
              dateSource: 'manual_override',
            },
            `Kéo dời bắt đầu → ${formatDateDdMmYyyy(shiftedIso)}`,
            true
          );
        }
      } else {
        const nextDur = Math.max(1, drag.origDur + workDelta);
        if (nextDur === drag.origDur) return;
        updateTask(drag.taskId, { durationDays: nextDur }, `Đổi thời lượng → ${nextDur}ng`, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // HTML5 Drag & Drop row handlers (reorder & move into Summary group)
  const handleRowDragOver = (e: React.DragEvent, targetTask: ScheduleTask) => {
    if (!draggingRowId || draggingRowId === targetTask.id) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
    const pos: 'before' | 'after' | 'inside' =
      targetTask.taskType === 'summary' && relY > 0.25 && relY < 0.75
        ? 'inside'
        : relY < 0.5
        ? 'before'
        : 'after';
    setDropTarget({ id: targetTask.id, pos });
  };

  const handleRowDrop = (e: React.DragEvent, targetTask: ScheduleTask) => {
    e.preventDefault();
    if (!draggingRowId || !dropTarget || draggingRowId === targetTask.id) {
      setDraggingRowId(null);
      setDropTarget(null);
      return;
    }
    const next = reorderScheduleTask(tasks, draggingRowId, targetTask.id, dropTarget.pos);
    onChangeTasks(next, 'Kéo thả sắp xếp lại WBS', false);
    if (dropTarget.pos === 'inside') {
      setCollapsedIds((prev) => {
        const n = new Set(prev);
        n.delete(targetTask.id);
        return n;
      });
    }
    setDraggingRowId(null);
    setDropTarget(null);
  };

  const dataDateX = dateToX(config.dataDate);
  const leafOptions = tasks.filter((tk) => tk.taskType !== 'summary');
  const summaryOptions = tasks.filter((tk) => tk.taskType === 'summary');
  const editingTask = editingLinkTaskId ? tasks.find((tk) => tk.id === editingLinkTaskId) : null;
  const selectedComp = selectedTaskId ? cpm.taskMap.get(selectedTaskId) ?? null : null;

  const clickedLinkData = useMemo(() => {
    if (!clickedLink) return null;
    const succ = tasks.find((tk) => tk.id === clickedLink.successorId);
    const link = succ?.predecessors[clickedLink.predIndex];
    const pred = link ? tasks.find((tk) => tk.id === link.predecessorId) : null;
    if (!succ || !link || !pred) return null;
    return { succ, link, pred, idx: clickedLink.predIndex };
  }, [clickedLink, tasks]);

  const showCpmDatesActive = colMode === 'cpm' && colVis.cpmDates;
  const showActualStartCol = colVis.actualStartCol;
  const showCurveInline = colVis.curveCol;
  const showStatusInline = colVis.statusCol || colMode === 'control';
  const leftTableMinWidth =
    24 +
    20 +
    (colVis.wbsCode ? 38 : 0) +
    150 +
    58 +
    44 +
    82 +
    (showActualStartCol ? 104 : 0) +
    (showCpmDatesActive ? 110 + 106 + 74 * 2 + 34 * 2 : 0) +
    (colMode === 'basic' ? 110 + 106 + 42 : 0) +
    (showCurveInline ? 74 : 0) +
    (colMode === 'control' ? 42 + 72 + 66 + 50 + 60 : 0) +
    (showStatusInline ? 96 : 0) +
    26;

  const axisUnitShortLabel =
    axisGran === 'day'
      ? lang === 'vi'
        ? 'ngày LV'
        : 'days'
      : axisGran === 'week'
      ? lang === 'vi'
        ? 'tuần'
        : 'weeks'
      : axisGran === 'month'
      ? lang === 'vi'
        ? 'tháng'
        : 'months'
      : axisGran === 'quarter'
      ? lang === 'vi'
        ? 'quý'
        : 'quarters'
      : lang === 'vi'
      ? 'năm'
      : 'years';

  const axisUnitHint =
    axisGran === 'day'
      ? lang === 'vi'
        ? 'Đơn vị: Ngày LV'
        : 'Unit: Work days'
      : axisGran === 'week'
      ? `${config.workingDaysPerWeek}d/w`
      : axisGran === 'month'
      ? `≈${Math.round(config.workingDaysPerWeek * 4.33)}d/m`
      : axisGran === 'quarter'
      ? `≈${config.workingDaysPerWeek * 13}d/q`
      : `≈${config.workingDaysPerWeek * 52}d/y`;

  // Shared header builder to guarantee exact pixel column alignment between locked header & scrollable body
  const renderLeftColGroup = () => (
    <colgroup>
      <col style={{ width: 24 }} />
      <col style={{ width: 20 }} />
      {colVis.wbsCode && <col style={{ width: 38 }} />}
      <col style={{ width: 150 }} />
      <col style={{ width: 58 }} />
      <col style={{ width: 44 }} />
      <col style={{ width: 82 }} />
      {showActualStartCol && <col style={{ width: 104 }} />}
      {showCpmDatesActive && (
        <>
          <col style={{ width: 110 }} />
          <col style={{ width: 106 }} />
          <col style={{ width: 74 }} />
          <col style={{ width: 74 }} />
          <col style={{ width: 34 }} />
          <col style={{ width: 34 }} />
        </>
      )}
      {colMode === 'basic' && (
        <>
          <col style={{ width: 110 }} />
          <col style={{ width: 106 }} />
          <col style={{ width: 42 }} />
        </>
      )}
      {showCurveInline && <col style={{ width: 74 }} />}
      {colMode === 'control' && (
        <>
          <col style={{ width: 42 }} />
          <col style={{ width: 72 }} />
          <col style={{ width: 66 }} />
        </>
      )}
      {showStatusInline && <col style={{ width: 96 }} />}
      {colMode === 'control' && (
        <>
          <col style={{ width: 50 }} />
          <col style={{ width: 60 }} />
        </>
      )}
      <col style={{ width: 26 }} />
    </colgroup>
  );

  // Live schedule consistency validation for the task being edited in Inspector
  const draftValidation = taskDraft
    ? validateTaskScheduleConsistency(taskDraft, selectedComp ?? undefined, tasks, cpm.taskMap)
    : { errors: [], warnings: [] };
  const selectedCurveWarning = taskDraft ? taskCurveWarnings?.get(taskDraft.id) : undefined;

  return (
    <div className="space-y-2.5">
      {/* Row 1 Toolbar: CRUD, Sync from 03.Cost, Group/Ungroup, Multi-Baseline, Guide */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleAddTask('task')}
            className="px-2.5 py-1 rounded bg-slate-900 text-white hover:bg-teal-700 font-semibold inline-flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" /> {t.addTask}
          </button>
          <button
            type="button"
            onClick={() => handleAddTask('milestone')}
            className="px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 font-semibold inline-flex items-center gap-1"
          >
            <Diamond className="w-3 h-3" /> {t.addMilestone}
          </button>
          <button
            type="button"
            onClick={handleSyncFromCost}
            className="px-2 py-1 rounded border border-teal-600 bg-teal-50 text-teal-900 hover:bg-teal-100 font-semibold inline-flex items-center gap-1 text-[11px]"
            title="Tự tạo công tác cho các khoản mục trong 03. Cost Estimation chưa có trên bảng tiến độ"
          >
            <RefreshCw className="w-3 h-3" /> {lang === 'vi' ? 'Đồng bộ 03.Cost' : 'Sync 03.Cost'}
          </button>

          {/* Group / Ungroup + MS Project Indent / Outdent */}
          <div className="flex items-center gap-1 pl-1.5 ml-0.5 border-l border-slate-300">
            <button
              type="button"
              disabled={checkedIds.size === 0 && !selectedTaskId}
              onClick={handleIndentSelected}
              className="px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-medium inline-flex items-center gap-0.5 text-[11px]"
              title={lang === 'vi' ? 'Thụt lề (Indent): đưa dòng đang chọn làm con của dòng ngay phía trên' : 'Indent under previous row'}
            >
              <Indent className="w-3.5 h-3.5 text-teal-700" />
            </button>
            <button
              type="button"
              disabled={checkedIds.size === 0 && !selectedTaskId}
              onClick={handleOutdentSelected}
              className="px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-medium inline-flex items-center gap-0.5 text-[11px]"
              title={lang === 'vi' ? 'Nâng cấp (Outdent): đưa dòng đang chọn lên 1 cấp' : 'Outdent one level'}
            >
              <Outdent className="w-3.5 h-3.5 text-teal-700" />
            </button>
            <button
              type="button"
              disabled={checkedIds.size === 0 && !selectedTaskId}
              onClick={() => setShowGroupInput((v) => !v)}
              className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-medium inline-flex items-center gap-1 text-[11px]"
              title="Nhóm các công tác đang chọn vào 1 nhóm WBS mới"
            >
              <FolderPlus className="w-3 h-3 text-indigo-700" />
              {lang === 'vi' ? `Nhóm${checkedIds.size > 0 ? ` (${checkedIds.size})` : ''}` : `Group${checkedIds.size > 0 ? ` (${checkedIds.size})` : ''}`}
            </button>
            <button
              type="button"
              disabled={!selectedTaskId && checkedIds.size === 0}
              onClick={handleUngroupSelected}
              className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-medium inline-flex items-center gap-1 text-[11px]"
              title="Bỏ nhóm (nếu chọn Summary sẽ giải thể nhóm; nếu chọn Task con sẽ đưa ra ngoài 1 cấp)"
            >
              <FolderMinus className="w-3 h-3 text-slate-700" />
              {lang === 'vi' ? 'Bỏ nhóm' : 'Ungroup'}
            </button>
          </div>

          {/* Multi-version Immutable Baseline Control */}
          <div className="flex items-center gap-1 pl-1.5 ml-0.5 border-l border-slate-300">
            <Lock className="w-3 h-3 text-teal-700" />
            <select
              value={cpm.activeBaseline?.id ?? ''}
              onChange={(e) => onSelectBaseline(e.target.value)}
              className="px-1.5 py-0.5 rounded border border-slate-300 bg-white font-mono text-[10.5px]"
            >
              {baselineVersions.length === 0 && <option value="">{lang === 'vi' ? 'Gốc' : 'Init'}</option>}
              {baselineVersions.map((bl) => (
                <option key={bl.id} value={bl.id}>
                  {bl.code} ({fmtShortDate(bl.projectFinishDate)})
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newBaselineNote}
              onChange={(e) => setNewBaselineNote(e.target.value)}
              placeholder={lang === 'vi' ? 'Tên BL...' : 'BL name...'}
              className="w-20 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[10.5px]"
            />
            <button
              type="button"
              onClick={() => {
                onLockNewBaseline(newBaselineNote || undefined);
                setNewBaselineNote('');
              }}
              className="px-2 py-1 rounded border border-teal-600 bg-teal-50 text-teal-800 hover:bg-teal-100 font-semibold inline-flex items-center gap-1 text-[10.5px]"
            >
              <Flag className="w-3 h-3" /> {t.lockBaseline}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Column mode switch */}
          <div className="flex items-center gap-0.5 bg-slate-200/80 p-0.5 rounded-md text-[10.5px]">
            {(
              [
                { id: 'basic', label: t.colBasic },
                { id: 'cpm', label: 'CPM' },
                { id: 'control', label: lang === 'vi' ? 'Quản trị' : 'Control' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setColMode(m.id)}
                className={`px-2 py-0.5 rounded font-medium ${
                  colMode === m.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          {/* Column visibility toggle popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowColMenu((v) => !v)}
              className={`px-2 py-1 rounded border text-[10.5px] font-semibold inline-flex items-center gap-1 ${
                showColMenu ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
              title={lang === 'vi' ? 'Ẩn/hiện các cột trên bảng WBS' : 'Show/hide WBS columns'}
            >
              <Columns3 className="w-3.5 h-3.5" /> {lang === 'vi' ? 'Cột' : 'Cols'}
            </button>
            {showColMenu && (
              <div className="absolute right-0 mt-1 z-40 w-48 p-2 rounded-lg bg-white border border-slate-300 shadow-lg text-[11px] space-y-1">
                <div className="font-bold text-slate-800 pb-1 border-b border-slate-200 flex items-center justify-between">
                  <span>{lang === 'vi' ? 'Ẩn / hiện cột WBS' : 'WBS Columns'}</span>
                  <button type="button" onClick={() => setShowColMenu(false)} className="text-slate-400 hover:text-slate-800">
                    <X className="w-3 h-3" />
                  </button>
                </div>
                {(
                  [
                    { key: 'wbsCode', label: lang === 'vi' ? 'Mã WBS' : 'WBS Code' },
                    { key: 'actualStartCol', label: lang === 'vi' ? 'Cột TT BĐ (Thực tế)' : 'Actual Start (TT BĐ)' },
                    { key: 'costBadge', label: lang === 'vi' ? 'Nhãn $ CostItem' : '$ Cost Badge' },
                    { key: 'blockBadge', label: lang === 'vi' ? 'Nhãn Block 3D' : '3D Block Badge' },
                    { key: 'curveCol', label: lang === 'vi' ? 'Cột Curve (mặc định)' : 'Curve Column' },
                    { key: 'statusCol', label: lang === 'vi' ? 'Cột Trạng thái' : 'Status Column' },
                    { key: 'cpmDates', label: lang === 'vi' ? 'ES / EF / LS / LF / TF / FF' : 'CPM Dates & Float' },
                  ] as const
                ).map((item) => (
                  <label key={item.key} className="flex items-center gap-1.5 cursor-pointer py-0.5 hover:bg-slate-50 rounded px-1">
                    <input
                      type="checkbox"
                      checked={colVis[item.key]}
                      onChange={(e) => setColVis((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setExpandedHeight((v) => !v)}
            className="p-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
            title={expandedHeight ? 'Thu gọn vùng bảng' : 'Mở rộng vùng bảng (78vh)'}
          >
            {expandedHeight ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className={`px-2 py-1 rounded border text-[10.5px] font-semibold inline-flex items-center gap-1 ${
              showGuide ? 'bg-sky-600 text-white border-sky-700' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" /> {lang === 'vi' ? 'Chú thích' : 'Guide'}
          </button>
        </div>
      </div>

      {/* Inline Group Name Prompt */}
      {showGroupInput && (
        <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-300 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-indigo-950">
            {lang === 'vi' ? 'Tên nhóm WBS mới:' : 'New WBS Group Name:'}
          </span>
          <input
            type="text"
            autoFocus
            value={groupNameDraft}
            onChange={(e) => setGroupNameDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleGroupChecked();
              if (e.key === 'Escape') setShowGroupInput(false);
            }}
            placeholder={lang === 'vi' ? 'VD: Hạng mục hạ tầng' : 'e.g. Infrastructure Package'}
            className="px-2 py-1 rounded border border-indigo-300 bg-white w-60 text-xs"
          />
          <button
            type="button"
            onClick={handleGroupChecked}
            className="px-2.5 py-1 rounded bg-indigo-700 text-white hover:bg-indigo-800 font-semibold"
          >
            {lang === 'vi' ? 'Tạo nhóm' : 'Create Group'}
          </button>
          <button
            type="button"
            onClick={() => setShowGroupInput(false)}
            className="px-2 py-1 rounded bg-white border border-slate-300 text-slate-700"
          >
            {t.cancel}
          </button>
        </div>
      )}

      {/* Sync / Apply Notice Toast */}
      {syncNotice && (
        <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Check className="w-3.5 h-3.5 text-emerald-600" /> {syncNotice}
          </span>
          <button type="button" onClick={() => setSyncNotice(null)} className="text-emerald-700 hover:text-emerald-950">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Legend / Guide */}
      {showGuide && (
        <div className="p-3 rounded-lg bg-sky-50/70 border border-sky-200 text-[11px] text-slate-800 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <div className="font-bold text-sky-950 mb-1">1. {lang === 'vi' ? 'Các vùng hiển thị' : 'Workspace Zones'}</div>
            <ul className="space-y-0.5 text-slate-700 list-disc list-inside">
              <li><strong>{lang === 'vi' ? 'Bảng WBS (trái)' : 'WBS Grid (left)'}</strong>: tiêu đề khóa cứng, cuộn dọc đồng bộ với Gantt.</li>
              <li><strong>{lang === 'vi' ? 'Timeline Gantt (phải)' : 'Gantt Canvas (right)'}</strong>: thanh xám mỏng = Baseline, đen trong thanh = Actual, vàng nét đứt = trượt Forecast, nét đứt xám = Float.</li>
              <li><strong>{lang === 'vi' ? 'Khung chi tiết công tác (dưới)' : 'Task Inspector (below)'}</strong>: sửa đầy đủ thông tin, đổi màu Bar, chọn 6 hình Milestone &amp; gắn CostItem.</li>
            </ul>
          </div>
          <div>
            <div className="font-bold text-sky-950 mb-1">2. {lang === 'vi' ? 'Thao tác nhanh' : 'Quick Actions'}</div>
            <ul className="space-y-0.5 text-slate-700 list-disc list-inside">
              <li><strong>{lang === 'vi' ? 'Nhập Ngày LV' : 'Type Duration'}</strong>: gõ trực tiếp số bằng bàn phím, nhấn <code>Enter</code> hoặc click ra ngoài để lưu.</li>
              <li><strong>{lang === 'vi' ? 'Kéo thả sắp xếp' : 'Reorder Rows'}</strong>: kéo biểu tượng <code>⋮⋮</code> lên/xuống (thả vào giữa dòng Nhóm để đưa vào trong).</li>
              <li><strong>{lang === 'vi' ? 'Kéo thanh Gantt' : 'Drag Bars'}</strong>: kéo thân bar để dời Start, kéo mép phải để đổi thời lượng.</li>
            </ul>
          </div>
          <div>
            <div className="font-bold text-sky-950 mb-1">3. {lang === 'vi' ? 'Liên kết & Nhóm' : 'Links & Grouping'}</div>
            <ul className="space-y-0.5 text-slate-700 list-disc list-inside">
              <li><strong>Predecessor</strong>: nhập <code>1.1FS+5, 2.3SS-2</code> hoặc nhấp thẳng vào mũi tên trên Gantt để sửa/xóa.</li>
              <li><strong>{lang === 'vi' ? 'Nhóm / Bỏ nhóm' : 'Group / Ungroup'}</strong>: tick ô vuông đầu dòng rồi bấm <strong>Nhóm</strong>.</li>
              <li><strong>{lang === 'vi' ? 'Đồng bộ 03.Cost' : 'Sync 03.Cost'}</strong>: tự bổ sung công tác cho khoản mục chưa gắn tiến độ, không xóa dữ liệu cũ.</li>
            </ul>
          </div>
        </div>
      )}

      {/* Row 2 Toolbar: Bar Labels (Start left / Finish right / Name Position) & Layers */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-[11px] text-slate-700">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showBarName} onChange={(e) => setShowBarName(e.target.checked)} />
            {t.toggleName}
          </label>
          {showBarName && (
            <select
              value={barNamePos}
              onChange={(e) => setBarNamePos(e.target.value as BarNamePosition)}
              className="px-1.5 py-0.5 rounded border border-slate-300 bg-slate-50 text-[10.5px] font-medium"
              title={lang === 'vi' ? 'Vị trí tên công tác trên thanh bar' : 'Name label position'}
            >
              {NAME_POS_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {lang === 'vi' ? `Tên: ${opt.labelVi}` : `Name: ${opt.labelEn}`}
                </option>
              ))}
            </select>
          )}
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showBarStart} onChange={(e) => setShowBarStart(e.target.checked)} />
            {t.toggleStart}
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showBarFinish} onChange={(e) => setShowBarFinish(e.target.checked)} />
            {t.toggleFinish}
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showBarPct} onChange={(e) => setShowBarPct(e.target.checked)} />
            {t.togglePct}
          </label>
          <span className="text-slate-300">|</span>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showBaselineLayer} onChange={(e) => setShowBaselineLayer(e.target.checked)} />
            <span className="w-2.5 h-1.5 bg-slate-400 inline-block rounded-xs" /> BL
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showActualLayer} onChange={(e) => setShowActualLayer(e.target.checked)} />
            <span className="w-2.5 h-1.5 bg-slate-900 inline-block rounded-xs" /> Act
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showForecastLayer} onChange={(e) => setShowForecastLayer(e.target.checked)} />
            <span className="w-2.5 h-1.5 border border-dashed border-amber-600 bg-amber-100 inline-block" /> Fcst
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showFloatBars} onChange={(e) => setShowFloatBars(e.target.checked)} />
            Float
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showArrows} onChange={(e) => setShowArrows(e.target.checked)} />
            {t.toggleArrows}
          </label>
          <label className="inline-flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={showDataDate} onChange={(e) => setShowDataDate(e.target.checked)} />
            Data
          </label>
        </div>

        <div className="flex items-center gap-2 text-[10.5px]">
          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-slate-600">
            {axisUnitHint}
          </span>
          <label
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border cursor-pointer transition-colors ${
              showCriticalPath
                ? 'bg-rose-50 border-rose-500 text-rose-800 font-bold'
                : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
            title={
              lang === 'vi'
                ? 'Bật để làm nổi bật đường găng (màu đỏ) và chuyển các công tác khác về màu xám trung tính'
                : 'Toggle critical path highlight (non-critical bars turn neutral slate)'
            }
          >
            <input
              type="checkbox"
              checked={showCriticalPath}
              onChange={(e) => setShowCriticalPath(e.target.checked)}
            />
            <span className={`w-2 h-2 rounded-xs inline-block ${showCriticalPath ? 'bg-rose-600' : 'bg-slate-400'}`} />
            {lang === 'vi' ? `Hiện đường găng (${cpm.criticalTaskIds.length})` : `${t.critical} (${cpm.criticalTaskIds.length})`}
          </label>
        </div>
      </div>

      {/* Cycle warning banner */}
      {cpm.cycleTaskIds.length > 0 && (
        <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-300 text-xs text-rose-900 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>
            <strong>{t.cycleDetected}:</strong> {cpm.cycleTaskIds.length} task(s).
          </span>
        </div>
      )}

      {/* ═══ COMPACT TASK INSPECTOR & EDITOR ═══ */}
      {selectedComp && taskDraft && inspectorOpen && (
        <div ref={inspectorRef} className="p-2.5 rounded-lg bg-slate-50 border border-teal-600 text-[11px] space-y-2 shadow-xs">
          {/* Compact header bar */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200">
            <div className="flex flex-wrap items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5 text-teal-700" />
              <span className="font-bold text-slate-900 text-xs">
                {lang === 'vi' ? 'Chỉnh sửa công tác' : 'Task Inspector'}{' '}
                <span className="font-mono text-teal-800">[{selectedComp.task.wbsCode}]</span>
              </span>
              <span className={`px-1.5 py-0.25 rounded border text-[9.5px] ${STATUS_STYLE[selectedComp.status]}`}>
                {t.statuses[selectedComp.status]}
              </span>
              {taskDraftDirty && (
                <span className="px-1.5 py-0.25 rounded bg-amber-100 border border-amber-400 text-amber-900 text-[9.5px] font-bold">
                  {lang === 'vi' ? 'Chưa lưu' : 'Unsaved'}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowInspectorStyle((v) => !v)}
                className={`px-2 py-0.5 rounded border text-[10px] font-medium ${
                  showInspectorStyle ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                }`}
              >
                {lang === 'vi' ? 'Màu / Hình / Ghi chú' : 'Color / Style'}
              </button>
              {taskDraft.taskType !== 'summary' && (
                <button
                  type="button"
                  onClick={() => setShowInspectorLinks((v) => !v)}
                  className={`px-2 py-0.5 rounded border text-[10px] font-medium ${
                    showInspectorLinks ? 'bg-teal-800 text-white border-teal-800' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {lang === 'vi'
                    ? `Liên kết: ${taskDraft.linkedCostItemIds.length} Cost · ${(taskDraft.linkedBlockIds ?? []).length} Block`
                    : `Links: ${taskDraft.linkedCostItemIds.length}C · ${(taskDraft.linkedBlockIds ?? []).length}B`}
                </button>
              )}
              <button
                type="button"
                disabled={!taskDraftDirty}
                onClick={handleApplyTaskDraft}
                className="px-2.5 py-0.5 rounded bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 font-semibold inline-flex items-center gap-1 text-[10.5px]"
              >
                <Check className="w-3 h-3" />
                {lang === 'vi' ? 'Áp dụng' : 'Apply'}
              </button>
              <button
                type="button"
                onClick={() => {
                  const found = tasks.find((tk) => tk.id === selectedTaskId);
                  if (found) {
                    setTaskDraft({ ...found });
                    setAxisDurDraft(String(durationToAxisUnit(found.durationDays, axisGran, config.workingDaysPerWeek)));
                  }
                  setActualDateError(null);
                  setTaskDraftDirty(false);
                }}
                disabled={!taskDraftDirty}
                className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40 text-[10.5px]"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                className="p-0.5 rounded bg-white border border-slate-300 text-slate-600 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Inline 1-click full-group color strip — changing color on ANY bar, milestone, or summary recolors the ENTIRE group & WBS background! */}
          {(() => {
            const activeGroupColor = resolveEffectiveGroupColor(taskDraft, taskById, rootGroupDefaults);
            return (
              <div className="flex flex-wrap items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-200">
                <span className="text-[10px] font-semibold text-slate-700 mr-0.5">
                  {lang === 'vi'
                    ? 'Màu cả nhóm (đổi 1 dòng = đổi toàn bộ Bar, Milestone & nền WBS đậm→nhạt theo cấp):'
                    : 'Group color (recolors all bars, milestones & WBS tints):'}
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickGroupColor(taskDraft.id, undefined)}
                  className={`px-1.5 py-0.25 rounded border text-[9.5px] ${
                    !taskDraft.barColor ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300'
                  }`}
                  title={lang === 'vi' ? 'Dùng màu mặc định phân biệt nhóm (không dùng đỏ)' : 'Reset to default non-red group color'}
                >
                  Auto
                </button>
                {BAR_COLOR_PALETTE.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={`${c.label} — đổi màu cả nhóm`}
                    onClick={() => handleQuickGroupColor(taskDraft.id, c.hex)}
                    style={{ backgroundColor: c.hex }}
                    className={`w-4 h-4 rounded border-2 transition-transform ${
                      activeGroupColor?.toLowerCase() === c.hex.toLowerCase()
                        ? 'border-slate-900 scale-110 ring-1 ring-offset-1 ring-slate-700'
                        : 'border-white'
                    }`}
                  />
                ))}
                <label
                  className="inline-flex items-center gap-1 ml-1 text-[9.5px] text-slate-600 cursor-pointer"
                  title={lang === 'vi' ? 'Chọn màu tùy chỉnh cho cả nhóm (nên tránh màu đỏ để không lẫn Đường găng)' : 'Pick custom group color (avoid red)'}
                >
                  <input
                    type="color"
                    value={activeGroupColor || '#0284c7'}
                    onChange={(e) => handleQuickGroupColor(taskDraft.id, e.target.value)}
                    className="w-5 h-4 p-0 border border-slate-300 rounded cursor-pointer bg-transparent"
                  />
                  <span>{lang === 'vi' ? 'Tùy chọn' : 'Custom'}</span>
                </label>
              </div>
            );
          })()}

          {/* Validation Errors & Warnings (compact) */}
          {(actualDateError || draftValidation.errors.length > 0) && (
            <div className="px-2 py-1 rounded bg-rose-50 border border-rose-400 text-rose-900 text-[10.5px] flex flex-wrap items-center gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{[actualDateError, ...draftValidation.errors].filter(Boolean).join(' • ')}</span>
            </div>
          )}
          {draftValidation.warnings.length > 0 && (
            <div className="px-2 py-1 rounded bg-amber-50 border border-amber-300 text-amber-950 text-[10px]">
              ⚠ {draftValidation.warnings.join(' • ')}
            </div>
          )}
          {selectedComp.constraintConflict && (
            <div className="px-2 py-1 rounded bg-amber-50 border border-amber-400 text-amber-950 text-[10px] flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                {selectedComp.constraintConflict.message}
              </span>
              <button
                type="button"
                onClick={() => handleResetTaskAutoDate(selectedComp.task.id)}
                className="px-1.5 py-0.5 rounded bg-white border border-amber-500 text-amber-900 hover:bg-amber-100 font-semibold inline-flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                {lang === 'vi' ? 'Đặt lại ASAP' : 'Reset ASAP'}
              </button>
            </div>
          )}
          {selectedComp.delayReasons.length > 0 && (
            <div className="px-2 py-1 rounded bg-rose-50 border border-rose-200 text-rose-900 text-[10px]">
              <strong>{t.delayRootCause}:</strong> {selectedComp.delayReasons.join(' • ')}
            </div>
          )}

          {/* Step 1: Planned CPM Dates, Constraint Mode & Manual vs Auto Provenance */}
          {!selectedComp.isSummary && (
            <div className="px-2 py-1.5 rounded bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-1.5 items-end">
              <label className="block">
                <span className="text-[9.5px] font-semibold text-slate-600 flex items-center justify-between gap-1">
                  <span>{lang === 'vi' ? 'Start (dd/mm/yyyy)' : 'Start'}</span>
                  <span
                    className={`px-1 rounded text-[8.5px] font-bold ${
                      selectedComp.constraintConflict && selectedComp.constraintConflict.kind !== 'snet_earlier_than_pred'
                        ? 'bg-rose-100 text-rose-800'
                        : selectedComp.dateSource === 'manual_override'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {selectedComp.dateSource === 'manual_override'
                      ? selectedComp.effectiveConstraintType
                      : 'AUTO'}
                  </span>
                </span>
                <DateDdMmYyyyInput
                  compact
                  value={selectedComp.esDate}
                  variant={
                    selectedComp.constraintConflict && selectedComp.constraintConflict.kind !== 'snet_earlier_than_pred'
                      ? 'conflict'
                      : selectedComp.dateSource === 'manual_override'
                      ? 'manual'
                      : 'auto'
                  }
                  onChange={(iso) => handleEditTaskStartDate(selectedComp, iso, 'inspector')}
                  className="w-full mt-0.5 bg-white"
                  title="Chỉnh trực tiếp ngày bắt đầu kế hoạch (dd/mm/yyyy)"
                />
              </label>

              <label className="block">
                <span className="text-[9.5px] font-semibold text-slate-600">
                  {lang === 'vi' ? 'Finish (dd/mm/yyyy)' : 'Finish'}
                </span>
                <DateDdMmYyyyInput
                  compact
                  value={selectedComp.efDate}
                  variant={
                    selectedComp.constraintConflict &&
                    (selectedComp.constraintConflict.kind === 'pred_pushes_after_fnlt' ||
                      selectedComp.constraintConflict.kind === 'pred_pushes_after_mfo')
                      ? 'conflict'
                      : selectedComp.effectiveConstraintType === 'FNLT' || selectedComp.effectiveConstraintType === 'MFO'
                      ? 'manual'
                      : 'auto'
                  }
                  onChange={(iso) => handleEditTaskFinishDate(selectedComp, iso)}
                  className="w-full mt-0.5 bg-white"
                  title="Chỉnh trực tiếp ngày kết thúc kế hoạch (dd/mm/yyyy)"
                />
              </label>

              <label className="block">
                <span className="text-[9.5px] font-semibold text-slate-600">
                  {lang === 'vi' ? 'Loại ràng buộc' : 'Constraint'}
                </span>
                <select
                  value={selectedComp.effectiveConstraintType}
                  onChange={(e) => handleChangeConstraint(selectedComp, e.target.value as ScheduleConstraintType)}
                  className="w-full mt-0.5 px-1 py-0.5 rounded border border-slate-300 bg-white text-[10px] font-mono"
                >
                  {(Object.keys(CONSTRAINT_LABELS) as ScheduleConstraintType[]).map((ct) => (
                    <option key={ct} value={ct}>
                      {lang === 'vi' ? CONSTRAINT_LABELS[ct].labelVi : CONSTRAINT_LABELS[ct].labelEn}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-[9.5px] font-semibold text-slate-600">
                  {lang === 'vi' ? 'Ngày ràng buộc' : 'Constraint Date'}
                </span>
                <DateDdMmYyyyInput
                  compact
                  disabled={selectedComp.effectiveConstraintType === 'ASAP'}
                  value={selectedComp.effectiveConstraintDate}
                  variant={selectedComp.dateSource === 'manual_override' ? 'manual' : 'default'}
                  onChange={(iso) => {
                    if (iso) handleChangeConstraint(selectedComp, selectedComp.effectiveConstraintType, iso);
                  }}
                  className="w-full mt-0.5"
                />
              </label>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={selectedComp.effectiveConstraintType === 'ASAP' && selectedComp.dateSource === 'auto_cpm'}
                  onClick={() => handleResetTaskAutoDate(selectedComp.task.id)}
                  className="w-full px-1.5 py-1 rounded border border-slate-300 bg-white hover:bg-teal-50 hover:border-teal-500 text-slate-700 disabled:opacity-40 text-[10px] font-semibold inline-flex items-center justify-center gap-1"
                  title={lang === 'vi' ? 'Xóa ràng buộc thủ công, quay lại tự tính CPM (ASAP)' : 'Reset to ASAP'}
                >
                  <RotateCcw className="w-3 h-3" />
                  {lang === 'vi' ? 'Tự động (ASAP)' : 'Reset ASAP'}
                </button>
              </div>
            </div>
          )}

          {/* Curve mismatch advisory + EXPLICIT apply button */}
          {taskDraft.taskType !== 'summary' && selectedCurveWarning && (
            <div className="px-2 py-1 rounded bg-purple-50 border border-purple-300 flex flex-wrap items-center justify-between gap-2 text-[10px] text-purple-950">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-purple-700 shrink-0" />
                {lang === 'vi'
                  ? `CostItem liên kết dùng ${selectedCurveWarning.curves.length} Curve khác nhau (${selectedCurveWarning.curves.map((cv) => CURVE_SHORT[cv]).join(', ')}). Không tự ghi đè.`
                  : `Linked CostItems use ${selectedCurveWarning.curves.length} different Curves (${selectedCurveWarning.curves.map((cv) => CURVE_SHORT[cv]).join(', ')}).`}
              </span>
              {onApplyTaskCurveToCosts && taskDraft.linkedCostItemIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => onApplyTaskCurveToCosts(taskDraft.id, taskDraft.accrualCurve)}
                  className="px-2 py-0.5 rounded bg-purple-700 text-white hover:bg-purple-800 font-semibold text-[10px] shrink-0"
                >
                  {lang === 'vi'
                    ? `Áp dụng ${CURVE_SHORT[taskDraft.accrualCurve]} (${taskDraft.linkedCostItemIds.length})`
                    : `Apply ${CURVE_SHORT[taskDraft.accrualCurve]} (${taskDraft.linkedCostItemIds.length})`}
                </button>
              )}
            </div>
          )}

          {/* Dense core fields grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-1.5">
            <label className="block col-span-2">
              <span className="text-[9.5px] font-semibold text-slate-600">{t.taskName}</span>
              <input
                type="text"
                value={taskDraft.name}
                onChange={(e) => {
                  setTaskDraft({ ...taskDraft, name: e.target.value });
                  setTaskDraftDirty(true);
                }}
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
              />
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-slate-600">{lang === 'vi' ? 'Loại' : 'Type'}</span>
              <select
                value={taskDraft.taskType}
                onChange={(e) => {
                  const nextType = e.target.value as ScheduleTaskType;
                  const nextDur = nextType === 'task' ? Math.max(1, taskDraft.durationDays || 20) : 0;
                  setTaskDraft({
                    ...taskDraft,
                    taskType: nextType,
                    durationDays: nextDur,
                    milestoneShape: nextType === 'milestone' ? taskDraft.milestoneShape ?? 'diamond' : undefined,
                  });
                  setAxisDurDraft(String(durationToAxisUnit(nextDur, axisGran, config.workingDaysPerWeek)));
                  setTaskDraftDirty(true);
                }}
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
              >
                <option value="task">Task</option>
                <option value="milestone">Milestone</option>
                <option value="summary">Summary</option>
              </select>
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-slate-600">{lang === 'vi' ? 'Nhóm WBS' : 'Parent'}</span>
              <select
                value={taskDraft.parentId ?? ''}
                onChange={(e) => {
                  setTaskDraft({ ...taskDraft, parentId: e.target.value || undefined });
                  setTaskDraftDirty(true);
                }}
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
              >
                <option value="">{lang === 'vi' ? '(Gốc)' : '(Root)'}</option>
                {summaryOptions
                  .filter((s) => s.id !== taskDraft.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.wbsCode}. {s.name}
                    </option>
                  ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-teal-900">
                {lang === 'vi' ? `Thời lượng (${axisUnitShortLabel})` : `Dur (${axisUnitShortLabel})`}
                {taskDraft.taskType === 'task' && axisGran !== 'day' && (
                  <span className="text-slate-400 font-normal"> ={taskDraft.durationDays}d</span>
                )}
              </span>
              <input
                type="number"
                step={axisGran === 'day' ? 1 : 0.25}
                min={taskDraft.taskType === 'task' ? (axisGran === 'day' ? 1 : 0.05) : 0}
                disabled={taskDraft.taskType !== 'task'}
                value={axisDurDraft}
                onChange={(e) => {
                  const valStr = e.target.value;
                  setAxisDurDraft(valStr);
                  const parsed = Number(valStr);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    const nextWd = axisUnitToWorkingDays(parsed, axisGran, config.workingDaysPerWeek);
                    const nextActualFinish =
                      taskDraft.actualStartDate && taskDraft.taskType === 'task'
                        ? addWorkingDays(taskDraft.actualStartDate, Math.max(0, nextWd - 1), config)
                        : taskDraft.actualFinishDate;
                    setTaskDraft({
                      ...taskDraft,
                      durationDays: nextWd,
                      actualFinishDate: nextActualFinish,
                    });
                    setActualDateError(null);
                    setTaskDraftDirty(true);
                  }
                }}
                className="w-full px-1.5 py-0.5 rounded border border-teal-400 bg-white font-mono text-[11px] disabled:bg-slate-100"
              />
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-slate-600">% HT (0–100)</span>
              <input
                type="number"
                min={0}
                max={100}
                disabled={taskDraft.taskType === 'summary'}
                value={taskDraft.actualProgressPct}
                onChange={(e) => {
                  setTaskDraft({ ...taskDraft, actualProgressPct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) });
                  setTaskDraftDirty(true);
                }}
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white font-mono text-[11px] disabled:bg-slate-100"
              />
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-teal-800">{t.actualStart} (Actual)</span>
              <DateDdMmYyyyInput
                allowClear
                variant="actual"
                value={taskDraft.actualStartDate}
                onChange={(nextStart) => {
                  const nextFinish =
                    nextStart && taskDraft.taskType === 'task'
                      ? addWorkingDays(nextStart, Math.max(0, (taskDraft.durationDays || 1) - 1), config)
                      : taskDraft.actualFinishDate;
                  setActualDateError(null);
                  setTaskDraft({
                    ...taskDraft,
                    actualStartDate: nextStart,
                    actualFinishDate: nextFinish,
                  });
                  setTaskDraftDirty(true);
                }}
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-teal-800">{t.actualFinish} (Actual)</span>
              <DateDdMmYyyyInput
                allowClear
                value={taskDraft.actualFinishDate}
                variant={actualDateError ? 'conflict' : 'actual'}
                onChange={(nextFinish) => {
                  if (nextFinish && taskDraft.actualStartDate && nextFinish < taskDraft.actualStartDate) {
                    setActualDateError(
                      lang === 'vi'
                        ? `TT KT (${formatDateDdMmYyyy(nextFinish)}) không được trước TT BĐ (${formatDateDdMmYyyy(taskDraft.actualStartDate)}).`
                        : `Actual Finish (${formatDateDdMmYyyy(nextFinish)}) cannot precede Actual Start (${formatDateDdMmYyyy(taskDraft.actualStartDate)}).`
                    );
                    setTaskDraft({ ...taskDraft, actualFinishDate: nextFinish });
                    setTaskDraftDirty(true);
                    return;
                  }
                  setActualDateError(null);
                  if (nextFinish && taskDraft.actualStartDate && taskDraft.taskType === 'task') {
                    const nextWd = Math.max(1, countWorkingDaysInclusive(taskDraft.actualStartDate, nextFinish, config));
                    setTaskDraft({
                      ...taskDraft,
                      actualFinishDate: nextFinish,
                      durationDays: nextWd,
                    });
                    setAxisDurDraft(String(durationToAxisUnit(nextWd, axisGran, config.workingDaysPerWeek)));
                  } else {
                    setTaskDraft({ ...taskDraft, actualFinishDate: nextFinish });
                  }
                  setTaskDraftDirty(true);
                }}
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-slate-600">{t.status}</span>
              <select
                value={taskDraft.statusOverride ?? selectedComp.status}
                onChange={(e) => {
                  setTaskDraft({ ...taskDraft, statusOverride: e.target.value as ScheduleTaskStatus });
                  setTaskDraftDirty(true);
                }}
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
              >
                {(Object.keys(t.statuses) as ScheduleTaskStatus[]).map((st) => (
                  <option key={st} value={st}>
                    {t.statuses[st]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-slate-600">Curve</span>
              <select
                disabled={taskDraft.taskType === 'summary'}
                value={taskDraft.accrualCurve}
                onChange={(e) => {
                  setTaskDraft({ ...taskDraft, accrualCurve: e.target.value as DistributionCurve });
                  setTaskDraftDirty(true);
                }}
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px] disabled:bg-slate-100"
              >
                {(Object.keys(CURVE_SHORT) as DistributionCurve[])
                  .filter((k) => k !== 'manual')
                  .map((cv) => (
                    <option key={cv} value={cv}>
                      {CURVE_SHORT[cv]}
                    </option>
                  ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[9.5px] font-semibold text-slate-600">{t.responsible}</span>
              <input
                type="text"
                value={taskDraft.responsible ?? ''}
                onChange={(e) => {
                  setTaskDraft({ ...taskDraft, responsible: e.target.value });
                  setTaskDraftDirty(true);
                }}
                placeholder="Ban QLDA / Nhà thầu..."
                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
              />
            </label>

            {axisGran !== 'day' && taskDraft.taskType === 'task' && (
              <label className="block">
                <span className="text-[9.5px] font-semibold text-slate-600">{lang === 'vi' ? 'Ngày LV (CPM)' : 'Work days'}</span>
                <input
                  type="number"
                  min={1}
                  value={taskDraft.durationDays}
                  onChange={(e) => {
                    const nextWd = Math.max(1, Math.round(Number(e.target.value) || 1));
                    const nextFinish = taskDraft.actualStartDate
                      ? addWorkingDays(taskDraft.actualStartDate, Math.max(0, nextWd - 1), config)
                      : taskDraft.actualFinishDate;
                    setTaskDraft({ ...taskDraft, durationDays: nextWd, actualFinishDate: nextFinish });
                    setAxisDurDraft(String(durationToAxisUnit(nextWd, axisGran, config.workingDaysPerWeek)));
                    setTaskDraftDirty(true);
                  }}
                  className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white font-mono text-[11px]"
                />
              </label>
            )}
          </div>

          {/* Collapsible Color / Milestone Shape / Remarks */}
          {showInspectorStyle && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 pt-1.5 border-t border-slate-200">
              <div className="lg:col-span-5">
                <div className="text-[9.5px] font-semibold text-slate-600 mb-1">
                  {lang === 'vi'
                    ? 'Màu cả nhóm (đổi màu sẽ áp dụng toàn nhóm Bar, Milestone & nền WBS)'
                    : 'Group color (applies to entire group)'}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleQuickGroupColor(taskDraft.id, undefined)}
                    className={`px-1.5 py-0.5 rounded border text-[9.5px] ${
                      !taskDraft.barColor ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    Auto
                  </button>
                  {BAR_COLOR_PALETTE.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={`${c.label} — đổi màu cả nhóm`}
                      onClick={() => handleQuickGroupColor(taskDraft.id, c.hex)}
                      style={{ backgroundColor: c.hex }}
                      className={`w-4 h-4 rounded border-2 ${
                        resolveEffectiveGroupColor(taskDraft, taskById, rootGroupDefaults)?.toLowerCase() === c.hex.toLowerCase()
                          ? 'border-slate-900 scale-110'
                          : 'border-white'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {taskDraft.taskType === 'milestone' && (
                <div className="lg:col-span-7">
                  <div className="text-[9.5px] font-semibold text-slate-600 mb-1">
                    {lang === 'vi' ? 'Kiểu Milestone' : 'Milestone Shape'}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {MILESTONE_SHAPES.map((ms) => {
                      const active = (taskDraft.milestoneShape ?? 'diamond') === ms.id;
                      return (
                        <button
                          key={ms.id}
                          type="button"
                          onClick={() => {
                            setTaskDraft({ ...taskDraft, milestoneShape: ms.id });
                            setTaskDraftDirty(true);
                          }}
                          className={`px-1.5 py-0.5 rounded border text-[10px] inline-flex items-center gap-1 ${
                            active ? 'bg-amber-100 border-amber-600 text-amber-950 font-bold' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <svg width={14} height={14} viewBox="-11 -11 22 22">
                            {renderMilestoneSvg(ms.id, 0, 0, taskDraft.barColor || '#d97706', '#334155', 1)}
                          </svg>
                          {lang === 'vi' ? ms.labelVi : ms.labelEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <label className={`block ${taskDraft.taskType === 'milestone' ? 'lg:col-span-12' : 'lg:col-span-7'}`}>
                <span className="text-[9.5px] font-semibold text-slate-600">{t.remarks}</span>
                <input
                  type="text"
                  value={taskDraft.remarks ?? ''}
                  onChange={(e) => {
                    setTaskDraft({ ...taskDraft, remarks: e.target.value });
                    setTaskDraftDirty(true);
                  }}
                  placeholder={lang === 'vi' ? 'Ghi chú...' : 'Notes...'}
                  className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
                />
              </label>
            </div>
          )}

          {/* Collapsible Linked CostItems & 3D Blocks */}
          {showInspectorLinks && taskDraft.taskType !== 'summary' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 pt-1.5 border-t border-slate-200">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-0.5">
                  <div className="text-[9.5px] font-semibold text-slate-600">
                    {t.linkedCosts} ({taskDraft.linkedCostItemIds.length})
                  </div>
                  {onApplyTaskCurveToCosts && taskDraft.linkedCostItemIds.length > 0 && !selectedCurveWarning && (
                    <button
                      type="button"
                      onClick={() => onApplyTaskCurveToCosts(taskDraft.id, taskDraft.accrualCurve)}
                      className="text-[9.5px] text-teal-700 hover:underline font-medium"
                    >
                      {lang === 'vi' ? 'Đồng bộ Curve xuống CostItem' : 'Push Curve'}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto p-1 bg-white border border-slate-200 rounded">
                  {costItems.map((ci) => {
                    const active = taskDraft.linkedCostItemIds.includes(ci.id);
                    const cInfo = costCurveInfoById?.get(ci.id);
                    return (
                      <span key={ci.id} className="inline-flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            const next = active
                              ? taskDraft.linkedCostItemIds.filter((id) => id !== ci.id)
                              : [...taskDraft.linkedCostItemIds, ci.id];
                            setTaskDraft({ ...taskDraft, linkedCostItemIds: next });
                            setTaskDraftDirty(true);
                          }}
                          className={`px-1.5 py-0.5 rounded text-[9px] border ${
                            active ? 'bg-teal-700 text-white border-teal-800' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {ci.code} · {ci.name.slice(0, 18)}
                          {active && cInfo?.isOverridden && (
                            <span className="ml-1 px-1 rounded bg-purple-200 text-purple-900 font-bold" title="Đang dùng Curve riêng">
                              {CURVE_SHORT[cInfo.curve]}*
                            </span>
                          )}
                        </button>
                        {active && cInfo?.isOverridden && onResetCostCurveOverride && (
                          <button
                            type="button"
                            onClick={() => onResetCostCurveOverride(ci.id)}
                            className="text-[9px] text-purple-700 hover:text-purple-950 font-bold px-0.5"
                            title="Reset về Curve mặc định của Task"
                          >
                            ↺
                          </button>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[9.5px] font-semibold text-slate-600 mb-0.5">
                  {t.linkedBlocks} ({(taskDraft.linkedBlockIds ?? []).length})
                </div>
                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto p-1 bg-white border border-slate-200 rounded">
                  {blocks.length === 0 ? (
                    <span className="text-[9.5px] text-slate-400 italic">—</span>
                  ) : (
                    blocks.map((blk) => {
                      const active = (taskDraft.linkedBlockIds ?? []).includes(blk.id);
                      return (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() => {
                            const prev = taskDraft.linkedBlockIds ?? [];
                            const next = active ? prev.filter((id) => id !== blk.id) : [...prev, blk.id];
                            setTaskDraft({ ...taskDraft, linkedBlockIds: next });
                            setTaskDraftDirty(true);
                          }}
                          className={`px-1.5 py-0.5 rounded text-[9px] border ${
                            active ? 'bg-indigo-600 text-white border-indigo-700' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {blk.name}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══ SPLIT-PANE WITH LOCKED HEADERS + DRAGGABLE RESIZER + DUAL SYNCED VERTICAL SCROLLBARS ═══ */}
      <div ref={splitContainerRef} className="border border-slate-300 rounded-lg overflow-hidden bg-white">
        {/* BAND A: PINNED HEADER (never scrolls vertically!) */}
        <div className="flex border-b border-slate-300 bg-slate-100">
          {/* Left pinned header */}
          <div
            ref={leftHeadRef}
            style={{ width: `${leftPanePct}%` }}
            className="shrink-0 overflow-hidden"
          >
            <table className="table-fixed w-full text-[10.5px] border-collapse" style={{ minWidth: leftTableMinWidth }}>
              {renderLeftColGroup()}
              <thead className="text-slate-700">
                <tr className="h-[42px]">
                  <th className="px-1 text-center">
                    <input
                      type="checkbox"
                      checked={visibleRows.length > 0 && visibleRows.every((r) => checkedIds.has(r.task.id))}
                      onChange={(e) => {
                        if (e.target.checked) setCheckedIds(new Set(visibleRows.map((r) => r.task.id)));
                        else setCheckedIds(new Set());
                      }}
                      title="Chọn tất cả"
                    />
                  </th>
                  <th className="px-0.5" title="Kéo thả sắp xếp" />
                  {colVis.wbsCode && <th className="px-1 text-left font-semibold">{t.wbs}</th>}
                  <th className="px-1 text-left font-semibold">{t.taskName}</th>
                  <th className="px-1 text-center font-semibold leading-tight">
                    <div>{t.durDays}</div>
                    {axisGran !== 'day' && <div className="text-[8.5px] font-normal text-slate-500">({axisGran})</div>}
                  </th>
                  <th className="px-0.5 text-center font-semibold">% HT</th>
                  <th className="px-1 text-center font-semibold">Pred (FS/SS)</th>
                  {showActualStartCol && <th className="px-0.5 text-center font-semibold">{t.actualStart}</th>}
                  {showCpmDatesActive && (
                    <>
                      <th className="px-0.5 text-center font-semibold">ES</th>
                      <th className="px-0.5 text-center font-semibold">EF</th>
                      <th className="px-0.5 text-center font-semibold">LS</th>
                      <th className="px-0.5 text-center font-semibold">LF</th>
                      <th className="px-0.5 text-center font-semibold">TF</th>
                      <th className="px-0.5 text-center font-semibold">FF</th>
                    </>
                  )}
                  {colMode === 'basic' && (
                    <>
                      <th className="px-0.5 text-center font-semibold">{t.planStart}</th>
                      <th className="px-0.5 text-center font-semibold">{t.planFinish}</th>
                      <th className="px-0.5 text-center font-semibold">{t.varianceBl}</th>
                    </>
                  )}
                  {showCurveInline && <th className="px-0.5 text-center font-semibold">Curve</th>}
                  {colMode === 'control' && (
                    <>
                      <th className="px-0.5 text-center font-semibold">{t.remDays}</th>
                      <th className="px-0.5 text-center font-semibold">{t.forecastFinish}</th>
                      <th className="px-0.5 text-center font-semibold">{t.responsible}</th>
                    </>
                  )}
                  {showStatusInline && <th className="px-0.5 text-center font-semibold">{t.status}</th>}
                  {colMode === 'control' && (
                    <>
                      <th className="px-0.5 text-center font-semibold">{t.risk}</th>
                      <th className="px-0.5 text-center font-semibold">{t.alert}</th>
                    </>
                  )}
                  <th className="px-0.5" />
                </tr>
              </thead>
            </table>
          </div>

          {/* Static header splitter matching body draggable divider */}
          <div
            onPointerDown={handleSplitPointerDown}
            title={lang === 'vi' ? 'Kéo trái/phải để chia đôi WBS và Gantt' : 'Drag to resize split pane'}
            className="w-1.5 shrink-0 bg-slate-300 hover:bg-teal-500 cursor-col-resize transition-colors"
          />

          {/* Right pinned timeline ruler header (with dedicated bottom lane for Start / Data badges) */}
          <div ref={rightHeadRef} className="flex-1 min-w-0 overflow-hidden bg-slate-100">
            <div className="relative flex h-[42px] text-[10px] font-mono text-slate-700" style={{ width: totalWidthPx }}>
              {periods.map((p) => (
                <div
                  key={p.key}
                  style={{ width: colWidth }}
                  className="shrink-0 border-r border-slate-200 flex flex-col items-center justify-start pt-0.5 leading-tight"
                >
                  <span className="font-semibold truncate max-w-full px-0.5">{p.shortLabel}</span>
                  <span className="text-[8.5px] text-slate-400">{p.workingDays}d</span>
                </div>
              ))}
              {hasLeadInBuffer && (
                <div
                  style={{ left: projectStartX + 2 }}
                  className="pointer-events-none absolute bottom-0.5 z-10 whitespace-nowrap rounded border border-teal-700/70 bg-teal-100/95 px-1 py-0 text-[8px] font-bold leading-tight text-teal-900"
                >
                  Start {fmtShortDate(config.projectStartDate)}
                </div>
              )}
              {showDataDate && (
                <div
                  style={{ left: dataDateX + 2 }}
                  className="pointer-events-none absolute bottom-0.5 z-10 whitespace-nowrap rounded border border-amber-500/80 bg-amber-100/95 px-1 py-0 text-[8px] font-bold leading-tight text-amber-900"
                >
                  Data {fmtShortDate(config.dataDate)}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* BAND B: DUAL VISIBLE SYNCED VERTICAL SCROLLERS + DRAGGABLE SPLITTER */}
        <div className="flex">
          {/* Left WBS scrollable body (own visible vertical & horizontal scrollbar!) */}
          <div
            ref={leftBodyRef}
            style={{ width: `${leftPanePct}%` }}
            onScroll={(e) => handleSyncVerticalScroll('left', e)}
            className={`shrink-0 overflow-x-auto overflow-y-auto bg-white ${expandedHeight ? 'max-h-[78vh]' : 'max-h-[520px]'}`}
          >
            <table className="table-fixed w-full text-[11px] border-collapse" style={{ minWidth: leftTableMinWidth }}>
              {renderLeftColGroup()}
              <tbody className="divide-y divide-slate-100">
                {visibleRows.map((c) => {
                  const tk = c.task;
                  const isCollapsed = collapsedIds.has(tk.id);
                  const isSelected = selectedTaskId === tk.id;
                  const isFlashing = flashTaskId === tk.id;
                  const isCrossHighlighted = highlightedTaskIds.has(tk.id);
                  const isChecked = checkedIds.has(tk.id);
                  const predText = predDrafts[tk.id] ?? formatPredecessorsText(tk.predecessors, tasks);
                  const predErr = predErrors[tk.id];
                  const durVal = durationDrafts[tk.id] ?? String(tk.durationDays);
                  const isDropBefore = dropTarget?.id === tk.id && dropTarget.pos === 'before';
                  const isDropAfter = dropTarget?.id === tk.id && dropTarget.pos === 'after';
                  const isDropInside = dropTarget?.id === tk.id && dropTarget.pos === 'inside';

                  const effectiveColor = resolveEffectiveGroupColor(tk, taskById, rootGroupDefaults);
                  const useTint =
                    !isFlashing &&
                    !isDropInside &&
                    !isSelected &&
                    !isCrossHighlighted &&
                    !c.hasCycleError;
                  // Clear dark -> light gradient by WBS hierarchy level (L1 strongest, L2 medium, L3 light, L4+ subtle)
                  const levelAlpha = tk.level <= 1 ? 0.28 : tk.level === 2 ? 0.14 : tk.level === 3 ? 0.065 : 0.03;
                  const rowBgStyle =
                    useTint && effectiveColor
                      ? hexToRgba(effectiveColor, levelAlpha)
                      : useTint && c.isSummary
                      ? 'rgba(15, 23, 42, 0.08)'
                      : undefined;
                  const rowLeftBorder =
                    effectiveColor
                      ? `${tk.level <= 1 ? 4 : tk.level === 2 ? 3 : 2}px solid ${hexToRgba(effectiveColor, tk.level <= 1 ? 0.95 : tk.level === 2 ? 0.72 : 0.45)}`
                      : undefined;

                  return (
                    <tr
                      key={tk.id}
                      data-task-row-id={tk.id}
                      draggable
                      onDragStart={() => setDraggingRowId(tk.id)}
                      onDragEnd={() => {
                        setDraggingRowId(null);
                        setDropTarget(null);
                      }}
                      onDragOver={(e) => handleRowDragOver(e, tk)}
                      onDrop={(e) => handleRowDrop(e, tk)}
                      onClick={() => {
                        onSelectTask(tk.id);
                        setInspectorOpen(true);
                      }}
                      style={{ height: rowH, backgroundColor: rowBgStyle, borderLeft: rowLeftBorder }}
                      className={`cursor-pointer transition-colors ${
                        isDropBefore
                          ? 'border-t-2 border-t-indigo-600'
                          : isDropAfter
                          ? 'border-b-2 border-b-indigo-600'
                          : ''
                      } ${
                        isFlashing
                          ? 'bg-amber-200 ring-2 ring-inset ring-amber-600'
                          : isDropInside
                          ? 'bg-indigo-100 ring-2 ring-inset ring-indigo-600'
                          : isSelected
                          ? 'bg-teal-50 ring-1 ring-inset ring-teal-500'
                          : isCrossHighlighted
                          ? 'bg-amber-50/90'
                          : c.hasCycleError
                          ? 'bg-rose-100/60'
                          : c.isSummary
                          ? 'font-semibold text-slate-900 hover:brightness-95'
                          : 'hover:brightness-95'
                      }`}
                    >
                      <td className="px-1 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setCheckedIds((prev) => {
                              const n = new Set(prev);
                              if (e.target.checked) n.add(tk.id);
                              else n.delete(tk.id);
                              return n;
                            })
                          }
                        />
                      </td>
                      <td className="px-0.5 text-center text-slate-400 hover:text-slate-800 cursor-grab" title="Kéo thả di chuyển">
                        <GripVertical className="w-3.5 h-3.5 mx-auto" />
                      </td>
                      {colVis.wbsCode && <td className="px-1 font-mono text-[10px] text-slate-600 truncate">{tk.wbsCode}</td>}
                      <td className="px-1">
                        <div className="flex items-center gap-1 min-w-0" style={{ paddingLeft: (tk.level - 1) * 8 }}>
                          {c.isSummary ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCollapsedIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(tk.id)) next.delete(tk.id);
                                  else next.add(tk.id);
                                  return next;
                                });
                              }}
                              className="p-0.5 text-slate-600 hover:text-slate-900 shrink-0"
                            >
                              {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          ) : c.isMilestone ? (
                            <span
                              className="w-2.5 h-2.5 rotate-45 inline-block shrink-0"
                              style={{
                                backgroundColor: showCriticalPath
                                  ? c.isCritical
                                    ? '#dc2626'
                                    : '#94a3b8'
                                  : effectiveColor || (c.status === 'completed' ? '#059669' : '#d97706'),
                              }}
                            />
                          ) : effectiveColor ? (
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: effectiveColor }} />
                          ) : null}
                          {c.isSummary && <Folder className="w-3 h-3 shrink-0" style={{ color: effectiveColor || '#475569' }} />}
                          <span className={`truncate text-[10.5px] ${c.isSummary ? 'font-bold' : ''}`} title={tk.name}>
                            {tk.name}
                          </span>
                          {colVis.costBadge && tk.linkedCostItemIds.length > 0 && (
                            <span className="px-1 rounded bg-teal-100 text-teal-800 text-[8.5px] font-mono shrink-0">
                              ${tk.linkedCostItemIds.length}
                            </span>
                          )}
                          {colVis.blockBadge && (tk.linkedBlockIds?.length ?? 0) > 0 && (
                            <span className="px-1 rounded bg-indigo-100 text-indigo-800 text-[8.5px] font-mono shrink-0" title="Block 3D liên kết">
                              B{tk.linkedBlockIds!.length}
                            </span>
                          )}
                          {!c.isSummary && taskCurveWarnings?.has(tk.id) && (
                            <span
                              className="text-purple-700 text-[10px] font-bold shrink-0"
                              title="Cảnh báo: Các CostItem liên kết đang dùng Curve khác nhau"
                            >
                              ⚠
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Restored type="number" WITH spinner arrows ▲▼ + keyboard draft typing */}
                      <td className="px-1 text-center font-mono" onClick={(e) => e.stopPropagation()}>
                        {c.isSummary || c.isMilestone ? (
                          <div className="leading-tight">
                            <span className="text-slate-500 text-[10.5px]">{c.durationDays}</span>
                            {axisGran !== 'day' && c.durationDays > 0 && (
                              <div className="text-[8.5px] text-slate-400">
                                ≈{formatDurationByAxis(c.durationDays, axisGran, config.workingDaysPerWeek)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex flex-col items-center leading-tight">
                            <input
                              type="number"
                              min={1}
                              value={durVal}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setDurationDrafts((prev) => ({ ...prev, [tk.id]: raw }));
                              }}
                              onBlur={() => handleCommitDuration(tk.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleCommitDuration(tk.id);
                                  (e.target as HTMLInputElement).blur();
                                } else if (e.key === 'Escape') {
                                  setDurationDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[tk.id];
                                    return next;
                                  });
                                }
                              }}
                              className="w-[50px] text-center border border-slate-300 focus:border-teal-600 focus:outline-none rounded bg-white py-0.5 font-mono text-[10.5px]"
                              title="Nhập số ngày LV bằng bàn phím hoặc bấm mũi tên ▲▼"
                            />
                            {axisGran !== 'day' && (
                              <span className="text-[8.5px] text-slate-400">
                                ≈{formatDurationByAxis(Number(durVal) || tk.durationDays, axisGran, config.workingDaysPerWeek)}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Inline editable % Complete */}
                      <td className="px-0.5 text-center font-mono text-[10px]" onClick={(e) => e.stopPropagation()}>
                        {c.isSummary ? (
                          <span className="text-teal-800">{c.effectiveProgressPct}%</span>
                        ) : (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={tk.actualProgressPct}
                            onChange={(e) => {
                              const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                              updateTask(tk.id, { actualProgressPct: pct }, `Cập nhật % HT → ${pct}%`, false);
                            }}
                            className="w-[38px] text-center border border-transparent hover:border-slate-300 focus:border-teal-600 focus:bg-white rounded bg-transparent py-0.5 font-mono text-[10px]"
                          />
                        )}
                      </td>

                      {/* Inline Predecessor text + modal trigger */}
                      <td className="px-1" onClick={(e) => e.stopPropagation()}>
                        {!c.isSummary && (
                          <div className="flex items-center gap-0.5">
                            <input
                              type="text"
                              value={predText}
                              placeholder="1.1FS+5"
                              onChange={(e) => setPredDrafts((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                              onBlur={() => handleCommitInlinePred(tk.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleCommitInlinePred(tk.id);
                              }}
                              className={`w-[56px] px-1 py-0.5 rounded border font-mono text-[9.5px] bg-white ${
                                predErr ? 'border-rose-500 bg-rose-50' : 'border-slate-200 focus:border-teal-500'
                              }`}
                              title={predErr || '1.1FS+5, 2.3SS-2'}
                            />
                            <button
                              type="button"
                              onClick={() => setEditingLinkTaskId(editingLinkTaskId === tk.id ? null : tk.id)}
                              className="p-0.5 rounded hover:bg-teal-100 text-slate-500 hover:text-teal-800"
                              title={t.predecessorEditorTitle}
                            >
                              <Link2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </td>

                      {showActualStartCol && (
                        <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                          {c.isSummary ? (
                            <span className="font-mono text-[9px] text-slate-400">—</span>
                          ) : (
                            <DateDdMmYyyyInput
                              compact
                              allowClear
                              variant="actual"
                              value={tk.actualStartDate}
                              onChange={(nextStart) => {
                                const nextFinish =
                                  nextStart && tk.taskType === 'task'
                                    ? addWorkingDays(nextStart, Math.max(0, (tk.durationDays || 1) - 1), config)
                                    : tk.actualFinishDate;
                                updateTask(
                                  tk.id,
                                  { actualStartDate: nextStart, actualFinishDate: nextFinish },
                                  `Cập nhật TT BĐ → ${nextStart ? formatDateDdMmYyyy(nextStart) : 'trống'}`,
                                  false
                                );
                              }}
                              className="w-full"
                              placeholder="--/--/----"
                              title="Ngày bắt đầu thực tế (dd/mm/yyyy)"
                            />
                          )}
                        </td>
                      )}

                      {showCpmDatesActive && (
                        <>
                          <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            {c.isSummary ? (
                              <span
                                className="font-mono text-[9.5px] font-semibold italic text-slate-600"
                                title="Tổng hợp tự động từ các công tác con"
                              >
                                {fmtShortDate(c.esDate)}
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-0.5 w-full justify-center">
                                <DateDdMmYyyyInput
                                  compact
                                  value={c.esDate}
                                  variant={
                                    c.constraintConflict && c.constraintConflict.kind !== 'snet_earlier_than_pred'
                                      ? 'conflict'
                                      : c.dateSource === 'manual_override'
                                      ? 'manual'
                                      : 'auto'
                                  }
                                  onChange={(iso) => handleEditTaskStartDate(c, iso, 'wbs')}
                                  className={c.dateSource === 'manual_override' ? 'flex-1 min-w-0' : 'w-full'}
                                  title={
                                    c.constraintConflict
                                      ? c.constraintConflict.message
                                      : c.dateSource === 'manual_override'
                                      ? `Ngày chỉnh thủ công (${c.effectiveConstraintType}: ${formatDateDdMmYyyy(c.effectiveConstraintDate)})`
                                      : 'Ngày bắt đầu tự tính theo CPM (ASAP) — nhấp để sửa'
                                  }
                                />
                                {c.dateSource === 'manual_override' && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetTaskAutoDate(tk.id)}
                                    title={`Đặt lại tự động (ASAP) — đang ${c.effectiveConstraintType}`}
                                    className="text-amber-700 hover:text-teal-700 shrink-0"
                                  >
                                    <Pin className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            {c.isSummary ? (
                              <span
                                className="font-mono text-[9.5px] font-semibold italic text-slate-600"
                                title="Tổng hợp tự động từ các công tác con"
                              >
                                {fmtShortDate(c.efDate)}
                              </span>
                            ) : (
                              <DateDdMmYyyyInput
                                compact
                                value={c.efDate}
                                variant={
                                  c.constraintConflict &&
                                  (c.constraintConflict.kind === 'pred_pushes_after_fnlt' ||
                                    c.constraintConflict.kind === 'pred_pushes_after_mfo')
                                    ? 'conflict'
                                    : c.effectiveConstraintType === 'FNLT' || c.effectiveConstraintType === 'MFO'
                                    ? 'manual'
                                    : 'auto'
                                }
                                onChange={(iso) => handleEditTaskFinishDate(c, iso)}
                                className="w-full"
                                title="Ngày kết thúc kế hoạch (dd/mm/yyyy) — sửa trực tiếp để cập nhật thời lượng/ràng buộc"
                              />
                            )}
                          </td>
                          <td className="px-0.5 text-center font-mono text-[9px] text-slate-400">{fmtShortDate(c.lsDate)}</td>
                          <td className="px-0.5 text-center font-mono text-[9px] text-slate-400">{fmtShortDate(c.lfDate)}</td>
                          <td
                            className={`px-0.5 text-center font-mono text-[9.5px] font-bold ${
                              c.totalFloatDays < 0
                                ? 'text-rose-700 bg-rose-50'
                                : showCriticalPath && c.isCritical
                                ? 'text-rose-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {c.totalFloatDays}
                          </td>
                          <td className="px-0.5 text-center font-mono text-[9.5px] text-slate-500">{c.freeFloatDays}</td>
                        </>
                      )}

                      {colMode === 'basic' && (
                        <>
                          <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            {c.isSummary ? (
                              <span
                                className="font-mono text-[9.5px] font-semibold italic text-slate-600"
                                title="Tổng hợp tự động từ các công tác con"
                              >
                                {fmtShortDate(c.esDate)}
                              </span>
                            ) : (
                              <div className="inline-flex items-center gap-0.5 w-full justify-center">
                                <DateDdMmYyyyInput
                                  compact
                                  value={c.esDate}
                                  variant={
                                    c.constraintConflict && c.constraintConflict.kind !== 'snet_earlier_than_pred'
                                      ? 'conflict'
                                      : c.dateSource === 'manual_override'
                                      ? 'manual'
                                      : 'auto'
                                  }
                                  onChange={(iso) => handleEditTaskStartDate(c, iso, 'wbs')}
                                  className={c.dateSource === 'manual_override' ? 'flex-1 min-w-0' : 'w-full'}
                                  title={
                                    c.constraintConflict
                                      ? c.constraintConflict.message
                                      : c.dateSource === 'manual_override'
                                      ? `Thủ công (${c.effectiveConstraintType}: ${formatDateDdMmYyyy(c.effectiveConstraintDate)}) — bấm ghim để về ASAP`
                                      : 'Tự động tính theo CPM (ASAP) — nhấp để sửa'
                                  }
                                />
                                {c.dateSource === 'manual_override' && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetTaskAutoDate(tk.id)}
                                    title={`Đang ${c.effectiveConstraintType} thủ công — bấm để đặt lại tự động (ASAP)`}
                                    className="text-amber-700 hover:text-teal-700 shrink-0"
                                  >
                                    <Pin className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                            {c.isSummary ? (
                              <span
                                className="font-mono text-[9.5px] font-semibold italic text-slate-600"
                                title="Tổng hợp tự động từ các công tác con"
                              >
                                {fmtShortDate(c.efDate)}
                              </span>
                            ) : (
                              <DateDdMmYyyyInput
                                compact
                                value={c.efDate}
                                variant={
                                  c.constraintConflict &&
                                  (c.constraintConflict.kind === 'pred_pushes_after_fnlt' ||
                                    c.constraintConflict.kind === 'pred_pushes_after_mfo')
                                    ? 'conflict'
                                    : c.effectiveConstraintType === 'FNLT' || c.effectiveConstraintType === 'MFO'
                                    ? 'manual'
                                    : 'auto'
                                }
                                onChange={(iso) => handleEditTaskFinishDate(c, iso)}
                                className="w-full"
                                title="Ngày kết thúc kế hoạch (dd/mm/yyyy) — nhấp để sửa"
                              />
                            )}
                          </td>
                          <td
                            className={`px-0.5 text-center font-mono text-[9.5px] font-semibold ${
                              (c.varianceVsBaselineDays ?? 0) > 0
                                ? 'text-rose-700'
                                : (c.varianceVsBaselineDays ?? 0) < 0
                                ? 'text-emerald-700'
                                : 'text-slate-400'
                            }`}
                          >
                            {c.varianceVsBaselineDays === null
                              ? '—'
                              : c.varianceVsBaselineDays > 0
                              ? `+${c.varianceVsBaselineDays}d`
                              : `${c.varianceVsBaselineDays}d`}
                          </td>
                        </>
                      )}

                      {/* Inline editable Curve column (Task default — never auto-overwrites CostItem overrides!) */}
                      {showCurveInline && (
                        <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                          {!c.isSummary && !c.isMilestone ? (
                            <select
                              value={tk.accrualCurve}
                              onChange={(e) =>
                                updateTask(
                                  tk.id,
                                  { accrualCurve: e.target.value as DistributionCurve },
                                  `Đổi Curve mặc định Task → ${e.target.value}`,
                                  false
                                )
                              }
                              className={`w-full px-0.5 py-0.5 rounded border text-[9px] bg-white ${
                                taskCurveWarnings?.has(tk.id) ? 'border-purple-500 bg-purple-50' : 'border-slate-200'
                              }`}
                              title={
                                taskCurveWarnings?.has(tk.id)
                                  ? 'CostItem liên kết đang có Curve khác nhau — mở khung chỉnh sửa để xem/đồng bộ'
                                  : 'Curve mặc định của Task (không tự ghi đè CostItem riêng)'
                              }
                            >
                              {(Object.keys(CURVE_SHORT) as DistributionCurve[])
                                .filter((k) => k !== 'manual')
                                .map((cv) => (
                                  <option key={cv} value={cv}>
                                    {CURVE_SHORT[cv]}
                                  </option>
                                ))}
                            </select>
                          ) : (
                            <span className="text-slate-300 text-[9px]">—</span>
                          )}
                        </td>
                      )}

                      {colMode === 'control' && (
                        <>
                          <td className="px-0.5 text-center font-mono text-[9.5px]">{c.remainingDurationDays}</td>
                          <td className="px-0.5 text-center font-mono text-[9px] text-amber-800 font-semibold">{fmtShortDate(c.forecastFinishDate)}</td>
                          <td className="px-0.5 text-center text-[9.5px] truncate">{tk.responsible || '—'}</td>
                        </>
                      )}

                      {/* Inline editable Status select */}
                      {showStatusInline && (
                        <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                          {c.isSummary ? (
                            <span className={`px-1 py-0.5 rounded border text-[8.5px] inline-block max-w-full truncate ${STATUS_STYLE[c.status]}`}>
                              {t.statuses[c.status]}
                            </span>
                          ) : (
                            <select
                              value={tk.statusOverride ?? c.status}
                              onChange={(e) =>
                                updateTask(
                                  tk.id,
                                  { statusOverride: e.target.value as ScheduleTaskStatus },
                                  `Đổi trạng thái → ${e.target.value}`,
                                  false
                                )
                              }
                              className={`w-full px-0.5 py-0.5 rounded border text-[8.5px] ${STATUS_STYLE[c.status]}`}
                            >
                              {(Object.keys(t.statuses) as ScheduleTaskStatus[]).map((st) => (
                                <option key={st} value={st}>
                                  {t.statuses[st]}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                      )}

                      {colMode === 'control' && (
                        <>
                          <td className="px-0.5 text-center">
                            <span className={`px-1 py-0.5 rounded text-[8.5px] font-semibold ${RISK_STYLE[c.riskLevel]}`}>
                              {t.risks[c.riskLevel]}
                            </span>
                          </td>
                          <td className="px-0.5 text-center">
                            {c.alerts.length > 0 ? (
                              <span className="px-1 py-0.5 rounded bg-rose-100 text-rose-800 text-[8.5px] font-semibold truncate inline-block max-w-full" title={c.delayReasons.join(' • ')}>
                                {c.alerts[0]}
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        </>
                      )}

                      {/* Delete button works for ANY row (Task, Milestone & Summary with inline confirm!) */}
                      <td className="px-0.5 text-center" onClick={(e) => e.stopPropagation()}>
                        {confirmDeleteId === tk.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(tk.id)}
                            className="px-1 py-0.5 rounded bg-rose-600 text-white text-[8.5px] font-bold"
                            title="Bấm lần nữa để xác nhận xóa cả nhóm"
                          >
                            OK
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (c.isSummary) setConfirmDeleteId(tk.id);
                              else handleDeleteTask(tk.id);
                            }}
                            className="p-0.5 text-slate-400 hover:text-rose-600"
                            title={c.isSummary ? 'Xóa nhóm công tác' : 'Xóa dòng'}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Draggable vertical splitter between WBS & Gantt */}
          <div
            onPointerDown={handleSplitPointerDown}
            title={lang === 'vi' ? 'Kéo trái/phải để chia đôi WBS và Gantt' : 'Drag to resize split pane'}
            className="w-1.5 shrink-0 bg-slate-200 hover:bg-teal-500 cursor-col-resize transition-colors"
          />

          {/* Right SVG Gantt scrollable body (own visible vertical & horizontal scrollbar!) */}
          <div
            ref={rightBodyRef}
            onScroll={(e) => handleSyncVerticalScroll('right', e)}
            className={`flex-1 min-w-0 overflow-x-auto overflow-y-auto bg-slate-50/40 ${expandedHeight ? 'max-h-[78vh]' : 'max-h-[520px]'}`}
          >
            <svg width={totalWidthPx} height={ganttBodyH} className="block select-none">
              {/* Vertical period grid stripes (softly tint pre-start lead-in buffer periods) */}
              {periods.map((p, idx) => {
                const isPreStart = p.endDate < config.projectStartDate;
                return (
                  <g key={p.key}>
                    <rect
                      x={idx * colWidth}
                      y={0}
                      width={colWidth}
                      height={ganttBodyH}
                      fill={isPreStart ? '#f1f5f9' : idx % 2 === 0 ? '#ffffff' : '#f8fafc'}
                    />
                    <line x1={idx * colWidth} y1={0} x2={idx * colWidth} y2={ganttBodyH} stroke="#e2e8f0" strokeWidth={1} />
                  </g>
                );
              })}

              {/* Project Start Date reference line when lead-in buffer is present */}
              {hasLeadInBuffer && (
                <line x1={projectStartX} y1={0} x2={projectStartX} y2={ganttBodyH} stroke="#0f766e" strokeWidth={1.5} strokeDasharray="3 3" />
              )}

              {/* Row background highlights (mirrors WBS group tint softly) */}
              {visibleRows.map((c, idx) => {
                const yTop = idx * rowH;
                const isSel = selectedTaskId === c.task.id;
                const isHi = highlightedTaskIds.has(c.task.id);
                const isFlash = flashTaskId === c.task.id;
                const effColor = resolveEffectiveGroupColor(c.task, taskById, rootGroupDefaults);
                const ganttRowOpacity = c.task.level <= 1 ? 0.12 : c.task.level === 2 ? 0.055 : 0.025;
                return (
                  <g key={`rowbg-${c.task.id}`}>
                    {isSel || isHi || isFlash ? (
                      <rect
                        x={0}
                        y={yTop}
                        width={totalWidthPx}
                        height={rowH}
                        fill={isFlash ? '#fde68a' : isSel ? '#ccfbf1' : '#fef3c7'}
                        opacity={isFlash ? 0.75 : 0.45}
                      />
                    ) : effColor ? (
                      <rect
                        x={0}
                        y={yTop}
                        width={totalWidthPx}
                        height={rowH}
                        fill={effColor}
                        opacity={ganttRowOpacity}
                      />
                    ) : null}
                    <line x1={0} y1={yTop + rowH} x2={totalWidthPx} y2={yTop + rowH} stroke="#f1f5f9" strokeWidth={1} />
                  </g>
                );
              })}

              {/* Data Date vertical marker */}
              {showDataDate && (
                <line x1={dataDateX} y1={0} x2={dataDateX} y2={ganttBodyH} stroke="#f59e0b" strokeWidth={2} strokeDasharray="4 3" />
              )}

              {/* Clickable Dependency Arrows */}
              {showArrows && (
                <defs>
                  <marker id="ganttArrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M0,1 L7,4 L0,7 z" fill="#64748b" />
                  </marker>
                  <marker id="ganttArrowCrit" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M0,1 L7,4 L0,7 z" fill="#dc2626" />
                  </marker>
                  <marker id="ganttArrowSel" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M0,1 L7,4 L0,7 z" fill="#0d9488" />
                  </marker>
                </defs>
              )}
              {showArrows &&
                visibleRows.map((succ) =>
                  succ.task.predecessors.map((lk, li) => {
                    const pred = cpm.taskMap.get(lk.predecessorId);
                    const y1 = rowYMap.get(lk.predecessorId);
                    const y2 = rowYMap.get(succ.task.id);
                    if (!pred || y1 === undefined || y2 === undefined) return null;
                    const x1 = lk.type === 'SS' || lk.type === 'SF' ? dateToX(pred.esDate) : dateToX(pred.efDate);
                    const x2 = lk.type === 'FF' || lk.type === 'SF' ? dateToX(succ.efDate) : dateToX(succ.esDate);
                    const midX = x1 + (x2 >= x1 ? 8 : -8);
                    const isCritLink = showCriticalPath && pred.isCritical && succ.isCritical;
                    const isClicked = clickedLink?.successorId === succ.task.id && clickedLink?.predIndex === li;
                    const d =
                      x2 >= x1 + 6
                        ? `M ${x1} ${y1} L ${x1 + 6} ${y1} L ${x1 + 6} ${y2} L ${x2} ${y2}`
                        : `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${(y1 + y2) / 2} L ${x2 - 6} ${(y1 + y2) / 2} L ${x2 - 6} ${y2} L ${x2} ${y2}`;
                    return (
                      <g
                        key={`${succ.task.id}-${lk.predecessorId}-${li}`}
                        className="cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          setClickedLink({ successorId: succ.task.id, predIndex: li });
                        }}
                      >
                        <path d={d} fill="none" stroke="transparent" strokeWidth={10} />
                        <path
                          d={d}
                          fill="none"
                          stroke={isClicked ? '#0d9488' : isCritLink ? '#dc2626' : '#94a3b8'}
                          strokeWidth={isClicked ? 2.4 : isCritLink ? 1.7 : 1}
                          markerEnd={isClicked ? 'url(#ganttArrowSel)' : isCritLink ? 'url(#ganttArrowCrit)' : 'url(#ganttArrow)'}
                        />
                      </g>
                    );
                  })
                )}

              {/* Task Bars, Start-left / Finish-right, Name Position, Custom Colors, 6 Milestone Shapes */}
              {visibleRows.map((c) => {
                const yMid = rowYMap.get(c.task.id) ?? 22;
                const rawX1 = dateToX(c.esDate);
                const rawX2 = Math.max(rawX1 + (c.isMilestone ? 0 : 14), dateToX(c.efDate));
                const isDragging = dragPreview && dragPreview.taskId === c.task.id;
                const x1 = isDragging && dragPreview.mode === 'move' ? rawX1 + dragPreview.dxPx : rawX1;
                const w =
                  isDragging && dragPreview.mode === 'resize'
                    ? Math.max(14, rawX2 - rawX1 + dragPreview.dxPx)
                    : rawX2 - rawX1;
                const isSel = selectedTaskId === c.task.id;

                const hasBase = showBaselineLayer && Boolean(c.baselineStartDate && c.baselineFinishDate);
                const bx1 = hasBase ? dateToX(c.baselineStartDate!) : 0;
                const bw = hasBase ? Math.max(4, dateToX(c.baselineFinishDate!) - bx1) : 0;

                const hasForecastSlip =
                  showForecastLayer && !c.isSummary && !c.isMilestone && c.forecastFinishDate > c.efDate;
                const fcX2 = hasForecastSlip ? Math.min(totalWidthPx, dateToX(c.forecastFinishDate)) : x1 + w;
                const fx2 =
                  showFloatBars && !c.isSummary && c.totalFloatDays > 0
                    ? Math.min(totalWidthPx, dateToX(c.lfDate))
                    : x1 + w;

                const displayName = c.task.name.replace(/^MS-\d+:\s*/, '');
                const startLbl = fmtShortDate(c.esDate);
                const finishLbl = fmtShortDate(c.efDate);
                const pctLbl = !c.isMilestone ? `${c.effectiveProgressPct}%` : '';

                // Name placement coordinates
                const nameText = showBarName ? `${displayName}${showBarPct && pctLbl && barNamePos !== 'inside' ? ` (${pctLbl})` : ''}` : '';
                const nameX =
                  barNamePos === 'left'
                    ? x1 - (showBarStart ? 46 : 6)
                    : barNamePos === 'right'
                    ? Math.max(x1 + w, fcX2) + (showBarFinish ? 48 : 6)
                    : barNamePos === 'inside'
                    ? x1 + w / 2
                    : x1;
                const nameY = barNamePos === 'above' ? yMid - 12 : barNamePos === 'inside' ? yMid + 2 : yMid + 3;
                const nameAnchor =
                  barNamePos === 'left' ? 'end' : barNamePos === 'inside' ? 'middle' : 'start';

                const effectiveColor = resolveEffectiveGroupColor(c.task, taskById, rootGroupDefaults);

                if (c.isSummary) {
                  const sColor = showCriticalPath
                    ? c.isCritical
                      ? '#dc2626'
                      : '#64748b'
                    : effectiveColor || '#0f766e';
                  return (
                    <g
                      key={c.task.id}
                      onClick={() => {
                        onSelectTask(c.task.id);
                        setInspectorOpen(true);
                      }}
                      className="cursor-pointer"
                    >
                      <rect x={x1} y={yMid - 4} width={Math.max(10, w)} height={6} fill={sColor} />
                      <polygon points={`${x1},${yMid - 4} ${x1 + 5},${yMid - 4} ${x1},${yMid + 7}`} fill={sColor} />
                      <polygon points={`${x1 + w},${yMid - 4} ${x1 + w - 5},${yMid - 4} ${x1 + w},${yMid + 7}`} fill={sColor} />
                      {showActualLayer && (
                        <rect x={x1} y={yMid - 4} width={Math.max(0, (w * c.effectiveProgressPct) / 100)} height={3} fill="#0f172a" opacity={0.45} />
                      )}
                      {showBarStart && (
                        <text x={x1 - 4} y={yMid + 3} fontSize={8} fill="#475569" textAnchor="end" fontFamily="monospace">
                          {startLbl}
                        </text>
                      )}
                      {showBarFinish && (
                        <text x={x1 + w + 4} y={yMid + 3} fontSize={8} fill="#475569" textAnchor="start" fontFamily="monospace">
                          {finishLbl}
                        </text>
                      )}
                      {nameText && (
                        <text x={nameX} y={nameY} fontSize={8.5} fill="#0f172a" fontWeight={700} textAnchor={nameAnchor}>
                          {nameText}
                        </text>
                      )}
                    </g>
                  );
                }

                if (c.isMilestone) {
                  // No red default — red only in opt-in showCriticalPath mode; non-critical dims uniformly to slate
                  const mFill = showCriticalPath
                    ? c.isCritical
                      ? '#dc2626'
                      : '#94a3b8'
                    : effectiveColor || (c.status === 'completed' ? '#059669' : '#d97706');
                  const mStroke = isSel ? '#0f766e' : showCriticalPath && c.isCritical ? '#7f1d1d' : '#334155';
                  const mShape: MilestoneShape = c.task.milestoneShape ?? 'diamond';
                  return (
                    <g
                      key={c.task.id}
                      className="cursor-ew-resize"
                      onPointerDown={(e) => handleBarPointerDown(e, c, 'move')}
                    >
                      {renderMilestoneSvg(mShape, x1, yMid, mFill, mStroke, isSel ? 2.2 : 1.1)}
                      {showBarStart && (
                        <text x={x1 - 12} y={yMid + 3} fontSize={8} fill="#475569" textAnchor="end" fontFamily="monospace">
                          {startLbl}
                        </text>
                      )}
                      {showBarFinish && !showBarStart && (
                        <text x={x1 + 12} y={yMid + 3} fontSize={8} fill="#475569" textAnchor="start" fontFamily="monospace">
                          {finishLbl}
                        </text>
                      )}
                      {showBarName && (
                        <text
                          x={barNamePos === 'left' ? x1 - (showBarStart ? 54 : 12) : barNamePos === 'right' ? x1 + 13 : x1}
                          y={barNamePos === 'above' ? yMid - 11 : yMid + 3}
                          fontSize={9}
                          fill="#0f172a"
                          fontWeight={600}
                          textAnchor={barNamePos === 'left' ? 'end' : barNamePos === 'above' ? 'middle' : 'start'}
                        >
                          {displayName}
                        </text>
                      )}
                    </g>
                  );
                }

                // Task bar colors: NO red default! Critical mode highlights critical in crimson & dims all others to #94a3b8.
                const defaultColor =
                  c.status === 'completed'
                    ? '#059669'
                    : c.status === 'on_hold'
                    ? '#d97706'
                    : '#0284c7';
                const barColor = showCriticalPath
                  ? c.isCritical
                    ? '#dc2626'
                    : '#94a3b8'
                  : effectiveColor || defaultColor;
                const barStroke = isSel ? '#0f766e' : showCriticalPath && c.isCritical ? '#7f1d1d' : '#1e293b';

                return (
                  <g key={c.task.id}>
                    {/* Float whisker */}
                    {fx2 > x1 + w + 2 && (
                      <line x1={x1 + w} y1={yMid} x2={fx2} y2={yMid} stroke="#64748b" strokeWidth={1.3} strokeDasharray="3 2" />
                    )}
                    {/* Forecast slip */}
                    {hasForecastSlip && fcX2 > x1 + w + 1 && (
                      <rect
                        x={x1 + w}
                        y={yMid - 7}
                        width={fcX2 - (x1 + w)}
                        height={13}
                        rx={2}
                        fill="#fef3c7"
                        stroke="#d97706"
                        strokeWidth={1}
                        strokeDasharray="3 2"
                      />
                    )}
                    {/* Baseline strip */}
                    {hasBase && (
                      <rect x={bx1} y={yMid + 8} width={bw} height={3.5} rx={1} fill="#64748b" opacity={0.75} />
                    )}
                    {/* Main Task Bar */}
                    <rect
                      x={x1}
                      y={yMid - 7}
                      width={Math.max(14, w)}
                      height={13}
                      rx={2.5}
                      fill={barColor}
                      stroke={barStroke}
                      strokeWidth={isSel ? 2.2 : 0.8}
                      className="cursor-move"
                      onPointerDown={(e) => handleBarPointerDown(e, c, 'move')}
                    />
                    {/* Actual progress fill inside bar */}
                    {showActualLayer && c.effectiveProgressPct > 0 && (
                      <rect
                        x={x1 + 1}
                        y={yMid - 2}
                        width={Math.max(2, ((w - 2) * c.effectiveProgressPct) / 100)}
                        height={5}
                        rx={1}
                        fill="#0f172a"
                        opacity={0.68}
                        pointerEvents="none"
                      />
                    )}
                    {/* START date strictly at LEFT EDGE (head of bar) */}
                    {showBarStart && (
                      <text x={x1 - 4} y={yMid + 2.5} fontSize={8} fill="#334155" textAnchor="end" fontFamily="monospace" pointerEvents="none">
                        {startLbl}
                      </text>
                    )}
                    {/* FINISH date strictly at RIGHT EDGE (tail of bar) */}
                    {showBarFinish && (
                      <text x={Math.max(x1 + w, fcX2) + 4} y={yMid + 2.5} fontSize={8} fill="#334155" textAnchor="start" fontFamily="monospace" pointerEvents="none">
                        {finishLbl}
                      </text>
                    )}
                    {/* Task Name at user-chosen position: above / right / left / inside */}
                    {nameText && (barNamePos !== 'inside' || w > 36) && (
                      <text
                        x={nameX}
                        y={nameY}
                        fontSize={barNamePos === 'inside' ? 8.5 : 8.8}
                        fill={barNamePos === 'inside' ? '#ffffff' : c.status === 'delayed' ? '#991b1b' : '#0f172a'}
                        fontWeight={isSel || c.status === 'delayed' ? 700 : 600}
                        textAnchor={nameAnchor}
                        pointerEvents="none"
                      >
                        {barNamePos === 'inside' ? displayName.slice(0, Math.max(4, Math.floor(w / 6))) : nameText}
                      </text>
                    )}
                    {/* Right-edge duration resize handle */}
                    <rect
                      x={x1 + Math.max(14, w) - 5}
                      y={yMid - 7}
                      width={6}
                      height={13}
                      fill="transparent"
                      className="cursor-ew-resize"
                      onPointerDown={(e) => handleBarPointerDown(e, c, 'resize')}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Direct Clicked-Arrow Link Editor */}
      {clickedLinkData && (
        <div className="p-3 rounded-lg bg-teal-50 border border-teal-400 text-xs flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-teal-950">
              {t.linkEditorTitle}:{' '}
              <span className="font-mono">
                {clickedLinkData.pred.wbsCode} → {clickedLinkData.succ.wbsCode}
              </span>
            </span>
            <select
              value={clickedLinkData.link.type}
              onChange={(e) => {
                const nextPreds = [...clickedLinkData.succ.predecessors];
                nextPreds[clickedLinkData.idx] = { ...clickedLinkData.link, type: e.target.value as CpmLinkType };
                updateTask(clickedLinkData.succ.id, { predecessors: nextPreds }, 'Đổi loại liên kết trên Gantt');
              }}
              className="px-2 py-1 rounded border border-teal-400 bg-white font-mono text-xs"
            >
              <option value="FS">FS</option>
              <option value="SS">SS</option>
              <option value="FF">FF</option>
              <option value="SF">SF</option>
            </select>
            <label className="inline-flex items-center gap-1">
              <span>Lag/Lead:</span>
              <input
                type="number"
                value={clickedLinkData.link.lagDays}
                onChange={(e) => {
                  const nextPreds = [...clickedLinkData.succ.predecessors];
                  nextPreds[clickedLinkData.idx] = {
                    ...clickedLinkData.link,
                    lagDays: Math.round(Number(e.target.value) || 0),
                  };
                  updateTask(clickedLinkData.succ.id, { predecessors: nextPreds }, 'Đổi Lag/Lead trên Gantt');
                }}
                className="w-16 px-1.5 py-1 rounded border border-teal-400 bg-white font-mono text-xs"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                updateTask(
                  clickedLinkData.succ.id,
                  { predecessors: clickedLinkData.succ.predecessors.filter((_, i) => i !== clickedLinkData.idx) },
                  'Xóa liên kết trên Gantt'
                );
                setClickedLink(null);
              }}
              className="px-2 py-1 rounded bg-rose-600 text-white hover:bg-rose-700 font-semibold text-[11px]"
            >
              {t.deleteLink}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setClickedLink(null)}
            className="px-2 py-1 rounded bg-white border border-slate-300 text-[11px] font-medium"
          >
            {t.close}
          </button>
        </div>
      )}

      {/* Task Inspector & Editor moved ABOVE the split-pane table for immediate visibility */}

      {/* Multi-Predecessor Drawer */}
      {editingTask && (
        <div className="p-3 rounded-lg bg-slate-50 border border-slate-300 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <div className="font-bold text-slate-900">
              {t.predecessorEditorTitle}: <span className="text-teal-700">{editingTask.wbsCode} {editingTask.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setEditingLinkTaskId(null)}
              className="px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-[11px] font-medium"
            >
              {t.close}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {editingTask.predecessors.length === 0 && <span className="text-slate-500 italic">{t.none}</span>}
            {editingTask.predecessors.map((lk, idx) => {
              const pred = tasks.find((tk) => tk.id === lk.predecessorId);
              return (
                <div key={`${lk.predecessorId}-${idx}`} className="flex items-center gap-1.5 px-2 py-1 rounded bg-white border border-slate-300 font-mono text-[11px]">
                  <span className="font-semibold">{pred?.wbsCode ?? lk.predecessorId}</span>
                  <span>{lk.type}</span>
                  <span className={lk.lagDays < 0 ? 'text-emerald-700' : 'text-amber-700'}>
                    {lk.lagDays >= 0 ? `+${lk.lagDays}d` : `${lk.lagDays}d`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      updateTask(editingTask.id, { predecessors: editingTask.predecessors.filter((_, i) => i !== idx) }, 'Xóa liên kết')
                    }
                    className="text-rose-500 hover:text-rose-700"
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200">
            <select value={newPredId} onChange={(e) => setNewPredId(e.target.value)} className="px-2 py-1 rounded border border-slate-300 bg-white text-xs">
              <option value="">-- Task --</option>
              {leafOptions
                .filter((o) => o.id !== editingTask.id)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.wbsCode} · {o.name}
                  </option>
                ))}
            </select>
            <select value={newPredType} onChange={(e) => setNewPredType(e.target.value as CpmLinkType)} className="px-2 py-1 rounded border border-slate-300 bg-white font-mono text-xs">
              <option value="FS">FS</option>
              <option value="SS">SS</option>
              <option value="FF">FF</option>
              <option value="SF">SF</option>
            </select>
            <input type="number" value={newPredLag} onChange={(e) => setNewPredLag(Number(e.target.value) || 0)} className="w-16 px-1.5 py-1 rounded border border-slate-300 bg-white font-mono text-xs" />
            <button
              type="button"
              disabled={!newPredId}
              onClick={() => {
                if (!newPredId) return;
                updateTask(
                  editingTask.id,
                  { predecessors: [...editingTask.predecessors, { predecessorId: newPredId, type: newPredType, lagDays: Math.round(newPredLag) }] },
                  'Thêm liên kết tiền nhiệm'
                );
                setNewPredId('');
                setNewPredLag(0);
              }}
              className="px-2.5 py-1 rounded bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-40 font-semibold"
            >
              + {t.addLink}
            </button>
          </div>
        </div>
      )}
      {/* Step 1: Explicit Constraint Conflict Resolution Dialog (never deletes Predecessor or silently overrides!) */}
      {pendingDateConflict && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-300 shadow-xl max-w-lg w-full p-4 space-y-3 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                {pendingDateConflict.kind === 'finish_before_start'
                  ? 'Ngày kết thúc sớm hơn ngày bắt đầu'
                  : 'Phát hiện xung đột ràng buộc với công tác tiền nhiệm'}
              </div>
              <button
                type="button"
                onClick={() => setPendingDateConflict(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
              <div>
                <strong>Công tác bị xung đột:</strong> [{pendingDateConflict.taskCode}] {pendingDateConflict.taskName}
              </div>
              {pendingDateConflict.kind === 'start_before_pred' && (
                <>
                  <div>
                    Ngày bắt đầu bạn nhập:{' '}
                    <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.rawRequestedIso)}</strong>
                    {pendingDateConflict.rawRequestedIso !== pendingDateConflict.requestedIso && (
                      <span className="text-amber-800">
                        {' '}
                        (ngày nghỉ → ngày LV chuẩn hóa:{' '}
                        <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.requestedIso)}</strong>)
                      </span>
                    )}
                  </div>
                  <div>
                    <strong>Quan hệ Predecessor bị vi phạm:</strong>
                    <ul className="mt-0.5 pl-4 list-disc space-y-0.5 text-[10.5px]">
                      {pendingDateConflict.violatedLinks.map((vl, idx) => (
                        <li key={`${vl.code}-${idx}`}>
                          <strong className="font-mono">[{vl.code}]</strong> {vl.name} — liên kết{' '}
                          <strong className="font-mono">
                            {vl.linkType}
                            {vl.lagDays >= 0 ? `+${vl.lagDays}` : vl.lagDays}ng
                          </strong>{' '}
                          ({formatDateDdMmYyyy(vl.predStart)} → {formatDateDdMmYyyy(vl.predFinish)})
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    Ngày bắt đầu sớm nhất hợp lệ theo CPM:{' '}
                    <strong className="font-mono text-teal-900">
                      {formatDateDdMmYyyy(pendingDateConflict.predDrivenEsDate)}
                    </strong>{' '}
                    (bạn nhập sớm hơn <strong>{pendingDateConflict.violationDays}</strong> ngày LV)
                  </div>
                </>
              )}
              {pendingDateConflict.kind === 'finish_before_start' && (
                <>
                  <div>
                    Ngày kết thúc bạn nhập:{' '}
                    <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.rawRequestedFinishIso)}</strong>
                    {pendingDateConflict.rawRequestedFinishIso !== pendingDateConflict.requestedFinishIso && (
                      <span className="text-amber-800">
                        {' '}
                        (→ ngày LV <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.requestedFinishIso)}</strong>)
                      </span>
                    )}{' '}
                    sớm hơn ngày bắt đầu hiện tại{' '}
                    <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.currentStartIso)}</strong>.
                  </div>
                  <div>
                    Thời lượng hiện tại: <strong>{pendingDateConflict.durationDays} ngày LV</strong>. Đề xuất lùi ngày bắt đầu về{' '}
                    <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.shiftedStartIso)}</strong> để giữ nguyên thời lượng.
                  </div>
                </>
              )}
              {pendingDateConflict.kind === 'finish_before_pred' && (
                <>
                  <div>
                    Ngày kết thúc bạn nhập:{' '}
                    <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.rawRequestedFinishIso)}</strong>
                    {pendingDateConflict.rawRequestedFinishIso !== pendingDateConflict.requestedFinishIso && (
                      <span className="text-amber-800">
                        {' '}
                        (→ ngày LV <strong className="font-mono">{formatDateDdMmYyyy(pendingDateConflict.requestedFinishIso)}</strong>)
                      </span>
                    )}
                  </div>
                  <div>
                    <strong>Quan hệ Predecessor bị vi phạm:</strong>
                    <ul className="mt-0.5 pl-4 list-disc space-y-0.5 text-[10.5px]">
                      {pendingDateConflict.violatedLinks.map((vl, idx) => (
                        <li key={`${vl.code}-${idx}`}>
                          <strong className="font-mono">[{vl.code}]</strong> {vl.name} — liên kết{' '}
                          <strong className="font-mono">
                            {vl.linkType}
                            {vl.lagDays >= 0 ? `+${vl.lagDays}` : vl.lagDays}ng
                          </strong>{' '}
                          (KT {formatDateDdMmYyyy(vl.predFinish)})
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    Kết thúc sớm nhất hợp lệ theo CPM:{' '}
                    <strong className="font-mono text-teal-900">
                      {formatDateDdMmYyyy(pendingDateConflict.predDrivenEfDate)}
                    </strong>{' '}
                    (bạn nhập sớm hơn <strong>{pendingDateConflict.violationDays}</strong> ngày LV)
                  </div>
                </>
              )}

              {/* Live Dry-run CPM Impact Preview showing affected tasks before user confirms */}
              {pendingDateConflict.impactedTasks.length > 0 && (
                <div className="pt-1.5 border-t border-amber-300/70">
                  <div className="font-semibold text-[10.5px] text-amber-950 flex flex-wrap items-center justify-between gap-1">
                    <span>
                      Nếu chấp nhận ghim cứng, có <strong>{pendingDateConflict.impactedTasks.length}</strong> công tác bị ảnh hưởng:
                    </span>
                    <span className="font-mono text-[10px]">
                      KT dự án: {formatDateDdMmYyyy(pendingDateConflict.projectFinishBefore)} →{' '}
                      <strong
                        className={
                          pendingDateConflict.projectFinishAfter !== pendingDateConflict.projectFinishBefore
                            ? 'text-rose-700'
                            : 'text-slate-700'
                        }
                      >
                        {formatDateDdMmYyyy(pendingDateConflict.projectFinishAfter)}
                      </strong>
                    </span>
                  </div>
                  <div className="mt-1 max-h-28 overflow-y-auto rounded border border-amber-200 bg-white">
                    <table className="w-full text-[9.5px] border-collapse">
                      <thead className="bg-amber-100/70 text-amber-900 sticky top-0">
                        <tr>
                          <th className="text-left px-1.5 py-0.5">WBS / Công tác</th>
                          <th className="text-center px-1 py-0.5">Vai trò</th>
                          <th className="text-center px-1 py-0.5">Trước</th>
                          <th className="text-center px-1 py-0.5">Sau</th>
                          <th className="text-center px-1 py-0.5">TF</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {pendingDateConflict.impactedTasks.slice(0, 8).map((it) => (
                          <tr key={it.id}>
                            <td className="px-1.5 py-0.5 truncate max-w-[150px]" title={it.name}>
                              <span className="font-mono font-semibold">[{it.code}]</span> {it.name}
                            </td>
                            <td className="text-center px-1 py-0.5">
                              {it.role === 'self' ? (
                                <span className="px-1 rounded bg-amber-100 text-amber-900">Đang sửa</span>
                              ) : it.role === 'predecessor' ? (
                                <span className="px-1 rounded bg-rose-100 text-rose-800">Tiền nhiệm</span>
                              ) : (
                                <span className="px-1 rounded bg-sky-100 text-sky-800">Kế nhiệm</span>
                              )}
                            </td>
                            <td className="text-center px-1 py-0.5 font-mono text-slate-500">
                              {formatDateDdMmYyyy(it.oldStart)}
                            </td>
                            <td className="text-center px-1 py-0.5 font-mono font-semibold text-slate-900">
                              {formatDateDdMmYyyy(it.newStart)}
                            </td>
                            <td
                              className={`text-center px-1 py-0.5 font-mono font-bold ${
                                it.newFloat < 0 ? 'text-rose-700' : 'text-slate-600'
                              }`}
                            >
                              {it.newFloat}d
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {pendingDateConflict.impactedTasks.length > 8 && (
                      <div className="px-1.5 py-0.5 text-[9px] text-slate-500 italic">
                        … và {pendingDateConflict.impactedTasks.length - 8} công tác khác.
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="text-[10.5px] text-amber-800 pt-0.5">
                Hệ thống <strong>không tự ý xóa liên kết Predecessor</strong> và <strong>không âm thầm ghi đè ngày của bạn</strong>. Hãy chọn cách xử lý:
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              {pendingDateConflict.kind === 'start_before_pred' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const c = pendingDateConflict;
                      setPendingDateConflict(null);
                      updateTask(
                        c.taskId,
                        {
                          constraintType: 'SNET',
                          constraintDate: c.requestedIso,
                          constraintStartDate: c.requestedIso,
                          dateSource: 'manual_override',
                        },
                        `Đặt SNET ${formatDateDdMmYyyy(c.requestedIso)} (tôn trọng Predecessor)`,
                        c.source === 'drag'
                      );
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-teal-500 bg-teal-50 hover:bg-teal-100 text-teal-950 font-semibold"
                  >
                    1. Dùng SNET (không sớm hơn) — giữ nguyên Predecessor
                    <div className="text-[10px] font-normal text-teal-800">
                      Lưu mốc SNET {formatDateDdMmYyyy(pendingDateConflict.requestedIso)}, CPM vẫn chạy ngày hợp lệ{' '}
                      {formatDateDdMmYyyy(pendingDateConflict.predDrivenEsDate)}.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const c = pendingDateConflict;
                      setPendingDateConflict(null);
                      updateTask(
                        c.taskId,
                        {
                          constraintType: 'MSO',
                          constraintDate: c.requestedIso,
                          constraintStartDate: undefined,
                          dateSource: 'manual_override',
                        },
                        `Ghim cứng MSO ${formatDateDdMmYyyy(c.requestedIso)} (giữ Predecessor, cảnh báo xung đột)`,
                        c.source === 'drag'
                      );
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-amber-500 bg-amber-50 hover:bg-amber-100 text-amber-950 font-semibold"
                  >
                    2. Ghim cứng MSO (bắt buộc bắt đầu đúng ngày bạn nhập)
                    <div className="text-[10px] font-normal text-amber-800">
                      Giữ ngày {formatDateDdMmYyyy(pendingDateConflict.requestedIso)}, giữ nguyên Predecessor và đánh dấu cảnh báo xung đột / Float âm.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = pendingDateConflict.taskId;
                      setPendingDateConflict(null);
                      setEditingLinkTaskId(id);
                      onSelectTask(id);
                      setInspectorOpen(true);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold"
                  >
                    3. Mở chỉnh sửa liên kết Predecessor / Lag-Lead
                  </button>
                </>
              )}

              {pendingDateConflict.kind === 'finish_before_start' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const c = pendingDateConflict;
                      setPendingDateConflict(null);
                      const comp = cpm.taskMap.get(c.taskId);
                      if (comp) handleEditTaskStartDate(comp, c.shiftedStartIso, 'wbs');
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-teal-500 bg-teal-50 hover:bg-teal-100 text-teal-950 font-semibold"
                  >
                    1. Lùi ngày bắt đầu về {formatDateDdMmYyyy(pendingDateConflict.shiftedStartIso)} (giữ nguyên thời lượng)
                  </button>
                </>
              )}

              {pendingDateConflict.kind === 'finish_before_pred' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const c = pendingDateConflict;
                      setPendingDateConflict(null);
                      updateTask(
                        c.taskId,
                        {
                          constraintType: 'FNLT',
                          constraintDate: c.requestedFinishIso,
                          dateSource: 'manual_override',
                        },
                        `Đặt FNLT ${formatDateDdMmYyyy(c.requestedFinishIso)} (cảnh báo Float âm)`,
                        false
                      );
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-teal-500 bg-teal-50 hover:bg-teal-100 text-teal-950 font-semibold"
                  >
                    1. Đặt hạn chót FNLT (không trễ hơn) — giữ Predecessor &amp; cảnh báo Float âm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const c = pendingDateConflict;
                      setPendingDateConflict(null);
                      updateTask(
                        c.taskId,
                        {
                          constraintType: 'MFO',
                          constraintDate: c.requestedFinishIso,
                          dateSource: 'manual_override',
                        },
                        `Ghim cứng MFO ${formatDateDdMmYyyy(c.requestedFinishIso)} (cảnh báo xung đột)`,
                        false
                      );
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-amber-500 bg-amber-50 hover:bg-amber-100 text-amber-950 font-semibold"
                  >
                    2. Ghim cứng MFO (bắt buộc kết thúc đúng ngày bạn nhập)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const id = pendingDateConflict.taskId;
                      setPendingDateConflict(null);
                      setEditingLinkTaskId(id);
                      onSelectTask(id);
                    }}
                    className="w-full text-left px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold"
                  >
                    3. Mở chỉnh sửa liên kết Predecessor / Lag-Lead
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setPendingDateConflict(null)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
              >
                Hủy (giữ nguyên ngày cũ)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
