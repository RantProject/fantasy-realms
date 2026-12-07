import * as THREE from 'three';
import { MONSTER_TEMPLATES, type MonsterSnapshot, type MonsterTypeId } from '@fantasy-realms/shared';

export function createMonsterMesh(type: MonsterTypeId): THREE.Group {
  const tpl = MONSTER_TEMPLATES[type];
  const g = new THREE.Group();
  const mainMat = new THREE.MeshStandardMaterial({ color: tpl.color, roughness: 0.65, metalness: 0.15 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: type === 'world_boss' ? '#fef08a' : '#ef4444' });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.5 });

  if (type === 'green_slime') {
    // Polished Jelly Slime with core & shiny highlights
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.75, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.68),
      new THREE.MeshStandardMaterial({
        color: tpl.color,
        transparent: true,
        opacity: 0.88,
        roughness: 0.15,
        metalness: 0.1,
      }),
    );
    body.scale.set(1.15, 0.88, 1.15);
    body.castShadow = true;
    g.add(body);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#86efac', emissive: '#22c55e', emissiveIntensity: 0.6 }),
    );
    core.position.y = 0.35;
    g.add(core);

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), eyeMat);
    eyeL.position.set(-0.24, 0.42, 0.62);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.24;
    g.add(eyeL, eyeR);
  } else if (type === 'dark_wolf') {
    // Fierce Wolf with glowing red eyes, ears & sharp snout
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.68, 1.55), mainMat);
    body.position.y = 0.68;
    body.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.52, 0.7), mainMat);
    head.position.set(0, 1.02, 0.85);

    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.4), accentMat);
    snout.position.set(0, 0.94, 1.25);

    const earL = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 4), mainMat);
    earL.position.set(-0.2, 1.42, 0.72);
    const earR = earL.clone();
    earR.position.x = 0.2;

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.06), eyeMat);
    eyeL.position.set(-0.16, 1.08, 1.12);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.16;

    g.add(body, head, snout, earL, earR, eyeL, eyeR);
  } else if (type === 'world_boss') {
    // Majestic Dragon Boss with massive wings, horns & glowing fiery crest
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 1.8, 3.6),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.5, metalness: 0.3 }),
    );
    body.position.y = 1.8;
    body.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.2, 1.6), mainMat);
    head.position.set(0, 2.8, 2.2);

    const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.75, 5), accentMat);
    hornL.position.set(-0.45, 3.6, 1.9);
    hornL.rotation.x = -0.3;
    const hornR = hornL.clone();
    hornR.position.x = 0.45;

    const wingMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.4, side: THREE.DoubleSide });
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.8), wingMat);
    wingL.position.set(-2.4, 2.7, -0.3);
    wingL.rotation.z = 0.4;
    const wingR = wingL.clone();
    wingR.position.x = 2.4;
    wingR.rotation.z = -0.4;

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.1), eyeMat);
    eyeL.position.set(-0.35, 2.95, 2.9);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.35;

    g.add(body, head, hornL, hornR, wingL, wingR, eyeL, eyeR);
  } else {
    // Advanced Biped / Golem / Goblin / Guardian / Beast
    const s = tpl.scale;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9 * s, 1.1 * s, 0.6 * s), mainMat);
    body.position.y = 1.0 * s;
    body.castShadow = true;

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.65 * s, 0.65 * s, 0.65 * s), mainMat);
    head.position.y = 1.85 * s;
    head.castShadow = true;

    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.5 * s, 0.22 * s, 0.4 * s), accentMat);
    jaw.position.set(0, 1.55 * s, 0.38 * s);

    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.12 * s, 0.12 * s, 0.08), eyeMat);
    eyeL.position.set(-0.16 * s, 1.92 * s, 0.34 * s);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.16 * s;

    g.add(body, head, jaw, eyeL, eyeR);
  }

  return g;
}

export interface MonsterEntity {
  snapshot: MonsterSnapshot;
  mesh: THREE.Group;
  targetPos: THREE.Vector3;
  targetRotY: number;
  labelEl: HTMLDivElement;
  hpFillEl: HTMLDivElement;
  bouncePhase: number;
}
