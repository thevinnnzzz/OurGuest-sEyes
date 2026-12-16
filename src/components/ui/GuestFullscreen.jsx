import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Guest links are opened from a printed QR code, usually in a phone browser.
 * A browser only allows fullscreen straight after a tap, so the page tries on
 * arrival and, if the browser says no, offers a small one-tap button instead.
 * Desktop guests and apps that are already edge to edge do not need it.
 */

function isGuestPath(pathname) {
  return /^\/w\/[^/]+/.test(pathname || '');
}

function currentFullscreenElement() {
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement ||
    null
  );
}

function isAlreadyFullApp() {
  // An iPhone/iPad home-screen app has no browser bars to hide. An Android
  // home-screen app (standalone) still shows the status bar, so it can use
  // the Fullscreen API to hide it.
  return (
    window.navigator.standalone === true ||
    Boolean(window.matchMedia?.('(display-mode: fullscreen)').matches)
  );
}

function isTouchDevice() {
  return Boolean(
    window.matchMedia?.('(pointer: coarse)').matches ||
      window.matchMedia?.('(hover: none)').matches ||
      window.navigator.maxTouchPoints > 0 ||
      'ontouchstart' in window,
  );
}

function fullscreenSupported() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled ?? true;
  return (
    enabled &&
    (typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function' ||
      typeof el.mozRequestFullScreen === 'function' ||
      typeof el.msRequestFullscreen === 'function')
  );
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Tries each variant the browser may accept. Some browsers reject the options
 * object, and some older engines resolve a request that did not start, so the
 * fullscreen element is checked before the attempt counts as done.
 */
async function enterFullscreen() {
  const el = document.documentElement;
  const attempts = [];

  if (typeof el.requestFullscreen === 'function') {
    attempts.push(() => el.requestFullscreen({ navigationUI: 'hide' }));
    attempts.push(() => el.requestFullscreen());
  }
  if (typeof el.webkitRequestFullscreen === 'function') {
    attempts.push(() => Promise.resolve(el.webkitRequestFullscreen()));
  }
  if (typeof el.mozRequestFullScreen === 'function') {
    attempts.push(() => Promise.resolve(el.mozRequestFullScreen()));
  }
  if (typeof el.msRequestFullscreen === 'function') {
    attempts.push(() => Promise.resolve(el.msRequestFullscreen()));
  }

  if (!attempts.length) {
    throw new Error('Fullscreen is not available in this browser.');
  }

  let lastError = null;
  for (const attempt of attempts) {
    try {
      await attempt();
      if (currentFullscreenElement()) return;
      // Give engines that set the element on the next tick a short moment.
      await wait(120);
      if (currentFullscreenElement()) return;
      lastError = new Error('Fullscreen did not start.');
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('Fullscreen is not available in this browser.');
}

export default function GuestFullscreen() {
  const { pathname } = useLocation();
  const onGuestPage = isGuestPath(pathname);
  const [canAsk] = useState(
    () => typeof window !== 'undefined' && fullscreenSupported() && !isAlreadyFullApp(),
  );
  const [inFullscreen, setInFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(currentFullscreenElement()),
  );
  const [showTap, setShowTap] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const triedRef = useRef(false);
  const settledRef = useRef(false);
  const wasGuestRef = useRef(onGuestPage);
  const busyRef = useRef(false);

  // One automatic try per visit. If the browser needs a tap, the button below
  // is the tap. Show the button whenever that try did not actually enter
  // fullscreen, even if the browser resolved the request without doing so.
  useEffect(() => {
    if (!onGuestPage || !canAsk || triedRef.current) return undefined;
    if (currentFullscreenElement()) {
      settledRef.current = true;
      return undefined;
    }
    triedRef.current = true;
    let alive = true;
    enterFullscreen()
      .catch(() => {})
      .finally(() => {
        if (!alive) return;
        settledRef.current = true;
        if (!currentFullscreenElement() && isTouchDevice()) setShowTap(true);
      });
    return () => {
      alive = false;
    };
  }, [onGuestPage, canAsk]);

  // Keep the button in sync with the browser, including when the guest leaves
  // fullscreen with the Android back gesture or the system bar.
  useEffect(() => {
    const sync = () => {
      const nowFullscreen = Boolean(currentFullscreenElement());
      setInFullscreen(nowFullscreen);
      setBlocked(false);
      if (nowFullscreen) setShowTap(false);
      else if (onGuestPage && canAsk && settledRef.current && isTouchDevice()) setShowTap(true);
    };
    const onError = () => {
      if (!onGuestPage || !canAsk) return;
      setInFullscreen(false);
      if (isTouchDevice()) setShowTap(true);
    };
    const events = [
      'fullscreenchange',
      'webkitfullscreenchange',
      'mozfullscreenchange',
      'MSFullscreenChange',
    ];
    const errors = ['fullscreenerror', 'webkitfullscreenerror'];
    events.forEach((name) => document.addEventListener(name, sync));
    errors.forEach((name) => document.addEventListener(name, onError));
    return () => {
      events.forEach((name) => document.removeEventListener(name, sync));
      errors.forEach((name) => document.removeEventListener(name, onError));
    };
  }, [onGuestPage, canAsk]);

  // Leaving the guest pages (owner portal, marketing page) drops the prompt;
  // coming back to a guest page brings it back when fullscreen was left.
  useEffect(() => {
    const wasGuest = wasGuestRef.current;
    wasGuestRef.current = onGuestPage;
    if (!onGuestPage) {
      setShowTap(false);
      setBlocked(false);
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
    if (busyRef.current) return;
    busyRef.current = true;
    setBlocked(false);
    // enterFullscreen starts the browser request right here in the tap.
    enterFullscreen()
      .then(() => setShowTap(false))
      .catch(() => {
        setShowTap(true);
        setBlocked(true);
      })
      .finally(() => {
        busyRef.current = false;
      });
  }, []);

  if (!canAsk || !onGuestPage || inFullscreen || !showTap) return null;

  const isRegister = /^\/w\/[^/]+\/register\/?$/.test(pathname);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-40 flex flex-col items-center gap-2 px-4"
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
      {blocked && (
        <p
          role="alert"
          className="max-w-[17rem] rounded-xl bg-brown-dark px-3 py-1.5 text-center text-[11px] leading-snug text-cream shadow-card"
        >
          Your browser blocked full screen. Tap the button again, or open the browser menu and choose
          Full screen.
        </p>
      )}
    </div>
  );
}
