/* ============================================================
 * 域名锁：仅白名单域名可正常运行
 * 其他域名加载完成后等待 3 秒自动跳转 redirectUrl
 * ============================================================ */
window.BP_DOMAINS = {
  whitelist: [
    'localhost', '127.0.0.1', '::1',
    'pipygames.com', 'www.pipygames.com',
  ],
  redirectUrl: 'https://pipygames.com',
  redirectDelay: 3000,        // 毫秒
  allowFileProtocol: true,    // 本地双击 single.html 调试放行
};
