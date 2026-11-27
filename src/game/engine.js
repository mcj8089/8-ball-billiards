/* ============================================================
 * 比赛引擎：开球/轮转/犯规/自由球/胜负 + 瞄准手感 + 渲染
 * 手感对齐主流 8 球手游：移动瞄准、后拉蓄力、松手出杆、
 * 辅助线（假想球 + 分离角）、杆法旋钮、30 秒出杆计时
 * ============================================================ */
import { Physics, rackBalls, POCKETS } from './physics.js';
import { judge, groupNums } from './rules.js';
import { planShot, planBallInHand } from './ai.js';
import { art } from '../art/textures.js';
import { background } from '../art/background.js';
import { particles } from '../art/particles.js';
import { audio } from '../core/audio.js';
import { analytics } from '../core/analytics.js';
import { i18n } from '../core/i18n.js';
import { clamp, dist } from '../core/utils.js';

const CFG = window.BP_CONFIG;
const T = CFG.table;
const P = CFG.physics;

/* 台面在画布中的位置（设计坐标 1280x720） */
const SPRITE_PAD = 20;
const OX = (CFG.designWidth - (T.clothW + 2 * (T.rail + T.frame))) / 2 - SPRITE_PAD;
const OY = 78;
const CLOTH_OX = OX + SPRITE_PAD + T.frame + T.rail;
const CLOTH_OY = OY + SPRITE_PAD + T.frame + T.rail;
const FINE_ROT = 2.4;   // 键盘每秒转向弧度（Shift 微调时 ×0.15）

export class Engine {
  constructor(canvas, cb = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cb = cb;
    this.scale = 1;
    this.paused = false;
    this.state = 'idle';          // idle | aim | charge | rolling | ballinhand | ai | over
    this.mode = 'bot';            // bot | 2p
    this.opponentIdx = 0;

    this.physics = new Physics({
      onBallHit: (a, b, imp) => this._onBallHit(a, b, imp),
      onCushion: (b, imp) => this._onCushion(b, imp),
      onPocket: (b, pi) => this._onPocket(b, pi),
    });

    this.aimAngle = 0;
    this.power = 0;               // 0..1 蓄力
    this.spin = { x: 0, y: 0 };   // 杆法
    this.turnTime = 0;
    this.banner = null;
    this.shotCount = 0;
    this._cushionSndT = 0;
    this._pointer = { x: 0, y: 0, down: false, mode: null };
    this._ai = null;
    this._time = 0;
    this._shotStartCleared = false;
    this._wireInput();
  }

  /* ================= 比赛流程 ================= */

  newMatch(opponentIdx, mode) {
    this.mode = mode || 'bot';
    this.opponentIdx = opponentIdx | 0;
    const opp = window.BP_CAREER.get(this.opponentIdx);
    const langNames = mode === '2p'
      ? [i18n.t('player1'), i18n.t('player2')]
      : [i18n.t('you'), i18n.pick(opp.name)];
    this.players = [
      { name: langNames[0], isBot: false, skill: null, avatarKey: 'av_player' },
      { name: langNames[1], isBot: this.mode === 'bot', skill: opp.skill, avatarKey: this.mode === 'bot' ? opp.avatar : 'av_player' },
    ];
    this.groups = null;          // ['solid'|'stripe', ...]
    this.openTable = true;
    this.breakShot = true;
    this.turn = 0;
    this.shotCount = 0;
    this.power = 0;
    this.spin = { x: 0, y: 0 };
    this.state = 'aim';
    this.turnTime = CFG.gameplay.turnTime;
    this._ai = null;
    particles.reset();
    this.physics.setBalls(rackBalls());
    this.aimAngle = Math.PI;     // 朝向三角阵
    this._showBanner(i18n.t('breakShot'), 1.6);
    analytics.gameStart(opp.id, this.mode);
    if (this.cb.onMatchStart) this.cb.onMatchStart();
    if (this.cb.onTurn) this.cb.onTurn(this.turn);
    if (this.cb.onTutorial) this.cb.onTutorial({ step: 'aim' });
  }

