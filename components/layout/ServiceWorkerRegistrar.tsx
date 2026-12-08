'use client';

import { useEffect } from 'react';

export default function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const base = window.location.pathname.startsWith('/Xeroc-Utility') ? '/Xeroc-Utility' : '';
    const swUrl = `${base}/sw.js`;

    const register = () => {
      navigator.serviceWorker.register(swUrl).catch(() => {
        // Ignore registration errors in restricted/private contexts
      });
    };

    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
      return () => window.removeEventListener('load', register);
    }
  }, []);

  return null;
}
