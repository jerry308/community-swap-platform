/**
 * 自然语言换物意图解析。
 * 典型输入：
 *   "我想用九成新的山地车换一个台灯，最好在阳光花园附近 3 公里内"
 *   "谁能给我一本考研数学教材"
 * 输出结构化意图，供搜索与匹配复用。
 */
import { categoryOf, detectTerms } from './text.js';

const COMMUNITY_RE = /([^\s在到去的近于是和与，。]{2,4}(?:小区|花园|花苑|家园|公寓|苑|园|府|城))/;
const RADIUS_RE = /(\d+(?:\.\d+)?)\s*(公里|km|千米|米|m)(?:以内|内|范围)?/i;

function clean(text = '') {
  return String(text).replace(/[，。！？、；：,.!?;:]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseIntent(input = '') {
  const raw = clean(input);
  const intent = {
    raw,
    action: 'browse',
    give: { text: '', category: null, terms: [] },
    want: { text: '', category: null, terms: [] },
    community: null,
    radiusMeters: null,
    keywords: [],
  };
  if (!raw) return intent;

  let giveText = '';
  let wantText = '';

  // 1) "用 A 换 B" 句型
  const swap = /(?:用|拿|以|把)\s*(.+?)\s*(?:换|交换|置换|换取|换得)\s*(.+)/.exec(raw);
  if (swap) {
    giveText = swap[1];
    wantText = swap[2];
    intent.action = 'swap';
  } else {
    // 2) "换/求/收/找 B" 句型
    const want = /(?:想换|求|求购|收购|收|找|想要|需要一个?|求一个?)\s*(.+)/.exec(raw);
    if (want) {
      wantText = want[1];
      intent.action = 'want';
    }
    // 3) "送/赠送" 句型
    if (/(赠送|免费送|白送|送出)/.test(raw)) {
      intent.action = 'give';
      const give = /(?:赠送|免费送|白送|送出)\s*(.+)/.exec(raw);
      if (give) giveText = give[1];
    }
  }

  if (!giveText && !wantText) {
    intent.action = 'browse';
    intent.keywords = detectTerms(raw).length ? detectTerms(raw) : raw ? clean(raw).split(' ').slice(0, 4).filter((w) => w.length <= 6) : [];
  }

  intent.give.text = giveText.trim();
  intent.want.text = wantText.trim();
  intent.give.category = categoryOf(intent.give.text);
  intent.want.category = categoryOf(intent.want.text);
  intent.give.terms = detectTerms(intent.give.text);
  intent.want.terms = detectTerms(intent.want.text);

  const community = COMMUNITY_RE.exec(raw);
  if (community) intent.community = community[1];

  const radius = RADIUS_RE.exec(raw);
  if (radius) {
    const value = Number(radius[1]);
    intent.radiusMeters = /米|m/i.test(radius[2]) && !/公里|km|千米/i.test(radius[2])
      ? Math.round(value)
      : Math.round(value * 1000);
  }

  if (intent.action === 'browse' && intent.keywords.length === 0) {
    intent.keywords = [raw];
  }
  return intent;
}

/** 把意图翻译成给用户看的一句话解释（用于前端"AI 理解为"提示条） */
export function explainIntent(intent) {
  if (!intent.raw) return '请输入你想换的物品，例如"用山地车换台灯"';
  const parts = [];
  if (intent.action === 'swap') parts.push(`你想用「${intent.give.text || '闲置物品'}」换「${intent.want.text || '某物'}」`);
  else if (intent.action === 'want') parts.push(`你想找「${intent.want.text}」类物品`);
  else if (intent.action === 'give') parts.push(`你想免费送出「${intent.give.text || '闲置物品'}」`);
  else parts.push(`正在为你搜索「${intent.keywords.join('、')}」`);
  if (intent.community) parts.push(`限定社区：${intent.community}`);
  if (intent.radiusMeters) parts.push(`范围：${intent.radiusMeters >= 1000 ? `${intent.radiusMeters / 1000} 公里` : `${intent.radiusMeters} 米`}内`);
  return `${parts.join('，')}。`;
}
