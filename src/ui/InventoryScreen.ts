import { craftOnce, matchCraftingRecipe } from '../gameplay/CraftingRegistry';
import type { FurnaceTileData } from '../gameplay/FurnaceManager';
import { withStackCount, type Inventory, type InventoryContainerKind, type ItemStack } from '../gameplay/Inventory';
import { getItemDef, getSmeltResult } from '../gameplay/ItemRegistry';
import { getItemIconUrl } from './ItemIconRenderer';

export type ContainerModalKind = 'none' | 'inventory' | 'crafting_table' | 'furnace' | 'chest';

export interface ChestSlotsRef {
  readonly key: string;
  readonly slots: (ItemStack | null)[];
}

export function renderSlotContent(el: HTMLElement, stack: ItemStack | null): void {
  el.innerHTML = '';
  if (!stack) {
    el.removeAttribute('title');
    return;
  }

  const def = getItemDef(stack.itemId);
  el.title = def?.displayName ?? stack.itemId;

  const img = document.createElement('img');
  img.src = getItemIconUrl(stack.itemId);
  img.alt = def?.displayName ?? stack.itemId;
  img.style.cssText = 'width:28px;height:28px;image-rendering:pixelated;pointer-events:none;';
  el.appendChild(img);

  if (stack.count > 1) {
    const countEl = document.createElement('span');
    countEl.textContent = String(stack.count);
    countEl.style.cssText =
      'position:absolute;right:2px;bottom:1px;font-size:11px;font-weight:bold;color:#fff;text-shadow:1px 1px 0 #000;pointer-events:none;';
    el.appendChild(countEl);
  }

  if (stack.durability !== undefined && stack.maxDurability) {
    const ratio = Math.max(0, Math.min(1, stack.durability / stack.maxDurability));
    const barWrap = document.createElement('div');
    barWrap.style.cssText =
      'position:absolute;left:4px;right:4px;bottom:2px;height:3px;background:#1e293b;pointer-events:none;';
    const bar = document.createElement('div');
    const color = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#eab308' : '#ef4444';
    bar.style.cssText = `width:${Math.round(ratio * 100)}%;height:100%;background:${color};`;
    barWrap.appendChild(bar);
    el.appendChild(barWrap);
  }
}

export class InventoryScreen {
  private readonly backdrop: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly cursorEl: HTMLElement;
  private readonly inventory: Inventory;
  private readonly onSoundClick: () => void;
  private readonly onCloseCallback: () => void;

  private mode: ContainerModalKind = 'none';
  private cursor: ItemStack | null = null;
  private craftGrid2: (ItemStack | null)[] = [null, null, null, null];
  private craftGrid3: (ItemStack | null)[] = new Array<ItemStack | null>(9).fill(null);
  private activeFurnace: FurnaceTileData | null = null;
  private activeChest: ChestSlotsRef | null = null;
  private furnaceProgressBar: HTMLElement | null = null;
  private furnaceFlameBar: HTMLElement | null = null;
  private furnaceInSlot: HTMLElement | null = null;
  private furnaceFuelSlot: HTMLElement | null = null;
  private furnaceOutSlot: HTMLElement | null = null;
  private lastFurnaceSig = '';

  public constructor(
    parent: HTMLElement,
    inventory: Inventory,
    onSoundClick: () => void,
    onClose: () => void,
  ) {
    this.inventory = inventory;
    this.onSoundClick = onSoundClick;
    this.onCloseCallback = onClose;

    this.backdrop = document.createElement('div');
    this.backdrop.id = 'inventory-modal';
    this.backdrop.style.cssText =
      'display:none;position:absolute;inset:0;background:rgba(2,6,23,0.68);z-index:40;align-items:center;justify-content:center;font-family:monospace;';

    this.panel = document.createElement('div');
    this.panel.style.cssText =
      'background:#1e293b;border:3px solid #64748b;border-radius:8px;padding:16px;color:#f8fafc;min-width:440px;box-shadow:0 18px 40px rgba(0,0,0,0.65);';
    this.backdrop.appendChild(this.panel);

    this.cursorEl = document.createElement('div');
    this.cursorEl.style.cssText =
      'display:none;position:fixed;width:36px;height:36px;pointer-events:none;z-index:60;transform:translate(-50%,-50%);align-items:center;justify-content:center;';
    this.backdrop.appendChild(this.cursorEl);

    this.backdrop.addEventListener('mousemove', (e) => {
      this.cursorEl.style.left = `${e.clientX}px`;
      this.cursorEl.style.top = `${e.clientY}px`;
    });

    this.backdrop.addEventListener('contextmenu', (e) => e.preventDefault());
    parent.appendChild(this.backdrop);
  }

