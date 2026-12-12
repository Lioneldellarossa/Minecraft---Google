export interface GameSettings {
  renderDistance: number;
  fov: number;
  mouseSensitivity: number;
  masterVolume: number;
  aoEnabled: boolean;
  cloudsEnabled: boolean;
  keepInventory: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  renderDistance: 16,
  fov: 75,
  mouseSensitivity: 0.0022,
  masterVolume: 0.65,
  aoEnabled: true,
  cloudsEnabled: true,
  keepInventory: false,
};

const STORAGE_KEY = 'voxelcraft_settings_v1';

export function clampSettings(raw: Partial<GameSettings>): GameSettings {
  const rd = Number.isFinite(raw.renderDistance) ? Math.round(raw.renderDistance as number) : DEFAULT_SETTINGS.renderDistance;
  const fov = Number.isFinite(raw.fov) ? Math.round(raw.fov as number) : DEFAULT_SETTINGS.fov;
  const sens = Number.isFinite(raw.mouseSensitivity) ? (raw.mouseSensitivity as number) : DEFAULT_SETTINGS.mouseSensitivity;
  const vol = Number.isFinite(raw.masterVolume) ? (raw.masterVolume as number) : DEFAULT_SETTINGS.masterVolume;

  return {
    renderDistance: Math.max(4, Math.min(16, rd)),
    fov: Math.max(60, Math.min(110, fov)),
    mouseSensitivity: Math.max(0.0005, Math.min(0.008, sens)),
    masterVolume: Math.max(0, Math.min(1, vol)),
    aoEnabled: raw.aoEnabled ?? DEFAULT_SETTINGS.aoEnabled,
    cloudsEnabled: raw.cloudsEnabled ?? DEFAULT_SETTINGS.cloudsEnabled,
    keepInventory: raw.keepInventory ?? DEFAULT_SETTINGS.keepInventory,
  };
}

export function loadSettings(): GameSettings {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return clampSettings(JSON.parse(raw) as Partial<GameSettings>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(clampSettings(settings)));
  } catch {
    // Ignore storage quota issues
  }
}
