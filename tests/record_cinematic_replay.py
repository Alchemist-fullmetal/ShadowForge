"""Render a frame-paced inspection replay from real in-browser match frames."""
import base64
import json
import subprocess
import tempfile
from pathlib import Path
from browser_driver import Browser,ROOT

b=Browser()
try:
    b.call('Emulation.setDeviceMetricsOverride',width=960,height=600,deviceScaleFactor=1,mobile=False)
    b.open();b.js('inspectArena.allowCaptureFocusChanges()')
    b.call('Emulation.setFocusEmulationEnabled',enabled=True)
    b.click('[data-mode=practice]');b.click('#arenas [data-id=yard]')
    b.js("opponent.value='titan';opponent.dispatchEvent(new Event('change'))")
    b.click('#enter');b.wait('inspectArena.frameTimes.length>12')
    b.js("""(()=>{
      const g=inspectArena.game,[p,e]=g.f;
      inspectArena.holdFixtureClock(true);
      p.x=690;e.x=852;g.cooldown=0;
      Combat.attack(g,p,'right');Combat.attack(g,e,'right');
      for(let i=0;i<70&&!g.clash;i++)inspectArena.stepFixtureClock(1);
      if(!g.clash)throw Error('No opening physical contact');
    })()""")
    for key in ['ArrowRight','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']:b.tap(key)
    trace=[]
    with tempfile.TemporaryDirectory() as folder:
        prefix=Path(folder)
        for i in range(96):
            if i==73:b.tap('ArrowRight')
            b.js('inspectArena.captureFixtureFrame(5)')
            pic=b.call('Page.captureScreenshot',format='jpeg',quality=88,fromSurface=True)
            (prefix/f'{i:04d}.jpg').write_bytes(base64.b64decode(pic['data']))
            if i%24==0:trace.append(b.js('inspectArena.game.clash?.beat??null'))
        assert not b.errors,b.errors
        assert b.js('!inspectArena.game.clash')
        b.close()
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-framerate','24','-i',str(prefix/'%04d.jpg'),
            '-c:v','libx264','-pix_fmt','yuv420p','-crf','19','-movflags','+faststart',
            str(ROOT/'evidence'/'03-clash-frame-study.mp4')],check=True)
    (ROOT/'evidence'/'cinematic-frame-study.json').write_text(json.dumps(dict(frames=96,fps=24,duration_s=4,
        timing='Five production simulation steps per captured Chrome frame',beat_at_second=trace,audio=False),indent=2))
finally:
    if b.proc.poll() is None:b.close()
