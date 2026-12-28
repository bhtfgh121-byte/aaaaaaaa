import { Plus, Trash2 } from 'lucide-react';
import {
  COST_METHOD_LABELS,
  G8_COST_GROUPS,
  G8_WORK_LISTS,
  TT12_NORMS,
} from '../data/vnLegalNorms';
import type {
  CostCalcMethod,
  CostGroupId,
  CostItem,
  EscalationMethod,
  FsResult,
  LandAssumptions,
  NormKey,
  ProjectModel,
} from '../types/fs';
import { fmtBillion, fmtNumber, fmtPct } from '../utils/format';

interface TmdtViewProps {
  model: ProjectModel;
  result: FsResult;
  onChange: (next: ProjectModel) => void;
}

const ESCALATION_METHOD_LABELS: Record<EscalationMethod, { name: string }> = {
  avg_index: { name: 'PP1: Chỉ số giá XD bình quân (TT 11/2021)' },
  yearly_index: { name: 'PP2: Nhập chỉ số giá từng năm' },
  compound_period: { name: 'PP3: Trượt giá kép theo kỳ giải ngân' },
  by_group: { name: 'PP4: Chỉ số giá riêng theo nhóm chi phí' },
};

const NORM_OPTIONS: Array<{ value: NormKey; label: string; legalBasis: string }> = [
  ...Object.entries(TT12_NORMS).map(([key, curve]) => ({
    value: key as NormKey,
    label: `${curve.code} — ${curve.label}`,
    legalBasis: curve.legalBasis,
  })),
  { value: 'design_product', label: 'Tự động từ Cơ cấu SP (XD + Hầm)', legalBasis: 'Hồ sơ thiết kế & đơn giá Bước 01' },
  { value: 'equip_product', label: 'Tự động từ Cơ cấu SP (Thiết bị)', legalBasis: 'Hồ sơ thiết kế & đơn giá Bước 01' },
  { value: 'land_total', label: 'Tự động từ Bảng tính Đất & GPMB (Mục I)', legalBasis: 'Điều 5 NĐ 10/2021 & Luật Đất đai 2024' },
];

