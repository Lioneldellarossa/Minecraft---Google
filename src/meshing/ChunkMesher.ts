import {
  BlockIds,
  getBlockDef,
  isOpaqueBlock,
  TileIds,
  type BlockDefinition,
  type TintKind,
} from '../blocks/BlockRegistry';
import { CHUNK_SIZE, SUBCHUNK_HEIGHT, WORLD_HEIGHT } from '../core/constants';
import { computeTileUvOrigin } from '../render/AtlasGenerator';
import { getBiomeTint } from '../world/Biomes';
import type { ChunkColumn } from '../world/ChunkColumn';

export interface ChunkNeighborhood {
  readonly center: ChunkColumn;
  readonly nx?: ChunkColumn | undefined; // cx - 1
  readonly px?: ChunkColumn | undefined; // cx + 1
  readonly nz?: ChunkColumn | undefined; // cz - 1
  readonly pz?: ChunkColumn | undefined; // cz + 1
}

export interface MeshBucketData {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly tileOrigins: Float32Array;
  readonly colors: Float32Array;
  readonly lights: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
}

export interface SubChunkMeshData {
  readonly cx: number;
  readonly cz: number;
  readonly sy: number;
  readonly opaque: MeshBucketData;
  readonly cutout: MeshBucketData;
  readonly transparent: MeshBucketData;
}

export type BiomeTintResolver = (biomeId: number, tint: TintKind) => readonly [number, number, number];

export const defaultTintResolver: BiomeTintResolver = getBiomeTint;
const WHITE_TINT: readonly [number, number, number] = [1, 1, 1];

const AO_CURVE: readonly [number, number, number, number] = [0.48, 0.68, 0.85, 1.0];

// Face indices: 0=+Y, 1=-Y, 2=+X, 3=-X, 4=+Z, 5=-Z
const FACE_SHADE: readonly number[] = [1.0, 0.56, 0.76, 0.76, 0.86, 0.86];
const FACE_NORMALS: readonly (readonly [number, number, number])[] = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];

class DynamicMeshBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private tileOrigins: number[] = [];
  private colors: number[] = [];
  private lights: number[] = [];
  private indices: number[] = [];
  private vertexCount = 0;

  public addQuad(
    v0: readonly [number, number, number],
    v1: readonly [number, number, number],
    v2: readonly [number, number, number],
    v3: readonly [number, number, number],
    normal: readonly [number, number, number],
    uMax: number,
    vMax: number,
    tileId: number,
    c0: readonly [number, number, number],
    c1: readonly [number, number, number],
    c2: readonly [number, number, number],
    c3: readonly [number, number, number],
    skyLight: number,
    blockLight: number,
    flipDiag = false,
  ): void {
    const base = this.vertexCount;
    const origin = computeTileUvOrigin(tileId);
    const sNorm = skyLight / 15;
    const bNorm = blockLight / 15;

    const verts = [v0, v1, v2, v3];
    const cols = [c0, c1, c2, c3];
    const quadUvs: readonly (readonly [number, number])[] = [
      [0, 0],
      [uMax, 0],
      [uMax, vMax],
      [0, vMax],
    ];

    for (let i = 0; i < 4; i++) {
      const p = verts[i];
      const col = cols[i];
      const qUv = quadUvs[i];
      if (!p || !col || !qUv) continue;
      this.positions.push(p[0], p[1], p[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.uvs.push(qUv[0], qUv[1]);
      this.tileOrigins.push(origin.u, origin.v);
      this.colors.push(col[0], col[1], col[2]);
      this.lights.push(sNorm, bNorm);
    }

    if (flipDiag) {
      this.indices.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
    } else {
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    this.vertexCount += 4;
  }

  public addBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    faces: { top: number; bottom: number; side: number; front: number },
    tint: readonly [number, number, number],
    skyLight: number,
    blockLight: number,
    stretchUv = false,
  ): void {
    const w = stretchUv ? 1 : x1 - x0;
    const h = stretchUv ? 1 : y1 - y0;
    const d = stretchUv ? 1 : z1 - z0;
    const shadeColor = (s: number): readonly [number, number, number] => [
      tint[0] * s,
      tint[1] * s,
      tint[2] * s,
    ];
    const cTop = shadeColor(FACE_SHADE[0] ?? 1);
    const cBot = shadeColor(FACE_SHADE[1] ?? 0.56);
    const cX = shadeColor(FACE_SHADE[2] ?? 0.76);
    const cZ = shadeColor(FACE_SHADE[4] ?? 0.86);

    // +Y
    this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], w, d, faces.top, cTop, cTop, cTop, cTop, skyLight, blockLight);
    // -Y
    this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], w, d, faces.bottom, cBot, cBot, cBot, cBot, skyLight, blockLight);
    // +X
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], d, h, faces.side, cX, cX, cX, cX, skyLight, blockLight);
    // -X
    this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], d, h, faces.side, cX, cX, cX, cX, skyLight, blockLight);
    // +Z
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], w, h, faces.front, cZ, cZ, cZ, cZ, skyLight, blockLight);
    // -Z
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], w, h, faces.side, cZ, cZ, cZ, cZ, skyLight, blockLight);
  }

  public build(): MeshBucketData {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      tileOrigins: new Float32Array(this.tileOrigins),
      colors: new Float32Array(this.colors),
      lights: new Float32Array(this.lights),
      indices: new Uint32Array(this.indices),
      vertexCount: this.vertexCount,
      triangleCount: this.indices.length / 3,
    };
  }
}

