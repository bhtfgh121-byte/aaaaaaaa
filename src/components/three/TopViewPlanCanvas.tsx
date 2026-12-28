import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CornerDownLeft, RotateCcw, Trash2, X } from 'lucide-react';
import type { BuildingBlockDef, LandAssumptions, PolyPoint2D, ScenePropDef } from '../../types/fs';
import {
  type BlockComputedMetrics,
  type SiteDimensionsM,
  resolveBlockFootprintPolys,
} from '../../utils/planningSync';
import {
  deleteVertexAt,
  edgeLengthM,
  hasSelfIntersection,
  insertVertexOnEdge,
  localToWorldPoint,
  offsetEdgeNormal,
  polygonAreaM2,
  polygonCentroid,
  polygonToWorld,
  recenterPolygon,
  snapValue,
  worldToLocalPoint,
} from '../../utils/polygonGeometry';
import type { SpatialValidationReport } from '../../utils/spatialValidation';

export type MassingToolMode =
  | 'select'
  | 'rotate'
  | 'edit_vertex'
  | 'edit_edge'
  | 'draw_podium'
  | 'draw_tower';

export type ActivePolygonLayer = 'podium' | 'tower';

interface TopViewPlanCanvasProps {
  site: SiteDimensionsM;
  blocks: BuildingBlockDef[];
  metricsByBlock: Map<string, BlockComputedMetrics>;
  land: LandAssumptions;
  validation: SpatialValidationReport;
  sceneProps?: ScenePropDef[];
  showContext: boolean;
  selectedBlockId: string | null;
  activeLayer: ActivePolygonLayer;
  toolMode: MassingToolMode;
  snapM: number;
  onSelectBlock: (blockId: string | null) => void;
  /** Called continuously during drag for instant 2D+3D local draft preview (NO App.tsx commit!) */
  onDraftBlockPatch: (blockId: string, patch: Partial<BuildingBlockDef>) => void;
  /** Called ONCE on pointerUp / finish to push snapshot to undo stack & commit to App.tsx */
  onCommitDraft: (label: string) => void;
  /** Called when freeform drawing closes a new polygon block */
  onCreateBlockFromPoly: (worldPoly: PolyPoint2D[]) => void;
  /** Called when freeform drawing replaces selected block's towerPoly */
  onApplyTowerPolyFromWorld: (blockId: string, worldPoly: PolyPoint2D[]) => void;
  onCancelDraw: () => void;
}

type DragState =
  | {
      kind: 'pan';
      startScreenX: number;
      startScreenY: number;
      origPanX: number;
      origPanZ: number;
    }
  | {
      kind: 'move_block';
      blockId: string;
      startWorld: PolyPoint2D;
      origPosX: number;
      origPosZ: number;
    }
  | {
      kind: 'rotate_block';
      blockId: string;
      centerX: number;
      centerZ: number;
      startAngleRad: number;
      origRotDeg: number;
    }
  | {
      kind: 'vertex';
      blockId: string;
      layer: ActivePolygonLayer;
      vertexIdx: number;
      origPoly: PolyPoint2D[];
      posXM: number;
      posZM: number;
      rotDeg: number;
    }
  | {
      kind: 'edge';
      blockId: string;
      layer: ActivePolygonLayer;
      edgeIdx: number;
      origPoly: PolyPoint2D[];
      startLocal: PolyPoint2D;
      posXM: number;
      posZM: number;
      rotDeg: number;
    };

