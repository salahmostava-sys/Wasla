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
  const result=[];
  async function visit(path){activeCase=path;await page.goto(origin+path);await page.waitForLoadState('networkidle');}
  const actions=[
    ['/employees','إضافة موظف'],['/apps','إضافة منصة'],['/advances','مندوب جديد'],['/motorcycles','إضافة مركبة'],['/vehicle-assignment','تسجيل تسليم جديد'],['/maintenance','إضافة صيانة'],['/maintenance?tab=inventory','إضافة فاتورة وقطع غيار'],['/leaves','طلب إجازة'],['/settings?tab=schemes','إضافة سكيمة'],['/settings?tab=users','إضافة مستخدم'],
  ];
  for(const [path,name] of actions){
    await page.setViewportSize({width:1280,height:900});await visit(path);
    const buttons=await page.locator('main').first().getByRole('button').allTextContents();
    const button=page.locator('main').first().getByRole('button',{name,exact:true});
    if(await button.count()!==1){result.push({path,name,selectorMissing:true,buttons});continue;}
    await button.click();
    const dialog=page.getByRole('dialog');
    try{await dialog.waitFor({timeout:4000});}catch{result.push({path,name,noDialog:true,text:await page.locator('main').first().innerText()});continue;}
    const views=[];
    for(const width of [1280,768,375]){
      await page.setViewportSize({width,height:900});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const metrics=await dialog.evaluate(el=>{const b=el.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,text:el.innerText,fields:[...el.querySelectorAll('input,select,textarea')].map(i=>({type:i.type,name:i.name,id:i.id,placeholder:i.placeholder,labels:[...(i.labels??[])].map(l=>l.innerText)}))};});
      const file='scenario-'+path.replaceAll(/[^a-zA-Z0-9]/g,'-')+'-'+width+'.png';await page.screenshot({path:'.design/system-audit/screenshots/'+file});views.push({width,...metrics,screenshot:file});
    }
    const cancel=dialog.getByRole('button',{name:/^(إلغاء|Cancel|إغلاق)$/});if(await cancel.count())await cancel.first().click();else await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden',timeout:5000});result.push({path,name,views,closed:true});
  }
  await page.setViewportSize({width:1280,height:900});let coldStart=requests.length;await visit('/employees');
  const cold=requests.slice(coldStart);
  let start=requests.length;await page.locator('a[href="/orders"]').first().click();await page.waitForLoadState('networkidle');const ordersWarm=requests.slice(start);
  start=requests.length;await page.locator('a[href="/employees"]').first().click();await page.waitForLoadState('networkidle');const returnWarm=requests.slice(start);
  result.push({performance:{coldEmployeeRequests:cold.length,ordersWarm,returnEmployeeRequests:returnWarm}});
  const aliases=['/salary-schemes','/wallet','/profile-page','/settings/general','/settings/permissions','/settings/schemes','/settings/users','/settings/profile','/activity-log','/reports','/vehicles','/vehicle-tracking','/deductions'];
  for(const path of aliases){await visit(path);result.push({alias:path,to:new URL(page.url()).pathname+new URL(page.url()).search,text:(await page.locator('body').innerText()).slice(-180)});}
  await writeFile('.tmp/system-audit/scenarios.json',JSON.stringify({result,errors},null,2));
  process.stdout.write(format(JSON.stringify({cases:result.length,errors,result:result.filter(r=>r.selectorMissing||r.noDialog||r.performance)},null,2)) + '\n');
} finally {await browser.close();await new Promise(r=>server.close(r));}
