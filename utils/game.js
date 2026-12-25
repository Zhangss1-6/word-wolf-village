// 狼村闯关对局引擎：答题发动技能 + 昼夜推理 + AI 行为
// 纯本地逻辑，无网络依赖
const { ROLES, BASE_BOARD, AI_NAMES, SPEECH_LINES, SPEECH_TEMPLATES } = require('./constants');
const bank = require('./bank');
const db = require('./db');

const DIFFICULTY_AI = {
  easy: { aiCorrect: 0.55, wolfCorrect: 0.45, tellRate: 0.85, hunterShot: 0.5 },
  standard: { aiCorrect: 0.75, wolfCorrect: 0.7, tellRate: 0.4, hunterShot: 0.75 },
  hard: { aiCorrect: 0.88, wolfCorrect: 0.86, tellRate: 0.12, hunterShot: 0.9 }
};

function rand(n) {
  return Math.floor(Math.random() * n);
}

function pickRandom(list) {
  return list.length ? list[rand(list.length)] : null;
}

function addLog(state, text, kind) {
  state.logs.unshift({ day: state.day, text: text, kind: kind || 'info' });
  if (state.logs.length > 120) state.logs.length = 120;
}

function buildSeats(playerRole, avatar) {
  const board = BASE_BOARD.slice();
  const candidates = board.map((r, i) => ({ r, i })).filter((x) => x.r === playerRole);
  const playerIdx = candidates.length ? candidates[rand(candidates.length)].i : 0;
  const aiRoles = board.slice();
  aiRoles.splice(playerIdx, 1);
  const aiShuffled = bank.shuffle(aiRoles);
  const names = bank.shuffle(AI_NAMES).slice(0, aiShuffled.length);
  let aiCursor = 0;
  let villagerVariant = 0;
  const seats = [];
  for (let i = 0; i < board.length; i++) {
    const isPlayer = i === playerIdx;
    const role = isPlayer ? playerRole : aiShuffled[aiCursor];
    const roleInfo = ROLES[role];
    let faceAvatar = role;
    if (role === 'villager') {
      faceAvatar = villagerVariant === 0 ? 'villager' : 'villager2';
      villagerVariant += 1;
    }
    seats.push({
      no: i + 1,
      name: isPlayer ? '你' : names[aiCursor],
      role: role,
      roleName: roleInfo.name,
      camp: roleInfo.camp,
      alive: true,
      isPlayer: isPlayer,
      avatar: isPlayer ? (avatar || 'default') : faceAvatar,
      skillFailedCount: 0,
      suspicion: 0
    });
    if (!isPlayer) aiCursor += 1;
  }
  return seats;
}

// 夜间步骤的执行者：若玩家是该身份且存活，优先由玩家答题发动技能
function actorForStep(state, step) {
  if (!step) return null;
  const alive = state.seats.filter((s) => s.alive && s.role === step.role);
  if (!alive.length) return null;
  return alive.find((s) => s.isPlayer) || alive[0];
}

function createGame(options) {
  const o = options || {};
  const playerRole = o.playerRole || 'villager';
  const difficulty = o.difficulty || 'standard';
  const unit = o.unit || 'free';
  const seats = buildSeats(playerRole, o.avatar);
  const state = {
    id: 'g_' + Date.now() + '_' + rand(10000),
    mode: 'game',
    playerRole: playerRole,
    difficulty: difficulty,
    unit: unit,
    studyMode: o.studyMode !== false,
    seats: seats,
    day: 1,
    phase: 'night',
    nightSteps: [],
    stepIndex: 0,
    nightDeaths: [],
    protectedNo: null,
    lastGuardNo: null,
    witchAntidote: true,
    witchPoison: true,
    checked: {},
    voteWeight: 1,
    speeches: [],
    playerSuspect: null,
    playerSpeech: '',
    pendingAction: null,
    logs: [],
    usedQuestions: [],
    result: null,
    stats: {
      asked: 0,
      correct: 0,
      coins: 0,
      exp: 0,
      wrong: [],
      winStreakNights: 0,
      currentNightPerfect: true,
      prophetSuccess: false,
      wolvesExiled: 0,
      hunterShot: false,
      byModule: { word: 0, grammar: 0, sentence: 0, dialogue: 0 }
    }
  };
  addLog(state, '第 1 夜降临，狼村安静下来。所有技能都要答对英语题才能发动！', 'system');
  startNight(state);
  return state;
}

