import { FloorPlanData, Room, SunSettings } from '../types/floorPlan';
import { solveWalls } from '../engine/wallSolver';
import { generateAutoOpenings } from '../engine/autoLayout';

const DEFAULT_SUN: SunSettings = {
  hour: 10.5,
  month: 6, // Haziran
  northAngle: 0,
  latitude: 41.0, // İstanbul
};

function buildPreset(name: string, rooms: Room[], sun: SunSettings = DEFAULT_SUN): FloorPlanData {
  const walls = solveWalls(rooms);
  const openings = generateAutoOpenings(rooms, walls, [], false);
  return { name, rooms, openings, sun: { ...sun } };
}

/**
 * 2+1 Modern Daire (Varsayılan Başlangıç Planı)
 * Toplam ~92 m² — Güney cepheli Salon & Balkon, Doğu/Batı Yatak Odaları ve Mutfak
 */
export function createModern2Plus1Preset(): FloorPlanData {
  const rooms: Room[] = [
    // Kuzey kanat (z = 0..3.6)
    {
      id: 'room_kitchen',
      name: 'Mutfak',
      type: 'kitchen',
      x: 0,
      z: 0,
      width: 3.6,
      depth: 3.4,
      height: 2.8,
    },
    {
      id: 'room_entrance',
      name: 'Antre',
      type: 'entrance',
      x: 3.6,
      z: 0,
      width: 2.4,
      depth: 3.4,
      height: 2.75,
    },
    {
      id: 'room_bath',
      name: 'Banyo',
      type: 'bathroom',
      x: 6.0,
      z: 0,
      width: 2.4,
      depth: 3.4,
      height: 2.65,
    },
    {
      id: 'room_bed2',
      name: 'Çalışma / Misafir',
      type: 'study',
      x: 8.4,
      z: 0,
      width: 3.4,
      depth: 3.4,
      height: 2.8,
    },
    // Orta koridor (z = 3.4..4.9)
    {
      id: 'room_corridor',
      name: 'Koridor',
      type: 'corridor',
      x: 3.6,
      z: 3.4,
      width: 4.8,
      depth: 1.5,
      height: 2.75,
    },
    // Güney kanat — Salon (sol-alt), Ebeveyn Yatak Odası (sağ-alt), Balkon (en alt)
    {
      id: 'room_living',
      name: 'Salon',
      type: 'living',
      x: 0,
      z: 3.4,
      width: 5.4,
      depth: 4.8,
      height: 2.85,
    },
    {
      id: 'room_bed1',
      name: 'Ebeveyn Yatak Odası',
      type: 'bedroom',
      x: 5.4,
      z: 4.9,
      width: 6.4,
      depth: 3.3,
      height: 2.8,
    },
    {
      id: 'room_balcony',
      name: 'Güney Balkon',
      type: 'balcony',
      x: 0,
      z: 8.2,
      width: 5.4,
      depth: 1.7,
      height: 2.85,
    },
  ];

  // Fix slight overlap: corridor x=3.6..8.4, z=3.4..4.9 vs living x=0..5.4, z=3.4..8.2!
  // Let's make geometry 100% clean and zero-overlap:
  // Corridor: x=5.4..8.4, z=3.4..4.9 (touches Entrance at x=5.4..6.0? Better: Entrance x=3.6..6.0, Living x=0..5.4 -> shares wall with Kitchen & Entrance!)
  // Let's align X grid cleanly at x = 0, 4.8, 7.6, 11.4!
  const cleanRooms: Room[] = [
    {
      id: 'room_living',
      name: 'Salon',
      type: 'living',
      x: 0,
      z: 3.4,
      width: 5.2,
      depth: 4.6,
      height: 2.85,
    },
    {
      id: 'room_kitchen',
      name: 'Mutfak',
      type: 'kitchen',
      x: 0,
      z: 0,
      width: 3.8,
      depth: 3.4,
      height: 2.8,
    },
    {
      id: 'room_entrance',
      name: 'Antre',
      type: 'entrance',
      x: 3.8,
      z: 0,
      width: 2.6,
      depth: 3.4,
      height: 2.75,
    },
    {
      id: 'room_bath',
      name: 'Banyo',
      type: 'bathroom',
      x: 6.4,
      z: 0,
      width: 2.4,
      depth: 3.4,
      height: 2.65,
    },
    {
      id: 'room_study',
      name: 'Çocuk / Çalışma',
      type: 'study',
      x: 8.8,
      z: 0,
      width: 3.2,
      depth: 3.4,
      height: 2.8,
    },
    {
      id: 'room_corridor',
      name: 'Koridor',
      type: 'corridor',
      x: 5.2,
      z: 3.4,
      width: 6.8,
      depth: 1.4,
      height: 2.75,
    },
    {
      id: 'room_bed1',
      name: 'Ebeveyn Yatak Odası',
      type: 'bedroom',
      x: 5.2,
      z: 4.8,
      width: 4.2,
      depth: 3.2,
      height: 2.8,
    },
    {
      id: 'room_bed2',
      name: 'Yatak Odası 2',
      type: 'bedroom',
      x: 9.4,
      z: 4.8,
      width: 2.6,
      depth: 3.2,
      height: 2.8,
    },
    {
      id: 'room_balcony',
      name: 'Güney Balkon',
      type: 'balcony',
      x: 0,
      z: 8.0,
      width: 5.2,
      depth: 1.6,
      height: 2.85,
    },
  ];
  void rooms;

  return buildPreset('2+1 Modern Daire (Örnek)', cleanRooms);
}

