/* ============================================================
 * 8 号球规则判定：开球合法性 / 首触 / 碰库 / 洗袋 / 分组 / 胜负
 * 纯函数：judge(state, rec) → 裁决结果，由 engine 消费执行
 * ============================================================ */

/**
 * state: {
 *   openTable: bool,          // 台面开放（未分组）
 *   groups: ['solid'|'stripe', ...] | null,
 *   turn: 0 | 1,
 *   breakShot: bool,          // 本杆是开球
 *   shooterCleared: bool,     // 出杆时本方球组已清空（可打 8）
 * }
 * rec: {
 *   firstHit: num|null,       // 白球首触球号（null=未触球）
 *   potted: [num...],         // 本杆落袋球号（含白球 0）
 *   railAfter: bool,          // 首触后有球碰库或有球落袋
 *   cuePotted: bool,
 *   railBallCount: number,    // 碰库球总数（开球合法性用）
 * }
 */
export function judge(state, rec) {
  const out = {
    foul: false, foulKey: null,
    continueTurn: false,
    ballInHand: false,
    assign: null,               // {shooter, group}
    respot8: false,
    winner: null,               // 0|1 胜者（null=比赛继续）
    winReasonKey: null,
    breakLegal: true,
  };

  const cuePotted = rec.cuePotted;
  const eightPotted = rec.potted.indexOf(8) >= 0;
  const objectPotted = rec.potted.filter((n) => n > 0 && n !== 8);

  /* ---- 开球合法性：进球 或 ≥N 颗球碰库 ---- */
  if (state.breakShot) {
    out.breakLegal = objectPotted.length >= 1 || rec.railBallCount >= window.BP_CONFIG.gameplay.breakMinRailBalls;
  }

  /* ---- 犯规判定 ---- */
  if (rec.firstHit == null) {
    out.foul = true; out.foulKey = 'foulNoHit';
  } else if (cuePotted) {
    out.foul = true; out.foulKey = 'foulScratch';
  } else if (!state.openTable && state.groups) {
    const own = state.groups[state.turn];
    const legalSet = state.shooterCleared ? [8] : groupNums(own);
    if (legalSet.indexOf(rec.firstHit) < 0) {
      out.foul = true; out.foulKey = 'foulWrongBall';
    }
  } else if (state.openTable && rec.firstHit === 8) {
    out.foul = true; out.foulKey = 'foulWrongBall';
  }

  if (!out.foul && !rec.railAfter && rec.potted.length === 0) {
    out.foul = true; out.foulKey = 'foulNoRail';
  }
  if (!out.foul && state.breakShot && !out.breakLegal) {
    out.foul = true; out.foulKey = 'foulIllegalBreak';
  }

  /* ---- 8 号球落袋 ---- */
  if (eightPotted) {
    if (state.breakShot) {
      out.respot8 = true;              // 开球 8 号落袋：重摆，比赛继续
    } else if (!state.shooterCleared || cuePotted || out.foul) {
      out.winner = 1 - state.turn;     // 提前打 8 / 带犯规打 8 → 判负
      out.winReasonKey = 'eightEarly';
      return out;
    } else {
      out.winner = state.turn;         // 合法清台后打进 8 号 → 胜
      out.winReasonKey = 'eightLegal';
      return out;
    }
  }

  /* ---- 分组：开放台面非开球杆，打进的第一颗对象球定组 ---- */
  if (state.openTable && !state.breakShot && !out.foul && objectPotted.length > 0) {
    const first = objectPotted[0];
    const group = first < 8 ? 'solid' : 'stripe';
    out.assign = { shooter: state.turn, group };
    out.openTable = false;
  } else {
    out.openTable = state.openTable;
  }

  /* ---- 连杆判定 ---- */
  if (!out.foul) {
    if (state.openTable) {
      out.continueTurn = objectPotted.length > 0;
    } else if (state.groups) {
      const own = state.groups[state.turn];
      out.continueTurn = objectPotted.some((n) => (own === 'solid' ? n < 8 : n > 8));
    }
  }
  if (out.foul) out.ballInHand = true;

  return out;
}

export function groupNums(group) {
  return group === 'solid' ? [1, 2, 3, 4, 5, 6, 7] : [9, 10, 11, 12, 13, 14, 15];
}