  public isOpen(): boolean {
    return this.mode !== 'none';
  }

  public getMode(): ContainerModalKind {
    return this.mode;
  }

  public open(
    mode: Exclude<ContainerModalKind, 'none'>,
    opts?: { furnace?: FurnaceTileData; chest?: ChestSlotsRef },
  ): void {
    this.mode = mode;
    this.activeFurnace = opts?.furnace ?? null;
    this.activeChest = opts?.chest ?? null;
    this.backdrop.style.display = 'flex';
    this.render();
  }

  public close(): void {
    if (this.mode === 'none') return;
    // Return leftover crafting grid items & cursor item safely to player inventory
    for (const grid of [this.craftGrid2, this.craftGrid3]) {
      for (let i = 0; i < grid.length; i++) {
        const s = grid[i];
        if (s) {
          this.inventory.addStack(s);
          grid[i] = null;
        }
      }
    }
    if (this.cursor) {
      this.inventory.addStack(this.cursor);
      this.cursor = null;
    }
    this.mode = 'none';
    this.activeFurnace = null;
    this.activeChest = null;
    this.backdrop.style.display = 'none';
    this.updateCursorEl();
    this.onCloseCallback();
  }

  public refreshDynamicProgress(): void {
    if (this.mode !== 'furnace' || !this.activeFurnace) return;
    if (this.furnaceFlameBar) {
      const burnRatio =
        this.activeFurnace.burnDuration > 0
          ? Math.max(0, Math.min(1, this.activeFurnace.burnTime / this.activeFurnace.burnDuration))
          : 0;
      this.furnaceFlameBar.style.width = `${Math.round(burnRatio * 100)}%`;
    }
    if (this.furnaceProgressBar) {
      const cookRatio =
        this.activeFurnace.cookDuration > 0
          ? Math.max(0, Math.min(1, this.activeFurnace.cookTime / this.activeFurnace.cookDuration))
          : 0;
      this.furnaceProgressBar.style.width = `${Math.round(cookRatio * 100)}%`;
    }
    const sig = `${this.activeFurnace.input?.itemId ?? ''}:${this.activeFurnace.input?.count ?? 0}|${this.activeFurnace.fuel?.itemId ?? ''}:${this.activeFurnace.fuel?.count ?? 0}|${this.activeFurnace.output?.itemId ?? ''}:${this.activeFurnace.output?.count ?? 0}`;
    if (sig !== this.lastFurnaceSig) {
      this.lastFurnaceSig = sig;
      if (this.furnaceInSlot) renderSlotContent(this.furnaceInSlot, this.activeFurnace.input);
      if (this.furnaceFuelSlot) renderSlotContent(this.furnaceFuelSlot, this.activeFurnace.fuel);
      if (this.furnaceOutSlot) renderSlotContent(this.furnaceOutSlot, this.activeFurnace.output);
    }
  }

  private render(): void {
    this.panel.innerHTML = '';
    this.furnaceFlameBar = null;
    this.furnaceProgressBar = null;
    this.furnaceInSlot = null;
    this.furnaceFuelSlot = null;
    this.furnaceOutSlot = null;

    const titleMap: Record<Exclude<ContainerModalKind, 'none'>, string> = {
      inventory: 'Inventar & Herstellung (2×2)',
      crafting_table: 'Werkbank (3×3)',
      furnace: 'Ofen — Schmelzen',
      chest: 'Truhe (27 Plätze)',
    };
    if (this.mode === 'none') return;

    const header = document.createElement('div');
    header.style.cssText =
      'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:15px;font-weight:bold;';
    const title = document.createElement('span');
    title.textContent = titleMap[this.mode];
    const closeBtn = document.createElement('button');
    closeBtn.textContent = 'Schließen (E)';
    closeBtn.style.cssText =
      'background:#334155;color:#f8fafc;border:1px solid #64748b;border-radius:4px;padding:4px 10px;cursor:pointer;font-family:monospace;font-size:12px;';
    closeBtn.onclick = () => this.close();
    header.append(title, closeBtn);
    this.panel.appendChild(header);

    // Top container area
    if (this.mode === 'inventory') {
      this.renderInventoryTop();
    } else if (this.mode === 'crafting_table') {
      this.renderCraftingTop(this.craftGrid3, 3);
    } else if (this.mode === 'furnace') {
      this.renderFurnaceTop();
    } else if (this.mode === 'chest') {
      this.renderChestTop();
    }

    // Divider
    const divLabel = document.createElement('div');
    divLabel.textContent = 'Inventar';
    divLabel.style.cssText = 'margin:12px 0 6px;font-size:12px;color:#cbd5e1;';
    this.panel.appendChild(divLabel);

    this.panel.appendChild(this.buildGrid(9, 27, (i) => this.makeInvSlot('main', i)));

    const hotLabel = document.createElement('div');
    hotLabel.textContent = 'Schnellleiste';
    hotLabel.style.cssText = 'margin:10px 0 6px;font-size:12px;color:#cbd5e1;';
    this.panel.appendChild(hotLabel);

    this.panel.appendChild(this.buildGrid(9, 9, (i) => this.makeInvSlot('hotbar', i)));
    this.updateCursorEl();
  }

