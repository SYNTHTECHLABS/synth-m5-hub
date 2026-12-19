'use strict';
const fs=require('node:fs'),path=require('node:path');
const P=require('./paths.cjs');
const base='http://127.0.0.1:'+P.port, key=fs.readFileSync(path.join(P.state,'local.key'),'utf8');
if(!/^[a-f0-9]{64}$/.test(key))throw Error('Restart the Hub.');
const [action,id,user]=process.argv.slice(2);
async function api(act,data={}){
  let r;
  try{r=await fetch(base+'/api/'+act,{method:'POST',headers:{'Content-Type':'application/json','X-Hub-Key':key},body:JSON.stringify(data),redirect:'error',signal:AbortSignal.timeout(['flash','nodeflash'].includes(act)?200000:55000)})}
  catch{throw Error('Local Hub not reachable. If a flash was running, check the stick first.')}
  const obj=await r.json();if(!r.ok)throw Error(obj.error||'Invalid response');return obj;
}
async function main(){
  if(action==='url'){await api('status');return console.log(base+'/#'+key)}
  if(action==='list'||action==='check'){
    const {items}=await api('catalog');
    for(const i of items)console.log([i.valid?'OK':'ERROR',i.usb?'USB':'WUI',i.id.padEnd(10),i.version.padEnd(8),String(i.size).padStart(7),i.name].join('  '));
    const n=require('./nodes.cjs');
    for(const k of ['C','D']){
      const image=n.pkg(k);
      console.log('OK  USB / Wi-Fi  '+(k==='C'?'C126-CAM':'C126    ')+'  2.0.0  '+image.length+'  ATOM · set up via m5hub open');
    }
    if(items.some(i=>!i.valid))process.exitCode=1;return;
  }
  if(action==='devices'||action==='update'){
    const f=await api('fleet');console.log('Device port 37856 · '+f.listen);
    console.log('K150  '+f.stick.name+' · '+(f.state?.ip||'WUI disconnected'));
    for(const n of f.nodes)console.log(n.id+'  '+n.model+'  '+n.name+'  '+n.phase+'  '+n.ip+'  '+n.version);
    if(action==='devices')return;
    const d=f.nodes.find(n=>n.id===id);if(!d)throw Error('Unknown ID.');
    const plan=await api('nodeplan',{id});
    console.log(d.name+' · '+d.ip+' · '+d.version+' → '+plan.version+' · SHA-256 '+plan.sha);
    if(!process.stdin.isTTY)throw Error('Interactive terminal required.');
    const rl=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});
    const confirm=await rl.question('Install firmware and restart? Enter model '+d.model+'  ');rl.close();
    if(confirm!==d.model)return console.log('Cancelled.');
    return console.log((await api('nodeflash',{id,confirm,session:plan.session})).message);
  }
  if(action==='connect'){
    const pass=fs.readFileSync(0,'utf8');
    const r=await api(action,{ip:id,user,pass});console.log(r.message);
    return console.log(r.state.ip+' · '+r.state.version+' · '+r.state.largest+' bytes contiguous for apps');
  }
  if(action==='flash'){
    const plan=await api('prepare',{id});
    console.log('Target '+plan.ip+' · '+plan.name+' · '+plan.size+' bytes\nSHA-256 '+plan.sha);
    if(!process.stdin.isTTY)throw Error('Use an interactive terminal to confirm.');
    const rl=require('node:readline/promises').createInterface({input:process.stdin,output:process.stdout});
    const confirm=await rl.question('Check your own StickS3 on its display. Write the new app and set it as boot target? Enter K150, or press Enter to cancel  ');rl.close();
    if(confirm!=='K150')return console.log('Cancelled. Nothing uploaded.');
    console.log('Transferring … Keep the stick powered on with WUI open.');
    return console.log((await api('flash',{code:plan.code,id,confirm})).message);
  }
  if(action==='status'||action==='ping'){
    const s=await api('status');
    if(action==='ping')return;
    console.log(s.state?s.state.ip+' · '+s.state.version+' · '+s.state.largest+' bytes for apps · '+s.state.apps.join(', '):'Hub running · No stick paired');
    console.log(s.stage.text);return;
  }
  console.log((await api(action)).message);
}
main().catch(e=>{console.error(e.message);process.exitCode=1});
