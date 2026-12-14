'use strict';
(() => {
  const $=id=>document.getElementById(id), D=ArenaData, data=Motion.prepare(window.FIGHTER_DATA);
  const scenery=new Scenery(),audio=new ArenaAudio(),render=new FighterRenderer($('mesh'),$('fallback'),globalThis.FIGHTER_GEOMETRY,data);
  scenery.onProp=id=>audio.event({type:'prop'},id,scenery.cam);
  let soundChosen=false;
  function syncSound(){document.querySelectorAll('.sound').forEach(n=>n.textContent=audio.on?'Sound on':'Sound off');}
  let left='titan',right='phantom',arena='mere',mode='fight',game,live=false,paused=false;
  let score=[0,0],round=1,roundDelay=0,matchDone=false,last=performance.now(),debt=0,hudDebt=0,noticeTime=0;
  let labPause=false,clip='fightidle',labTime=0,frames=[],testSeed=null;
  const latency=[], inputMarks=[], held=new Set(),edges=[],step=1/120,arrows=['arrowright','arrowup','arrowleft','arrowdown'];
  const defaultBindings={a:'a',d:'d',w:'w',arrowright:'arrowright',arrowleft:'arrowleft',arrowup:'arrowup',arrowdown:'arrowdown',f:'f',shift:'shift',' ':' '};
  const bindingNames={a:'Move left',d:'Move right',w:'Jump',arrowright:'Attack right / Strike',arrowleft:'Attack left / Guard',arrowup:'Heavy / Critical Strike',arrowdown:'Kick / Recover',f:'Empower',shift:'Guard (hold)',' ':'Smart evade'};
  let bindings={...defaultBindings},captureKey=null,hints=true;
  try{const saved=JSON.parse(localStorage.getItem('shadow-forge-bindings-v1'));if(saved&&Object.keys(defaultBindings).every(k=>typeof saved[k]==='string')&&new Set(Object.keys(defaultBindings).map(k=>saved[k])).size===10&&!Object.values(saved).includes('escape'))bindings=Object.fromEntries(Object.keys(defaultBindings).map(k=>[k,saved[k]]));}catch(e){}
  const keyLabel=k=>({arrowleft:'←',arrowright:'→',arrowup:'↑',arrowdown:'↓',' ':'Space',shift:'Shift',escape:'Esc'}[k]||k.toUpperCase());
  const keyName=k=>keyLabel(bindings[k]||k);
  const physicalToAction=k=>Object.keys(bindings).find(a=>bindings[a]===k)||(k==='escape'?'escape':null);
  const actionTips=['Interrupts critical · punishes recover','Breaks guard · punishes recover','Stops strike · loses to critical','Beats guard · loses to attacks'];
  const actionMarks=['✦','✷','◇','✧'];
  const uiFighterColors={titan:'#b99a61',phantom:'#96aab6',viper:'#a1ae8d',void:'#ad969d'};
  const actionColors=['#c1a474','#bc8175','#a3b3bd','#9eae8e'];
  const svg=(paths)=>`<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths}</svg>`;
  const actionIcons=[
    svg('<path d="M38 4L43 5L41 11L19 33L15 29Z" fill="currentColor" fill-opacity=".35"/><path d="M12 25l12 12M17 32L7 42M4 39l5 5M8 12l8 8M4 19l6 3"/><path d="M32 9l7 7"/>'),
    svg('<path d="M24 3l5 12 13-4-7 12 10 9-14 1-7 12-5-12-14-1 10-9-7-12 13 4Z" fill="currentColor" fill-opacity=".2"/><path d="M26 10L17 25h9l-4 13 12-18H24Z" fill="currentColor"/>'),
    svg('<path d="M24 4L40 10v13c0 10-7 17-16 21C15 40 8 33 8 23V10Z" fill="currentColor" fill-opacity=".2"/><path d="M24 10l10 4v9c0 7-4 12-10 15-6-3-10-8-10-15v-9Z"/><path d="M24 16v15m-7-8h14"/>'),
    svg('<path d="M9 22a15 15 0 0 1 26-10l5 5m0-9v9h-9M39 26a15 15 0 0 1-26 10l-5-5m0 9v-9h9"/><path d="M24 13l6 11-6 11-6-11Z" fill="currentColor" fill-opacity=".35"/>')];
  const meterIcons=[svg('<path d="M28 3L11 27h13l-4 18 17-26H24Z" fill="currentColor"/>'),svg('<path d="M24 3l15 21-15 21L9 24Z"/><path d="M24 12l8 12-8 12-8-12Z" fill="currentColor"/>'),svg('<path d="M24 5l15 6v13c0 9-6 15-15 20C15 39 9 33 9 24V11Z"/><path d="M24 13v14m0 6v1"/>')];
  const themes=['shogun','ronin','ashen'];
  function setTheme(value){const migrated=({eclipse:'shogun',ember:'ashen',frost:'ronin'})[value]||value;const t=themes.includes(migrated)?migrated:'shogun';document.documentElement.dataset.theme=t;for(const id of ['lobbyTheme','guideTheme'])$(id).value=t;try{localStorage.setItem('shadow-forge-theme',t);}catch(e){}}
  let savedTheme;try{savedTheme=localStorage.getItem('shadow-forge-theme');}catch(e){}setTheme(savedTheme);
  for(const id of ['lobbyTheme','guideTheme'])$(id).onchange=e=>setTheme(e.target.value);

  function saveBindings(){try{localStorage.setItem('shadow-forge-bindings-v1',JSON.stringify(bindings));}catch(e){}refreshBindings();}
  function refreshBindings(){
    $('keyBindings').replaceChildren();for(const [action,name] of Object.entries(bindingNames)){const label=document.createElement('span'),b=document.createElement('button');label.textContent=name;b.textContent=captureKey===action?'Press a key…':keyName(action);b.dataset.bind=action;b.onclick=()=>{captureKey=action;refreshBindings();$('bindingStatus').textContent='Press a new key for '+name+'.';};$('keyBindings').append(label,b);}
    const label=document.createElement('span');label.textContent='Pause / resume';const key=document.createElement('kbd');key.textContent='Esc';$('keyBindings').append(label,key);
    [...$('cards').children].forEach((b,i)=>b.querySelector('kbd').textContent=keyName(arrows[i]));
    $('combatHints').innerHTML=[['a','Left'],['d','Right'],['w','Jump'],['arrowright','Lead'],['arrowleft','Reverse'],['arrowup','Heavy'],['arrowdown','Kick'],['shift','Guard'],[' ','Evade'],['f','Empower']].map(([k,n])=>'<span><kbd>'+escapeText(keyName(k))+'</kbd> '+n+'</span>').join('');
    const groups=[['Move',['a','d','w'],'Position & jump'],['Attack',['arrowleft','arrowright','arrowup','arrowdown'],'Directional attacks'],['Defend',['shift',' '],'Hold guard / evade'],['Empower',['f'],'Tap, then attack'],['Clash',arrows,'Choose five actions'],['Pause',['escape'],'Open guide anytime']];
    $('guideQuick').innerHTML=groups.map(([title,ks,desc])=>'<div><b>'+title+'</b>'+ks.map(k=>'<kbd>'+escapeText(keyName(k))+'</kbd>').join('')+'<br>'+desc+'</div>').join('');
    renderMoves();
  }
  function escapeText(t){return String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function renderMoves(){const id=$('guideFighter').value||left, d=D.fighters[id],n=x=>x.replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase());const k=keyName;const rows=[[k('arrowright')+' (lead)',n(d.light)],[k('arrowleft')+' (reverse)',id==='phantom'?'Slash':'Cross'],[k('arrowdown'),'Kick'],[k('arrowup'),n(d.heavy)],[k('f')+' → attack',n(d.power)],[k('arrowright')+' then '+k('arrowleft'),id==='phantom'?'Sword combo':'Hook'],[k('arrowleft')+' then '+k('arrowup'),id==='phantom'?'Reverse sword slash':'Elbow uppercut'],[k('arrowup')+' then '+k('arrowdown'),id==='phantom'?'Sword cleave':'Flying kick'],[k('arrowdown')+' then '+k('arrowup'),n(d.heavy)]];const node=$('moveList');node.replaceChildren();for(const [keys,move] of rows){const a=document.createElement('kbd'),b=document.createElement('span');a.textContent=keys;b.textContent=move;node.append(a,b);}}
  function clearInputs(){held.clear();edges.length=0;inputMarks.length=0;debt=0;}
  function announce(text,duration){$('notice').textContent=text;noticeTime=duration;}
  function selectArena(id){
    arena=id;const s=D.stages[id],index=Object.keys(D.stages).indexOf(id)+1;
    $('cover').style.backgroundImage='url("assets/arenas/'+id+'.webp")';
    $('locationName').textContent=s.name;$('locationRegion').textContent=s.region;
    $('locationIndex').textContent='ARENA 0'+index+' / 04';
    $('arenaName').textContent=s.name;$('surface').textContent=s.name+'  /  '+s.material;
    for(const b of $('arenas').children){const yes=b.dataset.id===id;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes);}
  }
  for(const [id,s] of Object.entries(D.stages)){
    const b=document.createElement('button');b.dataset.id=id;b.title=s.name;b.setAttribute('aria-label',s.name);
    b.style.backgroundImage='url("assets/arenas/'+id+'.webp")';b.onclick=()=>selectArena(id);$('arenas').append(b);
  }
  selectArena(arena);
  function selectFighter(id){
    left=id;
    $('guideFighter').value=id;renderMoves();
    for(const b of $('roster').children){const yes=b.dataset.id===id;b.classList.toggle('active',yes);b.setAttribute('aria-pressed',yes);}
  }
  for(const [id,f] of Object.entries(D.fighters)){
    const b=document.createElement('button');b.dataset.id=id;b.title=f.discipline;b.style.setProperty('--fighter',uiFighterColors[id]);
    b.innerHTML='<img alt="" src="assets/'+id+'.png"><span><b>'+f.name+'</b><small>'+f.style+'</small></span>';
    b.onclick=()=>selectFighter(id);$('roster').append(b);$('opponent').append(new Option(f.name,id));
  }
  for(const [id,f] of Object.entries(D.fighters))$('guideFighter').append(new Option(f.name,id));$('guideFighter').onchange=renderMoves;
  selectFighter(left);$('opponent').value=right;$('opponent').onchange=e=>right=e.target.value;
  for(const b of document.querySelectorAll('.mode'))b.onclick=()=>{
    mode=b.dataset.mode;for(const n of document.querySelectorAll('.mode')){const yes=n===b;n.classList.toggle('active',yes);n.setAttribute('aria-pressed',yes);}
    $('enter').innerHTML=({fight:'Enter duel',practice:'Enter practice',lab:'Open motion lab'})[mode]+' <b>→</b>';
    $('modeDetail').textContent=({fight:'Best of three rounds · Face a tactical AI opponent.',practice:'Learn combos, guard timing and rehearse the five-beat clash.',lab:'Inspect skeletal clips, playback speed and bone positions.'})[mode];$('opponent').disabled=mode==='lab';$('difficulty').disabled=mode!=='fight';
  };
  for(let i=0;i<2;i++)$('status'+i).innerHTML='<div class="portrait"><img alt=""><span class="portraitSeal">◇</span></div><div class="gaugeBody"><div class="fighterline"><b></b><small></small><div class="roundPips"><i></i><i></i></div></div><div class="hpbar" role="meter" aria-label="Vitality" aria-valuemin="0" aria-valuemax="100"><div class="gaugeTrack"><i class="damageTrail"></i><i class="fill"></i></div><span class="gaugeText"><span>VITALITY</span><strong></strong></span></div><div class="meters"><div class="stbar" role="meter" aria-label="Stamina" aria-valuemin="0" aria-valuemax="100"><div class="gaugeTrack"><i></i></div><span><span class="meterGlyph">'+meterIcons[0]+' STA</span><strong></strong></span></div><div class="enbar" role="meter" aria-label="Energy" aria-valuemin="0" aria-valuemax="100"><div class="gaugeTrack"><i></i></div><span><span class="meterGlyph">'+meterIcons[1]+' EN</span><strong></strong></span></div><div class="stressbar" role="meter" aria-label="Guard stress" aria-valuemin="0" aria-valuemax="100"><div class="gaugeTrack"><i></i></div><span><span class="meterGlyph">'+meterIcons[2]+' GUARD</span><strong></strong></span></div></div><div class="subline"></div></div>';
  const filmNodes=Array.from({length:5},(_,i)=>{const n=document.createElement('i');n.textContent=String(i+1);$('filmBeats').append(n);return n;});
  function hud(){
    const c=game.clash;
    $('timer').textContent=mode==='fight'?String(Math.ceil(game.time)).padStart(2,'0'):'∞';
    $('timer').parentElement.classList.toggle('urgent',mode==='fight'&&game.time<=15);$('round').textContent=mode==='fight'?'ROUND '+String(round).padStart(2,'0'):mode==='practice'?'PRACTICE':'MOTION LAB';
    for(let i=0;i<2;i++){
      const box=$('status'+i),f=game.f[i],d=D.fighters[f.id],effect=f.effect;
      box.style.setProperty('--fighter',uiFighterColors[f.id]);const portrait=box.querySelector('img');if(portrait.dataset.id!==f.id){portrait.dataset.id=f.id;portrait.src='assets/ui/'+f.id+'-portrait.png';}
      box.querySelector('.fighterline b').textContent=d.name;
      box.querySelector('small').textContent=(i?(mode==='practice'?'Dummy':'CPU'):'Player')+' / '+d.style;
      [...box.querySelectorAll('.roundPips i')].forEach((n,j)=>n.classList.toggle('won',j<score[i]));
      for(const [selector,n] of [['.hpbar',f.hp],['.stbar',f.stamina],['.enbar',f.energy],['.stressbar',f.stress]]){const g=box.querySelector(selector),value=Math.max(0,Math.min(100,n));if(selector==='.hpbar'){g.querySelector('.fill').style.width=value+'%';g.querySelector('.damageTrail').style.width=value+'%';}else g.querySelector('i').style.width=value+'%';g.querySelector('strong').textContent=Math.ceil(value);g.setAttribute('aria-valuenow',Math.ceil(value));}
      box.classList.toggle('danger',f.hp<=25);box.classList.toggle('stressed',f.stress>=72);box.classList.toggle('armed',f.armed);
      const dominant=effect?effect.v.indexOf(Math.max(...effect.v)):0;
      box.querySelector('.subline').textContent=f.armed?'◆ Empowered':effect?D.actions[dominant]+'  ·  '+effect.time.toFixed(1)+'s  /  '+effect.exchanges+' exchanges':f.stress>=72?'Exposed guard':f.guard?(f.cover||'center')+' guard':'';
    }
    $('status1').hidden=mode==='lab';
    $('clashPanel').hidden=c?.phase!=='select';$('film').hidden=c?.phase!=='film'||!!c.exit||c.beat<0;
    $('stage').classList.toggle('selecting',c?.phase==='select');$('stage').classList.toggle('cinematic',c?.phase==='film'&&!c.exit);$('rehearse').hidden=mode!=='practice';$('rehearse').disabled=!!c; $('combatHints').hidden=!hints||mode==='lab'||!!c;
    if(c?.phase==='select'){
      $('count').textContent=Math.max(0,c.remaining).toFixed(1)+'s';$('slotCount').textContent=c.cards.length+' / 5';
      $('clashPanel').style.setProperty('--remaining',Math.max(0,c.remaining/10));
      [...$('slots').children].forEach((n,i)=>{
        const action=c.cards[i];const slotKey=action===undefined?'empty':String(action);if(n.dataset.action!==slotKey){n.dataset.action=slotKey;n.innerHTML='<small class="slotIndex">0'+(i+1)+'</small><b class="slotName">'+(action===undefined?'—':actionMarks[action]+' '+D.actions[action])+'</b>';n.style.setProperty('--slot',action===undefined?'#a79f90':actionColors[action]);}n.dataset.weight=D.slots[i].toFixed(2);
        n.classList.toggle('filled',c.cards[i]!==undefined);
        n.classList.toggle('next',i===c.cards.length);
      });
    }else if(c?.phase==='film'&&c.beat>=0){
      const actA=D.actions[c.cards[c.beat]], actB=D.actions[c.opponent[c.beat]], beatRes=c.beats[c.beat];
      const tag=beatRes===0?'Bind':(beatRes>0?'Player wins':'CPU wins');
      const landed=c.current?.landed; $('filmLeft').textContent=actA;$('filmRight').textContent=actB;$('filmResult').textContent=landed?tag:'Exchange '+(c.beat+1)+' / 5';filmNodes.forEach((n,i)=>{n.className=i<c.beat||i===c.beat&&landed?(c.beats[i]>0?'win':c.beats[i]<0?'loss':'tie'):i===c.beat?'current':'';});
    }
  }
  for(let i=0;i<5;i++)$('slots').append(document.createElement('span'));
  function choose(i){
    const t=performance.now();if(!Combat.choose(game,i))return;
    hud();inputMarks.push({type:'clash choice',time:t});if(inputMarks.length>32)inputMarks.shift();
  }
  D.actions.forEach((title,i)=>{const b=document.createElement('button');b.className='action a'+i;b.innerHTML='<kbd></kbd><span class="actionIcon">'+actionIcons[i]+'</span><b>'+title+'</b><small>'+actionTips[i]+'</small>';b.onclick=()=>choose(i);$('cards').append(b);});
  refreshBindings();
  $('resetBindings').onclick=()=>{captureKey=null;bindings={...defaultBindings};saveBindings();$('bindingStatus').textContent='Default keys restored.';};
  for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>{captureKey=null;for(const n of document.querySelectorAll('[data-tab]'))n.setAttribute('aria-selected',String(n===b));for(const n of document.querySelectorAll('[data-page]'))n.hidden=n.dataset.page!==b.dataset.tab;refreshBindings();};
  $('hintToggle').onclick=()=>{hints=!hints;$('hintToggle').textContent='Hints '+(hints?'on':'off');$('hintToggle').setAttribute('aria-pressed',String(hints));if(game)hud();};
  $('rehearse').onclick=()=>{if(mode==='practice'&&!paused&&!game.clash){clearInputs();Combat.rehearse(game);for(const e of game.events){scenery.event(e,game);audio.event(e,arena,scenery.cam);}game.events.length=0;hud();}};
  function startRound(){
    clearInputs();paused=false;roundDelay=0;audio.pause(false);if(mode!=='lab'){audio.setStage(arena);audio.event({type:'round'},arena);}
    game=Combat.create(data,{left,right,arena,mode,level:$('difficulty').value,seed:testSeed??crypto.getRandomValues(new Uint32Array(1))[0]});
    scenery.reset();$('hold').textContent='Pause';$('pausePanel').hidden=true;
    $('lab').hidden=mode!=='lab';$('stage').classList.toggle('laboratory',mode==='lab');
    if(mode==='lab'){game.f[0].x=800;labTime=0;labPause=false;$('labplay').textContent='Pause clip';}
    announce(mode==='fight'?'Round '+round:'',1.1);hud();
  }
  function enter(){
    if(!soundChosen){audio.setEnabled(true);syncSound();soundChosen=true;}
    live=true;score=[0,0];round=1;matchDone=false;
    $('lobby').hidden=true;$('stage').hidden=false;scenery.resize();startRound();last=performance.now();frames=[];
  }
  function setup(){
    live=false;paused=false;audio.stopStage();audio.pause(true);clearInputs();$('stage').hidden=true;$('lobby').hidden=false;
    if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
    $('enter').focus();
  }
  $('enter').onclick=enter;$('menu').onclick=setup;
  function pause(on){
    if(!live||matchDone)return;
    paused=on;audio.pause(on);clearInputs();$('pausePanel').hidden=!on;$('hold').textContent=on?'Resume':'Pause';
    $('pauseTitle').textContent='Paused';$('pauseText').textContent=D.stages[arena].name;
    $('resume').textContent='Resume';
  }
  $('hold').onclick=()=>pause(!paused);$('resume').onclick=()=>matchDone?setup():pause(false);$('newMatch').onclick=enter;
  $('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen().catch(()=>{});
  let guideResume=false;
  for(const b of document.querySelectorAll('.helpBtn'))b.onclick=()=>{
    guideResume=live&&!paused&&!matchDone;if(guideResume)pause(true);$('guide').showModal();
  };
  $('guide').onclose=()=>{captureKey=null;if(guideResume)pause(false);guideResume=false;};
  $('closeGuide').onclick=()=>$('guide').close();
  document.querySelectorAll('.sound').forEach(b=>b.onclick=()=>{
    soundChosen=true;audio.toggle();syncSound();if(live&&mode!=='lab'&&audio.on)audio.setStage(arena);
  });
  $('volume').oninput=e=>audio.setVolume(e.target.value);
  for(const k in data.titan.clips)$('clip').append(new Option(k.replaceAll('_',' ').replace(/\b\w/g,m=>m.toUpperCase()),k));
  $('clip').value=clip;$('clip').onchange=e=>{clip=e.target.value;labTime=0;};
  $('replay').onclick=()=>{labTime=0;labPause=false;$('labplay').textContent='Pause clip';};
  $('labplay').onclick=()=>{labPause=!labPause;$('labplay').textContent=labPause?'Play clip':'Pause clip';};
  function keyDown(k){
    if(!live||$('guide').open||held.has(k))return;
    if(k==='escape'){pause(!paused);return;}
    if(paused||matchDone||roundDelay)return;
    held.add(k);
    if(game.clash?.phase==='select'){if(arrows.includes(k))choose(arrows.indexOf(k));return;}
    if((!game.clash||game.clash.beat===4||game.clash.exit)&&!['a','d','shift'].includes(k)){
      if(game.clash&&edges.length>=2)edges.shift();if(edges.length<6)edges.push(k);
    }
  }
  window.addEventListener('keydown',e=>{
    const raw=e.key.toLowerCase();
    if($('guide').open&&captureKey){e.preventDefault();if(e.repeat)return;const action=captureKey;captureKey=null;if(raw==='escape'){$('bindingStatus').textContent='Binding cancelled.';refreshBindings();return;}if(!/^[a-z0-9 ]$/.test(raw)&&!['arrowright','arrowleft','arrowup','arrowdown','shift'].includes(raw)){$('bindingStatus').textContent='Use a letter, number, arrow, Shift or Space.';refreshBindings();return;}const other=Object.keys(bindings).find(k=>bindings[k]===raw);if(other&&other!==action)bindings[other]=bindings[action];bindings[action]=raw;saveBindings();$('bindingStatus').textContent=bindingNames[action]+' → '+keyLabel(raw);return;}
    if(!live||$('guide').open||e.repeat||['INPUT','SELECT'].includes(e.target.tagName))return;
    const k=physicalToAction(raw);if(k){e.preventDefault();keyDown(k);}
  });
  window.addEventListener('keyup',e=>{const k=physicalToAction(e.key.toLowerCase());if(k)held.delete(k);});
  window.addEventListener('blur',()=>{
    if(fixtureRecording)return;
    if(live&&!paused&&!matchDone&&!$('guide').open)pause(true);
    clearInputs();
  });
  document.addEventListener('visibilitychange',()=>{if(!fixtureRecording&&document.hidden&&live&&!matchDone)pause(true);});
  for(const b of document.querySelectorAll('[data-k]')){
    b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);keyDown(b.dataset.k);};
    b.onpointerup=b.onpointercancel=()=>held.delete(b.dataset.k);
  }
  function command(){
    const cmd={move:Number(held.has('d'))-Number(held.has('a')),guard:held.has('shift')};
    for(let i=0;i<edges.length;){
      const k=edges[i];
      if(arrows.includes(k)){if(cmd.key)break;const raw=k.slice(5);
        cmd.key=game.f[0].dir===-1&&['left','right'].includes(raw)?(raw==='left'?'right':'left'):raw;
      }
      else if(k==='f'){if(cmd.key)break;cmd.arm=true;}else if(k==='w')cmd.jump=true;else if(k===' ')cmd.dodge=true;
      edges.splice(i,1);
    }
    return cmd;
  }
  function advance(){
    if(mode==='lab'){
      const f=game.f[0];if(!labPause)labTime+=step*Number($('rate').value);
      Motion.change(f,clip,true);f.phase=labTime/data[f.id].clips[clip].duration;Motion.sample(f,data,step);
      return;
    }
    if(roundDelay>0) {
      roundDelay-=step;
      for(const f of game.f){f.phase+=step/data[f.id].clips[f.clip].duration;Motion.sample(f,data,step);}
      if(roundDelay<=0){
        if(score.some(s=>s>=2)){
          matchDone=true;paused=true;audio.pause(true);$('pausePanel').hidden=false;$('pauseTitle').textContent=score[0]>=2?'Victory':'Defeat';
          $('pauseText').textContent=D.fighters[left].name+'  '+score.join(' – ')+'  '+D.fighters[right].name;
          $('resume').textContent='Match setup';clearInputs();
        }else {round++;startRound();}
      }
      return;
    }
    const cmd=game.stop>0||game.clash?{}:command();
    Combat.tick(game,step,[cmd,mode==='fight'?'ai':{}]);
    for(const e of game.events){
      scenery.event(e,game);audio.event(e,arena,scenery.cam);
      if(e.type==='clash'){edges.length=0;announce('',0);hud();}
      if(e.type==='slip')announce('Perfect evade',.65);
      if(e.type==='breach')announce('Guard breached',.7);
      if(e.type==='beat'||e.type==='release')hud();
      if(e.type==='after')announce('Clash  '+e.wins.join(' — '),1);
      if(e.type==='end'){
        const winner=game.result;
        if(winner!==2){score[winner]++;Motion.change(game.f[1-winner],'death',false,true);}
        roundDelay=1.65;announce(winner===2?'Draw':winner===0?'Round won':'Round lost',1.6);
      }
    }
    game.events.length=0;
  }
  let lastView,fixtureClockHeld=false,fixtureRecording=false,fixtureRender=null;
  function frame(now){
    const real=(now-last)/1000;last=now;
    if(live){
      if(!paused){
        const dt=fixtureClockHeld?0:Math.min(.12,Math.max(0,real));debt+=dt;
        if(!fixtureClockHeld&&game.clash?.phase==='select')game.clash.remaining-=Math.max(0,real-dt);
        while(debt>=step && !paused){debt-=step;advance();}
        const drawn=fixtureRender?.dt??dt;
        noticeTime-=drawn;if(noticeTime<=0)$('notice').textContent='';
        const view=scenery.view(game,drawn);lastView=view;
        const stage=D.stages[arena];
        const lights=scenery.activeLights(game,stage);
        scenery.backdrop(game,view,drawn);
        render.draw(mode==='lab'?[game.f[0]]:game.f,view,stage,scenery.light,lights,game.clash?.phase==='film'?1:0,scenery,drawn);
        scenery.foreground(game,view,drawn,$('debug').checked,mode==='lab'&&$('bones').checked,!!render.gl);
        if(render.gl)render.effects.draw(view,scenery,stage);
        scenery.adaptQuality(real*1000);
        if(mode!=='lab')audio.music(stage,$('muteMusic').checked);
        if(audio.amb)audio.amb.gain.setTargetAtTime($('muteAmbience').checked?0:.22,audio.ctx.currentTime,.05);
        hudDebt+=drawn;if(hudDebt>=.08){hudDebt=0;hud();}
        for(const mark of inputMarks.splice(0)){latency.push({type:mark.type,ms:performance.now()-mark.time});if(latency.length>120)latency.shift();}
        frames.push(real*1000);if(frames.length>360)frames.shift();
        if(fixtureRender){fixtureRender.done();fixtureRender=null;}
      }
    }
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize',()=>{if(live)scenery.resize();});
  // The opt-in diagnostic view also drives reproduction from the packaged browser test.
  if(location.hash==='#verify')window.inspectArena={
    get game(){return game;},get frameTimes(){return frames.slice();},get inputFrameLatency(){return latency.slice();},get view(){return lastView;},
    get renderer(){return render.gl?'WebGL2 skeletal mesh':'Canvas sprite atlas';},
    get gpu(){return {stage:!!scenery.stageGL?.gl,shadow:!!render.shadowMap?.ready,particles:!!render.effects};},
    holdFixtureClock(value){fixtureClockHeld=!!value;debt=0;},
    allowCaptureFocusChanges(){fixtureRecording=true;},
    stepFixtureClock(steps){if(fixtureClockHeld)for(let i=0;i<Math.min(steps,500);i++)advance();},
    captureFixtureFrame(steps){
      if(!fixtureClockHeld||fixtureRender||!live||paused)throw Error('Fixture clock is not ready');
      const count=Math.max(0,Math.min(20,steps|0));
      for(let i=0;i<count;i++)advance();
      return new Promise(done=>fixtureRender={dt:count*step,done});
    },
    audioStream(){return audio.captureStream();},
    setSeed(value){testSeed=value;},get live(){return live;},get paused(){return paused;},
    get sound(){return audio.on;},get props(){return scenery.props;},get round(){return round;}
  };
  requestAnimationFrame(frame);
})();
