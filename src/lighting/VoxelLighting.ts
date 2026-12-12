import { getBlockDef } from '../blocks/BlockRegistry';
import { CHUNK_SIZE, WORLD_HEIGHT } from '../core/constants';
import type { WorldStore } from '../world/WorldStore';

const DIRS: readonly (readonly [number, number, number])[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

// Flat BFS queues [wx, wy, wz, val, ...] to avoid per-node object allocations
const addQueue: number[] = [];
const remQueue: number[] = [];

function hasLoadedBlock(store: WorldStore, wx: number, wy: number, wz: number): boolean {
  if (wy < 0 || wy >= WORLD_HEIGHT) return false;
  return store.hasChunk(Math.floor(wx / CHUNK_SIZE), Math.floor(wz / CHUNK_SIZE));
}

function drainBlockAddQueue(store: WorldStore): void {
  let head = 0;
  while (head < addQueue.length) {
    const x = addQueue[head++] ?? 0;
    const y = addQueue[head++] ?? 0;
    const z = addQueue[head++] ?? 0;
    const val = store.getBlockLight(x, y, z);
    if (val <= 1) continue;

    for (let d = 0; d < 6; d++) {
      const dir = DIRS[d];
      if (!dir) continue;
      const nx = x + dir[0];
      const ny = y + dir[1];
      const nz = z + dir[2];
      if (!hasLoadedBlock(store, nx, ny, nz)) continue;

      const nDef = getBlockDef(store.getBlock(nx, ny, nz));
      if (nDef.opaque) continue;

      const atten = Math.max(1, nDef.lightAttenuation);
      const nextVal = val - atten;
      if (nextVal > store.getBlockLight(nx, ny, nz)) {
        store.setBlockLight(nx, ny, nz, nextVal);
        addQueue.push(nx, ny, nz);
      }
    }
  }
  addQueue.length = 0;
}

function drainSkyAddQueue(store: WorldStore): void {
  let head = 0;
  while (head < addQueue.length) {
    const x = addQueue[head++] ?? 0;
    const y = addQueue[head++] ?? 0;
    const z = addQueue[head++] ?? 0;
    const val = store.getSkyLight(x, y, z);
    if (val <= 1) continue;

    for (let d = 0; d < 6; d++) {
      const dir = DIRS[d];
      if (!dir) continue;
      const nx = x + dir[0];
      const ny = y + dir[1];
      const nz = z + dir[2];
      if (!hasLoadedBlock(store, nx, ny, nz)) continue;

      const nDef = getBlockDef(store.getBlock(nx, ny, nz));
      if (nDef.opaque) continue;

      // Sunlight travelling straight down through air keeps full intensity 15
      const atten = dir[1] === -1 && val === 15 && nDef.lightAttenuation <= 1
        ? 0
        : Math.max(1, nDef.lightAttenuation);
      const nextVal = val - atten;
      if (nextVal > store.getSkyLight(nx, ny, nz)) {
        store.setSkyLight(nx, ny, nz, nextVal);
        addQueue.push(nx, ny, nz);
      }
    }
  }
  addQueue.length = 0;
}

export function recomputeInitialColumnLight(store: WorldStore, cx: number, cz: number): void {
  const chunk = store.getChunk(cx, cz);
  if (!chunk) return;

  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  // Clear existing chunk light nibbles
  for (const sub of chunk.subChunks) {
    sub.light.fill(0);
  }

  // 1. Seed vertical sky light & collect block light emitters
  addQueue.length = 0;
  const blockEmitters: number[] = [];

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    const wz = baseZ + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = baseX + lx;
      let sky = 15;
      let hitOpaque = false;

      for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
        const id = chunk.getBlock(lx, y, lz);
        const def = getBlockDef(id);

        if (def.lightEmission > 0) {
          chunk.setBlockLight(lx, y, lz, def.lightEmission);
          blockEmitters.push(wx, y, wz);
        }

        if (!hitOpaque) {
          if (def.opaque) {
            hitOpaque = true;
            sky = 0;
          } else {
            if (def.lightAttenuation > 1) {
              sky = Math.max(0, sky - (def.lightAttenuation - 1));
            }
            chunk.setSkyLight(lx, y, lz, sky);
          }
        }
      }
    }
  }

  // 2. Seed skyLight BFS near chunk overhangs / neighbor chunk borders
  let rawMaxH = 0;
  for (let i = 0; i < chunk.heightMap.length; i++) {
    const h = chunk.heightMap[i] ?? 0;
    if (h > rawMaxH) rawMaxH = h;
  }
  const maxHeight = Math.min(WORLD_HEIGHT - 1, rawMaxH + 8);
  for (let y = 0; y <= maxHeight; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wz = baseZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const sky = chunk.getSkyLight(lx, y, lz);
        if (sky > 1) {
          // Only enqueue if adjacent cell is darker (avoids pushing open sky)
          if (
            (lx > 0 && chunk.getSkyLight(lx - 1, y, lz) < sky - 1) ||
            (lx < 15 && chunk.getSkyLight(lx + 1, y, lz) < sky - 1) ||
            (lz > 0 && chunk.getSkyLight(lx, y, lz - 1) < sky - 1) ||
            (lz < 15 && chunk.getSkyLight(lx, y, lz + 1) < sky - 1) ||
            lx === 0 ||
            lx === 15 ||
            lz === 0 ||
            lz === 15
          ) {
            addQueue.push(wx, y, wz);
          }
        }
      }
    }
  }
  // Pull neighbor border sky light into newly loaded chunk
  for (let y = 0; y <= maxHeight; y++) {
    for (let i = 0; i < CHUNK_SIZE; i++) {
      const borderCoords: readonly [number, number][] = [
        [baseX - 1, baseZ + i],
        [baseX + CHUNK_SIZE, baseZ + i],
        [baseX + i, baseZ - 1],
        [baseX + i, baseZ + CHUNK_SIZE],
      ];
      for (const [bx, bz] of borderCoords) {
        if (hasLoadedBlock(store, bx, y, bz) && store.getSkyLight(bx, y, bz) > 1) {
          addQueue.push(bx, y, bz);
        }
      }
    }
  }
  drainSkyAddQueue(store);

  // 3. Propagate blockLight emitters
  for (let i = 0; i < blockEmitters.length; i += 3) {
    addQueue.push(blockEmitters[i] ?? 0, blockEmitters[i + 1] ?? 0, blockEmitters[i + 2] ?? 0);
  }
  drainBlockAddQueue(store);
  chunk.dirtyMask = 0xffff;
}

