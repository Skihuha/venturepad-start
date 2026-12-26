// ── People, drawn like a grown-up animated series: thin ink, hard-edged shadows, real proportions ──
// Head space: 200 tall, face centre at 0,0. yaw turns the head (0 front, .32 three-quarter to the right).
const parse=(()=>{const C={};return d=>C[d]||(C[d]=d.match(/[MCLZ]|-?[\d.]+/g).reduce((a,t)=>{if(/[MCLZ]/.test(t))a.push([t]);else a[a.length-1].push(+t);return a},[]))})();
const mixP=(a,b,k)=>parse(a).map((s,i)=>[s[0],...s.slice(1).map((v,j)=>lerp(v,parse(b)[i][j+1],k))]);
function tr(p,m){if(typeof p=='string')p=parse(p);g.beginPath();for(const s of p){const q=[];for(let i=1;i<s.length;i+=2){const r=m?m(s[i],s[i+1]):[s[i],s[i+1]];q.push(...r)}if(s[0]=='M')g.moveTo(...q);else if(s[0]=='L')g.lineTo(...q);else if(s[0]=='C')g.bezierCurveTo(...q);else g.closePath()}}
let LW=1;function D(p,f,w=0,m,c=INK){tr(p,m);if(f){g.fillStyle=f;g.fill()}if(w){ink(w*LW,c);g.stroke()}}
const clipTo=(p,m,f)=>{g.save();tr(p,m);g.clip();f();g.restore()};
const SKN={deep:['#5b3a29','#40261b','#7a5140','#2a1711'],rich:['#75492f','#54311f','#93624a','#35200f'],warm:['#8d5a3a','#683e27','#ab7656','#402515'],gold:['#a9724a','#80502f','#c68f66','#4d2c18']};
const FF='M0 -98 C44 -98 69 -64 69 -22 C69 -8 68.25 4.5 66.5 16.25 C64.75 28 62 39 58 50 C50 72 30 94 13 102 C6 105 -6 105 -13 102 C-30 94 -50 72 -58 50 C-66 28 -69 6 -69 -22 C-69 -64 -44 -98 0 -98 Z';
const F3='M4 -98 C42 -98 62 -70 62 -36 C62 -24 58 -14 58 -4 C62 8 63 20 60 32 C56 56 50 88 30 102 C20 107 8 106 0 101 C-22 88 -42 70 -54 48 C-62 20 -74 -8 -73 -34 C-70 -76 -38 -98 4 -98 Z';
const MF='M0 -98 C46 -98 70 -66 71 -24 C71 -10 70.75 2.5 70 14.25 C69.25 26 68 37 66 48 C62 74 40 98 20 106 C8 110 -8 110 -20 106 C-40 98 -62 74 -66 48 C-70 26 -71 4 -71 -24 C-70 -66 -46 -98 0 -98 Z';
const M3='M4 -98 C44 -98 64 -70 64 -36 C64 -24 60 -15 61 -5 C65 8 66 22 63 36 C60 62 56 92 38 106 C26 112 10 111 0 106 C-24 94 -50 76 -60 50 C-66 20 -76 -8 -75 -34 C-72 -76 -40 -98 4 -98 Z';
const BF='M0 -100 C52 -100 80 -66 82 -22 C82.5 -8 83 5 83.1 17.25 C83.25 29.5 83 41 82 52 C78 86 52 112 26 120 C10 124 -10 124 -26 120 C-52 112 -78 86 -82 52 C-84 30 -83 6 -82 -22 C-80 -66 -52 -100 0 -100 Z';
const B3='M4 -100 C48 -100 72 -70 73 -34 C73 -22 69 -14 70 -4 C75 10 77 26 75 42 C73 74 64 106 44 119 C30 126 8 125 -6 119 C-36 106 -66 84 -74 52 C-80 22 -86 -6 -85 -32 C-82 -76 -46 -100 4 -100 Z';
function curls(cx,cy,rx,ry,n,amp,seed,a0=0,a1=2*PI){const p=[];for(let i=0;i<=n;i++){const a=a0+(a1-a0)*i/n,k=1+(i%2?amp:-amp)*(.6+hs(i*3.1+seed)*.8),t=.06*(hs(i+seed)-.5);p.push([cx+cos(a+t)*rx*k,cy+sin(a+t)*ry*k])}return p}
function blob(p,f,w,cl=1){g.beginPath();const n=p.length;g.moveTo(...p[0]);for(let i=1;i<n;i++){const a=p[i-1],b=p[i],mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2,k=.22;g.quadraticCurveTo(mx+(b[1]-a[1])*k,my-(b[0]-a[0])*k,b[0],b[1])}if(cl)g.closePath();if(f){g.fillStyle=f;g.fill()}if(w){ink(w*LW);g.stroke()}}
const HK='#17110f',HK2='#3b2a24';
const HAIRB={ // drawn behind the face
 puff(y){const x=-10*y*3;blob(curls(x,-128,82,62,38,.065,3),HK,4);g.save();g.beginPath();g.ellipse(x,-128,80,60,0,0,7);g.clip();blob(curls(x+20,-146,64,42,26,.1,8),HK2,0);blob(curls(x+34,-158,34,18,16,.14,5),'#5a4036',0);g.restore()},
 afro(y){const x=-14*y*3;blob(curls(x,-52,112,96,46,.05,6),'#1d1310',4);blob(curls(x+24,-86,74,50,28,.09,2),'#45291d',0)},
 braids(y){for(let i=0;i<9;i++){const s=i-4,x=s*17-22*y*3,l=92+hs(i*5)*26;limb([[x*.9,-40],[x*1.12,20],[x*1.05+sin(T*3+i)*2,l]],12,HK);ink(1.6,'#4a362d');for(let k=0;k<8;k++){g.beginPath();const u=k/8;g.moveTo(x*1.05-5,lerp(-30,l,u));g.lineTo(x*1.05+5,lerp(-26,l,u)+4);g.stroke()}}},
 locs(y){for(let i=0;i<8;i++){const x=(i-3.5)*19-22*y*3;limb([[x*.85,-50],[x*1.15,-6],[x*1.1,34+hs(i)*24]],13,'#241814')}},wrap(){},fade(){},bald(){},low(){}};
