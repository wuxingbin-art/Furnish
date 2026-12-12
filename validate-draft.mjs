// node validate-draft.mjs — exercise the same offline functions used in the page.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('./index.html',import.meta.url),'utf8').replaceAll('\r\n','\n');
function section(from,to){
  const i=html.indexOf(from), j=html.indexOf(to,i);
  assert(i>=0&&j>i,from);
  return html.slice(i,j);
}
const source=[
  section('function draftEdges','</script>'),
  section('const R = (x0',';')+';',
  section('const MATS =','};')+'};',
  section('const area = poly','const perim = poly'),
  section('const perim = poly',';\n')+';',
  section('const wallLen = w',';\n')+';',
  section('function corners(f)','// 分离轴'),
  section('function evalExtras(','function budget('),
  section('function blocksDoor','function alertsHTML'),
].join('\n');
const {makeDraftPlan,quote,zonesOf,studioData,moveStudioWall,blocksDoor,flooring,matchRoomEdges}=new Function(source+`
  let state;
  function quote(p,demolished=[],rates={},extras=[],roomFinishes={}){
    const {walls:WALLS,wins:WINS,doors:DOORS,slides:SLIDES,rooms:ROOMS}=p;
    state={rooms:Object.fromEntries(ROOMS.map(r=>[r.id,{...r,...roomFinishes[r.id]}])),demolished,rates,extras,furniture:[]};
    ${section('function budget(','const yen =')}
    return budget();
  }
  function zonesOf(p,demolished=[]){
    const {walls:WALLS,rooms:ROOMS}=p;
    state={demolished};
    ${section('function mergedZones(','/* ======================= 家具几何')}
    return mergedZones();
  }
  return {makeDraftPlan,quote,zonesOf,studioData,moveStudioWall,blocksDoor,flooring,matchRoomEdges};
`)();
const d={thick:200,boxes:[[0,0,4000,4000],[4000,0,4000,4000]],
  cuts:[[0,0,2000,900,1],[1,4000,2000,900,0],[0,4000,6000,900,2]]};
const p=makeDraftPlan(d,'test');
const b=quote(p);
assert.equal(b.tot,28.88);
assert.equal(b.paintArea,78.1);
assert.equal(b.total,12109.16);
assert.equal(quote(p,[],{paint:40}).paint.toFixed(2),'3436.40');
const shared=p.walls.findIndex(w=>w[4]==='n');
assert(shared>=0);
assert.equal(quote(p,['w'+shared]).paintArea.toFixed(2),'69.98');
const faceOf=(room,x)=>room.poly.findIndex((p,i)=>p[0]===x&&room.poly[(i+1)%room.poly.length][0]===x);
const [left,right]=p.rooms;
const finishes={
  [left.id]:{walls:{[faceOf(left,3900)]:'timber'},ceiling:'warm'},
  [right.id]:{walls:{[faceOf(right,4100)]:'sage'}},
};
const quoteWithFinishes=quote(p,[],{timber:150},[],finishes);
const timber=quoteWithFinishes.finishes.find(r=>r.key==='timber');
const sage=quoteWithFinishes.finishes.find(r=>r.key==='sage');
assert.equal(timber.area.toFixed(2),'8.75');
assert.equal(sage.area.toFixed(2),'8.75');
assert.equal(timber.rate,150);
assert.equal(quoteWithFinishes.finishes.find(r=>r.kind==='ceiling').area,14.44);
assert.equal(quote(p,['w'+shared],{},[],finishes).finishes.find(r=>r.key==='timber').area.toFixed(2),'4.69');
assert.throws(()=>makeDraftPlan({...d,cuts:[]}),/入户门/);
assert.throws(()=>makeDraftPlan({...d,cuts:[...d.cuts,d.cuts[1]]}),/门窗之间/);
assert.throws(()=>makeDraftPlan({...d,boxes:[...d.boxes,d.boxes[0]]}),/重叠/);
const converted=studioData(d);
assert.equal(quote(makeDraftPlan(converted,'converted')).total,b.total);
const sketch={thick:200,lines:[[0,0,8000,0,200],[8000,0,8000,4000,200],
  [8000,4000,0,4000,200],[0,4000,0,0,200],[4000,0,4000,4000,200]],
  holes:[[0,2000,900,1],[4,2000,900,0],[2,2000,900,2]]};
