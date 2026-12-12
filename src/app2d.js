/* ======================= 存储 v2：每个户型独立工作槽 + 多命名方案 ======================= */
function freshWork(p){
  const rooms = {}; p.rooms.forEach(r => rooms[r.id] = {name:r.name, mat:r.mat});
  return {furniture:p.defaults.map(f => F(f.t, f.n, f.x, f.y, f.w, f.d, f.r || 0, f.c)), rooms, demolished:[], measures:[], notes:[], open:{}, extras:[]};
}
function fixWork(s, p){
  const d = freshWork(p);
  for(const [id,room] of Object.entries(d.rooms)){
    const saved=s.rooms?.[id];
    if(typeof saved?.name==='string')room.name=saved.name;
    if(Object.hasOwn(MATS,saved?.mat))room.mat=saved.mat;
    if(Object.hasOwn(FINISHES,saved?.ceiling))room.ceiling=saved.ceiling;
    const polygon=p.rooms.find(r=>r.id===id).poly;
    const walls=Object.entries(saved?.walls||{}).filter(([edge,key])=>/^\d+$/.test(edge)&&polygon[edge]&&Object.hasOwn(FINISHES,key)&&key!=='paint');
    if(walls.length)room.walls=Object.fromEntries(walls);
    const ceiling=saved?.ceilingForm;
    if(ceiling&&Number.isFinite(ceiling.drop)&&ceiling.drop>=80&&ceiling.drop<=600&&Number.isFinite(ceiling.width)&&ceiling.width>=100&&ceiling.width<=1200)
      room.ceilingForm={drop:ceiling.drop,width:ceiling.width,light:ceiling.light===true};
  }
  s.rooms=d.rooms;
  s.services=(Array.isArray(s.services)?s.services:[]).slice(0,1000).filter(point=>{
    if(!point||!['socket','switch','network','water','drain'].includes(point.kind))return false;
    const room=p.rooms.find(r=>r.id===point.room);
    if(!room||!Number.isInteger(point.edge)||!room.poly[point.edge]||!Number.isFinite(point.along)||point.along<0)return false;
    const length=wallFrame([...room.poly[point.edge],...room.poly[(point.edge+1)%room.poly.length]]).len;
    return point.along<=length+.01&&Number.isFinite(point.height)&&point.height>=0&&point.height<=2800;
  }).map(point=>({...point,id:typeof point.id==='string'?point.id.slice(0,80):uid(),note:String(point.note||'').slice(0,100)}));
  s.demolished = [...new Set((Array.isArray(s.demolished)?s.demolished:[]).filter(id=>/^w\d+$/.test(id)&&p.walls[+id.slice(1)]))]; s.measures = s.measures || []; s.open = s.open || {};
  s.notes = (Array.isArray(s.notes) ? s.notes : []).filter(n => n && typeof n.text === 'string' && isFinite(n.x) && isFinite(n.y))
    .map(n => ({id:typeof n.id === 'string' ? n.id : uid(), x:+n.x, y:+n.y, text:n.text.slice(0, 120), color:NOTE_COLORS[n.color] ? n.color : 'accent', size:[0.8, 1, 1.4].includes(n.size) ? n.size : 1}));
  s.extras = (Array.isArray(s.extras) ? s.extras : []).filter(e => e && typeof e.name === 'string' && e.name.trim() && isFinite(e.price) && e.price >= 0)
    .map(e => ({
      id: typeof e.id === 'string' && e.id ? e.id : uid(),
      name: e.name.trim().slice(0, 40),
      mode: ['fixed','netArea','paintArea','demLen'].includes(e.mode) ? e.mode : 'fixed',
      qty: isFinite(e.qty) && e.qty >= 0 ? +e.qty : 1,
      unit: typeof e.unit === 'string' && e.unit.trim() ? e.unit.trim().slice(0, 10) : '项',
      price: +e.price
    }));
  s.furniture = sanitizeFurn(s.furniture, p);
  return s;
}
// 修复存档 / 导入数据：丢弃缺字段的条目；坐标异常或落在画布范围外的家具移回最大房间中央
// （旧版本拖出墙外、推离墙体时可能把家具推到看不见的地方，表现为「家具消失」）
let rescued = 0;
function sanitizeFurn(list, p){
  const b = p.bounds, num = v => typeof v === 'number' && isFinite(v);
  const home = p.rooms.filter(r => r.counted !== false).map(r => {
    const xs = r.poly.map(q => q[0]), ys = r.poly.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return {x:(x0+x1)/2, y:(y0+y1)/2, a:(x1-x0)*(y1-y0)};
  }).sort((a, c) => c.a - a.a)[0];
  return (Array.isArray(list) ? list : []).filter(f => f && typeof f === 'object' && num(f.cx) && num(f.cy) && f.w > 0 && f.d > 0).map(f => {
    f.id = typeof f.id === 'string' && f.id ? f.id : uid();
    f.type = typeof f.type === 'string' ? f.type : 'custom'; f.name = typeof f.name === 'string' ? f.name : '家具';
    f.rot = num(f.rot) ? f.rot : 0; f.color = typeof f.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(f.color) ? f.color : typeColor(f.type);
    if (home && (f.cx < b.x || f.cx > b.x + b.w || f.cy < b.y || f.cy > b.y + b.h)){ f.cx = Math.round(home.x); f.cy = Math.round(home.y); rescued++; }
    return f;
  });
}
const STORE = 'huxing-design-v2';
function loadStore(){
  try { const s = JSON.parse(localStorage.getItem(STORE)); if (s && s.v === 2) return s; } catch(e) {}
  const st = {v:2, planId:PLANS[0].id, work:{}, designs:[]};
  try {   // 迁移旧版（v1）数据到第一套户型
    const old = JSON.parse(localStorage.getItem('huxing-design-v1'));
    if (old && Array.isArray(old.furniture)) st.work[PLANS[0].id] = fixWork(old, PLANS[0]);
  } catch(e) {}
  return st;
}
let store = loadStore();
store.projects ||= {};
for(const [id,d] of Object.entries(store.drafts||{})){
  try{ PLANS.push(makeDraftPlan(d,id)); }catch(e){ console.warn(id,e); }
}
for(const [id,project] of Object.entries(store.projects)){
  const template=project.templateId && PLANS.find(p=>p.id===project.templateId);
  if(template && !PLANS.some(p=>p.id===id)) PLANS.push({...structuredClone(template),id,templateId:template.id});
}

/* ======================= 主题（2D 画布调色板；外壳颜色见 CSS 变量） ======================= */
const PAL_LIGHT = {
  paper:'#f5f2ea', grid1:'#e6dfd2', grid2:'#d6ccba',
  wallB:'#26241f', wallE:'#8f897d', wallN:'#a7a195', wallLow:'#e9e3d8', wallLowLine:'#8f897d',
  sill:'#e2dacb', sillLine:'#b9b0a0', winFill:'#f7fbfd', winLine:'#4f7394',
  ink:'#3d3a34', text:'#4a443c', dim:'#7d7160', label:'#2b2824', labelSub:'#7d7366', halo:'#fbf9f4',
  demFill:'rgba(198,91,58,.12)', leaf:'#fff',
};
const PAL_DARK = {
  paper:'#121110', grid1:'#1f1c18', grid2:'#2b2722',
  wallB:'#e8e0d0', wallE:'#59534a', wallN:'#6d665b', wallLow:'#3d382f', wallLowLine:'#8f897d',
  sill:'#3d382f', sillLine:'#7a7264', winFill:'#2a3138', winLine:'#5b7d96',
  ink:'#cfc6b6', text:'#d8d0c0', dim:'#9b9183', label:'#efe8dc', labelSub:'#9b9183', halo:'#121110',
  demFill:'rgba(198,91,58,.2)', leaf:'#3a352d',
};
let PAL = PAL_LIGHT;

const PX_MM = 25.4 / 96;                       // 1 CSS px = 0.2646 mm
const COARSE = matchMedia('(pointer:coarse)').matches;   // iPad / 手机等触屏为主的设备
const TAP = COARSE ? 9 : 4;                    // 手指按下后移动超过该像素才算拖动
const narrow = () => matchMedia('(max-width:1100px)').matches;
const $ = s => document.querySelector(s);
const ico = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const svg = $('#plan');


/* ======================= 状态 / 历史 / 存储 ======================= */
PLAN = PLANS.find(p => p.id === store.planId) || PLANS[0];
applyPlanData();
let state = store.work[PLAN.id] || (store.work[PLAN.id] = freshWork(PLAN));
state.open = state.open || {};   // 旧版本存档补默认字段
const ui = {tool:'select', sel:null, mA:null, mCur:null, guides:null, marq:null, ptr:null, tab:'overview',
  layers:{dims:true, labels:true, furn:true, notes:true, grid:false, bearing:false, wallSnap:true, guides:true, clear:true, collide:true}, grid:10};
// 图层与编辑辅助设置跨会话记住
const UI_KEY = 'huxing-ui';
try { const u = JSON.parse(localStorage.getItem(UI_KEY)) || {};
  Object.keys(ui.layers).forEach(k => { if (typeof u.layers?.[k] === 'boolean') ui.layers[k] = u.layers[k]; });
  if ([1, 10, 50, 100].includes(u.grid)) ui.grid = u.grid;
  if (['overview', 'list', 'quote'].includes(u.tab)) ui.tab = u.tab;
} catch(e) {}
const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify({layers:ui.layers, grid:ui.grid, tab:ui.tab})); } catch(e) {} };
let view = {x0:0, y0:0, s:.06};
const undoStack = [], redoStack = [];

// 自动保存：存储空间不足时先清掉历史快照再试；仍失败则明确提示（以前静默失败，刷新后布置会「消失」）
let saveErr = false, savedAt = 0;
function save(){
  store.work[PLAN.id]=state;
  const project = projectInfo(PLAN.id);
  project.updated = Date.now();
  const design = store.designs.find(d => d.id === project.active && d.planId === PLAN.id);
  if (design) design.work = structuredClone(state);
  const json = JSON.stringify(store);
  try { localStorage.setItem(STORE, json); saveErr = false; }
  catch(e){
    try { localStorage.removeItem('huxing-history'); localStorage.setItem(STORE, json); saveErr = false; }
    catch(e2){ if (!saveErr) toast(tr('⚠ 自动保存失败：浏览器存储空间不足，请用「文件 ▸ 导出方案 JSON」备份', '⚠ Autosave failed: browser storage is full — export the plan JSON to keep a copy')); saveErr = true; }
  }
  savedAt = Date.now(); syncSaved();
}
function syncSaved(){
  const el = $('#saved'); if (!el || !savedAt) return;
  el.classList.toggle('err', saveErr);
  el.innerHTML = saveErr ? ico('warn') + tr('未保存', 'Not saved')
    : ico('check') + tr('已自动保存 ', 'Saved ') + new Date(savedAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
}
const snap = () => JSON.stringify(state);
function commit(before){ undoStack.push(before); if (undoStack.length > 150) undoStack.shift(); redoStack.length = 0; save(); snapshot(); window._emitFurnish?.('change', state); }
function mutate(fn){ const b = snap(); fn(); commit(b); renderAll(); }
function undo(){ if (!undoStack.length) return toast(tr('没有可撤销的操作', 'Nothing to undo')); redoStack.push(snap()); state = JSON.parse(undoStack.pop()); validateSel(); save(); renderAll(); window._emitFurnish?.('change', state); }
function redo(){ if (!redoStack.length) return; undoStack.push(snap()); state = JSON.parse(redoStack.pop()); validateSel(); save(); renderAll(); window._emitFurnish?.('change', state); }
function validateSel(){ if (ui.sel?.kind==='furn' && !getF(ui.sel.id)) ui.sel = null; }
const getF = id => state.furniture.find(f => f.id === id);

/* ======================= 几何工具 ======================= */
const area = poly => Math.abs(poly.reduce((a,p,i) => { const q = poly[(i+1)%poly.length]; return a + p[0]*q[1] - q[0]*p[1]; }, 0)) / 2 / 1e6;
const perim = poly => poly.reduce((a,p,i) => { const q = poly[(i+1)%poly.length]; return a + Math.hypot(q[0]-p[0], q[1]-p[1]); }, 0) / 1000;
const bbox = poly => { const xs = poly.map(p=>p[0]), ys = poly.map(p=>p[1]); return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]; };
function aabb(f){ const a = f.rot*Math.PI/180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return {hw:f.w/2*c + f.d/2*s, hh:f.w/2*s + f.d/2*c}; }
const fmt = (n, d=2) => n.toFixed(d);
const norm = a => ((Math.round(a) % 360) + 360) % 360;
const wallLen = w => w.axis ? wallFrame(w.axis).len : Math.max(w[2]-w[0], w[3]-w[1]);
const snapRects = () => WALLS.filter((w,i) => !state.demolished.includes('w'+i)).flatMap(axisSteps).concat(WINS.flatMap(axisSteps));

// 拆除非承重墙后，通过共墙接触面检测已打通的相邻房间连通区
function mergedZones(work = state){
  if (!work.demolished?.length) return [];
  const counted = ROOMS.filter(r => r.counted !== false);
  const parent = Object.fromEntries(counted.map(r => [r.id, r.id]));
  const find = x => parent[x] === x ? x : (parent[x] = find(parent[x]));
  const unite = (a, b) => { const pa = find(a), pb = find(b); if (pa !== pb) parent[pb] = pa; };
  for (const wid of work.demolished){
    const w = WALLS[+wid.slice(1)]; if (!w) continue;
    const adj = counted.filter(r => faceLength(w, [r], w.axis) > 0.1);
    for (let i = 1; i < adj.length; i++) unite(adj[0].id, adj[i].id);
  }
  const groups = new Map();
  for (const r of counted){
    const root = find(r.id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(r);
  }
  return [...groups.values()].filter(g => g.length > 1)
    .map(g => ({rooms: g, ids: g.map(r => r.id), area: g.reduce((s, r) => s + area(r.poly), 0)}));
}

/* ======================= 家具几何：房间归属 / 旋转矩形碰撞 ======================= */
const inPoly = (x, y, poly) => { let c = false;
  for (let i = 0, j = poly.length-1; i < poly.length; j = i++){ const [xi,yi] = poly[i], [xj,yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj-xi)*(y-yi)/(yj-yi) + xi) c = !c; }
  return c; };
const roomAt = (x, y) => ROOMS.find(r => inPoly(x, y, r.poly)) || null;
const wallBox = () => { const xs = WALLS.flatMap(w => [w[0], w[2]]), ys = WALLS.flatMap(w => [w[1], w[3]]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
// 家具中心落在外墙外包盒之外 = 在户型外（通常看不到，清单里标出并可一键移回）
const isOutside = f => { const [x0,y0,x1,y1] = wallBox(); return f.cx < x0 || f.cx > x1 || f.cy < y0 || f.cy > y1; };
function corners(f){
  const a = f.rot*Math.PI/180, c = Math.cos(a), s = Math.sin(a), hw = f.w/2, hd = f.d/2;
  return [[-hw,-hd],[hw,-hd],[hw,hd],[-hw,hd]].map(([x,y]) => [f.cx + x*c - y*s, f.cy + x*s + y*c]);
}
// 分离轴定理判断两个旋转矩形是否重叠；重叠不足 5mm（刚好贴边）不算
function obbOverlap(a, b){
  const A = corners(a), B = corners(b);
  for (const P of [A, B]) for (let i = 0; i < 2; i++){
    const nx = P[i+1][1] - P[i][1], ny = P[i][0] - P[i+1][0], L = Math.hypot(nx, ny) || 1;
    const pa = A.map(p => (p[0]*nx + p[1]*ny)/L), pb = B.map(p => (p[0]*nx + p[1]*ny)/L);
    if (Math.max(...pa) <= Math.min(...pb) + 5 || Math.max(...pb) <= Math.min(...pa) + 5) return false;
  }
  return true;
}
// 不参与碰撞检查：地毯、墙挂 / 吊装、台面上的设备、绿植（枝叶可伸到家具上方）；椅子推进桌下也属正常
const NOCOLLIDE = new Set(['rug','pendant','acwall','wallart','curtain','mirror','tv','stove','ksink','dishwasher','plant']);
const SEATS = new Set(['chair','barstool','officechair','armchair']), TABLES = new Set(['table','roundtable','desk','island']);
function collisions(){
  const L = state.furniture.filter(f => !NOCOLLIDE.has(f.type)), out = [];
  const box = L.map(aabb);
  for (let i = 0; i < L.length; i++) for (let j = i+1; j < L.length; j++){
    const a = L[i], b = L[j];
    if (Math.abs(a.cx-b.cx) >= box[i].hw+box[j].hw || Math.abs(a.cy-b.cy) >= box[i].hh+box[j].hh) continue;   // 外包盒快速排除
    if ((SEATS.has(a.type) && TABLES.has(b.type)) || (SEATS.has(b.type) && TABLES.has(a.type))) continue;
    if (obbOverlap(a, b)) out.push([a.id, b.id]);
  }
  return out;
}
const groupBox = items => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  items.forEach(f => { const {hw, hh} = aabb(f); x0 = Math.min(x0, f.cx-hw); y0 = Math.min(y0, f.cy-hh); x1 = Math.max(x1, f.cx+hw); y1 = Math.max(y1, f.cy+hh); });
  return [x0, y0, x1, y1]; };

/* ======================= 颜色 / 材质图案 ======================= */
function hex2rgb(h){ h = h.replace('#',''); if (h.length===3) h = h.split('').map(c=>c+c).join(''); const n = parseInt(h,16); return [(n>>16)&255,(n>>8)&255,n&255]; }
function shade(h,k){ const f = v => Math.max(0,Math.min(255,Math.round(k>1 ? v+(255-v)*(k-1)*2 : v*k))); return '#'+hex2rgb(h).map(v=>f(v).toString(16).padStart(2,'0')).join(''); }

function buildDefs(){
  const plank = (id,base,line) => `<pattern id="m-${id}" patternUnits="userSpaceOnUse" width="1800" height="360">
      <rect width="1800" height="360" fill="${base}"/>
      <path d="M0 0H1800M0 180H1800M1200 0V180M600 180V360" stroke="${line}" stroke-width="10"/>
      <path d="M100 70Q500 60 900 85T1700 75M200 260Q700 250 1100 275T1750 262" stroke="${line}" stroke-width="5" fill="none" opacity=".45"/></pattern>`;
  const tile = (id,size,base,line) => `<pattern id="m-${id}" patternUnits="userSpaceOnUse" width="${size}" height="${size}">
      <rect width="${size}" height="${size}" fill="${base}"/><path d="M0 0H${size}M0 0V${size}" stroke="${line}" stroke-width="10"/></pattern>`;
  $('#defs').innerHTML =
    plank('wood','#dcc09a','#bf9d70') + plank('walnut','#a57c56','#80593a') +
    tile('tile800',800,'#ece7de','#d3cabb') + tile('tile600',600,'#e2e6e3','#c4cbc6') + tile('antislip',300,'#d6dbd7','#b3bab4') +
    `<pattern id="m-marble" patternUnits="userSpaceOnUse" width="1200" height="1200">
      <rect width="1200" height="1200" fill="#f3f0ea"/><path d="M0 0H1200M0 0V1200" stroke="#dcd5c8" stroke-width="10"/>
      <path d="M-50 300C250 260 380 520 700 470S1100 640 1260 600M200 1200C300 950 520 980 640 820" stroke="#d6cfc2" stroke-width="12" fill="none"/></pattern>
    <pattern id="m-terrazzo" patternUnits="userSpaceOnUse" width="500" height="500">
      <rect width="500" height="500" fill="#e8e1d5"/>
      <circle cx="60" cy="80" r="22" fill="#b9a58c"/><circle cx="310" cy="140" r="16" fill="#8fa3a0"/><circle cx="190" cy="330" r="26" fill="#c9b7a2"/>
      <circle cx="420" cy="400" r="18" fill="#a88f76"/><circle cx="90" cy="440" r="12" fill="#8fa3a0"/><circle cx="440" cy="40" r="10" fill="#b9a58c"/></pattern>
    <pattern id="m-carpet" patternUnits="userSpaceOnUse" width="120" height="120">
      <rect width="120" height="120" fill="#c9c3d3"/><circle cx="30" cy="30" r="8" fill="#bab3c6"/><circle cx="90" cy="90" r="8" fill="#bab3c6"/></pattern>
    <pattern id="clash" patternUnits="userSpaceOnUse" width="120" height="120" patternTransform="rotate(45)">
      <rect width="120" height="120" fill="rgba(214,69,50,.12)"/><path d="M0 0V120" stroke="#d64532" stroke-width="28" opacity=".55"/></pattern>
    <pattern id="grid" patternUnits="userSpaceOnUse" width="1000" height="1000">
      <path d="M500 0V1000M0 500H1000" stroke="${PAL.grid1}" stroke-width="8"/><path d="M0 0V1000M0 0H1000" stroke="${PAL.grid2}" stroke-width="14"/></pattern>`;
}

/* ======================= 家具图例 ======================= */
const ST = () => `stroke="${PAL.ink}" stroke-width="1" vector-effect="non-scaling-stroke"`;
const rc = (x,y,w,h,f,ex='') => `<rect x="${x}" y="${y}" width="${Math.max(0,w)}" height="${Math.max(0,h)}" fill="${f}" ${ST()} ${ex}/>`;
const ec = (cx,cy,rx,ry,f,ex='') => `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(0,rx)}" ry="${Math.max(0,ry)}" fill="${f}" ${ST()} ${ex}/>`;
const ln = (x1,y1,x2,y2,ex='') => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${ST()} ${ex}/>`;
const pa = (d,f='none',ex='') => `<path d="${d}" fill="${f}" ${ST()} ${ex}/>`;
const DASH = 'stroke-dasharray="4 3"';

function furnSVG(t,w,d,c){
  const x = -w/2, y = -d/2, m = Math.min(w,d);
  switch (t){
    case 'bed': {
      let s = rc(x,y,w,d,'#fbf8f2','rx="30"') + rc(x,y,w,Math.min(90,d*.05),shade(c,.62),'rx="20"');
      const ph = Math.min(360,d*.18), py = y+150;
      if (w >= 1300){ const pw = (w-240)/2; s += rc(x+80,py,pw,ph,'#fff','rx="70"') + rc(x+160+pw,py,pw,ph,'#fff','rx="70"'); }
      else s += rc(x+80,py,w-160,ph,'#fff','rx="70"');
      const by = py+ph+110, bh = y+d-15-by;
      s += rc(x+15,by,w-30,bh,c,'rx="40"') + pa(`M${x+15} ${by+300}H${x+w-15}`,'none',DASH);
      s += pa(`M${x+w-15-Math.min(420,w*.3)} ${by}L${x+w-15} ${by}L${x+w-15} ${by+Math.min(420,w*.3)}Z`, shade(c,1.12));
      return s;
    }
    case 'sofa': case 'armchair': {
      const b = d*.24, a = Math.min(200,w*.13), n = t==='armchair' ? 1 : (w>2200 ? 3 : 2), cw = (w-2*a)/n, dk = shade(c,.85);
      let s = rc(x,y,w,d,dk,'rx="60"');
      for (let i=0;i<n;i++) s += rc(x+a+i*cw,y+b,cw,d-b-40,c,'rx="40"');
      return s + rc(x,y,w,b,dk,'rx="50"') + rc(x,y,a,d,dk,'rx="50"') + rc(x+w-a,y,a,d,dk,'rx="50"');
    }
    case 'cornersofa': {
      const k = Math.min(950,d*.56,w*.4), b = 220, dk = shade(c,.85);
      let s = pa(`M${x} ${y}H${x+w}V${y+k}H${x+k}V${y+d}H${x}Z`, dk);
      const cw = (w-b-200)/2;
      s += rc(x+b,y+b,cw,k-b-30,c,'rx="40"') + rc(x+b+cw,y+b,cw,k-b-30,c,'rx="40"') + rc(x+b,y+k,k-b-30,d-k-200,c,'rx="40"');
      return s + rc(x,y,w,b,dk,'rx="50"') + rc(x,y,b,d,dk,'rx="50"') + rc(x+w-200,y,200,k,dk,'rx="50"') + rc(x,y+d-200,k,200,dk,'rx="50"');
    }
    case 'nightstand': return rc(x,y,w,d,c,'rx="30"') + `<circle r="${m*.24}" fill="#fff6dd" ${ST}/>` + `<circle r="${m*.08}" fill="${shade(c,.8)}" ${ST}/>`;
    case 'wardrobe': {
      let s = rc(x,y,w,d,c) + ln(x+50,0,x+w-50,0);
      for (let hx = x+160; hx < x+w-100; hx += 180) s += ln(hx-45,-d*.28,hx+45,d*.28,'opacity=".6"');
      return s;
    }
    case 'cabinet': case 'shoecab': return rc(x,y,w,d,c) + ln(x,y+d,x+w,y);
    case 'dresser': return rc(x,y,w,d,c,'rx="20"') + rc(x+w*.2,y,w*.6,55,'#dfe9ee') + ec(0,d/2+180,160,140,shade(c,.9));
    case 'desk': return rc(x,y,w,d,c,'rx="20"') + rc(-w*.18,y+50,w*.36,45,'#555') + rc(-w*.14,y+d*.45,w*.28,d*.28,'#f4f4f4','rx="10"');
    case 'chair': return rc(x+25,y+d*.16,w-50,d*.84-10,c,'rx="60"') + rc(x,y,w,d*.2,shade(c,.78),'rx="40"');
    case 'bookshelf': { let s = rc(x,y,w,d,c); for (let bx = x+400; bx < x+w-50; bx += 400) s += ln(bx,y,bx,y+d); return s; }
    case 'baycushion': return rc(x,y,w,d,c,'rx="60"') + rc(x+60,y+80,w-120,Math.min(300,d*.2),'#fff','rx="60"') + rc(x+60,y+d-80-Math.min(300,d*.2),w-120,Math.min(300,d*.2),'#fff','rx="60"');
    case 'coffeetable': return rc(x,y,w,d,c,'rx="80"') + rc(x+60,y+60,w-120,d-120,shade(c,1.06),'rx="50"');
    case 'tvstand': return rc(x,y,w,d,c) + rc(x+w*.15,y+30,w*.7,55,'#3a3a3a');
    case 'rug': return rc(x,y,w,d,c,'rx="40" fill-opacity=".6"') + rc(x+90,y+90,w-180,d-180,'none','rx="30" stroke-dasharray="3 3" opacity=".6"');
    case 'plant': {
      let s = `<circle r="${m/2}" fill="${c}" fill-opacity=".85" ${ST}/>`;
      for (let k=0;k<8;k++) s += `<ellipse cx="0" cy="${-m*.27}" rx="${m*.1}" ry="${m*.21}" transform="rotate(${k*45})" fill="${shade(c,.8)}" ${ST}/>`;
      return s + `<circle r="${m*.1}" fill="#8a6a4a" ${ST}/>`;
    }
    case 'table': return rc(x,y,w,d,c,'rx="30"') + rc(x+50,y+50,w-100,d-100,'none','rx="20" opacity=".4"');
    case 'roundtable': return ec(0,0,w/2,d/2,c) + ec(0,0,w/2-50,d/2-50,'none','opacity=".4"');
    case 'counter': return rc(x,y,w,d,c) + ln(x,y+d-40,x+w,y+d-40,DASH);
    case 'stove': {
      let s = rc(x,y,w,d,'#2f2f2f','rx="20"'); const r = m*.26;
      const pts = w/d > 1.4 ? [[-w/4,0],[w/4,0]] : [[-w/4,-d/4],[w/4,-d/4],[-w/4,d/4],[w/4,d/4]];
      pts.forEach(([px,py]) => s += `<circle cx="${px}" cy="${py}" r="${r}" fill="none" stroke="#bbb" stroke-width="1" vector-effect="non-scaling-stroke"/><circle cx="${px}" cy="${py}" r="${r*.45}" fill="#666"/>`);
      return s;
    }
    case 'ksink': return rc(x,y,w,d,c,'rx="20"') + rc(x+w*.06,y+d*.18,w*.42,d*.66,'#fff','rx="50"') + rc(x+w*.52,y+d*.18,w*.42,d*.66,'#fff','rx="50"') + `<circle cx="0" cy="${y+d*.09}" r="22" fill="#999"/>`;
    case 'fridge': return rc(x,y,w,d,c,'rx="30"') + ln(x,y+d*.14,x+w,y+d*.14) + ln(0,y+d*.14,0,y+d) + rc(-70,y+d*.5,40,d*.25,'#aab') + rc(30,y+d*.5,40,d*.25,'#aab');
    case 'toilet': return rc(x+w*.04,y,w*.92,d*.27,c,'rx="30"') + ec(0,y+d*.27+d*.36,w*.47,d*.36,c) + ec(0,y+d*.27+d*.4,w*.3,d*.24,'#eef4f7');
    case 'vanity': return rc(x,y,w,d,c,'rx="20"') + ec(0,y+d*.57,Math.min(w*.32,260),d*.28,'#fff') + `<circle cx="0" cy="${y+d*.17}" r="26" fill="#999"/>`;
    case 'shower': return rc(x,y,w,d,c) + ln(x,y,x+w,y+d,DASH) + ln(x+w,y,x,y+d,DASH) + `<circle r="45" fill="#fff" ${ST}/>`;
    case 'bathtub': return rc(x,y,w,d,c,'rx="40"') + rc(x+80,y+80,w-160,d-160,'#fff',`rx="${m*.33}"`) + `<circle cx="${x+w-260}" cy="0" r="35" fill="#ccc" ${ST}/>`;
    case 'washer': case 'dryer': return rc(x,y,w,d,c,'rx="30"') + rc(x,y,w,d*.14,shade(c,.9)) + `<circle cy="${d*.06}" r="${m*.34}" fill="#fff" ${ST}/><circle cy="${d*.06}" r="${m*.24}" fill="${t==='dryer'?'#e9dccb':'#cfdde4'}" ${ST}/>`;
    case 'crib': {
      let s = rc(x,y,w,d,c,'rx="20"') + rc(x+45,y+45,w-90,d-90,'#fff','rx="20"');
      for (let sx = x+90; sx < x+w-60; sx += 90) s += ln(sx,y,sx,y+45,'opacity=".5"') + ln(sx,y+d-45,sx,y+d,'opacity=".5"');
      return s;
    }
    case 'beanbag': return ec(0,0,w/2,d/2,c) + ec(-w*.04,-d*.06,w*.3,d*.28,shade(c,1.12),'opacity=".9"');
    case 'sidetable': return ec(0,0,w/2,d/2,c) + ec(0,0,w*.12,d*.12,'none','opacity=".5"');
    case 'floorlamp': return `<circle r="${m*.5}" fill="#fff6dd" fill-opacity=".85" ${ST}/>` + `<circle r="${m*.32}" fill="none" ${ST} ${DASH}/>` + `<circle r="${m*.07}" fill="${c}" ${ST}/>`;
    case 'island': return rc(x,y,w,d,c) + ln(x,y+d-250,x+w,y+d-250,DASH);
    case 'barstool': return `<circle r="${m/2}" fill="${c}" ${ST}/><circle r="${m*.3}" fill="${shade(c,1.15)}" ${ST}/>`;
    case 'waterheater': return rc(x,y,w,d,c,`rx="${d/2}" ${DASH}`) + ln(x+w*.2,0,x+w*.8,0,DASH);
    case 'tv': return rc(x,y,w,d,c,'rx="10"') + rc(x+w*.3,y+d,w*.4,Math.min(40,d),'#666');
    case 'aircon': return rc(x,y,w,d,c,'rx="30"') + ln(x+40,y+d*.72,x+w-40,y+d*.72) + ln(x+40,y+d*.86,x+w-40,y+d*.86);
    case 'acwall': {
      let s = rc(x,y,w,d,c,`rx="30" ${DASH}`);
      [.25,.5,.75].forEach(k => s += ln(x+w*k,y+d,x+w*k,y+d+200,`${DASH} opacity=".6"`));
      return s;
    }
    case 'dishwasher': return rc(x,y,w,d,c,'rx="15"') + ln(x,y+d-70,x+w,y+d-70) + rc(x+w*.3,y+d-45,w*.4,25,'#888');
    case 'ovencol': return rc(x,y,w,d,c) + ln(x,y,x+w,y+d) + ln(x+w,y,x,y+d);
    case 'purifier': return rc(x,y,w,d,c,'rx="60"') + rc(x+45,y+45,w-90,d-90,'none',`rx="40" ${DASH}`);
    case 'officechair': {
      let s = '';
      for (let k = 0; k < 5; k++) s += `<line x1="0" y1="0" x2="0" y2="${m*.48}" transform="rotate(${k*72+36})" stroke="#555" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
      return s + rc(x+w*.12,y+d*.22,w*.76,d*.66,c,'rx="80"') + rc(x+w*.15,y+d*.04,w*.7,d*.16,shade(c,.78),'rx="40"')
        + rc(x+w*.02,y+d*.3,w*.1,d*.45,shade(c,.7),'rx="30"') + rc(x+w*.88,y+d*.3,w*.1,d*.45,shade(c,.7),'rx="30"');
    }
    case 'piano': {
      let s = rc(x,y,w,d*.55,c,'rx="10"') + rc(x+40,y+d*.55,w-80,d*.4,shade(c,1.4),'rx="10"');
      const kx = x+90, kw = w-180, kd = d*.2;
      s += rc(kx,y+d*.55,kw,kd,'#faf8f3');
      for (let i = 1; i < 26; i++) s += ln(kx+kw*i/26,y+d*.55,kx+kw*i/26,y+d*.55+kd,'opacity=".5"');
      return s;
    }
    case 'treadmill': return rc(x,y,w,d,c,'rx="50"') + rc(x+90,y+320,w-180,d-400,'#1c1c1e','rx="25"') + rc(x,y,w,230,shade(c,1.4),'rx="40"');
    case 'pendant': return `<circle r="${m*.44}" fill="none" ${ST()} stroke-dasharray="5 4"/>` + ec(0,0,m*.3,m*.3,c) + ec(0,0,m*.17,m*.17,shade(c,1.15));
    case 'curtain': {
      const folds = Math.max(4, Math.round(w/300));
      let s = `<line x1="${x}" y1="${y}" x2="${x+w}" y2="${y}" stroke="#6b5d4c" stroke-width="7" vector-effect="non-scaling-stroke"/>` + rc(x,y,w,d,c,'rx="8"');
      for (let i = 0; i < folds; i++) s += `<path d="M${x+w*(i+.5)/folds} ${y+8}V${y+d}" stroke="${shade(c,.82)}" stroke-width="9" vector-effect="non-scaling-stroke"/>`;
      return s;
    }
    case 'wallart': return rc(x,y,w,d,c) + `<rect x="${x+w*.1}" y="${y+d*.22}" width="${w*.8}" height="${d*.56}" fill="none" ${ST()} stroke-dasharray="7 4"/>`;
    case 'mirror': return rc(x,y,w,d,c,'rx="14"')
      + `<line x1="${x+w*.28}" y1="${y+d*.15}" x2="${x+w*.68}" y2="${y+d*.85}" stroke="#fff" stroke-width="9" opacity=".7" vector-effect="non-scaling-stroke"/>`
      + `<line x1="${x+w*.44}" y1="${y+d*.1}" x2="${x+w*.78}" y2="${y+d*.58}" stroke="#fff" stroke-width="5" opacity=".5" vector-effect="non-scaling-stroke"/>`;
    case 'dryingrack': {
      let s = ln(x,y,x+w,y);
      for (let i = 0; i < 6; i++) s += ln(x+w*(i+.35)/6, y, x+w*(i+.35)/6, y+d*.9);
      return s + pa(`M${x+w*.05} ${y+d}L${x+w*.2} ${y}M${x+w*.95} ${y+d}L${x+w*.8} ${y}`,'none');
    }
    case 'bench': return rc(x,y+d*.2,w,d*.8,c,'rx="22"') + ln(x+w*.15,y+d*.2,x+w*.1,y+d) + ln(x+w*.85,y+d*.2,x+w*.9,y+d);
    case 'chest': {
      let s = rc(x,y,w,d,c) + ln(x,y+d*.33,x+w,y+d*.33) + ln(x,y+d*.66,x+w,y+d*.66);
      [.17,.5,.83].forEach(k => s += `<circle cx="0" cy="${y+d*k}" r="${Math.min(26,d*.06)}" fill="${shade(c,.8)}" ${ST()}/>`);
      return s;
    }
    case 'custom': return rc(x,y,w,d,c,'rx="16"') + rc(x+40,y+40,Math.max(0,w-80),Math.max(0,d-80),'none','rx="10" opacity=".35"');
    case 'customround': return ec(0,0,w/2,d/2,c) + ec(0,0,w*.35,d*.35,'none','opacity=".35"');
    default: return rc(x,y,w,d,c);
  }
}

