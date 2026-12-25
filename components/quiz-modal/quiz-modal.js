const audio = require('../../utils/audio');
const db = require('../../utils/db');

Component({
  properties: {
    visible: { type: Boolean, value: false },
    question: { type: Object, value: null },
    title: { type: String, value: '英语答题' },
    studyMode: { type: Boolean, value: true },
    gainText: { type: String, value: '' }
  },
  data: {
    letters: ['A', 'B', 'C', 'D'],
    selected: -1,
    submitted: false,
    isCorrect: false,
    audioPlaying: false,
    audioMissing: false
  },
  observers: {
    'visible, question.id': function (visible, qid) {
      if (visible && qid) {
        this.setData({ selected: -1, submitted: false, isCorrect: false, audioPlaying: false, audioMissing: false });
        const q = this.properties.question;
        const text = audio.textForQuestion(q);
        const settings = db.getState().profile.settings || {};
        const has = audio.hasAudio(text);
        this.setData({ audioMissing: !has });
        if (settings.audio !== false && has) {
          const ok = audio.speak(text, () => this.setData({ audioPlaying: false }));
          this.setData({ audioPlaying: ok });
        }
      } else {
        audio.stop();
      }
    }
  },
  detached() {
    audio.stop();
  },
  methods: {
    noop() {},
    playAudio() {
      const q = this.properties.question;
      if (!q) return;
      const ok = audio.speakQuestion(q, () => this.setData({ audioPlaying: false }));
      this.setData({ audioPlaying: ok, audioMissing: !ok });
      if (!ok) wx.showToast({ title: '本题为文字作答，请看题干', icon: 'none' });
    },
    onSelect(e) {
      if (this.data.submitted) return;
      const idx = Number(e.currentTarget.dataset.index);
      this.setData({ selected: idx });
      const q = this.properties.question;
      if (q && q.m === 'word' && q.sub === '听音选词') {
        const opt = q.o[idx];
        if (opt && audio.hasAudio(opt)) audio.speak(opt);
      }
    },
    onSubmit() {
      if (this.data.submitted) {
        this.triggerEvent('close');
        return;
      }
      if (this.data.selected < 0) {
        wx.showToast({ title: '请先选择一个答案', icon: 'none' });
        return;
      }
      audio.stop();
      const q = this.properties.question;
      const correct = this.data.selected === q.k;
      this.setData({ submitted: true, isCorrect: correct });
      this.triggerEvent('submit', { question: q, correct: correct, selected: this.data.selected });
    }
  }
});
