/* 自动从 solve/replay_client.js 转出。勿手改。 */
(function(){var s=document.createElement("style");s.textContent="\n.rp{margin:10px 0 4px}\n.rp-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:8px}\n.rp-bar button{\n  font:600 12px/1 ui-sans-serif,system-ui,sans-serif;color:#e8eefc;\n  background:#243049;border:1px solid #3a4a6b;border-radius:6px;\n  padding:7px 10px;cursor:pointer;transition:background .12s,border-color .12s;\n}\n.rp-bar button:hover{background:#2e3d5c;border-color:#4d6289}\n.rp-bar button.pri{background:#1f6feb;border-color:#1f6feb}\n.rp-bar button.pri:hover{background:#2f7ff5}\n.rp-bar input[type=range]{flex:1;min-width:120px;accent-color:#1f6feb}\n.rp-bar select{\n  font:600 12px/1 ui-sans-serif,system-ui,sans-serif;color:#e8eefc;\n  background:#243049;border:1px solid #3a4a6b;border-radius:6px;padding:6px 4px;\n}\n.rp-bar label{display:flex;align-items:center;gap:4px;font:600 12px ui-sans-serif,system-ui,sans-serif;color:#9fb0cc;cursor:pointer}\n.rp-n{font:600 12px/1 ui-monospace,SFMono-Regular,monospace;color:#9fb0cc;min-width:118px;text-align:right}\n.rp-hint{font:11px/1.65 ui-sans-serif,system-ui,sans-serif;color:#7d8ea8;margin:0 0 7px}\n.rp-hint b{color:#9fb0cc;font-weight:600}\n.rp-win{font:700 11px ui-sans-serif,system-ui,sans-serif;color:#5cc668;opacity:0;transition:opacity .2s}\n.rp-win.on{opacity:1}\n.rp-stage{\n  background:#060810;border:1px solid #1b2436;border-radius:10px;\n  padding:0;overflow:auto;max-width:100%;\n  /* 收窄到画布宽度：否则小关（5x5）在一张宽卡片里会左右留出大片黑边 */\n  width:fit-content;margin:0 auto;\n}\n.rp-stage canvas{display:block;margin:0 auto}\n";document.head.appendChild(s);})();