  private renderInventoryTop(): void {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:16px;';

    // Armor column (4 slots)
    const armorWrap = document.createElement('div');
    armorWrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
    const armorLabels = ['Helm', 'Brust', 'Beine', 'Stiefel'];
    for (let i = 0; i < 4; i++) {
      const slot = this.makeInvSlot('armor', i, armorLabels[i]);
      armorWrap.appendChild(slot);
    }
    row.appendChild(armorWrap);

    const defBadge = document.createElement('div');
    defBadge.style.cssText =
      'padding:10px 14px;background:#0f172a;border:1px solid #475569;border-radius:6px;font-size:12px;text-align:center;';
    defBadge.innerHTML = `<div style="color:#94a3b8;margin-bottom:4px">Rüstungsschutz</div><div style="font-size:18px;font-weight:bold;color:#38bdf8">${this.inventory.getTotalArmorDefense()}</div>`;
    row.appendChild(defBadge);

    row.appendChild(this.buildCraftingWidget(this.craftGrid2, 2));
    this.panel.appendChild(row);
  }

  private renderCraftingTop(grid: (ItemStack | null)[], size: 2 | 3): void {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;justify-content:center;padding:4px 0;';
    wrap.appendChild(this.buildCraftingWidget(grid, size));
    this.panel.appendChild(wrap);
  }

  private buildCraftingWidget(grid: (ItemStack | null)[], size: 2 | 3): HTMLElement {
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;align-items:center;gap:12px;';

    const gridEl = this.buildGrid(size, size * size, (idx) => {
      const slot = this.createRawSlot(grid[idx] ?? null, (button, shift) => {
        if (shift && grid[idx]) {
          const leftover = this.inventory.addStack(grid[idx]);
          grid[idx] = leftover > 0 ? { ...grid[idx], count: leftover } : null;
        } else {
          this.handleArraySlotClick(grid, idx, button);
        }
        this.render();
      });
      slot.dataset['craftSlot'] = String(idx);
      return slot;
    });

    const arrow = document.createElement('div');
    arrow.textContent = '→';
    arrow.style.cssText = 'font-size:24px;color:#cbd5e1;';

    const match = matchCraftingRecipe(grid, size);
    const previewStack: ItemStack | null = match
      ? { itemId: match.result.itemId, count: match.result.count }
      : null;

    const outSlot = this.createRawSlot(previewStack, (_button, shift) => {
      if (!match) return;
      if (shift) {
        // Craft up to 64 times while recipe matches and fits
        for (let iter = 0; iter < 64; iter++) {
          const curMatch = matchCraftingRecipe(grid, size);
          if (!curMatch) break;
          const crafted = craftOnce(grid, size);
          if (!crafted) break;
          this.inventory.addStack(crafted.result);
        }
      } else if (!this.cursor || (this.cursor.itemId === match.result.itemId && this.cursor.count + match.result.count <= (getItemDef(match.result.itemId)?.maxStack ?? 64))) {
        const crafted = craftOnce(grid, size);
        if (crafted) {
          if (!this.cursor) {
            this.cursor = crafted.result;
          } else {
            this.cursor.count += crafted.result.count;
          }
        }
      }
      this.render();
    });
    outSlot.id = 'craft-output-slot';
    outSlot.style.borderColor = match ? '#facc15' : '#475569';

    box.append(gridEl, arrow, outSlot);
    return box;
  }

