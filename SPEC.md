# VoxelCraft — Technische Spezifikation (`SPEC.md`)

## 1. Übersicht & Qualitätsregeln

**VoxelCraft** ist eine modulare 3D-Voxel-Sandbox-Engine in TypeScript (strict), Three.js und Vite. Die Spiel-UI ist auf **Deutsch**, während Code-Symbole, Dateinamen und die Debug-Bridge (`window.__GAME__`) auf **Englisch** gehalten werden.

### Verbindliche Architektur- & Qualitätsregeln
1. **Striktes TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noImplicitOverride: true`. Kein `any` im Produktivcode; unsichere Typ-Casts sind verboten.
2. **Headless/Adapter-Trennung:** Sämtliche Kernlogik (`core`, `blocks`, `world`, `lighting`, `meshing`, `physics`, `gameplay`) ist frei von DOM-, Window- und Three.js-Render-Seiteneffekten und direkt in Vitest (Node-Umgebung) testbar.
3. **GC-Minimierung in Hot-Loops:** Chunk-Daten liegen ausschließlich in flachen TypedArrays (`Uint16Array`, `Uint8Array`). Raycaster, Physik, Meshing und Partikel verwenden präallozierte Scratch-Vektoren bzw. wiederverwendbare Buffer.
4. **Ressourcen-Hygiene:** Entladene Chunks und entfernte Entities rufen konsequent `geometry.dispose()` (und ggf. Material-Cleanup) auf, um WebGL-Speicherlecks auszuschließen.
5. **Saubere Modularität:** Kleine, fokussierte Funktionen mit flacher Verschachtelung und eindeutigen Verantwortlichkeiten; keine doppelte Logik.
6. **Sichere Debug-Bridge:** `window.__GAME__` existiert nur in `dev`- oder `test`-Builds (`__ENABLE_DEBUG_BRIDGE__ === true`) und wird in Produktions-Builds entfernt.

---

## 2. Ordnerstruktur

```text
.
├── SPEC.md
├── PROGRESS.md
├── package.json
├── tsconfig.json
├── vite.config.ts
├── eslint.config.js
├── playwright.config.ts
├── index.html
├── src/
│   ├── main.ts                 # Bootstrap & Lebenszyklus
│   ├── core/                   # Konstanten, Vektor-/AABB-Helfer, PRNG, Simplex/Perlin-Noise
│   ├── blocks/                 # Block-IDs, BlockRegistry, Materialgruppen, Tool-Hardness
│   ├── world/                  # SubChunk (16³), ChunkColumn (16x256x16), Biomes, WorldGen, Fluids
│   ├── lighting/               # Dual-Channel BFS Lighting (Sky 0-15 & Block 0-15)
│   ├── meshing/                # Boundary-Culling, Greedy Meshing, AO, Custom Block-Geometrien
│   ├── workers/                # Web Worker + ChunkWorkerPool (+ Sync-Fallback)
│   ├── physics/                # AABB-Kollision, Sliding, Sneak-Clamp, Schwimmen, 3D DDA Raycast
│   ├── gameplay/               # Items, Inventar, Crafting, Ofen, Truhen, Survival, Mobs, Drops
│   ├── render/                 # AtlasGenerator (16x16 px), ChunkShader, Sky/Clouds, Mobs, Partikel
│   ├── audio/                  # Prozedurale Web-Audio-Synthese
│   ├── storage/                # IndexedDB Persistenz + Chunk-Delta-Komprimierung
│   ├── ui/                     # Menüs, HUD, Inventar/Werkbank/Ofen/Truhe, F3-Overlay, Death-Screen
│   ├── engine/                 # GameEngine, InputManager, Settings, WorldController
│   └── debug/                  # window.__GAME__ Debug-Bridge
├── tests/
│   ├── unit/                   # Vitest TDD-Tests (m1..m8)
│   └── e2e/                    # Playwright Headless WebGL Tests + Screenshot-Prüfung
└── test-artifacts/             # Generierte Screenshots (m1/ .. m8/)
```

---

## 3. Block-Registry-Schema (`src/blocks/`)

Jeder Block wird eindeutig über eine numerische `BlockId` (`0..65535`, gespeichert in `Uint16Array`) und einen String-Schlüssel (`BlockKey`) in einer zentralen, unveränderlichen `BlockRegistry` definiert:

```ts
export type RenderBucket = 'air' | 'opaque' | 'cutout' | 'transparent';
export type GeometryKind = 'cube' | 'cross' | 'torch' | 'slab' | 'stairs' | 'door' | 'ladder' | 'fluid';
export type MaterialGroup = 'none' | 'stone' | 'wood' | 'grass_dirt' | 'sand' | 'glass' | 'water' | 'lava' | 'metal' | 'wool' | 'snow' | 'foliage';
export type ToolCategory = 'none' | 'pickaxe' | 'axe' | 'shovel' | 'sword';
export type ToolTier = 0 | 1 | 2 | 3 | 4 | 5; // hand, wood, stone, iron, gold, diamond
export type TintKind = 'none' | 'grass' | 'foliage';

