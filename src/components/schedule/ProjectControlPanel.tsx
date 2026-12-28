import React, { useMemo } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Filter,
  Info,
  ShieldAlert,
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
import type { BuildingBlockDef, CostGroupId } from '../../types/fs';
import type {
  AlertSeverity,
  ControlAlertItem,
  CostAllocationResult,
  CpmScheduleResult,
  ScheduleLang,
  ScheduleTask,
} from '../../types/schedule';
import { type CurrencyDisplayUnit, fmtMoney, unitLabel } from '../../utils/format';
import { SCHEDULE_I18N } from '../../utils/scheduleI18n';

interface ProjectControlPanelProps {
  lang: ScheduleLang;
  unit: CurrencyDisplayUnit;
  cpm: CpmScheduleResult;
  tasks: ScheduleTask[];
  allocation: CostAllocationResult;
  blocks: BuildingBlockDef[];
  alerts: ControlAlertItem[];
  wbsGroupFilter: string;
  blockFilter: string;
  costGroupFilter: 'all' | CostGroupId;
  timeRangeStart: string;
  timeRangeEnd: string;
  onChangeWbsGroupFilter: (v: string) => void;
  onChangeBlockFilter: (v: string) => void;
  onChangeCostGroupFilter: (v: 'all' | CostGroupId) => void;
  onChangeTimeRange: (start: string, end: string) => void;
  onTraceAlert: (alert: ControlAlertItem) => void;
}

const SEV_STYLE: Record<AlertSeverity, string> = {
  critical: 'bg-rose-50 border-rose-300 text-rose-950',
  high: 'bg-orange-50 border-orange-300 text-orange-950',
  medium: 'bg-amber-50 border-amber-200 text-amber-950',
  info: 'bg-sky-50 border-sky-200 text-sky-950',
};

function SevIcon({ sev }: { sev: AlertSeverity }) {
  if (sev === 'critical') return <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
  if (sev === 'high') return <AlertTriangle className="w-3.5 h-3.5 text-orange-600 shrink-0" />;
  if (sev === 'medium') return <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
  return <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />;
}

