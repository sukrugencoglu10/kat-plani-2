export type RoomType =
  | 'living'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'corridor'
  | 'balcony'
  | 'study'
  | 'entrance';

export interface RoomTypeMeta {
  type: RoomType;
  label: string;
  shortLabel: string;
  color2D: string;
  stroke2D: string;
  floorColor3D: string;
  defaultWidth: number;
  defaultDepth: number;
  defaultHeight: number;
  isWet?: boolean;
  isExteriorOpen?: boolean; // e.g., balcony
  needsWindow: boolean;
}

export const ROOM_TYPE_META: Record<RoomType, RoomTypeMeta> = {
  living: {
    type: 'living',
    label: 'Salon',
    shortLabel: 'Salon',
    color2D: 'rgba(251, 191, 36, 0.16)',
    stroke2D: '#f59e0b',
    floorColor3D: '#d4b483',
    defaultWidth: 5.0,
    defaultDepth: 4.2,
    defaultHeight: 2.8,
    needsWindow: true,
  },
  bedroom: {
    type: 'bedroom',
    label: 'Yatak Odası',
    shortLabel: 'Yatak Od.',
    color2D: 'rgba(99, 102, 241, 0.16)',
    stroke2D: '#818cf8',
    floorColor3D: '#cbb396',
    defaultWidth: 3.8,
    defaultDepth: 3.6,
    defaultHeight: 2.8,
    needsWindow: true,
  },
  kitchen: {
    type: 'kitchen',
    label: 'Mutfak',
    shortLabel: 'Mutfak',
    color2D: 'rgba(16, 185, 129, 0.16)',
    stroke2D: '#34d399',
    floorColor3D: '#d6d3cd',
    defaultWidth: 3.4,
    defaultDepth: 3.2,
    defaultHeight: 2.8,
    isWet: true,
    needsWindow: true,
  },
  bathroom: {
    type: 'bathroom',
    label: 'Banyo / WC',
    shortLabel: 'Banyo',
    color2D: 'rgba(56, 189, 248, 0.18)',
    stroke2D: '#38bdf8',
    floorColor3D: '#cbd5e1',
    defaultWidth: 2.2,
    defaultDepth: 2.4,
    defaultHeight: 2.65,
    isWet: true,
    needsWindow: false,
  },
  corridor: {
    type: 'corridor',
    label: 'Koridor / Hol',
    shortLabel: 'Koridor',
    color2D: 'rgba(148, 163, 184, 0.16)',
    stroke2D: '#94a3b8',
    floorColor3D: '#c7b8a1',
    defaultWidth: 4.0,
    defaultDepth: 1.5,
    defaultHeight: 2.75,
    needsWindow: false,
  },
  entrance: {
    type: 'entrance',
    label: 'Antre / Giriş',
    shortLabel: 'Antre',
    color2D: 'rgba(168, 162, 158, 0.18)',
    stroke2D: '#a8a29e',
    floorColor3D: '#bfc4c9',
    defaultWidth: 2.4,
    defaultDepth: 2.0,
    defaultHeight: 2.75,
    needsWindow: false,
  },
  study: {
    type: 'study',
    label: 'Çalışma Odası',
    shortLabel: 'Çalışma',
    color2D: 'rgba(192, 132, 252, 0.16)',
    stroke2D: '#c084fc',
    floorColor3D: '#cfb89d',
    defaultWidth: 3.2,
    defaultDepth: 3.0,
    defaultHeight: 2.8,
    needsWindow: true,
  },
  balcony: {
    type: 'balcony',
    label: 'Balkon',
    shortLabel: 'Balkon',
    color2D: 'rgba(45, 212, 191, 0.16)',
    stroke2D: '#2dd4bf',
    floorColor3D: '#9ca3af',
    defaultWidth: 3.6,
    defaultDepth: 1.6,
    defaultHeight: 2.8,
    isExteriorOpen: true,
    needsWindow: false,
  },
};

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  /** Top-left X coordinate in meters */
  x: number;
  /** Top-left Z coordinate in meters (2D Y axis) */
  z: number;
  /** Width along X axis in meters */
  width: number;
  /** Depth along Z axis in meters */
  depth: number;
  /** Ceiling height along Y axis in meters */
  height: number;
}

export type WallOrientation = 'horizontal' | 'vertical';
export type CardinalSide = 'north' | 'south' | 'east' | 'west';

