import assert from 'node:assert/strict';
import test from 'node:test';
import { photoGeometry, YuantouRigMotion } from '../src/yuantouRig.ts';
import { tailCenterline } from '../src/yuantouTail.ts';

const layout = {centerX:196, topY:82, baseY:308, kbCenterX:214, kbCenterY:353, kbWidth:266, kbHeight:74,
  mouse:{x:130,y:301}, mouseActiveAt:-Infinity, mouseClickAt:-Infinity, mousePressed:false,
  pointer:{x:196,y:100}, overHead:false, asleep:false, sleep:0, privacy:false, privacyTypingAt:-Infinity, hissing:false};

function step(rig, l, at, frames=9) {
  for (let i=0; i<frames; i++) rig.update(1/60, at + 1000*i/60, l);
}

test('both keyboard sides use their own foreleg and release back to rest', () => {
  const r = new YuantouRigMotion();
  r.keyDown(65, {x:164,y:332}, 214, false, false, 1000);
  r.keyDown(75, {x:251,y:336}, 214, false, false, 1005);
  step(r, layout, 1010);
  assert.ok(r.pose.left.y > 75 && r.pose.right.y > 90);
  assert.deepEqual(r.handBusy(1120), {leftHeld:1,rightHeld:1,rightBusy:true});
  r.keyUp(65, 1150);
  r.keyUp(75, 1150);
  step(r, layout, 1400, 42);
  assert.ok(Math.abs(r.pose.left.y) < .02 && Math.abs(r.pose.right.y) < .02);
});

test('mouse and a keyboard key can animate at the same time, and tail input is independent', () => {
  const r = new YuantouRigMotion();
  const usingMouse = {...layout, mousePressed:true, mouseActiveAt:1000, mouseClickAt:1000};
  r.keyDown(68, {x:240,y:335}, 214, true, false, 1010);
  r.previewTail({x:267,y:355}, 1020);
  step(r, usingMouse, 1030);
  assert.ok(r.pose.left.x < -96 && r.pose.right.y > 110 && r.pose.tail.y > 120);
  assert.equal(r.handBusy(1100).rightHeld,1);
});

test('privacy closes eyes and retracts the paws even when keys were previously held', () => {
  const r = new YuantouRigMotion();
  r.keyDown(65, {x:164,y:332}, 214, false, false, 1000);
  step(r, layout, 1005);
  r.clearInputs();
  step(r, {...layout, privacy:true, privacyTypingAt:1200}, 1200, 40);
  assert.ok(r.pose.closed > .98 && r.pose.left.y < -50 && r.pose.right.y < -50);
  assert.deepEqual(r.handBusy(1800), {leftHeld:0,rightHeld:0,rightBusy:false});
});

test('typematic repeats lift and land the paw again, without switching hands or sticking on release', () => {
  const r = new YuantouRigMotion(), code = 76;
  r.keyDown(code,{x:240,y:343},214,false,false,1000);
  step(r,layout,1005,18);
  const heldY = r.pose.right.y;
  assert.ok(r.pose.contact.right > .9);
  assert.equal(r.keyRepeat(code,1330),true);
  step(r,layout,1330,2);
  assert.ok(r.pose.right.y < heldY-9 && r.pose.contact.right < .65);
  step(r,layout,1363,6);
  assert.ok(r.pose.right.y > heldY-4 && r.pose.contact.right > .78);
  r.keyUp(code,1464);
  step(r,layout,1530,30);
  assert.equal(r.keyRepeat(code,2100),false);
  assert.ok(r.pose.right.y < .03 && r.pose.contact.right < .01);
});

