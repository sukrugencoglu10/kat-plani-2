import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Camera,
  Eye,
  Flame,
  Footprints,
  Layers,
  Sun,
  Tag,
} from 'lucide-react';
import {
  CameraMode3D,
  HeatmapCell,
  Opening,
  Room,
  RoomDaylightReport,
  SolarPosition,
  SunSettings,
  WallSegment,
} from '../types/floorPlan';
import {
  CeilingMode,
  WallCollider2D,
  buildFloorPlan3DGroup,
  buildSunbeamsGroup,
  buildWalkColliders,
} from '../engine/geometryBuilder';

interface Viewer3DProps {
  rooms: Room[];
  walls: WallSegment[];
  openings: Opening[];
  sunSettings: SunSettings;
  solar: SolarPosition;
  heatmap: HeatmapCell[];
  reports: RoomDaylightReport[];
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
  cameraMode: CameraMode3D;
  onChangeCameraMode: (mode: CameraMode3D) => void;
  isDaylightFocus?: boolean;
  canvasRef?: React.RefObject<HTMLCanvasElement | null>;
}

interface ProjectedLabel {
  id: string;
  name: string;
  area: number;
  lux?: number;
  x: number;
  y: number;
  visible: boolean;
}

function disposeGroup(group: THREE.Object3D) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
}

