import {
  AlertTriangle,
  CheckCircle2,
  Lightbulb,
  Plus,
  RotateCcw,
  Trash2,
  Users,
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
import {
  CAPITAL_COMBO_LABELS,
  PAYMENT_PLAN_PRESETS,
} from '../data/vnLegalNorms';
import type {
  CapitalAssumptions,
  CapitalComboId,
  CitRecognitionMethod,
  DebtRepaymentMethod,
  FsResult,
  InvestorShare,
  OpexAssumptions,
  OpexCalcMode,
  PricingMode,
  ProductPaymentPlan,
  ProjectModel,
  SalesInstallment,
  SalesPaymentGroup,
} from '../types/fs';
import { fmtBillion, fmtNumber, fmtPct, fmtShortBillion } from '../utils/format';
import { CashflowTables } from './CashflowTables';

interface FundingSalesViewProps {
  model: ProjectModel;
  result: FsResult;
  onChange: (next: ProjectModel) => void;
}

const DEBT_REPAYMENT_LABELS: Record<DebtRepaymentMethod, { name: string }> = {
  cash_sweep: { name: 'Quét tiền mặt (Cash Sweep)' },
  equal_principal: { name: 'Trả gốc đều theo kỳ' },
  annuity: { name: 'Gốc + Lãi đều (Annuity)' },
};

const PRICING_MODE_META: Record<
  PricingMode,
  { title: string; formula: string; meaning: string }
> = {
  manual: {
    title: 'Nhập thủ công theo từng sản phẩm (Bước 01)',
    formula: 'Doanh thu = Σ (Diện tích NSA × Tỷ lệ hấp thụ × Đơn giá từng SP)',
    meaning: 'Dùng khi CĐT đã có bảng giá dự kiến chi tiết theo vị trí, tầng cao hoặc loại hình sản phẩm.',
  },
  breakeven_markup: {
    title: 'Giá hòa vốn + Biên lợi nhuận mục tiêu',
    formula: 'Giá bán = (Tổng chi phí / m² NSA) ÷ (1 − Biên LN mục tiêu − %OPEX biến đổi)',
    meaning: 'Tự động tính ngược giá bán tối thiểu để đạt đúng biên lợi nhuận ròng kỳ vọng sau khi bù đắp toàn bộ TMĐT, IDC & OPEX.',
  },
  market_benchmark: {
    title: 'Theo giá tham chiếu thị trường khu vực',
    formula: 'Giá bán hiệu lực = Giá thị trường khảo sát (tr/m² thông thủy, chưa VAT)',
    meaning: 'Kiểm định xem với mặt bằng giá đối thủ xung quanh, dự án có đạt NPV/IRR khả thi hay cần tối ưu lại chi phí.',
  },
  lump_sum_target: {
    title: 'Theo tổng doanh thu mục tiêu (Lump-sum)',
    formula: 'Giá bán TB = Tổng doanh thu mục tiêu ÷ (Tổng NSA × Tỷ lệ hấp thụ)',
    meaning: 'Phù hợp khi lập kế hoạch doanh thu tổng thể của tập đoàn hoặc đàm phán bán sỉ (bulk sale) cả khối công trình.',
  },
};

const CIT_METHOD_META: Record<
  CitRecognitionMethod,
  { label: string; desc: string }
> = {
  on_handover: {
    label: 'Theo bàn giao / doanh thu kế toán (TT 78/2014)',
    desc: 'Thuế TNDN phát sinh đúng kỳ ghi nhận doanh thu bàn giao: Max(0, LNTT kỳ) × Thuế suất.',
  },
  provisional_1pct: {
    label: 'Tạm nộp 1% tiền thu trước, quyết toán khi bàn giao (Điều 17 TT 78)',
    desc: 'Khi thu tiền theo tiến độ sẽ tạm nộp 1% doanh thu thu tiền trước; khi bàn giao bù trừ phần đã tạm nộp.',
  },
  end_of_project: {
    label: 'Quyết toán dồn 1 lần cuối dự án (ước tính nhanh Pre-FS)',
    desc: 'Tổng hợp toàn bộ lãi gộp – OPEX – lãi vay và nộp thuế TNDN dồn ở kỳ cuối vòng đời dự án.',
  },
};

export function FundingSalesView({ model, result, onChange }: FundingSalesViewProps) {
  const { metrics, periods } = result;
  const cap = model.capital;
  const opex = model.opex;

  const updateCap = (patch: Partial<CapitalAssumptions>) => {
    onChange({ ...model, capital: { ...model.capital, ...patch } });
  };

  const updateOpex = (patch: Partial<OpexAssumptions>) => {
    onChange({ ...model, opex: { ...model.opex, ...patch } });
  };

  // Detailed MKT & Warranty derived totals (matching fsEngine.ts logic)
  const mktAds = opex.mktAdsDigitalPct ?? Math.round(opex.salesMarketingPct * 0.45 * 10) / 10;
  const mktEvent = opex.mktEventLaunchPct ?? Math.round(opex.salesMarketingPct * 0.2 * 10) / 10;
  const mktModel = opex.mktModelHousePct ?? Math.round(opex.salesMarketingPct * 0.25 * 10) / 10;
  const mktBonus = opex.mktBonusKpiPct ?? Math.max(0, Number((opex.salesMarketingPct - mktAds - mktEvent - mktModel).toFixed(2)));
  const totalMktSubPct = Number((mktAds + mktEvent + mktModel + mktBonus).toFixed(2));

  const warDefect = opex.warrantyDefectPct ?? Math.round(opex.warrantyMaintenancePct * 0.55 * 10) / 10;
  const warMaint = opex.maintenanceFundPct ?? Math.round(opex.warrantyMaintenancePct * 0.25 * 10) / 10;
  const warCert = opex.handoverOpsCertPct ?? Math.max(0, Number((opex.warrantyMaintenancePct - warDefect - warMaint).toFixed(2)));
  const totalWarSubPct = Number((warDefect + warMaint + warCert).toFixed(2));

  const updateMktSub = (patch: Partial<Pick<OpexAssumptions, 'mktAdsDigitalPct' | 'mktEventLaunchPct' | 'mktModelHousePct' | 'mktBonusKpiPct'>>) => {
    const next = {
      mktAdsDigitalPct: patch.mktAdsDigitalPct ?? mktAds,
      mktEventLaunchPct: patch.mktEventLaunchPct ?? mktEvent,
      mktModelHousePct: patch.mktModelHousePct ?? mktModel,
      mktBonusKpiPct: patch.mktBonusKpiPct ?? mktBonus,
    };
    const sum = Number((next.mktAdsDigitalPct + next.mktEventLaunchPct + next.mktModelHousePct + next.mktBonusKpiPct).toFixed(2));
    updateOpex({ ...next, salesMarketingPct: sum });
  };

  const updateWarSub = (patch: Partial<Pick<OpexAssumptions, 'warrantyDefectPct' | 'maintenanceFundPct' | 'handoverOpsCertPct'>>) => {
    const next = {
      warrantyDefectPct: patch.warrantyDefectPct ?? warDefect,
      maintenanceFundPct: patch.maintenanceFundPct ?? warMaint,
      handoverOpsCertPct: patch.handoverOpsCertPct ?? warCert,
    };
    const sum = Number((next.warrantyDefectPct + next.maintenanceFundPct + next.handoverOpsCertPct).toFixed(2));
    updateOpex({ ...next, warrantyMaintenancePct: sum });
  };

  // Product payment plans (fallback)
  const getProductPlan = (productId: string): ProductPaymentPlan => {
    const existing = cap.productPaymentPlans?.[productId];
    if (existing) return existing;
    return {
      productId,
      presetName: 'Mặc định dự án',
      installments: cap.installments.map((inst) => ({ ...inst })),
    };
  };

  const applyPresetToProduct = (productId: string, presetId: string) => {
    const preset = PAYMENT_PLAN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const nextPlans = { ...(cap.productPaymentPlans ?? {}) };
    nextPlans[productId] = {
      productId,
      presetName: preset.name,
      installments: preset.installments.map((x, i) => ({ ...x, id: `${productId}-${i}-${Date.now()}` })),
    };
    updateCap({ productPaymentPlans: nextPlans });
  };

  const updateProductInstallment = (
    productId: string,
    instId: string,
    patch: Partial<SalesInstallment>
  ) => {
    const cur = getProductPlan(productId);
    const nextPlans = { ...(cap.productPaymentPlans ?? {}) };
    nextPlans[productId] = {
      ...cur,
      presetName: 'Tùy chỉnh',
      installments: cur.installments.map((it) => (it.id === instId ? { ...it, ...patch } : it)),
    };
    updateCap({ productPaymentPlans: nextPlans });
  };

  // Derived GFA -> NFA (tim tường) -> NSA (thông thủy) -> Units per product
  const productAreaStats = model.products.map((prod) => {
    const gfa = prod.areaM2;
    const nsa = gfa * (prod.sellableRatio / 100);
    // Tim tường (NFA) xấp xỉ NSA / 0.90 (hay GFA × 0.84 tùy loại hình)
    const nfaRatio = prod.productType === 'apartment' ? 0.84 : prod.productType === 'factory' ? 0.96 : 0.92;
    const nfa = Math.max(nsa, gfa * nfaRatio);
    const totalUnits = Math.max(1, Math.round(nsa / Math.max(1, prod.avgUnitAreaM2)));
    return { prod, gfa, nfa, nsa, totalUnits };
  });

  // Custom Sales Payment Groups manager
  const groups = cap.salesPaymentGroups ?? [];

  const seedGroupsFromProducts = () => {
    const seeded: SalesPaymentGroup[] = productAreaStats.map((st, idx) => {
      const basePlan = getProductPlan(st.prod.id);
      return {
        id: `grp-${Date.now()}-${idx}`,
        name: `Giỏ hàng ${idx + 1}: ${st.prod.name}`,
        productId: st.prod.id,
        unitCount: st.totalUnits,
        installments: basePlan.installments.map((inst, i) => ({
          ...inst,
          id: `gi-${Date.now()}-${idx}-${i}`,
        })),
      };
    });
    updateCap({ salesPaymentGroups: seeded });
  };

  const addPaymentGroup = () => {
    const first = productAreaStats[0];
    if (!first) return;
    const allocatedForFirst = groups
      .filter((g) => g.productId === first.prod.id)
      .reduce((s, g) => s + g.unitCount, 0);
    const remain = Math.max(10, first.totalUnits - allocatedForFirst);
    const preset = PAYMENT_PLAN_PRESETS[0];
    const nextGroup: SalesPaymentGroup = {
      id: `grp-${Date.now()}`,
      name: `Đợt mở bán mới #${groups.length + 1}`,
      productId: first.prod.id,
      unitCount: remain,
      installments: preset.installments.map((inst, i) => ({
        ...inst,
        id: `gi-${Date.now()}-${i}`,
      })),
    };
    updateCap({ salesPaymentGroups: [...groups, nextGroup] });
  };

  const updateGroup = (groupId: string, patch: Partial<SalesPaymentGroup>) => {
    updateCap({
      salesPaymentGroups: groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)),
    });
  };

  const deleteGroup = (groupId: string) => {
    updateCap({ salesPaymentGroups: groups.filter((g) => g.id !== groupId) });
  };

  const applyPresetToGroup = (groupId: string, presetId: string) => {
    const preset = PAYMENT_PLAN_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    updateGroup(groupId, {
      installments: preset.installments.map((x, i) => ({ ...x, id: `gi-${groupId}-${i}-${Date.now()}` })),
    });
  };

  const updateGroupInstallment = (
    groupId: string,
    instId: string,
    patch: Partial<SalesInstallment>
  ) => {
    updateCap({
      salesPaymentGroups: groups.map((g) =>
        g.id === groupId
          ? { ...g, installments: g.installments.map((it) => (it.id === instId ? { ...it, ...patch } : it)) }
          : g
      ),
    });
  };

  const addGroupInstallment = (groupId: string) => {
    updateCap({
      salesPaymentGroups: groups.map((g) =>
        g.id === groupId
          ? {
              ...g,
              installments: [
                ...g.installments,
                { id: `gi-${Date.now()}`, label: `Đợt ${g.installments.length + 1}`, phase: 'during_exec', pct: 5 },
              ],
            }
          : g
      ),
    });
  };

  const removeGroupInstallment = (groupId: string, instId: string) => {
    updateCap({
      salesPaymentGroups: groups.map((g) =>
        g.id === groupId
          ? { ...g, installments: g.installments.filter((it) => it.id !== instId) }
          : g
      ),
    });
  };

  // Investors (1 NĐT vs Nhiều NĐT)
  const investorMode = cap.investorMode ?? 'single';
  const defaultInvestors: InvestorShare[] =
    cap.investors && cap.investors.length > 0
      ? cap.investors
      : [
          { id: 'inv-1', name: model.investor || 'Nhà đầu tư chính (Lead)', role: 'Chủ đầu tư', equitySharePct: 60 },
          { id: 'inv-2', name: 'Đối tác góp vốn / Quỹ ĐT', role: 'Cổ đông tài chính', equitySharePct: 40 },
        ];

  const investorShareSum = defaultInvestors.reduce((s, inv) => s + inv.equitySharePct, 0);
  const totalEquityReturned = periods.reduce((s, p) => s + (p.equityReturn ?? 0), 0);
  const totalDividendPaid = periods.reduce((s, p) => s + (p.dividendPaid ?? 0), 0);
  const totalProvisionalTax = periods.reduce((s, p) => s + (p.taxProvisional ?? 0), 0);

  const toggleInvestorMode = (nextMode: 'single' | 'multi') => {
    if (nextMode === 'multi' && (!cap.investors || cap.investors.length === 0)) {
      updateCap({ investorMode: nextMode, investors: defaultInvestors });
    } else {
      updateCap({ investorMode: nextMode });
    }
  };

  const updateInvestor = (id: string, patch: Partial<InvestorShare>) => {
    updateCap({
      investors: defaultInvestors.map((inv) => (inv.id === id ? { ...inv, ...patch } : inv)),
    });
  };

  const addInvestor = () => {
    updateCap({
      investors: [
        ...defaultInvestors,
        { id: `inv-${Date.now()}`, name: `Cổ đông ${defaultInvestors.length + 1}`, role: 'Đối tác góp vốn', equitySharePct: 0 },
      ],
    });
  };

  const removeInvestor = (id: string) => {
    if (defaultInvestors.length <= 1) return;
    updateCap({ investors: defaultInvestors.filter((inv) => inv.id !== id) });
  };

  // Manual Sales/MKT overrides
  const manualMktOverrides = model.salesMktManualOverrides ?? {};
  const hasManualMktOverrides = Object.keys(manualMktOverrides).length > 0;

  const setMktOverride = (periodKey: string, val: number) => {
    onChange({
      ...model,
      salesMktManualOverrides: { ...manualMktOverrides, [periodKey]: Math.max(0, val) },
    });
  };

  // Custom Capital Injections for CUSTOM_MANUAL
  const customInj = cap.customPeriodInjections ?? {};
  const setCustomInjection = (periodKey: string, field: 'equity' | 'debt' | 'custUsed', val: number) => {
    const cur = customInj[periodKey] ?? {};
    updateCap({
      customPeriodInjections: {
        ...customInj,
        [periodKey]: { ...cur, [field]: Math.max(0, val) },
      },
    });
  };

  const fillCustomFromCurrent = () => {
    const map: Record<string, { equity: number; debt: number; custUsed: number }> = {};
    for (const p of periods) {
      map[p.key] = {
        equity: Number(p.equityDrawdown.toFixed(1)),
        debt: Number(p.debtDrawdown.toFixed(1)),
        custUsed: Number(p.customerUsedForFunding.toFixed(1)),
      };
    }
    updateCap({ customPeriodInjections: map });
  };

  // Charts
  const demandChartData = periods.map((p) => ({
    label: p.shortLabel,
    equity: Number(p.equityDrawdown.toFixed(1)),
    debt: Number(p.debtDrawdown.toFixed(1)),
    customer: Number(p.customerUsedForFunding.toFixed(1)),
    need: Number(p.totalCapexNoIdc.toFixed(1)),
    debtBal: Number(p.debtClosing.toFixed(1)),
  }));

  // VAT explicit decomposition
  const vatRate = opex.vatOnSalesPct / 100;
  const avgPriceNoVat = metrics.effectiveAvgSalePriceMillion;
  const avgPriceVat = avgPriceNoVat * vatRate;
  const avgPriceWithVat = avgPriceNoVat + avgPriceVat;
  const totalVatOutput = metrics.totalRevenue * vatRate;

  // Break-even cost decomposition
  const beArea = Math.max(1, metrics.totalSellableAreaM2);
  const beParts = [
    { label: 'Đất & GPMB (G_BT,TĐC)', val: metrics.gLand },
    { label: 'Xây dựng (G_XD)', val: metrics.gConstruction },
    { label: 'Thiết bị (G_TB)', val: metrics.gEquipment },
    { label: 'QLDA + Tư vấn + Khác', val: metrics.gQlda + metrics.gConsulting + metrics.gOther },
    { label: 'Thuế GTGT đầu vào (VAT)', val: metrics.subtotalVat },
    { label: 'Dự phòng KL & Trượt giá', val: metrics.gDp1 + metrics.gDp2 },
    { label: 'Lãi vay trong TGXD (IDC)', val: metrics.totalIdc },
    { label: 'Chi phí OPEX (BH, G&A, Bảo hành)', val: metrics.totalOpex },
  ];

  // Worst cashflow deficit period for recommendations
  const worstPeriod = periods.reduce(
    (worst, p) => (p.tipCashFlow < worst.tipCashFlow ? p : worst),
    periods[0]
  );

  const recommendations: Array<{ tone: 'warn' | 'ok'; title: string; detail: string }> = [];
  if (metrics.projectNpv < 0) {
    const needRevDeltaPct =
      metrics.totalRevenue > 0 ? (Math.abs(metrics.projectNpv) / metrics.totalRevenue) * 100 * 1.15 : 10;
    const needXdDeltaPct =
      metrics.gConstruction > 0 ? (Math.abs(metrics.projectNpv) / metrics.gConstruction) * 100 * 1.1 : 10;
    recommendations.push({
      tone: 'warn',
      title: `NPV đang âm (${fmtBillion(metrics.projectNpv, 1)} tỷ) — Chưa đạt ngưỡng khả thi`,
      detail: `Cần tăng giá bán khoảng +${needRevDeltaPct.toFixed(1)}% HOẶC tối ưu giảm chi phí xây dựng khoảng -${needXdDeltaPct.toFixed(1)}% để đưa NPV về dương.`,
    });
  }
  if (metrics.projectIrrPct !== null && metrics.projectIrrPct < metrics.waccPct) {
    recommendations.push({
      tone: 'warn',
      title: `IRR (${fmtPct(metrics.projectIrrPct, 1)}) thấp hơn WACC (${fmtPct(metrics.waccPct, 1)})`,
      detail: `Hiệu suất sinh lời thấp hơn chi phí sử dụng vốn. Nên đẩy nhanh tiến độ thu tiền khách hàng hoặc giảm tỷ lệ vay lãi suất cao.`,
    });
  }
  if (metrics.minDscr !== null && metrics.minDscr < 1.2) {
    recommendations.push({
      tone: 'warn',
      title: `DSCR tối thiểu đạt ${metrics.minDscr.toFixed(2)}x (< 1.20x chuẩn ngân hàng)`,
      detail: `Áp lực trả nợ cao. Khuyến nghị chuyển sang tổ hợp vốn "OPTIMAL_IDC" hoặc tăng thời gian ân hạn gốc (+6 tháng) / tăng vốn tự có.`,
    });
  }
  if (cap.comboId !== 'OPTIMAL_IDC' && metrics.totalIdc > metrics.prelimTmdtWithVat * 0.05) {
    recommendations.push({
      tone: 'warn',
      title: `Lãi vay trong TGXD (IDC) đang chiếm ${fmtPct((metrics.totalIdc / Math.max(1, metrics.prelimTmdtWithVat)) * 100, 1)} TMĐT`,
      detail: `Chuyển tổ hợp huy động vốn sang "Tối ưu lãi vay (C→E→D)" có thể tiết kiệm đáng kể chi phí IDC.`,
    });
  }
  if (worstPeriod && worstPeriod.tipCashFlow < -metrics.fullTmdt * 0.12) {
    recommendations.push({
      tone: 'warn',
      title: `Điểm nghẽn dòng tiền lớn nhất tại kỳ ${worstPeriod.label} (${fmtBillion(worstPeriod.tipCashFlow, 1)} tỷ)`,
      detail: `Nên giãn tiến độ thanh toán xây dựng hoặc bố trí đợt thu tiền khách hàng sớm hơn 1–2 kỳ quanh mốc ${worstPeriod.label}.`,
    });
  }
  if (recommendations.length === 0) {
    recommendations.push({
      tone: 'ok',
      title: 'Các chỉ tiêu hiệu quả tài chính đều đạt ngưỡng khả thi FS',
      detail: `NPV = ${fmtBillion(metrics.projectNpv, 1)} tỷ, IRR = ${fmtPct(metrics.projectIrrPct, 1)} > WACC (${fmtPct(metrics.waccPct, 1)}), ROE = ${fmtPct(metrics.roePct, 1)}.`,
    });
  }

  const citMethod: CitRecognitionMethod = opex.citMethod ?? 'on_handover';
  const totalSalesMkt = periods.reduce((s, p) => s + p.opexSalesMkt, 0);
  const totalGa = periods.reduce((s, p) => s + p.opexGa, 0);
  const totalWarranty = periods.reduce((s, p) => s + p.opexWarranty, 0);
  const activePricingMeta = PRICING_MODE_META[cap.pricingMode];
  const finalCashClosing = periods[periods.length - 1]?.cashClosing ?? 0;

  return (
    <div className="space-y-6">
      {/* 1. NHU CẦU VỐN THEO KỲ + BẢNG DÒNG TIỀN GIÁ TRỊ */}
      <section className="bg-white border border-sky-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-sky-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              1. Nhu cầu vốn theo kỳ (liên kết trực tiếp từ Bước 03)
            </h2>
            <p className="text-[11px] text-sky-100 mt-0.5">
              Tổng nhu cầu vốn trước lãi vay: <strong className="font-mono">{fmtBillion(metrics.prelimTmdtWithVat, 1)} tỷ</strong> ·
              IDC vốn hóa: <strong className="font-mono text-amber-300">{fmtBillion(metrics.totalIdc, 1)} tỷ</strong> ·
              TMĐT đầy đủ: <strong className="font-mono text-teal-200">{fmtBillion(metrics.fullTmdt, 1)} tỷ</strong>
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs font-mono">
            <span>Tự có: <strong>{fmtBillion(metrics.totalEquity, 1)}t</strong></span>
            <span>Vay: <strong className="text-teal-200">{fmtBillion(metrics.totalDebt, 1)}t</strong></span>
            <span>Thu KH dùng ĐT: <strong className="text-amber-300">{fmtBillion(metrics.totalCustomerUsedForFunding, 1)}t</strong></span>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={demandChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={fmtShortBillion} width={52} />
                <Tooltip
                  formatter={(v: unknown, name: unknown) => [`${fmtBillion(Number(v), 1)} tỷ`, String(name)]}
                  contentStyle={{ fontSize: 11, borderRadius: 8, borderColor: '#cbd5e1' }}
                />
                <Bar dataKey="equity" stackId="cap" name="Vốn tự có (E)" fill="#0f172a" maxBarSize={22} />
                <Bar dataKey="debt" stackId="cap" name="Vốn vay (D)" fill="#0f766e" maxBarSize={22} />
                <Bar dataKey="customer" stackId="cap" name="Tiền KH dùng (C)" fill="#d97706" maxBarSize={22} />
                <Line type="monotone" dataKey="need" name="Nhu cầu vốn kỳ" stroke="#dc2626" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="debtBal" name="Dư nợ vay cuối kỳ" stroke="#0284c7" strokeWidth={2} strokeDasharray="4 3" dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Numeric value row table directly beneath chart */}
          <div className="overflow-x-auto fs-scroll border border-sky-200 rounded-lg">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-sky-50 text-sky-950 border-b border-sky-200">
                  <th className="sticky left-0 z-10 bg-sky-50 px-3 py-2 text-left font-semibold min-w-[170px] border-r border-sky-200">
                    Chỉ tiêu dòng tiền (tỷ đ)
                  </th>
                  <th className="px-2.5 py-2 text-right font-semibold min-w-[82px] bg-sky-100/70 border-r border-sky-200">
                    Tổng cộng
                  </th>
                  {periods.map((p) => (
                    <th key={p.key} className="px-2 py-2 text-right font-mono font-medium whitespace-nowrap min-w-[68px]">
                      {p.shortLabel}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                <tr className="bg-rose-50/40 font-semibold text-rose-900">
                  <td className="sticky left-0 z-10 bg-rose-50/90 px-3 py-1.5 font-sans font-semibold border-r border-sky-200">
                    Nhu cầu vốn kỳ
                  </td>
                  <td className="px-2.5 py-1.5 text-right bg-sky-50/60 border-r border-sky-200">
                    {fmtBillion(metrics.prelimTmdtWithVat, 1)}
                  </td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-2 py-1.5 text-right">
                      {p.totalCapexNoIdc > 0.05 ? fmtBillion(p.totalCapexNoIdc, 1) : '—'}
                    </td>
                  ))}
                </tr>
                <tr className="text-slate-700">
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-sans border-r border-sky-200">
                    Lũy kế nhu cầu vốn
                  </td>
                  <td className="px-2.5 py-1.5 text-right bg-sky-50/60 border-r border-sky-200 font-semibold">
                    {fmtBillion(metrics.prelimTmdtWithVat, 1)}
                  </td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-2 py-1.5 text-right text-slate-600">
                      {fmtBillion(p.totalCapexNoIdcCumulative, 0)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-sans text-slate-900 border-r border-sky-200">
                    Nguồn: Vốn tự có (E)
                  </td>
                  <td className="px-2.5 py-1.5 text-right bg-sky-50/60 border-r border-sky-200 font-semibold">
                    {fmtBillion(metrics.totalEquity, 1)}
                  </td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-2 py-1.5 text-right">
                      {p.equityDrawdown > 0.05 ? fmtBillion(p.equityDrawdown, 1) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-sans text-teal-800 border-r border-sky-200">
                    Nguồn: Vốn vay NH (D)
                  </td>
                  <td className="px-2.5 py-1.5 text-right bg-sky-50/60 border-r border-sky-200 font-semibold text-teal-800">
                    {fmtBillion(metrics.totalDebt, 1)}
                  </td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-2 py-1.5 text-right text-teal-800">
                      {p.debtDrawdown > 0.05 ? fmtBillion(p.debtDrawdown, 1) : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-sans text-amber-800 border-r border-sky-200">
                    Nguồn: Thu KH dùng (C)
                  </td>
                  <td className="px-2.5 py-1.5 text-right bg-sky-50/60 border-r border-sky-200 font-semibold text-amber-800">
                    {fmtBillion(metrics.totalCustomerUsedForFunding, 1)}
                  </td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-2 py-1.5 text-right text-amber-800">
                      {p.customerUsedForFunding > 0.05 ? fmtBillion(p.customerUsedForFunding, 1) : '—'}
                    </td>
                  ))}
                </tr>
                <tr className="bg-slate-50 text-sky-900">
                  <td className="sticky left-0 z-10 bg-slate-50 px-3 py-1.5 font-sans border-r border-sky-200">
                    Dư nợ vay cuối kỳ
                  </td>
                  <td className="px-2.5 py-1.5 text-right bg-sky-50/60 border-r border-sky-200 text-slate-500">
                    Đỉnh: {fmtBillion(metrics.peakDebt, 0)}
                  </td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-2 py-1.5 text-right">
                      {p.debtClosing > 0.05 ? fmtBillion(p.debtClosing, 1) : '—'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 2. GIẢI CHI TIẾT GIÁ BÁN HÒA VỐN & CƠ CHẾ ĐỊNH GIÁ */}
      <section className="bg-white border border-teal-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-teal-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              2. Giải chi tiết Giá bán hòa vốn & Cơ chế định giá bán
            </h2>
            <p className="text-[11px] text-teal-100 mt-0.5">
              Phân rã từng cấu phần chi phí trên mỗi m² diện tích thông thủy / thương phẩm ({fmtNumber(metrics.totalSellableAreaM2)} m²).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono">
            <span>HV chưa VAT: <strong className="text-white">{fmtBillion(metrics.breakevenPriceNoVatMillion, 2)}</strong> tr/m²</span>
            <span className="text-teal-300">|</span>
            <span>VAT ({opex.vatOnSalesPct}%): <strong className="text-amber-200">{fmtBillion(metrics.breakevenPriceWithVatMillion - metrics.breakevenPriceNoVatMillion, 2)}</strong></span>
            <span className="text-teal-300">|</span>
            <span>HV có VAT: <strong className="text-emerald-200">{fmtBillion(metrics.breakevenPriceWithVatMillion, 2)}</strong> tr/m²</span>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-800 text-white">
                <tr>
                  <th className="px-3 py-2 text-left">Cấu phần giá thành hòa vốn</th>
                  <th className="px-3 py-2 text-right">Tổng tiền (tỷ)</th>
                  <th className="px-3 py-2 text-right">Đơn giá (tr/m² NSA)</th>
                  <th className="px-3 py-2 text-right">Tỷ trọng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {beParts.map((part) => (
                  <tr key={part.label} className="hover:bg-slate-50">
                    <td className="px-3 py-1.5 text-slate-800">{part.label}</td>
                    <td className="px-3 py-1.5 font-mono text-right tabular-nums">{fmtBillion(part.val, 1)}</td>
                    <td className="px-3 py-1.5 font-mono text-right tabular-nums">{fmtBillion((part.val * 1000) / beArea, 2)}</td>
                    <td className="px-3 py-1.5 font-mono text-right text-slate-500 tabular-nums">
                      {fmtPct((part.val / Math.max(1, metrics.fullTmdt + metrics.totalOpex)) * 100, 1)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-teal-50 font-bold text-slate-900">
                <tr>
                  <td className="px-3 py-2">Tổng chi phí (chưa VAT đầu ra)</td>
                  <td className="px-3 py-2 font-mono text-right tabular-nums">{fmtBillion(metrics.fullTmdt + metrics.totalOpex, 1)}</td>
                  <td className="px-3 py-2 font-mono text-right text-teal-900 tabular-nums">{fmtBillion(metrics.breakevenPriceNoVatMillion, 2)}</td>
                  <td className="px-3 py-2 font-mono text-right">100%</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="lg:col-span-5 space-y-3 text-xs">
            <label className="block">
              <span className="font-semibold text-slate-700">Chế độ xác định giá bán áp dụng</span>
              <select
                value={cap.pricingMode}
                onChange={(e) => updateCap({ pricingMode: e.target.value as PricingMode })}
                className="mt-1 w-full px-3 py-2 border border-teal-300 rounded-lg bg-white font-medium text-slate-900"
              >
                {(Object.keys(PRICING_MODE_META) as PricingMode[]).map((k) => (
                  <option key={k} value={k}>
                    {PRICING_MODE_META[k].title}
                  </option>
                ))}
              </select>
            </label>

            {/* Formula & Meaning of Active Mode */}
            <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 space-y-1">
              <div className="text-[11px] font-semibold text-teal-900">Công thức áp dụng:</div>
              <div className="font-mono text-[11px] text-teal-950 bg-white border border-teal-100 rounded px-2 py-1">
                {activePricingMeta.formula}
              </div>
              <div className="text-[11px] text-slate-700 leading-relaxed">
                <strong>Ý nghĩa:</strong> {activePricingMeta.meaning}
              </div>
            </div>

            {cap.pricingMode === 'breakeven_markup' && (
              <label className="block">
                <span className="text-slate-600 font-medium">Biên lợi nhuận ròng mục tiêu (%)</span>
                <input
                  type="number"
                  step={1}
                  value={cap.targetNetMarginPct}
                  onChange={(e) => updateCap({ targetNetMarginPct: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                />
              </label>
            )}
            {cap.pricingMode === 'market_benchmark' && (
              <label className="block">
                <span className="text-slate-600 font-medium">Giá bán thị trường tham chiếu (tr/m² thông thủy, chưa VAT)</span>
                <input
                  type="number"
                  step={1}
                  value={cap.marketBenchmarkPrice}
                  onChange={(e) => updateCap({ marketBenchmarkPrice: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                />
              </label>
            )}
            {cap.pricingMode === 'lump_sum_target' && (
              <label className="block">
                <span className="text-slate-600 font-medium">Tổng doanh thu mục tiêu (tỷ đồng, chưa VAT)</span>
                <input
                  type="number"
                  step={10}
                  value={cap.lumpSumTargetRevenue}
                  onChange={(e) => updateCap({ lumpSumTargetRevenue: Number(e.target.value) || 0 })}
                  className="mt-1 w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                />
              </label>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
              <div className="grid grid-cols-3 gap-2 pb-1.5 border-b border-slate-200 text-center">
                <div>
                  <div className="text-[10px] text-slate-500">Chưa VAT</div>
                  <div className="font-mono font-bold text-slate-900">{fmtBillion(avgPriceNoVat, 2)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">VAT ({opex.vatOnSalesPct}%)</div>
                  <div className="font-mono font-bold text-amber-800">{fmtBillion(avgPriceVat, 2)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Có VAT (tr/m²)</div>
                  <div className="font-mono font-bold text-teal-800">{fmtBillion(avgPriceWithVat, 2)}</div>
                </div>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Chênh lệch so với giá hòa vốn</span>
                <strong className={`font-mono ${metrics.breakevenPriceDeltaPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {metrics.breakevenPriceDeltaPct >= 0 ? '+' : ''}
                  {fmtPct(metrics.breakevenPriceDeltaPct, 1)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Sản lượng hòa vốn</span>
                <strong className="font-mono text-slate-900">{fmtPct(metrics.breakevenVolumePct, 1)}</strong>
              </div>
            </div>
          </div>

          {/* All 4 Pricing Modes Reference Cards */}
          <div className="lg:col-span-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px]">
            {(Object.keys(PRICING_MODE_META) as PricingMode[]).map((k) => {
              const active = cap.pricingMode === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => updateCap({ pricingMode: k })}
                  className={`text-left rounded-lg border p-2.5 transition-colors ${
                    active
                      ? 'bg-teal-900 text-white border-teal-900'
                      : 'bg-slate-50/70 text-slate-700 border-slate-200 hover:bg-teal-50/50'
                  }`}
                >
                  <div className="font-semibold leading-snug">{PRICING_MODE_META[k].title}</div>
                  <div className={`mt-1 leading-relaxed ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                    {PRICING_MODE_META[k].meaning}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. KẾ HOẠCH MỞ BÁN, QUY ĐỔI GFA→NFA→NSA & NHÓM SỐ LƯỢNG SP TÙY CHỌN */}
      <section className="bg-white border border-amber-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-amber-800 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold">
              3. Kế hoạch mở bán, Quy đổi diện tích (GFA → NFA → NSA) & Nhóm tiến độ thu tiền KH
            </h2>
            <p className="text-[11px] text-amber-100 mt-0.5">
              Luật KDBĐS 2023 giới hạn thu tối đa 70% giá trị HĐMB trước bàn giao (nhà ở hình thành trong tương lai).
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <span className="text-amber-100">Mở bán sau khởi công (tháng):</span>
            <input
              type="number"
              value={cap.salesStartOffsetMonths}
              onChange={(e) => updateCap({ salesStartOffsetMonths: Number(e.target.value) || 0 })}
              className="w-16 px-2 py-1 font-mono bg-white text-slate-900 rounded text-center"
            />
          </label>
        </div>

        <div className="p-5 space-y-5">
          {/* GFA -> NFA -> NSA -> Unit Count Summary */}
          <div className="overflow-x-auto border border-amber-200 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-amber-50 text-amber-950 border-b border-amber-200">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold">Sản phẩm</th>
                  <th className="px-3 py-2 text-right font-semibold">GFA sàn XD (m²)</th>
                  <th className="px-3 py-2 text-right font-semibold">NFA tim tường (m²)</th>
                  <th className="px-3 py-2 text-right font-semibold">NSA thông thủy (m²)</th>
                  <th className="px-3 py-2 text-right font-semibold">DT TB / căn</th>
                  <th className="px-3 py-2 text-right font-semibold">Tổng SL SP</th>
                  <th className="px-3 py-2 text-right font-semibold">Đã gán nhóm</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {productAreaStats.map((st) => {
                  const assigned = groups
                    .filter((g) => g.productId === st.prod.id)
                    .reduce((s, g) => s + g.unitCount, 0);
                  const mismatch = groups.length > 0 && assigned !== st.totalUnits;
                  return (
                    <tr key={st.prod.id} className="hover:bg-slate-50">
                      <td className="px-3 py-1.5 font-sans font-medium text-slate-900">{st.prod.name}</td>
                      <td className="px-3 py-1.5 text-right">{fmtNumber(st.gfa)}</td>
                      <td className="px-3 py-1.5 text-right text-slate-700">{fmtNumber(Math.round(st.nfa))}</td>
                      <td className="px-3 py-1.5 text-right font-semibold text-teal-800">
                        {fmtNumber(Math.round(st.nsa))} <span className="text-[10px] font-normal text-slate-400">({st.prod.sellableRatio}%)</span>
                      </td>
                      <td className="px-3 py-1.5 text-right">{st.prod.avgUnitAreaM2} m²</td>
                      <td className="px-3 py-1.5 text-right font-bold text-slate-900">{fmtNumber(st.totalUnits)} căn</td>
                      <td className={`px-3 py-1.5 text-right font-semibold ${mismatch ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {groups.length > 0 ? `${fmtNumber(assigned)} / ${fmtNumber(st.totalUnits)}` : 'Theo mặc định SP'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Custom Sales Payment Groups Manager */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Nhóm số lượng SP & Tiến độ thu tiền tùy chọn (Ghi đè tự động khi có nhóm)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Gom nhóm số lượng căn/sản phẩm tùy ý để gán chính sách thanh toán riêng (VD: giỏ hàng nhanh, giãn tiến độ, thanh toán chuẩn...).
                </p>
              </div>
              <div className="flex items-center gap-2">
                {groups.length === 0 && (
                  <button
                    type="button"
                    onClick={seedGroupsFromProducts}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-900 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
                  >
                    Khởi tạo nhóm từ SP
                  </button>
                )}
                <button
                  type="button"
                  onClick={addPaymentGroup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm nhóm tiến độ mới
                </button>
              </div>
            </div>

            {groups.length > 0 && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {groups.map((grp) => {
                  const prodStat = productAreaStats.find((s) => s.prod.id === grp.productId);
                  const execPct = grp.installments
                    .filter((x) => x.phase === 'during_exec')
                    .reduce((s, x) => s + x.pct, 0);
                  const sumPct = grp.installments.reduce((s, x) => s + x.pct, 0);
                  const overCap = execPct > 70;
                  const shareOfProd = prodStat ? (grp.unitCount / Math.max(1, prodStat.totalUnits)) * 100 : 0;
                  return (
                    <div key={grp.id} className="border border-amber-300 rounded-lg overflow-hidden text-xs bg-white">
                      <div className="bg-amber-50 px-3 py-2 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2">
                        <input
                          type="text"
                          value={grp.name}
                          onChange={(e) => updateGroup(grp.id, { name: e.target.value })}
                          className="flex-1 min-w-[160px] px-2 py-1 text-xs font-semibold text-slate-900 bg-white border border-amber-200 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => deleteGroup(grp.id)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          title="Xóa nhóm tiến độ"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="px-3 py-2 bg-slate-50/70 border-b border-slate-200 grid grid-cols-12 gap-2 items-center">
                        <select
                          value={grp.productId}
                          onChange={(e) => updateGroup(grp.id, { productId: e.target.value })}
                          className="col-span-5 px-2 py-1 text-[11px] bg-white border border-slate-300 rounded"
                        >
                          {model.products.map((p) => (
                            <option key={p.id} value={p.id}>{p.name}</option>
                          ))}
                        </select>
                        <label className="col-span-3 flex items-center gap-1 text-[11px]">
                          <span className="text-slate-500">SL:</span>
                          <input
                            type="number"
                            min={1}
                            value={grp.unitCount}
                            onChange={(e) => updateGroup(grp.id, { unitCount: Math.max(0, Number(e.target.value) || 0) })}
                            className="w-full px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                          />
                        </label>
                        <select
                          value=""
                          onChange={(e) => e.target.value && applyPresetToGroup(grp.id, e.target.value)}
                          className="col-span-4 px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded"
                        >
                          <option value="">Áp mẫu tiến độ...</option>
                          {PAYMENT_PLAN_PRESETS.map((pr) => (
                            <option key={pr.id} value={pr.id}>{pr.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="px-3 py-1 bg-white text-[10px] text-slate-600 flex flex-wrap justify-between border-b border-slate-100">
                        <span>Tỷ trọng SP: <strong className="font-mono">{fmtPct(shareOfProd, 1)}</strong> ({fmtNumber(grp.unitCount)} căn)</span>
                        <span>
                          Trong TGXD: <strong className={overCap ? 'text-rose-700' : 'text-emerald-700'}>{execPct}%</strong> · Tổng: <strong className={sumPct !== 100 ? 'text-amber-700' : 'text-slate-900'}>{sumPct}%</strong>
                        </span>
                      </div>
                      {overCap && (
                        <div className="px-3 py-1.5 bg-rose-50 text-rose-800 text-[11px] border-b border-rose-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Vượt trần thu 70% trong TGXD theo Luật KDBĐS 2023.
                        </div>
                      )}
                      <div className="p-2 space-y-1">
                        {grp.installments.map((inst) => (
                          <div key={inst.id} className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={inst.label}
                              onChange={(e) => updateGroupInstallment(grp.id, inst.id, { label: e.target.value })}
                              className="flex-1 px-2 py-1 border border-slate-200 rounded text-[11px]"
                            />
                            <select
                              value={inst.phase}
                              onChange={(e) =>
                                updateGroupInstallment(grp.id, inst.id, { phase: e.target.value as SalesInstallment['phase'] })
                              }
                              className="w-24 px-1 py-1 border border-slate-200 rounded text-[11px] bg-white"
                            >
                              <option value="during_exec">Trong TGXD</option>
                              <option value="handover">Bàn giao</option>
                              <option value="ops">Vận hành/Sổ</option>
                            </select>
                            <input
                              type="number"
                              value={inst.pct}
                              onChange={(e) => updateGroupInstallment(grp.id, inst.id, { pct: Number(e.target.value) || 0 })}
                              className="w-14 px-1.5 py-1 font-mono text-right border border-slate-200 rounded text-[11px]"
                            />
                            <span className="text-slate-400">%</span>
                            <button
                              type="button"
                              onClick={() => removeGroupInstallment(grp.id, inst.id)}
                              className="p-1 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          onClick={() => addGroupInstallment(grp.id)}
                          className="mt-1 inline-flex items-center gap-1 px-2 py-1 text-[11px] text-amber-800 hover:bg-amber-50 rounded"
                        >
                          <Plus className="w-3 h-3" /> Thêm đợt thanh toán
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Default per-product plans when no custom groups */}
            {groups.length === 0 && (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {model.products.map((prod) => {
                  const plan = getProductPlan(prod.id);
                  const execPct = plan.installments
                    .filter((x) => x.phase === 'during_exec')
                    .reduce((s, x) => s + x.pct, 0);
                  const sumPct = plan.installments.reduce((s, x) => s + x.pct, 0);
                  const overCap = execPct > 70;
                  return (
                    <div key={prod.id} className="border border-slate-200 rounded-lg overflow-hidden text-xs">
                      <div className="bg-slate-800 text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">{prod.name}</div>
                          <div className="text-[10px] text-slate-300">
                            Trong TGXD: <strong className={overCap ? 'text-rose-300' : 'text-emerald-300'}>{execPct}%</strong> · Tổng: {sumPct}%
                          </div>
                        </div>
                        <select
                          value={PAYMENT_PLAN_PRESETS.find((pr) => pr.name === plan.presetName)?.id ?? ''}
                          onChange={(e) => applyPresetToProduct(prod.id, e.target.value)}
                          className="px-2 py-1 text-[11px] rounded bg-white text-slate-900"
                        >
                          <option value="">Chọn mẫu tiến độ...</option>
                          {PAYMENT_PLAN_PRESETS.map((pr) => (
                            <option key={pr.id} value={pr.id}>{pr.name}</option>
                          ))}
                        </select>
                      </div>
                      {overCap && (
                        <div className="px-3 py-1.5 bg-rose-50 text-rose-800 text-[11px] border-b border-rose-200 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Vượt trần thu 70% trong TGXD theo Luật KDBĐS 2023.
                        </div>
                      )}
                      <div className="p-2 space-y-1">
                        {plan.installments.map((inst) => (
                          <div key={inst.id} className="flex items-center gap-2">
                            <input
                              type="text"
                              value={inst.label}
                              onChange={(e) => updateProductInstallment(prod.id, inst.id, { label: e.target.value })}
                              className="flex-1 px-2 py-1 border border-slate-200 rounded text-[11px]"
                            />
                            <select
                              value={inst.phase}
                              onChange={(e) =>
                                updateProductInstallment(prod.id, inst.id, {
                                  phase: e.target.value as SalesInstallment['phase'],
                                })
                              }
                              className="w-28 px-1.5 py-1 border border-slate-200 rounded text-[11px] bg-white"
                            >
                              <option value="during_exec">Trong TGXD</option>
                              <option value="handover">Bàn giao</option>
                              <option value="ops">Vận hành/Sổ</option>
                            </select>
                            <input
                              type="number"
                              value={inst.pct}
                              onChange={(e) =>
                                updateProductInstallment(prod.id, inst.id, { pct: Number(e.target.value) || 0 })
                              }
                              className="w-16 px-1.5 py-1 font-mono text-right border border-slate-200 rounded text-[11px]"
                            />
                            <span className="text-slate-400 w-3">%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 4. OPEX & THUẾ — 4 KHỐI MÀU RIÊNG BIỆT */}
      <section className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            4. Chi phí bán hàng (BH/MKT), Quản lý (G&A), Hậu mãi / Bảo hành & Thuế
          </h2>
          <span className="text-xs font-mono text-slate-600">
            Tổng OPEX: <strong>{fmtBillion(metrics.totalOpex, 1)} tỷ</strong> · Tổng thuế TNDN: <strong>{fmtBillion(metrics.totalTax, 1)} tỷ</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* 4A. BH & TIẾP THỊ (CHI TIẾT + PHÂN BỔ KỲ) */}
          <div className="lg:col-span-7 bg-white border border-rose-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-rose-800 text-white px-4 py-2.5 flex items-center justify-between text-xs font-semibold">
              <span>4A. Chi phí Bán hàng & Tiếp thị (Chi tiết + Sửa phân bổ theo kỳ)</span>
              <span className="font-mono">{fmtBillion(totalSalesMkt, 1)} tỷ</span>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2">
                  <span className="text-slate-600">Cơ sở tính MKT:</span>
                  <select
                    value={opex.salesMktMode}
                    onChange={(e) => updateOpex({ salesMktMode: e.target.value as OpexCalcMode })}
                    className="px-2 py-1 border border-slate-300 rounded bg-white"
                  >
                    <option value="pct_revenue">% Doanh thu</option>
                    <option value="pct_tmdt">% TMĐT</option>
                    <option value="lump_sum">Trọn gói (tỷ)</option>
                  </select>
                </label>
                {opex.salesMktMode === 'lump_sum' ? (
                  <label className="flex items-center gap-1.5">
                    <span className="text-slate-600">Ngân sách MKT trọn gói (tỷ):</span>
                    <input
                      type="number"
                      value={opex.salesMarketingLumpSum}
                      onChange={(e) => updateOpex({ salesMarketingLumpSum: Number(e.target.value) || 0 })}
                      className="w-24 px-2 py-1 font-mono text-right border border-rose-300 rounded"
                    />
                  </label>
                ) : (
                  <span className="text-[11px] font-mono text-rose-800">
                    Tổng MKT con: <strong>{totalMktSubPct}%</strong> + Môi giới {opex.brokeragePct}% + CK {opex.discountPct}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <label className="block">
                  <span className="text-[11px] text-slate-600">Quảng cáo Digital / Media (%)</span>
                  <input
                    type="number"
                    step={0.1}
                    value={mktAds}
                    onChange={(e) => updateMktSub({ mktAdsDigitalPct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-600">Sự kiện mở bán / Launch (%)</span>
                  <input
                    type="number"
                    step={0.1}
                    value={mktEvent}
                    onChange={(e) => updateMktSub({ mktEventLaunchPct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-600">Nhà mẫu / Sales Gallery (%)</span>
                  <input
                    type="number"
                    step={0.1}
                    value={mktModel}
                    onChange={(e) => updateMktSub({ mktModelHousePct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-600">Thưởng KPI / Pr & Branding (%)</span>
                  <input
                    type="number"
                    step={0.1}
                    value={mktBonus}
                    onChange={(e) => updateMktSub({ mktBonusKpiPct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-600">Hoa hồng môi giới (% DT)</span>
                  <input
                    type="number"
                    step={0.2}
                    value={opex.brokeragePct}
                    onChange={(e) => updateOpex({ brokeragePct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-600">Chiết khấu KH (% DT)</span>
                  <input
                    type="number"
                    step={0.2}
                    value={opex.discountPct}
                    onChange={(e) => updateOpex({ discountPct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
              </div>

              {/* Editable per-period allocation table for Sales & MKT */}
              <div className="pt-2 border-t border-rose-100 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-rose-900">
                    Bảng phân bổ CP Bán hàng & MKT theo kỳ (nhập trực tiếp để ghi đè, đơn vị: tỷ đ)
                  </span>
                  {hasManualMktOverrides && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...model, salesMktManualOverrides: {} })}
                      className="inline-flex items-center gap-1 text-rose-700 hover:underline whitespace-nowrap"
                    >
                      <RotateCcw className="w-3 h-3" /> Đặt lại tự động
                    </button>
                  )}
                </div>
                <div className="overflow-x-auto fs-scroll border border-rose-100 rounded">
                  <table className="text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-rose-50 text-rose-950">
                        {periods.map((p) => (
                          <th key={p.key} className="px-1.5 py-1 font-mono font-medium whitespace-nowrap border-r border-rose-100 min-w-[64px]">
                            {p.shortLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        {periods.map((p) => {
                          const isManual = manualMktOverrides[p.key] !== undefined;
                          const dispVal = isManual ? manualMktOverrides[p.key] : Number(p.opexSalesMkt.toFixed(1));
                          return (
                            <td key={p.key} className="p-0.5 border-r border-rose-100">
                              <input
                                type="number"
                                step={0.5}
                                value={dispVal}
                                onChange={(e) => setMktOverride(p.key, Number(e.target.value) || 0)}
                                className={`w-14 px-1 py-0.5 font-mono text-right rounded text-[11px] border ${
                                  isManual
                                    ? 'bg-amber-50 border-amber-400 text-amber-950 font-semibold'
                                    : 'bg-white border-transparent hover:border-slate-200 text-slate-700'
                                }`}
                              />
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>

          {/* 4B. G&A (GỌN) + 4C. HẬU MÃI / BẢO HÀNH (CHI TIẾT) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
              <div className="bg-slate-700 text-white px-4 py-2.5 flex items-center justify-between text-xs font-semibold">
                <span>4B. Chi phí Quản lý doanh nghiệp (G&A)</span>
                <span className="font-mono">{fmtBillion(totalGa, 1)} tỷ</span>
              </div>
              <div className="p-3.5 grid grid-cols-2 gap-3 text-xs">
                <label className="block">
                  <span className="text-[11px] text-slate-600">Cách tính</span>
                  <select
                    value={opex.gaMode}
                    onChange={(e) => updateOpex({ gaMode: e.target.value as OpexCalcMode })}
                    className="mt-0.5 w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                  >
                    <option value="pct_revenue">% Doanh thu</option>
                    <option value="pct_tmdt">% TMĐT</option>
                    <option value="lump_sum">Trọn gói (tỷ)</option>
                  </select>
                </label>
                {opex.gaMode === 'lump_sum' ? (
                  <label className="block">
                    <span className="text-[11px] text-slate-600">Tổng G&A (tỷ đ)</span>
                    <input
                      type="number"
                      step={1}
                      value={opex.gaLumpSum}
                      onChange={(e) => updateOpex({ gaLumpSum: Number(e.target.value) || 0 })}
                      className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded"
                    />
                  </label>
                ) : (
                  <label className="block">
                    <span className="text-[11px] text-slate-600">Tỷ lệ G&A (%)</span>
                    <input
                      type="number"
                      step={0.2}
                      value={opex.gaPct}
                      onChange={(e) => updateOpex({ gaPct: Number(e.target.value) || 0 })}
                      className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded"
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-xs">
              <div className="bg-emerald-800 text-white px-4 py-2.5 flex items-center justify-between text-xs font-semibold">
                <span>4C. Chi phí Hậu mãi & Bảo hành (Chi tiết)</span>
                <span className="font-mono">{fmtBillion(totalWarranty, 1)} tỷ</span>
              </div>
              <div className="p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={opex.warrantyMode}
                    onChange={(e) => updateOpex({ warrantyMode: e.target.value as OpexCalcMode })}
                    className="px-2 py-1 border border-slate-300 rounded bg-white"
                  >
                    <option value="pct_revenue">% Doanh thu</option>
                    <option value="pct_tmdt">% TMĐT</option>
                    <option value="lump_sum">Trọn gói (tỷ)</option>
                  </select>
                  {opex.warrantyMode === 'lump_sum' ? (
                    <input
                      type="number"
                      value={opex.warrantyLumpSum}
                      onChange={(e) => updateOpex({ warrantyLumpSum: Number(e.target.value) || 0 })}
                      className="w-24 px-2 py-1 font-mono text-right border border-emerald-300 rounded"
                    />
                  ) : (
                    <span className="font-mono text-[11px] text-emerald-900">
                      Tổng tỷ lệ: <strong>{totalWarSubPct}%</strong>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-slate-600">Sửa chữa bảo hành (%)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={warDefect}
                      onChange={(e) => updateWarSub({ warrantyDefectPct: Number(e.target.value) || 0 })}
                      className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-600">Hỗ trợ vận hành (%)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={warMaint}
                      onChange={(e) => updateWarSub({ maintenanceFundPct: Number(e.target.value) || 0 })}
                      className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-slate-600">Thủ tục cấp sổ hồng (%)</span>
                    <input
                      type="number"
                      step={0.1}
                      value={warCert}
                      onChange={(e) => updateWarSub({ handoverOpsCertPct: Number(e.target.value) || 0 })}
                      className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* 4D. THUẾ (VAT + 3 PHƯƠNG PHÁP GHI NHẬN THUẾ TNDN) */}
          <div className="lg:col-span-12 bg-white border border-indigo-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-indigo-900 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span>4D. Thuế GTGT đầu ra (VAT) & Thuế Thu nhập Doanh nghiệp (TNDN / CIT)</span>
              <span className="font-mono">
                VAT đầu ra ước tính: {fmtBillion(totalVatOutput, 1)} tỷ · Thuế TNDN: {fmtBillion(metrics.totalTax, 1)} tỷ
                {citMethod === 'provisional_1pct' ? ` (tạm nộp: ${fmtBillion(totalProvisionalTax, 1)} tỷ)` : ''}
              </span>
            </div>
            <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs items-center">
              <div className="lg:col-span-4 grid grid-cols-3 gap-2 text-center">
                <div className="bg-indigo-50/70 border border-indigo-100 rounded-lg p-2">
                  <div className="text-[10px] text-slate-500">Giá TB chưa VAT</div>
                  <div className="font-mono font-bold text-slate-900">{fmtBillion(avgPriceNoVat, 2)} tr</div>
                </div>
                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-2">
                  <div className="text-[10px] text-amber-800">Tiền VAT ({opex.vatOnSalesPct}%)</div>
                  <div className="font-mono font-bold text-amber-900">{fmtBillion(avgPriceVat, 2)} tr</div>
                </div>
                <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-2">
                  <div className="text-[10px] text-teal-800">Giá có VAT</div>
                  <div className="font-mono font-bold text-teal-900">{fmtBillion(avgPriceWithVat, 2)} tr</div>
                </div>
              </div>

              <div className="lg:col-span-3 grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] text-slate-600">VAT đầu ra (%)</span>
                  <input
                    type="number"
                    value={opex.vatOnSalesPct}
                    onChange={(e) => updateOpex({ vatOnSalesPct: Number(e.target.value) || 0 })}
                    className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-600">Thuế suất TNDN (%)</span>
                  <input
                    type="number"
                    value={opex.corporateTaxPct}
                    onChange={(e) => updateOpex({ corporateTaxPct: Number(e.target.value) || 20 })}
                    className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded"
                  />
                </label>
              </div>

              <div className="lg:col-span-5">
                <label className="block">
                  <span className="text-[11px] font-semibold text-indigo-950">
                    Phương pháp ghi nhận Thuế TNDN (CIT)
                  </span>
                  <select
                    value={citMethod}
                    onChange={(e) => updateOpex({ citMethod: e.target.value as CitRecognitionMethod })}
                    className="mt-0.5 w-full px-2.5 py-1.5 border border-indigo-300 rounded bg-white text-slate-900 font-medium"
                  >
                    {(Object.keys(CIT_METHOD_META) as CitRecognitionMethod[]).map((k) => (
                      <option key={k} value={k}>{CIT_METHOD_META[k].label}</option>
                    ))}
                  </select>
                </label>
                <p className="text-[11px] text-slate-600 mt-1">{CIT_METHOD_META[citMethod].desc}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. CƠ CẤU VỐN, NHÀ ĐẦU TƯ & DROPDOWN 10 TỔ HỢP E/D/C */}
      <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-slate-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            5. Cơ cấu Vốn tự có, Vốn vay, Nhà đầu tư & 10 Chế độ phân bổ E / D / C
          </h2>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={cap.equityReturnEnabled !== false}
              onChange={(e) => updateCap({ equityReturnEnabled: e.target.checked })}
              className="accent-teal-400"
            />
            <span>Hoàn vốn tự có trước khi chia lợi nhuận</span>
          </label>
        </div>

        <div className="p-5 space-y-5">
          {/* Core capital parameters */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-600">Tỷ lệ Vốn tự có (%)</span>
              <input
                type="number"
                value={cap.equityRatioPct}
                onChange={(e) => updateCap({ equityRatioPct: Number(e.target.value) || 0 })}
                className="mt-1 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Trần vay NH (%)</span>
              <input
                type="number"
                value={cap.maxDebtRatioPct}
                onChange={(e) => updateCap({ maxDebtRatioPct: Number(e.target.value) || 0 })}
                className="mt-1 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Lãi suất vay (%/năm)</span>
              <input
                type="number"
                step={0.25}
                value={cap.debtInterestRatePct}
                onChange={(e) => updateCap({ debtInterestRatePct: Number(e.target.value) || 0 })}
                className="mt-1 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Chi phí vốn CSH Ke (%)</span>
              <input
                type="number"
                step={0.5}
                value={cap.costOfEquityPct}
                onChange={(e) => updateCap({ costOfEquityPct: Number(e.target.value) || 14 })}
                className="mt-1 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Ân hạn gốc (tháng)</span>
              <input
                type="number"
                value={cap.gracePeriodMonths}
                onChange={(e) => updateCap({ gracePeriodMonths: Number(e.target.value) || 0 })}
                className="mt-1 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
              />
            </label>
            <label className="block">
              <span className="text-slate-600">Cách trả nợ gốc</span>
              <select
                value={cap.repaymentMethod}
                onChange={(e) => updateCap({ repaymentMethod: e.target.value as DebtRepaymentMethod })}
                className="mt-1 w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
              >
                {(Object.keys(DEBT_REPAYMENT_LABELS) as DebtRepaymentMethod[]).map((k) => (
                  <option key={k} value={k}>
                    {DEBT_REPAYMENT_LABELS[k].name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* 1 NĐT vs Nhiều NĐT */}
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Users className="w-4 h-4 text-teal-700" />
                Mô hình Nhà đầu tư góp vốn tự có
              </div>
              <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden bg-white">
                <button
                  type="button"
                  onClick={() => toggleInvestorMode('single')}
                  className={`px-3 py-1 font-medium whitespace-nowrap ${
                    investorMode === 'single' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  1 Nhà đầu tư (100%)
                </button>
                <button
                  type="button"
                  onClick={() => toggleInvestorMode('multi')}
                  className={`px-3 py-1 font-medium whitespace-nowrap ${
                    investorMode === 'multi' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Nhiều Nhà đầu tư / Liên doanh
                </button>
              </div>
            </div>

            {investorMode === 'single' ? (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs bg-white border border-slate-200 rounded-lg p-3">
                <div>
                  <div className="text-[11px] text-slate-500">Chủ đầu tư (100%)</div>
                  <div className="font-semibold text-slate-900 truncate">{model.investor || 'Chủ đầu tư'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Tổng vốn tự có góp</div>
                  <div className="font-mono font-bold text-slate-900">{fmtBillion(metrics.totalEquity, 1)} tỷ</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Vốn tự có hoàn lại</div>
                  <div className="font-mono font-bold text-teal-800">{fmtBillion(totalEquityReturned, 1)} tỷ</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Lợi nhuận chia (Cổ tức)</div>
                  <div className="font-mono font-bold text-emerald-700">{fmtBillion(totalDividendPaid, 1)} tỷ</div>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {Math.abs(investorShareSum - 100) > 0.01 && (
                  <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    Tổng tỷ lệ góp vốn đang là <strong>{fmtPct(investorShareSum, 1)}</strong> (cần bằng 100%).
                  </div>
                )}
                <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-2.5 py-1.5 text-left">Tên Nhà đầu tư</th>
                        <th className="px-2.5 py-1.5 text-left">Vai trò</th>
                        <th className="px-2.5 py-1.5 text-right w-24">Tỷ lệ (%)</th>
                        <th className="px-2.5 py-1.5 text-right">Vốn góp (tỷ)</th>
                        <th className="px-2.5 py-1.5 text-right">Hoàn vốn (tỷ)</th>
                        <th className="px-2.5 py-1.5 text-right">LN chia (tỷ)</th>
                        <th className="px-2.5 py-1.5 text-right">Tổng thu về</th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {defaultInvestors.map((inv) => {
                        const r = inv.equitySharePct / 100;
                        const eqIn = metrics.totalEquity * r;
                        const eqRet = totalEquityReturned * r;
                        const div = totalDividendPaid * r;
                        return (
                          <tr key={inv.id}>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={inv.name}
                                onChange={(e) => updateInvestor(inv.id, { name: e.target.value })}
                                className="w-full px-1.5 py-0.5 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="px-2 py-1">
                              <input
                                type="text"
                                value={inv.role}
                                onChange={(e) => updateInvestor(inv.id, { role: e.target.value })}
                                className="w-full px-1.5 py-0.5 border border-slate-200 rounded"
                              />
                            </td>
                            <td className="px-2 py-1 text-right">
                              <input
                                type="number"
                                step={1}
                                value={inv.equitySharePct}
                                onChange={(e) => updateInvestor(inv.id, { equitySharePct: Number(e.target.value) || 0 })}
                                className="w-16 px-1.5 py-0.5 font-mono text-right border border-slate-200 rounded"
                              />
                            </td>
                            <td className="px-2.5 py-1 font-mono text-right">{fmtBillion(eqIn, 1)}</td>
                            <td className="px-2.5 py-1 font-mono text-right text-teal-800">{fmtBillion(eqRet, 1)}</td>
                            <td className="px-2.5 py-1 font-mono text-right text-emerald-700">{fmtBillion(div, 1)}</td>
                            <td className="px-2.5 py-1 font-mono text-right font-bold text-slate-900">{fmtBillion(eqRet + div, 1)}</td>
                            <td className="px-1 py-1 text-center">
                              <button
                                type="button"
                                onClick={() => removeInvestor(inv.id)}
                                disabled={defaultInvestors.length <= 1}
                                className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <button
                  type="button"
                  onClick={addInvestor}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-teal-800 bg-white border border-teal-300 rounded hover:bg-teal-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm cổ đông / nhà đầu tư
                </button>
              </div>
            )}
          </div>

          {/* 10 Capital Combos DROPDOWN */}
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              <label className="md:col-span-5 block">
                <span className="font-semibold text-slate-800">
                  Tổ hợp thứ tự huy động vốn (E / D / C)
                </span>
                <select
                  value={cap.comboId}
                  onChange={(e) => updateCap({ comboId: e.target.value as CapitalComboId })}
                  className="mt-1 w-full px-3 py-2 border border-teal-400 bg-teal-50/40 rounded-lg font-semibold text-slate-900"
                >
                  {(Object.keys(CAPITAL_COMBO_LABELS) as CapitalComboId[]).map((comboId) => (
                    <option key={comboId} value={comboId}>
                      {CAPITAL_COMBO_LABELS[comboId].name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="md:col-span-7 rounded-lg bg-slate-50 border border-slate-200 p-3 mt-1 md:mt-5">
                <div className="font-semibold text-slate-900">{CAPITAL_COMBO_LABELS[cap.comboId].name}</div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                  {CAPITAL_COMBO_LABELS[cap.comboId].desc}
                </p>
              </div>
            </div>

            {/* Editable per-period injection matrix when CUSTOM_MANUAL */}
            {cap.comboId === 'CUSTOM_MANUAL' && (
              <div className="border border-amber-300 bg-amber-50/40 rounded-lg p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-amber-950">
                      Ma trận tự bơm từng nguồn vốn vào từng kỳ (đơn vị: tỷ đ)
                    </div>
                    <div className="text-[11px] text-amber-800">
                      Nhập trực tiếp Vốn tự có (E), Vốn vay (D) và Tiền KH dùng (C) cho từng kỳ. Nếu bỏ trống ô nào thì tự hiểu = 0.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={fillCustomFromCurrent}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-amber-700 text-white rounded hover:bg-amber-800 whitespace-nowrap"
                    >
                      Chép từ số hiện tại
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCap({ customPeriodInjections: {} })}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-amber-300 text-amber-900 rounded hover:bg-amber-100 whitespace-nowrap"
                    >
                      Xóa hết về 0
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto fs-scroll border border-amber-200 rounded bg-white">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="bg-amber-100/70 text-amber-950 border-b border-amber-200">
                        <th className="sticky left-0 z-10 bg-amber-100/95 px-2.5 py-1.5 text-left min-w-[140px] border-r border-amber-200">
                          Nguồn vốn (tỷ đ)
                        </th>
                        {periods.map((p) => (
                          <th key={p.key} className="px-1.5 py-1.5 text-right font-mono min-w-[66px] border-r border-amber-100">
                            {p.shortLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr className="bg-rose-50/40 font-mono text-rose-900">
                        <td className="sticky left-0 z-10 bg-rose-50/90 px-2.5 py-1 font-sans font-semibold border-r border-amber-200">
                          Nhu cầu vốn kỳ
                        </td>
                        {periods.map((p) => (
                          <td key={p.key} className="px-1.5 py-1 text-right border-r border-amber-100">
                            {fmtBillion(p.totalCapexNoIdc, 1)}
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="sticky left-0 z-10 bg-white px-2.5 py-1 font-semibold text-slate-900 border-r border-amber-200">
                          Bơm Vốn tự có (E)
                        </td>
                        {periods.map((p) => (
                          <td key={p.key} className="p-0.5 border-r border-amber-100">
                            <input
                              type="number"
                              step={1}
                              value={customInj[p.key]?.equity ?? 0}
                              onChange={(e) => setCustomInjection(p.key, 'equity', Number(e.target.value) || 0)}
                              className="w-14 px-1 py-0.5 font-mono text-right border border-slate-200 rounded text-[11px]"
                            />
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="sticky left-0 z-10 bg-white px-2.5 py-1 font-semibold text-teal-800 border-r border-amber-200">
                          Rút Vốn vay (D)
                        </td>
                        {periods.map((p) => (
                          <td key={p.key} className="p-0.5 border-r border-amber-100">
                            <input
                              type="number"
                              step={1}
                              value={customInj[p.key]?.debt ?? 0}
                              onChange={(e) => setCustomInjection(p.key, 'debt', Number(e.target.value) || 0)}
                              className="w-14 px-1 py-0.5 font-mono text-right border border-slate-200 rounded text-[11px]"
                            />
                          </td>
                        ))}
                      </tr>
                      <tr>
                        <td className="sticky left-0 z-10 bg-white px-2.5 py-1 font-semibold text-amber-800 border-r border-amber-200">
                          Dùng tiền KH (C)
                        </td>
                        {periods.map((p) => (
                          <td key={p.key} className="p-0.5 border-r border-amber-100">
                            <input
                              type="number"
                              step={1}
                              value={customInj[p.key]?.custUsed ?? 0}
                              onChange={(e) => setCustomInjection(p.key, 'custUsed', Number(e.target.value) || 0)}
                              className="w-14 px-1 py-0.5 font-mono text-right border border-slate-200 rounded text-[11px]"
                            />
                          </td>
                        ))}
                      </tr>
                      <tr className="bg-slate-50 font-mono">
                        <td className="sticky left-0 z-10 bg-slate-50 px-2.5 py-1 font-sans text-slate-700 border-r border-amber-200">
                          Chênh lệch (Bơm − Cần)
                        </td>
                        {periods.map((p) => {
                          const inj = (customInj[p.key]?.equity ?? 0) + (customInj[p.key]?.debt ?? 0) + (customInj[p.key]?.custUsed ?? 0);
                          const diff = inj - p.totalCapexNoIdc;
                          return (
                            <td
                              key={p.key}
                              className={`px-1.5 py-1 text-right border-r border-amber-100 font-semibold ${
                                diff < -0.5 ? 'text-rose-700' : diff > 0.5 ? 'text-emerald-700' : 'text-slate-500'
                              }`}
                            >
                              {diff > 0 ? `+${fmtBillion(diff, 0)}` : fmtBillion(diff, 0)}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 6. BẢNG A (TIP), BẢNG B (EPV) & BẢNG C (CÂN ĐỐI QUỸ TIỀN MẶT ≥ 0) */}
      <CashflowTables result={result} products={model.products} />

      {/* 7. GỢI Ý TỐI ƯU TỰ ĐỘNG */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="text-base font-semibold text-slate-900 mb-3 flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-amber-600" />
          7. Khuyến nghị tối ưu hóa tài chính tự động
        </h2>
        <div className="space-y-2.5">
          {recommendations.map((rec, idx) => (
            <div
              key={idx}
              className={`rounded-lg px-4 py-3 border text-xs flex items-start gap-2.5 ${
                rec.tone === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              {rec.tone === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold">{rec.title}</div>
                <div className="mt-0.5 opacity-90">{rec.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 8. BẢNG TỔNG HỢP ĐẦY ĐỦ CHỈ TIÊU FS THEO 9 BƯỚC NHÂN QUẢ (TỪ ĐẦU → CUỐI DỰ ÁN) */}
      <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-slate-900 text-white px-4 py-2.5 text-sm font-semibold">
          8. Bảng tổng hợp đầy đủ chỉ tiêu hiệu quả tài chính dự án (9 bước nhân quả chuẩn FS)
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 text-xs">
          {[
            {
              title: '① Quy mô & Pháp lý / Đất đai',
              headerCls: 'bg-slate-100 text-slate-900 border-slate-200',
              rows: [
                ['Nhóm dự án (Luật ĐTC)', metrics.projectGroup],
                ['Tổng diện tích đất', `${fmtNumber(model.land.siteAreaM2)} m²`],
                ['Tổng sàn XD (GFA)', `${fmtNumber(metrics.totalGfaM2)} m²`],
                ['Tổng DT thương phẩm (NSA)', `${fmtNumber(metrics.totalSellableAreaM2)} m²`],
                ['Tổng số lượng sản phẩm', `${fmtNumber(metrics.totalUnits)} căn/SP`],
                ['Thời gian vòng đời dự án', `${metrics.totalDurationMonths} tháng`],
              ],
            },
            {
              title: '② Tổng mức đầu tư (TMĐT)',
              headerCls: 'bg-teal-50 text-teal-950 border-teal-200',
              rows: [
                ['Đất & GPMB (G_BT,TĐC)', `${fmtBillion(metrics.gLand, 1)} tỷ`],
                ['Xây dựng & Thiết bị (G_XD+G_TB)', `${fmtBillion(metrics.gConstruction + metrics.gEquipment, 1)} tỷ`],
                ['QLDA + Tư vấn + Khác', `${fmtBillion(metrics.gQlda + metrics.gConsulting + metrics.gOther, 1)} tỷ`],
                ['VAT đầu vào + DP1 + DP2', `${fmtBillion(metrics.subtotalVat + metrics.gDp1 + metrics.gDp2, 1)} tỷ`],
                ['Lãi vay trong TGXD (IDC)', `${fmtBillion(metrics.totalIdc, 1)} tỷ`],
                ['TMĐT đầy đủ (Suất ĐT/m² GFA)', `${fmtBillion(metrics.fullTmdt, 1)} tỷ (${fmtBillion(metrics.unitTmdtPerGfaMillion, 2)} tr)`],
              ],
            },
            {
              title: '③ Huy động vốn & Cơ cấu E/D/C',
              headerCls: 'bg-sky-50 text-sky-950 border-sky-200',
              rows: [
                ['Tổ hợp huy động áp dụng', cap.comboId],
                ['Vốn tự có (Equity)', `${fmtBillion(metrics.totalEquity, 1)} tỷ`],
                ['Tổng vốn vay (Debt)', `${fmtBillion(metrics.totalDebt, 1)} tỷ`],
                ['Tiền KH thu trước (dùng ĐT)', `${fmtBillion(metrics.totalCustomerFunding, 1)} (${fmtBillion(metrics.totalCustomerUsedForFunding, 1)}) tỷ`],
                ['Đỉnh dư nợ vay / Đỉnh nhu cầu', `${fmtBillion(metrics.peakDebt, 1)} / ${fmtBillion(metrics.peakCapitalNeed, 1)} tỷ`],
                ['Chi phí vốn bình quân WACC', fmtPct(metrics.waccPct, 2)],
              ],
            },
            {
              title: '④ Doanh thu, Giá hòa vốn & VAT',
              headerCls: 'bg-amber-50 text-amber-950 border-amber-200',
              rows: [
                ['Tổng doanh thu (chưa VAT)', `${fmtBillion(metrics.totalRevenue, 1)} tỷ`],
                ['Thuế GTGT đầu ra (VAT)', `${fmtBillion(totalVatOutput, 1)} tỷ`],
                ['Tổng doanh thu (có VAT)', `${fmtBillion(metrics.totalRevenue + totalVatOutput, 1)} tỷ`],
                ['Giá bán TB hiệu lực (chưa/có VAT)', `${fmtBillion(avgPriceNoVat, 2)} / ${fmtBillion(avgPriceWithVat, 2)} tr/m²`],
                ['Giá hòa vốn (chưa/có VAT)', `${fmtBillion(metrics.breakevenPriceNoVatMillion, 2)} / ${fmtBillion(metrics.breakevenPriceWithVatMillion, 2)} tr/m²`],
                ['Sản lượng hòa vốn', fmtPct(metrics.breakevenVolumePct, 1)],
              ],
            },
            {
              title: '⑤ Chi phí OPEX & Thuế TNDN',
              headerCls: 'bg-rose-50 text-rose-950 border-rose-200',
              rows: [
                ['BH & Tiếp thị (MKT + MG + CK)', `${fmtBillion(totalSalesMkt, 1)} tỷ`],
                ['Quản lý doanh nghiệp (G&A)', `${fmtBillion(totalGa, 1)} tỷ`],
                ['Hậu mãi & Bảo hành', `${fmtBillion(totalWarranty, 1)} tỷ`],
                ['Tổng chi phí OPEX', `${fmtBillion(metrics.totalOpex, 1)} tỷ`],
                ['Tổng chi phí lãi vay (gồm IDC)', `${fmtBillion(metrics.totalInterestAll, 1)} tỷ`],
                ['Thuế TNDN (CIT) phải nộp', `${fmtBillion(metrics.totalTax, 1)} tỷ`],
              ],
            },
            {
              title: '⑥ Lợi nhuận & Biên lợi nhuận',
              headerCls: 'bg-emerald-50 text-emerald-950 border-emerald-200',
              rows: [
                ['Lợi nhuận gộp', `${fmtBillion(metrics.grossProfit, 1)} tỷ`],
                ['Biên lợi nhuận gộp', fmtPct(metrics.grossMarginPct, 1)],
                ['EBITDA / Biên EBITDA', `${fmtBillion(metrics.ebitda, 1)} tỷ (${fmtPct(metrics.ebitdaMarginPct, 1)})`],
                ['EBIT', `${fmtBillion(metrics.ebit, 1)} tỷ`],
                ['Lợi nhuận trước thuế (LNTT)', `${fmtBillion(metrics.ebtTotal, 1)} tỷ`],
                ['Lợi nhuận sau thuế / Biên ròng', `${fmtBillion(metrics.netProfitAfterTax, 1)} tỷ (${fmtPct(metrics.netMarginPct, 1)})`],
              ],
            },
            {
              title: '⑦ Hiệu quả chiết khấu (TIP & EPV)',
              headerCls: 'bg-indigo-50 text-indigo-950 border-indigo-200',
              rows: [
                ['NPV Dự án (TIP)', `${fmtBillion(metrics.projectNpv, 1)} tỷ`],
                ['IRR / MIRR Dự án (TIP)', `${fmtPct(metrics.projectIrrPct, 1)} / ${fmtPct(metrics.projectMirrPct, 1)}`],
                ['NPV Chủ sở hữu (EPV)', `${fmtBillion(metrics.equityNpv, 1)} tỷ`],
                ['IRR Chủ sở hữu (EPV)', fmtPct(metrics.equityIrrPct, 1)],
                ['Chỉ số sinh lời PI / B/C', `${metrics.pi.toFixed(2)}x / ${metrics.bcRatio.toFixed(2)}x`],
                ['ROE / ROI / ROIC', `${fmtPct(metrics.roePct, 1)} / ${fmtPct(metrics.roiPct, 1)} / ${fmtPct(metrics.roicPct, 1)}`],
              ],
            },
            {
              title: '⑧ Hoàn vốn & An toàn nợ',
              headerCls: 'bg-cyan-50 text-cyan-950 border-cyan-200',
              rows: [
                ['DSCR tối thiểu / trung bình', `${metrics.minDscr !== null ? `${metrics.minDscr.toFixed(2)}x` : '—'} / ${metrics.avgDscr !== null ? `${metrics.avgDscr.toFixed(2)}x` : '—'}`],
                ['ICR (EBIT / Lãi vay)', metrics.icrRatio !== null ? `${metrics.icrRatio.toFixed(2)}x` : '—'],
                ['Tỷ lệ D/E & D/TMĐT', `${metrics.debtToEquityRatio.toFixed(2)}x / ${fmtPct(metrics.debtToTmdtPct, 1)}`],
                ['Hoàn vốn tĩnh', metrics.paybackYearsStatic !== null ? `${metrics.paybackYearsStatic.toFixed(1)} năm` : '—'],
                ['Hoàn vốn chiết khấu', metrics.paybackYearsDiscounted !== null ? `${metrics.paybackYearsDiscounted.toFixed(1)} năm` : '—'],
                ['Ke / Rd sau thuế', `${fmtPct(cap.costOfEquityPct, 1)} / ${fmtPct(metrics.afterTaxDebtCostPct, 2)}`],
              ],
            },
            {
              title: '⑨ Phân chia hoàn vốn & LN Nhà đầu tư',
              headerCls: 'bg-purple-50 text-purple-950 border-purple-200',
              rows: [
                ['Số lượng Nhà đầu tư', investorMode === 'multi' ? `${defaultInvestors.length} cổ đông` : '1 CĐT (100%)'],
                ['Tổng vốn tự có đã góp', `${fmtBillion(metrics.totalEquity, 1)} tỷ`],
                ['Tổng vốn tự có đã hoàn trả', `${fmtBillion(totalEquityReturned, 1)} tỷ`],
                ['Tổng lợi nhuận chia (Cổ tức)', `${fmtBillion(totalDividendPaid, 1)} tỷ`],
                ['Tổng dòng tiền thu về NĐT', `${fmtBillion(totalEquityReturned + totalDividendPaid, 1)} tỷ`],
                ['Quỹ tiền mặt tồn cuối dự án', `${fmtBillion(finalCashClosing, 1)} tỷ (≥ 0)`],
              ],
            },
          ].map((block) => (
            <div key={block.title} className={`rounded-lg border overflow-hidden ${block.headerCls.split(' ').find((c) => c.startsWith('border-')) ?? 'border-slate-200'}`}>
              <div className={`px-3 py-2 font-bold border-b ${block.headerCls}`}>{block.title}</div>
              <div className="p-3 space-y-1.5 bg-white">
                {block.rows.map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2">
                    <span className="text-slate-600">{k}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums text-right">{v}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
