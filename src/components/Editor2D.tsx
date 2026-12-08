import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  DoorOpen,
  Flame,
  Maximize2,
  MousePointer2,
  PanelTop,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  HeatmapCell,
  Opening,
  ROOM_TYPE_META,
  Room,
  SolarPosition,
  SunSettings,
  ValidationIssue,
  WallSegment,
} from '../types/floorPlan';
import { findNearestWall } from '../engine/wallSolver';
import { heatmapColor } from '../engine/daylightEngine';

export type EditorTool = 'select' | 'add-door' | 'add-window';

interface Editor2DProps {
  rooms: Room[];
  walls: WallSegment[];
  openings: Opening[];
  issues: ValidationIssue[];
  sunSettings: SunSettings;
  solar: SolarPosition;
  heatmap: HeatmapCell[];
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  selectedId: string | null;
  selectedKind: 'room' | 'opening' | null;
  onSelect: (id: string | null, kind: 'room' | 'opening' | null) => void;
  onUpdateRoom: (id: string, patch: Partial<Room>) => void;
  onUpdateOpening: (id: string, patch: Partial<Opening>) => void;
  onAddOpeningOnWall: (wall: WallSegment, x: number, z: number, kind: 'door' | 'window') => void;
  svgRef?: React.RefObject<SVGSVGElement | null>;
}

const SNAP = 0.1;
function snap(v: number): number {
  return Math.round(v / SNAP) * SNAP;
}

type DragState =
  | {
      mode: 'pan';
      startClientX: number;
      startClientY: number;
      startPanX: number;
      startPanY: number;
    }
  | {
      mode: 'move-room';
      roomId: string;
      startWorldX: number;
      startWorldZ: number;
      origX: number;
      origZ: number;
    }
  | {
      mode: 'resize-room';
      roomId: string;
      handle: 'e' | 's' | 'w' | 'n' | 'se';
      startWorldX: number;
      startWorldZ: number;
      orig: Room;
    }
  | {
      mode: 'move-opening';
      openingId: string;
    };

