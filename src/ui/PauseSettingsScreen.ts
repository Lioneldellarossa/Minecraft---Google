import type { GameSettings } from '../engine/Settings';

export interface PauseMenuHandlers {
  onResume(): void;
  onSaveManual(): Promise<void>;
  onSettingsChanged(next: GameSettings): void;
  onSaveAndQuit(): Promise<void>;
}

export class PauseSettingsScreen {
  private readonly backdrop: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly handlers: PauseMenuHandlers;
  private settings: GameSettings;
  private openState = false;
  private view: 'pause' | 'settings' = 'pause';
  private saveBanner = '';

  public constructor(
    parent: HTMLElement,
    initialSettings: GameSettings,
    handlers: PauseMenuHandlers,
  ) {
    this.settings = { ...initialSettings };
    this.handlers = handlers;

    this.backdrop = document.createElement('div');
    this.backdrop.id = 'pause-modal';
    this.backdrop.style.cssText =
      'display:none;position:absolute;inset:0;z-index:90;background:rgba(2,6,23,0.72);align-items:center;justify-content:center;font-family:monospace;color:#f8fafc;';

    this.panel = document.createElement('div');
    this.panel.style.cssText =
      'width:min(440px,92vw);background:#1e293b;border:2px solid #64748b;border-radius:8px;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,0.7);display:flex;flex-direction:column;gap:12px;';
    this.backdrop.appendChild(this.panel);
    parent.appendChild(this.backdrop);
  }

  public isOpen(): boolean {
    return this.openState;
  }

  public open(currentSettings: GameSettings): void {
    this.settings = { ...currentSettings };
    this.openState = true;
    this.view = 'pause';
    this.saveBanner = '';
    this.backdrop.style.display = 'flex';
    this.render();
  }

  public close(): void {
    this.openState = false;
    this.backdrop.style.display = 'none';
  }

  private render(): void {
    this.panel.innerHTML = '';
    if (this.view === 'pause') {
      const title = document.createElement('h2');
      title.textContent = 'Spiel pausiert';
      title.style.cssText = 'margin:0 0 6px;text-align:center;font-size:22px;';
      this.panel.appendChild(title);

      if (this.saveBanner) {
        const msg = document.createElement('div');
        msg.id = 'save-status-banner';
        msg.textContent = this.saveBanner;
        msg.style.cssText =
          'padding:6px 10px;background:#14532d;color:#bbf7d0;border-radius:4px;text-align:center;font-size:12px;';
        this.panel.appendChild(msg);
      }

      this.panel.append(
        this.makeBtn('resume-btn', 'Weiterspielen', '#22c55e', '#052e16', () => {
          this.close();
          this.handlers.onResume();
        }),
        this.makeBtn('save-world-btn', 'Welt speichern', '#3b82f6', '#ffffff', () => {
          void this.handlers.onSaveManual().then(() => {
            this.saveBanner = 'Welt erfolgreich gespeichert!';
            this.render();
          });
        }),
        this.makeBtn('open-settings-btn', 'Einstellungen', '#475569', '#f8fafc', () => {
          this.view = 'settings';
          this.render();
        }),
        this.makeBtn('quit-menu-btn', 'Speichern & Hauptmenü', '#dc2626', '#ffffff', () => {
          void this.handlers.onSaveAndQuit();
        }),
      );
      return;
    }

    const title = document.createElement('h2');
    title.textContent = 'Einstellungen';
    title.style.cssText = 'margin:0 0 6px;text-align:center;font-size:20px;';
    this.panel.appendChild(title);

    this.panel.append(
      this.makeSlider('setting-rd', 'Sichtweite (Chunks)', 4, 12, 1, this.settings.renderDistance, (v) => {
        this.settings.renderDistance = v;
        this.handlers.onSettingsChanged({ ...this.settings });
      }),
      this.makeSlider('setting-fov', 'Sichtfeld (FOV)', 60, 110, 1, this.settings.fov, (v) => {
        this.settings.fov = v;
        this.handlers.onSettingsChanged({ ...this.settings });
      }),
      this.makeSlider(
        'setting-sens',
        'Maus-Sensitivität',
        5,
        60,
        1,
        Math.round(this.settings.mouseSensitivity * 10000),
        (v) => {
          this.settings.mouseSensitivity = v / 10000;
          this.handlers.onSettingsChanged({ ...this.settings });
        },
      ),
      this.makeSlider(
        'setting-vol',
        'Lautstärke (%)',
        0,
        100,
        5,
        Math.round(this.settings.masterVolume * 100),
        (v) => {
          this.settings.masterVolume = v / 100;
          this.handlers.onSettingsChanged({ ...this.settings });
        },
      ),
      this.makeCheckbox('setting-ao', 'Ambient Occlusion (Weiche Ecken-Schatten)', this.settings.aoEnabled, (checked) => {
        this.settings.aoEnabled = checked;
        this.handlers.onSettingsChanged({ ...this.settings });
      }),
      this.makeCheckbox('setting-clouds', '3D-Wolken anzeigen', this.settings.cloudsEnabled, (checked) => {
        this.settings.cloudsEnabled = checked;
        this.handlers.onSettingsChanged({ ...this.settings });
      }),
      this.makeCheckbox('setting-keepinv', 'Inventar bei Tod behalten', this.settings.keepInventory, (checked) => {
        this.settings.keepInventory = checked;
        this.handlers.onSettingsChanged({ ...this.settings });
      }),
      this.makeBtn('settings-back-btn', 'Zurück', '#334155', '#f8fafc', () => {
        this.view = 'pause';
        this.render();
      }),
    );
  }

  private makeBtn(
    id: string,
    label: string,
    bg: string,
    fg: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.id = id;
    btn.textContent = label;
    btn.style.cssText = `padding:10px 14px;background:${bg};color:${fg};font-family:monospace;font-size:14px;font-weight:bold;border:none;border-radius:6px;cursor:pointer;`;
    btn.onclick = onClick;
    return btn;
  }

  private makeSlider(
    id: string,
    label: string,
    min: number,
    max: number,
    step: number,
    value: number,
    onChange: (val: number) => void,
  ): HTMLElement {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:12px;';
    const top = document.createElement('div');
    top.style.cssText = 'display:flex;justify-content:space-between;';
    const valSpan = document.createElement('span');
    valSpan.textContent = String(value);
    const lbl = document.createElement('span');
    lbl.textContent = label;
    top.append(lbl, valSpan);

    const input = document.createElement('input');
    input.id = id;
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.oninput = () => {
      const next = Number(input.value);
      valSpan.textContent = String(next);
      onChange(next);
    };
    wrap.append(top, input);
    return wrap;
  }

  private makeCheckbox(
    id: string,
    label: string,
    checked: boolean,
    onChange: (val: boolean) => void,
  ): HTMLElement {
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;';
    const input = document.createElement('input');
    input.id = id;
    input.type = 'checkbox';
    input.checked = checked;
    input.onchange = () => onChange(input.checked);
    row.append(input, document.createTextNode(label));
    return row;
  }
}
