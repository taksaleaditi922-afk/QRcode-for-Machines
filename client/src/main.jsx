import UiTheme from './ui-theme.jsx';
﻿import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { applyWritingAssistance } from './writing-assistance.js';
import './styles.css';
import './responsive.css';
import './mobile-portals.css';
import './ui-capitalization.css';

async function startApp() {
  // Vite modules must come from the dev server, not a previous PWA cache.
  if (import.meta.env.DEV && 'serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      const appWorkers = registrations.filter(registration => {
        const worker = registration.active || registration.waiting || registration.installing;
        return worker && new URL(worker.scriptURL).origin === location.origin && new URL(worker.scriptURL).pathname === '/sw.js';
      });
      const controlledByApp = navigator.serviceWorker.controller && new URL(navigator.serviceWorker.controller.scriptURL).pathname === '/sw.js';
      await Promise.all(appWorkers.map(registration => registration.unregister()));
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key.startsWith('nexus-shell-')).map(key => caches.delete(key)));
      }
      if (controlledByApp && appWorkers.length) { location.reload(); return; }
    } catch { /* Render normally if browser storage is unavailable. */ }
  }
  document.addEventListener('focusin', event => applyWritingAssistance(event.target));
  createRoot(document.getElementById('root')).render(<React.StrictMode><UiTheme><BrowserRouter><App /></BrowserRouter></UiTheme></React.StrictMode>);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}
startApp();
