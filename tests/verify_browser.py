"""Verify the extracted file:// game with real Chromium keyboard and pointer input."""
from browser_driver import Browser,ROOT
import argparse,json,time,statistics

parser=argparse.ArgumentParser()
parser.add_argument('--browser');parser.add_argument('--software',action='store_true')
args=parser.parse_args()
b=Browser(args.browser,args.software);checks=[];times={}
def passed(name):
    checks.append(name);print('PASS',name,flush=True)
def fixture(script):
    return b.js('(()=>{const g=inspectArena.game,[p,e]=g.f;'+script+'})()')
def start(mode,arena,left='titan',right='phantom'):
    if b.js('inspectArena.live'):b.click('#menu')
    b.click('[data-mode="'+mode+'"]');b.click('#arenas [data-id="'+arena+'"]');b.click('#roster [data-id="'+left+'"]')
    b.js('opponent.value='+json.dumps(right)+';opponent.dispatchEvent(new Event("change"))')
    b.click('#enter');b.wait('inspectArena.frameTimes.length>12')
def frames():
    # Keep full frame intervals. Exclude setup, screenshot and navigation by bracketing a fresh window.
    a=b.js('new Promise(resolve=>{let t=[],last;function sample(n){if(last!==undefined)t.push(n-last);last=n;if(t.length>=100)resolve(t);else requestAnimationFrame(sample)}requestAnimationFrame(sample)})')
    ordered=sorted(a)
    return {'samples':len(a),'mean_ms':round(statistics.mean(a),2),'median_ms':round(statistics.median(a),2),
            'p95_ms':round(ordered[94],2),'effective_fps':round(1000/statistics.mean(a),1)}
def silhouette():
    # Read the transparent actor layer immediately after a normal animation frame.
    return b.js("""new Promise(resolve=>requestAnimationFrame(()=>{
      const g=inspectArena.game,v=inspectArena.view, gpu=inspectArena.renderer.startsWith('WebGL');
      const cv=document.getElementById(gpu?'mesh':'fallback'),w=cv.width,h=cv.height;
      let px;
      if(gpu){
        const gl=cv.getContext('webgl2');px=new Uint8Array(w*h*4);
        gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);
      } else px=cv.getContext('2d').getImageData(0,0,w,h).data;
      const bounds=g.f.map(f=>{
        const pts=Array.from({length:15},(_,i)=>Motion.point(f,i));
        if(f.id==='phantom')pts.push(Motion.blade(f).tip);
        const x=pts.map(p=>p.x*v.k+v.x),y=pts.map(p=>p.y*v.k+v.y);
        return [Math.min(...x)-91*v.k,Math.max(...x)+91*v.k,Math.min(...y)-65*v.k,Math.max(...y)+40*v.k];
      });
      let outside=0;const counts=[0,0];
      for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
        if(px[4*((gpu?h-y-1:y)*w+x)+3]<128)continue;
        const i=bounds.findIndex(r=>x>=r[0] && x<=r[1] && y>=r[2] && y<=r[3]);
        if(i<0)outside++;else counts[i]++;
      }
      resolve({counts,outside});
    }))""")