/* ======================= 渲染 ======================= */
const NOLABEL = ['plant','floorlamp','sidetable','barstool','beanbag'];
function renderRooms(){
  let s = '';
  ROOMS.forEach(r => s += `<polygon class="room" data-room="${r.id}" points="${r.poly.map(p=>p.join(',')).join(' ')}" fill="url(#m-${state.rooms[r.id].mat})"/>`);
  const sill = (o, extra='') => {
    const ax = o.axis || o.rect?.axis;
    if (ax) return `<polygon points="${axisPoints(o).map(p=>p.join(',')).join(' ')}" fill="${PAL.sill}" stroke="${PAL.sillLine}" stroke-width="1" vector-effect="non-scaling-stroke" ${extra}/>`;
    const [a,b,c,d] = o.rect;
    return `<rect x="${a}" y="${b}" width="${c-a}" height="${d-b}" fill="${PAL.sill}" stroke="${PAL.sillLine}" stroke-width="1" vector-effect="non-scaling-stroke" ${extra}/>`;
  };
  DOORS.forEach((d,i) => s += sill(d, `class="sill pick" data-door="${i}"`));
  SLIDES.forEach((d,i) => s += sill(d, `class="sill pick" data-slide="${i}"`));
  $('#gRooms').innerHTML = s;
}

// 绘制顺序与数组顺序无关的层级：地毯永远在最下，吊灯在最上（半透明）——避免复制出的地毯盖住其他家具
const ZCLS = t => t === 'rug' ? 0 : t === 'pendant' ? 2 : 1;
const drawOrder = () => state.furniture.map((f, i) => [f, i]).sort((a, b) => ZCLS(a[0].type) - ZCLS(b[0].type) || a[1] - b[1]).map(p => p[0]);
const furnT = f => `translate(${f.cx} ${f.cy}) rotate(${f.rot})`;
let clashIds = new Set();
function renderFurn(){
  const g = $('#gFurn');
  g.setAttribute('display', ui.layers.furn ? 'inline' : 'none');
  clashIds = new Set(collisions().flat());
  g.innerHTML = drawOrder().map(f => {
    const fs = Math.max(80, Math.min(170, Math.min(f.w,f.d)*.2));
    const label = Math.min(f.w,f.d) >= 380 && !NOLABEL.includes(f.type)
      ? `<text transform="rotate(${-f.rot})" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="${PAL.text}" opacity=".8" pointer-events="none">${esc(nm(f.name))}</text>` : '';
    const body = furnSVG(f.type,f.w,f.d,f.color), flip = f.flip ? `<g transform="scale(-1 1)">${body}</g>` : body;
    const clash = ui.layers.collide && clashIds.has(f.id)
      ? `<rect x="${-f.w/2}" y="${-f.d/2}" width="${f.w}" height="${f.d}" fill="url(#clash)" stroke="#d64532" stroke-width="1.5" vector-effect="non-scaling-stroke" pointer-events="none"/>` : '';
    // 锁定标记：固定 150mm 的小锁，随家具一起摆放但保持正向
    const lock = f.locked ? `<g transform="translate(${f.w/2-110} ${-f.d/2+110}) rotate(${-f.rot})" pointer-events="none"><circle r="95" fill="${PAL.halo}" stroke="${PAL.ink}" stroke-width="1" vector-effect="non-scaling-stroke"/>
      <rect x="-45" y="-12" width="90" height="62" rx="12" fill="${PAL.ink}"/><path d="M-28 -12v-18a28 28 0 0 1 56 0v18" fill="none" stroke="${PAL.ink}" stroke-width="16"/></g>` : '';
    return `<g class="furn${f.locked ? ' locked' : ''}" data-fid="${f.id}" transform="${furnT(f)}"${f.type === 'pendant' ? ' opacity=".6"' : ''}>${flip}${clash}${label}${lock}</g>`;
  }).join('');
  syncFurnBadge(); syncEmpty();
}
// 一件家具都没有时，画布中央给出下一步建议
function syncEmpty(){
  const el = $('#emptyHint'), show = !state.furniture.length && ui.layers.furn;
  if (el.hidden === !show) return;
  el.hidden = !show;
  if (show) el.innerHTML = `<div class="eh-ico">${ico('box')}</div><b>${tr('画布还是空的', 'This plan is empty')}</b>
    <p>${tr('从左侧家具库点击或拖入家具，或者一键恢复本户型的推荐布置。', 'Click or drag furniture from the library, or restore the recommended layout for this plan.')}</p>
    <div class="actions"><button class="btn primary" data-act="defaults">${ico('reset')}${tr('恢复推荐布置', 'Restore layout')}</button>
    <button class="btn" data-act="cmd">${ico('search')}${tr('搜索家具', 'Search furniture')}</button></div>`;
}
// 家具图层被关掉时给出醒目提示，避免误以为家具「消失」
function syncFurnBadge(){ const b = $('#furnHidden'); if (b) b.hidden = ui.layers.furn; }

function renderWalls(){
  $('#gWalls').innerHTML = WALLS.map((w,i) => {
    const [x0,y0,x1,y1,k] = w, id = 'w'+i, dem = state.demolished.includes(id);
    let fill = k==='b' ? (ui.layers.bearing ? '#c8553c' : PAL.wallB) : k==='low' ? PAL.wallLow : k==='e' ? PAL.wallE : PAL.wallN;
    let ex = k==='low' ? `stroke="${PAL.wallLowLine}" stroke-width="1" vector-effect="non-scaling-stroke"` : '';
    if (dem){ fill = PAL.demFill; ex = 'stroke="#c65b3a" stroke-width="1.2" stroke-dasharray="5 3" vector-effect="non-scaling-stroke"'; }
    if(w.axis)return `<polygon class="wall" data-wall="${id}" points="${axisPoints(w).join(' ')}" fill="${fill}" ${ex}/>`;
    return `<rect class="wall" data-wall="${id}" x="${x0}" y="${y0}" width="${x1-x0}" height="${y1-y0}" fill="${fill}" ${ex}/>`;
  }).join('');
}

function renderOpenings(){
  const WS = `stroke="${PAL.winLine}" stroke-width="1" vector-effect="non-scaling-stroke"`;
  let s = '';
  WINS.forEach((win, wi) => {
    const ax = win.axis || win.rect?.axis;
    if (ax){
      const f = wallFrame(ax), ht = ax[4]/2;
      s += `<polygon points="${axisPoints(win).map(p=>p.join(',')).join(' ')}" fill="${PAL.winFill}" class="pick" data-win="${wi}" ${WS}/>`;
      [-ht/3, ht/3].forEach(off => {
        const a = f.at(0, off), b = f.at(f.len, off);
        s += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" ${WS} pointer-events="none"/>`;
      });
      return;
    }
    const [x0,y0,x1,y1] = win.rect, w = x1-x0, h = y1-y0;
    s += `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="${PAL.winFill}" class="pick" data-win="${wi}" ${WS}/>`;
    if (w >= h) [1/3,2/3].forEach(t => s += `<line x1="${x0}" y1="${y0+h*t}" x2="${x1}" y2="${y0+h*t}" ${WS}/>`);
    else [1/3,2/3].forEach(t => s += `<line x1="${x0+w*t}" y1="${y0}" x2="${x0+w*t}" y2="${y1}" ${WS}/>`);
  });
  const DS = `stroke="${PAL.ink}" stroke-width="1" vector-effect="non-scaling-stroke"`;
  DOORS.forEach(d => {
    const [hx,hy] = d.h, L = d.len, T = 40;
    const ox = hx + d.o[0]*L, oy = hy + d.o[1]*L, cx = hx + d.c[0]*L, cy = hy + d.c[1]*L;
    const sweep = d.o[0]*d.c[1] - d.o[1]*d.c[0] > 0 ? 1 : 0;
    const col = d.entry ? '#ef5a24' : PAL.ink;
    s += `<polygon points="${hx},${hy} ${ox},${oy} ${ox+d.c[0]*T},${oy+d.c[1]*T} ${hx+d.c[0]*T},${hy+d.c[1]*T}" fill="${PAL.leaf}" stroke="${col}" stroke-width="${d.entry?1.8:1}" vector-effect="non-scaling-stroke"/>`;
    s += `<path d="M${ox} ${oy}A${L} ${L} 0 0 ${sweep} ${cx} ${cy}" fill="none" ${DS} stroke-dasharray="5 3" opacity=".7"/>`;
  });
  SLIDES.forEach(({rect:[x0,y0,x1,y1],v}) => {
    if (v){ const L = y1-y0, m = (x0+x1)/2; s += `<rect x="${m-45}" y="${y0}" width="40" height="${L*.55}" fill="${PAL.leaf}" ${DS}/><rect x="${m+5}" y="${y1-L*.55}" width="40" height="${L*.55}" fill="${PAL.leaf}" ${DS}/>`; }
    else { const L = x1-x0, m = (y0+y1)/2; s += `<rect x="${x0}" y="${m-45}" width="${L*.55}" height="40" fill="${PAL.leaf}" ${DS}/><rect x="${x1-L*.55}" y="${m+5}" width="${L*.55}" height="40" fill="${PAL.leaf}" ${DS}/>`; }
  });
  // 入户标识：箭头由 entry 门自动推导（o 指向室内，箭头在门外一侧）
  const ed = DOORS.find(d => d.entry);
  if (ed){
    const [rx0,ry0,rx1,ry1] = ed.rect, cx = (rx0+rx1)/2, cy = (ry0+ry1)/2, [ox,oy] = ed.o;
    const tip = [cx - ox*350, cy - oy*350], tail = [tip[0] - ox*1000, tip[1] - oy*1000];
    const px = oy, py = -ox;                                   // 垂直于行进方向
    const a1 = [tip[0] - ox*200 + px*155, tip[1] - oy*200 + py*155];
    const a2 = [tip[0] - ox*200 - px*155, tip[1] - oy*200 - py*155];
    const ap = [tip[0] + ox*50, tip[1] + oy*50];
    const anchor = Math.abs(ox) > .5 ? 'start' : 'end';
    s += `<path d="M${tail[0]} ${tail[1]}L${tip[0]} ${tip[1]}M${a1[0]} ${a1[1]}L${ap[0]} ${ap[1]}L${a2[0]} ${a2[1]}" fill="none" stroke="#ef5a24" stroke-width="2" vector-effect="non-scaling-stroke"/>
        <text x="${tail[0] + px*160}" y="${tail[1] + py*160}" font-size="200" text-anchor="${anchor}" fill="#ef5a24">${tr('入户','Entry')}</text>`;
  }
  $('#gOpen').innerHTML = s;
}

function renderLabels(){
  const g = $('#gLabels');
  g.setAttribute('display', ui.layers.labels ? 'inline' : 'none');
  g.innerHTML = ROOMS.filter(r => r.at).map(r => {
    const [x,y] = r.at, halo = `stroke="${PAL.halo}" stroke-width="45" paint-order="stroke" stroke-linejoin="round"`;
    return `<text x="${x}" y="${y}" font-size="250" font-weight="600" text-anchor="middle" fill="${PAL.label}" ${halo}>${esc(nm(state.rooms[r.id].name))}</text>
      <text x="${x}" y="${y+260}" font-size="175" text-anchor="middle" fill="${PAL.labelSub}" ${halo}>${fmt(area(r.poly))} m²</text>`;
  }).join('');
}

function renderDims(){
  const DC = PAL.dim, LS = `stroke="${DC}" stroke-width="1" vector-effect="non-scaling-stroke"`, TK = `stroke="${DC}" stroke-width="2" vector-effect="non-scaling-stroke"`;
  const txt = (x,y,v,rot) => `<text x="${x}" y="${y}" font-size="${v<400?140:200}" text-anchor="middle" fill="${DC}" ${rot?`transform="rotate(-90 ${x} ${y})"`:''}>${v}</text>`;
  const chain = (horiz, at, start, segs) => {
    const pts = [start]; segs.forEach(v => pts.push(pts[pts.length-1]+v));
    let s = horiz ? `<line x1="${pts[0]}" y1="${at}" x2="${pts.at(-1)}" y2="${at}" ${LS}/>` : `<line x1="${at}" y1="${pts[0]}" x2="${at}" y2="${pts.at(-1)}" ${LS}/>`;
    pts.forEach(p => s += horiz
      ? `<line x1="${p}" y1="${at-170}" x2="${p}" y2="${at+170}" ${LS}/><line x1="${p-80}" y1="${at+80}" x2="${p+80}" y2="${at-80}" ${TK}/>`
      : `<line x1="${at-170}" y1="${p}" x2="${at+170}" y2="${p}" ${LS}/><line x1="${at-80}" y1="${p+80}" x2="${at+80}" y2="${p-80}" ${TK}/>`);
    segs.forEach((v,i) => { const mid = (pts[i]+pts[i+1])/2; s += horiz ? txt(mid, at-70, v) : txt(at-70, mid, v, true); });
    return s;
  };
  const g = $('#gDims');
  g.innerHTML = PLAN.dims.map(d => chain(d.h, d.at, d.start, d.segs)).join('');
  g.setAttribute('display', ui.layers.dims ? 'inline' : 'none');
}

function renderGrid(){
  stageEl.classList.toggle('has-grid', ui.layers.grid);
  $('#gGrid').innerHTML = `<rect x="-20000" y="-20000" width="55000" height="55000" fill="${ui.layers.grid ? 'url(#grid)' : 'transparent'}" data-bg="1"/>`;
}

