import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FlaskConical,
  History,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ProjectModel, SchemaBackupRecord } from '../types/fs';
import {
  compareIntegritySnapshots,
  computeIntegritySnapshot,
  CURRENT_MIGRATION_VERSION,
  CURRENT_SCHEMA_VERSION,
  LEGACY_STORAGE_KEY,
  listSchemaBackups,
  LIVE_STORAGE_KEY,
  loadV3OriginalRaw,
  loadV4OriginalRaw,
  runMigrationSelfTest,
  SANDBOX_STORAGE_KEY,
  saveSchemaBackup,
  V4_STORAGE_KEY,
} from '../utils/schemaMigration';

interface DataSafetyPanelProps {
  model: ProjectModel;
  sandboxMode: boolean;
  onToggleSandbox: (enabled: boolean) => void;
  onResetSandboxFromProd: () => void;
  onRestoreRawModel: (restored: ProjectModel, reason: string) => void;
}

export function DataSafetyPanel({
  model,
  sandboxMode,
  onToggleSandbox,
  onResetSandboxFromProd,
  onRestoreRawModel,
}: DataSafetyPanelProps) {
  const [backups, setBackups] = useState<SchemaBackupRecord[]>(() => listSchemaBackups());
  const [msg, setMsg] = useState<string>('');

  const migTests = useMemo(() => runMigrationSelfTest(model), [model]);
  const v3Original = useMemo(() => loadV3OriginalRaw(), [backups]);
  const v4Original = useMemo(() => loadV4OriginalRaw(), [backups]);
  const baselineModel = v4Original ?? v3Original;
  const baselineLabel = v4Original ? V4_STORAGE_KEY : LEGACY_STORAGE_KEY;
  const baselineVersion = v4Original ? 'v4' : 'v3';
  const diffRows = useMemo(() => {
    if (!baselineModel) return [];
    return compareIntegritySnapshots(
      computeIntegritySnapshot(baselineModel),
      computeIntegritySnapshot(model)
    );
  }, [baselineModel, model]);

  const handleManualBackup = () => {
    const rec = saveSchemaBackup(
      JSON.stringify(model),
      sandboxMode ? SANDBOX_STORAGE_KEY : LIVE_STORAGE_KEY,
      model.schemaVersion ?? CURRENT_SCHEMA_VERSION,
      sandboxMode ? 'Sao lưu thủ công Sandbox' : 'Sao lưu thủ công bản chính v5'
    );
    if (rec) {
      setBackups(listSchemaBackups());
      setMsg(`Đã tạo bản sao lưu (${(rec.byteSize / 1024).toFixed(1)} KB).`);
    }
  };

  const handleRestoreBackup = (rec: SchemaBackupRecord) => {
    try {
      const parsed = JSON.parse(rec.rawJson) as ProjectModel;
      onRestoreRawModel(parsed, `Khôi phục từ backup lúc ${new Date(rec.createdAt).toLocaleString('vi-VN')}`);
      setMsg('Đã khôi phục dữ liệu thành công.');
    } catch {
      setMsg('Không thể đọc bản sao lưu đã chọn.');
    }
  };

  const handleRollbackV3 = () => {
    if (!v3Original) {
      setMsg('Không tìm thấy bản gốc fs_vietbuild_model_v3 trong localStorage.');
      return;
    }
    onRestoreRawModel(v3Original, 'Rollback về bản gốc v3 (fs_vietbuild_model_v3)');
    setMsg('Đã rollback về dữ liệu gốc v3 và tự động giữ an toàn schema.');
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#0b1324] text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Database className="w-5 h-5 text-teal-400" />
          <div>
            <h3 className="text-sm font-bold">
              Quản lý Schema, Migration, Backup/Rollback &amp; Môi trường Sandbox
            </h3>
            <p className="text-[11px] text-slate-300">
              Schema hiện hành: <strong className="font-mono text-teal-300">v{model.schemaVersion ?? CURRENT_SCHEMA_VERSION}</strong> · Migration: <strong className="font-mono text-sky-300">{model.migrationVersion ?? CURRENT_MIGRATION_VERSION}</strong> · Khóa gốc v3 &amp; v4 được giữ nguyên chỉ-đọc.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleManualBackup}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-teal-600 hover:bg-teal-500 rounded-lg"
          >
            <Save className="w-3.5 h-3.5" /> Tạo Backup ngay
          </button>
          <button
            type="button"
            onClick={() => onToggleSandbox(!sandboxMode)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border ${
              sandboxMode
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-slate-800 text-amber-200 border-amber-500/40 hover:bg-slate-700'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            {sandboxMode ? 'Thoát Sandbox về bản chính' : 'Mở Sandbox thử nghiệm'}
          </button>
          {sandboxMode && (
            <button
              type="button"
              onClick={onResetSandboxFromProd}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 rounded-lg"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Nạp lại từ bản chính
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className="px-4 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-medium">
          {msg}
        </div>
      )}

      {/* Migration Self-Test */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-slate-900 text-white px-4 py-2.5 text-xs font-bold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Kiểm thử tự động Migration v4 → v5 (Bảo toàn dữ liệu, mét thực &amp; Idempotency)
        </div>
        <div className="divide-y divide-slate-200 text-xs">
          {migTests.map((t) => (
            <div key={t.id} className="px-4 py-3 flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  {t.passed ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
                  {t.name}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">{t.detail}</p>
              </div>
              <div className="font-mono text-[11px] text-right">
                <div>Kỳ vọng: {t.expected}</div>
                <div className={t.passed ? 'text-emerald-700 font-bold' : 'text-rose-700 font-bold'}>Thực tế: {t.actual}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Integrity comparison against real stored v4 or v3 */}
      {diffRows.length > 0 && (
        <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
          <div className="bg-indigo-900 text-white px-4 py-2.5 text-xs font-bold flex items-center justify-between gap-2">
            <span>Đối chiếu toàn vẹn: Bản gốc ({baselineLabel}) vs Bản hiện tại (v5)</span>
            <div className="flex gap-1.5">
              {v4Original && (
                <button
                  type="button"
                  onClick={() => {
                    onRestoreRawModel(v4Original, 'Rollback về bản v4 (fs_vietbuild_model_v4)');
                    setMsg('Đã rollback về dữ liệu v4 và tự động giữ an toàn schema.');
                  }}
                  className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[11px] font-semibold"
                >
                  Rollback về v4
                </button>
              )}
              {v3Original && (
                <button
                  type="button"
                  onClick={handleRollbackV3}
                  className="px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[11px] font-semibold"
                >
                  Rollback về v3 gốc
                </button>
              )}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold">Chỉ tiêu kiểm tra</th>
                  <th className="text-right px-3 py-2 font-semibold">Trước ({baselineVersion})</th>
                  <th className="text-right px-3 py-2 font-semibold">Hiện tại (v5)</th>
                  <th className="text-left px-3 py-2 font-semibold">Trạng thái</th>
                  <th className="text-left px-3 py-2 font-semibold">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {diffRows.map((d) => (
                  <tr key={d.field}>
                    <td className="px-3 py-2 font-semibold text-slate-900">{d.field}</td>
                    <td className="px-3 py-2 text-right font-mono">{d.before}</td>
                    <td className="px-3 py-2 text-right font-mono">{d.after}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          d.status === 'match'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : d.status === 'added'
                            ? 'bg-sky-50 text-sky-800 border-sky-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {d.status === 'match' ? 'Khớp' : d.status === 'added' ? 'Nâng cấp' : 'Khác (đã chỉnh)'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-600">{d.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Backup list */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        <div className="bg-slate-800 text-white px-4 py-2.5 text-xs font-bold flex items-center gap-2">
          <History className="w-4 h-4 text-sky-300" />
          Danh sách bản sao lưu Schema localStorage ({backups.length} bản)
        </div>
        {backups.length === 0 ? (
          <div className="p-4 text-xs text-slate-500">Chưa có bản sao lưu thủ công nào. Bấm "Tạo Backup ngay" để lưu điểm khôi phục trước khi chỉnh sửa lớn.</div>
        ) : (
          <div className="divide-y divide-slate-200 text-xs">
            {backups.map((b) => (
              <div key={b.id} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900">{b.reason}</div>
                  <div className="text-[10.5px] text-slate-500 font-mono">
                    {new Date(b.createdAt).toLocaleString('vi-VN')} · Schema v{b.schemaVersion} · {(b.byteSize / 1024).toFixed(1)} KB · {b.storageKey}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleRestoreBackup(b)}
                  className="px-2.5 py-1 text-xs font-semibold rounded border border-slate-300 hover:bg-slate-100"
                >
                  Khôi phục
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
