// 本地离线数据库（基于 wx.Storage 的结构化数据仓库）
// 保存：用户进度、错题、星币、段位、成就、题目轮换、对局历史
const { ACHIEVEMENTS, RANKS, REWARDS } = require('./constants');

const STORAGE_KEY = 'xsc_english_werewolf_db_v1';
const SCHEMA_VERSION = 1;

let state = null;

function defaultState() {
  return {
    version: SCHEMA_VERSION,
    profile: {
      coins: 0,
      exp: 0,
      gamesPlayed: 0,
      gamesWon: 0,
      totalAnswered: 0,
      totalCorrect: 0,
      currentStreak: 0,
      bestStreak: 0,
      wordStreak: 0,
      hardCorrectTotal: 0,
      unlocked: {
        card: ['classic'],
        avatar: ['default'],
        scene: ['day']
      },
      equipped: {
        card: 'classic',
        avatar: 'default',
        scene: 'day'
      },
      settings: {
        difficulty: 'standard',
        studyMode: true,
        audio: true,
        role: 'villager'
      }
    },
    wrongQuestions: [],
    seenQuestionIds: [],
    questionStats: {},
    masteredPoints: [],
    achievements: [],
    unitProgress: {
      unlocked: 1,
      cleared: []
    },
    examHistory: [],
    gameHistory: []
  };
}

function normalize(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;
  const merged = {
    ...base,
    ...raw,
    profile: {
      ...base.profile,
      ...(raw.profile || {}),
      unlocked: { ...base.profile.unlocked, ...((raw.profile && raw.profile.unlocked) || {}) },
      equipped: { ...base.profile.equipped, ...((raw.profile && raw.profile.equipped) || {}) },
      settings: { ...base.profile.settings, ...((raw.profile && raw.profile.settings) || {}) }
    },
    unitProgress: { ...base.unitProgress, ...(raw.unitProgress || {}) }
  };
  if (!Array.isArray(merged.wrongQuestions)) merged.wrongQuestions = [];
  if (!Array.isArray(merged.seenQuestionIds)) merged.seenQuestionIds = [];
  if (!Array.isArray(merged.masteredPoints)) merged.masteredPoints = [];
  if (!Array.isArray(merged.achievements)) merged.achievements = [];
  if (!merged.questionStats || typeof merged.questionStats !== 'object') merged.questionStats = {};
  if (!Array.isArray(merged.examHistory)) merged.examHistory = [];
  if (!Array.isArray(merged.gameHistory)) merged.gameHistory = [];
  return merged;
}

function init() {
  if (state) return state;
  try {
    const raw = wx.getStorageSync(STORAGE_KEY);
    state = normalize(raw);
  } catch (e) {
    state = defaultState();
  }
  save();
  return state;
}

function getState() {
  return init();
}

function save() {
  try {
    wx.setStorageSync(STORAGE_KEY, state);
  } catch (e) {
    console.error('[db] save failed', e);
  }
  return state;
}

function update(mutator) {
  const s = init();
  if (typeof mutator === 'function') mutator(s);
  save();
  return s;
}

function getRank(exp) {
  const v = Number(exp || 0);
  for (let i = RANKS.length - 1; i >= 0; i--) {
    if (v >= RANKS[i].minExp) return RANKS[i];
  }
  return RANKS[0];
}

function addCoins(amount, expAmount) {
  return update((s) => {
    s.profile.coins = Math.max(0, (s.profile.coins || 0) + (amount || 0));
    s.profile.exp = Math.max(0, (s.profile.exp || 0) + (expAmount || 0));
  });
}

function hasAchievement(id) {
  return init().achievements.indexOf(id) !== -1;
}

function grantAchievement(id) {
  const s = init();
  if (s.achievements.indexOf(id) !== -1) return null;
  const def = ACHIEVEMENTS.find((a) => a.id === id);
  if (!def) return null;
  s.achievements.push(id);
  s.profile.coins += def.coin;
  s.profile.exp += 5;
  save();
  return def;
}

