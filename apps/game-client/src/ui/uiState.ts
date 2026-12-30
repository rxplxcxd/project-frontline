/**
 * Central UI state: which overlay owns the screen, and with it which gameplay controls are shown
 * and which inputs reach the game. Overlays open and close here instead of hiding individual
 * buttons; the touch layer, the input filter and the CSS all read the same state.
 *
 * Several overlays can be open at once (dead and looking at the scoreboard); the one with the
 * highest priority is the current state.
 */

export type UiState =
  | 'NORMAL_GAMEPLAY'
  | 'SCOREBOARD_OPEN'
  | 'MAP_OPEN'
  | 'INVENTORY_OPEN'
  | 'DEATH_SCREEN'
  | 'PAUSE_MENU_OPEN'
  | 'SETTINGS_OPEN'
  | 'MATCH_END_SCREEN'
  | 'MENU';

export interface UiRules {
  /**
   * Gameplay touch controls: all of them, only the overlay's own button (the scoreboard or map
   * button, which then closes it), or none.
   */
  controls: 'all' | 'own' | 'none';
  /** Firing, aiming, reloading, melee, jumping and stance changes reach the game. */
  actions: boolean;
  /** Keyboard / gamepad movement reaches the game (a held scoreboard is a quick look). */
  move: boolean;
  /** Mouse / stick look reaches the game. */
  look: boolean;
  /** The button that belongs to this overlay (kept visible when controls are 'own'). */
  own?: string;
}

export const UI_RULES: Record<UiState, UiRules> = {
  NORMAL_GAMEPLAY: { controls: 'all', actions: true, move: true, look: true },
  // the scoreboard covers the screen: no shooting behind it; with keys you can still walk
  SCOREBOARD_OPEN: { controls: 'own', actions: false, move: true, look: false, own: 'score' },
  // (the map has buttons of its own)
  MAP_OPEN: { controls: 'none', actions: false, move: true, look: false },
  INVENTORY_OPEN: { controls: 'none', actions: false, move: false, look: false },
  DEATH_SCREEN: { controls: 'own', actions: false, move: false, look: false, own: 'score' },
  PAUSE_MENU_OPEN: { controls: 'none', actions: false, move: false, look: false },
  SETTINGS_OPEN: { controls: 'none', actions: false, move: false, look: false },
  MATCH_END_SCREEN: { controls: 'none', actions: false, move: false, look: false },
  MENU: { controls: 'none', actions: false, move: false, look: false },
};

/** Higher wins when several are open. */
const PRIORITY: UiState[] = ['NORMAL_GAMEPLAY', 'DEATH_SCREEN', 'SCOREBOARD_OPEN', 'MAP_OPEN', 'INVENTORY_OPEN', 'PAUSE_MENU_OPEN', 'SETTINGS_OPEN', 'MATCH_END_SCREEN', 'MENU'];

export class UiStateManager {
  private open = new Set<UiState>(['MENU']);
  private listeners = new Set<(s: UiState, prev: UiState) => void>();
  private cur: UiState = 'MENU';

  constructor() {
    if (typeof document !== 'undefined') document.documentElement.dataset.ui = this.cur;
  }

  get state(): UiState {
    return this.cur;
  }

  get rules(): UiRules {
    return UI_RULES[this.cur];
  }

  /** A match is loaded (paused or not). */
  get inMatch(): boolean {
    return !this.open.has('MENU');
  }

  isOpen(s: UiState): boolean {
    return this.open.has(s);
  }

  /** Opens or closes one overlay (idempotent). */
  set(s: UiState, on: boolean): void {
    if (s === 'NORMAL_GAMEPLAY') return;
    if (on === this.open.has(s)) return;
    if (on) this.open.add(s);
    else this.open.delete(s);
    this.recompute();
  }

  /** Into a match: every overlay of the previous screen is gone. */
  enterGameplay(): void {
    this.open.clear();
    this.recompute();
  }

  /** Back to the menus. */
  enterMenu(): void {
    this.open.clear();
    this.open.add('MENU');
    this.recompute();
  }

  onChange(fn: (s: UiState, prev: UiState) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private recompute(): void {
    let next: UiState = 'NORMAL_GAMEPLAY';
    for (const s of PRIORITY) if (this.open.has(s)) next = s;
    if (next === this.cur) return;
    const prev = this.cur;
    this.cur = next;
    if (typeof document !== 'undefined') document.documentElement.dataset.ui = next;
    for (const fn of this.listeners) fn(next, prev);
  }
}

/** The app's one UI state. */
export const uiState = new UiStateManager();