function ptsAttr(pts: PolyPoint2D[]): string {
  return pts.map((p) => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(' ');
}

export function TopViewPlanCanvas({
  site,
  blocks,
  metricsByBlock,
  validation,
  sceneProps,
  showContext,
  selectedBlockId,
  activeLayer,
  toolMode,
  snapM,
  onSelectBlock,
  onDraftBlockPatch,
  onCommitDraft,
  onCreateBlockFromPoly,
  onApplyTowerPolyFromWorld,
  onCancelDraw,
}: TopViewPlanCanvasProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const didMutateRef = useRef(false);

  // Camera pan/zoom in meters
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; z: number }>({ x: 0, z: 0 });
  const [drawPts, setDrawPts] = useState<PolyPoint2D[]>([]);
  const [cursorWorld, setCursorWorld] = useState<PolyPoint2D | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);

  const isDrawing = toolMode === 'draw_podium' || toolMode === 'draw_tower';

  useEffect(() => {
    if (!isDrawing) setDrawPts([]);
  }, [isDrawing]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
        setSpacePressed(true);
      }
      if (isDrawing && e.key === 'Enter' && drawPts.length >= 3) {
        e.preventDefault();
        finishDrawing();
      } else if (isDrawing && e.key === 'Escape') {
        setDrawPts([]);
        onCancelDraw();
      } else if (isDrawing && (e.key === 'Backspace' || e.key === 'z' && (e.ctrlKey || e.metaKey))) {
        if (drawPts.length > 0) {
          e.preventDefault();
          setDrawPts((prev) => prev.slice(0, -1));
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  });

  // ViewBox calculation in real meters
  const baseSpanW = Math.max(site.widthM, site.depthM) * 1.45;
  const viewW = baseSpanW / zoom;
  const viewH = viewW * 0.72;
  const viewBox = `${(pan.x - viewW / 2).toFixed(2)} ${(pan.z - viewH / 2).toFixed(2)} ${viewW.toFixed(2)} ${viewH.toFixed(2)}`;
  const unitPx = viewW / 900; // Approximate meter size of 1 screen px

  const clientToWorld = (clientX: number, clientY: number): PolyPoint2D => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const rx = (clientX - rect.left) / Math.max(1, rect.width);
    const ry = (clientY - rect.top) / Math.max(1, rect.height);
    // preserveAspectRatio="xMidYMid meet"
    const svgAspect = rect.width / Math.max(1, rect.height);
    const vbAspect = viewW / Math.max(0.01, viewH);
    let drawW = viewW;
    let drawH = viewH;
    let offX = pan.x - viewW / 2;
    let offZ = pan.z - viewH / 2;
    if (svgAspect > vbAspect) {
      drawW = viewH * svgAspect;
      offX = pan.x - drawW / 2;
    } else {
      drawH = viewW / svgAspect;
      offZ = pan.z - drawH / 2;
    }
    return { x: offX + rx * drawW, z: offZ + ry * drawH };
  };

  const updateHudText = (text: string) => {
    if (hudRef.current) hudRef.current.textContent = text;
  };

  const finishDrawing = () => {
    if (drawPts.length < 3) return;
    if (hasSelfIntersection(drawPts)) {
      updateHudText('⚠ Đa giác tự cắt nhau — vui lòng sửa lại đỉnh trước khi đóng hình.');
      return;
    }
    const area = Math.round(polygonAreaM2(drawPts));
    if (area < 9) {
      updateHudText('⚠ Diện tích quá nhỏ (< 9 m²).');
      return;
    }
    if (toolMode === 'draw_tower' && selectedBlockId) {
      onApplyTowerPolyFromWorld(selectedBlockId, drawPts);
    } else {
      onCreateBlockFromPoly(drawPts);
    }
    setDrawPts([]);
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    // Middle/right button or Space+drag pans viewport
    if (e.button === 1 || e.button === 2 || spacePressed) {
      e.preventDefault();
      dragRef.current = {
        kind: 'pan',
        startScreenX: e.clientX,
        startScreenY: e.clientY,
        origPanX: pan.x,
        origPanZ: pan.z,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    const raw = clientToWorld(e.clientX, e.clientY);
    const snapped = { x: snapValue(raw.x, snapM), z: snapValue(raw.z, snapM) };

    if (isDrawing) {
      if (drawPts.length >= 3) {
        const first = drawPts[0];
        const dist = Math.hypot(raw.x - first.x, raw.z - first.z);
        if (dist <= Math.max(2.2, unitPx * 14)) {
          finishDrawing();
          return;
        }
      }
      setDrawPts((prev) => [...prev, snapped]);
      updateHudText(`Đỉnh #${drawPts.length + 1}: (${snapped.x}m, ${snapped.z}m)`);
      return;
    }

    // Clicked empty background -> deselect
    if ((e.target as Element).getAttribute('data-bg') === 'true') {
      onSelectBlock(null);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const raw = clientToWorld(e.clientX, e.clientY);
    const snapped = { x: snapValue(raw.x, snapM), z: snapValue(raw.z, snapM) };
    setCursorWorld(snapped);

    const drag = dragRef.current;
    if (!drag) {
      updateHudText(`X: ${snapped.x.toFixed(1)}m · Z: ${snapped.z.toFixed(1)}m`);
      return;
    }

    if (drag.kind === 'pan') {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dxPx = e.clientX - drag.startScreenX;
      const dyPx = e.clientY - drag.startScreenY;
      const mPerPx = viewH / Math.max(1, rect.height);
      setPan({ x: drag.origPanX - dxPx * mPerPx, z: drag.origPanZ - dyPx * mPerPx });
      return;
    }

    if (drag.kind === 'move_block') {
      const dx = raw.x - drag.startWorld.x;
      const dz = raw.z - drag.startWorld.z;
      const nx = snapValue(drag.origPosX + dx, snapM);
      const nz = snapValue(drag.origPosZ + dz, snapM);
      didMutateRef.current = true;
      onDraftBlockPatch(drag.blockId, { posXM: nx, posZM: nz });
      updateHudText(`Di chuyển → X: ${nx}m · Z: ${nz}m`);
      return;
    }

    if (drag.kind === 'rotate_block') {
      const curAngle = Math.atan2(-(raw.z - drag.centerZ), raw.x - drag.centerX);
      const deltaDeg = ((curAngle - drag.startAngleRad) * 180) / Math.PI;
      const rawDeg = drag.origRotDeg + deltaDeg;
      const nextDeg = snapM >= 1 ? Math.round(rawDeg / 5) * 5 : Math.round(rawDeg);
      const norm = ((nextDeg + 180) % 360 + 360) % 360 - 180;
      didMutateRef.current = true;
      onDraftBlockPatch(drag.blockId, { rotationDeg: norm });
      updateHudText(`Xoay góc: ${norm}°`);
      return;
    }

    if (drag.kind === 'vertex') {
      const localRaw = worldToLocalPoint(raw, drag.posXM, drag.posZM, drag.rotDeg);
      const localPt = { x: snapValue(localRaw.x, snapM), z: snapValue(localRaw.z, snapM) };
      const nextPoly = drag.origPoly.map((p, i) => (i === drag.vertexIdx ? localPt : p));
      const area = Math.round(polygonAreaM2(nextPoly));
      didMutateRef.current = true;
      if (drag.layer === 'tower') {
        onDraftBlockPatch(drag.blockId, { towerPoly: nextPoly });
      } else {
        onDraftBlockPatch(drag.blockId, { footprintPoly: nextPoly, shapeType: 'custom_poly' });
      }
      updateHudText(`Kéo đỉnh #${drag.vertexIdx + 1} → (${localPt.x}m, ${localPt.z}m) · DT ≈ ${area.toLocaleString('vi-VN')} m²`);
      return;
    }

    if (drag.kind === 'edge') {
      const curLocal = worldToLocalPoint(raw, drag.posXM, drag.posZM, drag.rotDeg);
      const dx = snapValue(curLocal.x - drag.startLocal.x, snapM);
      const dz = snapValue(curLocal.z - drag.startLocal.z, snapM);
      const nextPoly = offsetEdgeNormal(drag.origPoly, drag.edgeIdx, dx, dz);
      const area = Math.round(polygonAreaM2(nextPoly));
      const len = edgeLengthM(nextPoly, drag.edgeIdx);
      didMutateRef.current = true;
      if (drag.layer === 'tower') {
        onDraftBlockPatch(drag.blockId, { towerPoly: nextPoly });
      } else {
        onDraftBlockPatch(drag.blockId, { footprintPoly: nextPoly, shapeType: 'custom_poly' });
      }
      updateHudText(`Kéo cạnh #${drag.edgeIdx + 1} (dài ${len}m) · DT ≈ ${area.toLocaleString('vi-VN')} m²`);
    }
  };

  const handleSvgPointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag && didMutateRef.current) {
      didMutateRef.current = false;
      const label =
        drag.kind === 'move_block'
          ? 'Di chuyển Block trên 2D'
          : drag.kind === 'rotate_block'
          ? 'Xoay Block trên 2D'
          : drag.kind === 'vertex'
          ? 'Chỉnh sửa đỉnh đa giác'
          : drag.kind === 'edge'
          ? 'Kéo đẩy cạnh đa giác'
          : 'Cập nhật 2D';
      onCommitDraft(label);
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.88 : 1.14;
    setZoom((z) => Math.max(0.35, Math.min(8, Number((z * factor).toFixed(2)))));
  };

  // Grid ticks memoized per site size
  const gridLines = useMemo(() => {
    const step = site.widthM > 180 || site.depthM > 180 ? 10 : 5;
    const minX = -Math.ceil((site.widthM * 0.7) / step) * step;
    const maxX = Math.ceil((site.widthM * 0.7) / step) * step;
    const minZ = -Math.ceil((site.depthM * 0.7) / step) * step;
    const maxZ = Math.ceil((site.depthM * 0.7) / step) * step;
    const lines: Array<{ x1: number; y1: number; x2: number; y2: number; major: boolean }> = [];
    for (let x = minX; x <= maxX; x += step) {
      lines.push({ x1: x, y1: minZ, x2: x, y2: maxZ, major: x % (step * 2) === 0 });
    }
    for (let z = minZ; z <= maxZ; z += step) {
      lines.push({ x1: minX, y1: z, x2: maxX, y2: z, major: z % (step * 2) === 0 });
    }
    return lines;
  }, [site.widthM, site.depthM]);

  const drawArea = drawPts.length >= 3 ? Math.round(polygonAreaM2(drawPts)) : 0;
  const drawSelfCross = drawPts.length >= 4 && hasSelfIntersection(drawPts);
  const hx = site.widthM / 2;
  const hz = site.depthM / 2;

  return (
    <div className="relative w-full h-full bg-slate-100 select-none overflow-hidden">
      <svg
        ref={svgRef}
        viewBox={viewBox}
        className={`w-full h-full ${
          spacePressed ? 'cursor-grab' : isDrawing ? 'cursor-crosshair' : 'cursor-default'
        }`}
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        onPointerLeave={handleSvgPointerUp}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        onDoubleClick={() => {
          if (isDrawing && drawPts.length >= 3) finishDrawing();
        }}
      >
        {/* Background hit target */}
        <rect
          data-bg="true"
          x={pan.x - viewW}
          y={pan.z - viewH}
          width={viewW * 2}
          height={viewH * 2}
          fill="#e2e8f0"
        />

        {/* Metric grid */}
        {gridLines.map((ln, idx) => (
          <line
            key={idx}
            x1={ln.x1}
            y1={ln.y1}
            x2={ln.x2}
            y2={ln.y2}
            stroke={ln.major ? '#cbd5e1' : '#dbe3ec'}
            strokeWidth={ln.major ? unitPx * 1.1 : unitPx * 0.6}
            pointerEvents="none"
          />
        ))}

        {/* Simple surrounding roads */}
        {showContext && (
          <g pointerEvents="none" opacity={0.65}>
            <rect x={-hx - 40} y={hz + 1} width={site.widthM + 80} height={10} fill="#94a3b8" />
            <rect x={-hx - 11} y={-hz - 40} width={10} height={site.depthM + 80} fill="#94a3b8" />
          </g>
        )}

        {/* Buildable parcel */}
        <rect
          data-bg="true"
          x={-hx}
          y={-hz}
          width={site.widthM}
          height={site.depthM}
          fill="#f8fafc"
          stroke="#0f172a"
          strokeWidth={unitPx * 2.2}
        />

        {/* Amber setback dashed rect */}
        {site.setbackM > 0 && hx > site.setbackM + 1 && hz > site.setbackM + 1 && (
          <rect
            x={-hx + site.setbackM}
            y={-hz + site.setbackM}
            width={site.widthM - site.setbackM * 2}
            height={site.depthM - site.setbackM * 2}
            fill="none"
            stroke="#d97706"
            strokeWidth={unitPx * 1.3}
            strokeDasharray={`${unitPx * 6} ${unitPx * 4}`}
            pointerEvents="none"
          />
        )}

        {/* Site dimension labels */}
        <text
          x={0}
          y={-hz - unitPx * 10}
          textAnchor="middle"
          fontSize={unitPx * 12}
          fill="#334155"
          fontWeight={700}
          pointerEvents="none"
        >
          {site.widthM} m
        </text>
        <text
          x={hx + unitPx * 12}
          y={0}
          textAnchor="start"
          dominantBaseline="middle"
          fontSize={unitPx * 12}
          fill="#334155"
          fontWeight={700}
          pointerEvents="none"
        >
          {site.depthM} m
        </text>

        {/* Simple landscape props */}
        {showContext &&
          (sceneProps ?? []).map((p) => {
            const x = p.xM ?? p.x * (site.widthM / 20);
            const z = p.zM ?? p.z * (site.depthM / 20);
            if (p.type === 'tree') {
              return (
                <circle
                  key={p.id}
                  cx={x}
                  cy={z}
                  r={Math.max(1.8, 2.2 * (p.scale || 1))}
                  fill="#4ade80"
                  fillOpacity={0.75}
                  stroke="#15803d"
                  strokeWidth={unitPx * 0.7}
                  pointerEvents="none"
                />
              );
            }
            const w = Math.max(2, p.widthM ?? 14);
            const d = Math.max(2, p.depthM ?? 8);
            return (
              <rect
                key={p.id}
                x={x - w / 2}
                y={z - d / 2}
                width={w}
                height={d}
                transform={`rotate(${-(p.rotationDeg ?? 0)} ${x} ${z})`}
                fill={p.color ?? (p.type === 'pool' ? '#38bdf8' : p.type === 'grass' ? '#86efac' : '#cbd5e1')}
                fillOpacity={0.75}
                pointerEvents="none"
              />
            );
          })}

        {/* Origin axes */}
        <g pointerEvents="none">
          <line x1={0} y1={0} x2={8} y2={0} stroke="#ef4444" strokeWidth={unitPx * 1.5} />
          <line x1={0} y1={0} x2={0} y2={8} stroke="#2563eb" strokeWidth={unitPx * 1.5} />
          <circle cx={0} cy={0} r={unitPx * 2.5} fill="#0f172a" />
        </g>

        {/* Building Blocks (real transformed polygons!) */}
        {blocks.map((blk) => {
          if (blk.hiddenIn3d) return null;
          const m = metricsByBlock.get(blk.id);
          if (!m) return null;
          const polys = resolveBlockFootprintPolys(blk);
          const isSel = blk.id === selectedBlockId;
          const isErr =
            validation.overlappingBlockIds.has(blk.id) || validation.outOfSiteBlockIds.has(blk.id);
          const isWarn = validation.setbackBlockIds.has(blk.id);

          const podWorld = polygonToWorld(polys.podiumPoly, m.posXM, m.posZM, m.rotationDeg);
          const podHolesWorld = polys.podiumHoles?.map((h) =>
            polygonToWorld(h, m.posXM, m.posZM, m.rotationDeg)
          );
          const hasTowerLayer = m.podiumFloors > 0 && m.towerFloors > 0;
          const towWorld = hasTowerLayer
            ? polygonToWorld(
                polys.towerPoly.map((p) => ({ x: p.x + polys.towerOffsetXM, z: p.z + polys.towerOffsetZM })),
                m.posXM,
                m.posZM,
                m.rotationDeg
              )
            : null;
          const twinWorld =
            hasTowerLayer && polys.twinTowerPoly
              ? polygonToWorld(polys.twinTowerPoly, m.posXM, m.posZM, m.rotationDeg)
              : null;

          const centroid = polygonCentroid(podWorld);
          const strokeCol = isErr ? '#dc2626' : isSel ? '#0284c7' : isWarn ? '#d97706' : '#0f172a';
          const rotHandlePos = localToWorldPoint({ x: 0, z: -Math.max(10, m.podiumWidthM / 2 + 8) }, m.posXM, m.posZM, m.rotationDeg);

          // Active editable polygon layer for vertex/edge editing
          const editLayer: ActivePolygonLayer =
            activeLayer === 'tower' && hasTowerLayer ? 'tower' : 'podium';
          const editLocalPoly = editLayer === 'tower' ? polys.towerPoly : polys.podiumPoly;
          const editWorldPoly =
            editLayer === 'tower'
              ? polygonToWorld(
                  editLocalPoly.map((p) => ({ x: p.x + polys.towerOffsetXM, z: p.z + polys.towerOffsetZM })),
                  m.posXM,
                  m.posZM,
                  m.rotationDeg
                )
              : podWorld;

          return (
            <g key={blk.id}>
              {/* Main footprint polygon */}
              <polygon
                points={ptsAttr(podWorld)}
                fill={blk.facadeColor || '#0f766e'}
                fillOpacity={isSel ? 0.58 : 0.42}
                stroke={strokeCol}
                strokeWidth={isSel || isErr ? unitPx * 2.4 : unitPx * 1.4}
                className={toolMode === 'select' ? 'cursor-move' : 'cursor-pointer'}
                onPointerDown={(e) => {
                  if (isDrawing || e.button !== 0 || spacePressed) return;
                  e.stopPropagation();
                  onSelectBlock(blk.id);
                  if (toolMode === 'select') {
                    const startWorld = clientToWorld(e.clientX, e.clientY);
                    dragRef.current = {
                      kind: 'move_block',
                      blockId: blk.id,
                      startWorld,
                      origPosX: m.posXM,
                      origPosZ: m.posZM,
                    };
                    svgRef.current?.setPointerCapture(e.pointerId);
                  }
                }}
              />

              {/* Courtyard holes (O-shapes) */}
              {podHolesWorld?.map((h, hi) => (
                <polygon
                  key={hi}
                  points={ptsAttr(h)}
                  fill="#f8fafc"
                  stroke={strokeCol}
                  strokeWidth={unitPx * 1.1}
                  pointerEvents="none"
                />
              ))}

              {/* Independent Tower overlay */}
              {towWorld && (
                <polygon
                  points={ptsAttr(towWorld)}
                  fill={blk.facadeColor || '#0284c7'}
                  fillOpacity={0.78}
                  stroke="#0f172a"
                  strokeWidth={unitPx * 1.4}
                  pointerEvents="none"
                />
              )}
              {twinWorld && (
                <polygon
                  points={ptsAttr(twinWorld)}
                  fill={blk.facadeColor || '#0284c7'}
                  fillOpacity={0.72}
                  stroke="#0f172a"
                  strokeWidth={unitPx * 1.4}
                  pointerEvents="none"
                />
              )}

              {/* Block Label */}
              <text
                x={centroid.x}
                y={centroid.z - unitPx * 3}
                textAnchor="middle"
                fontSize={unitPx * 10}
                fill="#0f172a"
                fontWeight={700}
                pointerEvents="none"
              >
                {blk.name}
              </text>
              <text
                x={centroid.x}
                y={centroid.z + unitPx * 10}
                textAnchor="middle"
                fontSize={unitPx * 8.5}
                fill="#334155"
                pointerEvents="none"
              >
                {m.podiumFootprintM2.toLocaleString('vi-VN')} m² · {blk.floorsAbove}T
              </text>

              {/* Rotate Handle (when selected & tool is select or rotate) */}
              {isSel && (toolMode === 'rotate' || toolMode === 'select') && (
                <g>
                  <line
                    x1={m.posXM}
                    y1={m.posZM}
                    x2={rotHandlePos.x}
                    y2={rotHandlePos.z}
                    stroke="#0284c7"
                    strokeWidth={unitPx * 1.2}
                    strokeDasharray={`${unitPx * 3} ${unitPx * 2}`}
                    pointerEvents="none"
                  />
                  <circle
                    cx={rotHandlePos.x}
                    cy={rotHandlePos.z}
                    r={unitPx * 6}
                    fill="#0284c7"
                    stroke="#fff"
                    strokeWidth={unitPx * 1.5}
                    className="cursor-grab"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const w = clientToWorld(e.clientX, e.clientY);
                      dragRef.current = {
                        kind: 'rotate_block',
                        blockId: blk.id,
                        centerX: m.posXM,
                        centerZ: m.posZM,
                        startAngleRad: Math.atan2(-(w.z - m.posZM), w.x - m.posXM),
                        origRotDeg: m.rotationDeg,
                      };
                      svgRef.current?.setPointerCapture(e.pointerId);
                    }}
                  />
                </g>
              )}

              {/* Edge lengths & Push/Pull handles in edit_edge mode */}
              {isSel && toolMode === 'edit_edge' &&
                editWorldPoly.map((a, ei) => {
                  const b = editWorldPoly[(ei + 1) % editWorldPoly.length];
                  const mx = (a.x + b.x) / 2;
                  const mz = (a.z + b.z) / 2;
                  const len = edgeLengthM(editLocalPoly, ei);
                  return (
                    <g key={ei}>
                      <line
                        x1={a.x}
                        y1={a.z}
                        x2={b.x}
                        y2={b.z}
                        stroke="#0284c7"
                        strokeWidth={unitPx * 5}
                        strokeOpacity={0.55}
                        className="cursor-move"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const w = clientToWorld(e.clientX, e.clientY);
                          const startLocal = worldToLocalPoint(w, m.posXM, m.posZM, m.rotationDeg);
                          dragRef.current = {
                            kind: 'edge',
                            blockId: blk.id,
                            layer: editLayer,
                            edgeIdx: ei,
                            origPoly: editLocalPoly,
                            startLocal,
                            posXM: m.posXM,
                            posZM: m.posZM,
                            rotDeg: m.rotationDeg,
                          };
                          svgRef.current?.setPointerCapture(e.pointerId);
                        }}
                      />
                      <text
                        x={mx}
                        y={mz - unitPx * 5}
                        textAnchor="middle"
                        fontSize={unitPx * 8.5}
                        fill="#0369a1"
                        fontWeight={700}
                        pointerEvents="none"
                      >
                        {len}m
                      </text>
                    </g>
                  );
                })}

              {/* Vertex drag + midpoint insert handles in edit_vertex mode */}
              {isSel && toolMode === 'edit_vertex' && (
                <g>
                  {/* Midpoint (+) handles to add vertices */}
                  {editWorldPoly.map((a, ei) => {
                    const b = editWorldPoly[(ei + 1) % editWorldPoly.length];
                    const mx = (a.x + b.x) / 2;
                    const mz = (a.z + b.z) / 2;
                    return (
                      <circle
                        key={`mid-${ei}`}
                        cx={mx}
                        cy={mz}
                        r={unitPx * 4}
                        fill="#fff"
                        stroke="#0d9488"
                        strokeWidth={unitPx * 1.4}
                        className="cursor-copy"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const next = insertVertexOnEdge(editLocalPoly, ei);
                          if (editLayer === 'tower') {
                            onDraftBlockPatch(blk.id, { towerPoly: next });
                          } else {
                            onDraftBlockPatch(blk.id, { footprintPoly: next, shapeType: 'custom_poly' });
                          }
                          onCommitDraft(`Thêm đỉnh trên cạnh #${ei + 1}`);
                        }}
                      >
                        <title>Click để chèn đỉnh mới</title>
                      </circle>
                    );
                  })}
                  {/* Draggable vertex handles (right-click to delete if >3) */}
                  {editWorldPoly.map((pt, vi) => (
                    <circle
                      key={`vtx-${vi}`}
                      cx={pt.x}
                      cy={pt.z}
                      r={unitPx * 5.8}
                      fill="#0284c7"
                      stroke="#fff"
                      strokeWidth={unitPx * 1.8}
                      className="cursor-crosshair"
                      onPointerDown={(e) => {
                        if (e.button === 2) {
                          e.stopPropagation();
                          if (editLocalPoly.length > 3) {
                            const next = deleteVertexAt(editLocalPoly, vi);
                            if (editLayer === 'tower') {
                              onDraftBlockPatch(blk.id, { towerPoly: next });
                            } else {
                              onDraftBlockPatch(blk.id, { footprintPoly: next, shapeType: 'custom_poly' });
                            }
                            onCommitDraft(`Xóa đỉnh #${vi + 1}`);
                          }
                          return;
                        }
                        e.stopPropagation();
                        dragRef.current = {
                          kind: 'vertex',
                          blockId: blk.id,
                          layer: editLayer,
                          vertexIdx: vi,
                          origPoly: editLocalPoly,
                          posXM: m.posXM,
                          posZM: m.posZM,
                          rotDeg: m.rotationDeg,
                        };
                        svgRef.current?.setPointerCapture(e.pointerId);
                      }}
                      onContextMenu={(e) => e.preventDefault()}
                    >
                      <title>{`Đỉnh #${vi + 1}: kéo để dời, chuột phải để xóa`}</title>
                    </circle>
                  ))}
                </g>
              )}
            </g>
          );
        })}

        {/* Active Freeform Polygon Drawing Preview */}
        {isDrawing && drawPts.length > 0 && (
          <g pointerEvents="none">
            <polygon
              points={ptsAttr(cursorWorld ? [...drawPts, cursorWorld] : drawPts)}
              fill={drawSelfCross ? '#ef4444' : toolMode === 'draw_tower' ? '#0d9488' : '#0284c7'}
              fillOpacity={0.22}
              stroke={drawSelfCross ? '#dc2626' : '#0284c7'}
              strokeWidth={unitPx * 2}
              strokeDasharray={`${unitPx * 5} ${unitPx * 3}`}
            />
            {drawPts.map((pt, i) => {
              const next = i < drawPts.length - 1 ? drawPts[i + 1] : cursorWorld;
              const len = next ? Math.hypot(next.x - pt.x, next.z - pt.z).toFixed(1) : null;
              return (
                <g key={i}>
                  <circle
                    cx={pt.x}
                    cy={pt.z}
                    r={i === 0 && drawPts.length >= 3 ? unitPx * 7 : unitPx * 4.5}
                    fill={i === 0 ? '#16a34a' : '#0284c7'}
                    stroke="#fff"
                    strokeWidth={unitPx * 1.5}
                  />
                  {len && Number(len) > 0.5 && next && (
                    <text
                      x={(pt.x + next.x) / 2}
                      y={(pt.z + next.z) / 2 - unitPx * 6}
                      textAnchor="middle"
                      fontSize={unitPx * 9}
                      fill="#0f172a"
                      fontWeight={700}
                    >
                      {len}m
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
      </svg>

      {/* Bottom coordinate/drag readout (DOM ref, zero re-render per pointermove!) */}
      <div
        ref={hudRef}
        className="pointer-events-none absolute bottom-2 left-2 px-2.5 py-1 rounded bg-slate-900/85 text-white text-[11px] font-mono"
      >
        {site.widthM}×{site.depthM}m · Snap {snapM === 0 ? 'Tự do' : `${snapM}m`}
      </div>

      {/* Compact Zoom / Fit controls */}
      <div className="absolute bottom-2 right-2 flex items-center gap-1 bg-white/95 border border-slate-300 rounded px-1.5 py-0.5 text-[11px] text-slate-700 shadow-sm">
        <button
          type="button"
          className="px-1.5 py-0.5 hover:bg-slate-100 rounded font-bold"
          onClick={() => setZoom((z) => Math.max(0.35, Number((z * 0.8).toFixed(2))))}
        >
          −
        </button>
        <span className="font-mono w-10 text-center">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="px-1.5 py-0.5 hover:bg-slate-100 rounded font-bold"
          onClick={() => setZoom((z) => Math.min(8, Number((z * 1.25).toFixed(2))))}
        >
          +
        </button>
        <button
          type="button"
          className="px-1.5 py-0.5 hover:bg-slate-100 rounded border-l border-slate-200 ml-0.5"
          title="Đưa về tâm khu đất"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, z: 0 });
          }}
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      </div>

      {/* Active Drawing Control Bar */}
      {isDrawing && (
        <div className="absolute top-2 left-1/2 -translate-x-1/2 flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs shadow-lg">
          <span className="font-semibold">
            {toolMode === 'draw_tower' ? 'Vẽ đa giác Khối Tháp' : 'Vẽ Block mới'}
          </span>
          <span className="text-slate-300 font-mono">
            {drawPts.length} đỉnh {drawArea > 0 ? `· ≈${drawArea.toLocaleString('vi-VN')} m²` : ''}
          </span>
          {drawPts.length > 0 && (
            <button
              type="button"
              className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 flex items-center gap-1"
              onClick={() => setDrawPts((p) => p.slice(0, -1))}
            >
              <Trash2 className="w-3 h-3" /> Bỏ đỉnh
            </button>
          )}
          <button
            type="button"
            disabled={drawPts.length < 3 || drawSelfCross}
            className="px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 flex items-center gap-1 font-semibold"
            onClick={finishDrawing}
          >
            <Check className="w-3.5 h-3.5" /> Đóng hình <CornerDownLeft className="w-3 h-3" />
          </button>
          <button
            type="button"
            className="px-1.5 py-0.5 rounded hover:bg-slate-700"
            onClick={() => {
              setDrawPts([]);
              onCancelDraw();
            }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Helper to recenter drawn world polygon into a local footprintPoly + block center */
export function worldPolyToBlockOrigin(worldPoly: PolyPoint2D[]): {
  posXM: number;
  posZM: number;
  footprintPoly: PolyPoint2D[];
} {
  const { poly, shiftX, shiftZ } = recenterPolygon(worldPoly);
  return {
    posXM: Number(shiftX.toFixed(2)),
    posZM: Number(shiftZ.toFixed(2)),
    footprintPoly: poly,
  };
}
