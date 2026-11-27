/* ============================================================
 * 生涯对手配置（连续挑战制：击败当前对手解锁下一位）
 * skill 参数控制 AI 手感：
 *   angleErr —— 瞄准角度误差（弧度，高斯噪声）
 *   powerErr —— 力度误差（0~1 相对扰动）
 *   thinkTime —— 击球前思考时间（秒）
 *   spinUse  —— 使用高低杆的概率
 * ============================================================ */
window.BP_CAREER = (function () {
  'use strict';

  var OPPONENTS = [
    {
      id: 'woody',
      name: { en: 'Woody', zh: '老胡桃' },
      tagline: { en: 'Rusty bar bot. Everyone starts somewhere.', zh: '酒吧里的老机器人，人人都从他这儿入门。' },
      avatar: 'bot_woody',
      skill: { angleErr: 0.040, powerErr: 0.30, thinkTime: 1.1, spinUse: 0.0 },
      reward: 100,
    },
    {
      id: 'chalky',
      name: { en: 'Chalky', zh: '巧粉酱' },
      tagline: { en: 'Neat, tidy, and never scratches. Almost.', zh: '一丝不苟，几乎从不洗袋。' },
      avatar: 'bot_chalky',
      skill: { angleErr: 0.026, powerErr: 0.22, thinkTime: 1.2, spinUse: 0.2 },
      reward: 150,
    },
    {
      id: 'vega',
      name: { en: 'Vega', zh: '织女星' },
      tagline: { en: 'Champion of the neon league.', zh: '霓虹联赛冠军。' },
      avatar: 'bot_vega',
      skill: { angleErr: 0.016, powerErr: 0.15, thinkTime: 1.3, spinUse: 0.4 },
      reward: 220,
    },
    {
      id: 'titan',
      name: { en: 'Titan', zh: '泰坦' },
      tagline: { en: 'He has never missed twice. Or once.', zh: '他从不失误两次——一次也没有。' },
      avatar: 'bot_titan',
      skill: { angleErr: 0.008, powerErr: 0.09, thinkTime: 1.5, spinUse: 0.6 },
      reward: 320,
    },
  ];

  return {
    opponents: OPPONENTS,
    get: function (i) { return OPPONENTS[Math.max(0, Math.min(OPPONENTS.length - 1, i))]; },
    TOTAL: OPPONENTS.length,
  };
})();
