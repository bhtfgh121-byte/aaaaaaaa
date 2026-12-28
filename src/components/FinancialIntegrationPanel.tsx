import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  C1IntegrationResult,
  FinancialDeltaMetric,
  FinancialIntegrationMode,
} from '../types/financialIntegration';
import { fmtBillion, fmtPct, fmtShortBillion } from '../utils/format';

interface FinancialIntegrationPanelProps {
  integration: C1IntegrationResult;
  mode: FinancialIntegrationMode;
  onChangeMode: (next: FinancialIntegrationMode) => void;
}

function fmtMetricValue(v: number | null, unit: FinancialDeltaMetric['unit']): string {
  if (v === null || !Number.isFinite(v)) return '—';
  if (unit === 'billion') return `${fmtBillion(v, 1)} tỷ`;
  if (unit === 'pct') return fmtPct(v, 2);
  if (unit === 'ratio') return `${v.toFixed(2)}x`;
  return `${v.toFixed(2)} năm`;
}

function fmtDeltaValue(d: number | null, unit: FinancialDeltaMetric['unit']): string {
  if (d === null || !Number.isFinite(d)) return '—';
  const sign = d > 0 ? '+' : '';
  if (unit === 'billion') return `${sign}${fmtBillion(d, 2)} tỷ`;
  if (unit === 'pct') return `${sign}${d.toFixed(2)} pp`;
  if (unit === 'ratio') return `${sign}${d.toFixed(2)}x`;
  return `${sign}${d.toFixed(2)} năm`;
}

