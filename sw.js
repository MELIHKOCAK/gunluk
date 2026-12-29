// Dosyalardan biri değişince VERSION da değişmeli; npm test doğru değeri söyler.
const VERSION = '79e1e4ca9469';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'core.js', 'store.js', 'drive.js', 'backup.js', 'zip.js', 'config.js',
  'sheet.js', 'tool.js', 'toolbar.js', 'frame.js', 'motion.js', 'pageitems.js', 'photos.js', 'stickers.js',
  'excalifont.woff', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
];

addEventListener('install', (e) => {
  skipWaiting();
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))));
});

addEventListener('fetch', (e) => {
  if (new URL(e.request.url).origin !== location.origin) return; // Drive istekleri önbelleğe girmez
  e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request)));
});
