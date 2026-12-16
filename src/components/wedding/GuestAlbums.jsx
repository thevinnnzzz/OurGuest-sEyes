import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Modal from '../ui/Modal.jsx';
import EmptyState from '../ui/EmptyState.jsx';
import { filterCss } from '../../lib/constants.js';
import { resolvedGuestName } from '../../lib/attribution.js';
import {
  buildGalleryZip,
  FOLDER_DOWNLOAD_MIN_ITEMS,
  folderSavingSupported,
  saveBlob,
  saveGalleryFiles,
  saveGalleryToFolder,
} from '../../lib/downloads.js';
import NoteCardViewer, { NoteCardTile, useNoteCardImage } from './NoteCard.jsx';

function typeLabel(item) {
  return item.type === 'video' ? 'Reel' : 'Photo';
}

/** A guest who only wrote a note: their card becomes the album cover. */
function NoteCover({ note, eventName = '' }) {
  const src = useNoteCardImage(note, 0.5, eventName);
  if (!note) return null;
  if (!src) {
    return (
      <div className="flex h-full w-full items-center justify-center text-3xl text-brown/25" aria-hidden="true">
        ❦
      </div>
    );
  }
  return <img src={src} alt="" className="h-full w-full bg-beige object-cover" />;
}

/** One tile per guest: a cover from their latest photo (or reel) plus a count. */
function GuestAlbumCard({ album, eventName = '', onOpen }) {
  const cover = album.items.find((item) => item.type === 'photo') || album.items[0];
  const photos = album.items.filter((item) => item.type === 'photo').length;
  const reels = album.items.length - photos;
  const notes = album.notes.length;
  const counts = [
    photos ? `${photos} photo${photos === 1 ? '' : 's'}` : null,
    reels ? `${reels} reel${reels === 1 ? '' : 's'}` : null,
    notes ? `${notes} note${notes === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${album.name}'s album, ${counts}`}
      className="group relative block w-full overflow-hidden rounded-2xl border border-brown/10 bg-white text-left shadow-card transition hover:border-gold focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
    >
      <div className="relative aspect-[4/5] w-full bg-beige">
        {cover ? (
          cover.type === 'video' ? (
          <video
            src={cover.url}
            muted
            playsInline
            preload="metadata"
            aria-hidden="true"
            className="h-full w-full object-cover"
          />
        ) : (
          <img
            src={cover.url}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            style={{ filter: filterCss(cover.filter_name) }}
          />
          )
        ) : (
          <NoteCover note={album.notes[0]} eventName={eventName} />
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-brown-dark/90 via-brown-dark/50 to-transparent px-3 pb-3 pt-10">
          <p className="break-words font-display text-sm font-semibold leading-snug text-cream">
            {album.name}
          </p>
          <p className="mt-0.5 text-[11px] text-cream/75">{counts}</p>
        </div>

        {reels > 0 && (
          <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-brown-dark/70 px-2 py-1 text-[10px] uppercase tracking-[0.12em] text-cream backdrop-blur">
            ▶ {reels}
          </span>
        )}
      </div>
    </button>
  );
}

/** Full-screen viewer for one photo or reel, with previous/next through the album. */
function MediaViewer({ item, author, index, total, onClose, onPrev, onNext, onDownload, liked, likeCount, onToggleLike }) {
  const hasPrev = index > 0;
  const hasNext = index < total - 1;

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
      else if (event.key === 'ArrowLeft' && hasPrev) onPrev();
      else if (event.key === 'ArrowRight' && hasNext) onNext();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${typeLabel(item)} shared by ${author}`}
      className="fixed inset-0 z-[60] flex flex-col bg-brown-dark/95"
    >
      <div className="flex items-start justify-between gap-4 px-4 pb-2 pt-4 text-cream">
        <div className="min-w-0">
          <p className="truncate font-display text-base font-semibold">{author}</p>
          <p className="text-[11px] text-cream/60">
            Captured by: {author} · {typeLabel(item)} {index + 1} of {total}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close viewer"
          className="shrink-0 rounded-full border border-cream/30 px-3 py-1 text-lg leading-none text-cream/80 transition hover:bg-cream/10"
        >
          ×
        </button>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2">
        {item.type === 'video' ? (
          <video src={item.url} controls autoPlay playsInline className="max-h-full max-w-full" />
        ) : (
          <img
            src={item.url}
            alt={`Shared by ${author}`}
            className="max-h-full max-w-full object-contain"
            style={{ filter: filterCss(item.filter_name) }}
          />
        )}

        {hasPrev && (
          <button
            type="button"
            onClick={onPrev}
            aria-label="Previous moment"
            className="absolute left-2 flex h-10 w-10 items-center justify-center rounded-full bg-brown-dark/60 text-2xl leading-none text-cream backdrop-blur transition hover:bg-brown-dark/80"
          >
            ‹
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            onClick={onNext}
            aria-label="Next moment"
            className="absolute right-2 flex h-10 w-10 items-center justify-center rounded-full bg-brown-dark/60 text-2xl leading-none text-cream backdrop-blur transition hover:bg-brown-dark/80"
          >
            ›
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 px-4 py-4 text-cream">
        <button
          type="button"
          onClick={onToggleLike}
          aria-pressed={liked}
          aria-label={liked ? 'Unlike this moment' : 'Like this moment'}
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition ${
            liked ? 'border-rose bg-rose/25 text-cream' : 'border-cream/30 text-cream/85 hover:border-rose'
          }`}
        >
          {liked ? '♥' : '♡'} {likeCount}
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="rounded-full border border-cream/30 px-3 py-1.5 text-sm text-cream/85 transition hover:border-gold hover:text-cream"
        >
          ↓ Save
        </button>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The gallery tab, grouped into one album per guest. Tapping an album opens a
 * grid of everything that guest shared; tapping a tile opens the viewer.
 */
export default function GuestAlbums({
  media,
  notes = [],
  guestNameById,
  coupleNames = '',
  likes = [],
  session,
  onUpload,
  onToggleLike,
  onDownload,
}) {
  const [openGuestId, setOpenGuestId] = useState(null);
  const [viewerIndex, setViewerIndex] = useState(null);
  const [openNote, setOpenNote] = useState(null);
  // Picking photos inside one album: the tiles turn into checkboxes and the
  // chosen ones are packed into a single archive.
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [saveInfo, setSaveInfo] = useState(null);

  // The note card is headed with the couple's names, so every card drawn here
  // must know them.
  const eventName = String(coupleNames || '').trim();

  const albums = useMemo(() => {
    const grouped = new Map();
    const ensure = (guestId) => {
      const key = guestId || 'unknown';
      if (!grouped.has(key)) {
        grouped.set(key, {
          id: key,
          name: resolvedGuestName(guestNameById[guestId]),
          items: [],
          notes: [],
        });
      }
      return grouped.get(key);
    };

    media.forEach((item) => {
      ensure(item.guest_id).items.push(item);
    });

    // Written notes join their author's album, after the photos and videos.
    notes
      .filter((note) => (note.body || '').trim())
      .forEach((note) => {
        ensure(note.guest_id).notes.push(note);
      });

    return [...grouped.values()];
  }, [media, notes, guestNameById]);

  const active = albums.find((album) => album.id === openGuestId) || null;
  const viewerItem = active && viewerIndex !== null ? active.items[viewerIndex] : null;

  const viewerLikes = viewerItem ? likes.filter((like) => like.media_id === viewerItem.id) : [];
  const viewerLiked = Boolean(session && viewerLikes.some((like) => like.guest_id === session.guestId));

  if (!media.length && !notes.length) {
    return (
      <EmptyState
        icon="📸"
        title="The gallery is waiting for its first moment"
        subtitle="Be the one to set the tone — share a photo or video of today, or leave a note."
      />
    );
  }

  const closeAlbum = () => {
    setViewerIndex(null);
    setOpenNote(null);
    setSelecting(false);
    setSelectedIds(new Set());
    setSaveError(null);
    setSaveInfo(null);
    setOpenGuestId(null);
  };

  const openAlbum = (albumId) => {
    setViewerIndex(null);
    setSelecting(false);
    setSelectedIds(new Set());
    setSaveError(null);
    setSaveInfo(null);
    setOpenGuestId(albumId);
  };

  const toggleSelected = (id) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // A note belongs to the album like a photo does, so both carry a key here.
  const mediaKey = (item) => `media:${item.id}`;
  const noteKey = (note) => `note:${note.id}`;
  const selectableCount = active ? active.items.length + active.notes.length : 0;
  const allSelected = selectableCount > 0 && selectedIds.size === selectableCount;

  const toggleSelectAll = () => {
    if (!active) return;
    setSelectedIds((current) => {
      if (current.size === active.items.length + active.notes.length) return new Set();
      return new Set([...active.items.map(mediaKey), ...active.notes.map(noteKey)]);
    });
  };

  const downloadSelected = async () => {
    if (!active || saving) return;
    const pickedMedia = active.items.filter((item) => selectedIds.has(mediaKey(item)));
    const pickedNotes = active.notes.filter((note) => selectedIds.has(noteKey(note)));
    const pickedCount = pickedMedia.length + pickedNotes.length;
    if (!pickedCount) return;
    // Fewer than ten items download as separate files into Downloads. Ten or
    // more go into a named folder the guest picks (the picker starts in
    // Downloads), or a ZIP when the browser has no folder picker.
    const useIndividual = pickedCount < FOLDER_DOWNLOAD_MIN_ITEMS;
    const useFolder = !useIndividual && folderSavingSupported();
    setSaving(true);
    setSaveError(null);
    setSaveInfo(null);
    try {
      if (useIndividual) {
        const saved = await saveGalleryFiles({
          media: pickedMedia,
          notes: pickedNotes,
          filter: 'all',
          guestNameById,
          eventName,
        });
        const failed = saved.failures.length;
        setSaveInfo(
          `Saved ${saved.included === saved.total ? `all ${saved.total}` : `${saved.included} of ${saved.total}`} item${saved.total === 1 ? '' : 's'} as separate files in your downloads.${failed ? ` ${failed} could not be fetched.` : ''}`,
        );
        setSelecting(false);
        setSelectedIds(new Set());
        return;
      }
      if (useFolder) {
        const saved = await saveGalleryToFolder({
          media: pickedMedia,
          notes: pickedNotes,
          filter: 'all',
          guestNameById,
          eventName,
          folderName: eventName ? `${eventName} - ${active.name || 'Guest'}` : `${active.name || 'Guest'} album`,
        });
        if (saved.cancelled) return;
        const failed = saved.failures.length;
        setSaveInfo(
          `Saved ${saved.included === saved.total ? `all ${saved.total}` : `${saved.included} of ${saved.total}`} item${saved.total === 1 ? '' : 's'} in the folder “${saved.folderName}”. Open your Files or Downloads app to find it.${failed ? ` ${failed} could not be fetched.` : ''}`,
        );
        setSelecting(false);
        setSelectedIds(new Set());
        return;
      }

      const archive = await buildGalleryZip({
        media: pickedMedia,
        notes: pickedNotes,
        filter: 'all',
        guestNameById,
        eventName,
        zipName: `${active.name || 'guest'} album.zip`,
      });
      saveBlob(archive.blob, archive.name);
      const failed = archive.failures.length;
      setSaveInfo(
        `Saved ${archive.included === archive.total ? `all ${archive.total}` : `${archive.included} of ${archive.total}`} item${archive.total === 1 ? '' : 's'} as one ZIP file in your downloads.${failed ? ` ${failed} could not be fetched.` : ''}`,
      );
      setSelecting(false);
      setSelectedIds(new Set());
    } catch (error) {
      setSaveError(error.message || 'The selected items could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  // The Select control lives where the close × used to be: a tap outside the
  // sheet, or Escape, still closes it.
  const headerAction = selectableCount > 0 ? (
    <div className="flex shrink-0 items-center gap-2">
      {selecting ? (
        <>
          <button
            type="button"
            onClick={toggleSelectAll}
            className="rounded-full border border-brown/20 px-3 py-1 text-[11px] font-semibold text-brown/80 transition hover:border-gold hover:text-brown"
          >
            {allSelected ? 'Clear' : 'Select all'}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelecting(false);
              setSelectedIds(new Set());
              setSaveError(null);
            }}
            className="rounded-full px-2 py-1 text-[11px] font-semibold text-brown/50 transition hover:text-brown"
          >
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => setSelecting(true)}
          className="rounded-full border border-brown/20 px-3 py-1 text-[11px] font-semibold text-brown/80 transition hover:border-gold hover:text-brown"
        >
          Select
        </button>
      )}
    </div>
  ) : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {albums.map((album) => (
          <GuestAlbumCard
            key={album.id}
            album={album}
            eventName={eventName}
            onOpen={() => openAlbum(album.id)}
          />
        ))}
      </div>

      <Modal
        open={Boolean(active)}
        onClose={() => {
          if (viewerIndex === null) closeAlbum();
        }}
        title={active?.name}
        size="lg"
        headerAction={headerAction}
      >
        {active && (
          <>
            <p className="-mt-3 mb-3 text-xs text-brown/55">
              {[
                `${active.items.length} moment${active.items.length === 1 ? '' : 's'}`,
                active.notes.length ? `${active.notes.length} note${active.notes.length === 1 ? '' : 's'}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              shared by this guest
            </p>
            {saveInfo && (
              <p className="mb-3 rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-[11px] leading-snug text-brown">
                {saveInfo}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {active.items.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => (selecting ? toggleSelected(mediaKey(item)) : setViewerIndex(index))}
                  aria-pressed={selecting ? selectedIds.has(mediaKey(item)) : undefined}
                  aria-label={
                    selecting
                      ? `${selectedIds.has(mediaKey(item)) ? 'Deselect' : 'Select'} ${typeLabel(item).toLowerCase()} ${index + 1} of ${active.items.length}`
                      : `View ${typeLabel(item).toLowerCase()} ${index + 1} of ${active.items.length}`
                  }
                  className={`group relative aspect-square overflow-hidden rounded-xl border bg-brown-dark/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                    selecting && selectedIds.has(mediaKey(item))
                      ? 'border-gold ring-2 ring-gold'
                      : 'border-brown/10'
                  }`}
                >
                  {item.type === 'video' ? (
                    <>
                      <video
                        src={item.url}
                        muted
                        playsInline
                        preload="metadata"
                        aria-hidden="true"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-brown-dark/25 text-2xl text-cream">
                        ▶
                      </span>
                    </>
                  ) : (
                    <img
                      src={item.url}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-105"
                      style={{ filter: filterCss(item.filter_name) }}
                    />
                  )}
                  {selecting && (
                    <span
                      aria-hidden="true"
                      className={`absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full border text-[13px] font-bold leading-none ${
                        selectedIds.has(mediaKey(item))
                          ? 'border-gold bg-gold text-cream'
                          : 'border-cream/70 bg-brown-dark/50 text-transparent'
                      }`}
                    >
                      ✓
                    </span>
                  )}
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-brown-dark/85 to-transparent px-1.5 pb-1 pt-5 text-left text-[9px] leading-tight text-cream/90">
                    Captured by: {active.name}
                  </span>
                </button>
              ))}

              {active.notes.map((note, noteIndex) => (
                <NoteCardTile
                  key={note.id}
                  note={note}
                  author={active.name}
                  eventName={eventName}
                  selectable={selecting}
                  selected={selectedIds.has(noteKey(note))}
                  onToggle={() => toggleSelected(noteKey(note))}
                  index={active.items.length + noteIndex}
                  total={selectableCount}
                  onOpen={() => setOpenNote(note)}
                />
              ))}

              {onUpload && session?.guestId === active.id && (
                <button
                  type="button"
                  onClick={onUpload}
                  aria-label="Add more to your album"
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-brown/30 bg-white text-brown/60 transition hover:border-gold hover:text-gold"
                >
                  <span className="text-2xl leading-none" aria-hidden="true">
                    ＋
                  </span>
                  <span className="text-[11px] font-medium">Add more</span>
                </button>
              )}
            </div>

            {selecting && (
              <div className="sticky bottom-0 z-10 mt-3 flex items-center justify-between gap-3 rounded-xl border border-brown/15 bg-cream px-3 py-2 shadow-card">
                <span className="text-[11px] font-semibold text-brown/60">
                  {selectedIds.size} of {selectableCount} selected
                </span>
                <button
                  type="button"
                  onClick={downloadSelected}
                  disabled={selectedIds.size === 0 || saving}
                  className="oge-btn-primary px-4 py-1.5 text-xs disabled:opacity-50"
                >
                  {saving
                    ? 'Saving…'
                    : selectedIds.size
                      ? `Download ${selectedIds.size} item${selectedIds.size === 1 ? '' : 's'}`
                      : 'Choose items'}
                </button>
              </div>
            )}

            {saveError && <p className="mt-2 text-[11px] text-rose-dark">{saveError}</p>}
          </>
        )}
      </Modal>

      {viewerItem && (
        <MediaViewer
          item={viewerItem}
          author={active.name}
          index={viewerIndex}
          total={active.items.length}
          onClose={() => setViewerIndex(null)}
          onPrev={() => setViewerIndex((index) => Math.max(0, index - 1))}
          onNext={() => setViewerIndex((index) => Math.min(active.items.length - 1, index + 1))}
          onDownload={() => onDownload(viewerItem)}
          onToggleLike={() => onToggleLike(viewerItem.id)}
          liked={viewerLiked}
          likeCount={viewerLikes.length}
        />
      )}

      {openNote && (
        <NoteCardViewer note={openNote} author={active?.name} eventName={eventName} onClose={() => setOpenNote(null)} />
      )}
    </>
  );
}
