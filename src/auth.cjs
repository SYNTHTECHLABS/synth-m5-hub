'use strict';
// SYNTH customisation: password protection for the Hub UI (scrypt hash in auth.json, session cookie).
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const file=path.join(require('./paths.cjs').state,'auth.json');
const sessions=new Map();let fails=[],lockUntil=0;
function load(){try{const a=JSON.parse(fs.readFileSync(file,'utf8'));return /^[a-f0-9]{32}$/.test(a.salt)&&/^[a-f0-9]{128}$/.test(a.hash)?{...a,ver:fs.statSync(file).mtimeMs}:null}catch{return null}}
function configured(){return !!load()}
function setPassword(pw){
  if(typeof pw!=='string'||pw.length<10)throw Error('Password: at least 10 characters.');
  const salt=crypto.randomBytes(16).toString('hex'),hash=crypto.scryptSync(pw,salt,64,{N:16384,r:8,p:1}).toString('hex');
  const t=file+'.'+crypto.randomBytes(4).toString('hex');fs.writeFileSync(t,JSON.stringify({salt,hash}),{mode:0o600,flag:'wx'});fs.renameSync(t,file);sessions.clear();
}
function login(pw){
  const now=Date.now();if(now<lockUntil)return {err:'Too many attempts. Please wait '+Math.ceil((lockUntil-now)/1000)+' s.',code:429};
  const a=load();if(!a)return {err:'No password set.',code:403};
  let good=false;
  if(typeof pw==='string'&&pw.length<=200){const h=crypto.scryptSync(pw,a.salt,64,{N:16384,r:8,p:1});good=crypto.timingSafeEqual(h,Buffer.from(a.hash,'hex'))}
  if(!good){fails=fails.filter(t=>now-t<600000);fails.push(now);if(fails.length>=5){lockUntil=now+120000;fails=[]}return {err:'Incorrect password.',code:401}}
  fails=[];const sid=crypto.randomBytes(32).toString('hex');sessions.set(sid,{exp:now+12*3600*1000,ver:a.ver});return {sid};
}
function cookie(req){const m=/(?:^|;\s*)m5s=([a-f0-9]{64})/.exec(req.headers.cookie||'');return m&&m[1]}
function valid(req){
  const sid=cookie(req),s=sid&&sessions.get(sid);if(!s)return false;
  const a=load();if(!a||a.ver!==s.ver||Date.now()>s.exp){sessions.delete(sid);return false}return true;
}
function logout(req){const sid=cookie(req);if(sid)sessions.delete(sid)}
const page=(body,extra='')=>Buffer.from('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SYNTH M5 Hub</title><style>body{margin:0;background:#0b0f14;color:#dbe7f3;font:16px system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}.c{background:#121923;border:1px solid #223042;border-radius:12px;padding:22px;width:min(92vw,340px)}h1{font-size:19px;margin:0 0 14px}input,button{width:100%;box-sizing:border-box;font-size:16px;padding:12px;border-radius:8px;border:1px solid #2c3d52;background:#0b0f14;color:#dbe7f3;margin:6px 0}button{background:#1d6fd6;border:0;color:#fff}p{color:#8aa0b5;font-size:14px}#e{color:#ff7a7a}code{color:#9fd}</style><div class="c">'+body+'</div>'+extra);
const loginPage=page('<h1>SYNTH M5 Hub</h1><form id="f"><input id="p" type="password" placeholder="Password" autocomplete="current-password" autofocus><button>Sign in</button></form><p id="e"></p>',
 '<script>f.onsubmit=async e=>{e.preventDefault();e.target.querySelector("button").disabled=true;try{const r=await fetch("/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({pass:p.value}),cache:"no-store"});const j=await r.json();if(r.ok)location.replace("/");else{document.getElementById("e").textContent=j.error;p.value="";e.target.querySelector("button").disabled=false}}catch{document.getElementById("e").textContent="No connection."}}</script>');
const setupPage=page('<h1>SYNTH M5 Hub</h1><p>No password has been set yet.</p><p>Enter in Termux:<br><code>m5hub passwd</code></p><p>Then reload this page.</p>');
module.exports={configured,setPassword,login,valid,logout,loginPage,setupPage};
