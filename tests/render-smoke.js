'use strict';
const {C,D,M,make,dt,root,fs,path}=require('./harness');
const vm=require('node:vm'),assert=require('node:assert/strict');
let calls=0;
const gradient=()=>({addColorStop(pos){assert(Number.isFinite(pos)&&pos>=0&&pos<=1);}});
function canvas(){
  const cv={width:1280,height:800,getBoundingClientRect(){return {width:1280,height:800};}};
  const methods=['save','restore','translate','scale','rotate','beginPath','closePath','moveTo','lineTo','quadraticCurveTo','stroke','fill','fillRect','clearRect','setTransform','drawImage','ellipse','arc','clip','strokeText','fillText'];
  const ctx={canvas:cv,createLinearGradient:gradient,createRadialGradient:gradient};
  for(const m of methods)ctx[m]=(...args)=>{calls++;for(const a of args)if(typeof a==='number')assert(Number.isFinite(a),m+': '+args);};
  cv.getContext=()=>ctx;return cv;
}
const land=canvas(),fx=canvas();
const context={ArenaData:D,Combat:C,Motion:M,devicePixelRatio:1,document:{createElement:canvas,querySelector:s=>s==='#land'?land:fx,querySelectorAll:()=>[land,fx]},
  Image:class {constructor(){this.naturalWidth=this.width=1200;this.naturalHeight=this.height=550;} }};
vm.createContext(context);
for(const file of ['environment.js','scenery.js'])vm.runInContext(fs.readFileSync(path.join(root,'js',file),'utf8'),context);
const scenery=vm.runInContext('new Scenery()',context);scenery.resize();
for(const arena of Object.keys(D.stages)){
  scenery.reset();const g=make({arena,left:'phantom',right:'titan'});
  g.f[1].x=g.f[0].x+130;C.attack(g,g.f[0],'right');
  for(let i=0;i<72;i++){
    C.tick(g,dt,[{},{}]);for(const e of g.events)scenery.event(e,g);g.events.length=0;
    if(i===20)scenery.event({type:'hit',p:{x:650,y:630},amount:20,heavy:true},g);
    if(i===30)scenery.event({type:'land',f:g.f[0]},g);
    const v=scenery.view(g,dt);scenery.backdrop(g,v,dt);scenery.foreground(g,v,dt,true,true);
  }
}
assert(calls>10000);
const report={stages:Object.keys(D.stages),framesPerStage:72,canvasCalls:calls,scope:'Canvas API stub; validates execution paths and finite numeric coordinates, not pixels, GPU, visual quality or browser performance.'};
fs.writeFileSync(path.join(root,'evidence','render-smoke.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
