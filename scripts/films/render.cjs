// Draws a film at 4K, 60 frames a second, to out/<film><shape>/. Frames already on disk are kept, so it can be stopped and restarted.
// node render.cjs <sim|room> <P|L> [worker] [workers] [size 1-4] [fps]
const {chromium}=require('playwright'),fs=require('fs');const [,,film,ar,W=0,N=1,DSF=4,FPS=60]=process.argv;
(async()=>{const [w,h]=ar==='L'?[960,540]:[556,976],d=`out/${film}${ar}`;fs.mkdirSync(d,{recursive:true});
let b,p;const open=async()=>{b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:+DSF});p.setDefaultTimeout(180000);await p.goto(`${process.env.STAGE||'http://127.0.0.1:8123/scripts/films/stage.html'}?film=${film}&ar=${ar}&pr=${DSF}`);await p.waitForFunction('window.ready')};
await open();const i=await p.evaluate('info'),n=Math.round(i.dur*FPS),last=Math.ceil(i.still*FPS);let done=0;
for(let k=+W;k<Math.min(n,last+1);k+=+N){const f=`${d}/${String(k).padStart(5,'0')}.jpg`;if(fs.existsSync(f))continue;for(let a=0;;a++)try{await p.evaluate(t=>window.frame(t),k/FPS);await p.screenshot({path:f+'.part',type:'jpeg',quality:96});fs.renameSync(f+'.part',f);break}catch(e){console.log(k,e.message.slice(0,90));if(a>3)throw e;await b.close().catch(()=>{});await open()}
 if(++done%200===0){await b.close();await open()}}
await b.close();console.log('done',d,W,'frames',n,'still from',last)})()
