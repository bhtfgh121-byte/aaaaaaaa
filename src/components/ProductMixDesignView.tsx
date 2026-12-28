import { PackageCheck, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import { getDefaultPhasesAndBlocks } from '../data/vnLegalNorms';
import type { ProductMixItem, ProjectModel } from '../types/fs';
import { makeProductEntityId } from '../utils/dependencyGraph';
import { fmtNumber } from '../utils/format';
import { computeProjectPlanningSummary, ensureBlockArchitecturalParams } from '../utils/planningSync';

interface ProductMixDesignViewProps {
  model: ProjectModel;
  selectedEntityId: string | null;
  onSelectEntity: (id: string | null) => void;
  onChangeProducts: (products: ProductMixItem[]) => void;
}

const PRODUCT_TYPE_LABELS: Record<ProductMixItem['productType'], string> = {
  apartment: 'Căn hộ chung cư',
  shophouse: 'Shophouse / TMDV',
  officetel: 'Officetel / Văn phòng',
  townhouse: 'Nhà phố liền kề',
  villa: 'Biệt thự',
  factory: 'Nhà xưởng / KCN',
};

/** Pure Design & Planning Product Mix — strictly NO sale price, revenue, or profit fields here */
export function ProductMixDesignView({
  model,
  selectedEntityId,
  onSelectEntity,
  onChangeProducts,
}: ProductMixDesignViewProps) {
  const { blocks: rawBlocks } = useMemo(() => getDefaultPhasesAndBlocks(model), [model]);
  const activeBlocks = useMemo(
    () => ensureBlockArchitecturalParams(rawBlocks, model.land),
    [rawBlocks, model.land]
  );
  const summary = useMemo(
    () => computeProjectPlanningSummary(activeBlocks, model.land),
    [activeBlocks, model.land]
  );

  const selectedProductId = selectedEntityId?.startsWith('product:')
    ? selectedEntityId.slice(8)
    : null;
  const selectedBlockId = selectedEntityId?.startsWith('block:')
    ? selectedEntityId.slice(6)
    : null;

  const updateProduct = (id: string, patch: Partial<ProductMixItem>) => {
    onChangeProducts(model.products.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const syncFromBlocks = () => {
    const targetGfa = Math.max(100, summary.totalGfaM2);
    const pctSum = model.products.reduce((s, p) => s + Math.max(0, p.allocationPct || 0), 0);
    onChangeProducts(
      model.products.map((p) => {
        const share = pctSum > 0 ? Math.max(0, p.allocationPct || 0) / pctSum : 1 / Math.max(1, model.products.length);
        return {
          ...p,
          allocationPct: Number((share * 100).toFixed(1)),
          areaM2: Math.round(targetGfa * share),
        };
      })
    );
  };

  const addProduct = () => {
    onChangeProducts([
      ...model.products,
      {
        id: `prod-${Date.now()}`,
        name: 'Sản phẩm quy hoạch mới',
        productType: 'apartment',
        allocationPct: 0,
        areaM2: 0,
        sellableRatio: 78,
        avgUnitAreaM2: 72,
        unitBuildCost: 11.5,
        unitEquipmentCost: 2.2,
        unitSalePrice: 50,
        absorptionRate: 92,
        mix1PnPct: 25,
        mix2PnPct: 50,
        mix3PnPct: 25,
        linkedBlockId: activeBlocks[0]?.id,
      },
    ]);
  };

  const removeProduct = (id: string) => {
    if (model.products.length <= 1) return;
    onChangeProducts(model.products.filter((p) => p.id !== id));
  };

  const totalPct = model.products.reduce((s, p) => s + (p.allocationPct || 0), 0);
  const totalGfa = model.products.reduce((s, p) => s + (p.areaM2 || 0), 0);
  const totalUnits = model.products.reduce((s, p) => {
    const nsa = (p.areaM2 * (p.sellableRatio || 0)) / 100;
    return s + (p.avgUnitAreaM2 > 0 ? Math.max(1, Math.round(nsa / p.avgUnitAreaM2)) : 0);
  }, 0);

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
        <div className="bg-[#0b1324] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-500 to-sky-600 flex items-center justify-center shrink-0">
              <PackageCheck className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-bold">
                Cơ cấu sản phẩm Thiết kế &amp; Quy hoạch (Không gồm giá bán / doanh thu / lợi nhuận)
              </h2>
              <p className="text-xs text-slate-300">
                Quản lý thuần chỉ tiêu kiến trúc, tỷ trọng sàn, số căn, cơ cấu 1PN/2PN/3PN và bãi đỗ xe — tách biệt hoàn toàn với phân hệ Tài chính.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={syncFromBlocks}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 text-white rounded-lg"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Đồng bộ ∑ GFA Block ({fmtNumber(summary.totalGfaM2)} m²)
            </button>
            <button
              type="button"
              onClick={addProduct}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm sản phẩm
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div><span className="text-slate-500">Tổng tỷ trọng:</span> <strong className={`font-mono ${Math.abs(totalPct - 100) <= 0.5 ? 'text-emerald-700' : 'text-amber-700'}`}>{totalPct.toFixed(1)}%</strong></div>
          <div><span className="text-slate-500">Tổng GFA sản phẩm:</span> <strong className="font-mono text-slate-900">{fmtNumber(totalGfa)} m²</strong></div>
          <div><span className="text-slate-500">Tổng GFA Block:</span> <strong className="font-mono text-teal-800">{fmtNumber(summary.totalGfaM2)} m²</strong></div>
          <div><span className="text-slate-500">Tổng số căn / SP:</span> <strong className="font-mono text-sky-900">{fmtNumber(totalUnits)} căn</strong></div>
        </div>

        {/* Full Design-Only Product Mix Table */}
        <div className="overflow-x-auto fs-scroll">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-2.5 py-2.5 min-w-[160px]">Tên sản phẩm</th>
                <th className="px-2 py-2.5 w-36">Loại hình</th>
                <th className="px-2 py-2.5 w-28">Thuộc Block</th>
                <th className="px-2 py-2.5 text-right w-18">Tỷ trọng %</th>
                <th className="px-2 py-2.5 text-right w-22">DT đất (m²)</th>
                <th className="px-2 py-2.5 text-right w-16">MĐXD %</th>
                <th className="px-2 py-2.5 text-right w-14">Tầng</th>
                <th className="px-2 py-2.5 text-right w-22">DT XD (m²)</th>
                <th className="px-2 py-2.5 text-right w-24">Tổng GFA (m²)</th>
                <th className="px-2 py-2.5 min-w-[120px]">Chức năng chính</th>
                <th className="px-2 py-2.5 text-right w-18">DT căn (m²)</th>
                <th className="px-2 py-2.5 text-right w-16">Số căn</th>
                <th className="px-2 py-2.5 text-center w-28">1PN / 2PN / 3PN (%)</th>
                <th className="px-2 py-2.5 text-right w-20">Đỗ xe (m²)</th>
                <th className="px-2 py-2.5 min-w-[130px]">Ghi chú TK</th>
                <th className="px-2 py-2.5 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {model.products.map((p) => {
                const nsa = (p.areaM2 * (p.sellableRatio || 0)) / 100;
                const units = p.avgUnitAreaM2 > 0 ? Math.max(1, Math.round(nsa / p.avgUnitAreaM2)) : 0;
                const estLand = p.landAreaM2 ?? Math.round((model.land.commercialLandAreaM2 * (p.allocationPct || 0)) / 100);
                const estFloors = p.floors ?? (summary.maxFloorsAbove || 15);
                const estFootprint = p.footprintAreaM2 ?? Math.round(p.areaM2 / Math.max(1, estFloors));
                const estDensity = p.densityPct ?? (estLand > 0 ? Number(((estFootprint / estLand) * 100).toFixed(1)) : 0);
                const estParking = p.parkingAreaM2 ?? Math.round((nsa / 100) * (model.land.parkingAreaPer100M2 ?? 20));
                const isSel = selectedProductId === p.id || (selectedBlockId !== null && p.linkedBlockId === selectedBlockId);

                return (
                  <tr
                    key={p.id}
                    onClick={() => onSelectEntity(makeProductEntityId(p.id))}
                    className={`cursor-pointer ${
                      isSel ? 'bg-teal-50 ring-1 ring-inset ring-teal-500' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-2 py-1.5">
                      <input type="text" value={p.name} onChange={(e) => updateProduct(p.id, { name: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 rounded font-medium bg-white" />
                    </td>
                    <td className="px-2 py-1.5">
                      <select value={p.productType} onChange={(e) => updateProduct(p.id, { productType: e.target.value as ProductMixItem['productType'] })} className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white">
                        {Object.entries(PRODUCT_TYPE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <select value={p.linkedBlockId ?? ''} onChange={(e) => updateProduct(p.id, { linkedBlockId: e.target.value || undefined })} className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white">
                        <option value="">Tất cả Block</option>
                        {activeBlocks.map((b) => (
                          <option key={b.id} value={b.id}>{b.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        value={p.allocationPct}
                        onChange={(e) => {
                          const pct = Math.max(0, Number(e.target.value) || 0);
                          updateProduct(p.id, { allocationPct: pct, areaM2: Math.round((summary.totalGfaM2 * pct) / 100) });
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right border border-teal-300 bg-teal-50/40 rounded"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="number" value={estLand} onChange={(e) => updateProduct(p.id, { landAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded" />
                    </td>
                    <td className="px-2 py-1.5 font-mono text-right text-slate-700">{estDensity}%</td>
                    <td className="px-2 py-1.5">
                      <input type="number" min={1} value={estFloors} onChange={(e) => updateProduct(p.id, { floors: Math.max(1, Number(e.target.value) || 1) })} className="w-full px-1 py-1 font-mono text-right border border-slate-300 rounded" />
                    </td>
                    <td className="px-2 py-1.5 font-mono text-right text-slate-700">{fmtNumber(estFootprint)}</td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        value={p.areaM2}
                        onChange={(e) => {
                          const area = Math.max(0, Number(e.target.value) || 0);
                          updateProduct(p.id, { areaM2: area, allocationPct: summary.totalGfaM2 > 0 ? Number(((area / summary.totalGfaM2) * 100).toFixed(1)) : 0 });
                        }}
                        className="w-full px-1.5 py-1 font-mono text-right font-semibold border border-slate-300 rounded"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="text" placeholder="Ở / TMDV / VP" value={p.functionalAreaLabel ?? PRODUCT_TYPE_LABELS[p.productType]} onChange={(e) => updateProduct(p.id, { functionalAreaLabel: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 rounded" />
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="number" value={p.avgUnitAreaM2} onChange={(e) => updateProduct(p.id, { avgUnitAreaM2: Math.max(1, Number(e.target.value) || 1) })} className="w-full px-1.5 py-1 font-mono text-right border border-slate-300 rounded" />
                    </td>
                    <td className="px-2 py-1.5 font-mono text-right font-bold text-teal-900">{fmtNumber(units)}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex gap-0.5 font-mono">
                        <input type="number" title="1PN %" value={p.mix1PnPct ?? 25} onChange={(e) => updateProduct(p.id, { mix1PnPct: Number(e.target.value) || 0 })} className="w-1/3 px-0.5 py-1 text-center border border-slate-300 rounded text-[10.5px]" />
                        <input type="number" title="2PN %" value={p.mix2PnPct ?? 50} onChange={(e) => updateProduct(p.id, { mix2PnPct: Number(e.target.value) || 0 })} className="w-1/3 px-0.5 py-1 text-center border border-slate-300 rounded text-[10.5px]" />
                        <input type="number" title="3PN %" value={p.mix3PnPct ?? 25} onChange={(e) => updateProduct(p.id, { mix3PnPct: Number(e.target.value) || 0 })} className="w-1/3 px-0.5 py-1 text-center border border-slate-300 rounded text-[10.5px]" />
                      </div>
                    </td>
                    <td className="px-2 py-1.5 font-mono text-right text-slate-700">{fmtNumber(estParking)}</td>
                    <td className="px-2 py-1.5">
                      <input type="text" placeholder="Ghi chú..." value={p.designNote ?? ''} onChange={(e) => updateProduct(p.id, { designNote: e.target.value })} className="w-full px-1.5 py-1 border border-slate-300 rounded" />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button type="button" disabled={model.products.length <= 1} onClick={(e) => { e.stopPropagation(); removeProduct(p.id); }} className="text-slate-400 hover:text-rose-600 disabled:opacity-30"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
