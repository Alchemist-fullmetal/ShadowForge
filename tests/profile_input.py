"""Measure delivered keydown to first rendered attack-state observation."""
import json
import statistics
from browser_driver import Browser,ROOT

b=Browser()
try:
    b.open();b.click('[data-mode=practice]');b.click('#enter')
    b.wait('inspectArena.frameTimes.length>=30',20)
    b.js("""(()=>{
      window.attackSamples=[];
      addEventListener('keydown',e=>{
        if(e.key!=='ArrowRight')return;
        const start=performance.now();
        function observed(){
          const a=inspectArena.game.f[0].attack;
          if(a?.name==='jab' && a.t>0){attackSamples.push(performance.now()-start);return;}
          if(performance.now()-start<700)requestAnimationFrame(observed);
        }
        requestAnimationFrame(observed);
      },true);
    })()""")
    for i in range(12):
        b.wait('!inspectArena.game.f[0].attack && !inspectArena.game.stop',8)
        b.tap('ArrowRight')
        b.wait(f'attackSamples.length==={i+1}',6)
    data=b.js('attackSamples')
    gpu=b.js("""(()=>{
      const g=mesh.getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');
      return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);
    })()""")
    result=dict(browser=b.version,gpu=gpu,samples_ms=[round(t,2) for t in data],median_ms=round(statistics.median(data),2),
                max_ms=round(max(data),2),measure='Delivered keydown to first requestAnimationFrame observer of the attack pose after the game render callback')
    (ROOT/'evidence'/'input-profile.json').write_text(json.dumps(result,indent=2));print(result)
    assert not b.errors,b.errors
finally:b.close()
