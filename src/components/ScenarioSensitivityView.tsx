import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  FsResult,
  PeriodGranularity,
  ProjectModel,
  ScenarioId,
  ScenarioOverrides,
  SurfaceAxisKey,
} from '../types/fs';
import { fmtBillion, fmtPct, fmtShortBillion } from '../utils/format';
import { computeSensitivity3DSurface } from '../utils/fsEngine';
import { CashflowTables } from './CashflowTables';

interface ScenarioSensitivityViewProps {
  model: ProjectModel;
  allResults: Record<ScenarioId, FsResult>;
  granularity: PeriodGranularity;
  onSelectScenario: (id: ScenarioId) => void;
  onUpdateScenario: (id: ScenarioId, patch: Partial<ScenarioOverrides>) => void;
}

const SCENARIO_ORDER: ScenarioId[] = ['base', 'downside', 'upside', 'custom'];

const AXIS_OPTIONS: Array<{ key: SurfaceAxisKey; label: string }> = [
  { key: 'build_cost', label: 'Chi phí XD (%)' },
  { key: 'sale_price', label: 'Giá bán (%)' },
  { key: 'exec_delay', label: 'Trễ tiến độ XD (tháng)' },
  { key: 'interest_rate', label: 'Lãi suất vay (%)' },
  { key: 'land_cost', label: 'Chi phí đất (%)' },
  { key: 'escalation', label: 'Trượt giá (%/năm)' },
];

