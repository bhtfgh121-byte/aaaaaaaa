import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import {
  ExternalLink,
  Info,
  Layers,
  MapPin,
  Pentagon,
  Search,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { VN_PROVINCES } from '../data/vnAdminLocations';
import type { SiteBoundaryPoint } from '../types/fs';
import { fmtNumber } from '../utils/format';

interface LocationPickerVNProps {
  location: string;
  parcelInfo: string;
  lat?: number;
  lng?: number;
  boundary?: SiteBoundaryPoint[];
  onChangeLocation: (next: string) => void;
  onChangeParcelInfo: (next: string) => void;
  onChangeCoords?: (lat: number, lng: number) => void;
  onChangeBoundary?: (pts: SiteBoundaryPoint[], areaM2: number) => void;
  onApplyBoundaryAreaToSite?: (areaM2: number) => void;
}

/** Approximate spherical polygon area in m² (WGS-84 local tangent plane projection) */
export function calcPolygonAreaM2(pts: SiteBoundaryPoint[]): number {
  if (pts.length < 3) return 0;
  const meanLatRad =
    (pts.reduce((s, p) => s + p.lat, 0) / pts.length) * (Math.PI / 180);
  const mPerDegLat = 111132.92;
  const mPerDegLng = 111412.84 * Math.cos(meanLatRad);
  const refLat = pts[0].lat;
  const refLng = pts[0].lng;

  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const x1 = (a.lng - refLng) * mPerDegLng;
    const y1 = (a.lat - refLat) * mPerDegLat;
    const x2 = (b.lng - refLng) * mPerDegLng;
    const y2 = (b.lat - refLat) * mPerDegLat;
    area2 += x1 * y2 - x2 * y1;
  }
  return Math.round(Math.abs(area2) / 2);
}

interface SearchHit {
  label: string;
  lat: number;
  lng: number;
  source: 'osm' | 'offline';
}