function getBlockNeighbor(hood: ChunkNeighborhood, x: number, y: number, z: number): number {
  if (y < 0 || y >= WORLD_HEIGHT) return BlockIds.AIR;
  if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE) {
    return hood.center.getBlock(x, y, z);
  }
  if (x < 0) return hood.nx ? hood.nx.getBlock(x + CHUNK_SIZE, y, z) : BlockIds.AIR;
  if (x >= CHUNK_SIZE) return hood.px ? hood.px.getBlock(x - CHUNK_SIZE, y, z) : BlockIds.AIR;
  if (z < 0) return hood.nz ? hood.nz.getBlock(x, y, z + CHUNK_SIZE) : BlockIds.AIR;
  return hood.pz ? hood.pz.getBlock(x, y, z - CHUNK_SIZE) : BlockIds.AIR;
}

function getSkyNeighbor(hood: ChunkNeighborhood, x: number, y: number, z: number): number {
  if (y >= WORLD_HEIGHT) return 15;
  if (y < 0) return 0;
  if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE) {
    return hood.center.getSkyLight(x, y, z);
  }
  if (x < 0) return hood.nx ? hood.nx.getSkyLight(x + CHUNK_SIZE, y, z) : 15;
  if (x >= CHUNK_SIZE) return hood.px ? hood.px.getSkyLight(x - CHUNK_SIZE, y, z) : 15;
  if (z < 0) return hood.nz ? hood.nz.getSkyLight(x, y, z + CHUNK_SIZE) : 15;
  return hood.pz ? hood.pz.getSkyLight(x, y, z - CHUNK_SIZE) : 15;
}

function getBlockLightNeighbor(hood: ChunkNeighborhood, x: number, y: number, z: number): number {
  if (y < 0 || y >= WORLD_HEIGHT) return 0;
  if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE) {
    return hood.center.getBlockLight(x, y, z);
  }
  if (x < 0) return hood.nx ? hood.nx.getBlockLight(x + CHUNK_SIZE, y, z) : 0;
  if (x >= CHUNK_SIZE) return hood.px ? hood.px.getBlockLight(x - CHUNK_SIZE, y, z) : 0;
  if (z < 0) return hood.nz ? hood.nz.getBlockLight(x, y, z + CHUNK_SIZE) : 0;
  return hood.pz ? hood.pz.getBlockLight(x, y, z - CHUNK_SIZE) : 0;
}

