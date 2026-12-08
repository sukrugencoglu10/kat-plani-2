import {
  DoorSubType,
  Opening,
  ROOM_TYPE_META,
  Room,
  RoomType,
  ValidationIssue,
  WallSegment,
  WindowSubType,
} from '../types/floorPlan';
import { findNearestWall, roomsOverlap } from './wallSolver';

let autoIdCounter = 1;
function nextId(prefix: string): string {
  return `${prefix}_${autoIdCounter++}_${Math.random().toString(36).slice(2, 6)}`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Architectural adjacency priority score between two room types.
 * Higher score = more natural door connection.
 */
function connectionPriority(a: RoomType, b: RoomType): number {
  const pair = [a, b].sort().join('+');
  const scores: Record<string, number> = {
    'corridor+entrance': 100,
    'corridor+living': 95,
    'corridor+bedroom': 92,
    'corridor+bathroom': 90,
    'corridor+kitchen': 88,
    'corridor+study': 88,
    'entrance+living': 90,
    'entrance+kitchen': 75,
    'entrance+bathroom': 65,
    'entrance+bedroom': 60,
    'kitchen+living': 86,
    'balcony+living': 85,
    'balcony+kitchen': 72,
    'balcony+bedroom': 68,
    'balcony+study': 65,
    'living+study': 62,
    'bedroom+living': 55,
    'bathroom+bedroom': 58, // en-suite
    'bathroom+living': 25,
    'bathroom+kitchen': 10, // discouraged
    'bedroom+kitchen': 18,
    'bedroom+bedroom': 15,
    'balcony+bathroom': 5,
    'balcony+corridor': 50,
    'corridor+corridor': 95,
  };
  return scores[pair] ?? 40;
}

function determineDoorType(a: Room, b: Room, wallLength: number): DoorSubType {
  const types = new Set([a.type, b.type]);
  if (types.has('balcony')) return 'balcony';
  if (types.has('bathroom')) return 'wet';
  if (
    (types.has('living') && types.has('kitchen') && wallLength >= 1.8) ||
    (types.has('corridor') && types.has('entrance') && wallLength >= 1.4) ||
    (types.has('corridor') && types.has('living') && wallLength >= 1.8)
  ) {
    return 'opening';
  }
  return 'interior';
}

function determineDoorWidth(doorType: DoorSubType, wallLength: number): number {
  const maxAllowed = Math.max(0.65, wallLength - 0.3);
  switch (doorType) {
    case 'entry':
      return round2(Math.min(1.0, maxAllowed));
    case 'opening':
      return round2(Math.min(1.5, Math.max(1.1, maxAllowed * 0.6)));
    case 'wet':
      return round2(Math.min(0.75, maxAllowed));
    case 'balcony':
      return round2(Math.min(1.05, maxAllowed));
    default:
      return round2(Math.min(0.9, maxAllowed));
  }
}

/**
 * Determine which direction (+1 or -1) the door should swing so it swings INTO the target room.
 */
function swingIntoRoom(wall: WallSegment, targetRoom: Room): 1 | -1 {
  const roomCenterX = targetRoom.x + targetRoom.width / 2;
  const roomCenterZ = targetRoom.z + targetRoom.depth / 2;
  if (wall.orientation === 'horizontal') {
    return roomCenterZ > wall.z1 ? 1 : -1;
  }
  return roomCenterX > wall.x1 ? 1 : -1;
}

/**
 * Automatically generates doors (accessibility & adjacency rules) and exterior windows.
 * If `preserveManual` is true, keeps existing openings where `isAuto === false` and avoids overlapping them.
 */
export function generateAutoOpenings(
  rooms: Room[],
  walls: WallSegment[],
  existingOpenings: Opening[],
  preserveManual = true
): Opening[] {
  const roomMap = new Map<string, Room>(rooms.map((r) => [r.id, r]));
  const result: Opening[] = preserveManual
    ? existingOpenings.filter((o) => !o.isAuto).map((o) => ({ ...o }))
    : [];

  // Helper: check if a candidate interval on a wall overlaps an already placed opening
  const overlapsExistingOnWall = (wall: WallSegment, cx: number, cz: number, width: number) => {
    const pad = 0.12;
    for (const o of result) {
      if (o.orientation !== wall.orientation) continue;
      const sameLine =
        wall.orientation === 'horizontal'
          ? Math.abs(o.z - wall.z1) < 0.08
          : Math.abs(o.x - wall.x1) < 0.08;
      if (!sameLine) continue;

      const c1 = wall.orientation === 'horizontal' ? cx : cz;
      const c2 = wall.orientation === 'horizontal' ? o.x : o.z;
      if (Math.abs(c1 - c2) < (width + o.width) / 2 + pad) {
        return true;
      }
    }
    return false;
  };

  // Helper: check if two rooms already have a manual door between them
  const alreadyConnected = new Set<string>();
  const pairKey = (id1: string, id2: string) => (id1 < id2 ? `${id1}|${id2}` : `${id2}|${id1}`);

  for (const o of result) {
    if (o.kind !== 'door') continue;
    const hit = findNearestWall(walls, o.x, o.z, 0.2);
    if (hit && hit.wall.roomAId && hit.wall.roomBId) {
      alreadyConnected.add(pairKey(hit.wall.roomAId, hit.wall.roomBId));
    }
  }

  // 1. Collect candidate interior wall segments for doors
  const interiorWalls = walls.filter(
    (w) => !w.isExterior && w.roomBId !== null && w.length >= 0.88
  );

  interface EdgeCandidate {
    wall: WallSegment;
    roomA: Room;
    roomB: Room;
    score: number;
  }

  const candidates: EdgeCandidate[] = [];
  for (const w of interiorWalls) {
    const roomA = roomMap.get(w.roomAId);
    const roomB = w.roomBId ? roomMap.get(w.roomBId) : undefined;
    if (!roomA || !roomB) continue;
    const score = connectionPriority(roomA.type, roomB.type) + Math.min(w.length, 4) * 1.5;
    candidates.push({ wall: w, roomA, roomB, score });
  }

  // Sort highest priority first (Maximum Spanning Tree + architectural bonuses)
  candidates.sort((a, b) => b.score - a.score);

  // Union-Find to guarantee full connectivity across rooms
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    const p = parent.get(id) ?? id;
    if (p === id) return id;
    const root = find(p);
    parent.set(id, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  // Pre-union rooms already connected by manual doors
  for (const key of alreadyConnected) {
    const [a, b] = key.split('|');
    union(a, b);
  }

  const placeInteriorDoor = (c: EdgeCandidate) => {
    const { wall, roomA, roomB } = c;
    const key = pairKey(roomA.id, roomB.id);
    if (alreadyConnected.has(key)) return false;

    const doorType = determineDoorType(roomA, roomB, wall.length);
    const width = determineDoorWidth(doorType, wall.length);
    const cx = round2((wall.x1 + wall.x2) / 2);
    const cz = round2((wall.z1 + wall.z2) / 2);

    if (overlapsExistingOnWall(wall, cx, cz, width)) return false;

    // Swing into non-corridor room (or into bathroom if big enough, else outward)
    let targetSwingRoom = roomB;
    if (roomA.type === 'corridor' || roomA.type === 'entrance') {
      targetSwingRoom = roomB;
    } else if (roomB.type === 'corridor' || roomB.type === 'entrance') {
      targetSwingRoom = roomA;
    } else if (roomA.type === 'balcony') {
      targetSwingRoom = roomB;
    } else if (roomB.type === 'balcony') {
      targetSwingRoom = roomA;
    } else if (roomA.type === 'bathroom') {
      targetSwingRoom = roomA.width * roomA.depth >= 4.2 ? roomA : roomB;
    } else if (roomB.type === 'bathroom') {
      targetSwingRoom = roomB.width * roomB.depth >= 4.2 ? roomB : roomA;
    }

    const doorHeight = doorType === 'opening' ? Math.min(2.25, wall.height - 0.35) : Math.min(2.1, wall.height - 0.35);

    result.push({
      id: nextId('door'),
      kind: 'door',
      x: cx,
      z: cz,
      orientation: wall.orientation,
      width,
      height: round2(doorHeight),
      sillHeight: 0,
      wallId: wall.id,
      doorType,
      swingDir: swingIntoRoom(wall, targetSwingRoom),
      hingeSide: 'start',
      isAuto: true,
    });

    alreadyConnected.add(key);
    union(roomA.id, roomB.id);
    return true;
  };

  // Pass 1: Spanning tree — connect every reachable room
  for (const c of candidates) {
    if (find(c.roomA.id) !== find(c.roomB.id)) {
      placeInteriorDoor(c);
    }
  }

  // Pass 2: Architectural bonus openings (e.g., Living <-> Kitchen open passage, Living <-> Balcony)
  for (const c of candidates) {
    const types = new Set([c.roomA.type, c.roomB.type]);
    const isBonus =
      (types.has('living') && types.has('kitchen')) ||
      (types.has('living') && types.has('balcony'));
    if (isBonus && !alreadyConnected.has(pairKey(c.roomA.id, c.roomB.id))) {
      placeInteriorDoor(c);
    }
  }

  // 2. Main Apartment Entry Door on exterior wall of Entrance > Corridor > Living
  const hasEntryDoor = result.some((o) => o.kind === 'door' && o.doorType === 'entry');
  if (!hasEntryDoor && rooms.length > 0) {
    const priorityOrder: RoomType[] = ['entrance', 'corridor', 'living', 'kitchen'];
    const exteriorWalls = walls.filter((w) => w.isExterior && !w.isBalconyRailing && w.length >= 1.15);

    let bestEntryWall: WallSegment | null = null;
    let bestRank = 999;

    for (const w of exteriorWalls) {
      const r = roomMap.get(w.roomAId);
      if (!r) continue;
      const idx = priorityOrder.indexOf(r.type);
      const rank = idx === -1 ? 50 : idx;
      if (rank < bestRank || (rank === bestRank && bestEntryWall && w.length > bestEntryWall.length)) {
        bestRank = rank;
        bestEntryWall = w;
      }
    }

    if (bestEntryWall) {
      const room = roomMap.get(bestEntryWall.roomAId)!;
      const width = 1.0;
      const cx = round2((bestEntryWall.x1 + bestEntryWall.x2) / 2);
      const cz = round2((bestEntryWall.z1 + bestEntryWall.z2) / 2);
      if (!overlapsExistingOnWall(bestEntryWall, cx, cz, width)) {
        result.push({
          id: nextId('entry'),
          kind: 'door',
          x: cx,
          z: cz,
          orientation: bestEntryWall.orientation,
          width,
          height: round2(Math.min(2.15, bestEntryWall.height - 0.35)),
          sillHeight: 0,
          wallId: bestEntryWall.id,
          doorType: 'entry',
          swingDir: swingIntoRoom(bestEntryWall, room),
          hingeSide: 'start',
          isAuto: true,
        });
      }
    }
  }

  // 3. Exterior Windows for habitable rooms & bathrooms
  const exteriorWalls = walls.filter((w) => w.isExterior && !w.isBalconyRailing && w.length >= 1.1);

  for (const wall of exteriorWalls) {
    const room = roomMap.get(wall.roomAId);
    if (!room) continue;
    if (room.type === 'corridor' || room.type === 'entrance' || room.type === 'balcony') {
      continue;
    }

    let windowType: WindowSubType = 'standard';
    let targetWidth = 1.5;
    let targetHeight = 1.4;
    let sillHeight = 0.85;

    if (room.type === 'living') {
      windowType = wall.length >= 2.8 ? 'wide' : 'standard';
      targetWidth = wall.length >= 3.2 ? 2.2 : Math.min(1.8, wall.length - 0.6);
      targetHeight = 1.65;
      sillHeight = 0.55;
    } else if (room.type === 'bedroom' || room.type === 'study') {
      windowType = 'standard';
      targetWidth = Math.min(1.6, wall.length - 0.6);
      targetHeight = 1.4;
      sillHeight = 0.85;
    } else if (room.type === 'kitchen') {
      windowType = 'standard';
      targetWidth = Math.min(1.35, wall.length - 0.6);
      targetHeight = 1.15;
      sillHeight = 1.05;
    } else if (room.type === 'bathroom') {
      windowType = 'bathroom';
      targetWidth = Math.min(0.7, wall.length - 0.45);
      targetHeight = 0.6;
      sillHeight = 1.6;
    }

    targetWidth = round2(Math.max(0.55, Math.min(targetWidth, wall.length - 0.4)));
    targetHeight = round2(Math.min(targetHeight, wall.height - sillHeight - 0.25));
    if (targetWidth < 0.55 || targetHeight < 0.45) continue;

    // Try placing at center; if blocked (e.g. by entry door), skip
    const cx = round2((wall.x1 + wall.x2) / 2);
    const cz = round2((wall.z1 + wall.z2) / 2);

    if (!overlapsExistingOnWall(wall, cx, cz, targetWidth)) {
      result.push({
        id: nextId('win'),
        kind: 'window',
        x: cx,
        z: cz,
        orientation: wall.orientation,
        width: targetWidth,
        height: targetHeight,
        sillHeight,
        wallId: wall.id,
        windowType,
        isAuto: true,
      });
    }
  }

  return result;
}

/**
 * Validates the floor plan for geometric overlaps, unreachable rooms,
 * invalid/colliding openings, and missing daylight.
 */
export function validateFloorPlan(
  rooms: Room[],
  walls: WallSegment[],
  openings: Opening[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  // 1. Room overlaps
  for (let i = 0; i < rooms.length; i++) {
    for (let j = i + 1; j < rooms.length; j++) {
      if (roomsOverlap(rooms[i], rooms[j])) {
        issues.push({
          id: `overlap_${rooms[i].id}_${rooms[j].id}`,
          severity: 'error',
          code: 'room_overlap',
          message: `"${rooms[i].name}" ve "${rooms[j].name}" odaları birbiriyle çakışıyor.`,
          targetIds: [rooms[i].id, rooms[j].id],
        });
      }
    }
  }

  // 2. Map openings to walls & check wall bounds
  const openingWallMap = new Map<string, WallSegment>();
  const adj = new Map<string, Set<string>>();
  for (const r of rooms) adj.set(r.id, new Set());
  const roomWindowCount = new Map<string, number>();

  for (const o of openings) {
    const match = findNearestWall(walls, o.x, o.z, 0.25);
    if (!match || match.wall.orientation !== o.orientation) {
      issues.push({
        id: `invalid_wall_${o.id}`,
        severity: 'error',
        code: 'opening_invalid_wall',
        message: `${o.kind === 'door' ? 'Kapı' : 'Pencere'} geçerli bir duvar üzerinde değil.`,
        targetIds: [o.id],
      });
      continue;
    }

    const w = match.wall;
    // Check bounds along wall
    const centerAlong = w.orientation === 'horizontal' ? o.x : o.z;
    const minAlong = w.orientation === 'horizontal' ? w.x1 : w.z1;
    const maxAlong = w.orientation === 'horizontal' ? w.x2 : w.z2;

    if (centerAlong - o.width / 2 < minAlong - 0.05 || centerAlong + o.width / 2 > maxAlong + 0.05) {
      issues.push({
        id: `bounds_${o.id}`,
        severity: 'error',
        code: 'opening_invalid_wall',
        message: `${o.kind === 'door' ? 'Kapı' : 'Pencere'} duvar sınırlarından taşıyor.`,
        targetIds: [o.id],
      });
    }

    // Window on interior wall warning
    if (o.kind === 'window' && !w.isExterior) {
      issues.push({
        id: `int_win_${o.id}`,
        severity: 'warning',
        code: 'opening_invalid_wall',
        message: `Bir pencere iç duvara yerleştirilmiş (dış cephede değil).`,
        targetIds: [o.id],
      });
    }

    openingWallMap.set(o.id, w);

    if (o.kind === 'door' && w.roomAId && w.roomBId) {
      adj.get(w.roomAId)?.add(w.roomBId);
      adj.get(w.roomBId)?.add(w.roomAId);
    }

    if (o.kind === 'window' && w.isExterior) {
      roomWindowCount.set(w.roomAId, (roomWindowCount.get(w.roomAId) ?? 0) + 1);
    }
    if (o.kind === 'door' && o.doorType === 'balcony' && w.roomAId && w.roomBId) {
      roomWindowCount.set(w.roomAId, (roomWindowCount.get(w.roomAId) ?? 0) + 1);
      roomWindowCount.set(w.roomBId, (roomWindowCount.get(w.roomBId) ?? 0) + 1);
    }
  }

  // 3. Opening-to-opening collisions on same wall
  for (let i = 0; i < openings.length; i++) {
    for (let j = i + 1; j < openings.length; j++) {
      const a = openings[i];
      const b = openings[j];
      if (a.orientation !== b.orientation) continue;
      const sameLine =
        a.orientation === 'horizontal'
          ? Math.abs(a.z - b.z) < 0.1
          : Math.abs(a.x - b.x) < 0.1;
      if (!sameLine) continue;
      const dist = a.orientation === 'horizontal' ? Math.abs(a.x - b.x) : Math.abs(a.z - b.z);
      if (dist < (a.width + b.width) / 2 + 0.04) {
        issues.push({
          id: `col_${a.id}_${b.id}`,
          severity: 'error',
          code: 'opening_overlap',
          message: `İki kapı/pencere aynı duvar üzerinde çakışıyor.`,
          targetIds: [a.id, b.id],
        });
      }
    }
  }

  // 4. Unreachable rooms (BFS from entrance / corridor / living)
  if (rooms.length > 1) {
    const startRoom =
      rooms.find((r) => r.type === 'entrance') ??
      rooms.find((r) => r.type === 'corridor') ??
      rooms.find((r) => r.type === 'living') ??
      rooms[0];

    const visited = new Set<string>([startRoom.id]);
    const queue = [startRoom.id];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const nxt of adj.get(curr) ?? []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    for (const r of rooms) {
      if (!visited.has(r.id)) {
        issues.push({
          id: `unreach_${r.id}`,
          severity: 'warning',
          code: 'unreachable_room',
          message: `"${r.name}" odasına kapı geçişi yok (erişilemiyor).`,
          targetIds: [r.id],
        });
      }
    }
  }

  // 5. Habitable rooms without windows
  for (const r of rooms) {
    if (ROOM_TYPE_META[r.type].needsWindow && (roomWindowCount.get(r.id) ?? 0) === 0) {
      issues.push({
        id: `nowin_${r.id}`,
        severity: 'warning',
        code: 'no_window',
        message: `"${r.name}" doğal gün ışığı almıyor (pencere ekleyin).`,
        targetIds: [r.id],
      });
    }
  }

  return issues;
}
