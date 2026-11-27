/* 埋点：包装 pipysdk 的 analytics 能力，独立模块便于统一替换 */
const CFG = window.BP_ADS || {};

export const analytics = {
  enabled: !!(CFG.analytics && CFG.analytics.enabled),

  event(name, params) {
    if (!this.enabled) return;
    try {
      if (window.PipyGames && window.PipyGames.track) window.PipyGames.track(name, params || {});
      else if (window.PipySDK && window.PipySDK.track) window.PipySDK.track(name, params || {});
      else if (window.PipySDK && window.PipySDK.analytics && window.PipySDK.analytics.event) window.PipySDK.analytics.event(name, params || {});
    } catch (e) { /* 埋点失败不影响游戏 */ }
    if (CFG.analytics && CFG.analytics.debug) console.log('[track]', name, params || '');
  },

  pageView(page) { this.event('page_view', { page }); },
  gameStart(opponent, mode) { this.event('game_start', { opponent, mode }); },
  gameEnd(opponent, win) { this.event('game_end', { opponent, win }); },
  shot(pot, foul) { this.event('shot', { pot, foul }); },
  share(channel) { this.event('share', { channel }); },
  adShown(slot) { this.event('ad_shown', { slot }); },
};
