/* Quadra — service worker
   IMPORTANTE: incrementa VERSION a ogni modifica dell'app,
   altrimenti il tablet continuerà a mostrare la versione vecchia. */
const VERSION = 'v1.4-20261231';
const CACHE = 'conta-cassa-' + VERSION;
const FISSI = 'quadra-fissi-1';      // pezzi esterni con la versione nell'indirizzo: non cambiano mai

const ASSETS = [
  './',
  'index.html',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png'
];

/* Installazione: mette in cache i file dell'app */
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .catch(() => {})   // se un file manca, l'installazione non fallisce
  );
});

/* Attivazione: elimina le cache delle versioni precedenti */
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k.startsWith('conta-cassa-') && k !== CACHE)
            .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* Messaggio dalla pagina: applica subito l'aggiornamento */
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/* Notifiche delle chiusure: le spedisce il worker, qui si mostrano */
self.addEventListener('push', event => {
  let d = {};
  try { d = event.data.json(); } catch (e) {}
  event.waitUntil(self.registration.showNotification(d.titolo || 'Quadra', {
    body: d.testo || 'Nuovo avviso', icon: 'icon-192.png', badge: 'icon-192.png'
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const casa = self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
      const aperta = lista.find(c => c.url.startsWith(casa));
      return aperta ? aperta.focus() : self.clients.openWindow(casa);
    })
  );
});

/* Pagina: vince la rete, ma se tarda più di un secondo si apre quella già sul dispositivo
   (la nuova arriva dietro e compare l'avviso). Senza rete si apre comunque.
   Firebase e caratteri: una volta scaricati si prendono dal dispositivo. */
function metti(dove, req, res) {
  if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
    const copia = res.clone();
    return caches.open(dove).then(c => c.put(req, copia)).catch(() => {});
  }
  return Promise.resolve();
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);

  const fisso = (u.hostname === 'www.gstatic.com' && /^\/firebasejs\/\d+\.\d+\.\d+\//.test(u.pathname)) || u.hostname === 'fonts.gstatic.com';
  if (fisso || u.hostname === 'fonts.googleapis.com') {
    if (req.mode !== 'cors') return;
    event.respondWith(caches.open(FISSI).then(c => c.match(req)).catch(() => null).then(hit =>
      hit || fetch(req).then(res => { const salva = metti(FISSI, req, res); return salva.then(() => res); })));
    return;
  }
  if (u.origin !== self.location.origin) return;

  const rete = fetch(req);
  event.waitUntil(rete.then(res => metti(CACHE, req, res)).catch(() => {}));      // anche se intanto si è aperta la copia
  const copia = () => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : undefined));
  const lenta = req.mode === 'navigate'
    ? new Promise(ok => setTimeout(() => copia().then(hit => { if (hit) ok(hit); }).catch(() => {}), 1000)) : null;
  const vera = rete.then(res => res).catch(() => copia().then(hit => hit || caches.match('index.html')).then(hit => hit || Promise.reject(new Error('senza rete'))));
  event.respondWith(lenta ? Promise.race([vera, lenta]) : vera);
});
