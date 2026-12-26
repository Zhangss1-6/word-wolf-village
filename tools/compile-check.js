// 编译级静态校验：模拟微信开发者工具编译阶段的常见拦截项
// 覆盖 WXML 标签树 / 插值表达式、WXSS 括号、组件注册、页面配置、wx API、资源格式
const fs = require('fs');
const path = require('path');

const ROOT = path.dirname(__dirname);
const errors = [];
const warns = [];
let checked = 0;

function walk(dir, out) {
  fs.readdirSync(dir).forEach((name) => {
    if (['tools', '.git', '.workbuddy'].includes(name)) return;
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  });
  return out;
}
const files = walk(ROOT, []);
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');

// ---------- 1. WXML 标签树 ----------
const VOID_TAGS = new Set(['image', 'input', 'icon', 'import', 'include', 'wxs', 'slot', 'br', 'hr']);
const WXML_COMPONENT_TAGS = new Set(['view', 'text', 'image', 'button', 'block', 'scroll-view', 'swiper',
  'swiper-item', 'navigator', 'form', 'input', 'textarea', 'picker', 'slider', 'switch', 'checkbox',
  'checkbox-group', 'radio', 'radio-group', 'progress', 'icon', 'canvas', 'template', 'import',
  'include', 'wxs', 'slot', 'label', 'movable-view', 'movable-area', 'cover-view', 'cover-image',
  'rich-text', 'open-data', 'web-view', 'camera', 'map', 'audio', 'video', 'ad', 'official-account']);

files.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  const txt = fs.readFileSync(f, 'utf8');
  const stack = [];
  const tagRe = /<!--[\s\S]*?-->|<(\/?)([A-Za-z][\w-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = tagRe.exec(txt))) {
    if (m[0].startsWith('<!--')) continue;
    checked++;
    const closing = m[1] === '/';
    const tag = m[2];
    const attrs = m[3] || '';
    const selfClose = m[4] === '/';
    if (closing) {
      const last = stack.pop();
      if (last !== tag) errors.push(`WXML 标签未正确闭合: ${rel(f)} 期望 </${last}> 实际 </${tag}>`);
    } else if (!selfClose && !VOID_TAGS.has(tag)) {
      stack.push(tag);
    }
    // 插值表达式括号平衡
    const interp = attrs.match(/\{\{([\s\S]*?)\}\}/g) || [];
    interp.forEach((e) => {
      checked++;
      const body = e.slice(2, -2);
      let bal = 0;
      for (const c of body) { if (c === '(') bal++; if (c === ')') bal--; if (bal < 0) break; }
      if (bal !== 0) errors.push(`WXML 插值括号不平衡: ${rel(f)} -> ${e}`);
      // WXML 支持 === / && / || / 三元；仅拦截真正的 JS 语句语法
      if (/=>|\bnew\b|\bfunction\b|\bvar\b|\blet\b|\bconst\b|\breturn\b|;/.test(body)) {
        errors.push(`WXML 插值含不支持语法: ${rel(f)} -> ${e}`);
      }
    });
    // 组件标签大小写与拼写
    if (tag.includes('_')) errors.push(`WXML 标签名含下划线: ${rel(f)} -> ${tag}`);
    // wx 指令属性合法性
    const wxAttrs = attrs.match(/\b(wx|bind|capture-bind|catch|mut-bind|catchtouchmove)[:-][\w:-]+/g) || [];
    wxAttrs.forEach((a) => {
      checked++;
      if (/^wx:/.test(a) && !/^wx:(for|for-item|for-index|key|if|elif|else|show|model)$/.test(a)) {
        errors.push(`WXML 未知 wx 指令: ${rel(f)} -> ${a}`);
      }
    });
  }
  if (stack.length) errors.push(`WXML 存在未闭合标签: ${rel(f)} -> ${stack.join(',')}`);
  // 标签是否为基础组件或已注册自定义组件
  const pageJson = f.replace(/\.wxml$/, '.json');
  const using = fs.existsSync(pageJson) ? (JSON.parse(fs.readFileSync(pageJson, 'utf8')).usingComponents || {}) : {};
  const custom = Object.keys(using);
  const tags = [...txt.matchAll(/<([A-Za-z][\w-]*)/g)].map((x) => x[1]);
  tags.forEach((t) => {
    checked++;
    if (!WXML_COMPONENT_TAGS.has(t) && !custom.includes(t) && !/^[a-z]+-[a-z]+$/.test(t)) {
      warns.push(`WXML 可能的未注册标签: ${rel(f)} -> ${t}`);
    }
  });
});

