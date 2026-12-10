'use strict';
/* =========================================================================
 * websolver/app.js —— 玩家版求解器前端
 *
 * 定位（这一版和上一版的根本区别）：
 *   上一版是个「内嵌了游戏的独立副本」，要读 iframe 的实时局面。
 *   这一版**不碰游戏、不读任何实时状态**：玩家在这里选关卡 → 看这一关的
 *   解题过程回放。回放画面用游戏本体的绘制代码，所以看到的就是游戏里的样子。
 *
 * 数据来自 playback.js（由 websolver/build_playback.js 预生成）：
 *   每关带 { label, themeName, seqInTheme, data(回放帧), result(步数/难度/方法) }
 *   label 用的是玩家在游戏里看到的「主题 · 第N关」，不含任何内部 id。
 *
 * 为什么预生成而不是浏览器里现算：
 *   世界级关卡在浏览器单线程要几十秒到几分钟；预生成后打开即看，且结果
 *   与离线正式报告完全同源（同一套 engine/solver/replay）。
 * ========================================================================= */

(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };

  var el = {
    themeSel: $('#themeSel'),
    levelList: $('#levelList'),
    searchBox: $('#searchBox'),
    countInfo: $('#countInfo'),
    emptyHint: $('#emptyHint'),
    blank: $('#blank'),
    playPanel: $('#playPanel'),
    lvTitle: $('#lvTitle'),
    lvStats: $('#lvStats'),
    movesBox: $('#movesBox'),
    playHost: $('#playHost'),
    btnCopy: $('#btnCopy'),
    status: $('#status'),
    statusText: $('#statusText'),
    log: $('#log'),
  };

  var P = null;          // window.WS_PLAYBACK
  var groups = [];       // [{ themeId, themeName, themeOrder, items:[...] }]
  var current = null;    // 当前选中的 level 记录
  var currentApi = null; // replay_client 的 controller

  function log(msg, cls) {
    if (!el.log) return;
    var d = document.createElement('div');
    d.className = 'logline' + (cls ? ' ' + cls : '');
    var t = new Date();
    d.textContent = '[' + String(t.getHours()).padStart(2, '0') + ':' + String(t.getMinutes()).padStart(2, '0') + '] ' + msg;
    el.log.appendChild(d);
    el.log.scrollTop = el.log.scrollHeight;
    while (el.log.children.length > 120) el.log.removeChild(el.log.firstChild);
  }

  function setStatus(kind, text) {
    if (!el.status) return;
    el.status.className = 'status ' + kind;
    el.statusText.textContent = text;
  }

  function fmtMs(ms) {
    if (ms == null) return '—';
    if (ms < 1000) return ms + ' ms';
    if (ms < 60000) return (ms / 1000).toFixed(1) + ' s';
    return Math.floor(ms / 60000) + ' 分 ' + Math.round((ms % 60000) / 1000) + ' 秒';
  }

  function dirArrow(d) {
    return d === 'up' ? '↑' : d === 'down' ? '↓' : d === 'left' ? '←' : '→';
  }

  /* ------------------------------------------------------------ 分组 */
  function buildGroups() {
    var byTheme = {}, order = [];
    P.levels.forEach(function (lv) {
      var key = lv.themeId;
      if (!byTheme[key]) {
        byTheme[key] = { themeId: key, themeName: lv.themeName, themeOrder: lv.themeOrder, items: [] };
        order.push(key);
      }
      byTheme[key].items.push(lv);
    });
    order.sort(function (a, b) { return byTheme[a].themeOrder - byTheme[b].themeOrder; });
    order.forEach(function (k) {
      byTheme[k].items.sort(function (a, b) { return a.orderInTheme - b.orderInTheme; });
    });
    groups = order.map(function (k) { return byTheme[k]; });
  }

  function fillThemeSelect() {
    el.themeSel.innerHTML = '';
    var all = document.createElement('option');
    all.value = '__all__';
    all.textContent = '全部主题（' + P.levels.length + ' 关）';
    el.themeSel.appendChild(all);
    groups.forEach(function (g) {
      var o = document.createElement('option');
      o.value = g.themeId;
      o.textContent = g.themeName + '（' + g.items.length + ' 关）';
      el.themeSel.appendChild(o);
    });
  }

  /* --------------------------------------------------------- 关卡列表 */
  function itemLabel(lv) {
    /* 玩家在游戏里看到的是「主题 + 主题内第 N 关」 */
    return '第 ' + lv.seqInTheme + ' 关';
  }

  function itemSub(lv) {
    var r = lv.result || {};
    if (r.status !== 'solved') return '未解出';
    var bits = [r.steps + ' 步'];
    if (r.optimal) bits.push('最少步');
    else if (r.steps) bits.push('可行解');
    if (r.difficulty != null) bits.push('难度 ' + Number(r.difficulty).toFixed(1));
    return bits.join(' · ');
  }

  function renderList() {
    var themeFilter = el.themeSel.value;
    var q = (el.searchBox.value || '').trim().toLowerCase();

    var shown = 0;
    el.levelList.innerHTML = '';

    groups.forEach(function (g) {
      if (themeFilter !== '__all__' && themeFilter !== g.themeId) return;

      var items = g.items.filter(function (lv) {
        if (!q) return true;
        return (lv.label || '').toLowerCase().indexOf(q) >= 0
          || String(lv.seqInTheme).indexOf(q) >= 0
          || (lv.themeName || '').toLowerCase().indexOf(q) >= 0;
      });
      if (!items.length) return;

      var head = document.createElement('div');
      head.className = 'gal-head';
      head.textContent = g.themeName + ' · ' + items.length + ' 关';
      el.levelList.appendChild(head);

      var grid = document.createElement('div');
      grid.className = 'gal-grid';
      items.forEach(function (lv) {
        shown++;
        var b = document.createElement('button');
        b.className = 'lvcard' + (current && current.levelIdx === lv.levelIdx ? ' active' : '');
        var solved = lv.result && lv.result.status === 'solved';
        if (!solved) b.classList.add('nosol');
        b.innerHTML = '<span class="lv-seq">' + itemLabel(lv) + '</span>'
          + '<span class="lv-sub">' + itemSub(lv) + '</span>';
        b.addEventListener('click', function () { selectLevel(lv); });
        grid.appendChild(b);
      });
      el.levelList.appendChild(grid);
    });

    el.countInfo.textContent = '共 ' + P.levels.length + ' 关' + (shown !== P.levels.length ? '，当前显示 ' + shown : '');
    el.emptyHint.classList.toggle('hidden', shown > 0);
  }

  /* ---------------------------------------------------------- 选中一关 */
  function selectLevel(lv) {
    current = lv;
    renderList();

    el.playPanel.classList.remove('hidden');
    if (el.blank) el.blank.classList.add('hidden');
    el.lvTitle.textContent = lv.label;

    var r = lv.result || {};
    if (r.status !== 'solved' || !lv.data) {
      el.lvStats.innerHTML = '<span class="pill bad">这一关没有可播放的解</span>';
      el.movesBox.textContent = '';
      el.btnCopy.disabled = true;
      el.playHost.innerHTML = '<div class="noplay">'
        + (r.status === 'unsolvable' ? '该关在求解器看来无解。' : '这一关未能在预算内解出，暂时没有回放。')
        + '<br><span class="dim">换一关试试。</span></div>';
      setStatus('warn', '无可播放的解');
      log(lv.label + '：没有可播放的解（' + (r.status || '?') + '）', 'warn');
      return;
    }

    var pills = [];
    pills.push('<span class="pill gold">' + r.steps + ' 步</span>');
    if (r.optimal) pills.push('<span class="pill ok">已证明最少步</span>');
    else if (r.proven === 'upper-bound') pills.push('<span class="pill">可行解（未证最优）</span>');
    if (r.difficulty != null) pills.push('<span class="pill">难度 ' + Number(r.difficulty).toFixed(1) + '</span>');
    if (r.method) pills.push('<span class="pill dim">' + r.method + '</span>');
    if (r.ms != null) pills.push('<span class="pill dim">求解 ' + fmtMs(r.ms) + '</span>');
    el.lvStats.innerHTML = pills.join('');

    el.movesBox.textContent = (r.moves || []).map(dirArrow).join(' ');
    el.btnCopy.disabled = !(r.moves && r.moves.length);

    buildPlayer(lv);
    setStatus('ok', lv.label + ' · ' + r.steps + ' 步');
    log('载入 ' + lv.label + '：' + r.steps + ' 步' + (r.optimal ? '（最少步）' : '') + '，' + (r.moves || []).length + ' 个动作');
  }

  /* ------------------------------------------------------- 构建播放器
     ⚠ 不能手写骨架。replay_client 的 init() 会 querySelector('.rp-bar' /
       'input[type=range]' / '.rp-n' / '.rp-win' / '[data-act=play]')，
       少一个就直接抛异常，表现为「canvas 停在 300x150、没有工具条」。
       所以直接用它的 block(id, data) 生成完整 HTML（工具条 + canvas + 数据块），
       再手动 init。 */
  function buildPlayer(lv) {
    var id = 'lv-' + lv.levelIdx;
    var data = JSON.parse(JSON.stringify(lv.data));
    data.win = true;

    el.playHost.innerHTML = '';

    if (!window.__RP || typeof window.__RP.block !== 'function') {
      el.playHost.innerHTML = '<div class="noplay">播放器资源（replay_client.js）没加载成功。</div>';
      log('缺少 replay_client.js 的 block()', 'bad');
      return;
    }

    var html = window.__RP.block(id, data);
    var holder = document.createElement('div');
    holder.className = 'rpHolder';
    holder.innerHTML = html;
    el.playHost.appendChild(holder);

    /* 数据块是 <script type="application/json">，innerHTML 插入后能正常取到。
       replay_client 在 DOMContentLoaded 时只扫一次，动态插入的要手动 init。 */
    requestAnimationFrame(function () {
      try {
        var root = holder.querySelector('.rp[data-rp]');
        if (!root) { log('播放器 DOM 没生成', 'bad'); return; }
        currentApi = (window.__RP && typeof window.__RP.init === 'function')
          ? window.__RP.init(root)
          : (root.__rp || null);
        if (currentApi && currentApi.startLoop) currentApi.startLoop();
        if (!currentApi) log('播放器初始化返回空（可能是数据缺字段）', 'warn');
      } catch (e) {
        log('播放器初始化失败：' + e.message, 'bad');
      }
    });
  }

  function copyMoves() {
    if (!current || !current.result || !current.result.moves) return;
    var txt = current.result.moves.map(function (d) {
      return d === 'up' ? 'U' : d === 'down' ? 'D' : d === 'left' ? 'L' : 'R';
    }).join('');
    navigator.clipboard.writeText(txt).then(function () {
      el.btnCopy.textContent = '已复制 ✓';
      log('方向序列已复制（' + txt.length + ' 步）', 'ok');
      setTimeout(function () { el.btnCopy.textContent = '复制方向序列'; }, 1500);
    }).catch(function () {
      log('复制失败，请手动选择下方方向串复制', 'warn');
    });
  }

  /* ------------------------------------------------------------ 启动 */
  function boot() {
    P = window.WS_PLAYBACK;
    if (!P || !Array.isArray(P.levels) || !P.levels.length) {
      setStatus('bad', '没有关卡数据');
      el.levelList.innerHTML = '<div class="noplay">缺少 playback.js。先运行 <code>node websolver/build_playback.js</code> 生成。</div>';
      return;
    }

    log('载入 ' + P.levels.length + ' 关（生成于 ' + (P.generatedAt || '?').slice(0, 19).replace('T', ' ') + '）');

    buildGroups();
    fillThemeSelect();
    renderList();

    var solved = P.levels.filter(function (x) { return x.result && x.result.status === 'solved'; }).length;
    setStatus('ok', '就绪 · ' + solved + '/' + P.levels.length + ' 关可播放');

    el.themeSel.addEventListener('change', renderList);
    el.searchBox.addEventListener('input', renderList);
    el.btnCopy.addEventListener('click', copyMoves);

    /* 默认选中第一关有解的 */
    var first = P.levels.filter(function (x) { return x.result && x.result.status === 'solved'; })[0];
    if (first) selectLevel(first);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();