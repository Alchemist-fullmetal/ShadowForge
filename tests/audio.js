'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
global.window={};require('../assets/sound-bank.js');
let started=0,stopped=0;
const param=()=>({value:0,setTargetAtTime(v){this.value=v;},setValueAtTime(){},exponentialRampToValueAtTime(){}});
class Node{constructor(){for(const k of ['gain','threshold','knee','ratio','attack','release','pan','frequency','playbackRate'])this[k]=param();}connect(n){return n;}disconnect(){}start(){started++;}stop(){stopped++;this.onended?.();}}
class Context{constructor(){this.destination=new Node();this.currentTime=0;}createGain(){return new Node();}createDynamicsCompressor(){return new Node();}createStereoPanner(){return new Node();}createBufferSource(){return new Node();}createOscillator(){return new Node();}resume(){return Promise.resolve();}createBuffer(ch,n,rate){const a=new Float32Array(n);return {length:n,sampleRate:rate,getChannelData:()=>a};}}
window.AudioContext=Context;const Audio=require('../js/audio.js'),a=new Audio();assert(a.setEnabled(true));
for(const name of Object.keys(window.ARENA_PCM)){const b=a.sample(name),samples=b.getChannelData(0);assert(samples.length>1000);let peak=0;for(const v of samples){assert(Number.isFinite(v));peak=Math.max(peak,Math.abs(v));}assert(peak>.1&&peak<1);}
for(const arena of ['mere','yard','rift','abbey']){a.setStage(arena);assert(a.ambient.loop);a.event({type:'step'},arena);a.event({type:'land'},arena);}
for(const type of ['jump','arm','bolt','dodge','slip','guard','breach','clash','bind','beat','filmSwing','filmReset','clashHit','choose','reveal','release','round','end','prop'])a.event({type,ids:[0,1],kind:'blade'},'yard');
for(const kind of ['hand','foot','bolt','blade'])for(const type of ['attack','hit','graze'])a.event({type,kind,empowered:true,heavy:true},'mere');
for(const n of ['charge','bolt','magicHit','clash','steel','steelHeavy','kick','breach','select','reveal','round','end','evade'])assert(a.counts[n]>0,n);
for(const move of ['elbow_rise','aerial_kick','sword_reverse','sword_cleave']){const kind=move.startsWith('sword')?'blade':move==='elbow_rise'?'hand':'foot';a.event({type:'attack',kind,move},'mere');a.event({type:'hit',kind,move},'mere');}a.event({type:'clash',kind:'hand'},'mere');for(const n of ['elbowSwing','aerialSweep','elbowImpact','aerialImpact','reverseWhistle','unarmedBind'])assert(a.counts[n]>0,n);
assert(a.voices.size<=32);a.pause(true);const old=started;a.event({type:'hit'},'mere');assert.equal(started,old);assert.equal(a.master.gain.value,0);a.pause(false);a.setVolume(.4);assert.equal(a.master.gain.value,.4);a.setEnabled(false);assert.equal(a.master.gain.value,0);a.stopStage();assert.equal(a.ambient,null);
const report={sampleCount:Object.keys(window.ARENA_PCM).length,started,stopped,playedCueNames:Object.keys(a.counts),maxVoices:32,scope:'Actual PCM decoding and instrumented Web Audio API stub; routing, lifecycle, pause, volume, looping and voice-cap checks. Not browser playback or subjective mix assessment.'};fs.writeFileSync(path.join(__dirname,'../evidence/audio-routing.json'),JSON.stringify(report,null,2));console.log(report);
