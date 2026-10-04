import { format } from 'node:util';
import {fixtureResponse,fixtureAction,tables} from './fixtures.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';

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
 const invoice=tables.maintenance_invoices[0];tables.maintenance_invoices.push({...invoice,id:'b1111111-1111-4111-8111-000000000900',invoice_number:'INV-0002',supplier:'المورد الثاني',maintenance_invoice_items:invoice.maintenance_invoice_items.map(i=>({...i,id:'b1111111-1111-4111-8111-000000000901',unit_cost:35}))});
 await page.goto(origin+'/maintenance?tab=invoices');await page.waitForLoadState('networkidle');
 const main=page.locator('main').first();await main.getByRole('tab',{name:'مقارنة الفواتير',exact:true}).click();const boxes=main.getByRole('button',{name:/#INV-000[12]/});assert.equal(await boxes.count(),2);for(const box of await boxes.all())if(await box.getAttribute('aria-pressed')!=='true')await box.click();assert((await main.innerText()).includes('35.00'));
 for(const width of [1280,768,375]){await page.setViewportSize({width,height:900});await page.evaluate(async()=>await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));await page.screenshot({path:'.design/system-audit/screenshots/compare-populated-'+width+'.png'});}
 await main.getByRole('tab',{name:'باحث أفضل سعر',exact:true}).click();await page.getByRole('textbox',{name:'اسم الصنف المطلوب'}).fill('فلتر');assert((await main.innerText()).includes('35.00'));assert((await main.innerText()).includes('45.00'));
 await page.screenshot({path:'.design/system-audit/screenshots/quote-populated-375.png'});
 await page.getByRole('textbox',{name:'اسم الصنف المطلوب'}).fill('صنف غير موجود');assert((await main.innerText()).includes('لا توجد أسعار مسجلة لهذا الصنف'));
 assert.deepEqual(errors,[]);process.stdout.write(format(JSON.stringify({twoInvoiceComparison:true,cheapestOffer35:true,noMatch:true,errors})) + '\n');
} finally{await browser.close();await new Promise(r=>server.close(r));}
