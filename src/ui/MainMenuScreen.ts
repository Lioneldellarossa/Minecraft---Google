import type { WorldMeta } from '../storage/WorldStorage';

export interface NewWorldFormOptions {
  readonly name: string;
  readonly seed: number;
  readonly gameMode: 'survival' | 'creative';
  readonly keepInventory: boolean;
}

export interface MainMenuHandlers {
  onCreateWorld(opts: NewWorldFormOptions): void;
  onLoadWorld(worldId: string): void;
  onDeleteWorld(worldId: string): Promise<void>;
}

export class MainMenuScreen {
  private readonly root: HTMLElement;
  private readonly worldListEl: HTMLElement;
  private readonly nameInput: HTMLInputElement;
  private readonly seedInput: HTMLInputElement;
  private readonly modeSelect: HTMLSelectElement;
  private readonly keepInvCheck: HTMLInputElement;
  private readonly handlers: MainMenuHandlers;

  public constructor(parent: HTMLElement, handlers: MainMenuHandlers) {
    this.handlers = handlers;

    this.root = document.createElement('div');
    this.root.id = 'main-menu';
    this.root.style.cssText =
      'position:absolute;inset:0;z-index:100;background:linear-gradient(180deg,#0f172a 0%,#1e293b 55%,#14532d 100%);display:flex;align-items:center;justify-content:center;font-family:monospace;color:#f8fafc;padding:24px;';

    const card = document.createElement('div');
    card.style.cssText =
      'width:min(860px,96vw);background:rgba(15,23,42,0.92);border:2px solid #475569;border-radius:10px;padding:24px;box-shadow:0 24px 60px rgba(0,0,0,0.65);display:grid;grid-template-columns:1fr 1fr;gap:24px;';

    const header = document.createElement('div');
    header.style.cssText = 'grid-column:1 / -1;text-align:center;border-bottom:1px solid #334155;padding-bottom:14px;';
    header.innerHTML =
      '<h1 style="margin:0;font-size:38px;letter-spacing:2px;color:#4ade80;text-shadow:2px 2px 0 #052e16">VOXELCRAFT</h1><div style="margin-top:4px;font-size:13px;color:#94a3b8">Prozedurale 3D-Voxel-Sandbox</div>';
    card.appendChild(header);

    // Left column: Create New World
    const createCol = document.createElement('div');
    createCol.style.cssText = 'display:flex;flex-direction:column;gap:12px;';
    createCol.innerHTML = '<h2 style="margin:0;font-size:18px;color:#e2e8f0">Neue Welt erstellen</h2>';

    this.nameInput = document.createElement('input');
    this.nameInput.id = 'world-name-input';
    this.nameInput.type = 'text';
    this.nameInput.value = 'Meine Welt';
    this.nameInput.placeholder = 'Weltname';
    this.nameInput.style.cssText =
      'padding:8px 10px;background:#0f172a;color:#f8fafc;border:1px solid #475569;border-radius:4px;font-family:monospace;';

    this.seedInput = document.createElement('input');
    this.seedInput.id = 'world-seed-input';
    this.seedInput.type = 'text';
    this.seedInput.value = '1337';
    this.seedInput.placeholder = 'Seed (Zahl oder leer für Zufall)';
    this.seedInput.style.cssText =
      'padding:8px 10px;background:#0f172a;color:#f8fafc;border:1px solid #475569;border-radius:4px;font-family:monospace;';

    this.modeSelect = document.createElement('select');
    this.modeSelect.id = 'world-mode-select';
    this.modeSelect.innerHTML =
      '<option value="survival">Spielmodus: Überleben</option><option value="creative">Spielmodus: Kreativ</option>';
    this.modeSelect.style.cssText =
      'padding:8px 10px;background:#0f172a;color:#f8fafc;border:1px solid #475569;border-radius:4px;font-family:monospace;';

    const keepRow = document.createElement('label');
    keepRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;';
    this.keepInvCheck = document.createElement('input');
    this.keepInvCheck.id = 'world-keep-inv';
    this.keepInvCheck.type = 'checkbox';
    keepRow.append(this.keepInvCheck, document.createTextNode('Inventar bei Tod behalten'));

    const createBtn = document.createElement('button');
    createBtn.id = 'create-world-btn';
    createBtn.textContent = 'Welt erstellen & spielen';
    createBtn.style.cssText =
      'margin-top:6px;padding:11px 16px;background:#22c55e;color:#052e16;font-weight:bold;border:2px solid #86efac;border-radius:6px;cursor:pointer;font-family:monospace;font-size:14px;';
    createBtn.onclick = () => {
      const name = this.nameInput.value.trim() || 'Neue Welt';
      const rawSeed = this.seedInput.value.trim();
      const seed = rawSeed ? (Number(rawSeed) || Math.abs(rawSeed.split('').reduce((a, c) => ((a << 5) - a + c.charCodeAt(0)) | 0, 0))) : Math.floor(Math.random() * 999999);
      const gameMode = this.modeSelect.value === 'creative' ? 'creative' : 'survival';
      this.handlers.onCreateWorld({
        name,
        seed,
        gameMode,
        keepInventory: this.keepInvCheck.checked,
      });
    };

    createCol.append(
      this.labelWrap('Weltname', this.nameInput),
      this.labelWrap('Welt-Seed', this.seedInput),
      this.labelWrap('Spielmodus', this.modeSelect),
      keepRow,
      createBtn,
    );

    // Right column: Saved Worlds List
    const listCol = document.createElement('div');
    listCol.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
    listCol.innerHTML = '<h2 style="margin:0;font-size:18px;color:#e2e8f0">Gespeicherte Welten</h2>';

    this.worldListEl = document.createElement('div');
    this.worldListEl.id = 'saved-worlds-list';
    this.worldListEl.style.cssText =
      'display:flex;flex-direction:column;gap:8px;max-height:280px;overflow-y:auto;padding-right:4px;';
    listCol.appendChild(this.worldListEl);

    card.append(createCol, listCol);
    this.root.appendChild(card);
    parent.appendChild(this.root);
  }

