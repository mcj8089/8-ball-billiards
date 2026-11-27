/* ============================================================
 * UI 层：开屏 / 主菜单 / 对手选择 / HUD / 暂停 / 胜负结算 /
 * 分享面板 / 玩法说明 / 新手引导。全部 DOM 覆盖在画布之上，
 * 风格统一：夜色会所 + 荧光台呢 + 黄铜镶边。
 * ============================================================ */
import { i18n } from '../core/i18n.js';
import { storage } from '../core/storage.js';
import { audio } from '../core/audio.js';
import { ads } from '../core/ads.js';
import { analytics } from '../core/analytics.js';
import { sdk, PLATFORMS } from '../sdk/sdk.js';
import { art } from '../art/textures.js';

const CFG = window.BP_CONFIG;
const $ = (id) => document.getElementById(id);

function show(id) { $(id).classList.remove('hidden'); }
function hide(id) { $(id).classList.add('hidden'); }

/* 小球圆点（HUD 分组进度） */
function miniBall(num) {
  const COLORS = { 1: '#ffb61e', 2: '#1857c4', 3: '#d92b2b', 4: '#6b2fb3', 5: '#ef7d19', 6: '#1d9e4c', 7: '#8f2f26' };
  const isStripe = num >= 9;
  const c = COLORS[isStripe ? num - 8 : num] || '#666';
  if (isStripe) return `<span class="mini-ball stripe" style="--c:${c}"><i>${num}</i></span>`;
  return `<span class="mini-ball solid" style="--c:${c}"><i>${num}</i></span>`;
}

