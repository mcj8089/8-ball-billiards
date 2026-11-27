/* ============================================================
 * 开屏加载动画：8 号球滚入袋口 + 环绕球队列推进 + 品牌横幅
 * 与游戏本体同风格（夜色会所 + 荧光台呢 + 黄铜点缀）
 * progress: 0..1
 * ============================================================ */
import { roundRect } from '../core/utils.js';

export function drawSplash(ctx, W, H, time, progress) {
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2 + 8;

  // 背景卡板：深色台面圆角卡
  const bw = W * 0.74, bh = H * 0.66;
  const bx = cx - bw / 2, by = cy - bh / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  const bg = ctx.createLinearGradient(0, by, 0, by + bh);
  bg.addColorStop(0, '#123b44'); bg.addColorStop(1, '#0a242c');
  ctx.fillStyle = bg;
  roundRect(ctx, bx, by, bw, bh, 18);
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(202,166,74,0.65)';
  ctx.lineWidth = 2;
  roundRect(ctx, bx, by, bw, bh, 18);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,235,180,0.12)';
  ctx.lineWidth = 1;
  roundRect(ctx, bx + 4, by + 4, bw - 8, bh - 8, 14);
  ctx.stroke();

  // 台面中线
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx, by + bh * 0.16);
  ctx.lineTo(cx, by + bh * 0.84);
  ctx.stroke();

  // 中央 8 号球（滚动 + 微弹）
  const bounce = Math.abs(Math.sin(time * 2.2)) * 6;
  drawEightBall(ctx, cx, by + bh * 0.42 - bounce, 30, time * 2.2);

  // 底部袋口队列：已加载进度点亮对应小球
  const count = 16;
  const pad = 12;
  const rowW = bw - pad * 2;
  const step = rowW / count;
  for (let i = 0; i < count; i++) {
    const lit = (i / count) <= progress;
    const px = bx + pad + step * (i + 0.5);
    const py = by + bh * 0.74;
    const rr = 7.5;
    if (i === 8) { drawEightBall(ctx, px, py, rr + 1.5, 0); continue; }
    ctx.beginPath();
    ctx.arc(px, py, rr, 0, Math.PI * 2);
    if (lit) {
      const cols = ['#ffb61e', '#1857c4', '#d92b2b', '#6b2fb3', '#ef7d19', '#1d9e4c', '#8f2f26'];
      ctx.fillStyle = cols[i % 7];
      const g2 = ctx.createRadialGradient(px - 2, py - 2, 1, px, py, rr);
      g2.addColorStop(0, 'rgba(255,255,255,0.75)');
      g2.addColorStop(0.35, 'rgba(255,255,255,0)');
      ctx.fillStyle = cols[i % 7];
      ctx.fill();
      ctx.fillStyle = g2;
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fill();
    }
  }

  // 进度条（黄铜）
  const pbW = bw * 0.72, pbH = 7;
  const pbX = cx - pbW / 2, pbY = by + bh - 16;
  roundRect(ctx, pbX, pbY, pbW, pbH, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  if (progress > 0.01) {
    roundRect(ctx, pbX, pbY, pbW * progress, pbH, 4);
    const pg = ctx.createLinearGradient(pbX, 0, pbX + pbW, 0);
    pg.addColorStop(0, '#caa64a'); pg.addColorStop(1, '#ffe9a8');
    ctx.fillStyle = pg;
    ctx.fill();
  }
}

/** 画一颗带光影与号码的 8 号球 */
export function drawEightBall(ctx, x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.2);
  g.addColorStop(0, '#4a5158');
  g.addColorStop(0.5, '#1a1e24');
  g.addColorStop(1, '#05070a');
  ctx.fillStyle = g;
  ctx.fill();
  // 号码盘
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.46, 0, Math.PI * 2);
  ctx.fillStyle = '#f4efe2';
  ctx.fill();
  ctx.fillStyle = '#15181c';
  ctx.font = `900 ${Math.round(r * 0.58)}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('8', 0, r * 0.04);
  ctx.restore();
  // 高光（不随旋转）
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.44, r * 0.26, r * 0.16, -0.7, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fill();
}
