import {
  MAX_WEAPON_UPGRADE,
  WORLD_ZONES,
  getRequiredExp,
  getWeaponUpgradeTier,
  type FullPlayerState,
  type LeaderboardEntry,
} from '@fantasy-realms/shared';

export type PanelKind = 'inventory' | 'upgrade' | 'quests' | 'status' | 'map' | 'leaderboard' | 'settings';

export type CameraPOV = 'first' | 'third';

export interface GameSettings {
  volume: number; // 0..1
  sensitivity: number; // 0.2..2.5
  pov: CameraPOV;
  invertY: boolean;
}

export interface ModalActions {
  onUseItem: (itemId: string) => void;
  onDeleteItem: (itemId: string, quantity: number) => void;
  onUpgradeWeapon: () => void;
  onAcceptQuest: (questId: string) => void;
  onClaimQuest: (questId: string) => void;
  settings: GameSettings;
  onUpdateSettings: (next: Partial<GameSettings>) => void;
  onSwitchPanel: (panel: PanelKind) => void;
}

const MENU_TABS: { id: PanelKind; label: string }[] = [
  { id: 'inventory', label: '🎒 Bag' },
  { id: 'upgrade', label: '🔨 Forge' },
  { id: 'quests', label: '📜 Quests' },
  { id: 'status', label: '🛡️ Stats' },
  { id: 'map', label: '🗺️ Map' },
  { id: 'leaderboard', label: '🏆 Ranks' },
];

