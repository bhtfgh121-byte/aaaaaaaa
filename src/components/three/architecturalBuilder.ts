import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { BuildingBlockDef, ScenePropDef } from '../../types/fs';
import { loadGlbAsset } from '../../utils/glbStore';
import type { BlockComputedMetrics, SiteDimensionsM } from '../../utils/planningSync';
import {
  ARCH_STYLE_OPTIONS,
  getArchStylePreset,
  ROOF_STYLE_OPTIONS,
} from './archetypeLibrary';

export { ARCH_STYLE_OPTIONS, ROOF_STYLE_OPTIONS };

export type BimDisplayMode =
  | 'massing'
  | 'architectural'
  | 'realistic'
  | 'wireframe'
  | 'floor_by_floor'
  | 'section'
  | 'exploded'
  | 'masterplan';

export interface FacadePbrTextures {
  dayFacade: THREE.CanvasTexture;
  nightFacade: THREE.CanvasTexture;
  stoneTex: THREE.CanvasTexture;
  lawnTex: THREE.CanvasTexture;
  asphaltTex: THREE.CanvasTexture;
  steelTex: THREE.CanvasTexture;
  dispose: () => void;
}

/** Procedural high-detail PBR canvas textures for realistic architectural rendering */
export function createArchitecturalTextures(maxAnisotropy: number): FacadePbrTextures {
  const buildFacade = (night: boolean): THREE.CanvasTexture => {
    const s = 512;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = night ? '#1e293b' : '#e2e8f0';
    ctx.fillRect(0, 0, s, s);

    const cols = 8;
    const rows = 8;
    const cw = s / cols;
    const ch = s / rows;
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = night ? '#334155' : '#cbd5e1';
      ctx.fillRect(0, r * ch, s, ch * 0.18);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.fillRect(0, r * ch + ch * 0.18, s, 3);
      for (let col = 0; col < cols; col++) {
        const x = col * cw + 4;
        const y = r * ch + ch * 0.24;
        const w = cw - 8;
        const h = ch * 0.7;
        const hsh = ((r * 37 + col * 59 + r * col * 11) % 100) / 100;
        const grad = ctx.createLinearGradient(x, y, x, y + h);
        if (night && hsh > 0.5) {
          grad.addColorStop(0, '#fef08a');
          grad.addColorStop(0.55, '#fbbf24');
          grad.addColorStop(1, '#b45309');
        } else if (night && hsh > 0.3) {
          grad.addColorStop(0, '#bae6fd');
          grad.addColorStop(1, '#1e293b');
        } else if (hsh > 0.65) {
          grad.addColorStop(0, '#e0f2fe');
          grad.addColorStop(0.5, '#7dd3fc');
          grad.addColorStop(1, '#334155');
        } else {
          grad.addColorStop(0, '#94a3b8');
          grad.addColorStop(0.5, '#475569');
          grad.addColorStop(1, '#0f172a');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);

        // Diagonal reflection sheen
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + w * 0.45, y);
        ctx.lineTo(x + w * 0.12, y + h);
        ctx.lineTo(x, y + h);
        ctx.closePath();
        ctx.fill();

        // Dark aluminum mullions
        ctx.fillStyle = 'rgba(15,23,42,0.52)';
        ctx.fillRect(x + w / 2 - 1, y, 2, h);
        ctx.fillRect(x, y + h * 0.58, w, 1.5);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const buildStone = (): THREE.CanvasTexture => {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ddd8ce';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(15,23,42,0.035)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect((i * 47) % s, (i * 83) % s, 5, 3);
    }
    ctx.strokeStyle = 'rgba(100,116,139,0.22)';
    ctx.lineWidth = 1.5;
    for (let p = 0; p <= s; p += 64) {
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(s, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, s); ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 2);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const buildLawn = (): THREE.CanvasTexture => {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#4e9a5d';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 2400; i++) {
      const x = (i * 61 + (i % 9) * 17) % s;
      const y = (i * 107 + (i % 7) * 29) % s;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(134,239,172,0.22)' : i % 3 === 1 ? 'rgba(20,83,45,0.18)' : 'rgba(253,224,71,0.06)';
      ctx.fillRect(x, y, 3, 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(8, 8);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const buildAsphalt = (): THREE.CanvasTexture => {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect((i * 31) % s, (i * 73) % s, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 4);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const buildCorrugatedSteel = (): THREE.CanvasTexture => {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? 'rgba(15,23,42,0.14)' : 'rgba(255,255,255,0.22)';
      ctx.fillRect(x, 0, 4, s);
    }
    ctx.fillStyle = 'rgba(15,23,42,0.16)';
    for (let y = 0; y < s; y += 64) {
      ctx.fillRect(0, y, s, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const dayFacade = buildFacade(false);
  const nightFacade = buildFacade(true);
  const stoneTex = buildStone();
  const lawnTex = buildLawn();
  const asphaltTex = buildAsphalt();
  const steelTex = buildCorrugatedSteel();

  return {
    dayFacade,
    nightFacade,
    stoneTex,
    lawnTex,
    asphaltTex,
    steelTex,
    dispose: () => {
      dayFacade.dispose();
      nightFacade.dispose();
      stoneTex.dispose();
      lawnTex.dispose();
      asphaltTex.dispose();
      steelTex.dispose();
    },
  };
}

/** Shared helper to create a 2D shape matching any BuildingShapeType in exact meters */
function createPlanShape(shapeType: BuildingBlockDef['shapeType'], w: number, d: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  if (shapeType === 'l_shape') {
    s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, -hd + d * 0.42);
    s.lineTo(-hw + w * 0.44, -hd + d * 0.42); s.lineTo(-hw + w * 0.44, hd); s.lineTo(-hw, hd);
  } else if (shapeType === 'u_shape') {
    s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, hd); s.lineTo(hw - w * 0.28, hd);
    s.lineTo(hw - w * 0.28, -hd + d * 0.42); s.lineTo(-hw + w * 0.28, -hd + d * 0.42);
    s.lineTo(-hw + w * 0.28, hd); s.lineTo(-hw, hd);
  } else if (shapeType === 'h_shape') {
    s.moveTo(-hw, -hd); s.lineTo(-hw + w * 0.28, -hd); s.lineTo(-hw + w * 0.28, -d * 0.16);
    s.lineTo(hw - w * 0.28, -d * 0.16); s.lineTo(hw - w * 0.28, -hd); s.lineTo(hw, -hd);
    s.lineTo(hw, hd); s.lineTo(hw - w * 0.28, hd); s.lineTo(hw - w * 0.28, d * 0.16);
    s.lineTo(-hw + w * 0.28, d * 0.16); s.lineTo(-hw + w * 0.28, hd); s.lineTo(-hw, hd);
  } else if (shapeType === 't_shape') {
    s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, -hd + d * 0.4);
    s.lineTo(w * 0.22, -hd + d * 0.4); s.lineTo(w * 0.22, hd); s.lineTo(-w * 0.22, hd);
    s.lineTo(-w * 0.22, -hd + d * 0.4); s.lineTo(-hw, -hd + d * 0.4);
  } else if (shapeType === 'o_courtyard') {
    s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, hd); s.lineTo(-hw, hd);
    const hole = new THREE.Path();
    const cw = hw * 0.48;
    const cd = hd * 0.46;
    hole.moveTo(-cw, -cd); hole.lineTo(-cw, cd); hole.lineTo(cw, cd); hole.lineTo(cw, -cd);
    s.holes.push(hole);
  } else if (shapeType === 'cylinder') {
    s.absarc(0, 0, Math.min(hw, hd), 0, Math.PI * 2, false);
  } else if (shapeType === 'hex_tower') {
    const r = Math.min(hw, hd);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
    }
  } else {
    s.moveTo(-hw, -hd); s.lineTo(hw, -hd); s.lineTo(hw, hd); s.lineTo(-hw, hd);
  }
  s.closePath();
  return s;
}

function addRooftop(
  parent: THREE.Group,
  yTop: number,
  w: number,
  d: number,
  roofStyle: BuildingBlockDef['roofStyle'],
  accentMat: THREE.Material,
  slabMat: THREE.Material,
  treeMat: THREE.Material,
  isWire: boolean
) {
  const parapetH = 1.1;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, parapetH, d + 0.3), slabMat);
  parapet.position.y = yTop + parapetH / 2 - 0.1;
  parapet.castShadow = !isWire;
  parent.add(parapet);

  if (roofStyle === 'pitched') {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.56, Math.min(5.5, Math.min(w, d) * 0.28), 4), accentMat);
    peak.position.y = yTop + Math.min(5.5, Math.min(w, d) * 0.28) / 2 + parapetH * 0.4;
    peak.rotation.y = Math.PI / 4;
    peak.scale.set(w / Math.max(w, d) * 1.18, 1, d / Math.max(w, d) * 1.18);
    peak.castShadow = !isWire;
    parent.add(peak);
  } else if (roofStyle === 'crown_fin') {
    const crownH = 3.2;
    const nFins = Math.max(5, Math.min(14, Math.floor(w / 2.6)));
    for (let i = 0; i < nFins; i++) {
      const fx = -w * 0.44 + (i / Math.max(1, nFins - 1)) * w * 0.88;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, crownH, d * 0.88), accentMat);
      fin.position.set(fx, yTop + crownH / 2 + parapetH * 0.5, 0);
      fin.castShadow = !isWire;
      parent.add(fin);
    }
    const ring = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.5, d * 0.94), accentMat);
    ring.position.y = yTop + crownH + parapetH * 0.5;
    parent.add(ring);
  } else if (roofStyle === 'helipad_mech') {
    const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.36, 3.6, d * 0.36), slabMat);
    core.position.set(-w * 0.16, yTop + 1.8 + parapetH * 0.5, 0);
    core.castShadow = !isWire;
    parent.add(core);
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(Math.min(w, d) * 0.26, Math.min(w, d) * 0.26, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
    );
    pad.position.set(w * 0.18, yTop + parapetH + 0.18, 0);
    parent.add(pad);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(Math.min(w, d) * 0.18, Math.min(w, d) * 0.22, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(w * 0.18, yTop + parapetH + 0.37, 0);
    parent.add(ring);
  } else {
    // flat_garden
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.3, d * 0.88), treeMat);
    deck.position.y = yTop + parapetH * 0.65;
    parent.add(deck);
    const shrubs = Math.min(10, Math.max(4, Math.floor((w + d) / 9)));
    for (let i = 0; i < shrubs; i++) {
      const a = (i / shrubs) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.SphereGeometry(1.1 + (i % 3) * 0.35, 8, 6), treeMat);
      b.position.set(Math.cos(a) * w * 0.28, yTop + parapetH + 0.6, Math.sin(a) * d * 0.28);
      b.scale.y = 0.68;
      parent.add(b);
    }
    const core = new THREE.Mesh(new THREE.BoxGeometry(w * 0.24, 2.6, d * 0.26), slabMat);
    core.position.y = yTop + parapetH + 1.1;
    parent.add(core);
  }
}