function getBiomeNeighbor(hood: ChunkNeighborhood, x: number, z: number): number {
  if (x >= 0 && x < CHUNK_SIZE && z >= 0 && z < CHUNK_SIZE) {
    return hood.center.getBiome(x, z);
  }
  if (x < 0 && hood.nx) return hood.nx.getBiome(x + CHUNK_SIZE, z);
  if (x >= CHUNK_SIZE && hood.px) return hood.px.getBiome(x - CHUNK_SIZE, z);
  if (z < 0 && hood.nz) return hood.nz.getBiome(x, z + CHUNK_SIZE);
  if (z >= CHUNK_SIZE && hood.pz) return hood.pz.getBiome(x, z - CHUNK_SIZE);
  return hood.center.getBiome(
    Math.max(0, Math.min(CHUNK_SIZE - 1, x)),
    Math.max(0, Math.min(CHUNK_SIZE - 1, z)),
  );
}

function vertexAo(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) return 0;
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}

function selectFaceTile(def: BlockDefinition, faceDir: number, meta: number): number {
  if (faceDir === 0) return def.faces.top;
  if (faceDir === 1) return def.faces.bottom;
  // Front face direction stored in lower 2 bits of meta (default +Z = faceDir 4)
  const frontDir = [4, 5, 2, 3][meta & 0x03] ?? 4;
  return faceDir === frontDir ? def.faces.front : def.faces.side;
}

function computeFaceAoTuple(
  hood: ChunkNeighborhood,
  x: number,
  y: number,
  z: number,
  dir: number,
): readonly [number, number, number, number] {
  const isOcc = (ox: number, oy: number, oz: number): boolean =>
    isOpaqueBlock(getBlockNeighbor(hood, ox, oy, oz));

  switch (dir) {
    case 0: {
      // +Y: v0=(x,y+1,z+1), v1=(x+1,y+1,z+1), v2=(x+1,y+1,z), v3=(x,y+1,z)
      const ay = y + 1;
      const nx = isOcc(x - 1, ay, z);
      const px = isOcc(x + 1, ay, z);
      const nz = isOcc(x, ay, z - 1);
      const pz = isOcc(x, ay, z + 1);
      return [
        vertexAo(nx, pz, isOcc(x - 1, ay, z + 1)),
        vertexAo(px, pz, isOcc(x + 1, ay, z + 1)),
        vertexAo(px, nz, isOcc(x + 1, ay, z - 1)),
        vertexAo(nx, nz, isOcc(x - 1, ay, z - 1)),
      ];
    }
    case 1: {
      // -Y: v0=(x,y,z), v1=(x+1,y,z), v2=(x+1,y,z+1), v3=(x,y,z+1)
      const ay = y - 1;
      const nx = isOcc(x - 1, ay, z);
      const px = isOcc(x + 1, ay, z);
      const nz = isOcc(x, ay, z - 1);
      const pz = isOcc(x, ay, z + 1);
      return [
        vertexAo(nx, nz, isOcc(x - 1, ay, z - 1)),
        vertexAo(px, nz, isOcc(x + 1, ay, z - 1)),
        vertexAo(px, pz, isOcc(x + 1, ay, z + 1)),
        vertexAo(nx, pz, isOcc(x - 1, ay, z + 1)),
      ];
    }
    case 2: {
      // +X: v0=(x+1,y,z+1), v1=(x+1,y,z), v2=(x+1,y+1,z), v3=(x+1,y+1,z+1)
      const ax = x + 1;
      const ny = isOcc(ax, y - 1, z);
      const py = isOcc(ax, y + 1, z);
      const nz = isOcc(ax, y, z - 1);
      const pz = isOcc(ax, y, z + 1);
      return [
        vertexAo(ny, pz, isOcc(ax, y - 1, z + 1)),
        vertexAo(ny, nz, isOcc(ax, y - 1, z - 1)),
        vertexAo(py, nz, isOcc(ax, y + 1, z - 1)),
        vertexAo(py, pz, isOcc(ax, y + 1, z + 1)),
      ];
    }
    case 3: {
      // -X: v0=(x,y,z), v1=(x,y,z+1), v2=(x,y+1,z+1), v3=(x,y+1,z)
      const ax = x - 1;
      const ny = isOcc(ax, y - 1, z);
      const py = isOcc(ax, y + 1, z);
      const nz = isOcc(ax, y, z - 1);
      const pz = isOcc(ax, y, z + 1);
      return [
        vertexAo(ny, nz, isOcc(ax, y - 1, z - 1)),
        vertexAo(ny, pz, isOcc(ax, y - 1, z + 1)),
        vertexAo(py, pz, isOcc(ax, y + 1, z + 1)),
        vertexAo(py, nz, isOcc(ax, y + 1, z - 1)),
      ];
    }
    case 4: {
      // +Z: v0=(x,y,z+1), v1=(x+1,y,z+1), v2=(x+1,y+1,z+1), v3=(x,y+1,z+1)
      const az = z + 1;
      const nx = isOcc(x - 1, y, az);
      const px = isOcc(x + 1, y, az);
      const ny = isOcc(x, y - 1, az);
      const py = isOcc(x, y + 1, az);
      return [
        vertexAo(nx, ny, isOcc(x - 1, y - 1, az)),
        vertexAo(px, ny, isOcc(x + 1, y - 1, az)),
        vertexAo(px, py, isOcc(x + 1, y + 1, az)),
        vertexAo(nx, py, isOcc(x - 1, y + 1, az)),
      ];
    }
    default: {
      // -Z: v0=(x+1,y,z), v1=(x,y,z), v2=(x,y+1,z), v3=(x+1,y+1,z)
      const az = z - 1;
      const nx = isOcc(x - 1, y, az);
      const px = isOcc(x + 1, y, az);
      const ny = isOcc(x, y - 1, az);
      const py = isOcc(x, y + 1, az);
      return [
        vertexAo(px, ny, isOcc(x + 1, y - 1, az)),
        vertexAo(nx, ny, isOcc(x - 1, y - 1, az)),
        vertexAo(nx, py, isOcc(x - 1, y + 1, az)),
        vertexAo(px, py, isOcc(x + 1, y + 1, az)),
      ];
    }
  }
}

