import {
  Box,
  Camera,
  ChevronDown,
  ChevronUp,
  Layers,
  Move,
  Orbit,
  PenTool,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Trees,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { getDefaultPhasesAndBlocks, getDefaultSceneProps } from '../../data/vnLegalNorms';
import type {
  BuildingBlockDef,
  BuildingShapeType,
  ConstructionPhaseDef,
  FsResult,
  LandAssumptions,
  PolyPoint2D,
  ProjectModel,
  ScenePropDef,
  ScenePropType,
} from '../../types/fs';
import { fmtBillion, fmtNumber, fmtPct } from '../../utils/format';
import {
  addArchitecturalRooftop,
  ARCHITECTURAL_SWATCHES,
  buildExtrudedPolyBlock,
  buildSceneProp,
  createConcretePodiumTexture,
  createFacadeWindowTexture,
  createNaturalLawnTexture,
  PROP_LIBRARY_META,
  SHAPE_OPTIONS,
} from './sceneProps';
import {
  computeBlockMetrics,
  computeProjectPlanningSummary,
  ensureBlockArchitecturalParams,
  patchModelWithSyncedBlocks,
} from '../../utils/planningSync';

export type Scene3DMode = 'massing' | 'schedule3d' | 'capex3d' | 'cashflow3d';
export type LightingPreset = 'day' | 'golden' | 'twilight' | 'overcast';
export type RenderStyle = 'pbr' | 'cad' | 'xray';
export type CameraPreset = 'persp' | 'top' | 'front' | 'iso';
export type DockTab = 'blocks' | 'draw' | 'context' | 'look';

interface Overview3DSceneProps {
  model: ProjectModel;
  result: FsResult;
  onUpdateLand?: (patch: Partial<LandAssumptions>) => void;
  onUpdateProject?: (patch: Partial<ProjectModel>) => void;
  compact?: boolean;
  defaultShowBuilder?: boolean;
  readOnly?: boolean;
  hideModeSwitcher?: boolean;
  compactOverlay?: boolean;
  heightClass?: string;
  selectedBlockId?: string | null;
  onSelectBlock?: (id: string | null) => void;
}

interface InspectInfo {
  title: string;
  subtitle: string;
  badge?: string;
  badgeTone?: 'ok' | 'warn';
  lines: Array<{ label: string; value: string }>;
}

interface DragTargetMeta {
  kind: 'block' | 'prop';
  id: string;
}

const MODE_LABELS: Array<{ id: Scene3DMode; label: string }> = [
  { id: 'massing', label: 'BIM 3D' },
  { id: 'schedule3d', label: 'Tiến độ 3D' },
  { id: 'capex3d', label: 'Nhu cầu vốn' },
  { id: 'cashflow3d', label: 'Dòng tiền' },
];

const LIGHTING_PRESETS: Record<
  LightingPreset,
  {
    label: string;
    bg: number;
    fogNear: number;
    fogFar: number;
    hemiSky: number;
    hemiGround: number;
    hemiInt: number;
    keyColor: number;
    keyInt: number;
    keyElev: number;
    rimColor: number;
    rimInt: number;
    exposure: number;
  }
> = {
  day: {
    label: 'Ban ngày',
    bg: 0xe6eff8,
    fogNear: 68,
    fogFar: 165,
    hemiSky: 0xdbeafe,
    hemiGround: 0xcbd5e1,
    hemiInt: 0.9,
    keyColor: 0xfffaf0,
    keyInt: 2.55,
    keyElev: 36,
    rimColor: 0xbae6fd,
    rimInt: 0.72,
    exposure: 1.06,
  },
  golden: {
    label: 'Hoàng hôn',
    bg: 0xf4dec7,
    fogNear: 58,
    fogFar: 148,
    hemiSky: 0xfde68a,
    hemiGround: 0x94a3b8,
    hemiInt: 0.82,
    keyColor: 0xfdba74,
    keyInt: 3.15,
    keyElev: 18,
    rimColor: 0x93c5fd,
    rimInt: 0.72,
    exposure: 1.08,
  },
  twilight: {
    label: 'Đêm đèn',
    bg: 0x0f172a,
    fogNear: 52,
    fogFar: 140,
    hemiSky: 0x334155,
    hemiGround: 0x090d16,
    hemiInt: 0.75,
    keyColor: 0x93c5fd,
    keyInt: 1.35,
    keyElev: 26,
    rimColor: 0x38bdf8,
    rimInt: 0.85,
    exposure: 1.15,
  },
  overcast: {
    label: 'Dịu mát',
    bg: 0xe5e9f0,
    fogNear: 64,
    fogFar: 155,
    hemiSky: 0xf1f5f9,
    hemiGround: 0xcbd5e1,
    hemiInt: 1.18,
    keyColor: 0xf8fafc,
    keyInt: 1.55,
    keyElev: 42,
    rimColor: 0xcbd5e1,
    rimInt: 0.5,
    exposure: 1.02,
  },
};

const GROUP_COLORS: Record<string, number> = {
  land: 0x312e81,
  construction: 0x0f766e,
  equipment: 0x0e7490,
  qlda: 0x475569,
  consulting: 0x0369a1,
  other: 0xb45309,
};

const DRAW_PRESETS: Array<{ label: string; pts: PolyPoint2D[] }> = [
  {
    label: 'Ngũ giác',
    pts: [
      { x: 0, z: -2.4 },
      { x: 2.3, z: -0.7 },
      { x: 1.4, z: 2.0 },
      { x: -1.4, z: 2.0 },
      { x: -2.3, z: -0.7 },
    ],
  },
  {
    label: 'Tam giác',
    pts: [
      { x: 0, z: -2.5 },
      { x: 2.4, z: 2.0 },
      { x: -2.4, z: 2.0 },
    ],
  },
  {
    label: 'Chữ Z',
    pts: [
      { x: -2.4, z: -2.0 },
      { x: 0.8, z: -2.0 },
      { x: 0.8, z: -0.4 },
      { x: 2.4, z: -0.4 },
      { x: 2.4, z: 2.0 },
      { x: -0.8, z: 2.0 },
      { x: -0.8, z: 0.4 },
      { x: -2.4, z: 0.4 },
    ],
  },
  {
    label: 'Lục giác',
    pts: [
      { x: -1.4, z: -2.3 },
      { x: 1.4, z: -2.3 },
      { x: 2.6, z: 0 },
      { x: 1.4, z: 2.3 },
      { x: -1.4, z: 2.3 },
      { x: -2.6, z: 0 },
    ],
  },
];

function makeLabelSprite(text: string, color = '#0f172a', bg = 'rgba(255,255,255,0.95)'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 340;
  canvas.height = 68;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = bg;
  ctx.strokeStyle = 'rgba(15,23,42,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(6, 10, 328, 48, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '600 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 29), 170, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(6.2, 1.24, 1);
  return sprite;
}

function createSiteGridTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#edf2f7';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  const step = size / 8;
  for (let i = 0; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * step);
    ctx.lineTo(size, i * step);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (mat) {
      const mats = Array.isArray(mat) ? mat : [mat];
      for (const m of mats) {
        const anyM = m as unknown as { map?: THREE.Texture };
        if (anyM.map) anyM.map.dispose();
        m.dispose();
      }
    }
  });
  group.clear();
}

function addFloorBands(
  parent: THREE.Group,
  w: number,
  d: number,
  x: number,
  z: number,
  yBase: number,
  height: number,
  floors: number,
  mat: THREE.Material
) {
  const stepCount = Math.min(Math.max(1, floors), Math.max(1, Math.floor(height / 0.48)));
  const bandH = Math.max(0.05, Math.min(0.1, height * 0.04));
  for (let i = 1; i <= stepCount; i++) {
    const y = yBase + (i / stepCount) * height;
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, bandH, d + 0.14), mat);
    band.position.set(x, y, z);
    parent.add(band);
  }
}

