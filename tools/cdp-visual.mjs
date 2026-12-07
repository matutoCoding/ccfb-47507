const BASE = 'http://127.0.0.1:9444';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (p, m='GET') => (await (await fetch(BASE+p,{method:m})).json());
const page = await get('/json/new?about:blank','PUT');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
let id=0; const pend=new Map(); const logs=[];
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);
  if(m.id&&pend.has(m.id)){const{resolve,reject}=pend.get(m.id);pend.delete(m.id);m.error?reject(new Error(JSON.stringify(m.error))):resolve(m.result);}
  if(m.method==='Runtime.consoleAPICalled')logs.push(m.params.args.map(a=>a.value??'').join(' '));
  if(m.method==='Runtime.exceptionThrown')logs.push('EXC '+(m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text));};
const send=(method,params={})=>new Promise((resolve,reject)=>{const i=++id;pend.set(i,{resolve,reject});ws.send(JSON.stringify({id:i,method,params}));});
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate',{url:process.env.VISUAL_URL ?? 'http://127.0.0.1:5200/visual.html'});
const deadline=Date.now()+20000; let r=null;
while(Date.now()<deadline){await sleep(400);
  const x=await send('Runtime.evaluate',{expression:'JSON.stringify(window.__smokeResult||null)',returnByValue:true});
  r=JSON.parse(x.result.value); if(r?.done||r?.error)break;}
await sleep(300);
const clipEval = await send('Runtime.evaluate',{expression:'JSON.stringify(window.__clip||{x:0,y:0,width:1000,height:560})',returnByValue:true});
const clip = JSON.parse(clipEval.result.value);
const shot=await send('Page.captureScreenshot',{format:'png',clip:{x:clip.x,y:clip.y,width:clip.width,height:clip.height,scale:1}});
const fs=await import('node:fs');
fs.writeFileSync(process.env.VISUAL_SHOT,Buffer.from(shot.data,'base64'));
console.log(logs.join('\n')); console.log('result',JSON.stringify(r));
ws.close(); if(!r?.done)process.exit(2);
