import * as THREE from 'three';
import { SimSnapshot } from '../cnc/types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Brushed metal micro-bump / roughness map for chuck, ways, turret, and turned stock.
 */
export function createBrushedMetalTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 256);
  for (let y = 0; y < 256; y++) {
    const v = 105 + Math.floor(Math.sin(y * 0.7) * 18 + (Math.sin(y * 19.3) * 0.5 + 0.5) * 42);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, 512, 1);
  }
  const tex = finalizeTexture(canvas, anisotropy, false);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Studio showroom tile floor texture matching the bright industrial photo.
 */
export function createShowroomFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 1024);
  ctx.fillStyle = '#c8d0da';
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle sheen gradient per tile
  const step = 256;
  for (let gx = 0; gx < 4; gx++) {
    for (let gy = 0; gy < 4; gy++) {
      const shade = ((gx + gy) % 2 === 0) ? 208 : 201;
      ctx.fillStyle = `rgb(${shade},${shade + 5},${shade + 11})`;
      ctx.fillRect(gx * step + 2, gy * step + 2, step - 4, step - 4);
    }
  }
  // Crisp subtle expansion joints
  ctx.strokeStyle = 'rgba(95, 112, 130, 0.36)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 1024; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  const tex = finalizeTexture(canvas, anisotropy, true);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

/**
 * Soft radial contact shadow directly beneath the lathe pedestals.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 256);
  ctx.clearRect(0, 0, 512, 256);
  const grad = ctx.createRadialGradient(256, 128, 30, 256, 128, 240);
  grad.addColorStop(0, 'rgba(12, 18, 28, 0.72)');
  grad.addColorStop(0.55, 'rgba(18, 26, 38, 0.36)');
  grad.addColorStop(1, 'rgba(18, 26, 38, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Front dark slate bed skirt texture with cyan stripe, chevron, and bold "Ø500×1000".
 */
export function createBedSkirtTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 192);
  // Deep slate navy cast-iron paint
  const bg = ctx.createLinearGradient(0, 0, 0, 192);
  bg.addColorStop(0, '#1d2432');
  bg.addColorStop(0.5, '#161b26');
  bg.addColorStop(1, '#10141d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 192);

  // Subtle top bevel highlight
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 0, 1024, 6);

  // Left signature cyan diagonal chevron + thin horizontal line
  ctx.fillStyle = '#1f99cf';
  ctx.beginPath();
  ctx.moveTo(0, 134);
  ctx.lineTo(136, 134);
  ctx.lineTo(174, 96);
  ctx.lineTo(192, 96);
  ctx.lineTo(152, 140);
  ctx.lineTo(30, 192);
  ctx.lineTo(0, 192);
  ctx.closePath();
  ctx.fill();

  // Horizontal accent line running across the bed skirt
  ctx.fillStyle = '#25a7df';
  ctx.fillRect(0, 48, 995, 9);
  ctx.fillStyle = '#0e587a';
  ctx.fillRect(0, 57, 995, 3);

  // Bold white model designation "Ø500×1000"
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 50px "Barlow", Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('Ø500×1000', 228, 110);

  // Small VSL precision badge on far right
  ctx.fillStyle = '#7c8ca1';
  ctx.font = '600 18px "Barlow", Arial, sans-serif';
  ctx.fillText('CNC 5-AXIS TURNING CENTER', 675, 110);

  return finalizeTexture(canvas, anisotropy, true);
}

/**
 * Safety warning decal sheet placed on the left door cyan lower band.
 */
