import{ACTIONS,DICE,chargeSymbols,productionAt,placementPlayer,findTransportRoute,assignCardSymbol,assignSymbol,reconfigureCharge}from"./game-engine.js";
const SYMBOL_WEIGHT={Population:3,Labor:2,Ideas:2,Money:2,Leadership:2,Nature:2,Science:2,Engineering:2,Industry:2,Command:1,Equipment:1,Weapons:1};
export function choosePlacement(g,board){
 const pi=placementPlayer(g),existing=g.players[pi].cities||[],existingTypes=new Set();
 for(const city of existing){const b=g.boards?.[city.moon||g.moon]||g.board;try{for(const[k,n]of Object.entries(productionAt(b,city.row,city.col)))if(n>0)existingTypes.add(k)}catch{}}
 let best=null;
 for(let r=0;r<board.rows;r++)for(let c=0;c<board.columns;c++){
  if(g.players.some(p=>p.cities.some(x=>(x.moon||g.moon)===g.moon&&x.row===r+1&&x.col===c+1)))continue;
  const terrain=board.terrain[r][c];let score=terrain==="plains"||terrain==="ice_fields"||terrain==="highlands"||terrain==="basin"?4:terrain==="crater"||terrain==="geyser"?2:0;
  for(const e of [...(board.barriers.horizontal_edges||[]),...(board.barriers.vertical_edges||[])])if(e.between.some(s=>s===`r${r+1}c${c+1}`))score+=({river:1,mountain:1,methane_river:1,ice_ridge:1}[e.type]||0);
  const output=productionAt(board,r+1,c+1),types=Object.entries(output).filter(([,n])=>n>0).map(([k])=>k),newTypes=types.filter(k=>!existingTypes.has(k)).length;
  score+=types.length*2+newTypes*3;
  if(existing.length&&newTypes===0)score-=1.5;
  score+=Math.random()*.4;if(!best||score>best.score)best={row:r+1,col:c+1,score};
 }
 return best;
}
function aiActionAvailable(g,pi,name){
 const p=g.players[pi],cities=p.cities||[];
 if(name==="Produce")return cities.some(city=>{try{return Object.values(productionAt(g.boards?.[city.moon||g.moon]||g.board,city.row,city.col)).some(n=>n>0)}catch{return false}});
 if(name==="Grow")return cities.some(city=>{if(city.level>=6)return false;const distinct=Object.values(city.goods||{}).filter(n=>n>0).length;if(distinct<city.level+1)return false;if(city.level===2&&cities.filter(x=>x.level===3||x.level===4).length>=2)return false;if(city.level===4&&cities.filter(x=>x.level===5||x.level===6).length>=2)return false;return true});
 if(name==="Manufacture")return cities.some(city=>{const missing=recipe=>recipe.reduce((n,k)=>n+Math.max(0,1-(city.goods?.[k]||0)),0),optimizer=(p.upgrades||[]).includes("Manufacturing Optimizer")&&p.upgradeUseState?.ManufacturingOptimizer!==g.round;return missing(["metal","hydrocarbons"])===0||missing(["industrial","hydrocarbons"])===0||optimizer&&(missing(["metal","hydrocarbons"])<=1||missing(["industrial","hydrocarbons"])<=1)});
 if(name==="Build")return cities.some(source=>g.players.some(op=>(op.cities||[]).some(dest=>dest!==source&&(dest.moon||g.moon)===(source.moon||g.moon))))&&(g.links||[]).filter(s=>s.owner===pi).length<15;
 if(name==="Transport")return g.players.some(op=>(op.cities||[]).some(source=>Object.values(source.goods||{}).some(n=>n>0)&&g.players.some(destOwner=>(destOwner.cities||[]).some(dest=>dest!==source&&(dest.moon||g.moon)===(source.moon||g.moon)&&(()=>{try{return !!findTransportRoute(g,{row:source.row,col:source.col},{row:dest.row,col:dest.col},(p.upgrades||[]).includes("High-Speed Cargo Vehicle")?2:1,source.moon||g.moon)}catch{return false}})()))));
 if(name==="Research")return Object.values(g.decks||{}).some(deck=>deck?.length);
 return false;
}
function aiCardPriority(card){const types=(card.effects||[]).map(x=>x[0]);return Math.max(0,...types.map(t=>({Growth:8,Produce:7,Manufacture:6,Transport:5,Build:4,Special:5,Research:3,Upgrade:2}[t]||0)))}
export function chooseDice(g,playerIndex=1){
 const pool=g.dicePool,p=g.players[playerIndex];let best=null;
 for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++){
  const faces=[...DICE[pool[i]],...DICE[pool[j]]];let score=0;
  for(const[name,def]of Object.entries(ACTIONS)){const have=p.charge[name]||0,need=def.charge-have;if(need<=0||!aiActionAvailable(g,playerIndex,name))continue;const n=faces.filter(symbol=>chargeSymbols(p,symbol).some(s=>def.symbols.includes(s))).length;const priority=({Grow:8,Produce:7,Build:6,Transport:5,Manufacture:5,Research:3}[name]||1)+have/def.charge*5;score+=Math.min(need,n)*priority}
  for(const card of p.hand||[]){const def=g.cardChargeData?.cards?.find(row=>row[0]===card.name),step=card.chargeSteps?.length||0,allowed=def?.[3]?.[step]||"";if(!def||step>=def[1])continue;const can=faces.some(symbol=>Object.entries(g.cardChargeData.codes).some(([code,value])=>allowed.includes(code)&&chargeSymbols(p,symbol).includes(value)));if(can)score+=aiCardPriority(card)+step/def[1]*4}
  if(!best||score>best.score)best={dice:[pool[i],pool[j]],score};
 }
 return best?.dice||[pool[0],pool[1]];
}
export function chargeAI(g,playerIndex=1){
 const p=g.players[playerIndex],data=g.cardChargeData,rolls=g.rolled.flatMap((x,i)=>{const used=x.usesBy?.[playerIndex]??((x.usedBy||[]).includes(playerIndex)?1:0),limit=(p.upgrades||[]).includes("Androids")&&x.symbol==="Population"?2:1;return Array.from({length:Math.max(0,limit-used)},()=>({...x,index:i}))});
 for(const roll of rolls){
  const used=Object.values(p.charge).reduce((x,y)=>x+y,0)+p.hand.reduce((n,card)=>n+(card.chargeSteps?.length||0),0);if(used>=10)break;
  const effective=chargeSymbols(p,roll.symbol),candidates=[];
  if(data)for(let hi=0;hi<p.hand.length;hi++){const card=p.hand[hi],def=data.cards.find(row=>row[0]===card.name),step=card.chargeSteps?.length||0,allowed=def?.[3]?.[step]||"";if(!def||step>=def[1])continue;if(Object.entries(data.codes).some(([code,value])=>allowed.includes(code)&&effective.includes(value)))candidates.push({type:"card",index:hi,score:aiCardPriority(card)+step/def[1]*4})}
  for(const[name,def]of Object.entries(ACTIONS)){const have=p.charge[name]||0;if(have>=def.charge||!aiActionAvailable(g,playerIndex,name)||!effective.some(s=>def.symbols.includes(s)))continue;const base=({Grow:8,Produce:7,Build:6,Transport:5,Manufacture:5,Research:3}[name]||1);candidates.push({type:"action",index:name,score:base+have/def.charge*5})}
  candidates.sort((a,b)=>b.score-a.score);
  const target=candidates[0];if(!target)continue;
  try{if(target.type==="card")assignCardSymbol(g,playerIndex,roll.index,target.index,data);else assignSymbol(g,playerIndex,roll.index,target.index)}catch{}
 }
}
export function reconfigureAICharges(g,playerIndex,cardChargeData=g.cardChargeData){
 const p=g.players[playerIndex];if(!p||g.phase!=="ready"||p.turnStarted||p.turnFinished)return 0;const cities=p.cities||[];
 const canGrow=cities.some(city=>{if(city.level>=6)return false;const distinct=Object.values(city.goods||{}).filter(n=>n>0).length;if(distinct<city.level+1)return false;if(city.level===2&&cities.filter(c=>c.level===3||c.level===4).length>=2)return false;if(city.level===4&&cities.filter(c=>c.level===5||c.level===6).length>=2)return false;return true});
 const canProduce=cities.some(city=>{try{return Object.entries(productionAt(g.boards?.[city.moon||g.moon]||g.board,city.row,city.col)).some(([resource,n])=>n>0&&(city.goods?.[resource]||0)<5)}catch{return false}});
 const canManufacture=cities.some(city=>{const missing=(recipe)=>recipe.reduce((n,k)=>n+Math.max(0,1-(city.goods?.[k]||0)),0);const optimizer=(p.upgrades||[]).includes("Manufacturing Optimizer")&&p.upgradeUseState?.ManufacturingOptimizer!==g.round;return missing(["metal","hydrocarbons"])===0||missing(["industrial","hydrocarbons"])===0||optimizer&&(missing(["metal","hydrocarbons"])<=1||missing(["industrial","hydrocarbons"])<=1)});
 const hasCityPair=cities.some(source=>g.players.some(op=>(op.cities||[]).some(dest=>dest!==source&&(dest.moon||g.moon)===(source.moon||g.moon))));const hasRoute=cities.some(source=>g.players.some(op=>(op.cities||[]).some(dest=>dest!==source&&(dest.moon||g.moon)===(source.moon||g.moon)&&(()=>{try{return !!findTransportRoute(g,{row:source.row,col:source.col},{row:dest.row,col:dest.col},(p.upgrades||[]).includes("High-Speed Cargo Vehicle")?2:1,source.moon||g.moon)}catch{return false}})())));const canBuild=hasCityPair&&!hasRoute&&(g.links||[]).filter(s=>s.owner===playerIndex).length<15;
 const canTransport=cities.some(source=>Object.values(source.goods||{}).some(n=>n>0)&&cities.some(dest=>dest!==source&&(dest.moon||g.moon)===(source.moon||g.moon)&&(()=>{try{return !!findTransportRoute(g,{row:source.row,col:source.col},{row:dest.row,col:dest.col},(p.upgrades||[]).includes("High-Speed Cargo Vehicle")?2:1,source.moon||g.moon)}catch{return false}})()));
 const hasResearch=Object.values(g.decks||{}).some(deck=>deck?.length);
 const actionPriority={Grow:canGrow?9:0,Produce:canProduce?8:0,Build:canBuild?7:0,Transport:canTransport?6:0,Manufacture:canManufacture?5:0,Research:hasResearch?3:0};
 const cardPriority=card=>{const types=(card.effects||[]).map(x=>x[0]);return Math.max(0,...types.map(t=>({Growth:7,Produce:6,Manufacture:5,Transport:4,Build:3,Special:5,Research:2,Upgrade:1}[t]||0)))};
 const targets=[
  ...Object.entries(ACTIONS).map(([name,def])=>({type:"action",index:name,priority:actionPriority[name]||0,capacity:def.charge})),
  ...p.hand.map((card,index)=>({type:"card",index,priority:cardPriority(card),capacity:cardChargeData?.cards?.find(row=>row[0]===card.name)?.[1]||0,card}))
 ].filter(t=>t.capacity>0&&t.priority>0).sort((a,b)=>b.priority-a.priority);
 let moved=0;
 for(const target of targets){
  const current=()=>target.type==="action"?(p.charge[target.index]||0):(p.hand[target.index]?.chargeSteps?.length||0);
  while(current()<target.capacity){
   const sources=[];
   for(const[name,def]of Object.entries(ACTIONS)){
    if(target.type==="action"&&target.index===name)continue;
    if((p.charge[name]||0)>=def.charge)continue;
    if((actionPriority[name]||0)>target.priority)continue;for(let symbolIndex=0;symbolIndex<(p.chargeSymbols?.[name]?.length||0);symbolIndex++)sources.push({type:"action",index:name,symbolIndex,priority:actionPriority[name]||0});
   }
   for(let index=0;index<p.hand.length;index++){
    if(target.type==="card"&&target.index===index)continue;
    const card=p.hand[index],def=cardChargeData?.cards?.find(row=>row[0]===card.name);
    if(def&&(card.chargeSteps?.length||0)>0&&(card.chargeSteps.length<def[1])&&cardPriority(card)<=target.priority)sources.push({type:"card",index,priority:cardPriority(card)});
   }
   sources.sort((a,b)=>a.priority-b.priority);
   let transferred=false;
   for(const source of sources){try{reconfigureCharge(g,playerIndex,source,target);moved++;transferred=true;break}catch{}}
   if(!transferred)break;
  }
 }
 return moved;
}
export function growthPriority(level){const points=[0,1,2,5,8,13,21];return points[level+1]-points[level]||0}
export function orderAIActions(actions){const priority={Produce:0,Manufacture:1,Transport:2,Research:3,Build:4,Grow:5};return [...actions].sort((a,b)=>(priority[a]??6)-(priority[b]??6))}

export function orderAICardEffects(effects){const priority={Produce:0,Manufacture:1,Transport:2,Growth:3,Build:4,Research:5,Upgrade:6,Special:7};return effects.map((effect,index)=>({effect,index})).sort((a,b)=>(priority[a.effect[0]]??8)-(priority[b.effect[0]]??8)||a.index-b.index).map(x=>x.effect)}
