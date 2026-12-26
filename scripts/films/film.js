// VenturePrep films. Every frame is a pure function of time: window.frame(film, t).
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {SVGLoader} from 'three/addons/loaders/SVGLoader.js';
const Q=new URLSearchParams(location.search),FILM=Q.get('film')||'sim',PR=+(Q.get('pr')||1);
const LAND=Q.get('ar')==='L',W=LAND?960:540,H=LAND?540:960,OV=LAND?0:16;let SUB=0;
const se=document.getElementById('s'),oc=document.getElementById('c');se.className=LAND?'L':'P';se.style.width=W+'px';se.style.height=H+'px';
const OW=W+OV,OH=H+OV,acc=oc.getContext('2d');oc.width=OW*PR;oc.height=OH*PR;oc.style.width=OW+'px';oc.style.height=OH+'px';
const LG=await (await fetch('logo.json')).json(),DOTS=await (await fetch('land.json')).json();
await Promise.all(['800 40px Bric','500 40px DMS','700 40px DMS'].map(f=>document.fonts.load(f)));
const GREEN='#7ED957',INK='#0F1419',GREY='#6b7280';
// ── maths
const cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),lerp=(a,b,k)=>a+(b-a)*k,pr=(t,a,b)=>cl((t-a)/(b-a));
const io=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2,out=k=>1-Math.pow(1-k,4),inn=k=>k*k*k,back=k=>1+2.4*Math.pow(k-1,3)+1.4*Math.pow(k-1,2);
const V3=THREE.Vector3,Qn=THREE.Quaternion,E3=THREE.Euler;
let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
// ── renderer
const R=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});
R.setPixelRatio(PR);R.setSize(OW,OH,false);R.setClearColor('#fff');R.shadowMap.enabled=true;R.shadowMap.type=THREE.VSMShadowMap;
const S=new THREE.Scene();S.environment=new THREE.PMREMGenerator(R).fromScene(new RoomEnvironment(),.03).texture;S.environmentIntensity=.75;
const cam=new THREE.PerspectiveCamera(28,W/H,4,60),D=5/Math.tan(14*Math.PI/180);cam.position.z=D;cam.setViewOffset(W,H,0,0,OW,OH);
const sun=new THREE.DirectionalLight('#fff',1.55);sun.position.set(-5,9,12);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.radius=13;sun.shadow.blurSamples=14;sun.shadow.bias=-.0008;
Object.assign(sun.shadow.camera,{left:-10,right:10,top:9,bottom:-9,near:1,far:40});S.add(sun);
const wall=new THREE.Mesh(new THREE.PlaneGeometry(60,40),new THREE.ShadowMaterial({opacity:.05}));wall.material.depthWrite=false;wall.position.z=-4.6;wall.receiveShadow=true;S.add(wall);
const A=LAND?{x:4.1,y:0,s:1.08}:{x:0,y:-.78,s:.78};
const world=new THREE.Group();world.position.set(A.x,A.y,0);world.scale.setScalar(A.s);S.add(world);
// ── canvases
const cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=16;return t};
const rr=(x,a,b,w,h,r)=>{x.beginPath();x.roundRect(a,b,w,h,r)};
const T=(x,s,a,b,f,c=INK,al='left')=>{x.font=f;x.fillStyle=c;x.textAlign=al;x.fillText(s,a,b)};
const wrap=(x,s,w)=>{const o=[];let l='';for(const q of s.split(' ')){if(x.measureText(l+q).width>w&&l){o.push(l.trim());l=''}l+=q+' '}o.push(l.trim());return o};
const P2=k=>new Path2D(LG[k]);const PG=P2('g'),PV=P2('v'),PK=P2('k');
// ── the token: giraffe on one side, the logo's V on the other
const relief=(draw)=>{const n=1024,h=cv(n,n),x=h.getContext('2d');x.fillStyle='#000';x.fillRect(0,0,n,n);x.save();x.beginPath();x.arc(512,512,418,0,7);x.clip();x.fillStyle='#fff';draw(x);x.restore();
 const b=cv(n,n),y=b.getContext('2d');y.filter='blur(5px)';y.drawImage(h,0,0);y.filter='none';
 const d=y.getImageData(0,0,n,n).data,nm=cv(n,n),z=nm.getContext('2d'),o=z.createImageData(n,n),at=(i,j)=>d[(((j+n)%n)*n+((i+n)%n))*4]/255;
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){const dx=(at(i-1,j)-at(i+1,j))*7,dy=(at(i,j-1)-at(i,j+1))*-7,l=Math.hypot(dx,dy,1),p=(j*n+i)*4;o.data[p]=(dx/l*.5+.5)*255;o.data[p+1]=(dy/l*.5+.5)*255;o.data[p+2]=(1/l*.5+.5)*255;o.data[p+3]=255}z.putImageData(o,0,0);
 const c=cv(n,n),q=c.getContext('2d');q.fillStyle='#6fd046';q.fillRect(0,0,n,n);const m=cv(n,n),k=m.getContext('2d');k.drawImage(h,0,0);k.globalCompositeOperation='multiply';
 const im=x.getImageData(0,0,n,n),e=q.getImageData(0,0,n,n);for(let p=0;p<im.data.length;p+=4){const a=im.data[p]/255;e.data[p]=lerp(e.data[p],24,a);e.data[p+1]=lerp(e.data[p+1],74,a);e.data[p+2]=lerp(e.data[p+2],22,a)}q.putImageData(e,0,0);
 return{map:tex(c),normalMap:new THREE.CanvasTexture(nm)}};
const gir=x=>{x.translate(512,512);x.scale(.72,.72);x.translate(-3190,-520);x.fill(PG)},vee=x=>{x.translate(512,512);x.scale(.63,.63);x.translate(-368,-1290);x.fill(PV)};
const mat=o=>new THREE.MeshPhysicalMaterial({metalness:.3,roughness:.42,clearcoat:.3,clearcoatRoughness:.4,envMapIntensity:.62,...o});
const FA=mat({...relief(gir),normalScale:new THREE.Vector2(1,1)}),FB=mat({...relief(vee),normalScale:new THREE.Vector2(1,1)}),RIM=mat({color:'#6fd046'});
const prof=[[.86,.085],[.875,.12],[.97,.12],[1,.09],[1,-.09],[.97,-.12],[.875,-.12],[.86,-.085]].map(p=>new THREE.Vector2(...p));
const makeToken=()=>{const g=new THREE.Group(),i=new THREE.Group();g.add(i);const add=(q,m)=>{const e=new THREE.Mesh(q,m);e.castShadow=e.receiveShadow=true;i.add(e);return e};
 const r=add(new THREE.LatheGeometry(prof.slice().reverse(),96),RIM);r.rotation.x=Math.PI/2;
 const disc=new THREE.CircleGeometry(.875,96);const f=add(disc,FA);f.position.z=.085;const b=add(disc,FB);b.position.z=-.085;b.rotation.y=Math.PI;
 const rg=new THREE.InstancedMesh(new THREE.BoxGeometry(.018,.03,.13),new THREE.MeshStandardMaterial({color:'#62bb3b',roughness:.75,envMapIntensity:.4}),90),m=new THREE.Matrix4();for(let k=0;k<90;k++){const a=k/90*Math.PI*2;m.compose(new V3(Math.cos(a),Math.sin(a),0),new Qn().setFromEuler(new E3(0,0,a)),new V3(1,1,1));rg.setMatrixAt(k,m)}i.add(rg);return g};
