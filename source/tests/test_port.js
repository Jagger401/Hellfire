// Compare the JS port with values produced by the original Python selector.
const fs=require('fs');
const C=require('../app/js/chess.js'),S=require('../app/js/selector.js');
const {Board,uci,parseUci}=C;
const cases=JSON.parse(fs.readFileSync(__dirname+'/vectors.json'));
let checks=0,fails=0;const shown={};
function eq(a,b){return JSON.stringify(a)===JSON.stringify(b);}
function chk(name,got,want,ctx){checks++;if(!eq(got,want)){fails++;shown[name]=(shown[name]||0)+1;if(shown[name]<=3)console.log('MISMATCH',name,ctx,'\n  got ',JSON.stringify(got),'\n  want',JSON.stringify(want));}}
const ord=o=>{const r={};for(const k of Object.keys(o).sort())r[k]=o[k];return r;};
for(const c of cases){
  const b=new Board(c.root||undefined);for(const u of c.history)b.pushUci(u);
  const ctx=c.fen;
  chk('fen',b.fen(),c.fen,ctx);
  const legal=b.legalMoves();
  chk('legal',legal.map(uci),c.legal,ctx);
  chk('captures',b.legalCaptures().map(uci),c.captures,ctx);
  chk('over',b.isGameOver(),c.over,ctx);
  chk('check',b.inCheck(),c.check,ctx);
  chk('san',legal.map(m=>b.san(m)),c.san,ctx);
  chk('features',[ord(S.features(b,0)),ord(S.features(b,1))],c.features.map(ord),ctx);
  chk('activity',[S.activity(b,0),S.activity(b,1)],c.activity,ctx);
  chk('material',S.material(b,1),c.material,ctx);
  if(!c.structure)continue;
  const s=b.turn,initial=S.structure(b,s),hist=S.recent(b,s);
  chk('structure',ord(initial),ord(c.structure),ctx);
  chk('recent',hist.map(ord),c.recent.map(ord),ctx);
  chk('discover',S.discover(b,[]).map(uci),c.discover,ctx);
  chk('discover_pool',S.discover(b,c.pool.map(parseUci)).map(uci),c.discover_pool,ctx);
  const acc={};for(const m of legal){const a=S.acceptance(b,m);if(a)acc[uci(m)]=[a[0],uci(a[1])];}
  chk('acceptance',ord(acc),ord(c.acceptance),ctx);
  for(const p of c.profiles){
    const x=S.profile(b,p.pv.map(parseUci),initial,hist);x.gap=p.out.gap;
    chk('profile',ord(x),ord(p.out),ctx+' pv '+p.pv.join(' '));
    chk('allowance',S.allowance(x),p.allow,ctx);
    chk('preference',ord(Object.fromEntries(S.MODES.map(k=>[k,S.preference(x,k)]))),ord(p.pref),ctx);
  }
  chk('fen_after',b.fen(),c.fen,ctx);
}
// frozen selector traces from the desktop experiments (test_selector.py test_frozen)
let frozen=0;
const SRC=process.argv[2];
for(const d of ['matrix','matrix5'])for(const f of fs.readdirSync(SRC+'/'+d).filter(f=>f.startsWith('Hybrid__')&&f.endsWith('.json'))){
  const r=JSON.parse(fs.readFileSync(`${SRC}/${d}/${f}`));const t=r.trace;if(!t||!t.rows)continue;
  for(const mode of S.MODES)for(const limit of S.LIMITS)for(const human of [0,1]){
    const m=S.pick(t,mode,limit,human);frozen++;
    chk('frozen_pick',m,r.policies[`${mode}-${limit}-${human}`],f+' '+mode+limit+human);
  }
}
// test_adaptive / test_no_payment_for_loss from test_selector.py
{const x={hot:3,gap:111,force:19,lasting:2,flow:4};
 chk('adaptive',[1,2,3,4,5].map(n=>S.allowance({...x,support:n})),S.LIMITS,'');
 chk('adaptive2',S.allowance({...x,support:5,lasting:0}),250,'');}
// perft
function perft(b,d){if(d===0)return 1;let n=0;for(const m of b.legalMoves()){if(d===1){n++;continue;}b._make(m);n+=perft(b,d-1);b._unmake();}return n;}
for(const [fen,d,want] of [[C.START_FEN,4,197281],['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',3,97862],['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',5,674624],['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1',4,422333],['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8',3,62379],['r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10',3,89890]])
  chk('perft',perft(new Board(fen),d),want,fen);
console.log(`${cases.length} positions, ${frozen} frozen policy picks, ${checks} checks, ${fails} mismatches`,JSON.stringify(shown));
process.exit(fails?1:0);
