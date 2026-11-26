import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  ArrowLeft,
  BookmarkPlus,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Layers,
  RotateCw,
  Sun,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { saveStudioSnapshot } from '../lib/firestoreSync';
import {
  buildHeroModel,
  type BuiltHeroModel,
  type FinishPresetId,
  type ModelPresetId,
} from '../three/models';
import {
  createBrushedMetalRoughnessTexture,
  createContactShadowTexture,
  createStudFloorTexture,
} from '../three/textures';

type LightingPresetId = 'studio' | 'sunset' | 'cyber';
type CameraPresetId = 'hero' | 'top' | 'detail' | 'rear';

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { pos: [number, number, number]; target: [number, number, number]; label: string }
> = {
  hero: { pos: [4.8, 3.2, 5.4], target: [0, 1.5, 0], label: 'Hero' },
  detail: { pos: [2.4, 2.5, 2.7], target: [0, 2.1, 0.2], label: 'Close-Up' },
  top: { pos: [0.2, 7.2, 2.2], target: [0, 1.2, 0], label: 'Top' },
  rear: { pos: [-4.5, 2.8, -5.0], target: [0, 1.4, 0], label: 'Rear' },
};

const LIGHTING_PRESETS: Record<
  LightingPresetId,
  { bg: number; keyColor: number; keyInt: number; skyColor: number; groundColor: number; label: string }
> = {
  studio: {
    bg: 0x0d111a,
    keyColor: 0xfff3e0,
    keyInt: 2.2,
    skyColor: 0x7dd3fc,
    groundColor: 0x1e293b,
    label: 'Studio',
  },
  sunset: {
    bg: 0x1a121b,
    keyColor: 0xff9e64,
    keyInt: 2.5,
    skyColor: 0xfb7185,
    groundColor: 0x1f1726,
    label: 'Sunset',
  },
  cyber: {
    bg: 0x070b14,
    keyColor: 0x38bdf8,
    keyInt: 2.0,
    skyColor: 0x818cf8,
    groundColor: 0x090d16,
    label: 'Cyber',
  },
};

// Pre-allocated scratch helpers outside animation loop (Zero GC)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _dummyObj = new THREE.Object3D();
const _mouseVec = new THREE.Vector2();