function buildIndustrialHall(
  g: THREE.Group,
  w: number,
  d: number,
  h: number,
  facadeTex: THREE.Texture,
  accentColor: number,
  wallColor: number,
  isWire: boolean,
  isMassing: boolean
) {
  const eaveH = h * 0.78;
  const ridgeH = h - eaveH;

  const steelMat = new THREE.MeshStandardMaterial({
    color: wallColor,
    map: isMassing ? undefined : facadeTex,
    roughness: 0.42,
    metalness: 0.58,
    wireframe: isWire,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.38,
    metalness: 0.52,
    wireframe: isWire,
  });
  const bayMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6, wireframe: isWire });
  const skyMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 0.25, roughness: 0.15, transparent: true, opacity: 0.78, wireframe: isWire });

  // Concrete apron slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w + 1.4, 0.35, d + 1.4), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9, wireframe: isWire }));
  slab.position.y = 0.175;
  slab.receiveShadow = true;
  g.add(slab);

  // Main extruded portal-frame gable hall
  const profile = new THREE.Shape();
  profile.moveTo(-d / 2, 0);
  profile.lineTo(d / 2, 0);
  profile.lineTo(d / 2, eaveH);
  profile.lineTo(0, eaveH + ridgeH);
  profile.lineTo(-d / 2, eaveH);
  profile.closePath();

  const hallGeo = new THREE.ExtrudeGeometry(profile, { depth: w, bevelEnabled: false });
  hallGeo.translate(0, 0, -w / 2);
  hallGeo.rotateY(Math.PI / 2);
  const hall = new THREE.Mesh(hallGeo, steelMat);
  hall.position.y = 0.35;
  hall.castShadow = !isWire;
  hall.receiveShadow = true;
  g.add(hall);

  // Accent roof sheet band + translucent skylight ridge
  const roofSlopeLen = Math.hypot(d / 2 + 0.8, ridgeH);
  const slopeAngle = Math.atan2(ridgeH, d / 2);
  [-1, 1].forEach((side) => {
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.32, roofSlopeLen), trimMat);
    roof.position.set(0, 0.35 + eaveH + ridgeH * 0.5 + 0.1, side * (d / 4 + 0.2));
    roof.rotation.x = side * slopeAngle;
    roof.castShadow = !isWire;
    g.add(roof);
  });

  const skylight = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.55, Math.max(1.8, d * 0.14)), skyMat);
  skylight.position.set(0, 0.35 + eaveH + ridgeH + 0.2, 0);
  g.add(skylight);

  // Structural steel portal pilasters along front/back walls
  const bays = Math.max(4, Math.min(12, Math.floor(w / 6)));
  for (let i = 0; i <= bays; i++) {
    const px = -w / 2 + (i / bays) * w;
    [-1, 1].forEach((s) => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, eaveH, 0.55), trimMat);
      col.position.set(px, 0.35 + eaveH / 2, s * (d / 2 + 0.12));
      g.add(col);
    });
  }

  // Loading dock canopies & roll-up doors on front face (+Z)
  const dockCount = Math.max(2, Math.min(5, Math.floor(w / 9)));
  for (let i = 0; i < dockCount; i++) {
    const dx = -w * 0.36 + (i / Math.max(1, dockCount - 1)) * w * 0.72;
    const door = new THREE.Mesh(new THREE.BoxGeometry(3.8, Math.min(4.6, eaveH * 0.65), 0.35), bayMat);
    door.position.set(dx, 0.35 + Math.min(4.6, eaveH * 0.65) / 2, d / 2 + 0.14);
    g.add(door);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.28, 2.2), trimMat);
    canopy.position.set(dx, 0.35 + Math.min(4.6, eaveH * 0.65) + 0.3, d / 2 + 1.15);
    canopy.castShadow = !isWire;
    g.add(canopy);
  }

  // Roof exhaust turbine vents
  const vents = Math.max(3, Math.floor(w / 10));
  for (let i = 0; i < vents; i++) {
    const vx = -w * 0.35 + (i / Math.max(1, vents - 1)) * w * 0.7;
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.9, 10), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 }));
    v.position.set(vx, 0.35 + eaveH + ridgeH * 0.62 + 0.5, d * 0.18);
    g.add(v);
  }
}

