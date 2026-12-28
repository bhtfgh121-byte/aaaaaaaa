import * as THREE from 'three';
import type { BuildingShapeType, PolyPoint2D, ScenePropDef, ScenePropType } from '../../types/fs';

export const SHAPE_OPTIONS: Array<{ id: BuildingShapeType; label: string }> = [
  { id: 'twin_tower', label: 'Tháp đôi' },
  { id: 'podium_tower', label: 'Đế + Tháp' },
  { id: 'rect', label: 'Khối hộp' },
  { id: 'l_shape', label: 'Chữ L' },
  { id: 'u_shape', label: 'Chữ U' },
  { id: 'h_shape', label: 'Chữ H' },
  { id: 'o_courtyard', label: 'Khối O / Sân trong' },
  { id: 't_shape', label: 'Chữ T' },
  { id: 'setback', label: 'Giật cấp' },
  { id: 'cylinder', label: 'Hình trụ' },
  { id: 'hex_tower', label: 'Lục giác' },
  { id: 'villa_cluster', label: 'Cụm biệt thự' },
  { id: 'industrial_hall', label: 'Nhà xưởng' },
  { id: 'custom_poly', label: 'Đa giác tự vẽ' },
];

export const ARCHITECTURAL_SWATCHES = [
  '#0f766e', // Teal kính xanh
  '#0e7490', // Xanh biển kiến trúc
  '#0284c7', // Xanh dương hiện đại
  '#1e3a5f', // Xanh hải quân
  '#334155', // Xám đá phiến
  '#64748b', // Bạc nhôm kính
  '#e2e8f0', // Trắng sứ
  '#cbd5e1', // Xám bê tông sáng
  '#b45309', // Đồng ấm
  '#d97706', // Vàng hổ phách
  '#9a3412', // Gạch terracotta
  '#15803d', // Xanh ngọc sinh thái
  '#7c3aed', // Tím điểm nhấn
  '#be123c', // Đỏ đô kiến trúc
];

export interface PropMeta {
  type: ScenePropType;
  label: string;
  defaultScale: number;
  defaultColor?: string;
}

export const PROP_LIBRARY_META: PropMeta[] = [
  { type: 'car', label: 'Ô tô', defaultScale: 1.0, defaultColor: '#0284c7' },
  { type: 'tree', label: 'Cây xanh', defaultScale: 1.1, defaultColor: '#15803d' },
  { type: 'house', label: 'Nhà phố / BT', defaultScale: 1.0, defaultColor: '#e2e8f0' },
  { type: 'highrise', label: 'Cao ốc lân cận', defaultScale: 1.0, defaultColor: '#64748b' },
  { type: 'river', label: 'Sông / Kênh', defaultScale: 1.4, defaultColor: '#0ea5e9' },
  { type: 'grass', label: 'Thảm cỏ / CV', defaultScale: 1.2, defaultColor: '#4ade80' },
  { type: 'playground', label: 'Khu vui chơi / Hồ bơi', defaultScale: 1.1, defaultColor: '#38bdf8' },
  { type: 'road', label: 'Đường giao thông', defaultScale: 1.3, defaultColor: '#334155' },
  { type: 'streetlamp', label: 'Đèn đường', defaultScale: 1.0, defaultColor: '#fef08a' },
];

