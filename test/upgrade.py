# An update must never change her menu, items, branches or days. Runs before every release and blocks it on failure.
# Fills each published version through its own screens, then opens the current build on the same storage.
# npm run build && python3 test/upgrade.py   (needs: pip install playwright && playwright install chromium)
import subprocess,json,sys,os,re,tempfile
from playwright.sync_api import sync_playwright
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); T=tempfile.mkdtemp(); GET="""async()=>{const db=await new Promise(r=>{const q=indexedDB.open('branch-stock',1);q.onsuccess=()=>r(q.result)});const v=await new Promise(r=>{const q=db.transaction('kv').objectStore('kv').get('state-2');q.onsuccess=()=>r(q.result)});db.close();return v}"""
GETK=GET.replace("'state-2'","'copies'")
new,k=re.subn(r"window\.APP_VERSION='[^']+'","window.APP_VERSION='999.0.0'",open(R+'/dist/branch-stock.html').read(),count=1); bad=0; assert k==1   # always newer than any published one
tags=subprocess.run(['git','-C',R,'tag','-l','v*','--sort=v:refname'],capture_output=True,text=True,check=True).stdout.split()
assert tags,'no published versions found: fetch the tags'
with sync_playwright() as p:
    b=p.chromium.launch()
    for tag in tags:
        d=T+'/'+tag
        if not os.path.exists(d): os.makedirs(d); subprocess.run(f'git -C {R} archive {tag} | tar x -C {d} && cd {d} && npm run -s build',shell=True,check=True)
        cur={'h':open(d+'/dist/branch-stock.html').read()}
        c=b.new_context(viewport={'width':390,'height':844},timezone_id='Asia/Kolkata'); pg=c.new_page(); pg.set_default_timeout(6000); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
        pg.route('http://app.test/**',lambda r:r.fulfill(body=cur['h'],content_type='text/html')); t=lambda x=200:pg.wait_for_timeout(x)
        pg.goto('http://app.test/'); pg.wait_for_selector('h1')
        for n in ['Eastwood','Phagwara']:
            pg.goto('http://app.test/#/'); t(); pg.click('[data-a=add-branch]'); pg.fill('#nm',n); pg.click('#dlg [type=submit]'); t()
            pg.evaluate("document.querySelectorAll('[data-f=avail]').forEach((e,i)=>{e.value=String(900+i*3);e.dispatchEvent(new Event('change',{bubbles:true}))})"); pg.fill('[data-f=add][data-i=burger]','50'); pg.keyboard.press('Tab'); pg.click('[data-a=calculate]'); t()
            pg.click('[data-a=hand]'); pg.fill('#find','crispy'); pg.fill('[data-sold]','10'); pg.keyboard.press('Tab'); pg.click('[data-a=close-day]'); t()
            if pg.locator('[data-a=rej-no]').count(): pg.click('[data-a=rej-no]'); t()
        if pg.locator('[data-f=left]').count(): pg.fill('[data-f=left][data-i=burger]','7'); pg.keyboard.press('Tab')
        # menu: change amounts, add a dish, delete a dish, confirm one; items: rename, add, switch off
        pg.goto('http://app.test/#/menu'); t(); pg.fill('#q','crispy potato'); pg.click('[data-dishedit]>>nth=0'); pg.fill('.lq>>nth=0','3'); pg.keyboard.press('Tab'); pg.fill('#rn','Crispy Burger HER NAME'); pg.click('#dlg [type=submit]'); t()
        pg.click('[data-a=new-dish]'); pg.fill('#rn','Her New Dish'); pg.click('[data-a=add-line]'); pg.select_option('.li','paneer'); pg.fill('.lq>>nth=0','77'); pg.keyboard.press('Tab'); pg.click('#dlg [type=submit]'); t()
        pg.fill('#q','masala fries'); pg.click('[data-dishedit]>>nth=0'); pg.click('[data-a=del-dish]'); pg.click('#dlg [type=submit]'); t()
        pg.goto('http://app.test/#/settings'); t(); pg.click('[data-itemedit=paneer]'); pg.fill('#in','Paneer (Amul)'); pg.click('#dlg [type=submit]'); t(); pg.click('[data-a=new-item]'); pg.fill('#in','Ketchup'); pg.click('#dlg [type=submit]'); t(); pg.uncheck('[data-on=mint]'); t(400)
        a=pg.evaluate(GET); cur['h']=new; pg.goto('about:blank'); pg.goto('http://app.test/'); pg.wait_for_selector('.branches'); t(500)
        for h in ['menu','settings','history','']: pg.goto('http://app.test/#/'+h); t(120)
        pg.click('[data-open]>>nth=0'); t(); z=pg.evaluate(GET)
        same={k:json.dumps(a.get(k),sort_keys=True)==json.dumps(z.get(k),sort_keys=True) for k in ['items','recipes','branches','days','lastBackup','layouts']}
        al=all(z['aliases'].get(k)==v for k,v in a['aliases'].items()); cp=pg.evaluate(GETK) or []; copied=bool(cp) and json.dumps(cp[0]['state'],sort_keys=True)==json.dumps(a,sort_keys=True); shown=pg.evaluate("document.body.innerText.includes('Paneer (Amul)')")
        n=(len(a['recipes']),len(a['items']),sum(len(x) for x in a['days'].values())); ok=all(same.values()) and al and shown and copied and not errs; bad+=not ok
        print('PASS' if ok else '**FAIL**',tag,'-> now | dishes,items,days',n,[k for k,v in same.items() if not v],'' if al else 'aliases changed','' if copied else 'no copy',errs)
    # go back to the copy after something was deleted
    pg.goto('http://app.test/#/settings'); t(); pg.click('[data-delb]>>nth=0'); pg.click('#dlg [type=submit]'); t(); pg.click('summary:has-text("Copies the app made")'); pg.click('[data-copy="1"]'); pg.click('#dlg [type=submit]'); t(300)
    y=pg.evaluate(GET); ok=all(json.dumps(a[k],sort_keys=True)==json.dumps(y[k],sort_keys=True) for k in ['items','recipes','branches','days']); bad+=not ok; print('PASS' if ok else '**FAIL**','going back to the copy')
    # reading fails at startup: nothing may be written over
    pg.add_init_script("if(location.hash==='#/broken'){IDBObjectStore.prototype.get=function(){throw Error('disk')}}"); pg.goto('about:blank'); pg.goto('http://app.test/#/broken'); t(2200); says='Could not open the saved data' in pg.inner_text('main'); pg.evaluate("location.hash='#/menu'"); t(); pg.goto('about:blank'); pg.goto('http://app.test/#/'); t(600); z=pg.evaluate(GET)
    ok=says and json.dumps(y,sort_keys=True)==json.dumps(z,sort_keys=True); bad+=not ok; print('PASS' if ok else '**FAIL**','a failed read at startup changes nothing')
sys.exit(1 if bad else 0)