function aliveSeats(state, camp) {
  return state.seats.filter((s) => s.alive && (!camp || s.camp === camp));
}

function seatByNo(state, no) {
  return state.seats.find((s) => s.no === no) || null;
}

function playerSeat(state) {
  return seatByNo(state, state.seats.findIndex((s) => s.isPlayer) + 1);
}

function buildNightSteps(state) {
  const steps = [];
  const aliveRoles = aliveSeats(state).map((s) => s.role);
  if (aliveRoles.indexOf('guard') !== -1) {
    steps.push({ key: 'guard', role: 'guard', module: 'grammar', title: '守卫守护', desc: '答对语法填空/介词题，才能守护一人', needTarget: true });
  }
  if (aliveRoles.indexOf('wolf') !== -1) {
    steps.push({ key: 'wolf', role: 'wolf', module: '', title: '狼人袭击', desc: '答对单词拼写/句子改错，才能发动夜间袭击', needTarget: true });
  }
  if (aliveRoles.indexOf('witch') !== -1) {
    steps.push({ key: 'witch_antidote', role: 'witch', module: 'sentence', title: '女巫 · 解药', desc: '答对句型改写/翻译题，才能使用解药救下今夜被袭击者', needTarget: false });
    steps.push({ key: 'witch_poison', role: 'witch', module: 'sentence', title: '女巫 · 毒药', desc: '再答对一道句型题，才能使用毒药（两题分开）', needTarget: true });
  }
  if (aliveRoles.indexOf('prophet') !== -1) {
    steps.push({ key: 'prophet', role: 'prophet', module: '', title: '预言家查验', desc: '答对词义辨析/短对话理解，才能查验一人阵营', needTarget: true });
  }
  if (aliveRoles.indexOf('villager') !== -1) {
    steps.push({ key: 'villager', role: 'villager', module: 'word', title: '平民 · 单词预习', desc: '答对基础单词题，明日投票权重 +1', needTarget: false });
  }
  return steps;
}

function startNight(state) {
  state.phase = 'night';
  state.nightSteps = buildNightSteps(state);
  state.stepIndex = 0;
  state.nightDeaths = [];
  state.protectedNo = null;
  state.speeches = [];
  state.playerSuspect = null;
  state.playerSpeech = '';
  state.voteWeight = 1;
  state.pendingAction = null;
  state.stats.currentNightPerfect = true;

  // 女巫解药/毒药若已用完，跳过对应步骤
  while (state.stepIndex < state.nightSteps.length) {
    const step = state.nightSteps[state.stepIndex];
    if (step.key === 'witch_antidote' && !state.witchAntidote) state.stepIndex += 1;
    else if (step.key === 'witch_poison' && !state.witchPoison) state.stepIndex += 1;
    else break;
  }
  addLog(state, '第 ' + state.day + ' 夜开始，请依次完成身份答题。', 'night');
  return state;
}

function currentStep(state) {
  if (state.phase !== 'night' || state.stepIndex >= state.nightSteps.length) return null;
  return state.nightSteps[state.stepIndex];
}

function questionForStep(state, step) {
  const opts = {
    role: step.role,
    module: step.module || undefined,
    level: state.difficulty,
    unit: state.unit,
    excludeIds: state.usedQuestions,
    count: 1
  };
  const q = bank.pickOne(opts);
  if (q) state.usedQuestions.push(q.id);
  return q;
}

