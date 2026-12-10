/* 自动从 solve/render_kit.js 转出；该文件由 solve/extract_render.js 从 index2.html 抽取。勿手改。 */
/* ===== 自动抽取自 index2.html，勿手改；改本体后重跑 extract_render.js ===== */

(function(){

"use strict";

var CELL = 80;

const COLOR_HEX = {white:'#f2ede4',blue:'#5a9ae0',red:'#e05555',green:'#5cc668',purple:'#b065d8',orange:'#f0a030',black:'#3a3a3a'};

const DIRS = {up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};

var PAL = {hard:false};

var _TX = {};

function hexToRgba(hex, a){
  if(!hex || hex[0] !== '#') return 'rgba(255,255,255,'+a+')';
  const h = hex.length===4 ? '#'+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3] : hex;
  const r = parseInt(h.slice(1,3),16), g = parseInt(h.slice(3,5),16), b = parseInt(h.slice(5,7),16);
  return `rgba(${r},${g},${b},${a})`;
}

function shade(hex, amt){
  if(!hex || hex[0] !== '#') return hex;
  const h = hex.length===4 ? '#'+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3] : hex;
  let r = parseInt(h.slice(1,3),16), g = parseInt(h.slice(3,5),16), b = parseInt(h.slice(5,7),16);
  if(amt > 0){ r = Math.min(255,r+(255-r)*amt); g = Math.min(255,g+(255-g)*amt); b = Math.min(255,b+(255-b)*amt); }
  else { r = Math.max(0,r*(1+amt)); g = Math.max(0,g*(1+amt)); b = Math.max(0,b*(1+amt)); }
  const toH = v => { v = Math.floor(v); return v<16 ? '0'+v.toString(16) : v.toString(16); };
  return '#' + toH(r) + toH(g) + toH(b);
}

function rRect(c,x,y,w,h,r){
  if(r > w/2) r = w/2; if(r > h/2) r = h/2;
  c.beginPath();
  c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
  c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
  c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y); c.closePath();
}

function getTileTex(s){
  const hd = PAL.hard;
  const k = 'tile_'+s+(hd?'_h':''); if(_TX[k]) return _TX[k];
  const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
  const g = cv.getContext('2d');
  // 高难：暗紫灰石地——比黑底亮一档，保证"格子"读得出来，但不抢方块/数字
  g.fillStyle = hd ? '#312b3d' : '#3a4150'; g.fillRect(0,0,s,s);
  const img = g.getImageData(0,0,s,s); const d = img.data;
  for(let i = 0; i < d.length; i += 4){
    const h = Math.sin(i*12.9898)*43758.5453;
    const n = (h - Math.floor(h) - 0.5) * (hd ? 14 : 18);
    d[i] = Math.max(0,Math.min(255,d[i]+n));
    d[i+1] = Math.max(0,Math.min(255,d[i+1]+n));
    d[i+2] = Math.max(0,Math.min(255,d[i+2]+n));
  }
  g.putImageData(img,0,0);
  g.fillStyle = hd ? 'rgba(178,164,204,0.26)' : 'rgba(200,220,245,0.42)'; g.fillRect(0,0,s,1);
  g.fillStyle = hd ? 'rgba(178,164,204,0.20)' : 'rgba(200,220,245,0.32)'; g.fillRect(0,0,1,s);
  g.fillStyle = hd ? 'rgba(0,0,0,0.52)' : 'rgba(0,0,0,0.42)'; g.fillRect(0,s-1,s,1);
  g.fillStyle = hd ? 'rgba(0,0,0,0.44)' : 'rgba(0,0,0,0.32)'; g.fillRect(s-1,0,1,s);
  _TX[k] = cv; return cv;
}

function getReflTex(){
  const hd = PAL.hard;
  const k = 'refl'+(hd?'_h':''); if(_TX[k]) return _TX[k];
  const N = 256; const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  const g = cv.getContext('2d');
  const c0 = hd ? 'rgba(120,96,150,0.14)' : 'rgba(210,230,255,0.18)';
  const c1 = hd ? 'rgba(120,96,150,0)' : 'rgba(210,230,255,0)';
  for(let i = 0; i < 24; i++){
    const px = ((Math.sin(i*12.9898)*43758.5453)%1+1)%1 * N;
    const py = ((Math.sin(i*78.233+1.7)*43758.5453)%1+1)%1 * N;
    const r = 10 + Math.abs(Math.sin(i*37.71))*20;
    const grad = g.createRadialGradient(px,py,0,px,py,r);
    grad.addColorStop(0,c0);
    grad.addColorStop(1,c1);
    g.fillStyle = grad; g.fillRect(0,0,N,N);
  }
  _TX[k] = cv; return cv;
}

function getWallTex(s, seed){
  const hd = PAL.hard;
  const k = 'wall_'+s+'_'+seed+(hd?'_h':''); if(_TX[k]) return _TX[k];
  const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
  const g = cv.getContext('2d');
  // 高难：暗紫色砖墙——比黑底明显亮一档，既能从背景里"立"出来，
  // 又保持冷、脏、压抑的调子；砖缝压黑保留砌筑结构。
  g.fillStyle = hd ? '#4a3559' : '#5a1e1a'; g.fillRect(0,0,s,s);
  g.fillStyle = hd ? '#3c2a4a' : '#4a1512'; g.fillRect(2,2,s-4,s-4);
  const bh = Math.floor(s/2);
  g.fillStyle = hd ? '#150d1e' : '#2a0806';
  g.fillRect(1,bh,s-2,2);
  g.fillRect(Math.floor(s/2),1,2,bh-1);
  g.fillRect(Math.floor(s/4),bh+2,2,s-bh-3);
  g.fillStyle = hd ? 'rgba(178,146,214,0.46)' : 'rgba(230,130,110,0.75)'; g.fillRect(0,0,s,2);
  g.fillStyle = hd ? 'rgba(158,128,196,0.34)' : 'rgba(220,120,100,0.55)'; g.fillRect(0,0,2,s);
  g.fillStyle = hd ? 'rgba(0,0,0,0.50)' : 'rgba(20,5,3,0.65)'; g.fillRect(s-3,0,3,s);
  g.fillStyle = hd ? 'rgba(0,0,0,0.62)' : 'rgba(8,2,1,0.80)'; g.fillRect(0,s-4,s,4);
  _TX[k] = cv; return cv;
}

function getAOTex(dir){
  const k = 'ao_'+dir; if(_TX[k]) return _TX[k];
  const N = 8; const cv = document.createElement('canvas'); cv.width = N; cv.height = N;
  const g = cv.getContext('2d');
  let grad;
  if(dir === 'L') grad = g.createLinearGradient(0,0,N,0);
  else if(dir === 'R') grad = g.createLinearGradient(N,0,0,0);
  else if(dir === 'T') grad = g.createLinearGradient(0,0,0,N);
  else grad = g.createLinearGradient(0,N,0,0);
  grad.addColorStop(0,'rgba(0,0,0,0.26)');
  grad.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0,0,N,N);
  _TX[k] = cv; return cv;
}

function drawFloor(c,x,y,s,cx,cy,wallSet){
  c.drawImage(getTileTex(s),x,y);
  const refl = getReflTex();
  const ox = (cx*71)%256, oy = (cy*41)%256;
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = PAL.hard ? 0.10 : 0.20;
  c.drawImage(refl, ox, oy, s*1.2, s*1.2, x, y, s, s); c.restore();
  if(wallSet){
    const N = 6; c.save(); c.globalAlpha = PAL.hard ? 0.72 : 0.55;
    if(wallSet.has((cx-1)+','+cy)) c.drawImage(getAOTex('L'),x,y,N,s,x,y,N,s);
    if(wallSet.has((cx+1)+','+cy)) c.drawImage(getAOTex('R'),x+s-N,y,N,s,x+s-N,y,N,s);
    if(wallSet.has(cx+','+(cy-1))) c.drawImage(getAOTex('T'),x,y,s,N,x,y,s,N);
    if(wallSet.has(cx+','+(cy+1))) c.drawImage(getAOTex('B'),x,y+s-N,s,N,x,y+s-N,s,N);
    c.restore();
  }
  c.strokeStyle = PAL.hard ? 'rgba(12,9,18,0.55)' : 'rgba(0,0,0,0.22)'; c.lineWidth = 1;
  c.strokeRect(x+0.5,y+0.5,s-1,s-1);
}

function drawWall(c,x,y,s,wallSet,cx,cy){
  const seed = Math.floor(cx*7.31 + cy*13.77) & 0xFF;
  c.drawImage(getWallTex(s,seed),x,y);
  const gA = PAL.hard ? 'rgba(26,16,36,0.92)' : 'rgba(74,21,18,0.85)';
  const gB = PAL.hard ? 'rgba(18,11,26,0.92)' : 'rgba(58,18,16,0.85)';
  if(wallSet && wallSet.has(cx+','+(cy+1))){ c.fillStyle=gA; c.fillRect(x,y+s-4,s,4); }
  if(wallSet && wallSet.has((cx-1)+','+cy)){ c.fillStyle=gA; c.fillRect(x,y,2,s); }
  if(wallSet && wallSet.has((cx+1)+','+cy)){ c.fillStyle=gB; c.fillRect(x+s-3,y,3,s); }
}

function drawTarget(c,x,y,s,color){
  drawFloor(c,x,y,s);
  const cx = x+s/2, cy = y+s/2;
  const col = COLOR_HEX[color] || '#fff';
  c.strokeStyle = col; c.lineWidth = 2;
  c.setLineDash([4,3]);
  c.strokeRect(x+6.5,y+6.5,s-13,s-13);
  c.setLineDash([]);
  c.fillStyle = col;
  rRect(c,cx-8,cy-8,16,16,3); c.fill();
  c.strokeStyle = '#111'; c.lineWidth = 1;
  rRect(c,cx-8.5,cy-8.5,17,17,3); c.stroke();
}

