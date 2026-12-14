'use strict';
const {duel,D,root,fs,path}=require('./harness');
const ids=Object.keys(D.fighters),arenas=Object.keys(D.stages);
const rows=[];
function sweep(tag,count,penalty,policies,baseSeed=4079) {
  for(let seed=0;seed<count;seed++)for(let i=0;i<4;i++)for(let j=0;j<4;j++) {
    if(i===j)continue;
    const arena=arenas[(seed+i+j)%4],options={seed:baseSeed+seed*101+i*11+j,left:ids[i],right:ids[j],arena,repeatPenalty:penalty};
    rows.push({tag,...options,...duel(options,policies)});
  }
}
sweep('tactical',12,.16,['ai','ai']);
sweep('repeat-with-decay',4,.16,['repeat','ai']);
sweep('repeat-without-decay',4,0,['repeat','ai']);
sweep('held-guard',3,.16,['guard','ai']);
sweep('holdout-tactical',20,.16,['ai','ai'],83591);
function summary(tag) {
  const s=rows.filter(r=>r.tag===tag);
  const mean=k=>+(s.reduce((a,r)=>a+r[k],0)/s.length).toFixed(2);
  return {rounds:s.length,leftWins:s.filter(r=>r.winner===0).length,rightWins:s.filter(r=>r.winner===1).length,
    draws:s.filter(r=>r.winner===2).length,timeouts:s.filter(r=>r.seconds>=98.99).length,
    meanSeconds:mean('seconds'),meanHealthContacts:mean('hits'),meanClashes:mean('clashes'),
    meanCommittedAttacks:mean('starts'),meanWhiffs:mean('whiffs'),meanStamina:mean('meanStamina'),
    fighterWins:Object.fromEntries(ids.map(id=>[id,s.filter(r=>r.winner===0?r.left===id:r.winner===1&&r.right===id).length]))};
}
const report=Object.fromEntries([...new Set(rows.map(r=>r.tag))].map(k=>[k,summary(k)]));
console.log(JSON.stringify(report,null,2));
fs.writeFileSync(path.join(root,'evidence','simulations.json'),JSON.stringify({report,rounds:rows},null,2));

