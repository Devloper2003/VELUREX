"use client";

import { useEffect, useState } from "react";

/**
 * Launch animation — plays every time the app is OPENED (new tab, installed
 * PWA on phone/tablet, or a browser refresh on desktop), on every device.
 *
 * It is rendered from the root layout, so it sits above whatever screen is
 * mounting underneath (login, hotel dashboard, owner console, booking page)
 * and the veil lifts once the app is ready. The artwork is the real app icon
 * (public/icons/icon-512.png) on the same plaster background the PWA
 * manifest declares, so the OS-generated install splash hands over to this
 * one without a visible jump.
 *
 * Choreography (CSS keyframes → starts at first paint, before hydration):
 *   0.00s  veil + tile pop in (scale 0.6 → 1, spring)
 *   0.15s  brass halo expands behind the tile and fades
 *   0.55s  highlight sweeps across the tile
 *   0.70s  wordmark + caption rise
 *   0.80s  thin brass progress line fills
 *   ~2.1s  veil lifts (fade + slight upward drift) → app revealed
 *
 * prefers-reduced-motion: a plain 0.4s fade in/out with no movement.
 * A redirect bounce (OAuth/payment return within 15s) is not a fresh "open"
 * and skips the choreography.
 */

const LAST_KEY = "velurex-launch-at";
const BOUNCE_MS = 15_000;

function lastLaunch(): number {
  try {
    return Number(window.sessionStorage.getItem(LAST_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export function LaunchSplash() {
  // Server renders the veil so there is never a flash of unstyled app content
  // before the first paint; the client decides when it lifts.
  const [phase, setPhase] = useState<"show" | "leave" | "gone">("show");

  useEffect(() => {
    let reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      /* no matchMedia — keep the full choreography */
    }

    const bounced = Date.now() - lastLaunch() < BOUNCE_MS;
    const totalMs = reduce ? 400 : 2150;

    const mark = () => {
      try {
        window.sessionStorage.setItem(LAST_KEY, String(Date.now()));
      } catch {
        /* private mode — simply replays on the next load */
      }
    };

    if (bounced) {
      mark();
      // A redirect bounce (OAuth / payment return) is not a fresh open.
      const skip = window.setTimeout(() => setPhase("gone"), 0);
      return () => window.clearTimeout(skip);
    }

    const leave = window.setTimeout(() => {
      mark();
      setPhase("leave");
    }, totalMs);

    const gone = window.setTimeout(
      () => setPhase("gone"),
      totalMs + (reduce ? 420 : 560),
    );

    // Never trap the user behind the veil: the safety net fires a little
    // after the choreography even if timers were throttled by the browser.
    const safety = window.setTimeout(() => {
      mark();
      setPhase("gone");
    }, totalMs + 4000);

    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(gone);
      window.clearTimeout(safety);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      className={`launch-veil ${phase === "leave" ? "launch-leave" : ""}`}
      aria-hidden="true"
      role="presentation"
    >
      {/* soft pine wash so the tile edge breathes against the plaster */}
      <div className="launch-wash" />
      <div className="launch-stack">
        <div className="launch-tile-wrap">
          <div className="launch-halo" />
          <div className="launch-tile">
            <img
              src="/icons/icon-512.png"
              alt=""
              draggable={false}
              width={512}
              height={512}
              className="launch-mark"
            />
            <div className="launch-shine" />
          </div>
        </div>
        <div className="launch-word">
          <span className="launch-wordmark">VELUREX</span>
          <span className="launch-rule" />
          <span className="launch-caption">Hotel Management Suite</span>
        </div>
        <div className="launch-bar">
          <div className="launch-bar-fill" />
        </div>
      </div>
    </div>
  );
}