const HAIRF={ // hairline and top, in front. m = warp
 puff(m,S){D('M-71 -6 C-76 -52 -52 -104 0 -106 C52 -104 76 -52 71 -6 C66 -34 60 -52 44 -62 C22 -72 -22 -72 -44 -62 C-60 -52 -66 -34 -71 -6 Z',HK,3,m);for(const k of[-52,-34,-16,2,20,38,54])D(`M${k} -66 C${k*.9} -80 ${k*.6} -94 ${k*.35} -104`,0,1.8,m,HK2);
  D('M-60 -72 C-34 -94 34 -94 60 -72 L55 -87 C30 -110 -30 -110 -55 -87 Z',GR,3,m);D('M8 -89 C30 -87 48 -80 60 -72 L55 -87 C40 -99 26 -103 8 -104 Z','#3f9a24',0,m)},
 fade(m){D('M-71 -8 C-76 -60 -50 -104 0 -106 C50 -104 76 -60 71 -8 C68 -26 64 -40 58 -50 C52 -60 30 -66 0 -66 C-30 -66 -52 -60 -58 -50 C-64 -40 -68 -26 -71 -8 Z',HK,3,m);D('M10 -98 C40 -94 58 -72 62 -52 C48 -64 30 -72 6 -74 Z',HK2,0,m)},
 low(m){D('M-70 -20 C-72 -68 -46 -101 0 -102 C46 -101 72 -68 70 -20 C64 -46 52 -66 30 -70 C10 -74 -10 -74 -30 -70 C-52 -66 -64 -46 -70 -20 Z','#231a17',2,m)},
 afro(m){D('M-72 0 C-78 -54 -48 -98 0 -98 C48 -98 78 -54 72 0 C68 -26 62 -42 52 -52 C30 -64 -30 -64 -52 -52 C-62 -42 -68 -26 -72 0 Z','#1d1310',0,m)},
 braids(m){D('M-72 4 C-78 -56 -50 -106 0 -106 C50 -106 78 -56 72 4 C64 -28 40 -62 4 -72 C-34 -62 -62 -28 -72 4 Z',HK,3,m);for(const k of[-48,-28,-8,14,34,52])D(`M${k*.4} -104 C${k*.8} -92 ${k*1.1} -70 ${k*1.25} -44`,0,2,m,'#4a362d')},
 locs(m){D('M-72 2 C-78 -58 -50 -110 0 -110 C50 -110 78 -58 72 2 C66 -30 52 -50 26 -62 C8 -56 -26 -54 -46 -52 C-60 -40 -68 -24 -72 2 Z','#241814',3,m)},
 wrap(m){D('M-73 -14 C-86 -70 -56 -140 4 -142 C62 -138 86 -72 73 -14 C62 -46 30 -58 0 -58 C-30 -58 -62 -46 -73 -14 Z','#c8452b',4,m);D('M-64 -44 C-30 -84 30 -96 70 -60 L76 -86 C40 -124 -30 -112 -70 -70 Z','#e8a93a',2.4,m);D('M20 -138 C60 -128 80 -80 73 -14 C66 -34 56 -44 44 -50 C58 -80 48 -116 20 -138 Z','rgba(60,10,8,.35)',0,m)},
 bald(m,S){D('M14 -92 C34 -90 48 -76 52 -60 C40 -68 24 -76 10 -76 Z',S[2],0,m)}};
