import * as THREE from 'three';
import { ToolOffset } from '../cnc/types';

/**
 * Generates an extruded beveled carbide insert shape (CNMG 80°, DNMG 55°, triangular 60° thread, CCMT)
 * with a central Torx screw hole for authentic Sandvik/Kennametal-style close-up detail.
 */
function createInsertGeometry(
  type: 'cnmg' | 'dnmg' | 'thread60' | 'ccmt',
  size: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();

  if (type === 'cnmg' || type === 'ccmt') {
    // 80-degree rhombic diamond insert
    const ang = THREE.MathUtils.degToRad(40);
    const dx = size * Math.cos(ang);
    const dy = size * Math.sin(ang);
    shape.moveTo(0, dy);
    shape.lineTo(dx, 0);
    shape.lineTo(0, -dy);
    shape.lineTo(-dx, 0);
    shape.closePath();
  } else if (type === 'dnmg') {
    // 55-degree sharp finishing diamond insert
    const ang = THREE.MathUtils.degToRad(27.5);
    const dx = size * 1.15 * Math.cos(ang);
    const dy = size * 1.15 * Math.sin(ang);
    shape.moveTo(0, dy);
    shape.lineTo(dx, 0);
    shape.lineTo(0, -dy);
    shape.lineTo(-dx, 0);
    shape.closePath();
  } else {
    // 60-degree equilateral triangular threading insert
    const r = size * 1.05;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
  }

  // Center mounting hole
  const hole = new THREE.Path();
  hole.absarc(0, 0, size * 0.24, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.14,
    bevelSize: size * 0.05,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/**
 * Generates a realistic helical fluted cutter geometry (for solid carbide end mill & twist drill)
 * by radially sculpting N spiral flutes along a cylindrical shaft.
 */
function createHelicalFluteGeometry(
  radius: number,
  length: number,
  flutes: number,
  twistTurns: number,
  radialSegments = 40,
  heightSegments = 20,
  depthRatio = 0.28
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius, radius, length, radialSegments, heightSegments, false);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r < radius * 0.15) continue; // keep center cap vertex centered

    const t = (y + length * 0.5) / length; // 0 (bottom tip) -> 1 (shank)
    // Smooth fade out near shank collet
    const fluteMask = t < 0.78 ? 1 : Math.max(0, 1 - (t - 0.78) / 0.18);
    const theta = Math.atan2(z, x);
    const phase = theta * flutes - t * twistTurns * Math.PI * 2 * flutes;
    // Asymmetric flute gash for machined realism
    const wave = Math.pow(Math.sin(phase) * 0.5 + 0.5, 1.8);
    const newR = r * (1 - wave * depthRatio * fluteMask);
    const scale = newR / r;
    pos.setX(i, x * scale);
    pos.setZ(i, z * scale);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface ToolAssemblyResult {
  group: THREE.Group;
  liveSpindle?: THREE.Object3D;
}

/**
 * Creates a numbered turret ring CanvasTexture ("01" .. "08") mounted on the front face of the turret disk.
 */
export function createTurretNumberRingTexture(
  toolCount: number,
  anisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const cx = 256;
  const cy = 256;
  ctx.clearRect(0, 0, 512, 512);

  // Dark anodized outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, 240, 0, Math.PI * 2);
  ctx.fillStyle = '#1f252e';
  ctx.fill();

  // Thin brushed steel ring groove
  ctx.beginPath();
  ctx.arc(cx, cy, 215, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#64748b';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 150, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#475569';
  ctx.stroke();

  // Crisp engraved station numbers 01..08 around periphery
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < toolCount; i++) {
    const ang = (i / toolCount) * Math.PI * 2 - Math.PI / 2;
    const tx = cx + Math.cos(ang) * 192;
    const ty = cy + Math.sin(ang) * 192;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang + Math.PI / 2);
    ctx.fillStyle = i < 4 ? '#facc15' : i < 6 ? '#38bdf8' : '#e2e8f0';
    ctx.fillText(`0${i + 1}`, 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared material cache for high-detail tooling assemblies to keep draw calls lean & PBR realistic.
 */
export interface ToolMaterialBank {
  blackOxide: THREE.MeshStandardMaterial;
  gunmetalShank: THREE.MeshStandardMaterial;
  groundSteel: THREE.MeshStandardMaterial;
  chromeBolt: THREE.MeshStandardMaterial;
  brassNozzle: THREE.MeshStandardMaterial;
  shimDark: THREE.MeshStandardMaterial;
  carbideGold: THREE.MeshStandardMaterial;
  carbideBronze: THREE.MeshStandardMaterial;
  carbidePvd: THREE.MeshStandardMaterial;
  disposables: Array<{ dispose: () => void }>;
}

export function createToolMaterialBank(brushedMap: THREE.Texture): ToolMaterialBank {
  const disposables: Array<{ dispose: () => void }> = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  return {
    blackOxide: reg(
      new THREE.MeshStandardMaterial({
        color: 0x1c2026,
        roughness: 0.44,
        metalness: 0.72,
        bumpMap: brushedMap,
        bumpScale: 0.0018,
      })
    ),
    gunmetalShank: reg(
      new THREE.MeshStandardMaterial({
        color: 0x333a45,
        roughness: 0.36,
        metalness: 0.82,
        bumpMap: brushedMap,
        bumpScale: 0.002,
      })
    ),
    groundSteel: reg(
      new THREE.MeshStandardMaterial({
        color: 0xd0d7e0,
        roughness: 0.16,
        metalness: 0.95,
        bumpMap: brushedMap,
        bumpScale: 0.0022,
      })
    ),
    chromeBolt: reg(
      new THREE.MeshStandardMaterial({
        color: 0xe6ebf0,
        roughness: 0.12,
        metalness: 0.96,
      })
    ),
    brassNozzle: reg(
      new THREE.MeshStandardMaterial({
        color: 0xd1a243,
        roughness: 0.28,
        metalness: 0.9,
      })
    ),
    shimDark: reg(
      new THREE.MeshStandardMaterial({
        color: 0x14171c,
        roughness: 0.58,
        metalness: 0.55,
      })
    ),
    carbideGold: reg(
      new THREE.MeshStandardMaterial({
        color: 0xe3b434,
        roughness: 0.18,
        metalness: 0.92,
      })
    ),
    carbideBronze: reg(
      new THREE.MeshStandardMaterial({
        color: 0x9b7444,
        roughness: 0.2,
        metalness: 0.92,
      })
    ),
    carbidePvd: reg(
      new THREE.MeshStandardMaterial({
        color: 0x454b57,
        roughness: 0.22,
        metalness: 0.88,
      })
    ),
    disposables,
  };
}

/**
 * Build a photorealistic multi-part CNC BMT toolholder + cutting tool assembly
 * tailored to each station's real tool kind (turning, finishing, grooving, threading, live mill, live drill, boring, center drill).
 */
export function buildDetailedToolAssembly(
  tool: ToolOffset,
  mats: ToolMaterialBank,
  track: <T extends { dispose: () => void }>(item: T) => T,
  castFn: (mesh: THREE.Mesh, shadow?: boolean) => THREE.Mesh
): ToolAssemblyResult {
  const group = new THREE.Group();
  group.name = `Tool_T0${tool.id}_${tool.kind}`;

  const boltGeo = track(new THREE.CylinderGeometry(0.0052, 0.0052, 0.012, 6));
  const addBolt = (x: number, y: number, z: number, rotX = 0, rotZ = 0) => {
    const b = new THREE.Mesh(boltGeo, mats.chromeBolt);
    b.position.set(x, y, z);
    b.rotation.set(rotX, 0, rotZ);
    group.add(b);
  };

  // --- Common Precision BMT Turret Clamping Block (bolted flush to turret disk) ---
  const bmtBase = castFn(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.072, 0.068, 0.052)), mats.blackOxide)
  );
  bmtBase.position.set(0, 0, -0.155);
  group.add(bmtBase);

  // Subtle stepped flange lip + 4 socket head mounting bolts
  const flangeLip = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.08, 0.076, 0.012)),
    mats.gunmetalShank
  );
  flangeLip.position.set(0, 0, -0.133);
  group.add(flangeLip);

  addBolt(-0.025, 0.022, -0.178, Math.PI / 2);
  addBolt(0.025, 0.022, -0.178, Math.PI / 2);
  addBolt(-0.025, -0.022, -0.178, Math.PI / 2);
  addBolt(0.025, -0.022, -0.178, Math.PI / 2);

  // Tiny brass high-pressure coolant jet nozzle bolted on top-left of every tool block
  const coolantElbow = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.0055, 0.0055, 0.018, 10)),
    mats.brassNozzle
  );
  coolantElbow.position.set(-0.024, 0.036, -0.168);
  coolantElbow.rotation.x = Math.PI * 0.35;
  group.add(coolantElbow);

  // --- Station-Specific Tooling Assembly ---
  if (tool.kind === 'rough_od' || tool.kind === 'finish_od') {
    const isFinish = tool.kind === 'finish_od';
    // Forged square shank protruding radially toward workpiece (-Z)
    const shank = castFn(
      new THREE.Mesh(
        track(new THREE.BoxGeometry(isFinish ? 0.028 : 0.034, isFinish ? 0.028 : 0.034, 0.095)),
        mats.gunmetalShank
      )
    );
    shank.position.set(-0.006, -0.002, -0.202);
    group.add(shank);

    // Side clamping wedge bar holding the shank inside BMT block
    const wedge = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.014, 0.044, 0.055)),
      mats.blackOxide
    );
    wedge.position.set(0.02, 0, -0.168);
    group.add(wedge);

    // Angled tool head pocket
    const head = new THREE.Group();
    head.position.set(-0.012, 0.008, -0.244);
    head.rotation.y = isFinish ? 0.18 : 0.12;

    // Dark carbide shim seat
    const insertGeo = track(
      createInsertGeometry(isFinish ? 'dnmg' : 'cnmg', isFinish ? 0.018 : 0.021, 0.0065)
    );
    const shim = new THREE.Mesh(insertGeo, mats.shimDark);
    shim.rotation.x = Math.PI / 2;
    shim.scale.set(0.98, 0.98, 0.6);
    shim.position.set(0, -0.004, 0);
    head.add(shim);

    // Coated carbide insert (gold TiN CNMG / cermet DNMG)
    const insert = new THREE.Mesh(insertGeo, isFinish ? mats.carbideGold : mats.carbideGold);
    insert.rotation.x = Math.PI / 2;
    insert.position.set(0, 0.001, -0.001);
    head.add(insert);

    // Top clamp finger & Torx locking screw
    const clampJaw = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.018, 0.009, 0.028)),
      mats.blackOxide
    );
    clampJaw.position.set(0.005, 0.007, 0.012);
    clampJaw.rotation.x = 0.22;
    head.add(clampJaw);

    const screw = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.004, 0.0032, 0.014, 6)),
      mats.chromeBolt
    );
    screw.position.set(0, 0.006, -0.001);
    head.add(screw);

    group.add(head);
    return { group };
  }

  if (tool.kind === 'groove') {
    // Tall reinforced split-jaw parting/grooving holder + blade + narrow insert
    const block = castFn(
      new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.048, 0.078)), mats.gunmetalShank)
    );
    block.position.set(0, 0, -0.192);
    group.add(block);

    // Dual clamping bolts across the split jaw
    addBolt(0.014, 0.015, -0.205, 0, Math.PI / 2);
    addBolt(0.014, -0.015, -0.205, 0, Math.PI / 2);

    // Ground spring-steel parting blade
    const blade = castFn(
      new THREE.Mesh(track(new THREE.BoxGeometry(0.008, 0.036, 0.088)), mats.groundSteel)
    );
    blade.position.set(0, 0, -0.224);
    group.add(blade);

    // Narrow dark PVD grooving insert body + sharp gold cutting edge lip
    const gInsert = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.0095, 0.012, 0.028)),
      mats.carbidePvd
    );
    gInsert.position.set(0, 0.014, -0.264);
    group.add(gInsert);

    const tipLip = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.0102, 0.006, 0.009)),
      mats.carbideGold
    );
    tipLip.position.set(0, 0.016, -0.277);
    group.add(tipLip);
    return { group };
  }

  if (tool.kind === 'thread') {
    // Heavy threading holder + triangular 60° 16ER insert
    const shank = castFn(
      new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.032, 0.095)), mats.gunmetalShank)
    );
    shank.position.set(-0.004, 0, -0.202);
    group.add(shank);

    const triGeo = track(createInsertGeometry('thread60', 0.021, 0.006));
    const triInsert = new THREE.Mesh(triGeo, mats.carbideGold);
    triInsert.rotation.x = Math.PI / 2;
    triInsert.rotation.z = Math.PI;
    triInsert.position.set(-0.01, 0.012, -0.248);
    group.add(triInsert);

    const tScrew = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.0042, 0.0032, 0.012, 6)),
      mats.chromeBolt
    );
    tScrew.position.set(-0.01, 0.015, -0.245);
    group.add(tScrew);
    return { group };
  }

  if (tool.kind === 'live_endmill' || tool.kind === 'live_drill') {
    const isDrill = tool.kind === 'live_drill';
    // BMT Driven Live-Tooling Gearbox Housing
    const gearBox = castFn(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.034, 0.038, 0.056, 20)), mats.blackOxide)
    );
    gearBox.rotation.x = Math.PI / 2;
    gearBox.position.set(0, 0, -0.184);
    group.add(gearBox);

    // Chrome oil seal bearing ring
    const sealRing = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.029, 0.029, 0.012, 24)),
      mats.groundSteel
    );
    sealRing.rotation.x = Math.PI / 2;
    sealRing.position.set(0, 0, -0.214);
    group.add(sealRing);

    // Rotating live spindle sub-group (spins around local Z axis!)
    const spinGrp = new THREE.Group();
    spinGrp.position.set(0, 0, -0.228);

    // Stepped ER32 Collet Chuck Nut (hexagonal outer ring + slotted wrench collar)
    const nutBody = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.025, 0.022, 0.026, 6)),
      mats.blackOxide
    );
    nutBody.rotation.x = Math.PI / 2;
    nutBody.position.z = 0.0;
    spinGrp.add(nutBody);

    const nutCap = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.019, 0.023, 0.012, 20)),
      mats.gunmetalShank
    );
    nutCap.rotation.x = Math.PI / 2;
    nutCap.position.z = -0.016;
    spinGrp.add(nutCap);

    // Brass/gold ER collet precision nose peeking inside nut
    const colletNose = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.0125, 0.015, 0.008, 16)),
      mats.brassNozzle
    );
    colletNose.rotation.x = Math.PI / 2;
    colletNose.position.z = -0.022;
    spinGrp.add(colletNose);

    // Smooth cylindrical tool shank + real HELICAL FLUTED cutter body!
    const fluteGeo = track(
      createHelicalFluteGeometry(
        isDrill ? 0.0095 : 0.0115,
        isDrill ? 0.095 : 0.082,
        isDrill ? 2 : 4,
        isDrill ? 1.8 : 0.65,
        38,
        18,
        isDrill ? 0.34 : 0.27
      )
    );
    const cutter = castFn(
      new THREE.Mesh(fluteGeo, isDrill ? mats.groundSteel : mats.carbideBronze)
    );
    cutter.rotation.x = Math.PI / 2;
    cutter.position.z = isDrill ? -0.068 : -0.062;
    spinGrp.add(cutter);

    if (isDrill) {
      // Precision 118° ground drill point cone
      const tipCone = new THREE.Mesh(
        track(new THREE.ConeGeometry(0.0095, 0.016, 18)),
        mats.chromeBolt
      );
      tipCone.rotation.x = -Math.PI / 2;
      tipCone.position.z = -0.123;
      spinGrp.add(tipCone);
    } else {
      // Subtle gold TiN end-cutting crown lip on endmill
      const crown = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.0115, 0.0108, 0.006, 16)),
        mats.carbideGold
      );
      crown.rotation.x = Math.PI / 2;
      crown.position.z = -0.104;
      spinGrp.add(crown);
    }

    group.add(spinGrp);
    return { group, liveSpindle: spinGrp };
  }

  if (tool.kind === 'boring') {
    // Heavy split-sleeve boring bar holder pointing axially toward chuck (-X)
    const sleeve = castFn(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.028, 0.028, 0.068, 18)), mats.blackOxide)
    );
    sleeve.rotation.z = Math.PI / 2;
    sleeve.position.set(-0.012, 0, -0.165);
    group.add(sleeve);

    addBolt(-0.022, 0.029, -0.165, 0, 0);
    addBolt(0.0, 0.029, -0.165, 0, 0);

    // Brushed cylindrical steel boring bar S16Q-SCLCR
    const bar = castFn(
      new THREE.Mesh(track(new THREE.CylinderGeometry(0.0135, 0.0135, 0.145, 20)), mats.groundSteel)
    );
    bar.rotation.z = Math.PI / 2;
    bar.position.set(-0.088, 0, -0.165);
    group.add(bar);

    // CCMT rhombic gold carbide insert seated at tip pocket
    const bInsert = new THREE.Mesh(
      track(createInsertGeometry('ccmt', 0.016, 0.0055)),
      mats.carbideGold
    );
    bInsert.rotation.x = Math.PI / 2;
    bInsert.position.set(-0.158, 0.008, -0.174);
    group.add(bInsert);

    const bScrew = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.0036, 0.003, 0.01, 6)),
      mats.chromeBolt
    );
    bScrew.position.set(-0.158, 0.012, -0.174);
    group.add(bScrew);
    return { group };
  }

  // Default: Center/Twist Drill (T08) in hydraulic morse-taper sleeve
  const colletSleeve = castFn(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.03, 0.026, 0.072, 20)), mats.blackOxide)
  );
  colletSleeve.rotation.z = Math.PI / 2;
  colletSleeve.position.set(-0.016, 0, -0.165);
  group.add(colletSleeve);

  const chromeRing = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.026, 0.026, 0.014, 20)),
    mats.chromeBolt
  );
  chromeRing.rotation.z = Math.PI / 2;
  chromeRing.position.set(-0.052, 0, -0.165);
  group.add(chromeRing);

  const stubFlute = track(createHelicalFluteGeometry(0.012, 0.095, 2, 1.5, 36, 16, 0.34));
  const stubDrill = castFn(new THREE.Mesh(stubFlute, mats.groundSteel));
  stubDrill.rotation.z = Math.PI / 2;
  stubDrill.position.set(-0.104, 0, -0.165);
  group.add(stubDrill);

  const drillPoint = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.0112, 0.018, 18)),
    mats.carbideGold
  );
  drillPoint.rotation.z = Math.PI / 2;
  drillPoint.position.set(-0.159, 0, -0.165);
  group.add(drillPoint);

  return { group };
}
