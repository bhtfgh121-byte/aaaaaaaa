import {
  AlertTriangle,
  Download,
  FileCheck2,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { generateLegalChecklist, PROJECT_CATEGORY_LABELS } from '../data/vnLegalNorms';
import type {
  BuildingGrade,
  FsResult,
  LegalChecklistItem,
  LegalDocGroup,
  LegalDocStatus,
  LegalRiskLevel,
  ProjectCategory,
  ProjectGeneralInfo,
  ProjectModel,
} from '../types/fs';
import { downloadCsv, fmtBillion } from '../utils/format';
import { LocationPickerVN } from './LocationPickerVN';

interface DueDiligenceViewProps {
  model: ProjectModel;
  result: FsResult;
  onChange: (next: ProjectModel) => void;
}

const DD_GROUPS: Record<LegalDocGroup, string> = {
  corporate: 'Pháp nhân',
  policy: 'Chủ trương đầu tư',
  land: 'Đất đai',
  planning: 'Quy hoạch',
  investment: 'Đầu tư',
  construction: 'Xây dựng',
  fire_safety: 'PCCC',
  environment: 'Môi trường',
  infrastructure: 'Hạ tầng kỹ thuật',
  finance_land: 'Tài chính & nghĩa vụ đất đai',
  contract: 'Hợp đồng',
  sales_eligible: 'Điều kiện KDBĐS',
  dispute: 'Tranh chấp & xử lý vi phạm',
  acceptance: 'Nghiệm thu & bàn giao',
};

const RISK_OPTIONS: Array<{ value: LegalRiskLevel; label: string; cls: string }> = [
  { value: 'low', label: 'Thấp', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { value: 'medium', label: 'Trung bình', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'high', label: 'Cao', cls: 'bg-orange-50 text-orange-900 border-orange-300' },
  { value: 'critical', label: 'Nghiêm trọng', cls: 'bg-rose-100 text-rose-900 border-rose-300' },
];

const STATUS_OPTIONS: Array<{ value: LegalDocStatus; label: string; cls: string }> = [
  { value: 'done', label: 'Đã có / Hoàn tất', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  { value: 'in_progress', label: 'Đang thẩm định', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  { value: 'not_yet', label: 'Chưa đến GĐ', cls: 'bg-sky-50 text-sky-800 border-sky-200' },
  { value: 'missing', label: 'Thiếu (bổ sung ngay)', cls: 'bg-rose-50 text-rose-800 border-rose-200' },
  { value: 'na', label: 'Không áp dụng', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
];

function inferGroup(doc: LegalChecklistItem): LegalDocGroup {
  if (doc.group) return doc.group;
  const txt = `${doc.name} ${doc.lawRef}`.toLowerCase();
  if (txt.includes('pccc')) return 'fire_safety';
  if (txt.includes('môi trường') || txt.includes('đtm')) return 'environment';
  if (txt.includes('quy hoạch') || txt.includes('1/500')) return 'planning';
  if (txt.includes('đất') || txt.includes('gpmb') || txt.includes('qsdđ')) return 'land';
  if (txt.includes('bán') || txt.includes('kdbđs') || txt.includes('bảo lãnh')) return 'sales_eligible';
  if (txt.includes('chủ trương')) return 'policy';
  if (txt.includes('nghiệm thu') || txt.includes('bàn giao') || txt.includes('hoàn công')) return 'acceptance';
  return 'construction';
}

export function DueDiligenceView({ model, result, onChange }: DueDiligenceViewProps) {
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const info = model.projectInfo ?? {};
  const docs = model.legalChecklist ?? [];

  const updateInfo = (patch: Partial<ProjectGeneralInfo>) =>
    onChange({ ...model, projectInfo: { ...info, ...patch } });

  const updateDoc = (id: string, patch: Partial<LegalChecklistItem>) =>
    onChange({
      ...model,
      legalChecklist: docs.map((d) =>
        d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString().slice(0, 10) } : d
      ),
    });

  const addDoc = () => {
    const idx = docs.length + 1;
    onChange({
      ...model,
      legalChecklist: [
        ...docs,
        {
          id: `ld-${Date.now()}`,
          code: `DD-${String(idx).padStart(2, '0')}`,
          name: 'Hồ sơ pháp lý mới',
          group: groupFilter !== 'all' ? (groupFilter as LegalDocGroup) : 'corporate',
          agency: 'Cơ quan ban hành',
          lawRef: 'Quy định hiện hành',
          required: true,
          status: 'missing',
          legalStatus: 'not_issued',
          riskLevel: 'medium',
          updatedAt: new Date().toISOString().slice(0, 10),
        },
      ],
    });
  };

  const removeDoc = (id: string) =>
    onChange({ ...model, legalChecklist: docs.filter((d) => d.id !== id) });

  const stats = useMemo(() => {
    const applicable = docs.filter((d) => d.status !== 'na');
    const done = applicable.filter((d) => d.status === 'done').length;
    const missing = applicable.filter((d) => d.status === 'missing').length;
    const critical = applicable.filter((d) => d.riskLevel === 'critical' || d.riskLevel === 'high').length;
    const expiring = applicable.filter((d) => {
      if (!d.expiryDate) return false;
      const diffDays = (new Date(d.expiryDate).getTime() - Date.now()) / 86400000;
      return diffDays >= -30 && diffDays <= 60;
    }).length;
    return {
      total: applicable.length,
      done,
      missing,
      critical,
      expiring,
      pct: applicable.length > 0 ? Math.round((done / applicable.length) * 100) : 0,
    };
  }, [docs]);

  const filteredDocs = groupFilter === 'all' ? docs : docs.filter((d) => inferGroup(d) === groupFilter);

  const exportDdCsv = () => {
    const headers = [
      'Mã hồ sơ', 'Nhóm', 'Tên hồ sơ', 'Bắt buộc', 'Số VB', 'Cơ quan ban hành',
      'Ngày ban hành', 'Ngày hết hiệu lực', 'File đính kèm', 'Người phụ trách',
      'Ngày cập nhật', 'Trạng thái hồ sơ', 'Trạng thái pháp lý', 'Mức độ rủi ro', 'Ghi chú & Phương án xử lý',
    ];
    const rows = docs.map((d) => [
      d.code,
      DD_GROUPS[inferGroup(d)],
      d.name,
      d.required ? 'Có' : 'Tùy chọn',
      d.docNumber ?? '',
      d.agency,
      d.issueDate ?? '',
      d.expiryDate ?? '',
      d.attachmentName ?? '',
      d.owner ?? '',
      d.updatedAt ?? '',
      d.status,
      d.legalStatus ?? 'pending',
      d.riskLevel ?? 'low',
      `${d.note ?? ''} ${d.mitigationPlan ?? ''}`.trim(),
    ]);
    downloadCsv(`DueDiligence_${model.name.slice(0, 30).replace(/\s+/g, '_')}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      {/* Section 1: Project Identity + Real Interactive Map */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-5 bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-[#0b1324] text-white px-4 py-2.5 text-xs font-bold flex justify-between">
            <span>Thông tin dự án &amp; Phân loại (NĐ 175/2024)</span>
            <span className="font-mono text-teal-300">{result.metrics.projectGroup}</span>
          </div>
          <div className="p-4 grid grid-cols-2 gap-2.5 text-xs">
            <label className="col-span-2 block">
              <span className="text-[10.5px] font-semibold text-slate-600">Tên dự án</span>
              <input type="text" value={model.name} onChange={(e) => onChange({ ...model, name: e.target.value })} className="mt-0.5 w-full px-2.5 py-1.5 border border-slate-300 rounded font-medium" />
            </label>
            <label className="block">
              <span className="text-[10.5px] font-semibold text-slate-600">Mã dự án</span>
              <input type="text" value={info.projectCode ?? ''} onChange={(e) => updateInfo({ projectCode: e.target.value })} placeholder="DA-2026-001" className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded" />
            </label>
            <label className="block">
              <span className="text-[10.5px] font-semibold text-slate-600">Chủ đầu tư</span>
              <input type="text" value={model.investor} onChange={(e) => onChange({ ...model, investor: e.target.value })} className="mt-0.5 w-full px-2 py-1.5 border border-slate-300 rounded" />
            </label>
            <label className="block">
              <span className="text-[10.5px] font-semibold text-slate-600">Loại công trình</span>
              <select value={model.category} onChange={(e) => onChange({ ...model, category: e.target.value as ProjectCategory, legalChecklist: generateLegalChecklist(e.target.value as ProjectCategory, model.grade, docs) })} className="mt-0.5 w-full px-2 py-1.5 border border-slate-300 rounded bg-white">
                {Object.entries(PROJECT_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-[10.5px] font-semibold text-slate-600">Cấp công trình</span>
              <select value={model.grade} onChange={(e) => onChange({ ...model, grade: e.target.value as BuildingGrade, legalChecklist: generateLegalChecklist(model.category, e.target.value as BuildingGrade, docs) })} className="mt-0.5 w-full px-2 py-1.5 border border-slate-300 rounded bg-white">
                {(['Đặc biệt', 'Cấp I', 'Cấp II', 'Cấp III', 'Cấp IV'] as BuildingGrade[]).map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </label>
            <label className="col-span-2 block">
              <span className="text-[10.5px] font-semibold text-slate-600">Mục tiêu đầu tư &amp; Ghi chú pháp lý</span>
              <textarea rows={2} value={info.investmentObjective ?? ''} onChange={(e) => updateInfo({ investmentObjective: e.target.value })} className="mt-0.5 w-full px-2.5 py-1.5 border border-slate-300 rounded" />
            </label>
            <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px] text-slate-700">
              TMĐT tham chiếu: <strong className="font-mono">{fmtBillion(result.metrics.fullTmdt, 1)} tỷ đ</strong> · Phân nhóm tự động: <strong>{result.metrics.projectGroup}</strong>
            </div>
          </div>
        </div>

        {/* Real Leaflet Map + Polygon Site Boundary */}
        <div className="xl:col-span-7 bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-teal-900 text-white px-4 py-2.5 text-xs font-bold">
            Bản đồ địa điểm, Tìm kiếm địa chỉ &amp; Vẽ ranh giới khu đất (Polygon)
          </div>
          <div className="p-4">
            <LocationPickerVN
              location={model.location}
              parcelInfo={info.parcelInfo ?? ''}
              lat={info.locationLat}
              lng={info.locationLng}
              boundary={info.siteBoundary ?? []}
              onChangeLocation={(v) => onChange({ ...model, location: v })}
              onChangeParcelInfo={(v) => updateInfo({ parcelInfo: v })}
              onChangeCoords={(la, ln) => updateInfo({ locationLat: la, locationLng: ln })}
              onChangeBoundary={(pts, areaM2) => updateInfo({ siteBoundary: pts, boundaryAreaM2: areaM2 })}
              onApplyBoundaryAreaToSite={(areaM2) =>
                onChange({ ...model, land: { ...model.land, siteAreaM2: areaM2 } })
              }
            />
          </div>
        </div>
      </div>

      {/* Section 2: DD Dashboard & Risk KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-300 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] text-slate-500 font-semibold">Tiến độ hoàn tất DD</div>
          <div className="mt-1 font-mono text-2xl font-bold text-teal-800">{stats.pct}%</div>
          <div className="text-[11px] text-slate-500">{stats.done}/{stats.total} hồ sơ áp dụng</div>
        </div>
        <div className="bg-white border border-rose-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] text-rose-700 font-semibold">Hồ sơ thiếu cần bổ sung</div>
          <div className="mt-1 font-mono text-2xl font-bold text-rose-700">{stats.missing}</div>
          <div className="text-[11px] text-slate-500">Ưu tiên xử lý sớm</div>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] text-amber-800 font-semibold">Rủi ro Cao / Nghiêm trọng</div>
          <div className="mt-1 font-mono text-2xl font-bold text-amber-700">{stats.critical}</div>
          <div className="text-[11px] text-slate-500">Cần phương án giảm thiểu</div>
        </div>
        <div className="bg-white border border-sky-200 rounded-xl p-3.5 shadow-xs">
          <div className="text-[11px] text-sky-800 font-semibold">Sắp/đã hết hiệu lực</div>
          <div className="mt-1 font-mono text-2xl font-bold text-sky-900">{stats.expiring}</div>
          <div className="text-[11px] text-slate-500">Trong khoảng 60 ngày</div>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-[#0b1324] text-white rounded-xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] font-semibold text-teal-300">Xuất báo cáo DD</div>
          <div className="flex gap-1.5 mt-2">
            <button type="button" onClick={exportDdCsv} className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold bg-teal-600 hover:bg-teal-500 rounded-md">
              <Download className="w-3.5 h-3.5" /> Excel
            </button>
            <button type="button" onClick={() => window.print()} className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-md">
              <Printer className="w-3.5 h-3.5" /> PDF
            </button>
          </div>
        </div>
      </div>

      {/* Section 3: Full 14-Group Due Diligence Register */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
        <div className="bg-[#0b1324] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-sm">
            <FileCheck2 className="w-4 h-4 text-teal-400" />
            <span>Quản lý Hồ sơ Pháp lý Due Diligence (14 nhóm chuyên sâu)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)} className="px-2 py-1 text-xs bg-slate-800 border border-slate-600 rounded text-white">
              <option value="all">Tất cả 14 nhóm ({docs.length})</option>
              {Object.entries(DD_GROUPS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button type="button" onClick={() => onChange({ ...model, legalChecklist: generateLegalChecklist(model.category, model.grade, docs) })} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded">
              <RefreshCw className="w-3.5 h-3.5" /> Đồng bộ theo loại DA
            </button>
            <button type="button" onClick={addDoc} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded">
              <Plus className="w-3.5 h-3.5" /> Thêm hồ sơ
            </button>
          </div>
        </div>

        <div className="overflow-x-auto fs-scroll">
          <table className="w-full text-[11.5px] text-left">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="px-2 py-2 w-18">Mã</th>
                <th className="px-2 py-2 w-36">Nhóm hồ sơ</th>
                <th className="px-2 py-2 min-w-[200px]">Tên hồ sơ</th>
                <th className="px-2 py-2 w-16 text-center">Bắt buộc</th>
                <th className="px-2 py-2 w-28">Số VB</th>
                <th className="px-2 py-2 min-w-[130px]">Cơ quan BH</th>
                <th className="px-2 py-2 w-28">Ngày BH</th>
                <th className="px-2 py-2 w-28">Hết hiệu lực</th>
                <th className="px-2 py-2 w-28">File đính kèm</th>
                <th className="px-2 py-2 w-26">Phụ trách</th>
                <th className="px-2 py-2 w-36">Trạng thái HS</th>
                <th className="px-2 py-2 w-28">Rủi ro</th>
                <th className="px-2 py-2 min-w-[180px]">Ghi chú &amp; Phương án XL</th>
                <th className="px-2 py-2 w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDocs.map((d) => {
                const stOpt = STATUS_OPTIONS.find((s) => s.value === d.status) ?? STATUS_OPTIONS[2];
                const riskOpt = RISK_OPTIONS.find((r) => r.value === (d.riskLevel ?? 'low')) ?? RISK_OPTIONS[0];
                return (
                  <tr key={d.id} className={d.status === 'missing' ? 'bg-rose-50/40' : 'hover:bg-slate-50'}>
                    <td className="px-2 py-1.5 font-mono font-semibold">{d.code}</td>
                    <td className="px-2 py-1.5">
                      <select value={inferGroup(d)} onChange={(e) => updateDoc(d.id, { group: e.target.value as LegalDocGroup })} className="w-full px-1 py-1 border border-slate-300 rounded bg-white text-[11px]">
                        {Object.entries(DD_GROUPS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="text" value={d.name} onChange={(e) => updateDoc(d.id, { name: e.target.value })} className="w-full px-1.5 py-1 border border-slate-200 rounded font-medium" />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <input type="checkbox" checked={d.required} onChange={(e) => updateDoc(d.id, { required: e.target.checked })} className="accent-teal-600" />
                    </td>
                    <td className="px-2 py-1.5"><input type="text" value={d.docNumber ?? ''} onChange={(e) => updateDoc(d.id, { docNumber: e.target.value })} placeholder="Số/QĐ..." className="w-full px-1.5 py-1 font-mono border border-slate-200 rounded" /></td>
                    <td className="px-2 py-1.5"><input type="text" value={d.agency} onChange={(e) => updateDoc(d.id, { agency: e.target.value })} className="w-full px-1.5 py-1 border border-slate-200 rounded" /></td>
                    <td className="px-2 py-1.5"><input type="date" value={d.issueDate ?? ''} onChange={(e) => updateDoc(d.id, { issueDate: e.target.value })} className="w-full px-1 py-1 border border-slate-200 rounded text-[10.5px]" /></td>
                    <td className="px-2 py-1.5"><input type="date" value={d.expiryDate ?? ''} onChange={(e) => updateDoc(d.id, { expiryDate: e.target.value })} className="w-full px-1 py-1 border border-slate-200 rounded text-[10.5px]" /></td>
                    <td className="px-2 py-1.5"><input type="text" placeholder="file.pdf" value={d.attachmentName ?? ''} onChange={(e) => updateDoc(d.id, { attachmentName: e.target.value })} className="w-full px-1.5 py-1 border border-slate-200 rounded text-[10.5px]" /></td>
                    <td className="px-2 py-1.5"><input type="text" placeholder="Tên PIC" value={d.owner ?? ''} onChange={(e) => updateDoc(d.id, { owner: e.target.value })} className="w-full px-1.5 py-1 border border-slate-200 rounded" /></td>
                    <td className="px-2 py-1.5">
                      <select value={d.status} onChange={(e) => updateDoc(d.id, { status: e.target.value as LegalDocStatus })} className={`w-full px-1 py-1 border rounded font-medium text-[11px] ${stOpt.cls}`}>
                        {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <select value={d.riskLevel ?? 'low'} onChange={(e) => updateDoc(d.id, { riskLevel: e.target.value as LegalRiskLevel })} className={`w-full px-1 py-1 border rounded font-medium text-[11px] ${riskOpt.cls}`}>
                        {RISK_OPTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input type="text" placeholder="Phương án xử lý..." value={d.mitigationPlan ?? d.note ?? ''} onChange={(e) => updateDoc(d.id, { mitigationPlan: e.target.value })} className="w-full px-1.5 py-1 border border-slate-200 rounded" />
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button type="button" onClick={() => removeDoc(d.id)} className="text-slate-400 hover:text-rose-600"><Trash2 className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {stats.missing > 0 && (
          <div className="px-4 py-2.5 bg-amber-50 border-t border-amber-200 text-xs text-amber-950 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Có <strong>{stats.missing}</strong> hồ sơ đang thiếu. Có thể đánh dấu bỏ chọn cột &quot;Bắt buộc&quot; đối với hồ sơ không áp dụng cho dự án này.</span>
          </div>
        )}
      </div>
    </div>
  );
}
