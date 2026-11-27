/* ============================================================
 * 粒子系统：进袋彩色火花 / 击球巧粉粉尘 / 胜利彩带
 * ============================================================ */
import { rand } from '../core/utils.js';

export const particles = {
  list: [],

  reset() { this.list.length = 0; },

  /** 进袋火花：从袋口喷出 */
  pocketBurst(x, y, color) {
    for (let i = 0; i < 26; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(40, 260);
      this.list.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: rand(0.4, 0.9), t: 0, size: rand(1.6, 4),
        color: i % 3 === 0 ? '#ffffff' : color,
        grav: 420, kind: 'spark',
      });
    }
  },

  /** 击球巧粉粉尘 */
  chalk(x, y, dirX, dirY) {
    for (let i = 0; i < 10; i++) {
      const a = Math.atan2(-dirY, -dirX) + rand(-0.9, 0.9), sp = rand(20, 90);
      this.list.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.25, 0.55), t: 0, size: rand(1, 2.6),
        color: 'rgba(120,190,220,0.8)', grav: 60, kind: 'dust',
      });
    }
  },

  /** 胜利彩带（屏幕坐标） */
  confetti(W) {
    const colors = ['#ffb61e', '#d92b2b', '#1857c4', '#1d9e4c', '#f6f2ea', '#6b2fb3'];
    for (let i = 0; i < 90; i++) {
      this.list.push({
        x: rand(0, W), y: rand(-H0(), 0),
        vx: rand(-40, 40), vy: rand(80, 220),
        life: rand(1.6, 3.0), t: 0, size: rand(3, 7),
        color: colors[i % colors.length],
        grav: 60, kind: 'confetti', rot: rand(0, Math.PI * 2), vr: rand(-4, 4),
      });
    }
  },

  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      if (p.t >= p.life) { L.splice(i, 1); continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') p.rot += p.vr * dt;
    }
  },

  /** 绘制（mode:'world' 呢面坐标 | 'screen' 画布坐标） */
  draw(ctx, toScreenX, toScreenY) {
    for (const p of this.list) {
      const sx = toScreenX(p.x), sy = toScreenY(p.y);
      const a = 1 - p.t / p.life;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.kind === 'confetti') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  },
};

function H0() { return 80; }
