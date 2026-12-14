"""Generate original offline PCM sound effects; no external assets."""
from pathlib import Path
import numpy as np
import wave,base64,json
R=24000
rng=np.random.default_rng(1829)
root=Path(__file__).resolve().parents[1]
def t(d):return np.arange(int(R*d))/R
def _biquad_bp(x, f0, bw):
    w0 = 2.0 * np.pi * min(max(f0, 10.0), R * 0.45) / R
    alpha = np.sin(w0) * np.sinh(np.log(2.0) / 2.0 * (bw / max(f0, 1.0)) * w0 / np.sin(w0)) if f0 > 0 else 0.1
    b0 = alpha; b1 = 0.0; b2 = -alpha
    a0 = 1.0 + alpha; a1 = -2.0 * np.cos(w0); a2 = 1.0 - alpha
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0
    y = np.empty_like(x)
    x1 = x2 = y1 = y2 = 0.0
    for i in range(len(x)):
        xi = float(x[i])
        yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, xi
        y2, y1 = y1, yi
        y[i] = yi
    return y
def noise(d,lo=100,hi=9000):
    x=rng.normal(size=len(t(d)))
    f0 = np.sqrt(lo * hi)
    bw = max(50.0, hi - lo)
    x = _biquad_bp(_biquad_bp(x, f0, bw), f0, bw)
    return x/(np.std(x)+1e-8)*.28
def chirp(d,a,b):
    u=t(d);return np.sin(2*np.pi*(a*u+(b-a)*u*u/(2*d)))
def env(d,attack=.004,decay=.10):
    u=t(d);return np.minimum(u/attack,1)*np.exp(-u/decay)*np.minimum((d-u)/.018,1)
def ring(d,freqs,decay=.2):
    u=t(d);return sum(np.sin(2*np.pi*f*u+np.sin(2*np.pi*7*u)*.3)*np.exp(-u/(decay/(1+i*.23)))/(1+i*.7) for i,f in enumerate(freqs))*np.minimum(u/.003,1)
def hit(d,heavy=False):
    return (.8*chirp(d,145 if heavy else 230,35)*env(d,.003,.09 if heavy else .045)+.8*noise(d,180,3800)*env(d,.002,.045)+.25*noise(d,2400,8000)*env(d,.001,.012))
def sweep(d,blade=False):
    u=t(d);e=np.sin(np.pi*u/d)**2
    return e*(noise(d,700 if blade else 180,9500 if blade else 2800)*1.3+(.17*chirp(d,2100,480) if blade else .15*chirp(d,260,65)))
def metal(d,heavy=False):
    return .65*ring(d,[730,1137,1964,2731,3895,5220],.21 if heavy else .13)+noise(d,1700,11000)*env(d,.001,.045)+.4*chirp(d,135,40)*env(d,.002,.06)
def magic(d,release=False):
    u=t(d);e=np.sin(np.pi*u/d)**1.1
    return e*(.32*chirp(d,160 if release else 85,70 if release else 390)+.22*chirp(d,373,1100)+.19*np.sin(2*np.pi*60*u)*np.sin(2*np.pi*19*u)+noise(d,600,6700)*.65)
def steps(d,stage,land=False):
    f={'mere':(100,350,1900),'yard':(185,1400,7500),'rift':(100,800,8500),'abbey':(76,500,4000)}[stage]
    return (.65*chirp(d,f[0],38)+noise(d,f[1],f[2])*.85)*env(d,.006,.07 if land else .035)+(ring(d,[380,719,1270],.06)*.16 if stage=='yard' else 0)
def ambient(stage,d=8):
    u=t(d)
    # Periodic, band-limited noise constructed in frequency space, naturally seamless.
    f=np.fft.rfftfreq(len(u),1/R); a=rng.normal(size=len(f))+1j*rng.normal(size=len(f))
    band={'mere':(100,1300),'yard':(40,450),'rift':(65,800),'abbey':(180,2500)}[stage]
    a*=np.exp(-((f-band[0])/(band[1]-band[0]))**2)/(1+f/180)
    a[0]=0; x=np.fft.irfft(a,n=len(u));x/=np.std(x)+1e-8
    mod=.65+.25*np.sin(2*np.pi*u/d)+.1*np.sin(4*np.pi*u/d+1)
    return x*.12*mod+.05*np.sin(2*np.pi*round(band[0]*d)/d*u)