function renderMeasure(){
  const k = 1/view.s, fs = 12*k;
  const one = (a,b,tmp) => {
    const L = Math.hypot(b.x-a.x, b.y-a.y); if (L < 1) return '';
    let ang = Math.atan2(b.y-a.y, b.x-a.x)*180/Math.PI; if (ang > 90 || ang < -90) ang += 180;
    const mx = (a.x+b.x)/2, my = (a.y+b.y)/2, nx = -(b.y-a.y)/L*5*k, ny = (b.x-a.x)/L*5*k;
    const col = tmp ? '#0e8f83' : '#ef5a24', S = `stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"`;
    return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" ${S}/>
      <line x1="${a.x-nx}" y1="${a.y-ny}" x2="${a.x+nx}" y2="${a.y+ny}" ${S}/><line x1="${b.x-nx}" y1="${b.y-ny}" x2="${b.x+nx}" y2="${b.y+ny}" ${S}/>
      <text x="${mx}" y="${my-5*k}" font-size="${fs}" text-anchor="middle" fill="${col}" font-weight="600" transform="rotate(${ang} ${mx} ${my})"
        stroke="${PAL.halo}" stroke-width="${3.5*k}" paint-order="stroke">${Math.round(L)} mm</text>`;
  };
  let s = state.measures.map(m => one(m.a,m.b)).join('');
  if (ui.mA && ui.mCur) s += one(ui.mA, ui.mCur, true);
  if (ui.mA) s += `<circle cx="${ui.mA.x}" cy="${ui.mA.y}" r="${3*k}" fill="#0e8f83"/>`;
  $('#gMeasure').innerHTML = s;
}

const ACC = '#ef5a24', TEAL = '#0e8f83';
function renderSel(){
  const k = 1/view.s, ids = selIds(); let s = '';
  const A = `stroke="${ACC}" vector-effect="non-scaling-stroke"`;
  const halo = w => `stroke="${PAL.halo}" stroke-width="${w*k}" paint-order="stroke"`;
  if (ids.length > 1){
    const items = selItems();
    items.forEach(f => s += `<g transform="${furnT(f)}" pointer-events="none"><rect x="${-f.w/2}" y="${-f.d/2}" width="${f.w}" height="${f.d}" fill="rgba(239,90,36,.1)" ${A} stroke-width="1.5"/></g>`);
    const [x0,y0,x1,y1] = groupBox(items), p = 8*k;
    s += `<rect x="${x0-p}" y="${y0-p}" width="${x1-x0+2*p}" height="${y1-y0+2*p}" fill="none" ${A} stroke-width="1.2" stroke-dasharray="6 4" pointer-events="none"/>
      <text x="${(x0+x1)/2}" y="${y1+p+18*k}" font-size="${12*k}" text-anchor="middle" fill="${ACC}" font-weight="600" pointer-events="none" ${halo(3)}>${tr(`已选 ${items.length} 件`, `${items.length} selected`)} · ${Math.round(x1-x0)} × ${Math.round(y1-y0)}</text>`;
  } else if (ids.length === 1){
    const f = getF(ids[0]);
    if (f){
      // 触屏上手柄更大、离家具更远，并各带一圈透明的大热区；锁定的家具不显示手柄
      const p = 5*k, hs = COARSE ? 1.7 : 1, ro = (COARSE ? 40 : 26)*k, hit = (COARSE ? 24 : 11)*k;
      const sx = f.w/2+p, sy = f.d/2+p;
      s += `<g transform="${furnT(f)}">
        <rect x="${-f.w/2-p}" y="${-f.d/2-p}" width="${f.w+2*p}" height="${f.d+2*p}" fill="none" ${A} stroke-width="1.5" stroke-dasharray="5 3" pointer-events="none"/>`;
      if (!f.locked) s += `
        <line x1="0" y1="${-f.d/2-p}" x2="0" y2="${-f.d/2-ro}" ${A} stroke-width="1" pointer-events="none"/>
        <circle data-handle="rot" cx="0" cy="${-f.d/2-ro}" r="${hit}" fill="transparent"/>
        <circle data-handle="rot" cx="0" cy="${-f.d/2-ro}" r="${6*hs*k}" fill="#fff" ${A} stroke-width="1.5"><title>${tr('拖动旋转（Shift 自由角度）','Drag to rotate (Shift for free angle)')}</title></circle>
        <circle data-handle="size" cx="${sx}" cy="${sy}" r="${hit}" fill="transparent"/>
        <rect data-handle="size" x="${sx-5*hs*k}" y="${sy-5*hs*k}" width="${10*hs*k}" height="${10*hs*k}" fill="${ACC}"><title>${tr('拖动调整尺寸','Drag to resize')}</title></rect>`;
      s += `</g>`;
      const {hh} = aabb(f);
      s += `<text x="${f.cx}" y="${f.cy+hh+24*k}" font-size="${12*k}" text-anchor="middle" fill="${ACC}" font-weight="600" pointer-events="none" ${halo(3)}>${f.locked ? tr('已锁定 · ', 'Locked · ') : ''}${f.w} × ${f.d}</text>`;
      if (ui.layers.clear && (!drag || drag.kind === 'move')) s += clearanceSVG(f, k);
    }
  } else if (ui.sel?.kind === 'note' && noteBox[ui.sel.id]){
    const [x0,y0,x1,y1] = noteBox[ui.sel.id], p = 6*k;
    s += `<rect x="${x0-p}" y="${y0-p}" width="${x1-x0+2*p}" height="${y1-y0+2*p}" rx="${(y1-y0)/2+p}" fill="none" ${A} stroke-width="1.5" stroke-dasharray="5 3" pointer-events="none"/>`;
  } else if (ui.sel?.kind === 'room'){
    const r = ROOMS.find(r => r.id === ui.sel.id);
    s += `<polygon points="${r.poly.map(p=>p.join(',')).join(' ')}" fill="rgba(239,90,36,.08)" stroke="${ACC}" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  }
  // 拖动时的对齐参考线
  (ui.guides || []).forEach(g => s += g.v
    ? `<line x1="${g.x}" y1="${g.a}" x2="${g.x}" y2="${g.b}" stroke="#d6336c" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`
    : `<line x1="${g.a}" y1="${g.y}" x2="${g.b}" y2="${g.y}" stroke="#d6336c" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`);
  if (ui.marq){
    const [a, b] = ui.marq;
    s += `<rect x="${Math.min(a.x,b.x)}" y="${Math.min(a.y,b.y)}" width="${Math.abs(b.x-a.x)}" height="${Math.abs(b.y-a.y)}" fill="rgba(47,93,98,.08)" stroke="${TEAL}" stroke-width="1" stroke-dasharray="5 3" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  }
  $('#gSel').innerHTML = s;
}
// 选中家具到四周墙面（含窗）的净距：沿 ±X / ±Y 找最近的、与家具投影有重叠的墙段
function clearanceSVG(f, k){
  const {hw, hh} = aabb(f), L = f.cx-hw, R = f.cx+hw, T = f.cy-hh, B = f.cy+hh, rects = snapRects();
  const near = (dir) => {
    let best = Infinity;
    for (const r of rects){
      if (dir === 'r' && r[0] >= R - 1 && r[1] < B && r[3] > T) best = Math.min(best, r[0] - R);
      if (dir === 'l' && r[2] <= L + 1 && r[1] < B && r[3] > T) best = Math.min(best, L - r[2]);
      if (dir === 'b' && r[1] >= B - 1 && r[0] < R && r[2] > L) best = Math.min(best, r[1] - B);
      if (dir === 't' && r[3] <= T + 1 && r[0] < R && r[2] > L) best = Math.min(best, T - r[3]);
    }
    return best;
  };
  const S = `stroke="${TEAL}" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"`, fs = 11*k;
  const txt = (x, y, v) => `<text x="${x}" y="${y}" font-size="${fs}" text-anchor="middle" dominant-baseline="central" fill="${TEAL}" font-weight="600" stroke="${PAL.halo}" stroke-width="${3*k}" paint-order="stroke" pointer-events="none">${Math.round(v)}</text>`;
  const tick = (x1, y1, x2, y2) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${S}/>`;
  let s = '';
  for (const d of ['l', 'r', 't', 'b']){
    const v = near(d); if (!(v > 2 && v < 4000)) continue;
    const t = 4*k;
    if (d === 'l' || d === 'r'){ const x1 = d === 'l' ? L - v : R, x2 = x1 + v, y = f.cy;
      s += tick(x1, y, x2, y) + tick(x1, y-t, x1, y+t) + tick(x2, y-t, x2, y+t) + txt((x1+x2)/2, y - 9*k, v); }
    else { const y1 = d === 't' ? T - v : B, y2 = y1 + v, x = f.cx;
      s += tick(x, y1, x, y2) + tick(x-t, y1, x+t, y1) + tick(x-t, y2, x+t, y2) + txt(x + 16*k, (y1+y2)/2, v); }
  }
  return s;
}

// 文字标注：按平面尺寸（mm）绘制，随缩放 / 打印 / 导出一起变化；底色胶囊 + 左侧定位点
const noteBox = {};
function renderNotes(){
  const g = $('#gNotes');
  g.setAttribute('display', ui.layers.notes ? 'inline' : 'none');
  g.innerHTML = (state.notes || []).map(n => {
    const fs = 210*n.size, w = [...n.text].reduce((a, c) => a + (/[\u2e80-\uffff]/.test(c) ? 1 : .58), 0)*fs + fs*1.3, h = fs*1.75;
    const [bg, fg] = NOTE_COLORS[n.color] || NOTE_COLORS.accent, x0 = n.x - fs*.5, y0 = n.y - h/2;
    noteBox[n.id] = [x0, y0, x0 + w, y0 + h];
    return `<g class="note" data-note="${n.id}">
      <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${h/2}" fill="${bg}" stroke="${n.color === 'paper' ? '#2a2622' : 'none'}" stroke-width="1" vector-effect="non-scaling-stroke"/>
      <circle cx="${n.x}" cy="${n.y}" r="${fs*.2}" fill="${fg}" opacity=".9"/>
      <text x="${n.x + fs*.45}" y="${n.y}" font-size="${fs}" font-weight="700" dominant-baseline="central" fill="${fg}">${esc(n.text)}</text></g>`;
  }).join('');
}
function renderAll(){
  applyOpeningOverrides(); renderOpenings(); ui.guides = null;
  renderGrid(); renderRooms(); renderFurn(); renderWalls(); renderLabels(); renderMeasure(); renderNotes(); renderSel(); renderPanel(); updateHeader();
  window.View3D?.sync();
  window.renderProjectOverlays?.();
}

function updateHeader(){
  const tot = ROOMS.filter(r => r.counted !== false).reduce((a,r) => a + area(r.poly), 0);
  $('#subtitle').textContent = tr(`套内使用面积约 ${fmt(tot)} m² · 尺寸单位 mm${PLAN.note ? ' · ' + PLAN.note : ''}`,
    `Net floor area ≈ ${fmt(tot)} m² · Units: mm${PLAN.noteEn ? ' · ' + PLAN.noteEn : ''}`);
  const brand = document.querySelector('.brand b'), name=store.projects[PLAN.id]?.name;
  const bz = `${name||nm(PLAN.name)} · 装修设计`, be = `${name||PLAN.en} · Interior Design`;
  brand.dataset.zh = bz; brand.dataset.en = be; brand.textContent = brand.title = tr(bz, be);
  $('#undo').disabled = !undoStack.length; $('#redo').disabled = !redoStack.length;
  const n = selIds().length;
  $('#selInfo').innerHTML = n ? `<b>${tr(`已选 ${n} 件`, `${n} selected`)}</b>` : '';
}

/* ======================= 右侧面板 ======================= */
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function renderPanel(){
  $('#finishFocus').setAttribute('visibility','hidden');
  renderFab();
  const p = $('#panel'), ids = selIds();
  if (ids.length > 1){ p.innerHTML = multiPanel(selItems()); return; }
  if (ui.sel?.kind === 'furn'){ const f = getF(ui.sel.id); if (f){ p.innerHTML = furnPanel(f); bindFurnPanel(f); return; } }
  if (ui.sel?.kind === 'room'){ p.innerHTML = roomPanel(ROOMS.find(r => r.id === ui.sel.id)); bindRoomPanel(); return; }
  if (ui.sel?.kind === 'door' || ui.sel?.kind === 'slide'){ p.innerHTML = openingPanel(ui.sel); bindOpeningPanel(ui.sel); return; }
  if (ui.sel?.kind === 'win'){ p.innerHTML = winPanel(ui.sel.id); bindWinPanel(ui.sel.id); return; }
  if (ui.sel?.kind === 'note'){ const n = getNote(ui.sel.id); if (n){ p.innerHTML = notePanel(n); return; } }
  const lost = state.furniture.filter(isOutside).length, clashN = collisions().length;
  const tab = (k, icon, zh, en, n, warn) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-tab="${k}">${ico(icon)}${tr(zh, en)}${n != null ? `<span class="n ${warn ? 'warn' : ''}">${n}</span>` : ''}</button>`;
  p.innerHTML = `<div class="tabs" role="tablist">${tab('overview', 'chart', '概览', 'Overview')}${tab('list', 'list', '清单', 'Items', state.furniture.length, lost || clashN)}${tab('quote', 'coin', '报价', 'Quote')}</div>`
    + (ui.tab === 'list' ? listPanel() : ui.tab === 'quote' ? quotePanel() : overviewPanel());
  p.querySelectorAll('[data-blocker]').forEach(btn=>btn.onclick=()=>{
    const f=state.furniture[+btn.dataset.blocker];selectIds([f.id]);
    if(is3D()){const room=roomAt(f.cx,f.cy);if(room)window.View3D.flyToRoom(room.id);}
    else zoomSel();
  });
  if (ui.tab === 'overview') bindOverview();
  if($('#editRates')) $('#editRates').onclick=editRates;
  if($('#compareDesigns')) $('#compareDesigns').onclick=compareDesigns;
  if($('#addExtra')) $('#addExtra').onclick=()=>openExtraEditor();
}

// 计算自定义工程增项实际用量与小计
function evalExtras(work, tot, paintArea, demLen){
  return (work.extras || []).map(e => {
    const qty = e.mode === 'netArea' ? +tot.toFixed(2)
      : e.mode === 'paintArea' ? +paintArea.toFixed(2)
      : e.mode === 'demLen' ? +demLen.toFixed(2) : e.qty;
    const unit = e.mode === 'netArea' || e.mode === 'paintArea' ? 'm²' : e.mode === 'demLen' ? 'm' : e.unit;
    return {...e, actualQty: qty, actualUnit: unit, subtotal: qty * e.price};
  });
}

// 全屋预算：地面（含 5% 损耗）+ 墙面乳胶漆（周长×层高，扣门窗洞口，含 10% 损耗，28 元/m²）+ 家具家电 + 自定义工程增项
function budget(work=state){
  const counted = ROOMS.filter(r => r.counted !== false), tot = counted.reduce((a,r) => a + area(r.poly), 0);
  const byMat = {}; ROOMS.forEach(r => { const m = work.rooms[r.id]?.mat||r.mat; byMat[m] = (byMat[m]||0) + area(r.poly); });
  let floor = 0; const mats = Object.entries(byMat).map(([m,a]) => { const item=flooring(m,a,work); floor+=item.c; return item; });
  const wallArea = counted.reduce((a,r) => a + perim(r.poly)*2.8, 0);
  const holes=[...DOORS,...SLIDES,...WINS].reduce((sum,o)=>{
    const sill=o.sill!=null?(work.open?.w?.[WINS.indexOf(o)]??o._sill0??o.sill):null;
    const height=sill!=null?(o.head??2.4)-sill:o.v?2.4:2.1;
    return sum+faceLength(o.rect,counted,o.axis)*height;
  },0);
  const removed=WALLS.reduce((sum,w,i)=>sum+(work.demolished.includes('w'+i)?faceLength(w,counted,w.axis)*2.8:0),0);
  const demLen=(work.demolished||[]).map(id=>WALLS[+id.slice(1)]).filter(Boolean).reduce((a,w)=>a+wallLen(w),0)/1000;
  const paintArea=Math.max(0,wallArea-holes-removed);
  const finishes=finishEstimate(counted,WALLS,[DOORS,SLIDES,WINS],work,paintArea);
  const paint=finishes.reduce((sum,r)=>sum+r.c,0);
  const furn = work.furniture.reduce((a,f) => a + priceOf(f), 0);
  const extras = evalExtras(work, tot, paintArea, demLen);
  const extra = extras.reduce((a, e) => a + e.subtotal, 0);
  return {counted, tot, mats, floor, wallArea, paintArea, paint, finishes, furn, extras, extra, demLen, total:floor + paint + furn + extra};
}
const yen = v => '¥' + Math.round(v).toLocaleString();

// Clip the rotated footprint to the opening quadrant and measure distance to the hinge.
function blocksDoor(f,d){
  if(Math.hypot(f.cx-d.h[0],f.cy-d.h[1])>d.len+Math.hypot(f.w,f.d)/2)return false;
  let poly=corners(f).map(([x,y])=>[d.c,d.o].map(([a,b])=>(x-d.h[0])*a+(y-d.h[1])*b));
  for(const k of [0,1]){
    const next=[];
    poly.forEach((a,i)=>{
      const b=poly[(i+1)%poly.length],inside=a[k]>=5;
      if(inside)next.push(a);
      if(inside!==(b[k]>=5))next.push(a.map((v,j)=>v+(b[j]-v)*(5-a[k])/(b[k]-a[k])));
    });
    poly=next;
  }
  return poly.some(([x,y],i)=>{
    const [a,b]=poly[(i+1)%poly.length],u=a-x,v=b-y;
    const t=Math.min(1,Math.max(0,-(x*u+y*v)/(u*u+v*v||1)));
    return Math.hypot(x+t*u,y+t*v)<d.len-5;
  });
}
function alertsHTML(){
  const lost = state.furniture.filter(isOutside).length, clashN = collisions().length;
  let s = '';
  for(const [i,f] of state.furniture.entries()){
    if(NOCOLLIDE.has(f.type))continue;
    const door=DOORS.find(d=>blocksDoor(f,d));
    if(door){
      const dnm = nm(door.name || '房门');
      s+=`<div class="alert">${ico('warn')}<span>${tr(`${esc(nm(f.name))} 可能挡住${esc(dnm)}开启`, `${esc(nm(f.name))} may block ${esc(dnm)}`)}</span><button class="btn" data-blocker="${i}">${tr('定位','Locate')}</button></div>`;
    }
  }
  if (saveErr) s += `<div class="alert">${ico('warn')}<span>${tr('自动保存失败（浏览器存储空间不足）。请导出方案 JSON 备份。', 'Autosave failed (storage full). Export the plan JSON as a backup.')}</span></div>`;
  if (lost) s += `<div class="alert">${ico('warn')}<span>${tr(`${lost} 件家具在户型外，画面上可能看不到`, `${lost} item(s) are outside the plan and may be off-screen`)}</span><button class="btn" data-act="rescue">${tr('移回', 'Bring back')}</button></div>`;
  if (clashN) s += `<div class="alert">${ico('warn')}<span>${tr(`${clashN} 处家具互相重叠`, `${clashN} furniture overlap(s)`)}</span><button class="btn" data-act="clash">${tr('选中', 'Select')}</button></div>`;
  return s;
}

function overviewPanel(){
  const B = budget();
  const rows = ROOMS.map(r => {
    const st = state.rooms[r.id];
    return `<tr class="click" data-room="${r.id}"><td><span class="sw" style="background:${MATS[st.mat].sw}"></span>${esc(nm(st.name))}${r.counted===false?' <span class="muted">*</span>':''}</td>
      <td class="r">${fmt(area(r.poly))} m²</td></tr>`;
  }).join('');
  const maxMat = Math.max(...B.mats.map(m => m.a));
  const matRows = B.mats.map(({m,a,c}) => `<tr><td><span class="sw" style="background:${MATS[m].sw}"></span>${nm(MATS[m].name)}</td><td class="r">${fmt(a,1)} m²</td><td class="r">${yen(c)}</td></tr>
      <tr class="barrow"><td colspan="3"><div class="cbar"><i style="width:${Math.max(4, a/maxMat*100).toFixed(1)}%;background:${MATS[m].sw}"></i></div></td></tr>`).join('');
  const demLen = B.demLen;
  const locked = state.furniture.filter(f => f.locked).length;
  const zones = mergedZones();
  const mergedHTML = zones.length ? `<div class="merged-box"><b>${ico('link')}${tr('拆墙打通空间合计','Merged open-plan zones')}</b>${zones.map(z =>
    `<div class="merged-row"><span>${z.rooms.map(r => esc(nm(state.rooms[r.id].name))).join(' + ')}</span><span>${fmt(z.area)} m²</span></div>`).join('')}</div>` : '';
  const alerts=alertsHTML();
  return `${alerts ? `<section>${alerts}</section>` : ''}
  <section class="hero"><h3>${tr('全屋预算粗估','Whole-home Budget')} <small>${tr('参考价，仅供估算','reference prices')}</small></h3>
    <table>
      <tr><td>${tr('地面采购（含损耗）','Flooring incl. waste')}</td><td class="r">${fmt(B.mats.reduce((a,r)=>a+r.quantity,0),1)} m²</td><td class="r">${yen(B.floor)}</td></tr>
      <tr><td>${tr('墙面与顶面（含损耗）','Walls & ceilings incl. waste')}</td><td class="r">${fmt(B.finishes.reduce((sum,r)=>sum+r.quantity,0),1)} m²</td><td class="r">${yen(B.paint)}</td></tr>
      <tr><td>${tr('家具家电','Furniture & appliances')}</td><td class="r">${state.furniture.length} ${tr('件','pcs')}</td><td class="r">${yen(B.furn)}</td></tr>
      ${B.extras.length ? `<tr><td>${tr('工程与辅材增项','Custom work & labor')}</td><td class="r">${B.extras.length} ${tr('项','items')}</td><td class="r">${yen(B.extra)}</td></tr>` : ''}
    </table>
    <div class="total"><span>${tr('粗估合计','Estimated total')}</span><b>${yen(B.total)}</b></div>
    <div class="comp" title="${tr('预算构成','Budget breakdown')}"><i class="c1" style="flex:${B.floor}"></i><i class="c2" style="flex:${B.paint}"></i><i class="c3" style="flex:${B.furn || .0001}"></i>${B.extra ? `<i style="flex:${B.extra};background:#a78bfa"></i>` : ''}</div>
    <div class="comp-l"><span><i class="c1"></i>${tr('地面','Floors')} ${Math.round(B.floor/(B.total||1)*100)}%</span><span><i class="c2"></i>${tr('墙面','Walls')} ${Math.round(B.paint/(B.total||1)*100)}%</span><span><i class="c3"></i>${tr('家具','Furniture')} ${Math.round(B.furn/(B.total||1)*100)}%</span>${B.extra ? `<span><i style="background:#a78bfa"></i>${tr('增项','Extras')} ${Math.round(B.extra/(B.total||1)*100)}%</span>` : ''}</div>
    <div class="actions"><button class="btn" data-tab="quote">${ico('coin')}${tr('报价明细','Quote details')}</button><button class="btn" data-act="csv">${ico('download')}${tr('导出 CSV','Export CSV')}</button></div></section>
  <section><h3>${tr('风格方案','Style Presets')} <small>${tr('一键统一家具配色与地面','recolor furniture & floors in one click')}</small></h3>${stylesHTML()}</section>
  <section><h3>${tr('房间面积','Room Areas')} <small>${tr('点击查看 / 更换地面','Click to view / change flooring')}</small></h3>
    <table>${rows}</table>
    <div class="total"><span>${tr('套内使用面积','Net floor area')}</span><b>${fmt(B.tot)} m²</b></div>
    ${mergedHTML}
    <div class="muted note">${tr('* 飘窗不计入使用面积；面积按墙体内净尺寸计算','* Bay windows are excluded; areas use net inner wall dimensions')}</div></section>
  <section><h3>${tr('地面材料估算','Flooring Estimate')} <small>${tr('净面积 · 费用含损耗','Net area · price incl. waste')}</small></h3>
    <table>${matRows}</table>
    <div class="total"><span>${tr('地面材料合计','Flooring total')}</span><b>${yen(B.floor)}</b></div>
    <div class="muted note">${tr(`墙面净面积 ${fmt(B.paintArea,1)} m²（周长×2.8m，已扣门窗与拆墙）；乳胶漆按 ¥${priceRate('paint')}/m² 估算`, `Net wall ${fmt(B.paintArea,1)} m² (perimeter×2.8m minus openings & demolished walls); paint at ¥${priceRate('paint')}/m²`)}</div></section>
  <section><h3>${tr('方案统计','Plan Stats')}</h3>
    <div class="stats"><div><small>${tr('家具数量','Furniture')}</small><span class="big">${state.furniture.length}</span>${locked ? ` <small>${tr(`其中 ${locked} 件锁定`, `${locked} locked`)}</small>` : ''}</div>
      <div><small>${tr('拆除墙体','Walls removed')}</small><span class="big">${fmt(demLen,1)}</span> m</div></div>
    <div class="actions"><button class="btn" id="clearMeasure">${tr('清除测量','Clear measures')} (${state.measures.length})</button>
      <button class="btn" data-act="reset">${ico('reset')}${tr('重置…','Reset…')}</button>
      <button class="btn danger" data-act="clearFurn">${tr('清空布置','Clear layout')}</button></div></section>
  <section><h3>${tr('常用操作','Quick Tips')}</h3><div class="kbd">
    ${COARSE ? tr(`<kbd>点 / 拖家具库</kbd><span>添加家具</span><kbd>长按家具</kbd><span>弹出操作菜单（复制 / 镜像 / 锁定…）</span><kbd>框选工具</kbd><span>拖出矩形一次选中多件</span><kbd>双指</kbd><span>缩放、平移画面</span>`,
      `<kbd>Tap / drag library</kbd><span>Add furniture</span><kbd>Long-press item</kbd><span>Action menu (copy / mirror / lock…)</span><kbd>Box tool</kbd><span>Drag to select several</span><kbd>2 fingers</kbd><span>Zoom and pan</span>`)
    : tr(`<kbd>右键</kbd><span>家具 / 画布操作菜单</span><kbd>Shift+点击</kbd><span>多选，或 Shift+拖动框选</span><kbd>Ctrl C / V</kbd><span>复制 / 粘贴到指针处</span><kbd>空格+拖动</kbd><span>平移画面</span><kbd>R · H · L</kbd><span>旋转 · 镜像 · 锁定</span>`,
      `<kbd>Right-click</kbd><span>Item / canvas menu</span><kbd>Shift+click</kbd><span>Multi-select, or Shift+drag to box</span><kbd>Ctrl C / V</kbd><span>Copy / paste at pointer</span><kbd>Space+drag</kbd><span>Pan</span><kbd>R · H · L</kbd><span>Rotate · mirror · lock</span>`)}
  </div><div class="actions"><button class="btn" data-act="help">${ico('kbd')}${tr('全部快捷键','All shortcuts')}</button></div></section>`;
}
function bindOverview(){
  document.querySelectorAll('#panel tr[data-room]').forEach(tr => tr.onclick = () => { select({kind:'room', id:tr.dataset.room}); if (is3D()) window.View3D.flyToRoom(tr.dataset.room); });
  $('#clearMeasure').onclick = () => state.measures.length && mutate(() => state.measures = []);
}

// 清单：按所在房间分组；户型外 / 不在任何房间内的家具单独列出
function listPanel(){
  const groups = new Map(ROOMS.map(r => [r.id, []])); groups.set('__none', []); groups.set('__out', []);
  state.furniture.forEach(f => { const r = isOutside(f) ? null : roomAt(f.cx, f.cy); groups.get(isOutside(f) ? '__out' : r ? r.id : '__none').push(f); });
  const ids = new Set(selIds());
  const row = f => `<div class="irow ${ids.has(f.id) ? 'on' : ''} ${clashIds.has(f.id) ? 'clash' : ''}" data-focus="${f.id}" title="${tr('点击定位', 'Click to locate')}">
      <span class="sw" style="background:${esc(f.color)}"></span><span class="nm">${clashIds.has(f.id) ? '⚠ ' : ''}${esc(nm(f.name))}</span><small>${f.w}×${f.d}</small>
      <button class="ib ${f.locked ? 'on' : ''}" data-lockid="${f.id}" title="${f.locked ? tr('解锁', 'Unlock') : tr('锁定', 'Lock')}">${ico(f.locked ? 'lock' : 'unlock')}</button></div>`;
  let s = '';
  groups.forEach((list, k) => {
    if (!list.length) return;
    const title = k === '__out' ? `<span style="color:var(--danger)">${tr('户型外（画面上可能看不到）', 'Outside the plan (may be off-screen)')}</span>`
      : k === '__none' ? tr('墙上 / 门口等（不在房间内）', 'On walls / in doorways') : esc(nm(state.rooms[k].name));
    s += `<div class="ghd"><span>${title} · ${list.length}</span>${k === '__out' ? `<button class="ib" data-act="rescue" title="${tr('全部移回', 'Bring all back')}">${ico('target')}</button>` : ''}</div>${list.map(row).join('')}`;
  });
  return `<section>${alertsHTML()}
    <div class="actions" style="margin:0 0 8px"><button class="btn" data-act="selAll">${tr('全选','Select all')} (Ctrl+A)</button><button class="btn" data-act="custom">${ico('plus')}${tr('自定义家具','Custom item')}</button></div>
    ${s || `<div class="muted">${tr('还没有家具：从左侧家具库点击或拖入。', 'No furniture yet — click or drag from the library.')}</div>`}</section>`;
}

// 报价明细（同名同价合并）；导出 CSV 用同一份数据
const EXTRA_MODE_LABEL = () => ({
  fixed: tr('手动数量', 'Fixed / Manual qty'),
  netArea: tr('按套内净面积自动计算', 'Auto · net floor area'),
  paintArea: tr('按墙面净面积自动计算', 'Auto · net wall area'),
  demLen: tr('按拆墙长度自动计算', 'Auto · demolished wall length'),
});
function quoteRows(){
  const B = budget(), furn = new Map();
  state.furniture.forEach(f => { const k = [f.type,f.name,f.w,f.d,priceOf(f)].join('|'), o = furn.get(k) || {f, n:0}; o.n++; furn.set(k, o); });
  const rows = [...furn.entries()].sort(([,a], [,b]) => priceOf(b.f)*b.n - priceOf(a.f)*a.n)
    .map(([key,{f,n}]) => [tr('家具家电', 'Furniture'), nm(f.name), `${f.w}×${f.d}`, n, tr('件', 'pcs'), priceOf(f), priceOf(f)*n,null,'furniture:'+key]);
  B.mats.forEach(({m,quantity,pieces,c})=>{
    const spec = tr(`含 ${waste('floorWaste')}% 损耗${pieces ? ` · 采购 ${pieces} 块` : ''}`, `incl. ${waste('floorWaste')}% waste${pieces ? ` · ${pieces} pcs` : ''}`);
    rows.push([tr('地面','Flooring'),nm(MATS[m].name),spec,+quantity.toFixed(2),'m²',priceRate(m),c,null,'floor:'+m]);
  });
  for(const r of B.finishes){
    const finish=FINISHES[r.key];
    const category=r.kind==='wall'?tr('墙面','Walls'):tr('顶面','Ceilings');
    const spec=tr(`净面积 ${fmt(r.area,2)} m² · 含 ${waste('paintWaste')}% 损耗`,`Net ${fmt(r.area,2)} m² · incl. ${waste('paintWaste')}% waste`);
    rows.push([category,tr(finish.name,finish.en),spec,+r.quantity.toFixed(2),'m²',r.rate,r.c,null,r.kind+':'+r.key]);
  }
  const modeMap = EXTRA_MODE_LABEL();
  B.extras.forEach(e => {
    rows.push([tr('工程增项','Custom Work'), e.name, modeMap[e.mode] || '', e.actualQty, nm(e.actualUnit), e.price, e.subtotal, e.id,'extra:'+e.id]);
  });
  return {rows, B};
}
function openExtraEditor(existing){
  const cur = existing || {name:'', mode:'netArea', qty:1, unit:tr('项','item'), price:120};
  const presets = [
    [tr('水电改造','Plumbing & Electrical'), 'netArea', 1, 'm²', 160],
    [tr('墙面腻子找平+人工','Wall Putty & Labor'), 'paintArea', 1, 'm²', 45],
    [tr('吊顶与木作','Ceiling & Carpentry'), 'netArea', 1, 'm²', 110],
    [tr('拆墙与垃圾清运','Demolition & Hauling'), 'demLen', 1, 'm', 180],
    [tr('全屋开荒保洁','Post-renovation Cleaning'), 'fixed', 1, tr('项','item'), 600],
  ];
  openDialog({
    title: existing ? tr('编辑工程增项','Edit Custom Quote Item') : tr('添加工程与辅材增项','Add Custom Quote Item'),
    body: `<p>${tr('支持水电、人工、吊顶、美缝等自定义费用；可固定数量，也可随套内面积、墙面面积或拆墙长度自动联动重算。','Add custom items like plumbing, labor, ceiling or demolition. Quantities can auto-sync with net area, wall area or demolished wall length.')}</p>
      ${existing ? '' : `<div class="lbl">${tr('常用快捷模板','Quick templates')}</div><div class="chiprow" id="exPresets">${presets.map(([n], i) => `<button class="btn chip" data-ep="${i}">${esc(n)}</button>`).join('')}</div>`}
      <div class="form mt">
        <label class="full">${tr('项目名称','Item name')}<input id="exName" maxlength="40" value="${esc(cur.name)}" placeholder="${tr('如：水电改造 / 铺砖人工 / 美缝','e.g. Plumbing & electrical / Tile labor')}"></label>
        <label class="full">${tr('计价方式','Pricing mode')}<select id="exMode">
          <option value="netArea" ${cur.mode==='netArea'?'selected':''}>${tr('按套内使用面积自动计算 (m²)','Auto by net floor area (m²)')}</option>
          <option value="paintArea" ${cur.mode==='paintArea'?'selected':''}>${tr('按墙面净面积自动计算 (m²)','Auto by net wall area (m²)')}</option>
          <option value="demLen" ${cur.mode==='demLen'?'selected':''}>${tr('按拆除墙体长度自动计算 (m)','Auto by demolished wall length (m)')}</option>
          <option value="fixed" ${cur.mode==='fixed'?'selected':''}>${tr('手动输入数量与单位','Manual quantity & unit')}</option>
        </select></label>
        <label id="exQtyWrap">${tr('数量','Quantity')}<input id="exQty" type="number" min="0" max="100000" step="0.01" value="${cur.qty}"></label>
        <label id="exUnitWrap">${tr('单位','Unit')}<input id="exUnit" maxlength="10" value="${esc(cur.unit)}"></label>
        <label class="full">${tr('单价 (¥)','Unit price (¥)')}<input id="exPrice" type="number" min="0" max="10000000" step="1" value="${cur.price}"></label>
      </div>`,
    onOpen: () => {
      const syncVis = () => {
        const manual = $('#exMode').value === 'fixed';
        $('#exQty').disabled = !manual; $('#exUnit').disabled = !manual;
        if (!manual){
          const B = budget();
          $('#exQty').value = $('#exMode').value === 'netArea' ? fmt(B.tot) : $('#exMode').value === 'paintArea' ? fmt(B.paintArea) : fmt(B.demLen);
          $('#exUnit').value = $('#exMode').value === 'demLen' ? 'm' : 'm²';
        }
      };
      $('#exMode').onchange = syncVis; syncVis();
      $('#exPresets')?.addEventListener('click', e => {
        const b = e.target.closest('[data-ep]'); if (!b) return;
        const [name, mode, qty, unit, price] = presets[+b.dataset.ep];
        $('#exName').value = name; $('#exMode').value = mode; $('#exQty').value = qty; $('#exUnit').value = unit; $('#exPrice').value = price;
        syncVis();
      });
    },
    actions: [
      ...(existing ? [{label:tr('删除','Delete'), cls:'danger left', fn:() => mutate(() => state.extras = (state.extras||[]).filter(x => x.id !== existing.id))}] : []),
      {label:tr('取消','Cancel')},
      {label:tr('保存','Save'), cls:'primary', fn:() => {
        const name = $('#exName').value.trim();
        if (!name){ toast(tr('请输入项目名称','Please enter an item name')); return false; }
        const mode = $('#exMode').value, qty = Math.max(0, +$('#exQty').value || 0), price = Math.max(0, +$('#exPrice').value || 0);
        const unit = $('#exUnit').value.trim() || tr('项','item');
        mutate(() => {
          state.extras ||= [];
          if (existing){ const it = state.extras.find(x => x.id === existing.id); if (it) Object.assign(it, {name, mode, qty, unit, price}); }
          else state.extras.push({id:uid(), name, mode, qty, unit, price});
        });
      }}
    ]
  });
}
function compareDesigns(){
  const project=projectInfo(PLAN.id);
  const named=store.designs.filter(s=>s.planId===PLAN.id);
  const active=named.find(s=>s.id===project.active);
  const mainName=project.originalName||tr('主方案','Main design');
  const list=[{name:active?.name||mainName,work:state,cur:true},...named.filter(s=>s!==active)];
  if(active&&project.original)list.splice(1,0,{name:mainName,work:project.original});
  const base=budget().total;
  const hasExtra=list.some(({work})=>work.extras?.length);
  const rows=list.map(({name,work,cur},i)=>{
    const b=budget(work),diff=Math.round(b.total-base);
    const diffStr = !i ? '—' : diff === 0 ? '±¥0' : `<span class="${diff>0?'diff-up':'diff-dn'}">${diff>0?'+':'−'}${yen(Math.abs(diff))}</span>`;
    return `<tr class="${cur?'cur':''}"><td>${esc(name)}</td><td class="num">${work.furniture.length}</td><td class="num">${yen(b.furn)}</td><td class="num">${yen(b.floor)}</td><td class="num">${yen(b.paint)}</td>${hasExtra?`<td class="num">${yen(b.extra)}</td>`:''}<td class="num"><b>${yen(b.total)}</b></td><td class="num">${diffStr}</td></tr>`;
  }).join('');
  openDialog({title:tr('同户型方案对比','Design Cost Comparison'),wide:true,body:`<div class="cmp-wrap"><table class="cmp-tbl">
    <thead><tr><th>${tr('方案','Design')}</th><th>${tr('家具件数','Items')}</th><th>${tr('家具家电','Furniture')}</th><th>${tr('地面','Flooring')}</th><th>${tr('墙面','Walls')}</th>${hasExtra?`<th>${tr('工程增项','Extras')}</th>`:''}<th>${tr('合计','Total')}</th><th>${tr('相对当前','vs. Current')}</th></tr></thead>
    <tbody>${rows}</tbody></table></div><p class="muted mt">${tr('按各方案保存的材料单价、损耗、门窗设置与工程增项估算。通过「文件 ▸ 另存为方案」可增加对比项。','Calculated using each design’s saved material rates, waste, openings and custom items. Use "File ▸ Save layout as…" to add designs.')}</p>`,
    actions:[{label:tr('关闭','Close'),cls:'primary'}]});
}
function quotePanel(){
  const {rows, B} = quoteRows();
  let cat = '', s = '';
  rows.forEach(r => {
    if (r[0] !== cat){ cat = r[0]; s += `<tr class="sub"><td colspan="3">${esc(cat)}</td></tr>`; }
    const exBtns = r[7] ? `<span class="q-act"><button class="ib" data-extra-edit="${r[7]}" title="${tr('编辑','Edit')}">${ico('edit')}</button><button class="ib" data-extra-del="${r[7]}" title="${tr('删除','Delete')}">${ico('trash')}</button></span>` : '';
    s += `<tr><td>${esc(r[1])}${exBtns}<br><small class="muted">${esc(r[2])}</small></td><td class="num">${r[3]} ${esc(r[4])}<br><small class="muted">@ ${yen(r[5])}</small></td><td class="num">${yen(r[6])}</td></tr>`;
  });
  return `<section><h3>${tr('报价明细','Quote')} <small>${tr('参考价，可在家具属性中改单价','reference prices — edit unit price in item properties')}</small></h3>
    <div class="actions"><button class="btn" id="editRates">${tr('单价与损耗','Rates & waste')}</button><button class="btn" id="addExtra">${ico('plus')}${tr('工程增项','Add work item')}</button><button class="btn" id="compareDesigns">${tr('方案对比','Compare')}</button></div>
    <p class="muted">${tr(`墙面净面积 ${fmt(B.paintArea,2)} m² · 按 2.8 m 层高估算，已扣门窗及拆墙。表中用量含损耗。`, `Net wall area ${fmt(B.paintArea,2)} m² (2.8 m ceiling, minus openings & demolished walls). Quantities include waste.`)}</p>
    <table class="qt">${s}</table>
    <div class="total"><span>${tr('家具家电','Furniture')}</span><b>${yen(B.furn)}</b></div>
    <div class="total"><span>${tr('地面、墙面与顶面','Floors, walls & ceilings')}</span><b>${yen(B.floor + B.paint)}</b></div>
    ${B.extras.length ? `<div class="total"><span>${tr('工程与辅材增项','Custom work & labor')}</span><b>${yen(B.extra)}</b></div>` : ''}
    <div class="total" style="font-size:16px"><span>${tr('合计','Total')}</span><b>${yen(B.total)}</b></div>
    <div class="actions"><button class="btn" data-act="csv">${ico('download')}${tr('导出 CSV（Excel 可打开）','Export CSV (opens in Excel)')}</button></div></section>`;
}
function exportCSV(){
  const {rows, B} = quoteRows(), q = v => `"${String(v).replace(/"/g, '""')}"`;
  const head = [tr('类别','Category'), tr('名称','Item'), tr('规格','Spec'), tr('数量','Qty'), tr('单位','Unit'), tr('单价','Unit price'), tr('小计','Subtotal')];
  const lines = [head, ...rows.map(r => [...r.slice(0, 5), r[5], +r[6].toFixed(2)]), [], ['', tr('合计','Total'), '', '', '', '', +B.total.toFixed(2)]];
  download(`${tr('报价清单','quote')}-${nm(PLAN.name)}.csv`, new Blob(['﻿' + lines.map(l => l.map(q).join(',')).join('\r\n')], {type:'text/csv;charset=utf-8'}));
}

// 底部浮动工具条：触屏没有键盘，常用操作都放在这里
function renderFab(){
  const fab = $('#fab'), ids = selIds(), f = ids.length === 1 && getF(ids[0]), r = ui.sel?.kind === 'room' && ROOMS.find(r => r.id === ui.sel.id);
  if (!ids.length && !r){ fab.classList.remove('show'); return; }
  const b = (act, icon, label, cls = '') => `<button class="btn ${cls}" data-act="${act}" title="${label}">${ico(icon)}</button>`;
  fab.innerHTML = ids.length
    ? `<span class="name">${f ? esc(nm(f.name)) : tr(`已选 ${ids.length} 件`, `${ids.length} selected`)}</span>`
      + b('rotL', 'rotL', tr('逆时针 90°', 'Rotate left')) + b('rotR', 'rotR', tr('顺时针 90°', 'Rotate right')) + b('flip', 'flip', tr('镜像', 'Mirror'))
      + b('lock', selItems().every(x => x.locked) ? 'lock' : 'unlock', tr('锁定 / 解锁', 'Lock / unlock')) + b('dup', 'copy', tr('复制一份', 'Duplicate')) + b('del', 'trash', tr('删除', 'Delete'), 'danger')
      + `<span class="sep"></span><button class="btn narrow-only" data-act="prop">${tr('属性','Properties')}</button><button class="btn" data-act="done">${tr('完成','Done')}</button>`
    : `<span class="name">${esc(nm(state.rooms[r.id].name))}</span><button class="btn" data-act="roomFurn">${tr('选中房间内家具','Select its furniture')}</button><button class="btn narrow-only" data-act="prop">${tr('地面 / 属性','Floor / Properties')}</button><button class="btn" data-act="done">${tr('完成','Done')}</button>`;
  fab.classList.add('show');
}

function clearLayout(){
  const n = state.furniture.length;
  if (!n) return toast(tr('当前没有布置任何家具', 'There is no furniture to clear'));
  if (!confirm(tr(`确定清空全部 ${n} 件家具 / 家电吗？\n墙体、地面材料和测量线会保留，可点「撤销」恢复。`, `Remove all ${n} furniture / appliance items?\nWalls, flooring and measurements are kept. You can Undo this.`))) return;
  ui.sel = null; mutate(() => state.furniture = []);
  toast(tr('已清空布置', 'Layout cleared'), {label:tr('撤销', 'Undo'), fn:undo});
}

/* 侧栏开合：which = 'lib' | 'panel' | null，open 不传则切换。
 * 宽屏：侧栏在布局中收起 / 展开（记住选择）；窄屏：侧栏是浮层抽屉，一次只开一个，which = null 表示全部关闭 */
const PANES = 'huxing-panes';
const panes = (() => { try { return JSON.parse(localStorage.getItem(PANES)) || {}; } catch(e) { return {}; } })();
function drawer(which, open){
  const app = $('.app'), els = {lib:$('aside.lib'), panel:$('aside.right')}, n = narrow();
  if (n){
    Object.entries(els).forEach(([k, el]) => el.classList.toggle('open', k === which && (open ?? !el.classList.contains('open'))));
  } else {
    Object.values(els).forEach(el => el.classList.remove('open'));
    if (which){
      const k = which === 'lib' ? 'hideLib' : 'hidePanel';
      panes[k] = open === undefined ? !panes[k] : !open;
      try { localStorage.setItem(PANES, JSON.stringify(panes)); } catch(e) {}
    }
  }
  app.classList.toggle('hide-lib', !!panes.hideLib); app.classList.toggle('hide-panel', !!panes.hidePanel);
  syncPaneBtns();
}
function syncPaneBtns(){
  const els = {lib:$('aside.lib'), panel:$('aside.right')}, n = narrow();
  const vis = k => n ? els[k].classList.contains('open') : !panes[k === 'lib' ? 'hideLib' : 'hidePanel'];
  $('#tgLib').classList.toggle('on', vis('lib')); $('#tgPanel').classList.toggle('on', vis('panel'));
  $('#tgLib').title = vis('lib') ? tr('收起家具库 ( [ )', 'Hide library ( [ )') : tr('展开家具库 ( [ )', 'Show library ( [ )');
  $('#tgPanel').title = vis('panel') ? tr('收起属性面板 ( ] )', 'Hide properties ( ] )') : tr('展开属性面板 ( ] )', 'Show properties ( ] )');
  $('#stage').classList.toggle('drawer-panel', n && vis('panel'));   // 属性抽屉盖住画面时让出底部工具条
}
function closeDrawers(){ if (narrow()) drawer(null); }

function roomPanel(r){
  const st = state.rooms[r.id], a = area(r.poly), [x0,y0,x1,y1] = bbox(r.poly), inside = state.furniture.filter(f => inPoly(f.cx, f.cy, r.poly));
  const zone = mergedZones().find(z => z.ids.includes(r.id));
  const mats = Object.entries(MATS).map(([k,m]) => `<button class="mat ${k===st.mat?'on':''}" data-mat="${k}"><i style="background:${m.sw}"></i><span>${nm(m.name)}<small>¥${priceRate(k)}/m²</small></span></button>`).join('');
  return `<section><h3>${tr('房间','Room')}</h3>
    <div class="form"><label class="full">${tr('名称','Name')}<input id="rName" value="${esc(nm(st.name))}"></label></div>
    <div class="stats mt">
      <div><small>${tr('使用面积','Floor area')}</small><span class="big">${fmt(a)}</span> m²</div>
      <div><small>${tr('周长','Perimeter')}</small><span class="big">${fmt(perim(r.poly),1)}</span> m</div>
      <div><small>${tr('开间','Width')}</small><span class="big">${x1-x0}</span> mm</div>
      <div><small>${tr('进深','Depth')}</small><span class="big">${y1-y0}</span> mm</div></div>
    ${zone ? `<div class="merged-box" style="margin-bottom:8px"><b>${ico('link')}${tr('已与相邻房间拆墙打通','Connected open-plan zone')}</b><div class="merged-row"><span>${zone.rooms.map(x => esc(nm(state.rooms[x.id].name))).join(' + ')}</span><span>${fmt(zone.area)} m²</span></div></div>` : ''}
    <div class="muted">${tr(`墙面面积（层高 2.8m，未扣门窗）约 ${fmt(perim(r.poly)*2.8,1)} m²`, `Wall area (2.8m ceiling, openings not deducted) ≈ ${fmt(perim(r.poly)*2.8,1)} m²`)}</div></section>
  <section><h3>${tr('地面材料','Flooring')}</h3><div class="mats">${mats}</div>
    <div class="total"><span>${tr('材料估价','Estimated cost')}</span><b>${yen(flooring(st.mat,a).c)}</b></div></section>
  ${r.counted===false?'':`<div class="actions"><button class="btn" id="roomElevation">${tr('墙面立面 / 点位','Elevation / fixtures')}</button><button class="btn" id="roomCeiling">${tr('吊顶','Ceiling')}</button></div>`}
  ${r.counted===false?'':`<section><h3>${tr('硬装材质','Surface finishes')}</h3>
    <div class="form"><label class="full">${tr('施工面','Surface')}<select id="finishTarget">
      <option value="floor">${tr('地面','Floor')}</option><option value="ceiling">${tr('顶面','Ceiling')}</option>
      ${r.poly.map(([x,y],i)=>{const [X,Y]=r.poly[(i+1)%r.poly.length];return `<option value="w${i}">${tr('墙面','Wall')} ${i+1} · ${Math.round(Math.hypot(X-x,Y-y))} mm</option>`;}).join('')}
    </select></label><label class="full">${tr('材质','Material')}<select id="finishMaterial"></select></label></div>
    <div class="actions"><button class="btn" id="finishApply">${tr('应用材质','Apply')}</button>
      <button class="btn" id="finishCopy">${tr('吸取材质','Pick up finish')}</button>
      <button class="btn" id="finishBrush">${tr('刷到所选面','Paint selected surface')}</button></div>
    <div class="muted" id="finishStatus"></div>
  </section>`}
  <section><h3>${tr('房间内家具','Furniture in room')} <small>${tr(`${inside.length} 件 · ${yen(inside.reduce((s,f) => s + priceOf(f), 0))}`, `${inside.length} items · ${yen(inside.reduce((s,f) => s + priceOf(f), 0))}`)}</small></h3>
    ${inside.map(f => `<div class="irow ${clashIds.has(f.id) ? 'clash' : ''}" data-focus="${f.id}"><span class="sw" style="background:${esc(f.color)}"></span><span class="nm">${esc(nm(f.name))}</span><small>${f.w}×${f.d}</small></div>`).join('') || `<div class="muted">${tr('暂无','None')}</div>`}
    <div class="actions">${inside.length ? `<button class="btn" data-act="roomFurn">${tr('全部选中','Select all')}</button>` : ''}
      <button class="btn" data-act="roomReset">${ico('reset')}${tr('恢复默认名称与地面','Reset name & floor')}</button>
      <button class="btn" data-act="home">${tr('← 返回总览','← Back to overview')}</button></div></section>`;
}
let finishClipboard=null, lastFinishTarget='floor';
function bindRoomPanel(){
  const id = ui.sel.id;
  const elevation=$('#roomElevation'),ceiling=$('#roomCeiling');
  if(elevation)elevation.onclick=()=>openElevation(id);
  if(ceiling)ceiling.onclick=()=>openCeiling(id);
  $('#rName').onchange = e => mutate(() => state.rooms[id].name = e.target.value.trim() || state.rooms[id].name);
  document.querySelectorAll('#panel [data-mat]').forEach(b => b.onclick = () => mutate(() => state.rooms[id].mat = b.dataset.mat));
  const target=$('#finishTarget');
  if(!target)return;
  const material=$('#finishMaterial'),room=ROOMS.find(r=>r.id===id),focus=$('#finishFocus');
  const kind=()=>target.value.startsWith('w')?'wall':target.value;
  const edge=()=>+target.value.slice(1);
  const selected=()=>{
    const config=state.rooms[id];
    if(kind()==='wall')return config.walls?.[edge()]||'paint';
    return kind()==='floor'?config.mat:(config.ceiling||'');
  };
  function refresh(){
    const finishes=kind()==='floor'?MATS:FINISHES;
    material.innerHTML=(kind()==='ceiling'?`<option value="">${tr('原始顶面（不计价）','Original ceiling (excluded)')}</option>`:'')+
      Object.entries(finishes).map(([key,m])=>`<option value="${key}">${tr(m.name,m.en||nm(m.name))} · ¥${priceRate(key)}/m²</option>`).join('');
    material.value=selected();
    const label=finishClipboard?.key && (MATS[finishClipboard.key]||FINISHES[finishClipboard.key]);
    $('#finishStatus').textContent=finishClipboard
      ? tr('已吸取：','Picked up: ')+(label?tr(label.name,label.en||nm(label.name)):tr('原始顶面','Original ceiling')):'';
    $('#finishBrush').disabled=finishClipboard?.kind!==kind();
    focus.setAttribute('visibility',kind()==='wall'?'visible':'hidden');
    if(kind()==='wall'){
      const [x,y]=room.poly[edge()],[X,Y]=room.poly[(edge()+1)%room.poly.length];
      for(const [k,v] of Object.entries({x1:x,y1:y,x2:X,y2:Y}))focus.setAttribute(k,v);
    }
  }
  function apply(key){
    const surface=kind(),index=edge();
    lastFinishTarget=target.value;
    mutate(()=>{
      const config=state.rooms[id];
      if(surface==='floor')config.mat=key;
      else if(surface==='ceiling'){
        if(key)config.ceiling=key;
        else delete config.ceiling;
      }else{
        config.walls||={};
        if(key!=='paint')config.walls[index]=key;
        else delete config.walls[index];
      }
    });
  }
  if([...target.options].some(o=>o.value===lastFinishTarget))target.value=lastFinishTarget;
  target.onchange=()=>{lastFinishTarget=target.value;refresh();};
  $('#finishApply').onclick=()=>apply(material.value);
  $('#finishCopy').onclick=()=>{finishClipboard={kind:kind(),key:selected()};refresh();};
  $('#finishBrush').onclick=()=>{if(finishClipboard?.kind===kind())apply(finishClipboard.key);};
  refresh();
}

const SWATCHES = ['#ffffff','#efe6d8','#e2cfb4','#d6b99a','#a57c56','#c9d6df','#c3cbd6','#d8c7dc','#b7c4b0','#9dbb8c','#cfc6b8','#8a7a5e','#4a4f55','#1f1d1b'];
function furnPanel(f){
  const r = isOutside(f) ? null : roomAt(f.cx, f.cy), custom = f.type === 'custom' || f.type === 'customround', lk = f.locked ? 'disabled' : '';
  const clashWith = collisions().filter(p => p.includes(f.id)).map(p => getF(p[0] === f.id ? p[1] : p[0])).filter(Boolean);
  const btn = (act, icon, label, on) => `<button class="btn ${on ? 'on' : ''}" data-act="${act}" title="${label}" aria-label="${label}">${ico(icon)}</button>`;
  const pad = Math.max(f.w, f.d)*.1;
  return `<section><div class="fhead"><div class="fthumb"><svg viewBox="${-f.w/2-pad} ${-f.d/2-pad} ${f.w+2*pad} ${f.d+2*pad}">${f.flip ? `<g transform="scale(-1 1)">${furnSVG(f.type,f.w,f.d,f.color)}</g>` : furnSVG(f.type,f.w,f.d,f.color)}</svg></div>
      <div><b>${esc(nm(f.name))}</b><small>${f.w} × ${f.d} mm · ${yen(priceOf(f))}</small>${f.locked ? `<span class="tag">${ico('lock')}${tr('已锁定','Locked')}</span>` : ''}</div></div>
    <h3>${tr('家具属性','Furniture')}</h3>
    ${isOutside(f) ? `<div class="alert">${ico('warn')}<span>${tr('这件家具在户型外','This item is outside the plan')}</span><button class="btn" data-act="rescueOne">${tr('移回','Bring back')}</button></div>` : ''}
    ${clashWith.length ? `<div class="alert">${ico('warn')}<span>${tr('与以下家具重叠：','Overlaps: ')}${clashWith.map(g => esc(nm(g.name))).join('、')}</span></div>` : ''}
    <div class="form">
      <label class="full">${tr('名称','Name')}<input id="fName" value="${esc(nm(f.name))}"></label>
      <label>${tr('宽','Width')} (mm)<input type="number" id="fW" value="${f.w}" min="50" step="10" ${lk}></label>
      <label>${tr('深','Depth')} (mm)<input type="number" id="fD" value="${f.d}" min="50" step="10" ${lk}></label>
      <label>${tr('中心','Center')} X (mm)<input type="number" id="fX" value="${Math.round(f.cx)}" step="10" ${lk}></label>
      <label>${tr('中心','Center')} Y (mm)<input type="number" id="fY" value="${Math.round(f.cy)}" step="10" ${lk}></label>
      <label>${tr('旋转','Rotation')} (°)<input type="number" id="fR" value="${f.rot}" step="15" ${lk}></label>
      <label>${tr('单价','Unit price')} (¥)<input type="number" id="fP" value="${Math.round(priceOf(f))}" min="0" step="50"></label>
      ${custom ? `<label>${tr('高度','Height')} (mm)<input type="number" id="fH" value="${f.h || 800}" min="10" step="10"></label>` : ''}
      <label class="${custom ? '' : 'full'}">${tr('颜色','Color')}<input type="color" id="fC" value="${f.color}"></label>
    </div>
    <div class="swatches">${SWATCHES.map(c => `<button data-sw="${c}" class="${c === f.color ? 'on' : ''}" style="background:${c}" title="${c}"></button>`).join('')}</div>
    <div class="muted desc">${tr('占地','Footprint')} ${fmt(f.w*f.d/1e6)} m² · ${tr('位于','In')} ${r ? esc(nm(state.rooms[r.id].name)) : isOutside(f) ? tr('户型外','outside') : tr('墙边 / 门口','wall / doorway')}</div>
    <div class="iconrow">
      ${btn('rotL', 'rotL', tr('逆时针 90°（Shift+R）','Rotate left (Shift+R)'))}${btn('rotR', 'rotR', tr('顺时针 90°（R）','Rotate right (R)'))}
      ${btn('flip', 'flip', tr('左右镜像（H）','Mirror (H)'), f.flip)}${btn('lock', f.locked ? 'lock' : 'unlock', tr('锁定 / 解锁（L）','Lock / unlock (L)'), f.locked)}
      ${btn('front', 'front', tr('置于顶层','Bring to front'))}${btn('toBack', 'back', tr('置于底层','Send to back'))}
    </div>
    <div class="actions">
      <button class="btn" data-act="alignWall" title="${tr('自动旋转并平行贴齐最近墙面 (W)','Rotate parallel & snap flush to nearest wall (W)')}">${ico('wall')}${tr('平行贴墙','Snap to wall')}</button>
      <button class="btn" data-act="dup">${ico('copy')}${tr('复制','Duplicate')}</button>
      <button class="btn" data-act="resetItem">${ico('reset')}${tr('恢复默认','Reset item')}</button>
      <button class="btn" data-act="zoom">${ico('target')}${tr('定位','Zoom to')}</button>
      <button class="btn danger" data-act="del">${ico('trash')}${tr('删除','Delete')}</button>
      <button class="btn" data-act="home">${tr('← 返回','← Back')}</button>
    </div></section>
  <section class="muted small">${tr('拖动家具移动（会对齐其他家具并显示参考线）；拖上方圆点旋转、右下角方块改尺寸；Shift+点击可多选，右键查看更多操作。', 'Drag to move (snaps to other items with guides); drag the top dot to rotate, the corner square to resize; Shift+click to multi-select, right-click for more.')}</section>`;
}
function bindFurnPanel(f){
  const upd = (fn) => mutate(() => { const g = getF(f.id); if (g) fn(g); });
  const num = (id, fn) => { const el = $(id); if (el) el.onchange = e => { const v = parseFloat(e.target.value); if (!isNaN(v)) upd(g => fn(g, v)); }; };
  $('#fName').onchange = e => upd(g => g.name = e.target.value.trim() || g.name);
  num('#fW', (g,v) => g.w = Math.max(50, Math.round(v)));
  num('#fD', (g,v) => g.d = Math.max(50, Math.round(v)));
  num('#fX', (g,v) => g.cx = v); num('#fY', (g,v) => g.cy = v); num('#fR', (g,v) => g.rot = norm(v));
  num('#fP', (g,v) => g.price = Math.max(0, Math.round(v)));
  num('#fH', (g,v) => g.h = Math.max(10, Math.round(v)));
  $('#fC').onchange = e => upd(g => g.color = e.target.value);
  document.querySelectorAll('#panel [data-sw]').forEach(b => b.onclick = () => upd(g => g.color = b.dataset.sw));
}
function multiPanel(items){
  const [x0,y0,x1,y1] = groupBox(items), btn = (act, icon, label) => `<button class="btn" data-act="${act}" title="${label}" aria-label="${label}">${ico(icon)}</button>`;
  const lockedAll = items.every(f => f.locked), cost = items.reduce((a, f) => a + priceOf(f), 0);
  return `<section><h3>${tr(`已选 ${items.length} 件家具`, `${items.length} items selected`)}</h3>
    <div class="stats"><div><small>${tr('整体尺寸','Group size')}</small><span class="big mid">${Math.round(x1-x0)} × ${Math.round(y1-y0)}</span></div>
      <div><small>${tr('参考价合计','Reference total')}</small><span class="big mid">${yen(cost)}</span></div></div>
    <div class="lbl">${tr('对齐','Align')}</div>
    <div class="iconrow">${btn('al','al',tr('左对齐','Align left'))}${btn('ac','ac',tr('水平居中','Align centers horizontally'))}${btn('ar','ar',tr('右对齐','Align right'))}${btn('at','at',tr('顶对齐','Align top'))}${btn('am','am',tr('垂直居中','Align middles'))}${btn('ab','ab',tr('底对齐','Align bottom'))}</div>
    <div class="lbl">${tr('分布 · 尺寸 · 变换','Distribute · size · transform')}</div>
    <div class="iconrow">${btn('dh','dh',tr('水平等距分布','Distribute horizontally'))}${btn('dv','dv',tr('垂直等距分布','Distribute vertically'))}${btn('match','size',tr('统一为主选中项的尺寸','Match size of the primary item'))}${btn('rotL','rotL',tr('整组逆时针 90°','Rotate group left'))}${btn('rotR','rotR',tr('整组顺时针 90°','Rotate group right'))}${btn('flip','flip',tr('镜像','Mirror'))}</div>
    <div class="actions">
      <button class="btn" data-act="lock">${ico(lockedAll ? 'unlock' : 'lock')}${lockedAll ? tr('解锁','Unlock') : tr('锁定','Lock')}</button>
      <button class="btn" data-act="dup">${ico('copy')}${tr('复制','Duplicate')}</button>
      <button class="btn" data-act="zoom">${ico('target')}${tr('定位','Zoom to')}</button>
      <button class="btn danger" data-act="del">${ico('trash')}${tr('删除','Delete')}</button>
      <button class="btn" data-act="home">${tr('取消选择','Deselect')}</button></div></section>
  <section><h3>${tr('选中项','Selection')}</h3>
    ${items.map(f => `<div class="irow ${f.id === ui.sel.id ? 'on' : ''}" data-focus="${f.id}"><span class="sw" style="background:${esc(f.color)}"></span><span class="nm">${f.locked ? ico('lock') + ' ' : ''}${esc(nm(f.name))}</span><small>${f.w}×${f.d}</small></div>`).join('')}
    <div class="muted note">${tr('高亮项为主选中项（统一尺寸的基准）。Shift+点击可增减选择。','The highlighted item is primary (used by Match size). Shift+click to add/remove.')}</div></section>`;
}

/* ======================= 风格方案：一键统一家具配色与地面 ======================= */
const STYLES = [
  {id:'natural', zh:'原木', en:'Natural Oak', soft:'#cdbfa8', wood:'#d9bf98', textile:'#e7dccd', pop:'#9db08a', floor:['wood', 'wood']},
  {id:'cream', zh:'奶油', en:'Cream', soft:'#efe3cf', wood:'#e8dcc6', textile:'#f5ecdc', pop:'#d9b99a', floor:['tile800', 'wood']},
  {id:'nordic', zh:'北欧', en:'Nordic', soft:'#c9d3da', wood:'#e2d3bc', textile:'#dfe6ea', pop:'#8fa8ba', floor:['wood', 'wood']},
  {id:'industrial', zh:'工业', en:'Industrial', soft:'#6b6b6e', wood:'#8a6f5a', textile:'#7b7f84', pop:'#c0623a', floor:['terrazzo', 'walnut']},
  {id:'chinese', zh:'新中式', en:'New Chinese', soft:'#c2ae93', wood:'#6b4f3a', textile:'#e8dfc8', pop:'#8a3b2e', floor:['marble', 'walnut']},
  {id:'morandi', zh:'莫兰迪', en:'Morandi', soft:'#a3b1a8', wood:'#cbbfb2', textile:'#c4b8c9', pop:'#b8a0a0', floor:['tile800', 'carpet']},
];
const SOFT_T = new Set(['sofa','cornersofa','beanbag','bed','baycushion','bench','chair','barstool','officechair']);
const WOOD_T = new Set(['wardrobe','cabinet','shoecab','dresser','desk','bookshelf','nightstand','coffeetable','tvstand','table','roundtable','sidetable','chest','crib']);
const BED_ROOMS = /master|child|kid|elder|bedroom|study|closet|bed/;
const LIVE_ROOMS = /living|dining|hall|studio/;
function applyStyle(id){
  const st = STYLES.find(s => s.id === id); if (!st) return;
  mutate(() => {
    state.furniture.forEach(f => {
      if (f.type === 'armchair') f.color = st.pop;
      else if (SOFT_T.has(f.type)) f.color = st.soft;
      else if (WOOD_T.has(f.type)) f.color = st.wood;
      else if (f.type === 'rug' || f.type === 'curtain') f.color = st.textile;
    });
    ROOMS.forEach(r => { if (r.counted === false) return;
      if (BED_ROOMS.test(r.id)) state.rooms[r.id].mat = st.floor[1]; else if (LIVE_ROOMS.test(r.id)) state.rooms[r.id].mat = st.floor[0]; });
    state.style = id;
  });
  toast(tr(`已应用「${st.zh}」风格：家具配色与客厅 / 卧室地面已更新`, `Applied "${st.en}": furniture colors and living / bedroom floors updated`), {label:tr('撤销', 'Undo'), fn:undo});
}
const stylesHTML = () => `<div class="styles">${STYLES.map(s => `<button class="stcard ${state.style === s.id ? 'on' : ''}" data-style="${s.id}" title="${tr('应用风格', 'Apply style')}">
  <span class="stsw">${[s.soft, s.wood, s.textile, s.pop, MATS[s.floor[0]].sw].map(c => `<i style="background:${c}"></i>`).join('')}</span><b>${tr(s.zh, s.en)}</b></button>`).join('')}</div>`;

/* ======================= 一键套装摆放 ======================= */
function applySet(setId){
  const set = SETS.find(s => s.id === setId);
  if (!set) return;
  // 目标房间：已选房间优先，否则最大计入面积房间
  const targetRoom = (() => {
    if (ui.sel?.kind === 'room') return ROOMS.find(r => r.id === ui.sel.id);
    return ROOMS.filter(r => r.counted !== false).sort((a, b) => area(b.poly) - area(a.poly))[0];
  })();
  if (!targetRoom) return toast(tr('请先选择房间', 'Select a room first'));
  const b = bbox(targetRoom.poly);
  const cx = (b[0]+b[2])/2, cy = (b[1]+b[3])/2;
  const before = snap();
  let count = 0;
  const rotate = set.id === 'balcony' && b[3]-b[1] > b[2]-b[0];
  set.items.forEach(si => {
    const found = findItem(si.n);
    if (!found) return;
    const [fci, fii] = found;
    const it = libAll()[fci].items[fii];
    const fx = Math.round((cx + (rotate ? -si.dy : si.dx)) / 10) * 10;
    const fy = Math.round((cy + (rotate ? si.dx : si.dy)) / 10) * 10;
    const item = F(it[0], it[1], fx, fy, it[2], it[3], (si.r ?? 0) + (rotate ? 90 : 0), it[4]);
    if (!inPoly(fx, fy, targetRoom.poly)) return;
    if (['study','balcony'].includes(set.id) && !corners(item).every(p => inPoly(...p, targetRoom.poly))) return;
    state.furniture.push(item);
    count++;
  });
  if (!count) { toast(tr('当前房间太小，无法摆放套装', 'Room is too small for this set')); return; }
  commit(before);
  renderAll();
  toast(tr(`已摆放「${nm(set.zh)}」(${count} 件)`, `Applied "${nm(set.en)}" (${count} items)`), {label:tr('撤销', 'Undo'), fn:undo});
}
function buildSets(){
  const el = $('#libSets'); if (!el) return;
  el.innerHTML = SETS.map(s => `<button class="set-btn" data-set="${s.id}">${tr(s.zh, s.en)}</button>`).join('');
  document.querySelectorAll('#libSets [data-set]').forEach(b => b.onclick = () => applySet(b.dataset.set));
}

/* ======================= 命令面板（Ctrl+K） ======================= */
let cmdItems = [], cmdSel = 0;
function cmdSource(){
  // 中英文名都参与搜索，与当前界面语言无关（中文界面下也能搜 "sofa"）
  const EN = s => NAMES_EN[s] ?? s;
  const A = (icon, zh, en, run, key = '') => ({g:tr('命令', 'Actions'), icon, zh, en, run, key});
  const items = [
    A('box', '切换 2D / 3D', 'Toggle 2D / 3D', () => setView(is3D() ? '2d' : '3d'), 'T'),
    A('grid', '打开户型库', 'Open floor plan gallery', openPlans),
    A('edit', '上传户型图 / 绘制户型', 'Upload or draw floor plan', () => openDraft()),
    A('reset', '重置…', 'Reset…', openReset),
    A('kbd', '快捷键与操作', 'Shortcuts & controls', openHelp, '?'),
    A('plus', '新建自定义家具', 'New custom item', openCustom),
    A('wall', '平行贴齐最近墙面', 'Snap parallel to nearest wall', alignToWallSel, 'W'),
    A('plus', '添加工程与辅材增项', 'Add custom quote work item', () => openExtraEditor()),
    A('coin', '材料单价与损耗设置', 'Material unit prices & waste', editRates),
    A('file', '同户型方案对比', 'Compare saved designs', compareDesigns),
    A('fit', '适应窗口', 'Fit to window', fitView, 'F'),
    A('cursor', '全选家具', 'Select all furniture', selectAll, 'Ctrl A'),
    A('marquee', '框选工具', 'Box select tool', () => setTool('marquee'), 'B'),
    A('ruler', '测量工具', 'Measure tool', () => setTool('measure'), 'M'),
    A('wall', '拆改墙体', 'Demolish walls', () => setTool('demolish'), 'X'),
    A('note', '文字标注', 'Text note tool', () => setTool('note'), 'N'),
    A(curTheme() === 'dark' ? 'sun' : 'moon', curTheme() === 'dark' ? '切换为亮色主题' : '切换为暗色主题', curTheme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme', () => setTheme(curTheme() === 'dark' ? 'light' : 'dark')),
    A('eye', ui.layers.furn ? '隐藏家具图层' : '显示家具图层', ui.layers.furn ? 'Hide furniture layer' : 'Show furniture layer', () => setLayer('furn', !ui.layers.furn)),
    A('warn', ui.layers.collide ? '关闭碰撞检查' : '开启碰撞检查', ui.layers.collide ? 'Turn off collision check' : 'Turn on collision check', () => setLayer('collide', !ui.layers.collide)),
    A('download', '导出图片', 'Export image', exportPNG), A('download', '导出报价清单 CSV', 'Export quote CSV', exportCSV),
    A('download', '导出方案 JSON', 'Export plan JSON', () => $('#exportJson').click()), A('file', '打印平面图', 'Print plan', () => window.print()),
    A('copy', '复制分享链接', 'Copy share link', () => $('#shareLink').click()), A('full', '全屏', 'Fullscreen', toggleFullscreen, 'Shift F'),
    A('trash', '清空布置', 'Clear layout', clearLayout),
  ];
  STYLES.forEach(s => items.push({g:tr('风格', 'Styles'), icon:'palette', zh:`应用风格：${s.zh}`, en:`Apply style: ${s.en}`, run:() => applyStyle(s.id)}));
  SETS.forEach(s => items.push({g:tr('套装', 'Sets'), icon:'grid', zh:`摆放套装：${s.zh}`, en:`Apply set: ${s.en}`, run:() => applySet(s.id)}));
  PLANS.forEach(p => items.push({g:tr('户型', 'Plans'), icon:'home', zh:`切换户型：${p.name}`, en:`Switch plan: ${p.en}`, run:() => setPlan(p.id), key:p.id === PLAN.id ? tr('当前', 'current') : ''}));
  ROOMS.forEach(r => items.push({g:tr('房间', 'Rooms'), icon:'target', zh:`定位房间：${state.rooms[r.id].name}`, en:`Go to room: ${EN(state.rooms[r.id].name)}`,
    run:() => { select({kind:'room', id:r.id}); if (is3D()) window.View3D.flyToRoom(r.id); else zoomToBox(bbox(r.poly), 400); }, key:`${fmt(area(r.poly), 1)} m²`}));
  libAll().forEach(c => c.items.forEach(it => items.push({g:tr('添加家具', 'Add furniture'), icon:'plus', zh:`添加：${it[1]}`, en:`Add: ${EN(it[1])}`, run:() => {
    const p = ui.sel?.kind === 'room' ? (b => ({x:(b[0]+b[2])/2, y:(b[1]+b[3])/2}))(bbox(ROOMS.find(r => r.id === ui.sel.id).poly))
      : is3D() ? (r => window.View3D.groundAt(r.left + r.width/2, r.top + r.height/2))($('#stage').getBoundingClientRect()) : null;
    addItem(it, p?.x ?? view.x0 + svg.clientWidth/2/view.s, p?.y ?? view.y0 + svg.clientHeight/2/view.s); }, key:`${it[2]}×${it[3]}`})));
  state.furniture.forEach(f => items.push({g:tr('已摆放', 'Placed'), icon:'target', zh:`定位：${f.name}`, en:`Locate: ${EN(f.name)}`, run:() => focusItem(f.id), key:`${f.w}×${f.d}`}));
  return items;
}
function openCmd(){
  closeCtx(); closeDialog();
  cmdItems = cmdSource(); $('#cmd').hidden = false;
  const inp = $('#cmdIn'); inp.value = ''; renderCmd(); inp.focus();
}
function closeCmd(){ $('#cmd').hidden = true; }
function renderCmd(){
  const q = $('#cmdIn').value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean);
  const hay = it => (it.zh + ' ' + it.en + ' ' + s2t(it.zh)).toLowerCase();
  let list = cmdItems.map((it, i) => ({it, i, h:hay(it)})).filter(o => words.every(w => o.h.includes(w)));
  if (!q) list = list.filter(o => o.it.g === tr('命令', 'Actions') || o.it.g === tr('风格', 'Styles'));
  // 名称开头命中的排前面（如输入「沙发」时「添加：三人沙发」在「定位：…」之前不重要，开头匹配优先）
  list.sort((a, b) => (b.h.includes(':' + q) || b.h.includes('：' + q)) - (a.h.includes(':' + q) || a.h.includes('：' + q)) || a.i - b.i);
  list = list.slice(0, 80); cmdSel = Math.min(cmdSel, Math.max(0, list.length - 1));
  let g = '', s = '';
  list.forEach((o, n) => { if (o.it.g !== g){ g = o.it.g; s += `<div class="cmd-g">${esc(g)}</div>`; }
    s += `<button class="cmd-it ${n === cmdSel ? 'on' : ''}" data-ci="${o.i}" data-n="${n}" role="option">${ico(o.it.icon)}<span>${esc(tr(o.it.zh, o.it.en))}</span>${o.it.key ? `<kbd>${esc(o.it.key)}</kbd>` : ''}</button>`; });
  $('#cmdList').innerHTML = s || `<div class="cmd-empty">${tr('没有匹配的结果', 'No results')}</div>`;
  $('#cmdList .cmd-it.on')?.scrollIntoView({block:'nearest'});
}
function runCmd(i){ const it = cmdItems[i]; closeCmd(); if (it) it.run(); }
$('#cmdIn').addEventListener('input', () => { cmdSel = 0; renderCmd(); });
$('#cmdIn').addEventListener('keydown', e => {
  const n = $('#cmdList').querySelectorAll('.cmd-it').length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % Math.max(1, n); renderCmd(); }
  else if (e.key === 'Enter'){ e.preventDefault(); const b = $('#cmdList .cmd-it.on'); if (b) runCmd(+b.dataset.ci); }
  else if (e.key === 'Escape'){ e.preventDefault(); closeCmd(); }
});
$('#cmdList').addEventListener('click', e => { const b = e.target.closest('.cmd-it'); if (b) runCmd(+b.dataset.ci); });
$('#cmdList').addEventListener('pointermove', e => { const b = e.target.closest('.cmd-it'); if (b && +b.dataset.n !== cmdSel){ cmdSel = +b.dataset.n; $('#cmdList .cmd-it.on')?.classList.remove('on'); b.classList.add('on'); } });
$('#cmd').addEventListener('pointerdown', e => { if (e.target.id === 'cmd') closeCmd(); });
$('#cmdBtn').onclick = () => openCmd();

