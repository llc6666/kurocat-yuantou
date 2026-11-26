import art from './assets/yuantou/rig.json' with { type: 'json' };
import { tailKeyTip, type TailFlow } from './yuantouTail.ts';

export type Point = { x: number; y: number };
export type PhotoLimb = 'left' | 'right' | 'tail';
type Tap = { point: Point; at: number; hit: number; until: number; limb: PhotoLimb; modifier: boolean; repeated: boolean; };

export type PhotoLayout = {
  centerX: number; topY: number; baseY: number;
  kbCenterX: number; kbCenterY: number; kbWidth: number; kbHeight: number;
  mouse: Point; mouseActiveAt: number; mouseClickAt: number; mousePressed: boolean;
  pointer: Point; overHead: boolean; asleep: boolean; sleep: number; privacy: boolean;
  privacyTypingAt: number; hissing: boolean;
  peek?: number; peekSide?: -1 | 1;
};

export type PhotoPose = {
  left: Point; right: Point; tail: Point;
  x: number; y: number; tilt: number; stretch: number;
  gazeX: number; gazeY: number; closed: number;
  contact?: Record<PhotoLimb, number>;
  leftKey?: number;
  tailFlow?: TailFlow;
};

export function photoGeometry(centerX: number, topY: number, baseY: number) {
  const scale = (baseY - topY + 14) / 768;
  return { left: centerX - .335 * 448 * scale, top: topY - 14, scale };
}

