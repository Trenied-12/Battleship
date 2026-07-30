/**
 * Weather registry.
 *
 * Every five rounds the sea rolls a new condition for both players. Weather is
 * always symmetric — it changes *how* you play, never *who* is favoured.
 *
 * Most effects are read where they matter (cost modifiers in `intel.ts`, the
 * crosswind gate in `attack.ts`, drift in `combat.ts`). Only conditions with a
 * one-off or per-turn consequence need the hooks below.
 *
 * They live in one file on purpose: each definition is a handful of lines, and
 * eight one-object files would obscure the balance table rather than clarify it.
 * Anything that grows a real implementation gets its own module.
 */

import { DEAD_CALM_BONUS_ENERGY, ENERGY_MAX, WEATHER_WEIGHTS } from '../../engine/constants';
import type {
  Effect,
  GameState,
  PlayerSlot,
  RngState,
  WeatherId,
} from '../../engine/types';

export interface WeatherDefinition {
  id: WeatherId;
  icon: string;
  /** Relative draw weight; see WEATHER_WEIGHTS. */
  weight: number;
  /** Drives the colour of the weather banner. */
  severity: 'none' | 'mild' | 'severe';
  /** Fired once, the moment the condition sets in. */
  onApply?(state: GameState, effects: Effect[], rng: RngState): void;
  /** Fired at the start of each player's turn while it lasts. */
  onTurnStart?(state: GameState, slot: PlayerSlot, effects: Effect[]): void;
}

export const WEATHER: Record<WeatherId, WeatherDefinition> = {
  clear: {
    id: 'clear',
    icon: '☀️',
    weight: WEATHER_WEIGHTS.clear,
    severity: 'none',
  },

  /** Storm — intel abilities cost double. Handled in intel.ts. */
  storm: {
    id: 'storm',
    icon: '🌧️',
    weight: WEATHER_WEIGHTS.storm,
    severity: 'mild',
  },

  /** Dense fog — every special ability is grounded. Handled in abilities/index.ts. */
  denseFog: {
    id: 'denseFog',
    icon: '🌫️',
    weight: WEATHER_WEIGHTS.denseFog,
    severity: 'severe',
  },

  /** Thunderstorm — every mine on both boards cooks off at once. */
  thunderstorm: {
    id: 'thunderstorm',
    icon: '⛈️',
    weight: WEATHER_WEIGHTS.thunderstorm,
    severity: 'severe',
    onApply(state, effects) {
      for (const player of state.players) {
        for (const cell of player.mines) {
          effects.push({ kind: 'mine', owner: player.slot, cell });
        }
        // Nobody loses a turn — the sea did it, not an attacker.
        player.mines = [];
      }
    },
  },

  /** High seas — standard shots may drift one cell. Handled in combat.ts. */
  highSeas: {
    id: 'highSeas',
    icon: '🌊',
    weight: WEATHER_WEIGHTS.highSeas,
    severity: 'mild',
  },

  /** Dead calm — the generators catch up; both sides gain bonus energy. */
  deadCalm: {
    id: 'deadCalm',
    icon: '🌤️',
    weight: WEATHER_WEIGHTS.deadCalm,
    severity: 'none',
    onTurnStart(state, slot, effects) {
      const player = state.players[slot];
      const before = player.energy;
      player.energy = Math.min(ENERGY_MAX, player.energy + DEAD_CALM_BONUS_ENERGY);
      const delta = player.energy - before;
      if (delta > 0) {
        effects.push({ kind: 'energy', player: slot, delta, reason: 'deadCalm' });
      }
    },
  },

  /** Solar flare — radar returns are off by up to ±1. Handled in intel.ts. */
  solarFlare: {
    id: 'solarFlare',
    icon: '☄️',
    weight: WEATHER_WEIGHTS.solarFlare,
    severity: 'mild',
  },

  /** Crosswind — artillery, torpedo and salvo cannot fire. Handled in attack.ts. */
  crosswind: {
    id: 'crosswind',
    icon: '🌬️',
    weight: WEATHER_WEIGHTS.crosswind,
    severity: 'mild',
  },
};

export const WEATHER_IDS = Object.keys(WEATHER) as WeatherId[];

export function getWeather(id: WeatherId): WeatherDefinition {
  return WEATHER[id];
}