interface GreedyCell {
  tileId: number;
  tint: readonly [number, number, number];
  ao: readonly [number, number, number, number];
  skyLight: number;
  blockLight: number;
  keyLo: number;
  keyHi: number;
}

const SLICE_GRID: (GreedyCell | null)[] = new Array<GreedyCell | null>(CHUNK_SIZE * CHUNK_SIZE).fill(null);

function emitGreedySlice(
  builder: DynamicMeshBuilder,
  hood: ChunkNeighborhood,
  yBase: number,
  sliceCoord: number,
  dir: number,
  tintResolver: BiomeTintResolver,
  aoEnabled: boolean,
): void {
  const normal = FACE_NORMALS[dir] ?? [0, 1, 0];
  SLICE_GRID.fill(null);

  for (let v = 0; v < CHUNK_SIZE; v++) {
    for (let u = 0; u < CHUNK_SIZE; u++) {
      let x: number;
      let y: number;
      let z: number;
      if (dir === 0 || dir === 1) {
        x = u;
        y = yBase + sliceCoord;
        z = v;
      } else if (dir === 2 || dir === 3) {
        x = sliceCoord;
        y = yBase + v;
        z = u;
      } else {
        x = u;
        y = yBase + v;
        z = sliceCoord;
      }

      const id = hood.center.getBlock(x, y, z);
      if (id === BlockIds.AIR) continue;
      const def = getBlockDef(id);
      if (def.renderBucket !== 'opaque' || def.geometry !== 'cube') continue;

      const nx = x + normal[0];
      const ny = y + normal[1];
      const nz = z + normal[2];
      const neighborId = getBlockNeighbor(hood, nx, ny, nz);
      if (isOpaqueBlock(neighborId)) continue;

      const meta = hood.center.getMeta(x, y, z);
      const tileId = selectFaceTile(def, dir, meta);
      const applyTint = def.tint !== 'none' && (dir === 0 || def.id !== BlockIds.GRASS_BLOCK);
      const biomeId = applyTint ? getBiomeNeighbor(hood, x, z) : 0;
      const tint = applyTint ? tintResolver(biomeId, def.tint) : WHITE_TINT;

      const ao: readonly [number, number, number, number] = aoEnabled
        ? computeFaceAoTuple(hood, x, y, z, dir)
        : [3, 3, 3, 3];
      const skyLight = getSkyNeighbor(hood, nx, ny, nz);
      const blockLight = getBlockLightNeighbor(hood, nx, ny, nz);

      const aoPacked = ao[0] | (ao[1] << 2) | (ao[2] << 4) | (ao[3] << 6);
      const tintPacked =
        ((Math.round(tint[0] * 255) & 0xff) << 16) |
        ((Math.round(tint[1] * 255) & 0xff) << 8) |
        (Math.round(tint[2] * 255) & 0xff);

      const keyLo = (tileId & 0xfff) | ((skyLight & 0xf) << 12) | ((blockLight & 0xf) << 16) | ((aoPacked & 0xff) << 20);
      const keyHi = tintPacked;

      SLICE_GRID[v * CHUNK_SIZE + u] = {
        tileId,
        tint,
        ao,
        skyLight,
        blockLight,
        keyLo,
        keyHi,
      };
    }
  }

  for (let v = 0; v < CHUNK_SIZE; v++) {
    for (let u = 0; u < CHUNK_SIZE; ) {
      const start = SLICE_GRID[v * CHUNK_SIZE + u];
      if (!start) {
        u++;
        continue;
      }

      let w = 1;
      while (u + w < CHUNK_SIZE) {
        const next = SLICE_GRID[v * CHUNK_SIZE + u + w];
        if (!next || next.keyLo !== start.keyLo || next.keyHi !== start.keyHi) break;
        w++;
      }

      let h = 1;
      outer: while (v + h < CHUNK_SIZE) {
        for (let k = 0; k < w; k++) {
          const rowCell = SLICE_GRID[(v + h) * CHUNK_SIZE + u + k];
          if (!rowCell || rowCell.keyLo !== start.keyLo || rowCell.keyHi !== start.keyHi) {
            break outer;
          }
        }
        h++;
      }

      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          SLICE_GRID[(v + dy) * CHUNK_SIZE + u + dx] = null;
        }
      }

      const shade = FACE_SHADE[dir] ?? 1;
      const shadeCol = (aoIdx: number): readonly [number, number, number] => {
        const aoFactor = AO_CURVE[start.ao[aoIdx] ?? 3] ?? 1;
        const m = shade * aoFactor;
        return [start.tint[0] * m, start.tint[1] * m, start.tint[2] * m];
      };
      const c0 = shadeCol(0);
      const c1 = shadeCol(1);
      const c2 = shadeCol(2);
      const c3 = shadeCol(3);
      const flipDiag = (start.ao[0] + start.ao[2]) < (start.ao[1] + start.ao[3]);

      if (dir === 0) {
        const py = yBase + sliceCoord + 1;
        builder.addQuad([u, py, v + h], [u + w, py, v + h], [u + w, py, v], [u, py, v], normal, w, h, start.tileId, c0, c1, c2, c3, start.skyLight, start.blockLight, flipDiag);
      } else if (dir === 1) {
        const py = yBase + sliceCoord;
        builder.addQuad([u, py, v], [u + w, py, v], [u + w, py, v + h], [u, py, v + h], normal, w, h, start.tileId, c0, c1, c2, c3, start.skyLight, start.blockLight, flipDiag);
      } else if (dir === 2) {
        const px = sliceCoord + 1;
        const py = yBase + v;
        builder.addQuad([px, py, u + w], [px, py, u], [px, py + h, u], [px, py + h, u + w], normal, w, h, start.tileId, c0, c1, c2, c3, start.skyLight, start.blockLight, flipDiag);
      } else if (dir === 3) {
        const px = sliceCoord;
        const py = yBase + v;
        builder.addQuad([px, py, u], [px, py, u + w], [px, py + h, u + w], [px, py + h, u], normal, w, h, start.tileId, c0, c1, c2, c3, start.skyLight, start.blockLight, flipDiag);
      } else if (dir === 4) {
        const pz = sliceCoord + 1;
        const py = yBase + v;
        builder.addQuad([u, py, pz], [u + w, py, pz], [u + w, py + h, pz], [u, py + h, pz], normal, w, h, start.tileId, c0, c1, c2, c3, start.skyLight, start.blockLight, flipDiag);
      } else {
        const pz = sliceCoord;
        const py = yBase + v;
        builder.addQuad([u + w, py, pz], [u, py, pz], [u, py + h, pz], [u + w, py + h, pz], normal, w, h, start.tileId, c0, c1, c2, c3, start.skyLight, start.blockLight, flipDiag);
      }

      u += w;
    }
  }
}

