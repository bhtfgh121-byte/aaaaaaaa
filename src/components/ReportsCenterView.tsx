import {
  Download,
  FileBarChart2,
  GitCompare,
  History,
  Printer,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  AuditLogEntry,
  FsResult,
  PeriodGranularity,
  ProjectModel,
  ProjectSnapshot,
  ScenarioId,
  ScenarioOverrides,
} from '../types/fs';
import { fmtBillion, fmtNumber } from '../utils/format';
import { downloadJsonBackup, USER_ROLE_LABELS } from '../utils/projectHistory';
import { ScenarioSensitivityView } from './ScenarioSensitivityView';

interface ReportsCenterViewProps {
  model: ProjectModel;
  allResults: Record<ScenarioId, FsResult>;
  granularity: PeriodGranularity;
  snapshots: ProjectSnapshot[];
  auditLog: AuditLogEntry[];
  onSaveSnapshot: () => void;
  onRestoreSnapshot: (snap: ProjectSnapshot) => void;
  onImportBackup: (model: ProjectModel, snapshots: ProjectSnapshot[]) => void;
  onSelectScenario: (id: ScenarioId) => void;
  onUpdateScenario: (id: ScenarioId, patch: Partial<ScenarioOverrides>) => void;
  onExportCsv: () => void;
}

