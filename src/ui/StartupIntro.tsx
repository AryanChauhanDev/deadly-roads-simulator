import React, { useEffect, useState } from 'react';
import './startupIntro.css';

const DURATION_MS = 4600;
const SEEN_KEY = 'dr-intro-seen';

const shouldPlay = () =>
  window.sessionStorage.getItem(SEEN_KEY) !== '1' &&
  !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Animated title card over the loading screen. Any key, tap or pad button skips it. */
export const StartupIntro: React.FC = () => {
  const [playing, setPlaying] = useState(shouldPlay);

  useEffect(() => {
    if (!playing) return;
    const finish = () => {
      window.sessionStorage.setItem(SEEN_KEY, '1');
      setPlaying(false);
    };
    const timer = window.setTimeout(finish, DURATION_MS);
    const pad = window.setInterval(() => {
      if (navigator.getGamepads?.().some((p) => p?.buttons.some((b) => b.pressed))) finish();
    }, 100);
    window.addEventListener('keydown', finish);
    window.addEventListener('pointerdown', finish);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(pad);
      window.removeEventListener('keydown', finish);
      window.removeEventListener('pointerdown', finish);
    };
  }, [playing]);

  if (!playing) return null;
  return (
    <div className="dr-intro" data-testid="startup-intro">
      {/* shortcut: working studio name, replace once the owner chooses one. */}
      <em>Deadly Roads Studio presents</em>
      <svg viewBox="0 0 120 60" aria-hidden="true">
        <path d="M4 54L40 12L62 38L76 24L116 54Z" pathLength="1" />
      </svg>
      <h1>
        Deadly <span>Roads</span>
      </h1>
      <p>World Truck &amp; Bus Simulator</p>
      <small>Press any key to skip</small>
    </div>
  );
};
