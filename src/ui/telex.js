// Vietnamese Telex input engine ported from NXT-Retro-Tube (src/telex.c)
// aa -> â, aw -> ă, ee -> ê, oo -> ô, ow -> ơ, uw/w -> ư, uow -> ươ, dd -> đ
// Tones: s (acute), f (grave), r (hook), x (tilde), j (dot), z (clear tone)

const TONED = [
  ['a', 'á', 'à', 'ả', 'ã', 'ạ'],
  ['ă', 'ắ', 'ằ', 'ẳ', 'ẵ', 'ặ'],
  ['â', 'ấ', 'ầ', 'ẩ', 'ẫ', 'ậ'],
  ['e', 'é', 'è', 'ẻ', 'ẽ', 'ẹ'],
  ['ê', 'ế', 'ề', 'ể', 'ễ', 'ệ'],
  ['i', 'í', 'ì', 'ỉ', 'ĩ', 'ị'],
  ['o', 'ó', 'ò', 'ỏ', 'õ', 'ọ'],
  ['ô', 'ố', 'ồ', 'ổ', 'ỗ', 'ộ'],
  ['ơ', 'ớ', 'ờ', 'ở', 'ỡ', 'ợ'],
  ['u', 'ú', 'ù', 'ủ', 'ũ', 'ụ'],
  ['ư', 'ứ', 'ừ', 'ử', 'ữ', 'ự'],
  ['y', 'ý', 'ỳ', 'ỷ', 'ỹ', 'ỵ'],
];

const V_A = 0, V_AW = 1, V_AA = 2, V_E = 3, V_EE = 4, V_I = 5;
const V_O = 6, V_OO = 7, V_OW = 8, V_U = 9, V_UW = 10, V_Y = 11;
const VW_OFFSET = 0x100;
const VW = (v) => VW_OFFSET + v;
const vowelOf = (ch) => (typeof ch === 'number' && ch >= VW_OFFSET ? ch - VW_OFFSET : -1);

function plainVowel(c) {
  switch (c) {
    case 'a': return V_A;
    case 'e': return V_E;
    case 'i': return V_I;
    case 'o': return V_O;
    case 'u': return V_U;
    case 'y': return V_Y;
    default: return -1;
  }
}

function nucleus(s) {
  const c = s.c;
  const n = c.length;
  let start = 0;
  if (n >= 2 && c[0] === 'q' && vowelOf(c[1]) === V_U) start = 2;
  if (n >= 3 && c[0] === 'g' && vowelOf(c[1]) === V_I && vowelOf(c[2]) >= 0) start = 2;
  let i = start;
  while (i < n && vowelOf(c[i]) < 0) i++;
  const first = i;
  let len = 0;
  while (i + len < n && vowelOf(c[i + len]) >= 0) len++;
  if (!len && start === 2 && (c[0] === 'g' || c[0] === 'q')) {
    return { first: 1, len: 1 };
  }
  return { first, len };
}

function tonePos(s) {
  const { first: f, len } = nucleus(s);
  if (!len) return -1;
  for (let i = f; i < f + len; i++) {
    if (vowelOf(s.c[i]) === V_OW) return i;
  }
  for (let i = f; i < f + len; i++) {
    const v = vowelOf(s.c[i]);
    if (v === V_AW || v === V_AA || v === V_EE || v === V_OO || v === V_UW) return i;
  }
  if (len === 1) return f;
  if (len >= 3) return f + 1;
  return f + len < s.c.length ? f + 1 : f;
}

