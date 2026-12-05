var Fe=Object.defineProperty;var Ie=(t,e,i)=>e in t?Fe(t,e,{enumerable:!0,configurable:!0,writable:!0,value:i}):t[e]=i;var f=(t,e,i)=>Ie(t,typeof e!="symbol"?e+"":e,i);(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))s(o);new MutationObserver(o=>{for(const n of o)if(n.type==="childList")for(const u of n.addedNodes)u.tagName==="LINK"&&u.rel==="modulepreload"&&s(u)}).observe(document,{childList:!0,subtree:!0});function i(o){const n={};return o.integrity&&(n.integrity=o.integrity),o.referrerPolicy&&(n.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?n.credentials="include":o.crossOrigin==="anonymous"?n.credentials="omit":n.credentials="same-origin",n}function s(o){if(o.ep)return;o.ep=!0;const n=i(o);fetch(o.href,n)}})();const te={burn:"烧穿",undercut:"咬边",coldlap:"未熔合"};function ie(t){return[Math.round(30*t/5)*5,Math.round(55*t/5)*5]}const ze=[{model:"J422",gbModel:"E4303",diameter:2.5,...H(2.5),note:"酸性焊条,通用低碳钢"},{model:"J422",gbModel:"E4303",diameter:3.2,...H(3.2),note:"酸性焊条,通用低碳钢"},{model:"J422",gbModel:"E4303",diameter:4,...H(4),note:"酸性焊条,通用低碳钢"},{model:"J507",gbModel:"E5015",diameter:3.2,...H(3.2),note:"碱性低氢型,重要结构"},{model:"J507",gbModel:"E5015",diameter:4,...H(4),note:"碱性低氢型,重要结构"},{model:"J507",gbModel:"E5015",diameter:5,...H(5),note:"碱性低氢型,厚板"}];function H(t){const[e,i]=ie(t);return{minCurrent:e,maxCurrent:i}}const Re=[{name:"薄板平焊 3mm",material:"Q235",thickness:3,groove:"I形对接",length:200,width:120,preset:!0},{name:"薄板平焊 4mm",material:"Q235",thickness:4,groove:"I形对接",length:200,width:120,preset:!0},{name:"中板平焊 6mm",material:"Q235",thickness:6,groove:"I形对接",length:200,width:120,preset:!0},{name:"V坡口 8mm",material:"Q235",thickness:8,groove:"V形坡口",length:200,width:140,preset:!0},{name:"V坡口 12mm",material:"Q345",thickness:12,groove:"V形坡口",length:200,width:140,preset:!0},{name:"X坡口 16mm",material:"Q345",thickness:16,groove:"X形坡口",length:200,width:160,preset:!0},{name:"角接 6mm",material:"Q235",thickness:6,groove:"角接",length:200,width:120,preset:!0},{name:"搭接 4mm",material:"Q235",thickness:4,groove:"搭接",length:200,width:120,preset:!0}],Ve="weldsim",Ge=1;let K=null;function ne(){return K||(K=new Promise((t,e)=>{const i=indexedDB.open(Ve,Ge);i.onupgradeneeded=()=>{const s=i.result;s.objectStoreNames.contains("electrodes")||s.createObjectStore("electrodes",{keyPath:"id",autoIncrement:!0}),s.objectStoreNames.contains("workpieces")||s.createObjectStore("workpieces",{keyPath:"id",autoIncrement:!0}),s.objectStoreNames.contains("records")||s.createObjectStore("records",{keyPath:"id",autoIncrement:!0})},i.onsuccess=async()=>{const s=i.result;await Ne(s),t(s)},i.onerror=()=>e(i.error)})),K}async function Ne(t){await _(t,"electrodes","readonly",i=>{const s=i.count();return()=>s.result})===0&&(await _(t,"electrodes","readwrite",i=>(ze.forEach(s=>i.add(s)),()=>{})),await _(t,"workpieces","readwrite",i=>(Re.forEach(s=>i.add(s)),()=>{})))}function _(t,e,i,s){return new Promise((o,n)=>{const u=t.transaction(e,i),a=u.objectStore(e),g=s(a);u.oncomplete=()=>o(g()),u.onerror=()=>n(u.error),u.onabort=()=>n(u.error)})}async function ae(t){const e=await ne();return _(e,t,"readonly",i=>{const s=i.getAll();return()=>s.result})}async function oe(t,e){const i=await ne();return _(i,t,"readwrite",s=>{const o=s.add(e);return()=>o.result})}async function re(t,e){const i=await ne();return _(i,t,"readwrite",s=>(s.delete(e),()=>{}))}const ce=()=>ae("electrodes"),le=()=>ae("workpieces"),Se=()=>ae("records");function Ue(t){t.innerHTML=`
    <h2>焊材管理</h2>
    <div class="panel">
      <h3>录入焊条</h3>
      <div class="form-row">
        <div class="form-item"><label>牌号</label>
          <select id="e-model"><option>J422</option><option>J427</option><option>J506</option><option>J507</option></select></div>
        <div class="form-item"><label>国标型号</label>
          <select id="e-gb"><option>E4303</option><option>E4315</option><option>E5016</option><option>E5015</option></select></div>
        <div class="form-item"><label>直径 (mm)</label>
          <select id="e-dia"><option>2.0</option><option selected>2.5</option><option selected>3.2</option><option>4.0</option><option>5.0</option></select></div>
        <div class="form-item"><label>备注</label><input id="e-note" placeholder="可选" /></div>
        <div class="form-item"><button id="e-add">添加</button></div>
      </div>
      <div class="hint" id="e-range-hint"></div>
    </div>
    <div class="panel">
      <h3>焊条列表</h3>
      <table><thead><tr>
        <th>牌号</th><th>国标型号</th><th>直径 (mm)</th><th>推荐电流 (A)</th><th>备注</th><th></th>
      </tr></thead><tbody id="e-body"></tbody></table>
    </div>`;const e=t.querySelector("#e-dia"),i=t.querySelector("#e-range-hint"),s=()=>{const[n,u]=ie(parseFloat(e.value));i.textContent=`直径 ${e.value}mm 焊条推荐焊接电流约 ${n} ~ ${u} A(I ≈ 30~55 × d)`};e.addEventListener("change",s),s();async function o(){const n=await ce(),u=t.querySelector("#e-body");u.innerHTML=n.map(a=>`
      <tr>
        <td>${a.model}</td><td>${a.gbModel}</td><td>${a.diameter}</td>
        <td>${a.minCurrent} ~ ${a.maxCurrent}</td>
        <td class="muted">${a.note??""}</td>
        <td><button class="danger" data-del="${a.id}">删除</button></td>
      </tr>`).join(""),u.querySelectorAll("[data-del]").forEach(a=>a.addEventListener("click",async()=>{await re("electrodes",Number(a.dataset.del)),o()}))}t.querySelector("#e-add").addEventListener("click",async()=>{const n=parseFloat(e.value),[u,a]=ie(n),g={model:t.querySelector("#e-model").value,gbModel:t.querySelector("#e-gb").value,diameter:n,minCurrent:u,maxCurrent:a,note:t.querySelector("#e-note").value.trim()};await oe("electrodes",g),o()}),o()}const He=["I形对接","V形坡口","X形坡口","角接","搭接","T形接头"];function We(t){t.innerHTML=`
    <h2>工件管理</h2>
    <div class="panel">
      <h3>新建工件</h3>
      <div class="form-row">
        <div class="form-item"><label>名称</label><input id="w-name" placeholder="如 练习板 5mm" /></div>
        <div class="form-item"><label>材质</label>
          <select id="w-mat"><option>Q235</option><option>Q345</option><option>20#</option><option>304</option></select></div>
        <div class="form-item"><label>板厚 (mm)</label><input id="w-thk" type="number" min="1" max="40" value="6" style="width:90px"/></div>
        <div class="form-item"><label>坡口形式</label>
          <select id="w-groove">${He.map(i=>`<option>${i}</option>`).join("")}</select></div>
        <div class="form-item"><label>焊缝长 (mm)</label><input id="w-len" type="number" min="100" max="400" value="200" style="width:90px"/></div>
        <div class="form-item"><label>板宽 (mm)</label><input id="w-wid" type="number" min="80" max="300" value="120" style="width:90px"/></div>
        <div class="form-item"><button id="w-add">添加</button></div>
      </div>
    </div>
    <div class="panel">
      <h3>工件列表(含 8 种内置测试工件)</h3>
      <table><thead><tr>
        <th>名称</th><th>材质</th><th>板厚 (mm)</th><th>坡口形式</th><th>焊缝长 (mm)</th><th>板宽 (mm)</th><th>来源</th><th></th>
      </tr></thead><tbody id="w-body"></tbody></table>
    </div>`;async function e(){const i=await le(),s=t.querySelector("#w-body");s.innerHTML=i.map(o=>`
      <tr>
        <td>${o.name}</td><td>${o.material}</td><td>${o.thickness}</td><td>${o.groove}</td>
        <td>${o.length}</td><td>${o.width}</td>
        <td>${o.preset?'<span class="tag">内置</span>':'<span class="tag ok">自建</span>'}</td>
        <td>${o.preset?"":`<button class="danger" data-del="${o.id}">删除</button>`}</td>
      </tr>`).join(""),s.querySelectorAll("[data-del]").forEach(o=>o.addEventListener("click",async()=>{await re("workpieces",Number(o.dataset.del)),e()}))}t.querySelector("#w-add").addEventListener("click",async()=>{const i=t.querySelector("#w-name").value.trim();if(!i){alert("请填写工件名称");return}const s={name:i,material:t.querySelector("#w-mat").value,thickness:Number(t.querySelector("#w-thk").value),groove:t.querySelector("#w-groove").value,length:Number(t.querySelector("#w-len").value),width:Number(t.querySelector("#w-wid").value)};await oe("workpieces",s),e()}),e()}const Pe="weldsim.params",q={params:null,student:localStorage.getItem("weldsim.student")||"学生",lastRecord:null};function $e(){if(q.params)return q.params;try{const t=localStorage.getItem(Pe);t&&(q.params=JSON.parse(t))}catch{}return q.params}function _e(t){q.params=t,localStorage.setItem(Pe,JSON.stringify(t))}function De(t){q.student=t||"学生",localStorage.setItem("weldsim.student",q.student)}const je=.75;function se(t){const e=Math.max(t.current,1),i=Math.max(t.voltage,10),s=Math.max(t.speed,.3),o=je*i*e/s;let n=.034*e*Math.pow(3/s,.55)*Math.pow(i/24,.2);n*=1-Math.min(Math.abs(t.tilt)/90,.35);const u=(.42*i+2.5)*Math.pow(e/120,.35)*Math.pow(3/s,.3),a=V(1.35*(e/120)*(3/s)*(12/u),.2,4),g=35*t.diameter;let l=0;e>g*1.15&&(l+=(e-g*1.15)/g*1.6*Math.pow(s/3,.5)),l+=Math.max(0,Math.abs(t.tilt)-15)*.03,l=V(l,0,2.5);let w=6;const r=e-g;return r>0?w+=r*r*.012:w+=-r*.05,i>28&&(w+=(i-28)*3),w+=Math.abs(t.tilt)*.25,{depth:n,width:u,height:a,undercut:l,heatInput:o,spatterRate:w}}function Xe(t,e){const i=[];return e.depth>=t.thickness*.98&&i.push("burn"),(e.depth<Math.max(.8,t.thickness*.3)||Math.abs(t.offset)>e.width*.45)&&i.push("coldlap"),e.undercut>.5&&i.push("undercut"),i}function V(t,e,i){return Math.min(Math.max(t,e),i)}function Je(t){let e=100;const i=Math.max(t.weldLength,1);e-=40*(t.burnLen/i),e-=20*(t.undercutLen/i),e-=25*(t.coldlapLen/i),e-=Math.min(t.spatterCount/60,10),e-=Math.min(t.meanOffset*1.5,10),e=Math.round(V(e,0,100));const s=e>=90?"优秀":e>=80?"良好":e>=60?"合格":"不合格";return{score:e,grade:s}}function Ye(t){t.innerHTML='<h2>焊接参数</h2><div class="panel" id="p-panel">加载中…</div>',Promise.all([ce(),le()]).then(([e,i])=>{const s=$e(),o=t.querySelector("#p-panel");o.innerHTML=`
      <div class="form-row">
        <div class="form-item"><label>学生姓名</label>
          <input id="p-student" value="${q.student}" style="width:120px"/></div>
        <div class="form-item"><label>焊条</label>
          <select id="p-electrode">${e.map(r=>`<option value="${r.id}" ${(s==null?void 0:s.electrodeId)===r.id?"selected":""}>${r.model} φ${r.diameter}(${r.minCurrent}~${r.maxCurrent}A)</option>`).join("")}</select></div>
        <div class="form-item"><label>工件</label>
          <select id="p-workpiece">${i.map(r=>`<option value="${r.id}" ${(s==null?void 0:s.workpieceId)===r.id?"selected":""}>${r.name} · ${r.thickness}mm ${r.groove}</option>`).join("")}</select></div>
      </div>
      <div class="form-row" style="margin-top:16px">
        <div class="form-item"><label>焊接电流 (A): <b id="p-i-v"></b></label>
          <input id="p-i" type="range" min="40" max="260" step="5" style="width:220px"/></div>
        <div class="form-item"><label>电弧电压 (V): <b id="p-u-v"></b></label>
          <input id="p-u" type="range" min="18" max="36" step="1" style="width:220px"/></div>
        <div class="form-item"><label>目标焊接速度 (mm/s): <b id="p-s-v"></b></label>
          <input id="p-s" type="range" min="1" max="8" step="0.5" style="width:220px"/></div>
      </div>
      <div id="p-advice" style="margin-top:14px"></div>
      <div style="margin-top:18px"><button id="p-start">开始焊接 →</button></div>
      <div class="hint">提示:实际焊接速度由鼠标移动速度决定,这里设定的是参考目标。电流越大熔深越大,薄板电流过大会烧穿。</div>`;const n=o.querySelector("#p-i"),u=o.querySelector("#p-u"),a=o.querySelector("#p-s"),g=o.querySelector("#p-electrode"),l=o.querySelector("#p-workpiece");n.value=String((s==null?void 0:s.current)??120),u.value=String((s==null?void 0:s.voltage)??24),a.value=String((s==null?void 0:s.speed)??3);function w(){const r=Number(n.value),b=Number(u.value),S=Number(a.value);o.querySelector("#p-i-v").textContent=`${r}`,o.querySelector("#p-u-v").textContent=`${b}`,o.querySelector("#p-s-v").textContent=`${S}`;const c=e.find(v=>v.id===Number(g.value)),y=i.find(v=>v.id===Number(l.value)),d=o.querySelector("#p-advice");if(!c||!y){d.innerHTML="";return}const m=se({current:r,voltage:b,speed:S,thickness:y.thickness,diameter:c.diameter,tilt:0}),p=[];p.push(`预计熔深 <b>${m.depth.toFixed(1)}mm</b> / 板厚 ${y.thickness}mm`),p.push(`熔宽约 ${m.width.toFixed(1)}mm`),r<c.minCurrent&&p.push('<span class="tag bad">电流偏低,易未熔合/粘条</span>'),r>c.maxCurrent&&p.push(`<span class="tag warn">电流超出 φ${c.diameter} 焊条推荐范围(${c.minCurrent}~${c.maxCurrent}A),飞溅大、易咬边</span>`),m.depth>=y.thickness*.98?p.push(`<span class="tag bad">⚠ 该参数下将烧穿 ${y.thickness}mm 工件!</span>`):m.depth<Math.max(.8,y.thickness*.3)?p.push('<span class="tag warn">熔深不足,易未熔合</span>'):p.push('<span class="tag ok">参数合理</span>'),d.innerHTML=p.map(v=>`<span class="tag" style="margin-right:8px">${v}</span>`).join("")}[n,u,a,g,l].forEach(r=>r.addEventListener("input",w)),w(),o.querySelector("#p-start").addEventListener("click",()=>{De(o.querySelector("#p-student").value.trim()),_e({electrodeId:Number(g.value),workpieceId:Number(l.value),current:Number(n.value),voltage:Number(u.value),speed:Number(a.value)}),location.hash="#/weld"})})}const G=`
struct Uni {
  a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f,
};
fn toClip(u: Uni, mm: vec2f) -> vec4f {
  return vec4f((mm.x - u.g.z) * u.g.x, (mm.y - u.g.w) * u.g.y, 0.0, 1.0);
}
fn hash(n: f32) -> f32 { return fract(sin(n) * 43758.5453123); }
`,Qe=G+`
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> tIn: array<f32>;
@group(0) @binding(2) var<storage, read> vIn: array<vec2f>;
@group(0) @binding(3) var<storage, read_write> tOut: array<f32>;
@group(0) @binding(4) var<storage, read_write> vOut: array<vec2f>;

fn gW() -> i32 { return i32(u.c.x); }
fn gH() -> i32 { return i32(u.c.y); }
fn idx(x: i32, y: i32) -> i32 { return clamp(y, 0, gH()-1) * gW() + clamp(x, 0, gW()-1); }
fn cell() -> vec2f { return vec2f(u.c.z / u.c.x, u.c.w / u.c.y); }

fn sampleT(mm: vec2f) -> f32 {
  let g = mm / cell() - 0.5;
  let i0 = i32(floor(g.x)); let j0 = i32(floor(g.y));
  let fx = fract(g.x); let fy = fract(g.y);
  return mix(mix(tIn[idx(i0,j0)],   tIn[idx(i0+1,j0)],   fx),
             mix(tIn[idx(i0,j0+1)], tIn[idx(i0+1,j0+1)], fx), fy);
}
fn sampleV(mm: vec2f) -> vec2f {
  let g = mm / cell() - 0.5;
  let i0 = i32(floor(g.x)); let j0 = i32(floor(g.y));
  let fx = fract(g.x); let fy = fract(g.y);
  return mix(mix(vIn[idx(i0,j0)],   vIn[idx(i0+1,j0)],   fx),
             mix(vIn[idx(i0,j0+1)], vIn[idx(i0+1,j0+1)], fx), fy);
}

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let gx = i32(gid.x); let gy = i32(gid.y);
  if gx >= gW() || gy >= gH() { return; }
  let cs = cell();
  let pos = (vec2f(f32(gx), f32(gy)) + 0.5) * cs;
  let i = idx(gx, gy);
  let v0 = vIn[i];
  // 半拉格朗日回溯
  let back = pos - v0 * u.b.y;
  var T = sampleT(back);
  var v = sampleV(back);
  if T > u.b.w {
    // 熔融区:Marangoni 力(表面张力温度系数为负,流体由热中心流向边缘)
    let grad = vec2f(
      (tIn[idx(gx+1, gy)] - tIn[idx(gx-1, gy)]) / (2.0 * cs.x),
      (tIn[idx(gx, gy+1)] - tIn[idx(gx, gy-1)]) / (2.0 * cs.y));
    v += -u.d.x * grad * u.b.y;
    v *= exp(-u.d.y * u.b.y);
    let sp = length(v);
    if sp > 10.0 { v *= 10.0 / sp; }
  } else {
    v = vec2f(0.0, 0.0); // 未熔区为固体
  }
  tOut[i] = T;
  vOut[i] = v;
}
`,Ze=G+`
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> tIn: array<f32>;
@group(0) @binding(2) var<storage, read_write> tOut: array<f32>;

fn gW() -> i32 { return i32(u.c.x); }
fn gH() -> i32 { return i32(u.c.y); }
fn idx(x: i32, y: i32) -> i32 { return clamp(y, 0, gH()-1) * gW() + clamp(x, 0, gW()-1); }

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let gx = i32(gid.x); let gy = i32(gid.y);
  if gx >= gW() || gy >= gH() { return; }
  let cs = vec2f(u.c.z / u.c.x, u.c.w / u.c.y);
  let pos = (vec2f(f32(gx), f32(gy)) + 0.5) * cs;
  let i = idx(gx, gy);
  var T = tIn[i];
  // 各向异性网格上的拉普拉斯
  let lap = (tIn[idx(gx+1,gy)] - 2.0*T + tIn[idx(gx-1,gy)]) / (cs.x*cs.x)
          + (tIn[idx(gx,gy+1)] - 2.0*T + tIn[idx(gx,gy-1)]) / (cs.y*cs.y);
  T += u.d.z * lap * u.b.y;
  // 电弧热源(高斯分布)
  if u.a.z > 0.5 {
    let d = pos - u.a.xy;
    let s2 = u.b.x * u.b.x;
    T += u.a.w * exp(-dot(d, d) / (2.0 * s2)) * u.b.y;
  }
  // 对流+辐射等效冷却(相对环境温度,f.w 为二次辐射项系数)
  T -= (u.d.w * T + u.f.w * T * T) * u.b.y;
  tOut[i] = clamp(T, 0.0, 4200.0);
}
`,Ke=G+`
struct Particle { p0: vec4f, p1: vec4f, p2: vec4f };
// p0: x, z, y(高度), life
// p1: vx, vz, vy, state(0死 1飞 2落地)
// p2: size, seed, heat, pad

@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read_write> parts: array<Particle>;

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let i = gid.x;
  if i >= arrayLength(&parts) { return; }
  let dt = u.e.w; // 粒子用独立 dt(整帧)
  // 发射:本帧前 emitCount 个线程负责激活新粒子(环形覆盖)
  if u.a.z > 0.5 && i < u32(u.e.x) {
    let slot = (u32(u.e.z) + i) % arrayLength(&parts);
    let seed = f32(slot) * 7.13 + u.b.z * 91.7;
    let ang = hash(seed) * 6.28318;
    let spd = 25.0 + 75.0 * hash(seed + 1.0);
    var p: Particle;
    p.p0 = vec4f(u.a.x, u.a.y, 1.0, 2.5);
    p.p1 = vec4f(cos(ang) * spd, sin(ang) * spd, 50.0 + 130.0 * hash(seed + 2.0), 1.0);
    p.p2 = vec4f(0.35 + 0.85 * hash(seed + 3.0), seed, 1.0, 0.0);
    parts[slot] = p;
    return;
  }
  var p = parts[i];
  if p.p1.w < 0.5 { return; }            // 死粒子
  if p.p1.w < 1.5 {                      // 飞行中
    p.p1.y -= 1500.0 * dt;               // 重力(视觉缩放)
    p.p0.x += p.p1.x * dt;
    p.p0.y += p.p1.z * dt;
    p.p0.z += p.p1.y * dt;
    p.p0.w -= dt;
    if p.p0.z <= 0.0 && p.p1.y < 0.0 {   // 落到工件上
      p.p0.z = 0.0;
      p.p1 = vec4f(0.0, 0.0, 0.0, 2.0);
      p.p2.z = 1.2;                      // 落点炽热
    }
    if p.p0.w <= 0.0 { p.p1.w = 0.0; }
  } else {                               // 已落地,余温冷却
    p.p2.z = max(0.0, p.p2.z - dt * 0.5);
  }
  parts[i] = p;
}
`,et=G+`
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> temp: array<f32>;
@group(0) @binding(2) var<storage, read> vel: array<vec2f>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) mm: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  let mm = quad[vi] * vec2f(u.c.z, u.c.w);
  var o: VOut;
  o.pos = toClip(u, mm);
  o.mm = mm;
  return o;
}

fn sampleT(mm: vec2f) -> f32 {
  let g = mm / vec2f(u.c.z / u.c.x, u.c.w / u.c.y) - 0.5;
  let i0 = i32(floor(g.x)); let j0 = i32(floor(g.y));
  let fx = fract(g.x); let fy = fract(g.y);
  let W = i32(u.c.x); let H = i32(u.c.y);
  let id = vec2i(i0, j0);
  let t00 = temp[clamp(id.y,0,H-1)*W + clamp(id.x,0,W-1)];
  let t10 = temp[clamp(id.y,0,H-1)*W + clamp(id.x+1,0,W-1)];
  let t01 = temp[clamp(id.y+1,0,H-1)*W + clamp(id.x,0,W-1)];
  let t11 = temp[clamp(id.y+1,0,H-1)*W + clamp(id.x+1,0,W-1)];
  return mix(mix(t00, t10, fx), mix(t01, t11, fx), fy);
}

fn heatColor(T: f32) -> vec3f {
  var c = mix(vec3f(0.08, 0.0, 0.0), vec3f(0.75, 0.08, 0.02), clamp(T / 600.0, 0.0, 1.0));
  c = mix(c, vec3f(1.0, 0.45, 0.05), clamp((T - 600.0) / 900.0, 0.0, 1.0));
  c = mix(c, vec3f(1.0, 0.95, 0.8), clamp((T - 1500.0) / 1300.0, 0.0, 1.0));
  return c;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  // 钢板底色(带轻微轧制纹理)
  let grain = hash(floor(v.mm.x * 3.0) * 0.37 + floor(v.mm.y * 3.0) * 1.91);
  var col = vec3f(0.30, 0.33, 0.38) * (0.92 + 0.08 * grain);
  // 坡口/接缝线
  let dJoint = abs(v.mm.y - u.f.x);
  let gw = max(u.f.z, 0.8);
  col *= 1.0 - 0.5 * (1.0 - smoothstep(gw * 0.6, gw, dJoint));
  // 板边暗线
  let edge = min(min(v.mm.x, u.c.z - v.mm.x), min(v.mm.y, u.c.w - v.mm.y));
  col *= 0.6 + 0.4 * smoothstep(0.0, 2.0, edge);
  // 热场
  let T = sampleT(v.mm);
  let mask = smoothstep(260.0, 700.0, T);
  col = mix(col, heatColor(T), mask);
  // 熔池流动:熔融区内沿流速的明暗条纹,直观看到流动
  if T > u.b.w {
    let g = v.mm / vec2f(u.c.z / u.c.x, u.c.w / u.c.y);
    let vi = clamp(i32(g.y), 0, i32(u.c.y) - 1) * i32(u.c.x) + clamp(i32(g.x), 0, i32(u.c.x) - 1);
    let vv = vel[vi];
    let spd = length(vv);
    let streak = 0.5 + 0.5 * sin(dot(v.mm, normalize(vv + vec2f(1e-3, 0.0))) * 6.0 - u.b.z * 8.0);
    col += vec3f(0.9, 0.5, 0.2) * streak * min(spd * 0.06, 0.35);
  }
  // 电弧光晕照明
  if u.a.z > 0.5 {
    let d = length(v.mm - u.a.xy);
    col += vec3f(0.55, 0.6, 0.75) * exp(-d * 0.28) * u.e.y;
  }
  return vec4f(col, 1.0);
}
`,tt=G+`
@group(0) @binding(0) var<uniform> u: Uni;

struct VIn {
  @location(0) a: vec4f, // x, z, y(余高), birthTime
  @location(1) b: vec4f, // across(-1..1), burn, width, pad
};
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) info: vec4f, // across, heatLeft, burn, x
};

@vertex
fn vs(inp: VIn) -> VOut {
  var o: VOut;
  o.pos = toClip(u, inp.a.xy);
  let heatLeft = clamp(1.0 - (u.b.z - inp.a.w) / 10.0, 0.0, 1.0);
  o.info = vec4f(inp.b.x, heatLeft, inp.b.y, inp.a.x);
  return o;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let across = v.info.x;
  // 圆弧隆起的光照
  let shade = 1.0 - across * across * 0.38;
  // 横向波纹
  let ripple = 0.94 + 0.06 * sin(v.info.w * 4.2);
  var col = vec3f(0.42, 0.43, 0.47) * shade * ripple;
  // 余热发光
  let h = v.info.y;
  col = mix(col, vec3f(1.0, 0.42, 0.08), h * h * 0.9);
  // 烧穿处发黑
  col = mix(col, vec3f(0.05, 0.03, 0.03), v.info.z);
  return vec4f(col, 1.0);
}
`,Le=G+`
struct Particle { p0: vec4f, p1: vec4f, p2: vec4f };
@group(0) @binding(0) var<uniform> u: Uni;
@group(0) @binding(1) var<storage, read> parts: array<Particle>;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) heat: f32,
  @location(2) state: f32,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  var o: VOut;
  let p = parts[ii];
  if p.p1.w < 0.5 {
    o.pos = vec4f(0.0, 0.0, 2.0, 1.0); // 死粒子裁剪掉
    o.uv = vec2f(0.0); o.heat = 0.0; o.state = 0.0;
    return o;
  }
  let landed = p.p1.w > 1.5;
  var size = p.p2.x;
  if landed { size *= 1.4; } else { size *= 1.0 + p.p0.z * 0.02; }
  let c = quad[vi];
  let base = toClip(u, p.p0.xy);
  o.pos = vec4f(base.xy + c * size * u.g.xy, 0.0, 1.0);
  o.uv = c;
  o.heat = p.p2.z;
  o.state = p.p1.w;
  return o;
}
`,it=`
@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let r2 = dot(v.uv, v.uv);
  if r2 > 1.0 { discard; }
  let a = (1.0 - r2) * (1.0 - r2);
  let col = mix(vec3f(1.0, 0.25, 0.02), vec3f(1.0, 0.9, 0.55), v.heat * 0.8);
  return vec4f(col * a * 1.6, a);
}
`,st=`
@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let r2 = dot(v.uv, v.uv);
  if r2 > 1.0 { discard; }
  let a = (1.0 - r2) * 0.85;
  // 溅痕:暗色氧化皮,中心带余热
  var col = vec3f(0.10, 0.09, 0.09);
  col = mix(col, vec3f(1.0, 0.35, 0.05), clamp(v.heat - 0.25, 0.0, 1.0));
  return vec4f(col, a);
}
`,nt=Le+it,at=Le+st,ot=G+`
@group(0) @binding(0) var<uniform> u: Uni;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(-1.0, -1.0), vec2f(1.0, -1.0), vec2f(-1.0, 1.0),
    vec2f(-1.0, 1.0), vec2f(1.0, -1.0), vec2f(1.0, 1.0));
  var o: VOut;
  if u.a.z < 0.5 {
    o.pos = vec4f(0.0, 0.0, 2.0, 1.0); o.uv = vec2f(0.0);
    return o;
  }
  let c = quad[vi];
  let base = toClip(u, u.a.xy);
  o.pos = vec4f(base.xy + c * 16.0 * u.g.xy, 0.0, 1.0);
  o.uv = c;
  return o;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  let r = length(v.uv);
  let fade = smoothstep(1.0, 0.6, r); // 边缘淡出,避免方形边界
  let core = exp(-r * r * 9.0) * 2.2;
  let halo = exp(-r * 2.4) * 0.55;
  var col = (vec3f(0.75, 0.82, 1.0) * core + vec3f(1.0, 0.55, 0.15) * halo) * fade;
  col *= u.e.y;
  return vec4f(col, max(core, halo) * 0.8 * fade);
}
`,rt=G+`
@group(0) @binding(0) var<uniform> u: Uni;

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) t: f32, // 0=端部 1=根部
};

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> VOut {
  var quad = array<vec2f, 6>(
    vec2f(0.0, 0.0), vec2f(1.0, 0.0), vec2f(0.0, 1.0),
    vec2f(0.0, 1.0), vec2f(1.0, 0.0), vec2f(1.0, 1.0));
  var o: VOut;
  if u.a.z < 0.5 {
    o.pos = vec4f(0.0, 0.0, 2.0, 1.0); o.t = 0.0;
    return o;
  }
  let q = quad[vi];
  // 焊条从电弧点沿倾角向上(z 正方向即屏幕上方)伸出
  let tilt = u.f.y;
  let dir = vec2f(sin(tilt), cos(tilt));    // 长度方向
  let nrm = vec2f(-cos(tilt), sin(tilt));   // 法线
  let len = 42.0; let wdt = 1.6;
  let mm = u.a.xy + dir * (q.y * len) + nrm * ((q.x - 0.5) * 2.0 * wdt);
  o.pos = toClip(u, mm);
  o.t = q.y;
  return o;
}

@fragment
fn fs(v: VOut) -> @location(0) vec4f {
  // 药皮灰白,端部红热
  var col = vec3f(0.55, 0.52, 0.48);
  col = mix(vec3f(1.0, 0.35, 0.05), col, smoothstep(0.0, 0.12, v.t));
  return vec4f(col, 1.0);
}
`,W=2048,be=1200,ye=5,ct=1450;class de{constructor(e,i,s){f(this,"device");f(this,"ctx");f(this,"format");f(this,"canvas");f(this,"uniBuf");f(this,"tA");f(this,"tB");f(this,"vA");f(this,"vB");f(this,"partBuf");f(this,"beadBuf");f(this,"pipePoolA");f(this,"pipePoolB");f(this,"pipeSpatter");f(this,"pipePlate");f(this,"pipeBead");f(this,"pipeFly");f(this,"pipeLand");f(this,"pipeArc");f(this,"pipeRod");f(this,"bgPoolA");f(this,"bgPoolB");f(this,"bgSpatter");f(this,"bgPlate");f(this,"bgBead");f(this,"bgRod");f(this,"bgArc");f(this,"bgFly");f(this,"bgLand");f(this,"gw");f(this,"gh");f(this,"opts");f(this,"arcX",20);f(this,"arcZ",60);f(this,"arcOn",!1);f(this,"tilt",0);f(this,"arcPower",0);f(this,"sigma",2.6);f(this,"simTime",0);f(this,"spatterEmitted",0);f(this,"emitCursor",0);f(this,"emitAcc",0);f(this,"beadSections",[]);f(this,"beadVertCount",0);f(this,"beadData",new Float32Array(24*8));this.device=e,this.canvas=i,this.opts=s,this.ctx=i.getContext("webgpu"),this.format=navigator.gpu.getPreferredCanvasFormat(),this.ctx.configure({device:e,format:this.format,alphaMode:"opaque"}),this.gw=Math.ceil(s.plateLen/.5),this.gh=Math.ceil(s.plateWid/.5);const o=this.gw*this.gh;this.uniBuf=e.createBuffer({size:112,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),this.tA=e.createBuffer({size:o*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),this.tB=e.createBuffer({size:o*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),this.vA=e.createBuffer({size:o*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),this.vB=e.createBuffer({size:o*8,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),this.partBuf=e.createBuffer({size:W*48,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),this.beadBuf=e.createBuffer({size:be*24*32,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});const n=x=>e.createShaderModule({code:x}),u=n(Qe),a=n(Ze),g=n(Ke),l=n(et),w=n(tt),r=n(nt),b=n(at),S=n(ot),c=n(rt);this.pipePoolA=e.createComputePipeline({layout:"auto",compute:{module:u,entryPoint:"main"}}),this.pipePoolB=e.createComputePipeline({layout:"auto",compute:{module:a,entryPoint:"main"}}),this.pipeSpatter=e.createComputePipeline({layout:"auto",compute:{module:g,entryPoint:"main"}});const y={color:{srcFactor:"one",dstFactor:"zero"},alpha:{srcFactor:"one",dstFactor:"zero"}},d={color:{srcFactor:"src-alpha",dstFactor:"one-minus-src-alpha"},alpha:{srcFactor:"one",dstFactor:"one-minus-src-alpha"}},m={color:{srcFactor:"one",dstFactor:"one"},alpha:{srcFactor:"one",dstFactor:"one"}},p=x=>({format:this.format,blend:x});this.pipePlate=e.createRenderPipeline({layout:"auto",vertex:{module:l,entryPoint:"vs"},fragment:{module:l,entryPoint:"fs",targets:[p(y)]},primitive:{topology:"triangle-list"}}),this.pipeBead=e.createRenderPipeline({layout:"auto",vertex:{module:w,entryPoint:"vs",buffers:[{arrayStride:32,attributes:[{shaderLocation:0,offset:0,format:"float32x4"},{shaderLocation:1,offset:16,format:"float32x4"}]}]},fragment:{module:w,entryPoint:"fs",targets:[p(y)]},primitive:{topology:"triangle-list"}}),this.pipeFly=e.createRenderPipeline({layout:"auto",vertex:{module:r,entryPoint:"vs"},fragment:{module:r,entryPoint:"fs",targets:[p(m)]},primitive:{topology:"triangle-list"}}),this.pipeLand=e.createRenderPipeline({layout:"auto",vertex:{module:b,entryPoint:"vs"},fragment:{module:b,entryPoint:"fs",targets:[p(d)]},primitive:{topology:"triangle-list"}}),this.pipeArc=e.createRenderPipeline({layout:"auto",vertex:{module:S,entryPoint:"vs"},fragment:{module:S,entryPoint:"fs",targets:[p(m)]},primitive:{topology:"triangle-list"}}),this.pipeRod=e.createRenderPipeline({layout:"auto",vertex:{module:c,entryPoint:"vs"},fragment:{module:c,entryPoint:"fs",targets:[p(y)]},primitive:{topology:"triangle-list"}}),this.bgPoolA=e.createBindGroup({layout:this.pipePoolA.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniBuf}},{binding:1,resource:{buffer:this.tA}},{binding:2,resource:{buffer:this.vA}},{binding:3,resource:{buffer:this.tB}},{binding:4,resource:{buffer:this.vB}}]}),this.bgPoolB=e.createBindGroup({layout:this.pipePoolB.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniBuf}},{binding:1,resource:{buffer:this.tB}},{binding:2,resource:{buffer:this.tA}}]}),this.bgSpatter=e.createBindGroup({layout:this.pipeSpatter.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniBuf}},{binding:1,resource:{buffer:this.partBuf}}]}),this.bgPlate=e.createBindGroup({layout:this.pipePlate.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniBuf}},{binding:1,resource:{buffer:this.tA}},{binding:2,resource:{buffer:this.vA}}]});const v=x=>e.createBindGroup({layout:x.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniBuf}}]}),P=x=>e.createBindGroup({layout:x.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:this.uniBuf}},{binding:1,resource:{buffer:this.partBuf}}]});this.bgBead=v(this.pipeBead),this.bgRod=v(this.pipeRod),this.bgArc=v(this.pipeArc),this.bgFly=P(this.pipeFly),this.bgLand=P(this.pipeLand),this.reset()}static async create(e,i){if(!navigator.gpu)throw new Error("此浏览器不支持 WebGPU,请使用 Chrome / Edge 113+ 并启用硬件加速。");const s=await navigator.gpu.requestAdapter();if(!s)throw new Error("未找到可用的 GPU 适配器。");const o=await s.requestDevice();return o.addEventListener("uncapturederror",n=>{console.error("WebGPU uncaptured error:",n.error.message)}),new de(o,e,i)}reset(){const e=this.gw*this.gh;this.device.queue.writeBuffer(this.tA,0,new Float32Array(e)),this.device.queue.writeBuffer(this.tB,0,new Float32Array(e)),this.device.queue.writeBuffer(this.vA,0,new Float32Array(e*2)),this.device.queue.writeBuffer(this.vB,0,new Float32Array(e*2)),this.device.queue.writeBuffer(this.partBuf,0,new Float32Array(W*12)),this.beadSections=[],this.beadVertCount=0,this.simTime=0,this.spatterEmitted=0,this.emitCursor=0,this.emitAcc=0}setHeat(e,i){const s=.75*e*i;this.arcPower=s*4,this.sigma=1.8+Math.max(0,i-18)*.15}setEmit(e,i){this.arcOn&&(this.emitAcc+=e*i)}addBeadSection(e,i,s,o,n){const u={x:e,z:i,w:s,h:o,burn:n?1:0,t:this.simTime};this.beadSections.push(u);const a=this.beadSections.length;if(a<2||a>be)return;const g=this.beadSections[a-2],l=this.beadSections[a-1],w=this.beadData;let r=0;const b=(c,y)=>{const d=y/(ye-1)*2-1;w[r++]=c.x,w[r++]=c.z+d*c.w/2,w[r++]=c.h*(1-d*d),w[r++]=c.t,w[r++]=d,w[r++]=c.burn,w[r++]=c.w,w[r++]=0};for(let c=0;c<ye-1;c++)b(g,c),b(l,c),b(g,c+1),b(g,c+1),b(l,c),b(l,c+1);const S=this.beadVertCount*32;this.device.queue.writeBuffer(this.beadBuf,S,w,0,24*8),this.beadVertCount+=24}frame(e,i,s){const o=.016666666666666666,n=Math.max(1,Math.round(i));this.simTime+=o*n,this.setEmit(s,o*n);const u=Math.floor(this.emitAcc);this.emitAcc-=u,this.spatterEmitted+=u;const a=new Float32Array(28);a[0]=this.arcX,a[1]=this.arcZ,a[2]=this.arcOn?1:0,a[3]=this.arcPower,a[4]=this.sigma,a[5]=o,a[6]=this.simTime,a[7]=ct,a[8]=this.gw,a[9]=this.gh,a[10]=this.opts.plateLen,a[11]=this.opts.plateWid,a[12]=.005,a[13]=4,a[14]=3.5,a[15]=1.2,a[16]=u,a[17]=.8+.15*Math.sin(this.simTime*43)+.08*Math.sin(this.simTime*97),a[18]=this.emitCursor,a[19]=o*n,a[20]=this.opts.plateWid/2,a[21]=this.tilt*Math.PI/180,a[22]=this.opts.grooveHalf,a[23]=7e-4;const g=Math.min(window.devicePixelRatio||1,2),l=this.canvas.clientWidth*g,w=this.canvas.clientHeight*g;(this.canvas.width!==l||this.canvas.height!==w)&&(this.canvas.width=l,this.canvas.height=w);const r=.06,b=l/w,S=Math.min((2-2*r)/this.opts.plateLen,(2-2*r)/(this.opts.plateWid*b)),c=S*b;a[24]=S,a[25]=c,a[26]=this.opts.plateLen/2,a[27]=this.opts.plateWid/2,this.device.queue.writeBuffer(this.uniBuf,0,a);const y=this.device.createCommandEncoder();for(let v=0;v<n;v++){const P=y.beginComputePass();P.setPipeline(this.pipePoolA),P.setBindGroup(0,this.bgPoolA),P.dispatchWorkgroups(Math.ceil(this.gw/8),Math.ceil(this.gh/8)),P.end();const x=y.beginComputePass();x.setPipeline(this.pipePoolB),x.setBindGroup(0,this.bgPoolB),x.dispatchWorkgroups(Math.ceil(this.gw/8),Math.ceil(this.gh/8)),x.end()}const d=y.beginComputePass();d.setPipeline(this.pipeSpatter),d.setBindGroup(0,this.bgSpatter),d.dispatchWorkgroups(Math.ceil(W/64)),d.end(),this.emitCursor=(this.emitCursor+u)%W;const m=this.ctx.getCurrentTexture().createView(),p=y.beginRenderPass({colorAttachments:[{view:m,loadOp:"clear",storeOp:"store",clearValue:{r:.04,g:.045,b:.06,a:1}}]});p.setPipeline(this.pipePlate),p.setBindGroup(0,this.bgPlate),p.draw(6),this.beadVertCount>0&&(p.setPipeline(this.pipeBead),p.setBindGroup(0,this.bgBead),p.setVertexBuffer(0,this.beadBuf,0,this.beadVertCount*32),p.draw(this.beadVertCount)),p.setPipeline(this.pipeRod),p.setBindGroup(0,this.bgRod),p.draw(6),p.setPipeline(this.pipeLand),p.setBindGroup(0,this.bgLand),p.draw(6,W),p.setPipeline(this.pipeFly),p.setBindGroup(0,this.bgFly),p.draw(6,W),p.setPipeline(this.pipeArc),p.setBindGroup(0,this.bgArc),p.draw(6),p.end(),this.device.queue.submit([y.finish()])}screenToMm(e,i){const s=this.canvas.getBoundingClientRect(),o=(e-s.left)/s.width*2-1,n=-((i-s.top)/s.height*2-1),u=.06,a=this.canvas.clientWidth/this.canvas.clientHeight,g=Math.min((2-2*u)/this.opts.plateLen,(2-2*u)/(this.opts.plateWid*a)),l=g*a;return{x:o/g+this.opts.plateLen/2,z:n/l+this.opts.plateWid/2}}dispose(){this.ctx.unconfigure(),this.device.destroy()}}const xe={I形对接:1.2,V形坡口:4.5,X形坡口:4.5,角接:2.5,搭接:2.5,T形接头:2.5};function lt(t){const e=$e();if(!e){t.innerHTML='<div class="panel empty">请先在 <a href="#/params">参数页</a> 选择焊材、工件并设置参数。</div>';return}t.innerHTML=`
    <h2>焊接仿真</h2>
    <div id="weld-layout">
      <div id="weld-left">
        <canvas id="glcanvas"></canvas>
        <div id="weld-toolbar">
          <button id="w-finish" class="ghost">结束并评分</button>
          <button id="w-reset" class="ghost">重焊</button>
          <span class="muted">时间倍率:</span>
          <button class="ghost w-ts" data-ts="1">1×</button>
          <button class="ghost w-ts" data-ts="2">2×</button>
          <button class="ghost w-ts" data-ts="3">3×</button>
          <span class="hint">按住鼠标左键引弧并移动焊接 · 滚轮调整焊枪倾角</span>
        </div>
        <div class="hud">
          <div class="stat"><div class="v" id="h-fps">--</div><div class="k">帧率 FPS</div></div>
          <div class="stat"><div class="v" id="h-i">--</div><div class="k">电流 A</div></div>
          <div class="stat"><div class="v" id="h-u">--</div><div class="k">电压 V</div></div>
          <div class="stat"><div class="v" id="h-v">--</div><div class="k">焊速 mm/s</div></div>
          <div class="stat"><div class="v" id="h-d">--</div><div class="k">熔深 mm</div></div>
          <div class="stat"><div class="v" id="h-tilt">0°</div><div class="k">倾角偏差</div></div>
          <div class="stat"><div class="v" id="h-sp">0</div><div class="k">飞溅颗粒</div></div>
          <div class="stat"><div class="v" id="h-prog">0%</div><div class="k">焊缝进度</div></div>
        </div>
      </div>
      <div id="weld-right">
        <h3>横截面(实时)</h3>
        <canvas id="xsection"></canvas>
        <div id="w-info" class="panel" style="margin-top:10px"></div>
        <div id="w-defects"></div>
      </div>
    </div>`;let i=!1,s=[];return Promise.all([ce(),le()]).then(async([o,n])=>{if(i)return;const u=o.find($=>$.id===e.electrodeId),a=n.find($=>$.id===e.workpieceId);if(!u||!a){t.innerHTML='<div class="panel empty">所选焊材或工件已被删除,请返回 <a href="#/params">参数页</a> 重新选择。</div>';return}const g=t.querySelector("#glcanvas");let l;try{l=await de.create(g,{plateLen:a.length,plateWid:a.width,grooveHalf:xe[a.groove]??2})}catch($){t.innerHTML=`<div class="panel empty">WebGPU 初始化失败:${$.message}</div>`;return}if(i){l.dispose();return}window.__engine=l,l.setHeat(e.current,e.voltage),l.arcX=12,l.arcZ=a.width/2,t.querySelector("#w-info").innerHTML=`
      <div><b>${q.student}</b> · ${u.model} φ${u.diameter} · ${a.name}</div>
      <div class="muted">${a.thickness}mm ${a.groove} · 目标焊速 ${e.speed}mm/s · 推荐电流 ${u.minCurrent}~${u.maxCurrent}A</div>`;let w=!1;const r=$=>{const O=l.screenToMm($.clientX,$.clientY);l.arcX=V(O.x,2,a.length-2),l.arcZ=V(O.z,4,a.width-4)},b=$=>{$.button===0&&(w=!0,r($))},S=()=>{w=!1},c=$=>{$.preventDefault(),l.tilt=V(l.tilt+Math.sign($.deltaY)*2,-30,30)};g.addEventListener("mousemove",r),g.addEventListener("mousedown",b),window.addEventListener("mouseup",S),g.addEventListener("wheel",c,{passive:!1}),s.push(()=>{g.removeEventListener("mousemove",r),g.removeEventListener("mousedown",b),window.removeEventListener("mouseup",S),g.removeEventListener("wheel",c)});const y=a.width/2,d=[];let m=12;const p=[];let v=0,P=1,x=0,T=!1;const I={burn:0,undercut:0,coldlap:0};t.querySelectorAll(".w-ts").forEach($=>$.addEventListener("click",()=>{P=Number($.dataset.ts),t.querySelectorAll(".w-ts").forEach(O=>O.classList.toggle("active",O===$))}));const R=t.querySelector("#xsection"),h=R.getContext("2d"),ke=($,O,N,U)=>{const A=Math.min(window.devicePixelRatio||1,2),F=R.clientWidth*A,B=R.clientHeight*A;R.width!==F&&(R.width=F,R.height=B),h.clearRect(0,0,F,B);const M=a.thickness,k=B*.52/M,L=B*.3,E=F/2;h.fillStyle="#3a4150",h.fillRect(F*.06,L,F*.88,M*k),h.fillStyle="#14171c";const j=(xe[a.groove]??2)*k*.6;if(h.beginPath(),h.moveTo(E-j,L),h.lineTo(E+j,L),h.lineTo(E+j*.3,L+M*k*.5),h.lineTo(E-j*.3,L+M*k*.5),h.closePath(),h.fill(),l.arcOn&&$>.1){const z=O/2*k*.6,Z=Math.min($,M*1.05)*k,X=h.createRadialGradient(E,L,1,E,L,Math.max(z,Z));X.addColorStop(0,"#fff3d0"),X.addColorStop(.4,"#ff8c1a"),X.addColorStop(1,"#a12000"),h.fillStyle=X,h.beginPath(),h.moveTo(E-z,L),h.bezierCurveTo(E-z,L+Z*1.5,E+z,L+Z*1.5,E+z,L),h.closePath(),h.fill(),h.fillStyle="#c8ccd4",h.beginPath(),h.moveTo(E-z*.9,L),h.bezierCurveTo(E-z*.9,L-N*k*1.5,E+z*.9,L-N*k*1.5,E+z*.9,L),h.closePath(),h.fill()}U&&(h.fillStyle="#ff4d4d",h.font=`bold ${13*A}px sans-serif`,h.textAlign="center",h.fillText("烧 穿!",E,L+M*k+16*A));const ge=l.tilt*Math.PI/180;h.strokeStyle="#8a8578",h.lineWidth=4*A,h.beginPath(),h.moveTo(E,L-2),h.lineTo(E+Math.sin(ge)*60*A,L-Math.cos(ge)*60*A),h.stroke(),h.fillStyle="#8b96a6",h.font=`${11*A}px sans-serif`,h.textAlign="left",h.fillText(`板厚 ${M}mm`,F*.06,L+M*k+14*A),h.textAlign="right",h.fillText(`熔深 ${$.toFixed(1)}mm`,F*.94,L+M*k+14*A)},ue=async()=>{if(T)return;T=!0,l.arcOn=!1;const $=Math.max(d.length*2,1),O=I.burn*2,N=I.undercut*2,U=I.coldlap*2,A=d.length?d.reduce((L,E)=>L+Math.abs(E.offset),0)/d.length:0,{score:F,grade:B}=Je({weldLength:$,burnLen:O,undercutLen:N,coldlapLen:U,spatterCount:l.spatterEmitted,meanOffset:A}),M=d.filter(L=>L.defects.includes("burn")).length,k={date:Date.now(),student:q.student,electrodeModel:u.model,diameter:u.diameter,workpieceName:a.name,thickness:a.thickness,groove:a.groove,current:e.current,voltage:e.voltage,speed:e.speed,score:F,grade:B,burnCount:M,undercutLen:N,coldlapLen:U,spatterCount:l.spatterEmitted,weldLength:$,duration:Math.round(x),segments:d};await oe("records",k),q.lastRecord=k,location.hash="#/inspect"};t.querySelector("#w-finish").addEventListener("click",ue),t.querySelector("#w-reset").addEventListener("click",()=>{l.reset(),d.length=0,m=12,l.arcX=12,l.arcZ=y,I.burn=I.undercut=I.coldlap=0,x=0,t.querySelector("#w-defects").innerHTML=""});let pe=performance.now(),D=60,Ee=0,Y=0;const he=t.querySelector("#h-fps"),Be=t.querySelector("#h-i"),Ce=t.querySelector("#h-u"),fe=t.querySelector("#h-v"),ve=t.querySelector("#h-d"),Ae=t.querySelector("#h-tilt"),Oe=t.querySelector("#h-sp"),qe=t.querySelector("#h-prog"),Q=t.querySelector("#w-defects");let C=se({current:e.current,voltage:e.voltage,speed:e.speed,thickness:a.thickness,diameter:u.diameter,tilt:0});const me=$=>{if(i)return;const O=Math.min(($-pe)/1e3,.1);pe=$,D=D*.95+1/Math.max(O,1e-4)*.05,l.arcOn=w&&!T;const N=O*P;for(l.arcOn&&(x+=N),p.push({t:$,x:l.arcX,z:l.arcZ});p.length>2&&$-p[0].t>300;)p.shift();let U=0;if(l.arcOn&&p.length>=2){const B=p[0],M=p[p.length-1],k=(M.t-B.t)/1e3;k>.05&&(U=Math.hypot(M.x-B.x,M.z-B.z)/k)}l.arcOn?v=v*.7+U*.3:v*=.9;const A=l.arcZ-y;if(l.arcOn&&(C=se({current:e.current,voltage:e.voltage,speed:V(v,.3,30),thickness:a.thickness,diameter:u.diameter,tilt:l.tilt})),l.arcOn&&l.arcX-m>=2&&d.length<1100){m=l.arcX;const B=Xe({current:e.current,voltage:e.voltage,thickness:a.thickness,diameter:u.diameter,offset:A,tilt:l.tilt},C);for(const M of B)I[M]++;if(d.push({x:l.arcX,offset:A,speed:v,depth:C.depth,width:C.width,height:C.height,undercut:C.undercut,defects:B}),l.addBeadSection(l.arcX,l.arcZ,C.width,C.height,B.includes("burn")),B.length){const M=document.createElement("div");for(M.className=`defect-item ${B[0]}`,M.textContent=`x=${l.arcX.toFixed(0)}mm:${B.map(k=>te[k]).join("、")}`,Q.prepend(M);Q.children.length>6;)Q.lastChild.remove()}}l.frame(O,P,C.spatterRate),++Ee%10===0&&(he.textContent=D.toFixed(0),he.className=D>=45?"v ok":"v bad",Be.textContent=String(e.current),Ce.textContent=String(e.voltage),fe.textContent=v.toFixed(1),fe.className=Math.abs(v-e.speed)<1.5?"v ok":"v warn",ve.textContent=l.arcOn?C.depth.toFixed(1):"—",ve.className=l.arcOn&&C.depth>=a.thickness*.98?"v bad":"v",Ae.textContent=`${l.tilt.toFixed(0)}°`,Oe.textContent=String(l.spatterEmitted),qe.textContent=`${Math.round(V((l.arcX-12)/(a.length-24),0,1)*100)}%`);const F=l.arcOn&&C.depth>=a.thickness*.98;if(ke(l.arcOn?C.depth:0,C.width,C.height,F),!T&&l.arcX>=a.length-6&&d.length>10){ue();return}Y=requestAnimationFrame(me)};Y=requestAnimationFrame(me),s.push(()=>{cancelAnimationFrame(Y),l.dispose()})}),()=>{i=!0,s.forEach(o=>o())}}const ee={burn:"#ff4d4d",undercut:"#ffb020",coldlap:"#2ea6ff"};function dt(t){t.innerHTML='<h2>焊缝检查</h2><div id="i-wrap" class="panel empty">加载中…</div>',(async()=>{let e=q.lastRecord;if(!e){const s=await Se();s.length&&(e=s.sort((o,n)=>n.date-o.date)[0])}const i=t.querySelector("#i-wrap");if(!e){i.innerHTML='还没有焊接记录,请先到 <a href="#/weld">焊接仿真</a> 完成一次练习。';return}ut(i,e)})()}function ut(t,e){t.className="",t.innerHTML=`
    <div class="panel">
      <div style="display:flex;align-items:baseline;gap:18px;flex-wrap:wrap">
        <span class="score-big ${e.score>=80?"v ok":e.score>=60?"v warn":"v bad"}">${e.score}</span>
        <span class="grade">${e.grade}</span>
        <span class="muted">${e.student} · ${new Date(e.date).toLocaleString("zh-CN")} · ${e.workpieceName}(${e.thickness}mm ${e.groove}) · ${e.electrodeModel} φ${e.diameter} · ${e.current}A/${e.voltage}V</span>
      </div>
      <div class="hud" style="margin-top:12px">
        <div class="stat"><div class="v bad">${e.burnCount}</div><div class="k">烧穿段数</div></div>
        <div class="stat"><div class="v warn">${e.undercutLen.toFixed(0)}</div><div class="k">咬边长度 mm</div></div>
        <div class="stat"><div class="v">${e.coldlapLen.toFixed(0)}</div><div class="k">未熔合长度 mm</div></div>
        <div class="stat"><div class="v">${e.spatterCount}</div><div class="k">飞溅颗粒</div></div>
        <div class="stat"><div class="v">${e.weldLength.toFixed(0)}</div><div class="k">焊缝长 mm</div></div>
        <div class="stat"><div class="v">${e.duration}s</div><div class="k">焊接用时</div></div>
      </div>
    </div>
    <div id="inspect-layout">
      <div style="flex:1;min-width:320px">
        <div class="panel">
          <h3>焊缝全貌(俯视,点击缺陷点查看横截面)</h3>
          <canvas id="inspect-canvas"></canvas>
          <div class="hint">
            <span class="tag" style="border-color:#ff4d4d;color:#ff4d4d">● 烧穿</span>
            <span class="tag" style="border-color:#ffb020;color:#ffb020">● 咬边</span>
            <span class="tag" style="border-color:#2ea6ff;color:#2ea6ff">● 未熔合</span>
          </div>
        </div>
      </div>
      <div style="width:320px">
        <div class="panel"><h3>横截面分析 <span class="muted" id="i-xpos"></span></h3>
          <canvas id="i-xsection" style="width:100%;height:180px;background:#0a0c10;border-radius:8px"></canvas>
          <div id="i-xinfo" style="margin-top:8px"></div>
        </div>
        <div class="panel"><h3>缺陷记录</h3><div id="i-defects"></div></div>
      </div>
    </div>
    <div style="margin-top:4px"><button onclick="location.hash='#/weld'">再焊一次</button>
    <button class="ghost" onclick="location.hash='#/scores'">查看全部成绩</button></div>`;const i=t.querySelector("#inspect-canvas"),s=e.segments,o=s.length?Math.max(...s.map(r=>r.x))+20:220;let n=-1;function u(){const r=Math.min(window.devicePixelRatio||1,2),b=i.clientWidth*r,S=i.clientHeight*r;i.width!==b&&(i.width=b,i.height=S);const c=i.getContext("2d");c.clearRect(0,0,b,S);const y=24*r,d=(b-2*y)/o,m=S/2,p=3*r;c.fillStyle="#2a3140",c.fillRect(y,S*.15,o*d,S*.7),c.strokeStyle="#4a5468",c.setLineDash([6*r,6*r]),c.beginPath(),c.moveTo(y,m),c.lineTo(y+o*d,m),c.stroke(),c.setLineDash([]),s.length>1&&(c.strokeStyle="#7c8494",c.lineWidth=8*r,c.lineJoin="round",c.beginPath(),s.forEach((v,P)=>{const x=y+v.x*d,T=m+v.offset*p;P===0?c.moveTo(x,T):c.lineTo(x,T)}),c.stroke()),s.forEach((v,P)=>{if(!v.defects.length)return;const x=y+v.x*d,T=m+v.offset*p;c.fillStyle=ee[v.defects[0]],c.beginPath(),c.arc(x,T,(P===n?7:4.5)*r,0,Math.PI*2),c.fill(),P===n&&(c.strokeStyle="#fff",c.lineWidth=1.5*r,c.beginPath(),c.arc(x,T,9*r,0,Math.PI*2),c.stroke())}),c.fillStyle="#8b96a6",c.font=`${10*r}px sans-serif`,c.textAlign="center";for(let v=0;v<=o;v+=50)c.fillText(`${v}`,y+v*d,S*.15-6*r)}function a(r){const b=t.querySelector("#i-xsection"),S=Math.min(window.devicePixelRatio||1,2),c=b.clientWidth*S,y=b.clientHeight*S;b.width!==c&&(b.width=c,b.height=y);const d=b.getContext("2d");d.clearRect(0,0,c,y);const m=s[r];if(!m)return;const p=e.thickness,v=y*.52/p,P=y*.28,x=c/2;d.fillStyle="#3a4150",d.fillRect(c*.06,P,c*.88,p*v);const T=m.width/2*v*.6,I=Math.min(m.depth,p*1.02)*v;if(d.fillStyle=m.defects.includes("burn")?"#5a1010":"#b85a18",d.beginPath(),d.moveTo(x-T,P),d.bezierCurveTo(x-T,P+I*1.5,x+T,P+I*1.5,x+T,P),d.closePath(),d.fill(),d.fillStyle="#c8ccd4",d.beginPath(),d.moveTo(x-T*.9,P),d.bezierCurveTo(x-T*.9,P-m.height*v*1.5,x+T*.9,P-m.height*v*1.5,x+T*.9,P),d.closePath(),d.fill(),m.undercut>.5){d.fillStyle="#0a0c10";const h=m.undercut*v;d.beginPath(),d.arc(x-T,P,h,0,Math.PI*2),d.fill(),d.beginPath(),d.arc(x+T,P,h,0,Math.PI*2),d.fill()}d.fillStyle="#8b96a6",d.font=`${11*S}px sans-serif`,d.textAlign="left",d.fillText(`板厚 ${p}mm`,c*.06,P+p*v+14*S),d.textAlign="right",d.fillText(`熔深 ${m.depth.toFixed(1)}mm`,c*.94,P+p*v+14*S);const R=t.querySelector("#i-xinfo");R.innerHTML=`
      <div>熔宽 ${m.width.toFixed(1)}mm · 余高 ${m.height.toFixed(1)}mm · 焊速 ${m.speed.toFixed(1)}mm/s</div>
      <div>跑偏 ${Math.abs(m.offset).toFixed(1)}mm · 咬边 ${m.undercut.toFixed(2)}mm</div>
      <div style="margin-top:4px">${m.defects.length?m.defects.map(h=>`<span class="tag" style="border-color:${ee[h]};color:${ee[h]}">${te[h]}</span>`).join(" "):'<span class="tag ok">成形良好</span>'}</div>`,t.querySelector("#i-xpos").textContent=`@ x=${m.x.toFixed(0)}mm`}const g=s.map((r,b)=>({s:r,i:b})).filter(r=>r.s.defects.length),l=t.querySelector("#i-defects");l.innerHTML=g.length?g.slice(0,30).map(({s:r,i:b})=>`
      <div class="defect-item ${r.defects[0]}" data-i="${b}" style="cursor:pointer">
        x=${r.x.toFixed(0)}mm · ${r.defects.map(S=>te[S]).join("、")}
        <span class="muted">(熔深${r.depth.toFixed(1)}mm,焊速${r.speed.toFixed(1)}mm/s)</span>
      </div>`).join(""):'<div class="empty">无缺陷,焊缝成形良好!</div>';function w(r){n=r,u(),a(r)}l.querySelectorAll("[data-i]").forEach(r=>r.addEventListener("click",()=>w(Number(r.dataset.i)))),i.addEventListener("click",r=>{const b=i.getBoundingClientRect(),S=Math.min(window.devicePixelRatio||1,2),c=24*S,y=(b.width*S-2*c)/o,d=((r.clientX-b.left)*S-c)/y;let m=-1,p=12;s.forEach((v,P)=>{if(!v.defects.length)return;const x=Math.abs(v.x-d);x<p&&(p=x,m=P)}),m>=0&&w(m)}),w(g.length?g[0].i:Math.floor(s.length/2)),window.addEventListener("resize",u)}function Te(t){t.innerHTML='<h2>练习成绩</h2><div id="s-wrap"></div>',Se().then(e=>{const i=t.querySelector("#s-wrap");if(e.sort((n,u)=>u.date-n.date),e.length===0){i.innerHTML='<div class="panel empty">还没有练习记录,去 <a href="#/params">参数页</a> 开始一次焊接练习吧。</div>';return}const s=Math.round(e.reduce((n,u)=>n+u.score,0)/e.length),o=Math.max(...e.map(n=>n.score));i.innerHTML=`
      <div class="panel hud">
        <div class="stat"><div class="v">${e.length}</div><div class="k">练习次数</div></div>
        <div class="stat"><div class="v">${s}</div><div class="k">平均分</div></div>
        <div class="stat"><div class="v ok">${o}</div><div class="k">最高分</div></div>
        <div class="stat"><div class="v">${e.filter(n=>n.score>=60).length}</div><div class="k">合格次数</div></div>
      </div>
      <div class="panel"><table><thead><tr>
        <th>时间</th><th>学生</th><th>工件</th><th>焊条</th><th>电流/电压</th>
        <th>烧穿</th><th>咬边(mm)</th><th>未熔合(mm)</th><th>飞溅</th><th>成绩</th><th></th>
      </tr></thead><tbody>
      ${e.map(n=>`
        <tr data-id="${n.id}" style="cursor:pointer" title="点击查看焊缝检查">
          <td>${new Date(n.date).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})}</td>
          <td>${n.student}</td>
          <td>${n.workpieceName}</td>
          <td>${n.electrodeModel} φ${n.diameter}</td>
          <td>${n.current}A / ${n.voltage}V</td>
          <td>${n.burnCount?`<span class="tag bad">${n.burnCount}</span>`:"0"}</td>
          <td>${n.undercutLen.toFixed(0)}</td>
          <td>${n.coldlapLen.toFixed(0)}</td>
          <td>${n.spatterCount}</td>
          <td><b class="${n.score>=80?"v ok":n.score>=60?"v warn":"v bad"}">${n.score}</b> <span class="muted">${n.grade}</span></td>
          <td><button class="danger" data-del="${n.id}">删除</button></td>
        </tr>`).join("")}
      </tbody></table>
      <div class="hint">点击某行可查看该次焊接的焊缝检查详情。</div></div>`,i.querySelectorAll("[data-del]").forEach(n=>n.addEventListener("click",async u=>{u.stopPropagation(),await re("records",Number(n.dataset.del)),Te(t)})),i.querySelectorAll("tr[data-id]").forEach(n=>n.addEventListener("click",()=>{const u=Number(n.dataset.id),a=e.find(g=>g.id===u);a&&(q.lastRecord=a,location.hash="#/inspect")}))})}const we={electrodes:Ue,workpieces:We,params:Ye,weld:lt,inspect:dt,scores:Te};let J=null;function Me(){const t=location.hash.replace(/^#\/?/,"")||"params",e=we[t]?t:"params",i=document.getElementById("app");J&&(J(),J=null),i.innerHTML="";const s=we[e](i);typeof s=="function"&&(J=s),document.querySelectorAll("#nav a").forEach(o=>{o.classList.toggle("active",o.dataset.route===e)})}window.addEventListener("hashchange",Me);Me();
