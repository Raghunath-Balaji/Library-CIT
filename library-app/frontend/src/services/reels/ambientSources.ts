import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../config/firebase';

/** `url` (full edition, Storage) or `clip` (free edition, Firestore doc path `ambientClips/<id>`). */
export interface AmbientTrack { id: string; label?: string; url?: string; path?: string; clip?: string }

let cache: AmbientTrack[] | null = null;

/** The registered loops (config/ambient, one read on the first unmute, then kept for the app run). */
export async function loadAmbientTracks(): Promise<AmbientTrack[]> {
  if (cache) return cache;
  const snap = await getDoc(doc(db, 'config', 'ambient'));
  const tracks = snap.exists() ? ((snap.data() as { tracks?: AmbientTrack[] }).tracks ?? []) : [];
  cache = tracks.filter((t) => t && typeof t.id === 'string');
  return cache;
}

/** Turns clip bytes into a playable uri: a cache file on native, a Blob URL on web. Injectable for tests. */
export interface ClipSink {
  /** A uri if this clip is already cached on the device (then no read is needed). */
  cached(id: string): string | null;
  save(id: string, bytes: Uint8Array, contentType: string): string;
}

type BytesLike = Uint8Array | { toUint8Array(): Uint8Array };
const toU8 = (b: BytesLike): Uint8Array => (b instanceof Uint8Array ? b : b.toUint8Array());
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

export function defaultClipSink(): ClipSink {
  const { Platform } = require('react-native') as typeof import('react-native');
  if (Platform.OS === 'web') {
    const urls = new Map<string, string>();
    return {
      cached: (id) => urls.get(id) ?? null,
      save(id, bytes, contentType) {
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: contentType }));
        urls.set(id, url);
        return url;
      }
    };
  }
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  const file = (id: string) => new File(Paths.cache, `ambient-${id}.m4a`);
  return {
    cached(id) {
      const f = file(id);
      return f.exists ? f.uri : null;
    },
    save(id, bytes) {
      const f = file(id);
      if (!f.exists) f.create();
      f.write(bytes);
      return f.uri;
    }
  };
}

/** Free edition: one read of `ambientClips/<id>` on the first unmute; the bytes are cached on the device after that. */
export async function resolveClip(track: AmbientTrack, sink: ClipSink = defaultClipSink()): Promise<string | null> {
  const m = /^ambientClips\/([A-Za-z0-9_-]+)$/.exec(track.clip ?? '');
  if (!m || !SAFE_ID.test(track.id)) return null;
  const hit = sink.cached(track.id);
  if (hit) return hit;
  const snap = await getDoc(doc(db, 'ambientClips', m[1]));
  if (!snap.exists()) return null;
  const data = (snap.data() as { data?: BytesLike; contentType?: string }).data;
  if (!data) return null;
  return sink.save(track.id, toU8(data), (snap.data() as { contentType?: string }).contentType ?? 'audio/mp4');
}

/** Registered track id to a playable source (https URL in full, local file or Blob URL from Firestore bytes in free). */
export async function resolveAmbientSource(trackId: string, sink?: ClipSink): Promise<string | null> {
  try {
    const t = (await loadAmbientTracks()).find((x) => x.id === trackId) ?? null;
    if (!t) return null;
    if (t.url) return t.url;
    if (t.clip) return await resolveClip(t, sink);
    return null;
  } catch {
    return null;
  }
}
export function resetAmbientForTests(): void {
  cache = null;
}
