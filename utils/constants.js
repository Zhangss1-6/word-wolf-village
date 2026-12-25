// 全局业务常量：角色、板块、难度、单元、成就、奖励与段位
const ROLES = {
  villager: {
    id: 'villager', name: '平民', en: 'Villager', icon: 'V', color: '#8FB8D8',
    skill: '夜间答基础单词题，答对次日投票权重 +1',
    questionRule: '基础单词题（听音选词、英汉互译、词义配对）',
    camp: 'good'
  },
  guard: {
    id: 'guard', name: '守卫', en: 'Guard', icon: 'G', color: '#8CBF9B',
    skill: '夜间答语法填空/介词题，答对可守护一人（不可连续两晚守自己）',
    questionRule: '语法填空、介词选择',
    camp: 'good'
  },
  prophet: {
    id: 'prophet', name: '预言家', en: 'Prophet', icon: 'P', color: '#7EC4D4',
    skill: '夜间答词义辨析/短对话理解题，答对可查验一人阵营',
    questionRule: '词义辨析、短对话理解',
    camp: 'good'
  },
  witch: {
    id: 'witch', name: '女巫', en: 'Witch', icon: 'W', color: '#B9A7D6',
    skill: '解药、毒药各需答对一道句型改写/翻译题，每人每局各一次',
    questionRule: '句型改写、翻译句子（解药与毒药分开两题）',
    camp: 'good'
  },
  hunter: {
    id: 'hunter', name: '猎人', en: 'Hunter', icon: 'H', color: '#E3A276',
    skill: '出局时答对情景对话题，才能开枪带走一人',
    questionRule: '情景对话问答',
    camp: 'good'
  },
  wolf: {
    id: 'wolf', name: '狼人', en: 'Wolf', icon: 'L', color: '#8E9AA8',
    skill: '夜间答单词拼写/句子改错题，答对才能参与袭击',
    questionRule: '单词拼写、句子改错',
    camp: 'wolf'
  }
};

const ROLE_ORDER = ['wolf', 'prophet', 'witch', 'hunter', 'villager', 'guard'];

// 固定 9 人板子：2 狼人 + 预言家 + 女巫 + 猎人 + 守卫 + 3 平民
// 不论玩家选择哪种身份，板子角色构成始终固定，AI 扮演其余角色
const BASE_BOARD = ['wolf', 'wolf', 'prophet', 'witch', 'hunter', 'guard', 'villager', 'villager', 'villager'];

const MODULES = [
  { id: 'word', name: '单词', en: 'Words', color: '#5BA47F', desc: '听音选词 · 英汉互译 · 拼写 · 词义辨析' },
  { id: 'grammar', name: '语法', en: 'Grammar', color: '#6FA8DC', desc: '名词 · 代词 · 冠词 · 介词 · 时态 · there be' },
  { id: 'sentence', name: '句型', en: 'Sentences', color: '#F0B56A', desc: '一般/特殊疑问句 · 句型转换 · 改错' },
  { id: 'dialogue', name: '情景对话', en: 'Dialogue', color: '#E8836B', desc: '补全对话 · 问候/问路/购物/邀约' }
];

const DIFFICULTIES = [
  { id: 'easy', name: '简单', desc: 'AI 破绽明显，题目偏基础', coin: 1, exp: 1 },
  { id: 'standard', name: '标准', desc: '小升初常规难度', coin: 2, exp: 2 },
  { id: 'hard', name: '冲刺', desc: '拔高易错题型，AI 更隐蔽', coin: 3, exp: 3 }
];

const UNITS = [
  { id: 'free', name: '自由狼村对局', desc: '四大板块随机，完整 9 人推理局', icon: 'free', req: 0 },
  { id: 'noun', name: '名词专题狼村', desc: '名词单复数、代词、冠词专项', icon: 'noun', req: 0 },
  { id: 'tense', name: '时态专题狼村', desc: '一般现在 / 过去 / 将来时、there be', icon: 'tense', req: 1 },
  { id: 'sentence', name: '句型专题狼村', desc: '疑问句、感叹句、祈使句、改错', icon: 'sentence', req: 2 },
  { id: 'dialogue', name: '情景对话狼村', desc: '问路、购物、邀约、日常交际', icon: 'dialogue', req: 3 },
  { id: 'exam', name: '终极猎狼局（模拟小测）', desc: '小升初综合卷 20 题，计入模拟测成绩', icon: 'exam', req: 4 }
];

const RANKS = [
  { id: '村新手', minExp: 0, maxExp: 59, desc: '初入狼村，先熟悉题型与身份' },
  { id: '侦探学徒', minExp: 60, maxExp: 179, desc: '能用英文线索推理，正确率稳步提升' },
  { id: '猎狼大师', minExp: 180, maxExp: 999999, desc: '知识扎实，推理精准，狼村守护者' }
];

