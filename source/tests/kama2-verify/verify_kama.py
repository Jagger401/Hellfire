"""For each Kama2 line, load Kama2 and a copy with only that value changed; the parameter
that moves must hold Kama2's exact value in the unaltered load. Proves every line is applied."""
import re,subprocess,sys,pathlib
lines=pathlib.Path('personalities/kama2.txt').read_text().splitlines()
opts=[(i,m.group(1),int(m.group(2))) for i,l in enumerate(lines) if (m:=re.match(r'setoption name (\S+) value (-?\d+)',l))]
def dump(fname):
    out=subprocess.run(['./rodent_dump'],input=f'uci\nsetoption name PersonalityFile value {fname}\nhfdump\nquit\n',capture_output=True,text=True,timeout=30).stdout
    return {int(a):int(b) for a,b in re.findall(r'^val (\d+) (-?\d+)$',out,re.M)}
base=dump('kama2.txt');ok=0;bad=[]
for i,name,v in opts:
    alt=list(lines);alt[i]=f'setoption name {name} value {v+7}'
    pathlib.Path('personalities/alt.txt').write_text('\n'.join(alt)+'\n')
    d=dump('alt.txt');moved=[k for k in d if d[k]!=base[k]]
    if len(moved)==1 and base[moved[0]]==v and d[moved[0]]==v+7:ok+=1
    else:bad.append(f'{name}: moved {[(k,base[k],d[k]) for k in moved]} want {v}')
print(f'{len(opts)} Kama2 settings; {ok} confirmed applied with the exact value')
print('\n'.join(bad))