  private labelWrap(text: string, child: HTMLElement): HTMLElement {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:12px;color:#cbd5e1;';
    const lbl = document.createElement('span');
    lbl.textContent = text;
    wrap.append(lbl, child);
    return wrap;
  }

  public show(worlds: readonly WorldMeta[]): void {
    this.root.style.display = 'flex';
    this.renderWorlds(worlds);
  }

  public hide(): void {
    this.root.style.display = 'none';
  }

  public renderWorlds(worlds: readonly WorldMeta[]): void {
    this.worldListEl.innerHTML = '';
    if (worlds.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = 'Noch keine gespeicherten Welten vorhanden.';
      empty.style.cssText =
        'padding:18px;text-align:center;color:#64748b;background:#0f172a;border:1px dashed #334155;border-radius:6px;font-size:13px;';
      this.worldListEl.appendChild(empty);
      return;
    }

    for (const w of worlds) {
      const row = document.createElement('div');
      row.dataset['worldId'] = w.id;
      row.style.cssText =
        'display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:#0f172a;border:1px solid #334155;border-radius:6px;gap:8px;';

      const info = document.createElement('div');
      const modeText = w.gameMode === 'creative' ? 'Kreativ' : 'Überleben';
      info.innerHTML = `<div style="font-weight:bold;color:#f8fafc;font-size:14px">${w.name}</div><div style="font-size:11px;color:#94a3b8">Seed: ${w.seed} • ${modeText}</div>`;

      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex;gap:6px;';

      const loadBtn = document.createElement('button');
      loadBtn.className = 'load-world-btn';
      loadBtn.textContent = 'Laden';
      loadBtn.style.cssText =
        'padding:6px 12px;background:#3b82f6;color:#fff;border:none;border-radius:4px;cursor:pointer;font-family:monospace;font-size:12px;';
      loadBtn.onclick = () => this.handlers.onLoadWorld(w.id);

      const delBtn = document.createElement('button');
      delBtn.className = 'delete-world-btn';
      delBtn.textContent = 'Löschen';
      delBtn.style.cssText =
        'padding:6px 10px;background:#dc2626;color:#fff;border:none;border-radius:4px;cursor:pointer;font-family:monospace;font-size:12px;';
      delBtn.onclick = () => {
        void this.handlers.onDeleteWorld(w.id);
      };

      btns.append(loadBtn, delBtn);
      row.append(info, btns);
      this.worldListEl.appendChild(row);
    }
  }
}
