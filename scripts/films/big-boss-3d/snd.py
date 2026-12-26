import re,sys,numpy as np,wave
src=open('../sound.py').read()
lib=src[src.index("def put("):src.index("# ── music")]
SR=48000;rng=np.random.default_rng(7);DUR=50;N=DUR*SR;fx=np.zeros((N+SR*4,2));verb=np.zeros((N+SR*4,2))
exec(lib)
E=lambda t,x,g=1,p=0,s=.15:put(fx,x,t/1.1,g,p,s)
def tick(hi=1):t=T(.06);return band(noise(.06),1500 if hi else 900,7000)*np.exp(-t/.005)+np.sin(2*np.pi*(2300 if hi else 1700)*t)*np.exp(-t/.008)*.5
def boom():t=T(1.1);return np.sin(2*np.pi*(46*t+2.2*(1-np.exp(-t/.05))))*np.exp(-t/.3)+band(noise(1.1),60,900)*np.exp(-t/.09)*.8
def stretch(d=.45):t=T(d);f=90+520*(t/d)**2;ph=2*np.pi*np.cumsum(f)/SR;return (np.sin(ph)+.5*np.sign(np.sin(ph*1.01)))*.3*(t/d)**.6*(.7+.3*np.sin(2*np.pi*38*t))
def twang():t=T(.7);return np.sin(2*np.pi*(150*t+5*np.sin(2*np.pi*17*t)*np.exp(-t/.2)))*np.exp(-t/.18)+band(noise(.7),800,6000)*np.exp(-t/.01)
def voice(d,f0,rate=6.5,seed=1): # wordless cartoon talk: nobody says a line
    r=np.random.default_rng(seed);t=T(d);f=f0*(1+.18*np.interp(t,np.arange(0,d+.2,.13),r.normal(size=len(np.arange(0,d+.2,.13)))));ph=2*np.pi*np.cumsum(f)/SR
    s=sum(np.sin(ph*k)/k*np.exp(-((f0*k-c)/w)**2) for k in range(1,16) for c,w in((520,260),(1250,320)));return s*np.clip(np.sin(2*np.pi*rate*t+1)*1.3+.35,0,1)*np.minimum(1,t/.02)*np.minimum(1,(d-t)/.05)*1.6
def amb(d,lo,hi):t=T(d);return band(noise(d),lo,hi)*np.minimum(1,np.minimum(t/.05,(d-t)/.05))
def sip():t=T(.5);return band(noise(.5),1500,5200)*(t/.5)**1.3*(.6+.4*np.sin(2*np.pi*31*t))
def rush(d):t=T(d);return band(noise(d),250,4200)*np.sin(np.pi*np.clip(t/d,0,1))**.5
tk=lambda a,b,st,g=.25:[E(a+i*st,tick(i%2==0),g,.2) for i in range(int((b-a)/st+.01))]
tone=amb

def baa(d=.7,f=330,seed=1): # the goat
    t=T(d);v=1+.045*np.sign(np.sin(2*np.pi*11*t))*np.minimum(1,t/.1);ph=2*np.pi*np.cumsum(f*v*(1-.15*t/d))/SR
    s=sum(np.sin(ph*k)/k**.6*(np.exp(-((f*k-950)/330)**2)+.7*np.exp(-((f*k-1900)/420)**2)) for k in range(1,14))
    return s*(.75+.25*np.sin(2*np.pi*11*t))*np.minimum(1,t/.04)*np.minimum(1,(d-t)/.12)
def chew():return band(noise(.09),500,2600)*np.hanning(int(.09*SR)+1)[:len(noise(.09))]
def rim(t0,g=.6): # ba-dum, tss
    E(t0,thud(210,.12),g);E(t0+.13,thud(150,.14),g);E(t0+.36,band(noise(.6),5000,14000)*np.exp(-T(.6)/.13),g*.5);E(t0+.36,thud(80,.2),g*.7)
