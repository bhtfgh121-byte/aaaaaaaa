import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  AlertTriangle,
  Box,
  Columns2,
  Copy,
  Eye,
  EyeOff,
  Focus,
  Grid3X3,
  Layers,
  Maximize2,
  Minimize2,
  MousePointer2,
  Move,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  Plus,
  Redo2,
  RotateCw,
  Square,
  Trash2,
  Trees,
  Undo2,
} from 'lucide-react';
import type {
  BuildingBlockDef,
  LandAssumptions,
  PolyPoint2D,
  ProjectModel,
  ScenePropDef,
  ScenePropType,
  WorkspaceMode,
} from '../../types/fs';
import {
  type BlockComputedMetrics,
  computeProjectPlanningSummary,
  ensureBlockArchitecturalParams,
  getSiteDimensionsM,
  resizeBlockPolygonToDims,
  resolveBlockFootprintPolys,
} from '../../utils/planningSync';
import {
  MASSING_SHAPE_GROUPS,
  MASSING_SHAPE_LIBRARY,
  type MassingShapeGroupId,
  type MassingShapePreset,
  getPresetFootprintAreaM2,
} from '../../utils/massingShapeLibrary';
import {
  deleteVertexAt,
  insertVertexOnEdge,
  makeRectPolygon,
  polygonAreaM2,
  polygonBounds,
  recenterPolygon,
  snapValue,
  worldToLocalPoint,
} from '../../utils/polygonGeometry';
import { validateProjectSpatialLayout } from '../../utils/spatialValidation';
import { getDefaultPhasesAndBlocks } from '../../data/vnLegalNorms';
import {
  type BuildMassingBlockOptions,
  buildLightweightContextLayer,
  buildMassingBlockGroup,
  buildMassingSiteLayer,
  disposeObject3D,
  getBlockGeometrySignature,
} from './massingBuilder';
import {
  type ActivePolygonLayer,
  type MassingToolMode,
  TopViewPlanCanvas,
  worldPolyToBlockOrigin,
} from './TopViewPlanCanvas';

interface RealisticBimStudioProps {
  model: ProjectModel;
  workspaceMode: WorkspaceMode;
  selectedEntityId: string | null;
  onSelectEntity: (id: string | null) => void;
  onUpdateBlock: (blockId: string, patch: Partial<BuildingBlockDef>) => void;
  /** Optional batch updater to commit local draftBlocks in ONE App.tsx state transition */
  onCommitBlocks?: (nextBlocks: BuildingBlockDef[], label?: string) => void;
  onAddBlockFromPreset?: (preset: Partial<BuildingBlockDef>) => void;
  onDuplicateBlock?: (blockId: string) => void;
  onRemoveBlock?: (blockId: string) => void;
  onUpdateSceneProps?: (nextProps: ScenePropDef[]) => void;
  onUpdateLand?: (patch: Partial<LandAssumptions>) => void;
}

type ViewportMode = '2d' | 'split' | '3d';
type LeftTab = 'shapes' | 'context';
type RightTab = 'inspector' | 'validation';
type CamPreset = 'iso' | 'top' | 'front' | 'side' | 'focus';

const COLOR_SWATCHES = [
  '#0f766e',
  '#0284c7',
  '#1d4ed8',
  '#7c3aed',
  '#b45309',
  '#d97706',
  '#15803d',
  '#475569',
  '#be123c',
  '#334155',
];

const CONTEXT_PROPS: Array<{ type: ScenePropType; label: string; color: string; w: number; d: number }> = [
  { type: 'road', label: 'Đường nội bộ', color: '#64748b', w: 30, d: 6 },
  { type: 'parking', label: 'Bãi đỗ xe', color: '#94a3b8', w: 20, d: 12 },
  { type: 'tree', label: 'Cây xanh', color: '#4ade80', w: 4, d: 4 },
  { type: 'grass', label: 'Thảm cỏ / CV', color: '#86efac', w: 20, d: 14 },
  { type: 'plaza', label: 'Quảng trường', color: '#fde68a', w: 18, d: 14 },
  { type: 'pool', label: 'Hồ bơi / Mặt nước', color: '#38bdf8', w: 16, d: 9 },
];

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const dbg = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return false;
    const rendererStr = String((gl as WebGLRenderingContext).getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(rendererStr);
  } catch {
    return false;
  }
}

/** Mini SVG preview rendering the ACTUAL polygon vertices (incl. courtyard holes & tower overlay!) */
function PresetPolygonThumb({ preset }: { preset: MassingShapePreset }) {
  const allPts: PolyPoint2D[] = [
    ...preset.footprintPoly,
    ...(preset.towerPoly ?? []),
    ...(preset.twinTowerPoly ?? []),
  ];
  const bb = polygonBounds(allPts);
  const pad = Math.max(bb.lengthM, bb.widthM, 8) * 0.14;
  const span = Math.max(bb.lengthM, bb.widthM, 8) + pad * 2;
  const cx = (bb.minX + bb.maxX) / 2;
  const cz = (bb.minZ + bb.maxZ) / 2;
  const vb = `${cx - span / 2} ${cz - span / 2} ${span} ${span}`;
  const fmt = (pts: PolyPoint2D[]) => pts.map((p) => `${p.x},${p.z}`).join(' ');

  return (
    <svg viewBox={vb} className="w-10 h-10 shrink-0 rounded bg-slate-100 border border-slate-200">
      <polygon
        points={fmt(preset.footprintPoly)}
        fill={preset.color}
        fillOpacity={preset.towerPoly ? 0.38 : 0.78}
        stroke="#0f172a"
        strokeWidth={span * 0.03}
      />
      {preset.footprintHoles?.map((h, i) => (
        <polygon key={i} points={fmt(h)} fill="#f1f5f9" stroke="#0f172a" strokeWidth={span * 0.025} />
      ))}
      {preset.towerPoly && (
        <polygon
          points={fmt(
            preset.towerPoly.map((p) => ({
              x: p.x + (preset.towerOffsetXM ?? 0),
              z: p.z + (preset.towerOffsetZM ?? 0),
            }))
          )}
          fill={preset.color}
          fillOpacity={0.92}
          stroke="#0f172a"
          strokeWidth={span * 0.03}
        />
      )}
      {preset.twinTowerPoly && (
        <polygon
          points={fmt(preset.twinTowerPoly)}
          fill={preset.color}
          fillOpacity={0.88}
          stroke="#0f172a"
          strokeWidth={span * 0.03}
        />
      )}
    </svg>
  );
}