  setPaused(p) {
    this.paused = p;
  }

  get cue() { return this.physics.cue; }
  get balls() { return this.physics.balls; }

  toScreenX(x) { return CLOTH_OX + x; }
  toScreenY(y) { return CLOTH_OY + y; }
  toClothX(sx) { return sx - CLOTH_OX; }
  toClothY(sy) { return sy - CLOTH_OY; }

  /** 出杆时本方球组是否已清（可打 8） */
  _shooterClearedBeforeShot() {
    if (!this.groups) return false;
    const own = groupNums(this.groups[this.turn]);
    return !this.balls.some((b) => !b.potted && own.indexOf(b.num) >= 0);
  }

  shoot(angle, power01, spin) {
    if (this.state === 'rolling' || this.state === 'over') return;
    const p = clamp(power01, 0.06, 1) * P.maxPower;
    const cue = this.cue;
    cue.vx = Math.cos(angle) * p;
    cue.vy = Math.sin(angle) * p;
    cue.spinX = (spin && spin.x) || 0;
    cue.spinY = (spin && spin.y) || 0;
    this._shotDir = { x: Math.cos(angle), y: Math.sin(angle) };
    this._shotPower = p;
    this._spinApplied = false;
    this._record = { potted: [], cuePotted: false, firstHit: null, railBallCount: 0 };
    this._shotStartCleared = this._shooterClearedBeforeShot();
    for (const b of this.balls) b.railHit = false;
    this.shotCount++;
    this.state = 'rolling';
    this.aimAngle = angle;
    this.power = 0;
    audio.play('cue_hit', { vol: 0.4 + power01 * 0.6 });
    particles.chalk(this.toScreenX(cue.x), this.toScreenY(cue.y), this._shotDir.x, this._shotDir.y);
    if (this.cb.onShotFired) this.cb.onShotFired();
  }

  /* ================= 物理事件 ================= */

  _onBallHit(a, b, imp) {
    audio.play('ball_hit', { vol: clamp(imp / 900, 0.15, 1), rate: 0.9 + Math.random() * 0.25 });
    const cue = a.num === 0 ? a : (b.num === 0 ? b : null);
    if (!cue) return;
    const other = cue === a ? b : a;
    if (this._record && !this._record.firstHit) this._record.firstHit = other.num;
    // 首触后的跟杆/缩杆
    if (cue.num === 0 && !this._spinApplied && cue.spinY) {
      this._spinApplied = true;
      const k = cue.spinY > 0 ? P.followK : P.drawK;
      const extra = cue.spinY * k * Math.min(imp, P.maxPower) * 0.9;
      cue.vx += this._shotDir.x * extra;
      cue.vy += this._shotDir.y * extra;
    }
  }

  _onCushion(b, imp) {
    if (this._time - this._cushionSndT > 0.05) {
      this._cushionSndT = this._time;
      audio.play('cushion', { vol: clamp(imp / 800, 0.12, 0.8) });
    }
    if (this._record) this._record.railBallCount++;
  }

  _onPocket(b, pi) {
    const p = POCKETS[pi];
    const color = b.num === 0 ? '#f6f2ea' : (b.num === 8 ? '#1a1e24' : (b.num < 8 ? '#ffb61e' : '#ffffff'));
    particles.pocketBurst(this.toScreenX(p.x), this.toScreenY(p.y), color);
    if (this._record) {
      if (b.num === 0) { this._record.cuePotted = true; audio.play('scratch', { vol: 0.9 }); }
      else {
        this._record.potted.push(b.num);
        audio.play('pocket', { vol: 0.95 });
      }
    }
  }

  /* ================= 回合裁决 ================= */