test('a near-side modifier and a letter use two paws, then only the modifier stays held', () => {
  const r = new YuantouRigMotion();
  r.keyDown(160,{x:124,y:348},214,false,false,1000,true);
  r.keyDown(65,{x:160,y:333},214,false,false,1023);
  step(r,layout,1025,10);
  assert.equal(r.handBusy(1175).leftHeld,1);
  assert.equal(r.handBusy(1175).rightHeld,1);
  assert.ok(r.pose.contact.left > .65 && r.pose.contact.right > .65);
  r.keyUp(65,1200);
  step(r,layout,1260,16);
  assert.ok(r.pose.left.y > 60 && r.pose.right.y < 1.7);
  assert.equal(r.anyHeld([160,161]),true);
});

function tailTip(r,l) {
  const p=r.pose, g=photoGeometry(l.centerX,l.topY,l.baseY);
  const local=tailCenterline(0,p.tail,p.tailFlow).at(-1);
  const x=(local.x-148)*g.scale,y=(local.y-690)*g.scale*p.stretch;
  return {x:g.left+p.x+g.scale*148+x*Math.cos(p.tilt)-y*Math.sin(p.tilt),
    y:g.top+p.y+g.scale*690+x*Math.sin(p.tilt)+y*Math.cos(p.tilt)};
}

test('the tail reaches space and enter, lifts on repeats, then curls after release', () => {
  const r = new YuantouRigMotion(), space={x:247,y:372}, enter={x:322,y:345};
  r.keyDown(32,space,214,false,true,1000);
  step(r,layout,1002,24);
  const onSpace=tailTip(r,layout);
  assert.ok(Math.abs(onSpace.x-space.x)<3 && Math.abs(onSpace.y-space.y)<4);
  assert.ok(r.pose.contact.tail>.96);
  assert.equal(r.keyRepeat(32,1420),true);
  step(r,layout,1420,2);
  assert.ok(tailTip(r,layout).y < onSpace.y-7);
  r.keyUp(32,1530);
  step(r,layout,1600,26);
  assert.ok(r.pose.tailFlow.reach<.012 && r.pose.contact.tail<.02);
  r.previewTail(enter,2100);
  step(r,layout,2100,16);
  const onEnter=tailTip(r,layout);
  assert.ok(Math.abs(onEnter.x-enter.x)<4 && Math.abs(onEnter.y-enter.y)<4);
  r.clearTailInputs();
  step(r,layout,2380,26);
  assert.ok(r.pose.tailFlow.reach<.01);
});

test('sleep curls the tail under the body with the same anchored root', () => {
  const r=new YuantouRigMotion();
  step(r,layout,1010,24);
  const awake=tailCenterline(0,r.pose.tail,r.pose.tailFlow);
  step(r,{...layout,asleep:true,sleep:1},1800,48);
  const asleep=tailCenterline(0,r.pose.tail,r.pose.tailFlow);
  assert.deepEqual(asleep[0],awake[0]);
  assert.ok(asleep.at(-1).y<awake.at(-1).y-29 && r.pose.tailFlow.reach===0);
});

test('the photo idle peek mirrors its look direction and returns to neutral', () => {
  const left = new YuantouRigMotion(), right = new YuantouRigMotion();
  left.update(1/60,1000,{...layout,peek:.9,peekSide:-1});
  right.update(1/60,1000,{...layout,peek:.9,peekSide:1});
  for (let i=0;i<28;i++) {
    left.update(1/60,1017+i*1000/60,{...layout,peek:.9,peekSide:-1});
    right.update(1/60,1017+i*1000/60,{...layout,peek:.9,peekSide:1});
  }
  assert.ok(left.pose.gazeX < -.35 && right.pose.gazeX > .35);
  assert.ok(left.pose.x < -1 && right.pose.x > 1);
  left.update(1/60,1600,{...layout,peek:0,peekSide:-1});
  right.update(1/60,1600,{...layout,peek:0,peekSide:1});
  for (let i=0;i<50;i++) {
    left.update(1/60,1617+i*1000/60,{...layout,peek:0,peekSide:-1});
    right.update(1/60,1617+i*1000/60,{...layout,peek:0,peekSide:1});
  }
  assert.ok(Math.abs(left.pose.x)<.05 && Math.abs(right.pose.x)<.05);
});