// 记录一次答题，返回 { newAchievements, coins, exp }
function recordAnswer(info) {
  const s = init();
  const qid = info.qid;
  const correct = !!info.correct;
  const level = info.level || 'standard';
  const module = info.module || 'word';
  const topic = info.topic || '';
  const coinMap = { easy: 1, standard: 2, hard: 3 };
  const expMap = { easy: 1, standard: 2, hard: 3 };
  const coins = correct ? (coinMap[level] || 2) : 0;
  const exp = correct ? (expMap[level] || 2) : 0;

  s.profile.totalAnswered += 1;
  if (correct) {
    s.profile.totalCorrect += 1;
    s.profile.currentStreak += 1;
    s.profile.bestStreak = Math.max(s.profile.bestStreak, s.profile.currentStreak);
    s.profile.coins += coins;
    s.profile.exp += exp;
    if (module === 'word') {
      s.profile.wordStreak += 1;
    } else {
      s.profile.wordStreak = 0;
    }
    if (level === 'hard') s.profile.hardCorrectTotal += 1;
    removeWrongInternal(s, qid);
    if (topic) markMasteredPoint(s, topic, true);
  } else {
    s.profile.currentStreak = 0;
    s.profile.wordStreak = 0;
    addWrongInternal(s, qid);
    if (topic) markMasteredPoint(s, topic, false);
  }

  if (!s.seenQuestionIds.includes(qid)) {
    s.seenQuestionIds.push(qid);
    if (s.seenQuestionIds.length > 1200) s.seenQuestionIds = s.seenQuestionIds.slice(-800);
  }

  const stat = s.questionStats[qid] || { asked: 0, correct: 0, streak: 0 };
  stat.asked += 1;
  stat.correct += correct ? 1 : 0;
  stat.streak = correct ? stat.streak + 1 : 0;
  stat.lastAt = Date.now();
  s.questionStats[qid] = stat;

  const newAchievements = [];
  if (s.profile.wordStreak >= 10) {
    const a = grantAchievement('word_master');
    if (a) newAchievements.push(a);
  }
  if (s.profile.hardCorrectTotal >= 5) {
    const a = grantAchievement('hard_core');
    if (a) newAchievements.push(a);
  }
  save();
  return { coins, exp, newAchievements };
}

function markMasteredPoint(s, topic, correct) {
  const idx = s.masteredPoints.indexOf(topic);
  if (correct) {
    const st = s.questionStats;
    // 知识点掌握：该知识点累计答对 3 次且没有近期错题
    const related = Object.keys(st).filter((k) => k);
    // topic 级掌握采用轻量计数，避免依赖题库遍历
    s.masteredTopicCount = s.masteredTopicCount || {};
    s.masteredTopicCount[topic] = (s.masteredTopicCount[topic] || 0) + 1;
    if (s.masteredTopicCount[topic] >= 3 && idx === -1) s.masteredPoints.push(topic);
  } else if (idx !== -1) {
    s.masteredPoints.splice(idx, 1);
    s.masteredTopicCount = s.masteredTopicCount || {};
    s.masteredTopicCount[topic] = 0;
  }
}

function addWrongInternal(s, qid) {
  const idx = s.wrongQuestions.findIndex((w) => w.qid === qid);
  if (idx === -1) {
    s.wrongQuestions.unshift({ qid, times: 1, lastWrongAt: Date.now(), reviewCount: 0 });
  } else {
    s.wrongQuestions[idx].times += 1;
    s.wrongQuestions[idx].lastWrongAt = Date.now();
    const item = s.wrongQuestions.splice(idx, 1)[0];
    s.wrongQuestions.unshift(item);
  }
  if (s.wrongQuestions.length > 400) s.wrongQuestions = s.wrongQuestions.slice(0, 400);
}

function removeWrongInternal(s, qid) {
  const idx = s.wrongQuestions.findIndex((w) => w.qid === qid);
  if (idx !== -1) s.wrongQuestions.splice(idx, 1);
}

function markWrongReviewed(qid) {
  update((s) => {
    const item = s.wrongQuestions.find((w) => w.qid === qid);
    if (item) item.reviewCount += 1;
  });
}

function removeWrong(qid) {
  update((s) => removeWrongInternal(s, qid));
}

function clearWrongs() {
  update((s) => { s.wrongQuestions = []; });
}

function isSeen(qid) {
  return init().seenQuestionIds.includes(qid);
}

function resetRotation() {
  update((s) => { s.seenQuestionIds = []; });
}

