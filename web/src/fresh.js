// Pages are served with a 10-minute browser cache (GitHub Pages), so right after an update a phone may show the old
// page. On opening, and when the tab comes back, each page asks for version.json (never cached) and reloads once
// if a newer build is out.
/* global __BUILD__ */
export function stayFresh() {
  const check = () => fetch('./version.json?t=' + Date.now(), { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      if (!j || !j.v || j.v === __BUILD__ || parseInt(j.v, 36) <= parseInt(__BUILD__, 36)) return;
      const k = 'fresh-' + j.v;
      try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, '1'); } catch { return; }
      location.reload();
    })
    .catch(() => {});
  check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
