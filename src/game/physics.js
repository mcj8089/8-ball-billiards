/* ============================================================
 * 台球物理：圆体碰撞 / 库边反弹 / 袋口捕获 / 袋口护木 / 摩擦衰减
 * 坐标系：呢面坐标（0,0 = 呢面左上角，宽 clothW 高 clothH）
 * ============================================================ */
import { clamp } from '../core/utils.js';

const T = window.BP_CONFIG.table;
const P = window.BP_CONFIG.physics;

/** 袋口（呢面坐标）：四角 + 上下中点 */
export const POCKETS = [
  { x: -2, y: -2 }, { x: T.clothW / 2, y: -4 }, { x: T.clothW + 2, y: -2 },
  { x: -2, y: T.clothH + 2 }, { x: T.clothW / 2, y: T.clothH + 4 }, { x: T.clothW + 2, y: T.clothH + 2 },
];

/** 袋口护木（小圆碰撞体，挡住不进袋的贴库球） */
function buildJaws() {
  const jaws = [];
  const m = T.mouth;
  for (const p of POCKETS) {
    const isSide = (p.y < 0 || p.y > T.clothH) && Math.abs(p.x - T.clothW / 2) < 1;
    if (isSide) {
      jaws.push({ x: p.x - m, y: p.y < 0 ? 0 : T.clothH, r: T.jawR });
      jaws.push({ x: p.x + m, y: p.y < 0 ? 0 : T.clothH, r: T.jawR });
    } else {
      jaws.push({ x: p.x < 0 ? m : T.clothW - m, y: p.y < 0 ? 0 : T.clothH, r: T.jawR });
      jaws.push({ x: p.x < 0 ? 0 : T.clothW, y: p.y < 0 ? m : T.clothH - m, r: T.jawR });
    }
  }
  return jaws;
}
export const JAWS = buildJaws();

export class Ball {
  constructor(num, x, y) {
    this.num = num;         // 0 = 白球
    this.x = x; this.y = y;
    this.vx = 0; this.vy = 0;
    this.potted = false;    // 已进袋
    this.potT = 0;          // 进袋动画计时
    this.potPocket = null;
    this.railHit = false;   // 本杆是否碰库
  }

  get speed() { return Math.sqrt(this.vx * this.vx + this.vy * this.vy); }
  get moving() { return !this.potted && this.speed > P.stopSpeed; }
}

/** 摆球：三角阵（1 号在顶，8 号居中，底角一全色一花色），白球在开球点 */
export function rackBalls() {
  const r = T.ballR, W = T.clothW, H = T.clothH;
  const balls = [new Ball(0, W * 0.25, H / 2)];
  // 生成花色顺序
  const solids = [2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5);
  const stripes = [9, 10, 11, 12, 13, 14, 15].sort(() => Math.random() - 0.5);
  const others = solids.concat(stripes).sort(() => Math.random() - 0.5);

  const order = [];
  const gap = r * 2 + 0.6;
  const dx = gap * Math.sqrt(3) / 2;
  const ax = W * 0.72, ay = H / 2;
  let k = 0;
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      let num;
      if (row === 0 && i === 0) num = 1;                       // 顶点
      else if (row === 2 && i === 1) num = 8;                  // 第三排中央
      else num = others[k++ % others.length];
      order.push({ num, x: ax + row * dx, y: ay + (i - row / 2) * gap });
    }
  }
  // 底排两角：一全色一花色
  const back = order.filter((p) => Math.abs(p.x - (ax + 4 * dx)) < 0.1);
  const c0 = back[0], c1 = back[back.length - 1];
  if (c0.num > 8 && c1.num < 8) { /* 已满足 */ }
  else if (c0.num < 8 && c1.num > 8) { /* 已满足 */ }
  else {
    const swap = others.findIndex((n) => (c0.num > 8 ? n < 8 : n > 8));
    if (swap >= 0) {
      const tmp = c1.num;
      c1.num = others[swap];
      // 把被换的号放回 c1 原位置对应 others 槽
      const idx = order.findIndex((p) => p !== c0 && p !== c1 && p.num === others[swap]);
      if (idx >= 0) order[idx].num = tmp;
    }
  }
  for (const p of order) balls.push(new Ball(p.num, p.x, p.y));
  return balls;
}

