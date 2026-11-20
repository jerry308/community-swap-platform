/**
 * 智能标签与内容合规：
 * 发布物品时若用户未填标签，由本地词典自动抽取关键词（等价于"图像识别 + 文本理解"
 * 的轻量替代方案，接口形式与真实 CV 服务一致，便于后续替换为云端模型）。
 */
import { detectTerms, categoryOf, CATEGORY_TERMS } from './text.js';

const PROHIBITED = [
  { word: '管制刀具', reason: '管制刀具属于违禁品' },
  { word: '仿真枪', reason: '仿真枪属于违禁品' },
  { word: '处方药', reason: '处方药不可私下转让' },
  { word: '感冒药', reason: '药品不可私下转让' },
  { word: '活体', reason: '活体动物不可交易' },
  { word: '代购', reason: '平台不支持商业代购' },
  { word: '假证', reason: '涉嫌违法物品' },
  { word: '电子烟', reason: '烟草类商品受限' },
  { word: '现金', reason: '平台禁止现金交易' },
  { word: '贷款', reason: '平台禁止金融类信息' },
];

export function moderateText(title = '', description = '') {
  const text = `${title} ${description}`;
  for (const rule of PROHIBITED) {
    if (text.includes(rule.word)) {
      return { flagged: true, reason: rule.reason, keyword: rule.word };
    }
  }
  return { flagged: false, reason: '', keyword: '' };
}

/**
 * 生成标签：优先使用领域词典命中的词，不足时用标题中的短词补齐。
 */
export function suggestTags(title = '', description = '', category = '') {
  const tags = detectTerms(`${title} ${description}`).filter((term) => term.length >= 2);
  if (category) {
    for (const term of CATEGORY_TERMS[category] || []) {
      if (title.includes(term) && !tags.includes(term)) tags.unshift(term);
    }
  }
  if (tags.length < 3) {
    const fragments = String(title)
      .split(/[\s,，、/|·]+/)
      .map((s) => s.replace(/(九成新|全新|八成新|闲置|转|出|换)/g, '').trim())
      .filter((s) => s.length >= 2 && s.length <= 6);
    for (const fragment of fragments) {
      if (!tags.includes(fragment)) tags.push(fragment);
      if (tags.length >= 5) break;
    }
  }
  if (tags.length === 0 && title) tags.push(title.slice(0, 6));
  return [...new Set(tags)].slice(0, 5);
}

/** 推测类别（用于用户未选类别时的兜底） */
export function guessCategory(title = '', description = '') {
  return categoryOf(`${title} ${description}`) || 'other';
}