  _resolveShot() {
    const rec = this._record;
    const st = {
      openTable: this.openTable,
      groups: this.groups,
      turn: this.turn,
      breakShot: this.breakShot,
      shooterCleared: this._shotStartCleared,
    };
    const j = judge(st, {
      firstHit: rec.firstHit,
      potted: rec.potted,
      cuePotted: rec.cuePotted,
      railAfter: rec.railBallCount > 0 || rec.potted.length > 0,
      railBallCount: rec.railBallCount,
    });
    analytics.shot(rec.potted.length, j.foul);

    // 8 号重摆（开球落袋）
    if (j.respot8) this._respotEight();

    // 分组
    if (j.assign) {
      this.groups = ['solid', 'stripe'];
      this.groups[j.assign.shooter] = j.assign.group;
      this.groups[1 - j.assign.shooter] = j.assign.group === 'solid' ? 'stripe' : 'solid';
      this.openTable = false;
    }

    // 胜负
    if (j.winner != null) {
      this._gameOver(j.winner, j.winReasonKey);
      return;
    }

    // 犯规 → 对手自由球
    if (j.foul) {
      this.turn = 1 - this.turn;
      this.breakShot = false;
      this.turnTime = CFG.gameplay.turnTime;
      this._showBanner(i18n.t('foul') + ' ' + i18n.t(j.foulKey), 2.0);
      audio.play('foul');
      this._startBallInHand();
      if (this.cb.onFoul) this.cb.onFoul(j.foulKey);
      return;
    }

    this.breakShot = false;

    if (j.continueTurn) {
      this.turnTime = CFG.gameplay.turnTime;
    } else {
      this.turn = 1 - this.turn;
      this.turnTime = CFG.gameplay.turnTime;
    }
    this._beginTurn();
  }

  _respotEight() {
    const eight = this.balls.find((b) => b.num === 8);
    if (!eight) return;
    let x = T.clothW * 0.75;
    const y = T.clothH / 2;
    eight.potted = false; eight.potT = 0;
    while (x > T.ballR && this._overlapAny(x, y, eight.num)) x -= T.ballR;
    eight.x = x; eight.y = y; eight.vx = 0; eight.vy = 0;
  }

  _overlapAny(x, y, exceptNum) {
    for (const b of this.balls) {
      if (b.potted || b.num === exceptNum) continue;
      if (dist(x, y, b.x, b.y) < T.ballR * 2 + 1) return true;
    }
    return false;
  }

  _startBallInHand() {
    const cue = this.cue;
    cue.potted = false; cue.potT = 0; cue.vx = 0; cue.vy = 0;
    const nextIsBot = this.players[this.turn].isBot;
    if (nextIsBot) {
      this.state = 'ai';
      const legal = this._legalTargets(this.turn);
      const pos = planBallInHand(this.physics, legal, this.players[this.turn].skill);
      cue.x = pos.x; cue.y = pos.y;
      this._ai = { stage: 'think', t: this.players[this.turn].skill.thinkTime + 0.4 };
    } else {
      this.state = 'ballinhand';
      if (this.cb.onTutorial) this.cb.onTutorial({ step: 'place' });
    }
  }

  _beginTurn() {
    const p = this.players[this.turn];
    if (p.isBot) {
      this.state = 'ai';
      this._ai = { stage: 'think', t: p.skill.thinkTime };
    } else {
      this.state = 'aim';
      this.power = 0;
      this._showBanner(this.turn === 0 ? i18n.t('yourTurn') : i18n.t('p2Turn'), 1.4);
      if (this.cb.onTutorial) this.cb.onTutorial({ step: 'aim' });
    }
    if (this.cb.onTurn) this.cb.onTurn(this.turn);
  }

  _legalTargets(player) {
    if (!this.groups) {
      return this.balls.filter((b) => !b.potted && b.num > 0 && b.num !== 8).map((b) => b.num);
    }
    const own = groupNums(this.groups[player]);
    const ownLeft = this.balls.some((b) => !b.potted && own.indexOf(b.num) >= 0);
    return ownLeft ? own : [8];
  }

  _gameOver(winner, reasonKey) {
    this.state = 'over';
    this._winner = winner;
    this._winReason = reasonKey;
    if (winner === 0 || (this.mode === '2p')) particles.confetti(CFG.designWidth);
    audio.play(winner === 0 ? 'win' : 'lose');
    analytics.gameEnd(window.BP_CAREER.get(this.opponentIdx).id, winner === 0);
    if (this.cb.onGameOver) this.cb.onGameOver(winner, reasonKey);
  }