/* ======================= 文字标注 ======================= */
const getNote = id => (state.notes || []).find(n => n.id === id);
function openNoteEditor(note, at){
  const cur = note || {text:'', color:'accent', size:1};
  openDialog({title:note ? tr('编辑标注', 'Edit note') : tr('添加标注', 'Add note'), body:`
    <div class="form"><label class="full">${tr('文字（最多 40 字）', 'Text (max 40 chars)')}<input id="nT" maxlength="40" value="${esc(cur.text)}" placeholder="${tr('如：此处预留插座 / 吊顶高度 2.6m', 'e.g. outlet here / ceiling 2.6m')}"></label></div>
    <div class="lbl">${tr('颜色', 'Color')}</div><div class="chiprow" id="nC">${Object.entries(NOTE_COLORS).map(([k, [bg]]) => `<button class="btn chip ${cur.color === k ? 'on' : ''}" data-c="${k}"><i class="ndot" style="background:${bg}"></i>${tr({accent:'朱红', teal:'青绿', ink:'墨色', paper:'纸白'}[k], {accent:'Vermilion', teal:'Teal', ink:'Ink', paper:'Paper'}[k])}</button>`).join('')}</div>
    <div class="lbl">${tr('字号', 'Size')}</div><div class="chiprow" id="nS">${[[0.8, '小', 'S'], [1, '中', 'M'], [1.4, '大', 'L']].map(([v, zh, en]) => `<button class="btn chip ${cur.size === v ? 'on' : ''}" data-s="${v}">${tr(zh, en)}</button>`).join('')}</div>`,
    onOpen:() => ['#nC', '#nS'].forEach(g => $(g).onclick = e => { const b = e.target.closest('.btn'); if (!b) return; $(g).querySelectorAll('.btn').forEach(x => x.classList.toggle('on', x === b)); }),
    actions:[...(note ? [{label:tr('删除', 'Delete'), cls:'danger left', fn:() => deleteNote(note.id)}] : []), {label:tr('取消', 'Cancel')},
      {label:tr('保存', 'Save'), cls:'primary', fn:() => {
        const text = $('#nT').value.trim(); if (!text){ toast(tr('请输入标注文字', 'Enter some text')); return false; }
        const color = $('#nC .on')?.dataset.c || 'accent', size = +($('#nS .on')?.dataset.s || 1);
        if (note) mutate(() => Object.assign(getNote(note.id), {text, color, size}));
        else { const n = {id:uid(), x:Math.round(at.x), y:Math.round(at.y), text, color, size}; mutate(() => (state.notes ||= []).push(n)); select({kind:'note', id:n.id}); }
      }}]});
}
function deleteNote(id){ ui.sel = null; mutate(() => state.notes = state.notes.filter(n => n.id !== id)); toast(tr('已删除标注', 'Note deleted'), {label:tr('撤销', 'Undo'), fn:undo}); }
function notePanel(n){
  return `<section><h3>${tr('文字标注', 'Note')}</h3>
    <div class="notecard" style="--nb:${NOTE_COLORS[n.color][0]};--nf:${NOTE_COLORS[n.color][1]}">${esc(n.text)}</div>
    <div class="muted desc">${tr('位置', 'Position')} X ${n.x} · Y ${n.y} mm · ${tr('拖动可移动，双击可编辑', 'drag to move, double-click to edit')}</div>
    <div class="actions"><button class="btn" data-act="editNote">${ico('note')}${tr('编辑', 'Edit')}</button>
      <button class="btn danger" data-act="delNote">${ico('trash')}${tr('删除', 'Delete')}</button>
      <button class="btn" data-act="home">${tr('← 返回总览', '← Back')}</button></div></section>`;
}

