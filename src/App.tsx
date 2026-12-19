import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DoorClosed, DoorOpen, Droplets, Eye } from 'lucide-react';
import {
  CameraPresetId,
  CncMode,
  ConversationalParams,
  DemoPreset,
  MachineAxes,
  PendantAction,
  SimSnapshot,
  StockConfig,
  ToolOffset,
  WorkOffset,
} from './cnc/types';
import {
  DEFAULT_TOOLS,
  DEFAULT_WORK_OFFSETS,
  DEMO_PRESETS,
  STOCK_MATERIALS,
} from './cnc/presets';
import {
  buildStockAtTime,
  computeTouchOffOffset,
  createStockProfile,
  generateCycleGCode,
  getActiveToolOffset,
  parseGCode,
  sampleAxesAtTime,
  workToMachine,
} from './cnc/engine';
import { LatheViewport, LatheViewportStateRef } from './components/LatheViewport';
import { CncControlDock } from './components/CncControlDock';

const STORAGE_TOOLS_KEY = 'dmtg_vsl_tool_offsets_v1';
const STORAGE_WORK_KEY = 'dmtg_vsl_work_offsets_v1';

const CAMERA_BUTTONS: Array<{ id: CameraPresetId; label: string }> = [
  { id: 'overview', label: 'Tổng thể' },
  { id: 'chamber', label: 'Buồng cắt' },
  { id: 'turret', label: 'Đầu dao' },
  { id: 'pendant', label: 'Bảng CNC' },
  { id: 'top', label: 'Trên cao' },
];

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const initialPreset = DEMO_PRESETS[0];

  const [mode, setMode] = useState<CncMode>('AUTO');
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [activePresetId, setActivePresetId] = useState<string>(initialPreset.id);
  const [stock, setStock] = useState<StockConfig>(initialPreset.stock);
  const [gcode, setGcode] = useState<string>(initialPreset.gcode);
  const [appliedGcode, setAppliedGcode] = useState<string>(initialPreset.gcode);
  const [feedOverride, setFeedOverride] = useState<number>(100);
  const [spindleOverride, setSpindleOverride] = useState<number>(100);
  const [showToolpath, setShowToolpath] = useState<boolean>(true);
  const [singleBlock, setSingleBlock] = useState<boolean>(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [coolantVisualOverride, setCoolantVisualOverride] = useState<boolean>(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const [pendantHoverLabel, setPendantHoverLabel] = useState<string | null>(null);
  const [pendantToast, setPendantToast] = useState<string>('');

  const [tools, setTools] = useState<ToolOffset[]>(() =>
    loadJson<ToolOffset[]>(STORAGE_TOOLS_KEY, DEFAULT_TOOLS)
  );
  const [workOffsets, setWorkOffsets] = useState<WorkOffset[]>(() =>
    loadJson<WorkOffset[]>(STORAGE_WORK_KEY, DEFAULT_WORK_OFFSETS)
  );

  // Persist engineer offsets to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_TOOLS_KEY, JSON.stringify(tools));
    } catch {
      // ignore storage errors
    }
  }, [tools]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_WORK_KEY, JSON.stringify(workOffsets));
    } catch {
      // ignore storage errors
    }
  }, [workOffsets]);

  const parsed = useMemo(
    () => parseGCode(appliedGcode, stock, workOffsets),
    [appliedGcode, stock, workOffsets]
  );

  const initialMaterial = STOCK_MATERIALS[stock.materialId] ?? STOCK_MATERIALS.al6061;
  const initialAxes: MachineAxes = { x: 108, y: 0, z: 48, b: 0, c: 0 };

  const [snapshot, setSnapshot] = useState<SimSnapshot>({
    axes: initialAxes,
    machineAxes: initialAxes,
    activeToolId: 1,
    spindleRpm: 0,
    spindleDir: 0,
    liveToolRpm: 0,
    coolant: false,
    feedDisplay: 0,
    activeLineIndex: -1,
    activeLineText: 'O0101 (SẴN SÀNG)',
    activeMotionType: 'idle',
    isRunning: false,
    isPaused: false,
    progress: 0,
    alarmText: null,
    eStop: false,
    doorOpen: true,
    tailstockEngaged: true,
    isCuttingActive: false,
    cutContactPoint: null,
  });

  // Mutable simulation state shared seamlessly with Three.js viewport without React re-render overhead
  const simTimeRef = useRef<number>(0);
  const isRunningRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const manualAxesRef = useRef<MachineAxes>({ ...initialAxes });
  const manualToolIdRef = useRef<number>(1);
  const manualSpindleRef = useRef<{ dir: 0 | 1 | -1; rpm: number }>({ dir: 0, rpm: 0 });
  const manualCoolantRef = useRef<boolean>(false);
  const eStopRef = useRef<boolean>(false);
  const doorOpenRef = useRef<boolean>(true);
  const tailstockRef = useRef<boolean>(true);
  const lastSegmentIdRef = useRef<number>(-1);
  const lastHudEmitRef = useRef<number>(0);
  const feedOverrideRef = useRef<number>(feedOverride);
  const spindleOverrideRef = useRef<number>(spindleOverride);
  const singleBlockRef = useRef<boolean>(singleBlock);
  const parsedRef = useRef(parsed);
  const stockRef = useRef(stock);
  const toolsRef = useRef(tools);
  const workOffsetsRef = useRef(workOffsets);

  feedOverrideRef.current = feedOverride;
  spindleOverrideRef.current = spindleOverride;
  singleBlockRef.current = singleBlock;
  parsedRef.current = parsed;
  stockRef.current = stock;
  toolsRef.current = tools;
  workOffsetsRef.current = workOffsets;

  const viewportStateRef = useRef<LatheViewportStateRef>({
    snapshot,
    mode,
    stock,
    material: initialMaterial,
    profile: createStockProfile(stock),
    milledFeatures: [],
    profileVersion: 1,
    segments: parsed.segments,
    segmentsVersion: 1,
    showToolpath,
    tools,
    cameraPreset,
    cameraTransitionNonce: 0,
    coolantVisualOverride,
    feedOverride,
    pendantActionHint: '',
  });

  // Keep non-animating refs synchronized
  useEffect(() => {
    viewportStateRef.current.mode = mode;
    viewportStateRef.current.showToolpath = showToolpath;
    viewportStateRef.current.tools = tools;
    viewportStateRef.current.coolantVisualOverride = coolantVisualOverride;
    viewportStateRef.current.feedOverride = feedOverride;
  }, [mode, showToolpath, tools, coolantVisualOverride, feedOverride]);

  const rebuildStockAt = useCallback((timeSec: number, nextStock?: StockConfig, nextSegs?: typeof parsed.segments) => {
    const s = nextStock ?? stockRef.current;
    const segs = nextSegs ?? parsedRef.current.segments;
    const rebuilt = buildStockAtTime(s, segs, timeSec);
    viewportStateRef.current.stock = s;
    viewportStateRef.current.material = STOCK_MATERIALS[s.materialId] ?? STOCK_MATERIALS.al6061;
    viewportStateRef.current.profile = rebuilt.profile;
    viewportStateRef.current.milledFeatures = rebuilt.milledFeatures;
    viewportStateRef.current.profileVersion += 1;
  }, []);

  // Re-sync toolpath & stock whenever program or stock config changes
  useEffect(() => {
    simTimeRef.current = 0;
    isRunningRef.current = false;
    isPausedRef.current = false;
    lastSegmentIdRef.current = -1;
    viewportStateRef.current.segments = parsed.segments;
    viewportStateRef.current.segmentsVersion += 1;
    rebuildStockAt(0, stock, parsed.segments);

    const startSample = sampleAxesAtTime(parsed.segments, 0);
    const activeW = workOffsets[0] ?? DEFAULT_WORK_OFFSETS[0];
    const activeT = getActiveToolOffset(tools, startSample.activeSegment?.toolId ?? 1);
    const mach = workToMachine(startSample.axes, activeW, activeT);

    const nextSnap: SimSnapshot = {
      axes: startSample.axes,
      machineAxes: mach,
      activeToolId: startSample.activeSegment?.toolId ?? 1,
      spindleRpm: 0,
      spindleDir: 0,
      liveToolRpm: 0,
      coolant: manualCoolantRef.current,
      feedDisplay: 0,
      activeLineIndex: startSample.activeSegment?.lineIndex ?? 0,
      activeLineText: startSample.activeSegment?.sourceText ?? (parsed.lines[0] || ''),
      activeMotionType: 'idle',
      isRunning: false,
      isPaused: false,
      progress: 0,
      alarmText: null,
      eStop: eStopRef.current,
      doorOpen: doorOpenRef.current,
      tailstockEngaged: tailstockRef.current,
      isCuttingActive: false,
      cutContactPoint: null,
    };
    manualAxesRef.current = { ...startSample.axes };
    viewportStateRef.current.snapshot = nextSnap;
    setSnapshot(nextSnap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, stock]);

  // Real-time CNC interpolation & material removal loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let lastProfileRebuildTs = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.06, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const prog = parsedRef.current;
      const curStock = stockRef.current;
      const activeW = workOffsetsRef.current[0] ?? DEFAULT_WORK_OFFSETS[0];

      if (isRunningRef.current && !isPausedRef.current && !eStopRef.current && prog.totalDurationSec > 0) {
        const speedFactor = feedOverrideRef.current / 100;
        const prevTime = simTimeRef.current;
        simTimeRef.current = Math.min(prog.totalDurationSec, prevTime + dt * speedFactor);

        const sample = sampleAxesAtTime(prog.segments, simTimeRef.current);
        const seg = sample.activeSegment;

        // Single-block pause at segment transition
        if (
          singleBlockRef.current &&
          seg &&
          lastSegmentIdRef.current !== -1 &&
          seg.id !== lastSegmentIdRef.current
        ) {
          isPausedRef.current = true;
        }
        if (seg) lastSegmentIdRef.current = seg.id;

        // Dynamically update LatheGeometry profile (~12Hz during cutting for smooth real-time removal!)
        if (now - lastProfileRebuildTs > 80 || simTimeRef.current >= prog.totalDurationSec) {
          lastProfileRebuildTs = now;
          rebuildStockAt(simTimeRef.current);
        }

        const isCuttingNow = !!seg?.isCutting && sample.axes.z <= 1.2 && sample.axes.x <= curStock.diameter + 4;
        const contact = isCuttingNow
          ? { x: Math.max(2, sample.axes.x * 0.5), y: sample.axes.y, z: sample.axes.z }
          : null;

        const toolId = seg?.toolId ?? manualToolIdRef.current;
        manualToolIdRef.current = toolId;
        manualAxesRef.current = { ...sample.axes };
        const rpmScale = spindleOverrideRef.current / 100;
        const activeT = getActiveToolOffset(toolsRef.current, toolId);

        const finished = simTimeRef.current >= prog.totalDurationSec;
        if (finished) {
          isRunningRef.current = false;
          isPausedRef.current = false;
        }

        const nextSnap: SimSnapshot = {
          axes: sample.axes,
          machineAxes: workToMachine(sample.axes, activeW, activeT),
          activeToolId: toolId,
          spindleRpm: finished ? 0 : (seg?.spindleRpm ?? 0) * rpmScale,
          spindleDir: finished ? 0 : (seg?.spindleDir ?? 0),
          liveToolRpm: finished ? 0 : (seg?.liveToolRpm ?? 0) * rpmScale,
          coolant: finished ? false : !!seg?.coolant,
          feedDisplay: finished ? 0 : (seg?.feedMmPerMin ?? 0) * speedFactor,
          activeLineIndex: seg?.lineIndex ?? -1,
          activeLineText: seg?.sourceText ?? 'M30 (HOÀN TẤT)',
          activeMotionType: finished ? 'idle' : (seg?.type ?? 'idle'),
          isRunning: !finished && !isPausedRef.current,
          isPaused: isPausedRef.current,
          progress: prog.totalDurationSec > 0 ? simTimeRef.current / prog.totalDurationSec : 0,
          alarmText: null,
          eStop: eStopRef.current,
          doorOpen: doorOpenRef.current,
          tailstockEngaged: tailstockRef.current,
          isCuttingActive: !finished && isCuttingNow,
          cutContactPoint: finished ? null : contact,
        };

        viewportStateRef.current.snapshot = nextSnap;
        if (now - lastHudEmitRef.current > 95 || finished || isPausedRef.current) {
          lastHudEmitRef.current = now;
          setSnapshot(nextSnap);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [rebuildStockAt]);

  // Keyboard shortcut H to hide/show bottom operator dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pushManualSnapshot = useCallback((patch?: Partial<SimSnapshot>) => {
    const activeW = workOffsetsRef.current[0] ?? DEFAULT_WORK_OFFSETS[0];
    const activeT = getActiveToolOffset(toolsRef.current, manualToolIdRef.current);
    const next: SimSnapshot = {
      ...viewportStateRef.current.snapshot,
      axes: { ...manualAxesRef.current },
      machineAxes: workToMachine(manualAxesRef.current, activeW, activeT),
      activeToolId: manualToolIdRef.current,
      spindleRpm: manualSpindleRef.current.dir === 0 ? 0 : manualSpindleRef.current.rpm,
      spindleDir: manualSpindleRef.current.dir,
      coolant: manualCoolantRef.current,
      eStop: eStopRef.current,
      doorOpen: doorOpenRef.current,
      tailstockEngaged: tailstockRef.current,
      ...patch,
    };
    viewportStateRef.current.snapshot = next;
    setSnapshot(next);
  }, []);

  const handleCameraPreset = useCallback((preset: CameraPresetId) => {
    setCameraPreset(preset);
    viewportStateRef.current.cameraPreset = preset;
    viewportStateRef.current.cameraTransitionNonce += 1;
  }, []);

  const handleCycleStart = useCallback(() => {
    if (eStopRef.current) return;
    if (simTimeRef.current >= parsedRef.current.totalDurationSec - 0.05) {
      simTimeRef.current = 0;
      rebuildStockAt(0);
    }
    lastSegmentIdRef.current = -1;
    isRunningRef.current = true;
    isPausedRef.current = false;
    pushManualSnapshot({ isRunning: true, isPaused: false });
  }, [pushManualSnapshot, rebuildStockAt]);

  const handleFeedHold = useCallback(() => {
    isPausedRef.current = true;
    pushManualSnapshot({ isRunning: false, isPaused: true, spindleRpm: 0, isCuttingActive: false });
  }, [pushManualSnapshot]);

  const handleReset = useCallback(() => {
    simTimeRef.current = 0;
    isRunningRef.current = false;
    isPausedRef.current = false;
    lastSegmentIdRef.current = -1;
    manualSpindleRef.current = { dir: 0, rpm: 0 };
    manualCoolantRef.current = false;
    rebuildStockAt(0);
    const startSample = sampleAxesAtTime(parsedRef.current.segments, 0);
    manualAxesRef.current = { ...startSample.axes };
    manualToolIdRef.current = startSample.activeSegment?.toolId ?? 1;
    pushManualSnapshot({
      isRunning: false,
      isPaused: false,
      progress: 0,
      feedDisplay: 0,
      liveToolRpm: 0,
      activeLineIndex: 0,
      activeLineText: parsedRef.current.lines[0] || 'READY',
      isCuttingActive: false,
      cutContactPoint: null,
    });
  }, [pushManualSnapshot, rebuildStockAt]);

  const handleToggleEStop = useCallback(() => {
    eStopRef.current = !eStopRef.current;
    if (eStopRef.current) {
      isRunningRef.current = false;
      isPausedRef.current = true;
      manualSpindleRef.current = { dir: 0, rpm: 0 };
      manualCoolantRef.current = false;
    }
    pushManualSnapshot({
      isRunning: false,
      isPaused: eStopRef.current,
      eStop: eStopRef.current,
      spindleRpm: 0,
      liveToolRpm: 0,
      isCuttingActive: false,
      cutContactPoint: null,
    });
  }, [pushManualSnapshot]);

  const handleSelectPreset = useCallback((preset: DemoPreset) => {
    setActivePresetId(preset.id);
    setStock({ ...preset.stock });
    setGcode(preset.gcode);
    setAppliedGcode(preset.gcode);
  }, []);

  const handleApplyProgram = useCallback(() => {
    setAppliedGcode(gcode);
  }, [gcode]);

  const handleRunMdiBlock = useCallback((line: string) => {
    if (eStopRef.current || !line.trim()) return;
    // Append onto current axes state as a short single-block MDI execution
    const cur = manualAxesRef.current;
    const mdiProg = [
      `G00 X${cur.x.toFixed(2)} Y${cur.y.toFixed(2)} Z${cur.z.toFixed(2)} B${cur.b.toFixed(1)} C${cur.c.toFixed(1)}`,
      `T0${manualToolIdRef.current}0${manualToolIdRef.current}`,
      line.trim(),
    ].join('\n');
    const parsedMdi = parseGCode(mdiProg, stockRef.current, workOffsetsRef.current);
    const lastSeg = parsedMdi.segments[parsedMdi.segments.length - 1];
    if (lastSeg) {
      manualAxesRef.current = { ...lastSeg.to };
      manualToolIdRef.current = lastSeg.toolId;
      if (lastSeg.spindleDir !== 0 && lastSeg.spindleRpm > 0) {
        manualSpindleRef.current = { dir: lastSeg.spindleDir, rpm: lastSeg.spindleRpm };
      }
      isRunningRef.current = false;
      isPausedRef.current = false;
      pushManualSnapshot({
        activeLineText: `MDI: ${line.trim()}`,
        activeLineIndex: -1,
        liveToolRpm: lastSeg.liveToolRpm,
        coolant: lastSeg.coolant || manualCoolantRef.current,
      });
    }
  }, [pushManualSnapshot]);

  const handleScrubProgress = useCallback((frac: number) => {
    const clamped = Math.max(0, Math.min(1, frac));
    const t = clamped * parsedRef.current.totalDurationSec;
    simTimeRef.current = t;
    isRunningRef.current = false;
    isPausedRef.current = true;
    rebuildStockAt(t);
    const sample = sampleAxesAtTime(parsedRef.current.segments, t);
    manualAxesRef.current = { ...sample.axes };
    manualToolIdRef.current = sample.activeSegment?.toolId ?? manualToolIdRef.current;
    pushManualSnapshot({
      progress: clamped,
      isRunning: false,
      isPaused: true,
      activeLineIndex: sample.activeSegment?.lineIndex ?? -1,
      activeLineText: sample.activeSegment?.sourceText ?? '',
    });
  }, [pushManualSnapshot, rebuildStockAt]);

  const handleUpdateTool = useCallback((id: number, patch: Partial<ToolOffset>) => {
    setTools((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  }, []);

  const handleMeasureToolAxis = useCallback((id: number, axis: 'X' | 'Z', measuredVal: number) => {
    const activeW = workOffsetsRef.current[0] ?? DEFAULT_WORK_OFFSETS[0];
    setTools((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        const curMach = workToMachine(manualAxesRef.current, activeW, t);
        if (axis === 'X') {
          const newGeomX = computeTouchOffOffset(curMach.x, activeW.x, t.wearX, measuredVal);
          return { ...t, geomX: newGeomX };
        }
        const newGeomZ = computeTouchOffOffset(curMach.z, activeW.z, t.wearZ, measuredVal);
        return { ...t, geomZ: newGeomZ };
      })
    );
  }, []);

  const handleUpdateWorkOffset = useCallback((code: 'G54' | 'G55' | 'G56', patch: Partial<WorkOffset>) => {
    setWorkOffsets((prev) => prev.map((w) => (w.code === code ? { ...w, ...patch } : w)));
  }, []);

  const handleJogAxis = useCallback((axis: 'X' | 'Y' | 'Z' | 'B' | 'C', delta: number) => {
    if (eStopRef.current) return;
    isRunningRef.current = false;
    const ax = manualAxesRef.current;
    if (axis === 'X') ax.x = Math.max(0, Math.min(200, ax.x + delta));
    if (axis === 'Y') ax.y = Math.max(-45, Math.min(45, ax.y + delta));
    if (axis === 'Z') ax.z = Math.max(-180, Math.min(120, ax.z + delta));
    if (axis === 'B') ax.b = Math.max(-90, Math.min(90, ax.b + delta));
    if (axis === 'C') ax.c = ((ax.c + delta) % 360 + 360) % 360;
    pushManualSnapshot({
      isRunning: false,
      activeLineText: `JOG ${axis} ${delta >= 0 ? '+' : ''}${delta.toFixed(2)}`,
    });
  }, [pushManualSnapshot]);

  const handleSelectToolManual = useCallback((id: number) => {
    manualToolIdRef.current = id;
    pushManualSnapshot({ activeLineText: `T0${id}0${id} (ĐỔI DAO TAY)` });
  }, [pushManualSnapshot]);

  const handleSpindleCommand = useCallback((dir: 0 | 1 | -1, rpm = 1200) => {
    if (eStopRef.current && dir !== 0) return;
    manualSpindleRef.current = { dir, rpm: dir === 0 ? 0 : rpm };
    pushManualSnapshot({
      activeLineText: dir === 1 ? `M03 S${rpm}` : dir === -1 ? `M04 S${rpm}` : 'M05',
    });
  }, [pushManualSnapshot]);

  const handleToggleCoolant = useCallback(() => {
    manualCoolantRef.current = !manualCoolantRef.current;
    setCoolantVisualOverride(manualCoolantRef.current);
    pushManualSnapshot();
  }, [pushManualSnapshot]);

  const handleToggleDoor = useCallback(() => {
    doorOpenRef.current = !doorOpenRef.current;
    pushManualSnapshot();
  }, [pushManualSnapshot]);

  const handleToggleTailstock = useCallback(() => {
    tailstockRef.current = !tailstockRef.current;
    pushManualSnapshot();
  }, [pushManualSnapshot]);

  const handleHomeMachine = useCallback(() => {
    isRunningRef.current = false;
    manualAxesRef.current = { x: 112, y: 0, z: 60, b: 0, c: 0 };
    pushManualSnapshot({ isRunning: false, activeLineText: 'G28 U0 W0 (VỀ GỐC MÁY)' });
  }, [pushManualSnapshot]);

  const handleGenerateCycle = useCallback((params: ConversationalParams) => {
    const generated = generateCycleGCode(params);
    setGcode(generated);
    setAppliedGcode(generated);
    setMode('AUTO');
  }, []);

  const flashPendantHint = useCallback((msg: string) => {
    viewportStateRef.current.pendantActionHint = msg;
    setPendantToast(msg);
    window.setTimeout(() => {
      if (viewportStateRef.current.pendantActionHint === msg) {
        viewportStateRef.current.pendantActionHint = '';
      }
      setPendantToast((cur) => (cur === msg ? '' : cur));
    }, 2400);
  }, []);

  const handlePendantAction = useCallback(
    (action: PendantAction) => {
      switch (action.kind) {
        case 'estop':
          handleToggleEStop();
          flashPendantHint(eStopRef.current ? 'E-STOP ENGAGED' : 'E-STOP RELEASE');
          break;
        case 'cycle_start':
          handleCycleStart();
          flashPendantHint('CYCLE START');
          break;
        case 'feed_hold':
          handleFeedHold();
          flashPendantHint('FEED HOLD');
          break;
        case 'reset':
          handleReset();
          flashPendantHint('RESET OK');
          break;
        case 'coolant':
          handleToggleCoolant();
          flashPendantHint(manualCoolantRef.current ? 'COOLANT ON' : 'COOLANT OFF');
          break;
        case 'door':
          handleToggleDoor();
          flashPendantHint(doorOpenRef.current ? 'DOOR OPEN' : 'DOOR CLOSED');
          break;
        case 'override_step':
          setFeedOverride((prev) => {
            const next = prev >= 160 ? 60 : prev + 20;
            flashPendantHint(`OVERRIDE ${next}%`);
            return next;
          });
          break;
        case 'focus_pendant':
          handleCameraPreset('pendant');
          setDockCollapsed(true);
          flashPendantHint('BANG CNC 3D');
          break;
        case 'mode':
          if (action.mode === 'REF') {
            handleHomeMachine();
            flashPendantHint('HOME REF G28');
          } else {
            setMode(action.mode);
            setDockCollapsed(false);
            flashPendantHint(`MODE ${action.mode}`);
          }
          break;
        case 'jog':
          handleJogAxis(action.axis, action.delta);
          flashPendantHint(`${action.axis} ${action.delta >= 0 ? '+' : ''}${action.delta}`);
          break;
        case 'softkey': {
          const map: Array<() => void> = [
            () => { setMode('AUTO'); setDockCollapsed(false); flashPendantHint('SOFTKEY AUTO'); },
            () => { setMode('MDI'); setDockCollapsed(false); flashPendantHint('SOFTKEY MDI'); },
            () => { setMode('OFFSET'); setDockCollapsed(false); flashPendantHint('SOFTKEY OFFSET'); },
            () => { setMode('CYCLE'); setDockCollapsed(false); flashPendantHint('SOFTKEY CYCLE'); },
            () => { setMode('JOG'); setDockCollapsed(false); flashPendantHint('SOFTKEY JOG'); },
            () => { handleToggleDoor(); flashPendantHint(doorOpenRef.current ? 'CUA MO' : 'CUA DONG'); },
          ];
          map[action.index]?.();
          break;
        }
        case 'keypad':
          setMode('MDI');
          setDockCollapsed(false);
          flashPendantHint('MO SOAN MDI');
          break;
      }
    },
    [
      flashPendantHint,
      handleCameraPreset,
      handleCycleStart,
      handleFeedHold,
      handleHomeMachine,
      handleJogAxis,
      handleReset,
      handleToggleCoolant,
      handleToggleDoor,
      handleToggleEStop,
    ]
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#d2dae3]">
      {/* Full-Viewport 3D CNC Lathe Stage */}
      <LatheViewport
        stateRef={viewportStateRef}
        onContextError={setContextError}
        onPendantAction={handlePendantAction}
        onPendantHover={setPendantHoverLabel}
      />

      {/* Clean transient tooltip when hovering/clicking directly on the 3D CNC pendant */}
      {(pendantHoverLabel || pendantToast) && (
        <div
          role="status"
          className="fixed top-[74px] left-5 z-20 pointer-events-none bg-[#121720]/94 border border-sky-500/60 text-sky-100 text-xs font-medium px-3 py-1.5 rounded shadow-lg"
        >
          {pendantHoverLabel || `Bảng CNC: ${pendantToast}`}
        </div>
      )}

      {contextError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#e6ebf0]/95 p-6 text-center">
          <div className="max-w-md bg-white border border-slate-300 rounded-lg p-6 shadow-lg">
            <h1 className="text-lg font-bold text-slate-900 mb-2">Không thể khởi tạo khung 3D</h1>
            <p className="text-sm text-slate-600">{contextError}</p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Brand & Machine Spec Header (Zero pills, zero pulsing dots!) */}
      <header className="fixed top-4 left-5 z-20 pointer-events-none select-none">
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 leading-none">
          DMTG · VSL Ø500×1000
        </h1>
        <p className="text-xs text-slate-600 mt-1 font-medium">
          <span>Máy tiện CNC 5 trục</span>
          <span className="mx-1.5 text-slate-400">·</span>
          <span>X / Y / Z / B / C</span>
          <span className="mx-1.5 text-slate-400">·</span>
          <span>Mô phỏng đường chạy dao thời gian thực</span>
        </p>
      </header>

      {/* Top-Right Clean Camera Views & Chamber Door Controls */}
      <nav
        aria-label="Góc nhìn camera và thiết bị máy"
        className="fixed top-4 right-5 z-20 flex flex-wrap items-center justify-end gap-1.5 pointer-events-auto"
      >
        <div className="flex items-center gap-0.5 bg-[#121720]/92 border border-slate-700/80 rounded-md p-0.5">
          {CAMERA_BUTTONS.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => handleCameraPreset(btn.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                cameraPreset === btn.id
                  ? 'bg-[#1f8fc2] text-white'
                  : 'text-slate-200 hover:bg-slate-700/80'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleToggleDoor}
          className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-[#121720]/92 hover:bg-[#1e2736] text-slate-100 border border-slate-700/80 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          {snapshot.doorOpen ? <DoorOpen className="w-3.5 h-3.5 text-sky-300" /> : <DoorClosed className="w-3.5 h-3.5 text-amber-300" />}
          {snapshot.doorOpen ? 'Đóng cửa' : 'Mở cửa'}
        </button>

        <button
          type="button"
          onClick={handleToggleCoolant}
          aria-pressed={snapshot.coolant || coolantVisualOverride}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold border rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            snapshot.coolant || coolantVisualOverride
              ? 'bg-[#1f8fc2] border-sky-300 text-white'
              : 'bg-[#121720]/92 hover:bg-[#1e2736] text-slate-200 border-slate-700/80'
          }`}
        >
          <Droplets className="w-3.5 h-3.5" />
          Dung dịch
        </button>

        <button
          type="button"
          onClick={() => setShowToolpath((v) => !v)}
          aria-pressed={showToolpath}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold border rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
            showToolpath
              ? 'bg-[#121720]/92 border-sky-400 text-sky-300'
              : 'bg-[#121720]/92 border-slate-700/80 text-slate-400'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          Đường dao
        </button>
      </nav>

      {/* Collapsible Bottom CNC Operator Control Dock */}
      <CncControlDock
        mode={mode}
        onModeChange={setMode}
        collapsed={dockCollapsed}
        onToggleCollapse={() => setDockCollapsed((c) => !c)}
        snapshot={snapshot}
        parsed={parsed}
        gcode={gcode}
        onGcodeChange={setGcode}
        onApplyProgram={handleApplyProgram}
        activePresetId={activePresetId}
        onSelectPreset={handleSelectPreset}
        stock={stock}
        onStockChange={setStock}
        feedOverride={feedOverride}
        onFeedOverrideChange={setFeedOverride}
        spindleOverride={spindleOverride}
        onSpindleOverrideChange={setSpindleOverride}
        showToolpath={showToolpath}
        onToggleToolpath={() => setShowToolpath((v) => !v)}
        singleBlock={singleBlock}
        onToggleSingleBlock={() => setSingleBlock((v) => !v)}
        onCycleStart={handleCycleStart}
        onFeedHold={handleFeedHold}
        onReset={handleReset}
        onToggleEStop={handleToggleEStop}
        onRunMdiBlock={handleRunMdiBlock}
        onScrubProgress={handleScrubProgress}
        tools={tools}
        onUpdateTool={handleUpdateTool}
        onMeasureToolAxis={handleMeasureToolAxis}
        workOffsets={workOffsets}
        onUpdateWorkOffset={handleUpdateWorkOffset}
        onJogAxis={handleJogAxis}
        onSelectToolManual={handleSelectToolManual}
        onSpindleCommand={handleSpindleCommand}
        onToggleCoolant={handleToggleCoolant}
        onToggleDoor={handleToggleDoor}
        onToggleTailstock={handleToggleTailstock}
        onGenerateCycle={handleGenerateCycle}
        onHomeMachine={handleHomeMachine}
      />
    </main>
  );
}