def pluck(n,d=.3):f=440*2**((n-69)/12);t=T(d);return (np.sin(2*np.pi*f*t)+.4*np.sin(4*np.pi*f*t)*np.exp(-t/.05))*np.exp(-t/.09)
def groove(a,b,g=.3,hat=1,walk=(45,None,52,None,50,None,52,49)): # sneaky plucked bass, 120 a minute
    i=0
    while a+i*.25<b-.02:
        n=walk[i%len(walk)];q=a+i*.25
        if n:E(q,pluck(n),g,0,.1)
        if hat and i%2:E(q,band(noise(.04),6000,13000)*np.exp(-T(.04)/.01),g*.28,.25)
        if hat and i%4==2:E(q,click(1300),g*.55,-.25)
        i+=1
# 1 waiting room, 2 the row
E(0,amb(6.8,80,700),.035);groove(0,6.6);tk(0,6.6,.5,.2)
for i in range(26):E(.1+i*.247+(i%3)*.04,click(300+90*(i%4)),.06,-.7+(i%8)*.2)
E(3.5,sip(),.0);E(4.2,band(noise(.35),300,900)*np.hanning(len(noise(.35))),.25,-.4)
for q in (5.55,5.75,5.95,6.15,6.3):E(q,chew(),.6,.5)
# 3 somebody comes out
E(6.78,boom(),.8,.7);E(6.85,rush(1.4),.4);E(6.95,voice(1.1,105,6,9),.6,.8)
for i in range(6):E(7.0+i*.2,whoosh(.18,700,2600),.4,.7-i*.26)
for i in range(7):E(7.2+i*.17,paper(.25),.22,.6-i*.15)
E(7.05,voice(1.2,300,11,13),.4,.1);E(8.45,thud(90),.7,.6)
# 4 ding, everybody looks
E(8.95,kal(81,1.4),.55,0,.6);E(9.25,kal(76,1.6),.5,0,.6);E(9.3,whoosh(.3,400,1500),.35);E(9.95,chew(),.7,.6);E(10.1,baa(.28,300),.0)
# 5 walk
E(10.4,amb(2.1,50,300),.06)
for i in range(5):E(10.5+i*.436,click(520),.45,(-.1,.1)[i%2],.9)
# 6 the pitch
tk(12.4,16.4,.5,.2);groove(12.4,16.4,.26,0);E(12.6,voice(.6,300,8,5),.5,-.2);E(13.35,voice(.65,320,8,6),.5,-.2);E(14.72,voice(.6,350,7,8),.6);E(14.72,kal(69)+kal(73)+kal(76),.25);E(15.4,baa(.42,310),.22,.8,.7)
E(16.02,sip()[:int(.42*SR)],.55);E(16.47,ring(.25,2600,.2),.12);E(16.47,pluck(38,.6),.6);E(16.75,tick(),.4);E(17.0,tick(0),.4)
# 7 the question
E(17.55,whoosh(.66,3400,240,.85),.75);E(18.22,boom(),1.2,0,.5);E(18.25,thud(200,.2),.4);E(18.6,voice(1.15,92,6,2),.65,.2)
# 8 buffering
for i in range(9):E(20.5+i*.21,kal((76,73)[i%2],.25),.1,.4);
E(20.45,voice(.18,300,9,3),.3);E(20.95,voice(.16,290,9,4),.3);E(21.5,voice(.3,280,9,7),.3)
# 9 circle back
E(22.52,voice(.75,92,5.5,21),.95,.1);E(24.2,click(420),1.2,0,.3);E(24.22,thud(70,.4),.9);E(24.3,ring(.3,900,1),.25)
# 10 11 spin, judges
E(24.75,stretch(.6),.45);E(25,rush(2),.4)
for i in range(14):E(24.95+.62*(i/3)**.8,whoosh(.16,500,2400),.4,(-.7,.7)[i%2])
E(25.05,voice(1.2,340,13,9),.35);E(26.3,boom(),.35,.7)
for i in range(6):E(26.95+i*.05,click(800+i*90),.5,-.6+i*.24)
E(27.0,baa(.3,320),.35,.8);rim(27.05,.55);E(27.42,whoosh(.15,900,5000),.6,.5);E(27.6,twang(),.9,-.5);E(27.62,whoosh(.4,500,4500),.8,.3);E(27.65,voice(.4,420,13,31),.45,.2)
# 12 yanked over town
E(28.1,rush(3),.5);E(28.2,voice(1.6,380,12,17),.38);groove(28.1,31,.36,1,(45,57,45,57,48,60,50,62))
E(28.95,whoosh(.4,400,3500),.5);[E(29.35+i*.22,ring(.16,520,1)+ring(.16,415,1),.12,.4) for i in(0,1)];E(30.15,whoosh(.35,3000,500),.4);E(30.35,baa(.6,320,2),.5,-.3)
# 13 home
E(31.3,boom(),.6);E(31.3,thud(130,.3),.9);E(31.42,stretch(.2),.25);E(31.98,thud(120,.15),.4)
for i in range(9):E(31.9+i*.28,band(noise(.05),4000,7000)*np.sin(2*np.pi*4600*T(.05)),.03,.7)
E(32.15,kal(69)+kal(73)*.7,.3,0,.5)
# 14 phone
for i in range(8):E(33.88+i*.09,click(1200+i*70),.14)
E(34.55,kal(57,1)+kal(58,1)*.6,.32,-.2);[E(35.05+i*.1,kal(n),.28,0,.5) for i,n in enumerate((73,76,81))]
# 15 reps
for i,a in enumerate((36.3,37.6,38.9,40.1)):
    E(a-.02,whoosh(.27,2600,400,.8),.45);E(a+.24,boom(),(1.1,.75,.45,.0)[i]);E(a+.44,kal((57,64,69,76)[i])+kal((61,68,73,81)[i])*.6,.32,.4,.4)
