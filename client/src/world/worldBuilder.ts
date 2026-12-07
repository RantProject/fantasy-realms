import * as THREE from 'three';
import {
  QUEST_NPC_POS,
  SAFE_ZONE_RADIUS,
  UPGRADE_NPC_POS,
  WORLD_ZONES,
  getTerrainHeight,
} from '@fantasy-realms/shared';

export interface WorldNPC {
  id: 'blacksmith' | 'elder';
  name: string;
  role: string;
  position: THREE.Vector3;
  group: THREE.Group;
}

export interface TreeData {
  x: number;
  z: number;
  radius: number;
}

export interface RockData {
  x: number;
  z: number;
  radius: number;
}

export function checkWorldCollision(pos: THREE.Vector3, radius = 0.5, trees: TreeData[], rocks: RockData[]): boolean {
  for (const t of trees) {
    const dx = pos.x - t.x;
    const dz = pos.z - t.z;
    if (Math.hypot(dx, dz) < t.radius + radius) return true;
  }
  for (const r of rocks) {
    const dx = pos.x - r.x;
    const dz = pos.z - r.z;
    if (Math.hypot(dx, dz) < r.radius + radius) return true;
  }
  return false;
}

export interface WorldAnimationHandle {
  update: (timeSec: number, dt: number) => void;
}

