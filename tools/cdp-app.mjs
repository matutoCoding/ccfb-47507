const BASE='http://127.0.0.1:9444';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const get=async(p,m='GET')=>(await(await fetch(BASE+p,{method:m})).json());
const page=await get('/json/new?about:blank','PUT');
const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
let id=0;const pend=new Map();const logs=[];
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);
  if(m.id&&pend.has(m.id)){const{resolve,reject}=pend.get(m.id);pend.delete(m.id);m.error?reject(new Error(JSON.stringify(m.error))):resolve(m.result);}
  if(m.method==='Runtime.consoleAPICalled')logs.push(m.params.args.map(a=>a.value??'').join(' '));
  if(m.method==='Runtime.exceptionThrown')logs.push('EXC '+(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text));};
const send=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pend.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));});
const ev=async(expr)=>{const r=await send('Runtime.evaluate',{expression:expr,returnByValue:true,awaitPromise:true});return r.result?.value;};
await send('Runtime.enable');await send('Page.enable');
await send('Page.navigate',{url:'http://127.0.0.1:5200/'});
await sleep(1500);
const routes=['electrodes','workpieces','params','grades','inspect'];
const out={};
for(const r of routes){
  await ev(`location.hash='#${r}'`);
  await sleep(700);
  out[r]=await ev(`JSON.stringify({h1:document.querySelector('h1')?.textContent, rows:document.querySelectorAll('tbody tr').length, cards:document.querySelectorAll('.card').length, empty:!!document.querySelector('.empty')})`);
}
// IndexedDB 数据校验
const dbCounts=await ev(`(async()=>{const dbs=await indexedDB.databases?.()||[];return JSON.stringify(dbs);})()`);
console.log('pages:',JSON.stringify(out,null,1));
console.log('indexedDB:',dbCounts);
console.log('errors:',logs.filter(l=>l.startsWith('EXC')||l.includes('error')).slice(0,5).join(' | ')||'none');
ws.close();
