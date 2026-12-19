import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySegmentCut,
  buildStockAtTime,
  computeTouchOffOffset,
  createStockProfile,
  generateCycleGCode,
  parseGCode,
  sampleAxesAtTime,
  workToMachine,
} from './engine';
import { DEFAULT_TOOLS, DEFAULT_WORK_OFFSETS, DEMO_PRESETS } from './presets';

test('parseGCode parses all 3 built-in 5-axis demo presets without errors', () => {
  for (const preset of DEMO_PRESETS) {
    const parsed = parseGCode(preset.gcode, preset.stock, DEFAULT_WORK_OFFSETS);
    assert.ok(parsed.segments.length > 5, `Expected >5 segments for ${preset.id}`);
    assert.ok(parsed.totalDurationSec > 1, `Expected positive duration for ${preset.id}`);
    const errors = parsed.issues.filter((i) => i.severity === 'error');
    assert.equal(errors.length, 0, `Unexpected errors in ${preset.id}: ${errors.map((e) => e.message).join(', ')}`);
  }
});

test('parseGCode handles incremental U/W, diameter X, G76 threading, and 5-axis B/C/Y', () => {
  const code = `
    G21 G90 G54
    T0404
    M03 S800
    G00 X45 Z4
    G76 P020060 Q100 R0.05
    G76 X39.4 Z-50 P1300 Q350 F2.0
    M05
    T0505
    M13 S2000 B30
    G00 X60 Y-10 Z-20 C120
    G01 Y10 F0.2
  `;
  const parsed = parseGCode(code, { diameter: 60, length: 120, materialId: 'c45' }, DEFAULT_WORK_OFFSETS);
  const threadSegs = parsed.segments.filter((s) => s.type === 'thread');
  assert.ok(threadSegs.length >= 3, 'G76 should expand into multiple threading passes');
  assert.equal(threadSegs[0].threadPitch, 2.0);

  const millSegs = parsed.segments.filter((s) => s.type === 'mill');
  assert.equal(millSegs.length, 1);
  assert.equal(millSegs[0].to.b, 30);
  assert.equal(millSegs[0].to.c, 120);
  assert.equal(millSegs[0].to.y, 10);
});

test('applySegmentCut reduces workpiece outer radius accurately and marks thread zone', () => {
  const stock = { diameter: 70, length: 140, materialId: 'al6061' as const };
  const profile = createStockProfile(stock, 100);
  const milled: any[] = [];

  const parsed = parseGCode(
    `T0101\nM03 S1200\nG00 X75 Z2\nG01 X50 Z2\nG01 Z-60 F0.25`,
    stock,
    DEFAULT_WORK_OFFSETS
  );
  for (const seg of parsed.segments) {
    applySegmentCut(profile, seg, milled, 0, 1);
  }

  // Right tip (near z=0, last index) should be cut down to radius 25mm (Ø50)
  assert.ok(Math.abs(profile.radii[profile.samples - 5] - 25) < 0.2);
  assert.equal(profile.machinedFlags[profile.samples - 5], 1);
  // Far left near chuck (z=-130, early index) remains untouched at radius 35mm (Ø70)
  assert.ok(Math.abs(profile.radii[5] - 35) < 0.05);
  assert.equal(profile.machinedFlags[5], 0);
});

test('buildStockAtTime records 5-axis live-tooling milled flats and angled holes', () => {
  const preset = DEMO_PRESETS.find((p) => p.id === 'flange-5axis')!;
  const parsed = parseGCode(preset.gcode, preset.stock, DEFAULT_WORK_OFFSETS);
  const result = buildStockAtTime(preset.stock, parsed.segments, parsed.totalDurationSec + 1);
  const flats = result.milledFeatures.filter((f) => f.kind === 'flat');
  const holes = result.milledFeatures.filter((f) => f.kind === 'hole');
  assert.ok(flats.length >= 6, 'Should record 6 hex milled flats');
  assert.ok(holes.length >= 3, 'Should record 3 angled B30° holes');
  assert.equal(holes[0].bDeg, 30);
});

test('computeTouchOffOffset and workToMachine round-trip accurately', () => {
  const workOff = DEFAULT_WORK_OFFSETS[0];
  const tool = { ...DEFAULT_TOOLS[0], wearX: -0.02 };
  const machineX = 104.5;
  const measuredDia = 50.0;
  const newGeomX = computeTouchOffOffset(machineX, workOff.x, tool.wearX, measuredDia);
  assert.equal(newGeomX, 54.52);

  const updatedTool = { ...tool, geomX: newGeomX };
  const roundTrip = workToMachine({ x: measuredDia, y: 0, z: 0, b: 0, c: 0 }, workOff, updatedTool);
  assert.ok(Math.abs(roundTrip.x - machineX) < 0.001);
});

test('generateCycleGCode produces valid executable G-code for all cycle types', () => {
  const base = {
    stockDia: 70,
    startZ: 0,
    endZ: -60,
    targetDia: 46,
    taperDia: 52,
    depthOfCut: 3,
    feedRate: 0.25,
    spindleRpm: 1200,
    toolId: 1,
    grooveWidth: 3,
    threadPitch: 2.0,
    threadDepth: 1.3,
    bAngle: 30,
    cCount: 6,
    holeDia: 8,
    holeDepth: 12,
  };

  for (const kind of ['stepped_od', 'groove', 'thread', 'mill_hex', 'drill_angled'] as const) {
    const code = generateCycleGCode({ ...base, kind });
    const parsed = parseGCode(code, { diameter: 70, length: 140, materialId: 'al6061' }, DEFAULT_WORK_OFFSETS);
    assert.ok(parsed.segments.length >= 2, `Cycle ${kind} should produce segments`);
    const errors = parsed.issues.filter((i) => i.severity === 'error');
    assert.equal(errors.length, 0);
  }
});

test('sampleAxesAtTime interpolates smoothly along segment', () => {
  const parsed = parseGCode(`G00 X100 Z50\nG01 X60 Z10 F0.5`, { diameter: 70, length: 120, materialId: 'al6061' }, DEFAULT_WORK_OFFSETS);
  const seg = parsed.segments[0];
  const mid = sampleAxesAtTime([seg], seg.durationSec * 0.5);
  assert.ok(Math.abs(mid.axes.x - (seg.from.x + seg.to.x) * 0.5) < 0.1);
  assert.ok(Math.abs(mid.axes.z - (seg.from.z + seg.to.z) * 0.5) < 0.1);
});
