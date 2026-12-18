const fs=require('fs');const {createWasiEngine}=require('../app/engine/wasi.js');
(async()=>{const pack=JSON.parse(fs.readFileSync(__dirname+'/../app/engine/personalities.json'));const files={};for(const k in pack)files[k]=new TextEncoder().encode(pack[k]);
 files['personalities/fixture.txt']=new Uint8Array(fs.readFileSync('/home/claude/src/rodent/rodent-iv/personalities/tal.txt'));
 if(process.argv[2]==='book'){files['books/rodent.bin']=new Uint8Array(fs.readFileSync(__dirname+'/../app/engine/books/rodent.bin'));files['books/guide.bin']=new Uint8Array(fs.readFileSync(__dirname+'/../app/engine/books/guide.bin'));}
 const out=[];const e=await createWasiEngine(fs.readFileSync(__dirname+'/../app/engine/rodent.wasm'),{files,onLine:l=>out.push(l)});
 for(const c of ['uci','setoption name Verbose value true','setoption name PersonalityFile value fixture.txt','setoption name Verbose value false'])e.cmd(c);
 if(process.argv[2]!=='book')e.cmd('setoption name UseBook value false');
 e.cmd('position startpos moves e2e4 e7e5 g1f3');e.cmd(process.argv[2]==='book'?'go movetime 500':'go depth 11');
 console.log(out.filter(l=>/id name|reading personality|depth 11 time|bestmove|book|bd /.test(l)).join('\n'),'| mem MB',e.memoryBytes()>>20);})();
