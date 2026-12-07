import * as THREE from 'three';

export class FloatingTextManager {
  private container: HTMLElement;

  constructor() {
    const el = document.getElementById('floating-numbers');
    if (!el) throw new Error('Missing #floating-numbers container');
    this.container = el;
  }

  spawn(
    worldPos: THREE.Vector3,
    camera: THREE.Camera,
    text: string,
    variant: 'normal' | 'crit' | 'player-hit' | 'heal' = 'normal',
  ): void {
    const projected = worldPos.clone().project(camera);
    if (projected.z > 1) return;

    const x = (projected.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projected.y * 0.5 + 0.5) * window.innerHeight;

    const div = document.createElement('div');
    div.className = `floating-num ${variant}`;
    div.textContent = text;
    div.style.left = `${x + (Math.random() - 0.5) * 24}px`;
    div.style.top = `${y}px`;

    this.container.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, 950);
  }
}
