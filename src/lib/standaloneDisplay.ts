export const standaloneMode = "(display-mode: standalone)";

export function isStandalone() {
  return window.matchMedia(standaloneMode).matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
