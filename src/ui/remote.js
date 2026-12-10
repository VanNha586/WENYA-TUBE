// Samsung Tizen One Remote & PC Keyboard Unified Input Mapper

const TIZEN_KEYS_TO_REGISTER = [
  'MediaPlayPause',
  'MediaPlay',
  'MediaPause',
  'MediaStop',
  'MediaFastForward',
  'MediaRewind',
  'ChannelUp',
  'ChannelDown',
  'ColorF0Red',
  'ColorF1Green',
  'ColorF2Yellow',
  'ColorF3Blue',
  'Info',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
];

export function registerSamsungTvKeys(tizenObj = globalThis.tizen) {
  try {
    const dev = tizenObj?.tvinputdevice;
    if (dev && typeof dev.registerKeyBatch === 'function') {
      dev.registerKeyBatch(TIZEN_KEYS_TO_REGISTER);
      try {
        if (typeof dev.registerKey === 'function') dev.registerKey('Search');
      } catch {
        // Ignore if Search/Voice hardware key is reserved by system
      }
      return true;
    }
  } catch {
    // Ignore on desktop browser or unsupported TV firmware
  }
  return false;
}

export function mapKeyEventToAction(ev) {
  const code = Number(ev?.keyCode || 0);
  const key = String(ev?.key || '').toLowerCase();

  // Samsung Tizen TV keyCodes + Standard Keyboard
  switch (code) {
    case 38: return 'UP';
    case 40: return 'DOWN';
    case 37: return 'LEFT';
    case 39: return 'RIGHT';
    case 13: return 'OK';
    case 10009:
    case 27:
    case 8: return 'BACK';
    case 10252: return 'PLAY_PAUSE';
    case 415: return 'PLAY';
    case 19: return 'PAUSE';
    case 413: return 'STOP';
    case 417: return 'FF';
    case 412: return 'RW';
    case 427:
    case 33: return 'CH_UP';    // ChannelUp / PageUp
    case 428:
    case 34: return 'CH_DOWN';  // ChannelDown / PageDown
    case 403: return 'RED';
    case 404: return 'GREEN';
    case 405: return 'YELLOW';
    case 406: return 'BLUE';
    case 457: return 'INFO';
    case 10225: return 'VOICE'; // Samsung Remote Search / Mic
    default: break;
  }

  // Digit keys 0..9
  if (code >= 48 && code <= 57) {
    return `DIGIT_${code - 48}`;
  }

  // Desktop keyboard shortcuts (when not typing in a real input)
  switch (key) {
    case 'arrowup': return 'UP';
    case 'arrowdown': return 'DOWN';
    case 'arrowleft': return 'LEFT';
    case 'arrowright': return 'RIGHT';
    case 'enter': return 'OK';
    case 'escape':
    case 'backspace': return 'BACK';
    case ' ': return 'PLAY_PAUSE';
    case 'r': return 'RED';
    case 'g': return 'GREEN';
    case 'y': return 'YELLOW';
    case 'b': return 'BLUE';
    case 'i': return 'INFO';
    case 'v': return 'VOICE';
    case '[': return 'RW';
    case ']': return 'FF';
    default: return null;
  }
}

export function attachRemoteController(onAction, options = {}) {
  const target = options.target || globalThis.window;
  const longPressMs = options.longPressMs || 460;
  registerSamsungTvKeys(options.tizen);

  let okDownAt = 0;
  let okLongFired = false;
  let okTimer = null;

  const clearOkTimer = () => {
    if (okTimer) {
      clearTimeout(okTimer);
      okTimer = null;
    }
  };

  const isTypingInInput = (ev) => {
    const tag = String(ev?.target?.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA';
  };

  const handleKeyDown = (ev) => {
    if (isTypingInInput(ev)) {
      const code = Number(ev?.keyCode || 0);
      if (code !== 10009 && code !== 27) return;
    }
    const action = mapKeyEventToAction(ev);
    if (!action) return;
    if (typeof ev.preventDefault === 'function') ev.preventDefault();

    if (action === 'OK') {
      if (ev.repeat) return;
      okDownAt = Date.now();
      okLongFired = false;
      clearOkTimer();
      okTimer = setTimeout(() => {
        okLongFired = true;
        onAction('OK_LONG', ev);
      }, longPressMs);
      return;
    }

    onAction(action, ev);
  };

  const handleKeyUp = (ev) => {
    const action = mapKeyEventToAction(ev);
    if (action === 'OK') {
      clearOkTimer();
      if (!okLongFired && okDownAt > 0) {
        onAction('OK', ev);
      }
      okDownAt = 0;
      okLongFired = false;
    }
  };

  target.addEventListener('keydown', handleKeyDown);
  target.addEventListener('keyup', handleKeyUp);

  return () => {
    clearOkTimer();
    target.removeEventListener('keydown', handleKeyDown);
    target.removeEventListener('keyup', handleKeyUp);
  };
}
