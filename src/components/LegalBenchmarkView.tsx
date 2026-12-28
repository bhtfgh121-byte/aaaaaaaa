import { CheckCircle2, ExternalLink, Loader2, RotateCcw, Search } from 'lucide-react';
import { useState } from 'react';
import {
  INVESTMENT_RATE_TABLE,
  PROJECT_CATEGORY_LABELS,
  STRUCTURED_LEGAL_GROUPS,
  TT12_NORMS,
  interpolateNormRate,
} from '../data/vnLegalNorms';
import type {
  BenchmarkLookupResult,
  FsResult,
  ProjectCategory,
  ProjectModel,
} from '../types/fs';
import { fmtBillion, fmtPct } from '../utils/format';

interface LegalBenchmarkViewProps {
  model: ProjectModel;
  result: FsResult;
  onChange: (updater: (prev: ProjectModel) => ProjectModel) => void;
}

type LookupCat = 'unit_cost' | 'selling_price' | 'land_price' | 'price_index' | 'legal_regulation';

const LOOKUP_TABS: Array<{ id: LookupCat; label: string; desc: string }> = [
  { id: 'selling_price', label: 'Giá bán BĐS', desc: 'Benchmark sơ cấp & thứ cấp' },
  { id: 'land_price', label: 'Giá đất thị trường / NN', desc: 'Bảng giá đất & giao dịch thực tế' },
  { id: 'unit_cost', label: 'Suất vốn & Đơn giá XD', desc: 'QĐ 816/BXD & báo giá thị trường' },
  { id: 'price_index', label: 'Chỉ số giá XD (I_XD)', desc: 'Tốc độ trượt giá vật liệu/nhân công' },
  { id: 'legal_regulation', label: 'Luật & Nghị định', desc: 'Cập nhật hiệu lực văn bản mới' },
];

