import {
  ConversationalParams,
  MachineAxes,
  MilledFeature,
  MotionSegment,
  MotionType,
  ParsedProgram,
  ProgramIssue,
  StockConfig,
  StockProfile,
  ToolOffset,
  WorkOffset,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function stripComment(line: string): string {
  // Remove (...) and ;... comments
  let out = line.replace(/\([^)]*\)/g, '');
  const semi = out.indexOf(';');
  if (semi >= 0) out = out.slice(0, semi);
  return out.trim().toUpperCase();
}

interface ParsedWord {
  letter: string;
  value: number;
}

function tokenizeWords(cleanLine: string): ParsedWord[] {
  const words: ParsedWord[] = [];
  const regex = /([A-Z])\s*([-+]?\d*\.?\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(cleanLine)) !== null) {
    words.push({ letter: m[1], value: parseFloat(m[2]) });
  }
  return words;
}

function cloneAxes(a: MachineAxes): MachineAxes {
  return { x: a.x, y: a.y, z: a.z, b: a.b, c: a.c };
}

function dist3D(a: MachineAxes, b: MachineAxes): number {
  // X is diameter -> radius delta is (b.x - a.x) / 2
  const dx = (b.x - a.x) * 0.5;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const db = (b.b - a.b) * 0.3;
  const dc = (b.c - a.c) * 0.15;
  return Math.sqrt(dx * dx + dy * dy + dz * dz + db * db + dc * dc);
}

export function getActiveToolOffset(tools: ToolOffset[], toolId: number): ToolOffset | undefined {
  return tools.find((t) => t.id === toolId);
}

export function workToMachine(work: MachineAxes, wOff: WorkOffset, tool?: ToolOffset): MachineAxes {
  return {
    x: work.x + wOff.x + (tool ? tool.geomX + tool.wearX : 0),
    y: work.y + wOff.y + (tool ? tool.geomY : 0),
    z: work.z + wOff.z + (tool ? tool.geomZ + tool.wearZ : 0),
    b: work.b + wOff.b + (tool ? tool.geomB : 0),
    c: work.c + wOff.c,
  };
}

/**
 * Real-life CNC operator touch-off calculation (MEAS softkey).
 * Given current machine coordinate and operator's measured workpiece value,
 * returns the new tool geometry offset so displayed work coord equals measured value.
 */
export function computeTouchOffOffset(
  currentMachineCoord: number,
  workOffsetVal: number,
  wearVal: number,
  measuredValue: number
): number {
  const newGeom = currentMachineCoord - workOffsetVal - wearVal - measuredValue;
  return Math.round(newGeom * 1000) / 1000;
}

/**
 * Parse ISO G-code (FANUC 0i-TF lathe + 5-axis B/C/Y live-tooling extensions).
 */
