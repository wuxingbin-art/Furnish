/* Building tools, project records and optional local assets. */
function buildingRoot(){
  return store.projects[PLAN.id]?.buildingRoot||PLAN.id;
}
function buildingFloors(root=buildingRoot()){
  return PLANS.filter(p=>p.id===root||store.projects[p.id]?.buildingRoot===root)
    .sort((a,b)=>(store.projects[a.id]?.level||0)-(store.projects[b.id]?.level||0));
}
function syncBuilding(){
  const root=buildingRoot();
  const info=projectInfo(root);
  if(info.lastFloor!==PLAN.id){
    info.lastFloor=PLAN.id;
    save();
  }
}
window.syncProjectExtension=syncBuilding;

function floorLabel(p){
  const floor=store.projects[p.id];
  return floor?.floorName||tr('一层','Ground floor');
}
function openBuilding(){
  const floors=buildingFloors();
  openDialog({title:tr('楼层管理','Building floors'),wide:true,
    body:`<div class="feature-list">${floors.map(p=>{
      const info=store.projects[p.id],level=info?.level||0;
      return `<article><div><b>${esc(floorLabel(p))}</b><small>${level>=0?'+':''}${fmt(level/1000,2)} m · ${fmt(netOf(p),2)} m²</small></div>
        <button class="btn" data-floor="${esc(p.id)}">${p.id===PLAN.id?tr('当前楼层','Current floor'):tr('进入编辑','Open')}</button>
        <button class="btn" data-floor-edit="${esc(p.id)}">${tr('楼层属性','Properties')}</button></article>`;
    }).join('')}</div><div class="actions">
      <button class="btn" id="floorAdd">${tr('新增楼层','Add floor')}</button>
      <button class="btn" id="floorOutline">${tr('套叠检查','Align floors')}</button>
      <button class="btn" id="buildingExport">${tr('导出整栋项目','Export building')}</button>
      <label><input type="checkbox" id="buildingPhotos"> 包含施工照片</label>
      <button class="btn" id="buildingImport">${tr('导入整栋项目','Import building')}</button>
      <input type="file" id="buildingFile" accept=".json,application/json" hidden></div>`,
    onOpen:()=>{
      $('#dlgBody').querySelectorAll('[data-floor]').forEach(b=>b.onclick=()=>{closeDialog();setPlan(b.dataset.floor);});
      $('#dlgBody').querySelectorAll('[data-floor-edit]').forEach(b=>b.onclick=()=>floorEditor(floors.find(p=>p.id===b.dataset.floor)));
      $('#floorAdd').onclick=()=>floorEditor();
      $('#floorOutline').onclick=()=>openFloorAlignment(floors);
      $('#buildingExport').onclick=exportBuilding;
      $('#buildingImport').onclick=()=>$('#buildingFile').click();
      $('#buildingFile').onchange=async e=>{
        const file=e.target.files[0];
        if(!file)return;
        try{
          if(file.size>48e6)throw Error('项目文件超过 48 MB');
          const missing=await importBuilding(JSON.parse(await file.text()));closeDialog();
          toast(missing?'已导入楼层与记录，部分照片无法写入本机':'已导入整栋项目');
        }catch(err){toast('导入失败 · '+err.message);}
      };
    }});
}
function floorEditor(floor){
  const floors=buildingFloors(),root=buildingRoot(),info=floor&&projectInfo(floor.id);
  const suggested=3000+Math.max(...floors.map(p=>store.projects[p.id]?.level||0));
  const templates=PLANS.filter(p=>!p.templateId&&!p.draft&&/^p\d+$/.test(p.id));
  openDialog({title:floor?'楼层属性':'新增楼层',body:`<div class="form">
    <label>楼层名称<input required maxlength="40" id="floorName" value="${esc(floor?floorLabel(floor):'第 '+(floors.length+1)+' 层')}"></label>
    <label>标高 mm<input type="number" required min="-100000" max="100000" step="1" id="levelHeight" value="${info?.level??suggested}"></label>
    <label>平面偏移 X mm<input type="number" required min="-100000" max="100000" step="1" id="floorOffsetX" value="${info?.offsetX||0}"></label>
    <label>平面偏移 Y mm<input type="number" required min="-100000" max="100000" step="1" id="floorOffsetY" value="${info?.offsetY||0}"></label>
    ${floor?'':`<label class="full">起始户型<select id="floorSource"><option value="">复制当前户型结构</option>${templates.map(p=>`<option value="${esc(p.id)}">${esc(nm(p.name))}</option>`).join('')}</select></label>`}
    </div><p>平面偏移用于套叠检查。每层都可独立编辑户型、家具、材质和报价。</p>`,
    actions:[{label:'取消'},{label:'保存',cls:'primary',fn:()=>{
      const name=$('#floorName').value.trim(),fields=['#levelHeight','#floorOffsetX','#floorOffsetY'].map(s=>$(s));
      if(!name||fields.some(el=>!el.reportValidity()))return false;
      const [level,offsetX,offsetY]=fields.map(el=>el.valueAsNumber);
      const src=floor||PLANS.find(p=>p.id===$('#floorSource')?.value)||PLAN;
      const next=floor||(src.draft?registerDraft(structuredClone(src.draft)):registerTemplateProject(src,name));
      if(!floor){
        const work=freshWork(next);work.furniture=[];
        store.work[next.id]=work;
      }
      Object.assign(projectInfo(next.id),{floorName:name,level,offsetX,offsetY});
      if(next.id!==root)projectInfo(next.id).buildingRoot=root;
      if(floor)save();else setPlan(next.id);
      return true;
    }}]});
}
function previewSvg(plan,work,box=plan.bounds){
  const rooms=plan.rooms.map(r=>{
    const fill=MATS[work.rooms?.[r.id]?.mat||r.mat]?.sw||'#eceae2';
    return `<polygon points="${r.poly.join(' ')}" fill="${fill}"/>`;
  }).join('');
  const solids=plan.walls.map((w,i)=>{
    if(work.demolished?.includes('w'+i))return '';
    if(w.axis)return `<polygon points="${axisPoints(w).join(' ')}" fill="#354542"/>`;
    return `<rect x="${w[0]}" y="${w[1]}" width="${w[2]-w[0]}" height="${w[3]-w[1]}" fill="#354542"/>`;
  }).join('');
  const furniture=(work.furniture||[]).map(f=>`<g transform="${furnT(f)}">${furnSVG(f.type,f.w,f.d,f.color)}</g>`).join('');
  return `<svg viewBox="${box.x} ${box.y} ${box.w} ${box.h}" role="img" aria-label="${tr('平面方案','Floor plan')}">${rooms}${solids}${furniture}</svg>`;
}
function openFloorAlignment(floors){
  const colors=['#bf6733','#247c6e','#4f68af','#8f5878','#826832'];
  const extents=floors.map(p=>{
    const info=store.projects[p.id],x=p.bounds.x+(info?.offsetX||0),y=p.bounds.y+(info?.offsetY||0);
    return [x,y,x+p.bounds.w,y+p.bounds.h];
  });
  const x=Math.min(...extents.map(e=>e[0])),y=Math.min(...extents.map(e=>e[1]));
  const w=Math.max(...extents.map(e=>e[2]))-x,h=Math.max(...extents.map(e=>e[3]))-y;
  openDialog({title:'楼层套叠',wide:true,body:`<svg class="project-diagram" viewBox="${x} ${y} ${w} ${h}">${floors.map((p,i)=>{
    const m=store.projects[p.id],color=colors[i%colors.length];
    return `<g transform="translate(${m?.offsetX||0} ${m?.offsetY||0})" stroke="${color}" stroke-width="80" fill="none" opacity=".73">${p.rooms.map(r=>`<polygon points="${r.poly.join(' ')}"/>`).join('')}</g>`;
  }).join('')}</svg><div class="actions">${floors.map((p,i)=>`<span style="color:${colors[i%colors.length]}">${esc(floorLabel(p))}</span>`).join('')}</div>`});
}
async function exportBuilding(){
  const root=buildingRoot(),floors=buildingFloors(root);
  const withPhotos=$('#buildingPhotos')?.checked;
  const button=$('#buildingExport');
  const payload={schema:'furnish-building',version:1,name:projectName(PLANS.find(p=>p.id===root)),
    floors:floors.map(p=>{
      const info=store.projects[p.id]||{};
      return {root:p.id===root,name:floorLabel(p),level:info.level||0,x:info.offsetX||0,y:info.offsetY||0,
        template:p.templateId||p.id,draft:p.draft,work:store.work[p.id]||freshWork(p),
        original:info.active?info.original:undefined,active:info.active||'',
        designs:store.designs.filter(d=>d.planId===p.id),records:sanitizeSiteRecords(info.records)};
    })};
  if(button)button.disabled=true;
  try{
    if(withPhotos){
      let size=0;
      for(const [i,p] of floors.entries()){
        const floor=payload.floors[i];
        floor.photos={};
        for(const record of floor.records.filter(r=>r.photo)){
          const photo=await studioRecord('site:'+p.id+':'+record.id);
          if(!photo)continue;
          size+=photo.size;
          if(size>30e6)throw Error('照片总量超过 30 MB，请取消照片选项后备份文字档案');
          floor.photos[record.id]=await new Promise((resolve,reject)=>{
            const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);
            reader.onerror=()=>reject(Error('照片读取失败'));reader.readAsDataURL(photo);
          });
        }
      }
    }
    download('Furnish-整栋项目.json',new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  }catch(err){toast(err.message);}
  finally{if(button)button.disabled=false;}
}
async function importBuilding(data){
  if(data?.schema!=='furnish-building'||data.version!==1||!Array.isArray(data.floors)||!data.floors.length||data.floors.length>30||data.floors.filter(f=>f?.root===true).length!==1)throw Error('整栋项目文件格式无效');
  const name=String(data.name||'导入项目').slice(0,80);
  // Validate every plan and work slot before registering any floors.
  const parsed=data.floors.map(f=>{
    const id='building'+uid(),base=PLANS.find(p=>p.id===f.template&&!p.draft&&!p.templateId);
    const plan=f.draft?makeDraftPlan(f.draft,id):base?{...structuredClone(base),id,templateId:base.id}:null;
    if(!plan||!Array.isArray(f.work?.furniture)||f.work.furniture.length>2000)throw Error('楼层结构或家具数据无效');
    const designs=(Array.isArray(f.designs)?f.designs:[]).slice(0,60).map(d=>{
      if(!Array.isArray(d.work?.furniture)||d.work.furniture.length>2000)throw Error('副本家具数据无效');
      return {previous:d.id,id:'d'+uid(),planId:id,name:String(d.name).slice(0,80),work:fixWork(d.work,plan),ts:Number(d.ts)||Date.now()};
    });
    return {f,plan,designs,work:fixWork(f.work,plan),original:f.original?fixWork(f.original,plan):null};
  });
  const root=parsed.find(x=>x.f.root).plan.id;
  let missing=0;
  for(const {f,plan,designs,work,original} of parsed){
    PLANS.push(plan);
    if(plan.draft)(store.drafts||={})[plan.id]=plan.draft;
    store.work[plan.id]=work;
    const active=designs.find(d=>d.previous===f.active)?.id;
    store.designs.push(...designs.map(({previous,...rest})=>rest));
    const info=projectInfo(plan.id);
    const records=sanitizeSiteRecords(f.records);
    Object.assign(info,{name:f.root?name:String(f.name||'楼层').slice(0,40),floorName:String(f.name||'楼层').slice(0,40),
      templateId:plan.templateId,level:boundedNumber(f.level),offsetX:boundedNumber(f.x),offsetY:boundedNumber(f.y),records});
    for(const record of records){
      const encoded=record.photo&&f.photos?.[record.id];record.photo=false;
      if(typeof encoded!=='string'||encoded.length>3500000)continue;
      try{
        const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
        if(bytes[0]!==255||bytes[1]!==216)throw Error('Invalid JPEG');
        await studioRecord('site:'+plan.id+':'+record.id,new Blob([bytes],{type:'image/jpeg'}));
        record.photo=true;
      }catch{missing++;}
    }
    if(active&&original)Object.assign(info,{active,original});
    if(!f.root)info.buildingRoot=root;
  }
  setPlan(root);
  return missing;
}
function boundedNumber(v){
  return Number.isFinite(v)?Math.max(-100000,Math.min(100000,Math.round(v))):0;
}
const SERVICE_TYPES={socket:'插座',switch:'开关',network:'网口',water:'给水',drain:'排水'};
const SERVICE_TYPES_EN={socket:'Socket',switch:'Switch',network:'Network port',water:'Water supply',drain:'Drain'};
const serviceTypeLabel=k=>tr(SERVICE_TYPES[k]||k, SERVICE_TYPES_EN[k]||k);
function elevationContext(room,index){
  return wallFace(room,index,WALLS,[DOORS,SLIDES,WINS],state);
}
function openElevation(id,index=0){
  const room=ROOMS.find(r=>r.id===id);
  if(!room)return;
  const {face,bands,area:net}=elevationContext(room,index),height=2800;
  const points=(state.services||[]).filter(p=>p.room===id&&p.edge===index);
  const finish=FINISHES[state.rooms[id].walls?.[index]];
  openDialog({title:nm(state.rooms[id].name)+' · '+tr('墙面立面','Wall elevation'),wide:true,
    body:`<div class="form"><label class="full">${tr('墙面','Wall')}<select id="elevationWall">${room.poly.map((_,i)=>`<option value="${i}" ${i===index?'selected':''}>${tr('墙面','Wall')} ${i+1}</option>`).join('')}</select></label></div>
    <svg id="elevationDrawing" class="project-diagram" viewBox="-240 -200 ${Math.round(face.len)+480} 3350" role="img" aria-label="${tr('墙面立面图','Wall elevation')}">
      <rect width="${face.len}" height="2800" fill="#d7e0e1" stroke="#687f7b" stroke-width="8"/>
      ${bands.map(([from,to,low,high])=>`<rect x="${from}" y="${height-high*1000}" width="${to-from}" height="${(high-low)*1000}" fill="${finish?.color||'#f7f3e9'}" stroke="#ccc4b5" stroke-width="3"/>`).join('')}
      ${points.map(p=>`<circle cx="${p.along}" cy="${height-p.height}" r="45" fill="#d96b3a"/><text x="${p.along+60}" y="${height-p.height+35}" font-size="104" fill="#253f3a">${esc(serviceTypeLabel(p.kind))}</text>`).join('')}
      <text x="${face.len/2}" y="3060" text-anchor="middle" font-size="140" fill="currentColor">${Math.round(face.len)} mm × 2800 mm</text>
    </svg><p>${tr('墙面净面积','Net wall area')} ${fmt(net,2)} m²${tr('。点击立面可填写点位坐标。','. Click the elevation to fill in point coordinates.')}</p>
    <div class="form"><label>${tr('类型','Kind')}<select id="serviceKind">${Object.keys(SERVICE_TYPES).map(k=>`<option value="${k}">${serviceTypeLabel(k)}</option>`).join('')}</select></label>
    <label>${tr('距墙起点 mm','From wall start (mm)')}<input id="serviceAlong" type="number" required min="0" max="${Math.floor(face.len)}"></label>
    <label>${tr('离地 mm','Height (mm)')}<input id="serviceHeight" type="number" required min="0" max="2800" value="350"></label>
    <label>${tr('备注','Note')}<input id="serviceNote" maxlength="100"></label></div>
    <div class="actions"><button class="btn" id="serviceAdd">${tr('记录点位','Record point')}</button><button class="btn" id="elevationExport">${tr('导出立面 SVG','Export elevation SVG')}</button><button class="btn" id="serviceExport">${tr('导出本层点位 CSV','Export points CSV')}</button></div>
    <div class="feature-list">${points.map(p=>`<article><div><b>${serviceTypeLabel(p.kind)}</b><small>${p.along} / ${p.height} mm · ${esc(p.note)}</small></div><button class="btn" data-service-remove="${esc(p.id)}">${tr('移除','Remove')}</button></article>`).join('')}</div>`,
    onOpen:()=>{
      $('#elevationWall').onchange=e=>openElevation(id,+e.target.value);
      $('#elevationDrawing').onclick=e=>{
        const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse());
        $('#serviceAlong').value=Math.round(Math.max(0,Math.min(face.len,p.x)));
        $('#serviceHeight').value=Math.round(Math.max(0,Math.min(2800,height-p.y)));
      };
      $('#serviceAdd').onclick=()=>{
        const along=$('#serviceAlong'),elevation=$('#serviceHeight');
        if(!along.reportValidity()||!elevation.reportValidity())return;
        if(!bands.some(([a,b,y,Y])=>+along.value>=a&&+along.value<=b&&+elevation.value>=y*1000&&+elevation.value<=Y*1000)){
          toast(tr('请选择实体墙面上的位置','Please select a position on a solid wall section'));return;
        }
        const point={id:uid(),room:id,edge:index,along:+along.value,height:+elevation.value,kind:$('#serviceKind').value,note:$('#serviceNote').value.trim()};
        mutate(()=>{(state.services||=[]).push(point);});
        openElevation(id,index);
      };
      $('#dlgBody').querySelectorAll('[data-service-remove]').forEach(btn=>btn.onclick=()=>{
        mutate(()=>state.services=state.services.filter(p=>p.id!==btn.dataset.serviceRemove));openElevation(id,index);
      });
      $('#elevationExport').onclick=()=>{
        const picture=$('#elevationDrawing').cloneNode(true);
        picture.setAttribute('xmlns','http://www.w3.org/2000/svg');
        download(tr('Furnish-墙面立面','Furnish-wall-elevation')+'.svg',new Blob([picture.outerHTML],{type:'image/svg+xml'}));
      };
      $('#serviceExport').onclick=()=>tableCSV(tr('Furnish-点位表','Furnish-service-points')+'.csv',
        [tr('房间','Room'),tr('墙面','Wall'),tr('类别','Kind'),tr('距起点 mm','From start (mm)'),tr('离地 mm','Height (mm)'),tr('备注','Note')],
        (state.services||[]).map(p=>[nm(state.rooms[p.room]?.name||''),p.edge+1,serviceTypeLabel(p.kind),p.along,p.height,p.note]));
    }});
}
window.renderProjectOverlays=()=>{
  $('#gServices').innerHTML=(state.services||[]).map(p=>{
    const r=ROOMS.find(r=>r.id===p.room);
    if(!r?.poly[p.edge]||!Object.hasOwn(SERVICE_TYPES,p.kind))return '';
    const edge=wallFrame([...r.poly[p.edge],...r.poly[(p.edge+1)%r.poly.length]]);
    const [x,y]=edge.at(p.along),name=serviceTypeLabel(p.kind);
    return `<g data-service-room="${esc(r.id)}" data-service-edge="${p.edge}" tabindex="0" style="cursor:pointer">
      <circle cx="${x}" cy="${y}" r="100" fill="#d96b3a" stroke="#fff" stroke-width="1.5" vector-effect="non-scaling-stroke"/><title>${name} · ${p.height} mm</title></g>`;
  }).join('');
};
$('#gServices').addEventListener('pointerdown',e=>{
  const point=e.target.closest('[data-service-room]');if(!point||ui.tool!=='select')return;
  e.stopPropagation();openElevation(point.dataset.serviceRoom,+point.dataset.serviceEdge);
});
$('#gServices').addEventListener('keydown',e=>{
  if(e.key!=='Enter'||!e.target.matches('[data-service-room]'))return;
  e.stopPropagation();openElevation(e.target.dataset.serviceRoom,+e.target.dataset.serviceEdge);
});