const token=makeToken(),twins=[makeToken(),makeToken()];S.add(token,...twins);
// ── rounded slabs
const rshape=(w,h,r)=>{const s=new THREE.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.absarc(x+w-r,y+r,r,-Math.PI/2,0);s.lineTo(x+w,y+h-r);s.absarc(x+w-r,y+h-r,r,0,Math.PI/2);s.lineTo(x+r,y+h);s.absarc(x+r,y+h-r,r,Math.PI/2,Math.PI);s.lineTo(x,y+r);s.absarc(x+r,y+r,r,Math.PI,Math.PI*1.5);return s};
const slab=(w,h,r,d,m,bv=.03)=>{const g=new THREE.ExtrudeGeometry(rshape(w-2*bv,h-2*bv,r-bv),{depth:d-2*bv,bevelSize:bv,bevelThickness:bv,bevelSegments:5,curveSegments:24});g.translate(0,0,-d/2+bv);const e=new THREE.Mesh(g,m);e.castShadow=e.receiveShadow=true;return e};
const face=(w,h,r,c)=>{const g=new THREE.ShapeGeometry(rshape(w,h,r),24),p=g.attributes.position,u=g.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/w+.5,p.getY(i)/h+.5);const t=tex(c),m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:t,transparent:true}));m.t=t;
 const sh=new THREE.Mesh(g,new THREE.ShadowMaterial({opacity:.16}));sh.position.z=.004;sh.receiveShadow=true;m.add(sh);return m};
const card=(w,h,draw,px=200,d=.09,r=.16,edge='#dfe4e8')=>{px=Math.round(px*1.7);const g=new THREE.Group(),c=cv(w*px,h*px);const x=c.getContext('2d');x.scale(px/100,px/100);const f=face(w-.02,h-.02,r,c);f.position.z=d/2+.004;g.add(slab(w,h,r,d,new THREE.MeshStandardMaterial({color:edge,roughness:.6}),.02),f);g.paint=t=>{x.clearRect(0,0,w*100,h*100);x.fillStyle='#fff';x.fillRect(0,0,w*100,h*100);draw(x,t,w*100,h*100);f.t.needsUpdate=true};g.paint(0);return g};
// ── phone
const phone=new THREE.Group(),SW=700,SH=1480,sc=cv(SW*2.2,SH*2.2),sx=sc.getContext('2d');sx.scale(2.2,2.2);
phone.add(slab(3.66,7.56,.62,.36,new THREE.MeshPhysicalMaterial({color:'#1b232b',metalness:.75,roughness:.28,clearcoat:.4}),.07));
{const bz=new THREE.Mesh(new THREE.ShapeGeometry(rshape(3.56,7.46,.57),24),new THREE.MeshBasicMaterial({color:'#05070a'}));bz.position.z=.181;phone.add(bz);
 const bk=card(2.2,2.2,(x)=>{x.fillStyle='#1b232b';x.fillRect(0,0,220,220);x.save();x.translate(110,110);x.scale(.12,.12);x.translate(-368,-1290);x.fillStyle=GREEN;x.fill(PV);x.restore()},200,.01,.3,'#1b232b');bk.rotation.y=Math.PI;bk.position.z=-.183;phone.add(bk);
 const cb=slab(1.25,1.25,.34,.1,new THREE.MeshPhysicalMaterial({color:'#222c36',metalness:.6,roughness:.3}));cb.position.set(.95,2.75,-.22);phone.add(cb);for(const[a,b]of[[.68,3.02],[1.22,3.02],[.68,2.48]]){const l=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,.08,40),new THREE.MeshPhysicalMaterial({color:'#05070a',roughness:.08,clearcoat:1}));l.rotation.x=Math.PI/2;l.position.set(a,b,-.29);phone.add(l)}}
const screen=face(3.4,7.3,.5,sc);screen.position.z=.186;phone.add(screen);world.add(phone);
// ── the homepage knot of points; the token pushes it the way the cursor does
const N=26000,kn=new THREE.TorusKnotGeometry(1.8,.6,400,64),kp=kn.attributes.position,pos=new Float32Array(N*3),col=new Float32Array(N*3),tgt=new Float32Array(N*3),rn=new Float32Array(N);
{const h=cv(331,200),x=h.getContext('2d');x.scale(1/12,1/12);x.fill(PG);const d=x.getImageData(0,0,331,200).data,ok=[];for(let i=0;i<331*200;i++)if(d[i*4+3]>128)ok.push([i%331,i/331|0]);const c=new THREE.Color();
 for(let i=0;i<N;i++){const v=(rnd()*kp.count)|0;pos.set([kp.getX(v),kp.getY(v),kp.getZ(v)],i*3);const o=ok[(rnd()*ok.length)|0];tgt.set([o[0]+rnd(),o[1]+rnd(),0],i*3);rn[i]=rnd();const r=rnd();c.set(r>.72?GREEN:r>.42?'#0f1419':'#c3c8cf');col.set([c.r,c.g,c.b],i*3)}}
const pg=new THREE.BufferGeometry();for(const[n,a,k]of[['position',pos,3],['color',col,3],['tgt',tgt,3],['rn',rn,1]])pg.setAttribute(n,new THREE.BufferAttribute(a,k));
const pm=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{tok:{value:new V3()},push:{value:1},form:{value:0},op:{value:.4},sz:{value:H*PR*.0024},rot:{value:0},ctr:{value:new V3()},sc:{value:1},lg:{value:new THREE.Vector4()},wave:{value:0},tm:{value:0}},
 vertexShader:`
#define TXT ${LAND?'smoothstep(-.5,-2.5,p.x)':'(smoothstep(2.0,2.9,p.y)*smoothstep(5.4,4.6,p.y))'}
attribute vec3 color,tgt;attribute float rn;uniform vec3 tok,ctr;uniform vec4 lg;uniform float push,form,sz,rot,sc,wave,tm;varying vec3 vc;varying float va;
 void main(){vc=color;float a=rot,b=rot*.35;vec3 p=position;p=vec3(cos(a)*p.x+sin(a)*p.z,p.y,-sin(a)*p.x+cos(a)*p.z);p=vec3(p.x,cos(b)*p.y-sin(b)*p.z,sin(b)*p.y+cos(b)*p.z);p=p*sc+ctr;p.z=min(p.z,-2.1);
 vec2 d=p.xy-tok.xy;float l=length(d)+.001;p.xy+=d/l*push*exp(-l*l*.32)*(1.1+rn);p.xy+=d/l*wave*sin(l*3.2-tm*9.)*.2*exp(-l*.25);
 vec3 g=vec3(lg.x+tgt.x*lg.z,lg.y-tgt.y*lg.z,0.2);float f=smoothstep(0.,1.,clamp(form*1.7-rn*.7,0.,1.));p=mix(p,g,f)+vec3(sin(rn*40.),cos(rn*70.),0.)*sin(f*3.14159)*.7;va=1.-.65*(1.-f)*TXT;
 vec4 m=modelViewMatrix*vec4(p,1.);gl_PointSize=sz*(20./-m.z)*(.75+rn*.7);gl_Position=projectionMatrix*m;}`,
 fragmentShader:`uniform float op;varying vec3 vc;varying float va;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(vc,op*va*smoothstep(.5,.3,d));
 #include <colorspace_fragment>
 }`});
