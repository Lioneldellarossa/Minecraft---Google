import type { PlayerInput } from '../physics/PlayerPhysics';

export class InputManager {
  private readonly keysDown = new Set<string>();
  private jumpEdgePending = false;
  private leftMouseDown = false;
  private rightMouseEdge = false;
  private rightMouseDown = false;
  private lookDx = 0;
  private lookDy = 0;
  private hotbarSlotCallback: ((index: number) => void) | null = null;
  private hotbarDeltaCallback: ((delta: number) => void) | null = null;
  private pointerLocked = false;
  private readonly targetElement: HTMLElement;
  private sensitivity = 0.0022;

  public constructor(targetElement: HTMLElement) {
    this.targetElement = targetElement;
    this.bindListeners();
  }

  public setSensitivity(value: number): void {
    this.sensitivity = value;
  }

  public getSensitivity(): number {
    return this.sensitivity;
  }

  public isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  public requestPointerLock(): void {
    if (typeof this.targetElement.requestPointerLock === 'function') {
      try {
        this.targetElement.requestPointerLock();
      } catch {
        // Ignore in headless environments where Pointer Lock is restricted
      }
    }
  }

  public onHotbarSelect(cb: (index: number) => void, onWheel: (delta: number) => void): void {
    this.hotbarSlotCallback = cb;
    this.hotbarDeltaCallback = onWheel;
  }

  public consumeLookDelta(): { readonly dx: number; readonly dy: number } {
    const dx = this.lookDx * this.sensitivity;
    const dy = this.lookDy * this.sensitivity;
    this.lookDx = 0;
    this.lookDy = 0;
    return { dx, dy };
  }

  public readPlayerInput(): PlayerInput {
    const jumpEdge = this.jumpEdgePending;
    this.jumpEdgePending = false;
    return {
      forward: this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp'),
      backward: this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown'),
      left: this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft'),
      right: this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight'),
      jump: this.keysDown.has('Space'),
      sneak: this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight'),
      sprint: this.keysDown.has('ControlLeft') || this.keysDown.has('KeyR'),
      jumpEdge,
    };
  }

  public isLeftMouseDown(): boolean {
    return this.leftMouseDown;
  }

  public isRightMouseDown(): boolean {
    return this.rightMouseDown;
  }

  public consumeRightClick(): boolean {
    const clicked = this.rightMouseEdge;
    this.rightMouseEdge = false;
    return clicked;
  }

  public clearKeys(): void {
    this.keysDown.clear();
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.rightMouseEdge = false;
    this.jumpEdgePending = false;
  }

  private bindListeners(): void {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !this.keysDown.has('Space')) {
        this.jumpEdgePending = true;
      }
      this.keysDown.add(e.code);
      if (e.code.startsWith('Digit') && e.code.length === 6) {
        const num = Number(e.code[5]);
        if (num >= 1 && num <= 9) {
          this.hotbarSlotCallback?.(num - 1);
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.clearKeys();
    });

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === this.targetElement;
    });

    window.addEventListener('mousemove', (e) => {
      if (this.pointerLocked) {
        this.lookDx += e.movementX;
        this.lookDy += e.movementY;
      }
    });

    this.targetElement.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.leftMouseDown = true;
      } else if (e.button === 2) {
        this.rightMouseDown = true;
        this.rightMouseEdge = true;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.leftMouseDown = false;
      } else if (e.button === 2) {
        this.rightMouseDown = false;
      }
    });

    this.targetElement.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (e.deltaY !== 0) {
          this.hotbarDeltaCallback?.(e.deltaY > 0 ? 1 : -1);
        }
      },
      { passive: true },
    );
  }
}
