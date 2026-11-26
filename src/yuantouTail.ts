import art from './assets/yuantou/rig.json' with { type: 'json' };
import type { Point } from './yuantouRig';

const SEGMENTS = 24;
const LENGTH = 224;
// Each tuple gives the tangent along the resting curl and the outward flick.
const tangents = [[0,1.42,.22], [.12,2.20,1.27], [.26,2.73,5.95],
  [.42,3.03,6.48], [.72,3.19,6.10], [1,3.22,5.02]] as const;

const lerp = (a: number, b: number, t: number) => a + (b-a)*t;
const limit = (x: number, a: number, b: number) => Math.max(a,Math.min(b,x));
const smooth = (u: number) => u*u*(3-2*u);
export type TailFlow = { reach: number; wave: number; curl: number; lag?: number };
export const TAIL_KEY_REACH = 328;

export function tailKeyTip(offset: Point): Point {
  const [rx,ry] = art.tail.root;
  const dx = art.tail.tip[0]+offset.x-rx, dy = art.tail.tip[1]+offset.y-ry;
  const factor = Math.min(1,TAIL_KEY_REACH / (Math.hypot(dx,dy) || 1));
  return { x:rx+dx*factor, y:ry+dy*factor };
}

export function tailCenterline(swing: number, offset: Point, flow: TailFlow = { reach:0,wave:0,curl:0 }): Point[] {
  const root = { x: art.tail.root[0], y: art.tail.root[1] };
  const points: Point[] = [root];
  // The root is stationary relative to the hip. Turn each segment instead of
  // dragging the fur sideways, which makes the tail thin out and bend sharply.
  const step = LENGTH / SEGMENTS;
  const reach = limit(flow.reach * (1-limit(Math.abs(swing)*2,0,1)),0,1);
  const tip = reach > .001 ? tailKeyTip(offset) : root;
  // The first handle points out from the haunch. The last one guides the tip
  // down onto the keyboard and prevents a hooked end during contact.
  const dx = tip.x-root.x, dy = tip.y-root.y;
  const handle = limit(dy * .30,28,81);
  const bx = root.x+lerp(13,34,smooth(limit((dx+60)/170,0,1))), by = root.y+handle;
  const cx = tip.x-limit(dx*.32,-75,75), cy = tip.y-limit(dy*.28,32,92);
  let px = root.x, py = root.y;
  let j = 0;
  for (let i=1; i<=SEGMENTS; i++) {
    const t = (i - .5) / SEGMENTS;
    while (t > tangents[j+1][0]) j++;
    const [lo, restA, outA] = tangents[j], [hi, restB, outB] = tangents[j+1];
    const f = (t-lo)/(hi-lo);
    const drive = lerp(swing,flow.lag ?? swing, smooth(t));
    const tipWave = flow.wave * t**2.2 * (.5+.5*t);
    const curl = flow.curl * (1.05*Math.sin(Math.PI*t)+.45*t*t) * t;
    const angle = lerp(lerp(restA, restB, f), lerp(outA, outB, f), drive) + tipWave + curl;
    px += Math.cos(angle)*step;
    py += Math.sin(angle)*step;
    const u = i / SEGMENTS;
    const v = 1-u;
    const tapX = v**3*root.x + 3*v*v*u*bx + 3*v*u*u*cx + u**3*tip.x;
    const tapY = v**3*root.y + 3*v*v*u*by + 3*v*u*u*cy + u**3*tip.y;
    points.push({ x:lerp(px,tapX,reach), y:lerp(py,tapY,reach) });
  }
  return points;
}

export function drawYuantouTail(ctx: CanvasRenderingContext2D, image: HTMLImageElement, p: readonly Point[]) {
  const w = image.naturalWidth, h = image.naturalHeight;
  // One continuous silhouette across the curved strip; the fur overlaps
  // inside it so the individual rotations can't leave transparent seams.
  const edge = (side: number) => p.map((a,i) => {
    const lo = p[Math.max(i-1,0)], hi = p[Math.min(i+1,SEGMENTS)];
    const dx = hi.x-lo.x, dy = hi.y-lo.y;
    const t = i/SEGMENTS;
    const cap = t >= .907 ? Math.sqrt(Math.max(0,1-((t-.907)/.093)**2)) : 1;
    const r = side*(23+7*Math.sin(Math.PI*t)-5*t)*cap / (Math.hypot(dx,dy) || 1);
    return { x:a.x-r*dy, y:a.y+r*dx };
  });
  const outline = [...edge(-1), ...edge(1).reverse()];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outline[0].x,outline[0].y);
  for (let i=1; i<outline.length; i++) {
    const a = outline[i], b = outline[(i+1) % outline.length];
    ctx.quadraticCurveTo(a.x,a.y,(a.x+b.x)*.5,(a.y+b.y)*.5);
  }
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = '#9d784e';
  ctx.fillRect(-180,260,910,790);
  for (let i=0; i<SEGMENTS; i++) {
    const a = p[i], b = p[i+1];
    const vx = b.x-a.x, vy = b.y-a.y;
    const len = Math.hypot(vx,vy);
    if (len < .015) continue;
    const start = Math.round(w*i/SEGMENTS), end = Math.round(w*(i+1)/SEGMENTS);
    const stripe = end-start;
    const padA = Math.min(start,8), padB = Math.min(w-end,8);
    ctx.save();
    ctx.transform(vx/stripe, vy/stripe, -vy/len, vx/len, a.x, a.y);
    ctx.drawImage(image, start-padA, 0, stripe+padA+padB, h, -padA, -h*.5, stripe+padA+padB, h);
    ctx.restore();
  }
  ctx.restore();
}