export interface FaceTextureIndices {
  readonly top: number;
  readonly bottom: number;
  readonly north: number;
  readonly south: number;
  readonly east: number;
  readonly west: number;
}

export interface BlockDefinition {
  readonly id: number;
  readonly key: string;
  readonly displayName: string; // Deutscher UI-Name
  readonly renderBucket: RenderBucket;
  readonly geometry: GeometryKind;
  readonly solid: boolean;        // Kollidiert mit Entities
  readonly opaque: boolean;       // Verdeckt Nachbar-Faces & blockiert Licht vollständig
  readonly lightAttenuation: number; // 0..15 (z. B. Luft=1, Blätter/Wasser=2, Opaque=15)
  readonly lightEmission: number;    // 0..15 (z. B. Lava=15, Fackel=14, Ofen brennend=13)
  readonly hardness: number;         // -1 = unzerstörbar (Grundgestein), 0 = sofort (Blumen/Fackeln)
  readonly preferredTool: ToolCategory;
  readonly minToolTier: ToolTier;
  readonly materialGroup: MaterialGroup;
  readonly tint: TintKind;
  readonly replaceable: boolean;     // z. B. Luft, Wasser, hohes Gras
  readonly climbable: boolean;       // Leiter
  readonly interactive: boolean;     // Werkbank, Ofen, Truhe, Tür
  readonly faces: FaceTextureIndices;
  readonly dropItemKey: string | null;
  readonly dropCount: number;
}
```

### Atlas-Layout
- Prozedural generierter `256 × 256` Pixel `<canvas>`-Atlas (`16 × 16` Kacheln à `16 × 16` px = 256 Textur-Slots).
- `THREE.NearestFilter` für `minFilter` & `magFilter`, `generateMipmaps = false`.
- Fragment-Shader nutzt `fract(vTileCoord)` mit `uvInset` (`0.002` innerhalb der Tile-Koordinaten), sodass Greedy-Meshing-Quads beliebig groß sein können, ohne zu strecken oder in Nachbar-Tiles auszudifferenzieren (Bleeding-Fix).

---

## 4. Datenformate

### 4.1 Chunks & Sub-Chunks (`16 × 256 × 16`)
- Konstanten: `CHUNK_SIZE = 16`, `SUBCHUNK_HEIGHT = 16`, `SUBCHUNK_COUNT = 16`, `WORLD_HEIGHT = 256`, `SEA_LEVEL = 62`.
- Lokaler Voxel-Index im Sub-Chunk (`0..4095`):
  `idx = (y << 8) | (z << 4) | x` mit `x, y, z ∈ [0, 15]`.
- Pro Sub-Chunk:
  - `blocks: Uint16Array(4096)` — Block-ID
  - `meta: Uint8Array(4096)` — 8-Bit Metadaten (Ausrichtung, Tür-Status, Fackel-Halterung, Flüssigkeitslevel `0..8`)
  - `light: Uint8Array(4096)` — gepackte Nibble-Beleuchtung: `(skyLight << 4) | (blockLight & 0x0f)`
  - `nonAirCount: number` — Zähler nicht-leerer Blöcke
  - `dirtyMask: number` — Flag für Re-Meshing
- Pro Chunk-Säule `(cx, cz)`:
  - `subChunks: SubChunk[16]`
  - `heightMap: Uint8Array(256)` — höchste opake Y-Koordinate pro `(x, z)`
  - `biomeMap: Uint8Array(256)` — Biom-ID pro `(x, z)`

### 4.2 Items, Inventar, Crafting & Kachel-Entities
```ts
export interface ItemStack {
  readonly itemId: string;
  count: number;
  durability?: number;
  maxDurability?: number;
}

export interface InventorySnapshot {
  hotbar: (ItemStack | null)[];  // Länge 9
  main: (ItemStack | null)[];    // Länge 27
  armor: (ItemStack | null)[];   // Länge 4 (Kopf, Brust, Beine, Füße)
  selectedHotbarIndex: number;   // 0..8
}

