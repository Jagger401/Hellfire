// Matched positions: run the mobile Hybrid on the 48-position panel the desktop release was scored on.
const fs=require('fs');const C=require('../app/js/chess.js');const {makeInferno}=require('./node_engines.js');
(async()=>{
  const SRC=process.argv[2],secs=+(process.argv[3]||5),outFile=process.argv[4],sf=process.argv[5];
  const panel=JSON.parse(fs.readFileSync(SRC+'/panel.json'));
  const inf=await makeInferno(sf?{sf}:{});const res=[];
  let game=0;
  for(const item of panel){
    const b=new C.Board();for(const u of item.history)b.pushUci(u);
    inf.reset(++game);inf.mode='Hybrid';inf.risk=250;
    const t=Date.now();let last=0;
    const m=await inf.choose(b,secs*0.86,x=>{last=x;});
    const ms=Date.now()-t;const tr=inf.trace;
    res.push({id:item.id,kind:item.kind,target:item.target,move:C.uci(m),ms,best:tr.best,anchor:tr.anchor,sources:tr.sources,
      cost:tr.rows?tr.rows[tr.best].score-tr.rows[C.uci(m)].score:null,rows:tr.rows?Object.keys(tr.rows).length:0});
    console.log(item.id,C.uci(m),ms,'ms',item.target?'target '+item.target:'',JSON.stringify(tr.sources||{}));
  }
  fs.writeFileSync(outFile,JSON.stringify(res,null,1));console.log('failures',JSON.stringify(inf.failures));inf.close();
})();
