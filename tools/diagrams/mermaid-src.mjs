/** Mermaid 图形源码：设计类图、顺序图、ER 图 */
export const classDiagram = `
classDiagram
  direction LR

  class User {
    +int id
    +String username
    +String nickname
    +int creditScore
    +int exchangeCount
    +register()
    +publishItem()
    +confirmHandover()
  }

  class Community {
    +int id
    +String name
    +String inviteCode
    +memberCount() int
  }

  class Item {
    +int id
    +String title
    +String category
    +int estValue
    +String status
    +String expectedExchange
    +publish()
    +reserve()
    +markExchanged()
    +transferTo(userId)
  }

  class ExchangeRequest {
    +int id
    +String status
    +boolean requesterConfirmed
    +boolean ownerConfirmed
    +accept()
    +reject()
    +cancel()
    +confirm(viewerId)
    +complete()
  }

  class SwapChain {
    +int id
    +String status
    +int[] memberItems
    +confirm(userId)
    +settle()
  }

  class ChainMember {
    +int userId
    +int giveItemId
    +int receiveItemId
    +boolean confirmed
  }

  class Review {
    +int id
    +int rating
    +String comment
  }

  class CreditLog {
    +int id
    +int change
    +String reason
  }

  class Conversation {
    +int id
    +int userAId
    +int userBId
  }

  class Message {
    +int id
    +String content
    +boolean isRead
  }

  class Report {
    +int id
    +String reason
    +String status
    +handle()
  }

  class Notification {
    +int id
    +String title
    +boolean isRead
  }

  class MatchService {
    +findMatches(itemId) List
    +findChains(itemId) List
    +scoreMatch(a, b) double
  }

  class Recommender {
    +recommendForUser(userId) List
  }

  class TextVectorSpace {
    +Map idf
    +embed(text) Vector
    +cosine(a, b) double
  }

  class ExchangeService {
    +refreshItemStatus(itemId)
    +applyTransfer(exchange)
  }

  class CreditService {
    +award(userId, change, reason)
  }

  Community "1" -- "*" User : 包含
  User "1" -- "*" Item : 发布
  User "1" -- "*" ExchangeRequest : 发起/接收
  Item "1" -- "*" ExchangeRequest : 交换标的
  ExchangeRequest "1" -- "0..1" Review : 产生
  User "1" -- "*" CreditLog : 记录
  User "1" -- "*" Notification : 接收
  SwapChain "1" *-- "3" ChainMember : 组成
  ChainMember --> Item : 交出/换得
  Conversation "1" -- "*" Message : 包含
  User "1" -- "*" Report : 提交
  MatchService ..> Item : 分析
  MatchService ..> TextVectorSpace : 使用
  Recommender ..> TextVectorSpace : 使用
  ExchangeRequest ..> ExchangeService : 委托
  ExchangeService ..> CreditService : 调用
`;

export const seqPublish = `
sequenceDiagram
  autonumber
  actor U as 居民
  participant W as 前端 SPA
  participant A as 物品接口
  participant T as 智能打标/审核
  participant D as SQLite

  U->>W: 填写标题、成色、期望交换
  W->>T: GET /api/ai/tags（输入时联想）
  T-->>W: 推荐标签 + 类别
  U->>W: 提交发布
  W->>A: POST /api/items
  A->>T: moderateText + suggestTags
  alt 命中违禁词
    T-->>A: flagged = true
    A->>D: INSERT items(status=pending_review)
    A-->>W: 201 待审核
    W-->>U: 提示进入人工审核
  else 内容合规
    T-->>A: flagged = false
    A->>D: INSERT items(status=available)
    A-->>W: 201 { item }
    W-->>U: 跳转智能匹配页
  end
`;

export const seqExchange = `
sequenceDiagram
  autonumber
  actor A as 居民A
  actor B as 居民B
  participant API as 交换接口
  participant FLOW as 交换流程服务
  participant DB as SQLite

  A->>API: POST /api/exchanges {itemId, offeredItemId}
  API->>DB: 校验物品可交换 / 非自身物品
  API->>DB: INSERT exchange_requests(pending)
  API->>DB: INSERT notifications(B)
  API-->>A: 201 交换单

  B->>API: POST /api/exchanges/:id/accept
  API->>DB: UPDATE status = accepted
  API->>FLOW: refreshItemStatus(两件物品)
  FLOW->>DB: UPDATE items SET status = reserved
  API->>DB: INSERT notifications(A)

  A->>API: POST /api/exchanges/:id/confirm
  API->>DB: 记录 requester_confirmed = 1
  API-->>A: 200 等待对方确认

  B->>API: POST /api/exchanges/:id/confirm
  API->>DB: BEGIN
  API->>FLOW: applyExchangeTransfer()
  FLOW->>DB: 交换 owner_id、状态置 exchanged
  FLOW->>DB: 成交数 +1、信用分 +2、写信用流水
  API->>DB: UPDATE status = completed, COMMIT
  API-->>B: 200 已完成
  API->>DB: INSERT notifications(A/B)
`;