export function parseGCode(
  gcode: string,
  _stock: StockConfig,
  workOffsets: WorkOffset[]
): ParsedProgram {
  const rawLines = gcode.split(/\r?\n/);
  const segments: MotionSegment[] = [];
  const issues: ProgramIssue[] = [];

  let pos: MachineAxes = { x: 110, y: 0, z: 55, b: 0, c: 0 };
  let motionMode: MotionType = 'rapid';
  let absolute = true;
  let activeToolId = 1;
  let spindleRpm = 0;
  let spindleDir: 0 | 1 | -1 = 0;
  let liveToolRpm = 0;
  let coolant = false;
  let feedVal = 0.25; // mm/rev default
  let feedPerMin = false;
  let activeWorkCode: 'G54' | 'G55' | 'G56' = 'G54';
  let pendingG76P: { springPasses: number; angle: number; depth?: number; minCut?: number } | null = null;
  let segId = 1;

  const RAPID_SPEED_MM_S = 145; // snappy visual rapid feed

  const computeSimFeedMmPerSec = (type: MotionType): number => {
    if (type === 'rapid') return RAPID_SPEED_MM_S;
    if (type === 'thread') return 85;
    if (type === 'mill' || type === 'drill') return 42;
    // Scale realistic feed to enjoyable real-time simulation speed
    const mmPerMin = feedPerMin
      ? Math.max(40, feedVal)
      : Math.max(60, feedVal * Math.max(600, spindleRpm || 1000));
    return clamp(mmPerMin / 14, 18, 88);
  };

  const pushSeg = (
    lineIndex: number,
    sourceText: string,
    type: MotionType,
    to: MachineAxes,
    extra?: Partial<MotionSegment>
  ) => {
    const distance = dist3D(pos, to);
    if (type !== 'dwell' && distance < 0.001) {
      pos = cloneAxes(to);
      return;
    }
    const spd = computeSimFeedMmPerSec(type);
    const durationSec = type === 'dwell'
      ? Math.max(0.1, extra?.dwellSec ?? 0.3)
      : Math.max(0.06, distance / spd);

    const isCutting =
      type === 'linear' ||
      type === 'arc_cw' ||
      type === 'arc_ccw' ||
      type === 'thread' ||
      type === 'mill' ||
      type === 'drill';

    segments.push({
      id: segId++,
      lineIndex,
      sourceText,
      type,
      toolId: activeToolId,
      from: cloneAxes(pos),
      to: cloneAxes(to),
      spindleRpm,
      spindleDir,
      liveToolRpm,
      coolant,
      feedMmPerMin: type === 'rapid' ? RAPID_SPEED_MM_S * 60 : feedPerMin ? feedVal : feedVal * Math.max(1, spindleRpm),
      durationSec,
      isCutting,
      ...extra,
    });
    pos = cloneAxes(to);
  };

  for (let i = 0; i < rawLines.length; i++) {
    const raw = rawLines[i];
    const clean = stripComment(raw);
    if (!clean) continue;
    if (/^O\d+/i.test(clean) || clean === '%') continue;

    const words = tokenizeWords(clean);
    if (words.length === 0) continue;

    let hasMotionTarget = false;
    let nextX = pos.x;
    let nextY = pos.y;
    let nextZ = pos.z;
    let nextB = pos.b;
    let nextC = pos.c;
    let wordG76 = false;
    let wordG28 = false;
    let wordDwellP: number | null = null;
    let wordR: number | undefined;
    let wordI: number | undefined;
    let wordK: number | undefined;
    let wordP: number | undefined;
    let wordQ: number | undefined;
    let wordF: number | undefined;
    let lineMotionOverride: MotionType | null = null;

    for (const w of words) {
      switch (w.letter) {
        case 'N':
          // line number
          break;
        case 'G': {
          const g = Math.round(w.value * 10) / 10;
          if (g === 0) motionMode = 'rapid';
          else if (g === 1) motionMode = 'linear';
          else if (g === 2) motionMode = 'arc_cw';
          else if (g === 3) motionMode = 'arc_ccw';
          else if (g === 4) lineMotionOverride = 'dwell';
          else if (g === 28) wordG28 = true;
          else if (g === 54) activeWorkCode = 'G54';
          else if (g === 55) activeWorkCode = 'G55';
          else if (g === 56) activeWorkCode = 'G56';
          else if (g === 76) wordG76 = true;
          else if (g === 90) absolute = true;
          else if (g === 91) absolute = false;
          else if (g === 98) feedPerMin = true;
          else if (g === 99) feedPerMin = false;
          else if ([20, 21, 40, 41, 42, 50, 96, 97, 70, 71, 74, 75, 80, 112, 113].includes(Math.round(g))) {
            // supported modal/info codes
          } else {
            issues.push({ lineIndex: i, message: `Mã G${g} được bỏ qua trong mô phỏng`, severity: 'warning' });
          }
          break;
        }
        case 'M': {
          const m = Math.round(w.value);
          if (m === 3) { spindleDir = 1; liveToolRpm = 0; }
          else if (m === 4) { spindleDir = -1; liveToolRpm = 0; }
          else if (m === 5) { spindleDir = 0; }
          else if (m === 8) coolant = true;
          else if (m === 9) coolant = false;
          else if (m === 13 || m === 14) { spindleDir = 0; liveToolRpm = spindleRpm || 2000; }
          else if (m === 15) { liveToolRpm = 0; }
          else if (m === 30 || m === 2) { spindleDir = 0; liveToolRpm = 0; coolant = false; }
          break;
        }
        case 'T': {
          // T0101 -> station 1
          const tVal = Math.round(w.value);
          const station = tVal >= 100 ? Math.floor(tVal / 100) : tVal;
          if (station >= 1 && station <= 8) {
            activeToolId = station;
          } else {
            issues.push({ lineIndex: i, message: `Số dao T${tVal} ngoài dải 01–08`, severity: 'error' });
          }
          break;
        }
        case 'S':
          if (w.value >= 0) {
            spindleRpm = Math.min(4500, w.value);
            if (liveToolRpm > 0) liveToolRpm = spindleRpm;
          }
          break;
        case 'F':
          if (w.value > 0) {
            feedVal = w.value;
            wordF = w.value;
          }
          break;
        case 'X':
          nextX = absolute ? w.value : pos.x + w.value;
          hasMotionTarget = true;
          break;
        case 'Y':
          nextY = absolute ? w.value : pos.y + w.value;
          hasMotionTarget = true;
          break;
        case 'Z':
          nextZ = absolute ? w.value : pos.z + w.value;
          hasMotionTarget = true;
          break;
        case 'U':
          nextX = pos.x + w.value;
          hasMotionTarget = true;
          break;
        case 'W':
          nextZ = pos.z + w.value;
          hasMotionTarget = true;
          break;
        case 'B':
          nextB = clamp(w.value, -90, 90);
          hasMotionTarget = true;
          break;
        case 'C':
          nextC = ((w.value % 360) + 360) % 360;
          hasMotionTarget = true;
          break;
        case 'I': wordI = w.value; break;
        case 'K': wordK = w.value; break;
        case 'R': wordR = w.value; break;
        case 'P': wordP = w.value; wordDwellP = w.value; break;
        case 'Q': wordQ = w.value; break;
      }
    }

    // Apply subtle active work offset note verification
    void workOffsets.find((wo) => wo.code === activeWorkCode);

    if (lineMotionOverride === 'dwell') {
      const sec = wordDwellP ? (wordDwellP > 10 ? wordDwellP / 1000 : wordDwellP) : 0.3;
      pushSeg(i, raw.trim(), 'dwell', pos, { dwellSec: Math.min(2, sec) });
      continue;
    }

    if (wordG28) {
      const target: MachineAxes = { x: 112, y: 0, z: 60, b: 0, c: 0 };
      pushSeg(i, raw.trim(), 'rapid', target);
      continue;
    }

    if (wordG76) {
      // FANUC 2-line G76 threading cycle
      if (wordP !== undefined && !hasMotionTarget) {
        const pStr = String(Math.round(wordP)).padStart(6, '0');
        const springPasses = parseInt(pStr.slice(0, 2), 10) || 2;
        const angle = parseInt(pStr.slice(4, 6), 10) || 60;
        pendingG76P = { springPasses, angle, minCut: wordQ };
      } else if (hasMotionTarget) {
        const startX = pos.x;
        const startZ = pos.z;
        const coreDia = nextX;
        const endZ = nextZ;
        const pitch = wordF ?? 2.0;
        const radialDepth = wordP ? wordP / 1000 : Math.max(0.4, (startX - coreDia) * 0.5);
        const totalDepth = Math.max(0.3, radialDepth);
        const passes = clamp(Math.round(totalDepth / 0.35), 3, 6);
        const spring = pendingG76P?.springPasses ?? 1;

        for (let p = 1; p <= passes + spring; p++) {
          const frac = p <= passes ? Math.sqrt(p / passes) : 1.0;
          const passDia = startX - totalDepth * 2 * frac;
          pushSeg(i, `G76 Pass ${p}: Ø${passDia.toFixed(2)}`, 'rapid', { ...pos, x: passDia, z: startZ });
          pushSeg(i, raw.trim(), 'thread', { ...pos, x: passDia, z: endZ }, { threadPitch: pitch });
          pushSeg(i, `G76 Retract`, 'rapid', { ...pos, x: startX + 3, z: endZ });
          pushSeg(i, `G76 Return`, 'rapid', { ...pos, x: startX + 3, z: startZ });
        }
        pendingG76P = null;
      }
      continue;
    }

    if (hasMotionTarget) {
      let effectiveType: MotionType = motionMode;
      // Detect live-tooling milling/drilling based on active tool and Y/B/C moves
      if (effectiveType === 'linear') {
        if (activeToolId === 5) effectiveType = 'mill';
        else if (activeToolId === 6) effectiveType = 'drill';
      }

      const target: MachineAxes = { x: nextX, y: nextY, z: nextZ, b: nextB, c: nextC };
      const extra: Partial<MotionSegment> = {};
      if ((effectiveType === 'arc_cw' || effectiveType === 'arc_ccw')) {
        if (wordI !== undefined || wordK !== undefined) {
          extra.centerX = pos.x + (wordI ?? 0) * 2;
          extra.centerZ = pos.z + (wordK ?? 0);
        } else if (wordR !== undefined) {
          extra.arcRadius = Math.abs(wordR);
        }
      }
      pushSeg(i, raw.trim(), effectiveType, target, extra);
    }
  }

  const totalDurationSec = segments.reduce((sum, s) => sum + s.durationSec, 0);
  const estimatedCycleSec = Math.round(totalDurationSec * 1.45);

  return {
    lines: rawLines,
    segments,
    totalDurationSec,
    issues,
    estimatedCycleSec,
  };
}

