import { describe, expect, it } from 'vitest';
import { UI_RULES, UiStateManager } from '../../apps/game-client/src/ui/uiState';

describe('UI state', () => {
  it('starts in the menu, a match makes it normal gameplay with every control', () => {
    const u = new UiStateManager();
    expect(u.state).toBe('MENU');
    u.enterGameplay();
    expect(u.state).toBe('NORMAL_GAMEPLAY');
    expect(u.rules).toEqual(UI_RULES.NORMAL_GAMEPLAY);
    expect(u.rules.controls).toBe('all');
    expect(u.rules.actions).toBe(true);
  });

  it('the scoreboard hides the gameplay controls and blocks shooting, closing restores them', () => {
    const u = new UiStateManager();
    u.enterGameplay();
    const seen: string[] = [];
    u.onChange((s) => seen.push(s));
    u.set('SCOREBOARD_OPEN', true);
    expect(u.state).toBe('SCOREBOARD_OPEN');
    expect(u.rules.controls).toBe('own');
    expect(u.rules.own).toBe('score');
    expect(u.rules.actions).toBe(false);
    expect(u.rules.look).toBe(false);
    u.set('SCOREBOARD_OPEN', true); // idempotent
    u.set('SCOREBOARD_OPEN', false);
    expect(u.state).toBe('NORMAL_GAMEPLAY');
    expect(seen).toEqual(['SCOREBOARD_OPEN', 'NORMAL_GAMEPLAY']);
  });

  it('overlays stack by priority: pause over scoreboard over death', () => {
    const u = new UiStateManager();
    u.enterGameplay();
    u.set('DEATH_SCREEN', true);
    u.set('SCOREBOARD_OPEN', true);
    expect(u.state).toBe('SCOREBOARD_OPEN');
    u.set('PAUSE_MENU_OPEN', true);
    expect(u.state).toBe('PAUSE_MENU_OPEN');
    expect(u.rules.controls).toBe('none');
    u.set('PAUSE_MENU_OPEN', false);
    u.set('SCOREBOARD_OPEN', false);
    expect(u.state).toBe('DEATH_SCREEN');
    u.set('DEATH_SCREEN', false);
    expect(u.state).toBe('NORMAL_GAMEPLAY');
  });

  it('no overlay lets a shot through', () => {
    for (const [s, r] of Object.entries(UI_RULES)) if (s !== 'NORMAL_GAMEPLAY') expect(r.actions, s).toBe(false);
  });
});