const built=makeDraftPlan(sketch,'split');
assert.equal(built.rooms.length,2);
assert.equal(quote(built).total,b.total);
moveStudioWall(sketch,4,[4500,0,4500,4000,200]);
const moved=makeDraftPlan(sketch,'moved');
assert.deepEqual(moved.doors[1].rect,[4400,1550,4600,2450]);
assert.equal(quote(moved).tot,b.tot);
const oldInterior=faceOf(built.rooms[0],3900);
const newInterior=faceOf(moved.rooms[0],4400);
assert(oldInterior>=0&&newInterior>=0);
assert.equal(matchRoomEdges(built.rooms[0],moved.rooms[0])[newInterior].index,oldInterior);
const polygon=pts=>({thick:200,lines:pts.map((p,i)=>[...p,...pts[(i+1)%pts.length],200]),holes:[[0,1000,800,1]]});
const concave=polygon([[0,0],[6000,0],[6000,3000],[3000,3000],[3000,6000],[0,6000]]);
assert.equal(quote(makeDraftPlan(concave,'L')).tot,24.64);
const slant=polygon([[0,0],[6000,0],[8000,2000],[8000,7000],[0,7000]]);
const diagonal=makeDraftPlan(slant,'diagonal');
assert.equal(diagonal.walls.filter(w=>w.axis).length,1);
assert.equal(quote(diagonal).tot.toFixed(2),'51.16');
slant.lines.pop();
assert.throws(()=>makeDraftPlan(slant,'open'),/未连接/);
assert.equal(flooring('tile800',30,{rates:{floorWaste:8}}).pieces,51);
const chair={cx:2350,cy:400,w:300,d:300,rot:45};
assert(blocksDoor(chair,built.doors[0]));
assert(!blocksDoor({...chair,cy:1600},built.doors[0]));

// 斜墙门窗生成、墙漆面积扣除与门扇冲突校验
const slantOpen={
  thick:200,
  lines:[[0,0,5000,0,200],[5000,0,9000,3000,200],[9000,3000,9000,7000,200],[9000,7000,0,7000,200],[0,7000,0,0,200]],
  holes:[[1,1400,900,1],[1,3300,1200,2]]
};
const slantSolid={...slantOpen,holes:[[0,2000,900,1]]};
const diagOpenPlan=makeDraftPlan(slantOpen,'diagOpen');
const diagSolidPlan=makeDraftPlan(slantSolid,'diagSolid');
assert(Array.isArray(diagOpenPlan.doors[0].axis), 'diagonal door should carry axis');
assert(Array.isArray(diagOpenPlan.wins[0].axis), 'diagonal window should carry axis');
// 斜墙比仅开一扇 900 入户门的方案多开一扇 1200×1500 窗（扣除 1.80 m²）
assert.equal((quote(diagSolidPlan).paintArea - quote(diagOpenPlan).paintArea).toFixed(2), '1.80');
const diagDoor=diagOpenPlan.doors[0];
const inSwing={
  cx:Math.round(diagDoor.h[0]+(diagDoor.c[0]+diagDoor.o[0])*350),
  cy:Math.round(diagDoor.h[1]+(diagDoor.c[1]+diagDoor.o[1])*350),
  w:320,d:320,rot:30
};
assert(blocksDoor(inSwing,diagDoor), 'furniture inside angled door swing should be flagged');
assert(!blocksDoor({...inSwing,cx:2000,cy:5000},diagDoor), 'far furniture should not block angled door');

// 拆除非承重共墙后的打通空间连通统计
assert.equal(zonesOf(p,[]).length, 0);
const merged=zonesOf(p,['w'+shared]);
assert.equal(merged.length, 1);
assert.equal(merged[0].ids.length, 2);
assert.equal(+merged[0].area.toFixed(2), 28.88);

// 自定义工程与辅材增项联动计价
const withExtras=quote(p,['w'+shared],{},[
  {id:'e1',name:'水电改造',mode:'netArea',qty:1,unit:'m²',price:100},
  {id:'e2',name:'腻子找平',mode:'paintArea',qty:1,unit:'m²',price:20},
  {id:'e3',name:'拆墙清运',mode:'demLen',qty:1,unit:'m',price:150},
  {id:'e4',name:'开荒保洁',mode:'fixed',qty:1,unit:'项',price:500},
]);
assert.equal(withExtras.extras[0].actualQty, 28.88);
assert.equal(withExtras.extras[1].actualQty, 69.98);
assert.equal(withExtras.extras[2].actualQty, 1.45);
assert.equal(withExtras.extra, 28.88*100 + 69.98*20 + 1.45*150 + 500);