/**
 * Create a clean cylindrical stock profile buffer for real-time lathe material removal.
 */
export function createStockProfile(stock: StockConfig, samples = 220): StockProfile {
  const initialRadius = Math.max(8, stock.diameter * 0.5);
  const radii = new Float32Array(samples);
  const machinedFlags = new Uint8Array(samples);
  const threadZones = new Float32Array(samples);
  radii.fill(initialRadius);
  return {
    length: Math.max(30, stock.length),
    initialRadius,
    samples,
    radii,
    machinedFlags,
    threadZones,
  };
}

/**
 * Apply turning material removal for a segment (from t0 to t1 in [0..1]).
 * Returns true if any stock material was actually cut.
 */
export function applySegmentCut(
  profile: StockProfile,
  seg: MotionSegment,
  milledFeatures: MilledFeature[],
  t0 = 0,
  t1 = 1
): { didCut: boolean; contact: { x: number; y: number; z: number } | null } {
  if (!seg.isCutting) return { didCut: false, contact: null };

  const x0 = seg.from.x + (seg.to.x - seg.from.x) * t0;
  const x1 = seg.from.x + (seg.to.x - seg.from.x) * t1;
  const z0 = seg.from.z + (seg.to.z - seg.from.z) * t0;
  const z1 = seg.from.z + (seg.to.z - seg.from.z) * t1;

  // Live-tooling 5-axis milling/drilling records a 3D feature on the workpiece
  if (seg.type === 'mill' || seg.type === 'drill') {
    if (t1 >= 0.96) {
      const rMid = Math.max(0, Math.min(x0, x1) * 0.5);
      const zMid = seg.type === 'drill' ? (z0 + z1) * 0.5 : (z0 + z1) * 0.5;
      const featId = `${seg.id}-${seg.type}`;
      if (!milledFeatures.some((f) => f.id === featId)) {
        milledFeatures.push({
          id: featId,
          kind: seg.type === 'drill' ? 'hole' : 'flat',
          z: clamp(zMid, -profile.length + 2, -2),
          radius: rMid,
          cDeg: seg.to.c,
          bDeg: seg.to.b,
          depth: Math.max(2, Math.abs(x1 - x0) * 0.5),
          size: seg.type === 'drill' ? 8 : 26,
        });
      }
    }
    const zCheck = (z0 + z1) * 0.5;
    const rCheck = Math.min(x0, x1) * 0.5;
    const inStock = zCheck <= 1 && zCheck >= -profile.length && rCheck <= profile.initialRadius + 1;
    return {
      didCut: inStock,
      contact: inStock ? { x: rCheck, y: seg.to.y, z: zCheck } : null,
    };
  }

  // Standard OD turning / grooving / threading removal along Z axis
  const n = profile.samples;
  const len = profile.length;
  const toolHalfW = seg.toolId === 3 ? 1.5 : 0.8;

  const zMin = Math.min(z0, z1) - toolHalfW;
  const zMax = Math.max(z0, z1) + toolHalfW;
  if (zMax < -len || zMin > 0.5) {
    return { didCut: false, contact: null };
  }

  let didCut = false;
  let lastCutR = 0;
  let lastCutZ = 0;

  const iStart = clamp(Math.floor(((zMin + len) / len) * (n - 1)), 0, n - 1);
  const iEnd = clamp(Math.ceil(((zMax + len) / len) * (n - 1)), 0, n - 1);

  const dzSeg = z1 - z0;

  for (let i = iStart; i <= iEnd; i++) {
    const z = -len + (i / (n - 1)) * len;
    let frac = 0.5;
    if (Math.abs(dzSeg) > 0.001) {
      frac = clamp((z - z0) / dzSeg, 0, 1);
    }
    const cutDia = x0 + (x1 - x0) * frac;
    const cutRad = Math.max(3, cutDia * 0.5);

    if (seg.type === 'thread' && seg.threadPitch) {
      if (cutRad <= profile.radii[i] + 1.2) {
        profile.threadZones[i] = seg.threadPitch;
        profile.machinedFlags[i] = 1;
        didCut = true;
        lastCutR = Math.min(profile.radii[i], cutRad);
        lastCutZ = z;
      }
      continue;
    }

    if (cutRad < profile.radii[i] - 0.02) {
      profile.radii[i] = cutRad;
      profile.machinedFlags[i] = 1;
      didCut = true;
      lastCutR = cutRad;
      lastCutZ = z;
    }
  }

  return {
    didCut,
    contact: didCut ? { x: lastCutR, y: 0, z: lastCutZ } : null,
  };
}