// 面板 / 浮动工具条 / 右键菜单共用的操作表
const ACT = {
  rotR:() => rotateSel(90), rotL:() => rotateSel(-90), flip:flipSel, lock:lockSel, dup:duplicateSel, del:deleteSel,
  copy:() => copySel(false), cut:() => copySel(true), paste:() => paste(ui.ctxAt), front:() => orderSel(true), toBack:() => orderSel(false),
  resetItem:resetItemSel, zoom:zoomSel, match:matchSizeSel, selAll:selectAll,
  al:() => alignSel('l'), ac:() => alignSel('c'), ar:() => alignSel('r'), at:() => alignSel('t'), am:() => alignSel('m'), ab:() => alignSel('b'),
  dh:() => distributeSel('h'), dv:() => distributeSel('v'),
  home:() => select(null), done:() => { select(null); closeDrawers(); }, prop:() => drawer('panel', true),
  rescue:() => rescueOutside(), rescueOne:() => rescueOutside(selIds()), clash:() => { const ids = [...new Set(collisions().flat())]; selectIds(ids); if (ids.length) zoomSel(); },
  clearFurn:clearLayout, reset:() => openReset(), help:() => openHelp(), csv:exportCSV, custom:() => openCustom(), fit:() => fitView(),
  roomFurn:() => { const r = ROOMS.find(r => r.id === (ui.sel?.kind === 'room' ? ui.sel.id : ui.ctxRoom)); if (r) selectIds(state.furniture.filter(f => inPoly(f.cx, f.cy, r.poly)).map(f => f.id)); },
  roomSel:() => select({kind:'room', id:ui.ctxRoom}),
  defaults:() => { mutate(() => state.furniture = freshWork(PLAN).furniture); toast(tr('已恢复推荐布置', 'Recommended layout restored'), {label:tr('撤销', 'Undo'), fn:undo}); },
  cmd:() => openCmd(), plans:() => openPlans(), addNote:() => openNoteEditor(null, ui.ctxAt),
  editNote:() => { const n = getNote(ui.sel?.id); if (n) openNoteEditor(n); }, delNote:() => { if (ui.sel?.kind === 'note') deleteNote(ui.sel.id); },
  style:el => applyStyle(el.dataset.style),
  roomReset:() => { const id = ui.sel?.kind === 'room' && ui.sel.id, r = ROOMS.find(r => r.id === id); if (r) mutate(() => state.rooms[id] = {name:r.name, mat:r.mat}); },
  alignWall:() => alignToWallSel(),
};
function runAct(el){ const a = el.dataset.act; if (ACT[a]){ ACT[a](el); return true; } return false; }
// 事件委托：面板内容每次重绘，不必逐个绑定
$('#panel').addEventListener('click', e => {
  const t = e.target;
  const tab = t.closest('[data-tab]'); if (tab){ ui.tab = tab.dataset.tab; saveUI(); if (ui.sel) select(null); else renderPanel(); $('#panel').scrollTop = 0; return; }
  const lk = t.closest('[data-lockid]'); if (lk){ e.stopPropagation(); const f = getF(lk.dataset.lockid); if (f) mutate(() => { if (f.locked) delete f.locked; else f.locked = true; }); return; }
  const ee = t.closest('[data-extra-edit]'); if (ee){ const it = (state.extras||[]).find(x => x.id === ee.dataset.extraEdit); if (it) openExtraEditor(it); return; }
  const ed = t.closest('[data-extra-del]'); if (ed){ mutate(() => state.extras = (state.extras||[]).filter(x => x.id !== ed.dataset.extraDel)); return; }
  const act = t.closest('[data-act]'); if (act){ runAct(act); return; }
  const st = t.closest('[data-style]'); if (st){ applyStyle(st.dataset.style); return; }
  const fo = t.closest('[data-focus]'); if (fo) focusItem(fo.dataset.focus);
});
$('#fab').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) runAct(b); });
$('#emptyHint').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) runAct(b); });

/* 门窗属性：门可换开启方向 / 铰链侧（写入 state.open，随方案保存并同步 3D）；窗可调窗台高 */
function openingPanel(sel){
  const isDoor = sel.kind === 'door';
  const d = isDoor ? DOORS[sel.id] : SLIDES[sel.id];
  const [x0,y0,x1,y1] = d.rect, ax = d.axis || d.rect?.axis;
  const w = Math.round(d.len || (ax ? wallFrame(ax).len : Math.max(x1-x0, y1-y0)));
  return `<section><h3>${isDoor ? tr('平开门','Swing Door') : tr('推拉门','Sliding Door')}</h3>
    <div class="stats">
      <div><small>${tr('名称','Name')}</small><span class="val">${esc(nm(d.name || (isDoor ? '门' : '推拉门')))}</span></div>
      <div><small>${tr('洞口宽','Opening width')}</small><span class="big">${w}</span> mm</div></div>
    ${isDoor ? `<div class="actions">
      <button class="btn" id="oFlip">${tr('换开启方向','Flip swing')}</button>
      <button class="btn" id="oHinge">${tr('换铰链侧','Swap hinge')}</button>
      <button class="btn" id="oReset">${tr('重置','Reset')}</button></div>
    <div class="muted desc">${tr('调整会同步到 3D 场景与漫游碰撞，随方案自动保存，可撤销。','Changes sync to 3D and walk collision; autosaved and undoable.')}</div>` : ''}
    <div class="actions"><button class="btn" id="oback">${tr('← 返回总览','← Back')}</button></div></section>`;
}
function bindOpeningPanel(sel){
  const upd = fn => mutate(() => { state.open.d = state.open.d || {}; fn(state.open.d); });
  if (sel.kind === 'door'){
    $('#oFlip').onclick = () => upd(o => { const d = DOORS[sel.id];
      o[sel.id] = {h:[...d.h], c:[...d.c], o:[-d.o[0], -d.o[1]]}; });
    $('#oHinge').onclick = () => upd(o => { const d = DOORS[sel.id];
      const nh = [Math.round((d.h[0] + d.c[0] * d.len) * 100) / 100, Math.round((d.h[1] + d.c[1] * d.len) * 100) / 100];
      o[sel.id] = {h:nh, c:[-d.c[0], -d.c[1]], o:[...d.o]}; });
    $('#oReset').onclick = () => upd(o => { delete o[sel.id]; });
  }
  $('#oback').onclick = () => select(null);
}
function winPanel(i){
  const w = WINS[i], [x0,y0,x1,y1] = w.rect, ax = w.axis || w.rect?.axis;
  const wide = ax ? Math.round(wallFrame(ax).len) : Math.max(x1-x0, y1-y0);
  const tall = ax ? Math.round(ax[4]) : Math.min(x1-x0, y1-y0);
  return `<section><h3>${tr('窗','Window')}</h3>
    <div class="stats">
      <div><small>${tr('宽 × 高','W × H')}</small><span class="big">${wide}</span> × ${tall} mm</div>
      <div><small>${tr('窗台高','Sill height')}</small><span class="big">${Math.round(w.sill*100)}</span> cm</div></div>
    <div class="form mt">
      <label class="full">${tr('窗台高（同步 3D）','Sill height (syncs to 3D)')}
        <input type="range" id="wSill" min="0.3" max="1.8" step="0.05" value="${w.sill}"></label></div>
    <div class="actions">
      <button class="btn" id="wReset">${tr('重置','Reset')}</button>
      <button class="btn" id="wback">${tr('← 返回总览','← Back')}</button></div></section>`;
}
function bindWinPanel(i){
  $('#wSill').oninput = e => mutate(() => { state.open.w = state.open.w || {}; state.open.w[i] = +e.target.value; });
  $('#wReset').onclick = () => mutate(() => { state.open.w = state.open.w || {}; delete state.open.w[i]; });
  $('#wback').onclick = () => select(null);
}

/* ======================= 选择（支持多选） ======================= */
// ui.sel = {kind:'furn', id:主选中, ids:[全部选中]}；单选时 ids 可省略
const selIds = () => ui.sel?.kind === 'furn' ? (ui.sel.ids || [ui.sel.id]) : [];
const selItems = () => selIds().map(getF).filter(Boolean);
function select(sel){ ui.sel = sel; closeCtx(); renderSel(); renderPanel(); updateHeader(); }
function selectIds(ids, primary){
  ids = [...new Set(ids)].filter(id => getF(id));
  select(ids.length ? {kind:'furn', id:ids.includes(primary) ? primary : ids[ids.length-1], ids} : null);
}
function toggleSel(id){ const ids = selIds(); selectIds(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]); }
function selectAll(){ selectIds(state.furniture.map(f => f.id)); }
// 锁定的家具不参与移动 / 旋转 / 删除等操作
function movable(items){
  const n = items.filter(f => f.locked).length;
  if (n) toast(tr(`${n} 件家具已锁定，未作修改（L 解锁）`, `${n} locked item(s) left unchanged (L to unlock)`));
  return items.filter(f => !f.locked);
}

/* ======================= 编辑操作 ======================= */
function rotateSel(d){
  const items = movable(selItems()); if (!items.length) return;
  mutate(() => {
    if (items.length === 1){ items[0].rot = norm(items[0].rot + d); return; }
    // 多选：整组绕外包盒中心旋转
    const [x0,y0,x1,y1] = groupBox(items), cx = (x0+x1)/2, cy = (y0+y1)/2, a = d*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
    items.forEach(f => { const dx = f.cx-cx, dy = f.cy-cy; f.cx = Math.round(cx + dx*c - dy*s); f.cy = Math.round(cy + dx*s + dy*c); f.rot = norm(f.rot + d); });
  });
}
function deleteSel(){
  if (ui.sel?.kind === 'note') return deleteNote(ui.sel.id);
  const all = selItems(); if (!all.length) return;
  const items = movable(all); if (!items.length) return;
  const ids = new Set(items.map(f => f.id));
  ui.sel = null; mutate(() => state.furniture = state.furniture.filter(f => !ids.has(f.id)));
  toast(items.length === 1 ? tr(`已删除「${nm(items[0].name)}」`, `Deleted "${nm(items[0].name)}"`) : tr(`已删除 ${items.length} 件家具`, `Deleted ${items.length} items`),
    {label:tr('撤销', 'Undo'), fn:undo});
}
function flipSel(){ const items = movable(selItems()); if (items.length) mutate(() => items.forEach(f => { if (f.flip) delete f.flip; else f.flip = true; })); }
function lockSel(){
  const items = selItems(); if (!items.length) return;
  const lock = !items.every(f => f.locked);
  mutate(() => items.forEach(f => { if (lock) f.locked = true; else delete f.locked; }));
  toast(lock ? tr('已锁定：不会被误拖动或删除', 'Locked: protected from moves and deletes') : tr('已解锁', 'Unlocked'));
}
function orderSel(top){
  const ids = new Set(selIds()); if (!ids.size) return;
  mutate(() => { const a = state.furniture.filter(f => ids.has(f.id)), b = state.furniture.filter(f => !ids.has(f.id)); state.furniture = top ? [...b, ...a] : [...a, ...b]; });
}
// 恢复库中默认尺寸与颜色（自定义家具按「我的家具」中的定义）
function resetItemSel(){
  const items = movable(selItems()); if (!items.length) return;
  mutate(() => items.forEach(f => { const it = libItem(f); if (it){ f.w = it[2]; f.d = it[3]; f.color = it[4]; } delete f.flip; delete f.price; }));
  toast(tr('已恢复默认尺寸与颜色', 'Default size and color restored'));
}
// 对齐 / 分布 / 等尺寸（多选）：以外包盒为准，锁定的家具作为参照不动
function alignSel(mode){
  const all = selItems(); if (all.length < 2) return toast(tr('请先选择至少 2 件家具', 'Select at least 2 items first'));
  const items = movable(all), [x0,y0,x1,y1] = groupBox(all);
  mutate(() => items.forEach(f => { const {hw, hh} = aabb(f);
    if (mode === 'l') f.cx = x0 + hw; if (mode === 'r') f.cx = x1 - hw; if (mode === 'c') f.cx = (x0+x1)/2;
    if (mode === 't') f.cy = y0 + hh; if (mode === 'b') f.cy = y1 - hh; if (mode === 'm') f.cy = (y0+y1)/2;
    f.cx = Math.round(f.cx); f.cy = Math.round(f.cy); }));
}
function distributeSel(axis){
  const all = selItems(); if (all.length < 3) return toast(tr('等距分布需要至少 3 件家具', 'Distribute needs at least 3 items'));
  const h = axis === 'h', key = f => h ? f.cx - aabb(f).hw : f.cy - aabb(f).hh, size = f => h ? 2*aabb(f).hw : 2*aabb(f).hh;
  const items = [...all].sort((a, b) => key(a) - key(b)), first = items[0], last = items[items.length-1];
  const gap = (key(last) + size(last) - key(first) - items.reduce((a, f) => a + size(f), 0)) / (items.length - 1);
  if (items.some(f => f.locked)) return toast(tr('含锁定家具，无法分布', 'Cannot distribute locked items'));
  mutate(() => { let p = key(first);
    items.forEach(f => { const s = size(f); if (h) f.cx = Math.round(p + s/2); else f.cy = Math.round(p + s/2); p += s + gap; }); });
}
function matchSizeSel(){
  const main = getF(ui.sel?.id), items = movable(selItems()).filter(f => f !== main);
  if (!main || !items.length) return;
  mutate(() => items.forEach(f => { f.w = main.w; f.d = main.d; }));
  toast(tr(`已统一为 ${main.w} × ${main.d}`, `Matched to ${main.w} × ${main.d}`));
}
// 剪贴板：复制时记录相对整组中心的位置，粘贴到指针处（或在原位置偏移）
let clip = null;
function copySel(cut, quiet){
  const items = selItems(); if (!items.length) return;
  const [x0,y0,x1,y1] = groupBox(items);
  clip = {cx:(x0+x1)/2, cy:(y0+y1)/2, items:JSON.parse(JSON.stringify(items))};
  if (cut) deleteSel(); else if (!quiet) toast(tr(`已复制 ${items.length} 件 · Ctrl+V 粘贴`, `Copied ${items.length} · Ctrl+V to paste`));
}
function paste(at){
  if (!clip) return toast(tr('剪贴板为空：先选中家具按 Ctrl+C', 'Clipboard is empty — select items and press Ctrl+C'));
  const p = at || {x:clip.cx + 300, y:clip.cy + 300};
  if (!at){ clip.cx += 300; clip.cy += 300; }                 // 连续粘贴逐次错开
  const b = BOUNDS, news = clip.items.map(f => { const n = {...f, id:uid(), cx:Math.round(f.cx - clip.cx + p.x), cy:Math.round(f.cy - clip.cy + p.y)};
    delete n.locked; n.cx = Math.max(b.x, Math.min(b.x + b.w, n.cx)); n.cy = Math.max(b.y, Math.min(b.y + b.h, n.cy)); return n; });
  mutate(() => state.furniture.push(...news));
  selectIds(news.map(f => f.id));
}
function duplicateSel(){ if (!selIds().length) return; const keep = clip; copySel(false, true); paste(); clip = keep; }
function zoomToBox([x0,y0,x1,y1], pad = 700){
  if (is3D()) return;
  const W = svg.clientWidth, H = svg.clientHeight, w = x1-x0+2*pad, h = y1-y0+2*pad;
  view.s = Math.max(.012, Math.min(.4, Math.min(W/w, H/h)));
  view.x0 = (x0+x1)/2 - W/2/view.s; view.y0 = (y0+y1)/2 - H/2/view.s; applyView();
}
function zoomSel(){
  const items = selItems();
  if (items.length) return zoomToBox(groupBox(items));
  if (ui.sel?.kind === 'room') return zoomToBox(bbox(ROOMS.find(r => r.id === ui.sel.id).poly), 400);
  fitView();
}
function focusItem(id){
  const f = getF(id); if (!f) return;
  selectIds([id]);
  if (is3D()){ const r = roomAt(f.cx, f.cy); if (r) window.View3D.flyToRoom(r.id); }
  else zoomToBox(groupBox([f]), 1800);
}
// 把在户型外的家具移回：放到最大房间中央再推离墙体
function rescueOutside(ids){
  const lost = state.furniture.filter(f => (ids ? ids.includes(f.id) : true) && isOutside(f));
  if (!lost.length) return toast(tr('没有在户型外的家具', 'No furniture outside the plan'));
  const home = ROOMS.filter(r => r.counted !== false).sort((a, b) => area(b.poly) - area(a.poly))[0], [x0,y0,x1,y1] = bbox(home.poly);
  mutate(() => lost.forEach((f, i) => { f.cx = Math.round((x0+x1)/2 + (i % 4)*150); f.cy = Math.round((y0+y1)/2 + Math.floor(i/4)*150); pushOut(f); }));
  selectIds(lost.map(f => f.id));
  toast(tr(`已将 ${lost.length} 件家具移回「${nm(state.rooms[home.id].name)}」`, `Moved ${lost.length} item(s) back into "${nm(state.rooms[home.id].name)}"`));
}

