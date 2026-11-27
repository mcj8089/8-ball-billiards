/* ============================================================
 * 入口：域名锁 → 开屏动画（资产加载进度）→ 音频 → 主菜单 / 比赛
 * ============================================================ */
import { Engine } from './game/engine.js';
import { ui } from './ui/ui.js';
import { sdk } from './sdk/sdk.js';
import { audio } from './core/audio.js';
import { storage } from './core/storage.js';
import { drawSplash, drawEightBall } from './art/splash.js';
import { art } from './art/textures.js';

const CFG = window.BP_CONFIG;
const canvas = document.getElementById('game-canvas');
const stage = document.getElementById('stage');
const splashCv = document.getElementById('splash-canvas');
const splashCtx = splashCv.getContext('2d');

/* ---------- 尺寸适配（固定 16:9 横屏，等比缩放居中） ---------- */
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const s = Math.min(vw / CFG.designWidth, vh / CFG.designHeight);
  const w = Math.floor(CFG.designWidth * s), h = Math.floor(CFG.designHeight * s);
  stage.style.width = w + 'px';
  stage.style.height = h + 'px';
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  if (engine) engine.scale = s;
}
window.addEventListener('resize', resize);

/* ---------- 引擎 & UI ---------- */
const engine = new Engine(canvas, {
  onGameOver: (w, r) => ui.onGameOver(w, r),
  onFoul: (k) => ui.onFoul(k),
  onTurn: (t) => ui.onTurn(t),
  onTutorial: (s) => ui.onTutorial(s),
  onShotFired: () => ui.onShotFired(),
  onPower: (v) => ui.onPower(v),
});
window.__BP = { engine, ui, art };   // QA 调试句柄

/* ---------- 启动：域名锁 → 资产 → 菜单 ---------- */
let booted = false;

async function boot() {
  const ok = await sdk.boot();
  if (!ok) return;   // 域名锁拦截：遮罩 + 跳转
  storage.load();
  audio.init();

  // 资产加载（后台推进开屏进度）
  let assetsDone = false;
  const minSplash = 2200;                 // 开屏最短展示时长
  const t0 = performance.now();
  art.loadAll().then(() => { assetsDone = true; });

  // 开屏动画循环
  function splashFrame() {
    const elapsed = performance.now() - t0;
    const loadP = assetsDone ? 1 : Math.min(0.92, elapsed / 4000);
    const ramp = Math.min(1, elapsed / minSplash);
    const progress = Math.min(loadP, ramp);
    drawSplash(splashCtx, splashCv.width, splashCv.height, elapsed / 1000, progress);
    if (!booted && assetsDone && elapsed >= minSplash) {
      booted = true;
      enterMenu();
      return;
    }
    requestAnimationFrame(splashFrame);
  }
  requestAnimationFrame(splashFrame);
}

function enterMenu() {
  document.getElementById('splash').classList.add('hidden');
  document.getElementById('menu').classList.remove('hidden');
  ui.init(engine);
  ui.updateMenu();
  bindAvatars();
  audio.bgm('bgm_menu');
  startLoop();
}

function bindAvatars() {
  const p0 = document.getElementById('pavatar-0');
  const img = art.avatar('av_player');
  if (img) p0.style.backgroundImage = 'url(' + img.src + ')';
  else p0.textContent = '👤';
  // logo 徽标（AI 生成的 8 球标志，缺省用 CSS 球）
  const logo = document.getElementById('logo-emblem');
  const li = art.images.logo;
  if (li) { logo.style.background = 'url(' + li.src + ') center/cover'; logo.textContent = ''; }
  // 结算徽标
  const em = document.getElementById('result-emblem');
  if (li) { em.style.background = 'url(' + li.src + ') center/cover'; em.textContent = ''; }
}

function setPlayerCards() {
  const d0 = document.getElementById('pname-0');
  const d1 = document.getElementById('pname-1');
  if (!engine.players) return;
  d0.textContent = engine.players[0].name;
  d1.textContent = engine.players[1].name;
  const av1 = document.getElementById('pavatar-1');
  const img1 = art.avatar(engine.players[1].avatarKey);
  if (img1) av1.style.backgroundImage = 'url(' + img1.src + ')';
  else av1.textContent = '🤖';
}
// 比赛开始时刷新玩家卡
document.addEventListener('pointerdown', () => setPlayerCards(), true);

/* ---------- 主循环 ---------- */
let lastT = 0;
function loop(t) {
  const dt = Math.min(0.05, (t - lastT) / 1000 || 0.016);
  lastT = t;
  engine.update(dt);
  engine.render();
  ui.refreshHud();
  requestAnimationFrame(loop);
}
function startLoop() {
  lastT = performance.now();
  requestAnimationFrame(loop);
}

resize();
boot();
