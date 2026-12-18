/**
 * Red de seguridad contra la "pantalla negra" de Ionic: si una página queda
 * marcada como invisible (ion-page-invisible) y no hay ninguna otra página
 * visible en su contenedor, se muestra tras un momento. En condiciones
 * normales Ionic quita esa clase en ~300 ms y esto nunca actúa.
 */
const STUCK_MS = 900;

function isShown(el: Element): boolean {
  return !el.classList.contains('ion-page-hidden') && !el.classList.contains('ion-page-invisible');
}

export function startPageWatchdog(): void {
  const firstSeen = new WeakMap<Element, number>();
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const now = Date.now();
    for (const el of document.querySelectorAll('.ion-page.ion-page-invisible')) {
      if (el.classList.contains('ion-page-hidden')) continue;
      const parent = el.parentElement;
      const siblingShown = parent
        ? Array.from(parent.children).some(
            (c) => c !== el && c.classList.contains('ion-page') && isShown(c),
          )
        : false;
      if (siblingShown) {
        firstSeen.delete(el);
        continue;
      }
      const seen = firstSeen.get(el);
      if (seen === undefined) firstSeen.set(el, now);
      else if (now - seen > STUCK_MS) {
        el.classList.remove('ion-page-invisible');
        firstSeen.delete(el);
      }
    }
  }, 300);
}

/** Errores sueltos (promesas sin catch, etc.): se registran, nunca tumban la app. */
export function startGlobalErrorHandlers(report: (e: unknown, ctx: string) => void): void {
  window.addEventListener('unhandledrejection', (e) => {
    report(e.reason, 'promesa sin manejar');
  });
  window.addEventListener('error', (e) => {
    report(e.error ?? e.message, 'error global');
  });
}
