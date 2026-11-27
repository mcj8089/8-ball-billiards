/* 本地存档：生涯进度、金币、胜负统计、设置（localStorage + SDK 云存档兜底） */
const CFG = window.BP_CONFIG;

function defaults() {
  return {
    coins: CFG.economy.startCoins,     // 金币
    career: 0,                         // 已击败的对手数（0 起，对应下一位对手索引）
    wins: 0,
    losses: 0,
    settings: { sound: true },
    tutorialSeen: false,
  };
}

export const storage = {
  data: null,

  load() {
    let raw = null;
    try { raw = localStorage.getItem(CFG.save.key); } catch (e) { /* 隐私模式 */ }
    if (!raw && window.PipySDK && window.PipySDK.data && window.PipySDK.data.get) {
      try { raw = window.PipySDK.data.get(CFG.save.key); } catch (e) { /* ignore */ }
    }
    this.data = Object.assign(defaults(), raw ? safeParse(raw) : {});
    this.data.settings = Object.assign({ sound: true }, this.data.settings || {});
    this.data.coins = Math.max(0, this.data.coins | 0);
    this.data.career = Math.max(0, Math.min(this.data.career | 0, window.BP_CAREER.TOTAL));
    return this.data;
  },

  save() {
    const raw = JSON.stringify(this.data);
    try { localStorage.setItem(CFG.save.key, raw); } catch (e) { /* ignore */ }
    if (window.PipySDK && window.PipySDK.data && window.PipySDK.data.set) {
      try { window.PipySDK.data.set(CFG.save.key, raw); } catch (e) { /* ignore */ }
    }
  },

  addCoins(n) { this.data.coins = Math.max(0, this.data.coins + n); this.save(); },

  /** 赢下对手 i：推进生涯并加币 */
  winMatch(opponentIndex, reward) {
    this.data.wins++;
    if (opponentIndex === this.data.career && opponentIndex + 1 <= window.BP_CAREER.TOTAL) {
      this.data.career = opponentIndex + 1;
    }
    this.addCoins(reward);
  },

  loseMatch() { this.data.losses++; this.save(); },

  reset() { this.data = defaults(); this.save(); },
};

function safeParse(raw) {
  try { return typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; }
}
