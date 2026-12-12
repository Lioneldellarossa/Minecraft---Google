import { getItemDef } from './ItemRegistry';

export interface ItemStack {
  itemId: string;
  count: number;
  durability?: number | undefined;
  maxDurability?: number | undefined;
}

export type InventoryContainerKind = 'hotbar' | 'main' | 'armor';

export interface InventorySerialized {
  hotbar: (ItemStack | null)[];
  main: (ItemStack | null)[];
  armor: (ItemStack | null)[];
  selectedSlot: number;
}

export function cloneStack(s: ItemStack | null): ItemStack | null {
  if (!s) return null;
  return {
    itemId: s.itemId,
    count: s.count,
    ...(s.durability !== undefined ? { durability: s.durability } : {}),
    ...(s.maxDurability !== undefined ? { maxDurability: s.maxDurability } : {}),
  };
}

export function withStackCount(s: ItemStack, count: number): ItemStack {
  return {
    itemId: s.itemId,
    count,
    ...(s.durability !== undefined ? { durability: s.durability } : {}),
    ...(s.maxDurability !== undefined ? { maxDurability: s.maxDurability } : {}),
  };
}

export function createItemStack(itemId: string, count = 1): ItemStack {
  const def = getItemDef(itemId);
  if (def && def.maxDurability > 0) {
    return {
      itemId,
      count: 1,
      durability: def.maxDurability,
      maxDurability: def.maxDurability,
    };
  }
  return { itemId, count };
}

export class Inventory {
  public readonly hotbar: (ItemStack | null)[];
  public readonly main: (ItemStack | null)[];
  public readonly armor: (ItemStack | null)[];
  public selectedSlot = 0;

  public constructor(snapshot?: InventorySerialized) {
    if (snapshot) {
      this.hotbar = Array.from({ length: 9 }, (_, i) => cloneStack(snapshot.hotbar[i] ?? null));
      this.main = Array.from({ length: 27 }, (_, i) => cloneStack(snapshot.main[i] ?? null));
      this.armor = Array.from({ length: 4 }, (_, i) => cloneStack(snapshot.armor[i] ?? null));
      this.selectedSlot = Math.max(0, Math.min(8, snapshot.selectedSlot));
    } else {
      this.hotbar = Array.from({ length: 9 }, () => null);
      this.main = Array.from({ length: 27 }, () => null);
      this.armor = Array.from({ length: 4 }, () => null);
    }
  }

  public getSelectedStack(): ItemStack | null {
    return this.hotbar[this.selectedSlot] ?? null;
  }

  public addItem(itemId: string, count: number, durability?: number): number {
    const def = getItemDef(itemId);
    const maxStack = def?.maxStack ?? 64;
    let remaining = count;

    // 1. Merge into existing matching stacks (hotbar then main)
    if (maxStack > 1) {
      for (const arr of [this.hotbar, this.main]) {
        for (let i = 0; i < arr.length && remaining > 0; i++) {
          const slot = arr[i];
          if (slot && slot.itemId === itemId && slot.count < maxStack) {
            const add = Math.min(remaining, maxStack - slot.count);
            slot.count += add;
            remaining -= add;
          }
        }
      }
    }

    // 2. Fill empty slots (hotbar then main)
    for (const arr of [this.hotbar, this.main]) {
      for (let i = 0; i < arr.length && remaining > 0; i++) {
        if (!arr[i]) {
          const put = Math.min(remaining, maxStack);
          const stack = createItemStack(itemId, put);
          if (durability !== undefined && stack.maxDurability !== undefined) {
            stack.durability = durability;
          }
          arr[i] = stack;
          remaining -= put;
        }
      }
    }

    return remaining;
  }

  public addStack(stack: ItemStack): number {
    return this.addItem(stack.itemId, stack.count, stack.durability);
  }

  public consumeSelected(amount = 1): boolean {
    const slot = this.hotbar[this.selectedSlot];
    if (!slot || slot.count < amount) return false;
    slot.count -= amount;
    if (slot.count <= 0) {
      this.hotbar[this.selectedSlot] = null;
    }
    return true;
  }

  public damageSelectedTool(amount = 1): boolean {
    const slot = this.hotbar[this.selectedSlot];
    if (!slot || slot.durability === undefined) return false;
    slot.durability -= amount;
    if (slot.durability <= 0) {
      this.hotbar[this.selectedSlot] = null;
      return true;
    }
    return false;
  }

  public getTotalArmorDefense(): number {
    let total = 0;
    for (const piece of this.armor) {
      if (!piece) continue;
      total += getItemDef(piece.itemId)?.armorDefense ?? 0;
    }
    return total;
  }