function drawBean(c,x,y,s,color,t){
  const cx = x+s/2;
  const bob = Math.sin(t*3+x*0.3+y*0.5)*1.5;
  const cy = y+s/2+bob; const r = s*0.20;
  const col = COLOR_HEX[color] || '#fff';
  c.save(); c.globalAlpha = 0.4; c.fillStyle = '#000';
  c.beginPath(); c.ellipse(cx,y+s-6,r*1.1,r*0.28,0,0,Math.PI*2); c.fill(); c.restore();
  const glow = c.createRadialGradient(cx,cy,r*0.3,cx,cy,r*2.2);
  glow.addColorStop(0,hexToRgba(col,0.5)); glow.addColorStop(1,hexToRgba(col,0));
  c.fillStyle = glow; c.beginPath(); c.arc(cx,cy,r*2.2,0,Math.PI*2); c.fill();
  const sph = c.createRadialGradient(cx-r*0.35,cy-r*0.4,r*0.1,cx,cy,r);
  sph.addColorStop(0,shade(col,0.55)); sph.addColorStop(0.55,col); sph.addColorStop(1,shade(col,-0.35));
  c.fillStyle = sph; c.beginPath(); c.arc(cx,cy,r,0,Math.PI*2); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.beginPath(); c.arc(cx-r*0.35,cy-r*0.4,r*0.3,0,Math.PI*2); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(cx,cy,r,0,Math.PI*2); c.stroke();
}

function drawBox(c,x,y,s,color,opts){
  opts = opts || {};
  const col = COLOR_HEX[color] || '#f2ede4';
  const pad = s*0.10;
  const bw = s-pad*2, bh = bw-2;
  const bx = x+pad, by = y+pad;
  const r = s*0.10;
  c.save(); c.globalAlpha = 0.5; c.fillStyle = '#000';
  rRect(c,bx+2,by+4,bw,bh,r); c.fill(); c.restore();
  c.fillStyle = shade(col,-0.4); rRect(c,bx,by+2,bw,bh,r); c.fill();
  const grad = c.createLinearGradient(bx,by,bx,by+bh);
  grad.addColorStop(0,shade(col,0.18));
  grad.addColorStop(0.55,col);
  grad.addColorStop(1,shade(col,-0.12));
  c.fillStyle = grad; rRect(c,bx,by,bw,bh,r); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)';
  rRect(c,bx+1.5,by+1.5,bw*0.65,2,1); c.fill();
  c.strokeStyle = '#0a0806'; c.lineWidth = 2;
  rRect(c,bx,by,bw,bh,r); c.stroke();
  if(opts.eyes){
    const dir = DIRS[opts.facing || 'right'] || DIRS.right;
    const cx2 = bx+bw*0.5, cy2 = by+bh*0.5;
    const eOff = bw*0.24, eR = bw*0.17;
    let e1x,e1y,e2x,e2y;
    if(dir.x !== 0){
      e1x = cx2+dir.x*bw*0.14; e1y = cy2-eOff;
      e2x = cx2+dir.x*bw*0.14; e2y = cy2+eOff;
    } else {
      e1x = cx2-eOff; e1y = cy2+dir.y*bw*0.14;
      e2x = cx2+eOff; e2y = cy2+dir.y*bw*0.14;
    }
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(e1x,e1y,eR,0,Math.PI*2); c.fill();
    c.beginPath(); c.arc(e2x,e2y,eR,0,Math.PI*2); c.fill();
    const pOff = eR*0.4;
    c.fillStyle = '#0a0806';
    c.beginPath(); c.arc(e1x+dir.x*pOff,e1y+dir.y*pOff,eR*0.55,0,Math.PI*2); c.fill();
    c.beginPath(); c.arc(e2x+dir.x*pOff,e2y+dir.y*pOff,eR*0.55,0,Math.PI*2); c.fill();
    c.strokeStyle = '#0a0806'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(e1x,e1y,eR,0,Math.PI*2); c.stroke();
    c.beginPath(); c.arc(e2x,e2y,eR,0,Math.PI*2); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.beginPath(); c.arc(e1x+dir.x*pOff-eR*0.22,e1y+dir.y*pOff-eR*0.22,eR*0.22,0,Math.PI*2); c.fill();
    c.beginPath(); c.arc(e2x+dir.x*pOff-eR*0.22,e2y+dir.y*pOff-eR*0.22,eR*0.22,0,Math.PI*2); c.fill();
  }
}

function drawBomb(c,x,y,s,t){
  const cx = x+s*0.48, cy = y+s*0.52, r = s*0.28;
  const pulse = 0.12 + 0.10*Math.sin(t*4);
  const d = c.createRadialGradient(cx,cy,0,cx,cy,r*2.5);
  d.addColorStop(0,`rgba(255,68,102,${pulse})`); d.addColorStop(1,'rgba(255,68,102,0)');
  c.fillStyle = d; c.beginPath(); c.arc(cx,cy,r*2.5,0,Math.PI*2); c.fill();
  const sph = c.createRadialGradient(cx-r*0.35,cy-r*0.4,r*0.1,cx,cy,r);
  sph.addColorStop(0,'#6a6a70'); sph.addColorStop(0.35,'#3a3a40');
  sph.addColorStop(0.75,'#1a1a20'); sph.addColorStop(1,'#08080a');
  c.fillStyle = sph; c.beginPath(); c.arc(cx,cy,r,0,Math.PI*2); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.8)';
  c.beginPath(); c.arc(cx-r*0.35,cy-r*0.42,r*0.2,0,Math.PI*2); c.fill();
  const stringX = cx+r*0.55, stringY = cy-r*0.55;
  const endX = cx+r*0.95, endY = cy-r*1.35;
  c.strokeStyle = '#2a1406'; c.lineWidth = 2.5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(stringX,stringY); c.quadraticCurveTo(cx+r*1.05,cy-r*0.95,endX,endY); c.stroke();
  const sp = 0.7 + 0.3*Math.sin(t*8);
  const sg = c.createRadialGradient(endX,endY,0,endX,endY,r*0.6);
  sg.addColorStop(0,`rgba(255,255,220,${sp})`);
  sg.addColorStop(0.5,`rgba(255,180,60,${sp*0.7})`);
  sg.addColorStop(1,'rgba(255,60,0,0)');
  c.fillStyle = sg; c.beginPath(); c.arc(endX,endY,r*0.6,0,Math.PI*2); c.fill();
  c.fillStyle = '#ffdd44'; c.beginPath(); c.arc(endX,endY,3,0,Math.PI*2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(endX,endY,1.5,0,Math.PI*2); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.9)'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(cx,cy,r,0,Math.PI*2); c.stroke();
}

function drawPortal(c,x,y,s,color,t){
  const cx = x+s*0.5, cy = y+s*0.5, r = s*0.34;
  const col = COLOR_HEX[color] || '#8a7cff';
  const bg = c.createRadialGradient(cx,cy,0,cx,cy,r*1.9);
  bg.addColorStop(0,hexToRgba(col,0.6)); bg.addColorStop(1,hexToRgba(col,0));
  c.fillStyle = bg; c.beginPath(); c.arc(cx,cy,r*1.9,0,Math.PI*2); c.fill();
  c.fillStyle = '#0a0a14'; c.beginPath(); c.arc(cx,cy,r*1.15,0,Math.PI*2); c.fill();
  const ring = c.createLinearGradient(cx-r,cy-r,cx+r,cy+r);
  ring.addColorStop(0,hexToRgba(col,0.75)); ring.addColorStop(0.5,hexToRgba(col,0.25)); ring.addColorStop(1,hexToRgba(col,0.55));
  c.strokeStyle = ring; c.lineWidth = 2;
  c.beginPath(); c.arc(cx,cy,r*1.08,0,Math.PI*2); c.stroke();
  const ig = c.createRadialGradient(cx,cy,0,cx,cy,r);
  ig.addColorStop(0,'#030308'); ig.addColorStop(0.6,'#0a0a18'); ig.addColorStop(1,hexToRgba(col,0.35));
  c.fillStyle = ig; c.beginPath(); c.arc(cx,cy,r,0,Math.PI*2); c.fill();
  for(let L = 0; L < 3; L++){
    c.save(); c.translate(cx,cy);
    c.rotate(t*(1.2+L*0.5)*(L%2===0?1:-1));
    const arcR = r*(0.82-L*0.16);
    c.strokeStyle = hexToRgba(col,0.9-L*0.22);
    c.lineWidth = 3-L*0.6; c.lineCap = 'round';
    for(let i = 0; i < 3; i++){
      const sa = i*Math.PI*2/3;
      c.beginPath(); c.arc(0,0,arcR,sa,sa+Math.PI*0.55); c.stroke();
    }
    c.restore();
  }
  const cp = 0.6 + 0.4*Math.sin(t*5);
  const cg = c.createRadialGradient(cx,cy,0,cx,cy,r*0.55);
  cg.addColorStop(0,`rgba(255,255,255,${cp})`);
  cg.addColorStop(0.4,hexToRgba(col,cp*0.75));
  cg.addColorStop(1,hexToRgba(col,0));
  c.fillStyle = cg; c.beginPath(); c.arc(cx,cy,r*0.55,0,Math.PI*2); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(cx,cy,2.2,0,Math.PI*2); c.fill();
}

