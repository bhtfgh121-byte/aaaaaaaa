import * as THREE from 'three';
import type { BuildingBlockDef, PolyPoint2D, ScenePropDef } from '../../types/fs';
import {
  type BlockComputedMetrics,
  type SiteDimensionsM,
  resolveBlockFootprintPolys,
} from '../../utils/planningSync';
import { scalePolygonFactor } from '../../utils/polygonGeometry';

/** Recursively free all GPU geometries, materials & non-shared textures on an Object3D subtree */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh | THREE.LineSegments | THREE.Line | THREE.InstancedMesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as THREE.Mesh).material;
    if (mat) {
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else {
        mat.dispose();
      }
    }
  });
}

/** Build a Three.js Shape from local (x, z) meter points (exact match after rotateX(-PI/2)!) */
function polygonToShape(outer: PolyPoint2D[], holes?: PolyPoint2D[][]): THREE.Shape {
  const shape = new THREE.Shape();
  outer.forEach((pt, idx) => {
    if (idx === 0) shape.moveTo(pt.x, -pt.z);
    else shape.lineTo(pt.x, -pt.z);
  });
  shape.closePath();

  if (holes && holes.length > 0) {
    for (const hole of holes) {
      if (hole.length < 3) continue;
      const path = new THREE.Path();
      hole.forEach((pt, idx) => {
        if (idx === 0) path.moveTo(pt.x, -pt.z);
        else path.lineTo(pt.x, -pt.z);
      });
      path.closePath();
      shape.holes.push(path);
    }
  }
  return shape;
}

