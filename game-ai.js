import{ACTIONS,DICE,chargeSymbols,cardChargeDefinition,cardChargeTotal,cardChargeThreshold,cardChargeOptions,productionAt,placementPlayer,cityAt,createTransportRouteFinder,assignCardSymbol,assignSymbol}from"./game-engine.js";
const SYMBOL_WEIGHT={Population:3,Labor:2,Ideas:2,Money:2,Leadership:2,Nature:2,Science:2,Engineering:2,Industry:2,Command:1,Equipment:1,Weapons:1};
export function choosePlacement(g,board){
 const pi=placementPlayer(g),existing=g.players[pi].cities||[],existingTypes=new Set();
 for(const city of existing){const b=g.boards?.[city.moon||g.moon]||g.board;try{for(const[k,n]of Object.entries(productionAt(b,city.row,city.col)))if(n>0)existingTypes.add(k)}catch{}}
 const placed=g.players.flatMap(p=>p.cities.filter(x=>(x.moon||g.moon)===g.moon));
 let best=null;
 for(let r=0;r<board.rows;r++)for(let c=0;c<board.columns;c++){
  if(placed.length>=4||placed.some(x=>x.row===r+1&&x.col===c+1)||placed.some(x=>Math.abs(x.row-(r+1))+Math.abs(x.col-(c+1))===1))continue;
  const terrain=board.terrain[r][c];let score=terrain==="plains"||terrain==="ice_fields"||terrain==="highlands"||terrain==="basin"?4:terrain==="crater"?5.5:terrain==="geyser"?4.5:0;
  for(const e of [...(board.barriers.horizontal_edges||[]),...(board.barriers.vertical_edges||[])])if(e.between.some(s=>s===`r${r+1}c${c+1}`))score+=({river:1,mountain:1,methane_river:1,ice_ridge:1}[e.type]||0);
  let output={},outputScore=-Infinity;for(const craterChoice of ["highlands","basin"])for(const geyserChoice of ["plains","ice_fields"]){try{const candidate=productionAt(board,r+1,c+1,craterChoice,geyserChoice);const value=Object.entries(candidate).reduce((n,[k,v])=>n+v*(existingTypes.has(k)?1.5:4),0);if(value>outputScore){outputScore=value;output=candidate}}catch{}}
  const types=Object.entries(output).filter(([,n])=>n>0).map(([k])=>k),newTypes=types.filter(k=>!existingTypes.has(k)).length;
  score+=types.length*2+newTypes*3+outputScore*0.45;
  if(existing.length&&newTypes===0)score-=1.5;
  score+=Math.random()*.4;if(!best||score>best.score)best={row:r+1,col:c+1,score};
 }
 return best;
}
function hasLegalBuildOpportunity(g,pi){
 const p=g.players[pi];if(!p)return false;
 const military=(p.upgrades||[]).includes("Military Patrols"),bridge=(p.upgrades||[]).includes("Bridge Building Drones")||military,tunnel=(p.upgrades||[]).includes("Gripper Tbm")||military;
 const key=pt=>`r${pt.row}c${pt.col}`;
 for(const moon of g.moons||[g.moon]){
  const board=g.boards?.[moon]||g.board;if(!board?.terrain)continue;
  const own=p.cities.filter(c=>(c.moon||g.moon)===moon);if(!own.length)continue;
  const edgeMap=new Map();for(const e of [...(board.barriers?.horizontal_edges||[]),...(board.barriers?.vertical_edges||[])])edgeMap.set([e.between[0],e.between[1]].sort().join("|"),e);
  const existing=(g.links||[]).filter(s=>(s.moon||g.moon)===moon),ownEdges=new Set(existing.filter(s=>s.owner===pi).map(s=>[key(s.a),key(s.b)].sort().join("|"))),opponentEdges=new Set(existing.filter(s=>s.owner!==pi).map(s=>[key(s.a),key(s.b)].sort().join("|")));
  const targets=g.players.flatMap((op,oi)=>op.cities.filter(c=>(c.moon||g.moon)===moon&&!(oi===pi&&own.some(x=>x.row===c.row&&x.col===c.col))).map(c=>({row:c.row,col:c.col})));
  const targetKeys=new Set(targets.map(key));
  for(const source of own){
   const start=key(source),queue=[{row:source.row,col:source.col,hasNew:false}],seen=new Set([start]);
   for(let head=0;head<queue.length;head++){
    const current=queue[head],ck=key(current);if(ck!==start&&targetKeys.has(ck)&&current.hasNew)return true;
    for(const[dr,dc]of [[-1,0],[1,0],[0,-1],[0,1]]){
     const next={row:current.row+dr,col:current.col+dc},nk=key(next);if(next.row<1||next.col<1||next.row>board.rows||next.col>board.columns||seen.has(nk))continue;
     const ek=[ck,nk].sort().join("|"),alreadyOwn=ownEdges.has(ek),opponentHas=opponentEdges.has(ek),barrier=edgeMap.get(ek)?.type;
     if(barrier==="chasm"||opponentHas&&!military)continue;
     if(!alreadyOwn&&(["river","methane_river"].includes(barrier)&&!bridge||["mountain","ice_ridge"].includes(barrier)&&!tunnel))continue;
     if(cityAt(g,next.row,next.col,moon)&&!targetKeys.has(nk))continue;
     seen.add(nk);queue.push({row:next.row,col:next.col,hasNew:current.hasNew||!alreadyOwn});
    }
   }
  }
 }
 return false;
}
function aiActionAvailable(g,pi,name,routeFinders){
 const p=g.players[pi],cities=p.cities||[];
 if(name==="Produce")return cities.some(city=>{try{return Object.values(productionAt(g.boards?.[city.moon||g.moon]||g.board,city.row,city.col)).some(n=>n>0)}catch{return false}});
 if(name==="Grow"){const canUpgrade=cities.some(city=>{if(city.level>=6)return false;const distinct=Object.values(city.goods||{}).filter(n=>n>0).length;if(distinct<city.level+1)return false;if(city.level===2&&cities.filter(x=>x.level===3||x.level===4).length>=2)return false;if(city.level===4&&cities.filter(x=>x.level===5||x.level===6).length>=2)return false;return true});const lowCities=cities.filter(city=>[1,2].includes(city.level)).length;if(lowCities>=3)return canUpgrade;return canUpgrade||(g.moons||[g.moon]).some(moon=>{const board=g.boards?.[moon]||g.board;if(!board?.terrain)return false;for(let row=1;row<=board.rows;row++)for(let col=1;col<=board.columns;col++)if(!cityAt(g,row,col,moon))return true;return false})}
 if(name==="Manufacture")return cities.some(city=>{const goods=city.goods||{},distinct=Object.values(goods).filter(n=>n>0).length,canUpgrade=city.level<6&&!(city.level===2&&cities.filter(x=>[3,4].includes(x.level)).length>=2)&&!(city.level===4&&cities.filter(x=>[5,6].includes(x.level)).length>=2),nearUpgrade=canUpgrade&&distinct>=Math.max(0,city.level-1);return [["metal","hydrocarbons"],["industrial","hydrocarbons"]].some(inputs=>inputs.every(k=>(goods[k]||0)>0)&&!(nearUpgrade&&inputs.some(k=>(goods[k]||0)<=1)))});
 if(name==="Build")return hasLegalBuildOpportunity(g,pi);
 if(name==="Transport"){const useful=(resource,dest)=>{const stock=dest.goods?.[resource]||0,distinct=Object.values(dest.goods||{}).filter(n=>n>0).length,upgradeNeed=dest.level<6&&distinct<dest.level+1&&stock===0;return upgradeNeed?6:stock===0?4:stock===1?2:stock===2?0.5:-2};return g.players.some((owner,oi)=>oi===pi&&(owner.cities||[]).some(source=>Object.entries(source.goods||{}).some(([resource,n])=>n>0&&g.players.some((destOwner,di)=>(destOwner.cities||[]).some(dest=>dest!==source&&(dest.moon||g.moon)===(source.moon||g.moon)&&di===pi&&useful(resource,dest)>0&&(()=>{try{return !!(routeFinders.get(source.moon||g.moon)||(()=>{const f=createTransportRouteFinder(g,source.moon||g.moon);routeFinders.set(source.moon||g.moon,f);return f})())({row:source.row,col:source.col},{row:dest.row,col:dest.col},(p.upgrades||[]).includes("High-Speed Cargo Vehicle")?2:1)}catch{return false}})())))));}
 if(name==="Research")return Object.values(g.decks||{}).some(deck=>deck?.length);
 return false;
}
export function aiActionPriority(g,pi,name,routeFinders=new Map()){
 const p=g.players[pi],cities=p?.cities||[];
 if(name==="Produce"){
  let best=0;
  for(const city of cities){
   const board=g.boards?.[city.moon||g.moon]||g.board;
   let output;try{output=productionAt(board,city.row,city.col)}catch{continue}
   let value=0;
   for(const[resource,count]of Object.entries(output)){
    if(count<=0)continue;
    const stock=city.goods?.[resource]||0;
    const stockValue=stock===0?9:stock===1?5:stock===2?2:stock===3?0.5:0.05;
    const distinct=Object.values(city.goods||{}).filter(n=>n>0).length;
    const upgradeNeed=city.level<6&&distinct<city.level+1&&stock===0?3:0;
    value+=count*(stockValue+upgradeNeed);
   }
   best=Math.max(best,value);
  }
  return Math.min(18,best);
 }
 if(name==="Manufacture"){
  let best=0;
  for(const city of cities){
   const goods=city.goods||{},distinct=Object.values(goods).filter(n=>n>0).length;
   const upgradeReady=city.level<6&&distinct>=city.level+1;
   for(const recipe of [{input:["metal","hydrocarbons"],output:"industrial",base:7},{input:["industrial","hydrocarbons"],output:"hightech",base:11}]){
    if(!recipe.input.every(k=>(goods[k]||0)>0))continue;
    const stock=goods[recipe.output]||0;
    let value=stock===0?recipe.base:stock===1?recipe.base*0.65:stock===2?recipe.base*0.3:stock===3?1:0;
    const canUpgrade=city.level<6&&!(city.level===2&&cities.filter(x=>[3,4].includes(x.level)).length>=2)&&!(city.level===4&&cities.filter(x=>[5,6].includes(x.level)).length>=2);
    if(upgradeReady&&recipe.input.some(k=>(goods[k]||0)===1))value*=0.35;
    else if(city.level<6&&stock===0&&distinct<city.level+1)value+=2;
    best=Math.max(best,value);
   }
  }
  return Math.min(18,best);
 }
 if(name==="Grow"){
  const ready=cities.filter(city=>city.level<6&&Object.values(city.goods||{}).filter(n=>n>0).length>=city.level+1&&!(city.level===2&&cities.filter(x=>[3,4].includes(x.level)).length>=2)&&!(city.level===4&&cities.filter(x=>[5,6].includes(x.level)).length>=2));
  if(ready.length){
   const points=[0,1,2,3,5,8,13];
   return Math.max(...ready.map(city=>14+(points[city.level+1]-points[city.level])*2));
  }
  return aiActionAvailable(g,pi,"Grow",routeFinders)?5:0;
 }
 if(name==="Transport")return aiActionAvailable(g,pi,name,routeFinders)?8:0;
 if(name==="Build")return aiActionAvailable(g,pi,name,routeFinders)?7:0;
 if(name==="Research")return aiActionAvailable(g,pi,name,routeFinders)?3:0;
 return 0;
}
function aiCardPriority(card,g,pi){
 const p=g?.players?.[pi],effects=card.effects||[];
 if(!p)return 0;
 const cities=p.cities||[];
 const readyUpgrade=cities.some(c=>c.level<6&&Object.values(c.goods||{}).filter(n=>n>0).length>=c.level+1);
 const lowCities=cities.filter(c=>[1,2].includes(c.level)).length;
 const canFound=lowCities<3&&(g.moons||[g.moon]).some(moon=>{const b=g.boards?.[moon]||g.board;return b?.terrain?.some(row=>row.some((_,i)=>true))&&Array.from({length:b.rows},(_,r)=>r).some(r=>Array.from({length:b.columns},(_,c)=>c).some(c=>!cityAt(g,r+1,c+1,moon)))});
 const productionValue=Math.max(0,...cities.map(c=>{const b=g.boards?.[c.moon||g.moon]||g.board;try{return Object.entries(productionAt(b,c.row,c.col)).reduce((n,[k,v])=>n+v*(Math.max(0,4-(c.goods?.[k]||0))),0)}catch{return 0}}));
 const manufactureValue=cities.reduce((best,c)=>Math.max(best,((c.goods?.metal||0)>0&&(c.goods?.hydrocarbons||0)>0?8:0)+((c.goods?.industrial||0)>0&&(c.goods?.hydrocarbons||0)>0?13:0)),0);
 const growthValue=readyUpgrade?18:canFound?13:1;
 const transportValue=aiActionAvailable(g,pi,"Transport")?11:0;
 const buildValue=aiActionAvailable(g,pi,"Build")?11:1;
 const typeValue=(type,description="")=>{
  const d=String(description).toLowerCase();
  if(type==="Growth")return d.includes("new city")?(canFound?17:1):growthValue;
  if(type==="Produce")return Math.min(19,3+productionValue*0.65);
  if(type==="Manufacture"){const custom=/instead of the normal|create \\d+ goods|equal to the city level|any [234] goods|only for hightech|only for industrial|only create hightech|only create industrial|food \\+ metal|water \\+ metal|as many times as you want|in all of your cities/i.test(description);if(!custom&&!aiActionAvailable(g,pi,"Manufacture"))return 0;return Math.min(19,3+manufactureValue)}
  if(type==="Transport")return transportValue;
  if(type==="Build")return buildValue;
  if(type==="Research")return Object.values(g.decks||{}).some(deck=>deck?.length)?7:0;
  if(type==="Upgrade")return aiUpgradeRetentionValue(card.name,g,pi);
  if(type==="Special")return (card.name==="River Survey Drone"||card.name==="Geological Survey Rover")?aiCardPrioritySpecial(card,g,pi):6;
  return 0;
 };
 const values=effects.map(([type,description])=>typeValue(type,description)).filter(v=>v>0).sort((a,b)=>b-a);
 if(!values.length)return 0;
 // A single card can create a short action sequence. Credit secondary effects,
 // but keep the strongest immediately useful effect dominant.
 let score=values[0]+values.slice(1,3).reduce((n,v)=>n+v*0.28,0)+(values.length>1?2:0);
 const total=cardChargeTotal(card),def=cardChargeDefinition(g.cardChargeData,card.name),threshold=cardChargeThreshold(def),remaining=Math.max(0,threshold-total);
 score+=threshold?Math.max(0,4-remaining)*0.8:0;
 if(total>0)score+=1.5;
 return score;
}
function aiCardPrioritySpecial(card,g,pi){
 const p=g.players[pi],feature=card.name==="River Survey Drone"?["river","methane_river"]:["mountain"];
 const available=(p.cities||[]).filter(c=>[1,2].includes(c.level)).length<3&&(g.moons||[g.moon]).some(moon=>{
  const b=g.boards?.[moon]||g.board;
  return [...(b.barriers?.horizontal_edges||[]),...(b.barriers?.vertical_edges||[])].some(e=>feature.includes(e.type)&&e.between.some(k=>{
   const m=/^r(\d+)c(\d+)$/.exec(k);
   return m&&!g.players.some(owner=>(owner.cities||[]).some(c=>(c.moon||g.moon)===moon&&c.row===Number(m[1])&&c.col===Number(m[2])));
  }));
 });
 return available?17:0;
}
export function chooseDice(g,playerIndex=1){
 const routeFinders=new Map(),pool=g.dicePool,p=g.players[playerIndex],allocated=Object.values(p.charge).filter(n=>n>0).length+(p.hand||[]).filter(card=>cardChargeTotal(card)>0).length;let best=null;
 for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
  const faces=[...DICE[pool[i]],...DICE[pool[j]]];let score=0;
  for(const[name,def]of Object.entries(ACTIONS)){const threshold=Number(g.cardChargeData?.actions?.[name]?.charge)||def.charge,have=p.charge[name]||0,need=threshold-have;if(need<=0||(!have&&allocated>=10)||!aiActionAvailable(g,playerIndex,name,routeFinders))continue;const n=faces.filter(symbol=>chargeSymbols(p,symbol).some(s=>def.symbols.includes(s))).length;const priority=aiActionPriority(g,playerIndex,name,routeFinders)+have/threshold*5;score+=Math.min(need,n)*priority}
  for(const card of p.hand||[]){const def=cardChargeDefinition(g.cardChargeData,card.name),step=cardChargeTotal(card),threshold=cardChargeThreshold(def);if(!def||step>=threshold||(!step&&allocated>=10))continue;const can=pool.slice(i,j+1).some(die=>DICE[die].some(symbol=>cardChargeOptions(p,{symbol,die},def).length));if(can)score+=aiCardPriority(card,g,playerIndex)+step/threshold*4}
  if(!best||score>best.score)best={dice:[pool[i],pool[j]],score};
 }
 return best?.dice||[pool[0],pool[1]];
}
export function chargeAI(g,playerIndex=1){
 const routeFinders=new Map(),p=g.players[playerIndex],data=g.cardChargeData,rolls=g.rolled.flatMap((x,i)=>{const used=x.usesBy?.[playerIndex]??((x.usedBy||[]).includes(playerIndex)?1:0),limit=(p.upgrades||[]).includes("Androids")&&x.symbol==="Population"?2:1;return Array.from({length:Math.max(0,limit-used)},()=>({...x,index:i}))});
 for(const roll of rolls){
  const used=Object.values(p.charge).filter(n=>n>0).length+p.hand.filter(card=>cardChargeTotal(card)>0).length;
  const effective=chargeSymbols(p,roll.symbol),candidates=[];
  if(data)for(let hi=0;hi<p.hand.length;hi++){const card=p.hand[hi],def=cardChargeDefinition(data,card.name),step=cardChargeTotal(card),threshold=cardChargeThreshold(def);if(!def||(p.upgrades||[]).includes(card.name)||step>=threshold||(!step&&used>=10))continue;if(cardChargeOptions(p,roll,def).length)candidates.push({type:"card",index:hi,score:aiCardPriority(card,g,playerIndex)+step/threshold*4})}
  for(const[name,def]of Object.entries(ACTIONS)){const threshold=Number(data?.actions?.[name]?.charge)||def.charge,have=p.charge[name]||0;if(have>=threshold||(!have&&used>=10)||!aiActionAvailable(g,playerIndex,name)||!effective.some(s=>def.symbols.includes(s)))continue;const base=aiActionPriority(g,playerIndex,name,routeFinders);candidates.push({type:"action",index:name,score:base+have/threshold*5})}
  candidates.sort((a,b)=>b.score-a.score);
  const target=candidates[0];if(!target)continue;
  try{if(target.type==="card")assignCardSymbol(g,playerIndex,roll.index,target.index,data);else assignSymbol(g,playerIndex,roll.index,target.index)}catch{}
 }
}
export function growthPriority(level){const points=[0,1,2,3,5,8,13];return points[level+1]||0}
export function orderAIActions(actions){const priority={Produce:0,Transport:1,Grow:2,Manufacture:3,Build:4,Research:5};return [...actions].sort((a,b)=>(priority[a]??6)-(priority[b]??6))}