  public damageArmor(amount = 1): void {
    for (let i = 0; i < this.armor.length; i++) {
      const piece = this.armor[i];
      if (!piece || piece.durability === undefined) continue;
      piece.durability -= amount;
      if (piece.durability <= 0) {
        this.armor[i] = null;
      }
    }
  }

  public getAttackDamage(): number {
    const held = this.getSelectedStack();
    if (!held) return 1;
    return getItemDef(held.itemId)?.attackDamage ?? 1;
  }

  public getArray(kind: InventoryContainerKind): (ItemStack | null)[] {
    if (kind === 'hotbar') return this.hotbar;
    if (kind === 'main') return this.main;
    return this.armor;
  }

  public clickSlot(
    kind: InventoryContainerKind,
    index: number,
    button: 'left' | 'right',
    shift: boolean,
    cursor: ItemStack | null,
  ): ItemStack | null {
    const arr = this.getArray(kind);
    if (index < 0 || index >= arr.length) return cursor;
    const current = arr[index] ?? null;

    if (shift && current) {
      if (kind === 'armor') {
        const leftover = this.addStack(current);
        arr[index] = leftover > 0 ? { ...current, count: leftover } : null;
        return cursor;
      }
      const def = getItemDef(current.itemId);
      if (def?.armorSlot !== null && def?.armorSlot !== undefined && !this.armor[def.armorSlot]) {
        this.armor[def.armorSlot] = current;
        arr[index] = null;
        return cursor;
      }
      const targetArr = kind === 'hotbar' ? this.main : this.hotbar;
      const leftover = this.insertIntoArray(targetArr, current);
      arr[index] = leftover > 0 ? { ...current, count: leftover } : null;
      return cursor;
    }

    if (kind === 'armor' && cursor) {
      const def = getItemDef(cursor.itemId);
      if (!def || def.armorSlot !== index) return cursor;
    }

    if (button === 'right') {
      if (!cursor) {
        if (!current) return null;
        if (current.count === 1) {
          arr[index] = null;
          return current;
        }
        const half = Math.ceil(current.count / 2);
        current.count -= half;
        return withStackCount(current, half);
      }

      // Place 1 item from cursor into slot
      const maxStack = getItemDef(cursor.itemId)?.maxStack ?? 64;
      if (!current) {
        arr[index] = withStackCount(cursor, 1);
        cursor.count -= 1;
        return cursor.count > 0 ? cursor : null;
      }
      if (current.itemId === cursor.itemId && current.count < maxStack) {
        current.count += 1;
        cursor.count -= 1;
        return cursor.count > 0 ? cursor : null;
      }
      return cursor;
    }

    // Left click
    if (!cursor) {
      arr[index] = null;
      return current;
    }
    if (!current) {
      arr[index] = cursor;
      return null;
    }
    const maxStack = getItemDef(cursor.itemId)?.maxStack ?? 64;
    if (current.itemId === cursor.itemId && maxStack > 1 && current.count < maxStack) {
      const space = maxStack - current.count;
      const move = Math.min(space, cursor.count);
      current.count += move;
      cursor.count -= move;
      return cursor.count > 0 ? cursor : null;
    }
    arr[index] = cursor;
    return current;
  }

  public insertIntoArray(arr: (ItemStack | null)[], stack: ItemStack): number {
    const maxStack = getItemDef(stack.itemId)?.maxStack ?? 64;
    let remaining = stack.count;
    if (maxStack > 1) {
      for (let i = 0; i < arr.length && remaining > 0; i++) {
        const s = arr[i];
        if (s && s.itemId === stack.itemId && s.count < maxStack) {
          const add = Math.min(remaining, maxStack - s.count);
          s.count += add;
          remaining -= add;
        }
      }
    }
    for (let i = 0; i < arr.length && remaining > 0; i++) {
      if (!arr[i]) {
        const put = Math.min(remaining, maxStack);
        arr[i] = withStackCount(stack, put);
        remaining -= put;
      }
    }
    return remaining;
  }

  public drainAllItems(): ItemStack[] {
    const dropped: ItemStack[] = [];
    for (const arr of [this.hotbar, this.main, this.armor]) {
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        if (s) {
          dropped.push(s);
          arr[i] = null;
        }
      }
    }
    return dropped;
  }

  public serialize(): InventorySerialized {
    return {
      hotbar: this.hotbar.map((s) => cloneStack(s)),
      main: this.main.map((s) => cloneStack(s)),
      armor: this.armor.map((s) => cloneStack(s)),
      selectedSlot: this.selectedSlot,
    };
  }
}
