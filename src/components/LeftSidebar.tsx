import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DoorOpen,
  FlipHorizontal,
  FlipVertical,
  PanelTop,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DoorSubType,
  Opening,
  ROOM_TYPE_META,
  Room,
  RoomType,
  ValidationIssue,
} from '../types/floorPlan';

interface LeftSidebarProps {
  rooms: Room[];
  openings: Opening[];
  issues: ValidationIssue[];
  selectedId: string | null;
  selectedKind: 'room' | 'opening' | null;
  onSelect: (id: string | null, kind: 'room' | 'opening' | null) => void;
  onAddRoom: (type: RoomType) => void;
  onUpdateRoom: (id: string, patch: Partial<Room>) => void;
  onDeleteRoom: (id: string) => void;
  onUpdateOpening: (id: string, patch: Partial<Opening>) => void;
  onDeleteOpening: (id: string) => void;
}

const ROOM_TYPES_ORDER: RoomType[] = [
  'living',
  'bedroom',
  'kitchen',
  'bathroom',
  'corridor',
  'entrance',
  'study',
  'balcony',
];

const DOOR_SUBTYPES: { value: DoorSubType; label: string }[] = [
  { value: 'interior', label: 'Oda Kapısı' },
  { value: 'entry', label: 'Daire Giriş Kapısı' },
  { value: 'wet', label: 'Islak Hacim (Banyo)' },
  { value: 'opening', label: 'Geçiş Boşluğu (Kapısız)' },
  { value: 'balcony', label: 'Balkon Kapısı' },
];

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  rooms,
  openings,
  issues,
  selectedId,
  selectedKind,
  onSelect,
  onAddRoom,
  onUpdateRoom,
  onDeleteRoom,
  onUpdateOpening,
  onDeleteOpening,
}) => {
  const selectedRoom =
    selectedKind === 'room' ? rooms.find((r) => r.id === selectedId) ?? null : null;
  const selectedOpening =
    selectedKind === 'opening' ? openings.find((o) => o.id === selectedId) ?? null : null;

  return (
    <aside className="w-72 shrink-0 bg-white border-r border-slate-200 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* 1. Add Room Section */}
        <section>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-amber-500" />
            Oda Ekle
          </h3>
          <div className="grid grid-cols-2 gap-1.5">
            {ROOM_TYPES_ORDER.map((type) => {
              const meta = ROOM_TYPE_META[type];
              return (
                <button
                  key={type}
                  onClick={() => onAddRoom(type)}
                  className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 hover:border-slate-300 text-left transition group"
                >
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: meta.stroke2D }}
                  />
                  <span className="text-xs text-slate-700 group-hover:text-slate-900 font-medium truncate">
                    {meta.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Selected Room Inspector */}
        {selectedRoom && (
          <section className="bg-amber-50/50 border border-amber-200 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-800">Seçili Oda</span>
              <button
                onClick={() => onDeleteRoom(selectedRoom.id)}
                className="p-1 rounded-md text-rose-600 hover:bg-rose-100 transition"
                title="Odayı Sil"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div>
              <label className="block text-[10px] font-medium text-slate-600 mb-1">Oda Adı</label>
              <input
                type="text"
                value={selectedRoom.name}
                onChange={(e) => onUpdateRoom(selectedRoom.id, { name: e.target.value })}
                className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-medium text-slate-600 mb-1">Oda Tipi</label>
              <select
                value={selectedRoom.type}
                onChange={(e) =>
                  onUpdateRoom(selectedRoom.id, { type: e.target.value as RoomType })
                }
                className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-900 focus:outline-none focus:border-amber-500"
              >
                {ROOM_TYPES_ORDER.map((t) => (
                  <option key={t} value={t}>
                    {ROOM_TYPE_META[t].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-medium text-slate-600 mb-1">Genişlik (m)</label>
                <input
                  type="number"
                  step={0.1}
                  min={1.2}
                  max={20}
                  value={selectedRoom.width}
                  onChange={(e) =>
                    onUpdateRoom(selectedRoom.id, {
                      width: Math.max(1.2, Number(e.target.value) || 1.2),
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 mb-1">Derinlik (m)</label>
                <input
                  type="number"
                  step={0.1}
                  min={1.2}
                  max={20}
                  value={selectedRoom.depth}
                  onChange={(e) =>
                    onUpdateRoom(selectedRoom.id, {
                      depth: Math.max(1.2, Number(e.target.value) || 1.2),
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 mb-1">Konum X (m)</label>
                <input
                  type="number"
                  step={0.1}
                  value={selectedRoom.x}
                  onChange={(e) =>
                    onUpdateRoom(selectedRoom.id, { x: Number(e.target.value) || 0 })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 mb-1">Konum Z (m)</label>
                <input
                  type="number"
                  step={0.1}
                  value={selectedRoom.z}
                  onChange={(e) =>
                    onUpdateRoom(selectedRoom.id, { z: Number(e.target.value) || 0 })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-slate-600 mb-1">
                <span>Tavan Yüksekliği</span>
                <span className="font-mono font-semibold text-slate-900">
                  {selectedRoom.height.toFixed(2)} m
                </span>
              </div>
              <input
                type="range"
                min={2.2}
                max={4.2}
                step={0.05}
                value={selectedRoom.height}
                onChange={(e) =>
                  onUpdateRoom(selectedRoom.id, { height: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>

            <div className="text-[11px] text-slate-600 flex justify-between pt-1 border-t border-amber-200/80">
              <span>Net Alan:</span>
              <span className="font-mono font-semibold text-amber-700">
                {(selectedRoom.width * selectedRoom.depth).toFixed(2)} m²
              </span>
            </div>
          </section>
        )}

        {/* 3. Selected Door / Window Inspector */}
        {selectedOpening && (
          <section className="bg-sky-50/60 border border-sky-200 rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-800 flex items-center gap-1.5">
                {selectedOpening.kind === 'door' ? (
                  <DoorOpen className="w-3.5 h-3.5" />
                ) : (
                  <PanelTop className="w-3.5 h-3.5" />
                )}
                {selectedOpening.kind === 'door' ? 'Seçili Kapı' : 'Seçili Pencere'}
              </span>
              <button
                onClick={() => onDeleteOpening(selectedOpening.id)}
                className="p-1 rounded-md text-rose-600 hover:bg-rose-100 transition"
                title="Sil"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {selectedOpening.kind === 'door' && (
              <>
                <div>
                  <label className="block text-[10px] font-medium text-slate-600 mb-1">Kapı Tipi</label>
                  <select
                    value={selectedOpening.doorType ?? 'interior'}
                    onChange={(e) =>
                      onUpdateOpening(selectedOpening.id, {
                        doorType: e.target.value as DoorSubType,
                        isAuto: false,
                      })
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-900"
                  >
                    {DOOR_SUBTYPES.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedOpening.doorType !== 'opening' && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      onClick={() =>
                        onUpdateOpening(selectedOpening.id, {
                          swingDir: selectedOpening.swingDir === 1 ? -1 : 1,
                          isAuto: false,
                        })
                      }
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 border border-slate-300"
                    >
                      <FlipVertical className="w-3.5 h-3.5" />
                      Yön Çevir
                    </button>
                    <button
                      onClick={() =>
                        onUpdateOpening(selectedOpening.id, {
                          hingeSide: selectedOpening.hingeSide === 'start' ? 'end' : 'start',
                          isAuto: false,
                        })
                      }
                      className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 border border-slate-300"
                    >
                      <FlipHorizontal className="w-3.5 h-3.5" />
                      Menteşe
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] font-medium text-slate-600 mb-1">Genişlik (m)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0.5}
                  max={4.0}
                  value={selectedOpening.width}
                  onChange={(e) =>
                    onUpdateOpening(selectedOpening.id, {
                      width: Math.max(0.5, Number(e.target.value) || 0.8),
                      isAuto: false,
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium text-slate-600 mb-1">Yükseklik (m)</label>
                <input
                  type="number"
                  step={0.05}
                  min={0.5}
                  max={2.6}
                  value={selectedOpening.height}
                  onChange={(e) =>
                    onUpdateOpening(selectedOpening.id, {
                      height: Math.max(0.5, Number(e.target.value) || 1.2),
                      isAuto: false,
                    })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs font-mono text-slate-900"
                />
              </div>
            </div>

            {selectedOpening.kind === 'window' && (
              <div>
                <div className="flex justify-between text-[10px] text-slate-600 mb-1">
                  <span>Parapet Yüksekliği</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {selectedOpening.sillHeight.toFixed(2)} m
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.8}
                  step={0.05}
                  value={selectedOpening.sillHeight}
                  onChange={(e) =>
                    onUpdateOpening(selectedOpening.id, {
                      sillHeight: Number(e.target.value),
                      isAuto: false,
                    })
                  }
                  className="w-full"
                />
              </div>
            )}

            <div className="text-[10px] text-slate-500">
              İpucu: 2D planda duvar boyunca sürükleyerek taşıyabilirsiniz.
            </div>
          </section>
        )}

        {/* 4. Validation Warnings & Status */}
        <section>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2 flex items-center justify-between">
            <span>Mimari Kontrol</span>
            {issues.length === 0 ? (
              <span className="text-emerald-600 flex items-center gap-1 normal-case font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5" /> Sorun Yok
              </span>
            ) : (
              <span className="text-rose-600 font-mono font-semibold">{issues.length}</span>
            )}
          </h3>
          {issues.length > 0 && (
            <div className="space-y-1.5">
              {issues.map((iss) => (
                <button
                  key={iss.id}
                  onClick={() => {
                    const tid = iss.targetIds[0];
                    if (!tid) return;
                    const isRoom = rooms.some((r) => r.id === tid);
                    onSelect(tid, isRoom ? 'room' : 'opening');
                  }}
                  className={`w-full text-left p-2 rounded-lg border text-[11px] flex items-start gap-2 transition ${
                    iss.severity === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                      : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{iss.message}</span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 5. Room List */}
        <section>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Odalar ({rooms.length})
          </h3>
          <div className="space-y-1">
            {rooms.map((r) => {
              const meta = ROOM_TYPE_META[r.type];
              const isSel = selectedKind === 'room' && selectedId === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => onSelect(r.id, 'room')}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition ${
                    isSel
                      ? 'bg-amber-50 border border-amber-300 text-amber-950 font-semibold'
                      : 'bg-slate-50 hover:bg-slate-100 border border-transparent text-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.stroke2D }}
                    />
                    <span className="truncate">{r.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 shrink-0 ml-2">
                    {(r.width * r.depth).toFixed(1)} m²
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
};
