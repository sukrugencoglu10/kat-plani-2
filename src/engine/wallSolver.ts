import { ROOM_TYPE_META, Room, WallOrientation, WallSegment } from '../types/floorPlan';

const EPS = 0.04;

interface RawEdge {
  room: Room;
  orientation: WallOrientation;
  /** Fixed coordinate (z for horizontal, x for vertical) */
  coord: number;
  start: number;
  end: number;
  normalX: number;
  normalZ: number;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Computes all deduplicated shared interior wall segments and exterior wall segments
 * from a list of rectangular rooms.
 */
export function solveWalls(rooms: Room[]): WallSegment[] {
  const rawEdges: RawEdge[] = [];

  for (const room of rooms) {
    // North edge (top, z = room.z, outward normal = (0, -1))
    rawEdges.push({
      room,
      orientation: 'horizontal',
      coord: round3(room.z),
      start: round3(room.x),
      end: round3(room.x + room.width),
      normalX: 0,
      normalZ: -1,
    });
    // South edge (bottom, z = room.z + room.depth, outward normal = (0, 1))
    rawEdges.push({
      room,
      orientation: 'horizontal',
      coord: round3(room.z + room.depth),
      start: round3(room.x),
      end: round3(room.x + room.width),
      normalX: 0,
      normalZ: 1,
    });
    // West edge (left, x = room.x, outward normal = (-1, 0))
    rawEdges.push({
      room,
      orientation: 'vertical',
      coord: round3(room.x),
      start: round3(room.z),
      end: round3(room.z + room.depth),
      normalX: -1,
      normalZ: 0,
    });
    // East edge (right, x = room.x + room.width, outward normal = (1, 0))
    rawEdges.push({
      room,
      orientation: 'vertical',
      coord: round3(room.x + room.width),
      start: round3(room.z),
      end: round3(room.z + room.depth),
      normalX: 1,
      normalZ: 0,
    });
  }

  // Group edges by orientation & approximate fixed coordinate
  const groups: { orientation: WallOrientation; coord: number; edges: RawEdge[] }[] = [];

  for (const edge of rawEdges) {
    let found = groups.find(
      (g) => g.orientation === edge.orientation && Math.abs(g.coord - edge.coord) <= EPS
    );
    if (!found) {
      found = { orientation: edge.orientation, coord: edge.coord, edges: [] };
      groups.push(found);
    }
    found.edges.push(edge);
  }

  const segments: WallSegment[] = [];

  for (const group of groups) {
    // Collect all unique split points along this line
    const points: number[] = [];
    for (const e of group.edges) {
      points.push(e.start, e.end);
    }
    points.sort((a, b) => a - b);

    const uniquePoints: number[] = [];
    for (const p of points) {
      if (uniquePoints.length === 0 || p - uniquePoints[uniquePoints.length - 1] > EPS) {
        uniquePoints.push(p);
      }
    }

    // Evaluate each elementary interval [u1, u2]
    for (let i = 0; i < uniquePoints.length - 1; i++) {
      const u1 = uniquePoints[i];
      const u2 = uniquePoints[i + 1];
      const len = round3(u2 - u1);
      if (len < 0.08) continue;

      const mid = (u1 + u2) / 2;
      const covering = group.edges.filter((e) => e.start - EPS <= mid && e.end + EPS >= mid);
      if (covering.length === 0) continue;

      const isHoriz = group.orientation === 'horizontal';
      const x1 = isHoriz ? u1 : group.coord;
      const z1 = isHoriz ? group.coord : u1;
      const x2 = isHoriz ? u2 : group.coord;
      const z2 = isHoriz ? group.coord : u2;

      if (covering.length === 1) {
        // Exterior wall segment
        const edge = covering[0];
        const meta = ROOM_TYPE_META[edge.room.type];
        const isBalconyRailing = Boolean(meta.isExteriorOpen);
        const id = `ext_${edge.room.id}_${group.orientation[0]}_${Math.round(x1 * 100)}_${Math.round(z1 * 100)}`;

        segments.push({
          id,
          orientation: group.orientation,
          x1: round3(x1),
          z1: round3(z1),
          x2: round3(x2),
          z2: round3(z2),
          length: len,
          isExterior: true,
          isBalconyRailing,
          roomAId: edge.room.id,
          roomBId: null,
          normalX: edge.normalX,
          normalZ: edge.normalZ,
          height: edge.room.height,
          thickness: isBalconyRailing ? 0.08 : 0.2,
        });
      } else {
        // Shared interior wall segment between two rooms
        // Prefer opposite-facing edges (standard adjacency)
        const eA = covering[0];
        const eB = covering.find((e) => e.room.id !== eA.room.id) ?? covering[1];
        if (!eB || eA.room.id === eB.room.id) continue;

        const [first, second] =
          eA.room.id < eB.room.id ? [eA, eB] : [eB, eA];

        const id = `int_${first.room.id}_${second.room.id}_${group.orientation[0]}_${Math.round(x1 * 100)}_${Math.round(z1 * 100)}`;

        const isBalconyWall =
          Boolean(ROOM_TYPE_META[first.room.type].isExteriorOpen) ||
          Boolean(ROOM_TYPE_META[second.room.type].isExteriorOpen);

        segments.push({
          id,
          orientation: group.orientation,
          x1: round3(x1),
          z1: round3(z1),
          x2: round3(x2),
          z2: round3(z2),
          length: len,
          isExterior: false,
          isBalconyRailing: false,
          roomAId: first.room.id,
          roomBId: second.room.id,
          normalX: first.normalX,
          normalZ: first.normalZ,
          height: Math.max(first.room.height, second.room.height),
          thickness: isBalconyWall ? 0.18 : 0.12,
        });
      }
    }
  }

  return segments;
}

/**
 * Finds the best matching wall segment for a given point (x, z) and optional preferred orientation.
 */
export function findNearestWall(
  walls: WallSegment[],
  x: number,
  z: number,
  maxDist = 0.55
): { wall: WallSegment; projX: number; projZ: number; dist: number; t: number } | null {
  let best: { wall: WallSegment; projX: number; projZ: number; dist: number; t: number } | null =
    null;

  for (const w of walls) {
    if (w.isBalconyRailing) continue;

    let projX = x;
    let projZ = z;
    let t = 0.5;

    if (w.orientation === 'horizontal') {
      const clampedX = Math.max(w.x1, Math.min(w.x2, x));
      projX = clampedX;
      projZ = w.z1;
      t = w.length > 0 ? (clampedX - w.x1) / w.length : 0.5;
    } else {
      const clampedZ = Math.max(w.z1, Math.min(w.z2, z));
      projX = w.x1;
      projZ = clampedZ;
      t = w.length > 0 ? (clampedZ - w.z1) / w.length : 0.5;
    }

    const dist = Math.hypot(x - projX, z - projZ);
    if (dist <= maxDist && (!best || dist < best.dist)) {
      best = { wall: w, projX: round3(projX), projZ: round3(projZ), dist, t };
    }
  }

  return best;
}

/**
 * Checks if two rooms overlap strictly in area (beyond wall contact tolerance).
 */
export function roomsOverlap(a: Room, b: Room): boolean {
  const margin = 0.05;
  return (
    a.x + margin < b.x + b.width &&
    a.x + a.width - margin > b.x &&
    a.z + margin < b.z + b.depth &&
    a.z + a.depth - margin > b.z
  );
}