export function RealisticBimStudio({
  model,
  workspaceMode,
  selectedEntityId,
  onSelectEntity,
  onUpdateBlock,
  onCommitBlocks,
  onAddBlockFromPreset,
  onDuplicateBlock,
  onRemoveBlock,
  onUpdateSceneProps,
  onUpdateLand,
}: RealisticBimStudioProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const dragHudRef = useRef<HTMLDivElement | null>(null);

  // Local decoupled draft state (prevents App.tsx calculateAllScenarios + localStorage on drag!)
  const sourceBlocks = useMemo(() => {
    const raw = getDefaultPhasesAndBlocks(model).blocks;
    return ensureBlockArchitecturalParams(raw, model.land);
  }, [model.blocks, model.constructionPhases, model.land]);

  const [draftBlocks, setDraftBlocks] = useState<BuildingBlockDef[]>(sourceBlocks);
  const draftBlocksRef = useRef<BuildingBlockDef[]>(draftBlocks);
  draftBlocksRef.current = draftBlocks;

  // Keep draftBlocks in sync when App model changes externally (template switch, planning table edit, undo)
  const externalSyncKey = useMemo(
    () =>
      JSON.stringify(
        sourceBlocks.map((b) => [
          b.id,
          b.name,
          b.posXM,
          b.posZM,
          b.rotationDeg,
          b.podiumFloors,
          b.floorsAbove,
          b.floorsBasement,
          b.podiumFloorHeightM,
          b.floorHeightM,
          b.facadeColor,
          b.hiddenIn3d,
          b.footprintPoly,
          b.footprintHoles,
          b.towerPoly,
          b.towerHoles,
          b.towerOffsetXM,
          b.towerOffsetZM,
          b.twinTowerPoly,
          b.twinTowerFloors,
          b.tierSteps,
        ])
      ),
    [sourceBlocks]
  );

  const isInternalCommitRef = useRef(false);
  useEffect(() => {
    if (isInternalCommitRef.current) {
      isInternalCommitRef.current = false;
      return;
    }
    setDraftBlocks(sourceBlocks);
  }, [externalSyncKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Local Undo / Redo stack (max 30 snapshots)
  const [undoStack, setUndoStack] = useState<BuildingBlockDef[][]>([]);
  const [redoStack, setRedoStack] = useState<BuildingBlockDef[][]>([]);
  const lastCommittedRef = useRef<BuildingBlockDef[]>(sourceBlocks);

  const commitDraftBlocks = useCallback(
    (next: BuildingBlockDef[], label: string) => {
      const prevSnapshot = lastCommittedRef.current;
      setUndoStack((u) => [...u.slice(-29), prevSnapshot]);
      setRedoStack([]);
      lastCommittedRef.current = next;
      isInternalCommitRef.current = true;
      setDraftBlocks(next);
      if (onCommitBlocks) {
        onCommitBlocks(next, label);
      } else if (next.length === prevSnapshot.length) {
        const changed = next.find((b, i) => JSON.stringify(b) !== JSON.stringify(prevSnapshot[i]));
        if (changed) onUpdateBlock(changed.id, changed);
      }
    },
    [onCommitBlocks, onUpdateBlock]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const prev = u[u.length - 1];
      setRedoStack((r) => [...r.slice(-29), draftBlocksRef.current]);
      lastCommittedRef.current = prev;
      isInternalCommitRef.current = true;
      setDraftBlocks(prev);
      onCommitBlocks?.(prev, 'Hoàn tác Massing');
      return u.slice(0, -1);
    });
  }, [onCommitBlocks]);

  const handleRedo = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const next = r[r.length - 1];
      setUndoStack((u) => [...u.slice(-29), draftBlocksRef.current]);
      lastCommittedRef.current = next;
      isInternalCommitRef.current = true;
      setDraftBlocks(next);
      onCommitBlocks?.(next, 'Làm lại Massing');
      return r.slice(0, -1);
    });
  }, [onCommitBlocks]);

  // Fast draft patch for continuous drags (updates ONLY local state — zero App recalc!)
  const handleDraftBlockPatch = useCallback((blockId: string, patch: Partial<BuildingBlockDef>) => {
    setDraftBlocks((prev) => prev.map((b) => (b.id === blockId ? { ...b, ...patch } : b)));
  }, []);

  // Debounced commit timer for numeric typing in Inspector
  const commitTimerRef = useRef<number | null>(null);
  const updateBlockImmediateOrDebounced = useCallback(
    (blockId: string, patch: Partial<BuildingBlockDef>, label: string, debounce = false) => {
      const next = draftBlocksRef.current.map((b) => (b.id === blockId ? { ...b, ...patch } : b));
      setDraftBlocks(next);
      if (commitTimerRef.current) window.clearTimeout(commitTimerRef.current);
      if (debounce) {
        commitTimerRef.current = window.setTimeout(() => {
          commitDraftBlocks(draftBlocksRef.current, label);
        }, 250);
      } else {
        commitDraftBlocks(next, label);
      }
    },
    [commitDraftBlocks]
  );

  // Studio UI State
  const [viewportMode, setViewportMode] = useState<ViewportMode>('split');
  const [toolMode, setToolMode] = useState<MassingToolMode>('select');
  const [activeLayer, setActiveLayer] = useState<ActivePolygonLayer>('podium');
  const [snapM, setSnapM] = useState<number>(1);
  const [showGrid, setShowGrid] = useState(true);
  const [showContext, setShowContext] = useState(model.showSiteContext ?? true);
  const [showFloorBands, setShowFloorBands] = useState(true);
  const [showBasement, setShowBasement] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [leftTab, setLeftTab] = useState<LeftTab>('shapes');
  const [rightTab, setRightTab] = useState<RightTab>('inspector');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [activeGroup, setActiveGroup] = useState<MassingShapeGroupId>('letters');
  const [searchShape, setSearchShape] = useState('');

  // Selected block id derived from App's entity id
  const selectedBlockId =
    selectedEntityId && selectedEntityId.startsWith('block:')
      ? selectedEntityId.replace('block:', '')
      : null;

  const selectedBlock = useMemo(
    () => draftBlocks.find((b) => b.id === selectedBlockId) ?? null,
    [draftBlocks, selectedBlockId]
  );

  // Local computed planning summary & spatial validation (fast pure math, updates smoothly)
  const site = useMemo(() => getSiteDimensionsM(model.land), [model.land]);
  const summary = useMemo(
    () => computeProjectPlanningSummary(draftBlocks, model.land),
    [draftBlocks, model.land]
  );
  const metricsByBlock = useMemo(() => {
    const map = new Map<string, BlockComputedMetrics>();
    summary.perBlock.forEach((x) => map.set(x.block.id, x.metrics));
    return map;
  }, [summary]);
  const qtoReviewCount = useMemo(
    () => (model.qtoItems ?? []).filter((q) => q.qtyChangedWarning).length,
    [model.qtoItems]
  );
  const validation = useMemo(
    () =>
      validateProjectSpatialLayout(draftBlocks, model.land, {
        qtoReviewCount,
      }),
    [draftBlocks, model.land, qtoReviewCount]
  );

  // Keep refs fresh for Three.js handlers
  const snapMRef = useRef(snapM);
  snapMRef.current = snapM;
  const toolModeRef = useRef(toolMode);
  toolModeRef.current = toolMode;
  const selectedBlockIdRef = useRef(selectedBlockId);
  selectedBlockIdRef.current = selectedBlockId;
  const onSelectEntityRef = useRef(onSelectEntity);
  onSelectEntityRef.current = onSelectEntity;
  const commitDraftBlocksRef = useRef(commitDraftBlocks);
  commitDraftBlocksRef.current = commitDraftBlocks;

  // Incremental Three.js Scene Refs
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orbitRef = useRef<OrbitControls | null>(null);
  const transformRef = useRef<TransformControls | null>(null);
  const blocksRootRef = useRef<THREE.Group | null>(null);
  const siteLayerRef = useRef<THREE.Group | null>(null);
  const contextLayerRef = useRef<THREE.Group | null>(null);
  const blockMapRef = useRef<Map<string, { group: THREE.Group; sig: string }>>(new Map());
  const requestRenderRef = useRef<() => void>(() => {});
  const isSoftwareGlRef = useRef(false);

  // Initialize Three.js renderer ONCE
  useEffect(() => {
    if (viewportMode === '2d') return;
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSw = detectSoftwareGl();
    isSoftwareGlRef.current = isSw;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#dbe4ee');
    scene.fog = new THREE.Fog('#dbe4ee', 260, 720);
    sceneRef.current = scene;

    const w = Math.max(200, mount.clientWidth);
    const h = Math.max(200, mount.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 1600);
    const initDist = Math.max(site.widthM, site.depthM) * 1.15;
    camera.position.set(initDist * 0.72, initDist * 0.62, initDist * 0.78);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSw,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSw ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSw;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(w, h);
    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Clean architectural massing daylight rig (1 key + hemisphere fill + subtle rim)
    const hemi = new THREE.HemisphereLight('#f0f9ff', '#94a3b8', 0.95);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff7ed', 1.35);
    sun.position.set(95, 140, 85);
    if (!isSw) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      const d = Math.max(site.widthM, site.depthM) * 0.85;
      sun.shadow.camera.left = -d;
      sun.shadow.camera.right = d;
      sun.shadow.camera.top = d;
      sun.shadow.camera.bottom = -d;
      sun.shadow.bias = -0.0006;
      sun.shadow.normalBias = 0.04;
    }
    scene.add(sun);
    const rim = new THREE.DirectionalLight('#bae6fd', 0.45);
    rim.position.set(-80, 60, -70);
    scene.add(rim);

    // Layer containers
    const blocksRoot = new THREE.Group();
    blocksRoot.name = 'blocksRoot';
    scene.add(blocksRoot);
    blocksRootRef.current = blocksRoot;

    // On-demand render scheduler with software-WebGL pacing
    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || !gl.fenceSync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 60);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        renderDirty = false;
        orbit.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty) requestRender();
        };
        if (isSw) afterDraw(done);
        else done();
      });
    };
    requestRenderRef.current = requestRender;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = !isSw;
    orbit.dampingFactor = 0.08;
    orbit.maxPolarAngle = Math.PI * 0.49;
    orbit.minDistance = 12;
    orbit.maxDistance = 900;
    orbit.addEventListener('change', requestRender);
    orbitRef.current = orbit;

    // Three.js r188 TransformControls (uses getHelper()!)
    const tc = new TransformControls(camera, renderer.domElement);
    tc.showY = false;
    tc.size = 0.85;
    tc.addEventListener('change', requestRender);
    tc.addEventListener('dragging-changed', (ev) => {
      orbit.enabled = !ev.value;
    });
    // Zero React setState during drag! Update DOM ref HUD directly
    tc.addEventListener('objectChange', () => {
      const obj = tc.object;
      if (!obj || !obj.userData.blockId) return;
      const mode = tc.getMode();
      if (mode === 'translate') {
        const s = snapMRef.current;
        if (s > 0) {
          obj.position.x = snapValue(obj.position.x, s);
          obj.position.z = snapValue(obj.position.z, s);
        }
        obj.position.y = 0;
        if (dragHudRef.current) {
          dragHudRef.current.textContent = `X: ${obj.position.x.toFixed(1)}m · Z: ${obj.position.z.toFixed(1)}m`;
        }
      } else if (mode === 'rotate') {
        const deg = Math.round(((obj.rotation.y * 180) / Math.PI) * 10) / 10;
        if (dragHudRef.current) {
          dragHudRef.current.textContent = `Xoay góc: ${deg}°`;
        }
      }
    });
    tc.addEventListener('mouseUp', () => {
      const obj = tc.object;
      if (!obj || !obj.userData.blockId) return;
      const bid = String(obj.userData.blockId);
      const nx = Number(obj.position.x.toFixed(2));
      const nz = Number(obj.position.z.toFixed(2));
      const nRot = Number((((obj.rotation.y * 180) / Math.PI + 180) % 360 + 360) % 360 - 180);
      const next = draftBlocksRef.current.map((b) =>
        b.id === bid
          ? {
              ...b,
              posXM: nx,
              posZM: nz,
              rotationDeg: Number(nRot.toFixed(1)),
            }
          : b
      );
      commitDraftBlocksRef.current(next, 'Kéo/Xoay Block trên 3D');
    });
    scene.add(tc.getHelper());
    transformRef.current = tc;

    // Raycast click to select Block
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (tc.dragging) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(blocksRoot.children, true);
      const hitBlock = hits.find((h) => h.object.userData?.blockId);
      if (hitBlock) {
        onSelectEntityRef.current(`block:${hitBlock.object.userData.blockId}`);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // ResizeObserver keeps 2D/3D split panes crisp
    const ro = new ResizeObserver(() => {
      if (!mount) return;
      const nw = Math.max(120, mount.clientWidth);
      const nh = Math.max(120, mount.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      requestRender();
    });
    ro.observe(mount);

    requestRender();

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      tc.detach();
      tc.dispose();
      orbit.dispose();
      blockMapRef.current.forEach(({ group }) => disposeObject3D(group));
      blockMapRef.current.clear();
      if (siteLayerRef.current) {
        disposeObject3D(siteLayerRef.current);
        siteLayerRef.current = null;
      }
      if (contextLayerRef.current) {
        disposeObject3D(contextLayerRef.current);
        contextLayerRef.current = null;
      }
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      blocksRootRef.current = null;
      transformRef.current = null;
      orbitRef.current = null;
    };
  }, [viewportMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Incremental rebuild: Site Layer ONLY when site dims or showGrid change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || viewportMode === '2d') return;
    if (siteLayerRef.current) {
      scene.remove(siteLayerRef.current);
      disposeObject3D(siteLayerRef.current);
    }
    const layer = buildMassingSiteLayer(site, showGrid);
    scene.add(layer);
    siteLayerRef.current = layer;
    requestRenderRef.current();
  }, [site.widthM, site.depthM, site.setbackM, showGrid, viewportMode]);

  // Incremental rebuild: Context Layer ONLY when sceneProps or showContext change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || viewportMode === '2d') return;
    if (contextLayerRef.current) {
      scene.remove(contextLayerRef.current);
      disposeObject3D(contextLayerRef.current);
    }
    const layer = buildLightweightContextLayer(site, model.sceneProps, showContext);
    scene.add(layer);
    contextLayerRef.current = layer;
    requestRenderRef.current();
  }, [site.widthM, site.depthM, model.sceneProps, showContext, viewportMode]);

  // Incremental rebuild: Per-Block Diff (disposes & rebuilds ONLY changed blocks!)
  useEffect(() => {
    const blocksRoot = blocksRootRef.current;
    const tc = transformRef.current;
    if (!blocksRoot || viewportMode === '2d') return;

    const map = blockMapRef.current;
    const liveIds = new Set(draftBlocks.map((b) => b.id));

    // 1. Remove deleted blocks and free GPU memory
    for (const [id, entry] of Array.from(map.entries())) {
      if (!liveIds.has(id)) {
        if (tc && tc.object === entry.group) tc.detach();
        blocksRoot.remove(entry.group);
        disposeObject3D(entry.group);
        map.delete(id);
      }
    }

    // 2. Update/rebuild ONLY blocks whose geometry signature changed; move/rotate in place otherwise!
    for (const blk of draftBlocks) {
      const m = metricsByBlock.get(blk.id);
      if (!m) continue;
      const isSelected = blk.id === selectedBlockId;
      const isError =
        validation.overlappingBlockIds.has(blk.id) || validation.outOfSiteBlockIds.has(blk.id);
      const isWarn = validation.setbackBlockIds.has(blk.id);
      const isDimmed = workspaceMode === 'isolate' && selectedBlockId !== null && !isSelected;

      const opts: BuildMassingBlockOptions = {
        isSelected,
        isError,
        isWarn,
        isDimmed,
        showFloorBands,
        showBasement,
        wireframe,
        castShadow: !isSoftwareGlRef.current,
      };
      const sig = getBlockGeometrySignature(blk, m, opts);
      const existing = map.get(blk.id);

      if (existing && existing.sig === sig) {
        // ZERO geometry rebuild — only update transform directly!
        existing.group.position.set(m.posXM, 0, m.posZM);
        existing.group.rotation.y = (m.rotationDeg * Math.PI) / 180;
        continue;
      }

      if (existing) {
        if (tc && tc.object === existing.group) tc.detach();
        blocksRoot.remove(existing.group);
        disposeObject3D(existing.group);
      }

      const grp = buildMassingBlockGroup(blk, m, opts);
      blocksRoot.add(grp);
      map.set(blk.id, { group: grp, sig });
    }

    // 3. Reattach TransformControls cleanly
    if (tc) {
      const selEntry = selectedBlockId ? map.get(selectedBlockId) : null;
      if (selEntry && (toolMode === 'select' || toolMode === 'rotate')) {
        tc.setMode(toolMode === 'rotate' ? 'rotate' : 'translate');
        tc.showX = toolMode === 'select';
        tc.showZ = toolMode === 'select';
        tc.showY = toolMode === 'rotate';
        tc.attach(selEntry.group);
      } else {
        tc.detach();
      }
    }

    requestRenderRef.current();
  }, [
    draftBlocks,
    metricsByBlock,
    selectedBlockId,
    validation,
    workspaceMode,
    showFloorBands,
    showBasement,
    wireframe,
    toolMode,
    viewportMode,
  ]);

  // Camera Presets
  const applyCamPreset = (preset: CamPreset) => {
    const cam = cameraRef.current;
    const orbit = orbitRef.current;
    if (!cam || !orbit) return;
    const span = Math.max(site.widthM, site.depthM);
    if (preset === 'focus' && selectedBlockId) {
      const m = metricsByBlock.get(selectedBlockId);
      if (m) {
        const d = Math.max(m.podiumLengthM, m.podiumWidthM, m.heightM, 24) * 1.65;
        orbit.target.set(m.posXM, m.heightM * 0.35, m.posZM);
        cam.position.set(m.posXM + d * 0.72, m.heightM * 0.6 + d * 0.45, m.posZM + d * 0.78);
      }
    } else if (preset === 'top') {
      orbit.target.set(0, 0, 0);
      cam.position.set(0, span * 1.55, 0.01);
    } else if (preset === 'front') {
      orbit.target.set(0, Math.min(25, summary.maxHeightM * 0.35), 0);
      cam.position.set(0, Math.max(20, summary.maxHeightM * 0.45), span * 1.35);
    } else if (preset === 'side') {
      orbit.target.set(0, Math.min(25, summary.maxHeightM * 0.35), 0);
      cam.position.set(span * 1.35, Math.max(20, summary.maxHeightM * 0.45), 0);
    } else {
      orbit.target.set(0, 0, 0);
      cam.position.set(span * 0.85, span * 0.68, span * 0.92);
    }
    orbit.update();
    requestRenderRef.current();
  };

  // Add Block from 34-shape Library (forwards FULL polygon data!)
  const handleAddPreset = (tpl: MassingShapePreset) => {
    const idx = draftBlocks.length + 1;
    const offset = ((idx - 1) % 5) * 10 - 20;
    const bb = polygonBounds(tpl.footprintPoly);
    const payload: Partial<BuildingBlockDef> = {
      id: `blk-${Date.now()}`,
      name: `${tpl.name} ${idx}`,
      shapeType: tpl.shapeType,
      buildingArchetype: tpl.archetype,
      facadeColor: tpl.color,
      podiumFloors: tpl.podiumFloors,
      floorsAbove: tpl.floorsAbove,
      floorsBasement: tpl.floorsBasement,
      podiumFloorHeightM: tpl.podiumFloorHeightM,
      floorHeightM: tpl.floorHeightM,
      lengthM: bb.lengthM,
      widthM: bb.widthM,
      podiumLengthM: bb.lengthM,
      podiumWidthM: bb.widthM,
      posXM: Number(offset.toFixed(1)),
      posZM: Number((((idx - 1) % 3) * 10 - 10).toFixed(1)),
      footprintPoly: tpl.footprintPoly.map((p) => ({ ...p })),
      footprintHoles: tpl.footprintHoles?.map((h) => h.map((p) => ({ ...p }))),
      towerPoly: tpl.towerPoly?.map((p) => ({ ...p })),
      towerHoles: tpl.towerHoles?.map((h) => h.map((p) => ({ ...p }))),
      towerOffsetXM: tpl.towerOffsetXM,
      towerOffsetZM: tpl.towerOffsetZM,
      twinTowerPoly: tpl.twinTowerPoly?.map((p) => ({ ...p })),
      twinTowerFloors: tpl.twinTowerFloors,
      tierSteps: tpl.tierSteps?.map((s) => ({ ...s })),
    };

    if (onAddBlockFromPreset) {
      onAddBlockFromPreset(payload);
    } else {
      const next = [...draftBlocks, payload as BuildingBlockDef];
      commitDraftBlocks(next, `Thêm mẫu ${tpl.name}`);
    }
    onSelectEntity(`block:${payload.id}`);
  };

  // Swap selected Block's shape polygon from library (keeps position/rotation/id!)
  const handleSwapShape = (tpl: MassingShapePreset) => {
    if (!selectedBlock) return;
    const bb = polygonBounds(tpl.footprintPoly);
    updateBlockImmediateOrDebounced(
      selectedBlock.id,
      {
        shapeType: tpl.shapeType,
        buildingArchetype: tpl.archetype,
        facadeColor: tpl.color,
        lengthM: bb.lengthM,
        widthM: bb.widthM,
        podiumLengthM: bb.lengthM,
        podiumWidthM: bb.widthM,
        footprintPoly: tpl.footprintPoly.map((p) => ({ ...p })),
        footprintHoles: tpl.footprintHoles?.map((h) => h.map((p) => ({ ...p }))),
        towerPoly: tpl.towerPoly?.map((p) => ({ ...p })),
        towerHoles: tpl.towerHoles?.map((h) => h.map((p) => ({ ...p }))),
        towerOffsetXM: tpl.towerOffsetXM,
        towerOffsetZM: tpl.towerOffsetZM,
        twinTowerPoly: tpl.twinTowerPoly?.map((p) => ({ ...p })),
        twinTowerFloors: tpl.twinTowerFloors,
        tierSteps: tpl.tierSteps?.map((s) => ({ ...s })),
      },
      `Đổi hình khối → ${tpl.name}`
    );
  };

  // Freeform polygon drawn on 2D Top View -> new Block!
  const handleCreateFromWorldPoly = (worldPoly: PolyPoint2D[]) => {
    const { posXM, posZM, footprintPoly } = worldPolyToBlockOrigin(worldPoly);
    const bb = polygonBounds(footprintPoly);
    const id = `blk-${Date.now()}`;
    const payload: Partial<BuildingBlockDef> = {
      id,
      name: `Khối tự vẽ ${draftBlocks.length + 1}`,
      shapeType: 'custom_poly',
      buildingArchetype: 'apt_midrise',
      facadeColor: '#0284c7',
      podiumFloors: 0,
      floorsAbove: 10,
      floorsBasement: 1,
      podiumFloorHeightM: 4.5,
      floorHeightM: 3.3,
      posXM,
      posZM,
      lengthM: bb.lengthM,
      widthM: bb.widthM,
      podiumLengthM: bb.lengthM,
      podiumWidthM: bb.widthM,
      footprintPoly,
    };
    if (onAddBlockFromPreset) {
      onAddBlockFromPreset(payload);
    } else {
      commitDraftBlocks([...draftBlocks, payload as BuildingBlockDef], 'Tạo Block từ nét vẽ tự do');
    }
    onSelectEntity(`block:${id}`);
    setToolMode('edit_vertex');
  };

  // Apply drawn tower polygon onto selected Block
  const handleApplyTowerPolyFromWorld = (blockId: string, worldPoly: PolyPoint2D[]) => {
    const blk = draftBlocks.find((b) => b.id === blockId);
    if (!blk) return;
    const localPts = worldPoly.map((wp) =>
      worldToLocalPoint(wp, blk.posXM ?? 0, blk.posZM ?? 0, blk.rotationDeg ?? 0)
    );
    const rec = recenterPolygon(localPts);
    updateBlockImmediateOrDebounced(
      blockId,
      {
        podiumFloors: Math.max(1, blk.podiumFloors || 2),
        floorsAbove: Math.max(blk.floorsAbove, (blk.podiumFloors || 2) + 5),
        towerPoly: rec.poly,
        towerOffsetXM: Number(rec.shiftX.toFixed(2)),
        towerOffsetZM: Number(rec.shiftZ.toFixed(2)),
        twinTowerPoly: undefined,
      },
      'Vẽ đa giác Khối Tháp độc lập'
    );
    setActiveLayer('tower');
    setToolMode('edit_vertex');
  };

  // Add context prop quickly
  const handleAddContextProp = (item: (typeof CONTEXT_PROPS)[number]) => {
    if (!onUpdateSceneProps) return;
    const cur = model.sceneProps ?? [];
    const offset = ((cur.length % 5) - 2) * 14;
    const nextProp: ScenePropDef = {
      id: `prop-${Date.now()}`,
      type: item.type,
      name: `${item.label} ${cur.length + 1}`,
      x: 0,
      z: 0,
      xM: offset,
      zM: site.depthM / 2 - 10,
      widthM: item.w,
      depthM: item.d,
      rotationDeg: 0,
      scale: 1,
      color: item.color,
    };
    onUpdateSceneProps([...cur, nextProp]);
    setShowContext(true);
  };

  // Filter presets
  const filteredPresets = useMemo(() => {
    const q = searchShape.trim().toLowerCase();
    if (q) {
      return MASSING_SHAPE_LIBRARY.filter(
        (p) => p.name.toLowerCase().includes(q) || p.group.toLowerCase().includes(q)
      );
    }
    return MASSING_SHAPE_LIBRARY.filter((p) => p.group === activeGroup);
  }, [activeGroup, searchShape]);

  // Selected block's active editable polygon layer
  const selectedPolys = selectedBlock ? resolveBlockFootprintPolys(selectedBlock) : null;
  const selectedMetrics = selectedBlock ? metricsByBlock.get(selectedBlock.id) : null;
  const canEditSeparateTower = Boolean(selectedBlock && selectedBlock.podiumFloors > 0);
  const effectiveEditLayer: ActivePolygonLayer =
    activeLayer === 'tower' && canEditSeparateTower ? 'tower' : 'podium';
  const editablePoly: PolyPoint2D[] = selectedPolys
    ? effectiveEditLayer === 'tower'
      ? selectedPolys.towerPoly
      : selectedPolys.podiumPoly
    : [];

  const toggleFullscreen = () => {
    if (!document.fullscreenElement && rootRef.current) {
      rootRef.current.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className="flex flex-col h-[calc(100vh-140px)] min-h-[600px] rounded-xl border border-slate-300 bg-white overflow-hidden shadow-sm"
    >
      {/* ── Top Massing Toolbar ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-slate-900 text-white border-b border-slate-700 text-xs">
        {/* Left: View mode + Drawing/Editing Tools */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex rounded overflow-hidden border border-slate-700">
            {(
              [
                { id: '2d', label: '2D Top', icon: Square },
                { id: 'split', label: 'Chia đôi 2D+3D', icon: Columns2 },
                { id: '3d', label: '3D Massing', icon: Box },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewportMode(id)}
                className={`px-2 py-1 flex items-center gap-1 font-medium ${
                  viewportMode === id ? 'bg-sky-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {label}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-slate-700 mx-0.5" />

          {(
            [
              { id: 'select', label: 'Chọn / Dời', icon: MousePointer2 },
              { id: 'rotate', label: 'Xoay', icon: RotateCw },
              { id: 'edit_vertex', label: 'Kéo đỉnh', icon: Move },
              { id: 'edit_edge', label: 'Kéo cạnh', icon: Grid3X3 },
              { id: 'draw_podium', label: 'Vẽ Block', icon: PenTool },
              { id: 'draw_tower', label: 'Vẽ Tháp', icon: Layers },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              disabled={id === 'draw_tower' && !selectedBlock}
              onClick={() => setToolMode(id)}
              title={id === 'draw_tower' && !selectedBlock ? 'Chọn 1 Block trước để vẽ khối tháp độc lập' : label}
              className={`px-2 py-1 rounded flex items-center gap-1 disabled:opacity-35 ${
                toolMode === id
                  ? 'bg-emerald-600 text-white font-semibold'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">{label}</span>
            </button>
          ))}
        </div>

        {/* Right: Snap, Undo/Redo, Toggles, Issues, Fullscreen */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={snapM}
            onChange={(e) => setSnapM(Number(e.target.value))}
            className="bg-slate-800 border border-slate-700 text-slate-100 rounded px-1.5 py-1 text-[11px]"
            title="Bước nhảy lưới (Snap)"
          >
            <option value={0}>Snap: Tự do</option>
            <option value={0.5}>Snap: 0.5m</option>
            <option value={1}>Snap: 1m</option>
            <option value={5}>Snap: 5m</option>
          </select>

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Hoàn tác (Undo)"
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Làm lại (Redo)"
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setShowFloorBands((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] ${
              showFloorBands ? 'bg-slate-700 text-sky-300' : 'bg-slate-800 text-slate-400'
            }`}
          >
            Vạch tầng
          </button>
          <button
            type="button"
            onClick={() => setShowContext((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 ${
              showContext ? 'bg-slate-700 text-emerald-300' : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Trees className="w-3 h-3" /> Cảnh quan
          </button>
          <button
            type="button"
            onClick={() => setWireframe((v) => !v)}
            className={`px-2 py-1 rounded text-[11px] ${
              wireframe ? 'bg-slate-700 text-amber-300' : 'bg-slate-800 text-slate-400'
            }`}
          >
            Wire
          </button>
          <button
            type="button"
            onClick={() => {
              setRightTab('validation');
              setRightOpen(true);
            }}
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 font-semibold ${
              validation.errorCount > 0
                ? 'bg-red-600 text-white'
                : validation.warnCount > 0
                ? 'bg-amber-600 text-white'
                : 'bg-emerald-700 text-white'
            }`}
          >
            <AlertTriangle className="w-3 h-3" />
            {validation.errorCount}L / {validation.warnCount}C
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700"
            title="Toàn màn hình"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* ── Main 3-Pane Studio Workspace ────────────────────────────────── */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* LEFT PANE: 34-Shape Library & Simple Context */}
        {leftOpen ? (
          <div className="w-60 shrink-0 border-r border-slate-200 bg-slate-50 flex flex-col min-h-0">
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-200 bg-white">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setLeftTab('shapes')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold ${
                    leftTab === 'shapes' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Hình khối ({MASSING_SHAPE_LIBRARY.length})
                </button>
                <button
                  type="button"
                  onClick={() => setLeftTab('context')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold ${
                    leftTab === 'context' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Cảnh quan
                </button>
              </div>
              <button
                type="button"
                onClick={() => setLeftOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
                title="Thu gọn thư viện"
              >
                <PanelLeftClose className="w-3.5 h-3.5" />
              </button>
            </div>

            {leftTab === 'shapes' ? (
              <div className="flex flex-col flex-1 min-h-0 p-2 gap-2">
                <input
                  type="text"
                  value={searchShape}
                  onChange={(e) => setSearchShape(e.target.value)}
                  placeholder="Tìm mẫu L, U, H, T, O, Z..."
                  className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                />
                {!searchShape && (
                  <div className="flex flex-wrap gap-1">
                    {MASSING_SHAPE_GROUPS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setActiveGroup(g.id)}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          activeGroup === g.id
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
                  {filteredPresets.map((tpl) => {
                    const area = getPresetFootprintAreaM2(tpl);
                    return (
                      <div
                        key={tpl.id}
                        className="flex items-center gap-2 p-1.5 rounded-lg border border-slate-200 bg-white hover:border-sky-400 transition-colors"
                      >
                        <PresetPolygonThumb preset={tpl} />
                        <div className="flex-1 min-w-0">
                          <div className="text-[11px] font-semibold text-slate-900 truncate">{tpl.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {area.toLocaleString('vi-VN')} m² · {tpl.floorsAbove}T
                            {tpl.podiumFloors > 0 ? ` (Đế ${tpl.podiumFloors}T)` : ''}
                          </div>
                          <div className="flex gap-1 mt-1">
                            <button
                              type="button"
                              onClick={() => handleAddPreset(tpl)}
                              className="px-1.5 py-0.5 text-[10px] rounded bg-slate-900 text-white hover:bg-sky-700 font-medium"
                            >
                              + Thêm
                            </button>
                            {selectedBlock && (
                              <button
                                type="button"
                                onClick={() => handleSwapShape(tpl)}
                                className="px-1.5 py-0.5 text-[10px] rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                              >
                                Đổi mẫu
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                <p className="text-[11px] text-slate-600">
                  Thêm bối cảnh đơn giản (không nặng GPU, cây xanh dùng InstancedMesh).
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {CONTEXT_PROPS.map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => handleAddContextProp(item)}
                      className="flex items-center justify-between px-2.5 py-2 rounded border border-slate-200 bg-white hover:border-emerald-400 text-left text-xs"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-800">
                        <span className="w-3 h-3 rounded-sm border border-slate-400" style={{ background: item.color }} />
                        {item.label}
                      </span>
                      <Plus className="w-3.5 h-3.5 text-slate-500" />
                    </button>
                  ))}
                </div>
                {(model.sceneProps ?? []).length > 0 && (
                  <div className="pt-2 border-t border-slate-200 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                      <span>Đã đặt ({(model.sceneProps ?? []).length})</span>
                      <button
                        type="button"
                        onClick={() => onUpdateSceneProps?.([])}
                        className="text-red-600 hover:underline font-normal"
                      >
                        Xóa hết
                      </button>
                    </div>
                    {(model.sceneProps ?? []).map((p) => (
                      <div key={p.id} className="flex items-center justify-between px-2 py-1 text-[11px] bg-white rounded border border-slate-200">
                        <span className="truncate">{p.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSceneProps?.((model.sceneProps ?? []).filter((x) => x.id !== p.id))
                          }
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLeftOpen(true)}
            className="w-7 shrink-0 border-r border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
            title="Mở thư viện hình khối"
          >
            <PanelLeftOpen className="w-4 h-4 text-slate-700" />
          </button>
        )}

        {/* CENTER VIEWPORT: 2D Top View / Split / 3D Massing */}
        <div className="flex-1 flex min-w-0 min-h-0 relative">
          {(viewportMode === '2d' || viewportMode === 'split') && (
            <div
              className={`${
                viewportMode === 'split' ? 'w-1/2 border-r border-slate-300' : 'w-full'
              } h-full min-w-0 relative`}
            >
              <TopViewPlanCanvas
                site={site}
                blocks={draftBlocks}
                metricsByBlock={metricsByBlock}
                land={model.land}
                validation={validation}
                sceneProps={model.sceneProps}
                showContext={showContext}
                selectedBlockId={selectedBlockId}
                activeLayer={effectiveEditLayer}
                toolMode={toolMode}
                snapM={snapM}
                onSelectBlock={(id) => onSelectEntity(id ? `block:${id}` : null)}
                onDraftBlockPatch={handleDraftBlockPatch}
                onCommitDraft={(label) => commitDraftBlocks(draftBlocksRef.current, label)}
                onCreateBlockFromPoly={handleCreateFromWorldPoly}
                onApplyTowerPolyFromWorld={handleApplyTowerPolyFromWorld}
                onCancelDraw={() => setToolMode('select')}
              />
              <div className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded bg-white/90 border border-slate-300 text-[10px] font-bold text-slate-700">
                MẶT BẰNG 2D (TOP VIEW) · {effectiveEditLayer === 'tower' ? 'Lớp: THÁP' : 'Lớp: ĐẾ / THÂN'}
              </div>
            </div>
          )}

          {(viewportMode === '3d' || viewportMode === 'split') && (
            <div
              className={`${
                viewportMode === 'split' ? 'w-1/2' : 'w-full'
              } h-full min-w-0 relative bg-slate-200`}
            >
              <div ref={canvasMountRef} className="w-full h-full" />

              {/* Compact Camera Presets (solid bg — NO backdrop-filter over WebGL!) */}
              <div className="absolute top-2 left-2 flex items-center gap-1 bg-slate-900/90 text-white rounded px-1.5 py-1 text-[10px]">
                {(
                  [
                    { id: 'iso', label: '3D' },
                    { id: 'top', label: 'Top' },
                    { id: 'front', label: 'Front' },
                    { id: 'side', label: 'Side' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => applyCamPreset(c.id)}
                    className="px-1.5 py-0.5 rounded hover:bg-slate-700 font-medium"
                  >
                    {c.label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={!selectedBlock}
                  onClick={() => applyCamPreset('focus')}
                  className="px-1.5 py-0.5 rounded hover:bg-slate-700 disabled:opacity-35 flex items-center gap-0.5"
                  title="Phóng vào Block đang chọn"
                >
                  <Focus className="w-3 h-3" /> Focus
                </button>
              </div>

              {/* Project live summary badge (solid bg) */}
              <div className="pointer-events-none absolute top-2 right-2 px-2.5 py-1 rounded bg-white/95 border border-slate-300 text-[10px] text-slate-800 font-mono">
                {draftBlocks.length} Block · MĐXD {summary.actualPodiumDensityPct}% · FAR {summary.actualFar} · GFA{' '}
                {summary.totalGfaM2.toLocaleString('vi-VN')} m²
              </div>

              {/* Drag HUD updated via DOM ref (zero React re-renders per frame!) */}
              <div
                ref={dragHudRef}
                className="pointer-events-none absolute bottom-2 left-2 px-2 py-0.5 rounded bg-slate-900/90 text-white text-[11px] font-mono"
              >
                {site.widthM}×{site.depthM}m · Kéo thả trực tiếp
              </div>
            </div>
          )}
        </div>

        {/* RIGHT PANE: Block List, Exact Numeric Inspector, Vertex Table & Validation */}
        {rightOpen ? (
          <div className="w-72 shrink-0 border-l border-slate-200 bg-slate-50 flex flex-col min-h-0">
            <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-200 bg-white">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setRightTab('inspector')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold ${
                    rightTab === 'inspector' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Thuộc tính
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab('validation')}
                  className={`px-2 py-1 rounded text-[11px] font-semibold ${
                    rightTab === 'validation' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Kiểm tra ({validation.errorCount + validation.warnCount})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <PanelRightClose className="w-3.5 h-3.5" />
              </button>
            </div>

            {rightTab === 'inspector' ? (
              <div className="flex-1 overflow-y-auto p-2 space-y-3 text-xs">
                {/* Block List */}
                <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-[11px]">
                      Danh sách Block ({draftBlocks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleAddPreset(MASSING_SHAPE_LIBRARY[0])
                      }
                      className="px-1.5 py-0.5 rounded bg-sky-600 text-white text-[10px] font-semibold hover:bg-sky-700"
                    >
                      + Block mới
                    </button>
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {draftBlocks.map((b) => {
                      const m = metricsByBlock.get(b.id);
                      const isSel = b.id === selectedBlockId;
                      const isErr =
                        validation.overlappingBlockIds.has(b.id) ||
                        validation.outOfSiteBlockIds.has(b.id);
                      return (
                        <div
                          key={b.id}
                          onClick={() => onSelectEntity(`block:${b.id}`)}
                          className={`flex items-center justify-between px-2 py-1 rounded cursor-pointer border text-[11px] ${
                            isSel
                              ? 'bg-sky-50 border-sky-400 text-sky-950 font-semibold'
                              : isErr
                              ? 'bg-red-50 border-red-300 text-red-900'
                              : 'bg-slate-50 border-transparent hover:bg-slate-100'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ background: b.facadeColor }}
                            />
                            <span className="truncate">{b.name}</span>
                          </span>
                          <span className="flex items-center gap-1 shrink-0 text-[10px] text-slate-500">
                            {m ? `${m.totalGfaM2.toLocaleString('vi-VN')}` : ''}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                updateBlockImmediateOrDebounced(
                                  b.id,
                                  { hiddenIn3d: !b.hiddenIn3d },
                                  b.hiddenIn3d ? 'Hiện Block' : 'Ẩn Block'
                                );
                              }}
                              className="p-0.5 hover:text-slate-900"
                            >
                              {b.hiddenIn3d ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Block Inspector */}
                {selectedBlock && selectedMetrics && selectedPolys ? (
                  <>
                    <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={selectedBlock.name}
                          onChange={(e) =>
                            updateBlockImmediateOrDebounced(
                              selectedBlock.id,
                              { name: e.target.value },
                              'Đổi tên Block',
                              true
                            )
                          }
                          className="flex-1 px-2 py-1 border border-slate-300 rounded font-semibold text-xs"
                        />
                        {onDuplicateBlock && (
                          <button
                            type="button"
                            onClick={() => onDuplicateBlock(selectedBlock.id)}
                            title="Nhân bản Block"
                            className="p-1.5 rounded border border-slate-300 hover:bg-slate-100"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onRemoveBlock && draftBlocks.length > 1 && (
                          <button
                            type="button"
                            onClick={() => onRemoveBlock(selectedBlock.id)}
                            title="Xóa Block"
                            className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Layer switcher when podium exists */}
                      {canEditSeparateTower && (
                        <div className="flex rounded overflow-hidden border border-slate-300 text-[11px]">
                          <button
                            type="button"
                            onClick={() => setActiveLayer('podium')}
                            className={`flex-1 py-1 font-semibold ${
                              effectiveEditLayer === 'podium'
                                ? 'bg-slate-900 text-white'
                                : 'bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Đa giác Đế ({selectedPolys.podiumPoly.length} đỉnh)
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveLayer('tower')}
                            className={`flex-1 py-1 font-semibold ${
                              effectiveEditLayer === 'tower'
                                ? 'bg-slate-900 text-white'
                                : 'bg-white text-slate-600 hover:bg-slate-100'
                            }`}
                          >
                            Đa giác Tháp ({selectedPolys.towerPoly.length} đỉnh)
                          </button>
                        </div>
                      )}

                      {/* Position & Rotation */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Tâm X (m)</span>
                          <input
                            type="number"
                            step={0.5}
                            value={selectedBlock.posXM ?? 0}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { posXM: Number(e.target.value) || 0 },
                                'Nhập tâm X',
                                true
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Tâm Z (m)</span>
                          <input
                            type="number"
                            step={0.5}
                            value={selectedBlock.posZM ?? 0}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { posZM: Number(e.target.value) || 0 },
                                'Nhập tâm Z',
                                true
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Xoay (°)</span>
                          <input
                            type="number"
                            step={5}
                            value={selectedBlock.rotationDeg ?? 0}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { rotationDeg: Number(e.target.value) || 0 },
                                'Xoay Block',
                                true
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                      </div>

                      {/* Bounding Box Resize (preserves polygon shape!) */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="block">
                          <span className="text-[10px] text-slate-500">
                            Dài bao X ({effectiveEditLayer === 'tower' ? 'Tháp' : 'Đế'}, m)
                          </span>
                          <input
                            type="number"
                            min={3}
                            step={1}
                            value={
                              effectiveEditLayer === 'tower'
                                ? selectedMetrics.lengthM
                                : selectedMetrics.podiumLengthM
                            }
                            onChange={(e) => {
                              const val = Math.max(3, Number(e.target.value) || 3);
                              const curW =
                                effectiveEditLayer === 'tower'
                                  ? selectedMetrics.widthM
                                  : selectedMetrics.podiumWidthM;
                              const patch = resizeBlockPolygonToDims(
                                selectedBlock,
                                effectiveEditLayer,
                                val,
                                curW
                              );
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                patch,
                                'Co giãn chiều dài X',
                                true
                              );
                            }}
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">
                            Rộng bao Z ({effectiveEditLayer === 'tower' ? 'Tháp' : 'Đế'}, m)
                          </span>
                          <input
                            type="number"
                            min={3}
                            step={1}
                            value={
                              effectiveEditLayer === 'tower'
                                ? selectedMetrics.widthM
                                : selectedMetrics.podiumWidthM
                            }
                            onChange={(e) => {
                              const val = Math.max(3, Number(e.target.value) || 3);
                              const curL =
                                effectiveEditLayer === 'tower'
                                  ? selectedMetrics.lengthM
                                  : selectedMetrics.podiumLengthM;
                              const patch = resizeBlockPolygonToDims(
                                selectedBlock,
                                effectiveEditLayer,
                                curL,
                                val
                              );
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                patch,
                                'Co giãn chiều rộng Z',
                                true
                              );
                            }}
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                      </div>

                      {/* Floors & Heights */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Tầng đế</span>
                          <input
                            type="number"
                            min={0}
                            max={12}
                            value={selectedBlock.podiumFloors}
                            onChange={(e) => {
                              const pf = Math.max(0, Math.round(Number(e.target.value) || 0));
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                {
                                  podiumFloors: pf,
                                  floorsAbove: Math.max(selectedBlock.floorsAbove, pf + 1),
                                },
                                'Sửa số tầng đế'
                              );
                            }}
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Tổng tầng nổi</span>
                          <input
                            type="number"
                            min={1}
                            max={80}
                            value={selectedBlock.floorsAbove}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { floorsAbove: Math.max(1, Math.round(Number(e.target.value) || 1)) },
                                'Sửa tổng số tầng'
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Tầng hầm</span>
                          <input
                            type="number"
                            min={0}
                            max={6}
                            value={selectedBlock.floorsBasement}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { floorsBasement: Math.max(0, Math.round(Number(e.target.value) || 0)) },
                                'Sửa số tầng hầm'
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Cao tầng đế (m)</span>
                          <input
                            type="number"
                            step={0.1}
                            min={2.6}
                            value={selectedBlock.podiumFloorHeightM ?? 4.5}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { podiumFloorHeightM: Math.max(2.6, Number(e.target.value) || 4.5) },
                                'Sửa chiều cao tầng đế',
                                true
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] text-slate-500">Cao tầng điển hình (m)</span>
                          <input
                            type="number"
                            step={0.1}
                            min={2.4}
                            value={selectedBlock.floorHeightM ?? 3.3}
                            onChange={(e) =>
                              updateBlockImmediateOrDebounced(
                                selectedBlock.id,
                                { floorHeightM: Math.max(2.4, Number(e.target.value) || 3.3) },
                                'Sửa chiều cao tầng',
                                true
                              )
                            }
                            className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                          />
                        </label>
                      </div>

                      {/* Color swatches */}
                      <div className="flex items-center gap-1 flex-wrap pt-1">
                        {COLOR_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onClick={() =>
                              updateBlockImmediateOrDebounced(selectedBlock.id, { facadeColor: c }, 'Đổi màu khối')
                            }
                            className={`w-4 h-4 rounded-sm border ${
                              selectedBlock.facadeColor === c ? 'ring-2 ring-sky-500 border-white' : 'border-slate-300'
                            }`}
                            style={{ background: c }}
                          />
                        ))}
                        <label className="ml-auto flex items-center gap-1 text-[10px] text-slate-600 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={showBasement}
                            onChange={(e) => setShowBasement(e.target.checked)}
                          />
                          Hiện hầm
                        </label>
                      </div>
                    </div>

                    {/* Read-only Live Shoelace Computed Metrics */}
                    <div className="bg-sky-50/70 rounded-lg border border-sky-200 p-2 space-y-1 text-[11px]">
                      <div className="font-bold text-sky-900">Chỉ tiêu Shoelace (Tự tính)</div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 font-mono">
                        <span className="text-slate-600">DT đế/thân:</span>
                        <span className="text-right font-semibold">
                          {selectedMetrics.podiumFootprintM2.toLocaleString('vi-VN')} m²
                        </span>
                        <span className="text-slate-600">DT tháp:</span>
                        <span className="text-right font-semibold">
                          {selectedMetrics.towerFootprintM2.toLocaleString('vi-VN')} m²
                        </span>
                        <span className="text-slate-600">Chiều cao:</span>
                        <span className="text-right font-semibold">{selectedMetrics.heightM} m</span>
                        <span className="text-slate-600">GFA khối đế:</span>
                        <span className="text-right">{selectedMetrics.podiumGfaM2.toLocaleString('vi-VN')} m²</span>
                        <span className="text-slate-600">GFA khối tháp:</span>
                        <span className="text-right">{selectedMetrics.towerGfaM2.toLocaleString('vi-VN')} m²</span>
                        <span className="text-slate-800 font-semibold">Tổng GFA:</span>
                        <span className="text-right font-bold text-sky-900">
                          {selectedMetrics.totalGfaM2.toLocaleString('vi-VN')} m²
                        </span>
                      </div>
                      {qtoReviewCount > 0 && (
                        <div className="mt-1 pt-1 border-t border-sky-200 text-[10px] text-amber-800">
                          ⚠ {qtoReviewCount} dòng QTO cần rà soát khối lượng (đơn giá đã khóa được giữ nguyên).
                        </div>
                      )}
                    </div>

                    {/* Editable Vertex Coordinates Table */}
                    <div className="bg-white rounded-lg border border-slate-200 p-2 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800 text-[11px]">
                          Tọa độ đỉnh ({effectiveEditLayer === 'tower' ? 'Tháp' : 'Đế'} · {editablePoly.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const next = insertVertexOnEdge(editablePoly, editablePoly.length - 1);
                            const patch =
                              effectiveEditLayer === 'tower'
                                ? { towerPoly: next }
                                : { footprintPoly: next, shapeType: 'custom_poly' as const };
                            updateBlockImmediateOrDebounced(selectedBlock.id, patch, 'Thêm đỉnh đa giác');
                          }}
                          className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold"
                        >
                          + Đỉnh
                        </button>
                      </div>
                      <div className="max-h-40 overflow-y-auto space-y-1">
                        {editablePoly.map((pt, vi) => (
                          <div key={vi} className="flex items-center gap-1 font-mono text-[10px]">
                            <span className="w-5 text-slate-400">#{vi + 1}</span>
                            <input
                              type="number"
                              step={0.5}
                              value={pt.x}
                              onChange={(e) => {
                                const nx = Number(e.target.value) || 0;
                                const next = editablePoly.map((p, i) => (i === vi ? { ...p, x: nx } : p));
                                const patch =
                                  effectiveEditLayer === 'tower'
                                    ? { towerPoly: next }
                                    : { footprintPoly: next, shapeType: 'custom_poly' as const };
                                updateBlockImmediateOrDebounced(selectedBlock.id, patch, 'Sửa tọa độ đỉnh', true);
                              }}
                              className="flex-1 px-1 py-0.5 border border-slate-300 rounded w-14"
                            />
                            <input
                              type="number"
                              step={0.5}
                              value={pt.z}
                              onChange={(e) => {
                                const nz = Number(e.target.value) || 0;
                                const next = editablePoly.map((p, i) => (i === vi ? { ...p, z: nz } : p));
                                const patch =
                                  effectiveEditLayer === 'tower'
                                    ? { towerPoly: next }
                                    : { footprintPoly: next, shapeType: 'custom_poly' as const };
                                updateBlockImmediateOrDebounced(selectedBlock.id, patch, 'Sửa tọa độ đỉnh', true);
                              }}
                              className="flex-1 px-1 py-0.5 border border-slate-300 rounded w-14"
                            />
                            <button
                              type="button"
                              disabled={editablePoly.length <= 3}
                              onClick={() => {
                                const next = deleteVertexAt(editablePoly, vi);
                                const patch =
                                  effectiveEditLayer === 'tower'
                                    ? { towerPoly: next }
                                    : { footprintPoly: next, shapeType: 'custom_poly' as const };
                                updateBlockImmediateOrDebounced(selectedBlock.id, patch, 'Xóa đỉnh đa giác');
                              }}
                              className="p-0.5 text-slate-400 hover:text-red-600 disabled:opacity-25"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const bb = polygonBounds(editablePoly);
                          const rect = makeRectPolygon(Math.max(4, bb.lengthM), Math.max(4, bb.widthM));
                          const patch =
                            effectiveEditLayer === 'tower'
                              ? { towerPoly: rect }
                              : { footprintPoly: rect, footprintHoles: undefined, shapeType: 'rect' as const };
                          updateBlockImmediateOrDebounced(selectedBlock.id, patch, 'Đặt lại hình chữ nhật');
                        }}
                        className="w-full py-1 rounded border border-slate-300 text-[10px] text-slate-600 hover:bg-slate-100"
                      >
                        Đặt lại về hình chữ nhật ({Math.round(polygonAreaM2(editablePoly))} m²)
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="bg-white rounded-lg border border-slate-200 p-3 text-slate-600 space-y-2">
                    <div className="font-semibold text-slate-800">Thông số khu đất (mét thực)</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="block">
                        <span className="text-[10px] text-slate-500">Ngang X (m)</span>
                        <input
                          type="number"
                          min={20}
                          value={site.widthM}
                          onChange={(e) => {
                            const nw = Math.max(20, Number(e.target.value) || site.widthM);
                            onUpdateLand?.({ siteWidthM: nw, siteAreaM2: Math.round(nw * site.depthM) });
                          }}
                          className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[10px] text-slate-500">Sâu Z (m)</span>
                        <input
                          type="number"
                          min={20}
                          value={site.depthM}
                          onChange={(e) => {
                            const nd = Math.max(20, Number(e.target.value) || site.depthM);
                            onUpdateLand?.({ siteDepthM: nd, siteAreaM2: Math.round(site.widthM * nd) });
                          }}
                          className="w-full px-1.5 py-0.5 border border-slate-300 rounded font-mono text-[11px]"
                        />
                      </label>
                    </div>
                    <p className="text-[11px] text-slate-500 pt-1">
                      Chọn 1 Block trên 2D/3D để chỉnh sửa đỉnh, cạnh, tọa độ, hoặc chọn công cụ <strong>Vẽ Block</strong> để vẽ tự do.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              /* Spatial Validation Tab */
              <div className="flex-1 overflow-y-auto p-2 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-1.5">
                  <div className="p-2 rounded bg-red-50 border border-red-200 text-center">
                    <div className="text-lg font-bold text-red-700">{validation.errorCount}</div>
                    <div className="text-[10px] text-red-600">Lỗi hình học</div>
                  </div>
                  <div className="p-2 rounded bg-amber-50 border border-amber-200 text-center">
                    <div className="text-lg font-bold text-amber-700">{validation.warnCount}</div>
                    <div className="text-[10px] text-amber-600">Cảnh báo</div>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  Kiểm tra theo tọa độ đa giác thực (L/U/H/T/O/Z). Hệ thống chỉ cảnh báo, không tự động sửa số liệu người dùng.
                </p>
                {validation.issues.length === 0 ? (
                  <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px]">
                    Không phát hiện chồng lấn, vượt ranh đất hoặc vi phạm khoảng lùi.
                  </div>
                ) : (
                  validation.issues.map((issue) => (
                    <div
                      key={issue.id}
                      onClick={() => {
                        if (issue.blockIds[0]) onSelectEntity(`block:${issue.blockIds[0]}`);
                      }}
                      className={`p-2 rounded border cursor-pointer text-[11px] ${
                        issue.severity === 'error'
                          ? 'bg-red-50 border-red-200 text-red-900'
                          : issue.severity === 'warn'
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : 'bg-sky-50 border-sky-200 text-sky-900'
                      }`}
                    >
                      <div className="font-semibold">{issue.title}</div>
                      <div className="text-[10px] opacity-85 mt-0.5">{issue.detail}</div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setRightOpen(true)}
            className="w-7 shrink-0 border-l border-slate-200 bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
            title="Mở bảng thuộc tính"
          >
            <PanelRightOpen className="w-4 h-4 text-slate-700" />
          </button>
        )}
      </div>
    </div>
  );
}
