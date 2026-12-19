import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  OctagonAlert,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  CncMode,
  ConversationalParams,
  DemoPreset,
  MaterialId,
  ParsedProgram,
  SimSnapshot,
  StockConfig,
  ToolOffset,
  WorkOffset,
} from '../cnc/types';
import { DEMO_PRESETS, STOCK_MATERIALS } from '../cnc/presets';
import { MpgHandwheel } from './MpgHandwheel';

export interface CncControlDockProps {
  mode: CncMode;
  onModeChange: (m: CncMode) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  snapshot: SimSnapshot;
  parsed: ParsedProgram;
  gcode: string;
  onGcodeChange: (next: string) => void;
  onApplyProgram: () => void;
  activePresetId: string;
  onSelectPreset: (preset: DemoPreset) => void;
  stock: StockConfig;
  onStockChange: (next: StockConfig) => void;
  feedOverride: number;
  onFeedOverrideChange: (val: number) => void;
  spindleOverride: number;
  onSpindleOverrideChange: (val: number) => void;
  showToolpath: boolean;
  onToggleToolpath: () => void;
  singleBlock: boolean;
  onToggleSingleBlock: () => void;
  onCycleStart: () => void;
  onFeedHold: () => void;
  onReset: () => void;
  onToggleEStop: () => void;
  onRunMdiBlock: (line: string) => void;
  onScrubProgress: (frac: number) => void;
  tools: ToolOffset[];
  onUpdateTool: (id: number, patch: Partial<ToolOffset>) => void;
  onMeasureToolAxis: (id: number, axis: 'X' | 'Z', measuredVal: number) => void;
  workOffsets: WorkOffset[];
  onUpdateWorkOffset: (code: 'G54' | 'G55' | 'G56', patch: Partial<WorkOffset>) => void;
  onJogAxis: (axis: 'X' | 'Y' | 'Z' | 'B' | 'C', delta: number) => void;
  onSelectToolManual: (id: number) => void;
  onSpindleCommand: (dir: 0 | 1 | -1, rpm?: number) => void;
  onToggleCoolant: () => void;
  onToggleDoor: () => void;
  onToggleTailstock: () => void;
  onGenerateCycle: (params: ConversationalParams) => void;
  onHomeMachine: () => void;
}

const MODE_TABS: Array<{ id: CncMode; label: string }> = [
  { id: 'AUTO', label: 'AUTO' },
  { id: 'MDI', label: 'MDI / EDIT' },
  { id: 'OFFSET', label: 'OFFSET · G54' },
  { id: 'CYCLE', label: 'CHU TRÌNH' },
  { id: 'JOG', label: 'JOG / MPG' },
];