// AI 的技能答题模拟：结果作为白天推理线索
function aiAnswersCorrectly(state, step, seat) {
  const cfg = DIFFICULTY_AI[state.difficulty] || DIFFICULTY_AI.standard;
  const base = seat && seat.camp === 'wolf' ? cfg.wolfCorrect : cfg.aiCorrect;
  const p = state.difficulty === 'easy' && seat && seat.role === 'wolf' ? Math.max(0.25, base - 0.2) : base;
  return Math.random() < p;
}

function validTargetNos(state, step) {
  const alive = aliveSeats(state);
  if (step.key === 'wolf') return alive.filter((s) => s.camp === 'good').map((s) => s.no);
  if (step.key === 'guard') return alive.map((s) => s.no);
  if (step.key === 'prophet') return alive.filter((s) => !s.isPlayer).map((s) => s.no);
  if (step.key === 'witch_poison') return alive.filter((s) => !s.isPlayer).map((s) => s.no);
  if (step.key === 'hunter_shot') return alive.filter((s) => !s.isPlayer).map((s) => s.no);
  return alive.map((s) => s.no);
}

function aiChooseTarget(state, step, seat) {
  const candidates = validTargetNos(state, step);
  if (!candidates.length) return null;
  if (step.key === 'guard') {
    const safe = candidates.filter((n) => n !== state.lastGuardNo);
    return pickRandom(safe.length ? safe : candidates);
  }
  if (step.key === 'wolf') {
    // 优先守护/查验/发言积极的好人
    const good = candidates.map((n) => seatByNo(state, n)).filter((s) => s.camp === 'good');
    const weighted = good.slice().sort((a, b) => b.suspicion - a.suspicion);
    return weighted.length ? weighted[0].no : pickRandom(candidates);
  }
  if (step.key === 'prophet') {
    if (state.difficulty === 'easy') return pickRandom(candidates);
    return pickRandom(candidates);
  }
  if (step.key === 'witch_poison') {
    const good = candidates.map((n) => seatByNo(state, n)).filter((s) => s.camp === 'good');
    return good.length ? pickRandom(good).no : pickRandom(candidates);
  }
  if (step.key === 'hunter_shot') {
    const wolves = candidates.map((n) => seatByNo(state, n)).filter((s) => s.camp === 'wolf');
    return wolves.length ? pickRandom(wolves).no : pickRandom(candidates);
  }
  return pickRandom(candidates);
}

function applyStepEffect(state, step, actor, correct, targetNo) {
  const actorLabel = actor.isPlayer ? '你（' + actor.no + '号）' : actor.no + '号 ' + actor.name;
  if (!correct) {
    actor.skillFailedCount += 1;
    addLog(state, actorLabel + ' 英语题答错，【' + step.title + '】技能失效！', 'fail');
    if (actor.isPlayer) state.stats.currentNightPerfect = false;
    return;
  }
  addLog(state, actorLabel + ' 英语题答对，【' + step.title + '】技能生效。', 'skill');

  if (step.key === 'guard') {
    state.protectedNo = targetNo;
    state.lastGuardNo = targetNo;
    addLog(state, actorLabel + ' 守护了 ' + targetNo + ' 号。', 'night');
  } else if (step.key === 'wolf') {
    state.wolfAttackNo = targetNo;
    addLog(state, '狼人在夜色中选择了 ' + targetNo + ' 号作为袭击目标。', 'night');
  } else if (step.key === 'witch_antidote') {
    state.witchAntidote = false;
    state.witchSaved = true;
    addLog(state, actorLabel + ' 使用了解药。', 'night');
  } else if (step.key === 'witch_poison') {
    state.witchPoison = false;
    if (targetNo) {
      state.witchPoisonNo = targetNo;
      addLog(state, actorLabel + ' 使用了毒药，指向 ' + targetNo + ' 号。', 'night');
    }
  } else if (step.key === 'prophet') {
    const t = seatByNo(state, targetNo);
    if (t) {
      const isWolf = t.camp === 'wolf';
      state.checked[targetNo] = isWolf ? 'wolf' : 'good';
      addLog(state, actorLabel + ' 查验了 ' + targetNo + ' 号 ' + t.name + '：结果是【' + (isWolf ? '狼人' : '好人') + '】。', 'clue');
      if (actor.isPlayer && isWolf) state.stats.prophetSuccess = true;
      if (t.isPlayer) state.playerChecked = isWolf ? 'wolf' : 'good';
    }
  } else if (step.key === 'villager') {
    if (actor.isPlayer) {
      state.voteWeight = 2;
      addLog(state, actorLabel + ' 获得额外投票权重，明日投票算 2 票！', 'skill');
    } else {
      addLog(state, actorLabel + ' 完成单词预习，答对获得额外投票权重。', 'skill');
    }
  } else if (step.key === 'hunter_shot') {
    state.hunterShotNo = targetNo;
    addLog(state, actorLabel + ' 开枪带走了 ' + targetNo + ' 号！', 'danger');
  }
}

