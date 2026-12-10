import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseHlsMaster,
  buildAdaptiveChoices,
  generateDashMpd,
  pickFormatForPreference,
} from '../src/player/formats.js';

test('parseHlsMaster parses variants sorted by resolution descending', () => {
  const m3u8 = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=1280x720,FRAME-RATE=30,CODECS="avc1.4d401f,mp4a.40.2"',
    '720.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=6500000,RESOLUTION=3840x2160,FRAME-RATE=60,CODECS="vp09.00.51.08,mp4a.40.2"',
    '2160.m3u8',
  ].join('\n');

  const choices = parseHlsMaster(m3u8, 'https://manifest.googlevideo.com/master.m3u8');
  assert.equal(choices.length, 3);
  assert.equal(choices[0].id, 'auto');
  assert.equal(choices[1].height, 2160);
  assert.equal(choices[1].fps, 60);
  assert.equal(choices[2].height, 720);
});

test('buildAdaptiveChoices pairs 4K video with AAC audio and generates valid MPD', () => {
  const adaptive = [
    {
      itag: 315,
      url: 'https://r1.googlevideo.com/videoplayback?itag=315',
      mimeType: 'video/webm; codecs="vp09.00.51.08.01.01.01.01"',
      bitrate: 18000000,
      width: 3840,
      height: 2160,
      fps: 60,
      initRange: { start: 0, end: 700 },
      indexRange: { start: 701, end: 1400 },
    },
    {
      itag: 137,
      url: 'https://r1.googlevideo.com/videoplayback?itag=137',
      mimeType: 'video/mp4; codecs="avc1.640028"',
      bitrate: 3200000,
      width: 1920,
      height: 1080,
      fps: 30,
      initRange: { start: 0, end: 600 },
      indexRange: { start: 601, end: 1200 },
    },
    {
      itag: 140,
      url: 'https://r1.googlevideo.com/videoplayback?itag=140',
      mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      bitrate: 128000,
      audioSampleRate: 44100,
      audioChannels: 2,
      initRange: { start: 0, end: 500 },
      indexRange: { start: 501, end: 900 },
    },
  ];

  const choices = buildAdaptiveChoices(adaptive, [], 240, () => true);
  assert.ok(choices.some((c) => c.height === 2160 && c.fps === 60));
  assert.ok(choices.some((c) => c.audioOnly));

  const best4k = pickFormatForPreference(choices, '2160');
  assert.equal(best4k.height, 2160);

  const f1080 = pickFormatForPreference(choices, '1080');
  assert.equal(f1080.height, 1080);

  const av1VsH264 = [
    { id: 'av1', height: 1080, fps: 30, codec: 'av01.0.08M.08,mp4a.40.2', bitrate: 2500000, available: true },
    { id: 'h264', height: 1080, fps: 30, codec: 'avc1.640028,mp4a.40.2', bitrate: 2000000, available: true },
  ];
  assert.equal(pickFormatForPreference(av1VsH264, '1080').id, 'h264');

  const mpd = generateDashMpd(best4k);
  assert.ok(mpd.includes('<MPD'));
  assert.ok(mpd.includes('height="2160"'));
  assert.ok(mpd.includes('indexRange="701-1400"'));

  const audioChoice = pickFormatForPreference(choices, 'audio');
  assert.equal(audioChoice.audioOnly, true);
  assert.equal(audioChoice.engine, 'dash');
  const audioMpd = generateDashMpd(audioChoice);
  assert.ok(audioMpd.includes('contentType="audio"'));
  assert.equal(audioMpd.includes('contentType="video"'), false);
});
