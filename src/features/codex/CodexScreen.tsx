/**
 * The Codex: everything the game does, on one readable page.
 *
 * Battleship 2.0 adds energy, nine abilities, eight weather events and twelve
 * gadgets on top of a game everybody thinks they already know. A first-time
 * player who has to discover that by clicking will conclude the interface is
 * cluttered and leave.
 *
 * Built entirely from the registries rather than from a hand-written list, so a
 * new Season ability shows up here the moment it is registered — the one place
 * documentation reliably rots is the place somebody has to remember to update.
 */

import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { ABILITIES } from '@/game/content/abilities';
import { GADGETS, GADGET_IDS } from '@/game/content/gadgets';
import { WEATHER } from '@/game/content/weather';
import { FLEET_TEMPLATE, type ShipClass, type WeatherId } from '@/game/engine';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';

/** Reading order: what wins the game first, what decorates it last. */
const ABILITY_ORDER = [
  'shot',
  'radar',
  'recon',
  'artillery',
  'torpedo',
  'salvo',
  'dive',
  'smoke',
  'cloakShield',
  'repair',
] as const;

const SHIP_ROLES: Record<ShipClass, string> = {
  battleship: 'codex.battleshipRole',
  cruiser: 'codex.cruiserRole',
  destroyer: 'codex.destroyerRole',
  submarine: 'codex.submarineRole',
};

const BASICS = [1, 2, 3, 4, 5, 6] as const;

export function CodexScreen({ onBack }: { onBack: () => void }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-6 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
            {t('codex.title')}
          </h1>
          <p className="mt-0.5 text-xs text-ink-dim">{t('codex.subtitle')}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      {/* ── Rules that are not obvious from the board ─────────────────── */}
      <Panel title={t('codex.basicsTitle')}>
        <ol className="flex flex-col gap-3">
          {BASICS.map((n, index) => (
            <motion.li
              key={n}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.04 }}
              className="flex gap-3"
            >
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-sonar/50 font-mono text-xs text-sonar">
                {n}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink">
                  {t(`codex.basics${n}Title`)}
                </span>
                <span className="block text-[0.8rem] leading-snug text-ink-dim">
                  {t(`codex.basics${n}`)}
                </span>
              </span>
            </motion.li>
          ))}
        </ol>
      </Panel>

      {/* ── Abilities, with the price tag right next to the name ──────── */}
      <Panel title={t('codex.abilitiesTitle')}>
        <p className="mb-3 text-[0.7rem] text-ink-faint">{t('codex.abilitiesHint')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {ABILITY_ORDER.map((id) => {
            const def = ABILITIES[id];
            return (
              <div
                key={id}
                className="flex gap-2.5 rounded-lg border border-grid/60 bg-hull/40 p-2.5"
              >
                <span className="mt-0.5 text-xl leading-none" aria-hidden>
                  {def.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-semibold text-ink">{t(`ability.${id}`)}</span>
                    <span
                      className={cn(
                        'font-mono text-[0.7rem]',
                        def.baseCost === 0 ? 'text-friendly' : 'text-sonar',
                      )}
                    >
                      {def.baseCost === 0
                        ? t('ability.free')
                        : t('ability.cost', { n: def.baseCost })}
                    </span>
                    {!def.endsTurn && (
                      <span className="rounded border border-friendly/40 px-1 py-px text-[0.55rem] uppercase tracking-wider text-friendly">
                        {t('codex.keepsTurn')}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[0.75rem] leading-snug text-ink-dim">
                    {t(`ability.${id}Desc`)}
                  </p>
                  {def.season !== undefined && (
                    <p className="mt-1 font-mono text-[0.6rem] text-friendly">
                      {t('codex.seasonAbility', { n: def.season })}
                    </p>
                  )}
                  {def.requiresGadget && (
                    <p className="mt-1 font-mono text-[0.6rem] text-warn">
                      {t('codex.requiresGadget', { gadget: `gadget.${def.requiresGadget}` })}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      {/* ── The fleet, and why the classes differ ─────────────────────── */}
      <Panel title={t('codex.shipsTitle')}>
        <p className="mb-3 text-[0.7rem] text-ink-faint">{t('codex.shipsHint')}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {FLEET_TEMPLATE.map((entry) => (
            <div
              key={entry.shipClass}
              className="rounded-lg border border-grid/60 bg-hull/40 p-2.5"
            >
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-semibold text-ink">
                  {t(`ship.${entry.shipClass}`)}
                </span>
                <span className="font-mono text-[0.7rem] text-ink-faint">
                  {t('codex.count', { n: entry.count })} ·{' '}
                  {entry.size === 1 ? t('codex.sizeOne') : t('codex.size', { n: entry.size })}
                </span>
              </div>
              {/* A row of blocks says "four cells long" faster than the words do. */}
              <div className="mt-1.5 flex gap-0.5" aria-hidden>
                {Array.from({ length: entry.size }, (_, i) => (
                  <span key={i} className="h-2.5 w-2.5 rounded-[2px] bg-sonar/60" />
                ))}
              </div>
              <p className="mt-1.5 text-[0.75rem] leading-snug text-ink-dim">
                {t(SHIP_ROLES[entry.shipClass])}
              </p>
            </div>
          ))}
        </div>
      </Panel>

      {/* ── Weather ───────────────────────────────────────────────────── */}
      <Panel title={t('codex.weatherTitle')}>
        <p className="mb-3 text-[0.7rem] text-ink-faint">{t('codex.weatherHint')}</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(Object.keys(WEATHER) as WeatherId[])
            .filter((id) => id !== 'clear')
            .map((id) => {
              const def = WEATHER[id];
              return (
                <div
                  key={id}
                  className={cn(
                    'rounded-lg border p-2.5',
                    def.severity === 'severe'
                      ? 'border-damage/40 bg-damage/5'
                      : 'border-grid/60 bg-hull/40',
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span aria-hidden>{def.icon}</span>
                    <span className="text-sm font-semibold text-ink">{t(`weather.${id}`)}</span>
                  </div>
                  <p className="mt-0.5 text-[0.75rem] leading-snug text-ink-dim">
                    {t(`weather.${id}Desc`)}
                  </p>
                </div>
              );
            })}
        </div>
      </Panel>

      {/* ── Gadgets ───────────────────────────────────────────────────── */}
      <Panel title={t('codex.gadgetsTitle')}>
        <p className="mb-3 text-[0.7rem] text-ink-faint">{t('codex.gadgetsHint')}</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {GADGET_IDS.map((id) => (
            <div key={id} className="flex gap-2 rounded-lg border border-grid/60 bg-hull/40 p-2.5">
              <span className="mt-0.5 leading-none" aria-hidden>
                {GADGETS[id].icon}
              </span>
              <div className="min-w-0">
                <span className="block text-[0.8rem] font-semibold text-ink">
                  {t(`gadget.${id}`)}
                </span>
                <span className="block text-[0.7rem] leading-snug text-ink-dim">
                  {t(`gadget.${id}Desc`)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      <Button variant="primary" size="lg" onClick={onBack} className="self-center px-12">
        {t('common.back')}
      </Button>
    </div>
  );
}