/** Tạo texture mặt dựng kính + dải spandrel bê tông 512×512 sắc nét, hỗ trợ hiệu ứng đèn cửa sổ buổi tối */
export function createFacadeWindowTexture(
  maxAnisotropy: number,
  nightGlow = false
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Khung nhôm / bê tông kiến trúc trung tính để nhân màu mượt với material.color
  ctx.fillStyle = nightGlow ? '#94a3b8' : '#e2e8f0';
  ctx.fillRect(0, 0, w, h);

  const cols = 10;
  const rows = 10;
  const cellW = w / cols;
  const cellH = h / rows;

  for (let r = 0; r < rows; r++) {
    // Dải sàn spandrel tạo chiều sâu khối từng tầng
    ctx.fillStyle = nightGlow ? '#475569' : '#cbd5e1';
    ctx.fillRect(0, r * cellH, w, cellH * 0.22);
    // Viền bóng đổ mỏng dưới gờ sàn
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(0, r * cellH + cellH * 0.22, w, 2.5);

    for (let c = 0; c < cols; c++) {
      const gx = c * cellW + 4;
      const gy = r * cellH + cellH * 0.27;
      const gw = cellW - 8;
      const gh = cellH * 0.65;

      const hash = ((r * 73 + c * 41 + r * c * 13) % 100) / 100;
      const grad = ctx.createLinearGradient(gx, gy, gx, gy + gh);
      if (nightGlow && hash > 0.56) {
        grad.addColorStop(0, '#fef08a');
        grad.addColorStop(0.55, '#fbbf24');
        grad.addColorStop(1, '#d97706');
      } else if (nightGlow && hash > 0.35) {
        grad.addColorStop(0, '#bae6fd');
        grad.addColorStop(1, '#334155');
      } else if (hash > 0.72) {
        grad.addColorStop(0, '#cbd5e1');
        grad.addColorStop(0.42, '#f8fafc');
        grad.addColorStop(1, '#475569');
      } else if (hash > 0.32) {
        grad.addColorStop(0, '#64748b');
        grad.addColorStop(0.5, '#94a3b8');
        grad.addColorStop(1, '#1e293b');
      } else {
        grad.addColorStop(0, '#475569');
        grad.addColorStop(1, '#0f172a');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(gx, gy, gw, gh);

      // Rèm hoặc bóng phản chiếu chéo
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + gw * 0.55, gy);
      ctx.lineTo(gx + gw * 0.15, gy + gh);
      ctx.lineTo(gx, gy + gh);
      ctx.closePath();
      ctx.fill();

      // Mullion nhôm dọc & ngang
      ctx.fillStyle = 'rgba(15,23,42,0.35)';
      ctx.fillRect(gx + gw * 0.49, gy, 2, gh);
      ctx.fillRect(gx, gy + gh * 0.56, gw, 1.5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/** Texture đá/bê tông kiến trúc cho khối đế và quảng trường */
export function createConcretePodiumTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#d6dce3';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 640; i++) {
    const x = (i * 53) % s;
    const y = (i * 97) % s;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(15,23,42,0.03)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(x, y, 4, 4);
  }
  ctx.strokeStyle = 'rgba(100,116,139,0.28)';
  ctx.lineWidth = 1.5;
  for (let p = 0; p <= s; p += 64) {
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, s);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(s, p);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/** Texture thảm cỏ cảnh quan tự nhiên có vân hạt tránh cảm giác nhựa phẳng */
export function createNaturalLawnTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5da469';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 67 + (i % 7) * 19) % s;
    const y = (i * 113 + (i % 5) * 23) % s;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(134,239,172,0.18)' : i % 3 === 1 ? 'rgba(21,128,61,0.16)' : 'rgba(250,204,21,0.06)';
    ctx.fillRect(x, y, 3, 3);
  }
  // Lưới lối đi nội khu mờ tinh tế
  ctx.strokeStyle = 'rgba(226,232,240,0.2)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, s - 8, s - 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

/** Chi tiết mái kiến trúc: tường chắn mái (parapet), tum kỹ thuật, cây xanh sân thượng & sân đáp trực thăng (nhà >= 20 tầng) */
export function addArchitecturalRooftop(
  grp: THREE.Group,
  w: number,
  d: number,
  topY: number,
  floors: number,
  accentHex: number
): void {
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.12 });
  const mechMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.45 });
  const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.92, metalness: 0 });

  // Parapet lip around roof
  const lipH = 0.22;
  const lipT = 0.14;
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(w, lipH, lipT), parapetMat);
  frontLip.position.set(0, topY + lipH / 2, d / 2 - lipT / 2);
  grp.add(frontLip);
  const backLip = frontLip.clone();
  backLip.position.z = -d / 2 + lipT / 2;
  grp.add(backLip);
  const leftLip = new THREE.Mesh(new THREE.BoxGeometry(lipT, lipH, d), parapetMat);
  leftLip.position.set(-w / 2 + lipT / 2, topY + lipH / 2, 0);
  grp.add(leftLip);
  const rightLip = leftLip.clone();
  rightLip.position.x = w / 2 - lipT / 2;
  grp.add(rightLip);

  // Subtle architectural accent crown strip
  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.08, 0.09, d + 0.08),
    new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.35, metalness: 0.55 })
  );
  crown.position.y = topY + 0.03;
  grp.add(crown);

  // Mechanical penthouse + chiller box
  const pW = Math.max(0.5, w * 0.38);
  const pD = Math.max(0.5, d * 0.34);
  const pH = Math.min(0.85, Math.max(0.4, floors * 0.028));
  const penthouse = new THREE.Mesh(new THREE.BoxGeometry(pW, pH, pD), mechMat);
  penthouse.position.set(-w * 0.14, topY + pH / 2, -d * 0.14);
  penthouse.castShadow = true;
  grp.add(penthouse);

  // Rooftop sky-garden planter
  const garden = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.35, w * 0.32), 0.12, Math.max(0.35, d * 0.28)),
    greenMat
  );
  garden.position.set(w * 0.22, topY + 0.06, d * 0.2);
  grp.add(garden);

  // Helipad ring for high-rise >= 20 floors
  if (floors >= 20 && Math.min(w, d) >= 1.6) {
    const rad = Math.min(w, d) * 0.22;
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(rad * 0.72, rad, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(w * 0.16, topY + 0.09, -d * 0.16);
    grp.add(padRing);
  }
}

