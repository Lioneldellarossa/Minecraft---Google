# VoxelCraft — Fortschritts-Checkliste (`PROGRESS.md`)

## Phase 0: Planung & Fundament
- [x] `SPEC.md` mit Architektur, Schemata und Teststrategie erstellt
- [x] `PROGRESS.md` angelegt
- [x] Projekt-Setup (`pnpm`, Vite, TypeScript strict, Three.js, Vitest, ESLint, Playwright SwiftShader WebGL)
- [x] Debug-Bridge `window.__GAME__` (Dev/Test-only) implementiert und Rauchtest-Build bestanden

## M1: Voxel-Engine, Chunk-System & Meshing
- [x] Unit-Tests (SubChunk-Arrays, BlockRegistry >=30 Blöcke, Boundary-Culling, Greedy Meshing, Transparent-Bucket)
- [x] Flache TypedArrays (`Uint16Array`/`Uint8Array`) pro 16×16×16 Sub-Chunk
- [x] Dynamisches Chunk-Loading/-Unloading rund um den Spieler (Standard Render Distance 8)
- [x] Web Worker Pool für asynchrones Chunk-Meshing & Weltgenerierung
- [x] Greedy Meshing + Cross-Chunk Neighbor-Culling + separates Transparent-Mesh
- [x] Prozeduraler 16×16 Texture-Atlas (NearestFilter, UV-Inset, >=30 Blöcke)
- [x] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m1/`) geprüft

## M2: Prozedurale Weltgenerierung & Biome
- [x] Unit-Tests (deterministische Noise, Biome, Höhlen, Erze, Bäume über Chunk-Grenzen)
- [x] Multi-Octave Simplex/Perlin Noise + Continentalness/Erosion/Temperature/Humidity
- [x] >=6 Biome (Ocean, Beach, Plains, Forest, Birch Forest, Desert, Mountains, Snowy Taiga) mit Biom-Tinting
- [x] 3D-Höhlen (Cheese/Spaghetti), Erzadern nach Tiefe, Grundgestein, Meereshöhe, Bäume, Kakteen & Vegetation
- [x] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m2/`) geprüft

## M3: Spieler-Physik, Steuerung & Block-Interaktion
- [x] Unit-Tests (AABB-Kollision X/Y/Z, Sneak-Edge-Clamp, Wasserphysik, 3D DDA Raycast, Abbau/Platzieren)
- [x] First-Person-Kamera mit Pointer Lock, Sensitivität & FOV (inkl. Sprint-FOV-Kick)
- [x] Physik: Schwerkraft, Springen, Sprinten, Schleichen, Schwimmen/Tauchen, Survival & Creative (Doppelleertaste Fliegen)
- [x] 3D-DDA-Raycast (5 Blöcke) + Wireframe Selection Box + Riss-Fortschritts-Animation & Partikel
- [x] Platzieren mit Self-Collision-Prüfung & Funktionsblock-Interaktion
- [x] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m3/`) geprüft

## M4: Beleuchtung, Atmosphäre & Audio
- [ ] Unit-Tests (BFS SkyLight & BlockLight, dynamische Removal/Add-Updates, Per-Vertex AO, Tag/Nacht-Kurven)
- [ ] Zweikanal-Voxel-Beleuchtung per BFS (Sky 0–15 + Block 0–15) inkl. dynamischem Update
- [ ] Per-Vertex Ambient Occlusion
- [ ] Tag-/Nacht-Zyklus (Sonne, Mond, Sterne, Himmels-/Nebelfarbe, 3D-Wolken)
- [ ] Prozedurale Web-Audio-Sound-Engine (Materialgruppen, UI, Schaden, Aufsammeln)
- [ ] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m4/`) geprüft

## M5: Inventar, Werkzeuge, Crafting & Schmelzen
- [ ] Unit-Tests (Inventar-Slots, Stack/Split/Shift-Transfer, 2x2 & 3x3 Rezepte, Tool-Tiers/Haltbarkeit, Ofen, Drops)
- [ ] 9er-Hotbar + 27er-Inventar + 4 Rüstungsslots + 2×2-Crafting inkl. Drag&Drop, Rechts-Halbieren, Shift-Klick
- [ ] Werkbank (3×3) & Rezept-Registry (Werkzeuge/Schwerter/Rüstung Holz–Diamant, Türen, Leitern, Treppen/Stufen, Brot)
- [ ] Werkzeug-Effizienz, Abbau-Stufen & Haltbarkeitsbalken
- [ ] Ofen (Brennstoff + Eingang -> Ausgang, Hintergrund-Simulation)
- [ ] Gedroppte 3D-Items (Rotation/Schweben, Physik, Magnet-Aufnahme)
- [ ] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m5/`) geprüft

## M6: Survival-Systeme & Mobs
- [ ] Unit-Tests (Leben, Hunger, Sauerstoff, Fallschaden, Regeneration, Mob-KI, Explosion, Tageslicht-Brand)
- [ ] Leben (10 Herzen), Hunger (10 Keulen), Sauerstoff, Fallschaden, Ertrinken, Essen, Tod/Respawn (Drop/KeepInventory)
- [ ] Passiv-Mobs (Schaf, Schwein, Kuh) & Feind-Mobs (Zombie brennt bei Tag, Skelett mit Pfeilen, Creeper mit Explosion)
- [ ] Voxel-Gliedmaßen mit Laufanimation, KI, Hindernis-Sprung, Knockback, Rot-Flash & Despawn
- [ ] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m6/`) geprüft

## M7: Erweiterte Welt-Mechaniken
- [ ] Unit-Tests (Truhen-Speicher, Türen, Leitern, Fackel-Halterung, Wasser/Lava-Ausbreitung & Obsidian/Bruchstein)
- [ ] Funktionierende Truhen (27 Slots persistent), öffenbare Türen, kletterbare Leitern, Boden-/Wand-Fackeln
- [ ] Flüssigkeits-Ausbreitung (Wasser 7 / Lava 3 Blöcke, Wasser + Lava = Bruchstein/Obsidian)
- [ ] Partikelsystem (Bruchsplitter, Fackelrauch/-flamme, Wasserspritzer, Explosionen)
- [ ] `tsc --noEmit`, `lint`, `vitest run`, `build` & Playwright E2E inkl. Screenshots (`test-artifacts/m7/`) geprüft

## M8: Persistenz, Menüs, Einstellungen & Audit
- [ ] Unit-Tests (Chunk-Delta-Komprimierung, Savegame-Serialisierung, F3-Metriken)
- [ ] Hauptmenü (Welt erstellen Name/Seed/Modus, Welten laden & löschen)
- [ ] IndexedDB Auto- & Manuell-Speichern (komprimierte Deltas, Spieler, Inventar, Truhen, Öfen, Zeit, Seed)
- [ ] Pausenmenü & Einstellungen (Render Distance, FOV, Maus-Sensitivität, Lautstärke, Grafik-Optionen)
- [ ] F3-Debug-Overlay (FPS, Frame-Time, XYZ, Chunk, Biom, Blickrichtung, Lichtlevel, Chunks/Dreiecke)
- [ ] Abschluss-Audit (60 FPS Profiling @ RD 8, Memory-Leak-Prüfung, vollständige Unit- & E2E-Testsuite)
