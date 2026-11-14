/**
 * 演示数据：3 个社区、14 位邻居、40 件闲置物品，以及完整的交换/评价/消息样本。
 * 运行 `npm run seed` 会重建数据库；服务首次启动且库为空时也会自动执行。
 */
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hashPassword } from '../lib/auth.js';
import { closeDb, getDb, now, openDb } from './index.js';
import { config } from '../config.js';

const daysAgo = (n, hours = 0) => new Date(Date.now() - n * 86400000 - hours * 3600000).toISOString();
const j = (v) => JSON.stringify(v);

const COMMUNITIES = [
  { key: 'sun', name: '阳光花园', district: '朝阳区', address: '阳光花园 1 期 3 号门', lat: 39.9219, lng: 116.4631, invite: 'SUN123', description: '2018 年交房的老小区，绿化好，800 余户，邻里互助氛围浓厚。' },
  { key: 'cuhu', name: '翠湖名邸', district: '海淀区', address: '翠湖名邸西区 2 号门', lat: 39.9912, lng: 116.2814, invite: 'CUHU88', description: '新建商品房社区，年轻家庭居多，二手母婴用品流通量大。' },
  { key: 'heyuan', name: '和苑小区', district: '西城区', address: '和苑小区北门', lat: 39.9021, lng: 116.3817, invite: 'HEYUAN', description: '单位家属院，老年人较多，小家电、书籍交换需求旺盛。' },
];

const USERS = [
  { key: 'taixin', username: 'taixin', nickname: '邰新', community: 'sun', building: '3 号楼', room: '502', credit: 88, exchanges: 12, goods: 10, bio: '骑行爱好者，家里闲置不少，喜欢以物换物。' },
  { key: 'diaoyuhao', username: 'diaoyuhao', nickname: '刁玉豪', community: 'sun', building: '5 号楼', room: '201', credit: 92, exchanges: 15, goods: 13, bio: '两个孩子的爸爸，热衷儿童绘本和家居好物。' },
  { key: 'fuchenglin', username: 'fuchenglin', nickname: '付成林', community: 'cuhu', building: '2 号楼', room: '1101', credit: 80, exchanges: 7, goods: 5, bio: '咖啡重度爱好者，家里咖啡器具很多。' },
  { key: 'liumin', username: 'liumin', nickname: '刘敏', community: 'sun', building: '1 号楼', room: '603', credit: 76, exchanges: 5, goods: 4, bio: '全职妈妈，擅长烘焙，想给孩子换些绘本。' },
  { key: 'chenchen', username: 'chenchen', nickname: '陈晨', community: 'heyuan', building: '8 号楼', room: '302', credit: 85, exchanges: 9, goods: 8, bio: '健身和徒步爱好者，周末常带娃。' },
  { key: 'sunyue', username: 'sunyue', nickname: '孙悦', community: 'sun', building: '6 号楼', room: '1201', credit: 70, exchanges: 3, goods: 2, bio: '刚搬来半年，家里有不少宝宝用品闲置。' },
  { key: 'majundong', username: 'majundong', nickname: '马骏东', community: 'cuhu', building: '3 号楼', room: '802', credit: 65, exchanges: 1, goods: 1, bio: '数码爱好者，喜欢折腾外设。' },
  { key: 'hanmei', username: 'hanmei', nickname: '韩梅', community: 'heyuan', building: '4 号楼', room: '205', credit: 95, exchanges: 20, goods: 18, bio: '退休教师，社区志愿活动积极分子，信用分常年第一。' },
  { key: 'wuxiao', username: 'wuxiao', nickname: '吴晓', community: 'sun', building: '2 号楼', room: '401', credit: 62, exchanges: 0, goods: 0, bio: '附近高校学生，刚加入邻里换。' },
  { key: 'zhoujie', username: 'zhoujie', nickname: '周杰', community: 'cuhu', building: '5 号楼', room: '301', credit: 78, exchanges: 6, goods: 5, bio: '音乐老师，喜欢带孩子做手工。' },
  { key: 'yangfan', username: 'yangfan', nickname: '杨帆', community: 'heyuan', building: '6 号楼', room: '101', credit: 82, exchanges: 8, goods: 7, bio: '钓鱼、露营爱好者，工具类闲置多。' },
  { key: 'xuqing', username: 'xuqing', nickname: '徐晴', community: 'sun', building: '4 号楼', room: '702', credit: 90, exchanges: 11, goods: 10, bio: '自由设计师，喜欢香薰、拼图和旧物改造。' },
  { key: 'guanli', username: 'guanli', nickname: '张管理员', community: 'sun', building: '物业', room: '办公室', credit: 100, exchanges: 0, goods: 0, role: 'community_admin', bio: '阳光花园物业服务中心，负责社区日常管理。' },
  { key: 'admin', username: 'admin', nickname: '平台运营员', community: null, building: '', room: '', credit: 100, exchanges: 0, goods: 0, role: 'platform_admin', bio: '邻里换平台运营团队。' },
];

