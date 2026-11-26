import * as THREE from 'three';

export type ModelPresetId = 'mecha' | 'forge' | 'kart';
export type FinishPresetId = 'cobalt' | 'crimson' | 'gold';

export interface ExplodablePart {
  mesh: THREE.Object3D;
  basePos: THREE.Vector3;
  explodeOffset: THREE.Vector3;
  partLabel: string;
  materialSummary: string;
}

export interface BuiltHeroModel {
  group: THREE.Group;
  parts: ExplodablePart[];
  disposables: Array<{ dispose: () => void }>;
  coreRotor?: THREE.Object3D;
}

const FINISH_PALETTES: Record<
  FinishPresetId,
  { primary: number; accent: number; emissive: number }
> = {
  cobalt: { primary: 0x1e3a5f, accent: 0x38bdf8, emissive: 0x0ea5e9 },
  crimson: { primary: 0x6b1d2f, accent: 0xfb7185, emissive: 0xf43f5e },
  gold: { primary: 0x3f321d, accent: 0xf59e0b, emissive: 0xfbbf24 },
};

function registerPart(
  parts: ExplodablePart[],
  mesh: THREE.Object3D,
  explodeOffset: THREE.Vector3,
  partLabel: string,
  materialSummary: string
) {
  mesh.userData.partLabel = partLabel;
  mesh.userData.materialSummary = materialSummary;
  mesh.traverse((child) => {
    child.layers.enable(1);
    child.userData.partLabel = partLabel;
    child.userData.materialSummary = materialSummary;
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  parts.push({
    mesh,
    basePos: mesh.position.clone(),
    explodeOffset,
    partLabel,
    materialSummary,
  });
}

export function buildHeroModel(
  preset: ModelPresetId,
  finish: FinishPresetId,
  roughnessMap: THREE.Texture,
  isSoftwareGl: boolean
): BuiltHeroModel {
  const group = new THREE.Group();
  const parts: ExplodablePart[] = [];
  const disposables: Array<{ dispose: () => void }> = [];
  const pal = FINISH_PALETTES[finish];

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: pal.primary,
    metalness: 0.85,
    roughness: 0.24,
    roughnessMap,
    clearcoat: 0.9,
    clearcoatRoughness: 0.14,
  });
  const matteFrameMat = new THREE.MeshStandardMaterial({
    color: 0x1f2430,
    metalness: 0.25,
    roughness: 0.72,
  });
  const accentChromeMat = new THREE.MeshPhysicalMaterial({
    color: pal.accent,
    metalness: 0.92,
    roughness: 0.16,
    anisotropy: 0.6,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: pal.accent,
    metalness: 0.05,
    roughness: 0.06,
    transmission: isSoftwareGl ? 0 : 0.9,
    transparent: true,
    opacity: isSoftwareGl ? 0.45 : 1,
    ior: 1.65,
    thickness: 0.8,
    clearcoat: 1.0,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    emissive: pal.emissive,
    emissiveIntensity: 2.2,
    roughness: 0.3,
    metalness: 0.2,
  });
  disposables.push(armorMat, matteFrameMat, accentChromeMat, glassMat, glowMat);

  let coreRotor: THREE.Object3D | undefined;

  if (preset === 'mecha') {
    // 1. Grounded Boots & Ankle Assembly (bottom-center at y = 0)
    const bootShape = new THREE.Shape();
    bootShape.moveTo(-0.35, -0.5);
    bootShape.lineTo(0.35, -0.5);
    bootShape.lineTo(0.42, 0.55);
    bootShape.lineTo(-0.42, 0.55);
    bootShape.closePath();
    const bootGeo = new THREE.ExtrudeGeometry(bootShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    bootGeo.rotateX(Math.PI / 2);
    bootGeo.computeTangents();
    disposables.push(bootGeo);

    const bootsGroup = new THREE.Group();
    const leftBoot = new THREE.Mesh(bootGeo, matteFrameMat);
    leftBoot.position.set(-0.52, 0.32, 0);
    const rightBoot = new THREE.Mesh(bootGeo, matteFrameMat);
    rightBoot.position.set(0.52, 0.32, 0);
    bootsGroup.add(leftBoot, rightBoot);
    group.add(bootsGroup);
    registerPart(parts, bootsGroup, new THREE.Vector3(0, -0.35, 0), 'Stabilizer Boots', 'Matte Composite · Roughness 0.72');

    // 2. Leg Struts
    const legGeo = new THREE.CylinderGeometry(0.24, 0.28, 1.35, 16);
    disposables.push(legGeo);
    const legsGroup = new THREE.Group();
    const lLeg = new THREE.Mesh(legGeo, armorMat);
    lLeg.position.set(-0.5, 1.0, 0);
    const rLeg = new THREE.Mesh(legGeo, armorMat);
    rLeg.position.set(0.5, 1.0, 0);
    legsGroup.add(lLeg, rLeg);
    group.add(legsGroup);
    registerPart(parts, legsGroup, new THREE.Vector3(0, -0.15, 0), 'Hydraulic Leg Pistons', 'Clearcoat Alloy · Metalness 0.85');

    // 3. Pelvis & Waist Ring (Lathe)
    const waistPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.68, 0.04),
      new THREE.Vector2(0.75, 0.22),
      new THREE.Vector2(0.58, 0.42),
      new THREE.Vector2(0.01, 0.42),
    ];
    const waistGeo = new THREE.LatheGeometry(waistPts, 24);
    disposables.push(waistGeo);
    const waistMesh = new THREE.Mesh(waistGeo, matteFrameMat);
    waistMesh.position.set(0, 1.55, 0);
    group.add(waistMesh);
    registerPart(parts, waistMesh, new THREE.Vector3(0, 0, -0.25), 'Waist Gimbal Core', 'Carbon Frame · Roughness 0.72');

    // 4. Beveled Chest Hull
    const chestShape = new THREE.Shape();
    chestShape.moveTo(-0.92, -0.55);
    chestShape.lineTo(0.92, -0.55);
    chestShape.lineTo(1.12, 0.45);
    chestShape.lineTo(0.6, 0.72);
    chestShape.lineTo(-0.6, 0.72);
    chestShape.lineTo(-1.12, 0.45);
    chestShape.closePath();
    const chestGeo = new THREE.ExtrudeGeometry(chestShape, {
      depth: 0.95,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 3,
    });
    chestGeo.center();
    chestGeo.computeTangents();
    disposables.push(chestGeo);
    const chestMesh = new THREE.Mesh(chestGeo, armorMat);
    chestMesh.position.set(0, 2.55, 0);
    group.add(chestMesh);
    registerPart(parts, chestMesh, new THREE.Vector3(0, 0.3, 0), 'Beveled Torso Chassis', 'Anodized Armor · Clearcoat 0.9');

    // 5. Reactor Core & Glass Lens
    const ringGeo = new THREE.TorusGeometry(0.32, 0.06, 16, 36);
    const lensGeo = new THREE.SphereGeometry(0.24, 24, 24);
    disposables.push(ringGeo, lensGeo);
    const coreGroup = new THREE.Group();
    const coreRing = new THREE.Mesh(ringGeo, glowMat);
    const coreLens = new THREE.Mesh(lensGeo, glassMat);
    coreGroup.add(coreRing, coreLens);
    coreGroup.position.set(0, 2.58, 0.56);
    group.add(coreGroup);
    coreRotor = coreRing;
    registerPart(parts, coreGroup, new THREE.Vector3(0, 0.35, 0.85), 'Arc Reactor Core', 'Optical Crystal · IOR 1.65');

    // 6. Shoulder Pauldrons
    const pauldronGeo = new THREE.CapsuleGeometry(0.36, 0.55, 8, 16);
    pauldronGeo.rotateZ(Math.PI / 3);
    disposables.push(pauldronGeo);
    const pauldrons = new THREE.Group();
    const lPauldron = new THREE.Mesh(pauldronGeo, accentChromeMat);
    lPauldron.position.set(-1.32, 3.05, 0);
    const rPauldron = new THREE.Mesh(pauldronGeo, accentChromeMat);
    rPauldron.rotation.y = Math.PI;
    rPauldron.position.set(1.32, 3.05, 0);
    pauldrons.add(lPauldron, rPauldron);
    group.add(pauldrons);
    registerPart(parts, pauldrons, new THREE.Vector3(0, 0.7, 0), 'Shoulder Pauldrons', 'Anisotropic Chrome · Metalness 0.92');

    // 7. Forearm Gauntlets & Thruster Conduits (TubeGeometry)
    const tubeCurveL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.65, 2.8, -0.45),
      new THREE.Vector3(-1.15, 2.3, -0.75),
      new THREE.Vector3(-0.95, 1.8, -0.55),
    ]);
    const tubeCurveR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.65, 2.8, -0.45),
      new THREE.Vector3(1.15, 2.3, -0.75),
      new THREE.Vector3(0.95, 1.8, -0.55),
    ]);
    const conduitLGeo = new THREE.TubeGeometry(tubeCurveL, 24, 0.08, 10, false);
    const conduitRGeo = new THREE.TubeGeometry(tubeCurveR, 24, 0.08, 10, false);
    disposables.push(conduitLGeo, conduitRGeo);
    const conduits = new THREE.Group();
    conduits.add(
      new THREE.Mesh(conduitLGeo, accentChromeMat),
      new THREE.Mesh(conduitRGeo, accentChromeMat)
    );
    group.add(conduits);
    registerPart(parts, conduits, new THREE.Vector3(0, 0.1, -0.9), 'Rear Plasma Conduits', 'Curved Tube Alloy · Metalness 0.92');

    // 8. Visor Helm (Lathe + Glowing Visor)
    const helmPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.4, 0.05),
      new THREE.Vector2(0.45, 0.32),
      new THREE.Vector2(0.32, 0.62),
      new THREE.Vector2(0.01, 0.68),
    ];
    const helmGeo = new THREE.LatheGeometry(helmPts, 20);
    const visorGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 24, 1, false, -0.85, 1.7);
    disposables.push(helmGeo, visorGeo);
    const headGroup = new THREE.Group();
    const helmMesh = new THREE.Mesh(helmGeo, armorMat);
    const visorMesh = new THREE.Mesh(visorGeo, glowMat);
    visorMesh.position.set(0, 0.32, 0.05);
    headGroup.add(helmMesh, visorMesh);
    headGroup.position.set(0, 3.25, 0.05);
    group.add(headGroup);
    registerPart(parts, headGroup, new THREE.Vector3(0, 1.05, 0.15), 'Sensor Visor Helm', 'Lathe Armor + Emissive Visor');
  } else if (preset === 'forge') {
    // 1. Octagonal Stone Dais (flush on y = 0)
    const daisGeo = new THREE.CylinderGeometry(1.75, 1.95, 0.34, 8);
    disposables.push(daisGeo);
    const dais = new THREE.Mesh(daisGeo, matteFrameMat);
    dais.position.set(0, 0.17, 0);
    group.add(dais);
    registerPart(parts, dais, new THREE.Vector3(0, -0.3, 0), 'Octagonal Basalt Dais', 'Rough Stone · Roughness 0.72');

    // 2. Stepped Brass Pedestal (LatheGeometry)
    const pedPts = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(1.1, 0),
      new THREE.Vector2(0.95, 0.25),
      new THREE.Vector2(0.62, 0.65),
      new THREE.Vector2(0.84, 0.95),
      new THREE.Vector2(0.01, 0.95),
    ];
    const pedGeo = new THREE.LatheGeometry(pedPts, 28);
    disposables.push(pedGeo);
    const pedMesh = new THREE.Mesh(pedGeo, armorMat);
    pedMesh.position.set(0, 0.36, 0);
    group.add(pedMesh);
    registerPart(parts, pedMesh, new THREE.Vector3(0, 0.1, 0), 'Lathed Altar Pedestal', 'Clearcoat Metal · Metalness 0.85');

    // 3. Faceted Crystal Spire (Hero Centerpiece)
    const crystalGeo = new THREE.OctahedronGeometry(0.72, 0);
    crystalGeo.scale(0.8, 1.65, 0.8);
    disposables.push(crystalGeo);
    const crystal = new THREE.Mesh(crystalGeo, glassMat);
    crystal.position.set(0, 2.35, 0);
    group.add(crystal);
    registerPart(parts, crystal, new THREE.Vector3(0, 1.0, 0), 'Aether Crystal Spire', 'Transmissive Crystal · IOR 1.65');

    // 4. Inner Emissive Core Shard
    const shardGeo = new THREE.OctahedronGeometry(0.32, 0);
    shardGeo.scale(0.75, 1.4, 0.75);
    disposables.push(shardGeo);
    const shard = new THREE.Mesh(shardGeo, glowMat);
    shard.position.set(0, 2.35, 0);
    group.add(shard);
    registerPart(parts, shard, new THREE.Vector3(0, 1.45, 0), 'Mana Resonance Core', 'Emissive Core · Glow 2.2');

    // 5. Gyroscopic Rune Rings
    const outerRingGeo = new THREE.TorusGeometry(1.18, 0.055, 14, 48);
    const innerRingGeo = new THREE.TorusGeometry(0.96, 0.045, 14, 48);
    disposables.push(outerRingGeo, innerRingGeo);
    const ringsGroup = new THREE.Group();
    const r1 = new THREE.Mesh(outerRingGeo, accentChromeMat);
    r1.rotation.x = Math.PI / 3;
    const r2 = new THREE.Mesh(innerRingGeo, glowMat);
    r2.rotation.y = Math.PI / 4;
    ringsGroup.add(r1, r2);
    ringsGroup.position.set(0, 2.35, 0);
    group.add(ringsGroup);
    coreRotor = ringsGroup;
    registerPart(parts, ringsGroup, new THREE.Vector3(0, 0.55, 0.65), 'Gyroscopic Rune Rings', 'Brushed Chrome + Emissive Track');

    // 6. Four Forged Energy Conduits (TubeGeometry)
    const conduitGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(ang) * 1.45, 0.36, Math.sin(ang) * 1.45),
        new THREE.Vector3(Math.cos(ang) * 1.55, 1.25, Math.sin(ang) * 1.55),
        new THREE.Vector3(Math.cos(ang) * 0.95, 1.75, Math.sin(ang) * 0.95),
      ]);
      const tGeo = new THREE.TubeGeometry(curve, 20, 0.06, 10, false);
      disposables.push(tGeo);
      conduitGroup.add(new THREE.Mesh(tGeo, accentChromeMat));
    }
    group.add(conduitGroup);
    registerPart(parts, conduitGroup, new THREE.Vector3(0, -0.1, -0.7), 'Quad Energy Pylons', 'Tubular Brass · Metalness 0.92');
  } else {
    // Hyper-Kart Racer (9 distinct composite parts)
    // 1. Beveled Aerodynamic Chassis
    const hullShape = new THREE.Shape();
    hullShape.moveTo(-1.7, -0.18);
    hullShape.lineTo(1.65, -0.18);
    hullShape.lineTo(1.9, 0.14);
    hullShape.lineTo(0.85, 0.42);
    hullShape.lineTo(-0.85, 0.48);
    hullShape.lineTo(-1.75, 0.25);
    hullShape.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.35,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 3,
    });
    hullGeo.center();
    hullGeo.rotateY(Math.PI / 2);
    hullGeo.computeTangents();
    disposables.push(hullGeo);
    const hullMesh = new THREE.Mesh(hullGeo, armorMat);
    hullMesh.position.set(0, 0.62, 0);
    group.add(hullMesh);
    registerPart(parts, hullMesh, new THREE.Vector3(0, 0.35, 0), 'Aerodynamic Carbon Hull', 'Clearcoat Carbon · Metalness 0.85');

    // 2. Tinted Cockpit Canopy
    const canopyGeo = new THREE.CapsuleGeometry(0.45, 0.72, 10, 20);
    canopyGeo.rotateX(Math.PI / 2);
    canopyGeo.scale(1.1, 0.72, 1.0);
    disposables.push(canopyGeo);
    const canopy = new THREE.Mesh(canopyGeo, glassMat);
    canopy.position.set(0, 1.02, -0.08);
    group.add(canopy);
    registerPart(parts, canopy, new THREE.Vector3(0, 1.05, 0), 'Glass Cockpit Canopy', 'Optical Glass · Clearcoat 1.0');

    // 3. 4 Tire + Alloy Rim Assemblies (bottom-flush at y = 0)
    const tireGeo = new THREE.CylinderGeometry(0.44, 0.44, 0.34, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 12);
    rimGeo.rotateZ(Math.PI / 2);
    disposables.push(tireGeo, rimGeo);

    const wheelsGroup = new THREE.Group();
    const wheelOffsets: Array<[number, number, number]> = [
      [-0.88, 0.44, 1.1],
      [0.88, 0.44, 1.1],
      [-0.94, 0.44, -1.05],
      [0.94, 0.44, -1.05],
    ];
    for (const [wx, wy, wz] of wheelOffsets) {
      const wPair = new THREE.Group();
      wPair.add(new THREE.Mesh(tireGeo, matteFrameMat), new THREE.Mesh(rimGeo, accentChromeMat));
      wPair.position.set(wx, wy, wz);
      wheelsGroup.add(wPair);
    }
    group.add(wheelsGroup);
    registerPart(parts, wheelsGroup, new THREE.Vector3(0, -0.25, 0), '4-Wheel Alloy Suspension', 'Rubber Tire + Anisotropic Alloy');

    // 4. Twin Rear Exhaust Pipes (TubeGeometry)
    const exL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.58, -1.35),
      new THREE.Vector3(-0.38, 0.65, -1.85),
      new THREE.Vector3(-0.42, 0.78, -2.1),
    ]);
    const exR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.34, 0.58, -1.35),
      new THREE.Vector3(0.38, 0.65, -1.85),
      new THREE.Vector3(0.42, 0.78, -2.1),
    ]);
    const exLGeo = new THREE.TubeGeometry(exL, 16, 0.08, 12, false);
    const exRGeo = new THREE.TubeGeometry(exR, 16, 0.08, 12, false);
    disposables.push(exLGeo, exRGeo);
    const exhausts = new THREE.Group();
    exhausts.add(new THREE.Mesh(exLGeo, accentChromeMat), new THREE.Mesh(exRGeo, accentChromeMat));
    group.add(exhausts);
    registerPart(parts, exhausts, new THREE.Vector3(0, 0.1, -0.85), 'Twin Titanium Exhausts', 'Brushed Titanium · Metalness 0.92');

    // 5. Rear Downforce Spoiler Wing
    const wingBladeGeo = new THREE.BoxGeometry(1.75, 0.07, 0.36);
    const strutGeo = new THREE.BoxGeometry(0.08, 0.42, 0.2);
    disposables.push(wingBladeGeo, strutGeo);
    const wingGroup = new THREE.Group();
    const blade = new THREE.Mesh(wingBladeGeo, accentChromeMat);
    blade.position.set(0, 1.32, -1.62);
    blade.rotation.x = -0.14;
    const sL = new THREE.Mesh(strutGeo, matteFrameMat);
    sL.position.set(-0.5, 1.1, -1.58);
    const sR = new THREE.Mesh(strutGeo, matteFrameMat);
    sR.position.set(0.5, 1.1, -1.58);
    wingGroup.add(blade, sL, sR);
    group.add(wingGroup);
    registerPart(parts, wingGroup, new THREE.Vector3(0, 0.75, -0.65), 'Rear Aero Spoiler', 'Chrome Wing + Carbon Struts');

    // 6. Twin LED Headlight Strips
    const lightGeo = new THREE.BoxGeometry(0.36, 0.09, 0.1);
    disposables.push(lightGeo);
    const lights = new THREE.Group();
    const hl = new THREE.Mesh(lightGeo, glowMat);
    hl.position.set(-0.46, 0.62, 1.88);
    const hr = new THREE.Mesh(lightGeo, glowMat);
    hr.position.set(0.46, 0.62, 1.88);
    lights.add(hl, hr);
    group.add(lights);
    registerPart(parts, lights, new THREE.Vector3(0, 0.1, 0.85), 'LED Matrix Headlights', 'Emissive Strip · Glow 2.2');
  }

  return { group, parts, disposables, coreRotor };
}
