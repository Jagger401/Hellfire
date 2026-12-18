import csv,json,sys,statistics as st
SRC=sys.argv[1];mob=json.load(open(sys.argv[2]))
desk={r['id']:r for r in csv.DictReader(open(SRC+'/release_panel.csv'))}
agree=0;rows=[]
for kind in ('known','level'):
    m=[x for x in mob if x['kind']==kind]
    same=sum(x['move']==desk[x['id']]['move'] for x in m)
    hits_m=sum(x['move']==x.get('target') for x in m);hits_d=sum(desk[x['id']]['move']==x.get('target') for x in m)
    ms=[x['ms'] for x in m]
    print(f"{kind}: n={len(m)} same-move-as-desktop={same} mobile-hits={hits_m} desktop-hits={hits_d} mean_ms={st.mean(ms):.0f} max_ms={max(ms)}")
    agree+=same
print('total agreement',agree,'/',len(mob))
for x in mob:
    d=desk[x['id']]
    if x['move']!=d['move']:print(' diff',x['id'],'mobile',x['move'],'desktop',d['move'],'target',x.get('target'),'mobile best',x.get('best'),'cost',x.get('cost'),'| desktop best',d['best'],'cost',d['cost'])
src={'core':0,'pat':0,'scout':0,'geometry':0}
for x in mob:
    for k,v in (x.get('sources') or {}).items():
        if x['move'] in v:src[k]+=1
print('selected move present in source lists:',src,' changed-from-best:',sum(1 for x in mob if x.get('best') and x['move']!=x['best']))
