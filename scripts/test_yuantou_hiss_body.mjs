import test from 'node:test';
import assert from 'node:assert/strict';
import { headWarp, hissBodyTrack, hissTailLag } from '../src/yuantouHissBody.ts';
import { tailCenterline } from '../src/yuantouTail.ts';
import { HISS_FRAME_COUNT } from '../src/yuantouMotion.ts';
import art from '../src/assets/yuantou/rig.json' with { type: 'json' };

function transform(pose, [x, y]) {
  const [a,b,c,d,e,f] = pose.matrix;
  return [a*x+c*y+e, b*x+d*y+f];
}

test('shoulders dip, then rise and lean into the hiss; the track returns to the original pose', () => {
  const shoulder = [136, 321];
  assert.equal(hissBodyTrack.length, HISS_FRAME_COUNT);
  assert.deepEqual(transform(hissBodyTrack[0], shoulder), shoulder);
  assert.deepEqual(transform(hissBodyTrack.at(-1), shoulder), shoulder);
  const crouch = transform(hissBodyTrack[14], shoulder);
  const thrust = transform(hissBodyTrack[32], shoulder);
  assert.ok(crouch[1] > shoulder[1] + 15);
  assert.ok(thrust[1] < shoulder[1] - 23 && thrust[0] < shoulder[0] - 16);
  for (let i = 1; i < hissBodyTrack.length; i++) {
    const [x,y] = transform(hissBodyTrack[i], shoulder);
    const [px,py] = transform(hissBodyTrack[i-1], shoulder);
    assert.ok(Math.hypot(x-px,y-py) < 7.5, `shoulder jumps at ${i}`);
  }
});

test('the face lunges faster than it settles while the lower shoulder stays attached', () => {
  const before = headWarp(130,hissBodyTrack[17].headReach);
  const strike = headWarp(130,hissBodyTrack[25].headReach);
  assert.ok(strike.width - before.width > .23 && before.x - strike.x > 31);
  assert.ok(strike.width - headWarp(130,hissBodyTrack[33].headReach).width < .05);
  assert.deepEqual(headWarp(410,1),{ width:1,x:-0,y:410 });
  for (const { headReach } of hissBodyTrack) {
    let y = headWarp(0,headReach).y;
    for (let i=1; i<=410; i++) {
      const next = headWarp(i,headReach).y;
      assert.ok(next-y > .7);
      y = next;
    }
  }
});

test('the hiss tail swings out and up around the same fixed root without stretching', () => {
  const neutral = { x:0, y:0 };
  const curled = tailCenterline(0,neutral), strike = tailCenterline(.95,neutral);
  assert.deepEqual(strike[0], curled[0]);
  assert.ok(strike.at(-1).x > curled[0].x+135 && strike.at(-1).y < curled[0].y-35);
  const length = (path) => path.slice(1).reduce((sum,p,i) => sum+Math.hypot(p.x-path[i].x,p.y-path[i].y),0);
  assert.ok(Math.abs(length(strike)-length(curled)) < .001);
  assert.ok(Math.abs(curled.at(-1).x-art.tail.tip[0]) < 1 && Math.abs(curled.at(-1).y-art.tail.tip[1]) < 1);
  const tapping = tailCenterline(0,{ x:56,y:100 },{reach:1,wave:0,curl:0});
  assert.deepEqual(tapping[0],curled[0]);
  assert.ok(tapping.at(-1).y > curled.at(-1).y+95);
});

test('a hiss carries the flick to the tip with a delay, then both ends settle', () => {
  const pose = (i) => tailCenterline(hissBodyTrack[i].tailSwing,{x:0,y:0},
    {reach:0,wave:0,curl:0,lag:hissTailLag(i)});
  const rest = pose(0);
  const peak = pose(34);
  assert.deepEqual(rest[0],peak[0]);
  assert.ok(peak.at(-1).x > peak[0].x+80);
  assert.deepEqual(rest,pose(99));
  for (let i=1;i<hissBodyTrack.length;i++) {
    const a=pose(i-1).at(-1), b=pose(i).at(-1);
    assert.ok(Math.hypot(b.x-a.x,b.y-a.y)<39, `tip jumps at ${i}`);
  }
});

test('the loaded paw remains braced and the second paw only adjusts a little', () => {
  for (const pose of hissBodyTrack) {
    const [x,y] = art.left.tip, [rx,ry] = art.right.tip;
    const fixed = transform(pose,[x + pose.left.x, y + pose.left.y]);
    const shifted = transform(pose,[rx + pose.right.x, ry + pose.right.y]);
    assert.ok(Math.abs(fixed[0] - x) <= 2.1 && Math.abs(fixed[1] - y) < 1e-8);
    assert.ok(Math.hypot(shifted[0] - rx, shifted[1] - ry) <= 9);
  }
});
