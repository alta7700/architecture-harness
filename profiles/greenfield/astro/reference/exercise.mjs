import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { chromium } from 'playwright';
import { tsImport } from 'tsx/esm/api';

const {createLibrary}=await tsImport('../apps/api/src/app/routes.ts',import.meta.url);
const {editions,editionCatalog}=await tsImport('../apps/api/src/modules/catalog/application/editions.ts',import.meta.url);
const kit=resolve('apps/site'), work=mkdtempSync(join(tmpdir(),'astro-public-'));
const [a,b]=editions;
const marker='build-only-'+randomUUID(), calls=[], servers=[];
const available=new Set([a.edition,b.edition]);
const queries=editionCatalog(editions);
let failing=false;
const catalog={...queries,listBooks:async()=>[],listCategoryProducts:(id,category)=>{
  if(failing) throw Error('Disposable category service failure');
  return available.has(id) ? queries.listCategoryProducts(id,category) : undefined;
}};
const api=createLibrary({catalog,storage:{}});
function listen(handle) {
  const server=createServer((req,res)=>Promise.resolve(handle(req,res)).catch(error=>{
    res.writeHead(500).end(String(error)); }));
  servers.push(server);
  return new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',()=>ok('http://127.0.0.1:'+server.address().port));});
}
const apiOrigin=await listen(async(req,res)=>{
  const response=await api.request(req.url,{headers:req.headers});
  calls.push({url:req.url,status:response.status,build:req.headers.authorization==='Bearer '+marker});
  res.writeHead(response.status,Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
});
const cache=new Map();
async function serve(root,preview,req,res) {
  const url=new URL(req.url,'http://site.invalid');
  if(url.pathname.startsWith('/v1/')) {
    if(req.headers.authorization) throw Error('Browser leaked a credential');
    let cached=cache.get(url.pathname);
    if(!cached) {
      const result=await fetch(apiOrigin+url.pathname);
      cached={status:result.status,body:await result.text()};
      if(result.ok) cache.set(url.pathname,cached);
    }
    res.writeHead(cached.status,{'content-type':'application/json','cache-control':'no-store'}).end(cached.body);
    return;
  }
  let file=resolve(root,'.'+url.pathname);
  if(file!==root&&!file.startsWith(root+sep)) return res.writeHead(404).end();
  if(existsSync(file)&&statSync(file).isDirectory()) file=join(file,'index.html');
  if(!existsSync(file)||!statSync(file).isFile()) return res.writeHead(404).end('Product not found');
  const ext=file.split('.').at(-1);
  res.writeHead(200,{'content-type':({html:'text/html',css:'text/css',js:'application/javascript',png:'image/png',xml:'application/xml'})[ext]??'application/octet-stream',
    ...(preview?{'x-robots-tag':'noindex'}:{})}).end(readFileSync(file));
}

async function build(edition,expected=true) {
  const child=spawn(process.execPath,[resolve('node_modules/astro/astro.js'),'build'],{cwd:kit,
    env:{...process.env,CATALOG_BUILD_API:apiOrigin,CATALOG_BUILD_TOKEN:marker,CATALOG_EDITION:edition,ASTRO_TELEMETRY_DISABLED:'1'},
    stdio:['ignore','pipe','pipe']});
  let log='';
  for(const s of [child.stdout,child.stderr]) s.on('data',chunk=>{log+=chunk});
  const exit=await new Promise((ok,fail)=>{child.once('error',fail);child.once('close',ok)});
  if(expected) assert.equal(exit,0,log); else assert.notEqual(exit,0,log);
  if(!expected)return;
  const dir=join(work,edition);
  cpSync(join(kit,'dist'),dir,{recursive:true});
  return dir;
}
const entries=dir=>readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>e.isFile())
  .map(e=>join(e.parentPath,e.name).slice(dir.length+1)).sort();
