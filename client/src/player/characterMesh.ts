import * as THREE from 'three';
import type { AnimationState, PlayerAppearance } from '@fantasy-realms/shared';

export class CharacterRig {
  public readonly group = new THREE.Group();
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private leftArm: THREE.Group;
  private rightArm: THREE.Group;
  private swordBlade: THREE.Mesh;
  private attackAnimTimer = 0;
  private skillAnimTimer = 0;
  private animPhase = 0;

  constructor(appearance: PlayerAppearance, weaponLevel: number) {
    const tunicMat = new THREE.MeshStandardMaterial({ color: appearance.tunicColor || '#2563eb' });
    const skinMat = new THREE.MeshStandardMaterial({ color: appearance.skinColor || '#f1c27d' });
    const hairMat = new THREE.MeshStandardMaterial({ color: appearance.hairColor || '#4a3728' });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b' });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.95, 0.45), tunicMat);
    torso.position.y = 1.15;
    torso.castShadow = true;
    this.group.add(torso);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.58, 0.58), skinMat);
    head.position.y = 1.96;
    head.castShadow = true;
    this.group.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.62), hairMat);
    hair.position.y = 2.22;
    this.group.add(hair);

    // Unique 3D Character Set Accessories
    const preset = appearance.presetId || 'knight';
    if (preset === 'knight') {
      const helmet = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.34, 0.66),
        new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.7, roughness: 0.3 }),
      );
      helmet.position.y = 2.2;
      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.25, 0.55),
        new THREE.MeshStandardMaterial({ color: '#ef4444' }),
      );
      crest.position.y = 2.45;
      const pauldronL = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.22, 0.42),
        new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.6 }),
      );
      pauldronL.position.set(-0.52, 1.56, 0);
      const pauldronR = pauldronL.clone();
      pauldronR.position.x = 0.52;
      this.group.add(helmet, crest, pauldronL, pauldronR);
    } else if (preset === 'mage') {
      const brim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.62, 0.08, 10),
        new THREE.MeshStandardMaterial({ color: '#5b21b6' }),
      );
      brim.position.y = 2.26;
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.38, 0.72, 10),
        new THREE.MeshStandardMaterial({ color: '#6d28d9' }),
      );
      cone.position.y = 2.65;
      const cape = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.85, 0.08),
        new THREE.MeshStandardMaterial({ color: '#4c1d95' }),
      );
      cape.position.set(0, 1.1, -0.28);
      this.group.add(brim, cone, cape);
    } else if (preset === 'ranger') {
      const hood = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.35, 0.68),
        new THREE.MeshStandardMaterial({ color: '#15803d' }),
      );
      hood.position.set(0, 2.2, -0.02);
      const cape = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.82, 0.08),
        new THREE.MeshStandardMaterial({ color: '#166534' }),
      );
      cape.position.set(0, 1.12, -0.27);
      this.group.add(hood, cape);
    } else if (preset === 'rogue') {
      const mask = new THREE.Mesh(
        new THREE.BoxGeometry(0.6, 0.24, 0.6),
        new THREE.MeshStandardMaterial({ color: '#0f172a' }),
      );
      mask.position.set(0, 1.82, 0.03);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(0.64, 0.12, 0.64),
        new THREE.MeshStandardMaterial({ color: '#dc2626' }),
      );
      band.position.y = 2.16;
      this.group.add(mask, band);
    } else if (preset === 'paladin') {
      const crown = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.16, 6),
        new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#ca8a04', emissiveIntensity: 0.35, metalness: 0.8 }),
      );
      crown.position.y = 2.34;
      const pauldronL = new THREE.Mesh(
        new THREE.BoxGeometry(0.34, 0.24, 0.44),
        new THREE.MeshStandardMaterial({ color: '#fef08a', metalness: 0.7 }),
      );
      pauldronL.position.set(-0.54, 1.56, 0);
      const pauldronR = pauldronL.clone();
      pauldronR.position.x = 0.54;
      this.group.add(crown, pauldronL, pauldronR);
    }

    // Eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
    const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), eyeMat);
    eyeL.position.set(-0.13, 1.98, 0.29);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.13;
    this.group.add(eyeL, eyeR);

    this.leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.68, 0.3), pantsMat);
    this.leftLeg.position.set(-0.2, 0.34, 0);
    this.leftLeg.castShadow = true;
    this.rightLeg = this.leftLeg.clone();
    this.rightLeg.position.x = 0.2;
    this.group.add(this.leftLeg, this.rightLeg);

    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.52, 1.48, 0);
    const lArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), tunicMat);
    lArmMesh.position.y = -0.28;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.group.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.52, 1.48, 0);
    const rArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.24), tunicMat);
    rArmMesh.position.y = -0.28;
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);

    // Sword
    const hilt = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.08, 0.08),
      new THREE.MeshStandardMaterial({ color: '#b45309' }),
    );
    hilt.position.set(0, -0.62, 0.22);
    this.swordBlade = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.08, 1.05),
      this.createSwordMaterial(weaponLevel),
    );
    this.swordBlade.position.set(0, -0.62, 0.75);
    this.swordBlade.castShadow = true;
    this.rightArm.add(hilt, this.swordBlade);
    this.group.add(this.rightArm);
  }

  private createSwordMaterial(weaponLevel: number): THREE.MeshStandardMaterial {
    let color = '#e2e8f0';
    let emissive = '#000000';
    if (weaponLevel >= 10) {
      color = '#fecaca';
      emissive = '#dc2626';
    } else if (weaponLevel >= 7) {
      color = '#fef08a';
      emissive = '#d97706';
    } else if (weaponLevel >= 4) {
      color = '#e9d5ff';
      emissive = '#7c3aed';
    } else if (weaponLevel >= 1) {
      color = '#bae6fd';
      emissive = '#0284c7';
    }
    return new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: weaponLevel > 0 ? 0.55 : 0,
      metalness: 0.75,
      roughness: 0.25,
    });
  }

  setWeaponLevel(level: number): void {
    this.swordBlade.material = this.createSwordMaterial(level);
  }

  triggerAttack(isSkill: boolean): void {
    if (isSkill) {
      this.skillAnimTimer = 0.45;
    } else {
      this.attackAnimTimer = 0.3;
    }
  }

  update(dt: number, animState: AnimationState): void {
    if (animState === 'dead') {
      this.group.rotation.x = -Math.PI / 2;
      this.group.position.y = 0.35;
      return;
    }
    this.group.rotation.x = 0;

    if (animState === 'walk') {
      this.animPhase += dt * 11;
      const swing = Math.sin(this.animPhase) * 0.65;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.6;
      if (this.attackAnimTimer <= 0 && this.skillAnimTimer <= 0) {
        this.rightArm.rotation.x = swing * 0.5;
      }
    } else {
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, 0, 0.2);
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, 0, 0.2);
      this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, 0, 0.2);
    }

    if (this.skillAnimTimer > 0) {
      this.skillAnimTimer -= dt;
      this.rightArm.rotation.x = -Math.PI * 0.45;
      this.rightArm.rotation.y = (0.45 - this.skillAnimTimer) * 14;
    } else if (this.attackAnimTimer > 0) {
      this.attackAnimTimer -= dt;
      const p = 1 - this.attackAnimTimer / 0.3;
      this.rightArm.rotation.x = -1.6 + p * 2.1;
      this.rightArm.rotation.y = 0;
    } else if (animState !== 'walk') {
      this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, 0, 0.2);
      this.rightArm.rotation.y = THREE.MathUtils.lerp(this.rightArm.rotation.y, 0, 0.2);
    }
  }
}

