'use strict';
/* =========================================================================
 * app.js —— websolver 主控
 *
 * 流程：
 *   1) 自动发现游戏：先看有没有已开着的同源游戏标签页（BroadcastChannel 握手），
 *      再探测候选 URL 的首页是否真的返回游戏，最后兜底让用户填地址 / 粘贴。
 *   2) 用 iframe 把游戏装进来，读 __FXD.G 拿到**实时局面**。
 *   3) 把「关卡骨架 + 当前局面」交给 Worker 求解（workers=1，纯 CPU 搜索）。
 *   4) 结果三步交付：显示步数与耗时 / 逐步打回游戏 / 生成可复制的方向序列。
 *
 * 设计取舍：
 *   - 不做「自动帮玩家走完」。求解是给卡住的玩家看的，所以要能一步一停、能暂停。
 *   - 求解一定在 Worker 里跑。世界级的关在浏览器单线程要几十秒，放主线程页面必卡死。
 *   - 中途局面求解要剥离「已满足的目标」计数差异，否则供给证明会误判无解。
 * ========================================================================= */

(function () {
  /* SB = 游戏桥接（发现游戏 / 读局面 / 回放）
     SL = 求解桥接（加载 bundle / 构造起点）
     两者职责不同，早期版本混用了同一个名字，导致 app 里调 SB.readLocalLevels 直接炸。 */
  var SB = window.GameBridge;
  var SL = window.SolverBridge;

  /* ---------------------------------------------------------------- DOM */
  var $ = function (s) { return document.querySelector(s); };
  var el = {
    gameFrame: $('#gameFrame'),
    frameWrap: $('#frameWrap'),
    urlInput: $('#urlInput'),
    btnLoad: $('#btnLoad'),
    btnDetect: $('#btnDetect'),
    tabList: $('#tabList'),
    tabManual: $('#tabManual'),
    panelLevels: $('#panelLevels'),
    panelManual: $('#panelManual'),
    manualText: $('#manualText'),
    btnManual: $('#btnManual'),
    selLevels: $('#selLevels'),
    levelMeta: $('#levelMeta'),
    btnSolve: $('#btnSolve'),
    btnStop: $('#btnStop'),
    btnDump: $('#btnDump'),
    btnReset: $('#btnReset'),
    budgetSel: $('#budgetSel'),
    status: $('#status'),
    statusText: $('#statusText'),
    result: $('#result'),
    log: $('#log'),
    btnPlay: $('#btnPlay'),
    btnPlaySlow: $('#btnPlaySlow'),
    btnCopy: $('#btnCopy'),
    chkLive: $('#chkLive'),
    liveDot: $('#liveDot'),
    liveText: $('#liveText'),
    statSteps: $('#statSteps'),
    statMs: $('#statMs'),
    statMethod: $('#statMethod'),
    statDiff: $('#statDiff'),
    movesBox: $('#movesBox'),
  };

  var state = {
    gameUrl: SB.DEFAULT_GAME_URL,
    loaded: false,
    levels: null,          // [{raw, id, name, themeName, isLive}]
    selected: -1,
    worker: null,
    running: false,
    lastResult: null,
    playing: false,
    autoFollow: true,
  };

  /* ------------------------------------------------------------- 小工具 */
  function log(msg, cls) {
    var d = document.createElement('div');
    d.className = 'logline' + (cls ? ' ' + cls : '');
    var t = new Date();
    var hh = String(t.getHours()).padStart(2, '0');
    var mm = String(t.getMinutes()).padStart(2, '0');
    var ss = String(t.getSeconds()).padStart(2, '0');
    d.textContent = '[' + hh + ':' + mm + ':' + ss + '] ' + msg;
    el.log.appendChild(d);
    el.log.scrollTop = el.log.scrollHeight;
    while (el.log.children.length > 200) el.log.removeChild(el.log.firstChild);
  }

  function setStatus(kind, text) {
    el.status.className = 'status ' + kind;
    el.statusText.textContent = text;
  }

  function fmtMs(ms) {
    if (ms == null) return '—';
    if (ms < 1000) return ms + ' ms';
    return (ms / 1000).toFixed(ms < 10000 ? 1 : 0) + ' s';
  }

  function themeNameOf(levels, lv) {
    if (!levels || !levels.themes || !lv || !lv.themeId) return '';
    for (var i = 0; i < levels.themes.length; i++) {
      if (levels.themes[i].id === lv.themeId) {
        var n = levels.themes[i].name;
        if (n && typeof n === 'object') return n['zh-CN'] || n.en || n['zh-TW'] || '';
        return n || '';
      }
    }
    return '';
  }

  function levelLabel(lv) {
    var tn = themeNameOf(state.levels, lv);
    var nm = lv && lv.name;
    if (nm && typeof nm === 'object') nm = nm['zh-CN'] || nm.en || '';
    var parts = [];
    if (tn) parts.push(tn);
    if (nm) parts.push(nm);
    if (!parts.length) parts.push(lv.id || '(无名关)');
    return parts.join(' · ');
  }

  /* ------------------------------------------------------- 关卡库装载 */
  function buildLevelList(levelsArr, themes) {
    var list = [];
    for (var i = 0; i < levelsArr.length; i++) {
      var lv = levelsArr[i];
      if (!lv || !lv.rooms) continue;
      list.push({
        index: i,
        id: lv.id || ('#' + (i + 1)),
        raw: lv,
        label: '',
      });
    }
    return list;
  }

  /* ---------------------------------------------------- 发现 / 载入游戏 */

  function detectFromLocalStorage() {
    var found = SB.readLocalLevels();
    if (found.length) {
      var f = found[0];
      log('本地存档里发现关卡库：' + f.key + '（' + f.levels.length + ' 关）', 'ok');
      adoptLevels(f.levels, f.themes, null);
      return true;
    }
    return false;
  }

  /* 同目录里的 levels.js 是随包发布的兜底关卡库。
     它不经 iframe、不等网络、不依赖 localStorage —— 保证页面一打开就有关卡可解。
     顺序上排在 localStorage 之后、线上 fetch 之前。 */
  function fetchBundledLevels() {
    return fetch('levels.js', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (txt) {
        var win = {};
        new Function('window', 'globalThis', 'LEVELS', txt)(win, win, undefined);
        var L = win.LEVELS;
        if (!L || !Array.isArray(L.levels)) throw new Error('不是关卡文件');
        log('载入包内关卡库 levels.js：' + L.levels.length + ' 关', 'ok');
        adoptLevels(L.levels, L.themes, null);
        return true;
      })
      .catch(function (e) {
        log('包内关卡库不可用：' + e.message, 'warn');
        return false;
      });
  }

  function adoptLevels(levelsArr, themes, currentIdx) {
    state.levels = { levels: levelsArr, themes: themes || [] };
    var list = buildLevelList(levelsArr, themes);
    for (var i = 0; i < list.length; i++) list[i].label = levelLabel(levelsArr[list[i].index]);
    state.levelList = list;

    el.selLevels.innerHTML = '';
    var opt0 = document.createElement('option');
    opt0.value = '-1';
    opt0.textContent = '（用游戏里的实时局面）';
    el.selLevels.appendChild(opt0);
    for (var j = 0; j < list.length; j++) {
      var o = document.createElement('option');
      o.value = String(j);
      o.textContent = (j + 1) + '. ' + list[j].label;
      el.selLevels.appendChild(o);
    }
    state.selected = -1;
    if (typeof currentIdx === 'number' && currentIdx >= 0 && currentIdx < list.length) {
      el.selLevels.value = String(currentIdx);
      state.selected = currentIdx;
      selectLevel(currentIdx);
    }
    updateLevelMeta();
    refreshSolveEnabled();
  }

  function selectLevel(j) {
    state.selected = j;
    if (j >= 0 && state.levelList && state.levelList[j]) {
      var it = state.levelList[j];
      log('选中 ' + it.label + '（' + it.id + '）');
    }
    updateLevelMeta();
    refreshSolveEnabled();
  }

  function updateLevelMeta() {
    if (state.selected >= 0 && state.levelList && state.levelList[state.selected]) {
      var lv = state.levelList[state.selected].raw;
      var rooms = (lv.rooms || []).length;
      var tgts = 0;
      var boxes = 0, bottles = 0;
      for (var r = 0; r < rooms; r++) {
        var room = lv.rooms[r];
        for (var y = 0; y < room.h; y++) {
          for (var x = 0; x < room.w; x++) {
            var t = room.terrain[y] && room.terrain[y][x];
            if (t && t.t === 'target') tgts++;
            var o = room.objects[y] && room.objects[y][x];
            if (o && o.o === 'box') boxes++;
            if (o && o.o === 'paintbottle') bottles++;
          }
        }
      }
      el.levelMeta.textContent = rooms + ' 房间 / ' + tgts + ' 目标 / ' + boxes + ' 箱子'
        + (bottles ? (' / ' + bottles + ' 颜料瓶') : '');
    } else {
      el.levelMeta.textContent = '将使用内嵌游戏里的当前局面（含你已走的步数）';
    }
  }

  function refreshSolveEnabled() {
    var ok = false;
    if (state.selected >= 0) ok = true;
    else if (state.loaded) ok = true;
    el.btnSolve.disabled = !ok || state.running;
    el.btnDump.disabled = !state.loaded;
    el.btnReset.disabled = !state.loaded;
  }

  /* 载入 iframe，等它真正跑起来 */
  function loadGame(url) {
    state.gameUrl = url || (el.urlInput.value || '').trim() || SB.DEFAULT_GAME_URL;
    try { localStorage.setItem('websolver.gameUrl', state.gameUrl); } catch (e) {}

    setStatus('busy', '正在载入游戏…');
    el.gameFrame.src = state.gameUrl;
    state.loaded = false;
    refreshSolveEnabled();

    var waited = 0;
    var timer = setInterval(function () {
      waited += 250;
      var peek = null;
      try { peek = SB.peekGame(el.gameFrame); } catch (e) {}
      if (peek) {
        clearInterval(timer);
        state.loaded = true;
        onGameReady(peek);
        return;
      }
      if (waited > 20000) {
        clearInterval(timer);
        // 载入超时：可能是跨域，或者游戏还没进入界面。降级到「同源 fetch 关卡库」
        log('未能读到 iframe 内部状态（可能跨域或页面未就绪），改用同源关卡库模式', 'warn');
        var got = detectFromLocalStorage();
        if (!got) fetchLevelsFile();
        setStatus('warn', '已载入页面，但读不到实时局面');
        refreshSolveEnabled();
      }
    }, 250);
  }

  function onGameReady(peek) {
    if (!peek.inLevel) {
      /* 连上了，但游戏还在标题屏/大厅 —— 这是正常状态，不是错误。 */
      log('已连上游戏，当前在' + (peek.screen === 'hub' ? '大厅' : peek.screen === 'title' ? '标题屏' : '菜单') + '，进关卡后即可读实时局面', 'ok');
      setStatus('ok', '已连上游戏（未在关卡中）');
      updateLiveBadge(peek);
      refreshSolveEnabled();
      return;
    }
    log('已连上游戏：读到实时局面（' + (peek.rawLevel.rooms || []).length + ' 房间）', 'ok');
    setStatus('ok', '已连上游戏');
    /* 游戏里的关卡库是权威版本（可能被编辑器改过），优先用它。
       但如果用户已经在包内关卡库里选了某关，就不打断他的选择。 */
    if (peek.levels && peek.levels.levels && (!state.levelList || !state.levelList.length)) {
      adoptLevels(peek.levels.levels, peek.levels.themes, peek.live.currentLevelIdx);
    } else if (peek.levels && peek.levels.levels
               && state.levelList && peek.levels.levels.length !== state.levelList.length) {
      log('提示：游戏里的关卡数（' + peek.levels.levels.length
        + '）和当前列表（' + state.levelList.length + '）不同，仍按当前列表解题', 'warn');
    }
    updateLiveBadge(peek);
    refreshSolveEnabled();
  }

  function updateLiveBadge(peek) {
    if (!peek) {
      el.liveDot.className = 'live-dot off';
      el.liveText.textContent = '未连接';
      return;
    }
    var G = peek.fxd && peek.fxd.G;
    var playing = G && G.screen === 'playing';
    el.liveDot.className = 'live-dot' + (playing ? ' on' : '');
    if (playing) {
      var lv = peek.live;
      el.liveText.textContent = '局中 · 已走 ' + (lv.steps || 0) + ' 步';
    } else {
      el.liveText.textContent = (G && G.screen) === 'hub' ? '在大厅' : '未在关卡中';
    }
  }

  function fetchLevelsFile() {
    var base = state.gameUrl.replace(/[^/]*$/, '');
    fetch(base + 'levels.js', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (txt) {
        var win = {};
        new Function('window', 'globalThis', 'LEVELS', txt)(win, win, undefined);
        var L = win.LEVELS;
        if (!L || !Array.isArray(L.levels)) throw new Error('不是关卡文件');
        log('从线上拉到 levels.js：' + L.levels.length + ' 关', 'ok');
        adoptLevels(L.levels, L.themes, null);
      })
      .catch(function (e) {
        log('拉取 levels.js 失败：' + e.message, 'warn');
      });
  }

  /* ------------------------------------------------------------- 求解 */

  function ensureWorker() {
    if (state.worker) return state.worker;
    var w = new Worker('solver_worker.js');
    w.onmessage = onWorkerMessage;
    w.onerror = function (e) {
      log('求解线程出错：' + (e.message || e), 'bad');
      finishRun();
    };
    state.worker = w;
    return w;
  }

  function onWorkerMessage(e) {
    var m = e.data || {};
    if (m.type === 'done') {
      onSolved(m.res);
    } else if (m.type === 'error') {
      log('求解失败：' + m.message, 'bad');
      setStatus('bad', '求解出错');
      finishRun();
    }
  }

  function currentPayload() {
    /* 优先用「实时局面」——这是这个工具和离线求解器的本质区别 */
    var peek = null;
    try { peek = SB.peekGame(el.gameFrame); } catch (e) {}
    if (peek && peek.fxd && peek.fxd.G && peek.inLevel && (peek.fxd.G.screen === 'playing')) {
      var G = peek.fxd.G;
      var live = peek.live;
      var isFresh = (live.steps === 0);
      if (!isFresh && G.win) {
        log('这关游戏里已经通关了', 'warn');
        return null;
      }
      if (!isFresh && !state.autoFollow) {
        /* 用户关掉了跟随：就用选中的关卡从开局解 */
        return levelPayload(state.selected);
      }
      if (!isFresh) {
        log('从当前局面继续解（已走 ' + live.steps + ' 步）');
        /* 中途局面的 ctx.start 仍是原始出生点，solver 内部多处会读它。
           这里不覆盖 start，而是把 live 单独交给 Worker，
           由 Worker 用同一份 raw 重建 ctx 后套到 initialState 上。 */
        return {
          raw: peek.rawLevel,
          idx: peek.live.currentLevelIdx != null ? peek.live.currentLevelIdx : 0,
          live: live,
          fromLive: true,
        };
      }
      log('从关卡开局解（游戏里还没走）');
      return {
        raw: peek.rawLevel,
        idx: peek.live.currentLevelIdx != null ? peek.live.currentLevelIdx : 0,
        live: null,
        fromLive: false,
      };
    }
    return levelPayload(state.selected);
  }

  function levelPayload(j) {
    if (j < 0 || !state.levelList || !state.levelList[j]) return null;
    var it = state.levelList[j];
    return { raw: SB.clone(it.raw), idx: it.index, live: null, fromLive: false };
  }

  function startSolve() {
    if (state.running) return;
    var payload = currentPayload();
    if (!payload) { log('没有可求解的关卡', 'warn'); return; }

    var budget = parseInt(el.budgetSel.value, 10) || 45000;

    state.running = true;
    state.lastResult = null;
    el.btnSolve.disabled = true;
    el.btnStop.disabled = false;
    el.result.classList.add('hidden');
    setStatus('busy', '求解中…（可以继续操作，界面不会卡）');
    log('开始求解，预算 ' + (budget / 1000) + ' 秒' + (payload.fromLive ? '，起点=当前局面' : '，起点=关卡开局'));

    var w = ensureWorker();
    w.postMessage({
      type: 'solve',
      raw: payload.raw,
      idx: payload.idx,
      live: payload.live,
      fromLive: !!payload.fromLive,
      budgetMs: budget,
    });
  }

  function stopSolve() {
    if (!state.running) return;
    /* Worker 里是同步长跑，没法中途叫停 —— 直接弃掉重开一个。
       这不是优雅解，但比让用户干等 45 秒好。 */
    try { state.worker.terminate(); } catch (e) {}
    state.worker = null;
    log('已中止求解', 'warn');
    setStatus('warn', '已中止');
    finishRun();
  }

  function finishRun() {
    state.running = false;
    el.btnStop.disabled = true;
    refreshSolveEnabled();
  }

  function onSolved(res) {
    finishRun();
    state.lastResult = res;
    /* worker 会告诉我们这次是「从开局解」还是「从当前局面解」。
       UI 的回放对齐逻辑必须以此为准，不能自己猜。 */
    if (res.status === 'solved') {
      state.lastResult.fromLive = !!res.fromLive;
      if (res.fromLive) {
        /* 记录解出时的起点步数，回放前用来核对局面是否还一致 */
        var pk = null;
        try { pk = SB.peekGame(el.gameFrame); } catch (e) {}
        state.lastSolveSteps0 = (pk && pk.fxd && pk.fxd.G) ? (pk.fxd.G.steps | 0) : null;
      }
    }

    if (res.status !== 'solved') {
      var txt = res.status === 'unsolvable'
        ? ('无解（' + (res.reason || '颜色供给不足') + '）')
        : res.status === 'invalid'
          ? ('解校验失败：' + (res.reason || '未知'))
          : ('在 ' + fmtMs(res.ms) + ' 内没找到解');
      setStatus(res.status === 'unsolvable' ? 'bad' : 'warn', txt);
      log(txt, res.status === 'unsolvable' ? 'bad' : 'warn');
      el.result.classList.remove('hidden');
      el.statSteps.textContent = '—';
      el.statMs.textContent = fmtMs(res.ms);
      el.statMethod.textContent = res.method || '—';
      el.statDiff.textContent = res.difficulty != null ? res.difficulty.toFixed(1) : '—';
      el.movesBox.textContent = '';
      el.btnPlay.disabled = true;
      el.btnPlaySlow.disabled = true;
      el.btnCopy.disabled = true;
      return;
    }

    var optTag = res.optimal ? '（已证明最少步）' : (res.proven === 'upper-bound' ? '（上限解）' : '');
    setStatus('ok', '解出来了：' + res.steps + ' 步，用时 ' + fmtMs(res.ms));
    log('解出 ' + res.steps + ' 步 ' + optTag + '，方法 ' + res.method + '，用时 ' + fmtMs(res.ms), 'ok');

    el.result.classList.remove('hidden');
    el.statSteps.textContent = res.steps + ' 步';
    el.statMs.textContent = fmtMs(res.ms);
    el.statMethod.textContent = res.method || '—';
    el.statDiff.textContent = res.difficulty != null ? res.difficulty.toFixed(1) : '—';
    el.movesBox.textContent = res.moves.map(dirArrow).join(' ');

    var canPlay = state.loaded;
    el.btnPlay.disabled = !canPlay;
    el.btnPlaySlow.disabled = !canPlay;
    el.btnCopy.disabled = false;
  }

  function dirArrow(d) {
    return d === 'up' ? '↑' : d === 'down' ? '↓' : d === 'left' ? '←' : '→';
  }

  /* ------------------------------------------------------------ 打回游戏 */

  /* 读游戏内部一个轻量快照。跨域/未就绪都返回 null。
     ⚠ 游戏里有两个完全独立的「忙」标志，必须都看：
        G.transition.active —— 同一关内切房间的滑动特效
        SCN.active          —— 换关卡/重开/换屏的黑场转场，SCN.transition(fn)
                               会把 fn **推迟到 out 阶段结束**才执行（约 0.3s）
     只盯 G.transition 会漏掉 restartLevel 的真实生效时机，回放就会打在旧局面上。 */
  function gameSnap() {
    var peek = null;
    try { peek = SB.peekGame(el.gameFrame); } catch (e) { return null; }
    if (!peek || !peek.fxd || !peek.fxd.G) return null;
    var G = peek.fxd.G;
    var fxd = peek.fxd;
    return {
      peek: peek,
      G: G,
      steps: G.steps | 0,
      win: !!G.win,
      dead: !!G.dead,
      paused: !!G.paused,
      screen: G.screen,
      busy: !!((G.transition && G.transition.active) || (fxd.SCN && fxd.SCN.active)),
    };
  }

  /* 等游戏回到「开局且静止」。
     ⚠ 这是这套工具最容易反复踩的坑：restartLevel / startLevel 都被 SCN.transition()
     包成异步（首帧之后才启动，实测可能延迟 1.4s）。如果调用后立刻开始回放，
     会打在**旧局面**或转场中间，表现为「回放结束但没通关 / 第 1 步就推不动」。
     所以判据必须是「先看到忙，再看到连续空闲且 steps=0」。 */
  function waitFreshStart(done, deadlineMs) {
    var t0 = Date.now();
    var limit = deadlineMs || 8000;
    var sawBusy = false;
    var stable = 0;
    (function poll() {
      var s = gameSnap();
      if (!s) { if (Date.now() - t0 > limit) return done(false, '读不到游戏状态'); setTimeout(poll, 80); return; }
      if (s.screen !== 'playing') { if (Date.now() - t0 > limit) return done(false, '游戏不在关卡中'); setTimeout(poll, 80); return; }
      if (s.busy) { sawBusy = true; stable = 0; }
      else if (s.steps === 0 && !s.win && !s.dead) {
        /* 没见过忙时多等一会儿，防止「转场还没起来」被误判成已就绪 */
        var need = sawBusy ? 4 : 12;
        if (++stable >= need) return done(true, null);
      } else {
        stable = 0;
      }
      if (Date.now() - t0 > limit) return done(false, '等待开局面超时（steps=' + s.steps + '）');
      setTimeout(poll, 80);
    })();
  }

  function beginPlay(gapMs) {
    if (!state.lastResult || state.lastResult.status !== 'solved') return;
    if (state.playing) return;
    var s = gameSnap();
    if (!s) { log('读不到游戏，无法回放（可能跨域）', 'bad'); return; }
    if (s.screen !== 'playing') { log('游戏不在关卡中（screen=' + s.screen + '），先进一关', 'warn'); return; }
    if (s.paused) { log('游戏处于暂停，先按 Esc 恢复', 'warn'); return; }

    /* 关键：如果是从当前局面解出来的，回放必须从**同一个局面**开始。
       玩家如果在求解期间又走了几步，直接回放就会错位 —— 这里做个对齐检查。
       ⚠ 判定「是不是从实时局面解的」必须以 **worker 回传的 fromLive 为准**，
       不能用点求解那一刻游戏是否在关卡里来猜。早期就是靠猜：
       玩家在关卡里（哪怕已走 3 步）却选了「从开局解」，会被误判成 fromLive，
       然后对齐检查一比对步数就永远拦住回放，用户看到的是「按钮点了没反应」。 */
    var solvedFromLive = !!(state.lastResult && state.lastResult.fromLive);

    if (solvedFromLive) {
      /* 从当前局面解出来的：必须还在同一个局面，否则回放必然错位。 */
      if (state.lastSolveSteps0 != null && s.steps !== state.lastSolveSteps0) {
        log('求解后游戏局面已变（步数 ' + state.lastSolveSteps0 + ' → ' + s.steps + '），回放会错位。'
          + '请点「重开本关」并重新求解。', 'warn');
        return;
      }
      state.playing = true;
      el.btnPlay.disabled = true;
      el.btnPlaySlow.disabled = true;
      setStatus('busy', '正在把解打进游戏…');
      attachPlay(gapMs);
      return;
    }

    /* 从关卡开局解出来的：游戏必须回到开局，否则第 1 步就对不上。
       这里**自动**帮玩家重开并等它落地，而不是让他自己发现 —— 手动对齐是可用性陷阱。 */
    if (s.steps > 0 || s.win || s.busy) {
      var canRestart = false;
      try { canRestart = (typeof el.gameFrame.contentWindow.restartLevel === 'function'); } catch (e) {}
      if (!canRestart) {
        log('这关已经走过 ' + s.steps + ' 步，但解是从开局算的，回放会错位。'
          + '请手动按 E 重开后再点回放。', 'warn');
        return;
      }

      state.playing = true;
      el.btnPlay.disabled = true;
      el.btnPlaySlow.disabled = true;
      setStatus('busy', '正在重开本关并对齐回放起点…');
      log('游戏已走 ' + s.steps + ' 步，自动重开本关以对齐回放', 'warn');

      try { el.gameFrame.contentWindow.restartLevel(); } catch (e) {
        state.playing = false;
        refreshSolveEnabled();
        log('重开本关失败：' + e.message, 'bad');
        return;
      }

      waitFreshStart(function (ok, why) {
        if (!ok) {
          state.playing = false;
          refreshSolveEnabled();
          setStatus('warn', '重开未完成');
          log('自动对齐失败：' + why + '。请手动按 E 重开后再点回放', 'warn');
          return;
        }
        log('已回到开局，开始回放', 'ok');
        attachPlay(gapMs);
      }, 10000);
      return;
    }

    state.playing = true;
    el.btnPlay.disabled = true;
    el.btnPlaySlow.disabled = true;
    setStatus('busy', '正在把解打进游戏…');
    attachPlay(gapMs);
  }

  function attachPlay(gapMs) {
    SB.playMoves(el.gameFrame, state.lastResult.moves, {
      gap: gapMs,
      onStep: function (i, dir, gg) {
        setStatus('busy', '回放 ' + i + '/' + state.lastResult.moves.length + ' · ' + dirArrow(dir));
        updateLiveBadge(SB.peekGame(el.gameFrame));
      },
      onDone: function (r) {
        state.playing = false;
        refreshSolveEnabled();
        if (r.reason === 'win') {
          setStatus('ok', '通关完成');
          log('已自动走完，游戏判定通关', 'ok');
        } else {
          setStatus('ok', '回放结束');
          log('回放结束', 'ok');
        }
      },
      onFail: function (msg) {
        state.playing = false;
        refreshSolveEnabled();
        setStatus('bad', msg);
        log('回放中断：' + msg, 'bad');
      },
    });
  }

  function copyMoves() {
    if (!state.lastResult || !state.lastResult.moves) return;
    var txt = state.lastResult.moves.map(function (d) {
      return d === 'up' ? 'U' : d === 'down' ? 'D' : d === 'left' ? 'L' : 'R';
    }).join('');
    navigator.clipboard.writeText(txt).then(function () {
      log('方向序列已复制（UDLR 字符串，共 ' + txt.length + ' 步）', 'ok');
      el.btnCopy.textContent = '已复制 ✓';
      setTimeout(function () { el.btnCopy.textContent = '复制方向序列'; }, 1500);
    }).catch(function () {
      log('复制失败，请手动在下方框里选择复制', 'warn');
      var r = document.createRange();
      r.selectNodeContents(el.movesBox);
      var sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(r);
    });
  }

  /* ---------------------------------------------------- 手动粘贴 / 重开 */

  function solveFromManual() {
    var txt = (el.manualText.value || '').trim();
    if (!txt) { log('先粘贴关卡 JSON', 'warn'); return; }
    var raw;
    try {
      raw = JSON.parse(txt);
    } catch (e) {
      log('JSON 解析失败：' + e.message, 'bad');
      return;
    }
    if (raw && raw.levels && Array.isArray(raw.levels)) raw = raw.levels[0];
    if (!raw || !raw.rooms) { log('这段 JSON 里没有 rooms，不像关卡', 'bad'); return; }

    state.running = true;
    state.lastSolveFromLive = false;
    el.btnSolve.disabled = true;
    el.btnStop.disabled = false;
    setStatus('busy', '求解中…');
    log('用粘贴的关卡求解');
    ensureWorker().postMessage({ type: 'solve', raw: raw, idx: 0, budgetMs: parseInt(el.budgetSel.value, 10) || 45000 });
  }

  function resetLevel() {
    try {
      var w = el.gameFrame.contentWindow;
      if (w && typeof w.restartLevel === 'function') { w.restartLevel(); log('已在游戏里重开本关', 'ok'); }
      else if (w && w.__FXD && w.__FXD.G && w.__FXD.G.screen === 'playing') {
        log('游戏没有暴露 restartLevel，请手动按 E 重开', 'warn');
      } else {
        log('游戏不在关卡中', 'warn');
      }
    } catch (e) { log('重开失败（跨域？）：' + e.message, 'warn'); }
  }

  /* ------------------------------------------------------------ 事件绑定 */

  el.btnLoad.addEventListener('click', function () { loadGame(el.urlInput.value.trim()); });
  el.urlInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') loadGame(el.urlInput.value.trim()); });

  el.btnDetect.addEventListener('click', function () {
    setStatus('busy', '正在探测游戏地址…');
    var cands = [SB.DEFAULT_GAME_URL, state.gameUrl].filter(Boolean);
    var uniq = [];
    cands.forEach(function (u) { if (uniq.indexOf(u) < 0) uniq.push(u); });
    var i = 0;
    (function next() {
      if (i >= uniq.length) {
        log('候选地址都不是游戏首页，请手动填地址', 'warn');
        setStatus('warn', '没探测到');
        var got = detectFromLocalStorage();
        if (!got) fetchLevelsFile();
        return;
      }
      var u = uniq[i++];
      SB.probeGameUrl(u).then(function (ok) {
        if (ok) {
          log('探测到游戏：' + u, 'ok');
          el.urlInput.value = u;
          loadGame(u);
        } else next();
      });
    })();
  });

  el.tabList.addEventListener('click', function () {
    el.tabList.classList.add('active'); el.tabManual.classList.remove('active');
    el.panelLevels.classList.remove('hidden'); el.panelManual.classList.add('hidden');
  });
  el.tabManual.addEventListener('click', function () {
    el.tabManual.classList.add('active'); el.tabList.classList.remove('active');
    el.panelManual.classList.remove('hidden'); el.panelLevels.classList.add('hidden');
  });

  el.selLevels.addEventListener('change', function () {
    var v = parseInt(el.selLevels.value, 10);
    selectLevel(isNaN(v) ? -1 : v);
  });

  el.btnSolve.addEventListener('click', function () {
    /* 这里不再预判「是不是从实时局面解」—— 那个判断由 worker 回传的 fromLive 决定，
       否则会出现「日志说从开局解，回放却按实时局面校验」的自相矛盾。 */
    state.lastSolveSteps0 = null;
    startSolve();
  });

  el.btnStop.addEventListener('click', stopSolve);
  el.btnPlay.addEventListener('click', function () { beginPlay(60); });
  el.btnPlaySlow.addEventListener('click', function () { beginPlay(220); });
  el.btnCopy.addEventListener('click', copyMoves);
  el.btnManual.addEventListener('click', solveFromManual);
  el.btnReset.addEventListener('click', resetLevel);
  el.btnDump.addEventListener('click', function () {
    var peek = null;
    try { peek = SB.peekGame(el.gameFrame); } catch (e) {}
    if (!peek) { log('读不到游戏（可能跨域）', 'warn'); return; }
    if (!peek.inLevel || !peek.rawLevel) { log('游戏还不在关卡里，先进入一关', 'warn'); return; }
    var txt = JSON.stringify(peek.rawLevel);
    el.manualText.value = txt;
    el.tabManual.click();
    log('已把当前关卡 dump 到「手动」标签，可复制或直接求解', 'ok');
  });

  el.chkLive.addEventListener('change', function () {
    state.autoFollow = el.chkLive.checked;
    log(state.autoFollow ? '已开启：求解总是从游戏当前局面开始' : '已关闭：求解从所选关卡的开局开始');
  });

  /* 定时刷新「局中状态」徽标，让玩家一眼看出是否真的连上了 */
  setInterval(function () {
    var peek = null;
    try { peek = SB.peekGame(el.gameFrame); } catch (e) {}
    updateLiveBadge(peek);
    if (peek) {
      state.loaded = true;
      refreshSolveEnabled();
    }
  }, 1200);

  /* ---------------------------------------------------------------- 启动 */

  (function boot() {
    var saved = null;
    try { saved = localStorage.getItem('websolver.gameUrl'); } catch (e) {}
    var url = saved || SB.DEFAULT_GAME_URL;
    el.urlInput.value = url;

    log('websolver 启动');
    log('目标游戏：' + url);

    /* 关卡库按「可信度」顺序装：本地存档 → 包内 levels.js → （游戏连上后再用游戏的）
       这三步都不阻塞 iframe 载入，所以页面一打开就是可用的。 */
    var gotLocal = detectFromLocalStorage();
    if (!gotLocal) {
      fetchBundledLevels().then(function (got) {
        if (!got) log('没有关卡库，只能手动粘贴或等游戏连上', 'warn');
      });
    }

    /* 游戏单独载入：它慢不影响求解；它连上后会覆盖关卡库为游戏里的版本 */
    loadGame(url);
  })();

  window.__APP_STATE = state;
})();