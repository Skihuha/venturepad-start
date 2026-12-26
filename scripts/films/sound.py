# Music and effects for the films, made from scratch (no samples, nothing to license).
# python3 sound.py sim|room out.wav
import sys,wave,numpy as np
film,outf=sys.argv[1:3];SR=48000;BT=60/104;rng=np.random.default_rng(4)
MAP=dict(sim=[(0,0),(1.7,3),(5.1,9),(8.7,15),(12.35,21),(15.75,27),(17.9,31),(21.8,38)],room=[(0,0),(1.7,3),(5.2,9),(8.7,15),(12.4,21),(15.95,27),(18.75,32),(22.7,39)])[film]
at=lambda t:float(np.interp(t,[a for a,_ in MAP],[b*BT for _,b in MAP]))
DUR=MAP[-1][1]*BT;N=int(DUR*SR);mus=np.zeros((N+SR*4,2));fx=np.zeros((N+SR*4,2));verb=np.zeros((N+SR*4,2))
def put(bus,x,t,g=1,pan=0,send=0):
    i=max(0,int(t*SR));x=x*g;l,r=np.cos((pan+1)*np.pi/4)*1.414,np.sin((pan+1)*np.pi/4)*1.414;n=min(len(x),len(bus)-i);s=np.stack([x[:n]*l,x[:n]*r],1);bus[i:i+n]+=s
    if send:verb[i:i+n]+=s*send
T=lambda d:np.arange(int(d*SR))/SR
def env(t,a,d):return np.minimum(1,t/a)*np.exp(-t/d)
def band(x,lo,hi):
    F=np.fft.rfft(x);f=np.fft.rfftfreq(len(x),1/SR);F*=1/(1+(lo/np.maximum(f,1))**4)/(1+(f/hi)**4);return np.fft.irfft(F,len(x))
noise=lambda d:rng.normal(size=int(d*SR))
m=lambda n:440*2**((n-69)/12)
def ring(d=1.6,f=1180,bright=1):  # the coin: a warm metal ring
    t=T(d);x=sum(a*np.sin(2*np.pi*f*r*t+p)*np.exp(-t/q) for r,a,q,p in[(1,.5,.5,0),(1.004,.35,.45,1),(2.32,.4*bright,.28,.4),(3.87,.22*bright,.16,2),(5.6,.12*bright,.08,1)]);return x*np.minimum(1,t/.0015)+band(noise(d),2500,9000)*np.exp(-t/.006)*.25
def whoosh(d=.6,lo=300,hi=3500,peak=.6):
    t=T(d);k=t/d;x=noise(d);n=6;out=np.zeros_like(x)
    for i in range(n):
        c=lo*(hi/lo)**(i/(n-1));w=np.exp(-((k-peak*(i+1)/n-.12)/.22)**2);out+=band(x,c*.6,c*1.6)*w
    return out*np.sin(np.pi*np.clip(k,0,1))**1.2*.9
def thud(f=70,d=.4):t=T(d);return np.sin(2*np.pi*(f*t+f*.9*.03*(1-np.exp(-t/.03))))*env(t,.002,.1)+band(noise(d),200,1500)*np.exp(-t/.012)*.3
def click(f=2200):t=T(.09);return band(noise(.09),1200,6000)*np.exp(-t/.004)*.9+np.sin(2*np.pi*f*t)*np.exp(-t/.012)*.35
def paper(d=.28):t=T(d);return band(noise(d),1800,8000)*np.sin(np.pi*t/d)**.7*(.6+.4*np.sin(2*np.pi*23*t))*.5
def kal(n,d=1.3,g=1):  # thumb-piano pluck
    f=m(n);t=T(d);return g*(np.sin(2*np.pi*f*t)*np.exp(-t/.38)+.28*np.sin(2*np.pi*f*2.99*t)*np.exp(-t/.09)+.13*np.sin(2*np.pi*f*6.27*t)*np.exp(-t/.03))*np.minimum(1,t/.002)
