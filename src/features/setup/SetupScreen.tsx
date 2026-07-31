/**
 * Pre-match setup: pick an opponent and exactly three gadgets.
 *
 * The three-gadget cap is the no-pay-to-win guarantee made visible. Owning more
 * gadgets widens your options; it never lets you field more of them.
 */

import { useState } from 'react';
import { motion } from 'framer-motion';
import { GADGETS, GADGET_IDS, STARTER_GADGETS } from '@/game/content/gadgets';
import { GADGET_LOADOUT_SIZE, type GadgetId } from '@/game/engine';
import type { Difficulty } from '@/game/ai/opponent';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/Button';

const DIFFICULTIES: Difficulty[] = ['recruit', 'officer', 'admiral'];

export function SetupScreen({
  onStart,
  onBack,
  /** Gadgets this account has unlocked. Wired to the profile in Phase 4. */
  unlocked = STARTER_GADGETS,
  /** Online has no difficulty to choose — the opponent picks their own. */
  online = false,
}: {
  onStart: (difficulty: Difficulty, gadgets: GadgetId[]) => void;
  onBack: () => void;
  unlocked?: GadgetId[];
  online?: boolean;
}) {
  const [difficulty, setDifficulty] = useState<Difficulty>('officer');
  const [selected, setSelected] = useState<GadgetId[]>(
    unlocked.slice(0, GADGET_LOADOUT_SIZE),
  );

  function toggle(id: GadgetId) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((g) => g !== id)
        : current.length < GADGET_LOADOUT_SIZE
          ? [...current, id]
          : current,
    );
  }

  const ready = selected.length === GADGET_LOADOUT_SIZE;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-6 p-4 lg:p-6">
      <header className="flex items-baseline justify-between gap-2">
        <h1 className="text-xl font-bold uppercase tracking-[0.16em] text-sonar">
          {t(online ? 'online.title' : 'setup.title')}
        </h1>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      {/* ── Opponent ─────────────────────────────────────────────────── */}
      <section hidden={online} className={cn(online && 'hidden')}>
        <h2 className="readout mb-2">{t('setup.difficulty')}</h2>
        <div className="grid gap-2 sm:grid-cols-3">
          {DIFFICULTIES.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setDifficulty(level)}
              className={cn(
                'panel p-3 text-left transition-colors',
                difficulty === level
                  ? 'border-sonar bg-sonar/10'
                  : 'hover:border-sonar/40',
              )}
            >
              <div className="flex items-center gap-2">
                <span className="text-lg" aria-hidden>
                  {level === 'recruit' ? '🎓' : level === 'officer' ? '⚔️' : '🎖️'}
                </span>
                <span
                  className={cn(
                    'text-sm font-bold uppercase tracking-wider',
                    difficulty === level && 'text-sonar',
                  )}
                >
                  {t(`difficulty.${level}`)}
                </span>
              </div>
              <p className="mt-1 text-[0.7rem] leading-snug text-ink-dim">
                {t(`difficulty.${level}Desc`)}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* ── Loadout ──────────────────────────────────────────────────── */}
      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="readout">{t('setup.loadout')}</h2>
          <span
            className={cn(
              'font-mono text-xs',
              ready ? 'text-friendly' : 'text-warn',
            )}
          >
            {t('setup.selected', { n: selected.length, max: GADGET_LOADOUT_SIZE })}
          </span>
        </div>
        <p className="mb-3 text-[0.7rem] text-ink-dim">
          {t('setup.loadoutHint', { count: GADGET_LOADOUT_SIZE })}
        </p>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {GADGET_IDS.map((id) => {
            const def = GADGETS[id];
            const owned = unlocked.includes(id);
            const isSelected = selected.includes(id);
            const full = selected.length >= GADGET_LOADOUT_SIZE && !isSelected;

            return (
              <motion.button
                key={id}
                type="button"
                disabled={!owned || full}
                onClick={() => toggle(id)}
                whileTap={owned && !full ? { scale: 0.98 } : undefined}
                className={cn(
                  'panel flex items-start gap-2.5 p-2.5 text-left transition-colors',
                  isSelected && 'border-sonar bg-sonar/10',
                  owned && !isSelected && !full && 'hover:border-sonar/40',
                  (!owned || full) && 'cursor-not-allowed opacity-40',
                )}
              >
                <span className="mt-0.5 text-lg leading-none" aria-hidden>
                  {def.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className={cn(
                        'truncate text-xs font-semibold',
                        isSelected && 'text-sonar',
                      )}
                    >
                      {t(`gadget.${id}`)}
                    </span>
                    {isSelected && <span className="text-[0.6rem] text-sonar">✓</span>}
                  </div>
                  <p className="text-[0.65rem] leading-snug text-ink-dim">
                    {t(`gadget.${id}Desc`)}
                  </p>
                  {!owned && (
                    <p className="mt-0.5 font-mono text-[0.6rem] text-warn">
                      🔩 {def.price} · {t('setup.locked', { level: def.requiredLevel })}
                    </p>
                  )}
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      <Button
        variant="primary"
        size="lg"
        disabled={!ready}
        onClick={() => onStart(difficulty, selected)}
        className="self-center px-12"
      >
        {t(online ? 'setup.startOnline' : 'setup.start')}
      </Button>
    </div>
  );
}
