'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const P=require('./paths.cjs'),fw=require('./files.cjs'),w=require('./device.cjs'),{ok,hash}=w;
process.umask(0o077);
const auth=require('./auth.cjs'),nodes=require('./nodes.cjs'),stick=fs.readFileSync(path.join(__dirname,'stick.html'));
const token=crypto.randomBytes(32).toString('hex'),host='127.0.0.1:'+P.port,origin='http://'+host,hosts=['127.0.0.1:'+P.port,'localhost:'+P.port];
const html=fs.readFileSync(path.join(__dirname,'index.html')),stateDir=P.state;
const keyFile=path.join(stateDir,'local.key');
const inject=b=>Buffer.from(b.toString('utf8').replace("const key=location.hash.slice(1)||sessionStorage.getItem('stick.key')||'';","const key='"+token+"';").replace("key=location.hash.slice(1)||sessionStorage.getItem(keyName)||'';","key='"+token+"';"));
const customPage=fs.readFileSync(path.join(__dirname,'custom.html'));
const NAV='<div style="position:fixed;right:10px;bottom:10px;z-index:9;display:flex;gap:8px;font:13px system-ui"><a href="/custom" style="background:#1d6fd6;color:#fff;padding:9px 12px;border-radius:20px;text-decoration:none">Custom firmware</a><a href="http://127.0.0.1:37860/" target="_blank" style="background:#2a3644;color:#dbe7f3;padding:9px 12px;border-radius:20px;text-decoration:none">USB flasher</a></div>';
const htmlKey=Buffer.from(inject(html).toString('utf8').replace('<main>',NAV+'<main>')),stickKey=Buffer.from(inject(stick).toString('utf8').replace('<main>',NAV+'<main>')),customKey=inject(customPage);
const nonce=()=>crypto.randomBytes(20).toString('hex');
// --- SYNTH: saved WUI credentials (0600, only for auto-connect) and custom firmware (memory only) ---
const credFile=path.join(stateDir,'stick-cred.json');
const loadCred=()=>{try{const c=JSON.parse(fs.readFileSync(credFile,'utf8'));return typeof c.user==='string'&&typeof c.pass==='string'?c:null}catch{return null}};
const saveCred=(user,pass)=>{const f=credFile+'.'+nonce().slice(0,8);fs.writeFileSync(f,JSON.stringify({user,pass}),{mode:0o600,flag:'wx'});fs.renameSync(f,credFile)};
let custom=null; // {item,bytes,time}
const customFresh=()=>{ok(custom&&Date.now()-custom.time<600000,'No custom file prepared, or it has expired. Select the file again.');return custom};