export class FirstPersonSwordRig {
  public readonly group = new THREE.Group();
  private armGroup = new THREE.Group();
  private bladeMesh: THREE.Mesh;
  private attackTimer = 0;
  private skillTimer = 0;
  private bobPhase = 0;

  constructor(skinColor: string, weaponLevel: number) {
    this.armGroup.position.set(0.36, -0.34, -0.58);

    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 0.44),
      new THREE.MeshStandardMaterial({ color: skinColor || '#f1c27d' }),
    );
    arm.position.set(0, -0.05, 0.12);

    const hilt = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.05, 0.05),
      new THREE.MeshStandardMaterial({ color: '#b45309' }),
    );
    hilt.position.set(0, 0.04, -0.1);

    this.bladeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.56, 0.03),
      this.createBladeMat(weaponLevel),
    );
    this.bladeMesh.position.set(0, 0.34, -0.1);
    this.bladeMesh.rotation.x = -0.22;

    this.armGroup.add(arm, hilt, this.bladeMesh);
    this.group.add(this.armGroup);
  }

  private createBladeMat(weaponLevel: number): THREE.MeshStandardMaterial {
    let color = '#e2e8f0';
    let emissive = '#000000';
    if (weaponLevel >= 10) {
      color = '#fecaca';
      emissive = '#dc2626';
    } else if (weaponLevel >= 7) {
      color = '#fef08a';
      emissive = '#d97706';
    } else if (weaponLevel >= 4) {
      color = '#e9d5ff';
      emissive = '#7c3aed';
    } else if (weaponLevel >= 1) {
      color = '#bae6fd';
      emissive = '#0284c7';
    }
    return new THREE.MeshStandardMaterial({
      color,
      emissive,
      emissiveIntensity: weaponLevel > 0 ? 0.55 : 0,
      metalness: 0.75,
      roughness: 0.25,
    });
  }

  setWeaponLevel(level: number): void {
    this.bladeMesh.material = this.createBladeMat(level);
  }

  triggerAttack(isSkill: boolean): void {
    if (isSkill) this.skillTimer = 0.42;
    else this.attackTimer = 0.28;
  }

  update(dt: number, isWalking: boolean): void {
    let bobX = 0;
    let bobY = 0;
    if (isWalking) {
      this.bobPhase += dt * 10;
      bobX = Math.cos(this.bobPhase * 0.5) * 0.02;
      bobY = Math.abs(Math.sin(this.bobPhase)) * 0.025;
    }

    if (this.skillTimer > 0) {
      this.skillTimer -= dt;
      const p = 1 - this.skillTimer / 0.42;
      this.armGroup.rotation.set(-0.9, (p - 0.5) * 2.2, 0.7);
      this.armGroup.position.set(0.36 - p * 0.35, -0.3 + bobY, -0.62);
    } else if (this.attackTimer > 0) {
      this.attackTimer -= dt;
      const p = 1 - this.attackTimer / 0.28;
      this.armGroup.rotation.set(-1.15 * Math.sin(p * Math.PI), 0.35 * Math.sin(p * Math.PI), 0.45 * Math.sin(p * Math.PI));
      this.armGroup.position.set(0.36 + bobX, -0.34 + bobY, -0.65);
    } else {
      this.armGroup.rotation.x = THREE.MathUtils.lerp(this.armGroup.rotation.x, 0, 0.22);
      this.armGroup.rotation.y = THREE.MathUtils.lerp(this.armGroup.rotation.y, 0, 0.22);
      this.armGroup.rotation.z = THREE.MathUtils.lerp(this.armGroup.rotation.z, 0, 0.22);
      this.armGroup.position.set(
        THREE.MathUtils.lerp(this.armGroup.position.x, 0.36 + bobX, 0.25),
        THREE.MathUtils.lerp(this.armGroup.position.y, -0.34 + bobY, 0.25),
        THREE.MathUtils.lerp(this.armGroup.position.z, -0.58, 0.25),
      );
    }
  }
}

