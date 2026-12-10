'use strict';
/* =========================================================================
 * game_bridge.js —— 发现同源游戏、读出当前关卡与实时局面、把解法打回游戏
 *
 * 三种接入方式，按可靠性从高到低：
 *   A. 内嵌 iframe（同源）  —— 直接读 iframe.contentWindow.__FXD.G，拿到**实时局面**
 *   B. 同源 fetch          —— 读线上 levels.js + localStorage 里的关卡库
 *   C. 手动粘贴            —— 从游戏 iframe 里 dump 一段 JSON 粘进来（跨域兜底）
 *
 * ★ 关于「当前局面」为什么一定要转换：
 *   游戏运行时把物体存在 G.level.rooms[i].objects[y][x]，而求解内核的
 *   buildContext(raw) 要求入参是「关卡原始数据」形状（terrain/objects/start/...）。
 *   两者九成相同，但有三处必须在转换时抹平，否则解出来的路径在游戏里走不通：
 *     1) 游戏给每个箱子挂了 _originKey（UI 用），引擎的 stateKey 不该看见它；
 *     2) spawn（出生点标记）游戏在 initPlay 里已经清掉，但引擎 buildContext 也会清 —— 保持都不清；
 *     3) start 要改成「当前蛇头 + 当前朝向后推断出的身体」，而不是关卡原始出生点。
 *   所以这里统一 dump 成「一个自洽的关卡对象」，把 start 换成当前局面，
 *   引擎就会从当前局面开始算。
 * ========================================================================= */

