import idleUrl from './assets/yuantou/idle.png';
import blinkUrl from './assets/yuantou/blink.png';
import firstPageUrl from './assets/yuantou/hiss-lunge-0.webp';
import secondPageUrl from './assets/yuantou/hiss-lunge-1.webp';
import bodyUrl from './assets/yuantou/rig-body.webp';
import leftUrl from './assets/yuantou/rig-left.webp';
import rightUrl from './assets/yuantou/rig-right.webp';
import tailUrl from './assets/yuantou/rig-tail.webp';
import eyesUrl from './assets/yuantou/rig-eyes.webp';
import atlas from './assets/yuantou/hiss-lunge.json' with { type: 'json' };
import art from './assets/yuantou/rig.json' with { type: 'json' };
import type { HissFrame } from './yuantouMotion';
import { photoGeometry, type PhotoLimb, type PhotoPose, type Point } from './yuantouRig';
import { hissBodyTrack, hissTailLag } from './yuantouHissBody';
import { drawYuantouTail, tailCenterline } from './yuantouTail';

const trim = (v: number) => Math.max(0, Math.min(1, v));

export class YuantouRenderer {
  private images: HTMLImageElement[] = [];

  load(redraw: () => void): void {
    if (this.images.length) return;
    this.images = [idleUrl, blinkUrl, firstPageUrl, secondPageUrl, bodyUrl, tailUrl, leftUrl, rightUrl, eyesUrl].map((url) => {
      const image = new Image();
      image.onload = redraw;
      image.src = url;
      // Decode before the first gesture so crossing between atlas pages won't stall playback.
      if (typeof image.decode === 'function') void image.decode().catch(() => {});
      return image;
    });
  }

  release(): void {
    for (const image of this.images) image.onload = null;
    this.images = [];
  }

  draw(ctx: CanvasRenderingContext2D, frame: HissFrame, centerX: number, topY: number, baseY: number, pose: PhotoPose): void {
    const idle = this.images[0];
    if (!idle?.naturalWidth) return;
    const { left, top, scale } = photoGeometry(centerX, topY, baseY);
    const page = typeof frame === 'number' ? this.images[2 + Math.floor(frame / atlas.pageSize)] : null;
    const torso = this.images[4];
    const canRig = this.images.slice(4, 8).every((image) => image?.naturalWidth > 0);
    const body = canRig ? torso : idle;
    const hiss = typeof frame === 'number' ? hissBodyTrack[frame] : undefined;
    ctx.save();
    ctx.translate(left + pose.x, top + pose.y);
    ctx.scale(scale, scale);
    ctx.translate(148, 690);
    ctx.rotate(pose.tilt);
    ctx.scale(1, pose.stretch);
    ctx.translate(-148, -690);
    // Apply to the head and the entire body before drawing either layer. The
    // paw corrections keep weight on the desk as the shoulders pitch forward.
    if (hiss) ctx.transform(...hiss.matrix);
    const tail = canRig ? tailCenterline(hiss?.tailSwing ?? 0, pose.tail, {
      ...(pose.tailFlow ?? {reach:0,wave:0,curl:0}),
      lag: typeof frame === 'number' ? hissTailLag(frame) : undefined,
    }) : null;
    if (tail) {
      if (!hiss && pose.contact) this.drawDeskContact(ctx, pose, tail.at(-1)!);
      drawYuantouTail(ctx, this.images[5], tail);
    }
    if (typeof frame === 'number' && page?.naturalWidth) {
      const index = frame % atlas.pageSize;
      const g = atlas.gutter;
      const x = (index % atlas.columns) * (atlas.tileWidth + 2 * g) + g;
      const y = Math.floor(index / atlas.columns) * (atlas.tileHeight + 2 * g) + g;
      const seam = atlas.split-1;
      ctx.drawImage(body, 0, seam, atlas.width, atlas.height-seam, 0, seam, atlas.width, atlas.height-seam);
      ctx.drawImage(page, x, y, atlas.tileWidth, atlas.tileHeight, atlas.x, 0, atlas.w, atlas.split);
    } else {
      ctx.drawImage(body, 0, 0);
      this.drawEyes(ctx, pose);
    }
    if (canRig) {
      for (const [index, name] of (['left', 'right'] as const).entries()) {
        const a = pose[name], b = hiss?.[name];
        this.drawForeleg(ctx, name, b ? { x: a.x + b.x, y: a.y + b.y } : a, this.images[index + 6],
          name === 'left' && !hiss ? pose.leftKey ?? 0 : 0);
      }
    }
    ctx.restore();
  }

  private drawDeskContact(ctx: CanvasRenderingContext2D, pose: PhotoPose, tailTip: Point): void {
    for (const name of ['left','right','tail'] as const) {
      const strength = pose.contact![name];
      if (strength < .05) continue;
      const [x,y] = art[name].tip;
      const tip = name === 'tail' ? tailTip : { x:x+pose[name].x, y:y+pose[name].y };
      ctx.save();
      ctx.translate(tip.x + 2,tip.y + (name === 'tail' ? 4 : 14));
      ctx.scale(name === 'tail' ? .70 : 1,.36);
      const soft = ctx.createRadialGradient(0,0,3,0,0,32);
      soft.addColorStop(0,`rgba(45,31,20,${.29*strength})`);
      soft.addColorStop(.55,`rgba(45,31,20,${.16*strength})`);
      soft.addColorStop(1,'rgba(45,31,20,0)');
      ctx.fillStyle = soft;
      ctx.fillRect(-33,-33,66,66);
      ctx.restore();
    }
  }

