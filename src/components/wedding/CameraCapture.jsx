import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PHOTO_FILTERS, filterCss } from '../../lib/constants.js';
import { MAX_VIDEO_SECONDS } from '../../lib/cloudinary.js';
import FilterCarousel from './camera/FilterCarousel.jsx';

const HOLD_MS = 320;
const MIN_RECORD_MS = 900;

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

const FLASH_ORDER = ['off', 'on', 'auto'];

/* ---------------------------------------------------------------- icons --- */

function CloseIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function FlashIcon({ mode, className = '' }) {
  const bolt = 'M13 2 4.5 13.5H10L9 22l8.5-11.5H12L13 2z';
  return (
    <svg viewBox="0 0 24 24" className={className} fill={mode === 'on' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d={bolt} />
      {mode === 'off' && <path d="M3 3l18 18" strokeLinecap="round" />}
      {mode === 'auto' && (
        <text x="15.5" y="9" fontSize="7" fill="currentColor" stroke="none" fontWeight="700">
          A
        </text>
      )}
    </svg>
  );
}

// A cog with teeth, so it does not read as a sun / theme toggle.
function GearIcon({ className = '' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function FlipIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9a8 8 0 0 1 13.5-3.5L20 8" />
      <path d="M20 4.5V8h-3.5" />
      <path d="M20 15a8 8 0 0 1-13.5 3.5L4 16" />
      <path d="M4 19.5V16h3.5" />
    </svg>
  );
}

function DeviceIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <circle cx="8.5" cy="10" r="1.6" />
      <path d="m4 17 4.5-4.5 3.5 3.5 3-2.5L20 17" />
    </svg>
  );
}

function CheckIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

/* --------------------------------------------------------------- helpers --- */

/**
 * Starts a MediaRecorder on the first container/codec the browser accepts for
 * this stream. Codec strings that name an audio codec are skipped when the
 * stream has no audio track, because `start()` throws NotSupportedError on them.
 */
