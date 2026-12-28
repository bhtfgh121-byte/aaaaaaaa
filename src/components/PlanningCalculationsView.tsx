import { AlertTriangle, CheckCircle2, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { calcMaxDensityQcvn01, getDefaultPhasesAndBlocks } from '../data/vnLegalNorms';
import type { BuildingBlockDef, FsResult, LandAssumptions, ProjectModel } from '../types/fs';
import { makeBlockEntityId, runPlanningCrossChecks } from '../utils/dependencyGraph';
import { fmtNumber } from '../utils/format';
import {
  computeProjectPlanningSummary,
  ensureBlockArchitecturalParams,
  scaleBlocksToTargetDensity,
} from '../utils/planningSync';

interface PlanningCalculationsViewProps {
  model: ProjectModel;
  result: FsResult;
  selectedEntityId: string | null;
  onSelectEntity: (id: string | null) => void;
  onUpdateLand: (patch: Partial<LandAssumptions>) => void;
  onUpdateBlock: (id: string, patch: Partial<BuildingBlockDef>) => void;
  onAddBlock: () => void;
  onRemoveBlock: (id: string) => void;
  onReplaceBlocks: (blocks: BuildingBlockDef[]) => void;
}

export function PlanningCalculationsView({
  model,
  result,
  selectedEntityId,
  onSelectEntity,
  onUpdateLand,
  onUpdateBlock,
  onAddBlock,
  onRemoveBlock,
  onReplaceBlocks,
}: PlanningCalculationsViewProps) {
  const land = model.land;
  const { blocks: rawBlocks } = useMemo(() => getDefaultPhasesAndBlocks(model), [model]);
  const activeBlocks = useMemo(
    () => ensureBlockArchitecturalParams(rawBlocks, land),
    [rawBlocks, land]
  );
  const summary = useMemo(
    () => computeProjectPlanningSummary(activeBlocks, land),
    [activeBlocks, land]
  );
  const crossChecks = useMemo(
    () => runPlanningCrossChecks(model, activeBlocks, result),
    [model, activeBlocks, result]
  );

  const errorCount = crossChecks.filter((c) => c.status === 'error').length;
  const warnCount = crossChecks.filter((c) => c.status === 'warn').length;
  const maxAllowedDensity = calcMaxDensityQcvn01(land.siteAreaM2, summary.maxHeightM);
  const maxGfaByFar = Math.round(land.siteAreaM2 * land.far);
  const totalLandSum =
    (land.commercialLandAreaM2 || 0) +
    (land.greenInfraAreaM2 || 0) +
    (land.trafficAreaM2 || 0) +
    (land.publicInfraAreaM2 || 0);
  const totalNsa = result.metrics.totalSellableAreaM2;
  const totalUnits = result.metrics.totalUnits;
  const estPop = Math.round(totalUnits * 3.1);

  // Utility & MEP infrastructure calculations (TCVN estimates)
  const powerDemandKw = Math.round(totalUnits * 4.5 + summary.totalPodiumFootprintM2 * 0.08);
  const waterSupplyM3Day = Math.round(estPop * 0.18 + summary.totalPodiumFootprintM2 * 0.005);
  const wastewaterM3Day = Math.round(waterSupplyM3Day * 0.85);
  const wasteKgDay = Math.round(estPop * 1.1);
  const reqParkingM2 = Math.round((totalNsa / 100) * (land.parkingAreaPer100M2 ?? 20));
  const reqCarSlots = Math.ceil(reqParkingM2 / 30);

  const selectedBlockId = selectedEntityId?.startsWith('block:')
    ? selectedEntityId.slice(6)
    : null;

  const isHighlighted = (id: string) => selectedEntityId === id;

  return (
    <div className="space-y-5">
      {/* Cross-Check Health Banner */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
        <div className="bg-[#0b1324] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            {errorCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            ) : warnCount > 0 ? (
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            )}
            <span>
              Kiểm tra chéo hệ thống: {crossChecks.length - errorCount - warnCount}/{crossChecks.length} đạt ·{' '}
              <span className="text-amber-300">{warnCount} cảnh báo</span> ·{' '}
              <span className="text-rose-300">{errorCount} lỗi</span>
            </span>
          </div>
          <span className="text-xs text-slate-300">
            Click từng dòng để truy ngược đối tượng trên Network &amp; Mô hình 3D
          </span>
        </div>

        <div className="p-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          {crossChecks.map((cc) => (
            <button
              key={cc.id}
              type="button"
              onClick={() => onSelectEntity(cc.relatedEntityId)}
              className={`text-left rounded-lg border p-2.5 transition-colors ${
                cc.status === 'error'
                  ? 'bg-rose-50 border-rose-300 hover:bg-rose-100/70'
                  : cc.status === 'warn'
                  ? 'bg-amber-50 border-amber-300 hover:bg-amber-100/70'
                  : 'bg-emerald-50/50 border-emerald-200 hover:bg-emerald-50'
              } ${selectedEntityId === cc.relatedEntityId ? 'ring-2 ring-teal-600' : ''}`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                <span>{cc.title}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                    cc.status === 'error'
                      ? 'bg-rose-200 text-rose-900'
                      : cc.status === 'warn'
                      ? 'bg-amber-200 text-amber-900'
                      : 'bg-emerald-200 text-emerald-900'
                  }`}
                >
                  {cc.status === 'error' ? 'LỖI' : cc.status === 'warn' ? 'CẢNH BÁO' : 'ĐẠT'}
                </span>
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-700">
                YC: {cc.expected} · Thực tế: <strong>{cc.actual}</strong>
              </div>
              <div className="mt-1 text-[10.5px] text-slate-600">
                <strong>Vị trí:</strong> {cc.location} — {cc.cause}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Grid of All 10 Engineering Calculation Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Table 1: Cân bằng SDĐ */}
        <section
          onClick={() => onSelectEntity('site')}
          className={`bg-white border rounded-xl overflow-hidden shadow-xs cursor-pointer ${
            isHighlighted('site') ? 'ring-2 ring-teal-600 border-teal-500' : 'border-slate-300'
          }`}
        >
          <div className="bg-slate-800 text-white px-4 py-2 text-xs font-bold flex justify-between">
            <span>1. Cân bằng sử dụng đất</span>
            <span className="font-mono text-teal-300">{fmtNumber(land.siteAreaM2)} m²</span>
          </div>
          <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs" onClick={(e) => e.stopPropagation()}>
            {[
              ['Tổng DT khu đất (m²)', land.siteAreaM2, (v: number) => onUpdateLand({ siteAreaM2: v })],
              ['Đất XD / TP (m²)', land.commercialLandAreaM2, (v: number) => onUpdateLand({ commercialLandAreaM2: v })],
              ['Cây xanh & mặt nước', land.greenInfraAreaM2, (v: number) => onUpdateLand({ greenInfraAreaM2: v })],
              ['Giao thông nội bộ', land.trafficAreaM2, (v: number) => onUpdateLand({ trafficAreaM2: v })],
              ['Hạ tầng công cộng', land.publicInfraAreaM2, (v: number) => onUpdateLand({ publicInfraAreaM2: v })],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="block">
                <span className="text-[10.5px] text-slate-600">{label as string}</span>
                <input
                  type="number"
                  value={val as number}
                  onChange={(e) => (setter as (v: number) => void)(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded bg-white"
                />
              </label>
            ))}
            <div className="bg-slate-50 border border-slate-200 rounded p-2">
              <div className="text-[10px] text-slate-500">Tổng đã phân bổ</div>
              <div className="font-mono font-bold text-slate-900">{fmtNumber(totalLandSum)} m²</div>
            </div>
          </div>
        </section>

        {/* Table 2: Chỉ tiêu QH tổng thể */}
        <section
          onClick={() => onSelectEntity('qcvn')}
          className={`bg-white border rounded-xl overflow-hidden shadow-xs cursor-pointer ${
            isHighlighted('qcvn') || isHighlighted('metric:density') || isHighlighted('metric:far')
              ? 'ring-2 ring-teal-600 border-teal-500'
              : 'border-slate-300'
          }`}
        >
          <div className="bg-teal-800 text-white px-4 py-2 text-xs font-bold flex justify-between">
            <span>2. Chỉ tiêu quy hoạch tổng thể (QCVN 01:2021)</span>
            <span className="font-mono text-teal-100">Trần MĐXD: {maxAllowedDensity}%</span>
          </div>
          <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs" onClick={(e) => e.stopPropagation()}>
            <label className="block">
              <span className="text-[10.5px] text-slate-600">MĐXD đế (%) (co Block)</span>
              <input
                type="number"
                step={0.5}
                value={summary.actualPodiumDensityPct}
                onChange={(e) =>
                  onReplaceBlocks(scaleBlocksToTargetDensity(activeBlocks, land, Number(e.target.value) || 5, 'podium'))
                }
                className="mt-0.5 w-full px-2 py-1.5 font-mono border border-teal-300 bg-teal-50/40 rounded"
              />
            </label>
            <label className="block">
              <span className="text-[10.5px] text-slate-600">FAR trần QH</span>
              <input
                type="number"
                step={0.1}
                value={land.far}
                onChange={(e) => onUpdateLand({ far: Math.max(0.1, Number(e.target.value) || 1) })}
                className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded"
              />
            </label>
            <div className="bg-sky-50 border border-sky-200 rounded p-2">
              <div className="text-[10px] text-sky-800">FAR thực tế</div>
              <div className="font-mono font-bold text-sky-950">{summary.actualFar} ({fmtNumber(summary.totalGfaM2)} m²)</div>
            </div>
            <label className="block">
              <span className="text-[10.5px] text-slate-600">Trần chiều cao (m)</span>
              <input type="number" value={land.maxBuildingHeightM} onChange={(e) => onUpdateLand({ maxBuildingHeightM: Number(e.target.value) || 0 })} className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded" />
            </label>
            <label className="block">
              <span className="text-[10.5px] text-slate-600">Khoảng lùi (m)</span>
              <input type="number" step={0.5} value={land.setbackM} onChange={(e) => onUpdateLand({ setbackM: Number(e.target.value) || 0 })} className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded" />
            </label>
            <label className="block">
              <span className="text-[10.5px] text-slate-600">Dân số quy hoạch</span>
              <input type="number" value={land.plannedPopulation} onChange={(e) => onUpdateLand({ plannedPopulation: Number(e.target.value) || 0 })} className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded" />
            </label>
          </div>
        </section>

        {/* Table 3: Thống kê kiến trúc theo Block (full width) */}
        <section className="xl:col-span-2 bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-indigo-900 text-white px-4 py-2 text-xs font-bold flex items-center justify-between">
            <span>3. Thống kê kiến trúc theo từng Block (đồng bộ 2 chiều Network &amp; Mô hình 3D)</span>
            <button type="button" onClick={onAddBlock} className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-500 hover:bg-teal-400 text-white rounded text-[11px]">
              <Plus className="w-3.5 h-3.5" /> Thêm Block
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2 text-left">Block</th>
                  <th className="px-2 py-2 text-center">T.Đế</th>
                  <th className="px-2 py-2 text-center">T.Nổi</th>
                  <th className="px-2 py-2 text-right">Cao T.Đế (m)</th>
                  <th className="px-2 py-2 text-right">Cao T.Tháp (m)</th>
                  <th className="px-2 py-2 text-right">DT 1T đế (m²)</th>
                  <th className="px-2 py-2 text-right">DT 1T tháp (m²)</th>
                  <th className="px-2 py-2 text-right">Chiều cao (m)</th>
                  <th className="px-3 py-2 text-right">∑ GFA (m²)</th>
                  <th className="px-2 py-2 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.perBlock.map(({ block: b, metrics: bm }) => (
                  <tr
                    key={b.id}
                    onClick={() => onSelectEntity(makeBlockEntityId(b.id))}
                    className={`cursor-pointer ${
                      selectedBlockId === b.id ? 'bg-teal-50 ring-1 ring-inset ring-teal-500' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-3 py-1.5 font-semibold">{b.name}</td>
                    <td className="px-2 py-1.5 text-center"><input type="number" min={0} value={bm.podiumFloors} onChange={(e) => onUpdateBlock(b.id, { podiumFloors: Math.max(0, Number(e.target.value) || 0) })} className="w-12 px-1 py-0.5 text-center font-mono border border-slate-300 rounded" /></td>
                    <td className="px-2 py-1.5 text-center"><input type="number" min={1} value={b.floorsAbove} onChange={(e) => onUpdateBlock(b.id, { floorsAbove: Math.max(1, Number(e.target.value) || 1) })} className="w-12 px-1 py-0.5 text-center font-mono border border-slate-300 rounded" /></td>
                    <td className="px-2 py-1.5 text-right"><input type="number" step={0.1} value={bm.podiumFloorH} onChange={(e) => onUpdateBlock(b.id, { podiumFloorHeightM: Math.max(2.6, Number(e.target.value) || 4.2) })} className="w-14 px-1 py-0.5 text-right font-mono border border-slate-300 rounded" /></td>
                    <td className="px-2 py-1.5 text-right"><input type="number" step={0.1} value={bm.stdFloorH} onChange={(e) => onUpdateBlock(b.id, { floorHeightM: Math.max(2.4, Number(e.target.value) || 3.3) })} className="w-14 px-1 py-0.5 text-right font-mono border border-slate-300 rounded" /></td>
                    <td className="px-2 py-1.5 text-right"><input type="number" step={50} value={bm.podiumFootprintM2} onChange={(e) => onUpdateBlock(b.id, { podiumAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="w-20 px-1 py-0.5 text-right font-mono border border-teal-300 rounded" /></td>
                    <td className="px-2 py-1.5 text-right"><input type="number" step={50} value={bm.towerFootprintM2} onChange={(e) => onUpdateBlock(b.id, { towerAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="w-20 px-1 py-0.5 text-right font-mono border border-slate-300 rounded" /></td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold">{bm.heightM.toFixed(1)}</td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold text-indigo-900">{fmtNumber(bm.totalGfaM2)}</td>
                    <td className="px-2 py-1.5 text-center">
                      <button type="button" disabled={activeBlocks.length <= 1} onClick={(e) => { e.stopPropagation(); onRemoveBlock(b.id); }} className="text-slate-400 hover:text-rose-600 disabled:opacity-30"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Table 4: Thống kê DT theo tầng */}
        <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-slate-800 text-white px-4 py-2 text-xs font-bold">
            4. Thống kê diện tích theo nhóm tầng
          </div>
          <div className="p-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-600 border-b">
                <tr><th className="py-1.5 text-left">Nhóm tầng</th><th className="py-1.5 text-right">Số tầng max</th><th className="py-1.5 text-right">DT 1 tầng (∑)</th><th className="py-1.5 text-right">Tổng sàn (m²)</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                <tr><td className="py-1.5 font-sans">Tầng hầm (B1–B{land.floorsBasement})</td><td className="text-right">{land.floorsBasement}T</td><td className="text-right">{fmtNumber(Math.round(land.basementAreaM2 / Math.max(1, land.floorsBasement)))}</td><td className="text-right font-bold">{fmtNumber(land.basementAreaM2)}</td></tr>
                <tr><td className="py-1.5 font-sans">Khối đế thương mại / sảnh</td><td className="text-right">{summary.maxPodiumFloors}T</td><td className="text-right">{fmtNumber(summary.totalPodiumFootprintM2)}</td><td className="text-right font-bold">{fmtNumber(summary.perBlock.reduce((s, x) => s + x.metrics.podiumGfaM2, 0))}</td></tr>
                <tr><td className="py-1.5 font-sans">Khối tháp điển hình</td><td className="text-right">{Math.max(0, summary.maxFloorsAbove - summary.maxPodiumFloors)}T</td><td className="text-right">{fmtNumber(summary.totalTowerFootprintM2)}</td><td className="text-right font-bold">{fmtNumber(summary.perBlock.reduce((s, x) => s + x.metrics.towerGfaM2, 0))}</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Table 5: GFA theo chức năng */}
        <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-slate-800 text-white px-4 py-2 text-xs font-bold">
            5. Thống kê GFA theo chức năng
          </div>
          <div className="p-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-600 border-b">
                <tr><th className="py-1.5 text-left">Chức năng / SP</th><th className="py-1.5 text-right">Tỷ trọng</th><th className="py-1.5 text-right">GFA (m²)</th><th className="py-1.5 text-right">DTSD (m²)</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {model.products.map((p) => (
                  <tr key={p.id} onClick={() => onSelectEntity(`product:${p.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="py-1.5 font-sans">{p.name}</td>
                    <td className="text-right">{p.allocationPct}%</td>
                    <td className="text-right font-semibold">{fmtNumber(p.areaM2)}</td>
                    <td className="text-right text-teal-800 font-bold">{fmtNumber(Math.round((p.areaM2 * p.sellableRatio) / 100))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Table 6: Dân số & cơ cấu căn hộ */}
        <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-sky-900 text-white px-4 py-2 text-xs font-bold">
            6. Dân số &amp; Cơ cấu căn hộ
          </div>
          <div className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Tổng số căn/SP</div><div className="font-mono font-bold text-base">{fmtNumber(totalUnits)}</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Dân số ước tính</div><div className="font-mono font-bold text-base">{fmtNumber(estPop)} ng</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Dân số QH duyệt</div><div className="font-mono font-bold text-base">{fmtNumber(land.plannedPopulation)} ng</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">DTSD / người</div><div className="font-mono font-bold text-base">{(totalNsa / Math.max(1, estPop)).toFixed(1)} m²</div></div>
          </div>
        </section>

        {/* Table 7: Bãi đỗ xe */}
        <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-sky-900 text-white px-4 py-2 text-xs font-bold">
            7. Nhu cầu Bãi đỗ xe (QCVN 04:2021)
          </div>
          <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">YC tối thiểu</div><div className="font-mono font-bold text-sm">{fmtNumber(reqParkingM2)} m²</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Sàn hầm hiện có</div><div className="font-mono font-bold text-sm">{fmtNumber(land.basementAreaM2)} m²</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Sức chứa ô tô quy đổi</div><div className="font-mono font-bold text-sm">~{fmtNumber(reqCarSlots)} xe</div></div>
          </div>
        </section>

        {/* Table 8: Cấp điện & Cấp nước */}
        <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-teal-900 text-white px-4 py-2 text-xs font-bold">
            8. Nhu cầu Cấp điện &amp; Cấp nước (ước tính TCVN)
          </div>
          <div className="p-3 grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-50 border rounded p-2">
              <div className="text-[10px] text-slate-500">Phụ tải điện tính toán</div>
              <div className="font-mono font-bold text-base text-slate-900">{fmtNumber(powerDemandKw)} kW</div>
              <div className="text-[10px] text-slate-500">4.5 kW/căn + 80 W/m² TMDV</div>
            </div>
            <div className="bg-slate-50 border rounded p-2">
              <div className="text-[10px] text-slate-500">Nhu cầu cấp nước sinh hoạt</div>
              <div className="font-mono font-bold text-base text-sky-900">{fmtNumber(waterSupplyM3Day)} m³/ngày</div>
              <div className="text-[10px] text-slate-500">180 lít/người/ngày + TMDV</div>
            </div>
          </div>
        </section>

        {/* Table 9: Thoát nước & Hạ tầng KT */}
        <section className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-teal-900 text-white px-4 py-2 text-xs font-bold">
            9. Thoát nước, Rác thải &amp; Hạ tầng kỹ thuật
          </div>
          <div className="p-3 grid grid-cols-3 gap-2 text-xs">
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Nước thải (85%)</div><div className="font-mono font-bold text-sm">{fmtNumber(wastewaterM3Day)} m³/ng</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Rác thải rắn</div><div className="font-mono font-bold text-sm">{fmtNumber(wasteKgDay)} kg/ng</div></div>
            <div className="bg-slate-50 border rounded p-2"><div className="text-[10px] text-slate-500">Cốt san nền ±0.000</div><div className="font-mono font-bold text-sm">+{land.elevationZeroM ?? 2.4} m</div></div>
          </div>
        </section>

        {/* Table 10: Tổng hợp chỉ tiêu toàn dự án */}
        <section className="xl:col-span-2 bg-[#0b1324] text-white rounded-xl p-4 shadow-sm">
          <div className="text-xs font-bold uppercase tracking-wider text-teal-300 mb-3">
            10. Tổng hợp chỉ tiêu quy hoạch &amp; kỹ thuật toàn dự án
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs font-mono">
            {[
              ['DT khu đất', `${fmtNumber(land.siteAreaM2)} m²`],
              ['MĐXD đế / trần', `${summary.actualPodiumDensityPct}% / ${maxAllowedDensity}%`],
              ['FAR thực tế / trần', `${summary.actualFar} / ${land.far}`],
              ['∑ GFA nổi / trần', `${fmtNumber(summary.totalGfaM2)} / ${fmtNumber(maxGfaByFar)}`],
              ['Chiều cao max', `${summary.maxHeightM.toFixed(1)} m (${summary.maxFloorsAbove}T)`],
              ['∑ DTSD / Số căn', `${fmtNumber(Math.round(totalNsa))} m² · ${fmtNumber(totalUnits)}`],
            ].map(([k, v]) => (
              <div key={k} className="bg-white/10 border border-white/15 rounded-lg p-2.5">
                <div className="font-sans text-[10.5px] text-slate-300">{k}</div>
                <div className="font-bold text-white mt-0.5 tabular-nums">{v}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
