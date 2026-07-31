/**
 * Lobby: sign in, open a match or join one.
 *
 * The screen is built around the join code, because that is what a player
 * actually does here — read five characters aloud to a friend. Everything else
 * (browsing open matches, securing the account) is arranged around it rather
 * than competing with it.
 */

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button } from '@/components/ui/Button';
import { Panel } from '@/components/ui/Panel';
import { t } from '@/i18n/de';
import { cn } from '@/lib/cn';
import type { GadgetId } from '@/game/engine';
import { useOnlineStore } from '@/stores/onlineStore';
import { useSessionStore } from '@/stores/sessionStore';

export function LobbyScreen({
  gadgets,
  onBack,
}: {
  gadgets: GadgetId[];
  onBack: () => void;
}) {
  const session = useSessionStore();
  const online = useOnlineStore();
  const [code, setCode] = useState('');
  const [listed, setListed] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void useOnlineStore.getState().openLobby();
  }, []);

  const connecting = session.status === 'connecting' || session.status === 'idle';

  if (session.status === 'unavailable') {
    return (
      <Centered>
        <p className="max-w-sm text-center text-sm text-ink-dim">{t('online.unavailable')}</p>
        <Button onClick={onBack}>{t('common.back')}</Button>
      </Centered>
    );
  }

  if (online.phase === 'waiting') {
    return (
      <WaitingRoom
        code={online.code ?? ''}
        copied={copied}
        onCopy={() => {
          void navigator.clipboard?.writeText(online.code ?? '');
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
        onCancel={() => void useOnlineStore.getState().leave().then(onBack)}
      />
    );
  }

  return (
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-6 p-6">
      <Header
        callSign={session.user?.displayName ?? '…'}
        anonymous={session.user?.isAnonymous ?? true}
        busy={session.upgrading}
        onSecure={() => void useSessionStore.getState().upgradeToGoogle()}
        onBack={onBack}
      />

      <AnimatePresence>
        {(online.error || session.error) && (
          <motion.p
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="rounded-lg border border-damage/40 bg-damage/10 px-3 py-2 text-sm text-damage"
          >
            {t(online.error ?? session.error ?? '')}
          </motion.p>
        )}
      </AnimatePresence>

      {connecting ? (
        <Centered>
          <Pulse />
          <p className="text-sm text-ink-dim">{t('online.connecting')}</p>
        </Centered>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Panel title={t('online.host')} className="justify-between">
              <div className="flex h-full flex-col gap-4">
                <p className="text-sm text-ink-dim">{t('online.hostDesc')}</p>

                <label className="flex cursor-pointer items-start gap-2 text-xs text-ink-dim">
                  <input
                    type="checkbox"
                    checked={listed}
                    onChange={(event) => setListed(event.target.checked)}
                    className="mt-0.5 accent-[var(--color-sonar)]"
                  />
                  <span>
                    <span className="block text-ink">{t('online.listed')}</span>
                    <span className="text-ink-faint">{t('online.listedHint')}</span>
                  </span>
                </label>

                <Button
                  variant="primary"
                  size="lg"
                  disabled={online.busy}
                  onClick={() => void useOnlineStore.getState().host(gadgets, listed)}
                  className="mt-auto"
                >
                  {t('online.hostAction')}
                </Button>
              </div>
            </Panel>

            <Panel title={t('online.joinTitle')}>
              <form
                className="flex h-full flex-col gap-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (code.trim().length > 0) {
                    void useOnlineStore.getState().join(code, gadgets);
                  }
                }}
              >
                <p className="text-sm text-ink-dim">{t('online.joinDesc')}</p>

                <div>
                  <label htmlFor="join-code" className="readout">
                    {t('online.codeLabel')}
                  </label>
                  <input
                    id="join-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                    maxLength={5}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="ABCDE"
                    className={cn(
                      'mt-1 w-full rounded-lg border border-grid bg-hull/60 px-3 py-2.5',
                      'text-center font-mono text-2xl uppercase tracking-[0.4em] text-sonar',
                      'placeholder:text-ink-faint/40 focus:border-sonar focus:outline-none',
                    )}
                  />
                </div>

                <Button
                  type="submit"
                  size="lg"
                  disabled={online.busy || code.trim().length === 0}
                  className="mt-auto"
                >
                  {t('online.joinAction')}
                </Button>
              </form>
            </Panel>
          </div>

          <Panel title={t('online.openMatches')}>
            {online.lobbies.length === 0 ? (
              <p className="py-6 text-center text-sm text-ink-faint">
                {t('online.noOpenMatches')}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {online.lobbies.map((lobby) => (
                  <motion.li
                    key={lobby.code}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="flex items-center justify-between gap-3 rounded-lg border border-grid/60 bg-hull/40 px-3 py-2"
                  >
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-lg tracking-[0.2em] text-sonar">
                        {lobby.code}
                      </span>
                      <span className="text-xs text-ink-dim">
                        {t('online.hostedBy', { name: lobby.hostName })}
                      </span>
                    </span>
                    <Button
                      size="sm"
                      disabled={online.busy}
                      onClick={() => void useOnlineStore.getState().join(lobby.code, gadgets)}
                    >
                      {t('online.joinAction')}
                    </Button>
                  </motion.li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function Header({
  callSign,
  anonymous,
  busy,
  onSecure,
  onBack,
}: {
  callSign: string;
  anonymous: boolean;
  busy: boolean;
  onSecure: () => void;
  onBack: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-black uppercase tracking-[0.15em] text-sonar text-glow">
          {t('online.title')}
        </h1>
        <p className="readout mt-0.5">
          {t('online.callSign')}: <span className="text-ink">{callSign}</span>
        </p>
      </div>

      <div className="flex items-center gap-2">
        {anonymous ? (
          <Button
            size="sm"
            onClick={onSecure}
            disabled={busy}
            title={t('online.secureAccountHint')}
          >
            {t('online.secureAccount')}
          </Button>
        ) : (
          <span className="rounded border border-sonar/40 px-2 py-1 text-[0.65rem] uppercase tracking-wider text-sonar">
            {t('online.linked')}
          </span>
        )}
        <Button size="sm" variant="ghost" onClick={onBack}>
          {t('common.back')}
        </Button>
      </div>
    </header>
  );
}

/** The screen the host stares at while waiting — so it had better look alive. */
function WaitingRoom({
  code,
  copied,
  onCopy,
  onCancel,
}: {
  code: string;
  copied: boolean;
  onCopy: () => void;
  onCancel: () => void;
}) {
  return (
    <Centered>
      <Pulse />

      <h1 className="text-xl font-bold uppercase tracking-[0.2em] text-ink">
        {t('online.waiting')}
      </h1>
      <p className="max-w-xs text-center text-sm text-ink-dim">{t('online.waitingHint')}</p>

      <div className="flex flex-col items-center gap-2">
        <span className="readout">{t('online.yourCode')}</span>
        <motion.output
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="panel px-6 py-3 font-mono text-4xl tracking-[0.35em] text-sonar text-glow"
        >
          {code}
        </motion.output>
        <Button size="sm" variant="ghost" onClick={onCopy}>
          {copied ? t('online.copied') : t('online.copy')}
        </Button>
      </div>

      <Button variant="danger" size="sm" onClick={onCancel}>
        {t('common.cancel')}
      </Button>
    </Centered>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center gap-5 p-6">
      {children}
    </div>
  );
}

/** A slow radar sweep: the one animation on this screen, so it has to carry. */
function Pulse() {
  return (
    <div className="relative h-16 w-16">
      {[0, 1, 2].map((ring) => (
        <motion.span
          key={ring}
          className="absolute inset-0 rounded-full border border-sonar/60"
          initial={{ scale: 0.3, opacity: 0.8 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{
            duration: 2.4,
            repeat: Infinity,
            delay: ring * 0.8,
            ease: 'easeOut',
          }}
        />
      ))}
      <span className="absolute inset-[42%] rounded-full bg-sonar" />
    </div>
  );
}
