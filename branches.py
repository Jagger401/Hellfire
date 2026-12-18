"""Follow possible sacrifices several moves ahead across two credible defenses."""
from fire import c,material,features,VAL
def path(b,pv):
    a=b.copy(stack=False)
    side=a.turn
    balances=[material(a,side)]
    evidence=[]
    contacts=[]
    for j,m in enumerate(pv[:11]):
        if j%2 and a.is_capture(m) and a.peek().to_square==m.to_square:
            p=a.piece_type_at(m.to_square)
            # Are we losing a piece for less, rather than swapping it?
            if p in [c.KNIGHT,c.BISHOP,c.ROOK,c.QUEEN]:
                contacts.append((j,VAL[p]))
        a.push(m)
        balances.append(material(a,side))
        if j%2:
            ours=features(a,side);theirs=features(a,not side)
            evidence.append(ours['pressure']-.72*theirs['pressure'] if ours['men']>=2 else 0.)
    qualified=[]
    for j,val in contacts:
        if j+2>=len(balances):continue
        if balances[j+2]>=min(balances[j-1],balances[max(0,j-3)]):continue
        after=evidence[j//2:j//2+3]
        if len(after)<2 or min(after[:2])<7:continue
        qualified.append((val,j,sum(after)/len(after)))
    persistent=sum(min(24,max(0,x-6)) for x in evidence)/max(2,len(evidence))
    credit=max((min(85,q*(1+v*.44))/(1+.10*(j-1)) for v,j,q in qualified),default=0)
    return round(persistent,2),round(credit,2),len(qualified)

def join(b,m,replies,scores):
    # Keep only near-best defenses. Distrust attack that collapses on one route.
    paths=[path(b,[m]+r['pv']) for r,v in zip(replies,scores) if v<=min(scores)+80]
    p=min(x[0] for x in paths)
    q=sum(x[1] for x in paths)/len(paths)
    return dict(routes=paths,robust=round(4*p+(q if p>=3 else 0),2))
