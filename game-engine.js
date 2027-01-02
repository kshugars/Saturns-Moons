export const DICE={white:["Population","Population","Ideas","Labor","Money","Leadership"],green:["Nature","Nature","Nature","Nature","Population","Labor"],blue:["Science","Science","Engineering","Engineering","Ideas","Money"],yellow:["Industry","Industry","Industry","Population","Labor","Money"],red:["Command","Command","Equipment","Weapons","Population","Leadership"]};
export const ACTIONS={Produce:{charge:6,symbols:["Population","Labor"]},Manufacture:{charge:5,symbols:["Ideas","Money"]},Build:{charge:5,symbols:["Labor","Money"]},Transport:{charge:5,symbols:["Ideas","Leadership"]},Grow:{charge:6,symbols:["Population","Leadership"]},Research:{charge:4,symbols:["Nature","Science","Engineering","Industry","Command","Equipment","Weapons"]}};
export function cardEffectLabel(card){const types=[...new Set((card?.effects||[]).map(([type])=>type).filter(Boolean))];return types.length?types.join("/"): "Unclassified";}
export function cardChargeDefinition(data,name){return data?.cards?.find(row=>Array.isArray(row)?row[0]===name:row.name===name)||null}
export function cardChargeTotal(card){return (card?.chargeSteps||[]).reduce((sum,step)=>sum+(typeof step==="number"?step:typeof step==="string"?1:Number(step.amount)||0),0)}
export function cardChargeThreshold(def){return Array.isArray(def)?Number(def[1])||0:Number(def?.charge)||0}
export function cardChargeOptions(player,roll,def){
 const symbols=chargeSymbols(player,roll.symbol),listed=Array.isArray(def)?null:def?.symbols||{};
 if(Array.isArray(def)){const step=cardChargeTotal({chargeSteps:player?._chargeSteps||[]}),allowed=def[3]?.[step]||"";return Object.entries(player?._chargeData?.codes||{}).filter(([code,value])=>allowed.includes(code)&&symbols.includes(value)).map(([,symbol])=>({symbol,amount:1}))}
 return symbols.filter(symbol=>Object.prototype.hasOwnProperty.call(listed,symbol)).map(symbol=>({symbol,amount:(roll.die===String(def.color||"").toLowerCase()||roll.die==="white")?Number(listed[symbol])||1:1}));
}
export const SCORE=[0,1,2,3,5,8,13];
export const RESOURCES=["food","water","metal","hydrocarbons","industrial","hightech"];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
export function createGame(boardData,difficulty="medium",options={}){const names=Object.keys(boardData.boards),playerCount=Math.max(2,Math.min(6,Number(options.playerCount)||2)),boardCount=playerCount===2?1:playerCount<=4?2:3,groups=Array.isArray(boardData.physical_board_groups)&&boardData.physical_board_groups.length?boardData.physical_board_groups.map((group,i)=>({id:group.id||String(i),matId:group.mat_id||group.id||String(i),moons:group.moons.filter(name=>names.includes(name)),together:!!group.together})).filter(group=>group.moons.length):names.map(name=>({id:name,matId:name,moons:[name],together:false})),groupFor=name=>groups.find(group=>group.moons.includes(name)),selectedGroups=[];if(options.moons?.length){const requestedByGroup=new Map();for(const name of options.moons){if(!names.includes(name))throw Error("Unknown moon selected.");const group=groupFor(name);if(!group)throw Error("Moon has no physical board assignment.");const requested=requestedByGroup.get(group)||[];requested.push(name);requestedByGroup.set(group,requested)}const selectedMats=new Set();for(const [group,requested] of requestedByGroup){if(requested.length>1&&!group.together)throw Error("Opposite faces of the same physical board cannot be selected together.");if(selectedMats.has(group.matId))throw Error("Opposite faces of the same physical board cannot be selected together.");selectedMats.add(group.matId);selectedGroups.push(group)}if(selectedGroups.length<boardCount)throw Error(`A ${playerCount}-player game requires ${boardCount} selected physical boards.`);if(selectedGroups.length>boardCount)throw Error(`A ${playerCount}-player game uses exactly ${boardCount} physical boards.`)}else{const mats=[...new Set(groups.map(group=>group.matId))];for(const matId of shuffle(mats).slice(0,boardCount)){const faces=groups.filter(group=>group.matId===matId);selectedGroups.push(shuffle(faces)[0])}}const selected=[...new Set(selectedGroups.flatMap(group=>group.moons))],moon=selected[0],boards=Object.fromEntries(selected.map(name=>[name,boardData.boards[name]]));const players=Array.from({length:playerCount},(_,i)=>makePlayer(i===0?"You":`AI ${i}`,i===0));return{moon,board:boards[moon],moons:selected,boards,physicalBoards:selectedGroups.map(group=>group.matId),boardFaces:selectedGroups.map(group=>group.id),round:0,phase:"placement",firstPlayer:Math.floor(Math.random()*playerCount),activePlayer:null,placementIndex:0,players,dicePool:["white","white","green","blue","yellow","red"],rolled:[],chargeDone:false,difficulty,links:[],decks:null,log:[`New ${playerCount}-player game. Selected physical mats: ${selectedGroups.map(group=>group.matId).join(", ")}. Included moons: ${selected.join(", ")}.`]}};
function makePlayer(name,human){return{name,human,score:0,cities:[],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),completedActions:[],chargeCubes:10,upgrades:[],hand:[]}}

