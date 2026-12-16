import JSZip from 'jszip';
import { createNoteCardCanvas, ensureNoteCardFonts, noteCardToBlob } from './noteCard.js';
import { resolvedGuestName } from './attribution.js';
import { readNoteFont, NOTE_FONTS } from './appearance.js';

/**
 * Download manager for the gallery.
 *
 * One code path serves the three global filters and the per-item saves, so a
 * photo pulled out on its own is byte-identical to the one inside the archive.
 */
export const DOWNLOAD_FILTERS = [
  { id: 'all', label: 'Download All Items' },
  { id: 'media', label: 'Download Photos/Videos Only' },
  { id: 'notes', label: 'Download Note Cards Only' },
];

const FILTER_IDS = DOWNLOAD_FILTERS.map((entry) => entry.id);
export const NOTE_PREVIEW_CACHE = new Map();

/** Ten or more items are bundled into a folder (or ZIP). Fewer download as separate files. */
export const FOLDER_DOWNLOAD_MIN_ITEMS = 10;

/** Browsers with the File System Access folder picker (Chrome, Edge on desktop and Android 132+). */
export function folderSavingSupported() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function sanitizeFolderName(value) {
  return String(value || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .replace(/[. ]+$/g, '');
}

/** How many items each filter would produce. */
export function downloadCounts({ media = [], notes = [] } = {}) {
  const noteCards = notes.filter((note) => (note?.body || '').trim().length > 0);
  const photos = media.filter((item) => item?.type !== 'video').length;
  const videos = media.length - photos;
  return {
    photos,
    videos,
    media: media.length,
    notes: noteCards.length,
    all: media.length + noteCards.length,
  };
}

/**
 * Pure filter: the modal's radio state maps to exactly this. An unknown filter
 * is a programming error, not something to silently widen to "all".
 */
export function selectDownloadItems({ media = [], notes = [], filter = 'all' } = {}) {
  if (!FILTER_IDS.includes(filter)) {
    throw new TypeError(`Unknown download filter \"${filter}\" (expected ${FILTER_IDS.join(', ')})`);
  }
  const noteCards = notes.filter((note) => (note?.body || '').trim().length > 0);
  if (filter === 'media') return { media: [...media], notes: [] };
  if (filter === 'notes') return { media: [], notes: noteCards };
  return { media: [...media], notes: noteCards };
}

function slugify(value) {
  return (
    String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'guest'
  );
}
export function mediaFileName(item, index, guestName) {
  const ext = item?.type === 'video' ? 'mp4' : 'jpg';
  const kind = item?.type === 'video' ? 'video' : 'photo';
  return `${String(index + 1).padStart(3, '0')}-${kind}-by-${slugify(resolvedGuestName(guestName))}.${ext}`;
}
export function noteDownloadName(note, index, guestName) {
  const stamp = String(note?.created_at || '').slice(0, 10) || 'note';
  return `${String(index + 1).padStart(3, '0')}-note-by-${slugify(resolvedGuestName(guestName))}-${stamp}.png`;
}
export async function fetchBlob(url) {
  const response = await fetch(url, { mode: 'cors' });
  if (!response.ok) {
    throw new Error(`Could not fetch ${String(url).split('/').pop()} (HTTP ${response.status})`);
  }
  return response.blob();
}

/** Hands a blob to the browser as a download; returns what it saved. */
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { fileName, size: blob.size };
}

/** Individual save for one photo, video, or note card. */
export async function saveItem({ item, kind = 'media', guestName, eventName = '', index = 0 } = {}) {
  if (kind === 'note') {
    await ensureNoteCardFonts();
    const canvas = createNoteCardCanvas(
      {
        id: item.id,
        body: item.body,
        createdAt: item.created_at,
        guestName: resolvedGuestName(guestName),
        eventName,
      },
      { scale: 2 },
    );
    const blob = await noteCardToBlob(canvas, { format: 'png' });
    return saveBlob(blob, noteDownloadName(item, index, guestName));
  }
  const blob = await fetchBlob(item.url);
  return saveBlob(blob, mediaFileName(item, index, guestName));
}

/**
 * Fetches and renders every selected item once. Both the ZIP archive and the
 * folder writer turn this same list into files, so they never drift apart.
 */