  private drawEyes(ctx: CanvasRenderingContext2D, pose: PhotoPose): void {
    const image = this.images[8];
    if (!image?.naturalWidth) return;
    const eyes = art.eyes;
    const [x, y, w, h] = eyes.box;
    const draw = (column: number, row: number) => ctx.drawImage(image, column * w, row * h, w, h, x, y, w, h);
    if (pose.closed > .018) {
      const step = pose.closed * (eyes.blink - 1);
      const lower = Math.floor(step);
      draw(lower, 0);
      if (lower < eyes.blink - 1 && step - lower > .012) {
        ctx.save();
        ctx.globalAlpha *= step - lower;
        draw(lower + 1, 0);
        ctx.restore();
      }
      return;
    }
    if (Math.abs(pose.gazeX) + Math.abs(pose.gazeY) < .02) return;
    const ax = trim((pose.gazeX + 1) / 2) * (eyes.gazeColumns - 1);
    const ay = 1 + trim((pose.gazeY + 1) / 2) * (eyes.gazeRows - 1);
    const loX = Math.floor(ax), loY = Math.floor(ay);
    const xMix = ax - loX, yMix = ay - loY;
    let sum = 0;
    const originalAlpha = ctx.globalAlpha;
    for (const [gx, wx] of [[loX, 1 - xMix], [loX + 1, xMix]]) {
      for (const [gy, wy] of [[loY, 1 - yMix], [loY + 1, yMix]]) {
        const weight = wx * wy;
        if (weight <= 1e-5) continue;
        sum += weight;
        ctx.globalAlpha = originalAlpha * weight / sum;
        draw(gx, gy);
      }
    }
    ctx.globalAlpha = originalAlpha;
  }

  private drawForeleg(ctx: CanvasRenderingContext2D, limb: Exclude<PhotoLimb, 'tail'>, offset: Point, image: HTMLImageElement, leftKey: number): void {
    const part = art[limb];
    const [x, y, w, h] = part.box;
    if (Math.abs(offset.x) + Math.abs(offset.y) < .7) {
      ctx.drawImage(image, x, y);
      return;
    }
    const root = part.root[1];
    const span = part.tip[1] - root;
    const keyReach = leftKey * trim((offset.y-18)/125);
    const bands = keyReach > .035 ? 16 : 9;
    const flex = (at: number) => {
      const t = trim((at - root) / span);
      const w = t*t*(3-2*t);
      // An elbow arc keeps the extended leg from looking like a straight
      // rubber strip. At the toes the full offset still lands on the key.
      const elbow = t*t*(1-t)*(1-t)*16;
      const bend = Math.min(24,Math.max(0,offset.y)*.16);
      // Keep the shoulder over the chest while the wrist turns onto the key.
      // The last part translates together, preserving the photographed toes.
      const wrist = trim(t/.91);
      const toe = wrist*wrist*(3-2*wrist);
      const ref = w + (toe-w)*keyReach;
      return {x:ref*offset.x-elbow*offset.x*(.11+.31*keyReach),
        y:ref*offset.y-elbow*(bend+12*keyReach)};
    };
    const axis = (at: number) => {
      const t = trim((at-root)/span);
      const straight = part.root[0]+(part.tip[0]-part.root[0])*t;
      return straight + keyReach*(27*Math.sin(Math.PI*t)**1.3 - 4*t**4);
    };
    for (let i = 0; i < bands; i++) {
      const a = Math.round(i * h / bands), b = Math.round((i + 1) * h / bands);
      const d = Math.min(h - a, b - a + (i < bands-1 ? 1.15 : 0));
      const f = flex(y+a), g = flex(y+b);
      const dx = (g.x-f.x)/(b-a), dy = (g.y-f.y)/(b-a);
      // As the leg reaches sideways, shearing the strips alone narrows its
      // apparent cross section. Restore some width through the elbow and wrist.
      const t = trim((y+(a+b)/2-root)/span);
      const width = 1 + Math.min(.28,
        (Math.hypot(1,dx/Math.max(.65,1+dy))-1)*.8+Math.max(0,dy)*.20) * Math.sin(Math.PI*t)**.65
        + keyReach*(.37*Math.exp(-(((t-.65)/.21)**2)) + .17*Math.exp(-(((t-.97)/.115)**2)));
      const anchor = (1-width)*axis(y+a);
      const slope = dx+(1-width)*(axis(y+b)-axis(y+a))/(b-a);
      ctx.save();
      ctx.transform(width,0,slope,1+dy,f.x-slope*(y+a)+anchor,f.y-dy*(y+a));
      ctx.drawImage(image, 0, a, w, d, x, y + a, w, d);
      ctx.restore();
    }
  }
}
