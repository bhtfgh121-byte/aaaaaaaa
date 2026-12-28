import {
  Activity,
  ArrowRight,
  GitCompare,
  Maximize2,
  Minimize2,
  Network,
  Plus,
  RefreshCw,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { getDefaultPhasesAndBlocks } from '../data/vnLegalNorms';
import type {
  AuditLogEntry,
  BuildingBlockDef,
  FsResult,
  LandAssumptions,
  ProductMixItem,
  ProjectModel,
  WorkspaceMode,
} from '../types/fs';
import {
  buildDependencyGraph,
  type DependencyNodeMeta,
  parseEntityId,
  traceRelatedEntities,
} from '../utils/dependencyGraph';
import { fmtNumber } from '../utils/format';
import { computeProjectPlanningSummary, ensureBlockArchitecturalParams } from '../utils/planningSync';

interface NetworkWorkspaceViewProps {
  model: ProjectModel;
  result: FsResult;
  workspaceMode: WorkspaceMode;
  selectedEntityId: string | null;
  onSelectEntity: (id: string | null) => void;
  onUpdateLand: (patch: Partial<LandAssumptions>) => void;
  onUpdateBlock: (id: string, patch: Partial<BuildingBlockDef>) => void;
  onAddBlock: () => void;
  onRemoveBlock: (id: string) => void;
  onUpdateProduct: (id: string, patch: Partial<ProductMixItem>) => void;
  onSyncProductsFromBlockGfa: () => void;
  auditLog: AuditLogEntry[];
}

const COL_HEADERS = [
  { col: 0, title: '1. Nguồn đầu vào', bg: 'bg-indigo-800' },
  { col: 1, title: '2. Block & Phần hầm', bg: 'bg-teal-800' },
  { col: 2, title: '3. Chỉ tiêu KT / QH', bg: 'bg-sky-800' },
  { col: 3, title: '4. Cơ cấu SP (Thuần KT)', bg: 'bg-slate-800' },
];

export function NetworkWorkspaceView({
  model,
  result,
  workspaceMode,
  selectedEntityId,
  onSelectEntity,
  onUpdateLand,
  onUpdateBlock,
  onAddBlock,
  onRemoveBlock,
  onUpdateProduct,
  onSyncProductsFromBlockGfa,
  auditLog,
}: NetworkWorkspaceViewProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [impactFloorDelta, setImpactFloorDelta] = useState(0);
  const [compareBlockA, setCompareBlockA] = useState<string>('');
  const [compareBlockB, setCompareBlockB] = useState<string>('');

  const { blocks: rawBlocks } = useMemo(() => getDefaultPhasesAndBlocks(model), [model]);
  const activeBlocks = useMemo(
    () => ensureBlockArchitecturalParams(rawBlocks, model.land),
    [rawBlocks, model.land]
  );
  const summary = useMemo(
    () => computeProjectPlanningSummary(activeBlocks, model.land),
    [activeBlocks, model.land]
  );

  const graph = useMemo(
    () => buildDependencyGraph(model, activeBlocks, result),
    [model, activeBlocks, result]
  );

  const activeId = selectedEntityId && graph.nodeMap[selectedEntityId] ? selectedEntityId : 'site';
  const trace = useMemo(() => traceRelatedEntities(graph, activeId), [graph, activeId]);
  const selectedMeta = graph.nodeMap[activeId];
  const parsed = parseEntityId(activeId);

  const isHighlightedMode =
    workspaceMode === 'selection' || workspaceMode === 'dependency' || workspaceMode === 'isolate';

  const toggleFullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => undefined);
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => undefined);
      setIsFullscreen(false);
    }
  };

  // Impact Analysis simulation
  const simGfaDelta = useMemo(() => {
    const targetBlock =
      parsed?.kind === 'block'
        ? summary.perBlock.find((x) => x.block.id === parsed.rawId)
        : summary.perBlock[0];
    if (!targetBlock) return { blockName: '—', gfaDelta: 0, newTotalGfa: summary.totalGfaM2, newFar: summary.actualFar, newHeight: summary.maxHeightM };
    const gfaDelta = Math.round(impactFloorDelta * targetBlock.metrics.towerFootprintM2);
    const newTotalGfa = Math.max(0, summary.totalGfaM2 + gfaDelta);
    const newFar = Number((newTotalGfa / Math.max(1, model.land.siteAreaM2)).toFixed(2));
    const newHeight = Number((targetBlock.metrics.heightM + impactFloorDelta * targetBlock.metrics.stdFloorH).toFixed(1));
    return { blockName: targetBlock.block.name, gfaDelta, newTotalGfa, newFar, newHeight };
  }, [impactFloorDelta, parsed, summary, model.land.siteAreaM2]);

  const blkA = summary.perBlock.find((x) => x.block.id === (compareBlockA || activeBlocks[0]?.id));
  const blkB = summary.perBlock.find((x) => x.block.id === (compareBlockB || activeBlocks[1]?.id || activeBlocks[0]?.id));

  const renderNodeCard = (node: DependencyNodeMeta) => {
    const isSel = activeId === node.id;
    const isUp = trace.upstream.has(node.id);
    const isDown = trace.downstream.has(node.id);
    const isRelated = trace.active.has(node.id);

    if (workspaceMode === 'isolate' && !isRelated) return null;

    const dimmed = isHighlightedMode && !isRelated;

    const toneCls =
      node.badgeTone === 'error'
        ? 'bg-rose-100 text-rose-800'
        : node.badgeTone === 'warn'
        ? 'bg-amber-100 text-amber-800'
        : node.badgeTone === 'ok'
        ? 'bg-emerald-100 text-emerald-800'
        : 'bg-slate-100 text-slate-700';

    return (
      <button
        key={node.id}
        type="button"
        onClick={() => onSelectEntity(node.id)}
        className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer bg-white shadow-xs ${
          isSel
            ? 'ring-2 ring-teal-600 border-teal-600 shadow-md scale-[1.01]'
            : isUp
            ? 'ring-1 ring-indigo-400 border-indigo-400 bg-indigo-50/30'
            : isDown
            ? 'ring-1 ring-sky-400 border-sky-400 bg-sky-50/30'
            : 'border-slate-300 hover:border-teal-500'
        } ${dimmed ? 'opacity-25 grayscale-[40%]' : 'opacity-100'}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[12px] font-bold text-slate-900 truncate">{node.label}</div>
            {node.subtitle && (
              <div className="text-[10.5px] text-slate-500 truncate mt-0.5">{node.subtitle}</div>
            )}
          </div>
          {node.badge && (
            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${toneCls}`}>
              {node.badge}
            </span>
          )}
        </div>
        <div className="mt-1.5 font-mono text-sm font-bold text-slate-900 tabular-nums">
          {node.primaryValue}
        </div>
        {(isUp || isDown || isSel) && (
          <div className="mt-1 flex items-center gap-1 text-[9.5px] font-semibold">
            {isSel && <span className="px-1.5 py-0.5 rounded bg-teal-700 text-white">Đang chọn</span>}
            {isUp && <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800">Đầu vào (Upstream)</span>}
            {isDown && <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800">Đầu ra (Downstream)</span>}
          </div>
        )}
      </button>
    );
  };

  return (
    <div ref={rootRef} className="space-y-4">
      {/* Main Interactive Network Frame */}
      <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-sm">
        <div className="bg-[#0b1324] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-teal-500 to-sky-600 flex items-center justify-center shrink-0">
              <Network className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-bold">
                Hệ thống Liên kết Phụ thuộc (Dependency Network): Đầu vào → Block → Chỉ tiêu KT → Cơ cấu SP
              </h2>
              <p className="text-[11px] text-slate-300">
                Chọn bất kỳ đối tượng nào để tự động truy ngược / truy xuôi quan hệ dữ liệu và đồng bộ trực tiếp với Mô hình 3D &amp; Bảng tính.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onSyncProductsFromBlockGfa}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-teal-600 hover:bg-teal-500 text-white"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Đồng bộ ∑ GFA → SP
            </button>
            <div className="inline-flex items-center bg-slate-800 rounded-md p-0.5 border border-slate-700">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.1).toFixed(1))))} className="p-1 hover:bg-slate-700 rounded"><ZoomOut className="w-3.5 h-3.5" /></button>
              <span className="px-1.5 font-mono text-[10.5px]">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(1.25, Number((z + 0.1).toFixed(1))))} className="p-1 hover:bg-slate-700 rounded"><ZoomIn className="w-3.5 h-3.5" /></button>
            </div>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700"
              title="Toàn màn hình Network"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {/* Workspace Canvas */}
        <div className="grid grid-cols-1 xl:grid-cols-12">
          {/* 4-Column Dependency DAG */}
          <div className="xl:col-span-8 p-4 overflow-auto fs-scroll studio-canvas min-h-[500px]">
            <div
              className="grid grid-cols-4 gap-5 min-w-[780px] origin-top-left transition-transform"
              style={{ transform: `scale(${zoom})` }}
            >
              {COL_HEADERS.map((ch) => (
                <div key={ch.col} className="space-y-3">
                  <div className={`${ch.bg} text-white text-[11px] font-bold px-2.5 py-1.5 rounded-lg flex items-center justify-between shadow-xs`}>
                    <span>{ch.title}</span>
                    {ch.col === 1 && (
                      <button
                        type="button"
                        onClick={onAddBlock}
                        className="p-0.5 bg-white text-teal-900 rounded hover:bg-teal-50"
                        title="Thêm Block mới"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="space-y-2.5">
                    {graph.nodes.filter((n) => n.column === ch.col).map(renderNodeCard)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Docked Dependency & Live Inspector */}
          <div className="xl:col-span-4 border-l border-slate-200 bg-white p-4 space-y-4 overflow-y-auto max-h-[640px] fs-scroll text-xs">
            {/* Active Node Summary + Trace */}
            {selectedMeta && (
              <div className="border border-teal-200 bg-teal-50/40 rounded-xl p-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10.5px] font-bold uppercase text-teal-800">Đang chọn</div>
                    <div className="text-sm font-bold text-slate-900">{selectedMeta.label}</div>
                  </div>
                  <span className="font-mono text-xs font-bold text-teal-900">{selectedMeta.primaryValue}</span>
                </div>
                {selectedMeta.formula && (
                  <div className="font-mono text-[11px] bg-white border border-teal-200 rounded px-2 py-1 text-slate-700">
                    Công thức: {selectedMeta.formula}
                  </div>
                )}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="bg-white border border-slate-200 rounded p-2">
                    <div className="text-[10px] font-bold text-indigo-700 mb-1">
                      ← Nguồn đầu vào ({trace.upstream.size})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {Array.from(trace.upstream).length === 0 && (
                        <span className="text-[10px] text-slate-400">Nút gốc</span>
                      )}
                      {Array.from(trace.upstream).map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectEntity(id)}
                          className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] hover:bg-indigo-100"
                        >
                          {graph.nodeMap[id]?.label ?? id}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="bg-white border border-slate-200 rounded p-2">
                    <div className="text-[10px] font-bold text-sky-700 mb-1">
                      → Tác động đến ({trace.downstream.size})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {Array.from(trace.downstream).length === 0 && (
                        <span className="text-[10px] text-slate-400">Nút đầu ra</span>
                      )}
                      {Array.from(trace.downstream).map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onSelectEntity(id)}
                          className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200 text-[10px] hover:bg-sky-100"
                        >
                          {graph.nodeMap[id]?.label ?? id}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Quick Editor for Selected Entity */}
            {parsed?.kind === 'site' && (
              <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="font-bold text-slate-900">Chỉnh thông số khu đất</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10.5px] text-slate-500">Tổng DT đất (m²)</span>
                    <input type="number" value={model.land.siteAreaM2} onChange={(e) => onUpdateLand({ siteAreaM2: Math.max(100, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                  </label>
                  <label className="block">
                    <span className="text-[10.5px] text-slate-500">Đất XD/TP (m²)</span>
                    <input type="number" value={model.land.commercialLandAreaM2} onChange={(e) => onUpdateLand({ commercialLandAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                  </label>
                  <label className="block">
                    <span className="text-[10.5px] text-slate-500">Cây xanh (m²)</span>
                    <input type="number" value={model.land.greenInfraAreaM2} onChange={(e) => onUpdateLand({ greenInfraAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                  </label>
                  <label className="block">
                    <span className="text-[10.5px] text-slate-500">Giao thông (m²)</span>
                    <input type="number" value={model.land.trafficAreaM2} onChange={(e) => onUpdateLand({ trafficAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                  </label>
                </div>
              </div>
            )}

            {parsed?.kind === 'block' && (() => {
              const entry = summary.perBlock.find((x) => x.block.id === parsed.rawId);
              if (!entry) return null;
              return (
                <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900">Chỉnh Block: {entry.block.name}</span>
                    {activeBlocks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemoveBlock(entry.block.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] text-rose-700 bg-rose-50 border border-rose-200 rounded"
                      >
                        <Trash2 className="w-3 h-3" /> Xóa
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block col-span-2">
                      <span className="text-[10.5px] text-slate-500">Tên Block</span>
                      <input type="text" value={entry.block.name} onChange={(e) => onUpdateBlock(entry.block.id, { name: e.target.value })} className="mt-0.5 w-full px-2 py-1 border border-slate-300 rounded" />
                    </label>
                    <label className="block">
                      <span className="text-[10.5px] text-slate-500">Số tầng nổi</span>
                      <input type="number" min={1} value={entry.block.floorsAbove} onChange={(e) => onUpdateBlock(entry.block.id, { floorsAbove: Math.max(1, Number(e.target.value) || 1) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                    </label>
                    <label className="block">
                      <span className="text-[10.5px] text-slate-500">Tầng khối đế</span>
                      <input type="number" min={0} value={entry.metrics.podiumFloors} onChange={(e) => onUpdateBlock(entry.block.id, { podiumFloors: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                    </label>
                    <label className="block">
                      <span className="text-[10.5px] text-slate-500">DT 1T đế (m²)</span>
                      <input type="number" step={50} value={entry.metrics.podiumFootprintM2} onChange={(e) => onUpdateBlock(entry.block.id, { podiumAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                    </label>
                    <label className="block">
                      <span className="text-[10.5px] text-slate-500">DT 1T tháp (m²)</span>
                      <input type="number" step={50} value={entry.metrics.towerFootprintM2} onChange={(e) => onUpdateBlock(entry.block.id, { towerAreaM2: Math.max(0, Number(e.target.value) || 0) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                    </label>
                  </div>
                </div>
              );
            })()}

            {parsed?.kind === 'product' && (() => {
              const prod = model.products.find((p) => p.id === parsed.rawId);
              if (!prod) return null;
              return (
                <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                  <div className="font-bold text-slate-900">Chỉnh giả định SP (Thuần kỹ thuật)</div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block col-span-2">
                      <span className="text-[10.5px] text-slate-500">Tên sản phẩm</span>
                      <input type="text" value={prod.name} onChange={(e) => onUpdateProduct(prod.id, { name: e.target.value })} className="mt-0.5 w-full px-2 py-1 border border-slate-300 rounded" />
                    </label>
                    <label className="block">
                      <span className="text-[10.5px] text-slate-500">Tỷ trọng % GFA</span>
                      <input type="number" value={prod.allocationPct} onChange={(e) => {
                        const pct = Math.max(0, Number(e.target.value) || 0);
                        onUpdateProduct(prod.id, { allocationPct: pct, areaM2: Math.round((summary.totalGfaM2 * pct) / 100) });
                      }} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                    </label>
                    <label className="block">
                      <span className="text-[10.5px] text-slate-500">DT căn BQ (m²)</span>
                      <input type="number" value={prod.avgUnitAreaM2} onChange={(e) => onUpdateProduct(prod.id, { avgUnitAreaM2: Math.max(1, Number(e.target.value) || 1) })} className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-300 rounded" />
                    </label>
                  </div>
                </div>
              );
            })()}

            {/* Impact Analysis Panel */}
            {workspaceMode === 'impact' && (
              <div className="border border-amber-300 bg-amber-50/70 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-amber-900">
                  <Activity className="w-4 h-4" /> Phân tích ảnh hưởng (What-if)
                </div>
                <div className="text-[11px] text-slate-700">
                  Thử thay đổi số tầng của <strong>{simGfaDelta.blockName}</strong>:
                </div>
                <input
                  type="range"
                  min={-10}
                  max={10}
                  value={impactFloorDelta}
                  onChange={(e) => setImpactFloorDelta(Number(e.target.value))}
                  className="w-full accent-amber-600"
                />
                <div className="font-mono text-[11px] space-y-0.5 text-slate-800">
                  <div>Thay đổi: <strong>{impactFloorDelta >= 0 ? `+${impactFloorDelta}` : impactFloorDelta} tầng</strong></div>
                  <div>Biến động GFA: <strong>{simGfaDelta.gfaDelta >= 0 ? `+${fmtNumber(simGfaDelta.gfaDelta)}` : fmtNumber(simGfaDelta.gfaDelta)} m²</strong></div>
                  <div>∑ GFA mới: <strong>{fmtNumber(simGfaDelta.newTotalGfa)} m²</strong> · FAR mới: <strong>{simGfaDelta.newFar}</strong></div>
                  <div>Chiều cao mới: <strong>{simGfaDelta.newHeight} m</strong></div>
                </div>
              </div>
            )}

            {/* Compare Blocks Panel */}
            {workspaceMode === 'compare' && blkA && blkB && (
              <div className="border border-sky-300 bg-sky-50/70 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-sky-900">
                  <GitCompare className="w-4 h-4" /> So sánh 2 Block
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <select value={blkA.block.id} onChange={(e) => setCompareBlockA(e.target.value)} className="px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]">
                    {activeBlocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                  <select value={blkB.block.id} onChange={(e) => setCompareBlockB(e.target.value)} className="px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]">
                    {activeBlocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <table className="w-full text-[11px] font-mono">
                  <thead>
                    <tr className="text-slate-500 border-b border-sky-200">
                      <th className="text-left py-1 font-sans">Chỉ tiêu</th>
                      <th className="text-right py-1">{blkA.block.name}</th>
                      <th className="text-right py-1">{blkB.block.name}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr><td className="font-sans py-0.5">Số tầng</td><td className="text-right">{blkA.block.floorsAbove}T</td><td className="text-right">{blkB.block.floorsAbove}T</td></tr>
                    <tr><td className="font-sans py-0.5">Chiều cao</td><td className="text-right">{blkA.metrics.heightM}m</td><td className="text-right">{blkB.metrics.heightM}m</td></tr>
                    <tr><td className="font-sans py-0.5">DT đế</td><td className="text-right">{fmtNumber(blkA.metrics.podiumFootprintM2)}</td><td className="text-right">{fmtNumber(blkB.metrics.podiumFootprintM2)}</td></tr>
                    <tr><td className="font-sans py-0.5">Tổng GFA</td><td className="text-right font-bold">{fmtNumber(blkA.metrics.totalGfaM2)}</td><td className="text-right font-bold">{fmtNumber(blkB.metrics.totalGfaM2)}</td></tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* History quick view */}
            {workspaceMode === 'history' && (
              <div className="border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="font-bold text-slate-900">Nhật ký thay đổi gần đây</div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto fs-scroll">
                  {auditLog.length === 0 && (
                    <div className="text-slate-400 text-[11px]">Chưa có thay đổi nào được ghi nhận.</div>
                  )}
                  {auditLog.slice(0, 12).map((l) => (
                    <div key={l.id} className="bg-slate-50 border border-slate-200 rounded p-2 text-[10.5px]">
                      <div className="flex justify-between font-semibold text-slate-800">
                        <span>{l.module} · {l.action}</span>
                        <span className="font-mono text-slate-400">{new Date(l.timestamp).toLocaleTimeString('vi-VN')}</span>
                      </div>
                      <div className="text-slate-600 flex items-center gap-1 mt-0.5">
                        <ArrowRight className="w-2.5 h-2.5 shrink-0" /> {l.detail}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