  _showBanner(text, dur) {
    this.banner = { text, t: 0, dur };
  }

  /* ================= 主循环 ================= */

  update(dt) {
    if (this.paused || this.state === 'idle') return;
    this._time += dt;
    particles.update(dt);
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > this.banner.dur) this.banner = null;
    }
    if (this.state === 'over') { this.physics.step(Math.min(dt, 0.05)); return; }

    // 键盘连续输入（转向 / 空格蓄力）
    if (this.state === 'aim' || this.state === 'charge') this._keyControl(dt);

    // 物理推进
    if (this.state === 'rolling') {
      this.physics.step(Math.min(dt, 0.05));
      if (!this.physics.anyMoving()) this._resolveShot();
      return;
    }

    // 出杆计时（仅人类回合）
    if (this.state === 'aim' || this.state === 'charge' || this.state === 'ballinhand') {
      this.turnTime -= dt;
      if (this.turnTime <= 3.2 && this.turnTime > 0) {
        const s = Math.ceil(this.turnTime);
        if (s !== this._lastTick) { this._lastTick = s; audio.play('tick'); }
      }
      if (this.turnTime <= 0) this._timeoutFoul();
    }

    // AI 行为
    if (this.state === 'ai' && this._ai) this._updateAI(dt);

    // 吸附静止（防漂移）
    if (this.state === 'aim' || this.state === 'ballinhand') {
      const cue = this.cue;
      if (cue.potted) { cue.potted = false; cue.potT = 0; }
    }
  }

  _timeoutFoul() {
    this._showBanner(i18n.t('foul') + ' ' + i18n.t('foulTimeout'), 2.0);
    audio.play('foul');
    this.turn = 1 - this.turn;
    this.breakShot = false;
    this.turnTime = CFG.gameplay.turnTime;
    this._record = { potted: [], cuePotted: false, firstHit: null, railBallCount: 0 };
    this._startBallInHand();
    if (this.cb.onFoul) this.cb.onFoul('foulTimeout');
  }

  _updateAI(dt) {
    const p = this.players[this.turn];
    const cue = this.cue;
    const ai = this._ai;
    ai.t -= dt;

    if (ai.stage === 'think') {
      if (ai.t <= 0) {
        const plan = planShot(this.physics, this._legalTargets(this.turn), p.skill);
        this._ai = { stage: 'aim', t: 0.8, plan, fromAngle: this.aimAngle };
      }
      return;
    }
    if (ai.stage === 'aim') {
      // 平滑转向 + 后拉
      ai.t -= 0; const k = 1 - Math.pow(0.001, dt);
      this.aimAngle = this._lerpAngle(this.aimAngle, ai.plan.angle, Math.min(1, k * 3.2));
      this.power = Math.min(0.92, ai.plan.power / P.maxPower) * Math.min(1, ai.t * 0 + (0.8 - Math.max(0, ai.t)) / 0.8);
      if (ai.t <= 0) {
        this.aimAngle = ai.plan.angle;
        this.shoot(ai.plan.angle, ai.plan.power / P.maxPower, ai.plan.spin);
        this._ai = null;
      }
    }
  }

  _lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  /* ================= 输入 ================= */

  _wireInput() {
    const cv = this.canvas;
    const toDesign = (e) => {
      const r = cv.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (CFG.designWidth / r.width),
        y: (e.clientY - r.top) * (CFG.designHeight / r.height),
      };
    };
    cv.addEventListener('pointermove', (e) => {
      const p = toDesign(e);
      this._pointer.x = p.x; this._pointer.y = p.y;
      this._onPointerMove(p.x, p.y);
    });
    cv.addEventListener('pointerdown', (e) => {
      audio.unlock();
      const p = toDesign(e);
      this._pointer.x = p.x; this._pointer.y = p.y;
      this._pointer.down = true;
      this._onPointerDown(p.x, p.y);
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    cv.addEventListener('pointerup', (e) => {
      const p = toDesign(e);
      this._pointer.down = false;
      this._onPointerUp(p.x, p.y);
    });

    /* ===== 键盘支持：←/→ 或 A/D 瞄准，长按空格蓄力，松开出杆 ===== */
    if (!window.__bpKeysBound) {
      window.__bpKeysBound = true;
      window.addEventListener('keydown', (e) => {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        const k = e.key;
        if (k === ' ' || k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') e.preventDefault();
        if (e.repeat) return;
        if (k === ' ') {
          // 空格：瞄准状态进入蓄力；蓄力中忽略重复
          if (this.state === 'aim' && this._humanTurn()) {
            this.state = 'charge';
            this.power = 0;
            this._keyCharging = true;
            if (this.cb.onTutorial) this.cb.onTutorial({ step: 'charge' });
          }
        } else {
          window.__bpKeys = window.__bpKeys || {};
          window.__bpKeys[k] = true;
        }
      });
      window.addEventListener('keyup', (e) => {
        const k = e.key;
        if (k === ' ') {
          if (this.state === 'charge' && this._keyCharging) {
            this._keyCharging = false;
            if (this.power > 0.04) this.shoot(this.aimAngle, this.power, this.spin);
            else { this.state = 'aim'; if (this.cb.onPower) this.cb.onPower(0); }
          }
        } else if (window.__bpKeys) {
          window.__bpKeys[k] = false;
        }
      });
    }
  }

  /** 键盘连续输入处理（每帧调用）：转向 + 空格蓄力进度 */
  _keyControl(dt) {
    if (!this._humanTurn()) return;
    const keys = window.__bpKeys || {};
    const fine = keys.Shift ? FINE_ROT * 0.15 : FINE_ROT;
    if (keys.ArrowLeft || keys.a || keys.A) {
      if (this.state === 'aim' || this.state === 'charge') this.aimAngle -= fine * dt;
    }
    if (keys.ArrowRight || keys.d || keys.D) {
      if (this.state === 'aim' || this.state === 'charge') this.aimAngle += fine * dt;
    }
    if (this.state === 'charge' && this._keyCharging) {
      this.power = Math.min(1, this.power + dt / 1.15);   // 约 1.15 秒蓄满
      if (this.cb.onPower) this.cb.onPower(this.power);
    }
  }

  _humanTurn() { return this.state !== 'idle' && !this.players[this.turn].isBot; }

  _onPointerMove(x, y) {
    if (!this._humanTurn()) return;
    if (this.state === 'aim') {
      this._aimAt(x, y);
    } else if (this.state === 'charge') {
      // 后拉蓄力：沿瞄准反方向的拖动距离 → 力度
      const cue = this.cue;
      const dx = x - this.toScreenX(cue.x), dy = y - this.toScreenY(cue.y);
      const back = -(dx * Math.cos(this.aimAngle) + dy * Math.sin(this.aimAngle));
      this.power = clamp(back / 190, 0, 1);
    }
  }

  _aimAt(x, y) {
    const cue = this.cue;
    const dx = x - this.toScreenX(cue.x), dy = y - this.toScreenY(cue.y);
    if (dx * dx + dy * dy > 4) this.aimAngle = Math.atan2(dy, dx);
  }

  _onPointerDown(x, y) {
    if (!this._humanTurn()) return;
    if (this.state === 'ballinhand') {
      this._tryPlaceCue(x, y);
      return;
    }
    if (this.state === 'aim') {
      this._aimAt(x, y);
      // 贴近白球按下 → 后拉蓄力；远处按下 → 继续拖动瞄准
      const cue = this.cue;
      const d = dist(x, y, this.toScreenX(cue.x), this.toScreenY(cue.y));
      if (d < T.ballR * 3.2) {
        this.state = 'charge';
        this.power = 0;
        if (this.cb.onTutorial) this.cb.onTutorial({ step: 'charge' });
      }
    }
  }

  _onPointerUp(x, y) {
    if (!this._humanTurn()) return;
    if (this.state === 'charge') {
      if (this.power > 0.04) {
        this.shoot(this.aimAngle, this.power, this.spin);
      } else {
        this.state = 'aim';   // 点击无效，回到瞄准
      }
    }
  }

  /** 自由球放置（人类） */
  _tryPlaceCue(x, y) {
    const cx = this.toClothX(x), cy = this.toClothY(y);
    if (cx < T.ballR || cx > T.clothW - T.ballR || cy < T.ballR || cy > T.clothH - T.ballR) return;
    if (this._overlapAny(cx, cy, 0)) return;
    for (const p of POCKETS) {
      if (dist(cx, cy, p.x, p.y) < T.pocketR + T.ballR) return;
    }
    const cue = this.cue;
    cue.x = cx; cue.y = cy;
    audio.play('ui_click', { vol: 0.5 });
    this.state = 'aim';
    this.turnTime = CFG.gameplay.turnTime;
    if (this.cb.onTutorial) this.cb.onTutorial({ step: 'aim' });
  }

  /** 设置杆法（UI 旋钮调用） */
  setSpin(sx, sy) {
    this.spin = { x: clamp(sx, -1, 1), y: clamp(sy, -1, 1) };
  }

  /* ================= 渲染 ================= */

  render() {
    const ctx = this.ctx;
    const cw = this.canvas.width, ch = this.canvas.height;
    const s = cw / CFG.designWidth;
    ctx.setTransform(s, 0, 0, s, 0, 0);

    background.draw(ctx, CFG.designWidth, CFG.designHeight, this.paused ? 0 : 1 / 60, this.state === 'idle');

    if (this.state === 'idle') return;

    // 台面
    if (art.tableSprite) ctx.drawImage(art.tableSprite, OX, OY);

    // 进袋动画中的球
    for (const b of this.balls) {
      if (!b.potted) continue;
      const p = POCKETS[b.potPocket || 0];
      const t = clamp(b.potT / 0.35, 0, 1);
      const fx = b._sinkFrom ? b._sinkFrom.x : b.x;
      const fy = b._sinkFrom ? b._sinkFrom.y : b.y;
      const bx = fx + (p.x - fx) * t, by = fy + (p.y - fy) * t;
      if (t < 1) {
        ctx.globalAlpha = 1 - t * 0.9;
        art.drawBall(ctx, b.num, this.toScreenX(bx), this.toScreenY(by), 1 - t * 0.5);
        ctx.globalAlpha = 1;
      }
    }
    // 台面上的球
    for (const b of this.balls) {
      if (b.potted) continue;
      art.drawBall(ctx, b.num, this.toScreenX(b.x), this.toScreenY(b.y));
    }

    const humanAim = (this.state === 'aim' || this.state === 'charge') && this._humanTurn();
    const aiAim = this.state === 'ai' && this._ai && this._ai.stage === 'aim';

    // 辅助线
    if (humanAim || aiAim) this._drawGuide(ctx, humanAim ? this.aimAngle : aiAim ? this.aimAngle : this.aimAngle);

    // 球杆
    if (humanAim || this.state === 'charge' || aiAim) {
      const cue = this.cue;
      const pull = (this.state === 'charge' || aiAim) ? this.power * 95 + 6 : 6;
      art.drawCueStick(ctx, this.toScreenX(cue.x), this.toScreenY(cue.y), this.aimAngle, pull, aiAim ? 0.9 : 1);
    }

    // 自由球放置幽灵
    if (this.state === 'ballinhand' && this._humanTurn()) {
      const cx = this.toClothX(this._pointer.x), cy = this.toClothY(this._pointer.y);
      const ok = cx > T.ballR && cx < T.clothW - T.ballR && cy > T.ballR && cy < T.clothH - T.ballR
        && !this._overlapAny(cx, cy, 0)
        && !POCKETS.some((p) => dist(cx, cy, p.x, p.y) < T.pocketR + T.ballR);
      ctx.globalAlpha = 0.55;
      art.drawBall(ctx, 0, this._pointer.x, this._pointer.y);
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(this._pointer.x, this._pointer.y, T.ballR + 5, 0, Math.PI * 2);
      ctx.strokeStyle = ok ? 'rgba(120,255,150,0.9)' : 'rgba(255,90,90,0.9)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // 粒子（呢面坐标 → 屏幕）
    particles.draw(ctx, (x) => this.toScreenX(x), (y) => this.toScreenY(y));

    // 回合横幅
    if (this.banner) this._drawBanner(ctx);

    // 引导高亮：白球脉动圈
    if (this.state === 'aim' && this._humanTurn()) {
      const cue = this.cue;
      const pul = 1 + Math.sin(this._time * 4) * 0.12;
      ctx.beginPath();
      ctx.arc(this.toScreenX(cue.x), this.toScreenY(cue.y), (T.ballR + 9) * pul, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  _drawGuide(ctx, angle) {
    const cue = this.cue;
    if (cue.potted) return;
    const cast = this.physics.castCue(cue, Math.cos(angle), Math.sin(angle));
    const sx = this.toScreenX(cue.x), sy = this.toScreenY(cue.y);
    const ex = this.toScreenX(cast.x), ey = this.toScreenY(cast.y);
    const r = T.ballR;
    const maxLen = CFG.gameplay.guideLength;
    const seg = Math.hypot(ex - sx, ey - sy);
    if (seg < 1) return;
    const clamped = Math.min(seg, maxLen);
    const cx2 = sx + (ex - sx) / seg * clamped, cy2 = sy + (ey - sy) / seg * clamped;

    ctx.save();
    // 主虚线
    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(cx2, cy2); ctx.stroke();
    ctx.setLineDash([]);

    if (cast.ball) {
      // 假想球
      ctx.beginPath();
      ctx.arc(ex, ey, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fill();
      // 目标球去向
      const b = cast.ball;
      const nx = b.x - cast.x, ny = b.y - cast.y;
      const nl = Math.hypot(nx, ny) || 1;
      const blen = 70 * clamp(this.power + 0.35, 0.35, 1);
      ctx.beginPath();
      ctx.moveTo(this.toScreenX(b.x), this.toScreenY(b.y));
      ctx.lineTo(this.toScreenX(b.x + nx / nl * blen), this.toScreenY(b.y + ny / nl * blen));
      ctx.strokeStyle = 'rgba(255,214,90,0.9)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      // 白球分离方向
      const tx = -ny / nl, ty = nx / nl;
      const dot = Math.cos(angle) * tx + Math.sin(angle) * ty;
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(ex + tx * 44 * Math.sign(dot || 1), ey + ty * 44 * Math.sign(dot || 1));
      ctx.strokeStyle = 'rgba(140,220,255,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawBanner(ctx) {
    const b = this.banner;
    const k = clamp(b.t * 5, 0, 1) * clamp((b.dur - b.t) * 2.2, 0, 1);
    const cy = this.toScreenY(T.clothH / 2);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.font = '900 44px Arial Black, Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(b.text).width + 90;
    ctx.fillStyle = 'rgba(10,14,18,0.82)';
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(CFG.designWidth / 2 - w / 2, cy - 38, w, 76, 20);
    else ctx.rect(CFG.designWidth / 2 - w / 2, cy - 38, w, 76);
    ctx.fill();
    ctx.strokeStyle = 'rgba(202,166,74,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const g = ctx.createLinearGradient(0, cy - 24, 0, cy + 24);
    g.addColorStop(0, '#ffe9a8'); g.addColorStop(1, '#caa64a');
    ctx.fillStyle = g;
    ctx.fillText(b.text, CFG.designWidth / 2, cy + 2);
    ctx.restore();
  }

  /* ================= HUD 数据 ================= */

  hudData() {
    const pottedBy = (group) => {
      if (!group) return 0;
      const nums = groupNums(group);
      return this.balls.filter((b) => b.potted && nums.indexOf(b.num) >= 0).length;
    };
    return {
      turn: this.turn,
      state: this.state,
      groups: this.groups,
      openTable: this.openTable,
      potted: [pottedBy(this.groups ? this.groups[0] : null), pottedBy(this.groups ? this.groups[1] : null)],
      timeLeft: Math.max(0, Math.ceil(this.turnTime)),
      breakShot: this.breakShot,
    };
  }
}