function digest(dir) {
  const hash=createHash('sha256');
  for(const name of entries(dir)) {
    const bytes=readFileSync(join(dir,name));
    assert(!bytes.includes(marker),'Build credential in '+name);
    hash.update(JSON.stringify([name,bytes.length])); hash.update(bytes);
  }
  return hash.digest('hex');
}
async function inspect(page,origin,edition,dir) {
  const paths=edition.products.map(p=>'/products/'+p.slug+'/');
  const sitemap=await fetch(origin+'/sitemap.xml');
  assert.equal(sitemap.status,200);
  const links=[...(await sitemap.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]).sort();
  assert.deepEqual(links,['/',...paths].map(p=>'https://catalog.example'+p).sort());
  assert.deepEqual(entries(dir).filter(p=>p.endsWith('.html')).sort(),['index.html',...paths.map(p=>p.slice(1)+'index.html')].sort());
  const response=await page.goto(origin+'/');
  assert.equal(response.status(),200);
  assert.deepEqual(await page.locator('li a').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('href'))),paths);
  const titles=new Set(), descriptions=new Set();
  for(const [i,path] of ['/',...paths].entries()) {
    const r=await page.goto(origin+path);
    assert.equal(r.status(),200);
    const canonical=page.locator('link[rel=canonical]');
    assert.equal(await canonical.count(),1); assert.equal(await canonical.getAttribute('href'),'https://catalog.example'+path);
    titles.add(await page.title()); descriptions.add(await page.locator('meta[name=description]').getAttribute('content'));
    const heading=await page.locator('h1').innerText();
    if(i)assert.equal(heading,edition.products[i-1].title); else {
      assert.equal(heading,'North Shelf');
      assert.deepEqual(await page.locator('li a').allTextContents(),edition.products.map(p=>p.title));
      assert.deepEqual(await page.locator('header img').evaluate(img=>[img.getAttribute('src'),img.width,img.height,img.loading]),['/books.png',360,180,'eager']);
    }
  }
  assert.equal(titles.size,paths.length+1); assert.equal(descriptions.size,titles.size);
  assert.equal((await page.goto(origin+'/products/unknown/')).status(),404);
}
const receipts={};
let browser;
try {
  const dirA=await build(a.edition),dirB=await build(b.edition);
  await build('0'.repeat(64),false);
  assert(calls.some(c=>c.build&&c.status===200));
  const originA=await listen((q,r)=>serve(dirA,true,q,r));
  const originB=await listen((q,r)=>serve(dirB,true,q,r));
  const prod=await listen((q,r)=>serve(dirA,false,q,r));
  receipts.edition=a.edition;receipts.artifactSha256=digest(dirA);
  const preview=await fetch(originA), live=await fetch(prod);
  assert.equal(preview.headers.get('x-robots-tag'),'noindex');assert.equal(live.headers.get('x-robots-tag'),null);
  assert.equal(await preview.text(),await live.text());
  browser=await chromium.launch();
  const nojs=await browser.newContext({javaScriptEnabled:false,viewport:{width:1080,height:768}});
  await inspect(await nojs.newPage(),prod,a,dirA);
  await inspect(await nojs.newPage(),originB,b,dirB);
  const context=await browser.newContext({viewport:{width:1080,height:768}});
  const tab=await context.newPage(),other=await context.newPage();
  const requests=[];
  context.on('request',req=>requests.push([req.url(),req.headers()]));
  await tab.goto(originA);await other.goto(originB);
  async function filter(page,category,message,titles) {
    await page.selectOption('select',category);
    const pending=page.waitForResponse(r=>r.url().includes('/categories/'+category+'/products'));
    await page.getByRole('button').click(); const response=await pending;
    await page.locator('[aria-live]').filter({hasText:message}).waitFor();
    if(titles) assert.deepEqual(await page.locator('li a').allTextContents(),titles);
    return response.status();
  }
  failing=true;assert.equal(await filter(tab,'nature','Catalog unavailable'),503);failing=false;
  await filter(tab,'nature','Showing matching',['Field Notes']);await filter(other,'nature','Showing matching',['Tidal Atlas']);
  await filter(tab,'arts','Showing matching',['Stone and Ink']);await filter(tab,'poetry','No books',[]);
  available.delete(a.edition);cache.delete('/v1/editions/'+a.edition+'/categories/nature/products');
  assert.equal(await filter(tab,'nature','edition has retired'),410);
  assert(!JSON.stringify(requests).includes(marker));
  assert.equal((await fetch(apiOrigin+'/v1/editions/'+b.edition+'/products/unknown')).status,404);
  const entriesSeen=await tab.evaluate(()=>performance.getEntriesByType('resource').map(e=>({url:new URL(e.name).pathname,bytes:e.transferSize,start:e.startTime,initiator:e.initiatorType})));
  const hero=entriesSeen.find(e=>e.url==='/books.png');assert(hero&&hero.initiator==='img');
  const scripts=entriesSeen.filter(e=>e.url.endsWith('.js'));assert(scripts.length);
  receipts.firstScreen={browser:browser.version(),viewport:[1080,768],initialJavaScriptBytes:scripts.reduce((n,e)=>n+e.bytes,0),hero};
  receipts.api=calls;receipts.secondEdition=b.edition;receipts.secondArtifactSha256=digest(dirB);
  const out=process.env.ASTRO_REPORT;
  if(out)writeFileSync(out,JSON.stringify(receipts,null,2)+'\n');
  console.log(JSON.stringify(receipts));
} finally {
  await browser?.close();
  for(const server of servers){server.closeAllConnections();server.close();}
  rmSync(work,{recursive:true,force:true});
}