export function createParachuteMesh(): THREE.Group {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45),
    new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      roughness: 0.65,
      side: THREE.DoubleSide,
      flatShading: true,
    }),
  );
  canopy.position.y = 3.6;
  g.add(canopy);

  const cordMat = new THREE.MeshBasicMaterial({ color: '#e2e8f0' });
  const offsets = [
    [-1.4, -0.8],
    [1.4, -0.8],
    [-1.4, 0.8],
    [1.4, 0.8],
  ];
  for (const [ox, oz] of offsets) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 4), cordMat);
    cord.position.set(ox * 0.5, 2.7, oz * 0.5);
    cord.lookAt(0, 1.5, 0);
    cord.rotateX(Math.PI / 2);
    g.add(cord);
  }
  return g;
}

export function createAirshipMesh(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 1.6, 8.5),
    new THREE.MeshStandardMaterial({ color: '#78350f', roughness: 0.85, flatShading: true }),
  );
  hull.castShadow = true;

  const balloon = new THREE.Mesh(
    new THREE.SphereGeometry(3.2, 14, 10),
    new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.7, flatShading: true }),
  );
  balloon.scale.set(0.9, 0.75, 2.2);
  balloon.position.y = 4.2;
  balloon.castShadow = true;

  const wingL = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 0.15, 2.2),
    new THREE.MeshStandardMaterial({ color: '#fef3c7' }),
  );
  wingL.position.set(-3.6, 0.4, 0);
  const wingR = wingL.clone();
  wingR.position.x = 3.6;

  g.add(hull, balloon, wingL, wingR);
  return g;
}
