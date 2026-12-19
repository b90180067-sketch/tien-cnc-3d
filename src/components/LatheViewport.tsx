import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CameraPresetId,
  CncMode,
  MilledFeature,
  MotionSegment,
  PendantAction,
  SimSnapshot,
  StockConfig,
  StockMaterial,
  StockProfile,
  ToolOffset,
} from '../cnc/types';
import {
  buildLatheScene,
  CHUCK_JAW_FACE_X,
  CNC_TO_WORLD,
  SPINDLE_CENTER_Y,
  SPINDLE_CENTER_Z,
} from '../scene/buildLathe';

export interface CameraTargetDef {
  pos: [number, number, number];
  target: [number, number, number];
}

export const CAMERA_PRESETS: Record<CameraPresetId, CameraTargetDef> = {
  overview: { pos: [-0.28, 1.82, 5.25], target: [0.04, 0.62, 0.0] },
  chamber: { pos: [-0.24, 1.44, 1.38], target: [-0.18, 1.18, -0.08] },
  turret: { pos: [-0.58, 1.44, 0.88], target: [-0.08, 1.19, -0.06] },
  pendant: { pos: [0.76, 1.41, 2.22], target: [0.97, 1.18, 0.85] },
  top: { pos: [-0.08, 3.95, 1.85], target: [0.0, 0.95, -0.04] },
};

export interface LatheViewportStateRef {
  snapshot: SimSnapshot;
  mode: CncMode;
  stock: StockConfig;
  material: StockMaterial;
  profile: StockProfile;
  milledFeatures: MilledFeature[];
  profileVersion: number;
  segments: MotionSegment[];
  segmentsVersion: number;
  showToolpath: boolean;
  tools: ToolOffset[];
  cameraPreset: CameraPresetId;
  cameraTransitionNonce: number;
  coolantVisualOverride: boolean;
  feedOverride: number;
  pendantActionHint: string;
}

interface LatheViewportProps {
  stateRef: React.MutableRefObject<LatheViewportStateRef>;
  onContextError?: (msg: string) => void;
  onPendantAction?: (action: PendantAction, label: string) => void;
  onPendantHover?: (label: string | null) => void;
}

const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();

