import {
  DaylightLevel,
  HeatmapCell,
  HourlyLuxPoint,
  Opening,
  ROOM_TYPE_META,
  Room,
  RoomDaylightReport,
  SolarPosition,
  SunSettings,
  WallSegment,
} from '../types/floorPlan';
import { findNearestWall } from './wallSolver';

const MONTH_DOY = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];

export const MONTH_NAMES_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

export function formatHour(hour: number): string {
  const clamped = Math.max(0, Math.min(23.99, hour));
  const h = Math.floor(clamped);
  const m = Math.round((clamped - h) * 60);
  const hh = String(m === 60 ? h + 1 : h).padStart(2, '0');
  const mm = String(m === 60 ? 0 : m).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function getCompassLabel(angleDeg: number): string {
  const norm = ((angleDeg % 360) + 360) % 360;
  const dirs = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
  return dirs[Math.round(norm / 45) % 8];
}

/**
 * Computes physically-based solar elevation, azimuth, world direction vector,
 * and sky/sun colors for the given date, time, latitude, and building north angle.
 */
export function computeSolarPosition(settings: SunSettings): SolarPosition {
  const monthIdx = Math.max(0, Math.min(11, Math.round(settings.month) - 1));
  const doy = MONTH_DOY[monthIdx];
  const latRad = (settings.latitude * Math.PI) / 180;

  // Solar declination (radians)
  const declDeg = 23.45 * Math.sin(((2 * Math.PI) / 365) * (284 + doy));
  const declRad = (declDeg * Math.PI) / 180;

  // Solar hour angle (15° per hour from solar noon 12:00)
  const hourAngleDeg = 15 * (settings.hour - 12);
  const hourAngleRad = (hourAngleDeg * Math.PI) / 180;

  const sinElev =
    Math.sin(latRad) * Math.sin(declRad) +
    Math.cos(latRad) * Math.cos(declRad) * Math.cos(hourAngleRad);
  const elevRad = Math.asin(Math.max(-1, Math.min(1, sinElev)));
  const elevationDeg = (elevRad * 180) / Math.PI;

  const cosElev = Math.max(0.0001, Math.cos(elevRad));
  const cosAz =
    (Math.sin(declRad) - Math.sin(latRad) * sinElev) / (Math.cos(latRad) * cosElev);
  let azimuthDeg = (Math.acos(Math.max(-1, Math.min(1, cosAz))) * 180) / Math.PI;
  if (hourAngleDeg > 0) {
    azimuthDeg = 360 - azimuthDeg;
  }

  // Convert compass azimuth + building northAngle into Three.js world vector
  // North (0°) = -Z, East (90°) = +X, South (180°) = +Z, West (270°) = -X
  const worldAzRad = ((azimuthDeg + settings.northAngle) * Math.PI) / 180;
  const dirX = Math.cos(elevRad) * Math.sin(worldAzRad);
  const dirY = Math.sin(elevRad);
  const dirZ = -Math.cos(elevRad) * Math.cos(worldAzRad);

  const isDaytime = elevationDeg > 0.5;
  const intensity = isDaytime ? Math.min(1, Math.pow(Math.sin(elevRad), 0.55) * 1.15) : 0;

  // Warm golden color near sunrise/sunset, crisp daylight white at midday
  let sunColor = '#fff7e6';
  let skyColor = '#87ceeb';
  if (!isDaytime) {
    sunColor = '#334155';
    skyColor = '#0f172a';
  } else if (elevationDeg < 14) {
    sunColor = '#ff9e44';
    skyColor = '#f59e0b';
  } else if (elevationDeg < 28) {
    sunColor = '#ffd28a';
    skyColor = '#7dd3fc';
  } else {
    sunColor = '#fff9ed';
    skyColor = '#93c5fd';
  }

  return {
    elevationDeg,
    azimuthDeg,
    dirX,
    dirY,
    dirZ,
    intensity,
    sunColor,
    skyColor,
    isDaytime,
  };
}

interface DaylightAperture {
  opening: Opening;
  wall: WallSegment;
  roomId: string;
  normalX: number;
  normalZ: number;
  area: number;
}

/**
 * Collects all daylight-admitting apertures (exterior windows & balcony glass doors) per room.
 */
function collectRoomApertures(
  rooms: Room[],
  walls: WallSegment[],
  openings: Opening[]
): Map<string, DaylightAperture[]> {
  const map = new Map<string, DaylightAperture[]>();
  const roomMap = new Map(rooms.map((r) => [r.id, r]));
  for (const r of rooms) map.set(r.id, []);

  for (const o of openings) {
    const hit = findNearestWall(walls, o.x, o.z, 0.25);
    if (!hit) continue;
    const w = hit.wall;

    if (o.kind === 'window' && w.isExterior) {
      map.get(w.roomAId)?.push({
        opening: o,
        wall: w,
        roomId: w.roomAId,
        normalX: w.normalX,
        normalZ: w.normalZ,
        area: o.width * o.height,
      });
    } else if (o.kind === 'door' && o.doorType === 'balcony' && w.roomAId && w.roomBId) {
      const rA = roomMap.get(w.roomAId);
      const rB = roomMap.get(w.roomBId);
      if (rA && rB) {
        const interiorRoom = rA.type === 'balcony' ? rB : rA;
        const balconyRoom = rA.type === 'balcony' ? rA : rB;
        // Outward normal points from interiorRoom toward balconyRoom
        let nx = 0;
        let nz = 0;
        if (w.orientation === 'horizontal') {
          nz = balconyRoom.z + balconyRoom.depth / 2 > w.z1 ? 1 : -1;
        } else {
          nx = balconyRoom.x + balconyRoom.width / 2 > w.x1 ? 1 : -1;
        }
        map.get(interiorRoom.id)?.push({
          opening: o,
          wall: w,
          roomId: interiorRoom.id,
          normalX: nx,
          normalZ: nz,
          area: o.width * o.height * 0.78, // glass door transmittance
        });
      }
    }
  }

  return map;
}

/**
 * Evaluates estimated illuminance (in Lux) at a single floor point (px, pz) inside a room.
 */
function evaluatePointLux(
  px: number,
  pz: number,
  room: Room,
  apertures: DaylightAperture[],
  solar: SolarPosition
): { lux: number; directSun: boolean } {
  if (!solar.isDaytime || solar.intensity <= 0.01) {
    return { lux: 0, directSun: false };
  }

  // Open balcony receives direct sky & sun
  if (ROOM_TYPE_META[room.type].isExteriorOpen) {
    const outdoorLux = Math.round(1800 + 2800 * solar.intensity);
    return { lux: outdoorLux, directSun: solar.elevationDeg > 8 };
  }

  if (apertures.length === 0) {
    // Small ambient bounce from adjacent rooms through doors
    return { lux: Math.round(25 * solar.intensity), directSun: false };
  }

  const workplaneY = 0.85;
  let totalLux = 15 * solar.intensity; // base indirect bounce
  let directSun = false;

  for (const ap of apertures) {
    const o = ap.opening;
    const dx = o.x - px;
    const dz = o.z - pz;
    const dist2D = Math.hypot(dx, dz);

    // Diffuse sky light through window (solid angle approximation)
    const dirToWinX = dx / Math.max(0.15, dist2D);
    const dirToWinZ = dz / Math.max(0.15, dist2D);
    // Window faces outward (normalX, normalZ), so ray from room to window aligns with outward normal
    const cosView = Math.max(0.08, dirToWinX * ap.normalX + dirToWinZ * ap.normalZ);
    const skyBase = 520 * solar.intensity;
    const diffuse = (skyBase * ap.area * cosView) / (dist2D * dist2D * 0.45 + 0.85);
    totalLux += diffuse;

    // Direct solar beam ray-test from workplane point toward sun
    const sunDotNormal = solar.dirX * ap.normalX + solar.dirZ * ap.normalZ;
    if (sunDotNormal > 0.08 && solar.dirY > 0.03) {
      let t = -1;
      if (o.orientation === 'horizontal' && Math.abs(solar.dirZ) > 0.001) {
        t = (o.z - pz) / solar.dirZ;
      } else if (o.orientation === 'vertical' && Math.abs(solar.dirX) > 0.001) {
        t = (o.x - px) / solar.dirX;
      }

      if (t > 0 && t < 16) {
        const hitX = px + solar.dirX * t;
        const hitY = workplaneY + solar.dirY * t;
        const hitZ = pz + solar.dirZ * t;

        const alongDist =
          o.orientation === 'horizontal' ? Math.abs(hitX - o.x) : Math.abs(hitZ - o.z);
        const withinWidth = alongDist <= o.width / 2;
        const withinHeight = hitY >= o.sillHeight - 0.1 && hitY <= o.sillHeight + o.height + 0.05;

        if (withinWidth && withinHeight) {
          directSun = true;
          // Direct sunlight patch adds strong lux attenuated slightly by incidence
          const directLux = 1450 * solar.intensity * Math.pow(sunDotNormal, 0.45);
          totalLux += directLux;
        }
      }
    }
  }

  return { lux: Math.round(totalLux), directSun };
}

/**
 * Generates a spatial 2D/3D floor heatmap grid for all rooms at the current sun settings.
 */
export function computeDaylightHeatmap(
  rooms: Room[],
  walls: WallSegment[],
  openings: Opening[],
  sunSettings: SunSettings,
  cellSize = 0.45
): HeatmapCell[] {
  const solar = computeSolarPosition(sunSettings);
  const apertureMap = collectRoomApertures(rooms, walls, openings);
  const cells: HeatmapCell[] = [];

  for (const room of rooms) {
    const apertures = apertureMap.get(room.id) ?? [];
    const cols = Math.max(1, Math.round(room.width / cellSize));
    const rows = Math.max(1, Math.round(room.depth / cellSize));
    const stepX = room.width / cols;
    const stepZ = room.depth / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = room.x + (c + 0.5) * stepX;
        const cz = room.z + (r + 0.5) * stepZ;
        const { lux } = evaluatePointLux(cx, cz, room, apertures, solar);
        // Normalize lux (0..1800 lux -> 0..1)
        const normalized = Math.max(0, Math.min(1, lux / 1500));
        cells.push({
          x: room.x + c * stepX,
          z: room.z + r * stepZ,
          size: Math.max(stepX, stepZ),
          lux,
          normalized,
          roomId: room.id,
        });
      }
    }
  }

  return cells;
}

