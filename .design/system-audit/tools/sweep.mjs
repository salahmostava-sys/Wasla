import { format } from 'node:util';
import {fixtureResponse,fixtureAction} from './fixtures.mjs';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from '@playwright/test';

const dist = resolve('frontend/dist');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
const user = { id: 'a1111111-1111-4111-8111-111111111111', email: 'smoke@example.invalid', aud: 'authenticated', role: 'authenticated', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, created_at: new Date().toISOString() };
const profile = { ...user, name: 'Local smoke', is_active: true, is_super_admin: true, avatar_url: null };
const token = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'), Buffer.from(JSON.stringify({ sub: user.id, aud: 'authenticated', role: 'authenticated', exp: Math.floor(Date.now()/1000) + 3600 })).toString('base64url'), 'local-smoke-only'].join('.');
const session = { access_token: token, refresh_token: 'local-smoke-only', token_type: 'bearer', expires_in: 3600, user };
const requests = []; let apiMode = process.argv[2]?.startsWith("pop") ? "populated" : "empty"; let activeCase = "login"; const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    let payload={};if(req.method==='POST'&&!url.searchParams.has('path')){let raw='';for await(const chunk of req)raw+=chunk;try{payload=JSON.parse(raw||'{}');}catch{}} const requestedPath = url.searchParams.get('path') ?? '';
    const path = requestedPath.split('?')[0];
    requests.push({case:activeCase,path:requestedPath,method:req.method,action:payload.action});
    const single = String(req.headers.accept ?? '').includes('vnd.pgrst.object');
    let body = path.endsWith('is_active_user') ? true : path.endsWith('get_my_role') ? 'admin' : path === '/rest/v1/profiles' ? (single ? profile : [profile]) : path.includes('/rpc/') ? null : [];
    if (path.endsWith('alerts_page_data_rpc')) body = {};
    if (path.endsWith('alerts_summary_rpc')) body = {unresolved_count:0,urgent_count:0};
    if(apiMode==='populated')body=fixtureResponse(requestedPath,single,profile);if(!requestedPath)body=fixtureAction(url.pathname,payload,profile);  res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Range', Array.isArray(body)&&body.length ? '0-'+(body.length-1)+'/'+body.length : '*/0');
    res.end(JSON.stringify(body)); return;
  }
  const file = resolve(dist, `.${extname(url.pathname) ? url.pathname : '/index.html'}`);
  if (!file.startsWith(dist + sep)) { res.writeHead(403).end(); return; }
  try { const body = await readFile(file); res.setHeader('Content-Type', mime[extname(file)] ?? 'application/octet-stream'); res.end(body); }
  catch { res.writeHead(404).end(); }
});
await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
const checks = [];
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setBlockedURLs', { urls: ['wss://*', 'ws://*'] });
  await page.route('**/*', async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin === origin || ['fonts.googleapis.com', 'fonts.gstatic.com'].includes(requestUrl.hostname)) { await route.continue(); return; }
    const path = requestUrl.pathname;
    if (path === '/auth/v1/token') await route.fulfill({ json: session });
    else if (path === '/auth/v1/user') await route.fulfill({ json: user });
    else await route.abort();
  });
  page.on('pageerror', error => errors.push({case:activeCase,message:error.message}));
  page.on('console', message => { if (message.type() === 'error') {errors.push({case:activeCase,message:message.text()});process.stdout.write(format('browser error', message.text()) + '\n');} });
  await page.goto(`${origin}/login`);
  await page.locator('input[type="email"]').fill(user.email);
  await page.locator('input[type="password"]').fill('Local-fixture-only-123');
  await page.getByRole('button', { name: /تسجيل الدخول/ }).click();
  await page.waitForURL(`${origin}/`, { timeout: 20000 }).catch(async error => { process.stdout.write(format(JSON.stringify({ errors, text: await page.locator('body').innerText() })) + '\n'); throw error; });
  const source=await readFile('frontend/app/routesManifest.ts','utf8');
  const surfaces=[...source.matchAll(/\{ id: '([^']+)', titleAr: '([^']+)'[^\n]+path: '([^']+)'/g)].map(m=>({id:m[1],title:m[2],path:m[3]}));
  for(const tab of ['shifts','app-report','summary'])surfaces.push({id:'orders-'+tab,title:'الطلبات '+tab,path:'/orders?tab='+tab});
  for(const tab of ['inventory','invoices','vehicle-reports'])surfaces.push({id:'maintenance-'+tab,title:'الصيانة '+tab,path:'/maintenance?tab='+tab});
  for(const tab of ['company','telegram','payslip','users','activity','profile'])surfaces.push({id:'settings-'+tab,title:'الإعدادات '+tab,path:'/settings?tab='+tab});
  for(const [path,names] of [['/finance',['حركة الخزينة والعهد','ملخص البنود','إعدادات الحسابات']],['/leaves',['الأرصدة']],['/employees',['مؤشرات الأداء']]]){
    for(const tab of names)surfaces.push({id:path.slice(1)+'-'+names.indexOf(tab),title:tab,path,tab});
  }
  for(const [id,button] of [['fuel-metric','البنزين'],['fuel-km','الكيلومترات']])surfaces.push({id,title:button,path:'/fuel',button}); surfaces.push({id:'leaves-requests',title:'طلبات الإجازات',path:'/leaves',tab:'الطلبات'});for(const tab of ['مقارنة الفواتير','باحث أفضل سعر'])surfaces.push({id:'invoices-'+(tab==='مقارنة الفواتير'?'compare':'quote'),title:tab,path:'/maintenance?tab=invoices',tab});for(let i=1;i<10;i++)surfaces.push({id:'telegram-'+i,title:'Telegram '+i,path:'/settings?tab=telegram',tabIndex:i});const suffix=process.argv[2]||'before';
  const output='.design/system-audit/screenshots';
  if(process.argv[4]==='resume'){const prior=JSON.parse(await readFile('.tmp/system-audit/'+suffix+'-coverage.json','utf8'));checks.push(...prior.checks);errors.push(...prior.errors);} const completed=new Set(checks.map(c=>c.id)); const chosen=(process.argv[3] ? surfaces.filter(s=>s.id===process.argv[3]) : surfaces).filter(s=>!completed.has(s.id));
  for(const surface of chosen){
    activeCase=surface.id;const beforeRequests=requests.length;const start=Date.now();
    await page.goto(origin+surface.path);
    await page.waitForLoadState('networkidle');
    if(surface.tabIndex){const tabs=page.getByRole('tab');const labels=await tabs.allTextContents();if(surface.tabIndex>=labels.length){checks.push({...surface,blocked:'tab index not found',labels});continue;}surface.title=labels[surface.tabIndex];await tabs.nth(surface.tabIndex).click();await page.waitForLoadState('networkidle');} if(surface.button){await page.getByRole('button',{name:surface.button,exact:true}).click();} if(surface.tab){
      const tabs=page.getByRole('tab');const labels=await tabs.allTextContents();
      const candidate=labels.find(t=>t.includes(surface.tab))??(surface.id.startsWith('employees-')?labels[1]:null);
      if(candidate){await page.getByRole('tab',{name:candidate.trim(),exact:true}).click();await page.waitForLoadState('networkidle');}
      else{checks.push({id:surface.id,blocked:'tab selector not found',labels});continue;}
    }
    const elapsedMs=Date.now()-start;
    const states=[];
    for(const width of [1280,768,375]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
      const metrics=await page.locator('main').first().evaluate(main=>{
        const box=main.getBoundingClientRect();
        const targets=[...main.querySelectorAll('button,input,select,[role="combobox"],section,article,form')];
        const overflow=targets.filter(el=>{
          const b=el.getBoundingClientRect(),css=getComputedStyle(el);
          if(b.width<2||b.height<2||css.visibility==='hidden'||el.closest('[hidden],[aria-hidden="true"]'))return false;
          let parent=el.parentElement;
          while(parent&&parent!==main){const p=getComputedStyle(parent);if(['auto','scroll'].includes(p.overflowX)&&parent.scrollWidth>parent.clientWidth+1)return false;parent=parent.parentElement;}
          return b.left<box.left-1||b.right>box.right+1;
        }).map(el=>({tag:el.tagName,text:(el.getAttribute('aria-label')||el.textContent||el.getAttribute('placeholder')||'').slice(0,100),className:el.className}));
        const unnamedButtons=[...main.querySelectorAll('button')].filter(el=>el.getBoundingClientRect().width>0&&!el.closest('[hidden],[aria-hidden="true"]')&&!el.textContent.trim()&&!el.getAttribute('aria-label')&&!el.getAttribute('aria-labelledby')&&!el.title).map(el=>el.outerHTML.slice(0,240));
        return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,overflow,unnamedButtons,buttons:[...main.querySelectorAll("button")].filter(el=>el.getBoundingClientRect().width>0).map(el=>({text:el.innerText,label:el.getAttribute("aria-label"),disabled:el.disabled})),h1:[...main.querySelectorAll('h1')].map(el=>el.textContent),text:main.innerText.slice(0,900)};
      });
      const screenshot=`${suffix}-${surface.id}-${width}.png`;
      await page.screenshot({path:output+'/'+screenshot});
      states.push({...metrics,screenshot});
    }
    await page.getByRole('button',{name:'تبديل للوضع الداكن',exact:true}).click();
    await page.locator('html.dark:not(.theme-transitioning)').waitFor();
    const darkScreenshot=`${suffix}-${surface.id}-dark-375.png`;
    await page.screenshot({path:output+'/'+darkScreenshot});
    await page.getByRole('button',{name:'تبديل للوضع الفاتح',exact:true}).click();
    await page.locator('html:not(.dark):not(.theme-transitioning)').waitFor();
    checks.push({...surface,elapsedMs,requests:requests.slice(beforeRequests),states,darkScreenshot,url:new URL(page.url()).pathname+new URL(page.url()).search});
    process.stdout.write(format(JSON.stringify({id:surface.id,requests:requests.length-beforeRequests,elapsedMs,overflows:states.map(s=>s.overflow.length),errors:errors.filter(e=>e.case===surface.id)})) + '\n');
    await writeFile('.tmp/system-audit/'+suffix+'-coverage.json',JSON.stringify({checks,errors},null,2));
  }
} finally {await browser.close();await new Promise(r=>server.close(r));}
