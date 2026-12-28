import type { CostGroupId, ProjectModel } from '../types/fs';
import type {
  AppliedWbsTemplateMeta,
  ProjectTimelineConfig,
  ScheduleTask,
  WbsTemplateRecord,
} from '../types/schedule';
import { computeCpmSchedule, normalizeToWorkingDay } from '../utils/cpmEngine';

/**
 * Built-in WBS template registry foundation.
 * Ready to extend with highrise / townhouse / urban / industrial / custom user templates
 * without changing ProjectModel schema v5 or fsEngine.ts.
 */
export const BUILT_IN_WBS_TEMPLATES: WbsTemplateRecord[] = [
  {
    id: 'wbs-tpl-std-re-01',
    code: 'WBS-STD-01',
    name: 'WBS Chuẩn Bất động sản (8 giai đoạn · 9 Milestone)',
    category: 'highrise',
    version: '1.0',
    description:
      'Mẫu tiến độ chuẩn gồm Khởi tạo, Pháp lý 1/500 & Đất đai, Thiết kế & GPXD, Thi công, Thiết bị/MEP, QLDA, Bán hàng & Quyết toán.',
    isBuiltIn: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    tasks: [
      { key: 'wbs-1', wbsCode: '1', level: 1, name: 'Khởi tạo & Chủ trương đầu tư', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'ascending', phaseId: 'prep' },
      { key: 't-1-1', wbsCode: '1.1', parentKey: 'wbs-1', level: 2, name: 'Khảo sát địa chất, địa hình & Lập Pre-FS/FS', taskType: 'task', durationDays: 75, predecessors: [], accrualCurve: 'bell', weight: 1, costSliceRange: { group: 'consulting', startIdx: 0, endIdx: 2 }, phaseId: 'prep', defaultProgressPct: 100 },
      { key: 'ms-1', wbsCode: '1.2', parentKey: 'wbs-1', level: 2, name: 'MS-01: Chấp thuận chủ trương đầu tư', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-1-1', type: 'FS', lagDays: 5 }], accrualCurve: 'even', phaseId: 'prep', isStandardMilestone: true, defaultProgressPct: 100, milestoneShape: 'diamond' },

      { key: 'wbs-2', wbsCode: '2', level: 1, name: 'Quy hoạch 1/500 & Thủ tục đất đai', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'descending', phaseId: 'prep' },
      { key: 't-2-1', wbsCode: '2.1', parentKey: 'wbs-2', level: 2, name: 'Lập & Phê duyệt QH chi tiết 1/500', taskType: 'task', durationDays: 65, predecessors: [{ predecessorKey: 'ms-1', type: 'FS', lagDays: 0 }], accrualCurve: 'ascending', weight: 1, phaseId: 'prep', defaultProgressPct: 60 },
      { key: 'ms-2', wbsCode: '2.2', parentKey: 'wbs-2', level: 2, name: 'MS-02: Phê duyệt QH 1/500', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-2-1', type: 'FS', lagDays: 0 }], accrualCurve: 'even', phaseId: 'prep', isStandardMilestone: true, milestoneShape: 'flag' },
      { key: 't-2-2', wbsCode: '2.3', parentKey: 'wbs-2', level: 2, name: 'Bồi thường, GPMB & Nghĩa vụ tiền đất', taskType: 'task', durationDays: 100, predecessors: [{ predecessorKey: 'ms-2', type: 'SS', lagDays: -15 }], accrualCurve: 'descending', weight: 2, costGroupHints: ['land'], phaseId: 'prep', defaultProgressPct: 25 },
      { key: 'ms-3', wbsCode: '2.4', parentKey: 'wbs-2', level: 2, name: 'MS-03: Giao đất / Hoàn thành tiền đất', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-2-2', type: 'FS', lagDays: 0 }], accrualCurve: 'even', phaseId: 'prep', isStandardMilestone: true, milestoneShape: 'flag' },

      { key: 'wbs-3', wbsCode: '3', level: 1, name: 'Thiết kế kỹ thuật, PCCC & GPXD', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'ascending', phaseId: 'prep' },
      { key: 't-3-1', wbsCode: '3.1', parentKey: 'wbs-3', level: 2, name: 'Thiết kế TKCS/TKKT, Thẩm duyệt PCCC & ĐTM', taskType: 'task', durationDays: 90, predecessors: [{ predecessorKey: 'ms-2', type: 'FS', lagDays: 0 }], accrualCurve: 'bell', weight: 2, costSliceRange: { group: 'consulting', startIdx: 2 }, phaseId: 'prep', defaultProgressPct: 10 },
      { key: 'ms-4', wbsCode: '3.2', parentKey: 'wbs-3', level: 2, name: 'MS-04: Cấp Giấy phép xây dựng (GPXD)', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-3-1', type: 'FS', lagDays: 0 }, { predecessorKey: 'ms-3', type: 'FS', lagDays: 0 }], accrualCurve: 'even', phaseId: 'prep', isStandardMilestone: true, milestoneShape: 'star' },

      { key: 'wbs-4', wbsCode: '4', level: 1, name: 'Thi công Xây dựng & Hạ tầng', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'bell', phaseId: 'exec' },
      { key: 'ms-5', wbsCode: '4.1', parentKey: 'wbs-4', level: 2, name: 'MS-05: Khởi công công trình', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 'ms-4', type: 'FS', lagDays: 5 }], accrualCurve: 'even', phaseId: 'exec', isStandardMilestone: true, milestoneShape: 'triangle' },
      { key: 't-4-1', wbsCode: '4.2', parentKey: 'wbs-4', level: 2, name: 'Cọc, Tường vây, Đào đất & Kết cấu tầng hầm', taskType: 'task', durationDays: 140, predecessors: [{ predecessorKey: 'ms-5', type: 'FS', lagDays: 0 }], accrualCurve: 'bell', weight: 2, phaseId: 'exec' },
      { key: 't-4-2', wbsCode: '4.3', parentKey: 'wbs-4', level: 2, name: 'Kết cấu phần thân (Khối đế + Tháp)', taskType: 'task', durationDays: 220, predecessors: [{ predecessorKey: 't-4-1', type: 'FS', lagDays: -15 }], accrualCurve: 'bell', weight: 4, phaseId: 'exec' },
      { key: 'ms-6', wbsCode: '4.4', parentKey: 'wbs-4', level: 2, name: 'MS-06: Cất nóc (Topping Out)', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-4-2', type: 'FS', lagDays: 0 }], accrualCurve: 'even', phaseId: 'exec', isStandardMilestone: true, milestoneShape: 'star' },
      { key: 't-4-3', wbsCode: '4.5', parentKey: 'wbs-4', level: 2, name: 'Hoàn thiện kiến trúc, mặt dựng & cảnh quan', taskType: 'task', durationDays: 170, predecessors: [{ predecessorKey: 't-4-2', type: 'SS', lagDays: 75 }], accrualCurve: 'bell', weight: 3, phaseId: 'exec' },

      { key: 'wbs-5', wbsCode: '5', level: 1, name: 'Cung cấp & Lắp đặt Thiết bị / MEP', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'ascending', phaseId: 'exec' },
      { key: 't-5-1', wbsCode: '5.1', parentKey: 'wbs-5', level: 2, name: 'Mua sắm & Lắp đặt Cơ điện (MEP), Thang máy, PCCC', taskType: 'task', durationDays: 190, predecessors: [{ predecessorKey: 't-4-2', type: 'FF', lagDays: 60 }], accrualCurve: 'ascending', weight: 2, costGroupHints: ['equipment'], phaseId: 'exec' },

      { key: 'wbs-6', wbsCode: '6', level: 1, name: 'QLDA, Tư vấn giám sát & Chi phí khác', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'bell', phaseId: 'exec' },
      { key: 't-6-1', wbsCode: '6.1', parentKey: 'wbs-6', level: 2, name: 'Ban QLDA & Giám sát xuyên suốt', taskType: 'task', durationDays: 420, predecessors: [{ predecessorKey: 'ms-5', type: 'SS', lagDays: -20 }], accrualCurve: 'bell', weight: 1, costGroupHints: ['qlda', 'other'], phaseId: 'exec' },

      { key: 'wbs-7', wbsCode: '7', level: 1, name: 'Kinh doanh, Nghiệm thu & Bàn giao', taskType: 'summary', durationDays: 0, predecessors: [], accrualCurve: 'ascending', phaseId: 'handover' },
      { key: 'ms-7', wbsCode: '7.1', parentKey: 'wbs-7', level: 2, name: 'MS-07: Đủ điều kiện bán hàng', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-4-1', type: 'FS', lagDays: 10 }], accrualCurve: 'even', phaseId: 'exec', isStandardMilestone: true, milestoneShape: 'circle' },
      { key: 't-7-1', wbsCode: '7.2', parentKey: 'wbs-7', level: 2, name: 'Nghiệm thu PCCC, Chạy thử & Bàn giao KH', taskType: 'task', durationDays: 60, predecessors: [{ predecessorKey: 't-4-3', type: 'FS', lagDays: 0 }, { predecessorKey: 't-5-1', type: 'FS', lagDays: 0 }], accrualCurve: 'ascending', weight: 1, phaseId: 'handover' },
      { key: 'ms-8', wbsCode: '7.3', parentKey: 'wbs-7', level: 2, name: 'MS-08: Nghiệm thu đưa vào sử dụng', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-7-1', type: 'FS', lagDays: 0 }], accrualCurve: 'even', phaseId: 'handover', isStandardMilestone: true, milestoneShape: 'hexagon' },
      { key: 't-7-2', wbsCode: '7.4', parentKey: 'wbs-7', level: 2, name: 'Quyết toán vốn đầu tư & Cấp sổ hồng', taskType: 'task', durationDays: 65, predecessors: [{ predecessorKey: 'ms-8', type: 'FS', lagDays: 0 }], accrualCurve: 'descending', weight: 1, phaseId: 'ops' },
      { key: 'ms-9', wbsCode: '7.5', parentKey: 'wbs-7', level: 2, name: 'MS-09: Quyết toán & Kết thúc dự án', taskType: 'milestone', durationDays: 0, predecessors: [{ predecessorKey: 't-7-2', type: 'FS', lagDays: 0 }], accrualCurve: 'even', phaseId: 'ops', isStandardMilestone: true, milestoneShape: 'hexagon' },
    ],
  },
];

/**
 * Clone a WBS Template into an independent project `ScheduleTask[]`.
 * Updating the source template later NEVER mutates already-instantiated project schedules!
 */
export function instantiateWbsFromTemplate(
  template: WbsTemplateRecord,
  model: ProjectModel,
  timelineConfig: ProjectTimelineConfig
): { tasks: ScheduleTask[]; appliedMeta: AppliedWbsTemplateMeta } {
  const baseStart = normalizeToWorkingDay(timelineConfig.projectStartDate, timelineConfig);
  const byGroup = (group: CostGroupId) =>
    model.costItems.filter((c) => c.group === group).map((c) => c.id);

  // Split construction CostItems across foundation / superstructure / finishing heuristics
  const xdIds = byGroup('construction');
  const xdMap: Record<string, string[]> = {
    't-4-1': xdIds[0] ? [xdIds[0]] : [],
    't-4-2': xdIds.length > 1 ? xdIds.slice(1, Math.max(2, Math.ceil(xdIds.length / 2))) : xdIds,
    't-4-3': xdIds.length > 2 ? xdIds.slice(Math.ceil(xdIds.length / 2)) : [],
  };

  const cloned: ScheduleTask[] = template.tasks.map((def) => {
    let linkedCostItemIds: string[] = [];
    if (xdMap[def.key]) {
      linkedCostItemIds = [...xdMap[def.key]];
    } else if (def.costSliceRange) {
      const grp = byGroup(def.costSliceRange.group);
      linkedCostItemIds = grp.slice(def.costSliceRange.startIdx, def.costSliceRange.endIdx);
    } else if (def.costGroupHints && def.costGroupHints.length > 0) {
      linkedCostItemIds = def.costGroupHints.flatMap((g) => byGroup(g));
    }

    return {
      id: def.key,
      wbsCode: def.wbsCode,
      parentId: def.parentKey,
      level: def.level,
      name: def.name,
      taskType: def.taskType,
      durationDays: def.durationDays,
      predecessors: def.predecessors.map((p) => ({
        predecessorId: p.predecessorKey,
        type: p.type,
        lagDays: p.lagDays,
      })),
      actualProgressPct: def.defaultProgressPct ?? 0,
      accrualCurve: def.accrualCurve,
      weight: def.weight,
      linkedCostItemIds,
      linkedBlockIds: [],
      phaseId: def.phaseId,
      isStandardMilestone: def.isStandardMilestone,
      milestoneShape: def.milestoneShape,
    };
  });

  // Ensure every CostItem is linked to at least one task so reconciliation = 100%
  const linkedSet = new Set(cloned.flatMap((t) => t.linkedCostItemIds));
  const unlinked = model.costItems.filter((c) => !linkedSet.has(c.id)).map((c) => c.id);
  if (unlinked.length > 0) {
    const fallback = cloned.find((t) => t.id === 't-4-2') ?? cloned.find((t) => t.taskType === 'task');
    if (fallback) fallback.linkedCostItemIds = [...fallback.linkedCostItemIds, ...unlinked];
  }

  // Stamp initial baseline dates from a clean CPM run
  const cpm = computeCpmSchedule(cloned, { ...timelineConfig, projectStartDate: baseStart });
  const stamped = cloned.map((t) => {
    const c = cpm.taskMap.get(t.id);
    return { ...t, baselineStartDate: c?.esDate, baselineFinishDate: c?.efDate };
  });

  return {
    tasks: stamped,
    appliedMeta: {
      templateId: template.id,
      templateCode: template.code,
      templateName: template.name,
      templateVersion: template.version,
      appliedAt: new Date().toISOString(),
    },
  };
}
