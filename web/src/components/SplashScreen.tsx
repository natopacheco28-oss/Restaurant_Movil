import { useEffect, useState } from "react";

let splashAlreadyShown = false;

/**
 * Premium opening animation. It is rendered once per app launch (not on tab changes
 * or when returning from background) and fades into the app. Respects reduced motion.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<"in" | "out" | "gone">(splashAlreadyShown ? "gone" : "in");

  useEffect(() => {
    if (splashAlreadyShown) { setPhase('gone'); return; }
    splashAlreadyShown = true;
    const reduce = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hold = reduce ? 150 : 1800;
    const fade = reduce ? 150 : 400;
    const t1 = window.setTimeout(() => setPhase("out"), hold);
    const t2 = window.setTimeout(() => setPhase("gone"), hold + fade);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, []);

  if (phase === "gone") return null;

  return (
    <div className={"splash" + (phase === "out" ? " splash-out" : "")} aria-hidden="true">
      <div className="splash-bg" />
      <div className="splash-grid" />
      <div className="splash-orb splash-orb-1" />
      <div className="splash-orb splash-orb-2" />
      <div className="splash-orb splash-orb-3" />
      <div className="splash-ring splash-ring-1" />
      <div className="splash-ring splash-ring-2" />
      <div className="splash-particles">
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} className={"splash-particle p" + (i + 1)} />
        ))}
      </div>
      <div className="splash-content">
        <div className="splash-logo-wrap">
          <div className="splash-logo-glow" />
          <div className="splash-logo" style={{ background: "transparent", boxShadow: "none" }}>
            <img src="/app-icon.png" alt="Restaurant Movil" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            <span className="splash-logo-shine" />
          </div>
        </div>
        <h1 className="splash-title">Restaurant Movil</h1>
        <p className="splash-sub">Sistema de gestión para restaurantes</p>
        <div className="splash-progress"><span /></div>
      </div>
      <div className="splash-credit">Desarrollado por Nathanael Pacheco</div>
    </div>
  );
}
