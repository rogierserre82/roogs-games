// Roog's Games 2.3: consolidated CSS and modular frontend. Online multiplayer needs internet.
const CACHE='roogs-games-shell-3.3.0';
const ASSETS=['/','/index.html','/coachroog-logo-transparent.png','/opening.wav','/laughing1.wav','/laughing2.wav','/laughing3.wav','/gun.wav','/boerenbridge-icon.jpg','/icon-192.png','/icon-512.png','/youlose.wav','/winner.mp3','/opening_boerenbridge.mp3','/styles.css','/js/00-core.js','/js/10-audio.js','/js/20-dialogs.js','/js/30-lobby.js','/js/40-actions.js','/js/50-animations.js','/js/60-table.js','/js/70-fire.js','/js/80-hand-layout.js'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('roogs-games-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
 const request=event.request;if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin||request.url.includes('/socket.io/')||new URL(request.url).pathname.startsWith('/__dev'))return;
 event.respondWith(fetch(request).then(response=>{if(response.ok){const clone=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(request,clone)))}return response}).catch(()=>caches.match(request).then(result=>result||caches.match('/index.html'))));
});
