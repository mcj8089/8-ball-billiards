/* ============================================================
 * 广告 / 埋点配置（对接 pipygames 官方 SDK）
 * SDK 地址远程优先，加载失败自动回落本地 sdk/pipysdk.min.js
 * ============================================================ */
window.BP_ADS = {
  enabled: true,
  sdk: {
    src: 'https://pipygames.com/sdk/pipysdk.min.js',   // 线上 SDK
    localSrc: 'sdk/pipysdk.min.js',                    // 本地兜底
    gameId: '8-ball-billiards',
  },
  analytics: {
    enabled: true,
    debug: false,
  },
  slots: {
    /* 一场比赛结束后插屏：每 3 场触发一次 */
    interstitialOnMatchEnd: { enabled: true, everyNMatches: 3 },
    /* 胜利后奖励翻倍 —— 激励视频 */
    rewardedDoubleReward: { enabled: true },
  },
};
