import { CHARACTER_PRESETS, type CharacterPresetId } from '@fantasy-realms/shared';
import { NetworkClient } from './networking/networkClient';
import { GameEngine } from './game/gameEngine';

const net = new NetworkClient();
const authOverlay = document.getElementById('auth-overlay')!;
const hud = document.getElementById('hud')!;
const authForm = document.getElementById('auth-form') as HTMLFormElement;
const authError = document.getElementById('auth-error')!;
const authSubmit = document.getElementById('auth-submit') as HTMLButtonElement;
const presetGrid = document.getElementById('preset-grid')!;
const tunicInput = document.getElementById('color-tunic') as HTMLInputElement;
const hairInput = document.getElementById('color-hair') as HTMLInputElement;
const skinInput = document.getElementById('color-skin') as HTMLInputElement;

let selectedPresetId: CharacterPresetId = CHARACTER_PRESETS[0].id;

function renderPresets() {
  presetGrid.innerHTML = '';
  for (const preset of CHARACTER_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-card ${preset.id === selectedPresetId ? 'active' : ''}`;
    btn.innerHTML = `<span class="preset-icon">${preset.icon}</span><span>${preset.name.split(' ')[1] || preset.name}</span>`;
    btn.title = `${preset.name} — ${preset.title}`;
    btn.addEventListener('click', () => {
      selectedPresetId = preset.id;
      tunicInput.value = preset.appearance.tunicColor;
      hairInput.value = preset.appearance.hairColor;
      skinInput.value = preset.appearance.skinColor;
      renderPresets();
    });
    presetGrid.appendChild(btn);
  }
}

renderPresets();

function startWorldConnection() {
  const engine = new GameEngine(net);
  const socket = net.connectSocket(
    (ms) => {
      document.getElementById('hud-ping')!.textContent = `${ms} ms`;
    },
    (online) => {
      const dot = document.getElementById('hud-conn-dot')!;
      const txt = document.getElementById('hud-conn-text')!;
      dot.classList.toggle('online', online);
      txt.textContent = online ? 'Connected' : 'Reconnecting...';
    },
  );

  socket.once('world:init', (initData) => {
    authOverlay.classList.add('hidden');
    hud.classList.remove('hidden');
    engine.start(initData);
  });

  socket.on('connect_error', (err) => {
    authError.textContent = `Connection failed: ${err.message}`;
    authOverlay.classList.remove('hidden');
    hud.classList.add('hidden');
  });
}

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.textContent = '';
  const username = (document.getElementById('auth-username') as HTMLInputElement).value.trim();

  authSubmit.disabled = true;
  try {
    await net.enterWorld(username, {
      presetId: selectedPresetId,
      tunicColor: tunicInput.value,
      hairColor: hairInput.value,
      skinColor: skinInput.value,
    });
    startWorldConnection();
  } catch (err) {
    authError.textContent = err instanceof Error ? err.message : 'Failed to enter world.';
  } finally {
    authSubmit.disabled = false;
  }
});
