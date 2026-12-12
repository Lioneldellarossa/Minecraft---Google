import { worldToChunkCoord, worldToLocalCoord } from '../core/coords';
import { TICKS_PER_DAY } from '../world/SkyTime';

export function formatCardinalDirection(yawRad: number): string {
  // yaw = 0 faces -Z (Norden), -PI/2 faces +X (Osten), PI faces +Z (Süden), +PI/2 faces -X (Westen)
  const norm = ((yawRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (norm < Math.PI * 0.25 || norm >= Math.PI * 1.75) return 'Norden (-Z)';
  if (norm < Math.PI * 0.75) return 'Westen (-X)';
  if (norm < Math.PI * 1.25) return 'Süden (+Z)';
  return 'Osten (+X)';
}

export function formatWorldClock(totalTicks: number): string {
  const dayTicks = ((totalTicks % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY;
  // 0 ticks = 06:00
  const hoursFloat = (dayTicks / 1000 + 6) % 24;
  const hh = Math.floor(hoursFloat);
  const mm = Math.floor((hoursFloat - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export interface F3DebugSnapshot {
  readonly fps: number;
  readonly frameTimeMs: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly biomeName: string;
  readonly skyLight: number;
  readonly blockLight: number;
  readonly loadedChunks: number;
  readonly triangles: number;
  readonly drawCalls: number;
  readonly geometries: number;
  readonly worldTicks: number;
  readonly dayCount: number;
  readonly gameMode: 'survival' | 'creative';
}

export class F3DebugOverlay {
  private readonly el: HTMLElement;
  private visible = false;

  public constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'f3-overlay';
    this.el.style.cssText =
      'display:none;position:absolute;top:44px;left:12px;padding:10px 14px;background:rgba(15,23,42,0.78);color:#e2e8f0;font-family:monospace;font-size:12px;line-height:1.45;border:1px solid rgba(255,255,255,0.18);border-radius:6px;pointer-events:none;z-index:30;white-space:pre;';
    parent.appendChild(this.el);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public toggle(): void {
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
  }

  public update(snap: F3DebugSnapshot): void {
    if (!this.visible) return;
    const bx = Math.floor(snap.x);
    const by = Math.floor(snap.y);
    const bz = Math.floor(snap.z);
    const cx = worldToChunkCoord(bx);
    const cz = worldToChunkCoord(bz);
    const lx = worldToLocalCoord(bx);
    const lz = worldToLocalCoord(bz);
    const ly = by & 15;
    const dir = formatCardinalDirection(snap.yaw);
    const yawDeg = ((snap.yaw * 180) / Math.PI).toFixed(1);
    const pitchDeg = ((snap.pitch * 180) / Math.PI).toFixed(1);
    const modeLabel = snap.gameMode === 'creative' ? 'Kreativ' : 'Überleben';

    this.el.textContent = [
      `VoxelCraft 1.0 (TypeScript / Three.js) — ${modeLabel}`,
      `FPS: ${snap.fps} | Frame-Zeit: ${snap.frameTimeMs.toFixed(1)} ms`,
      `XYZ: ${snap.x.toFixed(2)} / ${snap.y.toFixed(2)} / ${snap.z.toFixed(2)}`,
      `Block: ${bx} ${by} ${bz} | Chunk: ${cx}, ${cz} [${lx} ${ly} ${lz}]`,
      `Biom: ${snap.biomeName}`,
      `Blick: ${dir} (Yaw ${yawDeg}° | Pitch ${pitchDeg}°)`,
      `Licht: Himmel ${snap.skyLight} | Block ${snap.blockLight}`,
      `Chunks: ${snap.loadedChunks} | Dreiecke: ${snap.triangles} | Draw-Calls: ${snap.drawCalls} | Geometrien: ${snap.geometries}`,
      `Zeit: Tag ${snap.dayCount + 1}, ${formatWorldClock(snap.worldTicks)}`,
    ].join('\n');
  }
}
