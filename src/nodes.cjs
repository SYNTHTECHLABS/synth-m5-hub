'use strict';
// Fold is the hotspot gateway. Only authenticated, pre-paired nodes can use this listener.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),tls=require('node:tls');
const {ok,hash}=require('./device.cjs'),{image}=require('./files.cjs');
const P=require('./paths.cjs'),dir=P.state,db=path.join(dir,'devices.json'),downloads=P.downloads;
const pins=require('./nodehash.cjs');
const names={C:'C126-CAM',D:'C126'},version='2.0.0',online=new Map(),history=new Map();
const rand=n=>crypto.randomBytes(n).toString('hex');
let data=fs.existsSync(db)?JSON.parse(fs.readFileSync(db,'utf8')):{nodes:[],stick:{name:'StickS3',ip:''}};
ok(Array.isArray(data.nodes)&&data.nodes.every(d=>/^[a-f0-9]{16}$/.test(d.id)&&/^[a-f0-9]{64}$/.test(d.psk)&&['C','D'].includes(d.kind)),'Check the device file.');
let listen='Starting',server;
const dlog=m=>{try{fs.appendFileSync(path.join(dir,'nodes-debug.log'),new Date().toISOString()+' '+m+'\n',{mode:0o600})}catch{}};
function save(){
  const temp=db+'.'+rand(4);
  fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});fs.renameSync(temp,db);
}
const item=id=>data.nodes.find(d=>d.id===id);
const file=d=>'SYNTH-'+names[d.kind]+'-'+d.id.slice(0,6)+'.bin';
function pkg(kind){
  ok(['C','D'].includes(kind),'Check the device type.');
  const b=fs.readFileSync(path.join(P.root,'nodes',kind+'.image'));
  ok(hash(b)===pins[kind]&&b.length<0x310000&&b.readUInt16LE(0x8000)===0x50aa&&b.readUInt32LE(0x8004)===0x9000,'System file damaged.');
  ok(image(b,0x10000,b.length)===b.length,'Unexpected app format.');image(b,0,0x8000);
  return b;
}
let customApp=null;
function setCustom(c){customApp=c}
function custApp(){ok(customApp&&Date.now()-customApp.time<600000,'No custom file prepared, or it has expired. Select the file again.');return customApp}
function make(d){
  const b=pkg(d.kind);
  const rec=Buffer.from('SYNTHM52'+d.kind+d.id+'\0'+d.psk+'\0'+d.ap+'\0','ascii');
  ok(rec.length===108&&b.subarray(0x9000,0xe000).every(v=>v===255),'Unexpected personalisation region.');
  rec.copy(b,0x9000);return b;
}
function exportImage(d){
  ok(fs.existsSync(downloads),'Downloads folder missing. Run termux-setup-storage in Termux.');
  const f=path.join(downloads,file(d)),b=make(d);
  if(!fs.existsSync(f))fs.writeFileSync(f,b,{flag:'wx',mode:0o600});
  ok(fs.statSync(f).size===b.length&&fs.readFileSync(f).equals(b),'A file with the same name in Downloads differs. Back it up separately and rename it.');
  return {file:file(d),size:b.length,sha:hash(b)};
}
function newItem(kind,name){
  ok(['C','D'].includes(kind)&&data.nodes.length<20,'Check device type or count.');
  let id=rand(8);while(data.nodes.some(d=>d.id.startsWith(id.slice(0,6))))id=rand(8);
  const d={id,name:validName(name),kind,psk:rand(32),ap:rand(8),width:320,fps:6,quality:65,rotation:0,mirror:false,created:Date.now()};
  data.nodes.push(d);save();return d;
}
function validName(n){ok(typeof n==='string'&&n.trim().length>0&&n.trim().length<=36&&!/[\x00-\x1f]/.test(n),'Enter a name of 1 to 36 characters.');return n.trim();}
function remember(ip){data.stick.ip=ip;save();}
function info(){
  return {listen,version,stick:data.stick,nodes:data.nodes.map(d=>{
    const s=online.get(d.id),h=history.get(d.id)||{};
    return {id:d.id,name:d.name,kind:d.kind,model:names[d.kind],file:file(d),width:d.width,quality:d.quality,fps:d.fps,rotation:d.rotation,mirror:d.mirror,
      phase:s?.phase||'OFF',version:s?.version||'',ip:s?.ip||'',seen:s?.seen||h.seen||0,rssi:s?.rssi,up:s?.up,err:s?.err||'',last:h.last||'',
      streaming:!!s&&s.live>Date.now(),frameAge:s?.frameTime?Date.now()-s.frameTime:null,update:s?.updating||false,complete:!!d.paired};
  })};
}
function action(a,x){
  if(a==='newnode')return {id:newItem(x.kind,x.name).id};
  if(a==='rename'&&x.id==='stick'){data.stick.name=validName(x.name);save();return {};}
  const d=item(x.id);ok(d,'Unknown device.');
  const s=online.get(d.id);
  if(a==='rename'){d.name=validName(x.name);save();return {};}
  if(a==='delete'){
    ok(!s&&x.confirm===d.id.slice(-6),'Disconnect the device first and enter the last six characters of the ID.');
    data.nodes=data.nodes.filter(q=>q!==d);save();history.delete(d.id);return {};
  }
  if(a==='pairing')return {ap:'SYNTH-'+d.kind+'-'+d.id.slice(0,6),pass:d.ap};
  if(a==='nodeusb'){
    ok(x.confirm===names[d.kind]&&!s,'Check the model on the case. USB export only while the device is disconnected.');return exportImage(d);
  }
  if(a==='prefs'){
    ok(d.kind==='C'&&[320,640].includes(x.width)&&[2,4,6,8].includes(x.fps)&&[45,55,65,75,85].includes(x.quality)&&[0,90,180,270].includes(x.rotation),'Check the camera settings.');
    Object.assign(d,{width:x.width,fps:x.fps,quality:x.quality,rotation:x.rotation,mirror:!!x.mirror});save();
    if(s){s.err='';s.cool=0;s.frame=null;}return {};
  }
  if(a==='off'){if(s){s.live=0;s.frame=null;}return {};}
  ok(s,'Device is offline. Check the Hub and that you are on the right Wi-Fi.');
  if(a==='network'){
    ok(s.phase==='PAIR'&&typeof x.ssid==='string'&&typeof x.pass==='string','Connect to the ATOM setup Wi-Fi first.');
    const ssid=Buffer.from(x.ssid),pw=Buffer.from(x.pass);
    ok(ssid.length>0&&ssid.length<=32&&pw.length>=8&&pw.length<=63&&!/[\x00\r\n]/.test(x.ssid+x.pass),'SSID 1–32 bytes, Wi-Fi password 8–63 bytes.');
    const packet=Buffer.concat([Buffer.from('NET '+ssid.length+' '+pw.length+'\n'),ssid,pw]);pw.fill(0);
    return s.queue('NET',packet);
  }
  if(a==='nodeflash'){
    ok(s.phase==='RUN'&&x.confirm===names[d.kind]&&x.session===s.session,'Check the connection or model and confirm again.');
    if(x.custom)ok(x.eigene==='OWN','Type OWN to confirm.');
    const app=x.custom?custApp().bytes:pkg(d.kind).subarray(65536);
    ok(app.length<=0x300000,'Image too large for the update region.');
    return s.queue('UPDATE',Buffer.from('UPDATE '+app.length+' '+hash(app)+'\n'),app);
  }
  if(a==='nodeplan'){
    ok(s.phase==='RUN','Connect to the hotspot.');
    if(x.custom){const c=custApp();return {session:s.session,sha:c.sha,size:c.bytes.length,version:'custom file · '+c.name,custom:true}}
    const app=pkg(d.kind).subarray(65536);return {session:s.session,sha:hash(app),size:app.length,version};
  }
  throw Error('Unknown command.');
}
async function live(x){
  const d=item(x.id),s=online.get(x.id);
  ok(d&&d.kind==='C'&&s?.phase==='RUN'&&!s.updating,'Camera not online.');
  s.live=Date.now()+3200;s.wake();
  if(!s.frame||s.seq===x.seq||Date.now()-s.frameTime>2300){
    ok(s.waiters.size<4,'Too many viewers.');
    await new Promise(resolve=>{
      const done=()=>{clearTimeout(timer);s.waiters.delete(done);resolve();};
      const timer=setTimeout(done,1500);s.waiters.add(done);
    });
  }
  return s.frame&&online.get(d.id)===s&&Date.now()-s.frameTime<=2300&&s.seq!==x.seq?{jpg:s.frame,seq:s.seq}:null;
}
const msgs={PSRAM:'PSRAM missing',INIT:'GC0308 initialisation failed',SENSOR:'Sensor is not a GC0308',CAPTURE:'No image from sensor',JPEG:'JPEG conversion failed',SAVE:'Storage error',BEGIN:'OTA partition unavailable',WRITE:'Write failed'};
function accept(sock){
  const d=item(sock.synthID);if(!d||sock.isSessionReused())return sock.destroy();
  sock.setNoDelay(true);socketIdle(10000);
  let command='HI',timer,job=null,rx=Buffer.alloc(0),frameLen=0,start=0,ended=false;
  const s={session:rand(12),waiters:new Set(),rssi:null,up:0,seen:Date.now(),ip:sock.remoteAddress,live:0,frame:null,seq:0,cool:0,frameTime:0,err:'',kill:()=>sock.destroy()};
  function socketIdle(n){sock.setTimeout(n);}
  sock.on('timeout',()=>sock.destroy());
  function notify(){for(const f of [...s.waiters])f();}
  function settle(msg,failed){
    if(!job)return;
    const j=job;job=null;
    clearTimeout(j.timer);if(j.type==='NET')j.payload.fill(0);
    if(failed)j.reject(Error(msg));else j.resolve({message:msg});
  }
  function mark(last){history.set(d.id,{seen:s.seen,last});}
  function later(ms){clearTimeout(timer);timer=setTimeout(tick,ms);}
  function tick(){
    if(command||ended||sock.destroyed)return;
    if(job){
      command=job.type;socketIdle(command==='UPDATE'?60000:13000);sock.write(job.payload);return;
    }
    const now=Date.now();
    if(s.phase==='RUN'&&d.kind==='C'&&s.live>now&&now>s.cool){
      const diff=1000/d.fps-(now-start);
      if(diff>1)return later(Math.ceil(diff));
      start=now;command='VIEW';sock.write('VIEW '+d.width+' '+d.quality+'\n');
    }else{command='PING';sock.write('PING\n');}
  }
  s.wake=()=>{if(!command)later(0);};
  s.queue=(type,payload,app)=>new Promise((resolve,reject)=>{
    if(job||ended||sock.destroyed)return reject(Error('Device is busy.'));
    if(type==='UPDATE'){s.live=0;s.frame=null;s.updating=true;}
    job={type,payload,app,resolve,reject,timer:setTimeout(()=>sock.destroy(),type==='NET'?26000:145000)};
    s.wake();
  });
  function received(){s.seen=Date.now();command='';later(job||s.live>Date.now()&&s.cool<Date.now()?0:1150);}
  function complete(msg){
    ended=true;mark(msg);online.delete(d.id);settle(msg,false);notify();sock.end();setTimeout(()=>sock.destroy(),1500).unref();
  }
  function line(l){
    const t=l.split(' ');
    if(command==='HI'){
      if(!/^HI 2 [CD] (PAIR|RUN) [0-9.]{3,15} -?\d{1,3} \d{1,10}$/.test(l)||t[2]!==d.kind)throw Error();
      const old=online.get(d.id);if(old?.updating)throw Error();
      if(old)old.kill();
      Object.assign(s,{phase:t[3],version:t[4],rssi:+t[5],up:+t[6]});
      if(s.phase==='RUN'&&!d.paired){d.paired=true;save();}
      online.set(d.id,s);mark('');command='';later(0);return;
    }
    if(!command)throw Error();
    if(t[0]==='FAIL'){
      s.err=msgs[t[1]]||'Device reports an error';s.cool=Date.now()+3700;s.frame=null;notify();
      if(command!=='VIEW'){settle(s.err,true);sock.destroy();return;}
      return received();
    }
    if(command==='VIEW'&&/^J [0-9]{1,6} -?\d{1,3} \d{1,10}$/.test(l)){
      frameLen=+t[1];if(frameLen<4||frameLen>200000)throw Error();s.rssi=+t[2];s.up=+t[3];return;
    }
    if(command==='PING'&&/^OK -?\d{1,3} \d{1,10}$/.test(l)){s.rssi=+t[1];s.up=+t[2];return received();}
    if(command==='NET'&&l==='SAVED')return complete('Wi-Fi saved. On the Fold, leave the setup network and turn on the 2.4 GHz hotspot.');
    if(command==='UPDATE'&&l==='GO'){
      command='DONE';sock.write(job.app);return;
    }
    if(command==='DONE'&&l==='DONE')return complete('Device confirmed the image. Wait for restart and reconnection.');
    throw Error();
  }
  sock.on('data',b=>{
    try{
      if(ended||rx.length+b.length>215000)throw Error();
      rx=rx.length?Buffer.concat([rx,b]):b;
      while(rx.length){
        if(frameLen){
          if(rx.length<frameLen)return;
          const jpg=rx.subarray(0,frameLen);rx=rx.subarray(frameLen);frameLen=0;
          if(jpg.readUInt16BE(0)!==0xffd8||jpg.readUInt16BE(jpg.length-2)!==0xffd9)throw Error();
          s.err='';s.frame=s.live>Date.now()?jpg:null;s.seq++;s.frameTime=Date.now();notify();received();
        }else{
          const end=rx.indexOf(10);
          if(end<0){if(rx.length>120)throw Error();return;}
          if(end>120)throw Error();
          const l=rx.subarray(0,end).toString('utf8');rx=rx.subarray(end+1);line(l);
        }
      }
    }catch{sock.destroy();}
  });
  sock.on('error',()=>sock.destroy());
  sock.on('close',()=>{
    clearTimeout(timer);if(online.get(d.id)===s){online.delete(d.id);mark(job?'Connection interrupted. Check the device status.':'');}
    ended=true;s.frame=null;notify();settle('Connection aborted. Result unclear. No automatic retry.',true);
  });
}
function start(){
  try{
    server=tls.createServer({minVersion:'TLSv1.2',maxVersion:'TLSv1.2',ciphers:'PSK-AES128-GCM-SHA256',handshakeTimeout:5500,
      secureOptions:crypto.constants.SSL_OP_NO_TICKET,pskCallback(socket,id){dlog('PSK request from '+socket.remoteAddress+' id='+String(id).slice(0,16)+' known='+!!(/^[a-f0-9]{16}$/.test(id)&&item(id)));
        if(!/^[a-f0-9]{16}$/.test(id))return null;
        const d=item(id);if(!d)return null;
        socket.synthID=id;return Buffer.from(d.psk,'hex');
      }},accept);
    server.maxConnections=36;
    server.on('connection',so=>{dlog('TCP from '+so.remoteAddress);if(!/^(?:127\.0\.0\.1$|192\.168\.|10\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(so.remoteAddress||''))so.destroy();});
    server.on('tlsClientError',e=>{dlog('TLS error '+(e&&e.message))});server.on('error',e=>{listen='Error on port 37856 · '+e.code;});
    server.listen(37856,'0.0.0.0',()=>{listen='OK';});
    setInterval(()=>{for(const s of online.values())if(s.live<Date.now())s.frame=null;},1500).unref();
  }catch{listen='TLS-PSK not available. Check Node.js LTS.';}
}
module.exports={start,info,action,live,remember,pkg,setCustom};