export const Viewer3D: React.FC<Viewer3DProps> = ({
  rooms,
  walls,
  openings,
  sunSettings,
  solar,
  heatmap,
  reports,
  showHeatmap,
  onToggleHeatmap,
  cameraMode,
  onChangeCameraMode,
  isDaylightFocus = false,
  canvasRef: externalCanvasRef,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = externalCanvasRef ?? internalCanvasRef;

  const [ceilingMode, setCeilingMode] = useState<CeilingMode>('cutaway');
  const [showLabels, setShowLabels] = useState(true);
  const [showSunbeams, setShowSunbeams] = useState(true);
  const [currentWalkRoom, setCurrentWalkRoom] = useState<Room | null>(null);
  const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);

  // Refs for Three.js objects
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const planGroupRef = useRef<THREE.Group | null>(null);
  const sunbeamGroupRef = useRef<THREE.Group | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const sunOrbRef = useRef<THREE.Mesh | null>(null);
  const groundGridRef = useRef<THREE.GridHelper | null>(null);

  // Walk mode state refs (read inside requestAnimationFrame)
  const cameraModeRef = useRef<CameraMode3D>(cameraMode);
  cameraModeRef.current = cameraMode;
  const walkPosRef = useRef(new THREE.Vector3(2.5, 1.62, 5.5));
  const walkYawRef = useRef(0);
  const walkPitchRef = useRef(-0.04);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const isLookingRef = useRef(false);
  const lastMouseRef = useRef({ x: 0, y: 0 });
  const collidersRef = useRef<WallCollider2D[]>([]);
  const roomsRef = useRef<Room[]>(rooms);
  roomsRef.current = rooms;
  const reportsMapRef = useRef<Map<string, RoomDaylightReport>>(new Map());
  reportsMapRef.current = new Map(reports.map((r) => [r.roomId, r]));
  const showLabelsRef = useRef(showLabels);
  showLabelsRef.current = showLabels;

  // Plan center
  const planBounds = useMemo(() => {
    if (rooms.length === 0) return { cx: 4, cz: 4, span: 10 };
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
    return {
      cx: (minX + maxX) / 2,
      cz: (minZ + maxZ) / 2,
      span: Math.max(maxX - minX, maxZ - minZ, 6),
    };
  }, [rooms]);

  // Update walk colliders whenever geometry changes
  useEffect(() => {
    collidersRef.current = buildWalkColliders(walls, openings);
  }, [walls, openings]);

  // Helper to teleport walk camera into a room
  const teleportToRoom = (room: Room) => {
    walkPosRef.current.set(room.x + room.width / 2, 1.62, room.z + room.depth / 2);
    setCurrentWalkRoom(room);
    if (cameraMode !== 'walk') {
      onChangeCameraMode('walk');
    }
  };

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#e0f2fe');
    scene.fog = new THREE.FogExp2('#e0f2fe', 0.008);
    sceneRef.current = scene;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    const camera = new THREE.PerspectiveCamera(52, width / height, 0.08, 180);
    camera.position.set(planBounds.cx + planBounds.span * 0.85, planBounds.span * 0.9, planBounds.cz + planBounds.span * 0.95);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.minDistance = 2;
    controls.maxDistance = 45;
    controls.target.set(planBounds.cx, 0.8, planBounds.cz);
    controls.update();
    controlsRef.current = controls;

    // Ground plane
    const groundGeo = new THREE.PlaneGeometry(120, 120);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.92,
      metalness: 0.01,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(planBounds.cx, -0.15, planBounds.cz);
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(60, 60, 0x94a3b8, 0xcbd5e1);
    grid.position.set(planBounds.cx, -0.145, planBounds.cz);
    scene.add(grid);
    groundGridRef.current = grid;

    // Lighting
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0xcbd5e1, 0.75);
    scene.add(hemiLight);
    hemiLightRef.current = hemiLight;

    const sunLight = new THREE.DirectionalLight(0xfff7e6, 2.4);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 70;
    const d = 16;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.02;
    scene.add(sunLight);
    scene.add(sunLight.target);
    sunLightRef.current = sunLight;

    // Sun visual orb
    const sunOrb = new THREE.Mesh(
      new THREE.SphereGeometry(0.85, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    scene.add(sunOrb);
    sunOrbRef.current = sunOrb;

    // Keyboard listeners for Walk Mode
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLSelectElement
      ) {
        return;
      }
      keysPressedRef.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current.delete(e.code);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (cameraModeRef.current === 'walk') {
        isLookingRef.current = true;
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (cameraModeRef.current === 'walk' && isLookingRef.current) {
        const dx = e.clientX - lastMouseRef.current.x;
        const dy = e.clientY - lastMouseRef.current.y;
        lastMouseRef.current = { x: e.clientX, y: e.clientY };
        walkYawRef.current -= dx * 0.0045;
        walkPitchRef.current = Math.max(
          -Math.PI / 2.6,
          Math.min(Math.PI / 2.6, walkPitchRef.current - dy * 0.004)
        );
      }
    };
    const onPointerUp = () => {
      isLookingRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    // ResizeObserver
    const ro = new ResizeObserver(() => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(w, h);
      }
    });
    ro.observe(container);

    // Animation loop
    let animId = 0;
    let lastTime = performance.now();
    let labelFrameCounter = 0;

    const collides = (x: number, z: number) => {
      const r = 0.24;
      for (const box of collidersRef.current) {
        if (x + r > box.minX && x - r < box.maxX && z + r > box.minZ && z - r < box.maxZ) {
          return true;
        }
      }
      return false;
    };

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (cameraModeRef.current === 'walk') {
        controls.enabled = false;
        const speed = keysPressedRef.current.has('ShiftLeft') ? 4.8 : 2.9;
        const forward = new THREE.Vector3(-Math.sin(walkYawRef.current), 0, -Math.cos(walkYawRef.current));
        const right = new THREE.Vector3(Math.cos(walkYawRef.current), 0, -Math.sin(walkYawRef.current));

        const move = new THREE.Vector3();
        if (keysPressedRef.current.has('KeyW') || keysPressedRef.current.has('ArrowUp')) move.add(forward);
        if (keysPressedRef.current.has('KeyS') || keysPressedRef.current.has('ArrowDown')) move.sub(forward);
        if (keysPressedRef.current.has('KeyD') || keysPressedRef.current.has('ArrowRight')) move.add(right);
        if (keysPressedRef.current.has('KeyA') || keysPressedRef.current.has('ArrowLeft')) move.sub(right);

        if (move.lengthSq() > 0.0001) {
          move.normalize().multiplyScalar(speed * dt);
          const nextX = walkPosRef.current.x + move.x;
          const nextZ = walkPosRef.current.z + move.z;
          // Separate X and Z collision checks for smooth wall sliding
          if (!collides(nextX, walkPosRef.current.z)) {
            walkPosRef.current.x = nextX;
          }
          if (!collides(walkPosRef.current.x, nextZ)) {
            walkPosRef.current.z = nextZ;
          }
        }

        camera.position.copy(walkPosRef.current);
        const euler = new THREE.Euler(walkPitchRef.current, walkYawRef.current, 0, 'YXZ');
        camera.quaternion.setFromEuler(euler);
      } else {
        controls.enabled = true;
        controls.update();
      }

      renderer.render(scene, camera);

      // Update projected 2D room labels every 3 frames (~20Hz) for crisp performance
      labelFrameCounter++;
      if (labelFrameCounter % 3 === 0) {
        if (cameraModeRef.current === 'walk') {
          const px = walkPosRef.current.x;
          const pz = walkPosRef.current.z;
          const active =
            roomsRef.current.find(
              (r) => px >= r.x && px <= r.x + r.width && pz >= r.z && pz <= r.z + r.depth
            ) ?? null;
          setCurrentWalkRoom((prev) => (prev?.id === active?.id ? prev : active));
        }

        if (showLabelsRef.current) {
          const w = container.clientWidth;
          const h = container.clientHeight;
          const nextLabels: ProjectedLabel[] = roomsRef.current.map((room) => {
            const v = new THREE.Vector3(
              room.x + room.width / 2,
              cameraModeRef.current === 'walk' ? 2.15 : 1.15,
              room.z + room.depth / 2
            );
            v.project(camera);
            const visible = v.z < 1 && v.x >= -1.05 && v.x <= 1.05 && v.y >= -1.05 && v.y <= 1.05;
            const rep = reportsMapRef.current.get(room.id);
            return {
              id: room.id,
              name: room.name,
              area: Math.round(room.width * room.depth * 10) / 10,
              lux: rep?.currentLux,
              x: (v.x * 0.5 + 0.5) * w,
              y: (-v.y * 0.5 + 0.5) * h,
              visible,
            };
          });
          setProjectedLabels(nextLabels);
        }
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When switching into Walk mode, position player inside Entrance/Living room
  useEffect(() => {
    if (cameraMode === 'walk') {
      const startRoom =
        rooms.find((r) => r.type === 'living') ??
        rooms.find((r) => r.type === 'entrance') ??
        rooms[0];
      if (startRoom) {
        walkPosRef.current.set(
          startRoom.x + startRoom.width / 2,
          1.62,
          startRoom.z + startRoom.depth / 2
        );
        walkYawRef.current = 0;
        walkPitchRef.current = -0.04;
        setCurrentWalkRoom(startRoom);
      }
      setCeilingMode('solid');
    } else if (cameraRef.current && controlsRef.current) {
      cameraRef.current.position.set(
        planBounds.cx + planBounds.span * 0.85,
        planBounds.span * 0.85,
        planBounds.cz + planBounds.span * 0.9
      );
      controlsRef.current.target.set(planBounds.cx, 0.8, planBounds.cz);
      controlsRef.current.update();
      setCeilingMode('cutaway');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraMode]);

  // Rebuild architectural 3D geometry when rooms/walls/openings/ceiling/heatmap change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    if (planGroupRef.current) {
      scene.remove(planGroupRef.current);
      disposeGroup(planGroupRef.current);
    }

    const group = buildFloorPlan3DGroup(
      rooms,
      walls,
      openings,
      ceilingMode,
      heatmap,
      showHeatmap
    );
    scene.add(group);
    planGroupRef.current = group;
  }, [rooms, walls, openings, ceilingMode, heatmap, showHeatmap]);

  // Update real-time solar lighting, sky color, sun orb, and volumetric sunbeams
  useEffect(() => {
    const scene = sceneRef.current;
    const sunLight = sunLightRef.current;
    const hemiLight = hemiLightRef.current;
    const sunOrb = sunOrbRef.current;
    if (!scene || !sunLight || !hemiLight || !sunOrb) return;

    const dist = 26;
    const sx = planBounds.cx + solar.dirX * dist;
    const sy = Math.max(0.5, solar.dirY * dist);
    const sz = planBounds.cz + solar.dirZ * dist;

    sunLight.position.set(sx, sy, sz);
    sunLight.target.position.set(planBounds.cx, 0, planBounds.cz);
    sunLight.target.updateMatrixWorld();
    sunLight.color.set(solar.sunColor);
    sunLight.intensity = solar.isDaytime ? 1.2 + solar.intensity * 2.1 : 0.08;

    hemiLight.color.set(solar.skyColor);
    hemiLight.intensity = solar.isDaytime ? 0.35 + solar.intensity * 0.45 : 0.18;

    // Dynamic bright sky tint
    const bgHex = !solar.isDaytime
      ? '#cbd5e1'
      : solar.elevationDeg < 14
      ? '#fef3c7'
      : '#e0f2fe';
    scene.background = new THREE.Color(bgHex);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.set(bgHex);
    }

    sunOrb.visible = solar.isDaytime;
    sunOrb.position.set(sx, sy, sz);
    (sunOrb.material as THREE.MeshBasicMaterial).color.set(solar.sunColor);

    // Rebuild volumetric sunbeams
    if (sunbeamGroupRef.current) {
      scene.remove(sunbeamGroupRef.current);
      disposeGroup(sunbeamGroupRef.current);
      sunbeamGroupRef.current = null;
    }
    if (showSunbeams && solar.isDaytime) {
      const beams = buildSunbeamsGroup(walls, openings, solar);
      scene.add(beams);
      sunbeamGroupRef.current = beams;
    }
  }, [solar, sunSettings, walls, openings, showSunbeams, planBounds]);

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-sky-100 select-none">
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Top-Left 3D Controls Bar */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-1.5 shadow-md">
        <button
          onClick={() => onChangeCameraMode('orbit')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            cameraMode === 'orbit'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          Serbest Kamera
        </button>
        <button
          onClick={() => onChangeCameraMode('walk')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            cameraMode === 'walk'
              ? 'bg-emerald-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Footprints className="w-3.5 h-3.5" />
          İç Gezinme (Yürü)
        </button>

        <div className="w-px h-5 bg-slate-200 mx-0.5" />

        {/* Ceiling Mode */}
        <button
          onClick={() =>
            setCeilingMode((m) =>
              m === 'hidden' ? 'cutaway' : m === 'cutaway' ? 'solid' : 'hidden'
            )
          }
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
          title="Tavan görünümünü değiştir (Gizli / Yarı Şeffaf Gölge Kesiti / Kapalı)"
        >
          <Layers className="w-3.5 h-3.5 text-sky-600" />
          Tavan:{' '}
          {ceilingMode === 'hidden'
            ? 'Gizli'
            : ceilingMode === 'cutaway'
            ? 'Kesit'
            : 'Kapalı'}
        </button>

        <button
          onClick={() => setShowSunbeams((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            showSunbeams
              ? 'bg-amber-100 text-amber-800 border border-amber-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
          title="Pencerelerden giren güneş ışınlarını göster/gizle"
        >
          <Sun className="w-3.5 h-3.5" />
          Işık Hüzmesi
        </button>

        <button
          onClick={onToggleHeatmap}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            showHeatmap
              ? 'bg-orange-100 text-orange-800 border border-orange-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          Isı Haritası
        </button>

        <button
          onClick={() => setShowLabels((v) => !v)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            showLabels
              ? 'bg-indigo-100 text-indigo-800 border border-indigo-300'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Tag className="w-3.5 h-3.5" />
          Etiketler
        </button>
      </div>

      {/* Projected 3D Room Labels */}
      {showLabels &&
        projectedLabels.map(
          (lbl) =>
            lbl.visible && (
              <div
                key={lbl.id}
                className="pointer-events-none absolute z-0 -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-md bg-white/90 border border-slate-300 backdrop-blur-sm text-center shadow-sm"
                style={{ left: `${lbl.x}px`, top: `${lbl.y}px` }}
              >
                <div className="text-[11px] font-semibold text-slate-900 whitespace-nowrap">
                  {lbl.name}
                </div>
                <div className="text-[10px] font-mono text-slate-600 flex items-center justify-center gap-1.5">
                  <span>{lbl.area} m²</span>
                  {isDaylightFocus && lbl.lux !== undefined && (
                    <span className="text-amber-600 font-semibold">{lbl.lux} lx</span>
                  )}
                </div>
              </div>
            )
        )}

      {/* Walk Mode HUD & Room Quick-Transition Strip */}
      {cameraMode === 'walk' && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-2 max-w-[94%]">
          <div className="flex items-center gap-3 bg-white/95 backdrop-blur border border-emerald-300 rounded-xl px-3.5 py-2 shadow-lg">
            <Eye className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="text-xs text-slate-700">
              <span className="font-semibold text-emerald-700">
                {currentWalkRoom
                  ? `${currentWalkRoom.name} (${(currentWalkRoom.width * currentWalkRoom.depth).toFixed(1)} m²)`
                  : 'Dış Alan / Geçiş'}
              </span>
              <span className="text-slate-500 ml-2.5 hidden sm:inline">
                W/A/S/D veya Ok tuşları: Yürü • Fare ile sürükle: Etrafa bak
              </span>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-1 bg-white/95 backdrop-blur border border-slate-200 rounded-xl p-1.5 shadow-md">
            <span className="text-[10px] uppercase tracking-wider text-slate-500 px-2 self-center">
              Odaya Geç:
            </span>
            {rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => teleportToRoom(r)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition ${
                  currentWalkRoom?.id === r.id
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Orbit Mode Hint */}
      {cameraMode === 'orbit' && (
        <div className="absolute bottom-3 left-3 z-10 bg-white/90 backdrop-blur border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-600 shadow-sm">
          Sol tık: Döndür • Sağ tık: Kaydır • Tekerlek: Yakınlaş
        </div>
      )}
    </div>
  );
};
