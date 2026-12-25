try {
  require('@tencent-ai/workbuddy-analytics').init({ applicationId: '__WORKBUDDY_APPLICATION_ID__' });
} catch (_) {}

const db = require('./utils/db');

App({
  globalData: {
    appName: '小升初英语闯关',
    db: db
  },
  onLaunch() {
    db.init();
  },
  onShow() {
    db.init();
  }
});