export function initializeDecks(g,cardData){
 const colors=["White","Green","Blue","Yellow","Red"];
 g.decks=Object.fromEntries(colors.map(color=>[color,shuffle(cardData.filter(card=>card.color===color).map(card=>({...card})))]));
 for(const p of g.players){p.hand=[];for(const color of ["White","White","Green"]){const card=g.decks[color]?.pop();if(card)p.hand.push({...card,charge:0,chargeSteps:[],faceUp:false,activated:false})}}
 g.log.push("Color decks shuffled; each player receives two white cards and one green card.");
 return g;
}
export function research(g,pi,color,options={}){
 const p=g.players[pi];if(!p)throw Error("Choose a valid player.");
 if(options.useEngineeringLab&&!(p.upgrades||[]).includes("Engineering Lab"))throw Error("Engineering Lab is not owned.");
 if(options.useEngineeringLab&&p.upgradeUseState?.EngineeringLab===g.round)throw Error("Engineering Lab has already been used this turn.");
 if(!g.decks||!g.decks[color])throw Error("Choose a valid card color.");
 const deck=g.decks[color];
 // A unique upgrade may never be drawn while its card is held or its benefit is active.
 for(let i=deck.length-1;i>=0;i--){const name=deck[i]?.name;if(name&&deck[i]?.effects?.some(([type])=>type==="Upgrade")&&g.players.some(owner=>(owner.upgrades||[]).includes(name)||(owner.hand||[]).some(held=>held.name===name))){g.log.push(`Removed stale duplicate ${name} from the ${color} deck; its unique card is already held or active.`);deck.splice(i,1)}}
 const card=deck.pop();
 if(!card)throw Error(`The ${color} deck is empty; no available card can be drawn.`);
 if(options.useEngineeringLab){p.upgradeUseState=p.upgradeUseState||{};p.upgradeUseState.EngineeringLab=g.round;g.log.push(`${p.name} uses Engineering Lab to choose a Research deck.`)}
 const drawn={...card,charge:0,chargeSteps:[],faceUp:false,activated:false};
 p.hand.push(drawn);
 g.log.push(`${p.name} researches and draws ${drawn.name} (${color} card)${" ["+cardEffectLabel(drawn)+"]"}.`);
 return drawn;
}
export function placementPlayer(g){const n=g.players.length,order=[...Array.from({length:n},(_,i)=>(g.firstPlayer+i)%n),...Array.from({length:n},(_,i)=>(g.firstPlayer+n-1-i)%n)];return order[g.placementIndex]}
export function placeCity(g,playerIndex,row,col){if(g.phase!=="placement")throw Error("Starting placement is complete.");const p=g.players[playerIndex];if(!p)throw Error("Choose a valid player.");const board=g.boards?.[g.moon]||g.board;if(!board?.terrain?.[row-1]?.[col-1])throw Error("Choose a valid space on the selected board.");const onBoard=g.players.flatMap(player=>player.cities.filter(c=>(c.moon||g.moon)===g.moon));if(onBoard.length>=4)throw Error("A board can have at most four starting cities.");if(onBoard.some(c=>c.row===row&&c.col===col))throw Error("That space is occupied.");if(onBoard.some(c=>Math.abs(c.row-row)+Math.abs(c.col-col)===1))throw Error("Starting cities cannot be on adjacent spaces.");p.cities.push({moon:g.moon,row,col,level:1,goods:{},startingCity:true});g.log.push(`${p.name} places a starting level-1 city at ${g.moon} r${row}c${col} (no starting points).`);g.placementIndex++;if(g.placementIndex===g.players.length*2){g.phase="roll";g.round=1;g.activePlayer=g.firstPlayer;g.log.push("Starting cities placed. Round 1 begins.")}return g}
export function beginRoll(g,dieNames){if(g.phase!=="roll")throw Error("It is not time to select dice.");if(dieNames.length!==2||dieNames.some(n=>!g.dicePool.includes(n)))throw Error("Select two dice available in the pool.");const pool=[...g.dicePool];for(const n of dieNames)pool.splice(pool.indexOf(n),1);g.dicePool=pool;g.rolled=dieNames.map(d=>({die:d,symbol:DICE[d][Math.floor(Math.random()*6)]}));g.phase="charge";g.chargeDone=false;g.log.push(`Round ${g.round}: ${dieNames.join(" + ")} rolled: ${g.rolled.map(x=>x.symbol).join(", ")}.`);return g}
export function chargeSymbols(player,symbol){
 const out=[symbol], upgrades=player?.upgrades||[];
 const conversions={"Research Laboratory":[["Population","Ideas"]],"Technical Training Facility":[["Ideas","Labor"]],"Workforce Training Center":[["Labor","Money"]],"Commercial Training Center":[["Money","Leadership"]],"Population Processing Center":[["Leadership","Population"]],"Ecology Laboratory":[["Ideas","Nature"]],"Laboratory Technicians":[["Labor","Science"]],"Factory Control Station":[["Leadership","Industry"]],"Military Training Facility":[["Ideas","Command"]],"Mercenaries":[["Money","Equipment"],["Money","Weapons"]]};
 for(const name of upgrades)for(const pair of conversions[name]||[])if(symbol===pair[0]&&!out.includes(pair[1]))out.push(pair[1]);
 return out;
}
function rollUseCount(roll,playerIndex){return roll.usesBy?.[playerIndex]??((roll.usedBy||[]).includes(playerIndex)?1:0)}
function rollUseLimit(player,roll){return (player.upgrades||[]).includes("Androids")&&roll.symbol==="Population"?2:1}
function markRollUse(roll,playerIndex){roll.usesBy=roll.usesBy||{};roll.usesBy[playerIndex]=rollUseCount(roll,playerIndex)+1;roll.usedBy=roll.usedBy||[];if(!roll.usedBy.includes(playerIndex))roll.usedBy.push(playerIndex)}
export function assignSymbol(g,playerIndex,rollIndex,action){if(g.phase!=="charge")throw Error("Charging is not active.");const p=g.players[playerIndex],roll=g.rolled[rollIndex];if(!roll)throw Error("Invalid die result.");roll.usedBy=roll.usedBy||[];if(rollUseCount(roll,playerIndex)>=rollUseLimit(p,roll))throw Error("You have used this die result the maximum number of times.");const legacy=ACTIONS[action],def=g.cardChargeData?.actions?.[action],symbols=def?.symbols||Object.fromEntries(legacy?.symbols.map(s=>[s,1])||[]),threshold=Number(def?.charge)||legacy?.charge;if(!legacy||!Object.keys(symbols).some(s=>chargeSymbols(p,roll.symbol).includes(s)))throw Error("That symbol cannot charge this action.");if(p.charge[action]>=threshold)throw Error("That action is already fully charged.");const used=Object.values(p.charge).filter(n=>n>0).length+(p.hand||[]).filter(x=>cardChargeTotal(x)>0).length;if((p.charge[action]||0)===0&&used>=10)throw Error("All 10 charge cubes are allocated.");const symbol=chargeSymbols(p,roll.symbol).find(s=>Object.prototype.hasOwnProperty.call(symbols,s)),amount=Number(symbols[symbol])||1;p.charge[action]=Math.min(threshold,p.charge[action]+amount);markRollUse(roll,playerIndex);g.log.push(`${p.name} assigns ${roll.symbol} to ${action} (+${amount}; ${p.charge[action]}/${threshold}).`);return g}

export function assignCardSymbol(g,playerIndex,rollIndex,handIndex,chargeData){
 if(g.phase!=="charge")throw Error("Charging is not active.");
 const p=g.players[playerIndex],roll=g.rolled[rollIndex],card=p.hand[handIndex];
 if(!roll||!card)throw Error("Invalid die result or card.");
 if((p.upgrades||[]).includes(card.name))throw Error("Permanent upgrade cards cannot be charged while the upgrade is owned.");
 roll.usedBy=roll.usedBy||[];if(rollUseCount(roll,playerIndex)>=rollUseLimit(p,roll))throw Error("You have used this die result the maximum number of times.");
 const def=cardChargeDefinition(chargeData,card.name);if(!def)throw Error("No charge definition exists for this card.");
 const total=cardChargeTotal(card),threshold=cardChargeThreshold(def);if(total>=threshold)throw Error("That card is already fully charged.");
 let options;
 if(Array.isArray(def)){const legacyPlayer={...p,_chargeSteps:card.chargeSteps||[],_chargeData:chargeData};options=cardChargeOptions(legacyPlayer,roll,def)}
 else options=cardChargeOptions(p,roll,def);
 const option=options[0];if(!option)throw Error("That symbol cannot charge this card.");
 const used=Object.values(p.charge).filter(n=>n>0).length+(p.hand||[]).filter(x=>cardChargeTotal(x)>0).length;
 if(total===0&&used>=10)throw Error("All 10 charge cubes are allocated.");
 card.chargeSteps=card.chargeSteps||[];card.chargeSteps.push({symbol:option.symbol,die:roll.die||"unknown",amount:Math.min(option.amount,threshold-total)});card.faceUp=true;markRollUse(roll,playerIndex);
 const next=cardChargeTotal(card);g.log.push(`${p.name} assigns ${roll.symbol} from ${roll.die||"unknown"} to ${card.name}${" ["+cardEffectLabel(card)+"]"} (+${option.amount}; ${next}/${threshold}).`);
 return next;
}
export const CHARGING_CARD_LIMIT=4;
export const UPGRADE_LIMIT=4;
export function cardEffectsInPrintedOrder(cardOrEffects){const effects=Array.isArray(cardOrEffects)?cardOrEffects:cardOrEffects?.effects||[];return effects.slice();}
export function getChargingCards(player,chargeData){return (player?.hand||[]).map((card,index)=>({card,index})).filter(({card})=>{if((player?.upgrades||[]).includes(card.name))return false;const def=cardChargeDefinition(chargeData,card.name);return !def||cardChargeTotal(card)<cardChargeThreshold(def)});}
export function getChargingCardExcess(player,chargeData){return Math.max(0,getChargingCards(player,chargeData).length-CHARGING_CARD_LIMIT);}
export function getUpgradeLimitExcess(player){return Math.max(0,(player?.upgrades||[]).length-UPGRADE_LIMIT);}
export function replaceUpgrade(g,playerIndex,upgradeName){const p=g.players[playerIndex];if(!p||(p.upgrades||[]).includes(upgradeName)===false)throw Error(`Cannot replace ${upgradeName}: this player does not own the active upgrade.`);const index=(p.hand||[]).findIndex(card=>card.name===upgradeName);if(index<0)throw Error(`Cannot replace ${upgradeName}: its physical upgrade card is missing.`);p.upgrades=p.upgrades.filter(name=>name!==upgradeName);const card=discardCard(g,playerIndex,index);g.log.push(`${p.name} replaces the ${upgradeName} upgrade; its permanent benefit ends.`);return card;}

