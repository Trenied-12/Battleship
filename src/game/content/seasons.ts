/**
 * Seasons.
 *
 * A season is a period during which one new ability is live. The structure is
 * deliberately thin — what makes seasons cheap here is not this file, it is
 * that abilities live in a registry and every consumer iterates it (ADR-006).
 *
 * Running the next season means: write the ability file, register it with
 * `season: 2`, add a SEASONS entry, bump ACTIVE_SEASON. Nothing else changes.
 */

import type { AbilityId } from '../engine/types';

export interface SeasonDefinition {
  id: number;
  /** i18n key for the season's name. */
  nameKey: string;
  /** The ability this season introduced. */
  ability: AbilityId;
}

export const SEASONS: SeasonDefinition[] = [
  { id: 1, nameKey: 'season.s1', ability: 'cloakShield' },
];

/**
 * The season currently running.
 *
 * A constant rather than a date range on purpose: a season that rolls over on
 * its own would change the rules of a match already in progress, and any replay
 * recorded before the switch would play back under rules it was never recorded
 * with. Rollover is an operator action, and it ships with a version bump.
 */
export const ACTIVE_SEASON = 1;

/** True when an ability's season has started. Base abilities always pass. */
export function seasonUnlocked(season: number | undefined): boolean {
  return season === undefined || season <= ACTIVE_SEASON;
}

export function currentSeason(): SeasonDefinition | undefined {
  return SEASONS.find((s) => s.id === ACTIVE_SEASON);
}
