/**
 * App shell.
 *
 * Screen routing is driven by the ENGINE's phase wherever possible rather than
 * by local UI state — placement, battle and result are properties of the match,
 * not of the navigation. That keeps the UI from ever showing a screen the game
 * state does not actually support (a reconnect in Phase 3 lands correctly with
 * no extra work).
 */

import { useState } from 'react';
import { motion } from 'framer-motion';
import type { GadgetId } from '@/game/engine';
import type { Difficulty } from '@/game/ai/opponent';
import { useMatchStore } from '@/stores/matchStore';
import { useMatchView } from '@/stores/useMatchView';
import { MainMenu, type MenuTarget } from '@/features/menu/MainMenu';
import { SetupScreen } from '@/features/setup/SetupScreen';
import { LobbyScreen } from '@/features/lobby/LobbyScreen';
import { CodexScreen } from '@/features/codex/CodexScreen';
import { ProfileScreen } from '@/features/profile/ProfileScreen';
import { AchievementsScreen } from '@/features/profile/AchievementsScreen';
import { ShopScreen } from '@/features/shop/ShopScreen';
import { ReplayScreen } from '@/features/replay/ReplayScreen';
import { LeaderboardScreen } from '@/features/leaderboard/LeaderboardScreen';
import { PlacementScreen } from '@/features/placement/PlacementScreen';
import { BattleScreen } from '@/features/battle/BattleScreen';
import { ResultScreen } from '@/features/battle/ResultScreen';
import { useOnlineStore } from '@/stores/onlineStore';
import { useProgressionStore } from '@/stores/progressionStore';

type Route =
  | 'menu'
  | 'setup'
  | 'onlineSetup'
  | 'lobby'
  | 'codex'
  | 'profile'
  | 'achievements'
  | 'shop'
  | 'replays'
  | 'leaderboard';

export function App() {
  const [route, setRoute] = useState<Route>('menu');
  const [lastSetup, setLastSetup] = useState<{ difficulty: Difficulty; gadgets: GadgetId[] } | null>(null);
  const [onlineGadgets, setOnlineGadgets] = useState<GadgetId[]>([]);

  // Gadgets the player has actually bought — the setup screen offers these.
  const unlockedGadgets = useProgressionStore((s) => s.unlockedGadgets);
  const phase = useMatchStore((s) => s.state?.phase ?? null);
  const view = useMatchView();
  const startOffline = useMatchStore((s) => s.startOffline);
  const reset = useMatchStore((s) => s.reset);

  function handleMenu(target: MenuTarget) {
    if (target === 'play') setRoute('setup');
    if (target === 'multiplayer') setRoute('onlineSetup');
    if (target === 'codex') setRoute('codex');
    // Profile and statistics are the same page — splitting a dozen numbers
    // across two screens would leave both looking empty.
    if (target === 'profile' || target === 'stats') setRoute('profile');
    if (target === 'achievements') setRoute('achievements');
    if (target === 'shop') setRoute('shop');
    if (target === 'replays') setRoute('replays');
    if (target === 'leaderboard') setRoute('leaderboard');
  }

  function handleStart(difficulty: Difficulty, gadgets: GadgetId[]) {
    setLastSetup({ difficulty, gadgets });
    startOffline(difficulty, gadgets);
  }

  function backToMenu() {
    // Leaving also withdraws an unclaimed lobby, so it stops being advertised.
    void useOnlineStore.getState().leave();
    reset();
    setRoute('menu');
  }

  // The active match always wins over menu navigation.
  const screen = phase ?? route;

  return (
    /*
     * Deliberately NOT wrapped in <AnimatePresence mode="wait">.
     *
     * That mode holds the incoming screen back until the outgoing one finishes
     * its exit animation — and animations are driven by requestAnimationFrame,
     * which browsers suspend entirely while a tab is hidden. Backgrounding the
     * tab mid-transition would leave the app frozen on the old screen with no
     * way to recover. Keying the element is enough: React swaps immediately and
     * the new screen fades itself in.
     */
    <motion.main
      key={screen}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="min-h-dvh"
    >
      {screen === 'menu' && <MainMenu onSelect={handleMenu} />}

      {screen === 'setup' && (
        <SetupScreen
          unlocked={unlockedGadgets}
          onStart={handleStart}
          onBack={() => setRoute('menu')}
        />
      )}

      {screen === 'onlineSetup' && (
        <SetupScreen
          online
          unlocked={unlockedGadgets}
          onStart={(_difficulty, gadgets) => {
            setOnlineGadgets(gadgets);
            setRoute('lobby');
          }}
          onBack={() => setRoute('menu')}
        />
      )}

      {screen === 'lobby' && (
        <LobbyScreen gadgets={onlineGadgets} onBack={backToMenu} />
      )}

      {screen === 'codex' && <CodexScreen onBack={() => setRoute('menu')} />}

      {screen === 'profile' && <ProfileScreen onBack={() => setRoute('menu')} />}

      {screen === 'achievements' && <AchievementsScreen onBack={() => setRoute('menu')} />}

      {screen === 'shop' && <ShopScreen onBack={() => setRoute('menu')} />}

      {screen === 'replays' && <ReplayScreen onBack={() => setRoute('menu')} />}

      {screen === 'leaderboard' && <LeaderboardScreen onBack={() => setRoute('menu')} />}

      {screen === 'placement' && <PlacementScreen onBack={backToMenu} />}

      {screen === 'battle' && <BattleScreen onExit={backToMenu} />}

      {screen === 'finished' && view && (
        <ResultScreen
          view={view}
          onRematch={() => {
            if (lastSetup) handleStart(lastSetup.difficulty, lastSetup.gadgets);
          }}
          onMenu={backToMenu}
        />
      )}
    </motion.main>
  );
}
