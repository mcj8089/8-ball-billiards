/* 多语言：语言由 config/game.config.js 控制，页面内不提供切换按钮 */
const CFG = window.BP_CONFIG;

export const i18n = {
  lang: 'en',

  init() {
    this.lang = (CFG.language === 'zh') ? 'zh' : 'en';
    document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
  },

  /** 对手名等富文本取值 */
  pick(obj) {
    if (!obj) return '';
    return obj[this.lang] || obj.en || '';
  },

  t(key, vars) {
    let s = (window.BP_LOCALES[this.lang] || window.BP_LOCALES.en)[key]
      || window.BP_LOCALES.en[key] || key;
    if (vars) for (const k in vars) s = s.replace('{' + k + '}', vars[k]);
    return s;
  },

  apply(root) {
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach((n) => { n.textContent = this.t(n.getAttribute('data-i18n')); });
    scope.querySelectorAll('[data-i18n-ph]').forEach((n) => { n.setAttribute('placeholder', this.t(n.getAttribute('data-i18n-ph'))); });
  },
};