/** Đùn khối 3D từ đa giác 2D mặt bằng XZ, đáy phẳng tại y = 0 */
export function buildExtrudedPolyBlock(
  points: PolyPoint2D[],
  height: number,
  mat: THREE.Material,
  bevel = true
): THREE.Mesh {
  const safePts =
    points.length >= 3
      ? points
      : [
          { x: -1.8, z: -1.2 },
          { x: 1.8, z: -1.2 },
          { x: 1.8, z: 1.2 },
          { x: -1.8, z: 1.2 },
        ];

  const shape = new THREE.Shape();
  // Dùng (p.x, -p.z) để khi rotateX(-Math.PI/2) tọa độ nằm đúng trên (p.x, y, p.z)
  shape.moveTo(safePts[0].x, -safePts[0].z);
  for (let i = 1; i < safePts.length; i++) {
    shape.lineTo(safePts[i].x, -safePts[i].z);
  }
  shape.closePath();

  const extrudeHeight = Math.max(0.18, height);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeHeight,
    bevelEnabled: bevel,
    bevelThickness: bevel ? 0.04 : 0,
    bevelSize: bevel ? 0.04 : 0,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  // Chuẩn hóa đáy về y = 0 sau khi thêm bevel
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    geo.translate(0, -geo.boundingBox.min.y, 0);
  }

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Tạo vật thể phối cảnh đô thị đa bộ phận (3–10 parts), đặt đáy tiếp đất tại y = 0 */
export function buildSceneProp(prop: ScenePropDef, maxAnisotropy: number): THREE.Group {
  const g = new THREE.Group();
  const s = Math.max(0.25, Math.min(4.0, prop.scale || 1));

  if (prop.type === 'car') {
    const bodyColor = new THREE.Color(prop.color || '#0284c7').getHex();
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: bodyColor,
      roughness: 0.25,
      metalness: 0.55,
      clearcoat: 0.8,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.12,
      metalness: 0.78,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88, metalness: 0.05 });
    const lightMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfef08a, emissiveIntensity: 0.4, roughness: 0.3 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.44, 1.0), bodyMat);
    chassis.position.y = 0.42;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    g.add(chassis);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.36, 0.86), bodyMat);
    cabin.position.set(-0.08, 0.82, 0);
    cabin.castShadow = true;
    g.add(cabin);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.22, 0.88), glassMat);
    windshield.position.set(-0.08, 0.79, 0);
    g.add(windshield);

    const wheelGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.16, 12);
    wheelGeo.rotateX(Math.PI / 2);
    [
      [-0.64, 0.21, 0.49],
      [0.64, 0.21, 0.49],
      [-0.64, 0.21, -0.49],
      [0.64, 0.21, -0.49],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, wy, wz);
      w.castShadow = true;
      g.add(w);
    });

    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.22), lightMat);
    headL.position.set(1.04, 0.44, 0.3);
    const headR = headL.clone();
    headR.position.z = -0.3;
    g.add(headL, headR);
  } else if (prop.type === 'tree') {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.92, metalness: 0.0 });
    const leafHex = new THREE.Color(prop.color || '#15803d').getHex();
    const leafMat1 = new THREE.MeshStandardMaterial({ color: leafHex, roughness: 0.86, metalness: 0.0 });
    const leafMat2 = new THREE.MeshStandardMaterial({
      color: new THREE.Color(leafHex).offsetHSL(0.02, 0, 0.09),
      roughness: 0.88,
      metalness: 0.0,
    });

    const planter = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.48, 0.16, 8),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.9 })
    );
    planter.position.y = 0.08;
    planter.receiveShadow = true;
    g.add(planter);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 1.3, 8), trunkMat);
    trunk.position.y = 0.72;
    trunk.castShadow = true;
    g.add(trunk);

    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.86, 0), leafMat1);
    crown1.position.set(0, 1.85, 0);
    crown1.scale.set(1.05, 0.9, 1.05);
    crown1.castShadow = true;
    g.add(crown1);

    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.62, 0), leafMat2);
    crown2.position.set(0.38, 2.25, 0.25);
    crown2.castShadow = true;
    g.add(crown2);

    const crown3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.54, 0), leafMat2);
    crown3.position.set(-0.36, 2.15, -0.2);
    crown3.castShadow = true;
    g.add(crown3);
  } else if (prop.type === 'house') {
    const wallColor = new THREE.Color(prop.color || '#f1f5f9').getHex();
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.8, metalness: 0.04 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72, metalness: 0.08 });
    const winMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.25, metalness: 0.65 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(3.2, 2.2, 2.4), wallMat);
    base.position.y = 1.1;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.8, 2.2), wallMat);
    floor2.position.y = 3.1;
    floor2.castShadow = true;
    g.add(floor2);

    // Mái dốc 2 mái
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.45, 1.15, 4), roofMat);
    roof.position.y = 4.55;
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.18, 1, 0.96);
    roof.castShadow = true;
    g.add(roof);

    const door = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.1, 0.08), new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 }));
    door.position.set(0, 0.55, 1.22);
    g.add(door);

    [-0.75, 0.75].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.08), winMat);
      win.position.set(wx, 3.1, 1.12);
      g.add(win);
    });
  } else if (prop.type === 'highrise') {
    const winTex = createFacadeWindowTexture(maxAnisotropy);
    winTex.repeat.set(2, 4);
    const towerColor = new THREE.Color(prop.color || '#64748b').getHex();
    const towerMat = new THREE.MeshStandardMaterial({
      color: towerColor,
      map: winTex,
      roughness: 0.42,
      metalness: 0.35,
    });
    const podMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.68, metalness: 0.15 });

    const pod = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.6, 4.0), podMat);
    pod.position.y = 0.8;
    pod.castShadow = true;
    pod.receiveShadow = true;
    g.add(pod);

    const mainTower = new THREE.Mesh(new THREE.BoxGeometry(3.4, 10.2, 2.8), towerMat);
    mainTower.position.y = 1.6 + 5.1;
    mainTower.castShadow = true;
    mainTower.receiveShadow = true;
    g.add(mainTower);

    const crown = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.35, 3.0), podMat);
    crown.position.y = 11.95;
    crown.castShadow = true;
    g.add(crown);

    const mech = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 1.2), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }));
    mech.position.y = 12.55;
    g.add(mech);
  } else if (prop.type === 'river') {
    const bankMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.9 });
    const waterColor = new THREE.Color(prop.color || '#0ea5e9').getHex();
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: waterColor,
      roughness: 0.1,
      metalness: 0.28,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.88,
    });
    const grassBankMat = new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.92 });

    const bed = new THREE.Mesh(new THREE.BoxGeometry(26, 0.1, 4.8), new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.9 }));
    bed.position.y = 0.03;
    g.add(bed);

    const water = new THREE.Mesh(new THREE.BoxGeometry(26, 0.14, 4.2), waterMat);
    water.position.y = 0.1;
    water.receiveShadow = true;
    g.add(water);

    [-2.4, 2.4].forEach((bz) => {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(26, 0.24, 0.6), bankMat);
      curb.position.set(0, 0.12, bz);
      curb.receiveShadow = true;
      g.add(curb);
      const verge = new THREE.Mesh(new THREE.BoxGeometry(26, 0.18, 0.9), grassBankMat);
      verge.position.set(0, 0.09, bz + (bz > 0 ? 0.72 : -0.72));
      verge.receiveShadow = true;
      g.add(verge);
    });
  } else if (prop.type === 'grass') {
    const grassColor = new THREE.Color(prop.color || '#4ade80').getHex();
    const lawnMat = new THREE.MeshStandardMaterial({ color: grassColor, roughness: 0.94, metalness: 0.0 });
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.86 });

    const lawn = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.12, 4.8), lawnMat);
    lawn.position.y = 0.06;
    lawn.receiveShadow = true;
    g.add(lawn);

    const path = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.15, 0.65), pathMat);
    path.position.y = 0.075;
    path.receiveShadow = true;
    g.add(path);

    const bushMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.88 });
    [
      [-2.6, 0.35, -1.5],
      [2.4, 0.35, 1.4],
      [-0.8, 0.35, 1.5],
    ].forEach(([bx, by, bz]) => {
      const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), bushMat);
      bush.position.set(bx, by, bz);
      bush.castShadow = true;
      g.add(bush);
    });
  } else if (prop.type === 'playground') {
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.14, 4.6),
      new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.82 })
    );
    deck.position.y = 0.07;
    deck.receiveShadow = true;
    g.add(deck);

    // Hồ bơi cảnh quan
    const poolFrame = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 0.2, 2.5),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
    );
    poolFrame.position.set(-1.3, 0.1, 0);
    poolFrame.receiveShadow = true;
    g.add(poolFrame);

    const poolWater = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.22, 2.1),
      new THREE.MeshPhysicalMaterial({ color: prop.color || '#38bdf8', roughness: 0.08, metalness: 0.15, clearcoat: 1 })
    );
    poolWater.position.set(-1.3, 0.11, 0);
    g.add(poolWater);

    // Nhà chòi giải trí & cầu trượt nhỏ
    const gazeboPostMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    const gazebo = new THREE.Mesh(
      new THREE.ConeGeometry(1.15, 0.65, 4),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.72 })
    );
    gazebo.position.set(1.75, 1.45, -0.5);
    gazebo.rotation.y = Math.PI / 4;
    gazebo.castShadow = true;
    g.add(gazebo);

    [
      [1.2, 0.6, -1.05],
      [2.3, 0.6, -1.05],
      [1.2, 0.6, 0.05],
      [2.3, 0.6, 0.05],
    ].forEach(([px, py, pz]) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), gazeboPostMat);
      post.position.set(px, py, pz);
      post.castShadow = true;
      g.add(post);
    });

    const court = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.17, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.8 })
    );
    court.position.set(1.75, 0.085, 1.35);
    g.add(court);
  } else if (prop.type === 'road') {
    const asphalt = new THREE.Mesh(
      new THREE.BoxGeometry(20, 0.1, 3.6),
      new THREE.MeshStandardMaterial({ color: prop.color || '#334155', roughness: 0.9, metalness: 0.02 })
    );
    asphalt.position.y = 0.05;
    asphalt.receiveShadow = true;
    g.add(asphalt);

    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.88 });
    [-2.15, 2.15].forEach((sz) => {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(20, 0.18, 0.7), sidewalkMat);
      sw.position.set(0, 0.09, sz);
      sw.receiveShadow = true;
      g.add(sw);
    });

    const dashMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 });
    for (let x = -8.5; x <= 8.5; x += 2.8) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.115, 0.14), dashMat);
      dash.position.set(x, 0.058, 0);
      g.add(dash);
    }
  } else if (prop.type === 'streetlamp') {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: prop.color || '#fef08a',
      emissive: prop.color || '#fef08a',
      emissiveIntensity: 0.75,
      roughness: 0.2,
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.2, 8), poleMat);
    base.position.y = 0.1;
    g.add(base);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 3.0, 8), poleMat);
    pole.position.y = 1.65;
    pole.castShadow = true;
    g.add(pole);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.07, 0.07), poleMat);
    arm.position.set(0.32, 3.12, 0);
    g.add(arm);

    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.16), bulbMat);
    lamp.position.set(0.62, 3.06, 0);
    g.add(lamp);
  }

  g.scale.set(s, s, s);
  g.position.set(prop.x, 0, prop.z);
  g.rotation.y = THREE.MathUtils.degToRad(prop.rotationDeg || 0);
  return g;
}