/** Build ONE single merged LineSegments BufferGeometry for all horizontal floor bands (1 draw call!) */
function buildFloorBandsGeometry(
  outer: PolyPoint2D[],
  holes: PolyPoint2D[][] | undefined,
  floors: number,
  floorH: number,
  baseY: number,
  ox = 0,
  oz = 0
): THREE.BufferGeometry | null {
  if (floors <= 1 || outer.length < 3) return null;
  const maxLines = Math.min(floors - 1, 60);
  const step = floors - 1 > maxLines ? (floors - 1) / maxLines : 1;
  const rings: PolyPoint2D[][] = [outer, ...(holes ?? []).filter((h) => h.length >= 3)];

  let totalVerts = 0;
  for (const r of rings) totalVerts += r.length * 2;
  const positions = new Float32Array(maxLines * totalVerts * 3);
  let ptr = 0;

  for (let i = 1; i <= maxLines; i++) {
    const fIdx = Math.min(floors - 1, Math.round(i * step));
    const y = baseY + fIdx * floorH;
    for (const ring of rings) {
      const n = ring.length;
      for (let j = 0; j < n; j++) {
        const a = ring[j];
        const b = ring[(j + 1) % n];
        positions[ptr++] = a.x + ox;
        positions[ptr++] = y;
        positions[ptr++] = a.z + oz;
        positions[ptr++] = b.x + ox;
        positions[ptr++] = y;
        positions[ptr++] = b.z + oz;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions.subarray(0, ptr), 3));
  return geo;
}

export interface ExtrudedLayerOptions {
  color: string;
  opacity?: number;
  wireframe?: boolean;
  showFloorBands?: boolean;
  floors?: number;
  floorH?: number;
  offsetX?: number;
  offsetZ?: number;
  edgeColor?: string;
  edgeOpacity?: number;
  castShadow?: boolean;
  isSelected?: boolean;
  isError?: boolean;
  isWarn?: boolean;
}

/**
 * Create a lightweight extruded polygon massing layer:
 * 1 solid Mesh + 1 crisp EdgesGeometry LineSegments + optional 1 merged FloorBands LineSegments.
 */
export function makeExtrudedPolygonGroup(
  outer: PolyPoint2D[],
  holes: PolyPoint2D[][] | undefined,
  heightM: number,
  baseY: number,
  opts: ExtrudedLayerOptions
): THREE.Group {
  const grp = new THREE.Group();
  if (outer.length < 3 || heightM <= 0.1) return grp;

  const ox = opts.offsetX ?? 0;
  const oz = opts.offsetZ ?? 0;

  const shape = polygonToShape(outer, holes);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: heightM,
    bevelEnabled: false,
    curveSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  if (ox !== 0 || oz !== 0 || baseY !== 0) {
    geo.translate(ox, baseY, oz);
  }
  geo.computeVertexNormals();

  const opacity = opts.opacity ?? 1;
  const matColor = new THREE.Color(opts.color);
  if (opts.isError) {
    matColor.lerp(new THREE.Color('#ef4444'), 0.35);
  } else if (opts.isWarn) {
    matColor.lerp(new THREE.Color('#f59e0b'), 0.2);
  }

  const mat = new THREE.MeshStandardMaterial({
    color: matColor,
    roughness: 0.78,
    metalness: 0.04,
    transparent: opacity < 1,
    opacity,
    wireframe: Boolean(opts.wireframe),
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = Boolean(opts.castShadow && !opts.wireframe);
  mesh.receiveShadow = !opts.wireframe;
  grp.add(mesh);

  // Crisp architectural massing silhouette edges
  const edgesGeo = new THREE.EdgesGeometry(geo, 22);
  const edgeCol = opts.isError
    ? '#dc2626'
    : opts.isSelected
    ? '#0284c7'
    : opts.isWarn
    ? '#d97706'
    : opts.edgeColor ?? '#1e293b';
  const edgeMat = new THREE.LineBasicMaterial({
    color: edgeCol,
    transparent: true,
    opacity: opts.isSelected || opts.isError ? 0.95 : opts.edgeOpacity ?? 0.55,
  });
  const edges = new THREE.LineSegments(edgesGeo, edgeMat);
  grp.add(edges);

  // Optional single-draw-call horizontal floor divisions
  if (opts.showFloorBands && (opts.floors ?? 0) > 1 && (opts.floorH ?? 0) > 0.5 && !opts.wireframe) {
    const bandGeo = buildFloorBandsGeometry(outer, holes, opts.floors!, opts.floorH!, baseY, ox, oz);
    if (bandGeo) {
      const bandMat = new THREE.LineBasicMaterial({
        color: '#0f172a',
        transparent: true,
        opacity: 0.22,
      });
      grp.add(new THREE.LineSegments(bandGeo, bandMat));
    }
  }

  return grp;
}

/** Ground outline following the REAL footprint polygon (NOT a box!) */
function makeFootprintOutline(
  outer: PolyPoint2D[],
  y: number,
  color: string,
  fillOpacity = 0
): THREE.Group {
  const g = new THREE.Group();
  if (outer.length < 3) return g;

  const pts: THREE.Vector3[] = outer.map((p) => new THREE.Vector3(p.x, y, p.z));
  pts.push(new THREE.Vector3(outer[0].x, y, outer[0].z));
  const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const lineMat = new THREE.LineBasicMaterial({ color });
  g.add(new THREE.Line(lineGeo, lineMat));

  if (fillOpacity > 0) {
    const shape = polygonToShape(outer);
    const fillGeo = new THREE.ShapeGeometry(shape);
    fillGeo.rotateX(-Math.PI / 2);
    fillGeo.translate(0, y - 0.02, 0);
    const fillMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: fillOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    g.add(new THREE.Mesh(fillGeo, fillMat));
  }
  return g;
}

export interface BuildMassingBlockOptions {
  isSelected: boolean;
  isError: boolean;
  isWarn: boolean;
  isDimmed: boolean;
  showFloorBands: boolean;
  showBasement: boolean;
  wireframe: boolean;
  castShadow: boolean;
  sectionCutY?: number | null;
}

/**
 * Build a complete lightweight Massing Block THREE.Group anchored at (posXM, 0, posZM) rotated by rotationDeg.
 * Uses ONLY real polygon extrusions (podium + tower + optional twin tower / tierSteps).
 */
export function buildMassingBlockGroup(
  block: BuildingBlockDef,
  metrics: BlockComputedMetrics,
  opts: BuildMassingBlockOptions
): THREE.Group {
  const root = new THREE.Group();
  root.name = `block:${block.id}`;
  root.userData = { blockId: block.id, kind: 'block' };
  root.position.set(metrics.posXM, 0, metrics.posZM);
  root.rotation.y = (metrics.rotationDeg * Math.PI) / 180;

  if (block.hiddenIn3d) {
    root.visible = false;
    return root;
  }

  const polys = resolveBlockFootprintPolys(block);
  const baseOpacity = opts.isDimmed ? 0.25 : 0.96;
  const podiumColor = new THREE.Color(block.facadeColor || '#0f766e').offsetHSL(0, -0.08, 0.08).getStyle();
  const towerColor = block.facadeColor || '#0284c7';

  // Optional basement massing below ground Y=0
  if (opts.showBasement && block.floorsBasement > 0) {
    const bDepth = Math.max(2.5, block.floorsBasement * 3.2);
    const bGrp = makeExtrudedPolygonGroup(polys.podiumPoly, polys.podiumHoles, bDepth, -bDepth, {
      color: '#475569',
      opacity: opts.isDimmed ? 0.15 : 0.45,
      wireframe: opts.wireframe,
      edgeColor: '#334155',
      edgeOpacity: 0.4,
      castShadow: false,
    });
    root.add(bGrp);
  }

  const podiumH = metrics.podiumFloors > 0 ? metrics.podiumFloors * metrics.podiumFloorH : 0;

  // 1. Podium layer (independent footprintPoly!)
  if (metrics.podiumFloors > 0 && podiumH > 0.1) {
    const pGrp = makeExtrudedPolygonGroup(polys.podiumPoly, polys.podiumHoles, podiumH, 0, {
      color: podiumColor,
      opacity: baseOpacity,
      wireframe: opts.wireframe,
      showFloorBands: opts.showFloorBands,
      floors: metrics.podiumFloors,
      floorH: metrics.podiumFloorH,
      castShadow: opts.castShadow,
      isSelected: opts.isSelected,
      isError: opts.isError,
      isWarn: opts.isWarn,
    });
    pGrp.userData = { blockId: block.id, layer: 'podium' };
    root.add(pGrp);
  }

  // 2. Tower / Main body layer
  if (metrics.towerFloors > 0) {
    const towerBasePoly = metrics.podiumFloors > 0 ? polys.towerPoly : polys.podiumPoly;
    const towerBaseHoles = metrics.podiumFloors > 0 ? polys.towerHoles : polys.podiumHoles;
    const ox = metrics.podiumFloors > 0 ? polys.towerOffsetXM : 0;
    const oz = metrics.podiumFloors > 0 ? polys.towerOffsetZM : 0;

    if (block.tierSteps && block.tierSteps.length > 0) {
      let curY = podiumH;
      let remaining = metrics.towerFloors;
      for (const step of block.tierSteps) {
        if (remaining <= 0) break;
        const take = Math.min(remaining, Math.max(1, Math.round(step.floors)));
        const h = take * metrics.stdFloorH;
        const scaled = scalePolygonFactor(towerBasePoly, step.scale);
        const scaledHoles = towerBaseHoles?.map((hl) => scalePolygonFactor(hl, step.scale));
        const tGrp = makeExtrudedPolygonGroup(scaled, scaledHoles, h, curY, {
          color: towerColor,
          opacity: baseOpacity,
          wireframe: opts.wireframe,
          showFloorBands: opts.showFloorBands,
          floors: take,
          floorH: metrics.stdFloorH,
          offsetX: ox + (step.offsetXM ?? 0),
          offsetZ: oz + (step.offsetZM ?? 0),
          castShadow: opts.castShadow,
          isSelected: opts.isSelected,
          isError: opts.isError,
          isWarn: opts.isWarn,
        });
        root.add(tGrp);
        curY += h;
        remaining -= take;
      }
      if (remaining > 0) {
        const last = block.tierSteps[block.tierSteps.length - 1];
        const h = remaining * metrics.stdFloorH;
        const scaled = scalePolygonFactor(towerBasePoly, last.scale);
        const scaledHoles = towerBaseHoles?.map((hl) => scalePolygonFactor(hl, last.scale));
        root.add(
          makeExtrudedPolygonGroup(scaled, scaledHoles, h, curY, {
            color: towerColor,
            opacity: baseOpacity,
            wireframe: opts.wireframe,
            showFloorBands: opts.showFloorBands,
            floors: remaining,
            floorH: metrics.stdFloorH,
            offsetX: ox + (last.offsetXM ?? 0),
            offsetZ: oz + (last.offsetZM ?? 0),
            castShadow: opts.castShadow,
            isSelected: opts.isSelected,
            isError: opts.isError,
            isWarn: opts.isWarn,
          })
        );
      }
    } else {
      const tH = metrics.towerFloors * metrics.stdFloorH;
      const tGrp = makeExtrudedPolygonGroup(towerBasePoly, towerBaseHoles, tH, podiumH, {
        color: towerColor,
        opacity: baseOpacity,
        wireframe: opts.wireframe,
        showFloorBands: opts.showFloorBands,
        floors: metrics.towerFloors,
        floorH: metrics.stdFloorH,
        offsetX: ox,
        offsetZ: oz,
        castShadow: opts.castShadow,
        isSelected: opts.isSelected,
        isError: opts.isError,
        isWarn: opts.isWarn,
      });
      tGrp.userData = { blockId: block.id, layer: 'tower' };
      root.add(tGrp);
    }

    // Optional independent twin tower
    if (polys.twinTowerPoly && polys.twinTowerPoly.length >= 3) {
      const t2Floors = Math.max(1, Math.round((block.twinTowerFloors ?? block.floorsAbove) - metrics.podiumFloors));
      const t2H = t2Floors * metrics.stdFloorH;
      const t2Color = new THREE.Color(towerColor).offsetHSL(0.02, 0, -0.05).getStyle();
      const t2Grp = makeExtrudedPolygonGroup(polys.twinTowerPoly, undefined, t2H, podiumH, {
        color: t2Color,
        opacity: baseOpacity,
        wireframe: opts.wireframe,
        showFloorBands: opts.showFloorBands,
        floors: t2Floors,
        floorH: metrics.stdFloorH,
        castShadow: opts.castShadow,
        isSelected: opts.isSelected,
        isError: opts.isError,
        isWarn: opts.isWarn,
      });
      t2Grp.userData = { blockId: block.id, layer: 'tower' };
      root.add(t2Grp);
    }
  }

  // Real-polygon ground highlight / validation outline
  if (opts.isSelected || opts.isError || opts.isWarn) {
    const col = opts.isError ? '#ef4444' : opts.isSelected ? '#0284c7' : '#f59e0b';
    root.add(makeFootprintOutline(polys.podiumPoly, 0.14, col, opts.isSelected ? 0.14 : 0.08));
  }

  // Ensure every child mesh knows its blockId for fast raycasting
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.userData.blockId = block.id;
    }
  });

  return root;
}

