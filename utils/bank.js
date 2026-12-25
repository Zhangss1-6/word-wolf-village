// 题库检索与「不重复轮换」抽题引擎
const QUESTIONS = require('./questions');
const db = require('./db');

const BY_ID = {};
QUESTIONS.forEach((item) => { BY_ID[item.id] = item; });

const UNIT_KEYWORDS = {
  noun: ['名词', '复数', '单数', '不可数', '代词', '物主', '人称', '反身', '不定代词', '冠词', 'a/an', 'an +', '定冠词', '零冠词', 'both', '量词', 'a pair of'],
  tense: ['时态', '一般现在', '现在进行', '一般过去', '一般将来', 'there be', '就近', '助动词', 'be + doing', 'Did', 'does', '频度', 'will', '将来计划', '过去经历', '过去活动', '天气预测']
};

function getById(id) {
  return BY_ID[id] || null;
}

function getAll() {
  return QUESTIONS;
}

function shuffle(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

function inUnit(item, unit) {
  if (!unit || unit === 'free' || unit === 'exam') return true;
  if (unit === 'dialogue') return item.m === 'dialogue';
  if (unit === 'sentence') return item.m === 'sentence' || (item.m === 'grammar' && /感叹句|祈使句/.test(item.tp));
  if (unit === 'word') return item.m === 'word';
  if (unit === 'noun' || unit === 'tense') {
    const kws = UNIT_KEYWORDS[unit] || [];
    return kws.some((k) => item.tp.indexOf(k) !== -1 || item.sub.indexOf(k) !== -1);
  }
  return true;
}

function matchesLevel(item, level) {
  if (!level) return true;
  return item.l === level;
}

function matchCandidate(item, opts) {
  const exclude = opts.excludeIds || [];
  if (exclude.indexOf(item.id) !== -1) return false;
  if (opts.role && item.r.indexOf(opts.role) === -1) return false;
  if (opts.module && item.m !== opts.module) return false;
  if (opts.level && !matchesLevel(item, opts.level)) return false;
  if (opts.topic && item.tp !== opts.topic) return false;
  if (!inUnit(item, opts.unit)) return false;
  if (opts.onlyWrong === true) return true;
  return true;
}

// 按「未做过的优先 + 已做过的轮回复用」排序，保证连续抽题不重复
function rotatePick(pool, count, seen) {
  const fresh = [];
  const used = [];
  pool.forEach((item) => {
    if (seen.indexOf(item.id) === -1) fresh.push(item);
    else used.push(item);
  });
  return shuffle(fresh).concat(shuffle(used)).slice(0, count);
}

/**
 * 抽题：优先精确匹配，逐级放宽，保证一定返回可用题目
 * opts: { role, module, level, unit, count, excludeIds, exactLevel, onlyWrong, wrongIds }
 */
function pick(opts) {
  const o = opts || {};
  const count = o.count || 1;
  const seen = db.getState().seenQuestionIds || [];
  const exclude = o.excludeIds || [];
  let pool = QUESTIONS.filter((item) => matchCandidate(item, o));

  // 若有错题子集限制，先在错题范围内抽
  if (o.onlyWrong && Array.isArray(o.wrongIds)) {
    pool = pool.filter((item) => o.wrongIds.indexOf(item.id) !== -1);
  }

  // 精确匹配不足时逐级放宽：先放宽难度，再放宽身份/单元
  if (pool.length < count && o.level && !o.exactLevel) {
    const relaxed = QUESTIONS.filter((item) => {
      if (exclude.indexOf(item.id) !== -1) return false;
      if (o.role && item.r.indexOf(o.role) === -1) return false;
      if (o.module && item.m !== o.module) return false;
      if (!inUnit(item, o.unit)) return false;
      return true;
    });
    pool = relaxed;
  }
  if (pool.length < count && o.role && !o.strictRole) {
    const relaxed = QUESTIONS.filter((item) => {
      if (exclude.indexOf(item.id) !== -1) return false;
      if (o.module && item.m !== o.module) return false;
      if (!inUnit(item, o.unit)) return false;
      return true;
    });
    pool = relaxed;
  }
  if (pool.length < count && o.unit && o.unit !== 'free' && !o.strictUnit) {
    const relaxed = QUESTIONS.filter((item) => {
      if (exclude.indexOf(item.id) !== -1) return false;
      if (o.module && item.m !== o.module) return false;
      if (o.role && item.r.indexOf(o.role) === -1) return false;
      return true;
    });
    pool = pool.concat(relaxed.filter((x) => pool.indexOf(x) === -1));
  }

  return rotatePick(pool, count, seen);
}

function pickOne(opts) {
  const list = pick(opts);
  return list.length ? list[0] : null;
}

// 终极猎狼局：按四大板块均衡组卷 20 题（不重复）
function buildExamPaper(level) {
  const seen = db.getState().seenQuestionIds || [];
  const plan = [
    { m: 'word', count: 5 },
    { m: 'grammar', count: 6 },
    { m: 'sentence', count: 5 },
    { m: 'dialogue', count: 4 }
  ];
  const used = [];
  const paper = [];
  plan.forEach((group) => {
    const pool = QUESTIONS.filter((item) => item.m === group.m && used.indexOf(item.id) === -1);
    paper.push.apply(paper, rotatePick(pool, group.count, seen));
    paper.forEach((p) => { if (used.indexOf(p.id) === -1) used.push(p.id); });
  });
  if (level === 'hard') {
    // 冲刺模式用高难题库优先替换
    const hardPool = shuffle(QUESTIONS.filter((q) => q.l === 'hard'));
    for (let i = 0; i < paper.length && i < 8; i++) {
      const cand = hardPool.find((h) => h.m === paper[i].m && used.indexOf(h.id) === -1 && seen.indexOf(h.id) === -1);
      if (cand) {
        used.splice(used.indexOf(paper[i].id), 1);
        paper[i] = cand;
        used.push(cand.id);
      }
    }
  }
  return shuffle(paper);
}

function getBankStats() {
  const stats = { total: QUESTIONS.length, byModule: {}, byLevel: {}, byRole: {} };
  QUESTIONS.forEach((item) => {
    stats.byModule[item.m] = (stats.byModule[item.m] || 0) + 1;
    stats.byLevel[item.l] = (stats.byLevel[item.l] || 0) + 1;
    item.r.forEach((r) => { stats.byRole[r] = (stats.byRole[r] || 0) + 1; });
  });
  return stats;
}

module.exports = {
  getAll, getById, pick, pickOne, buildExamPaper, inUnit, getBankStats, shuffle
};
