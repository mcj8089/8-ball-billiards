/* ============================================================
 * 场景背景：AI 生成的台球会所照片级场景 + 动态灯光氛围
 * ============================================================ */
import { art } from './textures.js';

export const background = {
  t: 0,

  /** 每帧绘制（画布坐标 1280x720） */
  draw(ctx, W, H, dt, menuMode) {
    this.t += dt;
    const img = this.images(menuMode);
    if (img) {
      // cover 绘制
      const s = Math.max(W / img.width, H / img.height);
      const w = img.width * s, h = img.height * s;
      ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
    } else {
      // 降级：程序化会所氛围
      const g = ctx.createRadialGradient(W / 2, H * 0.32, 60, W / 2, H * 0.4, W * 0.75);
      g.addColorStop(0, '#27424a');
      g.addColorStop(0.55, '#132630');
      g.addColorStop(1, '#080f14');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    // 顶部吊灯光晕（呼吸感）
    const glow = 0.10 + Math.sin(this.t * 0.7) * 0.035;
    const lg = ctx.createRadialGradient(W / 2, 60, 10, W / 2, 60, W * 0.55);
    lg.addColorStop(0, `rgba(255,225,160,${glow + 0.10})`);
    lg.addColorStop(1, 'rgba(255,225,160,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, W, H);
    // 全局暗角
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  },

  images(menuMode) {
    if (menuMode) return art.images.bgMenu || art.images.bgGame;
    return art.images.bgGame || art.images.bgMenu;
  },
};