export function buildFantasyWorld(scene: THREE.Scene): {
  npcs: WorldNPC[];
  trees: TreeData[];
  rocks: RockData[];
  worldAnim: WorldAnimationHandle;
} {
  // Sky & Atmospheric Fog
  scene.background = new THREE.Color('#60a5fa');
  scene.fog = new THREE.FogExp2('#93c5fd', 0.0042);

  // Sky Gradient Dome
  const skyGeo = new THREE.SphereGeometry(240, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#1d4ed8') },
      bottomColor: { value: new THREE.Color('#bae6fd') },
    },
    vertexShader: `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPosition;
      void main() {
        float h = normalize(vWorldPosition).y;
        gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), 0.6), 0.0)), 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Sun Disc
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(9, 16, 16),
    new THREE.MeshBasicMaterial({ color: '#fef08a' }),
  );
  sunDisc.position.set(110, 130, -90);
  scene.add(sunDisc);

  // Lighting
  const hemi = new THREE.HemisphereLight('#e0f2fe', '#365314', 0.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight('#fffbeb', 1.45);
  sun.position.set(65, 95, 45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 230;
  const d = 90;
  sun.shadow.camera.left = -d;
  sun.shadow.camera.right = d;
  sun.shadow.camera.top = d;
  sun.shadow.camera.bottom = -d;
  scene.add(sun);

  // 3D Rolling Terrain with Biome Vertex Colors
  const groundGeo = new THREE.PlaneGeometry(310, 310, 110, 110);
  groundGeo.rotateX(-Math.PI / 2);
  const posAttr = groundGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);

  const grassColor = new THREE.Color('#4ade80');
  const forestColor = new THREE.Color('#16a34a');
  const valleyColor = new THREE.Color('#a3e635');
  const ruinsColor = new THREE.Color('#64748b');
  const dragonColor = new THREE.Color('#7f1d1d');
  const villageColor = new THREE.Color('#cbd5e1');
  const pathColor = new THREE.Color('#d6d3d1');
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);

    const distOrigin = Math.hypot(x, z);
    tmpColor.copy(grassColor);

    if (distOrigin < SAFE_ZONE_RADIUS - 3) {
      tmpColor.copy(villageColor);
    } else if (Math.abs(x) < 2.8 && z > 0 && z < 85) {
      // Main southern stone road
      tmpColor.lerp(pathColor, 0.75);
    } else if (Math.abs(z) < 2.8 && Math.abs(x) < 60) {
      // East-West stone road
      tmpColor.lerp(pathColor, 0.75);
    } else {
      for (const zone of WORLD_ZONES) {
        if (zone.id === 'greenfield') continue;
        const dz = Math.hypot(x - zone.center.x, z - zone.center.z);
        if (dz < zone.radius) {
          const blend = 1 - dz / zone.radius;
          if (zone.id === 'whispering_forest') tmpColor.lerp(forestColor, blend * 0.85);
          else if (zone.id === 'goblin_valley') tmpColor.lerp(valleyColor, blend * 0.72);
          else if (zone.id === 'ancient_ruins' || zone.id === 'dark_mountain')
            tmpColor.lerp(ruinsColor, blend * 0.82);
          else if (zone.id === 'dragon_territory') tmpColor.lerp(dragonColor, blend * 0.9);
        }
      }
    }

    const slopeShade = Math.max(-0.08, Math.min(0.08, y * 0.025));
    const noise = (Math.sin(x * 0.14) + Math.cos(z * 0.14)) * 0.03;
    colors[i * 3] = Math.max(0, Math.min(1, tmpColor.r + noise + slopeShade));
    colors[i * 3 + 1] = Math.max(0, Math.min(1, tmpColor.g + noise + slopeShade));
    colors[i * 3 + 2] = Math.max(0, Math.min(1, tmpColor.b + noise + slopeShade));
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  groundGeo.computeVertexNormals();

  const groundMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.04,
    flatShading: true,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  // Shimmering Pond near Greenfield East
  const pondGeo = new THREE.CircleGeometry(11, 24);
  pondGeo.rotateX(-Math.PI / 2);
  const pondMat = new THREE.MeshStandardMaterial({
    color: '#0ea5e9',
    emissive: '#0369a1',
    emissiveIntensity: 0.25,
    roughness: 0.15,
    metalness: 0.65,
    transparent: true,
    opacity: 0.86,
  });
  const pond = new THREE.Mesh(pondGeo, pondMat);
  pond.position.set(24, -0.15, 22);
  scene.add(pond);

  // Safe Zone Border Ring
  const ringGeo = new THREE.RingGeometry(SAFE_ZONE_RADIUS - 0.35, SAFE_ZONE_RADIUS, 64);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#60a5fa',
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });
  const safeRing = new THREE.Mesh(ringGeo, ringMat);
  safeRing.position.y = 0.05;
  scene.add(safeRing);

  // Village Cottages & Miniature Houses
  const cottagePositions = [
    { x: -11, z: -11, rot: 0.6, scale: 1.0, roofColor: '#b45309' },
    { x: 11, z: -11, rot: -0.6, scale: 1.0, roofColor: '#991b1b' },
    { x: 0, z: -14, rot: 0, scale: 1.15, roofColor: '#1d4ed8' },
    { x: -13, z: 3, rot: 1.4, scale: 0.85, roofColor: '#b45309' },
    { x: 13, z: 3, rot: -1.4, scale: 0.85, roofColor: '#15803d' },
    { x: -7, z: 12, rot: 2.5, scale: 0.78, roofColor: '#991b1b' },
  ];
  for (const c of cottagePositions) {
    const cottage = createCottage(c.roofColor);
    cottage.scale.setScalar(c.scale);
    cottage.position.set(c.x, getTerrainHeight(c.x, c.z), c.z);
    cottage.rotation.y = c.rot;
    scene.add(cottage);
  }

  // Village Stone Well at center-west
  const well = createVillageWell();
  well.position.set(-2.8, 0, -1.5);
  scene.add(well);

  // Glowing Village Lanterns
  const lanternCoords = [
    [-4.5, 4.5],
    [4.5, 4.5],
    [-4.5, -5.5],
    [4.5, -5.5],
  ];
  for (const [lx, lz] of lanternCoords) {
    const lantern = createLantern();
    lantern.position.set(lx, 0, lz);
    scene.add(lantern);
  }

  // Animated 3D Fluffy Clouds
  const clouds: { group: THREE.Group; speed: number }[] = [];
  const cloudMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.95,
    flatShading: true,
  });
  for (let i = 0; i < 16; i++) {
    const cg = new THREE.Group();
    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(3.5 + (p % 2) * 1.6, 0), cloudMat);
      puff.position.set((p - 1) * 3.4, (p % 2) * 1.1, (p % 3) * 0.9);
      puff.scale.set(1.3, 0.75, 1.0);
      cg.add(puff);
    }
    cg.position.set((Math.random() - 0.5) * 260, 38 + Math.random() * 18, (Math.random() - 0.5) * 260);
    scene.add(cg);
    clouds.push({ group: cg, speed: 1.2 + Math.random() * 1.6 });
  }

  // Deterministic RNG for props
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const dummy = new THREE.Object3D();

  // Instanced Trees (200 trees placed on terrain height)
  const treeCount = 200;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.44, 2.3, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.9 });
  const crownGeo = new THREE.ConeGeometry(1.8, 4.3, 7);
  const crownMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.8, flatShading: true });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, treeCount);
  trunks.castShadow = true;
  crowns.castShadow = true;
  crowns.receiveShadow = true;

  const treesData: TreeData[] = [];
  let placed = 0;
  while (placed < treeCount) {
    const x = (rand() - 0.5) * 265;
    const z = (rand() - 0.5) * 265;
    if (Math.hypot(x, z) < SAFE_ZONE_RADIUS + 4) continue;
    if (Math.hypot(x, z - 105) < 28) continue;
    if (Math.hypot(x - 24, z - 22) < 13) continue; // avoid pond
    if (Math.abs(x) < 4 || Math.abs(z) < 4) continue; // keep roads clear

    const ty = getTerrainHeight(x, z);
    const scale = 0.85 + rand() * 0.8;
    dummy.position.set(x, ty + 1.1 * scale, z);
    dummy.scale.set(scale, scale, scale);
    dummy.rotation.y = rand() * Math.PI * 2;
    dummy.updateMatrix();
    trunks.setMatrixAt(placed, dummy.matrix);

    dummy.position.set(x, ty + 3.6 * scale, z);
    dummy.updateMatrix();
    crowns.setMatrixAt(placed, dummy.matrix);
    treesData.push({ x, z, radius: 0.85 * scale });
    placed++;
  }
  scene.add(trunks, crowns);

  // Instanced Rocks (105 rocks on terrain height)
  const rockCount = 105;
  const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.9, flatShading: true });
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  rocks.castShadow = true;
  rocks.receiveShadow = true;

  const rocksData: RockData[] = [];
  for (let i = 0; i < rockCount; i++) {
    const x = (rand() - 0.5) * 255;
    const z = (rand() - 0.5) * 255;
    if (Math.hypot(x, z) < SAFE_ZONE_RADIUS + 2) continue;
    const ty = getTerrainHeight(x, z);
    const s = 0.6 + rand() * 1.4;
    dummy.position.set(x, ty + 0.45 * s, z);
    dummy.scale.set(s * 1.2, s * 0.8, s);
    dummy.rotation.set(rand(), rand(), rand());
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
    rocksData.push({ x, z, radius: 0.9 * s });
  }
  scene.add(rocks);

  // Instanced Grass Tufts & Wildflowers (320 tufts for lively 3D depth)
  const tuftCount = 320;
  const tuftGeo = new THREE.ConeGeometry(0.22, 0.75, 4);
  const tuftMat = new THREE.MeshStandardMaterial({ color: '#22c55e', roughness: 0.85, flatShading: true });
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  for (let i = 0; i < tuftCount; i++) {
    const x = (rand() - 0.5) * 200;
    const z = (rand() - 0.5) * 200;
    if (Math.hypot(x, z) < SAFE_ZONE_RADIUS - 1) continue;
    const ty = getTerrainHeight(x, z);
    const s = 0.7 + rand() * 0.9;
    dummy.position.set(x, ty + 0.35 * s, z);
    dummy.scale.set(s, s, s);
    dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI, (rand() - 0.5) * 0.25);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tufts);

  // Ancient Ruins Pillars
  const pillarGeo = new THREE.BoxGeometry(1.4, 6, 1.4);
  const pillarMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.85 });
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const px = -55 + Math.cos(angle) * 14;
    const pz = 65 + Math.sin(angle) * 14;
    const pillar = new THREE.Mesh(pillarGeo, pillarMat);
    pillar.position.set(px, getTerrainHeight(px, pz) + 3, pz);
    pillar.castShadow = true;
    scene.add(pillar);
  }

  // NPCs
  const blacksmith = createNPC('#d97706', '#451a03', true);
  blacksmith.position.set(UPGRADE_NPC_POS.x, getTerrainHeight(UPGRADE_NPC_POS.x, UPGRADE_NPC_POS.z), UPGRADE_NPC_POS.z);
  scene.add(blacksmith);

  const elder = createNPC('#7c3aed', '#e2e8f0', false);
  elder.position.set(QUEST_NPC_POS.x, getTerrainHeight(QUEST_NPC_POS.x, QUEST_NPC_POS.z), QUEST_NPC_POS.z);
  scene.add(elder);

  return {
    npcs: [
      {
        id: 'blacksmith',
        name: 'Blacksmith Gareth',
        role: 'Weapon Upgrade Forge',
        position: new THREE.Vector3(UPGRADE_NPC_POS.x, 0, UPGRADE_NPC_POS.z),
        group: blacksmith,
      },
      {
        id: 'elder',
        name: 'Elder Rowan',
        role: 'Quest Master',
        position: new THREE.Vector3(QUEST_NPC_POS.x, 0, QUEST_NPC_POS.z),
        group: elder,
      },
    ],
    trees: treesData,
    rocks: rocksData,
    worldAnim: {
      update: (timeSec, dt) => {
        for (const c of clouds) {
          c.group.position.x += c.speed * dt;
          if (c.group.position.x > 145) c.group.position.x = -145;
        }
        pondMat.emissiveIntensity = 0.2 + Math.sin(timeSec * 2.0) * 0.08;
      },
    },
  };
}

function createLantern(): THREE.Group {
  const g = new THREE.Group();
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.12, 2.8, 6),
    new THREE.MeshStandardMaterial({ color: '#334155' }),
  );
  post.position.y = 1.4;
  post.castShadow = true;
  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 0.4, 0.35),
    new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 1.2 }),
  );
  lamp.position.y = 2.9;
  g.add(post, lamp);
  return g;
}

function createCottage(roofColor = '#b45309'): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 2.8, 3.6),
    new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.9 }),
  );
  base.position.y = 1.4;
  base.castShadow = true;
  base.receiveShadow = true;

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.4, 2.2, 4),
    new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.85, flatShading: true }),
  );
  roof.position.y = 3.9;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;

  const chimney = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 1.4, 0.55),
    new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.9 }),
  );
  chimney.position.set(1.1, 4.1, -0.7);
  chimney.castShadow = true;

  const door = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.6, 0.15),
    new THREE.MeshStandardMaterial({ color: '#78350f' }),
  );
  door.position.set(0, 0.8, 1.82);

  const winMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 0.6,
  });
  const winL = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.12), winMat);
  winL.position.set(-1.2, 1.5, 1.82);
  const winR = winL.clone();
  winR.position.x = 1.2;

  g.add(base, roof, chimney, door, winL, winR);
  return g;
}

function createVillageWell(): THREE.Group {
  const g = new THREE.Group();
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(1.0, 1.1, 0.85, 10),
    new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.9, flatShading: true }),
  );
  rim.position.y = 0.42;
  rim.castShadow = true;
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(0.8, 10),
    new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0369a1', emissiveIntensity: 0.3 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.86;
  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(1.25, 0.9, 4),
    new THREE.MeshStandardMaterial({ color: '#78350f', flatShading: true }),
  );
  roof.position.y = 2.3;
  roof.rotation.y = Math.PI / 4;
  g.add(rim, water, roof);
  return g;
}

function createNPC(tunicColor: string, hairColor: string, hasAnvil: boolean): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.8, 1.1, 0.5),
    new THREE.MeshStandardMaterial({ color: tunicColor }),
  );
  body.position.y = 1.1;
  body.castShadow = true;

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.6, 0.6, 0.6),
    new THREE.MeshStandardMaterial({ color: '#f1c27d' }),
  );
  head.position.y = 2.0;
  head.castShadow = true;

  const hair = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.25, 0.64),
    new THREE.MeshStandardMaterial({ color: hairColor }),
  );
  hair.position.y = 2.28;

  g.add(body, head, hair);

  if (hasAnvil) {
    const anvil = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.55, 0.55),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.3 }),
    );
    anvil.position.set(1.2, 0.28, 0.4);
    anvil.castShadow = true;
    const forgeGlow = new THREE.PointLight('#f97316', 1.8, 8);
    forgeGlow.position.set(1.2, 1.2, 0.4);
    g.add(anvil, forgeGlow);
  }
  return g;
}
