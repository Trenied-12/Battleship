/**
 * Post-match summary.
 *
 * Every number here comes from `MatchStats`, which the engine accumulated from
 * the same effect stream that drove the animations — so the screen cannot
 * disagree with what the player just watched happen.
 */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { TOTAL_SHIP_CELLS, accuracy, type PlayerView } from '@/game/engine';
import { ACHIEVEMENTS, readOutcome } from '@/game/content/achievements';
import { levelProgress } from '@/game/content/progression';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Readout } from '@/components/ui/Panel';
import { useMatchStore } from '@/stores/matchStore';
import { useProgressionStore, type MatchRecord } from '@/stores/progressionStore';
import { useReplayStore } from '@/stores/replayStore';
import { buildReplay } from '@/game/replay';

export function ResultScreen({
  view,
  onRematch,
  onMenu,
}: {
  view: PlayerView;
  onRematch: () => void;
  onMenu: () => void;
}) {
  const won = view.winner === view.me.slot;
  const stats = view.me.stats;

  // A perfect win: the enemy fleet went down without landing a single hit.
  const damageTaken = view.me.ships.reduce((sum, s) => sum + s.hits.length, 0);
  const perfect = won && damageTaken === 0;

  const state = useMatchStore((s) => s.state);
  const xp = useProgressionStore((s) => s.xp);
  const [record, setRecord] = useState<MatchRecord | null>(null);

  // Booked exactly once, on arrival. `recordMatch` is idempotent per match id,
  // so a re-render or a Strict Mode double-invoke cannot pay the reward twice.
  useEffect(() => {
    if (!state || state.phase !== 'finished') return;

    const { mode, replayLog } = useMatchStore.getState();
    // Watching a recording reaches the end state too. It must not pay out a
    // second time, and it must not record itself as a new match.
    if (mode === 'replay') return;

    const outcome = readOutcome(state, view.me.slot);
    setRecord(useProgressionStore.getState().recordMatch(state.id, outcome));

    // Written here rather than in a store, because this is the one place that
    // knows a match is over AND still has the whole log in hand. `save` keys on
    // the match id, so a second mount overwrites instead of duplicating.
    useReplayStore.getState().save(
      buildReplay(state, replayLog, {
        mode,
        viewer: view.me.slot,
        finishedAt: Date.now(),
      }),
    );
  }, [state, view.me.slot]);

  const level = levelProgress(xp);

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center gap-6 p-6">
      <motion.header
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 20 }}
        className="text-center"
      >
        <p className="text-5xl" aria-hidden>
          {won ? '🏆' : '🏴'}
        </p>
        <h1
          className={cn(
            'mt-2 text-3xl font-black uppercase tracking-[0.2em]',
            won ? 'text-friendly text-glow' : 'text-damage',
          )}
        >
          {won ? t('result.victory') : t('result.defeat')}
        </h1>
        {perfect && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.4 }}
            className="mt-1 text-xs uppercase tracking-[0.25em] text-warn"
          >
            ★ {t('result.perfect')} ★
          </motion.p>
        )}
      </motion.header>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="panel grid grid-cols-2 gap-4 p-5 sm:grid-cols-3"
      >
        <Readout
          label={t('result.accuracy')}
          value={`${Math.round(accuracy(view.me) * 100)}%`}
          accent="text-sonar"
        />
        <Readout label={t('result.shots')} value={stats.shotsFired} />
        <Readout label={t('result.hits')} value={stats.hits} accent="text-fire" />
        <Readout
          label={t('result.sunk')}
          value={`${stats.shipsSunk}/10`}
          accent="text-damage"
        />
        <Readout label={t('result.rounds')} value={view.round} />
        <Readout
          label={t('result.bestStreak')}
          value={stats.longestHitStreak}
          accent="text-warn"
        />
        <Readout label={t('result.energySpent')} value={stats.energySpent} />
        <Readout
          label="Rumpf intakt"
          value={`${TOTAL_SHIP_CELLS - damageTaken}/${TOTAL_SHIP_CELLS}`}
          accent={damageTaken === 0 ? 'text-friendly' : undefined}
        />
        <Readout label="Minen ausgelöst" value={stats.minesTriggered} />
      </motion.div>

      {/* ── What the match earned ────────────────────────────────────── */}
      {record && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
          className="panel flex flex-col gap-3 p-4"
        >
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
            <span className="flex items-center gap-1.5">
              <span aria-hidden>🔩</span>
              <span className="font-mono text-lg font-bold text-warn">
                {t('progression.coinsEarned', { n: record.reward.coins })}
              </span>
            </span>
            <span className="flex items-center gap-1.5">
              <span aria-hidden>⭐</span>
              <span className="font-mono text-lg font-bold text-sonar">
                {t('progression.xpEarned', { n: record.reward.xp })}
              </span>
            </span>
          </div>

          {record.reward.perfectBonus && (
            <p className="text-center text-[0.65rem] uppercase tracking-wider text-warn">
              {t('progression.perfectBonus')}
            </p>
          )}

          {/* Level bar. The number moves rarely, so the bar carries the sense
              of progress between the moments it does. */}
          <div>
            <div className="mb-1 flex items-baseline justify-between text-[0.7rem]">
              <span
                className={cn(
                  'font-semibold',
                  record.levelAfter > record.levelBefore ? 'text-friendly' : 'text-ink',
                )}
              >
                {t('progression.level', { n: level.level })}
                {record.levelAfter > record.levelBefore && (
                  <span className="ml-2 text-friendly">★ {t('progression.levelUp')}</span>
                )}
              </span>
              <span className="font-mono text-ink-faint">
                {t('progression.toNextLevel', { n: level.span - level.into })}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-hull">
              <motion.div
                className="h-full rounded-full bg-sonar"
                initial={{ width: 0 }}
                animate={{ width: `${Math.round(level.fraction * 100)}%` }}
                transition={{ delay: 0.6, duration: 0.8, ease: 'easeOut' }}
              />
            </div>
          </div>
        </motion.div>
      )}

      {/* ── Achievements that moved ──────────────────────────────────── */}
      {record && record.changed.length > 0 && (
        <motion.ul
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
          className="flex flex-col gap-2"
        >
          {record.changed.map((entry, index) => (
            <motion.li
              key={entry.id}
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.75 + index * 0.08 }}
              className={cn(
                'flex items-center gap-3 rounded-lg border p-2.5',
                entry.justUnlocked
                  ? 'border-warn/60 bg-warn/10'
                  : 'border-grid/60 bg-hull/40',
              )}
            >
              <span className="text-xl" aria-hidden>
                {ACHIEVEMENTS[entry.id].icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">
                  {t(`achievement.${entry.id}`)}
                </span>
                <span className="block text-[0.7rem] text-ink-dim">
                  {t(`achievement.${entry.id}Desc`)}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 font-mono text-[0.7rem]',
                  entry.justUnlocked ? 'text-warn' : 'text-ink-faint',
                )}
              >
                {entry.justUnlocked
                  ? `★ ${t('achievement.unlocked')}`
                  : t('achievement.progress', { n: entry.progress, goal: entry.goal })}
              </span>
            </motion.li>
          ))}
        </motion.ul>
      )}

      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Button variant="primary" size="lg" onClick={onRematch}>
          {t('result.rematch')}
        </Button>
        <Button variant="ghost" size="lg" onClick={onMenu}>
          {t('result.toMenu')}
        </Button>
      </div>
    </div>
  );
}
