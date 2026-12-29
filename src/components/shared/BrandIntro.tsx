"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

/**
 * Opening logo animation — a full-screen splash that plays once per browser
 * session (sessionStorage), before login or after refresh inside the app.
 * The VELUREX lotus petals draw in with a stagger, the wordmark letters rise,
 * a brass underline sweeps across, then the whole veil lifts.
 * Honours prefers-reduced-motion by fading in/out without choreography.
 */

const PETALS = [
  { d: "M0 -22 C 5 -14 5 -7 0 -1 C -5 -7 -5 -14 0 -22Z", o: 1 },
  { d: "M-13 -15 C -6.5 -12.5 -3 -8 -1.8 -1.5 C -9 -4 -12 -9 -13 -15Z", o: 0.85 },
  { d: "M13 -15 C 6.5 -12.5 3 -8 1.8 -1.5 C 9 -4 12 -9 13 -15Z", o: 0.85 },
  { d: "M-23 -3 C -15 -4 -8.5 -2 -2.5 1 C -10.5 3.6 -18 2 -23 -3Z", o: 0.8 },
  { d: "M23 -3 C 15 -4 8.5 -2 2.5 1 C 10.5 3.6 18 2 23 -3Z", o: 0.8 },
  { d: "M-6.5 4 C -2 1.5 2 1.5 6.5 4 C 2 6 -2 6 -6.5 4Z", o: 1 },
];

const LETTERS = ["V", "E", "L", "U", "R", "E", "X"];

const SEEN_KEY = "velurex-intro-played";

const noopSubscribe = () => () => {};

/** Read "already played this session" from sessionStorage (SSR-safe). */
function readPlayed(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function BrandIntro() {
  // Server snapshot "played" (no splash during SSR); the client decides.
  const played = useSyncExternalStore(noopSubscribe, readPlayed, () => true);
  const [elapsed, setElapsed] = useState(false);
  const reduce = useReducedMotion();

  const totalMs = reduce ? 700 : 2600;

  useEffect(() => {
    if (played) return;
    const t = setTimeout(() => {
      try {
        window.sessionStorage.setItem(SEEN_KEY, "1");
      } catch {
        /* private mode — splash simply won't persist */
      }
      setElapsed(true);
    }, totalMs);
    return () => clearTimeout(t);
  }, [played, totalMs]);

  const show = !played && !elapsed;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-pine pine-texture"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.55, ease: "easeInOut" } }}
          aria-hidden="true"
        >
          <div className="flex flex-col items-center">
            <motion.svg
              width="96"
              height="96"
              viewBox="0 0 64 64"
              initial={reduce ? { opacity: 0 } : { scale: 0.6, opacity: 0 }}
              animate={reduce ? { opacity: 1 } : { scale: 1, opacity: 1 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
            >
              <g transform="translate(32 26)">
                {PETALS.map((p, i) => (
                  <motion.path
                    key={i}
                    d={p.d}
                    fill="#B9873E"
                    style={{ opacity: p.o }}
                    initial={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                    animate={reduce ? { opacity: p.o } : { scale: 1, opacity: p.o }}
                    transition={{ delay: reduce ? 0.05 * i : 0.12 + 0.09 * i, duration: 0.42, ease: [0.22, 1.4, 0.36, 1] }}
                    transform-origin="0 0"
                  />
                ))}
              </g>
              <motion.text
                x="32"
                y="50"
                textAnchor="middle"
                fontFamily="Fraunces, Georgia, serif"
                fontSize="9"
                letterSpacing="2.4"
                fill="#FBF8F2"
              >
                {LETTERS.map((ch, i) => (
                  <motion.tspan
                    key={i}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
                    animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0 }}
                    transition={{ delay: reduce ? 0.1 * i : 0.55 + 0.06 * i, duration: 0.3 }}
                  >
                    {ch}
                  </motion.tspan>
                ))}
              </motion.text>
              <motion.text
                x="32"
                y="58.5"
                textAnchor="middle"
                fontFamily="Fraunces, Georgia, serif"
                fontSize="4.4"
                letterSpacing="3.2"
                fill="#B9873E"
                initial={reduce ? { opacity: 0 } : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: reduce ? 0.3 : 1.0, duration: 0.4 }}
              >
                HOSPITALITY MANAGEMENT SUITE
              </motion.text>
            </motion.svg>

            <motion.div
              className="mt-5 h-px bg-brass"
              initial={reduce ? { opacity: 0 } : { width: 0, opacity: 1 }}
              animate={reduce ? { opacity: 0.9 } : { width: 180, opacity: 0.9 }}
              transition={{ delay: reduce ? 0.2 : 0.95, duration: 0.6, ease: "easeInOut" }}
            />

            <motion.p
              className="mt-3 text-[11px] uppercase tracking-[0.3em] text-panel/50"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: reduce ? 0.3 : 1.2, duration: 0.5 }}
            >
              {reduce ? "Velurex HMS" : "Loading your suite…"}
            </motion.p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Inline animated brand mark for headers — a gentle petal shimmer that runs
 * once on mount. Used sparingly (login screen brand block).
 */
export function BrandMarkAnimated({ size = 40 }: { size?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      initial={reduce ? {} : { rotate: -6, scale: 0.92, opacity: 0 }}
      animate={reduce ? {} : { rotate: 0, scale: 1, opacity: 1 }}
      transition={{ duration: 0.6, ease: "easeOut" }}
    >
      <g transform="translate(32 26)">
        {PETALS.map((p, i) => (
          <motion.path
            key={i}
            d={p.d}
            fill="#B9873E"
            style={{ opacity: p.o }}
            initial={reduce ? {} : { scale: 0 }}
            animate={reduce ? {} : { scale: 1 }}
            transition={{ delay: 0.08 * i, duration: 0.4, ease: [0.22, 1.4, 0.36, 1] }}
            transform-origin="0 0"
          />
        ))}
      </g>
      <text x="32" y="47" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontSize="10" letterSpacing="1.8" fill="#FBF8F2">VELUREX</text>
      <text x="32" y="56" textAnchor="middle" fontFamily="Fraunces, Georgia, serif" fontSize="4.6" letterSpacing="3" fill="#B9873E">HMS</text>
    </motion.svg>
  );
}
