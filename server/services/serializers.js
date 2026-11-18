import { levelOf } from './credit.js';

export const CATEGORY_LABELS = {
  book: '图书', digital: '数码', furniture: '家具', appliance: '家电',
  clothing: '服饰', toy: '玩具', sports: '运动户外', tool: '工具',
  kitchen: '厨具', plant: '绿植', other: '其他',
};

export const CONDITION_LABELS = {
  new: '全新未拆', like_new: '九成新', good: '七成新', fair: '正常使用痕迹',
};

export const STATUS_LABELS = {
  available: '可交换', reserved: '交换中', exchanged: '已交换', offline: '已下架', pending_review: '待审核',
};

const json = (value, fallback) => {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || 'null');
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};

export function communityOut(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    district: row.district,
    address: row.address,
    description: row.description,
    lat: row.lat,
    lng: row.lng,
    inviteCode: row.invite_code,
    memberCount: row.member_count ?? undefined,
    itemCount: row.item_count ?? undefined,
  };
}

export function userOut(row, { self = false } = {}) {
  if (!row) return null;
  const level = levelOf(row.credit_score);
  return {
    id: row.id,
    username: self ? row.username : undefined,
    nickname: row.nickname,
    avatar: row.avatar,
    role: row.role,
    phone: self ? row.phone : undefined,
    communityId: row.community_id,
    communityName: row.community_name || undefined,
    building: row.building,
    room: row.room,
    bio: row.bio,
    creditScore: row.credit_score,
    level: { name: level.name, badge: level.badge },
    exchangeCount: row.exchange_count,
    goodReviewCount: row.good_review_count,
    createdAt: row.created_at,
  };
}

export function itemOut(row, { viewerId = null } = {}) {
  if (!row) return null;
  const tags = json(row.tags, []);
  const images = json(row.images, []);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    categoryLabel: CATEGORY_LABELS[row.category] || '其他',
    conditionLevel: row.condition_level,
    conditionLabel: CONDITION_LABELS[row.condition_level] || '成色未知',
    tradeMode: row.trade_mode,
    expectedExchange: row.expected_exchange,
    tags,
    images,
    cover: images[0] || null,
    estValue: row.est_value,
    status: row.status,
    statusLabel: STATUS_LABELS[row.status] || row.status,
    viewCount: row.view_count,
    wantCount: row.want_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isMine: viewerId != null && row.owner_id === viewerId,
    owner: {
      id: row.owner_id,
      nickname: row.owner_nickname || '邻居',
      avatar: row.owner_avatar || '',
      creditScore: row.owner_credit ?? 60,
      level: levelOf(row.owner_credit ?? 60),
      communityId: row.owner_community ?? row.community_id,
    },
    community: row.community_id
      ? { id: row.community_id, name: row.community_name || '未知社区' }
      : null,
  };
}

export function exchangeOut(row, viewerId) {
  if (!row) return null;
  const mine = (id) => viewerId != null && id === viewerId;
  const isRequester = mine(row.requester_id);
  const isOwner = mine(row.owner_id);
  return {
    id: row.id,
    chainId: row.chain_id || null,
    status: row.status,
    message: row.message,
    meetPlace: row.meet_place,
    meetTime: row.meet_time,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
    confirmed: {
      requester: Boolean(row.requester_confirmed),
      owner: Boolean(row.owner_confirmed),
      mine: isRequester ? Boolean(row.requester_confirmed) : isOwner ? Boolean(row.owner_confirmed) : false,
    },
    target: {
      id: row.item_id,
      title: row.target_title,
      category: row.target_category,
      estValue: row.target_value,
      cover: json(row.target_images, [])[0] || null,
      status: row.target_status,
    },
    offer: {
      id: row.offered_item_id,
      title: row.offer_title,
      category: row.offer_category,
      estValue: row.offer_value,
      cover: json(row.offer_images, [])[0] || null,
      status: row.offer_status,
    },
    requester: {
      id: row.requester_id,
      nickname: row.requester_nickname,
      creditScore: row.requester_credit,
      level: levelOf(row.requester_credit ?? 60),
    },
    owner: {
      id: row.owner_id,
      nickname: row.owner_nickname,
      creditScore: row.owner_credit,
      level: levelOf(row.owner_credit ?? 60),
    },
    role: isRequester ? 'requester' : isOwner ? 'owner' : 'observer',
    actions: {
      canAccept: isOwner && row.status === 'pending',
      canReject: isOwner && row.status === 'pending',
      canCancel: (isRequester || isOwner) && ['pending', 'accepted'].includes(row.status),
      canSchedule: (isRequester || isOwner) && row.status === 'accepted',
      canConfirm: (isRequester || isOwner) && row.status === 'accepted'
        && !(isRequester ? row.requester_confirmed : row.owner_confirmed),
      canReview: (isRequester || isOwner) && row.status === 'completed' && !row.reviewed_by_me,
    },
  };
}

export function messageOut(row) {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    content: row.content,
    type: row.type,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}
