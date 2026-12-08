import React from 'react';
import {
  Compass,
  Pause,
  Play,
  Sun,
  Sunrise,
  Sunset,
} from 'lucide-react';
import {
  DaylightLevel,
  RoomDaylightReport,
  SolarPosition,
  SunSettings,
} from '../types/floorPlan';
import {
  MONTH_NAMES_TR,
  formatHour,
  getCompassLabel,
} from '../engine/daylightEngine';

interface RightPanelProps {
  sunSettings: SunSettings;
  onChangeSun: (patch: Partial<SunSettings>) => void;
  solar: SolarPosition;
  reports: RoomDaylightReport[];
  isPlaying: boolean;
  onTogglePlay: () => void;
  onSelectRoom: (roomId: string) => void;
}

const SEASONS = [
  { label: 'Kış', month: 12 },
  { label: 'İlkbahar', month: 3 },
  { label: 'Yaz', month: 6 },
  { label: 'Sonbahar', month: 9 },
];

const LEVEL_STYLES: Record<
  DaylightLevel,
  { label: string; badge: string }
> = {
  high: {
    label: 'Yüksek',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  medium: {
    label: 'Orta',
    badge: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  low: {
    label: 'Düşük',
    badge: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const RightPanel: React.FC<RightPanelProps> = ({
  sunSettings,
  onChangeSun,
  solar,
  reports,
  isPlaying,
  onTogglePlay,
  onSelectRoom,
}) => {
  const avgHouseLux =
    reports.length > 0
      ? Math.round(reports.reduce((s, r) => s + r.currentLux, 0) / reports.length)
      : 0;

  return (
    <aside className="w-80 shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        {/* 1. Solar Simulation Controls */}
        <section className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-amber-700 flex items-center gap-1.5">
              <Sun className="w-4 h-4 text-amber-500" />
              Güneş & Gün Işığı
            </h3>
            <button
              onClick={onTogglePlay}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                isPlaying
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
              }`}
            >
              {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {isPlaying ? 'Durdur' : 'Simüle Et'}
            </button>
          </div>

          {/* Time of Day Slider */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-600 flex items-center gap-1">
                <Sunrise className="w-3.5 h-3.5 text-amber-500" />
                Günün Saati
              </span>
              <span className="font-mono font-bold text-amber-600 text-sm">
                {formatHour(sunSettings.hour)}
              </span>
            </div>
            <input
              type="range"
              min={6}
              max={20}
              step={0.25}
              value={sunSettings.hour}
              onChange={(e) => onChangeSun({ hour: Number(e.target.value) })}
              className="w-full"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-0.5">
              <span>06:00</span>
              <span>12:00</span>
              <span>16:00</span>
              <span className="flex items-center gap-0.5">
                20:00 <Sunset className="w-3 h-3" />
              </span>
            </div>
          </div>

          {/* Season & Month */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1.5">
              <span>Mevsim / Ay</span>
              <span className="text-slate-900 font-semibold">
                {MONTH_NAMES_TR[sunSettings.month - 1]}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1 mb-2">
              {SEASONS.map((s) => (
                <button
                  key={s.label}
                  onClick={() => onChangeSun({ month: s.month })}
                  className={`py-1 rounded-md text-[11px] font-medium transition ${
                    sunSettings.month === s.month
                      ? 'bg-amber-100 text-amber-900 border border-amber-300'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <select
              value={sunSettings.month}
              onChange={(e) => onChangeSun({ month: Number(e.target.value) })}
              className="w-full bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs text-slate-800"
            >
              {MONTH_NAMES_TR.map((m, i) => (
                <option key={m} value={i + 1}>
                  {i + 1}. {m}
                </option>
              ))}
            </select>
          </div>

          {/* Building North Orientation */}
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
              <span className="flex items-center gap-1">
                <Compass className="w-3.5 h-3.5 text-rose-500" />
                Bina Kuzey Açısı
              </span>
              <span className="font-mono font-semibold text-slate-800">
                {sunSettings.northAngle}° ({getCompassLabel(sunSettings.northAngle)})
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={355}
              step={5}
              value={sunSettings.northAngle}
              onChange={(e) => onChangeSun({ northAngle: Number(e.target.value) })}
              className="w-full"
            />
            <div className="grid grid-cols-4 gap-1 mt-1">
              {[
                { label: 'Kuzey 0°', val: 0 },
                { label: 'Doğu 90°', val: 90 },
                { label: 'Güney 180°', val: 180 },
                { label: 'Batı 270°', val: 270 },
              ].map((d) => (
                <button
                  key={d.val}
                  onClick={() => onChangeSun({ northAngle: d.val })}
                  className="py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-[10px] text-slate-700"
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          {/* Solar Telemetry */}
          <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-200 text-center">
            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1">
              <div className="text-[9px] uppercase text-slate-500">Yükseklik</div>
              <div className="text-xs font-mono font-semibold text-amber-600">
                {solar.elevationDeg.toFixed(1)}°
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1">
              <div className="text-[9px] uppercase text-slate-500">Azimut</div>
              <div className="text-xs font-mono font-semibold text-sky-600">
                {solar.azimuthDeg.toFixed(0)}°
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg py-1.5 px-1">
              <div className="text-[9px] uppercase text-slate-500">Ort. Lux</div>
              <div className="text-xs font-mono font-semibold text-emerald-600">
                {avgHouseLux} lx
              </div>
            </div>
          </div>
        </section>

        {/* 2. Per-Room Daylight Report */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Oda Gün Işığı Raporu
            </h3>
            <span className="text-[10px] text-slate-500">06:00–20:00</span>
          </div>

          <div className="space-y-2">
            {reports.map((rep) => {
              const st = LEVEL_STYLES[rep.level];
              const maxHourly = Math.max(800, rep.peakLux);
              return (
                <div
                  key={rep.roomId}
                  onClick={() => onSelectRoom(rep.roomId)}
                  className="bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl p-2.5 cursor-pointer transition space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        {rep.roomName}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {rep.areaSqm} m² • {rep.windowCount} pencere ({rep.totalWindowAreaSqm} m²)
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${st.badge}`}
                    >
                      {st.label}
                    </span>
                  </div>

                  {/* Current Lux & Sunlit Hours */}
                  <div className="flex items-center justify-between text-[11px] font-mono">
                    <span className="text-amber-600 font-semibold">
                      Şimdi: {rep.currentLux} lux
                    </span>
                    <span className="text-slate-600">
                      Güneşlenme: <strong className="text-slate-900">{rep.sunlitHours} sa</strong>
                    </span>
                  </div>

                  {/* Mini Hourly Bar Sparkline (06:00 - 20:00) */}
                  <div className="flex items-end gap-[2px] h-8 pt-1">
                    {rep.hourly.map((pt) => {
                      const pct = Math.max(8, Math.min(100, (pt.lux / maxHourly) * 100));
                      const isNow = Math.round(sunSettings.hour) === pt.hour;
                      return (
                        <div
                          key={pt.hour}
                          title={`${String(pt.hour).padStart(2, '0')}:00 — ${pt.lux} lux`}
                          className={`flex-1 rounded-t-sm transition-all ${
                            isNow
                              ? 'bg-amber-500 shadow-[0_0_5px_rgba(245,158,11,0.7)]'
                              : pt.directSun
                              ? 'bg-orange-400/80'
                              : 'bg-sky-400/60'
                          }`}
                          style={{ height: `${pct}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
};
