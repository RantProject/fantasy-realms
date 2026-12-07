import * as THREE from 'three';
import {
  COMBAT_CONFIG,
  MONSTER_TEMPLATES,
  WORLD_BOUNDS,
  WORLD_ZONES,
  getRequiredExp,
  getTerrainHeight,
  type AnimationState,
  type FullPlayerState,
  type LeaderboardEntry,
  type MonsterSnapshot,
  type PlayerSnapshot,
  type WorldInitPayload,
} from '@fantasy-realms/shared';
import type { NetworkClient } from '../networking/networkClient';
import { buildFantasyWorld, type WorldAnimationHandle, type WorldNPC } from '../world/worldBuilder';
import {
  CharacterRig,
  FirstPersonSwordRig,
  createAirshipMesh,
  createParachuteMesh,
} from '../player/characterMesh';
import { createMonsterMesh, type MonsterEntity } from '../monsters/monsterMesh';
import { FloatingTextManager } from '../combat/floatingText';
import { SoundEffects } from '../audio/soundEffects';
import { renderModalContent, type GameSettings, type PanelKind } from '../ui/modalRenderer';

interface RemotePlayerEntity {
  snapshot: PlayerSnapshot;
  rig: CharacterRig;
  targetPos: THREE.Vector3;
  targetRotY: number;
  labelEl: HTMLDivElement;
  hpFillEl: HTMLDivElement;
}

