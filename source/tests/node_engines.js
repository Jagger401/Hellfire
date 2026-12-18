// Node transports for the same engine binaries the PWA ships.
const fs=require('fs'),path=require('path'),{spawn}=require('child_process');
const {createWasiEngine}=require('../app/engine/wasi.js');
const S=require('../app/js/selector.js');
const ENG=path.join(__dirname,'..','app','engine');
async function wasiTransport(file,files){
  let out=[];
  const e=await createWasiEngine(fs.readFileSync(path.join(ENG,file)),{files,onLine:l=>out.push(l)});
  return {run:async cmds=>{out=[];for(const c of cmds)e.cmd(c);return out;},mem:()=>e.memoryBytes()};
}
function sfTransport(js){
  const p=spawn(process.execPath,[js],{stdio:['pipe','pipe','inherit']});
  let buf='',lines=[],waiting=null;
  p.stdout.on('data',d=>{buf+=d;let k;while((k=buf.indexOf('\n'))>=0){const l=buf.slice(0,k).trim();buf=buf.slice(k+1);lines.push(l);if(waiting&&l.startsWith(waiting.w)){const w=waiting;waiting=null;w.res(lines);}}});
  return {run:(cmds,w)=>new Promise(res=>{lines=[];waiting=w?{w,res}:null;for(const c of cmds)p.stdin.write(c+'\n');if(!w)res([]);}),close:()=>p.kill()};
}
async function makeInferno(opts){
  opts=opts||{};
  const sfjs=opts.sf||path.join(ENG,'stockfish-17.1-lite-single-03e3232.js');
  const pack=JSON.parse(fs.readFileSync(path.join(ENG,'personalities.json')));const pers={};for(const k in pack)pers[k]=new TextEncoder().encode(pack[k]);
  const sfT=sfTransport(sfjs);
  const sf=new S.UciEngine(sfT,'sf');await sf.init();
  let pat=null,scout=null;
  if(!opts.noPat){pat=new S.UciEngine(await wasiTransport('patricia.wasm'),'pat');await pat.init();}
  if(!opts.noScout){scout=new S.UciEngine(await wasiTransport('scout.wasm',pers),'scout');await scout.init({Personality:'Amanda',UseBook:'false'});}
  const inf=new S.Inferno({sf,pat,scout});inf.close=()=>sfT.close();return inf;
}
module.exports={makeInferno,wasiTransport,sfTransport,ENG};
