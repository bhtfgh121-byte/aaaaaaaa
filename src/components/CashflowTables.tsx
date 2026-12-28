import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { FsResult, ProductMixItem } from '../types/fs';
import { fmtBillion, fmtPct } from '../utils/format';

interface CashflowTablesProps {
  result: FsResult;
  products?: ProductMixItem[];
  compact?: boolean;
}

export function CashflowTables({ result, products = [], compact = false }: CashflowTablesProps) {
  const { periods, metrics } = result;
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    tip_in: false,
    tip_capex: false,
    tip_opex: false,
    epv_in: false,
    epv_debt: false,
  });

  const toggle = (k: string) => setOpenGroups((prev) => ({ ...prev, [k]: !prev[k] }));
  const fmt = (v: number) => (Math.abs(v) < 0.01 ? '—' : fmtBillion(v, 1));

  const sumOf = (fn: (p: typeof periods[number]) => number) => periods.reduce((s, p) => s + fn(p), 0);

  return (
    <div className="space-y-5">
      {/* BẢNG A: DÒNG TIỀN DỰ ÁN (TIP / UNLEVERED) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-slate-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold">Bảng A — Dòng tiền Dự án (TIP / Unlevered Free Cash Flow)</span>
            <span className="text-slate-300 ml-2">Nhấn vào dòng có mũi tên để mở/ẩn chi tiết từng hạng mục</span>
          </div>
          <span className="font-mono text-slate-300">Đơn vị: tỷ đồng</span>
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full ${compact ? 'text-[11px]' : 'text-xs'} text-right border-collapse`}>
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 text-left font-semibold min-w-[230px] border-r border-slate-200">
                  Khoản mục dòng tiền
                </th>
                <th className="px-2.5 py-2 font-semibold min-w-[90px] border-r border-slate-200">Tổng cộng</th>
                {periods.map((p) => (
                  <th key={p.key} className="px-2 py-2 font-mono font-semibold min-w-[70px]">
                    {p.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              {/* Parent: Inflow */}
              <tr
                onClick={() => toggle('tip_in')}
                className="bg-emerald-50/60 hover:bg-emerald-50 cursor-pointer font-semibold text-emerald-950"
              >
                <td className="sticky left-0 z-10 bg-emerald-50 px-3 py-2 text-left font-sans border-r border-slate-200">
                  <span className="inline-flex items-center gap-1">
                    {openGroups.tip_in ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    1. Dòng tiền vào (Thu bán hàng KH)
                  </span>
                </td>
                <td className="px-2.5 py-2 border-r border-slate-200 tabular-nums">{fmt(sumOf((p) => p.customerCashIn))}</td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-2 tabular-nums">{fmt(p.customerCashIn)}</td>
                ))}
              </tr>
              {openGroups.tip_in &&
                products.map((prod) => (
                  <tr key={prod.id} className="text-slate-600 bg-white">
                    <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200 truncate">
                      └ {prod.name}
                    </td>
                    <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">
                      {fmt(sumOf((p) => p.customerCashInByProduct?.[prod.id] ?? 0))}
                    </td>
                    {periods.map((p) => (
                      <td key={p.key} className="px-2 py-1.5 tabular-nums">
                        {fmt(p.customerCashInByProduct?.[prod.id] ?? 0)}
                      </td>
                    ))}
                  </tr>
                ))}

              {/* Parent: CAPEX */}
              <tr
                onClick={() => toggle('tip_capex')}
                className="bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-900"
              >
                <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left font-sans border-r border-slate-200">
                  <span className="inline-flex items-center gap-1">
                    {openGroups.tip_capex ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    2. Chi đầu tư (CAPEX + DP + VAT)
                  </span>
                </td>
                <td className="px-2.5 py-2 border-r border-slate-200 text-rose-700 tabular-nums">
                  {fmt(-sumOf((p) => p.totalCapexNoIdc))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-2 text-rose-700 tabular-nums">{fmt(-p.totalCapexNoIdc)}</td>
                ))}
              </tr>
              {openGroups.tip_capex && (
                <>
                  {(
                    [
                      ['Đất & GPMB (G_BT,TĐC)', (p: typeof periods[number]) => -p.costByGroup.land],
                      ['Xây dựng (G_XD)', (p: typeof periods[number]) => -p.costByGroup.construction],
                      ['Thiết bị (G_TB)', (p: typeof periods[number]) => -p.costByGroup.equipment],
                      ['QLDA + Tư vấn + Khác', (p: typeof periods[number]) => -(p.costByGroup.qlda + p.costByGroup.consulting + p.costByGroup.other)],
                      ['Dự phòng KL phát sinh (G_DP1)', (p: typeof periods[number]) => -p.contingencyQty],
                      ['Dự phòng trượt giá (G_DP2)', (p: typeof periods[number]) => -p.escalation],
                    ] as const
                  ).map(([label, getter]) => (
                    <tr key={label} className="text-slate-600 bg-white">
                      <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                        └ {label}
                      </td>
                      <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(sumOf(getter))}</td>
                      {periods.map((p) => (
                        <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(getter(p))}</td>
                      ))}
                    </tr>
                  ))}
                </>
              )}

              {/* Parent: OPEX + Tax */}
              <tr
                onClick={() => toggle('tip_opex')}
                className="bg-amber-50/50 hover:bg-amber-50 cursor-pointer font-semibold text-amber-950"
              >
                <td className="sticky left-0 z-10 bg-amber-50 px-3 py-2 text-left font-sans border-r border-slate-200">
                  <span className="inline-flex items-center gap-1">
                    {openGroups.tip_opex ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    3. Chi phí OPEX & Thuế TNDN
                  </span>
                </td>
                <td className="px-2.5 py-2 border-r border-slate-200 text-rose-700 tabular-nums">
                  {fmt(-sumOf((p) => p.opexTotal + p.taxAmount))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-2 text-rose-700 tabular-nums">
                    {fmt(-(p.opexTotal + p.taxAmount))}
                  </td>
                ))}
              </tr>
              {openGroups.tip_opex && (
                <>
                  {(
                    [
                      ['Bán hàng, MKT & Hoa hồng', (p: typeof periods[number]) => -p.opexSalesMkt],
                      ['Quản lý doanh nghiệp (G&A)', (p: typeof periods[number]) => -p.opexGa],
                      ['Bảo hành & Hậu mãi', (p: typeof periods[number]) => -p.opexWarranty],
                      ['Thuế thu nhập doanh nghiệp (CIT)', (p: typeof periods[number]) => -p.taxAmount],
                      ['  · Trong đó tạm nộp 1% (nếu áp dụng)', (p: typeof periods[number]) => -(p.taxProvisional ?? 0)],
                    ] as const
                  ).map(([label, getter]) => (
                    <tr key={label} className="text-slate-600 bg-white">
                      <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                        └ {label}
                      </td>
                      <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(sumOf(getter))}</td>
                      {periods.map((p) => (
                        <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(getter(p))}</td>
                      ))}
                    </tr>
                  ))}
                </>
              )}

              {/* Net TIP */}
              <tr className="bg-teal-900 text-white font-bold">
                <td className="sticky left-0 z-10 bg-teal-900 px-3 py-2 text-left font-sans border-r border-teal-800">
                  Dòng tiền ròng Dự án (TIP)
                </td>
                <td className="px-2.5 py-2 border-r border-teal-800 tabular-nums">
                  {fmtBillion(sumOf((p) => p.tipCashFlow), 1)}
                </td>
                {periods.map((p) => (
                  <td
                    key={p.key}
                    className={`px-2 py-2 tabular-nums ${p.tipCashFlow < 0 ? 'text-rose-200' : 'text-emerald-200'}`}
                  >
                    {fmt(p.tipCashFlow)}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-50 font-semibold text-slate-800">
                <td className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  Lũy kế TIP
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">
                  {fmtBillion(periods[periods.length - 1]?.tipCumulative ?? 0, 1)}
                </td>
                {periods.map((p) => (
                  <td
                    key={p.key}
                    className={`px-2 py-1.5 tabular-nums ${p.tipCumulative < 0 ? 'text-rose-700' : 'text-emerald-700'}`}
                  >
                    {fmt(p.tipCumulative)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Inline KPI Strip under Table A */}
        <div className="bg-teal-50/60 border-t border-teal-200 px-4 py-2.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
          <div>
            <div className="text-[10px] text-slate-500">Project NPV</div>
            <div className={`font-mono font-bold ${metrics.projectNpv >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {fmtBillion(metrics.projectNpv, 1)} tỷ
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Project IRR</div>
            <div className="font-mono font-bold text-slate-900">{fmtPct(metrics.projectIrrPct, 1)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Project MIRR</div>
            <div className="font-mono font-bold text-slate-900">{fmtPct(metrics.projectMirrPct, 1)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">WACC</div>
            <div className="font-mono font-bold text-teal-800">{fmtPct(metrics.waccPct, 2)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Chỉ số PI</div>
            <div className="font-mono font-bold text-slate-900">{metrics.pi.toFixed(2)}x</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Tỷ số B/C</div>
            <div className="font-mono font-bold text-slate-900">{metrics.bcRatio.toFixed(2)}x</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Hoàn vốn tĩnh / CK</div>
            <div className="font-mono font-bold text-slate-900">
              {metrics.paybackYearsStatic !== null ? metrics.paybackYearsStatic.toFixed(1) : '—'} /{' '}
              {metrics.paybackYearsDiscounted !== null ? metrics.paybackYearsDiscounted.toFixed(1) : '—'} năm
            </div>
          </div>
        </div>
      </section>

      {/* BẢNG B: DÒNG TIỀN CHỦ SỞ HỮU (EPV / LEVERED) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-indigo-950 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold">Bảng B — Dòng tiền Chủ sở hữu (EPV / Levered Cash Flow)</span>
            <span className="text-indigo-200 ml-2">Đã bao gồm giải ngân vay, trả gốc & lãi vay</span>
          </div>
          <span className="font-mono text-indigo-200">Đơn vị: tỷ đồng</span>
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full ${compact ? 'text-[11px]' : 'text-xs'} text-right border-collapse`}>
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 text-left font-semibold min-w-[230px] border-r border-slate-200">
                  Khoản mục dòng tiền CSH
                </th>
                <th className="px-2.5 py-2 font-semibold min-w-[90px] border-r border-slate-200">Tổng cộng</th>
                {periods.map((p) => (
                  <th key={p.key} className="px-2 py-2 font-mono font-semibold min-w-[70px]">
                    {p.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              <tr
                onClick={() => toggle('epv_in')}
                className="bg-indigo-50/60 hover:bg-indigo-50 cursor-pointer font-semibold text-indigo-950"
              >
                <td className="sticky left-0 z-10 bg-indigo-50 px-3 py-2 text-left font-sans border-r border-slate-200">
                  <span className="inline-flex items-center gap-1">
                    {openGroups.epv_in ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    1. Nguồn tiền vào (Bán hàng + Vay)
                  </span>
                </td>
                <td className="px-2.5 py-2 border-r border-slate-200 tabular-nums">
                  {fmt(sumOf((p) => p.customerCashIn + p.debtDrawdown))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-2 tabular-nums">
                    {fmt(p.customerCashIn + p.debtDrawdown)}
                  </td>
                ))}
              </tr>
              {openGroups.epv_in && (
                <>
                  <tr className="text-slate-600 bg-white">
                    <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                      └ Thu khách hàng
                    </td>
                    <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(sumOf((p) => p.customerCashIn))}</td>
                    {periods.map((p) => (
                      <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(p.customerCashIn)}</td>
                    ))}
                  </tr>
                  <tr className="text-slate-600 bg-white">
                    <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                      └ Giải ngân vốn vay
                    </td>
                    <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(sumOf((p) => p.debtDrawdown))}</td>
                    {periods.map((p) => (
                      <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(p.debtDrawdown)}</td>
                    ))}
                  </tr>
                </>
              )}

              <tr className="text-slate-800 bg-white">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-sans font-medium border-r border-slate-200">
                  2. Chi ĐT + OPEX + Thuế TNDN
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 text-rose-700 tabular-nums">
                  {fmt(-sumOf((p) => p.totalCapexNoIdc + p.opexTotal + p.taxAmount))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 text-rose-700 tabular-nums">
                    {fmt(-(p.totalCapexNoIdc + p.opexTotal + p.taxAmount))}
                  </td>
                ))}
              </tr>

              <tr
                onClick={() => toggle('epv_debt')}
                className="bg-amber-50/50 hover:bg-amber-50 cursor-pointer font-semibold text-amber-950"
              >
                <td className="sticky left-0 z-10 bg-amber-50 px-3 py-2 text-left font-sans border-r border-slate-200">
                  <span className="inline-flex items-center gap-1">
                    {openGroups.epv_debt ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    3. Nghĩa vụ trả nợ (Gốc + Lãi)
                  </span>
                </td>
                <td className="px-2.5 py-2 border-r border-slate-200 text-rose-700 tabular-nums">
                  {fmt(-sumOf((p) => p.debtPrincipalRepaid + p.debtInterest))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-2 text-rose-700 tabular-nums">
                    {fmt(-(p.debtPrincipalRepaid + p.debtInterest))}
                  </td>
                ))}
              </tr>
              {openGroups.epv_debt && (
                <>
                  <tr className="text-slate-600 bg-white">
                    <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                      └ Trả nợ gốc vay
                    </td>
                    <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(-sumOf((p) => p.debtPrincipalRepaid))}</td>
                    {periods.map((p) => (
                      <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(-p.debtPrincipalRepaid)}</td>
                    ))}
                  </tr>
                  <tr className="text-slate-600 bg-white">
                    <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                      └ Lãi vay vốn hóa (IDC)
                    </td>
                    <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(-sumOf((p) => p.debtInterestCapitalized))}</td>
                    {periods.map((p) => (
                      <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(-p.debtInterestCapitalized)}</td>
                    ))}
                  </tr>
                  <tr className="text-slate-600 bg-white">
                    <td className="sticky left-0 z-10 bg-white pl-8 pr-3 py-1.5 text-left font-sans border-r border-slate-200">
                      └ Lãi vay ghi nhận chi phí
                    </td>
                    <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">{fmt(-sumOf((p) => p.debtInterestExpensed))}</td>
                    {periods.map((p) => (
                      <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(-p.debtInterestExpensed)}</td>
                    ))}
                  </tr>
                </>
              )}

              <tr className="bg-indigo-900 text-white font-bold">
                <td className="sticky left-0 z-10 bg-indigo-900 px-3 py-2 text-left font-sans border-r border-indigo-800">
                  Dòng tiền ròng CSH (EPV)
                </td>
                <td className="px-2.5 py-2 border-r border-indigo-800 tabular-nums">
                  {fmtBillion(sumOf((p) => p.epvCashFlow), 1)}
                </td>
                {periods.map((p) => (
                  <td
                    key={p.key}
                    className={`px-2 py-2 tabular-nums ${p.epvCashFlow < 0 ? 'text-rose-200' : 'text-emerald-200'}`}
                  >
                    {fmt(p.epvCashFlow)}
                  </td>
                ))}
              </tr>
              <tr className="bg-slate-50 font-semibold text-slate-800">
                <td className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  Lũy kế EPV
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">
                  {fmtBillion(periods[periods.length - 1]?.epvCumulative ?? 0, 1)}
                </td>
                {periods.map((p) => (
                  <td
                    key={p.key}
                    className={`px-2 py-1.5 tabular-nums ${p.epvCumulative < 0 ? 'text-rose-700' : 'text-emerald-700'}`}
                  >
                    {fmt(p.epvCumulative)}
                  </td>
                ))}
              </tr>
              <tr className="text-slate-600 bg-white">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  DSCR từng kỳ
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">
                  {metrics.avgDscr !== null ? `${metrics.avgDscr.toFixed(2)}x` : '—'}
                </td>
                {periods.map((p) => (
                  <td
                    key={p.key}
                    className={`px-2 py-1.5 tabular-nums ${
                      p.dscr !== null && p.dscr < 1.2 ? 'text-rose-700 font-bold' : 'text-slate-600'
                    }`}
                  >
                    {p.dscr !== null ? `${p.dscr.toFixed(2)}x` : '—'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Inline KPI Strip under Table B */}
        <div className="bg-indigo-50/70 border-t border-indigo-200 px-4 py-2.5 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
          <div>
            <div className="text-[10px] text-slate-500">Equity NPV</div>
            <div className={`font-mono font-bold ${metrics.equityNpv >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
              {fmtBillion(metrics.equityNpv, 1)} tỷ
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Equity IRR</div>
            <div className="font-mono font-bold text-indigo-900">{fmtPct(metrics.equityIrrPct, 1)}</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">ROE / ROI</div>
            <div className="font-mono font-bold text-slate-900">
              {fmtPct(metrics.roePct, 1)} / {fmtPct(metrics.roiPct, 1)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">ROA / ROIC</div>
            <div className="font-mono font-bold text-slate-900">
              {fmtPct(metrics.roaPct, 1)} / {fmtPct(metrics.roicPct, 1)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">DSCR Min / TB</div>
            <div
              className={`font-mono font-bold ${
                metrics.minDscr !== null && metrics.minDscr < 1.2 ? 'text-rose-700' : 'text-emerald-700'
              }`}
            >
              {metrics.minDscr !== null ? `${metrics.minDscr.toFixed(2)}x` : '—'} /{' '}
              {metrics.avgDscr !== null ? `${metrics.avgDscr.toFixed(2)}x` : '—'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Đỉnh dư nợ vay</div>
            <div className="font-mono font-bold text-slate-900">{fmtBillion(metrics.peakDebt, 1)} tỷ</div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">Lãi vay IDC</div>
            <div className="font-mono font-bold text-amber-800">{fmtBillion(metrics.totalIdc, 1)} tỷ</div>
          </div>
        </div>
      </section>

      {/* BẢNG C: CÂN ĐỐI QUỸ TIỀN MẶT KHÔNG ÂM, HOÀN VỐN TỰ CÓ & CHIA LỢI NHUẬN */}
      <section className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-emerald-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="font-bold">Bảng C — Cân đối Quỹ tiền mặt (≥ 0), Hoàn vốn tự có & Chia lợi nhuận</span>
            <span className="text-emerald-200 ml-2">
              Đầu kỳ + Thu KH + Giải ngân E/D − Chi − Hoàn vốn − Chia LN = Cuối kỳ (không âm)
            </span>
          </div>
          <span className="font-mono text-emerald-200">Đơn vị: tỷ đồng</span>
        </div>

        <div className="overflow-x-auto">
          <table className={`w-full ${compact ? 'text-[11px]' : 'text-xs'} text-right border-collapse`}>
            <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
              <tr>
                <th className="sticky left-0 z-10 bg-slate-100 px-3 py-2 text-left font-semibold min-w-[230px] border-r border-slate-200">
                  Khoản mục cân đối tiền mặt
                </th>
                <th className="px-2.5 py-2 font-semibold min-w-[90px] border-r border-slate-200">Tổng / Cuối</th>
                {periods.map((p) => (
                  <th key={p.key} className="px-2 py-2 font-mono font-semibold min-w-[70px]">
                    {p.shortLabel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono">
              <tr className="bg-slate-50 text-slate-800">
                <td className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 text-left font-sans font-medium border-r border-slate-200">
                  Số dư tiền đầu kỳ
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">—</td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(p.cashOpening ?? 0)}</td>
                ))}
              </tr>
              <tr className="bg-white text-emerald-900">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  + Thu bán hàng KH
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 font-semibold tabular-nums">{fmt(sumOf((p) => p.customerCashIn))}</td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(p.customerCashIn)}</td>
                ))}
              </tr>
              <tr className="bg-white text-slate-900">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  + Giải ngân Vốn tự có (E)
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 font-semibold tabular-nums">{fmt(sumOf((p) => p.equityDrawdown))}</td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(p.equityDrawdown)}</td>
                ))}
              </tr>
              <tr className="bg-white text-teal-900">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  + Giải ngân Vốn vay (D)
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 font-semibold tabular-nums">{fmt(sumOf((p) => p.debtDrawdown))}</td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(p.debtDrawdown)}</td>
                ))}
              </tr>
              <tr className="bg-white text-rose-700">
                <td className="sticky left-0 z-10 bg-white px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  − Chi ĐT + OPEX + Thuế + Lãi + Gốc
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 font-semibold tabular-nums">
                  {fmt(-sumOf((p) => p.totalCapexNoIdc + p.opexTotal + p.taxAmount + p.debtInterestExpensed + p.debtPrincipalRepaid))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">
                    {fmt(-(p.totalCapexNoIdc + p.opexTotal + p.taxAmount + p.debtInterestExpensed + p.debtPrincipalRepaid))}
                  </td>
                ))}
              </tr>
              <tr className="bg-amber-50/50 text-amber-950 font-semibold">
                <td className="sticky left-0 z-10 bg-amber-50 px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  − Hoàn vốn tự có cho NĐT
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">
                  {fmt(-sumOf((p) => p.equityReturn ?? 0))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(-(p.equityReturn ?? 0))}</td>
                ))}
              </tr>
              <tr className="bg-emerald-50/60 text-emerald-950 font-semibold">
                <td className="sticky left-0 z-10 bg-emerald-50 px-3 py-1.5 text-left font-sans border-r border-slate-200">
                  − Chia lợi nhuận cổ đông / NĐT
                </td>
                <td className="px-2.5 py-1.5 border-r border-slate-200 tabular-nums">
                  {fmt(-sumOf((p) => p.dividendPaid ?? 0))}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-1.5 tabular-nums">{fmt(-(p.dividendPaid ?? 0))}</td>
                ))}
              </tr>
              <tr className="bg-emerald-900 text-white font-bold">
                <td className="sticky left-0 z-10 bg-emerald-900 px-3 py-2 text-left font-sans border-r border-emerald-800">
                  = Số dư tiền cuối kỳ (luôn ≥ 0)
                </td>
                <td className="px-2.5 py-2 border-r border-emerald-800 tabular-nums">
                  {fmtBillion(periods[periods.length - 1]?.cashClosing ?? 0, 1)}
                </td>
                {periods.map((p) => (
                  <td key={p.key} className="px-2 py-2 tabular-nums text-emerald-100">
                    {fmt(p.cashClosing ?? 0)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