(function (global) {
  'use strict';

  var DEFAULT_GAME_URL = 'https://cosmosoul.github.io/snake-the-box/';

  /* ---------------------------------------------------------------- 工具 */

  function clone(o) {
    return o == null ? o : JSON.parse(JSON.stringify(o));
  }

  /* 把游戏里的 objects 数组清洗成引擎能吃的形状 */
  function cleanObjects(rows) {
    if (!Array.isArray(rows)) return rows;
    return rows.map(function (row) {
      if (!Array.isArray(row)) return row;
      return row.map(function (o) {
        if (!o || typeof o !== 'object') return null;
        var c = {};
        for (var k in o) {
          if (k === '_originKey') continue;          // UI 私有字段，引擎不认
          if (k === '_anim') continue;
          c[k] = o[k];
        }
        // 空对象等于没有
        var has = false;
        for (var kk in c) { has = true; break; }
        return has ? c : null;
      });
    });
  }

  /* 把游戏里的 terrain 清洗成引擎形状（beat 砖引擎侧自己会清，这里不动） */
  function cleanTerrain(rows) {
    if (!Array.isArray(rows)) return rows;
    return rows.map(function (row) {
      if (!Array.isArray(row)) return row;
      return row.map(function (t) {
        if (!t || typeof t !== 'object') return null;
        var c = {};
        for (var k in t) {
          if (k === '_anim' || k === '_seed') continue;
          c[k] = t[k];
        }
        var has = false;
        for (var kk in c) { has = true; break; }
        return has ? c : null;
      });
    });
  }

  /* 由 G 当前局面反推一个「bodyColors + facing」自洽的 start。
     游戏里 G.path 是 [尾巴..头]，头在最后；bodyColors[i] 对应第 i 节身体。
     引擎 initialState 会按 facing 从 head 往回铺身体，所以要求身体在头后方
     连成一条直线 —— 贪吃蛇正常走路就是这个形状，但如果中途断身成箱了，
     身体长度就不等于 bodyColors 长度，这时候直接把 path 喂给引擎更稳妥。
     我们走后者：直接构造 state，不依赖 start 反推。 */
  function dumpFromGame(G, LEVELS) {
    if (!G || !G.level) return null;

    var level = G.level;
    var rooms = (level.rooms || []).map(function (r) {
      return {
        id: r.id,
        w: r.w,
        h: r.h,
        terrain: cleanTerrain(r.terrain),
        objects: cleanObjects(r.objects),
      };
    });

    /* 用当前局面覆盖 start 会让「从当前局面解」和「从开局解」混在一起。
       这里明确分两种产物：
         rawLevel —— 关卡骨架（布局/房间/地形），start 保留原始出生点
         live     —— 当前局面（头/身体/朝向/影子），单独传
       求解器要中途续解时用 rawLevel + forcedStart(live)。 */
    var rawLevel = {
      id: level.id,
      themeId: level.themeId,
      name: level.name,
      version: level.version,
      rooms: rooms,
      layout: clone(level.layout || []),
      passageWidth: level.passageWidth || 3,
      start: clone(level.start || {}),
      shadows: clone(level.shadows || (level.shadow ? [level.shadow] : [])),
    };

    var live = {
      head: G.head ? { roomId: G.head.roomId, x: G.head.x, y: G.head.y } : null,
      path: (G.path || []).map(function (p) { return { roomId: p.roomId, x: p.x, y: p.y }; }),
      bodyColors: (G.bodyColors || []).slice(),
      facing: G.facing || 'right',
      shadows: (G.shadows || []).map(function (sh) {
        return {
          head: sh.head ? { roomId: sh.head.roomId, x: sh.head.x, y: sh.head.y } : null,
          path: (sh.path || []).map(function (p) { return { roomId: p.roomId, x: p.x, y: p.y }; }),
          bodyColors: (sh.bodyColors || []).slice(),
          facing: sh.facing || 'right',
          dead: !!sh.dead,
        };
      }),
      steps: G.steps || 0,
      win: !!G.win,
      dead: !!G.dead,
      stuck: !!G.stuck,
      screen: G.screen,
      currentLevelIdx: (typeof G.currentLevelIdx === 'number') ? G.currentLevelIdx : null,
    };

    return { rawLevel: rawLevel, live: live, levels: LEVELS || null };
  }

  /* live 局面 → 引擎 state。
     注意：这必须**用引擎自己的 buildContext 建一次 ctx**，因为 state 里挂着 ctx 引用，
     直接拿裸对象拼出来的 state 会让 applyMove 里的 ctx.hasWB / ctx.byId 崩掉。 */
  function liveToState(E, rawLevel, live) {
    var ctx = E.buildContext(rawLevel, 0);
    var st = E.initialState(ctx);

    if (live && live.head) {
      st.head = { roomId: live.head.roomId, x: live.head.x, y: live.head.y };
      st.path = (live.path && live.path.length)
        ? live.path.map(function (p) { return { roomId: p.roomId, x: p.x, y: p.y }; })
        : [{ roomId: live.head.roomId, x: live.head.x, y: live.head.y }];
      st.bodyColors = (live.bodyColors || []).slice();
      st.facing = live.facing || 'right';
      st.shadows = (live.shadows || []).map(function (sh) {
        return {
          head: sh.head ? { roomId: sh.head.roomId, x: sh.head.x, y: sh.head.y } : null,
          path: (sh.path || []).map(function (p) { return { roomId: p.roomId, x: p.x, y: p.y }; }),
          bodyColors: (sh.bodyColors || []).slice(),
          facing: sh.facing || 'right',
          dead: !!sh.dead,
        };
      });
      st.dead = !!live.dead;
      st.deathReason = null;
    }
    return st;
  }

  /* ------------------------------------------------------------ 发现游戏 */

  /* 同源探测：把若干候选地址挨个 fetc​h，看哪个是游戏首页（含 __FXD / snack_the_box_v1） */
  function probeGameUrl(url) {
    return fetch(url, { method: 'GET', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text();
      })
      .then(function (txt) {
        var isGame = txt.indexOf('__FXD') >= 0 || txt.indexOf('snack_the_box_v1') >= 0
                  || txt.indexOf('Snack the Box') >= 0;
        return isGame;
      })
      .catch(function () { return false; });
  }

  /* 在 localStorage 里翻「关卡库」：编辑器存的是 snakebox_levels_v6 */
  function readLocalLevels() {
    var out = [];
    var keys = ['snakebox_levels_v6', 'snack_the_box_v1'];
    for (var i = 0; i < keys.length; i++) {
      try {
        var raw = localStorage.getItem(keys[i]);
        if (!raw) continue;
        var d = JSON.parse(raw);
        if (d && Array.isArray(d.levels) && d.levels.length) {
          out.push({ key: keys[i], levels: d.levels, themes: d.themes || [], currentLevelIdx: d.currentLevelIdx });
        }
      } catch (e) { /* 坏数据忽略 */ }
    }
    return out;
  }

  function readProgress() {
    try {
      var raw = localStorage.getItem('snack_the_box_v1');
      if (!raw) return null;
      var d = JSON.parse(raw);
      return d && typeof d === 'object' ? d : null;
    } catch (e) { return null; }
  }

  /* ------------------------------------------------------- iframe 接管 */

  /* 从 iframe 里取实时 G。跨域会直接抛，调用方据此降级。 */
  function peekGame(iframe) {
    if (!iframe || !iframe.contentWindow) return null;
    var w;
    try { w = iframe.contentWindow; } catch (e) { return null; }
    var fxd;
    try { fxd = w.__FXD; } catch (e) { return null; }   // 跨域在这里炸
    if (!fxd || !fxd.G) return null;
    var LEVELS = null;
    try { LEVELS = w.LEVELS || null; } catch (e) { LEVELS = null; }
    /* dumpFromGame 在 G.level 还没建立时（标题屏/大厅）返回 null。
       这是**正常状态**，不是错误 —— 调用方要能区分「连上了但没在关卡里」
       和「没连上」，所以这里返回带 fxd 的对象、rawLevel 为 null。 */
    var out = dumpFromGame(fxd.G, LEVELS);
    if (!out) {
      return {
        fxd: fxd,
        rawLevel: null,
        live: null,
        levels: LEVELS,
        inLevel: false,
        screen: fxd.G.screen,
      };
    }
    out.fxd = fxd;
    out.inLevel = true;
    out.screen = fxd.G.screen;
    return out;
  }

  /* 把一串方向依次打进游戏。
     直接调 tryMove 比派发 KeyboardEvent 稳：不依赖焦点，也不会被输入框吞掉。
     但 tryMove 里有转场（PRT/SCN）会吞步，所以每一步都要等「步数真的 +1」再继续，
     否则会静默丢步 —— 报告回放里踩过这个坑，当时表现为"蛇头不动"。 */
  function playMoves(iframe, moves, hooks) {
    hooks = hooks || {};
    var onStep = hooks.onStep || function () {};
    var onDone = hooks.onDone || function () {};
    var onFail = hooks.onFail || function () {};

    var w = iframe.contentWindow;
    var fxd = w.__FXD;
    if (!fxd || !fxd.G) { onFail('读不到游戏状态（可能跨域）'); return; }
    if (typeof w.tryMove !== 'function') { onFail('游戏没有暴露 tryMove'); return; }

    var i = 0;
    var waited = 0;
    var lastSteps = -1;
    var stuck = 0;

    /* ⚠ 每轮都重新读 fxd.G，绝不缓存。
       游戏里 restartLevel / startLevel 都包了 SCN 转场，转场回调里可能重建状态；
       缓存引用会让回放跑在一个「已经不生效」的对象上，表现为一步都走不动、
       却报「回放结束」。 */
    function G(){ return fxd.G; }
    /* 两个独立的「忙」标志都要看：
         G.transition.active —— 同关内切房间的滑动
         SCN.active          —— 换关/重开的黑场转场，SCN.transition(fn) 会把 fn
                                推迟到 out 阶段结束才执行。漏看它就会把按键
                                打进「已经被丢弃」的旧局面上，静默丢步。 */
    function busy(){
      var g = G();
      if (g && g.transition && g.transition.active) return true;
      if (fxd.SCN && fxd.SCN.active) return true;
      return false;
    }

    function tick() {
      var g = G();
      if (!g) { onFail('游戏状态消失了（页面可能被刷新）'); return; }

      /* ① 等游戏真的进了关卡。restartLevel 是异步转场，转场期间 screen 可能还是旧值。 */
      if (g.screen !== 'playing') {
        if (waited++ > 150) { onFail('游戏不在关卡中（screen=' + g.screen + '）'); return; }
        setTimeout(tick, 100);
        return;
      }
      if (busy()) {
        if (waited++ > 150) { onFail('游戏一直在转场，未能开始回放'); return; }
        setTimeout(tick, 80);
        return;
      }
      waited = 0;

      if (g.win) { onDone({ reason: 'win' }); return; }
      if (g.dead) { onFail('游戏中已死亡，停止播放'); return; }
      if (g.paused) { onFail('游戏处于暂停，先按 Esc 恢复'); return; }
      if (i >= moves.length) { onDone({ reason: 'end' }); return; }

      var dir = moves[i];
      var beforeSteps = g.steps | 0;
      var beforeHead = g.head ? (g.head.roomId + ':' + g.head.x + ',' + g.head.y) : '';
      var tries = 0;

      (function attempt() {
        var gg = G();
        if (!gg) { onFail('游戏状态消失'); return; }
        if (gg.win) { onDone({ reason: 'win' }); return; }

        if (tries++ > 40) {
          onFail('第 ' + (i + 1) + '/' + moves.length + ' 步（' + dir + '）推不动，'
            + '局面和解不匹配（当前 steps=' + (gg.steps | 0) + '）');
          return;
        }
        if (busy()) { setTimeout(attempt, 80); return; }

        try { w.tryMove(dir); } catch (e) { onFail('tryMove 抛错：' + e.message); return; }

        var nowSteps = gg.steps | 0;
        var nowHead = gg.head ? (gg.head.roomId + ':' + gg.head.x + ',' + gg.head.y) : '';
        if (nowSteps !== beforeSteps || nowHead !== beforeHead || gg.win) {
          i++;
          stuck = 0;
          onStep(i, dir, gg);
          setTimeout(tick, hooks.gap == null ? 45 : hooks.gap);
        } else {
          setTimeout(attempt, 80);
        }
      })();
    }
    tick();
  }

  /* 把当前关卡和局面打到界面上：一次性 dump 成可交给 worker 的数据 */
  function snapshot(iframe) {
    var peek = peekGame(iframe);
    if (!peek) return null;
    return peek;
  }

  global.GameBridge = {
    DEFAULT_GAME_URL: DEFAULT_GAME_URL,
    probeGameUrl: probeGameUrl,
    readLocalLevels: readLocalLevels,
    readProgress: readProgress,
    peekGame: peekGame,
    dumpFromGame: dumpFromGame,
    liveToState: liveToState,
    playMoves: playMoves,
    snapshot: snapshot,
    clone: clone,
  };
})(typeof self !== 'undefined' ? self : this);