function unlock(type, id, price) {
  const s = init();
  if (!REWARDS[type]) return { ok: false, msg: '未知的奖励类别' };
  const item = REWARDS[type].find((x) => x.id === id);
  if (!item) return { ok: false, msg: '未找到该物品' };
  const list = s.profile.unlocked[type] || (s.profile.unlocked[type] = []);
  if (list.includes(id)) return { ok: false, msg: '已拥有该物品' };
  if (s.profile.coins < item.price) return { ok: false, msg: '星币不足，还差 ' + (item.price - s.profile.coins) + ' 枚' };
  s.profile.coins -= item.price;
  list.push(id);
  save();
  return { ok: true, msg: '解锁成功：' + item.name, item };
}

function equip(type, id) {
  const s = init();
  const list = s.profile.unlocked[type] || [];
  if (list.indexOf(id) === -1) return { ok: false, msg: '请先解锁该物品' };
  s.profile.equipped[type] = id;
  save();
  return { ok: true, msg: '已装扮' };
}

function setSettings(patch) {
  return update((s) => {
    s.profile.settings = { ...s.profile.settings, ...(patch || {}) };
  }).profile.settings;
}

function recordGameResult(summary) {
  const s = init();
  const newAchievements = [];
  s.profile.gamesPlayed += 1;
  if (summary.win) s.profile.gamesWon += 1;
  s.profile.coins += summary.coins || 0;
  s.profile.exp += summary.exp || 0;

  s.gameHistory.unshift({
    at: Date.now(),
    win: !!summary.win,
    role: summary.role,
    unit: summary.unit || 'free',
    difficulty: summary.difficulty,
    score: summary.score,
    correct: summary.correct,
    total: summary.total,
    winStreakNights: summary.winStreakNights || 0
  });
  if (s.gameHistory.length > 30) s.gameHistory = s.gameHistory.slice(0, 30);

  if (summary.win) {
    const a = grantAchievement('first_win');
    if (a) newAchievements.push(a);
  }
  if ((summary.winStreakNights || 0) >= 3) {
    const a = grantAchievement('streak_night');
    if (a) newAchievements.push(a);
  }
  if (summary.win && summary.playerRole === 'prophet' && summary.prophetSuccess) {
    const a = grantAchievement('prophet_success');
    if (a) newAchievements.push(a);
  }
  if (summary.win && summary.wolvesExiled >= 2) {
    const a = grantAchievement('catch_all_wolves');
    if (a) newAchievements.push(a);
  }
  if (summary.unit && summary.unit !== 'free' && summary.unit !== 'exam' && summary.win) {
    const idx = s.unitProgress.cleared.indexOf(summary.unit);
    if (idx === -1) s.unitProgress.cleared.push(summary.unit);
    s.unitProgress.unlocked = Math.min(5, Math.max(s.unitProgress.unlocked, s.unitProgress.cleared.length + 1));
  }
  save();
  return { newAchievements, rank: getRank(s.profile.exp) };
}

function recordExam(score, correct, total) {
  const s = init();
  s.examHistory.unshift({ at: Date.now(), score, correct, total });
  if (s.examHistory.length > 20) s.examHistory = s.examHistory.slice(0, 20);
  const achieved = [];
  if (score >= 90) {
    const a = grantAchievement('exam_90');
    if (a) achieved.push(a);
  }
  save();
  return achieved;
}

function getStats() {
  const s = init();
  const p = s.profile;
  return {
    coins: p.coins,
    exp: p.exp,
    rank: getRank(p.exp),
    accuracy: p.totalAnswered ? Math.round((p.totalCorrect / p.totalAnswered) * 100) : 0,
    totalAnswered: p.totalAnswered,
    totalCorrect: p.totalCorrect,
    gamesPlayed: p.gamesPlayed,
    gamesWon: p.gamesWon,
    bestStreak: p.bestStreak,
    wrongCount: s.wrongQuestions.length,
    masteredPoints: s.masteredPoints.slice(),
    achievements: s.achievements.slice(),
    unitProgress: { ...s.unitProgress },
    gameHistory: s.gameHistory.slice(0, 10),
    examHistory: s.examHistory.slice(0, 5),
    settings: { ...p.settings },
    equipped: { ...p.equipped },
    unlocked: JSON.parse(JSON.stringify(p.unlocked))
  };
}

function resetAll() {
  state = defaultState();
  save();
  return state;
}

module.exports = {
  init, getState, save, update, getRank, addCoins,
  hasAchievement, grantAchievement, recordAnswer,
  markWrongReviewed, removeWrong, clearWrongs,
  isSeen, resetRotation, unlock, equip, setSettings,
  recordGameResult, recordExam, getStats, resetAll, STORAGE_KEY
};