export interface WallSegment {
  id: string;
  orientation: WallOrientation;
  /** Start point in meters */
  x1: number;
  z1: number;
  /** End point in meters (always x2 >= x1 and z2 >= z1) */
  x2: number;
  z2: number;
  length: number;
  isExterior: boolean;
  /** True if this exterior edge belongs to an open balcony (railing instead of full wall) */
  isBalconyRailing: boolean;
  roomAId: string;
  roomBId: string | null;
  /** Outward unit normal for exterior walls, or normal from roomA to roomB */
  normalX: number;
  normalZ: number;
  /** Wall height (max of adjacent rooms) */
  height: number;
  /** Thickness in meters */
  thickness: number;
}

export type DoorSubType = 'entry' | 'interior' | 'wet' | 'opening' | 'balcony';
export type WindowSubType = 'standard' | 'wide' | 'bathroom' | 'french';

export interface Opening {
  id: string;
  kind: 'door' | 'window';
  /** Center X in world meters */
  x: number;
  /** Center Z in world meters */
  z: number;
  orientation: WallOrientation;
  /** Width along wall in meters */
  width: number;
  /** Height of opening in meters */
  height: number;
  /** Distance from floor to bottom of opening in meters (0 for doors) */
  sillHeight: number;
  /** Which wall segment it currently snaps to (resolved dynamically) */
  wallId?: string;
  /** Door specific properties */
  doorType?: DoorSubType;
  /** Swing direction perpendicular to wall: +1 (+Z for horizontal, +X for vertical) or -1 */
  swingDir?: 1 | -1;
  /** Which side of the opening the hinge is attached to */
  hingeSide?: 'start' | 'end';
  /** Window specific properties */
  windowType?: WindowSubType;
  /** Whether placed by auto-layout engine */
  isAuto: boolean;
}

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  id: string;
  severity: ValidationSeverity;
  code:
    | 'room_overlap'
    | 'unreachable_room'
    | 'opening_invalid_wall'
    | 'opening_overlap'
    | 'door_swing_blocked'
    | 'no_window';
  message: string;
  targetIds: string[];
}

export interface SunSettings {
  /** Hour of day in decimal hours, e.g., 10.5 = 10:30 (range 6.0 to 20.0) */
  hour: number;
  /** Month 1..12 */
  month: number;
  /** Building north rotation in degrees (0 = -Z is North, 90 = +X is North, etc.) */
  northAngle: number;
  /** Latitude in degrees (default 41.0° N — Istanbul / Turkey) */
  latitude: number;
}

export interface SolarPosition {
  /** Elevation angle above horizon in degrees (-90 to 90) */
  elevationDeg: number;
  /** Compass azimuth in degrees (0=N, 90=E, 180=S, 270=W) */
  azimuthDeg: number;
  /** Unit vector pointing FROM scene TOWARD the sun in Three.js world space (Y up) */
  dirX: number;
  dirY: number;
  dirZ: number;
  /** Relative sunlight intensity 0..1 */
  intensity: number;
  /** Sun color hex string based on elevation */
  sunColor: string;
  /** Sky ambient color hex */
  skyColor: string;
  isDaytime: boolean;
}

export type DaylightLevel = 'low' | 'medium' | 'high';

export interface HourlyLuxPoint {
  hour: number;
  lux: number;
  directSun: boolean;
}

export interface RoomDaylightReport {
  roomId: string;
  roomName: string;
  roomType: RoomType;
  areaSqm: number;
  windowCount: number;
  totalWindowAreaSqm: number;
  /** Current estimated average illuminance in Lux at selected hour */
  currentLux: number;
  /** Peak Lux during 06:00-20:00 */
  peakLux: number;
  /** Average Lux during 06:00-20:00 */
  avgDailyLux: number;
  /** Estimated hours receiving strong direct/bright daylight (> 300 lux) */
  sunlitHours: number;
  /** Overall rating for current day/month */
  level: DaylightLevel;
  /** Hourly curve for mini sparkline */
  hourly: HourlyLuxPoint[];
}

export interface HeatmapCell {
  x: number;
  z: number;
  size: number;
  lux: number;
  normalized: number; // 0..1
  roomId: string;
}

export type AppMode = '2d' | '3d' | 'daylight';
export type CameraMode3D = 'orbit' | 'walk';

export interface FloorPlanData {
  name: string;
  rooms: Room[];
  openings: Opening[];
  sun: SunSettings;
}