const knot=new THREE.Points(pg,pm);knot.frustumCulled=false;knot.renderOrder=-1;S.add(knot);
// ── text
const tl=document.getElementById('t');
const letters=(a,b,cls='')=>{const e=document.createElement('div');e.className='h '+cls;const sp=s=>[...s].map(c=>c==='|'?'<br>':`<i>${c===' '?'&nbsp;':c}</i>`).join('');e.innerHTML=sp(a)+(b?`<i>&nbsp;</i><span class=g>${sp(b)}</span>`:'');tl.append(e);return[...e.querySelectorAll('i')]};
const div=(c,h='')=>{const e=document.createElement('div');e.className=c;e.innerHTML=h;tl.append(e);return e};
const showH=(L,t,a,b,dir)=>{const x=inn(pr(t,b-.28,b));L.forEach((e,i)=>{const k=pr(t,a+i*.045,a+i*.045+.42),o=out(k),on=k>0&&t<b;e.style.visibility=on?'visible':'hidden';if(!on)return;e.style.opacity=Math.min(1,k*2.2)*(1-x);e.style.filter=o<.98||x>0?`blur(${((1-o)*1.5+x*1.2).toFixed(2)}cqh)`:'none';e.style.transform=`translate(${(x*dir[0]).toFixed(2)}cqh,${((1-back(k))*4.5+x*dir[1]).toFixed(2)}cqh)`})};
const showS=(e,t,a,b)=>{const o=out(pr(t,a,a+.5))*(1-pr(t,b-.25,b));e.style.opacity=o;e.style.filter=o<.98?`blur(${((1-o)*1).toFixed(2)}cqh)`:'none';e.style.transform=`translateY(${(1-out(pr(t,a,a+.5)))*1.6}cqh)`};
// ── end lockup
const lw=LAND?96:47.5,lh=lw*200/331,lx=(W/H*100-lw)/2,ly=LAND?13:33,VB=`0 0 ${LG.W*12} ${LG.H*12}`;
tl.insertAdjacentHTML('beforeend',`<svg id=logo viewBox="${VB}" style="left:${lx}cqh;top:${ly}cqh;width:${lw}cqh;height:${lh}cqh"><defs><clipPath id=wv><polygon id=pv /></clipPath><clipPath id=wk><polygon id=pk /></clipPath></defs><g id=gg><path d="${LG.g}" fill-rule=evenodd /></g><g clip-path="url(#wk)"><path d="${LG.k}" fill="#212224" fill-rule=evenodd /></g><g clip-path="url(#wv)"><path d="${LG.v}" fill="${GREEN}" fill-rule=evenodd /></g></svg>`);
const $=i=>document.getElementById(i),u=v=>v/10,GC=[3420/12,100];// giraffe centre in logo px
const gw=[(lx+GC[0]/331*lw)/10-W/H*5,5-(ly+GC[1]/200*lh)/10];pm.uniforms.lg.value.set(lx/10-W/H*5,5-ly/10,lw/10/331,0);
const wipe=(id,x0,x1,k)=>{const x=lerp(x0-900,x1+900,k);$(id).setAttribute('points',`-2000,-500 ${x+900},-500 ${x-300},2900 -2000,2900`)};
const lockup=(t,T0)=>{const s=out(pr(t,T0,T0+.7)),on=t>=T0;$('logo').style.visibility=on?'visible':'hidden';if(!on)return;const c=new THREE.Color(GREEN).lerp(new THREE.Color('#d2d2d2'),io(pr(t,T0+.75,T0+1.5)));
 const z=lerp(.42,1,back(pr(t,T0,T0+.65))),sxk=Math.sin(s*Math.PI/2);$('gg').setAttribute('transform',`translate(3420 1200) scale(${Math.max(.01,z*sxk)} ${z}) translate(-3420 -1200)`);$('gg').firstChild.setAttribute('fill','#'+c.getHexString());wipe('pv',0,720,io(pr(t,T0+.7,T0+1.25)));wipe('pk',450,3750,io(pr(t,T0+.95,T0+2.1)))};