/**
 * 1+1 Kompakt Stüdyo Daire
 */
export function createStudio1Plus1Preset(): FloorPlanData {
  const rooms: Room[] = [
    {
      id: 'st_entrance',
      name: 'Antre',
      type: 'entrance',
      x: 0,
      z: 0,
      width: 2.2,
      depth: 2.2,
      height: 2.75,
    },
    {
      id: 'st_bath',
      name: 'Banyo',
      type: 'bathroom',
      x: 2.2,
      z: 0,
      width: 2.2,
      depth: 2.2,
      height: 2.65,
    },
    {
      id: 'st_kitchen',
      name: 'Açık Mutfak',
      type: 'kitchen',
      x: 4.4,
      z: 0,
      width: 3.2,
      depth: 2.2,
      height: 2.8,
    },
    {
      id: 'st_living',
      name: 'Salon',
      type: 'living',
      x: 3.4,
      z: 2.2,
      width: 4.2,
      depth: 4.0,
      height: 2.85,
    },
    {
      id: 'st_bedroom',
      name: 'Yatak Odası',
      type: 'bedroom',
      x: 0,
      z: 2.2,
      width: 3.4,
      depth: 4.0,
      height: 2.8,
    },
    {
      id: 'st_balcony',
      name: 'Balkon',
      type: 'balcony',
      x: 3.4,
      z: 6.2,
      width: 4.2,
      depth: 1.5,
      height: 2.85,
    },
  ];

  return buildPreset('1+1 Stüdyo Daire', rooms);
}

/**
 * L-Tipi Geniş Villa Katı
 */
export function createVillaPreset(): FloorPlanData {
  const rooms: Room[] = [
    {
      id: 'v_entrance',
      name: 'Giriş Holü',
      type: 'entrance',
      x: 0,
      z: 0,
      width: 3.0,
      depth: 2.6,
      height: 2.9,
    },
    {
      id: 'v_kitchen',
      name: 'Geniş Mutfak',
      type: 'kitchen',
      x: 3.0,
      z: 0,
      width: 4.2,
      depth: 3.8,
      height: 2.9,
    },
    {
      id: 'v_living',
      name: 'Büyük Salon',
      type: 'living',
      x: 7.2,
      z: 0,
      width: 5.4,
      depth: 5.4,
      height: 3.0,
    },
    {
      id: 'v_corridor',
      name: 'İç Koridor',
      type: 'corridor',
      x: 0,
      z: 2.6,
      width: 3.0,
      depth: 4.8,
      height: 2.85,
    },
    {
      id: 'v_bath',
      name: 'Ana Banyo',
      type: 'bathroom',
      x: 3.0,
      z: 3.8,
      width: 2.6,
      depth: 2.4,
      height: 2.75,
    },
    {
      id: 'v_study',
      name: 'Çalışma Odası',
      type: 'study',
      x: 3.0,
      z: 6.2,
      width: 4.2,
      depth: 3.2,
      height: 2.9,
    },
    {
      id: 'v_master',
      name: 'Ebeveyn Süiti',
      type: 'bedroom',
      x: 0,
      z: 7.4,
      width: 3.0,
      depth: 4.0,
      height: 2.9,
    },
    {
      id: 'v_terrace',
      name: 'Teras / Balkon',
      type: 'balcony',
      x: 7.2,
      z: 5.4,
      width: 5.4,
      depth: 2.2,
      height: 3.0,
    },
  ];

  return buildPreset('L-Tipi Geniş Kat Planı', rooms);
}

export const PRESET_BUILDERS = [
  { id: 'modern-2plus1', label: '2+1 Modern Daire', create: createModern2Plus1Preset },
  { id: 'studio-1plus1', label: '1+1 Stüdyo', create: createStudio1Plus1Preset },
  { id: 'villa-l', label: 'L-Tipi Geniş Plan', create: createVillaPreset },
];
