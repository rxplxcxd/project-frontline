import { applyMatch, type Profile, type ProgressReport } from '@frontline/game-core';
import { saveProfile } from '../core/store';
import type { MatchSummary } from './game';

/**
 * Books a match on the profile. Online results count too (cosmetic progression only; see SECURITY.md).
 * Also used for a match the device cut short: what was earned until then stays.
 */
export function credit(profile: Profile, m: MatchSummary): ProgressReport {
  const s = m.session;
  const report = applyMatch(profile, {
    mode: s.mode.id,
    map: s.map.id,
    operation: s.scenario.operation.id,
    faction: m.me.faction,
    won: m.won,
    draw: m.draw,
    stats: m.me.stats,
    weaponKills: m.weaponKills,
    weaponXp: m.weaponXp,
    duration: m.duration,
  });
  saveProfile(profile);
  return report;
}