function buildTownhouseRow(
  g: THREE.Group,
  w: number,
  d: number,
  h: number,
  floors: number,
  wallMat: THREE.Material,
  accentMat: THREE.Material,
  glassMat: THREE.Material,
  slabMat: THREE.Material,
  isWire: boolean,
  isShophouse: boolean
) {
  const units = Math.max(3, Math.min(8, Math.round(w / 5.2)));
  const unitW = w / units;
  const fH = h / Math.max(1, floors);

  for (let i = 0; i < units; i++) {
    const ux = -w / 2 + unitW * (i + 0.5);
    const altTint = i % 2 === 0 ? wallMat : slabMat;

    // Ground floor arcade / shopfront
    const ground = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.18, fH, isShophouse ? d * 0.88 : d), isShophouse ? accentMat : altTint);
    ground.position.set(ux, fH / 2, isShophouse ? -d * 0.06 : 0);
    ground.castShadow = !isWire;
    ground.receiveShadow = true;
    g.add(ground);

    if (isShophouse) {
      // Shophouse front colonnade pillars & recessed storefront glass
      const storeGlass = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.7, fH * 0.76, 0.25), glassMat);
      storeGlass.position.set(ux, fH * 0.4, d * 0.39);
      g.add(storeGlass);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.42, fH, 0.42), slabMat);
      col.position.set(ux - unitW / 2 + 0.22, fH / 2, d / 2 - 0.22);
      g.add(col);
      if (i === units - 1) {
        const colR = new THREE.Mesh(new THREE.BoxGeometry(0.42, fH, 0.42), slabMat);
        colR.position.set(ux + unitW / 2 - 0.22, fH / 2, d / 2 - 0.22);
        g.add(colR);
      }
      const sign = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.25, 0.65, 0.3), accentMat);
      sign.position.set(ux, fH + 0.15, d / 2 + 0.05);
      g.add(sign);
    }

    // Upper floors body
    const upperH = Math.max(2, h - fH);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(unitW - 0.22, upperH, d), altTint);
    upper.position.set(ux, fH + upperH / 2, 0);
    upper.castShadow = !isWire;
    upper.receiveShadow = true;
    g.add(upper);

    // Individual window bays & balconies
    for (let f = 1; f < floors; f++) {
      const fy = f * fH;
      const win = new THREE.Mesh(new THREE.BoxGeometry(unitW * 0.68, fH * 0.56, 0.2), glassMat);
      win.position.set(ux, fy + fH * 0.5, d / 2 + 0.05);
      g.add(win);
      const bal = new THREE.Mesh(new THREE.BoxGeometry(unitW * 0.78, 0.22, 0.9), slabMat);
      bal.position.set(ux, fy + 0.12, d / 2 + 0.45);
      g.add(bal);
    }

    // Party wall fin separating units
    const div = new THREE.Mesh(new THREE.BoxGeometry(0.24, h + 0.6, d + 0.35), slabMat);
    div.position.set(ux - unitW / 2, (h + 0.6) / 2, 0);
    g.add(div);

    // Pitched roof cap
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(unitW, d) * 0.58, 2.2, 4), accentMat);
    roof.position.set(ux, h + 1.0, 0);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set((unitW / Math.max(unitW, d)) * 1.15, 1, (d / Math.max(unitW, d)) * 1.15);
    roof.castShadow = !isWire;
    g.add(roof);
  }
}

