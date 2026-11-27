/* ============================================================
 * 8 Ball Billiards: Pool Duel — 全局配置
 * 所有可调参数集中在此，修改后刷新即生效
 * ============================================================ */
window.BP_CONFIG = {
  /* ---- 基础信息 ---- */
  gameId: '8-ball-billiards',
  gameName: '8 Ball Billiards: Pool Duel',
  /* 语言：'en' 英文 / 'zh' 中文（游戏内无切换按钮，统一由此控制） */
  language: 'en',
  shareUrl: 'https://pipygames.com/game/8-ball-billiards',

  /* ---- 画布 ---- */
  designWidth: 1280,          // 设计分辨率（固定横屏 16:9）
  designHeight: 720,
  background: '#120d0a',      // body 底色（letterbox 区域）

  /* ---- 存档 ---- */
  save: { key: 'bp_pool_save_v1' },

  /* ---- 经济 ---- */
  economy: {
    startCoins: 200,
  },

  /* ---- 台面几何（呢面坐标系，原点=呢面左上角） ---- */
  table: {
    clothW: 920,              // 呢面有效宽度（球可活动区域）
    clothH: 460,
    rail: 46,                 // 木库边宽度
    frame: 14,                // 外框描边宽度
    ballR: 13.5,              // 球半径
    pocketR: 27,              // 袋口捕获半径
    mouth: 40,                // 袋口开放半宽（库边缺口）
    jawR: 5.5,                // 袋口角护木（小圆碰撞体）
  },

  /* ---- 物理调参 ---- */
  physics: {
    damp: 0.82,               // 速度指数衰减（每秒）
    decel: 130,               // 恒定滚动摩擦（px/s^2，收尾更快）
    stopSpeed: 8,             // 低于该速度视为停止
    ballE: 0.94,              // 球间碰撞恢复系数
    cushionE: 0.80,           // 库边恢复系数
    cushionSpin: 0.45,        // 侧旋对库边反弹的切向影响
    maxPower: 1850,           // 最大击球初速 px/s
    substeps: 4,              // 每帧物理子步
    followK: 0.42,            // 高杆（跟球）强度
    drawK: 0.50,              // 低杆（缩球）强度
  },

  /* ---- 玩法调参 ---- */
  gameplay: {
    turnTime: 30,             // 每杆思考时间（秒）
    breakMinRailBalls: 4,     // 开球合法判定：至少 N 颗球碰库或进袋
    guideLength: 520,         // 瞄准辅助线最大长度
  },
};
