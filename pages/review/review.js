const bank = require('../../utils/bank');
const db = require('../../utils/db');
const audio = require('../../utils/audio');
const { MODULES } = require('../../utils/constants');

Page({
  data: {
    modules: [],
    activeModule: null,
    topics: [],
    selectedTopic: '',
    session: null,
    modalVisible: false,
    currentQuestion: null,
    studyMode: true,
    summary: null
  },

  onLoad() {
    this.refresh();
  },

  onShow() {
    audio.stop();
    this.refresh();
  },

  refresh() {
    const all = bank.getAll();
    const stats = db.getStats();
    const modules = MODULES.map((m) => ({
      ...m,
      count: all.filter((q) => q.m === m.id).length,
      wrongCount: db.getState().wrongQuestions.filter((w) => {
        const q = bank.getById(w.qid);
        return q && q.m === m.id;
      }).length
    }));
    this.setData({ modules: modules, studyMode: stats.settings.studyMode !== false });
  },

  onSelectModule(e) {
    const id = e.currentTarget.dataset.id;
    const all = bank.getAll().filter((q) => q.m === id);
    const topicMap = {};
    all.forEach((q) => { topicMap[q.tp] = (topicMap[q.tp] || 0) + 1; });
    const topics = Object.keys(topicMap).map((t) => ({ name: t, count: topicMap[t] }));
    this.setData({ activeModule: id, topics: topics, selectedTopic: '', summary: null });
  },

  onSelectTopic(e) {
    const name = e.currentTarget.dataset.topic;
    this.setData({ selectedTopic: this.data.selectedTopic === name ? '' : name });
  },

  onBackModules() {
    this.setData({ activeModule: null, topics: [], selectedTopic: '', summary: null });
  },

  onStartPractice() {
    const settings = db.getStats().settings;
    const mod = this.data.activeModule;
    const topic = this.data.selectedTopic;
    const difficulty = settings.difficulty || 'standard';
    const pool = bank.pick({
      module: mod,
      topic: topic || undefined,
      level: difficulty,
      count: 10,
      excludeIds: this.data.session ? this.data.session.used : []
    });
    if (!pool.length) {
      wx.showToast({ title: '该考点暂无题目', icon: 'none' });
      return;
    }
    const session = {
      module: mod,
      topic: topic,
      index: 0,
      total: pool.length,
      questions: pool,
      correct: 0,
      wrong: 0,
      coins: 0,
      used: pool.map((q) => q.id),
      newAchievements: []
    };
    this.setData({
      session: session,
      summary: null,
      modalVisible: true,
      currentQuestion: pool[0]
    });
  },

  onQuizSubmit(e) {
    const detail = e.detail;
    const session = this.data.session;
    if (!session) return;
    if (detail.correct) session.correct += 1;
    else session.wrong += 1;
    const gain = db.recordAnswer({ qid: detail.question.id, correct: detail.correct, level: detail.question.l, module: detail.question.m, topic: detail.question.tp });
    session.coins += gain.coins || 0;
    if (gain.newAchievements && gain.newAchievements.length) {
      session.newAchievements = session.newAchievements.concat(gain.newAchievements.map((a) => a.name));
    }
    this.setData({ session: session });
  },

  onQuizClose() {
    const session = this.data.session;
    if (!session) return;
    session.index += 1;
    if (session.index >= session.questions.length) {
      this.setData({ modalVisible: false, summary: { ...session } });
      return;
    }
    this.setData({ modalVisible: true, currentQuestion: session.questions[session.index] });
  },

  onAgain() {
    this.setData({ summary: null });
    this.onStartPractice();
  }
});