const ACHIEVEMENTS = [
  { id: 'first_win', name: '初次猎狼', desc: '赢下第一局狼村对局', coin: 10, icon: 'win' },
  { id: 'streak_night', name: '连续答对之夜', desc: '一局中连续 3 个夜晚技能全部答对', coin: 15, icon: 'streak' },
  { id: 'prophet_success', name: '预言家验明正身', desc: '作为预言家查验成功并带领好人获胜', coin: 20, icon: 'prophet' },
  { id: 'catch_all_wolves', name: '找出全部狼人', desc: '一局中放逐全部两只狼人', coin: 25, icon: 'wolf' },
  { id: 'word_master', name: '单词满分', desc: '连续答对 10 道单词题', coin: 15, icon: 'word' },
  { id: 'wrong_clear', name: '复盘夜勇士', desc: '在复盘夜一次答对 5 道及以上错题', coin: 20, icon: 'review' },
  { id: 'exam_90', name: '终极猎狼高分', desc: '模拟小测得分达到 90 分', coin: 30, icon: 'exam' },
  { id: 'hard_core', name: '冲刺达人', desc: '累计答对 5 道冲刺难度题', coin: 20, icon: 'hard' }
];

const REWARDS = {
  card: [
    { id: 'classic', name: '经典身份卡', price: 0, desc: '狼村默认身份卡' },
    { id: 'sage', name: '青草身份卡', price: 60, desc: '柔和鼠尾草绿边框' },
    { id: 'starlight', name: '星光身份卡', price: 120, desc: '淡蓝星光底纹' },
    { id: 'golden', name: '麦穗身份卡', price: 220, desc: '暖金荣誉卡面' }
  ],
  avatar: [
    { id: 'default', name: '村童头像', price: 0, desc: '默认圆形字母徽章' },
    { id: 'fox', name: '小狐狸头像', price: 40, desc: '机灵的森林伙伴' },
    { id: 'owl', name: '猫头鹰头像', price: 80, desc: '爱思考的夜巡员' },
    { id: 'detective', name: '小侦探头像', price: 140, desc: '放大镜与推理帽' },
    { id: 'wolfcub', name: '狼崽头像', price: 180, desc: '温和的卡通小狼' }
  ],
  scene: [
    { id: 'day', name: '晴日狼村', price: 0, desc: '默认清新村庄背景' },
    { id: 'morning', name: '晨雾狼村', price: 100, desc: '淡青晨光场景' },
    { id: 'sunset', name: '晚霞狼村', price: 160, desc: '暖橘黄昏场景' },
    { id: 'starry', name: '星夜狼村', price: 240, desc: '静谧星空场景' }
  ]
};

// 白天英文发言提示句型（不强制高难度口语）
const SPEECH_TEMPLATES = [
  'I think No.{n} is a wolf.',
  'I suspect No.{n} today.',
  'Maybe No.{n} is a wolf.',
  'I think No.{n} is good.',
  'I suspect No.{n} because the answer was wrong.'
];

const AI_NAMES = ['小满', '豆豆', '阿禾', '米粒', '可可', '安安', '糖糖', '团子'];

const SPEECH_LINES = {
  easy: {
    good: [
      'I think No.{n} is a wolf. I am a good villager!',
      'I suspect No.{n}. My English answer was right!',
      'Maybe No.{n} is a wolf. I saw nothing last night.'
    ],
    wolf: [
      'I think No.{n} is a wolf. I... I mean, I was sleeping!',
      'I suspect No.{n}. I am a good villager, really!',
      'Maybe No.{n} is a wolf. Wolves are... bad, yes?'
    ]
  },
  standard: {
    good: [
      'I think No.{n} is suspicious. Check the words.',
      'I suspect No.{n}. The grammar answer was not right.',
      'Maybe No.{n} is a wolf. Let us vote carefully.'
    ],
    wolf: [
      'I think No.{n} is a wolf. I was at home all night.',
      'I suspect No.{n}. Maybe the prophet is not right.',
      'Maybe No.{n} is a wolf. I answered my question well.'
    ]
  },
  hard: {
    good: [
      'I suspect No.{n}. The night result does not match the speech.',
      'I think No.{n} is a wolf. Read the sentence again, please.',
      'Maybe No.{n} is good. We should compare all clues.'
    ],
    wolf: [
      'I think No.{n} is a wolf. The witch should use the potion later.',
      'I suspect No.{n}. Yesterday I answered every question right.',
      'Maybe No.{n} is a wolf, or the guard protected someone.'
    ]
  }
};

module.exports = {
  ROLES, ROLE_ORDER, BASE_BOARD, MODULES, DIFFICULTIES, UNITS,
  RANKS, ACHIEVEMENTS, REWARDS, SPEECH_TEMPLATES, AI_NAMES, SPEECH_LINES
};