  private renderFurnaceTop(): void {
    const f = this.activeFurnace;
    if (!f) return;

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;align-items:center;justify-content:center;gap:18px;padding:8px 0;';

    const leftCol = document.createElement('div');
    leftCol.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:8px;';

    const inSlot = this.createRawSlot(f.input, (btn, shift) => {
      if (shift && f.input) {
        const leftover = this.inventory.addStack(f.input);
        f.input = leftover > 0 ? { ...f.input, count: leftover } : null;
      } else {
        f.input = this.clickSingleSlot(f.input, btn);
      }
      this.render();
    });
    inSlot.id = 'furnace-input-slot';
    this.furnaceInSlot = inSlot;

    const flameTrack = document.createElement('div');
    flameTrack.style.cssText = 'width:40px;height:8px;background:#0f172a;border-radius:4px;overflow:hidden;';
    this.furnaceFlameBar = document.createElement('div');
    this.furnaceFlameBar.style.cssText = 'height:100%;background:#f97316;width:0%;';
    flameTrack.appendChild(this.furnaceFlameBar);

    const fuelSlot = this.createRawSlot(f.fuel, (btn, shift) => {
      if (shift && f.fuel) {
        const leftover = this.inventory.addStack(f.fuel);
        f.fuel = leftover > 0 ? { ...f.fuel, count: leftover } : null;
      } else {
        f.fuel = this.clickSingleSlot(f.fuel, btn);
      }
      this.render();
    });
    fuelSlot.id = 'furnace-fuel-slot';
    this.furnaceFuelSlot = fuelSlot;

    leftCol.append(inSlot, flameTrack, fuelSlot);

    const midCol = document.createElement('div');
    midCol.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:4px;';
    const arrowLabel = document.createElement('div');
    arrowLabel.textContent = 'Schmelzen →';
    arrowLabel.style.cssText = 'font-size:12px;color:#cbd5e1;';
    const progTrack = document.createElement('div');
    progTrack.style.cssText = 'width:72px;height:10px;background:#0f172a;border-radius:4px;overflow:hidden;';
    this.furnaceProgressBar = document.createElement('div');
    this.furnaceProgressBar.style.cssText = 'height:100%;background:#22c55e;width:0%;';
    progTrack.appendChild(this.furnaceProgressBar);
    midCol.append(arrowLabel, progTrack);

    const outSlot = this.createRawSlot(f.output, (btn, shift) => {
      if (!f.output) return;
      if (shift) {
        const leftover = this.inventory.addStack(f.output);
        f.output = leftover > 0 ? { ...f.output, count: leftover } : null;
      } else if (btn === 'left' && !this.cursor) {
        this.cursor = f.output;
        f.output = null;
      } else if (btn === 'left' && this.cursor && this.cursor.itemId === f.output.itemId) {
        const max = getItemDef(this.cursor.itemId)?.maxStack ?? 64;
        const move = Math.min(max - this.cursor.count, f.output.count);
        this.cursor.count += move;
        f.output.count -= move;
        if (f.output.count <= 0) f.output = null;
      }
      this.render();
    });
    outSlot.id = 'furnace-output-slot';
    this.furnaceOutSlot = outSlot;

    wrap.append(leftCol, midCol, outSlot);
    this.panel.appendChild(wrap);
    this.refreshDynamicProgress();
  }

  private renderChestTop(): void {
    const chest = this.activeChest;
    if (!chest) return;
    this.panel.appendChild(
      this.buildGrid(9, 27, (idx) =>
        this.createRawSlot(chest.slots[idx] ?? null, (button, shift) => {
          if (shift && chest.slots[idx]) {
            const leftover = this.inventory.addStack(chest.slots[idx]);
            chest.slots[idx] = leftover > 0 ? { ...chest.slots[idx], count: leftover } : null;
          } else {
            this.handleArraySlotClick(chest.slots, idx, button);
          }
          this.render();
        }),
      ),
    );
  }

