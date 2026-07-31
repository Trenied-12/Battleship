/**
 * Profile and lifetime statistics.
 *
 * Everything shown here is accumulated locally from finished matches, so it
 * works without an account. Signing in later syncs the same numbers up rather
 * than starting a second, competing history.
 */

import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Panel, Readout } from '@/components/ui/Panel';
import { ABILITIES } from '@/game/content/abilities';
import { levelProgress } from '@/game/content/progression';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useProgressionStore } from '@/stores/progressionStore';
import { useSessionStore } from '@/stores/sessionStore';
import type { AbilityId } from '@/game/engine';

export function ProfileScreen({ onBack }: { onBack: () => void }) {
  const { coins, xp, lifetime } = useProgressionStore();
  const user = useSessionStore((s) => s.user);
  const level = levelProgress(xp);

  const accuracy =
    lifetime.shotsFired === 0 ? 0 : Math.round((lifetime.hits / lifetime.shotsFired) * 100);
  const winRate =
    lifetime.gamesPlayed === 0 ? 0 : Math.round((lifetime.wins / lifetime.gamesPlayed) * 100);
  const favourite = favouriteAbility(lifetime.abilityUsage);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
          {t('menu.profile')}
        </h1>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      {/* ── Identity and level ───────────────────────────────────────── */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="panel flex flex-col gap-3 p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="readout">{t('online.callSign')}</p>
            <p className="text-lg font-bold text-ink">
              {user?.displayName ?? t('profile.noAccount')}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <Readout
              label={t('progression.level', { n: level.level })}
              value={`${level.into} / ${level.span}`}
              accent="text-sonar"
            />
            <Readout label={t('shop.balance')} value={`🔩 ${coins}`} accent="text-warn" />
          </div>
        </div>

        <div className="h-1.5 overflow-hidden rounded-full bg-hull">
          <motion.div
            className="h-full rounded-full bg-sonar"
            initial={{ width: 0 }}
            animate={{ width: `${Math.round(level.fraction * 100)}%` }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
          />
        </div>
      </motion.div>

      {/* ── Lifetime record ──────────────────────────────────────────── */}
      <Panel title={t('profile.record')}>
        {lifetime.gamesPlayed === 0 ? (
          <p className="py-6 text-center text-sm text-ink-faint">{t('profile.empty')}</p>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Readout label={t('profile.games')} value={lifetime.gamesPlayed} />
            <Readout label={t('profile.wins')} value={lifetime.wins} accent="text-friendly" />
            <Readout label={t('profile.losses')} value={lifetime.losses} accent="text-damage" />
            <Readout label={t('profile.winRate')} value={`${winRate}%`} accent="text-sonar" />
            <Readout label={t('profile.accuracy')} value={`${accuracy}%`} accent="text-fire" />
            <Readout label={t('profile.streak')} value={lifetime.currentStreak} />
            <Readout
              label={t('profile.bestStreak')}
              value={lifetime.bestStreak}
              accent="text-warn"
            />
            <Readout label={t('profile.perfectWins')} value={lifetime.perfectWins} />
            <Readout label={t('profile.shipsSunk')} value={lifetime.shipsSunk} />
            <Readout label={t('profile.shipsLost')} value={lifetime.shipsLost} />
            <Readout label={t('profile.minesTriggered')} value={lifetime.minesTriggered} />
            <Readout
              label={t('profile.fastestWin')}
              value={lifetime.fastestWinTurns ?? '—'}
            />
          </div>
        )}
      </Panel>

      {/* ── Favourite weapon ─────────────────────────────────────────── */}
      {favourite && (
        <Panel title={t('profile.favourite')}>
          <div className="flex items-center gap-3">
            <span className="text-2xl" aria-hidden>
              {ABILITIES[favourite.id].icon}
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">{t(`ability.${favourite.id}`)}</p>
              <p className="text-[0.7rem] text-ink-dim">
                {t('profile.usedTimes', { n: favourite.count })}
              </p>
            </div>
          </div>
        </Panel>
      )}

      <p className={cn('text-center text-[0.65rem] text-ink-faint')}>
        {t('profile.localHint')}
      </p>
    </div>
  );
}

/** The ability used most often, ignoring the free shot everyone uses most. */
function favouriteAbility(
  usage: Record<string, number>,
): { id: AbilityId; count: number } | null {
  let best: { id: AbilityId; count: number } | null = null;
  for (const [id, count] of Object.entries(usage)) {
    if (id === 'shot') continue; // always the winner, never interesting
    if (!(id in ABILITIES)) continue;
    if (!best || count > best.count) best = { id: id as AbilityId, count };
  }
  return best;
}