function startRecorder(stream, onChunk) {
  if (typeof MediaRecorder === 'undefined') return null;
  const hasAudio = stream.getAudioTracks().length > 0;
  const candidates = MIME_CANDIDATES.filter((type) => hasAudio || !/mp4a|opus/i.test(type));
  candidates.push(null); // let the browser choose

  for (const mimeType of candidates) {
    if (mimeType && !MediaRecorder.isTypeSupported?.(mimeType)) continue;
    try {
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2_500_000 })
        : new MediaRecorder(stream);
      recorder.ondataavailable = (event) => onChunk(event.data);
      recorder.start(100);
      return recorder;
    } catch {
      /* try the next container */
    }
  }
  return null;
}

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(
    d.getMinutes(),
  )}${pad(d.getSeconds())}`;
}

function secondsLabel(ms) {
  const total = Math.floor(ms / 1000);
  return `0:${String(total).padStart(2, '0')}`;
}

/**
 * Full-bleed story-style camera. The circular rail under the viewfinder shows
 * every filter on a live still of the scene; the circle in the middle grows
 * into the shutter ring. Tap it for a photo, hold it for a video (up to
 * MAX_VIDEO_SECONDS). Filters are stored as `filter_name` — they are never
 * baked into the pixels.
 */
export default function CameraCapture({
  open,
  onClose,
  onCapture,
  onPickFromDevice,
  remainingPhotos = 0,
  remainingVideos = 0,
  initialFilter = 'none',
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const holdTimerRef = useRef(null);
  const tickRef = useRef(null);
  const startedAtRef = useRef(0);
  const shotsRef = useRef([]);
  const finishedRef = useRef(false);
  const flashRef = useRef('off');
  const torchReadyRef = useRef(false);
  const pulseTimerRef = useRef(null);

  const [facing, setFacing] = useState('environment');
  // The side the picture on screen really comes from. It changes only when the
  // new stream is playing, so the preview never flips before it swaps.
  const [streamFacing, setStreamFacing] = useState('environment');
  const [filter, setFilter] = useState(initialFilter);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [shots, setShots] = useState([]);
  const [frame, setFrame] = useState(null);
  const [flash, setFlash] = useState('off');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [mirrorSelfie, setMirrorSelfie] = useState(true);
  const [pulse, setPulse] = useState(false);
  // The little card that flies from the middle of the screen to the album
  // button, and the bounce the album gives when the card lands.
  const [flying, setFlying] = useState(null);
  const [landed, setLanded] = useState(false);
  const flyingRef = useRef(null);
  const albumButtonRef = useRef(null);
  // `finish` gets a new identity on each parent render; the flight effect must
  // not restart (and cancel itself) for that, so it calls through this ref.
  const finishRef = useRef(null);

  const mirrored = streamFacing === 'user' && mirrorSelfie;
  const activeFilter = PHOTO_FILTERS.find((option) => option.id === filter) || PHOTO_FILTERS[0];

  useEffect(() => {
    flashRef.current = flash;
  }, [flash]);

  useEffect(() => {
    if (!open) return undefined;
    finishedRef.current = false;
    setFilter(initialFilter);
  }, [open, initialFilter]);

  const releaseStream = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    torchReadyRef.current = false;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  // Never leave the camera running if the screen is removed while open.
  useEffect(() => () => releaseStream(), [releaseStream]);

  // Open / flip camera. A flip keeps the current picture on screen until the
  // other camera answers, so the viewfinder never goes blank.
  useEffect(() => {
    if (!open) {
      releaseStream();
      setReady(false);
      setFrame(null);
      return undefined;
    }
    let cancelled = false;
    const previous = streamRef.current;
    setError(null);

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('This browser cannot open the camera here. Use “choose from device” instead.');
        return;
      }
      const video = { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } };
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
        } catch (err) {
          if (cancelled) return;
          setError(
            err?.name === 'NotAllowedError'
              ? 'Camera access was blocked. Allow it in your browser settings, then try again.'
              : err?.name === 'NotFoundError'
                ? 'No camera was found on this device.'
                : 'The camera could not start. Try again, or choose a file instead.',
          );
          return;
        }
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      torchReadyRef.current = Boolean(track?.getCapabilities?.().torch);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play?.().catch(() => {});
      }
      setReady(true);
      setStreamFacing(facing);
      // Stop the old camera only after the new picture is on screen.
      previous?.getTracks().forEach((track) => track.stop());
    };

    start();
    return () => {
      cancelled = true;
    };
  }, [open, facing, releaseStream]);

  // Torch for the On setting, where the device supports it.
  useEffect(() => {
    if (!open) return;
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchReadyRef.current) return;
    track.applyConstraints({ advanced: [{ torch: flash === 'on' }] }).catch(() => {});
  }, [flash, open, facing, ready]);

  // Clear pending shots when the camera closes
  useEffect(() => {
    if (open) return;
    // The flash timer is cancelled on close, so clear the white flash layer here.
    clearTimeout(pulseTimerRef.current);
    setPulse(false);
    shotsRef.current.forEach((shot) => URL.revokeObjectURL(shot.url));
    shotsRef.current = [];
    setShots([]);
    setFlying(null);
    setLanded(false);
    setSettingsOpen(false);
  }, [open]);

  /**
   * Keeps one small still of the scene for the filter circles and watches the
   * light level, so Flash “Auto” turns the torch on only in a dark room.
   */
  useEffect(() => {
    if (!open || !ready) return undefined;
    const canvas = document.createElement('canvas');
    const size = 144;
    canvas.width = size;
    canvas.height = size;
    let cancelled = false;

    const sample = () => {
      const video = videoRef.current;
      if (cancelled || !video || !video.videoWidth) return;
      const ctx = canvas.getContext('2d');
      const width = video.videoWidth;
      const height = video.videoHeight;
      const side = Math.min(width, height);
      ctx.drawImage(video, (width - side) / 2, (height - side) / 2, side, side, 0, 0, size, size);
      setFrame(canvas.toDataURL('image/jpeg', 0.55));

      if (flashRef.current === 'auto' && torchReadyRef.current) {
        const { data } = ctx.getImageData(0, 0, size, size);
        let total = 0;
        for (let i = 0; i < data.length; i += 4 * 16) total += data[i] + data[i + 1] + data[i + 2];
        const brightness = total / (data.length / 16) / 3;
        const track = streamRef.current?.getVideoTracks?.()[0];
        track?.applyConstraints({ advanced: [{ torch: brightness < 70 }] }).catch(() => {});
      }
    };

    const first = setTimeout(sample, 300);
    const timer = setInterval(sample, 1400);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [open, ready, facing]);

  const addShot = useCallback((file, type, duration = null, filterId = 'none') => {
    const url = URL.createObjectURL(file);
    const shot = { file, type, duration, filter: filterId, url };
    shotsRef.current = [...shotsRef.current, shot];
    setShots(shotsRef.current);
    return shot;
  }, []);

  const photoSlots = remainingPhotos - shots.filter((s) => s.type === 'photo').length;
  const videoSlots = remainingVideos - shots.filter((s) => s.type === 'video').length;

  const stopRecording = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') recorder.stop();
    clearInterval(tickRef.current);
  }, []);

  // One photo or one clip ends the session: the camera closes and the share
  // screen shows the new file.
  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    stopRecording();
    onCapture?.({
      shots: shotsRef.current.map(({ file, filter: shotFilter }) => ({ file, filter: shotFilter })),
      filter,
    });
    onClose?.();
  }, [filter, onCapture, onClose, stopRecording]);
  finishRef.current = finish;

  /**
   * Sends a miniature of the new shot to the album button, then closes the
   * camera. The photo slides down in an arc, shrinking and rounding its
   * corners; the album button bounces when the card lands.
   */
  const sendOff = useCallback(
    (url, type) => {
      if (!url) {
        finish();
        return;
      }
      setLanded(false);
      setFlying({ url, type, filter });
    },
    [filter, finish],
  );

  useEffect(() => {
    if (!flying) return undefined;
    const card = flyingRef.current;
    const target = albumButtonRef.current;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (!card || !target || calm) {
      finishRef.current?.();
      return undefined;
    }

    const from = card.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    // The higher the travel, the higher the arc.
    const lift = Math.min(170, Math.abs(dx) * 0.3 + 70);

    const animation = card.animate(
      [
        { transform: 'translate(0, 0) scale(1)', borderRadius: '16px', opacity: 1, offset: 0 },
        {
          transform: `translate(${dx * 0.45}px, ${dy * 0.3 - lift}px) scale(0.62)`,
          borderRadius: '12px',
          opacity: 1,
          offset: 0.5,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(0.16)`, borderRadius: '6px', opacity: 0.85, offset: 1 },
      ],
      { duration: 620, easing: 'cubic-bezier(.42,0,.45,1)', fill: 'forwards' },
    );

    let landTimer;
    animation.finished
      .then(() => {
        setLanded(true);
        landTimer = setTimeout(() => {
          setFlying(null);
          finishRef.current?.();
        }, 300);
      })
      .catch(() => {});

    return () => {
      clearTimeout(landTimer);
      animation.cancel();
    };
  }, [flying]);

  const flashPulse = () => {
    setPulse(true);
    clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => setPulse(false), 170);
  };

  const takePhoto = useCallback(() => {
    const video = videoRef.current;
    if (!video || !ready || flying) return;
    if (photoSlots <= 0) {
      setError('You have used up your photo allowance for this wedding.');
      return;
    }
    setError(null);
    flashPulse();
    const width = video.videoWidth || 1080;
    const height = video.videoHeight || 1920;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('That frame could not be captured. Try again.');
          return;
        }
        const shot = addShot(new File([blob], `snap-${stamp()}.jpg`, { type: 'image/jpeg' }), 'photo', null, filter);
        sendOff(shot.url, 'photo');
      },
      'image/jpeg',
      0.92,
    );
  }, [addShot, filter, flying, mirrored, photoSlots, ready, sendOff]);

  const startRecording = useCallback(() => {
    if (!streamRef.current || recorderRef.current?.state === 'recording' || flying) return;
    if (videoSlots <= 0) {
      setError('You have used up your video allowance for this wedding.');
      return;
    }
    setError(null);
    chunksRef.current = [];
    const filterAtStart = filter;
    startedAtRef.current = Date.now();
    const recorder = startRecorder(streamRef.current, (data) => {
      if (data?.size) chunksRef.current.push(data);
    });
    if (!recorder) {
      setError('Recording video is not supported in this browser.');
      return;
    }
    const mimeType = recorder.mimeType || 'video/webm';
    recorderRef.current = recorder;
    recorder.onstop = () => {
      clearInterval(tickRef.current);
      const duration = Date.now() - startedAtRef.current;
      const chunks = chunksRef.current;
      chunksRef.current = [];
      recorderRef.current = null;
      setRecording(false);
      setElapsed(0);
      if (duration < MIN_RECORD_MS) {
        setError('Hold the shutter a little longer to record a video.');
        return;
      }
      const type = mimeType.split(';')[0];
      const ext = type.includes('mp4') ? 'mp4' : 'webm';
      flashPulse();
      const shot = addShot(
        new File([new Blob(chunks, { type })], `clip-${stamp()}.${ext}`, { type }),
        'video',
        duration,
        filterAtStart,
      );
      sendOff(shot.url, 'video');
    };

    setRecording(true);
    setElapsed(0);
    tickRef.current = setInterval(() => {
      const ms = Date.now() - startedAtRef.current;
      setElapsed(ms);
      if (ms >= MAX_VIDEO_SECONDS * 1000) stopRecording();
    }, 100);
  }, [addShot, filter, flashPulse, flying, sendOff, stopRecording, videoSlots]);

  const onShutterDown = (event) => {
    if (!ready || recording) return;
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      /* capture is best-effort; the press still works without it */
    }
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      startRecording();
    }, HOLD_MS);
  };

  // The finger slid sideways to scroll the filter rail: no photo, no recording.
  const onShutterCancel = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (recorderRef.current?.state === 'recording') stopRecording();
  };

  const onShutterUp = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
      takePhoto();
      return;
    }
    if (recording) stopRecording();
  };

  const close = () => {
    stopRecording();
    onClose?.();
  };

  const useDevice = () => {
    stopRecording();
    onClose?.();
    onPickFromDevice?.();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') close();
      if (event.key === ' ' && event.target === document.body) {
        event.preventDefault();
        takePhoto();
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      clearTimeout(pulseTimerRef.current);
      clearTimeout(holdTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const canFinish = shots.length > 0;
  const remainingSeconds = Math.max(0, MAX_VIDEO_SECONDS - elapsed / 1000);
  const latestShot = shots[shots.length - 1];
  // While the new card is in the air the album still shows the shot before it,
  // so the thumbnail changes only when the card lands.
  const albumShot = flying ? shots[shots.length - 2] : latestShot;

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex h-[100dvh] w-screen flex-col overflow-hidden bg-black text-white"
      role="dialog"
      aria-modal="true"
      aria-label="QuickSnap camera"
    >
      {/* full-bleed viewfinder */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted
        className="absolute inset-0 h-full w-full object-cover"
        style={{
          filter: filterCss(filter),
          transform: `${mirrored ? 'scaleX(-1) ' : ''}scale(${pulse ? 1.02 : 1})`,
          transition: 'filter 220ms ease, transform 180ms ease',
        }}
      />

      {showGrid && (
        <div className="pointer-events-none absolute inset-0 z-10" aria-hidden>
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
        </div>
      )}

      {!ready && !error && (
        <p className="pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 text-center text-sm text-white/70">
          Opening the camera…
        </p>
      )}

      {pulse && <div className="pointer-events-none absolute inset-0 z-30 bg-white/60" aria-hidden />}

      {/* The captured shot flies from the middle of the screen to the album. */}
      {flying && (
        <div
          ref={flyingRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 z-40 h-24 w-24 overflow-hidden rounded-2xl border border-white/60 bg-black shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
          style={{ marginLeft: -48, marginTop: -48, willChange: 'transform' }}
        >
          {flying.type === 'photo' ? (
            <img
              src={flying.url}
              alt=""
              className="h-full w-full object-cover"
              style={{ filter: filterCss(flying.filter) }}
            />
          ) : (
            <video
              src={flying.url}
              muted
              playsInline
              autoPlay
              className="h-full w-full object-cover"
            />
          )}
        </div>
      )}

      {error && (
        <div className="absolute inset-x-6 top-1/2 z-40 -translate-y-1/2 rounded-2xl bg-white/95 p-4 text-center text-sm text-brown">
          <p>{error}</p>
          <button type="button" onClick={useDevice} className="oge-btn-outline mt-3">
            Choose from device instead
          </button>
        </div>
      )}

      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-black/65 via-black/25 to-transparent pb-10 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto flex items-center justify-between px-4">
          <button
            type="button"
            onClick={close}
            aria-label="Close camera"
            className="flex h-11 w-11 items-center justify-center rounded-full text-white transition active:scale-95"
          >
            <CloseIcon className="h-7 w-7" />
          </button>

          <button
            type="button"
            onClick={() => setFlash((mode) => FLASH_ORDER[(FLASH_ORDER.indexOf(mode) + 1) % FLASH_ORDER.length])}
            aria-label={`Flash ${flash === 'off' ? 'off' : flash === 'on' ? 'on' : 'auto'} — tap to change`}
            className="flex h-11 items-center gap-1.5 rounded-full px-3 text-white transition active:scale-95"
          >
            <FlashIcon mode={flash} className="h-7 w-7" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-white/70">
              {flash}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((value) => !value)}
            aria-label="Camera settings"
            aria-expanded={settingsOpen}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white transition active:scale-95"
          >
            <GearIcon className="h-7 w-7" />
          </button>
        </div>

        {recording && (
          <div className="mt-2 flex justify-center">
            <span className="flex items-center gap-2 rounded-full bg-black/55 px-3 py-1 text-xs font-semibold backdrop-blur">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose" />
              {secondsLabel(elapsed)} · {Math.ceil(remainingSeconds)}s left
            </span>
          </div>
        )}
      </div>

      {settingsOpen && (
        <div className="absolute right-4 top-[max(4.25rem,calc(env(safe-area-inset-top)+3.75rem))] z-30 w-56 overflow-hidden rounded-2xl border border-white/15 bg-black/70 text-sm backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setShowGrid((value) => !value)}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-white/90"
          >
            Grid lines
            <span className={`h-5 w-9 rounded-full p-0.5 transition ${showGrid ? 'bg-white' : 'bg-white/25'}`}>
              <span
                className={`block h-4 w-4 rounded-full bg-black/70 transition-transform ${showGrid ? 'translate-x-4' : ''}`}
              />
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMirrorSelfie((value) => !value)}
            className="flex w-full items-center justify-between border-t border-white/10 px-4 py-3 text-left text-white/90"
          >
            Mirror selfie
            <span className={`h-5 w-9 rounded-full p-0.5 transition ${mirrorSelfie ? 'bg-white' : 'bg-white/25'}`}>
              <span
                className={`block h-4 w-4 rounded-full bg-black/70 transition-transform ${mirrorSelfie ? 'translate-x-4' : ''}`}
              />
            </span>
          </button>
        </div>
      )}

      {/* bottom overlay: shots, filter rail, utility row */}
      <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/80 via-black/35 to-transparent pt-14 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {canFinish && (
          <div className="mb-1 flex items-center justify-center gap-2 px-4">
            <div className="flex items-center gap-1.5">
              {shots.slice(-4).map((shot) => (
                <span key={shot.url} className="h-9 w-9 overflow-hidden rounded-md border border-white/40">
                  {shot.type === 'photo' ? (
                    <img
                      src={shot.url}
                      alt=""
                      className="h-full w-full object-cover"
                      style={{ filter: filterCss(shot.filter) }}
                    />
                  ) : (
                    <span className="flex h-full w-full items-center justify-center bg-black/60 text-[9px]">
                      ▶
                    </span>
                  )}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={finish}
              className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-black"
            >
              <CheckIcon className="h-4 w-4" />
              Done ({shots.length})
            </button>
          </div>
        )}

        <FilterCarousel
          filters={PHOTO_FILTERS}
          activeId={filter}
          frameUrl={frame}
          recording={recording}
          progress={recording ? Math.min(1, elapsed / (MAX_VIDEO_SECONDS * 1000)) : 0}
          onActiveChange={setFilter}
          onShutterDown={onShutterDown}
          onShutterUp={onShutterUp}
          onShutterCancel={onShutterCancel}
          onShutterKey={takePhoto}
        />

        <div className="mt-1 flex items-center justify-between gap-3 px-4">
          <button
            ref={albumButtonRef}
            type="button"
            onClick={useDevice}
            aria-label="Add a photo or video from your device"
            className={`h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/40 bg-white/10 transition active:scale-95 ${
              landed ? 'oge-album-land' : ''
            }`}
          >
            {albumShot?.type === 'photo' ? (
              <img
                src={albumShot.url}
                alt=""
                className="h-full w-full object-cover"
                style={{ filter: filterCss(albumShot.filter) }}
              />
            ) : albumShot?.type === 'video' ? (
              <video src={albumShot.url} muted playsInline className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full w-full items-center justify-center text-white/85">
                <DeviceIcon className="h-6 w-6" />
              </span>
            )}
          </button>

          <div className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-black/50 px-4 py-2.5 backdrop-blur">
            <span className="truncate text-sm font-semibold text-white">{activeFilter.name}</span>
            {filter !== 'none' && (
              <button
                type="button"
                onClick={() => setFilter('none')}
                aria-label="Clear the filter"
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/40 text-[11px] leading-none text-white/80"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFacing((value) => (value === 'environment' ? 'user' : 'environment'))}
            aria-label="Switch camera"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white transition active:scale-95"
          >
            <FlipIcon className="h-7 w-7" />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
