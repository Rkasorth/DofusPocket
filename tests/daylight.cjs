/* Run with npm run test:daylight after installing the Playwright Chromium shell. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../app');
const server=require('node:http').createServer((req,res)=>{
  const target=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!target.startsWith(root+path.sep)||!fs.existsSync(target)) return res.writeHead(404).end();
  res.setHeader('Content-Type',({'.js':'text/javascript','.html':'text/html','.json':'application/json',
    '.css':'text/css','.svg':'image/svg+xml'})[path.extname(target)]||'application/octet-stream');
  fs.createReadStream(target).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const origin='http://127.0.0.1:'+server.address().port;
  let browser;
  try{
    browser=await chromium.launch();
    const page=await browser.newPage();
    page.on('pageerror',err=>console.log(err));
    await page.goto(origin+'/index.html');
    await page.waitForFunction(()=>guides.length>1000);
    if(process.argv[2]){
      const raw=fs.readFileSync(process.argv[2]).toString('base64');
      const result=await page.evaluate(async raw=>{
        const coords=await Vision.strokes(raw,false,true),reader=Vision.lines();
        return [await Vision.heading(raw),await reader.read(coords)];
      },raw);
      console.log('Image',result.slice(0,2));
    }
    const failures=await page.evaluate(async()=>{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      canvas.width=690;canvas.height=150;
      const errors=[];
      for(const item of guides.filter(g=>g.kind==='d')){
        const gradient=ctx.createLinearGradient(0,0,320,0);
        gradient.addColorStop(0,'#fffa20');gradient.addColorStop(.54,'#fffefa');gradient.addColorStop(1,'#f3e6ad');
        ctx.fillStyle=gradient;ctx.fillRect(0,0,690,150);
        const draw=(s,y)=>{
          ctx.font='900 16px Arial';
          ctx.strokeStyle='rgba(20,13,5,.52)';ctx.lineWidth=2;
          ctx.strokeText(s,5,y+1);
          ctx.fillStyle='white';ctx.fillText(s,5,y);
        };
        draw(item.name+' - Salle 2',49);draw('-6, -2 • Niveau 90',70);
        const raw=await Vision.heading(canvas.toDataURL().split(',')[1]);
        if(Pocket.match(guides,raw,'d')[0]!==item) errors.push([item.name,raw]);
      }
      return errors;
    });
    console.log('Échecs sur les fonds clairs',failures.length,failures.slice(0,14));
    assert.equal(failures.length,0);
  } finally {await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