export function TmdtView({ model, result, onChange }: TmdtViewProps) {
  const { metrics, costRows } = result;
  const land = model.land;

  const updateLand = (patch: Partial<LandAssumptions>) => {
    onChange({ ...model, land: { ...model.land, ...patch } });
  };

  const updateCostItem = (id: string, patch: Partial<CostItem>) => {
    onChange({
      ...model,
      costItems: model.costItems.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    });
  };

  const handleMethodChange = (item: CostItem, method: CostCalcMethod) => {
    let legalBasis = item.legalBasis;
    let dataSource = item.dataSource;
    let normKey = item.normKey;

    if (method === 'norm_tt12') {
      const targetKey =
        item.normKey && TT12_NORMS[item.normKey]
          ? item.normKey
          : item.group === 'qlda'
          ? 'qlda'
          : item.group === 'consulting'
          ? 'fs_report'
          : 'insurance_work';
      normKey = targetKey;
      legalBasis = TT12_NORMS[targetKey].legalBasis;
      dataSource = 'legal_norm';
    } else if (method === 'investment_rate') {
      legalBasis = 'Suất vốn đầu tư QĐ 816/QĐ-BXD';
      dataSource = 'legal_norm';
    } else if (method === 'design_qty') {
      legalBasis = 'Bóc tách khối lượng TKCS × Đơn giá';
      dataSource = 'design_calc';
    } else if (method === 'percent_base') {
      legalBasis = 'Tỷ lệ % theo quy định / định mức nội bộ';
      dataSource = 'legal_norm';
    } else if (method === 'similar_project') {
      legalBasis = 'Công trình tương tự × K quy mô × K khu vực';
      dataSource = 'market_quote';
    } else {
      dataSource = 'user_input';
    }

    updateCostItem(item.id, { calcMethod: method, normKey, legalBasis, dataSource });
  };

  const handleNormKeyChange = (item: CostItem, key: NormKey) => {
    const meta = NORM_OPTIONS.find((o) => o.value === key);
    updateCostItem(item.id, {
      normKey: key,
      legalBasis: meta?.legalBasis ?? item.legalBasis,
      dataSource: key === 'design_product' || key === 'equip_product' ? 'design_calc' : 'legal_norm',
    });
  };

  const addItemToGroup = (group: CostGroupId) => {
    const existingCount = model.costItems.filter((c) => c.group === group).length + 1;
    const romanMap: Record<CostGroupId, string> = {
      land: 'I',
      construction: 'II',
      equipment: 'III',
      qlda: 'IV',
      consulting: 'V',
      other: 'VI',
    };
    const newItem: CostItem = {
      id: `cost-${Date.now()}`,
      code: `${romanMap[group]}.${existingCount}`,
      group,
      name: 'Khoản mục chi phí mới',
      subScope: 'Mô tả các công tác, hạng mục công việc thuộc khoản mục này',
      legalBasis:
        group === 'consulting'
          ? 'Thông tư 12/2021/TT-BXD'
          : group === 'other'
          ? 'Nghị định 10/2021/NĐ-CP'
          : 'Nhập báo giá / tạm tính',
      dataSource: 'user_input',
      vatRate: group === 'land' ? 0 : 10,
      calcMethod: 'lump_sum',
      manualBaseValue: 0,
      schedule: {
        phaseId: group === 'land' || group === 'consulting' ? 'prep' : 'exec',
        startMonth: group === 'land' || group === 'consulting' ? 0 : 6,
        durationMonths: group === 'land' ? 6 : 12,
        linkType: 'FS',
        lagMonths: 0,
        curve: 'even',
        randomSeed: 7,
      },
      phaseWeights:
        group === 'land' || group === 'consulting'
          ? { prep: 100, exec: 0, handover: 0, ops: 0 }
          : { prep: 0, exec: 100, handover: 0, ops: 0 },
    };
    onChange({ ...model, costItems: [...model.costItems, newItem] });
  };

  const removeCostItem = (id: string) => {
    onChange({ ...model, costItems: model.costItems.filter((c) => c.id !== id) });
  };

  const groupTotals: Record<CostGroupId, number> = {
    land: metrics.gLand,
    construction: metrics.gConstruction,
    equipment: metrics.gEquipment,
    qlda: metrics.gQlda,
    consulting: metrics.gConsulting,
    other: metrics.gOther,
  };

  const landCalcAreaTotal =
    ((land.landUseFeePerM2 + land.compensationPerM2 + land.resettlementPerM2) * land.siteAreaM2) / 1000 +
    (land.otherLandCostBillion || 0);

  return (
    <div className="space-y-6">
      {/* Top Executive Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-slate-900 text-white rounded-xl p-4">
          <div className="text-[11px] text-slate-300">TMĐT đầy đủ (gồm DP + VAT + IDC)</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums">
            {fmtBillion(metrics.fullTmdt, 1)}
          </div>
          <div className="text-[11px] text-slate-300">tỷ đồng · {fmtBillion(metrics.unitTmdtPerGfaMillion, 2)} tr/m² GFA</div>
        </div>
        <div className="bg-teal-800 text-white rounded-xl p-4">
          <div className="text-[11px] text-teal-100">Trước dự phòng (chưa VAT)</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums">
            {fmtBillion(metrics.subtotalBeforeContingency, 1)}
          </div>
          <div className="text-[11px] text-teal-100">VAT: {fmtBillion(metrics.subtotalVat, 1)} tỷ</div>
        </div>
        <div className="bg-amber-800 text-white rounded-xl p-4">
          <div className="text-[11px] text-amber-100">Dự phòng KL phát sinh (G_DP1)</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums">
            {fmtBillion(metrics.gDp1, 1)}
          </div>
          <div className="text-[11px] text-amber-100">Tỷ lệ: {fmtPct(model.escalation.contingencyQtyPct, 1)}</div>
        </div>
        <div className="bg-orange-800 text-white rounded-xl p-4">
          <div className="text-[11px] text-orange-100">Dự phòng trượt giá (G_DP2)</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums">
            {fmtBillion(metrics.gDp2, 1)}
          </div>
          <div className="text-[11px] text-orange-100">{ESCALATION_METHOD_LABELS[model.escalation.method].name.split(':')[0]}</div>
        </div>
        <div className="bg-indigo-900 text-white rounded-xl p-4">
          <div className="text-[11px] text-indigo-100">Lãi vay trong TGXD (IDC)</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums">
            {fmtBillion(metrics.totalIdc, 1)}
          </div>
          <div className="text-[11px] text-indigo-100">Tự động từ Bước 04</div>
        </div>
      </div>

      {/* Legend: Auto-calculated vs Manual input */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-600">
        <div>
          Cấu trúc bảng phân vùng màu chuẩn <strong className="text-slate-900">Dự toán G8 / NĐ 10/2021</strong>. Chọn phương pháp tra luật để tự động lấy định mức % và căn cứ pháp lý.
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-sky-100 border border-sky-300" /> Tự động tra luật / TK
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-white border border-slate-300" /> Cho phép nhập tay
          </span>
        </div>
      </div>

      {/* G8 COLOR-CODED GROUPS (I -> VI) */}
      <div className="space-y-4">
        {G8_COST_GROUPS.map((grp) => {
          const rows = costRows.filter((r) => r.item.group === grp.id);
          const groupVat = rows.reduce((s, r) => s + r.vatAmount, 0);
          return (
            <section
              key={grp.id}
              className="rounded-xl overflow-hidden border border-slate-200 shadow-xs bg-white"
            >
              {/* Colored G8 Group Header */}
              <div className={`${grp.headerBg} ${grp.headerText} px-4 py-3 flex flex-wrap items-center justify-between gap-3`}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <span className="font-mono bg-white/15 px-2 py-0.5 rounded">{grp.roman}</span>
                    <span>{grp.label} ({grp.symbol})</span>
                  </div>
                  <div className="text-[11px] text-white/85 mt-1">{grp.workScope}</div>
                  <div className="text-[11px] text-white/70 mt-0.5">Căn cứ: {grp.legalBasis}</div>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-white/75">Tổng trước VAT</div>
                    <div className="font-mono text-lg font-bold tabular-nums">
                      {fmtBillion(groupTotals[grp.id], 2)} tỷ
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addItemToGroup(grp.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm dòng
                  </button>
                </div>
              </div>

              {/* Structured G8 Work Task Checklist */}
              <div className="bg-slate-50/80 border-b border-slate-200 px-4 py-2.5 text-[11px] text-slate-700">
                <div className="font-semibold text-slate-800 mb-1">
                  Danh mục các đầu việc chuẩn thuộc nhóm {grp.roman} ({grp.symbol}):
                </div>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-0.5 list-disc list-inside text-slate-600">
                  {(G8_WORK_LISTS[grp.id] ?? []).map((task, idx) => (
                    <li key={idx}>{task}</li>
                  ))}
                </ul>
              </div>

              {/* Group I hosted Land Cost Calculator */}
              {grp.id === 'land' && (
                <div className="bg-indigo-50/70 border-b border-indigo-200 px-4 py-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <div className="font-semibold text-indigo-950">
                      Bảng tính Chi phí Đất, Bồi thường & GPMB (đồng bộ tự động xuống dòng I.1)
                    </div>
                    <div className="flex items-center gap-1 bg-white p-0.5 rounded-lg border border-indigo-200">
                      <button
                        type="button"
                        onClick={() => updateLand({ landCostMode: 'unit_area' })}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                          land.landCostMode === 'unit_area' ? 'bg-indigo-900 text-white' : 'text-indigo-900'
                        }`}
                      >
                        Đơn giá × DT đất ({fmtNumber(land.siteAreaM2)} m²)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLand({ landCostMode: 'lump_sum' })}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium ${
                          land.landCostMode === 'lump_sum' ? 'bg-indigo-900 text-white' : 'text-indigo-900'
                        }`}
                      >
                        Nhập trọn gói (tỷ đồng)
                      </button>
                    </div>
                  </div>

                  {land.landCostMode === 'unit_area' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      <label className="block">
                        <span className="text-[11px] text-indigo-900">Tiền SD đất (triệu đ/m²)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={land.landUseFeePerM2}
                          onChange={(e) => updateLand({ landUseFeePerM2: Number(e.target.value) || 0 })}
                          className="mt-1 w-full px-2.5 py-1.5 font-mono bg-white border border-indigo-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-indigo-900">Bồi thường GPMB (triệu đ/m²)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={land.compensationPerM2}
                          onChange={(e) => updateLand({ compensationPerM2: Number(e.target.value) || 0 })}
                          className="mt-1 w-full px-2.5 py-1.5 font-mono bg-white border border-indigo-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-indigo-900">Hỗ trợ TĐC (triệu đ/m²)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={land.resettlementPerM2}
                          onChange={(e) => updateLand({ resettlementPerM2: Number(e.target.value) || 0 })}
                          className="mt-1 w-full px-2.5 py-1.5 font-mono bg-white border border-indigo-200 rounded"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-indigo-900">Chi phí đất khác (tỷ đ)</span>
                        <input
                          type="number"
                          step={0.5}
                          value={land.otherLandCostBillion}
                          onChange={(e) => updateLand({ otherLandCostBillion: Number(e.target.value) || 0 })}
                          className="mt-1 w-full px-2.5 py-1.5 font-mono bg-white border border-indigo-200 rounded"
                        />
                      </label>
                      <div className="bg-white border border-indigo-200 rounded p-2">
                        <div className="text-[10px] text-indigo-700">Tổng G_BT,TĐC tính ra</div>
                        <div className="font-mono text-sm font-bold text-indigo-950 tabular-nums">
                          {fmtBillion(landCalcAreaTotal, 2)} tỷ đ
                        </div>
                        <div className="text-[10px] text-indigo-600 font-mono">
                          = ({fmtNumber(land.siteAreaM2)}×{(land.landUseFeePerM2 + land.compensationPerM2 + land.resettlementPerM2).toFixed(1)})÷1000+{land.otherLandCostBillion}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="block w-64">
                        <span className="text-[11px] text-indigo-900">Giá trị đất & GPMB trọn gói (tỷ đồng)</span>
                        <input
                          type="number"
                          step={1}
                          value={land.lumpSumLandBillion}
                          onChange={(e) => updateLand({ lumpSumLandBillion: Number(e.target.value) || 0 })}
                          className="mt-1 w-full px-3 py-1.5 font-mono bg-white border border-indigo-200 rounded"
                        />
                      </label>
                      <div className="text-[11px] text-indigo-800 pt-4">
                        Tương đương{' '}
                        <strong className="font-mono">
                          {fmtBillion(
                            land.siteAreaM2 > 0
                              ? (land.lumpSumLandBillion * 1000) / land.siteAreaM2
                              : 0,
                            2
                          )}{' '}
                          triệu đ/m²
                        </strong>{' '}
                        đất toàn khu.
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* G8 Line Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 font-semibold w-14">Mã</th>
                      <th className="px-3 py-2 font-semibold min-w-[230px]">Nội dung & Phạm vi công tác</th>
                      <th className="px-3 py-2 font-semibold w-48">Phương pháp tính (NĐ 10)</th>
                      <th className="px-3 py-2 font-semibold min-w-[220px]">Tham số / Tra cứu định mức</th>
                      <th className="px-3 py-2 font-semibold text-right w-24">Trước VAT</th>
                      <th className="px-3 py-2 font-semibold text-right w-16">VAT %</th>
                      <th className="px-3 py-2 font-semibold text-right w-24">Sau VAT</th>
                      <th className="px-2 py-2 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => {
                      const it = row.item;
                      const isAuto = it.calcMethod === 'norm_tt12';
                      return (
                        <tr key={it.id} className={`${grp.tintBg} hover:bg-white transition-colors align-top`}>
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-800">{it.code}</td>
                          <td className="px-3 py-2.5 space-y-1">
                            <input
                              type="text"
                              value={it.name}
                              onChange={(e) => updateCostItem(it.id, { name: e.target.value })}
                              className="w-full font-semibold text-slate-900 bg-transparent border border-transparent hover:border-slate-300 focus:border-teal-600 focus:bg-white rounded px-1 py-0.5"
                            />
                            <input
                              type="text"
                              placeholder="Mô tả công việc thuộc khoản mục..."
                              value={it.subScope ?? ''}
                              onChange={(e) => updateCostItem(it.id, { subScope: e.target.value })}
                              className="w-full text-[11px] text-slate-600 bg-transparent border border-transparent hover:border-slate-200 focus:border-teal-600 focus:bg-white rounded px-1 py-0.5"
                            />
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span
                                className={`px-1.5 py-0.5 rounded font-medium ${
                                  isAuto
                                    ? 'bg-sky-100 text-sky-800 border border-sky-200'
                                    : 'bg-slate-200/70 text-slate-700'
                                }`}
                              >
                                {isAuto ? 'Tự động theo luật' : it.calcMethod === 'lump_sum' ? 'Nhập tay / Báo giá' : 'Tính toán'}
                              </span>
                              <span className="text-slate-500 truncate">{it.legalBasis}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              value={it.calcMethod}
                              onChange={(e) => handleMethodChange(it, e.target.value as CostCalcMethod)}
                              className="w-full px-2 py-1.5 text-[11px] font-medium border border-slate-300 rounded bg-white"
                            >
                              {Object.entries(COST_METHOD_LABELS).map(([k, v]) => (
                                <option key={k} value={k}>
                                  {v.short} — {v.label}
                                </option>
                              ))}
                            </select>
                            {row.normPercent !== undefined && (
                              <div className="mt-1 text-[10px] font-mono text-sky-800 font-semibold">
                                Hệ số nội suy: {row.normPercent.toFixed(3)}%
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {it.calcMethod === 'norm_tt12' && (
                              <div className="space-y-1">
                                <select
                                  value={it.normKey ?? 'qlda'}
                                  onChange={(e) => handleNormKeyChange(it, e.target.value as NormKey)}
                                  className="w-full px-2 py-1 text-[11px] bg-sky-50 border border-sky-300 rounded font-medium text-sky-950"
                                >
                                  {NORM_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                                <div className="text-[10px] text-slate-600">{row.formulaText}</div>
                              </div>
                            )}

                            {it.calcMethod === 'lump_sum' && (
                              <label className="block">
                                <span className="text-[10px] text-slate-500">Giá trị tạm tính (tỷ đồng)</span>
                                <input
                                  type="number"
                                  step={0.5}
                                  value={it.manualBaseValue}
                                  onChange={(e) => updateCostItem(it.id, { manualBaseValue: Number(e.target.value) || 0 })}
                                  className="mt-0.5 w-full px-2 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                />
                              </label>
                            )}

                            {it.calcMethod === 'percent_base' && (
                              <div className="grid grid-cols-2 gap-1.5">
                                <select
                                  value={it.percentBaseTarget ?? 'G_XD'}
                                  onChange={(e) =>
                                    updateCostItem(it.id, {
                                      percentBaseTarget: e.target.value as CostItem['percentBaseTarget'],
                                    })
                                  }
                                  className="px-1.5 py-1 text-[11px] bg-white border border-slate-300 rounded"
                                >
                                  <option value="G_XD">× G_XD</option>
                                  <option value="G_TB">× G_TB</option>
                                  <option value="G_XD_TB">× (XD+TB)</option>
                                  <option value="G_LAND">× G_Đất</option>
                                  <option value="SUBTOTAL">× Tổng phụ</option>
                                </select>
                                <input
                                  type="number"
                                  step={0.05}
                                  value={it.percentRate ?? 0}
                                  onChange={(e) => updateCostItem(it.id, { percentRate: Number(e.target.value) || 0 })}
                                  className="px-2 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  placeholder="%"
                                />
                              </div>
                            )}

                            {it.calcMethod === 'design_qty' && (
                              <div className="grid grid-cols-2 gap-1.5">
                                <input
                                  type="number"
                                  value={it.qty ?? 0}
                                  onChange={(e) => updateCostItem(it.id, { qty: Number(e.target.value) || 0 })}
                                  className="px-2 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  placeholder="KL"
                                />
                                <input
                                  type="number"
                                  step={0.1}
                                  value={it.unitPriceMillion ?? 0}
                                  onChange={(e) => updateCostItem(it.id, { unitPriceMillion: Number(e.target.value) || 0 })}
                                  className="px-2 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  placeholder="ĐG (tr)"
                                />
                              </div>
                            )}

                            {it.calcMethod === 'investment_rate' && (
                              <div className="grid grid-cols-3 gap-1">
                                <input
                                  type="number"
                                  value={it.qty ?? 0}
                                  onChange={(e) => updateCostItem(it.id, { qty: Number(e.target.value) || 0 })}
                                  className="px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  title="Quy mô (m2)"
                                />
                                <input
                                  type="number"
                                  step={0.5}
                                  value={it.investmentRateMillion ?? 0}
                                  onChange={(e) =>
                                    updateCostItem(it.id, { investmentRateMillion: Number(e.target.value) || 0 })
                                  }
                                  className="px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  title="Suất vốn (tr/m2)"
                                />
                                <input
                                  type="number"
                                  step={0.02}
                                  value={it.regionFactor ?? 1}
                                  onChange={(e) => updateCostItem(it.id, { regionFactor: Number(e.target.value) || 1 })}
                                  className="px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  title="Hệ số vùng K_kv"
                                />
                              </div>
                            )}

                            {it.calcMethod === 'similar_project' && (
                              <div className="grid grid-cols-3 gap-1">
                                <input
                                  type="number"
                                  value={it.similarCostBillion ?? 0}
                                  onChange={(e) =>
                                    updateCostItem(it.id, { similarCostBillion: Number(e.target.value) || 0 })
                                  }
                                  className="px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  title="Giá gốc tương tự (tỷ)"
                                />
                                <input
                                  type="number"
                                  step={0.05}
                                  value={it.scaleFactor ?? 1}
                                  onChange={(e) => updateCostItem(it.id, { scaleFactor: Number(e.target.value) || 1 })}
                                  className="px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  title="Hệ số quy mô"
                                />
                                <input
                                  type="number"
                                  step={0.02}
                                  value={it.priceIndexFactor ?? 1}
                                  onChange={(e) => updateCostItem(it.id, { priceIndexFactor: Number(e.target.value) || 1 })}
                                  className="px-1.5 py-1 font-mono text-right bg-white border border-slate-300 rounded"
                                  title="Chỉ số giá"
                                />
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-right font-semibold text-slate-900 tabular-nums">
                            {fmtBillion(row.baseBeforeVat, 2)}
                          </td>
                          <td className="px-3 py-2.5">
                            <input
                              type="number"
                              value={it.vatRate}
                              onChange={(e) => updateCostItem(it.id, { vatRate: Number(e.target.value) || 0 })}
                              className="w-full px-1.5 py-1 font-mono text-right bg-white border border-slate-200 rounded"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-mono text-right font-bold text-slate-900 tabular-nums">
                            {fmtBillion(row.baseWithVat, 2)}
                          </td>
                          <td className="px-2 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => removeCostItem(it.id)}
                              className="text-slate-400 hover:text-rose-600"
                              title="Xóa khoản mục"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50 border-t border-slate-200 text-[11px] font-semibold text-slate-700">
                    <tr>
                      <td colSpan={4} className="px-3 py-2">
                        Cộng nhóm {grp.roman} ({grp.symbol})
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums">
                        {fmtBillion(groupTotals[grp.id], 2)}
                      </td>
                      <td className="px-3 py-2 font-mono text-right text-slate-500 tabular-nums">
                        {fmtBillion(groupVat, 2)}
                      </td>
                      <td className="px-3 py-2 font-mono text-right text-slate-900 tabular-nums">
                        {fmtBillion(groupTotals[grp.id] + groupVat, 2)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* VII. DỰ PHÒNG KHỐI LƯỢNG (G_DP1) & DỰ PHÒNG TRƯỢT GIÁ (G_DP2 - 4 PHƯƠNG PHÁP) */}
      <section className="rounded-xl overflow-hidden border border-orange-300 bg-white shadow-xs">
        <div className="bg-orange-800 text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold">
              <span className="font-mono bg-white/15 px-2 py-0.5 rounded">VII</span>
              <span>Chi phí Dự phòng (G_DP = G_DP1 + G_DP2 — 4 phương pháp trượt giá)</span>
            </div>
            <div className="text-[11px] text-white/80 mt-0.5">
              Thông tư 11/2021/TT-BXD (Điều 12–13) · Nhập chỉ số giá xây dựng theo năm hoặc theo nhóm chi phí
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase text-white/75">Tổng dự phòng</div>
            <div className="font-mono text-lg font-bold tabular-nums">
              {fmtBillion(metrics.gDp1 + metrics.gDp2, 2)} tỷ
            </div>
          </div>
        </div>

        <div className="p-4 space-y-4 bg-orange-50/40 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block bg-white border border-orange-200 rounded-lg p-3">
              <span className="font-semibold text-slate-800">Dự phòng KL phát sinh G_DP1 (%)</span>
              <input
                type="number"
                step={0.5}
                value={model.escalation.contingencyQtyPct}
                onChange={(e) =>
                  onChange({
                    ...model,
                    escalation: { ...model.escalation, contingencyQtyPct: Number(e.target.value) || 0 },
                  })
                }
                className="mt-1.5 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
              />
              <div className="mt-1 text-[11px] text-slate-500">
                Giá trị: <strong className="font-mono text-slate-900">{fmtBillion(metrics.gDp1, 2)} tỷ đ</strong>
              </div>
            </label>

            <label className="md:col-span-2 block bg-white border border-orange-200 rounded-lg p-3">
              <span className="font-semibold text-slate-800">Phương pháp xác định trượt giá G_DP2</span>
              <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(Object.keys(ESCALATION_METHOD_LABELS) as EscalationMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() =>
                      onChange({ ...model, escalation: { ...model.escalation, method: m } })
                    }
                    className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                      model.escalation.method === m
                        ? 'bg-orange-800 text-white border-orange-800'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
                    }`}
                  >
                    <div className="font-semibold text-[11px]">{ESCALATION_METHOD_LABELS[m].name}</div>
                  </button>
                ))}
              </div>
            </label>
          </div>

          {/* Method specific inputs */}
          {model.escalation.method === 'yearly_index' && (
            <div className="bg-white border border-orange-200 rounded-lg p-3">
              <div className="font-semibold text-slate-800 mb-2">Chỉ số giá XD từng năm (%)</div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {model.escalation.yearlyIndicesPct.map((rate, i) => (
                  <label key={i} className="block">
                    <span className="text-[11px] text-slate-500">Năm {model.startYear + i}</span>
                    <input
                      type="number"
                      step={0.2}
                      value={rate}
                      onChange={(e) => {
                        const next = [...model.escalation.yearlyIndicesPct];
                        next[i] = Number(e.target.value) || 0;
                        onChange({ ...model, escalation: { ...model.escalation, yearlyIndicesPct: next } });
                      }}
                      className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {model.escalation.method === 'by_group' && (
            <div className="bg-white border border-orange-200 rounded-lg p-3 grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {(
                [
                  ['construction', 'Xây dựng (G_XD)'],
                  ['equipment', 'Thiết bị (G_TB)'],
                  ['qlda', 'QLDA'],
                  ['consulting', 'Tư vấn'],
                  ['other', 'Chi phí khác'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="block">
                  <span className="text-[11px] text-slate-500">{label} (%/năm)</span>
                  <input
                    type="number"
                    step={0.2}
                    value={model.escalation.groupIndicesPct[k]}
                    onChange={(e) =>
                      onChange({
                        ...model,
                        escalation: {
                          ...model.escalation,
                          groupIndicesPct: {
                            ...model.escalation.groupIndicesPct,
                            [k]: Number(e.target.value) || 0,
                          },
                        },
                      })
                    }
                    className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded"
                  />
                </label>
              ))}
            </div>
          )}

          {(model.escalation.method === 'avg_index' || model.escalation.method === 'compound_period') && (
            <div className="bg-white border border-orange-200 rounded-lg p-3 flex flex-wrap items-center gap-6">
              <label className="block w-48">
                <span className="text-[11px] text-slate-600">Chỉ số giá XD bình quân (%/năm)</span>
                <input
                  type="number"
                  step={0.2}
                  value={model.escalation.avgAnnualIndexPct}
                  onChange={(e) =>
                    onChange({
                      ...model,
                      escalation: { ...model.escalation, avgAnnualIndexPct: Number(e.target.value) || 0 },
                    })
                  }
                  className="mt-0.5 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
                />
              </label>
              <label className="block w-48">
                <span className="text-[11px] text-slate-600">Mức biến động ΔI (%/năm)</span>
                <input
                  type="number"
                  step={0.1}
                  value={model.escalation.indexDeltaPct}
                  onChange={(e) =>
                    onChange({
                      ...model,
                      escalation: { ...model.escalation, indexDeltaPct: Number(e.target.value) || 0 },
                    })
                  }
                  className="mt-0.5 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded"
                />
              </label>
              <label className="inline-flex items-center gap-2 pt-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={model.escalation.applyToLand}
                  onChange={(e) =>
                    onChange({
                      ...model,
                      escalation: { ...model.escalation, applyToLand: e.target.checked },
                    })
                  }
                  className="accent-orange-700"
                />
                <span>Áp trượt giá cho đất (G_BT,TĐC)</span>
              </label>
              <div className="ml-auto text-right">
                <div className="text-[11px] text-slate-500">Tổng dự phòng trượt giá G_DP2</div>
                <div className="font-mono text-base font-bold text-orange-800 tabular-nums">
                  {fmtBillion(metrics.gDp2, 2)} tỷ đ
                </div>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