export function ReportsCenterView({
  model,
  allResults,
  granularity,
  snapshots,
  auditLog,
  onSaveSnapshot,
  onRestoreSnapshot,
  onImportBackup,
  onSelectScenario,
  onUpdateScenario,
  onExportCsv,
}: ReportsCenterViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [subTab, setSubTab] = useState<'summary' | 'scenarios' | 'versions' | 'audit'>('summary');
  const [snapAId, setSnapAId] = useState<string>(snapshots[0]?.id ?? '');
  const [snapBId, setSnapBId] = useState<string>(snapshots[1]?.id ?? snapshots[0]?.id ?? '');
  const [importMsg, setImportMsg] = useState<string>('');

  const activeResult = allResults[model.activeScenarioId] ?? allResults.base;
  const snapA = snapshots.find((s) => s.id === snapAId) ?? snapshots[0];
  const snapB = snapshots.find((s) => s.id === snapBId) ?? snapshots[1] ?? snapshots[0];

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (parsed?.model?.land && Array.isArray(parsed.model.products)) {
          onImportBackup(parsed.model, Array.isArray(parsed.snapshots) ? parsed.snapshots : []);
          setImportMsg(`Đã khôi phục thành công từ ${file.name}.`);
        } else {
          setImportMsg('File backup không đúng định dạng FS VietBuild.');
        }
      } catch {
        setImportMsg('Không thể đọc file JSON.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-[#0b1324] text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2.5">
          <FileBarChart2 className="w-5 h-5 text-teal-400" />
          <div>
            <h2 className="text-sm font-bold">Trung tâm Báo cáo, Phiên bản &amp; Sao lưu dữ liệu</h2>
            <p className="text-[11px] text-slate-300">So sánh phiên bản, nhật ký thay đổi, kịch bản độ nhạy 2D, xuất PDF/Excel và backup JSON.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg">
            <Printer className="w-3.5 h-3.5" /> In / PDF
          </button>
          <button type="button" onClick={onExportCsv} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded-lg">
            <Download className="w-3.5 h-3.5" /> Xuất Excel/CSV
          </button>
          <button type="button" onClick={() => downloadJsonBackup(model, snapshots)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-sky-700 hover:bg-sky-600 rounded-lg">
            <Download className="w-3.5 h-3.5" /> Sao lưu JSON
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg">
            <Upload className="w-3.5 h-3.5" /> Khôi phục JSON
          </button>
          <input ref={fileRef} type="file" accept=".json" onChange={handleFileImport} className="hidden" />
        </div>
      </div>

      {importMsg && (
        <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium">
          {importMsg}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 no-print">
        {[
          { id: 'summary', label: 'Báo cáo tổng hợp' },
          { id: 'scenarios', label: 'Kịch bản & Độ nhạy 2D' },
          { id: 'versions', label: `Phiên bản & So sánh (${snapshots.length})` },
          { id: 'audit', label: `Nhật ký thay đổi (${auditLog.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id as typeof subTab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              subTab === t.id
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'summary' && (
        <div className="bg-white border border-slate-300 rounded-xl p-6 space-y-4 shadow-xs">
          <div className="border-b border-slate-200 pb-3">
            <div className="text-xs uppercase font-bold text-teal-700">Báo cáo Tóm tắt Dự án</div>
            <h3 className="text-xl font-bold text-slate-900 mt-0.5">{model.name}</h3>
            <div className="text-xs text-slate-600 mt-1">
              Chủ đầu tư: <strong>{model.investor}</strong> · Địa điểm: {model.location} · Nhóm dự án: <strong>{activeResult.metrics.projectGroup}</strong>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
            {[
              ['DT khu đất', `${fmtNumber(model.land.siteAreaM2)} m²`],
              ['∑ GFA nổi', `${fmtNumber(Math.round(activeResult.metrics.totalGfaM2))} m²`],
              ['Tổng DTSD / Căn', `${fmtNumber(Math.round(activeResult.metrics.totalSellableAreaM2))} m² · ${fmtNumber(activeResult.metrics.totalUnits)}`],
              ['TMĐT đầy đủ', `${fmtBillion(activeResult.metrics.fullTmdt, 1)} tỷ đ`],
              ['NPV dự án', `${fmtBillion(activeResult.metrics.projectNpv, 1)} tỷ đ`],
              ['Project IRR', activeResult.metrics.projectIrrPct !== null ? `${activeResult.metrics.projectIrrPct.toFixed(1)}%` : 'N/A'],
              ['ROE', `${activeResult.metrics.roePct.toFixed(1)}%`],
              ['Thời gian ĐT', `${activeResult.metrics.totalDurationMonths} tháng`],
            ].map(([k, v]) => (
              <div key={k} className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="font-sans text-[10.5px] text-slate-500">{k}</div>
                <div className="text-base font-bold text-slate-900 mt-0.5">{v}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'scenarios' && (
        <ScenarioSensitivityView
          model={model}
          allResults={allResults}
          granularity={granularity}
          onSelectScenario={onSelectScenario}
          onUpdateScenario={onUpdateScenario}
        />
      )}

      {subTab === 'versions' && (
        <div className="bg-white border border-slate-300 rounded-xl p-4 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
              <GitCompare className="w-4 h-4 text-teal-700" />
              <span>Quản lý &amp; So sánh 2 phiên bản dự án</span>
            </div>
            <button type="button" onClick={onSaveSnapshot} className="px-3 py-1.5 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-lg">
              + Lưu phiên bản hiện tại
            </button>
          </div>
          {snapshots.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-lg border border-dashed border-slate-300">
              Chưa có phiên bản nào được lưu. Nhấn &quot;Lưu phiên bản hiện tại&quot; để chụp mốc đối chiếu.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="block">
                  <span className="text-slate-600 font-semibold">Phiên bản A</span>
                  <select value={snapA?.id ?? ''} onChange={(e) => setSnapAId(e.target.value)} className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white">
                    {snapshots.map((s) => <option key={s.id} value={s.id}>{s.label} — {new Date(s.createdAt).toLocaleString('vi-VN')}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-slate-600 font-semibold">Phiên bản B</span>
                  <select value={snapB?.id ?? ''} onChange={(e) => setSnapBId(e.target.value)} className="mt-1 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white">
                    {snapshots.map((s) => <option key={s.id} value={s.id}>{s.label} — {new Date(s.createdAt).toLocaleString('vi-VN')}</option>)}
                  </select>
                </label>
              </div>
              {snapA && snapB && (
                <table className="w-full text-xs border border-slate-200 rounded overflow-hidden">
                  <thead className="bg-slate-800 text-white">
                    <tr>
                      <th className="px-3 py-2 text-left">Chỉ tiêu</th>
                      <th className="px-3 py-2 text-right">{snapA.label}</th>
                      <th className="px-3 py-2 text-right">{snapB.label}</th>
                      <th className="px-3 py-2 text-right">Chênh lệch (B − A)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    {[
                      ['DT khu đất (m²)', snapA.summary.siteAreaM2, snapB.summary.siteAreaM2],
                      ['Tổng GFA nổi (m²)', snapA.summary.totalGfaM2, snapB.summary.totalGfaM2],
                      ['FAR', snapA.summary.actualFar, snapB.summary.actualFar],
                      ['MĐXD đế (%)', snapA.summary.densityPct, snapB.summary.densityPct],
                      ['Số Block', snapA.summary.blockCount, snapB.summary.blockCount],
                      ['Số căn / SP', snapA.summary.totalUnits, snapB.summary.totalUnits],
                      ['TMĐT đầy đủ (tỷ)', Number(snapA.summary.fullTmdtBillion.toFixed(1)), Number(snapB.summary.fullTmdtBillion.toFixed(1))],
                      ['NPV (tỷ)', Number(snapA.summary.npvBillion.toFixed(1)), Number(snapB.summary.npvBillion.toFixed(1))],
                    ].map(([lbl, a, b]) => {
                      const diff = Number((Number(b) - Number(a)).toFixed(2));
                      return (
                        <tr key={lbl as string}>
                          <td className="px-3 py-1.5 font-sans font-medium">{lbl as string}</td>
                          <td className="px-3 py-1.5 text-right">{fmtNumber(Number(a))}</td>
                          <td className="px-3 py-1.5 text-right">{fmtNumber(Number(b))}</td>
                          <td className={`px-3 py-1.5 text-right font-bold ${diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                            {diff > 0 ? `+${fmtNumber(diff)}` : fmtNumber(diff)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <div className="space-y-1.5">
                {snapshots.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <div>
                      <strong>{s.label}</strong>{' '}
                      <span className="text-slate-500">· {new Date(s.createdAt).toLocaleString('vi-VN')} · {USER_ROLE_LABELS[s.createdByRole]}</span>
                    </div>
                    <button type="button" onClick={() => onRestoreSnapshot(s)} className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-300 rounded hover:bg-slate-100 font-semibold">
                      <RotateCcw className="w-3 h-3" /> Khôi phục bản này
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'audit' && (
        <div className="bg-white border border-slate-300 rounded-xl p-4 space-y-2 shadow-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-slate-900 mb-2">
            <History className="w-4 h-4 text-teal-700" />
            <span>Nhật ký thay đổi hệ thống</span>
          </div>
          {auditLog.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">Chưa có thao tác nào được ghi nhận.</div>
          ) : (
            <div className="overflow-x-auto max-h-96 fs-scroll border border-slate-200 rounded-lg">
              <table className="w-full text-xs">
                <thead className="bg-slate-800 text-white sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left">Thời gian</th>
                    <th className="px-3 py-2 text-left">Phân quyền</th>
                    <th className="px-3 py-2 text-left">Module</th>
                    <th className="px-3 py-2 text-left">Thao tác</th>
                    <th className="px-3 py-2 text-left">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLog.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-1.5 font-mono text-[11px] whitespace-nowrap">{new Date(l.timestamp).toLocaleString('vi-VN')}</td>
                      <td className="px-3 py-1.5">{USER_ROLE_LABELS[l.role]}</td>
                      <td className="px-3 py-1.5 font-semibold">{l.module}</td>
                      <td className="px-3 py-1.5">{l.action}</td>
                      <td className="px-3 py-1.5 text-slate-600">{l.detail}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