const SETTINGS_KEY = 'fro_settings_v1';

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        volume: typeof parsed.volume === 'number' ? parsed.volume : 0.6,
        sensitivity: typeof parsed.sensitivity === 'number' ? parsed.sensitivity : 1.0,
        pov: parsed.pov === 'first' ? 'first' : 'third',
        invertY: Boolean(parsed.invertY),
      };
    }
  } catch {
    // ignore
  }
  return { volume: 0.6, sensitivity: 1.0, pov: 'third', invertY: false };
}

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private floatingText: FloatingTextManager;
  private sfx = new SoundEffects();
  private worldAnim: WorldAnimationHandle;
  private npcs: WorldNPC[] = [];

  private selfState!: FullPlayerState;
  private selfRig!: CharacterRig;
  private fpRig!: FirstPersonSwordRig;
  private airshipMesh!: THREE.Group;
  private parachuteMesh!: THREE.Group;
  private dropPhase: 'plane' | 'parachute' | 'landed' = 'plane';
  private planeElapsed = 0;
  private fastDrop = false;
  private remotePlayers = new Map<string, RemotePlayerEntity>();
  private monsters = new Map<string, MonsterEntity>();
  private npcLabels = new Map<string, HTMLDivElement>();
  private leaderboard: LeaderboardEntry[] = [];

  private settings: GameSettings = loadSettings();
  private keys = new Set<string>();
  private joyVec = new THREE.Vector2(0, 0);
  private camYaw = 0;
  private camPitch = 0.38;
  private camDist = 13;
  private camPointerId: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private selectedMonsterId: string | null = null;
  private activePanel: PanelKind | null = null;
  private moveSeq = 0;
  private lastNetMoveSent = 0;
  private lastAttackAt = 0;
  private lastSkillAt = 0;
  private lastDodgeAt = 0;
  private dodgeBoostTimer = 0;
  private lastFrameTime = performance.now();
  private worldLabelsEl: HTMLElement;

  constructor(private net: NetworkClient) {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.worldLabelsEl = document.getElementById('world-labels')!;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.15, 320);
    this.scene.add(this.camera);
    this.floatingText = new FloatingTextManager();
    this.sfx.volume = this.settings.volume;

    const built = buildFantasyWorld(this.scene);
    this.npcs = built.npcs;
    this.worldAnim = built.worldAnim;
    for (const npc of this.npcs) {
      const lbl = document.createElement('div');
      lbl.className = 'world-label';
      lbl.innerHTML = `<div class="name-tag" style="color:#fbbf24">${npc.name}<br/><span style="font-size:10px;color:#cbd5e1">${npc.role}</span></div>`;
      this.worldLabelsEl.appendChild(lbl);
      this.npcLabels.set(npc.id, lbl);
    }

    this.bindInputs(canvas);
    this.bindUI();
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  start(initData: WorldInitPayload): void {
    this.selfState = initData.self;
    this.selfRig = new CharacterRig(initData.self.appearance, initData.self.weapon.upgradeLevel);
    this.selfRig.group.position.set(-45, 58, -8);
    this.scene.add(this.selfRig.group);

    this.airshipMesh = createAirshipMesh();
    this.airshipMesh.position.set(-45, 62, -8);
    this.airshipMesh.rotation.y = Math.atan2(1, 0.25);
    this.scene.add(this.airshipMesh);

    this.parachuteMesh = createParachuteMesh();
    this.parachuteMesh.visible = false;
    this.selfRig.group.add(this.parachuteMesh);

    this.dropPhase = 'plane';
    this.planeElapsed = 0;
    document.getElementById('skydrop-banner')!.classList.remove('hidden');

    this.fpRig = new FirstPersonSwordRig(
      initData.self.appearance.skinColor,
      initData.self.weapon.upgradeLevel,
    );
    this.camera.add(this.fpRig.group);
    this.applyPOV();

    for (const rp of initData.players) {
      this.upsertRemotePlayer(rp);
    }
    for (const m of initData.monsters) {
      this.upsertMonster(m);
    }

    this.bindSocketEvents();
    this.updateHUD();
    requestAnimationFrame((t) => this.loop(t));
  }

  private deployParachute(): void {
    if (this.dropPhase === 'plane') {
      this.dropPhase = 'parachute';
      this.parachuteMesh.visible = true;
      this.sfx.playSwing(true);
      document.getElementById('skydrop-text')!.textContent =
        '🪂 GLIDING — Steer with WASD / Joystick to Land!';
      document.getElementById('btn-skydrop-jump')!.textContent = '⚡ Fast Drop';
    } else if (this.dropPhase === 'parachute') {
      this.fastDrop = !this.fastDrop;
      document.getElementById('btn-skydrop-jump')!.textContent = this.fastDrop
        ? '🪂 Slow Glide'
        : '⚡ Fast Drop';
    }
  }

  private applyPOV(): void {
    const isFirst = this.settings.pov === 'first';
    if (this.selfRig) this.selfRig.group.visible = !isFirst;
    if (this.fpRig) this.fpRig.group.visible = isFirst;
    document.getElementById('crosshair')?.classList.toggle('hidden', !isFirst);
    const povBtn = document.getElementById('btn-pov');
    if (povBtn) povBtn.textContent = isFirst ? '👁️ 1st POV' : '👁️ 3rd POV';
    if (isFirst) {
      this.camPitch = Math.max(-0.55, Math.min(0.65, this.camPitch));
    } else {
      this.camPitch = Math.max(0.15, Math.min(1.15, this.camPitch));
    }
  }

  private updateSettings(next: Partial<GameSettings>): void {
    Object.assign(this.settings, next);
    this.sfx.volume = this.settings.volume;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    this.applyPOV();
  }

  private bindSocketEvents(): void {
    const socket = this.net.socket!;

    socket.on('world:snapshot', (snap) => {
      const seenPlayers = new Set<string>();
      for (const p of snap.players) {
        seenPlayers.add(p.id);
        if (p.id === this.selfState.id) {
          this.selfState.hp = p.hp;
          this.selfState.maxHp = p.maxHp;
          document.getElementById('respawn-overlay')!.classList.toggle('hidden', p.hp > 0);
          const dist = Math.hypot(p.x - this.selfRig.group.position.x, p.z - this.selfRig.group.position.z);
          if (dist > 6.5) {
            this.selfRig.group.position.set(p.x, getTerrainHeight(p.x, p.z), p.z);
          }
          continue;
        }
        this.upsertRemotePlayer(p);
      }
      for (const [id] of this.remotePlayers) {
        if (!seenPlayers.has(id)) this.removeRemotePlayer(id);
      }
      for (const m of snap.monsters) {
        this.upsertMonster(m);
      }
      document.getElementById('hud-online-count')!.textContent = `${snap.players.length} Online`;
      this.updateHUD();
    });

    socket.on('player:joined', (p) => {
      if (p.id !== this.selfState.id) this.upsertRemotePlayer(p);
    });

    socket.on('player:left', ({ playerId }) => {
      this.removeRemotePlayer(playerId);
    });

    socket.on('player:stats', (partial) => {
      const prevHp = this.selfState.hp;
      Object.assign(this.selfState, partial);
      if (typeof partial.hp === 'number' && partial.hp > prevHp) {
        this.sfx.playHeal();
      }
      if (partial.weapon) {
        this.selfRig.setWeaponLevel(partial.weapon.upgradeLevel);
        this.fpRig.setWeaponLevel(partial.weapon.upgradeLevel);
      }
      this.updateHUD();
      this.refreshModalIfOpen();
    });

    socket.on('player:levelup', (evt) => {
      if (evt.playerId === this.selfState.id) {
        this.selfState.level = evt.newLevel;
        this.selfState.maxHp = evt.newMaxHp;
        this.selfState.hp = evt.newMaxHp;
        this.selfState.attack = evt.newAttack;
        this.selfState.defense = evt.newDefense;
        this.selfState.exp = evt.exp;
        this.selfState.requiredExp = evt.requiredExp;
        this.sfx.playLevelUp();
        this.showToast(`🎉 LEVEL UP! You reached Level ${evt.newLevel}!`);
        this.updateHUD();
      } else {
        this.showToast(`✨ ${evt.username} reached Level ${evt.newLevel}!`);
      }
    });

    socket.on('player:respawned', (data) => {
      if (data.playerId === this.selfState.id) {
        this.selfState.hp = data.hp;
        this.selfState.maxHp = data.maxHp;
        this.selfRig.group.rotation.x = 0;
        this.selfRig.group.position.set(data.x, getTerrainHeight(data.x, data.z), data.z);
        this.selectedMonsterId = null;
        document.getElementById('target-hud')!.classList.add('hidden');
        document.getElementById('respawn-overlay')!.classList.add('hidden');
        this.updateHUD();
      }
    });

    socket.on('combat:action', ({ playerId, action, rotationY }) => {
      if (playerId === this.selfState.id) return;
      const rp = this.remotePlayers.get(playerId);
      if (rp) {
        rp.targetRotY = rotationY;
        if (action === 'attack' || action === 'skill') {
          rp.rig.triggerAttack(action === 'skill');
        }
      }
    });

    socket.on('combat:damage', (dmg) => {
      const ty = getTerrainHeight(dmg.x, dmg.z);
      const pos = new THREE.Vector3(dmg.x, ty + dmg.y, dmg.z);
      const variant =
        dmg.targetType === 'player' ? 'player-hit' : dmg.isCrit ? 'crit' : 'normal';
      this.floatingText.spawn(pos, this.camera, `${dmg.amount}${dmg.isCrit ? '!' : ''}`, variant);

      if (dmg.attackerId === this.selfState.id) {
        this.sfx.playHit(dmg.isCrit);
      }

      if (dmg.targetType === 'player' && dmg.targetId === this.selfState.id) {
        this.selfState.hp = dmg.targetHp;
        this.updateHUD();
        if (this.selfState.hp <= 0) {
          document.getElementById('respawn-overlay')!.classList.remove('hidden');
        }
      } else if (dmg.targetType === 'monster') {
        const m = this.monsters.get(dmg.targetId);
        if (m) {
          m.snapshot.hp = dmg.targetHp;
          this.updateMonsterLabel(m);
        }
      }
    });

    socket.on('monster:death', ({ monsterId }) => {
      const m = this.monsters.get(monsterId);
      if (m) {
        m.snapshot.aiState = 'dead';
        m.snapshot.hp = 0;
        m.mesh.visible = false;
        m.labelEl.style.display = 'none';
      }
      if (this.selectedMonsterId === monsterId) {
        this.selectedMonsterId = null;
        document.getElementById('target-hud')!.classList.add('hidden');
      }
    });

    socket.on('monster:respawn', (snap) => {
      this.upsertMonster(snap);
    });

    socket.on('loot:received', (loot) => {
      const itemText = loot.items.map((i) => `${i.icon} ${i.name} x${i.quantity}`).join(', ');
      this.showToast(`+${loot.expGained} EXP, +${loot.currencyGained} G${itemText ? ` | ${itemText}` : ''}`);
    });

    socket.on('weapon:upgraded', (res) => {
      this.selfState.weapon = res.weapon;
      this.selfState.currency = res.currency;
      this.selfRig.setWeaponLevel(res.weapon.upgradeLevel);
      this.fpRig.setWeaponLevel(res.weapon.upgradeLevel);
      this.sfx.playForge(res.success);
      this.showToast(res.message);
      this.updateHUD();
      this.refreshModalIfOpen();
    });

    socket.on('inventory:update', ({ inventory }) => {
      this.selfState.inventory = inventory;
      this.refreshModalIfOpen();
    });

    socket.on('quest:update', ({ quests }) => {
      this.selfState.quests = quests;
      this.refreshModalIfOpen();
    });

    socket.on('leaderboard:update', ({ entries }) => {
      this.leaderboard = entries;
      this.renderMiniLeaderboard();
      if (this.activePanel === 'leaderboard') this.refreshModalIfOpen();
    });

    socket.on('chat:message', (msg) => {
      const box = document.getElementById('chat-messages')!;
      const div = document.createElement('div');
      div.className = `chat-msg ${msg.channel}`;
      div.textContent = msg.channel === 'system' ? `[System] ${msg.text}` : `${msg.sender}: ${msg.text}`;
      box.appendChild(div);
      box.scrollTop = box.scrollHeight;
    });

    socket.on('error:toast', ({ message }) => {
      this.showToast(`⚠️ ${message}`);
    });
  }

  private upsertRemotePlayer(p: PlayerSnapshot): void {
    const ty = p.y > 0.5 ? p.y : getTerrainHeight(p.x, p.z);
    let ent = this.remotePlayers.get(p.id);
    if (!ent) {
      const rig = new CharacterRig(p.appearance, p.weaponLevel);
      rig.group.position.set(p.x, ty, p.z);
      this.scene.add(rig.group);

      const labelEl = document.createElement('div');
      labelEl.className = 'world-label player-label';
      labelEl.innerHTML = `
        <div class="name-tag">[Lv.${p.level}] ${p.username}</div>
        <div class="mini-hp-track"><div class="mini-hp-fill"></div></div>
      `;
      this.worldLabelsEl.appendChild(labelEl);

      ent = {
        snapshot: p,
        rig,
        targetPos: new THREE.Vector3(p.x, ty, p.z),
        targetRotY: p.rotationY,
        labelEl,
        hpFillEl: labelEl.querySelector('.mini-hp-fill') as HTMLDivElement,
      };
      this.remotePlayers.set(p.id, ent);
    } else {
      if (ent.snapshot.weaponLevel !== p.weaponLevel) {
        ent.rig.setWeaponLevel(p.weaponLevel);
      }
      ent.snapshot = p;
      ent.targetPos.set(p.x, ty, p.z);
      ent.targetRotY = p.rotationY;
      ent.labelEl.querySelector('.name-tag')!.textContent = `[Lv.${p.level}] ${p.username}`;
    }
    const pct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
    ent.hpFillEl.style.width = `${pct}%`;
  }

  private removeRemotePlayer(playerId: string): void {
    const ent = this.remotePlayers.get(playerId);
    if (!ent) return;
    this.scene.remove(ent.rig.group);
    ent.labelEl.remove();
    this.remotePlayers.delete(playerId);
  }

  private upsertMonster(m: MonsterSnapshot): void {
    const ty = getTerrainHeight(m.x, m.z);
    let ent = this.monsters.get(m.id);
    if (!ent) {
      const mesh = createMonsterMesh(m.monsterType);
      mesh.position.set(m.x, ty, m.z);
      mesh.userData.monsterId = m.id;
      this.scene.add(mesh);

      const labelEl = document.createElement('div');
      labelEl.className = 'world-label';
      labelEl.innerHTML = `
        <div class="name-tag">[Lv.${m.level}] ${m.name}</div>
        <div class="mini-hp-track"><div class="mini-hp-fill"></div></div>
      `;
      this.worldLabelsEl.appendChild(labelEl);

      ent = {
        snapshot: m,
        mesh,
        targetPos: new THREE.Vector3(m.x, ty, m.z),
        targetRotY: m.rotationY,
        labelEl,
        hpFillEl: labelEl.querySelector('.mini-hp-fill') as HTMLDivElement,
        bouncePhase: Math.random() * Math.PI * 2,
      };
      this.monsters.set(m.id, ent);
    } else {
      ent.snapshot = m;
      ent.targetPos.set(m.x, ty, m.z);
      ent.targetRotY = m.rotationY;
    }

    const alive = m.aiState !== 'dead' && m.hp > 0;
    ent.mesh.visible = alive;
    ent.labelEl.style.display = alive ? 'block' : 'none';
    this.updateMonsterLabel(ent);
  }

  private updateMonsterLabel(ent: MonsterEntity): void {
    const pct = Math.max(0, Math.min(100, (ent.snapshot.hp / ent.snapshot.maxHp) * 100));
    ent.hpFillEl.style.width = `${pct}%`;
    if (this.selectedMonsterId === ent.snapshot.id) {
      const targetHud = document.getElementById('target-hud')!;
      targetHud.classList.remove('hidden');
      document.getElementById('target-name')!.textContent = ent.snapshot.name;
      document.getElementById('target-level')!.textContent = `Lv.${ent.snapshot.level}`;
      (document.getElementById('target-hp-fill') as HTMLElement).style.width = `${pct}%`;
      document.getElementById('target-hp-text')!.textContent = `${ent.snapshot.hp} / ${ent.snapshot.maxHp}`;
    }
  }

  private bindInputs(canvas: HTMLCanvasElement): void {
    window.addEventListener('keydown', (e) => {
      if (document.activeElement?.tagName === 'INPUT') {
        if (e.key === 'Escape') (document.activeElement as HTMLElement).blur();
        return;
      }
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === ' ') {
        e.preventDefault();
        this.performAttack(false);
      } else if (k === '1') {
        this.performAttack(true);
      } else if (k === 'shift') {
        this.performDodge();
      } else if (k === 'h') {
        this.useBestPotion();
      } else if (k === 'e') {
        this.interactNearestNPC();
      } else if (k === 'v') {
        this.updateSettings({ pov: this.settings.pov === 'first' ? 'third' : 'first' });
      } else if (k === 'f') {
        this.toggleFullscreen();
      } else if (k === 'i') this.togglePanel('inventory');
      else if (k === 'u') this.togglePanel('upgrade');
      else if (k === 'q') this.togglePanel('quests');
      else if (k === 'c') this.togglePanel('status');
      else if (k === 'm') this.togglePanel('map');
      else if (k === 'l') this.togglePanel('leaderboard');
      else if (k === 'enter') {
        document.getElementById('chat-input')?.focus();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase());
    });

    // Multi-touch safe camera orbit & monster click selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    canvas.addEventListener('pointerdown', (e) => {
      if (this.camPointerId !== null) return;
      this.camPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      downX = e.clientX;
      downY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (this.camPointerId !== e.pointerId) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      const sens = 0.0055 * this.settings.sensitivity;
      const ySign = this.settings.invertY ? -1 : 1;
      this.camYaw -= dx * sens;
      if (this.settings.pov === 'first') {
        this.camPitch = Math.max(-0.55, Math.min(0.65, this.camPitch - dy * sens * ySign));
      } else {
        this.camPitch = Math.max(0.15, Math.min(1.15, this.camPitch + dy * sens * ySign));
      }
    });

    const endCamPointer = (e: PointerEvent) => {
      if (this.camPointerId !== e.pointerId) return;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) < 6) {
        pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
        raycaster.setFromCamera(pointer, this.camera);
        const meshes = Array.from(this.monsters.values())
          .filter((m) => m.mesh.visible)
          .map((m) => m.mesh);
        const hits = raycaster.intersectObjects(meshes, true);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData.monsterId) obj = obj.parent;
          if (obj?.userData.monsterId) {
            this.selectedMonsterId = obj.userData.monsterId;
            const ent = this.monsters.get(this.selectedMonsterId!);
            if (ent) this.updateMonsterLabel(ent);
          }
        }
      }
      this.camPointerId = null;
    };
    window.addEventListener('pointerup', endCamPointer);
    window.addEventListener('pointercancel', endCamPointer);

    canvas.addEventListener('wheel', (e) => {
      if (this.settings.pov === 'third') {
        this.camDist = Math.max(6, Math.min(26, this.camDist + e.deltaY * 0.01));
      }
    });

    // Virtual Joystick (independent pointerId)
    const joyZone = document.getElementById('joystick-zone')!;
    const joyKnob = document.getElementById('joystick-knob')!;
    let joyPointerId: number | null = null;

    const updateJoy = (clientX: number, clientY: number) => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + 55;
      const cy = rect.top + 55;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const maxR = 40;
      const len = Math.hypot(dx, dy);
      if (len > maxR) {
        dx = (dx / len) * maxR;
        dy = (dy / len) * maxR;
      }
      joyKnob.style.left = `${32 + dx}px`;
      joyKnob.style.top = `${32 + dy}px`;
      this.joyVec.set(dx / maxR, dy / maxR);
    };

    joyZone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      joyPointerId = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });

    joyZone.addEventListener('pointermove', (e) => {
      if (joyPointerId === e.pointerId) updateJoy(e.clientX, e.clientY);
    });

    const resetJoy = (e: PointerEvent) => {
      if (joyPointerId !== e.pointerId) return;
      joyPointerId = null;
      this.joyVec.set(0, 0);
      joyKnob.style.left = '32px';
      joyKnob.style.top = '32px';
    };
    joyZone.addEventListener('pointerup', resetJoy);
    joyZone.addEventListener('pointercancel', resetJoy);
  }

  private bindUI(): void {
    document.querySelectorAll('.hud-btn[data-panel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const panel = btn.getAttribute('data-panel') as PanelKind;
        this.togglePanel(panel);
      });
    });

    document.getElementById('btn-pov')?.addEventListener('click', () => {
      this.updateSettings({ pov: this.settings.pov === 'first' ? 'third' : 'first' });
    });

    document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
      this.toggleFullscreen();
    });

    document.addEventListener('fullscreenchange', () => {
      const btn = document.getElementById('btn-fullscreen');
      if (btn) btn.textContent = document.fullscreenElement ? '🗗 Exit' : '⛶ Full';
    });

    document.getElementById('modal-close')!.addEventListener('click', () => {
      this.activePanel = null;
      document.getElementById('modal-panel')!.classList.add('hidden');
    });

    const attackBtn = document.getElementById('btn-attack')!;
    attackBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.performAttack(false);
    });

    const skillBtn = document.getElementById('btn-skill')!;
    skillBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.performAttack(true);
    });

    document.getElementById('btn-dodge')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.performDodge();
    });
    document.getElementById('btn-potion')!.addEventListener('click', () => this.useBestPotion());
    document.getElementById('btn-interact')!.addEventListener('click', () => this.interactNearestNPC());

    document.getElementById('btn-respawn')!.addEventListener('click', () => {
      this.net.socket?.emit('player:respawn');
    });

    document.getElementById('btn-skydrop-jump')?.addEventListener('click', () => {
      this.deployParachute();
    });

    document.getElementById('chat-form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('chat-input') as HTMLInputElement;
      const text = input.value.trim();
      if (text) {
        this.net.socket?.emit('chat:send', { text });
        input.value = '';
      }
      input.blur();
    });
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen().catch(() => {
        this.showToast('Fullscreen is not supported in this browser.');
      });
    } else {
      void document.exitFullscreen().catch(() => {});
    }
  }

  private togglePanel(panel: PanelKind): void {
    const modal = document.getElementById('modal-panel')!;
    if (this.activePanel === panel) {
      this.activePanel = null;
      modal.classList.add('hidden');
      return;
    }
    this.activePanel = panel;
    modal.classList.remove('hidden');
    this.refreshModalIfOpen();
  }

  private refreshModalIfOpen(): void {
    if (!this.activePanel) return;
    renderModalContent(
      this.activePanel,
      document.getElementById('modal-title')!,
      document.getElementById('modal-body')!,
      this.selfState,
      this.leaderboard,
      {
        onUseItem: (itemId) => this.net.socket?.emit('inventory:use', { itemId }),
        onDeleteItem: (itemId, quantity) => this.net.socket?.emit('inventory:delete', { itemId, quantity }),
        onUpgradeWeapon: () => this.net.socket?.emit('weapon:upgrade'),
        onAcceptQuest: (questId) => this.net.socket?.emit('quest:accept', { questId }),
        onClaimQuest: (questId) => this.net.socket?.emit('quest:claim', { questId }),
        settings: this.settings,
        onUpdateSettings: (next) => this.updateSettings(next),
        onSwitchPanel: (panel) => {
          this.activePanel = panel;
          this.refreshModalIfOpen();
        },
      },
    );
  }

  private renderMiniLeaderboard(): void {
    const container = document.getElementById('mini-leaderboard');
    if (!container) return;
    if (this.leaderboard.length === 0) {
      container.innerHTML = '<div class="mini-lb-empty">No heroes yet</div>';
      return;
    }
    container.innerHTML = '';
    this.leaderboard.slice(0, 5).forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = `mini-lb-row ${idx === 0 ? 'top1' : ''}`;
      const crown = idx === 0 ? '👑 ' : `#${idx + 1} `;
      row.innerHTML = `<span>${crown}${entry.username}</span><span>Lv.${entry.level} (+${entry.weaponLevel})</span>`;
      container.appendChild(row);
    });
  }

  private performAttack(isSkill: boolean): void {
    if (this.dropPhase !== 'landed') {
      if (!isSkill) this.deployParachute();
      return;
    }
    if (this.selfState.hp <= 0) return;
    const now = performance.now();
    if (isSkill && now - this.lastSkillAt < COMBAT_CONFIG.skillCooldownMs) return;
    if (!isSkill && now - this.lastAttackAt < COMBAT_CONFIG.attackCooldownMs) return;

    if (isSkill) this.lastSkillAt = now;
    else this.lastAttackAt = now;

    let targetId = this.selectedMonsterId ?? undefined;
    if (!targetId) {
      let bestDist = 7;
      for (const m of this.monsters.values()) {
        if (!m.mesh.visible) continue;
        const d = m.mesh.position.distanceTo(this.selfRig.group.position);
        if (d < bestDist) {
          bestDist = d;
          targetId = m.snapshot.id;
        }
      }
    }

    if (targetId) {
      const m = this.monsters.get(targetId);
      if (m && m.mesh.visible) {
        const dx = m.mesh.position.x - this.selfRig.group.position.x;
        const dz = m.mesh.position.z - this.selfRig.group.position.z;
        this.selfRig.group.rotation.y = Math.atan2(dx, dz);
      }
    }

    this.sfx.playSwing(isSkill);
    this.selfRig.triggerAttack(isSkill);
    this.fpRig.triggerAttack(isSkill);
    this.net.socket?.emit(isSkill ? 'player:skill' : 'player:attack', {
      targetMonsterId: targetId,
      facingRotationY: this.selfRig.group.rotation.y,
    });
  }

  private performDodge(): void {
    if (this.selfState.hp <= 0) return;
    const now = performance.now();
    if (now - this.lastDodgeAt < COMBAT_CONFIG.dodgeCooldownMs) return;
    this.lastDodgeAt = now;
    this.dodgeBoostTimer = 0.25;
    this.sfx.playSwing(false);
    this.net.socket?.emit('player:dodge', { rotationY: this.selfRig.group.rotation.y });
  }

  private useBestPotion(): void {
    const pot =
      this.selfState.inventory.find((i) => i.itemId === 'health_potion') ??
      this.selfState.inventory.find((i) => i.itemId === 'greater_health_potion');
    if (pot) {
      this.net.socket?.emit('inventory:use', { itemId: pot.itemId });
    } else {
      this.showToast('No healing potions in bag!');
    }
  }

  private interactNearestNPC(): void {
    const pos = this.selfRig.group.position;
    for (const npc of this.npcs) {
      if (Math.hypot(pos.x - npc.position.x, pos.z - npc.position.z) < 5.5) {
        this.togglePanel(npc.id === 'blacksmith' ? 'upgrade' : 'quests');
        return;
      }
    }
  }

  private updateHUD(): void {
    const p = this.selfState;
    const reqExp = getRequiredExp(p.level);
    document.getElementById('hud-level')!.textContent = `Lv.${p.level}`;
    document.getElementById('hud-username')!.textContent = p.username;
    document.getElementById('hud-hp-text')!.textContent = `${p.hp} / ${p.maxHp}`;
    document.getElementById('hud-exp-text')!.textContent = `${p.exp} / ${reqExp}`;
    (document.getElementById('hud-hp-fill') as HTMLElement).style.width = `${Math.max(0, (p.hp / p.maxHp) * 100)}%`;
    (document.getElementById('hud-exp-fill') as HTMLElement).style.width = `${Math.min(100, (p.exp / reqExp) * 100)}%`;
    document.getElementById('hud-atk')!.textContent = `⚔️ ATK: ${p.attack + p.weapon.attackBonus}`;
    document.getElementById('hud-gold')!.textContent = `🪙 ${p.currency} G`;
    document.getElementById('hud-weapon')!.textContent = p.weapon.name;

    const px = this.selfRig?.group.position.x ?? p.x;
    const pz = this.selfRig?.group.position.z ?? p.z;
    let zoneName = 'Wilderness';
    for (const z of WORLD_ZONES) {
      if (Math.hypot(px - z.center.x, pz - z.center.z) <= z.radius) {
        zoneName = z.name.split(' ')[0];
        break;
      }
    }
    document.getElementById('hud-zone')!.textContent = zoneName;
  }

  private showToast(msg: string): void {
    const container = document.getElementById('toast-container')!;
    const div = document.createElement('div');
    div.className = 'toast';
    div.textContent = msg;
    container.appendChild(div);
    setTimeout(() => div.remove(), 3200);
  }

  private projectToScreen(worldPos: THREE.Vector3, el: HTMLElement): void {
    const v = worldPos.clone().project(this.camera);
    if (v.z > 1 || v.z < -1) {
      el.style.visibility = 'hidden';
      return;
    }
    el.style.visibility = 'visible';
    el.style.left = `${(v.x * 0.5 + 0.5) * window.innerWidth}px`;
    el.style.top = `${(-v.y * 0.5 + 0.5) * window.innerHeight}px`;
  }

  private loop(now: number): void {
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    this.worldAnim.update(now / 1000, dt);

    // 1. Local player movement (Airship -> Parachute -> Ground)
    let moveX = this.joyVec.x;
    let moveZ = this.joyVec.y;
    if (this.keys.has('w') || this.keys.has('arrowup')) moveZ -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) moveZ += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) moveX -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) moveX += 1;

    let animState: AnimationState = this.selfState.hp <= 0 ? 'dead' : 'idle';

    if (this.dropPhase === 'plane') {
      this.planeElapsed += dt;
      this.airshipMesh.position.x += 12 * dt;
      this.airshipMesh.position.z += 2.8 * dt;
      this.selfRig.group.position.set(
        this.airshipMesh.position.x,
        this.airshipMesh.position.y - 2.2,
        this.airshipMesh.position.z,
      );
      if (this.planeElapsed > 7.5 || this.airshipMesh.position.x > 65) {
        this.deployParachute();
      }
    } else if (this.dropPhase === 'parachute') {
      // Keep airship flying away in the sky
      if (this.airshipMesh.visible) {
        this.airshipMesh.position.x += 14 * dt;
        if (this.airshipMesh.position.x > 140) this.airshipMesh.visible = false;
      }

      if (Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05) {
        const len = Math.hypot(moveX, moveZ);
        const nx = moveX / len;
        const nz = moveZ / len;
        const sin = Math.sin(this.camYaw);
        const cos = Math.cos(this.camYaw);
        const worldDirX = nx * cos + nz * sin;
        const worldDirZ = -nx * sin + nz * cos;
        const glideSpeed = this.selfState.moveSpeed * 1.45;
        const nextX = Math.max(
          WORLD_BOUNDS.minX,
          Math.min(WORLD_BOUNDS.maxX, this.selfRig.group.position.x + worldDirX * glideSpeed * dt),
        );
        const nextZ = Math.max(
          WORLD_BOUNDS.minZ,
          Math.min(WORLD_BOUNDS.maxZ, this.selfRig.group.position.z + worldDirZ * glideSpeed * dt),
        );
        this.selfRig.group.position.x = nextX;
        this.selfRig.group.position.z = nextZ;
        this.selfRig.group.rotation.y = Math.atan2(worldDirX, worldDirZ);
      }

      const descentRate = this.fastDrop ? 22 : 10.5;
      this.selfRig.group.position.y -= descentRate * dt;
      const groundY = getTerrainHeight(this.selfRig.group.position.x, this.selfRig.group.position.z);
      if (this.selfRig.group.position.y <= groundY) {
        this.selfRig.group.position.y = groundY;
        this.dropPhase = 'landed';
        this.parachuteMesh.visible = false;
        this.airshipMesh.visible = false;
        document.getElementById('skydrop-banner')!.classList.add('hidden');
        this.sfx.playHeal();
        this.showToast('⚔️ Landed! Hunt monsters & upgrade your sword!');
      }
    } else if (this.selfState.hp > 0 && (Math.abs(moveX) > 0.05 || Math.abs(moveZ) > 0.05)) {
      const len = Math.hypot(moveX, moveZ);
      const nx = moveX / len;
      const nz = moveZ / len;

      const sin = Math.sin(this.camYaw);
      const cos = Math.cos(this.camYaw);
      const worldDirX = nx * cos + nz * sin;
      const worldDirZ = -nx * sin + nz * cos;

      const speedMul = this.dodgeBoostTimer > 0 ? 2.2 : 1.0;
      if (this.dodgeBoostTimer > 0) this.dodgeBoostTimer -= dt;

      const nextX = Math.max(
        WORLD_BOUNDS.minX,
        Math.min(WORLD_BOUNDS.maxX, this.selfRig.group.position.x + worldDirX * this.selfState.moveSpeed * speedMul * dt),
      );
      const nextZ = Math.max(
        WORLD_BOUNDS.minZ,
        Math.min(WORLD_BOUNDS.maxZ, this.selfRig.group.position.z + worldDirZ * this.selfState.moveSpeed * speedMul * dt),
      );

      this.selfRig.group.position.set(nextX, getTerrainHeight(nextX, nextZ), nextZ);
      this.selfRig.group.rotation.y = Math.atan2(worldDirX, worldDirZ);
      animState = 'walk';
    } else {
      const px = this.selfRig.group.position.x;
      const pz = this.selfRig.group.position.z;
      this.selfRig.group.position.y = getTerrainHeight(px, pz);
    }

    this.selfRig.update(dt, animState);
    this.fpRig.update(dt, animState === 'walk');

    // Send movement snapshot at ~20Hz
    if (now - this.lastNetMoveSent > 50) {
      this.lastNetMoveSent = now;
      this.moveSeq++;
      this.net.socket?.emit('player:move', {
        x: this.selfRig.group.position.x,
        y: this.selfRig.group.position.y,
        z: this.selfRig.group.position.z,
        rotationY: this.selfRig.group.rotation.y,
        animState,
        seq: this.moveSeq,
        clientTime: Date.now(),
      });
    }

    // Nearby NPC interact prompt
    let nearNpc = false;
    for (const npc of this.npcs) {
      const dist = Math.hypot(
        this.selfRig.group.position.x - npc.position.x,
        this.selfRig.group.position.z - npc.position.z,
      );
      if (dist < 5.5) nearNpc = true;
      const npcY = getTerrainHeight(npc.position.x, npc.position.z);
      this.projectToScreen(
        new THREE.Vector3(npc.position.x, npcY + 2.8, npc.position.z),
        this.npcLabels.get(npc.id)!,
      );
    }
    document.getElementById('btn-interact')!.classList.toggle('hidden', !nearNpc);

    // 2. Interpolate remote players
    for (const rp of this.remotePlayers.values()) {
      rp.rig.group.position.lerp(rp.targetPos, Math.min(1, dt * 12));
      rp.rig.group.rotation.y = THREE.MathUtils.lerp(rp.rig.group.rotation.y, rp.targetRotY, 0.25);
      rp.rig.update(dt, rp.snapshot.animState);
      this.projectToScreen(rp.rig.group.position.clone().add(new THREE.Vector3(0, 2.7, 0)), rp.labelEl);
    }

    // 3. Interpolate monsters
    for (const m of this.monsters.values()) {
      if (!m.mesh.visible) continue;
      m.mesh.position.lerp(m.targetPos, Math.min(1, dt * 10));
      m.mesh.rotation.y = THREE.MathUtils.lerp(m.mesh.rotation.y, m.targetRotY, 0.2);
      if (m.snapshot.monsterType === 'green_slime') {
        m.bouncePhase += dt * 5;
        m.mesh.position.y = getTerrainHeight(m.mesh.position.x, m.mesh.position.z) + Math.abs(Math.sin(m.bouncePhase)) * 0.28;
      }
      const scale = MONSTER_TEMPLATES[m.snapshot.monsterType].scale;
      this.projectToScreen(m.mesh.position.clone().add(new THREE.Vector3(0, 2.1 * scale, 0)), m.labelEl);
    }

    // 4. Camera (1st-person or 3rd-person)
    const target = this.selfRig.group.position;
    if (this.settings.pov === 'first') {
      const eyeY = target.y + 1.65;
      this.camera.position.set(target.x, eyeY, target.z);
      const lookX = target.x - Math.sin(this.camYaw) * Math.cos(this.camPitch) * 10;
      const lookY = eyeY + Math.sin(this.camPitch) * 10;
      const lookZ = target.z - Math.cos(this.camYaw) * Math.cos(this.camPitch) * 10;
      this.camera.lookAt(lookX, lookY, lookZ);
    } else {
      const camX = target.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      const camY = target.y + 1.8 + Math.sin(this.camPitch) * this.camDist;
      const camZ = target.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * this.camDist;
      this.camera.position.set(camX, camY, camZ);
      this.camera.lookAt(target.x, target.y + 1.4, target.z);
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame((t) => this.loop(t));
  }
}
