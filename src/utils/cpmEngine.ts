import type { CpmLinkType, DistributionCurve, ProjectModel } from '../types/fs';
import type {
  BaselineVersionRecord,
  ComputedScheduleTaskCpm,
  CpmScheduleResult,
  ProjectTimelineConfig,
  ScheduleConstraintConflict,
  ScheduleConstraintType,
  ScheduleDateSource,
  ScheduleGranularity,
  ScheduleTask,
  ScheduleTaskStatus,
  TaskPredecessorLink,
  TaskRiskLevel,
  TimelinePeriodBucket,
  WorkingDaysPerWeek,
} from '../types/schedule';

/** Canonical display formatter across WBS, Inspector, tooltips & Gantt: dd/mm/yyyy */
export function formatDateDdMmYyyy(iso?: string): string {
  if (!iso) return '—';
  const clean = iso.trim().slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3 || parts[0].length !== 4) return iso;
  return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
}

/** Strict calendar parser accepting dd/mm/yyyy (or d/m/yyyy or ISO yyyy-mm-dd) -> ISO YYYY-MM-DD | null */
export function parseDateDdMmYyyy(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let day: number;
  let month: number;
  let year: number;
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const vnMatch = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(s);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (vnMatch) {
    day = Number(vnMatch[1]);
    month = Number(vnMatch[2]);
    year = Number(vnMatch[3]);
  } else {
    return null;
  }
  if (year < 1900 || year > 2199 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return null;
  }
  return formatIsoDate(dt);
}

/** Resolve effective constraint & date provenance with full v5 backwards compatibility */
export function resolveTaskConstraint(task: ScheduleTask): {
  type: ScheduleConstraintType;
  date?: string;
  dateSource: ScheduleDateSource;
} {
  if (task.constraintType === 'ASAP') {
    return { type: 'ASAP', date: undefined, dateSource: 'auto_cpm' };
  }
  if (task.constraintType) {
    const targetDate = task.constraintDate ?? task.constraintStartDate;
    if (targetDate) {
      return {
        type: task.constraintType,
        date: targetDate,
        dateSource: task.dateSource ?? 'manual_override',
      };
    }
    return { type: 'ASAP', date: undefined, dateSource: 'auto_cpm' };
  }
  // Legacy v5 compatibility: constraintStartDate without constraintType behaves as SNET manual override
  if (task.constraintStartDate) {
    return {
      type: 'SNET',
      date: task.constraintStartDate,
      dateSource: task.dateSource ?? 'manual_override',
    };
  }
  return { type: 'ASAP', date: undefined, dateSource: 'auto_cpm' };
}

/** Default Vietnam public holidays sample for convenience (user can edit/add/remove freely) */
export function getDefaultVnHolidays(year: number): string[] {
  return [
    `${year}-01-01`,
    `${year}-04-30`,
    `${year}-05-01`,
    `${year}-09-02`,
    `${year + 1}-01-01`,
    `${year + 1}-04-30`,
    `${year + 1}-05-01`,
    `${year + 1}-09-02`,
  ];
}

export function parseIsoDate(iso: string): Date {
  const parts = iso.split('-').map(Number);
  const y = parts[0] || 2026;
  const m = (parts[1] || 1) - 1;
  const d = parts[2] || 1;
  return new Date(Date.UTC(y, m, d));
}

export function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addCalendarDays(iso: string, days: number): string {
  const dt = parseIsoDate(iso);
  dt.setUTCDate(dt.getUTCDate() + Math.round(days));
  return formatIsoDate(dt);
}

export function calendarDaysBetween(aIso: string, bIso: string): number {
  const ms = parseIsoDate(bIso).getTime() - parseIsoDate(aIso).getTime();
  return Math.round(ms / 86_400_000);
}

export function isWorkingDay(
  date: Date,
  workingDaysPerWeek: WorkingDaysPerWeek,
  holidaySet: Set<string>
): boolean {
  const dow = date.getUTCDay(); // 0=Sun, 6=Sat
  if (workingDaysPerWeek === 5 && (dow === 0 || dow === 6)) return false;
  if (workingDaysPerWeek === 6 && dow === 0) return false;
  return !holidaySet.has(formatIsoDate(date));
}

export function normalizeToWorkingDay(iso: string, config: ProjectTimelineConfig): string {
  const holidaySet = new Set(config.holidays ?? []);
  const dt = parseIsoDate(iso);
  for (let i = 0; i < 30; i++) {
    if (isWorkingDay(dt, config.workingDaysPerWeek, holidaySet)) {
      return formatIsoDate(dt);
    }
    dt.setUTCDate(dt.getUTCDate() + 1);
  }
  return iso;
}

/** Add signed working days relative to a base ISO date (respects 5/6/7 calendar + holidays) */
export function addWorkingDays(baseIso: string, workingDaysDelta: number, config: ProjectTimelineConfig): string {
  const holidaySet = new Set(config.holidays ?? []);
  const dt = parseIsoDate(baseIso);
  let remaining = Math.round(workingDaysDelta);
  if (remaining === 0) return normalizeToWorkingDay(baseIso, config);

  const step = remaining > 0 ? 1 : -1;
  remaining = Math.abs(remaining);
  let guard = 0;
  while (remaining > 0 && guard < 20_000) {
    dt.setUTCDate(dt.getUTCDate() + step);
    if (isWorkingDay(dt, config.workingDaysPerWeek, holidaySet)) {
      remaining--;
    }
    guard++;
  }
  return formatIsoDate(dt);
}

/** Count signed working day offset from baseIso to targetIso */
export function workingDaysOffset(baseIso: string, targetIso: string, config: ProjectTimelineConfig): number {
  const holidaySet = new Set(config.holidays ?? []);
  const a = parseIsoDate(baseIso);
  const b = parseIsoDate(targetIso);
  if (a.getTime() === b.getTime()) return 0;

  const forward = b.getTime() > a.getTime();
  const step = forward ? 1 : -1;
  const cur = new Date(a.getTime());
  let count = 0;
  let guard = 0;
  while (guard < 20_000) {
    if (forward && cur.getTime() >= b.getTime()) break;
    if (!forward && cur.getTime() <= b.getTime()) break;
    cur.setUTCDate(cur.getUTCDate() + step);
    if (isWorkingDay(cur, config.workingDaysPerWeek, holidaySet)) {
      count += step;
    }
    guard++;
  }
  return count;
}