// ---------- 2. WXSS 括号与常见编译拦截 ----------
files.filter((f) => f.endsWith('.wxss')).forEach((f) => {
  const txt = fs.readFileSync(f, 'utf8');
  checked++;
  let bal = 0;
  for (const c of txt) { if (c === '{') bal++; if (c === '}') bal--; if (bal < 0) { errors.push(`WXSS 括号多余: ${rel(f)}`); break; } }
  if (bal !== 0) errors.push(`WXSS 括号不平衡: ${rel(f)} 差值 ${bal}`);
  if (/@import\s+["']https?:/.test(txt)) errors.push(`WXSS 不支持远程 @import: ${rel(f)}`);
  if (/url\(["']?https?:/.test(txt)) errors.push(`WXSS 不支持远程 url(): ${rel(f)}`);
  if (/position:\s*fixed/.test(txt) && /z-index:\s*99999/.test(txt)) warns.push(`WXSS 异常层级: ${rel(f)}`);
});

// ---------- 3. 页面 / 组件配置 ----------
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const allJson = files.filter((f) => f.endsWith('.json'));
allJson.forEach((f) => {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  checked++;
  const using = j.usingComponents || {};
  Object.keys(using).forEach((name) => {
    checked++;
    let p = using[name];
    if (p.startsWith('/')) p = path.join(ROOT, p);
    else p = path.resolve(path.dirname(f), p);
    ['js', 'wxml', 'json'].forEach((ext) => {
      if (!fs.existsSync(p + '.' + ext)) errors.push(`组件文件缺失: ${rel(f)} -> ${using[name]}.${ext}`);
    });
  });
  if (f.endsWith('.json') && /pages|components/.test(rel(f))) {
    if (j.component === true && !fs.existsSync(f.replace(/\.json$/, '.wxml'))) errors.push(`自定义组件缺少 wxml: ${rel(f)}`);
  }
});

// ---------- 4. 资源格式与体积 ----------
const pngs = files.filter((f) => f.toLowerCase().endsWith('.png'));
pngs.forEach((f) => {
  checked++;
  const b = fs.readFileSync(f);
  if (b.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') errors.push(`PNG 文件头非法: ${rel(f)}`);
  if (rel(f).includes('/icons/') && b.length > 40 * 1024) errors.push(`Tab 图标超过 40KB: ${rel(f)} ${b.length}`);
});
const mp3s = files.filter((f) => f.endsWith('.mp3'));
mp3s.forEach((f) => {
  checked++;
  const b = fs.readFileSync(f);
  if (!(b[0] === 0xff || (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33))) warns.push(`MP3 头可疑: ${rel(f)}`);
  if (b.length < 300) errors.push(`音频文件疑似空: ${rel(f)}`);
});

// ---------- 5. wx API 白名单（基础库 2.x 常用） ----------
const ALLOWED_WX = new Set([
  'getStorageSync', 'setStorageSync', 'removeStorageSync', 'clearStorageSync', 'getStorageInfoSync',
  'createInnerAudioContext', 'showToast', 'showModal', 'showLoading', 'hideLoading', 'hideToast',
  'navigateTo', 'redirectTo', 'switchTab', 'reLaunch', 'navigateBack', 'setNavigationBarTitle',
  'getSystemInfoSync', 'getWindowInfo', 'getLaunchOptionsSync', 'getEnterOptionsSync',
  'vibrateShort', 'setClipboardData', 'shareAppMessage', 'showShareMenu', 'hideShareMenu',
  'onShareAppMessage', 'createSelectorQuery', 'pageScrollTo', 'request', 'getStorage', 'setStorage',
  'onNetworkStatusChange', 'getNetworkType', 'canIUse', 'nextTick', 'createAnimation',
  'setStorageSync', 'getAccountInfoSync', 'getUpdateManager', 'showActionSheet', 'previewImage'
]);
files.filter((f) => f.endsWith('.js') && !rel(f).startsWith('tools/')).forEach((f) => {
  const txt = fs.readFileSync(f, 'utf8');
  [...txt.matchAll(/\bwx\.([A-Za-z0-9_]+)\s*\(/g)].forEach((m) => {
    checked++;
    if (!ALLOWED_WX.has(m[1])) warns.push(`wx API 需确认基础库支持: ${rel(f)} -> wx.${m[1]}`);
  });
});

// ---------- 6. 包体积（主包 2MB 限制） ----------
let total = 0;
files.forEach((f) => { total += fs.statSync(f).size; });
checked++;
if (total > 2 * 1024 * 1024) errors.push(`主包超过 2MB: ${(total / 1024 / 1024).toFixed(2)}MB`);

console.log(`编译级检查项: ${checked} | 主包体积: ${(total / 1024 / 1024).toFixed(3)}MB | PNG: ${pngs.length} | MP3: ${mp3s.length}`);
if (warns.length) { console.log(`提示 ${warns.length} 条:`); [...new Set(warns)].slice(0, 20).forEach((w) => console.log('  ! ' + w)); }
if (errors.length) {
  console.log(`发现 ${errors.length} 个编译阻断问题:`);
  [...new Set(errors)].slice(0, 40).forEach((e) => console.log(' - ' + e));
  process.exit(1);
} else {
  console.log('编译级静态校验全部通过 ✓');
}
