export type CncMode = 'AUTO' | 'EDIT' | 'MDI' | 'OFFSET' | 'CYCLE' | 'JOG' | 'MPG' | 'REF';

export type CameraPresetId = 'overview' | 'chamber' | 'turret' | 'pendant' | 'top';

export type MaterialId = 'al6061' | 'c45' | 'inox304' | 'brass';

export interface StockMaterial {
  id: MaterialId;
  name: string;
  color: number;
  roughness: number;
  metalness: number;
  cutColor: number;
  cutRoughness: number;
  cutVc: number; // recommended cutting speed m/min
}

export interface StockConfig {
  diameter: number; // mm (e.g., 70)
  length: number;   // mm protruding from chuck jaws (e.g., 160)
  materialId: MaterialId;
}

export type ToolKind = 'rough_od' | 'finish_od' | 'groove' | 'thread' | 'drill' | 'live_endmill' | 'live_drill' | 'boring';

export interface ToolOffset {
  id: number;        // 1..8
  name: string;
  kind: ToolKind;
  geomX: number;     // mm (diameter offset)
  geomZ: number;     // mm
  geomY: number;     // mm
  geomB: number;     // deg
  wearX: number;     // mm (fine micron compensation)
  wearZ: number;     // mm
  noseR: number;     // mm (insert nose radius 0.4, 0.8...)
  tipDir: number;    // ISO imaginary tool nose direction 0..9
  insertColor: number;
  width: number;     // mm (for groove/mill tool)
}

export interface WorkOffset {
  code: 'G54' | 'G55' | 'G56';
  x: number; // mm (diameter)
  y: number; // mm
  z: number; // mm (distance from chuck face to workpiece right Z0 face)
  b: number; // deg
  c: number; // deg
}

export interface MachineAxes {
  x: number; // Diameter coordinate in Work coords (mm)
  y: number; // Vertical milling offset (mm)
  z: number; // Axial coordinate from workpiece right face Z0 (mm, negative into part)
  b: number; // Live-tooling head tilt angle (deg, -90..+90)
  c: number; // Main spindle angular position (deg, 0..360)
}

export type MotionType = 'rapid' | 'linear' | 'arc_cw' | 'arc_ccw' | 'thread' | 'mill' | 'drill' | 'dwell';

export interface MotionSegment {
  id: number;
  lineIndex: number;
  sourceText: string;
  type: MotionType;
  toolId: number;
  from: MachineAxes;
  to: MachineAxes;
  centerX?: number; // radius-space relative? stored in diameter coords for X
  centerZ?: number;
  arcRadius?: number;
  spindleRpm: number;
  spindleDir: 0 | 1 | -1; // 0=stop, 1=CW (M03), -1=CCW (M04)
  liveToolRpm: number;
  coolant: boolean;
  feedMmPerMin: number; // normalized for real-time simulation
  durationSec: number;
  isCutting: boolean;
  threadPitch?: number;
  dwellSec?: number;
}

export interface ProgramIssue {
  lineIndex: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface ParsedProgram {
  lines: string[];
  segments: MotionSegment[];
  totalDurationSec: number;
  issues: ProgramIssue[];
  estimatedCycleSec: number;
}

export interface MilledFeature {
  id: string;
  kind: 'flat' | 'hole' | 'slot';
  z: number;      // mm from Z0 (negative into workpiece)
  radius: number; // mm radial distance from axis
  cDeg: number;   // deg spindle angle
  bDeg: number;   // deg tilt angle
  depth: number;  // mm
  size: number;   // width or diameter mm
}

export interface StockProfile {
  length: number;
  initialRadius: number;
  samples: number;
  radii: Float32Array;       // current radius at sample i (z = -length -> 0)
  machinedFlags: Uint8Array; // 1 if cut (shiny), 0 if raw stock
  threadZones: Float32Array; // pitch > 0 if threaded at sample i
}

export interface DemoPreset {
  id: string;
  name: string;
  shortDesc: string;
  stock: StockConfig;
  gcode: string;
}

export interface ConversationalParams {
  kind: 'stepped_od' | 'groove' | 'thread' | 'mill_hex' | 'drill_angled';
  stockDia: number;
  startZ: number;
  endZ: number;
  targetDia: number;
  taperDia: number;
  depthOfCut: number;     // ap (mm)
  feedRate: number;       // f (mm/rev or mm/min)
  spindleRpm: number;
  toolId: number;
  grooveWidth: number;
  threadPitch: number;    // P (mm)
  threadDepth: number;    // mm radial
  bAngle: number;         // deg for 5-axis angled drill/mill
  cCount: number;         // number of indexed holes/flats
  holeDia: number;
  holeDepth: number;
}

export interface SimSnapshot {
  axes: MachineAxes;       // Work coordinates (G54)
  machineAxes: MachineAxes;// Machine coordinates (with offsets)
  activeToolId: number;
  spindleRpm: number;
  spindleDir: 0 | 1 | -1;
  liveToolRpm: number;
  coolant: boolean;
  feedDisplay: number;
  activeLineIndex: number;
  activeLineText: string;
  activeMotionType: MotionType | 'idle';
  isRunning: boolean;
  isPaused: boolean;
  progress: number;        // 0..1
  alarmText: string | null;
  eStop: boolean;
  doorOpen: boolean;
  tailstockEngaged: boolean;
  isCuttingActive: boolean;
  cutContactPoint: { x: number; y: number; z: number } | null;
}

export type PendantAction =
  | { kind: 'estop' }
  | { kind: 'cycle_start' }
  | { kind: 'feed_hold' }
  | { kind: 'reset' }
  | { kind: 'coolant' }
  | { kind: 'door' }
  | { kind: 'override_step' }
  | { kind: 'focus_pendant' }
  | { kind: 'mode'; mode: CncMode }
  | { kind: 'jog'; axis: 'X' | 'Y' | 'Z' | 'B'; delta: number }
  | { kind: 'softkey'; index: number }
  | { kind: 'keypad'; label: string };

