import * as THREE from 'three';
import {
  HeatmapCell,
  Opening,
  ROOM_TYPE_META,
  Room,
  SolarPosition,
  WallSegment,
} from '../types/floorPlan';
import { findNearestWall } from './wallSolver';
import { heatmapColor } from './daylightEngine';

export type CeilingMode = 'hidden' | 'cutaway' | 'solid';

export interface WallCollider2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface WallOpeningSlice {
  opening: Opening;
  uStart: number; // distance from wall start
  uEnd: number;
}

function getWallOpenings(wall: WallSegment, openings: Opening[]): WallOpeningSlice[] {
  const list: WallOpeningSlice[] = [];
  for (const o of openings) {
    if (o.orientation !== wall.orientation) continue;
    const hit = findNearestWall([wall], o.x, o.z, 0.16);
    if (!hit) continue;
    const centerU = wall.orientation === 'horizontal' ? o.x - wall.x1 : o.z - wall.z1;
    const uStart = Math.max(0.05, centerU - o.width / 2);
    const uEnd = Math.min(wall.length - 0.05, centerU + o.width / 2);
    if (uEnd - uStart > 0.2) {
      list.push({ opening: o, uStart, uEnd });
    }
  }
  list.sort((a, b) => a.uStart - b.uStart);
  return list;
}

/**
 * Computes 2D wall collision boxes for First-Person Walk Mode.
 * Solid wall piers block movement; door openings are left passable!
 */
export function buildWalkColliders(walls: WallSegment[], openings: Opening[]): WallCollider2D[] {
  const boxes: WallCollider2D[] = [];
  const halfPad = 0.08;

  for (const wall of walls) {
    const halfT = wall.thickness / 2 + halfPad;
    const slices = getWallOpenings(wall, openings).filter((s) => s.opening.kind === 'door');

    const addSpan = (u0: number, u1: number) => {
      if (u1 - u0 < 0.06) return;
      if (wall.orientation === 'horizontal') {
        boxes.push({
          minX: wall.x1 + u0,
          maxX: wall.x1 + u1,
          minZ: wall.z1 - halfT,
          maxZ: wall.z1 + halfT,
        });
      } else {
        boxes.push({
          minX: wall.x1 - halfT,
          maxX: wall.x1 + halfT,
          minZ: wall.z1 + u0,
          maxZ: wall.z1 + u1,
        });
      }
    };

    if (wall.isBalconyRailing || slices.length === 0) {
      addSpan(0, wall.length);
      continue;
    }

    let cursor = 0;
    for (const s of slices) {
      if (s.uStart > cursor) {
        addSpan(cursor, s.uStart);
      }
      cursor = Math.max(cursor, s.uEnd);
    }
    if (cursor < wall.length) {
      addSpan(cursor, wall.length);
    }
  }

  return boxes;
}

/**
 * Builds the complete Three.js Group for rooms, floors, ceilings, walls with cutouts,
 * doors, windows, railings, and optional 3D heatmap overlay.
 */
