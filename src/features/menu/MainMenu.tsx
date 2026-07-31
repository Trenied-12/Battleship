/**
 * Main menu.
 *
 * Entries for phases that are not built yet are shown but clearly marked. That
 * is deliberate: it communicates the shape of the finished game and makes the
 * roadmap visible in the product itself, rather than pretending features exist
 * and dead-ending the player.
 */

import { motion } from 'framer-motion';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useUiStore } from '@/stores/uiStore';

export type MenuTarget =
  | 'play'
  | 'multiplayer'
  | 'codex'
  | 'profile'
  | 'leaderboard'
  | 'stats'
  | 'shop'
  | 'achievements'
  | 'replays';

interface Entry {
  id: MenuTarget;
  icon: string;
  /** Roadmap phase that unlocks it; undefined means it works today. */
  phase?: number;
  wide?: boolean;
}

const ENTRIES: Entry[] = [
  // The two playable modes lead, full width. Everything below is one grid of
  // six — which is also why neither of them may go back to being a small tile:
  // an odd count leaves a lone card stranded on the last row.
  { id: 'play', icon: '⚓', wide: true },
  { id: 'multiplayer', icon: '🛰️', wide: true },
  // Full width on purpose. This game looks like Battleship and is not, and a
  // new player who never finds the rules concludes the interface is noise.
  { id: 'codex', icon: '📖', wide: true },
  { id: 'profile', icon: '🎖️' },
  { id: 'stats', icon: '📊' },
  { id: 'achievements', icon: '🏅' },
  { id: 'shop', icon: '🔩' },
  { id: 'leaderboard', icon: '🏆', phase: 4 },
  { id: 'replays', icon: '⏪', phase: 5 },
];

export function MainMenu({ onSelect }: { onSelect: (target: MenuTarget) => void }) {
  const { sound, motion: motionOn, toggleSound, toggleMotion } = useUiStore();

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col justify-center gap-8 p-6">
      <header className="text-center">
        <motion.h1
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-black uppercase tracking-[0.2em] text-sonar text-glow sm:text-5xl"
        >
          Battleship
          <span className="ml-2 font-mono text-2xl text-ink-dim sm:text-3xl">2.0</span>
        </motion.h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.15 }}
          className="mt-1 text-xs uppercase tracking-[0.3em] text-ink-faint"
        >
          {t('app.tagline')}
        </motion.p>
      </header>

      <nav className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {ENTRIES.map((entry, i) => {
          const locked = entry.phase !== undefined;
          return (
            <motion.button
              key={entry.id}
              type="button"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.05 * i, type: 'spring', stiffness: 260, damping: 24 }}
              whileHover={locked ? undefined : { y: -3 }}
              whileTap={locked ? undefined : { scale: 0.98 }}
              onClick={() => !locked && onSelect(entry.id)}
              disabled={locked}
              className={cn(
                'panel group relative flex flex-col items-start gap-1 p-4 text-left transition-colors',
                entry.wide && 'col-span-2 sm:col-span-3',
                locked
                  ? 'cursor-not-allowed opacity-45'
                  : 'hover:border-sonar/70 hover:bg-hull-raised/90',
              )}
            >
              <span className="text-2xl leading-none" aria-hidden>
                {entry.icon}
              </span>
              <span
                className={cn(
                  'text-sm font-bold uppercase tracking-wider',
                  !locked && 'group-hover:text-sonar',
                )}
              >
                {t(`menu.${entry.id}`)}
              </span>
              <span className="text-[0.7rem] text-ink-dim">{t(`menu.${entry.id}Desc`)}</span>

              {locked && (
                <span className="absolute right-3 top-3 rounded border border-grid px-1.5 py-0.5 font-mono text-[0.55rem] uppercase tracking-wider text-ink-faint">
                  {t('menu.phaseHint', { phase: entry.phase! })}
                </span>
              )}
            </motion.button>
          );
        })}
      </nav>

      <footer className="flex items-center justify-center gap-4 text-[0.7rem] text-ink-faint">
        <button type="button" onClick={toggleSound} className="hover:text-ink">
          {t('common.sound')}: {sound ? t('common.on') : t('common.off')}
        </button>
        <span aria-hidden>·</span>
        <button type="button" onClick={toggleMotion} className="hover:text-ink">
          {t('common.motion')}: {motionOn ? t('common.on') : t('common.off')}
        </button>
      </footer>
    </div>
  );
}
