-- =====================================================================
--  邻里换 · 社区闲置物品智能交换平台  数据库结构 (SQLite 3)
--  说明：所有时间字段统一存储 ISO-8601 UTC 字符串；
--        结构化扩展字段使用 JSON 文本存储，由应用层解析。
-- =====================================================================

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- 社区
CREATE TABLE IF NOT EXISTS communities (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT    NOT NULL,
  district    TEXT    NOT NULL DEFAULT '',
  address     TEXT    NOT NULL DEFAULT '',
  lat         REAL    NOT NULL DEFAULT 0,
  lng         REAL    NOT NULL DEFAULT 0,
  invite_code TEXT    NOT NULL UNIQUE,
  description TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL
);

-- ---------------------------------------------------------------- 用户
CREATE TABLE IF NOT EXISTS users (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  username          TEXT    NOT NULL UNIQUE,
  password_hash     TEXT    NOT NULL,
  nickname          TEXT    NOT NULL,
  avatar            TEXT    NOT NULL DEFAULT '',
  phone             TEXT    NOT NULL DEFAULT '',
  role              TEXT    NOT NULL DEFAULT 'resident'
                    CHECK (role IN ('resident', 'community_admin', 'platform_admin')),
  community_id      INTEGER REFERENCES communities(id) ON DELETE SET NULL,
  building          TEXT    NOT NULL DEFAULT '',
  room              TEXT    NOT NULL DEFAULT '',
  bio               TEXT    NOT NULL DEFAULT '',
  credit_score      INTEGER NOT NULL DEFAULT 60,
  exchange_count    INTEGER NOT NULL DEFAULT 0,
  good_review_count INTEGER NOT NULL DEFAULT 0,
  status            TEXT    NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active', 'frozen')),
  created_at        TEXT    NOT NULL,
  last_login_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_community ON users(community_id);

-- ---------------------------------------------------------------- 物品
CREATE TABLE IF NOT EXISTS items (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  community_id    INTEGER REFERENCES communities(id) ON DELETE SET NULL,
  title           TEXT    NOT NULL,
  description     TEXT    NOT NULL DEFAULT '',
  category        TEXT    NOT NULL DEFAULT 'other',
  condition_level TEXT    NOT NULL DEFAULT 'good'
                  CHECK (condition_level IN ('new', 'like_new', 'good', 'fair')),
  trade_mode      TEXT    NOT NULL DEFAULT 'swap'
                  CHECK (trade_mode IN ('swap', 'give')),
  expected_exchange TEXT  NOT NULL DEFAULT '',
  tags            TEXT    NOT NULL DEFAULT '[]',
  images          TEXT    NOT NULL DEFAULT '[]',
  est_value       INTEGER NOT NULL DEFAULT 0,
  status          TEXT    NOT NULL DEFAULT 'available'
                  CHECK (status IN ('available', 'reserved', 'exchanged', 'offline', 'pending_review')),
  view_count      INTEGER NOT NULL DEFAULT 0,
  want_count      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_status   ON items(status);
CREATE INDEX IF NOT EXISTS idx_items_owner    ON items(owner_id);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_community ON items(community_id);

-- ------------------------------------------------------- 多方交换链
CREATE TABLE IF NOT EXISTS swap_chains (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  initiator_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_items TEXT    NOT NULL DEFAULT '[]',   -- 参与交换的物品 id 环序列
  status       TEXT    NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'completed', 'cancelled')),
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);

-- 交换环成员：每人交出 give_item、换得 receive_item，全部确认后原子完成
CREATE TABLE IF NOT EXISTS chain_members (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  chain_id         INTEGER NOT NULL REFERENCES swap_chains(id) ON DELETE CASCADE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  give_item_id     INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  receive_item_id  INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  confirmed        INTEGER NOT NULL DEFAULT 0,
  UNIQUE (chain_id, user_id)
);

-- ------------------------------------------------------- 交换意向 / 交换单
CREATE TABLE IF NOT EXISTS exchange_requests (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id           INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  offered_item_id   INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  requester_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  owner_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message           TEXT    NOT NULL DEFAULT '',
  meet_place        TEXT    NOT NULL DEFAULT '',
  meet_time         TEXT    NOT NULL DEFAULT '',
  status            TEXT    NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'accepted', 'completed', 'rejected', 'cancelled')),
  requester_confirmed INTEGER NOT NULL DEFAULT 0,
  owner_confirmed     INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL,
  completed_at      TEXT
);
CREATE INDEX IF NOT EXISTS idx_ex_status    ON exchange_requests(status);
CREATE INDEX IF NOT EXISTS idx_ex_requester ON exchange_requests(requester_id);
CREATE INDEX IF NOT EXISTS idx_ex_owner     ON exchange_requests(owner_id);


-- ------------------------------------------------------- 会话与消息
CREATE TABLE IF NOT EXISTS conversations (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id         INTEGER REFERENCES items(id) ON DELETE SET NULL,
  user_a_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_message_at TEXT    NOT NULL,
  created_at      TEXT    NOT NULL,
  UNIQUE (item_id, user_a_id, user_b_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content         TEXT    NOT NULL,
  type            TEXT    NOT NULL DEFAULT 'text'
                  CHECK (type IN ('text', 'system', 'image')),
  is_read         INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_msg_conv ON messages(conversation_id, id);

-- ------------------------------------------------------- 评价与信用
CREATE TABLE IF NOT EXISTS reviews (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  exchange_id INTEGER NOT NULL REFERENCES exchange_requests(id) ON DELETE CASCADE,
  reviewer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating      INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment     TEXT    NOT NULL DEFAULT '',
  tags        TEXT    NOT NULL DEFAULT '[]',
  created_at  TEXT    NOT NULL,
  UNIQUE (exchange_id, reviewer_id)
);
CREATE INDEX IF NOT EXISTS idx_review_reviewee ON reviews(reviewee_id);

CREATE TABLE IF NOT EXISTS credit_logs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  change     INTEGER NOT NULL,
  reason     TEXT    NOT NULL,
  ref_type   TEXT    NOT NULL DEFAULT '',
  ref_id     INTEGER,
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_credit_user ON credit_logs(user_id, id);

-- ------------------------------------------------------- 举报 / 通知 / 收藏
CREATE TABLE IF NOT EXISTS reports (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_type TEXT    NOT NULL CHECK (target_type IN ('item', 'user')),
  target_id   INTEGER NOT NULL,
  reason      TEXT    NOT NULL,
  detail      TEXT    NOT NULL DEFAULT '',
  status      TEXT    NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'resolved', 'rejected')),
  handled_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handle_note TEXT    NOT NULL DEFAULT '',
  created_at  TEXT    NOT NULL,
  handled_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_report_status ON reports(status);

CREATE TABLE IF NOT EXISTS notifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT    NOT NULL DEFAULT 'system',
  title      TEXT    NOT NULL,
  content    TEXT    NOT NULL DEFAULT '',
  ref_type   TEXT    NOT NULL DEFAULT '',
  ref_id     INTEGER,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notify_user ON notifications(user_id, id);

CREATE TABLE IF NOT EXISTS favorites (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id    INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  created_at TEXT    NOT NULL,
  UNIQUE (user_id, item_id)
);
