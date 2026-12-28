import { FlaskConical } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScheduleCostWorkspace } from './components/schedule/ScheduleCostWorkspace';
import { CostEstimationView } from './components/CostEstimationView';
import { DataSafetyPanel } from './components/DataSafetyPanel';
import { DueDiligenceView } from './components/DueDiligenceView';
import { FinancialIntegrationPanel } from './components/FinancialIntegrationPanel';
import { FundingSalesView } from './components/FundingSalesView';
import { NetworkWorkspaceView } from './components/NetworkWorkspaceView';
import { OverviewView, type OverviewScheduleSummary } from './components/OverviewView';
import { PlanningCalculationsView } from './components/PlanningCalculationsView';
import { ProductMixDesignView } from './components/ProductMixDesignView';
import { RegulationProfilePanel } from './components/RegulationProfilePanel';
import { ReportsCenterView } from './components/ReportsCenterView';
import { ScenarioSensitivityView } from './components/ScenarioSensitivityView';
import { type FsTabId, Sidebar } from './components/Sidebar';
import { RealisticBimStudio } from './components/three/RealisticBimStudio';
import { TopBar } from './components/TopBar';
import { REGULATION_PROFILES } from './data/regulationProfiles';
import { getDefaultPhasesAndBlocks, PROJECT_TEMPLATES } from './data/vnLegalNorms';
import type {
  AuditLogEntry,
  BuildingBlockDef,
  LandAssumptions,
  PeriodGranularity,
  ProductMixItem,
  ProjectModel,
  ProjectSnapshot,
  RegulationProfile,
  ScenarioId,
  ScenarioOverrides,
  ScenePropDef,
  UserRole,
  WorkspaceMode,
} from './types/fs';
import type { FinancialIntegrationMode } from './types/financialIntegration';
import {
  computeTwoLayerCostAllocation,
  getDefaultCostAllocationConfig,
} from './utils/costAllocationEngine';
import { computeCostEstimationSummary } from './utils/costEstimationEngine';
import {
  computeCpmSchedule,
  generateDefaultMasterSchedule,
  getDefaultTimelineConfig,
} from './utils/cpmEngine';
import { runPlanningCrossChecks } from './utils/dependencyGraph';
import { downloadCsv, fmtBillion } from './utils/format';
import { calculateAllScenarios } from './utils/fsEngine';
import {
  localIntegrationPreferencesStore,
  runFinancialIntegrationAdapter,
} from './utils/fsIntegrationAdapter';
import {
  applyFootprintAreaToBlockMeters,
  ensureBlockArchitecturalParams,
  patchModelWithSyncedBlocks,
} from './utils/planningSync';
import {
  createSnapshot,
  loadAuditLog,
  loadSnapshots,
  makeAuditEntry,
  saveAuditLog,
  saveSnapshots,
} from './utils/projectHistory';
import {
  CURRENT_SCHEMA_VERSION,
  isValidProjectModel,
  LIVE_STORAGE_KEY,
  loadProductionModelSafe,
  migrateModelToV5,
  SANDBOX_STORAGE_KEY,
} from './utils/schemaMigration';

const TAB_TITLES: Record<FsTabId, string> = {
  overview: 'Tổng quan kết quả đầu tư',
  setup: '01. Project Setup — Thông tin, Pháp lý & Khung 2026',
  design: '02. Design & Planning — Quy hoạch, Network, 3D & Cơ cấu SP',
  cost: '03. Cost Estimation — WBS, QTO, 3 Hệ chi phí & TMĐT',
  schedule: '04. Master Schedule & Cost Allocation — CPM, Gantt, S-Curve, Accrual & Payment',
  sales: '06. Sales & Collection — Doanh thu & Thu tiền (giữ công thức cũ)',
  financial: '07. Financial Model — P&L, Vốn vay, IRR & NPV (bảo toàn)',
  scenario: '08. Scenario & Sensitivity — Kịch bản & Độ nhạy 2D',
  reports: '09. Reports & Data Safety — Báo cáo, Migration, Backup & Sandbox',
};

type DesignSubTab = 'planning' | 'network' | 'model3d' | 'products';
type ReportsSubTab = 'reports' | 'safety';

