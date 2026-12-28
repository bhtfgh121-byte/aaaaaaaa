import { AlertTriangle, GripVertical, Lock, Minus, Plus, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CURVE_LABELS, G8_COST_GROUPS } from '../data/vnLegalNorms';
import type {
  CostItemSchedule,
  CpmLinkType,
  DistributionCurve,
  FsResult,
  PeriodGranularity,
  ProjectModel,
} from '../types/fs';
import { type CurrencyDisplayUnit, fmtBillion, fmtMoney, unitLabel } from '../utils/format';

interface AllocationViewProps {
  model: ProjectModel;
  result: FsResult;
  granularity: PeriodGranularity;
  onChangeGranularity: (g: PeriodGranularity) => void;
  onChange: (next: ProjectModel) => void;
}

const GRANULARITY_OPTS: Array<{ id: PeriodGranularity; label: string }> = [
  { id: 'day', label: 'Ngày (15d)' },
  { id: 'month', label: 'Tháng' },
  { id: 'quarter', label: 'Quý' },
  { id: 'year', label: 'Năm' },
];

const UNIT_OPTS: Array<{ id: CurrencyDisplayUnit; label: string }> = [
  { id: 'vnd', label: 'Đồng' },
  { id: 'million', label: 'Triệu' },
  { id: 'billion', label: 'Tỷ' },
];

const GROUP_COLOR_HEX: Record<string, string> = Object.fromEntries(
  G8_COST_GROUPS.map((g) => [g.id, g.accentHex])
);

