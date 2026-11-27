/* ============================================================
 * AI 对手：遍历「本方球 × 袋口」候选线路，按角度/距离评分选最优
 * 受对手 skill 参数控制瞄准误差与力度误差；无好球时打安全球
 * ============================================================ */
import { gauss, clamp, dist } from '../core/utils.js';

const T = window.BP_CONFIG.table;

/** 线段是否被其他球挡住（x1,y1→x2,y2，半径按 2r+pad 计算） */
function pathClear(balls, x1, y1, x2, y2, excludeNums, pad = 2) {
  const rr = T.ballR * 2 + pad;
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.sqrt(dx * dx + dy * dy);
  if (len < 1) return true;
  const ux = dx / len, uy = dy / len;
  for (const b of balls) {
    if (b.potted || excludeNums.indexOf(b.num) >= 0) continue;
    const ox = b.x - x1, oy = b.y - y1;
    const proj = ox * ux + oy * uy;
    if (proj < -T.ballR || proj > len + T.ballR) continue;
    const px = x1 + ux * clamp(proj, 0, len);
    const py = y1 + uy * clamp(proj, 0, len);
    const ddx = b.x - px, ddy = b.y - py;
    if (ddx * ddx + ddy * ddy < rr * rr) return false;
  }
  return true;
}

/** 是否在袋口附近（袋口捕获范围内） */
function inPocketZone(x, y) {
  const P = [[0, 0], [T.clothW / 2, 0], [T.clothW, 0], [0, T.clothH], [T.clothW / 2, T.clothH], [T.clothW, T.clothH]];
  for (const p of P) {
    const dx = x - p[0], dy = y - p[1];
    if (dx * dx + dy * dy < 42 * 42) return true;
  }
  return false;
}

/**
 * 选杆：返回 {angle, power, spin:{x,y}}；无解时返回安全球
 * physics: Physics 实例；ownNums(state)：当前合法目标球号集合
 */
export function planShot(physics, legalNums, skill) {
  const cue = physics.cue;
  const balls = physics.balls;
  const targets = balls.filter((b) => !b.potted && b.num !== 0 && legalNums.indexOf(b.num) >= 0);
  const POCKETS = [[0, 0], [T.clothW / 2, 0], [T.clothW, 0], [0, T.clothH], [T.clothW / 2, T.clothH], [T.clothW, T.clothH]];

  let best = null;
  for (const b of targets) {
    for (const pk of POCKETS) {
      // 球→袋 方向
      let tx = pk[0] - b.x, ty = pk[1] - b.y;
      const dp = Math.sqrt(tx * tx + ty * ty);
      if (dp < 1) continue;
      tx /= dp; ty /= dp;
      // 假想球位
      const gx = b.x - tx * T.ballR * 2, gy = b.y - ty * T.ballR * 2;
      // 白球→假想球
      let cx = gx - cue.x, cy = gy - cue.y;
      const dc = Math.sqrt(cx * cx + cy * cy);
      if (dc < 1) continue;
      cx /= dc; cy /= dc;
      // 切角：>78° 放弃
      const cut = Math.acos(clamp(cx * tx + cy * ty, -1, 1));
      if (cut > 1.36) continue;
      // 通 路 检查
      if (!pathClear(balls, cue.x, cue.y, gx, gy, [0, b.num])) continue;
      if (!pathClear(balls, b.x, b.y, pk[0], pk[1], [0, b.num], 0)) continue;
      // 避开袋口区误判（假想球位太贴袋直接视为可进）
      const score = (Math.cos(cut) * Math.cos(cut)) / (dc + dp * 1.4);
      const power = clamp((dc * 0.85 + dp * 1.55 + 260) / Math.max(0.35, Math.cos(cut)), 420, window.BP_CONFIG.physics.maxPower);
      if (!best || score > best.score) {
        best = { score, angle: Math.atan2(cy, cx), power, cut };
      }
    }
  }

  if (best) {
    return {
      angle: best.angle + gauss() * skill.angleErr,
      power: clamp(best.power * (1 + gauss() * skill.powerErr), 380, window.BP_CONFIG.physics.maxPower),
      spin: {
        x: (Math.random() < skill.spinUse ? (Math.random() < 0.5 ? -0.5 : 0.5) : 0),
        y: (Math.random() < skill.spinUse ? (Math.random() < 0.6 ? 0.45 : -0.45) : 0),
      },
    };
  }

  /* ---- 安全球：轻推最近的本方球 ---- */
  let near = null, nd = Infinity;
  for (const b of targets) {
    const d = dist(cue.x, cue.y, b.x, b.y);
    if (d < nd) { nd = d; near = b; }
  }
  if (near) {
    return {
      angle: Math.atan2(near.y - cue.y, near.x - cue.x) + gauss() * skill.angleErr * 0.5,
      power: clamp(nd * 1.5 + 160, 300, 900),
      spin: { x: 0, y: 0 },
    };
  }
  // 没有目标球：朝台心打
  return { angle: Math.atan2(T.clothH / 2 - cue.y, T.clothW / 2 - cue.x), power: 500, spin: { x: 0, y: 0 } };
}

/** 自由球摆位：把白球放在「袋→球延长线」上的直球点，失败则找台面空位 */
export function planBallInHand(physics, legalNums, skill) {
  const balls = physics.balls;
  const targets = balls.filter((b) => !b.potted && b.num !== 0 && legalNums.indexOf(b.num) >= 0);
  const POCKETS = [[0, 0], [T.clothW / 2, 0], [T.clothW, 0], [0, T.clothH], [T.clothW / 2, T.clothH], [T.clothW, T.clothH]];
  let best = null;

  for (const b of targets) {
    for (const pk of POCKETS) {
      let tx = b.x - pk[0], ty = b.y - pk[1];
      const d = Math.sqrt(tx * tx + ty * ty);
      if (d < 1) continue;
      tx /= d; ty /= d;
      for (const back of [170, 230, 300]) {
        const px = b.x + tx * back, py = b.y + ty * back;
        if (px < T.ballR + 2 || px > T.clothW - T.ballR - 2 || py < T.ballR + 2 || py > T.clothH - T.ballR - 2) continue;
        if (inPocketZone(px, py)) continue;
        // 摆点不能与其他球重叠，且通路畅通
        let ok = true;
        for (const o of balls) {
          if (o.potted || o.num === 0) continue;
          const dd = dist(px, py, o.x, o.y);
          if (dd < T.ballR * 2.2) { ok = false; break; }
        }
        if (!ok) continue;
        if (!pathClear(balls, px, py, b.x, b.y, [0, b.num])) continue;
        const score = 1 / (back + d * 1.2);
        if (!best || score > best.score) best = { x: px, y: py, score };
      }
    }
  }
  if (best) return { x: best.x, y: best.y };

  // 兜底：台面中心附近随机找空位
  for (let i = 0; i < 60; i++) {
    const px = T.clothW * (0.3 + Math.random() * 0.4);
    const py = T.clothH * (0.25 + Math.random() * 0.5);
    let ok = true;
    for (const o of balls) {
      if (o.potted || o.num === 0) continue;
      if (dist(px, py, o.x, o.y) < T.ballR * 2.2) { ok = false; break; }
    }
    if (ok) return { x: px, y: py };
  }
  return { x: T.clothW / 2, y: T.clothH / 2 };
}
