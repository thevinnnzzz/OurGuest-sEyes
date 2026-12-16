import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Guest links are opened from a printed QR code, usually in a phone browser.
 * A browser only allows fullscreen straight after a tap, so the page tries on
 * arrival and, if the browser says no, offers a small one-tap button instead.
 * Desktop guests and installed (standalone) apps do not need it.
 */

function isGuestPath(pathname) {
  return /^\/w\/[^/]+/.test(pathname || '');
}

function currentFullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function isStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.navigator.standalone === true
  );
}

function isTouchDevice() {
  return Boolean(window.matchMedia?.('(pointer: coarse)').matches);
}

function fullscreenSupported() {
  const el = document.documentElement;
  return typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function';
}

function enterFullscreen() {
  const el = document.documentElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      return el.requestFullscreen({ navigationUI: 'hide' });
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      return Promise.resolve(el.webkitRequestFullscreen());
    }
  } catch (err) {
    return Promise.reject(err);
  }
  return Promise.reject(new Error('Fullscreen is not available in this browser.'));
}

export default function GuestFullscreen() {
  const { pathname } = useLocation();
  const onGuestPage = isGuestPath(pathname);
  const [canAsk] = useState(
    () => typeof window !== 'undefined' && fullscreenSupported() && !isStandalone(),
  );
  const [inFullscreen, setInFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(currentFullscreenElement()),
  );
  const [showTap, setShowTap] = useState(false);
  const triedRef = useRef(false);
  const settledRef = useRef(false);
  const wasGuestRef = useRef(onGuestPage);

  // One automatic try per visit. If the browser needs a tap, the button below
  // is the tap.
  useEffect(() => {
    if (!onGuestPage || !canAsk || triedRef.current) return;
    if (currentFullscreenElement()) {
      settledRef.current = true;
      return;
    }
    triedRef.current = true;
    enterFullscreen()
      .then(() => setShowTap(false))
      .catch(() => {
        if (isTouchDevice()) setShowTap(true);
      })
      .finally(() => {
        settledRef.current = true;
      });
  }, [onGuestPage, canAsk]);

  // Keep the button in sync with the browser, including when the guest leaves
  // fullscreen with the Android back gesture or the system bar.
  useEffect(() => {
    const sync = () => {
      const nowFullscreen = Boolean(currentFullscreenElement());
      setInFullscreen(nowFullscreen);
      if (nowFullscreen) setShowTap(false);
      else if (onGuestPage && canAsk && settledRef.current && isTouchDevice()) setShowTap(true);
    };
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      document.removeEventListener('webkitfullscreenchange', sync);
    };
  }, [onGuestPage, canAsk]);

  // Leaving the guest pages (owner portal, marketing page) drops the prompt;
  // coming back to a guest page brings it back when fullscreen was left.
  useEffect(() => {
    const wasGuest = wasGuestRef.current;
    wasGuestRef.current = onGuestPage;
    if (!onGuestPage) {
      setShowTap(false);
    } else if (
      !wasGuest &&
      settledRef.current &&
      canAsk &&
      !currentFullscreenElement() &&
      isTouchDevice()
    ) {
      setShowTap(true);
    }
  }, [onGuestPage, canAsk]);

  const goFullscreen = useCallback(() => {
    enterFullscreen()
      .then(() => setShowTap(false))
      .catch(() => setShowTap(true));
  }, []);

  if (!canAsk || !onGuestPage || inFullscreen || !showTap) return null;

  const isRegister = /^\/w\/[^/]+\/register\/?$/.test(pathname);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 flex justify-center px-4"
      style={{
        bottom: isRegister
          ? 'calc(1rem + env(safe-area-inset-bottom))'
          : 'calc(var(--oge-nav-h) + env(safe-area-inset-bottom) + 0.75rem)',
      }}
    >
      <button
        type="button"
        onClick={goFullscreen}
        className="pointer-events-auto flex items-center gap-2 rounded-full bg-brown px-4 py-2.5 text-xs font-medium text-cream shadow-soft transition active:scale-95"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4">
          <path
            d="M4 8V6a2 2 0 0 1 2-2h2M4 16v2a2 2 0 0 0 2 2h2M16 4h2a2 2 0 0 1 2 2v2M16 20h2a2 2 0 0 0 2-2v-2"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        Tap to go full screen
      </button>
    </div>
  );
}
