import * as THREE from 'three';
import {
  MilledFeature,
  MotionSegment,
  PendantAction,
  StockConfig,
  StockMaterial,
  StockProfile,
  ToolOffset,
} from '../cnc/types';
import {
  createBedSkirtTexture,
  createBrushedMetalTexture,
  createChamberWallTexture,
  createContactShadowTexture,
  createDmtgLogoTexture,
  createPendantKeypadTexture,
  createSafetyDecalTexture,
  createShowroomFloorTexture,
  PendantScreenRenderer,
} from './textures';
import {
  buildDetailedToolAssembly,
  createToolMaterialBank,
  createTurretNumberRingTexture,
} from './buildTools';

/**
 * Visual scale inside the Ø500×1000 chamber so parts read clearly & proportionately.
 * 1 mm in CNC coordinates = 0.0025 m in Three.js world space.
 * (Ø72mm stock = 0.18m dia inside Ø0.26m 3-jaw chuck; 155mm length = 0.388m long)
 */
export const CNC_TO_WORLD = 0.0025;
export const SPINDLE_CENTER_Y = 1.18;
export const SPINDLE_CENTER_Z = -0.10;
export const CHUCK_JAW_FACE_X = -0.60; // world X of chuck jaw face (left end of stock)

export interface LatheRig {
  root: THREE.Group;
  leftDoor: THREE.Group;
  rightDoor: THREE.Group;
  chuckGroup: THREE.Group;
  chuckJaws: THREE.Mesh[];
  workpieceGroup: THREE.Group;
  workpieceMesh: THREE.Mesh;
  milledGroup: THREE.Group;
  carriageGroup: THREE.Group;
  crossSlideGroup: THREE.Group;
  ySlideGroup: THREE.Group;
  bHeadGroup: THREE.Group;
  turretDiskGroup: THREE.Group;
  liveSpindles: THREE.Object3D[];
  leftBellows: THREE.Mesh;
  rightBellows: THREE.Mesh;
  tailstockGroup: THREE.Group;
  tailstockQuill: THREE.Group;
  pendantScreen: PendantScreenRenderer;
  pendantClickables: THREE.Object3D[];
  pendantHoverFrame: THREE.Mesh;
  estopCap: THREE.Mesh;
  knobGroup: THREE.Group;
  cycleStartMat: THREE.MeshStandardMaterial;
  feedHoldMat: THREE.MeshStandardMaterial;
  toolpathGroup: THREE.Group;
  coolantJet: THREE.Mesh;
  coolantSpray: THREE.Mesh;
  sparkPoints: THREE.Points;
  sparkVelocities: Float32Array;
  sparkAges: Float32Array;
  chamberLight: THREE.PointLight;
  updateWorkpieceGeometry: (profile: StockProfile, material: StockMaterial) => void;
  updateMilledFeatures: (features: MilledFeature[], stockLength: number) => void;
  rebuildToolpath: (segments: MotionSegment[], stockLength: number, show: boolean) => void;
  updateChuckJaws: (stockDiaMm: number) => void;
  updateBellows: (carriageWorldX: number) => void;
  dispose: () => void;
}

/**
 * Helper to create a rounded-rect window grid panel shape with 6×4 cutouts (like the photo!).
 */
