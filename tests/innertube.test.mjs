import test from 'node:test';
import assert from 'node:assert/strict';
import { isLocalDevProxy } from '../src/engine/net.js';
import {
  fastResolvePlayer,
  searchVideos,
  parseDurationText,
  parseChaptersFromDescription,
  parseStoryboardSpec,
  resetVisitorMemoryForTest,
} from '../src/engine/innertube-fast.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}

test('parseDurationText and parseChaptersFromDescription parse timestamps accurately', () => {
  assert.equal(parseDurationText('14:28'), 868);
  assert.equal(parseDurationText('1:02:03'), 3723);

  const ch = parseChaptersFromDescription('0:00 Intro\n1:20 Gameplay\n5:00 Boss Fight');
  assert.equal(ch.length, 3);
  assert.deepEqual(ch[1], { time: 80, title: 'Gameplay' });

  const invalid = parseChaptersFromDescription('0:10 Not starting at zero\n1:00 Next\n2:00 End');
  assert.equal(invalid.length, 0);
});

test('parseStoryboardSpec extracts best seek preview sprite grid', () => {
  const spec = 'https://i.ytimg.com/sb/abc/storyboard3_L$L/$N.jpg|48#27#100#10#10#5000#default|160#90#100#5#5#5000#M$M#rsA';
  const sb = parseStoryboardSpec(spec, 500);
  assert.equal(sb.width, 160);
  assert.equal(sb.cols, 5);
  assert.equal(sb.intervalSec, 5);
  assert.ok(sb.url.includes('storyboard3_L1/M$M.jpg'));
});

test('fastResolvePlayer uses VISIONOS client and retries on LOGIN_REQUIRED', async () => {
  resetVisitorMemoryForTest();
  const storage = memStorage();
  let calls = 0;

  const mockRequest = async (url) => {
    if (url.includes('youtube.com/?hl=vi')) {
      return new Response('<html>"VISITOR_DATA":"vis_abc_123","INNERTUBE_CLIENT_VERSION":"2.2026"</html>', { status: 200 });
    }
    calls++;
    if (calls === 1) {
      return Response.json({ playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in' } });
    }
    return Response.json({
      playabilityStatus: { status: 'OK' },
      videoDetails: { videoId: 'dQw4w9WgXcQ', title: 'Fast Video', author: 'Ch', channelId: 'UC123', lengthSeconds: '212', viewCount: '1000' },
      streamingData: { hlsManifestUrl: 'https://manifest.googlevideo.com/api/manifest/hls_variant/1.m3u8' },
    });
  };

  const res = await fastResolvePlayer('dQw4w9WgXcQ', { request: mockRequest, storage });
  assert.equal(res.ok, true);
  assert.equal(res.client, 'VISIONOS');
  assert.equal(res.title, 'Fast Video');
  assert.ok(res.hlsManifestUrl.includes('hls_variant'));
  assert.equal(calls, 2);
});

test('fastResolvePlayer flags needsFallback for Made-For-Kids UNPLAYABLE response', async () => {
  resetVisitorMemoryForTest();
  const mockRequest = async () => Response.json({
    playabilityStatus: { status: 'UNPLAYABLE', reason: 'This video is not available on this client' },
  });
  const res = await fastResolvePlayer('dQw4w9WgXcQ', { request: mockRequest, storage: memStorage() });
  assert.equal(res.ok, false);
  assert.equal(res.needsFallback, true);
});

test('isLocalDevProxy matches port 8500 or explicit flag, not Live Server 5500 or file://', () => {
  assert.equal(isLocalDevProxy({ protocol: 'http:', hostname: '127.0.0.1', port: '8500' }), true);
  assert.equal(isLocalDevProxy({ protocol: 'http:', hostname: '127.0.0.1', port: '5500' }), false);
  assert.equal(isLocalDevProxy({ protocol: 'file:', hostname: '', port: '' }), false);
});

test('searchVideos parses videoRenderer items and continuation token', async () => {
  resetVisitorMemoryForTest();
  const mockRequest = async (url) => {
    if (url.includes('youtube.com/?hl=vi')) {
      return new Response('"VISITOR_DATA":"v1"', { status: 200 });
    }
    return Response.json({
      contents: {
        twoColumnSearchResultsRenderer: {
          primaryContents: {
            sectionListRenderer: {
              contents: [{
                itemSectionRenderer: {
                  contents: [{
                    videoRenderer: {
                      videoId: 'abc12345678',
                      title: { runs: [{ text: 'Nhạc Lofi Chill' }] },
                      ownerText: { runs: [{ text: 'Chill Channel', navigationEndpoint: { browseEndpoint: { browseId: 'UC999' } } }] },
                      lengthText: { simpleText: '12:34' },
                      viewCountText: { simpleText: '120.500 lượt xem' },
                    },
                  }],
                },
              }, {
                continuationItemRenderer: {
                  continuationEndpoint: { continuationCommand: { token: 'NEXT_TOKEN_1' } },
                },
              }],
            },
          },
        },
      },
    });
  };

  const res = await searchVideos('lofi chill', { request: mockRequest, storage: memStorage() });
  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].id, 'abc12345678');
  assert.equal(res.items[0].duration, 754);
  assert.equal(res.items[0].views, 120500);
  assert.equal(res.continuation, 'NEXT_TOKEN_1');
});