/**
 * Reconstruct the workpiece stock profile up to an exact playback progress (for scrubbing/reset).
 */
export function buildStockAtTime(
  stock: StockConfig,
  segments: MotionSegment[],
  timeSec: number,
  samples = 220
): { profile: StockProfile; milledFeatures: MilledFeature[] } {
  const profile = createStockProfile(stock, samples);
  const milledFeatures: MilledFeature[] = [];
  let acc = 0;

  for (const seg of segments) {
    if (timeSec <= acc) break;
    const segEnd = acc + seg.durationSec;
    if (timeSec >= segEnd) {
      applySegmentCut(profile, seg, milledFeatures, 0, 1);
    } else {
      const partial = clamp((timeSec - acc) / seg.durationSec, 0, 1);
      applySegmentCut(profile, seg, milledFeatures, 0, partial);
    }
    acc = segEnd;
  }

  return { profile, milledFeatures };
}

/**
 * Sample interpolated machine axes at a given time inside a parsed program.
 */
export function sampleAxesAtTime(
  segments: MotionSegment[],
  timeSec: number
): {
  axes: MachineAxes;
  activeSegment: MotionSegment | null;
  segProgress: number;
} {
  if (segments.length === 0) {
    return {
      axes: { x: 110, y: 0, z: 55, b: 0, c: 0 },
      activeSegment: null,
      segProgress: 0,
    };
  }

  let acc = 0;
  for (const seg of segments) {
    const end = acc + seg.durationSec;
    if (timeSec <= end) {
      const t = clamp((timeSec - acc) / Math.max(0.0001, seg.durationSec), 0, 1);
      return {
        axes: {
          x: seg.from.x + (seg.to.x - seg.from.x) * t,
          y: seg.from.y + (seg.to.y - seg.from.y) * t,
          z: seg.from.z + (seg.to.z - seg.from.z) * t,
          b: seg.from.b + (seg.to.b - seg.from.b) * t,
          c: seg.from.c + (seg.to.c - seg.from.c) * t,
        },
        activeSegment: seg,
        segProgress: t,
      };
    }
    acc = end;
  }

  const last = segments[segments.length - 1];
  return {
    axes: cloneAxes(last.to),
    activeSegment: last,
    segProgress: 1,
  };
}