function emitNonOpaqueBlock(
  cutout: DynamicMeshBuilder,
  transparent: DynamicMeshBuilder,
  hood: ChunkNeighborhood,
  x: number,
  y: number,
  z: number,
  id: number,
  tintResolver: BiomeTintResolver,
): void {
  const def = getBlockDef(id);
  const meta = hood.center.getMeta(x, y, z);
  const sky = hood.center.getSkyLight(x, y, z);
  const blk = Math.max(def.lightEmission, hood.center.getBlockLight(x, y, z));
  const biomeId = def.tint !== 'none' ? getBiomeNeighbor(hood, x, z) : 0;
  const tint = def.tint !== 'none' ? tintResolver(biomeId, def.tint) : WHITE_TINT;

  if (def.geometry === 'cross') {
    const c: readonly [number, number, number] = [tint[0] * 0.92, tint[1] * 0.92, tint[2] * 0.92];
    const tile = def.faces.side;
    cutout.addQuad([x + 0.15, y, z + 0.15], [x + 0.85, y, z + 0.85], [x + 0.85, y + 1, z + 0.85], [x + 0.15, y + 1, z + 0.15], [0, 1, 0], 1, 1, tile, c, c, c, c, sky, blk);
    cutout.addQuad([x + 0.85, y, z + 0.85], [x + 0.15, y, z + 0.15], [x + 0.15, y + 1, z + 0.15], [x + 0.85, y + 1, z + 0.85], [0, 1, 0], 1, 1, tile, c, c, c, c, sky, blk);
    cutout.addQuad([x + 0.15, y, z + 0.85], [x + 0.85, y, z + 0.15], [x + 0.85, y + 1, z + 0.15], [x + 0.15, y + 1, z + 0.85], [0, 1, 0], 1, 1, tile, c, c, c, c, sky, blk);
    cutout.addQuad([x + 0.85, y, z + 0.15], [x + 0.15, y, z + 0.85], [x + 0.15, y + 1, z + 0.85], [x + 0.85, y + 1, z + 0.15], [0, 1, 0], 1, 1, tile, c, c, c, c, sky, blk);
    return;
  }

  if (def.geometry === 'torch') {
    // Wall tilt offset based on meta (0=floor, 1=+X wall, 2=-X wall, 3=+Z wall, 4=-Z wall)
    const wall = meta & 0x07;
    const ox = wall === 1 ? 0.28 : wall === 2 ? -0.28 : 0;
    const oz = wall === 3 ? 0.28 : wall === 4 ? -0.28 : 0;
    const oy = wall === 0 ? 0 : 0.2;
    cutout.addBox(x + 0.42 + ox, y + oy, z + 0.42 + oz, x + 0.58 + ox, y + 0.68 + oy, z + 0.58 + oz, def.faces, WHITE_TINT, sky, 14, true);
    return;
  }

  if (def.geometry === 'ladder') {
    const facing = meta & 0x03; // 0=+Z, 1=-Z, 2=+X, 3=-X
    if (facing === 0) cutout.addBox(x, y, z + 0.92, x + 1, y + 1, z + 1, def.faces, WHITE_TINT, sky, blk, true);
    else if (facing === 1) cutout.addBox(x, y, z, x + 1, y + 1, z + 0.08, def.faces, WHITE_TINT, sky, blk, true);
    else if (facing === 2) cutout.addBox(x + 0.92, y, z, x + 1, y + 1, z + 1, def.faces, WHITE_TINT, sky, blk, true);
    else cutout.addBox(x, y, z, x + 0.08, y + 1, z + 1, def.faces, WHITE_TINT, sky, blk, true);
    return;
  }

  if (def.geometry === 'slab') {
    const topHalf = (meta & 0x08) !== 0;
    cutout.addBox(x, topHalf ? y + 0.5 : y, z, x + 1, topHalf ? y + 1 : y + 0.5, z + 1, def.faces, WHITE_TINT, sky, blk);
    return;
  }

  if (def.geometry === 'stairs') {
    cutout.addBox(x, y, z, x + 1, y + 0.5, z + 1, def.faces, WHITE_TINT, sky, blk);
    const dir = meta & 0x03;
    if (dir === 0) cutout.addBox(x, y + 0.5, z, x + 1, y + 1, z + 0.5, def.faces, WHITE_TINT, sky, blk);
    else if (dir === 1) cutout.addBox(x, y + 0.5, z + 0.5, x + 1, y + 1, z + 1, def.faces, WHITE_TINT, sky, blk);
    else if (dir === 2) cutout.addBox(x, y + 0.5, z, x + 0.5, y + 1, z + 1, def.faces, WHITE_TINT, sky, blk);
    else cutout.addBox(x + 0.5, y + 0.5, z, x + 1, y + 1, z + 1, def.faces, WHITE_TINT, sky, blk);
    return;
  }

  if (def.geometry === 'door') {
    const isUpper = (meta & 0x08) !== 0;
    const isOpen = (meta & 0x04) !== 0;
    const facing = (meta & 0x03) ^ (isOpen ? 2 : 0);
    const doorTile = isUpper ? TileIds.OAK_DOOR_UPPER : TileIds.OAK_DOOR_LOWER;
    const faces = { top: doorTile, bottom: doorTile, side: doorTile, front: doorTile };
    if (facing === 0) cutout.addBox(x, y, z + 0.82, x + 1, y + 1, z + 1, faces, WHITE_TINT, sky, blk, true);
    else if (facing === 1) cutout.addBox(x, y, z, x + 1, y + 1, z + 0.18, faces, WHITE_TINT, sky, blk, true);
    else if (facing === 2) cutout.addBox(x + 0.82, y, z, x + 1, y + 1, z + 1, faces, WHITE_TINT, sky, blk, true);
    else cutout.addBox(x, y, z, x + 0.18, y + 1, z + 1, faces, WHITE_TINT, sky, blk, true);
    return;
  }

  // Cube-shaped cutout (leaves) or transparent/fluid (water, glass, ice, lava)
  const target =
    def.renderBucket === 'transparent'
      ? transparent
      : def.renderBucket === 'cutout'
        ? cutout
        : transparent;

  // Lava sits in opaque bucket if solid/full, wait: lava has opaque: false so it arrives here; emit in cutout/opaque?
  // Put lava into cutout (opaque alpha=1) so it renders with depthWrite: true without transparent sorting artifacts!
  const outBuilder = def.id === BlockIds.LAVA ? cutout : target;

  const isWater = def.id === BlockIds.WATER;
  const aboveWater = isWater && getBlockNeighbor(hood, x, y + 1, z) === BlockIds.WATER;
  const topY = isWater && !aboveWater ? y + 0.875 - Math.min(7, meta & 0x07) * 0.1 : y + 1;

  for (let dir = 0; dir < 6; dir++) {
    const n = FACE_NORMALS[dir] ?? [0, 1, 0];
    const nx = x + n[0];
    const ny = y + n[1];
    const nz = z + n[2];
    const neighborId = getBlockNeighbor(hood, nx, ny, nz);

    if (isOpaqueBlock(neighborId)) continue;
    if ((def.renderBucket === 'transparent' || def.id === BlockIds.LAVA) && neighborId === id) continue;

    const nSky = getSkyNeighbor(hood, nx, ny, nz);
    const nBlk = Math.max(def.lightEmission, getBlockLightNeighbor(hood, nx, ny, nz));
    const shade = FACE_SHADE[dir] ?? 1;
    const col: readonly [number, number, number] = [tint[0] * shade, tint[1] * shade, tint[2] * shade];
    const tile = selectFaceTile(def, dir, meta);

    if (dir === 0) outBuilder.addQuad([x, topY, z + 1], [x + 1, topY, z + 1], [x + 1, topY, z], [x, topY, z], n, 1, 1, tile, col, col, col, col, nSky, nBlk);
    else if (dir === 1) outBuilder.addQuad([x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1], n, 1, 1, tile, col, col, col, col, nSky, nBlk);
    else if (dir === 2) outBuilder.addQuad([x + 1, y, z + 1], [x + 1, y, z], [x + 1, topY, z], [x + 1, topY, z + 1], n, 1, topY - y, tile, col, col, col, col, nSky, nBlk);
    else if (dir === 3) outBuilder.addQuad([x, y, z], [x, y, z + 1], [x, topY, z + 1], [x, topY, z], n, 1, topY - y, tile, col, col, col, col, nSky, nBlk);
    else if (dir === 4) outBuilder.addQuad([x, y, z + 1], [x + 1, y, z + 1], [x + 1, topY, z + 1], [x, topY, z + 1], n, 1, topY - y, tile, col, col, col, col, nSky, nBlk);
    else outBuilder.addQuad([x + 1, y, z], [x, y, z], [x, topY, z], [x + 1, topY, z], n, 1, topY - y, tile, col, col, col, col, nSky, nBlk);
  }
}

