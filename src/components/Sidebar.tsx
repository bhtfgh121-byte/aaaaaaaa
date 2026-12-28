import {
  Building2,
  Calculator,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileBarChart2,
  Home,
  LayoutDashboard,
  PieChart,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';

export type FsTabId =
  | 'overview'
  | 'setup'
  | 'design'
  | 'cost'
  | 'schedule'
  | 'sales'
  | 'financial'
  | 'scenario'
  | 'reports';

interface NavItem {
  id: FsTabId;
  num?: string;
  label: string;
  sublabel: string;
  icon: ReactNode;
  stageTag?: string;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'setup',
    num: '01',
    label: 'Project Setup',
    sublabel: 'Pháp lý, DD, bản đồ, khung 2026',
    icon: <Building2 className="w-[17px] h-[17px] shrink-0" />,
  },
  {
    id: 'design',
    num: '02',
    label: 'Design & Planning',
    sublabel: 'Quy hoạch, Network, 3D, Cơ cấu SP',
    icon: <Compass className="w-[17px] h-[17px] shrink-0" />,
  },
  {
    id: 'cost',
    num: '03',
    label: 'Cost Estimation',
    sublabel: 'WBS, QTO, 3 hệ chi phí, TMĐT',
    icon: <Calculator className="w-[17px] h-[17px] shrink-0" />,
    stageTag: 'GĐ 1',
  },
  {
    id: 'schedule',
    num: '04',
    label: 'Master Schedule & Cost Allocation',
    sublabel: 'CPM, Gantt, S-Curve, Accrual & Payment',
    icon: <CalendarClock className="w-[17px] h-[17px] shrink-0" />,
    stageTag: 'Đợt B',
  },
  {
    id: 'sales',
    num: '06',
    label: 'Sales & Collection',
    sublabel: 'Doanh thu & thu tiền (giữ công thức cũ)',
    icon: <Home className="w-[17px] h-[17px] shrink-0" />,
  },
  {
    id: 'financial',
    num: '07',
    label: 'Financial Model',
    sublabel: 'P&L, vốn vay, IRR, NPV (bảo toàn)',
    icon: <PieChart className="w-[17px] h-[17px] shrink-0" />,
  },
  {
    id: 'scenario',
    num: '08',
    label: 'Scenario & Sensitivity',
    sublabel: 'Kịch bản & độ nhạy 2D',
    icon: <SlidersHorizontal className="w-[17px] h-[17px] shrink-0" />,
  },
  {
    id: 'reports',
    num: '09',
    label: 'Reports & Data Safety',
    sublabel: 'Báo cáo, Migration, Backup, Sandbox',
    icon: <FileBarChart2 className="w-[17px] h-[17px] shrink-0" />,
  },
];

interface SidebarProps {
  activeTab: FsTabId;
  onSelect: (tab: FsTabId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  projectName: string;
  projectGroup: string;
  issueCount: number;
  sandboxMode: boolean;
  regulationCode: string;
}

export function Sidebar({
  activeTab,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  projectName,
  projectGroup,
  issueCount,
  sandboxMode,
  regulationCode,
}: SidebarProps) {
  const content = (
    <div className="flex flex-col h-full bg-[#0b1324] text-slate-200 border-r border-slate-800/90 shadow-lg select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-800 bg-[#080e1c]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-400 to-sky-500 flex items-center justify-center text-slate-950 font-black text-xs shrink-0 shadow-sm">
            FS
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-[13px] font-bold tracking-tight text-white leading-tight truncate">
                REAL ESTATE FS SYSTEM
              </div>
              <div className="text-[10px] text-teal-300/90 truncate">
                {sandboxMode ? 'Môi trường Sandbox thử nghiệm' : 'Feasibility & Investment Planning'}
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
          aria-label="Đóng menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Project Summary Strip */}
      {!collapsed && (
        <div className={`px-4 py-2.5 border-b border-slate-800/70 ${sandboxMode ? 'bg-amber-950/60' : 'bg-slate-900/60'}`}>
          <div className="text-xs font-semibold text-white truncate" title={projectName}>
            {projectName}
          </div>
          <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px]">
            <span className="text-slate-300 truncate">{projectGroup} · {sandboxMode ? 'SANDBOX' : 'CHÍNH'}</span>
            {issueCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 font-mono text-[10px] shrink-0">
                {issueCount} lưu ý
              </span>
            )}
          </div>
        </div>
      )}

      {/* Executive Overview shortcut */}
      <div className="px-2.5 pt-2.5 pb-1.5 border-b border-slate-800/70">
        <button
          type="button"
          title={collapsed ? 'Tổng quan đầu tư' : undefined}
          onClick={() => {
            onSelect('overview');
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all text-left ${
            activeTab === 'overview'
              ? 'bg-slate-700 text-white shadow-xs'
              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
          } ${collapsed ? 'justify-center px-2' : ''}`}
        >
          <LayoutDashboard className="w-4 h-4 shrink-0 text-teal-400" />
          {!collapsed && (
            <span className="text-xs font-semibold truncate">Tổng quan kết quả đầu tư</span>
          )}
        </button>
      </div>

      {/* 9 Main Workflow Modules */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-0.5">
        {!collapsed && (
          <div className="px-2 pb-1 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
            Luồng nghiệp vụ FS (01 → 09)
          </div>
        )}
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              title={collapsed ? `${item.num}. ${item.label}` : undefined}
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-all text-left ${
                active
                  ? 'bg-gradient-to-r from-teal-600 to-sky-700 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <span className={active ? 'text-white' : 'text-slate-400'}>{item.icon}</span>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-[12.5px] font-semibold leading-tight truncate">
                      <span className="font-mono opacity-75 mr-1">{item.num}.</span>
                      {item.label}
                    </div>
                    {item.stageTag && (
                      <span className={`px-1 py-0.2 rounded text-[9px] font-bold shrink-0 ${active ? 'bg-white/20 text-white' : 'bg-teal-500/20 text-teal-300'}`}>
                        {item.stageTag}
                      </span>
                    )}
                  </div>
                  <div
                    className={`text-[10px] truncate mt-0.5 ${
                      active ? 'text-teal-100' : 'text-slate-400'
                    }`}
                  >
                    {item.sublabel}
                  </div>
                </div>
              )}
            </button>
          );
        })}
      </nav>

      {/* Collapse Toggle & Regulation badge */}
      <div className="hidden lg:flex items-center justify-between px-3 py-2.5 border-t border-slate-800 bg-[#080e1c]">
        {!collapsed && (
          <span className="text-[10px] text-slate-400 truncate" title={regulationCode}>
            {regulationCode}
          </span>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors ml-auto"
          title={collapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen z-30 transition-[width] duration-150 ${
          collapsed ? 'w-[68px]' : 'w-68'
        }`}
      >
        {content}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={onCloseMobile} />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-xl z-10">{content}</aside>
        </div>
      )}
    </>
  );
}
