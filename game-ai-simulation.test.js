import test from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {orderAIActions,orderAICardEffects,choosePlacement,chooseDice,chargeAI,reconfigureAICharges} from "./game-ai.js";
import {finishCharging,nextRound,produce,manufacture,grow,ACTIONS,findTransportRoute,reconfigureCharge,createGame,initializeDecks,placementPlayer,placeCity,beginRoll} from "./game-engine.js";
import {chooseAIProductionCity,chooseAIManufacturingOption,resolveAICardQueue,resolveAIBasicActions,resolveAIBuildAction,resolveAIHandLimit} from "./game-ai-resolver.js";

const board={rows:1,columns:2,terrain:[["plains","highlands"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
function makeSimulation(){
  return {moon:"Titan",board,round:1,phase:"charge",firstPlayer:0,activePlayer:0,log:[],players:[
    {name:"AI A",score:1,human:false,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1,water:1,metal:2,hydrocarbons:2,industrial:1,hightech:1}}],charge:{Produce:6,Manufacture:5,Grow:6,Build:0,Transport:0,Research:0},completedActions:[],resolvedActions:[]},
    {name:"AI B",score:1,human:false,upgrades:[],cities:[{moon:"Titan",row:1,col:2,level:1,goods:{food:1,water:1,metal:2,hydrocarbons:2,industrial:1,hightech:1}}],charge:{Produce:6,Manufacture:5,Grow:6,Build:0,Transport:0,Research:0},completedActions:[],resolvedActions:[]}
  ]};
}
function resolveDeterministicAITurn(g,pi){
  const p=g.players[pi],pending=p.completedActions.filter(a=>!p.resolvedActions.includes(a));
  for(const action of orderAIActions(pending)){
    const c=p.cities[0],at={row:c.row,col:c.col};
    if(action==="Produce")produce(g,pi,at);
    else if(action==="Manufacture"){
      const recipe=(c.goods.metal||0)>0&&(c.goods.hydrocarbons||0)>0?"industrial":(c.goods.industrial||0)>0&&(c.goods.hydrocarbons||0)>0?"hightech":null;
      if(recipe)manufacture(g,pi,at,recipe);
    } else if(action==="Grow"){
      const goods=["food","water","metal","hydrocarbons","industrial","hightech"].filter(k=>(c.goods[k]||0)>0).slice(0,c.level+1);
      if(goods.length===c.level+1)grow(g,pi,at,goods);
    }
    p.resolvedActions.push(action);
  }
}
test("deterministic AI action resolver runs ordered engine actions for both players",()=>{
  const g=makeSimulation();finishCharging(g);
  for(const pi of [0,1])resolveDeterministicAITurn(g,pi);
  for(const p of g.players){
    assert.deepEqual(p.resolvedActions,["Produce","Manufacture","Grow"]);
    assert.equal(p.cities[0].level,2);
    assert.ok(p.cities[0].goods.food>=0);
  }
  assert.ok(g.players.every(p=>p.score===2));
});
test("multi-round deterministic AI simulation advances without invalid state or stalled rounds",()=>{
  const g=makeSimulation();
  const snapshot=[];
  for(let round=1;round<=5;round++){
    g.phase="charge";
    for(const p of g.players){
      p.charge={...Object.fromEntries(Object.keys(ACTIONS).map(a=>[a,0])),Produce:6,Manufacture:5,Grow:6};
      p.resolvedActions=[];
    }
    finishCharging(g);
    for(const pi of [g.firstPlayer,(g.firstPlayer+1)%g.players.length])resolveDeterministicAITurn(g,pi);
    assert.ok(g.players.every(p=>p.cities.length===1&&p.cities[0].level>=1&&p.cities[0].level<=6));
    assert.ok(g.players.every(p=>Number.isFinite(p.score)&&p.score>=0));
    snapshot.push(g.players.map(p=>({score:p.score,level:p.cities[0].level,goods:{...p.cities[0].goods}})));
    g.phase="ready";
    if(round<5)nextRound(g);
  }
  assert.equal(g.round,5);
  assert.equal(snapshot.length,5);
  assert.ok(g.players.every(p=>p.resolvedActions.length===3));
});
test("card effect ordering remains stable in a simulated multi-effect resolution",()=>{
  const effects=[["Growth","grow"],["Special","charge"],["Produce","produce"],["Research","draw"],["Manufacture","make"],["Transport","move"]];
  assert.deepEqual(orderAICardEffects(effects).map(x=>x[0]),["Produce","Manufacture","Transport","Growth","Research","Special"]);
});