export const CncControlDock: React.FC<CncControlDockProps> = ({
  mode,
  onModeChange,
  collapsed,
  onToggleCollapse,
  snapshot,
  parsed,
  gcode,
  onGcodeChange,
  onApplyProgram,
  activePresetId,
  onSelectPreset,
  stock,
  onStockChange,
  feedOverride,
  onFeedOverrideChange,
  spindleOverride,
  onSpindleOverrideChange,
  showToolpath,
  onToggleToolpath,
  singleBlock,
  onToggleSingleBlock,
  onCycleStart,
  onFeedHold,
  onReset,
  onToggleEStop,
  onRunMdiBlock,
  onScrubProgress,
  tools,
  onUpdateTool,
  onMeasureToolAxis,
  workOffsets,
  onUpdateWorkOffset,
  onJogAxis,
  onSelectToolManual,
  onSpindleCommand,
  onToggleCoolant,
  onToggleDoor,
  onToggleTailstock,
  onGenerateCycle,
  onHomeMachine,
}) => {
  const [mdiInput, setMdiInput] = useState('G01 X40 Z-45 F0.25');
  const [selectedOffsetToolId, setSelectedOffsetToolId] = useState<number>(1);
  const [measInputX, setMeasInputX] = useState<string>('50.0');
  const [measInputZ, setMeasInputZ] = useState<string>('0.0');
  const [jogStep, setJogStep] = useState<number>(1.0);
  const [mpgAxis, setMpgAxis] = useState<'X' | 'Y' | 'Z' | 'B' | 'C'>('X');
  const [manualRpm, setManualRpm] = useState<number>(1200);
  const [cycleParams, setCycleParams] = useState<ConversationalParams>({
    kind: 'stepped_od',
    stockDia: stock.diameter,
    startZ: 0,
    endZ: -68,
    targetDia: 42,
    taperDia: 52,
    depthOfCut: 3.0,
    feedRate: 0.25,
    spindleRpm: 1350,
    toolId: 1,
    grooveWidth: 3.0,
    threadPitch: 2.0,
    threadDepth: 1.3,
    bAngle: 30,
    cCount: 6,
    holeDia: 8,
    holeDepth: 12,
  });
  const [statusNote, setStatusNote] = useState<string>('');

  const showNote = (msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote(''), 3200);
  };

  const selectedTool = tools.find((t) => t.id === selectedOffsetToolId) ?? tools[0];
  const visibleTab = mode === 'EDIT' ? 'MDI' : mode === 'MPG' || mode === 'REF' ? 'JOG' : mode;

  return (
    <div
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(1180px,96vw)] pointer-events-auto flex flex-col items-center"
      data-testid="cnc-control-dock"
    >
      {/* Top tab strip + collapse toggle handle */}
      <div className="flex items-center justify-between w-full px-1 mb-1">
        <div className="flex items-center gap-0.5 bg-[#121720]/95 border border-slate-700/90 rounded-t-md px-1.5 py-1">
          {MODE_TABS.map((tab) => {
            const active = visibleTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  onModeChange(tab.id);
                  if (collapsed) onToggleCollapse();
                }}
                className={`px-3 py-1 text-[11px] font-semibold tracking-wide rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#1f8fc2] text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
          {statusNote && (
            <span className="ml-3 text-[11px] text-sky-300 font-medium whitespace-nowrap">
              {statusNote}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold bg-[#121720]/95 hover:bg-[#1c2533] text-slate-200 border border-slate-700/90 rounded-t-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {collapsed ? 'Mở bảng CNC' : 'Thu gọn (H)'}
        </button>
      </div>

      {/* Main operator console panel (solid dark slate, zero backdrop-filter over WebGL) */}
      <div className="w-full bg-[#11161e]/96 border border-slate-700/90 rounded-b-md rounded-tr-md shadow-2xl text-slate-100 overflow-hidden">
        {/* Compact always-visible Hardware Action Bar when collapsed */}
        {collapsed ? (
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-2 text-xs">
            <div className="flex items-center gap-5 font-mono tabular-nums">
              <span><strong className="text-sky-400">X Ø</strong> {snapshot.axes.x.toFixed(3)}</span>
              <span><strong className="text-violet-400">Y</strong> {snapshot.axes.y.toFixed(3)}</span>
              <span><strong className="text-emerald-400">Z</strong> {snapshot.axes.z.toFixed(3)}</span>
              <span><strong className="text-amber-400">B°</strong> {snapshot.axes.b.toFixed(2)}</span>
              <span><strong className="text-pink-400">C°</strong> {snapshot.axes.c.toFixed(1)}</span>
              <span className="text-slate-400">|</span>
              <span className="text-amber-300 font-semibold">T0{snapshot.activeToolId}0{snapshot.activeToolId}</span>
              <span className="text-slate-300">S {Math.round(snapshot.spindleRpm)}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCycleStart}
                disabled={snapshot.eStop}
                className="flex items-center gap-1.5 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded text-[11px] cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" /> Chạy
              </button>
              <button
                type="button"
                onClick={onFeedHold}
                className="flex items-center gap-1.5 px-3 py-1 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded text-[11px] cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" /> Giữ
              </button>
              <button
                type="button"
                onClick={onReset}
                className="flex items-center gap-1.5 px-2.5 py-1 bg-slate-700 hover:bg-slate-600 text-white font-semibold rounded text-[11px] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Đặt lại
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] divide-y lg:divide-y-0 lg:divide-x divide-slate-700/80">
            {/* LEFT COLUMN: Real-Time 5-Axis DRO & Tactile Operator Buttons */}
            <div className="p-3 flex flex-col gap-2.5 bg-[#0e131a]">
              <div className="flex items-center justify-between text-[11px] border-b border-slate-800 pb-1.5">
                <span className="font-semibold text-slate-300">TỌA ĐỘ PHÔI (G54)</span>
                <span className="font-mono font-semibold text-amber-300">
                  T0{snapshot.activeToolId}0{snapshot.activeToolId} · {snapshot.eStop ? 'E-STOP' : snapshot.isRunning ? 'ĐANG CHẠY' : 'SẴN SÀNG'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono tabular-nums text-[12px]">
                <div className="col-span-2 flex items-center justify-between bg-[#151c26] px-2.5 py-1 rounded">
                  <span className="text-sky-400 font-semibold">X Ø</span>
                  <span className="text-slate-50 font-semibold text-sm">{snapshot.axes.x.toFixed(3)} mm</span>
                </div>
                <div className="col-span-2 flex items-center justify-between bg-[#151c26] px-2.5 py-1 rounded">
                  <span className="text-emerald-400 font-semibold">Z</span>
                  <span className="text-slate-50 font-semibold text-sm">{snapshot.axes.z.toFixed(3)} mm</span>
                </div>
                <div className="flex items-center justify-between bg-[#151c26] px-2 py-1 rounded">
                  <span className="text-violet-400 font-semibold">Y</span>
                  <span className="text-slate-100">{snapshot.axes.y.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between bg-[#151c26] px-2 py-1 rounded">
                  <span className="text-amber-400 font-semibold">B°</span>
                  <span className="text-slate-100">{snapshot.axes.b.toFixed(1)}°</span>
                </div>
                <div className="flex items-center justify-between bg-[#151c26] px-2 py-1 rounded">
                  <span className="text-pink-400 font-semibold">C°</span>
                  <span className="text-slate-100">{snapshot.axes.c.toFixed(1)}°</span>
                </div>
                <div className="flex items-center justify-between bg-[#151c26] px-2 py-1 rounded">
                  <span className="text-slate-400">RPM</span>
                  <span className="text-slate-100">{Math.round(snapshot.spindleRpm)}</span>
                </div>
              </div>

              {/* Hardware-style primary operator buttons */}
              <div className="grid grid-cols-4 gap-1.5 mt-auto pt-1">
                <button
                  type="button"
                  onClick={onCycleStart}
                  disabled={snapshot.eStop}
                  aria-label="Chạy chu trình tự động"
                  className="col-span-2 flex items-center justify-center gap-1.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold rounded text-xs cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Chạy
                </button>
                <button
                  type="button"
                  onClick={onFeedHold}
                  aria-label="Tạm dừng chạy dao"
                  className="flex items-center justify-center gap-1 py-2 bg-amber-600 hover:bg-amber-500 text-white font-semibold rounded text-xs cursor-pointer"
                >
                  <Pause className="w-3.5 h-3.5" /> Giữ
                </button>
                <button
                  type="button"
                  onClick={onReset}
                  aria-label="Đặt lại phôi và vị trí dao"
                  className="flex items-center justify-center py-2 bg-slate-700 hover:bg-slate-600 text-white font-semibold rounded text-xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={onToggleEStop}
                className={`w-full flex items-center justify-center gap-1.5 py-1.5 rounded text-xs font-semibold border cursor-pointer transition-colors ${
                  snapshot.eStop
                    ? 'bg-red-600 border-red-400 text-white'
                    : 'bg-[#2a1719] hover:bg-red-900/70 border-red-700/70 text-red-200'
                }`}
              >
                <OctagonAlert className="w-3.5 h-3.5" />
                {snapshot.eStop ? 'Mở khóa dừng khẩn (E-Stop)' : 'Dừng khẩn (E-Stop)'}
              </button>
            </div>

            {/* RIGHT WORKSPACE: Active CNC Parameter / Programming Mode */}
            <div className="p-3 h-[212px] overflow-y-auto cnc-scroll">
              {/* -------- TAB 1: AUTO -------- */}
              {visibleTab === 'AUTO' && (
                <div className="grid grid-cols-1 md:grid-cols-[1.15fr_1fr] gap-3 h-full">
                  <div className="flex flex-col gap-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {DEMO_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => onSelectPreset(p)}
                          title={p.name}
                          className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer truncate ${
                            activePresetId === p.id
                              ? 'bg-[#1f8fc2]/25 border-[#29a7e0] text-sky-200'
                              : 'bg-[#18202c] border-slate-700 text-slate-300 hover:text-white'
                          }`}
                        >
                          {p.name.split('(')[0].trim()}
                        </button>
                      ))}
                    </div>

                    {/* Timeline Scrub & Progress */}
                    <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-slate-300">
                      <span className="shrink-0">Tiến độ</span>
                      <input
                        type="range"
                        min={0}
                        max={1000}
                        value={Math.round(snapshot.progress * 1000)}
                        onChange={(e) => onScrubProgress(Number(e.target.value) / 1000)}
                        aria-label="Thanh tua tiến trình mô phỏng"
                        className="cnc-slider flex-1"
                      />
                      <span className="w-10 text-right">{Math.round(snapshot.progress * 100)}%</span>
                    </div>

                    {/* Override Sliders & Toggles */}
                    <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
                      <label className="flex flex-col gap-1">
                        <span className="flex justify-between text-slate-300 font-mono tabular-nums">
                          <span>Feed Override</span>
                          <span className="text-sky-300">{feedOverride}%</span>
                        </span>
                        <input
                          type="range"
                          min={20}
                          max={200}
                          step={5}
                          value={feedOverride}
                          onChange={(e) => onFeedOverrideChange(Number(e.target.value))}
                          className="cnc-slider"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="flex justify-between text-slate-300 font-mono tabular-nums">
                          <span>Spindle Override</span>
                          <span className="text-amber-300">{spindleOverride}%</span>
                        </span>
                        <input
                          type="range"
                          min={50}
                          max={120}
                          step={5}
                          value={spindleOverride}
                          onChange={(e) => onSpindleOverrideChange(Number(e.target.value))}
                          className="cnc-slider"
                        />
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
                      <label className="flex flex-col gap-0.5">
                        <span className="text-slate-400">Vật liệu phôi</span>
                        <select
                          value={stock.materialId}
                          onChange={(e) =>
                            onStockChange({ ...stock, materialId: e.target.value as MaterialId })
                          }
                          className="bg-[#18202c] border border-slate-700 rounded px-2 py-1 text-slate-100 text-[11px]"
                        >
                          {Object.values(STOCK_MATERIALS).map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-slate-400">Ø Phôi (mm)</span>
                        <input
                          type="number"
                          min={25}
                          max={100}
                          value={stock.diameter}
                          onChange={(e) =>
                            onStockChange({
                              ...stock,
                              diameter: Math.max(25, Math.min(100, Number(e.target.value) || 70)),
                            })
                          }
                          className="bg-[#18202c] border border-slate-700 rounded px-2 py-1 text-slate-100 font-mono tabular-nums text-[11px]"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-slate-400">Dài L (mm)</span>
                        <input
                          type="number"
                          min={60}
                          max={200}
                          value={stock.length}
                          onChange={(e) =>
                            onStockChange({
                              ...stock,
                              length: Math.max(60, Math.min(200, Number(e.target.value) || 145)),
                            })
                          }
                          className="bg-[#18202c] border border-slate-700 rounded px-2 py-1 text-slate-100 font-mono tabular-nums text-[11px]"
                        />
                      </label>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] pt-0.5">
                      <button
                        type="button"
                        onClick={onToggleToolpath}
                        className={`px-2.5 py-1 rounded border cursor-pointer ${
                          showToolpath
                            ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                            : 'bg-[#18202c] border-slate-700 text-slate-400'
                        }`}
                      >
                        Đường dao 3D: {showToolpath ? 'Bật' : 'Tắt'}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleSingleBlock}
                        className={`px-2.5 py-1 rounded border cursor-pointer ${
                          singleBlock
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-[#18202c] border-slate-700 text-slate-400'
                        }`}
                      >
                        Chạy từng block (SBK): {singleBlock ? 'Bật' : 'Tắt'}
                      </button>
                    </div>
                  </div>

                  {/* Live G-code Execution Monitor */}
                  <div className="flex flex-col h-full bg-[#0b1017] border border-slate-800 rounded overflow-hidden">
                    <div className="flex items-center justify-between px-2.5 py-1 bg-[#161e2b] border-b border-slate-800 text-[10px] text-slate-300 font-mono">
                      <span>CHƯƠNG TRÌNH ĐANG CHẠY ({parsed.segments.length} đoạn)</span>
                      <span className="text-sky-300">≈ {parsed.estimatedCycleSec}s thực</span>
                    </div>
                    <div className="flex-1 overflow-y-auto cnc-scroll font-mono text-[11px] leading-5 p-1.5">
                      {parsed.lines.map((line, i) => {
                        const isActive = i === snapshot.activeLineIndex;
                        return (
                          <div
                            key={i}
                            className={`flex gap-2 px-1.5 rounded ${
                              isActive
                                ? 'bg-[#1f8fc2]/30 text-sky-100 font-semibold'
                                : 'text-slate-400'
                            }`}
                          >
                            <span className="w-7 text-right text-slate-600 select-none tabular-nums">
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            <span className="truncate">{line || ' '}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* -------- TAB 2: MDI / EDIT -------- */}
              {visibleTab === 'MDI' && (
                <div className="flex flex-col gap-2 h-full">
                  <div className="flex items-center gap-2">
                    <label htmlFor="mdi-input" className="text-[11px] font-semibold text-amber-300 whitespace-nowrap">
                      Lệnh MDI:
                    </label>
                    <input
                      id="mdi-input"
                      type="text"
                      value={mdiInput}
                      onChange={(e) => setMdiInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          onRunMdiBlock(mdiInput);
                          showNote(`Đã chạy MDI: ${mdiInput}`);
                        }
                      }}
                      placeholder="VD: G01 X40 Z-45 F0.25"
                      className="flex-1 bg-[#0b1017] border border-slate-600 focus:border-sky-400 rounded px-2.5 py-1 font-mono text-xs text-slate-100 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onRunMdiBlock(mdiInput);
                        showNote(`Đã chạy lệnh tay MDI`);
                      }}
                      className="px-3 py-1 bg-[#1f8fc2] hover:bg-[#27a3db] text-white rounded text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Chạy MDI
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-[1fr_220px] gap-2.5 flex-1 min-h-0">
                    <textarea
                      value={gcode}
                      onChange={(e) => onGcodeChange(e.target.value)}
                      aria-label="Trình soạn thảo G-code ISO"
                      spellCheck={false}
                      className="w-full h-full bg-[#0b1017] border border-slate-700 focus:border-sky-400 rounded p-2 font-mono text-[11px] leading-4 text-sky-100 resize-none outline-none cnc-scroll"
                    />
                    <div className="flex flex-col gap-1.5">
                      <div className="grid grid-cols-3 gap-1 text-[10px] font-mono">
                        {['G00 ', 'G01 ', 'G76 ', 'M03 ', 'M08', 'B30'].map((tok) => (
                          <button
                            key={tok}
                            type="button"
                            onClick={() => setMdiInput((prev) => `${prev.trim()} ${tok.trim()}`)}
                            className="py-1 bg-[#1d2635] hover:bg-[#29364a] border border-slate-700 rounded text-slate-200 cursor-pointer"
                          >
                            +{tok.trim()}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyProgram();
                          showNote('Đã nạp & cập nhật đường dao 3D');
                        }}
                        className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold cursor-pointer"
                      >
                        Nạp G-code &amp; tính đường dao
                      </button>
                      <div className="flex-1 bg-[#0b1017] border border-slate-800 rounded p-1.5 text-[10px] overflow-y-auto cnc-scroll">
                        {parsed.issues.length === 0 ? (
                          <span className="text-emerald-400">
                            Hợp lệ · {parsed.segments.length} đoạn chuyển động 5 trục.
                          </span>
                        ) : (
                          parsed.issues.slice(0, 4).map((iss, idx) => (
                            <div
                              key={idx}
                              className={iss.severity === 'error' ? 'text-red-400' : 'text-amber-300'}
                            >
                              Dòng {iss.lineIndex + 1}: {iss.message}
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* -------- TAB 3: OFFSET & G54 TOUCH-OFF -------- */}
              {visibleTab === 'OFFSET' && (
                <div className="grid grid-cols-1 md:grid-cols-[1.25fr_1fr] gap-3 h-full">
                  {/* Tool Geometry & Wear Table */}
                  <div className="flex flex-col gap-1.5 min-h-0">
                    <div className="text-[11px] font-semibold text-slate-300">
                      Bảng bù dao (Geometry / Wear Offset · mm)
                    </div>
                    <div className="flex-1 overflow-y-auto cnc-scroll border border-slate-800 rounded bg-[#0b1017]">
                      <table className="w-full text-[11px] font-mono tabular-nums">
                        <thead className="bg-[#161e2b] text-slate-300 sticky top-0">
                          <tr>
                            <th className="px-1.5 py-1 text-left">Dao</th>
                            <th className="px-1.5 py-1 text-right">GEOM X</th>
                            <th className="px-1.5 py-1 text-right">GEOM Z</th>
                            <th className="px-1.5 py-1 text-right">WEAR X</th>
                            <th className="px-1.5 py-1 text-right">WEAR Z</th>
                            <th className="px-1.5 py-1 text-right">R</th>
                            <th className="px-1.5 py-1 text-right">T</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          {tools.map((t) => {
                            const sel = t.id === selectedOffsetToolId;
                            return (
                              <tr
                                key={t.id}
                                onClick={() => setSelectedOffsetToolId(t.id)}
                                className={`cursor-pointer ${
                                  sel ? 'bg-[#1f8fc2]/25 text-white' : 'hover:bg-slate-800/50 text-slate-300'
                                }`}
                              >
                                <td className="px-1.5 py-1 font-semibold text-amber-300">T0{t.id}</td>
                                <td className="px-1 py-0.5 text-right">{t.geomX.toFixed(3)}</td>
                                <td className="px-1 py-0.5 text-right">{t.geomZ.toFixed(3)}</td>
                                <td className="px-1 py-0.5 text-right">
                                  <input
                                    type="number"
                                    step={0.01}
                                    value={t.wearX}
                                    onChange={(e) =>
                                      onUpdateTool(t.id, { wearX: Number(e.target.value) || 0 })
                                    }
                                    className="w-[72px] bg-[#141c27] border border-slate-700 rounded px-1.5 text-right text-sky-300"
                                  />
                                </td>
                                <td className="px-1 py-0.5 text-right">
                                  <input
                                    type="number"
                                    step={0.01}
                                    value={t.wearZ}
                                    onChange={(e) =>
                                      onUpdateTool(t.id, { wearZ: Number(e.target.value) || 0 })
                                    }
                                    className="w-[72px] bg-[#141c27] border border-slate-700 rounded px-1.5 text-right text-emerald-300"
                                  />
                                </td>
                                <td className="px-1.5 py-1 text-right text-slate-400">{t.noseR.toFixed(1)}</td>
                                <td className="px-1.5 py-1 text-right text-slate-400">{t.tipDir}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Real Touch-Off MEAS Calculator + Work Offset G54 */}
                  <div className="flex flex-col justify-between gap-2 text-[11px]">
                    <div className="bg-[#151c27] border border-slate-700/80 rounded p-2 flex flex-col gap-1.5">
                      <div className="font-semibold text-sky-300">
                        Chạm dao &amp; Đo tự động (MEAS) — {selectedTool.name.split('—')[0]}
                      </div>
                      <div className="grid grid-cols-[1fr_auto] gap-1.5 items-center">
                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400 w-16">Đo thực ØX</span>
                          <input
                            type="number"
                            step={0.1}
                            value={measInputX}
                            onChange={(e) => setMeasInputX(e.target.value)}
                            className="w-24 bg-[#0b1017] border border-slate-600 rounded px-2 py-0.5 font-mono tabular-nums"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const val = parseFloat(measInputX);
                            if (Number.isFinite(val)) {
                              onMeasureToolAxis(selectedTool.id, 'X', val);
                              showNote(`Đã đo & cập nhật GEOM X cho T0${selectedTool.id}`);
                            }
                          }}
                          className="px-2.5 py-1 bg-[#1f8fc2] hover:bg-[#2aa3db] text-white rounded font-semibold cursor-pointer"
                        >
                          Đo X (MEAS)
                        </button>

                        <div className="flex items-center gap-1.5">
                          <span className="text-slate-400 w-16">Đo thực Z0</span>
                          <input
                            type="number"
                            step={0.1}
                            value={measInputZ}
                            onChange={(e) => setMeasInputZ(e.target.value)}
                            className="w-24 bg-[#0b1017] border border-slate-600 rounded px-2 py-0.5 font-mono tabular-nums"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const val = parseFloat(measInputZ);
                            if (Number.isFinite(val)) {
                              onMeasureToolAxis(selectedTool.id, 'Z', val);
                              showNote(`Đã đo & cập nhật GEOM Z cho T0${selectedTool.id}`);
                            }
                          }}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-semibold cursor-pointer"
                        >
                          Đo Z (MEAS)
                        </button>
                      </div>
                    </div>

                    {/* Work Coordinate Shift G54/G55/G56 */}
                    <div className="bg-[#151c27] border border-slate-700/80 rounded p-2">
                      <div className="font-semibold text-slate-300 mb-1">Gốc phôi (Work Shift)</div>
                      <div className="grid grid-cols-3 gap-2 font-mono tabular-nums">
                        {workOffsets.map((wo) => (
                          <div key={wo.code} className="flex flex-col gap-0.5">
                            <span className="text-amber-300 font-semibold">{wo.code} Z</span>
                            <input
                              type="number"
                              step={1}
                              value={wo.z}
                              onChange={(e) =>
                                onUpdateWorkOffset(wo.code, { z: Number(e.target.value) || 0 })
                              }
                              className="w-full bg-[#0b1017] border border-slate-600 rounded px-1.5 py-0.5 text-slate-100"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* -------- TAB 4: CONVERSATIONAL CYCLE ENTRY -------- */}
              {visibleTab === 'CYCLE' && (
                <div className="flex flex-col gap-2.5 h-full text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      ['stepped_od', 'Tiện bậc & Côn'],
                      ['groove', 'Cắt rãnh ngoài'],
                      ['thread', 'Tiện ren G76'],
                      ['mill_hex', 'Phay đa giác Y/C'],
                      ['drill_angled', 'Khoan nghiêng B 5 trục'],
                    ].map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() =>
                          setCycleParams((p) => ({
                            ...p,
                            kind: id as ConversationalParams['kind'],
                          }))
                        }
                        className={`px-2.5 py-1 rounded border font-medium cursor-pointer ${
                          cycleParams.kind === id
                            ? 'bg-[#1f8fc2]/25 border-[#29a7e0] text-sky-200'
                            : 'bg-[#18202c] border-slate-700 text-slate-300'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-3 md:grid-cols-6 gap-2 font-mono tabular-nums">
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400 font-sans">Ø Phôi (mm)</span>
                      <input
                        type="number"
                        value={cycleParams.stockDia}
                        onChange={(e) => setCycleParams({ ...cycleParams, stockDia: Number(e.target.value) })}
                        className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400 font-sans">Ø Đích (mm)</span>
                      <input
                        type="number"
                        value={cycleParams.targetDia}
                        onChange={(e) => setCycleParams({ ...cycleParams, targetDia: Number(e.target.value) })}
                        className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400 font-sans">Vị trí Z đích</span>
                      <input
                        type="number"
                        value={cycleParams.endZ}
                        onChange={(e) => setCycleParams({ ...cycleParams, endZ: Number(e.target.value) })}
                        className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400 font-sans">Chiều sâu ap</span>
                      <input
                        type="number"
                        step={0.5}
                        value={cycleParams.depthOfCut}
                        onChange={(e) => setCycleParams({ ...cycleParams, depthOfCut: Number(e.target.value) })}
                        className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400 font-sans">Bước tiến f</span>
                      <input
                        type="number"
                        step={0.05}
                        value={cycleParams.feedRate}
                        onChange={(e) => setCycleParams({ ...cycleParams, feedRate: Number(e.target.value) })}
                        className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                      />
                    </label>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-slate-400 font-sans">Tốc độ S (RPM)</span>
                      <input
                        type="number"
                        step={50}
                        value={cycleParams.spindleRpm}
                        onChange={(e) => setCycleParams({ ...cycleParams, spindleRpm: Number(e.target.value) })}
                        className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                      />
                    </label>
                    {cycleParams.kind === 'stepped_od' && (
                      <label className="flex flex-col gap-0.5">
                        <span className="text-slate-400 font-sans">Ø Côn cuối</span>
                        <input
                          type="number"
                          value={cycleParams.taperDia}
                          onChange={(e) => setCycleParams({ ...cycleParams, taperDia: Number(e.target.value) })}
                          className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                        />
                      </label>
                    )}
                    {cycleParams.kind === 'thread' && (
                      <>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-400 font-sans">Bước ren P</span>
                          <input
                            type="number"
                            step={0.25}
                            value={cycleParams.threadPitch}
                            onChange={(e) => setCycleParams({ ...cycleParams, threadPitch: Number(e.target.value) })}
                            className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-400 font-sans">Sâu ren (mm)</span>
                          <input
                            type="number"
                            step={0.1}
                            value={cycleParams.threadDepth}
                            onChange={(e) => setCycleParams({ ...cycleParams, threadDepth: Number(e.target.value) })}
                            className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                          />
                        </label>
                      </>
                    )}
                    {(cycleParams.kind === 'mill_hex' || cycleParams.kind === 'drill_angled') && (
                      <label className="flex flex-col gap-0.5">
                        <span className="text-slate-400 font-sans">Số cạnh/lỗ C</span>
                        <input
                          type="number"
                          min={1}
                          max={8}
                          value={cycleParams.cCount}
                          onChange={(e) => setCycleParams({ ...cycleParams, cCount: Number(e.target.value) })}
                          className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                        />
                      </label>
                    )}
                    {cycleParams.kind === 'drill_angled' && (
                      <>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-400 font-sans">Góc đầu B°</span>
                          <input
                            type="number"
                            min={-90}
                            max={90}
                            value={cycleParams.bAngle}
                            onChange={(e) => setCycleParams({ ...cycleParams, bAngle: Number(e.target.value) })}
                            className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                          />
                        </label>
                        <label className="flex flex-col gap-0.5">
                          <span className="text-slate-400 font-sans">Sâu lỗ (mm)</span>
                          <input
                            type="number"
                            value={cycleParams.holeDepth}
                            onChange={(e) => setCycleParams({ ...cycleParams, holeDepth: Number(e.target.value) })}
                            className="bg-[#0b1017] border border-slate-700 rounded px-2 py-1"
                          />
                        </label>
                      </>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-1 mt-auto">
                    <span className="text-slate-400">
                      Tự sinh mã G-code chuẩn FANUC 0i-TF từ thông số tay và vẽ đường dao 3D ngay lập tức.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onGenerateCycle(cycleParams);
                        showNote('Đã tạo G-code chu trình & nạp vào mô phỏng');
                      }}
                      className="px-4 py-2 bg-[#1f8fc2] hover:bg-[#29a7e0] text-white rounded text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Tạo G-code &amp; Nạp mô phỏng
                    </button>
                  </div>
                </div>
              )}

              {/* -------- TAB 5: JOG / MPG HANDWHEEL -------- */}
              {visibleTab === 'JOG' && (
                <div className="grid grid-cols-1 md:grid-cols-[1.1fr_auto_1fr] gap-4 items-center h-full text-[11px]">
                  {/* Manual Axis Jog Buttons */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-300">Bước dịch (mm / độ)</span>
                      <div className="flex gap-1 font-mono">
                        {[0.01, 0.1, 1.0, 5.0].map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => setJogStep(st)}
                            className={`px-2 py-0.5 rounded border cursor-pointer ${
                              jogStep === st
                                ? 'bg-[#1f8fc2] border-sky-300 text-white'
                                : 'bg-[#18202c] border-slate-700 text-slate-300'
                            }`}
                          >
                            {st}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5 font-mono">
                      {(['X', 'Y', 'Z', 'B', 'C'] as const).map((ax) => (
                        <div key={ax} className="flex flex-col gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setMpgAxis(ax);
                              onJogAxis(ax, jogStep);
                            }}
                            className="py-1.5 bg-[#1b2432] hover:bg-[#29384e] border border-slate-600 rounded text-sky-200 font-semibold cursor-pointer"
                          >
                            +{ax}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMpgAxis(ax);
                              onJogAxis(ax, -jogStep);
                            }}
                            className="py-1.5 bg-[#1b2432] hover:bg-[#29384e] border border-slate-600 rounded text-slate-200 font-semibold cursor-pointer"
                          >
                            −{ax}
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={onHomeMachine}
                        className="px-3 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded font-semibold cursor-pointer"
                      >
                        Về gốc máy (REF)
                      </button>
                      <button
                        type="button"
                        onClick={onToggleDoor}
                        className="px-3 py-1 bg-[#18202c] hover:bg-[#243144] border border-slate-600 text-slate-200 rounded cursor-pointer"
                      >
                        Cửa: {snapshot.doorOpen ? 'Mở' : 'Đóng'}
                      </button>
                      <button
                        type="button"
                        onClick={onToggleTailstock}
                        className="px-3 py-1 bg-[#18202c] hover:bg-[#243144] border border-slate-600 text-slate-200 rounded cursor-pointer"
                      >
                        Chống tâm: {snapshot.tailstockEngaged ? 'Áp' : 'Lùi'}
                      </button>
                    </div>
                  </div>

                  {/* Interactive Electronic MPG Handwheel */}
                  <div className="flex flex-col items-center gap-1.5 px-3 border-x border-slate-800">
                    <span className="text-[10px] font-semibold text-slate-400">TAY QUAY MPG</span>
                    <MpgHandwheel
                      axis={mpgAxis}
                      step={jogStep}
                      onPulse={(clicks) => onJogAxis(mpgAxis, clicks * jogStep)}
                    />
                  </div>

                  {/* Turret Manual Index, Spindle & Coolant */}
                  <div className="flex flex-col gap-2">
                    <div className="font-semibold text-slate-300">Đổi dao đài dao 8 vị trí</div>
                    <div className="grid grid-cols-4 gap-1 font-mono">
                      {tools.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onSelectToolManual(t.id)}
                          className={`py-1 rounded border text-[11px] cursor-pointer ${
                            snapshot.activeToolId === t.id
                              ? 'bg-amber-500/25 border-amber-400 text-amber-200 font-semibold'
                              : 'bg-[#18202c] border-slate-700 text-slate-300 hover:text-white'
                          }`}
                        >
                          T0{t.id}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="number"
                        step={100}
                        min={100}
                        max={4000}
                        value={manualRpm}
                        onChange={(e) => setManualRpm(Number(e.target.value) || 1000)}
                        className="w-16 bg-[#0b1017] border border-slate-600 rounded px-1.5 py-1 font-mono tabular-nums text-[11px]"
                        aria-label="Tốc độ trục chính tay RPM"
                      />
                      <button
                        type="button"
                        onClick={() => onSpindleCommand(1, manualRpm)}
                        className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded font-semibold cursor-pointer"
                      >
                        M03
                      </button>
                      <button
                        type="button"
                        onClick={() => onSpindleCommand(-1, manualRpm)}
                        className="px-2 py-1 bg-sky-700 hover:bg-sky-600 text-white rounded font-semibold cursor-pointer"
                      >
                        M04
                      </button>
                      <button
                        type="button"
                        onClick={() => onSpindleCommand(0, 0)}
                        className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded font-semibold cursor-pointer"
                      >
                        M05
                      </button>
                      <button
                        type="button"
                        onClick={onToggleCoolant}
                        className={`px-2 py-1 rounded border font-semibold cursor-pointer ${
                          snapshot.coolant
                            ? 'bg-cyan-600 border-cyan-300 text-white'
                            : 'bg-[#18202c] border-slate-700 text-slate-300'
                        }`}
                      >
                        M08
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
