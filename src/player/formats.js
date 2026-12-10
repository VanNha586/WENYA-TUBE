// Stream Format Parser, 4K Adaptive Pairing, DASH MPD Generator & Quality Selector

import { rewriteProxyUrl } from '../engine/net.js';

function xmlEscape(val) {
  return String(val).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  }[c]));
}

function parseMime(mimeType) {
  const m = /^(video|audio)\/(mp4|webm);\s*codecs="([^"]+)"/i.exec(String(mimeType || ''));
  if (!m) return null;
  return { kind: m[1].toLowerCase(), container: m[2].toLowerCase(), codec: m[3] };
}

export function formatLabel(choice) {
  if (choice.audioOnly) return 'Chỉ nghe nhạc (Tiết kiệm)';
  if (choice.id === 'auto') return choice.label || 'Tự động · HLS';
  const fpsTag = choice.fps > 30 ? `${choice.fps}` : '';
  const heightTag = choice.height ? `${choice.height}p${fpsTag}` : 'Auto';
  const codec = (choice.codec || '').toLowerCase();
  const codecTag = codec.includes('av01') ? 'AV1'
    : codec.includes('vp09') || codec.includes('vp9') ? 'VP9'
    : codec.includes('hev') || codec.includes('hvc') ? 'HEVC'
    : codec.includes('avc') ? 'H.264' : '';
  return [heightTag, codecTag].filter(Boolean).join(' · ');
}

export function parseHlsMaster(m3u8Text, masterUrl) {
  const lines = String(m3u8Text || '').split(/\r?\n/);
  const choices = [{
    id: 'auto',
    label: 'Tự động · HLS',
    url: masterUrl,
    protocol: 'hls',
    engine: 'hls',
    height: 0,
    fps: 0,
    codec: '',
    bitrate: 0,
    available: true,
  }];

  const seen = new Set();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith('#EXT-X-STREAM-INF:')) continue;
    const resMatch = line.match(/RESOLUTION=(\d+)x(\d+)/);
    const fpsMatch = line.match(/FRAME-RATE=([\d.]+)/);
    const bwMatch = line.match(/BANDWIDTH=(\d+)/);
    const codecMatch = line.match(/CODECS="([^"]+)"/);
    const nextLine = (lines[i + 1] || '').trim();
    if (!nextLine || nextLine.startsWith('#')) continue;

    let absUrl = nextLine;
    try { absUrl = new URL(nextLine, masterUrl).href; } catch { /* keep */ }

    const height = resMatch ? Number(resMatch[2]) : 0;
    const fps = fpsMatch ? Math.round(Number(fpsMatch[1])) : 30;
    const bitrate = bwMatch ? Number(bwMatch[1]) : 0;
    const codec = codecMatch ? codecMatch[1] : '';
    const key = `${height}-${fps > 30 ? 60 : 30}`;
    if (!height || seen.has(key)) continue;
    seen.add(key);

    const choice = {
      id: `hls-${height}-${fps}`,
      url: masterUrl,
      variantUrl: absUrl,
      protocol: 'hls',
      engine: 'hls',
      height,
      fps,
      codec,
      bitrate,
      available: true,
    };
    choice.label = formatLabel(choice);
    choices.push(choice);
  }

  return [
    choices[0],
    ...choices.slice(1).sort((a, b) => b.height - a.height || b.fps - a.fps || b.bitrate - a.bitrate),
  ];
}