console.log('旧版转换、分房移墙、异形户型、斜墙门窗、打通空间连通、门扇冲突、材料采购及增项报价校验全部通过');

// Exercise the bundled catalog and layout code with the built-in room dimensions.
const layouts=new Function([
  section('const LANG_KEY =','function applyStaticLang'),
  section('const R = (x0','let WALLS, WINS'),
  section('const LIB =','const CUSTOM_CAT'),
  section('const bbox = poly',';\n')+';',
  section('const inPoly =','const roomAt ='),
  section('function corners(f)','const SEATS ='),
  section('const LAYOUT_SETS=','function openSmartLayout'),
  section('const PURCHASE_STATES=','function openPurchases'),
  section('const SITE_STAGES=','function photoKey'),
  section('function faceLength(','const FINISHES ='),
  section('function blocksDoor','function alertsHTML'),
  `const DOORS=P1.doors,state={furniture:[],rooms:{},purchases:{}};
   return {PLANS,LIB,SETS,state,DOORS,obbOverlap,layoutRoleFor,layoutVariants,layoutRoleLabels,
     purchaseStateLabel,siteRoomLabel,siteStageLabel,sanitizeSiteRecords,
     lang(value){LANG=value}};`
].join('\n'))();
const {LIB,SETS,layoutVariants,layoutRoleFor,obbOverlap}=layouts;
const rooms=layouts.PLANS.flatMap(p=>p.rooms);
for(const [name,role] of [['小孩房','kids'],['子女房','kids'],['Kids bedroom','kids'],['生活阳台','balcony'],['書房','study']]){
  assert.equal(layoutRoleFor(name),role);
}
for(const role of ['study','balcony']){
  const items=SETS.find(s=>s.id===role).items.map(({n,dx,dy,r=0})=>{
    const [,,w,d]=LIB.flatMap(c=>c.items).find(it=>it[1]===n);
    return {cx:dx,cy:dy,rot:r,w,d};
  });
  assert.equal(items.length,4);
  items.forEach((item,i)=>assert(!items.slice(0,i).some(other=>obbOverlap(item,other)),role));
}
const locked={locked:true,type:'desk',cx:3100,cy:1600,w:550,d:500,rot:0};
layouts.state.furniture=[locked,{...locked,locked:false}];
for(const [name,category] of [['小孩房','儿童房'],['休闲阳台','阳台 · 户外']]){
  const room=rooms.find(r=>r.name===name),role=layoutRoleFor(name);
  const allowed=LIB.find(c=>c.cat===category).items.map(it=>it[1]);
  const variants=layoutVariants(room,role,0,true);
  assert.equal(variants.length,3);
  for(const v of variants){
    assert(v.items.length && v.items.every(f=>allowed.includes(f.name)));
    assert(v.retained.includes(locked));
    assert(v.items.every(f=>!layouts.DOORS.some(door=>blocksDoor(f,door))));
    if(role==='kids')assert.equal(v.retained.length,1);
    v.items.forEach((f,i)=>assert(![...v.retained,...v.items.slice(0,i)].some(other=>obbOverlap(f,other))));
  }
  assert(layoutVariants(room,role,1,false).every(v=>!v.items.length&&v.retained.length===2));
}
layouts.lang('en');
assert.equal(layouts.layoutRoleLabels().balcony,'Balcony');
assert.equal(layouts.purchaseStateLabel(1),'Ordered');
assert.equal(layouts.siteStageLabel('安装'),'Installation');
assert.equal(layouts.sanitizeSiteRecords([{id:'1',stage:'安装'}])[0].stage,'安装');
layouts.lang('zht');
assert.equal(layouts.siteRoomLabel({room:''}), '全層');
layouts.lang('zh');
assert.equal(layouts.layoutRoleLabels().kids,'儿童房');
console.log('套装尺寸、智能布局选品、预算、锁定家具和多语言校验通过');
