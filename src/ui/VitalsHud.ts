import type { SurvivalState } from '../gameplay/PlayerSurvival';

export class VitalsHud {
  private readonly container: HTMLElement;
  private readonly heartsRow: HTMLElement;
  private readonly hungerRow: HTMLElement;
  private readonly oxygenRow: HTMLElement;
  private readonly damageVignette: HTMLElement;
  private lastSig = '';

  public constructor(parent: HTMLElement) {
    this.damageVignette = document.createElement('div');
    this.damageVignette.style.cssText =
      'position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle,transparent 50%,rgba(220,38,38,0.55) 100%);opacity:0;transition:opacity 0.1s;';
    parent.appendChild(this.damageVignette);

    this.container = document.createElement('div');
    this.container.id = 'vitals-hud';
    this.container.style.cssText =
      'position:absolute;bottom:80px;left:50%;transform:translateX(-50%);width:436px;display:flex;flex-direction:column;gap:4px;pointer-events:none;';

    this.oxygenRow = document.createElement('div');
    this.oxygenRow.style.cssText = 'display:none;justify-content:flex-end;gap:2px;';

    const barRow = document.createElement('div');
    barRow.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';

    this.heartsRow = document.createElement('div');
    this.heartsRow.style.cssText = 'display:flex;gap:2px;';

    this.hungerRow = document.createElement('div');
    this.hungerRow.style.cssText = 'display:flex;gap:2px;';

    barRow.append(this.heartsRow, this.hungerRow);
    this.container.append(this.oxygenRow, barRow);
    parent.appendChild(this.container);
  }

  public update(vitals: SurvivalState, gameMode: 'survival' | 'creative'): void {
    this.damageVignette.style.opacity = vitals.hurtFlashTimer > 0 ? '1' : '0';

    if (gameMode === 'creative') {
      this.container.style.display = 'none';
      return;
    }
    this.container.style.display = 'flex';

    const sig = `${vitals.health}|${vitals.hunger}|${Math.ceil(vitals.oxygen)}`;
    if (sig === this.lastSig) return;
    this.lastSig = sig;

    this.heartsRow.innerHTML = '';
    for (let i = 0; i < 10; i++) {
      const pip = document.createElement('span');
      const hp = vitals.health - i * 2;
      pip.textContent = '♥';
      pip.style.cssText = `font-size:15px;line-height:1;text-shadow:1px 1px 0 #000;color:${
        hp >= 2 ? '#ef4444' : hp === 1 ? '#fca5a5' : '#334155'
      };`;
      this.heartsRow.appendChild(pip);
    }

    this.hungerRow.innerHTML = '';
    for (let i = 0; i < 10; i++) {
      const pip = document.createElement('span');
      const hg = vitals.hunger - i * 2;
      pip.style.cssText = `display:inline-flex;width:13px;height:13px;align-items:center;justify-content:center;opacity:${
        hg >= 2 ? '1' : hg === 1 ? '0.65' : '0.28'
      };`;
      pip.innerHTML = `<svg width="13" height="13" viewBox="0 0 12 12"><rect x="2" y="2" width="6" height="6" rx="1" fill="${
        hg >= 1 ? '#b45309' : '#475569'
      }"/><rect x="7" y="7" width="3" height="3" fill="#fef3c7"/></svg>`;
      this.hungerRow.appendChild(pip);
    }

    if (vitals.oxygen < vitals.maxOxygen) {
      this.oxygenRow.style.display = 'flex';
      this.oxygenRow.innerHTML = '';
      const bubbles = Math.ceil(vitals.oxygen / 2);
      for (let i = 0; i < 10; i++) {
        const b = document.createElement('span');
        b.textContent = '●';
        b.style.cssText = `font-size:12px;text-shadow:1px 1px 0 #000;color:${
          i < bubbles ? '#38bdf8' : 'rgba(15,23,42,0.45)'
        };`;
        this.oxygenRow.appendChild(b);
      }
    } else {
      this.oxygenRow.style.display = 'none';
    }
  }
}

export class DeathScreen {
  private readonly backdrop: HTMLElement;
  private readonly causeEl: HTMLElement;

  public constructor(parent: HTMLElement, onRespawn: () => void, onMainMenu?: () => void) {
    this.backdrop = document.createElement('div');
    this.backdrop.id = 'death-screen';
    this.backdrop.style.cssText =
      'display:none;position:absolute;inset:0;background:rgba(127,29,29,0.72);z-index:55;flex-direction:column;align-items:center;justify-content:center;gap:16px;font-family:monospace;color:#fff;';

    const title = document.createElement('h1');
    title.textContent = 'Du bist gestorben!';
    title.style.cssText = 'margin:0;font-size:36px;text-shadow:2px 2px 0 #000;';

    this.causeEl = document.createElement('div');
    this.causeEl.style.cssText = 'font-size:15px;color:#fecaca;';

    const respawnBtn = document.createElement('button');
    respawnBtn.id = 'respawn-btn';
    respawnBtn.textContent = 'Wiederbeleben';
    respawnBtn.style.cssText =
      'padding:10px 26px;font-size:16px;font-family:monospace;background:#22c55e;color:#052e16;font-weight:bold;border:2px solid #86efac;border-radius:6px;cursor:pointer;';
    respawnBtn.onclick = () => onRespawn();

    this.backdrop.append(title, this.causeEl, respawnBtn);

    if (onMainMenu) {
      const menuBtn = document.createElement('button');
      menuBtn.textContent = 'Hauptmenü';
      menuBtn.style.cssText =
        'padding:8px 20px;font-size:14px;font-family:monospace;background:#334155;color:#f8fafc;border:1px solid #64748b;border-radius:6px;cursor:pointer;';
      menuBtn.onclick = () => onMainMenu();
      this.backdrop.appendChild(menuBtn);
    }

    parent.appendChild(this.backdrop);
  }

  public show(cause: string): void {
    this.causeEl.textContent = cause || 'Unbekannte Ursache';
    this.backdrop.style.display = 'flex';
  }

  public hide(): void {
    this.backdrop.style.display = 'none';
  }
}