// 放下 / 拖完的家具若压在墙 / 窗上，沿位移最小的方向推出，刚好贴墙。
// 只在家具中心原本所在的房间内推移，推不开（如家具比房间还大）就保持原位——宁可压墙，也不能被推到墙外「消失」
function pushOut(f){
  const ox = f.cx, oy = f.cy, home = roomAt(ox, oy);
  const okAt = (x, y) => home ? inPoly(x, y, home.poly) : !!roomAt(x, y);
  for (let n = 0; n < 6; n++){
    const {hw, hh} = aabb(f);
    let worst = null, wa = 1;
    for (const r of snapRects()){
      const ix = Math.min(f.cx+hw, r[2]) - Math.max(f.cx-hw, r[0]), iy = Math.min(f.cy+hh, r[3]) - Math.max(f.cy-hh, r[1]);
      if (ix > 1 && iy > 1 && ix*iy > wa){ wa = ix*iy; worst = r; }
    }
    if (!worst) return true;
    const r = worst, best = [[r[0]-hw, f.cy], [r[2]+hw, f.cy], [f.cx, r[1]-hh], [f.cx, r[3]+hh]]
      .filter(([x, y]) => okAt(x, y))
      .sort((p, q) => Math.hypot(p[0]-f.cx, p[1]-f.cy) - Math.hypot(q[0]-f.cx, q[1]-f.cy))[0];
    if (!best) break;
    f.cx = Math.round(best[0]); f.cy = Math.round(best[1]);
  }
  if (Math.hypot(f.cx-ox, f.cy-oy) > Math.max(f.w, f.d)){ f.cx = ox; f.cy = oy; }   // 推得太远 = 不合理，撤回
  return false;
}
function addItem(it, x, y){
  const [type,name,w,d,color,price,h] = it, f = F(type,name,Math.round(x/10)*10,Math.round(y/10)*10,w,d,0,color);
  if (type === 'custom' || type === 'customround'){ f.price = price; f.h = h; }   // 自定义家具删除定义后仍保留单价与高度
  pushOut(f);
  mutate(() => state.furniture.push(f));
  selectIds([f.id]);
  pushRecent(it);
  toast(tr(`已添加「${name}」${w}×${d}`, `Added "${nm(name)}" ${w}×${d}`), {label:tr('撤销', 'Undo'), fn:undo});
}
function toggleWall(id){
  const w = WALLS[+id.slice(1)];
  if (w[4]==='b') return toast(tr('承重墙（黑色）不可拆除', 'Load-bearing walls (black) cannot be removed'));
  if (w[4]==='e') return toast(tr('外墙属于建筑外围护结构，不建议拆除', 'Exterior walls are part of the building envelope and should not be removed'));
  const on = state.demolished.includes(id), L = Math.round(wallLen(w));
  mutate(() => state.demolished = on ? state.demolished.filter(x => x!==id) : [...state.demolished, id]);
  toast(on ? tr('已恢复墙体', 'Wall restored') : tr(`已标记拆除 ${L} mm 墙体`, `Marked ${L} mm of wall for removal`));
}

// 将选中家具自动旋转为平行于最近墙面（含斜墙），并让背面贴齐墙内皮
function wallAxisOf(w){
  if (w.axis) return w.axis;
  const [x0,y0,x1,y1] = w, dx = x1-x0, dy = y1-y0;
  return dx >= dy ? [x0, (y0+y1)/2, x1, (y0+y1)/2, dy] : [(x0+x1)/2, y0, (x0+x1)/2, y1, dx];
}
function alignToWallSel(){
  const items = movable(selItems()); if (!items.length) return;
  const activeWalls = WALLS.filter((_, i) => !state.demolished.includes('w'+i)).map(wallAxisOf).filter(a => Math.hypot(a[2]-a[0], a[3]-a[1]) >= 100);
  if (!activeWalls.length) return;
  mutate(() => items.forEach(f => {
    let best = null, bestDist = Infinity;
    for (const ax of activeWalls){
      const wf = wallFrame(ax), [along, perp] = wf.project([f.cx, f.cy]);
      const clamped = Math.max(0, Math.min(wf.len, along));
      const dist = Math.hypot(along - clamped, Math.abs(perp) - ax[4]/2);
      if (dist < bestDist){ bestDist = dist; best = {wf, along: clamped, perp, ht: ax[4]/2}; }
    }
    if (!best) return;
    const side = best.perp >= 0 ? 1 : -1;
    f.rot = norm(Math.atan2(side * best.wf.v, side * best.wf.u) * 180 / Math.PI);
    const clampedAlong = Math.max(f.w/2, Math.min(best.wf.len - f.w/2, best.along));
    const [nx, ny] = best.wf.at(best.wf.len >= f.w ? clampedAlong : best.wf.len/2, side * (best.ht + f.d/2));
    f.cx = Math.round(nx); f.cy = Math.round(ny);
  }));
  toast(tr('已平行贴齐最近墙面', 'Aligned parallel and flush to nearest wall'), {label:tr('撤销', 'Undo'), fn:undo});
}

function setTool(t){
  ui.tool = t; ui.mA = null; ui.mCur = null;
  svg.setAttribute('class', 'tool-' + t);
  document.querySelectorAll('#tools .btn').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  syncModeHint();
  renderMeasure();
}
function syncModeHint(){
  const hints = {select:'',
    marquee:COARSE ? tr('拖出矩形框选多件家具 · 点家具可直接拖动 · 点「选择」退出', 'Drag a box to select several items · drag an item to move it · tap "Select" to exit')
      : tr('拖出矩形框选家具 · Shift 追加 · 拖动已选家具可整组移动 · Esc 退出', 'Drag a box to select · Shift adds · drag a selected item to move the group · Esc exits'),
    measure:COARSE ? tr('按住拖出测量线，或依次点两点 · 靠近墙面自动吸附 · 点「选择」退出', 'Hold and drag a line, or tap two points · snaps to walls · tap "Select" to exit')
      : tr('点击两点（或按住拖动）测量距离 · 靠近墙面自动吸附 · Shift 锁定水平/垂直 · Esc 取消', 'Click two points (or drag) to measure · snaps to walls · Shift locks horizontal/vertical · Esc cancels'),
    note:tr('点击平面图任意位置添加文字标注 · 点已有标注可编辑 · 选择工具下可拖动', 'Click anywhere on the plan to add a note · click a note to edit it · drag notes with the Select tool'),
    demolish:tr('点击灰色非承重墙标记拆除，再次点击恢复 · 黑色承重墙不可拆', 'Click a grey non-bearing wall to remove it, click again to restore · black bearing walls cannot be removed')};
  const h = $('#modehint'); h.textContent = hints[ui.tool]; h.classList.toggle('show', !!hints[ui.tool]);
}

/* ======================= 视图 ======================= */
// 滚轮 / 平移 / 双指缩放每帧可能触发多次事件，合并到下一帧只刷新一次
let viewRaf = 0;
const stageEl = $('#stage');
function queueView(){ if (!viewRaf) viewRaf = requestAnimationFrame(() => { viewRaf = 0; applyView(); }); }
function applyView(){
  if (viewRaf){ cancelAnimationFrame(viewRaf); viewRaf = 0; }
  const W = svg.clientWidth, H = svg.clientHeight;
  svg.setAttribute('viewBox', `${view.x0} ${view.y0} ${W/view.s} ${H/view.s}`);
  const ratio = 1/(view.s*PX_MM);
  $('#ratio').textContent = $('#hudRatio').textContent = '1:' + Math.round(ratio);
  const nice = [100,200,500,1000,2000,5000].find(v => v*view.s >= 60) || 5000;
  $('#sbBar').style.width = nice*view.s + 'px';
  $('#sbText').textContent = nice >= 1000 ? `${nice/1000} m` : `${nice} mm`;
  // 画布点阵与平面坐标对齐（1 m 一点，过密 / 过疏时按 2 倍调整），平移缩放时一起移动
  let gs = 1000*view.s; while (gs < 16) gs *= 2; while (gs > 64) gs /= 2;
  const off = v => (((-v*view.s) % gs) + gs) % gs + 'px';
  stageEl.style.setProperty('--gs', gs + 'px'); stageEl.style.setProperty('--gx', off(view.x0)); stageEl.style.setProperty('--gy', off(view.y0));
  renderSel(); renderMeasure();
}
function fitView(){
  const W = svg.clientWidth, H = svg.clientHeight;
  view.s = Math.min(W/BOUNDS.w, H/BOUNDS.h);
  view.x0 = BOUNDS.x - (W/view.s - BOUNDS.w)/2; view.y0 = BOUNDS.y - (H/view.s - BOUNDS.h)/2;
  applyView();
}
function zoomAt(ns, mx, my){
  ns = Math.max(.012, Math.min(2, ns));
  const px = view.x0 + mx/view.s, py = view.y0 + my/view.s;
  view.s = ns; view.x0 = px - mx/ns; view.y0 = py - my/ns; queueView();
}
const zoomCenter = k => zoomAt(view.s*k, svg.clientWidth/2, svg.clientHeight/2);
const setRatio = r => zoomAt(1/(r*PX_MM), svg.clientWidth/2, svg.clientHeight/2);

function toMM(e){
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

/* ======================= 吸附 ======================= */
// 移动吸附：网格步长 → 贴墙 → 对齐其他家具的边缘 / 中线（取最近者），并记录要画的参考线
function snapMove(f, cx, cy, skip){
  const st = ui.grid; let nx = Math.round(cx/st)*st, ny = Math.round(cy/st)*st;
  const {hw, hh} = aabb(f), tol = 10/view.s;
  let bx = tol, by = tol, gx = null, gy = null;
  if (ui.layers.wallSnap){
    for (const r of snapRects()){
      if (!(r[3] < cy-hh-tol || r[1] > cy+hh+tol)) for (const ex of [r[0], r[2]]) for (const c of [ex+hw, ex-hw]) if (Math.abs(c-cx) < bx){ bx = Math.abs(c-cx); nx = c; }
      if (!(r[2] < cx-hw-tol || r[0] > cx+hw+tol)) for (const ey of [r[1], r[3]]) for (const c of [ey+hh, ey-hh]) if (Math.abs(c-cy) < by){ by = Math.abs(c-cy); ny = c; }
    }
    // 斜墙法向精确贴边吸附
    for (let i = 0; i < WALLS.length; i++){
      const w = WALLS[i]; if (!w.axis || state.demolished.includes('w'+i)) continue;
      const wf = wallFrame(w.axis), [along, perp] = wf.project([cx, cy]);
      if (along < -80 || along > wf.len + 80) continue;
      const wallDeg = Math.atan2(wf.v, wf.u) * 180 / Math.PI, rad = (f.rot - wallDeg) * Math.PI / 180;
      const halfN = Math.abs(Math.sin(rad)) * f.w / 2 + Math.abs(Math.cos(rad)) * f.d / 2;
      const targetPerp = (perp >= 0 ? 1 : -1) * (w.axis[4]/2 + halfN);
      const err = Math.abs(perp - targetPerp);
      if (err < tol && err < Math.min(bx, by)){
        bx = by = err;
        [nx, ny] = wf.at(along, targetPerp);
      }
    }
  }
  if (ui.layers.guides) for (const o of state.furniture){
    if (o.id === f.id || skip?.has(o.id) || Math.abs(o.cx - cx) > 6000 || Math.abs(o.cy - cy) > 6000) continue;   // 只与附近家具对齐
    const B = aabb(o);
    for (const v of [o.cx-B.hw, o.cx, o.cx+B.hw]) for (const m of [-hw, 0, hw]){ const c = v - m; if (Math.abs(c-cx) < bx){ bx = Math.abs(c-cx); nx = c; gx = {x:v, o, B}; } }
    for (const v of [o.cy-B.hh, o.cy, o.cy+B.hh]) for (const m of [-hh, 0, hh]){ const c = v - m; if (Math.abs(c-cy) < by){ by = Math.abs(c-cy); ny = c; gy = {y:v, o, B}; } }
  }
  ui.guides = [];
  if (gx) ui.guides.push({v:true, x:gx.x, a:Math.min(ny-hh, gx.o.cy-gx.B.hh) - 150, b:Math.max(ny+hh, gx.o.cy+gx.B.hh) + 150});
  if (gy) ui.guides.push({v:false, y:gy.y, a:Math.min(nx-hw, gy.o.cx-gy.B.hw) - 150, b:Math.max(nx+hw, gy.o.cx+gy.B.hw) + 150});
  return [Math.round(nx), Math.round(ny)];
}
function snapPoint(p, shift){
  let x = Math.round(p.x/10)*10, y = Math.round(p.y/10)*10;
  const tol = 8/view.s; let bx = tol, by = tol;
  for (const r of snapRects()){
    for (const ex of [r[0], r[2]]) if (Math.abs(ex-p.x) < bx){ bx = Math.abs(ex-p.x); x = ex; }
    for (const ey of [r[1], r[3]]) if (Math.abs(ey-p.y) < by){ by = Math.abs(ey-p.y); y = ey; }
  }
  if (shift && ui.mA){ if (Math.abs(x-ui.mA.x) > Math.abs(y-ui.mA.y)) y = ui.mA.y; else x = ui.mA.x; }
  return {x, y};
}

/* ======================= 指针交互 ======================= */
let drag = null, pinch = null;
const cxEl = $('#cx'), cyEl = $('#cy'), hoverEl = $('#hover');
let hoverRoom = '';
const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
const touches = new Map();                     // 当前按在平面图上的手指
const svgXY = (x, y) => { const r = svg.getBoundingClientRect(); return [x - r.left, y - r.top]; };
function pinchInfo(){
  const [a, b] = [...touches.values()];
  return {d:Math.max(1, Math.hypot(b.x-a.x, b.y-a.y)), c:svgXY((a.x+b.x)/2, (a.y+b.y)/2)};
}
// 结束当前拖动：移动过的家具记入撤销栈
let lpT = 0, spaceDown = false;
function endDrag(cancel){
  clearTimeout(lpT);
  const d = drag; drag = null; svg.classList.remove('panning');
  if (!d) return;
  if (d.kind === 'measure'){
    if (cancel){ ui.mA = ui.mCur = null; renderMeasure(); return; }
    if (d.moved && ui.mA && ui.mCur && Math.hypot(ui.mCur.x-ui.mA.x, ui.mCur.y-ui.mA.y) > 20){
      const a = ui.mA, b = ui.mCur; ui.mA = ui.mCur = null; mutate(() => state.measures.push({a, b}));
    }
    renderMeasure(); return;                   // 没拖动：保留起点，等第二次点击
  }
  if (d.kind === 'marq'){
    const m = ui.marq; ui.marq = null;
    if (cancel || !d.moved || !m){ if (!cancel && !d.add) select(null); else renderSel(); return; }
    const x0 = Math.min(m[0].x, m[1].x), x1 = Math.max(m[0].x, m[1].x), y0 = Math.min(m[0].y, m[1].y), y1 = Math.max(m[0].y, m[1].y);
    const hit = ui.layers.furn ? state.furniture.filter(f => { const {hw, hh} = aabb(f); return f.cx+hw > x0 && f.cx-hw < x1 && f.cy+hh > y0 && f.cy-hh < y1; }).map(f => f.id) : [];
    selectIds(d.add ? [...d.base, ...hit] : hit);
    return;
  }
  if (d.kind === 'pan'){
    if (!cancel && !d.moved && !d.quiet && ui.tool !== 'measure') select(d.room ? {kind:'room', id:d.room} : (d.keep ? ui.sel : null));
    return;
  }
  if (d.kind === 'locked') return;
  if (d.kind === 'note'){ if (d.moved){ commit(d.before); renderAll(); } return; }
  if (d.moved){
    if (d.kind !== 'move' || d.ids.length === 1){   // 单件拖完自动推离墙体（与新增家具同一规则）；整组移动保持队形
      const f = getF(d.id);
      if (f){ const ox = f.cx, oy = f.cy; pushOut(f); if (Math.hypot(f.cx-ox, f.cy-oy) > 60) toast(tr('已自动避开墙体', 'Moved off the wall automatically')); }
    }
    commit(d.before); renderAll();
  }
}
// 触屏长按：弹出与右键相同的操作菜单
function startLongPress(e){
  clearTimeout(lpT);
  const x = e.clientX, y = e.clientY, target = e.target;
  lpT = setTimeout(() => { if (drag && !drag.moved && !pinch){ drag = null; navigator.vibrate?.(12); openCtx(x, y, target); } }, 550);
}

svg.addEventListener('pointerdown', e => {
  if (e.button === 2) return;
  closeCtx(); closeDrawers(); document.querySelectorAll('details.menu').forEach(m => m.open = false);
  if (e.pointerType !== 'mouse'){
    touches.set(e.pointerId, {x:e.clientX, y:e.clientY});
    svg.setPointerCapture(e.pointerId);
    if (touches.size >= 2){                    // 第二根手指落下：取消单指操作，进入双指缩放 / 平移
      clearTimeout(lpT);
      endDrag(drag?.kind === 'measure' || drag?.kind === 'pan' || drag?.kind === 'marq');
      const {d, c} = pinchInfo();
      pinch = {d, c, s:view.s, px:view.x0 + c[0]/view.s, py:view.y0 + c[1]/view.s};
      return;
    }
  }
  if (pinch) return;
  const p = toMM(e), t = e.target, base = {sx:e.clientX, sy:e.clientY, moved:false};
  // 中键或按住空格：任何工具下都直接平移画面
  if (e.button === 1 || spaceDown){ e.preventDefault(); drag = {kind:'pan', ...base, x0:view.x0, y0:view.y0, quiet:true}; svg.setPointerCapture(e.pointerId); return; }
  if (ui.tool === 'measure'){
    const q = snapPoint(p, e.shiftKey);
    if (!ui.mA){ ui.mA = q; ui.mCur = q; drag = {kind:'measure', ...base}; svg.setPointerCapture(e.pointerId); }
    else { const a = ui.mA; ui.mA = null; ui.mCur = null; if (Math.hypot(q.x-a.x, q.y-a.y) > 20) mutate(() => state.measures.push({a, b:q})); }
    renderMeasure(); return;
  }
  if (ui.tool === 'note'){                     // 标注工具：点已有标注编辑，点空白处新建
    const ne = t.closest('[data-note]');
    if (ne){ select({kind:'note', id:ne.dataset.note}); openNoteEditor(getNote(ne.dataset.note)); }
    else openNoteEditor(null, p);
    return;
  }
  const h = t.closest('[data-handle]'), fEl = ui.layers.furn && t.closest('[data-fid]'), picking = ui.tool === 'select' || ui.tool === 'marquee';
  const nEl = ui.layers.notes && t.closest('[data-note]');
  if (h && selIds().length === 1){
    drag = {kind:h.dataset.handle, id:selIds()[0], ...base, before:snap()};
  } else if (ui.tool === 'demolish' && t.closest('[data-wall]')){
    toggleWall(t.closest('[data-wall]').dataset.wall); return;
  } else if (picking && nEl){
    const n = getNote(nEl.dataset.note); select({kind:'note', id:n.id});
    drag = {kind:'note', id:n.id, ...base, ox:p.x-n.x, oy:p.y-n.y, before:snap()};
  } else if (picking && fEl){
    const id = fEl.dataset.fid;
    if (e.shiftKey || e.metaKey || e.ctrlKey){ toggleSel(id); return; }       // 修饰键 + 点击：加入 / 移出选择
    if (!selIds().includes(id)) selectIds([id]); else if (ui.sel.id !== id) selectIds(selIds(), id);
    const items = selItems(), f = getF(id);
    drag = items.some(g => g.locked) ? {kind:'locked', ...base}
      : {kind:'move', id, ids:items.map(g => g.id), start:Object.fromEntries(items.map(g => [g.id, [g.cx, g.cy]])), ...base, ox:p.x-f.cx, oy:p.y-f.cy, before:snap()};
    if (e.pointerType !== 'mouse') startLongPress(e);
  } else if (ui.tool === 'select' && t.closest('[data-door],[data-slide],[data-win]')){
    const de = t.closest('[data-door]'), se = t.closest('[data-slide]'), we = t.closest('[data-win]');
    select(de ? {kind:'door', id:+de.dataset.door} : se ? {kind:'slide', id:+se.dataset.slide} : {kind:'win', id:+we.dataset.win});
    drag = {kind:'pan', ...base, x0:view.x0, y0:view.y0, keep:true};   // 选中后仍可直接拖动画布
  } else if (ui.tool === 'marquee' || (ui.tool === 'select' && e.shiftKey && e.pointerType === 'mouse')){
    drag = {kind:'marq', ...base, a:p, add:e.shiftKey, base:selIds()};
  } else {
    const room = t.closest('[data-room]');
    drag = {kind:'pan', ...base, x0:view.x0, y0:view.y0, room:room && room.dataset.room};
    if (e.pointerType !== 'mouse') startLongPress(e);
  }
  svg.setPointerCapture(e.pointerId);
});

svg.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, {x:e.clientX, y:e.clientY});
  if (pinch){
    if (touches.size < 2) return;
    const {d, c} = pinchInfo(), ns = Math.max(.012, Math.min(2, pinch.s * d / pinch.d));
    view.s = ns; view.x0 = pinch.px - c[0]/ns; view.y0 = pinch.py - c[1]/ns; queueView();
    return;
  }
  const p = toMM(e);
  ui.ptr = p;
  setText(cxEl, Math.round(p.x) + ' mm'); setText(cyEl, Math.round(p.y) + ' mm');
  if (!drag){
    const room = e.target.closest?.('[data-room]')?.dataset.room || '';
    if (room !== hoverRoom){
      hoverRoom = room;
      hoverEl.innerHTML = room ? `<b>${esc(nm(state.rooms[room].name))}</b> ${fmt(area(ROOMS.find(r => r.id === room).poly))} m²` : '';
    }
    if (ui.tool === 'measure' && ui.mA){ ui.mCur = snapPoint(p, e.shiftKey); renderMeasure(); }
    return;
  }
  const far = Math.hypot(e.clientX-drag.sx, e.clientY-drag.sy) >= TAP;
  if (far) clearTimeout(lpT);
  if (drag.kind === 'measure'){
    if (far) drag.moved = true;
    ui.mCur = snapPoint(p, e.shiftKey); renderMeasure(); return;
  }
  if (drag.kind === 'pan'){
    if (!drag.moved && !far) return;
    drag.moved = true; svg.classList.add('panning');
    view.x0 = drag.x0 - (e.clientX-drag.sx)/view.s; view.y0 = drag.y0 - (e.clientY-drag.sy)/view.s; queueView(); return;
  }
  if (drag.kind === 'marq'){
    if (!drag.moved && !far) return;
    drag.moved = true; ui.marq = [drag.a, p]; renderSel(); return;
  }
  if (drag.kind === 'note'){
    if (!drag.moved && !far) return;
    const n = getNote(drag.id); if (!n) return;
    drag.moved = true; n.x = Math.round((p.x - drag.ox)/ui.grid)*ui.grid; n.y = Math.round((p.y - drag.oy)/ui.grid)*ui.grid;
    renderNotes(); renderSel(); return;
  }
  if (drag.kind === 'locked'){
    if (far && !drag.warned){ drag.warned = true; toast(tr('已锁定的家具不能移动（L 或面板中解锁）', 'Locked items cannot be moved (press L or unlock in the panel)')); }
    return;
  }
  const f = getF(drag.id); if (!f) return;
  if (!drag.moved && !far) return;             // 轻点家具不应让它抖动一下
  drag.moved = true;
  if (drag.kind === 'move'){
    // 以按住的那件为基准吸附，整组按同一位移移动；限制在画布范围内，防止拖丢
    const b = BOUNDS, [sx, sy] = snapMove(f, p.x-drag.ox, p.y-drag.oy, new Set(drag.ids));
    const dx = Math.max(b.x, Math.min(b.x + b.w, sx)) - drag.start[f.id][0], dy = Math.max(b.y, Math.min(b.y + b.h, sy)) - drag.start[f.id][1];
    // 拖动中只更新被拖家具的位姿，不重建全部家具
    drag.ids.forEach(id => { const g = getF(id); if (!g) return;
      g.cx = drag.start[id][0] + dx; g.cy = drag.start[id][1] + dy;
      document.querySelector(`#gFurn [data-fid="${id}"]`)?.setAttribute('transform', furnT(g)); });
    queueSplitSync();
    renderSel(); return;
  }
  if (drag.kind === 'rot'){
    let a = Math.atan2(p.y-f.cy, p.x-f.cx)*180/Math.PI + 90;
    f.rot = norm(e.shiftKey ? a : Math.round(a/15)*15);
  } else if (drag.kind === 'size'){
    const a = f.rot*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
    const dx = p.x-f.cx, dy = p.y-f.cy, lx = dx*c + dy*s, ly = -dx*s + dy*c;
    const ax = -f.w/2, ay = -f.d/2;
    const nw = Math.max(100, Math.round((lx-ax)/10)*10), nd = Math.max(100, Math.round((ly-ay)/10)*10);
    const mx = ax + nw/2, my = ay + nd/2;
    f.cx += mx*c - my*s; f.cy += mx*s + my*c; f.w = nw; f.d = nd;
    renderFurn();                              // 尺寸变了，图例需要重画
  }
  document.querySelector(`#gFurn [data-fid="${f.id}"]`)?.setAttribute('transform', furnT(f));
  queueSplitSync();
  renderSel();
});

function onPointerEnd(e){
  touches.delete(e.pointerId);
  if (pinch){ if (touches.size < 2) pinch = null; return; }   // 双指结束后，剩下的手指不再触发操作
  endDrag(e.type === 'pointercancel');
}
svg.addEventListener('pointerup', onPointerEnd);
svg.addEventListener('pointercancel', onPointerEnd);
svg.addEventListener('pointerleave', () => { if (!drag) ui.ptr = null; });
// 阻止 iPad Safari 把双指手势当成整页缩放
['gesturestart','gesturechange','gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault()));

svg.addEventListener('wheel', e => {
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  zoomAt(view.s*Math.exp(-e.deltaY*(e.ctrlKey ? .01 : .0015)), e.clientX-r.left, e.clientY-r.top);
}, {passive:false});
svg.addEventListener('dblclick', e => {
  const ne = e.target.closest('[data-note]');
  if (ui.tool === 'select' && ne) openNoteEditor(getNote(ne.dataset.note));
  else if (ui.tool === 'select' && e.target.closest('[data-fid]')) rotateSel(90);
});
svg.addEventListener('contextmenu', e => {
  e.preventDefault();
  if (ui.tool === 'measure'){ ui.mA = null; renderMeasure(); return; }
  if (drag?.moved) return;
  openCtx(e.clientX, e.clientY, e.target);
});

/* ======================= 键盘 ======================= */
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'){ e.preventDefault(); $('#cmd').hidden ? openCmd() : closeCmd(); return; }
  if (!$('#cmd').hidden) return;                                                  // 命令面板自己处理按键
  if (!$('#dlg').hidden){ if (e.key === 'Escape') closeDialog(); return; }        // 对话框打开时只响应 Esc
  if (!$('#ctx').hidden && e.key === 'Escape'){ closeCtx(); return; }
  if (e.target.matches('input,select,textarea')) return;
  if (window.View3D?.walking()) return;
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && k === 'z'){ e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y'){ e.preventDefault(); redo(); return; }
  if (mod && k === 'd'){ e.preventDefault(); duplicateSel(); return; }
  if (mod && k === 'a'){ e.preventDefault(); selectAll(); return; }
  if (mod && (k === 'c' || k === 'x')){ if (selIds().length){ e.preventDefault(); copySel(k === 'x'); } return; }
  if (mod && k === 'v'){ e.preventDefault(); paste(!is3D() && ui.ptr ? ui.ptr : null); return; }
  if (mod) return;
  if (e.key === ' ' && !is3D()){ e.preventDefault(); if (!spaceDown){ spaceDown = true; svg.classList.add('space'); } return; }
  if (e.key === '?'){ openHelp(); return; }
  if (k === '[' || k === ']'){ drawer(k === '[' ? 'lib' : 'panel'); return; }
  if (k === 'f' && e.shiftKey){ toggleFullscreen(); return; }
  if (k === 't') setView(is3D() ? '2d' : '3d');
  else if (is3D() && ['v','b','m','x','n','f','z','w','+','=','-'].includes(k)) return;
  else if (k === 'n') setTool('note');
  else if (k === 'v') setTool('select');
  else if (k === 'b') setTool('marquee');
  else if (k === 'm') setTool('measure');
  else if (k === 'x') setTool('demolish');
  else if (k === 'f') fitView();
  else if (k === 'z') zoomSel();
  else if (k === 'r') rotateSel(e.shiftKey ? -90 : 90);
  else if (k === 'h') flipSel();
  else if (k === 'w') alignToWallSel();
  else if (k === 'l') lockSel();
  else if (k === 'delete' || k === 'backspace'){ e.preventDefault(); deleteSel(); }
  else if (k === 'escape'){ if (ui.mA){ ui.mA = null; renderMeasure(); } else { if (ui.tool !== 'select') setTool('select'); select(null); } }
  else if (k.startsWith('arrow') && selIds().length){
    e.preventDefault(); const st = e.shiftKey ? 100 : 10, items = movable(selItems()); if (!items.length) return;
    const dx = k === 'arrowleft' ? -st : k === 'arrowright' ? st : 0, dy = k === 'arrowup' ? -st : k === 'arrowdown' ? st : 0;
    mutate(() => items.forEach(f => { f.cx += dx; f.cy += dy; }));
  }
  else if (k === '+' || k === '=') zoomCenter(1.25);
  else if (k === '-') zoomCenter(.8);
});
const endSpace = () => { spaceDown = false; svg.classList.remove('space'); };
document.addEventListener('keyup', e => { if (e.key === ' ') endSpace(); });
addEventListener('blur', endSpace);