/** Static site ground, boundary rectangle, amber setback dashed line & metric grid (rebuilt ONLY when site dims change) */
export function buildMassingSiteLayer(site: SiteDimensionsM, showGrid: boolean): THREE.Group {
  const g = new THREE.Group();
  g.name = 'siteLayer';

  const pad = Math.max(site.widthM, site.depthM) * 2.2;
  const surroundGeo = new THREE.PlaneGeometry(site.widthM + pad, site.depthM + pad);
  surroundGeo.rotateX(-Math.PI / 2);
  const surroundMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.96,
    metalness: 0,
  });
  const surround = new THREE.Mesh(surroundGeo, surroundMat);
  surround.position.y = -0.18;
  surround.receiveShadow = true;
  g.add(surround);

  // Buildable parcel pad
  const parcelGeo = new THREE.PlaneGeometry(site.widthM, site.depthM);
  parcelGeo.rotateX(-Math.PI / 2);
  const parcelMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.92,
    metalness: 0,
  });
  const parcel = new THREE.Mesh(parcelGeo, parcelMat);
  parcel.position.y = -0.02;
  parcel.receiveShadow = true;
  g.add(parcel);

  const hx = site.widthM / 2;
  const hz = site.depthM / 2;

  // Site boundary thick line
  const bPts = [
    new THREE.Vector3(-hx, 0.08, -hz),
    new THREE.Vector3(hx, 0.08, -hz),
    new THREE.Vector3(hx, 0.08, hz),
    new THREE.Vector3(-hx, 0.08, hz),
    new THREE.Vector3(-hx, 0.08, -hz),
  ];
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(bPts), new THREE.LineBasicMaterial({ color: '#0f172a' })));

  // Amber dashed setback line
  if (site.setbackM > 0 && hx > site.setbackM + 1 && hz > site.setbackM + 1) {
    const sx = hx - site.setbackM;
    const sz = hz - site.setbackM;
    const sPts = [
      new THREE.Vector3(-sx, 0.1, -sz),
      new THREE.Vector3(sx, 0.1, -sz),
      new THREE.Vector3(sx, 0.1, sz),
      new THREE.Vector3(-sx, 0.1, sz),
      new THREE.Vector3(-sx, 0.1, -sz),
    ];
    const sLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(sPts),
      new THREE.LineDashedMaterial({ color: '#d97706', dashSize: 2.5, gapSize: 1.8 })
    );
    sLine.computeLineDistances();
    g.add(sLine);
  }

  // Metric 5m/10m grid strictly inside & slightly around site
  if (showGrid) {
    const step = site.widthM > 180 || site.depthM > 180 ? 10 : 5;
    const minX = -Math.ceil(hx / step) * step;
    const maxX = Math.ceil(hx / step) * step;
    const minZ = -Math.ceil(hz / step) * step;
    const maxZ = Math.ceil(hz / step) * step;
    const verts: number[] = [];
    for (let x = minX; x <= maxX; x += step) {
      verts.push(x, 0.02, minZ, x, 0.02, maxZ);
    }
    for (let z = minZ; z <= maxZ; z += step) {
      verts.push(minX, 0.02, z, maxX, 0.02, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.add(
      new THREE.LineSegments(
        gridGeo,
        new THREE.LineBasicMaterial({ color: '#94a3b8', transparent: true, opacity: 0.35 })
      )
    );
  }

  // Compact RGB axes at origin (0,0,0)
  const axLen = 10;
  const axesGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.16, 0), new THREE.Vector3(axLen, 0.16, 0),
    new THREE.Vector3(0, 0.16, 0), new THREE.Vector3(0, axLen * 0.8, 0),
    new THREE.Vector3(0, 0.16, 0), new THREE.Vector3(0, 0.16, axLen),
  ]);
  const axesCols = new Float32Array([
    0.94, 0.27, 0.27, 0.94, 0.27, 0.27,
    0.13, 0.77, 0.37, 0.13, 0.77, 0.37,
    0.15, 0.48, 0.96, 0.15, 0.48, 0.96,
  ]);
  axesGeo.setAttribute('color', new THREE.BufferAttribute(axesCols, 3));
  g.add(new THREE.LineSegments(axesGeo, new THREE.LineBasicMaterial({ vertexColors: true })));

  return g;
}