export const seqChain = `
sequenceDiagram
  autonumber
  actor A as 居民A
  participant W as 匹配页
  participant M as 匹配引擎
  participant C as 交换环接口
  participant DB as SQLite

  A->>W: 选择自己的闲置物品
  W->>M: GET /api/ai/chains/:itemId
  M->>DB: 读取可交换物品池
  M->>M: 构建有向图：owner(y) 想要 x 则 x→y
  M->>M: DFS 搜索长度 3 的环并按意图/价值/信用打分
  M-->>W: 交换环候选（含得分与解释）

  A->>C: POST /api/chains {itemIds}
  C->>M: verifyChain() 复核闭环与归属
  C->>DB: BEGIN 写入 swap_chains + 3 条 chain_members
  C->>DB: 物品置为 reserved，通知全体成员
  C->>DB: COMMIT

  loop 三位成员依次确认
    A->>C: POST /api/chains/:id/confirm
    C->>DB: chain_members.confirmed = 1
    C-->>A: 200 未全员确认
  end

  C->>DB: BEGIN 全员确认后原子交割
  C->>DB: 按环方向交换所有权、写信用流水
  C->>DB: swap_chains.status = completed, COMMIT
  C-->>A: 200 三方交换完成
`;

export const seqMatch = `
sequenceDiagram
  autonumber
  actor U as 居民
  participant W as 前端
  participant M as 匹配引擎
  participant V as 文本向量空间
  participant R as 推荐服务
  participant DB as SQLite

  U->>W: 打开"智能匹配"
  W->>M: GET /api/ai/matches/:itemId
  M->>DB: 载入可交换物品池（含主人信用）
  M->>V: 对池内物品建 tf-idf 向量
  loop 每个候选物品
    M->>V: 计算"我想要"与候选的相似度
    M->>V: 计算"对方想要"与我的相似度
    M->>M: 融合价值/社区/信用/时效打分
  end
  M-->>W: Top-N 匹配 + 分项解释

  U->>W: 切换到"为你推荐"
  W->>R: GET /api/ai/recommendations
  R->>DB: 读取我的期望与收藏、历史成交类别
  R->>V: 构建偏好向量并计算余弦
  R-->>W: 推荐列表（含理由，冷启动降级为热门）
`;

export const seqReport = `
sequenceDiagram
  autonumber
  actor R as 举报人
  actor M as 管理员
  participant API as 运营接口
  participant DB as SQLite
  participant CR as 信用服务

  R->>API: POST /api/items/:id/report {reason}
  API->>DB: INSERT reports(pending)
  API->>DB: 通知全部管理员
  API-->>R: 201 已受理

  M->>API: GET /api/admin/reports?status=pending
  API-->>M: 待处理举报列表（含被举报物）

  alt 举报成立
    M->>API: PATCH /api/admin/reports/:id {status: resolved}
    API->>DB: 物品置为 offline
    API->>CR: award(发布者, -10)
    CR->>DB: 写信用流水并更新信用分
    API->>DB: 通知举报人与被举报人
  else 举报不成立
    M->>API: PATCH /api/admin/reports/:id {status: rejected}
    API->>DB: 记录处理说明，物品保持展示
  end
  API-->>M: 200 处理完成
`;

export const erDiagram = `
erDiagram
  COMMUNITIES ||--o{ USERS : "归属"
  USERS ||--o{ ITEMS : "发布"
  USERS ||--o{ EXCHANGE_REQUESTS : "发起/接收"
  ITEMS ||--o{ EXCHANGE_REQUESTS : "作为标的/对价"
  EXCHANGE_REQUESTS ||--o| REVIEWS : "产生"
  USERS ||--o{ CREDIT_LOGS : "记录"
  USERS ||--o{ CONVERSATIONS : "参与"
  CONVERSATIONS ||--o{ MESSAGES : "包含"
  USERS ||--o{ NOTIFICATIONS : "接收"
  USERS ||--o{ REPORTS : "提交"
  USERS ||--o{ FAVORITES : "收藏"
  ITEMS ||--o{ FAVORITES : "被收藏"
  SWAP_CHAINS ||--|{ CHAIN_MEMBERS : "组成"
  USERS ||--o{ CHAIN_MEMBERS : "参与"
  ITEMS ||--o{ CHAIN_MEMBERS : "交出/换得"

  COMMUNITIES {
    int id PK
    string name
    string invite_code
    real lat
    real lng
  }
  USERS {
    int id PK
    string username
    string password_hash
    int community_id FK
    int credit_score
    int exchange_count
    string role
  }
  ITEMS {
    int id PK
    int owner_id FK
    int community_id FK
    string title
    string category
    string expected_exchange
    int est_value
    string status
  }
  EXCHANGE_REQUESTS {
    int id PK
    int item_id FK
    int offered_item_id FK
    int requester_id FK
    int owner_id FK
    string status
    int requester_confirmed
    int owner_confirmed
  }
  SWAP_CHAINS {
    int id PK
    int initiator_id FK
    string member_items
    string status
  }
  CHAIN_MEMBERS {
    int id PK
    int chain_id FK
    int user_id FK
    int give_item_id FK
    int receive_item_id FK
    int confirmed
  }
  REVIEWS {
    int id PK
    int exchange_id FK
    int reviewer_id FK
    int reviewee_id FK
    int rating
  }
  CREDIT_LOGS {
    int id PK
    int user_id FK
    int change
    string reason
  }
  CONVERSATIONS {
    int id PK
    int item_id FK
    int user_a_id FK
    int user_b_id FK
  }
  MESSAGES {
    int id PK
    int conversation_id FK
    int sender_id FK
    string content
    int is_read
  }
  REPORTS {
    int id PK
    int reporter_id FK
    string target_type
    int target_id
    string reason
    string status
  }
  NOTIFICATIONS {
    int id PK
    int user_id FK
    string title
    int is_read
  }
  FAVORITES {
    int id PK
    int user_id FK
    int item_id FK
  }
`;

