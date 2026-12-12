/* Axis-aligned rooms use wall centre lines in mm. Only the compact draft is persisted. */
function draftEdges(boxes){
  return boxes.flatMap(([x,y,w,h])=>[
    [0,y,x,x+w,1],[0,y+h,x,x+w,-1],[1,x,y,y+h,1],[1,x+w,y,y+h,-1]
  ]);
}
const _t = (zh, en) => typeof tr === 'function' ? tr(zh, en) : zh;
const _nm = s => typeof nm === 'function' ? nm(s) : s;
function makeDraftPlan(d,id){
  if(d.lines)return networkPlan(d,id);
  const check=(ok,msg)=>{ if(!ok) throw Error(msg); };
  const {boxes,cuts,thick}=d, t=thick/2;
  check(Number.isInteger(thick)&&thick>=80&&thick<=400,_t('墙厚应为 80–400 mm','Wall thickness must be 80–400 mm'));
  check(Array.isArray(boxes)&&boxes.length&&boxes.length<=60&&Array.isArray(cuts)&&cuts.length<=180,_t('请绘制 1–60 个房间，门窗最多 180 个','Draw 1–60 rooms and at most 180 openings'));
  const valid=(row,n)=>Array.isArray(row)&&row.length===n&&row.every(v=>Number.isInteger(v)&&Math.abs(v)<=100000);
  const rooms=boxes.map((b,i)=>{
    check(valid(b,4),_t('房间坐标无效','Invalid room coordinates'));
    const [x,y,w,h]=b;
    check(Math.min(w,h)>=thick+400,_t('房间净宽和净深至少 400 mm','Room net width and depth must be at least 400 mm'));
    for(const [a,c,l,k] of boxes.slice(0,i)){
      const dx=Math.max(x-a-l,a-x-w),dy=Math.max(y-c-k,c-y-h);
      check(dx>=thick||dy>=thick||dx===0||dy===0,_t('房间重叠或间距小于墙厚，请对齐共墙','Rooms overlap or gap is smaller than wall thickness'));
    }
    return {id:'room'+i,name:'房间 '+(i+1),mat:'wood',at:[x+w/2,y+h/2],poly:R(x+t,y+t,x+w-t,y+h-t)};
  });
  const edges=draftEdges(boxes), walls=[], wins=[], doors=[],dims=[];
  const rect=(v,line,a,b)=>v?[line-t,a,line+t,b]:[a,line-t,b,line+t];
  for(const [i,cut] of cuts.entries()){
    check(valid(cut,5),_t('门窗参数无效','Invalid opening parameters'));
    const [v,line,c,len,kind]=cut,a=c-len/2,b=c+len/2;
    const sides=edges.filter(([k,l,s,e])=>k===v&&l===line&&s<b+t&&e>a-t);
    check(sides.length&&sides.every(([, ,s,e])=>a>=s+t&&b<=e-t)&&len>thick&&kind>=0&&kind<=2,_t('门窗 '+(i+1)+' 超出墙段或靠近墙角，请调整位置或宽度','Opening '+(i+1)+' exceeds wall segment or is too close to a corner'));
    check(!cuts.slice(0,i).some(([k,l,p,w])=>v===k&&line===l&&Math.abs(p-c)<(len+w)/2+40),_t('门窗之间请留出至少 40 mm','Leave at least 40 mm between openings'));
    const r=rect(v,line,a,b),dir=sides[0][4];
    if(kind===2) wins.push({rect:r,sill:.9});
    else {
      check(kind!==1||sides.length===1,_t('入户门应放在外墙上','Entry door must be placed on an exterior wall'));
      doors.push({name:kind?'入户门':'房门',rect:r,len,entry:kind===1,
        h:v?[line+dir*t,a]:[a,line+dir*t],c:v?[0,1]:[1,0],o:v?[dir,0]:[0,dir]});
    }
  }
  check(doors.filter(o=>o.entry).length===1,_t('请在外墙上放置一扇入户门','Place exactly one entry door on an exterior wall'));
  // Split collinear edges at junctions, then subtract openings once per shared wall.
  for(const key of new Set(edges.map(([v,l])=>v+','+l))){
    const [v,l]=key.split(',').map(Number),same=([k,m])=>v===k&&l===m;
    const group=edges.filter(same),pts=[...new Set(group.flatMap(e=>e.slice(2,4)))].sort((a,b)=>a-b);
    for(let i=1;i<pts.length;i++){
      const s=pts[i-1],e=pts[i],n=group.filter(r=>r[2]<=s&&r[3]>=e).length;
      if(!n) continue;
      // Horizontal walls cover each junction. Vertical segments stop at their faces.
      let start=s+(v?t:-t);
      const add=end=>{if(end>start) walls.push([...rect(v,l,start,end),n===1?'e':'n']);};
      for(const [,,c,w] of cuts.filter(same).sort((a,b)=>a[2]-b[2])){
        if(c>s&&c<e){ add(c-w/2); start=c+w/2; }
      }
      add(e+(v?-t:t));
    }
  }
  const extent=k=>[...new Set(boxes.flatMap(b=>[b[k],b[k]+b[k+2]]))].sort((a,b)=>a-b);
  const xs=extent(0),ys=extent(1),x=xs[0],y=ys[0];
  for(const [p,h,at] of [[xs,1,y-750],[ys,0,x-750]])
    dims.push({h,at,start:p[0],segs:p.slice(1).map((v,i)=>v-p[i])});
  const name=String(d.name||'自绘户型').replace(/[<>&"']/g,'').slice(0,30);
  return {id,name,en:name,walls,doors,wins,slides:[],rooms,dims,defaults:[],draft:d,
    bounds:{x:x-1500,y:y-1500,w:xs.at(-1)-x+2400,h:ys.at(-1)-y+2400}};
}
function registerDraft(d){
  const p=makeDraftPlan(d,'custom'+uid());
  (store.drafts??={})[p.id]=d;
  PLANS.push(p);
  return p;
}
// A wall is [x1,y1,x2,y2,thickness] in millimetres. Openings store distance from its start.
function wallFrame([x,y,X,Y,t]){
  const len=Math.hypot(X-x,Y-y),u=(X-x)/len,v=(Y-y)/len;
  return {len,u,v,at:(a,b=0)=>[x+u*a-v*b,y+v*a+u*b],
    project:([a,b])=>[(a-x)*u+(b-y)*v,(b-y)*u-(a-x)*v]};
}
function studioData(src){
  if(!src)return {name:_t('我的户型','My Floor Plan'),lines:[],holes:[],thick:200};
  if(src.lines)return structuredClone(src);
  const lines=[],holes=[];
  const edges=draftEdges(src.boxes);
  for(const [v,l,a,b] of edges){
    const pts=[...new Set(edges.filter(e=>e[0]===v&&e[1]===l).flatMap(e=>e.slice(2,4)).filter(k=>k>=a&&k<=b))].sort((x,y)=>x-y);
    for(let i=1;i<pts.length;i++){
      const p=pts[i-1],q=pts[i],r=v?[l,p,l,q,src.thick]:[p,l,q,l,src.thick];
      if(!lines.some(w=>String(w)===String(r)))lines.push(r);
    }
  }
  for(const [v,l,c,w,k] of src.cuts){
    const i=lines.findIndex(r=>r[1-v]===l&&r[3-v]===l&&r[v]<c&&r[v+2]>c);
    holes.push([i,c-lines[i][v],w,k]);
  }
  return {name:src.name,thick:src.thick,lines,holes};
}
function matchRoomEdges(oldRoom,newRoom){
  const edges=room=>room.poly.map((p,i)=>wallFrame([...p,...room.poly[(i+1)%room.poly.length]]));
  const before=edges(oldRoom),after=edges(newRoom);
  return after.map(edge=>{
    let best=null;
    before.forEach((previous,index)=>{
      if(previous.u*edge.u+previous.v*edge.v<.97)return;
      const [a,n]=previous.project(edge.at(0)),[b,m]=previous.project(edge.at(edge.len));
      const overlap=Math.min(previous.len,b)-Math.max(0,a);
      const offset=(Math.abs(n)+Math.abs(m))/2;
      if(overlap<Math.min(previous.len,edge.len)*.4||offset>1500)return;
      const score=overlap/Math.max(edge.len,previous.len)-offset/2300;
      if(!best||score>best.score)best={index,previous,edge,score};
    });
    return best;
  });
}
function networkPlan(d,id,preview=false){
  const {lines,holes}=d;
  function check(ok,msg){if(!ok)throw Error(msg);}
  const valid=(r,n)=>Array.isArray(r)&&r.length===n&&r.every(v=>Number.isInteger(v)&&Math.abs(v)<=100000);
  check(Array.isArray(lines)&&lines.length>=3&&lines.length<=240&&Array.isArray(holes)&&holes.length<=180,_t('请绘制闭合墙体，最多 240 面墙、180 个门窗','Draw closed walls (max 240 walls, 180 openings)'));
  check(Number.isInteger(d.thick)&&d.thick>=80&&d.thick<=400,_t('请检查默认墙厚','Check default wall thickness (80–400 mm)'));
  const frames=lines.map((r,i)=>{
    check(valid(r,5)&&r[4]>=80&&r[4]<=400&&wallFrame(r).len>=100,_t('墙 '+(i+1)+' 的长度或厚度无效','Wall '+(i+1)+' has invalid length or thickness'));
    return wallFrame(r);
  });
  const stops=frames.map(f=>new Set([0,f.len]));
  // Split at T and X junctions, keeping the original editable wall intact.
  for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++){
    const a=frames[i],b=frames[j], [x,y]=a.project(lines[j]),[X,Y]=a.project(lines[j].slice(2));
    if(Math.abs(y-Y)<1e-6){
      if(Math.abs(y)<.01)check(Math.max(0,Math.min(x,X))>=Math.min(a.len,Math.max(x,X))-.01,_t('墙 '+(i+1)+' 与墙 '+(j+1)+' 重叠','Wall '+(i+1)+' overlaps wall '+(j+1)));
      continue;
    }
    const k=y/(y-Y),dist=x+(X-x)*k;
    if(k< -1e-8||k>1+1e-8||dist<-.001||dist>a.len+.001)continue;
    if(dist>.001&&dist<a.len-.001)stops[i].add(dist);
    if(k*b.len>.001&&(1-k)*b.len>.001)stops[j].add(k*b.len);
  }
  const nodes=new Map(), half=[],spans=[];
  function node(p){
    const key=p.map(n=>Math.round(n*1000)).join(',');
    if(!nodes.has(key))nodes.set(key,{p,out:[],pad:0});
    return nodes.get(key);
  }
  stops.forEach((set,i)=>{
    const list=[...set].sort((a,b)=>a-b),f=frames[i];
    for(let j=1;j<list.length;j++){
      const s=list[j-1],e=list[j],a=node(f.at(s)),b=node(f.at(e));
      if(a===b)continue;
      const pair=[a,b].map((from,k)=>{
        const to=k?a:b,sign=k?-1:1,u=sign*f.u,v=sign*f.v,t=lines[i][4]/2;
        const h={from,to,i,u,v,t,angle:Math.atan2(v,u)};
        from.pad=Math.max(from.pad,t);from.out.push(h);half.push(h);return h;
      });
      pair[0].rev=pair[1];pair[1].rev=pair[0];spans.push({i,s,e,a,b,pair});
    }
  });
  check(spans.length<=700,_t('交点过多，请简化墙线','Too many wall intersections — please simplify'));
  for(const n of nodes.values()){
    check(n.out.length>1,_t('墙 '+(n.out[0].i+1)+' 有未连接端点（'+n.p.map(Math.round).join('，')+'）','Wall '+(n.out[0].i+1)+' has an unconnected endpoint ('+n.p.map(Math.round).join(', ')+')'));
    n.out.sort((a,b)=>a.angle-b.angle);
  }
  const rooms=[],walls=[],doors=[],wins=[];
  // Follow the right face of each directed edge, then inset the contour by each wall's half width.
  for(const first of half){
    if(first.seen)continue;
    let h=first;const loop=[];
    do{
      h.seen=true;loop.push(h);
      const list=h.to.out;h=list[(list.indexOf(h.rev)+list.length-1)%list.length];
    }while(h!==first);
    const signed=poly=>poly.reduce((sum,[x,y],i)=>{const [a,b]=poly[(i+1)%poly.length];return sum+x*b-y*a;},0)/2;
    if(signed(loop.map(h=>h.from.p))<=0)continue;
    const poly=[];
    loop.forEach((b,i)=>{
      const a=loop[(i+loop.length-1)%loop.length],[x,y]=b.from.p;
      const det=a.u*b.v-a.v*b.u;
      if(Math.abs(det)<1e-7){
        if(a.t!==b.t)poly.push([x-a.v*a.t,y+a.u*a.t]);
        poly.push([x-b.v*b.t,y+b.u*b.t]);
      }else poly.push([x+(a.t*b.u-b.t*a.u)/det,y+(a.t*b.v-b.t*a.v)/det]);
      b.room=true;
    });
    check(signed(poly)>160000&&new Set(loop.map(h=>h.from)).size===loop.length,_t('房间过小或有悬空隔墙，请检查墙线','Room is too small or has a dangling partition wall'));
    // Pick an interior label point even for concave rooms.
    const ys=poly.map(p=>p[1]),min=Math.min(...ys),height=Math.max(...ys)-min;
    let at,best=-1;
    for(let j=1;j<20;j++){
      const y=min+height*j/20,points=[];
      poly.forEach(([x,a],i)=>{const [X,b]=poly[(i+1)%poly.length];if((a>y)!==(b>y))points.push(x+(X-x)*(y-a)/(b-a));});
      points.sort((a,b)=>a-b);
      for(let k=1;k<points.length;k+=2){
        const score=points[k]-points[k-1]-Math.abs(j-10)*height/25;
        if(score>best){best=score;at=[(points[k]+points[k-1])/2,y];}
      }
    }
    check(at&&rooms.length<80,_t('房间异常或超过 80 间','Invalid room geometry or more than 80 rooms'));
    const contains=(ring,[x,y])=>ring.reduce((inside,[a,b],i)=>{
      const [c,d]=ring[(i+1)%ring.length];
      return (b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a?!inside:inside;
    },false);
    check(rooms.every(r=>!contains(r.poly,at)&&!contains(poly,r.at)),_t('房间相互嵌套，请用连接墙划分区域','Nested rooms detected — connect partition walls to outer walls'));
    rooms.push({id:'room'+rooms.length,name:'房间 '+(rooms.length+1),mat:'wood',at,poly});
  }
  check(rooms.length,_t('未找到闭合房间','No closed rooms found'));
  holes.forEach((r,j)=>check(valid(r,4)&&frames[r[0]]&&r[1]>0&&r[1]<frames[r[0]].len&&r[2]>lines[r[0]][4]&&r[3]>=0&&r[3]<=2,_t('门窗 '+(j+1)+' 尺寸或位置无效','Opening '+(j+1)+' has invalid size or position')));
  for(const {i,s,e,a,b,pair} of spans){
    const f=frames[i],t=lines[i][4]/2,inside=pair.filter(h=>h.room);
    check(inside.length,_t('墙 '+(i+1)+' 没有围成房间','Wall '+(i+1)+' does not enclose any room'));
    const diagonal=f.u!==0&&f.v!==0;
    const rect=(l,r)=>{
      const ps=[f.at(l,-t),f.at(l,t),f.at(r,-t),f.at(r,t)],xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]);
      return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    };
    let start=s-t;
    function add(end){
      if(end<=start)return;
      const w=[...rect(start,end),inside.length===1?'e':'n'];
      if(diagonal)w.axis=[...f.at(start),...f.at(end),2*t];
      walls.push(w);
    }
    for(const [,c,len,kind] of holes.filter(r=>r[0]===i&&r[1]>=s&&r[1]<e).sort((a,b)=>a[1]-b[1])){
      const l=c-len/2,r=c+len/2;
      check(l>=s+a.pad&&r<=e-b.pad&&l>=start+40,_t('墙 '+(i+1)+' 的门窗靠近转角或相互重叠','Opening on wall '+(i+1)+' is too close to a corner or overlaps another'));
      add(l);start=r;
      const box=rect(l,r),side=inside[0]===pair[0]?1:-1;
      const holeAxis=diagonal?[...f.at(l),...f.at(r),2*t]:null;
      if(holeAxis)box.axis=holeAxis;
      if(kind===2){
        const win={rect:box,sill:.9};
        if(holeAxis)win.axis=holeAxis;
        wins.push(win);
      }else{
        check(!kind||inside.length===1,_t('入户门需要位于外墙','Entry door must be on an exterior wall'));
        const door={name:kind?'入户门':'房门',entry:!!kind,rect:box,len,h:f.at(l,side*t),c:[f.u,f.v],o:[-side*f.v,side*f.u]};
        if(holeAxis)door.axis=holeAxis;
        doors.push(door);
      }
    }
    add(e+t);
  }
  if(!preview)check(doors.filter(d=>d.entry).length===1,_t('请在外墙放置一扇入户门','Place exactly one entry door on an exterior wall'));
  const extent=k=>[...new Set(lines.flatMap(w=>[w[k],w[k+2]]))].sort((a,b)=>a-b);
  const xs=extent(0),ys=extent(1),x=xs[0],y=ys[0],name=String(d.name||'我的户型').replace(/[<>&"']/g,'').slice(0,30);
  const dims=[[xs,1,y-750],[ys,0,x-750]].map(([p,h,at])=>({h,at,start:p[0],segs:p.slice(1).map((a,i)=>a-p[i])}));
  return {id,name,en:name,draft:d,walls,wins,doors,rooms,slides:[],defaults:[],dims,bounds:{x:x-1500,y:y-1500,w:xs.at(-1)-x+2400,h:ys.at(-1)-y+2400}};
}
function axisPoints(w){
  const ax=w.axis||w.rect?.axis;
  const f=wallFrame(ax),t=ax[4]/2;
  return [f.at(0,t),f.at(f.len,t),f.at(f.len,-t),f.at(0,-t)];
}
function axisSteps(w){
  const ax=w.axis||w.rect?.axis;
  if(!ax)return [(w.rect||w).slice(0,4)];
  const f=wallFrame(ax),r=ax[4]/2,n=Math.ceil(f.len/r);
  return Array.from({length:n},(_,i)=>{const [x,y]=f.at((i+.5)*f.len/n);return [x-r,y-r,x+r,y+r];});
}
// Keep large reference images out of localStorage and shared URLs.
let studioDB;
function studioRecord(key,value){
  if(!studioDB)studioDB=new Promise((resolve,reject)=>{
    const req=indexedDB.open('furnish-studio',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('projects');
    req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
  });
  return studioDB.then(db=>new Promise((resolve,reject)=>{
    const tx=db.transaction('projects',value===undefined?'readonly':'readwrite'),s=tx.objectStore('projects');
    const req=value===undefined?s.get(key):value===null?s.delete(key):s.put(value,key);
    tx.oncomplete=()=>resolve(req.result);tx.onabort=()=>reject(tx.error);
  }));
}
function moveStudioWall(d,i,next){
  const old=d.lines[i],f=wallFrame(old),g=wallFrame(next);
  if(!g.len)return;
  d.lines.forEach((w,j)=>{
    if(i===j)return;
    for(const k of [0,2]){
      const [a,b]=f.project(w.slice(k));
      if(Math.abs(b)>.01||a<-.01||a>f.len+.01)continue;
      const p=g.at(a*g.len/f.len);
      w[k]=Math.round(p[0]);w[k+1]=Math.round(p[1]);
    }
  });
  d.lines[i]=next;
}
async function openDraft(source,resume=false,chooseImage=false){
  closeDialog();
  const original=source?PLAN.id:null;
  const key='draft:'+(original||'new');
  let record=null,storageOK=true;
  if(!resume){
    try{
      const previous=await studioRecord(key);
      if(previous){
        if(confirm(_t('已有未完成的草稿。点击确定继续编辑，取消则返回户型库。','An unfinished draft exists. Click OK to resume editing, or Cancel to return to the gallery.')))resume=true;
        else {openPlans();return;}
      }
    }catch{storageOK=false;}
  }
  try{record=await studioRecord(resume?key:original?'plan:'+original:'empty');}catch{storageOK=false;}
  let d=resume&&record?record.d:studioData(source);
  let image=record?.image,photoURL='',W=record?.W||16000,H=record?.H||11000;
  let view,mode='room',anchor=null,cursor=null,drag=null,selection=null,undo=[],redo=[],dirty=false;
  const dlg=document.createElement('dialog');
  dlg.id='studio';
  const modeLabels=[
    ['select',_t('选择 / 移墙','Select / Move')],
    ['wall',_t('连续画墙','Draw Wall')],
    ['room',_t('矩形房间','Rect Room')],
    ['vertical',_t('竖隔墙','V-Partition')],
    ['horizontal',_t('横隔墙','H-Partition')],
    ['1',_t('入户门','Entry Door')],
    ['0',_t('房门','Room Door')],
    ['2',_t('窗户','Window')],
    ['pan',_t('平移','Pan')],
  ];
  dlg.innerHTML=`
  <header><b>${_t('户型工作台','Floor Plan Studio')}</b><input id="dn" maxlength="30" aria-label="${_t('户型名称','Plan name')}" style="width:155px"><small id="dsave"></small>
  <button class="right" id="back">${_t('撤销','Undo')}</button><button id="forward">${_t('重做','Redo')}</button><button id="discardDraft">${_t('丢弃草稿','Discard')}</button><button id="closeDraft">${_t('关闭','Close')}</button>
  <button id="finish" class="on">${original?_t('另存新版本','Save as New Version'):_t('生成户型','Generate Plan')}</button></header>
  <nav>${modeLabels.map(([m,l])=>`<button data-mode="${m}">${l}</button>`).join('')}
  <button class="right" id="minus" title="${_t('缩小','Zoom out')}">−</button><button id="fitBoard">${_t('适应','Fit')}</button><button id="plus" title="${_t('放大','Zoom in')}">＋</button></nav>
  <div class="work"><svg id="board"></svg><aside>
  <div class="studioTabs"><button>${_t('绘制参数','Draw')}</button><button>${_t('对象属性','Object')}</button><button>${_t('参考底图','Underlay')}</button></div>
  <section><b>${_t('绘制参数 · mm','Drawing · mm')}</b>
  <label>${_t('新墙厚度','Wall thick.')}<input id="dt" type="number" min="80" max="400"></label>
  <label>${_t('指定墙长','Wall length')}<input id="length" type="number" placeholder="${_t('跟随鼠标','Follow pointer')}"></label>
  <label>${_t('门窗宽度','Opening W')}<input id="dw" type="number" min="300" max="6000" value="900"></label>
  <div class="sr"><label><input type="checkbox" id="snap" checked>${_t('吸附','Snap')}</label><label><input type="checkbox" id="ortho" checked>${_t('正交','Ortho')}</label><label><input type="checkbox" id="grid" checked>${_t('网格','Grid')}</label></div>
  </section>
  <section><b>${_t('对象属性','Object Properties')}</b><select id="objects" style="width:100%"></select><div id="fields"></div>
  <div class="sr"><button id="apply">${_t('更新尺寸','Apply')}</button><button id="remove">${_t('删除','Delete')}</button></div></section>
  <section><b>${_t('参考底图','Reference Image')}</b><input type="file" accept="image/png,image/jpeg,image/webp" id="photo">
  <div class="sr"><button data-mode="scale">${_t('两点校准','Calibrate')}</button><button id="rotateImage">${_t('旋转','Rotate')}</button><button data-mode="crop">${_t('裁剪','Crop')}</button><button id="clearImage">${_t('移除','Clear')}</button></div>
  <label>${_t('透明度','Opacity')}<input type="range" id="opacity" min="0" max="100" value="30" style="width:125px"></label>
  <div class="sr"><button id="detectWalls">${_t('提取粗墙线','Trace dark walls')}</button><button id="recognizeWalls">${_t('AI 识图','AI tracing')}</button></div>
  <small>${_t('先处理底图再画墙。底图保留在当前浏览器，不随分享链接发送。','Calibrate/crop underlay before drawing walls. Underlay stays local in IndexedDB.')}</small></section>
  <small>${_t('滚轮缩放 · 中键平移 · Esc 结束连线 · Delete 删除选中对象。支持正交与斜墙放置门窗；新版本会复制家具、标注与房间材质。','Scroll to zoom · Middle-drag to pan · Esc to finish · Delete to remove. Doors & windows work on both orthogonal and angled walls.')}</small>
  </aside></div>
  <footer><span id="draftTip"></span><output></output><small class="right" id="stats"></small></footer>`;
  document.body.append(dlg);
  const q=s=>dlg.querySelector(s),svg=q('#board'),msg=q('output'),sel=q('#objects');
  const tabs=[...dlg.querySelectorAll('.studioTabs button')];
  function showTab(index){
    tabs.forEach((btn,i)=>btn.classList.toggle('on',i===index));
    dlg.querySelectorAll('aside section').forEach((el,i)=>el.classList.toggle('active',i===index));
    if(matchMedia('(max-width:760px)').matches)q('aside').scrollTop=0;
  }
  tabs.forEach((btn,i)=>btn.onclick=()=>showTab(i));showTab(0);
  q('#dn').value=d.name;q('#dt').value=d.thick;q('#opacity').value=record?.opacity??30;
  function updateImage(){
    if(photoURL)URL.revokeObjectURL(photoURL);
    photoURL=image?URL.createObjectURL(image):'';
  }
  updateImage();
  function status(s){q('#dsave').textContent=s;}
  const data=()=>({d,image,W,H,opacity:q('#opacity').value});
  let writing=Promise.resolve();
  function persist(){
    dirty=true;status(_t('正在保存草稿…','Saving draft…'));
    const snapshot=structuredClone(data());
    writing=writing.then(()=>studioRecord(key,snapshot)).then(()=>{storageOK=true;status(_t('草稿已保存到本机','Draft saved locally'));},()=>{storageOK=false;status(_t('本机草稿未保存，请勿关闭','Draft save failed — do not close'));});
  }
  function remember(){undo.push(structuredClone(data()));if(undo.length>80)undo.shift();redo=[];}
  function restore(from,to){
    if(!from.length)return;
    to.push(structuredClone(data()));
    const prev=from.pop();({d,image,W,H}=prev);q('#opacity').value=prev.opacity;
    q('#dt').value=d.thick;q('#dn').value=d.name;updateImage();anchor=null;selection=null;fit();changed();
  }
  let previewRooms=[];
  function preview(){
    try{previewRooms=networkPlan(d,'preview',true).rooms;}
    catch{previewRooms=[];}
  }
  function changed(){
    preview();
    msg.textContent='';fields();draw();persist();
  }
  function fields(){
    const holeNames=[_t('房门','Room Door'),_t('入户门','Entry Door'),_t('窗户','Window')];
    sel.innerHTML=`<option value="">${_t('请选择墙或门窗','Select a wall or opening')}</option>`
      +d.lines.map((w,i)=>`<option value="w${i}">${_t('墙','Wall')} ${i+1} · ${Math.round(wallFrame(w).len)} mm</option>`).join('')
      +d.holes.map((r,i)=>`<option value="h${i}">${holeNames[r[3]]} ${i+1}</option>`).join('');
    sel.value=selection||'';
    const isWall=selection?.startsWith('w'),i=+selection?.slice(1),row=isWall?d.lines[i]:d.holes[i];
    q('#apply').disabled=q('#remove').disabled=!row;
    const attrs=isWall
      ?[_t('起点 X','Start X'),_t('起点 Y','Start Y'),_t('终点 X','End X'),_t('终点 Y','End Y'),_t('墙厚','Thick.')]
      :[_t('距墙起点','Offset'),_t('洞口宽度','Width')];
    q('#fields').innerHTML=row?attrs.map((label,j)=>`<label>${label}<input type="number" value="${row[j+(isWall?0:1)]}"></label>`).join('')+(isWall?`<label>${_t('墙长','Length')}<input type="number" id="exact" value="${Math.round(wallFrame(row).len)}"></label>`:''):'';
    q('#back').disabled=!undo.length;q('#forward').disabled=!redo.length;
  }
  function chosen(key){selection=key;if(key)showTab(1);fields();draw();}
  sel.onchange=()=>{tool('select');chosen(sel.value);};
  q('#apply').onclick=()=>{
    if(!selection)return;
    const i=+selection.slice(1),inputs=[...dlg.querySelectorAll('#fields input')];
    if(inputs.some(el=>!el.value||Math.abs(+el.value)>100000)){msg.textContent=_t('请检查输入尺寸','Please check input dimensions');return;}
    const vals=inputs.map(el=>Math.round(+el.value));
    if(selection[0]==='w'){
      const len=vals.pop(),f=wallFrame(vals);
      if(!f.len||len<100||vals[4]<80||vals[4]>400){msg.textContent=_t('墙长至少 100 mm，墙厚 80–400 mm','Length ≥ 100 mm, thickness 80–400 mm');return;}
      if(q('#exact').value!==q('#exact').defaultValue)vals.splice(2,2,...f.at(len).map(Math.round));
      remember();moveStudioWall(d,i,vals);
    }else{remember();d.holes[i].splice(1,2,...vals);}
    changed();
  };
  q('#remove').onclick=()=>{
    if(!selection)return;
    const i=+selection.slice(1);remember();
    if(selection[0]==='w'){
      d.lines.splice(i,1);d.holes=d.holes.filter(r=>r[0]!==i);d.holes.forEach(r=>{if(r[0]>i)r[0]--;});
    }else d.holes.splice(i,1);
    selection=null;changed();
  };
  function fit(){
    const xs=d.lines.flatMap(w=>[w[0],w[2]]),ys=d.lines.flatMap(w=>[w[1],w[3]]);
    const x=Math.min(0,...xs),y=Math.min(0,...ys);
    view=[x,y,Math.max(W,...xs)-x,Math.max(H,...ys)-y];
    draw();
  }
  const px=()=>Math.max(view[2]/Math.max(1,svg.clientWidth),view[3]/Math.max(1,svg.clientHeight));
  function zoom(f,p=[view[0]+view[2]/2,view[1]+view[3]/2]){
    if(view[2]*f<300||view[2]*f>150000)return;
    view=[p[0]+(view[0]-p[0])*f,p[1]+(view[1]-p[1])*f,view[2]*f,view[3]*f];draw();
  }
  function draw(){
    if(!view)return;
    svg.setAttribute('viewBox',view.join(' '));
    const dark=document.documentElement.dataset.theme==='dark';
    const k=px();
    const ink=dark?'#e8e0d0':'#26241f',halo=dark?'#121110':'#fbf9f4',gridCol=dark?'#5c5347':'#9c9180';
    const green=dark?'#2fb3a5':'#0e8f83',red=dark?'#ff6a35':'#ef5a24';
    const roomFill=dark?'rgba(255,106,53,.13)':'rgba(239,90,36,.08)',dragFill=dark?'rgba(47,179,165,.15)':'rgba(14,143,131,.1)';
    const line=(a,b,color,width)=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="${width}"/>`;
    const dot=(p,r)=>`<circle cx="${p[0]}" cy="${p[1]}" r="${r*k}" fill="${halo}" stroke="${red}" stroke-width="${2*k}"/>`;
    const text=(p,label)=>`<text x="${p[0]}" y="${p[1]-k*9}" fill="${ink}" font-size="${k*12}" font-weight="600" text-anchor="middle" stroke="${halo}" stroke-width="${k*3.5}" paint-order="stroke">${label}</text>`;
    let s=photoURL?`<image href="${photoURL}" width="${W}" height="${H}" opacity="${1-q('#opacity').value/100}"/>`:'';
    const spacing=k<5?100:k<60?1000:5000;
    if(q('#grid').checked)s+=`<defs><pattern id="studioGrid" width="${spacing}" height="${spacing}" patternUnits="userSpaceOnUse"><path d="M${spacing} 0H0V${spacing}" fill="none" stroke="${gridCol}" opacity=".35" stroke-width="${k}"/></pattern></defs><rect x="-200000" y="-200000" width="400000" height="400000" fill="url(#studioGrid)"/>`;
    let labels='';
    if(!drag?.moved)previewRooms.forEach((r,i)=>{
      s+=`<polygon points="${r.poly.join(' ')}" fill="${roomFill}"/>`;
      labels+=text(r.at,_nm('房间 '+(i+1))+' · '+area(r.poly).toFixed(2)+' m²');
    });
    d.lines.forEach((w,i)=>{
      const f=wallFrame(w),on=selection==='w'+i;
      s+=line(w,w.slice(2),on?red:ink,w[4]);
      if(f.len/k>48||on)labels+=text(f.at(f.len/2),Math.round(f.len));
      if(on)labels+=dot(w,5)+dot(w.slice(2),5);
    });
    d.holes.forEach(([i,c,len,kind],j)=>{
      const f=wallFrame(d.lines[i]),on=selection==='h'+j;
      s+=line(f.at(c-len/2),f.at(c+len/2),['#d99426','#ef5a24','#3b8ec2'][kind],Math.max(d.lines[i][4],k*7));
      if(on)labels+=dot(f.at(c),5)+text(f.at(c),len);
    });
    if(anchor){
      labels+=dot(anchor,5);
      if(cursor){
        s+=line(anchor,cursor,green,mode==='wall'?d.thick:k*2);
        labels+=dot(cursor,4)+text(cursor,Math.round(Math.hypot(cursor[0]-anchor[0],cursor[1]-anchor[1]))+' mm');
      }
    }
    if(drag&&cursor&&['room','crop'].includes(drag.mode)){
      const [x,y]=drag.p,[a,b]=cursor;
      s+=`<rect x="${Math.min(x,a)}" y="${Math.min(y,b)}" width="${Math.abs(x-a)}" height="${Math.abs(y-b)}" stroke="${green}" stroke-width="${k*2}" fill="${dragFill}"/>`;
      labels+=text(cursor,Math.round(Math.abs(x-a))+' × '+Math.round(Math.abs(y-b)));
    }
    svg.innerHTML=s+labels;
    q('#stats').textContent=_t(
      `${previewRooms.length} 间 · ${d.lines.length} 面墙 · ${d.holes.length} 个门窗 · 每格 ${spacing} mm`,
      `${previewRooms.length} rooms · ${d.lines.length} walls · ${d.holes.length} openings · grid ${spacing} mm`
    );
  }
  function tool(m){
    mode=m;anchor=cursor=drag=null;msg.textContent='';
    if(['room','wall','0','1','2'].includes(m))showTab(0);
    dlg.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('on',b.dataset.mode===m));
    q('#draftTip').textContent=({
      wall:_t('逐点画墙，回到起点闭合。取消正交可画斜墙，Esc 结束。','Click points to draw walls; close at start. Uncheck Ortho for angled walls; Esc to finish.'),
      room:_t('拖动绘制矩形房间，墙长按中心线计算。','Drag to draw a rectangular room (wall center-line dimensions).'),
      scale:_t('依次点击已知长度的两端，再输入实际毫米数。','Click both ends of a known dimension, then enter the real length in mm.'),
      crop:_t('拖出希望保留的底图区域。','Drag a box over the underlay region to keep.'),
      select:_t('拖动墙身平移，拖端点调整墙长，门窗沿墙移动。','Drag a wall to move it, drag endpoints to resize, or slide openings along walls.'),
      pan:_t('拖动平移画布。','Drag to pan the canvas.'),
      vertical:_t('点击两面横墙之间，自动连接竖隔墙。','Click between two horizontal walls to add a vertical partition.'),
      horizontal:_t('点击两面竖墙之间，自动连接横隔墙。','Click between two vertical walls to add a horizontal partition.'),
    })[m]||_t('点击任意墙体（含斜墙）放置门窗。','Click any wall (including angled walls) to place a door or window.');
    draw();
  }
  function raw(e){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());return [p.x,p.y];
  }
  function near(p){
    return d.lines.map((w,i)=>{
      const f=wallFrame(w),[t,b]=f.project(p),a=Math.max(0,Math.min(f.len,t));
      return {i,a,f,dist:Math.hypot(t-a,b),p:f.at(a)};
    }).sort((a,b)=>a.dist-b.dist)[0];
  }
  function point(e){
    let p=raw(e);
    if(['scale','crop','pan'].includes(mode))return p;
    const radius=Math.min(200,px()*10);
    if(q('#snap').checked){
      const n=near(p);
      if(n&&n.dist<radius){
        const a=[0,n.f.len,n.f.len/2].find(a=>Math.abs(n.a-a)<radius);
        p=n.f.at(a??n.a);
      }else p=p.map(x=>Math.round(x/10)*10);
    }
    if(mode==='wall'&&anchor){
      const dx=p[0]-anchor[0],dy=p[1]-anchor[1],len=Number(q('#length').value);
      if(q('#ortho').checked||e.shiftKey){
        const k=Math.abs(dx)>Math.abs(dy)?0:1;p[1-k]=anchor[1-k];
        if(len>0)p[k]=anchor[k]+Math.sign(p[k]-anchor[k])*len;
      }else if(len>0&&(dx||dy))p=wallFrame([...anchor,...p]).at(len);
    }
    return p.map(Math.round);
  }
  function segment(a,b){
    const f=wallFrame([...a,...b]);if(!(f.len>=100))return;
    // Subtract collinear coverage so adjoining rectangles reuse their common wall.
    let gaps=[[0,f.len]];
    for(const w of d.lines){
      const [x,y]=f.project(w),[X,Y]=f.project(w.slice(2));
      if(Math.abs(y)+Math.abs(Y)>.01)continue;
      gaps=gaps.flatMap(([s,e])=>[[s,Math.min(e,Math.min(x,X))],[Math.max(s,Math.max(x,X)),e]].filter(([a,b])=>b-a>1));
    }
    gaps.forEach(([s,e])=>{selection='w'+d.lines.length;d.lines.push([...f.at(s).map(Math.round),...f.at(e).map(Math.round),d.thick]);});
  }
  function hit(p){
    const tol=px()*10;
    for(let j=0;j<d.holes.length;j++){
      const [i,c,w]=d.holes[j],[a,b]=wallFrame(d.lines[i]).project(p);
      if(Math.abs(a-c)<=w/2&&Math.abs(b)<=d.lines[i][4]/2+tol)return 'h'+j;
    }
    const n=near(p);if(n&&n.dist<=d.lines[n.i][4]/2+tol)return 'w'+n.i;
    return null;
  }
  svg.onwheel=e=>{e.preventDefault();zoom(e.deltaY>0?1.15:1/1.15,raw(e));};
  svg.onpointerdown=e=>{
    if(!e.isPrimary||e.button===2)return;
    svg.setPointerCapture(e.pointerId);
    const p=point(e),m=e.button===1?'pan':mode;
    drag={mode:m,p,client:[e.clientX,e.clientY],view:view.slice()};
    if(m==='select'){
      chosen(hit(raw(e)));drag.before=structuredClone(d);
      if(selection?.startsWith('w')){
        const w=d.lines[+selection.slice(1)];
        drag.end=[0,2].find(k=>Math.hypot(w[k]-p[0],w[k+1]-p[1])<px()*12);
      }
    }
  };
  svg.onpointermove=e=>{
    if(!e.isPrimary)return;
    if(!drag){if(anchor){cursor=point(e);draw();}return;}
    const dx=e.clientX-drag.client[0],dy=e.clientY-drag.client[1];
    if(drag.mode==='pan'){
      view[0]=drag.view[0]-dx*px();view[1]=drag.view[1]-dy*px();
    }else if(drag.mode==='select'&&selection&&Math.hypot(dx,dy)>2){
      if(!drag.moved){remember();drag.moved=true;}
      d=structuredClone(drag.before);
      const i=+selection.slice(1),p=raw(e);
      if(selection[0]==='h'){
        const r=d.holes[i];r[1]=Math.round(wallFrame(d.lines[r[0]]).project(p)[0]);
      }else{
        const w=d.lines[i].slice(),f=wallFrame(w),k=drag.end;
        if(k!==undefined)w.splice(k,2,...point(e));
        else{
          const offset=Math.round((dy*f.u-dx*f.v)*px()/10)*10;
          for(const j of [0,2]){w[j]-=Math.round(offset*f.v);w[j+1]+=Math.round(offset*f.u);}
        }
        moveStudioWall(d,i,w);
      }
    }else cursor=point(e);
    draw();
  };
  svg.onpointercancel=()=>{if(drag?.moved)restore(undo,redo);drag=null;draw();};
  svg.onpointerup=e=>{
    if(!e.isPrimary||!drag)return;
    const {mode:m,p:a,moved}=drag,p=point(e);drag=null;cursor=null;
    if(m==='pan'||m==='select'){if(moved)changed();return;}
    if(m==='scale'){
      if(!anchor){anchor=p;draw();return;}
      const mm=Number(prompt(_t('实际长度（mm）','Actual length (mm)'),'3000')),r=mm/Math.hypot(anchor[0]-p[0],anchor[1]-p[1]);
      if(!(r>0&&Math.max(W,H)*r<=100000&&Math.min(W,H)*r>=500)){msg.textContent=_t('请选择不同的两点并输入有效尺寸','Pick two distinct points and enter a valid length');return;}
      remember();W*=r;H*=r;fit();tool('room');changed();msg.textContent=_t(`底图宽 ${Math.round(W)} mm，已有墙线尺寸不变`,`Underlay width ${Math.round(W)} mm (existing walls unchanged)`);return;
    }
    if(m==='crop'){transformImage(false,a,p);return;}
    if(m==='wall'){
      if(anchor){remember();segment(anchor,p);q('#length').value='';changed();}
      anchor=p;draw();return;
    }
    if(m==='room'){
      if(Math.min(Math.abs(a[0]-p[0]),Math.abs(a[1]-p[1]))<500){draw();return;}
      remember();const corners=[a,[p[0],a[1]],p,[a[0],p[1]]];
      corners.forEach((c,i)=>segment(c,corners[(i+1)%4]));
    }else if(m==='horizontal'||m==='vertical'){
      const k=m==='horizontal'?0:1;
      const coords=d.lines.filter(w=>w[k]===w[k+2]&&(p[1-k]-w[1-k])*(p[1-k]-w[3-k])<=0).map(w=>w[k]);
      const x=Math.max(...coords.filter(x=>x<p[k])),y=Math.min(...coords.filter(x=>x>p[k]));
      if(!isFinite(x+y)){msg.textContent=_t('未找到两侧墙体','Could not find walls on both sides');return;}
      remember();segment(k?[p[0],x]:[x,p[1]],k?[p[0],y]:[y,p[1]]);
    }else{
      const n=near(p);
      if(!n||n.dist>Math.max(250,px()*12)){msg.textContent=_t('请点击墙体放置门窗','Click on a wall to place a door or window');return;}
      remember();selection='h'+d.holes.length;d.holes.push([n.i,Math.round(n.a),Math.round(+q('#dw').value),+m]);
    }
    changed();
  };
  async function transformImage(rotate,a,p){
    if(!image){msg.textContent=_t('请先选择底图','Select a reference image first');return;}
    if(d.lines.length){msg.textContent=_t('请在画墙之前裁剪或旋转底图','Rotate or crop the image before drawing walls');return;}
    const img=await createImageBitmap(image),c=document.createElement('canvas');
    const ctx=c.getContext('2d');
    if(rotate){
      c.width=img.height;c.height=img.width;ctx.translate(c.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(img,0,0);
    }else{
      const x=Math.max(0,Math.min(a[0],p[0]))/W*img.width,y=Math.max(0,Math.min(a[1],p[1]))/H*img.height;
      c.width=Math.max(0,Math.min(W,Math.max(a[0],p[0]))/W*img.width-x);c.height=Math.max(0,Math.min(H,Math.max(a[1],p[1]))/H*img.height-y);
      if(Math.min(c.width,c.height)<20){img.close();msg.textContent=_t('请在底图范围内拖动裁剪','Drag inside the image bounds to crop');return;}
      ctx.drawImage(img,-x,-y);
    }
    const blob=await new Promise(resolve=>c.toBlob(resolve));img.close();
    if(!blob)return;
    remember();image=blob;H=W*c.height/c.width;updateImage();fit();tool('scale');changed();
  }
  q('#photo').onchange=async e=>{
    const file=e.target.files[0];if(!file)return;
    try{
      const img=await createImageBitmap(file);remember();image=file;H=W*img.height/img.width;img.close();
      updateImage();fit();tool('scale');changed();
    }catch{msg.textContent=_t('底图读取失败','Failed to read image file');}
  };
  q('#clearImage').onclick=()=>{remember();image=null;updateImage();changed();};
  for(const [selector,recognize] of [['#detectWalls',suggestUnderlayWalls],['#recognizeWalls',recognizeUnderlay]]){
    q(selector).onclick=async e=>{
      if(!image){msg.textContent='请先上传并校准底图';return;}
      if(d.lines.length&&!confirm('用识图草稿替换当前墙线和门窗？可以撤销。'))return;
      const button=e.currentTarget,source=image,previous=d.lines,previousHoles=d.holes;
      button.disabled=true;msg.textContent='正在识别底图…';
      try{
        const result=await recognize(image,W,H,d.thick);
        if(!dlg.isConnected||source!==image||previous!==d.lines||previousHoles!==d.holes)return;
        remember();d.lines=result.lines;d.holes=result.holes;selection=null;
        tool('select');changed();msg.textContent='已生成可编辑草稿。请核对墙线闭合、尺寸及入户门。';
      }catch(err){if(dlg.isConnected)msg.textContent=err.message;}
      finally{button.disabled=false;}
    };
  }
  q('#rotateImage').onclick=()=>transformImage(true);
  q('#opacity').oninput=draw;q('#opacity').onchange=persist;
  q('#dn').onchange=e=>{d.name=e.target.value;persist();};
  q('#dt').onchange=e=>{d.thick=Math.max(80,Math.min(400,Math.round(+e.target.value)));e.target.value=d.thick;persist();};
  q('#grid').onchange=draw;q('#plus').onclick=()=>zoom(.75);q('#minus').onclick=()=>zoom(1.3);q('#fitBoard').onclick=fit;
  q('#back').onclick=()=>restore(undo,redo);q('#forward').onclick=()=>restore(redo,undo);
  dlg.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>tool(b.dataset.mode));
  dlg.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();tool('select');return;}
    if(e.target.matches('input,select'))return;
    if(e.key==='Delete')q('#remove').click();
    if(e.ctrlKey||e.metaKey){
      if(e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?q('#forward').click():q('#back').click();}
      if(e.key.toLowerCase()==='y'){e.preventDefault();q('#forward').click();}
    }
  };
  dlg.onclose=()=>{if(photoURL)URL.revokeObjectURL(photoURL);observer.disconnect();dlg.remove();};
  dlg.oncancel=e=>{e.preventDefault();tool('select');};
  q('#discardDraft').onclick=async()=>{
    if(!confirm(_t('丢弃未完成的草稿和草稿底图？已生成的户型仍会保留。','Discard unfinished draft and underlay? Generated plans will be kept.')))return;
    await writing;
    try{await studioRecord(key,null);dlg.close();}catch{msg.textContent=_t('无法删除本机草稿','Could not delete local draft');}
  };
  q('#closeDraft').onclick=async()=>{await writing;if(!dirty||storageOK||confirm(_t('本机草稿保存失败，仍然关闭？','Draft could not be saved locally. Close anyway?')))dlg.close();};
  q('#finish').onclick=async()=>{
    if([...dlg.querySelectorAll('#fields input')].some(el=>el.value!==el.defaultValue)){msg.textContent=_t('请先点击「更新尺寸」应用属性修改','Click "Apply" to confirm dimension edits first');return;}
    d.name=q('#dn').value;
    let plan;
    try{plan=registerDraft(d);}catch(e){msg.textContent=e.message;return;}
    if(original){
      const work=structuredClone(state);
      work.demolished=[];work.open={};work.rooms={};work.services=[];
      const copiedPoints=new Set();
      for(const r of plan.rooms){
        const old=roomAt(...r.at)||ROOMS.find(o=>o.at&&inPoly(...o.at,r.poly));
        if(old){
          work.rooms[r.id]=structuredClone(state.rooms[old.id]);
          const matches=matchRoomEdges(old,r),finishes=state.rooms[old.id].walls||{};
          work.rooms[r.id].walls={};
          for(const [edge,match] of matches.entries()){
            if(!match)continue;
            if(finishes[match.index])work.rooms[r.id].walls[edge]=finishes[match.index];
            for(const point of state.services||[]){
              if(point.room!==old.id||point.edge!==match.index||copiedPoints.has(point.id))continue;
              const along=Math.round(match.edge.project(match.previous.at(point.along))[0]);
              if(along<0||along>match.edge.len)continue;
              work.services.push({...point,room:r.id,edge,along});
              copiedPoints.add(point.id);
            }
          }
          if(work.rooms[r.id].name===old.name)work.rooms[r.id].name=r.name;
        }
      }
      store.work[plan.id]=fixWork(work,plan);
    }
    const saved=structuredClone(data());
    dlg.close();setPlan(plan.id);
    try{
      await writing;await studioRecord('plan:'+plan.id,saved);
      if(!saveErr)await studioRecord(key,null);
    }catch{toast(_t('底图未能写入本机，请保留原图','Underlay could not be saved locally — keep your original image'));}
  };
  const observer=new ResizeObserver(draw);
  dlg.showModal();observer.observe(svg);fields();preview();fit();tool(original?'select':'room');
  if(chooseImage){
    showTab(2);
    q('#photo').focus();
  }
  status(storageOK?(resume?_t('已恢复本机草稿','Local draft restored'):_t('本地编辑','Editing locally')):_t('无法访问本机草稿库','IndexedDB unavailable'));
}

// Measure each room-facing edge separately, including both faces of a shared wall.
function faceLength(rect,rooms,axisOverride){
  const ax=axisOverride||rect.axis;
  if(ax){
    const f=wallFrame(ax);
    let total=0;
    for(const {poly} of rooms)poly.forEach((p,i)=>{
      const [a,b]=f.project(p),[c,d]=f.project(poly[(i+1)%poly.length]);
      if(Math.abs(b-d)<.01&&Math.abs(Math.abs(b)-ax[4]/2)<.01)
        total+=Math.max(0,Math.min(f.len,Math.max(a,c))-Math.max(0,Math.min(a,c)));
    });
    return total/1000;
  }
  const [x,y,X,Y]=rect;
  let length=0;
  for(const {poly} of rooms) poly.forEach(([a,b],i)=>{
    const [c,d]=poly[(i+1)%poly.length];
    if(b===d&&(b===y||b===Y))length+=Math.max(0,Math.min(X,Math.max(a,c))-Math.max(x,Math.min(a,c)));
    if(a===c&&(a===x||a===X))length+=Math.max(0,Math.min(Y,Math.max(b,d))-Math.max(y,Math.min(b,d)));
  });
  return length/1000;
}
const FINISHES = {
  paint:{name:'乳胶漆',en:'Latex paint',color:null,price:28},
  warm:{name:'暖白乳胶漆',en:'Warm white paint',color:'#eee0cc',price:32},
  sage:{name:'灰绿乳胶漆',en:'Sage paint',color:'#9fae96',price:36},
  timber:{name:'木饰面',en:'Wood paneling',color:'#a47a55',price:185},
  plaster:{name:'浅灰艺术漆',en:'Light gray plaster',color:'#c7c6c6',price:86},
};
// Horizontal intervals on a room-facing edge, with door/window/demolition heights removed.
function wallFace(room,index,walls,[doors,slides,windows],work){
  const a=room.poly[index],b=room.poly[(index+1)%room.poly.length];
  const face=wallFrame([...a,...b]),height=2.8,cuts=[];
  if(!face.len)return {face,bands:[],area:0};
  function cut(rect,axis,bottom,top){
    let range;
    if(axis){
      const wall=wallFrame(axis),[s,n]=wall.project(a),[e,m]=wall.project(b);
      if(Math.abs(n-m)>.02||Math.abs(Math.abs(n)-axis[4]/2)>.02)return;
      const start=Math.max(0,Math.min(s,e)),end=Math.min(wall.len,Math.max(s,e));
      if(end<=start)return;
      range=[wall.at(start,n),wall.at(end,n)];
    }else{
      const [x,y,X,Y]=rect;
      if(a[1]===b[1]&&(a[1]===y||a[1]===Y))range=[[x,y],[X,y]];
      else if(a[0]===b[0]&&(a[0]===x||a[0]===X))range=[[x,y],[x,Y]];
      else return;
    }
    const [l,r]=range.map(p=>face.project(p)[0]).sort((x,y)=>x-y);
    const lo=Math.max(0,l),hi=Math.min(face.len,r),from=Math.max(0,bottom),to=Math.min(height,top);
    if(hi-lo>.01&&to>from)cuts.push([lo,hi,from,to]);
  }
  for(const id of work.demolished||[]){
    const w=walls[+id.slice(1)];
    if(w)cut(w,w.axis,0,height);
  }
  doors.forEach(o=>cut(o.rect,o.axis,0,2.1));
  slides.forEach(o=>cut(o.rect,o.axis,0,o.v?2.4:2.1));
  windows.forEach((o,i)=>cut(o.rect,o.axis,work.open?.w?.[i]??o._sill0??o.sill,o.head??2.4));
  const stops=[...new Set([0,face.len,...cuts.flatMap(c=>c.slice(0,2))])].sort((s,e)=>s-e);
  const bands=[];
  let net=0;
  for(let i=1;i<stops.length;i++){
    const lo=stops[i-1],hi=stops[i],center=(lo+hi)/2;
    if(hi-lo<.01)continue;
    const gaps=cuts.filter(c=>c[0]<center&&c[1]>center).sort((a,b)=>a[2]-b[2]);
    let bottom=0;
    for(const gap of [...gaps,[0,0,height,height]]){
      if(gap[2]>bottom){bands.push([lo,hi,bottom,gap[2]]);net+=(hi-lo)*(gap[2]-bottom)/1000;}
      bottom=Math.max(bottom,gap[3]);
    }
  }
  return {face,bands,area:net};
}
function finishEstimate(rooms,walls,openings,work,defaultNet){
  const groups=new Map();
  function add(kind,key,net){
    if(net<=0)return;
    const id=kind+':'+key,group=groups.get(id)||{kind,key,area:0};
    group.area+=net;groups.set(id,group);
  }
  let remaining=defaultNet;
  for(const room of rooms){
    const config=work.rooms[room.id];
    for(const [edge,key] of Object.entries(config?.walls||{})){
      if(!Object.hasOwn(FINISHES,key)||key==='paint'||!room.poly[edge])continue;
      const net=wallFace(room,+edge,walls,openings,work).area;
      add('wall',key,net);remaining-=net;
    }
    if(Object.hasOwn(FINISHES,config?.ceiling))add('ceiling',config.ceiling,area(room.poly));
  }
  add('wall','paint',remaining);
  return [...groups.values()].map(row=>{
    const quantity=row.area*(1+waste('paintWaste',work)/100),rate=priceRate(row.key,work);
    return {...row,quantity,rate,c:quantity*rate};
  });
}
function priceRate(key,work=state){
  const n=work.rates?.[key];
  return Number.isFinite(n)&&n>=0?n:(FINISHES[key]||MATS[key]).price;
}
function waste(key,work=state){
  const n=work.rates?.[key];
  return Number.isFinite(n)&&n>=0&&n<=100?n:key==='floorWaste'?5:10;
}
function flooring(m,a,work=state){
  const side=({tile800:.8,tile600:.6,antislip:.3})[m];
  const need=a*(1+waste('floorWaste',work)/100);
  const pieces=side?Math.ceil(need/(side*side)-1e-9):0;
  const quantity=side?pieces*side*side:need;
  return {m,a,pieces,quantity,c:quantity*priceRate(m,work)};
}
function editRates(){
  const keys=[...Object.keys(MATS),...Object.keys(FINISHES),'floorWaste','paintWaste'];
  openDialog({
    title:_t('材料单价与损耗','Material Unit Prices & Waste'),
    body:`<div class="form">${keys.map(k=>{
      const percent=k.endsWith('Waste');
      const label=percent
        ?(k==='floorWaste'?_t('地面损耗 (%)','Floor waste (%)'):_t('墙顶损耗 (%)','Wall and ceiling waste (%)'))
        :(FINISHES[k]?_t(FINISHES[k].name,FINISHES[k].en):_nm(MATS[k].name))+' (¥/m²)';
      return `<label>${label}<input type="number" min="0" max="${percent?100:100000}" step="0.01" required id="rate-${k}" value="${percent?waste(k):priceRate(k)}"></label>`;
    }).join('')}</div><p class="mt">${_t('按 2.8 m 层高估算，自动扣除门窗洞口及已拆墙面。300 / 600 / 800 地砖按同规格合并、向上取整至整块，不含水电与人工费。','Calculated with 2.8 m ceiling height minus openings and demolished walls. Square tiles (300/600/800) round up to whole pieces.')}</p>`,
    actions:[
      {label:_t('恢复默认单价','Reset defaults'),cls:'left',fn:()=>{mutate(()=>delete state.rates);toast(_t('已恢复默认材料单价与损耗','Default rates and waste restored'));}},
      {label:_t('取消','Cancel')},
      {label:_t('应用到本方案','Apply'),cls:'primary',fn:()=>{
        const rates={};
        for(const k of keys){
          const el=$('#rate-'+k);if(!el.reportValidity())return false;
          rates[k]=el.valueAsNumber;
        }
        mutate(()=>state.rates=rates);
      }}
    ]
  });
}