// 处理当前夜间步骤（玩家答题结果；若 AI 步骤则忽略题目）
function resolveStep(state, payload) {
  const p = payload || {};
  const step = currentStep(state);
  if (!step) return { state: state, done: true };
  const actor = actorForStep(state, step);
  const isPlayerStep = !!actor && actor.isPlayer;
  let correct = false;
  let gain = null;

  if (isPlayerStep) {
    const q = p.question;
    correct = !!p.correct;
    if (q) {
      state.stats.asked += 1;
      state.stats.byModule[q.m] = (state.stats.byModule[q.m] || 0) + 1;
      if (correct) {
        state.stats.correct += 1;
      } else {
        state.stats.wrong.push(q.id);
      }
      gain = db.recordAnswer({ qid: q.id, correct: correct, level: q.l, module: q.m, topic: q.tp });
      state.stats.coins += gain.coins || 0;
      state.stats.exp += gain.exp || 0;
    }
    if (!correct) state.stats.currentNightPerfect = false;
  } else {
    correct = aiAnswersCorrectly(state, step, actor);
  }

  let targetNo = p.targetNo;
  if (step.needTarget && !isPlayerStep) {
    targetNo = aiChooseTarget(state, step, actor);
  } else if (step.key === 'witch_antidote') {
    targetNo = null;
  }

  applyStepEffect(state, step, actor, correct, targetNo);
  state.stepIndex += 1;

  if (state.stats.currentNightPerfect) {
    // 连续完美之夜在 night 结束时累计
  }
  return { state: state, done: false, isPlayerStep: isPlayerStep, correct: correct, gain: gain, actor: actor };
}

function addDeath(state, no, reason) {
  const s = seatByNo(state, no);
  if (!s || !s.alive) return;
  s.alive = false;
  state.nightDeaths.push({ no: no, name: s.name, roleName: s.roleName, reason: reason });
  addLog(state, no + ' 号 ' + s.name + ' 出局（' + reason + '），身份是【' + s.roleName + '】。', 'death');
}

function finishNight(state) {
  const attack = state.wolfAttackNo;
  const poison = state.witchPoisonNo;
  const saved = state.witchSaved && !!attack;
  let victim = null;
  if (attack && attack !== state.protectedNo && !saved) victim = attack;
  if (poison && poison !== victim) {
    addDeath(state, poison, '被女巫毒出局');
  }
  if (victim) addDeath(state, victim, '被狼人袭击出局');
  if (!victim && !poison) addLog(state, '今夜平安无事，无人出局。', 'night');

  if (state.stats.currentNightPerfect) state.stats.winStreakNights += 1;
  else state.stats.winStreakNights = 0;

  state.wolfAttackNo = null;
  state.witchSaved = false;
  state.witchPoisonNo = null;
  state.hunterShotNo = null;

  const hunterDead = state.nightDeaths.find((d) => {
    const s = seatByNo(state, d.no);
    return s && s.role === 'hunter';
  });

  if (hunterDead && checkWin(state) === null) {
    state.phase = 'hunter_check';
    state.hunterContext = 'night';
    state.hunterVictimNo = hunterDead.no;
    return state;
  }
  return startDay(state);
}