/**
 * Maps a normalized daylight intensity (0..1) to an intuitive thermal/daylight color.
 */
export function heatmapColor(normalized: number, alpha = 0.65): string {
  const t = Math.max(0, Math.min(1, normalized));
  // Dark blue (low) -> Cyan -> Emerald -> Amber -> Bright Sun Yellow (high)
  let r = 0;
  let g = 0;
  let b = 0;
  if (t < 0.25) {
    const k = t / 0.25;
    r = Math.round(30 + k * 8);
    g = Math.round(58 + k * 100);
    b = Math.round(138 + k * 70);
  } else if (t < 0.55) {
    const k = (t - 0.25) / 0.3;
    r = Math.round(38 + k * 180);
    g = Math.round(158 + k * 55);
    b = Math.round(208 - k * 140);
  } else {
    const k = (t - 0.55) / 0.45;
    r = Math.round(218 + k * 37);
    g = Math.round(213 + k * 30);
    b = Math.round(68 + k * 42);
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Computes per-room hourly daylight metrics (06:00-20:00), sunlit hours,
 * current Lux, and Low / Medium / High classification.
 */
export function computeRoomDaylightReports(
  rooms: Room[],
  walls: WallSegment[],
  openings: Opening[],
  sunSettings: SunSettings
): RoomDaylightReport[] {
  const apertureMap = collectRoomApertures(rooms, walls, openings);
  const currentSolar = computeSolarPosition(sunSettings);

  // Sample hours 6..20
  const sampleHours = Array.from({ length: 15 }, (_, i) => 6 + i);
  const hourlySolars = sampleHours.map((h) => ({
    hour: h,
    solar: computeSolarPosition({ ...sunSettings, hour: h }),
  }));

  return rooms.map((room) => {
    const apertures = apertureMap.get(room.id) ?? [];
    const totalWindowAreaSqm = apertures.reduce((sum, a) => sum + a.area, 0);

    // Sample 3x3 interior points for fast, accurate room average
    const pts: { x: number; z: number }[] = [];
    for (let ix = 0; ix < 3; ix++) {
      for (let iz = 0; iz < 3; iz++) {
        pts.push({
          x: room.x + ((ix + 0.5) / 3) * room.width,
          z: room.z + ((iz + 0.5) / 3) * room.depth,
        });
      }
    }

    const avgAtSolar = (solar: SolarPosition) => {
      let sum = 0;
      let anyDirect = false;
      for (const p of pts) {
        const res = evaluatePointLux(p.x, p.z, room, apertures, solar);
        sum += res.lux;
        if (res.directSun) anyDirect = true;
      }
      return { lux: Math.round(sum / pts.length), directSun: anyDirect };
    };

    const current = avgAtSolar(currentSolar);
    const hourly: HourlyLuxPoint[] = hourlySolars.map(({ hour, solar }) => {
      const res = avgAtSolar(solar);
      return { hour, lux: res.lux, directSun: res.directSun };
    });

    const peakLux = Math.max(...hourly.map((h) => h.lux), 0);
    const avgDailyLux = Math.round(
      hourly.reduce((s, h) => s + h.lux, 0) / Math.max(1, hourly.length)
    );
    const sunlitHours = hourly.filter((h) => h.lux >= 280 || h.directSun).length;

    let level: DaylightLevel = 'low';
    if (avgDailyLux >= 420 || sunlitHours >= 7) {
      level = 'high';
    } else if (avgDailyLux >= 180 || sunlitHours >= 3) {
      level = 'medium';
    }

    return {
      roomId: room.id,
      roomName: room.name,
      roomType: room.type,
      areaSqm: Math.round(room.width * room.depth * 10) / 10,
      windowCount: apertures.length,
      totalWindowAreaSqm: Math.round(totalWindowAreaSqm * 100) / 100,
      currentLux: current.lux,
      peakLux,
      avgDailyLux,
      sunlitHours,
      level,
      hourly,
    };
  });
}