export function discardCard(g,playerIndex,handIndex){
 const p=g.players[playerIndex],card=p?.hand?.[handIndex];
 if(!card)throw Error("Card is not in this hand.");
 const activeOwner=g.players.findIndex(owner=>(owner.upgrades||[]).includes(card.name));
 if(activeOwner===playerIndex)throw Error(`Cannot discard ${card.name}: its permanent upgrade is still active. Replace the upgrade first.`);
 p.hand.splice(handIndex,1);p.completedCards=(p.completedCards||[]).filter(i=>i!==handIndex).map(i=>i>handIndex?i-1:i);
 const deck=g.decks?.[card.color];
 if(activeOwner>=0){g.log.push(`${p.name} removes a stale duplicate ${card.name} card; ${g.players[activeOwner].name} still owns the active upgrade, so the card is not returned to the deck.`)}
 else if(deck){deck.push({...card,charge:0,chargeSteps:[],faceUp:false,activated:false});g.log.push(`${p.name} discards ${card.name}${" ["+cardEffectLabel(card)+"]"} (charge ${cardChargeTotal(card)}); returned to the bottom of the ${card.color} deck.`)}
 else g.log.push(`${p.name} discards ${card.name}; no ${card.color} deck is available, so it is removed from play.`);
 return card;
}

