'use strict';
/* =========================================================================
 * solver_bridge.js —— 主线程侧的求解封装
 *
 * 职责：
 *   1) 懒加载 bundle（只用来做「构造 forcedStart 状态」和「本地校验」，
 *      真正的重搜索在 Worker 里）；
 *   2) 把「关卡骨架 + 当前局面」翻译成 Worker 能吃的数据。
 *
 * 为什么主线程也要 bundle：live 局面要变成引擎 state，必须用 engine.buildContext
 * 建 ctx（state 上挂着 ctx 引用）。这个转换很便宜（几毫秒），放主线程没问题；
 * 但如果放 Worker 里做，就得把 raw 和 live 都搬两遍，反而慢。
 * 所以约定：主线程只做「转换」，Worker 只做「搜索」。
 * ========================================================================= */

(function (global) {
  'use strict';

  var readyPromise = null;

  /* 动态加载 bundle（同目录，同步可预期） */
  function ensureBundle() {
    if (global.__WEBSOLVER) return Promise.resolve(global.__WEBSOLVER);
    if (readyPromise) return readyPromise;
    readyPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'solver_bundle.js';
      s.onload = function () {
        if (global.__WEBSOLVER) resolve(global.__WEBSOLVER);
        else reject(new Error('solver_bundle.js 加载后没有 __WEBSOLVER'));
      };
      s.onerror = function () { reject(new Error('solver_bundle.js 加载失败')); };
      document.head.appendChild(s);
    });
    return readyPromise;
  }

  /* live 局面 → 引擎 state 的纯数据快照。
     注意 stateKey 会跳过 ctx 字段，所以可以直接把 state 里的关键部分挑出来发包。 */
  function buildForcedStartSnapshot(W, rawLevel, live) {
    var E = W.E;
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

    /* 只把可结构化克隆的部分打包：ctx / rooms 里的函数不能过 postMessage，
       但 state 的 rooms 是纯数据（terr/objs 数组），所以可以整体带走。
       ctx 本身必须丢掉 —— 到了 Worker 里会用同一份 raw 重建，得到等价的 ctx。 */
    var out = {
      head: st.head,
      path: st.path,
      bodyColors: st.bodyColors,
      facing: st.facing,
      shadows: st.shadows,
      dead: st.dead,
      deathReason: null,
      owned: {},
    };
    return out;
  }

  global.SolverBridge = {
    ensureBundle: ensureBundle,
    buildForcedStartSnapshot: buildForcedStartSnapshot,
  };
})(typeof self !== 'undefined' ? self : this);