// When Home's "Add to home screen" card (components/layout/InstallPrompt.tsx) may show.
// Tiny on purpose: main.tsx uses it before the app loads.
export const INSTALL_DISMISSED_KEY = "vp-install-dismissed";

export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

/** A phone-sized screen, not installed, card not closed before. */
export function installCardWanted(): boolean {
  let dismissed = false;
  try { dismissed = !!localStorage.getItem(INSTALL_DISMISSED_KEY); } catch { /* private mode */ }
  return !dismissed && !isStandalone() && window.innerWidth < 1024;
}