export function adjustCharge(g,playerIndex,targetType,targetIndex,delta){
 const p=g.players[playerIndex];if(!p||![-1,1].includes(delta))throw Error("Invalid charge adjustment.");
 if(targetType==="action"){
  const legacy=ACTIONS[targetIndex],dataDef=g.cardChargeData?.actions?.[targetIndex],def=legacy?{...legacy,charge:Number(dataDef?.charge)||legacy.charge}:null;if(!def)throw Error("Choose a valid basic action.");
  const before=p.charge[targetIndex]||0;if(delta>0&&before===0){const used=Object.values(p.charge).filter(n=>n>0).length+(p.hand||[]).filter(card=>cardChargeTotal(card)>0).length;if(used>=10)throw Error("All 10 charge cubes are allocated.");}const next=Math.max(0,Math.min(def.charge,before+delta));
  if(next===before)throw Error("That action has no charge to remove or room to add.");
  p.charge[targetIndex]=next;
  if(g.phase==="ready"){p.completedActions=p.completedActions||[];if(next>=def.charge&&!p.completedActions.includes(targetIndex))p.completedActions.push(targetIndex);if(next<def.charge)p.completedActions=p.completedActions.filter(x=>x!==targetIndex)}
  g.log.push(`${p.name}'s ${targetIndex} charge changes from ${before} to ${next}.`);
  return next;
 }
 if(targetType==="card"){
  const card=p.hand[targetIndex];if(!card)throw Error("Choose a card in that player's hand.");
  const def=cardChargeDefinition(g.cardChargeData,card.name);if(!def)throw Error("No charge definition exists for this card.");
  const before=cardChargeTotal(card),threshold=cardChargeThreshold(def),next=Math.max(0,Math.min(threshold,before+delta));if(next===before)throw Error("That card has no charge to remove or room to add.");
  if(delta>0&&before===0){const used=Object.values(p.charge).filter(n=>n>0).length+(p.hand||[]).filter(item=>cardChargeTotal(item)>0).length;if(used>=10)throw Error("All 10 charge cubes are allocated.");}
  card.chargeSteps=card.chargeSteps||[];if(delta>0){let symbol="Manual adjustment";if(Array.isArray(def)){const allowed=def[3]?.[before]||"",code=allowed[0];symbol=g.cardChargeData.codes?.[code]||symbol;card.chargeSteps.push(symbol)}else{symbol=Object.keys(def.symbols||{})[0]||symbol;card.chargeSteps.push({symbol,die:"manual",amount:1})}card.faceUp=true}else{let last=card.chargeSteps.pop();if(typeof last==="object"&&last.amount>1)card.chargeSteps.push({...last,amount:last.amount-1});}
  if(g.phase==="ready"){p.completedCards=p.completedCards||[];if(next>=threshold&&!p.completedCards.includes(targetIndex))p.completedCards.push(targetIndex);if(next<threshold)p.completedCards=p.completedCards.filter(x=>x!==targetIndex)}
  g.log.push(`${p.name}'s ${card.name} charge changes from ${before} to ${next}.`);
  return next;
 }
 throw Error("Choose an action or card.");
}
export function finishCharging(g){if(g.phase!=="charge")return g;g.players.forEach(p=>{const readyCities=(p.cities||[]).filter(city=>city.level<6&&Object.values(city.goods||{}).filter(n=>n>0).length>=city.level+1&&(city.level!==2||(p.cities||[]).filter(c=>c.level===3||c.level===4).length<2)&&(city.level!==4||(p.cities||[]).filter(c=>c.level===5||c.level===6).length<2));g.log.push(`${p.name} Growth diagnostic: ${readyCities.length} city/cities currently meet the basic upgrade goods and token requirements.`);p.resolvedActions=[];p.turnFinished=false;p.completedActions=Object.entries(p.charge).filter(([a,n])=>n>=(Number(g.cardChargeData?.actions?.[a]?.charge)||ACTIONS[a].charge)).map(([a])=>a);p.completedCards=(p.hand||[]).map((card,index)=>({card,index})).filter(({card})=>{const def=cardChargeDefinition(g.cardChargeData,card.name);return !(p.upgrades||[]).includes(card.name)&&def&&cardChargeTotal(card)>=cardChargeThreshold(def)}).map(({index})=>index);for(const a of p.completedActions)g.log.push(`${p.name} fully charged ${a}; its cubes remain allocated until the action-resolution phase.`);p.completedCards.forEach(index=>{const card=p.hand[index];if(card)g.log.push(`${p.name} fully charged card ${card.name}${" ["+cardEffectLabel(card)+"]"} (${cardChargeTotal(card)}/${cardChargeThreshold(cardChargeDefinition(g.cardChargeData,card.name))}).`)})});g.phase="ready";g.log.push("Charging complete.");return g}
export function nextUnfinishedPlayer(g,after){for(let step=1;step<=g.players.length;step++){const index=(after+step)%g.players.length;if(!g.players[index].turnFinished)return index}return -1;}
export function nextRound(g){if(g.phase!=="ready")throw Error("Finish the current charge phase first.");const contenders=g.players.map((p,i)=>({i,score:p.score,levels:[6,5,4,3,2,1].map(level=>p.cities.filter(c=>c.level===level).length)})).filter(p=>p.score>=50);if(contenders.length){const compare=(a,b)=>{if(a.score!==b.score)return b.score-a.score;for(let i=0;i<a.levels.length;i++){if(a.levels[i]!==b.levels[i])return b.levels[i]-a.levels[i]}return 0};contenders.sort(compare);g.phase="gameover";g.winner=contenders.length>1&&compare(contenders[0],contenders[1])===0?null:contenders[0].i;g.log.push(g.winner===null?"Game ends in a shared victory.":`${g.players[g.winner].name} wins with ${g.players[g.winner].score} points.`);return g}g.dicePool=["white","white","green","blue","yellow","red"];g.firstPlayer=(g.firstPlayer+1)%g.players.length;g.activePlayer=g.firstPlayer;g.round++;g.phase="roll";g.rolled=[];g.players.forEach(p=>{for(const a of p.completedActions||[])p.charge[a]=0;p.completedActions=[]});g.log.push(`Round ${g.round} begins. First player rotates.`);return g}
export function cityAt(g,row,col,moon=g.moon){for(let i=0;i<g.players.length;i++){const c=g.players[i].cities.find(x=>(x.moon||g.moon)===moon&&x.row===row&&x.col===col);if(c)return{player:i,city:c}}return null}
function getCity(g,pi,at){const c=g.players[pi]?.cities.find(x=>(x.moon||g.moon)===g.moon&&x.row===at.row&&x.col===at.col);if(!c)throw Error("Choose one of your own cities.");return c}
function edgesAt(board,row,col){return [...(board.barriers?.horizontal_edges||[]),...(board.barriers?.vertical_edges||[])].filter(e=>e.between.includes(`r${row}c${col}`))}
export function productionAt(board,row,col,craterChoice="highlands",geyserChoice="plains",filter=null){const terrain=board.terrain[row-1]?.[col-1];if(!terrain)throw Error("Invalid city coordinates.");const out={food:0,water:0,metal:0,hydrocarbons:0};const add=(k,n)=>{if(!filter||filter===k)out[k]+=n};
if(terrain==="plains")add("food",2);if(terrain==="ice_fields")add("water",2);if(terrain==="highlands")add("metal",2);if(terrain==="basin")add("hydrocarbons",2);
if(terrain==="crater"){add(craterChoice==="basin"?"hydrocarbons":"metal",2)}if(terrain==="geyser"){add(geyserChoice==="ice_fields"?"water":"food",2)}
for(const e of edgesAt(board,row,col)){if(e.type==="river")add("water",1);if(e.type==="mountain")add("metal",1);if(e.type==="methane_river")add("hydrocarbons",1);if(e.type==="ice_ridge")add("water",1)}
if(terrain==="crater"){const k=craterChoice==="basin"?"hydrocarbons":"metal";out[k]=Math.max(0,out[k]-1)}if(terrain==="geyser"){const k=geyserChoice==="ice_fields"?"water":"food";out[k]=Math.max(0,out[k]-1)}
return out}
function applyProductionUpgradeBonuses(g,pi,at,c,made){const p=g.players[pi],upgrades={"food":"Fertilizer Spreader","water":"Water Booster Pump","metal":"Metal Smelter","hydrocarbons":"Deep Drilling Rig"};p.upgradeUseState=p.upgradeUseState||{};for(const[resource,upgrade]of Object.entries(upgrades)){const key=`${upgrade}:${c.moon||g.moon}:${at.row}:${at.col}`;if((made[resource]||0)>0&&(p.upgrades||[]).includes(upgrade)&&p.upgradeUseState[key]!==g.round){c.goods[resource]=(c.goods[resource]||0)+2;p.upgradeUseState[key]=g.round;made[resource]+=2;g.log.push(`${p.name} gains 2 extra ${resource} from ${upgrade}.`)}}return made}
export function produce(g,pi,at,options={}){const p=g.players[pi],c=getCity(g,pi,at),made=productionAt(g.board,at.row,at.col,options.craterChoice,options.geyserChoice,options.filter);for(const[k,n]of Object.entries(made))if(n)c.goods[k]=(c.goods[k]||0)+n;applyProductionUpgradeBonuses(g,pi,at,c,made);g.log.push(`${p.name} produces at r${at.row}c${at.col}: ${Object.entries(made).filter(([,n])=>n).map(([k,n])=>`${n} ${k}`).join(", ")||"nothing"}.`);return made}
export function produceCardEffect(g,pi,at,options={}){const p=g.players[pi],times=Math.max(1,options.times||1),cities=options.allCities?p.cities.filter(c=>(c.moon||g.moon)===g.moon):[getCity(g,pi,at)],results=[];for(const c of cities){const pos={row:c.row,col:c.col},terrain=g.board.terrain[c.row-1]?.[c.col-1];if(options.allowedTerrains&&!options.allowedTerrains.includes(terrain))throw Error("This production effect cannot be used on that terrain.");if(options.fixedResource){const resource=options.fixedResource;if(!["food","water","metal","hydrocarbons"].includes(resource))throw Error("Invalid fixed production resource.");const made={food:0,water:0,metal:0,hydrocarbons:0};made[resource]=2*times;c.goods[resource]=(c.goods[resource]||0)+made[resource];applyProductionUpgradeBonuses(g,pi,pos,c,made);results.push({city:pos,[resource]:made[resource]});g.log.push(p.name+" produces "+made[resource]+" "+resource+" at r"+c.row+"c"+c.col+" from a specialized production effect.");continue}let total={food:0,water:0,metal:0,hydrocarbons:0};for(let i=0;i<times;i++){if(options.featureOnly){const made={food:0,water:0,metal:0,hydrocarbons:0};for(const edge of edgesAt(g.board,c.row,c.col)){const resource=edge.type==="river"?"water":edge.type==="methane_river"?"hydrocarbons":edge.type==="mountain"?"metal":null;if(resource&&(!options.filter||options.filter===resource))made[resource]++}for(const[k,n]of Object.entries(made)){if(n)c.goods[k]=(c.goods[k]||0)+n}applyProductionUpgradeBonuses(g,pi,pos,c,made);for(const[k,n]of Object.entries(made))total[k]+=n;}else{const made=produce(g,pi,pos,{filter:options.filter});for(const[k,n]of Object.entries(made))total[k]+=n}}results.push({city:pos,...total})}return results}
export function produceMoonFeature(g,feature){if(!["river","mountain"].includes(feature))throw Error("Choose river or mountain production.");const results=[];for(let pi=0;pi<g.players.length;pi++){const p=g.players[pi];for(const c of p.cities.filter(city=>(city.moon||g.moon)===g.moon)){const key=`r${c.row}c${c.col}`;const edges=edgesAt(g.board,c.row,c.col);const matches=edges.filter(e=>feature==="river"?["river","methane_river"].includes(e.type):e.type==="mountain");const made={water:0,hydrocarbons:0,metal:0};for(const e of matches){const resource=e.type==="methane_river"?"hydrocarbons":feature==="river"?"water":"metal";made[resource]++;}for(const[resource,n]of Object.entries(made)){if(n)c.goods[resource]=(c.goods[resource]||0)+n;}applyProductionUpgradeBonuses(g,pi,{row:c.row,col:c.col},c,made);if(Object.values(made).some(n=>n>0)){results.push({player:pi,city:{row:c.row,col:c.col},...made});g.log.push(`${p.name} produces from ${feature} features at ${key}: ${Object.entries(made).filter(([,n])=>n).map(([k,n])=>n+" "+k).join(", ")}.`);}}}return results}
export function manufactureRepeated(g,pi,at,options={}){const recipes=options.recipes||["industrial","hightech"],limit=Number.isFinite(options.maxTimes)?Math.max(0,options.maxTimes):Infinity,results=[],city=getCity(g,pi,at);while(results.length<limit){let made=false;for(const recipe of recipes){if(typeof options.canContinue==="function"&&!options.canContinue(recipe,city))continue;try{const output=manufacture(g,pi,at,recipe,options);results.push({recipe,output});made=true;break}catch(e){if(!/Not enough goods/.test(e.message))throw e}}if(!made)break}return results}
export function manufacture(g,pi,at,recipe="industrial",options={}){const p=g.players[pi],c=getCity(g,pi,at),cost=recipe==="industrial"?["metal","hydrocarbons"]:recipe==="hightech"?["industrial","hydrocarbons"]:null;if(!cost)throw Error("Choose industrial or hightech.");const useOptimizer=(p.upgrades||[]).includes("Factory Automation System")&&p.upgradeUseState?.ManufacturingOptimizer!==g.round;let waived=useOptimizer?(options.waiveResource||cost.find(k=>(c.goods[k]||0)<1)||cost[0]):null;if(waived&&!cost.includes(waived))throw Error("The waived good must be one of this recipe's ingredients.");const required=cost.filter(k=>k!==waived);if(required.some(k=>(c.goods[k]||0)<1))throw Error(`Not enough goods in this city to manufacture ${recipe}.`);for(const k of required)c.goods[k]--;if(useOptimizer){p.upgradeUseState=p.upgradeUseState||{};p.upgradeUseState.ManufacturingOptimizer=g.round;g.log.push(`${p.name} uses Factory Automation System to consume one fewer good.`)}const bonus=g.moon==="Enceladus"&&(g.board.special_spaces||[]).some(s=>s.feature==="geothermal_zone"&&s.cells.some(([r,col])=>r===at.row&&col===at.col))?1:0;const output=1+bonus;c.goods[recipe]=(c.goods[recipe]||0)+output;g.log.push(`${p.name} manufactures ${output} ${recipe} good(s) at r${at.row}c${at.col}.`);return output}
export function manufactureCardEffect(g,pi,at,mode,options={}){const p=g.players[pi],c=getCity(g,pi,at);let costs=[],outputResource=null,outputCount=1,recipe=null;
if(mode==="industrial"||mode==="hightech"){recipe=mode;costs=mode==="industrial"?["metal","hydrocarbons"]:["industrial","hydrocarbons"];outputResource=mode}
else if(mode==="industrial_x2"||mode==="industrial_x3"||mode==="industrial_x4"||mode==="hightech_x2"||mode==="hightech_x3"||mode==="hightech_x4"){recipe=mode.startsWith("hightech")?"hightech":"industrial";costs=recipe==="industrial"?["metal","hydrocarbons"]:["industrial","hydrocarbons"];outputResource=recipe;outputCount=Number(mode.match(/x(\d+)/)[1])}
else if(mode==="citylevel_industrial"||mode==="citylevel_hightech"){recipe=mode.endsWith("industrial")?"industrial":"hightech";costs=recipe==="industrial"?["metal","hydrocarbons"]:["industrial","hydrocarbons"];outputResource=recipe;outputCount=c.level}
else if(mode==="any3_hightech"){costs=options.costs||[];outputResource="hightech"}
else if(mode==="any2_hightech"){costs=options.costs||[];outputResource="hightech"}
else if(mode==="any4_industrial"){costs=options.costs||[];outputResource="industrial";outputCount=4}
else if(mode==="food_metal_industrial"){costs=["food","metal"];outputResource="industrial"}
else if(mode==="water_metal_industrial"){costs=["water","metal"];outputResource="industrial"}
else throw Error("Unsupported specialized manufacturing effect.");
if(!Array.isArray(costs)||costs.some(k=>!RESOURCES.includes(k))||new Set(costs).size!==costs.length&&mode==="any2_hightech")throw Error("Choose valid, distinct ingredient types.");
if(mode==="any3_hightech"&&costs.length!==3)throw Error("Choose exactly 3 goods.");
if(mode==="any2_hightech"&&costs.length!==2)throw Error("Choose exactly 2 different goods.");
if(mode==="any4_industrial"&&costs.length!==4)throw Error("Choose exactly 4 goods.");
const useOptimizer=(p.upgrades||[]).includes("Factory Automation System")&&p.upgradeUseState?.ManufacturingOptimizer!==g.round;
const waived=useOptimizer?(options.waiveResource||costs[0]):null;
if(waived&&!costs.includes(waived))throw Error("The waived good must be one of this effect's ingredients.");
const required=[...costs];if(waived){const waivedIndex=required.indexOf(waived);if(waivedIndex>=0)required.splice(waivedIndex,1)}
if(required.some(k=>(c.goods[k]||0)<1))throw Error("Not enough goods in this city for this manufacturing effect.");
for(const k of required)c.goods[k]--;
if(useOptimizer){p.upgradeUseState=p.upgradeUseState||{};p.upgradeUseState.ManufacturingOptimizer=g.round;g.log.push(p.name+" uses Factory Automation System to consume one fewer good.")}
const bonus=g.moon==="Enceladus"&&(g.board?.special_spaces||[]).some(s=>s.feature==="geothermal_zone"&&s.cells.some(([r,col])=>r===at.row&&col===at.col))?1:0;
const total=outputCount+bonus;c.goods[outputResource]=(c.goods[outputResource]||0)+total;g.log.push(p.name+" manufactures "+total+" "+outputResource+" good(s) at r"+at.row+"c"+at.col+" using "+mode+".");return total}
export function buildCity(g,pi,at,moon=g.moon){
 const p=g.players[pi],board=g.boards?.[moon]||g.board;
 if(!p||!board?.terrain?.[at.row-1]?.[at.col-1])throw Error("Choose a valid space.");
 if(cityAt(g,at.row,at.col,moon))throw Error("That space is already occupied.");
 if(p.cities.filter(c=>[1,2].includes(c.level)).length>=3)throw Error("No level-1/2 city token is available.");
 p.cities.push({moon,row:at.row,col:at.col,level:1,goods:{}});
 p.score+=SCORE[1];
 g.log.push(p.name+" builds a new level-1 city at "+moon+" r"+at.row+"c"+at.col+", gaining 1 point.");
 return 1
}
export function grow(g,pi,at,goods,options={}){
 const p=g.players[pi],c=getCity(g,pi,at);
 if(c.level>=6)throw Error("This city is already level 6.");
 const discount=Math.max(0,Math.min(c.level+1,Number(options.discount)||0));
 const requiredCount=c.level+1-discount,cost=goods||[],wildcards=new Set(options.wildcards||[]);
 if(cost.length!==requiredCount||cost.some(k=>!RESOURCES.includes(k)))throw Error("Upgrade to level "+(c.level+1)+" requires "+requiredCount+" goods for this effect.");
 const counts={};for(const k of cost)counts[k]=(counts[k]||0)+1;
 if(Object.entries(counts).some(([k,n])=>(n>1&&!wildcards.has(k))||(c.goods[k]||0)<n))throw Error("The city does not contain the selected goods or a required distinct good.");
 if(c.level===2||c.level===4){const pairLevels=c.level===2?[3,4]:[5,6],cap=2,held=p.cities.filter(x=>pairLevels.includes(x.level)).length;if(held>=cap)throw Error("No physical city token is available for that level pair.")}
 for(const [k,n] of Object.entries(counts))c.goods[k]-=n;
 c.level++;const gained=SCORE[c.level];p.score+=gained;
 g.log.push(p.name+" upgrades r"+at.row+"c"+at.col+" to level "+c.level+", gaining "+gained+" points.");
 return gained
}