export function createSafetyDecalTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 160);
  ctx.fillStyle = '#1c8aba';
  ctx.fillRect(0, 0, 512, 160);

  // Translucent dark-blue border plate
  ctx.strokeStyle = 'rgba(20, 40, 65, 0.7)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 140);

  const cols = 4;
  const w = 114;
  for (let i = 0; i < cols; i++) {
    const x = 18 + i * (w + 6);
    ctx.fillStyle = 'rgba(235, 245, 250, 0.85)';
    ctx.fillRect(x, 18, w, 124);

    // Header band
    ctx.fillStyle = i === 2 ? '#dc2626' : '#f59e0b';
    ctx.fillRect(x, 18, w, 24);
    ctx.fillStyle = i === 2 ? '#ffffff' : '#111827';
    ctx.font = '700 11px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(i === 2 ? 'NGUY HIỂM' : 'CHÚ Ý', x + w / 2, 34);

    // Warning pictogram triangle / circle
    const cx = x + w / 2;
    const cy = 78;
    if (i === 2) {
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 15, cy - 15);
      ctx.lineTo(cx + 15, cy + 15);
      ctx.stroke();
    } else if (i === 3) {
      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.arc(cx, cy, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 22px Arial, sans-serif';
      ctx.fillText('!', cx, cy + 8);
    } else {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx + 23, cy + 18);
      ctx.lineTo(cx - 23, cy + 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#111827';
      ctx.font = '700 20px Arial, sans-serif';
      ctx.fillText(i === 0 ? '⚡' : '⚙', cx, cy + 12);
    }

    ctx.fillStyle = '#1e293b';
    ctx.font = '600 9px Arial, sans-serif';
    const labels = ['ĐIỆN ÁP CAO', 'TRỤC QUAY NHANH', 'CẤM MỞ KHI CHẠY', 'ĐEO KÍNH BẢO HỘ'];
    ctx.fillText(labels[i], cx, 128);
  }
  ctx.textAlign = 'left';

  return finalizeTexture(canvas, anisotropy, true);
}

/**
 * DMTG logo plate mounted on the dark apron below the control pendant.
 */
export function createDmtgLogoTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#1e232e';
  ctx.fillRect(0, 0, 512, 192);

  // Subtle brushed metal framing
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 176);

  // Blue orbit swoosh matching DMTG logo in reference photo
  ctx.save();
  ctx.translate(256, 102);
  ctx.rotate(-0.22);
  ctx.strokeStyle = '#1c83c5';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.ellipse(0, 0, 122, 48, 0, 0.25, Math.PI * 1.65);
  ctx.stroke();
  ctx.restore();

  // Bold DMTG lettering
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 84px "Barlow Condensed", "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DMTG', 256, 98);

  return finalizeTexture(canvas, anisotropy, true);
}

/**
 * FANUC-style operator control panel bezel & keypad texture around the live LCD screen.
 */