/* ======================= 右键 / 长按菜单 ======================= */
function openCtx(x, y, target){
  const fEl = ui.layers.furn && target?.closest?.('[data-fid]'), nEl = ui.layers.notes && target?.closest?.('[data-note]');
  ui.ctxAt = toMM({clientX:x, clientY:y});
  if (nEl){
    select({kind:'note', id:nEl.dataset.note});
    const b = (act, icon, zh, en, cls = '') => `<button role="menuitem" data-act="${act}" class="${cls}">${ico(icon)}<span>${tr(zh, en)}</span></button>`;
    return showCtx(x, y, `<div class="cap">${esc(getNote(nEl.dataset.note).text)}</div>` + b('editNote', 'note', '编辑标注', 'Edit note') + '<div class="sep"></div>' + b('delNote', 'trash', '删除标注', 'Delete note', 'danger'));
  }
  ui.ctxRoom = target?.closest?.('[data-room]')?.dataset.room || roomAt(ui.ctxAt.x, ui.ctxAt.y)?.id || null;
  if (fEl && !selIds().includes(fEl.dataset.fid)) selectIds([fEl.dataset.fid]);
  const items = fEl ? selItems() : [], n = items.length, locked = n && items.every(f => f.locked);
  const it = (act, icon, zh, en, key = '', o = {}) => `<button role="menuitem" data-act="${act}" ${o.dis ? 'disabled' : ''} class="${o.cls || ''}">${ico(icon)}<span>${tr(zh, en)}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  const sep = '<div class="sep"></div>';
  let h;
  if (n){
    h = `<div class="cap">${n > 1 ? tr(`已选 ${n} 件`, `${n} selected`) : esc(nm(items[0].name))}</div>`
      + it('copy', 'copy', '复制', 'Copy', 'Ctrl+C') + it('cut', 'cut', '剪切', 'Cut', 'Ctrl+X') + it('dup', 'copy', '创建副本', 'Duplicate', 'Ctrl+D') + sep
      + it('rotR', 'rotR', '顺时针旋转 90°', 'Rotate right 90°', 'R') + it('rotL', 'rotL', '逆时针旋转 90°', 'Rotate left 90°', '⇧R')
      + it('flip', 'flip', '左右镜像', 'Mirror', 'H') + it('alignWall', 'wall', '平行贴齐最近墙面', 'Snap parallel to wall', 'W')
      + it('lock', locked ? 'unlock' : 'lock', locked ? '解锁' : '锁定', locked ? 'Unlock' : 'Lock', 'L') + sep
      + (n > 1 ? it('al', 'al', '左对齐', 'Align left') + it('at', 'at', '顶对齐', 'Align top') + it('dh', 'dh', '水平等距分布', 'Distribute horizontally') + it('match', 'size', '统一尺寸', 'Match size') + sep : '')
      + it('front', 'front', '置于顶层', 'Bring to front') + it('toBack', 'back', '置于底层', 'Send to back')
      + it('resetItem', 'reset', '恢复默认尺寸与颜色', 'Reset size & color') + it('zoom', 'target', '缩放到所选', 'Zoom to selection', 'Z')
      + sep + it('del', 'trash', '删除', 'Delete', 'Del', {cls:'danger'});
  } else {
    h = it('paste', 'paste', '粘贴到此处', 'Paste here', 'Ctrl+V', {dis:!clip}) + it('selAll', 'box', '全选家具', 'Select all furniture', 'Ctrl+A', {dis:!state.furniture.length});
    if (ui.ctxRoom) h += sep + `<div class="cap">${esc(nm(state.rooms[ui.ctxRoom].name))}</div>`
      + it('roomSel', 'home', '房间属性 / 更换地面', 'Room properties / flooring') + it('roomFurn', 'box', '选中房间内全部家具', 'Select furniture in this room');
    h += sep + it('addNote', 'note', '在此添加标注', 'Add a note here', 'N') + it('cmd', 'search', '命令面板', 'Command palette', 'Ctrl K')
      + it('fit', 'fit', '适应窗口', 'Fit to window', 'F') + it('reset', 'reset', '重置…', 'Reset…') + it('help', 'kbd', '快捷键', 'Shortcuts', '?');
  }
  showCtx(x, y, h);
}
function showCtx(x, y, h){
  const m = $('#ctx'); m.innerHTML = h; m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
}
function closeCtx(){ const m = $('#ctx'); if (m && !m.hidden) m.hidden = true; }
$('#ctx').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; closeCtx(); runAct(b); });
$('#ctx').addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerdown', e => { if (!e.target.closest?.('#ctx')) closeCtx(); }, true);
addEventListener('resize', closeCtx);

/* ======================= 对话框 ======================= */
function openDialog({title, body, actions = [], wide = false, onOpen}){
  $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = body;
  $('#dlg .dlg-box').classList.toggle('wide', wide);
  const A = $('#dlgActions');
  A.innerHTML = actions.map((a, i) => `<button class="btn ${a.cls || ''}" data-i="${i}">${a.label}</button>`).join(''); A.hidden = !actions.length;
  A.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; const a = actions[+b.dataset.i]; if (a.fn?.() !== false) closeDialog(); };
  $('#dlg').hidden = false; closeCtx();
  onOpen?.();
  ($('#dlgBody input:not([type=checkbox])') || A.querySelector('.primary') || $('#dlgClose')).focus();
}
function closeDialog(){ $('#dlg').hidden = true; $('#dlgBody').innerHTML = ''; }
$('#dlgClose').onclick = closeDialog;
$('#dlg').addEventListener('pointerdown', e => { if (e.target.id === 'dlg') closeDialog(); });
$('#dlgBody').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')){ e.preventDefault(); $('#dlgActions .primary')?.click(); } });

// 重置中心：按需恢复家具 / 房间 / 墙体 / 门窗 / 测量 / 视图，一步撤销
function openReset(){
  const o = (k, zh, en, szh, sen, on) => `<label class="opt"><input type="checkbox" data-r="${k}" ${on ? 'checked' : ''}><span><b>${tr(zh, en)}</b><small>${tr(szh, sen)}</small></span></label>`;
  const nDem = state.demolished.length, nOpen = Object.keys(state.open.d || {}).length + Object.keys(state.open.w || {}).length;
  const nRoom = ROOMS.filter(r => state.rooms[r.id].name !== r.name || state.rooms[r.id].mat !== r.mat).length;
  const nExtra = (state.extras?.length || 0) + (state.rates ? 1 : 0);
  openDialog({title:tr('重置', 'Reset'), body:`<p>${tr(`户型「${nm(PLAN.name)}」：勾选要恢复的内容。操作可用「撤销」找回。`, `Plan "${nm(PLAN.name)}": choose what to restore. You can Undo afterwards.`)}</p><div class="opts">
      ${o('furn', '家具布置', 'Furniture layout', `恢复为该户型的默认布置（当前 ${state.furniture.length} 件）`, `Restore the default layout (currently ${state.furniture.length} items)`, true)}
      ${o('rooms', '房间名称与地面材料', 'Room names & flooring', `${nRoom} 个房间有改动`, `${nRoom} room(s) changed`, nRoom > 0)}
      ${o('walls', '拆改的墙体', 'Demolished walls', `${nDem} 段墙体已标记拆除`, `${nDem} wall segment(s) marked for removal`, nDem > 0)}
      ${o('open', '门窗调整', 'Door & window changes', `${nOpen} 处开启方向 / 窗台高改动`, `${nOpen} swing / sill change(s)`, nOpen > 0)}
      ${o('extras', '单价损耗与工程增项', 'Custom rates & work items', `${state.extras?.length || 0} 项增项${state.rates ? ' · 含自定义单价' : ''}`, `${state.extras?.length || 0} work item(s)${state.rates ? ' · custom rates' : ''}`, nExtra > 0)}
      ${o('meas', '测量线与文字标注', 'Measurements & notes', `${state.measures.length} 条测量 · ${(state.notes || []).length} 条标注`, `${state.measures.length} measure(s) · ${(state.notes || []).length} note(s)`, false)}
      ${o('view', '视图与显示设置', 'View & display settings', '适应窗口；恢复默认图层、编辑辅助与移动步长', 'Fit to window; default layers, aids and grid step', true)}
    </div>`,
    actions:[
      {label:tr('清除本机全部数据…', 'Erase all local data…'), cls:'danger left', fn:wipeAll},
      {label:tr('取消', 'Cancel')},
      {label:tr('恢复所选', 'Restore selected'), cls:'primary', fn:() => {
        const on = k => $(`#dlgBody [data-r="${k}"]`).checked, any = ['furn','rooms','walls','open','extras','meas'].some(on);
        if (!any && !on('view')){ toast(tr('请至少勾选一项', 'Select at least one item')); return false; }
        if (any){
          const before = snap(), d = freshWork(PLAN);
          if (on('furn')){ state.furniture = d.furniture; delete state.style; }
          if (on('rooms')) state.rooms = d.rooms;
          if (on('walls')) state.demolished = [];
          if (on('open')) state.open = {};
          if (on('extras')){ state.extras = []; delete state.rates; }
          if (on('meas')){ state.measures = []; state.notes = []; }
          ui.sel = null; commit(before); renderAll();
        }
        if (on('view')){
          Object.assign(ui.layers, {dims:true, labels:true, furn:true, notes:true, grid:false, bearing:false, wallSnap:true, guides:true, clear:true, collide:true}); ui.grid = 10;
          saveUI(); syncLayerBtns(); setTool('select'); renderDims(); renderAll(); fitView();
        }
        toast(tr('已恢复所选内容', 'Restored'), any ? {label:tr('撤销', 'Undo'), fn:undo} : null);
      }},
    ]});
}
function wipeAll(){
  if (!confirm(tr('将删除本浏览器中保存的全部户型布置、命名方案、历史快照与自定义家具，且无法撤销。\n建议先「导出方案 JSON」备份。确定继续？',
    'This deletes every saved layout, named design, snapshot and custom item in this browser and cannot be undone.\nExport the plan JSON first if needed. Continue?'))) return false;
  ['huxing-design-v2', 'huxing-design-v1', 'huxing-history', 'huxing-recent', 'huxing-panes', FAV_KEY, UI_KEY].forEach(k => { try { localStorage.removeItem(k); } catch(e) {} });
  if(!window.indexedDB){location.reload();return;}
  studioDB?.then(db=>db.close()).catch(()=>{});
  const deletion=indexedDB.deleteDatabase('furnish-studio');
  deletion.onsuccess=()=>location.reload();
  deletion.onblocked=()=>alert(tr('请关闭其他编辑器页面以完成底图清理','Close other open Furnish tabs to finish clearing underlays'));
  deletion.onerror=()=>alert(tr('底图清理失败，请检查浏览器存储权限','Failed to clear underlays — check browser storage permissions'));
}

function openHelp(){
  const g = (title, rows) => `<h4>${title}</h4>` + rows.map(([k, zh, en]) => `<div><span>${tr(zh, en)}</span><kbd>${k}</kbd></div>`).join('');
  openDialog({title:tr('快捷键与操作', 'Shortcuts & Controls'), wide:true, body:`<div class="keys">
    ${g(tr('工具与视图', 'Tools & view'), [['V','选择 / 移动','Select / move'],['B','框选','Box select'],['M','测量（Shift 水平/垂直）','Measure (Shift = straight)'],['X','拆改非承重墙','Demolish walls'],['N','文字标注','Text note'],['Ctrl+K','命令面板：搜索一切','Command palette'],
      ['T','切换 2D / 3D','Toggle 2D / 3D'],['F','适应窗口','Fit to window'],['Z','缩放到所选','Zoom to selection'],['+ / −','放大 / 缩小','Zoom in / out'],
      [tr('空格+拖动','Space+drag'),'平移画面（也可用中键）','Pan (or middle mouse)'],['[ / ]','收起 / 展开左右面板','Toggle side panels'],['Shift+F','全屏','Fullscreen'],['Esc','取消选择 / 退出工具','Deselect / exit tool']])}
    ${g(tr('编辑', 'Editing'), [['Ctrl+Z','撤销','Undo'],['Ctrl+Shift+Z','重做','Redo'],['Ctrl+C / X / V','复制 / 剪切 / 粘贴到指针处','Copy / cut / paste at pointer'],['Ctrl+D','创建副本','Duplicate'],
      ['Ctrl+A','全选家具','Select all'],['Delete','删除','Delete'],['R / Shift+R','旋转 90°','Rotate 90°'],['H','左右镜像','Mirror'],['W','平行贴齐最近墙面','Snap parallel to nearest wall'],['L','锁定 / 解锁','Lock / unlock'],
      [tr('方向键','Arrows'),'微调 10mm（Shift 100mm）','Nudge 10mm (Shift 100mm)']])}
    ${g(tr('鼠标 / 触屏', 'Mouse / touch'), [[tr('Shift+点击','Shift+click'),'加入 / 移出选择','Add / remove from selection'],[tr('Shift+拖动','Shift+drag'),'在空白处框选','Box select on empty space'],
      [tr('右键 / 长按','Right-click / long-press'),'操作菜单','Action menu'],[tr('双击家具','Double-click'),'旋转 90°','Rotate 90°'],[tr('拖顶部圆点','Top dot'),'旋转（Shift 任意角度）','Rotate (Shift = free)'],
      [tr('拖右下方块','Corner square'),'调整宽深','Resize'],[tr('双指','2 fingers'),'缩放 / 平移','Zoom / pan']])}
    ${g(tr('3D 漫游', '3D walk'), [['W A S D','移动','Move'],['Shift','快走','Run'],['E','开关正前方的门','Toggle door ahead'],['Esc','暂停','Pause']])}
  </div>`});
}

// 自定义家具：任意名称 / 尺寸 / 形状 / 高度 / 颜色 / 单价，保存到「我的家具」
function openCustom(){
  const f = (id, zh, en, attrs, full) => `<label class="${full ? 'full' : ''}">${tr(zh, en)}<input id="${id}" ${attrs}></label>`;
  openDialog({title:tr('新建自定义家具', 'New custom item'), body:`<p>${tr('保存到家具库的「我的家具」分类，可反复添加；3D 中显示为对应尺寸的方块或圆柱。', 'Saved to "My Items" in the library for reuse; shown in 3D as a box or cylinder of that size.')}</p>
    <div class="form">
      ${f('cN', '名称', 'Name', `value="${tr('定制柜', 'Custom cabinet')}" maxlength="24"`, true)}
      ${f('cW', '宽 (mm)', 'Width (mm)', 'type="number" value="1200" min="50" step="10"')}
      ${f('cD', '深 (mm)', 'Depth (mm)', 'type="number" value="450" min="50" step="10"')}
      ${f('cH', '高 (mm)', 'Height (mm)', 'type="number" value="900" min="10" step="10"')}
      <label>${tr('形状', 'Shape')}<select id="cS"><option value="rect">${tr('矩形', 'Rectangle')}</option><option value="round">${tr('圆形 / 椭圆', 'Round / oval')}</option></select></label>
      ${f('cC', '颜色', 'Color', 'type="color" value="#d9c9a8"')}
      ${f('cP', '参考单价 (¥)', 'Unit price (¥)', 'type="number" value="1500" min="0" step="50"')}
    </div>`,
    actions:[{label:tr('取消', 'Cancel')}, {label:tr('保存并添加', 'Save & add'), cls:'primary', fn:() => {
      const v = id => $('#' + id).value, n = id => Math.round(+v(id));
      const c = {id:'c' + Date.now().toString(36), name:v('cN').trim() || tr('自定义家具', 'Custom item'), w:n('cW'), d:n('cD'), h:n('cH'), shape:v('cS'), color:v('cC'), price:Math.max(0, n('cP') || 0)};
      if (!(c.w >= 50 && c.d >= 50 && c.w <= 20000 && c.d <= 20000 && c.h > 0)){ toast(tr('尺寸需在 50–20000 mm 之间', 'Size must be 50–20000 mm')); return false; }
      (store.custom ||= []).push(c); save();
      libUI.cat = CUSTOM_CAT; libUI.q = ''; $('#libSearch').value = ''; buildCats(); buildLib();
      const it = libAll().at(-1).items.at(-1);
      const p = ui.sel?.kind === 'room' ? (b => ({x:(b[0]+b[2])/2, y:(b[1]+b[3])/2}))(bbox(ROOMS.find(r => r.id === ui.sel.id).poly))
        : {x:view.x0 + svg.clientWidth/2/view.s, y:view.y0 + svg.clientHeight/2/view.s};
      addItem(it, p.x, p.y);
    }}]});
}

/* ======================= 家具库 ======================= */
const itemCard = (it, ci, ii) => { const [t,n,w,d,col,price,,cid] = it, pad = Math.max(w,d)*.08;
  const fk = favKey(it), isFav = favs.has(fk);
  return `<div class="item ${cid ? 'custom' : ''}" data-key="${ci}:${ii}" title="${tr('点击添加，或拖到平面图中的指定位置', 'Click to add, or drag onto the plan')}${price ? ` · ¥${price}` : ''}">
    ${cid ? `<button class="del" data-cdel="${cid}" title="${tr('从「我的家具」删除', 'Remove from My Items')}">${ico('x')}</button>` : `<button class="fav${isFav?' on':''}" data-fav="${esc(fk)}" title="${tr('收藏','Favorite')}">${isFav?'★':'☆'}</button>`}
    <svg viewBox="${-w/2-pad} ${-d/2-pad} ${w+2*pad} ${d+2*pad}">${furnSVG(t,w,d,col)}</svg><b>${esc(nm(n))}</b><small>${w}×${d}</small></div>`; };
function buildLib(){
  const q = libUI.q.trim().toLowerCase();
  let html = '';
  if (libUI.cat === FAV_CAT && !q) {
    // 收藏夹视图：列出所有已收藏的家具
    const cards = [];
    libAll().forEach((c, ci) => c.items.forEach((it, ii) => { if (favs.has(favKey(it))) cards.push(itemCard(it, ci, ii)); }));
    html = cards.length ? `<div class="lib-grid">${cards.join('')}</div>`
      : `<div class="hint">${tr('还没有收藏的家具，悬停到家具卡片上点右上角 ☆ 来收藏。', 'No favorites yet. Hover over a card and click ☆ to add.')}</div>`;
  } else {
    if (libUI.cat === 'all' && !q) html = recentsHTML();
    libAll().forEach((c, ci) => {
      if (!q && libUI.cat !== 'all' && libUI.cat !== c.cat) return;
      const cards = c.items.map((it, ii) => ({it, ii}))
        .filter(({it}) => matchSearch(q, it))
        .map(({it, ii}) => itemCard(it, ci, ii)).join('');
      if (!cards) return;
      html += `<h4>${nm(c.cat)}</h4><div class="lib-grid">${cards}</div>`;
    });
  }
  $('#lib').innerHTML = (html || `<div class="hint">${tr('没有匹配的家具', 'No matching furniture')}</div>`) +
    `<div class="hint">${tr(
    `家具按真实尺寸（mm）绘制。${COARSE ? '点一下放到画面中央，或按住向右拖到平面图 / 3D 地面上的指定位置（上下滑动为滚动列表）。' : '点击添加到画面中央，或直接拖到平面图 / 3D 地面上。'}添加后可在右侧修改宽深与颜色。`,
    `Furniture is drawn at real size (mm). ${COARSE ? 'Tap to place at the center, or hold and drag right onto the plan / 3D floor (swipe up/down to scroll).' : 'Click to add at the center, or drag onto the plan / 3D floor.'} Edit size and color in the right panel afterwards.`)}</div>`;
  document.querySelectorAll('#lib .item').forEach(el => el.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('.del') || e.target.closest('.fav')) return;
    libDrag = {el, id:e.pointerId, sx:e.clientX, sy:e.clientY, it:itemOf(el), ghost:null};
  }));
  document.querySelectorAll('#lib [data-fav]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    toggleFav(b.dataset.fav);
  });
  document.querySelectorAll('#lib [data-cdel]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    if (!confirm(tr('从「我的家具」中删除该定义？已摆放的家具不受影响。', 'Remove this item from My Items? Placed copies are kept.'))) return;
    store.custom = store.custom.filter(c => c.id !== b.dataset.cdel); save();
    if (!store.custom.length && libUI.cat === CUSTOM_CAT) libUI.cat = 'all';
    buildCats(); buildLib();
  });
}
const itemOf = el => { const [ci, ii] = el.dataset.key.split(':').map(Number); return libAll()[ci].items[ii]; };

// 家具库拖放：用 pointer 事件实现（iPad 上 HTML5 拖放不可靠）。
// 列表设置了 touch-action:pan-y，竖向滑动交给浏览器滚动（会触发 pointercancel），横向拖动才开始拖放。
let libDrag = null;
// 屏幕坐标 → 户型坐标（mm）。2D 取平面图坐标，3D 取射线与地面的交点；s = 该处每 mm 的屏幕像素数
function dropPoint(x, y){
  const r = $('#stage').getBoundingClientRect();
  if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
  if (document.elementFromPoint(x, y)?.closest('aside.open,#fab,#walkOverlay,#joy,#walkExit')) return null;
  const preview = $('#view3d').getBoundingClientRect();
  if (is3D() || (viewMode === 'split' && x >= preview.left)) return window.View3D?.groundAt(x, y) || null;
  const p = toMM({clientX:x, clientY:y}); return {x:p.x, y:p.y, s:view.s};
}
addEventListener('pointermove', e => {
  if (!libDrag || e.pointerId !== libDrag.id) return;
  const {it} = libDrag;
  if (!libDrag.ghost){
    if (Math.hypot(e.clientX-libDrag.sx, e.clientY-libDrag.sy) < TAP) return;
    const g = libDrag.ghost = document.createElement('div'); g.id = 'ghost';
    g.innerHTML = `<svg viewBox="${-it[2]/2} ${-it[3]/2} ${it[2]} ${it[3]}">${furnSVG(it[0],it[2],it[3],it[4])}</svg>`;
    document.body.appendChild(g); libDrag.el.classList.add('dragging');
  }
  // 幽灵图按落点处的比例显示真实大小（3D 中近大远小）
  const g = libDrag.ghost, s = Math.max(dropPoint(e.clientX, e.clientY)?.s || (is3D() ? .05 : view.s), .02);
  Object.assign(g.style, {width:Math.max(28, it[2]*s)+'px', height:Math.max(20, it[3]*s)+'px', left:e.clientX+'px', top:e.clientY+'px'});
  const lib = $('aside.lib');
  if (narrow() && lib.classList.contains('open') && e.clientX > lib.getBoundingClientRect().right) drawer(null);   // 拖出抽屉后自动收起
});
function endLibDrag(e, ok){
  if (!libDrag || e.pointerId !== libDrag.id) return;
  const d = libDrag; libDrag = null;
  d.el.classList.remove('dragging');
  if (d.ghost){
    d.ghost.remove();
    if (!ok) return;
    const p = dropPoint(e.clientX, e.clientY);
    if (p) addItem(d.it, p.x, p.y);
    else if (is3D() && e.clientX > $('#stage').getBoundingClientRect().left) toast(tr('请拖到地面上', 'Drop it on the floor'));
    return;
  }
  if (!ok) return;
  // 轻点：放到选中房间中心，否则放到画面中心（3D 取屏幕中心对应的地面位置）
  let p = null;
  if (ui.sel?.kind === 'room'){ const b = bbox(ROOMS.find(r => r.id===ui.sel.id).poly); p = {x:(b[0]+b[2])/2, y:(b[1]+b[3])/2}; }
  else if (is3D()){ const r = $('#stage').getBoundingClientRect(); p = window.View3D.groundAt(r.left + r.width/2, r.top + r.height/2); }
  if (!p) p = {x:view.x0 + svg.clientWidth/2/view.s, y:view.y0 + svg.clientHeight/2/view.s};
  addItem(d.it, p.x, p.y);
  closeDrawers();
}
addEventListener('pointerup', e => endLibDrag(e, true));
addEventListener('pointercancel', e => endLibDrag(e, false));

/* ======================= 导入导出 ======================= */
function download(name, blob){ const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function exportPNG(){
  if (is3D()) return window.View3D.shot();
  const clone = svg.cloneNode(true), W = 3200, H = Math.round(W*BOUNDS.h/BOUNDS.w);
  clone.setAttribute('viewBox', `${BOUNDS.x} ${BOUNDS.y} ${BOUNDS.w} ${BOUNDS.h}`);
  clone.setAttribute('width', W); clone.setAttribute('height', H);
  clone.querySelector('#gSel').innerHTML = '';
  clone.querySelector('#gGrid').innerHTML = `<rect x="-20000" y="-20000" width="55000" height="55000" fill="${ui.layers.grid?'url(#grid)':PAL.paper}"/>`;
  const bg = document.createElementNS('http://www.w3.org/2000/svg','rect');
  Object.entries({x:-20000,y:-20000,width:55000,height:55000,fill:PAL.paper}).forEach(([k,v]) => bg.setAttribute(k,v));
  clone.insertBefore(bg, clone.querySelector('#gGrid'));
  const img = new Image();
  img.onload = () => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    cv.getContext('2d').drawImage(img, 0, 0, W, H);
    cv.toBlob(b => download(tr('户型装修方案', 'floor-plan-design') + '.png', b));
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone));
}

/* ======================= 杂项 ======================= */
// 提示条；act = {label, fn} 时带一个操作按钮（如「撤销」），显示更久
let toastT;
function toast(msg, act){
  const t = $('#toast'); t.textContent = msg; t.classList.toggle('act', !!act);
  if (act){ const b = document.createElement('button'); b.textContent = act.label; b.onclick = () => { t.classList.remove('show', 'act'); act.fn(); }; t.appendChild(b); }
  t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show', 'act'), act ? 5000 : 1800);
}

/* ======================= 户型切换 ======================= */
function setPlan(id){
  const p = PLANS.find(q => q.id === id);
  if (!p || p.id === PLAN.id) return;
  PLAN = p; applyPlanData();
  store.planId = p.id;
  state = store.work[p.id] || (store.work[p.id] = freshWork(p));
  state.open = state.open || {}; state.furniture = sanitizeFurn(state.furniture, p);
  undoStack.length = 0; redoStack.length = 0; ui.sel = null; ui.mA = null; ui.mCur = null; hoverRoom = '';
  save();
  buildDefs(); buildLib(); renderOpenings(); renderDims(); fitView(); renderAll(); buildPlanList(); renderDesigns();
  window.View3D?.replan();
  window._emitFurnish?.('planChange', p);
  window.syncProjectExtension?.();
  toast(tr(`已切换到「${nm(p.name)}」`, `Switched to "${nm(p.name)}"`));
}
function projectInfo(id){
  return store.projects[id] ||= {updated:0, active:'', name:'', originalName:''};
}
function projectName(p){
  return store.projects[p.id]?.name || nm(p.name);
}
function switchProjectDesign(id){
  const project = projectInfo(PLAN.id);
  if (id === project.active) return;
  const next = id && store.designs.find(d => d.id === id && d.planId === PLAN.id);
  if (id && !next) return;
  if (!project.active) project.original = structuredClone(state);
  const work = next?.work || project.original;
  if (!work) return;
  project.active = id;
  state = fixWork(structuredClone(work), PLAN);
  ui.sel = null; ui.mA = ui.mCur = null; hoverRoom = '';
  undoStack.length = redoStack.length = 0;
  lastSnap=0;
  save(); renderAll(); renderDesigns(); renderHist();
}
function createProjectDesign(copy){
  const name = prompt(tr('方案名称', 'Design name'), copy ? tr('当前方案副本','Copy of current design') : tr('新方案','New design'))?.trim();
  if (!name) return;
  const work = copy ? structuredClone(state) : freshWork(PLAN);
  const entry = {id:'d'+uid(), name:name.slice(0,80), planId:PLAN.id, work, ts:Date.now()};
  store.designs.push(entry);
  switchProjectDesign(entry.id);
}
function registerTemplateProject(template,name){
  const base=PLANS.find(p=>p.id===template.templateId)||template;
  const id='project'+uid();
  const project={...structuredClone(base),id,templateId:base.id};
  PLANS.push(project);
  Object.assign(projectInfo(id), {name:name.slice(0,80),templateId:base.id});
  return project;
}
function newTemplateProject(){
  const templates=PLANS.filter(p=>!p.draft&&!p.templateId);
  openDialog({
    title:tr('使用预设户型新建项目','New project from a template'),wide:true,
    body:`<div class="ggrid">${templates.map(p=>`<button class="gcard" data-new-template="${esc(p.id)}">
      <div class="gthumb">${planThumb(p)}</div><b>${esc(nm(p.name))}</b></button>`).join('')}</div>`,
    onOpen:()=>$('#dlgBody').querySelectorAll('[data-new-template]').forEach(btn=>btn.onclick=()=>{
      const template=templates.find(p=>p.id===btn.dataset.newTemplate);
      const name=prompt(tr('项目名称','Project name'),nm(template.name))?.trim();
      if(!name)return;
      const project=registerTemplateProject(template,name);
      closeDialog(); setPlan(project.id);
    })
  });
}
function openProjects(){
  const ids = new Set([PLAN.id,...Object.keys(store.work),...Object.keys(store.drafts||{}),...store.designs.map(d=>d.planId)]);
  const projects = PLANS.filter(p=>ids.has(p.id)&&!store.projects[p.id]?.buildingRoot)
    .sort((a,b)=>(store.projects[b.id]?.updated||0)-(store.projects[a.id]?.updated||0));
  openDialog({
    title:tr('我的项目','My projects'), wide:true,
    body:`<div class="actions">
        <button class="btn" id="projectTemplate">${tr('从预设户型开始','Start from a template')}</button>
        <button class="btn" id="projectBlank">${tr('绘制空白户型','Draw a floor plan')}</button>
        <button class="btn" id="projectPhoto">${tr('上传户型图','Upload a floor plan')}</button>
      </div><div class="ggrid projects-grid">${projects.map(p=>{
        const n=1+store.designs.filter(d=>d.planId===p.id).length, updated=store.projects[p.id]?.updated;
        return `<div class="project-card"><button class="gcard" data-project="${p.id}">
          <div class="gthumb">${planThumb(p)}</div><b>${esc(projectName(p))}</b>
          <small>${n} ${tr('套方案','designs')} · ${updated?new Date(updated).toLocaleString():tr('已有项目','Existing project')}</small>
        </button><button class="btn" data-project-rename="${p.id}">${tr('重命名','Rename')}</button></div>`;
      }).join('')}</div>`,
    onOpen:()=>{
      $('#projectTemplate').onclick = newTemplateProject;
      $('#projectBlank').onclick = () => openDraft();
      $('#projectPhoto').onclick = () => openDraft(null,false,true);
      $('#dlgBody').querySelectorAll('[data-project]').forEach(btn=>btn.onclick=()=>{
        closeDialog(); setPlan(store.projects[btn.dataset.project]?.lastFloor||btn.dataset.project);
      });
      $('#dlgBody').querySelectorAll('[data-project-rename]').forEach(btn=>btn.onclick=()=>{
        const p=PLANS.find(p=>p.id===btn.dataset.projectRename);
        const name=prompt(tr('项目名称','Project name'),projectName(p))?.trim();
        if(!name)return;
        projectInfo(p.id).name=name.slice(0,80);
        save(); updateHeader(); openProjects();
      });
    }
  });
}
$('#projectsBtn').onclick = openProjects;
$('#projectDesign').onchange = e => switchProjectDesign(e.target.value);
$('#newProjectDesign').onclick = () => createProjectDesign(false);
$('#copyProjectDesign').onclick = () => createProjectDesign(true);
$('#renameProjectDesign').onclick = () => {
  const project=projectInfo(PLAN.id);
  const design=store.designs.find(d=>d.id===project.active&&d.planId===PLAN.id);
  const name=prompt(tr('方案名称','Design name'),design?.name||project.originalName||tr('主方案','Main design'))?.trim();
  if(!name)return;
  if(design)design.name=name.slice(0,80);
  else project.originalName=name.slice(0,80);
  save();renderDesigns();
};
function planThumb(p){
  let xs = [], ys = [];
  p.walls.forEach(w => { xs.push(w[0], w[2]); ys.push(w[1], w[3]); });
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = 140;
  const rooms = p.rooms.filter(r => r.counted !== false)
    .map(r => `<polygon points="${r.poly.map(q => q.join(',')).join(' ')}" fill="#cbbFa8" opacity=".5"/>`).join('');
  const walls = p.walls.map(w =>
    w.axis?`<polygon points="${axisPoints(w).join(' ')}" fill="#57514a"/>`:
    `<rect x="${w[0]}" y="${w[1]}" width="${w[2]-w[0]}" height="${w[3]-w[1]}" fill="${w[4]==='b' ? '#2b2824' : w[4]==='e' ? '#57514a' : '#9b9285'}"/>`).join('');
  return `<svg viewBox="${x0-pad} ${y0-pad} ${x1-x0+2*pad} ${y1-y0+2*pad}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${rooms}${walls}</svg>`;
}
function buildPlanList(){
  const c = $('#planCnt'); if (c) c.textContent = PLANS.length;
  renderGallery();
}
// 户型库：按居室筛选的卡片画廊（户型多了以后下拉菜单不好找）
const CN_NUM = {一:1, 两:2, 二:2, 三:3, 四:4, 五:5};
const bedsOf = p => /开间/.test(p.name) ? 0 : CN_NUM[(p.name.match(/([一两二三四五])室/) || [])[1]] ?? (/三居/.test(p.name) ? 3 : 1);
const bathsOf = p => CN_NUM[(p.name.match(/([一两二三])卫/) || [])[1]] ?? 1;
const netOf = p => p.rooms.filter(r => r.counted !== false).reduce((a, r) => a + area(r.poly), 0);
let galleryF = 'all';
function openPlans(){
  const edit=PLAN.draft?`<button class="btn" id="copyDraft">${tr('编辑当前结构 · 另存版本','Edit structure · Save version')}</button>`:'';
  openDialog({title:tr('户型库','Floor Plans'),wide:true,
    body:`<div class="actions"><button class="btn" id="newDraft">${tr('＋ 上传户型图 / 绘制户型','＋ Upload / Draw Floor Plan')}</button>${edit}<span id="resumeDraft"></span></div><div id="gallery"></div>`,
    onOpen:()=>{
      $('#newDraft').onclick=()=>openDraft();
      if(PLAN.draft)$('#copyDraft').onclick=()=>openDraft(PLAN.draft);
      const host=$('#resumeDraft');
      for(const key of ['new',...(PLAN.draft?[PLAN.id]:[])]){
        studioRecord('draft:'+key).then(record=>{
          if(!record||!host.isConnected)return;
          const btn=document.createElement('button');btn.className='btn';
          btn.textContent=key==='new'?tr('继续未完成的新户型','Resume unfinished new plan'):tr('继续编辑当前草稿','Resume current draft');
          btn.onclick=()=>openDraft(key==='new'?null:PLAN.draft,true);
          host.append(btn);
        }).catch(()=>{});
      }
      renderGallery();
    }});
}
function renderGallery(){
  const el = $('#gallery'); if (!el) return;
  const F = [['all', '全部', 'All'], ['1', '开间 · 一居', 'Studio · 1BR'], ['2', '两居', '2BR'], ['3', '三居', '3BR'], ['4', '四居及以上', '4BR+']];
  const ok = p => galleryF === 'all' || (galleryF === '1' ? bedsOf(p) <= 1 : galleryF === '4' ? bedsOf(p) >= 4 : bedsOf(p) === +galleryF);
  const list = PLANS.filter(ok).sort((a, b) => netOf(a) - netOf(b));
  el.innerHTML = `<div class="chiprow gfil">${F.map(([k, zh, en]) => `<button class="btn chip ${galleryF === k ? 'on' : ''}" data-gf="${k}">${tr(zh, en)} <small>${PLANS.filter(p => k === 'all' || (k === '1' ? bedsOf(p) <= 1 : k === '4' ? bedsOf(p) >= 4 : bedsOf(p) === +k)).length}</small></button>`).join('')}</div>
    <div class="ggrid">${list.map(p => { const n = store.work[p.id]?.furniture?.length, on = p.id === PLAN.id;
      return `<button class="gcard ${on ? 'on' : ''}" data-plan="${p.id}">
        <div class="gthumb">${planThumb(p)}${on ? `<i class="gcur">${tr('当前', 'Current')}</i>` : ''}</div>
        <b>${esc(nm(p.name))}</b>
        <div class="gtags">${p.draft?`<span>${tr('自绘户型','Custom draft')}</span>`:`<span>${bedsOf(p) ? tr(`${bedsOf(p)} 室`, `${bedsOf(p)} BR`) : tr('开间', 'Studio')}</span><span>${tr(`${bathsOf(p)} 卫`, `${bathsOf(p)} BA`)}</span>`}<span>${netOf(p).toFixed(1)} m²</span></div>
        <small>${n != null ? tr(`已布置 ${n} 件 · 自动保存`, `${n} items · autosaved`) : tr('默认布置', 'Default layout')}</small></button>`; }).join('')}</div>`;
  el.querySelectorAll('[data-gf]').forEach(b => b.onclick = () => { galleryF = b.dataset.gf; renderGallery(); });
  el.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => { closeDialog(); setPlan(b.dataset.plan); });
}
$('#planBtn').onclick = () => openPlans();