function startDay(state) {
  state.phase = 'day';
  state.nightResultText = state.nightDeaths.length
    ? state.nightDeaths.map((d) => d.no + '号 ' + d.name + '（' + d.roleName + '）').join('、') + ' 出局了。'
    : '昨夜风平浪静，全员平安。';
  addLog(state, '天亮了。' + state.nightResultText, 'day');
  state.speeches = generateSpeeches(state);
  return state;
}

function speechChineseHint(line) {
  let cn = '英文推理发言';
  if (line.indexOf('I think') === 0) cn = '我认为 ×× 是狼人 / 好人';
  else if (line.indexOf('I suspect') === 0) cn = '我怀疑 ×× 有问题';
  else if (line.indexOf('Maybe') === 0) cn = '也许 ×× 是狼人';
  if (line.indexOf('was wrong') !== -1) cn += '（提到昨晚答错，可能是破绽）';
  if (line.indexOf('I am a good villager') !== -1 || line.indexOf('really') !== -1) cn += '（急着自证清白）';
  return cn;
}

function generateSpeeches(state) {
  const cfg = DIFFICULTY_AI[state.difficulty] || DIFFICULTY_AI.standard;
  const alive = aliveSeats(state).filter((s) => !s.isPlayer);
  const result = [];
  alive.forEach((s) => {
    const pool = SPEECH_LINES[state.difficulty][s.camp === 'wolf' && Math.random() < cfg.tellRate ? 'wolf' : 'good'];
    const others = aliveSeats(state).filter((x) => x.no !== s.no).map((x) => x.no);
    const n = pickRandom(others) || 1;
    let line = pickRandom(pool).replace('{n}', String(n));
    // 简单模式狼人更容易暴露「答题失效」线索
    if (state.difficulty === 'easy' && s.camp === 'wolf' && s.skillFailedCount > 0 && Math.random() < 0.7) {
      line = 'I think No.' + n + ' is a wolf. My answer was wrong last night!';
    }
    s.suspicion += (s.camp === 'wolf' && state.difficulty === 'easy') ? 1 : 0;
    result.push({ no: s.no, name: s.name, role: s.role, text: line, cn: speechChineseHint(line), isPlayer: false });
  });
  return result;
}

function buildPlayerSpeech(templateIndex, suspectNo) {
  const tpl = SPEECH_TEMPLATES[templateIndex] || SPEECH_TEMPLATES[0];
  return tpl.replace('{n}', String(suspectNo || 1));
}

function setPlayerSpeech(state, templateIndex, suspectNo) {
  state.playerSuspect = suspectNo;
  state.playerSpeech = buildPlayerSpeech(templateIndex, suspectNo);
  const pSeat = playerSeat(state);
  if (pSeat) {
    state.speeches.unshift({ no: pSeat.no, name: '你', role: pSeat.role, text: state.playerSpeech, cn: speechChineseHint(state.playerSpeech), isPlayer: true });
  }
  return state;
}