  private makeInvSlot(
    kind: InventoryContainerKind,
    index: number,
    placeholder?: string,
  ): HTMLElement {
    const stack = this.inventory.getArray(kind)[index] ?? null;
    const slot = this.createRawSlot(
      stack,
      (button, shift) => {
        if (shift && stack && this.mode === 'furnace' && this.activeFurnace) {
          const isSmeltable = getSmeltResult(stack.itemId) !== undefined;
          const isFuel = (getItemDef(stack.itemId)?.fuelSeconds ?? 0) > 0;
          if (isSmeltable && !this.activeFurnace.input) {
            this.activeFurnace.input = stack;
            this.inventory.getArray(kind)[index] = null;
            this.render();
            return;
          }
          if (isFuel && !this.activeFurnace.fuel) {
            this.activeFurnace.fuel = stack;
            this.inventory.getArray(kind)[index] = null;
            this.render();
            return;
          }
        }
        if (shift && stack && this.mode === 'chest' && this.activeChest) {
          const leftover = this.inventory.insertIntoArray(this.activeChest.slots, stack);
          this.inventory.getArray(kind)[index] = leftover > 0 ? { ...stack, count: leftover } : null;
          this.render();
          return;
        }
        this.cursor = this.inventory.clickSlot(kind, index, button, shift, this.cursor);
        this.render();
      },
      placeholder,
    );
    slot.dataset['slotKind'] = kind;
    slot.dataset['slotIndex'] = String(index);
    return slot;
  }

  private handleArraySlotClick(
    arr: (ItemStack | null)[],
    idx: number,
    button: 'left' | 'right',
  ): void {
    arr[idx] = this.clickSingleSlot(arr[idx] ?? null, button);
  }

  private clickSingleSlot(current: ItemStack | null, button: 'left' | 'right'): ItemStack | null {
    if (button === 'right') {
      if (!this.cursor && current) {
        if (current.count === 1) {
          this.cursor = current;
          return null;
        }
        const half = Math.ceil(current.count / 2);
        current.count -= half;
        this.cursor = withStackCount(current, half);
        return current.count > 0 ? current : null;
      }
      if (this.cursor) {
        const max = getItemDef(this.cursor.itemId)?.maxStack ?? 64;
        if (!current) {
          const placed = withStackCount(this.cursor, 1);
          this.cursor.count -= 1;
          if (this.cursor.count <= 0) this.cursor = null;
          return placed;
        }
        if (current.itemId === this.cursor.itemId && current.count < max) {
          current.count += 1;
          this.cursor.count -= 1;
          if (this.cursor.count <= 0) this.cursor = null;
          return current;
        }
      }
      return current;
    }

    if (!this.cursor) {
      this.cursor = current;
      return null;
    }
    if (!current) {
      const placed = this.cursor;
      this.cursor = null;
      return placed;
    }
    const max = getItemDef(this.cursor.itemId)?.maxStack ?? 64;
    if (current.itemId === this.cursor.itemId && max > 1 && current.count < max) {
      const move = Math.min(max - current.count, this.cursor.count);
      current.count += move;
      this.cursor.count -= move;
      if (this.cursor.count <= 0) this.cursor = null;
      return current;
    }
    const swap = current;
    const next = this.cursor;
    this.cursor = swap;
    return next;
  }

  private createRawSlot(
    stack: ItemStack | null,
    onInteract: (button: 'left' | 'right', shift: boolean) => void,
    placeholder?: string,
  ): HTMLElement {
    const slot = document.createElement('div');
    slot.style.cssText =
      'position:relative;width:40px;height:40px;background:#0f172a;border:2px solid #475569;border-radius:4px;display:flex;align-items:center;justify-content:center;cursor:pointer;';
    if (stack) {
      renderSlotContent(slot, stack);
    } else if (placeholder) {
      slot.innerHTML = `<span style="font-size:9px;color:#475569">${placeholder}</span>`;
    }
    slot.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.onSoundClick();
      onInteract(e.button === 2 ? 'right' : 'left', e.shiftKey);
    });
    return slot;
  }

  private buildGrid(
    cols: number,
    count: number,
    factory: (index: number) => HTMLElement,
  ): HTMLElement {
    const grid = document.createElement('div');
    grid.style.cssText = `display:grid;grid-template-columns:repeat(${cols}, 40px);gap:4px;`;
    for (let i = 0; i < count; i++) {
      grid.appendChild(factory(i));
    }
    return grid;
  }

  private updateCursorEl(): void {
    if (!this.cursor) {
      this.cursorEl.style.display = 'none';
      this.cursorEl.innerHTML = '';
      return;
    }
    this.cursorEl.style.display = 'flex';
    renderSlotContent(this.cursorEl, this.cursor);
  }
}
