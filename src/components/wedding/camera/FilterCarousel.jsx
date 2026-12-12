import { useCallback, useEffect, useRef } from 'react';
import { filterCss } from '../../../lib/constants.js';

/** One slot in the rail. The ring, thumb and tap target all live inside it. */
const SLOT = 100;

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
  mirrored = false,
  recording = false,
  onActiveChange,
  onShutterDown,
  onShutterUp,
  onShutterKey,
}) {
  const railRef = useRef(null);
  const slotRefs = useRef([]);
  const lastIndex = useRef(-1);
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
    if (Math.abs(delta) > 2) {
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
        return (
          <div
            key={filter.id}
            ref={(element) => {
              slotRefs.current[index] = element;
            }}
            className="flex shrink-0 snap-center items-center justify-center will-change-transform"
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
                onShutterDown?.(event);
              }}
              onPointerUp={() => {
                if (!isActive) return;
                onShutterUp?.();
              }}
              onPointerCancel={() => {
                if (!isActive) return;
                onShutterUp?.();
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
              className={`relative flex touch-none select-none items-center justify-center rounded-full transition-[width,height,border-width] duration-200 ease-out ${
                isActive
                  ? 'h-full w-full border-[3px] border-white'
                  : 'h-[64%] w-[64%] border border-white/25'
              } ${recording && isActive ? 'animate-pulse' : ''}`}
            >
              <span
                className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-white/10 ${
                  isActive
                    ? recording
                      ? 'ring-[6px] ring-rose/80 ring-offset-0'
                      : ''
                    : ''
                }`}
              >
                {filter.id === 'none' || !frameUrl ? (
                  <span className="flex h-full w-full items-center justify-center bg-white/10 text-white/80">
                    {filter.id === 'none' ? (
                      <SlashCircleIcon className={isActive ? 'h-8 w-8' : 'h-6 w-6'} />
                    ) : (
                      <span className="h-full w-full bg-white/10" />
                    )}
                  </span>
                ) : (
                  <img
                    src={frameUrl}
                    alt=""
                    draggable={false}
                    className="h-full w-full object-cover"
                    style={{
                      filter: filterCss(filter.id),
                      transform: mirrored ? 'scaleX(-1)' : undefined,
                    }}
                  />
                )}
              </span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
