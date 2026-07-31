/**
 * Achievements.
 *
 * Locked entries show their goal rather than hiding behind question marks:
 * an achievement nobody can read is an achievement nobody plays towards.
 */

import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { ACHIEVEMENTS, ACHIEVEMENT_IDS } from '@/game/content/achievements';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useProgressionStore } from '@/stores/progressionStore';

export function AchievementsScreen({ onBack }: { onBack: () => void }) {
  const progress = useProgressionStore((s) => s.achievements);

  const unlocked = ACHIEVEMENT_IDS.filter(
    (id) => (progress[id] ?? 0) >= ACHIEVEMENTS[id].goal,
  ).length;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
            {t('menu.achievements')}
          </h1>
          <p className="readout mt-0.5">
            {t('achievement.progress', { n: unlocked, goal: ACHIEVEMENT_IDS.length })}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      <ul className="grid gap-2 sm:grid-cols-2">
        {ACHIEVEMENT_IDS.map((id, index) => {
          const def = ACHIEVEMENTS[id];
          const value = progress[id] ?? 0;
          const done = value >= def.goal;
          const fraction = Math.min(1, value / def.goal);

          return (
            <motion.li
              key={id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.03 }}
              className={cn(
                'panel flex flex-col gap-2 p-3',
                done ? 'border-warn/50 bg-warn/5' : 'opacity-90',
              )}
            >
              <div className="flex items-start gap-3">
                <span className={cn('text-2xl leading-none', !done && 'grayscale')} aria-hidden>
                  {def.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={cn(
                        'text-sm font-semibold',
                        done ? 'text-warn' : 'text-ink',
                      )}
                    >
                      {t(`achievement.${id}`)}
                    </span>
                    <span className="shrink-0 font-mono text-[0.65rem] text-ink-faint">
                      {done
                        ? `★ ${t('achievement.unlocked')}`
                        : t('achievement.progress', { n: value, goal: def.goal })}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[0.7rem] leading-snug text-ink-dim">
                    {t(`achievement.${id}Desc`)}
                  </p>
                </div>
              </div>

              {/* Only worth a bar when there is a distance to cover. */}
              {def.goal > 1 && !done && (
                <div className="h-1 overflow-hidden rounded-full bg-hull">
                  <div
                    className="h-full rounded-full bg-sonar/70"
                    style={{ width: `${Math.round(fraction * 100)}%` }}
                  />
                </div>
              )}
            </motion.li>
          );
        })}
      </ul>
    </div>
  );
}