function buildVillaBlock(
  g: THREE.Group,
  w: number,
  d: number,
  h: number,
  wallMat: THREE.Material,
  accentMat: THREE.Material,
  glassMat: THREE.Material,
  slabMat: THREE.Material,
  treeMat: THREE.Material,
  isWire: boolean
) {
  // Raised plinth terrace
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(w, 0.45, d), slabMat);
  plinth.position.y = 0.225;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Main L-massing ground volume
  const gH = h * 0.46;
  const vol1 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, gH, d * 0.68), wallMat);
  vol1.position.set(0, 0.45 + gH / 2, -d * 0.08);
  vol1.castShadow = !isWire;
  vol1.receiveShadow = true;
  g.add(vol1);

  // Corner panoramic glass living room
  const cornerGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, gH * 0.84, d * 0.4), glassMat);
  cornerGlass.position.set(w * 0.2, 0.45 + gH * 0.44, d * 0.12);
  g.add(cornerGlass);

  // Upper cantilevered volume
  const uH = h * 0.48;
  const vol2 = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, uH, d * 0.56), wallMat);
  vol2.position.set(-w * 0.08, 0.45 + gH + uH / 2, -d * 0.06);
  vol2.castShadow = !isWire;
  g.add(vol2);

  // Hip pitched roof with deep tropical eaves
  const roofH = Math.min(3.4, h * 0.26);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w * 0.78, d * 0.68) * 0.74, roofH, 4), accentMat);
  roof.position.set(-w * 0.08, 0.45 + gH + uH + roofH / 2, -d * 0.06);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1.06, 1, 0.92);
  roof.castShadow = !isWire;
  g.add(roof);

  // Garden hedge & tiny pool
  const pool = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.34, 0.22, d * 0.22),
    new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.12, metalness: 0.25 })
  );
  pool.position.set(w * 0.24, 0.32, d * 0.32);
  g.add(pool);
  const hedge = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.85, 0.55), treeMat);
  hedge.position.set(0, 0.62, -d * 0.46);
  g.add(hedge);
}

function buildAmenityClubhouse(
  g: THREE.Group,
  w: number,
  d: number,
  h: number,
  wallMat: THREE.Material,
  accentMat: THREE.Material,
  glassMat: THREE.Material,
  slabMat: THREE.Material,
  isWire: boolean
) {
  const deck = new THREE.Mesh(new THREE.BoxGeometry(w, 0.4, d), slabMat);
  deck.position.y = 0.2;
  deck.receiveShadow = true;
  g.add(deck);

  const glassCore = new THREE.Mesh(new THREE.BoxGeometry(w * 0.74, h * 0.82, d * 0.52), glassMat);
  glassCore.position.set(0, 0.4 + h * 0.41, -d * 0.1);
  glassCore.castShadow = !isWire;
  g.add(glassCore);

  // Feature columns
  const cols = Math.max(4, Math.floor(w / 5));
  for (let i = 0; i < cols; i++) {
    const cx = -w * 0.42 + (i / Math.max(1, cols - 1)) * w * 0.84;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, h * 0.86, 10), wallMat);
    col.position.set(cx, 0.4 + h * 0.43, d * 0.22);
    g.add(col);
  }

  // Sweeping overhanging pavilion roof
  const eave = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.65, d * 0.76), accentMat);
  eave.position.set(0, 0.4 + h * 0.86 + 0.3, -d * 0.04);
  eave.castShadow = !isWire;
  g.add(eave);

  // Reflection pool strip in front
  const pool = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.78, 0.18, d * 0.22),
    new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.08, metalness: 0.35 })
  );
  pool.position.set(0, 0.42, d * 0.34);
  g.add(pool);
}

/**
 * Load a user-uploaded GLB/GLTF asset from IndexedDB and normalize it to bottom-center (0,0,0)
 * matching the Block's real-meter target dimensions.
 */
export async function loadBlockGlbFromStore(
  glbAssetId: string,
  targetLengthM: number,
  targetWidthM: number,
  targetHeightM: number,
  scaleMultiplier = 1
): Promise<THREE.Group | null> {
  const asset = await loadGlbAsset(glbAssetId);
  if (!asset) return null;
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(asset.data.slice(0), '', (res) => resolve(res as unknown as { scene: THREE.Group }), reject);
  });

  const raw = gltf.scene;
  raw.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  const box = new THREE.Box3().setFromObject(raw);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const safeX = Math.max(0.001, size.x);
  const safeY = Math.max(0.001, size.y);
  const safeZ = Math.max(0.001, size.z);
  const fitScale = Math.min(targetLengthM / safeX, targetWidthM / safeZ, targetHeightM / safeY) * scaleMultiplier;

  raw.position.set(-center.x, -box.min.y, -center.z);
  const wrapper = new THREE.Group();
  wrapper.scale.setScalar(fitScale);
  wrapper.add(raw);
  return wrapper;
}

/**
 * Build a REAL-METER architectural Block group (`1 Three.js unit = 1 meter`).
 * Origin of returned Group is bottom-center `(0, 0, 0)` sitting flush on `y = 0`.
 */
