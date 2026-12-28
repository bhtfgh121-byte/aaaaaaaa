import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  GitCompare,
  Layers,
  ListTree,
  Plus,
  RefreshCw,
  Scale,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  FS_COST_LABELS,
  INTERNAL_COST_LABELS,
  LEGAL_COST_LABELS,
  METHOD_ORIGIN_META,
} from '../data/regulationProfiles';
import { getDefaultPhasesAndBlocks } from '../data/vnLegalNorms';
import type {
  CostItemStatus,
  FsCostCategory,
  FsResult,
  InternalCostCategory,
  LegalCostCategory,
  ProjectModel,
  QtoBasisSource,
  QtoConfirmationStatus,
  QtoLineItem,
  QtoTargetType,
} from '../types/fs';
import {
  computeCostEstimationSummary,
  generateInitialQtoItems,
  generateInitialWbsNodes,
  reconcileTmdtLegacyVsQto,
  runCostEstimationFormulaTests,
} from '../utils/costEstimationEngine';
import { fmtBillion } from '../utils/format';
import { ensureBlockArchitecturalParams } from '../utils/planningSync';
import { LegalBenchmarkView } from './LegalBenchmarkView';
import { TmdtView } from './TmdtView';

interface CostEstimationViewProps {
  model: ProjectModel;
  legacyResult: FsResult;
  onChange: (next: ProjectModel, logDetail?: string) => void;
}

type SubTab = 'qto' | 'taxonomy' | 'wbs' | 'reconcile' | 'legacy_tmdt' | 'tests_legal';

const COST_STATUS_LABELS: Record<CostItemStatus, string> = {
  preliminary: 'Sơ bộ',
  estimate: 'Dự toán',
  approved: 'Phê duyệt',
  contract: 'Hợp đồng',
  actual: 'Thực tế',
};