export const LatheViewport: React.FC<LatheViewportProps> = ({
  stateRef,
  onContextError,
  onPendantAction,
  onPendantHover,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const onContextErrorRef = useRef(onContextError);
  const onPendantActionRef = useRef(onPendantAction);
  const onPendantHoverRef = useRef(onPendantHover);
  onContextErrorRef.current = onContextError;
  onPendantActionRef.current = onPendantAction;
  onPendantHoverRef.current = onPendantHover;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (SwiftShader / llvmpipe) strictly for rendering cost tuning
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      onContextErrorRef.current?.('Trình duyệt không hỗ trợ WebGL để hiển thị mô hình 3D.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.94;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.setAttribute('data-testid', 'cnc-lathe-canvas');
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xd2dae3);
    scene.fog = new THREE.Fog(0xd2dae3, 8.5, 24);

    // Mandatory procedural RoomEnvironment for PBR metals & reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      36,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.08,
      45
    );
    const initCam = CAMERA_PRESETS.overview;
    camera.position.set(...initCam.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initCam.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.72;
    controls.maxDistance = 9.0;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    // Studio Lighting Rig matching the crisp industrial showroom photo with sharp bevel contrast
    const hemi = new THREE.HemisphereLight(0xf0f6fc, 0x627082, 0.72);
    hemi.position.set(0, 8, 0);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.55);
    keyLight.position.set(3.4, 5.2, 4.4);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.0;
    keyLight.shadow.camera.right = 3.0;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -1.8;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xcfe1f5, 0.56);
    fillLight.position.set(-4.2, 2.8, 2.6);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.52);
    rimLight.position.set(-1.5, 4.0, -4.5);
    scene.add(rimLight);

    const initState = stateRef.current;
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const rig = buildLatheScene(scene, maxAniso, isSoftwareGl, initState.stock, initState.tools);
    rig.updateWorkpieceGeometry(initState.profile, initState.material);
    rig.rebuildToolpath(initState.segments, initState.stock.length, initState.showToolpath);
    rig.pendantScreen.update(initState.snapshot, initState.mode);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Track user interaction so camera transitions cancel cleanly when orbiting manually
    let camTransitionActive = false;
    let lastCamNonce = initState.cameraTransitionNonce;
    const onControlStart = () => {
      camTransitionActive = false;
    };
    controls.addEventListener('start', onControlStart);

    // Handle WebGL context loss gracefully
    const onContextLost = (e: Event) => {
      e.preventDefault();
      onContextErrorRef.current?.('Kết nối đồ họa 3D tạm gián đoạn.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    // --- Interactive 3D Raycasting on the CNC Operator Pendant ---
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverTs = 0;
    let lastHoverLabel: string | null = null;

    const updatePointerNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const pickPendant = (): THREE.Object3D | null => {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(rig.pendantClickables, false);
      return hits.length > 0 ? hits[0].object : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTs < 40) return;
      lastHoverTs = now;
      updatePointerNdc(e);
      const hit = pickPendant();
      if (hit && hit.userData.pendantAction) {
        const label = String(hit.userData.pendantLabel ?? '');
        renderer.domElement.style.cursor = 'pointer';
        // Snap translucent highlight frame neatly over hovered button
        rig.pendantHoverFrame.visible = true;
        if (hit === rig.knobGroup.children[0] || hit === rig.knobGroup.children[1]) {
          rig.pendantHoverFrame.position.set(rig.knobGroup.position.x, rig.knobGroup.position.y, 0.146);
        } else {
          rig.pendantHoverFrame.position.set(hit.position.x, hit.position.y, 0.146);
        }
        rig.pendantHoverFrame.scale.set(
          Number(hit.userData.rectW ?? 0.05) + 0.008,
          Number(hit.userData.rectH ?? 0.03) + 0.008,
          1
        );
        if (label !== lastHoverLabel) {
          lastHoverLabel = label;
          onPendantHoverRef.current?.(label);
        }
      } else {
        renderer.domElement.style.cursor = 'grab';
        rig.pendantHoverFrame.visible = false;
        if (lastHoverLabel !== null) {
          lastHoverLabel = null;
          onPendantHoverRef.current?.(null);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (moved > 6) return; // Ignore orbit drags!
      updatePointerNdc(e);
      const hit = pickPendant();
      if (hit && hit.userData.pendantAction) {
        const action = hit.userData.pendantAction as PendantAction;
        const label = String(hit.userData.pendantLabel ?? '');
        onPendantActionRef.current?.(action, label);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // Smooth visual interpolation state
    let curLeftDoorX = rig.leftDoor.position.x;
    let curRightDoorX = rig.rightDoor.position.x;
    let curTurretAngle = 0;
    let curQuillX = -0.14;
    let curCarriageX = -0.04;
    let curCrossSlideZ = 0.24;
    let curYOffset = 0.18;
    let curBRad = 0;
    let curSpindleAngle = 0;
    let curLiveSpinAngle = 0;
    let lastProfileVersion = initState.profileVersion;
    let lastSegmentsVersion = initState.segmentsVersion;
    let lastShowToolpath = initState.showToolpath;
    let lastStockDia = initState.stock.diameter;
    let lastScreenUpdate = 0;
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      if (disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 85);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      const s = stateRef.current;
      const snap = s.snapshot;

      // 1. Camera preset transition
      if (s.cameraTransitionNonce !== lastCamNonce) {
        lastCamNonce = s.cameraTransitionNonce;
        camTransitionActive = true;
      }
      if (camTransitionActive) {
        const preset = CAMERA_PRESETS[s.cameraPreset] ?? CAMERA_PRESETS.overview;
        _camGoalPos.set(...preset.pos);
        _camGoalTarget.set(...preset.target);
        const k = isSoftwareGl ? 14 : 6.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, k, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, k, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, k, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, k, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, k, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, k, dt);
        if (camera.position.distanceTo(_camGoalPos) < 0.015) {
          camTransitionActive = false;
        }
      }
      controls.update();

      // 2. Sync stock profile geometry, milled features & toolpath when changed
      if (s.stock.diameter !== lastStockDia) {
        lastStockDia = s.stock.diameter;
        rig.updateChuckJaws(lastStockDia);
      }
      if (s.profileVersion !== lastProfileVersion) {
        lastProfileVersion = s.profileVersion;
        rig.updateWorkpieceGeometry(s.profile, s.material);
        rig.updateMilledFeatures(s.milledFeatures, s.stock.length);
      }
      if (s.segmentsVersion !== lastSegmentsVersion || s.showToolpath !== lastShowToolpath) {
        lastSegmentsVersion = s.segmentsVersion;
        lastShowToolpath = s.showToolpath;
        rig.rebuildToolpath(s.segments, s.stock.length, s.showToolpath);
      }

      // 3. Sliding double front doors
      const leftTargetX = snap.doorOpen ? -1.30 : -0.45;
      const rightTargetX = snap.doorOpen ? 1.16 : 0.62;
      curLeftDoorX = THREE.MathUtils.damp(curLeftDoorX, leftTargetX, 7, dt);
      curRightDoorX = THREE.MathUtils.damp(curRightDoorX, rightTargetX, 7, dt);
      rig.leftDoor.position.x = curLeftDoorX;
      rig.rightDoor.position.x = curRightDoorX;

      // 4. Kinematics mapping: Work coordinates -> 3D Lathe world position!
      const zZeroWorldX = CHUCK_JAW_FACE_X + s.stock.length * CNC_TO_WORLD;
      const toolTipWorldX = zZeroWorldX + snap.axes.z * CNC_TO_WORLD;
      const toolTipWorldZ = SPINDLE_CENTER_Z + snap.axes.x * 0.5 * CNC_TO_WORLD;
      const targetCarriageX = THREE.MathUtils.clamp(toolTipWorldX + 0.08, -0.48, 0.72);
      const targetCrossZ = THREE.MathUtils.clamp(toolTipWorldZ + 0.145, 0.02, 0.44);
      const targetY = THREE.MathUtils.clamp(0.18 + snap.axes.y * CNC_TO_WORLD, 0.08, 0.28);
      const targetB = THREE.MathUtils.degToRad(snap.axes.b);

      curCarriageX = THREE.MathUtils.damp(curCarriageX, targetCarriageX, 16, dt);
      curCrossSlideZ = THREE.MathUtils.damp(curCrossSlideZ, targetCrossZ, 16, dt);
      curYOffset = THREE.MathUtils.damp(curYOffset, targetY, 16, dt);
      curBRad = THREE.MathUtils.damp(curBRad, targetB, 14, dt);

      rig.carriageGroup.position.x = curCarriageX;
      rig.crossSlideGroup.position.z = curCrossSlideZ;
      rig.ySlideGroup.position.y = curYOffset;
      rig.bHeadGroup.rotation.z = curBRad;
      rig.updateBellows(curCarriageX);

      // 5. Rotating 8-station turret disk index
      const toolSlotIdx = Math.max(0, (snap.activeToolId - 1) % s.tools.length);
      const targetTurretAngle = -(toolSlotIdx / s.tools.length) * Math.PI * 2;
      curTurretAngle = THREE.MathUtils.damp(curTurretAngle, targetTurretAngle, 12, dt);
      rig.turretDiskGroup.rotation.x = curTurretAngle;

      // 6. Chuck & workpiece C-axis / spindle RPM rotation
      if (!snap.eStop && snap.spindleDir !== 0 && snap.spindleRpm > 0) {
        const omega = (Math.min(600, snap.spindleRpm) / 60) * 1.45 * snap.spindleDir;
        curSpindleAngle += omega * dt;
      } else {
        const targetC = THREE.MathUtils.degToRad(snap.axes.c);
        curSpindleAngle = THREE.MathUtils.damp(curSpindleAngle, targetC, 12, dt);
      }
      rig.chuckGroup.rotation.x = curSpindleAngle;

      // 7. Live-tooling spinning endmill / drill
      if (!snap.eStop && snap.liveToolRpm > 0) {
        curLiveSpinAngle += 18 * dt;
        for (let i = 0; i < rig.liveSpindles.length; i++) {
          rig.liveSpindles[i].rotation.z = curLiveSpinAngle;
        }
      }

      // 8. Tailstock quill engage / retract
      const quillTarget = snap.tailstockEngaged
        ? -0.14 - Math.max(0, 0.34 - s.stock.length * CNC_TO_WORLD) * 0.4
        : -0.02;
      curQuillX = THREE.MathUtils.damp(curQuillX, quillTarget, 8, dt);
      rig.tailstockQuill.position.x = curQuillX;

      // 9. Coolant spray jet visibility
      const showCoolant = !snap.eStop && (snap.coolant || s.coolantVisualOverride);
      rig.coolantJet.visible = showCoolant;
      rig.coolantSpray.visible = showCoolant;

      // 10. Real-time chip/spark particles emitted at cutting contact point
      const sparkAttr = rig.sparkPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = sparkAttr.array as Float32Array;
      const vel = rig.sparkVelocities;
      const ages = rig.sparkAges;
      const isCuttingNow = !snap.eStop && snap.isRunning && snap.isCuttingActive && !!snap.cutContactPoint;

      for (let i = 0; i < ages.length; i++) {
        ages[i] += dt * 2.4;
        if (ages[i] > 1.0) {
          if (isCuttingNow && snap.cutContactPoint) {
            ages[i] = Math.random() * 0.2;
            arr[i * 3] = zZeroWorldX + snap.cutContactPoint.z * CNC_TO_WORLD;
            arr[i * 3 + 1] = SPINDLE_CENTER_Y + snap.cutContactPoint.y * CNC_TO_WORLD;
            arr[i * 3 + 2] = SPINDLE_CENTER_Z + snap.cutContactPoint.x * CNC_TO_WORLD;
            vel[i * 3] = (Math.random() - 0.3) * 0.85;
            vel[i * 3 + 1] = 0.2 + Math.random() * 0.65;
            vel[i * 3 + 2] = 0.3 + Math.random() * 0.9;
          } else {
            arr[i * 3 + 1] = -10;
          }
        } else {
          arr[i * 3] += vel[i * 3] * dt;
          arr[i * 3 + 1] += vel[i * 3 + 1] * dt;
          arr[i * 3 + 2] += vel[i * 3 + 2] * dt;
          vel[i * 3 + 1] -= 3.2 * dt; // gravity
        }
      }
      sparkAttr.needsUpdate = true;

      // 11. Physical 3D Pendant Button States (E-Stop depth, Override knob angle, Start/Hold glow)
      const targetEstopZ = snap.eStop ? 0.151 : 0.163;
      rig.estopCap.position.z = THREE.MathUtils.damp(rig.estopCap.position.z, targetEstopZ, 18, dt);

      const targetKnobRot = THREE.MathUtils.mapLinear(s.feedOverride, 20, 200, 1.9, -1.9);
      rig.knobGroup.rotation.z = THREE.MathUtils.damp(rig.knobGroup.rotation.z, targetKnobRot, 12, dt);

      rig.cycleStartMat.emissiveIntensity = snap.isRunning ? 1.15 : 0.12;
      rig.cycleStartMat.opacity = snap.isRunning ? 0.55 : 0.18;
      rig.feedHoldMat.emissiveIntensity = snap.isPaused && !snap.eStop ? 1.15 : 0.08;
      rig.feedHoldMat.opacity = snap.isPaused && !snap.eStop ? 0.55 : 0.15;

      // 12. Update live 3D pendant LCD canvas (~8Hz to stay silky fast)
      if (now - lastScreenUpdate > 125) {
        lastScreenUpdate = now;
        rig.pendantScreen.update(snap, s.mode, s.pendantActionHint);
      }

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      rig.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [stateRef]);

  return (
    <div
      ref={mountRef}
      className="relative w-full h-full overflow-hidden bg-[#e6ebf0]"
      aria-label="Khung mô phỏng 3D máy tiện CNC 5 trục DMTG VSL Ø500×1000"
    />
  );
};
