/**
 * The read-only console panels around the boards: energy, weather, fleet
 * status and the battle log. All of them derive purely from the projected view,
 * so none of them can accidentally display information the player has not
 * earned.
 */

import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { ENERGY_MAX, type PlayerState, type PlayerView } from '@/game/engine';
import { WEATHER } from '@/game/content/weather';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { Panel } from '@/components/ui/Panel';

/** Energy as discrete pips — reading "7 of 15" at a glance beats a bar. */
export function EnergyGauge({ energy }: { energy: number }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="readout">{t('battle.energy')}</span>
        <span className="font-mono text-lg font-bold tabular-nums text-warn">
          {energy}
          <span className="text-xs text-ink-faint">/{ENERGY_MAX}</span>
        </span>
      </div>
      <div className="flex gap-[3px]">
        {Array.from({ length: ENERGY_MAX }, (_, i) => (
          <motion.span
            key={i}
            initial={false}
            animate={{
              backgroundColor: i < energy ? 'var(--color-warn)' : 'var(--color-plate)',
              boxShadow: i < energy ? '0 0 8px -1px var(--color-warn)' : 'none',
            }}
            transition={{ duration: 0.25 }}
            className="h-2 flex-1 rounded-sm"
          />
        ))}
      </div>
    </div>
  );
}

export function WeatherPanel({ view }: { view: PlayerView }) {
  const def = WEATHER[view.weather.current];
  const active = view.weather.current !== 'clear';
  const roundsLeft = active ? Math.max(0, view.weather.until - view.round) : 0;

  return (
    <div
      className={cn(
        'flex items-center gap-2.5 rounded-lg border px-3 py-2',
        def.severity === 'severe' && 'border-damage/50 bg-damage/10',
        def.severity === 'mild' && 'border-warn/40 bg-warn/5',
        def.severity === 'none' && 'border-grid bg-hull-raised/50',
      )}
    >
      <span className="text-xl leading-none" aria-hidden>
        {def.icon}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-xs font-semibold uppercase tracking-wider">
            {t(`weather.${view.weather.current}`)}
          </span>
          {active && (
            <span className="shrink-0 font-mono text-[0.6rem] text-ink-faint">
              noch {roundsLeft}
            </span>
          )}
        </div>
        <p className="truncate text-[0.65rem] text-ink-dim">
          {t(`weather.${view.weather.current}Desc`)}
        </p>
      </div>
    </div>
  );
}

/** Fleet status. Own fleet shows damage; the enemy's shows only what sank. */
export function FleetStatus({
  player,
  revealed,
  title,
}: {
  player: Pick<PlayerState, 'ships'>;
  /** False for the enemy: hull damage stays secret until a ship goes down. */
  revealed: boolean;
  title: string;
}) {
  return (
    <Panel title={title} bodyClassName="flex flex-col gap-1 p-2">
      {player.ships.map((ship) => {
        const ratio = ship.size === 0 ? 0 : ship.hits.length / ship.size;
        return (
          <div key={ship.id} className="flex items-center gap-2">
            <span
              className={cn(
                'w-16 shrink-0 truncate text-[0.65rem]',
                ship.sunk ? 'text-ink-faint line-through' : 'text-ink-dim',
              )}
            >
              {t(`ship.${ship.shipClass}`)}
            </span>
            <div className="flex flex-1 gap-[2px]">
              {Array.from({ length: ship.size }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    'h-1.5 flex-1 rounded-[1px]',
                    ship.sunk
                      ? 'bg-damage/60'
                      : revealed && i < ship.hits.length
                        ? 'bg-fire'
                        : 'bg-plate',
                  )}
                />
              ))}
            </div>
            {ship.submergedUntil !== null && (
              <span className="shrink-0 text-[0.6rem] text-sonar" title={t('battle.submerged')}>
                ≈
              </span>
            )}
            {/* Where the player checks that the energy they spent is still
                sitting on the hull they put it on. */}
            {ship.shieldCharges > 0 && (
              <span
                className="shrink-0 text-[0.6rem] text-friendly"
                title={t('battle.shielded')}
              >
                🛡
              </span>
            )}
            {revealed && !ship.sunk && ratio > 0 && (
              <span className="shrink-0 font-mono text-[0.6rem] text-fire">
                {ship.hits.length}/{ship.size}
              </span>
            )}
          </div>
        );
      })}
    </Panel>
  );
}

/** Enemy fleet: only the count of hulls still afloat is public. */
export function EnemyFleetStatus({ view }: { view: PlayerView }) {
  const { shipsRemaining, shipsTotal, sunkShips } = view.opponent;
  return (
    <Panel title={t('battle.fleetStatus')} bodyClassName="p-2.5">
      <div className="flex items-baseline gap-2">
        <span className="font-mono text-2xl font-bold tabular-nums text-ink">
          {shipsRemaining}
        </span>
        <span className="text-xs text-ink-faint">von {shipsTotal} über Wasser</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {Array.from({ length: shipsTotal }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-1.5 w-5 rounded-[1px]',
              i < shipsRemaining ? 'bg-sonar/60' : 'bg-damage/50',
            )}
          />
        ))}
      </div>
      {sunkShips.length > 0 && (
        <p className="mt-2 text-[0.65rem] text-ink-dim">
          Versenkt:{' '}
          {sunkShips.map((s) => t(`ship.${s.shipClass}`)).join(', ')}
        </p>
      )}
    </Panel>
  );
}

export function BattleLog({ view }: { view: PlayerView }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Always show the newest line; the log is a feed, not a document.
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [view.log.length]);

  return (
    <Panel title={t('battle.log')} bodyClassName="p-0">
      <div ref={scrollRef} className="h-32 overflow-y-auto px-3 py-2 lg:h-44">
        <AnimatePresence initial={false}>
          {view.log.slice(-40).map((entry, i) => (
            <motion.p
              key={`${entry.turn}-${i}`}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              className={cn(
                'py-0.5 font-mono text-[0.68rem] leading-snug',
                entry.tone === 'good' && 'text-friendly',
                entry.tone === 'bad' && 'text-damage',
                entry.tone === 'system' && 'text-sonar',
                entry.tone === 'neutral' && 'text-ink-dim',
              )}
            >
              <span className="text-ink-faint">[{entry.round}] </span>
              {t(entry.key, entry.values as Record<string, string | number>)}
            </motion.p>
          ))}
        </AnimatePresence>
      </div>
    </Panel>
  );
}