export function aiUpgradeRetentionValue(name,g,pi){
 const p=g.players[pi],cities=p.cities||[],allCities=g.players.flatMap(player=>player.cities||[]),boards=Object.values(g.boards||{[g.moon]:g.board});
 const edges=boards.flatMap(board=>[...(board?.barriers?.horizontal_edges||[]),...(board?.barriers?.vertical_edges||[])]);
 const owns=(n)=>(p.upgrades||[]).includes(n);
 const production=resource=>cities.some(city=>{try{return (productionAt(g.boards?.[city.moon||g.moon]||g.board,city.row,city.col)[resource]||0)>0}catch{return false}});
 const values={
  "Research Institute":6,"Technical Training Center":7,"Employment Center":7,"Business School":7,"Immigration Center":8,
  "Advanced Agricultural Research":production("food")?9:1,"Fiber Composite Pipes":production("water")?9:1,"Advanced Metallurgy":production("metal")?9:1,"Advanced Geology":production("hydrocarbons")?9:1,
  "Environmental Studies":7,"Androids":8,"Smart Cargo Scanner":g.players.some((op,i)=>i!==pi&&(op.cities||[]).some(c=>(c.goods?.hightech||0)>0))?7:2,
  "Manufacturing Optimizer":cities.some(c=>(c.goods?.metal||0)>0&&(c.goods?.hydrocarbons||0)>0||(c.goods?.industrial||0)>0&&(c.goods?.hydrocarbons||0)>0)?9:4,
  "Labor Assistants":7,"Engineering Lab":7,"Gripper Tbm":edges.some(edge=>edge.type==="mountain")?7:2,
  "Bridge Building Drones":edges.some(edge=>["river","methane_river"].includes(edge.type))?7:2,
  "High-Speed Cargo Vehicle":(g.links||[]).some(link=>link.owner===pi)?9:3,
  "Construction Drone":8,"Bridge-Laying Vehicle":edges.some(edge=>["river","methane_river"].includes(edge.type))?7:2,
  "Hydroshield Tbm":edges.some(edge=>edge.type==="mountain")?7:2,"Industrial Control Center":7,
  "Military Patrols":edges.length?5:1,
  "Defensive Missiles":g.players.reduce((n,op,i)=>n+(i!==pi?(op.hand||[]).filter(card=>card.color==="Red").length:0),0)>0?9:4,
  "Salvage Bots":cities.some(c=>(g.boards?.[c.moon||g.moon]||g.board).terrain?.[c.row-1]?.[c.col-1]==="wasteland")?7:1,
  "Military Academy":6,"Mercenaries":6
 };
 return values[name]??4;
}
export function orderAICardEffects(effects){const priority={Build:0,Produce:1,Transport:2,Growth:3,Grow:3,Manufacture:4,Research:5,Special:6,Upgrade:7};return effects.map((effect,index)=>({effect,index})).sort((a,b)=>(priority[a.effect[0]]??8)-(priority[b.effect[0]]??8)||a.index-b.index).map(x=>x.effect)}