const CONFIRM_LABELS: Record<QtoConfirmationStatus, { label: string; cls: string }> = {
  auto_derived: { label: 'KL tự động', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  pending_confirmation: { label: 'Chờ xác nhận ĐG', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  confirmed: { label: 'Đã xác nhận', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  manual_override: { label: 'Ghi đè tay', cls: 'bg-purple-50 text-purple-800 border-purple-200' },
};

export function CostEstimationView({ model, legacyResult, onChange }: CostEstimationViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('qto');
  const [filterTarget, setFilterTarget] = useState<string>('all');
  const [filterPendingOnly, setFilterPendingOnly] = useState(false);

  const activeBlocks = useMemo(() => {
    const { blocks } = getDefaultPhasesAndBlocks(model);
    return ensureBlockArchitecturalParams(blocks, model.land);
  }, [model]);

  const summary = useMemo(() => computeCostEstimationSummary(model, activeBlocks), [model, activeBlocks]);
  const reconcileRows = useMemo(() => reconcileTmdtLegacyVsQto(legacyResult, summary), [legacyResult, summary]);
  const formulaTests = useMemo(
    () => runCostEstimationFormulaTests(model, activeBlocks, legacyResult),
    [model, activeBlocks, legacyResult]
  );

  const qtoItems = model.qtoItems ?? [];
  const wbsNodes = model.wbsNodes ?? [];

  const updateQtoItem = (id: string, patch: Partial<QtoLineItem>, logDetail?: string) => {
    const nextQto = qtoItems.map((it) =>
      it.id === id ? { ...it, ...patch, updatedAt: new Date().toISOString().slice(0, 10) } : it
    );
    onChange({ ...model, qtoItems: nextQto }, logDetail ?? 'Cập nhật dòng QTO');
  };

  const confirmSuggestedPrice = (item: QtoLineItem) => {
    if (item.suggestedUnitPriceMillion === null || item.suggestedUnitPriceMillion === undefined) return;
    updateQtoItem(
      item.id,
      {
        unitPriceMillion: item.suggestedUnitPriceMillion,
        confirmationStatus: 'confirmed',
      },
      `Xác nhận đơn giá tham chiếu ${item.suggestedUnitPriceMillion} tr cho ${item.code}`
    );
  };

  const confirmAllSuggested = () => {
    const nextQto = qtoItems.map((it) =>
      it.unitPriceMillion === null && it.suggestedUnitPriceMillion !== null && it.suggestedUnitPriceMillion !== undefined
        ? {
            ...it,
            unitPriceMillion: it.suggestedUnitPriceMillion,
            confirmationStatus: 'confirmed' as QtoConfirmationStatus,
            updatedAt: new Date().toISOString().slice(0, 10),
          }
        : it
    );
    onChange({ ...model, qtoItems: nextQto }, 'Xác nhận hàng loạt đơn giá tham chiếu vào bảng QTO');
  };

  const handleRebuildFromBlocks = () => {
    const nextWbs = generateInitialWbsNodes(model, activeBlocks);
    const nextQto = generateInitialQtoItems(model, activeBlocks);
    onChange(
      { ...model, wbsNodes: nextWbs, qtoItems: nextQto },
      'Tái tạo WBS & dòng QTO từ danh sách Block hiện hữu (chờ xác nhận ĐG)'
    );
  };

  const handleAddManualQto = () => {
    const idx = qtoItems.length + 1;
    const newItem: QtoLineItem = {
      id: `qto-manual-${Date.now()}`,
      code: `QTO-M.${idx}`,
      wbsCode: '2.0',
      name: 'Hạng mục bóc tách mới (chờ nhập KL & ĐG)',
      targetType: 'project',
      targetId: 'project',
      targetLabel: 'Toàn dự án',
      basisSource: 'manual_input',
      confirmationStatus: 'pending_confirmation',
      formulaText: 'Khối lượng nhập trực tiếp theo bản vẽ / BOQ',
      qty: null,
      unit: 'm²',
      suggestedUnitPriceMillion: null,
      unitPriceMillion: null,
      vatRate: 8,
      legalCategory: 'G_XD',
      internalCategory: 'INT_CONSTRUCTION',
      fsCategory: 'FS_CAPEX_HARD',
      costStatus: 'preliminary',
      expectedTimingNote: 'Chưa xác định',
      evidenceNote: 'Cần bổ sung hồ sơ căn cứ',
      methodOrigin: 'internal_fs',
      includeInTmdt: true,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    onChange({ ...model, qtoItems: [...qtoItems, newItem] }, `Thêm dòng QTO mới ${newItem.code}`);
  };

  const handleDeleteQto = (id: string) => {
    onChange(
      { ...model, qtoItems: qtoItems.filter((it) => it.id !== id) },
      'Xóa dòng QTO thủ công'
    );
  };

  const filteredLines = summary.evaluatedLines.filter((ev) => {
    if (filterTarget !== 'all' && `${ev.item.targetType}:${ev.item.targetId}` !== filterTarget) return false;
    if (filterPendingOnly && ev.isPriceConfirmed && !ev.hasMissingDesignBasis) return false;
    return true;
  });

  const targetOptions = Array.from(
    new Map(
      summary.evaluatedLines.map((ev) => [`${ev.item.targetType}:${ev.item.targetId}`, ev.item.targetLabel])
    ).entries()
  );

  const passedTestCount = formulaTests.filter((t) => t.passed).length;

  return (
    <div className="space-y-4">
      {/* Header Summary Strip */}
      <div className="bg-[#0b1324] text-white rounded-xl p-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-teal-500/20 text-teal-300 border border-teal-400/30">
                03 · GIAI ĐOẠN 1
              </span>
              <h2 className="text-sm font-bold">
                Cost Estimation — WBS, QTO &amp; Ánh xạ 3 hệ thống phân loại chi phí
              </h2>
            </div>
            <p className="text-[11px] text-slate-300 mt-1">
              Truy vết <strong>Block → Tầng &amp; DT → Khối lượng QTO → Đơn giá xác nhận → Cost Item → TMĐT</strong>. Công thức TMĐT G8 cũ được giữ nguyên để đối chiếu song song.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleRebuildFromBlocks}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Cập nhật khung từ Block
            </button>
            <button
              type="button"
              onClick={confirmAllSuggested}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded-lg"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Xác nhận tất cả ĐG tham chiếu
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 mt-4">
          <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-2.5">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">QTO đã xác nhận (gồm VAT)</div>
            <div className="text-base font-bold font-mono text-teal-300 mt-0.5">{fmtBillion(summary.totalConfirmedWithVat, 1)} tỷ</div>
          </div>
          <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-2.5">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">Nếu áp ĐG tham chiếu</div>
            <div className="text-base font-bold font-mono text-sky-300 mt-0.5">{fmtBillion(summary.totalIfSuggestedAppliedWithVat, 1)} tỷ</div>
          </div>
          <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-2.5">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">TMĐT gốc (Legacy G8)</div>
            <div className="text-base font-bold font-mono text-white mt-0.5">{fmtBillion(legacyResult.metrics.fullTmdt, 1)} tỷ</div>
          </div>
          <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-2.5">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">Dòng chờ xác nhận ĐG</div>
            <div className={`text-base font-bold font-mono mt-0.5 ${summary.pendingCount > 0 ? 'text-amber-300' : 'text-emerald-300'}`}>
              {summary.pendingCount}/{summary.evaluatedLines.length} dòng
            </div>
          </div>
          <div className="bg-slate-900/70 border border-slate-700/80 rounded-lg p-2.5">
            <div className="text-[10px] text-slate-400 uppercase font-semibold">Cân bằng 3 hệ &amp; Kiểm thử</div>
            <div className={`text-base font-bold font-mono mt-0.5 ${summary.taxonomyBalanceCheck.isBalanced && passedTestCount === formulaTests.length ? 'text-emerald-300' : 'text-amber-300'}`}>
              {summary.taxonomyBalanceCheck.isBalanced ? 'Khớp 3 hệ' : 'Lệch'} · {passedTestCount}/{formulaTests.length}
            </div>
          </div>
        </div>
      </div>

      {/* Đợt A — QTO Review Banner when 3D edits changed quantities after price confirmation */}
      {qtoItems.some((q) => q.qtyChangedWarning) && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
          <div>
            <strong>⚠ Cảnh báo đồng bộ 3D → QTO:</strong> Có{' '}
            <strong className="font-mono">{qtoItems.filter((q) => q.qtyChangedWarning).length} dòng</strong>{' '}
            bị thay đổi khối lượng (m²) sau khi chỉnh hình học 3D. <strong>Đơn giá đã xác nhận được giữ nguyên</strong>, vui lòng rà soát lại trước khi chốt dự toán.
          </div>
          <button
            type="button"
            onClick={() =>
              onChange(
                {
                  ...model,
                  qtoItems: qtoItems.map((q) => ({ ...q, qtyChangedWarning: false, lastConfirmedQty: q.qty })),
                },
                'Đánh dấu đã rà soát lại khối lượng QTO sau khi chỉnh 3D'
              )
            }
            className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold"
          >
            Đã rà soát — Xác nhận KL mới
          </button>
        </div>
      )}

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-xl border border-slate-300 shadow-xs no-print">
        {[
          { id: 'qto', label: '1. QTO & Truy vết Block', icon: <Layers className="w-3.5 h-3.5" /> },
          { id: 'taxonomy', label: '2. Ánh xạ 3 hệ chi phí', icon: <Scale className="w-3.5 h-3.5" /> },
          { id: 'wbs', label: '3. Cây WBS & Theo Block', icon: <ListTree className="w-3.5 h-3.5" /> },
          { id: 'reconcile', label: '4. Đối chiếu TMĐT Trước/Sau', icon: <GitCompare className="w-3.5 h-3.5" /> },
          { id: 'legacy_tmdt', label: '5. TMĐT G8 (Công thức gốc)', icon: null },
          { id: 'tests_legal', label: `6. Kiểm thử (${passedTestCount}/${formulaTests.length}) & Bảng tra`, icon: <FlaskConical className="w-3.5 h-3.5" /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as SubTab)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
              subTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: QTO & TRACEABILITY */}
      {subTab === 'qto' && (
        <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-slate-800">Lọc đối tượng:</span>
              <select
                value={filterTarget}
                onChange={(e) => setFilterTarget(e.target.value)}
                className="h-7 px-2 rounded border border-slate-300 bg-white text-xs"
              >
                <option value="all">Tất cả ({summary.evaluatedLines.length} dòng)</option>
                {targetOptions.map(([val, lbl]) => (
                  <option key={val} value={val}>
                    {lbl}
                  </option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={filterPendingOnly}
                  onChange={(e) => setFilterPendingOnly(e.target.checked)}
                />
                Chỉ hiện dòng chờ xác nhận / thiếu căn cứ
              </label>
            </div>
            <button
              type="button"
              onClick={handleAddManualQto}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-teal-600 text-white rounded-md hover:bg-teal-700"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm dòng QTO
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Mã / WBS</th>
                  <th className="text-left px-3 py-2 font-semibold">Khoản mục &amp; Chuỗi truy vết thiết kế</th>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Căn cứ KL</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Khối lượng</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">ĐG xác nhận (tr)</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">VAT %</th>
                  <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Thành tiền (tỷ)</th>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">3 Hệ / TT</th>
                  <th className="px-2 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLines.map((ev) => {
                  const it = ev.item;
                  const cBadge = CONFIRM_LABELS[it.confirmationStatus];
                  const origin = METHOD_ORIGIN_META[it.methodOrigin];
                  return (
                    <tr key={it.id} className={`hover:bg-slate-50 align-top ${!ev.isPriceConfirmed ? 'bg-amber-50/30' : ''}`}>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{it.code}</div>
                        <input
                          value={it.wbsCode}
                          onChange={(e) => updateQtoItem(it.id, { wbsCode: e.target.value })}
                          className="mt-1 w-16 px-1.5 py-0.5 text-[10.5px] font-mono border border-slate-200 rounded bg-white"
                          title="Mã WBS"
                        />
                        <div className="mt-1">
                          <span className={`inline-block px-1.5 py-0.2 rounded border text-[9.5px] font-semibold ${origin.badgeClass}`}>
                            {origin.shortLabel}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[260px]">
                        <input
                          value={it.name}
                          onChange={(e) => updateQtoItem(it.id, { name: e.target.value })}
                          className="w-full font-semibold text-slate-900 bg-transparent border-b border-transparent hover:border-slate-300 focus:border-teal-500 focus:outline-none text-xs"
                        />
                        <div className="text-[10.5px] text-slate-600 mt-0.5 font-mono">{ev.traceChain}</div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${cBadge.cls}`}>
                            {cBadge.label}
                          </span>
                          <select
                            value={it.costStatus}
                            onChange={(e) => updateQtoItem(it.id, { costStatus: e.target.value as CostItemStatus })}
                            className="text-[10px] border border-slate-200 rounded px-1 py-0.5 bg-white"
                          >
                            {Object.entries(COST_STATUS_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v}
                              </option>
                            ))}
                          </select>
                          <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={it.includeInTmdt}
                              onChange={(e) => updateQtoItem(it.id, { includeInTmdt: e.target.checked })}
                            />
                            Tính vào TMĐT
                          </label>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <select
                          value={it.basisSource}
                          onChange={(e) => updateQtoItem(it.id, { basisSource: e.target.value as QtoBasisSource })}
                          className="text-[11px] border border-slate-300 rounded px-1.5 py-1 bg-white max-w-[140px]"
                        >
                          <option value="site_area">DT khu đất</option>
                          <option value="block_podium_gfa">GFA đế Block</option>
                          <option value="block_tower_gfa">GFA tháp Block</option>
                          <option value="block_total_gfa">Tổng GFA Block</option>
                          <option value="block_footprint">Footprint 1T Block</option>
                          <option value="basement_area">DT sàn hầm</option>
                          <option value="product_gfa">GFA sản phẩm</option>
                          <option value="product_nsa">DTSD sản phẩm</option>
                          <option value="manual_input">Nhập tay</option>
                        </select>
                        <div className="text-[10px] text-slate-500 mt-1">{ev.qtySourceNote}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        {it.basisSource === 'manual_input' || it.confirmationStatus === 'manual_override' ? (
                          <input
                            type="number"
                            value={it.qty ?? ''}
                            placeholder="Nhập KL"
                            onChange={(e) =>
                              updateQtoItem(it.id, {
                                qty: e.target.value === '' ? null : Number(e.target.value),
                              })
                            }
                            className="w-24 text-right font-mono text-xs border border-slate-300 rounded px-1.5 py-1 bg-white"
                          />
                        ) : (
                          <div className="font-mono font-bold text-slate-900">
                            {ev.effectiveQty !== null ? ev.effectiveQty.toLocaleString('vi-VN') : '—'}
                          </div>
                        )}
                        <div className="text-[10px] text-slate-500">{it.unit}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="0.1"
                          value={it.unitPriceMillion ?? ''}
                          placeholder="Chưa xác nhận"
                          onChange={(e) => {
                            const val = e.target.value === '' ? null : Number(e.target.value);
                            updateQtoItem(it.id, {
                              unitPriceMillion: val,
                              confirmationStatus: val === null ? 'pending_confirmation' : 'confirmed',
                            });
                          }}
                          className={`w-28 text-right font-mono text-xs border rounded px-1.5 py-1 bg-white ${
                            it.unitPriceMillion === null ? 'border-amber-400 bg-amber-50' : 'border-emerald-400'
                          }`}
                        />
                        {it.unitPriceMillion === null && it.suggestedUnitPriceMillion !== null && it.suggestedUnitPriceMillion !== undefined && (
                          <button
                            type="button"
                            onClick={() => confirmSuggestedPrice(it)}
                            className="mt-1 block ml-auto text-[10px] font-semibold text-teal-700 hover:text-teal-900 underline"
                          >
                            Dùng gợi ý: {it.suggestedUnitPriceMillion} tr
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <input
                          type="number"
                          step="1"
                          value={it.vatRate}
                          onChange={(e) => updateQtoItem(it.id, { vatRate: Number(e.target.value) || 0 })}
                          className="w-12 text-right font-mono text-xs border border-slate-300 rounded px-1 py-1 bg-white"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap font-mono">
                        <div className="font-bold text-slate-900">
                          {ev.isPriceConfirmed ? fmtBillion(ev.amountWithVatBillion, 2) : '—'}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {ev.isPriceConfirmed ? `Trước VAT: ${fmtBillion(ev.amountBeforeVatBillion, 2)}` : 'Chờ chốt ĐG'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-[10px] space-y-1 min-w-[155px]">
                        <select
                          value={it.legalCategory}
                          onChange={(e) => updateQtoItem(it.id, { legalCategory: e.target.value as LegalCostCategory })}
                          className="w-full border border-slate-200 rounded px-1 py-0.5 bg-white"
                          title="Phân loại Pháp luật"
                        >
                          {Object.entries(LEGAL_COST_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>PL: {v.code}</option>
                          ))}
                        </select>
                        <select
                          value={it.internalCategory}
                          onChange={(e) => updateQtoItem(it.id, { internalCategory: e.target.value as InternalCostCategory })}
                          className="w-full border border-slate-200 rounded px-1 py-0.5 bg-white"
                          title="Phân loại Nội bộ CĐT"
                        >
                          {Object.entries(INTERNAL_COST_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>NB: {v.name}</option>
                          ))}
                        </select>
                        <select
                          value={it.fsCategory}
                          onChange={(e) => updateQtoItem(it.id, { fsCategory: e.target.value as FsCostCategory })}
                          className="w-full border border-slate-200 rounded px-1 py-0.5 bg-white"
                          title="Phân loại FS"
                        >
                          {Object.entries(FS_COST_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>FS: {v.code}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteQto(it.id)}
                          title="Xóa dòng QTO"
                          className="p-1 text-slate-400 hover:text-rose-600 rounded"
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
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span>
              Nguyên tắc bắt buộc: Hệ thống <strong>không tự tạo đơn giá mới</strong>. Đơn giá gợi ý chỉ mang tính tham chiếu từ bảng cũ và chỉ cộng vào TMĐT QTO khi bạn bấm xác nhận hoặc nhập trực tiếp.
            </span>
          </div>
        </div>
      )}

      {/* SUBTAB 2: 3-SYSTEM TAXONOMY MAPPING */}
      {subTab === 'taxonomy' && (
        <div className="space-y-4">
          <div className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
            summary.taxonomyBalanceCheck.isBalanced
              ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
              : 'bg-rose-50 border-rose-300 text-rose-950'
          }`}>
            <div className="font-bold flex items-center gap-1.5">
              {summary.taxonomyBalanceCheck.isBalanced ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
              Đối chiếu cân bằng 3 hệ thống phân loại chi phí (không trùng lặp)
            </div>
            <div className="font-mono font-semibold">
              Pháp lý: {fmtBillion(summary.taxonomyBalanceCheck.legalInTmdt, 2)} tỷ · Nội bộ CĐT: {fmtBillion(summary.taxonomyBalanceCheck.internalInTmdt, 2)} tỷ · FS Capex: {fmtBillion(summary.taxonomyBalanceCheck.fsInTmdt, 2)} tỷ
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* System 1 */}
            <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
              <div className="bg-indigo-900 text-white px-4 py-2.5 text-xs font-bold">
                1. Theo quy định pháp luật QL chi phí ĐTXD
              </div>
              <div className="divide-y divide-slate-200 text-xs">
                {summary.byLegal.map((r) => (
                  <div key={r.key} className="px-4 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-indigo-900 mr-1.5">{r.code}</span>
                      <span className="text-slate-700">{r.name}</span>
                    </div>
                    <span className="font-mono font-bold text-slate-900 shrink-0">{fmtBillion(r.amountWithVat, 2)} tỷ</span>
                  </div>
                ))}
              </div>
            </div>

            {/* System 2 */}
            <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
              <div className="bg-teal-800 text-white px-4 py-2.5 text-xs font-bold">
                2. Theo quản trị nội bộ Chủ đầu tư
              </div>
              <div className="divide-y divide-slate-200 text-xs">
                {summary.byInternal.map((r) => (
                  <div key={r.key} className="px-4 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-mono text-[10.5px] font-bold text-teal-800 mr-1.5">{r.code}</span>
                      <span className="text-slate-700">{r.name}</span>
                    </div>
                    <span className={`font-mono font-bold shrink-0 ${r.inTmdtDefault ? 'text-slate-900' : 'text-slate-400'}`}>
                      {r.inTmdtDefault ? `${fmtBillion(r.amountWithVat, 2)} tỷ` : 'Ngoài TMĐT'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* System 3 */}
            <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
              <div className="bg-slate-800 text-white px-4 py-2.5 text-xs font-bold">
                3. Theo cấu trúc mô hình tài chính FS
              </div>
              <div className="divide-y divide-slate-200 text-xs">
                {summary.byFs.map((r) => (
                  <div key={r.key} className="px-4 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{r.name}</span>
                      <span className="font-mono font-bold text-slate-900 shrink-0">{fmtBillion(r.amountWithVat, 2)} tỷ</span>
                    </div>
                    <div className="text-[10.5px] text-slate-500 mt-0.5">{r.note}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: WBS & PER-BLOCK ROLLUP */}
      {subTab === 'wbs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-900 text-white px-4 py-2.5 text-xs font-bold">
              Cấu trúc WBS chuẩn hóa ({wbsNodes.length} nút)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="text-left px-3 py-2 font-semibold">Mã WBS</th>
                    <th className="text-left px-3 py-2 font-semibold">Tên hạng mục / Đối tượng</th>
                    <th className="text-right px-3 py-2 font-semibold">Số QTO</th>
                    <th className="text-right px-3 py-2 font-semibold">Giá trị đã XN (tỷ)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.byWbs.map((w) => (
                    <tr key={w.wbsCode} className={w.level === 1 ? 'bg-slate-50 font-bold' : ''}>
                      <td className="px-3 py-2 font-mono text-slate-800">{w.wbsCode}</td>
                      <td className={`px-3 py-2 text-slate-800 ${w.level === 2 ? 'pl-6' : w.level === 3 ? 'pl-10 text-slate-600' : ''}`}>
                        {w.wbsName}
                      </td>
                      <td className="px-3 py-2 text-right font-mono">{w.itemCount}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-teal-800">
                        {fmtBillion(w.amountWithVat, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-teal-800 text-white px-4 py-2.5 text-xs font-bold">
              Tổng hợp chi phí QTO theo Đối tượng thiết kế (Block / Hầm / Dự án)
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {summary.byTarget.map((t) => (
                <div key={`${t.targetType}:${t.targetId}`} className="px-4 py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{t.targetLabel}</div>
                    <div className="text-[10.5px] text-slate-500">
                      Loại: {t.targetType} · DT lớn nhất: {t.totalGfaOrQty.toLocaleString('vi-VN')} m²
                      {t.pendingItems > 0 && (
                        <span className="ml-2 text-amber-700 font-semibold">({t.pendingItems} dòng chờ XN ĐG)</span>
                      )}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-slate-900">{fmtBillion(t.amountWithVat, 2)} tỷ</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: RECONCILIATION BEFORE VS AFTER */}
      {subTab === 'reconcile' && (
        <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-slate-900 text-white px-4 py-2.5 text-xs font-bold">
            Bảng đối chiếu TMĐT: Trước nâng cấp (Legacy G8) vs Sau nâng cấp (WBS / QTO theo Block)
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Khoản mục</th>
                  <th className="text-right px-3 py-2 font-semibold">TMĐT Gốc (tỷ)</th>
                  <th className="text-right px-3 py-2 font-semibold">QTO / GĐ 1 (tỷ)</th>
                  <th className="text-right px-3 py-2 font-semibold">Chênh lệch (tỷ)</th>
                  <th className="text-left px-3 py-2 font-semibold">Trạng thái</th>
                  <th className="text-left px-3 py-2 font-semibold">Giải thích nguyên nhân</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reconcileRows.map((r) => (
                  <tr key={r.key} className={r.key === 'SUBTOTAL' || r.key === 'FULL_LEGACY' ? 'bg-slate-50 font-bold' : ''}>
                    <td className="px-3 py-2.5 text-slate-900">{r.label}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{fmtBillion(r.legacyBillion, 2)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-teal-800">{fmtBillion(r.qtoBillion, 2)}</td>
                    <td className={`px-3 py-2.5 text-right font-mono ${Math.abs(r.deltaBillion) < 0.5 ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {r.deltaBillion >= 0 ? `+${fmtBillion(r.deltaBillion, 2)}` : fmtBillion(r.deltaBillion, 2)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          r.status === 'match'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : r.status === 'pending'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-800 border-rose-200'
                        }`}
                      >
                        {r.status === 'match' ? 'Khớp' : r.status === 'pending' ? 'Chờ XN / Giữ gốc' : 'Chênh lệch'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{r.cause}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 5: LEGACY TMDT VIEW PRESERVED VERBATIM */}
      {subTab === 'legacy_tmdt' && (
        <div className="space-y-3">
          <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-xs text-sky-950">
            <strong>Chế độ bảo toàn công thức gốc:</strong> Toàn bộ màn hình TMĐT G8 cũ (6 phương pháp xác định, DP1, 4 phương pháp trượt giá DP2) được giữ nguyên 100% để đối chiếu.
          </div>
          <TmdtView model={model} result={legacyResult} onChange={(next) => onChange(next, 'Cập nhật TMĐT gốc')} />
        </div>
      )}

      {/* SUBTAB 6: AUTOMATED TESTS & LEGAL BENCHMARK */}
      {subTab === 'tests_legal' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-slate-900 text-white px-4 py-2.5 text-xs font-bold flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-teal-400" />
              Kết quả kiểm thử công thức &amp; Liên kết Block → QTO → Cost Item → TMĐT ({passedTestCount}/{formulaTests.length} ĐẠT)
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {formulaTests.map((t) => (
                <div key={t.id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      {t.passed ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
                      {t.name}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-0.5">{t.detail}</p>
                  </div>
                  <div className="text-right font-mono text-[11px]">
                    <div>Kỳ vọng: <strong>{t.expected}</strong></div>
                    <div className={t.passed ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>Thực tế: {t.actual}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <LegalBenchmarkView model={model} result={legacyResult} onChange={(updater) => onChange(updater(model), 'Cập nhật định mức bảng tra')} />
        </div>
      )}
    </div>
  );
}
