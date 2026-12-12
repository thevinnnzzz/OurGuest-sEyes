import { useCallback, useEffect, useRef } from 'react';
import { filterCss } from '../../../lib/constants.js';

/** One slot in the rail. The ring, thumb and tap target all live inside it. */
const SLOT = 100;
/** Progress ring drawn on the shutter border: 2 x π x r. */
const RING_RADIUS = 48.4;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function SlashCircleIcon({ className = '' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="8.2" />
      <path d="M6.2 17.8 17.8 6.2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Horizontal, snapping rail of circular filter previews. The slot nearest the
 * middle grows into the shutter ring; a tap on any other slot centres it.
 * Scale and opacity are written straight to the DOM on scroll, so the motion
 * stays on the compositor and never waits for a React render.
 */
export default function FilterCarousel({
  filters,
  activeId,
  frameUrl,
  recording = false,
  progress = 0,
  onActiveChange,
  onShutterDown,
  onShutterUp,
  onShutterCancel,
  onShutterKey,
}) {
  const railRef = useRef(null);
  const slotRefs = useRef([]);
  const lastIndex = useRef(-1);
  // Where a press on the shutter started, so a sideways swipe scrolls the rail
  // instead of firing a photo.
  const pressRef = useRef(null);
  // Filter that the rail itself just selected. The rail must not scroll itself
  // to that slot: a finger is still dragging it.
  const internalPick = useRef(null);
  const DRAG_SLOP = 10;
  const frameRef = useRef(frameUrl);
  frameRef.current = frameUrl;

  const paint = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    // Measured on screen, not from offsetLeft: the rail sits inside a
    // positioned overlay, so offsetLeft would be relative to that, not the rail.
    const railRect = rail.getBoundingClientRect();
    const centre = railRect.left + railRect.width / 2;
    let best = 0;
    let bestDist = Infinity;

    slotRefs.current.forEach((slot, index) => {
      if (!slot) return;
      const rect = slot.getBoundingClientRect();
      const middle = rect.left + rect.width / 2;
      const distance = Math.abs(middle - centre);
      if (distance < bestDist) {
        bestDist = distance;
        best = index;
      }
      // 0 at the centre, 1 at one slot away: eased for a soft spring feel.
      const t = Math.max(0, 1 - distance / (SLOT * 1.15));
      const eased = t * t * (3 - 2 * t);
      slot.style.transform = `scale(${(0.8 + 0.2 * eased).toFixed(3)})`;
      slot.style.opacity = (0.55 + 0.45 * eased).toFixed(3);
    });

    if (best !== lastIndex.current) {
      lastIndex.current = best;
      internalPick.current = filters[best].id;
      onActiveChange?.(filters[best].id);
    }
  }, [filters, onActiveChange]);

  // Scroll events are already coalesced to one per frame, so the maths runs
  // straight away: six slots cost almost nothing and the ring never lags.
  const onScroll = () => paint();

  // Centre the active filter (first paint and any outside change).
  useEffect(() => {
    const rail = railRef.current;
    const index = filters.findIndex((filter) => filter.id === activeId);
    const slot = slotRefs.current[index];
    if (!rail || !slot) return;
    const railRect = rail.getBoundingClientRect();
    const slotRect = slot.getBoundingClientRect();
    const delta =
      slotRect.left + slotRect.width / 2 - (railRect.left + railRect.width / 2);
    // A pick that came from scrolling is already in the middle, and moving the
    // rail under the finger would fight the swipe. Only a pick from elsewhere
    // (the filter pill, reopening the camera) needs the rail to move.
    const fromRail = internalPick.current === activeId;
    if (!fromRail && Math.abs(delta) > 2) {
      rail.scrollBy({ left: delta, behavior: lastIndex.current < 0 ? 'instant' : 'smooth' });
    }
    lastIndex.current = index;
    paint();
  }, [activeId, filters, paint]);

  useEffect(() => {
    const timer = setTimeout(paint, 60);
    return () => clearTimeout(timer);
  }, [paint]);

  return (
    <div
      ref={railRef}
      onScroll={onScroll}
      className="flex snap-x snap-mandatory items-center overflow-x-auto overscroll-x-contain py-2"
      style={{
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
        WebkitOverflowScrolling: 'touch',
        paddingInline: `calc(50% - ${SLOT / 2}px)`,
      }}
    >
      {filters.map((filter, index) => {
        const isActive = filter.id === activeId;
        // A fixed photo per filter, like Instagram's preview circles. The live
        // still is only a fallback if a photo is missing.
        const preview = filter.preview || frameUrl;
        return (
          <div
            key={filter.id}
            ref={(element) => {
              slotRefs.current[index] = element;
            }}
            className="relative flex shrink-0 snap-center items-center justify-center will-change-transform"
            style={{ width: SLOT, height: SLOT }}
          >
            <button
              type="button"
              aria-pressed={isActive}
              aria-label={
                isActive
                  ? `${filter.name}: tap to take a photo, or hold to record`
                  : `Use the ${filter.name} filter`
              }
              onPointerDown={(event) => {
                if (!isActive) return;
                pressRef.current = { x: event.clientX, y: event.clientY, moved: false };
                onShutterDown?.(event);
              }}
              onPointerMove={(event) => {
                const press = pressRef.current;
                if (!isActive || !press || press.moved) return;
                const dx = event.clientX - press.x;
                const dy = event.clientY - press.y;
                if (Math.hypot(dx, dy) <= DRAG_SLOP) return;
                // The finger slid: hand the gesture back to the browser so the
                // rail pans, and drop the pending hold-to-record press.
                press.moved = true;
                try {
                  event.currentTarget.releasePointerCapture?.(event.pointerId);
                } catch {
                  /* capture is best-effort */
                }
                onShutterCancel?.();
              }}
              onPointerUp={() => {
                const moved = pressRef.current?.moved;
                pressRef.current = null;
                if (!isActive || moved) return;
                onShutterUp?.();
              }}
              onPointerCancel={() => {
                pressRef.current = null;
                if (!isActive) return;
                onShutterCancel?.();
              }}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if (!isActive) return;
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onShutterKey?.();
                }
              }}
              onClick={() => {
                if (!isActive) onActiveChange?.(filter.id);
              }}
              style={{ touchAction: 'auto' }}
              className={`relative flex select-none items-center justify-center rounded-full transition-[width,height,border-width] duration-200 ease-out ${
                isActive
                  ? `h-full w-full border-[3px] ${recording ? 'border-white/35' : 'border-white'}`
                  : 'h-[64%] w-[64%] border border-white/25'
              }`}
            >
              <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white/10">
                {preview ? (
                  <img
                    src={preview}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                    style={{ filter: filterCss(filter.id) }}
                  />
                ) : (
                  <span className="h-full w-full bg-white/10" />
                )}
                {filter.id === 'none' && (
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25 text-white">
                    <SlashCircleIcon className={isActive ? 'h-8 w-8' : 'h-6 w-6'} />
                  </span>
                )}
              </span>
            </button>
            {/* Recording progress: a line that grows around the shutter, like a story camera. */}
            {isActive && (recording || progress > 0) && (
              <svg
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90 text-white"
                viewBox={`0 0 ${SLOT} ${SLOT}`}
                aria-hidden
                style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.45))' }}
              >
                <circle
                  cx={SLOT / 2}
                  cy={SLOT / 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeDasharray={RING_LENGTH}
                  strokeDashoffset={RING_LENGTH * (1 - Math.min(1, Math.max(0, progress)))}
                  style={{ transition: 'stroke-dashoffset 120ms linear' }}
                />
              </svg>
            )}
          </div>
        );
      })}
    </div>
  );
}
