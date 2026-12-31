const CACHE_NAME = 'worship-app-v100';

const PRECACHE_ASSETS = [
  './index.html',
  './style.css',
  './language.js',
  './ui-features.js',
  './player.js',
  './tuner.js',
  './admin.js',
  './app-storage.js',
  './app-settings.js',
  './app-search.js',
  './app.js',
  './live-playlists.js',
  './manifest.json',
  './icon.jpg'
];

const CACHEABLE_CROSS_ORIGIN_ORIGINS = new Set([
  'https://www.gstatic.com',
  'https://cdnjs.cloudflare.com',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://www.youtube.com'
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((name) => name.startsWith('worship-app-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

function matchCachedRequest(request) {
  return caches.open(CACHE_NAME)
    .then((cache) => cache.match(request, { ignoreSearch: true }))
    .then((cachedResponse) => cachedResponse || caches.match(request, { ignoreSearch: true }));
}

// Fetch Event - ចែកចេញជា ២ យុទ្ធសាស្ត្រ (សម្រាប់រូបភាព និង សម្រាប់កូដ)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // មិនធ្វើ Cache លើ Request របស់ Firebase ឡើយ
  if (event.request.url.includes('firestore.googleapis.com') || 
      event.request.url.includes('identitytoolkit.googleapis.com')) {
    return;
  }

  // ១. យុទ្ធសាស្ត្រ "Cache-First" សម្រាប់រូបភាព (សន្សំសំចៃអ៊ីនធឺណិត)
  if (event.request.destination === 'image' || event.request.url.includes('res.cloudinary.com')) {
    event.respondWith(
      matchCachedRequest(event.request).then((cachedResponse) => {
        // បើមានរូបភាពក្នុង Cache ស្រាប់ (ដែលបាន Download ទុក) គឺយកមកបង្ហាញភ្លាមៗ
        if (cachedResponse) {
          return cachedResponse;
        }
        // បើគ្មានទេ ទើបព្យាយាមទាញយកពីអ៊ីនធឺណិត
        return fetch(event.request);
      })
    );
    return;
  }

  // ២. យុទ្ធសាស្ត្រ "Network-First" សម្រាប់កូដ HTML, CSS, JS ដូចចាស់ 
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        const requestOrigin = new URL(event.request.url).origin;
        const isApprovedCrossOriginAsset =
          CACHEABLE_CROSS_ORIGIN_ORIGINS.has(requestOrigin) &&
          ['script', 'style', 'font'].includes(event.request.destination) &&
          (networkResponse.type === 'opaque' ||
            (networkResponse.type === 'cors' && networkResponse.status === 200));
        const isSameOriginAsset = networkResponse.status === 200 && networkResponse.type === 'basic';
        if (isSameOriginAsset || isApprovedCrossOriginAsset) {
          const responseToCache = networkResponse.clone();
          event.waitUntil(
            caches.open(CACHE_NAME)
              .then((cache) => cache.put(event.request, responseToCache))
              .catch((error) => console.warn('Unable to cache static asset:', error))
          );
        }
        return networkResponse;
      })
      .catch(() => {
        // បើដាច់អ៊ីនធឺណិត (Offline) ទើបយកកូដពី Cache មកបង្ហាញ
        return matchCachedRequest(event.request);
      })
  );
});