export function buildAdaptiveChoices(adaptiveFormats, muxedFormats, durationSec, isTypeSupported) {
  const supports = isTypeSupported || ((mime) => {
    try { return typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported(mime); } catch { return true; }
  });

  const choices = [];
  const audioCandidates = (adaptiveFormats || [])
    .filter((f) => f.url && /^audio\//i.test(f.mimeType || ''))
    .map((f) => ({ raw: f, parsed: parseMime(f.mimeType) }))
    .filter((x) => x.parsed && x.raw.initRange && x.raw.indexRange)
    .sort((a, b) => {
      const defA = a.raw.audioTrack?.audioIsDefault ? 1 : 0;
      const defB = b.raw.audioTrack?.audioIsDefault ? 1 : 0;
      if (defB !== defA) return defB - defA;
      const aacA = /mp4a/i.test(a.parsed.codec) ? 1 : 0;
      const aacB = /mp4a/i.test(b.parsed.codec) ? 1 : 0;
      if (aacB !== aacA) return aacB - aacA;
      return (b.raw.bitrate || 0) - (a.raw.bitrate || 0);
    });

  const bestAudio = audioCandidates[0];
  if (bestAudio && Number.isFinite(durationSec) && durationSec > 0) {
    const audioTrack = {
      itag: bestAudio.raw.itag,
      url: bestAudio.raw.url,
      mime: `${bestAudio.parsed.kind}/${bestAudio.parsed.container}`,
      codec: bestAudio.parsed.codec,
      bitrate: Number(bestAudio.raw.bitrate || 128000),
      init: `${bestAudio.raw.initRange.start}-${bestAudio.raw.initRange.end}`,
      index: `${bestAudio.raw.indexRange.start}-${bestAudio.raw.indexRange.end}`,
      sampleRate: Number(bestAudio.raw.audioSampleRate || 48000),
      channels: Number(bestAudio.raw.audioChannels || 2),
    };

    const seen = new Set();
    const videoCandidates = (adaptiveFormats || [])
      .filter((f) => f.url && /^video\//i.test(f.mimeType || '') && Number(f.height) > 0 && f.initRange && f.indexRange)
      .sort((a, b) => (b.height || 0) - (a.height || 0) || (b.fps || 0) - (a.fps || 0) || (b.bitrate || 0) - (a.bitrate || 0));

    for (const v of videoCandidates) {
      const parsed = parseMime(v.mimeType);
      if (!parsed) continue;
      const height = Number(v.height);
      const fps = Number(v.fps || 30);
      const videoMime = `${parsed.kind}/${parsed.container}`;
      const supported = !!supports(`${videoMime}; codecs="${parsed.codec}"`) && !!supports(`${audioTrack.mime}; codecs="${audioTrack.codec}"`);
      const key = `${height}-${fps > 30 ? 60 : 30}-${parsed.codec.split('.')[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const videoTrack = {
        itag: v.itag,
        url: v.url,
        mime: videoMime,
        codec: parsed.codec,
        bitrate: Number(v.bitrate || 0),
        init: `${v.initRange.start}-${v.initRange.end}`,
        index: `${v.indexRange.start}-${v.indexRange.end}`,
        width: Number(v.width || Math.round(height * 16 / 9)),
        height,
        fps,
      };

      const choice = {
        id: `dash-${v.itag}-${audioTrack.itag}`,
        url: v.url,
        protocol: 'dash',
        engine: 'dash',
        video: videoTrack,
        audio: audioTrack,
        duration: durationSec,
        height,
        fps,
        codec: `${parsed.codec},${audioTrack.codec}`,
        bitrate: videoTrack.bitrate + audioTrack.bitrate,
        available: supported,
      };
      choice.label = formatLabel(choice);
      choices.push(choice);
    }

    // Audio-only choice for OLED screen-saver music listening (DASH chunked audio avoids open-ended native range hangs)
    choices.push({
      id: 'audio-only',
      url: bestAudio.raw.url,
      protocol: 'dash',
      engine: 'dash',
      audio: audioTrack,
      duration: durationSec,
      height: 0,
      fps: 0,
      codec: bestAudio.parsed.codec,
      bitrate: audioTrack.bitrate,
      audioOnly: true,
      available: true,
      label: 'Chỉ nghe nhạc (Tiết kiệm)',
    });
  }

  for (const m of (muxedFormats || []).sort((a, b) => (b.height || 0) - (a.height || 0))) {
    if (!m.url) continue;
    const h = Number(m.height || 360);
    const choice = {
      id: `mp4-${m.itag || h}`,
      url: m.url,
      protocol: 'mp4',
      engine: 'native',
      height: h,
      fps: Number(m.fps || 30),
      codec: m.mimeType?.match(/codecs="([^"]+)"/)?.[1] || 'avc1',
      bitrate: Number(m.bitrate || 0),
      available: true,
    };
    choice.label = formatLabel(choice) + ' (MP4)';
    choices.push(choice);
  }

  return choices;
}

export function generateDashMpd(choice) {
  if (!choice?.audio || (!choice?.video && !choice?.audioOnly) || !Number.isFinite(choice.duration) || choice.duration <= 0) {
    throw Error('Thiếu dữ liệu DASH adaptive.');
  }
  const v = choice.video;
  const a = choice.audio;
  const videoSet = v
    ? `    <AdaptationSet contentType="video" mimeType="${xmlEscape(v.mime)}" segmentAlignment="true">
      <Representation id="video-${xmlEscape(v.itag)}" bandwidth="${xmlEscape(v.bitrate)}" codecs="${xmlEscape(v.codec)}" width="${xmlEscape(v.width)}" height="${xmlEscape(v.height)}"${v.fps ? ` frameRate="${xmlEscape(v.fps)}"` : ''}>
        <BaseURL>${xmlEscape(rewriteProxyUrl(v.url))}</BaseURL>
        <SegmentBase indexRange="${xmlEscape(v.index)}"><Initialization range="${xmlEscape(v.init)}"/></SegmentBase>
      </Representation>
    </AdaptationSet>\n`
    : '';
  const aUrl = xmlEscape(rewriteProxyUrl(a.url));

  return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" minBufferTime="PT1.5S" mediaPresentationDuration="PT${choice.duration}S">
  <Period duration="PT${choice.duration}S">
${videoSet}    <AdaptationSet contentType="audio" mimeType="${xmlEscape(a.mime)}" segmentAlignment="true">
      <Representation id="audio-${xmlEscape(a.itag)}" bandwidth="${xmlEscape(a.bitrate)}" codecs="${xmlEscape(a.codec)}" audioSamplingRate="${xmlEscape(a.sampleRate)}">
        <BaseURL>${aUrl}</BaseURL>
        <SegmentBase indexRange="${xmlEscape(a.index)}"><Initialization range="${xmlEscape(a.init)}"/></SegmentBase>
        <AudioChannelConfiguration schemeIdUri="urn:mpeg:dash:23003:3:audio_channel_configuration:2011" value="${xmlEscape(a.channels)}"/>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>`;
}

function codecScore(codec = '') {
  const c = String(codec).toLowerCase();
  if (c.includes('avc')) return 4;
  if (c.includes('vp09') || c.includes('vp9')) return 3;
  if (c.includes('hev') || c.includes('hvc')) return 2;
  if (c.includes('av01')) return 1;
  return 0;
}

export function pickFormatForPreference(formats, pref = '1080') {
  const usable = (formats || []).filter((f) => f.available !== false);
  if (!usable.length) return formats?.[0] || null;
  if (pref === 'audio') return usable.find((f) => f.audioOnly) || usable[0];
  if (pref === 'auto') return usable.find((f) => f.id === 'auto') || usable.find((f) => !f.audioOnly) || usable[0];

  const targetH = Number(pref) || 1080;
  const videos = usable.filter((f) => !f.audioOnly && f.height > 0);
  if (!videos.length) return usable[0];

  // Highest video <= targetH, preferring hardware H.264 / VP9 over software AV1
  const under = videos.filter((f) => f.height <= targetH);
  if (under.length) {
    return under.sort((a, b) =>
      b.height - a.height ||
      b.fps - a.fps ||
      codecScore(b.codec) - codecScore(a.codec) ||
      b.bitrate - a.bitrate)[0];
  }
  return videos[videos.length - 1];
}