samples={}
def put(n,x,peak=.85,loop=False):
    if not loop:x=x*np.minimum((len(x)-1-np.arange(len(x)))/max(1,int(R*.012)),1)
    x=x/(max(np.max(np.abs(x)),1e-8))*peak
    samples[n]=np.int16(np.clip(x,-1,1)*32767)
for i in range(3):
    put('punch'+str(i),hit(.24));put('heavy'+str(i),hit(.40,True))
    put('slash'+str(i),sweep(.24+i*.025,True));put('whoosh'+str(i),sweep(.19+i*.025))
put('kick',hit(.32,True)*.8+noise(.32,300,4200)*env(.32,.003,.055))
put('steel',metal(.75));put('steelHeavy',metal(.95,True))
put('block',hit(.25)*.55+ring(.25,[310,640,1110],.09)*.4)
put('breach',hit(.55,True)+noise(.55,900,8000)*env(.55,.002,.12)+ring(.55,[250,711,1710],.14)*.4)
put('evade',sweep(.26));put('charge',magic(.65));put('bolt',magic(.48,True));put('magicHit',magic(.45,True)+hit(.45,True))
put('clash',metal(1.05,True)+hit(1.05,True)*.7)
put('select',ring(.16,[530,795],.045));put('reveal',magic(.6)+ring(.6,[196,294,392],.24)*.35)
put('release',sweep(.45,True));put('round',ring(.8,[147,220,294,440],.31));put('end',ring(1.15,[110,165,220],.48)+hit(1.15,True)*.5)
# Distinct new-combo cues, cloth movement, and unarmed bind.
put('elbowSwing',sweep(.23)*.65+noise(.23,450,3500)*env(.23,.025,.065)*.42)
put('aerialSweep',sweep(.38)*.88+chirp(.38,240,62)*np.sin(np.pi*t(.38)/.38)**2*.30)
put('elbowImpact',hit(.29,True)+noise(.29,900,6500)*env(.29,.001,.022)*.5)
put('aerialImpact',hit(.43,True)+chirp(.43,88,29)*env(.43,.002,.11)*.7)
put('reverseWhistle',sweep(.31,True)+ring(.31,[1290,2220,3380],.075)*.20)
put('unarmedBind',hit(.45,True)+noise(.45,300,2100)*env(.45,.002,.085)*.6)
for st in ['mere','yard','rift','abbey']:
    for i in range(3):put(f'{st}_step{i}',steps(.14,st))
    put(st+'_land',steps(.32,st,True));put(st+'_ambient',ambient(st),.65,True)
# Embedded PCM works under file://; WAV preview uses identical samples.
(root/'assets'/'sound-bank.js').write_text('window.ARENA_PCM_RATE='+str(R)+';window.ARENA_PCM='+json.dumps({k:base64.b64encode(v.astype("<i2").tobytes()).decode() for k,v in samples.items()},separators=(',',':'))+';\n')
def wav(path,x):
    with wave.open(str(path),'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(R);w.writeframes(x.astype('<i2').tobytes())
ev=root/'evidence'; ev.mkdir(exist_ok=True)
order=['mere_step0','yard_land','abbey_step0','whoosh0','punch0','heavy1','kick','slash1','steel','steelHeavy','block','breach','evade','charge','bolt','magicHit','clash','select','reveal','release','round','end','elbowSwing','aerialSweep','elbowImpact','aerialImpact','reverseWhistle','unarmedBind']
wav(ev/'sound-effects-preview.wav',np.concatenate([np.concatenate([samples[k],np.zeros(R//5,dtype=np.int16)]) for k in order]))
(ev/'sound-bank.json').write_text(json.dumps({'sampleRate':R,'count':len(samples),'samples':{k:{'seconds':len(v)/R,'peak':int(np.max(np.abs(v.astype(np.int32)))),'rms':float(np.sqrt(np.mean((v.astype(float)/32768)**2)))} for k,v in samples.items()},'previewOrder':order},indent=2))