/* ======================= 主题 ======================= */
const THEME_KEY = 'huxing-theme';
function curTheme(){ return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
function setTheme(t){
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch(e) {}
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = t === 'dark' ? '#0c0b09' : '#1b1916';
  PAL = t === 'dark' ? PAL_DARK : PAL_LIGHT;
  const b = $('#themeBtn'), q = $('#themeQuick'), next = t === 'dark' ? tr('亮色', 'Light') : tr('暗色', 'Dark');
  b.innerHTML = ico(t === 'dark' ? 'sun' : 'moon') + next; b.classList.toggle('on', t === 'dark');
  q.innerHTML = ico(t === 'dark' ? 'sun' : 'moon'); q.title = tr(`切换为${next}主题`, `Switch to ${next.toLowerCase()} theme`);
  buildDefs(); renderAll();
  window.View3D?.retheme();
  window._emitFurnish?.('themeChange', t);
}
$('#themeBtn').onclick = $('#themeQuick').onclick = () => setTheme(curTheme() === 'dark' ? 'light' : 'dark');

/* ======================= 多命名方案 ======================= */
function renderDesigns(){
  const box = $('#designList'); if (!box) return;
  const list = store.designs.filter(d => d.planId === PLAN.id);
  const project = projectInfo(PLAN.id);
  if(!list.some(d=>d.id===project.active)) project.active='';
  $('#projectDesign').innerHTML = `<option value="">${esc(project.originalName||tr('主方案','Main design'))}</option>`+
    list.map(d=>`<option value="${esc(d.id)}">${esc(d.name)}</option>`).join('');
  $('#projectDesign').value = project.active;
  box.innerHTML = list.length ? list.map(d =>
    `<div class="dsn"><button class="btn" data-dload="${d.id}" title="${tr('载入此方案', 'Load this design')}">${esc(d.name)}</button>
     <button class="btn danger" data-ddel="${d.id}" title="${tr('删除方案', 'Delete design')}" aria-label="${tr('删除方案', 'Delete design')}">×</button></div>`).join('')
    : `<div class="muted empty">${tr('暂无已保存方案', 'No saved designs yet')}</div>`;
  box.querySelectorAll('[data-dload]').forEach(b => b.onclick = () => {
    const d = store.designs.find(x => x.id === b.dataset.dload); if (!d) return;
    switchProjectDesign(d.id); $('#fileMenu').open = false;
    toast(tr(`已载入「${d.name}」`, `Loaded "${d.name}"`));
  });
  box.querySelectorAll('[data-ddel]').forEach(b => b.onclick = () => {
    if (!confirm(tr('删除该方案？', 'Delete this design?'))) return;
    if (project.active === b.dataset.ddel) switchProjectDesign('');
    store.designs = store.designs.filter(x => x.id !== b.dataset.ddel); save(); renderDesigns();
  });
}
$('#saveDesign').onclick = () => {
  const def = tr('方案 ', 'Design ') + new Date().toLocaleDateString();
  const name = prompt(tr('方案名称：', 'Design name:'), def); if (!name) return;
  store.designs.push({id:'d'+Date.now().toString(36), name, planId:PLAN.id, ts:Date.now(), work:JSON.parse(JSON.stringify(state))});
  save(); renderDesigns(); toast(tr('已保存当前布置', 'Design saved'));
};

/* ======================= 历史快照（防误操作，跨会话） ======================= */
const HIST_KEY = 'huxing-history';
let hist = (() => { try { const h = JSON.parse(localStorage.getItem(HIST_KEY)); return Array.isArray(h) ? h : []; } catch(e) { return []; } })();
let lastSnap = 0;
function snapshot(force){
  const now = Date.now();
  if (!force && now - lastSnap < 30000) return;     // 节流：30 秒内只存一次（force 用于导入/重置等大动作）
  lastSnap = now;
  hist.unshift({ts: now, planId: PLAN.id, designId:projectInfo(PLAN.id).active, n: state.furniture.length, data: JSON.parse(JSON.stringify(state))});
  hist = hist.slice(0, 8);
  try { localStorage.setItem(HIST_KEY, JSON.stringify(hist)); } catch(e) {}
  renderHist();
}
function renderHist(){
  const box = $('#histList'); if (!box) return;
  const list = hist.filter(h => h.planId === PLAN.id && (h.designId||'') === projectInfo(PLAN.id).active);
  box.innerHTML = list.length ? list.map(h =>
    `<div class="dsn"><button class="btn" data-hload="${h.ts}" title="${tr('恢复此快照', 'Restore this snapshot')}">${new Date(h.ts).toLocaleString()} · ${h.n}${tr(' 件', ' items')}</button></div>`).join('')
    : `<div class="muted empty">${tr('暂无历史快照', 'No snapshots yet')}</div>`;
  box.querySelectorAll('[data-hload]').forEach(b => b.onclick = () => {
    const h = list.find(x => x.ts === +b.dataset.hload); if (!h) return;
    const before = snap(); state = fixWork(JSON.parse(JSON.stringify(h.data)), PLAN); ui.sel = null;
    commit(before); renderAll(); $('#fileMenu').open = false;
    toast(tr('已恢复历史快照', 'Snapshot restored'));
  });
}

/* ======================= 分享链接（方案编码进 URL，客户打开即还原） ======================= */
const b64url = {
  enc: bytes => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec: str => { const s = str.replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
    return Uint8Array.from(bin, c => c.charCodeAt(0)); },
};
async function compressJSON(json){
  const src = new TextEncoder().encode(json);
  if ('CompressionStream' in window){
    const out = await new Response(new Blob([src]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return 'z' + b64url.enc(new Uint8Array(out));
  }
  return 'r' + b64url.enc(src);
}
async function decompressJSON(str){
  const raw = b64url.dec(str.slice(1));
  const out = str[0] === 'z'
    ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
    : raw.buffer;
  return new TextDecoder().decode(out);
}
$('#shareLink').onclick = async () => {
  const v = await compressJSON(JSON.stringify({...state,draft:PLAN.draft,projectName:PLAN.templateId?projectName(PLAN):undefined}));
  const url = location.href.split('#')[0] + '#p=' + (PLAN.templateId||PLAN.id) + '&v=' + v;
  try { await navigator.clipboard.writeText(url); toast(tr('分享链接已复制，发给客户打开即可还原', 'Share link copied')); }
  catch(e){ prompt(tr('复制分享链接：', 'Copy share link:'), url); }
  $('#fileMenu').open = false;
  snapshot(true);
};
let lastHash = '';
const loadFromHash = async () => {   // 从分享链接载入（新标签打开或同页粘贴均可）
  const m = location.hash.match(/^#p=(\w+)&v=(.+)$/);
  if (!m || m[0] === lastHash) return;
  lastHash = m[0];
  try {
    let plan = PLANS.find(p => p.id === m[1]);
    const work = JSON.parse(await decompressJSON(m[2]));
    if (!Array.isArray(work.furniture)||work.furniture.length>2000) throw 0;
    if(work.draft){plan=registerDraft(work.draft);delete work.draft;}
    if(!plan)throw 0;
    if(typeof work.projectName==='string'&&!plan.draft)plan=registerTemplateProject(plan,work.projectName);
    delete work.projectName;
    if(store.work[plan.id]){
      const previous=store.work[plan.id];
      store.designs.push({id:'d'+uid(),name:tr('分享载入前 · ','Before shared link · ')+new Date().toLocaleString(),planId:plan.id,ts:Date.now(),work:structuredClone(previous)});
    }
    const before = plan===PLAN ? snap() : null;
    PLAN = plan; applyPlanData(); store.planId = plan.id;
    state = fixWork(work, plan); store.work[plan.id] = state; save();
    if (before){ commit(before); } else { undoStack.length = 0; redoStack.length = 0; }
    ui.sel = null;
    buildDefs(); buildLib(); renderOpenings(); renderDims(); fitView(); renderAll(); buildPlanList(); renderDesigns();
    window.View3D?.replan();
    history.replaceState(null, '', location.pathname + location.search);   // 载入后清掉 hash，之后的编辑走自动保存
    toast(tr('已载入分享的方案', 'Shared design loaded'));
  } catch(e) { toast(tr('分享链接无效', 'Invalid share link')); }
};
addEventListener('hashchange', loadFromHash);
loadFromHash();

/* ======================= 打印 ======================= */
let printTheme = null;
addEventListener('beforeprint', () => {
  printTheme = curTheme();
  if (printTheme === 'dark') setTheme('light');           // 打印输出固定用浅色
  const b = PLAN.bounds;
  svg.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`);
  // 打印抬头：方案名 + 面积表
  const tot = ROOMS.filter(r => r.counted !== false).reduce((a,r) => a + area(r.poly), 0);
  $('#printHead').innerHTML = `<h2>${esc(nm(PLAN.name))} · ${tr('装修方案','Design')}</h2>
    <div class="sub">${new Date().toLocaleString()} · ${tr('套内使用面积','Net area')} ≈ ${fmt(tot)} m² · ${tr('家具','Items')} ${state.furniture.length}${tr(' 件','')}</div>
    <table>${ROOMS.map(r => `<tr><td style="padding-right:16px">${esc(nm(state.rooms[r.id].name))}${r.counted === false ? ' *' : ''}</td><td style="text-align:right">${fmt(area(r.poly))} m²</td></tr>`).join('')}</table>`;
});
addEventListener('afterprint', () => { if (printTheme === 'dark') setTheme('dark'); printTheme = null; applyView(); });
$('#printPlan').onclick = () => window.print();

/* ======================= 家具库：搜索 / 分类 / 最近使用 ======================= */
const libUI = {q:'', cat:'all'};
const RECENT_KEY = 'huxing-recent';
let recents = (() => { try { const r = JSON.parse(localStorage.getItem(RECENT_KEY));
  return Array.isArray(r) ? r.filter(n => libAll().some(c => c.items.some(i => i[1] === n))) : []; } catch(e) { return []; } })();
const findItem = n => { const L = libAll(); for (let ci = 0; ci < L.length; ci++){ const ii = L[ci].items.findIndex(i => i[1] === n); if (ii >= 0) return [ci, ii]; } return null; };
function recentsHTML(){
  const cards = recents.map(findItem).filter(Boolean).map(([ci,ii]) => itemCard(LIB[ci].items[ii], ci, ii)).join('');
  return cards ? `<div id="recentSec"><h4>${tr('最近使用', 'Recent')}</h4><div class="lib-grid">${cards}</div></div>` : '';
}
function pushRecent(it){
  recents = [it[1], ...recents.filter(n => n !== it[1])].slice(0, 8);
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(recents)); } catch(e) {}
  const sec = $('#recentSec');
  if (sec) sec.outerHTML = recentsHTML();
  else if (libUI.cat === 'all' && !libUI.q.trim()) buildLib();
}
function buildCats(){
  const cats = ['all', FAV_CAT, ...libAll().map(c => c.cat)];
  if (!cats.includes(libUI.cat)) libUI.cat = 'all';
  $('#libCats').innerHTML = cats.map(c => {
    let label = c === 'all' ? tr('全部', 'All') : c === FAV_CAT ? (favs.size ? `${nm(c)} ${favs.size}` : nm(c)) : nm(c);
    return `<button class="btn ${libUI.cat === c ? 'on' : ''}" data-cat="${c}">${label}</button>`;
  }).join('');
  document.querySelectorAll('#libCats [data-cat]').forEach(b => b.onclick = () => { libUI.cat = b.dataset.cat; buildCats(); buildLib(); });
}


/* ======================= 2D / 3D 切换 ======================= */
let viewMode = '2d', switching = false;
const is3D = () => viewMode === '3d';
let splitSyncFrame = 0;
function queueSplitSync(){
  if (viewMode !== 'split' || splitSyncFrame) return;
  splitSyncFrame = requestAnimationFrame(() => {
    splitSyncFrame = 0;
    if (viewMode === 'split') window.View3D?.sync();
  });
}
const splitViewport = matchMedia('(min-width: 761px)');
const viewDivider = $('#viewDivider');
let splitPercent = 50;
function resizeSplit(percent){
  splitPercent = Math.max(30, Math.min(70, percent));
  stageEl.style.setProperty('--split-width', splitPercent+'%');
  viewDivider.setAttribute('aria-valuenow', Math.round(splitPercent));
}
viewDivider.onpointerdown = e => viewDivider.setPointerCapture(e.pointerId);
viewDivider.onpointermove = e => {
  if (!viewDivider.hasPointerCapture(e.pointerId)) return;
  const rect = stageEl.getBoundingClientRect();
  resizeSplit((e.clientX-rect.left)/rect.width*100);
};
viewDivider.onkeydown = e => {
  if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  resizeSplit(splitPercent+(e.key === 'ArrowLeft' ? -2 : 2));
};
function showView(m){
  viewMode = m;
  document.body.classList.toggle('m3d', m === '3d');
  document.body.classList.toggle('split-view', m === 'split');
  stageEl.classList.toggle('split', m === 'split');
  viewDivider.hidden = m !== 'split';
  document.querySelectorAll('#viewSeg [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === m)));
  syncViewTip();
}
splitViewport.addEventListener('change', () => {
  if (!splitViewport.matches && viewMode === 'split') setView('2d');
});
const TIPS = () => COARSE
  ? {'2d':tr('点或拖动家具库添加 · 单指拖动平移 · 双指缩放 · 选中家具后底部工具条可旋转 / 复制 / 删除', 'Tap or drag from the library · 1 finger pans · pinch zooms · bottom bar rotates / duplicates / deletes'),
     '3d':tr('单指旋转 · 双指缩放 / 平移 · 点家具或地面编辑 · 点门开关', '1 finger orbits · 2 fingers zoom / pan · tap furniture or floor to edit · tap doors to open')}
  : {'2d':tr('拖动左侧家具到平面图 · 滚轮缩放 · 拖动空白处平移 · T 切换 3D', 'Drag furniture onto the plan · scroll to zoom · drag empty space to pan · T for 3D'),
     '3d':tr('3D 场景与平面方案实时同步 · 右侧面板修改会立即生效 · T 返回 2D', '3D stays in sync with the plan · panel edits apply instantly · T for 2D')};
function syncViewTip(){
  $('#tip').textContent = viewMode === 'split'
    ? tr('左侧编辑平面 · 右侧检查 3D · 拖动分隔线调整宽度', 'Edit the plan on the left · preview in 3D on the right · drag to resize')
    : TIPS()[viewMode];
}
async function setView(m){
  if (m === 'split' && !splitViewport.matches) m = '2d';
  if (m === viewMode || switching) return;
  if (!window.View3D) return toast(tr('当前浏览器不支持 3D 场景', '3D is not supported in this browser'));
  switching = true; document.body.classList.add('busy');
  const previous = viewMode;
  try {
    if (previous === 'split' || m === 'split'){
      if (m !== '2d') await window.View3D.load();
      if (m === 'split' && !splitViewport.matches) m = '2d';
      if (m !== 'split' && previous === '3d') return;
      showView(m);
      if (m === '2d') await window.View3D.exit(true);
      else await window.View3D.enter(true);
      applyView();
    } else if (m === '3d'){
      // three.js 按需加载：首次进入 3D 时才解析引擎（约 0.7 MB），2D 启动不受影响
      const slow = setTimeout(() => toast(tr('正在加载 3D 引擎…', 'Loading 3D engine…')), 200);
      try { await window.View3D.load(); } finally { clearTimeout(slow); }
      showView(m);
      if (ui.tool !== 'select') setTool('select'); ui.mA = null; await window.View3D.enter();
    } else { showView(m); await window.View3D.exit(); applyView(); }
  } catch(e) {
    console.error(e);
    showView('2d');
    await window.View3D.exit(true);
    toast(tr('3D 引擎加载失败', 'Failed to load the 3D engine'));
  } finally {
    switching = false; document.body.classList.remove('busy');
    if (viewMode === 'split' && !splitViewport.matches) setView('2d');
  }
}
document.querySelectorAll('.menu-pop .btn').forEach(b => b.addEventListener('click', () => b.closest('details').open = false));
document.querySelectorAll('#viewSeg .btn').forEach(b => b.onclick = () => setView(b.dataset.view));
['pointerenter', 'pointerdown', 'focusin'].forEach(t => $('#viewSeg').addEventListener(t, () => window.View3D?.load().catch(() => {}), {once:true}));

document.querySelectorAll('#tools .btn').forEach(b => b.onclick = () => setTool(b.dataset.tool));
function setLayer(k, v){
  ui.layers[k] = v; saveUI(); syncLayerBtns();
  if (k === 'dims') $('#gDims').setAttribute('display', ui.layers.dims ? 'inline' : 'none');
  else if (k === 'clear') renderSel();
  else if (k !== 'wallSnap' && k !== 'guides') renderAll();
}
function syncLayerBtns(){
  document.querySelectorAll('[data-layer]').forEach(b => b.classList.toggle('on', !!ui.layers[b.dataset.layer]));
  document.querySelectorAll('[data-grid]').forEach(b => b.classList.toggle('on', +b.dataset.grid === ui.grid));
}
document.querySelectorAll('[data-layer]').forEach(b => b.onclick = () => setLayer(b.dataset.layer, !ui.layers[b.dataset.layer]));
document.querySelectorAll('[data-grid]').forEach(b => b.onclick = () => { ui.grid = +b.dataset.grid; saveUI(); syncLayerBtns(); });
$('#furnHidden').onclick = () => setLayer('furn', true);
$('#resetBtn').onclick = $('#resetMenu').onclick = () => openReset();
$('#helpBtn').onclick = () => openHelp();
$('#addCustom').onclick = () => openCustom();
$('#exportCsv').onclick = exportCSV;
$('#zoomIn').onclick = () => zoomCenter(1.25);
$('#zoomOut').onclick = () => zoomCenter(.8);
// 点比例在常用出图比例间循环（取比当前更小的下一档，到头回到最大）
$('#hudRatio').onclick = () => { const cur = 1/(view.s*PX_MM), steps = [50, 60, 100, 200]; setRatio(steps.find(r => r > cur + 1) || steps[0]); };
$('#fit').onclick = fitView;
$('#s60').onclick = () => { setRatio(60); toast(tr('已按 1:60 显示（与原始户型图同比例）', 'Showing at 1:60 (same scale as the original plan)')); };
$('#s100').onclick = () => setRatio(100);
$('#undo').onclick = undo; $('#redo').onclick = redo;
$('#clearAll').onclick = clearLayout;

/* 全屏：标准 API + Safari（iPad）的 webkit 前缀版本 */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
function toggleFullscreen(){
  const de = document.documentElement;
  if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  else {
    const req = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!req) return toast(tr('当前浏览器不支持网页全屏，可在 Safari 中「添加到主屏幕」后以全屏方式打开', 'Fullscreen is not supported here — in Safari, use "Add to Home Screen" to open it fullscreen'));
    Promise.resolve(req.call(de)).catch(() => toast(tr('无法进入全屏', 'Could not enter fullscreen')));
  }
}
function syncFullscreen(){
  const on = !!fsEl(), b = $('#fullscreen');
  b.title = (on ? tr('退出全屏', 'Exit fullscreen') : tr('全屏', 'Fullscreen')) + ' (Shift+F)';
  b.setAttribute('aria-pressed', on);
}
$('#fullscreen').onclick = toggleFullscreen;
['fullscreenchange', 'webkitfullscreenchange'].forEach(t => document.addEventListener(t, syncFullscreen));
// 已从主屏幕以独立 App 方式打开时本就是全屏，隐藏按钮
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) $('#fullscreen').hidden = true;
$('#tgLib').onclick = () => drawer('lib');
$('#tgPanel').onclick = () => drawer('panel');
// 菜单在顶栏偏左（如户型菜单、折行后的文件菜单）时改为左对齐，避免弹出层超出屏幕
document.querySelectorAll('details.menu').forEach(m => m.addEventListener('toggle', () => {
  if (!m.open) return;
  const pop = m.querySelector('.menu-pop'); pop.classList.remove('pop-left');
  if (pop.getBoundingClientRect().left < 8) pop.classList.add('pop-left');
}));
// 触屏上点菜单以外的地方收起下拉菜单
document.addEventListener('pointerdown', e => { document.querySelectorAll('details.menu').forEach(m => { if (m.open && !m.contains(e.target)) m.open = false; }); });
matchMedia('(max-width:1100px)').addEventListener('change', () => drawer(null));
drawer(null);                                  // 恢复上次的面板收起状态
$('#exportPng').onclick = exportPNG;
$('#exportJson').onclick = () => download(tr('户型装修方案', 'floor-plan-design') + '-' + PLAN.id + '.json',
  new Blob([JSON.stringify({...state,plan:PLAN.templateId||PLAN.id,name:PLAN.name,draft:PLAN.draft,projectName:PLAN.templateId?projectName(PLAN):undefined}, null, 2)], {type:'application/json'}));
$('#importJson').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = e => {
  const file = e.target.files[0]; if (!file) return;
  file.text().then(txt => {
    try {
      if (file.size > 3e6) throw 'size';
      const s = JSON.parse(txt);
      if (!Array.isArray(s.furniture) || s.furniture.length > 2000) throw 0;
      if(s.draft){s.plan=registerDraft(s.draft).id;delete s.draft;}
      const base=PLANS.find(p=>p.id===s.plan);
      if(typeof s.projectName==='string'&&base&&!base.draft)s.plan=registerTemplateProject(base,s.projectName).id;
      delete s.projectName;
      if (s.plan && s.plan !== PLAN.id && PLANS.some(p => p.id === s.plan)) setPlan(s.plan);   // 方案属于其他户型时先切换
      // 逐条校验：跳过无效条目、把位置异常的家具移回户型内，而不是整份拒收
      const total = s.furniture.length; rescued = 0;
      delete s.plan; delete s.name; const b = snap(); state = fixWork(s, PLAN);
      if (total && !state.furniture.length){ state = JSON.parse(b); throw 0; }
      ui.sel = null; commit(b); renderAll();
      const skipped = total - state.furniture.length;
      toast(tr(`方案已导入：${state.furniture.length} 件家具`, `Imported ${state.furniture.length} items`)
        + (skipped ? tr(`，跳过 ${skipped} 条无效数据`, `, skipped ${skipped} invalid`) : '')
        + (rescued ? tr(`，${rescued} 件移回户型内`, `, ${rescued} moved back inside`) : ''), {label:tr('撤销', 'Undo'), fn:undo});
      rescued = 0;
    }
    catch(err){ toast(err === 'size' ? tr('文件过大（上限 3MB）', 'File too large (max 3MB)') : tr('文件格式不正确', 'Invalid file format')); }
  });
  e.target.value = '';
};
$('#libSearch').addEventListener('input', e => { libUI.q = e.target.value; buildLib(); });
// 横竖屏切换、表头换行等都会改变画布尺寸；尺寸从 0 恢复（如首次布局）时重新适应窗口
// 其余尺寸变化（收起 / 展开面板等）保持画面中心不动
let lastW = 0, lastH = 0;
new ResizeObserver(() => {
  const w = svg.clientWidth, h = svg.clientHeight; if (!w) return;
  if (!lastW) fitView();
  else { view.x0 -= (w - lastW)/2/view.s; view.y0 -= (h - lastH)/2/view.s; applyView(); }
  lastW = w; lastH = h;
}).observe(svg);

function setLang(l){
  LANG = l; try { localStorage.setItem(LANG_KEY, l); } catch(e) {}
  applyStaticLang(); syncFullscreen(); syncModeHint(); syncPaneBtns();
  buildCats(); buildLib(); buildPlanList(); renderDesigns(); renderHist(); renderOpenings(); renderAll(); syncSaved();
  setTheme(curTheme());
  syncViewTip();
  window.View3D?.relang();
  window._emitFurnish?.('langChange', l);
}

$('#langSel').onclick = e => { const l = e.target.closest('[data-lang]')?.dataset.lang; if (l && l !== LANG) setLang(l); };

applyStaticLang(); syncFullscreen();
setTheme((() => { try { return localStorage.getItem(THEME_KEY); } catch(e) { return null; } })() ||
  (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
applyPlanData(); state.furniture = sanitizeFurn(state.furniture, PLAN);
syncLayerBtns(); buildCats(); buildLib(); buildSets(); buildPlanList(); renderOpenings(); renderDims();
$('#tip').textContent = TIPS()['2d'];
fitView(); renderAll(); renderDesigns();
if (rescued){ save(); toast(tr(`已把 ${rescued} 件位置异常的家具移回户型内`, `Moved ${rescued} misplaced item(s) back into the plan`)); rescued = 0; }
