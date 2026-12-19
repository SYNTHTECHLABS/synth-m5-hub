'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {ok,hash}=require('./device.cjs');
const P=require('./paths.cjs'),dir=P.backups,dl=P.downloads;
const bytes=fs.readFileSync(path.join(__dirname,'catalog.json'));
ok(hash(bytes)==='7ebac95286f61939c1e41c36476121f3765ad2c63b56a67780704a15de569c06','Catalog modified. Update the pinned hash (see CONTRIBUTING.md).');
const catalog=JSON.parse(bytes);
function image(b,start,limit){
  const fail='Invalid ESP32-S3 image at 0x'+start.toString(16);
  ok(start+24<limit&&b[start]===233&&b.readUInt16LE(start+12)===9&&b[start+1]>0&&b[start+1]<=16&&b[start+23]<=1,fail);
  let p=start+24,sum=239;
  for(let j=0;j<b[start+1];j++){
    ok(p+8<=limit,fail);const len=b.readUInt32LE(p+4); p+=8;
    ok(p+len<=limit,fail);
    for(const v of b.subarray(p,p+len))sum^=v;p+=len;
  }
  p=(p|15)+1;ok(p<=limit&&b[p-1]===sum,fail+' · checksum');
  if(b[start+23]===1){
    ok(p+32<=limit&&hash(b.subarray(start,p))===b.subarray(p,p+32).toString('hex'),fail+' · SHA-256');p+=32;
  }
  return p;
}
function binary(item){
  ok(catalog.includes(item),'Unknown catalog ID.');
  const f=path.join(P.firmware,item.file);
  ok(fs.existsSync(f)&&fs.statSync(f).size===item.size,'File size mismatch · '+item.id);
  const b=fs.readFileSync(f);ok(hash(b)===item.sha,'SHA-256 mismatch · '+item.id);
  if(item.usb){image(b,0,32768);ok(b.readUInt16LE(32768)===0x50aa,'Partition table missing.');}
  ok(image(b,item.usb?65536:0,b.length)===b.length,'Unexpected image size');
  return b;
}
function list(){
  return catalog.map(item=>{try{binary(item);return {...item,valid:true}}catch{return {...item,valid:false}}});
}
function get(id){const it=catalog.find(i=>i.id===id);ok(it,'Unknown firmware.');return it}
function usb(){
  const item=get('launcher'),file=path.join(dl,path.basename(item.file)),buf=binary(item);
  ok(fs.existsSync(dl),'Downloads folder missing. Run termux-setup-storage in Termux.');
  if(!fs.existsSync(file))fs.writeFileSync(file,buf,{flag:'wx',mode:0o600});
  ok(fs.statSync(file).size===buf.length && hash(fs.readFileSync(file))===item.sha,'A different file with the same name exists in Downloads. Rename it first.');
  return 'Launcher image in Downloads (matches catalog SHA-256) · '+path.basename(file)+' · No device was written.';
}
function readlocal(name,n){
  const f=path.join(dl,name);ok(fs.existsSync(f)&&fs.statSync(f).size===n,name+' is missing from Downloads or has the wrong length. Expected '+n+' bytes.');
  const b=fs.readFileSync(f);ok(b.length===n,'File changed while reading.');return b;
}
function backup(mode='M5'){
  const names={M5:'StickS3',CAM:'AtomS3R-CAM',DISPLAY:'AtomS3R-Display'};
  ok(['M5','CAM','DISPLAY'].includes(mode),'Unknown backup type.');
  const a=readlocal(mode+'-A.bin',4194304),z=readlocal(mode+'-B.bin',4194304);
  ok(!a.equals(z),'A and B are identical. Check the offset of B.');
  const b=Buffer.concat([a,z]);image(b,0,32768);
  let n=0,md=false,end=0x9000;
  for(let p=32768;p<0x8c00;p+=32){
    const tag=b.readUInt16LE(p);
    if(tag===0xebeb){
      md=crypto.createHash('md5').update(b.subarray(32768,p)).digest().equals(b.subarray(p+16,p+32));break;
    }
    ok(tag===0x50aa,'Unknown partition table.');
    const off=b.readUInt32LE(p+4),size=b.readUInt32LE(p+8);
    ok(size&&off>=end&&off+size<=b.length,'Unexpected partition layout.');end=off+size;
    if(b[p+2]===0){
      if(b[off]===255&&b.subarray(off,end).every(v=>v===255))continue;
      image(b,off,end);n++;
    }
  }
  ok(n&&md,'App or partition table checksum missing.');
  const digest=hash(b),dest=path.join(dir,names[mode]+'-'+digest.slice(0,16)+'.bin');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  if(!fs.existsSync(dest))fs.writeFileSync(dest,b,{flag:'wx',mode:0o600});
  ok(fs.readFileSync(dest).equals(b),'Copy does not match. Keep the originals.');
  if(!fs.existsSync(dest+'.sha256'))fs.writeFileSync(dest+'.sha256',digest+'  '+path.basename(dest)+'\n',{flag:'wx',mode:0o600});
  return '8 MiB backed up · header, app and table checked.\n'+dest+'\nSHA-256 '+digest;
}
module.exports={get,list,binary,backup,usb,image};
