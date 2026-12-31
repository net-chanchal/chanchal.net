// Removes the service worker that earlier versions installed. It kept Safari busy in the background.
// Keep this file in place: browsers fetch it to replace the old worker, and it then deletes itself.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('my-ledger-'))await caches.delete(k);
  await self.registration.unregister();
})()));