export const ui = {
  engine: null,
  _lastHud: '',
  _nick: null,

  init(engine) {
    this.engine = engine;
    this._wireMenu();
    this._wireOpponentSelect();
    this._wireHud();
    this._wireModals();
    this._wireShare();
    this._wireSpin();
    this._wirePower();
    this.applyText();
  },

  applyText() { i18n.apply(document); },

  /* ================= 主菜单 ================= */

  _wireMenu() {
    $('btn-play').addEventListener('click', () => { audio.unlock(); this.click(); this.openOpponentSelect(); });
    $('btn-2p').addEventListener('click', () => { audio.unlock(); this.click(); this.startMatch(0, '2p'); });
    $('btn-howto').addEventListener('click', () => { this.click(); show('howto'); });
    $('btn-share').addEventListener('click', () => { this.click(); this.openShare(); });
    $('btn-sound').addEventListener('click', () => {
      const on = !storage.data.settings.sound;
      storage.data.settings.sound = on; storage.save();
      audio.setSound(on);
      this.updateSoundBtn();
      this.click();
    });
    $('menu-reset').addEventListener('click', () => {
      storage.reset();
      this.updateMenu();
      this.click();
    });
    this.updateSoundBtn();
  },

  updateSoundBtn() {
    $('btn-sound').textContent = storage.data.settings.sound
      ? '🔊 ' + i18n.t('soundOn') : '🔇 ' + i18n.t('soundOff');
  },

  updateMenu() {
    $('menu-coins').textContent = storage.data.coins;
    const c = storage.data.career;
    const opp = window.BP_CAREER.get(Math.min(c, window.BP_CAREER.TOTAL - 1));
    $('menu-career').textContent = c >= window.BP_CAREER.TOTAL
      ? i18n.t('champion')
      : i18n.t('nextOpponent') + ': ' + i18n.pick(opp.name);
    $('menu-record').textContent = i18n.t('wins') + ' ' + storage.data.wins + ' · ' + i18n.t('losses') + ' ' + storage.data.losses;
  },

  /* ================= 对手选择 ================= */

  _wireOpponentSelect() {
    $('opp-back').addEventListener('click', () => { this.click(); hide('opponent'); });
  },

  openOpponentSelect() {
    const grid = $('opp-grid');
    grid.innerHTML = '';
    const career = storage.data.career;
    window.BP_CAREER.opponents.forEach((opp, i) => {
      const locked = i > career;
      const card = document.createElement('button');
      card.className = 'opp-card' + (locked ? ' locked' : '');
      card.innerHTML =
        '<span class="opp-avatar" data-av="' + opp.avatar + '"></span>' +
        '<span class="opp-name">' + i18n.pick(opp.name) + '</span>' +
        '<span class="opp-tag">' + i18n.pick(opp.tagline) + '</span>' +
        '<span class="opp-reward">🪙 ' + opp.reward + '</span>' +
        (locked ? '<span class="opp-lock">🔒</span>' : '');
      card.addEventListener('click', () => {
        if (locked) { this.click(); return; }
        this.click();
        hide('opponent');
        this.startMatch(i, 'bot');
      });
      grid.appendChild(card);
      // 头像
      const av = card.querySelector('.opp-avatar');
      const img = art.avatar(opp.avatar);
      if (img) av.style.backgroundImage = 'url(' + img.src + ')';
    });
    show('opponent');
  },

  /* ================= 开赛 ================= */

  startMatch(oppIdx, mode) {
    hide('menu'); hide('opponent'); hide('result'); hide('pause');
    show('hud');
    this._tutorialActive = !storage.data.tutorialSeen && mode !== '2p';
    this.engine.newMatch(oppIdx, mode);
    audio.bgm('bgm_game');
    analytics.pageView('match');
  },

  /* ================= HUD ================= */

  _wireHud() {
    $('btn-pause').addEventListener('click', () => {
      this.click();
      this.engine.setPaused(true);
      show('pause');
    });
    $('btn-help').addEventListener('click', () => { this.click(); show('howto'); });
    $('btn-share-hud').addEventListener('click', () => { this.click(); this.openShare(); });
    $('tut-skip').addEventListener('click', () => {
      this.click();
      this._tutorialActive = false;
      storage.data.tutorialSeen = true; storage.save();
      hide('tut-bubble'); hide('tut-skip');
      show('btn-help');
    });
  },

  /** 每帧刷新 HUD（仅变化时写 DOM） */
  refreshHud() {
    const e = this.engine;
    if (e.state === 'idle') return;
    const d = e.hudData();
    const sig = JSON.stringify(d);
    if (sig === this._lastHud) return;
    this._lastHud = sig;

    // 计时
    const timer = $('hud-timer');
    timer.textContent = d.timeLeft;
    timer.classList.toggle('low', d.timeLeft <= 5 && d.state !== 'rolling');
    // 回合卡高亮
    $('pcard-0').classList.toggle('active', d.turn === 0);
    $('pcard-1').classList.toggle('active', d.turn === 1);
    // 分组标签
    const gLabel = (i) => {
      if (!d.groups) return i18n.t('openTable');
      return i18n.t(d.groups[i] === 'solid' ? 'solids' : 'stripes');
    };
    $('pgroup-0').textContent = gLabel(0);
    $('pgroup-1').textContent = gLabel(1);
    // 分组进度小球
    for (const i of [0, 1]) {
      const box = $('pballs-' + i);
      if (!d.groups) { box.innerHTML = '<span class="mini-ball none"></span>'.repeat(7); continue; }
      const nums = d.groups[i] === 'solid' ? [1,2,3,4,5,6,7] : [9,10,11,12,13,14,15];
      const potted = e.balls.filter((b) => b.potted && nums.indexOf(b.num) >= 0).length;
      box.innerHTML = nums.map((n, k) => (k < potted ? miniBall(n).replace('mini-ball', 'mini-ball potted') : miniBall(n).replace('mini-ball', 'mini-ball dim'))).join('');
    }
    // 蓄力条（后拉手势）
    $('power-fill').style.height = Math.round(e.power * 100) + '%';
  },

  toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.add('hidden'), 2200);
  },

  /* ================= 杆法旋钮 / 力度滑条 ================= */

  _wireSpin() {
    const knob = $('spin-knob');
    const zone = $('spin-zone');
    const dot = $('spin-dot');
    let dragging = false;
    const setFromEvent = (e) => {
      const r = zone.getBoundingClientRect();
      let nx = ((e.clientX - r.left) / r.width - 0.5) * 2.4;   // 略放大行程
      let ny = ((e.clientY - r.top) / r.height - 0.5) * 2.4;
      const len = Math.hypot(nx, ny);
      if (len > 1) { nx /= len; ny /= len; }
      dot.style.left = (50 + nx * 32) + '%';
      dot.style.top = (50 + ny * 32) + '%';
      this.engine.setSpin(nx, ny);
    };
    zone.addEventListener('pointerdown', (e) => {
      audio.unlock(); dragging = true; zone.setPointerCapture(e.pointerId); setFromEvent(e);
    });
    zone.addEventListener('pointermove', (e) => { if (dragging) setFromEvent(e); });
    zone.addEventListener('pointerup', () => { dragging = false; });
    zone.addEventListener('pointerleave', () => { dragging = false; });
    void knob;
  },

  _wirePower() {
    const zone = $('power-zone');
    const fill = $('power-fill');
    let dragging = false;
    const setFromEvent = (e) => {
      const r = zone.getBoundingClientRect();
      const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
      fill.style.height = Math.round(v * 100) + '%';
      this._powerDrag = v;
    };
    zone.addEventListener('pointerdown', (e) => {
      audio.unlock();
      if (this.engine.state !== 'aim' || !this._humanTurn()) return;
      dragging = true; zone.setPointerCapture(e.pointerId); setFromEvent(e);
    });
    zone.addEventListener('pointermove', (e) => { if (dragging) setFromEvent(e); });
    zone.addEventListener('pointerup', () => {
      dragging = false;
      const v = this._powerDrag || 0;
      this._powerDrag = 0;
      if (v > 0.04 && this.engine.state === 'aim' && this._humanTurn()) {
        this.engine.shoot(this.engine.aimAngle, v, this.engine.spin);
      } else {
        fill.style.height = '0%';
      }
    });
  },

  _humanTurn() {
    return this.engine.players && !this.engine.players[this.engine.turn].isBot;
  },

  /* ================= 暂停 / 结算 ================= */

  _wireModals() {
    $('btn-resume').addEventListener('click', () => { this.click(); hide('pause'); this.engine.setPaused(false); });
    $('btn-restart').addEventListener('click', () => { this.click(); hide('pause'); this.startMatch(this.engine.opponentIdx, this.engine.mode); });
    $('btn-quit').addEventListener('click', () => { this.click(); this.goMenu(); });
    $('pause-sound').addEventListener('click', () => {
      const on = !storage.data.settings.sound;
      storage.data.settings.sound = on; storage.save();
      audio.setSound(on);
      this.updateSoundBtn();
      this.click();
    });

    $('btn-result-menu').addEventListener('click', () => { this.click(); this.goMenu(); });
    $('btn-result-next').addEventListener('click', () => {
      this.click();
      const nxt = Math.min(storage.data.career, window.BP_CAREER.TOTAL - 1);
      this.startMatch(nxt, 'bot');
    });
    $('btn-result-rematch').addEventListener('click', () => {
      this.click();
      this.startMatch(this.engine.opponentIdx, this.engine.mode);
    });
    $('btn-result-double').addEventListener('click', () => {
      this.click();
      ads.showRewarded((ok) => {
        if (ok) {
          storage.addCoins(this._lastReward);
          $('result-reward').textContent = i18n.t('rewardCoins', { n: this._lastReward * 2 });
          $('btn-result-double').classList.add('hidden');
          this.toast(i18n.t('rewardDoubled'));
          audio.play('coin');
        }
      });
    });
    $('btn-result-share').addEventListener('click', () => { this.click(); this.openShare(); });
    $('howto-close').addEventListener('click', () => { this.click(); hide('howto'); });
  },

  /** 引擎回调：比赛结束 */
  onGameOver(winner, reasonKey) {
    const e = this.engine;
    const isBotMode = e.mode === 'bot';
    const playerWon = winner === 0;
    let reward = 0;
    if (isBotMode && playerWon) {
      reward = window.BP_CAREER.get(e.opponentIdx).reward;
      storage.winMatch(e.opponentIdx, reward);
    } else {
      storage.loseMatch();
    }
    this._lastReward = reward;

    ads.maybeInterstitialOnMatchEnd(() => {
      setTimeout(() => {
        hide('tut-bubble'); hide('tut-skip');
        $('result-title').textContent = isBotMode
          ? (playerWon ? i18n.t('victory') : i18n.t('defeat'))
          : i18n.t('p' + (winner + 1) + 'WinRack', { name: '' }).replace('  ', ' ').trim();
        $('result-title').classList.toggle('win', isBotMode ? playerWon : true);
        $('result-title').classList.toggle('lose', isBotMode && !playerWon);
        $('result-sub').textContent = isBotMode
          ? i18n.t(playerWon ? 'youWinRack' : 'opponentWins', { name: i18n.pick(window.BP_CAREER.get(e.opponentIdx).name) })
          : '';
        $('result-reward').textContent = reward > 0 ? i18n.t('rewardCoins', { n: reward }) : '';
        // 按钮布局
        $('btn-result-double').classList.toggle('hidden', reward <= 0 || !((window.BP_ADS.slots || {}).rewardedDoubleReward || {}).enabled || this._doubled);
        $('btn-result-next').classList.toggle('hidden', !(isBotMode && playerWon && storage.data.career < window.BP_CAREER.TOTAL));
        $('btn-result-rematch').classList.toggle('hidden', isBotMode && playerWon && storage.data.career < window.BP_CAREER.TOTAL);
        show('result');
        this.updateMenu();
        void reasonKey;
      }, 1100);
    });
  },

  /** 引擎回调：犯规提示 */
  onFoul(key) {
    this.toast(i18n.t('foul') + ' ' + i18n.t(key));
  },

  /** 引擎回调：回合切换 */
  onTurn(turn) {
    this._lastHud = '';
    if (this.engine.mode === 'bot') {
      this._showTurnBanner(turn === 0 ? i18n.t('yourTurn') : i18n.t('botTurn'));
    } else {
      this._showTurnBanner(turn === 0 ? i18n.t('p1Turn') : i18n.t('p2Turn'));
    }
  },

  _showTurnBanner(text) {
    const el = $('turn-banner');
    el.textContent = text;
    el.classList.remove('hidden');
    el.classList.remove('anim');
    void el.offsetWidth;   // 重启动画
    el.classList.add('anim');
    clearTimeout(this._turnTimer);
    this._turnTimer = setTimeout(() => el.classList.add('hidden'), 1500);
  },

  /** 引擎回调：引导 */
  onTutorial(step) {
    if (!this._tutorialActive) {
      hide('tut-bubble'); hide('tut-skip');
      return;
    }
    show('tut-skip');
    if (step === 'aim') {
      $('tut-bubble').textContent = i18n.t('guideAim');
      show('tut-bubble');
    } else if (step === 'charge') {
      $('tut-bubble').textContent = i18n.t('guideRelease');
      show('tut-bubble');
    } else if (step === 'place') {
      $('tut-bubble').textContent = i18n.t('ballInHand') + ' — ' + i18n.t('guidePlace');
      show('tut-bubble');
    }
  },

  /** 引擎回调：出杆完成 → 引导收尾 */
  onShotFired() {
    // 出杆后清空力度条（含键盘蓄力）
    const fill = document.getElementById('power-fill');
    if (fill) fill.style.height = '0%';
    if (this._tutorialActive) {
      this._tutorialActive = false;
      storage.data.tutorialSeen = true; storage.save();
      hide('tut-bubble');
      setTimeout(() => { hide('tut-skip'); show('btn-help'); }, 600);
    }
  },

  /** 键盘蓄力同步到右侧力度条 */
  onPower(v) {
    const fill = document.getElementById('power-fill');
    if (fill) fill.style.height = Math.round(v * 100) + '%';
  },

  goMenu() {
    hide('hud'); hide('pause'); hide('result'); hide('opponent');
    hide('tut-bubble'); hide('tut-skip');
    this.engine.state = 'idle';
    audio.stopBgm();
    audio.bgm('bgm_menu');
    this.updateMenu();
    show('menu');
  },

  click() { audio.unlock(); audio.play('ui_click'); },

  /* ================= 分享 ================= */

  openShare() {
    $('share-step1').classList.remove('hidden');
    $('share-step2').classList.add('hidden');
    $('share-tip').textContent = '';
    show('share');
  },

  _wireShare() {
    $('share-go').addEventListener('click', () => {
      this.click();
      const nick = ($('share-nick').value || 'Player').trim().slice(0, 16) || 'Player';
      this._nick = nick;
      try { localStorage.setItem('bp_nick', nick); } catch (e) { /* ignore */ }
      $('share-step1').classList.add('hidden');
      $('share-step2').classList.remove('hidden');
      this._buildPlatforms();
    });
    // 记住昵称
    try { $('share-nick').value = localStorage.getItem('bp_nick') || ''; } catch (e) { /* ignore */ }

    $('share-copy').addEventListener('click', async () => {
      this.click();
      await sdk.copyLink(CFG.shareUrl);
      $('share-tip').textContent = i18n.t('shareCopied');
    });

    $('share-back').addEventListener('click', () => { this.click(); hide('share'); });
  },

  _buildPlatforms() {
    const grid = $('share-platforms');
    grid.innerHTML = '';
    for (const p of PLATFORMS) {
      const b = document.createElement('button');
      b.className = 'share-btn';
      b.style.setProperty('--pc', p.color);
      b.innerHTML = '<span class="share-ico">' + p.icon + '</span><span class="share-name">' + p.name + '</span>';
      b.addEventListener('click', () => this._doShare(p));
      grid.appendChild(b);
    }
    // 原生分享（移动端）
    if (navigator.share) {
      const b = document.createElement('button');
      b.className = 'share-btn native';
      b.style.setProperty('--pc', '#3f8f4f');
      b.innerHTML = '<span class="share-ico">⤴</span><span class="share-name">' + i18n.t('shareGo') + '</span>';
      b.addEventListener('click', () => this._doShare(null));
      grid.prepend(b);
    }
  },

  async _doShare(platform) {
    this.click();
    const res = await sdk.share(platform, this._nick || 'Player', this.engine.canvas);
    if (res && res.card) $('share-tip').textContent = i18n.t('shareCardTip');
    else if (res && res.ok && !platform) $('share-tip').textContent = i18n.t('shareNativeTip');
  },
};