export function ScenarioSensitivityView({
  model,
  allResults,
  granularity,
  onSelectScenario,
  onUpdateScenario,
}: ScenarioSensitivityViewProps) {
  const [xAxis, setXAxis] = useState<SurfaceAxisKey>('build_cost');
  const [zAxis, setZAxis] = useState<SurfaceAxisKey>('sale_price');
  const activeSc = model.scenarios[model.activeScenarioId];
  const activeResult = allResults[model.activeScenarioId] ?? allResults.base;

  // Live chart 1: Tiến độ & Biểu đồ Chi phí TMĐT
  const costScheduleChart = activeResult.periods.map((p) => ({
    label: p.shortLabel,
    land: Number((p.costByGroup.land ?? 0).toFixed(1)),
    xd: Number((p.costByGroup.construction ?? 0).toFixed(1)),
    tb: Number((p.costByGroup.equipment ?? 0).toFixed(1)),
    soft: Number(((p.costByGroup.qlda ?? 0) + (p.costByGroup.consulting ?? 0) + (p.costByGroup.other ?? 0)).toFixed(1)),
    dp: Number((p.contingencyQty + p.escalation).toFixed(1)),
    cum: Number(p.totalCapexNoIdcCumulative.toFixed(1)),
  }));

  // Live chart 2: Tiến độ Bán hàng, Doanh thu & Phân bổ vốn
  const salesFundingChart = activeResult.periods.map((p) => ({
    label: p.shortLabel,
    equity: Number(p.equityDrawdown.toFixed(1)),
    debt: Number(p.debtDrawdown.toFixed(1)),
    custUsed: Number(p.customerUsedForFunding.toFixed(1)),
    custCashIn: Number(p.customerCashIn.toFixed(1)),
    rev: Number(p.revenueRecognized.toFixed(1)),
  }));

  const comparisonChart = SCENARIO_ORDER.map((id) => {
    const r = allResults[id];
    return {
      name: r.scenario.name.replace(' (Base)', ''),
      tmdt: Number(r.metrics.fullTmdt.toFixed(0)),
      revenue: Number(r.metrics.totalRevenue.toFixed(0)),
      profit: Number(r.metrics.netProfitAfterTax.toFixed(0)),
      npv: Number(r.metrics.projectNpv.toFixed(0)),
    };
  });

  const surface = useMemo(
    () => computeSensitivity3DSurface(model, granularity, xAxis, zAxis),
    [model, granularity, xAxis, zAxis]
  );

  const cellStyle = (metric: 'npv' | 'irr' | 'roe', npv: number, irr: number | null, roe: number) => {
    const val = metric === 'npv' ? npv : metric === 'irr' ? irr ?? -99 : roe;
    if (metric === 'npv') {
      if (val >= 500) return 'bg-emerald-200/80 text-emerald-950 font-semibold';
      if (val >= 150) return 'bg-emerald-50 text-emerald-900';
      if (val >= 0) return 'bg-amber-50 text-amber-900';
      return 'bg-rose-100 text-rose-900 font-semibold';
    }
    if (val >= 22) return 'bg-emerald-200/80 text-emerald-950 font-semibold';
    if (val >= 14) return 'bg-emerald-50 text-emerald-900';
    if (val >= 8) return 'bg-amber-50 text-amber-900';
    return 'bg-rose-100 text-rose-900 font-semibold';
  };

  const renderCellVal = (metric: 'npv' | 'irr' | 'roe', npv: number, irr: number | null, roe: number) => {
    if (metric === 'npv') return fmtBillion(npv, 0);
    if (metric === 'irr') return fmtPct(irr, 1);
    return fmtPct(roe, 1);
  };

  const sliders: Array<{
    key: keyof ScenarioOverrides;
    label: string;
    min: number;
    max: number;
    step: number;
    unit: string;
  }> = [
    { key: 'landCostDeltaPct', label: 'Biến động chi phí Đất', min: -15, max: 30, step: 1, unit: '%' },
    { key: 'buildCostDeltaPct', label: 'Biến động chi phí XD', min: -15, max: 30, step: 1, unit: '%' },
    { key: 'equipCostDeltaPct', label: 'Biến động chi phí TB', min: -15, max: 30, step: 1, unit: '%' },
    { key: 'softCostDeltaPct', label: 'Biến động QLDA/TV/Khác', min: -20, max: 30, step: 1, unit: '%' },
    { key: 'prepDelayMonths', label: 'Lệch tiến độ Chuẩn bị', min: -6, max: 18, step: 1, unit: ' th' },
    { key: 'execDelayMonths', label: 'Lệch tiến độ Thi công', min: -6, max: 18, step: 1, unit: ' th' },
    { key: 'salesDelayMonths', label: 'Lệch thời điểm Mở bán', min: -6, max: 18, step: 1, unit: ' th' },
    { key: 'salePriceDeltaPct', label: 'Biến động Giá bán', min: -20, max: 25, step: 1, unit: '%' },
    { key: 'absorptionDeltaPct', label: 'Thay đổi Tỷ lệ hấp thụ', min: -30, max: 20, step: 1, unit: '%' },
    { key: 'escalationDeltaPct', label: 'Cộng thêm Trượt giá', min: -3, max: 6, step: 0.5, unit: '%/năm' },
    { key: 'interestRateDeltaPct', label: 'Biến động Lãi suất vay', min: -3, max: 6, step: 0.25, unit: '%' },
    { key: 'debtRatioDeltaPct', label: 'Thay đổi Trần tỷ lệ vay', min: -20, max: 20, step: 2, unit: '%' },
  ];

  const matrixConfigs: Array<{
    metric: 'npv' | 'irr' | 'roe';
    title: string;
    subtitle: string;
    headerCls: string;
  }> = [
    {
      metric: 'npv',
      title: 'Ma trận Độ nhạy 2D — NPV Dự án (tỷ đ)',
      subtitle: 'Xanh đậm ≥ 500 tỷ · Xanh nhạt ≥ 150 tỷ · Vàng 0–150 tỷ · Đỏ < 0 tỷ',
      headerCls: 'bg-slate-900 text-white',
    },
    {
      metric: 'irr',
      title: 'Ma trận Độ nhạy 2D — IRR Dự án (%)',
      subtitle: 'Xanh đậm ≥ 22% · Xanh nhạt 14–22% · Vàng 8–14% · Đỏ < 8%',
      headerCls: 'bg-teal-900 text-white',
    },
    {
      metric: 'roe',
      title: 'Ma trận Độ nhạy 2D — ROE Chủ sở hữu (%)',
      subtitle: 'Xanh đậm ≥ 22% · Xanh nhạt 14–22% · Vàng 8–14% · Đỏ < 8%',
      headerCls: 'bg-indigo-900 text-white',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            05. Kịch bản Động & Ma trận Độ nhạy 2D (NPV · IRR · ROE đồng thời)
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Mỗi thay đổi chi phí, độ trễ hay lãi suất đều tự chạy lại biểu đồ tiến độ chi phí, doanh thu, dòng tiền TIP/EPV và cả 3 ma trận độ nhạy 2D tức thì.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          {SCENARIO_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onSelectScenario(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                model.activeScenarioId === id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {model.scenarios[id].name.replace(' (Base)', '')}
            </button>
          ))}
        </div>
      </div>

      {/* Dynamic Scenario Sliders */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Tham số động kịch bản: <span className="text-teal-700">{activeSc.name}</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">{activeSc.description}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              onUpdateScenario(activeSc.id, {
                landCostDeltaPct: 0,
                buildCostDeltaPct: 0,
                equipCostDeltaPct: 0,
                softCostDeltaPct: 0,
                prepDelayMonths: 0,
                execDelayMonths: 0,
                salesDelayMonths: 0,
                salePriceDeltaPct: 0,
                absorptionDeltaPct: 0,
                escalationDeltaPct: 0,
                interestRateDeltaPct: 0,
                debtRatioDeltaPct: 0,
              })
            }
            className="text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0"
          >
            Đặt lại kịch bản về 0
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4">
          {sliders.map((s) => {
            const val = Number(activeSc[s.key] ?? 0);
            return (
              <label key={s.key} className="block">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium text-slate-700">{s.label}</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      val === 0 ? 'text-slate-500' : 'text-teal-800'
                    }`}
                  >
                    {val > 0 ? `+${val}` : val}
                    {s.unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={val}
                  onChange={(e) =>
                    onUpdateScenario(activeSc.id, { [s.key]: Number(e.target.value) } as Partial<ScenarioOverrides>)
                  }
                  className="w-full accent-teal-700 cursor-pointer"
                />
              </label>
            );
          })}
        </div>
      </section>

      {/* 2 Live Visual Charts Directly Below Sliders */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <section className="bg-white border border-teal-200 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-teal-900 text-white px-4 py-2.5 flex items-center justify-between">
            <h3 className="text-xs font-semibold">1. Tiến độ & Biểu đồ Chi phí TMĐT (kịch bản động)</h3>
            <span className="font-mono text-[11px] text-teal-200">
              Tổng: {fmtBillion(activeResult.metrics.prelimTmdtWithVat, 1)} tỷ
            </span>
          </div>
          <div className="p-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={costScheduleChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" />
                <YAxis yAxisId="left" tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={fmtShortBillion} width={48} />
                <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10, fill: '#0f172a' }} tickFormatter={fmtShortBillion} width={48} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 1)} tỷ`, String(name)]}
                  contentStyle={{ fontSize: 11, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Bar yAxisId="left" dataKey="land" stackId="c" name="Đất" fill="#1e3a5f" maxBarSize={20} />
                <Bar yAxisId="left" dataKey="xd" stackId="c" name="Xây dựng" fill="#0f766e" maxBarSize={20} />
                <Bar yAxisId="left" dataKey="tb" stackId="c" name="Thiết bị" fill="#0284c7" maxBarSize={20} />
                <Bar yAxisId="left" dataKey="soft" stackId="c" name="QLDA/TV/Khác" fill="#64748b" maxBarSize={20} />
                <Bar yAxisId="left" dataKey="dp" stackId="c" name="DP1 + DP2" fill="#d97706" maxBarSize={20} />
                <Line yAxisId="right" type="monotone" dataKey="cum" name="Lũy kế TMĐT" stroke="#dc2626" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white border border-sky-200 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-sky-900 text-white px-4 py-2.5 flex items-center justify-between">
            <h3 className="text-xs font-semibold">2. Tiến độ Bán hàng, Doanh thu & Phân bổ vốn (kịch bản động)</h3>
            <span className="font-mono text-[11px] text-sky-200">
              DT: {fmtBillion(activeResult.metrics.totalRevenue, 1)} tỷ
            </span>
          </div>
          <div className="p-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={salesFundingChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={fmtShortBillion} width={48} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 1)} tỷ`, String(name)]}
                  contentStyle={{ fontSize: 11, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: 10 }} />
                <Bar dataKey="equity" stackId="f" name="Tự có (E)" fill="#0f172a" maxBarSize={20} />
                <Bar dataKey="debt" stackId="f" name="Vay (D)" fill="#0f766e" maxBarSize={20} />
                <Bar dataKey="custUsed" stackId="f" name="KH dùng (C)" fill="#d97706" maxBarSize={20} />
                <Line type="monotone" dataKey="custCashIn" name="Tiền KH thu" stroke="#0284c7" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="rev" name="DT bàn giao" stroke="#16a34a" strokeWidth={2} strokeDasharray="4 3" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Live updating TIP & EPV cashflow tables */}
      <CashflowTables
        result={activeResult}
        products={model.products}
        compact
      />

      {/* ALL THREE 2D Sensitivity Matrices Displayed Simultaneously */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              3 Ma trận Độ nhạy 2D — Hiển thị đồng thời NPV, IRR & ROE
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Phân tích 2 chiều theo cặp biến số chọn bên dưới. Không cần bấm chuyển tab, đối chiếu cả 3 chỉ tiêu cùng lúc.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-500">Trục ngang (X):</span>
              <select
                value={xAxis}
                onChange={(e) => setXAxis(e.target.value as SurfaceAxisKey)}
                className="h-8 px-2 border border-slate-200 rounded-md bg-white text-slate-800 font-medium"
              >
                {AXIS_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <span className="text-slate-500">Trục dọc (Z):</span>
              <select
                value={zAxis}
                onChange={(e) => setZAxis(e.target.value as SurfaceAxisKey)}
                className="h-8 px-2 border border-slate-200 rounded-md bg-white text-slate-800 font-medium"
              >
                {AXIS_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          {matrixConfigs.map((cfg) => (
            <div key={cfg.metric} className="border border-slate-200 rounded-lg overflow-hidden">
              <div className={`${cfg.headerCls} px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs`}>
                <span className="font-semibold">{cfg.title}</span>
                <span className="text-[11px] opacity-80">{cfg.subtitle}</span>
              </div>
              <div className="overflow-x-auto fs-scroll">
                <table className="w-full text-[11px] border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <th className="text-left px-2.5 py-1.5 font-semibold whitespace-nowrap">
                        {surface.zLabel} ↓ / {surface.xLabel} →
                      </th>
                      {surface.xValues.map((xv) => (
                        <th key={xv} className="text-right px-2 py-1.5 font-mono font-semibold">
                          {xv > 0 ? `+${xv}` : xv}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {surface.zValues.map((zv, zi) => (
                      <tr key={zv}>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-700 bg-slate-50/70 whitespace-nowrap">
                          {zv > 0 ? `+${zv}` : zv}
                        </td>
                        {surface.xValues.map((_xv, xi) => {
                          const npv = surface.npvGrid[zi][xi];
                          const irr = surface.irrGrid[zi][xi];
                          const roe = surface.roeGrid[zi][xi];
                          return (
                            <td
                              key={`${zi}-${xi}`}
                              className={`px-2 py-1.5 text-right font-mono tabular-nums ${cellStyle(
                                cfg.metric,
                                npv,
                                irr,
                                roe
                              )}`}
                            >
                              {renderCellVal(cfg.metric, npv, irr, roe)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Side-by-side 4-scenario comparison with bar data labels */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            So sánh TMĐT, Doanh thu, Lợi nhuận & NPV (4 kịch bản, đơn vị: tỷ đ)
          </h3>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChart} margin={{ top: 20, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={fmtShortBillion} width={52} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 1)} tỷ`, String(name)]}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="tmdt" name="TMĐT đầy đủ" fill="#475569" radius={[2, 2, 0, 0]}>
                  <LabelList dataKey="tmdt" position="top" fontSize={9} fill="#334155" />
                </Bar>
                <Bar dataKey="revenue" name="Doanh thu" fill="#0f766e" radius={[2, 2, 0, 0]}>
                  <LabelList dataKey="revenue" position="top" fontSize={9} fill="#0f766e" />
                </Bar>
                <Bar dataKey="profit" name="LN sau thuế" fill="#d97706" radius={[2, 2, 0, 0]}>
                  <LabelList dataKey="profit" position="top" fontSize={9} fill="#b45309" />
                </Bar>
                <Bar dataKey="npv" name="NPV Dự án" fill="#0f172a" radius={[2, 2, 0, 0]}>
                  <LabelList dataKey="npv" position="top" fontSize={9} fill="#0f172a" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Bảng tổng hợp chỉ tiêu 4 kịch bản</h3>
          </div>
          <div className="overflow-x-auto fs-scroll">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="text-left px-3 py-2 font-semibold">Chỉ tiêu</th>
                  {SCENARIO_ORDER.map((id) => (
                    <th key={id} className="text-right px-2.5 py-2 font-semibold whitespace-nowrap">
                      {model.scenarios[id].name.replace(' (Base)', '')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                <tr>
                  <td className="px-3 py-2 text-slate-700">TMĐT đầy đủ (tỷ)</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">{fmtBillion(allResults[id].metrics.fullTmdt, 0)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">Giá hòa vốn (tr/m²)</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">{fmtBillion(allResults[id].metrics.breakevenPriceNoVatMillion, 2)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">Trượt giá DP2 (tỷ)</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">{fmtBillion(allResults[id].metrics.gDp2, 1)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">Lãi vay IDC (tỷ)</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">{fmtBillion(allResults[id].metrics.totalIdc, 1)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">Thời gian dự án (th)</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">{allResults[id].metrics.totalDurationMonths}</td>
                  ))}
                </tr>
                <tr className="bg-slate-50/70 font-semibold">
                  <td className="px-3 py-2 text-slate-900">NPV Dự án (tỷ)</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td
                      key={id}
                      className={`px-2.5 py-2 text-right font-mono ${
                        allResults[id].metrics.projectNpv >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {fmtBillion(allResults[id].metrics.projectNpv, 0)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">Project IRR</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">{fmtPct(allResults[id].metrics.projectIrrPct, 1)}</td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">Equity IRR / ROE</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">
                      {fmtPct(allResults[id].metrics.equityIrrPct, 1)} / {fmtPct(allResults[id].metrics.roePct, 1)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-3 py-2 text-slate-700">DSCR min</td>
                  {SCENARIO_ORDER.map((id) => (
                    <td key={id} className="px-2.5 py-2 text-right font-mono">
                      {allResults[id].metrics.minDscr !== null ? `${allResults[id].metrics.minDscr.toFixed(2)}x` : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
