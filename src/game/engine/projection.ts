/**
 * Fog of war.
 *
 * Turns the authoritative full state into what a single player is allowed to
 * know. Two reasons this exists as real code rather than as UI discipline:
 *
 *  1. In online play the client must never even receive the enemy fleet.
 *  2. The offline AI is handed a projection too, so it is structurally
 *     incapable of cheating — a much stronger guarantee than "the AI code
 *     promises not to look".
 */

import { otherSlot } from './state';
import type {
  CellIndex,
  CellMark,
  Effect,
  GameState,
  PlayerSlot,
  PlayerState,
  Ship,
  ShipClass,
} from './types';

/** What the viewer knows about the enemy fleet. */
export interface OpponentView {
  id: string;
  displayName: string;
  energy: number;
  shipsTotal: number;
  shipsRemaining: number;
  /** Only ships already sunk are revealed, hull and all. */
  sunkShips: { id: string; shipClass: ShipClass; cells: CellIndex[] }[];
  /** Smoke is visible from across the water — deploying it costs you concealment. */
  visibleSmoke: CellIndex[];
  /** Enemy loadout is public so counter-play is possible. */
  gadgets: PlayerState['gadgets'];
  /**
   * Where the enemy has fired on YOUR board. Safe to expose: you can see the
   * splashes in your own water, and you already know your own fleet.
   */
  shotsAtMe: Record<CellIndex, CellMark>;
}

export interface PlayerView {
  gameId: string;
  phase: GameState['phase'];
  round: number;
  turn: number;
  weather: GameState['weather'];
  isMyTurn: boolean;
  winner: PlayerSlot | null;
  endReason: GameState['endReason'];
  log: GameState['log'];

  /** Your own side, complete. */
  me: PlayerState;
  /** Everything you have earned the right to know about the other side. */
  opponent: OpponentView;
}

export function projectState(state: GameState, viewer: PlayerSlot): PlayerView {
  const me = state.players[viewer];
  const them = state.players[otherSlot(viewer)];

  const sunkShips = them.ships
    .filter((s) => s.sunk)
    .map((s) => ({ id: s.id, shipClass: s.shipClass, cells: s.cells.slice() }));

  const visibleSmoke: CellIndex[] = [];
  for (const zone of them.fogZones) {
    if (state.round < zone.until) visibleSmoke.push(...zone.cells);
  }

  return {
    gameId: state.id,
    phase: state.phase,
    round: state.round,
    turn: state.turn,
    weather: state.weather,
    isMyTurn: state.activePlayer === viewer && state.phase === 'battle',
    winner: state.winner,
    endReason: state.endReason,
    log: state.log,
    me,
    opponent: {
      id: them.id,
      displayName: them.displayName,
      energy: them.energy,
      shipsTotal: them.ships.length,
      shipsRemaining: them.ships.filter((s) => !s.sunk).length,
      sunkShips,
      visibleSmoke: [...new Set(visibleSmoke)],
      gadgets: them.gadgets.slice(),
      shotsAtMe: { ...them.intel.marks },
    },
  };
}

/**
 * Filters and rewrites the effect stream for one viewer.
 *
 * The subtle one is `decoy`: the attacker must be told "Treffer!" and nothing
 * else, or the whole point of a decoy evaporates. The defender sees the truth
 * because it is their own decoy going off.
 */
export function projectEffects(effects: Effect[], viewer: PlayerSlot): Effect[] {
  const out: Effect[] = [];

  for (const effect of effects) {
    switch (effect.kind) {
      case 'shot':
        if (effect.result === 'decoy' && effect.by === viewer) {
          // Lie to the attacker — deliberately, and only here.
          out.push({ ...effect, result: 'hit' });
        } else {
          out.push(effect);
        }
        break;

      // Armour soaking a hit would reveal that a ship sits on that cell.
      case 'armorAbsorb':
        if (effect.owner === viewer) out.push(effect);
        break;

      // Diving is a stealth move; the enemy must not see it happen.
      case 'dive':
      case 'surface':
        if (effect.owner === viewer) out.push(effect);
        break;

      // A raised shield names one of the owner's ships. Passing it on would
      // tell the attacker which hull to hunt — and the whole point of paying
      // for the shield is that they cannot tell it is there.
      case 'shield':
        if (effect.owner === viewer) out.push(effect);
        break;

      default:
        out.push(effect);
    }
  }

  return out;
}

/** The board cells the viewer may render as known enemy territory. */
export function knownEnemyMarks(view: PlayerView): Record<CellIndex, CellMark> {
  return view.me.intel.marks;
}

/** Ships still afloat, for the fleet status panel. */
export function survivingShips(player: PlayerState): Ship[] {
  return player.ships.filter((s) => !s.sunk);
}

/** Hit ratio as a 0..1 fraction; 0 when nothing has been fired yet. */
export function accuracy(player: PlayerState): number {
  const { hits, shotsFired } = player.stats;
  return shotsFired === 0 ? 0 : hits / shotsFired;
}