function person(o={}){const S=SKN[o.sk||'warm'],y=o.yaw||0,B=o.boss,R=B?90:77,sq=B?.9:.88;
 const m=(x,v)=>{const a=Math.asin(cl(x/R,-1,1))+y;return[R*sin(a)*lerp(1,sq,Math.min(1,y*3))+0*v,v+(o.tilt||0)*Math.abs(x)*.02]},mn=(x,v,z=1)=>{const p=m(x,v);return[p[0]+z*y*26,p[1]]};
 const k=cl(y/.32,0,1),face=B?mixP(BF,B3,k):o.male?mixP(MF,M3,k):mixP(FF,F3,k),e=o.eye||'norm',fem=!B&&!o.male,b=o.brow||0;
 (HAIRB[o.hair]||HAIRB.bald)(y);
 // ears
 const ear=s=>{const x=s<0?lerp(B?-83:-69,B?-66:-56,k):(B?83:69);if(s>0&&k>.35)return;D(`M${x} -14 C${x+s*18} -22 ${x+s*23} 2 ${x+s*17} 18 C${x+s*14} 32 ${x+s*4} 36 ${x} 30 Z`,s<0&&k>.3?S[0]:S[1],3.2);D(`M${x+s*4} -4 C${x+s*14} -8 ${x+s*13} 8 ${x+s*7} 16`,0,2.2,0,S[3]);if(fem&&o.ring!==0)for(const [w,c] of[[7,INK],[3.8,'#f0b93f']]){g.lineWidth=w*Math.max(LW,.8);g.strokeStyle=c;g.beginPath();g.arc(x+s*8,45,10,0,7);g.stroke()}};
 if(k<.35)ear(-1);ear(1);
 D(face,S[0],4);
 clipTo(face,0,()=>{ // the shadow side is one hard shape, then a few small planes
  if(k<.5)D('M96 -120 L34 -100 C58 -60 60 -26 52 2 C50 20 58 28 50 42 C42 62 30 78 14 92 L8 130 L110 130 Z',S[1],0);
  else D('M-100 -120 L-34 -100 C-52 -60 -46 -24 -50 4 C-46 24 -30 32 -30 48 C-28 70 -16 88 0 100 L-10 130 L-110 130 Z',S[1],0);
  D('M-70 -58 C-30 -78 30 -78 70 -58 L70 -48 C40 -62 -40 -62 -70 -48 Z',S[1],0,m);
  D('M-50 4 C-40 16 -22 18 -13 10 L-15 -8 C-26 -14 -42 -12 -50 4 Z',S[1],0,m);D('M50 4 C40 16 22 18 13 10 L15 -8 C26 -14 42 -12 50 4 Z',S[1],0,m);
  D('M-40 26 C-46 30 -52 32 -56 28 C-52 22 -46 21 -40 26 Z',S[2],0,m);
  D('M-13 84 C-6 80 6 80 13 84 C6 88 -6 88 -13 84 Z',S[1],0,m);
  if(o.blush)D('M30 30 C38 26 50 26 56 32 C48 38 36 38 30 30 Z','rgba(180,60,40,.25)',0,m);});
 if(B||o.age){D('M-40 -52 C-16 -58 16 -58 40 -52',0,2.4,m,S[3]);D('M-34 -40 C-12 -45 12 -45 34 -40',0,2,m,S[3])}
 (HAIRF[o.hair]||HAIRF.bald)(m,S);if(k>=.35)ear(-1);
 // beard
 if(o.beard){const bc=o.beard=='grey'?'#a9a29a':'#1d1512',b2=o.beard=='grey'?'#7d766f':'#0f0a09',w=B?1.14:1;const md=(x,v)=>m(x*w,v*(B?1.08:1));
  D('M-66 18 C-62 34 -52 44 -40 48 C-30 42 -18 46 -10 52 C-4 49 4 49 10 52 C18 46 30 42 40 48 C52 44 62 34 66 18 C68 44 64 72 48 90 C34 106 14 114 0 114 C-14 114 -34 106 -48 90 C-64 72 -68 44 -66 18 Z',bc,3,md);
  D('M12 58 C36 54 56 40 66 18 C68 44 64 72 48 90 C34 106 14 114 0 114 C22 96 34 80 30 66 Z',b2,0,md);if(o.beard=='grey')for(let i=0;i<13;i++){const x=(i-6)*8.5;D(`M${x} ${66+Math.abs(i-6)*-2.4+(Math.abs(x)<22?18:0)} C${x*1.02} ${80} ${x*.98} 90 ${x*.9} ${104-Math.abs(i-6)*3.4}`,0,1.5,md,'#5f5852')}}
 // eyes
 const ey=B?0:4,ex=B?33:32;for(const s of [-1,1]){const cx=s*ex,E=B?(o.open?o.open[s<0?0:1]:0):e=='shut'?0:e=='wide'?1.42:e=='grit'?.7:1,l=B?.86:1;const mm=m;
  if(E<.07){D(`M${cx-s*17*l} ${ey+3} C${cx-s*8} ${ey+11} ${cx+s*8} ${ey+10} ${cx+s*19*l} ${ey+1}`,0,5.4,mm);D(`M${cx-s*13} ${ey-6} C${cx-s*4} ${ey-11} ${cx+s*8} ${ey-10} ${cx+s*16} ${ey-4}`,0,1.9,mm,S[3]);if(fem)D(`M${cx+s*15} ${ey+4} L${cx+s*24} ${ey+7}`,0,3,mm)}
  else{const top=13*E*l,bot=8.5*(E>1.2?1.35:Math.min(1,E+.3))*l,W=`M${cx-s*17} ${ey+4} C${cx-s*9} ${ey-top} ${cx+s*8} ${ey-top-2} ${cx+s*19} ${ey-2} C${cx+s*11} ${ey+bot} ${cx-s*6} ${ey+bot+2} ${cx-s*17} ${ey+4} Z`;D(W,'#f6f1ea',0,mm);
   clipTo(W,mm,()=>{const [ix,iy]=mm(cx+(o.px||0)*7+(B?0:-s*0),ey-1+(o.py||0)*5),r=E>1.2?8.2:11*l;g.fillStyle='#2b1509';g.beginPath();g.arc(ix,iy,r+1.6,0,7);g.fill();g.fillStyle='#5f3417';g.beginPath();g.arc(ix,iy,r,0,7);g.fill();g.fillStyle='#8a5226';g.beginPath();g.ellipse(ix,iy+r*.45,r*.7,r*.42,0,0,7);g.fill();g.fillStyle='#0d0705';g.beginPath();g.arc(ix,iy,r*.5,0,7);g.fill();g.fillStyle='#fff';g.beginPath();g.arc(ix-r*.36,iy-r*.42,r*.27,0,7);g.fill();D(`M${cx-s*20} ${ey-top-6} L${cx+s*24} ${ey-top-6} L${cx+s*22} ${ey-1} C${cx+s*8} ${ey-top+4} ${cx-s*8} ${ey-top+5} ${cx-s*17} ${ey+5} Z`,'rgba(30,15,20,.3)',0,mm)});
   D(`M${cx-s*17} ${ey+4} C${cx-s*9} ${ey-top} ${cx+s*8} ${ey-top-2} ${cx+s*(fem?22:19)} ${ey-3}`,0,fem?6.4:5,mm);if(fem){D(`M${cx+s*15} ${ey-top*.5} L${cx+s*25} ${ey-top*.5-6}`,0,3.4,mm)}D(`M${cx+s*17} ${ey+1} C${cx+s*10} ${ey+bot} ${cx} ${ey+bot+2} ${cx-s*8} ${ey+bot}`,0,2.2,mm,S[3]);D(`M${cx-s*14} ${ey-top*.72-6} C${cx-s*4} ${ey-top-9} ${cx+s*10} ${ey-top-8} ${cx+s*19} ${ey-top*.4-7}`,0,2,mm,S[3])}
  if(B||o.age)D(`M${cx-s*14} ${ey+15} C${cx-s*4} ${ey+20} ${cx+s*8} ${ey+19} ${cx+s*16} ${ey+13}`,0,2,mm,S[3]);
  const up=(e=='wide'&&!B?-9:0)-(B?E*5:0),i0=b*1.5,h=B?10:o.male?8.5:6;D(`M${cx-s*19} ${ey-21+up+i0} C${cx-s*6} ${ey-29+up+i0*.4} ${cx+s*10} ${ey-33+up-i0*.3} ${cx+s*25} ${ey-22+up-i0*.4} C${cx+s*10} ${ey-33+up-i0*.3+h*.75} ${cx-s*6} ${ey-29+up+i0*.4+h} ${cx-s*18} ${ey-21+up+i0+h} Z`,B||o.age?'#8f8880':HK,B?2:0,mm)}
 if(b>2||e=='grit'){D('M-8 -12 C-6 -18 -7 -24 -10 -28',0,2.4,m,S[3]);D('M8 -12 C6 -18 7 -24 10 -28',0,2.4,m,S[3])}
 // nose
 const nw=B?1.35:o.male?1.15:1,ns=(x,v)=>mn(x*nw,v,1);D('M3 -8 C7 10 12 26 17 36 C19 44 12 49 4 47 C8 38 5 18 3 -8 Z',k>.5?S[2]:S[1],0,ns);D('M-14 46 C-8 51 8 51 14 46 C8 57 -8 57 -14 46 Z',S[1],0,ns);
 D('M-14 34 C-20 40 -18 49 -10 47',0,2.8,ns);D('M14 34 C20 40 18 49 10 47',0,2.8,ns);D('M-8 47 C-3 51 3 51 8 47',0,2.6,ns);D('M-11 45 C-9 42 -5 43 -4 46 C-6 48 -9 48 -11 45 Z',S[3],0,ns);D('M11 45 C9 42 5 43 4 46 C6 48 9 48 11 45 Z',S[3],0,ns);if(k>.3)D('M9 -10 C12 8 18 24 20 34',0,2.4,ns);
 if(B||o.age){D('M-24 40 C-32 48 -36 56 -37 64',0,2.6,m,S[3]);D('M24 40 C32 48 36 56 37 64',0,2.6,m,S[3])}
 // mouth
 const my=(B?6:0)+67,M=(x,v)=>mn(x*(B?1.12:1),v+my-67,.55),L1=o.male||B?S[1]:'#7c3b30',L2=o.male||B?'#8d5a48':'#a85a48',q=o.m||'flat';
 if(q=='o'){const h=B?(o.mo||8)/9:1;D(`M-16 64 C-12 ${64-12*h} 12 ${64-12*h} 16 64 C17 ${72+16*h} 9 ${76+18*h} 0 ${76+18*h} C-9 ${76+18*h} -17 ${72+16*h} -16 64 Z`,L2,3,M);D(`M-11 65 C-8 ${66-7*h} 8 ${66-7*h} 11 65 C12 ${70+13*h} 6 ${72+14*h} 0 ${72+14*h} C-6 ${72+14*h} -12 ${70+13*h} -11 65 Z`,'#2a0d0c',0,M);D(`M-9 63 C-4 ${62-4*h} 4 ${62-4*h} 9 63 L8 67 L-8 67 Z`,'#f3ece2',0,M);D(`M-8 ${74+9*h} C-4 ${70+8*h} 4 ${70+8*h} 8 ${74+9*h} C4 ${72+14*h} -4 ${72+14*h} -8 ${74+9*h} Z`,'#a8483f',0,M)}
 else if(q=='smile'){D('M-28 58 C-14 60 14 60 28 58 C22 80 10 88 0 88 C-10 88 -22 80 -28 58 Z',L2,3,M);D('M-23 61 C-10 63 10 63 23 61 C18 76 8 81 0 81 C-8 81 -18 76 -23 61 Z','#fbf7f0',2,M);D('M-29 57 C-32 55 -33 53 -32 51',0,2.4,M);D('M29 57 C32 55 33 53 32 51',0,2.4,M)}
 else if(q=='grit'){D('M-26 60 C-12 56 12 56 26 60 C28 68 26 78 22 81 C10 78 -10 78 -22 81 C-26 78 -28 68 -26 60 Z','#f6f0e6',3.6,M);D('M-25 70 C-10 68 10 68 25 70',0,2,M);for(const x of[-17,-9,0,9,17])D(`M${x} 58 L${x} 79`,0,1.5,M)}
 else{const c=q=='cat'?-6:q=='wob'?4:0,a=q=='cat'?-1:c;D(`M-21 ${67+a} C-13 61 -6 57 0 60 C6 57 13 ${61+c*.5} 22 ${67+c} C10 67 -10 67 -21 ${67+a} Z`,L1,0,M);D(`M-21 ${67+a} C-12 80 12 80 22 ${67+c} C10 68 -10 68 -21 ${67+a} Z`,L2,0,M);D('M-7 73 C-3 71 3 71 7 73 C3 76 -3 76 -7 73 Z','rgba(255,225,205,.28)',0,M);D(q=='wob'?`M-22 71 C-14 63 -8 70 0 66 C8 62 14 70 23 71`:`M-23 ${67+a} C-12 66 -5 65 0 67 C5 65 12 66 24 ${67+c}`,0,3.4,M);D('M-10 80 C-4 83 4 83 10 80',0,1.8,M,S[3]);if(q=='cat')D('M29 59 C32 56 32 52 30 49',0,2.4,M)}
 if(o.glasses){const f=(x,v)=>{const p=m(x,v);return p};for(const s of[-1,1])D(`M${s*32-22} -8 L${s*32+22} -8 C${s*32+24} 10 ${s*32+18} 22 ${s*32} 22 C${s*32-18} 22 ${s*32-24} 10 ${s*32-22} -8 Z`,'rgba(255,255,255,.14)',3.6,f);D('M-10 -4 L10 -4',0,3.4,f)}
 if(o.tear);}
