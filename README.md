# Fantasy Realms Online

A complete, playable **3D Multiplayer Fantasy MMORPG** built with **Three.js**, **TypeScript**, **Express.js**, **Socket.IO**, **Prisma ORM**, and **SQLite**.

## Features

- **Server-Authoritative Multiplayer**: Real-time player synchronization, movement validation, server-side combat calculations, monster AI, loot drops, and automatic reconnection.
- **Persistent SQLite Database (Prisma)**: Secure `bcryptjs` password hashing, JWT authentication, persistent player stats, weapon upgrades, inventory, and quests.
- **3D Low-Poly Fantasy World**: Greenfield Village (Safe Zone), Whispering Forest, Goblin Valley, Ancient Ruins, Dark Mountain, and Dragon Territory with instanced trees/rocks and NPCs (**Blacksmith Gareth** & **Elder Rowan**).
- **7 Monster Types & AI**: Green Slime, Forest Goblin, Dark Wolf, Stone Golem, Forest Beast, Ancient Guardian, and Ignis Wyrm (World Boss) with idle, patrol, aggro, chase, attack, death, and respawn loops.
- **Weapon Upgrade System (+0 to +10)**: Forge your Basic Sword from `+0` (`18 ATK`) through `+10` (`140 ATK`) using Gold and dropped Upgrade Stones / Dragon Scales.
- **Responsive Desktop & Mobile Controls**: WASD/Arrows + mouse camera orbit + Space/1/Shift/H/E hotkeys, plus touch virtual joystick and action buttons.

## Prerequisites

- **Node.js** 20+ and **npm** 10+

## Installation & Setup

```bash
cd fantasy-realms
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```

## Running Locally

Start both the backend (`http://localhost:3001`) and frontend (`http://localhost:3000`):

```bash
npm run dev
```

Open your browser to `http://localhost:3000`.

## LAN Multiplayer Setup

1. Ensure the server and client are running via `npm run dev` (both bind to `0.0.0.0` by default).
2. Check the server terminal output for your host machine's local IPv4 address (e.g. `http://192.168.1.10:3001`).
3. On other devices on the same Wi-Fi/LAN, open `http://<YOUR_IPV4>:3000` (e.g. `http://192.168.1.10:3000`). The client automatically connects Socket.IO and REST API calls to `<window.location.hostname>:3001`.
4. **Windows Firewall**: If LAN devices cannot connect, allow inbound TCP ports `3000` and `3001` in Windows Defender Firewall.

## Controls

- **Move**: `W A S D` / Arrow Keys or bottom-left Virtual Joystick
- **Camera**: Drag mouse/touch to orbit, Scroll wheel to zoom
- **Attack**: `Space` or Sword button (click a monster to target it)
- **Cleave Skill**: `1` or Skill button
- **Dodge**: `Shift` or Dodge button
- **Heal Potion**: `H` or Heal button
- **Talk to NPC**: `E` or Talk button near Blacksmith Gareth / Elder Rowan
- **Menus**: `I` Bag, `U` Forge, `Q` Quests, `C` Stats, `M` Map, `L` Leaderboard, `Enter` Chat

## Testing

Run the automated backend integration test suite:

```bash
npm test
```

Run TypeScript typechecking and production builds across all workspaces:

```bash
npm run typecheck
npm run build
```

## Troubleshooting

- **Prisma Client errors**: Run `npm run db:generate` and `npm run db:migrate`.
- **Port 3000 or 3001 already in use**: Stop any existing Node processes or update `PORT` in `.env`.
- **LAN player can't connect**: Verify both devices are on the same network and TCP ports `3000` and `3001` are allowed through your firewall.
