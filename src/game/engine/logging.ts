/**
 * Effects → battle log.
 *
 * The log is not written by hand at each call site; it is derived from the same
 * effect stream that drives the animations (ARCHITECTURE §3). That guarantees
 * the text can never describe something different from what the player watched
 * happen, and a new ability gets a log line by emitting an effect.
 *
 * Entries store i18n keys plus values, never finished sentences (ADR-010).
 */

import { areaLabel, toLabel } from './board';
import type { Effect, GameState, LogEntry, PlayerSlot } from './types';

/** Ship class ids are i18n keys, so the UI resolves the name in its language. */
function shipKey(state: GameState, owner: PlayerSlot, shipId: string): string {
  const ship = state.players[owner].ships.find((s) => s.id === shipId);
  return ship ? `ship.${ship.shipClass}` : 'ship.destroyer';
}

export function logFromEffects(state: GameState, effects: Effect[]): void {
  for (const effect of effects) {
    const entry = describe(state, effect);
    if (entry) {
      state.log.push({ ...entry, turn: state.turn, round: state.round });
    }
  }
}

function describe(
  state: GameState,
  effect: Effect,
): Omit<LogEntry, 'turn' | 'round'> | null {
  switch (effect.kind) {
    case 'shot': {
      const cell = toLabel(effect.cell);
      const actor = state.players[effect.by].displayName;

      switch (effect.result) {
        case 'sunk':
          return {
            player: effect.by,
            key: 'log.sunk',
            values: { actor, ship: shipKey(state, effect.by === 0 ? 1 : 0, effect.shipId!) },
            tone: effect.by === 0 ? 'good' : 'bad',
          };
        case 'hit':
        // A decoy must read exactly like a real hit. The log is shared state,
        // so telling the truth here would hand the attacker the one piece of
        // information the decoy exists to withhold. The reveal in the replay
        // is where it comes out.
        case 'decoy':
          return {
            player: effect.by,
            key: 'log.hit',
            values: { actor, cell },
            tone: effect.by === 0 ? 'good' : 'bad',
          };
        case 'evaded':
          return { player: effect.by, key: 'log.evaded', values: { cell }, tone: 'neutral' };
        default:
          return {
            player: effect.by,
            key: 'log.miss',
            values: { actor, cell },
            tone: 'neutral',
          };
      }
    }

    case 'mine':
      return {
        player: effect.owner,
        key: 'log.mine',
        values: { cell: toLabel(effect.cell) },
        tone: 'system',
      };

    case 'radar':
      return {
        player: effect.by,
        key: effect.unreliable ? 'log.radarUnreliable' : 'log.radar',
        values: { count: effect.count },
        tone: 'system',
      };

    case 'radarBlocked':
      return { player: effect.by, key: 'log.radarBlocked', tone: 'system' };

    case 'recon':
      return {
        player: effect.by,
        key: 'log.recon',
        values: {
          area: areaLabel(effect.area),
          result: effect.present ? 'log.reconYes' : 'log.reconNo',
        },
        tone: 'system',
      };

    case 'dive':
      return { player: effect.owner, key: 'log.dive', tone: 'system' };
    case 'surface':
      return { player: effect.owner, key: 'log.surface', tone: 'system' };
    case 'smoke':
      return { player: effect.owner, key: 'log.smoke', tone: 'system' };
    case 'repair':
      return { player: effect.owner, key: 'log.repair', tone: 'system' };
    case 'extraTurn':
      return { player: effect.player, key: 'log.extraTurn', tone: 'good' };

    // Already logged where they are decided, or intentionally silent:
    // armorAbsorb would reveal a hull, energy ticks would drown the feed.
    default:
      return null;
  }
}