export function ProjectControlPanel({
  lang,
  unit,
  cpm,
  tasks,
  allocation,
  blocks,
  alerts,
  wbsGroupFilter,
  blockFilter,
  costGroupFilter,
  timeRangeStart,
  timeRangeEnd,
  onChangeWbsGroupFilter,
  onChangeBlockFilter,
  onChangeCostGroupFilter,
  onChangeTimeRange,
  onTraceAlert,
}: ProjectControlPanelProps) {
  const t = SCHEDULE_I18N[lang];
  const summaryGroups = useMemo(() => tasks.filter((tk) => tk.taskType === 'summary'), [tasks]);

  // Filtered cost rows for KPI cards
  const filteredRows = useMemo(
    () =>
      allocation.rows.filter((r) => {
        if (costGroupFilter !== 'all' && r.group !== costGroupFilter) return false;
        if (blockFilter !== 'all' && !r.linkedBlockIds.includes(blockFilter)) return false;
        return true;
      }),
    [allocation.rows, costGroupFilter, blockFilter]
  );

  const kpiApproved = filteredRows.reduce((s, r) => s + r.approvedBudget, 0);
  const kpiRevised = filteredRows.reduce((s, r) => s + r.revisedBudget, 0);
  const kpiCommitted = filteredRows.reduce((s, r) => s + r.committedCost, 0);
  const kpiActAcc = filteredRows.reduce((s, r) => s + r.actualAccrualTotal, 0);
  const kpiActPay = filteredRows.reduce((s, r) => s + r.actualPaymentTotal, 0);
  const kpiFac = filteredRows.reduce((s, r) => s + r.forecastAccrualTotal, 0);
  const kpiEtc = filteredRows.reduce((s, r) => s + r.remainingCost, 0);
  const kpiVar = kpiFac - kpiApproved;

  // Filtered alerts
  const filteredAlerts = useMemo(
    () =>
      alerts.filter((a) => {
        if (wbsGroupFilter !== 'all' && a.wbsGroup && a.wbsGroup !== wbsGroupFilter) return false;
        if (costGroupFilter !== 'all' && a.costGroup && a.costGroup !== costGroupFilter) return false;
        if (blockFilter !== 'all' && a.blockId && a.blockId !== blockFilter) return false;
        return true;
      }),
    [alerts, wbsGroupFilter, costGroupFilter, blockFilter]
  );

  // Filtered mini Cash Flow chart (Plan vs Actual vs Forecast)
  const chartData = useMemo(() => {
    const allowedIdx = allocation.periods
      .map((p, idx) => ({ p, idx }))
      .filter(({ p }) => {
        if (timeRangeStart && p.key < timeRangeStart) return false;
        if (timeRangeEnd && p.key > timeRangeEnd) return false;
        return true;
      });
    return allowedIdx.map(({ p, idx }) => {
      let planPay = 0;
      let actPay = 0;
      let fcstPay = 0;
      let actAcc = 0;
      for (const r of filteredRows) {
        planPay += r.paymentByPeriod[idx] ?? 0;
        actPay += r.actualPaymentByPeriod[idx] ?? 0;
        fcstPay += r.forecastPaymentByPeriod[idx] ?? 0;
        actAcc += r.actualAccrualByPeriod[idx] ?? 0;
      }
      return {
        label: p.shortLabel,
        planPay: Number(planPay.toFixed(2)),
        actPay: Number(actPay.toFixed(2)),
        fcstPay: Number(fcstPay.toFixed(2)),
        actAcc: Number(actAcc.toFixed(2)),
      };
    });
  }, [allocation.periods, filteredRows, timeRangeStart, timeRangeEnd]);

  const progressDelta = Number((cpm.overallActualProgressPct - cpm.overallPlannedProgressPct).toFixed(1));
  const dp = unit === 'billion' ? 2 : 0;

  return (
    <div className="p-4 space-y-4 text-xs">
      {/* Cross-Dashboard Filters */}
      <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
        <span className="inline-flex items-center gap-1 font-bold text-slate-800 mr-1">
          <Filter className="w-3.5 h-3.5 text-teal-700" />
        </span>

        <label className="inline-flex items-center gap-1">
          <span className="text-[11px] text-slate-600">{t.filterTime}</span>
          <select
            value={timeRangeStart}
            onChange={(e) => onChangeTimeRange(e.target.value, timeRangeEnd)}
            className="px-1.5 py-0.5 rounded border border-slate-300 bg-white font-mono text-[10.5px]"
          >
            <option value="">{t.all}</option>
            {allocation.periods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.shortLabel}
              </option>
            ))}
          </select>
          <span>→</span>
          <select
            value={timeRangeEnd}
            onChange={(e) => onChangeTimeRange(timeRangeStart, e.target.value)}
            className="px-1.5 py-0.5 rounded border border-slate-300 bg-white font-mono text-[10.5px]"
          >
            <option value="">{t.all}</option>
            {allocation.periods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.shortLabel}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1">
          <span className="text-[11px] text-slate-600">{t.filterWbs}</span>
          <select
            value={wbsGroupFilter}
            onChange={(e) => onChangeWbsGroupFilter(e.target.value)}
            className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px] max-w-[160px]"
          >
            <option value="all">{t.all}</option>
            {summaryGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.wbsCode}. {g.name}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1">
          <span className="text-[11px] text-slate-600">{t.filterBlock}</span>
          <select
            value={blockFilter}
            onChange={(e) => onChangeBlockFilter(e.target.value)}
            className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px] max-w-[140px]"
          >
            <option value="all">{t.all}</option>
            {blocks.map((blk) => (
              <option key={blk.id} value={blk.id}>
                {blk.name}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1">
          <span className="text-[11px] text-slate-600">{t.filterCostGroup}</span>
          <select
            value={costGroupFilter}
            onChange={(e) => onChangeCostGroupFilter(e.target.value as 'all' | CostGroupId)}
            className="px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px]"
          >
            <option value="all">{t.all}</option>
            {G8_COST_GROUPS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.symbol}
              </option>
            ))}
          </select>
        </label>

        {(wbsGroupFilter !== 'all' || blockFilter !== 'all' || costGroupFilter !== 'all' || timeRangeStart || timeRangeEnd) && (
          <button
            type="button"
            onClick={() => {
              onChangeWbsGroupFilter('all');
              onChangeBlockFilter('all');
              onChangeCostGroupFilter('all');
              onChangeTimeRange('', '');
            }}
            className="ml-auto px-2 py-0.5 rounded bg-slate-200 hover:bg-slate-300 text-[10.5px] font-medium"
          >
            Reset
          </button>
        )}
      </div>

      {/* 8 Compact Tabular Control KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2">
        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-[10px] text-slate-500">{t.progressPlannedVsActual}</div>
          <div className="text-sm font-bold font-mono text-slate-900">
            {cpm.overallActualProgressPct}% / {cpm.overallPlannedProgressPct}%
          </div>
          <div className={`text-[10px] font-mono font-semibold ${progressDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {progressDelta >= 0 ? `+${progressDelta}%` : `${progressDelta}%`}
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-rose-50/70 border border-rose-200">
          <div className="text-[10px] text-rose-700">{t.criticalAndDelayed}</div>
          <div className="text-sm font-bold font-mono text-rose-900">
            {cpm.criticalTaskIds.length} / {cpm.delayedTaskIds.length}
          </div>
          <div className="text-[10px] text-rose-700 font-mono">
            {cpm.activeBaseline ? cpm.activeBaseline.code : 'No BL'}
          </div>
        </div>

        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
          <div className="text-[10px] text-slate-500">{t.approvedBudget}</div>
          <div className="text-sm font-bold font-mono text-slate-900">
            {fmtMoney(kpiApproved, unit, dp)}
          </div>
          <div className="text-[10px] text-slate-400">{unitLabel(unit)}</div>
        </div>

        <div className="p-2.5 rounded-lg bg-indigo-50/60 border border-indigo-200">
          <div className="text-[10px] text-indigo-700">{t.revisedBudget}</div>
          <div className="text-sm font-bold font-mono text-indigo-950">
            {fmtMoney(kpiRevised, unit, dp)}
          </div>
          <div className="text-[10px] text-indigo-600">{unitLabel(unit)}</div>
        </div>

        <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200">
          <div className="text-[10px] text-amber-800">{t.committedCost}</div>
          <div className="text-sm font-bold font-mono text-amber-950">
            {fmtMoney(kpiCommitted, unit, dp)}
          </div>
          <div className="text-[10px] text-amber-700">{unitLabel(unit)}</div>
        </div>

        <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200">
          <div className="text-[10px] text-sky-700">{t.actualAccrual}</div>
          <div className="text-sm font-bold font-mono text-sky-950">
            {fmtMoney(kpiActAcc, unit, dp)}
          </div>
          <div className="text-[10px] text-sky-700">{unitLabel(unit)}</div>
        </div>

        <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200">
          <div className="text-[10px] text-teal-700">{t.actualPayment}</div>
          <div className="text-sm font-bold font-mono text-teal-950">
            {fmtMoney(kpiActPay, unit, dp)}
          </div>
          <div className="text-[10px] text-teal-700">{unitLabel(unit)}</div>
        </div>

        <div className={`p-2.5 rounded-lg border ${kpiVar > 0.05 ? 'bg-rose-50 border-rose-300' : 'bg-emerald-50 border-emerald-200'}`}>
          <div className="text-[10px] text-slate-600">{t.forecastAtCompletion}</div>
          <div className="text-sm font-bold font-mono text-slate-900">
            {fmtMoney(kpiFac, unit, dp)}
          </div>
          <div className={`text-[10px] font-mono font-semibold ${kpiVar > 0.05 ? 'text-rose-700' : 'text-emerald-700'}`}>
            ETC {fmtMoney(kpiEtc, unit, unit === 'billion' ? 1 : 0)} · {kpiVar >= 0 ? '+' : ''}
            {fmtMoney(kpiVar, unit, dp)}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Planned vs Actual vs Forecast Cash Flow Chart + Traceable Risk/Alert List */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        <div className="xl:col-span-7 border border-slate-200 rounded-lg p-3 bg-white">
          <div className="text-[11px] font-bold text-slate-800 mb-2">
            Planned vs Actual vs Forecast Cash Flow ({unitLabel(unit)})
          </div>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip formatter={(val: unknown, name: unknown) => [`${Number(val).toFixed(2)} tỷ`, String(name)]} />
                <Bar dataKey="planPay" name={t.plannedPayment} fill="#cbd5e1" radius={[2, 2, 0, 0]} />
                <Bar dataKey="actPay" name={t.actualPayment} fill="#0f766e" radius={[2, 2, 0, 0]} />
                <Line type="monotone" dataKey="fcstPay" name={t.forecastPayment} stroke="#d97706" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="actAcc" name={t.actualAccrual} stroke="#0284c7" strokeWidth={1.6} strokeDasharray="3 2" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 border border-slate-200 rounded-lg p-3 bg-white flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-slate-800">
              {t.alertsTitle} ({filteredAlerts.length})
            </span>
            <span className="text-[10px] text-slate-400">{t.clickToTrace}</span>
          </div>
          <div className="space-y-1.5 overflow-y-auto max-h-[220px] pr-1">
            {filteredAlerts.length === 0 ? (
              <div className="p-4 text-center text-emerald-700 bg-emerald-50 rounded border border-emerald-200 flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> {t.noAlerts}
              </div>
            ) : (
              filteredAlerts.map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onTraceAlert(al)}
                  className={`w-full text-left p-2 rounded border transition-colors hover:brightness-95 flex items-start gap-2 ${SEV_STYLE[al.severity]}`}
                >
                  <SevIcon sev={al.severity} />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-bold leading-snug flex items-center justify-between gap-1">
                      <span className="truncate">{al.title}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0 opacity-70" />
                    </div>
                    <div className="text-[10px] opacity-85 leading-snug mt-0.5">{al.detail}</div>
                    <div className="text-[9.5px] opacity-70 italic mt-0.5">{al.rootCause}</div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
