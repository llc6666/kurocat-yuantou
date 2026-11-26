import atlas from './assets/yuantou/hiss60.json' with { type: 'json' };
import soundClips from './assets/yuantou/hiss-audio.json' with { type: 'json' };

export const YUANTOU_ID = 'yuantou-maodie';

export function isSpriteOnlyCat(id: string | undefined): boolean {
  return id === 'dafeiyu' || id === YUANTOU_ID;
}

export type HissFrame = 'idle' | 'blink' | number;
export const HISS_FRAME_COUNT = atlas.count;
export const HISS_FRAME_MS = 1000 / atlas.fps;
export const HISS_DURATION = HISS_FRAME_MS * HISS_FRAME_COUNT;

export function chooseHissClip(previous: number, roll: number): number {
  const skip = previous >= 0 && previous < soundClips.length && soundClips.length > 1;
  const pick = Math.floor(roll * (soundClips.length - Number(skip)));
  return skip && pick >= previous ? pick + 1 : pick;
}

export class YuantouMotion {
  private start = -Infinity;
  private nextAllowedAt = 0;
  private soundPending = false;
  private sound = -1;
  private anchorX: number | null = null;
  private anchorY = 0;
  private lastX = 0;
  private lastY = 0;
  private lastMoveAt = 0;
  private ux = 0;
  private uy = 0;
  private peak = 0;

  resetStroke(): void {
    this.anchorX = null;
    this.peak = 0;
  }

  cancel(): void {
    this.resetStroke();
    this.start = -Infinity;
    this.nextAllowedAt = 0;
    this.soundPending = false;
  }

  isPlaying(now: number): boolean {
    return now >= this.start && now - this.start < HISS_DURATION;
  }

  wakeHiss(now: number): boolean {
    if (now < this.nextAllowedAt) return false;
    this.startHiss(now);
    return true;
  }

  private startHiss(now: number): void {
    this.start = now;
    this.nextAllowedAt = now + HISS_DURATION + 550;
    this.sound = chooseHissClip(this.sound, Math.random());
    this.soundPending = true;
    this.resetStroke();
  }

  stroke(x: number, y: number, now: number, allowed: boolean): boolean {
    if (!allowed || now < this.nextAllowedAt) {
      this.resetStroke();
      return false;
    }
    if (this.anchorX === null || now - this.lastMoveAt > 500 ||
        Math.hypot(x - this.lastX, y - this.lastY) > 65) {
      this.anchorX = this.lastX = x;
      this.anchorY = this.lastY = y;
      this.lastMoveAt = now;
      this.peak = 0;
      return false;
    }
    if (Math.hypot(x - this.lastX, y - this.lastY) < 1) return false;
    this.lastX = x;
    this.lastY = y;
    this.lastMoveAt = now;
    const dx = x - this.anchorX;
    const dy = y - this.anchorY;
    if (this.peak === 0) {
      const travel = Math.hypot(dx, dy);
      if (travel >= 11) {
        this.ux = dx / travel;
        this.uy = dy / travel;
        this.peak = travel;
      }
      return false;
    }
    const along = dx * this.ux + dy * this.uy;
    this.peak = Math.max(this.peak, along);
    if (this.peak - along < 8) return false;
    this.startHiss(now);
    return true;
  }

  frame(now: number, closed: boolean): HissFrame {
    if (closed) return 'blink';
    if (this.isPlaying(now)) {
      return Math.min(HISS_FRAME_COUNT - 1, Math.floor((now - this.start) / HISS_FRAME_MS));
    }
    return 'idle';
  }

  takeSound(now: number): number | null {
    if (!this.soundPending || this.sound < 0) return null;
    const age = now - this.start;
    const cue = soundClips[this.sound].cueMs;
    if (age < cue) return null;
    this.soundPending = false;
    return age <= cue + 180 ? this.sound : null;
  }
}