export function buildFloorPlan3DGroup(
  rooms: Room[],
  walls: WallSegment[],
  openings: Opening[],
  ceilingMode: CeilingMode,
  heatmap: HeatmapCell[],
  showHeatmap: boolean
): THREE.Group {
  const root = new THREE.Group();

  // Shared materials
  const extWallMat = new THREE.MeshStandardMaterial({
    color: 0xe8e4dc,
    roughness: 0.85,
    metalness: 0.02,
  });
  const intWallMat = new THREE.MeshStandardMaterial({
    color: 0xf4f1ea,
    roughness: 0.88,
    metalness: 0.01,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.35,
  });
  const woodDoorMat = new THREE.MeshStandardMaterial({
    color: 0x9c6b43,
    roughness: 0.65,
    metalness: 0.05,
  });
  const entryDoorMat = new THREE.MeshStandardMaterial({
    color: 0x3f2e21,
    roughness: 0.55,
    metalness: 0.15,
  });
  const handleMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.25,
    metalness: 0.85,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.28,
    roughness: 0.08,
    metalness: 0.1,
    side: THREE.DoubleSide,
  });
  const ceilingSolidMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const ceilingCutawayMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    transparent: true,
    opacity: 0.12,
    roughness: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // 1. Floors & Ceilings
  for (const room of rooms) {
    const meta = ROOM_TYPE_META[room.type];
    const floorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(meta.floorColor3D),
      roughness: room.type === 'bathroom' || room.type === 'kitchen' ? 0.55 : 0.78,
      metalness: 0.03,
    });
    const floorGeo = new THREE.BoxGeometry(room.width, 0.14, room.depth);
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(room.x + room.width / 2, -0.07, room.z + room.depth / 2);
    floorMesh.receiveShadow = true;
    floorMesh.castShadow = true;
    root.add(floorMesh);

    // Subtle baseboard border
    if (!meta.isExteriorOpen && ceilingMode !== 'hidden') {
      const ceilGeo = new THREE.BoxGeometry(room.width + 0.08, 0.12, room.depth + 0.08);
      const ceilMesh = new THREE.Mesh(
        ceilGeo,
        ceilingMode === 'solid' ? ceilingSolidMat : ceilingCutawayMat
      );
      ceilMesh.position.set(
        room.x + room.width / 2,
        room.height + 0.06,
        room.z + room.depth / 2
      );
      // Both solid and cutaway ceilings cast realistic roof shadows so light enters through windows!
      ceilMesh.castShadow = true;
      ceilMesh.receiveShadow = ceilingMode === 'solid';
      root.add(ceilMesh);
    }
  }

  // 2. Walls (with true geometric cutouts for doors and windows)
  for (const wall of walls) {
    const isHoriz = wall.orientation === 'horizontal';
    const mat = wall.isExterior ? extWallMat : intWallMat;

    // Helper to add a box in wall-local coordinates (u along wall, y vertical, depth = thickness)
    const addWallBox = (u0: number, u1: number, y0: number, y1: number, thickness = wall.thickness, m: THREE.Material = mat, cast = true) => {
      const span = u1 - u0;
      const h = y1 - y0;
      if (span <= 0.01 || h <= 0.01) return;
      const uMid = (u0 + u1) / 2;
      const yMid = (y0 + y1) / 2;
      const geo = isHoriz
        ? new THREE.BoxGeometry(span, h, thickness)
        : new THREE.BoxGeometry(thickness, h, span);
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(
        isHoriz ? wall.x1 + uMid : wall.x1,
        yMid,
        isHoriz ? wall.z1 : wall.z1 + uMid
      );
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      root.add(mesh);
    };

    if (wall.isBalconyRailing) {
      // Low concrete curb + glass balustrade + top metal handrail
      addWallBox(0, wall.length, 0, 0.16, 0.14, extWallMat, true);
      addWallBox(0, wall.length, 0.16, 1.0, 0.03, glassMat, false);
      addWallBox(0, wall.length, 1.0, 1.06, 0.07, frameMat, true);
      const posts = Math.max(2, Math.ceil(wall.length / 1.4) + 1);
      for (let i = 0; i < posts; i++) {
        const u = (i / (posts - 1)) * wall.length;
        addWallBox(Math.max(0, u - 0.03), Math.min(wall.length, u + 0.03), 0.16, 1.05, 0.06, frameMat, true);
      }
      continue;
    }

    const slices = getWallOpenings(wall, openings);
    let cursor = 0;

    for (const slice of slices) {
      const { opening: o, uStart, uEnd } = slice;
      // Full-height pier before opening
      if (uStart > cursor + 0.01) {
        addWallBox(cursor, uStart, 0, wall.height);
      }

      // Wall below sill (windows)
      if (o.sillHeight > 0.02) {
        addWallBox(uStart, uEnd, 0, o.sillHeight);
      }

      // Lintel above opening
      const topY = Math.min(wall.height, o.sillHeight + o.height);
      if (wall.height - topY > 0.02) {
        addWallBox(uStart, uEnd, topY, wall.height);
      }

      // Architectural frame & glazing / door leaf
      const frameT = 0.055;
      const frameDepth = wall.thickness + 0.03;

      if (o.kind === 'window') {
        // Perimeter window frame
        addWallBox(uStart, uStart + frameT, o.sillHeight, topY, frameDepth, frameMat, true);
        addWallBox(uEnd - frameT, uEnd, o.sillHeight, topY, frameDepth, frameMat, true);
        addWallBox(uStart, uEnd, o.sillHeight, o.sillHeight + frameT, frameDepth + 0.04, frameMat, true);
        addWallBox(uStart, uEnd, topY - frameT, topY, frameDepth, frameMat, true);

        // Center mullion for wider windows
        if (o.width >= 1.2) {
          const mid = (uStart + uEnd) / 2;
          addWallBox(mid - 0.02, mid + 0.02, o.sillHeight + frameT, topY - frameT, 0.05, frameMat, true);
        }

        // Glazing pane (does NOT cast shadow so sunlight streams inside!)
        addWallBox(
          uStart + frameT,
          uEnd - frameT,
          o.sillHeight + frameT,
          topY - frameT,
          0.02,
          glassMat,
          false
        );
      } else {
        // Door frame
        addWallBox(uStart, uStart + frameT, 0, topY, frameDepth, frameMat, true);
        addWallBox(uEnd - frameT, uEnd, 0, topY, frameDepth, frameMat, true);
        addWallBox(uStart, uEnd, topY - frameT, topY, frameDepth, frameMat, true);

        // Door leaf (slightly open at 55° so you can see the door AND walk through!)
        if (o.doorType !== 'opening') {
          const leafWidth = Math.max(0.4, uEnd - uStart - frameT * 2);
          const leafHeight = Math.max(1.5, topY - frameT - 0.02);
          const leafThick = 0.045;
          const hinge = o.hingeSide ?? 'start';
          const swing = o.swingDir ?? 1;

          const pivot = new THREE.Group();
          const hingeU = hinge === 'start' ? uStart + frameT : uEnd - frameT;
          pivot.position.set(
            isHoriz ? wall.x1 + hingeU : wall.x1,
            0,
            isHoriz ? wall.z1 : wall.z1 + hingeU
          );

          const isGlazed = o.doorType === 'balcony';
          const dMat =
            o.doorType === 'entry'
              ? entryDoorMat
              : isGlazed
              ? frameMat
              : woodDoorMat;

          const leafGeo = new THREE.BoxGeometry(leafWidth, leafHeight, leafThick);
          const leafMesh = new THREE.Mesh(leafGeo, dMat);
          const dirSign = hinge === 'start' ? 1 : -1;
          leafMesh.position.set(dirSign * (leafWidth / 2), leafHeight / 2 + 0.01, 0);
          leafMesh.castShadow = true;
          leafMesh.receiveShadow = true;
          pivot.add(leafMesh);

          // Door handle
          const handleGeo = new THREE.BoxGeometry(0.11, 0.025, 0.09);
          const handle = new THREE.Mesh(handleGeo, handleMat);
          handle.position.set(dirSign * (leafWidth - 0.12), 1.0, 0);
          pivot.add(handle);

          // Rotate pivot to match wall orientation + swing open ~62 degrees
          const openAngle = 1.08; // ~62°
          if (isHoriz) {
            pivot.rotation.y = -swing * dirSign * openAngle;
          } else {
            pivot.rotation.y = -Math.PI / 2 + swing * dirSign * openAngle;
          }

          root.add(pivot);
        }
      }

      cursor = Math.max(cursor, uEnd);
    }

    // Remaining pier after last opening
    if (cursor < wall.length - 0.01) {
      addWallBox(cursor, wall.length, 0, wall.height);
    }
  }

  // 3. Optional 3D Heatmap Overlay
  if (showHeatmap && heatmap.length > 0) {
    const hmGroup = new THREE.Group();
    for (const cell of heatmap) {
      const geo = new THREE.PlaneGeometry(cell.size * 0.98, cell.size * 0.98);
      const colStr = heatmapColor(cell.normalized, 1);
      // Extract rgb from rgba(...)
      const match = colStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      const color = match
        ? new THREE.Color(
            Number(match[1]) / 255,
            Number(match[2]) / 255,
            Number(match[3]) / 255
          )
        : new THREE.Color(0xfbbf24);
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cell.x + cell.size / 2, 0.018, cell.z + cell.size / 2);
      hmGroup.add(mesh);
    }
    root.add(hmGroup);
  }

  return root;
}

