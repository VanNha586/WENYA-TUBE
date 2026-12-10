import test from 'node:test';
import assert from 'node:assert/strict';
import { mapKeyEventToAction, registerSamsungTvKeys, attachRemoteController } from '../src/ui/remote.js';

test('mapKeyEventToAction maps Samsung Tizen TV keyCodes and PC keys', () => {
  assert.equal(mapKeyEventToAction({ keyCode: 38 }), 'UP');
  assert.equal(mapKeyEventToAction({ keyCode: 40 }), 'DOWN');
  assert.equal(mapKeyEventToAction({ keyCode: 37 }), 'LEFT');
  assert.equal(mapKeyEventToAction({ keyCode: 39 }), 'RIGHT');
  assert.equal(mapKeyEventToAction({ keyCode: 13 }), 'OK');
  assert.equal(mapKeyEventToAction({ keyCode: 10009 }), 'BACK');
  assert.equal(mapKeyEventToAction({ keyCode: 10252 }), 'PLAY_PAUSE');
  assert.equal(mapKeyEventToAction({ keyCode: 427 }), 'CH_UP');
  assert.equal(mapKeyEventToAction({ keyCode: 428 }), 'CH_DOWN');
  assert.equal(mapKeyEventToAction({ keyCode: 403 }), 'RED');
  assert.equal(mapKeyEventToAction({ keyCode: 404 }), 'GREEN');
  assert.equal(mapKeyEventToAction({ keyCode: 405 }), 'YELLOW');
  assert.equal(mapKeyEventToAction({ keyCode: 406 }), 'BLUE');
  assert.equal(mapKeyEventToAction({ keyCode: 10225 }), 'VOICE');
  assert.equal(mapKeyEventToAction({ key: 'v' }), 'VOICE');
  assert.equal(mapKeyEventToAction({ keyCode: 53 }), 'DIGIT_5');
});

test('registerSamsungTvKeys invokes tvinputdevice.registerKeyBatch safely', () => {
  let registered = null;
  const ok = registerSamsungTvKeys({
    tvinputdevice: {
      registerKeyBatch(list) { registered = list; },
    },
  });
  assert.equal(ok, true);
  assert.ok(registered.includes('MediaPlayPause'));
  assert.ok(registered.includes('ColorF0Red'));
  assert.equal(registerSamsungTvKeys(null), false);
});

test('attachRemoteController distinguishes short OK and long-press OK_LONG', async () => {
  const listeners = {};
  const fakeTarget = {
    addEventListener(type, fn) { listeners[type] = fn; },
    removeEventListener(type) { delete listeners[type]; },
  };
  const actions = [];
  const detach = attachRemoteController((a) => actions.push(a), { target: fakeTarget, longPressMs: 30 });

  listeners.keydown({ keyCode: 13, preventDefault() {} });
  listeners.keyup({ keyCode: 13 });
  assert.deepEqual(actions, ['OK']);

  listeners.keydown({ keyCode: 13, preventDefault() {} });
  await new Promise((r) => setTimeout(r, 50));
  listeners.keyup({ keyCode: 13 });
  assert.deepEqual(actions, ['OK', 'OK_LONG']);

  // Typing inside an <input> must not be intercepted by remote shortcuts
  let prevented = false;
  listeners.keydown({ keyCode: 13, target: { tagName: 'INPUT' }, preventDefault() { prevented = true; } });
  assert.equal(prevented, false);
  assert.deepEqual(actions, ['OK', 'OK_LONG']);

  detach();
});
