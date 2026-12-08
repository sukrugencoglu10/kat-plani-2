import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppMode,
  CameraMode3D,
  FloorPlanData,
  Opening,
  ROOM_TYPE_META,
  Room,
  RoomType,
  SunSettings,
  WallSegment,
} from './types/floorPlan';
import { PRESET_BUILDERS, createModern2Plus1Preset } from './data/presets';
import { solveWalls } from './engine/wallSolver';
import { generateAutoOpenings, validateFloorPlan } from './engine/autoLayout';
import {
  computeDaylightHeatmap,
  computeRoomDaylightReports,
  computeSolarPosition,
} from './engine/daylightEngine';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { Editor2D } from './components/Editor2D';
import { Viewer3D } from './components/Viewer3D';
import { RightPanel } from './components/RightPanel';

interface PlanSnapshot {
  rooms: Room[];
  openings: Opening[];
}

const MAX_HISTORY = 50;

export function App() {
  const initialPlan = useMemo(() => createModern2Plus1Preset(), []);

  const [planName, setPlanName] = useState(initialPlan.name);
  const [rooms, setRooms] = useState<Room[]>(initialPlan.rooms);
  const [openings, setOpenings] = useState<Opening[]>(initialPlan.openings);
  const [sunSettings, setSunSettings] = useState<SunSettings>(initialPlan.sun);

  const [past, setPast] = useState<PlanSnapshot[]>([]);
  const [future, setFuture] = useState<PlanSnapshot[]>([]);
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;
  const openingsRef = useRef(openings);
  openingsRef.current = openings;
  const lastContinuousEditRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  const [mode, setMode] = useState<AppMode>('2d');
  const [cameraMode, setCameraMode] = useState<CameraMode3D>('orbit');
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(initialPlan.rooms[0]?.id ?? null);
  const [selectedKind, setSelectedKind] = useState<'room' | 'opening' | null>(
    initialPlan.rooms[0] ? 'room' : null
  );
  const [toast, setToast] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const canvas3DRef = useRef<HTMLCanvasElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  }, []);

  const pushHistory = useCallback(() => {
    const snap: PlanSnapshot = {
      rooms: roomsRef.current.map((r) => ({ ...r })),
      openings: openingsRef.current.map((o) => ({ ...o })),
    };
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), snap]);
    setFuture([]);
  }, []);

  const pushHistoryDebounced = useCallback(
    (targetId: string) => {
      const now = Date.now();
      const last = lastContinuousEditRef.current;
      if (last.id !== targetId || now - last.time > 450) {
        pushHistory();
      }
      lastContinuousEditRef.current = { id: targetId, time: now };
    },
    [pushHistory]
  );

  const handleUndo = useCallback(() => {
    setPast((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      const currentSnap: PlanSnapshot = {
        rooms: roomsRef.current.map((r) => ({ ...r })),
        openings: openingsRef.current.map((o) => ({ ...o })),
      };
      setFuture((f) => [currentSnap, ...f.slice(0, MAX_HISTORY - 1)]);
      setRooms(previous.rooms);
      setOpenings(previous.openings);
      lastContinuousEditRef.current = { id: '', time: 0 };
      showToast('Geri alındı (Ctrl+Z)');
      return prev.slice(0, -1);
    });
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[0];
      const currentSnap: PlanSnapshot = {
        rooms: roomsRef.current.map((r) => ({ ...r })),
        openings: openingsRef.current.map((o) => ({ ...o })),
      };
      setPast((p) => [...p.slice(-(MAX_HISTORY - 1)), currentSnap]);
      setRooms(next.rooms);
      setOpenings(next.openings);
      lastContinuousEditRef.current = { id: '', time: 0 };
      showToast('Yinelendi (Ctrl+Y)');
      return prev.slice(1);
    });
  }, [showToast]);

  // Global keyboard shortcuts: Ctrl+Z (Undo) and Ctrl+Y / Ctrl+Shift+Z (Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const active = document.activeElement;
      const isTextField =
        active instanceof HTMLInputElement &&
        (active.type === 'text' || active.type === 'number');
      if (isTextField || active instanceof HTMLTextAreaElement) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Derived architectural walls
  const walls = useMemo(() => solveWalls(rooms), [rooms]);

  // Derived validation issues
  const issues = useMemo(
    () => validateFloorPlan(rooms, walls, openings),
    [rooms, walls, openings]
  );

  // Derived solar position
  const solar = useMemo(() => computeSolarPosition(sunSettings), [sunSettings]);

  // Derived daylight reports per room
  const reports = useMemo(
    () => computeRoomDaylightReports(rooms, walls, openings, sunSettings),
    [rooms, walls, openings, sunSettings]
  );

  // Derived spatial daylight heatmap (computed when visible or in daylight mode)
  const heatmap = useMemo(() => {
    if (!showHeatmap && mode !== 'daylight') return [];
    return computeDaylightHeatmap(rooms, walls, openings, sunSettings, 0.5);
  }, [rooms, walls, openings, sunSettings, showHeatmap, mode]);

  const totalArea = useMemo(
    () => rooms.reduce((sum, r) => sum + r.width * r.depth, 0),
    [rooms]
  );

  // Time-lapse sun animation
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setSunSettings((prev) => {
        const next = prev.hour + 0.15;
        return { ...prev, hour: next > 20 ? 6 : Math.round(next * 100) / 100 };
      });
    }, 90);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const handleChangeMode = (nextMode: AppMode) => {
    setMode(nextMode);
    if (nextMode === 'daylight') {
      setShowHeatmap(true);
      setCameraMode('orbit');
    }
  };

  const handleLoadPreset = (presetId: string) => {
    const found = PRESET_BUILDERS.find((p) => p.id === presetId);
    if (!found) return;
    pushHistory();
    const data = found.create();
    setPlanName(data.name);
    setRooms(data.rooms);
    setOpenings(data.openings);
    setSunSettings(data.sun);
    setSelectedId(data.rooms[0]?.id ?? null);
    setSelectedKind(data.rooms[0] ? 'room' : null);
    showToast(`"${data.name}" yüklendi`);
  };

  const handleAutoLayout = () => {
    pushHistory();
    const freshWalls = solveWalls(rooms);
    const nextOpenings = generateAutoOpenings(rooms, freshWalls, openings, false);
    setOpenings(nextOpenings);
    showToast('Kapı ve pencereler mimari kurallara göre otomatik yerleştirildi');
  };

  const handleAddRoom = (type: RoomType) => {
    pushHistory();
    const meta = ROOM_TYPE_META[type];
    const countOfType = rooms.filter((r) => r.type === type).length;
    const name = countOfType === 0 ? meta.label : `${meta.label} ${countOfType + 1}`;

    // Place snapped to the right side of the bounding box
    let maxX = 0;
    let alignZ = 0;
    if (rooms.length > 0) {
      maxX = Math.max(...rooms.map((r) => r.x + r.width));
      const rightmost = rooms.reduce((a, b) => (a.x + a.width >= b.x + b.width ? a : b));
      alignZ = rightmost.z;
    }

    const newRoom: Room = {
      id: `room_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name,
      type,
      x: Math.round(maxX * 10) / 10,
      z: Math.round(alignZ * 10) / 10,
      width: meta.defaultWidth,
      depth: meta.defaultDepth,
      height: meta.defaultHeight,
    };

    const nextRooms = [...rooms, newRoom];
    const nextWalls = solveWalls(nextRooms);
    const nextOpenings = generateAutoOpenings(nextRooms, nextWalls, openings, true);

    setRooms(nextRooms);
    setOpenings(nextOpenings);
    setSelectedId(newRoom.id);
    setSelectedKind('room');
    showToast(`"${newRoom.name}" eklendi ve otomatik geçişler güncellendi`);
  };

  const handleUpdateRoom = useCallback(
    (id: string, patch: Partial<Room>) => {
      pushHistoryDebounced(`room_${id}`);
      setRooms((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    },
    [pushHistoryDebounced]
  );

  const handleDeleteRoom = (id: string) => {
    pushHistory();
    const nextRooms = rooms.filter((r) => r.id !== id);
    const nextWalls = solveWalls(nextRooms);
    const nextOpenings = generateAutoOpenings(nextRooms, nextWalls, openings, true);
    setRooms(nextRooms);
    setOpenings(nextOpenings);
    if (selectedId === id) {
      setSelectedId(null);
      setSelectedKind(null);
    }
  };

  const handleUpdateOpening = useCallback(
    (id: string, patch: Partial<Opening>) => {
      pushHistoryDebounced(`opening_${id}`);
      setOpenings((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    },
    [pushHistoryDebounced]
  );

  const handleDeleteOpening = (id: string) => {
    pushHistory();
    setOpenings((prev) => prev.filter((o) => o.id !== id));
    if (selectedId === id) {
      setSelectedId(null);
      setSelectedKind(null);
    }
  };

  const handleAddOpeningOnWall = (
    wall: WallSegment,
    x: number,
    z: number,
    kind: 'door' | 'window'
  ) => {
    pushHistory();
    const newOpening: Opening =
      kind === 'door'
        ? {
            id: `door_m_${Date.now()}`,
            kind: 'door',
            x,
            z,
            orientation: wall.orientation,
            width: Math.min(0.9, Math.max(0.65, wall.length - 0.3)),
            height: 2.1,
            sillHeight: 0,
            wallId: wall.id,
            doorType: wall.isExterior ? 'entry' : 'interior',
            swingDir: 1,
            hingeSide: 'start',
            isAuto: false,
          }
        : {
            id: `win_m_${Date.now()}`,
            kind: 'window',
            x,
            z,
            orientation: wall.orientation,
            width: Math.min(1.5, Math.max(0.6, wall.length - 0.3)),
            height: 1.4,
            sillHeight: 0.85,
            wallId: wall.id,
            windowType: 'standard',
            isAuto: false,
          };

    setOpenings((prev) => [...prev, newOpening]);
    setSelectedId(newOpening.id);
    setSelectedKind('opening');
    showToast(kind === 'door' ? 'Manuel kapı eklendi' : 'Manuel pencere eklendi');
  };

  // JSON Export
  const handleExportJSON = () => {
    const payload: FloorPlanData = {
      name: planName,
      rooms,
      openings,
      sun: sunSettings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kat-plani-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Plan JSON olarak indirildi');
  };

  // JSON Import
  const handleImportJSON = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as FloorPlanData;
        if (!Array.isArray(parsed.rooms)) throw new Error('Geçersiz format');
        setPlanName(parsed.name || 'Yüklenen Plan');
        setRooms(parsed.rooms);
        setOpenings(Array.isArray(parsed.openings) ? parsed.openings : []);
        if (parsed.sun) setSunSettings(parsed.sun);
        setSelectedId(parsed.rooms[0]?.id ?? null);
        setSelectedKind(parsed.rooms[0] ? 'room' : null);
        showToast('JSON kat planı başarıyla yüklendi');
      } catch {
        showToast('JSON dosyası okunamadı — geçersiz plan formatı');
      }
    };
    reader.readAsText(file);
  };

  // PNG Export (2D SVG or 3D Canvas)
  const handleExportPNG = () => {
    if (mode === '2d' && svgRef.current) {
      const svgEl = svgRef.current;
      const serializer = new XMLSerializer();
      const svgStr = serializer.serializeToString(svgEl);
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = svgEl.clientWidth * 2 || 1600;
        canvas.height = svgEl.clientHeight * 2 || 1000;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const a = document.createElement('a');
          a.download = `kat-plani-2d-${Date.now()}.png`;
          a.href = canvas.toDataURL('image/png');
          a.click();
        }
        URL.revokeObjectURL(url);
        showToast('2D plan PNG olarak indirildi');
      };
      img.src = url;
    } else if (canvas3DRef.current) {
      const a = document.createElement('a');
      a.download = `kat-plani-3d-${Date.now()}.png`;
      a.href = canvas3DRef.current.toDataURL('image/png');
      a.click();
      showToast('3B görünüm PNG olarak indirildi');
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-50 text-slate-900 overflow-hidden">
      <TopBar
        mode={mode}
        onChangeMode={handleChangeMode}
        onLoadPreset={handleLoadPreset}
        onAutoLayout={handleAutoLayout}
        onExportJSON={handleExportJSON}
        onImportJSON={handleImportJSON}
        onExportPNG={handleExportPNG}
        onUndo={handleUndo}
        onRedo={handleRedo}
        canUndo={past.length > 0}
        canRedo={future.length > 0}
        totalArea={totalArea}
        roomCount={rooms.length}
        issueCount={issues.length}
      />

      <main className="flex-1 flex min-h-0 overflow-hidden relative">
        <LeftSidebar
          rooms={rooms}
          openings={openings}
          issues={issues}
          selectedId={selectedId}
          selectedKind={selectedKind}
          onSelect={(id, kind) => {
            setSelectedId(id);
            setSelectedKind(kind);
          }}
          onAddRoom={handleAddRoom}
          onUpdateRoom={handleUpdateRoom}
          onDeleteRoom={handleDeleteRoom}
          onUpdateOpening={handleUpdateOpening}
          onDeleteOpening={handleDeleteOpening}
        />

        {/* Center Viewport */}
        <div className="flex-1 relative min-w-0 min-h-0">
          {mode === '2d' ? (
            <Editor2D
              rooms={rooms}
              walls={walls}
              openings={openings}
              issues={issues}
              sunSettings={sunSettings}
              solar={solar}
              heatmap={heatmap}
              showHeatmap={showHeatmap}
              onToggleHeatmap={() => setShowHeatmap((v) => !v)}
              selectedId={selectedId}
              selectedKind={selectedKind}
              onSelect={(id, kind) => {
                setSelectedId(id);
                setSelectedKind(kind);
              }}
              onUpdateRoom={handleUpdateRoom}
              onUpdateOpening={handleUpdateOpening}
              onAddOpeningOnWall={handleAddOpeningOnWall}
              svgRef={svgRef}
            />
          ) : (
            <Viewer3D
              rooms={rooms}
              walls={walls}
              openings={openings}
              sunSettings={sunSettings}
              solar={solar}
              heatmap={heatmap}
              reports={reports}
              showHeatmap={showHeatmap}
              onToggleHeatmap={() => setShowHeatmap((v) => !v)}
              cameraMode={cameraMode}
              onChangeCameraMode={setCameraMode}
              isDaylightFocus={mode === 'daylight'}
              canvasRef={canvas3DRef}
            />
          )}
        </div>

        <RightPanel
          sunSettings={sunSettings}
          onChangeSun={(patch) => setSunSettings((prev) => ({ ...prev, ...patch }))}
          solar={solar}
          reports={reports}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSelectRoom={(roomId) => {
            setSelectedId(roomId);
            setSelectedKind('room');
          }}
        />

        {/* Toast Notification */}
        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-white/95 border border-amber-400 text-slate-800 text-xs font-medium px-4 py-2 rounded-xl shadow-lg">
            {toast}
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
