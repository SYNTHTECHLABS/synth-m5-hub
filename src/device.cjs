'use strict';
// Local client for the authenticated WebUI in bmorcelli/Launcher 3.1.0.
// No Wi-Fi discovery. Only explicitly specified private IPv4 addresses are accepted.
const http=require('node:http'),net=require('node:net'),crypto=require('node:crypto');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const ok=(v,t)=>{if(!v)throw Error(t)};
const align=n=>Math.ceil(n/65536)*65536;
function address(ip){
  ok(typeof ip==='string' && net.isIPv4(ip),'Enter only the stick\'s IPv4 address, without http or port.');
  const [a,b]=ip.split('.').map(Number);
  ok(a===10 || a===192&&b===168 || a===172&&b>=16&&b<=31,'Private IPv4 addresses only (own LAN or hotspot). On the stick, choose WUI → my Network.');
  return ip;
}
function form(fields,file){
  const bd='----SYNTH'+crypto.randomBytes(12).toString('hex'),parts=[];
  const push=s=>parts.push(Buffer.from(s));
  for(const [key,val] of Object.entries(fields))
    push('--'+bd+'\r\nContent-Disposition: form-data; name="'+key+'"\r\n\r\n'+val+'\r\n');
  if(file){
    push('--'+bd+'\r\nContent-Disposition: form-data; name="file1"; filename="'+file.name+'"\r\nContent-Type: application/octet-stream\r\n\r\n');
    parts.push(file.data);push('\r\n');
  }
  push('--'+bd+'--\r\n');
  return {type:'multipart/form-data; boundary='+bd,data:Buffer.concat(parts)};
}
function request(peer,url,post,progress){
  address(peer.ip);
  return new Promise((resolve,reject)=>{
    const headers={'Connection':'close','Accept':'*/*'};
    if(peer.cookie)headers.Cookie=peer.cookie;
    if(post){headers['Content-Length']=post.data.length;headers['Content-Type']=post.type;}
    const req=http.request({hostname:peer.ip,port:80,path:url,method:post?'POST':'GET',headers,agent:false},res=>{
      const list=[];let total=0;
      res.on('data',chunk=>{
        total+=chunk.length;
        if(total>192*1024)return res.destroy(Error('Response too long'));
        list.push(chunk);
      });
      res.on('error',()=>reject(Error('Incomplete response from the stick.')));
      res.on('end',()=>resolve({code:res.statusCode,text:Buffer.concat(list).toString('utf8').trim(),cookie:(res.headers['set-cookie']||[])[0]||''}));
    });
    const timer=setTimeout(()=>req.destroy(),progress?140000:12500);
    req.once('close',()=>clearTimeout(timer));
    req.setTimeout(progress?65000:9500,()=>req.destroy());
    req.on('error',()=>reject(Error('No complete response. Check WUI and the displayed IP on the stick.')));
    if(!progress)return req.end(post?.data);
    let at=0;
    function writeBlock(){
      if(req.destroyed)return;
      while(at<post.data.length){
        const next=Math.min(at+16384,post.data.length);
        const ready=req.write(post.data.subarray(at,next));at=next;progress(Math.floor(at*100/post.data.length));
        if(!ready){req.once('drain',writeBlock);return;}
      }
      req.end();
    }
    writeBlock();
  });
}
function good(r){
  ok(r.code!==401 && r.code!==403,'Login expired. Connect again.');
  ok(r.code===200,'M5Launcher reports HTTP '+r.code+'. Check the stick display.');
  return r.text;
}
function json(r){
  const txt=good(r);
  try{return JSON.parse(txt)}catch{throw Error('Unexpected response. Check M5Launcher 3.1.0 and WUI.')}
}
async function identify(peer){
  ok(good(await request(peer,'/ping'))==='launcher-pong','No M5Launcher web interface at this address.');
  const v=json(await request(peer,'/systeminfo'));
  ok(/^(?:Launcher\s*)?v?3\.1\.0$/i.test(v.VERSION)&&Array.isArray(v.APPS),'This version supports M5Launcher 3.1.0 only.');
  return v;
}
async function connect(ip,user,pass){
  const peer={ip:address(ip)};
  ok(typeof user==='string'&&typeof pass==='string'&&user.length>0&&user.length<=64&&pass.length>0&&pass.length<=128,'Enter the user name and password of the stick web interface.');
  await identify(peer);
  const auth=await request(peer,'/login',form({username:user,password:pass}));
  const cookie=/^(ESP32SESSION=[a-zA-Z0-9]{24});/.exec(auth.cookie);
  ok(auth.code===302&&cookie,'Login failed. Use the WUI credentials shown on the display.');
  peer.cookie=cookie[1];
  return peer;
}
function layout(table){
  const BAD='Invalid partition table. Check PMan on the stick.';
  ok(table.flashSize===8388608 && table.dirty===false && Array.isArray(table.entries) && Array.isArray(table.freeRanges),'Expected 8 MiB flash and a clean partition table.');
  const entries=[...table.entries].sort((a,b)=>a.offset-b.offset);
  const first=entries[0];
  ok(first?.offset===65536 && first.type===0 && [0,32].includes(first.subtype)&&first.running===true && first.size===0x150000,'The running Launcher image does not match the expected 3.1.0 layout for the StickS3.');
  let end=65536;
  for(const e of entries){
    ok(Number.isSafeInteger(e.offset)&&Number.isSafeInteger(e.size)&&e.size>0&&e.offset>=end&&e.offset+e.size<=table.flashSize,BAD);
    end=e.offset+e.size;
  }
  let largest=0,free=0;
  const ranges=[...table.freeRanges].sort((a,b)=>a.offset-b.offset);let prev=0;
  for(const r of ranges){
    const stop=r.offset+r.size;
    ok(Number.isSafeInteger(r.offset)&&Number.isSafeInteger(r.size)&&r.offset>=prev&&r.size>0&&stop<=table.flashSize,BAD);
    prev=stop;
    if(stop<=65536)continue;
    ok(r.offset>=65536&&!entries.some(e=>r.offset<e.offset+e.size&&e.offset<stop),BAD);
    free+=r.size;largest=Math.max(largest,Math.floor((stop-align(r.offset))/65536)*65536);
  }
  return {free,largest,layoutHash:hash(JSON.stringify(entries.map(e=>[e.type,e.subtype,e.offset,e.size,e.label]))),slots:entries.filter(e=>e.type===0&&e.subtype>=16&&e.subtype<32).length};
}
async function inspect(peer){
  const info=await identify(peer);
  const table=json(await request(peer,'/partitions'));
  const state=layout(table);
  const apps=info.APPS.map(x=>String(x.name||x.label).slice(0,40));
  ok(info.APPS.every(x=>table.entries.some(e=>e.label===x.label&&e.type===0)),'Restart the stick and reopen WUI. The app list has changed.');
  return {ip:peer.ip,version:info.VERSION,...state,apps};
}
function allowed(item,state){
  ok(item&&!item.usb,'Only the catalog app files are allowed over Wi-Fi.');
  ok(state.slots<16 && state.largest>=align(item.size),'No suitable free region. The Hub does not delete or move apps.');
  ok(!state.apps.some(n=>n.toLowerCase().replace(/\.bin$/,'')===item.id),'App already present. Select the existing app in M5Launcher.');
}
async function install(peer,item,bytes,report){
  ok(!item.usb && bytes.length===item.size && hash(bytes)===item.sha,'File check failed.');
  const size=bytes.length,name=item.id+'.bin';
  const manifest={sourceName:name,parts:[{kind:'app',label:'app',subtype:0,sourceOffset:0,copySize:size,declaredSize:size}]};
  const binary=form({},{name,data:bytes});
  ok(good(await request(peer,'/OTA',form({update:1})))==='Update','WUI rejected OTA mode.');
  ok(good(await request(peer,'/OTA',form({command:0,size,manifest:JSON.stringify(manifest)})))==='OK','WUI rejected the install plan.');
  ok(good(await request(peer,'/OTAFILE',binary,report))==='OK','No confirmation from the stick. Check PMan before trying again.');
}
module.exports={hash,ok,align,connect,inspect,allowed,install,layout,address};
