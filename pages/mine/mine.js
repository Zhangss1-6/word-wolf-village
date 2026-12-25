const db = require('../../utils/db');
const audio = require('../../utils/audio');
const { ACHIEVEMENTS, DIFFICULTIES, RANKS } = require('../../utils/constants');

Page({
  data: {
    stats: null,
    accuracy: 0,
    rankName: '',
    nextRank: null,
    rankPercent: 0,
    achievements: [],
    difficulties: DIFFICULTIES,
    studyMode: true,
    audioOn: true,
    difficulty: 'standard'
  },

  onShow() {
    audio.stop();
    this.refresh();
  },

  refresh() {
    const stats = db.getStats();
    const exp = stats.exp || 0;
    const idx = RANKS.findIndex((r) => r.id === stats.rank.id);
    const next = idx >= 0 && idx < RANKS.length - 1 ? RANKS[idx + 1] : null;
    const start = stats.rank.minExp;
    const percent = next ? Math.min(100, Math.round((exp - start) * 100 / (next.minExp - start))) : 100;
    const ach = ACHIEVEMENTS.map((a) => ({ ...a, unlocked: stats.achievements.indexOf(a.id) !== -1 }));
    this.setData({
      stats: stats,
      accuracy: stats.accuracy,
      rankName: stats.rank.name,
      rankDesc: stats.rank.desc,
      nextRank: next ? next.name + '（' + next.minExp + ' 经验）' : '已达最高段位',
      rankPercent: percent,
      achievements: ach,
      studyMode: stats.settings.studyMode !== false,
      audioOn: stats.settings.audio !== false,
      difficulty: stats.settings.difficulty || 'standard'
    });
  },

  onToggleStudy() {
    db.setSettings({ studyMode: !this.data.studyMode });
    this.refresh();
  },

  onToggleAudio() {
    const val = !this.data.audioOn;
    db.setSettings({ audio: val });
    if (!val) audio.stop();
    this.refresh();
  },

  onSelectDifficulty(e) {
    db.setSettings({ difficulty: e.currentTarget.dataset.level });
    this.refresh();
  },

  onReset() {
    wx.showModal({
      title: '重置全部学习进度？',
      content: '星币、错题本、成就与段位都会清空，且无法恢复。',
      confirmText: '确认重置',
      success: (res) => {
        if (res.confirm) {
          db.resetAll();
          this.refresh();
          wx.showToast({ title: '已重置', icon: 'none' });
        }
      }
    });
  },

  onShareAppMessage() {
    return {
      title: '单词狼村｜小升初英语闯关，答对才能发动身份技能！',
      path: '/pages/index/index?invite=1&from=share',
      imageUrl: '/assets/img/village-day.jpg'
    };
  }
});