export function AllocationView({
  model,
  result,
  granularity,
  onChangeGranularity,
  onChange,
}: AllocationViewProps) {
  const [unit, setUnit] = useState<CurrencyDisplayUnit>('billion');
  const [colWidth, setColWidth] = useState<number>(68);
  const [leftPaneWidth, setLeftPaneWidth] = useState<number>(680);
  const dragRef = useRef<{ startX: number; startW: number } | null>(null);
  const { scheduleTasks, periods, costRows, costMatrixByItem, metrics } = result;

  // Dynamic time unit conversion synced with granularity
  const timeUnitMeta = useMemo(() => {
    switch (granularity) {
      case 'day':
        return { short: 'ng', factorFromMonth: 30, stepMonth: 0.5, dec: 0 };
      case 'quarter':
        return { short: 'quý', factorFromMonth: 1 / 3, stepMonth: 3, dec: 1 };
      case 'year':
        return { short: 'năm', factorFromMonth: 1 / 12, stepMonth: 6, dec: 2 };
      default:
        return { short: 'th', factorFromMonth: 1, stepMonth: 1, dec: 0 };
    }
  }, [granularity]);

  const toDisp = (months: number) => {
    const v = months * timeUnitMeta.factorFromMonth;
    return Number(v.toFixed(timeUnitMeta.dec));
  };
  const fromDisp = (dispVal: number) => {
    return dispVal / timeUnitMeta.factorFromMonth;
  };

  const handleDividerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startW: leftPaneWidth };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const next = Math.max(420, Math.min(960, dragRef.current.startW + (ev.clientX - dragRef.current.startX)));
      setLeftPaneWidth(next);
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const totalPeriods = periods.length;
  const maxMonth = Math.max(12, ...scheduleTasks.map((t) => t.endMonth));
  const timelineWidthPx = Math.max(520, totalPeriods * colWidth);
  const rowHeight = 36;
  const ganttHeight = Math.max(160, scheduleTasks.length * rowHeight + 20);

  const monthToX = (m: number) => {
    if (maxMonth <= 0) return 0;
    return (m / maxMonth) * timelineWidthPx;
  };

  const taskPosMap = useMemo(() => {
    const map = new Map<string, { xStart: number; xEnd: number; yMid: number }>();
    scheduleTasks.forEach((t, idx) => {
      map.set(t.itemId, {
        xStart: monthToX(t.startMonth),
        xEnd: Math.max(monthToX(t.startMonth) + 8, monthToX(t.endMonth)),
        yMid: 10 + idx * rowHeight + rowHeight / 2,
      });
    });
    return map;
  }, [scheduleTasks, timelineWidthPx, maxMonth]);

  const updateSchedule = (itemId: string, patch: Partial<CostItemSchedule>) => {
    onChange({
      ...model,
      costItems: model.costItems.map((it) =>
        it.id === itemId ? { ...it, schedule: { ...it.schedule, ...patch } } : it
      ),
    });
  };

  const handleCellOverride = (itemId: string, periodKey: string, rawVal: string) => {
    const trimmed = rawVal.trim();
    const existing = { ...(model.manualPeriodOverrides[itemId] ?? {}) };
    if (trimmed === '') {
      delete existing[periodKey];
    } else {
      const parsed = Number(trimmed);
      if (!Number.isFinite(parsed) || parsed < 0) return;
      // Convert entered display unit back to billion VND stored in engine
      const billionVal =
        unit === 'vnd' ? parsed / 1_000_000_000 : unit === 'million' ? parsed / 1000 : parsed;
      existing[periodKey] = billionVal;
    }
    const nextOverrides = { ...model.manualPeriodOverrides };
    if (Object.keys(existing).length === 0) {
      delete nextOverrides[itemId];
    } else {
      nextOverrides[itemId] = existing;
    }
    onChange({ ...model, manualPeriodOverrides: nextOverrides });
  };

  const unlockCell = (itemId: string, periodKey: string) => {
    const existing = { ...(model.manualPeriodOverrides[itemId] ?? {}) };
    delete existing[periodKey];
    const nextOverrides = { ...model.manualPeriodOverrides };
    if (Object.keys(existing).length === 0) delete nextOverrides[itemId];
    else nextOverrides[itemId] = existing;
    onChange({ ...model, manualPeriodOverrides: nextOverrides });
  };

  const clearAllOverrides = () => {
    onChange({ ...model, manualPeriodOverrides: {} });
  };

  const totalOverrideCount = Object.values(model.manualPeriodOverrides).reduce(
    (sum, rec) => sum + Object.keys(rec).length,
    0
  );

  // Build aligned chart data matching periods 1-to-1
  const chartData = periods.map((p) => ({
    label: p.shortLabel,
    land: Number(p.costByGroup.land.toFixed(2)),
    xd: Number(p.costByGroup.construction.toFixed(2)),
    tb: Number(p.costByGroup.equipment.toFixed(2)),
    soft: Number((p.costByGroup.qlda + p.costByGroup.consulting + p.costByGroup.other).toFixed(2)),
    dp: Number((p.contingencyQty + p.escalation).toFixed(2)),
    cum: Number(p.totalCapexNoIdcCumulative.toFixed(2)),
  }));

  const handleFitZoom = () => {
    const target = Math.max(36, Math.min(110, Math.floor(820 / Math.max(1, totalPeriods))));
    setColWidth(target);
  };

  return (
    <div className="space-y-5">
      {/* MS Project-style Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
            {GRANULARITY_OPTS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onChangeGranularity(g.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  granularity === g.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 border border-slate-200 rounded-lg px-1.5 py-0.5 bg-slate-50">
            <button
              type="button"
              onClick={() => setColWidth((w) => Math.max(32, w - 12))}
              className="p-1 text-slate-600 hover:text-slate-900"
              title="Thu nhỏ trục thời gian"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-[11px] font-mono text-slate-600 w-10 text-center">{colWidth}px</span>
            <button
              type="button"
              onClick={() => setColWidth((w) => Math.min(140, w + 12))}
              className="p-1 text-slate-600 hover:text-slate-900"
              title="Phóng to trục thời gian"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitZoom}
              className="px-1.5 py-0.5 text-[11px] font-medium text-teal-800 hover:bg-teal-50 rounded"
            >
              Fit
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500">Đơn vị:</span>
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg">
              {UNIT_OPTS.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setUnit(u.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md ${
                    unit === u.id ? 'bg-teal-700 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {u.label}
                </button>
              ))}
            </div>
          </div>

          {totalOverrideCount > 0 && (
            <button
              type="button"
              onClick={clearAllOverrides}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Mở khóa {totalOverrideCount} ô ghi đè
            </button>
          )}
        </div>
      </section>

      {/* Overflow Warning Banner */}
      {metrics.overrideOverflowItems && metrics.overrideOverflowItems.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">
              Cảnh báo vượt tổng mức ngân sách do ghi đè thủ công:
            </div>
            <div className="mt-1 space-y-0.5">
              {metrics.overrideOverflowItems.map((ov) => (
                <div key={ov.itemId}>
                  Hạng mục <strong className="font-mono">{ov.code}</strong>: tổng các ô đã khóa là{' '}
                  <strong className="font-mono">{fmtBillion(ov.manualSum, 2)} tỷ</strong>, vượt ngân sách gốc{' '}
                  <strong className="font-mono">{fmtBillion(ov.budget, 2)} tỷ</strong>.
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MS PROJECT SPLIT VIEW: Task Grid (Left) + Timeline Gantt & Aligned Capital Need Chart (Right) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-slate-800 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold">
            Tiến độ Tổng thể CPM & Biểu đồ Nhu cầu vốn theo kỳ (đồng bộ trục ngang)
          </span>
          <span className="text-slate-300 font-mono">
            {totalPeriods} kỳ · Tổng thời lượng: {metrics.totalDurationMonths} tháng · TMĐT chưa IDC: {fmtBillion(metrics.prelimTmdtWithVat, 1)} tỷ
          </span>
        </div>

        <div className="flex flex-col xl:flex-row relative">
          {/* LEFT: MS Project Task Grid with unit-synced inputs, -/+ steppers & resizable width */}
          <div
            style={{ width: undefined }}
            className="w-full xl:w-[var(--left-pane-w)] shrink-0 border-b xl:border-b-0 border-slate-300 overflow-x-auto bg-white"
            data-left-pane
          >
            <style>{`@media (min-width: 1280px) { [data-left-pane] { width: ${leftPaneWidth}px; } }`}</style>
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                <tr className="h-9">
                  <th className="px-2 py-1 font-semibold w-12">Mã</th>
                  <th className="px-2 py-1 font-semibold min-w-[140px]">Khoản mục chi phí</th>
                  <th className="px-1 py-1 font-semibold text-center w-[92px]">BĐ ({timeUnitMeta.short})</th>
                  <th className="px-1 py-1 font-semibold text-center w-[54px]">KT ({timeUnitMeta.short})</th>
                  <th className="px-1 py-1 font-semibold text-center w-[92px]">DVT ({timeUnitMeta.short})</th>
                  <th className="px-1.5 py-1 font-semibold w-[66px]">Tiền nhiệm</th>
                  <th className="px-1 py-1 font-semibold w-[46px]">LK</th>
                  <th className="px-1 py-1 font-semibold text-center w-[84px]">Lag ({timeUnitMeta.short})</th>
                  <th className="px-1 py-1 font-semibold w-[74px]">Phân bổ</th>
                  <th className="px-2 py-1 font-semibold text-right w-[70px]">Tổng CP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scheduleTasks.map((task) => {
                  const rawItem = model.costItems.find((i) => i.id === task.itemId);
                  if (!rawItem) return null;
                  const s = rawItem.schedule;
                  return (
                    <tr key={task.itemId} className="h-[36px] hover:bg-slate-50">
                      <td className="px-2 font-mono font-bold text-slate-800">{task.code}</td>
                      <td className="px-2 truncate max-w-[155px] font-medium text-slate-900" title={task.name}>
                        {task.name}
                      </td>
                      {/* Start stepper + direct numeric input */}
                      <td className="px-0.5 text-center">
                        <div className="inline-flex items-center border border-slate-200 rounded bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              updateSchedule(task.itemId, {
                                startMonth: Math.max(0, Number((s.startMonth - timeUnitMeta.stepMonth).toFixed(2))),
                              })
                            }
                            className="px-1 py-0.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <input
                            type="number"
                            value={toDisp(s.startMonth)}
                            step={granularity === 'day' ? 15 : granularity === 'quarter' ? 0.5 : granularity === 'year' ? 0.25 : 1}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              if (!Number.isFinite(raw)) return;
                              updateSchedule(task.itemId, { startMonth: Math.max(0, Number(fromDisp(raw).toFixed(2))) });
                            }}
                            className="font-mono w-10 text-center tabular-nums text-[10px] py-0.5 focus:outline-none focus:bg-teal-50"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSchedule(task.itemId, {
                                startMonth: Number((s.startMonth + timeUnitMeta.stepMonth).toFixed(2)),
                              })
                            }
                            className="px-1 py-0.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-1 font-mono text-center text-slate-600 tabular-nums">
                        {toDisp(task.endMonth)}
                      </td>
                      {/* Duration stepper + direct numeric input */}
                      <td className="px-0.5 text-center">
                        <div className="inline-flex items-center border border-slate-200 rounded bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              updateSchedule(task.itemId, {
                                durationMonths: Math.max(0.5, Number((s.durationMonths - timeUnitMeta.stepMonth).toFixed(2))),
                              })
                            }
                            className="px-1 py-0.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <input
                            type="number"
                            value={toDisp(s.durationMonths)}
                            step={granularity === 'day' ? 15 : granularity === 'quarter' ? 0.5 : granularity === 'year' ? 0.25 : 1}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              if (!Number.isFinite(raw)) return;
                              updateSchedule(task.itemId, { durationMonths: Math.max(0.5, Number(fromDisp(raw).toFixed(2))) });
                            }}
                            className="font-mono w-10 text-center tabular-nums text-[10px] py-0.5 focus:outline-none focus:bg-teal-50"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSchedule(task.itemId, {
                                durationMonths: Number((s.durationMonths + timeUnitMeta.stepMonth).toFixed(2)),
                              })
                            }
                            className="px-1 py-0.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-1">
                        <select
                          value={s.predecessorId ?? ''}
                          onChange={(e) =>
                            updateSchedule(task.itemId, { predecessorId: e.target.value || undefined })
                          }
                          className="w-full px-1 py-0.5 border border-slate-200 rounded text-[10px] bg-white"
                        >
                          <option value="">—</option>
                          {model.costItems
                            .filter((o) => o.id !== task.itemId)
                            .map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.code}
                              </option>
                            ))}
                        </select>
                      </td>
                      <td className="px-1">
                        <select
                          value={s.linkType}
                          onChange={(e) => updateSchedule(task.itemId, { linkType: e.target.value as CpmLinkType })}
                          className="w-full px-0.5 py-0.5 border border-slate-200 rounded text-[10px] bg-white font-mono"
                        >
                          <option value="FS">FS</option>
                          <option value="SS">SS</option>
                          <option value="FF">FF</option>
                          <option value="SF">SF</option>
                        </select>
                      </td>
                      {/* Lag stepper + direct numeric input */}
                      <td className="px-0.5 text-center">
                        <div className="inline-flex items-center border border-slate-200 rounded bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              updateSchedule(task.itemId, {
                                lagMonths: Number((s.lagMonths - timeUnitMeta.stepMonth).toFixed(2)),
                              })
                            }
                            className="px-0.5 py-0.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                          <input
                            type="number"
                            value={toDisp(s.lagMonths)}
                            step={granularity === 'day' ? 15 : granularity === 'quarter' ? 0.5 : granularity === 'year' ? 0.25 : 1}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              if (!Number.isFinite(raw)) return;
                              updateSchedule(task.itemId, { lagMonths: Number(fromDisp(raw).toFixed(2)) });
                            }}
                            className="font-mono w-9 text-center tabular-nums text-[10px] py-0.5 focus:outline-none focus:bg-teal-50"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateSchedule(task.itemId, {
                                lagMonths: Number((s.lagMonths + timeUnitMeta.stepMonth).toFixed(2)),
                              })
                            }
                            className="px-0.5 py-0.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-1">
                        <select
                          value={s.curve}
                          onChange={(e) => updateSchedule(task.itemId, { curve: e.target.value as DistributionCurve })}
                          className="w-full px-1 py-0.5 border border-slate-200 rounded text-[10px] bg-white"
                        >
                          {(Object.keys(CURVE_LABELS) as DistributionCurve[]).map((c) => (
                            <option key={c} value={c}>
                              {CURVE_LABELS[c]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 font-mono text-right font-semibold text-slate-900 tabular-nums">
                        {fmtMoney(task.totalWithVat, unit, unit === 'billion' ? 1 : 0)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Draggable Split-Pane Resize Handle */}
          <div
            onPointerDown={handleDividerPointerDown}
            title="Kéo để thay đổi độ rộng bảng tiến độ"
            className="hidden xl:flex w-2 shrink-0 cursor-col-resize bg-slate-200 hover:bg-teal-500 transition-colors items-center justify-center text-slate-500 hover:text-white select-none"
          >
            <GripVertical className="w-3 h-3" />
          </div>

          {/* RIGHT: SHARED HORIZONTAL SCROLL CONTAINER (Gantt + Aligned Stacked Chart Below!) */}
          <div className="flex-1 min-w-0 overflow-x-auto bg-slate-50/50">
            <div style={{ width: timelineWidthPx }}>
              {/* Period Header Ruler */}
              <div className="flex h-9 border-b border-slate-300 bg-slate-100 text-[10px] font-mono text-slate-700">
                {periods.map((p) => (
                  <div
                    key={p.key}
                    style={{ width: colWidth }}
                    className="shrink-0 border-r border-slate-200 flex items-center justify-center truncate px-0.5 font-semibold"
                    title={p.label}
                  >
                    {p.shortLabel}
                  </div>
                ))}
              </div>

              {/* SVG Gantt Timeline */}
              <svg width={timelineWidthPx} height={ganttHeight} className="block bg-white">
                {/* Vertical period grid lines */}
                {periods.map((p, idx) => (
                  <line
                    key={p.key}
                    x1={idx * colWidth}
                    y1={0}
                    x2={idx * colWidth}
                    y2={ganttHeight}
                    stroke="#e2e8f0"
                    strokeWidth={1}
                  />
                ))}
                {/* Horizontal row dividers */}
                {scheduleTasks.map((t, idx) => (
                  <line
                    key={`h-${t.itemId}`}
                    x1={0}
                    y1={10 + (idx + 1) * rowHeight}
                    x2={timelineWidthPx}
                    y2={10 + (idx + 1) * rowHeight}
                    stroke="#f1f5f9"
                    strokeWidth={1}
                  />
                ))}
                {/* CPM Dependency Connector Arrows */}
                {scheduleTasks.map((t) => {
                  if (!t.predecessorId) return null;
                  const pPos = taskPosMap.get(t.predecessorId);
                  const cPos = taskPosMap.get(t.itemId);
                  if (!pPos || !cPos) return null;
                  const sx = t.linkType === 'SS' || t.linkType === 'SF' ? pPos.xStart : pPos.xEnd;
                  const ex = t.linkType === 'FF' || t.linkType === 'SF' ? cPos.xEnd : cPos.xStart;
                  const midX = sx + (ex >= sx ? 8 : -8);
                  const dPath = `M ${sx} ${pPos.yMid} L ${midX} ${pPos.yMid} L ${midX} ${cPos.yMid} L ${ex} ${cPos.yMid}`;
                  return (
                    <path
                      key={`dep-${t.itemId}`}
                      d={dPath}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth={1.2}
                      strokeDasharray="3 2"
                    />
                  );
                })}
                {/* Gantt Task Bars */}
                {scheduleTasks.map((t) => {
                  const pos = taskPosMap.get(t.itemId);
                  if (!pos) return null;
                  const barW = Math.max(10, pos.xEnd - pos.xStart);
                  const fill = GROUP_COLOR_HEX[t.group] ?? '#0f766e';
                  return (
                    <g key={t.itemId}>
                      <rect
                        x={pos.xStart}
                        y={pos.yMid - 10}
                        width={barW}
                        height={20}
                        rx={4}
                        fill={fill}
                        opacity={t.isCritical ? 1 : 0.88}
                      />
                      {t.isCritical && (
                        <rect
                          x={pos.xStart}
                          y={pos.yMid - 10}
                          width={barW}
                          height={20}
                          rx={4}
                          fill="none"
                          stroke="#dc2626"
                          strokeWidth={1.5}
                        />
                      )}
                      <text
                        x={pos.xStart + 6}
                        y={pos.yMid + 3.5}
                        fill="#ffffff"
                        fontSize={10}
                        fontFamily="monospace"
                        fontWeight={600}
                      >
                        {t.code}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* ALIGNED CAPITAL NEED & S-CURVE CHART DIRECTLY BELOW GANTT */}
              <div className="border-t-2 border-slate-300 bg-white pt-2 pb-1">
                <div className="px-3 pb-1 text-[11px] font-semibold text-slate-700">
                  Biểu đồ Nhu cầu vốn xếp tầng & Đường cong S-Curve lũy kế (khớp từng cột kỳ bên trên, đơn vị: tỷ đ)
                </div>
                <ComposedChart
                  width={timelineWidthPx}
                  height={210}
                  data={chartData}
                  margin={{ top: 8, right: 0, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#475569' }} />
                  <YAxis yAxisId="left" hide />
                  <YAxis yAxisId="right" orientation="right" hide />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 2)} tỷ`, String(name)]}
                    contentStyle={{ fontSize: 11, borderRadius: 8, borderColor: '#cbd5e1' }}
                  />
                  <Bar yAxisId="left" dataKey="land" stackId="a" name="Đất" fill="#312e81" maxBarSize={colWidth * 0.65} />
                  <Bar yAxisId="left" dataKey="xd" stackId="a" name="Xây dựng" fill="#0f766e" maxBarSize={colWidth * 0.65} />
                  <Bar yAxisId="left" dataKey="tb" stackId="a" name="Thiết bị" fill="#0e7490" maxBarSize={colWidth * 0.65} />
                  <Bar yAxisId="left" dataKey="soft" stackId="a" name="QLDA/TV/Khác" fill="#475569" maxBarSize={colWidth * 0.65} />
                  <Bar yAxisId="left" dataKey="dp" stackId="a" name="DP1+Trượt giá" fill="#d97706" maxBarSize={colWidth * 0.65} />
                  <Line yAxisId="right" type="monotone" dataKey="cum" name="Lũy kế S-Curve" stroke="#0f172a" strokeWidth={2} dot={false} />
                </ComposedChart>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FULL EDITABLE ALLOCATION MATRIX WITH SMART REBALANCING */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-teal-800 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="font-semibold">
            Bảng phân bổ chi phí chi tiết theo từng kỳ — Đơn vị hiển thị: {unitLabel(unit)}
          </div>
          <div className="text-teal-100 text-[11px]">
            Ghi đè 1 ô bất kỳ sẽ <strong className="text-white">khóa ô đó</strong> và tự động phân bổ lại phần còn lại để khớp tổng TMĐT.
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[11px] text-right border-collapse">
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 text-left font-semibold min-w-[200px] border-r border-slate-200">
                  Khoản mục chi phí
                </th>
                <th className="px-2 py-2 font-semibold min-w-[95px] border-r border-slate-200">
                  Tổng ({unitLabel(unit).split(' ')[0]})
                </th>
                {periods.map((p) => (
                  <th key={p.key} className="px-1.5 py-2 font-mono font-semibold min-w-[82px]">
                    {p.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {costRows.map((row) => {
                const arr = costMatrixByItem[row.item.id] ?? [];
                const itemOverrides = model.manualPeriodOverrides[row.item.id] ?? {};
                return (
                  <tr key={row.item.id} className="hover:bg-slate-50">
                    <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-medium text-slate-900 border-r border-slate-200 truncate max-w-[220px]">
                      <span className="font-mono text-slate-500 mr-1">{row.item.code}</span>
                      {row.item.name}
                    </td>
                    <td className="px-2 py-1.5 font-mono font-bold text-slate-900 border-r border-slate-200 tabular-nums">
                      {fmtMoney(row.baseWithVat, unit, unit === 'billion' ? 2 : 0)}
                    </td>
                    {periods.map((p, idx) => {
                      const valBillion = arr[idx] ?? 0;
                      const isLocked = itemOverrides[p.key] !== undefined;
                      const displayStr =
                        valBillion === 0 && !isLocked
                          ? ''
                          : String(
                              unit === 'vnd'
                                ? Math.round(valBillion * 1_000_000_000)
                                : unit === 'million'
                                ? Math.round(valBillion * 1000)
                                : Number(valBillion.toFixed(2))
                            );
                      return (
                        <td
                          key={p.key}
                          className={`p-0.5 relative ${isLocked ? 'bg-amber-50' : ''}`}
                        >
                          <div className="flex items-center">
                            {isLocked && (
                              <button
                                type="button"
                                onClick={() => unlockCell(row.item.id, p.key)}
                                title="Nhấn để mở khóa ô ghi đè"
                                className="text-amber-600 hover:text-amber-900 pl-0.5 shrink-0"
                              >
                                <Lock className="w-2.5 h-2.5" />
                              </button>
                            )}
                            <input
                              type="number"
                              value={displayStr}
                              placeholder="0"
                              onChange={(e) => handleCellOverride(row.item.id, p.key, e.target.value)}
                              className={`w-full px-1 py-1 font-mono text-right text-[11px] bg-transparent rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-teal-600 ${
                                isLocked ? 'font-bold text-amber-900' : 'text-slate-700'
                              }`}
                            />
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-800 text-white font-mono font-semibold">
              <tr>
                <td className="sticky left-0 z-10 bg-slate-800 px-3 py-2 text-left border-r border-slate-700">
                  Tổng chi ĐT (+DP1+DP2)
                </td>
                <td className="px-2 py-2 border-r border-slate-700 tabular-nums">
                  {fmtMoney(metrics.prelimTmdtWithVat, unit, unit === 'billion' ? 2 : 0)}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-1.5 py-2 tabular-nums">
                    {p.totalCapexNoIdc > 0.001
                      ? fmtMoney(p.totalCapexNoIdc, unit, unit === 'billion' ? 1 : 0)
                      : '—'}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
