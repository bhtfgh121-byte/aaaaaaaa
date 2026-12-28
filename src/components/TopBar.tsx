import {
  Camera,
  Check,
  Download,
  Menu,
  Redo2,
  RotateCcw,
  Shield,
  Undo2,
} from 'lucide-react';
import type { PeriodGranularity, ScenarioId, UserRole, WorkspaceMode } from '../types/fs';
import { USER_ROLE_LABELS } from '../utils/projectHistory';

interface TopBarProps {
  sectionTitle: string;
  granularity: PeriodGranularity;
  onChangeGranularity: (g: PeriodGranularity) => void;
  scenarioId: ScenarioId;
  onChangeScenario: (s: ScenarioId) => void;
  workspaceMode: WorkspaceMode;
  onChangeWorkspaceMode: (m: WorkspaceMode) => void;
  visibleWorkspaceModes?: WorkspaceMode[];
  userRole: UserRole;
  onChangeUserRole: (r: UserRole) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSaveSnapshot: () => void;
  lastSavedText: string;
  onOpenMobileMenu: () => void;
  onExportCsv: () => void;
  onResetModel: () => void;
}

const WORKSPACE_MODES: Array<{ id: WorkspaceMode; label: string }> = [
  { id: 'overview', label: 'Toàn cảnh' },
  { id: 'selection', label: 'Theo chọn' },
  { id: 'isolate', label: 'Cô lập' },
  { id: 'dependency', label: 'Phụ thuộc' },
  { id: 'compare', label: 'So sánh' },
  { id: 'impact', label: 'Ảnh hưởng' },
  { id: 'history', label: 'Lịch sử' },
];

const GRANULARITIES: Array<{ id: PeriodGranularity; label: string }> = [
  { id: 'day', label: 'Ngày' },
  { id: 'month', label: 'Tháng' },
  { id: 'quarter', label: 'Quý' },
  { id: 'year', label: 'Năm' },
];

const SCENARIOS: Array<{ id: ScenarioId; label: string }> = [
  { id: 'base', label: 'Cơ sở' },
  { id: 'downside', label: 'Thận trọng' },
  { id: 'upside', label: 'Lạc quan' },
  { id: 'custom', label: 'Tùy chỉnh' },
];

export function TopBar({
  sectionTitle,
  granularity,
  onChangeGranularity,
  scenarioId,
  onChangeScenario,
  workspaceMode,
  onChangeWorkspaceMode,
  visibleWorkspaceModes,
  userRole,
  onChangeUserRole,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSaveSnapshot,
  lastSavedText,
  onOpenMobileMenu,
  onExportCsv,
  onResetModel,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-20 bg-[#0f172a] text-white border-b border-slate-700/90 shadow-sm no-print">
      {/* Row 1: Title, Undo/Redo, Snapshot, Role, Export */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-5 py-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            className="lg:hidden p-1.5 -ml-1 text-slate-300 hover:text-white rounded-md hover:bg-slate-800"
            aria-label="Mở menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <h1 className="text-[15px] font-bold tracking-tight text-white truncate whitespace-nowrap">
            {sectionTitle}
          </h1>
          <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-medium rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 whitespace-nowrap">
            <Check className="w-3 h-3" /> {lastSavedText}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Undo / Redo */}
          <div className="inline-flex items-center bg-slate-800 rounded-lg p-0.5 border border-slate-700">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              title="Hoàn tác (Undo)"
              className="p-1.5 rounded-md text-slate-200 hover:bg-slate-700 disabled:opacity-35"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              title="Làm lại (Redo)"
              className="p-1.5 rounded-md text-slate-200 hover:bg-slate-700 disabled:opacity-35"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onSaveSnapshot}
            title="Lưu phiên bản (Snapshot)"
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-semibold text-teal-200 bg-slate-800 border border-teal-500/40 rounded-lg hover:bg-teal-900/50 transition-colors whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Lưu phiên bản</span>
          </button>

          {/* Role switcher */}
          <div className="hidden xl:inline-flex items-center gap-1 h-8 px-2 bg-slate-800 border border-slate-700 rounded-lg">
            <Shield className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <select
              value={userRole}
              onChange={(e) => onChangeUserRole(e.target.value as UserRole)}
              aria-label="Phân quyền người dùng"
              className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none cursor-pointer"
            >
              {Object.entries(USER_ROLE_LABELS).map(([k, v]) => (
                <option key={k} value={k} className="text-slate-900">
                  {v}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onResetModel}
            title="Khôi phục dữ liệu mẫu"
            className="inline-flex items-center gap-1 h-8 px-2.5 text-xs font-medium text-slate-200 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Đặt lại</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1 h-8 px-3 text-xs font-semibold text-white bg-gradient-to-r from-teal-600 to-sky-600 rounded-lg hover:from-teal-500 hover:to-sky-500 shadow-xs transition-all whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất Excel/CSV
          </button>
        </div>
      </div>

      {/* Row 2: Context-aware Workspace Mode Bar (only shown on tabs that support it) + Period Granularity + Scenario */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-1.5 bg-[#162136] border-t border-slate-800 text-[11.5px]">
        <div className="flex items-center gap-1 overflow-x-auto fs-scroll">
          {visibleWorkspaceModes && visibleWorkspaceModes.length > 0 ? (
            <>
              <span className="text-slate-400 font-semibold mr-1 shrink-0">Chế độ:</span>
              {WORKSPACE_MODES.filter((m) => visibleWorkspaceModes.includes(m.id)).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeWorkspaceMode(m.id)}
                  className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                    workspaceMode === m.id
                      ? 'bg-teal-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-700/70 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </>
          ) : (
            <span className="text-[11px] text-slate-400 whitespace-nowrap">
              Đồng bộ dữ liệu trực tiếp theo kỳ phân tích &amp; kịch bản
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center bg-slate-900/70 p-0.5 rounded-md border border-slate-700/70">
            {GRANULARITIES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onChangeGranularity(g.id)}
                className={`px-2 py-0.5 text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                  granularity === g.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <select
            value={scenarioId}
            onChange={(e) => onChangeScenario(e.target.value as ScenarioId)}
            aria-label="Chọn kịch bản"
            className="h-6 px-2 text-[11px] font-semibold bg-slate-900/80 border border-slate-700 rounded-md text-teal-200 focus:outline-none"
          >
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id} className="text-slate-900">
                KB: {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </header>
  );
}
