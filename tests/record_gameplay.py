"""Capture the real Chrome page and Web Audio bus, then mux timestamped frames with FFmpeg."""
import base64
from pathlib import Path
import json
import subprocess
import tempfile
import argparse
from browser_driver import Browser,ROOT

CAP='''(()=>{
  const stream=inspectArena.audioStream(),chunks=[];
  const recorder=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus'});
  recorder.ondataavailable=e=>chunks.push(e.data);
  window.takeAudio=()=>new Promise(resolve=>{
    recorder.onstop=()=>{const file=new FileReader();file.onload=()=>resolve(file.result.split(",")[1]);file.readAsDataURL(new Blob(chunks,{type:recorder.mimeType}));};
    recorder.stop();
  });
  recorder.start();
  return Date.now()/1000;
})()'''
out=ROOT/'evidence'
def mux(name,frames,audio,started):
    frames=sorted((t,p) for t,p in frames if t is not None)
    if len(frames)<30:raise RuntimeError('Not enough real compositor frames for '+name)
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        lines=['ffconcat version 1.0']
        for i,(t,data) in enumerate(frames):
            jpg=f'{i:04d}.jpg';(root/jpg).write_bytes(base64.b64decode(data))
            lines+=[f"file '{jpg}'"]
            if i+1<len(frames):lines+=[f'duration {max(.012,frames[i+1][0]-t):.6f}']
        lines+=[f"file '{len(frames)-1:04d}.jpg'"]
        (root/'frames.ffconcat').write_text('\n'.join(lines)+'\n',encoding='ascii')
        (root/'audio.webm').write_bytes(base64.b64decode(audio))
        duration=frames[-1][0]-frames[0][0]
        offset=started-frames[0][0]
        call=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i','frames.ffconcat',
              '-itsoffset',str(offset),'-i','audio.webm','-map','0:v:0','-map','1:a:0','-vf','fps=30,format=yuv420p',
              '-c:v','libx264','-crf','21','-c:a','aac','-af','apad','-t',str(duration),'-movflags','+faststart',str(out/(name+'.mp4'))]
        subprocess.run(call,cwd=root,check=True)
    if duration<3:raise RuntimeError('Capture too short')
    return dict(duration_s=round(duration,2),captured_browser_frames=len(frames),audio='Web Audio mixer, captured as Opus and muxed as AAC')

def wait(b,ms):b.js(f'new Promise(r=>setTimeout(r,{ms}))')
def begin(b):
    b.call('Page.bringToFront')
    b.call('Emulation.setFocusEmulationEnabled',enabled=True)
    b.js('inspectArena.allowCaptureFocusChanges();if(inspectArena.paused)resume.click()')
    b.cast=[];b.call('Page.startScreencast',format='jpeg',quality=88,maxWidth=960,maxHeight=600,everyNthFrame=1)
    return b.js(CAP)
def complete(b,name,started):
    audio=b.js('takeAudio()')
    b.call('Page.stopScreencast')
    frames=b.cast;b.cast=None
    print(name,len(frames),'frames; state',b.js('({paused:inspectArena.paused,elapsed:inspectArena.game.elapsed,focus:document.hasFocus()})'),flush=True)
    return name,frames,audio,started
def configure(b,arena,left,right,mode):
    if b.js('inspectArena.live'):b.click('#menu')
    b.click('[data-mode="'+mode+'"]');b.click('#arenas [data-id="'+arena+'"]');b.click('#roster [data-id="'+left+'"]')
    b.js('opponent.value='+json.dumps(right)+';opponent.dispatchEvent(new Event("change"))')
    b.click('#enter');b.wait('inspectArena.frameTimes.length>12')

def duel():
    b=Browser()
    try:
        b.call('Emulation.setDeviceMetricsOverride',width=960,height=600,deviceScaleFactor=1,mobile=False)
        b.open();b.click('#lobby .sound')
        configure(b,'rift','phantom','viper','fight')
        started=begin(b)
        for key,delay in [('d',400),('ArrowRight',490),('ArrowLeft',400),(' ',430),('w',640),('f',140),
                          ('ArrowUp',720),('ArrowDown',460),('Shift',300),('ArrowRight',550)]:
            if key in ('d','Shift'):
                b.key(key,True);wait(b,delay);b.key(key,False)
            else:b.tap(key);wait(b,delay)
        wait(b,900)
        if b.errors:raise RuntimeError(b.errors)
        return complete(b,'01-live-duel',started)
    finally:b.close()
def clash():
    b=Browser()
    try:
        b.call('Emulation.setDeviceMetricsOverride',width=960,height=600,deviceScaleFactor=1,mobile=False)
        b.open();b.click('#lobby .sound')
        configure(b,'yard','titan','titan','practice')
        b.js("""(()=>{
          if(inspectArena.paused)resume.click();
          const g=inspectArena.game,[p,e]=g.f;
          inspectArena.holdFixtureClock(true);
          p.x=690;e.x=852;g.cooldown=0;Combat.attack(g,p,'right');Combat.attack(g,e,'right');
          for(let i=0;i<80&&!g.clash;i++)inspectArena.stepFixtureClock(1);
          if(!g.clash)throw Error('Opening strikes did not collide');
        })()""")
        b.wait('!clashPanel.hidden')
        b.shot('clash-selection')
        started=begin(b)
        for k in ['ArrowRight','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']:
            b.tap(k);wait(b,180)
        assert b.js('inspectArena.game.clash?.phase==="film"')
        b.js('inspectArena.holdFixtureClock(false)')
        b.wait('!inspectArena.game.clash',18)
        b.tap('ArrowRight');wait(b,1000)
        if b.errors:raise RuntimeError(b.errors)
        return b.version,complete(b,'02-five-beat-clash',started)
    finally:b.close()
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--clash-only',action='store_true')
    args=parser.parse_args()
    a=None if args.clash_only else mux(*duel())
    version,take=clash()
    c=mux(*take)
    facts={'browser':version,'duel':a,'clash':c}
    if a is None and (out/'recordings.json').exists():
        facts['duel']=json.loads((out/'recordings.json').read_text()).get('duel')
    (out/'recordings.json').write_text(json.dumps(facts,indent=2))
    print(a,c)
if __name__=='__main__':main()
