import { RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Surface3DData } from '../../types/fs';
import { fmtBillion, fmtPct } from '../../utils/format';

interface Sensitivity3DSceneProps {
  surface: Surface3DData;
  metric: 'npv' | 'irr' | 'roe';
  compact?: boolean;
}

interface HoveredPoint {
  xVal: number;
  zVal: number;
  npv: number;
  irr: number | null;
  roe: number;
}

export function Sensitivity3DScene({ surface, metric, compact = false }: Sensitivity3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<HoveredPoint | null>(null);

  const ctxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    group: THREE.Group;
    pickNodes: THREE.Object3D[];
    requestRender: () => void;
  } | null>(null);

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
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || 720, container.clientHeight || 420);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf8fafc);
    scene.fog = new THREE.Fog(0xf8fafc, 40, 100);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 720) / Math.max(1, container.clientHeight || 420),
      0.1,
      200
    );
    camera.position.set(17, 13, 19);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.target.set(0, 0.5, 0);
    controls.minDistance = 8;
    controls.maxDistance = 55;

    scene.add(new THREE.HemisphereLight(0xe0f2fe, 0xe2e8f0, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 1.8);
    key.position.set(18, 28, 16);
    scene.add(key);

    const group = new THREE.Group();
    scene.add(group);
    const pickNodes: THREE.Object3D[] = [];

    let frameId = 0;
    let disposed = false;
    let busy = false;
    let dirty = false;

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
      if (busy) {
        dirty = true;
        return;
      }
      busy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        dirty = false;
        controls.update();
        renderer.render(scene, camera);
        const done = () => {
          busy = false;
          if (dirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };

    controls.addEventListener('change', requestRender);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let lastMove = 0;
    const onMove = (e: PointerEvent) => {
      const now = Date.now();
      if (now - lastMove < 50) return;
      lastMove = now;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(pickNodes, false);
      if (hits.length > 0 && hits[0].object.userData.pt) {
        setHovered(hits[0].object.userData.pt as HoveredPoint);
      }
    };
    renderer.domElement.addEventListener('pointermove', onMove);

    const ro = new ResizeObserver(() => {
      const w = container.clientWidth || 720;
      const h = container.clientHeight || 420;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    ctxRef.current = { scene, camera, controls, group, pickNodes, requestRender };
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointermove', onMove);
      controls.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
      ctxRef.current = null;
    };
  }, []);

  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const { group, pickNodes, requestRender } = ctx;

    group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as { material?: THREE.Material }).material;
      if (mat) mat.dispose();
    });
    group.clear();
    pickNodes.length = 0;

    const nx = surface.xValues.length;
    const nz = surface.zValues.length;
    if (nx < 2 || nz < 2) return;

    const values: number[][] = [];
    let minV = Infinity;
    let maxV = -Infinity;
    for (let zi = 0; zi < nz; zi++) {
      const row: number[] = [];
      for (let xi = 0; xi < nx; xi++) {
        const val =
          metric === 'npv'
            ? surface.npvGrid[zi][xi]
            : metric === 'irr'
            ? surface.irrGrid[zi][xi] ?? -10
            : surface.roeGrid[zi][xi];
        row.push(val);
        if (val < minV) minV = val;
        if (val > maxV) maxV = val;
      }
      values.push(row);
    }

    const spanV = Math.max(1, maxV - minV);
    const width = 14;
    const depth = 14;
    const toY = (v: number) => {
      const threshold = metric === 'npv' ? 0 : 12;
      return ((v - threshold) / spanV) * 8.5;
    };

    // Build smooth heightfield surface mesh with vertex colors (Emerald > threshold, Crimson < threshold)
    const geo = new THREE.PlaneGeometry(width, depth, nx - 1, nz - 1);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cPos = new THREE.Color(0x059669);
    const cMid = new THREE.Color(0xf59e0b);
    const cNeg = new THREE.Color(0xdc2626);
    const tmp = new THREE.Color();

    for (let zi = 0; zi < nz; zi++) {
      for (let xi = 0; xi < nx; xi++) {
        const vIdx = zi * nx + xi;
        const val = values[zi][xi];
        const y = THREE.MathUtils.clamp(toY(val), -5.5, 6.5);
        pos.setY(vIdx, y);

        const threshold = metric === 'npv' ? 0 : 12;
        if (val >= threshold) {
          const t = THREE.MathUtils.clamp((val - threshold) / Math.max(1, maxV - threshold), 0, 1);
          tmp.copy(cMid).lerp(cPos, Math.sqrt(t));
        } else {
          const t = THREE.MathUtils.clamp((threshold - val) / Math.max(1, threshold - minV), 0, 1);
          tmp.copy(cMid).lerp(cNeg, Math.sqrt(t));
        }
        colors[vIdx * 3] = tmp.r;
        colors[vIdx * 3 + 1] = tmp.g;
        colors[vIdx * 3 + 2] = tmp.b;

        // Invisible clickable/hoverable vertex marker
        const node = new THREE.Mesh(
          new THREE.SphereGeometry(0.26, 8, 8),
          new THREE.MeshBasicMaterial({ color: tmp.getHex() })
        );
        node.position.set(pos.getX(vIdx), y, pos.getZ(vIdx));
        node.userData.pt = {
          xVal: surface.xValues[xi],
          zVal: surface.zValues[zi],
          npv: surface.npvGrid[zi][xi],
          irr: surface.irrGrid[zi][xi],
          roe: surface.roeGrid[zi][xi],
        } as HoveredPoint;
        group.add(node);
        pickNodes.push(node);
      }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const surfMesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        roughness: 0.48,
        metalness: 0.12,
        transparent: true,
        opacity: 0.9,
      })
    );
    group.add(surfMesh);

    // Wireframe contour overlay
    const wire = new THREE.Mesh(
      geo.clone(),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, wireframe: true, transparent: true, opacity: 0.14 })
    );
    wire.position.y = 0.02;
    group.add(wire);

    // Break-even zero datum plane (NPV = 0 or IRR/ROE = 12%)
    const zeroPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(width + 2, depth + 2),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.08, side: THREE.DoubleSide })
    );
    zeroPlane.rotation.x = -Math.PI / 2;
    group.add(zeroPlane);

    const gridHelper = new THREE.GridHelper(width + 2, 8, 0x64748b, 0xcbd5e1);
    gridHelper.position.y = 0.01;
    group.add(gridHelper);

    requestRender();
  }, [surface, metric]);

  return (
    <div
      className={`relative w-full ${
        compact ? 'h-[300px]' : 'h-[420px]'
      } rounded-xl overflow-hidden border border-slate-200 bg-slate-50 select-none`}
    >
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      <div className="absolute top-2.5 left-2.5 bg-white/95 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] shadow-sm pointer-events-none max-w-[calc(100%-20px)]">
        <div className="font-semibold text-slate-900">
          {metric === 'npv'
            ? 'NPV Dự án (tỷ đồng)'
            : metric === 'irr'
            ? 'IRR Dự án (%)'
            : 'ROE Chủ sở hữu (%)'}
        </div>
        {!compact && (
          <div className="text-[11px] text-slate-500 mt-0.5">
            Trục X: {surface.xLabel} · Trục Z: {surface.zLabel} · Mặt phẳng xám = Ngưỡng hòa vốn
          </div>
        )}
      </div>

      {hovered && (
        <div
          className={`absolute ${
            compact ? 'bottom-11 left-2.5 w-52' : 'top-3 right-3 w-60'
          } bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-[11px] shadow-sm`}
        >
          <div className="font-semibold text-slate-900 mb-0.5">Điểm đang trỏ</div>
          <div className="flex justify-between">
            <span className="text-slate-500 truncate pr-2">{surface.xLabel}</span>
            <span className="font-mono font-medium">{hovered.xVal > 0 ? `+${hovered.xVal}` : hovered.xVal}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 truncate pr-2">{surface.zLabel}</span>
            <span className="font-mono font-medium">{hovered.zVal > 0 ? `+${hovered.zVal}` : hovered.zVal}</span>
          </div>
          <div className="mt-1 pt-1 border-t border-slate-100 space-y-0.5">
            <div className="flex justify-between">
              <span className="text-slate-600">NPV</span>
              <span className={`font-mono font-semibold ${hovered.npv >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                {fmtBillion(hovered.npv, 1)} tỷ
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">IRR / ROE</span>
              <span className="font-mono font-semibold text-slate-900">
                {fmtPct(hovered.irr, 1)} / {fmtPct(hovered.roe, 1)}
              </span>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          const ctx = ctxRef.current;
          if (!ctx) return;
          ctx.camera.position.set(17, 13, 19);
          ctx.controls.target.set(0, 0.5, 0);
          ctx.controls.update();
          ctx.requestRender();
        }}
        className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 shadow-sm"
      >
        <RotateCcw className="w-3 h-3" /> {compact ? 'Góc nhìn' : 'Đặt lại góc nhìn'}
      </button>
    </div>
  );
}