export function LocationPickerVN({
  location,
  parcelInfo,
  lat: propLat,
  lng: propLng,
  boundary = [],
  onChangeLocation,
  onChangeParcelInfo,
  onChangeCoords,
  onChangeBoundary,
  onApplyBoundaryAreaToSite,
}: LocationPickerVNProps) {
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const polyLayerRef = useRef<L.Polygon | null>(null);
  const vertexGroupRef = useRef<L.LayerGroup | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);

  const [lat, setLat] = useState<number>(propLat ?? 10.7769);
  const [lng, setLng] = useState<number>(propLng ?? 106.7009);
  const [mapLayer, setMapLayer] = useState<'street' | 'satellite'>('street');
  const [drawMode, setDrawMode] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);

  const polygonAreaM2 = useMemo(() => calcPolygonAreaM2(boundary), [boundary]);

  // Keep latest callbacks in refs for Leaflet event listeners
  const drawModeRef = useRef(drawMode);
  drawModeRef.current = drawMode;
  const boundaryRef = useRef(boundary);
  boundaryRef.current = boundary;
  const onChangeBoundaryRef = useRef(onChangeBoundary);
  onChangeBoundaryRef.current = onChangeBoundary;
  const onChangeCoordsRef = useRef(onChangeCoords);
  onChangeCoordsRef.current = onChangeCoords;

  // Initialize Leaflet map once
  useEffect(() => {
    const el = mapElRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [lat, lng],
      zoom: 15,
      zoomControl: true,
    });
    mapRef.current = map;

    const tile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
    baseLayerRef.current = tile;

    // Crisp custom SVG pin icon (avoids broken default marker PNG paths under Vite)
    const pinIcon = L.divIcon({
      className: 'custom-site-pin',
      html: `<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;background:#0f766e;border:2.5px solid #ffffff;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 22],
    });

    const marker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
    markerRef.current = marker;

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      setLat(pos.lat);
      setLng(pos.lng);
      onChangeCoordsRef.current?.(pos.lat, pos.lng);
      onChangeParcelInfo(`Tọa độ WGS-84: ${pos.lat.toFixed(6)}, ${pos.lng.toFixed(6)}`);
    });

    vertexGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!drawModeRef.current) return;
      const cur = boundaryRef.current;
      const nextPt: SiteBoundaryPoint = {
        id: `pt-${Date.now()}-${cur.length}`,
        label: `M${cur.length + 1}`,
        lat: Number(e.latlng.lat.toFixed(6)),
        lng: Number(e.latlng.lng.toFixed(6)),
      };
      const next = [...cur, nextPt];
      onChangeBoundaryRef.current?.(next, calcPolygonAreaM2(next));
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch between Street (OSM) and Satellite (Esri World Imagery)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) map.removeLayer(baseLayerRef.current);
    const url =
      mapLayer === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    baseLayerRef.current = L.tileLayer(url, {
      attribution: mapLayer === 'satellite' ? '&copy; Esri World Imagery' : '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map);
  }, [mapLayer]);

  // Sync marker position when lat/lng changes programmatically
  useEffect(() => {
    if (markerRef.current && mapRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    }
  }, [lat, lng]);

  // Render polygon site boundary + numbered corner dots
  useEffect(() => {
    const map = mapRef.current;
    const vg = vertexGroupRef.current;
    if (!map || !vg) return;
    if (polyLayerRef.current) {
      map.removeLayer(polyLayerRef.current);
      polyLayerRef.current = null;
    }
    vg.clearLayers();
    if (boundary.length >= 2) {
      polyLayerRef.current = L.polygon(
        boundary.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#0f766e', fillColor: '#14b8a6', fillOpacity: 0.22, weight: 2.5 }
      ).addTo(map);
    }
    boundary.forEach((p, idx) => {
      L.circleMarker([p.lat, p.lng], {
        radius: 5,
        color: '#ffffff',
        weight: 1.5,
        fillColor: '#0284c7',
        fillOpacity: 1,
      })
        .bindTooltip(p.label ?? `M${idx + 1}`, { permanent: true, direction: 'top', offset: [0, -6] })
        .addTo(vg);
    });
  }, [boundary]);

  // Debounced Nominatim real address autocomplete + offline Vietnam fallback
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setHits([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      const offlineHits: SearchHit[] = [];
      const ql = q.toLowerCase();
      for (const p of VN_PROVINCES) {
        if (p.name.toLowerCase().includes(ql) || p.shortName.toLowerCase().includes(ql)) {
          offlineHits.push({ label: p.name, lat: p.lat, lng: p.lng, source: 'offline' });
        }
        for (const d of p.districts) {
          if (d.name.toLowerCase().includes(ql)) {
            offlineHits.push({ label: `${d.name}, ${p.name}`, lat: p.lat, lng: p.lng, source: 'offline' });
          }
        }
      }
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=6&countrycodes=vn&q=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const data = (await res.json()) as Array<{ display_name: string; lat: string; lon: string }>;
          const osmHits: SearchHit[] = data.map((d) => ({
            label: d.display_name,
            lat: Number(d.lat),
            lng: Number(d.lon),
            source: 'osm',
          }));
          setHits(osmHits.length > 0 ? osmHits : offlineHits.slice(0, 6));
        } else {
          setHits(offlineHits.slice(0, 6));
        }
      } catch {
        setHits(offlineHits.slice(0, 6));
      } finally {
        setSearching(false);
      }
    }, 420);
    return () => clearTimeout(timer);
  }, [query]);

  const selectHit = (h: SearchHit) => {
    setLat(h.lat);
    setLng(h.lng);
    onChangeLocation(h.label);
    onChangeCoords?.(h.lat, h.lng);
    onChangeParcelInfo(`Tọa độ WGS-84: ${h.lat.toFixed(6)}, ${h.lng.toFixed(6)}`);
    mapRef.current?.setView([h.lat, h.lng], 16);
    setHits([]);
    setQuery('');
  };

  const addVertexManual = () => {
    const next: SiteBoundaryPoint = {
      id: `pt-${Date.now()}`,
      label: `M${boundary.length + 1}`,
      lat: Number((lat + (boundary.length % 2 === 0 ? 0.0005 : -0.0005)).toFixed(6)),
      lng: Number((lng + (boundary.length < 2 ? -0.0005 : 0.0005)).toFixed(6)),
    };
    const arr = [...boundary, next];
    onChangeBoundary?.(arr, calcPolygonAreaM2(arr));
  };

  const updateVertex = (id: string, patch: Partial<SiteBoundaryPoint>) => {
    const arr = boundary.map((p) => (p.id === id ? { ...p, ...patch } : p));
    onChangeBoundary?.(arr, calcPolygonAreaM2(arr));
  };

  const removeVertex = (id: string) => {
    const arr = boundary.filter((p) => p.id !== id);
    onChangeBoundary?.(arr, calcPolygonAreaM2(arr));
  };

  const gmapUrl = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  const osmUrl = `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lng.toFixed(6)}#map=16/${lat.toFixed(6)}/${lng.toFixed(6)}`;

  return (
    <div className="space-y-3 text-xs">
      {/* Distinction banner */}
      <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-sky-50 border border-sky-200 text-sky-950 text-[11px]">
        <Info className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
        <div>
          <strong>Phân biệt dữ liệu:</strong> Tìm kiếm địa chỉ &amp; ảnh vệ tinh sử dụng <strong>OpenStreetMap / Esri (WGS-84)</strong>. Ranh giới địa chính chính thức cần đối chiếu trích lục <strong>VN-2000</strong> của cơ quan Tài nguyên &amp; Môi trường.
        </div>
      </div>

      {/* Real Autocomplete Address Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Tìm theo tên đường, số nhà, tòa nhà, khu đô thị, KCN (VD: Đại lộ Mai Chí Thọ, Vinhomes Smart City...)"
          className="w-full pl-9 pr-20 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
        />
        {searching && (
          <span className="absolute right-3 top-2.5 text-[10.5px] text-slate-400">Đang tìm...</span>
        )}
        {hits.length > 0 && (
          <div className="absolute z-30 left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-xl max-h-56 overflow-y-auto fs-scroll">
            {hits.map((h, i) => (
              <button
                key={`${h.lat}-${h.lng}-${i}`}
                type="button"
                onClick={() => selectHit(h)}
                className="w-full text-left px-3 py-2 hover:bg-teal-50 border-b border-slate-100 last:border-0 flex items-start gap-2"
              >
                <MapPin className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{h.label}</div>
                  <div className="font-mono text-[10px] text-slate-500">
                    {h.lat.toFixed(5)}, {h.lng.toFixed(5)} · {h.source === 'osm' ? 'OSM Geocoding' : 'Địa giới VN'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setMapLayer('street')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold ${
                mapLayer === 'street' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Layers className="w-3 h-3" /> Đường phố
            </button>
            <button
              type="button"
              onClick={() => setMapLayer('satellite')}
              className={`px-2.5 py-1 text-[11px] font-semibold ${
                mapLayer === 'satellite' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              Vệ tinh
            </button>
          </div>
          <button
            type="button"
            onClick={() => setDrawMode((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
              drawMode
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Pentagon className="w-3.5 h-3.5" />
            {drawMode ? 'Đang vẽ ranh (click bản đồ)' : 'Vẽ ranh khu đất'}
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <a href={gmapUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold border border-slate-300 rounded bg-white hover:bg-slate-100">
            <ExternalLink className="w-3 h-3 text-teal-700" /> Google Maps
          </a>
          <a href={osmUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold border border-slate-300 rounded bg-white hover:bg-slate-100">
            <ExternalLink className="w-3 h-3 text-sky-700" /> OSM
          </a>
        </div>
      </div>

      {/* Real Leaflet Map Container */}
      <div className="border border-slate-300 rounded-xl overflow-hidden shadow-xs relative">
        <div ref={mapElRef} className="w-full h-[310px]" />
      </div>

      {/* Address & Coordinate Inputs */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <label className="sm:col-span-6 block">
          <span className="text-[10.5px] font-semibold text-slate-600">Địa chỉ đầy đủ</span>
          <input
            type="text"
            value={location}
            onChange={(e) => onChangeLocation(e.target.value)}
            className="mt-0.5 w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
          />
        </label>
        <label className="sm:col-span-3 block">
          <span className="text-[10.5px] font-semibold text-slate-600">Vĩ độ (Lat)</span>
          <input
            type="number"
            step={0.0001}
            value={lat}
            onChange={(e) => {
              const v = Number(e.target.value) || lat;
              setLat(v);
              onChangeCoords?.(v, lng);
              mapRef.current?.setView([v, lng], 16);
            }}
            className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded bg-white"
          />
        </label>
        <label className="sm:col-span-3 block">
          <span className="text-[10.5px] font-semibold text-slate-600">Kinh độ (Lng)</span>
          <input
            type="number"
            step={0.0001}
            value={lng}
            onChange={(e) => {
              const v = Number(e.target.value) || lng;
              setLng(v);
              onChangeCoords?.(lat, v);
              mapRef.current?.setView([lat, v], 16);
            }}
            className="mt-0.5 w-full px-2 py-1.5 font-mono border border-slate-300 rounded bg-white"
          />
        </label>
        <label className="sm:col-span-12 block">
          <span className="text-[10.5px] font-semibold text-slate-600">Ghi chú địa chính (Thửa / Tờ BĐ / Hệ VN-2000)</span>
          <input
            type="text"
            value={parcelInfo}
            onChange={(e) => onChangeParcelInfo(e.target.value)}
            placeholder="VD: Thửa số 12, Tờ bản đồ số 08 — trích lục VN-2000"
            className="mt-0.5 w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
          />
        </label>
      </div>

      {/* Polygon Corner Coordinates Table + Shoelace Area */}
      <div className="border border-slate-200 rounded-lg bg-slate-50 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-slate-900">
            Ranh giới khu đất ({boundary.length} điểm góc) · Diện tích tính toán:{' '}
            <strong className="font-mono text-teal-800">{fmtNumber(polygonAreaM2)} m²</strong>
          </span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={addVertexManual} className="px-2 py-1 text-[10.5px] font-semibold bg-white border border-slate-300 rounded hover:bg-slate-100">
              + Thêm điểm góc
            </button>
            {boundary.length > 0 && (
              <button type="button" onClick={() => onChangeBoundary?.([], 0)} className="px-2 py-1 text-[10.5px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100">
                Xóa ranh
              </button>
            )}
            {polygonAreaM2 >= 100 && onApplyBoundaryAreaToSite && (
              <button
                type="button"
                onClick={() => onApplyBoundaryAreaToSite(polygonAreaM2)}
                className="px-2.5 py-1 text-[10.5px] font-semibold bg-teal-700 text-white rounded hover:bg-teal-800"
              >
                Cập nhật vào DT khu đất
              </button>
            )}
          </div>
        </div>
        {boundary.length > 0 && (
          <div className="max-h-36 overflow-y-auto fs-scroll border border-slate-200 rounded bg-white">
            <table className="w-full text-[11px] font-mono">
              <thead className="bg-slate-100 text-slate-600 sticky top-0">
                <tr>
                  <th className="px-2 py-1 text-left font-sans">Mốc</th>
                  <th className="px-2 py-1 text-right">Vĩ độ (Lat)</th>
                  <th className="px-2 py-1 text-right">Kinh độ (Lng)</th>
                  <th className="px-1 py-1 w-7" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {boundary.map((pt, idx) => (
                  <tr key={pt.id}>
                    <td className="px-2 py-1">
                      <input type="text" value={pt.label ?? `M${idx + 1}`} onChange={(e) => updateVertex(pt.id, { label: e.target.value })} className="w-12 px-1 py-0.5 border border-slate-200 rounded font-sans font-semibold" />
                    </td>
                    <td className="px-2 py-1 text-right">
                      <input type="number" step={0.00001} value={pt.lat} onChange={(e) => updateVertex(pt.id, { lat: Number(e.target.value) || pt.lat })} className="w-28 px-1 py-0.5 text-right border border-slate-200 rounded" />
                    </td>
                    <td className="px-2 py-1 text-right">
                      <input type="number" step={0.00001} value={pt.lng} onChange={(e) => updateVertex(pt.id, { lng: Number(e.target.value) || pt.lng })} className="w-28 px-1 py-0.5 text-right border border-slate-200 rounded" />
                    </td>
                    <td className="px-1 py-1 text-center">
                      <button type="button" onClick={() => removeVertex(pt.id)} className="text-slate-400 hover:text-rose-600">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
