import test from 'node:test';
import assert from 'node:assert/strict';
import { telexCompose, foldVietnamese } from '../src/ui/telex.js';

test('telexCompose converts Vietnamese words accurately', () => {
  assert.equal(telexCompose('tieengs vieetj'), 'tiếng việt');
  assert.equal(telexCompose('dduwowngf phoos'), 'đường phố');
  assert.equal(telexCompose('nhacj treen tivi'), 'nhạc trên tivi');
  assert.equal(telexCompose('hoad'), 'hoad');
  assert.equal(telexCompose('hoaf'), 'hòa');
  assert.equal(telexCompose('thuyr'), 'thủy');
  assert.equal(telexCompose('muaw'), 'mưa');
});

test('telexCompose handles double-tap literal escape and z clear', () => {
  assert.equal(telexCompose('bass'), 'bass');
  assert.equal(telexCompose('dd'), 'đ');
  assert.equal(telexCompose('ddd'), 'dd');
  assert.equal(telexCompose('toisz'), 'toi');
  assert.equal(telexCompose('tieengs', false), 'tieengs');
});

test('foldVietnamese strips diacritics and đ for kids keyword filtering', () => {
  assert.equal(foldVietnamese('Ma Quái Đáng Sợ'), 'ma quai dang so');
  assert.equal(foldVietnamese('Phim Hoạt Hình'), 'phim hoat hinh');
});