export function FinancialIntegrationPanel({
  integration,
  mode,
  onChangeMode,
}: FinancialIntegrationPanelProps) {
  const [showBridge, setShowBridge] = useState(true);
  const [showPeriodTable, setShowPeriodTable] = useState(false);

  const { metadata, reconciliation: rec, deltas } = integration;
  const chartData = rec.periodRows.map((p) => ({
    label: p.shortLabel,
    accrual: Number(p.accrualWithVat.toFixed(1)),
    payment: Number(p.paymentTotal.toFixed(1)),
    legacyCapex: Number(p.legacyCapexNoIdc.toFixed(1)),
    integratedDebt: Number(p.integratedDebtClosing.toFixed(1)),
  }));

  return (
    <div className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs">
      {/* Header & Mode Switch */}
      <div className="px-4 py-3 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-teal-400" />
            <h3 className="text-sm font-bold tracking-tight">
              C1 — Cầu nối Chi phí &amp; Tài chính (04 Payment → 07 Financial Model)
            </h3>
            {rec.isFullyReconciled ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-semibold">
                <CheckCircle2 className="w-3 h-3" /> Đối soát 3 lớp khớp
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-semibold">
                <AlertTriangle className="w-3 h-3" /> Có chênh lệch cần kiểm tra
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-300">
            Tách biệt rõ <strong className="text-white">Accrual</strong> (ghi nhận) ·{' '}
            <strong className="text-white">Payment</strong> (dòng tiền chi) ·{' '}
            <strong className="text-white">CapEx</strong> (vốn hóa gồm G_DP1, G_DP2 &amp; IDC). Bảo toàn nguyên vẹn{' '}
            <code className="text-teal-300">fsEngine.ts</code> &amp; schema{' '}
            <code className="text-teal-300">v{metadata.sourceSchemaVersion}</code>.
          </p>
        </div>

        {/* Legacy / Integrated Switch */}
        <div className="flex items-center gap-2">
          <div className="flex items-center bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-xs">
            <button
              type="button"
              onClick={() => onChangeMode('legacy')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                mode === 'legacy'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Legacy (Gốc)
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('integrated')}
              className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                mode === 'integrated'
                  ? 'bg-teal-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Integrated (04 → 07)
            </button>
          </div>
          <span
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 border border-slate-700 font-mono text-[10px] text-slate-300"
            title="Mã kiểm tra toàn vẹn phục vụ Audit & đồng bộ Cloud"
          >
            <ShieldCheck className="w-3 h-3 text-teal-400" />
            {metadata.inputChecksum}
          </span>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Active mode explanation */}
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
            mode === 'integrated'
              ? 'bg-teal-50 border-teal-300 text-teal-950'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <span>
            {mode === 'integrated' ? (
              <>
                <strong>Đang xem chế độ Integrated (Liên thông):</strong> Các bảng P&amp;L, Vốn vay, IDC, IRR, NPV, DSCR bên dưới đang dùng{' '}
                <strong>dòng tiền Payment từ module 04</strong> (+ G_DP1, G_DP2 tách riêng) thay vì phân bổ chi phí kiểu cũ.
              </>
            ) : (
              <>
                <strong>Đang xem chế độ Legacy (Bảo toàn gốc):</strong> Toàn bộ số liệu bên dưới chạy trực tiếp từ{' '}
                <code>fsEngine.ts</code> nguyên bản để đối chiếu. Bật <strong>Integrated</strong> để xem tác động của Payment thực tế lên IDC &amp; IRR.
              </>
            )}
          </span>
          {rec.tailRetentionRollInTotal > 0.001 && (
            <span className="px-2 py-0.5 rounded bg-white border border-slate-300 text-[10.5px] font-medium text-slate-700">
              Giải tỏa giữ lại kỳ đuôi gộp vào kỳ cuối: <strong>{fmtBillion(rec.tailRetentionRollInTotal, 2)} tỷ</strong>
            </span>
          )}
        </div>

        {/* Delta Comparison Strip: Legacy vs Integrated */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-2.5">
          {deltas.map((d) => {
            const hasDiff = d.delta !== null && Math.abs(d.delta) > 0.005;
            const isFavorable =
              hasDiff && d.delta !== null
                ? d.betterDirection === 'higher'
                  ? d.delta > 0
                  : d.betterDirection === 'lower'
                  ? d.delta < 0
                  : null
                : null;
            return (
              <div
                key={d.key}
                className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1"
              >
                <div className="text-[10.5px] font-semibold text-slate-600 truncate" title={d.label}>
                  {d.label}
                </div>
                <div className="flex items-baseline justify-between gap-1 font-mono text-[11px]">
                  <span className="text-slate-500">Leg:</span>
                  <span className="text-slate-800">{fmtMetricValue(d.legacy, d.unit)}</span>
                </div>
                <div className="flex items-baseline justify-between gap-1 font-mono text-[11px]">
                  <span className="text-teal-700 font-semibold">Int:</span>
                  <span className="text-teal-900 font-bold">{fmtMetricValue(d.integrated, d.unit)}</span>
                </div>
                <div
                  className={`text-right font-mono text-[10px] font-semibold ${
                    !hasDiff
                      ? 'text-slate-400'
                      : isFavorable === true
                      ? 'text-emerald-700'
                      : isFavorable === false
                      ? 'text-rose-700'
                      : 'text-slate-700'
                  }`}
                >
                  Δ {fmtDeltaValue(d.delta, d.unit)}
                </div>
              </div>
            );
          })}
        </div>

        {/* Chart: Accrual vs Payment vs Legacy CapEx vs Integrated Debt */}
        <div className="border border-slate-200 rounded-lg p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <div className="text-xs font-bold text-slate-900">
                So sánh nhịp dòng tiền: Accrual (Ghi nhận) vs Payment (Thanh toán) vs CapEx Legacy
              </div>
              <div className="text-[10.5px] text-slate-500">
                Đỉnh công nợ chưa thanh toán (Accrual − Payment):{' '}
                <strong className="text-slate-800">{fmtBillion(rec.peakAccruedUnpaidBalance, 2)} tỷ</strong> · Curve sử dụng:{' '}
                <span className="font-mono">{rec.distinctCurvesUsed.join(', ')}</span>
              </div>
            </div>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 6, right: 10, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#64748b' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={fmtShortBillion} width={48} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 2)} tỷ`, String(name)]}
                  contentStyle={{ fontSize: 11, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="legacyCapex" name="CapEx Legacy" fill="#cbd5e1" maxBarSize={16} />
                <Bar dataKey="payment" name="Payment (04)" fill="#0f766e" maxBarSize={16} />
                <Line type="monotone" dataKey="accrual" name="Accrual (04)" stroke="#0284c7" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="integratedDebt" name="Dư nợ (Integrated)" stroke="#d97706" strokeWidth={1.8} strokeDasharray="4 3" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Collapsible 3-Way Reconciliation Bridge: Accrual <-> Payment <-> CapEx */}
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowBridge((v) => !v)}
            className="w-full px-3 py-2 bg-slate-100 hover:bg-slate-200/70 flex items-center justify-between text-xs font-bold text-slate-900"
          >
            <span className="inline-flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-teal-700" />
              Bảng Đối soát 3 lớp (Reconciliation Bridge): Accrual ↔ Payment ↔ CapEx
            </span>
            {showBridge ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showBridge && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="px-2.5 py-1.5 text-left font-semibold w-12">Mã</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold">Khoản mục đối soát</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Accrual (tỷ)</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">Payment (tỷ)</th>
                    <th className="px-2.5 py-1.5 text-right font-semibold">CapEx / TMĐT (tỷ)</th>
                    <th className="px-2.5 py-1.5 text-left font-semibold">Giải thích nghiệp vụ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rec.bridgeItems.map((row) => {
                    const isTotal = row.category === 'total';
                    const isCheck = row.category === 'check';
                    const isIdc = row.category === 'idc';
                    return (
                      <tr
                        key={row.code}
                        className={
                          isTotal
                            ? 'bg-slate-100/90 font-bold text-slate-900'
                            : isCheck
                            ? 'bg-emerald-50/70 font-semibold text-emerald-900'
                            : isIdc
                            ? 'bg-amber-50/50 text-amber-950'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="px-2.5 py-1.5 font-mono text-[10px] text-slate-500">{row.code}</td>
                        <td className="px-2.5 py-1.5">{row.label}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">
                          {Math.abs(row.accrualValue) < 0.0001 && !isTotal && !isCheck ? '—' : fmtBillion(row.accrualValue, 2)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono">
                          {Math.abs(row.paymentValue) < 0.0001 && !isTotal && !isCheck ? '—' : fmtBillion(row.paymentValue, 2)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-mono">
                          {Math.abs(row.capexValue) < 0.0001 && !isTotal && !isCheck ? '—' : fmtBillion(row.capexValue, 2)}
                        </td>
                        <td className="px-2.5 py-1.5 text-[10.5px] text-slate-600">{row.explanation}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Collapsible Period-by-Period Variance Matrix */}
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <button
            type="button"
            onClick={() => setShowPeriodTable((v) => !v)}
            className="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-semibold text-slate-800"
          >
            <span>Chi tiết theo kỳ: Accrual vs Tạm ứng / Giữ lại / Payment vs IDC ({rec.periodRows.length} kỳ)</span>
            {showPeriodTable ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showPeriodTable && (
            <div className="overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full text-[10.5px] border-collapse">
                <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Kỳ</th>
                    <th className="px-2 py-1.5 text-right">Accrual (VAT)</th>
                    <th className="px-2 py-1.5 text-right">Tạm ứng</th>
                    <th className="px-2 py-1.5 text-right">Giữ lại (+)</th>
                    <th className="px-2 py-1.5 text-right">Giải tỏa</th>
                    <th className="px-2 py-1.5 text-right font-bold">Payment</th>
                    <th className="px-2 py-1.5 text-right">Δ Pay−Acc</th>
                    <th className="px-2 py-1.5 text-right">Legacy CapEx</th>
                    <th className="px-2 py-1.5 text-right">Int. CapEx</th>
                    <th className="px-2 py-1.5 text-right">IDC Leg</th>
                    <th className="px-2 py-1.5 text-right">IDC Int</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono">
                  {rec.periodRows.map((p) => (
                    <tr key={p.key} className="hover:bg-slate-50">
                      <td className="px-2 py-1 font-sans font-medium text-slate-800 whitespace-nowrap">{p.shortLabel}</td>
                      <td className="px-2 py-1 text-right">{fmtBillion(p.accrualWithVat, 2)}</td>
                      <td className="px-2 py-1 text-right text-sky-700">{p.advancePaid > 0.001 ? fmtBillion(p.advancePaid, 2) : '—'}</td>
                      <td className="px-2 py-1 text-right text-amber-700">{p.retentionHeld > 0.001 ? fmtBillion(p.retentionHeld, 2) : '—'}</td>
                      <td className="px-2 py-1 text-right text-emerald-700">{p.retentionReleased > 0.001 ? fmtBillion(p.retentionReleased, 2) : '—'}</td>
                      <td className="px-2 py-1 text-right font-bold text-teal-900">{fmtBillion(p.paymentTotal, 2)}</td>
                      <td className={`px-2 py-1 text-right ${Math.abs(p.paymentVsAccrualDelta) > 0.01 ? (p.paymentVsAccrualDelta > 0 ? 'text-rose-700' : 'text-emerald-700') : 'text-slate-400'}`}>
                        {p.paymentVsAccrualDelta > 0 ? '+' : ''}{fmtBillion(p.paymentVsAccrualDelta, 2)}
                      </td>
                      <td className="px-2 py-1 text-right text-slate-500">{fmtBillion(p.legacyCapexNoIdc, 2)}</td>
                      <td className="px-2 py-1 text-right text-slate-900">{fmtBillion(p.integratedCapexNoIdc, 2)}</td>
                      <td className="px-2 py-1 text-right text-slate-500">{p.legacyIdc > 0.001 ? fmtBillion(p.legacyIdc, 2) : '—'}</td>
                      <td className="px-2 py-1 text-right text-amber-800">{p.integratedIdc > 0.001 ? fmtBillion(p.integratedIdc, 2) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
