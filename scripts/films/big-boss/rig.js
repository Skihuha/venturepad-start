// Hand-drawn look: every line is re-inked eight times a second so it "boils" like drawn animation.
const K=+(new URLSearchParams(location.search).get('k')||1.5),W=1280,H=720,cv=document.getElementById('c');cv.width=W*K;cv.height=H*K;cv.style.width=W+'px';
const g=cv.getContext('2d');let T=0,BO=0,sd=0;
const INK='#1c1714',cl=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),pr=(t,a,b)=>cl((t-a)/(b-a)),lerp=(a,b,k)=>a+(b-a)*k,io=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2,out=k=>1-Math.pow(1-k,3),inn=k=>k*k*k,back=k=>1+2.7*Math.pow(k-1,3)+1.7*Math.pow(k-1,2),sin=Math.sin,cos=Math.cos,PI=Math.PI;
const hs=n=>{const x=sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)};let J=(a=1)=>(hs(++sd*1.37+BO*17.3)-.5)*2*a;
function ink(w=3,c=INK){g.lineWidth=w;g.strokeStyle=c;g.lineCap=g.lineJoin='round'}
function path(p,closed,j=1.1){p=p.map(([x,y])=>[x+J(j),y+J(j)]);const n=p.length,a=i=>closed?p[(i+n)%n]:p[cl(i,0,n-1)];g.beginPath();g.moveTo(...p[0]);for(let i=0;i<(closed?n:n-1);i++){const p0=a(i-1),p1=a(i),p2=a(i+1),p3=a(i+2);g.bezierCurveTo(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6,p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6,...p2)}if(closed)g.closePath()}
function P(p,f,w=3,o={}){path(p,o.open?0:1,o.j);if(f){g.fillStyle=f;g.fill()}if(o.shade){g.save();g.clip();o.shade();g.restore();path(p,o.open?0:1,o.j)}if(w){ink(w,o.c);g.stroke()}}
function Q(p,f,w=2.5,o={}){g.beginPath();p.forEach(([x,y],i)=>g[i?'lineTo':'moveTo'](x+J(o.j??1),y+J(o.j??1)));if(!o.open)g.closePath();if(f){g.fillStyle=f;g.fill()}if(w){ink(w,o.c);g.stroke()}}
const box=(x,y,w,h,f,l,o)=>Q([[x,y],[x+w,y],[x+w,y+h],[x,y+h]],f,l,o),el=(x,y,rx,ry,f,w=3,o={})=>P([0,1,2,3,4,5,6,7].map(i=>[x+rx*cos(i*PI/4),y+ry*sin(i*PI/4)]),f,w,o);
function limb(pts,w,col,end=w){g.save();for(const [ex,c] of [[5,INK],[0,col]]){ink(1,c);g.beginPath();pts.forEach((p,i)=>i?0:g.moveTo(...p));if(pts.length==3)g.quadraticCurveTo(pts[1][0],pts[1][1],pts[2][0],pts[2][1]);else pts.slice(1).forEach(p=>g.lineTo(...p));g.lineWidth=w+ex;g.stroke()}g.restore()}
function ik(a,b,l,d){const dx=b[0]-a[0],dy=b[1]-a[1],D=Math.hypot(dx,dy)||1,h=Math.sqrt(Math.max(0,l*l-D*D/4))*d;return[(a[0]+b[0])/2-dy/D*h*1.35,(a[1]+b[1])/2+dx/D*h*1.35]}
const rr=(x,y,w,h,r,f,l=3,o={})=>{g.beginPath();g.roundRect(x+J(.6),y+J(.6),w,h,r);if(f){g.fillStyle=f;g.fill()}if(l){ink(l,o.c);g.stroke()}};
const at=(x,y,s,f,r=0,fx=1)=>{g.save();g.translate(x,y);g.rotate(r);g.scale(s*fx,s);f();g.restore()};
function hatch(x,y,w,h,n,c='rgba(28,23,20,.18)'){ink(1.3,c);for(let i=0;i<n;i++){const k=i/n*w+J(2);g.beginPath();g.moveTo(x+k,y+J(3));g.lineTo(x+k-h*.35,y+h+J(4));g.stroke()}}
function txt(s,x,y,sz,c=INK,o={}){g.font=`${o.w||800} ${sz}px ${o.f||'Bric'}`;g.textAlign=o.a||'center';g.textBaseline='middle';g.letterSpacing=(o.ls??-.02*sz)+'px';if(o.st){ink(o.sw||sz*.2,o.st);g.strokeText(s,x,y)}g.fillStyle=c;g.fillText(s,x,y);g.letterSpacing='0px'}
const noise=(()=>{const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d'),d=x.createImageData(512,512);for(let i=0;i<512*512;i++){const v=238+hs(i*.731)*17-(hs((i>>9)*7.7)*5)-(hs((i&511)*3.1)*4);d.data.set([v,v*.99,v*.96,255],i*4)}x.putImageData(d,0,0);return c})();
function paper(dark=.35){g.save();g.setTransform(1,0,0,1,0,0);g.globalCompositeOperation='multiply';const o=(BO%4)*97;for(let x=-o;x<cv.width;x+=512)for(let y=-o;y<cv.height;y+=512)g.drawImage(noise,x,y);const v=g.createRadialGradient(cv.width/2,cv.height*.47,Math.hypot(cv.width,cv.height)*.2,cv.width/2,cv.height/2,Math.hypot(cv.width,cv.height)*.54);v.addColorStop(0,'#fff');v.addColorStop(1,`rgb(${255*(1-dark)|0},${240*(1-dark)|0},${225*(1-dark)|0})`);g.fillStyle=v;g.fillRect(0,0,cv.width,cv.height);g.restore()}
const grad=(x0,y0,x1,y1,...c)=>{const r=g.createLinearGradient(x0,y0,x1,y1);c.forEach((k,i)=>r.addColorStop(i/(c.length-1),k));return r};

// ── The founder ─────────────────────────────────────────────────────────────
let SK='#8a5535',SK2='#6b3d24',TOP='#f0a030',TOP2='#cf7d1c';const HR='#1f1815',TR='#2f3b52',GR='#5cc433';
function eye(x,y,r,o){const e=o.eye||'norm';if(e=='shut'){P([[x-r,y],[x,y+r*.45],[x+r,y]],0,3.4,{open:1,j:.5});return}
 const R=e=='wide'?r*1.22:r;el(x,y,R*.92,R,'#fffdf6',2.6,{j:.5});const px=(o.px||0)*R*.45,py=(o.py||0)*R*.45;g.fillStyle=INK;g.beginPath();g.arc(x+px,y+py,R*(e=='wide'?.24:.42),0,7);g.fill();
 if(e=='grit'){Q([[x-R*1.2,y-R*1.1],[x+R*1.2,y-R*.25],[x+R*1.2,y-R*1.5]],SK,0)}}
function mouth(x,y,s,m){if(m=='o')el(x,y,s*.42,s*.55,'#4a1614',2.6,{j:.6});else if(m=='smile')P([[x-s,y-s*.25],[x,y+s*.1],[x+s,y-s*.25],[x+s*.55,y+s*.6],[x-s*.55,y+s*.6]],'#fff',2.6,{j:.5});else if(m=='grit'){box(x-s,y-s*.35,s*2,s*.75,'#fff',2.6,{j:.6});for(let i=1;i<5;i++)Q([[x-s+i*s*.4,y-s*.35],[x-s+i*s*.4,y+s*.4]],0,1.5,{open:1})}else if(m=='sip')P([[x-s*.3,y],[x+s*.3,y+1]],0,3,{open:1,j:.4});else if(m=='wob')P([0,1,2,3,4].map(i=>[x-s+i*s*.5,y+(i%2?-3:3)]),0,3,{open:1});else if(m=='cat')P([[x-s*.8,y-1],[x-s*.1,y+s*.3],[x+s*.9,y-s*.3]],0,3.2,{open:1,j:.4});else P([[x-s*.7,y],[x,y+1],[x+s*.7,y]],0,3,{open:1,j:.4})}
function hair(o){ // big natural puff on top, edges full of tight curls
 const p=[];for(let i=0;i<20;i++){const a=i/20*2*PI,r=34+(i%2?3.5:-2.5);p.push([-6+(o.hx||0)+cos(a)*r*1.12,-52+(o.hy||0)+sin(a)*r])}P(p,HR,2.5);ink(1.6,'#4a3a32');for(let i=0;i<9;i++){const a=i*2.4,r=8+i*2.2;g.beginPath();g.arc(-6+(o.hx||0)+cos(a)*r,-54+(o.hy||0)+sin(a)*r*.8,4,a,a+3.6);g.stroke()}}
function headF(o={}){hair(o);el(-37,2,7,10,SK2,2.5);el(37,2,7,10,SK2,2.5);
 P([[-34,-18],[-20,-37],[0,-41],[20,-37],[34,-18],[35,6],[25,30],[0,42],[-25,30],[-35,6]],SK,3,{shade(){g.fillStyle=SK2;g.globalAlpha=.6;g.beginPath();g.ellipse(-34,14,26,46,.2,0,7);g.fill()}});
 P([[-35,-14],[-31,-31],[-14,-43],[0,-44],[14,-43],[31,-31],[35,-14],[20,-29],[0,-33],[-20,-29]],HR,0);P([[-31,-24],[0,-33],[31,-24]],0,5,{open:1,c:o.nb?HR:GR});
 eye(-14,-2,9.5,o);eye(14,-2,9.5,o);const b=o.brow||0;P([[-23,-17-b],[-14,-20+b*.4],[-6,-17+b]],0,3.6,{open:1,j:.5});P([[6,-17+b],[14,-20+b*.4],[23,-17-b]],0,3.6,{open:1,j:.5});
 P([[-5,14],[-1,17.5],[5,14]],0,2.6,{open:1,j:.4});mouth(0,27,o.ms||10,o.m);el(-38,16,3,4,'#e8b84a',1.5);el(38,16,3,4,'#e8b84a',1.5)}
function headS(o={}){hair({hx:(o.hx||0)-10,hy:o.hy});
 P([[-30,-20],[-12,-39],[12,-39],[28,-25],[31,-8],[41,8],[33,14],[35,25],[27,38],[6,42],[-14,32],[-30,12]],SK,3,{shade(){g.fillStyle=SK2;g.globalAlpha=.55;g.beginPath();g.ellipse(-18,26,34,22,.4,0,7);g.fill()}});
 P([[-31,-6],[-32,-24],[-12,-41],[13,-41],[27,-27],[6,-30],[-10,-20],[-17,0]],HR,0);P([[-26,-20],[0,-33],[25,-29]],0,5,{open:1,c:GR});
 el(-11,6,7,10,SK2,2.4);el(-11,19,3,4,'#e8b84a',1.5);eye(16,-5,10,o);P([[7,-20-(o.brow||0)*.3],[16,-23],[27,-19+(o.brow||0)]],0,3.6,{open:1,j:.5});
 if(o.m=='o')el(29,25,7,9,'#4a1614',2.6,{j:.6});else if(o.m=='smile')P([[14,20],[33,17],[30,29],[20,30]],'#fff',2.5,{j:.5});else if(o.m=='grit')box(15,19,19,9,'#fff',2.5,{j:.6});else P([[18,25],[26,26],[34,23-(o.m=='cat'?4:0)]],0,3,{open:1,j:.4})}
// Local units: feet at y=0, about 330 tall standing. hip/hands/feet are points; f turns her left or right.
function founder(x,y,s,o={}){at(x,y,s,()=>{const h=o.hip||[0,-140],ln=o.lean||0,sh=[h[0]+sin(ln)*98,h[1]-cos(ln)*98],hd=o.head||[sh[0]+sin(ln)*52+4,sh[1]-52],sq=o.side!==0;
 const ft=o.feet||[[-24,0],[24,0]],ha=o.hands||[[sh[0]-34,h[1]+8],[sh[0]+34,h[1]+8]],kd=o.kd||(sq?[-1,-1]:[1,-1]),ed=o.ed||[1,-1];
 const leg=i=>{const a=[h[0]+(i?11:-11),h[1]];limb([a,ik(a,ft[i],o.ll||71,kd[i]),ft[i]],23,TR);P([[ft[i][0]-13,ft[i][1]-9],[ft[i][0]+6,ft[i][1]-11],[ft[i][0]+25,ft[i][1]+1],[ft[i][0]+22,ft[i][1]+7],[ft[i][0]-13,ft[i][1]+7]],'#f4efe4',2.8)};
 const arm=i=>{const a=[sh[0]+(i?(sq?6:29):(sq?-8:-29)),sh[1]+13],e=ik(a,ha[i],54,ed[i]);limb([a,e,ha[i]],15,SK);const m=[lerp(a[0],e[0],.62),lerp(a[1],e[1],.62)];limb([a,m],23,TOP);el(ha[i][0],ha[i][1],10,9.5,SK,2.8)};
 if(o.chair)o.chair();leg(0);if(sq||o.backArm)arm(0);
 const nx=-cos(ln),ny=-sin(ln),wS=sq?25:36,wH=sq?21:26;P([[sh[0]+nx*wS*.75,sh[1]+ny*wS*.75-2],[sh[0]-nx*wS*.75,sh[1]-ny*wS*.75-2],[sh[0]-nx*wS,sh[1]-ny*wS+15],[h[0]+wH,h[1]+4],[h[0]-wH,h[1]+4],[sh[0]+nx*wS,sh[1]+ny*wS+15]],TOP,3,{shade(){g.fillStyle=TOP2;g.globalAlpha=.7;g.fillRect(h[0]-60,h[1]-120,48,140)}});
 limb([[sh[0],sh[1]+2],[lerp(sh[0],hd[0],.6),lerp(sh[1],hd[1],.6)+8]],17,SK2);
 if(o.lan!==0){const c=[lerp(sh[0],h[0],.62)+(sq?16:0),lerp(sh[1],h[1],.62)];P([[sh[0]-13,sh[1]-2],[c[0]-3,c[1]]],0,5.5,{open:1,c:GR});P([[sh[0]+14,sh[1]-2],[c[0]+2,c[1]]],0,5.5,{open:1,c:GR});box(c[0]-12,c[1],24,30,'#fff',2.4);g.fillStyle=GR;g.fillRect(c[0]-7,c[1]+6,14,10)}
 at(hd[0],hd[1],o.hs||1,()=>(sq?headS:headF)(o),o.hr||0);leg(1);if(!sq&&!o.backArm)arm(0);arm(1);if(o.post)o.post(ha,sh,hd)},o.r||0,o.f||1)}

// ── The investor: "Bwana Mkubwa", the big boss ──────────────────────────────
const BK='#5d3823',BK2='#432616',SU='#39424d',SU2='#272e37';
function cup(x,y,s=1,st=1){at(x,y,s,()=>{el(24,2,12,13,0,5);P([[-24,-20],[24,-20],[20,20],[-20,20]],'#f7f2e6',3);el(0,-20,24,6,'#a8672e',2.6);g.fillStyle='#b3261e';g.fillRect(-21,-2,42,7);if(st)for(let i=0;i<3;i++){ink(3,'rgba(255,255,255,.75)');g.beginPath();for(let k=0;k<9;k++){const yy=-32-k*7;g[k?'lineTo':'moveTo'](-12+i*12+sin(k*.9+T*5+i)*5,yy)}g.stroke()}})}
function tie(x,y,l){P([[x-11,y],[x+11,y],[x+8,y+16],[x+17,y+l-18],[x,y+l],[x-17,y+l-18],[x-8,y+16]],'#b3261e',2.8,{shade(){for(let i=0;i<9;i++){g.fillStyle=i%2?'#e8b84a':'#1f7a5a';const yy=y+14+i*14;g.beginPath();g.moveTo(x-18,yy);g.lineTo(x,yy+9);g.lineTo(x+18,yy);g.lineTo(x,yy+4);g.fill()}}})}
function bossHead(o){const e=o.open||[0,0];P([[-52,34],[-60,4],[-54,-34],[-28,-62],[0,-68],[28,-62],[54,-34],[60,4],[52,34],[30,58],[0,64],[-30,58]],BK,3.4,{shade(){g.fillStyle=BK2;g.globalAlpha=.65;g.beginPath();g.ellipse(-54,16,34,76,.15,0,7);g.fill();g.globalAlpha=.2;g.fillStyle='#fff';g.beginPath();g.ellipse(20,-46,17,8,.5,0,7);g.fill()}});
 el(-61,0,9,15,BK2,3);el(61,0,9,15,BK,3);
 P([[-53,14],[-44,30],[-24,20],[0,17],[24,20],[44,30],[53,14],[50,42],[30,66],[0,74],[-30,66],[-50,42]],'#cfc8bd',3);hatch(-30,40,72,26,11,'rgba(28,23,20,.25)');
 for(const i of [0,1]){const x=i?23:-23,k=e[i];if(k<.08){P([[x-13,-7],[x,-1],[x+13,-7]],0,4.2,{open:1,j:.5});P([[x-9,3],[x,6],[x+9,3]],0,2,{open:1,j:.4,c:BK2})}else{el(x,-6,14,13*k,'#fffdf6',3,{j:.5});g.fillStyle=INK;g.beginPath();g.arc(x+(o.px||0)*5,-6+(o.py||0)*4,5*Math.min(1,k*1.3),0,7);g.fill()}
  const b=(o.brow||0)+(k*8);P([[x-17,-25-b*.8+(i?2:0)],[x,-30-b],[x+17,-25-b*.8+(i?0:2)]],0,7,{open:1,c:'#b9b1a5'})}
 P([[-10,14],[-14,8],[-7,-4],[0,-10],[7,-4],[14,8],[10,14],[0,17]],BK,2.8,{j:.6});
 if(o.m=='smile')P([[-20,32],[0,38],[20,32],[13,46],[-13,46]],'#fff',2.8);else if(o.m=='o')el(0,38,10,o.mo||8,'#3a100e',2.8);else P([[-15,36],[0,35-(o.up||0)],[15,36]],0,3.6,{open:1,j:.5})}
// y is the desk edge: everything below it is hidden by the desk.
function boss(x,y,s,o={}){at(x,y,s,()=>{const br=sin(T*2)*2,hy=-268-br+(o.hy||0);
 P([[-215,40],[-232,-60],[-196,-160],[-120,-212],[-50,-226],[50,-226],[120,-212],[196,-160],[232,-60],[215,40]],SU,3.6,{shade(){g.fillStyle=SU2;g.beginPath();g.ellipse(-190,-40,95,220,.12,0,7);g.fill();ink(1.4,'rgba(255,255,255,.10)');for(let i=-9;i<10;i++){g.beginPath();g.moveTo(i*24,-230);g.lineTo(i*27,40);g.stroke()}}});
 P([[-52,-226],[52,-226],[66,-90],[40,40],[-40,40],[-66,-90]],'#f4efe4',3);P([[-64,-120],[-20,-60],[20,-60],[64,-120],[70,40],[-70,40]],SU2,3);for(let i=0;i<3;i++)el(0,-34+i*28,4,4,'#e8b84a',1.6);
 tie(0,-214,150);P([[-58,-228],[-92,-190],[-60,-150],[-84,-136],[-30,-30],[-48,-150]],SU,3.2);P([[58,-228],[92,-190],[60,-150],[84,-136],[30,-30],[48,-150]],SU,3.2);
 P([[120,-120],[150,-124],[156,-108],[128,-104]],'#e8b84a',2);
 at((o.hx||0),hy,1.06,()=>bossHead(o),o.hr||0);
 const L=o.lh||[-120,-6];limb([[-190,-120],[-236,-20],L],58,SU);limb([[lerp(-236,L[0],.86),lerp(-20,L[1],.86)],L],40,'#f4efe4');el(L[0]+14,L[1]+2,30,21,BK,3.4);
 const c=o.cup||[118,-120];limb([[190,-120],[c[0]+128,c[1]+90],[c[0]+44,c[1]+16]],58,SU);limb([[c[0]+62,c[1]+32],[c[0]+40,c[1]+14]],42,'#f4efe4');P([[c[0]+44,c[1]-8],[c[0]+66,c[1]+6],[c[0]+56,c[1]+30],[c[0]+36,c[1]+22]],'#e8b84a',2.6);
 if(!o.nocup)cup(c[0],c[1],1.05,o.steam??1);el(c[0]+26,c[1]+4,23,19,BK,3.4);if(o.post)o.post()},0,o.f||1)}

// ── Things ──────────────────────────────────────────────────────────────────
function watch(x,y,r,k,o={}){box(x-r*.13,y-r*1.32,r*.26,r*.34,'#b9912f',4);box(x-r*.2,y-r*1.44+(o.press||0)*r*.1,r*.4,r*.16,'#e8b84a',4);el(x,y,r*1.08,r*1.08,'#e8b84a',5);el(x,y,r*.93,r*.93,'#fbf6e9',4);
 g.fillStyle='rgba(179,38,30,.85)';g.beginPath();g.moveTo(x,y);g.arc(x,y,r*.8,-PI/2+k*2*PI,-PI/2+2*PI);g.fill();g.fillStyle='rgba(251,246,233,.72)';g.beginPath();g.arc(x,y,r*.8,0,7);g.fill();
 for(let i=0;i<60;i++){const a=i*PI/30;ink(i%5?r*.012:r*.032);g.beginPath();g.moveTo(x+cos(a)*r*.8,y+sin(a)*r*.8);g.lineTo(x+cos(a)*r*(i%5?.76:.7),y+sin(a)*r*(i%5?.76:.7));g.stroke()}
 if(r>120)for(let i=1;i<=12;i++){const a=i*PI/6-PI/2;txt(String(i*5),x+cos(a)*r*.56,y+sin(a)*r*.56,r*.13,INK,{w:700})}
 const a=k*2*PI-PI/2;ink(r*.045,'#b3261e');g.beginPath();g.moveTo(x-cos(a)*r*.16,y-sin(a)*r*.16);g.lineTo(x+cos(a)*r*.74,y+sin(a)*r*.74);g.stroke();el(x,y,r*.07,r*.07,INK,0)}
function rock(x,y,s,l1,l2,cr=0,r=0){at(x,y,s,()=>{P([[-205,-60],[-178,-108],[-70,-122],[60,-116],[180,-104],[212,-40],[204,60],[160,106],[20,116],[-140,108],[-204,64]],'#77706a',5,{shade(){g.fillStyle='#57514c';g.fillRect(-230,34,460,100);g.fillStyle='rgba(255,255,255,.16)';g.fillRect(-230,-130,460,32);hatch(-200,40,390,70,26)}});if(cr){P([[-60,-118],[-40,-70],[-66,-30]],0,3,{open:1});P([[150,-102],[128,-60]],0,3,{open:1})}
 txt(l1,0,l2?-26:0,42,'#fffdf6',{st:'#2a2522',sw:9});if(l2)txt(l2,0,26,42,'#fffdf6',{st:'#2a2522',sw:9})},r)}
function scrib(pts,k,seed=1,c='#6a655f'){ink(5.5,c);g.beginPath();const n=Math.floor(900*k);for(let i=0;i<n;i++){const u=i/900,[x0,y0,x1,y1,a]=pts,r=a*Math.sin(Math.min(1,u*1.6)*PI/2);const x=lerp(x0,x1,u)+cos(u*47+seed)*r*(.6+.5*sin(u*13)),y=lerp(y0,y1,u)+sin(u*39+seed*2)*r*(.7+.4*cos(u*17))+sin(i*.2+BO)*1.5;g[i?'lineTo':'moveTo'](x,y)}g.stroke()}
function bub(x,y,w,h,tx,ty,f,lines,sz,c=INK){rr(x-w/2,y-h/2,w,h,26,f,5);if(tx!=null){const bx=cl(tx,x-w/2+44,x+w/2-44),v=Math.abs(tx-x)>w/2+20,yy=ty>y?y+h/2:y-h/2;const q=v?[[x+Math.sign(tx-x)*w/2,y-16],[tx,ty],[x+Math.sign(tx-x)*w/2,y+16]]:[[bx-16,yy],[tx,ty],[bx+16,yy]];Q(q,f,5,{open:1,j:.4});Q([q[0],q[2]],0,7,{open:1,c:f,j:0})}lines.forEach((l,i)=>txt(l,x,y+(i-(lines.length-1)/2)*sz*1.12+2,sz,c))}
function pencils(x,y){box(x-14,y-34,28,34,'#a5482c',3);for(let i=0;i<3;i++)Q([[x-8+i*8,y-34],[x-14+i*13,y-66]],0,4,{open:1,c:['#e8b84a','#1f7a5a','#b3261e'][i]})}