try:
    b.open()
    b.wait('document.readyState==="complete"')
    b.shot('01-match-setup') if not args.software else None
    passed('Extracted index.html opened over file://')
    if not args.software:
        assert b.js('Object.values(inspectArena.gpu).every(Boolean)'),b.js('inspectArena.gpu')
        passed('GPU environment, animated depth shadows and instanced FX')
    b.click('.helpBtn');b.wait('guide.open');b.click('#debug');b.click('#debug');b.click('#closeGuide')
    b.click('#lobby .sound');assert b.js('inspectArena.sound');b.click('#lobby .sound')
    passed('Field guide, collision toggle and audio gesture')
    for arena,left,right in [('mere','titan','phantom'),('yard','phantom','viper'),('rift','void','titan'),('abbey','viper','void')]:
        start('practice',arena,left,right)
        assert b.js('inspectArena.game.arena')==arena
        b.click('#hold');pos=b.js('inspectArena.game.elapsed');time.sleep(.12)
        assert b.js('inspectArena.game.elapsed')==pos;b.click('#resume')
        b.wait('inspectArena.game.elapsed>.55')
        if not args.software:
            extent=silhouette()
            assert min(extent['counts'])>350 and extent['outside']==0,extent
        else:
            assert b.js('inspectArena.renderer')=='Canvas sprite atlas'
            b.shot('canvas-fallback')
        if not args.software:
            times[arena]=frames();b.shot('arena-'+arena)
        passed(arena+' arena, fighter selection, pause and resume')
        if args.software:break
    start('practice','mere')
    b.key('d',True);b.wait('inspectArena.game.f[0].x>560');b.key('d',False)
    b.js('inspectArena.holdFixtureClock(true)')
    b.tap('w');b.js('inspectArena.stepFixtureClock(12)')
    assert b.js('inspectArena.game.f[0].y>30')
    b.js('inspectArena.stepFixtureClock(110);inspectArena.holdFixtureClock(false)')
    assert b.js('inspectArena.game.f[0].y===0')
    b.key('Shift',True);b.wait('inspectArena.game.f[0].guard');b.key('Shift',False)
    b.js('inspectArena.holdFixtureClock(true)')
    b.tap(' ');b.js('inspectArena.stepFixtureClock(1)')
    assert b.js('inspectArena.game.f[0].evade>0')
    b.js('inspectArena.stepFixtureClock(65);inspectArena.holdFixtureClock(false)')
    passed('Movement, jump, guard and evasion via keyboard')
    fixture('p.x=600;e.x=701;')
    b.tap('f');b.wait('inspectArena.game.f[0].armed')
    b.tap('ArrowRight');b.wait('inspectArena.game.f[0].attack?.powered');b.wait('inspectArena.game.f[1].hp<100')
    if not args.software:b.shot('combat-impact')
    b.wait('!inspectArena.game.f[0].attack')
    b.tap('ArrowRight');b.wait('inspectArena.game.f[0].attack?.name==="jab" && !inspectArena.game.f[0].attack.powered')
    passed('Single-use special and subsequent normal attack with animated contact')
    b.wait('!inspectArena.game.f[0].attack')
    fixture('p.x=300;e.x=680;')
    b.tap('ArrowDown');b.wait('inspectArena.props[0].glow>0')
    passed('Kick strikes a lantern through its world-space volume')
    start('lab','abbey','void')
    b.js('clip.value="roundkick";clip.dispatchEvent(new Event("change"))')
    b.click('#bones');b.wait('inspectArena.game.f[0].clip==="roundkick"')
    b.click('#labplay');phase=b.js('inspectArena.game.f[0].phase');time.sleep(.18)
    assert b.js('inspectArena.game.f[0].phase')==phase
    b.click('#replay');b.wait('inspectArena.game.f[0].phase>.4')
    assert b.js('clip.options.length')==31
    if not args.software:b.shot('motion-lab')
    passed('31-clip lab, playback pause, replay and skeleton overlay')
    start('practice','yard','titan','titan')
    # Only the positions, cooldown and dummy intention are fixtures. The game detects the actual collision.
    fixture("p.x=690;e.x=852;g.cooldown=0;Combat.attack(g,p,'right');Combat.attack(g,e,'right');")
    b.wait('!clashPanel.hidden')
    b.js('inspectArena.holdFixtureClock(true)')
    if not args.software:b.shot('clash-selection')
    for key in ['ArrowRight','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']:b.tap(key)
    assert b.js('inspectArena.game.clash?.phase==="film"')
    assert b.js('inspectArena.game.clash.cards')==[0,1,2,3,0]
    b.js('for(let i=0;i<300&&inspectArena.game.clash.beat<2;i++)inspectArena.stepFixtureClock(1); inspectArena.stepFixtureClock(29)')
    if not args.software:b.shot('clash-cinematic')
    b.js('for(let i=0;i<300&&inspectArena.game.clash.beat<4;i++)inspectArena.stepFixtureClock(1)')
    b.tap('ArrowRight')
    b.js('for(let i=0;i<150&&!inspectArena.game.f[0].attack;i++)inspectArena.stepFixtureClock(1)')
    assert b.js('!inspectArena.game.clash&&inspectArena.game.f[0].attack?.name==="jab"&&inspectArena.game.f.every(f=>f.effect?.exchanges===3)')
    b.js('inspectArena.holdFixtureClock(false)')
    timings=b.js('inspectArena.inputFrameLatency')
    passed('Collision-triggered clash, five ordered keys and buffered re-entry')
    start('fight','rift','void','viper')
    if not args.software:
        times['live_duel']=frames()
        # Restore a fresh full-health round for the controlled projectile sequence.
        start('fight','rift','void','viper')
    fixture('p.x=550;e.x=805;e.hp=1;')
    b.tap('f');b.tap('ArrowRight');b.wait('inspectArena.game.result===0')
    b.wait('inspectArena.round===2');assert b.js('inspectArena.game.f[1].hp')==100
    fixture('p.x=550;e.x=805;e.hp=1;')
    b.tap('f');b.tap('ArrowRight');b.wait('!pausePanel.hidden && pauseTitle.textContent==="Victory"')
    b.click('#resume');b.wait('!inspectArena.live')
    passed('Void projectile, round reset, two-win match completion and return to setup')
    b.call('Emulation.setDeviceMetricsOverride',width=390,height=844,deviceScaleFactor=1,mobile=True)
    start('practice','abbey')
    assert b.js('stage.getBoundingClientRect().width')==390
    assert not b.js('document.documentElement.scrollWidth>innerWidth')
    passed('Portrait viewport and full-width arena')
    if b.errors:raise AssertionError(b.errors)
    external=[u for u in b.requests if u.startswith(('http:','https:'))]
    assert not external,external
    passed('No JavaScript exceptions or external page requests')
    report={'browser':b.version,'renderer':b.js('inspectArena.renderer'),'url_scheme':'file',
            'viewport':[1280,800],'checks':checks,'frame_pacing':times,'input_diagnostics':timings,'gpu':b.js('inspectArena.gpu'),'exceptions':b.errors,'external_requests':external}
    (ROOT/'evidence'/('browser-fallback.json' if args.software else 'browser.json')).write_text(json.dumps(report,indent=2))
finally:b.close()