// ── token path: holds, with moves between them
const q0=new Qn(),tmp=new V3();
const poseOf=(k,t)=>{const p=new V3(...(typeof k.p==='function'?k.p(t):k.p)),q=new Qn().setFromEuler(new E3(...(typeof k.r==='function'?k.r(t):k.r||[0,0,0])));let s=(typeof k.s==='function'?k.s(t):k.s??1);const o=k.on;if(o==='abs')return{p,q,s};const par=o||world;par.updateWorldMatrix(true,false);p.applyMatrix4(par.matrixWorld);par.getWorldQuaternion(q0);q.premultiply(q0);return{p,q,s:s*A.s}};
const track=(K,t)=>{let i=0;while(i<K.length-1&&t>=K[i+1].a)i++;const a=K[i],b=K[i+1];if(!b||t<=a.b)return poseOf(a,t);const m=pr(t,a.b,b.a),e=(b.e||io)(m),x=poseOf(a,t),y=poseOf(b,t);x.p.lerp(y.p,e);if(b.arc){x.p.x+=b.arc[0]*Math.sin(Math.PI*e);x.p.y+=b.arc[1]*Math.sin(Math.PI*e);x.p.z+=(b.arc[2]||0)*Math.sin(Math.PI*e)}x.q.slerp(y.q,e);if(b.spin)x.q.multiply(new Qn().setFromAxisAngle(tmp.set(...b.spin[0]).normalize(),b.spin[1]*2*Math.PI*e));x.s=lerp(x.s,y.s,e);return x};
const put=(o,p)=>{o.position.copy(p.p);o.quaternion.copy(p.q);o.scale.setScalar(p.s);o.visible=p.s>.01};
// visible between a and b, arriving from and leaving to an offset
const move=(o,t,a,b,f,g,rf=[0,0,0],rg=[0,0,0],base=[0,0,0],rb=[0,0,0],da=.8,db=.6)=>{const i=io(pr(t,a,a+da)),x=inn(pr(t,b-db,b));o.visible=t>=a&&t<b;for(const[k,n]of[['x',0],['y',1],['z',2]]){o.position[k]=base[n]+f[n]*(1-i)+g[n]*x;o.rotation[k]=rb[n]+rf[n]*(1-i)+rg[n]*x}};
const G=()=>{const g=new THREE.Group();world.add(g);return g};
// ── screen furniture
const status=(x,c='#fff')=>{x.fillStyle=c;x.fillRect(0,0,SW,SH);T(x,'9:41',78,76,'700 30px DMS');x.fillStyle=INK;rr(x,572,52,46,24,7);x.fill();rr(x,522,60,8,16,2);x.fill();rr(x,534,54,8,22,2);x.fill();rr(x,546,48,8,28,2);x.fill();x.fillStyle='#000';rr(x,250,34,200,58,29);x.fill()};
const title=(x,a,b)=>{T(x,a,50,176,'800 44px Bric');if(b)T(x,b,50,220,'500 25px DMS',GREY)};
const bub=(x,s,y,me,o=1,who)=>{x.save();x.globalAlpha=o;x.translate(0,(1-o)*24);x.font='600 31px DMS';const L=wrap(x,s,430),w=Math.max(...L.map(l=>x.measureText(l).width),who?x.measureText(who).width*.8:0)+56,h=L.length*41+(who?80:46),X=me?SW-44-w:44;x.fillStyle=me?INK:'#f1f3f5';rr(x,X,y,w,h,30);x.fill();if(who)T(x,who,X+28,y+42,'600 23px DMS',GREY);L.forEach((l,i)=>T(x,l,X+28,y+(who?84:52)+i*41-6,'600 31px DMS',me?'#fff':INK));x.restore();return h};
const FX={};
// ════════ film 1: Pitch Simulator ════════
const Qs=['“Where are you on revenue today?”','“How fast is it growing?”','“What does a customer cost you?”'];
FX.sim=()=>{const END=17.9,DUR=21.8;
 const hk=letters('You get one|first meeting.','','hook'),h=[['Say',1.75,5.1,[0,-14]],['Defend',5.05,8.7,[-26,0]],['Score',8.65,12.35,[0,14]],['Fix',12.3,15.75,[-26,0]],['Nail',15.7,END-.35,[0,14]]].map(q=>[letters(q[0],'it.'),...q.slice(1)]);
 const s=[['Out loud, to a practice investor.',2.2,5.05],['They ask what investors ask.',5.5,8.65],['See where you lost the room.',9.1,12.3],['Swap the weak line for a strong one.',12.75,15.7],['Then walk in ready.',16.1,END-.35]].map(q=>[div('sub',q[0]),q[1],q[2]]),ex=div('ex','Example'),tg=div('tag','Practise before it counts.<br><span class=url>ventureprepservices.com</span>');tg.style.top=(ly+lh+(LAND?4:4.5))+'cqh';
 // questions that come off the screen
 const qc=Qs.map((q,i)=>{const c=card(4.5,1.12,(x,t,w,h)=>{x.fillStyle='#fff';x.fillRect(0,0,w,h);T(x,'Investor',30,40,'600 17px DMS',GREY);T(x,q,30,80,'700 23.5px DMS')},200,.1,.26);world.add(c);return c});
 // score stacks of little tokens
 const AR=[['Traction',60],['Customers',80],['Unit cost',40],['Team',70],['Market',50],['Round',60]],tot=AR.reduce((n,a)=>n+a[1]/10,0),stk=new THREE.InstancedMesh(new THREE.CylinderGeometry(.215,.215,.115,40).rotateX(Math.PI/2),mat({color:'#fff',clearcoat:.2}),tot);stk.castShadow=stk.receiveShadow=true;phone.add(stk);const cc=new THREE.Color();{let n=0;AR.forEach((a,i)=>{for(let j=0;j<a[1]/10;j++)stk.setColorAt(n++,cc.set(a[1]<50?'#e8691f':j%2?'#58b334':'#66c93d'))})}
 // the answer card the token rolls across
 const OLD='We’re at $9,000 a month and growing really fast.',NEW='$9,000 a month, up from $5,000 in June, from pharmacies referring pharmacies.';const RX=t=>lerp(-4.3,4.6,io(pr(t,12.95,14.75)));
 const an=card(5.5,4.3,(x,t,w,h)=>{const k=pr(t,14.6,15);T(x,k>.5?'A stronger answer':'Your answer',40,58,'700 24px DMS',k>.5?'#3a821e':GREY);const cx=w/2+RX(t)*100;const block=(q,c,a,b)=>{x.save();x.beginPath();x.rect(a,80,b-a,h);x.clip();x.font='700 40px DMS';wrap(x,q,w-80).forEach((l,i)=>T(x,l,40,136+i*54,'700 40px DMS',c));x.restore()};block(NEW,INK,0,cx);block(OLD,'#9aa1ab',cx,w);
  const L=['Weak','Thin','OK','Good','Excellent'],lv=k>0?lerp(3,5,k):3;for(let i=0;i<5;i++){x.beginPath();x.arc(54+i*38,h-46,12,0,7);x.fillStyle=i<Math.floor(lv+.01)?(k>0?'#4da828':'#e2a33a'):'#e5e7eb';x.fill()}T(x,L[Math.floor(lv+.01)-1],250,h-37,'700 26px DMS')},200,.14,.3);world.add(an);
 const scr=(x,t)=>{if(t<1.3){status(x);return}
  if(t<8.75){status(x);title(x,'Pitch Simulator','Practice meeting · Seed');const k=pr(t,2.7,4.5),say='We help pharmacies in Kisumu restock in a day.';const a=pr(t,1.9,2.3);bub(x,'Tell me what you do.',290,false,a,'Investor (fictional)');if(k>0)bub(x,say.slice(0,Math.ceil(say.length*k)),440,true,1);
   if(t<5.4){const v=pr(t,2.3,2.7)*(1-pr(t,4.6,4.95));for(let i=0;i<41;i++){const g=Math.exp(-Math.pow((i-20)/11,2)),hh=8+g*150*v*Math.abs(Math.sin(i*1.7+t*9)*Math.cos(i*.6-t*6));x.fillStyle=i%3?'#7ED957':'#4da828';rr(x,58+i*14.4,890-hh/2,8,hh,4);x.fill()}T(x,t>4.6?'Sent':'Listening…',350,1400,'600 27px DMS',GREY,'center')}
   else{x.globalAlpha=pr(t,5.4,5.9);T(x,Math.ceil(60-pr(t,5.6,8.6)*24)+'s to answer',50,1330,'700 27px DMS',GREY);x.fillStyle='#e5e7eb';rr(x,50,1354,600,10,5);x.fill();x.fillStyle=INK;rr(x,50,1354,600*(1-pr(t,5.6,8.6)*.4),10,5);x.fill();x.globalAlpha=1}return}
  if(t<12.6){status(x);title(x,'How they scored you','Example · Seed meeting');const n=Math.round(62*out(pr(t,9.5,11)));T(x,String(n),50,400,'800 150px Bric');T(x,'out of 100',n>9?232:150,396,'600 30px DMS',GREY);AR.forEach((a,i)=>{T(x,a[0],96+i*102,1128,'600 19.5px DMS',a[1]<50?'#c2410c':GREY,'center');T(x,String(a[1]),96+i*102,1164,'800 27px DMS',a[1]<50?'#c2410c':INK,'center')});const f=pr(t,11,11.4);x.globalAlpha=f;x.fillStyle='#fff3ea';rr(x,44,1220,612,150,26);x.fill();T(x,'Where you lost them',74,1272,'700 27px DMS','#c2410c');T(x,'What it costs to win a customer.',74,1318,'500 27px DMS');x.globalAlpha=1;return}
  status(x);title(x,'Your next run','Example · Seed meeting');const k=out(pr(t,16,16.9)),n=Math.round(lerp(62,78,k));x.lineWidth=34;x.lineCap='round';x.strokeStyle='#eceff1';x.beginPath();x.arc(350,640,210,0,7);x.stroke();x.strokeStyle=GREEN;x.beginPath();x.arc(350,640,210,-Math.PI/2,-Math.PI/2+Math.PI*2*n/100);x.stroke();T(x,String(n),350,690,'800 150px Bric',INK,'center');T(x,'+16 since last time',350,955,'700 32px DMS','#3a821e','center');x.globalAlpha=pr(t,16.5,16.9);x.fillStyle='#eefbe6';rr(x,110,1020,480,92,46);x.fill();T(x,'They’re interested',350,1077,'700 32px DMS','#2d661a','center');x.globalAlpha=1};
 const K=[{a:0,b:.95,on:'abs',p:t=>LAND?[lerp(1.2,3,out(pr(t,0,.9))),lerp(1.1,2.4,Math.sin(pr(t,0,.95)*Math.PI*.55)),3]:[lerp(-1.1,-.1,out(pr(t,0,.9))),lerp(-.6,1.15,Math.sin(pr(t,0,.95)*Math.PI*.55)),3],r:t=>[t*8.2-.5,.35,t*1.2],s:t=>lerp(LAND?1.9:1.45,.9,io(pr(t,0,.95)))},
  {a:1.42,b:1.5,on:phone,p:[0,3.3,-.25],r:[1.2,0,0],s:.4,e:inn},{a:2.1,b:4.85,on:phone,p:t=>[0,-2.05,.34+.05*Math.sin(t*9)],r:t=>[0,0,0],s:t=>.78+.05*Math.abs(Math.sin(t*9))*(t>2.3&&t<4.6),e:out,arc:[0,0,.9]},
  {a:5.65,b:5.75,p:[-2.25,2.35,1.9],r:[0,.2,0],s:.5,spin:[[0,1,0],1]},{a:6.4,b:6.5,p:[2.2,.72,1.9],r:[0,-.2,0],s:.5,spin:[[0,1,0],1],arc:[0,.7,.6]},{a:7.15,b:8.1,p:[-2.25,-.9,1.9],r:t=>[0,Math.sin(t*3)*.2,0],s:.5,spin:[[0,1,0],1],arc:[0,.7,.6]},
  {a:9.15,b:11.75,on:phone,p:t=>[1.05,1.62,.42],r:[0,0,0],s:.52,spin:[[1,0,0],2],arc:[0,1.4,1.5]},
  {a:12.95,b:14.8,p:t=>[RX(t),-.02,.62],r:t=>[0,0,-RX(t)/1.28],s:1.28,spin:[[0,1,0],1],arc:[0,1,1]},
  {a:16.0,b:16.75,on:phone,p:[0,-2.75,.5],r:[0,0,0],s:.62,spin:[[0,1,0],1],arc:[0,1.6,1]},
  {a:END-.85,b:END-.7,on:'abs',p:[0,.6,2],r:[0,0,0],s:1.25,spin:[[0,1,0],1]},
  {a:END-.12,b:DUR,on:'abs',p:[gw[0],gw[1],1],r:[0,Math.PI/2,0],s:LAND?1.25:.8,spin:[[0,1,0],1]}];
 return{DUR,END,K,cuts:[[0,1.7,'Hook'],[1.7,5.1,'Say it'],[5.1,8.7,'Defend it'],[8.7,12.35,'Score it'],[12.35,15.75,'Fix it'],[15.75,17.6,'Nail it'],[17.6,DUR,'Logo']],run(t){
  showH(hk,t,.05,1.7,[0,-12]);h.forEach(q=>showH(q[0],t,q[1],q[2],q[3]));s.forEach(q=>showS(...[q[0],t,q[1],q[2]]));ex.style.opacity=pr(t,2.3,2.7)*(1-pr(t,17.1,17.3));showS(tg,t,END+1.7,99);
  // phone
  phone.visible=t<12.7||(t>15.4&&t<17.9);const w=Math.sin(t*1.1)*.03;
  if(t<5.1){const k=io(pr(t,.9,2.05));phone.position.set(lerp(LAND?-.6:.55,0,k),lerp(-3.3,-.1,k),lerp(4.4,0,k));phone.rotation.set(lerp(-.32,-.04,k),lerp(-.3,-.2,k)+w,lerp(-.12,.03,k))}
  else if(t<8.9){const k=io(pr(t,5.1,5.9));phone.position.set(0,lerp(-.1,-.2,k),lerp(0,-1.3,k));phone.rotation.set(lerp(-.04,-.12,k),lerp(-.2,.3,k)+w,lerp(.03,-.05,k));const z=io(pr(t,8.5,9.3));phone.rotation.x=lerp(phone.rotation.x,-.86,z);phone.rotation.z=lerp(phone.rotation.z,-.42,z);phone.position.y=lerp(phone.position.y,-.35,z);phone.rotation.y=lerp(phone.rotation.y,0,z)}
  else if(t<15.2){const z=io(pr(t,8.5,9.3)),x=inn(pr(t,12.05,12.65));phone.position.set(-x*(LAND?16:9),lerp(-.2,-.35,z),lerp(-1.3,-.4,z));phone.rotation.set(lerp(-.12,-.86,z),lerp(.3,0,z)+w,lerp(-.05,-.42,z)+x*.4)}
  else{const k=out(pr(t,15.45,16.35)),x=inn(pr(t,17.05,17.65));phone.position.set((1-k)*(LAND?9:6),-.2-x*11,0);phone.rotation.set(-.05-x*.5,lerp(Math.PI*1.35,-.18,k)+w,.03+x*.2)}
  phone.updateMatrixWorld(true);if(!SUB){scr(sx,t);screen.t.needsUpdate=true};
  qc.forEach((c,i)=>{const a=5.45+i*.75,k=back(pr(t,a,a+.55)),x=inn(pr(t,8.3+i*.06,8.75+i*.06));c.visible=t>=a&&x<1;c.position.set((i%2?-.2:.2)-x*0,1.55-i*1.6-x*0,lerp(-.8,1.15,k)-x*2.2);c.rotation.set(0,(i%2?.16:-.16),(i%2?.02:-.02));c.scale.setScalar(Math.max(.01,Math.min(k,1.1)*(1-x)))});
  {let n=0;const m=new THREE.Matrix4();stk.visible=t>8.9&&t<12.9;AR.forEach((a,i)=>{for(let j=0;j<a[1]/10;j++){const d=9.35+i*.1+j*.11,k=pr(t,d,d+.38),z=.25+j*.118+(1-k*k)*4;m.makeTranslation(-1.234+i*.4954,-1.52,z);if(k<=0)m.makeScale(0,0,0);stk.setMatrixAt(n++,m)}});stk.instanceMatrix.needsUpdate=true}
  move(an,t,12.25,15.85,[LAND?14:8,0,0],[0,9,0],[0,.9,.1],[-.4,0,.1],[0,0,0],[-.04,-.14+w,.015],.85,.65);if(an.visible&&!SUB)an.paint(t);
 }}};