export class Physics {
  /**
   * hooks: {
   *   onBallHit(a, b, impact),   // 球间碰撞（impact=相对速度）
   *   onCushion(ball, impact),   // 球碰库
   *   onPocket(ball, pocketIdx), // 球进袋
   * }
   */
  constructor(hooks = {}) {
    this.hooks = hooks;
    this.balls = [];
    this._firstHitDone = false;
  }

  setBalls(balls) {
    this.balls = balls;
    this._firstHitDone = false;
  }

  get cue() { return this.balls[0]; }

  /** 本杆是否已有球接触（供规则判定） */
  get firstHitDone() { return this._firstHitDone; }

  step(frameDt) {
    const n = P.substeps;
    const dt = frameDt / n;
    for (let i = 0; i < n; i++) this._sub(dt);
  }

  _sub(dt) {
    const balls = this.balls;
    for (const b of balls) {
      if (b.potted) { b.potT += dt; continue; }
      if (b.speed <= 0) continue;
      // 摩擦衰减（指数 + 恒定滚动摩擦，收尾干脆）
      const f = Math.exp(-P.damp * dt);
      let vx = b.vx * f, vy = b.vy * f;
      const sp = Math.sqrt(vx * vx + vy * vy);
      if (sp > 0) {
        const ns = Math.max(0, sp - P.decel * dt);
        const k = ns / sp;
        vx *= k; vy *= k;
      }
      if (Math.sqrt(vx * vx + vy * vy) < P.stopSpeed) { b.vx = 0; b.vy = 0; continue; }
      b.vx = vx; b.vy = vy;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      this._railsAndPockets(b);
    }
    // 球间碰撞
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.potted) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.potted) continue;
        this._collide(a, b);
      }
    }
    // 袋口护木
    for (const b of balls) {
      if (b.potted) continue;
      for (const jw of JAWS) this._jawCollide(b, jw);
    }
  }

  _collide(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d2 = dx * dx + dy * dy;
    const rr = T.ballR * 2;
    if (d2 >= rr * rr || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d, ny = dy / d;
    // 位置分离
    const overlap = (rr - d) / 2;
    a.x -= nx * overlap; a.y -= ny * overlap;
    b.x += nx * overlap; b.y += ny * overlap;
    // 冲量（等质量弹性）
    const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    const rel = rvx * nx + rvy * ny;
    if (rel > 0) return;   // 正在分离
    const e = P.ballE;
    const imp = -(1 + e) * rel / 2;
    a.vx -= imp * nx; a.vy -= imp * ny;
    b.vx += imp * nx; b.vy += imp * ny;
    if (!this._firstHitDone) {
      this._firstHitDone = true;
      a._firstContact = b.num;   // 白球首触记录
    }
    if (this.hooks.onBallHit) this.hooks.onBallHit(a, b, Math.abs(rel));
  }

  _jawCollide(b, jw) {
    const dx = b.x - jw.x, dy = b.y - jw.y;
    const rr = T.ballR + jw.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr || d2 === 0) return;
    const d = Math.sqrt(d2);
    const nx = dx / d, ny = dy / d;
    b.x = jw.x + nx * rr;
    b.y = jw.y + ny * rr;
    const rel = b.vx * nx + b.vy * ny;
    if (rel < 0) {
      b.vx -= (1 + 0.7) * rel * nx;
      b.vy -= (1 + 0.7) * rel * ny;
      if (this.hooks.onCushion) this.hooks.onCushion(b, Math.abs(rel));
    }
  }

  _railsAndPockets(b) {
    const r = T.ballR, W = T.clothW, H = T.clothH;

    // 袋口捕获
    for (let pi = 0; pi < POCKETS.length; pi++) {
      const p = POCKETS[pi];
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < T.pocketR * T.pocketR) {
        b.potted = true;
        b.potT = 0;
        b.potPocket = pi;
        b.vx = 0; b.vy = 0;
        b._sinkFrom = { x: b.x, y: b.y };
        if (this.hooks.onPocket) this.hooks.onPocket(b, pi);
        return;
      }
    }

    // 距最近袋口太近时不做库边反弹（让球滑入袋口）
    let nearPocket = false;
    for (const p of POCKETS) {
      const dx = b.x - p.x, dy = b.y - p.y;
      if (dx * dx + dy * dy < (T.mouth + r) * (T.mouth + r)) { nearPocket = true; break; }
    }
    if (nearPocket) {
      // 防逃逸硬边界
      if (b.x < -T.pocketR || b.x > W + T.pocketR || b.y < -T.pocketR || b.y > H + T.pocketR) {
        b.potted = true; b.potT = 0; b.potPocket = this._nearestPocket(b);
        b.vx = 0; b.vy = 0;
        b._sinkFrom = { x: b.x, y: b.y };
        if (this.hooks.onPocket) this.hooks.onPocket(b, b.potPocket);
      }
      return;
    }

    const kick = this._sideSpinKick(b);
    if (b.x < r) {
      b.x = r;
      if (b.vx < 0) {
        if (this.hooks.onCushion) this.hooks.onCushion(b, Math.abs(b.vx));
        b.vx = -b.vx * P.cushionE;
        b.vy += kick;
        b.railHit = true;
      }
    } else if (b.x > W - r) {
      b.x = W - r;
      if (b.vx > 0) {
        if (this.hooks.onCushion) this.hooks.onCushion(b, Math.abs(b.vx));
        b.vx = -b.vx * P.cushionE;
        b.vy += kick;
        b.railHit = true;
      }
    }
    if (b.y < r) {
      b.y = r;
      if (b.vy < 0) {
        if (this.hooks.onCushion) this.hooks.onCushion(b, Math.abs(b.vy));
        b.vy = -b.vy * P.cushionE;
        b.vx -= kick;
        b.railHit = true;
      }
    } else if (b.y > H - r) {
      b.y = H - r;
      if (b.vy > 0) {
        if (this.hooks.onCushion) this.hooks.onCushion(b, Math.abs(b.vy));
        b.vy = -b.vy * P.cushionE;
        b.vx -= kick;
        b.railHit = true;
      }
    }
  }

  /** 侧旋在碰库时产生的切向速度增量 */
  _sideSpinKick(b) {
    if (b.num !== 0 || !b.spinX) return 0;
    const sp = b.speed;
    return clamp(b.spinX * sp * P.cushionSpin * 0.25, -160, 160);
  }

  _nearestPocket(b) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < POCKETS.length; i++) {
      const dx = b.x - POCKETS[i].x, dy = b.y - POCKETS[i].y;
      const d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  anyMoving() {
    for (const b of this.balls) {
      if (b.potted) { if (b.potT < 0.35) return true; continue; }
      if (b.speed > P.stopSpeed) return true;
    }
    return false;
  }

  /** 瞄准射线检测：返回 {t, ball|wall, point} —— 白球中心沿 dir 的首个接触 */
  castCue(cue, dirX, dirY, exclude = -1) {
    const r = T.ballR;
    let bestT = Infinity, hitBall = null;
    for (const b of this.balls) {
      if (b.potted || b.num === 0) continue;
      const ox = b.x - cue.x, oy = b.y - cue.y;
      const proj = ox * dirX + oy * dirY;
      if (proj <= 0) continue;
      const perp2 = ox * ox + oy * oy - proj * proj;
      const rr = r * 2;
      if (perp2 > rr * rr) continue;
      const t = proj - Math.sqrt(rr * rr - perp2);
      if (t < bestT) { bestT = t; hitBall = b; }
    }
    // 库边
    let wallT = Infinity;
    if (dirX < 0) wallT = Math.min(wallT, (r - cue.x) / dirX);
    if (dirX > 0) wallT = Math.min(wallT, (T.clothW - r - cue.x) / dirX);
    if (dirY < 0) wallT = Math.min(wallT, (r - cue.y) / dirY);
    if (dirY > 0) wallT = Math.min(wallT, (T.clothH - r - cue.y) / dirY);
    if (hitBall && bestT <= wallT) {
      return { t: bestT, ball: hitBall, x: cue.x + dirX * bestT, y: cue.y + dirY * bestT };
    }
    return { t: Math.max(0, wallT), ball: null, x: cue.x + dirX * wallT, y: cue.y + dirY * wallT };
  }
}