function decideAIVotes(state, playerTargetNo) {
  const alive = aliveSeats(state);
  const votes = [];
  alive.forEach((s) => {
    if (s.isPlayer) return;
    const candidates = alive.filter((x) => x.no !== s.no).map((x) => x.no);
    if (!candidates.length) return;
    let target;
    if (s.camp === 'wolf') {
      const goodCand = candidates.filter((n) => seatByNo(state, n).camp === 'good');
      // 狼人倾向票型集中，简单模式偶尔投错队友制造破绽
      const followPlayer = state.difficulty !== 'easy' && playerTargetNo && goodCand.indexOf(playerTargetNo) !== -1 && Math.random() < 0.45;
      target = followPlayer ? playerTargetNo : pickRandom(goodCand.length ? goodCand : candidates);
    } else {
      const scored = candidates.map((n) => {
        const seat = seatByNo(state, n);
        let score = seat.suspicion + Math.random() * (state.difficulty === 'easy' ? 2.2 : 1.2);
        if (state.difficulty === 'easy' && playerTargetNo === n) score += 2.5;
        if (state.checked[n] === 'wolf') score += 5;
        if (state.checked[n] === 'good') score -= 4;
        return { no: n, score: score };
      }).sort((a, b) => b.score - a.score);
      target = scored[0].no;
    }
    votes.push({ voterNo: s.no, targetNo: target, weight: 1 });
  });
  return votes;
}

function castVote(state, playerTargetNo) {
  const pSeat = playerSeat(state);
  if (!pSeat || !pSeat.alive) {
    state.votes = decideAIVotes(state, null);
  } else {
    state.votes = [{ voterNo: pSeat.no, targetNo: playerTargetNo, weight: state.voteWeight }]
      .concat(decideAIVotes(state, playerTargetNo));
  }
  const tally = {};
  state.votes.forEach((v) => { tally[v.targetNo] = (tally[v.targetNo] || 0) + v.weight; });
  state.tally = tally;
  const max = Math.max.apply(null, Object.keys(tally).map((k) => tally[k]).concat([0]));
  const top = Object.keys(tally).filter((k) => tally[k] === max).map(Number);
  state.phase = 'vote_result';

  if (top.length === 1) {
    const exiled = seatByNo(state, top[0]);
    addLog(state, '投票结果：' + exiled.no + ' 号 ' + exiled.name + ' 以 ' + max + ' 票被放逐，身份是【' + exiled.roleName + '】。', 'vote');
    if (exiled.camp === 'wolf') state.stats.wolvesExiled += 1;
    addDeath(state, exiled.no, '被投票放逐');
    state.exiledNo = exiled.no;
    if (exiled.role === 'hunter' && checkWin(state) === null) {
      state.phase = 'hunter_check';
      state.hunterContext = 'vote';
      state.hunterVictimNo = exiled.no;
      return state;
    }
  } else {
    addLog(state, '票数持平（' + top.join('号 / ') + '号），今日无人被放逐。', 'vote');
    state.exiledNo = null;
  }
  return state;
}

function checkWin(state) {
  const alive = aliveSeats(state);
  const wolves = alive.filter((s) => s.camp === 'wolf').length;
  const goods = alive.length - wolves;
  if (wolves === 0) return 'good';
  if (wolves >= goods || goods === 0) return 'wolf';
  return null;
}

function hunterShouldShoot(state) {
  const cfg = DIFFICULTY_AI[state.difficulty] || DIFFICULTY_AI.standard;
  const victimSeat = seatByNo(state, state.hunterVictimNo);
  if (victimSeat && victimSeat.isPlayer) return 'player_quiz';
  return Math.random() < cfg.hunterShot ? 'ai_shoot' : 'skip';
}

function resolveHunter(state, action, payload) {
  const p = payload || {};
  if (action === 'player_quiz') {
    const q = p.question;
    const correct = !!p.correct;
    if (q) {
      state.stats.asked += 1;
      state.stats.byModule[q.m] = (state.stats.byModule[q.m] || 0) + 1;
      if (correct) state.stats.correct += 1;
      else state.stats.wrong.push(q.id);
      const gain = db.recordAnswer({ qid: q.id, correct: correct, level: q.l, module: q.m, topic: q.tp });
      state.stats.coins += gain.coins || 0;
      state.stats.exp += gain.exp || 0;
      if (q.id) state.usedQuestions.push(q.id);
    }
    if (!correct) {
      addLog(state, '你（猎人）情景对话题答错，无法开枪！', 'fail');
      state.stats.currentNightPerfect = false;
      return afterHunter(state);
    }
    state.pendingAction = { key: 'hunter_shot', title: '猎人开枪', desc: '答对了！请选择要带走的一位玩家', needTarget: true };
    state.phase = 'hunter_target';
    return state;
  }
  if (action === 'ai_shoot') {
    const hunterSeat = seatByNo(state, state.hunterVictimNo);
    const step = { key: 'hunter_shot', title: '猎人开枪', needTarget: true };
    const targetNo = aiChooseTarget(state, step, hunterSeat);
    if (targetNo) {
      addLog(state, hunterSeat.no + ' 号 ' + hunterSeat.name + '（猎人）开枪带走了 ' + targetNo + ' 号！', 'danger');
      addDeath(state, targetNo, '被猎人开枪带走');
    }
    return afterHunter(state);
  }
  return afterHunter(state);
}