export function updateLightOnBlockChange(
  store: WorldStore,
  wx: number,
  wy: number,
  wz: number,
  prevBlockId: number,
  nextBlockId: number,
): void {
  const prevDef = getBlockDef(prevBlockId);
  const nextDef = getBlockDef(nextBlockId);

  // --- Channel 1: BlockLight ---
  const oldBlockLight = store.getBlockLight(wx, wy, wz);
  addQueue.length = 0;
  remQueue.length = 0;

  if (oldBlockLight > 0 && (prevDef.lightEmission > 0 || nextDef.opaque)) {
    store.setBlockLight(wx, wy, wz, 0);
    remQueue.push(wx, wy, wz, oldBlockLight);

    let rHead = 0;
    while (rHead < remQueue.length) {
      const x = remQueue[rHead++] ?? 0;
      const y = remQueue[rHead++] ?? 0;
      const z = remQueue[rHead++] ?? 0;
      const val = remQueue[rHead++] ?? 0;

      for (let d = 0; d < 6; d++) {
        const dir = DIRS[d];
        if (!dir) continue;
        const nx = x + dir[0];
        const ny = y + dir[1];
        const nz = z + dir[2];
        if (!hasLoadedBlock(store, nx, ny, nz)) continue;

        const nVal = store.getBlockLight(nx, ny, nz);
        if (nVal !== 0 && nVal < val) {
          store.setBlockLight(nx, ny, nz, 0);
          remQueue.push(nx, ny, nz, nVal);
          const nDef = getBlockDef(store.getBlock(nx, ny, nz));
          if (nDef.lightEmission > 0) {
            store.setBlockLight(nx, ny, nz, nDef.lightEmission);
            addQueue.push(nx, ny, nz);
          }
        } else if (nVal >= val) {
          addQueue.push(nx, ny, nz);
        }
      }
    }
    remQueue.length = 0;
  }

  if (nextDef.lightEmission > 0) {
    store.setBlockLight(wx, wy, wz, nextDef.lightEmission);
    addQueue.push(wx, wy, wz);
  } else if (!nextDef.opaque) {
    for (let d = 0; d < 6; d++) {
      const dir = DIRS[d];
      if (!dir) continue;
      const nx = wx + dir[0];
      const ny = wy + dir[1];
      const nz = wz + dir[2];
      if (hasLoadedBlock(store, nx, ny, nz) && store.getBlockLight(nx, ny, nz) > 1) {
        addQueue.push(nx, ny, nz);
      }
    }
  }
  drainBlockAddQueue(store);

  // --- Channel 2: SkyLight ---
  const oldSkyLight = store.getSkyLight(wx, wy, wz);
  addQueue.length = 0;
  remQueue.length = 0;

  if (nextDef.opaque && oldSkyLight > 0) {
    store.setSkyLight(wx, wy, wz, 0);
    remQueue.push(wx, wy, wz, oldSkyLight);

    let rHead = 0;
    while (rHead < remQueue.length) {
      const x = remQueue[rHead++] ?? 0;
      const y = remQueue[rHead++] ?? 0;
      const z = remQueue[rHead++] ?? 0;
      const val = remQueue[rHead++] ?? 0;

      for (let d = 0; d < 6; d++) {
        const dir = DIRS[d];
        if (!dir) continue;
        const nx = x + dir[0];
        const ny = y + dir[1];
        const nz = z + dir[2];
        if (!hasLoadedBlock(store, nx, ny, nz)) continue;

        const nVal = store.getSkyLight(nx, ny, nz);
        const downSunBeam = dir[1] === -1 && val === 15 && nVal === 15;
        if (nVal !== 0 && (nVal < val || downSunBeam)) {
          store.setSkyLight(nx, ny, nz, 0);
          remQueue.push(nx, ny, nz, nVal);
        } else if (nVal >= val) {
          addQueue.push(nx, ny, nz);
        }
      }
    }
    remQueue.length = 0;
    drainSkyAddQueue(store);
  } else if (!nextDef.opaque) {
    // Check if direct sunlight beam enters from above
    const aboveSky = wy + 1 >= WORLD_HEIGHT ? 15 : store.getSkyLight(wx, wy + 1, wz);
    if (aboveSky === 15 && nextDef.lightAttenuation <= 1) {
      for (let scanY = wy; scanY >= 0; scanY--) {
        const sDef = getBlockDef(store.getBlock(wx, scanY, wz));
        if (sDef.opaque) break;
        if (sDef.lightAttenuation > 1) break;
        store.setSkyLight(wx, scanY, wz, 15);
        addQueue.push(wx, scanY, wz);
      }
    }
    for (let d = 0; d < 6; d++) {
      const dir = DIRS[d];
      if (!dir) continue;
      const nx = wx + dir[0];
      const ny = wy + dir[1];
      const nz = wz + dir[2];
      if (hasLoadedBlock(store, nx, ny, nz) && store.getSkyLight(nx, ny, nz) > 1) {
        addQueue.push(nx, ny, nz);
      }
    }
    drainSkyAddQueue(store);
  }
}