export function LegalBenchmarkView({ model, result, onChange }: LegalBenchmarkViewProps) {
  const [normKey, setNormKey] = useState<string>('qlda');
  const [testCost, setTestCost] = useState<number>(
    Math.round(result.metrics.gConstruction + result.metrics.gEquipment) || 500
  );
  const [testCategory, setTestCategory] = useState<ProjectCategory>(model.category);
  const [rateGroupFilter, setRateGroupFilter] = useState<string>('ALL');

  // Structured online lookup state
  const [lookupCat, setLookupCat] = useState<LookupCat>('selling_price');
  const [qLocation, setQLocation] = useState<string>(model.location);
  const [qProjectType, setQProjectType] = useState<string>(
    `${PROJECT_CATEGORY_LABELS[model.category]} - ${model.name}`
  );
  const [qScope, setQScope] = useState<string>('Trung – Cao cấp');
  const [qRadiusKm, setQRadiusKm] = useState<number>(3);
  const [qDescription, setQDescription] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<BenchmarkLookupResult | null>(null);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  const selectedCurve = TT12_NORMS[normKey] ?? TT12_NORMS.qlda;
  const customRatesForCurrent = model.customNormRates?.[normKey]?.[testCategory];
  const effectiveRates =
    customRatesForCurrent && customRatesForCurrent.length === selectedCurve.thresholds.length
      ? customRatesForCurrent
      : selectedCurve.ratesByCategory[testCategory] ?? selectedCurve.ratesByCategory.civil;
  const hasCustomRates = Boolean(customRatesForCurrent && customRatesForCurrent.length > 0);

  const interpRate = interpolateNormRate(normKey, testCategory, testCost, customRatesForCurrent);
  const interpValue = (testCost * interpRate) / 100;

  const updateNormCell = (idx: number, nextVal: number) => {
    const cleanVal = Math.max(0, Number(nextVal) || 0);
    onChange((prev) => {
      const baseArr =
        prev.customNormRates?.[normKey]?.[testCategory] ??
        [...(selectedCurve.ratesByCategory[testCategory] ?? selectedCurve.ratesByCategory.civil)];
      const nextArr = baseArr.map((v, i) => (i === idx ? cleanVal : v));
      return {
        ...prev,
        customNormRates: {
          ...(prev.customNormRates ?? {}),
          [normKey]: {
            ...(prev.customNormRates?.[normKey] ?? {}),
            [testCategory]: nextArr,
          },
        },
      };
    });
  };

  const resetCurrentNorm = () => {
    onChange((prev) => {
      const nextMap = { ...(prev.customNormRates ?? {}) };
      if (nextMap[normKey]) {
        const inner = { ...nextMap[normKey] };
        delete inner[testCategory];
        nextMap[normKey] = inner;
      }
      return { ...prev, customNormRates: nextMap };
    });
  };

  const applyInvestmentRate = (xdMillion: number, tbMillion: number, label: string) => {
    onChange((prev) => ({
      ...prev,
      products: prev.products.map((p, i) =>
        i === 0 ? { ...p, unitBuildCost: xdMillion, unitEquipmentCost: tbMillion } : p
      ),
    }));
    setAppliedNotice(
      `Đã áp dụng suất vốn "${label}": XD = ${xdMillion} tr/m², TB = ${tbMillion} tr/m² vào sản phẩm chính (Bước 01 & TMĐT).`
    );
  };

  const handleLookup = async () => {
    setLoading(true);
    setError(null);
    setAppliedNotice(null);
    try {
      const resp = await fetch('/api/lookup-benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: lookupCat,
          projectType: qProjectType.trim() || `${PROJECT_CATEGORY_LABELS[model.category]} - ${model.name}`,
          location: qLocation.trim() || model.location,
          buildingGrade: model.grade,
          scope: qScope.trim() || undefined,
          radiusKm: qRadiusKm > 0 ? qRadiusKm : undefined,
          description: qDescription.trim() || undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || `HTTP ${resp.status}`);
      }
      setLookupResult(data as BenchmarkLookupResult);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không thể kết nối tra cứu online.');
    } finally {
      setLoading(false);
    }
  };

  const applySuggestedValue = () => {
    if (!lookupResult || lookupResult.suggestedValue === null) return;
    const v = lookupResult.suggestedValue;
    if (lookupResult.category === 'unit_cost') {
      onChange((prev) => ({
        ...prev,
        products: prev.products.map((p, idx) => (idx === 0 ? { ...p, unitBuildCost: v } : p)),
      }));
      setAppliedNotice(`Đã cập nhật đơn giá xây dựng sản phẩm chính = ${v} triệu đ/m² sàn.`);
    } else if (lookupResult.category === 'selling_price') {
      onChange((prev) => ({
        ...prev,
        products: prev.products.map((p, idx) => (idx === 0 ? { ...p, unitSalePrice: v } : p)),
        capital: { ...prev.capital, marketBenchmarkPrice: v },
      }));
      setAppliedNotice(`Đã cập nhật benchmark giá bán sản phẩm chính = ${v} triệu đ/m² thông thủy.`);
    } else if (lookupResult.category === 'land_price') {
      onChange((prev) => ({
        ...prev,
        land: { ...prev.land, landCostMode: 'unit_area', landUseFeePerM2: v },
      }));
      setAppliedNotice(`Đã cập nhật đơn giá đất (Tiền SD đất) = ${v} triệu đ/m² đất.`);
    } else if (lookupResult.category === 'price_index') {
      onChange((prev) => ({
        ...prev,
        escalation: { ...prev.escalation, avgAnnualIndexPct: v },
      }));
      setAppliedNotice(`Đã cập nhật chỉ số giá bình quân dự phòng trượt giá = ${v}%/năm.`);
    }
  };

  const rateGroups = ['ALL', ...Array.from(new Set(INVESTMENT_RATE_TABLE.map((r) => r.group)))];
  const filteredRates =
    rateGroupFilter === 'ALL'
      ? INVESTMENT_RATE_TABLE
      : INVESTMENT_RATE_TABLE.filter((r) => r.group === rateGroupFilter);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h2 className="text-xl font-bold text-slate-900">
          06. Nguồn dữ liệu, Bảng tra Luật TT 12/2021, Suất vốn QĐ 816 & Tra cứu Online
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Phân nhóm văn bản pháp lý rõ ràng, cho phép sửa trực tiếp định mức TT 12/2021, áp dụng nhanh suất vốn QĐ 816/QĐ-BXD và tra cứu Google Search có cấu trúc theo bán kính khu vực.
        </p>
      </div>

      {appliedNotice && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{appliedNotice}</span>
        </div>
      )}

      {/* Structured Google Search Lookup */}
      <section className="bg-white border border-sky-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-sky-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Tra cứu dữ liệu thị trường & giá đất trực tuyến (Google Search Grounding)
            </h3>
            <p className="text-[11px] text-sky-100 mt-0.5">
              Nhập rõ Khu vực, Loại công trình, Phân khúc, Bán kính khảo sát để tra sát nhất giá bán BĐS, giá đất NN/thị trường, suất vốn & chỉ số giá.
            </p>
          </div>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {LOOKUP_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setLookupCat(t.id)}
                className={`text-left px-3 py-2 rounded-lg border transition-colors ${
                  lookupCat === t.id
                    ? 'border-sky-700 bg-sky-50 text-sky-950'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold">{t.label}</div>
                <div className="text-[11px] text-slate-500 mt-0.5">{t.desc}</div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3 text-xs">
            <label className="lg:col-span-3 block">
              <span className="font-medium text-slate-700">Khu vực / Quận / Phường</span>
              <input
                type="text"
                value={qLocation}
                onChange={(e) => setQLocation(e.target.value)}
                placeholder="VD: TP. Thủ Đức, TP.HCM"
                className="mt-1 w-full h-9 px-3 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </label>
            <label className="lg:col-span-3 block">
              <span className="font-medium text-slate-700">Loại công trình / dự án</span>
              <input
                type="text"
                value={qProjectType}
                onChange={(e) => setQProjectType(e.target.value)}
                placeholder="VD: Chung cư thương mại 28 tầng"
                className="mt-1 w-full h-9 px-3 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </label>
            <label className="lg:col-span-3 block">
              <span className="font-medium text-slate-700">Phạm vi / Phân khúc</span>
              <input
                type="text"
                value={qScope}
                onChange={(e) => setQScope(e.target.value)}
                placeholder="VD: Cao cấp / Hạng B / Đất ở đô thị"
                className="mt-1 w-full h-9 px-3 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </label>
            <label className="lg:col-span-3 block">
              <span className="font-medium text-slate-700">Bán kính khảo sát (km)</span>
              <input
                type="number"
                min={0.5}
                step={0.5}
                value={qRadiusKm}
                onChange={(e) => setQRadiusKm(Math.max(0.5, Number(e.target.value) || 1))}
                className="mt-1 w-full h-9 px-3 font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </label>
            <label className="lg:col-span-9 block">
              <span className="font-medium text-slate-700">Mô tả chi tiết bổ sung</span>
              <input
                type="text"
                value={qDescription}
                onChange={(e) => setQDescription(e.target.value)}
                placeholder="VD: mặt tiền đường Mai Chí Thọ, bảng giá đất 2025–2026 theo QĐ UBND TP.HCM, nhà ở bàn giao hoàn thiện cơ bản..."
                className="mt-1 w-full h-9 px-3 border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </label>
            <div className="lg:col-span-3 flex items-end">
              <button
                type="button"
                onClick={handleLookup}
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-2 h-9 px-4 text-xs font-semibold text-white bg-sky-800 rounded-lg hover:bg-sky-900 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                {loading ? 'Đang tra cứu...' : 'Kéo dữ liệu online'}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              Lỗi tra cứu online: {error}
            </div>
          )}

          {lookupResult && (
            <div className="border border-sky-200 rounded-lg bg-sky-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-sky-200">
                <div className="text-xs text-slate-600">
                  Kết quả tra cứu lúc {new Date(lookupResult.fetchedAt).toLocaleTimeString('vi-VN')}
                </div>
                {lookupResult.suggestedValue !== null && lookupResult.category !== 'legal_regulation' && (
                  <button
                    type="button"
                    onClick={applySuggestedValue}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-800 rounded-md hover:bg-teal-900 transition-colors whitespace-nowrap"
                  >
                    Áp dụng gợi ý: {lookupResult.suggestedValue} {lookupResult.suggestedUnit}
                  </button>
                )}
              </div>

              <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {lookupResult.text}
              </div>

              {lookupResult.sources.length > 0 && (
                <div className="pt-2 border-t border-sky-200">
                  <div className="text-[11px] font-semibold text-slate-600 mb-1.5">Nguồn tham khảo trích xuất:</div>
                  <div className="flex flex-wrap gap-2">
                    {lookupResult.sources.slice(0, 6).map((s, idx) => (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-sky-800 hover:underline max-w-xs truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{s.title || s.url}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Editable TT 12/2021 Norm Table */}
      <section className="bg-white border border-teal-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-teal-900 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Bảng tra & Chỉnh sửa Định mức QLDA / Tư vấn (Thông tư 12/2021/TT-BXD)
            </h3>
            <p className="text-[11px] text-teal-100 mt-0.5">
              {selectedCurve.legalBasis} · {selectedCurve.code} · Sửa trực tiếp các ô tỷ lệ % bên dưới để đồng bộ lại toàn bộ TMĐT (Bước 02).
            </p>
          </div>
          {hasCustomRates && (
            <button
              type="button"
              onClick={resetCurrentNorm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white text-teal-900 rounded-md hover:bg-teal-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Khôi phục định mức luật gốc
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="block">
              <span className="text-slate-600 font-medium">Khoản mục tra</span>
              <select
                value={normKey}
                onChange={(e) => setNormKey(e.target.value)}
                className="mt-1 block h-8 px-2.5 border border-slate-300 rounded-md bg-white text-slate-800"
              >
                {Object.entries(TT12_NORMS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.code} — {v.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-slate-600 font-medium">Loại công trình</span>
              <select
                value={testCategory}
                onChange={(e) => setTestCategory(e.target.value as ProjectCategory)}
                className="mt-1 block h-8 px-2.5 border border-slate-300 rounded-md bg-white text-slate-800"
              >
                {(Object.keys(PROJECT_CATEGORY_LABELS) as ProjectCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {PROJECT_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-slate-600 font-medium">Quy mô CP gốc (tỷ)</span>
              <input
                type="number"
                value={testCost}
                onChange={(e) => setTestCost(Math.max(1, Number(e.target.value) || 0))}
                className="mt-1 block w-28 h-8 px-2.5 text-right font-mono tabular-nums border border-teal-400 bg-teal-50/40 rounded-md"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-6 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
            <span>
              Nội suy tuyến tính: <strong className="font-mono text-base text-teal-800">{fmtPct(interpRate, 4)}</strong>
              {hasCustomRates && <span className="ml-2 text-[11px] font-semibold text-amber-700">(Đang dùng mức tùy chỉnh)</span>}
            </span>
            <span>
              Giá trị trước VAT: <strong className="font-mono text-base text-slate-900">{fmtBillion(interpValue, 2)} tỷ đ</strong>
            </span>
            <span className="text-slate-500">
              Công thức: Nₜ = N_b − [(N_b − N_a) / (G_a − G_b)] × (Gₜ − G_b)
            </span>
          </div>

          <div className="overflow-x-auto fs-scroll border border-slate-200 rounded-lg">
            <table className="w-full text-xs border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                  <th className="text-left px-3 py-2 font-semibold min-w-[200px]">Mốc chi phí gốc (tỷ đ)</th>
                  {selectedCurve.thresholds.map((t) => (
                    <th key={t} className="text-right px-2 py-2 font-mono font-semibold">
                      {t.toLocaleString('vi-VN')}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="px-3 py-2 font-medium text-slate-800">
                    Định mức % ({PROJECT_CATEGORY_LABELS[testCategory]})
                  </td>
                  {effectiveRates.map((rate, idx) => (
                    <td key={idx} className="p-1 text-right">
                      <input
                        type="number"
                        step={0.01}
                        value={rate}
                        onChange={(e) => updateNormCell(idx, Number(e.target.value))}
                        className={`w-16 px-1.5 py-1 font-mono text-right text-[11px] rounded border ${
                          hasCustomRates
                            ? 'bg-amber-50 border-amber-300 text-amber-950 font-semibold'
                            : 'bg-white border-slate-200 hover:border-teal-400 text-slate-800'
                        }`}
                      />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Full Investment Rate Table (QĐ 816/QĐ-BXD) */}
      <section className="bg-white border border-amber-200 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-amber-800 text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">
              Bảng Suất vốn đầu tư xây dựng công trình (QĐ 816/QĐ-BXD)
            </h3>
            <p className="text-[11px] text-amber-100 mt-0.5">
              16 loại hình chuẩn từ Bộ Xây dựng — nhấn &quot;Áp dụng&quot; để cập nhật đơn giá XD & TB vào dự án.
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {rateGroups.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setRateGroupFilter(g)}
                className={`px-2.5 py-1 text-[11px] rounded-md font-medium whitespace-nowrap shrink-0 ${
                  rateGroupFilter === g
                    ? 'bg-white text-amber-950'
                    : 'bg-amber-900/60 text-amber-100 hover:bg-amber-900'
                }`}
              >
                {g === 'ALL' ? 'Tất cả (16)' : g}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto fs-scroll">
          <table className="w-full text-xs border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-amber-50 text-amber-950 border-b border-amber-200">
                <th className="text-left px-3 py-2 font-semibold">Mã</th>
                <th className="text-left px-3 py-2 font-semibold">Loại công trình & Quy mô</th>
                <th className="text-left px-3 py-2 font-semibold">Nhóm / Vùng</th>
                <th className="text-right px-2.5 py-2 font-semibold">XD</th>
                <th className="text-right px-2.5 py-2 font-semibold">TB</th>
                <th className="text-right px-2.5 py-2 font-semibold">Tổng cộng</th>
                <th className="text-center px-3 py-2 font-semibold">Áp dụng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRates.map((entry) => (
                <tr key={entry.code} className="hover:bg-amber-50/40">
                  <td className="px-3 py-2 font-mono font-semibold text-amber-900 whitespace-nowrap">{entry.code}</td>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-900">{entry.type}</div>
                    <div className="text-[11px] text-slate-500">{entry.scale} · {entry.legalRef}</div>
                  </td>
                  <td className="px-3 py-2 text-[11px] text-slate-600">
                    <div>{entry.group}</div>
                    <div className="text-slate-400">{entry.region}</div>
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums">{entry.xdMillion.toFixed(2)}</td>
                  <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-600">{entry.tbMillion.toFixed(2)}</td>
                  <td className="px-2.5 py-2 text-right font-mono font-bold tabular-nums text-teal-800 whitespace-nowrap">
                    {entry.totalMillion.toFixed(2)} <span className="text-[10px] font-normal text-slate-500">{entry.unit}</span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => applyInvestmentRate(entry.xdMillion, entry.tbMillion, entry.type)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-amber-700 text-white rounded hover:bg-amber-800 whitespace-nowrap"
                    >
                      Áp dụng
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Categorized Legal Basis Cards */}
      <section className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">
          Hệ thống văn bản pháp luật áp dụng (Phân theo 4 nhóm chuyên đề)
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {STRUCTURED_LEGAL_GROUPS.map((grp) => (
            <div key={grp.group} className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
              <div className={`${grp.colorClass} px-4 py-2.5 text-xs font-semibold`}>
                {grp.group}
              </div>
              <div className="divide-y divide-slate-100">
                {grp.docs.map((doc) => (
                  <div key={doc.code} className="px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900">{doc.code}</span>
                      <span className="text-[11px] font-medium text-teal-800">{doc.status} · {doc.scope}</span>
                    </div>
                    <div className="font-medium text-slate-800 mt-0.5">{doc.title}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{doc.keyProvision}</div>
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