const ITEMS = [
  // —— 邰新
  { key: 'bike', owner: 'taixin', title: '捷安特山地自行车 27 速', category: 'sports', condition: 'like_new', expected: '想换一台护眼台灯或者桌面小家电，给孩子写作业用', tags: ['自行车', '山地车', '骑行', '捷安特'], value: 850, days: 2,
    desc: '去年买的 ATX 系列，骑行不到 300 公里，链条和刹车都刚保养过。换了电动车之后一直放在楼道里，希望能换给真正骑行的人。' },
  { key: 'kindle', owner: 'taixin', title: 'Kindle Paperwhite 4 电子书阅读器', category: 'digital', condition: 'good', expected: '想换一台家用半自动咖啡机，早上能喝一杯手冲', tags: ['Kindle', '电子书', '阅读器'], value: 380, days: 5,
    desc: '8G 版本，带原装保护套和充电线，屏幕无划痕。看书时间少了，想换咖啡机培养新爱好。' },
  { key: 'desk', owner: 'taixin', title: '实木书桌 120×60cm', category: 'furniture', condition: 'good', expected: '想换儿童学习桌椅，孩子上小学了', tags: ['书桌', '实木', '家具'], value: 400, days: 8,
    desc: '橡木贴皮，桌面有一道浅划痕（见图），结构稳固，可自提。想给孩子换一套可升降的学习桌。' },

  // —— 刁玉豪
  { key: 'lamp', owner: 'diaoyuhao', title: '小米护眼台灯 Pro', category: 'appliance', condition: 'like_new', expected: '想换一辆通勤自行车，我上班骑车 10 分钟', tags: ['台灯', '护眼灯', '小米'], value: 120, days: 1,
    desc: '买给孩子写作业用的，后来买了落地灯就闲置了，无频闪、可调色温，成色很新。' },
  { key: 'soymilk', owner: 'diaoyuhao', title: '九阳破壁豆浆机', category: 'appliance', condition: 'good', expected: '想换儿童绘本或者毛绒玩具', tags: ['豆浆机', '破壁机', '厨房'], value: 180, days: 4,
    desc: '用了不到十次，家里早餐改喝牛奶了。附赠原装滤网和量杯。' },
  { key: 'scooter', owner: 'diaoyuhao', title: '儿童三轮滑板车', category: 'toy', condition: 'good', expected: '想换儿童绘本，适合 3-6 岁', tags: ['滑板车', '儿童', '玩具'], value: 90, days: 6,
    desc: '孩子长大了骑不了，轮子顺滑，把手可调高度，已清洁消毒。' },
  { key: 'succulent', owner: 'diaoyuhao', title: '多肉盆栽 12 盆打包', category: 'plant', condition: 'like_new', expected: '想换一个香薰机或者加湿器', tags: ['多肉', '绿植', '盆栽'], value: 60, days: 9,
    desc: '自己叶插带大的，状态很好，连原本的陶盆一起送。家里阳台实在放不下了。' },

  // —— 付成林
  { key: 'coffee', owner: 'fuchenglin', title: '德龙半自动咖啡机 EC155', category: 'appliance', condition: 'good', expected: '想换一辆婴儿推车，二宝刚出生', tags: ['咖啡机', '德龙', '半自动'], value: 600, days: 3,
    desc: '用了两年，每天一杯，刚做过除垢。附送压粉锤和奶泡杯。想给刚出生的二宝换一辆推车。' },
  { key: 'keyboard', owner: 'fuchenglin', title: 'IKBC 机械键盘 87 键', category: 'digital', condition: 'good', expected: '想换显示器支架或者桌面收纳', tags: ['键盘', '机械键盘', '办公'], value: 260, days: 7,
    desc: '红轴，打字手感清脆，键帽略有使用痕迹，功能一切正常。' },
  { key: 'ladder', owner: 'fuchenglin', title: '铝合金折叠梯 5 步', category: 'tool', condition: 'good', expected: '想换钓鱼竿或者露营装备', tags: ['梯子', '折叠梯', '工具'], value: 200, days: 11,
    desc: '装修时买的，承重 150kg，收起来只有 15cm 厚。装修结束后基本闲置。' },

  // —— 刘敏
  { key: 'airfryer', owner: 'liumin', title: '飞利浦空气炸锅 HD9200', category: 'appliance', condition: 'like_new', expected: '想换孩子看的绘本或者童书，3-6 岁', tags: ['空气炸锅', '厨电', '飞利浦'], value: 260, days: 2,
    desc: '用了三个月，家里换了蒸烤箱就闲置。带说明书和原装烤架，内胆无划痕。' },
  { key: 'babychair', owner: 'liumin', title: '宝宝餐椅 可折叠', category: 'toy', condition: 'good', expected: '想换儿童绘本或者玩具', tags: ['餐椅', '宝宝', '母婴'], value: 120, days: 5,
    desc: '孩子三岁了坐不下了，可折叠不占地方，餐盘可拆洗。' },
  { key: 'plush', owner: 'liumin', title: '毛绒玩具一大袋（8 只）', category: 'toy', condition: 'good', expected: '想换厨房小家电', tags: ['毛绒玩具', '玩偶', '儿童'], value: 50, days: 10,
    desc: '都清洗晾晒过，有小熊、兔子、恐龙等，适合送小朋友。' },
  { key: 'bottle', owner: 'liumin', title: '象印保温杯 480ml', category: 'kitchen', condition: 'like_new', expected: '想换一个养生壶或者咖啡手冲壶', tags: ['保温杯', '象印', '水杯'], value: 140, days: 12,
    desc: '单位发的，家里杯子太多用不上，全新未使用，包装还在。' },

  // —— 陈晨
  { key: 'picturebook', owner: 'chenchen', title: '儿童绘本套装 30 册（3-6 岁）', category: 'book', condition: 'good', expected: '想换厨房小家电，比如空气炸锅、豆浆机', tags: ['绘本', '童书', '儿童', '亲子'], value: 150, days: 3,
    desc: '包括《猜猜我有多爱你》《好饿的毛毛虫》等经典绘本，孩子已上小学，书页干净无涂画。' },
  { key: 'yogamat', owner: 'chenchen', title: '瑜伽垫 + 泡沫轴套装', category: 'sports', condition: 'good', expected: '想换一个养生壶或者煮茶器', tags: ['瑜伽垫', '健身', '泡沫轴'], value: 150, days: 6,
    desc: '在家练了半年，现在改去健身房了。8mm 加厚，附赠收纳带。' },
  { key: 'fan', owner: 'chenchen', title: '美的落地扇 静音款', category: 'appliance', condition: 'good', expected: '想换一个加湿器，北方太干了', tags: ['电风扇', '落地扇', '美的'], value: 110, days: 8,
    desc: '去年夏天买的，遥控和定时都正常，扇叶已清洗。' },
  { key: 'backpack', owner: 'chenchen', title: '户外帆布双肩包 30L', category: 'clothing', condition: 'good', expected: '想换露营装备或者登山杖', tags: ['背包', '帆布包', '户外'], value: 80, days: 14,
    desc: '徒步用过几次，耐磨防水，背带加厚。' },

  // —— 孙悦
  { key: 'stroller', owner: 'sunyue', title: '好孩子婴儿推车 可坐可躺', category: 'toy', condition: 'good', expected: '想换一个电子书阅读器，Kindle 最好', tags: ['婴儿车', '推车', '母婴'], value: 450, days: 4,
    desc: '孩子两岁半了用不上，可一键收车，遮阳篷完好，已整体消毒。' },
  { key: 'humidifier', owner: 'sunyue', title: '德尔玛加湿器 4L', category: 'appliance', condition: 'good', expected: '想换一个空气炸锅或者电风扇', tags: ['加湿器', '德尔玛', '家电'], value: 130, days: 7,
    desc: '雾量可调，静音，滤芯刚换过。搬家后房间有新风，用不上了。' },
  { key: 'coat', owner: 'sunyue', title: '女款短款羽绒服 M 码', category: 'clothing', condition: 'like_new', expected: '想换儿童绘本或者毛绒玩具', tags: ['羽绒服', '女装', '冬装'], value: 220, days: 13,
    desc: '只穿过一个冬天，无破损无污渍，已干洗。' },

  // —— 马骏东
  { key: 'mouse', owner: 'majundong', title: '罗技 G502 无线游戏鼠标', category: 'digital', condition: 'good', expected: '想换电子书阅读器或者蓝牙音箱', tags: ['鼠标', '罗技', '游戏'], value: 300, days: 2,
    desc: '用了半年，按键无粘连，附配重块和充电线。' },
  { key: 'monitorarm', owner: 'majundong', title: '显示器气压支架 单臂', category: 'digital', condition: 'like_new', expected: '想换机械键盘或者桌面收纳', tags: ['显示器支架', '桌面', '办公'], value: 150, days: 9,
    desc: '支持 27 寸以内显示器，气压升降顺滑，安装配件齐全。' },
  { key: 'dumbbell', owner: 'majundong', title: '可调节哑铃 20kg 一对', category: 'sports', condition: 'good', expected: '想换露营灯或者户外装备', tags: ['哑铃', '健身', '力量'], value: 200, days: 15,
    desc: '片式可调，家用足够，自提较重。' },

  // —— 韩梅
  { key: 'pourover', owner: 'hanmei', title: 'Hario 手冲咖啡壶套装', category: 'kitchen', condition: 'like_new', expected: '想换养生壶或者破壁机', tags: ['手冲壶', '咖啡', 'Hario'], value: 220, days: 5,
    desc: '女儿送的，用了几次还是习惯喝茶。壶、滤杯、分享壶都在。' },
  { key: 'gardentool', owner: 'hanmei', title: '园艺工具九件套', category: 'tool', condition: 'good', expected: '想换一个蓝牙音箱或者花架', tags: ['园艺', '工具', '花铲'], value: 120, days: 6,
    desc: '铲、耙、剪子都齐全，木柄有些使用痕迹，功能完好。' },
  { key: 'basket', owner: 'hanmei', title: '藤编收纳筐（3 个装）', category: 'furniture', condition: 'like_new', expected: '想换绿植或者花盆', tags: ['收纳筐', '藤编', '收纳'], value: 90, days: 10,
    desc: '尺寸分别是 40、35、30cm，一直放在柜子里，没用过几次。' },
  { key: 'kettle', owner: 'hanmei', title: '养生壶 1.5L 带炖盅', category: 'kitchen', condition: 'good', expected: '想换一套茶具或者保温杯', tags: ['养生壶', '煮茶器', '厨房'], value: 160, days: 16,
    desc: '煮茶、炖汤都可以，玻璃壶身无裂纹，底座正常。' },

  // —— 吴晓
  { key: 'textbook', owner: 'wuxiao', title: '《大学英语》教材 1-4 册', category: 'book', condition: 'good', expected: '想换一个键盘或者显示器', tags: ['教材', '英语', '大学'], value: 80, days: 4,
    desc: '上学期用过的教材，笔记都写在便签上，可以撕掉。' },
  { key: 'steamer', owner: 'wuxiao', title: '手持挂烫机', category: 'appliance', condition: 'good', expected: '想换台灯或者桌面收纳', tags: ['挂烫机', '熨烫', '小家电'], value: 100, days: 12,
    desc: '宿舍限电不让用，全新未拆封，是家里带来的。' },

  // —— 周杰
  { key: 'kidbike', owner: 'zhoujie', title: '儿童自行车 16 寸', category: 'sports', condition: 'good', expected: '想换乐高积木或者拼图', tags: ['儿童自行车', '童车', '骑行'], value: 260, days: 3,
    desc: '带辅助轮，孩子长高骑不了了，刹车灵敏，已上油。' },
  { key: 'lego', owner: 'zhoujie', title: '乐高城市系列 60198 货运火车', category: 'toy', condition: 'good', expected: '想换儿童绘本或者桌游', tags: ['乐高', '积木', '火车'], value: 500, days: 7,
    desc: '件数齐全，说明书在，轨道和遥控都正常，已按颜色分装。' },
  { key: 'speaker', owner: 'zhoujie', title: 'JBL GO3 蓝牙音箱', category: 'digital', condition: 'like_new', expected: '想换园艺工具或者收纳筐', tags: ['音箱', '蓝牙', 'JBL'], value: 180, days: 11,
    desc: '买了不到三个月，音质不错，防水，带原装挂绳。' },

  // —— 杨帆
  { key: 'campchair', owner: 'yangfan', title: '折叠露营椅（2 把）', category: 'sports', condition: 'good', expected: '想换哑铃或者健身器材', tags: ['露营', '折叠椅', '户外'], value: 120, days: 5,
    desc: '带杯架和收纳袋，承重 120kg，用过两次。' },
  { key: 'fishingrod', owner: 'yangfan', title: '碳素钓鱼竿 4.5 米', category: 'sports', condition: 'good', expected: '想换折叠梯或者工具箱', tags: ['钓鱼竿', '渔具', '户外'], value: 220, days: 9,
    desc: '调性偏硬，适合野钓，附竿包和备用竿稍。' },
  { key: 'pothos', owner: 'yangfan', title: '绿萝大盆（带花架）', category: 'plant', condition: 'like_new', expected: '想换藤编收纳筐或者花盆', tags: ['绿萝', '绿植', '花架'], value: 70, days: 14,
    desc: '养了两年，藤蔓已经垂到地面，需要一个光线好的地方。' },

  // —— 徐晴
  { key: 'sofa', owner: 'xuqing', title: '单人布艺沙发 米白色', category: 'furniture', condition: 'good', expected: '想换实木书桌或者书架', tags: ['沙发', '布艺', '家具'], value: 350, days: 6,
    desc: '坐感偏软，套子可拆洗，已清洗。换了户型放不下，需要自提。' },
  { key: 'diffuser', owner: 'xuqing', title: '无印良品超声波香薰机', category: 'appliance', condition: 'like_new', expected: '想换多肉盆栽或者绿植', tags: ['香薰机', '无印良品', '香薰'], value: 160, days: 8,
    desc: '带原装电源和量杯，雾化正常，还剩下半瓶精油一起送。' },
  { key: 'downjacket', owner: 'xuqing', title: '女款长款羽绒服 90 白鸭绒', category: 'clothing', condition: 'good', expected: '想换短款羽绒服或者大衣', tags: ['羽绒服', '冬装', '女装'], value: 300, days: 10,
    desc: '去年冬天买的，S 码，保暖性很好，袖口有轻微磨损。' },
  { key: 'puzzle', owner: 'xuqing', title: '1000 片风景拼图（含框）', category: 'toy', condition: 'like_new', expected: '想换乐高积木或者桌游', tags: ['拼图', '桌游', '益智'], value: 90, days: 17,
    desc: '拼过一次就装框了，片数齐全，木框一起送。' },
];

