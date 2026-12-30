// يُنسخ إلى dist/sw.js عبر scripts/build.mjs. يخزن ملفات التطبيق فقط، لا بياناتك.
const CACHE = 'mb-50ba0600922f';
const FILES = [
 "./apps/basira/index.html",
 "./apps/basira/src/app.mjs",
 "./apps/basira/src/entry.mjs",
 "./apps/basira/src/styles.css",
 "./apps/daily/index.html",
 "./apps/daily/src/app.mjs",
 "./apps/daily/src/styles.css",
 "./apps/hub/index.html",
 "./apps/hub/src/app.mjs",
 "./apps/hub/src/styles.css",
 "./apps/mahfazati/index.html",
 "./apps/mahfazati/src/app.mjs",
 "./apps/mahfazati/src/cash-tools.mjs",
 "./apps/mahfazati/src/entry.mjs",
 "./apps/mahfazati/src/quick-add.mjs",
 "./apps/mahfazati/src/styles.css",
 "./icon-192.png",
 "./icon-512.png",
 "./index.html",
 "./manifest.webmanifest",
 "./packages/core-ledger/src/ai-contract.mjs",
 "./packages/core-ledger/src/backup-formats.mjs",
 "./packages/core-ledger/src/constants.mjs",
 "./packages/core-ledger/src/data-quality.mjs",
 "./packages/core-ledger/src/flows.mjs",
 "./packages/core-ledger/src/holdings.mjs",
 "./packages/core-ledger/src/index.mjs",
 "./packages/core-ledger/src/legacy-crypto.mjs",
 "./packages/core-ledger/src/mutations.mjs",
 "./packages/core-ledger/src/quarters.mjs",
 "./packages/core-ledger/src/real-return.mjs",
 "./packages/core-ledger/src/reconciliation.mjs",
 "./packages/core-ledger/src/stress.mjs",
 "./packages/core-ledger/src/structural-validation.mjs",
 "./packages/core-ledger/src/transfers.mjs",
 "./packages/core-ledger/src/v555-importer.mjs",
 "./packages/core-ledger/src/wealth.mjs",
 "./packages/core-ledger/src/xirr.mjs",
 "./packages/core-ledger/src/zakat-base.mjs",
 "./packages/core-ledger/src/zakat.mjs",
 "./packages/crypto-vault/src/auto-lock.mjs",
 "./packages/crypto-vault/src/biometrics.mjs",
 "./packages/crypto-vault/src/crypto.mjs",
 "./packages/crypto-vault/src/idb-store.mjs",
 "./packages/crypto-vault/src/index.mjs",
 "./packages/crypto-vault/src/lockout.mjs",
 "./packages/crypto-vault/src/session-cache.mjs",
 "./packages/crypto-vault/src/tab-sync.mjs",
 "./packages/market-data/src/flows.mjs",
 "./packages/market-data/src/index.mjs",
 "./packages/market-data/src/quotes.mjs",
 "./packages/ui-kit/src/design-system.css",
 "./packages/ui-kit/src/ui.mjs",
 "./packages/ui-kit/src/version.mjs",
 "./register-sw.mjs"
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('mb-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e && e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isHtml = e.request.mode === 'navigate' || url.pathname.endsWith('.html');
  if (isHtml) {
    e.respondWith(
      fetch(e.request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })))
    );
    return;
  }
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
