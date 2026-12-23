import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'pos-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = ['/','/index.html','/manifest.webmanifest','/logo.svg','/icon-192.png','/icon-512.png', ...Object.keys(bundle).map(path => '/' + path)];
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const ASSETS = ${JSON.stringify(assets)};
const CACHE = 'punto-venta-' + ASSETS.join('|');
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('punto-venta-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match('/index.html'))));
  } else if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(response => response || fetch(event.request)));
  }
});
` });
    },
  }],
});
