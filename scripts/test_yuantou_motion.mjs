import test from 'node:test';
import assert from 'node:assert/strict';
import { HISS_DURATION, HISS_FRAME_COUNT, HISS_FRAME_MS, YuantouMotion, chooseHissClip, isSpriteOnlyCat, YUANTOU_ID } from '../src/yuantouMotion.ts';
import clips from '../src/assets/yuantou/hiss-audio.json' with { type: 'json' };

function rub(m, t = 1000) {
  assert.equal(m.stroke(185, 108, t, true), false);
  assert.equal(m.stroke(199, 108, t + 40, true), false);
  return m.stroke(189, 108, t + 80, true);
}

test('hover, one-way crossing and disabled pointer cannot start a hiss', () => {
  const m = new YuantouMotion();
  assert.equal(m.stroke(180, 108, 100, true), false);
  assert.equal(m.stroke(180, 108, 140, true), false);
  assert.equal(m.stroke(195, 108, 180, true), false);
  assert.equal(m.stroke(211, 108, 220, true), false);
  assert.equal(m.stroke(180, 108, 260, false), false);
  assert.equal(m.frame(280, false), 'idle');
});

test('a short reverse stroke advances at 60 fps, sounds once and ends at rest', () => {
  const m = new YuantouMotion();
  assert.equal(rub(m), true);
  const t = 1080;
  assert.equal(HISS_FRAME_MS, 1000 / 60);
  for (let frame = 0; frame < HISS_FRAME_COUNT; frame++) {
    assert.equal(m.frame(t + (frame + .025) * HISS_FRAME_MS, false), frame);
  }
  assert.equal(m.frame(t + HISS_DURATION + 1, false), 'idle');
  assert.equal(m.takeSound(t + 125), null);
  const sound = m.takeSound(t + 230);
  assert.ok(Number.isInteger(sound) && sound >= 0 && sound < clips.length);
  assert.equal(m.takeSound(t + 231), null);
  assert.equal(m.stroke(210, 108, t + 700, false), false);
  assert.equal(m.frame(t + 809, false), 48);
  assert.equal(rub(m, t + HISS_DURATION), false);
  assert.equal(rub(m, t + HISS_DURATION + 550), true);
});

test('privacy or drag cancels pending sound and replay; only sprite cats force 2D', () => {
  const m = new YuantouMotion();
  assert.equal(rub(m), true);
  m.cancel();
  assert.equal(m.takeSound(1340), null);
  assert.equal(m.frame(1340, true), 'blink');
  assert.equal(m.frame(1340, false), 'idle');
  assert.equal(isSpriteOnlyCat(YUANTOU_ID), true);
  assert.equal(isSpriteOnlyCat('dafeiyu'), true);
  assert.equal(isSpriteOnlyCat('orange-tabby'), false);
});

test('waking uses the same single hiss and sound as petting, without restarting it', () => {
  const m = new YuantouMotion(), t = 50_000;
  assert.equal(m.wakeHiss(t), true);
  assert.equal(m.frame(t, false), 0);
  assert.equal(m.wakeHiss(t + 50), false);
  assert.equal(rub(m, t + 95), false);
  assert.ok(Number.isInteger(m.takeSound(t + 230)));
  assert.equal(m.takeSound(t + 250), null);
  assert.equal(m.frame(t + 600, false), 36);
  assert.equal(m.frame(t + HISS_DURATION + 1, false), 'idle');
  assert.equal(m.wakeHiss(t + 30_000), true);
  assert.equal(m.frame(t + 30_000, false), 0);
});

test('every sampled clip can be chosen and a second stroke never repeats it', () => {
  const rolls = Array.from({ length: 16 }, (_, i) => (i + .5) / 16);
  assert.equal(new Set(rolls.map(r => chooseHissClip(-1, r))).size, 4);
  for (const [i, clip] of clips.entries()) {
    const choices = new Set(rolls.map(r => chooseHissClip(i, r)));
    assert.ok(!choices.has(i) && choices.size === 3);
    assert.ok(clip.cueMs + clip.durationMs < HISS_DURATION, clip.file);
  }
});