export function createPendantKeypadTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 620);
  // Dark matte industrial polycarbonate panel
  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, 1024, 620);

  // Recessed dark border
  ctx.strokeStyle = '#16191e';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 1000, 596);

  // Top label bar
  ctx.fillStyle = '#1f2329';
  ctx.fillRect(24, 22, 976, 40);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 20px "Barlow", Arial, sans-serif';
  ctx.fillText('DMTG · FANUC 0i-TF PLUS', 42, 48);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('5-AXIS TURNING', 810, 48);

  // Left control column (lamps, small square buttons, collar for 3D E-Stop)
  ctx.fillStyle = '#22262c';
  ctx.fillRect(28, 76, 170, 514);
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 76, 170, 514);

  // Indicator lamps row
  const lampColors = ['#22c55e', '#f59e0b', '#ef4444'];
  lampColors.forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(62 + idx * 50, 114, 11, 0, Math.PI * 2);
    ctx.fill();
  });

  // Small illuminated buttons
  const btnLabels = ['PWR', 'RST', 'ALM', 'CLN'];
  btnLabels.forEach((lbl, idx) => {
    const bx = 46 + (idx % 2) * 72;
    const by = 148 + Math.floor(idx / 2) * 44;
    ctx.fillStyle = idx === 2 ? '#b91c1c' : idx === 0 ? '#15803d' : '#4b5563';
    ctx.fillRect(bx, by, 58, 30);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(lbl, bx + 29, by + 20);
  });
  ctx.textAlign = 'left';

  // Center bezel around where the live LCD mesh sits
  ctx.fillStyle = '#181b20';
  ctx.fillRect(216, 76, 408, 310);

  // Softkey strip directly under LCD
  const softLabels = ['AUT', 'MDI', 'OFS', 'CYC', 'JOG', 'CỬA'];
  ctx.textAlign = 'center';
  ctx.font = '700 12px "Barlow", Arial, sans-serif';
  for (let i = 0; i < 6; i++) {
    const sx = 228 + i * 65;
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(sx, 396, 54, 24);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx, 396, 54, 24);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(softLabels[i], sx + 27, 412);
  }
  ctx.textAlign = 'left';

  // Right QWERTY / MDI keypad block (authentic beige-cream & yellow shift keys)
  ctx.fillStyle = '#252930';
  ctx.fillRect(644, 76, 352, 344);
  const cols = 6;
  const rows = 5;
  const keyW = 50;
  const keyH = 44;
  const keyLabels = [
    'O', 'N', 'G', 'X', 'Z', 'F',
    'Y', 'B', 'C', 'S', 'T', 'M',
    '7', '8', '9', 'U', 'W', 'R',
    '4', '5', '6', 'I', 'K', 'P',
    '1', '2', '3', '0', '.', '-',
  ];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const kx = 656 + c * 55;
      const ky = 90 + r * 54;
      const isNum = /[0-9.-]/.test(keyLabels[idx]);
      const isYellow = idx === 2 || idx === 3 || idx === 4;
      ctx.fillStyle = isYellow ? '#eab308' : isNum ? '#f3f4f6' : '#d1d5db';
      ctx.fillRect(kx, ky, keyW, keyH);
      ctx.strokeStyle = '#4b5563';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(kx, ky, keyW, keyH);
      ctx.fillStyle = '#111827';
      ctx.font = '700 20px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(keyLabels[idx], kx + keyW / 2, ky + 28);
    }
  }
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(656, 364, 105, 42);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText('INPUT', 708, 391);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(768, 364, 105, 42);
  ctx.fillStyle = '#111827';
  ctx.fillText('ALTER', 820, 391);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(880, 364, 105, 42);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('DELET', 932, 391);

  // Lower machine operation keypad matrix (AUTO/MDI/JOG/MPG, Cycle Start, Feed Hold)
  ctx.fillStyle = '#20242a';
  ctx.fillRect(216, 438, 780, 152);
  const modes = ['AUTO', 'EDIT', 'MDI', 'JOG', 'MPG', 'REF'];
  modes.forEach((m, i) => {
    const mx = 232 + i * 74;
    ctx.fillStyle = i === 0 ? '#0284c7' : '#d6d3d1';
    ctx.fillRect(mx, 456, 66, 38);
    ctx.fillStyle = i === 0 ? '#ffffff' : '#111827';
    ctx.font = '700 13px Arial, sans-serif';
    ctx.fillText(m, mx + 33, 480);
  });
  // Axis direction jog keys
  const jogs = ['+X', '-X', '+Z', '-Z', '+Y', '-Y', '+B', '-B'];
  jogs.forEach((j, i) => {
    const jx = 232 + (i % 4) * 74;
    const jy = 508 + Math.floor(i / 4) * 34;
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(jx, jy, 66, 28);
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText(j, jx + 33, jy + 19);
  });
  // Cycle Start & Feed Hold
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(720, 464, 118, 106);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px Arial, sans-serif';
  ctx.fillText('CYCLE', 779, 508);
  ctx.fillText('START', 779, 536);

  ctx.fillStyle = '#d97706';
  ctx.fillRect(856, 464, 118, 106);
  ctx.fillStyle = '#111827';
  ctx.fillText('FEED', 915, 508);
  ctx.fillText('HOLD', 915, 536);
  ctx.textAlign = 'left';

  return finalizeTexture(canvas, anisotropy, true);
}

