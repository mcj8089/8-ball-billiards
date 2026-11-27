/* 域名锁：仅白名单域名可运行，其他域名加载完成后 3 秒跳转 pipygames.com */
import { i18n } from './i18n.js';

export function initDomainGuard() {
  const cfg = window.BP_DOMAINS;
  if (!cfg) return true;

  let host = location.hostname.toLowerCase();
  // file:// 协议本地调试放行（single.html 双击场景）
  if (location.protocol === 'file:' && cfg.allowFileProtocol) return true;
  if (host.startsWith('www.')) host = host.slice(4);

  const ok = cfg.whitelist.some((d) => host === d.toLowerCase() || host.endsWith('.' + d.toLowerCase()));
  if (ok) return true;

  // 非白名单域名 → 遮罩提示 + 倒计时跳转
  showRedirectOverlay(cfg);
  setTimeout(() => {
    try { top.location.href = cfg.redirectUrl; } catch (e) { location.href = cfg.redirectUrl; }
  }, cfg.redirectDelay || 3000);
  return false;
}

function showRedirectOverlay(cfg) {
  const ov = document.createElement('div');
  ov.id = 'domain-block';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:radial-gradient(120% 120% at 50% 0%,#1d3b46,#0a1518);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f2f7f7;font-family:Arial,sans-serif;text-align:center;padding:24px;';
  const secs = Math.ceil((cfg.redirectDelay || 3000) / 1000);
  ov.innerHTML =
    '<div style="width:96px;height:96px;margin-bottom:22px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#3a3f44,#101315 70%);display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:900;color:#fff;border:4px solid #caa64a;box-shadow:0 14px 44px rgba(0,0,0,.6), inset 0 2px 6px rgba(255,255,255,.18)">8</div>' +
    '<div style="font-size:20px;font-weight:700;margin-bottom:10px">' + i18n.t('domainMsg') + '</div>' +
    '<div style="font-size:14px;opacity:.75">' + cfg.redirectUrl + ' &middot; <span id="domain-cd">' + secs + 's</span></div>';
  document.body.appendChild(ov);
  let left = secs;
  const timer = setInterval(() => {
    left--; const n = document.getElementById('domain-cd');
    if (n) n.textContent = left + 's';
    if (left <= 0) clearInterval(timer);
  }, 1000);
}