function insertUser(db, u, communityMap, ts) {
  const result = db.prepare(`
    INSERT INTO users (username, password_hash, nickname, avatar, phone, role, community_id,
                       building, room, bio, credit_score, exchange_count, good_review_count, created_at)
    VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(
      u.username, hashPassword('123456'), u.nickname, `1380000${String(Math.floor(Math.random() * 9000) + 1000)}`,
      u.role || 'resident', u.community ? communityMap.get(u.community) : null,
      u.building, u.room, u.bio || '', u.credit, u.exchanges || 0, u.goods || 0, ts,
    );
  return Number(result.lastInsertRowid);
}

export function seedAll(db) {
  const ts = daysAgo(60);
  const communityMap = new Map();
  for (const c of COMMUNITIES) {
    const r = db.prepare(`
      INSERT INTO communities (name, district, address, lat, lng, invite_code, description, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(c.name, c.district, c.address, c.lat, c.lng, c.invite, c.description, ts);
    communityMap.set(c.key, Number(r.lastInsertRowid));
  }

  const userMap = new Map();
  for (const u of USERS) {
    userMap.set(u.key, insertUser(db, u, communityMap, ts));
  }

  const itemMap = new Map();
  for (const it of ITEMS) {
    const ownerId = userMap.get(it.owner);
    const communityOfOwner = USERS.find((u) => u.key === it.owner).community;
    const r = db.prepare(`
      INSERT INTO items (owner_id, community_id, title, description, category, condition_level,
                         trade_mode, expected_exchange, tags, images, est_value, status,
                         view_count, want_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'swap', ?, ?, '[]', ?, 'available', ?, ?, ?, ?)`)
      .run(
        ownerId, communityOfOwner ? communityMap.get(communityOfOwner) : null,
        it.title, it.desc, it.category, it.condition, it.expected,
        j(it.tags), it.value,
        Math.floor(Math.random() * 60) + 5, Math.floor(Math.random() * 8),
        daysAgo(it.days), daysAgo(it.days),
      );
    itemMap.set(it.key, Number(r.lastInsertRowid));
  }

  /* -------------------------------------------------- 已完成交换（含交割） */
  const completed = [
    { offer: 'yogamat', target: 'kettle', requester: 'chenchen', owner: 'hanmei', place: '和苑小区快递柜旁', time: '3 月 18 日 19:00', days: 22, rating1: 5, rating2: 5, comment1: '韩老师人很好，东西和描述完全一致，还多送了一包茶叶！', comment2: '陈晨很守时，物品干净整洁，非常愉快的交换。' },
    { offer: 'bottle', target: 'humidifier', requester: 'liumin', owner: 'sunyue', place: '阳光花园 3 号门', time: '3 月 25 日 10:30', days: 12, rating1: 4, rating2: 5, comment1: '加湿器没问题，就是滤芯该换了，整体满意。', comment2: '刘敏姐姐特别客气，还带了自制饼干，下次还愿意交换。' },
    { offer: 'desk', target: 'sofa', requester: 'taixin', owner: 'xuqing', place: '阳光花园 4 号楼门口', time: '3 月 28 日 15:00', days: 6, rating1: 5, rating2: 5, comment1: '沙发成色比想象中还好，徐老师还帮我把书桌搬下楼，太暖心了。', comment2: '邰新很爽快，书桌和描述一致，交易过程非常顺利。' },
  ];
  for (const ex of completed) {
    const targetId = itemMap.get(ex.target);
    const offerId = itemMap.get(ex.offer);
    const requesterId = userMap.get(ex.requester);
    const ownerId = userMap.get(ex.owner);
    const createdAt = daysAgo(ex.days);
    const r = db.prepare(`
      INSERT INTO exchange_requests (item_id, offered_item_id, requester_id, owner_id, message,
        meet_place, meet_time, status, requester_confirmed, owner_confirmed, created_at, updated_at, completed_at)
      VALUES (?, ?, ?, ?, '约个时间面交吧，我这边随时方便。', ?, ?, 'completed', 1, 1, ?, ?, ?)`)
      .run(targetId, offerId, requesterId, ownerId, ex.place, ex.time, createdAt, daysAgo(ex.days - 1), daysAgo(ex.days - 1));
    const exchangeId = Number(r.lastInsertRowid);

    // 所有权互换
    const reqRow = db.prepare('SELECT community_id FROM users WHERE id = ?').get(requesterId);
    const ownRow = db.prepare('SELECT community_id FROM users WHERE id = ?').get(ownerId);
    db.prepare("UPDATE items SET owner_id = ?, community_id = ?, status = 'exchanged' WHERE id = ?")
      .run(requesterId, reqRow.community_id, targetId);
    db.prepare("UPDATE items SET owner_id = ?, community_id = ?, status = 'exchanged' WHERE id = ?")
      .run(ownerId, ownRow.community_id, offerId);

    db.prepare(`INSERT INTO reviews (exchange_id, reviewer_id, reviewee_id, rating, comment, tags, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(exchangeId, requesterId, ownerId, ex.rating1, ex.comment1, j(['准时', '好沟通']), daysAgo(ex.days - 1));
    db.prepare(`INSERT INTO reviews (exchange_id, reviewer_id, reviewee_id, rating, comment, tags, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(exchangeId, ownerId, requesterId, ex.rating2, ex.comment2, j(['物品描述真实']), daysAgo(ex.days - 1));
  }

  /* -------------------------------------------------- 进行中的交换单 */
  const ongoing = [
    { offer: 'steamer', target: 'lamp', requester: 'wuxiao', owner: 'diaoyuhao', status: 'pending', days: 0, message: '刁哥你好，这个挂烫机全新没拆封，想换你的护眼台灯，可以吗？', place: '', time: '' },
    { offer: 'mouse', target: 'kindle', requester: 'majundong', owner: 'taixin', status: 'pending', days: 1, message: '哥，我这鼠标才用半年，换你的 Kindle 看看书，行不？', place: '', time: '' },
    { offer: 'fishingrod', target: 'ladder', requester: 'yangfan', owner: 'fuchenglin', status: 'accepted', days: 2, message: '梯子正好家里要装灯用，钓鱼竿给你补个差。', place: '翠湖名邸 2 号门门岗', time: '本周六上午 10:00' },
    { offer: 'speaker', target: 'gardentool', requester: 'zhoujie', owner: 'hanmei', status: 'pending', days: 3, message: '韩老师，这套工具您还需要吗？我用音箱和您换。', place: '', time: '' },
  ];
  for (const ex of ongoing) {
    const targetId = itemMap.get(ex.target);
    const offerId = itemMap.get(ex.offer);
    const requesterId = userMap.get(ex.requester);
    const ownerId = userMap.get(ex.owner);
    const createdAt = daysAgo(ex.days);
    const r = db.prepare(`
      INSERT INTO exchange_requests (item_id, offered_item_id, requester_id, owner_id, message,
        meet_place, meet_time, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(targetId, offerId, requesterId, ownerId, ex.message, ex.place, ex.time, ex.status, createdAt, createdAt);
    const exchangeId = Number(r.lastInsertRowid);
    if (ex.status === 'accepted') {
      db.prepare("UPDATE items SET status = 'reserved' WHERE id IN (?, ?)").run(targetId, offerId);
    }
    db.prepare(`INSERT INTO notifications (user_id, type, title, content, ref_type, ref_id, is_read, created_at)
      VALUES (?, 'exchange', '收到新的交换意向', ?, 'exchange', ?, 0, ?)`)
      .run(ownerId, `${USERS.find((u) => u.key === ex.requester).nickname} 想和你交换物品`, exchangeId, createdAt);
  }

  /* -------------------------------------------------------------- 会话 */
  const conversations = [
    {
      item: 'lamp', a: 'wuxiao', b: 'diaoyuhao', days: 1,
      messages: [
        ['wuxiao', '刁哥好，看到你的护眼台灯了，我有个全新的挂烫机，孩子写作业是不是正需要台灯？'],
        ['diaoyuhao', '是的，正好在给孩子挑台灯。你的挂烫机是什么型号呀？'],
        ['wuxiao', '美的手持款，宿舍限电一直没用过，包装都还在。'],
        ['diaoyuhao', '那挺好的，我这台灯用了一年多，功能都正常，晚上我把细节图发你。'],
      ],
    },
    {
      item: 'kindle', a: 'majundong', b: 'taixin', days: 2,
      messages: [
        ['majundong', '邰哥，Kindle 还在吗？我想换来看看书。'],
        ['taixin', '在的，屏幕没有划痕，带原装套。你那鼠标用多久了？'],
        ['majundong', '半年，基本全新，配重块和线都在。'],
      ],
    },
  ];
  for (const conv of conversations) {
    const [a, b] = [userMap.get(conv.a), userMap.get(conv.b)].sort((x, y) => x - y);
    const r = db.prepare(`
      INSERT INTO conversations (item_id, user_a_id, user_b_id, last_message_at, created_at)
      VALUES (?, ?, ?, ?, ?)`)
      .run(itemMap.get(conv.item), a, b, daysAgo(conv.days, 1), daysAgo(conv.days + 1));
    const convId = Number(r.lastInsertRowid);
    conv.messages.forEach(([who, content], index) => {
      db.prepare(`INSERT INTO messages (conversation_id, sender_id, content, type, is_read, created_at)
        VALUES (?, ?, ?, 'text', ?, ?)`)
        .run(convId, userMap.get(who), content, index === conv.messages.length - 1 ? 0 : 1,
          daysAgo(conv.days, 6 - index * 2));
    });
  }

  /* ------------------------------------------------- 收藏 / 通知 / 信用 */
  const favorites = [
    ['taixin', 'lamp'], ['taixin', 'coffee'], ['diaoyuhao', 'bike'], ['chenchen', 'airfryer'], ['xuqing', 'succulent'],
  ];
  for (const [user, item] of favorites) {
    db.prepare('INSERT OR IGNORE INTO favorites (user_id, item_id, created_at) VALUES (?, ?, ?)')
      .run(userMap.get(user), itemMap.get(item), daysAgo(2));
  }

  const notices = [
    ['taixin', 'exchange', '交换已完成 🎉', '你和徐晴的交换已完成，别忘了给对方一个评价。', 3],
    ['taixin', 'system', '你的物品本周被浏览 26 次', '「捷安特山地自行车 27 速」本周浏览量上升，有 3 位邻居收藏了它。', 1],
    ['diaoyuhao', 'review', '收到一条新评价', '陈晨给出 5 星评价：物品描述真实，沟通顺畅！', 4],
    ['liumin', 'audit', '物品审核通过', '「飞利浦空气炸锅 HD9200」已通过审核，正常展示中。', 2],
  ];
  for (const [user, type, title, content, days] of notices) {
    db.prepare(`INSERT INTO notifications (user_id, type, title, content, ref_type, ref_id, is_read, created_at)
      VALUES (?, ?, ?, ?, '', NULL, ?, ?)`).run(userMap.get(user), type, title, content, 0, daysAgo(days));
  }

  const creditLogs = [
    ['taixin', 2, '完成一次闲置交换', 20], ['taixin', 2, '收到好评', 19], ['taixin', 2, '完成一次闲置交换', 12],
    ['diaoyuhao', 2, '收到好评', 18], ['diaoyuhao', 2, '完成一次闲置交换', 15], ['hanmei', 2, '收到好评', 21],
    ['wuxiao', -0, '完成实名与楼栋认证', 30],
  ];
  for (const [user, change, reason, days] of creditLogs) {
    db.prepare(`INSERT INTO credit_logs (user_id, change, reason, ref_type, ref_id, created_at)
      VALUES (?, ?, ?, '', NULL, ?)`).run(userMap.get(user), change, reason, daysAgo(days));
  }

  return {
    communities: COMMUNITIES.length,
    users: USERS.length,
    items: ITEMS.length,
    completedExchanges: completed.length,
    ongoingExchanges: ongoing.length,
    conversations: conversations.length,
  };
}

export function seedIfEmpty(db) {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return false;
  seedAll(db);
  return true;
}

/* ------------------------------------------------------------------ CLI */
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  if (process.argv.includes('--reset') && fs.existsSync(config.dbPath)) {
    closeDb();
    for (const suffix of ['', '-wal', '-shm']) {
      const file = `${config.dbPath}${suffix}`;
      if (fs.existsSync(file)) fs.rmSync(file);
    }
  }
  const db = openDb();
  const summary = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (summary > 0) {
    console.log('[seed] 数据库已有数据，如需重建请使用 npm run seed（--reset）');
  } else {
    const result = seedAll(db);
    console.log('[seed] 演示数据写入完成：', result);
  }
}