function createPerforatedDoorFaceGeometry(
  width: number,
  height: number,
  depth: number,
  cols: number,
  rows: number,
  marginLeft: number,
  marginRight: number,
  marginTop: number,
  marginBottom: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, -height / 2);
  shape.lineTo(width / 2, -height / 2);
  shape.lineTo(width / 2, height / 2);
  shape.lineTo(-width / 2, height / 2);
  shape.closePath();

  const availW = width - marginLeft - marginRight;
  const availH = height - marginTop - marginBottom;
  const gapX = 0.022;
  const gapY = 0.022;
  const cellW = (availW - gapX * (cols - 1)) / cols;
  const cellH = (availH - gapY * (rows - 1)) / rows;
  const rad = 0.012;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x0 = -width / 2 + marginLeft + c * (cellW + gapX);
      const y0 = -height / 2 + marginBottom + r * (cellH + gapY);
      const hole = new THREE.Path();
      hole.moveTo(x0 + rad, y0);
      hole.lineTo(x0 + cellW - rad, y0);
      hole.quadraticCurveTo(x0 + cellW, y0, x0 + cellW, y0 + rad);
      hole.lineTo(x0 + cellW, y0 + cellH - rad);
      hole.quadraticCurveTo(x0 + cellW, y0 + cellH, x0 + cellW - rad, y0 + cellH);
      hole.lineTo(x0 + rad, y0 + cellH);
      hole.quadraticCurveTo(x0, y0 + cellH, x0, y0 + cellH - rad);
      hole.lineTo(x0, y0 + rad);
      hole.quadraticCurveTo(x0, y0, x0 + rad, y0);
      shape.holes.push(hole);
    }
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export function buildLatheScene(
  scene: THREE.Scene,
  anisotropy: number,
  isSoftwareGl: boolean,
  initialStock: StockConfig,
  tools: ToolOffset[]
): LatheRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Textures ---
  const brushedMap = track(createBrushedMetalTexture(anisotropy));
  const floorTex = track(createShowroomFloorTexture(anisotropy));
  const contactShadowTex = track(createContactShadowTexture());
  const bedSkirtTex = track(createBedSkirtTexture(anisotropy));
  const safetyDecalTex = track(createSafetyDecalTexture(anisotropy));
  const dmtgLogoTex = track(createDmtgLogoTexture(anisotropy));
  const keypadTex = track(createPendantKeypadTexture(anisotropy));
  const chamberWallTex = track(createChamberWallTexture(anisotropy));
  const pendantScreen = new PendantScreenRenderer(anisotropy);
  disposables.push(pendantScreen);

  // --- PBR Material Library (calibrated roughness/metalness contrast) ---
  const enamelWhiteMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe2dfd7,
      roughness: 0.42,
      metalness: 0.05,
      clearcoat: 0.22,
      clearcoatRoughness: 0.28,
    })
  );
  const enamelCyanMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e8ec0,
      roughness: 0.38,
      metalness: 0.1,
      clearcoat: 0.3,
      clearcoatRoughness: 0.22,
    })
  );
  const castSlateMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c222c,
      roughness: 0.56,
      metalness: 0.28,
    })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262b34,
      roughness: 0.45,
      metalness: 0.72,
      bumpMap: brushedMap,
      bumpScale: 0.002,
    })
  );
  const groundSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6dd,
      roughness: 0.18,
      metalness: 0.94,
      bumpMap: brushedMap,
      bumpScale: 0.0025,
    })
  );
  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe4e8ed,
      roughness: 0.12,
      metalness: 0.96,
    })
  );
  const chamberWallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: chamberWallTex,
      roughness: 0.55,
      metalness: 0.12,
    })
  );
  const chamberTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x99aeb5,
      roughness: 0.52,
      metalness: 0.25,
    })
  );
  const rubberBellowsMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b1e23,
      roughness: 0.84,
      metalness: 0.08,
    })
  );
  const tintedGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f1824,
      roughness: 0.1,
      metalness: 0.08,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      clearcoat: 1.0,
    })
  );
  const bedSkirtMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bedSkirtTex,
      roughness: 0.44,
      metalness: 0.24,
    })
  );
  const safetyDecalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: safetyDecalTex,
      roughness: 0.42,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const dmtgLogoMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dmtgLogoTex,
      roughness: 0.42,
      metalness: 0.35,
    })
  );
  const keypadMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: keypadTex,
      roughness: 0.72,
      metalness: 0.05,
      envMapIntensity: 0.18,
    })
  );
  const screenMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pendantScreen.texture,
      emissive: 0xffffff,
      emissiveMap: pendantScreen.texture,
      emissiveIntensity: 0.92,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.06,
    })
  );
  const workLightEmissiveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      emissive: 0xe6f4ff,
      emissiveIntensity: 2.0,
      roughness: 0.1,
    })
  );
  const redEstopMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.32,
      metalness: 0.1,
    })
  );
  const yellowCollarMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.42,
      metalness: 0.08,
    })
  );
  const workpieceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.28,
      metalness: 0.88,
      bumpMap: brushedMap,
      bumpScale: 0.002,
    })
  );
  const milledHoleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1e252e,
      roughness: 0.65,
      metalness: 0.4,
    })
  );
  const milledFlatMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe5ecf2,
      roughness: 0.18,
      metalness: 0.92,
    })
  );

  // --- Showroom Studio Floor & Soft Contact Shadow ---
  const floorGeo = track(new THREE.PlaneGeometry(24, 24));
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.62,
      metalness: 0.04,
    })
  );
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const shadowGeo = track(new THREE.PlaneGeometry(4.4, 2.3));
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    })
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0.05, 0.006, 0.08);
  scene.add(contactShadow);

  // --- Main Machine Root ---
  const root = new THREE.Group();
  root.name = 'DMTG_VSL_500x1000';
  scene.add(root);

  const addCast = (mesh: THREE.Mesh, shadow = true): THREE.Mesh => {
    mesh.castShadow = !isSoftwareGl && shadow;
    mesh.receiveShadow = !isSoftwareGl;
    return mesh;
  };

  // =========================================================================
  // 1. HEAVY CAST-IRON BASE PEDESTALS & MAIN BED SKIRT
  // =========================================================================
  const leftPedestal = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(1.18, 0.56, 1.18)), castSlateMat)
  );
  leftPedestal.position.set(-0.92, 0.28, -0.02);
  root.add(leftPedestal);

  // Leveling plinth under left pedestal
  const leftFoot = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(1.24, 0.05, 1.24)), darkMetalMat)
  );
  leftFoot.position.set(-0.92, 0.025, -0.02);
  root.add(leftFoot);

  const rightPedestal = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.86, 0.56, 1.18)), castSlateMat)
  );
  rightPedestal.position.set(1.06, 0.28, -0.02);
  root.add(rightPedestal);

  const rightFoot = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.92, 0.05, 1.24)), darkMetalMat)
  );
  rightFoot.position.set(1.06, 0.025, -0.02);
  root.add(rightFoot);

  // Recessed central chip pan bridge between pedestals
  const chipPanBridge = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(1.08, 0.36, 1.06)), castSlateMat)
  );
  chipPanBridge.position.set(0.14, 0.38, -0.04);
  root.add(chipPanBridge);

  // Continuous heavy bed casting beam
  const bedBeam = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(3.36, 0.28, 1.18)), castSlateMat)
  );
  bedBeam.position.set(0.0, 0.69, -0.02);
  root.add(bedBeam);

  // Front beveled bed skirt panel with iconic "Ø500×1000" cyan stripe
  const skirtFrontGeo = track(new THREE.BoxGeometry(2.06, 0.29, 0.04));
  const skirtFront = addCast(
    new THREE.Mesh(skirtFrontGeo, [
      castSlateMat,
      castSlateMat,
      castSlateMat,
      castSlateMat,
      bedSkirtMat,
      castSlateMat,
    ])
  );
  skirtFront.position.set(-0.68, 0.69, 0.59);
  root.add(skirtFront);

  // Lower right linear rail track extension (visible beneath right carriage wing)
  const rightRailLip = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(1.36, 0.06, 0.05)), castSlateMat)
  );
  rightRailLip.position.set(1.02, 0.56, 0.59);
  root.add(rightRailLip);

  const lowerRailChrome = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(1.32, 0.026, 0.025)), chromeMat),
    false
  );
  lowerRailChrome.position.set(1.02, 0.59, 0.61);
  root.add(lowerRailChrome);

  // =========================================================================
  // 2. MACHINING CHAMBER INTERIOR, REAR ENCLOSURE & OVERHEAD LED WORK LIGHT
  // =========================================================================
  const backWall = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(3.26, 1.10, 0.08)), chamberWallMat),
    false
  );
  backWall.position.set(0.0, 1.35, -0.58);
  root.add(backWall);

  // Left cream-white headstock housing (slightly recessed at far left)
  const headstockHousing = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 1.06, 1.10)), enamelWhiteMat)
  );
  headstockHousing.position.set(-1.58, 1.32, -0.02);
  root.add(headstockHousing);

  // Lower chamfered rear motor shroud box
  const leftSideBox = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.72, 0.86)), enamelWhiteMat)
  );
  leftSideBox.position.set(-1.82, 1.16, -0.04);
  root.add(leftSideBox);

  // Left interior bulkhead (spindle wall)
  const leftBulkhead = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.06, 1.04)), chamberTrimMat),
    false
  );
  leftBulkhead.position.set(-1.00, 1.35, -0.06);
  root.add(leftBulkhead);

  // Right interior bulkhead
  const rightBulkhead = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 1.06, 1.04)), chamberTrimMat),
    false
  );
  rightBulkhead.position.set(1.42, 1.35, -0.06);
  root.add(rightBulkhead);

  // Exterior white right end cap wall
  const rightEndCap = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.08, 1.16)), enamelWhiteMat)
  );
  rightEndCap.position.set(1.56, 1.35, -0.02);
  root.add(rightEndCap);

  // Exterior cyan lower strip on right end cap
  const rightEndCyan = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.29, 0.16, 1.17)), enamelCyanMat)
  );
  rightEndCyan.position.set(1.56, 0.88, -0.02);
  root.add(rightEndCyan);

  // Top roof canopy panel
  const roofPanel = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(3.40, 0.08, 1.08)), enamelWhiteMat)
  );
  roofPanel.position.set(0.0, 1.88, -0.08);
  root.add(roofPanel);

  // Upper dark sliding door rail track
  const topTrack = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(3.10, 0.055, 0.09)), darkMetalMat)
  );
  topTrack.position.set(0.08, 1.85, 0.48);
  root.add(topTrack);

  // Red safety interlock tab on top rail (visible in reference photo!)
  const interlockTab = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.03, 0.05)), redEstopMat);
  interlockTab.position.set(0.45, 1.89, 0.49);
  root.add(interlockTab);

  // Overhead tubular LED shop light fixture inside chamber
  const lightReflector = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.92, 0.035, 0.10)),
    darkMetalMat
  );
  lightReflector.position.set(-0.08, 1.81, -0.10);
  root.add(lightReflector);

  const ledTube = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.016, 0.016, 0.86, 12)),
    workLightEmissiveMat
  );
  ledTube.rotation.z = Math.PI / 2;
  ledTube.position.set(-0.08, 1.78, -0.10);
  root.add(ledTube);

  const chamberLight = new THREE.PointLight(0xeef8ff, 3.8, 3.8, 1.6);
  chamberLight.position.set(-0.04, 1.68, -0.02);
  root.add(chamberLight);

  // Cool white chamber tray floor
  const chamberFloor = new THREE.Mesh(
    track(new THREE.BoxGeometry(2.42, 0.04, 1.00)),
    chamberTrimMat
  );
  chamberFloor.position.set(0.20, 0.83, -0.07);
  root.add(chamberFloor);

  // =========================================================================
  // 3. PRECISION HARDENED GUIDEWAYS, BALL SCREW & ACCORDION BELLOWS
  // =========================================================================
  const rearWay = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.055, 0.10)), groundSteelMat),
    false
  );
  rearWay.position.set(0.20, 0.87, -0.34);
  root.add(rearWay);

  const frontWay = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(2.38, 0.055, 0.10)), groundSteelMat),
    false
  );
  frontWay.position.set(0.20, 0.87, 0.16);
  root.add(frontWay);

  // Ball screw shaft centered between ways
  const ballScrew = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.024, 0.024, 2.34, 14)),
    chromeMat
  );
  ballScrew.rotation.z = Math.PI / 2;
  ballScrew.position.set(0.20, 0.855, -0.09);
  root.add(ballScrew);

  // Accordion ribbed rubber way-covers (bellows) left & right of carriage
  const createBellows = () => {
    const geo = track(new THREE.BoxGeometry(1, 0.085, 0.42));
    return new THREE.Mesh(geo, rubberBellowsMat);
  };
  const leftBellows = createBellows();
  leftBellows.position.set(-0.58, 0.875, -0.09);
  root.add(leftBellows);

  const rightBellows = createBellows();
  rightBellows.position.set(0.58, 0.875, -0.09);
  root.add(rightBellows);

  // Rib stripes overlaid via small instanced slats along the bellows
  const ribGeo = track(new THREE.BoxGeometry(0.012, 0.092, 0.435));
  const ribMat = track(new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.72, metalness: 0.15 }));
  const leftRibs = new THREE.InstancedMesh(ribGeo, ribMat, 10);
  const rightRibs = new THREE.InstancedMesh(ribGeo, ribMat, 12);
  leftRibs.frustumCulled = false;
  rightRibs.frustumCulled = false;
  root.add(leftRibs);
  root.add(rightRibs);

  // =========================================================================
  // 4. 3-JAW HYDRAULIC CHUCK & MAIN SPINDLE (CNC C-AXIS)
  // =========================================================================
  const chuckGroup = new THREE.Group();
  chuckGroup.name = 'Spindle_C_Axis_Chuck';
  chuckGroup.position.set(CHUCK_JAW_FACE_X - 0.12, SPINDLE_CENTER_Y, SPINDLE_CENTER_Z);
  root.add(chuckGroup);

  // Spindle housing collar protruding from left bulkhead
  const spindleCollar = addCast(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.195, 0.28, 28)), darkMetalMat)
  );
  spindleCollar.rotation.z = Math.PI / 2;
  spindleCollar.position.set(-0.95, SPINDLE_CENTER_Y, SPINDLE_CENTER_Z);
  root.add(spindleCollar);

  // Chuck flange + beveled outer steel drum
  const chuckBody = addCast(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.132, 0.138, 0.13, 32)), groundSteelMat)
  );
  chuckBody.rotation.z = Math.PI / 2;
  chuckBody.position.x = 0.03;
  chuckGroup.add(chuckBody);

  const chuckFacePlate = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.122, 0.126, 0.02, 32)),
    darkMetalMat
  );
  chuckFacePlate.rotation.z = Math.PI / 2;
  chuckFacePlate.position.x = 0.095;
  chuckGroup.add(chuckFacePlate);

  // Radial socket bolts on chuck face
  const boltGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.02, 6));
  const bolts = new THREE.InstancedMesh(boltGeo, chromeMat, 6);
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    tmpM.compose(
      new THREE.Vector3(0.096, Math.cos(ang) * 0.095, Math.sin(ang) * 0.095),
      tmpQ,
      new THREE.Vector3(1, 1, 1)
    );
    bolts.setMatrixAt(i, tmpM);
  }
  bolts.computeBoundingSphere();
  chuckGroup.add(bolts);

  // Three stepped hardened jaws
  const chuckJaws: THREE.Mesh[] = [];
  const jawGeo = track(new THREE.BoxGeometry(0.068, 0.056, 0.034));
  for (let i = 0; i < 3; i++) {
    const jawPivot = new THREE.Group();
    jawPivot.rotation.x = (i * Math.PI * 2) / 3;
    const jaw = addCast(new THREE.Mesh(jawGeo, darkMetalMat));
    jaw.position.set(0.125, 0.09, 0);
    jawPivot.add(jaw);
    chuckGroup.add(jawPivot);
    chuckJaws.push(jaw);
  }

  // Workpiece container attached inside chuckGroup so it rotates seamlessly with C-axis!
  const workpieceGroup = new THREE.Group();
  workpieceGroup.name = 'Workpiece_Group';
  workpieceGroup.position.set(0.12, 0, 0); // starts right at chuck jaw face (world X = CHUCK_JAW_FACE_X)
  chuckGroup.add(workpieceGroup);

  const workpieceMesh = addCast(
    new THREE.Mesh(track(new THREE.BufferGeometry()), workpieceMat)
  );
  // Orient LatheGeometry (+Y axis) along +X spindle axis
  workpieceMesh.rotation.z = -Math.PI / 2;
  workpieceGroup.add(workpieceMesh);

  const milledGroup = new THREE.Group();
  workpieceGroup.add(milledGroup);

  // =========================================================================
  // 5. RIGHT-SIDE TAILSTOCK & LIVE CENTER
  // =========================================================================
  const tailstockGroup = new THREE.Group();
  tailstockGroup.name = 'Tailstock';
  tailstockGroup.position.set(0.68, 0.89, SPINDLE_CENTER_Z);
  root.add(tailstockGroup);

  const tsBase = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.14, 0.34)), castSlateMat)
  );
  tsBase.position.set(0, 0.07, 0);
  tailstockGroup.add(tsBase);

  const tsBody = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.26, 0.25, 0.22)), enamelWhiteMat)
  );
  tsBody.position.set(0.02, 0.24, 0);
  tailstockGroup.add(tsBody);

  // Quill bore & clamping collar
  const tsCollar = addCast(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.068, 0.16, 20)), chamberTrimMat)
  );
  tsCollar.rotation.z = Math.PI / 2;
  tsCollar.position.set(-0.08, 0.29, 0);
  tailstockGroup.add(tsCollar);

  // Chrome quill clamping lever handle (angled up-left like in the photo!)
  const clampLever = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.008, 0.011, 0.16, 10)),
    chromeMat
  );
  clampLever.position.set(-0.04, 0.39, 0.05);
  clampLever.rotation.z = 0.55;
  tailstockGroup.add(clampLever);

  const clampKnob = new THREE.Mesh(track(new THREE.SphereGeometry(0.015, 10, 10)), darkMetalMat);
  clampKnob.position.set(-0.085, 0.455, 0.05);
  tailstockGroup.add(clampKnob);

  // Tailstock quill & rotating conical live center
  const tailstockQuill = new THREE.Group();
  tailstockQuill.position.set(-0.14, 0.29, 0);
  tailstockGroup.add(tailstockQuill);

  const quillShaft = addCast(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 20)), chromeMat)
  );
  quillShaft.rotation.z = Math.PI / 2;
  quillShaft.position.set(-0.05, 0, 0);
  tailstockQuill.add(quillShaft);

  const liveCenterBody = addCast(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.042, 0.05, 20)), darkMetalMat)
  );
  liveCenterBody.rotation.z = Math.PI / 2;
  liveCenterBody.position.set(-0.14, 0, 0);
  tailstockQuill.add(liveCenterBody);

  const liveCenterTip = addCast(
    new THREE.Mesh(track(new THREE.ConeGeometry(0.034, 0.068, 20)), chromeMat)
  );
  liveCenterTip.rotation.z = Math.PI / 2;
  liveCenterTip.position.set(-0.196, 0, 0);
  tailstockQuill.add(liveCenterTip);

  // Tailstock spoked handwheel on right end
  const handwheelRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.075, 0.01, 10, 24)), chromeMat);
  handwheelRim.rotation.y = Math.PI / 2;
  handwheelRim.position.set(0.18, 0.29, 0);
  tailstockGroup.add(handwheelRim);

  // =========================================================================
  // 6. CARRIAGE, CROSS-SLIDE (X/Y/Z), B-AXIS HEAD & 8-STATION LIVE TURRET
  // =========================================================================
  const carriageGroup = new THREE.Group();
  carriageGroup.name = 'Carriage_Z_Axis';
  carriageGroup.position.set(-0.04, 0.89, 0);
  root.add(carriageGroup);

  // Heavy lower saddle riding across the ways
  const saddleBase = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.075, 0.72)), enamelWhiteMat)
  );
  saddleBase.position.set(0, 0.038, -0.02);
  carriageGroup.add(saddleBase);

  // Bright machined stainless coolant pan tray
  const crossTray = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.48, 0.035, 0.56)), groundSteelMat)
  );
  crossTray.position.set(0, 0.088, -0.02);
  carriageGroup.add(crossTray);

  // Cross-slide moving along world Z (CNC X radial axis!)
  const crossSlideGroup = new THREE.Group();
  crossSlideGroup.name = 'CrossSlide_X_Axis';
  crossSlideGroup.position.set(0, 0.11, 0.16);
  carriageGroup.add(crossSlideGroup);

  const slideBlock = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.065, 0.34)), darkMetalMat)
  );
  slideBlock.position.set(0, 0.032, 0.06);
  crossSlideGroup.add(slideBlock);

  // Y-axis vertical slide column (for live-tooling off-center milling)
  const ySlideGroup = new THREE.Group();
  ySlideGroup.name = 'Y_Axis_Column';
  ySlideGroup.position.set(0, 0.18, 0.06);
  crossSlideGroup.add(ySlideGroup);

  const turretHousing = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.25, 0.26)), darkMetalMat)
  );
  turretHousing.position.set(0.08, 0.0, 0.06);
  ySlideGroup.add(turretHousing);

  // Lifting eyebolt on top of turret housing (exact photo detail!)
  const eyeBolt = new THREE.Mesh(track(new THREE.TorusGeometry(0.022, 0.0055, 8, 16)), chromeMat);
  eyeBolt.position.set(0.05, 0.148, 0.06);
  ySlideGroup.add(eyeBolt);

  // B-axis tilting live-tooling head (rotates around world Z = CNC B-axis!)
  const bHeadGroup = new THREE.Group();
  bHeadGroup.name = 'Turret_B_Axis';
  bHeadGroup.position.set(-0.08, 0.0, 0.02);
  ySlideGroup.add(bHeadGroup);

  // Rotating 8-station turret disk (indexes around world X axis to face workpiece!)
  const turretDiskGroup = new THREE.Group();
  turretDiskGroup.name = 'Turret_Disk_8_Station';
  bHeadGroup.add(turretDiskGroup);

  const diskBody = addCast(
    new THREE.Mesh(track(new THREE.CylinderGeometry(0.145, 0.145, 0.085, 8)), castSlateMat)
  );
  diskBody.rotation.z = Math.PI / 2;
  diskBody.rotation.x = Math.PI / 8;
  turretDiskGroup.add(diskBody);

  const diskCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.082, 0.090, 0.026, 24)),
    groundSteelMat
  );
  diskCap.rotation.z = Math.PI / 2;
  diskCap.position.set(-0.048, 0, 0);
  turretDiskGroup.add(diskCap);

  // Engraved 01..08 station indicator ring on the left front face of the turret disk
  const ringTex = track(createTurretNumberRingTexture(tools.length, anisotropy));
  const ringMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: ringTex,
      roughness: 0.34,
      metalness: 0.55,
      transparent: true,
    })
  );
  const numberRing = new THREE.Mesh(track(new THREE.CircleGeometry(0.146, 36)), ringMat);
  numberRing.rotation.y = -Math.PI / 2;
  numberRing.position.set(-0.044, 0, 0);
  turretDiskGroup.add(numberRing);

  // Subtle stepped perimeter collar bolts on turret disk front face
  const tBoltGeo = track(new THREE.CylinderGeometry(0.0055, 0.0055, 0.014, 6));
  const tBolts = new THREE.InstancedMesh(tBoltGeo, chromeMat, 8);
  const tBoltMat4 = new THREE.Matrix4();
  const tBoltQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    tBoltMat4.compose(
      new THREE.Vector3(-0.056, Math.cos(a) * 0.064, Math.sin(a) * 0.064),
      tBoltQuat,
      new THREE.Vector3(1, 1, 1)
    );
    tBolts.setMatrixAt(i, tBoltMat4);
  }
  tBolts.computeBoundingSphere();
  turretDiskGroup.add(tBolts);

  // Populate all 8 stations with photorealistic composite BMT toolholders & cutting tools!
  const liveSpindles: THREE.Object3D[] = [];
  const toolMats = createToolMaterialBank(brushedMap);
  disposables.push(...toolMats.disposables);

  tools.forEach((tool, idx) => {
    const slotPivot = new THREE.Group();
    const angle = (idx / tools.length) * Math.PI * 2;
    // Active tool points straight toward workpiece (-Z from turret = radial toward spindle)
    slotPivot.rotation.x = angle;

    const built = buildDetailedToolAssembly(tool, toolMats, track, addCast);
    slotPivot.add(built.group);
    if (built.liveSpindle) {
      liveSpindles.push(built.liveSpindle);
    }

    turretDiskGroup.add(slotPivot);
  });

  // Flexible arched gooseneck coolant nozzle (signature detail from photo center!)
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.22, 0.08, 0.04),
    new THREE.Vector3(0.18, 0.34, -0.04),
    new THREE.Vector3(-0.04, 0.38, -0.14),
    new THREE.Vector3(-0.22, 0.22, -0.16),
    new THREE.Vector3(-0.26, 0.14, -0.16),
  ]);
  const hoseGeo = track(new THREE.TubeGeometry(hoseCurve, 22, 0.011, 8, false));
  const coolantHose = new THREE.Mesh(hoseGeo, chromeMat);
  ySlideGroup.add(coolantHose);

  const nozzleTip = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.013, 0.032, 12)),
    enamelCyanMat
  );
  nozzleTip.position.set(-0.27, 0.125, -0.16);
  nozzleTip.rotation.z = Math.PI - 0.55;
  ySlideGroup.add(nozzleTip);

  // Coolant stream jet + mist spray (visible when M08 active)
  const coolantJetMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdcf4ff,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    })
  );
  const coolantJet = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.004, 0.013, 0.22, 8)),
    coolantJetMat
  );
  coolantJet.position.set(-0.33, 0.045, -0.16);
  coolantJet.rotation.z = -0.62;
  coolantJet.visible = false;
  ySlideGroup.add(coolantJet);

  const coolantSpray = new THREE.Mesh(
    track(new THREE.ConeGeometry(0.052, 0.12, 12, 1, true)),
    coolantJetMat
  );
  coolantSpray.position.set(-0.38, -0.015, -0.16);
  coolantSpray.rotation.z = -0.62;
  coolantSpray.visible = false;
  ySlideGroup.add(coolantSpray);

  // =========================================================================
  // 7. SLIDING FRONT DOUBLE DOORS WITH 6×4 PERFORATED GRID WINDOWS
  // =========================================================================
  const buildDoor = (
    name: string,
    width: number,
    isLeft: boolean
  ): THREE.Group => {
    const grp = new THREE.Group();
    grp.name = name;

    // Lower vertical white panel
    const lowerWhite = addCast(
      new THREE.Mesh(track(new THREE.BoxGeometry(width, 0.18, 0.048)), enamelWhiteMat)
    );
    lowerWhite.position.set(0, 0.87, 0);
    grp.add(lowerWhite);

    // Signature cerulean blue lower accent stripe!
    const cyanBand = addCast(
      new THREE.Mesh(track(new THREE.BoxGeometry(width + 0.004, 0.19, 0.052)), enamelCyanMat)
    );
    cyanBand.position.set(0, 1.055, 0.002);
    grp.add(cyanBand);

    // Safety warning decal sheet on the left door blue band (matching photo!)
    if (isLeft) {
      const decal = new THREE.Mesh(
        track(new THREE.PlaneGeometry(0.56, 0.165)),
        safetyDecalMat
      );
      decal.position.set(-0.08, 1.055, 0.031);
      grp.add(decal);
    }

    // Angled upper perforated door face (6×4 window grid!)
    const upperH = 0.68;
    const upperGeo = track(
      createPerforatedDoorFaceGeometry(
        width,
        upperH,
        0.042,
        6,
        4,
        isLeft ? 0.24 : 0.12,
        isLeft ? 0.14 : 0.22,
        0.08,
        0.09
      )
    );
    const upperFace = addCast(new THREE.Mesh(upperGeo, enamelWhiteMat));
    upperFace.position.set(0, 1.48, -0.055);
    upperFace.rotation.x = -0.15;
    grp.add(upperFace);

    // Tinted polycarbonate safety glass backing behind the cutouts
    const glassPane = new THREE.Mesh(
      track(new THREE.PlaneGeometry(width - 0.16, upperH - 0.12)),
      tintedGlassMat
    );
    glassPane.position.set(isLeft ? 0.05 : -0.05, 1.48, -0.068);
    glassPane.rotation.x = -0.15;
    glassPane.renderOrder = 2;
    grp.add(glassPane);

    // Side return panels giving real thick cabinet depth
    const sideW = 0.04;
    const sideGeo = track(new THREE.BoxGeometry(sideW, 0.98, 0.24));
    const outerSide = addCast(new THREE.Mesh(sideGeo, enamelWhiteMat));
    outerSide.position.set(isLeft ? -width / 2 + 0.02 : width / 2 - 0.02, 1.32, -0.10);
    grp.add(outerSide);

    // Vertical brushed chrome grab handle on the inner door edge
    const handleX = isLeft ? width / 2 - 0.075 : -width / 2 + 0.075;
    const bar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.013, 0.013, 0.28, 12)),
      chromeMat
    );
    bar.position.set(handleX, 1.38, 0.025);
    bar.rotation.x = -0.14;
    grp.add(bar);

    const standoffGeo = track(new THREE.CylinderGeometry(0.01, 0.01, 0.06, 10));
    standoffGeo.rotateX(Math.PI / 2);
    const sTop = new THREE.Mesh(standoffGeo, chromeMat);
    sTop.position.set(handleX, 1.49, -0.015);
    const sBot = new THREE.Mesh(standoffGeo, chromeMat);
    sBot.position.set(handleX, 1.27, 0.015);
    grp.add(sTop, sBot);

    return grp;
  };

  const seamLineMat = track(
    new THREE.LineBasicMaterial({ color: 0x627082, transparent: true, opacity: 0.36 })
  );
  const addSeams = (mesh: THREE.Mesh, threshold = 24) => {
    const edges = track(new THREE.EdgesGeometry(mesh.geometry, threshold));
    const lines = new THREE.LineSegments(edges, seamLineMat);
    mesh.add(lines);
  };
  addSeams(headstockHousing);
  addSeams(leftSideBox);
  addSeams(rightEndCap);
  addSeams(roofPanel);
  addSeams(tsBody);

  const leftDoor = buildDoor('Left_Sliding_Door', 1.18, true);
  leftDoor.position.set(-1.30, 0.02, 0.56); // open wide enough to reveal 3-jaw chuck & jaws!
  root.add(leftDoor);

  const rightDoor = buildDoor('Right_Sliding_Door', 0.98, false);
  rightDoor.position.set(1.16, 0.02, 0.56); // default OPEN!
  root.add(rightDoor);

  // =========================================================================
  // 8. SWING-ARM CNC OPERATOR CONTROL PENDANT (EXACT PHOTO PLACEMENT!)
  // =========================================================================
  const pendantGroup = new THREE.Group();
  pendantGroup.name = 'CNC_Operator_Pendant';
  pendantGroup.position.set(0.92, 0.94, 0.78);
  pendantGroup.rotation.y = -0.15;
  root.add(pendantGroup);

  // Lower dark slate mount bracket featuring the DMTG logo plate
  const mountBox = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.24, 0.34)), castSlateMat)
  );
  mountBox.position.set(-0.08, -0.19, -0.08);
  pendantGroup.add(mountBox);

  const dmtgPlate = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.28, 0.105)),
    dmtgLogoMat
  );
  dmtgPlate.position.set(-0.08, -0.19, 0.095);
  pendantGroup.add(dmtgPlate);

  // Cream-white angled sheet-metal apron directly underneath the console
  const whiteApron = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.76, 0.16, 0.32)), enamelWhiteMat)
  );
  whiteApron.position.set(0.06, -0.02, 0.04);
  pendantGroup.add(whiteApron);

  // Main pendant enclosure body (dark slate sides/back, tilted panel face)
  const consoleHead = new THREE.Group();
  consoleHead.position.set(0.06, 0.26, 0.06);
  consoleHead.rotation.x = -0.16;
  pendantGroup.add(consoleHead);

  const consoleShell = addCast(
    new THREE.Mesh(track(new THREE.BoxGeometry(0.78, 0.48, 0.26)), enamelWhiteMat)
  );
  consoleHead.add(consoleShell);

  // Dark keypad faceplate
  const facePlate = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.74, 0.44)),
    keypadMat
  );
  facePlate.position.set(0, 0, 0.132);
  consoleHead.add(facePlate);

  // --- Interactive 3D Pendant Hitboxes & Raised Tactile Hardware Controls ---
  const pendantClickables: THREE.Object3D[] = [];
  const PANEL_W = 0.74;
  const PANEL_H = 0.44;
  const TEX_W = 1024;
  const TEX_H = 620;

  // Convert canvas pixel rect (x, y, w, h) from createPendantKeypadTexture into consoleHead local space
  const pxRectToLocal = (px: number, py: number, pw: number, ph: number) => {
    const cx = px + pw * 0.5;
    const cy = py + ph * 0.5;
    return {
      x: (cx / TEX_W - 0.5) * PANEL_W,
      y: (0.5 - cy / TEX_H) * PANEL_H,
      w: (pw / TEX_W) * PANEL_W,
      h: (ph / TEX_H) * PANEL_H,
    };
  };

  const hitMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    })
  );

  const registerHitRect = (
    px: number,
    py: number,
    pw: number,
    ph: number,
    action: PendantAction,
    label: string
  ) => {
    const r = pxRectToLocal(px, py, pw, ph);
    const mesh = new THREE.Mesh(track(new THREE.PlaneGeometry(r.w, r.h)), hitMat);
    mesh.position.set(r.x, r.y, 0.141);
    mesh.userData = { pendantAction: action, pendantLabel: label, rectW: r.w, rectH: r.h };
    consoleHead.add(mesh);
    pendantClickables.push(mesh);
    return mesh;
  };

  // Translucent cyan hover frame that snaps over whichever 3D button is hovered
  const pendantHoverFrame = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1, 1)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    )
  );
  pendantHoverFrame.visible = false;
  pendantHoverFrame.renderOrder = 10;
  consoleHead.add(pendantHoverFrame);

  // Live glowing TFT LCD Screen mesh (clicking zooms camera onto the pendant!)
  const lcdScreen = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.285, 0.21)),
    screenMat
  );
  lcdScreen.position.set(-0.062, 0.056, 0.136);
  lcdScreen.userData = {
    pendantAction: { kind: 'focus_pendant' } as PendantAction,
    pendantLabel: 'Màn hình LCD — Phóng to bảng CNC',
    rectW: 0.285,
    rectH: 0.21,
  };
  consoleHead.add(lcdScreen);
  pendantClickables.push(lcdScreen);

  // Left column quick buttons: PWR, RST, ALM, CLN
  registerHitRect(46, 148, 58, 30, { kind: 'reset' }, 'PWR — Đặt lại trạng thái sẵn sàng');
  registerHitRect(118, 148, 58, 30, { kind: 'reset' }, 'RST — Reset chương trình CNC');
  registerHitRect(46, 192, 58, 30, { kind: 'reset' }, 'ALM — Xóa cảnh báo / Reset');
  registerHitRect(118, 192, 58, 30, { kind: 'coolant' }, 'CLN — Bật / Tắt dung dịch M08');

  // 6 Softkeys directly below LCD screen
  const softDefs: Array<[PendantAction, string]> = [
    [{ kind: 'softkey', index: 0 }, 'Softkey AUT — Chế độ tự động'],
    [{ kind: 'softkey', index: 1 }, 'Softkey MDI — Nhập lệnh tay & G-code'],
    [{ kind: 'softkey', index: 2 }, 'Softkey OFS — Bảng bù dao & G54'],
    [{ kind: 'softkey', index: 3 }, 'Softkey CYC — Chu trình tiện nhanh'],
    [{ kind: 'softkey', index: 4 }, 'Softkey JOG — Điều khiển tay & MPG'],
    [{ kind: 'softkey', index: 5 }, 'Softkey CỬA — Đóng / Mở cửa lùa máy'],
  ];
  softDefs.forEach(([act, lbl], i) => {
    registerHitRect(228 + i * 65, 396, 54, 24, act, lbl);
  });

  // Lower mode strip: AUTO, EDIT, MDI, JOG, MPG, REF
  const modeDefs: Array<['AUTO' | 'EDIT' | 'MDI' | 'JOG' | 'MPG' | 'REF', string]> = [
    ['AUTO', 'AUTO — Chạy tự động'],
    ['EDIT', 'EDIT — Soạn thảo chương trình G-code'],
    ['MDI', 'MDI — Nhập lệnh tay'],
    ['JOG', 'JOG — Dịch chuyển tay từng trục'],
    ['MPG', 'MPG — Tay quay điện tử'],
    ['REF', 'REF — Về gốc máy (G28)'],
  ];
  modeDefs.forEach(([m, lbl], i) => {
    registerHitRect(232 + i * 74, 456, 66, 38, { kind: 'mode', mode: m }, lbl);
  });

  // Lower Jog keys: +X, -X, +Z, -Z, +Y, -Y, +B, -B
  const jogDefs: Array<['X' | 'Y' | 'Z' | 'B', number, string]> = [
    ['X', 2, 'JOG +X (+2.0mm)'],
    ['X', -2, 'JOG −X (−2.0mm)'],
    ['Z', 2, 'JOG +Z (+2.0mm)'],
    ['Z', -2, 'JOG −Z (−2.0mm)'],
    ['Y', 2, 'JOG +Y (+2.0mm)'],
    ['Y', -2, 'JOG −Y (−2.0mm)'],
    ['B', 5, 'JOG +B (+5.0°)'],
    ['B', -5, 'JOG −B (−5.0°)'],
  ];
  jogDefs.forEach(([axis, delta, lbl], i) => {
    registerHitRect(
      232 + (i % 4) * 74,
      508 + Math.floor(i / 4) * 34,
      66,
      28,
      { kind: 'jog', axis, delta },
      lbl
    );
  });

  // Right MDI/QWERTY Keypad interactive zones (key action buttons)
  registerHitRect(656, 364, 105, 42, { kind: 'cycle_start' }, 'INPUT — Xác nhận & Chạy chu trình');
  registerHitRect(768, 364, 105, 42, { kind: 'mode', mode: 'MDI' }, 'ALTER — Chỉnh sửa lệnh MDI');
  registerHitRect(880, 364, 105, 42, { kind: 'reset' }, 'DELET — Xóa / Đặt lại mô phỏng');
  registerHitRect(656, 90, 326, 266, { kind: 'keypad', label: 'MDI' }, 'Bàn phím G/M/X/Z — Mở trình soạn MDI');

  // Raised tactile 3D CYCLE START (green) & FEED HOLD (amber) illuminated hardware buttons
  const csRect = pxRectToLocal(720, 464, 118, 106);
  const cycleStartMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x16a34a,
      emissive: 0x22c55e,
      emissiveIntensity: 0.12,
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 0.14,
    })
  );
  const cycleStartBtn = new THREE.Mesh(
    track(new THREE.BoxGeometry(csRect.w, csRect.h, 0.014)),
    cycleStartMat
  );
  cycleStartBtn.position.set(csRect.x, csRect.y, 0.136);
  cycleStartBtn.userData = {
    pendantAction: { kind: 'cycle_start' } as PendantAction,
    pendantLabel: 'CYCLE START — Chạy mô phỏng CNC',
    rectW: csRect.w,
    rectH: csRect.h,
  };
  consoleHead.add(cycleStartBtn);
  pendantClickables.push(cycleStartBtn);

  const fhRect = pxRectToLocal(856, 464, 118, 106);
  const feedHoldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.08,
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 0.12,
    })
  );
  const feedHoldBtn = new THREE.Mesh(
    track(new THREE.BoxGeometry(fhRect.w, fhRect.h, 0.016)),
    feedHoldMat
  );
  feedHoldBtn.position.set(fhRect.x, fhRect.y, 0.138);
  feedHoldBtn.userData = {
    pendantAction: { kind: 'feed_hold' } as PendantAction,
    pendantLabel: 'FEED HOLD — Tạm dừng chạy dao',
    rectW: fhRect.w,
    rectH: fhRect.h,
  };
  consoleHead.add(feedHoldBtn);
  pendantClickables.push(feedHoldBtn);

  // 3D Yellow collar + Red mushroom E-Stop button (clickable & animates inward!)
  const estopCollar = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 18)),
    yellowCollarMat
  );
  estopCollar.rotation.x = Math.PI / 2;
  estopCollar.position.set(-0.295, -0.02, 0.138);
  consoleHead.add(estopCollar);

  const estopStem = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.015, 0.015, 0.022, 14)),
    darkMetalMat
  );
  estopStem.rotation.x = Math.PI / 2;
  estopStem.position.set(-0.295, -0.02, 0.148);
  consoleHead.add(estopStem);

  const estopCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.024, 0.021, 0.018, 20)),
    redEstopMat
  );
  estopCap.rotation.x = Math.PI / 2;
  estopCap.position.set(-0.295, -0.02, 0.162);
  estopCap.userData = {
    pendantAction: { kind: 'estop' } as PendantAction,
    pendantLabel: 'E-STOP — Dừng khẩn cấp / Mở khóa',
    rectW: 0.068,
    rectH: 0.068,
  };
  consoleHead.add(estopCap);
  pendantClickables.push(estopCap);

  // 3D Rotary Override Knob (clickable to step Feed Override + physically rotates!)
  const knobGroup = new THREE.Group();
  knobGroup.position.set(-0.295, -0.125, 0.142);
  consoleHead.add(knobGroup);

  const knobBody = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.028, 0.032, 0.022, 20)),
    darkMetalMat
  );
  knobBody.rotation.x = Math.PI / 2;
  knobBody.userData = {
    pendantAction: { kind: 'override_step' } as PendantAction,
    pendantLabel: 'Núm xoay Override — Chỉnh tốc độ chạy dao',
    rectW: 0.066,
    rectH: 0.066,
  };
  knobGroup.add(knobBody);
  pendantClickables.push(knobBody);

  const knobPtr = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.008, 0.034, 0.028)),
    redEstopMat
  );
  knobPtr.position.set(0, 0, 0.008);
  knobPtr.userData = knobBody.userData;
  knobGroup.add(knobPtr);
  pendantClickables.push(knobPtr);

  // Right-side brushed steel grab handle on the pendant
  const pHandle = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.013, 0.013, 0.34, 12)),
    chromeMat
  );
  pHandle.position.set(0.425, 0.0, 0.06);
  consoleHead.add(pHandle);

  const pStandTop = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.05, 0.018, 0.02)),
    chromeMat
  );
  pStandTop.position.set(0.405, 0.145, 0.06);
  const pStandBot = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.05, 0.018, 0.02)),
    chromeMat
  );
  pStandBot.position.set(0.405, -0.145, 0.06);
  consoleHead.add(pStandTop, pStandBot);

  // =========================================================================
  // 9. REAL-TIME 3D TOOLPATH RIBBON & CUTTING CHIP SPARK PARTICLES
  // =========================================================================
  const toolpathGroup = new THREE.Group();
  toolpathGroup.name = 'Toolpath_Preview';
  root.add(toolpathGroup);

  const sparkCount = 60;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkVelocities = new Float32Array(sparkCount * 3);
  const sparkAges = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkPos[i * 3 + 1] = -10; // hidden below floor initially
    sparkAges[i] = 1 + Math.random();
  }
  const sparkGeo = track(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = track(
    new THREE.PointsMaterial({
      color: 0xffb347,
      size: 0.022,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    })
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  root.add(sparkPoints);

  // =========================================================================
  // 10. DYNAMIC UPDATE METHODS (STOCK, MILLED FEATURES, TOOLPATH, BELLOWS)
  // =========================================================================
  const _colRaw = new THREE.Color();
  const _colCut = new THREE.Color();
  const _colThread = new THREE.Color();

  const updateWorkpieceGeometry = (profile: StockProfile, material: StockMaterial) => {
    const pts: THREE.Vector2[] = [];
    const n = profile.samples;
    const lenW = profile.length * CNC_TO_WORLD;

    // Close left end cap cleanly inside chuck
    pts.push(new THREE.Vector2(0.002, 0));
    pts.push(new THREE.Vector2(profile.radii[0] * CNC_TO_WORLD, 0));

    for (let i = 0; i < n; i++) {
      const y = (i / (n - 1)) * lenW;
      let r = profile.radii[i] * CNC_TO_WORLD;
      // Add crisp visual thread groove serrations on threaded zones!
      if (profile.threadZones[i] > 0) {
        const pitchW = Math.max(0.004, profile.threadZones[i] * CNC_TO_WORLD);
        r -= Math.abs(Math.sin((y / pitchW) * Math.PI)) * 0.0032;
      }
      pts.push(new THREE.Vector2(Math.max(0.005, r), y));
    }

    // Close right end face
    pts.push(new THREE.Vector2(profile.radii[n - 1] * CNC_TO_WORLD, lenW));
    pts.push(new THREE.Vector2(0.002, lenW));

    const newGeo = new THREE.LatheGeometry(pts, 40);
    const posAttr = newGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    _colRaw.setHex(material.color);
    _colCut.setHex(material.cutColor);
    _colThread.setHex(material.cutColor).multiplyScalar(0.76);

    for (let i = 0; i < posAttr.count; i++) {
      const py = posAttr.getY(i);
      const frac = Math.max(0, Math.min(1, py / Math.max(0.0001, lenW)));
      const sIdx = Math.min(n - 1, Math.floor(frac * (n - 1)));
      const c =
        profile.threadZones[sIdx] > 0
          ? _colThread
          : profile.machinedFlags[sIdx] === 1
          ? _colCut
          : _colRaw;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    newGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    newGeo.computeVertexNormals();

    workpieceMesh.geometry.dispose();
    workpieceMesh.geometry = newGeo;
    workpieceMat.roughness = material.cutRoughness;
    workpieceMat.metalness = material.metalness;
  };

  let lastMilledKey = '';
  const holeGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.036, 14));
  const flatGeo = track(new THREE.BoxGeometry(0.068, 0.006, 0.065));

  const updateMilledFeatures = (features: MilledFeature[], stockLength: number) => {
    const key = features.map((f) => f.id).join('|');
    if (key === lastMilledKey) return;
    lastMilledKey = key;

    while (milledGroup.children.length > 0) {
      milledGroup.remove(milledGroup.children[0]);
    }

    features.forEach((f) => {
      const localX = (stockLength + f.z) * CNC_TO_WORLD;
      const radW = Math.max(0.02, f.radius * CNC_TO_WORLD);
      const holder = new THREE.Group();
      holder.position.set(localX, 0, 0);
      holder.rotation.x = THREE.MathUtils.degToRad(f.cDeg);

      if (f.kind === 'hole') {
        const hole = new THREE.Mesh(holeGeo, milledHoleMat);
        hole.position.set(0, 0, -radW - 0.008);
        hole.rotation.x = Math.PI / 2;
        hole.rotation.z = THREE.MathUtils.degToRad(f.bDeg);
        holder.add(hole);
      } else {
        const flat = new THREE.Mesh(flatGeo, milledFlatMat);
        flat.position.set(0, 0, -radW + 0.003);
        holder.add(flat);
      }
      milledGroup.add(holder);
    });
  };

  const clearToolpath = () => {
    while (toolpathGroup.children.length > 0) {
      const child = toolpathGroup.children[0] as THREE.Line;
      toolpathGroup.remove(child);
      child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  };

  const rebuildToolpath = (segments: MotionSegment[], stockLength: number, show: boolean) => {
    clearToolpath();
    toolpathGroup.visible = show;
    if (!show || segments.length === 0) return;

    const zZeroWorldX = CHUCK_JAW_FACE_X + stockLength * CNC_TO_WORLD;
    const rapidPts: THREE.Vector3[] = [];
    const cutPts: THREE.Vector3[] = [];
    const threadPts: THREE.Vector3[] = [];
    const livePts: THREE.Vector3[] = [];

    const toPt = (xDia: number, y: number, z: number) =>
      new THREE.Vector3(
        zZeroWorldX + z * CNC_TO_WORLD,
        SPINDLE_CENTER_Y + y * CNC_TO_WORLD,
        SPINDLE_CENTER_Z + (xDia * 0.5) * CNC_TO_WORLD
      );

    for (const s of segments) {
      const p0 = toPt(s.from.x, s.from.y, s.from.z);
      const p1 = toPt(s.to.x, s.to.y, s.to.z);
      if (s.type === 'rapid') rapidPts.push(p0, p1);
      else if (s.type === 'thread') threadPts.push(p0, p1);
      else if (s.type === 'mill' || s.type === 'drill') livePts.push(p0, p1);
      else if (s.isCutting) cutPts.push(p0, p1);
    }

    const addSegLines = (pts: THREE.Vector3[], color: number, opacity: number) => {
      if (pts.length < 2) return;
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      toolpathGroup.add(new THREE.LineSegments(g, m));
    };

    addSegLines(rapidPts, 0xf59e0b, 0.52);   // Amber rapid G00
    addSegLines(cutPts, 0x0ea5e9, 0.95);     // Bright cyan turning G01
    addSegLines(threadPts, 0x22c55e, 0.95);  // Emerald threading G76
    addSegLines(livePts, 0xe879f9, 0.95);    // Magenta 5-axis live tooling
  };

  const updateChuckJaws = (stockDiaMm: number) => {
    const radW = Math.max(0.032, (stockDiaMm * 0.5) * CNC_TO_WORLD);
    chuckJaws.forEach((jaw) => {
      jaw.position.y = radW + 0.025;
    });
  };

  const ribM = new THREE.Matrix4();
  const updateBellows = (carriageWorldX: number) => {
    const leftEdge = -0.96;
    const rightEdge = 1.40;
    const cHalf = 0.24;

    const lSpan = Math.max(0.08, carriageWorldX - cHalf - leftEdge);
    leftBellows.scale.x = lSpan;
    leftBellows.position.x = leftEdge + lSpan * 0.5;
    for (let i = 0; i < 10; i++) {
      const rx = leftEdge + ((i + 0.5) / 10) * lSpan;
      ribM.makeTranslation(rx, 0.875, -0.09);
      leftRibs.setMatrixAt(i, ribM);
    }
    leftRibs.instanceMatrix.needsUpdate = true;

    const rSpan = Math.max(0.08, rightEdge - (carriageWorldX + cHalf));
    rightBellows.scale.x = rSpan;
    rightBellows.position.x = rightEdge - rSpan * 0.5;
    for (let i = 0; i < 12; i++) {
      const rx = carriageWorldX + cHalf + ((i + 0.5) / 12) * rSpan;
      ribM.makeTranslation(rx, 0.875, -0.09);
      rightRibs.setMatrixAt(i, ribM);
    }
    rightRibs.instanceMatrix.needsUpdate = true;
  };

  updateChuckJaws(initialStock.diameter);
  updateBellows(carriageGroup.position.x);

  return {
    root,
    leftDoor,
    rightDoor,
    chuckGroup,
    chuckJaws,
    workpieceGroup,
    workpieceMesh,
    milledGroup,
    carriageGroup,
    crossSlideGroup,
    ySlideGroup,
    bHeadGroup,
    turretDiskGroup,
    liveSpindles,
    leftBellows,
    rightBellows,
    tailstockGroup,
    tailstockQuill,
    pendantScreen,
    pendantClickables,
    pendantHoverFrame,
    estopCap,
    knobGroup,
    cycleStartMat,
    feedHoldMat,
    toolpathGroup,
    coolantJet,
    coolantSpray,
    sparkPoints,
    sparkVelocities,
    sparkAges,
    chamberLight,
    updateWorkpieceGeometry,
    updateMilledFeatures,
    rebuildToolpath,
    updateChuckJaws,
    updateBellows,
    dispose: () => {
      clearToolpath();
      workpieceMesh.geometry.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };
}