export function buildRealisticBlockGroupRealMeters(
  b: BuildingBlockDef,
  bm: BlockComputedMetrics,
  textures: FacadePbrTextures,
  options: {
    displayMode: BimDisplayMode;
    isNight: boolean;
    isSelected: boolean;
    isDimmed: boolean;
    hasError?: boolean;
    hasWarning?: boolean;
    activeFloor: number;
    clipPlane?: THREE.Plane;
  }
): THREE.Group {
  const { displayMode, isNight, isSelected, isDimmed, hasError, hasWarning, activeFloor, clipPlane } = options;
  const g = new THREE.Group();
  g.userData.blockId = b.id;
  g.userData.entityId = `block:${b.id}`;
  g.name = `block-${b.id}`;

  const style = getArchStylePreset(b.archStyle);
  const isWire = displayMode === 'wireframe';
  const isMassing = displayMode === 'massing' || displayMode === 'masterplan';
  const isRealistic = displayMode === 'realistic' || displayMode === 'section' || displayMode === 'exploded';
  const facadeTex = isNight ? textures.nightFacade : textures.dayFacade;
  const baseColor = new THREE.Color(b.facadeColor || style.swatchHex);

  const podL = bm.podiumLengthM;
  const podW = bm.podiumWidthM;
  const towL = bm.lengthM;
  const towW = bm.widthM;
  const podH = bm.podiumFloors * bm.podiumFloorH;
  const towH = bm.towerFloors * bm.stdFloorH;
  const totalH = Math.max(2.5, bm.heightM);
  const explodedGap = displayMode === 'exploded' ? 3.2 : 0;

  const clipList = displayMode === 'section' && clipPlane ? [clipPlane] : [];

  const podMat = new THREE.MeshStandardMaterial({
    color: isMassing ? baseColor : style.wallColor,
    map: isRealistic ? textures.stoneTex : undefined,
    roughness: style.roughness,
    metalness: style.metalness * 0.6,
    wireframe: isWire,
    transparent: isDimmed,
    opacity: isDimmed ? 0.28 : 1,
    clippingPlanes: clipList,
    side: clipList.length ? THREE.DoubleSide : THREE.FrontSide,
  });

  const towMat = new THREE.MeshStandardMaterial({
    color: isMassing ? baseColor : style.wallColor,
    map: isRealistic ? facadeTex : undefined,
    emissive: isNight && isRealistic ? new THREE.Color(0x1e293b) : new THREE.Color(0x000000),
    emissiveIntensity: isNight ? 0.45 : 0,
    roughness: isRealistic ? 0.24 : style.roughness,
    metalness: isRealistic ? 0.42 : style.metalness,
    wireframe: isWire,
    transparent: isDimmed,
    opacity: isDimmed ? 0.28 : 1,
    clippingPlanes: clipList,
    side: clipList.length ? THREE.DoubleSide : THREE.FrontSide,
  });

  const glassColor = b.glassColor ? new THREE.Color(b.glassColor) : new THREE.Color(style.glassColor);
  const glassMat = new THREE.MeshStandardMaterial({
    color: glassColor,
    roughness: style.glassRoughness,
    metalness: style.glassMetalness,
    transparent: true,
    opacity: isDimmed ? 0.16 : style.glassOpacity,
    wireframe: isWire,
    clippingPlanes: clipList,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: baseColor.clone().lerp(new THREE.Color(style.accentColor), 0.45),
    roughness: Math.max(0.18, style.roughness * 0.8),
    metalness: Math.min(0.85, style.metalness + 0.15),
    wireframe: isWire,
    transparent: isDimmed,
    opacity: isDimmed ? 0.28 : 1,
    clippingPlanes: clipList,
  });

  const slabMat = new THREE.MeshStandardMaterial({
    color: style.trimColor,
    roughness: 0.72,
    metalness: 0.12,
    wireframe: isWire,
    transparent: isDimmed,
    opacity: isDimmed ? 0.28 : 1,
    clippingPlanes: clipList,
  });

  const treeMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.85, wireframe: isWire });

  // Specialized distinct silhouettes by archetype!
  const archetype = b.buildingArchetype ?? 'apt_highrise';

  if (b.glbAssetId) {
    // Grounded translucent bounding footprint until GLB finishes async loading
    const placeholder = new THREE.Mesh(
      new THREE.BoxGeometry(towL, totalH, towW),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, transparent: true, opacity: 0.22, wireframe: true })
    );
    placeholder.position.y = totalH / 2;
    placeholder.name = 'glb-placeholder';
    g.add(placeholder);
  } else if (archetype === 'industrial' || b.shapeType === 'industrial_hall') {
    buildIndustrialHall(g, towL, towW, totalH, textures.steelTex, accentMat.color.getHex(), style.wallColor, isWire, isMassing);
  } else if (archetype === 'townhouse') {
    buildTownhouseRow(g, towL, towW, totalH, bm.podiumFloors + bm.towerFloors, podMat, accentMat, glassMat, slabMat, isWire, false);
  } else if (archetype === 'shophouse') {
    buildTownhouseRow(g, towL, towW, totalH, bm.podiumFloors + bm.towerFloors, podMat, accentMat, glassMat, slabMat, isWire, true);
  } else if (archetype === 'villa' || b.shapeType === 'villa_cluster') {
    buildVillaBlock(g, towL, towW, totalH, podMat, accentMat, glassMat, slabMat, treeMat, isWire);
  } else if (archetype === 'amenity') {
    buildAmenityClubhouse(g, towL, towW, totalH, podMat, accentMat, glassMat, slabMat, isWire);
  } else {
    // High-rise / Mid-rise / Office / Mall / Mixed-use multi-part podium + tower massing
    // 1. Podium
    if (bm.podiumFloors > 0) {
      const podGeo = new THREE.BoxGeometry(podL, podH, podW);
      const podMesh = new THREE.Mesh(podGeo, podMat);
      podMesh.position.y = podH / 2;
      podMesh.castShadow = !isWire;
      podMesh.receiveShadow = true;
      g.add(podMesh);

      if (!isMassing && !isWire) {
        // Storefront dark glazing band around podium
        const shopBand = new THREE.Mesh(new THREE.BoxGeometry(podL + 0.16, Math.max(2.4, bm.podiumFloorH * 0.72), podW + 0.16), glassMat);
        shopBand.position.y = bm.podiumFloorH * 0.45;
        g.add(shopBand);

        if (b.hasGrandLobby !== false) {
          const canopy = new THREE.Mesh(new THREE.BoxGeometry(Math.min(podL * 0.52, 16), 0.55, 4.4), accentMat);
          canopy.position.set(0, Math.min(4.6, podH * 0.85), podW / 2 + 2.1);
          canopy.castShadow = true;
          g.add(canopy);
        }

        // Podium slab cornice
        const cornice = new THREE.Mesh(new THREE.BoxGeometry(podL + 0.8, 0.55, podW + 0.8), slabMat);
        cornice.position.y = podH;
        g.add(cornice);

        // Mall skylight atrium dome
        if (archetype === 'mall' && bm.towerFloors === 0) {
          const dome = new THREE.Mesh(new THREE.BoxGeometry(podL * 0.56, 2.2, podW * 0.42), glassMat);
          dome.position.y = podH + 1.1;
          g.add(dome);
        }
      }
    }

    // 2. Tower
    if (bm.towerFloors > 0 || bm.podiumFloors === 0) {
      const effectiveTowH = bm.towerFloors > 0 ? towH : totalH;
      const towBaseY = (bm.towerFloors > 0 ? podH : 0) + explodedGap;

      const addExtrudedTower = (w: number, d: number, h: number, y0: number, xOff = 0, zOff = 0) => {
        const shape = createPlanShape(b.shapeType, w, d);
        const geo = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, towMat);
        mesh.position.set(xOff, y0, zOff);
        mesh.castShadow = !isWire;
        mesh.receiveShadow = true;
        g.add(mesh);

        // Architectural horizontal floor bands, balconies & vertical louvers
        if (!isMassing && !isWire && (displayMode === 'architectural' || displayMode === 'realistic')) {
          const floorsHere = Math.max(1, Math.round(h / bm.stdFloorH));
          const step = floorsHere > 20 ? 3 : floorsHere > 12 ? 2 : 1;
          if (b.hasBalconies !== false && b.shapeType !== 'cylinder') {
            for (let f = step; f < floorsHere; f += step) {
              const ly = y0 + f * bm.stdFloorH;
              const ledge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.55, 0.24, d + 0.55), slabMat);
              ledge.position.set(xOff, ly, zOff);
              g.add(ledge);
            }
          }
          if (b.hasSunLouvers !== false) {
            const finCount = Math.max(3, Math.min(9, Math.floor(w / 4.2)));
            for (let i = 0; i < finCount; i++) {
              const fx = xOff - w * 0.42 + (i / Math.max(1, finCount - 1)) * w * 0.84;
              const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, h * 0.94, 0.55), accentMat);
              fin.position.set(fx, y0 + h / 2, zOff + d / 2 + 0.16);
              g.add(fin);
            }
          }
        }
      };

      if (b.shapeType === 'twin_tower') {
        const singleW = towL * 0.42;
        const gap = towL * 0.16;
        addExtrudedTower(singleW, towW, effectiveTowH, towBaseY, -(singleW + gap) / 2, 0);
        addExtrudedTower(singleW, towW, effectiveTowH * 0.92, towBaseY, (singleW + gap) / 2, 0);
        // Skybridge connector
        if (effectiveTowH > 22) {
          const bridge = new THREE.Mesh(new THREE.BoxGeometry(gap + 0.8, 3.2, towW * 0.44), glassMat);
          bridge.position.set(0, towBaseY + effectiveTowH * 0.62, 0);
          g.add(bridge);
        }
        addRooftop(g, towBaseY + effectiveTowH, singleW, towW, b.roofStyle, accentMat, slabMat, treeMat, isWire);
      } else if (b.shapeType === 'setback') {
        addExtrudedTower(towL, towW, effectiveTowH * 0.52, towBaseY);
        addExtrudedTower(towL * 0.82, towW * 0.84, effectiveTowH * 0.28, towBaseY + effectiveTowH * 0.52);
        addExtrudedTower(towL * 0.66, towW * 0.68, effectiveTowH * 0.2, towBaseY + effectiveTowH * 0.8);
        addRooftop(g, towBaseY + effectiveTowH, towL * 0.66, towW * 0.68, b.roofStyle, accentMat, slabMat, treeMat, isWire);
      } else {
        addExtrudedTower(towL, towW, effectiveTowH, towBaseY);
        addRooftop(g, towBaseY + effectiveTowH, towL, towW, b.roofStyle, accentMat, slabMat, treeMat, isWire);
      }

      // Highlight active floor in floor_by_floor mode
      if (displayMode === 'floor_by_floor') {
        const capped = Math.max(1, Math.min(b.floorsAbove, activeFloor));
        const isPod = capped <= bm.podiumFloors;
        const fy = isPod
          ? (capped - 1) * bm.podiumFloorH + bm.podiumFloorH / 2
          : podH + (capped - bm.podiumFloors - 1) * bm.stdFloorH + bm.stdFloorH / 2;
        const ring = new THREE.Mesh(
          new THREE.BoxGeometry((isPod ? podL : towL) + 1.4, (isPod ? bm.podiumFloorH : bm.stdFloorH) * 0.92, (isPod ? podW : towW) + 1.4),
          new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.34, depthWrite: false })
        );
        ring.position.y = fy;
        g.add(ring);
      }
    }
  }

  // Ground footprint OBB outline for selection / collision / out-of-bounds validation!
  const footL = bm.podiumFloors > 0 ? Math.max(podL, towL) : towL;
  const footW = bm.podiumFloors > 0 ? Math.max(podW, towW) : towW;
  const outlineColor = hasError
    ? 0xef4444
    : isSelected
    ? 0x0ea5e9
    : hasWarning
    ? 0xf59e0b
    : null;

  if (outlineColor !== null) {
    const pad = hasError ? 0.55 : 0.35;
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(footL + pad, totalH + (isSelected ? 0.6 : 0.3), footW + pad));
    const edgeMat = new THREE.LineBasicMaterial({ color: outlineColor });
    const wireBox = new THREE.LineSegments(edgeGeo, edgeMat);
    wireBox.position.y = totalH / 2 + 0.1;
    wireBox.name = 'validation-outline';
    g.add(wireBox);

    // Ground glow pad for instant spatial readability
    const padGeo = new THREE.PlaneGeometry(footL + 1.2, footW + 1.2);
    const padMat = new THREE.MeshBasicMaterial({
      color: outlineColor,
      transparent: true,
      opacity: hasError ? 0.28 : 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const groundPad = new THREE.Mesh(padGeo, padMat);
    groundPad.rotation.x = -Math.PI / 2;
    groundPad.position.y = 0.08;
    g.add(groundPad);
  }

  return g;
}