function applyChar(s, ch) {
  const { len } = nucleus(s);
  let lastV = -1;
  for (let i = s.c.length - 1; i >= 0; i--) {
    if (vowelOf(s.c[i]) >= 0) {
      lastV = i;
      break;
    }
  }

  const tone = ch === 's' ? 1 : ch === 'f' ? 2 : ch === 'r' ? 3 : ch === 'x' ? 4 : ch === 'j' ? 5 : 0;
  if (tone && len) {
    if (s.tone === tone) {
      s.tone = 0;
      s.c.push(ch);
      s.literal = true;
    } else {
      s.tone = tone;
    }
    return;
  }
  if (ch === 'z' && len && s.tone) {
    s.tone = 0;
    return;
  }
  if (ch === 'd' && s.c.length && (s.c[s.c.length - 1] === 'd' || s.c[s.c.length - 1] === 'D')) {
    if (s.c[s.c.length - 1] === 'd') s.c[s.c.length - 1] = 'D';
    else {
      s.c[s.c.length - 1] = 'd';
      s.c.push('d');
    }
    return;
  }
  if (ch === 'w') {
    for (let i = 0; i + 1 < s.c.length; i++) {
      if (vowelOf(s.c[i]) === V_U && vowelOf(s.c[i + 1]) === V_O) {
        s.c[i] = VW(V_UW);
        s.c[i + 1] = VW(V_OW);
        return;
      }
    }
    if (lastV >= 0) {
      const v = vowelOf(s.c[lastV]);
      if (v === V_A && lastV > 0 && vowelOf(s.c[lastV - 1]) === V_U && !(s.c.length >= 2 && s.c[0] === 'q')) {
        s.c[lastV - 1] = VW(V_UW);
        return;
      }
      if (v === V_A) { s.c[lastV] = VW(V_AW); return; }
      if (v === V_O) { s.c[lastV] = VW(V_OW); return; }
      if (v === V_U) { s.c[lastV] = VW(V_UW); return; }
      if (v === V_AW) { s.c[lastV] = VW(V_A); s.c.push('w'); return; }
      if (v === V_OW) { s.c[lastV] = VW(V_O); s.c.push('w'); return; }
      if (v === V_UW) { s.c[lastV] = VW(V_U); s.c.push('w'); return; }
      s.c.push('w');
      return;
    }
    s.c.push(VW(V_UW));
    return;
  }

  const pv = plainVowel(ch);
  if ((ch === 'a' || ch === 'e' || ch === 'o') && lastV >= 0) {
    const v = vowelOf(s.c[lastV]);
    if (ch === 'a' && v === V_A) { s.c[lastV] = VW(V_AA); return; }
    if (ch === 'e' && v === V_E) { s.c[lastV] = VW(V_EE); return; }
    if (ch === 'o' && v === V_O) { s.c[lastV] = VW(V_OO); return; }
    if (ch === 'a' && v === V_AA) { s.c[lastV] = VW(V_A); s.c.push('a'); return; }
    if (ch === 'e' && v === V_EE) { s.c[lastV] = VW(V_E); s.c.push('e'); return; }
    if (ch === 'o' && v === V_OO) { s.c[lastV] = VW(V_O); s.c.push('o'); return; }
  }

  s.c.push(pv >= 0 ? VW(pv) : ch);
}

function renderSyl(s) {
  if (s.literal) return s.raw.join('');
  const tp = s.tone ? tonePos(s) : -1;
  let out = '';
  for (let i = 0; i < s.c.length; i++) {
    const item = s.c[i];
    if (item === 'D') {
      out += 'đ';
    } else {
      const v = vowelOf(item);
      if (v >= 0) {
        out += TONED[v][i === tp ? s.tone : 0];
      } else {
        out += item;
      }
    }
  }
  return out;
}

export function telexCompose(raw, enabled = true) {
  const input = String(raw || '');
  if (!enabled) return input;

  let out = '';
  let syl = { c: [], tone: 0, raw: [], literal: false };

  const flush = () => {
    if (syl.raw.length) {
      out += renderSyl(syl);
      syl = { c: [], tone: 0, raw: [], literal: false };
    }
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const lower = ch.toLowerCase();
    if (lower >= 'a' && lower <= 'z') {
      syl.raw.push(ch);
      if (!syl.literal) {
        applyChar(syl, lower);
      }
    } else {
      flush();
      out += ch;
    }
  }
  flush();
  return out;
}

export function foldVietnamese(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}
