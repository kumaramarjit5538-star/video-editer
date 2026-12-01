// Adds COOP/COEP headers via a service worker so SharedArrayBuffer (FFmpeg.wasm) works on GitHub Pages.
if (typeof window === 'undefined') {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
  self.addEventListener('fetch', e => {
    const r = e.request;
    if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return;
    e.respondWith(fetch(r).then(res => {
      if (res.status === 0) return res;
      const h = new Headers(res.headers);
      h.set('Cross-Origin-Embedder-Policy', 'require-corp');
      h.set('Cross-Origin-Opener-Policy', 'same-origin');
      return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
    }).catch(console.error));
  });
} else {
  (async () => {
    if (window.crossOriginIsolated || !('serviceWorker' in navigator)) return;
    const src = document.currentScript.src;
    const reg = await navigator.serviceWorker.register(src);
    if (reg.active && !navigator.serviceWorker.controller) location.reload();
    else reg.addEventListener('updatefound', () => location.reload());
  })();
}