def buzz():t=T(.32);return np.sign(np.sin(2*np.pi*155*t))*.15*(np.sin(2*np.pi*155*t)**2)*((t<.12)|(t>.18))
# ── music: A major pentatonic, 104 beats a minute; it stops for the coin's last turn
END=MAP[-2][1];CH=[(45,[69,73,76]),(42,[66,69,73]),(38,[66,69,74]),(40,[68,71,76])];PAT=[0,1,2,1,2,0,1,2]
for b in range(END):
    root,tr=CH[(b//4)%4];t0=b*BT
    if b>=1:
        for h in(0,1):
            st=(b%4)*2+h
            if (st*5+b//4)%8 not in(3,):put(mus,kal(tr[PAT[st]]+(12 if st in(3,6) else 0)),t0+h*BT/2+(.012 if h else 0),.12 if h else .17,(-.35,.3)[h],.35)
    if b>=3 and b<END-1:
        put(mus,thud(52,.35),t0,.42 if b%2==1 else .26)
        for q in(.5,):put(mus,band(noise(.07),5000,12000)*np.exp(-T(.07)/.018),t0+q*BT,.10,.25)
        if b%2==0:put(mus,band(noise(.12),900,4500)*np.exp(-T(.12)/.03),t0,.16,-.15,.2)
        if b%4 in(0,2,3):
            t=T(BT*.9);f=m(root);put(mus,(np.sin(2*np.pi*f*t)+.3*np.sin(4*np.pi*f*t))*np.minimum(1,t/.01)*np.exp(-t/.35),t0+(BT/2 if b%4==3 else 0),.24)
    if b%4==0:
        t=T(BT*4.2);w=np.sin(np.pi*np.clip(t/t[-1],0,1))**.6
        for i,n in enumerate(tr):put(mus,np.sin(2*np.pi*m(n-12)*t+np.sin(2*np.pi*4.5*t)*.15)*w,t0,.035,(-.6,0,.6)[i],.5)
# ── effects, written in film time and moved to the beat with the picture
E=lambda t,x,g=1,p=0,s=.2:put(fx,x,at(t),g,p,s)
cuts=[a for a,_ in MAP[1:-2]]
for i,c in enumerate(cuts):E(c-.28,whoosh(.62),.30,(-.3,.3)[i%2])
for k in(.12,.5,.85):E(k,ring(.5,1500,.6),.05,-.3)
E(0,whoosh(.9,200,1800),.22,-.4)
if film=='sim':
    E(1.45,ring(1.2,900),.22);E(1.47,thud(95),.35);E(2.1,ring(1.4),.26);E(2.1,thud(80),.35)
    for k in np.arange(2.75,4.5,.19):E(k,kal(57+int(rng.integers(0,3))*2,.3)*.5,.10,0,.4)
    for i in range(3):E(5.45+i*.75,click(1700),.42,(-.4,.4,-.4)[i]);E(5.47+i*.75,thud(120,.2),.32,(-.3,.3,-.3)[i]);E(5.65+i*.75,ring(.9,1180+i*90),.17,(-.5,.5,-.5)[i])
    E(9.15,ring(1.2,1180),.2)
    H=[6,8,4,7,5,6];SC=[69,71,73,76,78,81]
    for i,h in enumerate(H):
        for j in range(h):E(9.35+i*.1+j*.11+.36,ring(.35,m(SC[i]+12),.5),.028+.004*j,-.5+i*.2)
        E(9.35+i*.1+(h-1)*.11+.4,kal(SC[i] if h>4 else 57),.17 if h>4 else .3,-.5+i*.2,.4)
    E(11.05,kal(52,1.4)+kal(58,1.4)*.5,.2,-.1,.4)
    t=T(1.45);E(13.1,band(noise(1.45),150,900)*np.sin(np.pi*t/1.45)*(.7+.3*np.sin(2*np.pi*9*t)),.5);E(12.95,ring(.8,1000),.15,-.5)
    for i in range(3):E(14.72+i*.11,kal(73+(0,3,8)[i]),.2,.1,.4)
    E(16.0,ring(1.2),.24);E(16.0,thud(85),.35)
    for i in range(9):E(16.05+i*.08,click(1500+i*140),.07)
    E(16.75,kal(81)+kal(76)+kal(85)*.7,.16,0,.6)
else:
    E(.12,buzz(),.5,.2);E(.5,buzz(),.4,.2)
    for i in range(4):E(1.95+i*.42,paper(.45),.42,(-.6,.6)[i%2]);E(2.72+i*.42,thud(150,.14),.24,(-.2,.2)[i%2])
    E(4.3,ring(1.0,1050),.22);E(4.7,thud(62,.5),.6);E(4.72,click(900),.3)
    for i in range(3):E(6.35+i*.62,click(1300+i*250),.6);E(6.36+i*.62,thud(130,.15),.4);E(6.4+i*.62,kal((69,73,76)[i]),.2,0,.4)
    E(9.35,ring(1.2,1180),.24);E(9.72,whoosh(1.0,400,5000),.42,.2)
    for i,k in enumerate((10.65,10.83,11.01)):E(k,ring(1,(1050,1250,1480)[i]),.17,(-.5,0,.5)[i]);E(k,kal((69,73,76)[i]),.16,(-.5,0,.5)[i],.4)
    for i in range(6):E(13.2+i*.27,kal((69,71,73,76,74,81)[i]),.24,-.5+i*.2,.4);E(13.2+i*.27,ring(.4,1180+i*70,.6),.09,-.5+i*.2)
    E(14.58,ring(1.4,1500),.2,.4);E(16.35,ring(1.2),.22);E(16.35,thud(85),.35)
    for i in range(3):E(16.28+i*.28,buzz(),.42);E(16.3+i*.28,kal(73+i*3),.12)
    E(16.98,click(1200),.4);E(17.0,kal(81)+kal(76),.18,0,.6)
e0=MAP[-2][0]
E(e0-.85,whoosh(.9,250,4500,.8),.35);E(e0-.75,ring(.7,1400,.7),.16)
t=T(1.0);E(e0-1.0,band(noise(1.0),600,7000)*(t**2.2),.25)
E(e0,ring(3.2,880,.9),.42,0,.7);E(e0,thud(48,.9),.85);E(e0+.02,thud(96,.3),.4)
for i,n in enumerate((57,64,69,73,76,81)):E(e0+.7+i*.12,kal(n,2.6),.24,-.5+i*.2,.8)
E(e0+1.72,kal(88,2)+kal(85,2)*.6,.10,.2,.9)
# ── room, balance, and out
d=T(1.5);out=np.zeros_like(verb)
for c in(0,1):
    ir=band(noise(1.5),300,6000)*np.exp(-d/.38);ir/=np.sqrt((ir**2).sum());n=len(verb)+len(ir);L=1<<int(np.ceil(np.log2(n)));out[:,c]=np.fft.irfft(np.fft.rfft(verb[:,c],L)*np.fft.rfft(ir,L),L)[:len(verb)]
x=(mus*.95+fx+out*.32)[:N];x*=np.minimum(1,(N-np.arange(N))/(SR*.5))[:,None];x=np.tanh(x*1.15)*.9
w=wave.open(outf,'wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes());w.close();print(film,round(DUR,2),'peak',round(float(abs(x).max()),3))
