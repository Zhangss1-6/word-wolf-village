// 工程自检：JSON 严格性、静态文件路径、WXML 事件绑定、对局引擎稳定性
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = path.dirname(__dirname);
const errors = [];
let checked = 0;

function walk(dir, out) {
  fs.readdirSync(dir).forEach((name) => {
    if (name === 'tools' || name === '.git' || name === '.workbuddy') return;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  });
  return out;
}

const files = walk(ROOT, []);

// 1. JS 语法 + JSON 严格解析
files.forEach((f) => {
  const rel = path.relative(ROOT, f);
  checked++;
  if (f.endsWith('.js')) {
    try { cp.execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { errors.push('JS 语法错误: ' + rel + ' ' + e.stderr.toString().slice(0, 200)); }
  }
  if (f.endsWith('.json')) {
    try { JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { errors.push('JSON 格式错误: ' + rel + ' ' + e.message); }
  }
});

// 2. 静态资源路径存在性
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
appJson.pages.forEach((p) => {
  ['js', 'wxml', 'wxss', 'json'].forEach((ext) => {
    const f = path.join(ROOT, p + '.' + ext);
    checked++;
    if (!fs.existsSync(f)) errors.push('缺少页面文件: ' + p + '.' + ext);
  });
});
appJson.tabBar.list.forEach((t) => {
  [t.iconPath, t.selectedIconPath].forEach((icon) => {
    checked++;
    if (!icon.startsWith('/') || !fs.existsSync(path.join(ROOT, icon))) errors.push('缺少 Tab 图标: ' + icon);
    if (appJson.pages.indexOf(t.pagePath) === -1) errors.push('Tab 页面未注册: ' + t.pagePath);
  });
});
files.filter((f) => f.endsWith('.wxml')).forEach((f) => {
  const txt = fs.readFileSync(f, 'utf8');
  const re = /src="(\/assets\/[^"]+)"/g;
  let m;
  while ((m = re.exec(txt))) {
    checked++;
    if (m[1].indexOf("{{") === -1 && !fs.existsSync(path.join(ROOT, m[1]))) errors.push('WXML 资源不存在: ' + path.relative(ROOT, f) + ' -> ' + m[1]);
  }
  const handlers = /bind(?:tap|submit|close|change)="([A-Za-z0-9_]+)"/g;
  const jsFile = f.replace(/\.wxml$/, '.js');
  const jsTxt = fs.existsSync(jsFile) ? fs.readFileSync(jsFile, 'utf8') : '';
  while ((m = handlers.exec(txt))) {
    checked++;
    if (!new RegExp('\\b' + m[1] + '\\s*\\(').test(jsTxt) && !new RegExp('\\b' + m[1] + ':').test(jsTxt)) {
      errors.push('WXML 事件缺少处理函数: ' + path.relative(ROOT, f) + ' -> ' + m[1]);
    }
  }
});

// 3. 题库与音频索引一致性
const bank = require(path.join(ROOT, 'utils', 'questions'));
const audioMap = require(path.join(ROOT, 'utils', 'audio-map'));
const audio = require(path.join(ROOT, 'utils', 'audio'));
const ids = new Set();
bank.forEach((q) => {
  checked++;
  if (ids.has(q.id)) errors.push('题库 ID 重复: ' + q.id);
  ids.add(q.id);
  if (!q.o || q.o.length < 2 || q.k < 0 || q.k >= q.o.length) errors.push('题目选项/答案非法: ' + q.id);
  if (!q.e || !q.d) errors.push('题目缺少解析: ' + q.id);
  const t = audio.textForQuestion(q);
  if (t && !audioMap[audio.keyForText(t)]) errors.push('缺少题干朗读音频: ' + q.id);
  if (q.m === 'word' && q.sub === '听音选词') {
    q.o.forEach((o) => { if (!audioMap[audio.keyForText(o)]) errors.push('缺少听音选项音频: ' + o); });
  }
});

