/**
 * Post-match summary.
 *
 * Every number here comes from `MatchStats`, which the engine accumulated from
 * the same effect stream that drove the animations — so the screen cannot
 * disagree with what the player just watched happen.
 */

import { motion } from 'framer-motion';
import {
  COINS_PER_LOSS,
  COINS_PERFECT_WIN_BONUS,
  COINS_PER_WIN,
  TOTAL_SHIP_CELLS,
  accuracy,
  type PlayerView,
} from '@/game/engine';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';
import { Readout } from '@/components/ui/Panel';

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

  const coins =
    (won ? COINS_PER_WIN : COINS_PER_LOSS) + (perfect ? COINS_PERFECT_WIN_BONUS : 0);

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

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="panel flex items-center justify-center gap-2 p-3"
      >
        <span className="text-lg" aria-hidden>
          🔩
        </span>
        <span className="font-mono text-lg font-bold text-warn">
          {t('result.coins', { n: coins })}
        </span>
        {/* Honest about the current state rather than implying it persists. */}
        <span className="text-[0.65rem] text-ink-faint">
          (wird ab Phase 4 im Profil gespeichert)
        </span>
      </motion.div>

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