export function Overview3DScene({
  model,
  result,
  onUpdateLand,
  onUpdateProject,
  compact = false,
  defaultShowBuilder = false,
  readOnly = false,
  hideModeSwitcher = false,
  compactOverlay = false,
  heightClass,
  selectedBlockId,
  onSelectBlock,
}: Overview3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<Scene3DMode>('massing');
  const [tool, setTool] = useState<'orbit' | 'move'>('orbit');
  const [dockOpen, setDockOpen] = useState<boolean>(!compactOverlay);
  const [builderOpen, setBuilderOpen] = useState<boolean>(readOnly ? false : defaultShowBuilder);
  const [builderTab, setBuilderTab] = useState<DockTab>('blocks');
  const [inspect, setInspect] = useState<InspectInfo | null>(null);
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('pbr');
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const selectedDragId = selectedBlockId !== undefined ? selectedBlockId : internalSelectedId;
  const setSelectedDragId = (id: string | null) => {
    setInternalSelectedId(id);
    if (onSelectBlock) {
      if (id === null || activeBlocksRef.current.some((b) => b.id === id)) {
        onSelectBlock(id);
      }
    }
  };

  // Lighting & shadow controls
  const [lightingPreset, setLightingPreset] = useState<LightingPreset>('day');
  const [shadowEnabled, setShadowEnabled] = useState<boolean>(true);
  const [sunAngleDeg, setSunAngleDeg] = useState<number>(42);

  // Custom 2D polygon drawer state
  const [drawPoints, setDrawPoints] = useState<PolyPoint2D[]>(DRAW_PRESETS[0].pts);
  const [drawName, setDrawName] = useState<string>('Khối tự vẽ');
  const [drawFloors, setDrawFloors] = useState<number>(16);
  const [drawPodiumFloors, setDrawPodiumFloors] = useState<number>(2);
  const [drawColor, setDrawColor] = useState<string>('#0f766e');
  const [drawStartMonth, setDrawStartMonth] = useState<number>(4);
  const [drawDurationMonths, setDrawDurationMonths] = useState<number>(18);

  const land = model.land;
  const totalMonths = Math.max(12, Math.round(result.metrics.totalDurationMonths || 36));
  const [currentMonth, setCurrentMonth] = useState<number>(totalMonths);

  useEffect(() => {
    setCurrentMonth((prev) => (prev > totalMonths ? totalMonths : Math.max(0, prev)));
  }, [totalMonths]);

  const { phases: activePhases, blocks: activeBlocks } = useMemo(
    () => getDefaultPhasesAndBlocks(model),
    [model]
  );

  const activeProps: ScenePropDef[] = useMemo(() => {
    if (Array.isArray(model.sceneProps)) return model.sceneProps;
    return getDefaultSceneProps(model.category);
  }, [model.sceneProps, model.category]);

  const showSiteContext = model.showSiteContext !== false;

  const projectIdRef = useRef(model.id);
  useEffect(() => {
    if (projectIdRef.current !== model.id) {
      projectIdRef.current = model.id;
      setCurrentMonth(totalMonths);
      setInspect(null);
      setSelectedDragId(null);
    }
  }, [model.id, totalMonths]);

  const readOnlyRef = useRef(readOnly);
  readOnlyRef.current = readOnly;
  const toolRef = useRef(tool);
  toolRef.current = readOnly ? 'orbit' : tool;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const activeBlocksRef = useRef(activeBlocks);
  activeBlocksRef.current = activeBlocks;
  const activePhasesRef = useRef(activePhases);
  activePhasesRef.current = activePhases;
  const activePropsRef = useRef(activeProps);
  activePropsRef.current = activeProps;
  const onUpdateProjectRef = useRef(onUpdateProject);
  onUpdateProjectRef.current = onUpdateProject;
  const onSelectBlockRef = useRef(onSelectBlock);
  onSelectBlockRef.current = onSelectBlock;

  const savePhasesAndBlocks = (
    nextPhases: ConstructionPhaseDef[],
    nextBlocks: BuildingBlockDef[]
  ) => {
    const normalized = ensureBlockArchitecturalParams(nextBlocks, model.land);
    onUpdateProject?.(patchModelWithSyncedBlocks(model, normalized, nextPhases));
  };

  const saveSceneProps = (nextProps: ScenePropDef[]) => {
    onUpdateProject?.({ sceneProps: nextProps });
  };

  const handleAddPhase = () => {
    const idx = activePhases.length + 1;
    const colors = ['#0f766e', '#1e3a5f', '#b45309', '#0284c7', '#475569'];
    const newPhase: ConstructionPhaseDef = {
      id: `cp-${Date.now()}`,
      name: `Giai đoạn ${idx}`,
      startMonth: Math.min(totalMonths - 6, (idx - 1) * 8),
      durationMonths: 18,
      color: colors[(idx - 1) % colors.length],
    };
    savePhasesAndBlocks([...activePhases, newPhase], activeBlocks);
  };

  const handleAddBlock = (shapeType?: BuildingShapeType) => {
    const idx = activeBlocks.length + 1;
    const ph = activePhases[0];
    const chosenShape =
      shapeType ?? (land.shapeType === 'industrial_hall' ? 'industrial_hall' : 'rect');
    const existingNorm = ensureBlockArchitecturalParams(activeBlocks, land);
    const avgPodArea = Math.round(
      existingNorm.reduce((s, b) => s + (b.podiumAreaM2 ?? 600), 0) / Math.max(1, existingNorm.length)
    );
    const avgTowArea = Math.round(
      existingNorm.reduce((s, b) => s + (b.towerAreaM2 ?? 450), 0) / Math.max(1, existingNorm.length)
    );
    const newBlock: BuildingBlockDef = {
      id: `blk-${Date.now()}`,
      name: `Block ${String.fromCharCode(64 + ((idx - 1) % 26) + 1)}${idx > 26 ? idx : ''}`,
      phaseId: ph?.id ?? 'cp-1',
      startMonth: ph ? ph.startMonth : 0,
      durationMonths: ph ? ph.durationMonths : Math.min(20, totalMonths),
      rotationDeg: 0,
      shapeType: chosenShape,
      offsetX: (idx % 2 === 0 ? 1 : -1) * Math.min(6.0, 2.8 + (idx - 1) * 0.8),
      offsetZ: ((idx % 3) - 1) * 2.2,
      widthScale: 0.78,
      depthScale: 0.78,
      podiumFloors: Math.min(3, land.podiumFloors ?? 2),
      floorsAbove: Math.max(2, land.floorsAbove),
      floorsBasement: land.floorsBasement,
      podiumAreaM2: Math.max(120, Math.round(avgPodArea * 0.85)),
      towerAreaM2: Math.max(100, Math.round(avgTowArea * 0.85)),
      podiumFloorHeightM: land.podiumFloorHeightM || 4.5,
      floorHeightM: land.floorHeightM || 3.3,
      facadeColor: ARCHITECTURAL_SWATCHES[(idx - 1) % ARCHITECTURAL_SWATCHES.length],
      linkedProductId: model.products[0]?.id,
    };
    savePhasesAndBlocks(activePhases, [...existingNorm, newBlock]);
    setSelectedDragId(newBlock.id);
  };

  const handleCreateCustomPolyBlock = () => {
    if (drawPoints.length < 3) return;
    const idx = activeBlocks.length + 1;
    const ph = activePhases[0];
    const existingNorm = ensureBlockArchitecturalParams(activeBlocks, land);
    const newBlock: BuildingBlockDef = {
      id: `blk-poly-${Date.now()}`,
      name: drawName.trim() || `Khối tự vẽ ${idx}`,
      phaseId: ph?.id ?? 'cp-1',
      startMonth: Math.max(0, drawStartMonth),
      durationMonths: Math.max(1, drawDurationMonths),
      rotationDeg: 0,
      shapeType: 'custom_poly',
      customPoints: drawPoints.map((p) => ({ x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) })),
      offsetX: (idx % 2 === 0 ? 1 : -1) * 2.5,
      offsetZ: 0,
      widthScale: 1,
      depthScale: 1,
      podiumFloors: Math.max(0, drawPodiumFloors),
      floorsAbove: Math.max(1, drawFloors),
      floorsBasement: land.floorsBasement,
      podiumAreaM2: 650,
      towerAreaM2: 520,
      podiumFloorHeightM: land.podiumFloorHeightM || 4.5,
      floorHeightM: land.floorHeightM || 3.3,
      facadeColor: drawColor,
      linkedProductId: model.products[0]?.id,
    };
    savePhasesAndBlocks(activePhases, [...existingNorm, newBlock]);
    setSelectedDragId(newBlock.id);
    setBuilderTab('blocks');
  };

  const handleAddSceneProp = (type: ScenePropType) => {
    const meta = PROP_LIBRARY_META.find((p) => p.type === type)!;
    const count = activeProps.filter((p) => p.type === type).length + 1;
    const angle = (activeProps.length * 1.15) % (Math.PI * 2);
    const dist = type === 'river' || type === 'road' ? 12.5 : 10.5 + (count % 3) * 2.2;
    const newProp: ScenePropDef = {
      id: `sp-${type}-${Date.now()}`,
      type,
      name: `${meta.label} ${count}`,
      x: Number((Math.cos(angle) * dist).toFixed(1)),
      z: Number((Math.sin(angle) * dist).toFixed(1)),
      rotationDeg: 0,
      scale: meta.defaultScale,
      color: meta.defaultColor,
    };
    saveSceneProps([...activeProps, newProp]);
    setSelectedDragId(newProp.id);
  };

  const updateProp = (id: string, patch: Partial<ScenePropDef>) => {
    saveSceneProps(activeProps.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removeProp = (id: string) => {
    saveSceneProps(activeProps.filter((p) => p.id !== id));
    if (selectedDragId === id) setSelectedDragId(null);
  };

  const snapshotAtMonth = useMemo(() => {
    const m = Math.min(totalMonths, Math.max(0, currentMonth));
    let cumCapex = 0;
    let cumCashIn = 0;
    let debtBal = 0;
    let tipCum = 0;
    for (const p of result.periods) {
      if (p.endMonth <= m) {
        cumCapex += p.totalCapexNoIdc;
        cumCashIn += p.customerCashIn;
        debtBal = p.debtClosing;
        tipCum = p.tipCumulative;
      } else if (p.startMonth < m && p.endMonth > p.startMonth) {
        const frac = (m - p.startMonth) / (p.endMonth - p.startMonth);
        cumCapex += p.totalCapexNoIdc * frac;
        cumCashIn += p.customerCashIn * frac;
        debtBal = p.debtOpening + (p.debtClosing - p.debtOpening) * frac;
        tipCum = p.tipCumulative - p.tipCashFlow * (1 - frac);
      }
    }
    return { month: m, cumCapex, cumCashIn, debtBal, tipCum };
  }, [currentMonth, totalMonths, result.periods]);

  const planningSummary = useMemo(
    () => computeProjectPlanningSummary(activeBlocks, land),
    [activeBlocks, land]
  );
  const podiumFloors = planningSummary.maxPodiumFloors;
  const podiumFloorH = Math.max(2.6, land.podiumFloorHeightM ?? 4.5);
  const towerFloors = Math.max(0, planningSummary.maxFloorsAbove - podiumFloors);
  const stdFloorH = Math.max(2.4, land.floorHeightM ?? 3.3);
  const calcBuildingHeightM = planningSummary.maxHeightM;
  const maxHeightM = land.maxBuildingHeightM || calcBuildingHeightM + 10;
  const isOverHeight = calcBuildingHeightM > maxHeightM + 0.1;

  const sceneRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    hemiLight: THREE.HemisphereLight;
    keyLight: THREE.DirectionalLight;
    rimLight: THREE.DirectionalLight;
    contentGroup: THREE.Group;
    rootParcelRef: { current: THREE.Group | null };
    pickables: THREE.Object3D[];
    draggables: THREE.Object3D[];
    requestRender: () => void;
    resetCamera: (m: Scene3DMode) => void;
    setCameraPreset: (p: CameraPreset) => void;
    exportPng: () => void;
    maxAnisotropy: number;
    isSoftwareGl: boolean;
  } | null>(null);

  // Single WebGL lifecycle effect
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 720, container.clientHeight || 460);
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe6eff8);
    scene.fog = new THREE.Fog(0xe6eff8, 68, 165);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 720) / Math.max(1, container.clientHeight || 460),
      0.1,
      280
    );
    camera.position.set(24, 18, 28);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.minDistance = 8;
    controls.maxDistance = 95;
    controls.target.set(0, 3.6, 0);

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0xcbd5e1, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 2.55);
    keyLight.position.set(26, 36, 22);
    keyLight.castShadow = !isSoftwareGl;
    if (keyLight.castShadow) {
      keyLight.shadow.mapSize.set(2048, 2048);
      keyLight.shadow.camera.left = -36;
      keyLight.shadow.camera.right = 36;
      keyLight.shadow.camera.top = 36;
      keyLight.shadow.camera.bottom = -36;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 110;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.03;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.72);
    rimLight.position.set(-24, 16, -22);
    scene.add(rimLight);

    const gridTex = createSiteGridTexture(maxAnisotropy);
    const groundMat = new THREE.MeshStandardMaterial({
      map: gridTex,
      roughness: 0.94,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    scene.add(ground);

    const contentGroup = new THREE.Group();
    scene.add(contentGroup);
    const rootParcelRef = { current: null as THREE.Group | null };
    const pickables: THREE.Object3D[] = [];
    const draggables: THREE.Object3D[] = [];

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) return;
        if (gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    const resetCamera = (m: Scene3DMode) => {
      if (m === 'massing') {
        camera.position.set(24, 18, 28);
        controls.target.set(0, 3.6, 0);
      } else if (m === 'schedule3d') {
        camera.position.set(16, 18, 28);
        controls.target.set(0, 2.2, 0);
      } else if (m === 'capex3d') {
        camera.position.set(18, 16, 26);
        controls.target.set(0, 3.0, 0);
      } else {
        camera.position.set(20, 15, 26);
        controls.target.set(0, 2.0, 0);
      }
      controls.update();
      requestRender();
    };

    const setCameraPreset = (p: CameraPreset) => {
      if (p === 'top') {
        camera.position.set(0.1, 44, 0.1);
        controls.target.set(0, 0, 0);
      } else if (p === 'front') {
        camera.position.set(0, 9.5, 36);
        controls.target.set(0, 4.5, 0);
      } else if (p === 'iso') {
        camera.position.set(28, 28, 28);
        controls.target.set(0, 3.0, 0);
      } else {
        camera.position.set(24, 18, 28);
        controls.target.set(0, 3.6, 0);
      }
      controls.update();
      requestRender();
    };

    const exportPng = () => {
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `FS_3D_Render_${Date.now()}.png`;
      a.click();
    };

    controls.addEventListener('change', requestRender);

    // Ray-plane drag interaction for Blocks & Scene Props
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hitPoint = new THREE.Vector3();
    let pointerDownPos = { x: 0, y: 0 };
    let dragging: {
      obj: THREE.Object3D;
      meta: DragTargetMeta;
      planeY: number;
      grabOffset: THREE.Vector3;
    } | null = null;

    const getNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      if (!readOnlyRef.current && toolRef.current === 'move' && modeRef.current === 'massing') {
        getNdc(e);
        raycaster.setFromCamera(pointer, camera);
        const hits = raycaster.intersectObjects(draggables, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData.dragMeta) obj = obj.parent;
          if (obj?.userData.dragMeta) {
            const meta = obj.userData.dragMeta as DragTargetMeta;
            const planeY = meta.kind === 'block' ? 0.38 : 0;
            groundPlane.constant = -planeY;
            if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
              const localHit =
                meta.kind === 'block' && rootParcelRef.current
                  ? rootParcelRef.current.worldToLocal(hitPoint.clone())
                  : hitPoint.clone();
              dragging = {
                obj,
                meta,
                planeY,
                grabOffset: new THREE.Vector3(
                  obj.position.x - localHit.x,
                  0,
                  obj.position.z - localHit.z
                ),
              };
              controls.enabled = false;
              renderer.domElement.setPointerCapture(e.pointerId);
              setInternalSelectedId(meta.id);
              if (meta.kind === 'block') onSelectBlockRef.current?.(meta.id);
              if (obj.userData.inspect) setInspect(obj.userData.inspect as InspectInfo);
            }
          }
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      getNdc(e);
      raycaster.setFromCamera(pointer, camera);
      groundPlane.constant = -dragging.planeY;
      if (raycaster.ray.intersectPlane(groundPlane, hitPoint)) {
        const localHit =
          dragging.meta.kind === 'block' && rootParcelRef.current
            ? rootParcelRef.current.worldToLocal(hitPoint.clone())
            : hitPoint.clone();
        const nx = Math.max(-28, Math.min(28, localHit.x + dragging.grabOffset.x));
        const nz = Math.max(-28, Math.min(28, localHit.z + dragging.grabOffset.z));
        dragging.obj.position.x = nx;
        dragging.obj.position.z = nz;
        requestRender();
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dragging) {
        const { obj, meta } = dragging;
        const fx = Number(obj.position.x.toFixed(1));
        const fz = Number(obj.position.z.toFixed(1));
        if (renderer.domElement.hasPointerCapture(e.pointerId)) {
          renderer.domElement.releasePointerCapture(e.pointerId);
        }
        dragging = null;
        controls.enabled = true;

        if (meta.kind === 'block') {
          const nextBlocks = activeBlocksRef.current.map((b) =>
            b.id === meta.id ? { ...b, offsetX: fx, offsetZ: fz } : b
          );
          onUpdateProjectRef.current?.({
            constructionPhases: activePhasesRef.current,
            blocks: nextBlocks,
          });
        } else {
          const nextProps = activePropsRef.current.map((p) =>
            p.id === meta.id ? { ...p, x: fx, z: fz } : p
          );
          onUpdateProjectRef.current?.({ sceneProps: nextProps });
        }
        return;
      }

      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return;
      getNdc(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickables, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && !obj.userData.inspect) obj = obj.parent;
        if (obj?.userData.inspect) {
          setInspect(obj.userData.inspect as InspectInfo);
        }
        if (obj?.userData.dragMeta) {
          const meta = obj.userData.dragMeta as DragTargetMeta;
          setInternalSelectedId(meta.id);
          if (meta.kind === 'block') onSelectBlockRef.current?.(meta.id);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 460;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    if (!isSoftwareGl) renderer.compile(scene, camera);

    sceneRef.current = {
      scene,
      renderer,
      camera,
      controls,
      hemiLight,
      keyLight,
      rimLight,
      contentGroup,
      rootParcelRef,
      pickables,
      draggables,
      requestRender,
      resetCamera,
      setCameraPreset,
      exportPng,
      maxAnisotropy,
      isSoftwareGl,
    };
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      disposeGroup(contentGroup);
      ground.geometry.dispose();
      groundMat.dispose();
      gridTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      sceneRef.current = null;
    };
  }, []);

  // Update lighting preset, shadows & sun azimuth without rebuilding geometry
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;
    const p = LIGHTING_PRESETS[lightingPreset];
    ctx.scene.background = new THREE.Color(p.bg);
    ctx.scene.fog = new THREE.Fog(p.bg, p.fogNear, p.fogFar);
    ctx.hemiLight.color.setHex(p.hemiSky);
    ctx.hemiLight.groundColor.setHex(p.hemiGround);
    ctx.hemiLight.intensity = p.hemiInt;
    ctx.keyLight.color.setHex(p.keyColor);
    ctx.keyLight.intensity = p.keyInt;
    const rad = THREE.MathUtils.degToRad(sunAngleDeg);
    ctx.keyLight.position.set(Math.cos(rad) * 34, p.keyElev, Math.sin(rad) * 34);
    ctx.rimLight.color.setHex(p.rimColor);
    ctx.rimLight.intensity = p.rimInt;
    ctx.renderer.toneMappingExposure = p.exposure;
    if (!ctx.isSoftwareGl) {
      ctx.renderer.shadowMap.enabled = shadowEnabled;
      ctx.keyLight.castShadow = shadowEnabled;
    }
    ctx.requestRender();
  }, [lightingPreset, shadowEnabled, sunAngleDeg]);

  // Build dynamic BIM 3D geometry & context props
  useEffect(() => {
    const ctx = sceneRef.current;
    if (!ctx) return;

    const { contentGroup, pickables, draggables, rootParcelRef, requestRender, maxAnisotropy } = ctx;
    disposeGroup(contentGroup);
    pickables.length = 0;
    draggables.length = 0;
    rootParcelRef.current = null;

    const { metrics, scheduleTasks, periods } = result;

    if (mode === 'massing') {
      const siteScale = Math.max(12, Math.min(22, Math.sqrt(Math.max(1000, land.siteAreaM2)) / 9.0));
      const siteDepth = siteScale * 0.82;

      const rootGroup = new THREE.Group();
      rootGroup.rotation.y = THREE.MathUtils.degToRad(land.rotationDeg ?? 0);
      contentGroup.add(rootGroup);
      rootParcelRef.current = rootGroup;

      // Site parcel slab + textured concrete & natural lawn
      const concreteTex = createConcretePodiumTexture(maxAnisotropy);
      const lawnTex = createNaturalLawnTexture(maxAnisotropy);
      const siteSlab = new THREE.Mesh(
        new THREE.BoxGeometry(siteScale, 0.3, siteDepth),
        new THREE.MeshStandardMaterial({
          color: 0xdbe3ec,
          map: concreteTex,
          roughness: 0.88,
          metalness: 0.04,
        })
      );
      siteSlab.position.y = 0.15;
      siteSlab.receiveShadow = true;
      rootGroup.add(siteSlab);

      const lawn = new THREE.Mesh(
        new THREE.BoxGeometry(siteScale - 0.8, 0.08, siteDepth - 0.8),
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: lawnTex,
          roughness: 0.94,
          metalness: 0,
        })
      );
      lawn.position.y = 0.34;
      lawn.receiveShadow = true;
      rootGroup.add(lawn);

      // Basement cutaway slab
      if (land.floorsBasement > 0) {
        const bHeight = Math.min(2.6, Math.max(0.7, land.floorsBasement * 0.72));
        const bMesh = new THREE.Mesh(
          new THREE.BoxGeometry(siteScale * 0.78, bHeight, siteDepth * 0.72),
          new THREE.MeshStandardMaterial({
            color: 0x334155,
            roughness: 0.72,
            metalness: 0.18,
            transparent: true,
            opacity: 0.88,
          })
        );
        bMesh.position.y = -bHeight / 2 + 0.04;
        const basementCost = (land.basementAreaM2 * land.basementUnitCost) / 1000;
        bMesh.userData.inspect = {
          title: `Tầng hầm (${land.floorsBasement} tầng hầm)`,
          subtitle: 'Kết cấu ngầm, bãi đỗ xe & bể kỹ thuật',
          lines: [
            { label: 'Diện tích sàn hầm', value: `${fmtNumber(land.basementAreaM2)} m²` },
            { label: 'Đơn giá XD hầm', value: `${fmtBillion(land.basementUnitCost, 1)} tr/m²` },
            { label: 'Chi phí XD hầm', value: `${fmtBillion(basementCost, 1)} tỷ đ` },
          ],
        } as InspectInfo;
        rootGroup.add(bMesh);
        pickables.push(bMesh);
      }

      // Shared high-res facade window texture for realistic glass curtain walls
      const isNight = lightingPreset === 'twilight';
      const winTex = createFacadeWindowTexture(maxAnisotropy, isNight);
      const useGlass = land.showGlassCurtain !== false;
      const podiumMat = new THREE.MeshStandardMaterial({
        color: isNight ? 0x1e293b : 0x475569,
        map: concreteTex,
        roughness: 0.56,
        metalness: 0.25,
        wireframe: renderStyle === 'cad',
        transparent: renderStyle === 'xray',
        opacity: renderStyle === 'xray' ? 0.32 : 1,
      });
      const bandMat = new THREE.MeshStandardMaterial({
        color: isNight ? 0x64748b : 0xe2e8f0,
        roughness: 0.65,
        metalness: 0.12,
        wireframe: renderStyle === 'cad',
      });
      const selRingMat = new THREE.MeshBasicMaterial({
        color: 0x0d9488,
        side: THREE.DoubleSide,
      });

      const baseY = 0.38;
      const podCov = Math.max(0.25, Math.min(0.85, (land.podiumCoveragePct ?? 48) / 100));
      const podW = siteScale * Math.sqrt(podCov) * 0.96;
      const podD = siteDepth * Math.sqrt(podCov) * 0.96;
      const primaryProd = model.products[0];

      let topY = baseY;
      const phaseById = new Map(activePhases.map((p) => [p.id, p]));
      const unitShare = 1 / Math.max(1, activeBlocks.length);

      activeBlocks.forEach((blk) => {
        const ph = phaseById.get(blk.phaseId) ?? activePhases[0];
        // Tiến độ RIÊNG từng Block (ưu tiên startMonth/durationMonths trên Block)
        const blkStart = blk.startMonth ?? ph?.startMonth ?? 0;
        const blkDur = Math.max(1, blk.durationMonths ?? ph?.durationMonths ?? totalMonths);
        const rawProg = (currentMonth - blkStart) / blkDur;
        const blkProg = Math.min(1, Math.max(0, rawProg));

        const blkColorHex = new THREE.Color(
          blk.facadeColor || ph?.color || land.facadeColor || '#0f766e'
        ).getHex();

        const isTransparent = blkProg <= 0.02 || renderStyle === 'xray';
        const bMat = useGlass
          ? new THREE.MeshPhysicalMaterial({
              color: blkColorHex,
              map: renderStyle === 'cad' ? undefined : winTex,
              emissive: isNight ? new THREE.Color(0x332200) : new THREE.Color(0x000000),
              emissiveMap: isNight && renderStyle !== 'cad' ? winTex : undefined,
              emissiveIntensity: isNight ? 0.65 : 0,
              roughness: 0.2,
              metalness: 0.55,
              clearcoat: 0.85,
              wireframe: renderStyle === 'cad',
              transparent: isTransparent,
              opacity: blkProg <= 0.02 ? 0.24 : renderStyle === 'xray' ? 0.35 : 1,
            })
          : new THREE.MeshStandardMaterial({
              color: blkColorHex,
              roughness: 0.58,
              metalness: 0.16,
              wireframe: renderStyle === 'cad',
              transparent: isTransparent,
              opacity: blkProg <= 0.02 ? 0.24 : renderStyle === 'xray' ? 0.35 : 1,
            });

        const linkedProd =
          model.products.find((pr) => pr.id === blk.linkedProductId) ?? primaryProd;

        const bm = computeBlockMetrics(blk, land, activeBlocks);
        const areaScale = bm.derivedScale;
        const bW = Math.max(1.8, podW * 0.6 * areaScale);
        const bD = Math.max(1.6, podD * 0.56 * areaScale);
        const bPodFloors = bm.podiumFloors;
        const bTowFloors = Math.max(1, bm.towerFloors);
        const bFullPodH =
          bPodFloors > 0 ? Math.max(0.65, Math.min(2.6, bPodFloors * bm.podiumFloorH * 0.15)) : 0;
        const bFullTowH = Math.max(1.0, Math.min(16.0, bTowFloors * bm.stdFloorH * 0.145));

        const blkGrp = new THREE.Group();
        blkGrp.position.set(blk.offsetX || 0, 0, blk.offsetZ || 0);
        blkGrp.rotation.y = THREE.MathUtils.degToRad(blk.rotationDeg || 0);
        blkGrp.userData.dragMeta = { kind: 'block', id: blk.id } as DragTargetMeta;

        let curTopY = baseY;
        const statusLabel =
          blkProg <= 0.01
            ? 'Chưa khởi công'
            : blkProg < 0.99
            ? `Đang thi công (${Math.round(blkProg * 100)}%)`
            : 'Đã hoàn thành';

        // Plot footprint pad + selection outline
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(bW + 0.6, 0.05, bD + 0.6),
          new THREE.MeshStandardMaterial({
            color: ph?.color ?? '#64748b',
            roughness: 0.85,
            metalness: 0.05,
          })
        );
        pad.position.y = baseY + 0.025;
        pad.receiveShadow = true;
        blkGrp.add(pad);

        if (selectedDragId === blk.id) {
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(Math.max(bW, bD) * 0.68, Math.max(bW, bD) * 0.78, 28),
            selRingMat
          );
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = baseY + 0.06;
          blkGrp.add(ring);
        }

        const pH = bFullPodH * (blkProg <= 0.02 ? 0.18 : Math.min(1, blkProg * 2.4));
        if (pH > 0.05 && blk.shapeType !== 'villa_cluster' && blk.shapeType !== 'custom_poly') {
          const pMesh = new THREE.Mesh(new THREE.BoxGeometry(bW, pH, bD), podiumMat);
          pMesh.position.y = baseY + pH / 2;
          pMesh.castShadow = blkProg > 0.02;
          pMesh.receiveShadow = true;
          blkGrp.add(pMesh);
          if (blkProg > 0.1) addFloorBands(blkGrp, bW, bD, 0, 0, baseY, pH, bPodFloors, bandMat);
          curTopY += pH;
        }

        const tScale = blkProg <= 0.02 ? 0.08 : Math.max(0.06, (blkProg - 0.1) / 0.9);
        const tH = Math.max(0.24, bFullTowH * tScale);

        if (blk.shapeType === 'industrial_hall') {
          const hallH =
            Math.max(0.4, Math.min(3.5, stdFloorH * 0.42)) *
            (blkProg <= 0.02 ? 0.2 : Math.max(0.25, blkProg));
          const hall = new THREE.Mesh(
            new THREE.BoxGeometry(bW * 1.15, hallH, bD * 1.1),
            new THREE.MeshStandardMaterial({
              color: 0xe2e8f0,
              roughness: 0.45,
              metalness: 0.48,
              transparent: blkProg <= 0.02,
              opacity: blkProg <= 0.02 ? 0.25 : 1,
            })
          );
          hall.position.y = baseY + hallH / 2;
          hall.castShadow = blkProg > 0.02;
          hall.receiveShadow = true;
          blkGrp.add(hall);
          const roof = new THREE.Mesh(new THREE.BoxGeometry(bW * 1.2, 0.22, bD * 1.15), bMat);
          roof.position.y = baseY + hallH + 0.11;
          roof.castShadow = blkProg > 0.02;
          blkGrp.add(roof);
          curTopY = baseY + hallH + 0.22;
        } else if (blk.shapeType === 'l_shape') {
          const thick = Math.max(1.0, bD * 0.42);
          const m1 = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.94, tH, thick), bMat);
          m1.position.set(0, curTopY + tH / 2, -bD * 0.42 + thick / 2);
          m1.castShadow = blkProg > 0.02;
          m1.receiveShadow = true;
          blkGrp.add(m1);
          const m2 = new THREE.Mesh(new THREE.BoxGeometry(thick, tH * 0.86, bD * 0.84), bMat);
          m2.position.set(-bW * 0.42 + thick / 2, curTopY + (tH * 0.86) / 2, thick * 0.35);
          m2.castShadow = blkProg > 0.02;
          m2.receiveShadow = true;
          blkGrp.add(m2);
          curTopY += tH;
        } else if (blk.shapeType === 'u_shape') {
          const thick = Math.max(0.85, bD * 0.32);
          const back = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.94, tH, thick), bMat);
          back.position.set(0, curTopY + tH / 2, -bD * 0.42 + thick / 2);
          back.castShadow = blkProg > 0.02;
          blkGrp.add(back);
          [-1, 1].forEach((side) => {
            const wing = new THREE.Mesh(new THREE.BoxGeometry(thick, tH * 0.88, bD * 0.84), bMat);
            wing.position.set(side * (bW * 0.47 - thick / 2), curTopY + (tH * 0.88) / 2, thick * 0.35);
            wing.castShadow = blkProg > 0.02;
            blkGrp.add(wing);
          });
          curTopY += tH;
        } else if (blk.shapeType === 'h_shape') {
          const thick = Math.max(0.75, bW * 0.24);
          [-1, 1].forEach((side) => {
            const wing = new THREE.Mesh(new THREE.BoxGeometry(thick, tH, bD * 0.92), bMat);
            wing.position.set(side * (bW * 0.48 - thick / 2), curTopY + tH / 2, 0);
            wing.castShadow = blkProg > 0.02;
            wing.receiveShadow = true;
            blkGrp.add(wing);
          });
          const bridge = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.72, tH * 0.72, thick * 0.95), bMat);
          bridge.position.set(0, curTopY + (tH * 0.72) / 2, 0);
          bridge.castShadow = blkProg > 0.02;
          blkGrp.add(bridge);
          curTopY += tH;
        } else if (blk.shapeType === 'o_courtyard') {
          const t = Math.max(0.65, bW * 0.22);
          const north = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.96, tH, t), bMat);
          north.position.set(0, curTopY + tH / 2, -bD * 0.46 + t / 2);
          north.castShadow = blkProg > 0.02;
          const south = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.96, tH * 0.76, t), bMat);
          south.position.set(0, curTopY + (tH * 0.76) / 2, bD * 0.46 - t / 2);
          south.castShadow = blkProg > 0.02;
          const west = new THREE.Mesh(new THREE.BoxGeometry(t, tH * 0.9, bD * 0.92), bMat);
          west.position.set(-bW * 0.48 + t / 2, curTopY + (tH * 0.9) / 2, 0);
          west.castShadow = blkProg > 0.02;
          const east = new THREE.Mesh(new THREE.BoxGeometry(t, tH * 0.9, bD * 0.92), bMat);
          east.position.set(bW * 0.48 - t / 2, curTopY + (tH * 0.9) / 2, 0);
          east.castShadow = blkProg > 0.02;
          blkGrp.add(north, south, west, east);
          curTopY += tH;
        } else if (blk.shapeType === 't_shape') {
          const t = Math.max(0.85, bD * 0.34);
          const head = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.96, tH, t), bMat);
          head.position.set(0, curTopY + tH / 2, -bD * 0.32);
          head.castShadow = blkProg > 0.02;
          const stem = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.4, tH * 0.88, bD * 0.72), bMat);
          stem.position.set(0, curTopY + (tH * 0.88) / 2, bD * 0.14);
          stem.castShadow = blkProg > 0.02;
          blkGrp.add(head, stem);
          curTopY += tH;
        } else if (blk.shapeType === 'cylinder') {
          const r = Math.max(0.95, Math.min(bW, bD) * 0.46);
          const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.03, tH, 28), bMat);
          cyl.position.y = curTopY + tH / 2;
          cyl.castShadow = blkProg > 0.02;
          cyl.receiveShadow = true;
          blkGrp.add(cyl);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.06, 0.18, 28), bandMat);
          cap.position.y = curTopY + tH + 0.09;
          blkGrp.add(cap);
          curTopY += tH + 0.18;
        } else if (blk.shapeType === 'hex_tower') {
          const r = Math.max(1.0, Math.min(bW, bD) * 0.48);
          const hex = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r, tH, 6), bMat);
          hex.position.y = curTopY + tH / 2;
          hex.castShadow = blkProg > 0.02;
          hex.receiveShadow = true;
          blkGrp.add(hex);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, 0.18, 6), bandMat);
          cap.position.y = curTopY + tH + 0.09;
          blkGrp.add(cap);
          curTopY += tH + 0.18;
        } else if (blk.shapeType === 'villa_cluster') {
          const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72 });
          const vh = Math.max(0.65, Math.min(2.2, tH * 0.65));
          [
            [-bW * 0.25, -bD * 0.22],
            [bW * 0.25, -bD * 0.22],
            [-bW * 0.25, bD * 0.22],
            [bW * 0.25, bD * 0.22],
          ].forEach(([vx, vz]) => {
            const vb = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.36, vh, bD * 0.34), bMat);
            vb.position.set(vx, baseY + vh / 2, vz);
            vb.castShadow = blkProg > 0.02;
            vb.receiveShadow = true;
            blkGrp.add(vb);
            const vr = new THREE.Mesh(new THREE.ConeGeometry(bW * 0.28, 0.55, 4), roofMat);
            vr.position.set(vx, baseY + vh + 0.27, vz);
            vr.rotation.y = Math.PI / 4;
            vr.castShadow = blkProg > 0.02;
            blkGrp.add(vr);
          });
          curTopY = baseY + vh + 0.55;
        } else if (blk.shapeType === 'custom_poly') {
          const pts = blk.customPoints ?? DRAW_PRESETS[0].pts;
          const extrudeH = Math.max(0.3, bFullTowH * tScale);
          const polyMesh = buildExtrudedPolyBlock(pts, extrudeH, bMat, true);
          polyMesh.position.y = curTopY;
          polyMesh.castShadow = blkProg > 0.02;
          blkGrp.add(polyMesh);
          curTopY += extrudeH;
        } else if (blk.shapeType === 'twin_tower') {
          const tw = bW * 0.42;
          const td = bD * 0.82;
          [-1, 1].forEach((side, i) => {
            const hSub = i === 0 ? tH : tH * 0.88;
            const twMesh = new THREE.Mesh(new THREE.BoxGeometry(tw, hSub, td), bMat);
            twMesh.position.set(side * (tw * 0.62), curTopY + hSub / 2, 0);
            twMesh.castShadow = blkProg > 0.02;
            twMesh.receiveShadow = true;
            blkGrp.add(twMesh);
            if (blkProg > 0.15) addFloorBands(blkGrp, tw, td, twMesh.position.x, 0, curTopY, hSub, bTowFloors, bandMat);
          });
          curTopY += tH;
        } else if (blk.shapeType === 'setback') {
          let yCur = curTopY;
          for (let t = 0; t < 3; t++) {
            const sc = Math.pow(0.82, t);
            const th = tH / 3;
            const mesh = new THREE.Mesh(new THREE.BoxGeometry(bW * 0.9 * sc, th, bD * 0.86 * sc), bMat);
            mesh.position.y = yCur + th / 2;
            mesh.castShadow = blkProg > 0.02;
            mesh.receiveShadow = true;
            blkGrp.add(mesh);
            yCur += th;
          }
          curTopY = yCur;
        } else {
          const wTow = blk.shapeType === 'podium_tower' ? bW * 0.78 : bW * 0.88;
          const dTow = blk.shapeType === 'podium_tower' ? bD * 0.78 : bD * 0.84;
          const body = new THREE.Mesh(new THREE.BoxGeometry(wTow, tH, dTow), bMat);
          body.position.y = curTopY + tH / 2;
          body.castShadow = blkProg > 0.02;
          body.receiveShadow = true;
          blkGrp.add(body);
          if (blkProg > 0.15) addFloorBands(blkGrp, wTow, dTow, 0, 0, curTopY, tH, bTowFloors, bandMat);
          curTopY += tH;
          if (blkProg > 0.85 && renderStyle === 'pbr') {
            addArchitecturalRooftop(blkGrp, wTow, dTow, curTopY, blk.floorsAbove, blkColorHex);
          }
        }

        // Tower crane while THIS block is actively under construction
        if (blkProg > 0.08 && blkProg < 0.96 && blk.shapeType !== 'industrial_hall' && blk.shapeType !== 'villa_cluster') {
          const craneMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42, metalness: 0.62 });
          const mastH = curTopY + 1.8;
          const mast = new THREE.Mesh(new THREE.BoxGeometry(0.18, mastH, 0.18), craneMat);
          mast.position.set(-bW * 0.52, baseY + mastH / 2, bD * 0.32);
          mast.castShadow = true;
          blkGrp.add(mast);
          const jib = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 0.16), craneMat);
          jib.position.set(-bW * 0.52 + 1.2, baseY + mastH, bD * 0.32);
          jib.castShadow = true;
          blkGrp.add(jib);
        }

        const blockGfa = bm.totalGfaM2;
        const totalAllGfa = Math.max(1, planningSummary.totalGfaM2);
        const blockShare = blockGfa / totalAllGfa;
        const prodNsa = linkedProd ? (blockGfa * linkedProd.sellableRatio) / 100 : 0;
        const prodCost = linkedProd ? (blockGfa * (linkedProd.unitBuildCost + linkedProd.unitEquipmentCost)) / 1000 : 0;
        const prodRev = linkedProd ? (prodNsa * linkedProd.unitSalePrice) / 1000 : 0;

        blkGrp.userData.inspect = {
          title: `${blk.name} (${blk.floorsAbove} tầng · ${bm.heightM.toFixed(1)}m)`,
          subtitle: `${ph?.name ?? 'GĐ 1'} · ${statusLabel}`,
          badge: `T${blkStart + 1} → T${blkStart + blkDur} (${blkDur} th) · ${(blockShare * 100).toFixed(0)}% GFA`,
          badgeTone: blkProg >= 0.99 ? 'ok' : 'warn',
          lines: [
            { label: 'Hình khối', value: SHAPE_OPTIONS.find((s) => s.id === blk.shapeType)?.label ?? blk.shapeType },
            { label: 'Đế / Tháp (tầng)', value: `${bm.podiumFloors}T × ${fmtNumber(bm.podiumFootprintM2)}m² · ${bm.towerFloors}T × ${fmtNumber(bm.towerFootprintM2)}m²` },
            { label: 'Tổng GFA Block', value: `${fmtNumber(blockGfa)} m²` },
            { label: 'Chiều cao Block', value: `${bm.heightM.toFixed(1)} m (H đế ${bm.podiumFloorH} / thân ${bm.stdFloorH})` },
            { label: 'CP XD + TB ước tính', value: `${fmtBillion(prodCost, 1)} tỷ đ` },
            { label: 'Doanh thu ước tính', value: `${fmtBillion(prodRev, 1)} tỷ đ` },
          ],
        } as InspectInfo;

        const bLabel = makeLabelSprite(
          `${blk.name} · ${blk.floorsAbove}T (${bm.heightM.toFixed(0)}m) · ${Math.round(blkProg * 100)}%`,
          blkProg >= 0.99 ? '#065f46' : '#0f172a'
        );
        bLabel.scale.set(4.1, 0.84, 1);
        bLabel.position.set(0, curTopY + 1.0, 0);
        blkGrp.add(bLabel);

        rootGroup.add(blkGrp);
        pickables.push(blkGrp);
        draggables.push(blkGrp);
        topY = Math.max(topY, curTopY);
      });

      // Surrounding urban context props (draggable!)
      if (showSiteContext) {
        activeProps.forEach((prop) => {
          const propGrp = buildSceneProp(prop, maxAnisotropy);
          propGrp.userData.dragMeta = { kind: 'prop', id: prop.id } as DragTargetMeta;
          propGrp.userData.inspect = {
            title: prop.name,
            subtitle: `Vật thể phối cảnh · ${PROP_LIBRARY_META.find((m) => m.type === prop.type)?.label ?? prop.type}`,
            lines: [
              { label: 'Tọa độ X / Z', value: `${prop.x.toFixed(1)} / ${prop.z.toFixed(1)}` },
              { label: 'Xoay / Tỷ lệ', value: `${prop.rotationDeg}° · ${prop.scale.toFixed(2)}×` },
              { label: 'Mẹo di dời', value: 'Bật nút "Kéo vật thể" rồi kéo trực tiếp' },
            ],
          } as InspectInfo;
          contentGroup.add(propGrp);
          pickables.push(propGrp);
          draggables.push(propGrp);
        });
      }

      if (isOverHeight) {
        const limitY = baseY + Math.max(2.0, maxHeightM * 0.145);
        const limitPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(siteScale * 0.96, siteDepth * 0.92),
          new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.16, side: THREE.DoubleSide })
        );
        limitPlane.rotation.x = -Math.PI / 2;
        limitPlane.position.y = limitY;
        rootGroup.add(limitPlane);
      }

      const spr = makeLabelSprite(
        `T${Math.round(currentMonth)}/${totalMonths} · ${activeBlocks.length} Block · Chi ${fmtBillion(snapshotAtMonth.cumCapex, 0)} tỷ`,
        isOverHeight ? '#b91c1c' : '#0f766e'
      );
      spr.scale.set(7.6, 1.32, 1);
      spr.position.set(0, Math.max(8, topY + 2.4), 0);
      rootGroup.add(spr);
    } else if (mode === 'schedule3d') {
      const maxMonth = Math.max(12, ...scheduleTasks.map((t) => t.endMonth));
      const worldW = 26;
      const depthStep = 1.5;
      const zCenter = ((scheduleTasks.length - 1) * depthStep) / 2;
      const barPosMap = new Map<string, { xStart: number; xEnd: number; y: number; z: number }>();

      scheduleTasks.forEach((task, idx) => {
        const xStart = (task.startMonth / maxMonth) * worldW - worldW / 2;
        const xEnd = (task.endMonth / maxMonth) * worldW - worldW / 2;
        const barW = Math.max(0.45, xEnd - xStart);
        const z = idx * depthStep - zCenter;
        const h = Math.max(0.55, Math.min(3.5, 0.55 + (task.totalWithVat / Math.max(1, metrics.prelimTmdtWithVat)) * 7.5));
        const isStarted = task.startMonth <= currentMonth;
        const mat = new THREE.MeshStandardMaterial({
          color: GROUP_COLORS[task.group] ?? 0x475569,
          roughness: 0.42,
          metalness: 0.22,
          transparent: !isStarted,
          opacity: isStarted ? 1 : 0.26,
        });
        const bar = new THREE.Mesh(new THREE.BoxGeometry(barW, h, 0.9), mat);
        bar.position.set((xStart + xEnd) / 2, h / 2, z);
        bar.castShadow = true;
        bar.userData.inspect = {
          title: `${task.code} · ${task.name}`,
          subtitle: `LK: ${task.predecessorId ? `${task.linkType} (${task.lagMonths >= 0 ? `+${task.lagMonths}` : task.lagMonths} th)` : 'Độc lập'}`,
          lines: [
            { label: 'Bắt đầu – Kết thúc', value: `T${task.startMonth + 1} – T${task.endMonth} (${task.durationMonths} th)` },
            { label: 'Giá trị gồm VAT', value: `${fmtBillion(task.totalWithVat, 1)} tỷ đ` },
            { label: 'Đường găng', value: task.isCritical ? 'Có (Critical)' : 'Không' },
          ],
        } as InspectInfo;
        contentGroup.add(bar);
        pickables.push(bar);
        barPosMap.set(task.itemId, { xStart, xEnd, y: h, z });
      });
    } else if (mode === 'capex3d') {
      const maxCapex = Math.max(1, ...periods.map((p) => p.totalCapexNoIdc));
      const count = periods.length;
      const step = Math.min(1.6, 26 / Math.max(1, count));
      const xOff = ((count - 1) * step) / 2;
      const maxH = 10;

      periods.forEach((p, idx) => {
        const active = p.startMonth <= currentMonth;
        const x = idx * step - xOff;
        const segments = [
          { val: p.costByGroup.land, color: 0x312e81 },
          { val: p.costByGroup.construction, color: 0x0f766e },
          { val: p.costByGroup.equipment, color: 0x0e7490 },
          { val: p.costByGroup.qlda + p.costByGroup.consulting + p.costByGroup.other, color: 0x475569 },
          { val: p.contingencyQty + p.escalation, color: 0xb45309 },
        ];
        let yCursor = 0;
        const colGroup = new THREE.Group();
        segments.forEach((seg) => {
          if (seg.val <= 0.05) return;
          const h = Math.max(0.08, (seg.val / maxCapex) * maxH);
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(step * 0.72, h, step * 0.72),
            new THREE.MeshStandardMaterial({
              color: seg.color,
              roughness: 0.45,
              metalness: 0.18,
              transparent: !active,
              opacity: active ? 1 : 0.2,
            })
          );
          mesh.position.set(x, yCursor + h / 2, 0);
          mesh.castShadow = active;
          colGroup.add(mesh);
          yCursor += h;
        });
        if (yCursor > 0) {
          colGroup.userData.inspect = {
            title: `Nhu cầu vốn kỳ ${p.label}`,
            subtitle: `Lũy kế: ${fmtBillion(p.totalCapexNoIdcCumulative, 1)} tỷ đ`,
            lines: [
              { label: 'Tổng chi đầu tư kỳ', value: `${fmtBillion(p.totalCapexNoIdc, 1)} tỷ` },
              { label: 'Đất & GPMB', value: `${fmtBillion(p.costByGroup.land, 1)} tỷ` },
              { label: 'XD & TB', value: `${fmtBillion(p.costByGroup.construction + p.costByGroup.equipment, 1)} tỷ` },
            ],
          } as InspectInfo;
          contentGroup.add(colGroup);
          pickables.push(colGroup);
        }
      });
    } else {
      const count = periods.length;
      const step = Math.min(1.6, 26 / Math.max(1, count));
      const xOff = ((count - 1) * step) / 2;
      const maxAbs = Math.max(
        1,
        ...periods.map((p) => Math.max(Math.abs(p.tipCashFlow), p.equityDrawdown + p.debtDrawdown + p.customerUsedForFunding))
      );
      const maxH = 8.5;
      periods.forEach((p, idx) => {
        const active = p.startMonth <= currentMonth;
        const x = idx * step - xOff;
        if (Math.abs(p.tipCashFlow) > 0.05) {
          const h = Math.max(0.1, (Math.abs(p.tipCashFlow) / maxAbs) * maxH);
          const isPos = p.tipCashFlow >= 0;
          const m = new THREE.Mesh(
            new THREE.BoxGeometry(step * 0.65, h, 1.3),
            new THREE.MeshStandardMaterial({
              color: isPos ? 0x10b981 : 0xef4444,
              roughness: 0.4,
              metalness: 0.18,
              transparent: !active,
              opacity: active ? 1 : 0.22,
            })
          );
          m.position.set(x, isPos ? h / 2 : -h / 2, 0);
          m.castShadow = active;
          m.userData.inspect = {
            title: `Dòng tiền kỳ ${p.label}`,
            subtitle: isPos ? 'Thặng dư tiền mặt' : 'Đang chi đầu tư ròng',
            lines: [
              { label: 'Dòng tiền dự án (TIP)', value: `${fmtBillion(p.tipCashFlow, 1)} tỷ` },
              { label: 'Dòng tiền CSH (EPV)', value: `${fmtBillion(p.epvCashFlow, 1)} tỷ` },
              { label: 'Lũy kế TIP', value: `${fmtBillion(p.tipCumulative, 1)} tỷ` },
            ],
          } as InspectInfo;
          contentGroup.add(m);
          pickables.push(m);
        }
      });
    }

    requestRender();
  }, [
    mode,
    model,
    result,
    currentMonth,
    land,
    activePhases,
    activeBlocks,
    activeProps,
    showSiteContext,
    selectedDragId,
    podiumFloors,
    podiumFloorH,
    towerFloors,
    stdFloorH,
    maxHeightM,
    isOverHeight,
    totalMonths,
    snapshotAtMonth.cumCapex,
    lightingPreset,
    renderStyle,
  ]);

  const handleSelectMode = (m: Scene3DMode) => {
    setMode(m);
    setInspect(null);
    sceneRef.current?.resetCamera(m);
  };

  // Click handler on 2D SVG CAD grid to add vertex
  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = e.currentTarget;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * 10 - 5;
    const pz = ((e.clientY - rect.top) / rect.height) * 10 - 5;
    // Snap to 0.25 unit grid
    const sx = Number((Math.round(px * 4) / 4).toFixed(2));
    const sz = Number((Math.round(pz * 4) / 4).toFixed(2));
    setDrawPoints((prev) => [...prev, { x: sx, z: sz }]);
  };

  return (
    <div
      className={`relative w-full ${
        heightClass ? heightClass : compact ? 'h-[430px]' : 'h-[500px] sm:h-[580px]'
      } rounded-xl overflow-hidden border border-slate-300/90 bg-slate-900 select-none shadow-sm`}
    >
      <div
        ref={mountRef}
        className={`w-full h-full ${
          !readOnly && tool === 'move' ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Top-left compact title + readout */}
      {compactOverlay ? (
        <div className="absolute top-2.5 left-2.5 pointer-events-none bg-slate-950/80 text-white border border-white/15 rounded-lg px-2.5 py-1.5 max-w-[200px]">
          <div className="text-[10px] text-teal-300 font-semibold truncate">{activeBlocks.length} Block · Cao {maxHeightM.toFixed(0)}m</div>
          <div className="text-[10px] text-slate-300">Kéo xoay · Nhấn xem</div>
        </div>
      ) : (
        <div className="absolute top-3 left-3 pointer-events-none bg-white/95 border border-slate-200 rounded-lg px-3 py-2 shadow-sm max-w-[340px]">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
            <span>
              {readOnly
                ? 'Mô hình 3D chỉ xem · Kéo xoay · Nhấn cấu kiện'
                : tool === 'move'
                ? 'Chế độ kéo thả Block / Phối cảnh'
                : 'Xoay 3D · Nhấn cấu kiện để xem'}
            </span>
            {isOverHeight && <span className="font-semibold text-rose-600">Vượt cao độ QH</span>}
          </div>
          <div className="text-xs font-bold text-slate-900 truncate mt-0.5">{model.name}</div>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px] border-t border-slate-100 pt-1.5 tabular-nums">
            <div className="text-slate-500">
              Chi giải ngân:{' '}
              <span className="font-mono font-semibold text-slate-900">
                {fmtBillion(snapshotAtMonth.cumCapex, 1)}t
              </span>
            </div>
            <div className="text-slate-500">
              Thu KH:{' '}
              <span className="font-mono font-semibold text-teal-700">
                {fmtBillion(snapshotAtMonth.cumCashIn, 1)}t
              </span>
            </div>
            <div className="text-slate-500">
              Dư nợ:{' '}
              <span className="font-mono font-semibold text-amber-700">
                {fmtBillion(snapshotAtMonth.debtBal, 1)}t
              </span>
            </div>
            <div className="text-slate-500">
              IRR:{' '}
              <span className="font-mono font-semibold text-emerald-700">
                {fmtPct(result.metrics.projectIrrPct, 1)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Top-right tools */}
      <div className="absolute top-2.5 right-2.5 flex flex-wrap justify-end items-center gap-1.5 max-w-[70%]">
        {!readOnly && mode === 'massing' && onUpdateProject && (
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
            <button
              type="button"
              onClick={() => setTool('orbit')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                tool === 'orbit' ? 'bg-teal-700 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="Xoay camera 3D"
            >
              <Orbit className="w-3 h-3" /> Xoay
            </button>
            <button
              type="button"
              onClick={() => setTool('move')}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                tool === 'move' ? 'bg-amber-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
              title="Kéo di chuyển trực tiếp Block hoặc vật thể phối cảnh"
            >
              <Move className="w-3 h-3" /> Kéo
            </button>
          </div>
        )}

        {!readOnly && mode === 'massing' && (
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
            {([
              { id: 'pbr', label: 'PBR' },
              { id: 'cad', label: 'CAD' },
              { id: 'xray', label: 'X-Ray' },
            ] as Array<{ id: RenderStyle; label: string }>).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setRenderStyle(st.id)}
                className={`px-1.5 py-1 text-[10px] font-semibold rounded transition-colors whitespace-nowrap ${
                  renderStyle === st.id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
                title="Chế độ hiển thị bản vẽ 3D"
              >
                {st.label}
              </button>
            ))}
          </div>
        )}

        {!hideModeSwitcher && (
          <div className="flex items-center bg-white border border-slate-200 rounded-lg p-0.5 shadow-sm">
            {MODE_LABELS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectMode(item.id)}
                className={`px-2 py-1 text-[10px] font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  mode === item.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={() => sceneRef.current?.exportPng()}
          title="Xuất ảnh phối cảnh 3D (PNG)"
          className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 shadow-sm"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => sceneRef.current?.resetCamera(mode)}
          title="Đặt lại góc nhìn 3D"
          className="p-1.5 bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 shadow-sm"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Selected Component Inspector */}
      {inspect && (
        <div className="absolute top-16 right-3 bg-white border border-slate-200 rounded-lg p-3 shadow-md w-[250px] text-xs z-10">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="font-bold text-slate-900 truncate">{inspect.title}</div>
              <div className="text-[11px] text-slate-500 truncate">{inspect.subtitle}</div>
            </div>
            <button
              type="button"
              onClick={() => setInspect(null)}
              className="text-slate-400 hover:text-slate-700 text-xs px-1"
            >
              ✕
            </button>
          </div>
          {inspect.badge && (
            <div
              className={`mt-1.5 inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                inspect.badgeTone === 'warn'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              {inspect.badge}
            </div>
          )}
          <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
            {inspect.lines.map((ln) => (
              <div key={ln.label} className="flex justify-between gap-2 text-[11px]">
                <span className="text-slate-500">{ln.label}</span>
                <span className="font-mono font-semibold text-slate-900 text-right tabular-nums">
                  {ln.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Collapsible Bottom Dock */}
      <div className="absolute bottom-3 left-3 right-3 flex flex-col gap-1.5 items-stretch z-10">
        {!readOnly && builderOpen && dockOpen && mode === 'massing' && (
          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-md text-xs max-h-[255px] overflow-y-auto fs-scroll">
            {/* Sub-tab bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 pb-2 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setBuilderTab('blocks')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                    builderTab === 'blocks' ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <Layers className="w-3 h-3" /> Block ({activeBlocks.length}) & Tiến độ riêng
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderTab('draw')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                    builderTab === 'draw' ? 'bg-indigo-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <PenTool className="w-3 h-3" /> Tự vẽ hình khối
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderTab('context')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                    builderTab === 'context' ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <Trees className="w-3 h-3" /> Phối cảnh ({activeProps.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBuilderTab('look')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap ${
                    builderTab === 'look' ? 'bg-amber-700 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <Sun className="w-3 h-3" /> Ánh sáng & Hình mẫu
                </button>
              </div>
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="text-[11px] text-slate-500 hover:text-slate-800 px-1"
              >
                Đóng ✕
              </button>
            </div>

            {/* TAB 1: Blocks with Independent Schedule */}
            {builderTab === 'blocks' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-600">
                    Mỗi Block có <strong>tiến độ BĐ/TL riêng</strong>, xoay, màu sắc và kéo thả trực tiếp trên mặt bằng.
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleAddPhase}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded hover:bg-indigo-100"
                    >
                      <Plus className="w-3 h-3" /> Thêm GĐ
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddBlock()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-teal-50 text-teal-800 border border-teal-200 rounded hover:bg-teal-100"
                    >
                      <Plus className="w-3 h-3" /> Thêm Block
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  {activeBlocks.map((b) => {
                    const ph = activePhases.find((p) => p.id === b.phaseId);
                    const bStart = b.startMonth ?? ph?.startMonth ?? 0;
                    const bDur = b.durationMonths ?? ph?.durationMonths ?? 18;
                    const isSel = selectedDragId === b.id;
                    return (
                      <div
                        key={b.id}
                        className={`grid grid-cols-12 gap-1 items-center p-1.5 rounded border text-[10px] ${
                          isSel ? 'bg-teal-50 border-teal-400' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <input
                          type="text"
                          value={b.name}
                          onChange={(e) =>
                            savePhasesAndBlocks(
                              activePhases,
                              activeBlocks.map((x) => (x.id === b.id ? { ...x, name: e.target.value } : x))
                            )
                          }
                          className="col-span-2 px-1 py-0.5 font-semibold border border-slate-200 rounded bg-white"
                        />
                        <select
                          value={b.shapeType}
                          onChange={(e) =>
                            savePhasesAndBlocks(
                              activePhases,
                              activeBlocks.map((x) =>
                                x.id === b.id ? { ...x, shapeType: e.target.value as BuildingShapeType } : x
                              )
                            )
                          }
                          className="col-span-2 px-1 py-0.5 border border-slate-200 rounded bg-white"
                        >
                          {SHAPE_OPTIONS.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <label className="col-span-1 flex items-center gap-0.5" title="Tháng bắt đầu riêng">
                          <span className="text-slate-400">BĐ</span>
                          <input
                            type="number"
                            value={bStart}
                            onChange={(e) =>
                              savePhasesAndBlocks(
                                activePhases,
                                activeBlocks.map((x) =>
                                  x.id === b.id ? { ...x, startMonth: Math.max(0, Number(e.target.value) || 0) } : x
                                )
                              )
                            }
                            className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                          />
                        </label>
                        <label className="col-span-1 flex items-center gap-0.5" title="Thời lượng (tháng)">
                          <span className="text-slate-400">TL</span>
                          <input
                            type="number"
                            min={1}
                            value={bDur}
                            onChange={(e) =>
                              savePhasesAndBlocks(
                                activePhases,
                                activeBlocks.map((x) =>
                                  x.id === b.id ? { ...x, durationMonths: Math.max(1, Number(e.target.value) || 1) } : x
                                )
                              )
                            }
                            className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                          />
                        </label>
                        <label className="col-span-1 flex items-center gap-0.5" title="Số tầng nổi">
                          <span className="text-slate-400">T</span>
                          <input
                            type="number"
                            min={1}
                            value={b.floorsAbove}
                            onChange={(e) =>
                              savePhasesAndBlocks(
                                activePhases,
                                activeBlocks.map((x) =>
                                  x.id === b.id ? { ...x, floorsAbove: Math.max(1, Number(e.target.value) || 1) } : x
                                )
                              )
                            }
                            className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                          />
                        </label>
                        <label className="col-span-2 flex items-center gap-0.5" title="Tọa độ X / Z">
                          <input
                            type="number"
                            step={0.5}
                            value={b.offsetX}
                            onChange={(e) =>
                              savePhasesAndBlocks(
                                activePhases,
                                activeBlocks.map((x) =>
                                  x.id === b.id ? { ...x, offsetX: Number(e.target.value) || 0 } : x
                                )
                              )
                            }
                            className="w-1/2 px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                          />
                          <input
                            type="number"
                            step={0.5}
                            value={b.offsetZ}
                            onChange={(e) =>
                              savePhasesAndBlocks(
                                activePhases,
                                activeBlocks.map((x) =>
                                  x.id === b.id ? { ...x, offsetZ: Number(e.target.value) || 0 } : x
                                )
                              )
                            }
                            className="w-1/2 px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                          />
                        </label>
                        <label className="col-span-1 flex items-center gap-0.5" title="Góc xoay độ">
                          <input
                            type="number"
                            step={15}
                            value={b.rotationDeg ?? 0}
                            onChange={(e) =>
                              savePhasesAndBlocks(
                                activePhases,
                                activeBlocks.map((x) =>
                                  x.id === b.id ? { ...x, rotationDeg: Number(e.target.value) || 0 } : x
                                )
                              )
                            }
                            className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                          />
                        </label>
                        <input
                          type="color"
                          value={b.facadeColor}
                          onChange={(e) =>
                            savePhasesAndBlocks(
                              activePhases,
                              activeBlocks.map((x) => (x.id === b.id ? { ...x, facadeColor: e.target.value } : x))
                            )
                          }
                          className="col-span-1 w-full h-5 cursor-pointer rounded border border-slate-200"
                          title="Màu Block"
                        />
                        <button
                          type="button"
                          disabled={activeBlocks.length <= 1}
                          onClick={() =>
                            savePhasesAndBlocks(
                              activePhases,
                              activeBlocks.filter((x) => x.id !== b.id)
                            )
                          }
                          className="col-span-1 flex justify-end text-slate-400 hover:text-rose-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: Interactive 2D SVG Polygon Custom Shape Drawer */}
            {builderTab === 'draw' && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-5">
                  <div className="text-[11px] font-medium text-slate-700 mb-1 flex items-center justify-between">
                    <span>Nhấn vào lưới 2D để chấm đỉnh đa giác</span>
                    <span className="font-mono text-slate-500">{drawPoints.length} đỉnh</span>
                  </div>
                  <svg
                    viewBox="-5 -5 10 10"
                    onClick={handleSvgClick}
                    className="w-full h-36 bg-slate-50 border border-slate-300 rounded-lg cursor-crosshair"
                  >
                    {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((v) => (
                      <g key={v}>
                        <line x1={v} y1={-5} x2={v} y2={5} stroke={v === 0 ? '#94a3b8' : '#e2e8f0'} strokeWidth={v === 0 ? 0.08 : 0.04} />
                        <line x1={-5} y1={v} x2={5} y2={v} stroke={v === 0 ? '#94a3b8' : '#e2e8f0'} strokeWidth={v === 0 ? 0.08 : 0.04} />
                      </g>
                    ))}
                    {drawPoints.length >= 2 && (
                      <polygon
                        points={drawPoints.map((p) => `${p.x},${p.z}`).join(' ')}
                        fill={`${drawColor}55`}
                        stroke={drawColor}
                        strokeWidth={0.14}
                      />
                    )}
                    {drawPoints.map((p, idx) => (
                      <circle key={idx} cx={p.x} cy={p.z} r={0.22} fill="#0f172a" stroke="#ffffff" strokeWidth={0.07} />
                    ))}
                  </svg>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {DRAW_PRESETS.map((pr) => (
                      <button
                        key={pr.label}
                        type="button"
                        onClick={() => setDrawPoints(pr.pts)}
                        className="px-2 py-0.5 text-[10px] rounded border border-slate-200 bg-white hover:bg-slate-100"
                      >
                        {pr.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setDrawPoints((prev) => prev.slice(0, -1))}
                      className="px-2 py-0.5 text-[10px] rounded border border-amber-200 bg-amber-50 text-amber-800"
                    >
                      Hoàn tác
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawPoints([])}
                      className="px-2 py-0.5 text-[10px] rounded border border-rose-200 bg-rose-50 text-rose-700"
                    >
                      Xóa hết
                    </button>
                  </div>
                </div>
                <div className="md:col-span-7 space-y-2 text-[11px]">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <label className="col-span-2 sm:col-span-1">
                      <span className="text-slate-600">Tên khối 3D</span>
                      <input
                        type="text"
                        value={drawName}
                        onChange={(e) => setDrawName(e.target.value)}
                        className="mt-0.5 w-full px-2 py-1 border border-slate-200 rounded"
                      />
                    </label>
                    <label>
                      <span className="text-slate-600">Số tầng nổi</span>
                      <input
                        type="number"
                        min={1}
                        value={drawFloors}
                        onChange={(e) => setDrawFloors(Math.max(1, Number(e.target.value) || 1))}
                        className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-200 rounded"
                      />
                    </label>
                    <label>
                      <span className="text-slate-600">Tầng khối đế</span>
                      <input
                        type="number"
                        min={0}
                        value={drawPodiumFloors}
                        onChange={(e) => setDrawPodiumFloors(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-200 rounded"
                      />
                    </label>
                    <label>
                      <span className="text-slate-600">Tháng BĐ riêng</span>
                      <input
                        type="number"
                        min={0}
                        value={drawStartMonth}
                        onChange={(e) => setDrawStartMonth(Math.max(0, Number(e.target.value) || 0))}
                        className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-200 rounded"
                      />
                    </label>
                    <label>
                      <span className="text-slate-600">Thời lượng (th)</span>
                      <input
                        type="number"
                        min={1}
                        value={drawDurationMonths}
                        onChange={(e) => setDrawDurationMonths(Math.max(1, Number(e.target.value) || 1))}
                        className="mt-0.5 w-full px-2 py-1 font-mono border border-slate-200 rounded"
                      />
                    </label>
                    <label>
                      <span className="text-slate-600">Màu sắc</span>
                      <input
                        type="color"
                        value={drawColor}
                        onChange={(e) => setDrawColor(e.target.value)}
                        className="mt-0.5 w-full h-7 border border-slate-200 rounded cursor-pointer"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={drawPoints.length < 3}
                    onClick={handleCreateCustomPolyBlock}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-700 text-white font-semibold hover:bg-indigo-800 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" /> Tạo Block 3D từ đa giác ({drawPoints.length} đỉnh)
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: Surrounding Context Prop Library */}
            {builderTab === 'context' && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showSiteContext}
                      onChange={(e) => onUpdateProject?.({ showSiteContext: e.target.checked })}
                      className="accent-emerald-700"
                    />
                    Hiển thị phối cảnh xung quanh dự án
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => saveSceneProps(getDefaultSceneProps(model.category))}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 rounded"
                    >
                      Nạp phối cảnh mẫu
                    </button>
                    <button
                      type="button"
                      onClick={() => saveSceneProps([])}
                      className="px-2 py-0.5 text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded"
                    >
                      Xóa hết
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1">
                  {PROP_LIBRARY_META.map((meta) => (
                    <button
                      key={meta.type}
                      type="button"
                      onClick={() => handleAddSceneProp(meta.type)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium bg-white border border-slate-200 rounded hover:border-emerald-600 hover:bg-emerald-50"
                    >
                      <Plus className="w-3 h-3 text-emerald-700" /> {meta.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1 max-h-28 overflow-y-auto fs-scroll">
                  {activeProps.map((prop) => (
                    <div
                      key={prop.id}
                      className={`grid grid-cols-12 gap-1 items-center p-1 rounded border text-[10px] ${
                        selectedDragId === prop.id ? 'bg-emerald-50 border-emerald-400' : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <input
                        type="text"
                        value={prop.name}
                        onChange={(e) => updateProp(prop.id, { name: e.target.value })}
                        className="col-span-4 px-1 py-0.5 border border-slate-200 rounded bg-white"
                      />
                      <label className="col-span-2 flex items-center gap-0.5">
                        <span className="text-slate-400">X</span>
                        <input
                          type="number"
                          step={0.5}
                          value={prop.x}
                          onChange={(e) => updateProp(prop.id, { x: Number(e.target.value) || 0 })}
                          className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                        />
                      </label>
                      <label className="col-span-2 flex items-center gap-0.5">
                        <span className="text-slate-400">Z</span>
                        <input
                          type="number"
                          step={0.5}
                          value={prop.z}
                          onChange={(e) => updateProp(prop.id, { z: Number(e.target.value) || 0 })}
                          className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                        />
                      </label>
                      <label className="col-span-1" title="Xoay độ">
                        <input
                          type="number"
                          step={15}
                          value={prop.rotationDeg}
                          onChange={(e) => updateProp(prop.id, { rotationDeg: Number(e.target.value) || 0 })}
                          className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                        />
                      </label>
                      <label className="col-span-1" title="Tỷ lệ">
                        <input
                          type="number"
                          step={0.1}
                          min={0.3}
                          max={3}
                          value={prop.scale}
                          onChange={(e) => updateProp(prop.id, { scale: Number(e.target.value) || 1 })}
                          className="w-full px-0.5 py-0.5 font-mono text-center border border-slate-200 rounded bg-white"
                        />
                      </label>
                      <input
                        type="color"
                        value={prop.color || '#64748b'}
                        onChange={(e) => updateProp(prop.id, { color: e.target.value })}
                        className="col-span-1 w-full h-5 cursor-pointer rounded border border-slate-200"
                      />
                      <button
                        type="button"
                        onClick={() => removeProp(prop.id)}
                        className="col-span-1 flex justify-end text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 4: Lighting, Shadows, Colors & Default Shape Quick Add */}
            {builderTab === 'look' && (
              <div className="space-y-2.5 text-[11px]">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-600 font-medium mr-1">Ánh sáng:</span>
                    {(Object.keys(LIGHTING_PRESETS) as LightingPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setLightingPreset(preset)}
                        className={`px-2 py-0.5 rounded border font-medium ${
                          lightingPreset === preset
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        {LIGHTING_PRESETS[preset].label}
                      </button>
                    ))}
                  </div>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={shadowEnabled}
                      onChange={(e) => setShadowEnabled(e.target.checked)}
                      className="accent-teal-700"
                    />
                    Đổ bóng 3D thực
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={land.showGlassCurtain !== false}
                      onChange={(e) => onUpdateLand?.({ showGlassCurtain: e.target.checked })}
                      className="accent-teal-700"
                    />
                    Mặt dựng kính phản chiếu
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-600">Góc nắng ({sunAngleDeg}°):</span>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={sunAngleDeg}
                      onChange={(e) => setSunAngleDeg(Number(e.target.value))}
                      className="w-24 accent-amber-600"
                    />
                  </label>
                </div>

                <div>
                  <span className="text-slate-600 font-medium mr-2">Bảng màu kiến trúc (áp dụng mặc định):</span>
                  <div className="inline-flex flex-wrap gap-1 align-middle mt-1">
                    {ARCHITECTURAL_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => onUpdateLand?.({ facadeColor: hex })}
                        style={{ backgroundColor: hex }}
                        className={`w-5 h-5 rounded-full border-2 ${
                          land.facadeColor === hex ? 'border-slate-900 scale-110' : 'border-white'
                        }`}
                        title={hex}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-slate-600 font-medium mb-1">Thêm nhanh hình khối mặc định (14 loại):</div>
                  <div className="flex flex-wrap gap-1">
                    {SHAPE_OPTIONS.filter((s) => s.id !== 'custom_poly').map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => handleAddBlock(s.id)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-400 text-[10px]"
                      >
                        <Plus className="w-2.5 h-2.5 text-teal-700" /> {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Compact Bottom Dock: Camera Presets + Lighting + Timeline */}
        {!compactOverlay ? (
          <div className="bg-white/95 border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-sm flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDockOpen((v) => !v)}
              className="text-slate-500 hover:text-slate-900 p-0.5"
              title={dockOpen ? 'Thu gọn' : 'Mở rộng'}
            >
              {dockOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>

            {dockOpen ? (
              <>
                <div className="flex items-center gap-0.5 bg-slate-100 p-0.5 rounded">
                  {([
                    { id: 'persp', label: 'Phối cảnh' },
                    { id: 'top', label: 'Mặt bằng' },
                    { id: 'front', label: 'Mặt đứng' },
                    { id: 'iso', label: 'Iso' },
                  ] as Array<{ id: CameraPreset; label: string }>).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => sceneRef.current?.setCameraPreset(cam.id)}
                      className="px-1.5 py-0.5 text-[10px] font-medium rounded hover:bg-white text-slate-700 whitespace-nowrap"
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] font-semibold text-slate-700 whitespace-nowrap tabular-nums">
                  T{Math.round(currentMonth)}/{totalMonths}
                </span>
                <input
                  type="range"
                  min={0}
                  max={totalMonths}
                  step={0.5}
                  value={currentMonth}
                  onChange={(e) => setCurrentMonth(Number(e.target.value))}
                  className="flex-1 min-w-[80px] accent-teal-700 h-1.5 cursor-pointer"
                />
                {!readOnly && mode === 'massing' && (
                  <button
                    type="button"
                    onClick={() => setBuilderOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      builderOpen
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Box className="w-3 h-3" /> Studio BIM 3D
                  </button>
                )}
              </>
            ) : (
              <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                Tháng {Math.round(currentMonth)}/{totalMonths} · {activeBlocks.length} Block
              </span>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-between gap-1 bg-slate-950/80 border border-white/15 rounded-lg px-2 py-1 text-white">
            <div className="flex items-center gap-0.5">
              {([
                { id: 'day', label: 'Ngày' },
                { id: 'golden', label: 'Chiều' },
                { id: 'twilight', label: 'Đêm' },
              ] as Array<{ id: LightingPreset; label: string }>).map((lt) => (
                <button
                  key={lt.id}
                  type="button"
                  onClick={() => setLightingPreset(lt.id)}
                  className={`px-1.5 py-0.5 text-[10px] font-semibold rounded ${
                    lightingPreset === lt.id ? 'bg-teal-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {lt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => sceneRef.current?.setCameraPreset('iso')}
              className="px-1.5 py-0.5 text-[10px] text-teal-300 hover:text-white font-semibold"
            >
              Iso
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