export function downgradeCity(g,attackerIndex,ownerIndex,at,moon=g.moon){
 const owner=g.players[ownerIndex],city=owner?.cities.find(c=>(c.moon||moon)===moon&&c.row===at.row&&c.col===at.col);
 if(!city)throw Error("Choose an existing city.");
 if(ownerIndex===attackerIndex)throw Error("This effect can only target an opponent's city.");
 if((owner.upgrades||[]).includes("Missile Defense Battery"))throw Error("Missile Defense Battery prevents red-card special effects from targeting this player.");
 if(city.level<=1)throw Error("A level-1 city cannot be downgraded.");
 const next=city.level-1;
 const pair=next<=2?[1,2]:next<=4?[3,4]:[5,6],capacity=next<=2?3:2;
 const currentPair=city.level<=2?[1,2]:city.level<=4?[3,4]:[5,6];
 if(currentPair[0]!==pair[0]&&owner.cities.filter(c=>pair.includes(c.level)).length>=capacity)throw Error("No physical city token is available to represent the lower level.");
 city.level=next;
 g.log.push(`${owner.name}'s city at ${moon} r${at.row}c${at.col} is downgraded from level ${city.level+1} to level ${next}; previously earned points are retained.`);
 return city;
}
export function awardRedCardPoints(g,playerIndex,points){const p=g.players[playerIndex],n=Math.max(0,Math.floor(points||0));if(!p||!n)return 0;p.score+=n;if((p.upgrades||[]).includes("Salvage Bots")){const cities=p.cities.filter(c=>(g.boards?.[c.moon||g.moon]||g.board)?.terrain?.[c.row-1]?.[c.col-1]==="wasteland");for(let i=0;i<n&&cities.length;i++){const c=cities[i%cities.length];c.goods=c.goods||{};c.goods.metal=(c.goods.metal||0)+1}if(cities.length)g.log.push(`${p.name} produces ${Math.min(n,n)} metal in wasteland cities from Salvage Bots.`)}return n}
export function destroySegment(g,attackerIndex,segmentIndex,kind=null){
 const target=g.links?.[segmentIndex];if(!target)throw Error("Choose an existing link segment.");
 if(target.owner===attackerIndex)throw Error("This effect can only destroy an opponent's segment.");
 if((g.players[target.owner].upgrades||[]).includes("Missile Defense Battery"))throw Error("Missile Defense Battery prevents red-card special effects from targeting this player.");
 if(kind==="bridge"&&!target.bridge)throw Error("Choose a bridge segment.");
 if(kind==="tunnel"&&!target.tunnel)throw Error("Choose a tunnel segment.");
 const owner=target.owner,moon=target.moon||g.moon,all=g.links.filter(s=>s.owner===owner&&(s.moon||moon)===moon),key=p=>`r${p.row}c${p.col}`;
 const adj=new Map();for(const s of all){for(const [a,b] of [[s.a,s.b],[s.b,s.a]]){const k=key(a);if(!adj.has(k))adj.set(k,[]);adj.get(k).push(key(b));}}
 const component=new Set([target]),seenNodes=new Set(),stack=[key(target.a),key(target.b)];while(stack.length){const k=stack.pop();if(seenNodes.has(k))continue;seenNodes.add(k);const pt={row:Number(k.slice(1).split("c")[0]),col:Number(k.split("c")[1])};if(cityAt(g,pt.row,pt.col,moon))continue;for(const seg of all){if(seg===target)continue;const a=key(seg.a),b=key(seg.b);if(a===k||b===k){component.add(seg);stack.push(a===k?b:a)}}}
 const linkSegments=[...component],startCount=all.length;
 g.links.splice(g.links.indexOf(target),1);
 const score=Math.max(0,linkSegments.length-1);awardRedCardPoints(g,attackerIndex,score);
 g.log.push(`${g.players[attackerIndex].name} destroys ${target.bridge?"bridge":target.tunnel?"tunnel":"link"} segment owned by ${g.players[owner].name} on ${moon} (${nodeKey(target.a)}–${nodeKey(target.b)}). The affected connected link contained ${linkSegments.length} segment(s); 1 segment was removed, ${startCount-1} remain for that owner on that moon, and the attacker scores ${score} VP.`);
 return {destroyed:target,remainingSegments:score};
}
export function raidGoods(g,attackerIndex,ownerIndex,at,resource,moon=g.moon){
 const city=g.players[ownerIndex]?.cities.find(c=>(c.moon||moon)===moon&&c.row===at.row&&c.col===at.col);
 if(!city)throw Error("Choose an existing city.");
 if(ownerIndex===attackerIndex)throw Error("This effect can only target an opponent's city.");
 if((g.players[ownerIndex].upgrades||[]).includes("Missile Defense Battery"))throw Error("Missile Defense Battery prevents red-card special effects from targeting this player.");
 const removed=Math.floor((city.goods?.[resource]||0)/2);
 if(!removed)throw Error("There are not enough goods of that type to remove any.");
 const before=city.goods[resource]||0;
 city.goods[resource]-=removed;awardRedCardPoints(g,attackerIndex,removed);
 g.log.push(`${g.players[attackerIndex].name} raids ${g.players[ownerIndex].name}'s ${moon} city at r${at.row}c${at.col}: ${resource} reduced from ${before} to ${city.goods[resource]} (${removed} removed); attacker scores ${removed} VP.`);
 return removed;
}
export function acquireUpgrade(g,playerIndex,upgradeName){
 const player=g.players[playerIndex];
 if(!player)throw Error("Choose a valid player.");
 player.upgrades=player.upgrades||[];
 if(!(player.hand||[]).some(card=>card.name===upgradeName))throw Error(`Cannot acquire ${upgradeName}: its physical card is not in this player's hand.`);
 const ownerIndex=g.players.findIndex((candidate,index)=>index!==playerIndex&&(candidate.upgrades||[]).includes(upgradeName));
 if(ownerIndex>=0)throw Error(`Upgrade invariant violated: ${g.players[ownerIndex].name} owns ${upgradeName}, but another copy is in ${player.name}'s hand.`);
 if(player.upgrades.includes(upgradeName))return{acquired:true,alreadyOwned:true};
 player.upgrades.push(upgradeName);
 return{acquired:true,alreadyOwned:false};
}
export function exchangeUpgrade(g,playerIndex,opponentIndex,ownUpgrade,theirUpgrade){
 const p=g.players[playerIndex],op=g.players[opponentIndex];
 if(!op||opponentIndex===playerIndex)throw Error("Choose an opponent.");
 if((op.upgrades||[]).includes("Missile Defense Battery"))throw Error("Missile Defense Battery prevents red-card special effects from targeting this player.");
 const a=p.upgrades||[],b=op.upgrades||[],ai=a.indexOf(ownUpgrade),bi=b.indexOf(theirUpgrade);
 if(ai<0||bi<0)throw Error("Both players must hold the selected upgrades.");
 if(ownUpgrade===theirUpgrade)throw Error("The two upgrades must be different.");
 if(g.players.some((player,index)=>index!==playerIndex&&index!==opponentIndex&&(player.upgrades||[]).some(name=>name===ownUpgrade||name===theirUpgrade)))throw Error("An upgrade involved in this exchange is already owned by another player.");
 const ownCardIndex=p.hand?.findIndex(card=>card.name===ownUpgrade)??-1,theirCardIndex=op.hand?.findIndex(card=>card.name===theirUpgrade)??-1;
 if(ownCardIndex<0||theirCardIndex<0)throw Error("Both physical upgrade cards must be in their owners' hands; no upgrade was exchanged.");
 const ownCard=p.hand[ownCardIndex],theirCard=op.hand[theirCardIndex];
 p.completedCards=(p.completedCards||[]).filter(i=>i!==ownCardIndex).map(i=>i>ownCardIndex?i-1:i);
 op.completedCards=(op.completedCards||[]).filter(i=>i!==theirCardIndex).map(i=>i>theirCardIndex?i-1:i);
 p.hand.splice(ownCardIndex,1);op.hand.splice(theirCardIndex,1);
 [a[ai],b[bi]]=[b[bi],a[ai]];
 for(const card of [ownCard,theirCard]){card.charge=0;card.chargeSteps=[];card.faceUp=false;card.activated=true}
 p.hand.push(theirCard);op.hand.push(ownCard);
 g.log.push(`${p.name} exchanges ${ownUpgrade} with ${op.name}'s ${theirUpgrade}; both physical upgrade cards change hands.`);
 return true;
}