/**
 * Conversational / ShopTurn-style G-code generator mirroring real CNC operator parameter input.
 */
export function generateCycleGCode(params: ConversationalParams): string {
  const safeX = (params.stockDia + 6).toFixed(1);
  const tCode = `T${String(params.toolId).padStart(2, '0')}${String(params.toolId).padStart(2, '0')}`;

  if (params.kind === 'stepped_od') {
    const lines: string[] = [
      `O1001 (CHU TRINH TIEN THO BAC NGOAI)`,
      `G21 G40 G90 G97 G54`,
      `${tCode}`,
      `M03 S${Math.round(params.spindleRpm)} M08`,
      `G00 X${safeX} Z${(params.startZ + 2).toFixed(1)}`,
    ];
    const ap = Math.max(0.5, params.depthOfCut);
    let curDia = params.stockDia;
    const minDia = Math.max(10, Math.min(params.targetDia, params.stockDia));
    while (curDia - ap * 2 > minDia + 0.3) {
      curDia -= ap * 2;
      lines.push(`G01 X${curDia.toFixed(1)} Z${(params.startZ + 1).toFixed(1)} F${params.feedRate.toFixed(2)}`);
      lines.push(`G01 Z${params.endZ.toFixed(1)} F${params.feedRate.toFixed(2)}`);
      lines.push(`G00 X${(curDia + 3).toFixed(1)} Z${(params.startZ + 2).toFixed(1)}`);
    }
    // Finish pass with optional taper
    lines.push(`(--- LAT TIEN TINH ---)`);
    lines.push(`G00 X${minDia.toFixed(1)} Z${(params.startZ + 1).toFixed(1)}`);
    if (Math.abs(params.taperDia - minDia) > 0.5) {
      lines.push(`G01 X${params.taperDia.toFixed(1)} Z${params.endZ.toFixed(1)} F${(params.feedRate * 0.6).toFixed(2)}`);
    } else {
      lines.push(`G01 Z${params.endZ.toFixed(1)} F${(params.feedRate * 0.6).toFixed(2)}`);
    }
    lines.push(`G00 X${(params.stockDia + 22).toFixed(1)} Z40`);
    lines.push(`M09 M05`);
    lines.push(`M30`);
    return lines.join('\n');
  }

  if (params.kind === 'groove') {
    const zPos = params.endZ;
    return [
      `O1002 (CHU TRINH CAT RANH NGOAI)`,
      `G21 G40 G90 G97 G54`,
      `T0303`,
      `M03 S${Math.round(params.spindleRpm)} M08`,
      `G00 X${safeX} Z${zPos.toFixed(1)}`,
      `G01 X${params.targetDia.toFixed(1)} F${params.feedRate.toFixed(2)}`,
      `G04 P300`,
      `G00 X${safeX}`,
      `G00 X${(params.stockDia + 24).toFixed(1)} Z40`,
      `M09 M05`,
      `M30`,
    ].join('\n');
  }

  if (params.kind === 'thread') {
    const core = Math.max(8, params.targetDia - params.threadDepth * 2);
    const pMicro = Math.round(params.threadDepth * 1000);
    return [
      `O1003 (CHU TRINH TIEN REN G76)`,
      `G21 G40 G90 G97 G54`,
      `T0404`,
      `M03 S${Math.round(params.spindleRpm)} M08`,
      `G00 X${(params.targetDia + 3).toFixed(1)} Z${(params.startZ + 4).toFixed(1)}`,
      `G76 P020060 Q120 R0.05`,
      `G76 X${core.toFixed(2)} Z${params.endZ.toFixed(1)} P${pMicro} Q300 F${params.threadPitch.toFixed(2)}`,
      `G00 X${(params.stockDia + 26).toFixed(1)} Z45`,
      `M09 M05`,
      `M30`,
    ].join('\n');
  }

  if (params.kind === 'mill_hex') {
    const sides = clamp(Math.round(params.cCount), 2, 8);
    const stepDeg = 360 / sides;
    const flatX = Math.max(16, params.targetDia);
    const lines = [
      `O1004 (PHAY DA GIAC ${sides} MAT TRUC Y/C)`,
      `G21 G40 G90 G97 G54`,
      `M05`,
      `T0505 (DAO PHAY NGON CHU DONG)`,
      `M13 S${Math.round(params.spindleRpm)} B0`,
    ];
    for (let i = 0; i < sides; i++) {
      const ang = Math.round(i * stepDeg);
      lines.push(`G00 X${(flatX + 10).toFixed(1)} Y-18 Z${params.endZ.toFixed(1)} C${ang}`);
      lines.push(`G01 X${flatX.toFixed(1)} Y-18 F${params.feedRate.toFixed(2)}`);
      lines.push(`G01 Y18 F${params.feedRate.toFixed(2)}`);
    }
    lines.push(`G00 X105 Y0 Z35 C0`);
    lines.push(`M15 M09`);
    lines.push(`M30`);
    return lines.join('\n');
  }

  // drill_angled (5-axis B tilt)
  const count = clamp(Math.round(params.cCount), 1, 8);
  const stepDeg = 360 / count;
  const lines = [
    `O1005 (KHOAN NGHIENG 5 TRUC B=${params.bAngle} DO)`,
    `G21 G40 G90 G97 G54`,
    `M05`,
    `T0606 (MUI KHOAN CHU DONG)`,
    `M13 S${Math.round(params.spindleRpm)} B${params.bAngle.toFixed(1)}`,
  ];
  for (let i = 0; i < count; i++) {
    const ang = Math.round(i * stepDeg);
    lines.push(`G00 X${(params.stockDia + 8).toFixed(1)} Z${params.endZ.toFixed(1)} C${ang}`);
    lines.push(`G01 X${Math.max(16, params.stockDia - params.holeDepth * 2).toFixed(1)} Z${(params.endZ - Math.sin((params.bAngle * Math.PI) / 180) * params.holeDepth).toFixed(1)} F${params.feedRate.toFixed(2)}`);
  }
  lines.push(`G00 X110 Z50 B0 C0`);
  lines.push(`M15 M09`);
  lines.push(`M30`);
  return lines.join('\n');
}
