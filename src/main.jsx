import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
// Imported early so the install prompt is captured before React mounts.
import './lib/install.js';
import { preloadNoteCardFonts } from './lib/noteCard.js';
import { applyAppTheme } from './lib/appearance.js';

// Set the saved colour theme before the first paint, so a returning guest
// never sees the default palette flash on screen first.
applyAppTheme();

// Preload note card fonts on startup so they're available when needed.
preloadNoteCardFonts().catch(() => {});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// Enables "Add to Home Screen" / install as a standalone app. Production only,
// so the dev server is never shadowed by a service worker.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