E(36.95,click(1600),.5);E(37.85,voice(.8,330,14,9),.3);E(40.35,ring(1.4,1180),.35);E(40.95,sip(),.5)
for i in range(23):
    q=36.55+i*.25;E(q,thud(58,.3) if i%4==0 else thud(130,.12),.5 if i%4==0 else .26);E(q+.125,band(noise(.05),5000,12000)*np.exp(-T(.05)/.012),.12,.3);E(q,pluck((45,45,52,45,50,45,52,49)[i%8]),.3)
    if i>7:E(q,kal((57,64,69,73,76,73,69,64)[i%8]+(12 if i>14 else 0)),.12,-.2,.4)
# 16 the real one
E(42.1,amb(2,80,700),.035);tk(42.1,44,.5,.25);E(42.45,kal(69,1),.2,0,.6)
for q in(43.4,43.6,43.8):E(q,chew(),.5,.6)
# 17 catch and answer
E(44.35,whoosh(.6,3400,240,.85),.75);E(44.95,ring(1.6,1180),.8,-.1,.5);E(44.95,thud(110,.2),.6);E(45.85,voice(.6,260,6,12),.55);E(46.6,voice(.75,250,6,14),.55);E(45.85,kal(69)+kal(76),.3,0,.5);groove(45.6,47.8,.26,0)
# 18 eyes
E(47.9,amb(1.8,45,200),.05);E(48.3,kal(76,.8),.4,-.2,.5);E(48.3,click(1400),.6,-.2);E(48.75,kal(81,.8),.45,.2,.5);E(48.75,click(1700),.6,.2)
# 19 the goat
E(49.82,voice(1.0,96,5.5,23),.85,-.1);[E(49.98+i*.13,click(900+(i%2)*200),.4,.6-i*.1) for i in range(6)]
E(50.7,whoosh(.3,500,2500),.4);E(51.1,thud(110,.25),.7,.2);E(51.25,baa(.45,315,3),.45,.2);E(51.72,voice(.45,86,5,25),.9,-.1);rim(52.25,.6)
# 20 logo
E(52.95,whoosh(.45,400,5000,.8),.35);E(53.3,ring(1.6,880,.9),.55,0,.7);E(53.3,thud(52,.8),1)
for i,n in enumerate((57,64,69,73,76,81)):E(53.5+i*.09,kal(n,1.4),.32,-.5+i*.2,.8)
d=T(1.3);out=np.zeros_like(verb)
for c in(0,1):
    ir=band(noise(1.3),300,5500)*np.exp(-d/.3);ir/=np.sqrt((ir**2).sum());L=1<<22;out[:,c]=np.fft.irfft(np.fft.rfft(verb[:,c],L)*np.fft.rfft(ir,L),L)[:len(verb)]
x=(fx+out*.35)[:N];x*=np.minimum(1,(N-np.arange(N))/(SR*.4))[:,None];x=np.tanh(x)*.9
w=wave.open('s.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((x*32767).astype('<i2').tobytes())