(function(){
  'use strict';

  var COLORS = ['white','red','blue','green','purple','orange','black'];
  var FACING = ['up','down','left','right'];

  function decodeT(code){
    if(!code) return null;
    if(code === 1) return {t:'wall'};
    if(code >= 300) return {t:'crumble', n: code - 300};
    if(code >= 200) return {t:'door', n: code - 200};
    if(code >= 10) return {t:'target', color: COLORS[code - 11] || 'white'};
    return null;
  }
  function decodeO(code){
    if(!code) return null;
    /* 传送门上压着箱子：本体是 drawPortal(门色) + drawBox(箱色) 两层，
       所以门色/箱色都要还原（100+门色*8+箱色；200+… 表示压的是世界箱） */
    if(code >= 200){
      var pc2 = Math.floor((code - 200) / 8), bc2 = (code - 200) % 8;
      return { o:'portal', color: COLORS[pc2-1] || 'white',
               coveredBox:{ o:'worldbox', color: COLORS[bc2-1] || 'white' } };
    }
    if(code >= 100){
      var pc1 = Math.floor((code - 100) / 8), bc1 = (code - 100) % 8;
      return { o:'portal', color: COLORS[pc1-1] || 'white',
               coveredBox:{ o:'box', color: COLORS[bc1-1] || 'white' } };
    }
    if(code >= 70) return {o:'paintbottle', color: COLORS[code - 71] || 'white'};
    if(code >= 60) return {o:'worldbox', color: COLORS[code - 61] || 'white'};
    if(code >= 50) return {o:'portal', color: COLORS[code - 51] || 'white'};
    if(code >= 40) return {o:'bomb'};
    if(code >= 30) return {o:'bean', color: COLORS[code - 31] || 'white'};
    if(code >= 20) return {o:'box', color: COLORS[code - 21] || 'white'};
    return null;
  }

  /* 本地圆角矩形（方向键底板用） */
  function rr(c,x,y,w,h,r){
    if(r > w/2) r = w/2;
    if(r > h/2) r = h/2;
    c.beginPath();
    c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
    c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
    c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
    c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y);
    c.closePath();
  }

  function init(root){
    if(root.__rp) return root.__rp;
    var id = root.getAttribute('data-rp');
    var dataEl = document.querySelector('.rp-data[data-rp="' + id + '"]');
    if(!dataEl) return null;
    var data;
    try{ data = JSON.parse(dataEl.textContent); }catch(e){ return null; }

    var RK = window.__RK;
    if(!RK) return null;

    var cv = root.querySelector('canvas');
    var c = cv.getContext('2d');
    var stage = root.querySelector('.rp-stage');
    var pad = 6;

    /* ---- 画布尺寸（随卡片宽度自适应；展开动画/窗口缩放后会重算） ---- */
    var cell = 0, W = 0, H = 0;
    var dpr = window.devicePixelRatio || 1;

    function measure(){
      var maxW = Math.max(300, (stage ? stage.clientWidth : root.clientWidth) - 2);
      /* 世界箱关卡的房间会绕圈，包围盒更大，给高一点免得格子太小看不清 */
      var maxH = data.wb ? 860 : 720;
      var cols = data.worldW / 80, rows = data.worldH / 80;
      var cc = Math.floor(Math.min((maxW - pad*2)/cols, (maxH - pad*2)/rows));
      cc = Math.max(14, Math.min(80, cc));
      if(cc === cell) return false;
      cell = cc;
      W = Math.round(cols*cell) + pad*2;
      H = Math.round(rows*cell) + pad*2;
      cv.width = Math.round(W*dpr); cv.height = Math.round(H*dpr);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      c.setTransform(dpr,0,0,dpr,0,0);
      padPick = -1;
      return true;
    }

    /* ---- 房间结构 ---- */
    var rooms = data.rooms.map(function(r){
      var wbr = {};
      for(var k = 0; k < (r.wbr || []).length; k += 3) wbr[r.wbr[k] + ',' + r.wbr[k+1]] = r.wbr[k+2];
      return { id:r.id, w:r.w, h:r.h, x:r.x, y:r.y, pass:r.pass,
               baseT:r.terr, baseO:r.objs, wbr:wbr, terrain:null, objects:null,
               tx:r.x, ty:r.y, ax:r.x, ay:r.y };
    });
    var roomById = {};
    rooms.forEach(function(rm){ roomById[rm.id] = rm; });
    var startRoomId = data.startRoom || (rooms[0] && rooms[0].id);
    var startRi = 0;
    for(var si0 = 0; si0 < rooms.length; si0++){ if(rooms[si0].id === startRoomId) startRi = si0; }

    /* ---- 世界箱拓扑：frozenPos 决定房间在世界里的位置与相邻关系 ---- */
    var isWB = !!data.wb;
    var wbState = data.wbf0 ? data.wbf0.slice() : null;
    var OX = data.ox || 0, OY = data.oy || 0;
    var PW = data.pw || 1;

    function wbAt(i){
      if(!wbState) return null;
      return { x: wbState[i*2], y: wbState[i*2+1] };
    }
    /* 本体 getPassageRange 的世界箱分支 */
    function wbRange(size){
      var w = Math.min(PW, Math.max(1, size));
      var mid = Math.floor(size / 2);
      if(w === 1) return { min:mid, max:mid };
      if(w === 2) return { min:Math.max(0, mid-1), max:Math.max(0, mid) };
      return { min:Math.max(0, mid-1), max:Math.min(size-1, mid+1) };
    }
    /* 本体 WorldBox.areConnected 的逐房间版本 */
    function wbAdjRoom(i, side){
      var A = wbAt(i); if(!A) return false;
      for(var j = 0; j < rooms.length; j++){
        if(j === i) continue;
        var B = wbAt(j); if(!B) continue;
        var dx = B.x - A.x, dy = B.y - A.y;
        if(Math.abs(dx) + Math.abs(dy) !== 1) continue;
        var dir = dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up';
        if(dir === side) return true;
      }
      return false;
    }
    /* 按当前 frozenPos 重算：房间位置 + 边界通道位图（本体 updateLayouts 同款） */
    function computeWB(){
      if(!isWB || !wbState) return;
      var S = wbAt(startRi) || { x:0, y:0 };
      for(var i = 0; i < rooms.length; i++){
        var rm = rooms[i], p = wbAt(i);
        if(!p) continue;
        rm.tx = (p.x - S.x) * rm.w * 80 + OX;
        rm.ty = (p.y - S.y) * rm.h * 80 + OY;

        var pass = [], y, x;
        for(y = 0; y < rm.h; y++){ var row = []; for(x = 0; x < rm.w; x++) row.push(0); pass.push(row); }
        for(y = 0; y < rm.h; y++){
          for(x = 0; x < rm.w; x++){
            var side = x === 0 ? 'left' : x === rm.w-1 ? 'right' : y === 0 ? 'up' : y === rm.h-1 ? 'down' : null;
            if(!side) continue;
            if(!wbAdjRoom(i, side)) continue;
            var t = rm.terrain[y][x];
            if(t && t.t === 'wall') continue;
            if(t && t.t === 'passage'){ pass[y][x] = 1; continue; }
            var rg = wbRange((side === 'left' || side === 'right') ? rm.h : rm.w);
            var v = (side === 'left' || side === 'right') ? y : x;
            if(v >= rg.min && v <= rg.max) pass[y][x] = 1;
          }
        }
        rm.pass = pass;
      }
    }

    function objAt(rm, code, x, y){
      var o = decodeO(code);
      if(o && o.o === 'worldbox'){
        var t = rm.wbr[x + ',' + y];
        o.roomId = (t != null && rooms[t]) ? rooms[t].id : null;
      }
      return o;
    }

    function reset(){
      for(var i = 0; i < rooms.length; i++){
        var rm = rooms[i];
        var terr = [], objs = [];
        for(var y = 0; y < rm.h; y++){
          var tr = [], or = [];
          for(var x = 0; x < rm.w; x++){
            tr.push(decodeT(rm.baseT[y][x]));
            or.push(objAt(rm, rm.baseO[y][x], x, y));
          }
          terr.push(tr); objs.push(or);
        }
        rm.terrain = terr; rm.objects = objs;
      }
      if(isWB && data.wbf0){
        wbState = data.wbf0.slice();
        computeWB();
        for(var j = 0; j < rooms.length; j++){ rooms[j].ax = rooms[j].tx; rooms[j].ay = rooms[j].ty; }
      }
    }

    /* ---- 特效 ---- */
    var fx = [];
    function addFx(kind, ri, x, y, color, dur, from){
      var rm = rooms[ri];
      if(!rm) return;
      fx.push({ kind:kind, roomId:rm.id, x:x, y:y, color:color, from:from, t0:performance.now(), dur:dur || 420 });
      if(fx.length > 40) fx.splice(0, fx.length - 40);
    }

    function apply(f, withFx){
      for(var i = 0; i < f.c.length; i += 4){
        var ri = f.c[i], rm = rooms[ri]; if(!rm) continue;
        var k = f.c[i+1];
        var y = Math.floor(k / rm.w), x = k % rm.w;
        if(!rm.terrain[y]) continue;
        var oldT = rm.terrain[y][x];
        var newT = decodeT(f.c[i+2]);
        /* 碎砖被打掉一层：本体用 crumble 特效，这里靠 n 的变化自己触发 */
        if(withFx && oldT && oldT.t === 'crumble' && (!newT || newT.t !== 'crumble' || newT.n < oldT.n)){
          addFx('crumble', ri, x, y);
        }
        rm.terrain[y][x] = newT;
        rm.objects[y][x] = objAt(rm, f.c[i+3], x, y);
      }
      /* 世界箱被推动 -> frozenPos 变 -> 房间在世界里的位置/相邻关系整体重排 */
      if(f.wb && wbState){
        for(var w = 0; w < f.wb.length; w += 3){
          wbState[f.wb[w]*2] = f.wb[w+1];
          wbState[f.wb[w]*2+1] = f.wb[w+2];
        }
        computeWB();
      }
    }

    /* 把这一帧的事件变成特效 */
    function fireEvents(f){
      var ev = f.ev;
      if(!ev) return;
      for(var i = 0; i < ev.length; i++){
        var e = ev[i];
        if(e.k === 'portal'){
          /* 传送门：入口 + 出口各一个门色光环 */
          if(e.a) addFx('portalFx', e.a[0], e.a[1], e.a[2], e.c);
          if(e.b) addFx('portalFx', e.b[0], e.b[1], e.b[2], e.c);
        } else if(e.k === 'worldbox'){
          /* 世界箱关卡里跨房间：两端各一个箱色光环，看得出"从哪跳到哪" */
          var wc = e.c || 'blue';
          if(e.a) addFx('portalFx', e.a[0], e.a[1], e.a[2], wc, 900);
          if(e.b) addFx('portalFx', e.b[0], e.b[1], e.b[2], wc, 900);
        } else if(e.k === 'portalsend'){
          /* 箱子被推进传送门：入口缩进洞里、出口再冒出来（跨房间直线飞会穿墙，所以用"进/出"两段） */
          if(e.b){
            fx.push({ kind:'boxfly', color:e.c || 'white', from:e.a, to:e.b,
                      t0:performance.now(), dur:520 });
          } else if(e.a){
            addFx('portalFx', e.a[0], e.a[1], e.a[2], e.c || 'purple', 600);
          }
        } else if(e.k === 'pushwb'){
          /* 推动世界箱：箱子落点一圈箱色光环（随后房间会整体滑动） */
          if(e.b) addFx('portalFx', e.b[0], e.b[1], e.b[2], e.c || 'blue', 820);
          if(e.a) addFx('portalFx', e.a[0], e.a[1], e.a[2], e.c || 'blue', 520);
        } else if(e.k === 'bomb'){
          if(e.a) addFx('explode', e.a[0], e.a[1], e.a[2]);
        } else if(e.k === 'dye'){
          /* 箱子撞碎颜料瓶：落点播染色流体（0.9s，和本体 dur 一致） */
          if(e.a) addFx('dyeFx', e.a[0], e.a[1], e.a[2], e.c, 900, e.o || 'white');
        }
        /* 'pass'（普通穿门/通道）不播特效：头的位置变化本身已经说明了 */
      }
    }

    /* ---- 状态 ---- */
    var cur = -1, timer = null, speed = 1, loop = true, winHold = false;
    var doorAnim = {}, running = false, rafId = 0, lastTs = 0, winSince = 0;

    function headOf(f){
      if(!f) return null;
      if(f.h && rooms[f.h[0]]) return { roomId: rooms[f.h[0]].id, x:f.h[1], y:f.h[2] };
      if(f.b.length >= 3){
        var last = f.b.length - 3;
        return { roomId: rooms[f.b[last]].id, x:f.b[last+1], y:f.b[last+2] };
      }
      return null;
    }

    function render(nowSec, nowMs){
      c.setTransform(dpr,0,0,dpr,0,0);
      c.clearRect(0,0,W,H);
      c.fillStyle = '#060810'; c.fillRect(0,0,W,H);

      var f = data.frames[Math.max(0, cur)];
      if(!f) return;

      var head = headOf(f);
      var pathArr = [], i;
      for(i = 0; i < f.b.length; i += 3){
        pathArr.push({ roomId: rooms[f.b[i]].id, x:f.b[i+1], y:f.b[i+2] });
      }
      var bodyColors = (f.bc || []).map(function(ci){ return COLORS[ci-1] || 'white'; });
      var facing = FACING[f.f] || 'right';

      var shadows = [];
      for(i = 0; i < (f.s || []).length; i++){
        var s = f.s[i];
        var pts = [];
        for(var j = 0; j < s.p.length; j += 3){
          pts.push({ roomId: rooms[s.p[j]].id, x:s.p[j+1], y:s.p[j+2] });
        }
        var hd = s.h ? { roomId: rooms[s.h[0]].id, x:s.h[1], y:s.h[2] }
                     : (pts.length ? pts[pts.length-1] : null);
        shadows.push({
          dead: !!s.d, head: hd, path: pts,
          bodyColors: (s.bc || []).map(function(ci){ return COLORS[ci-1] || 'white'; })
        });
      }

      /* 特效进度 + 过期清理 */
      var live = [];
      for(i = 0; i < fx.length; i++){
        var e = fx[i];
        var p = (nowMs - e.t0) / e.dur;
        if(p >= 1) continue;
        e.p = p < 0 ? 0 : p;
        live.push(e);
      }
      fx = live;

      var lv = { roomById: roomById, start: { roomId: startRoomId } };
      for(i = 0; i < rooms.length; i++){
        var rm = rooms[i];
        c.save();
        c.translate(pad + rm.ax/80*cell, pad + rm.ay/80*cell);
        RK.drawScene(c, rm, head, pathArr, bodyColors, facing, nowSec, cell, {
          lv: lv, shadows: shadows, effects: fx, doorAnim: doorAnim
        });
        c.restore();
      }

      /* 箱子被传送门送走（画布坐标系，不属于任何房间，所以放在房间之后单独画） */
      for(i = 0; i < fx.length; i++){
        if(fx[i].kind === 'boxfly') drawBoxFly(fx[i]);
      }

      drawDirPad(f.d);
      if(cur === data.frames.length - 1 && data.win) drawWinBanner();
    }

    /* ---- 箱子被传送门送走：入口缩进洞里、出口再冒出来 ----
     * 跨房间直线飞会穿过墙壁，所以用"两段式"：前半段在入口缩小消失，后半段在出口放大出现。 */
    function cellAbs(pt){
      var rm = rooms[pt[0]];
      if(!rm) return null;
      return { x: pad + rm.ax/80*cell + pt[1]*cell, y: pad + rm.ay/80*cell + pt[2]*cell };
    }
    function drawBoxFly(e){
      var A = cellAbs(e.from), B = cellAbs(e.to);
      if(!A || !B || !RK.drawBox) return;
      var p = Math.max(0, Math.min(1, e.p == null ? 1 : e.p));
      var x, y, s, a;
      if(e.from[0] === e.to[0]){
        /* 同一个房间：直接飞过去（本体也是瞬间到，这里补一段位移让眼睛跟上） */
        var t = p < 0.5 ? 2*p*p : 1 - 2*(1-p)*(1-p);
        s = cell; a = 1;
        x = A.x + (B.x - A.x) * t;
        y = A.y + (B.y - A.y) * t;
      } else if(p < 0.45){
        /* 跨房间：前半段在入口缩进洞里 */
        var k = p / 0.45;
        s = cell * (1 - 0.62*k); a = 1 - k;
        x = A.x; y = A.y;
      } else {
        /* 后半段在出口冒出来 */
        var k2 = (p - 0.45) / 0.55;
        s = cell * (0.38 + 0.62*k2); a = k2;
        x = B.x; y = B.y;
      }
      if(a <= 0.01 || s <= 1) return;
      /* drawBox 从左上角画，缩放后要重新居中 */
      var off = (cell - s) / 2;
      c.save();
      c.globalAlpha = Math.min(1, a);
      RK.drawBox(c, x + off, y + off, s, e.color || 'white');
      c.restore();
    }

    /* ---- 找一块不压住房间的空位（方向键 / 横幅用） ---- */
    function roomRects(){
      var out = [];
      for(var i = 0; i < rooms.length; i++){
        var rm = rooms[i];
        out.push({ x: pad + rm.ax/80*cell, y: pad + rm.ay/80*cell, w: rm.w*cell, h: rm.h*cell });
      }
      return out;
    }
    function hits(rects, x, y, w, h){
      for(var i = 0; i < rects.length; i++){
        var r = rects[i];
        if(x < r.x + r.w && x + w > r.x && y < r.y + r.h && y + h > r.y) return true;
      }
      return false;
    }

    /* ---- 方向键指示（选一个不挡地图的角，当前方向高亮） ---- */
    var padPick = -1;
    function drawDirPad(dir){
      var sz = 18, gap = 2, m = 10;
      var boxW = sz*3 + gap*2, boxH = sz*3 + gap*2;
      var bw = boxW + 10, bh = boxH + 10;
      var rects = roomRects();
      var spots = [
        { x: W - m - boxW, y: H - m - boxH },
        { x: m,            y: H - m - boxH },
        { x: W - m - boxW, y: m },
        { x: m,            y: m }
      ];
      /* 位置带滞回：只有当前角被房间压住才换角，避免房间滑动时按键乱跳 */
      if(padPick < 0 || hits(rects, spots[padPick].x - 5, spots[padPick].y - 5, bw, bh)){
        padPick = 0;
        for(var si = 0; si < spots.length; si++){
          if(!hits(rects, spots[si].x - 5, spots[si].y - 5, bw, bh)){ padPick = si; break; }
        }
      }
      var bx = spots[padPick].x, by = spots[padPick].y;
      c.save();
      c.globalAlpha = 0.9;
      c.fillStyle = 'rgba(6,10,18,0.80)';
      rr(c, bx-5, by-5, bw, bh, 8); c.fill();
      c.strokeStyle = 'rgba(90,120,170,0.55)'; c.lineWidth = 1;
      rr(c, bx-5, by-5, bw, bh, 8); c.stroke();

      var keys = [
        {d:0, cx:1, cy:0, t:'\u2191'},
        {d:2, cx:0, cy:1, t:'\u2190'},
        {d:1, cx:1, cy:1, t:'\u2193'},
        {d:3, cx:2, cy:1, t:'\u2192'}
      ];
      for(var i = 0; i < keys.length; i++){
        var k = keys[i];
        var x = bx + k.cx*(sz+gap), y = by + k.cy*(sz+gap);
        var on = (k.d === dir);
        c.fillStyle = on ? '#1f6feb' : 'rgba(40,54,80,0.92)';
        rr(c, x, y, sz, sz, 5); c.fill();
        c.strokeStyle = on ? '#5b9bff' : 'rgba(80,104,144,0.8)';
        c.lineWidth = on ? 1.6 : 1;
        rr(c, x, y, sz, sz, 5); c.stroke();
        c.fillStyle = on ? '#ffffff' : '#7d8ea8';
        c.font = 'bold ' + Math.round(sz*0.62) + 'px ui-sans-serif,system-ui,sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(k.t, x+sz/2, y+sz/2+0.5);
      }
      c.restore();
    }

    /* ---- 通关横幅（优先放不挡地图的位置，带一个"弹出来"的动画） ---- */
    function drawWinBanner(){
      var t = winSince ? Math.min(1, (performance.now() - winSince) / 300) : 1;
      var ease = 1 - Math.pow(1 - t, 3);
      var bw = Math.min(W*0.62, 340), bh = 58;
      var rects = roomRects();
      var spots = [
        { x: (W-bw)/2, y: 12 },
        { x: (W-bw)/2, y: H - bh - 12 },
        { x: 12, y: 12 },
        { x: W - bw - 12, y: 12 }
      ];
      var bx = spots[0].x, by = spots[0].y;
      for(var si = 0; si < spots.length; si++){
        if(!hits(rects, spots[si].x, spots[si].y, bw, bh)){ bx = spots[si].x; by = spots[si].y; break; }
      }
      c.save();
      c.globalAlpha = 0.35 + 0.65*ease;
      var cx = bx + bw/2, cy = by + bh/2;
      var sc = 0.86 + 0.14*ease;
      c.translate(cx, cy); c.scale(sc, sc); c.translate(-cx, -cy);
      var glow = c.createLinearGradient(bx, by, bx, by+bh);
      glow.addColorStop(0, 'rgba(255,214,102,0.97)');
      glow.addColorStop(1, 'rgba(226,160,40,0.97)');
      c.fillStyle = glow;
      rr(c, bx, by, bw, bh, 12); c.fill();
      c.strokeStyle = 'rgba(90,60,10,0.85)'; c.lineWidth = 2;
      rr(c, bx, by, bw, bh, 12); c.stroke();
      c.fillStyle = '#3a2405';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'bold 22px ui-sans-serif,system-ui,sans-serif';
      c.fillText('\u8FC7\u5173\uFF01', bx + bw/2, by + 24);
      c.font = 'bold 12px ui-sans-serif,system-ui,sans-serif';
      c.fillStyle = 'rgba(58,36,5,0.82)';
      c.fillText('\u5171 ' + (data.frames.length-1) + ' \u6B65', bx + bw/2, by + 44);
      c.restore();
    }

    /* ---- 门开合缓动 ---- */
    function updateDoors(dt){
      var f = data.frames[Math.max(0, cur)];
      if(!f) return;
      var plen = 1 + (f.bc || []).length;
      for(var i = 0; i < rooms.length; i++){
        var rm = rooms[i];
        for(var y = 0; y < rm.h; y++){
          for(var x = 0; x < rm.w; x++){
            var t = rm.terrain[y][x];
            if(!t || t.t !== 'door') continue;
            var k = rm.id + ',' + x + ',' + y;
            var target = (plen === t.n) ? 1 : 0;
            if(doorAnim[k] == null) doorAnim[k] = target;
            else doorAnim[k] += (target - doorAnim[k]) * Math.min(1, dt * 12);
          }
        }
      }
    }

    /* ---- 房间位置滑动缓动（世界箱推动后房间会整体重排） ---- */
    function updateRoomPos(dt){
      var k = Math.min(1, dt * 8.5);
      for(var i = 0; i < rooms.length; i++){
        var rm = rooms[i];
        if(rm.ax !== rm.tx){
          rm.ax += (rm.tx - rm.ax) * k;
          if(Math.abs(rm.tx - rm.ax) < 0.4) rm.ax = rm.tx;
        }
        if(rm.ay !== rm.ty){
          rm.ay += (rm.ty - rm.ay) * k;
          if(Math.abs(rm.ty - rm.ay) < 0.4) rm.ay = rm.ty;
        }
      }
    }

    /* ---- 渲染循环（展开期间常驻，暂停时也让豆子/传送门继续动） ---- */
    function tick(ts){
      if(!running) return;
      var dt = lastTs ? Math.min(0.05, (ts - lastTs)/1000) : 0.016;
      lastTs = ts;
      var rect = root.getBoundingClientRect();
      var visible = rect.bottom > -200 && rect.top < (window.innerHeight + 200);
      if(visible){
        measure();
        updateRoomPos(dt);
        updateDoors(dt);
        render(ts/1000, ts);
      }
      rafId = requestAnimationFrame(tick);
    }
    function startLoop(){
      if(running) return;
      running = true; lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
    function stopLoop(){
      running = false;
      if(rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }

    function goto(i, withFx){
      i = Math.max(0, Math.min(data.frames.length-1, i));
      if(i < cur){ reset(); doorAnim = {}; fx = []; }
      for(var k = cur+1; k <= i; k++){
        apply(data.frames[k], withFx && k === i);
        if(withFx && k === i) fireEvents(data.frames[k]);
      }
      /* 拖进度条 / 跳帧时房间位置直接到位，不要滑一段动画 */
      if(!withFx){
        for(var j = 0; j < rooms.length; j++){ rooms[j].ax = rooms[j].tx; rooms[j].ay = rooms[j].ty; }
      }
      cur = i;
      sync();
    }

    var bar = root.querySelector('.rp-bar');
    var range = root.querySelector('input[type=range]');
    var num = root.querySelector('.rp-n');
    var winEl = root.querySelector('.rp-win');
    var playBtn = root.querySelector('[data-act=play]');

    function sync(){
      range.value = cur;
      var f = data.frames[cur];
      var txt = cur + ' / ' + (data.frames.length-1);
      if(f && cur > 0 && f.d >= 0){
        txt += '  ' + ['\u2191\u4E0A','\u2193\u4E0B','\u2190\u5DE6','\u2192\u53F3'][f.d];
      }
      num.textContent = txt;
      var last = (cur === data.frames.length - 1);
      winEl.className = 'rp-win' + (last ? ' on' : '');
      if(last && data.win && !winSince) winSince = performance.now();
      if(!last) winSince = 0;
      /* 广播当前帧：报告页可以据此同步显示"现在这一步在干什么"。
         只是个通知，没有监听者时什么都不发生。 */
      try{
        root.dispatchEvent(new CustomEvent('rpframe', {
          detail:{ id:id, cur:cur, total:data.frames.length - 1, win:last && !!data.win },
        }));
      }catch(e){}
    }

    function stop(){ if(timer){ clearInterval(timer); timer = null; } playBtn.textContent = '\u25B6 播放'; }
    function play(){
      if(winHold) return;
      if(cur >= data.frames.length-1){ goto(0); }
      if(timer) return;
      if(window.__rpCur && window.__rpCur !== api) window.__rpCur.pause();
      window.__rpCur = api;
      playBtn.textContent = '\u275A\u275A 暂停';
      timer = setInterval(function(){
        if(cur >= data.frames.length-1){
          /* 通关：停住 2.2 秒让玩家看清"过关"，再决定要不要循环 */
          stop();
          if(data.win && loop){
            winHold = true;
            playBtn.textContent = '\u2713 \u5DF2\u8FC7\u5173';
            setTimeout(function(){
              winHold = false;
              var d = root.closest('details');
              if(!d || d.open){ goto(0); play(); }
              else playBtn.textContent = '\u25B6 \u64AD\u653E';
            }, 2200);
          }
          return;
        }
        goto(cur+1, true);
      }, Math.max(70, 420/speed));
    }
    function pause(){ stop(); }

    /* gotoAt：供「完整步骤」列表点击跳帧用（单关报告里每步一行，点一下就能定位） */
    var api = { pause:pause, play:play, startLoop:startLoop, stopLoop:stopLoop,
                gotoAt:function(i, fx){ stop(); goto(i, !!fx); },
                frame:function(){ return cur; } };

    bar.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      var act = b.getAttribute('data-act');
      if(act === 'play'){ timer ? stop() : play(); }
      else if(act === 'prev'){ stop(); goto(cur-1, false); }
      else if(act === 'next'){ stop(); goto(cur+1, true); }
      else if(act === 'first'){ stop(); goto(0, false); }
      else if(act === 'last'){ stop(); goto(data.frames.length-1, false); }
    });
    range.max = data.frames.length - 1;
    range.addEventListener('input', function(){ stop(); goto(parseInt(range.value,10), false); });
    bar.addEventListener('change', function(e){
      var t = e.target;
      if(t.getAttribute('data-act') === 'speed'){ speed = parseFloat(t.value) || 1; if(timer){ stop(); play(); } }
    });
    var loopBox = bar.querySelector('[data-act=loop]');
    if(loopBox) loopBox.addEventListener('change', function(){ loop = !!this.checked; });

    measure();
    reset();
    goto(0, false);
    startLoop();

    root.__rp = api;
    return api;
  }

  function boot(){
    var roots = document.querySelectorAll('.rp');
    for(var i = 0; i < roots.length; i++){
      (function(root){
        var d = root.closest('details');
        /* 没有 <details> 包裹的播放器（单关报告里的常驻播放器）直接启动。
           以前这里 return，导致这类播放器永远不初始化。 */
        if(!d){
          try{
            var apiN = init(root);
            if(apiN) apiN.startLoop();
          }catch(err){ console.error(err); }
          return;
        }
        d.addEventListener('toggle', function(){
          if(d.open){
            try{
              var api = init(root);
              if(api) api.startLoop();
            }catch(err){ console.error(err); }
          } else if(root.__rp){
            root.__rp.pause();
            root.__rp.stopLoop();
          }
        });
        if(d.open){
          try{
            var api0 = init(root);
            if(api0) api0.startLoop();
          }catch(err){ console.error(err); }
        }
      })(roots[i]);
    }

    /* 「完整步骤」列表 ↔ 播放器联动：点某一行就跳到那一帧。
       行上带 data-rp-go="<播放器 id>" data-frame="<帧号>"。 */
    document.addEventListener('click', function(e){
      var t = e.target;
      if(!t || !t.closest) return;
      var row = t.closest('[data-rp-go]');
      if(!row) return;
      var rpId = row.getAttribute('data-rp-go');
      var fi = parseInt(row.getAttribute('data-frame'), 10);
      var rpRoot = document.querySelector('.rp[data-rp="' + rpId + '"]');
      if(!rpRoot) return;
      var api = rpRoot.__rp || init(rpRoot);
      if(!api) return;
      api.gotoAt(fi, false);
      e.preventDefault();
    });

    /* 空格：只作用于当前展开卡片里的播放器；单关报告没有卡片时退回到页面上第一个播放器 */
    document.addEventListener('keydown', function(e){
      if(e.code !== 'Space' && e.key !== ' ') return;
      var t = e.target;
      if(t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      var open = document.querySelector('details.card[open] .rp') ||
                 document.querySelector('.rp[data-rp]');
      if(!open) return;
      var btn = open.querySelector('[data-act=play]');
      if(!btn) return;
      e.preventDefault();
      btn.click();
    });
  }

  window.__RP = window.__RP || {}; window.__RP.init = init;
window.__RP.block = function block(id, data){
  const json = JSON.stringify(data);
  return `<div class="rp" data-rp="${id}">
  <div class="rp-bar">
    <button class="pri" data-act="play" title="空格：播放/暂停">▶ 播放</button>
    <button data-act="first" title="回到起点">⏮</button>
    <button data-act="prev" title="上一帧">◀</button>
    <button data-act="next" title="下一帧">▶|</button>
    <button data-act="last" title="跳到终点">⏭</button>
    <input type="range" min="0" max="${data.frames.length - 1}" value="0">
    <span class="rp-n">0 / ${data.frames.length - 1}</span>
    <select data-act="speed" title="播放速度">
      <option value="0.5">0.5×</option>
      <option value="1" selected>1×</option>
      <option value="2">2×</option>
      <option value="4">4×</option>
      <option value="8">8×</option>
    </select>
    <label><input type="checkbox" data-act="loop" checked>循环</label>
    <span class="rp-win">✓ 已通关</span>
  </div>
  <div class="rp-hint">
    画面用游戏本体的绘制代码。<b>方向键</b>=这一步的方向；<b>光环</b>=传送/世界箱；
    <b>爆炸</b>=炸弹；<b>裂纹砖数字</b>=剩余层数，踩完变坑；<b>门上的数字</b>=需要的身体长度；世界箱被推动后房间会整体挪位。
  </div>
  <div class="rp-stage"><canvas></canvas></div>
</div><script type="application/json" class="rp-data" data-rp="${id}">${json}</script>`;
};
if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