function edgeBetween(board,a,b){
 const dr=b.row-a.row,dc=b.col-a.col;
 if(Math.abs(dr)+Math.abs(dc)!==1)throw Error("A link segment must connect orthogonally adjacent spaces.");
 const horizontal=dr===0, list=horizontal?(board.barriers?.horizontal_edges||[]):(board.barriers?.vertical_edges||[]);
 const edge=list.find(e=>e.between.includes(`r${a.row}c${a.col}`)&&e.between.includes(`r${b.row}c${b.col}`));
 return edge||null;
}
const nodeKey=p=>`r${p.row}c${p.col}`;
const sameEdge=(s,a,b)=>[nodeKey(s.a),nodeKey(s.b)].sort().join("|")===[nodeKey(a),nodeKey(b)].sort().join("|");
export function buildSegment(g,pi,a,b,options={}){
 const p=g.players[pi],moon=options.moon||g.moon,board=g.boards?.[moon]||g.board;
 if(!p)throw Error("Invalid player.");if(!g.links)g.links=[];
 if(!board||!a||!b||a.row<1||a.col<1||b.row<1||b.col<1||a.row>board.rows||b.row>board.rows||a.col>board.columns||b.col>board.columns)throw Error("Both segment ends must be on the board.");
 const edge=edgeBetween(board,a,b),barrier=edge?.type;if(barrier==="chasm")throw Error("A link cannot cross a chasm.");
 if(["river","methane_river"].includes(barrier)&&!options.bridge)throw Error("Crossing a river requires permission to build a bridge.");
 if(["mountain","ice_ridge"].includes(barrier)&&!options.tunnel)throw Error("Crossing a mountain requires permission to build a tunnel.");
 const onMoon=s=>(s.moon||moon)===moon,own=g.links.filter(s=>s.owner===pi&&onMoon(s));
 const same=g.links.filter(s=>onMoon(s)&&sameEdge(s,a,b));if(same.some(s=>s.owner===pi))throw Error("You already have a segment on this edge.");
 if(same.length&&!options.militaryPatrols)throw Error("Another player already has a segment on this edge.");
 const cityA=!!cityAt(g,a.row,a.col,moon),cityB=!!cityAt(g,b.row,b.col,moon);
 const degreeAt=pt=>own.filter(s=>nodeKey(s.a)===nodeKey(pt)||nodeKey(s.b)===nodeKey(pt)).length;
 if(!cityA&&degreeAt(a)>=2)throw Error("This would create a branch at the first space.");if(!cityB&&degreeAt(b)>=2)throw Error("This would create a branch at the second space.");
 const touchesOwnCity=pt=>p.cities.some(c=>(c.moon||moon)===moon&&c.row===pt.row&&c.col===pt.col);
 const touchesOwnSegment=pt=>own.some(s=>nodeKey(s.a)===nodeKey(pt)||nodeKey(s.b)===nodeKey(pt));
 if(!touchesOwnCity(a)&&!touchesOwnSegment(a)&&!touchesOwnCity(b)&&!touchesOwnSegment(b))throw Error("A new segment must connect to your city or an existing segment you own.");
 const adjacency=new Map();for(const s of own)for(const [u,v] of [[s.a,s.b],[s.b,s.a]]){const k=nodeKey(u);if(!adjacency.has(k))adjacency.set(k,[]);adjacency.get(k).push(nodeKey(v))}
 const start=nodeKey(a),target=nodeKey(b),stack=[start],seen=new Set();while(stack.length){const k=stack.pop();if(k===target){if(!cityA&&!cityB)throw Error("A link cannot form a closed loop without a city.");break}if(seen.has(k))continue;seen.add(k);for(const n of adjacency.get(k)||[])stack.push(n)}
 const seg={owner:pi,moon,a:{row:a.row,col:a.col},b:{row:b.row,col:b.col},barrier:barrier||null,bridge:!!options.bridge&&["river","methane_river"].includes(barrier),tunnel:!!options.tunnel&&["mountain","ice_ridge"].includes(barrier)};
 g.links.push(seg);g.log.push(p.name+" builds a link segment on "+moon+" from "+nodeKey(a)+" to "+nodeKey(b)+".");return seg;
}
export function findLinkPath(g,owner,from,to,moon=g.moon){
 const fromKey=nodeKey(from),toKey=nodeKey(to),onMoon=s=>(s.moon||moon)===moon;
 if(!cityAt(g,from.row,from.col,moon)||!cityAt(g,to.row,to.col,moon))throw Error("Transport must start and end at cities on the same moon.");
 if(fromKey===toKey)throw Error("Choose two different endpoint cities.");
 const owners=owner===null?[...new Set((g.links||[]).filter(onMoon).map(s=>s.owner))]:[owner];
 for(const linkOwner of owners){const segments=(g.links||[]).filter(s=>s.owner===linkOwner&&onMoon(s)),adj=new Map();
  for(const s of segments)for(const [u,v] of [[s.a,s.b],[s.b,s.a]]){const k=nodeKey(u);if(!adj.has(k))adj.set(k,[]);adj.get(k).push({next:v,segment:s})}
  const queue=[{key:fromKey,path:[],seen:new Set([fromKey])}];while(queue.length){const cur=queue.shift();for(const step of adj.get(cur.key)||[]){const nk=nodeKey(step.next);if(cur.seen.has(nk))continue;const path=[...cur.path,step.segment];if(nk===toKey)return path;if(cityAt(g,step.next.row,step.next.col,moon))continue;const seen=new Set(cur.seen);seen.add(nk);queue.push({key:nk,path,seen})}}
 }
 throw Error("There is no complete link between those cities on "+moon+".");
}
function syncGoodLots(g){
 g.goodLots=g.goodLots||[];let id=g.nextGoodId||1;
 for(let pi=0;pi<g.players.length;pi++)for(const city of g.players[pi].cities)for(const resource of RESOURCES){
  const count=city.goods[resource]||0,existing=g.goodLots.filter(x=>x.player===pi&&(x.moon||g.moon)===(city.moon||g.moon)&&x.row===city.row&&x.col===city.col&&x.resource===resource);
  if(existing.length>count){for(const lot of existing.slice(count))g.goodLots.splice(g.goodLots.indexOf(lot),1)}
  else for(let n=existing.length;n<count;n++)g.goodLots.push({id:id++,player:pi,moon:city.moon||g.moon,row:city.row,col:city.col,resource,visited:[]});
 }
 g.nextGoodId=id;
}