function makeMiniThumbGame(room, size){
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const c = cv.getContext('2d');
  c.fillStyle = '#0a0e1a';
  c.fillRect(0, 0, size, size);
  if(!room) return cv;
  const sc = Math.min((size - 4) / (room.w * CELL), (size - 4) / (room.h * CELL));
  const ox = (size - room.w * CELL * sc) / 2;
  const oy = (size - room.h * CELL * sc) / 2;
  for(let y = 0; y < room.h; y++){
    for(let x = 0; x < room.w; x++){
      const px = ox + x * CELL * sc;
      const py = oy + y * CELL * sc;
      const cw = CELL * sc, ch = CELL * sc;
      const terr = room.terrain[y] && room.terrain[y][x];
      const obj = room.objects[y] && room.objects[y][x];
      if(terr && terr.t === 'wall'){ c.fillStyle = '#5a1e1a'; c.fillRect(px, py, cw, ch); }
      else if(terr && terr.t === 'target'){ c.fillStyle = '#3a4150'; c.fillRect(px, py, cw, ch); c.fillStyle = COLOR_HEX[terr.color] || '#fff'; c.fillRect(px+cw*0.2, py+ch*0.2, cw*0.6, ch*0.6); }
      else if(terr && terr.t === 'door'){ c.fillStyle = '#8a5a1e'; c.fillRect(px, py, cw, ch); }
      else { c.fillStyle = '#3a4150'; c.fillRect(px, py, cw, ch); }
      if(obj){
        if(obj.o === 'bean'){ c.fillStyle = COLOR_HEX[obj.color] || '#fff'; c.beginPath(); c.arc(px+cw/2, py+ch/2, cw*0.25, 0, Math.PI*2); c.fill(); }
        else if(obj.o === 'box'){ c.fillStyle = COLOR_HEX[obj.color] || '#fff'; c.fillRect(px+cw*0.15, py+ch*0.15, cw*0.7, ch*0.7); }
        else if(obj.o === 'bomb'){ c.fillStyle = '#222'; c.beginPath(); c.arc(px+cw/2, py+ch/2, cw*0.28, 0, Math.PI*2); c.fill(); }
        else if(obj.o === 'portal'){ c.strokeStyle = COLOR_HEX[obj.color] || '#8a7cff'; c.lineWidth = Math.max(1, cw*0.15); c.beginPath(); c.arc(px+cw/2, py+ch/2, cw*0.3, 0, Math.PI*2); c.stroke(); }
        else if(obj.o === 'worldbox'){ c.fillStyle = '#00ffaa'; c.fillRect(px+cw*0.2, py+ch*0.2, cw*0.6, ch*0.6); }
      }
    }
  }
  return cv;
}