/**
 * Builds translucent volumetric sunbeams streaming through exterior windows
 * onto the interior floor according to the real-time solar vector.
 */
export function buildSunbeamsGroup(
  walls: WallSegment[],
  openings: Opening[],
  solar: SolarPosition
): THREE.Group {
  const group = new THREE.Group();
  if (!solar.isDaytime || solar.dirY < 0.06 || solar.intensity < 0.08) {
    return group;
  }

  // Light travels FROM sun TOWARD scene: rayDir = (-dirX, -dirY, -dirZ)
  const rx = -solar.dirX;
  const ry = -solar.dirY;
  const rz = -solar.dirZ;

  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(solar.sunColor),
    transparent: true,
    opacity: 0.13 * solar.intensity,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const patchMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(solar.sunColor),
    transparent: true,
    opacity: 0.24 * solar.intensity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  for (const o of openings) {
    if (o.kind !== 'window' && o.doorType !== 'balcony') continue;
    const hit = findNearestWall(walls, o.x, o.z, 0.2);
    if (!hit) continue;
    const w = hit.wall;
    if (!w.isExterior && o.doorType !== 'balcony') continue;

    // Check if sun shines into this window's outward side
    const sunDot = solar.dirX * w.normalX + solar.dirZ * w.normalZ;
    if (w.isExterior && sunDot <= 0.08) continue;

    const halfW = o.width / 2;
    const isHoriz = o.orientation === 'horizontal';
    const yBot = Math.max(0.05, o.sillHeight);
    const yTop = o.sillHeight + o.height;

    // 4 corners of the window in world space
    const c1 = new THREE.Vector3(isHoriz ? o.x - halfW : o.x, yBot, isHoriz ? o.z : o.z - halfW);
    const c2 = new THREE.Vector3(isHoriz ? o.x + halfW : o.x, yBot, isHoriz ? o.z : o.z + halfW);
    const c3 = new THREE.Vector3(isHoriz ? o.x + halfW : o.x, yTop, isHoriz ? o.z : o.z + halfW);
    const c4 = new THREE.Vector3(isHoriz ? o.x - halfW : o.x, yTop, isHoriz ? o.z : o.z - halfW);

    // Project each corner onto floor y = 0.025 (clamped max travel distance 5.5m)
    const projectToFloor = (p: THREE.Vector3) => {
      const t = Math.min(5.5, (p.y - 0.025) / Math.max(0.08, -ry));
      return new THREE.Vector3(p.x + rx * t, Math.max(0.025, p.y + ry * t), p.z + rz * t);
    };

    const p1 = projectToFloor(c1);
    const p2 = projectToFloor(c2);
    const p3 = projectToFloor(c3);
    const p4 = projectToFloor(c4);

    // Build 4-sided light frustum + floor sunlight patch
    const addQuad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, mat: THREE.Material) => {
      const geo = new THREE.BufferGeometry();
      const verts = new Float32Array([
        a.x, a.y, a.z,
        b.x, b.y, b.z,
        c.x, c.y, c.z,
        a.x, a.y, a.z,
        c.x, c.y, c.z,
        d.x, d.y, d.z,
      ]);
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      group.add(new THREE.Mesh(geo, mat));
    };

    // Light shaft sides
    addQuad(c1, c2, p2, p1, beamMat);
    addQuad(c2, c3, p3, p2, beamMat);
    addQuad(c3, c4, p4, p3, beamMat);
    addQuad(c4, c1, p1, p4, beamMat);

    // Floor sunlit patch
    addQuad(p1, p2, p3, p4, patchMat);
  }

  return group;
}