export function meshSubChunk(
  hood: ChunkNeighborhood,
  sy: number,
  tintResolver: BiomeTintResolver = defaultTintResolver,
  aoEnabled = true,
): SubChunkMeshData {
  const opaque = new DynamicMeshBuilder();
  const cutout = new DynamicMeshBuilder();
  const transparent = new DynamicMeshBuilder();

  const sub = hood.center.subChunks[sy];
  if (sub && sub.nonAirCount > 0) {
    const yBase = sy * SUBCHUNK_HEIGHT;

    // 1. Greedy Meshing for opaque cubes across all 6 face directions
    for (let dir = 0; dir < 6; dir++) {
      for (let slice = 0; slice < SUBCHUNK_HEIGHT; slice++) {
        emitGreedySlice(opaque, hood, yBase, slice, dir, tintResolver, aoEnabled);
      }
    }

    // 2. Cutout & Transparent & Custom geometries
    for (let ly = 0; ly < SUBCHUNK_HEIGHT; ly++) {
      const y = yBase + ly;
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let x = 0; x < CHUNK_SIZE; x++) {
          const id = sub.getBlock(x, ly, z);
          if (id === BlockIds.AIR) continue;
          const def = getBlockDef(id);
          if (def.renderBucket === 'opaque' && def.geometry === 'cube') continue;
          emitNonOpaqueBlock(cutout, transparent, hood, x, y, z, id, tintResolver);
        }
      }
    }
  }

  return {
    cx: hood.center.cx,
    cz: hood.center.cz,
    sy,
    opaque: opaque.build(),
    cutout: cutout.build(),
    transparent: transparent.build(),
  };
}