function drawWorldBoxGame(c, x, y, s, obj, currentRoom, lv, t){
  const boundRoom = (lv && lv.roomById) ? lv.roomById[obj.roomId] : null;
  const active = !!(lv && lv.start && currentRoom.id === lv.start.roomId);
  const col = COLOR_HEX[obj.color] || '#f2ede4';
  const _nowT = (typeof t === 'number' ? t : 0);

  // 动画策略：转场期间冻结 _glow，转场结束后才开始渐变
  if(typeof obj._glow !== 'number') obj._glow = active ? 1 : 0;
  if(typeof obj._glowT !== 'number') obj._glowT = _nowT;
  const inTransition = false;
  if(!inTransition){
    const _dt = Math.max(0, Math.min(0.1, _nowT - obj._glowT));
    obj._glowT = _nowT;
    const _target = active ? 1 : 0;
    const _rate = _dt / 0.5;
    if(obj._glow < _target) obj._glow = Math.min(_target, obj._glow + _rate);
    else if(obj._glow > _target) obj._glow = Math.max(_target, obj._glow - _rate);
  } else {
    obj._glowT = _nowT;
  }

  const _g = obj._glow;
  const pad = s * 0.10;
  const bw = s - pad * 2;
  const bh = bw - 2;
  const bx = x + pad;
  const by = y + pad;
  const r = s * 0.10;

  // 亮度系数：熄灭时 0.40，亮起时 1.0（保留色相，仅变化亮度）
  const bf = 0.40 + 0.60 * _g;
  const baseCol = shade(col, -(1 - bf));

  // 1. 外发光光晕（_g 越高越强越大）
  if(_g > 0.001){
    c.save();
    const pulse = 0.65 + 0.35 * Math.sin(t * 3);
    const glowR = s * (0.55 + 0.35 * _g);
    const glow = c.createRadialGradient(x + s/2, y + s/2, s*0.05, x + s/2, y + s/2, glowR);
    glow.addColorStop(0, hexToRgba(col, 0.78 * pulse * _g));
    glow.addColorStop(0.35, hexToRgba(col, 0.50 * pulse * _g));
    glow.addColorStop(0.7, hexToRgba(col, 0.18 * pulse * _g));
    glow.addColorStop(1, hexToRgba(col, 0));
    c.fillStyle = glow;
    c.fillRect(x - s*0.5, y - s*0.5, s*2, s*2);
    c.restore();
  }

  // 2. 底部投影（_g 越高越重）
  c.save();
  c.globalAlpha = 0.30 + 0.30 * _g;
  c.fillStyle = '#000';
  rRect(c, bx + 2, by + 4, bw, bh, r);
  c.fill();
  c.restore();

  // 3. 底部侧面层（厚度）— 用变暗后的 baseCol
  c.fillStyle = shade(baseCol, -0.4);
  rRect(c, bx, by + 2, bw, bh, r);
  c.fill();

  // 4. 主体顶面（渐变）— 用变暗后的 baseCol
  const grad = c.createLinearGradient(bx, by, bx, by + bh);
  grad.addColorStop(0, shade(baseCol, 0.20 + 0.15 * _g));
  grad.addColorStop(0.55, baseCol);
  grad.addColorStop(1, shade(baseCol, -0.20));
  c.fillStyle = grad;
  rRect(c, bx, by, bw, bh, r);
  c.fill();

  // 5. 顶部高光（_g 越高越亮）
  c.fillStyle = 'rgba(255,255,255,' + (0.12 + 0.55 * _g) + ')';
  rRect(c, bx + 1.5, by + 1.5, bw * 0.70, 2, 1);
  c.fill();
  c.fillStyle = 'rgba(255,255,255,' + (0.08 + 0.42 * _g) + ')';
  rRect(c, bx + 1.5, by + 1.5, 2, bh * 0.55, 1);
  c.fill();

  // 6. 顶部中心缩略图（缩略图本身加暗化叠层，颜色感保留）
  const thumbSize = Math.floor(bw * 0.55);
  const tbx = bx + (bw - thumbSize) / 2;
  const tby = by + (bh - thumbSize) / 2;
  if(boundRoom){
    const thumb = makeMiniThumbGame(boundRoom, thumbSize);
    c.save();
    c.drawImage(thumb, tbx, tby, thumbSize, thumbSize);
    if(_g < 0.999){
      c.fillStyle = 'rgba(15,15,20,' + ((1 - _g) * 0.45) + ')';
      c.fillRect(tbx, tby, thumbSize, thumbSize);
    }
    c.restore();
    c.strokeStyle = hexToRgba(col, 0.9);
    c.lineWidth = 1.5;
    c.strokeRect(tbx - 0.5, tby - 0.5, thumbSize + 1, thumbSize + 1);
    if(_g > 0.001){
      c.save();
      c.globalAlpha = _g;
      c.shadowColor = col;
      c.shadowBlur = 10 * _g;
      c.strokeStyle = hexToRgba(col, 0.7 * _g);
      c.lineWidth = 1.5;
      c.strokeRect(tbx - 0.5, tby - 0.5, thumbSize + 1, thumbSize + 1);
      c.restore();
    }
  }

  // 7. 外描边
  c.strokeStyle = '#0a0806';
  c.lineWidth = 2;
  rRect(c, bx, by, bw, bh, r);
  c.stroke();

  // 8. 熄灭时极轻暗化叠层（让整体更"沉"）
  if(_g < 0.999){
    c.fillStyle = 'rgba(8,8,12,' + ((1 - _g) * 0.10) + ')';
    rRect(c, bx, by, bw, bh, r);
    c.fill();
  }

  // 9. 内发光描边（亮起时非常明显）
  if(_g > 0.001){
    c.save();
    const innerPulse = 0.4 + 0.3 * Math.sin(t * 4);
    c.shadowColor = col;
    c.shadowBlur = 14 * _g;
    c.strokeStyle = hexToRgba(col, innerPulse * _g);
    c.lineWidth = 2 + 1.2 * _g;
    rRect(c, bx + 1, by + 1, bw - 2, bh - 2, r);
    c.stroke();
    c.restore();
  }

  // 10. 亮起时四角加小亮点（强调"点亮"状态）
  if(_g > 0.5){
    c.save();
    const cornerAlpha = (_g - 0.5) * 2;
    const cornerPulse = 0.5 + 0.5 * Math.sin(t * 5);
    c.fillStyle = 'rgba(255,255,255,' + (cornerAlpha * cornerPulse * 0.9) + ')';
    const cs = s * 0.05;
    const corners = [
      [bx + cs, by + cs], [bx + bw - cs, by + cs],
      [bx + cs, by + bh - cs], [bx + bw - cs, by + bh - cs]
    ];
    for(let i = 0; i < corners.length; i++){
      const pt = corners[i];
      c.beginPath();
      c.arc(pt[0], pt[1], cs * 0.75, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
}

function drawDoor(c,x,y,s,num,open){
  drawFloor(c,x,y,s);
  const cy = y+s*0.5;
  c.fillStyle = '#2a1a08'; c.fillRect(x+2,y+2,s-4,5); c.fillRect(x+2,y+s-7,s-4,5);
  c.fillStyle = '#8a6a30'; c.fillRect(x+2,y+2,s-4,1); c.fillRect(x+2,y+s-7,s-4,1);
  c.fillStyle = '#2a1a08'; c.fillRect(x+2,y+2,3,s-4); c.fillRect(x+s-5,y+2,3,s-4);
  const dY = y+7, dH = s-14, dC = x+s*0.5;
  if(open < 1){
    const fw = s-14;
    const sl = open*fw/2*0.95;
    const pw = fw/2*(1-open*0.85);
    c.fillStyle = '#8a5a1e';
    c.fillRect(x+5-sl,dY,pw,dH); c.fillRect(x+s-5-pw+sl,dY,pw,dH);
  }
  c.fillStyle = 'rgba(0,0,0,0.7)';
  c.beginPath(); c.arc(dC,cy,s*0.2,0,Math.PI*2); c.fill();
  c.strokeStyle = '#8a6a30'; c.lineWidth = 1; c.stroke();
  c.font = 'bold '+Math.floor(s*0.34)+'px monospace';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.strokeStyle = '#000'; c.lineWidth = 3;
  c.strokeText(String(num),dC,cy+1);
  c.fillStyle = '#ffdd88'; c.fillText(String(num),dC,cy+1);
}

function getCrumbleTex(s, seed){
  const hd = PAL.hard;
  const k = 'crb_'+s+'_'+seed+(hd?'_h':''); if(_TX[k]) return _TX[k];
  const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
  const g = cv.getContext('2d');
  let st = (seed*9301+49297)&0x7FFFFFFF;
  const rnd = () => { st = (st*9301+49297)%233280; return st/233280; };
  const cl = v => v < 0 ? 0 : (v > 255 ? 255 : v);

  // ---- 1. 碎片种子点：冲击点 + 环绕点（中心密、外围疏），四角补点保证边缘也碎 ----
  const cx = s*(0.34+rnd()*0.32), cy = s*(0.34+rnd()*0.32);
  const pts = [{x:cx, y:cy}];
  const N = 11+Math.floor(rnd()*5);
  for(let i=0;i<N;i++){
    const a = (i/N)*Math.PI*2 + (rnd()-0.5)*0.7;
    const r = s*(0.15 + Math.pow(rnd(),0.6)*0.95);
    pts.push({x:cx+Math.cos(a)*r, y:cy+Math.sin(a)*r});
  }
  pts.push({x:-s*0.14,y:-s*0.14},{x:s*1.14,y:-s*0.14},{x:-s*0.14,y:s*1.14},{x:s*1.14,y:s*1.14});

  // ---- 2. 逐像素 Voronoi：碎块归属 + 到裂缝的距离 ----
  const total = s*s;
  const idmap = new Int16Array(total);
  const bstr = new Float32Array(total);
  const CRACK = Math.max(1.6, s*0.034);
  for(let y=0;y<s;y++){
    for(let x=0;x<s;x++){
      let b1=1e18, b2=1e18, i1=0;
      for(let i=0;i<pts.length;i++){
        const dx=x-pts[i].x, dy=y-pts[i].y, dd=dx*dx+dy*dy;
        if(dd<b1){ b2=b1; b1=dd; i1=i; } else if(dd<b2){ b2=dd; }
      }
      const idx=y*s+x;
      idmap[idx]=i1;
      const gap=Math.sqrt(b2)-Math.sqrt(b1);
      if(gap<CRACK) bstr[idx]=1-gap/CRACK;
    }
  }

  // ---- 3. 上色：每块碎片独立明暗（最关键：让人一眼看出是分开的碎块）+ 裂缝压黑 ----
  const img = g.createImageData(s,s), d = img.data;
  const tint = pts.map(()=> (rnd()-0.5)*26);
  const baseL = hd ? 26+rnd()*6 : 52+rnd()*8;
  for(let y=0;y<s;y++){
    for(let x=0;x<s;x++){
      const idx=y*s+x, p=idx*4;
      const nz = Math.sin((x*12.9898+y*78.233)+seed*0.37)*43758.5453;
      const n = (nz-Math.floor(nz)-0.5)*9;
      const L = baseL + n + tint[idmap[idx]];
      // 高难：碎块压成冷灰紫，只在边缘留一点骨白高光
      let r = hd ? 92+L*0.66 : 116+L*0.74;
      let gg = hd ? 86+L*0.64 : 124+L*0.74;
      let b = hd ? 102+L*0.70 : 138+L*0.74;
      const a = bstr[idx];
      if(a>0){
        const t = Math.pow(a,1.15);
        r = r*(1-0.94*t); gg = gg*(1-0.94*t); b = b*(1-0.90*t);
      }
      d[p]=cl(r); d[p+1]=cl(gg); d[p+2]=cl(b); d[p+3]=255;
    }
  }
  // ---- 4. 倒角高光：裂缝右下侧提亮 1px，碎块看起来是浮起的独立块 ----
  for(let y=0;y<s-1;y++){
    for(let x=0;x<s-1;x++){
      const idx=y*s+x;
      if(bstr[idx]>0.30){
        const ni=(y+1)*s+(x+1);
        if(bstr[ni]===0){
          const p=ni*4;
          d[p]=cl(d[p]+30); d[p+1]=cl(d[p+1]+30); d[p+2]=cl(d[p+2]+26);
        }
      }
    }
  }
  g.putImageData(img,0,0);

  // ---- 5. 主裂口：从冲击点向外 3 条更深的裂，带分叉、逐渐变细 ----
  g.lineCap='round'; g.lineJoin='round';
  const mains = 3+Math.floor(rnd()*2);
  for(let i=0;i<mains;i++){
    let a = (i/mains)*Math.PI*2 + (rnd()-0.5)*0.9;
    let px=cx, py=cy, wid=s*0.028;
    const segs = 5+Math.floor(rnd()*3);
    for(let j=0;j<segs;j++){
      a += (rnd()-0.5)*0.45;
      const step = s*(0.09+rnd()*0.07);
      const nx2 = px+Math.cos(a)*step, ny2 = py+Math.sin(a)*step;
      g.strokeStyle='rgba(4,6,10,0.9)'; g.lineWidth=Math.max(1.1,wid);
      g.beginPath(); g.moveTo(px,py); g.lineTo(nx2,ny2); g.stroke();
      const vx=-Math.sin(a), vy=Math.cos(a), o=wid*0.8;
      g.strokeStyle = hd ? 'rgba(178,166,198,0.15)' : 'rgba(200,216,240,0.26)'; g.lineWidth=Math.max(0.7,wid*0.5);
      g.beginPath(); g.moveTo(px+vx*o,py+vy*o); g.lineTo(nx2+vx*o,ny2+vy*o); g.stroke();
      px=nx2; py=ny2; wid*=0.78;
    }
  }
  // 冲击点小坑
  const pit = s*0.05;
  const pg = g.createRadialGradient(cx,cy,0,cx,cy,pit*1.7);
  pg.addColorStop(0,'rgba(0,0,0,0.85)'); pg.addColorStop(0.55,'rgba(8,10,16,0.5)'); pg.addColorStop(1,'rgba(8,10,16,0)');
  g.fillStyle=pg; g.beginPath(); g.arc(cx,cy,pit*1.7,0,Math.PI*2); g.fill();

  // ---- 6. 边角崩缺：让砖块边缘出现真实缺口 ----
  const edgeN = 3+Math.floor(rnd()*3);
  for(let i=0;i<edgeN;i++){
    const side=Math.floor(rnd()*4), t=(0.15+rnd()*0.7)*s, w=s*(0.04+rnd()*0.06);
    g.fillStyle='rgba(8,11,17,0.7)';
    g.beginPath();
    if(side===0){ g.moveTo(t,0); g.lineTo(t-w,0); g.lineTo(t-w*0.4,w); }
    else if(side===1){ g.moveTo(t,s); g.lineTo(t+w,s); g.lineTo(t+w*0.4,s-w); }
    else if(side===2){ g.moveTo(0,t); g.lineTo(0,t-w); g.lineTo(w,t-w*0.4); }
    else { g.moveTo(s,t); g.lineTo(s,t+w); g.lineTo(s-w,t+w*0.4); }
    g.closePath(); g.fill();
  }

  // ---- 7. 砖块立体感 ----
  g.fillStyle = hd ? 'rgba(200,190,215,0.18)' : 'rgba(255,255,255,0.38)'; g.fillRect(0,0,s,Math.max(1,s*0.026));
  g.fillStyle='rgba(0,0,0,0.40)'; g.fillRect(0,s-Math.max(2,s*0.045),s,Math.max(2,s*0.045));

  _TX[k]=cv; return cv;
}

function drawCrumbleBricks(c,x,y,s){
  const gx = Math.floor(x/s), gy = Math.floor(y/s);
  const seed = ((gx*73+gy*131)&0xFF)+1;
  c.drawImage(getCrumbleTex(s,seed),x,y);
}

function drawCrumbleNumber(c,x,y,s,n){
  const cx = x+s/2, cy = y+s/2;
  c.fillStyle = 'rgba(0,0,0,0.78)';
  c.beginPath(); c.arc(cx,cy,s*0.19,0,Math.PI*2); c.fill();
  c.font = 'bold '+Math.floor(s*0.3)+'px monospace';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.strokeStyle = '#000'; c.lineWidth = 3;
  c.strokeText(String(n),cx,cy+1);
  c.fillStyle = '#ffc040'; c.fillText(String(n),cx,cy+1);
}

function drawPit(c,x,y,s){
  const N = Math.max(6,s*0.22);
  let gr = c.createLinearGradient(0,y,0,y+N);
  gr.addColorStop(0,'rgba(0,0,0,0.92)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(x,y,s,N);
  gr = c.createLinearGradient(x,0,x+N,0);
  gr.addColorStop(0,'rgba(0,0,0,0.78)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(x,y,N,s);
  gr = c.createLinearGradient(0,y+s,0,y+s-N);
  gr.addColorStop(0,'rgba(0,0,0,0.55)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(x,y+s-N,s,N);
  gr = c.createLinearGradient(x+s,0,x+s-N,0);
  gr.addColorStop(0,'rgba(0,0,0,0.50)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(x+s-N,y,N,s);
}

function drawCrumbleFx(c,e,p){
  const x = e.x*CELL, y = e.y*CELL, s = CELL;
  const cx = x+s/2, cy = y+s/2;
  for(let i = 0; i < 8; i++){
    const a = i*Math.PI*2/8+0.3;
    const dist = p*s*0.9;
    const px = cx+Math.cos(a)*dist;
    const py = cy+Math.sin(a)*dist*0.6+p*p*s*0.8;
    const sz = s*0.22*(1-p*0.5);
    c.fillStyle = `rgba(122,74,38,${1-p})`;
    c.fillRect(px-sz/2,py-sz/2,sz,sz);
  }
}

function drawFallFx(c,e,p){
  const x = e.x*CELL, y = e.y*CELL, s = CELL;
  const col = COLOR_HEX[e.color] || '#f2ede4';
  const fallY = p*s*1.8, sc = 1-p*0.75;
  c.save(); c.globalAlpha = 1-p*0.9;
  c.translate(x+s/2, y+s/2+fallY);
  c.rotate(p*0.9); c.scale(sc,sc);
  const bs = s*0.8;
  c.fillStyle = col;
  rRect(c,-bs/2,-bs/2,bs,bs,bs*0.1); c.fill();
  c.strokeStyle = '#0a0806'; c.lineWidth = 2;
  rRect(c,-bs/2,-bs/2,bs,bs,bs*0.1); c.stroke();
  c.restore();
}

function drawExplodeFx(c, e, p){
  const x = e.x * CELL + CELL / 2;
  const y = e.y * CELL + CELL / 2;
  const s = CELL;
  c.save();
  if(p < 0.12){
    const a = 1 - p/0.12;
    c.fillStyle = 'rgba(255,255,255,'+a+')';
    c.beginPath(); c.arc(x,y,s*0.95,0,Math.PI*2); c.fill();
  }
  if(p < 0.55){
    const fp = p/0.55;
    const cr = s*0.9*(1-fp*0.55)*(1+Math.sin(fp*Math.PI)*0.25);
    const grad = c.createRadialGradient(x,y,0,x,y,cr);
    grad.addColorStop(0, 'rgba(255,255,255,'+(1-fp)+')');
    grad.addColorStop(0.3, 'rgba(255,240,140,'+(1-fp*0.85)+')');
    grad.addColorStop(0.6, 'rgba(255,150,40,'+(1-fp*1.15)+')');
    grad.addColorStop(0.85, 'rgba(255,50,20,'+((1-fp)*0.7)+')');
    grad.addColorStop(1, 'rgba(100,15,10,0)');
    c.fillStyle = grad;
    c.beginPath(); c.arc(x,y,cr,0,Math.PI*2); c.fill();
  }
  if(p > 0.05 && p < 0.75){
    const wp = (p-0.05)/0.7;
    const wr = s*0.25 + wp*s*1.85;
    const wa = 1-wp;
    c.strokeStyle = 'rgba(255,200,100,'+(wa*0.75)+')';
    c.lineWidth = 8*(1-wp)+1;
    c.beginPath(); c.arc(x,y,wr,0,Math.PI*2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,'+wa+')';
    c.lineWidth = 3*(1-wp)+0.5;
    c.beginPath(); c.arc(x,y,wr*0.82,0,Math.PI*2); c.stroke();
    c.strokeStyle = 'rgba(255,80,40,'+(wa*0.5)+')';
    c.lineWidth = 2*(1-wp);
    c.beginPath(); c.arc(x,y,wr*1.15,0,Math.PI*2); c.stroke();
  }
  const shardCount = 14;
  for(let i = 0; i < shardCount; i++){
    const a = i*Math.PI*2/shardCount + (i%3)*0.15;
    const speed = 0.5 + (i%4)*0.15;
    const d = p*s*2.0*speed;
    const px = x + Math.cos(a)*d;
    const py = y + Math.sin(a)*d + p*p*s*0.6;
    const sz = Math.max(1, s*0.13*(1-p));
    const alpha = Math.max(0, 1-p*1.5);
    if(alpha <= 0) continue;
    let col;
    if(i % 3 === 0) col = 'rgba(255,230,100,'+alpha+')';
    else if(i % 3 === 1) col = 'rgba(255,150,40,'+alpha+')';
    else col = 'rgba(255,60,30,'+alpha+')';
    c.fillStyle = col;
    c.save();
    c.translate(px,py);
    c.rotate(p*(i%2?1:-1)*4);
    c.fillRect(-sz/2,-sz/2,sz,sz);
    c.restore();
  }
  if(p > 0.25){
    const sp = (p-0.25)/0.75;
    for(let i = 0; i < 5; i++){
      const a = i*Math.PI*2/5 + p*0.8;
      const d = sp*s*1.0*(0.6+i*0.08);
      const px = x + Math.cos(a)*d;
      const py = y + Math.sin(a)*d - sp*s*0.3;
      const sr = s*0.3*(1-sp*0.2);
      const alpha = (1-sp)*0.45;
      const g2 = c.createRadialGradient(px,py,0,px,py,sr);
      g2.addColorStop(0, 'rgba(70,55,50,'+alpha+')');
      g2.addColorStop(0.6, 'rgba(40,30,30,'+(alpha*0.5)+')');
      g2.addColorStop(1, 'rgba(20,15,15,0)');
      c.fillStyle = g2;
      c.beginPath(); c.arc(px,py,sr,0,Math.PI*2); c.fill();
    }
  }
  c.restore();
}

function drawPortalFx(c,e,p){
  const x = e.x*CELL+CELL/2, y = e.y*CELL+CELL/2, s = CELL;
  const col = COLOR_HEX[e.color] || '#8a7cff';
  const r = s*0.3+p*s*0.6;
  c.strokeStyle = hexToRgba(col,1-p); c.lineWidth = 3*(1-p)+0.5;
  c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.stroke();
}

function drawBottleFx(c,e,p){
  const x = e.x*CELL+CELL/2, y = e.y*CELL+CELL/2, s = CELL;
  const col = COLOR_HEX[e.color] || '#f2ede4';
  // 白闪
  if(p < 0.18){
    c.save(); c.globalAlpha = 1-p/0.18;
    c.fillStyle = '#fff';
    c.beginPath(); c.arc(x,y,s*0.5,0,Math.PI*2); c.fill();
    c.restore();
  }
  // 扩张色环
  const rr = s*0.18 + p*s*0.85;
  c.save();
  c.strokeStyle = hexToRgba(col, 1-p);
  c.lineWidth = 3.2*(1-p)+0.6;
  c.beginPath(); c.arc(x,y,rr,0,Math.PI*2); c.stroke();
  c.restore();
  // 四散的液滴（角度固定，靠 p 推进，不依赖随机数以免每帧抖动）
  c.save();
  c.fillStyle = col;
  for(let i=0;i<8;i++){
    const a = i*Math.PI/4 + 0.3;
    const d = s*(0.18 + p*0.62);
    const dropR = s*0.055*(1-p*0.75);
    if(dropR <= 0.3) continue;
    c.globalAlpha = 1-p;
    c.beginPath();
    c.arc(x + Math.cos(a)*d, y + Math.sin(a)*d + p*p*s*0.30, dropR, 0, Math.PI*2);
    c.fill();
  }
  c.restore();
}

function drawDyeFx(c,e,p){
  const s = CELL;
  const col = COLOR_HEX[e.color] || '#f2ede4';
  const oldCol = COLOR_HEX[e.from] || COLOR_HEX.white;
  const t = Math.max(0, Math.min(1, p));

  /* 箱子的实际绘制矩形（drawBox 的 pad = 0.10s），液体必须贴在这个矩形里，
     否则会显得比箱子宽一圈，像挂了块帘子而不是浇在箱子上 */
  const pad = s*0.10;
  const bx = e.x*s + pad, by = e.y*s + pad;
  const bw = s - pad*2, bh = bw - 2;
  const rad = s*0.10;

  /* 稳定伪随机：同一格永远同一串数 → 同 p 逐字节可复现 */
  const rnd = (i) => {
    const v = Math.sin((e.x*12.9898 + e.y*78.233 + i*37.719) * 43758.5453);
    return v - Math.floor(v);
  };

  /* 整体淡出：72% 开始退（此时液体刚好铺满整箱），94% 退干净 */
  const bodyA = t < 0.72 ? 1 : Math.max(0, 1 - (t-0.72)/0.22);

  /* 液面前沿：0 → 停在箱子顶边起一小滩；1 → 铺满箱子并略微漫过底边。
     覆盖在 t≈0.72 时刚好到满，与淡出起点对齐，避免"没浇满就开始退"。 */
  const raw = t < 0.16 ? (t/0.16) * 0.26 : 0.26 + ((t-0.16)/0.56) * 0.82;
  const front = by + bh * Math.min(1.05, raw);

  /* 波浪：越到后面越平（液体铺开后静下来） */
  const amp = bh * 0.055 * (1 - Math.min(1, t*1.25));
  const SEG = 8;
  const waveY = (i) => {
    if(i <= 0 || i >= SEG) return 0;
    return Math.sin(rnd(i)*6.283 + t*11.0) * amp;
  };

  /* ---- 圆角矩形路径（跟 drawBox 的 rRect 一致） ---- */
  const roundRectPath = (ctx, x0, y0, w0, h0, r0) => {
    ctx.beginPath();
    if(ctx.roundRect) ctx.roundRect(x0, y0, w0, h0, r0);
    else {
      ctx.moveTo(x0+r0, y0);
      ctx.lineTo(x0+w0-r0, y0); ctx.quadraticCurveTo(x0+w0, y0, x0+w0, y0+r0);
      ctx.lineTo(x0+w0, y0+h0-r0); ctx.quadraticCurveTo(x0+w0, y0+h0, x0+w0-r0, y0+h0);
      ctx.lineTo(x0+r0, y0+h0); ctx.quadraticCurveTo(x0, y0+h0, x0, y0+h0-r0);
      ctx.lineTo(x0, y0+r0); ctx.quadraticCurveTo(x0, y0, x0+r0, y0);
      ctx.closePath();
    }
  };

  c.save();

  /* ===== 0. 旧色底：箱子在被染色前本来的样子 =====
     这一步是整个特效"能看懂"的关键 —— 先把旧色的箱子照原样铺回去，
     液体盖上来才有"从旧色变成新色"的对比；否则箱体已经变蓝、液体也是蓝的，
     看上去只是箱子闪了一下。
     ★ 旧色底必须整体淡出结束前就消失，否则液体退干净后会露出白箱（闪一下）。
       所以它的 alpha 跟着 bodyA 一起走，bodyA=0 时旧色也完全没了。 */
  if(bodyA > 0.012){
    c.globalAlpha = bodyA;
    c.fillStyle = shade(oldCol, -0.40);
    roundRectPath(c, bx, by+2, bw, bh, rad); c.fill();

    const gOld = c.createLinearGradient(bx, by, bx, by+bh);
    gOld.addColorStop(0,    shade(oldCol, 0.18));
    gOld.addColorStop(0.55, oldCol);
    gOld.addColorStop(1,    shade(oldCol,-0.12));
    c.fillStyle = gOld;
    roundRectPath(c, bx, by, bw, bh, rad); c.fill();

    /* 高光条 / 描边，跟 drawBox 同款，看起来就是"原来那个箱子" */
    c.fillStyle = 'rgba(255,255,255,0.55)';
    roundRectPath(c, bx+1.5, by+1.5, bw*0.65, 2, 1); c.fill();
    c.strokeStyle = '#0a0806'; c.lineWidth = 2;
    roundRectPath(c, bx, by, bw, bh, rad); c.stroke();
    c.globalAlpha = 1;
  }

  if(bodyA <= 0.012){ c.restore(); return; }

  /* 液体全部画在箱子矩形内 */
  c.save();
  roundRectPath(c, bx, by, bw, bh, rad);
  c.clip();

  /* ===== 1. 下垂细流（先画，一部分会藏在液体本体后面） ===== */
  const st = Math.max(0, (t - 0.08) / 0.58);
  if(st > 0 && st < 1.15){
    c.lineCap = 'round';
    for(let i = 0; i < 3; i++){
      const cx0 = bx + bw * (0.16 + rnd(20+i) * 0.68);
      const grow = Math.min(1, st*1.7);
      const len = bh * (0.10 + rnd(30+i) * 0.20) * grow;
      if(len < 0.8) continue;
      const y0 = front + waveY(1 + (i%SEG));
      const aD = bodyA * Math.max(0, Math.min(1, (1.15-st)*2.2));
      if(aD <= 0.02) continue;
      const w = Math.max(1, bw*0.038 * (1 - st*0.42));
      c.beginPath();
      c.moveTo(cx0, y0 - 1);
      c.quadraticCurveTo(cx0 + bw*0.02*(rnd(40+i)-0.5), y0 + len*0.62, cx0, y0 + len);
      c.strokeStyle = hexToRgba(shade(col,-0.12), 0.90*aD);
      c.lineWidth = w;
      c.stroke();
      if(st > 0.34){
        const br = w*0.60 * Math.max(0, 1 - Math.max(0, st-0.66)/0.42);
        if(br > 0.3){
          c.beginPath();
          c.arc(cx0, y0 + len, br, 0, Math.PI*2);
          c.fillStyle = hexToRgba(shade(col,-0.04), 0.92*aD);
          c.fill();
        }
      }
    }
  }

  /* ===== 2. 液体本体 ===== */
  const traceBody = () => {
    c.beginPath();
    c.moveTo(bx, by - 0.5);
    c.lineTo(bx + bw, by - 0.5);
    c.lineTo(bx + bw, front + waveY(SEG));
    for(let i = SEG - 1; i >= 0; i--){
      const xa = bx + bw*i/SEG, ya = front + waveY(i);
      c.quadraticCurveTo((xa + bx + bw*(i+1)/SEG)/2, ya - amp*0.30, xa, ya);
    }
    c.closePath();
  };
  traceBody();

  /* 顶部厚实偏暗，贴近液面偏亮（薄膜），下半段是新色本体 */
  const g1 = c.createLinearGradient(0, by, 0, Math.max(by + 1, front));
  g1.addColorStop(0,    hexToRgba(shade(col,-0.30), bodyA * 0.98));
  g1.addColorStop(0.55, hexToRgba(shade(col,-0.14), bodyA * 0.965));
  g1.addColorStop(0.92, hexToRgba(shade(col, 0.08), bodyA * 0.95));
  g1.addColorStop(1,    hexToRgba(shade(col, 0.26), bodyA * 0.92));
  c.fillStyle = g1;
  c.fill();

  /* ===== 3. 竖向流痕：液体内几条深浅不同的流动纹 ===== */
  if(front > by + bh*0.10){
    c.save();
    traceBody(); c.clip();
    for(let i = 0; i < 6; i++){
      const cx0 = bx + bw * (0.05 + rnd(50+i) * 0.90);
      const wdt = bw * (0.028 + rnd(60+i) * 0.032);
      const a = (0.10 + rnd(70+i) * 0.16) * bodyA;
      const drift = (rnd(80+i) - 0.5) * bw * 0.10 * t;
      const g3 = c.createLinearGradient(cx0, by, cx0, front);
      g3.addColorStop(0,   hexToRgba(shade(col,-0.38), a*0.55));
      g3.addColorStop(0.7, hexToRgba(shade(col,-0.34), a));
      g3.addColorStop(1,   hexToRgba(shade(col, 0.10), 0));
      c.fillStyle = g3;
      const xTop = cx0, xBot = cx0 + drift*1.6;
      c.beginPath();
      c.moveTo(xTop, by - 0.5);
      c.quadraticCurveTo((xTop+xBot)/2, (by+front)/2, xBot, front + bh*0.04);
      c.lineTo(xBot + wdt, front + bh*0.04);
      c.quadraticCurveTo((xTop+xBot)/2 + wdt, (by+front)/2, xTop + wdt, by - 0.5);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  /* ===== 4. 液面前沿：亮边 + 下面一条极细暗边（做出厚度） ===== */
  if(t < 0.94 && front > by + 1){
    const traceFront = (dy) => {
      c.beginPath();
      c.moveTo(bx, front + waveY(0) + dy);
      for(let i = 1; i <= SEG; i++){
        const xa = bx + bw*(i-1)/SEG, xb2 = bx + bw*i/SEG;
        const ya = front + waveY(i-1) + dy, yb = front + waveY(i) + dy;
        c.quadraticCurveTo((xa+xb2)/2, (ya+yb)/2 - amp*0.30, xb2, yb);
      }
    };
    traceFront(0);
    c.strokeStyle = hexToRgba(shade(col, 0.72), 0.96 * Math.min(1, (1-t)*3.0) * bodyA);
    c.lineWidth = Math.max(0.8, bh*0.020 * (1 - t*0.35));
    c.lineCap = 'round';
    c.stroke();

    traceFront(Math.max(1, bh*0.018));
    c.strokeStyle = hexToRgba(shade(col, -0.46), 0.62 * bodyA);
    c.lineWidth = Math.max(0.8, bh*0.014);
    c.stroke();
  }

  /* ===== 5. 湿高光：贴着液面的一小段渐变反光 ===== */
  const ha = Math.min(1, t/0.10) * Math.min(1, (1-t)*2.6) * 0.85;
  if(ha > 0.01 && front > by + bh*0.16){
    const bandH = Math.min(bh*0.13, front - by);
    if(bandH > 1){
      const g2 = c.createLinearGradient(0, front - bandH, 0, front);
      g2.addColorStop(0,    hexToRgba(shade(col, 0.55), 0));
      g2.addColorStop(0.72, hexToRgba(shade(col, 0.50), 0.32*ha*bodyA));
      g2.addColorStop(1,    hexToRgba(shade(col, 0.70), 0.56*ha*bodyA));
      c.fillStyle = g2;
      c.fillRect(bx, front - bandH, bw, bandH);
    }
  }

  c.restore();  /* end clip */

  /* ===== 6. 溅在箱子外的一点点飞沫（很快消失，增加"液体"感） ===== */
  const sp = Math.max(0, 1 - Math.abs(t - 0.30)/0.26);
  if(sp > 0.02){
    for(let i = 0; i < 4; i++){
      const ang = rnd(100+i) * Math.PI*2;
      const rr = bw * (0.50 + rnd(110+i)*0.18) * (0.72 + 0.45*sp);
      const dx = bx + bw*0.5 + Math.cos(ang)*rr;
      const dy = by + bh*0.14 + Math.sin(ang)*rr*0.55;
      const br = Math.max(0.6, bw*0.015 * (0.6 + rnd(120+i)*0.7) * sp);
      c.beginPath();
      c.arc(dx, dy, br, 0, Math.PI*2);
      c.fillStyle = hexToRgba(shade(col, 0.12), 0.50*sp);
      c.fill();
    }
  }

  c.restore();
}

function drawPaintBottle(c, x, y, s, color, t){
  const col = COLOR_HEX[color] || '#f2ede4';
  const cx = x + s*0.5;
  const bob = Math.sin((t||0)*2.2 + x*0.4 + y*0.3) * s*0.012;
  const cy = y + s*0.5 + bob;
  const bw = s*0.34;              // 瓶身宽
  const bh = s*0.36;              // 瓶身高
  const nw = s*0.14;              // 瓶颈宽
  const nh = s*0.13;              // 瓶颈高
  const r  = bw*0.30;             // 瓶身圆角
  const bodyTop = cy - bh*0.5 + nh*0.55;
  const bodyY = bodyTop;
  const neckY = bodyY - nh;

  // 地面投影
  c.save();
  c.globalAlpha = 0.35;
  c.fillStyle = '#000';
  c.beginPath();
  c.ellipse(cx, y + s*0.86, bw*0.52, s*0.07, 0, 0, Math.PI*2);
  c.fill();
  c.restore();

  // 外发光（颜料在发亮）
  const glow = c.createRadialGradient(cx, cy, bw*0.2, cx, cy, bw*1.5);
  glow.addColorStop(0, hexToRgba(col, 0.35));
  glow.addColorStop(0.6, hexToRgba(col, 0.12));
  glow.addColorStop(1, hexToRgba(col, 0));
  c.fillStyle = glow;
  c.beginPath(); c.arc(cx, cy, bw*1.5, 0, Math.PI*2); c.fill();

  // 瓶身玻璃外轮廓（先铺一层浅色玻璃底）
  c.save();
  rRect(c, cx-bw*0.5, bodyY, bw, bh, r);
  const glass = c.createLinearGradient(cx-bw*0.5, bodyY, cx+bw*0.5, bodyY+bh);
  glass.addColorStop(0, 'rgba(255,255,255,0.55)');
  glass.addColorStop(0.45, 'rgba(235,240,245,0.30)');
  glass.addColorStop(1, 'rgba(200,210,220,0.42)');
  c.fillStyle = glass;
  c.fill();
  c.restore();

  // 瓶内颜料（从瓶底往上装到 78%，液面轻微晃动）
  const liquidH = bh*0.78;
  const liquidY = bodyY + bh - liquidH;
  c.save();
  rRect(c, cx-bw*0.5, bodyY, bw, bh, r);
  c.clip();
  const lg = c.createLinearGradient(cx, liquidY, cx, bodyY+bh);
  lg.addColorStop(0, shade(col, 0.30));
  lg.addColorStop(0.5, col);
  lg.addColorStop(1, shade(col, -0.30));
  c.fillStyle = lg;
  const wave = Math.sin((t||0)*3.1 + x*0.5) * bh*0.035;
  c.beginPath();
  c.moveTo(cx-bw*0.5, bodyY+bh);
  c.lineTo(cx-bw*0.5, liquidY + wave);
  c.quadraticCurveTo(cx, liquidY - wave*1.6, cx+bw*0.5, liquidY + wave);
  c.lineTo(cx+bw*0.5, bodyY+bh);
  c.closePath();
  c.fill();
  // 液面高光
  c.strokeStyle = 'rgba(255,255,255,0.75)';
  c.lineWidth = Math.max(1, s*0.016);
  c.beginPath();
  c.moveTo(cx-bw*0.44, liquidY + wave*0.9);
  c.quadraticCurveTo(cx, liquidY - wave*1.4, cx+bw*0.44, liquidY + wave*0.9);
  c.stroke();
  // 玻璃上的竖向高光
  c.fillStyle = 'rgba(255,255,255,0.55)';
  rRect(c, cx-bw*0.34, bodyY+bh*0.12, bw*0.13, bh*0.62, bw*0.065);
  c.fill();
  c.restore();

  // 瓶颈 + 瓶口
  c.fillStyle = 'rgba(240,244,248,0.55)';
  rRect(c, cx-nw*0.5, neckY, nw, nh+bh*0.06, nw*0.30);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = Math.max(1, s*0.014);
  rRect(c, cx-nw*0.5, neckY, nw, nh+bh*0.06, nw*0.30);
  c.stroke();
  // 瓶颈里也装一点颜料
  c.fillStyle = col;
  c.globalAlpha = 0.85;
  rRect(c, cx-nw*0.5+s*0.014, neckY+bh*0.03, nw-s*0.028, nh*0.55, nw*0.2);
  c.fill();
  c.globalAlpha = 1;
  // 瓶塞
  c.fillStyle = '#c8a06a';
  rRect(c, cx-nw*0.62, neckY-nh*0.30, nw*1.24, nh*0.34, nw*0.20);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.lineWidth = Math.max(1, s*0.012);
  rRect(c, cx-nw*0.62, neckY-nh*0.30, nw*1.24, nh*0.34, nw*0.20);
  c.stroke();

  // 瓶身描边
  c.strokeStyle = 'rgba(0,0,0,0.72)';
  c.lineWidth = Math.max(1.5, s*0.022);
  rRect(c, cx-bw*0.5, bodyY, bw, bh, r);
  c.stroke();

  // 标签（腰带）——让"这是一瓶颜料"更明确
  c.save();
  rRect(c, cx-bw*0.5, bodyY, bw, bh, r);
  c.clip();
  c.fillStyle = 'rgba(252,248,240,0.88)';
  c.fillRect(cx-bw*0.5, bodyY+bh*0.44, bw, bh*0.20);
  c.fillStyle = 'rgba(0,0,0,0.55)';
  c.fillRect(cx-bw*0.5, bodyY+bh*0.44, bw, Math.max(1, s*0.008));
  c.fillRect(cx-bw*0.5, bodyY+bh*0.64, bw, Math.max(1, s*0.008));
  // 标签上的小色点
  c.fillStyle = col;
  c.beginPath(); c.arc(cx, bodyY+bh*0.54, bw*0.11, 0, Math.PI*2); c.fill();
  c.restore();
  // 玻璃底部反光
  c.fillStyle = 'rgba(255,255,255,0.35)';
  rRect(c, cx-bw*0.22, bodyY+bh*0.82, bw*0.44, bh*0.08, bh*0.04);
  c.fill();
}

function shadeColor(hex, amt){
  if(!hex || hex[0] !== '#') return hex;
  var h = hex.length === 4 ? '#'+hex[1]+hex[1]+hex[2]+hex[2]+hex[3]+hex[3] : hex;
  var r = parseInt(h.slice(1,3),16), g = parseInt(h.slice(3,5),16), b = parseInt(h.slice(5,7),16);
  if(amt > 0){ r = Math.min(255, r+(255-r)*amt); g = Math.min(255, g+(255-g)*amt); b = Math.min(255, b+(255-b)*amt); }
  else { r = Math.max(0, r*(1+amt)); g = Math.max(0, g*(1+amt)); b = Math.max(0, b*(1+amt)); }
  function toH(v){ v=Math.floor(v); return v<16?'0'+v.toString(16):v.toString(16); }
  return '#'+toH(r)+toH(g)+toH(b);
}

function rRect2(c,x,y,w,h,r){
  if(r>w/2) r=w/2; if(r>h/2) r=h/2;
  c.beginPath();
  c.moveTo(x+r,y); c.lineTo(x+w-r,y); c.quadraticCurveTo(x+w,y,x+w,y+r);
  c.lineTo(x+w,y+h-r); c.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
  c.lineTo(x+r,y+h); c.quadraticCurveTo(x,y+h,x,y+h-r);
  c.lineTo(x,y+r); c.quadraticCurveTo(x,y,x+r,y);
  c.closePath();
}

function drawBlackHead(c, x, y, s){
  // 高难模式下地板是暗紫色，纯黑蛇头容易糊进背景：改用紫黑本体 + 冷紫描边，
  // 仍然是"黑蛇"的识别，但在暗底上能读出来。
  var hd = (typeof PAL !== 'undefined' && PAL.hard);
  var col = hd ? '#241a2e' : '#1a1a1a';
  var pad = s * 0.10, bw = s - pad * 2, bh = bw - 2, bx = x + pad, by = y + pad, r = s * 0.10;
  c.save(); c.globalAlpha = 0.5; c.fillStyle = '#000';
  rRect2(c, bx + 2, by + 4, bw, bh, r); c.fill(); c.restore();
  c.fillStyle = shadeColor(col, -0.4);
  rRect2(c, bx, by + 2, bw, bh, r); c.fill();
  var grad = c.createLinearGradient(bx, by, bx, by + bh);
  grad.addColorStop(0, shadeColor(col, 0.22));
  grad.addColorStop(0.55, col);
  grad.addColorStop(1, shadeColor(col, -0.10));
  c.fillStyle = grad;
  rRect2(c, bx, by, bw, bh, r); c.fill();
  c.fillStyle = hd ? 'rgba(206,182,235,0.30)' : 'rgba(255,255,255,0.25)';
  rRect2(c, bx + 1.5, by + 1.5, bw * 0.65, 2, 1); c.fill();
  c.strokeStyle = hd ? 'rgba(158,118,200,0.75)' : '#0a0806'; c.lineWidth = 2;
  rRect2(c, bx, by, bw, bh, r); c.stroke();
}

function drawOneShadow(c, sh, room){
  if(!sh || sh.dead || !sh.head) return;
  var shStartIdx = sh.path.length - 1 - sh.bodyColors.length;
  var shCm = new Map();
  for(var k = Math.max(0, shStartIdx); k < sh.path.length; k++){
    var pp = sh.path[k];
    if(pp.roomId !== room.id) continue;
    var _t = room.terrain[pp.y] && room.terrain[pp.y][pp.x];
    if(_t && _t.t === 'crumble' && _t.n <= 0) continue;
    shCm.set(pp.x + ',' + pp.y, k);
  }

  var isShadowNb = function(a, b){
    if(!shCm.has(a) || !shCm.has(b)) return false;
    return Math.abs(shCm.get(a) - shCm.get(b)) === 1;
  };
  if(shCm.size > 0){
    c.save();
    var _shHd = (typeof PAL !== 'undefined' && PAL.hard);
    c.strokeStyle = _shHd ? '#6ea8ff' : '#3388ff';
    c.lineWidth = 3;
    c.lineCap = 'butt';
    c.lineJoin = 'round';
    c.shadowBlur = 8;
    c.shadowColor = _shHd ? 'rgba(110,168,255,0.85)' : 'rgba(51,136,255,0.7)';
    c.beginPath();
    shCm.forEach(function(v, key){
      var parts = key.split(',');
      var cx2 = parseInt(parts[0]), cy2 = parseInt(parts[1]);
      var lx = cx2*CELL, ly = cy2*CELL;
      var rx = lx + CELL, by = ly + CELL;
      if(!isShadowNb(key, cx2 + ',' + (cy2-1))){ c.moveTo(lx, ly); c.lineTo(rx, ly); }
      if(!isShadowNb(key, cx2 + ',' + (cy2+1))){ c.moveTo(lx, by); c.lineTo(rx, by); }
      if(!isShadowNb(key, (cx2-1) + ',' + cy2)){ c.moveTo(lx, ly); c.lineTo(lx, by); }
      if(!isShadowNb(key, (cx2+1) + ',' + cy2)){ c.moveTo(rx, ly); c.lineTo(rx, by); }
    });
    c.stroke();
    c.restore();
  }

  for(var k2 = sh.bodyColors.length; k2 >= 1; k2--){
    var idx = sh.path.length - 1 - k2;
    if(idx < 0) continue;
    var pp2 = sh.path[idx];
    if(pp2.roomId !== room.id) continue;
    var _t2 = room.terrain[pp2.y] && room.terrain[pp2.y][pp2.x];
    if(_t2 && _t2.t === 'crumble' && _t2.n <= 0) continue;
    if(_t2 && _t2.t === 'beat' && !_t2.state) continue;
    drawBox(c, pp2.x * CELL, pp2.y * CELL, CELL, sh.bodyColors[k2-1]);
  }
  if(sh.head.roomId === room.id){
    drawBlackHead(c, sh.head.x * CELL, sh.head.y * CELL, CELL);
  }
}


/* ===== 适配层：一个房间的完整绘制（源自本体 drawRoomScene_base） =====
 * 与本体唯一的不同：不吃全局 G，改为吃已经算好的 room 数据
 *   room.terrain[y][x] / room.objects[y][x] / room.pass[y][x]
 * 顺序、绘制函数、颜色全部与本体一致。 */
function drawScene(c, room, head, pathArr, bodyColors, facing, now, s, opt){
  opt = opt || {};
  CELL = s;                       /* 让抽取来的绘制函数按当前格宽工作 */
  const doorAnim = opt.doorAnim || {};
  const plen = 1 + (bodyColors ? bodyColors.length : 0);
  const hasEnt = (x, y) => !!(room.objects[y] && room.objects[y][x]);

  const wallSet = new Set();
  for(let y = 0; y < room.h; y++){
    for(let x = 0; x < room.w; x++){
      const t = room.terrain[y][x];
      const b = (x === 0 || y === 0 || x === room.w-1 || y === room.h-1);
      const p = b && room.pass && room.pass[y][x];
      if((t && t.t === 'wall') || (b && !p)) wallSet.add(x+','+y);
    }
  }

  /* 第一遍：地板 / 目标 / 门 / 裂纹砖 */
  for(let y = 0; y < room.h; y++){
    for(let x = 0; x < room.w; x++){
      const px = x*s, py = y*s;
      const b = (x === 0 || y === 0 || x === room.w-1 || y === room.h-1);
      const p = b && room.pass && room.pass[y][x];
      const t = room.terrain[y][x];
      if(b && !p){
        if(hasEnt(x,y)) drawFloor(c,px,py,s,x,y,wallSet);
      }
      else if(p) drawFloor(c,px,py,s,x,y,wallSet);
      else if(!t) drawFloor(c,px,py,s,x,y,wallSet);
      else if(t.t === 'wall'){ /* 第二遍画 */ }
      else if(t.t === 'target') drawTarget(c,px,py,s,t.color);
      else if(t.t === 'door'){
        /* 门开合：优先用外部缓动值（能看出"刷"地打开），否则按长度直接判定 */
        const dk = room.id + ',' + x + ',' + y;
        const open = (doorAnim[dk] != null) ? doorAnim[dk] : ((plen === t.n) ? 1 : 0);
        drawDoor(c,px,py,s,t.n,open);
      }
      else if(t.t === 'crumble'){
        if(t.n <= 0) drawPit(c,px,py,s);
        else drawCrumbleBricks(c,px,py,s);
      }
      else drawFloor(c,px,py,s,x,y,wallSet);
    }
  }

  /* 第二遍：墙 */
  for(let y = 0; y < room.h; y++){
    for(let x = 0; x < room.w; x++){
      const b = (x === 0 || y === 0 || x === room.w-1 || y === room.h-1);
      const p = b && room.pass && room.pass[y][x];
      const t = room.terrain[y][x];
      let should = (b && !p) || (t && t.t === 'wall');
      if(should && b && !p && hasEnt(x,y)) should = false;
      if(should) drawWall(c,x*s,y*s,s,wallSet,x,y);
    }
  }

  /* 第三遍：物件 */
  for(let y = 0; y < room.h; y++){
    for(let x = 0; x < room.w; x++){
      const o = room.objects[y][x]; if(!o) continue;
      const px = x*s, py = y*s;
      if(o.o === 'bean') drawBean(c,px,py,s,o.color,now);
      else if(o.o === 'box' || o.o === 'timebox') drawBox(c,px,py,s,o.color);
      else if(o.o === 'bomb') drawBomb(c,px,py,s,now);
      else if(o.o === 'portal'){
        drawPortal(c,px,py,s,o.color,now);
        if(o.coveredBox){
          if(o.coveredBox.o === 'timebox') drawBox(c,px,py,s,o.coveredBox.color);
          else drawBox(c,px,py,s,o.coveredBox.color);
        }
      }
      else if(o.o === 'worldbox') drawWorldBoxGame(c,px,py,s,o,room,opt.lv,now);
      else if(o.o === 'paintbottle') drawPaintBottle(c,px,py,s,o.color,now);
    }
  }

  /* 影子蛇 */
  const shadows = opt.shadows || [];
  for(let i = 0; i < shadows.length; i++) drawOneShadow(c, shadows[i], room);

  /* 蛇身连线（本体同款红框） */
  const startIdx = pathArr.length - 1 - bodyColors.length;
  const cm = new Map();
  for(let k = Math.max(0, startIdx); k < pathArr.length; k++){
    const pp = pathArr[k];
    if(pp.roomId !== room.id) continue;
    const _t = room.terrain[pp.y] && room.terrain[pp.y][pp.x];
    if(_t && _t.t === 'crumble' && _t.n <= 0) continue;
    cm.set(pp.x+','+pp.y, k);
  }
  const isNb = (a,b) => { if(!cm.has(a) || !cm.has(b)) return false; return Math.abs(cm.get(a)-cm.get(b)) === 1; };
  if(cm.size > 0){
    c.save();
    c.strokeStyle = '#ff3344'; c.lineWidth = 3;
    c.lineCap = 'butt'; c.lineJoin = 'round';
    c.shadowBlur = 8; c.shadowColor = 'rgba(255,51,68,0.7)';
    c.beginPath();
    cm.forEach(function(v, key){
      const parts = key.split(',');
      const cx2 = parseInt(parts[0],10), cy2 = parseInt(parts[1],10);
      const lx = cx2*s, ly = cy2*s, rx = lx+s, by = ly+s;
      if(!isNb(key, cx2+','+(cy2-1))){ c.moveTo(lx,ly); c.lineTo(rx,ly); }
      if(!isNb(key, cx2+','+(cy2+1))){ c.moveTo(lx,by); c.lineTo(rx,by); }
      if(!isNb(key, (cx2-1)+','+cy2)){ c.moveTo(lx,ly); c.lineTo(lx,by); }
      if(!isNb(key, (cx2+1)+','+cy2)){ c.moveTo(rx,ly); c.lineTo(rx,by); }
    });
    c.stroke(); c.restore();
  }

  /* 蛇身 */
  for(let k = bodyColors.length; k >= 1; k--){
    const idx = pathArr.length - 1 - k;
    if(idx < 0) continue;
    const pp = pathArr[idx];
    if(pp.roomId !== room.id) continue;
    const _t = room.terrain[pp.y] && room.terrain[pp.y][pp.x];
    if(_t && _t.t === 'crumble' && _t.n <= 0) continue;
    drawBox(c,pp.x*s,pp.y*s,s,bodyColors[k-1]);
  }

  /* 头 */
  if(head && head.roomId === room.id){
    drawBox(c,head.x*s,head.y*s,s,'white',{eyes:true, facing:facing});
  }

  /* 裂纹砖数字 */
  for(let y = 0; y < room.h; y++){
    for(let x = 0; x < room.w; x++){
      const t2 = room.terrain[y][x];
      if(t2 && t2.t === 'crumble' && t2.n > 0) drawCrumbleNumber(c,x*s,y*s,s,t2.n);
    }
  }

  /* 特效（本体 drawEffects 同款，画在最上层） */
  const fx = opt.effects || [];
  for(let i = 0; i < fx.length; i++){
    const e = fx[i];
    if(!e || e.roomId !== room.id) continue;
    drawFx(c, e, e.p);
  }
}

/* 特效分发（对应本体 drawEffects 的 switch） */
function drawFx(c, e, p){
  p = Math.max(0, Math.min(1, p == null ? 1 : p));
  if(e.kind === 'crumble') drawCrumbleFx(c, e, p);
  else if(e.kind === 'fall') drawFallFx(c, e, p);
  else if(e.kind === 'explode') drawExplodeFx(c, e, p);
  else if(e.kind === 'portalFx') drawPortalFx(c, e, p);
  else if(e.kind === 'bottleFx') drawBottleFx(c, e, p);
  else if(e.kind === 'dyeFx') drawDyeFx(c, e, p);
}


window.__RK = { drawScene: drawScene, drawFx: drawFx, drawBox: drawBox };

})();