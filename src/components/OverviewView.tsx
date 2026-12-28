import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Eye,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CAPITAL_COMBO_LABELS,
  getDefaultPhasesAndBlocks,
  PROJECT_CATEGORY_LABELS,
} from '../data/vnLegalNorms';
import type { FinancialIntegrationMode } from '../types/financialIntegration';
import type {
  FsResult,
  ProjectModel,
  ScenarioId,
} from '../types/fs';
import { formatDateDdMmYyyy } from '../utils/cpmEngine';
import { fmtBillion, fmtNumber, fmtPct, fmtShortBillion } from '../utils/format';
import { computeProjectPlanningSummary, ensureBlockArchitecturalParams } from '../utils/planningSync';
import type { FsTabId } from './Sidebar';
import { Overview3DScene } from './three/Overview3DScene';

export interface OverviewScheduleSummary {
  projectStartDate: string;
  projectFinishDate: string;
  taskCount: number;
  milestoneCount: number;
  criticalCount: number;
  conflictCount: number;
  topGroups: Array<{
    id: string;
    name: string;
    startDate: string;
    finishDate: string;
    durationDays: number;
    progressPct: number;
  }>;
}

interface OverviewViewProps {
  model: ProjectModel;
  result: FsResult;
  allResults?: Record<ScenarioId, FsResult>;
  finMode?: FinancialIntegrationMode;
  scheduleSummary?: OverviewScheduleSummary | null;
  qtoSummary?: { lineCount: number; totalWithVatBillion: number; pendingCount: number } | null;
  onNavigate: (tab: FsTabId) => void;
}

const SCENARIO_ORDER: ScenarioId[] = ['base', 'downside', 'upside', 'custom'];