/** Lightweight simple context: perimeter roads, InstancedMesh low-poly trees, parking/pool/plaza pads */
export function buildLightweightContextLayer(
  site: SiteDimensionsM,
  sceneProps: ScenePropDef[] | undefined,
  showContext: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'contextLayer';
  if (!showContext) return g;

  const hx = site.widthM / 2;
  const hz = site.depthM / 2;
  const roadW = 10;

  // Perimeter urban roads (south & east simple strips)
  const roadMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.95 });
  const southRoadGeo = new THREE.PlaneGeometry(site.widthM + roadW * 6, roadW);
  southRoadGeo.rotateX(-Math.PI / 2);
  const southRoad = new THREE.Mesh(southRoadGeo, roadMat);
  southRoad.position.set(0, -0.05, hz + roadW / 2 + 1);
  g.add(southRoad);

  const westRoadGeo = new THREE.PlaneGeometry(roadW, site.depthM + roadW * 6);
  westRoadGeo.rotateX(-Math.PI / 2);
  const westRoad = new THREE.Mesh(westRoadGeo, roadMat);
  westRoad.position.set(-hx - roadW / 2 - 1, -0.05, 0);
  g.add(westRoad);

  // Ghosted surrounding urban context blocks (very low-cost grey boxes)
  const ghostMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.9,
    transparent: true,
    opacity: 0.55,
  });
  const ghostPositions: Array<[number, number, number, number, number]> = [
    [-hx - 36, -hz * 0.4, 24, 28, 16],
    [-hx - 34, hz * 0.5, 22, 24, 24],
    [hx + 30, -hz * 0.35, 26, 30, 14],
    [hx + 28, hz * 0.4, 22, 24, 20],
    [-hx * 0.35, -hz - 28, 28, 20, 18],
    [hx * 0.4, -hz - 26, 26, 18, 28],
  ];
  ghostPositions.forEach(([x, z, w, d, h]) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(geo, ghostMat);
    m.position.set(x, h / 2 - 0.15, z);
    g.add(m);
  });

  // Render sceneProps (pads + instanced trees)
  const props = sceneProps ?? [];
  const treeProps = props.filter((p) => p.type === 'tree');
  const otherProps = props.filter((p) => p.type !== 'tree');

  otherProps.forEach((p) => {
    const xM = p.xM ?? p.x * (site.widthM / 20);
    const zM = p.zM ?? p.z * (site.depthM / 20);
    const w = Math.max(2, p.widthM ?? (p.type === 'road' ? 28 : p.type === 'parking' ? 18 : p.type === 'pool' ? 14 : 12) * (p.scale || 1));
    const d = Math.max(2, p.depthM ?? (p.type === 'road' ? 6 : p.type === 'parking' ? 10 : p.type === 'pool' ? 8 : 10) * (p.scale || 1));
    const color =
      p.color ??
      (p.type === 'road'
        ? '#64748b'
        : p.type === 'parking'
        ? '#94a3b8'
        : p.type === 'pool' || p.type === 'river'
        ? '#38bdf8'
        : p.type === 'grass'
        ? '#86efac'
        : p.type === 'plaza'
        ? '#fde68a'
        : '#a3e635');
    const padGeo = new THREE.BoxGeometry(w, 0.25, d);
    const padMat = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
    const mesh = new THREE.Mesh(padGeo, padMat);
    mesh.position.set(xM, 0.08, zM);
    mesh.rotation.y = ((p.rotationDeg ?? 0) * Math.PI) / 180;
    g.add(mesh);
  });

  // All trees combined into 2 InstancedMeshes (trunks + crowns) — 2 draw calls total!
  const defaultTrees: Array<{ x: number; z: number; s: number }> =
    treeProps.length > 0
      ? treeProps.map((p) => ({
          x: p.xM ?? p.x * (site.widthM / 20),
          z: p.zM ?? p.z * (site.depthM / 20),
          s: p.scale || 1,
        }))
      : [
          { x: -hx + 3, z: -hz + 3, s: 1 },
          { x: -hx + 3, z: 0, s: 1.1 },
          { x: -hx + 3, z: hz - 3, s: 0.95 },
          { x: hx - 3, z: -hz + 3, s: 1.05 },
          { x: hx - 3, z: 0, s: 0.9 },
          { x: hx - 3, z: hz - 3, s: 1 },
          { x: -hx * 0.4, z: hz - 2.5, s: 0.9 },
          { x: hx * 0.4, z: hz - 2.5, s: 1.1 },
        ];

  if (defaultTrees.length > 0) {
    const dummy = new THREE.Object3D();
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.36, 2.4, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.95 });
    const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, defaultTrees.length);

    const crownGeo = new THREE.IcosahedronGeometry(2.2, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#4ade80', roughness: 0.85 });
    const crownIM = new THREE.InstancedMesh(crownGeo, crownMat, defaultTrees.length);

    defaultTrees.forEach((t, i) => {
      dummy.position.set(t.x, 1.2 * t.s, t.z);
      dummy.scale.set(t.s, t.s, t.s);
      dummy.rotation.set(0, (i * 1.1) % (Math.PI * 2), 0);
      dummy.updateMatrix();
      trunkIM.setMatrixAt(i, dummy.matrix);

      dummy.position.set(t.x, 3.6 * t.s, t.z);
      dummy.updateMatrix();
      crownIM.setMatrixAt(i, dummy.matrix);
    });
    trunkIM.instanceMatrix.needsUpdate = true;
    crownIM.instanceMatrix.needsUpdate = true;
    trunkIM.computeBoundingSphere();
    crownIM.computeBoundingSphere();
    g.add(trunkIM, crownIM);
  }

  return g;
}

/** Fast structural signature for incremental per-Block diffing */
export function getBlockGeometrySignature(
  block: BuildingBlockDef,
  metrics: BlockComputedMetrics,
  opts: BuildMassingBlockOptions
): string {
  const polys = resolveBlockFootprintPolys(block);
  return JSON.stringify({
    f: polys.podiumPoly,
    fh: polys.podiumHoles,
    t: polys.towerPoly,
    th: polys.towerHoles,
    to: [polys.towerOffsetXM, polys.towerOffsetZM],
    tw: polys.twinTowerPoly,
    twf: block.twinTowerFloors,
    ts: block.tierSteps,
    pf: metrics.podiumFloors,
    tf: metrics.towerFloors,
    bf: block.floorsBasement,
    ph: metrics.podiumFloorH,
    sh: metrics.stdFloorH,
    c: block.facadeColor,
    h: block.hiddenIn3d,
    sel: opts.isSelected,
    err: opts.isError,
    warn: opts.isWarn,
    dim: opts.isDimmed,
    fb: opts.showFloorBands,
    sb: opts.showBasement,
    wf: opts.wireframe,
  });
}
