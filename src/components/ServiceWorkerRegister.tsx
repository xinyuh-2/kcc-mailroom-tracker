'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;

    async function setupServiceWorker() {
      try {
        // Disable service workers during development
        if (process.env.NODE_ENV === 'development') {
          const registrations =
            await navigator.serviceWorker.getRegistrations();

          for (const registration of registrations) {
            if (
              registration.active?.scriptURL ===
                `${window.location.origin}/sw.js` ||
              registration.waiting?.scriptURL ===
                `${window.location.origin}/sw.js` ||
              registration.installing?.scriptURL ===
                `${window.location.origin}/sw.js`
            ) {
              await registration.unregister();
            }
          }

          // Remove outdated mailroom caches only
          if ('caches' in window) {
            const keys = await caches.keys();

            await Promise.all(
              keys
                .filter((key) => key.startsWith('mailroom-'))
                .map((key) => caches.delete(key))
            );
          }

          return;
        }

        // Service workers require a secure context
        if (!window.isSecureContext) return;

        const registration =
          await navigator.serviceWorker.register('/sw.js', {
            updateViaCache: 'none',
          });

        await registration.update();
      } catch (error) {
        console.error('Service worker setup failed:', error);
      }
    }

    void setupServiceWorker();
  }, []);

  return null;
}