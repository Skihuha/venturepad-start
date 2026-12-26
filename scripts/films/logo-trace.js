const potrace=require('potrace'),fs=require('fs');(async()=>{const W=331,H=200,K=12,out={W,H,K};
for(const n of 'vkg')out[n]=await new Promise((r,j)=>{const t=new potrace.Potrace({threshold:128,turdSize:900,optTolerance:1.2,alphaMax:1.2});t.loadImage(`m_${n}.png`,e=>e?j(e):r(t.getPathTag().match(/ d="([^"]+)"/)[1]))});
fs.writeFileSync('logo.json',JSON.stringify(out));})()
