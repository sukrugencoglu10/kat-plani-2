import React, { useRef } from 'react';
import {
  Box,
  Download,
  Image as ImageIcon,
  LayoutGrid,
  Redo2,
  Sparkles,
  Sun,
  Undo2,
  Upload,
} from 'lucide-react';
import { AppMode } from '../types/floorPlan';
import { PRESET_BUILDERS } from '../data/presets';

interface TopBarProps {
  mode: AppMode;
  onChangeMode: (mode: AppMode) => void;
  onLoadPreset: (presetId: string) => void;
  onAutoLayout: () => void;
  onExportJSON: () => void;
  onImportJSON: (file: File) => void;
  onExportPNG: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  totalArea: number;
  roomCount: number;
  issueCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  mode,
  onChangeMode,
  onLoadPreset,
  onAutoLayout,
  onExportJSON,
  onImportJSON,
  onExportPNG,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  totalArea,
  roomCount,
  issueCount,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <header className="h-14 shrink-0 bg-white/95 border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2 z-20 shadow-xs">
      {/* Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center shadow-sm shadow-amber-500/20 shrink-0">
          <Sun className="w-4.5 h-4.5 text-white" />
        </div>
        <div className="leading-tight truncate">
          <div className="text-sm font-bold tracking-tight text-slate-900 flex items-center gap-1.5">
            <span>LuminaPlan</span>
            <span className="hidden md:inline text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
              2D→3D
            </span>
          </div>
          <div className="text-[11px] text-slate-500 hidden sm:block">
            {roomCount} oda • {totalArea.toFixed(1)} m²
            {issueCount > 0 && (
              <span className="ml-2 text-rose-600 font-medium">• {issueCount} uyarı</span>
            )}
          </div>
        </div>
      </div>

      {/* Main Mode Switcher */}
      <div className="flex items-center bg-slate-100 border border-slate-200 rounded-xl p-1 gap-1">
        <button
          onClick={() => onChangeMode('2d')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            mode === '2d'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">2D Editör</span>
          <span className="sm:hidden">2D</span>
        </button>
        <button
          onClick={() => onChangeMode('3d')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            mode === '3d'
              ? 'bg-amber-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          <Box className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">3B Görünüm</span>
          <span className="sm:hidden">3B</span>
        </button>
        <button
          onClick={() => onChangeMode('daylight')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
            mode === 'daylight'
              ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-sm'
              : 'text-slate-700 hover:bg-white'
          }`}
        >
          <Sun className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Gün Işığı</span>
        </button>
      </div>

      {/* Right Tools: Undo/Redo, Presets, Auto-Layout, Save/Load/PNG */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center bg-slate-100 border border-slate-200 rounded-lg p-0.5">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            className="p-1.5 rounded-md text-slate-700 hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent transition"
            title="Geri Al (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            className="p-1.5 rounded-md text-slate-700 hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent transition"
            title="Yinele (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <select
          aria-label="Örnek Plan Seç"
          defaultValue="modern-2plus1"
          onChange={(e) => onLoadPreset(e.target.value)}
          className="hidden lg:block bg-slate-50 border border-slate-300 text-slate-800 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-amber-500"
        >
          {PRESET_BUILDERS.map((p) => (
            <option key={p.id} value={p.id}>
              Şablon: {p.label}
            </option>
          ))}
        </select>

        <button
          onClick={onAutoLayout}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 transition"
          title="Komşuluk ve cephe kurallarına göre kapı ve pencereleri otomatik yerleştir"
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
          <span className="hidden xl:inline">Oto Kapı/Pencere</span>
        </button>

        <button
          onClick={onExportPNG}
          className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 flex items-center gap-1.5 transition"
          title="Görünümü PNG olarak indir"
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">PNG</span>
        </button>

        <button
          onClick={onExportJSON}
          className="p-1.5 rounded-lg text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition"
          title="Planı JSON olarak kaydet"
        >
          <Download className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => fileInputRef.current?.click()}
          className="p-1.5 rounded-lg text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 transition"
          title="JSON plan dosyası yükle"
        >
          <Upload className="w-3.5 h-3.5" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onImportJSON(file);
              e.target.value = '';
            }
          }}
        />
      </div>
    </header>
  );
};
