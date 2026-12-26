import re,sys,numpy as np,wave
src=open('../sound.py').read()
lib=src[src.index("def put("):src.index("# ── music")]
SR=48000;rng=np.random.default_rng(7);DUR=45;N=DUR*SR;fx=np.zeros((N+SR*4,2));verb=np.zeros((N+SR*4,2))
exec(lib)
E=lambda t,x,g=1,p=0,s=.15:put(fx,x,t,g,p,s)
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
# 1 stopwatch  2 corridor
E(0,tone(2.1,60,400),.05);E(.5,click(1500),1.0);tk(.62,2.1,.25,.5)
E(2.1,tone(2.9,80,900),.04);E(2.65,boom(),.55,.5);E(2.65,whoosh(.8,300,3000),.8,.2);E(2.68,voice(.6,430,9,3),.35)
for i in range(7):E(2.8+i*.16,paper(.25),.22,.6-i*.2)
E(3.68,thud(80),1,.6);E(3.35,thud(60,.6),.7,-.9);E(4.1,click(700),.3);E(4.55,thud(180,.12),.5,.2)
# 3 walk: small steps, big room
E(5,tone(2.4,50,300),.07)
for i in range(5):E(5.15+i*.33,click(520),.35,(-.1,.1)[i%2],.9)
E(6.95,click(1500),.7)
# 4 talk and tangle
tk(7.4,10.4,.25,.22);E(7.75,voice(2.4,300,8.5,5),.5,-.4)
for i in range(6):E(7.9+i*.33,kal(60-i*2,.3),.22,-.1)
E(8.95,sip(),.35,.4)
# 5 the question
E(10.42,voice(.3,95,5,2),.8,.5);E(10.45,whoosh(.35,3000,300,.7),.5);E(10.72,boom(),1.15,0,.5);E(10.8,thud(200,.2),.3)
E(11.9,tick(),.45);E(12.4,tick(0),.45);E(12.9,tick(),.45);E(13.3,sip(),.4,.4);E(13.6,tick(0),.3)
# 6 pass
E(14.62,boom(),1.0,0,.4);E(14.62,click(500),.9);
for i in range(9):E(14.72+i*.07,ring(.12,2100,1),.18,-.3)
# 7 snap
E(15.75,stretch(.45),.7,-.5);E(16.2,twang(),.8,-.4);E(16.25,rush(2.35),.45)
for i in range(4):E(16.5+i*.13,thud(260,.06),.35,.6-i*.35)
E(17.2,kal(69),.15);t=T(.5);E(17.65,(np.sin(2*np.pi*392*t)+np.sin(2*np.pi*494*t))*np.minimum(1,(.5-t)/.05)*np.exp(-t/.6),.2,.4)
# 8 home
E(18.78,boom(),.7);E(18.78,thud(130,.3),.8)
for i in range(10):E(19.1+i*.28,band(noise(.05),4000,7000)*np.sin(2*np.pi*4600*T(.05)),.035,.7)
E(20.4,kal(69)+kal(73)*.7,.3,0,.5)
# 9 phone
for i in range(8):E(22.1+i*.075,click(1200+i*70),.12)
E(22.75,kal(57,1)+kal(58,1)*.6,.32,-.2);E(22.85,thud(150,.12),.3);[E(23.55+i*.1,kal(n),.28,0,.5) for i,n in enumerate((73,76,81))]
# 10 reps: a beat builds under them
for i,(a,b) in enumerate(((25,26.35),(26.35,27.6),(27.6,28.75),(28.75,30.7))):
    E(a,whoosh(.3,2600,400,.7),.4);E(a+.26,boom(),(1,.7,.45,.0)[i]);E(a+.42,kal((57,64,69,76)[i])+kal((61,68,73,81)[i])*.6,.32,.4,.4)
    if i<3:E(b-.4,stretch(.28),.4,-.5);E(b-.12,twang(),.5,-.4)
E(29.01,ring(1.3,1180),.35);E(26.6,voice(.8,330,14,9),.3,-.3)
for i in range(22):
    q=25+i*.25;E(q,thud(58,.3) if i%4==0 else thud(130,.12),.55 if i%4==0 else .28);E(q+.125,band(noise(.05),5000,12000)*np.exp(-T(.05)/.012),.12,.3)
    if i>7:E(q,kal((57,64,69,73,76,73,69,64)[i%8]+(12 if i>14 else 0)),.13,-.2,.4)
# 11 quiet
for i in range(5):t=T(.12);E(30.95+i*.42+(i%2)*.1,np.sin(2*np.pi*(2600*t+900*t*t*4))*np.sin(np.pi*t/.12),.05,-.6,.8)
E(31.55,click(1900),.5);E(31.57,ring(.5,1700,.5),.12)
for i in range(4):E(31.95+i*.3,click(520),.3,-.1+i*.15,.4)
E(32.4,click(700),.4,.6);E(33.2,thud(90),.6,.6)
# 12 the real one
E(33.4,tone(2.2,45,260),.09)
for i in range(4):E(33.5+i*.33,click(520),.35,(-.1,.1)[i%2],.9)
E(35.05,click(1500),.8)
# 13 catch
tk(35.6,39.1,.25,.22);E(35.65,voice(.3,95,5,2),.8,.5);E(35.95,whoosh(.65,3200,300,.85),.7);E(36.55,ring(1.6,1180),.75,-.1,.5);E(36.55,thud(110,.2),.5);E(37.05,voice(1.0,250,6,12),.42,-.4);E(37.05,kal(69)+kal(76),.3,-.2,.5)
E(38.2,click(900),.0)
# 14 eyes
E(39.1,tone(2.1,45,200),.05);E(39.45,kal(76,.8),.4,-.2,.5);E(39.45,click(1400),.5,-.2);E(39.85,kal(81,.8),.45,.2,.5);E(39.85,click(1700),.5,.2);E(40.55,ring(1,2100,.7),.12)
# 15 chair
E(41.3,band(noise(.42),200,1400)*np.sin(np.pi*T(.42)/.42)*(.6+.4*np.sin(2*np.pi*46*T(.42))),.7,.1);E(41.75,voice(.75,92,5,21),.9,.5);E(42.35,kal(69)+kal(73)+kal(76),.3,0,.5)
# 16 logo
E(42.75,whoosh(.45,400,5000,.8),.4);E(43.1,ring(2,880,.9),.6,0,.7);E(43.1,thud(52,.8),1)
for i,n in enumerate((57,64,69,73,76,81)):E(43.35+i*.1,kal(n,1.8),.32,-.5+i*.2,.8)
d=T(1.3);out=np.zeros_like(verb)
for c in(0,1):
    ir=band(noise(1.3),300,5500)*np.exp(-d/.3);ir/=np.sqrt((ir**2).sum());L=1<<22;out[:,c]=np.fft.irfft(np.fft.rfft(verb[:,c],L)*np.fft.rfft(ir,L),L)[:len(verb)]
x=(fx+out*.35)[:N];x*=np.minimum(1,(N-np.arange(N))/(SR*.4))[:,None];x=np.tanh(x)*.9
w=wave.open('s.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(SR);w.writeframes((x*32767).astype('<i2').tobytes())
