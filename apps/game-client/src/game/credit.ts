import { applyMatch, type Profile, type ProgressReport } from '@frontline/game-core';
import type { LocalSession } from './session';
import { askToStay, freshen, saveProfile } from '../core/store';
import type { MatchSummary } from './game';

/**
 * Books a match on the profile; null if it is on the books already. Online results count too
 * (cosmetic progression only; see SECURITY.md). Also used for a match the device cut short: what
 * was earned until then stays.
 */
export function credit(profile: Profile, m: MatchSummary): ProgressReport | null {
  const s = m.session;
  // whatever another window has booked meanwhile counts too
  freshen(profile);
  const report = applyMatch(profile, {
    id: s.id,
    mode: s.mode.id,
    map: s.map.id,
    operation: s.scenario.operation.id,
    faction: m.me.faction,
    outcome: m.outcome,
    stats: m.stats,
    duration: m.duration,
    place: m.place,
    round: m.session.horde?.stood,
    worth: 'match' in m.session ? (m.session as LocalSession).match.raid?.away.get(m.me.id)?.worth : undefined,
  });
  if (report) saveProfile(profile), askToStay();
  return report;
}