export interface FurnaceTileData {
  key: string; // "x,y,z"
  input: ItemStack | null;
  fuel: ItemStack | null;
  output: ItemStack | null;
  burnTime: number;
  burnDuration: number;
  cookTime: number;
  cookDuration: number;
}

export interface ChestTileData {
  key: string; // "x,y,z"
  slots: (ItemStack | null)[]; // Länge 27
}
```
- **Crafting-Rezepte:**
  - `ShapedRecipe`: `pattern: string[]` (z. B. `['###', ' | ', ' | ']`), `key: Record<string, string>`, `result: { itemId: string; count: number }` — automatisch verschiebbar im `2×2`- und `3×3`-Grid.
  - `ShapelessRecipe`: `ingredients: string[]`, `result: { itemId: string; count: number }`.

### 4.3 Savegame-Format (IndexedDB: Datenbank `voxelcraft_db`)
- **Object Store `worlds`**:
  - `id: string`, `name: string`, `seed: number`, `gameMode: 'survival' | 'creative'`, `keepInventory: boolean`, `worldTime: number`, `createdAt: number`, `lastPlayedAt: number`.
  - `player`: `{ position: [number, number, number], yaw: number, pitch: number, health: number, hunger: number, saturation: number, oxygen: number, inventory: InventorySnapshot }`.
  - `furnaces: FurnaceTileData[]`, `chests: ChestTileData[]`, `droppedItems: DroppedItemData[]`.
- **Object Store `chunkDeltas`**:
  - Schlüssel: `${worldId}:${cx},${cz}`.
  - Speichert **nur Abweichungen** vom deterministisch reproduzierbaren Worldgen-Seed als flache komprimierte Delta-Einträge (`indices: Uint32Array`, `blocks: Uint16Array`, `meta: Uint8Array`) — extrem kompakt und schnell beim Auto-Save.

---

## 5. Debug-Bridge (`window.__GAME__`)

Nur aktiv im Dev/Test-Modus (`__ENABLE_DEBUG_BRIDGE__ === true`):

- **Auslesen:**
  - `getMode()` / `getScreen()`
  - `getPlayerState()` (`position`, `velocity`, `yaw`, `pitch`, `onGround`, `inWater`, `isFlying`, `isSneaking`, `health`, `hunger`, `oxygen`, `gameMode`)
  - `getWorldTime()` (`ticks`, `dayCount`, `phase`)
  - `getInventory()` (Hotbar, Main, Armor, Held Item)
  - `getFps()` & `getPerfStats()` (`fps`, `frameTimeMs`, `loadedChunks`, `meshTriangles`, `drawCalls`, `jsHeapMB`)
  - `getLoadedChunks()` (`Array<{ cx: number; cz: number; meshed: boolean }>`)
  - `getBlockAt(x, y, z)`, `getMetaAt(x, y, z)`, `getLightAt(x, y, z)`, `getBiomeAt(x, z)`
  - `getTargetBlock()`, `getMobs()`, `getDroppedItems()`
- **Deterministische Steuerung (für E2E-Tests):**
  - `startNewWorld(options)`, `loadWorld(id)`
  - `teleport(x, y, z)`, `setLook(yaw, pitch)`, `setTime(ticks)`
  - `setBlock(x, y, z, blockKey, meta?)`, `giveItem(itemId, count)`
  - `setGameMode(mode)`, `spawnMob(type, x, y, z)`
  - `stepSimulation(dtSeconds)` / `waitForChunks()`

---

## 6. Teststrategie

1. **TDD Unit-Tests (`pnpm vitest run`):**
   - Für jeden Meilenstein werden zuerst reine Logik-Tests geschrieben (z. B. Chunk-Sub-Indizes, Greedy-Meshing & Nachbar-Culling, deterministische Noise/Biome, AABB/Sneak/DDA, Licht-BFS & Removal-Queue, Crafting/Ofen, Mob-KI/Fallschaden/Explosion, Fluid-Reaktion, Delta-Komprimierung).
2. **Statische Qualitätssicherung:**
   - `pnpm tsc --noEmit`
   - `pnpm lint`
   - `pnpm build`
3. **E2E WebGL-Tests (`pnpm exec playwright test`):**
   - Startet Vite im Test-Modus gegen Headless Chromium mit `--use-gl=angle --use-angle=swiftshader`.
   - Testet reale Spielabläufe (Menü, Bewegung, Blockabbau/-platzierung, Tag/Nacht/Fackel, Inventar/Crafting, Mobs, Flüssigkeiten, Save/Reload).
   - Speichert Screenshots pro Meilenstein in `test-artifacts/mX/`, die anschließend visuell geprüft werden.