async function collectGalleryFiles({
  media = [],
  notes = [],
  filter = 'all',
  guestNameById = {},
  eventName = '',
  onProgress = () => {},
} = {}) {
  const selection = selectDownloadItems({ media, notes, filter });
  const total = selection.media.length + selection.notes.length;
  const files = [];
  const failures = [];

  const mediaFolder = selection.notes.length ? 'photos-and-videos' : null;
  const noteFolder = selection.media.length ? 'note-cards' : null;

  if (selection.notes.length) await ensureNoteCardFonts();

  let done = 0;
  const tick = (label) => {
    done += 1;
    onProgress({ done, total, label });
  };

  for (let index = 0; index < selection.media.length; index += 1) {
    const item = selection.media[index];
    const guestName = guestNameById[item.guest_id];
    try {
      const blob = await fetchBlob(item.url);
      files.push({ folder: mediaFolder, name: mediaFileName(item, index, guestName), blob });
    } catch (error) {
      failures.push({ item, reason: error.message });
    }
    tick(item.url?.split('/').pop() || 'media');
  }

  for (let index = 0; index < selection.notes.length; index += 1) {
    const note = selection.notes[index];
    const guestName = guestNameById[note.guest_id] ?? note.guests?.full_name ?? null;
    try {
      const canvas = createNoteCardCanvas(
        { id: note.id, body: note.body, createdAt: note.created_at, guestName: resolvedGuestName(guestName), eventName },
        { scale: 2 },
      );
      files.push({
        folder: noteFolder,
        name: noteDownloadName(note, index, guestName),
        blob: await noteCardToBlob(canvas, { format: 'png' }),
      });
    } catch (error) {
      failures.push({ item: note, reason: error.message });
    }
    tick(`Note from ${resolvedGuestName(guestName)}`);
  }

  return { files, total, failures };
}

/**
 * Fewer than ten items: hands each file to the browser as its own download, so
 * the photos land straight in the device's Downloads folder. A short gap
 * between files lets the browser start one before the next arrives.
 */
export async function saveGalleryFiles({
  media = [],
  notes = [],
  filter = 'all',
  guestNameById = {},
  eventName = '',
  onProgress = () => {},
} = {}) {
  const { files, total, failures } = await collectGalleryFiles({
    media,
    notes,
    filter,
    guestNameById,
    eventName,
    onProgress,
  });

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    saveBlob(file.blob, file.name);
    onProgress({
      done: total,
      total,
      label: `Saving ${index + 1} of ${files.length} to your downloads…`,
    });
    if (index < files.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
  }

  return { total, included: total - failures.length, failures };
}

/**
 * Builds the archive for one filter. Fetch and render failures are collected
 * rather than aborting the whole download — the caller reports how many of how
 * many items actually made it in.
 */
export async function buildGalleryZip({
  media = [],
  notes = [],
  filter = 'all',
  guestNameById = {},
  eventName = '',
  zipName = 'our-guests-eyes.zip',
  onProgress = () => {},
} = {}) {
  const { files, total, failures } = await collectGalleryFiles({
    media,
    notes,
    filter,
    guestNameById,
    eventName,
    onProgress,
  });

  const zip = new JSZip();
  files.forEach((file) => {
    const target = file.folder ? zip.folder(file.folder) : zip;
    target.file(file.name, file.blob);
  });

  onProgress({ done: total, total, label: 'Zipping…' });
  const blob = await zip.generateAsync(
    { type: 'blob' },
    (meta) => onProgress({ done: total, total, label: `Zipping… ${Math.round(meta.percent)}%` }),
  );

  return { blob, name: zipName, total, included: total - failures.length, failures };
}

async function pickDownloadParentFolder() {
  const picker = window.showDirectoryPicker;
  try {
    return await picker({ id: 'oge-gallery', mode: 'readwrite', startIn: 'downloads' });
  } catch (err) {
    // Some browsers reject the well-known start folder or the id option.
    if (err?.name === 'AbortError' || !(err instanceof TypeError)) throw err;
    return picker({ mode: 'readwrite' });
  }
}

async function writeBlobToFolder(root, folder, fileName, blob) {
  let dir = root;
  if (folder) dir = await root.getDirectoryHandle(folder, { create: true });
  const fileHandle = await dir.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
}

/**
 * Saves the selected items as real files inside a new named folder. The guest
 * picks a parent folder (the picker starts in Downloads); the app creates the
 * named folder there and writes the photos, videos and note cards into it.
 * Returns `{ cancelled: true }` when the guest closes the picker.
 */
export async function saveGalleryToFolder({
  media = [],
  notes = [],
  filter = 'all',
  guestNameById = {},
  eventName = '',
  folderName = 'Our Guests\' Eyes',
  onProgress = () => {},
} = {}) {
  if (!folderSavingSupported()) {
    throw new Error('This browser cannot save files into a folder.');
  }

  let parent;
  try {
    parent = await pickDownloadParentFolder();
  } catch (err) {
    if (err?.name === 'AbortError') return { cancelled: true };
    throw err;
  }

  const safeFolderName = sanitizeFolderName(folderName) || 'Our Guests\' Eyes';
  onProgress({ done: 0, total: 0, label: 'Getting your moments ready…' });

  const { files, total, failures } = await collectGalleryFiles({
    media,
    notes,
    filter,
    guestNameById,
    eventName,
    onProgress,
  });

  const root = await parent.getDirectoryHandle(safeFolderName, { create: true });
  onProgress({ done: total, total, label: 'Saving to your folder…' });
  for (const file of files) {
    await writeBlobToFolder(root, file.folder, file.name, file.blob);
  }

  return {
    folderName: safeFolderName,
    parentName: parent.name,
    total,
    included: total - failures.length,
    failures,
  };
}
