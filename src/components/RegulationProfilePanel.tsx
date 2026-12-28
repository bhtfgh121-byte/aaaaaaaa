import { AlertTriangle, BookOpen, CheckCircle2, Info, Scale } from 'lucide-react';
import { METHOD_ORIGIN_META, REGULATION_PROFILES, SIX_FINANCIAL_CONCEPTS } from '../data/regulationProfiles';
import type { RegulationFrameworkId, RegulationProfile } from '../types/fs';

interface RegulationProfilePanelProps {
  profile: RegulationProfile;
  onChangeProfile: (next: RegulationProfile) => void;
}

export function RegulationProfilePanel({ profile, onChangeProfile }: RegulationProfilePanelProps) {
  const selectFramework = (id: RegulationFrameworkId) => {
    const preset = REGULATION_PROFILES[id];
    onChangeProfile({
      ...JSON.parse(JSON.stringify(preset)),
      updatedAt: new Date().toISOString().slice(0, 10),
    });
  };

  return (
    <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
      <div className="bg-[#0b1324] text-white px-5 py-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-teal-400" />
          <div>
            <h3 className="text-sm font-bold">Bộ khung pháp lý &amp; Căn cứ áp dụng dự án (regulationProfile)</h3>
            <p className="text-[11px] text-slate-300">
              Lưu rõ phiên bản văn bản, ngày hiệu lực, phạm vi áp dụng và điều kiện chuyển tiếp cho từng dự án.
            </p>
          </div>
        </div>
        <span className="px-2 py-0.5 text-[10.5px] font-semibold rounded bg-teal-500/20 text-teal-200 border border-teal-400/30">
          Hiệu lực: {profile.effectiveDate}
        </span>
      </div>

      <div className="p-4 space-y-4">
        {/* Framework Selector */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {(Object.keys(REGULATION_PROFILES) as RegulationFrameworkId[]).map((id) => {
            const p = REGULATION_PROFILES[id];
            const active = profile.id === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectFramework(id)}
                className={`text-left p-3 rounded-lg border transition-all ${
                  active
                    ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
                    : 'border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{p.id === 'vn_2026' ? 'Khung XD 2026 (Mới)' : p.id === 'vn_2021_transitional' ? 'Chuyển tiếp 2021' : 'Nội bộ CĐT'}</span>
                  {active && <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />}
                </div>
                <p className="text-[11px] text-slate-600 mt-1 line-clamp-2">{p.scopeDescription}</p>
              </button>
            );
          })}
        </div>

        {/* Editable Transition Note */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Chế độ áp dụng / chuyển tiếp</label>
            <select
              value={profile.transitionMode}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  transitionMode: e.target.value as RegulationProfile['transitionMode'],
                  updatedAt: new Date().toISOString().slice(0, 10),
                })
              }
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
            >
              <option value="new_project">Dự án mới (theo khung văn bản hiệu lực)</option>
              <option value="transitional">Dự án chuyển tiếp (lập/phê duyệt trước 01/07/2026)</option>
              <option value="internal_only">Phân tích nội bộ / Pre-FS (không thay hồ sơ NN)</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Ghi chú phạm vi áp dụng &amp; chuyển tiếp</label>
            <input
              value={profile.transitionNote}
              onChange={(e) =>
                onChangeProfile({
                  ...profile,
                  transitionNote: e.target.value,
                  updatedAt: new Date().toISOString().slice(0, 10),
                })
              }
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
            />
          </div>
        </div>

        {/* Norm data warning for 2026 */}
        {profile.normDataWarning && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>{profile.normDataWarning}</div>
          </div>
        )}

        {/* Legal Documents Register */}
        {profile.documents.length > 0 && (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Số hiệu</th>
                  <th className="text-left px-3 py-2 font-semibold">Tên văn bản &amp; Phạm vi</th>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Hiệu lực</th>
                  <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {profile.documents.map((d) => (
                  <tr key={d.code} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {d.code}
                      {d.replaces && (
                        <div className="text-[10px] font-sans font-normal text-slate-500">Thay thế: {d.replaces}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      <div className="font-semibold text-slate-900">{d.title}</div>
                      <div className="text-[11px] text-slate-600">{d.scope}</div>
                      {d.amendedBy && <div className="text-[10.5px] text-teal-700 mt-0.5">{d.amendedBy}</div>}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">{d.effectiveDate}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          d.status === 'effective'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : d.status === 'transitional'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {d.status === 'effective' ? 'Hiệu lực' : d.status === 'transitional' ? 'Chuyển tiếp' : 'Tham chiếu'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 3 Method Origin Tags */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {Object.entries(METHOD_ORIGIN_META).map(([k, meta]) => (
            <div key={k} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 text-[11px]">
              <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold ${meta.badgeClass}`}>
                {meta.shortLabel}
              </span>
              <p className="text-slate-600 mt-1">{meta.description}</p>
            </div>
          ))}
        </div>

        {/* 6 Financial Concepts Separation Reference */}
        <details className="border border-slate-200 rounded-lg bg-slate-50/50">
          <summary className="px-3 py-2 text-xs font-bold text-slate-800 cursor-pointer flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-sky-600" />
            Bảng chuẩn hóa 6 khái niệm tài chính bắt buộc tách biệt (tránh nhầm lẫn giữa Chi phí, COGS &amp; Dòng tiền)
          </summary>
          <div className="p-3 pt-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            {SIX_FINANCIAL_CONCEPTS.map((c) => (
              <div key={c.id} className="p-2.5 rounded-md bg-white border border-slate-200 text-[11px]">
                <div className="font-bold text-slate-900 flex items-center justify-between gap-1">
                  <span>{c.title}</span>
                  <Info className="w-3 h-3 text-slate-400 shrink-0" />
                </div>
                <p className="text-slate-600 mt-0.5">{c.definition}</p>
                <div className="mt-1.5 text-[10px] text-teal-700 font-semibold">{c.stageOwner} · {c.status}</div>
              </div>
            ))}
          </div>
        </details>
      </div>
    </div>
  );
}
