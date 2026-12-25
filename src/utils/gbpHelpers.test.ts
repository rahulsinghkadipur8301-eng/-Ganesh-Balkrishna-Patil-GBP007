import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDuplicatedRow,
  computeDriftPx,
  computeWallOpacity,
  getDockActiveIndex,
  parseStoredLang,
  photoUrl,
  resolveTargetHash,
  translate,
  wrapPhotoIndex,
} from './gbpHelpers';
import { GALLERY_ORDER, SECTION_IDS, WALL_ROWS } from '../data/gbpContent';

test('translate selects Marathi, Hindi, English with Marathi fallback', () => {
  const sample = 'मुख्यपृष्ठ|होम|Home';
  assert.equal(translate(sample, 0), 'मुख्यपृष्ठ');
  assert.equal(translate(sample, 1), 'होम');
  assert.equal(translate(sample, 2), 'Home');
  assert.equal(translate('JOIN #TEAMGBP007', 2), 'JOIN #TEAMGBP007');
});

test('photoUrl pads single-digit photo IDs and handles deployment base', () => {
  assert.equal(photoUrl(0), '/gbp/photo-00.webp');
  assert.equal(photoUrl(7, '/'), '/gbp/photo-07.webp');
  assert.equal(photoUrl(22, '/sub'), '/sub/gbp/photo-22.webp');
  assert.equal(photoUrl(11, '/sub/'), '/sub/gbp/photo-11.webp');
});

test('wrapPhotoIndex wraps around the 23-photo viewer cleanly', () => {
  assert.equal(GALLERY_ORDER.length, 23);
  assert.equal(wrapPhotoIndex(0), 0);
  assert.equal(wrapPhotoIndex(-1), 22);
  assert.equal(wrapPhotoIndex(23), 0);
  assert.equal(wrapPhotoIndex(25), 2);
});

test('computeWallOpacity starts at 0.88 and clamps at 0.33', () => {
  assert.equal(computeWallOpacity(0, 900), 0.88);
  assert.ok(Math.abs(computeWallOpacity(900 * 0.78, 900) - 0.33) < 1e-6);
  assert.ok(Math.abs(computeWallOpacity(2000, 900) - 0.33) < 1e-6);
  assert.ok(Math.abs(computeWallOpacity(900 * 0.39, 900) - 0.605) < 1e-6);
});

test('getDockActiveIndex maps Guide to Darbar, About to Priorities, Team to Contact', () => {
  assert.equal(SECTION_IDS.length, 8);
  assert.equal(getDockActiveIndex(0), 0); // home -> home
  assert.equal(getDockActiveIndex(1), 1); // darbar -> darbar
  assert.equal(getDockActiveIndex(2), 1); // guide -> darbar
  assert.equal(getDockActiveIndex(3), 3); // services -> services
  assert.equal(getDockActiveIndex(4), 4); // work -> work
  assert.equal(getDockActiveIndex(5), 4); // about -> work
  assert.equal(getDockActiveIndex(6), 6); // office -> office
  assert.equal(getDockActiveIndex(7), 6); // team -> office
});

test('resolveTargetHash redirects #gallery to #team and preserves valid anchors', () => {
  assert.deepEqual(resolveTargetHash('#gallery'), {
    redirected: true,
    targetHash: '#team',
    sectionId: 'team',
  });
  assert.deepEqual(resolveTargetHash('#office'), {
    redirected: false,
    targetHash: '#office',
    sectionId: 'office',
  });
  assert.deepEqual(resolveTargetHash('#unknown'), {
    redirected: false,
    targetHash: '#unknown',
    sectionId: null,
  });
});

test('parseStoredLang defaults invalid values to Marathi (0)', () => {
  assert.equal(parseStoredLang(null), 0);
  assert.equal(parseStoredLang(''), 0);
  assert.equal(parseStoredLang('abc'), 0);
  assert.equal(parseStoredLang('1'), 1);
  assert.equal(parseStoredLang('2'), 2);
  assert.equal(parseStoredLang('5'), 0);
});

test('computeDriftPx clamps parallax drift to [-maxPx, maxPx]', () => {
  assert.equal(computeDriftPx(350, 200, 900, 36), 0);
  assert.equal(computeDriftPx(5000, 200, 900, 36), 36);
  assert.equal(computeDriftPx(-5000, 200, 900, 36), -36);
});

test('buildDuplicatedRow produces two identical adjacent halves across all 4 wall rows', () => {
  const uniqueIds = new Set<number>();
  for (const row of WALL_ROWS) {
    const doubled = buildDuplicatedRow(row.ids);
    assert.equal(doubled.length, row.ids.length * 2);
    assert.deepEqual(doubled.slice(0, row.ids.length), row.ids);
    assert.deepEqual(doubled.slice(row.ids.length), row.ids);
    row.ids.forEach((id) => uniqueIds.add(id));
  }
  // Verify all 23 unique photos 0..22 are present in the wall
  assert.equal(uniqueIds.size, 23);
  for (let i = 0; i <= 22; i++) {
    assert.ok(uniqueIds.has(i), `Missing photo-${String(i).padStart(2, '0')}.webp in wall rows`);
  }
});
