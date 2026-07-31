/**
 * Global leaderboard.
 *
 * Reads the denormalised `leaderboards/global/entries` projection rather than
 * the user documents — Firestore can only sort and page inside one collection,
 * and a board has to do both.
 */

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { isOnlineEnabled } from '@/services/firebase/client';
import {
  watchLeaderboard,
  type LeaderboardEntry,
  type Unsubscribe,
} from '@/services/firebase/profile';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import { useSessionStore } from '@/stores/sessionStore';

export function LeaderboardScreen({ onBack }: { onBack: () => void }) {
  const [entries, setEntries] = useState<LeaderboardEntry[] | null>(null);
  const me = useSessionStore((s) => s.user);

  useEffect(() => {
    if (!isOnlineEnabled()) {
      setEntries([]);
      return;
    }

    let unsubscribe: Unsubscribe | null = null;
    let cancelled = false;

    void (async () => {
      // A session is required: the rules gate every read behind sign-in.
      await useSessionStore.getState().connect();
      if (cancelled) return;
      unsubscribe = await watchLeaderboard(setEntries);
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 p-4 lg:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
            {t('menu.leaderboard')}
          </h1>
          <p className="mt-0.5 text-xs text-ink-dim">{t('leaderboard.subtitle')}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onBack}>
          {t('common.back')}
        </Button>
      </header>

      <Panel>
        {entries === null ? (
          <p className="py-8 text-center text-sm text-ink-faint">{t('online.connecting')}</p>
        ) : entries.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-faint">{t('leaderboard.empty')}</p>
        ) : (
          <ol className="flex flex-col gap-1">
            {entries.map((entry, index) => {
              const isMe = entry.uid === me?.uid;
              return (
                <motion.li
                  key={entry.uid}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.02 }}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2',
                    isMe ? 'border border-sonar/50 bg-sonar/10' : 'bg-hull/40',
                  )}
                >
                  <span
                    className={cn(
                      'w-7 shrink-0 text-right font-mono text-sm',
                      index < 3 ? 'text-warn' : 'text-ink-faint',
                    )}
                  >
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">
                    {entry.displayName}
                  </span>
                  <span className="shrink-0 font-mono text-[0.7rem] text-ink-faint">
                    {entry.wins}–{entry.losses}
                  </span>
                  <span className="w-14 shrink-0 text-right font-mono text-sm font-bold text-sonar">
                    {entry.elo}
                  </span>
                </motion.li>
              );
            })}
          </ol>
        )}
      </Panel>

      <p className="text-center text-[0.65rem] text-ink-faint">{t('leaderboard.hint')}</p>
    </div>
  );
}
