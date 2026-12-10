/* =========================================================================
 * solver_bundle.js —— 由 websolver/build_bundle.js 自动生成，勿手改
 * 源：solve/engine.js  solve/solver.js  solve/difficulty.js  solve/metapuzzles.js
 * 生成时间：2026-12-09T13:01:19.719Z
 * ========================================================================= */
(function(global){
'use strict';

var __defs = Object.create(null);
var __cache = Object.create(null);
function __def(name, fn){ __defs[name] = fn; }
function __req(name){
  var hit = __cache[name];
  if(hit) return hit.exports;
  var m = { exports: {} };
  __cache[name] = m;
  var fn = __defs[name];
  if(!fn) throw new Error('[bundle] module not found: ' + name);
  fn(m, m.exports, __req);
  return m.exports;
}

/* ---- 关卡文件的虚拟文件表：调用方 setFile('levels.js', text) ---- */
var __virtualFiles = Object.create(null);
function __setFile(name, text){ __virtualFiles[name] = String(text); }

var __fs = {
  readFileSync: function(f){
    var k = String(f).replace(/^[.][/\\]/, '');
    if(__virtualFiles[k] != null) return __virtualFiles[k];
    if(__virtualFiles[f] != null) return __virtualFiles[f];
    throw new Error('[bundle] 没有这个虚拟文件: ' + f);
  },
  existsSync: function(f){
    var k = String(f).replace(/^[.][/\\]/, '');
    return __virtualFiles[k] != null || __virtualFiles[f] != null;
  },
};

var __path = {
  join: function(){ return Array.prototype.slice.call(arguments).join('/').replace(/\/+/g, '/'); },
  resolve: function(){ return Array.prototype.slice.call(arguments).join('/').replace(/\/+/g, '/'); },
  dirname: '/',
  basename: function(p){ return String(p).split('/').pop(); },
};

var __os = {
  cpus: function(){
    var n = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 2;
    var a = [];
    for(var i = 0; i < n; i++) a.push({});
    return a;
  },
};

var __wt = {
  Worker: function(){
    throw new Error('[bundle] 浏览器版不支持 worker_threads；websolver 固定 workers=1');
  },
  isMainThread: true,
};

var __proc = { env: Object.create(null) };


/* ===================== metapuzzles.js ===================== */

__def("metapuzzles", function(module, exports, require){

'use strict';
/* =========================================================================
 * metapuzzles.js —— 元谜题库（难度模型的"拓扑"层）
 *
 * 用户的原话：
 *   「我说的拓扑是指每个机关实际上本身能构造的元谜题只有有限几种，
 *     所有复杂谜题都是多个元谜题的组合。」
 *
 * 所以难度里的结构项不再是"房间图有几个环"，而是：
 *   - 这关实际用到了哪几种元谜题（每种有固定的认知权重）
 *   - 用到了几个机关组（跨机关组合 = 组合深度）
 *
 * 每个 detector 只看两件事：关卡结构（ctx）+ 解法轨迹（an）。
 * 不针对任何具体关卡写死，新增关卡只要机制在这套词汇里，就能被识别。
 * ========================================================================= */

/* ------------------------------ 静态扫描 ------------------------------ */

function targetColors(ctx){
  const set = new Set();
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y = 0; y < r.h; y++) for(let x = 0; x < r.w; x++){
      const t = r.terr[y][x];
      if(t && t.t === 'target') set.add(t.color || 'white');
    }
  }
  return set;
}

function beanColors(ctx){
  const set = new Set();
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y = 0; y < r.h; y++) for(let x = 0; x < r.w; x++){
      const o = r.objs[y][x];
      if(o && o.o === 'bean') set.add(o.color || 'white');
    }
  }
  return set;
}

/** 传送门对是否跨房间（静态属性） */
function portalCrossRoom(ctx){
  const byCode = {};
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y = 0; y < r.h; y++) for(let x = 0; x < r.w; x++){
      const o = r.objs[y][x];
      if(o && o.o === 'portal') (byCode[o.code] || (byCode[o.code] = [])).push(rid);
    }
  }
  let cross = 0;
  for(const code in byCode){
    const rooms = byCode[code];
    for(let i = 0; i + 1 < rooms.length; i += 2){
      if(rooms[i] !== rooms[i + 1]) cross++;
    }
  }
  return cross;
}

/** 传送门对的数量（成对计数） */
function portalPairCount(ctx){
  const byCode = {};
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y = 0; y < r.h; y++) for(let x = 0; x < r.w; x++){
      const o = r.objs[y][x];
      if(o && o.o === 'portal') byCode[o.code] = (byCode[o.code] || 0) + 1;
    }
  }
  let pairs = 0;
  for(const c in byCode) pairs += Math.floor(byCode[c] / 2);
  return pairs;
}

/* ------------------------------ 元谜题库 ------------------------------ */

/**
 * w      —— 认知权重：0.1 是"顺手就会"，0.5 是"必须想通一件事"，0.7+ 是"整套规则要重构"
 * group  —— 机关组。组合深度 = 实际参与的机关组数，跨组组合才加分
 * why    —— 命中时给报告用的一句解释
 */
const LIB = [
  /* —— 箱子 —— */
  { id:'box.push', group:'box', name:'推箱归位', w:0.08,
    when:(ctx, an)=> (ctx.mechanics.box || 0) > 0 && (an.boxPushes || 0) > 0,
    why:'把箱子推到指定位置' },
  { id:'box.turn', group:'box', name:'换位推箱', w:0.20,
    when:(ctx, an)=> (ctx.mechanics.box || 0) > 0 && (an.boxPushes || 0) >= 3 && an.maneuvers >= 3,
    why:'同一批箱子要反复绕到另一侧推' },
  { id:'box.target', group:'box', name:'箱子压目标', w:0.12,
    when:(ctx, an)=> (ctx.mechanics.box || 0) > 0 && an.boxCovers > 0 && (an.boxPushes || 0) > 0,
    why:'箱子永久占住目标，身体可以腾出来' },
  { id:'box.portal', group:'box', name:'箱子压门', w:0.60,
    when:(ctx, an)=> an.boxOnPortal > 0,
    why:'用箱子堵/占传送门，改变门的可用性' },

  /* —— 豆 / 身体 —— */
  { id:'bean.grow', group:'bean', name:'吃豆增身', w:0.06,
    when:(ctx, an)=> an.beanEats > 0,
    why:'吃豆让身体变长' },
  { id:'bean.order', group:'bean', name:'颜色顺序', w:(ctx, an)=>{
      /* 2 色只是"白+蓝各放一个"，几乎不用排；3 色才开始有真正的顺序约束；
         4 色以上才是"吃错一颗就补不回来"的时间锁。 */
      const cols = new Set(an.beanColorSeq || []).size;
      return cols >= 4 ? 0.70 : cols === 3 ? 0.50 : cols === 2 ? 0.25 : 0;
    },
    when:(ctx, an)=>{
      if(!an.beanColorSeq) return false;
      const eaten = new Set(an.beanColorSeq);
      return eaten.size >= 2 && targetColors(ctx).size >= 2;
    },
    why:'身体颜色 = 吃豆顺序，吃错顺序补不回来' },
  { id:'bean.decoy', group:'bean', name:'诱饵豆', w:(ctx, an)=>{
      const left = Math.max(0, (ctx.mechanics.bean || 0) - an.beanEats);
      return left >= 3 ? 0.52 + Math.min(0.33, 0.07 * (left - 3)) : 0;
    },
    when:(ctx, an)=> (ctx.mechanics.bean || 0) - an.beanEats >= 3,
    why:'场上豆子远多于需求，吃错就废' },
  { id:'bean.subset', group:'bean', name:'子集选择', w:0.75,
    when:(ctx, an)=>{
      const left = (ctx.mechanics.bean || 0) - an.beanEats;
      return left >= 6 && an.beanEats >= 4;
    },
    why:'场上豆子远多于能吃的，先要挑出正确的子集再排序' },
  { id:'bean.long', group:'bean', name:'长身体管理', w:0.45,
    when:(ctx, an)=> an.maxLen >= 7,
    why:'身体长到 7 节以上，自身就是障碍' },
  { id:'bean.cover', group:'bean', name:'身体压目标', w:0.18,
    when:(ctx, an)=> an.bodyCovers >= 2,
    why:'用身体节覆盖目标，移动就会失守' },
  { id:'bean.cut', group:'bean', name:'断身', w:0.35,
    when:(ctx, an)=> an.bodyCuts > 0,
    why:'推动自己的身体节，把身体截断成箱子' },

  /* —— 炸弹 —— */
  { id:'bomb.wall', group:'bomb', name:'炸墙开路', w:0.15,
    when:(ctx, an)=> an.bombExplosions > 0,
    why:'炸弹炸开墙体/障碍' },
  { id:'bomb.many', group:'bomb', name:'多弹连锁', w:0.22,
    when:(ctx)=> (ctx.mechanics.bomb || 0) >= 3,
    why:'场上炸弹多，爆炸顺序会互相影响' },

  /* —— 传送门 —— */
  { id:'portal.travel', group:'portal', name:'穿门位移', w:0.12,
    when:(ctx, an)=> an.portalUses > 0,
    why:'踩门直接换位置' },
  { id:'portal.blocked', group:'portal', name:'出口被堵', w:0.45,
    when:(ctx, an)=> an.portalBlocked > 0,
    why:'出口有东西时传送失效，得先清场' },
  { id:'portal.cross', group:'portal', name:'跨房传送', w:0.30,
    when:(ctx)=> portalCrossRoom(ctx) > 0,
    why:'门对跨房间，空间被折叠' },
  { id:'portal.main', group:'portal', name:'门当主通道', w:0.25,
    when:(ctx, an)=> an.portalUses >= 5,
    why:'整关靠传送门来回，路线是折叠的' },
  { id:'portal.multi', group:'portal', name:'多门对', w:1.00,
    when:(ctx)=> portalPairCount(ctx) >= 2,
    why:'门不止一对——踩上去之前必须先认出这是哪一对，门的含义从"这扇门的另一头"变成"若干扇门之一"' },
  { id:'portal.route', group:'portal', name:'多门串联', w:0.60,
    when:(ctx, an)=> portalPairCount(ctx) >= 2 && an.portalUses >= 2,
    why:'一趟要走两对不同的门，路线必须在门与门之间接续' },

  /* —— 门 —— */
  { id:'door.open', group:'door', name:'开门通行', w:0.15,
    when:(ctx, an)=> (ctx.mechanics.door || 0) > 0 && an.roomCross > 0,
    why:'门是跨房间的必经点' },

  /* —— 裂纹砖 —— */
  { id:'crumble.budget', group:'crumble', name:'踩踏预算', w:0.35,
    when:(ctx, an)=> an.crumbleCracks > 0,
    why:'每块裂纹砖能踩的次数有限' },
  { id:'crumble.tight', group:'crumble', name:'预算见底', w:0.45,
    when:(ctx, an)=> an.crumbleMinLeft != null && an.crumbleMinLeft <= 1,
    why:'有砖被踩到只剩 1 次（或已塌），顺序被锁死' },

  /* —— 世界箱 ——
     注意 wb.shift 只值 0.30：把世界箱推动一次，是"理解这个机关的含义"，
     属于概念门槛，不是难题。真正的难度在下面三条——同一个箱子，
     被推向不同方向、把房间按不同方式对接多少次。 */
  { id:'wb.shift', group:'worldbox', name:'世界箱平移', w:0.18,
    when:(ctx, an)=> an.worldboxShifts > 0,
    why:'世界箱的"冻结位置"决定房间怎么拼' },
  { id:'wb.multi', group:'worldbox', name:'多箱协同', w:0.25,
    when:(ctx, an)=> (ctx.mechanics.worldbox || 0) >= 2 && an.worldboxShifts > 0,
    why:'多个世界箱各自平移，房间的拼法是组合出来的' },
  { id:'wb.reform', group:'worldbox', name:'房间对接重构', w:(ctx, an)=>{
      /* 按"解法里出现过几种不同的对接形态"分级。
         同两个房间换 2 种拼法 = 调整；换 5 种 = 整关就是在重排空间关系。
         注意：这条和下面的「多向平移」都压在 0.45 以下（轻量档）。
         用户实测判定世界箱两关"远没有那么难"（应在 7~8 分），
         而旧版这两条给到 0.85 / 0.70（硬核档），两关 65% 的结构分来自这两条，
         直接把世界2 顶到 8.4。世界箱的动作确实改房间图，但玩家侧只是"绕到另一侧再推一下"，
         认知成本远低于"多门对"那种要重建规则含义的元谜题。 */
      const f = an.wbForms || 0;
      return f >= 5 ? 0.42 : f >= 4 ? 0.30 : f >= 3 ? 0.20 : f >= 2 ? 0.12 : 0;
    },
    when:(ctx, an)=> (an.wbForms || 0) >= 2,
    why:'推一下箱子，房间的邻接关系就变了；变了几种，就要在脑子里维护几种拼法' },
  { id:'wb.dirs', group:'worldbox', name:'多向平移', w:(ctx, an)=>{
      /* 从 3 个以上方向推同一个世界箱，意味着玩家必须绕到箱子的不同侧，
         每一次都要重新算"这一推会把哪个房间接到哪个位置"。 */
      const d = an.wbDirs || 0;
      return d >= 4 ? 0.38 : d >= 3 ? 0.26 : 0;
    },
    when:(ctx, an)=> (an.wbDirs || 0) >= 3,
    why:'同一个世界箱要从不同方向推，每个方向对应一种新的对接结果' },

  /* —— 影子蛇 —— */
  { id:'shadow.sync', group:'shadow', name:'影子同步', w:0.45,
    when:(ctx)=> (ctx.shadowCfgs || []).length > 0,
    why:'影子跟着走同一步，多一条蛇要照顾' },
  { id:'shadow.push', group:'shadow', name:'影子推箱', w:0.50,
    when:(ctx, an)=> an.shadowPushes > 0,
    why:'影子会把箱子顶走，方向要算准' },
  { id:'shadow.cover', group:'shadow', name:'影子压目标', w:0.35,
    when:(ctx, an)=> (ctx.shadowCfgs || []).length > 0 && (ctx.targetCount || 0) >= 3,
    why:'影子的身体也要落在目标上' },
];

/* ------------------------------ 组合 ------------------------------ */

function weightOf(m, ctx, an){
  return typeof m.w === 'function' ? m.w(ctx, an) : m.w;
}

/** 识别本关实际用到的元谜题 */
function detect(ctx, an, res){
  const out = [];
  for(const m of LIB){
    let hit = false;
    try{ hit = !!m.when(ctx, an, res); }catch(e){ hit = false; }
    if(!hit) continue;
    const w = weightOf(m, ctx, an);
    if(!(w > 0)) continue;
    out.push({ id:m.id, group:m.group, name:m.name, w:+w.toFixed(2), why:m.why });
  }
  return out;
}

/**
 * 结构强度 T ∈ [0,1)
 *
 *   insight = Σ 各元谜题权重          —— 要想通几件事
 *   compose = 参与的机关组数 - 1       —— 几套规则被拧在一起
 *
 * 硬核元谜题（w ≥ 0.45）乘 1.6，轻量元谜题乘 0.5。
 * 这是"一个硬核元谜题 > 三个顺手就会的元谜题"的数学表达：
 * 传送·第1关堆了 6 条轻量元谜题、一条硬核都没有；传送·第2关有 3 条硬核。
 * 等权相加会把这两关算成一样难，和手感完全不符。
 *
 * TSAT 从 1.30 放宽到 2.60 —— 1.30 太早饱和，"一个机关做到很深"的关卡
 * （绵延2：诱饵豆 + 子集选择 + 长身体管理 全压在豆这一套上）
 * 会被"两个机关各做一半"的关卡追平。
 */
const W_HARD = 1.60;
const W_SOFT = 0.50;
const TSAT = 2.60;
const CP = 0.30;

function structure(ctx, an, res){
  const list = detect(ctx, an, res);
  let sum = 0, hard = 0;
  const groups = new Set();
  const byGroup = {};
  for(const m of list){
    const isHard = m.w >= 0.45;
    const w = m.w * (isHard ? W_HARD : W_SOFT);
    sum += w;
    if(isHard) hard++;
    groups.add(m.group);
    byGroup[m.group] = (byGroup[m.group] || 0) + w;
  }
  const compose = Math.max(0, groups.size - 1);
  const raw = sum + CP * compose;
  const T = 1 - Math.exp(-raw / TSAT);

  return {
    score: +T.toFixed(4),
    raw: +raw.toFixed(3),
    sum: +sum.toFixed(2),
    hard,
    groups: groups.size,
    compose,
    byGroup: Object.keys(byGroup).reduce((o,k)=>{ o[k] = +byGroup[k].toFixed(2); return o; }, {}),
    list,
  };
}

module.exports = { LIB, detect, structure, targetColors, beanColors, portalCrossRoom, portalPairCount };


});

/* ===================== engine.js ===================== */

__def("engine", function(module, exports, require){

'use strict';
/* =========================================================================
 * engine.js  ——  《推箱子·贪吃蛇》规则内核（Node 版）
 *  与 index2.html 的 doMove / moveOneShadow / checkWin / checkCrumble*
 *  1:1 对齐，用于离线求解。
 *
 *  通用性：本文件不含任何具体关卡数据或特判。所有行为由关卡里的
 *  terrain / objects / layout / passageWidth / shadows 驱动，
 *  因此任何用同一套机制新做的关卡文件都能直接求解。
 *
 *  性能：房间网格采用写时复制（copy-on-write），合法性与落子分离，
 *        非法移动不产生克隆。
 * ========================================================================= */

const fs = __fs;

const DIRS = { up:{x:0,y:-1}, down:{x:0,y:1}, left:{x:-1,y:0}, right:{x:1,y:0} };
const DIR_ORDER = ['up','down','left','right'];
const CELL = 80;
const COLORS = ['white','red','blue','green','purple','orange','black'];
const COLOR_DIGIT = {}; COLORS.forEach((c,i)=>{ COLOR_DIGIT[c] = i; });
const DIR_CN = { up:'上', down:'下', left:'左', right:'右' };
const COLOR_CN = {
  white:'白色', red:'红色', blue:'蓝色', green:'绿色',
  purple:'紫色', orange:'橙色', black:'黑色'
};

/* ------------------------------ 关卡加载 ------------------------------ */
function loadLevels(file){
  const code = fs.readFileSync(file,'utf8');
  const win = {};
  new Function('window','globalThis','LEVELS', code)(win, win, undefined);
  const L = win.LEVELS;
  if(!L || !Array.isArray(L.levels)) throw new Error('无法从文件中读取 LEVELS.levels: ' + file);
  return L;
}

function cloneCell(c){
  if(!c) return null;
  const o = {};
  for(const k in c) o[k] = c[k];
  if(o.frozenPos) o.frozenPos = {x:o.frozenPos.x, y:o.frozenPos.y};
  if(o.coveredBox){
    o.coveredBox = Object.assign({}, o.coveredBox);
    if(o.coveredBox.frozenPos) o.coveredBox.frozenPos = {x:o.coveredBox.frozenPos.x, y:o.coveredBox.frozenPos.y};
  }
  return o;
}

/* ------------------------------ 上下文构建 ------------------------------ */
function buildContext(raw, idx){
  const rooms = raw.rooms.map(r=>{
    const terr = [], objs = [];
    for(let y=0;y<r.h;y++){
      const trow = [], orow = [];
      for(let x=0;x<r.w;x++){
        let t = r.terrain[y] ? r.terrain[y][x] : null;
        if(t && t.t === 'beat') t = null;          // initPlay: beat -> null
        trow.push(t ? cloneCell(t) : null);
        let o = r.objects[y] ? r.objects[y][x] : null;
        if(o && o.o === 'spawn') o = null;         // initPlay: 移除出生点
        if(o && o.o === 'timebox') o = { o:'box', color:o.color };
        orow.push(o ? cloneCell(o) : null);
      }
      terr.push(trow); objs.push(orow);
    }
    return { id:r.id, w:r.w, h:r.h, terr, objs };
  });
  const byId = {}; rooms.forEach(r=>byId[r.id]=r);
  const order = rooms.map(r=>r.id);
  const hasWB = rooms.some(r=>r.objs.some(row=>row.some(o=>o && o.o==='worldbox')));
  // 哪些房间「本来就有」世界箱：世界箱被炸掉/被传送门盖住后这些房间会从拓扑里消失
  const wbRooms = [];
  for(const r of rooms) for(const row of r.objs) for(const o of row){
    if(o && o.o === 'worldbox' && o.roomId && wbRooms.indexOf(o.roomId) < 0) wbRooms.push(o.roomId);
  }

  // 静态邻接（非世界箱关卡）：按 layout 像素矩形贴合判定
  const adjStatic = {};
  if(!hasWB){
    const lay = {};
    (raw.layout||[]).forEach(l=>{ lay[l.roomId] = l; });
    for(const rid of order){
      adjStatic[rid] = {};
      const room = byId[rid], L0 = lay[rid];
      if(!L0) continue;
      const W = room.w*CELL, H = room.h*CELL;
      for(const side of DIR_ORDER){
        for(const other of rooms){
          if(other.id === rid) continue;
          const l = lay[other.id]; if(!l) continue;
          const oW = other.w*CELL, oH = other.h*CELL;
          let ok = false;
          if(side==='left')  ok = Math.abs(L0.x-(l.x+oW))<2 && !(L0.y+H<=l.y || l.y+oH<=L0.y);
          if(side==='right') ok = Math.abs((L0.x+W)-l.x)<2 && !(L0.y+H<=l.y || l.y+oH<=L0.y);
          if(side==='up')    ok = Math.abs(L0.y-(l.y+oH))<2 && !(L0.x+W<=l.x || l.x+oW<=L0.x);
          if(side==='down')  ok = Math.abs((L0.y+H)-l.y)<2 && !(L0.x+W<=l.x || l.x+oW<=L0.x);
          if(ok){ adjStatic[rid][side] = other.id; break; }
        }
      }
    }
  }

  const passageWidth = raw.passageWidth ? Math.max(1,Math.min(3, raw.passageWidth|0)) : 3;

  const ctx = {
    raw, idx, id: raw.id, themeId: raw.themeId, name: raw.name,
    order, byId, rooms, hasWB, adjStatic, passageWidth, wbRooms,
    start: raw.start,
    shadowCfgs: Array.isArray(raw.shadows) ? raw.shadows : (raw.shadow ? [raw.shadow] : []),
    targetCount: 0,
    crumbleCells: {},
  };
  for(const rid of order){
    const r = byId[rid];
    ctx.crumbleCells[rid] = [];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      if(t && t.t === 'target') ctx.targetCount++;
      if(t && t.t === 'crumble') ctx.crumbleCells[rid].push({x,y});
    }
  }
  ctx.mechanics = scanMechanics(ctx);
  ctx.cells = order.reduce((a,id)=>a + byId[id].w*byId[id].h, 0);
  ctx.portalSlack = portalTargetSlack(ctx);
  return ctx;
}

/* 传送门双面桥接：若门的两侧都是「同色目标」，同一个实体可以同时满足两格
 * （checkWin 会去配对门找同色实体）。因此该色的"需求数"可以减少 1。
 * 这是静态属性（地形与传送门位置不会变），在 buildContext 里算一次即可。 */
function portalTargetSlack(ctx){
  const slack = {}, seen = new Set();
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      if(!t || t.t !== 'target') continue;
      const o = r.objs[y][x];
      if(!o || o.o !== 'portal') continue;
      const k1 = o.code + '|' + rid + ':' + x + ',' + y;
      if(seen.has(k1)) continue;
      let pair = null;
      for(const rid2 of ctx.order){
        if(pair) break;
        const r2 = ctx.byId[rid2];
        for(let y2=0;y2<r2.h && !pair;y2++) for(let x2=0;x2<r2.w;x2++){
          const o2 = r2.objs[y2][x2];
          if(o2 && o2.o === 'portal' && o2.code === o.code &&
             !(rid2 === rid && x2 === x && y2 === y)){ pair = { roomId:rid2, x:x2, y:y2 }; break; }
        }
      }
      if(!pair) continue;
      const t2 = ctx.byId[pair.roomId].terr[pair.y][pair.x];
      if(t2 && t2.t === 'target' && t2.color === t.color){
        slack[t.color] = (slack[t.color] || 0) + 1;
        seen.add(k1);
        seen.add(o.code + '|' + pair.roomId + ':' + pair.x + ',' + pair.y);
      }
    }
  }
  return slack;
}

function scanMechanics(ctx){
  const m = { box:0, bean:0, bomb:0, portal:0, door:0, crumble:0, worldbox:0, paintbottle:0,
              shadow:ctx.shadowCfgs.length, target:ctx.targetCount, rooms:ctx.order.length };
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x], t = r.terr[y][x];
      if(o){
        if(o.o==='box') m.box++;
        else if(o.o==='bean') m.bean++;
        else if(o.o==='bomb') m.bomb++;
        else if(o.o==='portal') m.portal++;
        else if(o.o==='worldbox') m.worldbox++;
        else if(o.o==='paintbottle') m.paintbottle++;
      }
      if(t){
        if(t.t==='door') m.door++;
        else if(t.t==='crumble') m.crumble++;
      }
    }
  }
  return m;
}

/* ------------------------------ 状态 ------------------------------ */
function initialState(ctx){
  const rooms = {};
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    rooms[rid] = { w:r.w, h:r.h, terr:r.terr.map(row=>row.slice()), objs:r.objs.map(row=>row.slice()) };
  }
  const start = ctx.start;
  const d = DIRS[start.facing || 'right'];
  const bc = (start.bodyColors || []).slice();
  const p = [];
  for(let i=bc.length;i>=1;i--) p.push({roomId:start.roomId, x:start.x-d.x*i, y:start.y-d.y*i});
  p.push({roomId:start.roomId, x:start.x, y:start.y});

  const shadows = [];
  for(const cfg of ctx.shadowCfgs){
    if(!cfg || !cfg.roomId || cfg.x==null) continue;
    const dd = DIRS[cfg.facing || 'right'];
    const bcs = (cfg.bodyColors||[]).slice();
    const pp = [];
    for(let j=bcs.length;j>=1;j--) pp.push({roomId:cfg.roomId, x:cfg.x-dd.x*j, y:cfg.y-dd.y*j});
    pp.push({roomId:cfg.roomId, x:cfg.x, y:cfg.y});
    shadows.push({ head:{roomId:cfg.roomId,x:cfg.x,y:cfg.y}, path:pp, bodyColors:bcs, facing:cfg.facing||'right', dead:false });
  }

  const st = {
    ctx, rooms, owned: {},
    head: {roomId:start.roomId, x:start.x, y:start.y},
    path: p, bodyColors: bc, facing: start.facing || 'right',
    shadows, dead: false, deathReason: null,
  };
  if(ctx.hasWB) refreshFrozen(st);   // 等价 initPlay 的 updateFrozenPositions
  return st;
}

// 浅克隆：房间共享，写时复制
function cloneState(s){
  return {
    ctx: s.ctx,
    rooms: Object.assign({}, s.rooms),
    owned: {},
    head: {roomId:s.head.roomId, x:s.head.x, y:s.head.y},
    path: s.path.map(p=>({roomId:p.roomId,x:p.x,y:p.y})),
    bodyColors: s.bodyColors.slice(),
    facing: s.facing,
    shadows: s.shadows.map(sh=>({
      head: sh.head ? {roomId:sh.head.roomId,x:sh.head.x,y:sh.head.y} : null,
      path: sh.path.map(p=>({roomId:p.roomId,x:p.x,y:p.y})),
      bodyColors: sh.bodyColors.slice(),
      facing: sh.facing, dead: sh.dead
    })),
    dead: s.dead, deathReason: s.deathReason,
  };
}

function wRoom(s, rid){
  if(!s.owned[rid]){
    const r = s.rooms[rid];
    s.rooms[rid] = { w:r.w, h:r.h, terr:r.terr.map(row=>row.slice()), objs:r.objs.map(row=>row.slice()) };
    s.owned[rid] = true;
  }
  return s.rooms[rid];
}

function setObj(s, rid, x, y, val){
  const r = wRoom(s, rid);
  r.objs[y][x] = val;
}
function setTerr(s, rid, x, y, val){
  const r = wRoom(s, rid);
  r.terr[y][x] = val;
}
function clearCovered(s, rid, x, y){
  const r = wRoom(s, rid);
  const c = r.objs[y][x];
  if(!c) return;
  const n = Object.assign({}, c);
  delete n.coveredBox;
  r.objs[y][x] = n;
}
function setCovered(s, rid, x, y, cb){
  const r = wRoom(s, rid);
  const c = r.objs[y][x];
  if(!c) return;
  r.objs[y][x] = Object.assign({}, c, { coveredBox: cb });
}

/* ------------------------------ 基础查询 ------------------------------ */
function playerLen(s){ return 1 + s.bodyColors.length; }
function getBodyPos(s, k){
  const idx = s.path.length-1-k;
  return idx >= 0 ? s.path[idx] : null;
}
function shadowLen(sh){ return 1 + sh.bodyColors.length; }
function getShadowBodyPos(sh, k){
  const idx = sh.path.length-1-k;
  return idx >= 0 ? sh.path[idx] : null;
}

/* 找到“家”是 roomId 的世界箱对象（它可能已被推到别的房间） */
function wbPosOf(s, roomId){
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(o && o.o==='worldbox' && o.roomId === roomId) return {roomId:rid, x, y, obj:o};
    }
  }
  return null;
}

/**
 * 世界箱拓扑的基准是 frozenPos，而不是箱子当前所在格。
 * index2.html: WorldBox.updateFrozenPositions() 只给“此刻位于起始房间内”的
 * 世界箱刷新 frozenPos；箱子被推离起始房间后 frozenPos 就冻结不动了。
 * WorldBox.areConnected() / updateLayouts() 全部读 frozenPos。
 */
function wbFrozenOf(s, roomId){
  const w = wbPosOf(s, roomId);
  if(!w) return null;
  const fp = w.obj.frozenPos;
  return fp ? {x:fp.x, y:fp.y} : {x:w.x, y:w.y};
}

/** 等价于 WorldBox.updateFrozenPositions：起始房间里的世界箱 -> frozenPos = 当前格 */
function refreshFrozen(s){
  const sid = s.ctx.start.roomId;
  const r = s.rooms[sid];
  if(!r) return;
  const hits = [];
  for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
    const o = r.objs[y][x];
    if(o && o.o === 'worldbox') hits.push({x, y, o});
  }
  for(const h of hits){
    const fp = h.o.frozenPos;
    if(fp && fp.x === h.x && fp.y === h.y) continue;
    setObj(s, sid, h.x, h.y, Object.assign({}, h.o, {frozenPos:{x:h.x, y:h.y}}));
  }
}

/* ------------------------------------------------------------------ *
 * 板面不变量（只对世界箱关卡生效）
 *
 * 边界格能不能走，取决于「这一刻」的房间邻接（adjacent 读 frozenPos）。
 * 世界箱一移动，邻接关系立刻变，原本的通道口可能当场变成墙。如果那一刻
 * 恰好有箱子（或者世界箱自己）停在那格上，它就再也推不动了 —— 外面没有
 * 房间可以推过去，玩家也不可能站到房间外面来推它，等于永久卡死。
 *
 * 这里不做任何"把箱子挪开/让箱子掉下去"的补救（那会改机制），只把
 * 「会产生这种局面」的那一步判成非法：等价于那面墙本来就推不进去。
 * ------------------------------------------------------------------ */
// 板面不变量的总开关。默认开启（和 index2/index3/index.html 三端一致）；
// 排查「某关解不出是不是被不变量拦住了」时可以临时关掉对比：
//   WB_GUARD=0 node solve_levels.js --level lv_xxx --out reports_dbg
const WB_GUARD = __proc.env.WB_GUARD !== '0';
const WB_LOG = __proc.env.WB_GUARD_LOG === '1';
let wbLogCount = 0;

/* 诊断用：把「为什么判这一步非法」说清楚（只在 WB_GUARD_LOG=1 时调用） */
function wbGuardReasons(s){
  const out = [];
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(!o) continue;
      if(o.o !== 'box' && o.o !== 'worldbox') continue;
      const t = r.terr[y][x];
      if(t && t.t === 'wall') out.push(o.o + '@' + rid + '(' + x + ',' + y + ') 压在墙地形上');
      else if(isBorder(r,x,y) && borderNeverPassage(s.ctx, r, x, y))
        out.push(o.o + '@' + rid + '(' + x + ',' + y + ') 在边界格但位置永远不在通道带内');
    }
  }
  for(const rid of (s.ctx.wbRooms || [])) if(!wbPosOf(s, rid)) out.push('房间 ' + rid + ' 丢了世界箱锚点');
  return out;
}

/* 一个边界格「是不是永远不可能成为通道」。
 * 世界箱关卡里，边界格能不能走取决于两间房的世界箱 frozenPos 是否对齐，
 * 所以「此刻不是通道」完全正常 —— 对齐一恢复就能走，箱子也能继续推。
 * 真正无解的只有两种：压在墙地形上，或者位置根本不在通道带里（永远对不上）。 */
function borderNeverPassage(ctx, r, x, y){
  const side = borderSide(r, x, y);
  if(!side) return false;
  const vertical = (side === 'left' || side === 'right');
  const size = vertical ? r.h : r.w;
  const idx  = vertical ? y : x;
  const rg = getPassageRange(size, ctx);
  return idx < rg.min || idx > rg.max;
}

function boxInWall(s){
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(!o) continue;
      if(o.o !== 'box' && o.o !== 'worldbox') continue;
      const t = r.terr[y][x];
      if(t && t.t === 'wall') return true;
      if(isBorder(r,x,y) && borderNeverPassage(s.ctx, r, x, y)) return true;
    }
  }
  return false;
}

/* 世界箱被炸掉 / 被传送门盖住后，它所属房间会从拓扑里彻底消失（wbPosOf 只看
 * o.o==='worldbox'），整关再也走不通。同样按"这一步非法"处理。 */
function worldBoxLost(s){
  const list = s.ctx.wbRooms || [];
  for(const rid of list){
    if(!wbPosOf(s, rid)) return true;
  }
  return false;
}

function wbBoardBroken(s){
  if(!s.ctx.hasWB) return false;
  return boxInWall(s) || worldBoxLost(s);
}

function adjacent(ctx, s, roomId, side){
  if(!ctx.hasWB){
    const a = ctx.adjStatic[roomId];
    return (a && a[side]) || null;
  }
  const A = wbFrozenOf(s, roomId);
  if(!A) return null;
  for(const other of ctx.order){
    if(other === roomId) continue;
    const B = wbFrozenOf(s, other);
    if(!B) continue;
    const dx = B.x - A.x, dy = B.y - A.y;
    if(Math.abs(dx) + Math.abs(dy) !== 1) continue;
    let dir;
    if(dx > 0) dir = 'right'; else if(dx < 0) dir = 'left';
    else if(dy > 0) dir = 'down'; else dir = 'up';
    if(dir === side) return other;
  }
  return null;
}

function getPassageRange(size, ctx){
  if(!ctx.hasWB){
    if(size < 5) { const m = Math.floor(size/2); return {min:m,max:m}; }
    const mid = Math.floor(size/2);
    return {min:mid-1, max:mid+1};
  }
  let w = Math.min(ctx.passageWidth, Math.max(1,size));
  const mid = Math.floor(size/2);
  if(w === 1) return {min:mid,max:mid};
  if(w === 2) return {min:Math.max(0,mid-1), max:Math.max(0,mid)};
  return {min:Math.max(0,mid-1), max:Math.min(size-1,mid+1)};
}

function isBorder(r,x,y){ return x===0 || y===0 || x===r.w-1 || y===r.h-1; }
function borderSide(r,x,y){
  if(x===0) return 'left';
  if(x===r.w-1) return 'right';
  if(y===0) return 'up';
  if(y===r.h-1) return 'down';
  return null;
}

function isPassage(ctx, s, roomId, x, y){
  const r = s.rooms[roomId];
  if(!isBorder(r,x,y)) return false;
  const side = borderSide(r,x,y); if(!side) return false;
  const adj = adjacent(ctx, s, roomId, side); if(!adj) return false;
  const t = r.terr[y][x];
  if(t && t.t === 'wall') return false;
  if(t && t.t === 'passage') return true;
  const rg = getPassageRange(side==='left'||side==='right' ? r.h : r.w, ctx);
  if(side==='left'||side==='right') return y>=rg.min && y<=rg.max;
  return x>=rg.min && x<=rg.max;
}

function canEnter(ctx, s, roomId, x, y, len){
  const r = s.rooms[roomId];
  if(isBorder(r,x,y) && !isPassage(ctx,s,roomId,x,y)) return false;
  const t = r.terr[y] && r.terr[y][x];
  if(!t) return true;
  if(t.t === 'wall') return false;
  if(t.t === 'door') return len === t.n;
  if(t.t === 'crumble') return t.n > 0;
  return true;
}

function entityAt(s, roomId, x, y){
  if(s.head.roomId===roomId && s.head.x===x && s.head.y===y) return {type:'head', owner:'player'};
  for(let k=1;k<=s.bodyColors.length;k++){
    const p = getBodyPos(s,k);
    if(p && p.roomId===roomId && p.x===x && p.y===y)
      return {type:'body', owner:'player', color:s.bodyColors[k-1], k};
  }
  for(const sh of s.shadows){
    if(sh.dead || !sh.head) continue;
    if(sh.head.roomId===roomId && sh.head.x===x && sh.head.y===y)
      return {type:'shadowHead', owner:'shadow', snake:sh, color:'black'};
    for(let j=1;j<=sh.bodyColors.length;j++){
      const p = getShadowBodyPos(sh,j);
      if(p && p.roomId===roomId && p.x===x && p.y===y)
        return {type:'body', owner:'shadow', snake:sh, color:sh.bodyColors[j-1], k:j};
    }
  }
  const r = s.rooms[roomId];
  if(r){
    const o = r.objs[y] && r.objs[y][x];
    if(o && o.o==='box') return {type:'box', color:o.color};
    if(o && o.o==='worldbox') return {type:'worldbox', color:o.color, obj:o};
    if(o && o.o==='portal' && o.coveredBox){
      const cb = o.coveredBox;
      if(cb.o === 'worldbox') return {type:'worldbox', color:cb.color, obj:cb, onPortal:true};
      return {type:'box', color:cb.color, onPortal:true};
    }
  }
  return null;
}

function findPortalPair(s, code, roomId, x, y){
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    for(let yy=0;yy<r.h;yy++) for(let xx=0;xx<r.w;xx++){
      const o = r.objs[yy][xx];
      if(o && o.o==='portal' && o.code===code && !(rid===roomId && xx===x && yy===y))
        return {roomId:rid, x:xx, y:yy};
    }
  }
  return null;
}

function isWin(s){
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      if(!t || t.t !== 'target') continue;
      let ok = false;
      const ent = entityAt(s, rid, x, y);
      if(ent){
        const col = ent.type==='head' ? 'white' : (ent.type==='shadowHead' ? 'black' : ent.color);
        if(col === t.color) ok = true;
      }
      if(!ok){
        const o = r.objs[y][x];
        if(o && o.o==='portal'){
          const pair = findPortalPair(s, o.code, rid, x, y);
          if(pair){
            const e2 = entityAt(s, pair.roomId, pair.x, pair.y);
            if(e2){
              const c2 = e2.type==='head' ? 'white' : (e2.type==='shadowHead' ? 'black' : e2.color);
              if(c2 === t.color) ok = true;
            }
          }
        }
      }
      if(!ok) return false;
    }
  }
  return true;
}

/* ------------------------------ 裂纹 / 断身 ------------------------------ */
function checkCrumbleAtHead(s){
  const r = s.rooms[s.head.roomId]; if(!r) return;
  const t = r.terr[s.head.y] && r.terr[s.head.y][s.head.x];
  if(!t || t.t !== 'crumble' || t.n <= 0) return;
  const n = t.n - 1;
  setTerr(s, s.head.roomId, s.head.x, s.head.y, {t:'crumble', n});
  if(n <= 0){ s.dead = true; s.deathReason = 'fall'; }
}

function checkCrumbleAtBox(s, roomId, x, y){
  const r = s.rooms[roomId]; if(!r) return;
  const t = r.terr[y] && r.terr[y][x];
  if(!t || t.t !== 'crumble' || t.n <= 0) return;
  const n = t.n - 1;
  setTerr(s, roomId, x, y, {t:'crumble', n});
  if(n <= 0){
    const o = r.objs[y][x];
    /* 碎砖塌陷时压在格子上的东西一起掉下去 —— 颜料瓶和箱子同等对待，
     * 否则会留下一只悬在坑上的瓶子。 */
    if(o && (o.o==='box' || o.o==='worldbox' || o.o==='paintbottle')) setObj(s, roomId, x, y, null);
  }
}

function checkCrumbleAtBody(s){
  const crumbledK = [];
  const L = s.bodyColors.length;
  for(let k=L;k>=1;k--){
    const idx = s.path.length-1-k;
    if(idx < 0) continue;
    const p = s.path[idx]; if(!p) continue;
    const r = s.rooms[p.roomId]; if(!r) continue;
    const t = r.terr[p.y] && r.terr[p.y][p.x];
    if(!t || t.t !== 'crumble' || t.n <= 0) continue;
    const n = t.n - 1;
    setTerr(s, p.roomId, p.x, p.y, {t:'crumble', n});
    if(n <= 0) crumbledK.push(k);
  }
  if(crumbledK.length === 0) return;
  let minK = crumbledK[0];
  for(const k of crumbledK) if(k < minK) minK = k;
  for(let k=minK+1;k<=L;k++){
    const idx = s.path.length-1-k;
    if(idx < 0) continue;
    const p = s.path[idx]; if(!p) continue;
    const r = s.rooms[p.roomId]; if(!r) continue;
    const cell = r.objs[p.y][p.x];
    if(cell && cell.o === 'portal'){
      if(!cell.coveredBox) setCovered(s, p.roomId, p.x, p.y, {o:'box', color:s.bodyColors[k-1]});
    } else if(cell && cell.o === 'paintbottle'){
      /* 身体砸在瓶子上：瓶子碎，身体照常变成同色箱子（供给不能凭空消失） */
      setObj(s, p.roomId, p.x, p.y, {o:'box', color:s.bodyColors[k-1]});
    } else if(!cell){
      setObj(s, p.roomId, p.x, p.y, {o:'box', color:s.bodyColors[k-1]});
    }
  }
  s.bodyColors = s.bodyColors.slice(0, minK-1);
  s.path = s.path.slice(-minK);
}

function checkBodyBreakOnRoomDisconnect(s){
  if(s.bodyColors.length === 0) return;
  let breakK = -1;
  for(let k=1;k<=s.bodyColors.length;k++){
    const idx = s.path.length-1-k;
    if(idx <= 0) continue;
    const p = s.path[idx], prev = s.path[idx-1];
    if(!p || !prev) continue;
    if(p.roomId === prev.roomId) continue;
    let connected = false;
    for(const side of DIR_ORDER){
      if(adjacent(s.ctx, s, prev.roomId, side) === p.roomId){ connected = true; break; }
    }
    if(!connected){ breakK = k; break; }
  }
  if(breakK < 0) return;
  for(let k=breakK;k<=s.bodyColors.length;k++){
    const idx = s.path.length-1-k;
    if(idx < 0) continue;
    const p = s.path[idx]; if(!p) continue;
    const r = s.rooms[p.roomId];
    if(r && (!r.objs[p.y][p.x] || r.objs[p.y][p.x].o === 'paintbottle')){
      /* 断身掉落：落在瓶子上就顶碎瓶子，身体一定要变成箱子落地 */
      setObj(s, p.roomId, p.x, p.y, {o:'box', color:s.bodyColors[k-1]});
    }
  }
  s.bodyColors = s.bodyColors.slice(0, breakK-1);
  s.path = s.path.slice(-breakK);
}

/* ------------------------------ 玩家移动：计划 ------------------------------ */
function planMove(state, dirName){
  const ctx = state.ctx;
  const dv = DIRS[dirName];
  const head = state.head;
  const room = state.rooms[head.roomId];
  let nx = head.x + dv.x, ny = head.y + dv.y;
  let nroomId = head.roomId, nroom = room;

  if(nx < 0 || nx >= room.w || ny < 0 || ny >= room.h){
    const side = nx<0 ? 'left' : nx>=room.w ? 'right' : ny<0 ? 'up' : 'down';
    const adj = adjacent(ctx, state, head.roomId, side);
    if(!adj) return null;
    if(side==='left' || side==='right'){ if(room.h !== state.rooms[adj].h) return null; }
    else { if(room.w !== state.rooms[adj].w) return null; }
    nroomId = adj; nroom = state.rooms[adj];
    if(side==='left'){ nx = nroom.w-1; ny = head.y; }
    else if(side==='right'){ nx = 0; ny = head.y; }
    else if(side==='up'){ ny = nroom.h-1; nx = head.x; }
    else { ny = 0; nx = head.x; }
    if(nx < 0 || nx >= nroom.w || ny < 0 || ny >= nroom.h) return null;
  }

  const len = playerLen(state);
  let ok = canEnter(ctx, state, nroomId, nx, ny, len);
  const targetEnt = entityAt(state, nroomId, nx, ny);
  if(!ok){
    if(targetEnt && (targetEnt.type==='box' || targetEnt.type==='worldbox' || targetEnt.type==='body')) ok = true;
    /* 瓶子不是实体，但它占着格子；推开它之后这格就空了，和推箱子同理 */
    else if(nroom.objs[ny][nx] && nroom.objs[ny][nx].o === 'paintbottle') ok = true;
  }
  if(!ok) return null;
  if(targetEnt && targetEnt.type === 'shadowHead') return null;

  const targetObj = nroom.objs[ny][nx];
  const plan = {
    dir: dirName, dv, from:{roomId:head.roomId, x:head.x, y:head.y},
    to:{roomId:nroomId, x:nx, y:ny},
    targetEnt, targetObj,
    push: null, kind:'move',
    isBomb: !!(targetObj && targetObj.o==='bomb'),
    isPortal: !!(targetObj && targetObj.o==='portal'),
    isBean: !!(targetObj && targetObj.o==='bean'),
    /* 颜料瓶：可以像箱子一样被推走，但**不是**箱子 —— entityAt 不返回它，
     * 所以它永远无法满足目标格（目标格上放个瓶子 = 那格还是空着的）。 */
    isBottle: !!(targetObj && targetObj.o==='paintbottle'),
    portalPair: null, portalBlocked: false,
  };

  let pushBox = null;
  if(targetEnt && targetEnt.type === 'body'){
    if(targetEnt.owner === 'player' && targetEnt.k === 1) return null;
    pushBox = targetEnt;
  } else if(targetEnt && targetEnt.type === 'box') pushBox = targetEnt;
  else if(targetEnt && targetEnt.type === 'worldbox') pushBox = targetEnt;

  if(pushBox){
    const bnx = nx + dv.x, bny = ny + dv.y;
    let bnroomId = nroomId, bnroom = nroom, bbx = bnx, bby = bny;
    if(bnx < 0 || bnx >= nroom.w || bny < 0 || bny >= nroom.h){
      const side = bnx<0 ? 'left' : bnx>=nroom.w ? 'right' : bny<0 ? 'up' : 'down';
      const adj2 = adjacent(ctx, state, nroomId, side);
      if(!adj2) return null;
      if(side==='left' || side==='right'){ if(nroom.h !== state.rooms[adj2].h) return null; }
      else { if(nroom.w !== state.rooms[adj2].w) return null; }
      bnroomId = adj2; bnroom = state.rooms[adj2];
      if(side==='left'){ bbx = bnroom.w-1; bby = ny; }
      else if(side==='right'){ bbx = 0; bby = ny; }
      else if(side==='up'){ bby = bnroom.h-1; bbx = nx; }
      else { bby = 0; bbx = nx; }
      if(bbx < 0 || bbx >= bnroom.w || bby < 0 || bby >= bnroom.h) return null;
    }
    if(!canEnter(ctx, state, bnroomId, bbx, bby, len)) return null;
    if(entityAt(state, bnroomId, bbx, bby)) return null;
    const fObj = bnroom.objs[bby] && bnroom.objs[bby][bbx];
    if(fObj && fObj.o === 'bean') return null;

    const fBomb = !!(fObj && fObj.o === 'bomb');
    const fPortal = !!(fObj && fObj.o === 'portal');
    /* 撞到颜料瓶：瓶子碎掉，被推上来的箱子当场被染成瓶子的颜色。
     * 世界箱不参与 —— 它的颜色是拓扑锚点，染色会把整关的通道关系改掉。 */
    const fBottle = !!(fObj && fObj.o === 'paintbottle');
    if(fBottle && pushBox.type === 'worldbox') return null;
    let pair = null, pairOccupied = true;
    if(fPortal){
      pair = findPortalPair(state, fObj.code, bnroomId, bbx, bby);
      pairOccupied = pair ? !!entityAt(state, pair.roomId, pair.x, pair.y) : true;
    }

    plan.kind = 'push';
    plan.push = {
      kind: pushBox.type === 'worldbox' ? 'worldbox'
          : (pushBox.type === 'body' ? (pushBox.owner === 'shadow' ? 'bodyShadow' : 'bodyPlayer') : 'box'),
      color: pushBox.color, obj: pushBox.obj || null,
      k: pushBox.k || 0,
      snakeIdx: pushBox.snake ? state.shadows.indexOf(pushBox.snake) : -1,
      onPortal: !!pushBox.onPortal,
      from: {roomId:nroomId, x:nx, y:ny},
      to: {roomId:bnroomId, x:bbx, y:bby},
      intoBomb: fBomb, fPortal, fBottle, fObj, pair, pairOccupied,
      fBottleColor: fBottle ? fObj.color : null,
    };
  } else if(plan.isPortal){
    const pair = findPortalPair(state, targetObj.code, nroomId, nx, ny);
    if(pair && !entityAt(state, pair.roomId, pair.x, pair.y)){
      plan.kind = 'portal';
      plan.portalPair = pair;
      plan.to = {roomId:pair.roomId, x:pair.x, y:pair.y};
    } else {
      plan.kind = 'portalBlocked';
      plan.portalBlocked = true;
    }
  } else if(plan.isBomb){
    plan.kind = 'bomb';
  } else if(plan.isBean){
    plan.kind = 'bean';
  } else if(plan.isBottle){
    /* 玩家空手推瓶子：往上推一格。瓶子只吸收"箱子"，蛇头推它只是把它挪开。 */
    const bnx = nx + dv.x, bny = ny + dv.y;
    let bnroomId = nroomId, bnroom = nroom, bbx = bnx, bby = bny;
    if(bnx < 0 || bnx >= nroom.w || bny < 0 || bny >= nroom.h){
      const side = bnx<0 ? 'left' : bnx>=nroom.w ? 'right' : bny<0 ? 'up' : 'down';
      const adj2 = adjacent(ctx, state, nroomId, side);
      if(!adj2) return null;
      if(side==='left' || side==='right'){ if(nroom.h !== state.rooms[adj2].h) return null; }
      else { if(nroom.w !== state.rooms[adj2].w) return null; }
      bnroomId = adj2; bnroom = state.rooms[adj2];
      if(side==='left'){ bbx = bnroom.w-1; bby = ny; }
      else if(side==='right'){ bbx = 0; bby = ny; }
      else if(side==='up'){ bby = bnroom.h-1; bbx = nx; }
      else { bby = 0; bbx = nx; }
      if(bbx < 0 || bbx >= bnroom.w || bby < 0 || bby >= bnroom.h) return null;
    }
    if(!canEnter(ctx, state, bnroomId, bbx, bby, len)) return null;
    if(entityAt(state, bnroomId, bbx, bby)) return null;
    const fObj = bnroom.objs[bby] && bnroom.objs[bby][bbx];
    /* 瓶子撞到炸弹：炸弹引爆、瓶子碎掉（瓶子和炸弹同归于尽）。
     * 其余实体（豆豆/传送门/另一只瓶子/箱子）照旧挡路。 */
    const fBombBottle = !!(fObj && fObj.o === 'bomb');
    if(fObj && !fBombBottle) return null;
    plan.kind = 'bottle';
    plan.push = {
      kind: 'bottle', color: targetObj.color, obj: null, k: 0, snakeIdx: -1,
      onPortal: false,
      from: {roomId:nroomId, x:nx, y:ny},
      to: {roomId:bnroomId, x:bbx, y:bby},
      intoBomb: fBombBottle, fPortal: false, fBottle: false, fObj: fBombBottle ? fObj : null, pair: null, pairOccupied: true,
      fBottleColor: null,
    };
  }
  return plan;
}

/* ------------------------------ 玩家移动：落子 ------------------------------ */
function applyMove(state, dirName, log){
  const plan = planMove(state, dirName);
  if(!plan) return null;
  const s = cloneState(state);
  const ev = log || null;
  s.facing = dirName;
  const ctx = s.ctx;
  const {to, push} = plan;

  const noteRoom = ()=>{
    if(ev && to.roomId !== plan.from.roomId) ev.push({type:'room', from:plan.from.roomId, to:to.roomId});
  };

  if(push){
    const {from} = push;
    if(push.kind === 'worldbox'){
      if(push.onPortal) clearCovered(s, from.roomId, from.x, from.y);
      else setObj(s, from.roomId, from.x, from.y, null);

      if(push.intoBomb){
        setObj(s, push.to.roomId, push.to.x, push.to.y, null);
      } else if(push.fPortal){
        const pair = push.pair;
        if(pair && !push.pairOccupied){
          const pr = s.rooms[pair.roomId];
          const outObj = pr && pr.objs[pair.y] && pr.objs[pair.y][pair.x];
          if(outObj && outObj.o === 'portal' && !outObj.coveredBox){
            setCovered(s, pair.roomId, pair.x, pair.y, push.obj);
          } else {
            setCovered(s, push.to.roomId, push.to.x, push.to.y, push.obj);
          }
        } else {
          setCovered(s, push.to.roomId, push.to.x, push.to.y, push.obj);
        }
      } else {
        setObj(s, push.to.roomId, push.to.x, push.to.y, push.obj);
      }
      if(ev) ev.push({type:'push', kind:'worldbox', color:push.color, from, to:push.to,
        fPortal:!!push.fPortal, pairOccupied:!!push.pairOccupied,
        pair: push.pair ? {roomId:push.pair.roomId, x:push.pair.x, y:push.pair.y} : null});
      refreshFrozen(s);   // 等价 WorldBox.updateFrozenPositions + updateLayouts
    }
    else if(push.kind === 'box'){
      if(push.onPortal) clearCovered(s, from.roomId, from.x, from.y);
      else setObj(s, from.roomId, from.x, from.y, null);

      /* 箱子被推到颜料瓶上：瓶子碎裂消失，箱子改色为瓶子的颜色。
       * 这一步只改颜色，箱子本体留在 push.to —— 也就是原来的瓶子格。 */
      if(push.fBottle){
        setObj(s, push.to.roomId, push.to.x, push.to.y, {o:'box', color:push.fBottleColor});
      } else if(push.intoBomb){
        setObj(s, push.to.roomId, push.to.x, push.to.y, null);
      } else if(push.fPortal){
        const cb = {o:'box', color:push.color};
        const pair = push.pair;
        if(pair && !push.pairOccupied){
          const pr = s.rooms[pair.roomId];
          const outObj = pr && pr.objs[pair.y] && pr.objs[pair.y][pair.x];
          if(outObj && outObj.o === 'portal' && !outObj.coveredBox) setCovered(s, pair.roomId, pair.x, pair.y, cb);
          else setCovered(s, push.to.roomId, push.to.x, push.to.y, cb);
        } else {
          setCovered(s, push.to.roomId, push.to.x, push.to.y, cb);
        }
      } else {
        setObj(s, push.to.roomId, push.to.x, push.to.y, {o:'box', color:push.color});
      }
      if(ev) ev.push({type:'push', kind:'box', color:push.color, from, to:push.to, intoBomb:push.intoBomb, fBottle:!!push.fBottle, fBottleColor:push.fBottleColor,
        fPortal:!!push.fPortal, pairOccupied:!!push.pairOccupied,
        pair: push.pair ? {roomId:push.pair.roomId, x:push.pair.x, y:push.pair.y} : null});
    }
    else if(push.kind === 'bodyShadow'){
      const sh = s.shadows[push.snakeIdx];
      const k = push.k;
      const col = sh.bodyColors[k-1];
      for(let j=k+1;j<=sh.bodyColors.length;j++){
        const p = getShadowBodyPos(sh, j);
        if(!p) continue;
        const rr = s.rooms[p.roomId];
        if(rr && !rr.objs[p.y][p.x]) setObj(s, p.roomId, p.x, p.y, {o:'box', color:sh.bodyColors[j-1]});
      }
      if(push.fBottle){
        setObj(s, push.to.roomId, push.to.x, push.to.y, {o:'box', color:push.fBottleColor});
      } else if(push.intoBomb){
        setObj(s, push.to.roomId, push.to.x, push.to.y, null);
      } else if(push.fPortal){
        const cb = {color:col};
        const pair = push.pair;
        if(pair && !push.pairOccupied){
          const pr = s.rooms[pair.roomId];
          const outObj = pr && pr.objs[pair.y] && pr.objs[pair.y][pair.x];
          if(outObj && outObj.o === 'portal' && !outObj.coveredBox) setCovered(s, pair.roomId, pair.x, pair.y, cb);
          else setCovered(s, push.to.roomId, push.to.x, push.to.y, cb);
        } else setCovered(s, push.to.roomId, push.to.x, push.to.y, cb);
      } else {
        setObj(s, push.to.roomId, push.to.x, push.to.y, {o:'box', color:col});
      }
      sh.bodyColors = sh.bodyColors.slice(0, k-1);
      sh.path = sh.path.slice(-k);
      if(ev) ev.push({type:'push', kind:'shadowBody', color:col, fBottle:!!push.fBottle, fBottleColor:push.fBottleColor, to:push.to});
    }
    else { // bodyPlayer
      const k = push.k;
      const col = s.bodyColors[k-1];
      for(let j=k+1;j<=s.bodyColors.length;j++){
        const p = getBodyPos(s, j);
        if(!p) continue;
        const rr = s.rooms[p.roomId];
        if(rr && !rr.objs[p.y][p.x]) setObj(s, p.roomId, p.x, p.y, {o:'box', color:s.bodyColors[j-1]});
      }
      if(push.fBottle){
        setObj(s, push.to.roomId, push.to.x, push.to.y, {o:'box', color:push.fBottleColor});
      } else if(push.intoBomb){
        setObj(s, push.to.roomId, push.to.x, push.to.y, null);
      } else if(push.fPortal){
        const cb = {color:col};
        const pair = push.pair;
        if(pair && !push.pairOccupied){
          const pr = s.rooms[pair.roomId];
          const outObj = pr && pr.objs[pair.y] && pr.objs[pair.y][pair.x];
          if(outObj && outObj.o === 'portal' && !outObj.coveredBox) setCovered(s, pair.roomId, pair.x, pair.y, cb);
          else setCovered(s, push.to.roomId, push.to.x, push.to.y, cb);
        } else setCovered(s, push.to.roomId, push.to.x, push.to.y, cb);
      } else {
        setObj(s, push.to.roomId, push.to.x, push.to.y, {o:'box', color:col});
      }
      s.bodyColors = s.bodyColors.slice(0, k-1);
      s.path = s.path.slice(-k);
      if(ev) ev.push({type:'push', kind:'ownBody', color:col, cutTo:k-1, fBottle:!!push.fBottle, fBottleColor:push.fBottleColor, to:push.to});
    }

    /* 空手推瓶子：瓶子挪到 push.to，原格清空，之后再让蛇头走进去。
     * 若落点是炸弹：炸弹引爆、瓶子碎掉，两者一起消失。 */
    if(push.kind === 'bottle'){
      const bottle = s.rooms[push.from.roomId].objs[push.from.y][push.from.x];
      setObj(s, push.from.roomId, push.from.x, push.from.y, null);
      if(push.intoBomb){
        setObj(s, push.to.roomId, push.to.x, push.to.y, null);
        if(ev) ev.push({type:'push', kind:'bottle', color:push.color, from, to:push.to, intoBomb:true});
        if(ev) ev.push({type:'bomb', at:{roomId:to.roomId, x:to.x, y:to.y}});
      } else {
        setObj(s, push.to.roomId, push.to.x, push.to.y, bottle);
        if(ev) ev.push({type:'push', kind:'bottle', color:push.color, from, to:push.to});
      }
    }

    s.head = {roomId:to.roomId, x:to.x, y:to.y};
    s.path.push({roomId:to.roomId, x:to.x, y:to.y});
    const maxP = s.bodyColors.length + 16;
    if(s.path.length > maxP) s.path = s.path.slice(-maxP);
    noteRoom();
    checkCrumbleAtBox(s, push.to.roomId, push.to.x, push.to.y);
    checkCrumbleAtHead(s);
    checkCrumbleAtBody(s);
    /* 铁律：真实游戏只在「推动世界箱」后检查房间断连断身（index2.html:4602
       位于 pushBox.type==='worldbox' 分支内）。推普通箱 / 推身体都不会触发，
       否则会把只是穿过传送门的历史路径误判成"房间断开"，整条身体被炸成箱子。 */
    if(push.kind === 'worldbox') checkBodyBreakOnRoomDisconnect(s);
    /* 世界箱一动，房间邻接当场重排。若重排后有箱子被封在「已不再是通道」的
       边界格上（或某个世界箱从拓扑里消失），这一步就是死局 —— 直接判非法。 */
    if(push.kind === 'worldbox' && WB_GUARD && wbBoardBroken(s)){
      if(WB_LOG && wbLogCount < 40){
        wbLogCount++;
        console.error('[WB_GUARD] 拒绝一步 推' + push.kind + ' ' +
          (push.from ? '(' + push.from.x + ',' + push.from.y + ')' : '') + '->(' + push.to.x + ',' + push.to.y + ')' +
          ' 原因：' + wbGuardReasons(s).join(' / '));
      }
      return null;
    }
    return {state:s, events:ev, plan};
  }

  if(plan.kind === 'bomb'){
    setObj(s, to.roomId, to.x, to.y, null);
    s.head = {roomId:to.roomId, x:to.x, y:to.y};
    s.path.push({roomId:to.roomId, x:to.x, y:to.y});
    s.dead = true; s.deathReason = 'bomb';
    if(ev) ev.push({type:'bomb'});
    noteRoom();
    return {state:s, events:ev, plan};
  }

  if(plan.kind === 'portal' || plan.kind === 'portalBlocked'){
    if(plan.kind === 'portal'){
      s.head = {roomId:plan.portalPair.roomId, x:plan.portalPair.x, y:plan.portalPair.y};
      s.path.push({roomId:s.head.roomId, x:s.head.x, y:s.head.y});
      if(ev) ev.push({type:'portal', code:plan.targetObj.code, from:to, to:{roomId:s.head.roomId,x:s.head.x,y:s.head.y}});
    } else {
      s.head = {roomId:to.roomId, x:to.x, y:to.y};
      s.path.push({roomId:to.roomId, x:to.x, y:to.y});
      if(ev) ev.push({type:'portalBlocked', code:plan.targetObj.code});
    }
    noteRoom();
    checkCrumbleAtHead(s);
    checkCrumbleAtBody(s);
    return {state:s, events:ev, plan};
  }

  if(plan.kind === 'bean'){
    setObj(s, to.roomId, to.x, to.y, null);
    s.bodyColors.push(plan.targetObj.color);
    s.head = {roomId:to.roomId, x:to.x, y:to.y};
    s.path.push({roomId:to.roomId, x:to.x, y:to.y});
    if(ev) ev.push({type:'bean', color:plan.targetObj.color, len:s.bodyColors.length+1});
    noteRoom();
    checkCrumbleAtHead(s);
    checkCrumbleAtBody(s);
    return {state:s, events:ev, plan};
  }

  s.head = {roomId:to.roomId, x:to.x, y:to.y};
  s.path.push({roomId:to.roomId, x:to.x, y:to.y});
  const maxP = s.bodyColors.length + 16;
  if(s.path.length > maxP) s.path = s.path.slice(-maxP);
  noteRoom();
  checkCrumbleAtHead(s);
  checkCrumbleAtBody(s);
  return {state:s, events:ev, plan};
}

/* ------------------------------ 影子蛇 ------------------------------ */
function moveOneShadow(s, sh, dirName){
  if(sh.dead || !sh.head) return false;
  const ctx = s.ctx;
  const dv = DIRS[dirName];
  sh.facing = dirName;
  const head = sh.head;
  const room = s.rooms[head.roomId];
  if(!room) return false;
  let nx = head.x + dv.x, ny = head.y + dv.y;
  let nroomId = head.roomId, nroom = room;

  if(nx < 0 || nx >= room.w || ny < 0 || ny >= room.h){
    const side = nx<0 ? 'left' : nx>=room.w ? 'right' : ny<0 ? 'up' : 'down';
    const adj = adjacent(ctx, s, head.roomId, side);
    if(!adj) return false;
    if(side==='left' || side==='right'){ if(room.h !== s.rooms[adj].h) return false; }
    else { if(room.w !== s.rooms[adj].w) return false; }
    nroomId = adj; nroom = s.rooms[adj];
    if(side==='left'){ nx = nroom.w-1; ny = head.y; }
    else if(side==='right'){ nx = 0; ny = head.y; }
    else if(side==='up'){ ny = nroom.h-1; nx = head.x; }
    else { ny = 0; nx = head.x; }
    if(nx < 0 || nx >= nroom.w || ny < 0 || ny >= nroom.h) return false;
  }

  const slen = shadowLen(sh);
  if(isBorder(nroom,nx,ny) && !isPassage(ctx,s,nroomId,nx,ny)) return false;
  const t = nroom.terr[ny] && nroom.terr[ny][nx];
  if(t){
    if(t.t === 'wall') return false;
    if(t.t === 'door' && slen !== t.n) return false;
    if(t.t === 'crumble' && t.n <= 0) return false;
  }

  const targetEnt = entityAt(s, nroomId, nx, ny);
  const targetObj = nroom.objs[ny][nx];
  const isBomb   = !!(targetObj && targetObj.o === 'bomb');
  const isPortal = !!(targetObj && targetObj.o === 'portal');
  const isBean   = !!(targetObj && targetObj.o === 'bean');

  if(targetEnt){
    if(targetEnt.type === 'head') return false;
    if(targetEnt.type === 'shadowHead') return false;
    if(targetEnt.type === 'body' && targetEnt.snake === sh && targetEnt.k === 1) return false;
  }

  if(targetEnt && (targetEnt.type==='box' || targetEnt.type==='worldbox' || targetEnt.type==='body')){
    const bnx = nx + dv.x, bny = ny + dv.y;
    let bnroomId = nroomId, bnroom = nroom, bbx = bnx, bby = bny;
    if(bnx < 0 || bnx >= nroom.w || bny < 0 || bny >= nroom.h){
      const side = bnx<0 ? 'left' : bnx>=nroom.w ? 'right' : bny<0 ? 'up' : 'down';
      const adj2 = adjacent(ctx, s, nroomId, side);
      if(!adj2) return false;
      if(side==='left' || side==='right'){ if(nroom.h !== s.rooms[adj2].h) return false; }
      else { if(nroom.w !== s.rooms[adj2].w) return false; }
      bnroomId = adj2; bnroom = s.rooms[adj2];
      if(side==='left'){ bbx = bnroom.w-1; bby = ny; }
      else if(side==='right'){ bbx = 0; bby = ny; }
      else if(side==='up'){ bby = bnroom.h-1; bbx = nx; }
      else { bby = 0; bbx = nx; }
    }
    if(isBorder(bnroom,bbx,bby) && !isPassage(ctx,s,bnroomId,bbx,bby)) return false;
    const bt = bnroom.terr[bby] && bnroom.terr[bby][bbx];
    if(bt){
      if(bt.t === 'wall') return false;
      if(bt.t === 'door' && slen !== bt.n) return false;
    }
    if(entityAt(s, bnroomId, bbx, bby)) return false;
    const fObj = bnroom.objs[bby] && bnroom.objs[bby][bbx];
    if(fObj && fObj.o === 'bean') return false;

    if(targetEnt.type === 'box' || targetEnt.type === 'worldbox'){
      if(targetEnt.onPortal) clearCovered(s, nroomId, nx, ny);
      else setObj(s, nroomId, nx, ny, null);
      const pushCol = targetEnt.color;
      if(fObj && fObj.o === 'paintbottle' && targetEnt.type === 'box'){
        /* 影子蛇推着箱子撞进颜料瓶：瓶碎、箱子染色 */
        setObj(s, bnroomId, bbx, bby, {o:'box', color:fObj.color});
      } else if(fObj && fObj.o === 'bomb'){
        setObj(s, bnroomId, bbx, bby, null);
      } else if(fObj && fObj.o === 'portal'){
        const pair = findPortalPair(s, fObj.code, bnroomId, bbx, bby);
        const cb = {o:'box', color:pushCol};
        if(pair && !entityAt(s, pair.roomId, pair.x, pair.y)){
          const pr = s.rooms[pair.roomId];
          const outObj = pr && pr.objs[pair.y] && pr.objs[pair.y][pair.x];
          if(outObj && outObj.o === 'portal' && !outObj.coveredBox) setCovered(s, pair.roomId, pair.x, pair.y, cb);
          else setCovered(s, bnroomId, bbx, bby, cb);
        } else setCovered(s, bnroomId, bbx, bby, cb);
      } else if(targetEnt.type === 'worldbox'){
        setObj(s, bnroomId, bbx, bby, targetEnt.obj);
      } else {
        setObj(s, bnroomId, bbx, bby, {o:'box', color:pushCol});
      }
    } else if(targetEnt.type === 'body'){
      if(targetEnt.owner === 'shadow'){
        const otherSh = targetEnt.snake;
        const kk = targetEnt.k;
        const colK = otherSh.bodyColors[kk-1];
        for(let jj=kk+1;jj<=otherSh.bodyColors.length;jj++){
          const pp = getShadowBodyPos(otherSh, jj);
          if(!pp) continue;
          const rr = s.rooms[pp.roomId];
          if(rr && !rr.objs[pp.y][pp.x]) setObj(s, pp.roomId, pp.x, pp.y, {o:'box', color:otherSh.bodyColors[jj-1]});
        }
        if(!bnroom.objs[bby][bbx]) setObj(s, bnroomId, bbx, bby, {o:'box', color:colK});
        otherSh.bodyColors = otherSh.bodyColors.slice(0, kk-1);
        otherSh.path = otherSh.path.slice(-kk);
      } else if(targetEnt.owner === 'player'){
        const kp = targetEnt.k;
        const colP = s.bodyColors[kp-1];
        for(let j2=kp+1;j2<=s.bodyColors.length;j2++){
          const p2 = getBodyPos(s, j2);
          if(p2){
            const rr2 = s.rooms[p2.roomId];
            if(rr2 && !rr2.objs[p2.y][p2.x]) setObj(s, p2.roomId, p2.x, p2.y, {o:'box', color:s.bodyColors[j2-1]});
          }
        }
        if(!bnroom.objs[bby][bbx]) setObj(s, bnroomId, bbx, bby, {o:'box', color:colP});
        s.bodyColors = s.bodyColors.slice(0, kp-1);
        s.path = s.path.slice(-kp);
      }
    }
    sh.head = {roomId:nroomId, x:nx, y:ny};
    sh.path.push({roomId:nroomId, x:nx, y:ny});
    const maxP = sh.bodyColors.length + 16;
    if(sh.path.length > maxP) sh.path = sh.path.slice(-maxP);
    return true;
  }

  if(isBomb){
    setObj(s, nroomId, nx, ny, null);
    for(let k1=1;k1<=sh.bodyColors.length;k1++){
      const pb = getShadowBodyPos(sh, k1);
      if(!pb) continue;
      const rb = s.rooms[pb.roomId];
      if(rb && !rb.objs[pb.y][pb.x]) setObj(s, pb.roomId, pb.x, pb.y, {o:'box', color:sh.bodyColors[k1-1]});
    }
    sh.dead = true; sh.head = null; sh.bodyColors = []; sh.path = [];
    return true;
  }

  if(isPortal){
    const pair2 = findPortalPair(s, targetObj.code, nroomId, nx, ny);
    if(pair2 && !entityAt(s, pair2.roomId, pair2.x, pair2.y)){
      sh.head = {roomId:pair2.roomId, x:pair2.x, y:pair2.y};
      sh.path.push({roomId:pair2.roomId, x:pair2.x, y:pair2.y});
    } else {
      sh.head = {roomId:nroomId, x:nx, y:ny};
      sh.path.push({roomId:nroomId, x:nx, y:ny});
    }
    return true;
  }

  if(isBean){
    setObj(s, nroomId, nx, ny, null);
    sh.bodyColors.push(targetObj.color);
    sh.head = {roomId:nroomId, x:nx, y:ny};
    sh.path.push({roomId:nroomId, x:nx, y:ny});
    return true;
  }

  /* 影子蛇推颜料瓶：瓶子上不能压任何东西（否则和箱子撞瓶的语义冲突） */
  if(targetObj && targetObj.o === 'paintbottle'){
    const bnx = nx + dv.x, bny = ny + dv.y;
    let bnroomId = nroomId, bnroom = nroom, bbx = bnx, bby = bny;
    if(bnx < 0 || bnx >= nroom.w || bny < 0 || bny >= nroom.h){
      const side = bnx<0 ? 'left' : bnx>=nroom.w ? 'right' : bny<0 ? 'up' : 'down';
      const adj2 = adjacent(ctx, s, nroomId, side);
      if(!adj2) return false;
      if(side==='left' || side==='right'){ if(nroom.h !== s.rooms[adj2].h) return false; }
      else { if(nroom.w !== s.rooms[adj2].w) return false; }
      bnroomId = adj2; bnroom = s.rooms[adj2];
      if(side==='left'){ bbx = bnroom.w-1; bby = ny; }
      else if(side==='right'){ bbx = 0; bby = ny; }
      else if(side==='up'){ bby = bnroom.h-1; bbx = nx; }
      else { bby = 0; bbx = nx; }
      if(bbx < 0 || bbx >= bnroom.w || bby < 0 || bby >= bnroom.h) return false;
    }
    if(isBorder(bnroom,bbx,bby) && !isPassage(ctx,s,bnroomId,bbx,bby)) return false;
    const bt2 = bnroom.terr[bby] && bnroom.terr[bby][bbx];
    if(bt2){
      if(bt2.t === 'wall') return false;
      if(bt2.t === 'door' && slen !== bt2.n) return false;
    }
    if(entityAt(s, bnroomId, bbx, bby)) return false;
    if(bnroom.objs[bby][bbx]) return false;
    setObj(s, nroomId, nx, ny, null);
    setObj(s, bnroomId, bbx, bby, targetObj);
    sh.head = {roomId:nroomId, x:nx, y:ny};
    sh.path.push({roomId:nroomId, x:nx, y:ny});
    return true;
  }

  sh.head = {roomId:nroomId, x:nx, y:ny};
  sh.path.push({roomId:nroomId, x:nx, y:ny});
  const maxP2 = sh.bodyColors.length + 16;
  if(sh.path.length > maxP2) sh.path = sh.path.slice(-maxP2);
  return true;
}

function checkShadowCrumble(s){
  for(const sh of s.shadows){
    if(sh.dead || !sh.head) continue;
    const hr = s.rooms[sh.head.roomId];
    if(hr){
      const t = hr.terr[sh.head.y] && hr.terr[sh.head.y][sh.head.x];
      if(t && t.t === 'crumble' && t.n > 0){
        const n = t.n - 1;
        setTerr(s, sh.head.roomId, sh.head.x, sh.head.y, {t:'crumble', n});
        if(n <= 0){
          for(let kd=1;kd<=sh.bodyColors.length;kd++){
            const pd = getShadowBodyPos(sh, kd);
            if(!pd) continue;
            const rd = s.rooms[pd.roomId];
            if(rd && !rd.objs[pd.y][pd.x]) setObj(s, pd.roomId, pd.x, pd.y, {o:'box', color:sh.bodyColors[kd-1]});
          }
          sh.dead = true; sh.head = null; sh.bodyColors = []; sh.path = [];
          continue;
        }
      }
    }
    for(let k=1;k<=sh.bodyColors.length;k++){
      const pp = getShadowBodyPos(sh, k);
      if(!pp) continue;
      const r = s.rooms[pp.roomId];
      if(!r) continue;
      const t2 = r.terr[pp.y] && r.terr[pp.y][pp.x];
      if(t2 && t2.t === 'crumble' && t2.n > 0){
        const n2 = t2.n - 1;
        setTerr(s, pp.roomId, pp.x, pp.y, {t:'crumble', n:n2});
        if(n2 <= 0){
          for(let jb=k+1;jb<=sh.bodyColors.length;jb++){
            const pb2 = getShadowBodyPos(sh, jb);
            if(!pb2) continue;
            const rb2 = s.rooms[pb2.roomId];
            if(rb2 && !rb2.objs[pb2.y][pb2.x]) setObj(s, pb2.roomId, pb2.x, pb2.y, {o:'box', color:sh.bodyColors[jb-1]});
          }
          sh.bodyColors = sh.bodyColors.slice(0, k-1);
          sh.path = sh.path.slice(-k);
          break;
        }
      }
    }
  }
}

function moveShadows(s, dirName){
  let movedAny = false;
  for(const sh of s.shadows){
    if(sh.dead || !sh.head) continue;
    if(moveOneShadow(s, sh, dirName)) movedAny = true;
  }
  checkShadowCrumble(s);
  return movedAny;
}

/* ------------------------------ 完整一步 ------------------------------ */
function step(state, dirName, log){
  const r1 = applyMove(state, dirName, log);
  if(!r1) return null;
  const s = r1.state;
  const ev = r1.events;
  if(isWin(s)) return { state:s, events:ev, win:true, dead:false, plan:r1.plan };
  if(s.dead) return { state:s, events:ev, win:false, dead:true, plan:r1.plan };
  if(s.shadows.length){
    moveShadows(s, dirName);
    if(isWin(s)) return { state:s, events:ev, win:true, dead:false, plan:r1.plan };
  }
  return { state:s, events:ev, win:false, dead:false, plan:r1.plan };
}

/* ------------------------------ 状态编码 ------------------------------ */
function encPos(p){
  if(!p) return '~~';
  return p.roomId + ':' + p.x + ',' + p.y;
}

function objCode(o){
  if(!o) return null;
  if(o.o==='box') return 'B' + COLOR_DIGIT[o.color];
  if(o.o==='bean') return 'b' + COLOR_DIGIT[o.color];
  if(o.o==='bomb') return '*';
  if(o.o==='paintbottle') return 'p' + COLOR_DIGIT[o.color];
  if(o.o==='portal'){
    if(!o.coveredBox) return 'P' + o.code + '-';
    const cb = o.coveredBox;
    if(cb.o === 'worldbox')
      return 'P' + o.code + 'W' + cb.roomId + COLOR_DIGIT[cb.color] +
             (cb.frozenPos ? ('@' + cb.frozenPos.x + '.' + cb.frozenPos.y) : '@-');
    return 'P' + o.code + 'B' + COLOR_DIGIT[cb.color];
  }
  if(o.o==='worldbox') return 'W' + o.roomId + COLOR_DIGIT[o.color] +
    (o.frozenPos ? ('@' + o.frozenPos.x + '.' + o.frozenPos.y) : '@-');
  return '?';
}

function stateKey(s){
  const parts = [];
  parts.push(encPos(s.head));
  parts.push(s.bodyColors.map(c=>COLOR_DIGIT[c]).join(''));
  for(let k=1;k<=s.bodyColors.length;k++) parts.push(encPos(getBodyPos(s,k)));
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    let list = '';
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(!o) continue;
      list += (y*r.w+x).toString(36) + objCode(o);
    }
    parts.push(list);
    let cr = '';
    for(const c of s.ctx.crumbleCells[rid]) cr += (r.terr[c.y][c.x] ? r.terr[c.y][c.x].n : 0);
    parts.push(cr);
  }
  for(const sh of s.shadows){
    if(sh.dead){ parts.push('D'); continue; }
    parts.push(encPos(sh.head) + '|' + sh.bodyColors.map(c=>COLOR_DIGIT[c]).join(''));
    for(let k=1;k<=sh.bodyColors.length;k++) parts.push(encPos(getShadowBodyPos(sh,k)));
  }
  return parts.join(';');
}

module.exports = {
  DIRS, DIR_ORDER, DIR_CN, COLOR_CN, COLORS, COLOR_DIGIT, CELL,
  loadLevels, buildContext, initialState, cloneState,
  planMove, applyMove, step, isWin, stateKey, entityAt,
  playerLen, getBodyPos, adjacent, isPassage, canEnter, objCode,
  findPortalPair, getPassageRange, wbPosOf, wbFrozenOf, refreshFrozen,
};


});

/* ===================== difficulty.js ===================== */

__def("difficulty", function(module, exports, require){

'use strict';
/* =========================================================================
 * difficulty.js —— 难度评分 + 设计评分
 *
 * 旧模型是加法：1.0 + 各项加权和。结果是「最白给的关」也有 3~4 分，
 * 因为每个因子都带着一个不为零的底数。用户一眼就看出不公允。
 *
 * 新模型是**乘性 + 对数映射**：
 *
 *     C = (1 + k·T) · (1 + k·P) · (1 + k·S) · (1 + k·E)
 *     D = 1 + A · ln(C)
 *
 *   T  拓扑原型     房间图的圈数 / 割点 / 传送门商空间 / 世界箱平移群 / 迷宫瓶颈
 *   P  基础谜题数量 目标数 + 超出目标的额外操作（推箱换向、穿门、移世界箱、断身…）
 *   S  搜索代价     求解器展开状态数的对数（"要试多少才试出来"）
 *   E  有效步数     总步数扣掉纯走路，只留推进 + 腾挪
 *
 * 为什么必须乘性：这些维度是**互相放大**的。多房间本身不难，多房间 + 目标多 +
 * 有效步数长才是真难；加法会把"三样都平庸"的关卡堆到中高难度，乘性不会。
 * 为什么必须对数：难度感知接近对数尺度，第 30 步到第 40 步的增量远小于第 3 步到第 8 步。
 * 为什么底数是 1：一个"1 房间 1 目标 3 步"的关卡，四个因子全为 0，C = 1，ln C = 0，
 * 难度正好落在 1.0——这就是难度刻度的原点，不依赖任何数据集标定。
 * ========================================================================= */

const E = require('engine');
const META = require('metapuzzles');

/* ------------------------------ 小工具 ------------------------------ */
function clamp(v, a, b){ return v < a ? a : v > b ? b : v; }
function num(v, d){ return typeof v === 'number' && isFinite(v) ? v : d; }

function terrAt(ctx, rid, x, y){
  const r = ctx.byId[rid];
  if(!r || y < 0 || y >= r.h || x < 0 || x >= r.w) return null;
  return r.terr[y][x];
}
function objAt(ctx, rid, x, y){
  const r = ctx.byId[rid];
  if(!r || y < 0 || y >= r.h || x < 0 || x >= r.w) return null;
  return r.objs[y][x];
}
function isWall(ctx, rid, x, y){
  const t = terrAt(ctx, rid, x, y);
  return !!(t && t.t === 'wall');
}

/* ------------------------------ 拓扑原型 ------------------------------ */

/**
 * 房间图：节点 = 房间，边 = 静态相邻（layout 贴合）+ 传送门跨房间对。
 * 世界箱关卡没有静态相邻，房间关系会随箱子移动而变 → 单独按"动态平移群"计分。
 */
function roomGraph(ctx){
  const V = ctx.order.length;
  const adj = {};
  for(const rid of ctx.order) adj[rid] = new Set();

  if(!ctx.hasWB){
    for(const rid of ctx.order){
      const m = (ctx.adjStatic && ctx.adjStatic[rid]) || {};
      for(const side of ['left', 'right', 'up', 'down']){
        const o = m[side];
        if(o && adj[o]) { adj[rid].add(o); adj[o].add(rid); }
      }
    }
  }

  /* 传送门：同 code 成对，跨房间时给房间图加一条"非局部边" */
  const byCode = {};
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y = 0; y < r.h; y++) for(let x = 0; x < r.w; x++){
      const o = r.objs[y][x];
      if(o && o.o === 'portal') (byCode[o.code] || (byCode[o.code] = [])).push({ roomId: rid, x, y });
    }
  }
  let portalPairs = 0, portalCrossRoom = 0;
  for(const code in byCode){
    const L = byCode[code];
    for(let i = 0; i + 1 < L.length; i += 2){
      portalPairs++;
      const a = L[i], b = L[i + 1];
      if(a.roomId !== b.roomId && adj[a.roomId] && adj[b.roomId]){
        adj[a.roomId].add(b.roomId); adj[b.roomId].add(a.roomId);
        portalCrossRoom++;
      }
    }
  }

  let edges = 0;
  for(const rid of ctx.order) edges += adj[rid].size;
  edges /= 2;

  /* 连通分量（世界箱关卡跳过静态图） */
  let comps = 0;
  if(!ctx.hasWB){
    const seen = new Set();
    for(const rid of ctx.order){
      if(seen.has(rid)) continue;
      comps++;
      const st = [rid]; seen.add(rid);
      while(st.length){
        const u = st.pop();
        for(const v of adj[u]) if(!seen.has(v)){ seen.add(v); st.push(v); }
      }
    }
  }
  /* 圈数 = E - V + 分量数。房间图有环 → 玩家可以在多个路线间做选择 */
  const cycles = ctx.hasWB ? 0 : Math.max(0, edges - V + comps);

  /* 割点房间：拆掉它房间图就断 → 必须经过它，天然形成瓶颈 */
  let articRooms = 0;
  if(!ctx.hasWB && V >= 3){
    for(const rid of ctx.order){
      const seen = new Set([rid]);
      let comp = 0;
      for(const s of ctx.order){
        if(seen.has(s)) continue;
        comp++;
        const st = [s]; seen.add(s);
        while(st.length){
          const u = st.pop();
          for(const v of adj[u]) if(!seen.has(v)){ seen.add(v); st.push(v); }
        }
      }
      if(comp > 1) articRooms++;
    }
  }

  return { V, edges, cycles, comps, articRooms, portalPairs, portalCrossRoom };
}

/**
 * 房间内部的"瓶颈格"：拆掉它，房间的可走区域就断成两半。
 * 用 Tarjan 割点，只在可走格图上跑。走廊型房间割点很多 → 空间结构更"拧"。
 */
function cellArticulation(ctx, rid){
  const r = ctx.byId[rid];
  const W = r.w, H = r.h;
  const id = (x, y)=> y * W + x;
  const walkable = (x, y)=> !isWall(ctx, rid, x, y);
  const N = W * H;
  const disc = new Int32Array(N).fill(-1);
  const low = new Int32Array(N).fill(0);
  const isArt = new Uint8Array(N);
  let timer = 0, total = 0;
  const stack = [];

  for(let sy = 0; sy < H; sy++) for(let sx = 0; sx < W; sx++){
    if(!walkable(sx, sy) || disc[id(sx, sy)] !== -1) continue;
    /* 迭代 DFS，避免大房间递归过深 */
    stack.push({ x: sx, y: sy, parent: -1, it: 0, child: 0 });
    disc[id(sx, sy)] = low[id(sx, sy)] = timer++;
    total++;
    while(stack.length){
      const fr = stack[stack.length - 1];
      const ux = fr.x, uy = fr.y, uid = id(ux, uy);
      const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
      if(fr.it < 4){
        const [dx, dy] = dirs[fr.it++];
        const nx = ux + dx, ny = uy + dy;
        if(nx < 0 || nx >= W || ny < 0 || ny >= H || !walkable(nx, ny)) continue;
        const nid = id(nx, ny);
        if(nid === fr.parent) continue;
        if(disc[nid] === -1){
          fr.child++;
          disc[nid] = low[nid] = timer++;
          total++;
          stack.push({ x: nx, y: ny, parent: uid, it: 0, child: 0 });
        }else{
          if(disc[nid] < low[uid]) low[uid] = disc[nid];
        }
      }else{
        stack.pop();
        if(stack.length){
          const p = stack[stack.length - 1];
          const pid = id(p.x, p.y);
          if(low[uid] < low[pid]) low[pid] = low[uid];
          /* 根节点：孩子数 > 1 才是割点 */
          if(p.parent !== -1 && low[uid] >= disc[pid]) isArt[pid] = 1;
          if(p.parent === -1 && p.child > 1) isArt[pid] = 1;
        }
      }
    }
  }

  let arts = 0;
  for(let i = 0; i < N; i++) if(isArt[i]) arts++;
  return { arts, walkable: total };
}

/**
 * 拓扑因子 T ∈ [0,1)。四项各自饱和，再加权合成。
 * 单房间、无门无箱、矩形 → 全 0 → T = 0。
 */
function topology(ctx){
  const g = roomGraph(ctx);

  let artCells = 0, walkable = 0;
  for(const rid of ctx.order){
    const a = cellArticulation(ctx, rid);
    artCells += a.arts; walkable += a.walkable;
  }
  const artRatio = walkable ? artCells / walkable : 0;

  const wb = ctx.mechanics.worldbox > 0 ? 1 : 0;
  const doors = ctx.mechanics.door > 0 ? 1 : 0;

  /* 各项先各自归一，再相加；权重反映"这种结构对解题的真实影响" */
  const fCycle = clamp(g.cycles / 2, 0, 1);                 // 2 个环就够顶格
  const fArticRoom = g.V >= 3 ? clamp(g.articRooms / Math.max(1, g.V - 2), 0, 1) : 0;
  const fPortal = clamp(g.portalCrossRoom / 2, 0, 1);
  const fWB = wb ? 1 : 0;                                   // 世界箱直接顶格：房间关系会变
  const fMaze = clamp((artRatio - 0.06) / 0.20, 0, 1);      // 割点占比超过 6% 开始计分
  const fDoor = doors ? 0.5 : 0;

  const raw = 0.55 * fCycle + 0.70 * fArticRoom + 0.50 * fPortal
            + 1.50 * fWB + 0.55 * fMaze + 0.35 * fDoor;

  return {
    score: raw / (raw + 1.1),
    raw: +raw.toFixed(3),
    parts: {
      cycles: +fCycle.toFixed(2),
      articRooms: +fArticRoom.toFixed(2),
      portal: +fPortal.toFixed(2),
      worldbox: fWB,
      maze: +fMaze.toFixed(2),
      door: +fDoor.toFixed(2),
    },
    graph: g,
    artRatio: +artRatio.toFixed(3),
  };
}

/* ------------------------------ 解的过程分析 ------------------------------ */

/** 房间内绕墙 BFS（忽略箱子：走路段内箱子不动，用它算"直线该走多少"） */
function roomDist(ctx, rid, a, b){
  if(a.x === b.x && a.y === b.y) return 0;
  const r = ctx.byId[rid];
  const W = r.w, H = r.h;
  const dist = new Int16Array(W * H).fill(-1);
  const q = [a.y * W + a.x];
  dist[a.y * W + a.x] = 0;
  for(let qi = 0; qi < q.length; qi++){
    const cur = q[qi];
    const cx = cur % W, cy = (cur - cx) / W;
    if(cx === b.x && cy === b.y) return dist[cur];
    const d4 = [[1,0],[-1,0],[0,1],[0,-1]];
    for(const [dx, dy] of d4){
      const nx = cx + dx, ny = cy + dy;
      if(nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
      if(isWall(ctx, rid, nx, ny)) continue;
      const nid = ny * W + nx;
      if(dist[nid] !== -1) continue;
      dist[nid] = dist[cur] + 1;
      q.push(nid);
    }
  }
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/** 跨房间：用 layout 的格子偏移算曼哈顿（世界箱关卡没有 layout → 退化估计） */
function crossDist(ctx, a, b){
  const lay = {};
  (ctx.raw.layout || []).forEach(l=>{ lay[l.roomId] = l; });
  const A = lay[a.roomId], B = lay[b.roomId];
  if(A && B){
    const ax = A.x / 80 + a.x, ay = A.y / 80 + a.y;
    const bx = B.x / 80 + b.x, by = B.y / 80 + b.y;
    return Math.round(Math.abs(ax - bx) + Math.abs(ay - by));
  }
  return 1 + Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function walkDist(ctx, a, b){
  if(a.roomId === b.roomId) return roomDist(ctx, a.roomId, a, b);
  return crossDist(ctx, a, b);
}

/** 裂纹砖剩余次数总和：用来判断这一步是不是踩裂了砖 */
function crumbleSum(ctx, s){
  let sum = 0;
  for(const rid of ctx.order){
    const list = ctx.crumbleCells[rid];
    if(!list) continue;
    const terr = s.rooms[rid] && s.rooms[rid].terr;
    if(!terr) continue;
    for(const c of list){
      const t = terr[c.y] && terr[c.y][c.x];
      if(t && t.t === 'crumble' && t.n != null) sum += t.n;
    }
  }
  return sum;
}

/** 目标格列表（静态，预先算一次） */
function targetCells(ctx){
  const out = [];
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    for(let y = 0; y < r.h; y++) for(let x = 0; x < r.w; x++){
      const t = r.terr[y][x];
      if(t && t.t === 'target') out.push({ roomId: rid, x, y });
    }
  }
  return out;
}

/**
 * 重放整条解，把每一步分类成「推进」或「走路」，再把走路切成段：
 *
 * 「推进」= 这一步改变了局面：推箱、吃豆、穿门、踩裂砖、压上新的目标。
 * 压目标这条最关键——很多关卡的通关方式就是"把身体挪到目标上"，
 * 既不推箱也不吃豆，早期版本会把整关判成"零推进"，难度直接算崩。
 */
function analyzeSolution(ctx, moves){
  const out = {
    total: 0, productive: 0, maneuver: 0, pureWalk: 0, effective: 0,
    pushes: 0, boxPushes: 0, maneuvers: 0, beanEats: 0, portalUses: 0, worldboxShifts: 0,
    bodyCuts: 0, shadowPushes: 0, roomCross: 0, crumbleCracks: 0, covers: 0,
    maxGap: 0, phases: 0, mechTypes: [],
    /* 元谜题判定用的细信号 */
    beanColorSeq: [], bodyCovers: 0, boxCovers: 0, maxLen: 1,
    portalBlocked: 0, bombExplosions: 0, crumbleMinLeft: null,
    wbAdjChanges: 0, boxOnPortal: 0,
    /* 世界箱的"对接形态"与"推动方向"：区分「理解概念」和「多次不同形式的对接」 */
    wbForms: 0, wbDirs: 0,
  };
  if(!moves || !moves.length) return out;

  let s = E.initialState(ctx);
  const recs = [];
  const mechSet = new Set();
  const tCells = targetCells(ctx);
  const coveredNow = (st)=>{
    const set = new Set();
    for(const c of tCells){
      if(E.entityAt(st, c.roomId, c.x, c.y)) set.add(c.roomId + ':' + c.x + ',' + c.y);
    }
    return set;
  };
  let covered = coveredNow(s);
  let lastCrumble = crumbleSum(ctx, s);
  out.maxLen = E.playerLen(s);

  /* 世界箱"对接形态"签名。
     必须带上**方位**（a 的哪一边贴着 b），否则两个房间永远只有"连/不连"两态，
     数不出"同样两个房间、换了好几种对接方式"这种真正的难点。 */
  const adjSig = (st)=>{
    const pairs = [];
    for(let i = 0; i < ctx.order.length; i++){
      for(let j = i + 1; j < ctx.order.length; j++){
        const a = ctx.order[i], b = ctx.order[j];
        for(const side of ['left', 'right', 'up', 'down']){
          if(E.adjacent(ctx, st, a, side) === b){ pairs.push(a + '|' + side + '|' + b); break; }
        }
      }
    }
    return pairs.sort().join(';');
  };
  let lastAdj = ctx.hasWB ? adjSig(s) : '';
  const wbFormSet = new Set(ctx.hasWB ? [lastAdj] : []);
  const wbDirSet = new Set();

  for(const d of moves){
    const before = { roomId: s.head.roomId, x: s.head.x, y: s.head.y };
    /* 铁律：step 的第三个参数是事件收集数组（不是布尔）。
       不传的话吃豆/推箱/传送/世界箱平移全部统计成 0——整套"谜题数量"都会失真。 */
    const evlog = [];
    const r = E.step(s, d, evlog);
    if(!r) break;
    const ev = r.events || [];
    const kinds = new Set(ev.map(e=>e.type));
    s = r.state;
    const after = { roomId: s.head.roomId, x: s.head.x, y: s.head.y };

    const cs = crumbleSum(ctx, s);
    const cracked = cs < lastCrumble;
    lastCrumble = cs;

    /* 新压住的目标 = 实打实的推进（本作大量关卡靠"身体压目标"通关） */
    const cov2 = coveredNow(s);
    let newCover = 0, newBodyCover = 0, newBoxCover = 0;
    for(const k of cov2){
      if(covered.has(k)) continue;
      newCover++;
      const [rid, xy] = k.split(':');
      const [cx, cy] = xy.split(',').map(Number);
      const ent = E.entityAt(s, rid, cx, cy);
      if(ent && ent.type === 'box') newBoxCover++; else newBodyCover++;
    }
    covered = cov2;

    const productive = kinds.has('push') || kinds.has('bean') || kinds.has('portal')
                    || cracked || newCover > 0;
    recs.push({ before, after, productive, ev, kinds, cracked, newCover, newBodyCover, newBoxCover });

    /* --- 逐步收集细信号 --- */
    out.maxLen = Math.max(out.maxLen, E.playerLen(s));
    for(const e of ev){
      if(e.type === 'bean') out.beanColorSeq.push(e.color);
      if(e.type === 'portalBlocked') out.portalBlocked++;
      if(e.type === 'bomb') out.bombExplosions++;
      if(e.type === 'push' && e.kind === 'worldbox') wbDirSet.add(d);
      if(e.type === 'push' && e.kind === 'box' && e.to){
        const t = ctx.byId[e.to.roomId] && ctx.byId[e.to.roomId].objs[e.to.y][e.to.x];
        if(t && t.o === 'portal') out.boxOnPortal++;
      }
    }
    /* 裂纹砖剩余预算的最低点（0 = 已经塌了） */
    for(const rid of ctx.order){
      const list = ctx.crumbleCells[rid];
      if(!list) continue;
      const terr = s.rooms[rid] && s.rooms[rid].terr;
      if(!terr) continue;
      for(const c of list){
        const t = terr[c.y] && terr[c.y][c.x];
        if(t && t.t === 'crumble' && t.n != null){
          out.crumbleMinLeft = out.crumbleMinLeft == null ? t.n : Math.min(out.crumbleMinLeft, t.n);
        }
      }
    }
    /* 世界箱平移是否改变了房间邻接（并记下"对接形态"的种类数） */
    if(ctx.hasWB){
      const sig = adjSig(s);
      if(sig !== lastAdj){ out.wbAdjChanges++; lastAdj = sig; }
      wbFormSet.add(sig);
    }

    if(r.win) break;
  }

  out.total = recs.length;
  out.wbForms = wbFormSet.size;
  out.wbDirs = wbDirSet.size;


  for(const rc of recs){
    if(!rc.productive) continue;
    out.productive++;
    if(rc.kinds.has('push')){
      out.pushes++;
      for(const e of rc.ev){
        if(e.type !== 'push') continue;
        if(e.kind === 'worldbox'){ out.worldboxShifts++; mechSet.add('worldbox'); }
        else if(e.kind === 'box') out.boxPushes++;
        else if(e.kind === 'ownBody') out.bodyCuts++;
        else if(e.kind === 'shadowBody'){ out.shadowPushes++; mechSet.add('shadow'); }
      }
      mechSet.add('push');
    }
    if(rc.kinds.has('bean')){ out.beanEats++; mechSet.add('bean'); }
    if(rc.kinds.has('portal')){ out.portalUses++; mechSet.add('portal'); }
    if(rc.cracked){ out.crumbleCracks++; mechSet.add('crumble'); }
    if(rc.newCover){
      out.covers += rc.newCover;
      out.bodyCovers += rc.newBodyCover;
      out.boxCovers += rc.newBoxCover;
      mechSet.add('cover');
    }
    if(rc.kinds.has('bomb')) mechSet.add('bomb');
    if(rc.kinds.has('room')) out.roomCross++;
    if(rc.kinds.has('portalBlocked')) mechSet.add('portal');
  }

  /* 推进步里的"换向"次数：连续同方向推进算一次操作，中间插了走路或换向就算新操作 */
  let runDir = null;
  for(let k = 0; k < recs.length; k++){
    if(!recs[k].productive){ runDir = null; continue; }
    const d0 = moves[k];
    if(d0 !== runDir){ out.maneuvers++; runDir = d0; }
  }
  if(out.maneuvers === 0 && out.productive) out.maneuvers = 1;

  /* 走路分类：用"目的邻近度"而不是"绕了多少路"。
     一段走位如果紧挨着某个操作（推箱/吃豆/穿门/踩裂），它就是为了这次操作在调整站位
     → 腾挪；离所有操作都超过 WINDOW 步的，才是单纯从 A 挪到 B 的走路。
     为什么不看绕路量：蛇身/箱子本身就会把直线堵住，任何绕行都会被算成"腾挪"，
     长蛇关卡 100+ 步会全部变成有效步，等于没扣。 */
  const WINDOW = 5;
  let pureRun = 0;
  for(let k = 0; k < recs.length; k++){
    if(recs[k].productive) continue;
    let near = false;
    for(let d = 1; d <= WINDOW && !near; d++){
      if(k - d >= 0 && recs[k - d].productive) near = true;
      else if(k + d < recs.length && recs[k + d].productive) near = true;
    }
    if(near){
      out.maneuver++;
      pureRun = 0;
    }else{
      out.pureWalk++;
      pureRun++;
      out.maxGap = Math.max(out.maxGap, pureRun);
    }
  }

  out.effective = out.productive + out.maneuver;
  out.mechTypes = Array.from(mechSet);
  out.phases = out.productive > 0 ? Math.max(1, Math.round(out.productive / 3)) : 0;
  out.effRatio = out.total ? +(out.effective / out.total).toFixed(3) : 0;
  return out;
}

/* ------------------------------ 难度 ------------------------------ */

/* 刻度常数。
 * KT —— 元谜题组合（要想通几件事、几套规则拧在一起）—— **主因子**
 * KP —— 基础谜题量（要做多少个独立子目标）—— 弱因子：量不等于难
 * KS —— 搜索代价（要试多少条路）—— 弱因子：它是求解器的代价，不是玩家的
 * KE —— 有效步数（要精确执行多长）—— 弱因子
 * A  —— 对数映射斜率
 *
 * 权重差距是刻意的：用户两次驳回"走得远就算难"的排序
 * （传送1 24 步 4 目标 vs 传送2 20 步但首次出现多门对；
 *   世界1 61 步 vs 世界2 只需理解一次对接 vs 多次不同形式对接）。
 * 所以结构项主导，量（P/E）与搜索（S）只做放大与微调。 */
const KT = 7.0;
const KP = 1.5;
const KS = 0.8;
const KE = 1.4;
const A = 2.0;
/* P 项的饱和点：rawP = 2.2 时 P 取到 0.5 */
const PSAT = 2.2;
/* 可枚举上界的"耐心预算"：一次尝试 = 一条完整走法 */
const ENUM_N0 = 300;

/* ---------------------------------------------------------------------------
 * 当前生效参数（v4，2026-11-30 定版）
 *
 *   KT 7.0 / KP 1.5 / KS 0.8 / KE 1.4 / A 2.0 / PSAT 2.2
 *   结构项：硬核 w≥0.45 ×1.6、轻量 ×0.5、TSAT 2.60（见 metapuzzles.js）
 *
 * 验收口径（改任何系数后必须重新满足这四条，`node _tune.js` 秒级可验）：
 *   1) 绵延2 − 绵延1 ≥ 1.0
 *   2) 传送2 > 传送1（≥0.5）
 *   3) 世界2 > 世界1（≥0.5）
 *   4) min ≈ 2.0（第一关就是最低点）、max 落在 9.0~9.5（别贴 10）
 *
 * 调参前先读 _tune.js：它读 reports/report.json 的缓存，不重跑搜索。
 * 调完必须 rescore --write → emit_solutions → sort_levels → verify_browser。
 * ------------------------------------------------------------------------- */

function difficulty(ctx, res){
  const st = res.stats || {};
  const m = ctx.mechanics;
  const moves = res.moves || [];
  const an = analyzeSolution(ctx, moves);
  /* 结构项 = 元谜题组合，不是房间图。见 metapuzzles.js */
  const struct = META.structure(ctx, an, res);

  /* --- P 基础谜题数量 --- */
  const targets = ctx.targetCount || m.target || 0;
  const extraManeuvers = Math.max(0, an.maneuvers - Math.max(1, targets));
  /* 目标数用 log2：从 1 个目标到 2 个是质变，从 6 个到 7 个只是多扫一格。
     线性会让"目标多"直接压过"元谜题难"，这是旧模型最容易失真的地方之一。 */
  const targetLoad = 1.5 * Math.log2(Math.max(1, targets));
  const rawP = targetLoad
             + extraManeuvers * 0.35
             + an.portalUses * 0.50
             + an.worldboxShifts * 0.70
             + an.shadowPushes * 0.40
             + an.beanEats * 0.20
             + an.bodyCuts * 0.30
             /* 普通推箱也要计入：把箱子推上传送门是实打实的操作，
                早先只算 worldboxShifts，导致「箱子压门」型关卡在 P 项上被低估。 */
             + (an.boxPushes || 0) * 0.20;
  const P = rawP / (rawP + PSAT);

  /* --- S 搜索代价 ---
     两个信号**加权平均**，不是取较大者：
       nodes —— 展开状态数，衡量"要试多少条路"（与机器无关，主信号）
       ms    —— 求解耗时，衡量"状态本身有多重"（多房间/深图，节点少也很慢）
     早期版本取 max(nodes, ms)，结果"节点少但极慢"的关卡被节点分拖住。
     绵延2 用 31 步 / 70 格只花 6.2 万节点，却要跑 54 秒；
     绵延1 用 33 步 / 98 格花 1.6 万节点、0.2 秒。
     按 max 算两者只差 1.4 倍，按加权平均差 2.6 倍——后者才对得上手感。
     500 状态 / 300ms 以下视为"不用想"，40 万状态 / 5 分钟顶格。 */
  const nodes = num(st.nodes, 1);
  const ms = num(st.ms, 0);
  const sNodes = clamp((Math.log10(nodes + 1) - Math.log10(500)) /
                       (Math.log10(400000) - Math.log10(500)), 0, 1);
  const sMs = clamp((Math.log10(ms + 50) - Math.log10(300)) /
                    (Math.log10(300000) - Math.log10(300)), 0, 1);
  const S = clamp(0.55 * sNodes + 0.45 * sMs, 0, 1);

  /* --- E 有效步数 ---
     对数刻度：10 步以内视为"不用算"，300 步顶格。
     线性刻度会让 50 步和 260 步挤在同一档，长关被系统性低估。 */
  const eff = an.effective || 0;
  const Efac = clamp(
    (Math.log10(eff + 1) - Math.log10(11)) / (Math.log10(300) - Math.log10(11)),
    0, 1);

  /* --- L 多解折扣 ---
     用户明确要求"潜在多解数量"要计入。解越多 → 越容易撞对 → 难度下调。
     注意：solutions 是求解器在预算内枚举到的条数，不是严格的全部解计数，
     所以这里只做温和折扣（最多打 8 折），不做主因子。 */
  const sols = num(st.solutions, 0);
  const fSol = sols <= 0 ? 1 : sols <= 2 ? 1 : sols <= 6 ? 0.95 : sols <= 12 ? 0.88 : 0.80;

  const T = struct.score;
  const C = (1 + KT * T) * (1 + KP * P) * (1 + KS * S) * (1 + KE * Efac) * fSol;
  const rawC = 1 + A * Math.log(C);

  /* --- 可枚举上界 ---
     一个最短解 n 步的关卡，全部走法只有 Σ4^k ≈ 4^(n+1)/3 条。
     n=4 时不到 350 条，任何人乱按都能撞对；这种关卡在数学上不可能"难"。
     所以难度必须被 4^n 的上界压住，否则「小到只剩一个机关」的关卡
     会因为"元谜题很硬"被算成 3~4 分——这正是用户指出的不公允。
     N0 = 300：一次尝试 = 一条完整走法，人对一条关卡的耐心上限约几百次。 */
  const n = num(res.steps, 0) || (moves ? moves.length : 0);
  const enumSpace = n > 0 ? Math.pow(4, n) : Infinity;
  const capByEnum = n > 0 ? 1 + A * Math.log(1 + enumSpace / ENUM_N0) : 10;

  const capped = rawC > capByEnum;
  const raw = Math.min(rawC, capByEnum);
  const score = Math.max(1, Math.min(10, Math.round(raw * 10) / 10));

  return {
    score,
    raw: +raw.toFixed(2),
    rawUncapped: +rawC.toFixed(2),
    cap: { byEnum: +capByEnum.toFixed(2), steps: n, space: enumSpace === Infinity ? null : enumSpace, hit: capped },
    complexity: +C.toFixed(2),
    parts: {
      structure: +(KT * T).toFixed(2),
      puzzles: +(KP * P).toFixed(2),
      search: +(KS * S).toFixed(2),
      effective: +(KE * Efac).toFixed(2),
    },
    factors: {
      T: +T.toFixed(3), P: +P.toFixed(3), S: +S.toFixed(3), E: +Efac.toFixed(3),
      L: +fSol.toFixed(2),
      sNodes: +sNodes.toFixed(3), sMs: +sMs.toFixed(3),
    },
    structure: struct,
    /* 兼容旧字段名：报告里如果还读 .topology 也不会崩 */
    topology: { score: struct.score, raw: struct.raw, list: struct.list,
                groups: struct.groups, hard: struct.hard, compose: struct.compose },
    analysis: an,
  };
}

/* ------------------------------ 设计评分 ------------------------------ */
/**
 * 设计分不看"难不难"，看"值不值得留"：
 *   空间效率 25  同样的复杂度，用更少的格子做出来更值钱
 *   解法收束 25  解法少但不唯一（2~3 条最理想），唯一解扣分，解爆炸重扣
 *   步数纯度 20  有效步数占比高 = 每一步都在做事，不是靠长距离走路凑步数
 *   机制协同 15  真正参与解法的机制种类（只有箱子推来推去不给分）
 *   节奏紧凑 15  推进之间的最长空档，越长越拖
 */
function designScore(ctx, res, diff){
  const an = (diff && diff.analysis) || analyzeSolution(ctx, res.moves || []);
  const st = res.stats || {};
  const cells = Math.max(1, ctx.cells || 1);
  const targets = ctx.targetCount || 0;

  /* 空间效率：复杂度 / 格数。比值跨两个数量级（0.02~0.6），线性刻度会全部顶格，
     所以取对数：0.02 视为 0 分，0.6 视为满分。 */
  const compPerCell = (diff ? diff.complexity : 1) / cells;
  const fSpace = clamp(
    (Math.log10(Math.max(1e-6, compPerCell)) - Math.log10(0.02)) /
    (Math.log10(0.6) - Math.log10(0.02)), 0, 1);

  /* 解法收束 */
  const sol = num(st.solutions, 0);
  let fUniq, uniqNote;
  if(sol <= 0){ fUniq = 0.5; uniqNote = '未统计'; }
  else if(sol === 1){ fUniq = 0.80; uniqNote = '唯一解'; }
  else if(sol <= 3){ fUniq = 1.00; uniqNote = '解法少但不唯一'; }
  else if(sol <= 6){ fUniq = 0.74; uniqNote = '解偏多'; }
  else if(sol <= 15){ fUniq = 0.50; uniqNote = '多解'; }
  else { fUniq = 0.28; uniqNote = '解爆炸'; }

  /* 步数纯度 */
  const ratio = an.total ? an.effective / an.total : 0;
  const fPure = clamp((ratio - 0.30) / 0.50, 0, 1);

  /* 机制协同：看元谜题组合，而不是数机制名。
     跨机关组合（组数）+ 硬核元谜题（权重 ≥ 0.45）各占一半：
     世界箱这种"一个动作同时改两套规则"的关卡，协同分应该接近满。 */
  const st2 = (diff && diff.structure) || null;
  const mgroups = st2 ? st2.groups : 0;
  const mhard = st2 ? st2.hard : 0;
  const fMech = clamp(0.5 * Math.min(1, mgroups / 3) + 0.5 * Math.min(1, mhard / 2), 0, 1);

  /* 节奏：推进之间最长空档 */
  const fPace = 1 - clamp((an.maxGap - 3) / 10, 0, 1);

  const score0 = Math.round(
    fSpace * 25 + fUniq * 25 + fPure * 20 + fMech * 15 + fPace * 15
  );

  /* 两条硬性修正，避免"小到没东西可评"的关卡拿到高分：
     - 教学关（复杂度 < 3 或有效步 < 6）最多 58 分：设计得再干净也只是教学关
     - 超长关（>150 步）扣分：靠堆长度撑起来的关卡不值得高分 */
  let score = score0;
  const caps = [];
  if((diff && diff.complexity < 3) || an.effective < 6){
    if(score > 58) caps.push('过于简单，封顶 58');
    score = Math.min(score, 58);
  }else if(an.effective < 15){
    if(score > 75) caps.push('有效步数 < 15，封顶 75');
    score = Math.min(score, 75);
  }else if(an.effective < 25){
    if(score > 82) caps.push('有效步数 < 25，封顶 82');
    score = Math.min(score, 82);
  }
  if(an.total > 250){ score -= 15; caps.push('超长关（' + an.total + ' 步）扣 15'); }
  else if(an.total > 150){ score -= 8; caps.push('长关（' + an.total + ' 步）扣 8'); }
  score = Math.max(1, score);

  const grade = score >= 88 ? 'S' : score >= 78 ? 'A' : score >= 68 ? 'B' : score >= 55 ? 'C' : 'D';

  /* 诊断：给出最值得改的一条 */
  const notes = [];
  if(fSpace < 0.35) notes.push('空间利用率低：格子多但结构简单，可缩房间或加瓶颈');
  if(sol === 1) notes.push('唯一解：容错为零，可留一条等价旁路');
  if(sol > 15) notes.push('解太多：随便走都能过，建议加箱子/墙约束');
  if(ratio < 0.45) notes.push('纯走路占比高：有效步数只占 ' + Math.round(ratio * 100) + '%');
  if(an.maxGap > 10) notes.push('中间有 ' + an.maxGap + ' 步连续空档，节奏拖');
  if(mgroups <= 1 && mhard === 0) notes.push('只用到一种元谜题且没有硬核环节，结构偏薄');
  if(mgroups >= 3 && mhard >= 2 && fSpace > 0.6) notes.push('元谜题组合紧凑：多套规则咬在同一片空间里，这是好关');

  return {
    score, grade,
    parts: {
      space: Math.round(fSpace * 25),
      uniqueness: Math.round(fUniq * 25),
      purity: Math.round(fPure * 20),
      synergy: Math.round(fMech * 15),
      pace: Math.round(fPace * 15),
    },
    detail: {
      metas: st2 ? st2.list.map(x=>x.name) : [],
      compPerCell: +compPerCell.toFixed(4),
      solutions: sol, uniqNote,
      effRatio: +ratio.toFixed(3),
      mechTypes: an.mechTypes,
      maxGap: an.maxGap,
    },
    notes,
    caps,
    score0,
  };
}

module.exports = { difficulty, designScore, topology, analyzeSolution, roomGraph, structure: (ctx, res)=>META.structure(ctx, analyzeSolution(ctx, (res&&res.moves)||[]), res) };


});

/* ===================== solver.js ===================== */

__def("solver", function(module, exports, require){

'use strict';
/* =========================================================================
 * solver.js  ——  通用求解流水线
 *   1) 静态不可解判定（实体数量守恒）
 *   2) BFS            小状态空间：严格最优，最快
 *   3) A*（可采纳 h）  中等状态空间：严格最优
 *   4) 目标导向搜索     大状态空间：给出合法解（不保证最优）
 *   5) Beam           兜底
 *
 *   同时输出：最少步数、解的数量、搜索规模、可证明下界、1-10 难度分
 * ========================================================================= */

const E = require('engine');
const path = __path;
const DIR_CN = E.DIR_CN;
const COLOR_CN = E.COLOR_CN;

/* 本机核心数：两段式第二段靠它决定并行几个分支。
   node 的 os.cpus() 给的是逻辑核数，这里按「逻辑核 - 1」用，
   留一个核给主线程和其他任务，避免求解时整机卡死。 */
const CPU_N = (()=>{
  try{ return Math.max(1, __os.cpus().length); }catch(e){ return 1; }
})();
const WORKER_N = Math.max(1, Math.min(6, CPU_N - 1));

/* ------------------------------ 二叉堆 ------------------------------ */
class Heap {
  constructor(cmp){ this.a = []; this.cmp = cmp; }
  get size(){ return this.a.length; }
  push(v){
    const a=this.a; a.push(v); let i=a.length-1;
    while(i>0){ const p=(i-1)>>1; if(this.cmp(a[i],a[p])<0){ const t=a[i];a[i]=a[p];a[p]=t;i=p; } else break; }
  }
  pop(){
    const a=this.a; const top=a[0]; const last=a.pop();
    if(a.length){
      a[0]=last; let i=0;
      for(;;){ const l=i*2+1,r=l+1; let m=i;
        if(l<a.length&&this.cmp(a[l],a[m])<0)m=l;
        if(r<a.length&&this.cmp(a[r],a[m])<0)m=r;
        if(m===i)break;
        const t=a[i];a[i]=a[m];a[m]=t;i=m; }
    }
    return top;
  }
}

/* ------------------------------ 世界坐标 ------------------------------ */
function worldOffsets(ctx){
  if(ctx._wo) return ctx._wo;
  const off = {};
  if(!ctx.hasWB){
    (ctx.raw.layout||[]).forEach(l=>{ off[l.roomId] = {x: Math.round(l.x/80), y: Math.round(l.y/80)}; });
  }
  ctx._wo = off;
  return off;
}
function manhattan(a, b){
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}
/* 可采纳的跨房间距离：同房间曼哈顿；跨房间 1 + 曼哈顿。
   只给"最优性证明 / 下界"用，**不带** +8×跳数 或 +60 不可达惩罚。
   做成模块级函数而不是闭包：analyze 是每节点都调的热点，
   每个状态新建闭包会让世界2 的 A* 慢 15%（12.6s → 14.8s）。 */
function distLBSimple(a, b){
  const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  return a.roomId === b.roomId ? d : 1 + d;
}
function distCells(ctx, off, a, b){
  if(a.roomId === b.roomId) return Math.abs(a.x-b.x) + Math.abs(a.y-b.y);
  const A = off[a.roomId], B = off[b.roomId];
  if(A && B) return Math.abs((A.x+a.x)-(B.x+b.x)) + Math.abs((A.y+a.y)-(B.y+b.y));
  return 1 + Math.abs(a.x-b.x) + Math.abs(a.y-b.y);
}

/* ------------------------------ 静态可达距离场 ------------------------------ */
/**
 * 以“忽略箱子/豆/蛇、门一律可通行”的乐观地图，对每个目标格做一次 BFS。
 * 得到任意格到该目标的最短步数下界（可采纳）。
 */
function buildFields(ctx){
  if(ctx._fields) return ctx._fields;
  const key = (rid,x,y)=> rid + '|' + x + '|' + y;
  const cells = [];
  const seen = new Set();
  const add = (rid,x,y)=>{ const k=key(rid,x,y); if(seen.has(k)) return; seen.add(k); cells.push({rid,x,y,k}); };
  for(const rid of ctx.order){
    const r = ctx.rooms.find(q=>q.id===rid) || ctx.byId[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++) add(rid,x,y);
  }
  const cellMap = new Map(); cells.forEach(c=>cellMap.set(c.k,c));

  const isWalk = (rid,x,y)=>{
    const r = ctx.byId[rid];
    if(x<0||y<0||x>=r.w||y>=r.h) return false;
    const border = (x===0||y===0||x===r.w-1||y===r.h-1);
    const t = r.terr[y][x];
    if(t && t.t === 'wall') return false;
    if(border){
      if(ctx.hasWB) return true;             // 世界箱关卡邻接动态，乐观处理
      const side = x===0?'left':x===r.w-1?'right':y===0?'up':'down';
      const adj = ctx.adjStatic[rid] && ctx.adjStatic[rid][side];
      if(!adj) return false;
      const rg = (function(){
        const size = (side==='left'||side==='right') ? r.h : r.w;
        if(size<5){ const m=Math.floor(size/2); return {min:m,max:m}; }
        const mid=Math.floor(size/2); return {min:mid-1,max:mid+1};
      })();
      if(side==='left'||side==='right') return y>=rg.min && y<=rg.max;
      return x>=rg.min && x<=rg.max;
    }
    return true;
  };

  const neigh = (c)=>{
    const out = [];
    const r = ctx.byId[c.rid];
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      let nx=c.x+dx, ny=c.y+dy, nrid=c.rid;
      if(nx<0||ny<0||nx>=r.w||ny>=r.h){
        if(ctx.hasWB) continue;
        const side = nx<0?'left':nx>=r.w?'right':ny<0?'up':'down';
        const adj = ctx.adjStatic[c.rid] && ctx.adjStatic[c.rid][side];
        if(!adj) continue;
        const nr = ctx.byId[adj];
        if(side==='left'||side==='right'){ if(r.h!==nr.h) continue; nx = side==='left'?nr.w-1:0; ny=c.y; }
        else { if(r.w!==nr.w) continue; ny = side==='up'?nr.h-1:0; nx=c.x; }
        nrid = adj;
      }
      if(!isWalk(nrid,nx,ny)) continue;
      out.push(cellMap.get(key(nrid,nx,ny)));
    }
    return out;
  };

  const distCache = new Map();   // targetKey -> Map(cellKey->dist)
  const fieldFor = (rid,x,y)=>{
    const tk = key(rid,x,y);
    if(distCache.has(tk)) return distCache.get(tk);
    const dist = new Map();
    const q = [cellMap.get(tk)];
    if(!q[0]){ distCache.set(tk,dist); return dist; }
    dist.set(tk,0);
    for(let i=0;i<q.length;i++){
      const c = q[i], d = dist.get(c.k);
      for(const n of neigh(c)){
        if(dist.has(n.k)) continue;
        dist.set(n.k, d+1);
        q.push(n);
      }
    }
    distCache.set(tk,dist);
    return dist;
  };

  ctx._fields = { fieldFor, isWalk, key, cellMap };
  return ctx._fields;
}

function cellDist(ctx, off, a, b){
  if(a.roomId === b.roomId) return Math.abs(a.x-b.x) + Math.abs(a.y-b.y);
  const F = buildFields(ctx);
  const m = F.fieldFor(b.roomId, b.x, b.y);
  const d = m.get(F.key(a.roomId, a.x, a.y));
  if(d != null) return d;
  return distCells(ctx, off, a, b);
}

/* ------------------------------ 状态分析 ------------------------------ */
/**
 * 一次扫描得到：未满足目标、各色实体位置、各色豆位置、箱子
 */
/* 当前拓扑下，各房间离"头所在房间"隔几跳（世界箱关卡邻接随状态变化）。
 * 为什么必须有这个：世界箱关卡里跨房间距离没法用静态网格算
 * （buildFields 对这类关卡直接跳过跨房间，worldOffsets 也是空），
 * 结果"通道还没开"这件事在打分里完全不可见 —— 箱子明明隔着一堵没开的墙，
 * 距离却显示 3，搜索自然没有"先去把通道打开"的动机。 */
/* 世界箱索引：一次扫描把「每个世界箱的锚点房间 + 当前冻结坐标」抓出来。
 *
 * 为什么不能直接用 E.adjacent：它内部每次都要调 wbFrozenOf()，而 wbFrozenOf
 * 会扫遍所有房间的所有格子找一个箱子。roomHops 要算 4 个方向 × 4 个房间，
 * 一次就是 64 次 wbFrozenOf ≈ 1.6 万次格子访问 —— 实测世界4 单次 analyze
 * 90μs 里有 25μs 花在这上面，而 analyze 是 beam 每展开一个节点都要调一次的热点。
 * 这里把"扫格子找箱子"折叠成每状态一次，后面全部走内存数组比较。 */
function wbIndex(s){
  if(s._wbIdx) return s._wbIdx;
  const out = [], seen = {};
  for(const rid of s.ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++){
      const row = r.objs[y];
      for(let x=0;x<r.w;x++){
        const o = row[x];
        if(!o) continue;
        let wb = null;
        if(o.o === 'worldbox') wb = o;
        else if(o.o === 'portal' && o.coveredBox && o.coveredBox.o === 'worldbox') wb = o.coveredBox;
        if(!wb) continue;
        const home = wb.roomId || rid;
        if(seen[home]) continue;
        seen[home] = 1;
        const fp = wb.frozenPos || { x, y };
        out.push({ home, rid, x, y, fx: fp.x, fy: fp.y, color: wb.color });
      }
    }
  }
  s._wbIdx = out;
  return out;
}

/* 与 E.adjacent 等价，但读索引：从 home 房间往 side 走，落到哪个房间。
 * 判据完全一致：两个世界箱的冻结坐标曼哈顿距离为 1，且方向等于 side。 */
function adjByIndex(wbs, home, side){
  let A = null;
  for(const w of wbs){ if(w.home === home){ A = w; break; } }
  if(!A) return null;
  const tx = A.fx + (side === 'right' ? 1 : side === 'left' ? -1 : 0);
  const ty = A.fy + (side === 'down' ? 1 : side === 'up' ? -1 : 0);
  for(const w of wbs){
    if(w.home === home) continue;
    if(w.fx === tx && w.fy === ty) return w.home;
  }
  return null;
}

function roomHops(ctx, s, wbs){
  const start = s.head.roomId;
  const hops = new Map([[start, 0]]);
  const q = [start];
  for(let i = 0; i < q.length; i++){
    const rid = q[i], d = hops.get(rid);
    for(const side of ['up','down','left','right']){
      const nb = wbs ? adjByIndex(wbs, rid, side) : E.adjacent(ctx, s, rid, side);
      if(!nb || hops.has(nb)) continue;
      hops.set(nb, d + 1);
      q.push(nb);
    }
  }
  return hops;
}

const DIR4 = ['up', 'down', 'left', 'right'];

/* 锚点链成本（引导项，非可采纳）—— 直接由世界箱机制推出来的量。
 *
 * 机制：房间 X 与 Y 相邻 ⇔ 两个连接件的 frozenPos 曼哈顿距离恰好为 1。
 * 于是"从玩家所在房间走到房间 T"等价于"把一串连接件摆成一条相邻的链"。
 * 把连接件 i 挪到与 j 相邻，至少要推 max(0, 曼哈顿(i,j) - 1) 格；
 * 在连接件的完全图上跑一次 Floyd，就得到"连到每个房间至少还要推几格"。
 *
 * 这不是针对某一关的补丁，而是"门本身要搬多远"的度量 —— 和"货离目标多远"
 * 正交，所以能和 hDist / hPush 叠加使用，对任何世界箱关卡都成立。
 *
 * 实现上刻意用模块级定长 scratch，不分配 Map / 嵌套数组：
 * 实测 per-state 分配会让 analyze 慢三成，beam 在 60 秒内少展开 20 层。
 */
const _ACC = new Int32Array(64);   // 连接件两两成本（最多 8 个）
const _ACR = new Int32Array(16);   // roomIndex -> anchorIndex
const _ACO = new Int32Array(16);   // roomIndex -> 连到该房间的成本
function anchorConnCosts(ctx, s, wbs){
  const n = wbs.length;
  if(n < 2) return null;
  const order = ctx.order, nRoom = order.length;
  if(!ctx._ridx){
    const m = {};
    for(let i=0;i<nRoom;i++) m[order[i]] = i;
    ctx._ridx = m;
  }
  const ridx = ctx._ridx;
  for(let i=0;i<n;i++) _ACR[i] = -1;
  for(let i=0;i<n;i++){
    const ri = ridx[wbs[i].home];
    if(ri !== undefined) _ACR[ri] = i;
  }
  for(let i=0;i<n;i++){
    const ai = wbs[i];
    for(let j=0;j<n;j++){
      if(i === j){ _ACC[i*n+j] = 0; continue; }
      const bj = wbs[j];
      const d = Math.abs(ai.fx - bj.fx) + Math.abs(ai.fy - bj.fy);
      _ACC[i*n+j] = d > 1 ? d - 1 : 0;
    }
  }
  for(let k=0;k<n;k++) for(let i=0;i<n;i++){
    const ik = _ACC[i*n+k];
    for(let j=0;j<n;j++){
      const v = ik + _ACC[k*n+j];
      if(v < _ACC[i*n+j]) _ACC[i*n+j] = v;
    }
  }
  const si = ridx[s.head.roomId];
  for(let r=0;r<nRoom;r++){
    const ai = _ACR[r];
    _ACO[r] = (ai < 0 || si === undefined) ? 999 : _ACC[si*n + ai];
  }
  return { ridx, nRoom };
}

/* roomHops 的数组版：hops 按 ctx.order 下标存跳数（-1 = 当前不可达）。
 *
 * analyze 里 strand 和 disc 都要用同一份"房间跳数"，旧代码各调一次 roomHops，
 * 每次都要新建一个 Map 再做 BFS。世界4 实测单次 analyze 34μs，其中这一步
 * 的重复计算占了将近三成 —— 而 beam 每层要算 6 万个状态，
 * 省下来的直接变成能多展开几十层。
 */
function roomHopsArr(ctx, s, wbs){
  const order = ctx.order, n = order.length;
  if(!ctx._ridx){
    const m = {};
    for(let i=0;i<n;i++) m[order[i]] = i;
    ctx._ridx = m;
  }
  const idx = ctx._ridx;
  const hops = new Array(n).fill(-1);
  const si = idx[s.head.roomId];
  if(si === undefined) return { idx, hops };
  hops[si] = 0;
  const q = [si];
  for(let h=0; h<q.length; h++){
    const i = q[h], rid = order[i], d = hops[i];
    for(let k=0;k<4;k++){
      const nb = wbs ? adjByIndex(wbs, rid, DIR4[k]) : E.adjacent(ctx, s, rid, DIR4[k]);
      if(!nb) continue;
      const j = idx[nb];
      if(j === undefined || hops[j] >= 0) continue;
      hops[j] = d + 1;
      q.push(j);
    }
  }
  return { idx, hops };
}

/* 永久墙地图（每房间一次，缓存到 ctx）：
 * 「这个格子永远不可能被穿过」—— 地形是墙，或者它是边界格但索引落在通道带之外。
 * 注意**只收静态**判定：世界箱关卡里边界能不能走取决于当前拓扑，所以通道带
 * 之内的边界格一律算"可能通行"，绝不算永久墙 —— 否则会误杀活路。 */
function hardMap(ctx, rid){
  if(!ctx._hard) ctx._hard = {};
  if(ctx._hard[rid]) return ctx._hard[rid];
  const r = ctx.byId[rid];
  const m = [];
  for(let y=0;y<r.h;y++){
    const row = [];
    for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      let blocked = !!(t && t.t === 'wall');
      if(!blocked && (x===0 || y===0 || x===r.w-1 || y===r.h-1)){
        const vertical = (x===0 || x===r.w-1);
        const size = vertical ? r.h : r.w;
        const idx  = vertical ? y : x;
        const rg = E.getPassageRange(size, ctx);
        if(idx < rg.min || idx > rg.max) blocked = true;
      }
      row.push(blocked);
    }
    m.push(row);
  }
  ctx._hard[rid] = m;
  return m;
}

/* 房间全对距离（跳数）矩阵。房间数很少（实测 3~4 个），每状态算一次也就
 * 几十次比较，但它让"跨房间要绕通道"这件事第一次变得可见。 */
function roomAdjMatrix(ctx, s, wbs){
  /* 拓扑矩阵只跟"各连接件的 frozenPos"有关，走路完全不会改它 ——
     而 beam 一层里有大量状态只差头的位置。所以按拓扑签名缓存，
     命中率很高，等于把这一项从"每状态一次 BFS"降到"每次拓扑变化一次"。 */
  let sig = '';
  for(const w of wbs) sig += w.home + ':' + w.fx + ',' + w.fy + ';';
  if(!ctx._rdCache) ctx._rdCache = new Map();
  const hit = ctx._rdCache.get(sig);
  if(hit) return hit;
  if(ctx._rdCache.size > 4000) ctx._rdCache.clear();
  const M = roomAdjMatrixRaw(ctx, wbs);
  ctx._rdCache.set(sig, M);
  return M;
}

function roomAdjMatrixRaw(ctx, wbs){
  const order = ctx.order, n = order.length;
  const idx = {};
  order.forEach((rid,i)=>{ idx[rid] = i; });
  const D = [];
  for(let i=0;i<n;i++){
    const row = new Array(n).fill(Infinity);
    row[i] = 0;
    D.push(row);
  }
  for(let i=0;i<n;i++){
    const q = [order[i]];
    for(let h=0;h<q.length;h++){
      const cur = q[h], d = D[i][idx[cur]];
      for(const side of ['up','down','left','right']){
        const nb = adjByIndex(wbs, cur, side);
        if(nb == null || idx[nb] === undefined) continue;
        if(D[i][idx[nb]] > d + 1){ D[i][idx[nb]] = d + 1; q.push(nb); }
      }
    }
  }
  return { D, idx };
}

function analyze(s){
  const ctx = s.ctx;
  const off = worldOffsets(ctx);
  /* 世界箱关卡的距离一律走 distCells（同房间曼哈顿；跨房间 1+曼哈顿）。
   * 这不是偷懒：世界箱关卡里 cellDist 的静态距离场其实**永远拿不到值**
   * —— buildFields 对 hasWB 直接不建跨房间边，所以跨房间查表必然落空、
   * 最后还是回落到 distCells。也就是说原来的 cellDist 对这类关卡做了
   * 一次完整的房间内 BFS 然后扔掉结果。实测世界4 单次 analyze 里有一半
   * 时间耗在这种"建完就废"的距离场上。 */
  const fast = !!ctx.hasWB;
  const ent = {}, beans = {}, targets = [], boxes = [];
  /* 颜料瓶：**不是**箱子 —— 不进 boxes、不进 ent、不满足目标。
   * 但它能被推开、并且能把撞上来的箱子染色，所以求解器至少要"看得见"它：
   *   · bottleMap：颜色 -> 瓶子位置列表（染色机会的位置）
   *   · 染色后那只箱子的颜色会变，供给核算必须把它们算进对应颜色里
   * 这里只做静态记账，不对搜索做任何针对性优化（等司文设计完关卡再调）。 */
  const bottles = {};
  const wbs = fast ? wbIndex(s) : null;
  /* 场上有没有颜料瓶。它会推翻两条"必死"判据（供给守恒 / 死角卡箱），
   * 所以在扫描箱子之前就要知道。 */
  const hasBottle = !!(ctx.mechanics && ctx.mechanics.paintbottle);
  /* 跨房间距离必须带上「要绕几个房间」的代价。
   *
   * 原来跨房间一律是 `1 + 曼哈顿(房间内坐标)` —— 两个 8x8 房间的 (1,1) 到 (1,1)
   * 只算 1 步，等于告诉搜索"隔壁房间就在旁边"。后果是：世界箱关卡里"通道还没开"
   * 这件事在距离项上完全不可见（目标房间根本到不了，距离却显示 3），
   * 于是 beam 永远学不会"先去把通道打开"，只会在一堆"看起来很近"的分支里打转。
   * 实测世界4 就卡在 bestUnmet=1 上：蓝箱要进 C 房间，而 A-C 通道没开。
   *
   * 这里按拓扑跳数修正：每跨一个房间 +8 步（走路进出通道的实际开销），
   * 整片不可达则 +60（"必须先开通道"的信号）。这个修正只用于引导项，
   * 不参与可采纳下界，所以不会把难度算错。 */
  const RQ = fast ? roomAdjMatrix(ctx, s, wbs) : null;
  const dist0 = fast ? ((a,b)=>distCells(ctx, off, a, b))
                     : ((a,b)=>cellDist(ctx, off, a, b));
  const dist = !fast ? dist0 : ((a,b)=>{
    if(a.roomId === b.roomId) return dist0(a, b);
    const base = dist0(a, b);
    const ia = RQ.idx[a.roomId], ib = RQ.idx[b.roomId];
    if(ia === undefined || ib === undefined) return 60 + base;
    const rd = RQ.D[ia][ib];
    if(rd === Infinity) return 60 + base;
    return base + 8 * rd;
  });
  /* ---- 可采纳距离 distLB：**只准用于最优性证明 / 下界** ----
   *
   * 上面那个 `dist` 是**引导**用的，它故意放大了两项：
   *   · 每跨一间房 +8（"开门/绕路"的真实开销）
   *   · 整片不可达 +60（"必须先开通道"的信号）
   * 这两个放大项让 beam 有了方向感，但它们**不是可采纳下界**。
   *
   * 曾经 `lowerBound()` 和 A* 的启发函数都直接拿 `dist()` 算，
   * 后果是报告里出现数学上不可能的数据：世界·第4关
   *   `lowerBound = 66`，而同一份报告给出的解是 `steps = 51` 步
   * （下界大于答案 ⇒ 下界算错了）。同理绵延·第9关
   * 76 步的真最优解被 A* 的有界搜索剪掉，最后宣布 80 最优。
   *
   * 可采纳口径（每一步都不会超过真实步数）：
   *   · 同房间：曼哈顿距离（每步最多改 1 个坐标）
   *   · 跨房间：`1 + 曼哈顿`（至少要迈出一步才算"跨"过去）
   *   · 非世界箱关卡：直接用静态乐观 BFS 距离场（buildFields 忽略箱子、
   *     门一律可通行），它本身就是可采纳的。
   * 注意这里**不加**房间跳数权重，也不加不可达惩罚 —— 门还没开只是
   * "现在到不了"，把它算成 60 步不是下界而是猜测。 */
  const man = manhattan;
  /* 世界箱关卡走模块级函数，避免每个状态都新建一个闭包
     （analyze 全量跑几十万次，闭包分配会让世界2 的 A* 从 12.6s 涨到 14.8s）。 */
  const distLB = fast ? distLBSimple : dist0;

  const addEnt = (c,p)=>{ (ent[c] || (ent[c]=[])).push(p); };
  addEnt('white', s.head);
  for(let k=1;k<=s.bodyColors.length;k++){
    const p = E.getBodyPos(s,k);
    if(p) addEnt(s.bodyColors[k-1], p);
  }
  for(const sh of s.shadows){
    if(sh.dead || !sh.head) continue;
    addEnt('black', sh.head);
    for(let k=1;k<=sh.bodyColors.length;k++){
      const idx = sh.path.length-1-k;
      if(idx < 0) continue;
      addEnt(sh.bodyColors[k-1], sh.path[idx]);
    }
  }

  let stuck = 0;
  for(const rid of ctx.order){
    const r = s.rooms[rid];
    const H = hardMap(ctx, rid);
    for(let y=0;y<r.h;y++){
      const rowO = r.objs[y], rowT = r.terr[y], rowH = H[y];
      for(let x=0;x<r.w;x++){
      const o = rowO[x];
      if(o){
        let bc = null, isWB = false;
        if(o.o==='bean') (beans[o.color]||(beans[o.color]=[])).push({roomId:rid,x,y});
        else if(o.o==='paintbottle') (bottles[o.color]||(bottles[o.color]=[])).push({roomId:rid,x,y});
        else if(o.o==='box' || o.o==='worldbox'){ bc = o.color; isWB = (o.o === 'worldbox'); }
        else if(o.o==='portal' && o.coveredBox){ bc = o.coveredBox.color; isWB = (o.coveredBox.o === 'worldbox'); }
        if(bc){
          addEnt(bc,{roomId:rid,x,y}); boxes.push({roomId:rid,x,y,color:bc,wb:isWB});
          /* 死角死锁：箱子被两面互相垂直的"永久墙"夹住，就再也推不动了。
             除了"它已经压在同类目标上"，任何这种状态都赢不了 —— 直接判死。
             这是推箱子类搜索里性价比最高的剪枝：它把 beam 里大量
             "箱子被推进墙角、然后几十层都在原地打转"的分支整片砍掉。
             判据只用**静态**永久墙（地形墙 / 永远不在通道带里的边界格），
             不用当前邻接 —— 后者会随世界箱移动而变，拿它判死会误杀活路。 */
          const t0c = rowT[x];
          if(!(t0c && t0c.t === 'target' && t0c.color === bc)){
            const L = rowH[Math.max(0,x-1)], R = rowH[Math.min(r.w-1,x+1)];
            const U = H[Math.max(0,y-1)][x], D = H[Math.min(r.h-1,y+1)][x];
            /* 有颜料瓶时，卡在死角的箱子还能被"撞瓶染色"救回来（换色后
               那条线上也许就有新颜色的目标），所以不能直接判死。 */
            if(!hasBottle && ((L&&U)||(L&&D)||(R&&U)||(R&&D))) stuck++;
          }
        }
      }
      const t = rowT[x];
      if(t && t.t === 'target'){
        let ok = false;
        const e = E.entityAt(s, rid, x, y);
        if(e){
          const c = e.type==='head' ? 'white' : (e.type==='shadowHead' ? 'black' : e.color);
          if(c === t.color) ok = true;
        }
        if(!ok && o && o.o === 'portal'){
          const pair = E.findPortalPair(s, o.code, rid, x, y);
          if(pair){
            const e2 = E.entityAt(s, pair.roomId, pair.x, pair.y);
            if(e2){
              const c2 = e2.type==='head' ? 'white' : (e2.type==='shadowHead' ? 'black' : e2.color);
              if(c2 === t.color) ok = true;
            }
          }
        }
        if(!ok) targets.push({roomId:rid, x, y, color:t.color});
      }
      }
    }
  }

  let hDist = 0, hBox = 0, sumDist = 0;
  /* hDistLB / hNeedLB：与 hDist / hNeed **同构但只用 distLB**。
   * 引导项可以用放大距离，证明项只能用可采纳距离 —— 两套必须分开算，
   * 否则"世界4 下界 66 / 实际解 51"这类自相矛盾的数据会一直出现。 */
  let hDistLB = 0, hNeedLB = 0;
  /* hBoxLB 惰性：原始材料挂在这里，由 hBoxLBOf(a) 按需计算（见下方说明） */
  let lbMat = null;
  for(const t of targets){
    const list = ent[t.color];
    if(list && list.length){
      let best = 1e9, bestLB = 1e9;
      for(const p of list){ best = Math.min(best, dist(p, t)); bestLB = Math.min(bestLB, distLB(p, t)); }
      if(best > hDist) hDist = best;
      if(bestLB > hDistLB) hDistLB = bestLB;
      if(best < 1e9) sumDist += best;
    } else {
      const bl = beans[t.color];
      if(bl && bl.length){
        let best = 1e9, bestLB = 1e9;
        for(const p of bl){
          best = Math.min(best, dist(s.head, p) + dist(p, t));
          bestLB = Math.min(bestLB, distLB(s.head, p) + distLB(p, t));
        }
        if(best < 1e9){ sumDist += best; if(best > hDist) hDist = best; }
        if(bestLB < 1e9 && bestLB > hDistLB) hDistLB = bestLB;
      }
    }
  }
  /* 可采纳下界：某色未满足目标数 > 现有该色实体数时，必须再吃 need 个该色豆；
     走到第 need 近的该色豆至少需要那么远。 */
  const unmetByColor = {};
  for(const t of targets) unmetByColor[t.color] = (unmetByColor[t.color]||0)+1;
  /* surplus：某色实体已经超出该色剩余目标数 —— 说明之前白吃了这种颜色的豆。
   *
   * needByColor / totalTargets 只跟**地形**有关，目标格整局都不会变，
   * 旧代码却在每次 analyze 里再全盘扫一遍房间来找它们 —— 等于每算一个状态
   * 都要多做一次 256 格的扫描（世界4 四间 8x8）。缓存到 ctx 上，
   * 世界4 单次 analyze 直接省掉近一半时间。 */
  let needByColor, totalTargets;
  if(ctx._needByColor){
    needByColor = ctx._needByColor; totalTargets = ctx._totalTargets;
  } else {
    needByColor = {}; totalTargets = 0;
    for(const rid of ctx.order){
      const r = ctx.byId[rid];
      for(let y=0;y<r.h;y++){
        const rowT = r.terr[y];
        for(let x=0;x<r.w;x++){
          const t = rowT[x];
          if(t && t.t === 'target'){ needByColor[t.color] = (needByColor[t.color]||0)+1; totalTargets++; }
        }
      }
    }
    ctx._needByColor = needByColor; ctx._totalTargets = totalTargets;
  }
  /* surplus：某色实体已经超出该色剩余目标数。
   *
   * ⚠ 但"超出"不等于"浪费"：身体节在规则上就是**可以卸下来当箱子的原料**
   *   （推自己的第 k 节 → 第 k 节变箱、其后各节变箱、身体截断）。
   *   所以"目标还差 1 个、手里有 3 节该色身体"完全不是浪费，而是备料。
   *
   *   实测世界5 就是被这一点坑死的：正确解在第 49/62/73/78 步依次吃豆
   *   把身体喂到 3 节（绿绿白），期间 unmet 一步没降、箱子一个没动，
   *   而 surplus 从 0 涨到 3、每涨 1 就被罚一次 —— 也就是说
   *   **它每做一个必需的准备动作，分数就变差一点**，
   *   然后在第 62 层被 beam 整片剪掉（实测所有参数都恰好停在第 62 层）。
   *
   *   这里把"身体节提供的 surplus"从惩罚里摘出去：
   *   只惩罚真正多余的东西（多出来的箱子 / 豆子 —— 反过来要搬走占地方）。
   *   判据全部来自机制，不含关卡身份：身体的每一节都可卸成箱，
   *   所以它能覆盖的同色目标数上限就是它的节数。 */
  let surplus = 0;
  {
    /* 先数出每个颜色有多少 surplus 是"身体节"提供的。
     * 身体节颜色只在 s.bodyColors 里，且 order 靠前的是靠头的那节。 */
    const bodyByColor = {};
    for(const c of s.bodyColors) bodyByColor[c] = (bodyByColor[c] || 0) + 1;
    for(const sh of s.shadows){
      if(sh.dead) continue;
      for(const c of sh.bodyColors) bodyByColor[c] = (bodyByColor[c] || 0) + 1;
    }
    for(const c in ent){
      const over = ent[c].length - (needByColor[c] || 0);
      if(over <= 0) continue;
      /* 身体节能抵扣多少个 "over"：它本身就是 ent 的一部分，
       * 所以最多抵扣 min(over, 该色身体节数)。 */
      const bodyCan = Math.min(over, bodyByColor[c] || 0);
      surplus += over - bodyCan;
    }
  }
  let hNeed = 0;
  for(const c in unmetByColor){
    const have = (ent[c]||[]).length;
    const need = unmetByColor[c] - have;
    if(need <= 0) continue;
    const bl = beans[c];
    if(!bl || bl.length < need) continue;
    const ds = [], dsLB = [];
    for(const p of bl){ ds.push(dist(s.head, p)); dsLB.push(distLB(s.head, p)); }
    ds.sort((x,y)=>x-y); dsLB.sort((x,y)=>x-y);
    if(ds[need-1] > hNeed) hNeed = ds[need-1];
    if(dsLB[need-1] > hNeedLB) hNeedLB = dsLB[need-1];
  }
  /* ---- hBox：引导口径 vs 证明口径 ----
   *
   * 【引导口径 hBox】**保持原样**：每只箱子取"最近同色目标"距离，再取最大值。
   *   它确实不是下界（多出来的箱子不用动），但它是个**好用的引导项** ——
   *   41 关全量跑下来全靠它把箱子往目标方向带。一旦改成"第 k 小"，
   *   beam 的打分曲线就全变了，会让所有关卡解长度漂移。
   *   → 这个数只允许进 heurFrom（beam / wastar），不许进任何"证明"。
   *
   * 【证明口径 hBoxLB】全新加的，口径必须严格可采纳：
   *   · 每种颜色算出「必须动用箱子」的目标数：
   *       spare = 未满足目标数 − 该色非箱实体数（头/身体节/影子）
   *     目标是能被非箱实体就地填上的（绵延·第9关第 75 步就是身体节
   *     贴边、一步通关，远处那只蓝箱根本不用动），所以先把它扣掉。
   *   · 从 spare 只箱子必须到位的角度看：把「箱→目标」的最近距离排序，
   *     第 spare 小的那个值 ≤ 真实剩余步数。
   *   · 距离只用 distLB（曼哈顿 / 1+曼哈顿），绝不用带 +8 跳、+60 的 dist。
   *
   * 绵延·第9关 的教训：76 步真最优解在第 75 步时旧 hBox 报 8（实际剩 1 步），
   * heurFrom 不可采纳 ⇒ astarBounded 把 76 步那条路整片剪掉，然后宣布
   * "证明 80 步最优"。这就是报告里"已证明最优"从 29 掉到 28 的真正原因。 */
  {
    const byColor = {};
    for(const b of boxes) (byColor[b.color] || (byColor[b.color] = [])).push(b);
    /* ① 引导口径：完全沿用旧写法，保证 41 关的搜索轨迹不漂 */
    for(const b of boxes){
      let best = 1e9;
      for(const t of targets){
        if(t.color !== b.color) continue;
        best = Math.min(best, dist(b, t));
      }
      if(best < 1e9 && best > hBox) hBox = best;
    }
    /* ② 证明口径：**惰性求值**。
     *   它是 O(未满足目标 × 该色箱数) 的双重循环，而 analyze 是 beam 每展开
     *   一个节点的热点（实测 45~86µs/次，全量跑下来几十万次）。真正需要它的
     *   只有 A* / 有界 A* / lowerBound —— 也就是"要出最优证明"的那几条路径。
     *   所以记下原始材料，用的时候才算，beam 完全不受影响。
     *
     *   ⚠ 这里**不能**用 `()=>{...}` 闭包挂到返回值上：每个状态都要新建一个
     *     闭包对象，V8 分配压力 + hidden class 抖动，实测让世界2 的 A* 从
     *     7 秒涨到 17.6 秒。改成"把材料存进 result 对象 + 独立函数按需算"。 */
    lbMat = { byColor, ent, unmetByColor, targets, distLB };
  }

  /* 身体节当箱料（引导项，非可采纳）。
   *
   * 机制依据（engine 里已经实现，不是我加的假设）：
   *   `checkBodyBreakOnRoomDisconnect()` / 推自己第 k 节，都会让第 k 节及其后各节
   *   **就地变成同色箱子落地**。也就是说身体节在规则上就是"已经拿在手里的成品料"，
   *   只是还没落到格子上。
   *
   * 为什么必须单独记一项：hBox / hPush 只遍历 `boxes`（场上真实对象），
   * 而 `ent` 是含身体节的。同一份 analyze 里出现两种口径，
   * 后果是"身体节已经贴在目标旁边"的状态被当成"该色箱子还在别的房间、要搬 12 格"。
   * 实测世界5 第 193 步：唯一剩下的 unmet 是 green@at0a(1,3)，
   * 而两个绿身体节就在 at0a(0,3)/(1,3) 旁边、再走一步卸身就赢，
   * hBox 却报 12 —— beam 因此认为这条路没希望，永远停在 bestUnmet=1。
   *
   * 口径：对每个未满足目标，取「该色身体节 → 目标」的推箱式距离
   * （身体节→目标 + 0.5*头→身体节，和 hPush 同构）。
   * **必须允许跨房间**：身体节带货过门恰恰是世界5 后半段的主线 ——
   * 第 189 步起 doorGoods 归零（锚点的货已送完），唯一剩下的绿目标在 at0a，
   * 而两个绿身体节还留在 90z5，必须跨房搬过去。原来只取同房间，
   * 于是这条最关键的路 hBody 恒为 0，等于没起作用。
   * 跨房距离直接用 dist()（已含 +8/拓扑跳 与 60 的不可达惩罚），
   * 和 hBox 完全同口径，两者才能互相比较。
   * 默认不参与打分（wBody=0），由调用方按形态决定是否启用。 */
  let hBody = 0;
  {
    const bodyPts = {};
    for(let k=1;k<=s.bodyColors.length;k++){
      const p = E.getBodyPos(s,k);
      if(p) (bodyPts[s.bodyColors[k-1]] || (bodyPts[s.bodyColors[k-1]] = [])).push(p);
    }
    for(const sh of s.shadows){
      if(sh.dead || !sh.head) continue;
      for(let k=1;k<=sh.bodyColors.length;k++){
        const idx = sh.path.length-1-k;
        if(idx < 0) continue;
        (bodyPts[sh.bodyColors[k-1]] || (bodyPts[sh.bodyColors[k-1]] = [])).push(sh.path[idx]);
      }
    }
    const headPos = { roomId:s.head.roomId, x:s.head.x, y:s.head.y };
    for(const t of targets){
      const list = bodyPts[t.color];
      if(!list || !list.length) continue;
      let best = 1e9;
      for(const p of list){
        const d = dist(p, t) + 0.5 * dist(headPos, p);
        if(d < best) best = d;
      }
      if(best < 1e9 && best > hBody) hBody = best;
    }
  }

  /* 推箱式代价（引导项，非可采纳）：
     只算"箱子离目标多远"会把搜索带偏 —— 箱子再近，头没绕到它后面也推不动。
     世界箱关卡尤其致命：世界箱本身就是蓝色的，开局就贴着目标区，
     hDist/hBox 于是显示"只差几步"，beam 前沿被一堆"箱子近但推不到"的状态占满，
     实测世界3 就卡在 bestUnmet=1 上再也下不去。
     所以对"靠箱子填目标"的颜色，用「箱子→目标 + 头→箱子」的推箱代价。 */
  let hPush = 0;
  {
    /* 按颜色分桶 + 预存「头到箱子」的距离：
     * 旧写法对每个目标都遍历全部箱子，还在 (目标, 箱子) 双重循环里重复算
     * dist(head,b) —— 世界4 是 11 目标 × 10 箱子 = 110 次，其中头距离其实
     * 只跟箱子有关，算 10 次就够。
     * 注意：**不能**把距离挂到箱子对象上（b._dh = ...）。那样每个箱子对象
     * 都会多出一个临时属性，V8 的 hidden class 抖动，后续 dist() 反而更慢。
     * 用并行数组按下标存。 */
    const headPos = { roomId:s.head.roomId, x:s.head.x, y:s.head.y };
    const byColor = {};
    const dh = new Array(boxes.length);
    for(let i=0;i<boxes.length;i++){
      const b = boxes[i];
      dh[i] = dist(headPos, b);
      (byColor[b.color] || (byColor[b.color] = [])).push(i);
    }
    for(const t of targets){
      const idxs = byColor[t.color];
      if(!idxs || !idxs.length) continue;
      let best = 1e9;
      for(let k=0;k<idxs.length;k++){
        const i = idxs[k];
        const d = dist(boxes[i], t) + 0.5 * dh[i];
        if(d < best) best = d;
      }
      if(best < 1e9 && best > hPush) hPush = best;
    }
  }

  /* 供给必死剪枝（可证明）：
     某色的「现有实体 + 还没吃的同色豆」已经不足以填满该色目标，
     则这个状态无论如何都赢不了 —— 直接判死，不必再搜。
     传送门双面桥接允许 1 个实体满足 2 个同色目标，用 ctx.portalSlack 抵扣。

     ⚠ 颜料瓶（paintbottle）会打破这条"守恒"：把一只箱子推到瓶子格，
       那只箱子就地变成瓶子的颜色 —— 等于凭空给该色 +1 个实体（箱子本身
       只是换了色，总数不变，但对**该色**而言是净增）。
       所以场上只要还剩颜料瓶，"供给不足"就**不能**再当必死判据用，
       否则会把明明能靠染色做出来的关卡误判成无解。
       这里用 hasBottle 兜底：有瓶子就不做这个剪枝。等司文设计完瓶子关卡、
       我们再按"染色可达性"做更精细的版本。 */
  const slack = ctx.portalSlack || {};
  let supplyShort = false, shortColor = null;
  if(!hasBottle){
    for(const c in needByColor){
      const eff = needByColor[c] - (slack[c] || 0);
      const can = (ent[c] ? ent[c].length : 0) + (beans[c] ? beans[c].length : 0);
      if(eff > can){ supplyShort = true; shortColor = c; break; }
    }
  }

  /* 引导项（非可采纳，只给 guided / beam 用）：
     未满足目标最终都必须被"处理"（走过去放身体、或把箱子推上去），
     所以从头部出发把它们串成一趟巡游，长度就是一个很强的"还得跑多远"。
     注意：这是引导，不是下界 —— A* 绝不能用它，否则会漏最优解。 */
  let hTour = 0;
  if(targets.length){
    /* CAP 从 10 降到 6：hTour 是 O(CAP²) 的两两距离，目标多的关卡
       （世界4 有 11 个目标）光这一项就要算上百次距离，而它本身只是个
       "还得跑多远"的粗略引导，取最近的 6 个足够。 */
    const CAP = fast ? 6 : 10;
    const pts = [{ roomId:s.head.roomId, x:s.head.x, y:s.head.y }];
    if(targets.length <= CAP) pts.push(...targets);
    else {
      const sorted = targets.slice().sort((p,q)=>
        dist(s.head,p) - dist(s.head,q));
      pts.push(...sorted.slice(0, CAP));
    }
    const used = new Array(pts.length).fill(false);
    used[0] = true;
    let cur = 0;
    for(let it=1; it<pts.length; it++){
      let bi = -1, bd = 1e9;
      for(let j=1;j<pts.length;j++){
        if(used[j]) continue;
        const d = dist(pts[cur], pts[j]);
        if(d < bd){ bd = d; bi = j; }
      }
      if(bi < 0) break;
      used[bi] = true; hTour += bd; cur = bi;
    }
  }

  /* 困死计数（引导项，非可采纳）—— 世界箱关卡专属。
   *
   * 场景（实测世界4）：某色的箱子被推进了一个"本房间没有该色目标、而且这个房间
   * 已经跟所有有该色目标的房间断开"的地方，它就再也出不去了。
   * 但 unmet 只看目标格，这种箱子只要还没被搬到位，unmet 就和"放在正确位置"一样，
   * 于是搜索完全分不清好状态和坏状态 —— 实测 beam 会把 C 房间的白箱留在原地，
   * 一路把别的 10 个目标全部做完，最后卡在 bestUnmet=1 上再也收不了尾。
   *
   * 这里对"箱子所在的房间，既没有同色目标、又走不到任何有同色目标的房间"计数。
   * 它和 disc（目标房间到不了）互补：disc 管"目标进不去"，strand 管"货物出不来"。
   */
  /* 房间跳数只算一次：strand 和 disc 共用同一份拓扑（见 roomHopsArr 注释）。 */
  let hopIdx = null, hopArr = null;
  if(fast && wbs && targets.length){
    const hr = roomHopsArr(ctx, s, wbs);
    hopIdx = hr.idx; hopArr = hr.hops;
  }

  let strand = 0;
  if(hopArr){
    const tRooms = {};              // color -> [roomId...]
    for(const t of targets) (tRooms[t.color] || (tRooms[t.color]=[])).push(t.roomId);
    if(Object.keys(tRooms).length){
      const reachable = (rid)=>{ const i = hopIdx[rid]; return i !== undefined && hopArr[i] >= 0; };
      for(const b of boxes){
        const tr = tRooms[b.color];
        if(!tr || !tr.length) continue;              // 该色已经没有目标了，不算困死
        if(tr.indexOf(b.roomId) >= 0) continue;      // 就在有目标的房间里
        let ok = false;
        for(const r2 of tr){ if(reachable(r2) && reachable(b.roomId)){ ok = true; break; } }
        if(!ok) strand += 1;
      }
    }
  }

  /* 紧供给归位计数（引导项，非可采纳）：
     某色「实体数 + 未吃豆数 == 目标数」时，所有实体最后都必须躺在同色目标上。
     于是"还没归位的件数" = 该色没落在同色目标上的实体数 + 还没吃的该色豆数。
     这个数直接告诉搜索"还差几件要搬"，比单纯的未满足目标数更细。 */
  let tightWaste = 0;
  for(const c in needByColor){
    const total = (ent[c] ? ent[c].length : 0) + (beans[c] ? beans[c].length : 0);
    if(total !== needByColor[c]) continue;      // 只看刚好卡死的颜色
    let placed = 0;
    for(const p of (ent[c] || [])){
      if(targetColorAt(ctx, p) === c) placed++;
    }
    tightWaste += (needByColor[c] - placed);
  }

  /* 准备度（引导项，非可采纳）：
     长解关卡的解法往往是「先花几十步做准备」——吃豆把身体喂成目标需要的颜色、
     再把身体节"卸"成箱子推过去。这段时间里 unmet 一动不动、距离项也不降，
     而深度惩罚一直在涨，于是真解的打分单调上升，beam 每层都把它排在最后剪掉。
     实测世界3：真解 f 从 33 一路涨到 97（前 100 步 unmet 始终是 2），
     再宽的 beam 也留不住它 —— 这就是「60 秒 bestUnmet 卡在 1」的根因。
     这里把"目标需要的颜色已经有多少在手（身体节 / 箱子）"单独计一项，
     准备动作才会被视为有进展。 */
  let prep = 0;
  for(const c in unmetByColor){
    const needN = unmetByColor[c];
    const haveN = (ent[c] || []).length;
    const beanN = (beans[c] || []).length;
    prep += Math.min(haveN, needN) * 3;                        // 成品在手
    prep += Math.min(beanN, Math.max(0, needN - haveN)) * 0.5;  // 原料还在场上
  }

  /* 断连惩罚（引导项）：目标所在房间现在到不了，或者同色实体跟目标不在同一
     连通域 —— 说明必须先"开通道"（挪世界箱）。这一项给搜索一个明确的方向：
     先把房间连起来，再去搬东西。 */
  let disc = 0;
  let topoSig = '';
  if(hopArr){
    /* 拓扑签名：哪些房间此刻可达（按房间顺序拼成位串）。
     * 它是 beam 分组键里最该有的一项 —— 世界箱关卡里"B 房间还连不连得上"
     * 决定了后面还能不能完成任务，但同一个 unmet 数下，连通的与断开的状态
     * 会挤在同一个分组里互相淘汰，结果 beam 把 333 个"B 已断开"的状态留下，
     * 唯一那个"B 还连着"的正确分支被挤掉。
     * （注：分组键实测不能直接用 topoSig，会把 beam 切碎 —— 见 solveBeam 注释。） */
    topoSig = ctx.order.map(rid=>{
      const i = hopIdx[rid];
      return (i === undefined || hopArr[i] < 0) ? 'x' : String(hopArr[i] % 10);
    }).join('');
    /* 目标房间不可达时，惩罚不再是平值 40，而是「门还要搬多远」：
     * 用 anchorConnCosts 算出"把一串连接件摆成相邻的链、连到该房间"至少还要
     * 推几格（世界箱机制的直接推论，见该函数注释）。
     *
     * 保留 20 的基数：不可达和可达之间必须是一个台阶，不能因为"差一格"就
     * 和"已经连通"等价 —— 早先试过纯梯度（cost 为 0 时惩罚也归 0），
     * 结果 beam 心安理得地停在断连状态，bestUnmet 从 1 退化到 4。
     * 台阶之上再叠梯度：cost 0~8 格对应 20~40 分，正好覆盖"搬开一两个连接件"
     * 这个动作尺度，搜索才有"往连通方向挪"的方向感。 */
    const ac = anchorConnCosts(ctx, s, wbs);
    for(const t of targets){
      const ti = hopIdx[t.roomId];
      const th = (ti === undefined || hopArr[ti] < 0) ? Infinity : hopArr[ti];
      let bestHops = Infinity;
      for(const p of (ent[t.color] || [])){
        const pi = hopIdx[p.roomId];
        const ph = (pi === undefined || hopArr[pi] < 0) ? Infinity : hopArr[pi];
        if(ph < bestHops) bestHops = ph;
      }
      if(th === Infinity){
        const c = (ac && ti !== undefined) ? _ACO[ti] : 999;
        disc += (c >= 999) ? 40 : Math.min(40, 20 + 2.5 * c);
      }
      else if(bestHops === Infinity) disc += 24;            // 同色实体全在别的连通域
      else if(bestHops > th + 1) disc += 8 * (bestHops - th - 1);
    }
  }

  /* 「门即货」（door-goods）—— 世界箱机制推出来的一个结构性事实。
   *
   * 机制：房间 X 与 Y 相邻 ⇔ 两者的世界箱**冻结坐标**曼哈顿距离为 1。
   * 所以世界箱天生就是"门"。如果一个世界箱的颜色，恰好又是某个**只有它是入口**
   * 的房间里目标的颜色，那么这只箱子同时承担两个互相冲突的身份：
   *     · 门：必须放在某条邻接链上，才能进那个房间；
   *     · 货：必须被推进那个房间、压在目标上。
   * 要满足后者，就必须先把门拆掉（离开邻接链），于是那一刻**必然断开连接**，
   * 这个房间的所有目标都会短暂变成"进不去"。
   *
   * 这不是世界5 独有的：任何"锚点在起始房间 + 目标房间只能靠锚点进入"的关卡都有。
   * 而旧打分对这件事的反应是错的 —— 断连立刻让 disc +20、
   * 跨房间距离回落成 "60 + 曼哈顿"，hDist 从 13 跳到 62，
   * 真解那一步（世界5 第 24 步）于是被打成全场最差。
   *
   * 这里只做**记账**，不改任何距离：把"这只世界箱还得被推去当货、推几格"单独算出来，
   * 让调用方决定怎么用（solveBeam 里作为一个正向引导项，见 wDoorGoods）。
   * 判据全部来自机制，不含关卡身份：
   *   · 该世界箱的颜色里有目标
   *   · 该世界箱的 home 房间之外，还有别的房间有同色目标（即它确实要去送货）
   *   · 它当前压在同色目标上时不算（已经履行了货的职责）
   */
  let doorGoods = 0;
  if(fast && wbs && wbs.length){
    const tRoomsByColor = {};
    for(const t of targets) (tRoomsByColor[t.color] || (tRoomsByColor[t.color] = [])).push(t.roomId);
    for(const w of wbs){
      const col = w.color;
      const tr = tRoomsByColor[col];
      if(!tr || !tr.length) continue;                     // 该色已无目标，不用送货
      /* 它自己所在的房间有该色目标时，先看是不是已经压上了（那就不算欠货） */
      const o = (s.rooms[w.rid] && s.rooms[w.rid].objs[w.y] && s.rooms[w.rid].objs[w.y][w.x]) || null;
      const tHere = (s.rooms[w.rid] && s.rooms[w.rid].terr[w.y] && s.rooms[w.rid].terr[w.y][w.x]) || null;
      if(o && tHere && tHere.t === 'target' && tHere.color === col) continue;
      /* 还得推几格：到最近一个"有同色目标、且它不是当前房间"的目标 */
      let best = 1e9;
      for(const t of targets){
        if(t.color !== col) continue;
        if(t.roomId === w.rid && t.x === w.x && t.y === w.y) continue;
        const d = dist(w, t);
        if(d < best) best = d;
      }
      if(best < 1e9) doorGoods += best;
    }
  }

  const out = { off, ent, beans, targets, boxes, bottles, unmetByColor, surplus, tightWaste, prep, disc, stuck, strand, topoSig,
           doorGoods,
           unmet:targets.length, totalTargets, hDist, hBox, hPush, hBody, hNeed, sumDist, hTour,
           hDistLB, hNeedLB,
           distLB,
           supplyShort, shortColor };
  /* 证明口径的箱子项按需算：hBoxLBOf(a) 见下方独立函数。 */
  out._lbMat = lbMat;
  out._lbCache = null;
  return out;
}

/* 某个格子是不是目标、是什么颜色（静态，缓存到 ctx 上） */
function targetColorAt(ctx, p){
  if(!p) return null;
  if(!ctx._tc){
    const m = new Map();
    for(const rid of ctx.order){
      const r = ctx.byId[rid];
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const t = r.terr[y][x];
        if(t && t.t === 'target') m.set(rid + ':' + x + ',' + y, t.color);
      }
    }
    ctx._tc = m;
  }
  return ctx._tc.get(p.roomId + ':' + p.x + ',' + p.y) || null;
}

function heuristic(s){
  return heurFrom(analyze(s));
}

/* 【引导启发】beam / wastar 用。允许含放大项（+8×跳数、+60 不可达、0.5×头距），
   因为这些项让搜索有方向感 —— 它们高估也无所谓，只影响"往哪走"，
   不影响正确性。 */
function heurFrom(a){
  return Math.max(a.unmet, a.hDist, a.hBox, a.hNeed);
}

/* ---- 证明口径的箱子下界：hBoxLBOf(a) ----
 *
 * 为什么单独成函数、而不是在 analyze 里直接算：
 *   analyze 是 beam 每展开一个节点都要调的热点（实测 45~86µs，全量几十万次），
 *   而这个值只有"要出最优证明"的路径（A* proof / 有界 A* / lowerBound）才用。
 *   在 analyze 里无条件算，会让所有 beam 白付 O(目标×箱) 的代价。
 *
 * 口径（严格可采纳）：
 *   ① 该色目标可能由**非箱实体就地填上**（蛇头 / 身体节 / 影子）——
 *      绵延·第9关第 75 步就是蓝身体节贴着蓝目标，一步通关，远处那只蓝箱
 *      一步都不用动。所以先扣掉非箱实体能覆盖的数量。
 *   ② 剩下 spare 个目标必须靠该色箱子推到 ⇒ 把「箱→目标」最近距离排序，
 *      第 spare 小的那个值 ≤ 真实剩余步数（每推一步最多缩短 1）。
 *   ③ 距离只用 distLB（曼哈顿 / 1+曼哈顿），绝不用带 +8 跳、+60 的 dist。
 */
function hBoxLBOf(a){
  if(a._lbCache != null) return a._lbCache;
  const m = a._lbMat;
  if(!m){ a._lbCache = 0; return 0; }
  const { byColor, ent, unmetByColor, targets, distLB } = m;
  const nonBox = {};
  for(const c in ent){
    const n = ent[c].length - ((byColor[c] || []).length);
    if(n > 0) nonBox[c] = n;
  }
  let out = 0;
  for(const c in unmetByColor){
    const list = byColor[c];
    if(!list || !list.length) continue;
    const spare = unmetByColor[c] - (nonBox[c] || 0);
    const needBoxes = Math.min(spare, list.length);
    if(needBoxes <= 0) continue;
    const pair = [];
    for(const t of targets){
      if(t.color !== c) continue;
      let best = 1e9;
      for(const b of list){ const d = distLB(b, t); if(d < best) best = d; }
      if(best < 1e9) pair.push(best);
    }
    if(pair.length < needBoxes) continue;
    pair.sort((x,y)=>x-y);
    if(pair[needBoxes-1] > out) out = pair[needBoxes-1];
  }
  a._lbCache = out;
  return out;
}

/* 【证明启发】A*（proof 模式）与有界 A* 用。**只准用可采纳项**。
 *
 * 为什么必须分开：A* 的正确性建立在 h 可采纳上，而 heurFrom 里
 * hDist/hBox/hNeed 用的 dist() 都带放大项。实测后果：
 *   · 世界·第4关 lowerBound=66，而解是 51 步（下界 > 答案，不可能）；
 *   · 绵延·第9关 76 步真最优被剪掉，最后错报 80 步"最优"。
 *
 * ⚠ 这里**不能**放 unmet（未满足目标数）。直觉上"一个目标至少一步"成立，
 *   但蛇头带着身体整体平移时，一步可以同时让几个身体节一起落到目标上；
 *   实测绵延·第9关第 75 步 unmet=2 而真的只差 1 步。所以 unmet 只能当
 *   引导项，不能充当可采纳下界。
 *
 * 保留的三项都只用「曼哈顿 / 1+曼哈顿」口径（distLB），每走一步最多缩短 1，
 * 因此是合法下界。代价是启发更松、A* 展开更多 —— 这是应该付的：
 * 用不可采纳的启发换速度，换来的"最优"就是假的。 */
function heurProof(a){
  return Math.max(a.hDistLB || 0, hBoxLBOf(a), a.hNeedLB || 0);
}
function heuristicProof(s){
  return heurProof(analyze(s));
}

/* =========================================================================
 * 颜色供给证书（可证明的不可解判定）
 *
 * 依据（全部来自 index2.html 的规则，不含任何关卡特判）：
 *   · 头 = white；身体第 k 节颜色 = bodyColors[k-1]
 *   · 影子蛇头 = black；影子身体颜色 = 它吃到的豆色
 *   · 箱子 / 世界箱 / 传送门覆盖箱 = 自身 color
 *   · 吃豆 +1 身体节；推自己身体 k：第 k 节变箱、其后各节变箱、身体截断到 k-1
 *   · 裂纹塌陷：k>minK 变箱，身体截断到 minK-1（第 minK 节掉下去消失）
 *   · 房间断开断身：breakK 及其后各节变箱，身体截断到 breakK-1
 *   · 炸弹/掉落只会销毁箱子，不会创造
 * 以上每条都只做「搬移」或「销毁」，从不复制。因此对任意颜色 c：
 *   可覆盖目标的数量上限 = 初始该色实体数 + 该色豆数 + 初始该色箱子数
 * 若某色目标数 > 上限，则该关在规则上不可解（这是证明，不是搜索失败）。
 * ========================================================================= */
function supplyCertificate(s, opts){
  const ctx = s.ctx;
  const lite = !!(opts && opts.lite);   // lite：不记坐标账本，给高频复检用
  const need = {}, have = {};
  const slack = ctx.portalSlack || {};
  /* 明细：报告里要能一眼看出"这 5 个白实体是怎么来的"，
     否则用户没法判断是关卡缺陷还是求解器算错 */
  const bd = {};   // color -> {head, body, shadow, beans, boxes, covered}
  const bump = (c, k)=>{
    if(!bd[c]) bd[c] = { head:0, body:0, shadow:0, beans:0, boxes:0, covered:0 };
    bd[c][k]++;
  };
  /* 坐标账本：报告里要能直接指出"哪 6 格是白目标、哪 4 颗是白豆"，
     用户才能回编辑器一眼定位，而不是听一句"缺 1 个白"。 */
  const cellLog = {};  // color -> { targets:[], ents:[] }
  const ridName = {};
  ctx.order.forEach((id,i)=>{ ridName[id] = '房间' + (i+1); });
  const logCell = (c, kind, rid, x, y)=>{
    if(lite) return;
    if(!cellLog[c]) cellLog[c] = { targets:[], ents:[] };
    const s2 = (kind === 'target' ? 'T' : 'E');
    cellLog[c][kind === 'target' ? 'targets' : 'ents'].push((ridName[rid]||rid) + ' ' + x + ',' + y + ':' + s2);
  };
  for(const rid of ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      if(t && t.t === 'target'){ need[t.color] = (need[t.color]||0)+1; logCell(t.color,'target',rid,x,y); }
    }
  }
  have.white = 1; bump('white','head');
  logCell('white','ent',s.head.roomId,s.head.x,s.head.y);
  for(let k=1;k<=s.bodyColors.length;k++){
    const c = s.bodyColors[k-1];
    have[c] = (have[c]||0)+1; bump(c,'body');
    const p = E.getBodyPos(s,k);
    if(p) logCell(c,'ent',p.roomId,p.x,p.y);
  }
  for(const sh of s.shadows){
    if(sh.dead) continue;
    have.black = (have.black||0)+1; bump('black','shadow');
    if(sh.head) logCell('black','ent',sh.head.roomId,sh.head.x,sh.head.y);
    for(const c of sh.bodyColors){ have[c] = (have[c]||0)+1; bump(c,'shadow'); }
  }
  const bottleByColor = {};
  let plainBoxes = 0;
  for(const rid of ctx.order){
    const r = s.rooms[rid];
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(!o) continue;
      if(o.o==='bean'){ have[o.color] = (have[o.color]||0)+1; bump(o.color,'beans'); logCell(o.color,'ent',rid,x,y); }
      else if(o.o==='box'||o.o==='worldbox'){ have[o.color] = (have[o.color]||0)+1; bump(o.color,'boxes'); logCell(o.color,'ent',rid,x,y); }
      else if(o.o==='portal'&&o.coveredBox){ have[o.coveredBox.color] = (have[o.coveredBox.color]||0)+1; bump(o.coveredBox.color,'covered'); logCell(o.coveredBox.color,'ent',rid,x,y); }
      if(o.o==='paintbottle'){ const c = o.color || 'white'; bottleByColor[c] = (bottleByColor[c]||0)+1; }
      else if(o.o==='box') plainBoxes++;   // 世界箱不可染色，只算普通箱
    }
  }
  /* 颜料瓶：把一只箱子推到瓶子格 → 箱子就地变成瓶色。
     对「瓶色」而言等于凭空 +1 个可压目标的实体（箱子本身只是换色）。
     所以本证书不能只看现有实体，还要把瓶色能"染出来"的量算成上限。
     口径取最宽松：每种颜色最多 + min(该色瓶子数, 场上可染箱子数) ——
     一只瓶子只能用一次、一只箱子只能被染一次，两者取小才是真上限。
     这个证书只用来「证明无解」，越宽松越安全（宽松都不够 ⇒ 一定无解）。
     统计顺便放在上面同一趟扫描里：impossible() 是每个状态都要调的，不能多跑一遍。 */
  const deficits = [];
  for(const c in need){
    const eff = need[c] - (slack[c] || 0);   // 传送门双面桥接可省 1 个
    /* 该色瓶子能染出的额外实体上限（世界箱不参与：它的颜色是拓扑锚点，不可染） */
    const dyeCap = Math.min(bottleByColor[c] || 0, plainBoxes);
    const supplyCap = (have[c] || 0) + dyeCap;
    if(eff > supplyCap){
      if(!bd[c]) bd[c] = { head:0, body:0, shadow:0, beans:0, boxes:0, covered:0, dye:0 };
      bd[c].dye = dyeCap;
      deficits.push({ color:c, need:eff, raw:need[c], slack:slack[c]||0, supply:supplyCap,
                      dyeCap, breakdown:bd[c]||null, cells:cellLog[c]||null });
    }
  }
  return { ok:deficits.length === 0, deficits, need, have, slack, breakdown:bd, cells:cellLog };
}

function impossible(s){ return !supplyCertificate(s, { lite:true }).ok; }

/* 可证明下界（用于标注“离最优还差多少”） */
function lowerBound(ctx, s){
  s = s || E.initialState(ctx);
  const a = analyze(s);
  if(!a.targets.length) return 0;
  let hBean = 0;
  for(const t of a.targets){
    if(a.ent[t.color] && a.ent[t.color].length) continue;
    const bl = a.beans[t.color];
    if(!bl || !bl.length) continue;
    let best = 1e9;
    for(const p of bl) best = Math.min(best, cellDist(ctx,a.off,s.head,p) + cellDist(ctx,a.off,p,t));
    hBean = Math.max(hBean, best);
  }
  // 必须由身体经过的目标 → 生成树下界
  const visit = a.targets.filter(t=>{
    if(t.color === 'white') return false;
    if(t.color === 'black' && s.shadows.length) return false;
    return true;
  });
  let mst = 0;
  // 某色的豆必须全部吃光时，这些豆也必须被走到 → 一并进生成树
  const forcedBeans = [];
  for(const c in a.unmetByColor){
    const have = (a.ent[c]||[]).length;
    const need = a.unmetByColor[c] - have;
    const bl = a.beans[c] || [];
    if(need > 0 && need >= bl.length) forcedBeans.push(...bl);
  }
  const nodes = [s.head].concat(visit, forcedBeans);
  if(nodes.length > 1){
    const inTree = new Array(nodes.length).fill(false);
    const best = new Array(nodes.length).fill(1e9);
    best[0] = 0;
    for(let it=0; it<nodes.length; it++){
      let u=-1;
      for(let j=0;j<nodes.length;j++) if(!inTree[j] && (u<0 || best[j]<best[u])) u=j;
      inTree[u]=true; mst += best[u];
      for(let j=0;j<nodes.length;j++) if(!inTree[j]){
        const d = cellDist(ctx,a.off,nodes[u],nodes[j]);
        if(d<best[j]) best[j]=d;
      }
    }
  }
  /* 下界只准用可采纳项。unmet 也不能进：绵延·第9关第 75 步 unmet=2 但只剩 1 步
   * （身体整体平移可以一步覆盖多个目标）。同样不能用 a.hDist / a.hBox / a.hNeed，
   * 它们走的是 dist()，世界箱关卡里含「每跨一间 +8」「不可达 +60」两个放大项，
   * 曾出现 `lowerBound=66 而 steps=51` 这种数学上不可能的记录。 */
  return Math.max(a.hDistLB || 0, hBoxLBOf(a), a.hNeedLB || 0, hBean, mst);
}

/* ------------------------------ BFS（严格最优） ------------------------------ */
function solveBFS(ctx, opts){
  opts = opts || {};
  const maxNodes = opts.maxNodes || 150000;
  const maxMs = opts.maxMs || 30000;
  const t0 = Date.now();

  /* WEBSOLVER_PATCH */ const start = ctx.__forcedStart || E.initialState(ctx);
  if(E.isWin(start)) return { status:'solved', steps:0, moves:[], optimal:true, stats:{ nodes:1, edges:0, deadEnds:0, maxDepth:0, solutions:1, branch:0, ms:0, method:'bfs' } };

  const seen = new Map();
  const nodes = [];
  const k0 = E.stateKey(start);
  seen.set(k0, 0);
  nodes.push({ state:start, parent:-1, move:null, depth:0, ways:1 });

  let head = 0, edges = 0, deadEnds = 0, maxDepth = 0;
  let goalSteps = -1, goalWays = 0, goalNode = -1, goalMove = null, limitHit = null;

  while(head < nodes.length){
    if(nodes.length > maxNodes){ limitHit = 'nodes'; break; }
    if((head & 1023) === 0 && Date.now() - t0 > maxMs){ limitHit = 'time'; break; }

    const cur = nodes[head];
    const idx = head++;
    if(cur.depth > maxDepth) maxDepth = cur.depth;

    let succ = 0;
    for(const d of E.DIR_ORDER){
      const r = E.step(cur.state, d);
      if(!r) continue;
      if(r.dead) continue;
      if(r.win){
        succ++;
        if(goalSteps < 0 || cur.depth + 1 < goalSteps){
          goalSteps = cur.depth + 1; goalNode = idx; goalMove = d; goalWays = cur.ways;
        } else if(cur.depth + 1 === goalSteps){
          goalWays = Math.min(1e9, goalWays + cur.ways);
        }
        continue;
      }
      succ++;
      const k = E.stateKey(r.state);
      const ex = seen.get(k);
      if(ex === undefined){
        seen.set(k, nodes.length);
        nodes.push({ state:r.state, parent:idx, move:d, depth:cur.depth+1, ways:cur.ways });
        edges++;
      } else {
        const other = nodes[ex];
        if(other.depth === cur.depth + 1){
          other.ways = Math.min(1e9, other.ways + cur.ways);
        }
        edges++;
      }
    }
    if(succ === 0) deadEnds++;
    if(goalSteps >= 0 && (head >= nodes.length || nodes[head].depth >= goalSteps)) break;
  }

  const stats = {
    nodes: nodes.length, edges, deadEnds, maxDepth,
    solutions: goalSteps >= 0 ? Math.max(1, goalWays) : 0,
    branch: nodes.length ? +(edges / nodes.length).toFixed(2) : 0,
    ms: Date.now() - t0, method:'bfs', limitHit
  };

  if(goalSteps < 0) return { status: limitHit ? 'limit' : 'unsolvable', steps:-1, moves:[], optimal:false, stats };

  const moves = [];
  let n = goalNode;
  while(n >= 0 && nodes[n].parent >= 0){ moves.push(nodes[n].move); n = nodes[n].parent; }
  moves.reverse();
  if(goalMove) moves.push(goalMove);
  return { status:'solved', steps:goalSteps, moves, optimal:true, stats };
}

/* ------------------------------ A* / WA* ------------------------------ */
function astarCore(ctx, opts){
  const w = opts.w || 1;
  const maxNodes = opts.maxNodes || 2000000;
  const maxMs = opts.maxMs || 60000;
  const t0 = Date.now();
  /* 启发口径：`proof` 显式开启时才用可采纳启发（慢但能出真证明）。
   *
   * 这里踩过一个坑：最初把 `w===1` 一律改用 heurProof，结果世界2 的 A*
   * 从 7 秒涨到 20 秒（可采纳启发更松、展开更多），60 秒预算下直接 limit。
   * 但 A* 在调度里主要是**抢解**，不是出证明 —— 抢解用快速启发完全够。
   *
   * 所以拆成两件事：
   *   · 抢解（默认）：快速启发 heurFrom，解出来标 optimal=false（upper-bound），
   *     真实标注，不再谎称最优；
   *   · 出证明（opts.proof=true）：可采纳启发 heurProof，慢，但结论可信。
   * 只有 astarBounded 那条路径必须证明，它自己调 heuristicProof。 */
  const useProof = !!opts.proof;
  const heur1 = useProof ? heuristicProof : heuristic;
  const heur2 = useProof ? heurProof : heurFrom;

  const start = E.initialState(ctx);
  /* 只有"确实用可采纳启发"时才有资格宣称 optimal。 */
  const canClaimOptimal = useProof;
  if(E.isWin(start)) return { status:'solved', steps:0, moves:[], optimal:canClaimOptimal, proven: canClaimOptimal?'optimal':'upper-bound', stats:{ nodes:1, edges:0, deadEnds:0, maxDepth:0, solutions:1, branch:0, ms:0, method:useProof?'astar-proof':'astar', w } };

  const gScore = new Map(), parent = new Map(), states = new Map();
  const heap = new Heap((a,b)=> a.f !== b.f ? a.f - b.f : b.g - a.g);
  const k0 = E.stateKey(start);
  gScore.set(k0, 0); states.set(k0, start);
  heap.push({ k:k0, g:0, f: w*heur1(start) });

  let expanded = 0, edges = 0, deadEnds = 0, maxDepth = 0, limitHit = null;
  let goalStates = 0;

  while(heap.size){
    const node = heap.pop();
    const cur = gScore.get(node.k);
    if(cur === undefined || node.g > cur) continue;
    const st = states.get(node.k);
    if(!st) continue;

    if(E.isWin(st)){
      const moves = [];
      let k = node.k;
      while(parent.has(k)){ const p = parent.get(k); moves.push(p.move); k = p.pk; }
      moves.reverse();
      return {
        status:'solved', steps:moves.length, moves,
        optimal:canClaimOptimal,
        proven: canClaimOptimal ? 'optimal' : 'upper-bound',
        stats:{ nodes:states.size, edges, deadEnds, maxDepth, solutions:Math.max(1,goalStates),
                branch: states.size ? +(edges/states.size).toFixed(2) : 0,
                ms:Date.now()-t0, method:useProof?'astar-proof':(w===1?'astar':'wastar'), w }
      };
    }
    if(E.isWin(st)) goalStates++;

    expanded++;
    if(node.g > maxDepth) maxDepth = node.g;
    let succ = 0;

    for(const d of E.DIR_ORDER){
      const r = E.step(st, d);
      if(!r || r.dead) continue;
      succ++; edges++;
      const ng = node.g + 1;
      const k = E.stateKey(r.state);
      const old = gScore.get(k);
      if(old !== undefined && old <= ng) continue;
      const a = analyze(r.state);
      if(a.supplyShort) continue;          // 该色供给已断，必死
      gScore.set(k, ng);
      parent.set(k, { pk:node.k, move:d });
      states.set(k, r.state);
      heap.push({ k, g:ng, f: ng + w*heur2(a) });
    }
    if(succ === 0) deadEnds++;
    if((expanded & 511) === 0 && Date.now() - t0 > maxMs){ limitHit = 'time'; break; }
    if(states.size > maxNodes){ limitHit = 'nodes'; break; }
  }

  return {
    status: limitHit ? 'limit' : 'unsolvable', steps:-1, moves:[], optimal:false,
    stats:{ nodes:states.size, edges, deadEnds, maxDepth, solutions:0,
            branch: states.size ? +(edges/states.size).toFixed(2) : 0,
            ms:Date.now()-t0, method:useProof?'astar-proof':(w===1?'astar':'wastar'), w, limitHit }
  };
}

/* ------------------------------ 目标导向搜索 ------------------------------ */
/**
 * f = wUnmet*未满足目标 + hDist + wG*g  （非可采纳，只求好解）
 */
function solveGuided(ctx, opts){
  opts = opts || {};
  const wUnmet = opts.wUnmet || 6;
  const wG = opts.wG == null ? 0.3 : opts.wG;
  const maxNodes = opts.maxNodes || 320000;
  const maxMs = opts.maxMs || 20000;
  const noise = opts.noise || 0;
  const t0 = Date.now();

  /* 热启动：经验库给出的"已经走通的一段"可以直接当起点，
     搜索只需从断点往后找，等于把深度 k 之前的分支全部省掉。 */
  const prefix = opts.prefix || [];
  const start = opts.startState || E.initialState(ctx);
  if(E.isWin(start)){
    return { status:'solved', steps:prefix.length, moves:prefix.slice(), optimal:false,
             stats:{ nodes:1, ms:0, method:prefix.length ? 'guided+hint' : 'guided' } };
  }

  const gScore = new Map();
  const parent = new Map();
  const states = new Map();
  const heap = new Heap((a,b)=> a.f !== b.f ? a.f - b.f : b.g - a.g);
  const k0 = E.stateKey(start);
  gScore.set(k0, 0); states.set(k0, start);
  const wSum = opts.wSum == null ? 0 : opts.wSum;
  const wSurplus = opts.wSurplus == null ? 0 : opts.wSurplus;
  const wTour = opts.wTour == null ? 0.5 : opts.wTour;
  const wBox = opts.wBox == null ? 1 : opts.wBox;
  const wWaste = opts.wWaste == null ? 0 : opts.wWaste;
  const sc = (g,s)=>{
    const a = analyze(s);
    return scoreFrom(a, g);
  };
  const scoreFrom = (a, g)=>{
    return wUnmet*a.unmet + wSurplus*a.surplus + wTour*a.hTour + wWaste*a.tightWaste
           + a.hDist + wBox*a.hBox + wSum*a.sumDist + wG*g
           + (noise ? Math.random()*noise : 0);
  };
  heap.push({ k:k0, g:0, f:sc(0,start) });

  let n = 0, wins = [];
  let minUnmet = Infinity, maxDepth = 0;
  while(heap.size && n < maxNodes){
    const node = heap.pop();
    const curG = gScore.get(node.k);
    if(curG === undefined || node.g > curG) continue;
    const st = states.get(node.k);
    if(!st) continue;
    n++;
    if(node.g > maxDepth) maxDepth = node.g;
    if((n & 15) === 0){
      const um = analyze(st).unmet;
      if(um < minUnmet) minUnmet = um;
    }
    if(E.isWin(st)){
      const tail = [];
      let k = node.k;
      while(parent.has(k)){ const p = parent.get(k); tail.push(p.move); k = p.pk; }
      tail.reverse();
      const moves = prefix.concat(tail);
      wins.push({ steps:moves.length, moves, key:node.k });
      if(wins.length >= 3) break;
    }
    for(const d of E.DIR_ORDER){
      const r = E.step(st, d);
      if(!r || r.dead) continue;
      const k = E.stateKey(r.state);
      const ng = node.g + 1;
      const old = gScore.get(k);
      if(old !== undefined && old <= ng) continue;
      const a = analyze(r.state);
      if(a.supplyShort) continue;          // 该色供给已断，必死
      gScore.set(k, ng);
      states.set(k, r.state);
      parent.set(k, { pk:node.k, move:d });
      heap.push({ k, g:ng, f:scoreFrom(a, ng) });
    }
    if((n & 255) === 0 && Date.now()-t0 > maxMs) break;
    if(states.size > maxNodes) break;
  }
  if(wins.length){
    wins.sort((a,b)=>a.steps-b.steps);
    return {
      status:'solved', steps:wins[0].steps, moves:wins[0].moves, optimal:false,
      stats:{ nodes:states.size, edges:0, deadEnds:0, maxDepth:wins[0].steps,
              solutions:wins.filter(x=>x.steps===wins[0].steps).length,
              bestUnmet:0, deepest:maxDepth,
              branch:0, ms:Date.now()-t0, method:prefix.length ? 'guided+hint' : 'guided' }
    };
  }
  return { status:'limit', steps:-1, moves:[], optimal:false,
           stats:{ nodes:states.size, ms:Date.now()-t0, method:'guided',
                   bestUnmet: minUnmet === Infinity ? null : minUnmet, deepest:maxDepth } };
}

/* ------------------------------ Beam 兜底 ------------------------------ */
function solveBeam(ctx, opts){
  opts = opts || {};
  const width = opts.width || 4000;
  const maxDepth = opts.maxDepth || 260;
  const maxMs = opts.maxMs || 20000;
  const noise = opts.noise || 0;
  const wSurplus = opts.wSurplus == null ? 0 : opts.wSurplus;
  const wUnmet = opts.wUnmet == null ? 8 : opts.wUnmet;
  const wSum = opts.wSum == null ? 0.6 : opts.wSum;
  const depthW = opts.depthW == null ? 0.6 : opts.depthW;
  const wTour = opts.wTour == null ? 0.5 : opts.wTour;
  const wBox = opts.wBox == null ? 1 : opts.wBox;
  /* 推箱代价的权重。默认略低于 wBox：它是"头得跟着箱子走"的提醒，
     不是绝对距离；权重太高会让搜索不敢先绕路做准备动作。
   *
   * 默认值按关卡类型分档：**只有世界箱关卡默认开 0.9**。
   * 这一项当初是为了救世界3 才加的（世界箱本身就是蓝色的、开局贴着目标区，
   * 旧的 hDist/hBox 会显示"只差几步"，beam 前沿被"箱子近但推不到"的状态占满）。
   * 但它对普通关卡是纯扰动：实测开着它，房间2 从 141 步变成 171~177 步、
   * 检查3 从 92 步变成 96 步、对称2 从能解变成 60 秒解不出 ——
   * 步数变长就是难度变高，属于明确要求避免的影响。所以普通关卡默认 0。 */
  const wPush = opts.wPush == null ? (ctx.hasWB ? 0.9 : 0) : opts.wPush;
  const wWaste = opts.wWaste == null ? 0 : opts.wWaste;
  /* 连续推箱的宏动作上限：1 = 关闭（退化成原来的逐格搜索）。 */
  const macroK = opts.macroK == null ? 1 : Math.max(1, opts.macroK);
  /* 断连惩罚的权重：只在世界箱关卡有值，其它关卡 a.disc 恒为 0。 */
  const wDisc = opts.wDisc == null ? 1 : opts.wDisc;
  /* 困死惩罚权重：一个箱子被推进"出不来"的房间，代价要比"少放一个目标"更重，
     否则搜索会宁可选一个 unmet 少但结构已死掉的局面。 */
  const wStrand = opts.wStrand == null ? 12 : opts.wStrand;
  /* 「门即货」欠货量权重。世界5 那种锚点既是唯一入口、又要被推去当货的关卡里，
   * 移动锚点必然短暂拆断连接（disc 上升、跨房间距离回落成 60+），
   * 但这一步其实是**必需的准备动作**。doorGoods 记的是锚点里的货还欠多少格，
   * 它会随准备动作真正下降，把这个方向的正收益补回来。
   * 默认 0（不影响任何现有关卡），只在世界箱通道里按形态启用。 */
  const wDoorGoods = opts.wDoorGoods == null ? 0 : opts.wDoorGoods;
  /* 「备料」奖励权重（负号进 f，即越大越好）。
   *
   * 机制依据：身体节在规则上就是**可卸成箱的成品物料**（推自己的第 k 节 →
   * 该节变箱、其后各节一并变箱）。所以"目标还缺 1 个绿、身体里已经囤了 2 个绿"
   * 不是浪费，而是**已经把料备齐了**，只差最后卸货那一下。
   *
   * 为什么必须在打分里体现：世界5 的正确解在第 29~82 步是纯备料（吃 4 颗豆把
   * 身体喂到 3 节），期间 unmet 一步不降、hDist/hBox/hPush 也都不降 ——
   * 这段时间 f 只会随深度惩罚上升，beam 每层都把它排到最后剪掉。
   * 而 a.prep 恰好就是"目标需要的颜色已经有多少在手"这个量，它在这段时间里
   * **单调上升**，正好提供缺失的梯度。
   *
   * 默认 0（不影响现有关卡）；只在世界箱通道里按形态按需打开。 */
  const wPrep = opts.wPrep == null ? 0 : opts.wPrep;
  /* 「身体节当箱料」权重（负号进 f，即越大越好）。
   *
   * 机制依据：engine 里身体节可以就地变成同色箱子（断门 / 推自己第 k 节）。
   * 所以"该色目标唯一还差的那一格，身体节已经在同房间里"时，真实剩余代价是
   * 几步之内的事，而不是"把该色箱子从别的房间搬过来"。
   *
   * 旧打分只有 hBox/hPush（只看场上箱子对象），于是这种"料已在手"的状态
   * 被判成"该色箱子还在 12 格外"，beam 直接放弃这条路。
   * 实测世界5：第 193~195 步唯一剩下的 unmet 是 at0a 的绿目标，
   * 两个绿身体节就在旁边，而 hBox 报 12 —— bestUnmet 因此永远停在 1。
   *
   * a.hBody 是"该色身体节 → 目标的推箱式距离"，只在**比 hBox 更近**时才有意义，
   * 所以按差值给奖励：hBody 越小越好，且只有当 hBody < hBox 时才生效
   * （否则说明箱子本来就更近，没必要奖励身体节）。
   * 默认 0（不影响现有关卡）；世界箱通道里按形态启用。 */
  const wBody = opts.wBody == null ? 0 : opts.wBody;
  const diverse = !!opts.diverse;
  /* 「箱子配置折叠」：同一层里，如果两个状态的所有箱子/世界箱配置完全相同，
   * 只是蛇头站在不同格（甚至身体长度不同但箱子一样），它们的**未来潜力其实高度重合** ——
   * 箱子没动过，"还得把哪只箱子推到哪"这件事一件都没变，差别只是下一次推箱要先走几步。
   *
   * 实测数据（世界5 第 12 层，width=4000）：
   *   主分组 584 个候选里只有 169 种箱子配置，前 20 名只有 7 种配置 ——
   *   也就是近 70% 的宽度被"同一个箱子摆法 + 蛇头换站位"的重复状态吃掉了。
   *   正确解在这个分组里排第 347（前 333 保留），它被挤出去不是因为分差，
   *   而纯粹是因为前面塞满了同配置的兄弟状态。
   *
   * 折叠规则：同一 (未满足数, 头所在房间, 身体长度) 分组内，
   *   每个箱子配置最多保留 K 个代表（K 由 opts.cfgK 控制，默认关闭）。
   *   代表之间仍然按 f 排序，所以"同配置里最好的那条"一定在内。
   * 这是纯宽度利用率的改进：不改变规则、不引入外部状态、
   * 也不会让任何关卡变简单（折叠只减少重复，不删掉任何不同的箱子摆法）。 */
  const cfgK = opts.cfgK == null ? 0 : Math.max(0, opts.cfgK);

  /* 箱子配置键：只包含"场上对象的摆法"，**不含蛇头/身体位置**。
   * 与 E.stateKey 的区别只在这里 —— 所以它不会被拿去当去重键（那会漏解），
   * 只在同一层内做"宽度折叠"。
   *
   * 为什么不含身体位置：身体位置几乎完全由走过的路径决定，
   * 而"箱子摆法"才是决定后续几十步要干什么的东西。实测世界5 第 12 层
   * 前 20 名里只有 7 种箱子摆法，剩下全是头/身的位移差异。 */
  const cfgKey = cfgK > 0 ? (st)=>{
    const parts = [];
    for(const rid of st.ctx.order){
      const r = st.rooms[rid];
      let list = '';
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const o = r.objs[y][x];
        if(!o) continue;
        list += (y*r.w+x).toString(36) + E.objCode(o);
      }
      parts.push(list);
      let cr = '';
      for(const c of st.ctx.crumbleCells[rid]) cr += (r.terr[c.y][c.x] ? r.terr[c.y][c.x].n : 0);
      parts.push(cr);
    }
    /* 身体长度要算进去：身体节就是"随时可以卸下来的箱子"，
     * 长度不同等于原料库存不同，不能折叠。 */
    parts.push('L' + st.bodyColors.length);
    return parts.join(';');
  } : null;
  /* 死角死锁剪枝：箱子被两面永久墙夹住就再也推不动了，任何这种状态都赢不了。
     判据是**可证明**的（只认静态墙），不会误杀活路。
     *
     但默认**关闭**：实测它对世界箱关卡几乎没有收益（世界4 开/关都是 bestUnmet=4），
     却会改变 beam 里的候选集合，把 房间2 的解从 145 步推到 175 步、检查3 从 86 步
     推到 96 步 —— 步数变长就是难度变高，这是明确要求避免的影响。
     需要时用 opts.deadPrune=true 打开。 */
  const deadPrune = opts.deadPrune === true;
  const t0 = Date.now();
  const CH = { up:'U', down:'D', left:'L', right:'R' };
  const CH2D = { U:'up', D:'down', L:'left', R:'right' };
  const prefix = opts.prefix || [];
  const startState = opts.startState || E.initialState(ctx);

  /* 续跑（resume）：竞争式调度会把同一个 beam 切成好几片，
     如果每片都从第 1 层重建前沿，就白跑前面所有层。
     这里把前沿 / 深度 / 去重集合都挂在调用方给的 resume 对象上，
     下一片接着上次的深度往下走。 */
  const rs = opts.resume || null;
  /* 传进来的 resume 可能只是空对象（第一次调用），每个字段都要有安全兜底，
     否则 seenGlobal 为 undefined，末段 stats 读 .size 会直接抛。 */
  let layer = (rs && rs.layer && rs.layer.length) ? rs.layer : [{ state: startState, path: '' }];
  let depthStart = (rs && rs.depth) ? rs.depth : 1;
  /* 全局去重集合必须封顶：宽 beam × 深 300 会产生数百万条长字符串，直接把堆打爆。
     超过上限后只做"层内去重"，对找解几乎没有损失。 */
  const GLOBAL_CAP = opts.globalCap || 250000;
  const seenGlobal = (rs && rs.seenGlobal) || new Set([E.stateKey(startState)]);
  let minH = (rs && rs.minH != null) ? rs.minH : Infinity;
  let minUnmet = (rs && rs.minUnmet != null) ? rs.minUnmet : Infinity;
  let outOfTime = false;
  /* converged：是不是撞到了 stopXmet 这个「结构性收敛点」才停的。
     这个标记是判断「这关适不适合用两段式」的关键信号：
     收敛快 = 存在天然的前后半段分界，第二阶段有的放矢；
     收敛不了 = 前沿只是被时间砍断，拿它接续纯属浪费预算。 */
  let converged = false;
  let reached = depthStart - 1;   /* 已完整展开的最大层号 */

  for(let depth=depthStart; depth<=maxDepth; depth++){
    if(Date.now() - t0 > maxMs){ outOfTime = true; break; }
    let cand = [];
    const seenLayer = new Set();
    for(const node of layer){
      for(const d of E.DIR_ORDER){
        let cur = node.state;
        let p = node.path;
        /* 宏动作：连续推同一个箱子时，一次生成"推 k 格"的结果。
         * 为什么需要：世界箱关卡的长解里，大量动作是"沿着一条线把箱子连推好几格"，
         * 而 beam 每一层都要按分数剪枝，箱子推到一半的中间状态分数并不好，
         * 很容易在某一层被整片剪掉，导致长距离搬运根本走不完。
         * 把连推折叠成一层，中间状态就不必参与竞争了。
         * 只在"这一步确实推动了箱子"时才继续连推 —— 单纯走路不需要宏动作。 */
        for(let rep = 1; rep <= macroK; rep++){
          const r = E.step(cur, d);
          if(!r || r.dead) break;
          p = p + CH[d];
          if(r.win){
            const tail = p.split('').map(c=>CH2D[c]);
            const moves = prefix.concat(tail);
            return { status:'solved', steps:moves.length, moves, optimal:false,
              stats:{ nodes:seenGlobal.size, edges:0, deadEnds:0, maxDepth:depth, solutions:1, bestUnmet:0, deepest:depth,
                      branch:0, ms:Date.now()-t0, method:'beam' } };
          }
          const k = E.stateKey(r.state);
          if(!(seenGlobal.has(k) || seenLayer.has(k))){
            seenLayer.add(k);
            const a = analyze(r.state);
            if(!a.supplyShort && !(deadPrune && a.stuck)){   // 供给已断 / 箱子进死角，必死
              const h = Math.max(a.unmet, a.hDist, a.hBox, a.hNeed);
              if(h < minH) minH = h;
              if(a.unmet < minUnmet) minUnmet = a.unmet;
              /* 打分必须比"深度 + 未满足数"细：否则同层同分状态太多，等于随机排序 */
              const f = wUnmet*a.unmet + wSurplus*a.surplus + wTour*a.hTour + wWaste*a.tightWaste
                      + a.hDist + wBox*a.hBox + wSum*a.sumDist + p.length * depthW
                      + wPush*a.hPush + wDisc*a.disc + wStrand*a.strand + wDoorGoods*a.doorGoods
                      - wPrep*a.prep - wBody*a.hBody
                      + (noise ? Math.random()*noise : 0);
              /* 分组键：世界箱关卡曾经试过把「身体长度」换成「拓扑签名」，
               * 想让"还连着"的分支不被"已断开"的分支挤掉。实测更差：
               * topoSig 的组合太多，每个组只剩寥寥几条，轮转取样把层数吃光，
               * 60 秒内展开的层数从 206 掉到 148、bestUnmet 从 1 退化到 5。
               * 结论：拓扑多样性靠 f 里的 disc 保证，不要动分组键。 */
              const sig = a.unmet + '|' + r.state.head.roomId + '|' + r.state.bodyColors.length;
              cand.push({ state:r.state, path:p, h, f, sig, unmet:a.unmet, surplus:a.surplus,
                          cfg: cfgKey ? cfgKey(r.state) : null });
            }
          }
          const pushed = r.plan && (r.plan.kind === 'box' || r.plan.kind === 'worldbox');
          if(!pushed) break;
          cur = r.state;
        }
      }
    }
    if(!cand.length) break;
    cand.sort((a,b)=> a.f !== b.f ? a.f - b.f : b.h - a.h);
    /* 箱子配置折叠（opts.cfgK > 0 时启用）：同一分组内，同一个箱子摆法
     * 最多保留 cfgK 个代表。cfgK=1 就是"每个摆法只留最好的那一条"。
     * 这是纯宽度利用率的修正，详见函数开头 cfgK 的注释。 */
    if(cfgK > 0){
      const perCfg = new Map();
      const kept = [];
      for(const c of cand){
        const kk = c.sig + '#' + c.cfg;
        const n = perCfg.get(kk) || 0;
        if(n >= cfgK) continue;
        perCfg.set(kk, n + 1);
        kept.push(c);
      }
      cand = kept;
    }
    if(diverse){
      /* 分组保 diversity：同一「未满足数 / 头房间 / 身体长度」只保留最好的若干个，
         再轮转取样。否则 beam 会被一条"看起来近"的分支整片占满，
         把"需要长距离推箱"的正确分支全部丢掉。 */
      const perGroup = Math.max(8, Math.round(width / 12));
      const groups = new Map();
      for(const c of cand){
        let g = groups.get(c.sig);
        if(!g){ g = []; groups.set(c.sig, g); }
        if(g.length < perGroup) g.push(c);
      }
      const keys = Array.from(groups.keys());
      layer = [];
      for(let r = 0; layer.length < width; r++){
        let added = false;
        for(const k of keys){
          const g = groups.get(k);
          if(r < g.length){ layer.push(g[r]); added = true; if(layer.length >= width) break; }
        }
        if(!added) break;
      }
    } else {
      layer = cand.slice(0, width);
    }
    if(seenGlobal.size < GLOBAL_CAP){
      for(const n of layer){
        if(seenGlobal.size >= GLOBAL_CAP) break;
        seenGlobal.add(E.stateKey(n.state));
      }
    }
    reached = depth;
    if(Date.now()-t0 > maxMs){ outOfTime = true; break; }
    /* 结构性收敛点（可选）：本层最优的 unmet 已经压到阈值以下，就没必要再往下推。
       为什么要这个：时间截断点取决于机器抖动，同一关两次导出的前沿可能完全不同
       （实测房间2 同一套参数，有时 48 条里有 7 条 1 秒就能解，有时一条都解不了）。
       按 unmet 收敛则稳定得多 —— 它由关卡结构决定，不由 CPU 速度决定。 */
    if(opts.stopXmet != null){
      let layerBest = Infinity;
      for(const n of layer){ if(n.unmet < layerBest) layerBest = n.unmet; }
      if(layerBest <= opts.stopXmet){ converged = true; break; }
    }
  }
  /* 把"跑到哪一层、前沿是什么"存回调用方，供下一片接着跑 */
  if(rs){
    rs.layer = layer;
    rs.depth = reached;      /* 已经完整展开到第 reached 层，下一片从这里继续 */
    rs.seenGlobal = seenGlobal;
    rs.minH = minH; rs.minUnmet = minUnmet;
    rs.done = !outOfTime;
  }
  /* 导出前沿：按「未满足数少 + 剩余距离小」排序，供两段式搜索接续。
     默认策略：只有「这次真的跑满了深度」才值得导出前沿——时间被砍断的 beam
     前沿全堆在浅层，拿它们当第二阶段起点毫无意义（旧调度里 staged/early
     就常拿一批没展开完的前沿去干烧预算）。
     frontierK:'auto' 表示忽略截断，只要有前沿就导出（给续跑式二段搜索用）。 */
  let frontier = null;
  const frontierK = opts.frontierK === 'auto' ? 48
                  : (opts.frontierK != null ? opts.frontierK : (outOfTime ? 0 : 48));
  if(frontierK > 0){
    const seenSig = new Set();
    const pool = layer.slice().sort((a,b)=> (a.unmet-b.unmet) || (a.h-b.h));
    frontier = [];
    for(const n of pool){
      if(frontier.length >= frontierK) break;
      const key = n.sig + '|' + (n.path.length % 7);
      if(seenSig.has(key)) continue;
      seenSig.add(key);
      frontier.push({ state:n.state, path: prefix.concat(n.path.split('').map(c=>CH2D[c])),
                      unmet:n.unmet, h:n.h, surplus:n.surplus });
    }
  }
  return { status:'limit', steps:-1, moves:[], optimal:false, frontier,
           stats:{ nodes:seenGlobal.size, ms:Date.now()-t0, method:'beam',
                   bestUnmet: minUnmet === Infinity ? null : minUnmet,
                   bestH: minH === Infinity ? null : minH, deepest: maxDepth,
                   reached, converged, outOfTime } };
}

/* ------------------------------ 推箱空间 beam ------------------------------ */
/**
 * 为什么需要它（实测结论，不是猜的）：
 *   move 空间的 beam 在长解关卡上有两个结构性问题：
 *     1. **宽度浪费**：任何一层里，绝大多数状态只是"头站的位置不同"，
 *        箱子的配置其实高度重复。世界4 用 width=4000 跑 340 层，
 *        真正不同的箱子摆法可能只有几十种 —— 宽度根本没花在刀刃上。
 *     2. **层数浪费**：一段 12 步的绕路只为了把头顶到箱子背后，
 *        这 12 层里 unmet 一步没降，深度惩罚却涨了 12 次。
 *   把"走到箱子背后"折叠成一步（推箱空间），层数直接除以 3 左右，
 *   而且每一层的每个状态都代表一个**不同的箱子摆法**，宽度才真正有效。
 *
 * 适用条件（不满足就退化成 move 空间，由调用方判断）：
 *   没有豆 / 门 / 碎裂 / 传送门 / 炸弹 / 影子 —— 也就是"走路本身不产生任何副作用"，
 *   于是"头瞬移到某格"和"头真的走过去"等价，可以用 fabricate 代替重放，
 *   省掉每次 6~10 步的 E.step 开销。
 */
function pushSpaceOk(ctx){
  const m = ctx.mechanics || {};
  return !m.bean && !m.door && !m.crumble && !m.portal && !m.bomb && !m.shadow;
}

/* 与 E.isPassage / E.canEnter 等价，但邻接走 wb 索引而不是 E.adjacent。
 * 为什么必须这样：E.adjacent 每次都要 wbFrozenOf 扫遍所有格子，
 * 而 flood fill 是"每状态 × 256 格 × 4 方向"地调它 —— 实测世界4 一层要 1 秒。
 * 换成索引后同样的判定只做几次内存比较。 */
function isPassageFast(ctx, s, wbs, rid, x, y){
  const r = s.rooms[rid];
  if(!(x===0 || y===0 || x===r.w-1 || y===r.h-1)) return false;
  const side = x===0 ? 'left' : x===r.w-1 ? 'right' : y===0 ? 'up' : 'down';
  const adj = wbs ? adjByIndex(wbs, rid, side) : E.adjacent(ctx, s, rid, side);
  if(!adj) return false;
  const t = r.terr[y][x];
  if(t && t.t === 'wall') return false;
  if(t && t.t === 'passage') return true;
  const vertical = (side === 'left' || side === 'right');
  const rg = E.getPassageRange(vertical ? r.h : r.w, ctx);
  const idx = vertical ? y : x;
  return idx >= rg.min && idx <= rg.max;
}

function canEnterFast(ctx, s, wbs, rid, x, y, len){
  const r = s.rooms[rid];
  if((x===0 || y===0 || x===r.w-1 || y===r.h-1) && !isPassageFast(ctx, s, wbs, rid, x, y)) return false;
  const t = r.terr[y] && r.terr[y][x];
  if(!t) return true;
  if(t.t === 'wall') return false;
  if(t.t === 'door') return len === t.n;
  if(t.t === 'crumble') return t.n > 0;
  return true;
}

/* 每格一个整数编号（房间基址 + y*w + x），flood fill 用它做去重表。
 * 用字符串 key 的 Map 在 256 格 × 4 方向上会产生几千次字符串拼接，
 * 实测是推箱 beam 的主要开销之一。 */
function cellBase(ctx){
  if(ctx._cb) return ctx._cb;
  const base = {}; let off = 0;
  for(const rid of ctx.order){ base[rid] = off; off += ctx.byId[rid].w * ctx.byId[rid].h; }
  ctx._cb = { base, total: off };
  return ctx._cb;
}

/* 头在不推任何东西的前提下能到达的格子（含起点），顺便把"哪些推法可行"收集出来。
 *
 * 关键优化：**在 flood fill 里直接判定推箱**，而不是先收集 256 个可达格、
 * 再对每个格子试 4 个方向（1024 次 pushTarget，每次都要 entityAt）。
 * 一格的 4 个邻居里最多只有一个箱子，所以只在"邻居是箱子"时才做完整判定，
 * 判定次数从 1024 降到"贴墙格子数"（十几个）。
 * 返回值：{ reach: Map(编号 -> cell), pushes: [{c, d, boxKey}] }
 *   c = 头要站的那一格（用于回溯走路路径），boxKey 用于去重。 */
function reachMap(ctx, s, wbs){
  const CB = cellBase(ctx);
  const base = CB.base;
  const ck = (rid,x,y)=> base[rid] + y * ctx.byId[rid].w + x;
  const start = { roomId: s.head.roomId, x: s.head.x, y: s.head.y, d: 0, prev: null, dir: null };
  const reach = new Map();
  reach.set(ck(start.roomId, start.x, start.y), start);
  const pushes = [], pushSeen = new Set();
  const q = [start];
  const tryPush = (c, d, nrid, nx, ny, nroom)=>{
    const o = nroom.objs[ny][nx];
    if(!o) return;
    if(o.o !== 'box' && o.o !== 'worldbox' && !(o.o === 'portal' && o.coveredBox)) return;
    const bk = ck(nrid,nx,ny) + d;
    if(pushSeen.has(bk)) return;
    pushSeen.add(bk);
    pushes.push({ c, d, boxKey:bk });
  };
  for(let i=0;i<q.length;i++){
    const c = q[i];
    const room = s.rooms[c.roomId];
    for(const d of E.DIR_ORDER){
      const dv = E.DIRS[d];
      let nx = c.x + dv.x, ny = c.y + dv.y, nrid = c.roomId, nroom = room;
      if(nx < 0 || nx >= room.w || ny < 0 || ny >= room.h){
        const side = nx < 0 ? 'left' : nx >= room.w ? 'right' : ny < 0 ? 'up' : 'down';
        const adj = wbs ? adjByIndex(wbs, c.roomId, side) : E.adjacent(ctx, s, c.roomId, side);
        if(!adj) continue;
        const nr = s.rooms[adj];
        if(side==='left' || side==='right'){ if(room.h !== nr.h) continue; nx = side==='left' ? nr.w-1 : 0; ny = c.y; }
        else { if(room.w !== nr.w) continue; ny = side==='up' ? nr.h-1 : 0; nx = c.x; }
        nrid = adj; nroom = nr;
      }
      tryPush(c, d, nrid, nx, ny, nroom);
      const k = ck(nrid, nx, ny);
      if(reach.has(k)) continue;
      if(!canEnterFast(ctx, s, wbs, nrid, nx, ny, 1)) continue;   // 墙 / 锁门 / 碎裂完 / 非通道边界
      const o = nroom.objs[ny][nx];
      if(o && (o.o === 'box' || o.o === 'worldbox')) continue;   // 箱子挡路
      if(o && o.o === 'portal' && o.coveredBox) continue;
      const node = { roomId:nrid, x:nx, y:ny, d:c.d+1, prev:c, dir:d };
      reach.set(k, node);
      q.push(node);
    }
  }
  return { reach, pushes };
}

function walkDirs(cell){
  const rev = [];
  let c = cell;
  while(c && c.dir){ rev.push(c.dir); c = c.prev; }
  return rev.reverse();
}

/* 从 reach 里的某格出发，判断"箱子在 q、往 d 推"是否可行；可行返回落点。 */
function pushTarget(ctx, s, wbs, c, d){
  const dv = E.DIRS[d];
  const room = s.rooms[c.roomId];
  let qx = c.x + dv.x, qy = c.y + dv.y, qrid = c.roomId, qroom = room;
  if(qx < 0 || qx >= room.w || qy < 0 || qy >= room.h){
    const side = qx < 0 ? 'left' : qx >= room.w ? 'right' : qy < 0 ? 'up' : 'down';
    const adj = wbs ? adjByIndex(wbs, c.roomId, side) : E.adjacent(ctx, s, c.roomId, side);
    if(!adj) return null;
    const nr = s.rooms[adj];
    if(side==='left' || side==='right'){ if(room.h !== nr.h) return null; qx = side==='left' ? nr.w-1 : 0; qy = c.y; }
    else { if(room.w !== nr.w) return null; qy = side==='up' ? nr.h-1 : 0; qx = c.x; }
    qrid = adj; qroom = nr;
  }
  const qo = qroom.objs[qy] && qroom.objs[qy][qx];
  if(!qo) return null;
  const isWB = qo.o === 'worldbox';
  const isBox = qo.o === 'box';
  const isCovered = qo.o === 'portal' && qo.coveredBox;
  if(!isWB && !isBox && !isCovered) return null;
  /* 落点：箱子再往前一格 */
  let rx = qx + dv.x, ry = qy + dv.y, rrid = qrid, rroom = qroom;
  if(rx < 0 || rx >= qroom.w || ry < 0 || ry >= qroom.h){
    const side = rx < 0 ? 'left' : rx >= qroom.w ? 'right' : ry < 0 ? 'up' : 'down';
    const adj = wbs ? adjByIndex(wbs, qrid, side) : E.adjacent(ctx, s, qrid, side);
    if(!adj) return null;
    const nr = s.rooms[adj];
    if(side==='left' || side==='right'){ if(qroom.h !== nr.h) return null; rx = side==='left' ? nr.w-1 : 0; ry = qy; }
    else { if(qroom.w !== nr.w) return null; ry = side==='up' ? nr.h-1 : 0; rx = qx; }
    rrid = adj; rroom = nr;
  }
  if(!canEnterFast(ctx, s, wbs, rrid, rx, ry, 1)) return null;
  if(E.entityAt(s, rrid, rx, ry)) return null;
  const ro = rroom.objs[ry] && rroom.objs[ry][rx];
  if(ro && ro.o === 'bean') return null;
  return { qx, qy, qrid, rrid, rx, ry };
}

function solvePushBeam(ctx, opts){
  opts = opts || {};
  const width = opts.width || 1500;
  const maxDepth = opts.maxDepth || 160;
  const maxMs = opts.maxMs || 30000;
  const wUnmet = opts.wUnmet == null ? 30 : opts.wUnmet;
  const wDisc = opts.wDisc == null ? 1 : opts.wDisc;
  const wPush = opts.wPush == null ? 1 : opts.wPush;
  const wSum = opts.wSum == null ? 0.6 : opts.wSum;
  const wTour = opts.wTour == null ? 0.5 : opts.wTour;
  const wBox = opts.wBox == null ? 1 : opts.wBox;
  const depthW = opts.depthW == null ? 0.15 : opts.depthW;
  const noise = opts.noise || 0;
  const diverse = opts.diverse !== false;
  const t0 = Date.now();
  const CH = { up:'U', down:'D', left:'L', right:'R' };

  const startState = opts.startState || E.initialState(ctx);
  let layer = [{ state: startState, moves: [], steps: 0, unmet: 99 }];
  const seen = new Set([E.stateKey(startState)]);
  let bestUnmet = 99, deepest = 0;

  const mkF = (a, steps)=> wUnmet*a.unmet + wDisc*a.disc + wPush*a.hPush
      + a.hDist + wBox*a.hBox + wSum*a.sumDist + wTour*a.hTour + steps*depthW;

  for(let depth=1; depth<=maxDepth; depth++){
    if(Date.now()-t0 > maxMs) break;
    const cand = [];
    for(const node of layer){
      const s = node.state;
      if(s.bodyColors.length) continue;            // 推箱空间只处理"无身体"状态
      const wbs = ctx.hasWB ? wbIndex(s) : null;
      const RM = reachMap(ctx, s, wbs);
      const reach = RM.reach;
      /* 终点：所有箱子都到位后，只要头能走到最后一个白目标就赢 */
      const a0 = analyze(s);
      if(a0.unmet <= 1){
        const t = a0.unmet === 1 ? a0.targets[0] : null;
        if(!t || t.color === 'white'){
          if(t){
            const CBt = cellBase(ctx);
            const rc = reach.get(CBt.base[t.roomId] + t.y * ctx.byId[t.roomId].w + t.x);
            if(rc){
              const s2 = E.cloneState(s);
              s2.head = { roomId: rc.roomId, x: rc.x, y: rc.y };
              s2.path = [{ roomId: rc.roomId, x: rc.x, y: rc.y }];
              s2.facing = rc.dir || s.facing;
              if(E.isWin(s2)){
                const tail = walkDirs(rc);
                const moves = node.moves.concat(tail);
                return { status:'solved', steps:moves.length, moves, optimal:false,
                  stats:{ nodes:seen.size, ms:Date.now()-t0, method:'pushbeam',
                          bestUnmet:0, deepest:depth, pushes:depth } };
              }
            }
          } else {
            return { status:'solved', steps:node.steps, moves:node.moves.slice(), optimal:false,
              stats:{ nodes:seen.size, ms:Date.now()-t0, method:'pushbeam', bestUnmet:0, deepest:depth, pushes:depth } };
          }
        }
      }
      for(const pu of RM.pushes){
          const c = pu.c, d = pu.d;
          const pt = pushTarget(ctx, s, wbs, c, d);
          if(!pt) continue;
          const s2 = E.cloneState(s);
          s2.head = { roomId: c.roomId, x: c.x, y: c.y };
          s2.path = [{ roomId: c.roomId, x: c.x, y: c.y }];
          s2.facing = c.dir || s.facing;
          const r = E.step(s2, d);
          if(!r || r.dead) continue;
          const wd = walkDirs(c);
          const moves = node.moves.concat(wd, [d]);
          if(r.win){
            return { status:'solved', steps:moves.length, moves, optimal:false,
              stats:{ nodes:seen.size, ms:Date.now()-t0, method:'pushbeam', bestUnmet:0, deepest:depth, pushes:depth } };
          }
          const k = E.stateKey(r.state);
          if(seen.has(k)) continue;
          seen.add(k);
          const a = analyze(r.state);
          if(a.supplyShort || a.stuck) continue;
          if(a.unmet < bestUnmet) bestUnmet = a.unmet;
          /* 分组键：箱子分布在哪些房间 + 未满足数。推箱空间里"头在哪"不该主导分组，
             真正决定后续可能性的是箱子布局。 */
          const roomCnt = {};
          for(const b of a.boxes) roomCnt[b.roomId] = (roomCnt[b.roomId]||0)+1;
          const sig = a.unmet + '|' + Object.keys(roomCnt).sort().map(k2=>k2.slice(-3)+roomCnt[k2]).join('');
          cand.push({ state:r.state, moves, steps:moves.length, unmet:a.unmet,
                      f: mkF(a, moves.length) + (noise ? Math.random()*noise : 0), sig });
      }
    }
    deepest = depth;
    if(!cand.length) break;
    cand.sort((x,y)=> x.f - y.f);
    if(diverse){
      const perGroup = Math.max(6, Math.round(width / 10));
      const groups = new Map();
      for(const c of cand){
        let g = groups.get(c.sig);
        if(!g){ g = []; groups.set(c.sig, g); }
        if(g.length < perGroup) g.push(c);
      }
      const keys = Array.from(groups.keys());
      layer = [];
      for(let r=0; layer.length < width; r++){
        let added = false;
        for(const k2 of keys){
          const g = groups.get(k2);
          if(r < g.length){ layer.push(g[r]); added = true; if(layer.length >= width) break; }
        }
        if(!added) break;
      }
    } else {
      layer = cand.slice(0, width);
    }
  }
  return { status:'limit', steps:-1, moves:[], optimal:false,
           stats:{ nodes:seen.size, ms:Date.now()-t0, method:'pushbeam',
                   bestUnmet: bestUnmet === 99 ? null : bestUnmet, deepest, reached:deepest } };
}

/* ------------------------------ 逐目标分段规划 ------------------------------ */
/**
 * 为什么需要它：
 *   世界箱关卡的长解（实测世界3 130 步、世界4 259 步、世界5 262 步）里，
 *   大部分步数花在「挪世界箱、绕路、吃豆」，而整体 beam 的打分是"未满足数 +
 *   总距离"，这类"先苦后甜"的前缀会被一路剪掉 —— 实测 60 秒能压到
 *   bestUnmet=1（只差一个目标）却永远收不了尾。
 *
 * 做法（不含任何关卡知识）：
 *   把"一次填满所有目标"拆成"一次填一个目标"的子问题序列：
 *     1. 取当前未满足目标，按「离同色实体最近」排序；
 *     2. 对每个目标跑一次窄而深的 beam，目标是"这一格被同色实体压住"；
 *     3. 成功的段接到总路径上，从新状态继续下一段。
 *   子问题短（几十步）、目标单一，beam 不会被"整体距离"带偏。
 *
 * 反噬保护：
 *   某段可能把别的目标弄脏（把身体挪走）。所以每段结束后比较 unmet，
 *   连续回退超过 2 次就整体放弃，避免在目标之间来回拉锯。
 */
function targetOk(s, t){
  const e = E.entityAt(s, t.roomId, t.x, t.y);
  if(e){
    const c = e.type === 'head' ? 'white' : (e.type === 'shadowHead' ? 'black' : e.color);
    if(c === t.color) return true;
  }
  const r = s.rooms[t.roomId];
  const o = r.objs[t.y] && r.objs[t.y][t.x];
  if(o && o.o === 'portal'){
    const pair = E.findPortalPair(s, o.code, t.roomId, t.x, t.y);
    if(pair){
      const e2 = E.entityAt(s, pair.roomId, pair.x, pair.y);
      if(e2){
        const c2 = e2.type === 'head' ? 'white' : (e2.type === 'shadowHead' ? 'black' : e2.color);
        if(c2 === t.color) return true;
      }
    }
  }
  return false;
}

/* 该颜色实体到目标格的最近距离（没有实体就看豆子：头→豆→目标） */
function goalDistance(ctx, off, s, a, t){
  let best = 1e9;
  const list = a.ent[t.color];
  if(list) for(const p of list) best = Math.min(best, cellDist(ctx, off, p, t));
  if(best < 1e9) return best;
  const bl = a.beans[t.color];
  if(bl) for(const p of bl) best = Math.min(best, cellDist(ctx, off, s.head, p) + cellDist(ctx, off, p, t));
  return best;
}

/* 这个状态还走不走得动。世界箱关卡里推箱会重排拓扑，
 * 很容易把自己关进死角（四个方向全非法）—— 目标填上了也没用，
 * 因为下一段从死局出发必然搜不出东西。 */
function legalMoveCount(s){
  let n = 0;
  for(const d of E.DIR_ORDER){
    const r = E.step(s, d);
    if(r && !r.dead) n++;
  }
  return n;
}
function hasLegalMove(s){ return legalMoveCount(s) > 0; }

/* 某个房间此刻从玩家所在房间走不走得到。
 * analyze() 的 topoSig 就是"按 ctx.order 顺序记录每个房间的跳数、不可达记 x"，
 * 所以这里不用再跑一次 BFS —— 直接读那一格字符即可。 */
function roomReachable(ctx, a, rid){
  if(!ctx.hasWB) return true;
  const i = ctx.order.indexOf(rid);
  if(i < 0) return true;
  const sig = a.topoSig || '';
  if(sig.length <= i) return true;
  return sig.charAt(i) !== 'x';
}

/* 所有目标格的静态列表（含已填的）。analyze() 的 targets 只给未填的，
 * 但"已经填好的目标不许被弄脏"需要知道全部目标格。 */
function allTargets(ctx){
  if(ctx._allTargets) return ctx._allTargets;
  const out = [];
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    if(!r) continue;
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      if(t && t.t === 'target') out.push({ roomId:rid, x, y, color:t.color });
    }
  }
  ctx._allTargets = out;
  return out;
}

/* 这一格此刻是不是被同色实体压着 */
function targetCovered(s, t){
  const e = E.entityAt(s, t.roomId, t.x, t.y);
  if(!e) return false;
  const c = e.type === 'head' ? 'white' : (e.type === 'shadowHead' ? 'black' : e.color);
  return c === t.color;
}

/* 这个箱子是不是"已经用掉了" —— 正压在同色目标格上。
 * 用掉的箱子不能再算作可调配的供给：把它挪开就等于把一个已完成的目标弄脏。 */
function boxCommitted(ctx, b){
  const r = ctx.byId[b.roomId];
  if(!r) return false;
  const row = r.terr[b.y];
  const t = row && row[b.x];
  return !!(t && t.t === 'target' && t.color === b.color);
}

/* 每一行 / 每一列上有没有某色目标（静态，全部房间合并看）。
 * 用途见 deadBoxCount：箱子若只能沿一条线滑动，那这条线上必须有它的目标。 */
function lineTargets(ctx){
  if(ctx._lineTargets) return ctx._lineTargets;
  const m = {};   // color -> { rows:Set, cols:Set }
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    if(!r) continue;
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const t = r.terr[y][x];
      if(!t || t.t !== 'target') continue;
      const e = m[t.color] || (m[t.color] = { rows:new Set(), cols:new Set() });
      e.rows.add(y); e.cols.add(x);
    }
  }
  ctx._lineTargets = m;
  return m;
}

/* 每种颜色"还能调配的箱子"个数（不含已压在同色目标上的）。
 * 世界箱关卡里这个数决定了两件事：某个目标能不能用箱子填、以及箱子够不够分。 */
function freeBoxMap(ctx, a){
  const m = {};
  for(const b of a.boxes){
    if(boxCommitted(ctx, b)) continue;
    m[b.color] = (m[b.color] || 0) + 1;
  }
  return m;
}

/* 粗阶段该负责"压掉多少目标"。
 *
 * 排除掉**起始房间里、颜色是锚点色**的目标。理由是机制而不是经验：
 * 这类目标一旦被锚点压上，frozenPos 就钉在那一格 —— 起始房间的通道位置、
 * 房间邻接关系全部锁死；而且起始房间往往很挤（世界4 的 A 是 8x8 里塞 10 个箱子），
 * 一格宽走廊里压进去的锚点常常再也推不动（世界4 的红目标 (6,6)：
 * 上下都是边界墙，左右要么是墙要么被别的箱子占住，压上去就是永久的）。
 * 所以它们必须**最后做**，顺序还要看空间关系 —— 那是分段规划的活，不是粗阶段的活。
 * 粗阶段只负责把"开门 + 跨房间送货"这类有梯度的大活干完。 */
function coarseUnmet(ctx, a){
  const startRoom = ctx.start.roomId;
  const anchors = anchorColorSet(ctx);
  let n = 0;
  for(const t of a.targets){
    if(t.roomId === startRoom && anchors.has(t.color)) continue;
    n++;
  }
  return n;
}

/* 箱子被关进"死巷"的个数。
 *
 * 机制：板面通行性由房间邻接决定（边界格只有在通道带上才通）。所以一个箱子
 * 如果上下两侧至少有一侧是墙，它就一次纵向推都做不了 —— 只能沿所在行左右滑；
 * 反过来若左右都推不动，就只能沿所在列上下滑。
 * 而"只能沿一条线滑"的箱子，永远只能停在这条线上（跨房间也只换房间不换行/列号）。
 * 于是：**这条线上任何房间都没有该色目标 → 这个箱子永远到不了目标 → 死局。**
 *
 * 为什么这条判据必须加：世界4 实测粗阶段为了压 unmet 把紫锚点推进 A 房间的
 * 第 6 行（上下都是墙、行内只有红目标），又把 D 房间的白箱推到 D(3,2)
 * （左边是墙、列内只有绿目标）。这两个箱子从此动不了，剩下的目标永远做不完，
 * 于是 bestUnmet 死死卡在 3 —— 不是搜索不够深，是这个状态本身无解。
 *
 * 只当**引导项 / 前沿验收条件**用，不当硬剪枝：板面通行性随世界箱移动而变，
 * "现在推不动"不等于"以后推不动"。当硬剪枝会误杀活路；当验收条件只会让
 * 粗阶段多搜一会儿，代价可控。 */
function deadBoxCount(ctx, s, a){
  if(!ctx.hasWB) return 0;
  const wbs = wbIndex(s);
  const LT = lineTargets(ctx);
  let n = 0;
  for(const b of a.boxes){
    const r = s.rooms[b.roomId];
    if(!r) continue;
    /* 已经站在边界格上（通道口）的箱子不判 —— 它随时可能被推过界。 */
    if(b.x === 0 || b.y === 0 || b.x === r.w-1 || b.y === r.h-1) continue;
    const canV = canEnterFast(ctx, s, wbs, b.roomId, b.x, b.y-1, 1) &&
                 canEnterFast(ctx, s, wbs, b.roomId, b.x, b.y+1, 1);
    const canH = canEnterFast(ctx, s, wbs, b.roomId, b.x-1, b.y, 1) &&
                 canEnterFast(ctx, s, wbs, b.roomId, b.x+1, b.y, 1);
    if(canV && canH) continue;
    if(!canV && !canH){
      /* 四个方向都推不动：只有"正压在同色目标上"才不算死局。 */
      if(!boxCommitted(ctx, b)) n++;
      continue;
    }
    const e = LT[b.color];
    const lineOk = canV ? !!(e && e.cols.has(b.x)) : !!(e && e.rows.has(b.y));
    if(!lineOk) n++;
  }
  return n;
}

/* 所有世界箱（锚点）的颜色集合。世界箱关卡里，某个颜色的目标能不能"最后再做"
 * 取决于这个颜色背后是不是一个锚点 —— 是锚点就会把 frozenPos 钉死在目标格上。
 * 这是静态信息，缓存到 ctx 上。 */
function anchorColorSet(ctx){
  if(ctx._anchorColors) return ctx._anchorColors;
  const set = new Set();
  if(ctx.hasWB){
    for(const rid of ctx.order){
      const r = ctx.byId[rid];
      if(!r) continue;
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const o = r.objs[y][x];
        if(o && o.o === 'worldbox' && o.color) set.add(o.color);
      }
    }
  }
  ctx._anchorColors = set;
  return set;
}

/* 单目标 beam：赢了就返回该段路径 */
function beamToTarget(ctx, startState, goalT, opts){
  opts = opts || {};
  const off = worldOffsets(ctx);
  const width = opts.width || 1200;
  const maxDepth = opts.maxDepth || 90;
  const maxMs = opts.maxMs || 6000;
  const CH = { up:'U', down:'D', left:'L', right:'R' };
  const CH2D = { U:'up', D:'down', L:'left', R:'right' };
  const t0 = Date.now();
  const seen = new Set([E.stateKey(startState)]);
  let layer = [{ state: startState, path: '' }];
  let fallback = null;
  /* 半成品兜底：默认**关闭**。
   * 打开时 beam 会把"unmet 没降但还走得动"的状态当成一段成果交回去，
   * 于是段循环里出现大量 2~3 步的空段（实测世界4：段2/4/6/8 各 2 步，
   * 目标一个没动），而且会把 pending（刚开的门）立刻清掉，回到反复开关门。
   * 段的成功判据必须是"净未满足数真的下降"，否则这一段等于没做。 */
  const allowPartial = opts.allowPartial === true;
  /* 开门段：目标不是"填这一格"，而是"把这间房连上"。
   * 这是世界箱机制的直接推论 —— 目标在不可达的房间里，无论推多久都填不到，
   * 先决条件一定是拓扑。所以这一段的成功判据换成"该房间可达"。 */
  const goalRoom = opts.goalRoom || null;
  const goalRoomIdx = goalRoom ? ctx.order.indexOf(goalRoom) : -1;
  /* 指定目标：这一段只认"这一格被填上"，不认"别的目标被顺手填掉"。
   * 世界4 实测：段目标写的是 B 房间的白格，但 beam 在 A 房间顺手填了一个白格，
   * 按"全局 unmet 下降"判就当成成功了 —— 于是 B 一直没做，A-B 的门随后被关掉，
   * 段循环在"开门→白走→关门"之间空转。 */
  const goalTarget = opts.goalTarget || null;
  /* transit 段：目标不是"填这一格"，而是"这间房里出现该色箱子"。 */
  const goalBoxColor = opts.goalBoxColor || (opts.goalBoxRoom ? goalT.color : null);
  const goalBoxRoom = opts.goalBoxRoom || null;

  for(let depth = 1; depth <= maxDepth; depth++){
    if(Date.now() - t0 > maxMs) break;
    const baseUnmet = opts.baseUnmet == null ? Infinity : opts.baseUnmet;
    const cand = [];
    const dbg = { null:0, dead:0, dup:0, short:0, stuck:0 };
    for(const node of layer){
      for(const d of E.DIR_ORDER){
        const r = E.step(node.state, d);
        if(!r){ dbg.null++; continue; }
        if(r.dead){ dbg.dead++; continue; }
        const p = node.path + CH[d];
        if(r.win) return { state:r.state, moves:p.split('').map(c=>CH2D[c]), win:true };
        const k = E.stateKey(r.state);
        if(seen.has(k)){ dbg.dup++; continue; }
        seen.add(k);
        const a = analyze(r.state);
        if(a.supplyShort){ dbg.short++; continue; }
        if(goalRoomIdx >= 0){
          /* 开门段：这一间房可达了就算成功（不要求 unmet 下降 —— 开门本来就不填目标）。
           * 注意这里**不留兜底**：门没打开就返回 null，让调用方换下一个目标。
           * 留兜底会把"朝门挪了几步"当成一段成果提交，下一段又从那个半成品出发，
           * 结果原地打转（实测世界4 前三段各 6/10/12 步，11 个目标一个都没动）。 */
          if(a.topoSig && a.topoSig.charAt(goalRoomIdx) !== 'x'){
            const mv = legalMoveCount(r.state);
            if(mv >= 1) return { state:r.state, moves:p.split('').map(c=>CH2D[c]), mobility:mv, door:true };
          }
          /* 朝"门更近"的方向走：disc 是锚点链成本（门还要搬几格），
           * strand 防止为了开门把货推进出不来的房间。 */
          const fd = a.disc * 2.5 + a.strand * 4 + a.hBox * 0.3 + depth * 0.4;
          cand.push({ state:r.state, path:p, f:fd });
          continue;
        }
        /* 段的成功条件 = **净未满足数下降**（不是"这一格被压住"）。
           只盯单格会出现"填了 B、弄脏了 A"的拉锯：unmet 一直停在原地，
           段数无限增长却永远收不了尾（实测世界3 就是这样卡住的）。
           指定了 goalTarget 时改成"这一格真的被填上"，见上面的注释。 */
        let segDone = false;
        if(goalBoxRoom){
          segDone = a.boxes.some(b => b.color === goalBoxColor && b.roomId === goalBoxRoom);
        } else if(goalTarget){
          let still = false;
          for(const tt of a.targets){
            if(tt.color === goalTarget.color && tt.roomId === goalTarget.roomId &&
               tt.x === goalTarget.x && tt.y === goalTarget.y){ still = true; break; }
          }
          segDone = !still;
        } else {
          segDone = a.unmet < baseUnmet;
        }
        if(segDone){
          /* 收尾状态要有"机动性"：只剩 1~2 个方向说明被逼进角落，
             下一段几乎必然搜不动（实测世界3 就是这么卡死的）。
             优先收 ≥3 个方向的；没有就先记下来当兜底。 */
          const mv = legalMoveCount(r.state);
          const cand2 = { state:r.state, moves:p.split('').map(c=>CH2D[c]), mobility:mv };
          if(mv >= 3) return cand2;
          if(allowPartial && mv >= 1 && (!fallback || mv > fallback.mobility)) fallback = cand2;
          dbg.stuck++;
          continue;
        }
        const gd = goalDistance(ctx, off, r.state, a, goalT);
        /* 主项是"到这一格还有多远"；unmet 只做轻约束，防止为了这一格
           把已经填好的目标全弄脏；hBox 帮忙把同色箱子往目标方向带；
           disc 提醒"房间还没连上，先开通道"。 */
        const f = gd * 3 + a.unmet * 5 + a.surplus * 0.5 + a.hBox * 0.5 + depth * 0.4 + a.disc * 1.5;
        cand.push({ state:r.state, path:p, f });
      }
    }
    if(__proc.env.FOCUS_DEBUG === '1'){
      console.error('[focus] d=' + depth + ' layer=' + layer.length + ' cand=' + cand.length +
                    ' null=' + dbg.null + ' dead=' + dbg.dead + ' dup=' + dbg.dup +
                    ' short=' + dbg.short + ' stuck=' + dbg.stuck);
    }
    if(!cand.length) break;
    cand.sort((x,y)=> x.f - y.f);
    layer = cand.slice(0, width);
  }
  return fallback;
}

/* 推箱空间的单目标 beam：语义和 beamToTarget 一样（这一段只做一件事），
 * 但把"绕到箱子背后"折叠成一步。
 *
 * 为什么需要第二个版本：世界箱关卡的起始房间非常挤（世界4 是 8x8 里塞 4 个锚点
 * + 4 个白箱），逐格 beam 的绝大多数层都花在"走到箱子背后"这种没有信息量的动作上。
 * 实测同一关：逐格 beam 40 秒只推进到 130 层，推箱空间 60 秒能推进到 222 层。
 * 分段之后每段只有二三十个推，推箱空间就够用了。
 *
 * 只对"长度为 1 的玩家"成立（推箱空间假设没有身体拖拽），调用方负责判断。 */
function pushBeamToGoal(ctx, startState, isGoal, opts){
  opts = opts || {};
  const width = opts.width || 500;
  const maxDepth = opts.maxDepth || 80;
  const maxMs = opts.maxMs || 5000;
  const wUnmet = opts.wUnmet == null ? 14 : opts.wUnmet;
  const wDisc = opts.wDisc == null ? 1 : opts.wDisc;
  const wPush = opts.wPush == null ? 1 : opts.wPush;
  const wBox = opts.wBox == null ? 1 : opts.wBox;
  const depthW = opts.depthW == null ? 0.2 : opts.depthW;
  const macroK = Math.max(1, opts.macroK || 4);
  /* 不许把已经填好的目标弄脏：段内任何 unmet 比段初更大的状态直接剪掉。
   * 这不是调参，是"这一段只允许前进"的语义约束。世界4 实测不加这条时会出现
   * "填好 D 房间的绿目标 → 下一段去 A 摆白箱时把绿箱撞下目标 → 再回头补绿箱"
   * 的死循环，段数一路涨而 unmet 原地打转。 */
  const maxUnmet = opts.maxUnmet == null ? Infinity : opts.maxUnmet;
  /* 房间保护：本段只允许动"目标所在房间"里的目标，别的房间已经填好的目标不许被弄脏。
   * 比"全局 unmet 不许增加"更宽松（房间内允许临时挪动），又比什么都不管更紧。
   * 世界4 实测的病态循环是"在 A 摆白箱时把 D 房间的绿箱撞下目标"——
   * 跨房间的倒退没有正当理由，直接剪掉。 */
  const protectRoom = opts.protectRoom || null;
  /* 段初已经填好、且在**别的房间**的目标格：段末必须仍然填着。
   * 这是比"unmet 不许变大"更精确的约束 —— 后者在"同时填一个、弄脏一个"时会放行。 */
  const mustKeep = opts.mustKeepCovered || null;
  const maxOutside = opts.maxOutsideUnmet == null ? Infinity : opts.maxOutsideUnmet;
  const score = opts.score || null;
  const CH = { up:'U', down:'D', left:'L', right:'R' };
  const t0 = Date.now();
  let layer = [{ state: startState, moves: [] }];
  const seen = new Set([E.stateKey(startState)]);
  /* 调试用的跳过原因串。**必须**门控在环境变量后面：它在推演的内层循环里
   * 每次推都做一次字符串拼接，实测宽度 700 的 beam 一层就是上万次拼接，
   * 是纯浪费（解出来之后才发现这条一直开着）。 */
  const DBG = __proc.env.FOCUS_DEBUG === '1';
  let bestUnmet = 99, deepest = 0, dbgSkip = '';
  if(isGoal(startState, analyze(startState))) return { state:startState, moves:[], goal:true };

  for(let depth = 1; depth <= maxDepth; depth++){
    if(Date.now() - t0 > maxMs) break;
    const cand = [];
    for(const node of layer){
      const s = node.state;
      if(s.bodyColors.length){ if(DBG) dbgSkip += 'body '; continue; }
      const wbs = ctx.hasWB ? wbIndex(s) : null;
      const RM = reachMap(ctx, s, wbs);
      if(!RM.pushes.length && DBG) dbgSkip += 'nopush ';
      for(const pu of RM.pushes){
        /* 宏动作：**同方向连续推**。
         * 机制上这是零成本的：推一步之后头正好停在箱子的旧格上，也就是箱子的正后方，
         * 所以"接着再推一步"不需要任何走路。世界4 的送货段大部分是沿走廊直推，
         * 逐格枚举会把 20 次推拆成 20 层，宏动作把它压成 5~7 层，
         * 同样的墙钟时间就能多推进 3 倍的有效深度。 */
        let curState = s;
        let curMoves = node.moves.concat(walkDirs(pu.c));
        let c = pu.c;
        for(let k = 1; k <= macroK; k++){
          const wbsK = k === 1 ? wbs : (ctx.hasWB ? wbIndex(curState) : null);
          const pt = pushTarget(ctx, curState, wbsK, c, pu.d);
          if(!pt){ if(DBG) dbgSkip += (k===1?'P1 ':'Pk '); break; }
          const s2 = E.cloneState(curState);
          s2.head = { roomId: c.roomId, x: c.x, y: c.y };
          s2.path = [{ roomId: c.roomId, x: c.x, y: c.y }];
          s2.facing = c.dir || s.facing;
          const r = E.step(s2, pu.d);
          if(!r || r.dead){ if(DBG) dbgSkip += 'dead '; break; }
          curMoves = curMoves.concat([pu.d]);
          if(r.win) return { state:r.state, moves:curMoves, goal:true, win:true };
          const a = analyze(r.state);
          const kk = E.stateKey(r.state);
          if(seen.has(kk) && DBG) dbgSkip += 'seen ';
          if(!seen.has(kk)){
            seen.add(kk);
            let allowed = !a.supplyShort && a.unmet <= maxUnmet;
            if(allowed && protectRoom){
              let out = 0;
              for(const tt of a.targets) if(tt.roomId !== protectRoom) out++;
              if(out > maxOutside) allowed = false;
            }
            if(allowed && mustKeep){
              for(const mk of mustKeep){
                if(!targetCovered(r.state, mk)){ allowed = false; break; }
              }
            }
            if(!allowed && DBG) dbgSkip += (a.supplyShort ? 'short ' : 'block ');
            /* 不变量必须**先于** goal 判定：否则"达成了本段目标、但顺手把别的房间
             * 已经填好的目标撞掉"的状态会被当成成功交回去。世界4 实测就是这样
             * 反复把绿箱从 D 房间撞下来 —— 段成功了，但整体在倒退。 */
            if(allowed && isGoal(r.state, a)) return { state:r.state, moves:curMoves, goal:true };
            if(allowed){
              if(a.unmet < bestUnmet){
                bestUnmet = a.unmet;
                if(DBG){
                  console.error('[pushgoal] bestUnmet=' + a.unmet + ' 拓扑=' + a.topoSig +
                    ' 剩余 ' + a.targets.map(t=>t.color+'@'+t.roomId.slice(-3)+'('+t.x+','+t.y+')').join(' ') +
                    ' 箱 ' + a.boxes.map(b=>b.color.slice(0,2)+'@'+b.roomId.slice(-3)+'('+b.x+','+b.y+')').join(' '));
                }
              }
              const f = score ? score(a, r.state, curMoves.length)
                              : wUnmet*a.unmet + wDisc*a.disc + wPush*a.hPush + a.hDist + wBox*a.hBox
                                + curMoves.length * depthW;
              cand.push({ state:r.state, moves:curMoves, f });
              if(DBG) dbgSkip += 'ok ';
            }
          }
          /* 推完这一步，头正好停在箱子原来的格子上 —— 下一推不需要走路 */
          c = { roomId: pt.qrid, x: pt.qx, y: pt.qy, dir: c.dir };
          curState = r.state;
        }
      }
    }
    deepest = depth;
    if(!cand.length){
      if(__proc.env.FOCUS_DEBUG === '1') console.error('[pushgoal]   d=' + depth + ' cand=0 layer=' + layer.length + ' ' + dbgSkip);
      break;
    }
    if(__proc.env.FOCUS_DEBUG === '2') console.error('[pushgoal] d=' + depth + ' layer=' + layer.length + ' cand=' + cand.length);
    cand.sort((x,y)=> x.f - y.f);
    layer = cand.slice(0, width);
  }
  if(__proc.env.FOCUS_DEBUG === '1'){
    console.error('[pushgoal] 未达成 deepest=' + deepest + ' bestUnmet=' + bestUnmet +
                  ' ms=' + (Date.now()-t0) + ' skip=' + dbgSkip);
  }
  return null;
}

/* 头走到某一格的最短走法（不推任何东西）。只在"长度为 1"时使用。 */
function walkToCellMoves(ctx, s, rid, x, y){
  if(s.bodyColors.length) return null;
  const wbs = ctx.hasWB ? wbIndex(s) : null;
  const RM = reachMap(ctx, s, wbs);
  const CB = cellBase(ctx);
  const rc = RM.reach.get(CB.base[rid] + y * ctx.byId[rid].w + x);
  if(!rc) return null;
  const CH = { up:'U', down:'D', left:'L', right:'R' };
  return walkDirs(rc);
}

/* 分段规划的目标表。四类目标，全部由世界箱机制推出，不含任何关卡身份判断：
 *
 *   door    目标房间此刻不可达 —— 填不到，必须先挪连接件把这间房接上；
 *   transit 房间可达，但**这间房里没有该色箱子** —— 得先把箱子运进去；
 *   fill    房间里已经有该色箱子 —— 直接把它推上目标格。
 *
 * transit 是这套规划里最关键的一类，之前缺它时世界4 永远做不完：
 * 目标在 C 房、蓝箱在 A 房，一段 beam 要同时完成"开门 + 长距离搬运 + 对准目标格"，
 * 深度需求远超单段预算；拆成"运进房间"再"推上目标格"两段后，每段都只有十几推。
 * 而且运箱**不会动锚点**（箱子换了格子但 frozenPos 不变），所以运完之后门还开着。
 *
 * 排序（tier 越小越先做）：
 *   0 door     —— 先决条件
 *   1 transit  —— 运进去，趁门还开着
 *   2 fill 在非起始房 —— 顺手填
 *   3 fill 在起始房、非锚点色 —— 不影响拓扑
 *   4 fill 在起始房、锚点色 —— **最后做**（会把 frozenPos 钉死在目标格上）
 */
/* 目标格的"可接近度"：四个邻居里有多少是房间内的非墙格。
 *
 * 推箱的通用原则是"越难靠近的格子越要先填"：一旦别的箱子先停在旁边，
 * 玩家就没有位置站到箱子背后了。世界4 实测就栽在这上面 ——
 * 紫箱先停在 A(6,3)，红箱在 (6,4) 想去 (6,6)，但玩家要站 (6,3) 才能往下推，
 * 被紫箱占住，最后一个目标永远做不到。按可接近度升序排，角落/贴边的先填。 */
function targetOpenness(ctx, t){
  const r = ctx.byId[t.roomId];
  if(!r) return 4;
  let n = 0;
  for(const d of E.DIR_ORDER){
    const dv = E.DIRS[d];
    const x = t.x + dv.x, y = t.y + dv.y;
    if(x < 0 || y < 0 || x >= r.w || y >= r.h) continue;
    if(x === 0 || y === 0 || x === r.w-1 || y === r.h-1) continue;
    const tt = r.terr[y] && r.terr[y][x];
    if(tt && tt.t === 'wall') continue;
    n++;
  }
  return n;
}

function buildFocusGoals(ctx, a, st, off, opts){
  const startRoom = ctx.start.roomId;
  const anchorColors = anchorColorSet(ctx);
  /* 起始房外还有没做完的目标 → 起始房里的锚点目标一律不进候选表。
   *
   * 这条必须是**硬排除**，不能只是排在最后：段循环是"按顺序试，失败了换下一个"，
   * 排在最后意味着"前面的都失败时它会被试到"。而一旦把锚点停在起始房的目标上，
   * frozenPos 就固定在那格，A 和其他房间的连接彻底断掉，外面的目标再也做不到。
   * 世界4 实测就是这样：门打不开 → 降级去把红箱停在 A(6,6) → 之后全盘锁死。 */
  const outsideLeft = a.targets.some(t => t.roomId !== startRoom);

  /* "还能调配的箱子"：同色箱子中，没有正压在同色目标上的那些。
   * 已压在同色目标上的箱子是**已用掉**的供给 —— 挪开它等于弄脏一个已完成目标。
   *
   * 这条推论的用处：白色实体包含玩家自己。所以
   *     该色剩余目标数 > 0 且该色**没有**任何可调配箱子
   * 时，这个目标**只能由头站上去**。头只有一个，所以这种目标天然是整局的收尾步，
   * 必须排在所有箱子活之后 —— 早做等于白做（走过去之后还得再走开去推别的箱子）。
   *
   * 世界4 实测就是栽在这里：6 个白箱对 7 个白目标，前 6 个白目标填完之后
   * 剩下的白目标 (6,2) 没有任何空闲白箱可用，只能等头走过去；但按"可接近度"
   * 排序它排在前面，于是段循环先去"填"它 —— 填不动就降级去动红/紫锚点，
   * 把 A 房间的拓扑钉死，剩下 3 个目标全部锁死（bestUnmet 永远停在 3）。
   *
   * 只在"完全没箱子可用"时才降级（而不是"目标数 > 箱数"就降级）：
   * 后者会把"还有箱子可用、只是排序靠前"的目标也压到最后，反而拖慢普通关。
   * 差一个箱子的情况会自己收敛 —— 箱子填完最后一个可填目标后，
   * 该色的可调配箱数自然变成 0，下一轮就正确降级了。 */
  const freeBox = {};
  for(const b of a.boxes){
    if(boxCommitted(ctx, b)) continue;
    freeBox[b.color] = (freeBox[b.color] || 0) + 1;
  }
  const headOnly = (color)=> color === 'white' && !(freeBox['white'] > 0);

  const goals = [];
  for(const t of a.targets){
    const reachable = !ctx.hasWB || roomReachable(ctx, a, t.roomId);
    const inRoom = a.boxes.some(b => b.color === t.color && b.roomId === t.roomId);
    let kind, tier;
    if(!reachable){ kind = 'door'; tier = 0; }
    else if(!inRoom){ kind = 'transit'; tier = 1; }
    else if(headOnly(t.color)){ kind = 'head'; tier = 9; }
    else if(t.roomId !== startRoom){ kind = 'fill'; tier = 2; }
    else if(anchorColors.has(t.color)){
      /* 起始房外还有目标 → 硬排除（见上面的说明）。
       * 否则和普通目标同档，只按"可接近度"排序 —— 不能再往后压。
       * 世界4 实测：把紫目标 A(6,3) 压到最后，白箱会先占掉 (6,1)/(6,2)，
       * 紫箱再也推不到 (6,3)（(6,1) 左边是边界、(6,0) 也是边界，一动不能动），
       * 最后一个目标永远做不到。锚点目标要防的是**拓扑**被钉死，
       * 而"外面还有目标"这条已经覆盖了拓扑风险，空间顺序交给可接近度即可。 */
      if(outsideLeft) continue;
      kind = 'fill'; tier = 3;
    }
    else { kind = 'fill'; tier = 3; }
    goals.push({ t, kind, tier, open: targetOpenness(ctx, t),
                 d: goalDistance(ctx, off, st, a, t), door: kind === 'door' });
  }
  /* orderMode：'near' 先填贴边/角落（可接近度小的先做），'far' 反过来。
   * 两种都有反例：世界4 里 (6,6) 既需要早填（否则被别的东西堵住推位），
   * 又需要晚填（它正是把紫箱推到 (6,3) 的站位）。所以上层用组合重试，
   * 两种顺序各跑一遍，谁先通关用谁。 */
  const far = opts && opts.orderMode === 'far';
  goals.sort((p,q)=>
    p.tier !== q.tier ? p.tier - q.tier :
    p.open !== q.open ? (far ? q.open - p.open : p.open - q.open) :
    p.d - q.d);
  return goals;
}

function solveFocus(ctx, opts){
  opts = opts || {};
  const t0 = Date.now();
  const maxMs = opts.maxMs || 20000;
  const segMs = opts.segMs || 4000;
  const segDepth = opts.segDepth || 80;
  const width = opts.width || 1200;
  const maxSegs = opts.maxSegs || 24;
  const off = worldOffsets(ctx);

  let st = opts.startState || E.initialState(ctx);
  const moves = opts.prefixMoves ? opts.prefixMoves.slice() : [];
  const segLens = [];
  let bestUnmet = analyze(st).unmet;
  let regress = 0;
  let nodes = 0;
  /* 上一段刚开的门对应哪个目标。见下方注释：同一时刻只能开一扇门，
   * 所以开门之后必须立刻把货送进去，不能转去开第二扇。 */
  let pending = null;

  /* 粗阶段：先把"还剩多少个目标"整体压下来，再逐目标收尾。
   *
   * 为什么需要这一步（实测世界4）：
   *   全局推箱 beam 在 5 秒内就能把 unmet 从 11 压到 4，而且那时 A-C / A-D 同时通；
   *   但从 unmet=4 再往下需要几十推的精确顺序，全局 beam 的打分（unmet 主导）
   *   在这个阶段已经没有梯度，层数一深就把那条分支淘汰掉了。
   *   反过来，纯分段规划从 unmet=11 起步时，每段都要自己完成"开门+搬运"，
   *   深度需求远超单段预算。
   * 所以按"粗到细"分工：全局 beam 负责把目标数压到少数几个（这一段它有梯度），
   * 分段规划负责最后几个目标的精确顺序（这一段它每段只做一件事）。
   * 阈值只看 unmet 数，不看关卡身份。 */
  /* 粗阶段目标数阈值。不能定得太小：世界4 有 6 个白箱对 7 个白目标，
   * 要求"头不在目标格上"之后，白目标天然会剩 1 个没填，加上红/紫/蓝/绿，
   * 下限就是 5。所以取 6 —— 比下限略宽，粗阶段才做得完。 */
  const coarseK = opts.coarseUnmet == null ? 2 : opts.coarseUnmet;
  if(opts.coarse !== false && st.bodyColors.length === 0 && pushSpaceOk(ctx)){
    const a0c = analyze(st);
    if(coarseUnmet(ctx, a0c) > coarseK){
      const coarseMs = Math.round(maxMs * (opts.coarseShare == null ? 0.85 : opts.coarseShare));
      const cf = pushBeamToGoal(ctx, st, (ss, aa)=>{
        if(coarseUnmet(ctx, aa) > coarseK) return false;
        /* 收尾状态必须"所有目标房间都可达"。
         * 只看 unmet 会掉进陷阱：世界4 实测 unmet 掉到 4 的那个状态里，
         * 玩家被自己摆的箱子围在左下角（只有 2 个合法走法），C/D 两个房间
         * 一个都没连上 —— 这种状态 unmet 好看，但一步都推不动，
         * 交给分段规划只会立刻卡死。 */
        for(const t of aa.targets) if(!roomReachable(ctx, aa, t.roomId)) return false;
        /* 头踩在目标格上要分两种：
         *   (a) 该色还有可调配的箱子 → 头只是"临时踩上去"，一走开就弄脏，
         *       交给分段规划只会被"不许倒退"的约束拦死（世界4 早期就是这样全盘卡住的）；
         *   (b) 该色已经没有任何可调配箱子 → 这个目标**只能由头站**，
         *       头站上去就是它的最终归宿，应当接受。
         * 世界4 实测粗阶段最好的那个前沿就是 (b)：白箱 6 个全部归位、头站在
         * 最后一个白目标 (1,2) 上，只剩紫/红/蓝/绿四个目标 —— 但被一刀切的
         * "头不许在目标格"挡掉，于是粗阶段白白搜满整个预算却不肯交卷。 */
        const ht = targetColorAt(ctx, ss.head);
        if(ht && (freeBoxMap(ctx, aa)[ht] || 0) > 0) return false;
        /* 不许把箱子留成"只能沿一条没有同色目标的线滑动"的死局。
         * 世界4 实测粗阶段就是这么把紫锚点推进 A 第 6 行、把 D 白箱推进 D(3,2) 的，
         * 之后这两个箱子永远到不了目标，unmet 卡在 3 再也下不去 —— 状态本身无解，
         * 不是搜索深度问题。见 deadBoxCount 的说明。 */
        if(opts.coarseDeadCheck !== false && deadBoxCount(ctx, ss, aa) > 0) return false;
        return true;
      }, {
        maxMs: coarseMs,
        width: opts.coarseWidth || 700,
        maxDepth: opts.coarseDepth || 150,
        macroK: opts.macroK || 4,
        /* 主项用 coarseUnmet 而不是 unmet：粗阶段不该被"顺手填了个起始房锚点目标"
         * 这种假进展带偏（那种目标必须留到最后，见 coarseUnmet 的说明）。
         * `coarseDeadPen` 默认 0（只留验收条件、不放进打分）：deadBoxCount 要为每个
         * 候选状态重建一次世界箱索引，宽度 700 的一层是上万次全盘扫描 ——
         * 实测惩罚项开到 45 反而把粗阶段拖死（预算内一次都没交卷），开到 0 才跑得动。 */
        score: (aa, ss, ml)=> 14*coarseUnmet(ctx, aa) + aa.disc + aa.hPush + aa.hDist + aa.hBox
                             + ml * 0.2
                             + (opts.coarseDeadPen || 0) * deadBoxCount(ctx, ss, aa),
      });
      if(cf){
        for(const m of cf.moves) moves.push(m);
        st = cf.state;
        segLens.push(cf.moves.length);
        if(cf.win || E.isWin(st)){
          return { status:'solved', steps:moves.length, moves, optimal:false,
                   stats:{ nodes, ms:Date.now()-t0, method:'focus', segments:segLens.length, segLens } };
        }
      }
    }
  }

  for(let seg = 0; seg < maxSegs; seg++){
    if(E.isWin(st)){
      return { status:'solved', steps:moves.length, moves, optimal:false,
               stats:{ nodes, ms:Date.now()-t0, method:'focus', segments:segLens.length, segLens } };
    }
    if(Date.now() - t0 > maxMs) break;

    const a0 = analyze(st);
    if(a0.supplyShort || !a0.targets.length) break;

    /* 收尾特例：只剩一个白色目标时，头自己站上去就算完成。
     * 这是机制决定的 —— 白色实体包含玩家自己；长度为 1 时走路不会拖拽身体，
     * 也不会把别的格子弄脏（没有别的未完成目标了），所以"走过去"就是合法收尾。
     * 世界4 的 6 个白箱对 7 个白目标，最后一个必然要靠头去站。 */
    if(st.bodyColors.length === 0 && a0.unmet === 1 && a0.targets[0].color === 'white'){
      const t1 = a0.targets[0];
      const wm = walkToCellMoves(ctx, st, t1.roomId, t1.x, t1.y);
      if(wm){
        for(const m of wm){ const rr = E.step(st, m); if(!rr || rr.dead) break; st = rr.state; moves.push(m); }
        segLens.push(wm.length);
        if(E.isWin(st)){
          return { status:'solved', steps:moves.length, moves, optimal:false,
                   stats:{ nodes, ms:Date.now()-t0, method:'focus', segments:segLens.length, segLens } };
        }
      }
    }

    /* 推箱空间是否可用：要求"没有身体拖拽"（长度 1）且没有推箱空间不建模的机制。 */
    const canPushSpace = st.bodyColors.length === 0 && pushSpaceOk(ctx);
    /* 当前未完成目标分布在几个房间里（用于决定要不要加"房间保护"）。 */
    const a0Rooms = (()=>{ const m = new Set(); for(const t of a0.targets) m.add(t.roomId); return m.size; })();
    /* 头此刻是不是站在一个"只有头能填"的目标格上（该色已无可用箱子）。
     * 是的话，头一动 unmet 就会 +1 —— 这不是倒退，是"头先去干别的活、最后再回来站"。
     * 世界4 实测：粗阶段交出时头正站在白目标 (1,2) 上，之后每一段的第一步都会
     * 让 unmet 4→5，被"不许倒退"的约束全部剪掉，于是 4 个目标一个都做不动。 */
    const headHoldColor = targetColorAt(ctx, st.head);
    const headHold = !!(headHoldColor && (freeBoxMap(ctx, a0)[headHoldColor] || 0) === 0);
    /* 已填好的目标格，按"目标房间"过滤后作为段内不变量（见下方使用处）。 */
    const coveredAtStart = allTargets(ctx).filter(t => targetCovered(st, t));

    /* 段目标排序。三级，全部由世界箱机制推出，不含任何关卡身份判断：
     *
     *   tier 0 目标房间此刻不可达 —— 机制上填不到，必须先开门（挪连接件）；
     *   tier 1 目标在别的房间 —— 能填就尽早填，因为门随时会被下一次重排关掉；
     *   tier 2 目标在起始房间、颜色不是锚点色 —— 顺手做，不影响拓扑；
     *   tier 3 目标在起始房间、颜色是锚点色 —— **最后做**。
     *
     * tier 3 的道理是 frozenPos 的刷新规则：世界箱只在起始房间里刷新 frozenPos，
     * 一旦它停在起始房间的某个目标上不动了，这个锚点的 frozenPos 就永久固定在
     * 那一格，房间邻接关系跟着钉死。世界4 的红目标在 A(6,6)、紫目标在 A(6,3)，
     * 红/紫恰好就是 A/D 的锚点；先填它们，A 就跟 B/C/D 全断开，蓝绿再也送不出去。
     * 反过来，停在**非**起始房间的目标上不会改拓扑（frozenPos 早已冻结），
     * 所以这条只对起始房间的目标生效 —— 这是机制差异，不是经验规则。 */
    let goals;
    /* pending 可能已经失效：目标被前面的段顺手填掉了，或者房间被关回去了。
     * 只要它不在当前 targets 里就丢掉，避免拿一个已完成的格子反复做无用段。 */
    if(pending && !a0.targets.some(t => t.roomId === pending.roomId && t.x === pending.x && t.y === pending.y)){
      pending = null;
    }
    if(pending && !roomReachable(ctx, a0, pending.roomId)){
      /* 门又被关回去了：这一轮重新按"不可达优先"排序，pending 作废。 */
      pending = null;
    }
    if(pending){
      goals = [{ t: pending, kind:'fill', tier: -1, d: 0, door: false }];
    } else {
      goals = buildFocusGoals(ctx, a0, st, off, opts);
    }

    /* 段预算：总时间均分给剩余目标，但每段至少 1.2 秒、至多 segMs。
       这样目标多时每段短、目标少时每段长。 */
    const remainMs = maxMs - (Date.now() - t0);
    const perGoal = Math.max(1200, Math.min(segMs, remainMs / Math.max(1, goals.length)));

    let segRes = null;
    let segGoal = null;
    for(const g of goals){
      if(segRes) break;
      if(Date.now() - t0 > maxMs) break;
      /* 头收尾目标：只有"它已经是最后一个目标"时才有意义（上面那个 unmet===1 的
       * 分支会处理）。这里直接跳过 —— 拿一个段去"走过去"然后再走开去推别的箱子，
       * 纯属浪费段预算，而且会把 pending 语义搅乱。 */
      if(g.kind === 'head') continue;
      /* 逐级加宽加深：同一个目标先用窄 beam 试（便宜、够用的时候一步到位），
         失败再放大。实测世界3 的最后 1 个目标需要绕很远的路，
         窄 beam 会把那条"先往反方向走"的分支剪掉，加宽后才留得住。
         开门段要更深：把锚点推到与另一个锚点相邻，往往要绕到它背后推几十步。 */
      const tiers = g.door
        ? [
            { w:width * 2, d:segDepth * 2, ms:perGoal * 2 },
            { w:width * 5, d:segDepth * 4, ms:Math.max(perGoal * 3, remainMs * 0.5) },
          ]
        : [
            { w:width,       d:segDepth,       ms:perGoal },
            { w:width * 3,   d:segDepth * 2,   ms:perGoal * 3 },
            { w:width * 6,   d:segDepth * 3,   ms:Math.max(perGoal * 4, remainMs * 0.6) },
          ];
      for(const tier of tiers){
        const leftMs = maxMs - (Date.now() - t0);
        if(leftMs < 400) break;
        const kind = g.kind;
        const needDoor = kind === 'door';
        let r;
        if(canPushSpace){
          /* 推箱空间：把"绕到箱子背后"折叠成一步。
           * 只要求"这一段达成这一件事"，因此段内深度需求很低。 */
          const gt = g.t;
          const roomIdx = needDoor ? ctx.order.indexOf(gt.roomId) : -1;
          r = pushBeamToGoal(ctx, st, (ss, aa)=>{
            if(needDoor){
              const sig = aa.topoSig || '';
              return sig.length > roomIdx && sig.charAt(roomIdx) !== 'x';
            }
            if(kind === 'transit'){
              /* 目标：这间房里出现了该色箱子（不要求压上目标格） */
              return aa.boxes.some(b => b.color === gt.color && b.roomId === gt.roomId);
            }
            if(aa.stuck) return false;
            for(const tt of aa.targets){
              if(tt.color === gt.color && tt.roomId === gt.roomId &&
                 tt.x === gt.x && tt.y === gt.y) return false;
            }
            return true;
          }, {
            maxMs: Math.min(tier.ms, leftMs),
            width: Math.max(200, Math.round(tier.w / 3)),
            maxDepth: Math.max(40, Math.round(tier.d)),
            /* 房间保护只在"目标跨多个房间"时才有意义：只剩一个房间的目标时，
             * 该保护的集合是空的，加上去反而会把"必须先挪开旁边那个箱子"的合法推法
             * 全部拦掉（世界4 收尾时红/紫两个箱子贴在一起，必须先把紫箱挪开）。 */
            /* 本段结束时未完成数不许比段初更大 —— 不许把已经填好的目标弄脏。
             * 这一条现在安全了：粗阶段保证了"头不在目标格上"，所以不会出现
             * "头一动就把自己脚下那格弄脏"的误杀。 */
            /* 单房间收尾允许 +1 的临时倒退：最后的红/紫两个箱子常常贴在一起，
             * 必须先把其中一个挪开才能推另一个，这一步会短暂地让未完成数 +1。
             * 跨房间时不给这个余量 —— 跨房间倒退没有正当理由。
             * 头站在"只有头能填"的目标格上时再 +1：头得先走开去干活，最后再回来。 */
            maxUnmet: a0.unmet + (a0Rooms <= 1 ? 1 : 0) + (headHold ? 1 : 0),
            /* 头脚下那个"只有头能填"的目标不算不变量：头必须能走开去干别的活。 */
            mustKeepCovered: coveredAtStart.filter(t => t.roomId !== g.t.roomId &&
              !(headHold && t.roomId === st.head.roomId && t.x === st.head.x && t.y === st.head.y)),
            protectRoom: (needDoor || a0Rooms <= 1) ? null : g.t.roomId,
            maxOutsideUnmet: (needDoor || a0Rooms <= 1) ? Infinity
              : a0.targets.reduce((n, tt)=> n + (tt.roomId === g.t.roomId ? 0 : 1), 0)
                + (headHold ? 1 : 0),
            /* 打分必须盯着"本段这一件事"，不能盯全局 unmet。
             * 世界4 实测：段目标是"把一个白箱推进 B 房间"，但 beam 顺手在 A 里
             * 填了三个白目标，unmet 从 11 掉到 8，打分一路领先 ——
             * 真正该走的那条"把箱子搬过通道"的分支被挤掉，段永远完不成。 */
            score: needDoor
              ? (aa, ss, ml)=> aa.disc * 3 + aa.strand * 4 + ml * 0.3
              : (aa, ss, ml)=> goalDistance(ctx, off, ss, aa, gt) * 3
                             + aa.unmet * 1.5 + aa.disc * 1.0 + ml * 0.3,
          });
          if(r) r.door = needDoor;
        } else {
          r = beamToTarget(ctx, st, g.t, {
            maxMs: Math.min(tier.ms, leftMs),
            width: Math.round(tier.w), maxDepth: Math.round(tier.d),
            baseUnmet: a0.unmet,
            goalRoom: needDoor ? g.t.roomId : null,
            goalTarget: (needDoor || kind === 'transit') ? null : g.t,
            goalBoxRoom: kind === 'transit' ? g.t.roomId : null,
          });
        }
        if(r){ segRes = r; segGoal = g; break; }
      }
    }
    if(!segRes){
      if(__proc.env.FOCUS_DEBUG === '1'){
        console.error('[focus] 所有目标都做不动，停在这里。拓扑=' + a0.topoSig);
        for(const rid of ctx.order){
          const rr = st.rooms[rid];
          const lines = [];
          for(let y=0;y<rr.h;y++){
            let ln = '';
            for(let x=0;x<rr.w;x++){
              const o = rr.objs[y][x], t = rr.terr[y][x], e = E.entityAt(st, rid, x, y);
              let ch = '.';
              if(t && t.t === 'wall') ch = '#';
              else if(t && t.t === 'target') ch = '*';
              if(o && o.o === 'worldbox') ch = 'W';
              else if(o && o.o === 'box') ch = 'b';
              if(e) ch = (e.type === 'head') ? 'H' : 'o';
              ln += ch;
            }
            lines.push('        ' + ln);
          }
          console.error('      room ' + rid + (rid === st.head.roomId ? ' <-head' : ''));
          for(const l of lines) console.error(l);
        }
      }
      break;
    }

    for(const m of segRes.moves) moves.push(m);
    st = segRes.state;
    nodes += segRes.moves.length * 4;
    segLens.push(segRes.moves.length);

    if(segRes.win){
      return { status:'solved', steps:moves.length, moves, optimal:false,
               stats:{ nodes, ms:Date.now()-t0, method:'focus', segments:segLens.length, segLens } };
    }
    /* 开门段 / 运箱段成功 → 下一段强制把那个目标填掉。
     * 非开门段成功 → pending 已经完成（或被顺手填掉），清空。 */
    if(segRes.door || (segGoal && segGoal.kind === 'transit')){
      pending = segGoal ? segGoal.t : null;
    } else {
      pending = null;
    }
    const nowUnmet = analyze(st).unmet;
    if(__proc.env.FOCUS_DEBUG === '1'){
      const aa = analyze(st);
      console.error('[focus] 段' + (segLens.length) + (segRes.door ? ' [门]' : '') +
        ' 目标=' + (segGoal ? segGoal.t.color + '@' + segGoal.t.roomId + '(' + segGoal.t.x + ',' + segGoal.t.y + ')' : '?') +
        ' 拓扑=' + aa.topoSig +
        ' 剩余目标 ' +
        aa.targets.map(t => t.color + '@' + t.roomId + '(' + t.x + ',' + t.y + ')').join(' ') +
        '　同色实体 ' + Object.keys(aa.ent).map(c => c + ':' + aa.ent[c].length).join(',') +
        '　豆 ' + Object.keys(aa.beans).map(c => c + ':' + aa.beans[c].length).join(','));
    }
    if(nowUnmet > bestUnmet) regress++;
    else { bestUnmet = Math.min(bestUnmet, nowUnmet); regress = 0; }
    if(regress >= 3) break;   /* 在目标之间来回拉锯，及时止损 */
  }

  /* 收尾：只剩一两个目标时，直接用一个宽的推箱搜索冲通关。
   *
   * 为什么单开这一步：分段规划是"一次一个目标"的贪心，最后两个目标往往
   * 互相卡位（世界4 的红目标 (6,6) 正是把紫箱推到 (6,3) 的站位）。
   * 这时候剩余子问题很小（几十推），但需要"整体一起看"。
   * 收尾搜索的目标就是通关本身，所以不可能把已完成的目标弄脏 ——
   * 不需要任何额外不变量。 */
  const tailUnmet = analyze(st).unmet;
  if(tailUnmet > 0 && tailUnmet <= 2 && st.bodyColors.length === 0 && pushSpaceOk(ctx)){
    const tailMs = Math.max(1500, maxMs - (Date.now() - t0));
    const tr = pushBeamToGoal(ctx, st, ()=>false, {
      maxMs: tailMs, width: Math.max(800, width * 2), maxDepth: 160, macroK: 4,
    });
    if(tr){
      for(const m of tr.moves) moves.push(m);
      st = tr.state;
      segLens.push(tr.moves.length);
      if(tr.win || E.isWin(st)){
        return { status:'solved', steps:moves.length, moves, optimal:false,
                 stats:{ nodes, ms:Date.now()-t0, method:'focus', segments:segLens.length, segLens } };
      }
    }
  }

  return { status:'limit', steps:-1, moves:[], optimal:false,
           stats:{ nodes, ms:Date.now()-t0, method:'focus',
                   segments:segLens.length, segLens,
                   bestUnmet: analyze(st).unmet, finalState: st } };
}

/* ------------------------------ 两段式：前沿接续 ------------------------------ */
/**
 * 通用「收尾」策略，不含任何关卡知识：
 *   第一段用宽而多样的 beam 冲到「只差 k 个目标」的前沿；
 *   第二段从每个前沿状态重新起跑（小宽度、深深度、高 unmet 权重），
 *   把「最后几个目标的顺序问题」当成新的子问题求解。
 *
 * 为什么有效：紧供给关卡的前半段是「搬运/归位」，后半段才是「按颜色顺序穿过目标」，
 * 两种搜索偏好完全不同，混在一次 beam 里必然互相挤压。
 */
function solveStaged(ctx, opts){
  opts = opts || {};
  const t0 = Date.now();
  const maxMs = opts.maxMs || 60000;
  /* 阶段 1 的时长要**封顶**，不能按 maxMs 的比例线性放大。
     原因：stopXmet 生效时阶段 1 往往 100~600ms 就收敛完了（房间2 实测），
     根本不看 t1；但一旦某关迟迟压不到 stopXmet，t1 就会一路烧到 maxMs*0.45
     （60s 预算下就是 27s，实测检查3/对称2 直接吃掉 42s），
     把本来能靠 beam 解出来的预算全抢走 —— 那 4 关就是这样从解出变成超时的。
     所以这里取 min(比例值, 绝对上限)：收敛快的不受影响，收敛不了的及时止损。 */
  const t1 = Math.max(1500, Math.min(
    Math.round(maxMs * (opts.split == null ? 0.45 : opts.split)),
    opts.stage1Cap == null ? 9000 : opts.stage1Cap));

  const f1 = solveBeam(ctx, {
    width: opts.width || 3000, maxDepth: opts.depth || 340, maxMs: t1,
    diverse: true, wUnmet: opts.wUnmet || 10, wTour: opts.wTour == null ? 0.6 : opts.wTour,
    wSum: opts.wSum == null ? 0.6 : opts.wSum, wBox: opts.wBox, wWaste: opts.wWaste,
    noise: opts.noise || 0, frontierK: opts.frontierK || 48,
    /* 结构性收敛点：**默认关闭**，只有调用方显式传 stopXmet 才启用。
       不能设默认值 —— 一旦默认开启，所有走 staged 的关卡前沿形态都会改变，
       原本能靠时间截断拿到解的那几关会整体偏移（实测检查2/检查3/对称2 全挂）。
       只在"先探测出前沿形态合适"的分支里显式打开。 */
    stopXmet: opts.stopXmet,
    startState: opts.startState, prefix: opts.prefix,
  });
  if(f1.status === 'solved') return f1;

  /* 门控：requireConverge 为真时，只有阶段 1 真的撞到结构性收敛点才继续第二阶段。
   *
   * 为什么需要这道门：两段式只在「前半段搬运、后半段按顺序穿目标」这类关卡上有效，
   * 而这类关卡的特征就是阶段 1 能很快压到 stopXmet（房间2 实测 100~250ms 就收敛）。
   * 反过来，如果一关压不下去，前沿就只是被时间砍断的浅状态，拿它们接续是纯浪费 ——
   * 实测检查2/检查3/世界1/对称2 就是这样被 staged 白吃 15~29 秒，
   * 原本靠 beam 切片 29~50 秒能解出来的关，直接变成超时未解。
   * 有了这道门，不收敛的关卡在 staged 上只花掉一次廉价探测（几个毫秒到几百毫秒）。 */
  if(opts.requireConverge && !f1.stats.converged){
    return { status:'limit', steps:-1, moves:[], optimal:false,
             stats:{ nodes:(f1.stats.nodes||0), ms:Date.now()-t0, method:'staged',
                     bestUnmet: f1.stats.bestUnmet, frontier:0, frontierTried:0,
                     skipped:'no-converge', stage1Ms:f1.stats.ms } };
  }

  /* 第二阶段的起点排序：**不是单纯按 unmet 升序**。
     实测（房间 · 第2关，48 条前沿，逐条 6 秒窗口逐条扫）：
       能走通的只有索引 22~25 这 4 条连续分支，其余 44 条全是死胡同。
     更关键的一条：**全部 48 条的 path 长度都等于阶段 1 的 maxDepth（340）**——
     也就是说这些前沿不是在「接近目标处自然收敛」，而是被深度上限一刀截断的。
     被截断的 unmet=2 看着近，其实还差几十步；能走通的那几条反而在 unmet=4 段。
     所以这里按「unmet 分层后层内交错」排序：每层都提几条上来，
     让每一段（尤其是中后段）都有机会先被试到，而不是被头部占满预算。 */
  /* 阶段 2 的消费顺序：**从 unmet 高的一端往里收**，而不是从低的一端往外撒。
   *
   * 这条反直觉的结论来自实测（房间 · 第2关，stopXmet 导出的稳定前沿 21 条）：
   *   前沿 unmet 分布 = [3,4,5,5,5,5,5,5,6,6,6,...]（约 13 条是 unmet=6）
   *   逐条扫描的命中：idx 8/9/11/12 —— **全部落在 unmet=6 这一段**；
   *   unmet=3/4/5 的那些（idx 0~7）一条都没解出，而且各自要烧 2.3~4.8 秒。
   * 按 unmet 升序消费时，前 8 条就吃掉约 21 秒且必然全灭，真正能解的
   * unmet=6 段还排在后面 —— 这正是这一关稳定 0/4 失败、卡满 60 秒的原因。
   *
   * 为什么 unmet 大的反而更容易接：阶段 1 的 beam 是「按 unmet 压榨」推进的，
   * unmet 小的那些分支已经把好走的目标都吃掉了，剩下的都是互相牵制的死结；
   * 而 unmet 略大的分支还保留着「换一种搬运次序」的余地，第二段的
   * 小宽度高 unmet 权重搜索正好需要这种余地。
   *
   * 所以这里按 unmet **降序**分层、层内按 h 升序，交错取。
   * 每一条仍然只给很短的时间片（见下面的轮转逻辑），解不出就立刻让位。
   */
  const rawFr = (f1.frontier || []).slice();
  const byUnmet = new Map();
  for(const n of rawFr){
    const k = n.unmet;
    if(!byUnmet.has(k)) byUnmet.set(k, []);
    byUnmet.get(k).push(n);
  }
  for(const arr of byUnmet.values()){
    arr.sort((a,b)=> (a.h == null ? 1e9 : a.h) - (b.h == null ? 1e9 : b.h));
  }
  const layers = Array.from(byUnmet.keys()).sort((a,b)=>b-a).map((k)=>byUnmet.get(k));
  const fr = [];
  for(let r = 0; fr.length < rawFr.length && r < 64; r++){
    for(const arr of layers){
      if(r < arr.length) fr.push(arr[r]);
    }
  }
  let bestUnmet = f1.stats.bestUnmet;
  const perMs = opts.perMs || 6000;
  let tried = 0;

  /* 前沿形态门控：**只在前沿「少而深」时才继续第二阶段**。
   *
   * 这条规则来自 5 个慢关的实测对比（stopXmet=5 导出的前沿）：
   *   房间2   fr=9  reach=15  → 第二阶段能解（141 步）
   *   检查3   fr=18 reach=14  → 解不出，白吃 42 秒
   *   对称2   fr=43 reach=15  → 解不出，白吃 42 秒
   *   检查2   fr=2  reach=1   → 解不出（根本没展开）
   *   世界1   fr=2  reach=3   → 解不出（根本没展开）
   *
   * 为什么这三类要区别对待：
   *   - 前沿太少（fr<4）：说明 beam 一两层就撞到 stopXmet，根本没有"前半段搬运"
   *     这个过程可分，第二阶段无从接续；
   *   - 前沿太多（fr>12）：说明大量等价分支被同时保留，beam 没有收敛到漏斗口，
   *     逐条试等于把预算平摊给一堆随机分支；
   *   - 只有「少而深」才说明存在真正的收敛漏斗：少量分支走到了较深的位置，
   *     后面差的只是"最后几个目标的顺序"，这正是第二阶段擅长的事。
   *
   * 门控成本很低：不满足时 stage1 已经跑完（通常几百毫秒），直接返回。
   * 这比"先给 42 秒试试看"便宜两个数量级。 */
  if(opts.frontierGate){
    /* 前沿数上限默认 12 —— 这个数字是拿「被墙钟截断的前沿」调出来的：
     * 截断前沿的条数取决于 CPU 速度，条数多意味着 beam 没收敛到漏斗口。
     *
     * 但**结构收敛**（stopXmet 命中）导出的前沿是另一回事：条数由关卡结构决定，
     * 与机器快慢无关；此时"条数多"不等于"没收敛"，只说明漏斗口本身就宽。
     * 所以收敛前沿允许 opts.gateMax 单独给上限（实测绵延8 收敛后是 19 条、
     * 推进 33 层，19 条全部落在真正的漏斗口上，逐条接续 8 秒内必中）。 */
    const gateMax = opts.gateMax == null ? 12 : opts.gateMax;
    const okCount = fr.length >= 4 && fr.length <= gateMax;
    const okDepth = (f1.stats.reached || 0) >= 8;
    if(!okCount || !okDepth){
      return { status:'limit', steps:-1, moves:[], optimal:false,
               stats:{ nodes:(f1.stats.nodes||0), ms:Date.now()-t0, method:'staged',
                       bestUnmet, frontier:fr.length, frontierTried:0,
                       skipped: okCount ? 'too-shallow' : 'frontier-shape',
                       reached:f1.stats.reached, stage1Ms:f1.stats.ms } };
    }
  }

  /* **并行**消费第二阶段：默认开启。
   *
   * 为什么必须并行：这些前沿分支彼此完全独立，串行逐条试的话，
   * 每条失败都要占满 3~5 秒（房间2 实测 9 条里只有 1~2 条能走通，
   * 前 8 条要吃掉约 21 秒才轮到能解的那条）。
   * 并行之后 6 个 worker 同时开工，全部前沿一轮覆盖 ≈ 4~6 秒，
   * 而且失败也只用掉这一段，剩下的预算仍然留给切片阶段。
   *
   * 这不违反"不复用历史解"：worker 跑完即弃，不落盘、不跨关传递，
   * 每条分支的搜索路径与串行版完全一致，只是墙钟时间摊到多核上。 */
  const wantWorkers = opts.workers == null ? WORKER_N : opts.workers;
  const workers = Math.max(1, Math.min(wantWorkers, Math.max(1, fr.length)));
  /* 阶段2 的执行方式：**热串行** 还是 **冷并行**，由调用方按形态选。
   *
   * 实测依据（世界5，48 条前沿、每条上限 7 秒、width=700）：
   *   热 ctx 串行：4/4 命中，命中位置 idx 1 / 23 / 24 / 24，净工作量 39~45 秒
   *   冷 ctx 并行：约 1/6 命中（3 个 worker，每个 ctx 全新、还要抢 4 核）
   * 同一批分支、同样的搜索参数，差别只在 ctx 是不是热的 —— 而 beam 的
   * 每层打分都要调 analyze()，它依赖 ctx 上的距离场 / 邻接索引缓存。
   * 冷 ctx 每个状态都要重算一遍，实测慢约 10 倍（12.9s vs 131.8s）。
   *
   * 所以：**并行并不总是更快**。当分支本身就要跑几十秒时，
   * 一个热 ctx 串行扫完反而比 3 个冷 ctx 各扫一部分更早命中 ——
   * 因为并行版每个 worker 都要为同一份缓存付一次冷启动，且互相抢核。
   * 这里不预设哪种更快，交给调用方（按形态）决定；默认仍走并行。 */
  if(opts.phase2 === 'serial-hot'){
    let bestUnmetS = bestUnmet;
    /* 消费顺序必须与实测命中的那次扫描**完全一致**：按 h 降序。
     *
     * fr 传进来时是「按 unmet 分层交错」的顺序（那是给并行版做均匀覆盖用的），
     * 但串行热扫的实测数据明确显示命中集中在 h 大的尾部：
     *   48 条前沿、每条上限 7 秒、h 降序 -> 命中 idx 1 / 23 / 24 / 24，4/4
     * 而按 unmet 分层顺序扫，前三轮同样预算全部 limit（0/3）。
     * 所以这里必须重排，不能沿用 fr 的顺序。 */
    const order = fr.slice().sort((a, b) =>
      (b.h == null ? -1e9 : b.h) - (a.h == null ? -1e9 : a.h));
    /* 每条的时间上限 = perMs（默认 7000）。**不要**用「剩余/剩余条数」去压它 ——
     * 那样 48 条 × 50 秒会算出 ~2000ms，再被下限抬到 3000ms，
     * 而实测能走通的分支需要 5~7 秒，3000ms 一律中途被砍（这正是 0/3 的原因）。
     * 分支自然跑干会提前返回（实测多数 0.2~3.4 秒），所以「给足上限」的实际
     * 成本远低于 48×7 秒：命中在 idx 23 时净工作量也只有 40~45 秒。 */
    const capMs = opts.perMs || 7000;
    for(let i = 0; i < order.length; i++){
      const remainMs = maxMs - (Date.now() - t0) - 300;
      if(remainMs < 900) break;
      const node = order[i];
      const ms = Math.min(capMs, remainMs);
      if(ms < 900) break;
      tried++;
      const r2 = solveBeam(ctx, {
        startState: node.state, prefix: node.path, frontierK: 0,
        width: opts.w2 || 700, maxDepth: opts.d2 || 220, maxMs: ms,
        diverse: !!opts.diverse2,
        wUnmet: opts.wUnmet2 || 16, wTour: opts.wTour2 == null ? 0.9 : opts.wTour2,
        wSum: opts.wSum2 == null ? 0.35 : opts.wSum2,
        wBox: opts.wBox2, wWaste: opts.wWaste2,
        noise: opts.noise2 == null ? 0.8 : opts.noise2,
      });
      if(__proc.env.DEBUG_SH){
        console.error(`[sh] #${i} h=${(node.h||0).toFixed(1)} unmet=${node.unmet} `
          + `ms=${r2.stats.ms||0}/${ms} st=${r2.status} bu=${r2.stats.bestUnmet} `
          + `reach=${r2.stats.deepest||r2.stats.maxDepth||0}`);
      }
      if(r2.stats.bestUnmet != null && (bestUnmetS == null || r2.stats.bestUnmet < bestUnmetS))
        bestUnmetS = r2.stats.bestUnmet;
      if(r2.status === 'solved'){
        r2.stats.method = 'staged';
        r2.stats.phase2 = 'serial-hot';
        r2.stats.stage1Unmet = node.unmet;
        r2.stats.stage1Ms = f1.stats.ms;
        r2.stats.frontierTried = tried;
        return r2;
      }
    }
    return { status:'limit', steps:-1, moves:[], optimal:false,
             stats:{ nodes:(f1.stats.nodes||0), ms:Date.now()-t0, method:'staged',
                     bestUnmet:bestUnmetS, frontier:fr.length, frontierTried:tried,
                     phase2:'serial-hot', stage1Ms:f1.stats.ms } };
  }
  if(workers > 1 && fr.length > 1){
    const par = runStage2Parallel(ctx, fr, {
      workers,
      perMs: opts.perMs2 || 6000,
      deadline: t0 + maxMs - 300,
      stage1Ms: f1.stats.ms,
      lb: opts.lb,
    });
    tried += par.tried;
    if(par.best){
      par.best.stats.method = 'staged';
      par.best.stats.stage1Unmet = par.best.stage1Unmet;
      par.best.stats.stage1Ms = f1.stats.ms;
      par.best.stats.frontierTried = tried;
      par.best.stats.workers = workers;
      return par.best;
    }
    if(par.bestUnmet != null && (bestUnmet == null || par.bestUnmet < bestUnmet)) bestUnmet = par.bestUnmet;
    return { status:'limit', steps:-1, moves:[], optimal:false,
             stats:{ nodes:(f1.stats.nodes||0), ms:Date.now()-t0, method:'staged',
                     bestUnmet, frontier:fr.length, frontierTried:tried, workers,
                     launched:par.launched, stage1Ms:f1.stats.ms } };
  }

  /* ------------------ 阶段 2：**轮转 + 递增时长**，不是逐条烧满 ------------------
   * 实测（房间 · 第2关，48 条前沿逐条给足时间扫）：
   *   能解的 7 条（idx 2 / 10 / 23~26 / 37）全都只需 **0.8~1.6 秒**；
   *   解不出的那 41 条也会在 1~4 秒内自然跑干（节点耗尽，不是被时间砍）。
   *   所以"每条给 7 秒"是纯粹的浪费：前 20 条死胡同就能把 42 秒预算吃光，
   *   而真正能解的那几条根本没轮到 —— 这就是房间2 稳定 0/4 失败的原因。
   *
   * 改成轮转：第 r 轮给每条 1s × r，一轮走完全部前沿再进下一轮。
   *   - 能解的 7 条在第 1 轮（1 秒）就全部命中，总墙钟 ≈ 几条 × 1s；
   *   - 解不出的那条每轮都会提前自然退出，不会占满配额；
   *   - 真正需要长搜的分支在后续轮里仍然拿得到时间（3s、6s...），不会饿死。
   * 这既不依赖历史解，也不改变任何一条搜索路径，纯粹是把同样的预算换个花法。
   */
  const baseMs = Math.max(400, opts.sliceMs2 || 1000);
  let round2 = 0;
  const spent = new Map();          /* idx -> 已经花掉的毫秒，避免重复轮转时重复跑满 */
  /* 每条分支必须自带续跑状态：轮转把一条分支的总预算切成 1s / 2s / 3s 多段，
     如果每段都从头重建 beam 前沿，那"需要连续 2.9 秒才能走通"的分支
     永远走不到 —— 每段都只往下推一两层就被时间砍掉，然后下一轮再从第 1 层重来。
     实测就是这样：手工一次给 3 秒能解出 141 步，轮转试了 75 次却一次都没解出来。
     resume 对象让同一分支跨轮接着上次的深度往下走，切段才真正等价于一次长跑。 */
  const resumes = new Map();
  while(Date.now() - t0 < maxMs - 300 && round2 < 12){
    let anyLeft = false;
    const budget = baseMs * (round2 + 1);
    for(let i = 0; i < fr.length; i++){
      if(Date.now() - t0 > maxMs - 300) break;
      const node = fr[i];
      const already = spent.get(i) || 0;
      if(already >= budget) continue;              /* 这一轮它的配额已经用完 */
      anyLeft = true;
      const ms = Math.min(budget - already, maxMs - (Date.now() - t0));
      if(ms < 300) break;
      tried++;
      let rs = resumes.get(i);
      if(!rs){ rs = {}; resumes.set(i, rs); }
      const r2 = solveBeam(ctx, {
        startState: node.state, prefix: node.path,
        resume: rs,
        frontierK: 0,            /* 阶段 2 不需要再导出前沿，省去一层去重开销 */
        width: opts.w2 || 700, maxDepth: opts.d2 || 200, maxMs: ms,
        diverse: !!opts.diverse2,
        wUnmet: opts.wUnmet2 || 16, wTour: opts.wTour2 == null ? 0.9 : opts.wTour2,
        wSum: opts.wSum2 == null ? 0.35 : opts.wSum2,
        wBox: opts.wBox2, wWaste: opts.wWaste2,
        noise: opts.noise2 == null ? 0.8 : opts.noise2,
      });
      spent.set(i, already + (r2.stats.ms || ms));
      if(rs.done){                       /* 这条分支已经自然跑干，不必再轮 */ spent.set(i, Infinity); }
      if(r2.status === 'solved'){
        r2.stats.method = 'staged';
        r2.stats.stage1Unmet = node.unmet;
        r2.stats.stage1Ms = f1.stats.ms;
        r2.stats.frontierTried = tried;
        r2.stats.frontierRound = round2;
        return r2;
      }
      if(r2.stats.bestUnmet != null && (bestUnmet == null || r2.stats.bestUnmet < bestUnmet))
        bestUnmet = r2.stats.bestUnmet;
    }
    if(!anyLeft) break;      /* 所有前沿都已经拿到本轮的配额，且都没解出 */
    round2++;
  }
  return { status:'limit', steps:-1, moves:[], optimal:false,
           stats:{ nodes:(f1.stats.nodes||0), ms:Date.now()-t0, method:'staged',
                   bestUnmet, frontier:fr.length, frontierTried:tried, frontierRound:round2 } };
}

/* --------------------------- 两段式第二段：并行分支探索 --------------------------- */
/**
 * 把「第二段的若干个前沿起点」分给几个 worker 同时跑。
 *
 * 为什么可行：第二段的每一次探索都是**完全独立**的（各自从自己的起点往下 beam），
 * 彼此不共享任何可变状态；而 beam 本身是确定性的（noise 用固定种子），
 * 所以并行结果与串行逐条试完全等价 —— 唯一的差别只是墙钟时间被摊到多核上。
 *
 * 与「记住老解」的本质区别：这里不产生任何可复用的历史数据，跑完即弃，
 * 不会把结果留到下一次求解，也不改变任何一条搜索路径。
 *
 * 实现上用 worker_threads + Atomics 做同步收齐：调用方拿到的一定是
 * 「所有 worker 都结束」之后的完整结果，不需要把 solve() 改成异步。
 */
function runStage2Parallel(ctx, seeds, o){
  const { Worker } = __wt;
  const n = Math.min(o.workers, seeds.length);
  if(n < 2) return { tried:0, best:null, bestUnmet:null };

  /* 状态对象里挂着 ctx，而 ctx 上挂着函数（距离场缓存等），
     不能直接 postMessage 给 worker —— 必须先拍成纯数据快照。
     ⚠ 这里有个极隐蔽的坑：Worker 构造时抛 DataCloneError 是**同步异常**，
     如果被 try/catch 吞掉，就会变成「worker 一个都没起，但代码看起来跑完了」，
     并行版永远找不到解还查不出原因。所以这里失败要往上抛，不许静默。 */
  const snapshot = (s)=>{
    const o = {};
    for(const k in s){
      if(k === 'ctx' || k === '_ctx') continue;
      const v = s[k];
      if(v === null || typeof v !== 'object'){ o[k] = v; continue; }
      try{ o[k] = structuredClone(v); }
      catch(e){ o[k] = JSON.parse(JSON.stringify(v)); }
    }
    return o;
  };
  let snapshots;
  try{
    snapshots = seeds.map((s)=>({ state: snapshot(s.state), unmet:s.unmet, path:s.path, h:s.h }));
    structuredClone(snapshots);          /* 提前验证：克隆不了就在这里报错，而不是静默空跑 */
  }catch(e){
    if(o.throwOnError) throw e;
    return { tried:0, best:null, bestUnmet:null };
  }

  /* ============ 同步机制：**共享内存交结果**，不依赖事件循环 ============
   *
   * 这里踩过一个很深的坑，记录下来避免以后再犯：
   * 最初的写法是「worker 用 postMessage 回结果 + exit 事件累加计数」，
   * 主线程用 Atomics.wait 睡眠等待。但 Atomics.wait 会把主线程**整个冻住**，
   * libuv 事件循环随之停摆 —— 于是 worker 的 message / exit 回调永远排不上队，
   * 计数永远到不齐，主线程只能一路睡到硬超时（实测每条 46.7 秒，白等）。
   *
   * 所以改成：worker 把结果直接写进 SharedArrayBuffer 的固定槽位，
   * 最后把「就绪位」置 1 并 notify；主线程只轮询这块内存，一个事件都不等。
   * 这样即使主线程被 Atomics.wait 冻住，结果照样拿得到。
   *
   * 槽位布局（每个 worker 一个槽）：
   *   ctrl[i*4+0] = 就绪位（0 未完成 / 1 完成）
   *   ctrl[i*4+1] = status（1 = 找到解）
   *   ctrl[i*4+2] = steps
   *   ctrl[i*4+3] = bestUnmet（-1 表示没有）
   *   moves 区：每槽独立的定长字节段，存 'U''D''L''R' 串
   */
  const SLOT = 4;
  const MAX_MOVES = 4096;
  const HDR_BYTES = n * SLOT * 4;
  const sab = new SharedArrayBuffer(HDR_BYTES + n * MAX_MOVES);
  const ctrl = new Int32Array(sab, 0, n * SLOT);
  const bytes = new Uint8Array(sab);
  const movesOff = (i)=> HDR_BYTES + i * MAX_MOVES;

  const seedT0 = Date.now();
  const live = new Set();
  const pack = [];
  for(let i=0;i<n;i++) pack.push([]);
  /* 起点的分配：**「分位交错」**，不是纯条带也不是纯轮转。
   *
   * 历史：最早是轮转（每个 worker 均匀摊），后来改成条带（第 1 个 worker 拿
   * [0,k)、第 2 个拿 [k,2k)）。条带的理由是"能走通的分支经常聚在第 20~30 位，
   * 让某个 worker 独占那一段"。这个理由对**房间2**成立，但对**世界5**不成立 ——
   * 逐条实测（48 条前沿、每条 8 秒）命中索引是 **35 / 38 / 44**，
   * 也就是全都挤在最后 1/4 段里；条带切分让这 3 条全归第 3 个 worker，
   * 而它还要先按 unmet/h 顺序扫完自己那 16 条（每条 7 秒 = 112 秒），
   * 预算根本不够 —— 于是表现成"同一关同样 70 秒，有时 27 秒解出、有时解不出"。
   *
   * 现在改成「分位交错」：把有序前沿按 n 等分成 n 个连续段，
   * 第 i 个 worker 拿**每一段的第 i 份**（即 i=0 拿 0%/33%/66% 各段头几条…）。
   * 这样任何 1/4 区段里只要能解的分支存在，就一定有某个 worker 覆盖到，
   * 而每个 worker 内部仍保持"从前到后"的原始顺序（不破坏 h 递降的语义）。
   *
   * 这也顺带解决了"能解的分支可能是连续几条"的情况：连续几条会被分到
   * 同一段的不同分位，依然由同一个 worker 顺序试到，不会被打散。 */
  const per = Math.ceil(snapshots.length / n);
  snapshots.forEach((s, i)=>{
    const band = Math.min(n - 1, Math.floor(i / per));   // 落在第几段
    pack[band].push(s);
  });
  /* 把每段再按 worker 数做一次"分位"摊平：段内第 j 条归 worker (j % n)。
   * 这样每个 worker 都拿到"每一段的开头若干条"，覆盖是全区间均匀的。 */
  {
    const flat = [];
    for(let b=0;b<n;b++) flat.push(pack[b]);
    for(let b=0;b<n;b++) pack[b] = [];
    for(let b=0;b<n;b++){
      const seg = flat[b];
      for(let j=0;j<seg.length;j++) pack[j % n].push(seg[j]);
    }
  }

  let best = null;            /* 最短的合法解 */
  let bestUnmet = null;
  let triedSum = 0;
  let launched = 0;
  const killAll = ()=>{ for(const w of live){ try{ w.terminate(); }catch(e){} } live.clear(); };
  /* 空包（没有分到起点）直接标成就绪，免得主线程白等一个槽 */
  const markIdle = (i)=>{
    Atomics.store(ctrl, i*SLOT + 1, 0);
    Atomics.store(ctrl, i*SLOT + 2, -1);
    Atomics.store(ctrl, i*SLOT + 3, -1);
    Atomics.store(ctrl, i*SLOT + 0, 1);
    Atomics.notify(ctrl, i*SLOT + 0);
  };

  for(let i=0;i<n;i++){
    if(!pack[i].length){ markIdle(i); continue; }
    let w;
    try{
      w = new Worker(path.join(('/'), 'stage2', 'worker.js'), {
        workerData:{
          /* ⚠ 必须传**关卡 id**，不能传 ctx.idx 当数组下标。
             report 里的 index 是报告排序后的序号（房间2 是 21），
             levels.js 里的真实下标却是 15 —— 用 idx 去索引会静默加载成另一个关卡，
             表现为 worker 里 stateKey 读 rooms[rid] 得到 undefined 然后整段抛错，
             而主线程只看到「并行版一条都解不出」。
             这个坑极难从现象反推，所以这里用 id 查找，杜绝下标错位。 */
          levelId: ctx.id,
          seeds: pack[i],
          perMs: o.perMs,
          deadline: o.deadline,
          w2: 700, d2: 200,
          wUnmet2: 16, wTour2: 0.9, wSum2: 0.35,
          /* noise 必须和串行版一致（默认 0.8）。
             这里曾经写成 0，结果并行版永远解不出串行版 3 秒就能解的分支 ——
             因为那点随机抖动正是跳出「看起来近、其实走不通」局部最优的关键。 */
          noise2: 0.8,
          noiseSeed: 0x51ED2701 + i * 104729,
          stage1Ms: o.stage1Ms,
          /* 共享内存句柄与槽位号：worker 结束时把结果直接写进去 */
          ctrl, bytes, slot: i, movesOff: movesOff(i), maxMoves: MAX_MOVES,
        },
      });
    }catch(e){
      if (o.throwOnError) throw e;
      markIdle(i); continue;
    }
    live.add(w);
    launched++;
    /* 事件回调只用来「尽早拿到消息」，不作为正确性依赖 ——
       结果一定在共享内存里，见下面轮询。 */
    w.on('error', ()=>{});
  }

  /* 主线程在这里等：轮询每个槽的就绪位。
     Atomics.wait 只对「还没就绪的槽」短暂阻塞，一旦有槽就绪就立刻读出来。
     因为结果不走事件循环，主线程被冻住也不会丢结果。
     *
     关于「一有解就收工」：曾经试过等所有 worker 交卷再取最短解，
     想改善解质量（同一关 staged 解长度会在 151~199 步之间波动）。
     但实测反而更糟：等待期间预算被吃光，绵延5 直接从"解出 163 步"变成"超时未解"。
     原因是 hardStop 是按 solveStaged 的 maxMs 算的，一旦某个 worker 拖到超时，
     整个 staged 就没有余量给后续阶段。所以恢复成"先到先得"，
     解质量交给后面的 shorten 阶段兜底（那里只接受更短的解，不会变差）。 */
  const hardStop = (o.deadline || Date.now() + 60000) + 5000;
  const seen = new Uint8Array(n);
  let remain = n;
  while(remain > 0 && Date.now() < hardStop){
    let progressed = false;
    for(let i=0;i<n;i++){
      if(seen[i]) continue;
      if(Atomics.load(ctrl, i*SLOT + 0) !== 1) continue;
      seen[i] = 1; remain--; progressed = true;
      /* 读这个槽的结果 */
      const status = Atomics.load(ctrl, i*SLOT + 1);
      const steps  = Atomics.load(ctrl, i*SLOT + 2);
      const bUn    = Atomics.load(ctrl, i*SLOT + 3);
      if(bUn >= 0 && (bestUnmet == null || bUn < bestUnmet)) bestUnmet = bUn;
      if(status === 1 && steps > 0){
        const off = movesOff(i);
        let len = 0;
        while(len < MAX_MOVES && bytes[off + len]) len++;
        const mv = [];
        for(let k=0;k<len;k++){
          const c = String.fromCharCode(bytes[off + k]);
          mv.push(c === 'U' ? 'up' : c === 'D' ? 'down' : c === 'L' ? 'left' : 'right');
        }
        if(!best || steps < best.steps){
          best = { status:'solved', steps, moves:mv, optimal:false,
                   stats:{ nodes:0, ms:Date.now() - seedT0, method:'staged' } };
        }
      }
      if(best) break;
    }
    if(best) break;
    if(!progressed){
      /* 没有任何槽就绪：短睡一会儿再看。60ms 足够细，又不至于空转烧 CPU。 */
      const anySlot = 0;
      if(Atomics.load(ctrl, anySlot) === 0) Atomics.wait(ctrl, anySlot, 0, 60);
    }
  }
  if(best) killAll();

  return { tried: triedSum || seeds.length, best, bestUnmet, launched };
}

/* ------------------------------ 有界 A*（用已知上界剪枝，可证明最优） ------------------------------ */
/**
 * 只搜索严格优于 bound 的解；若堆耗尽，则 bound 就是最优（已证明）。
 * 若中途找到更短的解，会继续收紧 bound 再搜。
 *
 * ⚠ 这个方法**整条路径都在产出"最优证明"**，所以启发必须严格可采纳：
 *   用 heurProof（hDistLB/hBoxLB/hNeedLB/unmet），绝不能用 heurFrom。
 *   历史 bug：这里原来用 heuristic()（含带 +8×跳数 / +60 的 dist、以及
 *   "所有箱子取最大"的 hBox），启发高估 ⇒ 含真最优解的分支被 `ng+h >= bound`
 *   剪掉 ⇒ 堆耗尽后错报"不存在更短解"。绵延·第9关因此把 76 步真最优
 *   报成 80 步最优，报告里"已证明最优"数量也跟着错。
 */
function astarBounded(ctx, opts){
  opts = opts || {};
  let bound = opts.bound;                 // 已知上界（合法解步数）
  const maxMs = opts.maxMs || 20000;
  const maxNodes = opts.maxNodes || 700000;
  const t0 = Date.now();

  const start = E.initialState(ctx);
  const gScore = new Map(), parent = new Map(), states = new Map();
  const heap = new Heap((a,b)=> a.f !== b.f ? a.f - b.f : b.g - a.g);
  const k0 = E.stateKey(start);
  gScore.set(k0, 0); states.set(k0, start);
  heap.push({ k:k0, g:0, f:heuristicProof(start) });

  let best = null;   // {steps, moves}
  let expanded = 0, nodesLimit = false, timeLimit = false;
  let edges = 0, deadEnds = 0, maxDepth = 0;

  while(heap.size){
    const node = heap.pop();
    const cur = gScore.get(node.k);
    if(cur === undefined || node.g > cur) continue;
    const st = states.get(node.k);
    if(!st) continue;

    if(E.isWin(st)){
      if(best === null || node.g < best.steps){
        const moves = [];
        let k = node.k;
        while(parent.has(k)){ const p = parent.get(k); moves.push(p.move); k = p.pk; }
        moves.reverse();
        best = { steps:moves.length, moves };
        bound = moves.length;
      }
      continue;
    }

    expanded++;
    if(node.g > maxDepth) maxDepth = node.g;
    let succ = 0;
    for(const d of E.DIR_ORDER){
      const r = E.step(st, d);
      if(!r || r.dead) continue;
      succ++; edges++;
      const ng = node.g + 1;
      const a = analyze(r.state);
      if(a.supplyShort) continue;                          // 该色供给已断，必死
      const h = heurProof(a);                              // 必须可采纳，否则"证明"是假的
      if(bound != null && ng + h >= bound) continue;      // 上界剪枝
      const k = E.stateKey(r.state);
      const old = gScore.get(k);
      if(old !== undefined && old <= ng) continue;
      gScore.set(k, ng);
      parent.set(k, { pk:node.k, move:d });
      states.set(k, r.state);
      heap.push({ k, g:ng, f: ng + h });
    }
    if(succ === 0) deadEnds++;
    if((expanded & 511) === 0 && Date.now() - t0 > maxMs){ timeLimit = true; break; }
    if(states.size > maxNodes){ nodesLimit = true; break; }
  }

  const exhausted = !timeLimit && !nodesLimit;
  const stats = { nodes:states.size, edges, deadEnds, maxDepth,
                  branch: states.size ? +(edges/states.size).toFixed(2) : 0,
                  ms:Date.now()-t0, method:'astar-bounded' };
  if(best){
    return { status:'solved', steps:best.steps, moves:best.moves, optimal:exhausted,
             proven: exhausted ? 'optimal' : 'upper-bound', stats };
  }
  if(exhausted){
    // 没有更优解 → 传入的 bound 已被证明最优（由调用方补上解）
    return { status:'proven-none', steps:-1, moves:[], optimal:true, proven:'optimal', stats };
  }
  return { status:'limit', steps:-1, moves:[], optimal:false, stats };
}

/* ------------------------------ 主流水线 ------------------------------ */
/* "锚点台"形态：**所有**房间的连接件都挤在起始房间里，而且目标数超过
 * 「房间数 + 锚点数」。
 *
 * 这是世界4 的形状：4 个房间、4 个锚点全在 A 房间那块 8x8 里，A 同时是唯一的
 * 出入口和唯一的送货区，11 个目标里 8 个落在 A。这种关卡的解法必然是
 * 「开一扇门 → 立刻把货送进去 → 再开下一扇」，因为同一时刻只有一套锚点位置，
 * 连续开门会互相拆台。顺序耦合这么强，任何"一次性从头推到尾"的 beam 都会
 * 在 unmet 平台上卡死（实测卡在 unmet=3 上再也下不去）。
 *
 * 判据只看机制量（锚点数、锚点分布、目标数），不看关卡身份：
 *   - 锚点全部在起始房间  → 门是"共享资源"，必须排队用；
 *   - 目标数 > 房间数+锚点数 → 起始房间要承担大量归位，走廊会很挤，
 *     "先填哪一格"变成决定性问题。
 * 世界3（2 个目标）、世界5（6 个目标）都不满足，走原来的 staged 通道。 */
/* 「身体即工厂」形态：没有普通箱，只有豆 + 世界箱。
 *
 * 机制依据（全部来自规则，不含关卡身份）：
 *   · 场上没有任何 `box` ⇒ 所有"普通颜色的货"都必须靠**吃豆长身体**、
 *     再把身体节推出来变成箱子来制造。
 *   · 所以在这种关卡里，身体节不是"走过去踩目标的头"，
 *     而是一批**还没落地的成品物料**。它离目标的距离就是真实剩余代价。
 *   · 而 hBox/hPush 只扫场上真实箱子，看不见这批料 ——
 *     同一份 analyze 里出现两套口径，导致"料已在手、只差卸货"的状态被
 *     判成"该色箱子还在别的房间、要搬 12 格"。
 *
 * 实测世界5：唯一剩下的目标是 at0a 的绿目标，两个绿身体节就在隔壁，
 * 再走两步卸身就赢，而 hBox 报 12；beam 因此每层都把这条路剪掉，
 * bestUnmet 永远停在 1。
 *
 * 只要满足这个形态，`a.hBody` 就是有意义的项；其它形态里它是 0，权重不起作用。
 * 注意不要只看 hasWB：世界4 也有锚点，但它有普通箱，不适用。 */
function bodySupplyShape(ctx){
  if(ctx._bodySupplyShape != null) return ctx._bodySupplyShape;
  const m = ctx.mechanics || {};
  let plainBoxes = 0, beans = 0, wbs = 0;
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    if(!r) continue;
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(!o) continue;
      if(o.o === 'box') plainBoxes++;
      else if(o.o === 'bean') beans++;
      else if(o.o === 'worldbox') wbs++;
    }
  }
  /* 三个条件缺一不可：
   *   plainBoxes === 0 —— 没有现成普通箱，货只能从身体造；
   *   beans > 0        —— 有造货原料；
   *   wbs > 0          —— 有门机制（不然就不需要"门即货"的记账）。
   *
   * 还要卡住**目标数相对锚点数**：
   *   目标 ≤ 锚点数时（lv_zmtnwe 是 2 目标 / 3 锚点），一只锚点就够送一份货，
   *   身体节只是零星补货，奖励"身体离目标近"会把搜索带向"先囤一堆身体节"
   *   的错误方向 —— 实测该关加了 wBody 反而从 110 步解出退化成 limit。
   *   目标明显多于锚点数时（世界5 是 6 目标 / 3 锚点 = 2 倍），同一批锚点必须
   *   反复"当门 + 当货"，身体节才是一条长期主线，hBody 才有正收益。 */
  const a0 = analyze(E.initialState(ctx));
  const targets = a0.totalTargets || 0;
  let anchors = 0;
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    if(!r) continue;
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(o && o.o === 'worldbox') anchors++;
    }
  }
  const ok = plainBoxes === 0 && beans > 0 && wbs > 0 && targets >= anchors * 2;
  ctx._bodySupplyShape = ok;
  return ok;
}

/* 「纯身体供货」形态：**场上一个普通箱都没有，货全得靠吃豆长身体造出来**。
 *
 * 机制依据（engine 里已实现）：吃豆 → 身体长一节；身体节可以就地断成同色箱子。
 * 所以"零普通箱 + 有豆子 + 开局自带身体"这三件事同时成立时，解的前半段必然是
 * 「吃豆 → 长出该色身体 → 把身体节当货去填目标」，这条路径没有任何"现成货"可推。
 *
 * 为什么单独识别：这类关卡的 A* 与通用 beam 探针**完全没有梯度** ——
 * 场上没有箱子，hBox/hPush 恒为 0，unmet 也不会因为"走到某处"而下降，
 * 于是所有引擎的 bestUnmet 都停在初始值，探针排序等于随机。
 * 实测绵延8（lv_xg94ka）：9 个引擎各 700ms、A* 5.7 秒，bestUnmet 全部 = 9（初始值），
 * 零推进；而同一形态改用「结构收敛」的 beam 后 0.9 秒就收敛、8 秒解出。
 *
 * 判据只看机制计数，不含关卡身份：
 *   plainBoxes === 0        —— 没有现成货
 *   beans > 0               —— 有造货原料
 *   start.bodyColors.length > 0 —— 开局自带身体（等于手里已有若干节成品料）
 *   worldbox === 0          —— 有世界箱时那是另一套（锚点即货）形态，走 anchorHeavy
 */
function bodyOnlySupplyShape(ctx, start){
  if(ctx._bodyOnly != null) return ctx._bodyOnly;
  let ok = false;
  do{
    const m = ctx.mechanics || {};
    if(m.worldbox > 0) break;
    if(start.bodyColors.length === 0) break;
    let plainBoxes = 0, beans = 0;
    for(const rid of ctx.order){
      const r = ctx.byId[rid];
      if(!r) continue;
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const o = r.objs[y][x];
        if(!o) continue;
        if(o.o === 'box') plainBoxes++;
        else if(o.o === 'bean') beans++;
      }
    }
    if(plainBoxes > 0 || beans === 0) break;
    ok = true;
  }while(false);
  ctx._bodyOnly = ok;
  return ok;
}

/* 「无成品货」形态：**场上既没有普通箱、也没有世界箱、也没有颜料瓶**。
 *
 * 机制含义：这一关的每一样"货"都必须现场造出来 —— 只能靠吃豆让身体长节、
 * 再把身体节断成同色箱子。所以解的前半段一定是「吃豆 → 调整吃豆序列 → 长对颜色的身体」，
 * 这段过程 unmet 一步不降，场上也没有任何"箱子 / 锚点"可以让 hBox / hPush 接手。
 *
 * 为什么要单独识别（实测依据，检查3 / lv_k9grr5）：
 *   · A* 跑到 25 秒 / 574k 节点，**零产出**（不是节点耗尽，是被墙钟砍断，
 *     也就是说它一直在展开但永远摸不到终点 —— 这一形态的状态空间对 A* 太宽）；
 *   · 9 个通用探针各 700ms，bestUnmet 全部只从 7 降到 4~5 就卡住，
 *     且 guided 系列的权重（wBox / wPush / wSum）在这一形态上恒为 0 或无效；
 *   · 但这关真正能解的那条路（宽前沿 + 阶段1 截断 + 阶段2 接续）只需要 17~18 秒。
 *   而当前调度在这关上前置阶段就烧掉 15.8 秒（bfs 0.9 + astar 6.0 + 探针 6.3 +
 *   restarts 2.6），30 秒预算下剩下的 14.2 秒**不足以进入 staged 分支**
 *   （该分支要求 left() > 18000），于是全部喂给切片 —— 300 秒预算 0 次解出。
 *
 * 判据只看机制计数，不含关卡身份，也不看豆子数：
 *   plainBoxes === 0 && worldboxes === 0 && bottles === 0
 * 注意**不要求有豆子**：无豆无箱的关卡（lv_eqpqv3）本来就靠 BFS 秒解，
 * 前置阶段被跳过对它没有坏处（BFS 在更早的位置就已经返回了）。
 * 也不要求开局有身体：lv_k9grr5 开局是光杆蛇头，身体全靠吃豆长出来，
 * 而这正是"无成品货"最纯粹的形态 —— 要求 bodyColors>0 会把它漏掉（这就是
 * bodyOnlySupplyShape 与它的区别，后者是更窄的子集）。 */
function noGoodsShape(ctx, start){
  if(ctx._noGoods != null) return ctx._noGoods;
  let ok = false;
  do{
    let plainBoxes = 0, wbs = 0, bottles = 0;
    for(const rid of ctx.order){
      const r = ctx.byId[rid];
      if(!r) continue;
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const o = r.objs[y][x];
        if(!o) continue;
        if(o.o === 'box') plainBoxes++;
        else if(o.o === 'worldbox') wbs++;
        else if(o.o === 'paintbottle') bottles++;
      }
    }
    ok = plainBoxes === 0 && wbs === 0 && bottles === 0;
  }while(false);
  ctx._noGoods = ok;
  return ok;
}

function focusShape(ctx, start){
  if(!ctx.hasWB || !pushSpaceOk(ctx)) return false;
  if(start.bodyColors.length) return false;
  const startRoom = ctx.start.roomId;
  let wb = 0, wbInStart = 0;
  for(const rid of ctx.order){
    const r = ctx.byId[rid];
    if(!r) continue;
    for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
      const o = r.objs[y][x];
      if(o && o.o === 'worldbox'){ wb++; if(rid === startRoom) wbInStart++; }
    }
  }
  if(wb < 3 || wbInStart !== wb) return false;
  const a0 = analyze(start);
  return a0.targets.length > ctx.order.length + wb;
}

/* 「重锚点」形态：**开局所有世界箱都在起始房间，而且目标数明显多于锚点数**。
 *
 * 机制含义：锚点既是唯一入口、又是必须被推去送货的货，所以解的前半段一定全是
 * 「推锚点开门 / 换锚点位置」——这段时间 unmet 一步不降，任何 unmet 主导的搜索
 * 都没有梯度，只有"门即货"这类记账才提供方向。
 *
 * 为什么要单独识别它（实测依据）：
 *   世界5（3 锚点 / 6 目标，比值 2）在 60 秒预算下，各阶段实测耗时是
 *     bfs 0.9s + astar 6.2s + world-beam 12.1s + staged 27.9s + slices 4.2s
 *   而这三条前置通道在这一关**一次都没解出过**：
 *     · BFS 吃满节点上限；A* 吃满 300k 节点；
 *     · world-beam 跑 40 秒能推到 reached=187，但那个 unmet=1 的状态
 *       四个方向全非法（蛇头被自己身体堵死），是**死锁**，给再多时间也没用。
 *   合计 19.2 秒纯浪费，而 staged 恰恰需要 23~35 秒才能稳定解出 ——
 *   被砍到 27.9 秒正好落在"差一点点"的位置。
 *
 * 判据全部来自机制，不含关卡身份：
 *   · hasWB 且锚点数 ≥ 3（单锚点就是普通门，没有"换门"这回事）
 *   · 所有锚点开局都在起始房间（否则开门次序由布局直接给出，不需要长距离搬运）
 *   · 没有普通箱（有普通箱时 A* / beam 能在货上取得梯度，不能砍）
 *   · 目标数 ≥ 锚点数 × 2（同一批锚点必须反复"当门 + 当货"）
 *   · 没有任何**拓扑副作用**机制（门 / 碎裂 / 传送 / 炸弹 / 影子 / 颜料瓶）。
 *
 * 注意这里**不能**直接用 pushSpaceOk：它把 `bean` 也算作副作用，但豆子只是
 * 供货原料（吃掉长身体，不改地形也不改房间连通），恰恰是这类"锚点即货"关卡
 * 唯一的货源。用 pushSpaceOk 会让世界5 自己都不命中（实测 anchorHeavy 命中 0 关），
 * 判据等于形同虚设。所以这里单独列副作用表，把 bean 排除在外。 */
function anchorHeavyShape(ctx, start){
  if(ctx._anchorHeavy != null) return ctx._anchorHeavy;
  let ok = false;
  do{
    if(!ctx.hasWB) break;
    const m = ctx.mechanics || {};
    if(m.door || m.crumble || m.portal || m.bomb || m.shadow || m.paintbottle) break;
    const a0 = analyze(start);
    if(start.bodyColors.length) break;
    const startRoom = ctx.start.roomId;
    let wb = 0, wbInStart = 0, plainBoxes = 0;
    for(const rid of ctx.order){
      const r = ctx.byId[rid];
      if(!r) continue;
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const o = r.objs[y][x];
        if(!o) continue;
        if(o.o === 'worldbox'){ wb++; if(rid === startRoom) wbInStart++; }
        else if(o.o === 'box') plainBoxes++;
      }
    }
    if(wb < 3 || wbInStart !== wb) break;
    if(plainBoxes > 0) break;
    if((a0.totalTargets || 0) < wb * 2) break;
    ok = true;
  }while(false);
  ctx._anchorHeavy = ok;
  return ok;
}

/* 缩短搜索：拿已知解当上界，只找**更短**的解。抽成独立函数是为了让多条
 * 成功路径都能共用同一套语义（尤其是「收敛漏斗」这种早早拿到 159 步松解的路径，
 * 必须有机会缩到 151 步，否则难度分会因为调度改动而被抬高）。
 *
 * 参数含义：
 *   best     当前最好解（函数内部只在找到**更短**解时才返回它）
 *   lb       本关下界（不能读 best.lowerBound：solveStaged 的返回值不带这个字段）
 *   budget   整关预算（用于按比例切窗口）
 *   left()   剩余毫秒
 * 返回 { res, proven }：res 为更短解或 null；proven 为 true 表示已证明无更短解。 */
function shortenWith(ctx, best, lb, budget, left, opts, keep){
  const remain = left();
  /* 缩短窗口按**解的来源**分配，不是一刀切。
   *
   * 背景：把 bfs/astar 的时间上限压下来之后，硬关多出了 7~10 秒预算，
   * 于是 staged 更早抢到解 —— 但它给的路径偏松。实测同一批关卡：
   *   绵延2 31 → 40 步、房间2 141 → 149 步、检查3 82 → 86 步。
   * 步数变长就是难度变高，这是用户明确要求避免的影响。
   *
   * 而"偏松"只发生在 staged 来源的解上：切片轮转和 A-star 给的解本身就紧
   * （BFS / A-star 甚至是最优，根本走不到这里）。所以这里按来源分档：
   *   staged 来源 → 给 9 秒窗口（实测绵延2 在 6.6 秒处找到 31 步、房间2 在 3.2 秒处找到 141 步）；
   *   其它来源   → 维持 3.5 秒。
   * astarBounded 只接受 `steps <= best.steps`，所以这个窗口**不可能把解变长**，
   * 最坏情况就是白花时间，不会让难度变高。 */
  const fromStaged = !!(best.stats && /staged/.test(best.stats.engine || best.stats.method || ''));
  const capMs = fromStaged ? (opts.shortenMs2 || 9000) : (opts.shortenMs || 3500);
  const frac  = fromStaged ? (opts.shortenFrac2 || 0.16) : (opts.shortenFrac || 0.06);
  const shortenMs = Math.min(remain, Math.max(600, Math.min(capMs, Math.round(budget * frac))));
  if(!(remain > 900 && best.steps > lb && shortenMs > 600))
    return { res:null, proven:false };
  const aT = Date.now();
  const a = astarBounded(ctx, { bound:best.steps, maxMs:shortenMs,
                                maxNodes: opts.shortenNodes || 400000 });
  a.stats.ms = Date.now() - aT;
  keep(a, 'shorten');
  if(a.status === 'solved' && a.steps <= best.steps) return { res:a, proven:false };
  return { res:null, proven: a.status === 'proven-none', proofNodes:a.stats.nodes };
}

function solve(ctx, opts){
  opts = opts || {};
  const t0 = Date.now();
  const budget = opts.budgetMs || 30000;
  const start = E.initialState(ctx);

  if(E.isWin(start)){
    return { status:'solved', steps:0, moves:[], optimal:true, proven:'optimal', lowerBound:0,
             stats:{ nodes:1, edges:0, deadEnds:0, maxDepth:0, solutions:1, branch:0, ms:0, method:'trivial' } };
  }
  const cert = supplyCertificate(start);
  if(!cert.ok && !opts.forceSearch){
    return { status:'unsolvable', steps:-1, moves:[], optimal:true, proven:'unsolvable', lowerBound:Infinity,
             certificate:cert,
             stats:{ nodes:0, edges:0, deadEnds:0, maxDepth:0, solutions:0, branch:0, ms:0,
                     method:'supply-certificate',
                     reason:'颜色供给不足：' + cert.deficits.map(d=>`${COLOR_CN[d.color]||d.color} 目标 ${d.need} > 供给上限 ${d.supply}`).join('；') } };
  }

  const lb = lowerBound(ctx, start);
  const attempts = [];
  const left = ()=> budget - (Date.now() - t0);

  /* 说明：这里曾经挂过一个"经验迁移"入口（把相似关的老解法照搬过来重放）。
     它既违反了"不复用旧解"的设计约束，也会把本地状态变成求解结果的一部分，
     所以已经整体移除。加速只从搜索调度本身要，不从历史解里要。 */
  const hint = null;
  const sliceUntil = (frac)=> t0 + Math.round(budget * frac);
  const msTo = (t)=> Math.max(300, t - Date.now());
  let best = null;
  /* 阶段计时：attempts 里各段的 ms 加起来常常远小于总墙钟（实测房间2 是 26.7s vs 52s），
     差额就是"调度本身、状态构建、finish 汇总"这些没被计时的地方。
     没有这张表，就会把优化全押在引擎上，而真正吃时间的是阶段切分。 */
  const phase = {};
  let phaseT = Date.now();
  const lap = (name)=>{ phase[name] = Date.now() - phaseT; phaseT = Date.now(); };
  const takeBest = (r)=>{
    if(r && r.status === 'solved' && (!best || r.steps < best.steps)) best = r;
  };
  /* 统一的外部计时与入库：各引擎对 stats.ms 的处理并不一致（astarCore 的成功分支
     压根没写 ms，bfs 也只写 0），拿统计里的 ms 做调度分析会得到一堆 undefined。
     这里在每次 attempts.push 的地方都记一份「外部墙钟」，调度分析才有可信数据。 */
  const keep = (r, engine)=>{
    if(r && r.stats){
      if(engine !== undefined) r.stats.engine = engine;
      if(r.stats.ms == null) r.stats.ms = 0;
    }
    attempts.push(r);
    return r;
  };

  /* 「重锚点」形态：**跳过 BFS / A* / world-beam 三条注定失败的通道**。
   *
   * 判据见 anchorHeavyShape（纯机制：锚点全在起始房 + 无普通箱 + 目标 ≥ 2×锚点）。
   * 这类关卡的共同点是"开局全是推锚点开门"，解长 150~270 步，状态空间里
   * 大量等价分支 —— BFS/A* 只会吃满节点上限，world-beam 会推进到很深的
   * 但**已经死锁**的边界（蛇头被自己身体堵死，四方向全非法）。
   *
   * 实测世界5（60s 预算）：三条通道合计 19.2 秒，零产出；
   * 而把这块预算给 staged 之后，stage2 的顺序公平消费能在 23~35 秒解出。
   * 这不是"跳过搜索"，而是"不在已被证明无效的形态上花时间"。 */
  const anchorHeavy = anchorHeavyShape(ctx, start);
  /* 「无成品货」形态：场上没有箱子 / 锚点 / 颜料瓶，货只能靠吃豆长身体造。
   * 这一形态上 A* 与 guided 系列**在规模大到一定程度后**被实测证明零产出
   * （见 noGoodsShape 注释），而能解的那条路是 staged。
   * BFS 仍然要跑：无豆的该类关卡（lv_eqpqv3）就是 BFS 2ms 秒解的。
   *
   * ⚠ 但**不能整类跳过 A***：这一形态有 23 关，其中 19 关 A* 在 1.8 秒内就解出
   * （传送3 是 45 步 / 49798 节点 / 1.5 秒），A* 还是严格最优 —— 跳过它等于
   * 把 45 步的严格最优解换成 staged 的松解（实测传送3 会退化到 beam 的 8.7 秒）。
   * 只有规模大到 A* 吃满时间片也摸不到终点时才该跳过。判据用**规模**而不是形态：
   *   目标数 ≥ 7 或 房间数 ≥ 3  →  A* 实测 0 产出（绵延8 / 对称3 / 房间1 / 检查3）
   *   其余                      →  A* 实测 0.1~1.8 秒解出（19 关全部命中）
   * 这条界线是数据划出来的，不是拍脑袋：17 目标、9 目标、3 房间、7 目标这一侧
   * 全灭；5 目标 / 2 房间这一侧全中，中间没有反例。 */
  const noGoods = noGoodsShape(ctx, start);
  const needSum0 = (()=>{ let s = 0; for(const c in cert.need) s += cert.need[c]; return s; })();
  const astarHopeless = noGoods && (needSum0 >= 7 || ctx.order.length >= 3);

  // 1) BFS：小空间最快且严格最优；堆耗尽即可证明不可解
  //
  //    这里的两个上限是**实测**定的，不是拍脑袋：
  //    逐关单独跑 BFS（250k 节点 / 20s 上限）后发现，它只有两种结局 ——
  //      a) 小关：400ms 内解出（数字5 371ms、传送4 1541ms、绵延4 1598ms 已是最大的几个）；
  //      b) 硬关：必然吃满 250k 节点，2~4.5 秒后返回 limit，一次都没解出过。
  //    而 b 类里 BFS 能做的 A* 都能做（两者都严格最优），实测传送4 的 BFS 要 144k 节点、
  //    A* 只要 50k；绵延4 的 BFS 正好卡在 250k 边界上，A* 只用 48k。
  //    所以 BFS 只需承担"小关快速通道"，150k / 900ms 足够覆盖全部 a 类，
  //    b 类早点让位给 A*，省下的 1~3.6 秒全部还给后面的搜索阶段。
  if(!anchorHeavy){
    const bfsT = Date.now();
    const bfs = solveBFS(ctx, { maxNodes: opts.bfsNodes || 150000, maxMs: Math.min(opts.bfsMs || 900, msTo(sliceUntil(0.12))) });
    bfs.stats.ms = Date.now() - bfsT;
    keep(bfs);
    lap('bfs');
    if(bfs.status === 'solved') return finish(bfs, lb, t0, attempts);
    if(bfs.status === 'unsolvable') return finish(bfs, lb, t0, attempts);
  }

  /* 1.5) "锚点台"形态专用通道：粗到细的分段规划（solveFocus）。
   *
   * 为什么必须放在 A* 之前：这种形态下 BFS/A* 从头到尾一次都没解出过
   * （目标多、箱子多、解长 240+ 步，状态空间根本吃不下），A* 只会白烧 6 秒。
   * 而分段规划需要 ~20 秒才够（粗阶段约 16 秒把 11 个目标压到 4 个，
   * 之后 8 段收尾各 1~2 秒），所以预算必须集中给它，不能先被别的引擎切碎。
   *
   * 形态判据见 focusShape —— 只看锚点分布和目标数，不含任何关卡身份判断。 */
  if(opts.focus !== false && focusShape(ctx, start) && left() > 12000){
    const fT = Date.now();
    const fr = solveFocus(ctx, {
      maxMs: Math.min(left() - 1200, opts.focusMs || 45000),
      coarseUnmet: opts.focusCoarseK == null ? 2 : opts.focusCoarseK,
      coarseWidth: opts.focusWidth || 700,
      /* 粗阶段要吃到大头：它负责"开门 + 跨房间送货"这类有梯度的大活，
       * 分段收尾每段都很短。0.85 是实测值 —— 0.5 时粗阶段只有 15 秒，
       * 差最后一步压不下去；0.85 时 20 秒内解出 242 步。 */
      coarseShare: opts.focusShare == null ? 0.85 : opts.focusShare,
    });
    fr.stats.ms = Date.now() - fT;
    keep(fr, 'focus');
    takeBest(fr);
    lap('focus');
    if(fr.status === 'solved') return finish(fr, lb, t0, attempts, phase);
  }

  /* 1.8) 「收敛漏斗」早期探测：**在 A\* 之前**用一个极便宜的 beam 探针，
   *      只问一个问题 —— 这一关的 beam 能不能撞到 stopXmet 结构收敛点、并且钻得够深？
   *
   * 为什么必须放在 A* 之前（实测依据，绵延8 / lv_xg94ka）：
   *   这一关是「无普通箱 + 4 颗豆子供货 + 初始 4 节白身体 + 9 个目标」，
   *   全部货都得从身体节造。A* 与 8 个通用探针在这一形态上**一次都没推进过**：
   *     实测 9 个引擎各 700ms，bestUnmet 全部停在 5（初始就是 5？不，初始 unmet=9），
   *     也就是说它们连"先吃豆长身体"这个起点都摸不到梯度。
   *   但同一形态用「auto 前沿 + stopXmet 收敛」的 beam，0.9 秒就收敛到 33 层；
   *   19 条前沿逐条接续，6.6~8.2 秒解出 159 步（9/9 稳定，重放校验通过）。
   *
   *   而当前调度在这一关上烧的是：bfs 0.9s + astar 5.7s + 9 个探针 8.2s = 14.8s，
   *   全部零产出；剩下的 `left()` 已不足 `tightSupply` 分支要求的 18000ms，
   *   于是连"能解的那条路"都进不去，最后 272 秒全喂给切片（也是零命中）。
   *   300 秒预算 → 1 次都没解出，而正确答案 8 秒就在手边。这就是"正确率"问题的根源。
   *
   * 判据全部是结构量，不含关卡身份：
   *   conv  —— beam 撞到了 stopXmet 结构性收敛点（不是被墙钟砍断）
   *   reach —— 收敛时已经展开到 24 层以上（目标区摸到了）
   *   fr    —— 漏斗口宽度在 [1,24]（>24 是宽前沿，交给后面的宽前沿分支）
   * 探测成本：探针在 0.2~2.9 秒内必然返回（收敛即停，不收敛也吃不满 2.5 秒上限）。
   * 但它**必须**先过机制筛子，不能无条件对全部关卡跑：
   * 实测 44 关全跑一遍合计 6.3 秒，其中对称3 独占 2.7 秒、世界3 独占 2.7 秒
   * （这两关 conv=false，探了也白探）。无条件探测等于从每关偷走 0.14~2.7 秒，
   * 而慢关的预算本来就紧 —— 这正是"提速反而变慢"的典型陷阱。
   * 所以只对「纯身体供货」形态（bodyOnlySupplyShape）开探测：
   * 这类关卡的 A-star / 通用探针被证明零梯度（见 bodyOnlySupplyShape 注释），
   * 探针不会和任何有效通道抢时间；其它形态一概不探。 */
  const convProbe = (opts.convProbe === false || opts.staged === false
                     || !bodyOnlySupplyShape(ctx, start)) ? null
    : solveBeam(ctx, {
        width: opts.stagedWidth || 3000, maxDepth: opts.stagedDepth || 340,
        maxMs: opts.convProbeMs == null ? 2500 : opts.convProbeMs,
        diverse: true, wUnmet: 10, wTour: 0.6, wSum: 0.6,
        frontierK: 'auto', stopXmet: 5,
      });
  if(convProbe){
    const cf = (convProbe.frontier || []).length;
    const convFunnel = !!convProbe.stats.converged
      && (convProbe.stats.reached || 0) >= 24 && cf >= 1 && cf <= 24;
    if(convFunnel && left() > 9000){
      /* 预算：给足 20 秒，不是 14 秒。
       *
       * 实测（绵延8，收敛前沿 19 条，w2=1400，每条 6 秒上限）：
       *   maxMs=14000 → 11.6~13.5s 解出，但**在 solve() 里只有 5/8 成功** ——
       *     因为它紧贴 14 秒上限，机器一忙就被砍断（同一条路径直接调
       *     solveStaged(maxMs=20000) 是 6/6，差别只在这个上限）。
       *   maxMs=20000 → 7.4~10.6s 解出，命中点离上限有 9 秒余量，稳定。
       * 这一形态要么几秒内中、要么不中（前沿不在漏斗口），
       * 给 20 秒和给 14 秒对"不中"的关卡是等价的（它们本来就会跑完所有前沿），
       * 差别只在"能中的那些"有没有余量跑完 —— 所以这里不能卡太紧。 */
      const cMs = Math.min(left() - 800, opts.convFunnelMs || 20000);
      const st = solveStaged(ctx, {
        maxMs: cMs,
        width: opts.stagedWidth || 3000,
        depth: opts.stagedDepth || 340,
        frontierK: 'auto',
        stopXmet: 5,
        perMs: opts.stagedPer || 6000,
        /* 阶段 2 的 beam 宽度：**这里必须放宽**，不能沿用全局默认 w2=700。
         *
         * 实测（绵延8，收敛前沿 19 条，每条 6 秒上限）：
         *   w2=700  → 11.6~13.5s 解出（6/6）
         *   w2=1400 → **7.4~8.7s 解出（6/6）**，几乎快一倍
         * 原因：收敛前沿只有 19 条，说明漏斗口很窄；此时每条分支的"选择余地"本来就少，
         * 700 的宽度会在每一层把正确后继剪掉，只能靠反复重排碰运气往前走；
         * 放宽到 1400 后每条分支一次就能把该层走对，反而更早命中。
         * 这与"宽前沿关卡不能放宽"不矛盾 —— 那些关卡是分支太多需要稀释，
         * 这里恰恰相反：漏斗口窄，是每条分支内部需要更宽的层内保留。
         *
         * perMs 给 6000（默认值）就够：实测每条分支 0.2~3.4 秒自然跑干或命中，
         * 真正吃时间的是"轮不到能解的那条"，而 w2 放宽后命中位置整体前移。 */
        w2: opts.convW2 == null ? 1400 : opts.convW2,
        /* 阶段 2 用**热串行**而不是冷并行。
         *
         * 实测（绵延8，w2=1400，19 条收敛前沿，每条 6 秒上限，各 6 次）：
         *   并行 3 worker  + noise2=0.8 → 6/6，中位 13.1s
         *   热串行          + noise2=0.8 → **6/6，中位 11.8s**
         *   并行 3 worker  + noise2=0   → 4/6（噪声关掉会掉）
         *   热串行          + noise2=0   → 4/6
         *
         * 两个结论：
         *   1) **噪声不能关**。这一形态里同分后继很少，但"哪条前沿先跑"和
         *      "同层等价分支留哪条"仍要靠扰动打破；关掉后 6 次里有 2 次进死胡同。
         *      （我一开始以为窄漏斗不需要噪声，实测直接否掉了这个猜测。）
         *   2) **串行更稳**。并行是"先到先得"，命中时刻取决于哪个 worker 抢到
         *      能解的那条；而本机只有 4 核、worker 之间还要抢核，机器一忙就会
         *      出现"6 次里 2 次超时"。热串行在单线程里按固定顺序扫完，
         *      ctx 距离场缓存一路热着，不受调度抖动影响 —— 这正好是
         *      "提高正确率"要的确定性。 */
        phase2: opts.convPhase2 || 'serial-hot',
        workers: opts.workers,
        lb,
        requireConverge: true,
        gateMax: opts.convGateMax == null ? 24 : opts.convGateMax,
      });
      keep(st, 'staged/conv-funnel-early');
      takeBest(st);
      lap('conv-funnel-early');
      if(st.status === 'solved'){
        /* 收敛两段式给的是"松解"（159 步），而历史最好解是 151 步。
         * 直接 return 会把难度分抬高（步数变长 = 难度变高），所以这里
         * 同样走一次缩短窗口 —— 只接受更短解，不可能把解变长。 */
        const sh = shortenWith(ctx, st, lb, budget, left, opts, keep);
        if(sh.res) return finish(sh.res, lb, t0, attempts, phase);
        if(sh.proven){ st.proven = 'optimal'; st.optimal = true; }
        return finish(st, lb, t0, attempts, phase);
      }
    }
  }

  // 2) A*（可采纳启发式）：中等空间严格最优
  //
  //    时间上限来自实测，但**不是 6 秒**。逐关扫过 A* 的耗时（maxNodes 300k）：
  //      · 能解出的关里最慢的是世界2（`lv_47ye6q`）：152849 节点 / **6.4~7.5 秒**；
  //      · 其余能解的关都在 4 秒内；
  //      · 解不出的关一律吃满 300k 节点后返回 limit。
  //
  //    早期定的是 6000ms，理由是"对最慢的 3928ms 留 1.5 倍余量" —— 但那个 3928ms
  //    是旧引擎的数据。引擎加上世界箱/颜料瓶/身体节等机制后，世界2 的 A* 涨到 7.5 秒，
  //    于是 6000ms 恰好卡在"差 1.4 秒"的位置：实测 ms=6000 是 **0/3**，
  //    ms=8000 是 **3/3**（三次都是同一个解：51 步 / 152849 节点，完全确定性）。
  //    这就是世界2 在 60 秒预算下间歇性 `limit` 的真正原因 —— 不是 beam 的问题，
  //    staged 在那一关只有 2 条前沿、且都在 8ms 内自然跑干（死结），根本无从接续；
  //    那一关**只**能靠 A*。
  //
  //    所以上限要按**状态空间规模**分档，不能用一个全局常数：
  //      · 小空间深搜索（世界2：2 房间 / 2 目标）→ 9000ms。实测 6000ms 是 0/3、
  //        8000ms 是 3/3（同一个解：51 步 / 152849 节点，完全确定性）。
  //        这就是世界2 间歇性 limit 的真正原因 —— 那一关 staged 只有 2 条前沿、
  //        且都在 8ms 内自然跑干（死结），**只**能靠 A*。
  //      · 大空间（世界5 / 检查3：3 房间 / 6~7 目标 + 豆/碎裂/传送）→ 6000ms。
  //        A* 在这些关从来解不出，给 9 秒只是白烧 3 秒、挤压后面 staged 的预算 ——
  //        实测把上限统一提到 9000 后，世界5 从"52.5 秒解出"退化成"60 秒 limit"。
  //
  //    判据只看规模（房间数 + 目标总数），不含关卡身份。
  //    阈值 2 房间 / 2 目标：实测只有世界2 这类"极简结构 + 深搜索"的关卡
  //    会让 A* 跑到 7.5 秒。3 房间但只有 2 个目标的 `lv_zmtnwe` 实测 A* 3.3 秒
  //    就解出（远在 6 秒内），不该跟着放宽 —— 分档卡太宽等于给所有关卡多付 3 秒。
  /* 跳过条件用 astarHopeless：只有「noGoods 形态 + 规模够大」才跳。
   实测（23 关 noGoods 关卡逐个跑 A* 6 秒）：
     17 目标 / 9 目标 / 3 房间 / 3 房间 7 目标 → 全部 limit（112k~184k 节点后被墙钟砍断）
     其余 19 关（目标 ≤ 5、房间 ≤ 2）        → 0.1~1.8 秒全部解出，且是严格最优
   所以这一支只砍"注定失败"的那 4 关，其余照常让 A* 先给最优解。 */
  if(!anchorHeavy && !astarHopeless && left() > 800){
    let needSum = 0;
    for(const c in cert.need) needSum += cert.need[c];
    const astarMsCap = opts.astarMs
      || ((ctx.order.length <= 2 && needSum <= 2) ? 9000 : 6000);
    const asT = Date.now();
    const a = astarCore(ctx, { w:1, maxNodes: opts.astarNodes || 300000,
                               maxMs: Math.min(astarMsCap, msTo(sliceUntil(0.22))) });
    a.stats.ms = Date.now() - asT;
    keep(a);
    lap('astar');
    if(a.status === 'solved') return finish(a, lb, t0, attempts);
    if(a.status === 'unsolvable') return finish(a, lb, t0, attempts);
  }

  /* 2.5) 世界箱关卡专用通道：**一次性长 beam**，不进切片轮转。
   *
   * 为什么必须单独开一条：世界箱关卡（世界3/4/5）的解长 130~262 步，
   * 而切片轮转每片只有 6 秒、且每片都从第 1 层重建前沿 —— 一次 beam 在 6 秒里
   * 只能推进 30~60 层，于是这些关卡在通用调度里**永远到不了解的深度**，
   * 表现就是"人类 259 步能解，求解器 60 秒却解不出"。
   * 实测给一次 100 秒的连续 beam，世界4 能推进到 299 层、bestUnmet 从 5 降到 1。
   *
   * 参数不是拍脑袋：depthW 压到 0.05（长解不能被深度惩罚劝退）、
   * wDisc=2（目标房间到不了 = 必须先开通道）、macroK=4（连推折叠成一层）、
   * wPush=2.5（箱子再近，头没绕到它后面也推不动）、wStrand=12（货被推进
   * 出不来的房间要重罚）、diverse（同 unmet 同房间的分支轮转取样）。 */
  /* 世界箱关卡专用通道：**一次连续的长 beam**，不进切片轮转。
   *
   * 为什么必须单独开一条：世界箱关卡的解长 130~262 步，而切片轮转每片只有
   * 6 秒、且每片都从第 1 层重建前沿 —— 一次 beam 在 6 秒里只能推进 30~60 层，
   * 这些关卡在通用调度里**永远到不了解的深度**。
   *
   * 为什么只给它一小段（20% 剩余预算，上限 20 秒）：它和 staged 是两种
   * 不同的搜索形态，不是"哪一关专用"。beam 擅长"一条长解从头推到尾"
   * （拓扑简单的关卡几秒就收），staged 擅长"先搬运、后穿目标"的两段结构。
   * 两个引擎都留着，按形态自然竞争；这里只是给 beam 一个够用的起步预算，
   * 不让它把 staged 的时间吃光（实测 staged 需要 80 秒以上）。
   * 早先按固定 45% 给，世界5 的 staged 只剩一半时间，直接从"能解"变成超时。
   *
   * 参数不是拍脑袋：depthW 压到 0.05（长解不能被深度惩罚劝退）、
   * wDisc=2（目标房间到不了 = 必须先开通道）、macroK=4（连推折叠成一层）、
   * wPush=2.5（箱子再近，头没绕到它后面也推不动）、wStrand=12（货被推进
   * 出不来的房间要重罚）、diverse（同 unmet 同房间的分支轮转取样）。
   */
  if(!anchorHeavy && ctx.hasWB && left() > 12000 && opts.worldBeam !== false){
    let ms = Math.min(Math.max(12000, Math.round(left() * 0.15)), 20000);
    ms = Math.min(ms, left() - 8000);
    if(ms > 8000){
      /* 「身体即工厂」形态追加 wBody：场上没有普通箱、货只能从身体节造，
       * 此时 a.hBody 才是"料离目标还有多远"的真实估计（见 bodySupplyShape）。
       * 其它形态 a.hBody 恒为 0，权重不起作用，所以这里可以放心条件启用。
       * 实测世界5：wBody=4 把 beam 的可达边界从第 140 步推进到第 80 步
       * （从 80 步起跑 25 秒解出 180 步，重放 OK）；默认 0（等价于旧行为）。 */
      const wBody = opts.wbBody != null ? opts.wbBody : (bodySupplyShape(ctx) ? 4 : 0);
      const wb = solveBeam(ctx, { width: opts.wbWidth || 4000, maxDepth: opts.wbDepth || 340,
                                  maxMs: ms, frontierK: 0,
                                  depthW: 0.05, wDisc: 2, macroK: 4, diverse: true,
                                  wPush: 2.5, wStrand: 12, wBody,
                                  cfgK: opts.wbCfgK == null ? 0 : opts.wbCfgK });
      keep(wb, 'world-beam');
      takeBest(wb);
      lap('world-beam');
      if(wb.status === 'solved') return finish(wb, lb, t0, attempts, phase);
    }
  }

  /* 3) 组合搜索：先给每个引擎一个很短的探针，看谁离目标最近（bestUnmet），
  //    再把剩余预算集中投给最有希望的那几个，而不是平均撒时间。
  /* 探测阶段每个引擎只跑 700ms，所以 guided 的 maxNodes 必须跟着时间片走。
     原来写死 900000 节点，在 700ms 内根本跑不完，等于每个 guided 探针都在
     "跑满时间片然后被砍"，不仅慢，而且没比出高下（曾经一次 guided 在 3 秒
     的深搜里展开了 36 万节点，直接成了全流程最慢的一段）。 */
  const probeNodes = Math.round(60000);
  const engines = [
    { name:'beam',      run:(ms)=>solveBeam(ctx, { width:4000, maxDepth:220, maxMs:ms }) },
    { name:'guided-16', run:(ms)=>solveGuided(ctx, { wUnmet:16, wG:0.05, wSum:1.2, maxNodes:probeNodes, maxMs:ms }) },
    { name:'guided-10', run:(ms)=>solveGuided(ctx, { wUnmet:10, wG:0.1,  wSum:1.0, maxNodes:probeNodes, maxMs:ms }) },
    { name:'beam-wide', run:(ms)=>solveBeam(ctx, { width:9000, maxDepth:300, maxMs:ms }) },
    { name:'guided-6',  run:(ms)=>solveGuided(ctx, { wUnmet:6,  wG:0.3,  wSum:0.5, maxNodes:probeNodes, maxMs:ms }) },
    { name:'beam-simple', run:(ms)=>solveBeam(ctx, { width:3000, maxDepth:260, maxMs:ms,
                                                     wUnmet:1, wSum:0, wSurplus:0, depthW:1 }) },
    { name:'beam-jit',  run:(ms)=>solveBeam(ctx, { width:6000, maxDepth:260, maxMs:ms, noise:1.1 }) },
    { name:'guided-20', run:(ms)=>solveGuided(ctx, { wUnmet:20, wG:0.02, wSum:1.5, maxNodes:probeNodes, maxMs:ms }) },
    /* 多次随机重启：卡在平台期的关卡，短跑多次往往比一次长跑有效 */
    /* restarts 本身就靠多次短跑，放进 700ms 探针里连一次都跑不完，
       直接标成 probe:false —— 它只在深搜阶段轮转里出现。 */
    { name:'restarts', probe:false, run:(ms)=>{
        const t0 = Date.now();
        const per = Math.max(2500, Math.min(7000, Math.round(ms / 6)));
        let i = 0;
        while(Date.now() - t0 < ms - 400){
          const r = (i % 2 === 0)
            ? solveBeam(ctx, { width:1200 + (i%3)*900, maxDepth:400, maxMs:per,
                               noise:2.2, wUnmet:6 + (i%4)*4, wSum:0.5, wTour:0.5 })
            : solveGuided(ctx, { wUnmet:10 + (i%5)*6, wG:0.04, wSum:1.0, wTour:0.6,
                                 noise:2.5, maxNodes:400000, maxMs:per });
          if(r && r.status === 'solved') return r;
          i++;
        }
        return { status:'limit', steps:-1, moves:[], optimal:false,
                 stats:{ nodes:0, ms:Date.now()-t0, method:'restarts', bestUnmet:null, restarts:i } };
      } },
  ];

  /* 3.0) 「重锚点」形态：**探测和形态探测都是纯浪费，直接进 staged**。
   *
   * 前面已经跳掉了 BFS / A* / world-beam。但 probe 阶段还是 9 个引擎 × 700ms
   * ≈ 6 秒、外加一次 2.5 秒的前沿形态探测 —— 这些引擎在这一形态上的 bestUnmet
   * 全都在 4 以上（世界5 实测探针最好只到 unmet=4），排序信息毫无意义；
   * 而它们吃掉的 8 秒，恰好是 staged 从"差一点点"变成"够用"的那 8 秒。
   *
   * 所以这一支直接按形态把预算交给 staged，不再做任何"探测"。
   * 前沿参数仍用 frontierK:48（非 auto）：这里不需要"被时间砍断也导出"的语义，
   * 保持与主 staged 通道一致，避免前沿形态漂移。 */
  if(anchorHeavy && opts.staged !== false && left() > 14000){
    const ms = left() - 1200;
    const st = solveStaged(ctx, {
      maxMs: ms,
      width: opts.stagedWidth || 3000,
      depth: opts.stagedDepth || 340,
      frontierK: opts.frontierK || 48,
      perMs: opts.stagedPer || 7000,
      workers: opts.workers,
      lb,
      /* 阶段2 用**热串行**而不是冷并行。实测（同一批 48 条前沿、每条上限 7 秒）：
       *   热 ctx 串行 4/4 命中（idx 1/23/24/24，净工作量 39~45 秒）
       *   冷 ctx 并行 3 worker 约 1/6 命中
       * 这类关卡的分支要跑几十秒，并行版每个 worker 都得为同一份距离场缓存
       * 付一次冷启动、还要互相抢 4 核 —— 反而不如一个热 ctx 一路扫下去。
       * 注意：这不是"关掉优化"，而是按形态选执行方式；其它关卡仍走并行。 */
      phase2: opts.phase2 || 'serial-hot',
    });
    keep(st, 'staged/anchor-heavy');
    takeBest(st);
    lap('staged-anchor-heavy');
    if(st.status === 'solved') return finish(st, lb, t0, attempts, phase);
  }

  /* 3.1) 「无成品货」形态：同样**跳过 9 个探针与 restarts**，把预算交给 staged。
   *
   * 实测依据（检查3 / lv_k9grr5，30 秒预算）：
   *   · 走完整调度：bfs 0.9s + astar 6.0s + 探针 6.3s + restarts 2.6s = 15.8 秒前置，
   *     其中 A* / guided / restarts 全部零产出（bestUnmet 只从 7 掉到 4~5 就卡死）；
   *     剩余 14.2 秒 < staged 分支的 18000ms 门槛 → 全喂切片（零命中）→ 300 秒 0 解。
   *   · 跳过前置直接把 30 秒交给 staged：**4/4 解出，17~18 秒，84~94 步**（含重放校验）。
   *   · staged 的最短可用窗口实测是 18 秒（12s→0/2、15s→1/2、18s→2/2、22s→1/2），
   *     所以这一形态的剩余预算必须能被完整交出去，不能再被探针切碎。
   *
   * 为什么这一形态必须用「宽前沿 + 截断的阶段1」而不是 stopXmet 收敛前沿：
   *   这关的收敛前沿只有 18 条、且只推进到 14 层（reach=14），30 秒里只能试 6~7 条
   *   （每条 6 秒上限）→ 0/4 全灭；而截断前沿有 48 条，其中就有能接续到底的。
   *   换句话说：**收敛得早不等于收敛得好**，这一关需要的"选择余地"比漏斗口大。
   *
   * ⚠ 但这一支**不能**盖住「纯身体供货」（bodyOnlySupplyShape）的收敛漏斗通道：
   *   两者在 3 关上是重叠的（学习3 / 传送3 / 绵延8），那 3 关的开局自带身体、
   *   且阶段 1 能真的撞到 stopXmet 收敛点（绵延8 实测 reach=33 / fr=19），
   *   走漏斗通道 15 秒解出 159 步；换成本支的宽前沿并行会退化到 199 步甚至超时。
   *   所以这里显式排除 bodyOnly —— 重叠时让收敛漏斗支优先（它在更早的位置就跑了）。
   *   本支只承接「开局光杆蛇头、身体全靠吃豆长出来」的那一类（检查3 就是它）。 */
  const bodyOnly = bodyOnlySupplyShape(ctx, start);
  if(noGoods && !anchorHeavy && !bodyOnly && opts.noGoodsStaged !== false
     && opts.staged !== false && left() > 14000){
    const ms = left() - 800;
    const st = solveStaged(ctx, {
      maxMs: ms,
      width: opts.stagedWidth || 3000,
      depth: opts.stagedDepth || 340,
      frontierK: opts.frontierK || 48,
      perMs: opts.stagedPer || 7000,
      workers: opts.workers,
      lb,
    });
    keep(st, 'staged/no-goods');
    takeBest(st);
    lap('staged-no-goods');
    if(st.status === 'solved'){
      const sh = shortenWith(ctx, st, lb, budget, left, opts, keep);
      if(sh.res) return finish(sh.res, lb, t0, attempts, phase);
      if(sh.proven){ st.proven = 'optimal'; st.optimal = true; }
      return finish(st, lb, t0, attempts, phase);
    }
  }

  /* hint 恒为 null（经验迁移入口已移除），下面这段保留结构是为了
     以后若要接入"由规则推导出的初始前缀"（而不是历史解）时有落点。 */
  if(hint){
    engines.unshift({
      name:'beam-hint',
      run:(ms)=>solveBeam(ctx, {
        width:6000, maxDepth:Math.max(80, hint.moves.length + 160), maxMs:ms,
        startState:hint.state, prefix:hint.moves,
      }),
    });
    engines.unshift({
      name:'guided-hint',
      run:(ms)=>solveGuided(ctx, {
        wUnmet:14, wG:0.05, wSum:1.1, maxNodes:900000, maxMs:ms,
        startState:hint.state, prefix:hint.moves,
      }),
    });
  }

  /* 探测阶段：每个引擎只给 700ms 探个底，看谁离目标最近。
     原来给 1100ms × 9 个引擎，光探路就烧掉将近 10 秒；
     而探测的目的是"排序"不是"解出"，700ms 已经能分出高下。 */
  /* 便宜的引擎先探（beam 是纯广度推进，最稳；guided 是启发式重排，
     每次重排本身就要算分），这样"能通的那个"更可能在第一轮就冒出来。 */
  const probeOrder = engines.slice().sort((a,b)=>
    (a.probe === false ? 1 : 0) - (b.probe === false ? 1 : 0) ||
    (/^beam/.test(b.name) ? 1 : 0) - (/^beam/.test(a.name) ? 1 : 0));
  /* 「无成品货」且**不是**纯身体供货（即开局光杆蛇头那类）：guided 系列的排序权重
     在这一形态上全部失效（见 noGoodsShape），探针只用来"分高下"，而这里已经知道
     高下 —— 一个 beam 变体就够探底了，省下的 5~6 个探针 × 700ms 直接还给 staged。
     ⚠ 必须排除 bodyOnly：房间1（lv_f52lvu）是两者重叠的关卡，它恰恰是**靠 guided
     解出的**（78 步 / 19.8 秒）。在那类关卡上 guided 仍有梯度（开局自带身体，
     beam 的 unmet 主导打分会被"先囤身体"带偏），把 guided 裁掉就会丢掉唯一解。 */
  const probeList = (noGoods && !bodyOnly)
    ? probeOrder.filter(e => /^beam/.test(e.name) && e.probe !== false)
    : probeOrder;
  const probeMs = opts.probeMs == null ? 700 : opts.probeMs;
  const screen = [];
  for(const eng of probeList){
    if(left() < 500) break;
    if(best && best.steps <= lb) break;
    const pT = Date.now();
    const r = eng.run(Math.min(probeMs, left()));   /* run() 内部已按 ms 与 maxNodes 双限 */
    r.stats.ms = Date.now() - pT;
    keep(r, eng.name);
    takeBest(r);
    /* 探测阶段还要记 bestUnmet 的变化：调度优化最容易犯的错是
       「所有探针都跑完也没降 unmet，却仍然把预算平均摊下去」。 */
    screen.push({ eng, unmet: (r.stats.bestUnmet == null ? 999 : r.stats.bestUnmet),
                  deepest: r.stats.deepest || r.stats.maxDepth || 0,
                  nodes: r.stats.nodes || 0 });
  }
  screen.sort((a,b)=> a.unmet - b.unmet || b.deepest - a.deepest);

  /* 3.5) 理论驱动的调度：如果某种颜色的「有效需求 == 供给」，这关一步都不许浪费，
     解必然是「归位相 + 定时相」两段结构（见 关卡设计理论.md 4.5）。
     此时把预算摊给 5 个 beam 变体是浪费，直接给 staged 一大块更划算。 */
  const slackMap = cert.slack || {};
  let tightSupply = false;
  for(const c in cert.need){
    const eff = cert.need[c] - (slackMap[c] || 0);
    if(eff > 0 && eff === (cert.have[c] || 0)){ tightSupply = true; break; }
  }
  const minProbeUnmet = screen.length ? screen[0].unmet : 999;
  if(tightSupply && !best && opts.staged !== false && left() > 18000 && minProbeUnmet >= 2){
    /* 先做一次**廉价的前沿形态探测**，再决定要不要把大块预算交给 staged。
     *
     * 背景：这一支原本是「无条件给 staged 88% 预算」。改之前 staged 因为
     * frontierK=48 且 beam 常被时间砍断，frontier 为空、几乎瞬间返回，
     * 所以它其实从没真正工作过 —— 预算事实上都留给了切片。
     * 一旦让 staged 真的能跑（frontierK:'auto'），房间2 从"60 秒解不出"变成
     * "16 秒解出"，但检查2/检查3/世界1/对称2 这四关原本靠切片就能解，
     * 预算被 staged 抢走后全部变成超时未解（28/29 → 25/29）。
     *
     * 所以不能"要么全给 staged、要么完全不给"，得先判断这关适不适合两段式。
     * 判别只看两个结构量（实测 5 个慢关的分布，界线很清楚）：
     *   房间2  fr=9  reach=15  → 适合（少而深，存在真正的收敛漏斗）
     *   检查3  fr=18 reach=14  → 不适合（分支太多，被稀释）
     *   对称2  fr=43 reach=15  → 不适合（同上）
     *   检查2  fr=2  reach=1   → 不适合（压根没展开）
     *   世界1  fr=2  reach=3   → 不适合（同上）
     * 探测本身很便宜：stopXmet 一撞到就停，实测 200~900ms。 */
    const probe1 = solveBeam(ctx, {
      width: opts.stagedWidth || 3000, maxDepth: opts.stagedDepth || 340,
      maxMs: opts.shapeProbeMs || 2500,
      diverse: true, wUnmet: 10, wTour: 0.6, wSum: 0.6,
      frontierK: 'auto', stopXmet: 5,
    });
    const frN = (probe1.frontier || []).length;
    const reach1 = probe1.stats.reached || 0;
    const conv1 = !!probe1.stats.converged;
    const goodShape = frN >= 4 && frN <= 12 && reach1 >= 8;
    /* 深收敛形态：探针在 stopXmet 处收敛，而且已经钻到 24 层以上。
       这种关卡（实测绵延5：conv=Y reach=33 fr=19）的 beam 自己就能一路
       摸到目标区，第二阶段去接续 19 条前沿反而是重复劳动 —— 实测不带门控时
       绵延5 拖到 37.9 秒、解出 169 步；只留阶段 1 则是 30.8 秒、151 步。
       注意这个门控**不能**推广到所有非漏斗形态：对称2（fr=43 reach=15 conv=N）
       和检查3（fr=18 reach=14）恰恰是**只能**靠阶段 2 解出来的，
       实测把 staged 整个关掉它们 60 秒都解不出。差别就在"收敛且深"这四个字。

       ⚠ 修正（2026-12-09）：`deepShape` 以前被送进"宽前沿"那一支，而那一支用的是
       `frontierK:48` 且**不传 stopXmet**，于是阶段 1 是按墙钟截断的、导出 35~40 条前沿；
       紧接着 `frontierGate` 用 `fr<=12` 把它整条拒掉。结果是：这一形态的关
       （绵延8 实测）12 秒白烧 + 切片 272 秒 0 命中 = 300 秒无解。
       现在 deepShape 走独立的「收敛漏斗」支：auto 前沿 + stopXmet 结构收敛 + gateMax 24，
       实测绵延8 6.6~8.2 秒稳定解出 159 步（9/9）。
       门控里加 `fr1 <= 24` 是为了把"收敛但漏斗口太宽"的情况留给宽前沿分支：
       对称3 是 fr=42 且 conv=false，本来也进不来，这条上限只是把边界写清楚。 */
    const deepShape = conv1 && reach1 >= 24 && frN >= 1 && frN <= 24;
    if(probe1.status === 'solved'){
      probe1.stats.method = 'staged';
      keep(probe1, 'staged/probe');
      takeBest(probe1);
    } else if(goodShape){
      /* 形态合适：给 staged 一块较大预算，第二阶段并行跑前沿分支。 */
      const ms = Math.min(Math.round(left() * 0.88), opts.stagedEarlyMs || 30000);
      const st = solveStaged(ctx, {
        maxMs: ms,
        width: opts.stagedWidth || 3000,
        depth: opts.stagedDepth || 340,
        frontierK: 'auto',
        stopXmet: 5,          /* 让阶段 1 按结构收敛，前沿才稳定可复现 */
        perMs: opts.stagedPer || 6000,
        workers: opts.workers,
        lb,                   /* 传给并行版：解已经够短就不必等所有 worker */
      });
      keep(st, 'staged/early');
      takeBest(st);
    } else if(deepShape){
      /* 「收敛漏斗」形态：**结构收敛 + 钻得够深 + 前沿条数在漏斗口范围内**。
       *
       * 这一支原来和宽前沿分支共用「frontierK:48 + frontierGate」的配置，结果是
       * 自相矛盾：阶段 1 用 48 条上限、又不传 stopXmet，于是前沿是被墙钟砍断的
       * 35~40 条；紧接着 frontierGate 的 `fr<=12` 判据把它整条拒掉，12 秒白烧。
       * 实测绵延8（lv_xg94ka）就是这样：probe+staged-early 烧 20s、切片烧 272s，
       * 300 秒预算 0 次解出；而同一形态改用「auto 前沿 + stopXmet 结构收敛」后，
       * 19 条前沿逐条接续，**6.6~8.2 秒稳定解出 159 步（9/9 全中，含重放校验）**。
       *
       * 判据全部来自结构，不含关卡身份：
       *   conv1            —— 阶段 1 撞到了 stopXmet 结构性收敛点（不是被时间砍断）
       *   reach1 >= 24     —— 收敛时已经钻了 24 层以上，目标区确实摸到了
       *   fr1 在 [1, 24]   —— 漏斗口宽度有限；>24 说明是宽前沿（对称3 是 42 条且
       *                       conv=false，仍然走下面的宽前沿分支，保持原行为）
       *
       * 预算给 12 秒：实测 10 秒档 3/3、14 秒档 3/3、18 秒档 3/3，
       * 命中点 6.6~8.2 秒且**完全确定性**（同一解 159 步）。
       * 不给更多是因为这一形态要么很快中、要么不中；多给只是挤压后面的切片。 */
      const cMs = Math.min(Math.round(left() * 0.6), opts.convFunnelMs || 14000);
      const st = solveStaged(ctx, {
        maxMs: cMs,
        width: opts.stagedWidth || 3000,
        depth: opts.stagedDepth || 340,
        frontierK: 'auto',
        stopXmet: 5,
        perMs: opts.stagedPer || 6000,
        workers: opts.workers,
        lb,
        requireConverge: true,
        gateMax: opts.convGateMax == null ? 24 : opts.convGateMax,
      });
      keep(st, 'staged/conv-funnel');
      takeBest(st);
      if(st.status === 'solved') return finish(st, lb, t0, attempts, phase);
    } else {
      /* 其余形态：宽前沿（对称2 fr=43、检查3 fr=18）**必须**保留阶段 2 ——
         实测这两关唯一的解法就藏在阶段 2 的某条前沿分支里，
         把 staged 关掉或掐掉阶段 2，60 秒都解不出来。
       *
       * 注意 deepShape 已经在上面单独成支（收敛漏斗），**不会再走到这里**；
       * 这一支现在只承接"没收敛 / 收敛但漏斗口太宽"的关卡。
       * frontierK 仍用 48：这一支的前沿本来就是被墙钟截断的，
       * 保持与历史行为一致，避免前沿形态整体漂移。 */
      /* 这一支没有传 stopXmet，阶段 1 是按墙钟截断的，导出的前沿就是
       * "9 秒那一刻恰好展开到的那一层"。试过在这里抽两次（换一个阶段 1 时长
       * 再采一次样，想让两份前沿互不相关），实测反而更差：世界5 在 300 秒
       * 预算下从"1/1 解出"变成"2/2 失败" —— 因为份额被对半分，
       * 每次的阶段 2 都不够深。结论：这一支就抽一次，把预算集中给它。 */
      const ms = Math.round(left() * 0.88);
      const st = solveStaged(ctx, {
        maxMs: ms,
        width: opts.stagedWidth || 3000,
        depth: opts.stagedDepth || 340,
        frontierK: opts.frontierK || 48,
        perMs: opts.stagedPer || 7000,
        workers: opts.workers,
        /* deepShape 已单独成支，这里不再需要 stage1Cap / frontierGate */
        /* 这一支的关卡（对称2 / 检查3 这类宽前沿）分支数多、单条都要几秒，
         * 而它们的历史成功来自并行覆盖不同前沿段。**保持并行**，不要换成
         * 热串行 —— 热串行在这里只试到 19~28 条就因为预算用尽而停，
         * 覆盖率反而更低（世界5 实测：热串行 2/4，但它属于 anchorHeavy 形态，
         * 是单独的支，不影响这里）。 */
      });
      keep(st, 'staged/early');
      takeBest(st);
    }
  }

  /* 深搜阶段：**竞争式**而不是平分预算。
     原来按 [0.46, 0.28, 0.14, 0.08] 把时间一片片分下去，即使前一个引擎
     明显卡死也要把它那份跑完。实测绵延 · 第2关，一次 width-4000 的 beam
     3.3 秒就能解出，但在旧调度里它拿不到自己那一份，全流程拖到 45 秒。

     现在改成"切片轮转"：每个引擎每轮只跑一小片，跑完没解出就轮到下一个，
     同时把失败次数记下来做轻度降权（不是永久淘汰，避免一次运气不好就被判死）。
     只要某个引擎在任意一轮解出就立刻收工。 */
  /* 切片要足够长，让"本来一次就能跑完的 beam"能在一两片内结束；
     太短会把一次完整的 beam 切成很多碎段，每段都从头重建前沿，反而更慢。
     但也不能太长：一片 8 秒意味着"某个引擎连跑 8 秒没解出才轮到下一个"，
     而 10 个引擎里往往只有 2~3 个真的有戏 —— 片长过大会把预算锁死在没戏的引擎上。 */
  const sliceMs = Math.max(2000, Math.min(opts.sliceMs || 6000, Math.round(left() * 0.25)));
  lap('probe+staged-early');
  let round = 0;
  const fails = new Map();
  /* 失败计数**不能太早判死**：beam 的推进深度受时间截断，
     而 analyze 的静态场缓存是「越跑越热」的 —— 实测同一关同一参数连跑三次，
     5 秒内能推进的节点数是 116495 → 144495 → 152495，一次比一次深。
     也就是说「重试同一个引擎」不是白跑，第 N 次往往能走到前几次到不了的深度。
     旧版能解出检查2 正是靠这一点（staged 吃光预算后切片只剩 2 秒一片，
     轮转极快，同一个 beam 被反复调用，缓存热了才解出）。
     所以这里把判死阈值从 3 放宽到 7，保留"多轮重试"的机会。 */
  const FAIL_LIMIT = opts.failLimit || 7;
  while(!best && left() > 900 && round < 40){
    let progressed = false;
    for(const s2 of screen){
      if(best || left() < 900) break;
      const name = s2.eng.name;
      const f = fails.get(name) || 0;
      if(f >= FAIL_LIMIT) continue;                 // 连续失败太多轮，本轮跳过
      const ms = Math.min(sliceMs, left());
      if(ms < 700) break;
      const rT = Date.now();
      const r = s2.eng.run(ms);
      r.stats.ms = Date.now() - rT;
      keep(r, name + '#r' + round);
      takeBest(r);
      if(r.status === 'solved'){ progressed = true; break; }
      if(r.stats.bestUnmet != null && r.stats.bestUnmet < (s2.unmet == null ? 999 : s2.unmet)){
        s2.unmet = r.stats.bestUnmet;               // 有进步，清空失败计数
        fails.set(name, 0);
      } else {
        fails.set(name, f + 1);
      }
      progressed = true;
    }
    if(!progressed) break;
    round++;
  }
  lap('slices');

  // 4.5) 两段式收尾：仍然没解出时，用「前沿接续」再打一轮。
  //      这一步专门解决紧供给关卡——前半段搬运、后半段按颜色顺序穿目标的两种
  //      搜索偏好互相冲突，一次 beam 吃不下，拆成两次就行。
  if(!best && left() > 6000 && opts.staged !== false){
    const ms = Math.min(left() - 500, opts.stagedMs || 180000);
    if(ms > 4000){
      const st = solveStaged(ctx, {
        maxMs: ms,
        width: opts.stagedWidth || 3000,
        depth: opts.stagedDepth || 340,
        frontierK: 'auto',
        perMs: opts.stagedPer || 7000,
        workers: opts.workers,
        lb,
      });
      keep(st, 'staged');
      takeBest(st);
      if(best) return finish(best, lb, t0, attempts, phase);
    }
  }

  // 5) 缩短搜索：拿已知解当上界，只找**更短**的解
  //
  //    这里原本是无界有界-A*，两个问题：
  //      a) 它会把剩余预算全花在"证明最优"上。难度计算完全不看 optimal，
  //         只看 steps / nodes / ms，所以证明最优对评分零贡献，纯烧时间。
  //      b) 一旦预算 > 30s，收尾这一段就要吃掉十几秒——"已经拿到答案还要再搜"。
  //
  //    改成：给一段固定的"缩短窗口"（占预算比例 + 绝对上限），并且
  //    一旦搜索要么证明"不存在更短解"、要么找到一条更短解，立刻返回。
  //    找到更短解会让难度更低（更短的解 = 更少步数），所以这里只允许
  //    **变短**，绝不允许变长，难度分数不会被这个改动抬高。
  if(best){
    lap('slices-to-best');
    const sh = shortenWith(ctx, best, lb, budget, left, opts, keep);
    if(sh.res) return finish(sh.res, lb, t0, attempts, phase);
    if(sh.proven){ best.proven = 'optimal'; best.optimal = true; best.stats.proofNodes = sh.proofNodes; }
    lap('shorten');
    return finish(best, lb, t0, attempts, phase);
  }

  let bestUnmet = null;
  for(const x of attempts){
    const v = x.stats && x.stats.bestUnmet;
    if(v == null) continue;
    if(bestUnmet == null || v < bestUnmet) bestUnmet = v;
  }
  return {
    status:'limit', steps:-1, moves:[], optimal:false, proven:'none', lowerBound:lb,
    stats:{ nodes: attempts.reduce((a,x)=>a+(x.stats.nodes||0),0), ms:Date.now()-t0, method:'none',
            bestUnmet, phase,
            attempts: attempts.map(x=>({method:x.stats.method, engine:x.stats.engine, status:x.status, steps:x.steps, nodes:x.stats.nodes, ms:x.stats.ms})) }
  };
}

function finish(res, lb, t0, attempts, phase){
  res.lowerBound = lb;
  res.stats.totalMs = Date.now() - t0;
  /* 把每段的 ms / engine 也带出来：调度优化全是围绕"哪一段吃了多少墙钟"做的，
     只留 nodes 根本看不出慢在哪（曾因此误判 restarts 是瓶颈）。 */
  res.stats.attempts = attempts.map(x=>({ method:x.stats.method, engine:x.stats.engine || null,
                                          status:x.status, steps:x.steps, nodes:x.stats.nodes,
                                          ms:x.stats.ms }));
  if(phase) res.stats.phase = phase;
  if(res.status === 'solved') res.proven = res.optimal ? 'optimal' : 'upper-bound';
  else if(res.status === 'unsolvable') res.proven = 'unsolvable';
  else res.proven = 'none';
  return res;
}

/* ------------------------------ 难度 / 设计评分 ------------------------------ */
/* 旧版加法模型（1.0 + 各项加权）会让最白给的关也有 3~4 分，已废弃。
   新模型在 difficulty.js：乘性合成 + 对数映射，原点 = 1（单房间单目标短解）。 */
const DIFF = require('difficulty');

function difficulty(ctx, res){ return DIFF.difficulty(ctx, res); }
function designScore(ctx, res, diff){ return DIFF.designScore(ctx, res, diff); }
function topologyOf(ctx){ return DIFF.topology(ctx); }

/* ------------------------------ 文字解题过程 ------------------------------ */
function posStr(p){ return p ? (p.x + ',' + p.y) : '?'; }

function describe(ctx, moves){
  let s = E.initialState(ctx);
  const lines = [];
  const roomName = {};
  ctx.order.forEach((id,i)=>{ roomName[id] = '房间' + (i+1); });

  /* 当前被压住的目标格集合：用来在步骤里标出"第 N 步压住了哪个目标"。
     没有这条信息，长解读起来就是一串无意义的走位。 */
  const covered = (st)=>{
    const set = new Set();
    for(const rid of ctx.order){
      const r = st.rooms[rid];
      for(let y=0;y<r.h;y++) for(let x=0;x<r.w;x++){
        const t = r.terr[y][x];
        if(!t || t.t !== 'target') continue;
        const e = E.entityAt(st, rid, x, y);
        if(!e) continue;
        const col = e.type==='head' ? 'white' : (e.type==='shadowHead' ? 'black' : e.color);
        if(col === t.color) set.add(rid + ':' + x + ',' + y + ':' + t.color);
      }
    }
    return set;
  };

  for(let i=0;i<moves.length;i++){
    const d = moves[i];
    const before = s;
    const log = [];
    const prevCov = covered(before);
    const r = E.step(before, d, log);
    if(!r){ lines.push({ i:i+1, dir:d, text:'（非法移动，不应出现）' }); continue; }
    s = r.state;

    const bits = [DIR_CN[d]];
    /* 传送门本身已经报了落点房间，再补一句「跨入房间X」就是重复噪音。
       只在"走门/通道换房间"时才说跨入。 */
    const hasPortal = log.some(e => e.type === 'portal');
    for(const e of log){
      if(e.type === 'room'){
        if(!hasPortal) bits.push('跨入' + (roomName[e.to]||e.to));
      }
      else if(e.type === 'push'){
        if(e.kind === 'box') bits.push('推' + (COLOR_CN[e.color]||e.color) + '箱 → ' + posStr(e.to));
        else if(e.kind === 'worldbox') bits.push('推动【世界箱】→ ' + posStr(e.to) + '（房间位置随之平移）');
        else if(e.kind === 'shadowBody') bits.push('推动影子蛇的' + (COLOR_CN[e.color]||e.color) + '身体节');
        else if(e.kind === 'ownBody') bits.push('推动自己的' + (COLOR_CN[e.color]||e.color) + '身体节（身体截断到 ' + e.cutTo + ' 节）');
      }
      else if(e.type === 'bean') bits.push('吃下' + (COLOR_CN[e.color]||e.color) + '豆，长度→' + e.len);
      else if(e.type === 'portal') bits.push('踩传送门 ' + e.code + ' → ' + (roomName[e.to.roomId]||e.to.roomId) + ' ' + posStr(e.to));
      else if(e.type === 'portalBlocked') bits.push('传送门 ' + e.code + ' 出口被占，原地停留');
      else if(e.type === 'bomb') bits.push('踩到炸弹，死亡');
    }

    /* 目标覆盖变化 */
    const nowCov = covered(s);
    const gained = [];
    for(const k of nowCov) if(!prevCov.has(k)) gained.push(k);
    const lost = [];
    for(const k of prevCov) if(!nowCov.has(k)) lost.push(k);
    if(gained.length){
      bits.push('★压住' + gained.map(k=>{
        const parts = k.split(':');
        const rid = parts[0], xy = parts[1], col = parts[2];
        return (roomName[rid]||rid) + ' ' + xy + '（' + (COLOR_CN[col]||col) + '）';
      }).join('、'));
    }
    if(lost.length) bits.push('目标脱离 ' + lost.length + ' 个');

    const cr = [];
    for(const rid of ctx.order){
      for(const c of ctx.crumbleCells[rid]){
        const a = before.rooms[rid].terr[c.y][c.x];
        const b = s.rooms[rid].terr[c.y][c.x];
        const an = a ? a.n : 0, bn = b ? b.n : 0;
        if(an !== bn) cr.push((roomName[rid]||rid) + '(' + c.x + ',' + c.y + ') ' + an + '→' + bn);
      }
    }
    if(cr.length) bits.push('裂纹砖 ' + cr.join('、'));

    lines.push({ i:i+1, dir:d, text: bits.join('，'), head: posStr(s.head), len: E.playerLen(s),
                 room: roomName[s.head.roomId] || s.head.roomId, win: !!r.win });
    if(r.win) break;
  }
  return lines;
}

function milestones(ctx, moves){
  let s = E.initialState(ctx);
  const out = { beans: [], roomChanges: 0, pushes: 0, portals: 0 };
  for(const d of moves){
    const log = [];
    const r = E.step(s, d, log);
    if(!r) break;
    s = r.state;
    /* 传送门换房间不重复计入「换房间」：它已经在 portals 里算过一次，
       否则 2 个房间的关卡会显示"换房间 13 次"，读起来像数据错了。 */
    const hasPortal = log.some(e => e.type === 'portal');
    for(const e of log){
      if(e.type === 'bean') out.beans.push({ color:e.color, len:e.len });
      if(e.type === 'room' && !hasPortal) out.roomChanges++;
      if(e.type === 'push') out.pushes++;
      if(e.type === 'portal') out.portals++;
    }
    if(r.win) break;
  }
  return out;
}

module.exports = {
  solve, solveBFS, astarCore, astarBounded, solveGuided, solveBeam, solvePushBeam, solveStaged, solveFocus,
  pushBeamToGoal, reachMap, pushTarget, wbIndex,
  difficulty, designScore, topologyOf, describe, milestones, heuristic, impossible, supplyCertificate,
  lowerBound, analyze, worldOffsets, bodySupplyShape, bodyOnlySupplyShape, focusShape, anchorHeavyShape, noGoodsShape
};


});


/* ---- 对外接口 ---- */
var __E = __req('engine');
var __S = __req('solver');
var __D = __req('difficulty');
var __M = __req('metapuzzles');

var API = {
  E: __E, S: __S, D: __D, M: __M,
  setFile: __setFile,
  loadLevels: function(name){ return __E.loadLevels(name || 'levels.js'); },
  version: 'websolver-1',
};
global.__WEBSOLVER = API;
})(typeof self !== 'undefined' ? self : this);
