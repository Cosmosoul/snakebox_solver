'use strict';
/* =========================================================================
 * solver_worker.js —— 在 Web Worker 里跑求解，主线程界面不冻结
 *
 * 协议：
 *   in  { type:'solve', raw, idx, live|null, budgetMs }
 *       live = null      → 从关卡开局解
 *       live = {...}     → 从「当前局面」继续解（玩家已经走了一些步）
 *   out { type:'done', res } | { type:'error', message }
 *
 * ★ 为什么起点要自己构造：
 *   引擎的 state 上挂着 ctx 引用（applyMove 里要读 ctx.hasWB / ctx.byId），
 *   而 ctx 里带函数，postMessage 过不来。所以主线程只传纯数据 live，
 *   Worker 这边用同一份 raw 重建 ctx，再把 live 覆盖到 initialState 上。
 *   两边 buildContext 是同一个函数，所以结果完全一致。
 * ========================================================================= */

importScripts('solver_bundle.js');

var W = self.__WEBSOLVER;
if (!W) {
  self.postMessage({ type: 'error', message: 'solver_bundle.js 没有正确初始化' });
}

/* live 局面 → 引擎 state（就地覆盖 initialState） */
function applyLive(ctx, live) {
  var st = W.E.initialState(ctx);
  if (!live || !live.head) return st;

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
  return st;
}

/* 解出来之后立刻用引擎原样重放一遍。
   求解器和游戏本体的移动编码曾经不一致（'U/D/L/R' vs 'up/down/left/right'），
   那种 bug 只有真正重放才会暴露 —— 所以把「重放到通关」当作交付前的硬门禁，
   不通过就当失败，绝不把假解送到界面上。 */
function verify(ctx, start, res) {
  if (!res || res.status !== 'solved') return { ok: false, reason: res ? res.status : 'no-result' };
  var st = start;
  try {
    for (var i = 0; i < res.moves.length; i++) {
      var rr = W.E.step(st, res.moves[i]);
      if (!rr) return { ok: false, reason: '第 ' + (i + 1) + ' 步非法' };
      st = rr.state;
      if (rr.dead) return { ok: false, reason: '第 ' + (i + 1) + ' 步死亡' };
    }
    if (!W.E.isWin(st)) return { ok: false, reason: '走完未通关' };
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: '重放异常：' + (e && e.message) };
  }
}

self.onmessage = function (e) {
  var msg = e.data || {};
  if (msg.type !== 'solve') return;

  var t0 = Date.now();
  try {
    var ctx = W.E.buildContext(msg.raw, msg.idx | 0);

    /* 中途局面：把起点换成玩家当前所在的状态 */
    var start = null;
    if (msg.live && msg.live.head) {
      start = applyLive(ctx, msg.live);
      ctx.__forcedStart = start;
    }

    var opts = { budgetMs: msg.budgetMs || 45000, workers: 1 };
    /* 中途局面的剩余目标数和静态 targetCount 不一致，供给证明会误判无解，
       所以一律跳过供给剪枝，直接搜。 */
    if (start) opts.forceSearch = true;
    if (msg.opts) for (var k in msg.opts) opts[k] = msg.opts[k];

    var res = W.S.solve(ctx, opts);

    var base = start || ctx.__forcedStart || W.E.initialState(ctx);
    var v = verify(ctx, start || W.E.initialState(ctx), res);
    if (res.status === 'solved' && !v.ok) {
      res.status = 'invalid';
      res.verifyReason = v.reason;
    }

    var diff = null;
    try {
      var d = W.S.difficulty(ctx, res);
      diff = (typeof d === 'number') ? d : (d && typeof d.score === 'number' ? d.score : null);
    } catch (err) { /* 难度只是展示项 */ }

    self.postMessage({
      type: 'done',
      res: {
        status: res.status,
        steps: res.steps,
        moves: res.moves || [],
        optimal: !!res.optimal,
        proven: res.proven || null,
        lowerBound: (typeof res.lowerBound === 'number' && isFinite(res.lowerBound)) ? res.lowerBound : null,
        method: (res.stats && res.stats.method) || null,
        nodes: (res.stats && res.stats.nodes) || 0,
        difficulty: diff,
        reason: (res.stats && res.stats.reason) || res.verifyReason || null,
        fromLive: !!start,
        ms: Date.now() - t0,
      },
    });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: String((err && err.stack) || err),
      ms: Date.now() - t0,
    });
  }
};