export function renderModalContent(
  kind: PanelKind,
  titleEl: HTMLElement,
  bodyEl: HTMLElement,
  player: FullPlayerState,
  leaderboard: LeaderboardEntry[],
  actions: ModalActions,
): void {
  bodyEl.innerHTML = '';

  if (kind !== 'settings') {
    const tabs = document.createElement('div');
    tabs.className = 'modal-tabs';
    for (const t of MENU_TABS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `modal-tab-btn ${t.id === kind ? 'active' : ''}`;
      btn.textContent = t.label;
      btn.addEventListener('click', () => actions.onSwitchPanel(t.id));
      tabs.appendChild(btn);
    }
    bodyEl.appendChild(tabs);
  }

  if (kind === 'inventory') {
    titleEl.textContent = `🎒 Inventory (${player.currency} G)`;
    if (player.inventory.length === 0) {
      bodyEl.innerHTML = '<p>Your bag is empty. Hunt monsters to collect loot and materials!</p>';
      return;
    }
    for (const item of player.inventory) {
      const row = document.createElement('div');
      row.className = 'item-row';
      row.innerHTML = `
        <div>
          <strong>${item.icon} ${item.name}</strong> <span style="color:#94a3b8">x${item.quantity}</span>
          <div style="font-size:11px;color:#94a3b8">${item.description} (${item.rarity})</div>
        </div>
        <div style="display:flex;gap:6px">
          ${item.itemType === 'consumable' ? `<button class="small-btn use-btn">Use</button>` : ''}
          <button class="small-btn danger del-btn">Drop</button>
        </div>
      `;
      row.querySelector('.use-btn')?.addEventListener('click', () => actions.onUseItem(item.itemId));
      row.querySelector('.del-btn')?.addEventListener('click', () => {
        if (window.confirm(`Delete 1x ${item.name}?`)) {
          actions.onDeleteItem(item.itemId, 1);
        }
      });
      bodyEl.appendChild(row);
    }
    return;
  }

  if (kind === 'upgrade') {
    titleEl.textContent = '🔨 Blacksmith Gareth — Weapon Forge';
    const cur = player.weapon;
    const isMax = cur.upgradeLevel >= MAX_WEAPON_UPGRADE;
    const nextTier = isMax ? null : getWeaponUpgradeTier(cur.upgradeLevel + 1);

    const summary = document.createElement('div');
    summary.className = 'quest-card';
    summary.innerHTML = `
      <div>
        <strong style="font-size:15px;color:#fbbf24">⚔️ ${cur.name}</strong>
        <div>Attack Bonus: <strong>+${cur.attackBonus} ATK</strong></div>
        <div>Your Gold: <strong>${player.currency} G</strong></div>
      </div>
    `;
    bodyEl.appendChild(summary);

    if (!nextTier) {
      const maxMsg = document.createElement('p');
      maxMsg.textContent = `Your weapon has reached the maximum +${MAX_WEAPON_UPGRADE} enhancement!`;
      bodyEl.appendChild(maxMsg);
      return;
    }

    const matCount = player.inventory.find((i) => i.itemId === nextTier.materialId)?.quantity ?? 0;
    const canForge =
      player.level >= nextTier.requiredPlayerLevel &&
      player.currency >= nextTier.goldCost &&
      matCount >= nextTier.materialCount;

    const nextCard = document.createElement('div');
    nextCard.className = 'quest-card';
    nextCard.innerHTML = `
      <div>
        <strong>Next Tier: ${cur.weaponType} +${nextTier.level}</strong>
        <div>New Attack: <strong>+${nextTier.attackBonus} ATK</strong> (Success Rate: ${Math.round(nextTier.successRate * 100)}%)</div>
        <div>Required Level: ${nextTier.requiredPlayerLevel} (You: ${player.level})</div>
        <div>Cost: ${nextTier.goldCost} G &amp; ${nextTier.materialCount}x ${nextTier.materialName} (Have: ${matCount})</div>
      </div>
      <button id="forge-btn" class="small-btn gold" ${canForge ? '' : 'disabled'}>Forge +${nextTier.level}</button>
    `;
    nextCard.querySelector('#forge-btn')?.addEventListener('click', () => actions.onUpgradeWeapon());
    bodyEl.appendChild(nextCard);
    return;
  }

  if (kind === 'quests') {
    titleEl.textContent = '📜 Elder Rowan — Quests';
    for (const q of player.quests) {
      const card = document.createElement('div');
      card.className = 'quest-card';
      const accepted = q.progress > 0 || q.completed || q.claimed;
      let btnHtml = '';
      if (q.claimed) {
        btnHtml = '<span style="color:#4ade80;font-weight:700">Claimed</span>';
      } else if (q.completed) {
        btnHtml = `<button class="small-btn gold claim-btn">Claim</button>`;
      } else if (accepted) {
        btnHtml = `<span style="color:#93c5fd">${q.progress}/${q.targetCount}</span>`;
      } else {
        btnHtml = `<button class="small-btn accept-btn">Accept</button>`;
      }

      card.innerHTML = `
        <div>
          <strong>${q.name}</strong> <span style="color:#94a3b8">(Req Lv.${q.requiredLevel})</span>
          <div style="font-size:12px;color:#cbd5e1">${q.description}</div>
          <div style="font-size:11px;color:#fbbf24">Reward: ${q.rewardExp} EXP, ${q.rewardCurrency} G</div>
        </div>
        <div>${btnHtml}</div>
      `;
      card.querySelector('.accept-btn')?.addEventListener('click', () => actions.onAcceptQuest(q.questId));
      card.querySelector('.claim-btn')?.addEventListener('click', () => actions.onClaimQuest(q.questId));
      bodyEl.appendChild(card);
    }
    return;
  }

  if (kind === 'status') {
    titleEl.textContent = '🛡️ Character Status';
    const reqExp = getRequiredExp(player.level);
    bodyEl.innerHTML = `
      <div class="quest-card"><div><strong>Username</strong><div>${player.username}</div></div><div><strong>Level ${player.level}</strong></div></div>
      <div class="quest-card"><div><strong>Health</strong></div><div>${player.hp} / ${player.maxHp}</div></div>
      <div class="quest-card"><div><strong>Experience</strong></div><div>${player.exp} / ${reqExp}</div></div>
      <div class="quest-card"><div><strong>Total Attack</strong></div><div>${player.attack + player.weapon.attackBonus} (${player.attack} Base + ${player.weapon.attackBonus} Weapon)</div></div>
      <div class="quest-card"><div><strong>Defense</strong></div><div>${player.defense}</div></div>
      <div class="quest-card"><div><strong>Weapon</strong></div><div>${player.weapon.name}</div></div>
      <div class="quest-card"><div><strong>Gold</strong></div><div>${player.currency} G</div></div>
    `;
    return;
  }

  if (kind === 'map') {
    titleEl.textContent = '🗺️ World Regions';
    for (const z of WORLD_ZONES) {
      const dist = Math.round(Math.hypot(player.x - z.center.x, player.z - z.center.z));
      const dirX = z.center.x > player.x + 15 ? 'East' : z.center.x < player.x - 15 ? 'West' : '';
      const dirZ = z.center.z > player.z + 15 ? 'South' : z.center.z < player.z - 15 ? 'North' : '';
      const dir = [dirZ, dirX].filter(Boolean).join('-') || 'Here';

      const card = document.createElement('div');
      card.className = 'zone-card';
      card.innerHTML = `
        <div>
          <strong style="color:${z.color}">${z.name}</strong> <span style="color:#94a3b8">(Lv.${z.recommendedLevel}+)</span>
          <div style="font-size:12px;color:#cbd5e1">${z.description}</div>
        </div>
        <div style="text-align:right;font-size:12px;color:#93c5fd">${dist}m<br/>${dir}</div>
      `;
      bodyEl.appendChild(card);
    }
    return;
  }

  if (kind === 'leaderboard') {
    titleEl.textContent = '🏆 Realm Leaderboard';
    if (leaderboard.length === 0) {
      bodyEl.innerHTML = '<p>No players ranked yet.</p>';
      return;
    }
    leaderboard.forEach((entry, idx) => {
      const row = document.createElement('div');
      row.className = 'item-row';
      row.innerHTML = `
        <div>
          <strong>#${idx + 1} ${entry.username}</strong>
          <span style="color:${entry.online ? '#4ade80' : '#64748b'};font-size:11px">● ${entry.online ? 'Online' : 'Offline'}</span>
        </div>
        <div>Lv.${entry.level} | Sword +${entry.weaponLevel}</div>
      `;
      bodyEl.appendChild(row);
    });
    return;
  }

  if (kind === 'settings') {
    titleEl.textContent = '⚙️ Game Settings';
    const s = actions.settings;

    const volRow = document.createElement('div');
    volRow.className = 'settings-row';
    volRow.innerHTML = `
      <label><span>🔊 Sound Volume</span><span id="val-vol">${Math.round(s.volume * 100)}%</span></label>
      <input id="set-vol" type="range" min="0" max="100" value="${Math.round(s.volume * 100)}" />
    `;
    const volInput = volRow.querySelector('#set-vol') as HTMLInputElement;
    volInput.addEventListener('input', () => {
      const v = Number(volInput.value) / 100;
      volRow.querySelector('#val-vol')!.textContent = `${volInput.value}%`;
      actions.onUpdateSettings({ volume: v });
    });
    bodyEl.appendChild(volRow);

    const sensRow = document.createElement('div');
    sensRow.className = 'settings-row';
    sensRow.innerHTML = `
      <label><span>🎯 Camera Sensitivity</span><span id="val-sens">${s.sensitivity.toFixed(1)}x</span></label>
      <input id="set-sens" type="range" min="20" max="250" value="${Math.round(s.sensitivity * 100)}" />
    `;
    const sensInput = sensRow.querySelector('#set-sens') as HTMLInputElement;
    sensInput.addEventListener('input', () => {
      const val = Number(sensInput.value) / 100;
      sensRow.querySelector('#val-sens')!.textContent = `${val.toFixed(1)}x`;
      actions.onUpdateSettings({ sensitivity: val });
    });
    bodyEl.appendChild(sensRow);

    const povRow = document.createElement('div');
    povRow.className = 'settings-row';
    povRow.innerHTML = `
      <label><span>👁️ Camera POV (Key: V)</span></label>
      <div style="display:flex;gap:8px">
        <button id="pov-third" class="small-btn ${s.pov === 'third' ? 'gold' : ''}" type="button">Third-Person</button>
        <button id="pov-first" class="small-btn ${s.pov === 'first' ? 'gold' : ''}" type="button">First-Person</button>
      </div>
    `;
    povRow.querySelector('#pov-third')!.addEventListener('click', () => {
      actions.onUpdateSettings({ pov: 'third' });
      renderModalContent(kind, titleEl, bodyEl, player, leaderboard, actions);
    });
    povRow.querySelector('#pov-first')!.addEventListener('click', () => {
      actions.onUpdateSettings({ pov: 'first' });
      renderModalContent(kind, titleEl, bodyEl, player, leaderboard, actions);
    });
    bodyEl.appendChild(povRow);

    const invRow = document.createElement('div');
    invRow.className = 'settings-row';
    invRow.innerHTML = `
      <label style="margin:0;cursor:pointer">
        <span>↕️ Invert Y-Axis</span>
        <input id="set-invert" type="checkbox" ${s.invertY ? 'checked' : ''} />
      </label>
    `;
    const invInput = invRow.querySelector('#set-invert') as HTMLInputElement;
    invInput.addEventListener('change', () => {
      actions.onUpdateSettings({ invertY: invInput.checked });
    });
    bodyEl.appendChild(invRow);
  }
}
