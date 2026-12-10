// Voice Search Controller (Web Speech API for Samsung Tizen Remote Mic & PC Browsers)

export function getSpeechRecognitionCtor(win = globalThis.window) {
  return win?.SpeechRecognition || win?.webkitSpeechRecognition || null;
}

export function isVoiceSearchSupported(win = globalThis.window) {
  return Boolean(getSpeechRecognitionCtor(win));
}

function mapSpeechError(errCode) {
  switch (errCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Vui lòng cấp quyền Micro để tìm kiếm bằng giọng nói';
    case 'no-speech':
      return 'Không nghe thấy giọng nói, hãy thử lại';
    case 'audio-capture':
      return 'Không tìm thấy Micro trên remote hoặc thiết bị';
    case 'network':
      return 'Lỗi mạng khi nhận diện giọng nói';
    case 'aborted':
      return '';
    default:
      return 'Không thể nhận diện giọng nói, hãy thử lại';
  }
}

export function createVoiceSearchController(callbacks = {}, options = {}) {
  let recognition = null;
  let listening = false;
  let settled = false;

  const lang = options.lang || 'vi-VN';

  function stop() {
    if (!recognition) {
      listening = false;
      return;
    }
    try {
      recognition.stop();
    } catch {
      // Ignore stop errors if already ended
    }
    listening = false;
  }

  function start() {
    const Ctor = options.SpeechRecognitionCtor || getSpeechRecognitionCtor(options.window);
    if (!Ctor) {
      callbacks.onError?.('Thiết bị hoặc trình duyệt chưa hỗ trợ tìm kiếm giọng nói');
      return false;
    }

    if (listening) {
      stop();
      return false;
    }

    settled = false;
    try {
      recognition = new Ctor();
    } catch {
      callbacks.onError?.('Không thể khởi tạo Micro tìm kiếm');
      return false;
    }

    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      callbacks.onStart?.();
    };

    recognition.onresult = (ev) => {
      let interim = '';
      let finalText = '';
      const results = ev?.results || [];
      for (let i = 0; i < results.length; i++) {
        const res = results[i];
        const text = String(res?.[0]?.transcript || '');
        if (res?.isFinal) finalText += text;
        else interim += text;
      }
      if (interim.trim()) {
        callbacks.onInterim?.(interim.trim());
      }
      if (finalText.trim() && !settled) {
        settled = true;
        listening = false;
        callbacks.onResult?.(finalText.trim());
      }
    };

    recognition.onerror = (ev) => {
      listening = false;
      const msg = mapSpeechError(ev?.error);
      if (msg) callbacks.onError?.(msg, ev?.error);
    };

    recognition.onend = () => {
      listening = false;
      recognition = null;
      callbacks.onEnd?.();
    };

    try {
      recognition.start();
      listening = true;
      return true;
    } catch {
      listening = false;
      recognition = null;
      callbacks.onError?.('Không thể bật Micro, hãy thử lại');
      return false;
    }
  }

  return {
    start,
    stop,
    toggle() {
      if (listening) {
        stop();
        return false;
      }
      return start();
    },
    isListening() {
      return listening;
    },
  };
}
