/* 广告模块：加载 pipygames 官方 SDK（远程优先/本地兜底），插屏与激励视频封装
 * 兼容线上真实 SDK（window.PipyGames）与本地兜底桩（window.PipySDK） */
import { analytics } from './analytics.js';

const CFG = window.BP_ADS || { slots: {} };

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = reject;
    document.head.appendChild(s);
  });
}

/** 取当前可用的 SDK 门面：线上 PipyGames 优先，本地桩 PipySDK 兜底 */
function api() {
  return window.PipyGames || window.PipySDK || null;
}

export const ads = {
  ready: false,
  _matchCount: 0,

  async init() {
    if (!CFG.enabled) return;
    const s = CFG.sdk || {};
    try { await loadScript(s.src || 'https://pipygames.com/sdk/pipysdk.min.js'); }
    catch (e) {
      try { if (s.localSrc) await loadScript(s.localSrc); } catch (e2) { /* ignore */ }
    }
    const sdk = api();
    if (!sdk) return;
    try {
      if (sdk.ready) {
        const r = typeof sdk.ready === 'function' ? await Promise.resolve(sdk.ready()) : await Promise.resolve(sdk.ready);
        void r;
      }
      if (sdk.init) sdk.init({ gameId: s.gameId || '8-ball-billiards' });
      this.ready = true;
    } catch (e) { /* SDK 内部错误不阻塞游戏 */ }
  },

  /** 一场比赛结束插屏（每 N 场一次，不打断节奏） */
  maybeInterstitialOnMatchEnd(cb) {
    const slot = (CFG.slots || {}).interstitialOnMatchEnd;
    if (!slot || !slot.enabled) { cb && cb(); return; }
    this._matchCount++;
    if (this._matchCount % (slot.everyNMatches || 3) !== 0) { cb && cb(); return; }
    this.showInterstitial(cb);
  },

  /** 包一层安全兜底：无论 SDK 内部行为如何，回调保证触发 */
  _safeCall(fn, cb, timeoutMs = 25000) {
    let done = false;
    const fire = () => { if (!done) { done = true; cb && cb(); } };
    const timer = setTimeout(fire, timeoutMs);
    try {
      const r = fn(() => { clearTimeout(timer); fire(); });
      if (r && typeof r.then === 'function') r.then(() => { clearTimeout(timer); fire(); }, () => { clearTimeout(timer); fire(); });
    } catch (e) { clearTimeout(timer); fire(); }
  },

  showInterstitial(cb) {
    const sdk = api();
    analytics.adShown('interstitial');
    if (!sdk || !sdk.showInterstitial) { cb && cb(); return; }
    this._safeCall((done) => sdk.showInterstitial({ onFinished: done, onClose: done, onError: done }), cb);
  },

  showRewarded(cb) {
    const sdk = api();
    analytics.adShown('rewarded');
    if (!sdk || !sdk.showRewarded) { cb && cb(false); return; }
    this._safeCall((done) => sdk.showRewarded({
      onReward: () => cb && cb(true), onClose: done, onError: () => cb && cb(false),
    }), () => { /* 结算以 onReward/onError 为准 */ });
  },
};