/**
 * Build real-meter site ground, boundary rectangle, setback rectangle, compass axes,
 * InstancedMesh surrounding urban trees/lamps/buildings, and user-placed ScenePropDef items.
 */
export function buildRealMeterSiteContext(
  site: SiteDimensionsM,
  sceneProps: ScenePropDef[],
  textures: FacadePbrTextures,
  options: { isNight: boolean; showContext: boolean; showGrid: boolean }
): THREE.Group {
  const ctxGroup = new THREE.Group();
  ctxGroup.name = 'site-context';
  const { widthM, depthM, setbackM } = site;
  const maxSpan = Math.max(widthM, depthM, 60);

  // Outer urban ground plane
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(maxSpan * 5, maxSpan * 5),
    new THREE.MeshStandardMaterial({
      color: options.isNight ? 0x1e293b : 0xdbe3ec,
      roughness: 0.96,
      metalness: 0.02,
    })
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.18;
  outer.receiveShadow = true;
  ctxGroup.add(outer);

  // Site lawn parcel matching exact siteWidthM × siteDepthM
  const parcel = new THREE.Mesh(
    new THREE.BoxGeometry(widthM, 0.18, depthM),
    new THREE.MeshStandardMaterial({
      map: textures.lawnTex,
      color: options.isNight ? 0x334155 : 0x86c993,
      roughness: 0.9,
      metalness: 0.02,
    })
  );
  parcel.position.y = -0.09;
  parcel.receiveShadow = true;
  ctxGroup.add(parcel);

  // Real-meter boundary outline (cyan/teal)
  const bPts = [
    new THREE.Vector3(-widthM / 2, 0.12, -depthM / 2),
    new THREE.Vector3(widthM / 2, 0.12, -depthM / 2),
    new THREE.Vector3(widthM / 2, 0.12, depthM / 2),
    new THREE.Vector3(-widthM / 2, 0.12, depthM / 2),
    new THREE.Vector3(-widthM / 2, 0.12, -depthM / 2),
  ];
  const bLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(bPts),
    new THREE.LineBasicMaterial({ color: 0x0f766e })
  );
  ctxGroup.add(bLine);

  // Setback dashed outline (amber)
  if (setbackM > 0 && widthM > setbackM * 2 + 4 && depthM > setbackM * 2 + 4) {
    const sw = widthM / 2 - setbackM;
    const sd = depthM / 2 - setbackM;
    const sPts = [
      new THREE.Vector3(-sw, 0.14, -sd),
      new THREE.Vector3(sw, 0.14, -sd),
      new THREE.Vector3(sw, 0.14, sd),
      new THREE.Vector3(-sw, 0.14, sd),
      new THREE.Vector3(-sw, 0.14, -sd),
    ];
    const sLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(sPts),
      new THREE.LineDashedMaterial({ color: 0xd97706, dashSize: 2.5, gapSize: 1.5 })
    );
    sLine.computeLineDistances();
    ctxGroup.add(sLine);
  }

  // Metric ground grid (1 cell = 5m or 10m depending on site size)
  if (options.showGrid) {
    const gridSize = Math.ceil(maxSpan * 1.4 / 10) * 10;
    const gridDiv = Math.max(10, Math.round(gridSize / (maxSpan > 180 ? 10 : 5)));
    const grid = new THREE.GridHelper(gridSize, gridDiv, options.isNight ? 0x334155 : 0x64748b, options.isNight ? 0x1e293b : 0xcbd5e1);
    grid.position.y = 0.02;
    ctxGroup.add(grid);
  }

  // Perimeter city road loop + context trees/lamps/buildings via InstancedMesh!
  if (options.showContext) {
    const roadMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltTex,
      color: options.isNight ? 0x1e293b : 0x475569,
      roughness: 0.92,
    });
    const roadW = 10;
    const rFront = new THREE.Mesh(new THREE.BoxGeometry(widthM + roadW * 2 + 16, 0.12, roadW), roadMat);
    rFront.position.set(0, -0.06, depthM / 2 + roadW / 2 + 1);
    rFront.receiveShadow = true;
    ctxGroup.add(rFront);

    const rSide = new THREE.Mesh(new THREE.BoxGeometry(roadW, 0.12, depthM + roadW * 2 + 16), roadMat);
    rSide.position.set(widthM / 2 + roadW / 2 + 1, -0.06, 0);
    rSide.receiveShadow = true;
    ctxGroup.add(rSide);

    // Instanced perimeter trees (fast GPU batching + ±15% scale & tint variation!)
    const treeCount = 28;
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 6);
    trunkGeo.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
    const crownGeo = new THREE.SphereGeometry(2.6, 7, 6);
    crownGeo.translate(0, 4.6, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
    crowns.castShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < treeCount; i++) {
      const side = i % 4;
      const t = (Math.floor(i / 4) / (treeCount / 4 - 1 || 1)) - 0.5;
      const x = side === 0 ? -widthM / 2 - 4 : side === 1 ? widthM / 2 - 2 : t * (widthM - 6);
      const z = side === 2 ? -depthM / 2 - 3 : side === 3 ? depthM / 2 - 2 : t * (depthM - 6);
      const sc = 0.82 + ((i * 37) % 10) * 0.04;
      dummy.position.set(x, 0, z);
      dummy.scale.set(sc, sc, sc);
      dummy.rotation.y = (i * 1.1) % (Math.PI * 2);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.32 + ((i * 13) % 7) * 0.01, 0.52, options.isNight ? 0.22 : 0.34 + ((i * 19) % 5) * 0.025);
      crowns.setColorAt(i, color);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    ctxGroup.add(trunks, crowns);

    // Subtle faded surrounding urban massing context via InstancedMesh
    const ctxBldCount = 12;
    const bldGeo = new THREE.BoxGeometry(1, 1, 1);
    bldGeo.translate(0, 0.5, 0);
    const bldMat = new THREE.MeshStandardMaterial({
      color: options.isNight ? 0x1f2937 : 0xcbd5e1,
      transparent: true,
      opacity: 0.48,
      roughness: 0.85,
    });
    const city = new THREE.InstancedMesh(bldGeo, bldMat, ctxBldCount);
    for (let i = 0; i < ctxBldCount; i++) {
      const a = (i / ctxBldCount) * Math.PI * 2;
      const dist = maxSpan * 0.92 + (i % 3) * 14;
      const bw = 18 + (i % 4) * 6;
      const bd = 14 + ((i + 1) % 3) * 6;
      const bh = 12 + (i % 5) * 8;
      dummy.position.set(Math.cos(a) * dist, -0.18, Math.sin(a) * dist);
      dummy.rotation.set(0, a * 0.5, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      city.setMatrixAt(i, dummy.matrix);
    }
    city.instanceMatrix.needsUpdate = true;
    ctxGroup.add(city);
  }

  // Render user-placed real-meter ScenePropDef items
  for (const prop of sceneProps) {
    const px = prop.xM ?? prop.x * 4;
    const pz = prop.zM ?? prop.z * 4;
    const pw = Math.max(1, prop.widthM ?? 8 * (prop.scale || 1));
    const pd = Math.max(1, prop.depthM ?? 8 * (prop.scale || 1));
    const ph = Math.max(0.1, prop.heightM ?? 4);
    const pg = new THREE.Group();
    pg.position.set(px, 0, pz);
    pg.rotation.y = ((prop.rotationDeg || 0) * Math.PI) / 180;
    pg.userData.propId = prop.id;

    if (prop.type === 'road') {
      const r = new THREE.Mesh(
        new THREE.BoxGeometry(pw, 0.14, pd),
        new THREE.MeshStandardMaterial({ map: textures.asphaltTex, color: 0x334155, roughness: 0.9 })
      );
      r.position.y = 0.07;
      r.receiveShadow = true;
      pg.add(r);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(pw * 0.92, 0.03, 0.25),
        new THREE.MeshBasicMaterial({ color: 0xfef08a })
      );
      stripe.position.y = 0.15;
      pg.add(stripe);
    } else if (prop.type === 'parking') {
      const lot = new THREE.Mesh(
        new THREE.BoxGeometry(pw, 0.14, pd),
        new THREE.MeshStandardMaterial({ map: textures.asphaltTex, color: 0x475569, roughness: 0.9 })
      );
      lot.position.y = 0.07;
      lot.receiveShadow = true;
      pg.add(lot);
      const slots = Math.max(2, Math.floor(pw / 3));
      const lineGeo = new THREE.BoxGeometry(0.12, 0.03, pd * 0.36);
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
      const lines = new THREE.InstancedMesh(lineGeo, lineMat, slots * 2);
      const dm = new THREE.Object3D();
      let idx = 0;
      for (let i = 0; i < slots; i++) {
        const lx = -pw / 2 + (i + 0.5) * (pw / slots);
        dm.position.set(lx, 0.15, -pd * 0.28); dm.updateMatrix(); lines.setMatrixAt(idx++, dm.matrix);
        dm.position.set(lx, 0.15, pd * 0.28); dm.updateMatrix(); lines.setMatrixAt(idx++, dm.matrix);
      }
      lines.instanceMatrix.needsUpdate = true;
      pg.add(lines);
    } else if (prop.type === 'entrance') {
      const pillarMat = new THREE.MeshStandardMaterial({ color: prop.color || '#0f766e', roughness: 0.45, metalness: 0.3 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(1.8, ph, pd * 0.4), pillarMat);
      pL.position.set(-pw / 2 + 1, ph / 2, 0);
      pL.castShadow = true;
      const pR = pL.clone();
      pR.position.x = pw / 2 - 1;
      const arch = new THREE.Mesh(new THREE.BoxGeometry(pw, 1.4, pd * 0.65), pillarMat);
      arch.position.set(0, ph + 0.4, 0);
      arch.castShadow = true;
      pg.add(pL, pR, arch);
    } else if (prop.type === 'pool') {
      const rim = new THREE.Mesh(new THREE.BoxGeometry(pw + 1.4, 0.22, pd + 1.4), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 }));
      rim.position.y = 0.11;
      const water = new THREE.Mesh(
        new THREE.BoxGeometry(pw, 0.26, pd),
        new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.88 })
      );
      water.position.y = 0.13;
      pg.add(rim, water);
    } else if (prop.type === 'plaza') {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.16, pd), new THREE.MeshStandardMaterial({ map: textures.stoneTex, color: 0xf1f5f9, roughness: 0.72 }));
      deck.position.y = 0.08;
      deck.receiveShadow = true;
      pg.add(deck);
    } else if (prop.type === 'grass') {
      const gPad = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.1, pd), new THREE.MeshStandardMaterial({ map: textures.lawnTex, color: 0x4ade80, roughness: 0.92 }));
      gPad.position.y = 0.05;
      gPad.receiveShadow = true;
      pg.add(gPad);
    } else if (prop.type === 'river') {
      const wPad = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.08, pd), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.82 }));
      wPad.position.y = 0.04;
      pg.add(wPad);
    } else if (prop.type === 'tree') {
      const clusterCount = 5;
      const tGeo = new THREE.CylinderGeometry(0.24, 0.36, 3.0, 6);
      tGeo.translate(0, 1.5, 0);
      const cGeo = new THREE.SphereGeometry(2.2, 8, 6);
      cGeo.translate(0, 4.3, 0);
      const tMesh = new THREE.InstancedMesh(tGeo, new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 }), clusterCount);
      const cMesh = new THREE.InstancedMesh(cGeo, new THREE.MeshStandardMaterial({ color: prop.color || '#15803d', roughness: 0.84 }), clusterCount);
      cMesh.castShadow = true;
      const dm = new THREE.Object3D();
      for (let i = 0; i < clusterCount; i++) {
        const a = (i / clusterCount) * Math.PI * 2;
        dm.position.set(i === 0 ? 0 : Math.cos(a) * pw * 0.28, 0, i === 0 ? 0 : Math.sin(a) * pd * 0.28);
        const sc = i === 0 ? 1.15 : 0.78 + (i % 2) * 0.2;
        dm.scale.setScalar(sc);
        dm.updateMatrix();
        tMesh.setMatrixAt(i, dm.matrix);
        cMesh.setMatrixAt(i, dm.matrix);
      }
      tMesh.instanceMatrix.needsUpdate = true;
      cMesh.instanceMatrix.needsUpdate = true;
      pg.add(tMesh, cMesh);
    } else if (prop.type === 'car') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.75, pd), new THREE.MeshStandardMaterial({ color: prop.color || '#3b82f6', roughness: 0.3, metalness: 0.6 }));
      body.position.y = 0.55;
      body.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(pw * 0.56, 0.62, pd * 0.84), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.7 }));
      cabin.position.set(-pw * 0.05, 1.15, 0);
      pg.add(body, cabin);
    } else if (prop.type === 'streetlamp') {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, ph, 6), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7 }));
      pole.position.y = ph / 2;
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshBasicMaterial({ color: options.isNight ? 0xfef08a : 0xe2e8f0 }));
      bulb.position.y = ph;
      pg.add(pole, bulb);
    } else if (prop.type === 'playground') {
      const base = new THREE.Mesh(new THREE.BoxGeometry(pw, 0.16, pd), new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.9 }));
      base.position.y = 0.08;
      const pav = new THREE.Mesh(new THREE.ConeGeometry(Math.min(pw, pd) * 0.28, ph, 6), new THREE.MeshStandardMaterial({ color: prop.color || '#f59e0b', roughness: 0.5 }));
      pav.position.y = ph / 2 + 0.16;
      pav.castShadow = true;
      pg.add(base, pav);
    } else {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, pd), new THREE.MeshStandardMaterial({ color: prop.color || '#78716c', roughness: 0.85 }));
      bench.position.y = ph / 2;
      pg.add(bench);
    }

    ctxGroup.add(pg);
  }

  return ctxGroup;
}
