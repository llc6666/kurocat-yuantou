import type { Point } from './yuantouRig';
import art from './assets/yuantou/rig.json' with { type: 'json' };
import atlas from './assets/yuantou/hiss60.json' with { type: 'json' };

// Pose landmarks from the same cat in BV1sT8AzgEQk, using the visible front paw
// as an anchor so the source camera's push and pan do not become cat motion.
// 14 = source frame 1769, 30 = 1777, 52 = 1788, 64 = 1794, 78 = 1801.
// [cel, shift X, shift Y, rise, reach, width, twist, nearer paw X,
//  farther paw X, farther paw Y, tail swing]. Units are source sprite pixels
// except the affine coefficients (rise, reach, width and twist).
const keys = [
  [0,   0,  0,   0,      0,      0,      0,     0,  0,  0,  0],
  [7,   1,  0,  -.025,  -.010,  -.011,  -.003,  0,  1, -1, -.01],
  [14,  3,  2,  -.052,  -.021,  -.012,  -.007,  0,  6, -5, -.027],
  [23,  0,  0,   .026,   .028,   .018,   .009, -1,  8, -3,  .29],
  [32, -3,  0,   .074,   .058,   .039,   .020, -2,  5,  0,  .86],
  [43, -2,  0,   .061,   .051,   .032,   .017, -2,  4,  0,  .88],
  [53, -1,  0,   .042,   .044,   .021,   .012, -1,  4,  0,  .44],
  [64,  2,  1,  -.007,   .015,   .003,   .006,  0,  5, -1,  .12],
  [76,  3,  2,  -.029,  -.012,  -.011,  -.003,  0,  1, -2, -.025],
  [86,  1,  1,  -.013,  -.006,  -.006,  -.002,  0,  0, -1, -.008],
  [99,  0,  0,   0,      0,      0,      0,     0,  0,  0,  0],
] as const;

// Anticipation, a fast foreshortened head thrust, then a much slower release.
// Offsets are local to the face and blend out by the lower shoulder.
const headKeys = [[0,0], [10,-.07], [14,-.15], [17,.04], [21,.84], [25,1],
  [33,.85], [46,.65], [55,.44], [66,.13], [77,-.035], [90,0], [99,0]] as const;

// Monotone cubic interpolation: no overshoot at the held-open or crouched
// poses, and the body doesn't stop at every intermediate landmark.
function slope(index: number, channel: number): number {
  if (index === 0 || index === keys.length - 1) return 0;
  const a = keys[index - 1], b = keys[index], c = keys[index + 1];
  const ab = (b[channel] - a[channel]) / (b[0] - a[0]);
  const bc = (c[channel] - b[channel]) / (c[0] - b[0]);
  return ab * bc <= 0 ? 0 : (2 * ab * bc) / (ab + bc);
}

const pivot = { x: 120, y: 678 };

export type HissBodyPose = {
  matrix: readonly [number, number, number, number, number, number];
  left: Point; right: Point; tailSwing: number; headReach: number;
};

function poseAt(frame: number): HissBodyPose {
  let i = 0;
  while (i < keys.length - 2 && frame > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], span = b[0] - a[0];
  const t = (frame - a[0]) / span, t2 = t * t, t3 = t2 * t;
  const v = (p: number) => (2*t3 - 3*t2 + 1) * a[p] + (t3 - 2*t2 + t) * span * slope(i, p)
    + (-2*t3 + 3*t2) * b[p] + (t3 - t2) * span * slope(i + 1, p);
  const sx = 1 + v(5), sy = 1 + v(3), reach = v(4), twist = v(6);
  const tx = v(1) + (1 - sx) * pivot.x - reach * pivot.y;
  const ty = v(2) + (1 - sy) * pivot.y - twist * pivot.x;
  const det = sx * sy - reach * twist;
  const planted = (x: number, y: number, dx: number, dy: number) => {
    const hx = x + dx - tx, hy = y + dy - ty;
    return { x: (sy * hx - reach * hy) / det - x, y: (sx * hy - twist * hx) / det - y };
  };
  let j = 0;
  while (j < headKeys.length - 2 && frame > headKeys[j + 1][0]) j++;
  const [start, before] = headKeys[j], [end, after] = headKeys[j + 1];
  const at = (frame - start) / (end - start);
  const headReach = before + (after - before) * at * at * (3 - 2 * at);
  return { matrix: [sx, twist, reach, sy, tx, ty], left: planted(art.left.tip[0], art.left.tip[1], v(7), 0),
    right: planted(art.right.tip[0], art.right.tip[1], v(8), v(9)), tailSwing: v(10), headReach };
}

export function headWarp(y: number, reach: number) {
  const t = Math.max(0, Math.min(1, (y - 146) / (410 - 146)));
  const force = reach * (1 - t * t * (3 - 2 * t));
  return { width: 1 + force * .255, x: -force * 34, y: y + force * (23 + (y - 137) * .12) };
}

// Evaluated once; the pose and the facial cel always share the same 60 Hz clock.
export const hissBodyTrack = Array.from({ length: atlas.count }, (_, frame) =>
  poseAt(frame * keys[keys.length - 1][0] / (atlas.count - 1)));

export function hissTailLag(frame: number): number {
  const at = Math.min(1,(hissBodyTrack.length-1-frame)/10);
  return hissBodyTrack[Math.max(0,frame-4)].tailSwing * at*at*(3-2*at);
}
