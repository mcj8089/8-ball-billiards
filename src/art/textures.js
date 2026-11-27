/* ============================================================
 * 美术资源：球体贴图 / 台面预渲染 / 球杆绘制 / 场景图加载
 * 球与球杆为程序化重绘（径向渐变 + 高光 + 材质分层），
 * 场景背景 / 头像 / 标志为 AI 生成图片（assets/images）。
 * ============================================================ */
import { roundRect, clamp } from '../core/utils.js';

const T = window.BP_CONFIG.table;

/* ---- 标准台球配色（全色 1-7 / 8 号 / 花色 9-15） ---- */
const COLORS = {
  1: '#ffb61e', 2: '#1857c4', 3: '#d92b2b', 4: '#6b2fb3',
  5: '#ef7d19', 6: '#1d9e4c', 7: '#8f2f26', 8: '#171b20',
  9: '#ffb61e', 10: '#1857c4', 11: '#d92b2b', 12: '#6b2fb3',
  13: '#ef7d19', 14: '#1d9e4c', 15: '#8f2f26',
};

export const art = {
  images: {},          // 加载完成的场景图
  tableSprite: null,   // 预渲染整桌
  balls: {},           // 球体贴图缓存
  originX: 0,          // 呢面原点在画布上的位置
  originY: 0,
  _feltPattern: null,
  _woodPattern: null,

  /* ---------------- 图片加载（缺失时优雅降级） ---------------- */
  loadImage(key, url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { this.images[key] = img; resolve(); };
      img.onerror = () => resolve();   // 缺图不阻塞
      img.src = url;
    });
  },

  async loadAll() {
    const jobs = [
      this.loadImage('bgGame', 'assets/images/bg-game.jpg'),
      this.loadImage('bgMenu', 'assets/images/bg-menu.jpg'),
      this.loadImage('logo', 'assets/images/logo-emblem.jpg'),
      this.loadImage('av_player', 'assets/images/avatar-player.jpg'),
      this.loadImage('av_woody', 'assets/images/bot-woody.jpg'),
      this.loadImage('av_chalky', 'assets/images/bot-chalky.jpg'),
      this.loadImage('av_vega', 'assets/images/bot-vega.jpg'),
      this.loadImage('av_titan', 'assets/images/bot-titan.jpg'),
    ];
    await Promise.all(jobs);
    this.buildPatterns();
    this.buildTable();
    for (let n = 0; n <= 15; n++) this.balls[n] = this.makeBall(n);
  },

  avatar(key) { return this.images[key] || null; },

  /* ---------------- 程序化纹理 ---------------- */
  buildPatterns() {
    // 呢面：底色 + 细密噪声 + 纤维丝（2x2 tile 后铺）
    const f = document.createElement('canvas');
    f.width = 256; f.height = 256;
    const fx = f.getContext('2d');
    fx.fillStyle = '#0e6b78';
    fx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5200; i++) {
      const x = Math.random() * 256, y = Math.random() * 256;
      const v = Math.random();
      fx.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.030)' : 'rgba(0,20,25,0.045)';
      fx.fillRect(x, y, 1.3, 1.3);
    }
    // 短纤维划痕
    fx.strokeStyle = 'rgba(255,255,255,0.016)';
    fx.lineWidth = 1;
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * 256, y = Math.random() * 256;
      fx.beginPath(); fx.moveTo(x, y);
      fx.lineTo(x + (Math.random() - 0.5) * 7, y + (Math.random() - 0.5) * 7);
      fx.stroke();
    }
    this._feltPattern = f;

    // 胡桃木：底色 + 纵向纹理条 + 年轮弧
    const w = document.createElement('canvas');
    w.width = 512; w.height = 512;
    const wx = w.getContext('2d');
    const wg = wx.createLinearGradient(0, 0, 0, 512);
    wg.addColorStop(0, '#7a4526'); wg.addColorStop(0.5, '#8a5230'); wg.addColorStop(1, '#6d3c20');
    wx.fillStyle = wg;
    wx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 190; i++) {
      const y = Math.random() * 512;
      wx.strokeStyle = `rgba(${Math.random() > 0.5 ? '40,20,8' : '190,130,80'},${0.05 + Math.random() * 0.10})`;
      wx.lineWidth = 0.7 + Math.random() * 2.4;
      wx.beginPath();
      wx.moveTo(0, y);
      for (let x = 0; x <= 512; x += 32) {
        wx.lineTo(x, y + Math.sin(x * 0.02 + i) * 3 + Math.sin(x * 0.005 + i * 2) * 5);
      }
      wx.stroke();
    }
    this._woodPattern = w;
  },

  /* ---------------- 台面预渲染 ---------------- */
  buildTable() {
    const rail = T.rail, frame = T.frame;
    const outW = T.clothW + 2 * (rail + frame);
    const outH = T.clothH + 2 * (rail + frame);
    const cv = document.createElement('canvas');
    cv.width = outW + 40; cv.height = outH + 40;
    const x = cv.getContext('2d');
    const ox = 20, oy = 20;   // 外框在 sprite 内的偏移

    // 投影
    x.save();
    x.shadowColor = 'rgba(0,0,0,0.65)';
    x.shadowBlur = 30;
    x.shadowOffsetY = 14;
    x.fillStyle = '#241307';
    roundRect(x, ox, oy, outW, outH, 30);
    x.fill();
    x.restore();

    // 外框（木纹 + 高光斜面）
    const wood = x.createPattern(this._woodPattern, 'repeat');
    roundRect(x, ox, oy, outW, outH, 30);
    x.fillStyle = wood;
    x.fill();
    const gloss = x.createLinearGradient(ox, oy, ox, oy + outH);
    gloss.addColorStop(0, 'rgba(255,230,190,0.30)');
    gloss.addColorStop(0.18, 'rgba(255,230,190,0.06)');
    gloss.addColorStop(0.82, 'rgba(0,0,0,0.10)');
    gloss.addColorStop(1, 'rgba(0,0,0,0.34)');
    roundRect(x, ox, oy, outW, outH, 30);
    x.fillStyle = gloss;
    x.fill();
    x.strokeStyle = 'rgba(30,14,4,0.9)';
    x.lineWidth = 2;
    roundRect(x, ox + 1, oy + 1, outW - 2, outH - 2, 29);
    x.stroke();
    x.strokeStyle = 'rgba(255,220,170,0.20)';
    x.lineWidth = 1.4;
    roundRect(x, ox + 2.5, oy + 2.5, outW - 5, outH - 5, 27);
    x.stroke();

    // 库边（深色木圈，带斜面）
    const railX = ox + frame, railY = oy + frame;
    const railW = outW - 2 * frame, railH = outH - 2 * frame;
    roundRect(x, railX, railY, railW, railH, 18);
    const railGrad = x.createLinearGradient(railX, railY, railX, railY + railH);
    railGrad.addColorStop(0, '#5d3319'); railGrad.addColorStop(0.5, '#4a2812'); railGrad.addColorStop(1, '#3a1e0d');
    x.fillStyle = railGrad;
    x.fill();
    x.strokeStyle = 'rgba(255,205,150,0.13)';
    x.lineWidth = 1.6;
    roundRect(x, railX + 1, railY + 1, railW - 2, railH - 2, 17);
    x.stroke();

    // 呢面（带噪声图案 + 中央亮、边缘暗的打光）
    const cx = railX + rail, cy = railY + rail;
    this.originX = 0; this.originY = 0; // 相对信息由 engine 换算
    const feltPat = x.createPattern(this._feltPattern, 'repeat');
    x.fillStyle = feltPat;
    x.fillRect(cx, cy, T.clothW, T.clothH);
    const lamp = x.createRadialGradient(cx + T.clothW / 2, cy + T.clothH / 2, 40, cx + T.clothW / 2, cy + T.clothH / 2, T.clothW * 0.62);
    lamp.addColorStop(0, 'rgba(180,255,240,0.16)');
    lamp.addColorStop(0.55, 'rgba(120,220,210,0.05)');
    lamp.addColorStop(1, 'rgba(0,10,20,0.42)');
    x.fillStyle = lamp;
    x.fillRect(cx, cy, T.clothW, T.clothH);

    // 开球线 + 脚点
    x.strokeStyle = 'rgba(255,255,255,0.13)';
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(cx + T.clothW * 0.25, cy);
    x.lineTo(cx + T.clothW * 0.25, cy + T.clothH);
    x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.20)';
    x.beginPath();
    x.arc(cx + T.clothW * 0.75, cy + T.clothH / 2, 3, 0, Math.PI * 2);
    x.fill();

    // 呢面内阴影（库边压出的暗边）
    const inset = x.createLinearGradient(cx, cy, cx, cy + T.clothH);
    void inset;
    const sh = 14;
    const shades = [
      [cx, cy, T.clothW, sh, 0, 1],            // 上
      [cx, cy + T.clothH - sh, T.clothW, sh, 0, -1], // 下
      [cx, cy, sh, T.clothH, 1, 0],            // 左
      [cx + T.clothW - sh, cy, sh, T.clothH, -1, 0], // 右
    ];
    for (const [sx, sy, sw, shh, nx, ny] of shades) {
      const g = x.createLinearGradient(sx + (nx < 0 ? sw : 0), sy + (ny < 0 ? shh : 0), sx + (nx > 0 ? sw : 0), sy + (ny > 0 ? shh : 0));
      g.addColorStop(0, 'rgba(0,8,12,0.35)');
      g.addColorStop(1, 'rgba(0,8,12,0)');
      x.fillStyle = g;
      x.fillRect(sx, sy, sw, shh);
    }

    // 袋口（6 个：四角 + 长边中点）
    const pockets = this.pocketList(cx, cy);
    for (const p of pockets) {
      // 皮革口环
      x.beginPath();
      x.arc(p.x, p.y, T.pocketR + 7, 0, Math.PI * 2);
      const ring = x.createRadialGradient(p.x - 4, p.y - 5, 4, p.x, p.y, T.pocketR + 7);
      ring.addColorStop(0, '#5c4029');
      ring.addColorStop(0.7, '#33200f');
      ring.addColorStop(1, '#180d05');
      x.fillStyle = ring;
      x.fill();
      // 袋口黑洞
      x.beginPath();
      x.arc(p.x, p.y, T.pocketR, 0, Math.PI * 2);
      const hole = x.createRadialGradient(p.x, p.y - 3, 3, p.x, p.y, T.pocketR);
      hole.addColorStop(0, '#000');
      hole.addColorStop(0.75, '#050505');
      hole.addColorStop(1, '#101010');
      x.fillStyle = hole;
      x.fill();
      // 金属护口高光
      x.beginPath();
      x.arc(p.x, p.y, T.pocketR + 3.5, Math.PI * 0.9, Math.PI * 1.9);
      x.strokeStyle = 'rgba(255,225,170,0.28)';
      x.lineWidth = 2.2;
      x.stroke();
    }

    // 库边菱形镶嵌（珍珠点）
    x.fillStyle = 'rgba(245,238,220,0.85)';
    const diamond = (dx, dy) => {
      x.save();
      x.translate(dx, dy);
      x.rotate(Math.PI / 4);
      x.shadowColor = 'rgba(255,255,255,0.5)';
      x.shadowBlur = 2;
      x.fillRect(-3.2, -3.2, 6.4, 6.4);
      x.restore();
    };
    for (const fr of [1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8]) {
      diamond(railX + frame + rail + T.clothW * fr, railY + rail * 0.5);
      diamond(railX + frame + rail + T.clothW * fr, railY + rail + rail + T.clothH - rail * 0.5);
    }
    for (const fr of [1 / 4, 2 / 4, 3 / 4]) {
      diamond(railX + rail * 0.5, railY + rail + T.clothH * fr);
      diamond(railX + frame + rail + rail + T.clothW - rail * 0.5, railY + rail + T.clothH * fr);
    }

    this.tableSprite = cv;
    this.tableOx = 0;  // sprite 内呢面原点（engine 绘制时再叠加画布偏移）
    this.tableOy = 0;
    this.innerOx = cx; this.innerOy = cy; // 呢面原点在 sprite 内坐标
  },

  /** 袋口中心（呢面坐标系）：四角 + 上下中点 */
  pocketList(cx = 0, cy = 0) {
    const W = T.clothW, H = T.clothH, e = 2;
    return [
      { x: cx - e, y: cy - e },
      { x: cx + W / 2, y: cy - e - 3 },
      { x: cx + W + e, y: cy - e },
      { x: cx - e, y: cy + H + e },
      { x: cx + W / 2, y: cy + H + e + 3 },
      { x: cx + W + e, y: cy + H + e },
    ];
  },

  /* ---------------- 球体贴图（程序化重绘，64px） ---------------- */
  makeBall(num) {
    const R = T.ballR;
    const S = 4;                       // 超采样倍率
    const cv = document.createElement('canvas');
    cv.width = cv.height = R * 2 * S + 8;
    const x = cv.getContext('2d');
    const c = cv.width / 2, r = R * S;
    const isStripe = num >= 9;
    const base = num === 0 ? '#f7f3ea' : (num === 8 ? '#1a1e24' : COLORS[num]);

    x.save();
    x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.clip();

    // 底色
    x.fillStyle = '#f7f3ea';
    x.fillRect(0, 0, cv.width, cv.height);
    if (num !== 0) {
      if (isStripe) {
        // 花色：白色球体 + 中部色带
        const band = x.createLinearGradient(0, c - r * 0.62, 0, c + r * 0.62);
        band.addColorStop(0, shade(base, -18));
        band.addColorStop(0.25, base);
        band.addColorStop(0.8, base);
        band.addColorStop(1, shade(base, -30));
        x.fillStyle = band;
        x.fillRect(0, c - r * 0.62, cv.width, r * 1.24);
        // 色带两端圆弧收口
        x.fillStyle = band;
        x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.fill();
        // 再覆盖上下白帽
        const capTop = x.createLinearGradient(0, c - r, 0, c - r * 0.5);
        capTop.addColorStop(0, '#ffffff'); capTop.addColorStop(1, '#efe9dc');
        x.fillStyle = capTop;
        x.fillRect(0, 0, cv.width, c - r * 0.60);
        const capBot = x.createLinearGradient(0, c + r * 0.5, 0, c + r);
        capBot.addColorStop(0, '#d8d2c4'); capBot.addColorStop(1, '#efe9dc');
        x.fillStyle = capBot;
        x.fillRect(0, c + r * 0.60, cv.width, c + r);
      } else {
        const bg = x.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.15, c, c, r * 1.15);
        bg.addColorStop(0, shade(base, 26));
        bg.addColorStop(0.55, base);
        bg.addColorStop(1, shade(base, -34));
        x.fillStyle = bg;
        x.fillRect(0, 0, cv.width, cv.height);
      }
    }
    // 白球的暖白渐变
    if (num === 0) {
      const bg = x.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r * 1.15);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.6, '#f3eee2');
      bg.addColorStop(1, '#cfc7b4');
      x.fillStyle = bg;
      x.fillRect(0, 0, cv.width, cv.height);
      // 自旋标记红点
      x.fillStyle = 'rgba(200,40,40,0.85)';
      x.beginPath(); x.arc(c + r * 0.34, c + r * 0.1, r * 0.09, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.arc(c - r * 0.28, c - r * 0.3, r * 0.07, 0, Math.PI * 2); x.fill();
    }

    // 号码盘
    if (num > 0) {
      x.beginPath();
      x.arc(c, c, r * 0.42, 0, Math.PI * 2);
      const dg = x.createRadialGradient(c - r * 0.1, c - r * 0.12, r * 0.05, c, c, r * 0.45);
      dg.addColorStop(0, '#ffffff');
      dg.addColorStop(1, '#e4ddcd');
      x.fillStyle = dg;
      x.fill();
      x.fillStyle = '#15181c';
      x.font = `900 ${Math.round(r * 0.52)}px Arial, sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(String(num), c, c + r * 0.04);
    }

    // 光影：顶部高光 + 底部环境反射 + 边缘暗
    const hl = x.createRadialGradient(c - r * 0.42, c - r * 0.48, 1, c - r * 0.42, c - r * 0.48, r * 0.62);
    hl.addColorStop(0, 'rgba(255,255,255,0.95)');
    hl.addColorStop(0.25, 'rgba(255,255,255,0.45)');
    hl.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = hl;
    x.fillRect(0, 0, cv.width, cv.height);
    const rim = x.createRadialGradient(c, c + r * 0.25, r * 0.4, c, c, r);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(0.85, 'rgba(0,0,0,0.12)');
    rim.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = rim;
    x.fillRect(0, 0, cv.width, cv.height);
    const refl = x.createLinearGradient(0, c + r * 0.55, 0, c + r);
    refl.addColorStop(0, 'rgba(140,200,190,0)');
    refl.addColorStop(1, 'rgba(150,210,200,0.22)');
    x.fillStyle = refl;
    x.fillRect(0, c + r * 0.55, cv.width, r * 0.45);
    x.restore();

    // 外缘极细描边（增强轮廓）
    x.strokeStyle = 'rgba(0,0,0,0.25)';
    x.lineWidth = 1 * S / 2;
    x.beginPath(); x.arc(c, c, r - 0.5, 0, Math.PI * 2); x.stroke();

    return cv;
  },

  /** 绘制球（含投影） */
  drawBall(ctx, num, sx, sy, scale = 1) {
    const r = T.ballR * scale;
    const spr = this.balls[num];
    // 投影
    ctx.beginPath();
    ctx.ellipse(sx + r * 0.18, sy + r * 0.42, r * 1.02, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,10,14,0.35)';
    ctx.fill();
    if (spr) ctx.drawImage(spr, sx - r - 1, sy - r - 1, r * 2 + 2, r * 2 + 2);
  },

  /* ---------------- 球杆 ---------------- */
  /**
   * ctx: 已处于画布坐标；cueSx/cueSy: 白球屏幕坐标；angle: 出杆方向
   * pull: 蓄力后拉像素；alpha 透明度（AI 出杆时淡入）
   */
  drawCueStick(ctx, cueSx, cueSy, angle, pull, alpha = 1) {
    const len = 440, gap = T.ballR + 5 + pull;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cueSx, cueSy);
    ctx.rotate(angle);
    // 杆影
    ctx.save();
    ctx.translate(6, 10);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineCap = 'round';
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(-gap - len * 0.1, 0); ctx.lineTo(-gap - len, 0); ctx.stroke();
    ctx.restore();

    ctx.lineCap = 'round';
    // 前节（浅枫木）
    const shaft = ctx.createLinearGradient(0, -4, 0, 4);
    shaft.addColorStop(0, '#f0d3a6');
    shaft.addColorStop(0.5, '#d9b47e');
    shaft.addColorStop(1, '#a97e4c');
    ctx.strokeStyle = shaft;
    ctx.lineWidth = 6.4;
    ctx.beginPath(); ctx.moveTo(-gap, 0); ctx.lineTo(-gap - len * 0.62, 0); ctx.stroke();
    // 后把（深胡桃 + 线握把）
    const butt = ctx.createLinearGradient(0, -5, 0, 5);
    butt.addColorStop(0, '#6e4322');
    butt.addColorStop(0.5, '#54300f');
    butt.addColorStop(1, '#331a06');
    ctx.strokeStyle = butt;
    ctx.lineWidth = 8.6;
    ctx.beginPath(); ctx.moveTo(-gap - len * 0.62, 0); ctx.lineTo(-gap - len, 0); ctx.stroke();
    // 线握把段
    ctx.strokeStyle = 'rgba(30,16,4,0.9)';
    ctx.lineWidth = 9.2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(-gap - len * 0.60, 0); ctx.lineTo(-gap - len * 0.47, 0); ctx.stroke();
    ctx.setLineDash([]);
    // 先角 + 皮头
    ctx.strokeStyle = '#efe9da';
    ctx.lineWidth = 6.2;
    ctx.beginPath(); ctx.moveTo(-gap, 0); ctx.lineTo(-gap + 9, 0); ctx.stroke();
    ctx.strokeStyle = '#3f7fd6';
    ctx.lineWidth = 6.2;
    ctx.beginPath(); ctx.moveTo(-gap - 2.2, 0); ctx.lineTo(-gap + 0.6, 0); ctx.stroke();
    // 杆尾 bumper
    ctx.strokeStyle = '#171310';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(-gap - len - 2, 0); ctx.lineTo(-gap - len - 6, 0); ctx.stroke();
    // 高光
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-gap, -1.8); ctx.lineTo(-gap - len * 0.95, -2.4); ctx.stroke();
    ctx.restore();
  },
};

/* 颜色明暗调整 */
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) + amt, g = ((n >> 8) & 255) + amt, b = (n & 255) + amt;
  r = clamp(r, 0, 255); g = clamp(g, 0, 255); b = clamp(b, 0, 255);
  return `rgb(${r},${g},${b})`;
}
