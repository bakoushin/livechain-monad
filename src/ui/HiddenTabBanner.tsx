import { useEffect, useState } from "react";

// Chrome throttles main-thread timers in hidden tabs (~1/s, harder after 5
// minutes) — a backgrounded broadcast silently degrades. Say so instead of
// quietly reporting a low rate.
export function useTabHidden(): boolean {
  const [hidden, setHidden] = useState(document.hidden);
  useEffect(() => {
    const fn = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", fn);
    return () => document.removeEventListener("visibilitychange", fn);
  }, []);
  return hidden;
}

export function HiddenTabBanner({ wasHiddenWhileLive }: { wasHiddenWhileLive: boolean }) {
  if (!wasHiddenWhileLive) return null;
  return (
    <div className="banner warn">
      This tab was backgrounded while streaming — the browser throttles hidden tabs, so the
      achieved frame rate dropped below the target. Keep the tab visible while live.
    </div>
  );
}