export default function Scene3DPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const [modelPreset, setModelPreset] = useState<ModelPresetId>('mecha');
  const [finishPreset, setFinishPreset] = useState<FinishPresetId>('cobalt');
  const [lightingPreset, setLightingPreset] = useState<LightingPresetId>('studio');
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [selectedPart, setSelectedPart] = useState<{ label: string; material: string } | null>(null);
  const [savedNotice, setSavedNotice] = useState('');

  // Mutable refs read inside the stable WebGL loop without re-mounting canvas
  const explodeTargetRef = useRef(0);
  const explodeCurrentRef = useRef(0);
  const autoRotateRef = useRef(true);
  const cameraTransitionRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(4.8, 3.2, 5.4),
    target: new THREE.Vector3(0, 1.5, 0),
  });
  const rebuildHeroRef = useRef<((m: ModelPresetId, f: FinishPresetId) => void) | null>(null);
  const applyLightingRef = useRef<((l: LightingPresetId) => void) | null>(null);

  useEffect(() => {
    explodeTargetRef.current = explodeFactor;
  }, [explodeFactor]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    rebuildHeroRef.current?.(modelPreset, finishPreset);
  }, [modelPreset, finishPreset]);

  useEffect(() => {
    applyLightingRef.current?.(lightingPreset);
  }, [lightingPreset]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'h' && document.activeElement?.tagName !== 'INPUT') {
        setDockCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Stable WebGL lifecycle mounted once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probeCanvas = document.createElement('canvas');
      const gl = probeCanvas.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initialLight = LIGHTING_PRESETS.studio;
    scene.background = new THREE.Color(initialLight.bg);
    scene.fog = new THREE.FogExp2(initialLight.bg, 0.028);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 160);
    camera.position.set(4.8, 3.2, 5.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1.5, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 2.0;
    controls.maxDistance = 16.0;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.addEventListener('start', () => {
      cameraTransitionRef.current.active = false;
    });

    // Studio 3-Point Lighting Rig
    const hemiLight = new THREE.HemisphereLight(initialLight.skyColor, initialLight.groundColor, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialLight.keyColor, initialLight.keyInt);
    keyLight.position.set(6, 9, 5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -8;
    keyLight.shadow.camera.right = 8;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -8;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.9);
    rimLight.position.set(-6, 4, -6);
    scene.add(rimLight);

    let softboxLight: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxLight = new THREE.RectAreaLight(0xffffff, 2.2, 5, 2.5);
      softboxLight.position.set(-4, 4.5, 3.5);
      softboxLight.lookAt(0, 1.5, 0);
      scene.add(softboxLight);
    }

    // Procedural Ground & Contact Shadow
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const floorTex = createStudFloorTexture(maxAniso);
    const roughnessTex = createBrushedMetalRoughnessTexture(maxAniso);
    const shadowTex = createContactShadowTexture();

    const groundGeo = new THREE.CircleGeometry(42, 64);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.78,
      metalness: 0.15,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    scene.add(ground);

    // Raised turntable plinth (y offset >= 0.02 to prevent Z-fighting)
    const plinthGeo = new THREE.CylinderGeometry(2.35, 2.5, 0.08, 48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x161b26,
      metalness: 0.55,
      roughness: 0.35,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, -0.04, 0);
    plinth.receiveShadow = true;
    scene.add(plinth);

    const contactGeo = new THREE.PlaneGeometry(5.2, 5.2);
    contactGeo.rotateX(-Math.PI / 2);
    const contactMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.45,
    });
    const contactShadow = new THREE.Mesh(contactGeo, contactMat);
    contactShadow.position.set(0, 0.02, 0);
    scene.add(contactShadow);

    // Natural Outdoor Perimeter Rock / Crystal Pillars via InstancedMesh (>24 items)
    const rockCount = 28;
    const rockGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.1,
    });
    const rockInstanced = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
    const colorScratch = new THREE.Color();
    for (let i = 0; i < rockCount; i++) {
      const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.08;
      const radius = 11.5 + (i % 5) * 2.1;
      const scaleVar = 0.85 + ((i * 37) % 30) / 100; // ±15% variation
      _dummyObj.position.set(Math.cos(angle) * radius, 0.35 * scaleVar, Math.sin(angle) * radius);
      _dummyObj.rotation.set((i % 4) * 0.25, angle, (i % 3) * 0.15);
      _dummyObj.scale.set(scaleVar * 1.1, scaleVar * (1.2 + (i % 3) * 0.4), scaleVar);
      _dummyObj.updateMatrix();
      rockInstanced.setMatrixAt(i, _dummyObj.matrix);

      colorScratch.setHSL(0.58 + (i % 4) * 0.02, 0.22, 0.16 + (i % 5) * 0.03);
      rockInstanced.setColorAt(i, colorScratch);
    }
    rockInstanced.instanceMatrix.needsUpdate = true;
    if (rockInstanced.instanceColor) rockInstanced.instanceColor.needsUpdate = true;
    rockInstanced.computeBoundingSphere();
    rockInstanced.receiveShadow = true;
    scene.add(rockInstanced);

    // Hero Model Slot
    let activeHero: BuiltHeroModel | null = null;
    const heroAnchor = new THREE.Group();
    scene.add(heroAnchor);

    const mountHero = (preset: ModelPresetId, finish: FinishPresetId) => {
      if (activeHero) {
        heroAnchor.remove(activeHero.group);
        activeHero.disposables.forEach((d) => d.dispose());
      }
      activeHero = buildHeroModel(preset, finish, roughnessTex, isSoftwareGl);
      heroAnchor.add(activeHero.group);
      setSelectedPart(null);
    };
    mountHero('mecha', 'cobalt');
    rebuildHeroRef.current = mountHero;

    applyLightingRef.current = (l: LightingPresetId) => {
      const cfg = LIGHTING_PRESETS[l];
      (scene.background as THREE.Color).setHex(cfg.bg);
      if (scene.fog instanceof THREE.FogExp2) scene.fog.color.setHex(cfg.bg);
      keyLight.color.setHex(cfg.keyColor);
      keyLight.intensity = cfg.keyInt;
      hemiLight.color.setHex(cfg.skyColor);
      hemiLight.groundColor.setHex(cfg.groundColor);
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycaster on Layer 1 for Part Inspection
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    let pointerDownPos = { x: 0, y: 0 };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerUp = (ev: PointerEvent) => {
      const dx = ev.clientX - pointerDownPos.x;
      const dy = ev.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return; // Was orbiting, not clicking

      const rect = renderer.domElement.getBoundingClientRect();
      _mouseVec.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      _mouseVec.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(_mouseVec, camera);
      const hits = raycaster.intersectObjects(heroAnchor.children, true);
      if (hits.length > 0 && hits[0].object.userData?.partLabel) {
        setSelectedPart({
          label: hits[0].object.userData.partLabel,
          material: hits[0].object.userData.materialSummary || 'PBR Material',
        });
      } else {
        setSelectedPart(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Paced 60fps loop with software-WebGL afterDraw synchronization
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.1);

      if (autoRotateRef.current) {
        heroAnchor.rotation.y += delta * 0.35;
      }
      if (activeHero?.coreRotor) {
        activeHero.coreRotor.rotation.z += delta * 1.1;
      }

      // Exponentially damped exploded-view separation
      explodeCurrentRef.current = THREE.MathUtils.damp(
        explodeCurrentRef.current,
        explodeTargetRef.current,
        7.5,
        delta
      );
      if (activeHero) {
        for (const p of activeHero.parts) {
          p.mesh.position.set(
            p.basePos.x + p.explodeOffset.x * explodeCurrentRef.current,
            p.basePos.y + p.explodeOffset.y * explodeCurrentRef.current,
            p.basePos.z + p.explodeOffset.z * explodeCurrentRef.current
          );
        }
      }

      // Exponentially damped camera preset transition
      if (cameraTransitionRef.current.active) {
        const alpha = 1 - Math.exp(-6.5 * delta);
        camera.position.lerp(cameraTransitionRef.current.pos, alpha);
        controls.target.lerp(cameraTransitionRef.current.target, alpha);
        if (
          camera.position.distanceTo(cameraTransitionRef.current.pos) < 0.03 &&
          controls.target.distanceTo(cameraTransitionRef.current.target) < 0.03
        ) {
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      if (activeHero) {
        activeHero.disposables.forEach((d) => d.dispose());
      }
      groundGeo.dispose();
      groundMat.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      rockGeo.dispose();
      rockMat.dispose();
      floorTex.dispose();
      roughnessTex.dispose();
      shadowTex.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleCameraPreset = (presetId: CameraPresetId) => {
    const p = CAMERA_PRESETS[presetId];
    _camGoalPos.set(p.pos[0], p.pos[1], p.pos[2]);
    _camGoalTarget.set(p.target[0], p.target[1], p.target[2]);
    cameraTransitionRef.current.pos.copy(_camGoalPos);
    cameraTransitionRef.current.target.copy(_camGoalTarget);
    cameraTransitionRef.current.active = true;
  };

  const handleSavePreset = async () => {
    if (!user) return;
    const modelLabel =
      modelPreset === 'mecha'
        ? 'Cyber Mecha Guardian'
        : modelPreset === 'forge'
          ? 'Arcane Crystal Forge'
          : 'Hyper-Kart Racer';
    try {
      await saveStudioSnapshot(user, {
        type: '3d_preset',
        title: `${modelLabel} (${finishPreset})`,
        summary: `Lighting: ${lightingPreset} · Explode: ${Math.round(explodeFactor * 100)}%`,
        tags: ['threejs', modelPreset, finishPreset],
        metadata: {
          modelPreset,
          finishPreset,
          lightingPreset,
          explodeFactor: Number(explodeFactor.toFixed(2)),
          autoRotate,
        },
      });
      setSavedNotice('Tersimpan ke Firestore');
      setTimeout(() => setSavedNotice(''), 2500);
    } catch (err: any) {
      setSavedNotice(err?.message || 'Gagal menyimpan');
    }
  };

  return (
    <div className="relative w-screen h-dvh overflow-hidden bg-[#0d111a] text-neutral-100 select-none">
      {/* Dedicated WebGL Mount Container outside HUD */}
      <div ref={canvasMountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Top-Left Title & Inspector Readout (Solid/RGBA surface, no backdrop-filter) */}
      <div className="absolute top-4 left-4 z-10 flex flex-col gap-2 pointer-events-none max-w-xs">
        <div className="flex items-center gap-2.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgba(15,20,30,0.9)] border border-white/15 text-xs font-medium text-neutral-100 hover:bg-[rgba(25,33,48,0.95)] transition"
          >
            <ArrowLeft className="w-4 h-4 text-cyan-400" />
            <span>Studio</span>
          </button>
          <div className="px-3 py-2 rounded-xl bg-[rgba(15,20,30,0.9)] border border-white/15">
            <div className="text-xs font-semibold tracking-tight">3D Asset Previewer</div>
            <div className="text-[11px] text-neutral-400">Drag orbit · Klik bagian model</div>
          </div>
        </div>

        {selectedPart && (
          <div className="pointer-events-auto px-3.5 py-2.5 rounded-xl bg-[rgba(15,20,30,0.92)] border border-cyan-500/40 text-xs">
            <div className="font-semibold text-cyan-300">{selectedPart.label}</div>
            <div className="text-[11px] text-neutral-300 font-mono mt-0.5">{selectedPart.material}</div>
          </div>
        )}
      </div>

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-20 w-[min(940px,94vw)] transition-transform duration-300 ${
          dockCollapsed ? 'translate-y-[calc(100%+8px)]' : 'translate-y-0'
        }`}
      >
        {/* Dock Toggle Tab */}
        <div className="flex justify-center -mt-9 mb-2">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-t-xl bg-[rgba(15,20,30,0.94)] border border-b-0 border-white/15 text-xs font-medium text-neutral-200 hover:text-white"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Tampilkan Kontrol (H)' : 'Sembunyikan Kontrol (H)'}</span>
          </button>
        </div>

        <div className="rounded-2xl bg-[rgba(15,20,30,0.94)] border border-white/15 p-3.5 shadow-2xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Hero Model Selector */}
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'mecha', label: 'Mecha' },
                  { id: 'forge', label: 'Crystal Forge' },
                  { id: 'kart', label: 'Hyper-Kart' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModelPreset(m.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    modelPreset === m.id
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-white/5 text-neutral-300 hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Finish Swatches */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-neutral-400">Finish:</span>
              {(
                [
                  { id: 'cobalt', color: '#38bdf8', name: 'Cobalt' },
                  { id: 'crimson', color: '#fb7185', name: 'Crimson' },
                  { id: 'gold', color: '#fbbf24', name: 'Gold' },
                ] as const
              ).map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => setFinishPreset(sw.id)}
                  title={sw.name}
                  className={`w-6 h-6 rounded-full border-2 transition ${
                    finishPreset === sw.id ? 'border-white scale-110' : 'border-transparent opacity-70'
                  }`}
                  style={{ backgroundColor: sw.color }}
                />
              ))}
            </div>

            {/* Camera Views */}
            <div className="flex items-center gap-1">
              <Camera className="w-3.5 h-3.5 text-cyan-400 mr-1" />
              {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => handleCameraPreset(cid)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] text-neutral-200"
                >
                  {CAMERA_PRESETS[cid].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/10">
            {/* Exploded View Slider */}
            <label className="flex items-center gap-2.5 text-xs flex-1 min-w-[200px]">
              <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
              <span className="text-neutral-300 whitespace-nowrap">Exploded View</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explodeFactor}
                onChange={(e) => setExplodeFactor(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
              <span className="font-mono text-[11px] text-neutral-400 w-9 text-right">
                {Math.round(explodeFactor * 100)}%
              </span>
            </label>

            {/* Lighting Presets */}
            <div className="flex items-center gap-1">
              <Sun className="w-3.5 h-3.5 text-amber-400 mr-1" />
              {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((lid) => (
                <button
                  key={lid}
                  type="button"
                  onClick={() => setLightingPreset(lid)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] ${
                    lightingPreset === lid
                      ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
                      : 'bg-white/5 text-neutral-300 hover:bg-white/10'
                  }`}
                >
                  {LIGHTING_PRESETS[lid].label}
                </button>
              ))}
            </div>

            {/* Auto-Rotate & Save to Firestore */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                  autoRotate
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-white/5 text-neutral-300'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>Orbit</span>
              </button>

              {user && (
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium"
                >
                  {savedNotice ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                  <span>{savedNotice || 'Simpan ke Firestore'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
