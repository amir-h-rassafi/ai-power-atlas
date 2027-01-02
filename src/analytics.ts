/** Lightweight Google Tag Manager / GA4 event helpers; silent on localhost and offline exports. */
declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

let lastSection: string | null = null;

function enabled(): boolean {
  return /^https?:$/.test(location.protocol) && !/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/.test(location.hostname);
}

export function trackEvent(name: string, params?: Record<string, string | number | boolean>): void {
  if (!enabled() || typeof window.gtag !== 'function') return;
  window.gtag('event', name, params ?? {});
}

/** Track hash section navigation without duplicating the container's initial page_view on load. */
export function trackSection(id: string, title: string): void {
  if (!enabled()) return;
  const page_path = `${location.pathname}#${id}`;
  if (lastSection === null) {
    lastSection = id;
    if (id !== 'overview') trackEvent('section_view', { section: id, page_path, page_title: title });
    return;
  }
  if (lastSection === id) return;
  lastSection = id;
  trackEvent('page_view', { page_path, page_location: location.href, page_title: title });
}
