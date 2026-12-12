import { describe, expect, it } from 'vitest';
import { createDefaultDebugBridge } from '../../src/debug/DebugBridge';

describe('Phase 0 Debug Bridge', () => {
  it('creates deterministic default player and inventory state', () => {
    const bridge = createDefaultDebugBridge();
    expect(bridge.version).toBe('0.1.0');
    expect(bridge.getPlayerState().health).toBe(20);
    expect(bridge.getInventory().hotbar).toHaveLength(9);
    expect(bridge.getInventory().main).toHaveLength(27);
    expect(bridge.getInventory().armor).toHaveLength(4);
    expect(bridge.getBlockAt(0, 0, 0)).toBe('air');
  });
});
