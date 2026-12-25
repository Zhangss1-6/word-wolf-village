const app = getApp();
const bank = require('../../utils/bank');
const db = require('../../utils/db');
const audio = require('../../utils/audio');
const { ROLES } = require('../../utils/constants');

Page({
  data: {
    result: null,
    wrongList: [],
    points: [],
    seats: [],
    roleName: '',
    winnerText: ''
  },

  onLoad() {
    audio.stop();
    const payload = app.globalData.lastResult || {};
    const r = payload.result || {};
    const wrongIds = r.wrongIds || [];
    const wrongList = [];
    const points = [];
    wrongIds.forEach((id) => {
      const q = bank.getById(id);
      if (q) {
        wrongList.push({ id: q.id, stem: q.s, explain: q.e, detail: q.d, topic: q.tp });
        if (points.indexOf(q.tp) === -1) points.push(q.tp);
      }
    });
    const seats = (r.seats || []).map((s) => ({
      ...s,
      faceImg: '/assets/avatars/face-' + (s.isPlayer ? r.playerRole : s.avatar) + '.png'
    }));
    const winCamp = r.winner === 'wolf' ? '狼人阵营' : '好人阵营';
    const playerWin = r.win ? '恭喜获胜' : '再接再厉';
    this.setData({
      result: r,
      wrongList: wrongList,
      points: points,
      seats: seats,
      roleName: ROLES[r.playerRole || r.role] ? ROLES[r.playerRole || r.role].name : '平民',
      winnerText: playerWin + ' · 本局胜利方：' + winCamp,
      modeLabel: payload.mode === 'exam' ? '终极猎狼局 · 模拟小测' : '单词狼村对局'
    });
  },

  onAgain() {
    wx.reLaunch({ url: '/pages/index/index' });
  },

  onGoWrongbook() {
    wx.switchTab({ url: '/pages/wrongbook/wrongbook' });
  },

  onShareAppMessage() {
    return {
      title: '我在单词狼村拿了 ' + (this.data.result.score || 0) + ' 分，来挑战小升初英语闯关！',
      path: '/pages/index/index?invite=1&from=share',
      imageUrl: '/assets/img/village-day.jpg'
    };
  }
});
