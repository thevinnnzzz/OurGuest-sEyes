import { useState, useEffect, useRef } from 'react';
import { NOTE_FONTS } from '../../lib/appearance.js';
import {
  ensureNoteCardFonts,
  NOTE_CARD_WIDTH,
  NOTE_CARD_HEIGHT,
  renderNoteCard,
} from '../../lib/noteCard.js';

/** A small live preview of a note card rendered with the selected font, shown in the settings. */
export default function NoteCardPreview({ fontId }) {
  const font = NOTE_FONTS.find((f) => f.id === fontId) || NOTE_FONTS[0];

  const [dataUrl, setDataUrl] = useState(null);
  const [pending, setPending] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setPending(true);

    const render = async () => {
      try {
        await ensureNoteCardFonts();
      } catch {
        /* the fallback stack still draws */
      }
      if (cancelled) return;

      const full = document.createElement('canvas');
      full.width = NOTE_CARD_WIDTH;
      full.height = NOTE_CARD_HEIGHT;
      const ctx = full.getContext('2d');
      if (!ctx) return;

      const sample = {
        id: 'preview',
        body: 'Thank you for sharing the day with us. We will keep this close.',
        guestName: 'A guest',
        createdAt: new Date().toISOString(),
      };

      const previous = window.__ogeNoteFontId;
      window.__ogeNoteFontId = font.id;
      try {
        renderNoteCard(ctx, sample, { scale: 1 });
      } finally {
        window.__ogeNoteFontId = previous;
      }

      const thumb = document.createElement('canvas');
      thumb.width = 132;
      thumb.height = 185;
      const thumbCtx = thumb.getContext('2d');
      thumbCtx.drawImage(full, 0, 0, 132, 185);

      if (!cancelled) {
        setDataUrl(thumb.toDataURL('image/png'));
        setPending(false);
      }
    };

    render().catch(() => {
      if (!cancelled) setPending(false);
    });

    return () => {
      cancelled = true;
    };
  }, [font.id]);

  return (
    <div className="h-[74px] w-[53px] shrink-0">
      {dataUrl && !pending ? (
        <img
          src={dataUrl}
          alt={`Note card in ${font.name}`}
          className="h-full w-full rounded-lg border border-black/10 object-cover shadow-soft"
        />
      ) : (
        <div className="h-full w-full animate-pulse rounded-lg border border-black/10 bg-beige/70" />
      )}
    </div>
  );
}
