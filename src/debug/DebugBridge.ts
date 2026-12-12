export interface Vec3Tuple {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PlayerDebugState {
  readonly position: Vec3Tuple;
  readonly velocity: Vec3Tuple;
  readonly yaw: number;
  readonly pitch: number;
  readonly onGround: boolean;
  readonly inWater: boolean;
  readonly isFlying: boolean;
  readonly isSneaking: boolean;
  readonly health: number;
  readonly hunger: number;
  readonly oxygen: number;
  readonly gameMode: 'survival' | 'creative';
}

export interface CameraDebugState {
  readonly position: Vec3Tuple;
  readonly yaw: number;
  readonly pitch: number;
  readonly fov: number;
}

export interface WorldTimeDebugState {
  readonly ticks: number;
  readonly dayCount: number;
  readonly phase: 'dawn' | 'day' | 'dusk' | 'night';
}

export interface ItemStackDebug {
  readonly itemId: string;
  readonly count: number;
  readonly durability?: number | undefined;
  readonly maxDurability?: number | undefined;
}

export interface InventoryDebugState {
  readonly selectedSlot: number;
  readonly hotbar: readonly (ItemStackDebug | null)[];
  readonly main: readonly (ItemStackDebug | null)[];
  readonly armor: readonly (ItemStackDebug | null)[];
}

export interface PerfDebugStats {
  readonly fps: number;
  readonly frameTimeMs: number;
  readonly loadedChunks: number;
  readonly meshTriangles: number;
  readonly drawCalls: number;
  readonly geometries?: number;
}

export interface LoadedChunkDebugInfo {
  readonly cx: number;
  readonly cz: number;
  readonly meshed: boolean;
}

export interface TargetBlockDebugState {
  readonly position: Vec3Tuple;
  readonly normal: Vec3Tuple;
  readonly blockKey: string;
  readonly distance: number;
}

export interface MobDebugState {
  readonly id: string;
  readonly type: string;
  readonly position: Vec3Tuple;
  readonly health: number;
  readonly onFire: boolean;
}

export interface DroppedItemDebugState {
  readonly id: string;
  readonly itemId: string;
  readonly count: number;
  readonly position: Vec3Tuple;
}

export interface StartWorldOptions {
  readonly name: string;
  readonly seed?: number;
  readonly gameMode?: 'survival' | 'creative';
  readonly keepInventory?: boolean;
}

export interface GameDebugBridge {
  readonly version: string;
  readonly mode: string;
  getScreen(): string;
  getPlayerState(): PlayerDebugState;
  getCameraState(): CameraDebugState;
  getWorldTime(): WorldTimeDebugState;
  getInventory(): InventoryDebugState;
  getFps(): number;
  getPerfStats(): PerfDebugStats;
  getLoadedChunks(): readonly LoadedChunkDebugInfo[];
  getBlockAt(x: number, y: number, z: number): string;
  getMetaAt(x: number, y: number, z: number): number;
  getLightAt(x: number, y: number, z: number): { readonly sky: number; readonly block: number };
  getBiomeAt(x: number, z: number): string;
  getTargetBlock(): TargetBlockDebugState | null;
  getMobs(): readonly MobDebugState[];
  getDroppedItems(): readonly DroppedItemDebugState[];
  teleport(x: number, y: number, z: number): void;
  setLook(yaw: number, pitch: number): void;
  setTime(ticks: number): void;
  setBlock(x: number, y: number, z: number, blockKey: string, meta?: number): void;
  giveItem(itemId: string, count?: number): void;
  setGameMode(mode: 'survival' | 'creative'): void;
  spawnMob(type: string, x: number, y: number, z: number): string | null;
  startNewWorld(options: StartWorldOptions): Promise<void>;
  waitForChunks(): Promise<void>;
  stepSimulation(dtSeconds: number): void;
  saveWorldNow?(): Promise<void>;
}

declare global {
  interface Window {
    __GAME__?: GameDebugBridge;
  }
}

export function attachDebugBridge(bridge: GameDebugBridge): void {
  if (!__ENABLE_DEBUG_BRIDGE__) {
    return;
  }
  if (typeof window !== 'undefined') {
    window.__GAME__ = bridge;
  }
}

export function createDefaultDebugBridge(
  overrides: Partial<GameDebugBridge> = {},
): GameDebugBridge {
  const emptySlots = <T>(length: number): (T | null)[] =>
    Array.from({ length }, () => null);

  const defaultPlayer: PlayerDebugState = {
    position: { x: 0, y: 64, z: 0 },
    velocity: { x: 0, y: 0, z: 0 },
    yaw: 0,
    pitch: 0,
    onGround: false,
    inWater: false,
    isFlying: false,
    isSneaking: false,
    health: 20,
    hunger: 20,
    oxygen: 20,
    gameMode: 'survival',
  };

  return {
    version: '0.1.0',
    mode: __APP_MODE__,
    getScreen: () => 'boot',
    getPlayerState: () => defaultPlayer,
    getCameraState: () => ({
      position: { x: 0, y: 65.62, z: 0 },
      yaw: 0,
      pitch: 0,
      fov: 75,
    }),
    getWorldTime: () => ({ ticks: 6000, dayCount: 0, phase: 'day' }),
    getInventory: () => ({
      selectedSlot: 0,
      hotbar: emptySlots<ItemStackDebug>(9),
      main: emptySlots<ItemStackDebug>(27),
      armor: emptySlots<ItemStackDebug>(4),
    }),
    getFps: () => 60,
    getPerfStats: () => ({
      fps: 60,
      frameTimeMs: 16.6,
      loadedChunks: 0,
      meshTriangles: 0,
      drawCalls: 0,
    }),
    getLoadedChunks: () => [],
    getBlockAt: () => 'air',
    getMetaAt: () => 0,
    getLightAt: () => ({ sky: 15, block: 0 }),
    getBiomeAt: () => 'plains',
    getTargetBlock: () => null,
    getMobs: () => [],
    getDroppedItems: () => [],
    teleport: () => undefined,
    setLook: () => undefined,
    setTime: () => undefined,
    setBlock: () => undefined,
    giveItem: () => undefined,
    setGameMode: () => undefined,
    spawnMob: () => null,
    startNewWorld: async () => undefined,
    waitForChunks: async () => undefined,
    stepSimulation: () => undefined,
    ...overrides,
  };
}
