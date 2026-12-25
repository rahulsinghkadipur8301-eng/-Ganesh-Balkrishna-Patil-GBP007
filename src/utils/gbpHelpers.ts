import {
  GALLERY_ORDER,
  SECTION_IDS,
  type LangIndex,
  type SectionId,
} from '../data/gbpContent';

/** Select translation segment from pipe-delimited trilingual string. */
export function translate(text: string, lang: LangIndex): string {
  const parts = text.split('|');
  return parts[lang] || parts[0] || '';
}

/** Resolve GBP photo asset path under Vite deployment base. */
export function photoUrl(id: number, baseUrl = '/'): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}gbp/photo-${String(id).padStart(2, '0')}.webp`;
}

/** Resolve arbitrary file inside /gbp/ under Vite deployment base. */
export function gbpAssetUrl(filename: string, baseUrl = '/'): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}gbp/${filename}`;
}

/** Wrap a photo viewer index cleanly within the 23-photo sequence. */
export function wrapPhotoIndex(index: number, total = GALLERY_ORDER.length): number {
  if (total <= 0) return 0;
  return ((index % total) + total) % total;
}

/** Compute fixed background wall scroll progress ratio in [0, 1]. */
export function computeScrollRatio(scrollY: number, viewportHeight: number): number {
  const denom = Math.max(1, viewportHeight * 0.78);
  return Math.max(0, Math.min(1, scrollY / denom));
}

/** Compute background wall opacity: 0.88 at top fading to 0.33 in interior chapters. */
export function computeWallOpacity(scrollY: number, viewportHeight: number): number {
  return 0.88 - 0.55 * computeScrollRatio(scrollY, viewportHeight);
}

/** Map active section index (0..7) to the highlighted mobile bottom dock index. */
export function getDockActiveIndex(activeSectionIndex: number): number {
  const map = [0, 1, 1, 3, 4, 4, 6, 6] as const;
  return map[activeSectionIndex] ?? 0;
}

/** Normalize initial location hash, redirecting obsolete #gallery to #team. */
export function resolveTargetHash(hash: string): {
  redirected: boolean;
  targetHash: string;
  sectionId: SectionId | null;
} {
  if (hash === '#gallery') {
    return { redirected: true, targetHash: '#team', sectionId: 'team' };
  }
  const clean = hash.startsWith('#') ? hash.slice(1) : hash;
  if ((SECTION_IDS as readonly string[]).includes(clean)) {
    return { redirected: false, targetHash: `#${clean}`, sectionId: clean as SectionId };
  }
  return { redirected: false, targetHash: hash, sectionId: null };
}

/** Safely parse stored language preference from localStorage. */
export function parseStoredLang(raw: string | null | undefined): LangIndex {
  const num = Number(raw);
  if (num === 1) return 1;
  if (num === 2) return 2;
  return 0;
}

/** Compute gentle clamped vertical drift in pixels for interior visuals/fan. */
export function computeDriftPx(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
  maxPx = 36,
): number {
  const h = Math.max(1, viewportHeight);
  const amount = Math.max(-1, Math.min(1, (rectTop + rectHeight / 2 - h / 2) / h));
  return amount * maxPx;
}

/** Duplicate photo row IDs twice identically so translate3d(-50%) loops gap-free. */
export function buildDuplicatedRow(ids: readonly number[]): number[] {
  return [...ids, ...ids];
}
