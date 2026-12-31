import test from "node:test";
import assert from "node:assert/strict";
import {orderAIActions,orderAICardEffects} from "./game-ai.js";
import {finishCharging,nextRound,produce,manufacture,grow,ACTIONS} from "./game-engine.js";
import {chooseAIProductionCity,chooseAIManufacturingOption} from "./game-ai-resolver.js";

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
