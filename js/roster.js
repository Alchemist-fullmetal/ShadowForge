'use strict';
const ArenaData = (() => {
  const fighters = {
    titan: {name:'Titan', style:'Iron fist', discipline:'Close-range pressure', color:'#e1ad75', scale:1.07, speed:254, light:'jab', heavy:'hook', power:'shield', stance:'fightidle'},
    phantom: {name:'Phantom', style:'Longsword', discipline:'Blade reach', color:'#9dc9da', scale:1, speed:266, light:'slash', heavy:'combo', power:'dash', stance:'guard'},
    viper: {name:'Viper', style:'Kickboxing', discipline:'Fast footwork', color:'#a4c698', scale:.97, speed:292, light:'cross', heavy:'roundkick', power:'kick', stance:'fightidle'},
    void: {name:'Void', style:'Channeling', discipline:'Ranged pressure', color:'#c6abe0', scale:.98, speed:263, light:'jab', heavy:'roundkick', power:'spell', stance:'fightidle'}
  };
  const stages = {
    mere:{name:'Vesper Mere', region:'The drowned forest', material:'Wet timber', color:'#bdb1ff', light:[.72,.63,.95], fx:'motes', prop:'lantern', root:146.83, grip:.96},
    yard:{name:'Last Platform', region:'The iron district', material:'Riveted iron', color:'#e0bd72', light:[.82,.88,.58], fx:'cinders', prop:'signal', root:98, grip:1},
    rift:{name:'The Black Reach', region:'The obsidian wastes', material:'Volcanic glass', color:'#bab7dc', light:[.68,.7,.92], fx:'ash', prop:'shard', root:110, grip:1.02},
    abbey:{name:'Winter Abbey', region:'The northern heights', material:'Packed snow', color:'#d0e4ef', light:[.78,.87,.98], fx:'snow', prop:'chime', root:130.81, grip:.92}
  };
  const move = (kind, damage, cost, time, open, close, step, heavy=false) => ({kind,damage,cost,time,open,close,step,heavy});
  const moves = {
    jab:move('hand',8,8,.43,.18,.53,13), cross:move('hand',10,10,.50,.22,.62,20),
    hook:move('hand',15,16,.67,.45,.79,29,true), slash:move('blade',8,12,.60,.22,.64,9),
    combo:move('blade',15,20,.95,.24,.65,22,true), kick:move('foot',11,12,.61,.37,.66,21),
    roundkick:move('foot',16,18,.74,.46,.76,44,true), shield:move('hand',18,19,.76,.32,.81,60,true),
    sword_reverse:move('blade',12,14,.69,.18,.78,20), sword_cleave:move('blade',16,19,.83,.24,.81,27,true),
    elbow_rise:move('hand',14,16,.85,.15,.85,26,true), aerial_kick:move('foot',15,18,.84,.17,.84,46,true),
    dash:move('blade',19,22,.77,.21,.67,88,true), spell:move('bolt',16,18,.79,.37,.40,0,true)
  };
  const actions=['Strike','Critical Strike','Guard','Recover'];
  stages.mere.sun=[.35,.72,-.35];stages.yard.sun=[-.70,.66,.22];
  stages.rift.sun=[.18,.52,-.68];stages.abbey.sun=[-.45,.88,.20];
  const slots=[.8,.9,1,1.15,1.15];
  return {fighters,stages,moves,actions,slots,W:1600,H:900,floor:758,scale:174};
})();
if(typeof module!=='undefined') module.exports=ArenaData;