/**
 * Dynamic live LCD canvas texture on the 3D pendant mirroring real-time CNC DRO & G-code!
 */
export class PendantScreenRenderer {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public texture: THREE.CanvasTexture;

  constructor(anisotropy: number) {
    const [canvas, ctx] = makeCanvas(512, 384);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = finalizeTexture(canvas, anisotropy, true);
  }

  update(snap: SimSnapshot, mode: string, actionHint?: string) {
    const ctx = this.ctx;
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, 512, 384);

    // Header bar
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(0, 0, 512, 38);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(`MODE: ${mode}`, 14, 25);
    ctx.fillStyle = snap.eStop ? '#f87171' : snap.isRunning ? '#4ade80' : '#facc15';
    ctx.fillText(snap.eStop ? 'E-STOP' : snap.isRunning ? 'RUN' : 'READY', 392, 25);
    if (actionHint) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(actionHint.slice(0, 18), 268, 25);
      ctx.textAlign = 'left';
    }

    // Big DRO readout
    const rows: Array<[string, string, string]> = [
      ['X Ø', snap.axes.x.toFixed(3), '#38bdf8'],
      ['Y', snap.axes.y.toFixed(3), '#a78bfa'],
      ['Z', snap.axes.z.toFixed(3), '#34d399'],
      ['B°', snap.axes.b.toFixed(2), '#fbbf24'],
      ['C°', snap.axes.c.toFixed(1), '#f472b6'],
    ];

    rows.forEach(([axis, val, color], idx) => {
      const y = 78 + idx * 44;
      ctx.fillStyle = '#16202e';
      ctx.fillRect(14, y - 28, 300, 38);
      ctx.fillStyle = color;
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText(axis, 24, y);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'right';
      ctx.fillText(val, 300, y);
      ctx.textAlign = 'left';
    });

    // Right status box
    ctx.fillStyle = '#16202e';
    ctx.fillRect(326, 50, 172, 214);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText('TOOL', 340, 78);
    ctx.fillStyle = '#facc15';
    ctx.font = '700 26px "JetBrains Mono", monospace';
    ctx.fillText(`T0${snap.activeToolId}0${snap.activeToolId}`, 340, 108);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText('SPINDLE', 340, 146);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(snap.spindleRpm)}`, 340, 174);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText('RPM', 426, 174);

    ctx.fillText('FEED', 340, 212);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(`${snap.feedDisplay.toFixed(1)}`, 340, 240);

    // Active G-code block footer
    ctx.fillStyle = '#101824';
    ctx.fillRect(14, 282, 484, 52);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 282, 484, 52);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 17px "JetBrains Mono", monospace';
    ctx.fillText(snap.activeLineText.slice(0, 38) || 'G00 X110.0 Z55.0', 26, 314);

    // Progress bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 348, 484, 16);
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(14, 348, Math.round(484 * Math.max(0, Math.min(1, snap.progress))), 16);

    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture.dispose();
  }
}

/**
 * Interior wall epoxy subtle industrial panel lines texture.
 */
export function createChamberWallTexture(anisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#c8d9dd');
  grad.addColorStop(0.55, '#b9cdd2');
  grad.addColorStop(1, '#9eb5bc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle recessed service panels matching back wall in reference photo
  ctx.strokeStyle = 'rgba(72, 95, 105, 0.35)';
  ctx.lineWidth = 6;
  ctx.strokeRect(68, 70, 520, 310);
  ctx.strokeRect(640, 70, 310, 310);

  // Inner chamfer highlight
  ctx.strokeStyle = 'rgba(240, 248, 252, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(74, 76, 508, 298);
  ctx.strokeRect(646, 76, 298, 298);

  return finalizeTexture(canvas, anisotropy, true);
}