test("AI production selects a city whose output fills a missing resource instead of a stocked high-level city",()=>{
  const g={moon:"Titan",round:3,board:{rows:1,columns:2,terrain:[["highlands","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}},players:[
    {upgrades:[],upgradeUseState:{},cities:[
      {moon:"Titan",row:1,col:1,level:4,goods:{metal:5,food:2,water:2}},
      {moon:"Titan",row:1,col:2,level:1,goods:{metal:3,food:0,water:1}}
    ]}
  ]};
  const chosen=chooseAIProductionCity(g,0);
  assert.equal(chosen.row,1);
  assert.equal(chosen.col,2);
});

test("AI basic Manufacture converts available industrial goods into high-tech goods first",()=>{
  const g={moon:"Titan",round:2,board:{special_spaces:[]},players:[
    {upgrades:[],upgradeUseState:{},cities:[
      {moon:"Titan",row:1,col:1,level:2,goods:{metal:2,hydrocarbons:2,industrial:1,hightech:0}}
    ]}
  ]};
  const choice=chooseAIManufacturingOption(g,0);
  assert.equal(choice.recipe,"hightech");
  assert.equal(choice.city.row,1);
  assert.equal(choice.city.col,1);
});
test("AI manufacturing chooses a legal high-tech recipe over an industrial recipe in another city",()=>{
  const g={moon:"Titan",round:2,board:{special_spaces:[]},players:[
    {upgrades:[],upgradeUseState:{},cities:[
      {moon:"Titan",row:1,col:1,level:1,goods:{metal:4,hydrocarbons:3}},
      {moon:"Titan",row:1,col:2,level:2,goods:{industrial:1,hydrocarbons:1}}
    ]}
  ]};
  const choice=chooseAIManufacturingOption(g,0);
  assert.equal(choice.recipe,"hightech");
  assert.equal(choice.city.col,2);
});


const chargeFixture={
  codes:{P:"Population",I:"Ideas",L:"Labor",M:"Money",D:"Leadership",N:"Nature",S:"Science",E:"Engineering",Y:"Industry",C:"Command",Q:"Equipment",W:"Weapons"},
  cards:[
    ["Mobile Research Lab",5,"PLM",["PLM","PLM","M","PLM","PLM"]],
    ["Research Computer",4,"ID",["ID","D","ID","ID"]]
  ]
};
function makeChargeGame(target="card"){
  const lab={name:"Mobile Research Lab",color:"Blue",effects:[["Transport","1 transport action"],["Special","Increase charge by 1 on any of your action cards or basic actions; this can trigger that action to be fully charged and performed"],["Research","1 white"]],chargeSteps:["Population","Labor","Money","Population","Labor"]};
  const hand=[lab];
  const charge={Produce:target==="action"?5:0,Manufacture:0,Build:0,Transport:0,Grow:0,Research:0};
  if(target==="card")hand.push({name:"Research Computer",color:"White",effects:[["Research","3 any"]],chargeSteps:["Ideas","Leadership","Ideas"]});
  const cardChargeData=JSON.parse(JSON.stringify(chargeFixture));
  const deckCard={name:"Test draw",color:"White",effects:[]};
  return{moon:"Titan",board:{rows:1,columns:1,terrain:[["plains"]],barriers:{horizontal_edges:[],vertical_edges:[]},special_spaces:[]},boards:{Titan:{rows:1,columns:1,terrain:[["plains"]],barriers:{horizontal_edges:[],vertical_edges:[]},special_spaces:[]}},moons:["Titan"],round:1,phase:"ready",cardChargeData,decks:{White:[deckCard,deckCard,deckCard,deckCard],Green:[deckCard,deckCard,deckCard,deckCard],Blue:[deckCard,deckCard,deckCard,deckCard],Yellow:[deckCard,deckCard,deckCard,deckCard],Red:[deckCard,deckCard,deckCard,deckCard]},players:[{name:"AI",score:0,upgrades:[],upgradeUseState:{},cities:[{moon:"Titan",row:1,col:1,level:1,goods:{}}],charge,completedActions:[],resolvedActions:[],completedCards:[0],hand},{name:"Opponent",score:0,upgrades:[],cities:[],charge:{},completedActions:[],resolvedActions:[],hand:[]}],links:[],log:[]};
}
const cardOptions={
  cardChargeData:chargeFixture,
  researchDraws:description=>description==="3 any"?["any","any","any"]:["white"],
  cardActionCount:()=>1,
  withMoon:(moon,fn)=>fn(),
  aiBuildAction:()=>false
};
test("AI card activation resolves a card newly completed by a charge-boost effect",()=>{
  const g=makeChargeGame("card");
  const result=resolveAICardQueue(g,0,[0],cardOptions);
  assert.deepEqual(result.resolved,["Mobile Research Lab","Research Computer"]);
  assert.equal(g.players[0].hand.length,4);
  assert.ok(g.players[0].hand.every(card=>card.name!=="Research Computer"));
  assert.deepEqual(result.pendingCards,[]);
});
test("AI resolves a basic action newly completed by a card charge-boost effect",()=>{
  const g=makeChargeGame("action");
  const result=resolveAICardQueue(g,0,[0],cardOptions);
  assert.deepEqual(result.pendingActions,["Produce"]);
  resolveAIBasicActions(g,0,result.pendingActions,{withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:(p,action)=>p.resolvedActions.push(action)});
  assert.equal(g.players[0].cities[0].goods.food,2);
  assert.deepEqual(g.players[0].resolvedActions,["Produce"]);
});


test("AI build planning completes a link to another city instead of extending an arbitrary edge",()=>{
  const board={rows:1,columns:3,terrain:[["plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]},special_spaces:[]};
  const g={moon:"Titan",moons:["Titan"],board,boards:{Titan:board},round:1,players:[
    {name:"AI",upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1}}]},
    {name:"Opponent",upgrades:[],cities:[{moon:"Titan",row:1,col:3,level:1,goods:{}}]}
  ],links:[],log:[]};
  const withMoon=(moon,fn)=>fn();
  assert.ok(resolveAIBuildAction(g,0,"",withMoon));
  assert.deepEqual(g.links[0].a,{row:1,col:1});
  assert.deepEqual(g.links[0].b,{row:1,col:2});
  assert.ok(resolveAIBuildAction(g,0,"",withMoon));
  assert.equal(g.links.length,2);
  assert.ok(findTransportRoute(g,{row:1,col:1},{row:1,col:3},1,"Titan"));
});


function runFullAIOnlyGame(playerCount,moons,roundLimit=5){
  const boardData=JSON.parse(readFileSync(new URL("./board-data.json",import.meta.url),"utf8"));
  const cardsData=JSON.parse(readFileSync(new URL("./cards-data.json",import.meta.url),"utf8"));
  const cardChargeData=JSON.parse(readFileSync(new URL("./card-charge-data.json",import.meta.url),"utf8"));
  const game=createGame(boardData,"medium",{playerCount,moons});
  initializeDecks(game,cardsData);game.cardChargeData=cardChargeData;
  game.players.forEach(p=>p.human=false);
  while(game.phase==="placement"){
    const pi=placementPlayer(game),moon=game.moons[(game.placementIndex+pi)%game.moons.length];
    game.moon=moon;game.board=game.boards[moon];
    const pos=choosePlacement(game,game.board);placeCity(game,pi,pos.row,pos.col);
  }
  const withMoon=(moon,fn)=>{const previous=game.moon;game.moon=moon;game.board=game.boards[moon]||game.board;try{return fn()}finally{game.moon=previous;game.board=game.boards[previous]||game.board}};
  const researchDraws=description=>{const out=[];for(const part of description.toLowerCase().split(",")){const m=part.trim().match(/^(?:(\d+)\\s*)?(white|green|blue|yellow|red|any)$/);if(m)for(let i=0;i<Number(m[1]||1);i++)out.push(m[2])}return out};
  const cardActionCount=(type,description)=>{const s=description.toLowerCase(),m=s.match(/(\d+)\\s+(?:build|transport|growth|manufacture|produce) actions?/),times=s.match(/produce\\s+(\d+)\\s+times/);return m?Number(m[1]):times?Number(times[1]):1};
  const aiBuildAction=(pi,description="")=>{if(!resolveAIBuildAction(game,pi,description,withMoon))return false;const p=game.players[pi];for(const[name,kind]of[["Construction Drone","segment"],["Bridge-Laying Vehicle","bridge"],["Hydroshield Tbm","tunnel"]])if(p.upgrades.includes(name))resolveAIBuildAction(game,pi,description,withMoon,kind);return true};
  for(let round=0;round<roundLimit&&game.phase!=="gameover";round++){
    const dice=chooseDice(game,game.firstPlayer);beginRoll(game,dice);
    for(let pi=0;pi<playerCount;pi++)chargeAI(game,pi);
    finishCharging(game);
    for(let step=0;step<playerCount;step++){
      const pi=(game.firstPlayer+step)%playerCount,p=game.players[pi];game.activePlayer=pi;reconfigureAICharges(game,pi,cardChargeData);p.turnStarted=true;
      const pending=p.completedActions.filter(a=>!(p.resolvedActions||[]).includes(a));
      resolveAIBasicActions(game,pi,pending,{withMoon,aiBuildAction,completeAction:(player,action)=>{player.resolvedActions=player.resolvedActions||[];player.resolvedActions.push(action)}});
      const cardResult=resolveAICardQueue(game,pi,[...(p.completedCards||[])],{cardChargeData,researchDraws,cardActionCount,withMoon,aiBuildAction});
      if(cardResult.pendingActions.length)resolveAIBasicActions(game,pi,cardResult.pendingActions,{withMoon,aiBuildAction,completeAction:(player,action)=>{player.resolvedActions=player.resolvedActions||[];player.resolvedActions.push(action)}});
      resolveAIHandLimit(game,pi,cardChargeData);
      p.turnFinished=true;
    }
    if(game.phase!=="gameover")nextRound(game);
  }
  return game;
}
test("full AI-only simulations complete multiple rounds at every player count",()=>{
  const originalRandom=Math.random;
  let seed=481516;
  Math.random=()=>{seed=(seed*48271)%2147483647;return seed/2147483647};
  try{
    const cases=[[2,["Titan"]],[3,["Rhea","Iapetus"]],[4,["Dione","Tethys"]],[5,["Enceladus","Mimas","Titan"]],[6,["Rhea","Dione","Iapetus"]]];
    for(const[count,moons]of cases){
      const game=runFullAIOnlyGame(count,moons,60);
      assert.equal(game.phase,"gameover",`${count}-player AI game did not finish within 60 rounds; round=${game.round}; scores=${game.players.map(p=>p.score).join(", ")}; charge=${game.players.map(p=>JSON.stringify(p.charge)).join(" | ")}; cards=${game.players.map(p=>p.hand.map(x=>x.name+":"+x.chargeSteps.length).join(",")).join(" | ")}; chargeSymbols=${game.players.map(p=>JSON.stringify(p.chargeSymbols)).join(" | ")}; links=${game.links.length}; goods=${game.players.map(p=>p.cities.map(x=>JSON.stringify(x.goods)).join("/")).join(" | ")}; lastLog=${game.log.slice(-12).join(" || ")}`);
      assert.equal(game.players.length,count);
      assert.ok(game.players.every(p=>p.cities.length>=2&&Number.isFinite(p.score)&&p.score>=0));
      assert.ok(game.players.every(p=>p.cities.every(c=>c.level>=1&&c.level<=6)));
      assert.ok(game.players.every(p=>p.hand.filter(card=>{const def=game.cardChargeData.cards.find(row=>row[0]===card.name);return !def||(card.chargeSteps?.length||0)<def[1]}).length<=4));
    }
  }finally{Math.random=originalRandom}
});


test("charge reconfiguration moves a legal symbol and updates completed actions",()=>{
  const p={name:"AI",charge:{Produce:5,Manufacture:0,Build:0,Transport:0,Grow:5,Research:0},chargeSymbols:{Produce:["Population","Labor","Population","Labor","Population"],Manufacture:[],Build:[],Transport:[],Grow:["Population","Leadership","Population","Leadership","Population"],Research:[]},hand:[],completedActions:[],completedCards:[],turnStarted:false,turnFinished:false};
  const g={phase:"ready",activePlayer:0,players:[p],cardChargeData:chargeFixture,log:[]};
  reconfigureCharge(g,0,{type:"action",index:"Produce",symbolIndex:0},{type:"action",index:"Grow"});
  assert.equal(p.charge.Produce,4);
  assert.equal(p.charge.Grow,6);
  assert.ok(p.completedActions.includes("Grow"));
  assert.equal(p.chargeSymbols.Produce.length,4);
});
test("AI charge reconfiguration completes its highest-priority legal action",()=>{
  const p={name:"AI",charge:{Produce:1,Manufacture:0,Build:0,Transport:0,Grow:5,Research:0},chargeSymbols:{Produce:["Population"],Manufacture:[],Build:[],Transport:[],Grow:["Leadership","Population","Leadership","Population","Leadership"],Research:[]},hand:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1,metal:1}}],upgrades:[],completedActions:[],completedCards:[],turnStarted:false,turnFinished:false};
  const g={phase:"ready",activePlayer:0,moon:"Titan",board:{rows:1,columns:1,terrain:[["plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}},players:[p],cardChargeData:chargeFixture,log:[]};
  assert.equal(reconfigureAICharges(g,0,chargeFixture),1);
  assert.equal(p.charge.Grow,6);
  assert.ok(p.completedActions.includes("Grow"));
});
