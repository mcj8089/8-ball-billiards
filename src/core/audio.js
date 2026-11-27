/* 音频管理器：加载 assets/audio 下原创音效，WebAudio 播放（音量/音调随机避免重复感） */
import { rand } from './utils.js';

const MANIFEST = {
  cue_hit:     { vol: 0.9,  pool: 2 },   // 皮头击白球
  ball_hit:    { vol: 0.9,  pool: 4 },   // 球间碰撞
  cushion:     { vol: 0.7,  pool: 3 },   // 弹库
  pocket:      { vol: 0.95, pool: 2 },   // 落袋
  scratch:     { vol: 0.9,  pool: 1 },   // 白球落袋（低落感）
  foul:        { vol: 0.8,  pool: 1 },   // 犯规蜂鸣
  chalk:       { vol: 0.5,  pool: 2 },   // 擦巧粉
  coin:        { vol: 0.8,  pool: 3 },   // 金币
  win:         { vol: 1.0,  pool: 1 },   // 胜利号角
  lose:        { vol: 0.95, pool: 1 },   // 失败
  tick:        { vol: 0.6,  pool: 2 },   // 倒计时滴答
  ui_click:    { vol: 0.6,  pool: 3 },
  ui_hover:    { vol: 0.35, pool: 2 },
  bgm_menu:    { vol: 0.4,  pool: 1 },
  bgm_game:    { vol: 0.4,  pool: 1 },
};

export const audio = {
  ctx: null,
  buffers: new Map(),
  enabled: true,
  _bgmSrc: null,
  _bgmName: null,

  async init() {
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); }
    catch (e) { return; }
    const jobs = [];
    for (const name in MANIFEST) jobs.push(this._load(name));
    await Promise.allSettled(jobs);
  },

  _url(name) {
    const base = document.baseURI;
    try { return new URL('assets/audio/' + name + '.mp3', base).href; }
    catch (e) { return 'assets/audio/' + name + '.mp3'; }
  },

  async _load(name) {
    try {
      // single.html 打包模式：内嵌 base64 数据
      const embedded = window.BP_AUDIO_DATA && window.BP_AUDIO_DATA[name];
      let buf;
      if (embedded) buf = await fetch(embedded).then((r) => r.arrayBuffer());
      else {
        const res = await fetch(this._url(name));
        if (!res.ok) return;
        buf = await res.arrayBuffer();
      }
      const decoded = await this.ctx.decodeAudioData(buf);
      this.buffers.set(name, decoded);
    } catch (e) { /* 缺文件则静默跳过 */ }
  },

  /** 恢复上下文（浏览器手势要求） */
  unlock() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  },

  get readyCount() { return this.buffers.size; },

  play(name, { vol = 1, rate = 1 } = {}) {
    if (!this.ctx || !this.enabled) return;
    const buf = this.buffers.get(name);
    if (!buf) return;
    const m = MANIFEST[name] || { vol: 0.8 };
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate * rand(0.96, 1.04);
    const gain = this.ctx.createGain();
    gain.gain.value = m.vol * vol * rand(0.92, 1.0);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  },

  bgm(name) {
    if (!this.ctx || this._bgmName === name) return;
    this.stopBgm();
    const buf = this.buffers.get(name);
    this._bgmName = name;
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.5, this.ctx.currentTime + 1.2);
    src.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
    this._bgmSrc = src;
    this._bgmGain = gain;
  },

  stopBgm() {
    this._bgmName = null;
    if (this._bgmSrc) {
      try {
        this._bgmGain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.4);
        const s = this._bgmSrc;
        setTimeout(() => { try { s.stop(); } catch (e) {} }, 500);
      } catch (e) {}
    }
    this._bgmSrc = null;
  },

  setSound(on) {
    this.enabled = on;
    if (!on) this.stopBgm();
  },
};