// --- SYNTH: find the stick on the hotspot/LAN (GET /ping -> "launcher-pong") ---
async function findStick(){
  const os=require('node:os'),own=new Set(),nets=new Set();
  for(const list of Object.values(os.networkInterfaces()))for(const a of list||[])if(a.family==='IPv4'&&!a.internal){own.add(a.address);nets.add(a.address.split('.').slice(0,3).join('.'))}
  const probe=ip=>new Promise(res=>{
    const r=http.get({host:ip,port:80,path:'/ping',timeout:900,agent:false},m=>{let b='';m.on('data',d=>{if(b.length<64)b+=d});m.on('end',()=>res(b.trim()==='launcher-pong'?ip:null))});
    r.on('error',()=>res(null));r.on('timeout',()=>{r.destroy();res(null)});
  });
  const found=[];
  for(const n of nets){
    const ips=[];for(let i=1;i<255;i++){const ip=n+'.'+i;if(!own.has(ip))ips.push(ip)}
    for(let i=0;i<ips.length;i+=64)found.push(...(await Promise.all(ips.slice(i,i+64).map(probe))).filter(Boolean));
  }
  return found;
}
const DEFAULT_CRED={user:'admin',pass:'launcher'};
let state=null,peer=null,expires=0,active=false,ticket=null;
let stage={text:'Ready',level:'idle',percent:0},restartNeeded=null;
function reset(){state=null;peer=null;expires=0;ticket=null}
function expire(){if(!active&&state&&Date.now()>expires)reset()}
setInterval(expire,15000).unref();
function snapshot(){expire();return {state,active,stage}}
function note(text,level='idle',percent=0){stage={text,level,percent};return text}
function clean(e){
  if(e?.code && /^E/.test(e.code))return 'Local file error ('+e.code+'). Check access and storage.';
  return String(e.message||'Error').slice(0,300);
}
async function run(action,data){
  if(action==='status')return snapshot();
  if(action==='fleet')return {...nodes.info(),...snapshot()};
  if(action==='catalog')return {items:fw.list()};
  ok(!active,'An operation is already running.');
  if(action==='stop'){
    active=true;
    setTimeout(()=>{server.close();process.exit(0)},250);return {message:'Hub stopped.'};
  }
  active=true;let sending=false;
  try{
    if(['newnode','rename','delete','nodeusb','prefs','network','nodeplan','nodeflash','off','pairing'].includes(action))return await nodes.action(action,data);
    if(action==='disconnect'){reset();return {message:note('Connection closed locally.')}}
    if(action==='cambackup'||action==='displaybackup')return {message:fw.backup(action==='cambackup'?'CAM':'DISPLAY')};
    if(action==='usb'||action==='backup')return {message:note(fw[action](),'ok')};
    if(action==='credinfo')return {saved:!!loadCred(),ip:nodes.info().stick.ip||''};
    if(action==='forgetcred'){try{fs.unlinkSync(credFile)}catch{};return {message:'Saved credentials deleted.'}}
    if(action==='findstick'){
      const f=await findStick();
      if(!f.length)return {found:false,message:note('No stick found. Is the hotspot on? Is the stick connected to Wi-Fi in the Launcher?','err')};
      nodes.remember(f[0]);return {found:true,ip:f[0],all:f,message:note('Stick found: '+f[0],'ok')};
    }
    if(action==='autoconnect'){
      if(state&&peer&&Date.now()<expires){
        try{const now=await w.inspect(peer);state=now;expires=Date.now()+900000;return {connected:true,state}}catch{reset()}
      }
      const c=loadCred()||DEFAULT_CRED;
      reset();
      let ip=nodes.info().stick.ip,tried=null,lastErr='';
      for(let round=0;round<2;round++){
        if(ip&&ip!==tried){
          tried=ip;
          try{
            const p=await w.connect(ip,c.user,c.pass),now=await w.inspect(p);
            if(restartNeeded?.ip===p.ip&&now.layoutHash===restartNeeded.layoutHash)return {connected:false,ip,reason:'Restart the stick and reopen WUI.'};
            nodes.remember(p.ip);if(!loadCred())saveCred(c.user,c.pass);
            state=now;peer=p;expires=Date.now()+900000;return {connected:true,ip:p.ip,state};
          }catch(e){lastErr=clean(e)}
        }
        if(round===0){const f=await findStick();ip=f[0]||null;if(!ip)break}
      }
      return {connected:false,ip:tried,reason:tried?lastErr:'Stick not found. Is the hotspot on and the stick on Wi-Fi?'};
    }
    if(action==='connect'){
      reset();note('Checking stick and Launcher …','busy');
      const p=await w.connect(data.ip,data.user,data.pass);
      const now=await w.inspect(p);
      if(restartNeeded?.ip===p.ip)ok(now.layoutHash!==restartNeeded.layoutHash,'Restart the stick and open the WUI again. The partition table is still unchanged.');
      nodes.remember(p.ip);state=now;peer=p;expires=Date.now()+900000;
      if(data.remember===true&&typeof data.user==='string'&&typeof data.pass==='string')saveCred(data.user,data.pass);
      return {message:note('Launcher connected · 8 MiB · check the model on the device','ok'),state};
    }
    ok(state&&peer&&Date.now()<expires,'Connect WUI first.');
    if(action==='prepare'){
      ticket=null;
      let item;
      if(data.custom){item=customFresh().item;w.allowed(item,state)}else{item=fw.get(data.id);w.allowed(item,state);fw.binary(item)}
      ticket={code:nonce(),id:item.id,time:Date.now(),layout:state.layoutHash,ip:peer.ip,custom:!!data.custom};
      return {code:ticket.code,id:item.id,name:item.name,ip:peer.ip,size:item.size,sha:item.sha};
    }
    ok(action==='flash','Unknown operation.');
    const plan=ticket;ticket=null;
    ok(plan&&data.code===plan.code&&data.id===plan.id&&data.confirm==='K150'&&Date.now()-plan.time<90000&&plan.ip===peer.ip,'Confirmation invalid or expired. Select the operation again.');
    let item,buf;
    if(plan.custom){const c=customFresh();item=c.item;buf=c.bytes;ok(item.id===plan.id&&hash(buf)===item.sha,'Custom file changed. Prepare it again.')}
    else{item=fw.get(plan.id);buf=fw.binary(item)}
    note('Re-checking free space …','busy');
    const fresh=await w.inspect(peer);
    ok(plan.layout===fresh.layoutHash,'Partition table changed. Reconnect.');
    w.allowed(item,fresh);
    sending=true;
    note('Preparing installation …','busy',2);
    await w.install(peer,item,buf,n=>note(n===100?'Waiting for the stick to confirm …':'Upload · '+n+' %','busy',Math.max(3,Math.min(98,n))));
    restartNeeded={ip:peer.ip,layoutHash:plan.layout}; reset();
    return {message:note('M5Launcher confirmed '+item.name+'. Restart the stick and check the app.','ok',100)};
  }catch(e){
    let msg=clean(e);
    if(sending){reset();msg+=' Status unclear. No automatic retry. Check the display and PMan.'}
    note(msg,'err');throw Error(msg);
  }finally{active=false}
}
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src data: blob: http://192.168.4.1/api/v1/stream; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const reply=(n,v)=>{res.writeHead(n,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(v))};
  const h=req.headers;
  // SYNTH customisation (14 Dec): no key needed in the link (the page receives it automatically). Host and origin checks remain.
  const sfs=h['sec-fetch-site'],navOk=req.method==='GET'?[undefined,'none','same-origin','same-site'].includes(sfs):[undefined,'none','same-origin'].includes(sfs);
  if(!hosts.includes(h.host)||h.origin&&!hosts.some(x=>h.origin==='http://'+x)||!navOk)return reply(403,{error:'Access blocked.'});
  if(req.method==='GET'&&['/','/stick','/custom'].includes(req.url)){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
    if(!auth.configured())return res.end(auth.setupPage);
    return res.end(!auth.valid(req)?auth.loginPage:(req.url==='/'?htmlKey:req.url==='/custom'?customKey:stickKey));
  }
  if(req.method==='POST'&&/^\/upload\/(stick|node)$/.test(req.url)){
    if(h['content-type']!=='application/octet-stream'||h['x-hub-key']!==token)return reply(403,{error:'Access blocked.'});
    if(!(auth.valid(req)||!(h.origin||h['sec-fetch-site'])))return reply(401,{error:'Login required. Reload the page.'});
    const kind=req.url.slice(8),max=kind==='stick'?0x400000:0x300000;
    try{
      ok(!active,'An operation is already running.');
      const parts=[];let total=0;
      for await(const ch of req){total+=ch.length;ok(total<=max,'File too large (max. '+(max>>20)+' MiB).');parts.push(ch)}
      const b=Buffer.concat(parts);ok(b.length>=4096,'File too small for an ESP32-S3 image.');
      ok(fw.image(b,0,b.length)===b.length,'The file is not a plain app image (bootloader/full-flash images are not allowed).');
      let nm='custom-app.bin';try{nm=decodeURIComponent(String(h['x-name']||nm))}catch{}
      nm=nm.replace(/[\x00-\x1f<>"'`\\/]/g,'').slice(0,60)||'custom-app.bin';
      const id=nm.toLowerCase().replace(/\.bin$/,'').replace(/[^a-z0-9_-]/g,'-').replace(/^-+|-+$/g,'').slice(0,24)||'custom-app',sha=hash(b);
      if(kind==='stick')custom={item:{id,name:nm,size:b.length,sha,usb:false,custom:true},bytes:b,time:Date.now()};
      else nodes.setCustom({bytes:b,sha,name:nm,time:Date.now()});
      return reply(200,{ok:true,kind,id,name:nm,size:b.length,sha});
    }catch(e){return reply(400,{error:clean(e)})}
  }
  if(req.method==='POST'&&['/login','/logout'].includes(req.url)){
    if(h['content-type']!=='application/json')return reply(403,{error:'Access blocked.'});
    if(req.url==='/logout'){auth.logout(req);res.writeHead(200,{'Content-Type':'application/json','Set-Cookie':'m5s=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'});return res.end('{"ok":true}')}
    let lb='';req.setEncoding('utf8');
    for await(const part of req){lb+=part;if(lb.length>1024)return reply(400,{error:'Input too long.'})}
    let ld;try{ld=JSON.parse(lb)}catch{return reply(400,{error:'Invalid input.'})}
    const lr=auth.login(ld&&ld.pass);if(lr.err)return reply(lr.code,{error:lr.err});
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Set-Cookie':'m5s='+lr.sid+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200'});return res.end('{"ok":true}');
  }
  if(req.method!=='POST'||!/^\/api\/[a-z]+$/.test(req.url)||h['x-hub-key']!==token||h['content-type']!=='application/json')return reply(403,{error:'Session expired. Run m5hub open in Termux.'});
  if(!(auth.valid(req)||!(h.origin||h['sec-fetch-site'])))return reply(401,{error:'Login required. Reload the page.'});
  try{
    let b='';req.setEncoding('utf8');
    for await(const part of req){b+=part.length>4096?'':part;ok(part.length<=4096&&b.length<4096,'Input too long.')}
    let data;try{data=JSON.parse(b)}catch{throw Error('Invalid input.')}
    ok(data&&typeof data==='object'&&!Array.isArray(data),'Invalid input.');
    if(req.url==='/api/frame'){
      const f=await nodes.live(data);
      if(!f){res.writeHead(204);return res.end();}
      res.writeHead(200,{'Content-Type':'image/jpeg','X-Sequence':String(f.seq),'Content-Length':f.jpg.length});return res.end(f.jpg);
    }
    reply(200,await run(req.url.slice(5),data));
  }catch(e){reply(400,{error:clean(e)})}
});
server.headersTimeout=8000;server.requestTimeout=12000;server.maxConnections=16;
server.on('error',e=>{console.error('Hub could not start. '+e.code);process.exit(1)});
server.listen(P.port,'127.0.0.1',()=>{nodes.start();fs.writeFileSync(keyFile,token,{mode:0o600});console.log('Hub ready locally.')});
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{if(!active)process.exit(0)});
