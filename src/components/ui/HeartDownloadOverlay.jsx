import { createPortal } from 'react-dom';
import HeartProgress from './HeartProgress.jsx';

/**
 * Blocks the screen with the beating heart while one image or video is fetched
 * and handed to the device. Pass a number for real progress (0–100), or leave
 * `progress` as null to loop the heart until the file is ready.
 */
export default function HeartDownloadOverlay({
  open,
  label = 'Saving your photo…',
  progress = null,
  hint = 'This will only take a moment.',
}) {
  if (!open) return null;

  const determinate = typeof progress === 'number';
  const percent = determinate ? Math.max(0, Math.min(100, progress)) : 0;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-brown-dark/45 px-6 backdrop-blur-sm"
    >
      <div className="oge-sheet-in flex w-full max-w-[17rem] flex-col items-center gap-3 rounded-3xl border border-brown/10 bg-cream px-6 py-6 text-center shadow-2xl">
        <HeartProgress
          value={determinate ? percent : 0}
          indeterminate={!determinate}
          className="h-16 w-16"
        />
        <p className="font-display text-lg font-semibold text-brown">{label}</p>
        <div className="w-full">
          <div className="h-1.5 overflow-hidden rounded-full bg-brown/10">
            {determinate ? (
              <div
                className="h-full rounded-full bg-rose transition-[width] duration-200 ease-out"
                style={{ width: `${Math.max(4, percent)}%` }}
              />
            ) : (
              <div className="oge-bar-sweep h-full w-1/3 rounded-full bg-gradient-to-r from-rose/40 to-rose" />
            )}
          </div>
          {hint && <p className="mt-2 text-[11px] text-brown/50">{hint}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