export default function App() {
  const initBoot = useMemo(() => loadProductionModelSafe(PROJECT_TEMPLATES[0]), []);
  const [prodModel, setProdModel] = useState<ProjectModel>(initBoot.model);
  const [sandboxMode, setSandboxMode] = useState(false);
  const [sandboxModel, setSandboxModel] = useState<ProjectModel>(() => {
    try {
      const raw = localStorage.getItem(SANDBOX_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidProjectModel(parsed)) return migrateModelToV5(parsed);
      }
    } catch {
      // Ignore read errors
    }
    return migrateModelToV5(initBoot.model);
  });

  const model = sandboxMode ? sandboxModel : prodModel;

  const [historyPast, setHistoryPast] = useState<ProjectModel[]>([]);
  const [historyFuture, setHistoryFuture] = useState<ProjectModel[]>([]);
  const [snapshots, setSnapshots] = useState<ProjectSnapshot[]>(() => loadSnapshots());
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>(() => {
    const existing = loadAuditLog();
    if (initBoot.migratedFromV4 || initBoot.migratedFromV3) {
      const fromVer = initBoot.migratedFromV4 ? 'v4' : 'v3';
      return [
        makeAuditEntry(
          'admin',
          'Migration',
          `${fromVer} → v5`,
          initBoot.backupCreated
            ? `Đã tự động sao lưu ${fromVer} và nâng cấp an toàn sang schema v5 (Đợt A 3D mét thực).`
            : `Đã nâng cấp sang schema v5 (Đợt A 3D mét thực, khóa gốc ${fromVer} được giữ nguyên).`
        ),
        ...existing,
      ].slice(0, 120);
    }
    return existing;
  });

  const [activeTab, setActiveTab] = useState<FsTabId>('overview');
  const [designSubTab, setDesignSubTab] = useState<DesignSubTab>('planning');
  const [reportsSubTab, setReportsSubTab] = useState<ReportsSubTab>('reports');
  const [granularity, setGranularity] = useState<PeriodGranularity>('quarter');
  const [finMode, setFinMode] = useState<FinancialIntegrationMode>(() =>
    localIntegrationPreferencesStore.getMode(initBoot.model.id)
  );
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('overview');
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>('site');
  const [userRole, setUserRole] = useState<UserRole>('admin');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lastSavedText, setLastSavedText] = useState(
    initBoot.migratedFromV4
      ? 'Đã sao lưu v4 & nâng cấp v5'
      : initBoot.migratedFromV3
      ? 'Đã sao lưu v3 & nâng cấp v5'
      : `Schema v${CURRENT_SCHEMA_VERSION}`
  );
  const lastLogRef = useRef<number>(0);

  // Auto-save production model into v5 key (NEVER overwriting original v3 or v4 keys!)
  useEffect(() => {
    try {
      localStorage.setItem(LIVE_STORAGE_KEY, JSON.stringify(prodModel));
      if (!sandboxMode) {
        setLastSavedText(
          `Lưu v5 · ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
        );
      }
    } catch {
      // Ignore quota errors
    }
  }, [prodModel, sandboxMode]);

  useEffect(() => {
    try {
      localStorage.setItem(SANDBOX_STORAGE_KEY, JSON.stringify(sandboxModel));
      if (sandboxMode) {
        setLastSavedText(
          `Sandbox · ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
        );
      }
    } catch {
      // Ignore quota errors
    }
  }, [sandboxModel, sandboxMode]);

  useEffect(() => {
    saveSnapshots(snapshots);
  }, [snapshots]);

  useEffect(() => {
    saveAuditLog(auditLog);
  }, [auditLog]);

  useEffect(() => {
    setFinMode(localIntegrationPreferencesStore.getMode(model.id));
  }, [model.id]);

  const appendAudit = useCallback(
    (module: string, action: string, detail: string) => {
      const now = Date.now();
      if (now - lastLogRef.current < 800 && action === 'Cập nhật') return;
      lastLogRef.current = now;
      setAuditLog((prev) =>
        [makeAuditEntry(userRole, sandboxMode ? `[SB] ${module}` : module, action, detail), ...prev].slice(0, 120)
      );
    },
    [userRole, sandboxMode]
  );

  // Tracked state setter routing cleanly to either Sandbox or Production v4
  const setModel = useCallback(
    (updater: ProjectModel | ((prev: ProjectModel) => ProjectModel), logModule?: string, logDetail?: string) => {
      const setter = sandboxMode ? setSandboxModel : setProdModel;
      setter((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        setHistoryPast((p) => [...p.slice(-29), prev]);
        setHistoryFuture([]);
        if (logModule) {
          appendAudit(logModule, 'Cập nhật', logDetail ?? 'Thay đổi thông số dự án');
        }
        return next;
      });
    },
    [appendAudit, sandboxMode]
  );

  const handleToggleSandbox = (enabled: boolean) => {
    if (enabled) {
      setSandboxModel(migrateModelToV5(prodModel));
      appendAudit('Sandbox', 'Bật thử nghiệm', 'Nhân bản dữ liệu chính sang môi trường Sandbox độc lập');
    } else {
      appendAudit('Sandbox', 'Thoát thử nghiệm', 'Quay về môi trường dữ liệu chính (v5)');
    }
    setHistoryPast([]);
    setHistoryFuture([]);
    setSandboxMode(enabled);
  };

  const handleResetSandboxFromProd = () => {
    setSandboxModel(migrateModelToV5(prodModel));
    appendAudit('Sandbox', 'Làm mới Sandbox', 'Nạp lại dữ liệu mới nhất từ bản chính v5');
  };

  const handleUndo = () => {
    const setter = sandboxMode ? setSandboxModel : setProdModel;
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((fut) => [model, ...fut.slice(0, 29)]);
      setter(previous);
      appendAudit('Hệ thống', 'Hoàn tác (Undo)', 'Quay lại trạng thái trước đó');
      return past.slice(0, -1);
    });
  };

  const handleRedo = () => {
    const setter = sandboxMode ? setSandboxModel : setProdModel;
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setHistoryPast((past) => [...past.slice(-29), model]);
      setter(next);
      appendAudit('Hệ thống', 'Làm lại (Redo)', 'Áp dụng lại thao tác vừa hoàn tác');
      return fut.slice(1);
    });
  };

  const allResults = useMemo(() => calculateAllScenarios(model, granularity), [model, granularity]);
  const activeResult = allResults[model.activeScenarioId] ?? allResults.base;

  const { phases: activePhases, blocks: rawBlocks } = useMemo(
    () => getDefaultPhasesAndBlocks(model),
    [model]
  );
  const activeBlocks = useMemo(
    () => ensureBlockArchitecturalParams(rawBlocks, model.land),
    [rawBlocks, model.land]
  );

  // Shared live Module 04 CPM + Module 07 C1 integration so Overview always mirrors the active source of truth
  const sharedCpmData = useMemo(() => {
    const needCpm = activeTab === 'financial' || activeTab === 'overview';
    if (!needCpm) return null;
    const tc = model.timelineConfig ?? getDefaultTimelineConfig(model);
    const tasks =
      model.masterTasks && model.masterTasks.length > 0
        ? model.masterTasks
        : generateDefaultMasterSchedule(model, tc);
    const cpm = computeCpmSchedule(tasks, tc);
    return { tasks, cpm };
  }, [activeTab, model]);

  const c1Integration = useMemo(() => {
    const needC1 = activeTab === 'financial' || (activeTab === 'overview' && finMode === 'integrated');
    if (!needC1 || !sharedCpmData) return null;
    const allocCfg = model.costAllocationConfig ?? getDefaultCostAllocationConfig();
    const allocGran: 'month' | 'quarter' | 'year' =
      granularity === 'year' ? 'year' : granularity === 'month' ? 'month' : 'quarter';
    const allocation = computeTwoLayerCostAllocation(
      activeResult,
      sharedCpmData.cpm,
      sharedCpmData.tasks,
      allocCfg,
      allocGran
    );
    return runFinancialIntegrationAdapter(model, activeResult, sharedCpmData.cpm, allocation, finMode);
  }, [activeTab, finMode, sharedCpmData, model, granularity, activeResult]);

  const overviewScheduleSummary: OverviewScheduleSummary | null = useMemo(() => {
    if (activeTab !== 'overview' || !sharedCpmData) return null;
    const { cpm } = sharedCpmData;
    const leafTasks = cpm.computedTasks.filter((c) => !c.isSummary);
    const topGroups = cpm.computedTasks
      .filter((c) => c.isSummary && c.task.level === 1)
      .map((g) => ({
        id: g.task.id,
        name: g.task.name,
        startDate: g.esDate,
        finishDate: g.efDate,
        durationDays: g.durationDays,
        progressPct: g.effectiveProgressPct,
      }));
    return {
      projectStartDate: cpm.projectStartDate,
      projectFinishDate: cpm.projectFinishDate,
      taskCount: leafTasks.filter((c) => !c.isMilestone).length,
      milestoneCount: leafTasks.filter((c) => c.isMilestone).length,
      criticalCount: leafTasks.filter((c) => c.isCritical).length,
      conflictCount: cpm.constraintConflicts.length,
      topGroups,
    };
  }, [activeTab, sharedCpmData]);

  const overviewQtoSummary = useMemo(() => {
    if (activeTab !== 'overview' || !model.qtoItems || model.qtoItems.length === 0) return null;
    const s = computeCostEstimationSummary(model, activeBlocks);
    return {
      lineCount: s.evaluatedLines.length,
      totalWithVatBillion: s.totalConfirmedWithVat,
      pendingCount: s.pendingCount,
    };
  }, [activeTab, model, activeBlocks]);

  const handleChangeFinMode = useCallback(
    (next: FinancialIntegrationMode) => {
      localIntegrationPreferencesStore.setMode(model.id, next);
      setFinMode(next);
      appendAudit(
        'Financial Model',
        'Chế độ tích hợp C1',
        next === 'integrated'
          ? 'Chuyển sang Integrated (nguồn Payment từ Module 04 → Module 07)'
          : 'Chuyển sang Legacy (giữ nguyên Financial Model gốc)'
      );
    },
    [model.id, appendAudit]
  );

  const visibleWorkspaceModes: WorkspaceMode[] | undefined =
    activeTab === 'design' && designSubTab === 'network'
      ? ['overview', 'selection', 'isolate', 'dependency', 'compare', 'impact', 'history']
      : activeTab === 'design' && designSubTab === 'model3d'
      ? ['overview', 'isolate']
      : undefined;

  const issueCount = useMemo(() => {
    const ccs = runPlanningCrossChecks(model, activeBlocks, activeResult);
    return ccs.filter((c) => c.status === 'error' || c.status === 'warn').length;
  }, [model, activeBlocks, activeResult]);

  const activeRegulation = model.regulationProfile ?? REGULATION_PROFILES.vn_2026;

  // Unified synced mutators shared across Network, 3D, Planning & Products
  const handleUpdateLand = (patch: Partial<LandAssumptions>) => {
    setModel((prev) => ({ ...prev, land: { ...prev.land, ...patch } }), 'Quy hoạch', 'Cập nhật thông số khu đất');
  };

  const handleUpdateBlock = (id: string, patch: Partial<BuildingBlockDef>) => {
    const nextBlocks = activeBlocks.map((b) => {
      if (b.id !== id) return b;
      let merged: BuildingBlockDef = { ...b, ...patch };
      // Two-way sync: if user edited area (m²) directly in Planning table without lengthM/widthM,
      // convert that area into proportional real meters so 3D viewport updates accurately!
      if (patch.podiumAreaM2 !== undefined && patch.podiumLengthM === undefined && patch.podiumWidthM === undefined) {
        merged = { ...merged, ...applyFootprintAreaToBlockMeters(merged, patch.podiumAreaM2, 'podium') };
      }
      if (patch.towerAreaM2 !== undefined && patch.lengthM === undefined && patch.widthM === undefined) {
        merged = { ...merged, ...applyFootprintAreaToBlockMeters(merged, patch.towerAreaM2, 'tower') };
      }
      return merged;
    });
    setModel(
      (prev) => ({ ...prev, ...patchModelWithSyncedBlocks(prev, nextBlocks, activePhases) }),
      'Block 3D',
      `Cập nhật thuộc tính Block ${nextBlocks.find((b) => b.id === id)?.name ?? id}`
    );
  };

  const handleAddBlockFromPreset = (preset: Partial<BuildingBlockDef>) => {
    const ph = activePhases[0];
    const idx = activeBlocks.length + 1;
    const newBlock: BuildingBlockDef = {
      id: preset.id ?? `blk-${Date.now()}`,
      name: preset.name ?? `Block ${idx}`,
      phaseId: preset.phaseId ?? ph?.id ?? 'cp-1',
      startMonth: preset.startMonth ?? ph?.startMonth ?? 0,
      durationMonths: preset.durationMonths ?? ph?.durationMonths ?? 20,
      rotationDeg: preset.rotationDeg ?? 0,
      shapeType: preset.shapeType ?? 'podium_tower',
      offsetX: 0,
      offsetZ: 0,
      widthScale: 0.9,
      depthScale: 0.9,
      podiumFloors: preset.podiumFloors ?? 0,
      floorsAbove: preset.floorsAbove ?? 12,
      floorsBasement: preset.floorsBasement ?? 1,
      podiumFloorHeightM: preset.podiumFloorHeightM ?? (model.land.podiumFloorHeightM || 4.5),
      floorHeightM: preset.floorHeightM ?? (model.land.floorHeightM || 3.3),
      facadeColor: preset.facadeColor ?? '#0284c7',
      buildingArchetype: preset.buildingArchetype ?? 'apt_highrise',
      lengthM: preset.lengthM ?? 24,
      widthM: preset.widthM ?? 16,
      podiumLengthM: preset.podiumLengthM ?? preset.lengthM ?? 24,
      podiumWidthM: preset.podiumWidthM ?? preset.widthM ?? 16,
      posXM: preset.posXM ?? 0,
      posZM: preset.posZM ?? 0,
      archStyle: preset.archStyle ?? 'modern_glass',
      roofStyle: preset.roofStyle ?? 'flat_garden',
      hasBalconies: preset.hasBalconies ?? true,
      hasSunLouvers: preset.hasSunLouvers ?? true,
      hasGrandLobby: preset.hasGrandLobby ?? true,
      linkedProductId: preset.linkedProductId ?? model.products[0]?.id,
      glbAssetId: preset.glbAssetId,
      glbFileName: preset.glbFileName,
      glbScaleMultiplier: preset.glbScaleMultiplier,
      footprintPoly: preset.footprintPoly?.map((p) => ({ ...p })),
      footprintHoles: preset.footprintHoles?.map((h) => h.map((p) => ({ ...p }))),
      towerPoly: preset.towerPoly?.map((p) => ({ ...p })),
      towerHoles: preset.towerHoles?.map((h) => h.map((p) => ({ ...p }))),
      towerOffsetXM: preset.towerOffsetXM,
      towerOffsetZM: preset.towerOffsetZM,
      twinTowerPoly: preset.twinTowerPoly?.map((p) => ({ ...p })),
      twinTowerFloors: preset.twinTowerFloors,
      tierSteps: preset.tierSteps?.map((s) => ({ ...s })),
    };
    const nextBlocks = [...activeBlocks, newBlock];
    setModel(
      (prev) => ({ ...prev, ...patchModelWithSyncedBlocks(prev, nextBlocks, activePhases) }),
      'Block 3D',
      `Thêm mới ${newBlock.name} (${newBlock.buildingArchetype})`
    );
  };

  const handleCommitBlocks = (nextBlocks: BuildingBlockDef[], label?: string) => {
    setModel(
      (prev) => ({ ...prev, ...patchModelWithSyncedBlocks(prev, nextBlocks, activePhases) }),
      'Massing 2D/3D',
      label ?? 'Cập nhật hình khối quy hoạch'
    );
  };

  const handleDuplicateBlock = (id: string) => {
    const src = activeBlocks.find((b) => b.id === id);
    if (!src) return;
    const copyId = `blk-${Date.now()}`;
    const copy: BuildingBlockDef = {
      ...src,
      id: copyId,
      name: `${src.name} (Copy)`,
      posXM: Number(((src.posXM ?? 0) + Math.max(12, (src.lengthM ?? 20) + 8)).toFixed(1)),
      footprintPoly: src.footprintPoly?.map((p) => ({ ...p })),
      footprintHoles: src.footprintHoles?.map((h) => h.map((p) => ({ ...p }))),
      towerPoly: src.towerPoly?.map((p) => ({ ...p })),
      towerHoles: src.towerHoles?.map((h) => h.map((p) => ({ ...p }))),
      twinTowerPoly: src.twinTowerPoly?.map((p) => ({ ...p })),
      tierSteps: src.tierSteps?.map((s) => ({ ...s })),
    };
    const nextBlocks = [...activeBlocks, copy];
    setModel(
      (prev) => ({ ...prev, ...patchModelWithSyncedBlocks(prev, nextBlocks, activePhases) }),
      'Block 3D',
      `Nhân bản ${src.name} → ${copy.name}`
    );
    setSelectedEntityId(`block:${copyId}`);
  };

  const handleUpdateSceneProps = (nextProps: ScenePropDef[]) => {
    setModel(
      (prev) => ({ ...prev, sceneProps: nextProps }),
      'Cảnh quan 3D',
      `Cập nhật hạng mục cảnh quan (${nextProps.length} đối tượng)`
    );
  };

  const handleReplaceBlocks = (nextBlocks: BuildingBlockDef[]) => {
    setModel(
      (prev) => ({ ...prev, ...patchModelWithSyncedBlocks(prev, nextBlocks, activePhases) }),
      'Quy hoạch',
      'Co giãn đồng bộ MĐXD các Block'
    );
  };

  const handleAddBlock = () => {
    const idx = activeBlocks.length + 1;
    handleAddBlockFromPreset({
      name: `Block ${String.fromCharCode(64 + ((idx - 1) % 26) + 1)}${idx > 26 ? idx : ''}`,
      posXM: (idx % 2 === 0 ? 1 : -1) * Math.min(32, 14 + idx * 4),
      posZM: ((idx % 3) - 1) * 14,
      podiumFloors: Math.min(3, model.land.podiumFloors ?? 2),
      floorsAbove: Math.max(4, model.land.floorsAbove),
      floorsBasement: model.land.floorsBasement,
      lengthM: 28,
      widthM: 18,
      podiumLengthM: 34,
      podiumWidthM: 24,
    });
  };

  const handleRemoveBlock = (id: string) => {
    if (activeBlocks.length <= 1) return;
    const removed = activeBlocks.find((b) => b.id === id);
    const nextBlocks = activeBlocks.filter((b) => b.id !== id);
    setModel(
      (prev) => ({ ...prev, ...patchModelWithSyncedBlocks(prev, nextBlocks, activePhases) }),
      'Block 3D',
      `Xóa ${removed?.name ?? id}`
    );
  };

  const handleUpdateProduct = (id: string, patch: Partial<ProductMixItem>) => {
    setModel(
      (prev) => ({
        ...prev,
        products: prev.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
      }),
      'Cơ cấu SP',
      'Cập nhật thông số sản phẩm'
    );
  };

  const handleSyncProductsFromBlockGfa = () => {
    const totalBlockGfa = Math.max(100, activeResult.metrics.totalGfaM2 || model.land.siteAreaM2 * model.land.far);
    const pctSum = model.products.reduce((s, p) => s + Math.max(0, p.allocationPct || 0), 0);
    setModel(
      (prev) => ({
        ...prev,
        products: prev.products.map((p) => {
          const share = pctSum > 0 ? Math.max(0, p.allocationPct || 0) / pctSum : 1 / Math.max(1, prev.products.length);
          return {
            ...p,
            allocationPct: Number((share * 100).toFixed(1)),
            areaM2: Math.round(totalBlockGfa * share),
          };
        }),
      }),
      'Đồng bộ',
      `Đồng bộ ∑ GFA Block (${Math.round(totalBlockGfa).toLocaleString('vi-VN')} m²) sang Cơ cấu SP`
    );
  };

  const handleSaveSnapshot = () => {
    const label = `Phiên bản v${snapshots.length + 1}${sandboxMode ? ' (SB)' : ''}`;
    const snap = createSnapshot(model, activeResult, label, userRole);
    setSnapshots((prev) => [snap, ...prev].slice(0, 20));
    appendAudit('Phiên bản', 'Lưu Snapshot', `Đã lưu ${label}`);
  };

  const handleRestoreSnapshot = (snap: ProjectSnapshot) => {
    setModel(migrateModelToV5(snap.model), 'Phiên bản', `Khôi phục ${snap.label}`);
  };

  const handleImportBackup = (nextModel: ProjectModel, nextSnaps: ProjectSnapshot[]) => {
    setModel(migrateModelToV5(nextModel), 'Sao lưu', 'Khôi phục dự án từ file JSON (qua migrate v5)');
    if (nextSnaps.length > 0) setSnapshots(nextSnaps);
  };

  const handleUpdateScenario = (id: ScenarioId, patch: Partial<ScenarioOverrides>) => {
    setModel(
      (prev) => ({
        ...prev,
        scenarios: { ...prev.scenarios, [id]: { ...prev.scenarios[id], ...patch } },
      }),
      'Kịch bản',
      `Cập nhật kịch bản ${id}`
    );
  };

  const handleSelectScenario = (id: ScenarioId) => {
    setModel((prev) => ({ ...prev, activeScenarioId: id }));
  };

  const handleLoadTemplate = (template: ProjectModel) => {
    setModel(migrateModelToV5(template), 'Mẫu dự án', `Nạp mẫu ${template.name}`);
  };

  const handleReset = () => {
    const baseTpl = PROJECT_TEMPLATES.find((t) => t.id === model.id) ?? PROJECT_TEMPLATES[0];
    setModel(migrateModelToV5(baseTpl), 'Hệ thống', 'Đặt lại dữ liệu mẫu');
  };

  const handleUpdateRegulation = (next: RegulationProfile) => {
    setModel((prev) => ({ ...prev, regulationProfile: next }), 'Pháp lý', `Đổi khung pháp lý: ${next.id}`);
  };

  const handleExportCsv = () => {
    const { periods, costRows, costMatrixByItem, metrics } = activeResult;
    const headers = ['Mã / Chỉ tiêu', 'Nội dung', 'Tổng cộng (tỷ)', ...periods.map((p) => p.label)];
    const rows: Array<Array<string | number>> = [];
    for (const r of costRows) {
      const arr = costMatrixByItem[r.item.id] ?? [];
      rows.push([r.item.code, r.item.name, Number(r.baseWithVat.toFixed(2)), ...arr.map((v) => Number(v.toFixed(2)))]);
    }
    rows.push(['KPI', 'TMĐT đầy đủ (tỷ đ)', fmtBillion(metrics.fullTmdt, 2)]);
    rows.push(['KPI', 'NPV Dự án (tỷ đ)', fmtBillion(metrics.projectNpv, 2)]);
    rows.push(['KPI', 'Project IRR (%)', metrics.projectIrrPct !== null ? metrics.projectIrrPct.toFixed(2) : '']);
    rows.push(['KPI', 'Equity IRR (%)', metrics.equityIrrPct !== null ? metrics.equityIrrPct.toFixed(2) : '']);
    rows.push(['KPI', 'ROE (%)', metrics.roePct.toFixed(2)]);
    const safeName = model.name.replace(/[^a-zA-Z0-9\u00C0-\u1EF9]+/g, '_').slice(0, 40);
    downloadCsv(`FS_${safeName}_${granularity}.csv`, headers, rows);
  };

  return (
    <div className="min-h-screen flex studio-canvas text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        projectName={model.name}
        projectGroup={activeResult.metrics.projectGroup}
        issueCount={issueCount}
        sandboxMode={sandboxMode}
        regulationCode={activeRegulation.id === 'vn_2026' ? 'Luật XD 2025 · NĐ 206/2026' : activeRegulation.id === 'vn_2021_transitional' ? 'Chuyển tiếp NĐ 10/2021' : 'Khung nội bộ CĐT'}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          sectionTitle={TAB_TITLES[activeTab]}
          granularity={granularity}
          onChangeGranularity={setGranularity}
          scenarioId={model.activeScenarioId}
          onChangeScenario={handleSelectScenario}
          workspaceMode={workspaceMode}
          onChangeWorkspaceMode={setWorkspaceMode}
          visibleWorkspaceModes={visibleWorkspaceModes}
          userRole={userRole}
          onChangeUserRole={setUserRole}
          canUndo={historyPast.length > 0}
          canRedo={historyFuture.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSaveSnapshot={handleSaveSnapshot}
          lastSavedText={lastSavedText}
          onOpenMobileMenu={() => setMobileOpen(true)}
          onExportCsv={handleExportCsv}
          onResetModel={handleReset}
        />

        {sandboxMode && (
          <div className="bg-amber-400 text-slate-950 px-5 py-1.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 no-print">
            <span className="inline-flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4" />
              ĐANG Ở CHẾ ĐỘ SANDBOX THỬ NGHIỆM — Mọi thay đổi chỉ lưu vào bộ nhớ nháp độc lập, không ảnh hưởng dữ liệu chính.
            </span>
            <button
              type="button"
              onClick={() => handleToggleSandbox(false)}
              className="px-2.5 py-0.5 rounded bg-slate-950 text-white text-[11px] hover:bg-slate-800"
            >
              Thoát Sandbox
            </button>
          </div>
        )}

        <main className="flex-1 px-4 sm:px-6 py-5 max-w-[1620px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              model={model}
              result={finMode === 'integrated' && c1Integration ? c1Integration.activeResult : activeResult}
              allResults={allResults}
              finMode={finMode}
              scheduleSummary={overviewScheduleSummary}
              qtoSummary={overviewQtoSummary}
              onNavigate={setActiveTab}
            />
          )}

          {/* 01. PROJECT SETUP */}
          {activeTab === 'setup' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 shadow-xs">
                <div>
                  <div className="text-xs font-bold text-slate-900">Chọn mẫu dự án khởi tạo</div>
                  <div className="text-[11px] text-slate-500">
                    Nạp nhanh bộ dữ liệu mẫu để kiểm thử hoặc bắt đầu dự án mới.
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {PROJECT_TEMPLATES.map((tpl) => {
                    const active = model.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleLoadTemplate(tpl)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-teal-600 text-white border-teal-700'
                            : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {tpl.category === 'civil'
                          ? 'Chung cư'
                          : tpl.category === 'infrastructure'
                          ? 'KĐT thấp tầng'
                          : 'Nhà xưởng KCN'}
                      </button>
                    );
                  })}
                </div>
              </div>
              <RegulationProfilePanel profile={activeRegulation} onChangeProfile={handleUpdateRegulation} />
              <DueDiligenceView
                model={model}
                result={activeResult}
                onChange={(next) => setModel(next, 'Project Setup', 'Cập nhật hồ sơ pháp lý / bản đồ')}
              />
            </div>
          )}

          {/* 02. DESIGN & PLANNING */}
          {activeTab === 'design' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-xl border border-slate-300 shadow-xs no-print">
                {[
                  { id: 'planning', label: 'Quy hoạch & Chỉ tiêu (10 bảng + Kiểm tra chéo)' },
                  { id: 'network', label: 'Network (Liên kết phụ thuộc)' },
                  { id: 'model3d', label: 'Mô hình 3D Kiến trúc BIM' },
                  { id: 'products', label: 'Cơ cấu sản phẩm (Thuần Thiết kế)' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDesignSubTab(t.id as DesignSubTab)}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      designSubTab === t.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {designSubTab === 'planning' && (
                <PlanningCalculationsView
                  model={model}
                  result={activeResult}
                  selectedEntityId={selectedEntityId}
                  onSelectEntity={setSelectedEntityId}
                  onUpdateLand={handleUpdateLand}
                  onUpdateBlock={handleUpdateBlock}
                  onAddBlock={handleAddBlock}
                  onRemoveBlock={handleRemoveBlock}
                  onReplaceBlocks={handleReplaceBlocks}
                />
              )}
              {designSubTab === 'network' && (
                <NetworkWorkspaceView
                  model={model}
                  result={activeResult}
                  workspaceMode={workspaceMode}
                  selectedEntityId={selectedEntityId}
                  onSelectEntity={setSelectedEntityId}
                  onUpdateLand={handleUpdateLand}
                  onUpdateBlock={handleUpdateBlock}
                  onAddBlock={handleAddBlock}
                  onRemoveBlock={handleRemoveBlock}
                  onUpdateProduct={handleUpdateProduct}
                  onSyncProductsFromBlockGfa={handleSyncProductsFromBlockGfa}
                  auditLog={auditLog}
                />
              )}
              {designSubTab === 'model3d' && (
                <RealisticBimStudio
                  model={model}
                  workspaceMode={workspaceMode}
                  selectedEntityId={selectedEntityId}
                  onSelectEntity={setSelectedEntityId}
                  onUpdateBlock={handleUpdateBlock}
                  onCommitBlocks={handleCommitBlocks}
                  onAddBlockFromPreset={handleAddBlockFromPreset}
                  onDuplicateBlock={handleDuplicateBlock}
                  onRemoveBlock={handleRemoveBlock}
                  onUpdateSceneProps={handleUpdateSceneProps}
                  onUpdateLand={handleUpdateLand}
                />
              )}
              {designSubTab === 'products' && (
                <ProductMixDesignView
                  model={model}
                  selectedEntityId={selectedEntityId}
                  onSelectEntity={setSelectedEntityId}
                  onChangeProducts={(products) =>
                    setModel((prev) => ({ ...prev, products }), 'Cơ cấu SP', 'Cập nhật danh mục sản phẩm thiết kế')
                  }
                />
              )}
            </div>
          )}

          {/* 03. COST ESTIMATION (STAGE 1 UPGRADE + LEGACY TMDT PRESERVED) */}
          {activeTab === 'cost' && (
            <CostEstimationView
              model={model}
              legacyResult={activeResult}
              onChange={(next, detail) => setModel(next, 'Cost Estimation', detail ?? 'Cập nhật WBS/QTO')}
            />
          )}

          {/* 04. MASTER SCHEDULE & COST ALLOCATION (UNIFIED ĐỢT B WORKSPACE) */}
          {activeTab === 'schedule' && (
            <ScheduleCostWorkspace
              model={model}
              result={activeResult}
              granularity={granularity}
              onChangeGranularity={setGranularity}
              onChangeModel={(next, detail) =>
                setModel(next, 'Master Schedule & Cost Allocation', detail ?? 'Cập nhật tiến độ / phân bổ')
              }
            />
          )}

          {/* 06. SALES & COLLECTION (PRESERVED — WAITING FOR STAGE 4) */}
          {activeTab === 'sales' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950">
                <strong>Bảo toàn công thức hiện hữu:</strong> Chức năng Doanh thu, Định giá &amp; Thu tiền khách hàng được giữ nguyên đầy đủ. Tách riêng màn hình Sales Revenue vs Cash Collection theo đường cong hấp thụ sẽ thực hiện ở giai đoạn sau.
              </div>
              <FundingSalesView
                model={model}
                result={activeResult}
                onChange={(n) => setModel(n, 'Sales & Collection', 'Cập nhật doanh thu / thu tiền')}
              />
            </div>
          )}

          {/* 07. FINANCIAL MODEL (C1: LEGACY PRESERVED + INTEGRATED PAYMENT BRIDGE) */}
          {activeTab === 'financial' && (
            <div className="space-y-3">
              {c1Integration && (
                <FinancialIntegrationPanel
                  integration={c1Integration}
                  mode={finMode}
                  onChangeMode={handleChangeFinMode}
                />
              )}
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                {finMode === 'integrated' ? (
                  <>
                    <strong>Đang chạy chế độ C1 Integrated:</strong> Dòng tiền chi ra trong bảng &amp; biểu đồ bên dưới lấy trực tiếp từ <strong>Payment (Module 04)</strong> + dự phòng G_DP1/G_DP2 và chạy lại toàn bộ vòng lặp vốn vay, lãi vay IDC, thuế TNDN, TIP/EPV, IRR/NPV/DSCR. Chọn lại <strong>Legacy</strong> bất kỳ lúc nào để đối chiếu với mô hình gốc.
                  </>
                ) : (
                  <>
                    <strong>Đang chạy chế độ Legacy (Bảo toàn 100%):</strong> Toàn bộ công thức nguồn vốn 9 tổ hợp, lãi vay IDC, thuế TNDN, P&amp;L, dòng tiền TIP/EPV, IRR/Equity IRR/NPV gốc được giữ nguyên không đổi. Bật <strong>Integrated (C1)</strong> ở trên để dùng Payment từ Module 04.
                  </>
                )}
              </div>
              <FundingSalesView
                model={model}
                result={c1Integration ? c1Integration.activeResult : activeResult}
                onChange={(n) => setModel(n, 'Financial Model', 'Cập nhật nguồn vốn & dòng tiền')}
              />
            </div>
          )}

          {/* 08. SCENARIO & SENSITIVITY */}
          {activeTab === 'scenario' && (
            <ScenarioSensitivityView
              model={model}
              allResults={allResults}
              granularity={granularity}
              onSelectScenario={handleSelectScenario}
              onUpdateScenario={handleUpdateScenario}
            />
          )}

          {/* 09. REPORTS & DATA SAFETY */}
          {activeTab === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5 bg-white p-2 rounded-xl border border-slate-300 shadow-xs no-print">
                <button
                  type="button"
                  onClick={() => setReportsSubTab('reports')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    reportsSubTab === 'reports' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Báo cáo, Phiên bản &amp; Sao lưu JSON
                </button>
                <button
                  type="button"
                  onClick={() => setReportsSubTab('safety')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                    reportsSubTab === 'safety' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Migration v4→v5, Backup/Rollback &amp; Sandbox
                </button>
              </div>

              {reportsSubTab === 'reports' ? (
                <ReportsCenterView
                  model={model}
                  allResults={allResults}
                  granularity={granularity}
                  snapshots={snapshots}
                  auditLog={auditLog}
                  onSaveSnapshot={handleSaveSnapshot}
                  onRestoreSnapshot={handleRestoreSnapshot}
                  onImportBackup={handleImportBackup}
                  onSelectScenario={handleSelectScenario}
                  onUpdateScenario={handleUpdateScenario}
                  onExportCsv={handleExportCsv}
                />
              ) : (
                <DataSafetyPanel
                  model={model}
                  sandboxMode={sandboxMode}
                  onToggleSandbox={handleToggleSandbox}
                  onResetSandboxFromProd={handleResetSandboxFromProd}
                  onRestoreRawModel={(restored, reason) => {
                    setModel(migrateModelToV5(restored), 'Data Safety', reason);
                  }}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