// ════════ film 2: Data Room ════════
FX.room=()=>{const END=18.75,DUR=22.7;
 const hk=letters('“Send me your|data room.”','','hook'),h=[['Pack',1.75,5.2,[0,14]],['Lock',5.15,8.7,[0,-14]],['Share',8.65,12.4,[-26,0]],['Track',12.35,16,[0,14]],['Time',15.95,END-.35,[0,14]]].map(q=>[letters(q[0],'it.'),...q.slice(1)]);
 const s=[['Deck, model, cap table. One room.',2.2,5.15],['You decide how it opens.',5.6,8.65],['One link per investor.',9.1,12.35],['See who opened it and what they read.',12.8,15.95],['Follow up while they’re reading.',16.4,END-.35]].map(q=>[div('sub',q[0]),q[1],q[2]]),ex=div('ex','Example'),tg=div('tag','One link. You see the rest.<br><span class=url>ventureprepservices.com</span>');tg.style.top=(ly+lh+(LAND?4:4.5))+'cqh';
 // the ask, as a message on the phone
 const msg=(x,o)=>{x.globalAlpha=o;x.fillStyle='#f1f3f5';rr(x,44,250,612,190,40);x.fill();x.fillStyle=INK;x.beginPath();x.arc(108,345,36,0,7);x.fill();T(x,'S',108,358,'800 36px Bric','#fff','center');T(x,'Savanna Seed Partners',166,318,'700 30px DMS');T(x,'Liked the call. Can you send',166,362,'500 28px DMS',GREY);T(x,'me your data room?',166,398,'500 28px DMS',GREY);x.globalAlpha=1};
 const scr=(x,t)=>{status(x);if(t<4){msg(x,out(pr(t,-.2,.3)));return}title(x,'Activity','Example room');const N=[['Opened your data room','Savanna Seed Partners · just now'],['Read Financials for 4 min','Savanna Seed Partners'],['Shared with a colleague','Savanna Seed Partners']];N.forEach((n,i)=>{const o=out(pr(t,16.2+i*.28,16.6+i*.28)),y=280+i*170;x.globalAlpha=o;x.save();x.translate(0,(1-o)*50);x.fillStyle='#f6f7f8';rr(x,44,y,612,144,32);x.fill();x.fillStyle=i?'#cdeec0':GREEN;x.beginPath();x.arc(108,y+72,30,0,7);x.fill();T(x,n[0],164,y+66,'700 30px DMS');T(x,n[1],164,y+104,'500 24px DMS',GREY);x.restore()});x.globalAlpha=out(pr(t,16.95,17.2));x.fillStyle=INK;rr(x,44,1190,612,110,55);x.fill();T(x,'Write the follow-up',350,1257,'700 34px DMS','#fff','center');x.globalAlpha=1};
 // folder + documents
 const fold=G(),navy=new THREE.MeshPhysicalMaterial({color:'#1a232c',roughness:.42,metalness:.15,clearcoat:.35});const bkp=slab(5,3.7,.3,.14,navy);bkp.position.z=-.35;const tab=slab(1.9,.8,.24,.14,navy);tab.position.set(-1.45,1.95,-.35);const fr=new THREE.Group(),fs=slab(5,3.35,.3,.16,navy);fs.position.y=1.675;fr.add(fs);fr.position.set(0,-1.85,.05);fold.add(bkp,tab,fr);
 const lines=(x,y,n,w)=>{for(let i=0;i<n;i++){x.fillStyle='#e5e7eb';rr(x,26,y+i*24,(i%3==2?.6:1)*w,10,5);x.fill()}};
 const dk=[['Pitch deck',(x,w)=>{x.fillStyle=GREEN;rr(x,26,84,w-52,92,12);x.fill();lines(x,200,3,w-52)}],['Financial model',(x,w)=>{[40,62,54,88,110].forEach((b,i)=>{x.fillStyle=i==4?'#4da828':'#bfeaa9';rr(x,30+i*50,200-b,34,b,6);x.fill()});lines(x,222,2,w-52)}],['Cap table',(x,w)=>{x.lineWidth=26;[[0,.58,INK],[.58,.82,GREEN],[.82,1,'#cbd5dc']].forEach(([a,b,c])=>{x.strokeStyle=c;x.beginPath();x.arc(w/2,150,50,a*6.283-1.57,b*6.283-1.57);x.stroke()});lines(x,232,2,w-52)}],['Incorporation',(x,w)=>{lines(x,90,5,w-52);x.strokeStyle='#4da828';x.lineWidth=5;x.beginPath();x.arc(w-70,238,28,0,7);x.stroke()}]].map(([n,f],i)=>{const c=card(2.9,3.4,(x,t,w)=>{T(x,n,26,54,'800 27px Bric');f(x,w)},200,.05,.14);fold.add(c);return c});
 // locks
 const TG=[['Ask for their email'],['Require an NDA'],['Downloads off']].map(([n],i)=>{const on=6.35+i*.62,c=card(4.6,.92,(x,t,w,h)=>{const k=io(pr(t,on,on+.22));T(x,n,30,57,'700 28px DMS');x.fillStyle=k>.5?'#4da828':'#d1d5db';rr(x,w-108,22,80,48,24);x.fill();x.fillStyle='#fff';x.beginPath();x.arc(lerp(w-84,w-52,k),46,19,0,7);x.fill()},200,.1,.24);c.on=on;world.add(c);return c});
 // globe
 const RG=3.05,gl=G(),ball=new THREE.Mesh(new THREE.SphereGeometry(RG,96,64),new THREE.MeshPhysicalMaterial({color:'#fbfcfb',roughness:.55,clearcoat:.2}));ball.castShadow=true;gl.add(ball);const ll=(lo,la,r=RG)=>{const a=lo*Math.PI/180,b=la*Math.PI/180;return new V3(r*Math.cos(b)*Math.sin(a),r*Math.sin(b),r*Math.cos(b)*Math.cos(a))};
 const dt=new THREE.InstancedMesh(new THREE.CircleGeometry(.037,12),new THREE.MeshBasicMaterial(),DOTS.length);{const m=new THREE.Matrix4(),c=new THREE.Color();DOTS.forEach(([lo,la],i)=>{const p=ll(lo,la,RG+.012);m.compose(p,new Qn().setFromUnitVectors(new V3(0,0,1),p.clone().normalize()),new V3(1,1,1));dt.setMatrixAt(i,m);const af=la<37&&la>-36&&lo>-19&&lo<52&&!(la>12&&lo>43)&&!(la>30&&lo>33);dt.setColorAt(i,c.set(af?'#58bb33':'#cfd5da'))})}gl.add(dt);
 const NB=[36.8,-1.3],CT=[[3.4,6.5,'Lagos'],[-.1,51.5,'London'],[31.2,30,'Cairo']],arcs=CT.map(c=>{const a=ll(...NB,RG+.03),b=ll(c[0],c[1],RG+.03),mid=a.clone().add(b).normalize().multiplyScalar(RG+.55+a.distanceTo(b)*.32),cu=new THREE.QuadraticBezierCurve3(a,mid,b),g=new THREE.TubeGeometry(cu,80,.028,8),m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:'#2d661a'}));gl.add(m);m.cu=cu;m.n=g.index.count;return m});
 const chips=[['Fund in Lagos'],['Angel in London'],['DFI in Cairo']].map(([n])=>{const c=card(2.3,.68,(x,t,w,h)=>{x.fillStyle=GREEN;x.beginPath();x.arc(32,34,11,0,7);x.fill();T(x,n,54,42,'700 22px DMS')},200,.07,.24);world.add(c);return c});
 // slides, risen by reading time
 const PG_=[['Cover',12],['Problem',24],['Product',38],['Traction',102],['Market',30],['Financials',240],['Ask',56]],bars=G(),BW=.74,bx=i=>(i-3)*.86,bh=v=>.35+v/240*3.5;const brs=PG_.map((p,i)=>{const g=new THREE.Group(),b=slab(BW,1,.1,.5,mat({color:i==5?'#7ED957':i==3?'#a6e58a':'#c4d6bd',metalness:.05}),.02);b.geometry.translate(0,.5,0);b.position.x=bx(i);const l=card(.84,.5,(x,t,w)=>{T(x,p[0],w/2,20,'600 15px DMS',INK,'center');T(x,p[1]<60?p[1]+'s':Math.floor(p[1]/60)+'m '+(p[1]%60?p[1]%60+'s':''),w/2,41,'700 16px DMS',i==5?'#3a821e':GREY,'center')},320,.02,.06,'#fff');l.position.set(bx(i),-.36,.3);bars.add(b,l);g.b=b;return g});
 const topAt=(i,t)=>bh(PG_[i][1])*back(pr(t,12.75+i*.09,13.35+i*.09));
 const hop=t=>{const T0=13.2,st=.27,n=cl((t-T0)/st,0,5),i=Math.min(4,Math.floor(n)),f=n>=5?1:n-i,a=n>=5?5:i,b=n>=5?5:i+1;const y=lerp(topAt(a,t),topAt(b,t),Math.pow(f,topAt(b,t)>topAt(a,t)?.3:2.5))+Math.sin(f*Math.PI)*(n>=5?0:.7);return[lerp(bx(a),bx(b),f),y-1.9+.46,.05]};
 const K=[{a:0,b:.95,on:'abs',p:t=>LAND?[lerp(1.2,3,out(pr(t,0,.9))),lerp(1.1,2.4,Math.sin(pr(t,0,.95)*Math.PI*.55)),3]:[lerp(-1.1,-.1,out(pr(t,0,.9))),lerp(-.6,1.15,Math.sin(pr(t,0,.95)*Math.PI*.55)),3],r:t=>[t*8.2-.5,.35,t*1.2],s:t=>lerp(LAND?1.9:1.45,.9,io(pr(t,0,.95)))},
  {a:1.95,b:3.5,p:t=>[0,(LAND?3.35:2.75)+Math.sin(t*3)*.08,1],r:t=>[0,Math.sin(t*2.4)*.35,0],s:.62,spin:[[0,1,0],1]},{a:4.3,b:4.95,on:fr,p:[0,1.65,.2],r:[0,0,0],s:.72,spin:[[0,1,0],1],arc:[0,.5,2.6]},
  {a:5.9,b:8.15,on:fr,p:[0,1.7,.22],r:t=>[0,0,-2*Math.PI/3*TG.reduce((n,c)=>n+back(pr(t,c.on-.16,c.on+.2)),0)],s:1.12},
  {a:9.35,b:9.75,on:gl,p:()=>ll(...NB,RG+.17).toArray(),r:t=>[0,NB[0]*Math.PI/180,0],s:.42,spin:[[0,1,0],2],arc:[0,1.6,1.5]},{a:9.76,b:11.75,on:gl,p:t=>arcs[0].cu.getPoint(io(pr(t,9.76,10.65))).multiplyScalar(1.03).toArray(),r:t=>[0,.3+t*6*(1-pr(t,10.4,10.65)),0],s:.34},
  {a:13.1,b:15.4,p:hop,r:t=>[0,0,-cl((t-13.2)/.27,0,5)*Math.PI*2*.4*0],s:.44,spin:[[0,1,0],1],arc:[0,1.5,1]},
  {a:16.35,b:17.5,on:phone,p:[0,-.95,.5],r:[0,0,0],s:.72,spin:[[1,0,0],1],arc:[0,1.2,1.2]},
  {a:END-.85,b:END-.7,on:'abs',p:[0,.6,2],r:[0,0,0],s:1.25,spin:[[0,1,0],1]},
  {a:END-.12,b:DUR,on:'abs',p:[gw[0],gw[1],1],r:[0,Math.PI/2,0],s:LAND?1.25:.8,spin:[[0,1,0],1]}];
 return{DUR,END,K,cuts:[[0,1.7,'Hook'],[1.7,5.2,'Pack it'],[5.2,8.7,'Lock it'],[8.7,12.4,'Share it'],[12.4,16,'Track it'],[16,18.6,'Time it'],[18.6,DUR,'Logo']],run(t){
  showH(hk,t,.05,1.7,[0,-12]);h.forEach(q=>showH(q[0],t,q[1],q[2],q[3]));s.forEach(q=>showS(q[0],t,q[1],q[2]));ex.style.opacity=pr(t,2.3,2.7)*(1-pr(t,18.1,18.3));showS(tg,t,END+1.7,99);const w=Math.sin(t*1.1)*.03;
  if(t<4){const x=inn(pr(t,1.15,1.85));phone.visible=x<1;phone.position.set(lerp(LAND?-.6:.35,0,0),-2.9-x*9,3.4);phone.rotation.set(-.3,-.26+w,-.1+x*.2)}else{const k=out(pr(t,15.85,16.75)),x=inn(pr(t,18.1,18.7));phone.visible=t>15.8&&x<1;phone.position.set((1-k)*(LAND?9:6),-.2-x*11,0);phone.rotation.set(-.05-x*.5,lerp(Math.PI*1.35,-.18,k)+w,.03+x*.2)}
  phone.updateMatrixWorld(true);if(!SUB){scr(sx,t);screen.t.needsUpdate=true};
  const cz=io(pr(t,4.2,4.75)),ex2=io(pr(t,5.2,5.9)),gone=inn(pr(t,8.25,8.8));move(fold,t,1.5,8.85,[0,-8,0],[0,0,0],[.5,.5,0],[0,0,0],[0,lerp(-1.5,1.15,ex2)+gone*10,0],[lerp(.16,0,ex2),lerp(-.1,.0,ex2)+w,0],.9,.1);fold.scale.setScalar(lerp(1,.84,ex2));fr.rotation.x=lerp(.62,.03,cz);
  dk.forEach((c,i)=>{const a=1.9+i*.42,k=pr(t,a,a+.95),f=(LAND?[[-1.6,6.5],[5.4,1.6],[.6,6.5],[5.4,1]]:[[-5.4,1.2],[5.4,1.6],[-5.4,2],[5.4,1]])[i];c.visible=k>0&&t<8.85  ;const e=io(k),dn=io(pr(t,4.0,4.55))*(.55+i*.06);const y=lerp(f[1],.55+i*.06,Math.pow(e,1.8))+(1-e)*e*2+Math.sin(e*Math.PI)*.9-dn;c.position.set(lerp(f[0],(i-1.5)*.5,e),y-0,lerp(2.4,-.24+i*.055,e)+Math.sin(e*Math.PI)*.8);c.rotation.set(lerp(.6,0,e),lerp(1.2*(i%2?-1:1),0,e),lerp(.8*(i%2?1:-1),(1.5-i)*.07*(1-.65*io(pr(t,4.0,4.55))),e))});
  TG.forEach((c,i)=>{const a=5.65+i*.13,k=back(pr(t,a,a+.55)),x=inn(pr(t,8.2+i*.05,8.7+i*.05));c.visible=t>a&&x<1;c.position.set(0,-1.2-i*1.0-x*8,lerp(-1,.75,k)+Math.sin(pr(t,c.on,c.on+.3)*Math.PI)*.25);c.scale.setScalar(Math.max(.01,Math.min(1.05,k)));if(c.visible&&!SUB)c.paint(t)});
  const gk=io(pr(t,8.45,9.35)),gx=inn(pr(t,11.95,12.5));gl.visible=t>8.4&&gx<1;gl.position.set(-gx*(LAND?16:9),-(1-gk)*10-.25,-.6);gl.rotation.set(lerp(.9,.36,gk),lerp(-2,-.36,gk)+(t-9.4)*.035,0);gl.updateMatrixWorld(true);
  arcs.forEach((m,i)=>{const a=9.76+i*.18;m.k=io(pr(t,a,a+.89));m.geometry.setDrawRange(0,Math.floor(m.n*m.k/48)*48)});
  chips.forEach((c,i)=>{const a=10.5+i*.18,k=back(pr(t,a,a+.45)),p=ll(CT[i][0],CT[i][1],RG+.2).applyMatrix4(gl.matrixWorld);world.worldToLocal(p);c.visible=t>a&&gx<1;c.position.set(p.x+(LAND?[-1.05,-.35,.75]:[-.35,-.5,.35])[i],p.y+[-.72,.82,.62][i],p.z*.4+2.4);c.scale.setScalar(Math.max(.01,k*(1-gx)))});
  twins.forEach((k,i)=>{if(t>9.76&&gx<1&&t<12.6){const m=arcs[i+1],p=m.cu.getPoint(m.k).multiplyScalar(1.03).applyMatrix4(gl.matrixWorld);k.visible=true;k.position.copy(p);k.rotation.set(0,m.k<1?t*8:0,0);k.scale.setScalar(.34*A.s)}else k.visible=false});
  const bi=pr(t,12.35,12.8),bo=inn(pr(t,15.5,16));bars.visible=bi>0&&bo<1;bars.position.set(0,-1.9-bo*9,0);bars.rotation.set(.0,-.0,0);const zz=LAND?1:.98;bars.scale.setScalar(zz);brs.forEach((g,i)=>{g.b.scale.y=Math.max(.02,topAt(i,t))});bars.children.forEach((c,i)=>{if(i%2)c.scale.setScalar(Math.max(.01,out(pr(t,12.4+i*.04,12.8+i*.04))))});
 }}};