function rectangularRoom(room){
  if(room.poly.length!==4)return false;
  return room.poly.every(([x,y],i)=>{const [X,Y]=room.poly[(i+1)%4];return x===X||y===Y;});
}
function ceilingStrips(room,config){
  if(!config?.drop||!rectangularRoom(room))return [];
  const [x,y,X,Y]=bbox(room.poly),t=Math.min(config.width,(X-x)/3,(Y-y)/3);
  return [[x,y,X,y+t],[x,Y-t,X,Y],[x,y+t,x+t,Y-t],[X-t,y+t,X,Y-t]];
}
function openCeiling(id){
  const room=ROOMS.find(r=>r.id===id),current=state.rooms[id].ceilingForm;
  if(!rectangularRoom(room)){toast(tr('参数化边吊适用于矩形房间，当前房间可继续设置平顶材质','Parametric tray ceiling is for rectangular rooms; you can still set a flat ceiling finish'));return;}
  openDialog({title:tr('矩形房间吊顶','Ceiling'),body:`<div class="form">
    <label>${tr('形式','Form')}<select id="ceilingForm"><option value="flat">${tr('平顶','Flat')}</option><option value="tray" ${current?'selected':''}>${tr('四周边吊','Tray')}</option></select></label>
    <label>${tr('下吊高度 mm','Drop height (mm)')}<input type="number" required min="80" max="600" id="ceilingDrop" value="${current?.drop||220}"></label>
    <label>${tr('边带宽度 mm','Band width (mm)')}<input type="number" required min="100" max="1200" id="ceilingWidth" value="${current?.width||350}"></label>
    <label>${tr('灯带','LED strip')}<select id="ceilingLight"><option value="0">${tr('关闭','Off')}</option><option value="1" ${current?.light?'selected':''}>${tr('开启','On')}</option></select></label></div>
    <p>${tr('边带宽度最大为短边的三分之一。3D 全高墙与漫游可查看边吊。需要施工报价时，可在报价页加入吊顶工程增项。',
      'Band width is capped at one-third of the shorter side. See the tray ceiling in 3D full-height or walk mode. Add a quote line-item on the quote page.')}</p>`,
    actions:[{label:tr('取消','Cancel')},{label:tr('应用','Apply'),cls:'primary',fn:()=>{
      const flat=$('#ceilingForm').value==='flat',drop=$('#ceilingDrop'),width=$('#ceilingWidth');
      if(!flat&&(!drop.reportValidity()||!width.reportValidity()))return false;
      mutate(()=>{
        if(flat)delete state.rooms[id].ceilingForm;
        else state.rooms[id].ceilingForm={drop:+drop.value,width:+width.value,light:$('#ceilingLight').value==='1'};
      });
      return true;
    }}]});
}
function tableCSV(name,head,rows){
  function cell(v){
    let clean=String(v??'');
    if(typeof v==='string'&&/^\s*[=+\-@]/.test(clean))clean="'"+clean;
    return '"'+clean.replaceAll('"','""')+'"';
  }
  download(name,new Blob(['\ufeff'+[head,...rows].map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
}
const PURCHASE_STATES=['待买','已下单','已到货','已验收'];
const PURCHASE_STATES_EN=['To buy','Ordered','Delivered','Accepted'];
const purchaseStateLabel=i=>tr(PURCHASE_STATES[i]||'',PURCHASE_STATES_EN[i]||'');
function purchaseRows(){
  const {rows}=quoteRows();
  return rows.map(r=>{
    const key=r[8],prior=state.purchases?.[key]||{};
    return {...prior,key,category:r[0],name:r[1],detail:r[2],qty:r[3],unit:r[4],estimate:r[6]};
  });
}
function openPurchases(){
  const rows=purchaseRows(),manual=Object.entries(state.purchases||{}).filter(([k,v])=>!rows.some(r=>r.key===k)&&v?.actual>=0);
  const planned=rows.reduce((s,r)=>s+r.estimate,0);
  const spent=rows.reduce((s,r)=>s+(r.actual||0),0)+manual.reduce((s,[,r])=>s+(r.actual||0),0);
  openDialog({title:tr('采购与实际支出','Purchases & spending'),wide:true,
    body:`<div class="purchase-summary"><div><small>${tr('计划费用','Planned')}</small><b>${yen(planned)}</b></div><div><small>${tr('实际支出','Spent')}</small><b>${yen(spent)}</b></div><div><small>${tr('计划余额','Remaining')}</small><b>${yen(planned-spent)}</b></div></div>
    <div class="feature-list">${[...rows,...manual.map(([key,r])=>({...r,key,category:tr('历史采购','History')}))].map((r,i)=>`<article>
      <div><b>${esc(r.name)}</b><small>${esc(r.category)} · ${r.qty??0} ${esc(r.unit||'')} · ${purchaseStateLabel(r.status||0)} · ${tr('预计','est.')} ${yen(r.estimate||0)}${r.actual!=null?' · '+tr('实付','paid')+' '+yen(r.actual):''}</small></div>
      <button class="btn" data-buy="${i}">${tr('登记','Log')}</button></article>`).join('')||`<p>${tr('当前方案还没有报价条目。','No quote entries yet.')}</p>`}</div>
    <div class="actions"><button class="btn" id="purchaseCustom">${tr('手工登记支出','Log manual expense')}</button><button class="btn" id="purchaseCsv">${tr('导出采购 CSV','Export CSV')}</button></div>`,
    onOpen:()=>{
      const list=[...rows,...manual.map(([key,r])=>({...r,key}))];
      $('#dlgBody').querySelectorAll('[data-buy]').forEach(b=>b.onclick=()=>purchaseEditor(list[+b.dataset.buy]));
      $('#purchaseCustom').onclick=()=>purchaseEditor({key:'manual:'+uid(),name:'',status:1,actual:0},true);
      $('#purchaseCsv').onclick=()=>tableCSV(tr('Furnish-采购','Furnish-purchases')+'.csv',
        [tr('项目','Item'),tr('数量','Qty'),tr('单位','Unit'),tr('预计','Estimate'),tr('实付','Paid'),tr('状态','Status'),tr('供应商','Vendor'),tr('链接','Link'),tr('备注','Note')],
        list.map(r=>[r.name,r.qty,r.unit,(r.estimate||0).toFixed(2),r.actual,purchaseStateLabel(r.status||0),r.vendor,r.url,r.note]));
    }});
}
function purchaseEditor(row,manual=false){
  const hand=manual||row.key.startsWith('manual:');
  openDialog({title:tr('采购登记','Log purchase'),body:`<div class="form">
    <label class="full">${tr('采购项','Item')}<input id="buyName" required maxlength="100" ${hand?'':'readonly'} value="${esc(row.name)}"></label>
    <label>${tr('状态','Status')}<select id="buyStatus">${PURCHASE_STATES.map((v,i)=>`<option value="${i}" ${i===(row.status||0)?'selected':''}>${purchaseStateLabel(i)}</option>`).join('')}</select></label>
    <label>${tr('实际支付 元','Paid (¥)')}<input id="buyActual" type="number" min="0" max="100000000" step=".01" value="${row.actual??''}"></label>
    <label>${tr('供应商','Vendor')}<input id="buyVendor" maxlength="80" value="${esc(row.vendor||'')}"></label>
    <label>${tr('链接','Link')}<input id="buyUrl" type="url" maxlength="300" value="${esc(row.url||'')}"></label>
    <label class="full">${tr('备注','Note')}<input id="buyNote" maxlength="180" value="${esc(row.note||'')}"></label></div>
    <div class="actions"><button class="btn" id="buyReturn">${tr('返回','Back')}</button><button class="btn primary" id="buySave">${tr('保存','Save')}</button></div>`,
    onOpen:()=>{
      $('#buyReturn').onclick=openPurchases;
      $('#buySave').onclick=()=>{
        const name=$('#buyName'),actual=$('#buyActual'),url=$('#buyUrl');
        if(![name,actual,url].every(el=>el.reportValidity()))return;
        if(url.value&&!/^https?:\/\//i.test(url.value)){toast(tr('请输入 HTTP 或 HTTPS 商品链接','Please enter an http:// or https:// product link'));return;}
        mutate(()=>{
          (state.purchases||={})[row.key]={name:name.value.trim(),status:+$('#buyStatus').value,
            actual:actual.value===''?null:actual.valueAsNumber,vendor:$('#buyVendor').value.trim(),
            url:url.value.trim(),note:$('#buyNote').value.trim()};
        });openPurchases();
      };
    }});
}

const SITE_STAGES=['原始现场','拆改','水电','防水','泥瓦','木工','安装','验收','完工'];
const SITE_STAGES_EN=['Original','Demolition','MEP','Waterproofing','Tiling','Carpentry','Installation','Inspection','Completed'];
const siteRoomLabel=r=>nm(state.rooms[r.room]?.name||'')||tr('全层','Whole floor');
const siteStageLabel=s=>{const i=SITE_STAGES.indexOf(s);return i>=0?tr(SITE_STAGES[i],SITE_STAGES_EN[i]):s;};
function sanitizeSiteRecords(records){
  return (Array.isArray(records)?records:[]).slice(0,300).filter(r=>r&&typeof r.id==='string').map(r=>({
    id:r.id.slice(0,80),room:String(r.room||'').slice(0,60),stage:SITE_STAGES.includes(r.stage)?r.stage:'原始现场',
    note:String(r.note||'').slice(0,500),date:/^\d{4}-\d{2}-\d{2}$/.test(r.date)?r.date:'',
    photo:r.photo===true
  }));
}
function photoKey(record){return 'site:'+PLAN.id+':'+record.id;}
function openSiteRecords(){
  const info=projectInfo(PLAN.id),records=sanitizeSiteRecords(info.records);
  openDialog({title:tr('本层施工档案','Construction log'),wide:true,
    body:`<div class="actions"><button class="btn" id="siteAdd">${tr('新增记录','New record')}</button><button class="btn" id="siteCompare">${tr('装修前后对比','Compare photos')}</button><button class="btn" id="siteCsv">${tr('导出记录 CSV','Export CSV')}</button></div>
    <div class="feature-list">${records.map((r,i)=>`<article><div><b>${esc(siteStageLabel(r.stage))} · ${esc(siteRoomLabel(r))}</b>
      <small>${esc(r.date)} ${r.photo?'· '+tr('有照片','has photo'):''}</small><p>${esc(r.note)}</p></div><button class="btn" data-site="${i}">${tr('查看 / 编辑','View / edit')}</button></article>`).join('')||`<p>${tr('暂无施工记录。','No records yet.')}</p>`}</div>
    <p>${tr('照片保存在本机。导出整栋项目时可选择包含施工照片，CSV 导出文字记录。','Photos are stored locally. Include photos when exporting the building; CSV export covers text records only.')}</p>`,
    onOpen:()=>{
      $('#siteAdd').onclick=()=>siteEditor();
      $('#siteCompare').onclick=()=>openPhotoCompare(records);
      $('#siteCsv').onclick=()=>tableCSV(tr('Furnish-施工档案','Furnish-construction')+'.csv',
        [tr('日期','Date'),tr('房间','Room'),tr('阶段','Stage'),tr('记录','Notes')],
        records.map(r=>[r.date,siteRoomLabel(r),siteStageLabel(r.stage),r.note]));
      $('#dlgBody').querySelectorAll('[data-site]').forEach(b=>b.onclick=()=>siteEditor(records[+b.dataset.site]));
    }});
}
async function localPhoto(file){
  if(file.size>20e6||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error(tr('请选择 20 MB 以内的 JPG、PNG 或 WebP','Choose a JPG, PNG or WebP file up to 20 MB'));
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.84));
    if(!blob)throw Error(tr('照片转换失败','Photo conversion failed'));
    return blob;
  }finally{bitmap.close();}
}
function siteEditor(record){
  const info=projectInfo(PLAN.id);
  const current=record||{id:uid(),room:'',stage:SITE_STAGES[0],note:'',date:new Date().toLocaleDateString('sv-SE'),photo:false};
  openDialog({title:record?tr('编辑施工记录','Edit record'):tr('新增施工记录','New record'),body:`<img id="sitePreview" hidden alt="${tr('施工现场照片','Construction photo')}">
    <div class="form"><label>${tr('日期','Date')}<input id="siteDate" type="date" required value="${esc(current.date)}"></label>
    <label>${tr('房间','Room')}<select id="siteRoom"><option value="">${tr('全层','Whole floor')}</option>${ROOMS.map(r=>`<option value="${esc(r.id)}" ${r.id===current.room?'selected':''}>${esc(nm(state.rooms[r.id].name))}</option>`).join('')}</select></label>
    <label>${tr('阶段','Stage')}<select id="siteStage">${SITE_STAGES.map(s=>`<option value="${s}" ${s===current.stage?'selected':''}>${siteStageLabel(s)}</option>`).join('')}</select></label>
    <label>${tr('照片','Photo')}<input id="sitePhoto" type="file" accept="image/jpeg,image/png,image/webp"></label>
    <label class="full">${tr('备注','Notes')}<textarea id="siteNote" rows="4" maxlength="500">${esc(current.note)}</textarea></label></div>
    <div class="actions"><button class="btn" id="siteReturn">${tr('返回','Back')}</button><button class="btn primary" id="siteSave">${tr('保存','Save')}</button>
    ${record?`<button class="btn danger" id="siteRemove">${tr('删除记录','Delete')}</button>`:''}</div>`,
    onOpen:()=>{
      $('#siteReturn').onclick=openSiteRecords;
      const preview=$('#sitePreview'),key=photoKey(current);
      if(current.photo)studioRecord(key).then(blob=>{
        if(!blob||!preview.isConnected)return;
        loadLocalImage(preview,blob);
      }).catch(()=>{});
      $('#siteSave').onclick=async e=>{
        if(!$('#siteDate').reportValidity())return;
        const button=e.currentTarget,file=$('#sitePhoto').files[0];
        const next={...current,date:$('#siteDate').value,room:$('#siteRoom').value,stage:$('#siteStage').value,note:$('#siteNote').value.trim()};
        button.disabled=true;
        try{
          if(file){await studioRecord(key,await localPhoto(file));next.photo=true;}
          const list=sanitizeSiteRecords(info.records);
          info.records=[next,...list.filter(r=>r.id!==next.id)];
          save();if(button.isConnected)openSiteRecords();
        }catch(err){button.disabled=false;toast(err.message);}
      };
      if(record)$('#siteRemove').onclick=async()=>{
        if(!confirm(tr('删除这条施工记录及其本地照片？','Delete this record and its local photo?')))return;
        try{
          if(record.photo)await studioRecord(key,null);
          info.records=sanitizeSiteRecords(info.records).filter(r=>r.id!==record.id);save();openSiteRecords();
        }catch(err){toast(err.message);}
      };
    }});
}
function loadLocalImage(img,blob){
  const url=URL.createObjectURL(blob);
  img.onload=img.onerror=()=>URL.revokeObjectURL(url);
  img.src=url;img.hidden=false;
}
function openPhotoCompare(records){
  const photos=records.filter(r=>r.photo).sort((a,b)=>b.date.localeCompare(a.date));
  if(photos.length<2){toast(tr('请先存两条带照片的施工记录','Save at least two records with photos first'));return;}
  const choices=photos.map((r,i)=>`<option value="${i}">${esc(r.date+' · '+siteStageLabel(r.stage)+' · '+siteRoomLabel(r))}</option>`).join('');
  openDialog({title:tr('装修前后照片对比','Before and after'),wide:true,
    body:`<div class="form"><label>${tr('之前','Before')}<select id="siteBefore">${choices}</select></label><label>${tr('之后','After')}<select id="siteAfter">${choices}</select></label></div>
      <div class="photo-compare"><img id="beforePhoto" alt="${tr('装修前','Before renovation')}"><img id="afterPhoto" alt="${tr('装修后','After renovation')}"></div>
      <label>${tr('对比分界','Comparison slider')}<input type="range" min="0" max="100" value="50" id="photoSplit"></label>`,
    onOpen:()=>{
      $('#siteBefore').value=photos.length-1;
      for(const [select,img] of [['#siteBefore','#beforePhoto'],['#siteAfter','#afterPhoto']]){
        const el=$(select),target=$(img);
        const reload=()=>{target.hidden=true;const i=+el.value;studioRecord(photoKey(photos[i])).then(blob=>{
          if(!target.isConnected||+el.value!==i)return;
          if(blob)loadLocalImage(target,blob);
          else toast(tr('本机没有这张照片','Photo unavailable on this device'));
        }).catch(()=>toast(tr('本机照片读取失败','Could not load the local photo')));};
        el.onchange=reload;reload();
      }
      $('#photoSplit').oninput=e=>$('.photo-compare').style.setProperty('--photo-split',e.target.value+'%');
    }});
}
const LAYOUT_SETS={
  living:[['sofa','coffeetable','tvstand'],['sofa','armchair'],['sofa','sidetable']],
  bed:[['bed','wardrobe','nightstand'],['bed','desk'],['bed','wardrobe']],
  dining:[['table','chair','chair'],['roundtable','chair','chair'],['table','chair']],
  study:[['desk','officechair','bookshelf'],['desk','officechair'],['desk','chair']],
  kids:[['bed','wardrobe','desk'],['bed','bookshelf','chair'],['bed','chest']],
  balcony:[['dryingrack','armchair','plant'],['washer','cabinet','plant'],['bench','plant']],
};
const layoutRoleLabels=()=>({
  living:tr('客厅','Living room'), bed:tr('卧室','Bedroom'), dining:tr('餐厅','Dining'),
  study:tr('书房','Study'), kids:tr('儿童房',"Kids' room"), balcony:tr('阳台','Balcony'),
});
function layoutRoleFor(name){
  if(/kid|child|儿童|兒童|小孩|子女/i.test(name))return 'kids';
  if(/balcony|阳台|陽台|陽臺/i.test(name))return 'balcony';
  if(/study|office|书房|書房/i.test(name))return 'study';
  if(/dining|餐厅|餐廳|餐厨|餐廚/i.test(name))return 'dining';
  if(/master|bed|卧|臥/i.test(name))return 'bed';
  return 'living';
}
function layoutVariants(room,role,budgetLimit,replace){
  const styles=[tr('日常布置','Balanced'),tr('预留空间','Open space'),tr('控制费用','Budget')];
  const category={kids:'儿童房',balcony:'阳台 · 户外',dining:'餐厨'}[role];
  const catalog=LIB.filter(c=>category?c.cat===category:!['儿童房','阳台 · 户外'].includes(c.cat)).flatMap(c=>c.items);
  const sets=LAYOUT_SETS[role]||LAYOUT_SETS.living;
  const [x,y,X,Y]=bbox(room.poly),roomCenter=room.at||[(x+X)/2,(y+Y)/2];
  const doors=DOORS.filter(d=>faceLength(d.rect,[room],d.axis)>0);
  const retained=state.furniture.filter(f=>!replace||f.locked||!inPoly(f.cx,f.cy,room.poly));
  return sets.map((types,variant)=>{
    let cost=0;
    const items=[],missed=[];
    const obstacles=retained.filter(f=>!NOCOLLIDE.has(f.type));
    for(const type of types){
      const matches=catalog.filter(item=>item[0]===type).sort((a,b)=>variant===2?a[5]-b[5]:b[2]*b[3]-a[2]*a[3]);
      let best=null,bestScore=-Infinity;
      for(const [t,name,w,d,color,price] of matches.slice(0,5)){
        if(budgetLimit&&cost+price>budgetLimit)continue;
        const step=Math.max(160,Math.ceil(Math.max(X-x,Y-y)/40));
        for(let cy=y+step/2;cy<Y;cy+=step)for(let cx=x+step/2;cx<X;cx+=step){
          for(const rot of [0,90]){
            const f={type:t,name,w,d,color,price,cx:Math.round(cx),cy:Math.round(cy),rot};
            const clearance=variant===1?130:55;
            const padded={...f,w:w+clearance*2,d:d+clearance*2},footprint=corners(padded);
            if(!footprint.every(p=>inPoly(...p,room.poly)))continue;
            // Sampling the midpoints also rejects spans across a concave notch.
            if(!footprint.every((p,i)=>{const q=footprint[(i+1)%4];return inPoly((p[0]+q[0])/2,(p[1]+q[1])/2,room.poly);}))continue;
            if(doors.some(door=>blocksDoor(f,door)))continue;
            if(obstacles.some(other=>obbOverlap(padded,other)))continue;
            const dist=Math.hypot(cx-roomCenter[0],cy-roomCenter[1]);
            const ideal=variant===0&&items.length?Math.hypot(cx-items[0].cx,cy-items[0].cy):-dist;
            const score=-ideal-(variant===2?price*8:0)+w*d/20000;
            if(score>bestScore){best=f;bestScore=score;}
          }
        }
      }
      if(best){items.push(best);obstacles.push(best);cost+=best.price;}
      else missed.push(nm(matches[0]?.[1]||type));
    }
    return {name:styles[variant],items,cost,missed,retained};
  });
}
function openSmartLayout(){
  const rooms=ROOMS.filter(r=>r.counted!==false);
  if(!rooms.length)return;
  const roleOpts=Object.entries(layoutRoleLabels()).map(([v,l])=>`<option value="${v}">${l}</option>`).join('');
  openDialog({title:tr('智能家具布局','Smart Layout'),wide:true,body:`<div class="form">
    <label>${tr('房间','Room')}<select id="layoutRoom">${rooms.map(r=>`<option value="${esc(r.id)}">${esc(nm(state.rooms[r.id].name))}</option>`).join('')}</select></label>
    <label>${tr('用途','Role')}<select id="layoutRole">${roleOpts}</select></label>
    <label>${tr('新增家具预算 元','New furniture budget (¥)')}<input id="layoutBudget" type="number" min="0" max="10000000" step="1" value="0"></label>
    <label><input type="checkbox" id="layoutReplace">${tr('替换本房间未锁定的家具','Replace unlocked furniture in room')}</label></div>
    <div class="actions"><button class="btn primary" id="layoutGenerate">${tr('生成候选方案','Generate layouts')}</button></div><div id="layoutResults"></div>
    <p>${tr('按房间边界、家具占用、门扇和新增预算计算。预算填 0 表示不限制。应用前可查看平面，应用后可撤销。',
      'Computed from room boundaries, occupancy, door swing and budget. Budget 0 = unlimited. Preview before applying; undo is available.')}</p>`,
    onOpen:()=>{
      const preferred=ui.sel?.kind==='room'&&rooms.some(r=>r.id===ui.sel.id)?ui.sel.id:rooms[0].id;
      const roomInput=$('#layoutRoom'),roleInput=$('#layoutRole'),host=$('#layoutResults');
      let revision=0;
      const invalidate=()=>{revision++;host.replaceChildren();};
      roomInput.value=preferred;
      roomInput.onchange=()=>{
        roleInput.value=layoutRoleFor(state.rooms[roomInput.value]?.name||roomInput.value);
        invalidate();
      };
      roomInput.onchange();
      roleInput.onchange=$('#layoutReplace').onchange=$('#layoutBudget').oninput=invalidate;
      $('#layoutGenerate').onclick=async e=>{
        const button=e.currentTarget,budgetInput=$('#layoutBudget');
        if(!budgetInput.reportValidity())return;
        const requested=revision;
        button.disabled=true;host.textContent=tr('正在检查房间与可用家具…','Checking room and available items…');
        const id=$('#layoutRoom').value,role=$('#layoutRole').value,replace=$('#layoutReplace').checked,limit=+budgetInput.value;
        await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
        if(!button.isConnected)return;
        try{
          if(requested!==revision)return;
          const room=rooms.find(r=>r.id===id),results=layoutVariants(room,role,limit,replace),[x,y,X,Y]=bbox(room.poly);
          host.className='layout-cards';
          host.innerHTML=results.map((r,i)=>`<section><h4>${esc(r.name)} · ${yen(r.cost)}</h4>${previewSvg(PLAN,{...state,furniture:[...r.retained,...r.items]},{x:x-250,y:y-250,w:X-x+500,h:Y-y+500})}
            <p>${r.items.length} ${tr('件',r.items.length===1?'item':'items')}${r.missed.length?' · '+tr('放不下或超预算','no space or over budget')+' '+esc(r.missed.join(tr('、',', '))):''}</p><button class="btn" data-layout="${i}" ${r.items.length?'':'disabled'}>${tr('应用此方案','Apply')}</button></section>`).join('');
          host.querySelectorAll('[data-layout]').forEach(el=>el.onclick=()=>{
            if(requested!==revision)return;
            const variant=results[+el.dataset.layout];
            select(null);
            mutate(()=>{state.furniture=[...variant.retained,...variant.items.map(f=>({...f,id:uid()}))];});
            closeDialog();toast(tr('已应用布局，可使用撤销恢复','Layout applied — undo available'));
          });
        }finally{button.disabled=false;}
      };
    }});
}
function openVisualCompare(){
  const project=projectInfo(PLAN.id),designs=store.designs.filter(d=>d.planId===PLAN.id&&d.id!==project.active);
  const variants=[...designs];
  if(project.active&&project.original)variants.unshift({name:project.originalName||'主方案',work:project.original});
  if(!variants.length){toast('请在文件菜单先另存或复制一套对比方案');return;}
  openDialog({title:'装修方案平面对比',wide:true,body:`<div class="form"><label class="full">对比方案
    <select id="visualVariant">${variants.map((d,i)=>`<option value="${i}">${esc(d.name)}</option>`).join('')}</select></label>
    <label>同步缩放<input type="range" id="visualZoom" min="100" max="260" value="100"></label>
    <label>居中区域<select id="visualRoom"><option value="">全层</option>${ROOMS.map(r=>`<option value="${esc(r.id)}">${esc(state.rooms[r.id].name)}</option>`).join('')}</select></label></div>
    <div id="visualPair" class="visual-pair"></div>`,onOpen:()=>{
      function render(){
        const selected=variants[+$('#visualVariant').value],room=ROOMS.find(r=>r.id===$('#visualRoom').value),scale=+$('#visualZoom').value/100;
        const origin=PLAN.bounds;
        const [x,y,X,Y]=room?bbox(room.poly):[origin.x,origin.y,origin.x+origin.w,origin.y+origin.h];
        const w=(X-x)/scale,h=(Y-y)/scale,box={x:(x+X-w)/2,y:(y+Y-h)/2,w,h};
        $('#visualPair').innerHTML=[{name:'当前方案',work:state},selected].map(d=>`<section><b>${esc(d.name)} · ${yen(budget(d.work).total)}</b>${previewSvg(PLAN,d.work,box)}</section>`).join('');
      }
      $('#visualVariant').onchange=$('#visualRoom').onchange=$('#visualZoom').oninput=render;render();
    }});
}
const BUNDLED_MODEL_DATA = null;
const BUNDLED_MODELS=[
  {id:'built-chair',name:'布艺单椅',w:720,d:800,h:850,price:760,color:'#9a7764',file:'SheenChair.glb'},
  {id:'built-sofa',name:'皮质三人沙发',w:2280,d:940,h:820,price:3850,color:'#796451',file:'SheenWoodLeatherSofa.glb'}
];
const modelBytes=new Map();
async function furnitureModelBytes(id){
  if(modelBytes.has(id))return modelBytes.get(id);
  const bundled=BUNDLED_MODELS.find(m=>m.id===id);
  if(bundled){
    const encoded=BUNDLED_MODEL_DATA?.[bundled.file];
    if(encoded){
      if(!window.DecompressionStream)throw Error('此浏览器不支持内置模型解压，建议使用新版 Edge 或 Chrome');
      const compressed=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
      const bytes=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      modelBytes.set(id,bytes);return bytes;
    }
  }
  const blob=await studioRecord('furniture-model:'+id);
  return blob?.arrayBuffer();
}
function modelInfo(){
  return [...BUNDLED_MODELS.filter(m=>BUNDLED_MODEL_DATA?.[m.file]),...(store.modelLibrary||[])];
}
function addModel(model){
  const r=ui.sel?.kind==='room'?ROOMS.find(r=>r.id===ui.sel.id):null;
  const position=r?.at||ROOMS.find(r=>r.counted!==false&&r.at)?.at;
  if(!position){toast('请先选择可放置家具的房间');return;}
  const f=Object.assign(F('custom',model.name,...position,model.w,model.d,0,model.color),{model:model.id,h:model.h,price:model.price});
  pushOut(f);mutate(()=>state.furniture.push(f));selectIds([f.id]);closeDialog();
  toast('模型已放置，可在属性中调整尺寸');
}
function validateGLB(buffer){
  const v=new DataView(buffer);
  if(v.byteLength<20||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==v.byteLength||
    v.getUint32(16,true)!==0x4e4f534a||v.getUint32(12,true)+20>v.byteLength)throw Error('需要 glTF 2.0 GLB 二进制文件');
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,v.getUint32(12,true))));
  if((json.buffers||[]).some(b=>b.uri)||(json.images||[]).some(i=>i.uri&&!i.uri.startsWith('data:')))throw Error('请选择纹理全部内嵌的 GLB 模型');
  if((json.extensionsRequired||[]).some(e=>/draco|meshopt|basis/i.test(e)))throw Error('当前离线加载器不支持该压缩格式，请导出未压缩 GLB');
  if(!json.meshes?.length)throw Error('文件中没有可放置的网格');
}
function openModels(){
  const entries=modelInfo();
  openDialog({title:'GLB 家具模型库',wide:true,
    body:`<div class="feature-list">${entries.map((m,i)=>`<article><span class="model-swatch" style="background:${m.color}"></span>
      <div><b>${esc(m.name)}</b><small>${m.w} × ${m.d} × ${m.h} mm · ${yen(m.price)}${m.file?' · 内置模型':' · 本机模型'}</small></div>
      <button class="btn" data-model-add="${i}">放入房间</button></article>`).join('')}</div>
      <div class="actions"><button class="btn" id="modelImport">导入自有 GLB</button></div><p>2D 使用按尺寸绘制的占位图。自有 GLB 保存在本机，方案 JSON 引用模型，换设备时可用原文件恢复。</p>
      <details><summary>内置模型许可</summary><p>单椅 © Wayfair，Eric Chadwick，CC0。沙发 © Darmstadt Graphics Group GmbH，Eric Chadwick 修改，原模型 Fran Calvente，<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>。Furnish 调整了内嵌纹理尺寸和压缩率。</p>
      <p><a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenChair" target="_blank" rel="noopener">单椅原始资源</a> · <a href="https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/SheenWoodLeatherSofa" target="_blank" rel="noopener">沙发原始资源</a></p></details>`,
    onOpen:()=>{
      $('#modelImport').onclick=modelEditor;
      $('#dlgBody').querySelectorAll('[data-model-add]').forEach(btn=>btn.onclick=()=>addModel(entries[+btn.dataset.modelAdd]));
    }});
}
function modelEditor(){
  openDialog({title:'导入 GLB 家具',body:`<div class="form">
    <label class="full">GLB 文件<input type="file" accept=".glb,model/gltf-binary" id="modelFile" required></label>
    <label class="full">名称<input id="modelName" maxlength="80" required></label>
    <label>宽 mm<input id="modelW" type="number" min="50" max="20000" value="800" required></label>
    <label>深 mm<input id="modelD" type="number" min="50" max="20000" value="800" required></label>
    <label>高 mm<input id="modelH" type="number" min="50" max="12000" value="800" required></label>
    <label>单价 元<input id="modelPrice" type="number" min="0" max="10000000" step=".01" value="0" required></label></div>
    <div class="actions"><button class="btn" id="modelBack">返回</button><button class="btn primary" id="modelSave">导入</button></div>`,
    onOpen:()=>{
      $('#modelBack').onclick=openModels;
      $('#modelFile').onchange=e=>{$('#modelName').value=e.target.files[0]?.name.replace(/\.glb$/i,'').slice(0,80)||'';};
      $('#modelSave').onclick=async e=>{
        const [file,name,w,d,h,price]=['#modelFile','#modelName','#modelW','#modelD','#modelH','#modelPrice'].map(s=>$(s));
        if(![file,name,w,d,h,price].every(el=>el.reportValidity()))return;
        const button=e.currentTarget,blob=file.files[0],model={name:name.value.trim(),w:+w.value,d:+d.value,h:+h.value,price:+price.value,color:'#7d8986'};
        button.disabled=true;
        try{
          if(blob.size>24e6)throw Error('GLB 文件须小于 24 MB');
          const bytes=await blob.arrayBuffer();validateGLB(bytes);
          // The same model file restores previously exported furniture references.
          const digest=await crypto.subtle.digest('SHA-256',bytes);
          model.id='glb'+[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
          await window.View3D.validateModel(bytes);
          await studioRecord('furniture-model:'+model.id,blob);
          modelBytes.set(model.id,bytes);
          store.modelLibrary=[...(store.modelLibrary||[]).filter(m=>m.id!==model.id),model];
          save();
          if(button.isConnected)openModels();
        }catch(err){button.disabled=false;toast('导入失败 · '+err.message);}
      };
    }});
}
function openRenderExport(){
  openDialog({title:'导出高清效果图',body:`<div class="form"><label>输出尺寸<select id="renderSize"><option value="1920">全高清 1920 × 1080</option><option value="2560">2K 2560 × 1440</option><option value="3840">4K 3840 × 2160</option></select></label>
    <label>取景<select id="renderView"><option value="current">当前 3D 视角</option><option value="overview">全层鸟瞰</option></select></label></div>
    <p>输出 PNG，沿用当前光照和材质。</p><div class="actions"><button class="btn primary" id="renderGenerate">导出 PNG</button></div>`,
    onOpen:()=>{$('#renderGenerate').onclick=async e=>{
      const button=e.currentTarget,size=+$('#renderSize').value,mode=$('#renderView').value;
      button.disabled=true;
      try{
        const blob=await window.View3D.renderPNG(size,mode);
        download('Furnish-'+size+'-效果图.png',blob);
        if(button.isConnected)closeDialog();
      }catch(err){button.disabled=false;toast(err.message);}
    };}});
}
function openProjectTools(){
  const actions=[
    ['floors',tr('楼层管理','Floors'),tr('楼层标高、套叠检查和整栋备份','Elevations, overlays and building backups'),openBuilding],
    ['layout',tr('智能布局','Smart layout'),tr('生成可预览的家具布置','Generate and preview furniture layouts'),openSmartLayout],
    ['models',tr('家具模型','Furniture models'),tr('内置实物模型和本机 GLB','Built-in models and local GLB files'),openModels],
    ['render',tr('高清效果图','High-resolution renders'),tr('导出当前视角或全层鸟瞰','Export the current view or the entire floor'),openRenderExport],
    ['compare',tr('方案对比','Compare designs'),tr('同尺度查看两套平面和费用','Compare plans at the same scale and review costs'),openVisualCompare],
    ['purchases',tr('采购与支出','Purchases and spending'),tr('材料采购、状态和实际付款','Track orders and payments'),openPurchases],
    ['records',tr('施工档案','Construction log'),tr('房间照片、验收记录和装修前后对比','Room photos, inspections and before/after views'),openSiteRecords],
    ['vision',tr('视觉识图设置','Image recognition'),tr('配置本地视觉模型','Configure a local vision model'),openVisionSettings]
  ];
  openDialog({title:tr('项目工具','Project tools')+' · '+floorLabel(PLAN),wide:true,
    body:`<div class="project-tool-grid">${actions.map(([key,name,desc])=>`<button class="gcard" data-feature="${key}"><b>${name}</b><small>${desc}</small></button>`).join('')}</div>`,
    onOpen:()=>$('#dlgBody').querySelectorAll('[data-feature]').forEach(btn=>btn.onclick=actions.find(a=>a[0]===btn.dataset.feature)[3])});
}
$('#projectTools').onclick=openProjectTools;
window.renderProjectOverlays();
const VISION_KEY='furnish-vision-local';
function visionSettings(){
  try{return JSON.parse(localStorage.getItem(VISION_KEY))||{};}catch{return {};}
}
function visionEndpoint(port){
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('端口无效');
  return 'http://127.0.0.1:'+port+'/api/chat';
}
function openVisionSettings(){
  const cfg=visionSettings();
  openDialog({title:'本地视觉识图',body:`<div class="form">
    <label>Ollama 本机端口<input id="visionPort" type="number" min="1" max="65535" required value="${cfg.port||11434}"></label>
    <label>已安装的视觉模型<input id="visionModel" required maxlength="120" value="${esc(cfg.model||'')}" placeholder="输入 Ollama 中的模型名称"></label></div>
    <p>保存后，在自绘工作台的「参考底图」里点 AI 识图。请求发送到本机 Ollama，浏览器须能访问它。返回的是可校正的墙线和门窗草稿。</p>`,
    actions:[{label:'关闭'},{label:'保存',cls:'primary',fn:()=>{
      const port=$('#visionPort'),model=$('#visionModel'),name=model.value.trim();
      if(!port.reportValidity()||!model.reportValidity())return false;
      if(!name||/cloud/i.test(name)){toast('请输入已安装的本地视觉模型');return false;}
      localStorage.setItem(VISION_KEY,JSON.stringify({port:port.valueAsNumber,model:name}));
      toast('本地视觉模型设置已保存');return true;
    }}]});
}
async function imagePixels(blob,maxSide){
  const bitmap=await createImageBitmap(blob);
  try{
    const c=document.createElement('canvas'),scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
    c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);
    return {c,ctx};
  }finally{bitmap.close();}
}
async function suggestUnderlayWalls(blob,W,H,thick){
  const {c,ctx}=await imagePixels(blob,1000),w=c.width,h=c.height,data=ctx.getImageData(0,0,w,h).data;
  const isInk=(x,y)=>{
    const i=(y*w+x)*4;
    return .299*data[i]+.587*data[i+1]+.114*data[i+2]<120;
  };
  function along(vertical){
    const scan=vertical?w:h,length=vertical?h:w;
    const strokes=[],at=(lane,x)=>vertical?isInk(lane,x):isInk(x,lane),minimum=Math.max(35,length*.055);
    for(let lane=1;lane<scan-1;lane++){
      let start=-1;
      for(let x=0;x<=length;x++){
        if(x<length&&at(lane,x)){if(start<0)start=x;continue;}
        if(start>=0&&x-start>=minimum){
          const match=strokes.find(s=>lane-s.last<=2&&Math.abs(s.a-start)<8&&Math.abs(s.b-x)<8);
          if(match){match.last=lane;match.count++;match.a=Math.max(match.a,start);match.b=Math.min(match.b,x);}
          else strokes.push({first:lane,last:lane,count:1,a:start,b:x});
        }
        start=-1;
      }
    }
    return strokes.filter(s=>s.count>=3&&s.b-s.a>=minimum).map(s=>({...s,c:(s.first+s.last)/2})).slice(0,120);
  }
  const horizontal=along(false),vertical=along(true);
  const snap=(end,c,list)=>list.filter(s=>c>=s.a-12&&c<=s.b+12&&Math.abs(s.c-end)<12)
    .sort((a,b)=>Math.abs(a.c-end)-Math.abs(b.c-end))[0]?.c??end;
  const mm=(x,y)=>[Math.round(x*W/w),Math.round(y*H/h)];
  const lines=[
    ...horizontal.map(s=>[...mm(snap(s.a,s.c,vertical),s.c),...mm(snap(s.b,s.c,vertical),s.c),thick]),
    ...vertical.map(s=>[...mm(s.c,snap(s.a,s.c,horizontal)),...mm(s.c,snap(s.b,s.c,horizontal)),thick])
  ].filter(l=>wallFrame(l).len>=300);
  if(!lines.length)throw Error('没找到清晰的粗墙线，可裁剪到户型区域后重试');
  return {lines,holes:[]};
}
function normalizedPrediction(raw,W,H,thick){
  const parts=Array.isArray(raw?.lines)?raw.lines:[];
  if(parts.length>240||!parts.length)throw Error('模型没有返回有效墙线');
  const lines=[],mapping=new Map();
  parts.forEach((r,i)=>{
    if(!Array.isArray(r)||r.length!==4||!r.every(v=>Number.isFinite(v)&&v>=0&&v<=1000))return;
    const line=r.map((v,k)=>Math.round(v*(k%2?H:W)/1000));
    if(wallFrame(line).len<100)return;
    mapping.set(i,lines.length);lines.push([...line,thick]);
  });
  if(!lines.length)throw Error('没有可用的墙线');
  let entry=false;
  const holes=(Array.isArray(raw.holes)?raw.holes:[]).slice(0,180).flatMap(r=>{
    if(!Array.isArray(r)||r.length!==4||!mapping.has(r[0]))return [];
    const [i,at,width,kind]=r,wall=mapping.get(i),len=wallFrame(lines[wall]).len;
    if(!Number.isFinite(at)||!(at>0&&at<1000)||!Number.isFinite(width)||width<250||width>6000||!Number.isInteger(kind)||kind<0||kind>2)return [];
    const center=Math.round(at*len/1000),w=Math.round(width);
    if(center-w/2<thick/2||center+w/2+thick/2>len)return [];
    const k=kind===1&&entry?0:kind;
    if(k===1)entry=true;
    return [[wall,center,w,k]];
  });
  return {lines,holes};
}
async function recognizeUnderlay(blob,W,H,thick){
  const cfg=visionSettings();
  if(!cfg.model)throw Error('先在「项目工具 → 视觉识图设置」填写本地模型名称');
  const {c}=await imagePixels(blob,1400);
  const image=c.toDataURL('image/jpeg',.87).split(',')[1];
  const prompt='Trace architectural walls only, excluding dimension marks and furniture. Image coordinates x and y are 0 to 1000 with origin at upper left. Return JSON with "lines": an array of [x1,y1,x2,y2] wall center lines that connect at junctions, and "holes": an array of [zero-based line index, center distance relative to its start in 0 to 1000, opening width in millimeters, kind (0 door, 1 exterior entry, 2 window)]. Do not invent openings you cannot identify. Reuse identical coordinate pairs for the same junction.';
  let response;
  try{
    response=await fetch(visionEndpoint(cfg.port),{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.timeout(90000),body:JSON.stringify({model:cfg.model,stream:false,format:'json',messages:[{role:'user',content:prompt,images:[image]}]})});
  }catch{throw Error('无法连接本机 Ollama，请检查运行状态和浏览器来源设置');}
  if(!response.ok)throw Error('本机视觉服务返回 '+response.status+'，请检查模型名称与视觉能力');
  const json=await response.json();
  try{return normalizedPrediction(JSON.parse(json.message.content),W,H,thick);}
  catch(e){throw Error('识图结果无法转换为户型草稿 · '+e.message);}
}