export function transportAcrossMoons(g,pi,fromMoon,from,toMoon,to,resource,options={}){if(fromMoon===toMoon)throw Error("Cargo Rocket must move goods between different moons.");if(!(g.moons||[g.moon]).includes(fromMoon)||!(g.moons||[g.moon]).includes(toMoon))throw Error("Choose moons included in this game.");const start=cityAt(g,from.row,from.col,fromMoon),end=cityAt(g,to.row,to.col,toMoon);if(!start||!end)throw Error("Transport endpoints must both contain cities.");if(!RESOURCES.includes(resource))throw Error("Choose a valid good.");syncGoodLots(g);const resolutionKey=options.resolutionKey??`basic-${g.round||0}-${pi}`;if(g.transportResolutionKey!==resolutionKey){g.transportResolutionKey=resolutionKey;g.goodLots.forEach(x=>x.visited=[])}const target=`${toMoon}:${nodeKey(to)}`,lot=g.goodLots.find(x=>x.player===start.player&&(x.moon||g.moon)===fromMoon&&x.row===from.row&&x.col===from.col&&x.resource===resource&&(!options.goodId||x.id===options.goodId)&&!x.visited.includes(target));if(!lot)throw Error("No eligible good of that type is available at the starting city.");const originWasPresent=lot.visited.length===0;start.city.goods[resource]--;end.city.goods[resource]=(end.city.goods[resource]||0)+1;lot.player=end.player;lot.moon=toMoon;lot.row=to.row;lot.col=to.col;lot.visited.push(`${fromMoon}:${nodeKey(from)}`,target);if(originWasPresent)g.players[start.player].score++;g.log.push(`${g.players[pi].name} transports 1 ${resource} from ${fromMoon} to ${toMoon} by Cargo Rocket.`);return{resource,path:[],fromMoon,toMoon,startCityOwner:start.player,goodId:lot.id}}
export function manufactureOnMoon(g,pi,moon,options={}){if(!(g.moons||[g.moon]).includes(moon))throw Error("Choose a moon included in this game.");const previous=g.moon;g.moon=moon;g.board=g.boards?.[moon]||g.board;const results=[];try{for(const city of g.players[pi].cities.filter(c=>(c.moon||previous)===moon)){results.push(...manufactureRepeated(g,pi,{row:city.row,col:city.col},options).map(result=>({...result,city:{row:city.row,col:city.col}})))}}finally{g.moon=previous;g.board=g.boards?.[previous]||g.board}return results}
export function createTransportRouteFinder(g,moon=g.moon){
 const cities=g.players.flatMap(p=>p.cities).filter(c=>(c.moon||moon)===moon),key=pt=>nodeKey(pt),adj=new Map();
 for(const a of cities)for(const b of cities){if(key(a)===key(b))continue;try{const path=findLinkPath(g,null,a,b,moon),ak=key(a);if(!adj.has(ak))adj.set(ak,[]);adj.get(ak).push({to:b,path})}catch{}}
 return(from,to,maxLinks)=>{
  const queue=[{at:from,paths:[],visited:new Set([key(from)])}];let head=0;
  while(head<queue.length){const cur=queue[head++];if(key(cur.at)===key(to))return cur.paths.flat();if(cur.paths.length>=maxLinks)continue;for(const edge of adj.get(key(cur.at))||[]){const k=key(edge.to);if(cur.visited.has(k))continue;const visited=new Set(cur.visited);visited.add(k);queue.push({at:edge.to,paths:[...cur.paths,edge.path],visited})}}
  throw Error("There is no complete link route within your transport range.");
 };
}
export function findTransportRoute(g,from,to,maxLinks,moon=g.moon){return createTransportRouteFinder(g,moon)(from,to,maxLinks)}
export function transport(g,pi,from,to,resource,options={}){
 const moon=options.moon||g.moon,start=cityAt(g,from.row,from.col,moon),end=cityAt(g,to.row,to.col,moon);
 if(!start||!end)throw Error("Transport endpoints must both contain cities on the same moon.");
 if(!RESOURCES.includes(resource))throw Error("Choose a valid good.");
 const maxLinks=(g.players[pi].upgrades||[]).includes("High-Speed Cargo Vehicle")?2:1;
 const path=findTransportRoute(g,from,to,maxLinks,moon);
 syncGoodLots(g);
 const resolutionKey=options.resolutionKey??`basic-${g.round||0}-${pi}`;
 if(g.transportResolutionKey!==resolutionKey){g.transportResolutionKey=resolutionKey;g.goodLots.forEach(x=>x.visited=[])}
 const lot=g.goodLots.find(x=>x.player===start.player&&(x.moon||moon)===moon&&x.row===from.row&&x.col===from.col&&x.resource===resource&&(!options.goodId||x.id===options.goodId)&&!x.visited.includes(moon+":"+nodeKey(to)));
 if(!lot)throw Error("No eligible good of that type is available at the starting city, or it has already visited that destination this card resolution.");
 const originWasPresent=lot.visited.length===0;
 start.city.goods[resource]--;end.city.goods[resource]=(end.city.goods[resource]||0)+1;
 lot.player=end.player;lot.moon=moon;lot.row=to.row;lot.col=to.col;lot.visited.push(moon+":"+nodeKey(from),...path.flatMap(seg=>[moon+":"+nodeKey(seg.a),moon+":"+nodeKey(seg.b)]),moon+":"+nodeKey(to));
 const linkOwners=[...new Set(path.map(s=>s.owner))];
 for(const owner of linkOwners)if(owner!==pi)g.players[owner].score++;
 if(originWasPresent)g.players[start.player].score++;
 if(resource==="hightech"){const scannerOwners=new Set();if(start.player!==pi&&(g.players[start.player].upgrades||[]).includes("Cargo Inspection Scanner"))scannerOwners.add(start.player);for(const owner of linkOwners)if(owner!==pi&&(g.players[owner].upgrades||[]).includes("Cargo Inspection Scanner"))scannerOwners.add(owner);for(const owner of scannerOwners){g.players[owner].score++;g.log.push(`${g.players[owner].name} scores 1 point from Cargo Inspection Scanner.`)}}
 g.log.push(`${g.players[pi].name} transports 1 ${resource} from r${from.row}c${from.col} to r${to.row}c${to.col}; link owner(s) score, and the starting city owner scores when eligible.`);
 return {resource,path,linkOwners,startCityOwner:start.player,goodId:lot.id};
}
export function transportDirect(g,pi,from,to,resource,options={}){const moon=options.moon||g.moon,start=cityAt(g,from.row,from.col,moon),end=cityAt(g,to.row,to.col,moon);if(!start||!end)throw Error("Transport endpoints must both contain cities.");if(from.row===to.row&&from.col===to.col)throw Error("Choose a different destination city.");if(!RESOURCES.includes(resource))throw Error("Choose a valid good.");syncGoodLots(g);const resolutionKey=options.resolutionKey??`basic-${g.round||0}-${pi}`;if(g.transportResolutionKey!==resolutionKey){g.transportResolutionKey=resolutionKey;g.goodLots.forEach(x=>x.visited=[])}const target=moon+":"+nodeKey(to),lot=g.goodLots.find(x=>x.player===start.player&&(x.moon||moon)===moon&&x.row===from.row&&x.col===from.col&&x.resource===resource&&(!options.goodId||x.id===options.goodId)&&!x.visited.includes(target));if(!lot)throw Error("No eligible good of that type is available at the starting city, or it has already visited that destination this card resolution.");const originWasPresent=lot.visited.length===0;start.city.goods[resource]--;end.city.goods[resource]=(end.city.goods[resource]||0)+1;lot.player=end.player;lot.moon=moon;lot.row=to.row;lot.col=to.col;lot.visited.push(moon+":"+nodeKey(from),target);if(originWasPresent)g.players[start.player].score++;if(resource==="hightech"&&start.player!==pi&&(g.players[start.player].upgrades||[]).includes("Cargo Inspection Scanner")){g.players[start.player].score++;g.log.push(`${g.players[start.player].name} scores 1 point from Cargo Inspection Scanner.`)}g.log.push(`${g.players[pi].name} transports 1 ${resource} from r${from.row}c${from.col} to r${to.row}c${to.col} without using a link.`);return{resource,path:[],startCityOwner:start.player,goodId:lot.id}}
export function transportViaRiver(g,pi,from,to,resource,options={}){const moon=options.moon||g.moon,start=cityAt(g,from.row,from.col,moon),end=cityAt(g,to.row,to.col,moon);if(!start||!end)throw Error("Transport endpoints must both contain cities.");if(from.row===to.row&&from.col===to.col)throw Error("Choose a different destination city.");if(!RESOURCES.includes(resource))throw Error("Choose a valid good.");const board=g.boards?.[moon]||g.board,riverEdges=[...(board.barriers?.horizontal_edges||[]),...(board.barriers?.vertical_edges||[])].filter(e=>["river","methane_river"].includes(e.type)),adj=new Map();for(const edge of riverEdges){const[a,b]=edge.between;adj.set(a,[...(adj.get(a)||[]),b]);adj.set(b,[...(adj.get(b)||[]),a])}const source=nodeKey(from),target=nodeKey(to),queue=[[source]],seen=new Set([source]);let route=null;while(queue.length){const path=queue.shift(),last=path[path.length-1];if(last===target){route=path;break}for(const next of adj.get(last)||[])if(!seen.has(next)){seen.add(next);queue.push([...path,next])}}if(!route)throw Error("The cities are not connected by a continuous river.");syncGoodLots(g);const resolutionKey=options.resolutionKey??`basic-${g.round||0}-${pi}`;if(g.transportResolutionKey!==resolutionKey){g.transportResolutionKey=resolutionKey;g.goodLots.forEach(x=>x.visited=[])}const lot=g.goodLots.find(x=>x.player===start.player&&(x.moon||moon)===moon&&x.row===from.row&&x.col===from.col&&x.resource===resource&&(!options.goodId||x.id===options.goodId)&&!x.visited.includes(moon+":"+target));if(!lot)throw Error("No eligible good of that type is available at the starting city, or it has already visited that destination this card resolution.");const originWasPresent=lot.visited.length===0;start.city.goods[resource]--;end.city.goods[resource]=(end.city.goods[resource]||0)+1;lot.player=end.player;lot.moon=moon;lot.row=to.row;lot.col=to.col;lot.visited.push(moon+":"+source,...route.map(x=>moon+":"+x),moon+":"+target);if(originWasPresent)g.players[start.player].score++;if(resource==="hightech"&&start.player!==pi&&(g.players[start.player].upgrades||[]).includes("Cargo Inspection Scanner")){g.players[start.player].score++;g.log.push(`${g.players[start.player].name} scores 1 point from Cargo Inspection Scanner.`)}g.log.push(`${g.players[pi].name} transports 1 ${resource} from r${from.row}c${from.col} to r${to.row}c${to.col} along a continuous river.`);return{resource,path:route,startCityOwner:start.player,goodId:lot.id}}
export function executeBasicAction(g,pi,action,choice={}){if(!ACTIONS[action])throw Error("Unknown action.");if(action==="Produce")return produce(g,pi,choice.city,choice);if(action==="Manufacture")return manufacture(g,pi,choice.city,choice.recipe);if(action==="Grow")return grow(g,pi,choice.city,choice.goods);if(action==="Build")throw Error("Build resolution requires the link-path placement interface; it is not enabled yet.");if(action==="Transport")throw Error("Transport resolution requires completed links and a good-selection interface; it is not enabled yet.");if(action==="Research")throw Error("Research resolution requires the card decks and draw interface; it is not enabled yet.")}
