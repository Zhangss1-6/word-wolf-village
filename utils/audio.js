// 离线英语朗读：播放随包内置的 MP3（由本机离线 TTS 生成，无需网络）
const AUDIO_MAP = require('./audio-map');
const db = require('./db');

let ctx = null;
let currentKey = '';

function fnv1a(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return ('00000000' + h.toString(16)).slice(-8);
}

function keyForText(text) {
  return 'a_' + fnv1a(String(text || '').trim());
}

function hasAudio(text) {
  const key = keyForText(text);
  return !!(AUDIO_MAP && AUDIO_MAP[key]);
}

function stop() {
  if (ctx) {
    try { ctx.stop(); } catch (e) {}
    try { ctx.destroy(); } catch (e) {}
    ctx = null;
    currentKey = '';
  }
}

function speak(text, onEnd) {
  const settings = db.getState().profile.settings || {};
  if (settings.audio === false) return false;
  const clean = String(text || '').trim();
  if (!clean) return false;
  const key = keyForText(clean);
  if (!AUDIO_MAP || !AUDIO_MAP[key]) return false;
  stop();
  try {
    ctx = wx.createInnerAudioContext();
    ctx.src = '/assets/audio/' + key + '.mp3';
    ctx.obeyMuteSwitch = false;
    ctx.volume = 1;
    ctx.onEnded(() => {
      if (onEnd) onEnd();
      stop();
    });
    ctx.onError(() => {
      stop();
    });
    ctx.play();
    currentKey = key;
    return true;
  } catch (e) {
    return false;
  }
}

// 与 tools/build_audio.py 的 extract_english 保持一致，提取题干中的英语朗读文本
function textForQuestion(q) {
  if (!q) return '';
  const a = String(q.a || '').replace(/\s+/g, ' ').trim();
  if (a && /^[A-Za-z0-9\s.,?!'\-":;/()]+$/.test(a)) return a;
  const s = String(q.s || '').replace(/\s+/g, ' ').trim();
  const t = s.replace(/[\u4e00-\u9fff：:「」（）()【】、。！？；“”‘’_—–]+/g, ' ')
    .replace(/^[\s.,?!:;'"-]+|[\s.,?!:;'"-]+$/g, '')
    .replace(/\s+/g, ' ').trim();
  const words = t.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (words.length >= 2) return t;
  return '';
}

function speakQuestion(q) {
  return speak(textForQuestion(q));
}

module.exports = {
  speak, speakQuestion, stop, hasAudio, keyForText, fnv1a, textForQuestion,
  getCurrentKey: () => currentKey
};