const limbIds: PhotoLimb[] = ['left', 'right', 'tail'];
const empty = () => ({ x: 0, y: 0 });
const limit = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const response = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export class YuantouRigMotion {
  readonly pose: PhotoPose = { left: empty(), right: empty(), tail: empty(), x: 0, y: 0,
    tilt: 0, stretch: 1, gazeX: 0, gazeY: 0, closed: 0, leftKey: 0, tailFlow:{reach:0,wave:0,curl:0}, contact: { left:0, right:0, tail:0 } };
  private held = new Map<number, Tap>();
  private recent: Partial<Record<PhotoLimb, Tap>> = {};
  private nextBlink = 0;
  private blinkStart = -Infinity;
  private look: Tap | null = null;

  clearInputs(): void {
    this.held.clear();
    this.recent = {};
    this.look = null;
  }

  clearTailInputs(): void {
    for (const [vk,tap] of this.held) if (tap.limb === 'tail') this.held.delete(vk);
    delete this.recent.tail;
  }

  reset(): void {
    this.clearInputs();
    for (const name of limbIds) {
      this.pose[name] = empty();
      this.pose.contact![name] = 0;
    }
    Object.assign(this.pose, { x: 0, y: 0, tilt: 0, stretch: 1, gazeX: 0, gazeY: 0, closed: 0, leftKey: 0, tailFlow:{reach:0,wave:0,curl:0} });
    this.nextBlink = 0;
    this.blinkStart = -Infinity;
  }

  handBusy(now: number) {
    let leftHeld = 0;
    let rightHeld = 0;
    for (const { limb } of this.held.values()) {
      if (limb === 'left') leftHeld++;
      if (limb === 'right') rightHeld++;
    }
    return { leftHeld, rightHeld, rightBusy: rightHeld > 0 || now - (this.recent.right?.at ?? -Infinity) < 120 };
  }

  keyDown(vk: number, point: Point, keyboardCenter: number, mouseBusy: boolean, tail: boolean, now: number,
    modifier = false, preferred?: 'left' | 'right'): void {
    let limb: PhotoLimb = tail ? 'tail' : mouseBusy ? 'right' : preferred ?? (point.x >= keyboardCenter ? 'right' : 'left');
    if (!tail && !mouseBusy && !modifier) {
      const other = limb === 'right' ? 'left' : 'right';
      const same = this.current(limb,now);
      if (same?.modifier && !this.current(other,now) && Math.abs(point.x - keyboardCenter) < 90) limb = other;
    }
    const tap: Tap = { point, limb, at: now, hit: now, until: now + 104, modifier, repeated:false };
    this.held.set(vk, tap);
    this.recent[limb] = tap;
    this.look = tap;
  }

  keyRepeat(vk: number, now: number): boolean {
    const tap = this.held.get(vk);
    if (!tap) return false;
    if (!tap.modifier && now - tap.hit >= 52 && this.current(tap.limb,now) === tap) {
      tap.hit = now;
      tap.repeated = true;
      this.look = tap;
    }
    return true;
  }

  anyHeld(vks: readonly number[]): boolean {
    return vks.some((vk) => this.held.has(vk));
  }

  keyUp(vk: number, now: number): void {
    const tap = this.held.get(vk);
    if (!tap) return;
    this.held.delete(vk);
    if (this.recent[tap.limb] === tap) tap.until = Math.max(tap.hit + 86, now + 38);
  }

  previewTail(point: Point, now: number): void {
    this.recent.tail = this.look = { point, at: now, hit: now, until: now + 315, limb: 'tail', modifier:false, repeated:false };
  }

  private current(limb: PhotoLimb, now: number): Tap | undefined {
    let recent = this.recent[limb];
    if (recent && recent.until < now) recent = undefined;
    for (const tap of this.held.values()) {
      if (tap.limb === limb && (!recent || tap.at > recent.at)) recent = tap;
    }
    return recent;
  }

  update(dt: number, now: number, l: PhotoLayout): void {
    const p = this.pose;
    const calm = l.hissing || l.asleep;
    const action = !calm && !l.privacy;
    const mousing = action && !l.overHead && (l.mousePressed || now - l.mouseActiveAt < 740);
    const left = action && !mousing ? this.current('left', now) : undefined;
    const right = action ? this.current('right', now) : undefined;
    const tail = action ? this.current('tail', now) : undefined;
    const striking = !!(left || right || tail);
    const geom = photoGeometry(l.centerX, l.topY, l.baseY);

    const liveKey = action && this.look && now - this.look.hit < 620 ? this.look : null;
    const peek = action ? limit(l.peek ?? 0,0,1) : 0;
    const peekSide = l.peekSide === -1 ? -1 : 1;
    const peekPoint = peek ? {
      // The photo is rendered at roughly 0.31 logical pixels per source
      // pixel; use a wider source offset so the eye atlas visibly reaches
      // the side glance instead of stopping near centre.
      x: geom.left + (145 + peekSide * 150) * geom.scale,
      y: geom.top + (142 + 22 * peek) * geom.scale,
    } : null;
    const gaze = !action ? null : peekPoint || (liveKey && (!mousing || liveKey.hit > l.mouseClickAt)
      ? liveKey.point : mousing ? l.mouse : l.overHead ? l.pointer : null);
    const gazeX = gaze ? limit((gaze.x - (geom.left + 145 * geom.scale)) / 94, -1, 1) : 0;
    const gazeY = gaze ? limit((gaze.y - (geom.top + 102 * geom.scale)) / 120, -1, 1) : 0;
    const typingNod = liveKey ? Math.exp(-(now - liveKey.hit) / 103) : 0;
    const quietTyp = l.privacy && now - l.privacyTypingAt < 170 ? .45 : 0;
    const breath = l.hissing ? 0 : Math.sin(now / (l.asleep ? 650 : 500));
    // Shift weight towards the far paw before extending it across the desk.
    // The key contact is still expressed in desk coordinates, below.
    const reachBias = left ? limit((left.point.x - l.centerX) / 82, -1, .24) : 0;
    const forward = left ? 5 + 5 * limit((left.point.y - l.kbCenterY + 15) / 36,0,1) : 0;
    p.leftKey = mix(p.leftKey ?? 0, left ? 1 : 0, response(mousing ? 38 : 19,dt));
    p.gazeX = mix(p.gazeX, gazeX, response(17, dt));
    p.gazeY = mix(p.gazeY, gazeY, response(17, dt));
    p.x = mix(p.x, l.hissing ? 0 : mousing ? -4.3 : striking ? gazeX * 3.7 + reachBias * 4.2 : gazeX * 1.5 + peekSide * 4.6 * peek, response(11, dt));
    p.y = mix(p.y, l.hissing ? 0 : striking ? 8.0 + typingNod * 2.3 + forward + (tail ? 3 : 0) : mousing ? 4.4 : l.sleep * 4.4 + 3.2 * peek, response(15, dt));
    p.tilt = mix(p.tilt, l.hissing ? 0 : gazeX * .024 + quietTyp * .018 + l.sleep * .021 - peekSide * .052 * peek, response(11, dt));
    p.stretch = mix(p.stretch, 1 + breath * .0045 - l.sleep * .038 - typingNod * .007 - .006 * peek, response(10, dt));

    if (l.hissing || l.privacy || l.asleep) {
      this.blinkStart = -Infinity;
      this.nextBlink = now + 2400;
    } else if (!this.nextBlink) {
      this.nextBlink = now + 2900 + Math.random() * 1800;
    } else if (now >= this.nextBlink) {
      this.blinkStart = now;
      this.nextBlink = now + 3600 + Math.random() * 2200;
    }
    const age = (now - this.blinkStart) / 167;
    const blink = age >= 0 && age <= 1 ? Math.sin(Math.PI * age) ** 1.25 : 0;
    const closed = l.privacy || l.asleep ? 1 : blink;
    p.closed = mix(p.closed, closed, response(closed > .8 ? 35 : 28, dt));

    const keyFloor = l.kbCenterY - l.kbHeight * .41;
    const c = Math.cos(p.tilt), s = Math.sin(p.tilt);
    const onDesk = (target: Point) => {
      const dx = (target.x - geom.left - p.x)/geom.scale - 148;
      const dy = (target.y - geom.top - p.y)/geom.scale - 690;
      return { x:c*dx + s*dy + 148, y:(-s*dx + c*dy)/p.stretch + 690 };
    };
    const flow = p.tailFlow!;
    const wave = l.hissing || l.privacy || l.asleep ? 0
      : Math.sin(now / (l.overHead ? 370 : 635)) * (l.overHead ? .22 : striking ? .047 : .09);
    flow.wave = mix(flow.wave,wave,response(8,dt));
    flow.curl = mix(flow.curl,l.hissing ? 0 : l.asleep ? .69 : l.privacy ? .32 : 0,response(7,dt));
    let tailContact = 0;
    const oldReach = flow.reach;
    if (tail) {
      const age = Math.max(0,now-tail.hit);
      const t = limit((age-(tail.repeated ? 24 : 17))/(tail.repeated ? 33 : 55),0,1);
      const fall = t*t*(3-2*t);
      const lift = (1-fall)*(tail.repeated ? 13.5 : 10);
      const tip = onDesk({x:tail.point.x, y:tail.point.y - 2 - lift});
      const target = tailKeyTip({x:tip.x-art.tail.tip[0],y:tip.y-art.tail.tip[1]});
      const pace = oldReach < .025 ? 1 : response(35,dt);
      p.tail.x = mix(p.tail.x,target.x-art.tail.tip[0],pace);
      p.tail.y = mix(p.tail.y,target.y-art.tail.tip[1],pace);
      const near = Math.hypot(target.x-tip.x,target.y-tip.y) < 15;
      tailContact = near ? fall*flow.reach : 0;
    } else if (oldReach > .03 && !l.hissing) {
      // A released tail first peels upward, clearing the next row before curling.
      p.tail.y -= 43 * oldReach * dt;
    }
    flow.reach = mix(oldReach,tail ? 1 : 0,response(tail ? 28 : l.hissing ? 26 : 13,dt));
    p.contact!.tail = mix(p.contact!.tail,tailContact,response(34,dt));

    for (const limb of ['left','right'] as const) {
      const a = art[limb];
      const rest = { x: geom.left + a.tip[0] * geom.scale + p.x, y: geom.top + a.tip[1] * geom.scale + p.y };
      const root = { x: geom.left + a.root[0] * geom.scale + p.x, y: geom.top + a.root[1] * geom.scale + p.y };
      let target = rest;
      const press = limb === 'left' ? left : right;
      let contact = 0;
      if (limb === 'left' && mousing) {
        target = { x: l.mouse.x, y: l.mouse.y + (l.mousePressed ? 2.4 : 0) };
        contact = l.mousePressed ? .86 : .46;
      } else if (press) {
        const age = Math.max(0,now - press.hit);
        const smooth = (n: number) => { const t = limit(n,0,1); return t*t*(3-2*t); };
        const landing = smooth((age - 12) / (press.repeated ? 24 : 37));
        const pulse = (1-landing) * (press.repeated ? 12 : 7) - 1.8 * Math.exp(-(((age-51)/19)**2));
        const x = limb === 'left' ? press.point.x + 2
          : limit(press.point.x, l.centerX - 70, l.centerX + 94);
        const y = limb === 'left' ? press.point.y - 4.2 : limit(press.point.y - 1.2, keyFloor, l.kbCenterY + 23);
        target = { x, y: y - pulse };
        contact = landing;
      } else if (l.privacy) {
        target = { x: rest.x + (limb === 'left' ? 9 : 2), y: rest.y - 19 - quietTyp * 8 };
      } else if (l.asleep) {
        target = { x: rest.x + (limb === 'left' ? 4.5 : -3), y: rest.y - 5.5 };
      }
      if (target !== rest) {
        const reach = (limb === 'left' ? press ? 2.04 : 1.63 : 1.56) * Math.hypot(rest.x - root.x, rest.y - root.y);
        const span = Math.hypot(target.x - root.x, target.y - root.y);
        if (span > reach) target = { x: root.x + (target.x - root.x) * reach / span,
          y: root.y + (target.y - root.y) * reach / span };
      }
      const speed = response(press || mousing ? 34 : 18, dt);
      // Convert the desk target back through the same torso pivot used for
      // rendering so the hand lands on the key even as the shoulders rock.
      const isDesk = !!press || (limb === 'left' && mousing);
      const aim = isDesk ? onDesk(target) : null;
      const tx = aim ? aim.x - a.tip[0] : (target.x-rest.x)/geom.scale;
      const ty = aim ? aim.y - a.tip[1] : (target.y-rest.y)/geom.scale;
      p[limb].x = mix(p[limb].x, tx, speed);
      p[limb].y = mix(p[limb].y, ty, speed);
      const strength = isDesk ? contact * (1-limit(Math.hypot(p[limb].x-tx,p[limb].y-ty)/28,0,1)) : 0;
      p.contact![limb] = mix(p.contact![limb], strength, response(32, dt));
    }
  }
}