export function OverviewView({
  model,
  result,
  allResults,
  finMode = 'legacy',
  scheduleSummary,
  qtoSummary,
  onNavigate,
}: OverviewViewProps) {
  const { metrics, scenario, periods, phasesEffective } = result;

  const applicableDocs = (model.legalChecklist ?? []).filter((d) => d.status !== 'na');
  const doneDocs = applicableDocs.filter((d) => d.status === 'done');
  const missingDocs = applicableDocs.filter((d) => d.status === 'missing');
  const ddPct = applicableDocs.length > 0 ? (doneDocs.length / applicableDocs.length) * 100 : 0;

  const { blocks: rawBlocks } = getDefaultPhasesAndBlocks(model);
  const planningSummary = computeProjectPlanningSummary(
    ensureBlockArchitecturalParams(rawBlocks, model.land),
    model.land
  );

  const tmdtBreakdown = [
    { name: 'Đất & GPMB', value: Number(metrics.gLand.toFixed(1)), fill: '#334155' },
    { name: 'Xây dựng', value: Number(metrics.gConstruction.toFixed(1)), fill: '#0d9488' },
    { name: 'Thiết bị', value: Number(metrics.gEquipment.toFixed(1)), fill: '#06b6d4' },
    { name: 'QLDA & TV', value: Number((metrics.gQlda + metrics.gConsulting).toFixed(1)), fill: '#6366f1' },
    { name: 'Khác & VAT', value: Number((metrics.gOther + metrics.subtotalVat).toFixed(1)), fill: '#64748b' },
    { name: 'DP1 + DP2', value: Number((metrics.gDp1 + metrics.gDp2).toFixed(1)), fill: '#f59e0b' },
    { name: 'Lãi vay IDC', value: Number(metrics.totalIdc.toFixed(1)), fill: '#ea580c' },
  ];

  const cashChartData = periods.map((p) => ({
    label: p.shortLabel,
    capex: Number((-p.totalCapexNoIdc).toFixed(1)),
    inflow: Number(p.customerCashIn.toFixed(1)),
    tipCum: Number(p.tipCumulative.toFixed(1)),
    epvCum: Number(p.epvCumulative.toFixed(1)),
  }));

  // Multi-scenario rows + auto commentary (active scenario mirrors live display result, including C1 Integrated)
  const scenarioRows = SCENARIO_ORDER.map((id) => {
    const r = id === model.activeScenarioId ? result : allResults?.[id];
    if (!r) return null;
    return {
      id,
      name: r.scenario.name,
      delay: r.scenario.execDelayMonths,
      costDelta: r.scenario.buildCostDeltaPct,
      priceDelta: r.scenario.salePriceDeltaPct,
      tmdt: r.metrics.fullTmdt,
      npv: r.metrics.projectNpv,
      irr: r.metrics.projectIrrPct,
      eqIrr: r.metrics.equityIrrPct,
      roe: r.metrics.roePct,
      bePrice: r.metrics.breakevenPriceNoVatMillion,
      dscr: r.metrics.minDscr,
      feasible: r.metrics.projectNpv >= 0,
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);

  const feasibleCount = scenarioRows.filter((s) => s.feasible).length;
  const downsideRow = scenarioRows.find((s) => s.id === 'downside');
  const upsideRow = scenarioRows.find((s) => s.id === 'upside');
  const baseRow = scenarioRows.find((s) => s.id === 'base') ?? scenarioRows[0];
  const safetyMarginPct =
    metrics.breakevenPriceNoVatMillion > 0
      ? ((metrics.effectiveAvgSalePriceMillion - metrics.breakevenPriceNoVatMillion) /
          metrics.effectiveAvgSalePriceMillion) *
        100
      : 0;

  // Auto-generated professional Vietnamese commentary
  const autoInsights: Array<{ tone: 'ok' | 'warn' | 'bad'; title: string; detail: string }> = [
    {
      tone: metrics.projectNpv >= 0 ? 'ok' : 'bad',
      title:
        metrics.projectNpv >= 0
          ? `Khả thi tài chính trên ${feasibleCount}/${scenarioRows.length} kịch bản`
          : 'Kịch bản hiện tại chưa đạt hiệu quả (NPV âm)',
      detail:
        baseRow && downsideRow && upsideRow
          ? `NPV dao động từ ${fmtBillion(downsideRow.npv, 1)} tỷ (Thận trọng) đến ${fmtBillion(
              upsideRow.npv,
              1
            )} tỷ (Lạc quan); kịch bản Cơ sở đạt ${fmtBillion(baseRow.npv, 1)} tỷ (IRR ${fmtPct(
              baseRow.irr,
              1
            )}).`
          : `NPV dự án hiện tại đạt ${fmtBillion(metrics.projectNpv, 1)} tỷ đồng với WACC ${fmtPct(
              metrics.waccPct,
              1
            )}.`,
    },
    {
      tone: safetyMarginPct >= 20 ? 'ok' : safetyMarginPct >= 8 ? 'warn' : 'bad',
      title: `Biên an toàn giá bán: ${safetyMarginPct.toFixed(1)}%`,
      detail: `Giá hòa vốn (chưa VAT) là ${fmtBillion(
        metrics.breakevenPriceNoVatMillion,
        2
      )} tr/m² so với giá bán BQ hiệu lực ${fmtBillion(
        metrics.effectiveAvgSalePriceMillion,
        1
      )} tr/m². ${
        safetyMarginPct >= 20
          ? 'Dư địa chống chịu giảm giá tốt.'
          : safetyMarginPct >= 8
          ? 'Cần kiểm soát chặt chi phí XD và chiết khấu bán hàng.'
          : 'Biên rất mỏng — rủi ro lỗ cao nếu thị trường chững lại.'
      }`,
    },
    {
      tone:
        metrics.minDscr !== null && metrics.minDscr >= 1.25
          ? 'ok'
          : metrics.minDscr !== null && metrics.minDscr >= 1.0
          ? 'warn'
          : 'bad',
      title: `Khả năng trả nợ & Lãi vay IDC (${fmtBillion(metrics.totalIdc, 1)} tỷ)`,
      detail: `Tỷ trọng nợ vay/TMĐT: ${fmtPct(metrics.debtToTmdtPct, 1)} · DSCR tối thiểu: ${
        metrics.minDscr !== null ? `${metrics.minDscr.toFixed(2)}x` : '—'
      }. ${
        missingDocs.length > 0
          ? `Lưu ý pháp lý: còn ${missingDocs.length} hồ sơ DD thiếu cần bổ sung ngay để không trễ tiến độ và đội lãi vay IDC.`
          : 'Pháp lý DD không còn mục thiếu gấp.'
      }`,
    },
  ];

  const totalPhaseSpan = Math.max(
    metrics.totalDurationMonths,
    ...phasesEffective.map((p) => p.startMonth + p.durationMonths),
    1
  );

  const PHASE_BAR_COLORS = ['bg-indigo-600', 'bg-teal-600', 'bg-amber-500', 'bg-emerald-600'];

  const sheetResultCards: Array<{
    badge: string;
    title: string;
    tab: FsTabId;
    accent: string;
    rows: Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'bad' }>;
  }> = [
    {
      badge: '01',
      title: 'Project Setup & Due Diligence',
      tab: 'setup',
      accent: 'border-t-indigo-600',
      rows: [
        { label: 'Hoàn tất DD', value: `${doneDocs.length}/${applicableDocs.length} (${ddPct.toFixed(0)}%)`, tone: ddPct >= 80 ? 'ok' : ddPct >= 45 ? 'warn' : 'bad' },
        { label: 'Hồ sơ thiếu cần gấp', value: `${missingDocs.length} mục`, tone: missingDocs.length > 0 ? 'bad' : 'ok' },
        { label: 'Nhóm dự án', value: metrics.projectGroup },
      ],
    },
    {
      badge: '02',
      title: 'Design & Planning (QH · 3D · SP)',
      tab: 'design',
      accent: 'border-t-teal-600',
      rows: [
        { label: 'Quy mô & FAR thực tế', value: `${planningSummary.perBlock.length} Block · FAR ${planningSummary.actualFar}` },
        { label: '∑ GFA nổi / MĐXD đế', value: `${fmtNumber(planningSummary.totalGfaM2)} m² · ${planningSummary.actualPodiumDensityPct}%` },
        { label: 'DTSD / Số sản phẩm', value: `${fmtNumber(Math.round(metrics.totalSellableAreaM2))} m² · ${fmtNumber(metrics.totalUnits)} SP` },
      ],
    },
    {
      badge: '03',
      title: 'Cost Estimation (WBS · QTO · TMĐT)',
      tab: 'cost',
      accent: 'border-t-slate-800',
      rows: [
        { label: 'Đất + XD + TB', value: `${fmtBillion(metrics.gLand + metrics.gConstruction + metrics.gEquipment, 1)} tỷ` },
        qtoSummary && qtoSummary.lineCount > 0
          ? {
              label: `Dự toán QTO (${qtoSummary.lineCount} dòng)`,
              value: `${fmtBillion(qtoSummary.totalWithVatBillion, 1)} tỷ${qtoSummary.pendingCount > 0 ? ` · ${qtoSummary.pendingCount} chờ` : ''}`,
              tone: qtoSummary.pendingCount > 0 ? 'warn' : 'ok',
            }
          : { label: 'Dự phòng DP1 + DP2', value: `${fmtBillion(metrics.gDp1 + metrics.gDp2, 1)} tỷ` },
        { label: 'TMĐT đầy đủ (+IDC)', value: `${fmtBillion(metrics.fullTmdt, 1)} tỷ` },
      ],
    },
    {
      badge: '04',
      title: 'Master Schedule & Cost Allocation',
      tab: 'schedule',
      accent: 'border-t-amber-500',
      rows: scheduleSummary
        ? [
            {
              label: 'Khoảng thời gian CPM',
              value: `${formatDateDdMmYyyy(scheduleSummary.projectStartDate)} → ${formatDateDdMmYyyy(scheduleSummary.projectFinishDate)}`,
            },
            {
              label: 'Quy mô WBS (Task / MS / Găng)',
              value: `${scheduleSummary.taskCount} / ${scheduleSummary.milestoneCount} / ${scheduleSummary.criticalCount}`,
            },
            {
              label: 'Xung đột ràng buộc',
              value: scheduleSummary.conflictCount > 0 ? `${scheduleSummary.conflictCount} cảnh báo` : '0 xung đột',
              tone: scheduleSummary.conflictCount > 0 ? 'bad' : 'ok',
            },
          ]
        : [
            { label: 'Tổng thời gian thực hiện', value: `${metrics.totalDurationMonths} tháng` },
            { label: 'Kỳ phân tích', value: `${periods.length} kỳ (${result.granularity === 'day' ? 'Ngày' : result.granularity === 'month' ? 'Tháng' : result.granularity === 'quarter' ? 'Quý' : 'Năm'})` },
            { label: 'Suất ĐT bình quân', value: `${fmtBillion(metrics.unitTmdtPerGfaMillion, 2)} tr/m² GFA` },
          ],
    },
    {
      badge: '07',
      title: 'Financial Model (TIP / EPV)',
      tab: 'financial',
      accent: 'border-t-emerald-600',
      rows: [
        { label: 'Nguồn dòng tiền chi', value: finMode === 'integrated' ? 'C1 Integrated (M04 Payment)' : 'Legacy (Mô hình gốc)', tone: finMode === 'integrated' ? 'ok' : undefined },
        { label: 'CSH / Vay / Thu KH', value: `${fmtBillion(metrics.totalEquity, 0)} / ${fmtBillion(metrics.totalDebt, 0)} / ${fmtBillion(metrics.totalCustomerFunding, 0)} tỷ` },
        { label: 'Lãi vay IDC / Giá HV', value: `${fmtBillion(metrics.totalIdc, 1)} tỷ · ${fmtBillion(metrics.breakevenPriceNoVatMillion, 1)} tr/m²` },
      ],
    },
    {
      badge: '08',
      title: 'Scenario & Sensitivity 2D',
      tab: 'scenario',
      accent: 'border-t-cyan-600',
      rows: [
        { label: 'Kịch bản đang xem', value: scenario.name },
        { label: 'Khả thi trên số KB', value: `${feasibleCount}/${scenarioRows.length} kịch bản`, tone: feasibleCount >= 2 ? 'ok' : feasibleCount === 1 ? 'warn' : 'bad' },
        { label: 'Đánh giá NPV', value: metrics.projectNpv >= 0 ? 'Khả thi (NPV ≥ 0)' : 'Chưa khả thi', tone: metrics.projectNpv >= 0 ? 'ok' : 'bad' },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      {/* Top Executive Split: 1/4 Left Pure 3D Architectural Render | 3/4 Right High-Contrast Metrics Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT 1/4: Pure 3D Model Render (NO schedule / capex / cashflow switcher pills) */}
        <div className="lg:col-span-3 flex flex-col">
          <Overview3DScene
            model={model}
            result={result}
            readOnly
            hideModeSwitcher
            compactOverlay
            heightClass="h-[340px] lg:h-full min-h-[340px]"
          />
        </div>

        {/* RIGHT 3/4: Executive Obsidian Hero Panel */}
        <div className="lg:col-span-9 exec-hero-surface rounded-xl border border-slate-700/80 shadow-lg p-5 text-white flex flex-col justify-between gap-4">
          {/* Header & Template Switcher */}
          <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-3 border-b border-white/10 pb-3.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-teal-300 font-medium">
                <span className="inline-flex items-center gap-1 text-slate-300">
                  <Eye className="w-3 h-3 text-teal-400" /> Tổng hợp chỉ xem
                </span>
                <span aria-hidden="true">·</span>
                <span>{PROJECT_CATEGORY_LABELS[model.category]}</span>
                <span aria-hidden="true">·</span>
                <span>{model.grade}</span>
                <span aria-hidden="true">·</span>
                <span>{metrics.projectGroup}</span>
              </div>
              <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                {model.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-300 truncate">
                {model.investor} · {model.location} · Kịch bản:{' '}
                <span className="text-amber-300 font-semibold">{scenario.name}</span> ·{' '}
                {CAPITAL_COMBO_LABELS[model.capital.comboId].name}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px]">
              <span
                className={`px-2.5 py-1 rounded-md border font-semibold whitespace-nowrap ${
                  finMode === 'integrated'
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    : 'bg-white/5 text-slate-200 border-white/15'
                }`}
                title="Đổi nguồn dữ liệu chi phí trong mục 07. Financial Model"
              >
                {finMode === 'integrated' ? 'Nguồn CF: C1 Integrated (M04)' : 'Nguồn CF: Legacy'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('setup')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15 font-semibold whitespace-nowrap"
              >
                Đổi dự án mẫu <ChevronRight className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 6 Crisp Financial KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
            <div className="bg-white/5 border border-white/10 border-t-[3px] border-t-cyan-400 rounded-lg p-3">
              <div className="text-[10px] font-medium text-slate-300">TMĐT đầy đủ (+IDC)</div>
              <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                {fmtBillion(metrics.fullTmdt, 1)}
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                tỷ · {fmtBillion(metrics.unitTmdtPerGfaMillion, 1)} tr/m²
              </div>
            </div>

            <div
              className={`bg-white/5 border border-white/10 border-t-[3px] rounded-lg p-3 ${
                metrics.projectNpv >= 0 ? 'border-t-emerald-400' : 'border-t-rose-400'
              }`}
            >
              <div className="text-[10px] font-medium text-slate-300">NPV ({fmtPct(metrics.waccPct, 1)})</div>
              <div
                className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                  metrics.projectNpv >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {fmtBillion(metrics.projectNpv, 1)}
              </div>
              <div className="text-[10px] text-slate-400">
                tỷ · {metrics.projectNpv >= 0 ? 'Khả thi' : 'Rủi ro'}
              </div>
            </div>

            <div className="bg-white/5 border border-white/10 border-t-[3px] border-t-teal-400 rounded-lg p-3">
              <div className="text-[10px] font-medium text-slate-300">IRR Dự án / CSH</div>
              <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                {fmtPct(metrics.projectIrrPct, 1)}
              </div>
              <div className="text-[10px] text-teal-300 tabular-nums">
                Equity {fmtPct(metrics.equityIrrPct, 1)}
              </div>
            </div>

            <div className="bg-white/5 border border-white/10 border-t-[3px] border-t-amber-400 rounded-lg p-3">
              <div className="text-[10px] font-medium text-slate-300">Giá hòa vốn</div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-200 tabular-nums">
                {fmtBillion(metrics.breakevenPriceNoVatMillion, 2)}
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                Bán {fmtBillion(metrics.effectiveAvgSalePriceMillion, 1)} tr/m²
              </div>
            </div>

            <div className="bg-white/5 border border-white/10 border-t-[3px] border-t-indigo-400 rounded-lg p-3">
              <div className="text-[10px] font-medium text-slate-300">LN sau thuế</div>
              <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                {fmtBillion(metrics.netProfitAfterTax, 0)}
              </div>
              <div className="text-[10px] text-indigo-300 tabular-nums">
                ROE {fmtPct(metrics.roePct, 1)}
              </div>
            </div>

            <div className="bg-white/5 border border-white/10 border-t-[3px] border-t-sky-400 rounded-lg p-3">
              <div className="text-[10px] font-medium text-slate-300">Hoàn vốn / DSCR</div>
              <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                {metrics.paybackYearsStatic !== null ? `${metrics.paybackYearsStatic.toFixed(1)}n` : '—'}
              </div>
              <div className="text-[10px] text-slate-400 tabular-nums">
                DSCR {metrics.minDscr !== null ? `${metrics.minDscr.toFixed(2)}x` : '—'}
              </div>
            </div>
          </div>

          {/* Secondary Compact Strip: Legal DD, Planning Scale, Capital Structure */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2 bg-black/20 rounded-lg px-3 py-2">
              <span className="text-slate-300">Pháp lý DD (2024–2025)</span>
              <span className="font-mono font-bold text-white tabular-nums">
                {ddPct.toFixed(0)}%{' '}
                <span className={missingDocs.length > 0 ? 'text-rose-300' : 'text-emerald-300'}>
                  ({missingDocs.length} thiếu)
                </span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-black/20 rounded-lg px-3 py-2">
              <span className="text-slate-300">Quy mô thiết kế</span>
              <span className="font-mono font-bold text-teal-200 tabular-nums">
                {planningSummary.perBlock.length} Block · {fmtNumber(planningSummary.totalGfaM2)} m² · FAR {planningSummary.actualFar}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 bg-black/20 rounded-lg px-3 py-2">
              <span className="text-slate-300">Cơ cấu huy động</span>
              <span className="font-mono font-bold text-amber-200 tabular-nums">
                CSH {fmtBillion(metrics.totalEquity, 0)} · Vay {fmtBillion(metrics.totalDebt, 0)} · KH {fmtBillion(metrics.totalCustomerFunding, 0)}t
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Progress Overview Bar (Synced directly from Module 04 CPM top-level WBS groups) */}
      <section className="bg-white border border-slate-300/80 rounded-xl shadow-sm overflow-hidden">
        <div className="bg-slate-900 text-white px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold">
            <CalendarClock className="w-4 h-4 text-amber-400" />
            <span>
              {scheduleSummary && scheduleSummary.topGroups.length > 0
                ? `Tổng quan Tiến độ Master Schedule (${formatDateDdMmYyyy(scheduleSummary.projectStartDate)} → ${formatDateDdMmYyyy(scheduleSummary.projectFinishDate)})`
                : `Tổng quan Tiến độ các giai đoạn đầu tư (${metrics.totalDurationMonths} tháng)`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('schedule')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-300 hover:text-teal-200 whitespace-nowrap"
          >
            Mở tiến độ CPM chi tiết <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="p-4 space-y-2.5">
          {scheduleSummary && scheduleSummary.topGroups.length > 0
            ? (() => {
                const startMs = new Date(`${scheduleSummary.projectStartDate}T00:00:00Z`).getTime();
                const endMs = new Date(`${scheduleSummary.projectFinishDate}T00:00:00Z`).getTime();
                const spanMs = Math.max(1, endMs - startMs);
                return scheduleSummary.topGroups.map((grp, i) => {
                  const gs = new Date(`${grp.startDate}T00:00:00Z`).getTime();
                  const ge = new Date(`${grp.finishDate}T00:00:00Z`).getTime();
                  const leftPct = Math.max(0, Math.min(96, ((gs - startMs) / spanMs) * 100));
                  const widthPct = Math.max(4, ((ge - gs) / spanMs) * 100);
                  return (
                    <div key={grp.id} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <div className="col-span-4 sm:col-span-3 font-semibold text-slate-800 truncate" title={grp.name}>
                        {grp.name}
                      </div>
                      <div className="col-span-6 sm:col-span-7 h-5 bg-slate-100 rounded-md relative overflow-hidden border border-slate-200">
                        <div
                          className={`absolute top-0 bottom-0 rounded-sm flex items-center px-2 text-[10px] font-bold text-white ${
                            PHASE_BAR_COLORS[i % PHASE_BAR_COLORS.length]
                          }`}
                          style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                        >
                          <span className="truncate tabular-nums">
                            {formatDateDdMmYyyy(grp.startDate)} → {formatDateDdMmYyyy(grp.finishDate)}
                          </span>
                        </div>
                      </div>
                      <div className="col-span-2 text-right font-mono font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        {grp.durationDays}d · {grp.progressPct}%
                      </div>
                    </div>
                  );
                });
              })()
            : phasesEffective.map((ph, i) => {
                const leftPct = (ph.startMonth / totalPhaseSpan) * 100;
                const widthPct = Math.max(4, (ph.durationMonths / totalPhaseSpan) * 100);
                return (
                  <div key={ph.id} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <div className="col-span-4 sm:col-span-3 font-semibold text-slate-800 truncate">
                      {ph.label}
                    </div>
                    <div className="col-span-6 sm:col-span-7 h-5 bg-slate-100 rounded-md relative overflow-hidden border border-slate-200">
                      <div
                        className={`absolute top-0 bottom-0 rounded-sm flex items-center px-2 text-[10px] font-bold text-white ${
                          PHASE_BAR_COLORS[i % PHASE_BAR_COLORS.length]
                        }`}
                        style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                      >
                        <span className="truncate tabular-nums">
                          T{ph.startMonth + 1}–T{ph.startMonth + ph.durationMonths}
                        </span>
                      </div>
                    </div>
                    <div className="col-span-2 text-right font-mono font-semibold text-slate-700 tabular-nums">
                      {ph.durationMonths} tháng
                    </div>
                  </div>
                );
              })}
        </div>
      </section>

      {/* Main Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-300/80 rounded-xl shadow-sm overflow-hidden">
          <div className="bg-slate-800 text-white px-5 py-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold">
                Dòng tiền Thu / Chi &amp; Đường cong hoàn vốn lũy kế (J-Curve)
              </h3>
              <p className="text-[11px] text-slate-300">
                Đơn vị: tỷ đồng · Dòng tiền dự án (TIP) &amp; Chủ sở hữu (EPV)
              </p>
            </div>
          </div>
          <div className="p-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={cashChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#475569' }} tickFormatter={fmtShortBillion} width={52} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 1)} tỷ`, String(name)]}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Bar dataKey="inflow" name="Tiền thu KH" fill="#0d9488" radius={[3, 3, 0, 0]} maxBarSize={20} />
                <Bar dataKey="capex" name="Chi đầu tư" fill="#94a3b8" radius={[0, 0, 3, 3]} maxBarSize={20} />
                <Line type="monotone" dataKey="tipCum" name="Lũy kế TIP" stroke="#0f172a" strokeWidth={2.2} dot={false} />
                <Line
                  type="monotone"
                  dataKey="epvCum"
                  name="Lũy kế EPV"
                  stroke="#f59e0b"
                  strokeWidth={2.2}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-300/80 rounded-xl shadow-sm overflow-hidden">
          <div className="bg-slate-800 text-white px-5 py-2.5">
            <h3 className="text-sm font-bold">
              Cơ cấu Tổng mức đầu tư ({fmtBillion(metrics.fullTmdt, 1)} tỷ)
            </h3>
            <p className="text-[11px] text-slate-300">
              Đất, XD, TB, QLDA, TV, khác, VAT, DP1+DP2 &amp; lãi vay IDC
            </p>
          </div>
          <div className="p-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={tmdtBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#475569' }} tickFormatter={fmtShortBillion} />
                <YAxis type="category" dataKey="name" width={82} tick={{ fontSize: 11, fill: '#1e293b', fontWeight: 500 }} />
                <Tooltip
                  formatter={(v: unknown) => [`${fmtBillion(Number(v), 1)} tỷ đ`, 'Giá trị']}
                  contentStyle={{ fontSize: 12, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Bar dataKey="value" radius={[0, 5, 5, 0]} maxBarSize={22}>
                  {tmdtBreakdown.map((entry, idx) => (
                    <Cell key={idx} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Multi-Scenario Auto Evaluation & Commentary */}
      <section className="bg-white border border-slate-300/80 rounded-xl shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#0b1324] to-[#0f3d44] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">
              Đánh giá &amp; Nhận xét tự động đa kịch bản (So sánh Cơ sở · Thận trọng · Lạc quan · Tùy chỉnh)
            </h3>
            <p className="text-[11px] text-teal-200">
              Hệ thống tự động chạy toàn bộ mô hình FS trên từng kịch bản để kiểm định sức chịu đựng tài chính.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('scenario')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-teal-500 text-slate-950 rounded-md hover:bg-teal-400 whitespace-nowrap"
          >
            Chỉnh kịch bản &amp; Độ nhạy 2D <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Auto Commentary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {autoInsights.map((ins) => (
              <div
                key={ins.title}
                className={`rounded-lg border p-3.5 text-xs ${
                  ins.tone === 'ok'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : ins.tone === 'warn'
                    ? 'bg-amber-50/70 border-amber-200 text-amber-950'
                    : 'bg-rose-50/70 border-rose-200 text-rose-950'
                }`}
              >
                <div className="font-bold flex items-center gap-1.5 mb-1">
                  {ins.tone === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : ins.tone === 'warn' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{ins.title}</span>
                </div>
                <p className="leading-relaxed opacity-90">{ins.detail}</p>
              </div>
            ))}
          </div>

          {/* Scenario Comparison Table */}
          {scenarioRows.length > 0 && (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-2 font-bold">Kịch bản</th>
                    <th className="px-3 py-2 font-semibold text-center">Giả định (Tiến độ / CP / Giá)</th>
                    <th className="px-3 py-2 font-semibold text-right">TMĐT đầy đủ</th>
                    <th className="px-3 py-2 font-semibold text-right">NPV Dự án</th>
                    <th className="px-3 py-2 font-semibold text-right">IRR DA</th>
                    <th className="px-3 py-2 font-semibold text-right">Equity IRR</th>
                    <th className="px-3 py-2 font-semibold text-right">Giá HV</th>
                    <th className="px-3 py-2 font-semibold text-center">Kết luận</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 tabular-nums">
                  {scenarioRows.map((row) => (
                    <tr
                      key={row.id}
                      className={row.id === model.activeScenarioId ? 'bg-teal-50/70 font-medium' : 'hover:bg-slate-50'}
                    >
                      <td className="px-3 py-2 font-bold text-slate-900">
                        {row.name}
                        {row.id === model.activeScenarioId && (
                          <span className="ml-1.5 text-[10px] font-semibold text-teal-700">· Đang xem</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-center text-slate-600">
                        {row.delay >= 0 ? `+${row.delay}` : row.delay}th · {row.costDelta >= 0 ? `+${row.costDelta}` : row.costDelta}% · {row.priceDelta >= 0 ? `+${row.priceDelta}` : row.priceDelta}%
                      </td>
                      <td className="px-3 py-2 font-mono text-right text-slate-900">{fmtBillion(row.tmdt, 1)} tỷ</td>
                      <td className={`px-3 py-2 font-mono text-right font-bold ${row.npv >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {fmtBillion(row.npv, 1)} tỷ
                      </td>
                      <td className="px-3 py-2 font-mono text-right">{fmtPct(row.irr, 1)}</td>
                      <td className="px-3 py-2 font-mono text-right text-teal-700 font-semibold">{fmtPct(row.eqIrr, 1)}</td>
                      <td className="px-3 py-2 font-mono text-right">{fmtBillion(row.bePrice, 1)} tr</td>
                      <td className="px-3 py-2 text-center">
                        <span className={`inline-flex items-center gap-1 font-semibold text-[11px] ${row.feasible ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {row.feasible ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                          {row.feasible ? 'Khả thi' : 'Rủi ro'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Consolidated Sheet Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {sheetResultCards.map((card) => (
          <div
            key={card.badge}
            className={`bg-white border border-slate-300/80 border-t-[3px] ${card.accent} rounded-xl shadow-sm p-4 flex flex-col justify-between gap-2.5`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-mono font-semibold text-slate-400">Bước {card.badge}</div>
                <h4 className="text-sm font-bold text-slate-900 truncate">{card.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(card.tab)}
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap shrink-0"
              >
                Mở <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1.5 text-xs border-t border-slate-100 pt-2">
              {card.rows.map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">{r.label}</span>
                  <span
                    className={`font-mono font-semibold tabular-nums text-right ${
                      r.tone === 'ok'
                        ? 'text-emerald-700'
                        : r.tone === 'warn'
                        ? 'text-amber-700'
                        : r.tone === 'bad'
                        ? 'text-rose-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
