// Naikkan VERSION setiap kali file aplikasi diubah agar perangkat mengambil versi baru.
const VERSION = 'dzikir-v10';
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './manifest.webmanifest',
  './fonts/amiri-arabic-400.woff2',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// cache: 'reload' melewati cache HTTP browser, supaya versi baru tidak terisi file lama.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith('dzikir-') && k !== VERSION);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
    if (!old.length) return; // pemasangan pertama
    // Pembaruan: muat ulang halaman yang masih menjalankan versi lama. Jangan di-await,
    // karena navigasinya sendiri menunggu activate selesai.
    const pages = await self.clients.matchAll({ type: 'window' });
    for (const page of pages) page.navigate(page.url).catch(() => {});
  })());
});

// Cache dulu (cepat & offline), sambil memperbarui cache dari jaringan di latar belakang.
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  event.respondWith(
    caches.open(VERSION).then(async cache => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' }))
        .then(res => {
          if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);

      if (cached) {
        event.waitUntil(network);
        return cached;
      }
      const res = await network;
      if (res) return res;
      if (req.mode === 'navigate') return cache.match('./index.html');
      return Response.error();
    })
  );
});
