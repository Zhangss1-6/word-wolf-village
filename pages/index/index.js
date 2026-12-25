const db = require('../../utils/db');
const game = require('../../utils/game');
const bank = require('../../utils/bank');
const audio = require('../../utils/audio');
const { ROLES, ROLE_ORDER, DIFFICULTIES, UNITS, SPEECH_TEMPLATES } = require('../../utils/constants');

const app = getApp();

Page({
  data: {
    view: 'lobby',
    mode: 'free',
    playerRole: 'villager',
    difficulty: 'standard',
    studyMode: true,
    audioOn: true,
    roles: [],
    difficulties: DIFFICULTIES,
    units: [],
    stats: null,
    sceneImg: '/assets/img/village-day.jpg',
    avatarImg: '/assets/avatars/role-villager.png',
    inviteBanner: false,
    coins: 0,
    rankName: '村新手',
    selectedUnit: 'noun',
    // 对局状态（渲染用快照）
    g: null,
    stepIndexText: '',
    stepTitle: '',
    stepDesc: '',
    stepDone: false,
    stepMsg: '',
    stepCorrect: false,
    modalVisible: false,
    modalQuestion: null,
    modalTitle: '',
    modalGainText: '',
    targetMode: null,
    targetTitle: '',
    targetKind: null,
    selectedTarget: null,
    suspectNo: null,
    speechIdx: 0,
    speechTemplates: [],
    voteTarget: null,
    showLogs: false,
    hunterAction: null,
    hunterText: '',
    // 终极猎狼局
    exam: null
  },

  onLoad(options) {
    this.gameState = null;
    this.pendingStep = null;
    this.quizResult = null;
    this.examState = null;
    this.lastAchievementCount = db.getState().achievements.length;
    this.refreshLobby();
    // 好友分享进入：对方从新开局，不继承发起者的对局进度
    if (options && options.invite) {
      try { wx.removeStorageSync('wolf_game_session'); } catch (e) {}
      this.setData({ inviteBanner: true });
      wx.showModal({
        title: '好友邀你进狼村',
        content: '已为你准备一局全新的单词狼村对局，选择身份即可从新开始！',
        confirmText: '选身份开局',
        showCancel: false
      });
    }
  },

  onShareAppMessage() {
    return {
      title: '单词狼村｜小升初英语闯关，答对才能发动身份技能！',
      path: '/pages/index/index?invite=1&from=share',
      imageUrl: '/assets/img/village-day.jpg'
    };
  },

  onShareTimeline() {
    return { title: '单词狼村｜小升初英语闯关', query: 'invite=1&from=timeline', imageUrl: '/assets/img/village-day.jpg' };
  },

  onShow() {
    audio.stop();
    if (this.data.view === 'lobby') this.refreshLobby();
  },

  onHide() {
    audio.stop();
  },

  refreshLobby() {
    const stats = db.getStats();
    const settings = stats.settings;
    const roles = ROLE_ORDER.map((id) => ({ ...ROLES[id], selected: id === settings.role }));
    const units = UNITS.map((u) => ({ ...u, locked: u.req > stats.unitProgress.unlocked, cleared: stats.unitProgress.cleared.indexOf(u.id) !== -1 }));
    const scene = stats.equipped.scene;
    this.lastAchievementCount = stats.achievements.length;
    this.setData({
      view: 'lobby',
      mode: 'free',
      playerRole: settings.role || 'villager',
      difficulty: settings.difficulty || 'standard',
      studyMode: settings.studyMode !== false,
      audioOn: settings.audio !== false,
      roles: roles,
      units: units,
      stats: stats,
      coins: stats.coins,
      rankName: stats.rank.name,
      sceneImg: '/assets/img/village-' + scene + '.jpg',
      avatarImg: '/assets/avatars/role-' + (settings.role || 'villager') + '.png',
      speechTemplates: SPEECH_TEMPLATES
    });
  },

  onSelectRole(e) {
    const role = e.currentTarget.dataset.role;
    db.setSettings({ role: role });
    this.setData({ playerRole: role, avatarImg: '/assets/avatars/role-' + role + '.png' });
  },

  onSelectDifficulty(e) {
    const level = e.currentTarget.dataset.level;
    db.setSettings({ difficulty: level });
    this.setData({ difficulty: level });
  },

  onToggleStudy() {
    const val = !this.data.studyMode;
    db.setSettings({ studyMode: val });
    this.setData({ studyMode: val });
  },

  onToggleAudio() {
    const val = !this.data.audioOn;
    db.setSettings({ audio: val });
    if (!val) audio.stop();
    this.setData({ audioOn: val });
  },

  onSelectMode(e) {
    this.setData({ mode: e.currentTarget.dataset.mode });
  },

  onSelectUnit(e) {
    const id = e.currentTarget.dataset.id;
    const unit = this.data.units.find((u) => u.id === id);
    if (!unit || unit.locked) {
      wx.showToast({ title: '先通关前一个专题狼村', icon: 'none' });
      return;
    }
    this.setData({ selectedUnit: id });
  },

  onStart() {
    if (this.data.mode === 'exam') {
      this.startExam();
      return;
    }
    const unit = this.data.mode === 'unit' ? this.data.selectedUnit : 'free';
    this.startGame(unit);
  },

  startGame(unit) {
    const stats = db.getStats();
    const settings = stats.settings;
    this.gameState = game.createGame({
      playerRole: settings.role || 'villager',
      difficulty: settings.difficulty || 'standard',
      unit: unit,
      studyMode: settings.studyMode !== false,
      avatar: stats.equipped.avatar
    });
    this.pendingStep = null;
    this.quizResult = null;
    this.setData({
      view: 'game',
      showLogs: false,
      targetMode: null,
      modalVisible: false,
      exam: null
    });
    this.syncGame();
    this.enterNightStep();
  },

  syncGame() {
    const st = this.gameState;
    if (!st) return;
    const total = st.nightSteps.length;
    const seats = st.seats.map((s) => ({
      ...s,
      faceImg: '/assets/avatars/face-' + (s.isPlayer ? st.playerRole : s.avatar) + '.png'
    }));
    this.setData({
      g: {
        day: st.day,
        phase: st.phase,
        playerRole: st.playerRole,
        playerRoleName: ROLES[st.playerRole].name,
        difficulty: st.difficulty,
        unit: st.unit,
        seats: seats,
        speeches: st.speeches,
        voteWeight: st.voteWeight,
        nightResultText: st.nightResultText || '',
        tally: st.tally || null,
        exiledNo: st.exiledNo,
        checked: st.checked,
        logs: st.logs.slice(0, 30),
        totalQuestions: st.stats.asked,
        correctQuestions: st.stats.correct,
        coins: st.stats.coins
      },
      stepIndexText: total ? (Math.min(st.stepIndex + 1, total) + ' / ' + total) : '0 / 0',
      studyMode: st.studyMode
    });
  },

  enterNightStep() {
    const st = this.gameState;
    const step = game.currentStep(st);
    if (!step) {
      this.finishNightFlow();
      return;
    }
    const actor = game.actorForStep(st, step);
    const isPlayer = !!(actor && actor.isPlayer);
    this.setData({
      stepTitle: step.title,
      stepDesc: step.desc,
      stepDone: false,
      stepMsg: '',
      stepCorrect: false,
      targetMode: null,
      selectedTarget: null
    });
    if (isPlayer) {
      const q = game.questionForStep(st, step);
      this.pendingStep = { step: step, isPlayer: true };
      this.quizResult = null;
      this.setData({
        modalVisible: true,
        modalQuestion: q,
        modalTitle: step.title + ' · 身份答题（答对才生效）',
        modalGainText: ''
      });
    } else {
      this.pendingStep = { step: step, isPlayer: false };
      this.setData({ stepMsg: '轮到 ' + (actor ? actor.no + '号 ' + actor.name : 'AI') + ' 完成英语题…' });
    }
  },

  revealAiStep() {
    this.commitStep(null);
  },

  onQuizSubmit(e) {
    const detail = e.detail;
    if (this.data.exam) {
      this.handleExamSubmit(detail);
      return;
    }
    this.quizResult = { question: detail.question, correct: detail.correct };
    const s = db.getState();
    if (detail.correct && s.achievements.length > this.lastAchievementCount) {
      this.lastAchievementCount = s.achievements.length;
      wx.showToast({ title: '解锁新成就！去奖励中心看看', icon: 'none' });
    }
    this.setData({ modalGainText: detail.correct ? '星币 +' + (detail.question.l === 'hard' ? 3 : detail.question.l === 'easy' ? 1 : 2) : '' });
  },

  onQuizClose() {
    this.setData({ modalVisible: false });
    if (this.pendingStep && this.pendingStep.isHunter) {
      this.onHunterTargetQuizClose();
      return;
    }
    if (this.data.exam) {
      this.nextExamQuestion();
      return;
    }
    const pending = this.pendingStep;
    if (!pending) return;
    if (pending.isPlayer && this.quizResult && this.quizResult.correct && pending.step.needTarget) {
      this.setData({
        targetMode: pending.step.key,
        targetTitle: pending.step.title,
        targetKind: 'step',
        selectedTarget: null,
        stepDone: false
      });
      return;
    }
    this.commitStep(null);
  },

  commitStep(targetNo) {
    const st = this.gameState;
    const payload = { targetNo: targetNo };
    if (this.pendingStep && this.pendingStep.isPlayer && this.quizResult) {
      payload.question = this.quizResult.question;
      payload.correct = this.quizResult.correct;
    }
    const step = this.pendingStep ? this.pendingStep.step : { title: '夜间行动' };
    const res = game.resolveStep(st, payload);
    this.gameState = res.state;
    this.syncGame();
    this.setData({
      stepDone: true,
      stepCorrect: !!res.correct,
      stepMsg: res.correct
        ? '英语题答对，【' + step.title + '】技能生效！'
        : '英语题答错，【' + step.title + '】技能失效！',
      targetMode: null
    });
    this.pendingStep = null;
    this.quizResult = null;
  },

  onPickTarget(e) {
    const no = Number(e.currentTarget.dataset.no);
    const seat = game.seatByNo(this.gameState, no);
    if (!seat || !seat.alive) return;
    this.setData({ selectedTarget: no });
  },

  onConfirmTarget() {
    const no = this.data.selectedTarget;
    if (!no) {
      wx.showToast({ title: '请先选择一位玩家', icon: 'none' });
      return;
    }
    if (this.data.targetKind === 'hunter') {
      this.gameState = game.resolveHunterTarget(this.gameState, no);
      this.setData({ targetMode: null });
      this.afterHunterFlow();
      return;
    }
    this.commitStep(no);
  },

  onNextStep() {
    const st = this.gameState;
    if (game.currentStep(st)) {
      this.enterNightStep();
    } else {
      this.finishNightFlow();
    }
  },

  finishNightFlow() {
    this.gameState = game.finishNight(this.gameState);
    this.syncGame();
    if (this.gameState.phase === 'hunter_check') {
      this.handleHunter();
    } else if (this.gameState.phase === 'gameover') {
      this.goResult();
    } else {
      this.enterDay();
    }
  },

  handleHunter() {
    const st = this.gameState;
    const act = game.hunterShouldShoot(st);
    const victim = game.seatByNo(st, st.hunterVictimNo);
    this.setData({
      hunterAction: act,
      hunterText: (victim ? victim.no + '号 ' + victim.name + '（猎人）出局了！' : '猎人出局了！')
    });
    if (act === 'player_quiz') {
      const q = bank.pickOne({ role: 'hunter', module: 'dialogue', level: st.difficulty, unit: st.unit, excludeIds: st.usedQuestions });
      this.pendingStep = { step: { key: 'hunter_shot', title: '猎人开枪', needTarget: true }, isPlayer: true, isHunter: true };
      this.quizResult = null;
      this.setData({
        modalVisible: true,
        modalQuestion: q,
        modalTitle: '猎人开枪 · 情景对话（答对才能开枪）',
        modalGainText: ''
      });
    }
  },

  onHunterAction() {
    const act = this.data.hunterAction;
    if (act === 'player_quiz') {
      this.handleHunter();
      return;
    }
    this.gameState = game.resolveHunter(this.gameState, act);
    this.syncGame();
    this.afterHunterFlow();
  },

  onHunterTargetQuizClose() {
    this.setData({ modalVisible: false });
    const st = this.gameState;
    if (this.quizResult && this.quizResult.correct) {
      this.setData({
        targetMode: 'hunter_shot',
        targetTitle: '猎人开枪',
        targetKind: 'hunter',
        selectedTarget: null,
        hunterAction: null
      });
      return;
    }
    this.gameState = game.resolveHunter(st, 'player_quiz', this.quizResult || {});
    this.pendingStep = null;
    this.quizResult = null;
    this.syncGame();
    this.afterHunterFlow();
  },

  afterHunterFlow() {
    const st = this.gameState;
    this.setData({ hunterAction: null, targetMode: null });
    if (st.phase === 'gameover') {
      this.goResult();
    } else if (st.phase === 'day') {
      this.enterDay();
    } else {
      this.syncGame();
      this.enterNightStep();
    }
  },

  enterDay() {
    this.syncGame();
    this.setData({
      stepDone: false,
      stepMsg: '',
      suspectNo: null,
      speechIdx: 0,
      voteTarget: null,
      targetMode: null
    });
  },

  onMarkSuspect(e) {
    const no = Number(e.currentTarget.dataset.no);
    const seat = game.seatByNo(this.gameState, no);
    if (!seat || !seat.alive) return;
    if (this.gameState.phase === 'vote') {
      this.setData({ voteTarget: no });
    } else {
      this.setData({ suspectNo: no });
    }
  },

  onSelectSpeech(e) {
    this.setData({ speechIdx: Number(e.currentTarget.dataset.idx) });
  },

  onSpeakAndVote() {
    const st = this.gameState;
    let suspect = this.data.suspectNo;
    if (!suspect) {
      const cand = game.aliveSeats(st).find((s) => !s.isPlayer);
      suspect = cand ? cand.no : 1;
    }
    game.setPlayerSpeech(st, this.data.speechIdx, suspect);
    st.phase = 'vote';
    this.syncGame();
    wx.showToast({ title: '已发表英文发言，请投票', icon: 'none' });
  },

  onConfirmVote() {
    const st = this.gameState;
    const target = this.data.voteTarget;
    if (!target) {
      wx.showToast({ title: '请先选择放逐对象', icon: 'none' });
      return;
    }
    this.gameState = game.castVote(st, target);
    this.syncGame();
    if (this.gameState.phase === 'hunter_check') {
      this.handleHunter();
    }
  },

  onAfterVote() {
    const st = this.gameState;
    if (st.phase === 'hunter_check') {
      this.handleHunter();
      return;
    }
    if (st.phase === 'gameover') {
      this.goResult();
      return;
    }
    this.gameState = game.continueAfterVote(st);
    if (this.gameState.phase === 'gameover') {
      this.goResult();
    } else {
      this.syncGame();
      this.enterNightStep();
    }
  },

  onToggleLogs() {
    this.setData({ showLogs: !this.data.showLogs });
  },

  onQuitToLobby() {
    wx.showModal({
      title: '离开当前对局？',
      content: '本局进度不会保存，确定返回狼村大厅吗？',
      success: (res) => {
        if (res.confirm) {
          audio.stop();
          this.gameState = null;
          this.refreshLobby();
        }
      }
    });
  },

  goResult() {
    audio.stop();
    const result = this.gameState ? this.gameState.result : null;
    if (!result) {
      this.refreshLobby();
      return;
    }
    app.globalData.lastResult = { mode: 'game', result: result };
    wx.navigateTo({ url: '/pages/result/result' });
  },

  // ==================== 终极猎狼局（模拟小测） ====================
  startExam() {
    const settings = db.getStats().settings;
    const paper = bank.buildExamPaper(settings.difficulty || 'standard');
    this.examState = {
      questions: paper,
      index: 0,
      correct: 0,
      coins: 0,
      difficulty: settings.difficulty || 'standard',
      wrongIds: []
    };
    this.setData({
      view: 'exam',
      exam: { index: 1, total: paper.length, correct: 0 },
      modalVisible: true,
      modalQuestion: paper[0],
      modalTitle: '终极猎狼局 · 综合小测',
      modalGainText: ''
    });
  },

  handleExamSubmit(detail) {
    const es = this.examState;
    const q = detail.question;
    if (detail.correct) es.correct += 1;
    else es.wrongIds.push(q.id);
    const gain = db.recordAnswer({ qid: q.id, correct: detail.correct, level: q.l, module: q.m, topic: q.tp });
    es.coins += gain.coins || 0;
    this.setData({ exam: { index: es.index + 1, total: es.questions.length, correct: es.correct } });
  },

  nextExamQuestion() {
    const es = this.examState;
    es.index += 1;
    if (es.index >= es.questions.length) {
      this.finishExam();
      return;
    }
    this.setData({ modalVisible: true, modalQuestion: es.questions[es.index], modalTitle: '终极猎狼局 · 综合小测', modalGainText: '' });
  },

  finishExam() {
    const es = this.examState;
    const total = es.questions.length;
    const score = Math.round((es.correct / total) * 100);
    db.addCoins(10, 10);
    const achievements = db.recordExam(score, es.correct, total);
    const result = {
      win: score >= 60,
      score: score,
      accuracy: score,
      correct: es.correct,
      total: total,
      coins: es.coins + 10,
      exp: es.correct * 2 + 10,
      wrongIds: es.wrongIds,
      newAchievements: achievements,
      role: 'villager',
      unit: 'exam',
      difficulty: es.difficulty,
      modeLabel: '终极猎狼局 · 模拟小测'
    };
    app.globalData.lastResult = { mode: 'exam', result: result };
    wx.navigateTo({ url: '/pages/result/result' });
  },

  onQuitExam() {
    wx.showModal({
      title: '退出模拟小测？',
      content: '本次作答不会计入成绩，确定退出吗？',
      success: (res) => {
        if (res.confirm) this.refreshLobby();
      }
    });
  }
});
