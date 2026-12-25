const db = require('../../utils/db');
const audio = require('../../utils/audio');
const { REWARDS } = require('../../utils/constants');

const TABS = [
  { id: 'card', name: '身份卡' },
  { id: 'avatar', name: '头像' },
  { id: 'scene', name: '村庄背景' }
];

const AVATAR_IMG = {
  default: 'villager',
  fox: 'villager2',
  owl: 'villager',
  detective: 'guard',
  wolfcub: 'wolf'
};

Page({
  data: {
    tabs: TABS,
    activeTab: 'card',
    coins: 0,
    rankName: '村新手',
    items: []
  },

  onShow() {
    audio.stop();
    this.refresh();
  },

  refresh() {
    const stats = db.getStats();
    const type = this.data.activeTab;
    const items = (REWARDS[type] || []).map((item) => {
      const owned = (stats.unlocked[type] || []).indexOf(item.id) !== -1;
      const equipped = stats.equipped[type] === item.id;
      let img = '';
      if (type === 'avatar') img = '/assets/avatars/role-' + (AVATAR_IMG[item.id] || 'villager') + '.png';
      if (type === 'scene') img = '/assets/img/village-' + item.id + '.jpg';
      return { ...item, owned, equipped, img, canBuy: !owned && stats.coins >= item.price };
    });
    this.setData({
      coins: stats.coins,
      rankName: stats.rank.name,
      items: items
    });
  },

  onSelectTab(e) {
    this.setData({ activeTab: e.currentTarget.dataset.tab });
    this.refresh();
  },

  onBuy(e) {
    const id = e.currentTarget.dataset.id;
    const res = db.unlock(this.data.activeTab, id);
    wx.showToast({ title: res.msg, icon: 'none' });
    this.refresh();
  },

  onEquip(e) {
    const id = e.currentTarget.dataset.id;
    const res = db.equip(this.data.activeTab, id);
    wx.showToast({ title: res.msg, icon: 'none' });
    this.refresh();
  }
});