/** Count working days inside inclusive range [startIso, endIso] */
export function countWorkingDaysInclusive(
  startIso: string,
  endIso: string,
  config: ProjectTimelineConfig
): number {
  const holidaySet = new Set(config.holidays ?? []);
  const cur = parseIsoDate(startIso);
  const end = parseIsoDate(endIso);
  let count = 0;
  let guard = 0;
  while (cur.getTime() <= end.getTime() && guard < 10_000) {
    if (isWorkingDay(cur, config.workingDaysPerWeek, holidaySet)) count++;
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return count;
}

/** Default ProjectTimelineConfig derived from model.startYear & model.startQuarter */
export function getDefaultTimelineConfig(model: ProjectModel): ProjectTimelineConfig {
  const startMonth = Math.max(1, Math.min(12, ((model.startQuarter || 1) - 1) * 3 + 1));
  const y = model.startYear || 2026;
  const projectStartDate = `${y}-${String(startMonth).padStart(2, '0')}-01`;
  const dataDate = addCalendarDays(projectStartDate, 120);
  return {
    projectStartDate,
    dataDate,
    workingDaysPerWeek: 6,
    holidays: getDefaultVnHolidays(y),
  };
}

/** Generate standard 8-phase real estate Master Schedule WBS + Milestones linked to model.costItems */
export function generateDefaultMasterSchedule(
  model: ProjectModel,
  timelineConfig?: ProjectTimelineConfig
): ScheduleTask[] {
  const cfg = timelineConfig ?? model.timelineConfig ?? getDefaultTimelineConfig(model);
  const baseStart = normalizeToWorkingDay(cfg.projectStartDate, cfg);

  const byGroup = (group: string) => model.costItems.filter((c) => c.group === group).map((c) => c.id);
  const landIds = byGroup('land');
  const xdIds = byGroup('construction');
  const tbIds = byGroup('equipment');
  const qldaIds = byGroup('qlda');
  const tvIds = byGroup('consulting');
  const otherIds = byGroup('other');

  // Split construction items heuristically across foundation/body/finishing/mep if multiple exist
  const xdSub = xdIds[0] ? [xdIds[0]] : [];
  const xdBody = xdIds.length > 1 ? xdIds.slice(1, Math.max(2, Math.ceil(xdIds.length / 2))) : xdIds;
  const xdFinish = xdIds.length > 2 ? xdIds.slice(Math.ceil(xdIds.length / 2)) : [];

  const taskDefs: ScheduleTask[] = [
    // 1. Khởi tạo & Chủ trương
    {
      id: 'wbs-1', wbsCode: '1', level: 1, name: 'Khởi tạo & Chủ trương đầu tư', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'ascending', linkedCostItemIds: [], phaseId: 'prep',
    },
    {
      id: 't-1-1', wbsCode: '1.1', parentId: 'wbs-1', level: 2, name: 'Khảo sát địa chất, địa hình & Lập Pre-FS/FS', taskType: 'task',
      durationDays: 75, predecessors: [], actualProgressPct: 100, accrualCurve: 'bell', weight: 1,
      linkedCostItemIds: tvIds.slice(0, 2), phaseId: 'prep',
    },
    {
      id: 'ms-1', wbsCode: '1.2', parentId: 'wbs-1', level: 2, name: 'MS-01: Chấp thuận chủ trương đầu tư', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-1-1', type: 'FS', lagDays: 5 }],
      actualProgressPct: 100, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'prep', isStandardMilestone: true,
    },

    // 2. Quy hoạch & Pháp lý đất đai
    {
      id: 'wbs-2', wbsCode: '2', level: 1, name: 'Quy hoạch 1/500 & Thủ tục đất đai', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'descending', linkedCostItemIds: [], phaseId: 'prep',
    },
    {
      id: 't-2-1', wbsCode: '2.1', parentId: 'wbs-2', level: 2, name: 'Lập & Phê duyệt QH chi tiết 1/500', taskType: 'task',
      durationDays: 65, predecessors: [{ predecessorId: 'ms-1', type: 'FS', lagDays: 0 }],
      actualProgressPct: 60, accrualCurve: 'ascending', weight: 1, linkedCostItemIds: [], phaseId: 'prep',
    },
    {
      id: 'ms-2', wbsCode: '2.2', parentId: 'wbs-2', level: 2, name: 'MS-02: Phê duyệt QH 1/500', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-2-1', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'prep', isStandardMilestone: true,
    },
    {
      id: 't-2-2', wbsCode: '2.3', parentId: 'wbs-2', level: 2, name: 'Bồi thường, GPMB & Nghĩa vụ tiền đất', taskType: 'task',
      durationDays: 100, predecessors: [{ predecessorId: 'ms-2', type: 'SS', lagDays: -15 }],
      actualProgressPct: 25, accrualCurve: 'descending', weight: 2, linkedCostItemIds: landIds, phaseId: 'prep',
    },
    {
      id: 'ms-3', wbsCode: '2.4', parentId: 'wbs-2', level: 2, name: 'MS-03: Giao đất / Hoàn thành tiền đất', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-2-2', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'prep', isStandardMilestone: true,
    },

    // 3. Thiết kế & Cấp phép xây dựng
    {
      id: 'wbs-3', wbsCode: '3', level: 1, name: 'Thiết kế kỹ thuật, PCCC & GPXD', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'ascending', linkedCostItemIds: [], phaseId: 'prep',
    },
    {
      id: 't-3-1', wbsCode: '3.1', parentId: 'wbs-3', level: 2, name: 'Thiết kế TKCS/TKKT, Thẩm duyệt PCCC & ĐTM', taskType: 'task',
      durationDays: 90, predecessors: [{ predecessorId: 'ms-2', type: 'FS', lagDays: 0 }],
      actualProgressPct: 10, accrualCurve: 'bell', weight: 2,
      linkedCostItemIds: tvIds.slice(2), phaseId: 'prep',
    },
    {
      id: 'ms-4', wbsCode: '3.2', parentId: 'wbs-3', level: 2, name: 'MS-04: Cấp Giấy phép xây dựng (GPXD)', taskType: 'milestone',
      durationDays: 0,
      predecessors: [
        { predecessorId: 't-3-1', type: 'FS', lagDays: 0 },
        { predecessorId: 'ms-3', type: 'FS', lagDays: 0 },
      ],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'prep', isStandardMilestone: true,
    },

    // 4. Thi công xây dựng
    {
      id: 'wbs-4', wbsCode: '4', level: 1, name: 'Thi công Xây dựng & Hạ tầng', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'bell', linkedCostItemIds: [], phaseId: 'exec',
    },
    {
      id: 'ms-5', wbsCode: '4.1', parentId: 'wbs-4', level: 2, name: 'MS-05: Khởi công công trình', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 'ms-4', type: 'FS', lagDays: 5 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'exec', isStandardMilestone: true,
    },
    {
      id: 't-4-1', wbsCode: '4.2', parentId: 'wbs-4', level: 2, name: 'Cọc, Tường vây, Đào đất & Kết cấu tầng hầm', taskType: 'task',
      durationDays: 140, predecessors: [{ predecessorId: 'ms-5', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'bell', weight: 2, linkedCostItemIds: xdSub, phaseId: 'exec',
    },
    {
      id: 't-4-2', wbsCode: '4.3', parentId: 'wbs-4', level: 2, name: 'Kết cấu phần thân (Khối đế + Tháp)', taskType: 'task',
      durationDays: 220, predecessors: [{ predecessorId: 't-4-1', type: 'FS', lagDays: -15 }],
      actualProgressPct: 0, accrualCurve: 'bell', weight: 4, linkedCostItemIds: xdBody, phaseId: 'exec',
    },
    {
      id: 'ms-6', wbsCode: '4.4', parentId: 'wbs-4', level: 2, name: 'MS-06: Cất nóc (Topping Out)', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-4-2', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'exec', isStandardMilestone: true,
    },
    {
      id: 't-4-3', wbsCode: '4.5', parentId: 'wbs-4', level: 2, name: 'Hoàn thiện kiến trúc, mặt dựng & cảnh quan', taskType: 'task',
      durationDays: 170, predecessors: [{ predecessorId: 't-4-2', type: 'SS', lagDays: 75 }],
      actualProgressPct: 0, accrualCurve: 'bell', weight: 3, linkedCostItemIds: xdFinish, phaseId: 'exec',
    },

    // 5. Thiết bị & MEP
    {
      id: 'wbs-5', wbsCode: '5', level: 1, name: 'Cung cấp & Lắp đặt Thiết bị / MEP', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'ascending', linkedCostItemIds: [], phaseId: 'exec',
    },
    {
      id: 't-5-1', wbsCode: '5.1', parentId: 'wbs-5', level: 2, name: 'Mua sắm & Lắp đặt Cơ điện (MEP), Thang máy, PCCC', taskType: 'task',
      durationDays: 190,
      predecessors: [{ predecessorId: 't-4-2', type: 'FF', lagDays: 60 }],
      actualProgressPct: 0, accrualCurve: 'ascending', weight: 2, linkedCostItemIds: tbIds, phaseId: 'exec',
    },

    // 6. Quản lý dự án & Chi phí khác
    {
      id: 'wbs-6', wbsCode: '6', level: 1, name: 'QLDA, Tư vấn giám sát & Chi phí khác', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'bell', linkedCostItemIds: [], phaseId: 'exec',
    },
    {
      id: 't-6-1', wbsCode: '6.1', parentId: 'wbs-6', level: 2, name: 'Ban QLDA & Giám sát xuyên suốt', taskType: 'task',
      durationDays: 420, predecessors: [{ predecessorId: 'ms-5', type: 'SS', lagDays: -20 }],
      actualProgressPct: 0, accrualCurve: 'bell', weight: 1, linkedCostItemIds: [...qldaIds, ...otherIds], phaseId: 'exec',
    },

    // 7. Bán hàng & Bàn giao
    {
      id: 'wbs-7', wbsCode: '7', level: 1, name: 'Kinh doanh, Nghiệm thu & Bàn giao', taskType: 'summary',
      durationDays: 0, predecessors: [], actualProgressPct: 0, accrualCurve: 'ascending', linkedCostItemIds: [], phaseId: 'handover',
    },
    {
      id: 'ms-7', wbsCode: '7.1', parentId: 'wbs-7', level: 2, name: 'MS-07: Đủ điều kiện bán hàng', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-4-1', type: 'FS', lagDays: 10 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'exec', isStandardMilestone: true,
    },
    {
      id: 't-7-1', wbsCode: '7.2', parentId: 'wbs-7', level: 2, name: 'Nghiệm thu PCCC, Chạy thử & Bàn giao KH', taskType: 'task',
      durationDays: 60,
      predecessors: [
        { predecessorId: 't-4-3', type: 'FS', lagDays: 0 },
        { predecessorId: 't-5-1', type: 'FS', lagDays: 0 },
      ],
      actualProgressPct: 0, accrualCurve: 'ascending', weight: 1, linkedCostItemIds: [], phaseId: 'handover',
    },
    {
      id: 'ms-8', wbsCode: '7.3', parentId: 'wbs-7', level: 2, name: 'MS-08: Nghiệm thu đưa vào sử dụng', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-7-1', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'handover', isStandardMilestone: true,
    },
    {
      id: 't-7-2', wbsCode: '7.4', parentId: 'wbs-7', level: 2, name: 'Quyết toán vốn đầu tư & Cấp sổ hồng', taskType: 'task',
      durationDays: 65, predecessors: [{ predecessorId: 'ms-8', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'descending', weight: 1, linkedCostItemIds: [], phaseId: 'ops',
    },
    {
      id: 'ms-9', wbsCode: '7.5', parentId: 'wbs-7', level: 2, name: 'MS-09: Quyết toán & Kết thúc dự án', taskType: 'milestone',
      durationDays: 0, predecessors: [{ predecessorId: 't-7-2', type: 'FS', lagDays: 0 }],
      actualProgressPct: 0, accrualCurve: 'even', linkedCostItemIds: [], phaseId: 'ops', isStandardMilestone: true,
    },
  ];

  // Auto-ensure every CostItem is linked to at least one task so reconciliation = 100%!
  const linkedSet = new Set(taskDefs.flatMap((t) => t.linkedCostItemIds));
  const unlinked = model.costItems.filter((c) => !linkedSet.has(c.id)).map((c) => c.id);
  if (unlinked.length > 0) {
    const fallbackTask = taskDefs.find((t) => t.id === 't-4-2') ?? taskDefs.find((t) => t.taskType === 'task');
    if (fallbackTask) {
      fallbackTask.linkedCostItemIds = [...fallbackTask.linkedCostItemIds, ...unlinked];
    }
  }

  // Stamp initial baseline dates from the computed CPM run
  const cpm = computeCpmSchedule(taskDefs, { ...cfg, projectStartDate: baseStart });
  return taskDefs.map((t) => {
    const c = cpm.taskMap.get(t.id);
    return {
      ...t,
      baselineStartDate: c?.esDate,
      baselineFinishDate: c?.efDate,
    };
  });
}

/**
 * PURE MATHEMATICAL CPM ENGINE (Forward Pass + Backward Pass + Total Float + Free Float + Critical Path).
 * NO heuristics, NO approximations — strict graph-theoretic CPM supporting FS/SS/FF/SF + Lag/Lead (+/-).
 */
export function computeCpmSchedule(
  tasks: ScheduleTask[],
  config: ProjectTimelineConfig
): CpmScheduleResult {
  const baseStart = normalizeToWorkingDay(config.projectStartDate, config);
  const byId = new Map<string, ScheduleTask>(tasks.map((t) => [t.id, t]));
  const leafTasks = tasks.filter((t) => t.taskType !== 'summary');
  const leafIds = new Set(leafTasks.map((t) => t.id));

  // Build adjacency graph strictly among non-summary tasks
  const successors = new Map<string, Array<{ to: string; type: string; lag: number }>>();
  const predecessors = new Map<string, Array<{ from: string; type: string; lag: number }>>();
  const inDegree = new Map<string, number>();

  for (const t of leafTasks) {
    successors.set(t.id, []);
    predecessors.set(t.id, []);
    inDegree.set(t.id, 0);
  }

  for (const t of leafTasks) {
    for (const link of t.predecessors ?? []) {
      if (!leafIds.has(link.predecessorId) || link.predecessorId === t.id) continue;
      successors.get(link.predecessorId)!.push({ to: t.id, type: link.type, lag: Math.round(link.lagDays || 0) });
      predecessors.get(t.id)!.push({ from: link.predecessorId, type: link.type, lag: Math.round(link.lagDays || 0) });
      inDegree.set(t.id, (inDegree.get(t.id) ?? 0) + 1);
    }
  }

  // Topological sort (Kahn's algorithm) with explicit cycle detection
  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }
  const topo: string[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topo.push(id);
    for (const edge of successors.get(id) ?? []) {
      const nextDeg = (inDegree.get(edge.to) ?? 1) - 1;
      inDegree.set(edge.to, nextDeg);
      if (nextDeg === 0) queue.push(edge.to);
    }
  }

  const cycleTaskIds = leafTasks.filter((t) => !topo.includes(t.id)).map((t) => t.id);
  const cycleSet = new Set(cycleTaskIds);
  const orderForPass = [...topo, ...cycleTaskIds];

  // Forward Pass: compute ES & EF in working days
  const esMap = new Map<string, number>();
  const efMap = new Map<string, number>();
  const durMap = new Map<string, number>();

  const predEsMap = new Map<string, number>();
  const predEfMap = new Map<string, number>();
  const predCodesByTask = new Map<string, string[]>();
  const constraintMetaMap = new Map<
    string,
    {
      type: ScheduleConstraintType;
      date?: string;
      dateSource: ScheduleDateSource;
      rawOffset?: number;
    }
  >();

  for (const id of orderForPass) {
    const t = byId.get(id)!;
    const dur = t.taskType === 'milestone' ? 0 : Math.max(1, Math.round(t.durationDays || 1));
    durMap.set(id, dur);

    // 1. Pure predecessor-driven earliest start (ignoring task's own constraint)
    let predEs = 0;
    const drivingCodes: string[] = [];
    for (const pred of predecessors.get(id) ?? []) {
      if (!esMap.has(pred.from)) continue;
      const pEs = esMap.get(pred.from)!;
      const pEf = efMap.get(pred.from)!;
      let req = 0;
      if (pred.type === 'FS') req = pEf + pred.lag;
      else if (pred.type === 'SS') req = pEs + pred.lag;
      else if (pred.type === 'FF') req = pEf + pred.lag - dur;
      else if (pred.type === 'SF') req = pEs + pred.lag - dur;
      if (req > predEs) {
        predEs = req;
        drivingCodes.length = 0;
        const pTask = byId.get(pred.from);
        if (pTask) drivingCodes.push(pTask.wbsCode);
      } else if (req === predEs && req > 0) {
        const pTask = byId.get(pred.from);
        if (pTask && !drivingCodes.includes(pTask.wbsCode)) drivingCodes.push(pTask.wbsCode);
      }
    }
    predEs = Math.max(0, predEs);
    predEsMap.set(id, predEs);
    predEfMap.set(id, predEs + dur);
    predCodesByTask.set(id, drivingCodes);

    // 2. Apply task scheduling constraint (explicit distinction between SNET vs MSO vs FNLT vs MFO)
    const rc = resolveTaskConstraint(t);
    const rawOffset = rc.date ? workingDaysOffset(baseStart, rc.date, config) : undefined;
    constraintMetaMap.set(id, { ...rc, rawOffset });

    let es = predEs;
    if (rc.date && rawOffset !== undefined) {
      if (rc.type === 'SNET') {
        // Start No Earlier Than: lower bound only, never overrides later predecessor
        es = Math.max(predEs, rawOffset);
      } else if (rc.type === 'MSO') {
        // Must Start On: hard-pinned start date (conflicts flagged instead of silently overridden)
        es = Math.max(0, rawOffset);
      } else if (rc.type === 'MFO') {
        // Must Finish On: hard-pinned finish date (conflicts flagged if predecessors push past it)
        const targetEf = dur === 0 ? rawOffset : rawOffset + 1;
        es = Math.max(0, targetEf - dur);
      }
      // FNLT does not restrict Forward Pass ES/EF — it caps Backward Pass LF (producing negative float on overrun)
    }

    es = Math.max(0, es);
    esMap.set(id, es);
    efMap.set(id, es + dur);
  }

  const projectFinishDay = Math.max(0, ...Array.from(efMap.values()));

  // Backward Pass: compute LS & LF in working days (preserving signed negative float for constraint violations)
  const lsMap = new Map<string, number>();
  const lfMap = new Map<string, number>();

  for (let i = orderForPass.length - 1; i >= 0; i--) {
    const id = orderForPass[i];
    const dur = durMap.get(id) ?? 0;
    let lf = projectFinishDay;

    for (const edge of successors.get(id) ?? []) {
      if (!lsMap.has(edge.to)) continue;
      const sLs = lsMap.get(edge.to)!;
      const sLf = lfMap.get(edge.to)!;
      if (edge.type === 'FS') lf = Math.min(lf, sLs - edge.lag);
      else if (edge.type === 'SS') lf = Math.min(lf, sLs - edge.lag + dur);
      else if (edge.type === 'FF') lf = Math.min(lf, sLf - edge.lag);
      else if (edge.type === 'SF') lf = Math.min(lf, sLf - edge.lag + dur);
    }

    const cm = constraintMetaMap.get(id);
    if (cm && cm.date && cm.rawOffset !== undefined) {
      if (cm.type === 'FNLT' || cm.type === 'MFO') {
        const capLf = dur === 0 ? cm.rawOffset : cm.rawOffset + 1;
        lf = Math.min(lf, capLf);
      } else if (cm.type === 'MSO') {
        lf = Math.min(lf, cm.rawOffset + dur);
      }
    }

    lfMap.set(id, lf);
    lsMap.set(id, lf - dur);
  }

  // Helper to convert working-day offset into calendar ISO date
  const offsetToStartIso = (dayOffset: number) =>
    dayOffset === 0 ? baseStart : addWorkingDays(baseStart, dayOffset, config);
  const offsetToFinishIso = (esDay: number, dur: number) =>
    dur === 0 ? offsetToStartIso(esDay) : addWorkingDays(baseStart, Math.max(0, esDay + dur - 1), config);

  // Resolve active immutable baseline snapshot (if any)
  const baselineVersions = config.baselineVersions ?? [];
  const activeBaseline =
    (config.activeBaselineId
      ? baselineVersions.find((b) => b.id === config.activeBaselineId)
      : baselineVersions[baselineVersions.length - 1]) ?? null;

  // Helper to resolve baseline start/finish (immutable snapshot takes priority over legacy field)
  const resolveBaselineDates = (t: ScheduleTask): { start?: string; finish?: string; dur?: number } => {
    const snap = activeBaseline?.taskSnapshots?.[t.id];
    if (snap) return { start: snap.startDate, finish: snap.finishDate, dur: snap.durationDays };
    return { start: t.baselineStartDate, finish: t.baselineFinishDate, dur: undefined };
  };

  // Build leaf computed map
  const taskMap = new Map<string, ComputedScheduleTaskCpm>();
  for (const t of leafTasks) {
    const dur = durMap.get(t.id) ?? 0;
    const es = esMap.get(t.id) ?? 0;
    const ef = efMap.get(t.id) ?? 0;
    const ls = lsMap.get(t.id) ?? 0;
    const lf = lfMap.get(t.id) ?? 0;
    const totalFloat = ls - es;

    // Free Float = minimum slack across all outgoing links (or PF - EF if terminal)
    const outs = successors.get(t.id) ?? [];
    let freeFloat = projectFinishDay - ef;
    for (const edge of outs) {
      if (!esMap.has(edge.to)) continue;
      const sEs = esMap.get(edge.to)!;
      const sEf = efMap.get(edge.to)!;
      let slack = projectFinishDay - ef;
      if (edge.type === 'FS') slack = sEs - (ef + edge.lag);
      else if (edge.type === 'SS') slack = sEs - (es + edge.lag);
      else if (edge.type === 'FF') slack = sEf - (ef + edge.lag);
      else if (edge.type === 'SF') slack = sEf - (es + edge.lag);
      freeFloat = Math.min(freeFloat, slack);
    }
    freeFloat = Math.max(0, freeFloat);

    const esDate = offsetToStartIso(es);
    const efDate = offsetToFinishIso(es, dur);
    const lsDate = offsetToStartIso(ls);
    const lfDate = offsetToFinishIso(ls, dur);
    const pct = Math.max(0, Math.min(100, t.actualProgressPct || 0));
    const remainingDurationDays = t.taskType === 'milestone' ? 0 : Math.max(0, Math.round(dur * (1 - pct / 100)));

    // Forecast dates (never mutates baseline or actual!)
    const forecastStartDate = t.forecastStartDate ?? t.actualStartDate ?? esDate;
    let forecastFinishDate = t.forecastFinishDate ?? t.actualFinishDate ?? efDate;
    if (!t.actualFinishDate && pct < 100 && t.taskType === 'task' && config.dataDate > esDate) {
      const remFinish = addWorkingDays(config.dataDate, Math.max(0, remainingDurationDays - 1), config);
      if (remFinish > forecastFinishDate) forecastFinishDate = remFinish;
    }

    const baseDates = resolveBaselineDates(t);
    const varianceVsBaselineDays =
      baseDates.finish ? workingDaysOffset(baseDates.finish, forecastFinishDate, config) : null;

    // Auto status classification (respects explicit on_hold override when not 100% done)
    const isPastDataDateUnfinished = config.dataDate > efDate && pct < 100;
    let status: ScheduleTaskStatus;
    if (pct >= 100 || t.actualFinishDate) status = 'completed';
    else if (t.statusOverride === 'on_hold') status = 'on_hold';
    else if (t.statusOverride === 'delayed' || isPastDataDateUnfinished || (varianceVsBaselineDays !== null && varianceVsBaselineDays > 3)) {
      status = 'delayed';
    } else if (pct > 0 || t.actualStartDate) {
      status = 'in_progress';
    } else {
      status = 'not_started';
    }

    const delayReasons: string[] = [];
    const alerts: string[] = [];
    const isCrit = !cycleSet.has(t.id) && totalFloat <= 0;

    if (cycleSet.has(t.id)) {
      delayReasons.push('Vòng lặp phụ thuộc (Cycle) — CPM không xác định chính xác');
      alerts.push('Cycle');
    }
    if (isPastDataDateUnfinished) {
      const ovDays = Math.max(1, workingDaysOffset(efDate, config.dataDate, config));
      delayReasons.push(`Quá hạn so với Data Date (${formatDateDdMmYyyy(config.dataDate)}) ${ovDays} ngày LV nhưng mới đạt ${pct}%`);
      alerts.push(`Quá hạn ${ovDays}ng`);
    }
    if (varianceVsBaselineDays !== null && varianceVsBaselineDays > 0) {
      delayReasons.push(
        `Trượt ${varianceVsBaselineDays} ngày LV so với ${activeBaseline?.code ?? 'Baseline'} (${formatDateDdMmYyyy(baseDates.finish)})`
      );
      if (isCrit) {
        delayReasons.push('Nằm trên Đường găng (Critical Path) — trực tiếp làm chậm ngày hoàn thành dự án');
        alerts.push(`Găng +${varianceVsBaselineDays}ng`);
      } else {
        alerts.push(`Trễ BL +${varianceVsBaselineDays}ng`);
      }
    }
    if (baseDates.dur !== undefined && remainingDurationDays > baseDates.dur && pct > 0) {
      delayReasons.push(`Thời lượng còn lại (${remainingDurationDays}ng) vượt Baseline gốc (${baseDates.dur}ng)`);
    }
    if (t.taskType === 'task' && pct > 0 && pct < 100 && esDate <= config.dataDate && config.dataDate <= efDate) {
      const spanCal = Math.max(1, calendarDaysBetween(esDate, efDate) + 1);
      const elapsedCal = Math.max(0, calendarDaysBetween(esDate, config.dataDate) + 1);
      const plannedPctNow = Math.min(100, (elapsedCal / spanCal) * 100);
      if (plannedPctNow - pct > 15) {
        delayReasons.push(`Tiến độ thực tế (${pct}%) chậm ${(plannedPctNow - pct).toFixed(0)}% so với kế hoạch tại Data Date`);
        if (status !== 'delayed' && status !== 'on_hold') status = 'delayed';
        alerts.push(`Hụt ${(plannedPctNow - pct).toFixed(0)}%`);
      }
    }

    // Step 1: Detect explicit constraint conflicts without deleting predecessors or overwriting manual dates
    const cm = constraintMetaMap.get(t.id) ?? {
      type: 'ASAP' as ScheduleConstraintType,
      date: undefined,
      dateSource: 'auto_cpm' as ScheduleDateSource,
      rawOffset: undefined,
    };
    const pEs = predEsMap.get(t.id) ?? 0;
    const pEf = predEfMap.get(t.id) ?? dur;
    const predDrivenEsDate = offsetToStartIso(pEs);
    const predDrivenEfDate = offsetToFinishIso(pEs, dur);
    const conflictingPredCodes = predCodesByTask.get(t.id) ?? [];
    let constraintConflict: ScheduleConstraintConflict | null = null;

    if (cm.date && cm.rawOffset !== undefined) {
      if (cm.rawOffset < 0 && (cm.type === 'SNET' || cm.type === 'MSO')) {
        const viol = Math.abs(cm.rawOffset);
        constraintConflict = {
          taskId: t.id,
          taskWbsCode: t.wbsCode,
          constraintType: cm.type,
          constraintDate: cm.date,
          kind: 'before_project_start',
          earliestValidByPredDate: baseStart,
          earliestFinishByPredDate: offsetToFinishIso(0, dur),
          violationDays: viol,
          conflictingPredCodes: [],
          message: `Ràng buộc ${cm.type} (${formatDateDdMmYyyy(cm.date)}) trước Project Start (${formatDateDdMmYyyy(baseStart)}) ${viol} ngày LV.`,
        };
      } else if (cm.type === 'MSO' && cm.rawOffset < pEs) {
        const viol = pEs - cm.rawOffset;
        constraintConflict = {
          taskId: t.id,
          taskWbsCode: t.wbsCode,
          constraintType: 'MSO',
          constraintDate: cm.date,
          kind: 'pred_pushes_after_mso',
          earliestValidByPredDate: predDrivenEsDate,
          earliestFinishByPredDate: predDrivenEfDate,
          violationDays: viol,
          conflictingPredCodes,
          message: `Xung đột MSO: ghim bắt đầu ${formatDateDdMmYyyy(cm.date)} sớm hơn tiền nhiệm${conflictingPredCodes.length ? ` (${conflictingPredCodes.join(', ')})` : ''} ${viol} ngày LV (sớm nhất hợp lệ: ${formatDateDdMmYyyy(predDrivenEsDate)}).`,
        };
      } else if (cm.type === 'FNLT') {
        const capLf = dur === 0 ? cm.rawOffset : cm.rawOffset + 1;
        if (pEf > capLf) {
          const viol = pEf - capLf;
          constraintConflict = {
            taskId: t.id,
            taskWbsCode: t.wbsCode,
            constraintType: 'FNLT',
            constraintDate: cm.date,
            kind: 'pred_pushes_after_fnlt',
            earliestValidByPredDate: predDrivenEsDate,
            earliestFinishByPredDate: predDrivenEfDate,
            violationDays: viol,
            conflictingPredCodes,
            message: `Xung đột FNLT: kết thúc dự kiến (${formatDateDdMmYyyy(predDrivenEfDate)}) vượt hạn chót ${formatDateDdMmYyyy(cm.date)} ${viol} ngày LV (Float âm ${totalFloat}ng).`,
          };
        }
      } else if (cm.type === 'MFO') {
        const capLf = dur === 0 ? cm.rawOffset : cm.rawOffset + 1;
        if (pEf > capLf) {
          const viol = pEf - capLf;
          constraintConflict = {
            taskId: t.id,
            taskWbsCode: t.wbsCode,
            constraintType: 'MFO',
            constraintDate: cm.date,
            kind: 'pred_pushes_after_mfo',
            earliestValidByPredDate: predDrivenEsDate,
            earliestFinishByPredDate: predDrivenEfDate,
            violationDays: viol,
            conflictingPredCodes,
            message: `Xung đột MFO: ghim kết thúc ${formatDateDdMmYyyy(cm.date)} sớm hơn tiền nhiệm${conflictingPredCodes.length ? ` (${conflictingPredCodes.join(', ')})` : ''} yêu cầu (${formatDateDdMmYyyy(predDrivenEfDate)}) ${viol} ngày LV.`,
          };
        }
      } else if (cm.type === 'SNET' && cm.rawOffset < pEs) {
        const viol = pEs - cm.rawOffset;
        constraintConflict = {
          taskId: t.id,
          taskWbsCode: t.wbsCode,
          constraintType: 'SNET',
          constraintDate: cm.date,
          kind: 'snet_earlier_than_pred',
          earliestValidByPredDate: predDrivenEsDate,
          earliestFinishByPredDate: predDrivenEfDate,
          violationDays: viol,
          conflictingPredCodes,
          message: `Lưu ý SNET: ngày ${formatDateDdMmYyyy(cm.date)} sớm hơn tiền nhiệm${conflictingPredCodes.length ? ` (${conflictingPredCodes.join(', ')})` : ''} — CPM đang giữ ngày sớm nhất hợp lệ ${formatDateDdMmYyyy(predDrivenEsDate)}.`,
        };
      }
    }

    if (constraintConflict) {
      delayReasons.push(constraintConflict.message);
      if (constraintConflict.kind !== 'snet_earlier_than_pred') {
        alerts.push(`Xung đột ${constraintConflict.constraintType}`);
      }
    }

    const computedRisk: TaskRiskLevel =
      t.riskLevel ??
      (cycleSet.has(t.id) || (constraintConflict && constraintConflict.kind !== 'snet_earlier_than_pred') || (status === 'delayed' && isCrit)
        ? 'critical'
        : status === 'delayed' || (isCrit && (varianceVsBaselineDays ?? 0) > 0)
        ? 'high'
        : isCrit && pct < 100
        ? 'medium'
        : 'low');

    taskMap.set(t.id, {
      task: t,
      esDay: es,
      efDay: ef,
      lsDay: ls,
      lfDay: lf,
      durationDays: dur,
      totalFloatDays: totalFloat,
      freeFloatDays: freeFloat,
      isCritical: isCrit,
      esDate,
      efDate,
      lsDate,
      lfDate,
      effectiveProgressPct: pct,
      hasCycleError: cycleSet.has(t.id),
      isSummary: false,
      isMilestone: t.taskType === 'milestone',
      remainingDurationDays,
      forecastStartDate,
      forecastFinishDate,
      baselineStartDate: baseDates.start,
      baselineFinishDate: baseDates.finish,
      status,
      riskLevel: computedRisk,
      varianceVsBaselineDays,
      delayReasons,
      alerts,
      linkedBlockIds: t.linkedBlockIds ?? [],
      effectiveConstraintType: cm.type,
      effectiveConstraintDate: cm.date,
      dateSource: cm.dateSource,
      predDrivenEsDate,
      predDrivenEfDate,
      constraintConflict,
    });
  }

  // Second pass: propagate predecessor delay root causes into successor diagnostics
  for (const t of leafTasks) {
    const comp = taskMap.get(t.id);
    if (!comp) continue;
    const delayedPreds = (t.predecessors ?? [])
      .map((p) => taskMap.get(p.predecessorId))
      .filter((p): p is ComputedScheduleTaskCpm => Boolean(p && (p.status === 'delayed' || (p.varianceVsBaselineDays ?? 0) > 0)));
    if (delayedPreds.length > 0 && comp.status !== 'completed') {
      const predNames = delayedPreds.map((p) => `${p.task.wbsCode} (${p.varianceVsBaselineDays ? `+${p.varianceVsBaselineDays}ng` : 'trễ'})`).join(', ');
      comp.delayReasons.push(`Ảnh hưởng từ công việc tiền nhiệm chậm: ${predNames}`);
      if (comp.alerts.length === 0) comp.alerts.push('Chờ TN trễ');
    }
  }

  // Bottom-up WBS Summary Roll-up (preserve exact user task ordering)
  const childrenByParent = new Map<string, ScheduleTask[]>();
  for (const t of tasks) {
    if (!t.parentId) continue;
    const arr = childrenByParent.get(t.parentId) ?? [];
    arr.push(t);
    childrenByParent.set(t.parentId, arr);
  }

  const resolveSummary = (sTask: ScheduleTask, visited = new Set<string>()): ComputedScheduleTaskCpm => {
    if (taskMap.has(sTask.id)) return taskMap.get(sTask.id)!;
    if (visited.has(sTask.id)) {
      return {
        task: sTask, esDay: 0, efDay: 0, lsDay: 0, lfDay: 0, durationDays: 0,
        totalFloatDays: 0, freeFloatDays: 0, isCritical: false,
        esDate: baseStart, efDate: baseStart, lsDate: baseStart, lfDate: baseStart,
        effectiveProgressPct: 0, hasCycleError: true, isSummary: true, isMilestone: false,
        remainingDurationDays: 0, forecastStartDate: baseStart, forecastFinishDate: baseStart,
        status: 'delayed', riskLevel: 'critical', varianceVsBaselineDays: null,
        delayReasons: ['Cycle detected'], alerts: ['Cycle'], linkedBlockIds: [],
        effectiveConstraintType: 'ASAP', dateSource: 'auto_cpm',
        predDrivenEsDate: baseStart, predDrivenEfDate: baseStart, constraintConflict: null,
      };
    }
    visited.add(sTask.id);
    const kids = (childrenByParent.get(sTask.id) ?? []).map((k) =>
      k.taskType === 'summary' ? resolveSummary(k, visited) : taskMap.get(k.id)!
    ).filter(Boolean);

    if (kids.length === 0) {
      const empty: ComputedScheduleTaskCpm = {
        task: sTask, esDay: 0, efDay: 0, lsDay: 0, lfDay: 0, durationDays: 0,
        totalFloatDays: 0, freeFloatDays: 0, isCritical: false,
        esDate: baseStart, efDate: baseStart, lsDate: baseStart, lfDate: baseStart,
        effectiveProgressPct: sTask.actualProgressPct || 0, hasCycleError: false, isSummary: true, isMilestone: false,
        remainingDurationDays: 0, forecastStartDate: baseStart, forecastFinishDate: baseStart,
        status: 'not_started', riskLevel: 'low', varianceVsBaselineDays: null,
        delayReasons: [], alerts: [], linkedBlockIds: sTask.linkedBlockIds ?? [],
        effectiveConstraintType: 'ASAP', dateSource: 'auto_cpm',
        predDrivenEsDate: baseStart, predDrivenEfDate: baseStart, constraintConflict: null,
      };
      taskMap.set(sTask.id, empty);
      return empty;
    }

    const minEs = Math.min(...kids.map((k) => k.esDay));
    const maxEf = Math.max(...kids.map((k) => k.efDay));
    const minLs = Math.min(...kids.map((k) => k.lsDay));
    const maxLf = Math.max(...kids.map((k) => k.lfDay));
    const dur = Math.max(0, maxEf - minEs);
    const weightedTotal = kids.reduce((s, k) => s + Math.max(1, k.durationDays), 0);
    const weightedProg =
      kids.reduce((s, k) => s + k.effectiveProgressPct * Math.max(1, k.durationDays), 0) /
      Math.max(1, weightedTotal);
    const totalFloat = Math.min(...kids.map((k) => k.totalFloatDays));
    const fcstStart = kids.reduce((min, k) => (k.forecastStartDate < min ? k.forecastStartDate : min), kids[0].forecastStartDate);
    const fcstFinish = kids.reduce((max, k) => (k.forecastFinishDate > max ? k.forecastFinishDate : max), kids[0].forecastFinishDate);
    const blStarts = kids.map((k) => k.baselineStartDate).filter((d): d is string => Boolean(d));
    const blFinishes = kids.map((k) => k.baselineFinishDate).filter((d): d is string => Boolean(d));
    const baseStartSum = blStarts.length > 0 ? blStarts.sort()[0] : undefined;
    const baseFinishSum = blFinishes.length > 0 ? blFinishes.sort()[blFinishes.length - 1] : undefined;
    const sumVariance = baseFinishSum ? workingDaysOffset(baseFinishSum, fcstFinish, config) : null;
    const sumDelayed = kids.some((k) => k.status === 'delayed');
    const sumCompleted = kids.every((k) => k.status === 'completed');
    const sumStarted = kids.some((k) => k.status === 'in_progress' || k.status === 'completed');
    const sumStatus: ScheduleTaskStatus = sumCompleted
      ? 'completed'
      : sumDelayed
      ? 'delayed'
      : sumStarted
      ? 'in_progress'
      : kids.every((k) => k.status === 'on_hold')
      ? 'on_hold'
      : 'not_started';
    const remDur = kids.reduce((s, k) => s + k.remainingDurationDays, 0);
    const riskOrder: Record<TaskRiskLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };
    const maxRisk = kids.reduce<TaskRiskLevel>((acc, k) => (riskOrder[k.riskLevel] > riskOrder[acc] ? k.riskLevel : acc), 'low');
    const blockIds = Array.from(new Set([...(sTask.linkedBlockIds ?? []), ...kids.flatMap((k) => k.linkedBlockIds)]));

    const summaryComp: ComputedScheduleTaskCpm = {
      task: sTask,
      esDay: minEs,
      efDay: maxEf,
      lsDay: minLs,
      lfDay: maxLf,
      durationDays: dur,
      totalFloatDays: totalFloat,
      freeFloatDays: 0,
      isCritical: kids.some((k) => k.isCritical),
      esDate: offsetToStartIso(minEs),
      efDate: offsetToFinishIso(minEs, dur),
      lsDate: offsetToStartIso(minLs),
      lfDate: offsetToFinishIso(minLs, Math.max(0, maxLf - minLs)),
      effectiveProgressPct: Number(weightedProg.toFixed(1)),
      hasCycleError: kids.some((k) => k.hasCycleError),
      isSummary: true,
      isMilestone: false,
      remainingDurationDays: remDur,
      forecastStartDate: fcstStart,
      forecastFinishDate: fcstFinish,
      baselineStartDate: baseStartSum,
      baselineFinishDate: baseFinishSum,
      status: sumStatus,
      riskLevel: maxRisk,
      varianceVsBaselineDays: sumVariance,
      delayReasons: sumDelayed ? [`Có ${kids.filter((k) => k.status === 'delayed').length} công việc con bị chậm tiến độ`] : [],
      alerts: sumDelayed ? [`${kids.filter((k) => k.status === 'delayed').length} trễ`] : [],
      linkedBlockIds: blockIds,
      effectiveConstraintType: 'ASAP',
      dateSource: kids.some((k) => k.dateSource === 'manual_override') ? 'manual_override' : 'auto_cpm',
      predDrivenEsDate: offsetToStartIso(minEs),
      predDrivenEfDate: offsetToFinishIso(minEs, dur),
      constraintConflict: null,
    };
    taskMap.set(sTask.id, summaryComp);
    return summaryComp;
  };

  for (const t of tasks) {
    if (t.taskType === 'summary') resolveSummary(t);
  }

  const computedTasks = tasks.map((t) => taskMap.get(t.id)!);
  const projectFinishDate = offsetToFinishIso(0, projectFinishDay);

  // Overall planned % (by Data Date) vs actual % (weighted by duration)
  const dataDay = workingDaysOffset(baseStart, config.dataDate, config);
  const workTasks = leafTasks.filter((t) => t.taskType === 'task');
  const totalDur = workTasks.reduce((s, t) => s + Math.max(1, durMap.get(t.id) ?? 1), 0);
  const actualWeighted = workTasks.reduce((s, t) => {
    const d = Math.max(1, durMap.get(t.id) ?? 1);
    return s + Math.max(0, Math.min(100, t.actualProgressPct || 0)) * d;
  }, 0);
  const plannedWeighted = workTasks.reduce((s, t) => {
    const es = esMap.get(t.id) ?? 0;
    const ef = efMap.get(t.id) ?? 0;
    const d = Math.max(1, ef - es);
    const ratio = dataDay <= es ? 0 : dataDay >= ef ? 1 : (dataDay - es) / d;
    return s + ratio * 100 * d;
  }, 0);

  return {
    config: { ...config, projectStartDate: baseStart },
    computedTasks,
    taskMap,
    projectStartDate: baseStart,
    projectFinishDate,
    projectDurationWorkingDays: projectFinishDay,
    criticalTaskIds: computedTasks.filter((c) => !c.isSummary && c.isCritical).map((c) => c.task.id),
    cycleTaskIds,
    delayedTaskIds: computedTasks.filter((c) => !c.isSummary && c.status === 'delayed').map((c) => c.task.id),
    overallActualProgressPct: Number((actualWeighted / Math.max(1, totalDur)).toFixed(1)),
    overallPlannedProgressPct: Number((plannedWeighted / Math.max(1, totalDur)).toFixed(1)),
    totalMilestones: leafTasks.filter((t) => t.taskType === 'milestone').length,
    activeBaseline,
    constraintConflicts: computedTasks
      .filter((c) => !c.isSummary && c.constraintConflict !== null)
      .map((c) => c.constraintConflict!),
  };
}

/** Snapshot current CPM ES/EF dates into task Baseline fields (legacy helper kept intact) */
export function saveCurrentAsBaseline(
  tasks: ScheduleTask[],
  cpm: CpmScheduleResult
): ScheduleTask[] {
  return tasks.map((t) => {
    const c = cpm.taskMap.get(t.id);
    if (!c) return t;
    return {
      ...t,
      baselineStartDate: c.esDate,
      baselineFinishDate: c.efDate,
    };
  });
}

/**
 * B1: Create a new IMMUTABLE locked baseline version (BL00, BL01, BL02, ...).
 * Never overwrites any previously locked baseline!
 */
export function createImmutableBaselineVersion(
  existingVersions: BaselineVersionRecord[] | undefined,
  cpm: CpmScheduleResult,
  customName?: string,
  note?: string
): { versions: BaselineVersionRecord[]; created: BaselineVersionRecord } {
  const prev = existingVersions ?? [];
  const nextIndex = prev.length;
  const code = `BL${String(nextIndex).padStart(2, '0')}`;
  const snapshots: BaselineVersionRecord['taskSnapshots'] = {};
  for (const c of cpm.computedTasks) {
    snapshots[c.task.id] = {
      startDate: c.esDate,
      finishDate: c.efDate,
      durationDays: c.durationDays,
    };
  }
  const created: BaselineVersionRecord = {
    id: `${code.toLowerCase()}-${Date.now()}`,
    code,
    name: customName?.trim() || `${code} · ${new Date().toISOString().slice(0, 10)}`,
    createdAt: new Date().toISOString(),
    note,
    locked: true,
    projectStartDate: cpm.projectStartDate,
    projectFinishDate: cpm.projectFinishDate,
    projectDurationWorkingDays: cpm.projectDurationWorkingDays,
    taskSnapshots: snapshots,
  };
  return { versions: [...prev, created], created };
}

/** B1: Format predecessors into compact editable WBS text e.g. "1.1FS+5, 2.3SS-2" */
export function formatPredecessorsText(
  predecessors: TaskPredecessorLink[],
  allTasks: ScheduleTask[]
): string {
  if (!predecessors || predecessors.length === 0) return '';
  return predecessors
    .map((p) => {
      const pt = allTasks.find((t) => t.id === p.predecessorId);
      const code = pt?.wbsCode ?? p.predecessorId;
      const lag = p.lagDays ? (p.lagDays > 0 ? `+${p.lagDays}` : `${p.lagDays}`) : '';
      return `${code}${p.type}${lag}`;
    })
    .join(', ');
}

/**
 * B1: Parse comma-separated predecessor text e.g. "1.1FS+5, 2.3SS-2, 4.1".
 * Default link type when omitted is FS and default lag is 0.
 */
export function parsePredecessorsText(
  rawText: string,
  allTasks: ScheduleTask[],
  selfTaskId: string
): { links: TaskPredecessorLink[]; errors: string[] } {
  const trimmed = rawText.trim();
  if (!trimmed) return { links: [], errors: [] };

  const tokens = trimmed
    .split(/[,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const byWbs = new Map<string, ScheduleTask>();
  for (const t of allTasks) {
    if (t.taskType !== 'summary') byWbs.set(t.wbsCode.trim().toLowerCase(), t);
  }

  const links: TaskPredecessorLink[] = [];
  const errors: string[] = [];
  const rx = /^([A-Za-z0-9._-]+?)(FS|SS|FF|SF)?([+-]\d+)?$/i;

  for (const tok of tokens) {
    const m = tok.match(rx);
    if (!m) {
      errors.push(`"${tok}"`);
      continue;
    }
    const wbsKey = m[1].toLowerCase();
    const found = byWbs.get(wbsKey) ?? allTasks.find((t) => t.taskType !== 'summary' && t.id === m[1]);
    if (!found || found.id === selfTaskId) {
      errors.push(`"${m[1]}"`);
      continue;
    }
    const type = ((m[2] || 'FS').toUpperCase() as CpmLinkType);
    const lagDays = m[3] ? parseInt(m[3], 10) : 0;
    links.push({ predecessorId: found.id, type, lagDays: Number.isFinite(lagDays) ? lagDays : 0 });
  }

  return { links, errors };
}

/**
 * Build shared Period Buckets (day / week / month / quarter / year) anchored to ProjectTimelineConfig.projectStartDate.
 * Optional `leadingPeriods` prepends empty display periods BEFORE projectStartDate (used by Gantt canvas ONLY so
 * the first bar's start date never clips off the left edge; financial allocation keeps leadingPeriods = 0).
 */
export function buildTimelinePeriodBuckets(
  config: ProjectTimelineConfig,
  projectFinishDate: string,
  granularity: ScheduleGranularity,
  extraTailMonths = 12,
  leadingPeriods = 0
): TimelinePeriodBucket[] {
  const lead = Math.max(0, Math.floor(leadingPeriods));
  const startDt = parseIsoDate(config.projectStartDate);
  const endDt = parseIsoDate(projectFinishDate);
  endDt.setUTCMonth(endDt.getUTCMonth() + Math.max(0, extraTailMonths));

  const buckets: TimelinePeriodBucket[] = [];
  let idx = 0;

  if (granularity === 'day') {
    const cur = new Date(startDt.getTime());
    cur.setUTCDate(cur.getUTCDate() - lead);
    const holidaySet = new Set(config.holidays ?? []);
    // Cap daily axis safely at 180 + lead calendar days to keep SVG Gantt fast
    while (cur.getTime() <= endDt.getTime() && idx < 180 + lead) {
      const iso = formatIsoDate(cur);
      const dd = String(cur.getUTCDate()).padStart(2, '0');
      const mm = String(cur.getUTCMonth() + 1).padStart(2, '0');
      buckets.push({
        index: idx++,
        key: iso,
        label: `${dd}/${mm}/${cur.getUTCFullYear()}`,
        shortLabel: `${dd}/${mm}`,
        startDate: iso,
        endDate: iso,
        calendarDays: 1,
        workingDays: isWorkingDay(cur, config.workingDaysPerWeek, holidaySet) ? 1 : 0,
      });
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return buckets;
  }

  if (granularity === 'week') {
    const cur = new Date(startDt.getTime());
    // Align cleanly to Monday of starting week, then shift back by `lead` weeks
    const dow = cur.getUTCDay();
    const diffToMon = dow === 0 ? -6 : 1 - dow;
    cur.setUTCDate(cur.getUTCDate() + diffToMon - lead * 7);
    let weekOffset = -lead;
    while (cur.getTime() <= endDt.getTime() && idx < 220 + lead) {
      const wStart = new Date(cur.getTime());
      const wEnd = new Date(cur.getTime());
      wEnd.setUTCDate(wEnd.getUTCDate() + 6);
      const s = formatIsoDate(wStart);
      const e = formatIsoDate(wEnd);
      const dd = String(wStart.getUTCDate()).padStart(2, '0');
      const mm = String(wStart.getUTCMonth() + 1).padStart(2, '0');
      const wLabel = weekOffset < 0 ? `W${weekOffset}` : `W${weekOffset + 1}`;
      buckets.push({
        index: idx++,
        key: `${wStart.getUTCFullYear()}-${wLabel}-${dd}${mm}`,
        label: `${wLabel} (${dd}/${mm})`,
        shortLabel: wLabel,
        startDate: s,
        endDate: e,
        calendarDays: 7,
        workingDays: countWorkingDaysInclusive(s, e, config),
      });
      cur.setUTCDate(cur.getUTCDate() + 7);
      weekOffset++;
    }
    return buckets;
  }

  if (granularity === 'year') {
    let y = startDt.getUTCFullYear() - lead;
    const endY = endDt.getUTCFullYear();
    while (y <= endY && idx < 40 + lead) {
      const s = `${y}-01-01`;
      const e = `${y}-12-31`;
      buckets.push({
        index: idx++,
        key: `${y}`,
        label: `Năm ${y}`,
        shortLabel: `${y}`,
        startDate: s,
        endDate: e,
        calendarDays: calendarDaysBetween(s, e) + 1,
        workingDays: countWorkingDaysInclusive(s, e, config),
      });
      y++;
    }
    return buckets;
  }

  if (granularity === 'quarter') {
    const startTotalQ = startDt.getUTCFullYear() * 4 + Math.floor(startDt.getUTCMonth() / 3) - lead;
    let y = Math.floor(startTotalQ / 4);
    let q = ((startTotalQ % 4) + 4) % 4 + 1;
    const endY = endDt.getUTCFullYear();
    const endQ = Math.floor(endDt.getUTCMonth() / 3) + 1;
    while ((y < endY || (y === endY && q <= endQ)) && idx < 80 + lead) {
      const sm = (q - 1) * 3;
      const sDt = new Date(Date.UTC(y, sm, 1));
      const eDt = new Date(Date.UTC(y, sm + 3, 0));
      const s = formatIsoDate(sDt);
      const e = formatIsoDate(eDt);
      buckets.push({
        index: idx++,
        key: `${y}-Q${q}`,
        label: `Q${q}/${y}`,
        shortLabel: `Q${q}/${String(y).slice(-2)}`,
        startDate: s,
        endDate: e,
        calendarDays: calendarDaysBetween(s, e) + 1,
        workingDays: countWorkingDaysInclusive(s, e, config),
      });
      q++;
      if (q > 4) {
        q = 1;
        y++;
      }
    }
    return buckets;
  }

  // Monthly buckets
  const startTotalM = startDt.getUTCFullYear() * 12 + startDt.getUTCMonth() - lead;
  let y = Math.floor(startTotalM / 12);
  let m = ((startTotalM % 12) + 12) % 12;
  const endY = endDt.getUTCFullYear();
  const endM = endDt.getUTCMonth();
  while ((y < endY || (y === endY && m <= endM)) && idx < 180 + lead) {
    const sDt = new Date(Date.UTC(y, m, 1));
    const eDt = new Date(Date.UTC(y, m + 1, 0));
    const s = formatIsoDate(sDt);
    const e = formatIsoDate(eDt);
    const mm = String(m + 1).padStart(2, '0');
    buckets.push({
      index: idx++,
      key: `${y}-${mm}`,
      label: `T${mm}/${y}`,
      shortLabel: `T${mm}/${String(y).slice(-2)}`,
      startDate: s,
      endDate: e,
      calendarDays: calendarDaysBetween(s, e) + 1,
      workingDays: countWorkingDaysInclusive(s, e, config),
    });
    m++;
    if (m > 11) {
      m = 0;
      y++;
    }
  }
  return buckets;
}

/** Map a DistributionCurve shape onto normalized weights summing to 1 over N slots */
export function buildCurveWeights(
  curve: DistributionCurve,
  count: number,
  seed = 1
): number[] {
  if (count <= 0) return [];
  if (count === 1) return [1];
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count; // (0, 1)
    if (curve === 'ascending') raw.push(0.25 + 1.5 * t);
    else if (curve === 'descending') raw.push(1.75 - 1.5 * t);
    else if (curve === 'bell') {
      const z = (t - 0.5) / 0.22;
      raw.push(0.15 + Math.exp(-0.5 * z * z));
    } else if (curve === 'random') {
      const x = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
      raw.push(0.4 + (x - Math.floor(x)) * 1.2);
    } else {
      raw.push(1);
    }
  }
  const sum = raw.reduce((a, b) => a + b, 0) || 1;
  return raw.map((w) => w / sum);
}

/**
 * Format working-day duration into an equivalent label synchronized to the selected shared timeline axis.
 * CPM math ALWAYS stores exact working days (`durationDays`).
 */
export function formatDurationByAxis(
  durationWorkingDays: number,
  axis: ScheduleGranularity,
  workingDaysPerWeek: WorkingDaysPerWeek
): string {
  const wd = Math.max(0, durationWorkingDays);
  const wdpw = workingDaysPerWeek || 6;
  if (axis === 'day') return `${wd}d`;
  if (axis === 'week') return `${(wd / wdpw).toFixed(1)}w`;
  if (axis === 'month') return `${(wd / (wdpw * 4.333)).toFixed(1)}m`;
  if (axis === 'quarter') return `${(wd / (wdpw * 13)).toFixed(2)}q`;
  return `${(wd / (wdpw * 52)).toFixed(2)}y`;
}

/**
 * Recompute clean WBS codes (1, 1.1, 1.2, 2, 2.1, ...) and levels (1|2|3)
 * preserving exact parent-child ordering.
 */
export function renumberWbsHierarchy(tasks: ScheduleTask[]): ScheduleTask[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const childrenMap = new Map<string, ScheduleTask[]>();
  const roots: ScheduleTask[] = [];

  for (const t of tasks) {
    if (t.parentId && byId.has(t.parentId) && t.parentId !== t.id) {
      const list = childrenMap.get(t.parentId) ?? [];
      list.push(t);
      childrenMap.set(t.parentId, list);
    } else {
      roots.push(t);
    }
  }

  const ordered: ScheduleTask[] = [];
  const visit = (node: ScheduleTask, prefix: string, depth: 1 | 2 | 3) => {
    const cleanParent = node.parentId && byId.has(node.parentId) && node.parentId !== node.id ? node.parentId : undefined;
    ordered.push({ ...node, parentId: cleanParent, wbsCode: prefix, level: depth });
    const kids = childrenMap.get(node.id) ?? [];
    kids.forEach((k, idx) => {
      const nextDepth = Math.min(3, depth + 1) as 1 | 2 | 3;
      visit(k, `${prefix}.${idx + 1}`, nextDepth);
    });
  };

  roots.forEach((r, idx) => visit(r, String(idx + 1), 1));
  return ordered;
}

/**
 * Reorder a task via drag-and-drop relative to a target row (`before` | `after` | `inside` summary).
 * Moves the whole subtree cleanly when dragging a Summary group.
 */
export function reorderScheduleTask(
  tasks: ScheduleTask[],
  dragId: string,
  targetId: string,
  position: 'before' | 'after' | 'inside'
): ScheduleTask[] {
  if (dragId === targetId) return tasks;

  // Collect dragId + all descendants so subtrees move together intact
  const subtreeIds = new Set<string>([dragId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const t of tasks) {
      if (t.parentId && subtreeIds.has(t.parentId) && !subtreeIds.has(t.id)) {
        subtreeIds.add(t.id);
        expanded = true;
      }
    }
  }
  if (subtreeIds.has(targetId)) return tasks; // Prevent dropping group into itself

  const dragTask = tasks.find((t) => t.id === dragId);
  const targetTask = tasks.find((t) => t.id === targetId);
  if (!dragTask || !targetTask) return tasks;

  const moving = tasks.filter((t) => subtreeIds.has(t.id));
  const remaining = tasks.filter((t) => !subtreeIds.has(t.id));

  // Assign new parentId strictly to the dragged root item
  const newParentId =
    position === 'inside' && targetTask.taskType === 'summary'
      ? targetTask.id
      : targetTask.parentId;
  const updatedRoot: ScheduleTask = { ...moving[0], parentId: newParentId };
  const movingWithParent = [updatedRoot, ...moving.slice(1)];

  const targetIdx = remaining.findIndex((t) => t.id === targetId);
  if (targetIdx === -1) return renumberWbsHierarchy([...remaining, ...movingWithParent]);

  const insertIdx = position === 'before' ? targetIdx : targetIdx + 1;
  const next = [
    ...remaining.slice(0, insertIdx),
    ...movingWithParent,
    ...remaining.slice(insertIdx),
  ];
  return renumberWbsHierarchy(next);
}

/**
 * Group selected tasks under a newly created WBS Summary group.
 */
export function groupTasksIntoSummary(
  tasks: ScheduleTask[],
  selectedIds: string[],
  groupName: string
): { tasks: ScheduleTask[]; summaryId: string } {
  const selSet = new Set(selectedIds);
  const firstIdx = tasks.findIndex((t) => selSet.has(t.id));
  if (firstIdx === -1) return { tasks, summaryId: '' };

  const firstTask = tasks[firstIdx];
  const summaryId = `wbs-grp-${Date.now()}`;
  const summaryTask: ScheduleTask = {
    id: summaryId,
    wbsCode: '0',
    parentId: firstTask.parentId,
    level: firstTask.level,
    name: groupName.trim() || 'Nhóm công tác mới',
    taskType: 'summary',
    durationDays: 0,
    predecessors: [],
    actualProgressPct: 0,
    accrualCurve: 'bell',
    linkedCostItemIds: [],
    phaseId: firstTask.phaseId ?? 'exec',
  };

  // Only reparent top-most selected items (preserve internal parent-child relations!)
  const next: ScheduleTask[] = [];
  for (let i = 0; i < tasks.length; i++) {
    if (i === firstIdx) next.push(summaryTask);
    const t = tasks[i];
    if (selSet.has(t.id) && (!t.parentId || !selSet.has(t.parentId))) {
      next.push({ ...t, parentId: summaryId });
    } else {
      next.push(t);
    }
  }
  return { tasks: renumberWbsHierarchy(next), summaryId };
}

/**
 * Ungroup:
 * - If target is a Summary group -> dissolve it and promote direct children to its parentId.
 * - If target is a child task/milestone -> lift it up one level (to its parent's parentId).
 */
export function ungroupTaskOrSummary(tasks: ScheduleTask[], targetId: string): ScheduleTask[] {
  const target = tasks.find((t) => t.id === targetId);
  if (!target) return tasks;

  if (target.taskType === 'summary') {
    const promoted = tasks
      .filter((t) => t.id !== targetId)
      .map((t) => (t.parentId === targetId ? { ...t, parentId: target.parentId } : t));
    return renumberWbsHierarchy(promoted);
  }

  if (!target.parentId) return tasks;
  const parent = tasks.find((t) => t.id === target.parentId);
  const liftedParentId = parent?.parentId;
  const updated = tasks.map((t) =>
    t.id === targetId ? { ...t, parentId: liftedParentId } : t
  );
  return renumberWbsHierarchy(updated);
}

/**
 * Synchronize missing CostItems from 03. Cost Estimation into Master Schedule tasks.
 * Never deletes existing tasks, never overwrites baselines or actual progress!
 */
export function syncTasksFromCostItems(
  tasks: ScheduleTask[],
  costItems: ProjectModel['costItems']
): { tasks: ScheduleTask[]; addedCount: number; summaryId: string } {
  const linkedSet = new Set<string>(tasks.flatMap((t) => t.linkedCostItemIds ?? []));
  const missing = costItems.filter((c) => !linkedSet.has(c.id));
  if (missing.length === 0) return { tasks, addedCount: 0, summaryId: '' };

  let syncGroup = tasks.find((t) => t.id === 'wbs-cost-sync');
  const nextTasks = [...tasks];
  if (!syncGroup) {
    syncGroup = {
      id: 'wbs-cost-sync',
      wbsCode: String(tasks.length + 1),
      level: 1,
      name: 'Công tác đồng bộ từ 03. Cost Estimation',
      taskType: 'summary',
      durationDays: 0,
      predecessors: [],
      actualProgressPct: 0,
      accrualCurve: 'bell',
      linkedCostItemIds: [],
      phaseId: 'exec',
    };
    nextTasks.push(syncGroup);
  }

  for (const item of missing) {
    const curve: DistributionCurve =
      item.group === 'land' ? 'descending' : item.group === 'equipment' || item.group === 'consulting' ? 'ascending' : 'bell';
    const defaultDur = item.group === 'land' ? 60 : item.group === 'construction' ? 90 : 45;
    nextTasks.push({
      id: `t-ci-${item.id}`,
      wbsCode: '0',
      parentId: syncGroup.id,
      level: 2,
      name: `${item.code} · ${item.name}`,
      taskType: 'task',
      durationDays: defaultDur,
      predecessors: [],
      actualProgressPct: 0,
      accrualCurve: curve,
      weight: 1,
      linkedCostItemIds: [item.id],
      linkedBlockIds: item.targetType === 'block' && item.targetId ? [item.targetId] : [],
      phaseId: item.group === 'land' ? 'prep' : 'exec',
      remarks: 'Tự đồng bộ từ 03. Cost Estimation',
    });
  }

  return {
    tasks: renumberWbsHierarchy(nextTasks),
    addedCount: missing.length,
    summaryId: syncGroup.id,
  };
}

/**
 * Convert working days (`durationDays`) into numeric value in the active shared timeline axis unit.
 */
export function durationToAxisUnit(
  durationWorkingDays: number,
  axis: ScheduleGranularity,
  workingDaysPerWeek: WorkingDaysPerWeek
): number {
  const wd = Math.max(0, durationWorkingDays);
  const wdpw = workingDaysPerWeek || 6;
  if (axis === 'day') return Math.round(wd);
  if (axis === 'week') return Number((wd / wdpw).toFixed(2));
  if (axis === 'month') return Number((wd / (wdpw * 4.333)).toFixed(2));
  if (axis === 'quarter') return Number((wd / (wdpw * 13)).toFixed(2));
  return Number((wd / (wdpw * 52)).toFixed(2));
}

/**
 * Convert user-typed numeric duration in active timeline axis unit back to exact integer working days for CPM.
 */
export function axisUnitToWorkingDays(
  value: number,
  axis: ScheduleGranularity,
  workingDaysPerWeek: WorkingDaysPerWeek
): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const wdpw = workingDaysPerWeek || 6;
  if (axis === 'day') return Math.max(1, Math.round(value));
  if (axis === 'week') return Math.max(1, Math.round(value * wdpw));
  if (axis === 'month') return Math.max(1, Math.round(value * wdpw * 4.333));
  if (axis === 'quarter') return Math.max(1, Math.round(value * wdpw * 13));
  return Math.max(1, Math.round(value * wdpw * 52));
}

/**
 * MS Project-style INDENT (Thụt lề):
 * Makes 1 or contiguous selected tasks children of the immediately preceding row/task.
 * If the preceding row is a leaf task, promotes it to a `summary` group (preserving its name/links? clears duration to 0).
 */
export function indentTasksUnderPrevious(
  tasks: ScheduleTask[],
  selectedIds: string[]
): { tasks: ScheduleTask[]; parentId: string | null } {
  const selSet = new Set(selectedIds);
  const firstIdx = tasks.findIndex((t) => selSet.has(t.id));
  if (firstIdx <= 0) return { tasks, parentId: null };

  // Find the immediately preceding row before the selection that isn't inside the selection
  const firstTask = tasks[firstIdx];
  let newParentCandidate: ScheduleTask | null = null;
  for (let i = firstIdx - 1; i >= 0; i--) {
    const cand = tasks[i];
    if (selSet.has(cand.id)) continue;
    // Prefer same-level sibling or higher parent directly preceding the block
    if (cand.parentId === firstTask.parentId || cand.level <= firstTask.level) {
      newParentCandidate = cand;
      break;
    }
  }
  if (!newParentCandidate) return { tasks, parentId: null };

  const parentId = newParentCandidate.id;
  // Prevent indenting a parent into its own descendant
  const parentSubtree = new Set<string>([parentId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const t of tasks) {
      if (t.parentId && parentSubtree.has(t.parentId) && !parentSubtree.has(t.id)) {
        parentSubtree.add(t.id);
        expanded = true;
      }
    }
  }

  // Only reparent top-most selected tasks so internal subtrees remain intact
  const updated = tasks.map((t) => {
    if (t.id === parentId && t.taskType !== 'summary') {
      return {
        ...t,
        taskType: 'summary' as const,
        durationDays: 0,
      };
    }
    if (selSet.has(t.id) && !parentSubtree.has(t.id) && (!t.parentId || !selSet.has(t.parentId))) {
      return { ...t, parentId };
    }
    return t;
  });

  return { tasks: renumberWbsHierarchy(updated), parentId };
}

/**
 * MS Project-style OUTDENT (Nâng cấp):
 * Lifts 1 or multiple selected tasks up one level (becoming siblings of their former parent).
 * If a former Summary group becomes empty of children, converts it gracefully to a leaf task only if needed? Keep Summary intact so user sees empty group.
 */
export function outdentTasks(
  tasks: ScheduleTask[],
  selectedIds: string[]
): ScheduleTask[] {
  const selSet = new Set(selectedIds);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const updated = tasks.map((t) => {
    if (!selSet.has(t.id)) return t;
    // Only lift top-most selected rows (preserve internal hierarchy inside multi-selection)
    if (t.parentId && selSet.has(t.parentId)) return t;
    if (!t.parentId) return t;
    const parent = byId.get(t.parentId);
    return { ...t, parentId: parent?.parentId };
  });
  return renumberWbsHierarchy(updated);
}

/**
 * Validate consistency between Actual Start (`TT BĐ`), Actual Finish (`TT KT`), Duration (`Ngày LV`),
 * % Complete (`% HT`), and Predecessor Finish dates.
 */
export function validateTaskScheduleConsistency(
  task: ScheduleTask,
  cpm: ComputedScheduleTaskCpm | undefined,
  allTasks: ScheduleTask[],
  cpmMap: Map<string, ComputedScheduleTaskCpm>
): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (task.taskType === 'summary') return { errors, warnings };

  if (task.actualStartDate && task.actualFinishDate && task.actualFinishDate < task.actualStartDate) {
    errors.push(
      `Ngày hoàn thành thực tế (${task.actualFinishDate}) không được trước ngày bắt đầu thực tế (${task.actualStartDate}).`
    );
  }

  if ((task.actualProgressPct || 0) >= 100 && !task.actualFinishDate && task.taskType === 'task') {
    warnings.push('Tiến độ đã đạt 100% nhưng chưa nhập ngày hoàn thành thực tế (TT KT).');
  }

  if (task.actualFinishDate && (task.actualProgressPct || 0) < 100 && task.taskType === 'task') {
    warnings.push('Đã nhập TT KT nhưng % Hoàn thành chưa đạt 100%.');
  }

  if (task.actualStartDate && task.predecessors.length > 0) {
    for (const pred of task.predecessors) {
      if (pred.type !== 'FS') continue;
      const pTask = allTasks.find((x) => x.id === pred.predecessorId);
      const pCpm = cpmMap.get(pred.predecessorId);
      const predFinish = pTask?.actualFinishDate ?? pCpm?.efDate;
      if (predFinish && task.actualStartDate < predFinish) {
        warnings.push(
          `TT BĐ (${task.actualStartDate}) sớm hơn ngày kết thúc tiền nhiệm ${pTask?.wbsCode ?? pred.predecessorId} (${predFinish}).`
        );
      }
    }
  }

  if (cpm?.hasCycleError) {
    errors.push('Công tác đang nằm trong vòng lặp phụ thuộc (Cycle) — hãy kiểm tra Predecessor.');
  }

  return { errors, warnings };
}

/**
 * Update barColor for an entire WBS group: whether the user picks a color on a Summary,
 * a child Task bar, or a Milestone inside the group, walk up to the owning top-level group
 * (or the summary itself) and cascade `barColor` to ALL members so bars, milestones, and
 * level-graduated WBS backgrounds always stay unified.
 */
export function applyGroupColorCascade(
  tasks: ScheduleTask[],
  targetId: string,
  color: string | undefined
): ScheduleTask[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const target = byId.get(targetId);
  if (!target) return tasks;

  // Walk up to the top-level owning group (root ancestor) so changing any bar/milestone inside a group recolors the whole group
  let groupRootId = target.id;
  let guard = 0;
  let cursor = target;
  while (cursor.parentId && guard < 12) {
    const parent = byId.get(cursor.parentId);
    if (!parent) break;
    groupRootId = parent.id;
    cursor = parent;
    guard++;
  }

  const idsToUpdate = new Set<string>([groupRootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const tk of tasks) {
      if (tk.parentId && idsToUpdate.has(tk.parentId) && !idsToUpdate.has(tk.id)) {
        idsToUpdate.add(tk.id);
        changed = true;
      }
    }
  }

  return tasks.map((tk) => (idsToUpdate.has(tk.id) ? { ...tk, barColor: color } : tk));
}
