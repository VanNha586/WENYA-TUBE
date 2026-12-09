import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJson3Captions, selectCaptionTrack, getCueAt } from '../src/engine/subtitles.js';
import { normalizeSponsorSegments, findActiveSponsorSegment } from '../src/engine/sponsorblock.js';

test('subtitles parses json3 cues, selects translated track, and finds cue by time', () => {
  const cues = parseJson3Captions({
    events: [
      { tStartMs: 1000, dDurationMs: 2000, segs: [{ utf8: 'Xin chào' }, { utf8: ' bạn' }] },
      { tStartMs: 5000, dDurationMs: 3000, segs: [{ utf8: 'Hôm nay' }] },
    ],
  });
  assert.equal(cues.length, 2);
  assert.equal(getCueAt(cues, 1.5), 'Xin chào bạn');
  assert.equal(getCueAt(cues, 4.0), '');
  assert.equal(getCueAt(cues, 6.2), 'Hôm nay');

  const tracks = [{ lang: 'en', name: 'English', url: 'https://www.youtube.com/api/timedtext?v=1', asr: false, translatable: true }];
  const autoPicked = selectCaptionTrack(tracks, { mode: 'auto', targetLang: 'vi' });
  assert.ok(autoPicked.url.includes('tlang=vi'));
  assert.ok(autoPicked.url.includes('fmt=json3'));

  const viSame = selectCaptionTrack([{ lang: 'vi', name: 'Tiếng Việt', url: 'https://www.youtube.com/api/timedtext?v=1' }], { mode: 'auto', targetLang: 'vi' });
  assert.equal(viSame, null); // auto skips when video is already Vietnamese
});

test('sponsorblock normalizes segments and skips once per UUID', () => {
  const segs = normalizeSponsorSegments([
    { UUID: 's1', category: 'sponsor', segment: [10, 25] },
    { UUID: 'bad', category: 'sponsor', segment: [30, 20] },
  ], 100);
  assert.equal(segs.length, 1);

  const skipped = new Set();
  const active = findActiveSponsorSegment(segs, 12, skipped);
  assert.equal(active.uuid, 's1');

  skipped.add('s1');
  assert.equal(findActiveSponsorSegment(segs, 12, skipped), null);
});