// 4. 模拟 wx 存储并跑完整对局引擎
const store = {};
global.wx = {
  getStorageSync: (k) => store[k],
  setStorageSync: (k, v) => { store[k] = JSON.parse(JSON.stringify(v)); },
  removeStorageSync: (k) => { delete store[k]; },
  createInnerAudioContext: () => ({ play() {}, stop() {}, destroy() {}, onEnded() {}, onError() {} })
};
require(path.join(ROOT, 'utils', 'db')).init();
const game = require(path.join(ROOT, 'utils', 'game'));
const { BASE_BOARD } = require(path.join(ROOT, 'utils', 'constants'));
const roles = ['wolf', 'prophet', 'witch', 'hunter', 'guard', 'villager'];
const levels = ['easy', 'standard', 'hard'];
let games = 0;
let maxSteps = 0;

roles.forEach((role) => levels.forEach((level) => {
  for (let round = 0; round < 2; round++) {
    const st = game.createGame({ playerRole: role, difficulty: level, studyMode: true });
    checked++;
    if (st.seats.length !== 9) errors.push('板子人数不是 9: ' + st.seats.length);
    const counts = {};
    st.seats.forEach((s) => { counts[s.role] = (counts[s.role] || 0) + 1; });
    BASE_BOARD.forEach((r) => {
      if ((counts[r] || 0) !== BASE_BOARD.filter((x) => x === r).length) errors.push('板子角色构成错误: ' + r);
    });
    if (st.seats.filter((s) => s.isPlayer).length !== 1) errors.push('玩家座位数量异常');
    if (st.seats.find((s) => s.isPlayer).role !== role) errors.push('玩家身份不匹配');

    let guard = 0;
    while (st.phase !== 'gameover' && guard < 200) {
      guard++;
      maxSteps = Math.max(maxSteps, guard);
      if (st.phase === 'night') {
        const step = game.currentStep(st);
        if (!step) { game.finishNight(st); continue; }
        const actor = game.actorForStep(st, step);
        const isPlayer = !!(actor && actor.isPlayer);
        let payload = {};
        if (isPlayer) {
          const q = game.questionForStep(st, step);
          if (!q) errors.push('无法抽题: ' + step.key);
          else {
            if (st.usedQuestions.filter((x) => x === q.id).length > 1) errors.push('单局题目重复: ' + q.id);
            payload = { question: q, correct: round % 2 === 0 };
          }
        }
        if (step.needTarget) {
          const targets = game.validTargetNos(st, step);
          payload.targetNo = targets[Math.floor(Math.random() * targets.length)];
        }
        game.resolveStep(st, payload);
      } else if (st.phase === 'hunter_check') {
        const act = game.hunterShouldShoot(st);
        if (act === 'player_quiz') {
          const q = game.questionForStep(st, { key: 'hunter_shot', role: 'hunter' });
          game.resolveHunter(st, act, { question: q, correct: round % 2 === 0 });
        } else {
          game.resolveHunter(st, act);
        }
      } else if (st.phase === 'hunter_target') {
        const targets = game.validTargetNos(st, { key: 'hunter_shot' });
        game.resolveHunterTarget(st, targets[0]);
      } else if (st.phase === 'day') {
        const cand = game.aliveSeats(st).find((s) => !s.isPlayer);
        if (cand) game.setPlayerSpeech(st, 0, cand.no);
        st.phase = 'vote';
      } else if (st.phase === 'vote') {
        const cand = game.aliveSeats(st).filter((s) => !s.isPlayer);
        game.castVote(st, cand.length ? cand[0].no : 1);
      } else if (st.phase === 'vote_result') {
        game.continueAfterVote(st);
      }
    }
    if (st.phase !== 'gameover') errors.push('对局未能正常结束: ' + role + '/' + level);
    games++;
  }
}));

console.log('检查项:', checked, '| 模拟对局:', games, '| 最大状态步数:', maxSteps);
if (errors.length) {
  console.log('发现 ' + errors.length + ' 个问题:');
  errors.slice(0, 40).forEach((e) => console.log(' - ' + e));
  process.exit(1);
} else {
  console.log('全部通过 ✓');
}
