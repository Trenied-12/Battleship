/**
 * The shipyard: spend coins to unlock gadgets.
 *
 * The no-pay-to-win promise lives right here, so the screen states it rather
 * than burying it: owning every gadget still means taking exactly three into a
 * match. Coins buy *variety*, never strength — which is also why nothing here
 * can be bought with real money.
 */

import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { GADGETS, GADGET_IDS } from '@/game/content/gadgets';
import { levelFor } from '@/game/content/progression';
import { GADGET_LOADOUT_SIZE, type GadgetId } from '@/game/engine';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useProgressionStore } from '@/stores/progressionStore';

export function ShopScreen({ onBack }: { onBack: () => void }) {
  const { coins, xp, unlockedGadgets } = useProgressionStore();
  const [message, setMessage] = useState<string | null>(null);
  const level = levelFor(xp);

  function buy(id: GadgetId) {
    const result = useProgressionStore.getState().buyGadget(id);
    setMessage(result.ok ? null : (result.reason ?? null));
    if (!result.ok) setTimeout(() => setMessage(null), 2500);
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-4xl flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
            {t('shop.title')}
          </h1>
          <p className="mt-0.5 text-xs text-ink-dim">{t('shop.subtitle')}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-lg font-bold text-warn">🔩 {coins}</span>
          <Button variant="ghost" size="sm" onClick={onBack}>
            {t('common.back')}
          </Button>
        </div>
      </header>

      <AnimatePresence>
        {message && (
          <motion.p
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-lg border border-damage/40 bg-damage/10 px-3 py-2 text-sm text-damage"
          >
            {t(`shop.${message.replace('shop.', '')}`)}
          </motion.p>
        )}
      </AnimatePresence>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {GADGET_IDS.map((id, index) => {
          const def = GADGETS[id];
          const owned = unlockedGadgets.includes(id);
          const levelOk = level >= def.requiredLevel;
          const affordable = coins >= def.price;

          return (
            <motion.div
              key={id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.03 }}
              className={cn(
                'panel flex flex-col gap-2 p-3',
                owned && 'border-friendly/40 bg-friendly/5',
              )}
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 text-xl leading-none" aria-hidden>
                  {def.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink">
                    {t(`gadget.${id}`)}
                  </span>
                  <span className="block text-[0.7rem] leading-snug text-ink-dim">
                    {t(`gadget.${id}Desc`)}
                  </span>
                </div>
              </div>

              <div className="mt-auto flex items-center justify-between gap-2">
                {owned ? (
                  <span className="text-[0.7rem] uppercase tracking-wider text-friendly">
                    ✓ {t('shop.owned')}
                  </span>
                ) : (
                  <>
                    <span
                      className={cn(
                        'font-mono text-sm',
                        affordable ? 'text-warn' : 'text-ink-faint',
                      )}
                    >
                      🔩 {def.price}
                    </span>
                    <Button
                      size="sm"
                      variant={affordable && levelOk ? 'primary' : 'plate'}
                      disabled={!levelOk || !affordable}
                      onClick={() => buy(id)}
                      title={
                        !levelOk ? t('shop.requiresLevel', { level: def.requiredLevel }) : undefined
                      }
                    >
                      {levelOk ? t('shop.buy') : t('shop.requiresLevel', { level: def.requiredLevel })}
                    </Button>
                  </>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className="text-center text-[0.7rem] text-ink-faint">
        {t('setup.loadoutHint', { count: GADGET_LOADOUT_SIZE })}
      </p>
    </div>
  );
}
