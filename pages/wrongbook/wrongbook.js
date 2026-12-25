const db = require('../../utils/db');
const bank = require('../../utils/bank');
const audio = require('../../utils/audio');

Page({
  data: {
    items: [],
    expandId: '',
    modalVisible: false,
    currentQuestion: null,
    studyMode: true,
    review: null,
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
    const state = db.getState();
    const items = state.wrongQuestions.map((w) => {
      const q = bank.getById(w.qid);
      if (!q) return null;
      return {
        id: q.id,
        stem: q.s,
        topic: q.tp,
        moduleName: { word: '单词', grammar: '语法', sentence: '句型', dialogue: '对话' }[q.m],
        explain: q.e,
        detail: q.d,
        times: w.times,
        audioText: audio.textForQuestion(q),
        hasAudio: audio.hasAudio(audio.textForQuestion(q))
      };
    }).filter(Boolean);
    this.setData({ items: items, studyMode: state.profile.settings.studyMode !== false });
  },

  onExpand(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({ expandId: this.data.expandId === id ? '' : id });
  },

  onPlayAudio(e) {
    const text = e.currentTarget.dataset.text;
    const ok = audio.speak(text);
    if (!ok) wx.showToast({ title: '暂无内置音频', icon: 'none' });
  },

  onRemove(e) {
    const id = e.currentTarget.dataset.id;
    db.removeWrong(id);
    this.refresh();
    wx.showToast({ title: '已移出错题本', icon: 'none' });
  },

  onClearAll() {
    wx.showModal({
      title: '清空错题本？',
      content: '清空后无法恢复，已掌握的错题建议先完成复盘夜。',
      success: (res) => {
        if (res.confirm) {
          db.clearWrongs();
          this.refresh();
        }
      }
    });
  },

  onStartReview() {
    const items = this.data.items;
    if (!items.length) return;
    const qs = items.slice(0, 10).map((item) => bank.getById(item.id)).filter(Boolean);
    if (!qs.length) return;
    this.reviewState = { questions: qs, index: 0, correct: 0, coins: 0, achievements: [] };
    this.setData({
      review: { index: 1, total: qs.length, correct: 0 },
      summary: null,
      modalVisible: true,
      currentQuestion: qs[0]
    });
  },

  onQuizSubmit(e) {
    const detail = e.detail;
    const rs = this.reviewState;
    if (!rs) return;
    const q = detail.question;
    if (detail.correct) rs.correct += 1;
    const gain = db.recordAnswer({ qid: q.id, correct: detail.correct, level: q.l, module: q.m, topic: q.tp });
    rs.coins += gain.coins || 0;
    if (gain.newAchievements) {
      gain.newAchievements.forEach((a) => { if (rs.achievements.indexOf(a.name) === -1) rs.achievements.push(a.name); });
    }
    db.markWrongReviewed(q.id);
    this.setData({ review: { index: rs.index + 1, total: rs.questions.length, correct: rs.correct } });
  },

  onQuizClose() {
    const rs = this.reviewState;
    if (!rs) return;
    rs.index += 1;
    if (rs.index >= rs.questions.length) {
      if (rs.correct >= 5) {
        const a = db.grantAchievement('wrong_clear');
        if (a && rs.achievements.indexOf(a.name) === -1) rs.achievements.push(a.name);
      }
      this.setData({
        modalVisible: false,
        summary: { total: rs.questions.length, correct: rs.correct, coins: rs.coins, achievements: rs.achievements }
      });
      this.refresh();
      return;
    }
    this.setData({ modalVisible: true, currentQuestion: rs.questions[rs.index] });
  },

  onAgain() {
    this.setData({ summary: null });
    if (this.data.items.length) this.onStartReview();
    else this.refresh();
  }
});