function resolveHunterTarget(state, targetNo) {
  if (targetNo) {
    addDeath(state, targetNo, '被猎人开枪带走');
    state.stats.hunterShot = true;
  }
  return afterHunter(state);
}

function afterHunter(state) {
  const context = state.hunterContext || 'night';
  state.hunterVictimNo = null;
  state.hunterContext = null;
  state.pendingAction = null;
  if (checkWin(state) !== null) {
    return finishGame(state);
  }
  if (context === 'vote') {
    state.day += 1;
    return startNight(state);
  }
  return startDay(state);
}

function continueAfterVote(state) {
  if (checkWin(state) !== null) return finishGame(state);
  state.day += 1;
  return startNight(state);
}

function finishGame(state) {
  const winner = checkWin(state);
  const win = winner === (state.playerRole === 'wolf' ? 'wolf' : 'good');
  const total = state.stats.asked || 1;
  const correct = state.stats.correct;
  const accuracy = Math.round((correct / total) * 100);
  const bonusCoins = win ? 10 : 3;
  const bonusExp = win ? 20 : 5;
  const coins = state.stats.coins + bonusCoins;
  const exp = state.stats.exp + bonusExp;
  const score = Math.min(100, Math.round((correct / total) * 80 + (win ? 20 : 0)));
  state.stats.coins = coins;
  state.stats.exp = exp;
  state.stats.score = score;
  state.stats.accuracy = accuracy;
  state.result = {
    win: win,
    winner: winner,
    score: score,
    accuracy: accuracy,
    correct: correct,
    total: state.stats.asked,
    coins: coins,
    exp: exp,
    role: state.playerRole,
    playerRole: state.playerRole,
    unit: state.unit,
    difficulty: state.difficulty,
    winStreakNights: state.stats.winStreakNights,
    prophetSuccess: state.stats.prophetSuccess,
    wolvesExiled: state.stats.wolvesExiled,
    wrongIds: state.stats.wrong.slice(),
    seats: state.seats,
    logs: state.logs
  };
  state.phase = 'gameover';
  const meta = db.recordGameResult(state.result);
  state.result.newAchievements = meta.newAchievements;
  state.result.rank = meta.rank;
  return state;
}

// 通用刷题（复习专区 / 错题本 / 复盘夜）使用的轻量答题会话
function createPracticeSession(options) {
  const o = options || {};
  return {
    mode: o.mode || 'review',
    module: o.module || 'word',
    unit: o.unit || 'free',
    difficulty: o.difficulty || 'standard',
    questions: o.questions || [],
    index: 0,
    correct: 0,
    wrong: 0,
    coins: 0,
    newAchievements: [],
    finished: false
  };
}

module.exports = {
  createGame, currentStep, actorForStep, questionForStep, resolveStep, finishNight,
  startDay, startNight, generateSpeeches, setPlayerSpeech, castVote,
  checkWin, hunterShouldShoot, resolveHunter, resolveHunterTarget,
  continueAfterVote, finishGame, aliveSeats, seatByNo, playerSeat,
  validTargetNos, createPracticeSession, addLog, buildPlayerSpeech
};