const F=FX[FILM]();if(FILM==='sim')twins.forEach(k=>k.visible=false);
const BT=60/104,MAP=FILM==='sim'?[[0,0],[1.7,3],[5.1,9],[8.7,15],[12.35,21],[15.75,27],[F.END,31],[F.DUR,38]]:[[0,0],[1.7,3],[5.2,9],[8.7,15],[12.4,21],[15.95,27],[F.END,32],[F.DUR,39]];
const warp=o=>{const b=o/BT;for(let i=1;i<MAP.length;i++)if(b<=MAP[i][1]||i===MAP.length-1)return lerp(MAP[i-1][0],MAP[i][0],(b-MAP[i-1][1])/(MAP[i][1]-MAP[i-1][1]))};
window.info={dur:MAP.at(-1)[1]*BT,map:MAP,beat:BT,still:(MAP.at(-2)[1]*BT)+2.6};
const U=pm.uniforms;
const pose=t=>{F.run(t);const p=track(F.K,t);put(token,p);if(t>=F.END-.02)token.visible=false;
 const e=io(pr(t,F.END-.6,F.END+.7));U.tok.value.copy(token.position);U.tok.value.z=0;U.rot.value=t*.16+.4;U.tm.value=t;U.ctr.value.set(LAND?lerp(3.2,gw[0],e):0,LAND?0:-.3,-3.2);U.sc.value=LAND?2.05:1.75;U.push.value=1.25*(1-e);U.form.value=pr(t,F.END-.55,F.END+.75);U.wave.value=FILM==='sim'?pr(t,2.2,2.7)*(1-pr(t,4.6,5)):0;U.op.value=lerp(.34,.75,e)*(1-pr(t,F.END+.55,F.END+1.25))};
const snap=()=>[token,...twins,...world.children].map(o=>[o,o.visible,o.position.clone(),o.quaternion.clone(),o.scale.x]);
window.frame=o=>{const t=warp(o),h=warp(o+.55/60)-t;SUB=1;pose(t+h);const b=snap();SUB=0;pose(t);const a=snap();let px=0;
 a.forEach((q,i)=>{const r=b[i];if(!q[1]||!r[1])return;const k=i<3?1:A.s;px=Math.max(px,(q[2].distanceTo(r[2])*k+q[3].angleTo(r[3])*(i<3?q[4]:2.4*k))*H*PR/10)});
 const n=Math.max(1,Math.min(8,Math.ceil(px/(1.6*PR))));lockup(t,F.END-.02);acc.globalAlpha=1;for(let i=0;i<n;i++){R.shadowMap.autoUpdate=!i;if(i){SUB=1;pose(t+h*i/n)}R.render(S,cam);acc.globalAlpha=1/(i+1);acc.drawImage(R.domElement,0,0)}SUB=0;return n};
window.frame(+(Q.get('t')||0));window.ready=1;