export const Editor2D: React.FC<Editor2DProps> = ({
  rooms,
  walls,
  openings,
  issues,
  sunSettings,
  solar,
  heatmap,
  showHeatmap,
  onToggleHeatmap,
  selectedId,
  selectedKind,
  onSelect,
  onUpdateRoom,
  onUpdateOpening,
  onAddOpeningOnWall,
  svgRef: externalSvgRef,
}) => {
  const internalSvgRef = useRef<SVGSVGElement | null>(null);
  const svgRef = externalSvgRef ?? internalSvgRef;
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [tool, setTool] = useState<EditorTool>('select');
  const [scale, setScale] = useState(56); // px per meter
  const [pan, setPan] = useState({ x: 90, y: 70 });
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverWallInfo, setHoverWallInfo] = useState<{
    wall: WallSegment;
    x: number;
    z: number;
  } | null>(null);

  const fitView = useCallback(() => {
    const el = containerRef.current;
    if (!el || rooms.length === 0) return;
    const rect = el.getBoundingClientRect();
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (const r of rooms) {
      minX = Math.min(minX, r.x);
      minZ = Math.min(minZ, r.z);
      maxX = Math.max(maxX, r.x + r.width);
      maxZ = Math.max(maxZ, r.z + r.depth);
    }
    const planW = Math.max(4, maxX - minX);
    const planH = Math.max(4, maxZ - minZ);
    const pad = 110;
    const newScale = Math.max(
      26,
      Math.min(95, Math.min((rect.width - pad * 2) / planW, (rect.height - pad * 2) / planH))
    );
    const centerX = (minX + maxX) / 2;
    const centerZ = (minZ + maxZ) / 2;
    setScale(newScale);
    setPan({
      x: rect.width / 2 - centerX * newScale,
      y: rect.height / 2 - centerZ * newScale,
    });
  }, [rooms]);

  // Fit on initial mount
  const didInitialFit = useRef(false);
  useEffect(() => {
    if (!didInitialFit.current && rooms.length > 0) {
      didInitialFit.current = true;
      const t = setTimeout(fitView, 40);
      return () => clearTimeout(t);
    }
  }, [fitView, rooms.length]);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const el = svgRef.current;
      if (!el) return { x: 0, z: 0 };
      const rect = el.getBoundingClientRect();
      return {
        x: (clientX - rect.left - pan.x) / scale,
        z: (clientY - rect.top - pan.y) / scale,
      };
    },
    [pan.x, pan.y, scale, svgRef]
  );

  // Set of IDs with errors or warnings for visual highlighting
  const errorIds = useMemo(() => {
    const errs = new Set<string>();
    const warns = new Set<string>();
    for (const iss of issues) {
      for (const tid of iss.targetIds) {
        if (iss.severity === 'error') errs.add(tid);
        else warns.add(tid);
      }
    }
    return { errs, warns };
  }, [issues]);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const el = svgRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextScale = Math.max(20, Math.min(140, scale * factor));
    const ratio = nextScale / scale;
    setPan({
      x: mx - (mx - pan.x) * ratio,
      y: my - (my - pan.y) * ratio,
    });
    setScale(nextScale);
  };

  const handlePointerDownBackground = (e: React.PointerEvent) => {
    if (e.button === 1 || tool === 'select') {
      if (tool === 'select') {
        onSelect(null, null);
      }
      setDrag({
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      });
      return;
    }

    // Tool is add-door or add-window
    if (hoverWallInfo) {
      onAddOpeningOnWall(
        hoverWallInfo.wall,
        hoverWallInfo.x,
        hoverWallInfo.z,
        tool === 'add-door' ? 'door' : 'window'
      );
      setTool('select');
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const world = clientToWorld(e.clientX, e.clientY);

    if (tool === 'add-door' || tool === 'add-window') {
      const hit = findNearestWall(walls, world.x, world.z, 0.55);
      if (hit) {
        setHoverWallInfo({ wall: hit.wall, x: hit.projX, z: hit.projZ });
      } else {
        setHoverWallInfo(null);
      }
    } else if (hoverWallInfo) {
      setHoverWallInfo(null);
    }

    if (!drag) return;

    if (drag.mode === 'pan') {
      setPan({
        x: drag.startPanX + (e.clientX - drag.startClientX),
        y: drag.startPanY + (e.clientY - drag.startClientY),
      });
      return;
    }

    if (drag.mode === 'move-room') {
      const dx = world.x - drag.startWorldX;
      const dz = world.z - drag.startWorldZ;
      let nextX = snap(drag.origX + dx);
      let nextZ = snap(drag.origZ + dz);

      // Magnetic snap to other rooms' edges within 0.22m
      const moving = rooms.find((r) => r.id === drag.roomId);
      if (moving) {
        const snapThresh = 0.22;
        for (const other of rooms) {
          if (other.id === moving.id) continue;
          const xTargets = [
            other.x,
            other.x + other.width,
            other.x - moving.width,
            other.x + other.width - moving.width,
          ];
          for (const tx of xTargets) {
            if (Math.abs(nextX - tx) < snapThresh) {
              nextX = Math.round(tx * 100) / 100;
              break;
            }
          }
          const zTargets = [
            other.z,
            other.z + other.depth,
            other.z - moving.depth,
            other.z + other.depth - moving.depth,
          ];
          for (const tz of zTargets) {
            if (Math.abs(nextZ - tz) < snapThresh) {
              nextZ = Math.round(tz * 100) / 100;
              break;
            }
          }
        }
      }

      onUpdateRoom(drag.roomId, { x: nextX, z: nextZ });
      return;
    }

    if (drag.mode === 'resize-room') {
      const dx = world.x - drag.startWorldX;
      const dz = world.z - drag.startWorldZ;
      const minSize = 1.2;
      const o = drag.orig;
      const patch: Partial<Room> = {};

      if (drag.handle === 'e' || drag.handle === 'se') {
        patch.width = Math.max(minSize, snap(o.width + dx));
      }
      if (drag.handle === 's' || drag.handle === 'se') {
        patch.depth = Math.max(minSize, snap(o.depth + dz));
      }
      if (drag.handle === 'w') {
        const newX = Math.min(o.x + o.width - minSize, snap(o.x + dx));
        patch.x = newX;
        patch.width = Math.round((o.x + o.width - newX) * 100) / 100;
      }
      if (drag.handle === 'n') {
        const newZ = Math.min(o.z + o.depth - minSize, snap(o.z + dz));
        patch.z = newZ;
        patch.depth = Math.round((o.z + o.depth - newZ) * 100) / 100;
      }
      onUpdateRoom(drag.roomId, patch);
      return;
    }

    if (drag.mode === 'move-opening') {
      const hit = findNearestWall(walls, world.x, world.z, 0.8);
      if (hit) {
        const w = hit.wall;
        const opening = openings.find((o) => o.id === drag.openingId);
        const halfW = (opening?.width ?? 0.9) / 2;
        let px = hit.projX;
        let pz = hit.projZ;
        if (w.orientation === 'horizontal') {
          px = Math.max(w.x1 + halfW, Math.min(w.x2 - halfW, snap(px)));
          pz = w.z1;
        } else {
          px = w.x1;
          pz = Math.max(w.z1 + halfW, Math.min(w.z2 - halfW, snap(pz)));
        }
        onUpdateOpening(drag.openingId, {
          x: Math.round(px * 100) / 100,
          z: Math.round(pz * 100) / 100,
          orientation: w.orientation,
          wallId: w.id,
          isAuto: false,
        });
      }
    }
  };

  const handlePointerUp = () => {
    setDrag(null);
  };

  // Compute plan bounding center for sun ray indicator
  const planCenter = useMemo(() => {
    if (rooms.length === 0) return { x: 4, z: 4 };
    let minX = Infinity,
      minZ = Infinity,
      maxX = -Infinity,
      maxZ = -Infinity;
    for (const r of rooms) {
      minX = Math.min(minX, r.x);
      minZ = Math.min(minZ, r.z);
      maxX = Math.max(maxX, r.x + r.width);
      maxZ = Math.max(maxZ, r.z + r.depth);
    }
    return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, radius: Math.hypot(maxX - minX, maxZ - minZ) / 2 };
  }, [rooms]);

  const renderDoorSymbol = (o: Opening, isSelected: boolean, hasError: boolean) => {
    const w = o.width;
    const isHoriz = o.orientation === 'horizontal';
    const swing = o.swingDir ?? 1;
    const hinge = o.hingeSide ?? 'start';
    const strokeColor = hasError
      ? '#dc2626'
      : isSelected
      ? '#d97706'
      : o.doorType === 'entry'
      ? '#ea580c'
      : o.doorType === 'balcony'
      ? '#0d9488'
      : o.doorType === 'wet'
      ? '#0284c7'
      : '#1e293b';

    if (o.doorType === 'opening') {
      // Open passage (no door leaf)
      return (
        <g key={o.id}>
          {isHoriz ? (
            <>
              <line
                x1={o.x - w / 2}
                y1={o.z}
                x2={o.x + w / 2}
                y2={o.z}
                stroke="#f8fafc"
                strokeWidth={0.22}
              />
              <line
                x1={o.x - w / 2}
                y1={o.z - 0.08}
                x2={o.x + w / 2}
                y2={o.z - 0.08}
                stroke={strokeColor}
                strokeWidth={0.03}
                strokeDasharray="0.12 0.08"
              />
              <line
                x1={o.x - w / 2}
                y1={o.z + 0.08}
                x2={o.x + w / 2}
                y2={o.z + 0.08}
                stroke={strokeColor}
                strokeWidth={0.03}
                strokeDasharray="0.12 0.08"
              />
            </>
          ) : (
            <>
              <line
                x1={o.x}
                y1={o.z - w / 2}
                x2={o.x}
                y2={o.z + w / 2}
                stroke="#f8fafc"
                strokeWidth={0.22}
              />
              <line
                x1={o.x - 0.08}
                y1={o.z - w / 2}
                x2={o.x - 0.08}
                y2={o.z + w / 2}
                stroke={strokeColor}
                strokeWidth={0.03}
                strokeDasharray="0.12 0.08"
              />
              <line
                x1={o.x + 0.08}
                y1={o.z - w / 2}
                x2={o.x + 0.08}
                y2={o.z + w / 2}
                stroke={strokeColor}
                strokeWidth={0.03}
                strokeDasharray="0.12 0.08"
              />
            </>
          )}
        </g>
      );
    }

    // Standard hinged door with 90° swing arc
    let hx: number, hz: number, lx: number, lz: number, ax: number, az: number, sweepFlag: number;
    if (isHoriz) {
      hx = hinge === 'start' ? o.x - w / 2 : o.x + w / 2;
      hz = o.z;
      lx = hx;
      lz = hz + swing * w;
      ax = hinge === 'start' ? o.x + w / 2 : o.x - w / 2;
      az = o.z;
      sweepFlag = (hinge === 'start' ? 1 : 0) ^ (swing === 1 ? 0 : 1);
    } else {
      hx = o.x;
      hz = hinge === 'start' ? o.z - w / 2 : o.z + w / 2;
      lx = hx + swing * w;
      lz = hz;
      ax = o.x;
      az = hinge === 'start' ? o.z + w / 2 : o.z - w / 2;
      sweepFlag = (hinge === 'start' ? 0 : 1) ^ (swing === 1 ? 0 : 1);
    }

    return (
      <g key={o.id}>
        {/* Mask wall behind door */}
        <line
          x1={isHoriz ? o.x - w / 2 : o.x}
          y1={isHoriz ? o.z : o.z - w / 2}
          x2={isHoriz ? o.x + w / 2 : o.x}
          y2={isHoriz ? o.z : o.z + w / 2}
          stroke="#f8fafc"
          strokeWidth={0.23}
        />
        {/* Door leaf */}
        <line
          x1={hx}
          y1={hz}
          x2={lx}
          y2={lz}
          stroke={strokeColor}
          strokeWidth={0.065}
          strokeLinecap="round"
        />
        {/* 90-degree swing arc */}
        <path
          d={`M ${lx} ${lz} A ${w} ${w} 0 0 ${sweepFlag} ${ax} ${az}`}
          fill="none"
          stroke={strokeColor}
          strokeWidth={0.03}
          strokeDasharray="0.1 0.07"
          opacity={0.85}
        />
        {/* Hinge dot */}
        <circle cx={hx} cy={hz} r={0.055} fill={strokeColor} />
      </g>
    );
  };

  const renderWindowSymbol = (o: Opening, isSelected: boolean, hasError: boolean) => {
    const w = o.width;
    const isHoriz = o.orientation === 'horizontal';
    const color = hasError ? '#dc2626' : isSelected ? '#d97706' : '#0284c7';

    return (
      <g key={o.id}>
        <line
          x1={isHoriz ? o.x - w / 2 : o.x}
          y1={isHoriz ? o.z : o.z - w / 2}
          x2={isHoriz ? o.x + w / 2 : o.x}
          y2={isHoriz ? o.z : o.z + w / 2}
          stroke="#e0f2fe"
          strokeWidth={0.22}
        />
        <line
          x1={isHoriz ? o.x - w / 2 : o.x}
          y1={isHoriz ? o.z : o.z - w / 2}
          x2={isHoriz ? o.x + w / 2 : o.x}
          y2={isHoriz ? o.z : o.z + w / 2}
          stroke={color}
          strokeWidth={0.08}
        />
        {/* Center glazing line */}
        <line
          x1={isHoriz ? o.x - w / 2 : o.x}
          y1={isHoriz ? o.z : o.z - w / 2}
          x2={isHoriz ? o.x + w / 2 : o.x}
          y2={isHoriz ? o.z : o.z + w / 2}
          stroke="#ffffff"
          strokeWidth={0.025}
        />
      </g>
    );
  };

  return (
    <div ref={containerRef} className="relative w-full h-full bg-slate-50 overflow-hidden select-none">
      {/* Floating Top-Left 2D Tool Strip */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-1.5 shadow-md">
        <button
          onClick={() => setTool('select')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            tool === 'select'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Oda, kapı veya pencere seç / sürükle"
        >
          <MousePointer2 className="w-3.5 h-3.5" />
          Seç / Taşı
        </button>
        <button
          onClick={() => setTool(tool === 'add-door' ? 'select' : 'add-door')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            tool === 'add-door'
              ? 'bg-emerald-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Bir duvara tıklayarak manuel kapı ekle"
        >
          <DoorOpen className="w-3.5 h-3.5" />
          Kapı Ekle
        </button>
        <button
          onClick={() => setTool(tool === 'add-window' ? 'select' : 'add-window')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            tool === 'add-window'
              ? 'bg-sky-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Bir dış duvara tıklayarak manuel pencere ekle"
        >
          <PanelTop className="w-3.5 h-3.5" />
          Pencere Ekle
        </button>

        <div className="w-px h-5 bg-slate-200 mx-0.5" />

        <button
          onClick={onToggleHeatmap}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            showHeatmap
              ? 'bg-orange-100 text-orange-800 border border-orange-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="2D Gün ışığı ısı haritasını aç/kapat"
        >
          <Flame className="w-3.5 h-3.5" />
          Isı Haritası
        </button>
      </div>

      {/* Placement Hint Banner */}
      {tool !== 'select' && (
        <div className="absolute top-16 left-3 z-10 bg-white/95 border border-amber-300 text-amber-800 text-xs font-medium px-3 py-1.5 rounded-lg shadow-md">
          {tool === 'add-door'
            ? 'Kapı yerleştirmek için bir duvarın üzerine tıklayın (ESC: iptal)'
            : 'Pencere yerleştirmek için bir dış cephe duvarına tıklayın'}
        </div>
      )}

      {/* Floating Bottom-Left Zoom Controls */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-1 shadow-md">
        <button
          onClick={() => setScale((s) => Math.min(140, s * 1.15))}
          className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100"
          title="Yakınlaştır"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => setScale((s) => Math.max(20, s * 0.85))}
          className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100"
          title="Uzaklaştır"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={fitView}
          className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-100"
          title="Planı Ekrana Sığdır"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        <span className="px-2 text-[11px] font-mono text-slate-500">
          1m = {Math.round(scale)}px
        </span>
      </div>

      {/* Compass Rose Overlay (Top-Right) */}
      <div className="absolute top-3 right-3 z-10 flex flex-col items-center bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-2.5 shadow-md">
        <div
          className="relative w-12 h-12 rounded-full border border-slate-300 flex items-center justify-center bg-slate-50"
          style={{ transform: `rotate(${sunSettings.northAngle}deg)` }}
        >
          <span className="absolute -top-1 text-[10px] font-bold text-rose-600">K</span>
          <span className="absolute -bottom-1 text-[9px] text-slate-500">G</span>
          <span className="absolute right-1 text-[9px] text-slate-500">D</span>
          <span className="absolute left-1 text-[9px] text-slate-500">B</span>
          <Compass className="w-5 h-5 text-slate-600" />
        </div>
        <span className="mt-1 text-[10px] font-mono text-slate-600">
          Kuzey {sunSettings.northAngle}°
        </span>
      </div>

      {/* Heatmap Legend */}
      {showHeatmap && (
        <div className="absolute bottom-3 right-3 z-10 bg-white/95 backdrop-blur border border-slate-200 rounded-xl px-3 py-2 shadow-md">
          <div className="text-[10px] text-slate-700 font-semibold mb-1">Gün Işığı (Lux)</div>
          <div
            className="w-36 h-2.5 rounded-full"
            style={{
              background:
                'linear-gradient(90deg, rgba(30,58,138,0.9), rgba(38,158,208,0.9), rgba(218,213,68,0.95), rgba(255,243,110,1))',
            }}
          />
          <div className="flex justify-between text-[9px] font-mono text-slate-500 mt-0.5">
            <span>0</span>
            <span>400</span>
            <span>900</span>
            <span>1500+</span>
          </div>
        </div>
      )}

      {/* Main SVG Architectural Canvas */}
      <svg
        ref={svgRef}
        className={`w-full h-full ${
          tool !== 'select'
            ? 'cursor-crosshair'
            : drag?.mode === 'pan'
            ? 'cursor-grabbing'
            : 'cursor-default'
        }`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDownBackground}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <defs>
          {/* Architectural 0.5m / 1m grid pattern */}
          <pattern
            id="grid-minor"
            width={scale * 0.5}
            height={scale * 0.5}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${pan.x} ${pan.y})`}
          >
            <path
              d={`M ${scale * 0.5} 0 L 0 0 0 ${scale * 0.5}`}
              fill="none"
              stroke="rgba(15, 23, 42, 0.055)"
              strokeWidth="1"
            />
          </pattern>
          <pattern
            id="grid-major"
            width={scale}
            height={scale}
            patternUnits="userSpaceOnUse"
            patternTransform={`translate(${pan.x} ${pan.y})`}
          >
            <rect width={scale} height={scale} fill="url(#grid-minor)" />
            <path
              d={`M ${scale} 0 L 0 0 0 ${scale}`}
              fill="none"
              stroke="rgba(15, 23, 42, 0.13)"
              strokeWidth="1"
            />
          </pattern>
        </defs>

        {/* Infinite Grid Background */}
        <rect width="100%" height="100%" fill="#f8fafc" />
        <rect width="100%" height="100%" fill="url(#grid-major)" />

        {/* World Space Group (units = meters) */}
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${scale})`}>
          {/* 1. Room Fills */}
          {rooms.map((room) => {
            const meta = ROOM_TYPE_META[room.type];
            const isSel = selectedKind === 'room' && selectedId === room.id;
            const hasErr = errorIds.errs.has(room.id);
            const hasWarn = errorIds.warns.has(room.id);
            return (
              <g key={room.id}>
                <rect
                  x={room.x}
                  y={room.z}
                  width={room.width}
                  height={room.depth}
                  fill={hasErr ? 'rgba(239, 68, 68, 0.24)' : meta.color2D}
                  stroke={
                    hasErr
                      ? '#ef4444'
                      : isSel
                      ? '#fbbf24'
                      : hasWarn
                      ? '#f97316'
                      : meta.stroke2D
                  }
                  strokeWidth={isSel || hasErr ? 0.06 : 0.025}
                  className={tool === 'select' ? 'cursor-move' : 'cursor-crosshair'}
                  onPointerDown={(e) => {
                    if (tool !== 'select') return;
                    e.stopPropagation();
                    onSelect(room.id, 'room');
                    const w = clientToWorld(e.clientX, e.clientY);
                    setDrag({
                      mode: 'move-room',
                      roomId: room.id,
                      startWorldX: w.x,
                      startWorldZ: w.z,
                      origX: room.x,
                      origZ: room.z,
                    });
                  }}
                />
              </g>
            );
          })}

          {/* 2. Optional Daylight Heatmap Overlay */}
          {showHeatmap &&
            heatmap.map((cell, idx) => (
              <rect
                key={idx}
                x={cell.x}
                y={cell.z}
                width={cell.size + 0.01}
                height={cell.size + 0.01}
                fill={heatmapColor(cell.normalized, 0.58)}
                pointerEvents="none"
              />
            ))}

          {/* 3. Wall Segments */}
          {walls.map((w) => (
            <line
              key={w.id}
              x1={w.x1}
              y1={w.z1}
              x2={w.x2}
              y2={w.z2}
              stroke={
                w.isBalconyRailing
                  ? '#0d9488'
                  : w.isExterior
                  ? '#1e293b'
                  : '#475569'
              }
              strokeWidth={w.isBalconyRailing ? 0.07 : w.isExterior ? 0.19 : 0.12}
              strokeDasharray={w.isBalconyRailing ? '0.18 0.12' : undefined}
              strokeLinecap="square"
              pointerEvents="none"
            />
          ))}

          {/* 4. Doors & Windows */}
          {openings.map((o) => {
            const isSel = selectedKind === 'opening' && selectedId === o.id;
            const hasErr = errorIds.errs.has(o.id);
            const isHoriz = o.orientation === 'horizontal';
            return (
              <g
                key={o.id}
                className={tool === 'select' ? 'cursor-grab' : ''}
                onPointerDown={(e) => {
                  if (tool !== 'select') return;
                  e.stopPropagation();
                  onSelect(o.id, 'opening');
                  setDrag({ mode: 'move-opening', openingId: o.id });
                }}
              >
                {o.kind === 'door'
                  ? renderDoorSymbol(o, isSel, hasErr)
                  : renderWindowSymbol(o, isSel, hasErr)}

                {/* Invisible wider hit target for easy dragging */}
                <line
                  x1={isHoriz ? o.x - o.width / 2 : o.x}
                  y1={isHoriz ? o.z : o.z - o.width / 2}
                  x2={isHoriz ? o.x + o.width / 2 : o.x}
                  y2={isHoriz ? o.z : o.z + o.width / 2}
                  stroke="transparent"
                  strokeWidth={0.45}
                />

                {/* Error pulse ring */}
                {hasErr && (
                  <circle
                    cx={o.x}
                    cy={o.z}
                    r={0.28}
                    fill="none"
                    stroke="#ef4444"
                    strokeWidth={0.05}
                    strokeDasharray="0.08 0.06"
                  />
                )}
              </g>
            );
          })}

          {/* 5. Hover preview for manual Add Door / Add Window */}
          {hoverWallInfo && (
            <circle
              cx={hoverWallInfo.x}
              cy={hoverWallInfo.z}
              r={0.24}
              fill={tool === 'add-door' ? 'rgba(16,185,129,0.4)' : 'rgba(56,189,248,0.4)'}
              stroke={tool === 'add-door' ? '#10b981' : '#38bdf8'}
              strokeWidth={0.06}
              pointerEvents="none"
            />
          )}

          {/* 6. Room Labels & Dimensions */}
          {rooms.map((room) => {
            const cx = room.x + room.width / 2;
            const cz = room.z + room.depth / 2;
            const area = (room.width * room.depth).toFixed(1);
            const isSmall = room.width < 2.2 || room.depth < 1.6;
            return (
              <g key={`lbl_${room.id}`} pointerEvents="none">
                <text
                  x={cx}
                  y={cz - (isSmall ? 0.06 : 0.14)}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize={isSmall ? 0.24 : 0.3}
                  fontWeight={700}
                  style={{ textShadow: '0 1px 3px rgba(255,255,255,0.95)' }}
                >
                  {room.name}
                </text>
                <text
                  x={cx}
                  y={cz + (isSmall ? 0.22 : 0.24)}
                  textAnchor="middle"
                  fill="#475569"
                  fontSize={isSmall ? 0.19 : 0.22}
                  fontFamily="monospace"
                  fontWeight={600}
                >
                  {area} m² ({room.width.toFixed(1)}×{room.depth.toFixed(1)}m)
                </text>
              </g>
            );
          })}

          {/* 7. Resize Handles for Selected Room */}
          {selectedKind === 'room' &&
            selectedId &&
            tool === 'select' &&
            (() => {
              const room = rooms.find((r) => r.id === selectedId);
              if (!room) return null;
              const handles: {
                id: 'e' | 's' | 'w' | 'n' | 'se';
                x: number;
                y: number;
                cursor: string;
              }[] = [
                { id: 'e', x: room.x + room.width, y: room.z + room.depth / 2, cursor: 'ew-resize' },
                { id: 'w', x: room.x, y: room.z + room.depth / 2, cursor: 'ew-resize' },
                { id: 's', x: room.x + room.width / 2, y: room.z + room.depth, cursor: 'ns-resize' },
                { id: 'n', x: room.x + room.width / 2, y: room.z, cursor: 'ns-resize' },
                {
                  id: 'se',
                  x: room.x + room.width,
                  y: room.z + room.depth,
                  cursor: 'nwse-resize',
                },
              ];
              return (
                <g>
                  {handles.map((h) => (
                    <rect
                      key={h.id}
                      x={h.x - 0.14}
                      y={h.y - 0.14}
                      width={0.28}
                      height={0.28}
                      rx={0.05}
                      fill="#fbbf24"
                      stroke="#0f172a"
                      strokeWidth={0.04}
                      style={{ cursor: h.cursor }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const w = clientToWorld(e.clientX, e.clientY);
                        setDrag({
                          mode: 'resize-room',
                          roomId: room.id,
                          handle: h.id,
                          startWorldX: w.x,
                          startWorldZ: w.z,
                          orig: { ...room },
                        });
                      }}
                    />
                  ))}
                </g>
              );
            })()}

          {/* 8. Solar Direction Ray Indicator in World Space */}
          {solar.isDaytime && rooms.length > 0 && (() => {
            const dist = (planCenter.radius ?? 6) + 1.8;
            const horizLen = Math.max(0.01, Math.hypot(solar.dirX, solar.dirZ));
            const ux = solar.dirX / horizLen;
            const uz = solar.dirZ / horizLen;
            const sunX = planCenter.x + ux * dist;
            const sunZ = planCenter.z + uz * dist;
            const tipX = planCenter.x + ux * (dist - 1.25);
            const tipZ = planCenter.z + uz * (dist - 1.25);
            return (
              <g pointerEvents="none">
                <line
                  x1={sunX}
                  y1={sunZ}
                  x2={tipX}
                  y2={tipZ}
                  stroke={solar.sunColor}
                  strokeWidth={0.08}
                  strokeDasharray="0.16 0.1"
                />
                <circle
                  cx={sunX}
                  cy={sunZ}
                  r={0.38}
                  fill={solar.sunColor}
                  stroke="#f59e0b"
                  strokeWidth={0.07}
                />
                <circle cx={tipX} cy={tipZ} r={0.12} fill={solar.sunColor} />
              </g>
            );
          })()}
        </g>
      </svg>
    </div>
  );
};
