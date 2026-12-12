export const TICKS_PER_DAY = 24_000;
export const DAY_DURATION_SECONDS = 600; // 10 real minutes per full day-night cycle

export type DayPhase = 'dawn' | 'day' | 'dusk' | 'night';

export interface SkyState {
  readonly ticks: number;
  readonly dayCount: number;
  readonly phase: DayPhase;
  readonly sunIntensity: number;
  readonly starOpacity: number;
  readonly sunAngle: number;
  readonly skyHex: number;
  readonly fogHex: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColorHex(c0: number, c1: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const r0 = (c0 >> 16) & 0xff;
  const g0 = (c0 >> 8) & 0xff;
  const b0 = c0 & 0xff;
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r = Math.round(lerp(r0, r1, clamped));
  const g = Math.round(lerp(g0, g1, clamped));
  const b = Math.round(lerp(b0, b1, clamped));
  return (r << 16) | (g << 8) | b;
}

const SKY_DAY = 0x7bc2f5;
const SKY_DAWN = 0xf4a261;
const SKY_DUSK = 0xd96b52;
const SKY_NIGHT = 0x0b1124;

const FOG_DAY = 0x99d1fa;
const FOG_DAWN = 0xf2b880;
const FOG_DUSK = 0xb55d5b;
const FOG_NIGHT = 0x0f172a;

export function evaluateSkyState(totalTicks: number): SkyState {
  const dayCount = Math.floor(totalTicks / TICKS_PER_DAY);
  const ticks = ((totalTicks % TICKS_PER_DAY) + TICKS_PER_DAY) % TICKS_PER_DAY;
  const sunAngle = (ticks / TICKS_PER_DAY) * Math.PI * 2;

  // sin(sunAngle): 0 at 0 (dawn), +1 at 6000 (noon), 0 at 12000 (sunset), -1 at 18000 (midnight)
  const elevation = Math.sin(sunAngle);

  let phase: DayPhase;
  if (ticks < 1600 || ticks >= 22800) phase = 'dawn';
  else if (ticks < 11500) phase = 'day';
  else if (ticks < 13600) phase = 'dusk';
  else phase = 'night';

  // Smooth daylight curve [0.14 midnight .. 1.0 noon]
  const rawLight = Math.max(0, Math.min(1, (elevation + 0.25) / 1.0));
  const sunIntensity = 0.14 + rawLight * 0.86;
  const starOpacity = Math.max(0, Math.min(1, (-elevation - 0.08) / 0.35));

  let skyHex: number;
  let fogHex: number;

  if (elevation >= 0.22) {
    skyHex = SKY_DAY;
    fogHex = FOG_DAY;
  } else if (elevation <= -0.22) {
    skyHex = SKY_NIGHT;
    fogHex = FOG_NIGHT;
  } else if (ticks < 12000) {
    // Dawn blend: night -> dawn -> day
    if (elevation < 0) {
      const t = (elevation + 0.22) / 0.22;
      skyHex = lerpColorHex(SKY_NIGHT, SKY_DAWN, t);
      fogHex = lerpColorHex(FOG_NIGHT, FOG_DAWN, t);
    } else {
      const t = elevation / 0.22;
      skyHex = lerpColorHex(SKY_DAWN, SKY_DAY, t);
      fogHex = lerpColorHex(FOG_DAWN, FOG_DAY, t);
    }
  } else {
    // Dusk blend: day -> dusk -> night
    if (elevation > 0) {
      const t = 1 - elevation / 0.22;
      skyHex = lerpColorHex(SKY_DAY, SKY_DUSK, t);
      fogHex = lerpColorHex(FOG_DAY, FOG_DUSK, t);
    } else {
      const t = -elevation / 0.22;
      skyHex = lerpColorHex(SKY_DUSK, SKY_NIGHT, t);
      fogHex = lerpColorHex(FOG_DUSK, FOG_NIGHT, t);
    }
  }

  return {
    ticks,
    dayCount,
    phase,
    sunIntensity,
    starOpacity,
    sunAngle,
    skyHex,
    fogHex,
  };
}
