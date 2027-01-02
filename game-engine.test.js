import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {growthPriority,orderAIActions,orderAICardEffects} from "./game-ai.js";
import {resolveAICard,resolveAICardQueue,resolveAIBasicActions,resolveAIHandLimit,chooseAIManufacturingOption} from "./game-ai-resolver.js";
import {ACTIONS,DICE,cardChargeTotal,cardChargeOptions,cardChargeDefinition,productionAt,cityAt,produce,manufacture,grow,nextRound,buildSegment,transport,findLinkPath,finishCharging,initializeDecks,research,assignCardSymbol,assignSymbol,discardCard,acquireUpgrade,downgradeCity,destroySegment,raidGoods,exchangeUpgrade,adjustCharge,chargeSymbols,awardRedCardPoints,manufactureCardEffect,produceCardEffect,transportViaRiver,transportDirect,produceMoonFeature,manufactureRepeated,createGame,transportAcrossMoons,manufactureOnMoon,placementPlayer,placeCity,cardEffectsInPrintedOrder,getChargingCards,getChargingCardExcess,getUpgradeLimitExcess,replaceUpgrade,nextUnfinishedPlayer} from "./game-engine.js";

const board={rows:2,columns:3,terrain:[["plains","crater","geyser"],["highlands","basin","ice_fields"]],barriers:{horizontal_edges:[{between:["r1c2","r1c3"],type:"river"}],vertical_edges:[{between:["r1c1","r2c1"],type:"mountain"}]},special_spaces:[]};
const game=(moon="Titan",b=board)=>({moon,board:b,players:[{name:"Player",score:0,cities:[],upgrades:[],hand:[]}],log:[]});
function city(g,row,col,level=1,goods={}){const c={row,col,level,goods};g.players[0].cities.push(c);return c}

test("plain production and adjacent mountain bonus are both counted",()=>{assert.deepEqual(productionAt(board,1,1),{food:2,water:0,metal:1,hydrocarbons:0})});
test("crater reduction applies to crater's selected resource, not an adjacent bonus",()=>{assert.deepEqual(productionAt(board,1,2,"highlands"),{food:0,water:1,metal:1,hydrocarbons:0})});
test("geyser can be assigned to ice fields",()=>{assert.deepEqual(productionAt(board,1,3,"highlands","ice_fields"),{food:0,water:2,metal:0,hydrocarbons:0})});
test("produce adds goods to the selected city only",()=>{const g=game();const a=city(g,1,1),b=city(g,2,2);produce(g,0,{row:1,col:1});assert.equal(a.goods.food,2);assert.equal(a.goods.metal,1);assert.deepEqual(b.goods,{})});
test("manufacture is all-or-nothing when ingredients are missing",()=>{const g=game(),c=city(g,2,2,1,{metal:1});assert.throws(()=>manufacture(g,0,{row:2,col:2},"industrial"),/Not enough goods/);assert.equal(c.goods.metal,1)});
test("manufacture converts exactly one recipe and geothermal bonus applies",()=>{const b={...board,special_spaces:[{feature:"geothermal_zone",cells:[[2,2]]}]};const g=game("Enceladus",b),c=city(g,2,2,1,{metal:1,hydrocarbons:2});assert.equal(manufacture(g,0,{row:2,col:2},"industrial"),2);assert.equal(c.goods.metal,0);assert.equal(c.goods.hydrocarbons,1);assert.equal(c.goods.industrial,2)});
test("growth requires distinct goods and awards the points for the new level",()=>{const g=game(),c=city(g,1,1,1,{food:1,water:1});assert.equal(grow(g,0,{row:1,col:1},["food","water"]),2);assert.equal(c.level,2);assert.equal(g.players[0].score,2);assert.equal(c.goods.food,0)});
test("growth rejects duplicate goods without spending anything",()=>{const g=game(),c=city(g,1,1,1,{food:2});assert.throws(()=>grow(g,0,{row:1,col:1},["food","food"]),/selected goods/);assert.equal(c.goods.food,2)});
test("discounted growth consumes one fewer good",()=>{const g=game(),c=city(g,1,1,2,{food:1,water:1});assert.equal(grow(g,0,{row:1,col:1},["food","water"],{discount:1}),3);assert.equal(c.level,3);assert.equal(c.goods.food,0);assert.equal(c.goods.water,0)});
test("wildcard growth goods may be used more than once when enough are held",()=>{const g=game(),c=city(g,1,1,2,{industrial:2,food:1});assert.equal(grow(g,0,{row:1,col:1},["industrial","industrial","food"],{wildcards:["industrial","hightech"]}),3);assert.equal(c.goods.industrial,0);assert.equal(c.goods.food,0)});
test("wildcard growth still requires the actual goods to be present",()=>{const g=game(),c=city(g,1,1,2,{industrial:1,food:1});assert.throws(()=>grow(g,0,{row:1,col:1},["industrial","industrial","food"],{wildcards:["industrial","hightech"]}),/selected goods/);assert.equal(c.goods.industrial,1)});
test("third level city token is required when upgrading from level two",()=>{const g=game();city(g,1,1,2,{food:1,water:1,metal:1});city(g,1,2,3);city(g,2,1,4);assert.throws(()=>grow(g,0,{row:1,col:1},["food","water","metal"]),/physical city token/);assert.equal(g.players[0].cities[0].level,2)});


test("game ends after the round when a player reaches 50 points",()=>{const g={phase:"ready",players:[{name:"A",score:50,cities:[{level:6}],completedActions:[],charge:{}},{name:"B",score:42,cities:[{level:5}],completedActions:[],charge:{}}],log:[]};nextRound(g);assert.equal(g.phase,"gameover");assert.equal(g.winner,0);assert.match(g.log.at(-1),/A wins/)});
test("score ties use highest city levels, then allow a shared victory",()=>{const base={phase:"ready",log:[],players:[{name:"A",score:50,cities:[{level:6}],completedActions:[],charge:{}},{name:"B",score:50,cities:[{level:5}],completedActions:[],charge:{}}]};nextRound(base);assert.equal(base.winner,0);const tied={phase:"ready",log:[],players:[{name:"A",score:50,cities:[{level:5}],completedActions:[],charge:{}},{name:"B",score:50,cities:[{level:5}],completedActions:[],charge:{}}]};nextRound(tied);assert.equal(tied.winner,null)});

test("basic Build requires five Labor or Money charge cubes",()=>{assert.equal(ACTIONS.Build.charge,5);assert.deepEqual(ACTIONS.Build.symbols,["Labor","Money"])});

test("link segment must be orthogonally adjacent and connect to own city",()=>{
 const g={moon:"Titan",board,players:[{name:"A",score:0,cities:[{row:1,col:1,level:1,goods:{}}]}],links:[],log:[]};
 assert.throws(()=>buildSegment(g,0,{row:1,col:1},{row:2,col:2}),/orthogonally adjacent/);
 const s=buildSegment(g,0,{row:1,col:1},{row:1,col:2});
 assert.equal(s.owner,0);assert.equal(g.links.length,1);
});
test("barriers require bridge or tunnel permission and chasms are impassable",()=>{
 const g={moon:"Titan",board,players:[{name:"A",cities:[{row:1,col:1,level:1,goods:{}}]}],links:[],log:[]};
 assert.throws(()=>buildSegment(g,0,{row:1,col:2},{row:1,col:3}),/bridge/);
 assert.throws(()=>buildSegment(g,0,{row:1,col:1},{row:2,col:1}),/tunnel/);
 const chasmBoard={...board,barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"chasm"}],vertical_edges:[]}};
 g.board=chasmBoard;assert.throws(()=>buildSegment(g,0,{row:1,col:1},{row:1,col:2},{bridge:true,tunnel:true}),/chasm/);
});
test("a player cannot branch at a non-city space or exceed 15 segments",()=>{
 const b={rows:3,columns:3,terrain:Array.from({length:3},()=>Array(3).fill("plains")),barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",board:b,players:[{name:"A",cities:[{row:2,col:2,level:1,goods:{}}]}],links:[],log:[]};
 buildSegment(g,0,{row:2,col:2},{row:2,col:1});
 buildSegment(g,0,{row:2,col:1},{row:1,col:1});
 assert.throws(()=>buildSegment(g,0,{row:2,col:1},{row:3,col:1}),/branch/);
});


test("bridge and tunnel permissions are explicit and Military Patrols permits an overlapping segment",()=>{
 const b={rows:2,columns:2,terrain:[["plains","plains"],["plains","plains"]],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"}],vertical_edges:[{between:["r1c1","r2c1"],type:"mountain"}]}};
 const g={moon:"Titan",board:b,players:[
  {name:"A",score:0,cities:[{row:1,col:1,level:1,goods:{}}]},
  {name:"B",score:0,cities:[{row:1,col:1,level:1,goods:{}}]}
 ],links:[],log:[]};
 assert.throws(()=>buildSegment(g,0,{row:1,col:1},{row:1,col:2}),/bridge/);
 buildSegment(g,0,{row:1,col:1},{row:1,col:2},{bridge:true});
 assert.throws(()=>buildSegment(g,1,{row:1,col:1},{row:1,col:2},{bridge:true}),/[Aa]nother player/);
 const overlay=buildSegment(g,1,{row:1,col:1},{row:1,col:2},{bridge:true,militaryPatrols:true});
 assert.equal(overlay.owner,1);
 assert.throws(()=>buildSegment(g,0,{row:1,col:1},{row:2,col:1}),/tunnel/);
 buildSegment(g,0,{row:1,col:1},{row:2,col:1},{tunnel:true});
});
test("transport follows a complete link and awards only opponent link owners",()=>{
 const b={rows:1,columns:3,terrain:[["plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",board:b,round:1,players:[
  {name:"Carrier",score:0,cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:3,level:1,goods:{}}]},
  {name:"Builder",score:0,cities:[],}
 ],links:[{owner:1,a:{row:1,col:1},b:{row:1,col:2}},{owner:1,a:{row:1,col:2},b:{row:1,col:3}}],log:[]};
 const moved=transport(g,0,{row:1,col:1},{row:1,col:3},"food");
 assert.equal(moved.path.length,2);assert.equal(g.players[1].score,1);assert.equal(g.players[0].score,1);
 assert.equal(g.players[0].cities[0].goods.food,0);assert.equal(g.players[0].cities[1].goods.food,1);
});
test("transport cannot pass through an intermediate city",()=>{
 const b={rows:1,columns:4,terrain:[["plains","plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",board:b,players:[{name:"P",score:0,cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:3,level:1,goods:{}},{row:1,col:4,level:1,goods:{}}]}],links:[{owner:0,a:{row:1,col:1},b:{row:1,col:2}},{owner:0,a:{row:1,col:2},b:{row:1,col:3}},{owner:0,a:{row:1,col:3},b:{row:1,col:4}}],log:[]};
 assert.throws(()=>findLinkPath(g,0,{row:1,col:1},{row:1,col:4}),/no complete link/);
});

test("the same transported good cannot revisit a city during one resolution",()=>{
 const b={rows:1,columns:2,terrain:[["plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",round:2,players:[{name:"P",score:0,cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:2,level:1,goods:{}}]}],links:[{owner:0,a:{row:1,col:1},b:{row:1,col:2}}],log:[]};
 transport(g,0,{row:1,col:1},{row:1,col:2},"food");
 assert.throws(()=>transport(g,0,{row:1,col:2},{row:1,col:1},"food"),/already visited/);
});


test("transport visit history resets for a new card resolution",()=>{
 const b={rows:1,columns:3,terrain:[["plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",round:1,players:[
  {name:"A",score:0,cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:3,level:1,goods:{}}]},
  {name:"B",score:0,cities:[{row:1,col:2,level:1,goods:{}}]}
 ],links:[{owner:0,a:{row:1,col:1},b:{row:1,col:2}},{owner:0,a:{row:1,col:2},b:{row:1,col:3}}],log:[]};
 transport(g,0,{row:1,col:1},{row:1,col:2},"food",{resolutionKey:"card-one"});
 assert.throws(()=>transport(g,1,{row:1,col:2},{row:1,col:1},"food",{resolutionKey:"card-one"}),/already visited/);
 transport(g,1,{row:1,col:2},{row:1,col:3},"food",{resolutionKey:"card-two"});
 assert.equal(g.players[0].score,2);
 assert.equal(g.players[1].score,1);
});
test("charging starts a fresh action-resolution state each round",()=>{
 const g={phase:"charge",rolled:[],log:[],players:[{name:"P",charge:{Produce:0,Manufacture:0,Build:0,Transport:0,Grow:0,Research:0},completedActions:[],resolvedActions:["Produce"],turnFinished:true}]};
 finishCharging(g);
 assert.deepEqual(g.players[0].resolvedActions,[]);
 assert.equal(g.players[0].turnFinished,false);
});

test("deck setup gives each player two white and one green face-down cards",()=>{
 const g={players:[{name:"A"},{name:"B"}],log:[]};
 const cards=[{name:"W1",color:"White"},{name:"W2",color:"White"},{name:"W3",color:"White"},{name:"W4",color:"White"},{name:"G1",color:"Green"},{name:"G2",color:"Green"},{name:"B1",color:"Blue"}];
 initializeDecks(g,cards);
 for(const p of g.players){assert.equal(p.hand.length,3);assert.equal(p.hand.filter(x=>x.color==="White").length,2);assert.equal(p.hand.filter(x=>x.color==="Green").length,1);assert.ok(p.hand.every(x=>x.faceUp===false))}
});
test("Research draws one card from the selected color deck",()=>{
 const g={players:[{name:"A",hand:[]}],decks:{White:[],Green:[],Blue:[{name:"Blue card",color:"Blue"}],Yellow:[],Red:[]},log:[]};
 const card=research(g,0,"Blue");
 assert.equal(card.name,"Blue card");assert.equal(card.faceUp,false);assert.equal(g.decks.Blue.length,0);
 assert.throws(()=>research(g,0,"Blue"),/deck is empty/);
});

test("card charging enforces the exact symbol for each step and reveals the card",()=>{
 const g={phase:"charge",rolled:[{symbol:"Ideas"},{symbol:"Money"}],players:[{name:"P",charge:{Produce:0,Manufacture:0,Build:0,Transport:0,Grow:0,Research:0},hand:[{name:"Step Card",chargeSteps:[],faceUp:false}]}],log:[]};
 const defs={codes:{I:"Ideas",M:"Money"},cards:[["Step Card",2,"IM",["I","M"]]]};
 assert.throws(()=>assignCardSymbol(g,0,1,0,defs),/cannot charge/);
 assert.equal(assignCardSymbol(g,0,0,0,defs),1);
 assert.equal(g.players[0].hand[0].faceUp,true);
 assert.equal(assignCardSymbol(g,0,1,0,defs),2);
});
test("one cube is allocated per charged track, not per charge step",()=>{
 const g={phase:"charge",rolled:[{symbol:"Ideas"}],players:[{name:"P",charge:{Produce:1,Manufacture:1,Build:1,Transport:1,Grow:1,Research:1},hand:[
  {name:"Card A",chargeSteps:["Ideas"]},{name:"Card B",chargeSteps:["Ideas"]},{name:"Card C",chargeSteps:["Ideas"]},{name:"Card D",chargeSteps:["Ideas"]},{name:"Step Card",chargeSteps:[]}
 ]}],log:[]};
 const defs={codes:{I:"Ideas"},cards:[["Step Card",1,"I",["I"]]]};
 assert.throws(()=>assignCardSymbol(g,0,0,4,defs),/All 10 charge cubes/);
});

test("all 100 cards have a matching complete per-step charge definition",()=>{
 const cards=JSON.parse(readFileSync(new URL("./cards-data.json",import.meta.url),"utf8"));
 const charges=JSON.parse(readFileSync(new URL("./card-charge-data.json",import.meta.url),"utf8"));
 assert.equal(cards.length,100);assert.equal(charges.cards.length,100);
 for(const card of cards){const def=charges.cards.find(row=>row[0]===card.name);assert.ok(def,`Missing charge data for ${card.name}`);assert.equal(def[3].length,def[1],`Wrong step count for ${card.name}`);for(const step of def[3])assert.ok(step.length>0,`Empty charge step for ${card.name}`)}
});

test("basic action can continue charging when all ten cubes are already assigned",()=>{
 const g={phase:"charge",rolled:[{symbol:"Population"}],players:[{name:"P",charge:{Produce:1,Manufacture:1,Build:1,Transport:1,Grow:1,Research:1},hand:[
  {name:"Card A",chargeSteps:["Ideas"]},{name:"Card B",chargeSteps:["Ideas"]},{name:"Card C",chargeSteps:["Ideas"]},{name:"Card D",chargeSteps:["Ideas"]}
 ]}],log:[]};
 assert.equal(assignSymbol(g,0,0,"Produce").players[0].charge.Produce,2);
});

test("discarded cards return to the bottom of their matching deck",()=>{
 const card={name:"Test card",color:"Green",effects:[]};
 const g={players:[{name:"P",hand:[card]}],decks:{Green:[{name:"next card",color:"Green"}]},log:[]};
 discardCard(g,0,0);
 assert.equal(g.players[0].hand.length,0);
 assert.equal(g.decks.Green[0].name,"next card");
 assert.equal(g.decks.Green[1].name,"Test card");
});

test("owned upgrade cards stay in hand and cannot be charged again",()=>{
 const data={codes:{P:"Population"},cards:[["Research Laboratory",1,"P",["P"]]]};
 const p={name:"P",upgrades:["Research Laboratory"],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[{name:"Research Laboratory",chargeSteps:[{symbol:"Population",amount:1}],faceUp:true}]};
 const g={phase:"charge",rolled:[{die:"white",symbol:"Population"}],players:[p],cardChargeData:data,log:[]};
 assert.throws(()=>assignCardSymbol(g,0,0,0,data),/Permanent upgrade cards cannot be charged/);
 finishCharging(g);
 assert.deepEqual(p.completedCards,[]);
 assert.equal(p.hand.length,1);
});
test("shared card-zone helpers enforce independent charging and upgrade limits",()=>{
 const p={upgrades:["Permanent Upgrade"],hand:[{name:"Permanent Upgrade",chargeSteps:[]},...["A","B","C","D","E"].map(name=>({name,chargeSteps:[]}))]};
 const chargeData={cards:["A","B","C","D","E"].map(name=>[name,2,"PI",[]])};
 assert.equal(getChargingCards(p,chargeData).length,5);
 assert.equal(getChargingCardExcess(p,chargeData),1);
 assert.equal(getUpgradeLimitExcess(p),0);
 p.upgrades.push("Another Upgrade","Third Upgrade","Fourth Upgrade","Fifth Upgrade");
 assert.equal(getUpgradeLimitExcess(p),1);
});

test("shared printed-order helper preserves every card effect without sorting or mutation",()=>{
 const effects=[["Growth","first"],["Transport","second"],["Produce","third"],["Upgrade","fourth"]];
 assert.deepEqual(cardEffectsInPrintedOrder(effects),effects);
 assert.notEqual(cardEffectsInPrintedOrder(effects),effects);
 assert.deepEqual(effects,[["Growth","first"],["Transport","second"],["Produce","third"],["Upgrade","fourth"]]);
});

test("shared turn progression skips finished players consistently",()=>{
 const g={players:[{turnFinished:true},{turnFinished:false},{turnFinished:true},{turnFinished:false}]};
 assert.equal(nextUnfinishedPlayer(g,0),1);
 g.players[1].turnFinished=true;
 assert.equal(nextUnfinishedPlayer(g,1),3);
 g.players[3].turnFinished=true;
 assert.equal(nextUnfinishedPlayer(g,3),-1);
});

test("shared upgrade replacement removes the active benefit and returns its physical card",()=>{
 const card={name:"Research Laboratory",color:"White",effects:[["Upgrade","Permanent upgrade"]]};
 const g={players:[{name:"P",upgrades:["Research Laboratory"],hand:[card]}],decks:{White:[]},log:[]};
 assert.equal(replaceUpgrade(g,0,"Research Laboratory"),card);
 assert.deepEqual(g.players[0].upgrades,[]);
 assert.equal(g.players[0].hand.length,0);
 assert.equal(g.decks.White[0].name,"Research Laboratory");
});

test("AI hand limit protects owned upgrade cards without reducing the normal hand below four",()=>{
 const p={name:"AI",upgrades:["Research Laboratory"],hand:[
  {name:"Research Laboratory",chargeSteps:[]},
  ...["A","B","C","D","E"].map(name=>({name,chargeSteps:[]}))
 ]};
 const g={players:[p],decks:{},log:[]};
 resolveAIHandLimit(g,0,{});
 assert.equal(p.hand.length,5);
 assert.ok(p.hand.some(card=>card.name==="Research Laboratory"));
 assert.equal(p.hand.filter(card=>card.name!=="Research Laboratory").length,4);
});
test("AI keeps an acquired upgrade card in hand as a permanent upgrade",()=>{
 const card={name:"Research Laboratory",color:"White",effects:[["Upgrade","Permanent upgrade"]],chargeSteps:[{symbol:"Ideas",amount:1}],faceUp:true};
 const p={name:"AI",upgrades:[],hand:[card],completedCards:[0]};
 const g={players:[p],decks:{White:[]},log:[]};
 resolveAICard(g,0,0,{cardChargeData:{},researchDraws:()=>[],cardActionCount:()=>1,withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.deepEqual(p.upgrades,["Research Laboratory"]);
 assert.equal(p.hand.length,1);
 assert.equal(p.hand[0],card);
 assert.equal(card.chargeSteps.length,0);
});
test("special effects downgrade cities, destroy segments, raid goods, and exchange upgrades",()=>{
 const g={players:[{name:"A",score:0,cities:[],upgrades:["Research Laboratory"],hand:[{name:"Research Laboratory",color:"White"}]},{name:"B",score:0,cities:[],upgrades:["Gripper Tunnel Boring Machine"],hand:[{name:"Gripper Tunnel Boring Machine",color:"Blue"}]}],links:[],log:[]};
 const low=city(g,1,1,1),target={row:2,col:2,level:3,goods:{food:5,water:2}};g.players[1].cities.push(target);
 assert.equal(downgradeCity(g,0,1,{row:2,col:2}).level,2);
 assert.equal(target.level,2);
 g.links=[{owner:1,a:{row:2,col:2},b:{row:2,col:3},bridge:false,tunnel:false},{owner:1,a:{row:2,col:3},b:{row:2,col:4},bridge:false,tunnel:false}];
 assert.equal(destroySegment(g,0,0).remainingSegments,1);
 assert.equal(g.links.length,1);assert.equal(g.players[0].score,1);
 assert.equal(raidGoods(g,0,1,{row:2,col:2},"food"),2);
 assert.equal(target.goods.food,3);assert.equal(g.players[0].score,3);
 exchangeUpgrade(g,0,1,"Research Laboratory","Gripper Tunnel Boring Machine");
 assert.deepEqual(g.players[0].upgrades,["Gripper Tunnel Boring Machine"]);assert.deepEqual(g.players[1].upgrades,["Research Laboratory"]);
 assert.equal(low.level,1);
});

test("bonus charge can complete actions and cards, and charge reduction removes completion",()=>{
 const g={phase:"ready",players:[{name:"A",score:0,cities:[],upgrades:[],charge:{Produce:0,Manufacture:0,Build:4,Transport:0,Grow:0,Research:0},completedActions:[],completedCards:[],hand:[{name:"Test Card",color:"Blue",chargeSteps:["Population"]}]}],cardChargeData:{cards:[["Test Card",2,[],["P","I"]]],codes:{P:"Population",I:"Ideas"}},log:[]};
 assert.equal(adjustCharge(g,0,"action","Build",1),5);
 assert.deepEqual(g.players[0].completedActions,["Build"]);
 assert.equal(adjustCharge(g,0,"card",0,1),2);
 assert.deepEqual(g.players[0].completedCards,[0]);
 assert.equal(g.players[0].hand[0].chargeSteps[1],"Ideas");
 assert.equal(adjustCharge(g,0,"action","Build",-1),4);
 assert.deepEqual(g.players[0].completedActions,[]);
 assert.equal(adjustCharge(g,0,"card",0,-1),1);
 assert.deepEqual(g.players[0].completedCards,[]);
});

test("symbol conversion upgrades enable their stated alternate charge symbols",()=>{const p={upgrades:["Research Laboratory","Ecology Laboratory","Mercenaries","Military Training Facility"]};assert.deepEqual(chargeSymbols(p,"Population"),["Population","Ideas"]);assert.deepEqual(chargeSymbols(p,"Ideas"),["Ideas","Nature","Command"]);assert.deepEqual(chargeSymbols(p,"Money"),["Money","Equipment","Weapons"]);assert.deepEqual(chargeSymbols({upgrades:["Technical Training Facility","Workforce Training Center"]},"Ideas"),["Ideas","Labor"]);assert.deepEqual(chargeSymbols({upgrades:["Commercial Training Center","Population Processing Center"]},"Money"),["Money","Leadership"]);assert.deepEqual(chargeSymbols({upgrades:["Laboratory Technicians"]},"Labor"),["Labor","Science"]);assert.deepEqual(chargeSymbols({upgrades:["Factory Control Station"]},"Leadership"),["Leadership","Industry"])});
test("converted symbols can charge a basic action and a card",()=>{const g={phase:"charge",players:[{upgrades:["Research Laboratory"],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[{name:"Research Computer",chargeSteps:[]}]}],rolled:[{symbol:"Population"}],log:[]};assert.equal(assignSymbol(g,0,0,"Manufacture").players[0].charge.Manufacture,1);const g2={phase:"charge",players:[{upgrades:["Research Laboratory"],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[{name:"Research Computer",chargeSteps:[]}]}],rolled:[{symbol:"Population"}],log:[]};const data=JSON.parse(readFileSync(new URL("./card-charge-data.json",import.meta.url),"utf8"));assert.equal(assignCardSymbol(g2,0,0,0,data),1)});

test("exchanging permanent upgrades also exchanges their retained cards",()=>{
 const ownCard={name:"Research Laboratory",color:"White",chargeSteps:[],faceUp:false,activated:true};
 const theirCard={name:"Gripper Tunnel Boring Machine",color:"Blue",chargeSteps:[],faceUp:false,activated:true};
 const g={players:[
  {name:"A",score:0,upgrades:["Research Laboratory"],hand:[{name:"Other"},ownCard],completedCards:[]},
  {name:"B",score:0,upgrades:["Gripper Tunnel Boring Machine"],hand:[theirCard],completedCards:[]}
 ],log:[]};
 exchangeUpgrade(g,0,1,"Research Laboratory","Gripper Tunnel Boring Machine");
 assert.deepEqual(g.players[0].upgrades,["Gripper Tunnel Boring Machine"]);
 assert.deepEqual(g.players[1].upgrades,["Research Laboratory"]);
 assert.ok(g.players[0].hand.includes(theirCard));
 assert.ok(g.players[1].hand.includes(ownCard));
 assert.ok(!g.players[0].hand.includes(ownCard));
 assert.ok(!g.players[1].hand.includes(theirCard));
});
test("Missile Defense Battery blocks red-card city, link, raid and Intelligence Satellite effects",()=>{const g={players:[{name:"Attacker",score:0,upgrades:[],cities:[]},{name:"Defender",score:0,upgrades:["Missile Defense Battery"],cities:[{row:1,col:1,level:2,goods:{metal:4}}]}],links:[{owner:1,a:{row:1,col:1},b:{row:1,col:2}}]};assert.throws(()=>downgradeCity(g,0,1,{row:1,col:1}),/Missile Defense Battery/);assert.throws(()=>raidGoods(g,0,1,{row:1,col:1},"metal"),/Missile Defense Battery/);assert.throws(()=>destroySegment(g,0,0),/Missile Defense Battery/);assert.throws(()=>exchangeUpgrade(g,0,1,"x","Missile Defense Battery"),/Missile Defense Battery/)});
test("Cargo Inspection Scanner scores when an opponent moves hightech from its city or across its link",()=>{const g={players:[{name:"Mover",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{hightech:1}}]},{name:"Scanner",score:0,upgrades:["Cargo Inspection Scanner"],cities:[{row:1,col:2,level:1,goods:{}}]}],board:{rows:2,columns:2,barriers:{horizontal_edges:[],vertical_edges:[]}},links:[{owner:1,a:{row:1,col:1},b:{row:1,col:2}}],round:1,log:[]};const result=transport(g,0,{row:1,col:1},{row:1,col:2},"hightech");assert.equal(g.players[1].score,2);assert.equal(result.resource,"hightech")});

test("Cargo Copter direct transport moves goods without a link and scores the origin city",()=>{const b={rows:1,columns:3,terrain:[Array(3).fill("plains")],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={board:b,round:2,players:[{name:"Mover",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{food:2,metal:1}},{row:1,col:3,level:1,goods:{}}]}],log:[]};transportDirect(g,0,{row:1,col:1},{row:1,col:3},"food");transportDirect(g,0,{row:1,col:1},{row:1,col:3},"food");assert.equal(g.players[0].cities[0].goods.food,0);assert.equal(g.players[0].cities[1].goods.food,2);assert.equal(g.players[0].score,2)});
test("Cargo Copter can move three different goods from one source to one destination",()=>{const b={rows:1,columns:3,terrain:[Array(3).fill("plains")],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={moon:"Titan",board:b,round:2,players:[{name:"Mover",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1,metal:1,water:1}},{moon:"Titan",row:1,col:3,level:1,goods:{}}]}],log:[]};for(const resource of ["food","metal","water"])transportDirect(g,0,{row:1,col:1},{row:1,col:3},resource,{moon:"Titan",resolutionKey:"copters-test"});assert.deepEqual(g.players[0].cities[0].goods,{food:0,metal:0,water:0});assert.deepEqual(g.players[0].cities[1].goods,{food:1,metal:1,water:1});assert.equal(g.players[0].score,3)});
test("direct transport cannot move the same good to the same destination twice in one card resolution",()=>{const b={rows:1,columns:2,terrain:[Array(2).fill("plains")],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={board:b,round:1,players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:2,level:1,goods:{}}]}],log:[]};transportDirect(g,0,{row:1,col:1},{row:1,col:2},"food");assert.throws(()=>transportDirect(g,0,{row:1,col:2},{row:1,col:1},"food"),/No eligible good/)});
test("Pontoon transport follows a continuous river and scores the starting city owner",()=>{const b={rows:1,columns:4,terrain:[Array(4).fill("plains")],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"},{between:["r1c2","r1c3"],type:"methane_river"},{between:["r1c3","r1c4"],type:"river"}],vertical_edges:[]}};const g={board:b,round:2,players:[{name:"Mover",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:4,level:1,goods:{}}]}],log:[]};const moved=transportViaRiver(g,0,{row:1,col:1},{row:1,col:4},"food");assert.equal(moved.path.length,4);assert.equal(g.players[0].cities[0].goods.food,0);assert.equal(g.players[0].cities[1].goods.food,1);assert.equal(g.players[0].score,1)});
test("Pontoon transport rejects disconnected river endpoints",()=>{const b={rows:1,columns:3,terrain:[Array(3).fill("plains")],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"}],vertical_edges:[]}};const g={board:b,round:1,players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:3,level:1,goods:{}}]}],log:[]};assert.throws(()=>transportViaRiver(g,0,{row:1,col:1},{row:1,col:3},"food"),/continuous river/);assert.equal(g.players[0].cities[0].goods.food,1)});
test("specialized production filters output, repeats actions and applies fixed terrain production",()=>{const g={moon:"Titan",round:1,board:{rows:1,columns:3,terrain:[["plains","basin","wasteland"]],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"},{between:["r1c2","r1c3"],type:"mountain"}],vertical_edges:[]}},players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:2,goods:{}},{row:1,col:2,level:1,goods:{}},{row:1,col:3,level:1,goods:{}}]}],log:[]};const a={row:1,col:1};produceCardEffect(g,0,a,{times:2,filter:"food"});assert.equal(g.players[0].cities[0].goods.food,4);assert.equal(g.players[0].cities[0].goods.water||0,0);produceCardEffect(g,0,{row:1,col:2},{featureOnly:true});assert.equal(g.players[0].cities[1].goods.metal,1);assert.equal(g.players[0].cities[1].goods.food||0,0);produceCardEffect(g,0,{row:1,col:3},{fixedResource:"metal",allowedTerrains:["wasteland"]});assert.equal(g.players[0].cities[2].goods.metal,2);assert.throws(()=>produceCardEffect(g,0,{row:1,col:1},{fixedResource:"metal",allowedTerrains:["wasteland"]}),/terrain/)});
test("river-and-mountain-only production excludes ice ridges",()=>{const g={moon:"Titan",round:1,board:{rows:1,columns:2,terrain:[["plains","basin"]],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"ice_ridge"}],vertical_edges:[]}},players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{}}]}],log:[]};produceCardEffect(g,0,{row:1,col:1},{featureOnly:true});assert.deepEqual(g.players[0].cities[0].goods,{});});
test("special river production triggers the matching once-per-round production upgrade",()=>{const g={moon:"Titan",round:1,board:{rows:1,columns:2,terrain:[["plains","basin"]],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"}],vertical_edges:[]}},players:[{name:"P",score:0,upgrades:["Water Booster Pump"],upgradeUseState:{},cities:[{row:1,col:1,level:1,goods:{}}]}],log:[]};produceCardEffect(g,0,{row:1,col:1},{featureOnly:true});assert.equal(g.players[0].cities[0].goods.water,3);assert.equal(g.players[0].upgradeUseState["Water Booster Pump:Titan:1:1"],1);});
test("production upgrades track same-coordinate cities separately across moons",()=>{const board={rows:1,columns:1,terrain:[["plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={moon:"Titan",round:1,board,boards:{Titan:board,Rhea:board},players:[{name:"P",score:0,upgrades:["Fertilizer Spreader"],upgradeUseState:{},cities:[{moon:"Titan",row:1,col:1,level:1,goods:{}},{moon:"Rhea",row:1,col:1,level:1,goods:{}}]}],log:[]};produce(g,0,{row:1,col:1});g.moon="Rhea";g.board=board;produce(g,0,{row:1,col:1});assert.equal(g.players[0].cities[0].goods.food,4);assert.equal(g.players[0].cities[1].goods.food,4);assert.equal(g.players[0].upgradeUseState["Fertilizer Spreader:Titan:1:1"],1);assert.equal(g.players[0].upgradeUseState["Fertilizer Spreader:Rhea:1:1"],1)});
test("resource distribution production applies once to every own city",()=>{const g={moon:"Titan",round:1,board:{rows:1,columns:2,terrain:[["plains","basin"]],barriers:{horizontal_edges:[],vertical_edges:[]}},players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{}},{row:1,col:2,level:1,goods:{}}]}],log:[]};produceCardEffect(g,0,null,{allCities:true});assert.equal(g.players[0].cities[0].goods.food,2);assert.equal(g.players[0].cities[1].goods.hydrocarbons,2)});
test("specialized card manufacturing supports custom recipes and multiplied output",()=>{const g={moon:"Titan",round:1,board:{special_spaces:[]},players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:3,goods:{food:1,water:1,metal:2,hydrocarbons:2,industrial:1,hightech:0}}]}],log:[]};const at={row:1,col:1},c=g.players[0].cities[0];assert.equal(manufactureCardEffect(g,0,at,"food_metal_industrial"),1);assert.equal(c.goods.food,0);assert.equal(c.goods.metal,1);assert.equal(c.goods.industrial,2);assert.equal(manufactureCardEffect(g,0,at,"citylevel_hightech"),3);assert.equal(c.goods.hightech,3);assert.equal(c.goods.industrial,1);assert.equal(c.goods.hydrocarbons,1);assert.equal(manufactureCardEffect(g,0,at,"industrial_x3"),3);assert.equal(c.goods.industrial,4);assert.equal(c.goods.metal,0);assert.equal(c.goods.hydrocarbons,0)});
test("specialized manufacturing validates flexible ingredient choices before spending",()=>{const g={moon:"Titan",round:1,players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{food:1,water:1,metal:0,hydrocarbons:0}}]}],log:[]};assert.throws(()=>manufactureCardEffect(g,0,{row:1,col:1},"any2_hightech",{costs:["food","food"]}),/distinct ingredient/);assert.throws(()=>manufactureCardEffect(g,0,{row:1,col:1},"any3_hightech",{costs:["food","water"]}),/exactly 3/);assert.equal(g.players[0].cities[0].goods.food,1)});
test("Factory Automation System waives one ingredient once per round",()=>{const g={moon:"Titan",round:3,players:[{name:"P",score:0,upgrades:["Factory Automation System"],cities:[{row:1,col:1,level:1,goods:{metal:1,hydrocarbons:1,industrial:1}}]}],log:[]};const c=g.players[0].cities[0];assert.equal(manufacture(g,0,{row:1,col:1},"industrial",{waiveResource:"metal"}),1);assert.equal(c.goods.metal,1);assert.equal(c.goods.hydrocarbons,0);assert.throws(()=>manufacture(g,0,{row:1,col:1},"hightech"),/Not enough goods/);assert.equal(c.goods.industrial,2);});
test("Factory Automation System waives only one duplicate ingredient in a flexible recipe",()=>{const g={moon:"Titan",round:4,board:{special_spaces:[]},players:[{name:"P",score:0,upgrades:["Factory Automation System"],upgradeUseState:{},cities:[{row:1,col:1,level:1,goods:{food:2,metal:1}}]}],log:[]};assert.equal(manufactureCardEffect(g,0,{row:1,col:1},"any3_hightech",{costs:["food","food","metal"]}),1);assert.equal(g.players[0].cities[0].goods.food,1);assert.equal(g.players[0].cities[0].goods.metal,0);assert.equal(g.players[0].cities[0].goods.hightech,1);assert.equal(g.players[0].upgradeUseState.ManufacturingOptimizer,4)});
test("High-Speed Cargo Vehicle allows a good to travel across two separate links",()=>{const b={rows:1,columns:5,terrain:[Array(5).fill("plains")],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={board:b,round:1,players:[{name:"Mover",score:0,upgrades:["High-Speed Cargo Vehicle"],cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:3,level:1,goods:{}},{row:1,col:5,level:1,goods:{}}]},{name:"Builder",score:0,upgrades:[],cities:[]}],links:[{owner:1,a:{row:1,col:1},b:{row:1,col:2}},{owner:1,a:{row:1,col:2},b:{row:1,col:3}},{owner:0,a:{row:1,col:3},b:{row:1,col:4}},{owner:0,a:{row:1,col:4},b:{row:1,col:5}}],log:[]};const result=transport(g,0,{row:1,col:1},{row:1,col:5},"food");assert.equal(result.path.length,4);assert.equal(g.players[0].cities[2].goods.food,1);assert.equal(g.players[1].score,1);});
test("ordinary transport cannot cross two separate links without High-Speed Cargo Vehicle",()=>{const b={rows:1,columns:5,terrain:[Array(5).fill("plains")],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={board:b,round:1,players:[{name:"Mover",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{food:1}},{row:1,col:3,level:1,goods:{}},{row:1,col:5,level:1,goods:{}}]}],links:[{owner:0,a:{row:1,col:1},b:{row:1,col:2}},{owner:0,a:{row:1,col:2},b:{row:1,col:3}},{owner:0,a:{row:1,col:3},b:{row:1,col:4}},{owner:0,a:{row:1,col:4},b:{row:1,col:5}}],log:[]};assert.throws(()=>transport(g,0,{row:1,col:1},{row:1,col:5},"food"),/within your transport range/);});

test("Salvage Bots produce one metal per point scored by red-card effects",()=>{const g={board:{terrain:[["wasteland","plains","wasteland"]]},players:[{name:"P",score:0,upgrades:["Salvage Bots"],cities:[{row:1,col:1,goods:{}},{row:1,col:3,goods:{metal:2}}]}],log:[]};assert.equal(awardRedCardPoints(g,0,3),3);assert.equal(g.players[0].score,3);assert.equal(g.players[0].cities[0].goods.metal,2);assert.equal(g.players[0].cities[1].goods.metal,3)});
test("Salvage Bots do not produce metal without wasteland cities",()=>{const g={board:{terrain:[["plains"]]},players:[{name:"P",score:0,upgrades:["Salvage Bots"],cities:[{row:1,col:1,goods:{}}]}],log:[]};awardRedCardPoints(g,0,2);assert.equal(g.players[0].score,2);assert.equal(g.players[0].cities[0].goods.metal,undefined)});
test("Androids allows each Population die result to charge two steps, but no more",()=>{const g={phase:"charge",rolled:[{symbol:"Population"}],players:[{name:"P",upgrades:["Androids"],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[]}],log:[]};assignSymbol(g,0,0,"Produce");assignSymbol(g,0,0,"Grow");assert.equal(g.players[0].charge.Produce,1);assert.equal(g.players[0].charge.Grow,1);assert.throws(()=>assignSymbol(g,0,0,"Produce"),/maximum number/)});
test("Androids extra Population use also applies to card charging",()=>{const defs={codes:{P:"Population"},cards:[["Two P",2,"PP",["P","P"]]]};const g={phase:"charge",rolled:[{symbol:"Population"}],players:[{name:"P",upgrades:["Androids"],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[{name:"Two P",chargeSteps:[]}]}],log:[]};assignCardSymbol(g,0,0,0,defs);assignCardSymbol(g,0,0,0,defs);assert.equal(g.players[0].hand[0].chargeSteps.length,2);});
test("Engineering Lab changes one fixed-color card draw per round to any available deck",()=>{const g={round:2,players:[{name:"P",upgrades:["Engineering Lab"],upgradeUseState:{},hand:[]}],decks:{White:[],Green:[],Blue:[{name:"Blue card",color:"Blue"}],Yellow:[{name:"Yellow card",color:"Yellow"}],Red:[]},log:[]};const card=research(g,0,"Yellow",{useEngineeringLab:true});assert.equal(card.name,"Yellow card");assert.equal(g.players[0].upgradeUseState.EngineeringLab,2);assert.throws(()=>research(g,0,"Blue",{useEngineeringLab:true}),/already been used/);});
test("Engineering Lab cannot be used without the upgrade and resets on a new round",()=>{const g={round:1,players:[{name:"P",upgrades:[],hand:[]}],decks:{Blue:[{name:"Blue card",color:"Blue"}]},log:[]};assert.throws(()=>research(g,0,"Blue",{useEngineeringLab:true}),/not owned/);g.players[0].upgrades=["Engineering Lab"];research(g,0,"Blue",{useEngineeringLab:true});g.round=2;g.decks.Blue.push({name:"Another blue",color:"Blue"});assert.doesNotThrow(()=>research(g,0,"Blue",{useEngineeringLab:true}));});
test("production upgrades add two goods once per city per player turn",()=>{const b={rows:1,columns:2,terrain:[["plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};const g={moon:"Titan",round:4,board:b,players:[{name:"P",score:0,upgrades:["Fertilizer Spreader"],cities:[{row:1,col:1,level:1,goods:{}},{row:1,col:2,level:1,goods:{}}]}],log:[]};const a=produce(g,0,{row:1,col:1});assert.equal(a.food,4);produce(g,0,{row:1,col:1});assert.equal(g.players[0].cities[0].goods.food,6);produce(g,0,{row:1,col:2});assert.equal(g.players[0].cities[1].goods.food,4);});

test("River Survey and Geological Survey production applies to every player's adjacent cities",()=>{const b={rows:1,columns:4,terrain:[Array(4).fill("plains")],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"},{between:["r1c2","r1c3"],type:"methane_river"},{between:["r1c3","r1c4"],type:"mountain"}],vertical_edges:[]}};const g={board:b,players:[{name:"A",cities:[{row:1,col:1,goods:{}},{row:1,col:4,goods:{}}]},{name:"B",cities:[{row:1,col:2,goods:{}}]}],log:[]};const rivers=produceMoonFeature(g,"river");assert.equal(rivers.length,2);assert.equal(g.players[0].cities[0].goods.water,1);assert.equal(g.players[1].cities[0].goods.water,1);const mountains=produceMoonFeature(g,"mountain");assert.equal(g.players[0].cities[1].goods.metal,1)});

test("repeat manufacturing continues while ingredients remain and stops cleanly",()=>{const g={moon:"Titan",round:1,players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{metal:3,hydrocarbons:3,industrial:1}}]}],log:[]};const c=g.players[0].cities[0];const made=manufactureRepeated(g,0,{row:1,col:1},{recipes:["hightech","industrial"]});assert.equal(made.length,3);assert.deepEqual(made.map(x=>x.recipe),["hightech","industrial","hightech"]);assert.equal(c.goods.industrial,0);assert.equal(c.goods.hightech,2);assert.equal(c.goods.metal,2);assert.equal(c.goods.hydrocarbons,0)});
test("repeat manufacturing respects an optional maximum",()=>{const g={moon:"Titan",round:1,players:[{name:"P",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{metal:4,hydrocarbons:4}}]}],log:[]};assert.equal(manufactureRepeated(g,0,{row:1,col:1},{recipes:["industrial"],maxTimes:2}).length,2);assert.equal(g.players[0].cities[0].goods.metal,2)});
test("AI basic Manufacture repeats conversions in its selected city",()=>{const g={moon:"Titan",round:1,players:[{name:"AI 0",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{metal:2,hydrocarbons:2}}]}],log:[]};resolveAIBasicActions(g,0,["Manufacture"],{withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:()=>{}});assert.equal(g.players[0].cities[0].goods.metal,1);assert.equal(g.players[0].cities[0].goods.hydrocarbons,1);assert.equal(g.players[0].cities[0].goods.industrial,1)});

test("multi-moon setup retains separate boards and selects requested moons",()=>{const data={boards:{Titan:{rows:1,columns:2,terrain:[["plains","plains"]]},Rhea:{rows:1,columns:2,terrain:[["ice_fields","ice_fields"]]},Iapetus:{rows:1,columns:2,terrain:[["wasteland","wasteland"]]}}};const g=createGame(data,"medium",{playerCount:3,moons:["Titan","Rhea"]});assert.deepEqual(g.moons,["Titan","Rhea"]);assert.equal(g.board,data.boards.Titan);assert.equal(g.boards.Rhea,data.boards.Rhea);});
test("Cargo Rocket moves goods between cities on different moons and scores source owner",()=>{const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:{rows:1,columns:2,terrain:[["plains","plains"]]},Rhea:{rows:1,columns:2,terrain:[["ice_fields","ice_fields"]]}},round:1,players:[{name:"Rocket",score:0,cities:[{moon:"Titan",row:1,col:1,goods:{metal:1}},{moon:"Rhea",row:1,col:2,goods:{}}]},{name:"Other",score:0,cities:[{moon:"Titan",row:1,col:2,goods:{food:1}}]}],log:[]};const moved=transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:2},"metal");assert.equal(moved.fromMoon,"Titan");assert.equal(g.players[0].cities[0].goods.metal,0);assert.equal(g.players[0].cities[1].goods.metal,1);});
test("Cargo Rocket can move two different goods between the same moon pair",()=>{const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:{rows:1,columns:2,terrain:[["plains","plains"]]},Rhea:{rows:1,columns:2,terrain:[["ice_fields","ice_fields"]]}},round:2,players:[{name:"Rocket",score:0,cities:[{moon:"Titan",row:1,col:1,goods:{metal:1,food:1}},{moon:"Rhea",row:1,col:2,goods:{}}]}],log:[]};for(const resource of ["metal","food"])transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:2},resource,{resolutionKey:"rocket-test"});assert.equal(g.players[0].cities[0].goods.metal,0);assert.equal(g.players[0].cities[0].goods.food,0);assert.equal(g.players[0].cities[1].goods.metal,1);assert.equal(g.players[0].cities[1].goods.food,1);assert.equal(g.players[0].score,2)});
test("Cargo Rocket rejects same-moon and unselected-moon routes",()=>{const g={moon:"Titan",moons:["Titan","Rhea"],players:[{cities:[{moon:"Titan",row:1,col:1,goods:{metal:1}},{moon:"Rhea",row:1,col:1,goods:{}}]}],log:[]};assert.throws(()=>transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Titan",{row:1,col:2},"metal"),/different moons/);assert.throws(()=>transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Iapetus",{row:1,col:1},"metal"),/included in this game/);});
test("Orbital Manufacturing Platform manufactures repeatedly in every city on the chosen moon only",()=>{const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:{rows:1,columns:2,terrain:[["plains","plains"]]},Rhea:{rows:1,columns:2,terrain:[["ice_fields","ice_fields"]]}},players:[{name:"P",upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{metal:2,hydrocarbons:2}},{moon:"Titan",row:1,col:2,goods:{metal:1,hydrocarbons:1}},{moon:"Rhea",row:1,col:1,goods:{metal:3,hydrocarbons:3}}]}],log:[]};const result=manufactureOnMoon(g,0,"Titan",{recipes:["industrial"]});assert.equal(result.length,3);assert.equal(g.players[0].cities[0].goods.industrial,2);assert.equal(g.players[0].cities[1].goods.industrial,1);assert.equal(g.players[0].cities[2].goods.industrial||0,0);assert.equal(g.moon,"Titan");});

test("player count selects the required number of separate moon boards",()=>{const data={boards:{Titan:{rows:1,columns:20,terrain:[Array(20).fill("wasteland")]},Rhea:{rows:1,columns:20,terrain:[Array(20).fill("wasteland")]},Iapetus:{rows:1,columns:20,terrain:[Array(20).fill("wasteland")]}}};for(const [players,boards] of [[2,1],[3,2],[4,2],[5,3],[6,3]]){const g=createGame(data,"medium",{playerCount:players});assert.equal(g.players.length,players);assert.equal(g.moons.length,boards);assert.equal(g.boards&&Object.keys(g.boards).length,boards);assert.equal(g.players.filter(p=>p.human).length,1)}});
test("physical board selection excludes opposite faces and always includes both Mimas and Enceladus",()=>{const data={physical_board_groups:[{id:"titan",mat_id:"quad",moons:["Titan"]},{id:"rhea",mat_id:"big-a",moons:["Rhea"]},{id:"iapetus",mat_id:"big-a",moons:["Iapetus"]},{id:"dione",mat_id:"big-b",moons:["Dione"]},{id:"tethys",mat_id:"big-b",moons:["Tethys"]},{id:"mimas-enceladus",mat_id:"quad",moons:["Mimas","Enceladus"],together:true}],boards:Object.fromEntries(["Titan","Rhea","Iapetus","Dione","Tethys","Mimas","Enceladus"].map(name=>[name,{rows:1,columns:1,terrain:[["wasteland"]]}]))};const pair=createGame(data,"medium",{playerCount:2,moons:["Mimas"]});assert.deepEqual(pair.moons,["Mimas","Enceladus"]);assert.equal(pair.physicalBoards.length,1);assert.throws(()=>createGame(data,"medium",{playerCount:3,moons:["Titan","Mimas"]}),/Opposite faces/);assert.throws(()=>createGame(data,"medium",{playerCount:3,moons:["Rhea","Iapetus"]}),/Opposite faces/);assert.throws(()=>createGame(data,"medium",{playerCount:3,moons:["Titan","Rhea","Iapetus"]}),/Opposite faces/);const valid=createGame(data,"medium",{playerCount:3,moons:["Titan","Rhea"]});assert.deepEqual(valid.moons,["Titan","Rhea"]);assert.equal(valid.physicalBoards.length,2)});

test("starting placement follows turn order then reverse order for every player",()=>{const data={boards:{Titan:{rows:1,columns:20,terrain:[Array(20).fill("wasteland")]},Rhea:{rows:1,columns:20,terrain:[Array(20).fill("wasteland")]}}};const g=createGame(data,"medium",{playerCount:4});g.firstPlayer=2;assert.deepEqual(Array.from({length:8},(_,i)=>{g.placementIndex=i;return placementPlayer(g)}),[2,3,0,1,1,0,3,2])});
test("same coordinates can be occupied on different selected moons",()=>{const data={boards:{Titan:{rows:1,columns:2,terrain:[["wasteland","wasteland"]]},Rhea:{rows:1,columns:2,terrain:[["wasteland","wasteland"]]}}};const g=createGame(data,"medium",{playerCount:3});g.moon="Titan";placeCity(g,0,1,1);g.moon="Rhea";assert.doesNotThrow(()=>placeCity(g,1,1,1));assert.equal(g.players[0].cities[0].moon,"Titan");assert.equal(g.players[1].cities[0].moon,"Rhea")});

test("link networks on different moons never connect through matching coordinates",()=>{
 const b={rows:1,columns:3,terrain:[["plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:b,Rhea:b},board:b,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1}},{moon:"Titan",row:1,col:3,level:1,goods:{}},{moon:"Rhea",row:1,col:1,level:1,goods:{}}]},{name:"B",score:0,upgrades:[],cities:[{moon:"Rhea",row:1,col:3,level:1,goods:{}}]}],links:[],log:[]};
 buildSegment(g,0,{row:1,col:1},{row:1,col:2});
 buildSegment(g,0,{row:1,col:2},{row:1,col:3});
 assert.equal(g.links.every(x=>x.moon==="Titan"),true);
 assert.throws(()=>findLinkPath(g,null,{row:1,col:1},{row:1,col:3},"Rhea"),/complete link/);
 assert.throws(()=>transport(g,0,{row:1,col:1},{row:1,col:3},"food",{moon:"Rhea"}),/complete link route/);
 g.moon="Rhea";g.board=b;
 const r=buildSegment(g,0,{row:1,col:1},{row:1,col:2});
 assert.equal(r.moon,"Rhea");
 buildSegment(g,0,{row:1,col:2},{row:1,col:3});
 assert.equal(findLinkPath(g,null,{row:1,col:1},{row:1,col:3},"Rhea").length,2);
 assert.equal(g.links.filter(x=>x.moon==="Titan").length,2);
 assert.equal(g.links.filter(x=>x.moon==="Rhea").length,2);
});
test("same-moon link transport succeeds and records the good's moon",()=>{
 const b={rows:1,columns:3,terrain:[["plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:b,Rhea:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1}},{moon:"Titan",row:1,col:3,level:1,goods:{}}]},{name:"B",score:0,upgrades:[],cities:[]}],links:[],log:[]};
 buildSegment(g,0,{row:1,col:1},{row:1,col:2});buildSegment(g,0,{row:1,col:2},{row:1,col:3});
 const moved=transport(g,0,{row:1,col:1},{row:1,col:3},"food");
 assert.equal(moved.path.length,2);assert.equal(g.players[0].cities[1].goods.food,1);assert.equal(g.goodLots[0].moon,"Titan");
});

test("destroying a link chain only removes segments on the target moon",()=>{
 const g={moon:"Titan",board:{rows:1,columns:3,terrain:[["plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}},players:[{name:"Attacker",score:0,upgrades:[],cities:[]},{name:"Builder",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{}},{moon:"Titan",row:1,col:3,goods:{}},{moon:"Rhea",row:1,col:1,goods:{}},{moon:"Rhea",row:1,col:3,goods:{}}]}],links:[{owner:1,moon:"Titan",a:{row:1,col:1},b:{row:1,col:2}},{owner:1,moon:"Titan",a:{row:1,col:2},b:{row:1,col:3}},{owner:1,moon:"Rhea",a:{row:1,col:1},b:{row:1,col:2}},{owner:1,moon:"Rhea",a:{row:1,col:2},b:{row:1,col:3}}],log:[]};
 destroySegment(g,0,0);
 assert.equal(g.links.filter(x=>x.moon==="Titan").length,1);
 assert.equal(g.links.filter(x=>x.moon==="Rhea").length,2);
});

test("direct and river transport keep good lots on their source moon",()=>{
 const b={rows:1,columns:2,terrain:[["plains","plains"]],barriers:{horizontal_edges:[{type:"river",between:["r1c1","r1c2"]}],vertical_edges:[]}};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:b,Rhea:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{food:1}},{moon:"Titan",row:1,col:2,level:1,goods:{}},{moon:"Rhea",row:1,col:1,level:1,goods:{food:1}},{moon:"Rhea",row:1,col:2,level:1,goods:{}}]},{name:"B",score:0,upgrades:[],cities:[]}],links:[],log:[]};
 transportViaRiver(g,0,{row:1,col:1},{row:1,col:2},"food",{moon:"Titan",resolutionKey:"river-test"});
 assert.equal(g.players[0].cities[1].goods.food,1);
 assert.equal(g.players[0].cities[3].goods.food||0,0);
 transportDirect(g,0,{row:1,col:1},{row:1,col:2},"food",{moon:"Rhea",resolutionKey:"direct-test"});
 assert.equal(g.players[0].cities[3].goods.food,1);
 assert.equal(g.goodLots.filter(x=>x.moon==="Titan").length,1);
 assert.equal(g.goodLots.filter(x=>x.moon==="Rhea").length,1);
});
test("red-card city targeting distinguishes identical coordinates on different moons",()=>{
 const g={moon:"Titan",board:{terrain:[["plains"]]},boards:{Titan:{terrain:[["plains"]]},Rhea:{terrain:[["wasteland"]]}},players:[{name:"Attacker",score:0,upgrades:[],cities:[]},{name:"Target",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:2,goods:{food:2}},{moon:"Rhea",row:1,col:1,level:3,goods:{food:2}}]}],links:[],log:[]};
 downgradeCity(g,0,1,{row:1,col:1},"Rhea");
 assert.equal(g.players[1].cities[0].level,2);
 assert.equal(g.players[1].cities[1].level,2);
 raidGoods(g,0,1,{row:1,col:1},"food","Titan");
 assert.equal(g.players[1].cities[0].goods.food,1);
 assert.equal(g.players[1].cities[1].goods.food,2);
});


test("multi-moon all-city production uses each selected moon's own terrain and features",()=>{
 const titan={rows:1,columns:2,terrain:[["plains","basin"]],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"river"}],vertical_edges:[]}};
 const rhea={rows:1,columns:2,terrain:[["ice_fields","highlands"]],barriers:{horizontal_edges:[{between:["r1c1","r1c2"],type:"mountain"}],vertical_edges:[]}};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:titan,Rhea:rhea},board:titan,round:1,players:[{name:"P",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{}},{moon:"Rhea",row:1,col:1,level:1,goods:{}},{moon:"Rhea",row:1,col:2,level:1,goods:{}}]}],log:[]};
 for(const moon of g.moons){g.moon=moon;g.board=g.boards[moon];produceCardEffect(g,0,null,{allCities:true});}
 assert.equal(g.players[0].cities[0].goods.food,2);
 assert.equal(g.players[0].cities[0].goods.water,1);
 assert.equal(g.players[0].cities[1].goods.water,2);
 assert.equal(g.players[0].cities[2].goods.metal,3);
 assert.equal(g.moon,"Rhea");
});

test("moon-wide manufacturing restores the previous board and moon even after an error",()=>{
 const titan={rows:1,columns:1,terrain:[["plains"]]},rhea={rows:1,columns:1,terrain:[["ice_fields"]]};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:titan,Rhea:rhea},board:titan,round:1,players:[{name:"P",upgrades:[],cities:[{moon:"Rhea",row:1,col:1,goods:{}}]}],log:[]};
 assert.throws(()=>manufactureOnMoon(g,0,"Rhea",{recipes:["invalid"]}),/Choose industrial or hightech/);
 assert.equal(g.moon,"Titan");
 assert.equal(g.board,titan);
});


test("city lookup and ordinary production remain isolated when moons share coordinates",()=>{
 const titan={rows:1,columns:1,terrain:[["plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const rhea={rows:1,columns:1,terrain:[["ice_fields"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:titan,Rhea:rhea},board:titan,round:1,players:[{name:"P",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,level:1,goods:{}},{moon:"Rhea",row:1,col:1,level:1,goods:{}}]}],log:[]};
 assert.equal(cityAt(g,1,1,"Titan").city.moon,"Titan");
 assert.equal(cityAt(g,1,1,"Rhea").city.moon,"Rhea");
 produce(g,0,{row:1,col:1});
 assert.equal(g.players[0].cities[0].goods.food,2);
 assert.equal(g.players[0].cities[1].goods.water||0,0);
 g.moon="Rhea";g.board=rhea;
 produce(g,0,{row:1,col:1});
 assert.equal(g.players[0].cities[1].goods.water,2);
 assert.equal(g.players[0].cities[0].goods.food,2);
});

test("Enceladus geothermal manufacturing bonus applies only to Enceladus cities and restores the selected moon",()=>{
 const titan={rows:1,columns:1,terrain:[["plains"]],special_spaces:[]};
 const enceladus={rows:1,columns:1,terrain:[["plains"]],special_spaces:[{feature:"geothermal_zone",cells:[[1,1]]}]};
 const g={moon:"Titan",board:titan,moons:["Titan","Enceladus"],boards:{Titan:titan,Enceladus:enceladus},round:2,players:[{name:"P",upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{metal:1,hydrocarbons:1}},{moon:"Enceladus",row:1,col:1,goods:{metal:1,hydrocarbons:1}}]}],log:[]};
 const result=manufactureOnMoon(g,0,"Enceladus",{recipes:["industrial"],maxTimes:1});
 assert.equal(result.length,1);
 assert.equal(g.players[0].cities[1].goods.industrial,2);
 assert.equal(g.players[0].cities[0].goods.industrial||0,0);
 assert.equal(g.moon,"Titan");
 assert.equal(g.board,titan);
});

test("moon-scoped manufacturing restores the prior board and moon when its operation throws",()=>{
 const titan={rows:1,columns:1,terrain:[["plains"]],special_spaces:[]};
 const enceladus={rows:1,columns:1,terrain:[["plains"]],special_spaces:[{feature:"geothermal_zone",cells:[[1,1]]}]};
 const g={moon:"Titan",board:titan,moons:["Titan","Enceladus"],boards:{Titan:titan,Enceladus:enceladus},round:2,players:[{name:"P",upgrades:[],cities:[{moon:"Enceladus",row:1,col:1,goods:{metal:1,hydrocarbons:1}}]}],log:[]};
 assert.throws(()=>manufactureOnMoon(g,0,"Enceladus",{recipes:["invalid"]}),/Choose industrial or hightech/);
 assert.equal(g.moon,"Titan");
 assert.equal(g.board,titan);
});

test("Salvage Bots awards metal using each city's own moon terrain",()=>{
 const titan={rows:1,columns:2,terrain:[["wasteland","plains"]]};
 const rhea={rows:1,columns:2,terrain:[["plains","wasteland"]]};
 const g={moon:"Titan",board:titan,moons:["Titan","Rhea"],boards:{Titan:titan,Rhea:rhea},players:[{name:"P",score:0,upgrades:["Salvage Bots"],cities:[{moon:"Titan",row:1,col:1,goods:{}},{moon:"Titan",row:1,col:2,goods:{}},{moon:"Rhea",row:1,col:1,goods:{}},{moon:"Rhea",row:1,col:2,goods:{}}]}],log:[]};
 awardRedCardPoints(g,0,2);
 assert.equal(g.players[0].cities[0].goods.metal,1);
 assert.equal(g.players[0].cities[1].goods.metal||0,0);
 assert.equal(g.players[0].cities[2].goods.metal||0,0);
 assert.equal(g.players[0].cities[3].goods.metal,1);
 assert.equal(g.players[0].score,2);
});

test("city token limits remain player-wide across all selected moons",()=>{
 const g={moon:"Iapetus",players:[{name:"P",score:0,cities:[{moon:"Titan",row:1,col:1,level:3,goods:{}},{moon:"Rhea",row:1,col:1,level:3,goods:{}},{moon:"Iapetus",row:1,col:1,level:2,goods:{food:1,water:1,metal:1}}]}],log:[]};
 assert.throws(()=>grow(g,0,{row:1,col:1},["food","water","metal"]),/No physical city token/);
 assert.equal(g.players[0].cities[2].level,2);
 assert.equal(g.players[0].cities[2].goods.food,1);
});

test("AI resolves resource-producing and transport actions before growth",()=>{assert.deepEqual(orderAIActions(["Grow","Build","Manufacture","Produce","Transport"]),["Produce","Transport","Grow","Manufacture","Build"])});
test("AI prioritizes the city with the largest point gain when growing",()=>{assert.equal(growthPriority(5),13);assert.equal(growthPriority(4),8);assert.equal(growthPriority(2),3);assert.equal(growthPriority(1),2);assert.equal(growthPriority(6),0)});

test("card effects resolve in the exact order printed on the card",()=>{const effects=[["Growth","grow"],["Transport","move"],["Manufacture","make"],["Produce","produce"],["Special","special"]];assert.deepEqual(orderAICardEffects(effects),effects)});


test("card integration preserves printed effect order rather than reordering for convenience",()=>{
 const b={rows:1,columns:2,terrain:[["highlands","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",round:4,board:b,players:[{name:"AI",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{metal:1,hydrocarbons:1,industrial:1}},{row:1,col:2,level:1,goods:{}}]}],links:[],log:[]};
 const [produceType,transportType,growthType,manufactureType]=orderAICardEffects([["Growth","grow"],["Transport","move"],["Manufacture","make"],["Produce","produce"]]).map(x=>x[0]);
 assert.deepEqual([produceType,transportType,growthType,manufactureType],["Growth","Transport","Manufacture","Produce"]);
 // Resolve in printed order: Growth is attempted before the later effects create its ingredients.
 assert.throws(()=>grow(g,0,{row:1,col:2},["food","industrial"]),/goods|resource|upgrade/i);
 transportDirect(g,0,{row:1,col:1},{row:1,col:2},"industrial",{resolutionKey:"combo-card"});
 manufacture(g,0,{row:1,col:1},"industrial");
 produce(g,0,{row:1,col:2});
 assert.equal(g.players[0].cities[1].level,1);
 assert.equal(g.players[0].cities[1].goods.food,2);
 assert.equal(g.players[0].cities[1].goods.industrial,1);
});

test("basic AI action ordering is executable against real engine state",()=>{
 const b={rows:1,columns:2,terrain:[["plains","wasteland"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",round:1,board:b,players:[{name:"AI",score:0,upgrades:[],cities:[{row:1,col:1,level:1,goods:{}},{row:1,col:2,level:1,goods:{metal:1,hydrocarbons:1,industrial:1}}]}],links:[],log:[]};
 for(const action of orderAIActions(["Grow","Transport","Manufacture","Produce"])){
  if(action==="Produce")produce(g,0,{row:1,col:1});
  if(action==="Manufacture")manufacture(g,0,{row:1,col:2},"industrial");
  if(action==="Transport")transportDirect(g,0,{row:1,col:2},{row:1,col:1},"industrial",{resolutionKey:"basic-actions"});
  if(action==="Grow")grow(g,0,{row:1,col:1},["food","industrial"]);
 }
 assert.equal(g.players[0].cities[0].level,2);
 assert.equal(g.players[0].cities[0].goods.food,1);
 assert.equal(g.players[0].cities[0].goods.industrial,0);
});

test("transport visit history resets between separate card resolutions",()=>{
 const b={rows:1,columns:3,terrain:[["wasteland","wasteland","wasteland"]],barriers:{horizontal_edges:[],vertical_edges:[]}};
 const g={moon:"Titan",round:2,board:b,players:[{name:"AI",score:0,upgrades:[],cities:[{row:1,col:1,goods:{food:1}},{row:1,col:2,goods:{}},{row:1,col:3,goods:{}}]}],links:[],log:[]};
 transportDirect(g,0,{row:1,col:1},{row:1,col:2},"food",{resolutionKey:"card-one"});
 transportDirect(g,0,{row:1,col:2},{row:1,col:3},"food",{resolutionKey:"card-one"});
 transportDirect(g,0,{row:1,col:3},{row:1,col:1},"food",{resolutionKey:"card-two"});
 assert.equal(g.players[0].cities[0].goods.food,1);
 assert.equal(g.players[0].cities[1].goods.food,0);
 assert.equal(g.players[0].cities[2].goods.food,0);
});

test("an impossible card effect does not prevent later legal effects from resolving",()=>{
 const g=game(),c=city(g,1,1,1,{food:1,water:1});
 const effects=[()=>manufacture(g,0,{row:1,col:1},"industrial"),()=>grow(g,0,{row:1,col:1},["food","water"])];
 const outcomes=[];
 for(const effect of effects){try{effect();outcomes.push("resolved")}catch{outcomes.push("skipped")}}
 assert.deepEqual(outcomes,["skipped","resolved"]);
 assert.equal(c.level,2);
 assert.equal(c.goods.food,0);
 assert.equal(c.goods.water,0);
});

test("manufacturing can feed growth without consuming the distinct goods reserved for that growth",()=>{
 const g=game(),c=city(g,1,1,1,{metal:1,hydrocarbons:1,food:1,water:1});
 manufacture(g,0,{row:1,col:1},"industrial");
 assert.equal(c.goods.food,1);
 assert.equal(c.goods.water,1);
 assert.equal(c.goods.industrial,1);
 grow(g,0,{row:1,col:1},["food","industrial"]);
 assert.equal(c.level,2);
 assert.equal(c.goods.water,1);
 assert.equal(c.goods.metal,0);
 assert.equal(c.goods.hydrocarbons,0);
});


test("AI basic-action ordering is stable within equal-priority groups",()=>{
 const input=["Grow","Build","Research","Produce","Transport","Manufacture","Build","Produce"];
 assert.deepEqual(orderAIActions(input),["Produce","Produce","Transport","Grow","Manufacture","Build","Build","Research"]);
});

test("AI basic-action ordering leaves unknown actions last and stable",()=>{
 assert.deepEqual(orderAIActions(["Mystery A","Grow","Mystery B","Produce"]),["Produce","Grow","Mystery A","Mystery B"]);
});

test("AI card-effect ordering is stable within each effect type",()=>{
 const effects=[["Research","first"],["Produce","p1"],["Research","second"],["Growth","g1"],["Produce","p2"]];
 assert.deepEqual(orderAICardEffects(effects),effects);
});

test("AI ordering helpers do not mutate the original action or effect arrays",()=>{
 const actions=["Grow","Produce","Build"],effects=[["Research","r"],["Produce","p"]];
 const actionCopy=actions.slice(),effectCopy=effects.map(x=>x.slice());
 orderAIActions(actions);orderAICardEffects(effects);
 assert.deepEqual(actions,actionCopy);assert.deepEqual(effects,effectCopy);
});

test("growth priority matches the points awarded for the next city level",()=>{
 assert.deepEqual([0,1,2,3,4,5,6].map(growthPriority),[1,2,3,5,8,13,0]);
});

test("Cargo Rocket transfers a good across moons and awards the source-city point once",()=>{
 const b={rows:1,columns:1,terrain:[["wasteland"]]};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:b,Rhea:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{food:1}}]},{name:"B",score:0,upgrades:[],cities:[{moon:"Rhea",row:1,col:1,goods:{}}]}],links:[],log:[]};
 transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:1},"food",{resolutionKey:"rocket-one"});
 assert.equal(g.players[0].cities[0].goods.food,0);
 assert.equal(g.players[1].cities[0].goods.food,1);
 assert.equal(g.players[0].score,1);
});

test("Cargo Rocket prevents the same good revisiting a moon-city in one card resolution",()=>{
 const b={rows:1,columns:1,terrain:[["wasteland"]]};
 const g={moon:"Titan",moons:["Titan","Rhea","Iapetus"],boards:{Titan:b,Rhea:b,Iapetus:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{food:1}},{moon:"Iapetus",row:1,col:1,goods:{}}]},{name:"B",score:0,upgrades:[],cities:[{moon:"Rhea",row:1,col:1,goods:{}}]}],links:[],log:[]};
 transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:1},"food",{resolutionKey:"rocket-loop"});
 assert.throws(()=>transportAcrossMoons(g,0,"Rhea",{row:1,col:1},"Titan",{row:1,col:1},"food",{resolutionKey:"rocket-loop"}),/No eligible good/);
});

test("Cargo Rocket visit history resets for a later card resolution",()=>{
 const b={rows:1,columns:1,terrain:[["wasteland"]]};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:b,Rhea:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{food:1}}]},{name:"B",score:0,upgrades:[],cities:[{moon:"Rhea",row:1,col:1,goods:{}}]}],links:[],log:[]};
 transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:1},"food",{resolutionKey:"rocket-card-a"});
 transportAcrossMoons(g,1,"Rhea",{row:1,col:1},"Titan",{row:1,col:1},"food",{resolutionKey:"rocket-card-b"});
 assert.equal(g.players[0].cities[0].goods.food,1);
 assert.equal(g.players[1].cities[0].goods.food||0,0);
});

test("Cargo Rocket scoring is not repeated when the same good moves again in one card",()=>{
 const b={rows:1,columns:1,terrain:[["wasteland"]]};
 const g={moon:"Titan",moons:["Titan","Rhea","Iapetus"],boards:{Titan:b,Rhea:b,Iapetus:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{food:1}},{moon:"Iapetus",row:1,col:1,goods:{}}]},{name:"B",score:0,upgrades:[],cities:[{moon:"Rhea",row:1,col:1,goods:{}}]}],links:[],log:[]};
 transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:1},"food",{resolutionKey:"rocket-chain"});
 transportAcrossMoons(g,1,"Rhea",{row:1,col:1},"Iapetus",{row:1,col:1},"food",{resolutionKey:"rocket-chain"});
 assert.equal(g.players[0].score,1);
 assert.equal(g.players[1].cities[0].goods.food||0,0);
 assert.equal(g.players[0].cities[1].goods.food,1);
});

test("Cargo Rocket changes good ownership when it arrives in an opponent city",()=>{
 const b={rows:1,columns:1,terrain:[["wasteland"]]};
 const g={moon:"Titan",moons:["Titan","Rhea"],boards:{Titan:b,Rhea:b},board:b,round:1,players:[{name:"A",score:0,upgrades:[],cities:[{moon:"Titan",row:1,col:1,goods:{metal:1}}]},{name:"B",score:0,upgrades:[],cities:[{moon:"Rhea",row:1,col:1,goods:{}}]}],links:[],log:[]};
 transportAcrossMoons(g,0,"Titan",{row:1,col:1},"Rhea",{row:1,col:1},"metal",{resolutionKey:"rocket-owner"});
 transportAcrossMoons(g,1,"Rhea",{row:1,col:1},"Titan",{row:1,col:1},"metal",{resolutionKey:"rocket-owner-next"});
 assert.equal(g.players[1].cities[0].goods.metal,0);
 assert.equal(g.players[0].cities[0].goods.metal,1);
});


test("extracted AI card resolver skips an impossible effect and resolves a later legal effect",()=>{
 const b={rows:2,columns:2,terrain:[["plains","plains"],["plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]},special_spaces:[]};
 const p={name:"AI",score:0,cities:[{row:1,col:1,level:1,goods:{},moon:"Titan"}],upgrades:[],hand:[],charge:{}};
 const g={moon:"Titan",board:b,boards:{Titan:b},moons:["Titan"],round:1,players:[p],links:[],log:[],decks:{White:[],Green:[],Blue:[],Yellow:[],Red:[]}};
 p.hand=[{name:"Resolver regression",effects:[["Manufacture","1 manufacture action"],["Produce","1 production action"]]}];
 const withMoon=(moon,fn)=>{const old=g.moon;g.moon=moon;g.board=g.boards[moon];try{return fn()}finally{g.moon=old;g.board=g.boards[old]}};
 const researchDraws=()=>[];
 const cardActionCount=()=>1;
 const ok=resolveAICard(g,0,0,{cardChargeData:{cards:[]},researchDraws,cardActionCount,withMoon,aiBuildAction:()=>false});
 assert.equal(ok,true);
 assert.equal(p.cities[0].goods.food,2);
 assert.equal(p.hand.length,0);
});


function aiResolverFixture({moons=["Titan"],players,deckCards={}}={}){
 const boards=Object.fromEntries(moons.map((moon)=>[moon,{rows:1,columns:4,terrain:[["plains","plains","plains","plains"]],barriers:{horizontal_edges:[],vertical_edges:[]},special_spaces:[]}]));
 const decks={White:[],Green:[],Blue:[],Yellow:[],Red:[]};
 for(const [color,cards] of Object.entries(deckCards))decks[color]=cards.slice();
 const g={moon:moons[0],moons,board:boards[moons[0]],boards,round:1,phase:"ready",players,links:[],log:[],decks,cardChargeData:{cards:[]}};
 const withMoon=(moon,fn)=>{const old=g.moon;g.moon=moon;g.board=g.boards[moon];try{return fn()}finally{g.moon=old;g.board=g.boards[old]}};
 const researchDraws=d=>{const out=[];for(const part of d.toLowerCase().split(",")){const m=part.trim().match(/^(?:(\d+)\s*)?(white|green|blue|yellow|red|any)$/);if(m)for(let i=0;i<Number(m[1]||1);i++)out.push(m[2])}return out};
 const cardActionCount=(type,d)=>Number(d.match(/(\d+)\s+(?:build|transport|growth|manufacture|produce) actions?/i)?.[1]||1);
 const run=(pi=0,index=0)=>resolveAICard(g,pi,index,{cardChargeData:g.cardChargeData,researchDraws,cardActionCount,withMoon,aiBuildAction:()=>false});
 return {g,run};
}
function aiPlayer(cities=[],hand=[]){return{name:"AI",score:0,cities,hand,upgrades:[],charge:{Produce:0,Manufacture:0,Build:0,Transport:0,Grow:0,Research:0},completedActions:[],completedCards:[],resolvedActions:[]}}
test("AI River Mapping Drone Growth builds a new city adjacent to a river",()=>{const p=aiPlayer([],[{name:"River Mapping Drone",effects:[["Growth","Perform 1 Grow action. The new city must be adjacent to a river."]]}]);const{g,run}=aiResolverFixture({players:[p]});const b=g.boards.Titan;b.barriers.horizontal_edges=[{between:["r1c1","r1c2"],type:"river"}];run();assert.equal(p.cities.length,1);assert.ok(["1,1","1,2"].includes(p.cities[0].row+","+p.cities[0].col));assert.equal(p.score,1)});
test("AI Geological Survey Rover Growth builds a new city adjacent to a mountain",()=>{const p=aiPlayer([],[{name:"Geological Survey Rover",effects:[["Growth","Perform 1 Grow action. The new city must be adjacent to a mountain."]]}]);const{g,run}=aiResolverFixture({players:[p]});const b=g.boards.Titan;b.barriers.vertical_edges=[{between:["r1c2","r1c3"],type:"mountain"}];run();assert.equal(p.cities.length,1);assert.ok(["1,2","1,3"].includes(p.cities[0].row+","+p.cities[0].col));assert.equal(p.score,1)});


function transportChoiceFixture(){const ai=aiPlayer([{moon:"Titan",row:1,col:3,level:1,goods:{food:1}},{moon:"Titan",row:1,col:4,level:1,goods:{}}]);const opponent={...aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{water:1}}]),name:"Opponent"};const{g}=aiResolverFixture({players:[ai,opponent]});g.boards.Titan.rows=1;g.boards.Titan.columns=4;g.boards.Titan.terrain=[["plains","plains","plains","plains"]];g.board=g.boards.Titan;g.links=[{owner:1,moon:"Titan",a:{row:1,col:1},b:{row:1,col:2}},{owner:1,moon:"Titan",a:{row:1,col:2},b:{row:1,col:3}},{owner:0,moon:"Titan",a:{row:1,col:3},b:{row:1,col:4}}];return g}
test("AI basic Grow prioritizes the city with the largest point gain",()=>{const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{food:1,water:1}},{moon:"Titan",row:1,col:2,level:2,goods:{food:1,water:1,metal:1}}]);const g=aiResolverFixture({players:[p]}).g;resolveAIBasicActions(g,0,["Grow"],{withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:()=>{}});assert.equal(p.cities[0].level,1);assert.equal(p.cities[1].level,3);assert.equal(p.score,3)});
test("AI basic transport chooses a route that scores for the AI instead of the opponent",()=>{const g=transportChoiceFixture();resolveAIBasicActions(g,0,["Transport"],{withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:()=>{}});assert.equal(g.players[0].cities[0].goods.food,0);assert.equal(g.players[0].cities[1].goods.food,1);assert.equal(g.players[0].score,1);assert.equal(g.players[1].cities[0].goods.water,1);assert.equal(g.players[1].score,0)});
test("AI card transport chooses a route that scores for the AI instead of the opponent",()=>{const g=transportChoiceFixture();g.players[0].hand=[{name:"Test Transport",effects:[["Transport","1 transport action"]],chargeSteps:[]}];const{run}=(()=>{const withMoon=(moon,fn)=>fn(),researchDraws=()=>[],cardActionCount=()=>1;return{run:()=>resolveAICard(g,0,0,{cardChargeData:{cards:[]},researchDraws,cardActionCount,withMoon,aiBuildAction:()=>false})}})();run();assert.equal(g.players[0].cities[0].goods.food,0);assert.equal(g.players[0].cities[1].goods.food,1);assert.equal(g.players[0].score,1);assert.equal(g.players[1].cities[0].goods.water,1);assert.equal(g.players[1].score,0)});

test("AI basic action resolver uses engine effects in dependency order",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{metal:1,hydrocarbons:1}}],[]);const g=aiResolverFixture({players:[p]}).g;const completed=[];
 const result=resolveAIBasicActions(g,0,["Grow","Manufacture","Produce"],{withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:(player,action)=>{player.resolvedActions.push(action);completed.push(action)}});
 assert.deepEqual(result.resolved,["Produce","Grow","Manufacture"]);assert.deepEqual(completed,["Produce","Grow","Manufacture"]);assert.equal(p.cities[0].level,2);assert.equal(p.score,2);assert.equal(p.cities[0].goods.industrial||0,0);
});

test("AI basic action resolver skips impossible actions but continues later actions",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}}],[]);const g=aiResolverFixture({players:[p]}).g;const completed=[];
 resolveAIBasicActions(g,0,["Manufacture","Produce","Grow"],{withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:(player,action)=>{player.resolvedActions.push(action);completed.push(action)}});
 assert.deepEqual(completed,["Produce","Grow","Manufacture"]);assert.equal(p.cities[0].goods.food,2);assert.equal(p.cities[0].level,1);assert.ok(g.log.some(x=>x.includes("could not manufacture")));
});

test("AI resolver preserves upgrade goods rather than manufacturing after production",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{metal:1,hydrocarbons:1}}],[{name:"Production then factory",color:"White",effects:[["Manufacture","1 manufacture action"],["Produce","1 production action"]]}]);
 const {g,run}=aiResolverFixture({players:[p]});run();
 assert.equal(p.cities[0].goods.food,2);assert.equal(p.cities[0].goods.industrial||0,0);
});

test("AI card resolver executes Growth before Transport and Manufacture when printed first",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{metal:1,hydrocarbons:1,food:1}},{moon:"Titan",row:1,col:2,level:1,goods:{water:1}}],[{name:"Cargo Copters",color:"White",effects:[["Growth","1 growth action"],["Transport","Transport up to 3 goods from any 1 city to any other 1 city on the same moon; ignore links."],["Manufacture","1 manufacture action"]]}]);
 const {g,run}=aiResolverFixture({players:[p]});run();
 assert.equal(p.cities[1].level,1);
 assert.ok(g.log.some(entry=>entry.includes("Cargo Copters")));
});

test("AI red-card raids prioritize the largest legal resource haul",()=>{
 const attacker=aiPlayer([],[{name:"Hover Tanks",color:"Red",effects:[["Special","Remove half of all water, rounded down, from an ice-field city; score 1 point per water removed"]]}]);
 const opponent=aiPlayer([
  {moon:"Titan",row:1,col:1,level:6,goods:{water:2}},
  {moon:"Titan",row:1,col:2,level:1,goods:{water:8}}
 ],[]);
 const {g,run}=aiResolverFixture({players:[attacker,opponent]});
 g.boards.Titan.terrain=[["ice_fields","ice_fields","ice_fields","ice_fields"]];
 run();
 assert.equal(opponent.cities[0].goods.water,2,"the smaller raid should be left untouched");
 assert.equal(opponent.cities[1].goods.water,4,"AI should raid the city with the larger removable amount");
 assert.equal(attacker.score,4);
});
 
test("AI Bomber Squadron ignores basic actions an opponent already resolved",()=>{
 const bomber=aiPlayer([],[{name:"Bomber Squadron",color:"Red",effects:[["Special","All other players decrease the charge by 1 on any of their action cards or basic actions"]]}]);
 const opponent=aiPlayer([],[{name:"Unresolved card",color:"Blue",chargeSteps:["Population","Ideas"]}]);
 opponent.charge.Build=5;opponent.charge.Grow=5;opponent.resolvedActions=["Build"];
 const {g,run}=aiResolverFixture({players:[bomber,opponent]});
 g.cardChargeData={cards:[["Bomber Squadron",5,"I",[]],["Unresolved card",3,"P,I,L",[]]]};
 run();
 assert.equal(opponent.charge.Build,5,"resolved Build charge must remain unchanged");
 assert.equal(opponent.charge.Grow,4,"the pending Grow action should be targeted");
 assert.equal(opponent.hand[0].chargeSteps.length,2,"a lower-charge card should not be targeted over the pending 5-cube action");
});
 
test("AI resolver charge boost marks a newly completed basic action ready",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}}],[{name:"Mobile Science Laboratory",color:"White",effects:[["Special","Increase charge by 1 on any of your action cards or basic actions; this can trigger that action to be fully charged and performed"]]}]);
 p.charge.Grow=5;
 const {g,run}=aiResolverFixture({players:[p],deckCards:{White:[{name:"Drawn card",color:"White",effects:[]}]}});g.cardChargeData={cards:[["Mobile Science Laboratory",5,"I",[]]]};run();
 assert.equal(p.charge.Grow,6);assert.ok(p.completedActions.includes("Grow"));
});

test("AI card charge boost leaves a newly completed Grow action ready for resolution",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{food:1,water:1}}],[{name:"Mobile Science Laboratory",color:"White",effects:[["Special","Increase charge by 1 on any of your action cards or basic actions; this can trigger that action to be fully charged and performed"]]}]);
 p.charge.Grow=5;
 const {g,run}=aiResolverFixture({players:[p]});
 g.cardChargeData={cards:[["Mobile Science Laboratory",5,"I",[]]]};
 assert.equal(run(),true);
 assert.ok(p.completedActions.includes("Grow"));
 assert.ok(!p.resolvedActions.includes("Grow"));
 grow(g,0,{row:1,col:1},["food","water"]);
 p.resolvedActions.push("Grow");
 assert.equal(p.cities[0].level,2);
 assert.equal(p.score,2);
 assert.ok(p.resolvedActions.includes("Grow"));
});

test("AI card queue rechecks actions after a card charge boost",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{food:1,water:1}}],[{name:"Mobile Science Laboratory",color:"White",effects:[["Special","Increase charge by 1 on any of your action cards or basic actions; this can trigger that action to be fully charged and performed"]]}]);
 p.charge.Grow=5;const {g}=aiResolverFixture({players:[p]});g.cardChargeData={cards:[["Mobile Science Laboratory",5,"I",[]]]};p.completedCards=[0];
 const result=resolveAICardQueue(g,0,p.completedCards,{cardChargeData:g.cardChargeData,researchDraws:()=>[],cardActionCount:()=>1,withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.deepEqual(result.blocked,[]);assert.deepEqual(result.pendingActions,["Grow"]);assert.equal(p.charge.Grow,6);assert.equal(p.hand.length,0);
});

test("AI turn orchestration resolves a card-triggered action after card effects",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{food:1,water:1}}],[{name:"Mobile Science Laboratory",color:"White",effects:[["Special","Increase charge by 1 on any of your action cards or basic actions; this can trigger that action to be fully charged and performed"]]}]);p.charge.Grow=5;p.completedCards=[0];
 const {g}=aiResolverFixture({players:[p]});g.cardChargeData={cards:[["Mobile Science Laboratory",5,"I",[]]]};
 const deps={withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:(player,action)=>player.resolvedActions.push(action)};
 resolveAIBasicActions(g,0,[],deps);
 const cards=resolveAICardQueue(g,0,p.completedCards,{...deps,cardChargeData:g.cardChargeData,researchDraws:()=>[],cardActionCount:()=>1});p.completedCards=cards.blocked.slice();
 assert.deepEqual(cards.pendingActions,["Grow"]);assert.equal(p.hand.length,0);
 const afterCard=resolveAIBasicActions(g,0,cards.pendingActions,deps);
 assert.deepEqual(afterCard.resolved,["Grow"]);assert.equal(p.cities[0].level,2);assert.equal(p.score,2);
});

test("AI card queue resolves multiple cards in descending hand-index order",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}}],[{name:"First",color:"White",effects:[["Produce","1 production action"]]},{name:"Second",color:"White",effects:[["Produce","1 production action"]]}]);p.completedCards=[0,1];
 const {g}=aiResolverFixture({players:[p]});const result=resolveAICardQueue(g,0,p.completedCards,{cardChargeData:g.cardChargeData,researchDraws:()=>[],cardActionCount:()=>1,withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.deepEqual(result.blocked,[]);assert.deepEqual(result.pendingActions,[]);assert.equal(p.hand.length,0);assert.equal(p.cities[0].goods.food,4);assert.equal(result.resolved.length,2);
});

test("AI hand limit is applied after activations and excludes fully charged cards",()=>{const p=aiPlayer([],Array.from({length:8},(_,i)=>({name:"Card "+i,color:"White",effects:[],chargeSteps:i<2?["P"]:[]})));p.hand[0].chargeSteps=["P","I"];p.hand[1].chargeSteps=["P","I"];p.completedCards=[0,1];const {g}=aiResolverFixture({players:[p]});g.cardChargeData={cards:Array.from({length:8},(_,i)=>["Card "+i,2,"PI",[]]),codes:{P:"Population",I:"Ideas"}};const n=resolveAIHandLimit(g,0,g.cardChargeData);assert.equal(n,2);assert.equal(p.hand.length,6);assert.equal(p.hand.filter(c=>c.chargeSteps.length<2).length,4);assert.ok(p.hand.some(c=>c.name==="Card 0"));assert.ok(p.hand.some(c=>c.name==="Card 1"));});

test("AI research discards preserve other fully charged cards for activation",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}}],[
  {name:"Research card",color:"White",effects:[["Research","1 any"]]},
  {name:"Fully charged card",color:"Green",effects:[["Produce","1 production action"]]},
  {name:"Uncharged A",color:"White",effects:[],chargeSteps:[]},
  {name:"Uncharged B",color:"White",effects:[],chargeSteps:[]}
 ]);
 p.completedCards=[0,1];
 const {g}=aiResolverFixture({players:[p],deckCards:{White:[{name:"New research card",color:"White",effects:[]}]}});
 const result=resolveAICard(g,0,0,{cardChargeData:g.cardChargeData,researchDraws:()=>["any"],cardActionCount:()=>1,withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.equal(result,true);
 assert.ok(p.hand.some(card=>card.name==="Fully charged card"));
 assert.equal(p.completedCards.length,1);
 assert.equal(p.completedCards[0],0);
 assert.equal(p.hand.length,4);
});

test("AI resolver Command Center scores cards discarded by its Research effect",()=>{
 const hand=[{name:"Command Center",color:"Red",effects:[["Special","Score 1 point for each card discarded from the Research action on this card"],["Research","4 any"]]},...Array.from({length:3},(_,i)=>({name:"Weak "+i,color:"White",effects:[],chargeSteps:[]}))];
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}}],hand);
 const draws=Array.from({length:4},(_,i)=>({name:"Draw "+i,color:"White",effects:[]}));
 const {g,run}=aiResolverFixture({players:[p],deckCards:{White:draws}});run();
 assert.equal(p.score,0);assert.equal(p.hand.length,7);
 resolveAIHandLimit(g,0,g.cardChargeData);
 assert.equal(p.score,3);assert.equal(p.hand.length,4);
});

test("AI hand-limit cleanup does not award Command Center points for unrelated discards",()=>{
 const p=aiPlayer([],Array.from({length:5},(_,i)=>({name:"Unrelated "+i,color:"White",effects:[],chargeSteps:[]})));
 const {g}=aiResolverFixture({players:[p]});
 assert.equal(resolveAIHandLimit(g,0,{cards:p.hand.map(card=>[card.name,2,"PI",[]])}),1);
 assert.equal(p.hand.length,4);
 assert.equal(p.score,0);
});

test("AI hand-limit cleanup keeps fully charged Command Center research cards exempt",()=>{
 const marked={name:"Research draw",color:"White",effects:[],chargeSteps:["P","I"],militaryPlanningResearch:true};
 const p=aiPlayer([],[marked,...Array.from({length:5},(_,i)=>({name:"Unrelated "+i,color:"White",effects:[],chargeSteps:[]}))]);
 const {g}=aiResolverFixture({players:[p]});
 const definitions=[["Research draw",2,"PI",[]],...p.hand.slice(1).map(card=>[card.name,2,"PI",[]])];
 assert.equal(resolveAIHandLimit(g,0,{cards:definitions}),1);
 assert.ok(p.hand.includes(marked));
 assert.equal(p.score,0);
 assert.equal(p.hand.filter(card=>card.name!=="Research draw").length,4);
});

test("AI hand-limit cleanup changes only the player whose turn has ended",()=>{
 const first=aiPlayer([],Array.from({length:5},(_,i)=>({name:"First "+i,color:"White",effects:[],chargeSteps:[]})));
 const second=aiPlayer([],Array.from({length:6},(_,i)=>({name:"Second "+i,color:"White",effects:[],chargeSteps:[]})));
 const {g}=aiResolverFixture({players:[first,second]});
 const definitions={cards:[...first.hand,...second.hand].map(card=>[card.name,2,"PI",[]])};
 assert.equal(resolveAIHandLimit(g,0,definitions),1);
 assert.equal(first.hand.length,4);
 assert.equal(second.hand.length,6);
});

test("AI basic Manufacture uses Factory Automation System when one ingredient is missing",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{metal:1,hydrocarbons:0}}],[]);
 p.upgrades.push("Factory Automation System");
 const {g}=aiResolverFixture({players:[p]});
 const completed=[];
 resolveAIBasicActions(g,0,["Manufacture"],{withMoon:(moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:(player,action)=>completed.push(action)});
 assert.deepEqual(completed,["Manufacture"]);
 assert.equal(p.cities[0].goods.metal,0);
 assert.equal(p.cities[0].goods.industrial,1);
 assert.equal(p.upgradeUseState.ManufacturingOptimizer,g.round);
});

test("AI specialized card manufacturing uses Factory Automation System when one ingredient is missing",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:2,goods:{industrial:1,hydrocarbons:0}}],[
  {name:"High-Tech Fabrication Machine",color:"White",effects:[["Manufacture","Choose 1 city; perform manufacture action 1 time there, creating a number of hightech goods equal to the city level. This can only create hightech goods."]]}
 ]);
 p.upgrades.push("Factory Automation System");
 const {g,run}=aiResolverFixture({players:[p]});
 assert.equal(run(),true);
 assert.equal(p.cities[0].goods.industrial,0);
 assert.equal(p.cities[0].goods.hightech,2);
 assert.equal(p.upgradeUseState.ManufacturingOptimizer,g.round);
});

test("AI Carpet Bombing selects a normal segment instead of a bridge or tunnel",()=>{
 const p=aiPlayer([], [{name:"Carpet Bombing",color:"Red",effects:[["Special","Destroy 1 segment; it cannot be a bridge or tunnel. Score 1 point for each remaining segment in the link"]]}]);
 const opponent=aiPlayer([{moon:"Titan",row:1,col:4,level:1,goods:{}}],[]);
 const {g,run}=aiResolverFixture({players:[p,opponent]});
 g.links=[
  {owner:1,moon:"Titan",a:{row:1,col:1},b:{row:1,col:2},bridge:true},
  {owner:1,moon:"Titan",a:{row:1,col:2},b:{row:1,col:3}}
 ];
 assert.equal(run(),true);
 assert.equal(g.links.length,1);
 assert.equal(g.links[0].bridge,true);
 assert.equal(g.players[0].score,1);
});

test("AI Carpet Bombing prioritizes the segment that yields the most link points",()=>{
 const p=aiPlayer([],[{name:"Carpet Bombing",color:"Red",effects:[["Special","Destroy 1 segment; it cannot be a bridge or tunnel. Score 1 point for each remaining segment in the link"]]}]);
 const opponent=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}},{moon:"Titan",row:1,col:4,level:1,goods:{}},{moon:"Titan",row:2,col:1,level:1,goods:{}}],[]);
 const {g,run}=aiResolverFixture({players:[p,opponent]});
 g.boards.Titan.rows=2;g.boards.Titan.terrain=[["plains","plains","plains","plains"],["plains","plains","plains","plains"]];
 g.links=[
  {owner:1,moon:"Titan",a:{row:2,col:1},b:{row:2,col:2}},
  {owner:1,moon:"Titan",a:{row:1,col:1},b:{row:1,col:2}},
  {owner:1,moon:"Titan",a:{row:1,col:2},b:{row:1,col:3}},
  {owner:1,moon:"Titan",a:{row:1,col:3},b:{row:1,col:4}}
 ];
 assert.equal(run(),true);
 assert.equal(g.links.length,3);
 assert.equal(g.links.some(x=>x.a.row===2&&x.a.col===1),true,"the zero-point segment should remain");
 assert.equal(g.players[0].score,2,"destroying one segment from the three-segment link should score two points");
});

test("AI resolver Cargo Copters moves multiple goods through its real card effect",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{food:1,water:1,metal:1}},{moon:"Titan",row:1,col:2,level:1,goods:{}}],[{name:"Cargo Copters",color:"White",effects:[["Transport","Transport up to 3 goods from any 1 city to any other 1 city on the same moon; ignore links."]]}]);
 const {g,run}=aiResolverFixture({players:[p]});run();
 assert.deepEqual(p.cities[1].goods,{food:1,water:1,metal:1});
});

test("AI resolver Cargo Rocket moves multiple goods between moons through its real card effect",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{food:1,metal:1}},{moon:"Rhea",row:1,col:2,level:1,goods:{}}],[{name:"Cargo Rocket",color:"White",effects:[["Transport","Transport up to 2 goods from any 1 city to any other 1 city on a different moon; ignore links."]]}]);
 const {g,run}=aiResolverFixture({moons:["Titan","Rhea"],players:[p]});run();
 assert.deepEqual(p.cities[1].goods,{food:1,metal:1});
});

test("AI resolver handles multiple completed cards in descending hand-index order",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:1,goods:{}}],[
  {name:"First production",color:"White",effects:[["Produce","1 production action"]]},
  {name:"Second production",color:"Green",effects:[["Produce","1 production action"]]}
 ]);
 p.completedCards=[0,1];
 const {g,run}=aiResolverFixture({players:[p]});
 for(const index of [...p.completedCards].sort((a,b)=>b-a))assert.equal(run(0,index),true);
 assert.equal(p.hand.length,0);
 assert.equal(p.cities[0].goods.food,4);
 assert.deepEqual(p.completedCards,[]);
});


test("starting cities score no points and are marked as initial placements",()=>{const g={phase:"placement",moon:"Titan",board:{rows:3,columns:3,terrain:Array.from({length:3},()=>Array(3).fill("plains"))},players:[{name:"A",score:0,cities:[]},{name:"B",score:0,cities:[]}],placementIndex:0,firstPlayer:0,log:[]};placeCity(g,0,1,1);assert.equal(g.players[0].score,0);assert.equal(g.players[0].cities[0].startingCity,true);assert.match(g.log.at(-1),/no starting points/)});
test("starting cities cannot be orthogonally adjacent but diagonal placement is legal",()=>{const g={phase:"placement",moon:"Titan",board:{rows:3,columns:3,terrain:Array.from({length:3},()=>Array(3).fill("plains"))},players:[{name:"A",score:0,cities:[]},{name:"B",score:0,cities:[]}],placementIndex:0,firstPlayer:0,log:[]};placeCity(g,0,1,1);assert.throws(()=>placeCity(g,1,1,2),/cannot be on adjacent/);placeCity(g,1,2,2);assert.equal(g.players[1].cities.length,1)});
test("a board allows at most four starting cities",()=>{const g={phase:"placement",moon:"Titan",board:{rows:5,columns:5,terrain:Array.from({length:5},()=>Array(5).fill("plains"))},players:[{name:"A",score:0,cities:[{moon:"Titan",row:1,col:1,level:1,goods:{}}]},{name:"B",score:0,cities:[{moon:"Titan",row:1,col:3,level:1,goods:{}}]},{name:"C",score:0,cities:[{moon:"Titan",row:3,col:1,level:1,goods:{}}]},{name:"D",score:0,cities:[{moon:"Titan",row:3,col:3,level:1,goods:{}}]}],placementIndex:0,firstPlayer:0,log:[]};assert.throws(()=>placeCity(g,0,5,5),/at most four/)});
test("starting-city placement limits are scoped to the placement phase",()=>{const g={phase:"roll",moon:"Titan",board:{rows:2,columns:2,terrain:[["plains","plains"],["plains","plains"]]},players:[{name:"A",score:0,cities:[{moon:"Titan",row:1,col:1,level:1,goods:{},startingCity:true},{moon:"Titan",row:1,col:2,level:1,goods:{},startingCity:true},{moon:"Titan",row:2,col:1,level:1,goods:{},startingCity:true},{moon:"Titan",row:2,col:2,level:1,goods:{},startingCity:true}]}],log:[]};assert.throws(()=>placeCity(g,0,1,1),/Starting placement is complete/)});

test("Research Laboratory converts Population into Ideas while charging",()=>{
 const p={upgrades:["Research Laboratory"]};
 assert.deepEqual(chargeSymbols(p,"Population"),["Population","Ideas"]);
 const g={phase:"charge",players:[{...p,charge:{Produce:0,Manufacture:0,Build:0,Transport:0,Grow:0,Research:0},hand:[]}],rolled:[{die:"white",symbol:"Population"}],log:[]};
 assignSymbol(g,0,0,"Manufacture");
 assert.equal(g.players[0].charge.Manufacture,1);
});

test("weighted card charging applies own-color and white values, but off-color is always one",()=>{
 const data={cards:[{name:"Weighted",color:"Blue",charge:6,symbols:{Science:3,Ideas:2,Population:2}}]};
 const p={upgrades:[],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[{name:"Weighted",color:"Blue",chargeSteps:[],faceUp:false}]};
 const g={phase:"charge",players:[p],rolled:[{die:"blue",symbol:"Science"},{die:"white",symbol:"Ideas"},{die:"red",symbol:"Population"}],log:[]};
 assert.equal(assignCardSymbol(g,0,0,0,data),3);
 assert.equal(assignCardSymbol(g,0,1,0,data),5);
 assert.equal(assignCardSymbol(g,0,2,0,data),6);
 assert.deepEqual(p.hand[0].chargeSteps.map(x=>x.amount),[3,2,1]);
 assert.equal(p.hand[0].faceUp,true);
 g.cardChargeData=data;finishCharging(g);assert.deepEqual(p.completedCards,[0]);
});
test("unlisted card symbols cannot charge, while converted symbols retain their source die",()=>{
 const data={cards:[{name:"Blue Lab",color:"Blue",charge:4,symbols:{Science:2}}]};
 const p={upgrades:["Laboratory Technicians"],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[{name:"Blue Lab",color:"Blue",chargeSteps:[],faceUp:false}]};
 const g={phase:"charge",players:[p],rolled:[{die:"green",symbol:"Nature"},{die:"green",symbol:"Labor"}],log:[]};
 assert.throws(()=>assignCardSymbol(g,0,0,0,data),/cannot charge/);
 assert.equal(assignCardSymbol(g,0,1,0,data),1);
 assert.equal(p.hand[0].chargeSteps[0].symbol,"Science");
 assert.equal(p.hand[0].chargeSteps[0].die,"green");
});
test("every v2 card lists at least one symbol from its own-color die",()=>{
 const data=JSON.parse(readFileSync(new URL("./card-charge-data-v2.json",import.meta.url),"utf8"));
 assert.equal(data.cards.length,100);
 for(const card of data.cards)assert.ok(Object.keys(card.symbols).some(symbol=>DICE[card.color.toLowerCase()].includes(symbol)),card.name);
});

test("basic actions use the weighted values from v2 action definitions",()=>{
 const p={name:"P",upgrades:[],charge:Object.fromEntries(Object.keys(ACTIONS).map(k=>[k,0])),hand:[]};
 const g={phase:"charge",players:[p],rolled:[{die:"white",symbol:"Labor"}],cardChargeData:{actions:{Produce:{charge:6,symbols:{Population:1,Labor:2}}}},log:[]};
 assignSymbol(g,0,0,"Produce");assert.equal(p.charge.Produce,2);
});

test("a unique upgrade card leaves its deck while held and returns only when discarded",()=>{
 const upgrade={name:"Military Patrols",color:"Red",effects:[["Upgrade","Permanent upgrade"]]};
 const g={players:[{name:"A",upgrades:[],hand:[]},{name:"B",upgrades:[],hand:[]}],decks:{Red:[upgrade]},log:[]};
 const drawn=research(g,0,"Red");
 assert.equal(drawn.name,"Military Patrols");
 assert.equal(g.decks.Red.length,0);
 assert.throws(()=>research(g,1,"Red"),/deck is empty/);
 acquireUpgrade(g,0,"Military Patrols");
 assert.deepEqual(g.players[0].upgrades,["Military Patrols"]);
 assert.throws(()=>acquireUpgrade(g,1,"Military Patrols"),/physical card is not in this player's hand/);
 g.players[0].upgrades=g.players[0].upgrades.filter(name=>name!=="Military Patrols");
 assert.equal(discardCard(g,0,0).name,"Military Patrols");
 assert.deepEqual(g.players[0].upgrades,[]);
 assert.equal(g.decks.Red.length,1);
 const redrawn=research(g,1,"Red");
 assert.equal(redrawn.name,"Military Patrols");
 assert.deepEqual(g.players[0].upgrades,[]);
 assert.deepEqual(g.players[1].upgrades,[]);
 assert.equal(g.players[1].hand[0].name,"Military Patrols");
});

test("an upgrade card stays in hand after activation and only returns when replaced",()=>{
 const card={name:"Research Laboratory",color:"White",effects:[["Upgrade","Permanent upgrade"]],chargeSteps:[{symbol:"Ideas",amount:1}],faceUp:true};
 const p={name:"AI",upgrades:[],hand:[card]};
 const g={players:[p],decks:{White:[]},log:[]};
 const result=resolveAICard(g,0,0,{cardChargeData:{},researchDraws:()=>[],cardActionCount:()=>1,withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.equal(result,true);
 assert.deepEqual(p.upgrades,["Research Laboratory"]);
 assert.equal(p.hand[0],card);
 assert.equal(g.decks.White.length,0);
 assert.equal(card.chargeSteps.length,0);
});

test("AI Drone Swarm removes half the target food and awards matching points",()=>{
 const card={name:"Drone Swarm",color:"Red",effects:[["Special","Remove half the Food, rounded down, from one plains city. Score 1 point for each Food removed."]]};
 const target={row:1,col:1,level:2,goods:{food:8}};
 const players=[{name:"AI",score:0,upgrades:[],cities:[],hand:[card]},{name:"Opponent",score:0,upgrades:[],cities:[target],hand:[]}];
 const g={moon:"Titan",board,players,links:[],decks:{Red:[]},log:[]};
 resolveAICard(g,0,0,{cardChargeData:{},researchDraws:()=>[],cardActionCount:()=>1,withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.equal(target.goods.food,4);
 assert.equal(players[0].score,4);
});
test("AI Carpet Bombing recognizes the card's written-out one and destroys a segment",()=>{
 const card={name:"Carpet Bombing",color:"Red",effects:[["Special","Destroy one segment. It cannot be a bridge or tunnel. Score 1 point for each remaining segment in that link."]]};
 const players=[{name:"AI",score:0,upgrades:[],cities:[],hand:[card]},{name:"Opponent",score:0,upgrades:[],cities:[],hand:[]}];
 const links=[{owner:1,moon:"Titan",a:{row:1,col:1},b:{row:1,col:2},bridge:false,tunnel:false},{owner:1,moon:"Titan",a:{row:1,col:2},b:{row:1,col:3},bridge:false,tunnel:false}];
 const g={moon:"Titan",board,players,links,decks:{Red:[]},log:[]};
 resolveAICard(g,0,0,{cardChargeData:{},researchDraws:()=>[],cardActionCount:()=>1,withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false});
 assert.equal(g.links.length,1);
 assert.equal(players[0].score,1);
});

test("research skips stale upgrade duplicates while another player owns or holds the unique card",()=>{
 const upgrade={name:"Research Laboratory",color:"White",effects:[["Upgrade","Permanent upgrade"]]};
 const ordinary={name:"Ordinary Research",color:"White",effects:[]};
 const g={players:[{name:"Owner",upgrades:["Research Laboratory"],hand:[upgrade]},{name:"Researcher",upgrades:[],hand:[]}],decks:{White:[ordinary,{...upgrade}]},log:[]};
 const drawn=research(g,1,"White");
 assert.equal(drawn.name,"Ordinary Research");
 assert.equal(g.decks.White.length,0);
 assert.ok(g.log.some(line=>line.includes("Removed stale duplicate Research Laboratory")));
});
test("discarding a stale duplicate upgrade never returns it to the deck",()=>{
 const stale={name:"Commercial Training Center",color:"White",effects:[["Upgrade","Permanent upgrade"]]};
 const g={players:[{name:"Owner",upgrades:["Commercial Training Center"],hand:[]},{name:"Other",upgrades:[],hand:[stale]}],decks:{White:[]},log:[]};
 discardCard(g,1,0);
 assert.equal(g.players[1].hand.length,0);
 assert.equal(g.decks.White.length,0);
 assert.match(g.log.at(-1),/stale duplicate Commercial Training Center/);
});
test("an active upgrade card cannot be discarded before its upgrade is replaced",()=>{
 const active={name:"Engineering Lab",color:"Blue",effects:[["Upgrade","Permanent upgrade"]]};
 const g={players:[{name:"Owner",upgrades:["Engineering Lab"],hand:[active]}],decks:{Blue:[]},log:[]};
 assert.throws(()=>discardCard(g,0,0),/permanent upgrade is still active/);
 assert.equal(g.players[0].hand[0],active);
 assert.equal(g.decks.Blue.length,0);
});

test("AI safely removes a stale duplicate upgrade card instead of repeatedly attempting acquisition",()=>{
 const duplicate={name:"Commercial Training Center",color:"White",effects:[["Upgrade","Permanent upgrade"]],chargeSteps:[{symbol:"Ideas",amount:1}]};
 const owner=aiPlayer([],[]);
 owner.upgrades.push("Commercial Training Center");
 const stale=aiPlayer([], [duplicate]);
 const {g}=aiResolverFixture({players:[stale,owner],deckCards:{White:[]}});
 assert.equal(resolveAICard(g,0,0,{cardChargeData:{},researchDraws:()=>[],cardActionCount:()=>1,withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false}),true);
 assert.equal(stale.hand.length,0);
 assert.deepEqual(owner.upgrades,["Commercial Training Center"]);
 assert.equal(g.decks.White.length,0);
 assert.ok(g.log.some(line=>line.includes("skips stale duplicate upgrade card Commercial Training Center")));
});
test("AI manufacturing preserves the last upgrade ingredients when a city is close to upgrading",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:2,goods:{metal:1,hydrocarbons:1,food:1}}],[]);
 const {g}=aiResolverFixture({players:[p]});
 const choice=chooseAIManufacturingOption(g,0);
 assert.equal(choice,null);
 const completed=[];
 resolveAIBasicActions(g,0,["Manufacture"],{withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:(_player,action)=>completed.push(action)});
 assert.deepEqual(p.cities[0].goods,{metal:1,hydrocarbons:1,food:1});
 assert.deepEqual(completed,["Manufacture"]);
});
test("AI manufacturing still converts genuine surplus inputs into high-tech goods",()=>{
 const p=aiPlayer([{moon:"Titan",row:1,col:1,level:2,goods:{industrial:3,hydrocarbons:3,food:1}}],[]);
 const {g}=aiResolverFixture({players:[p]});
 const choice=chooseAIManufacturingOption(g,0);
 assert.equal(choice.recipe,"hightech");
 resolveAIBasicActions(g,0,["Manufacture"],{withMoon:(_moon,fn)=>fn(),aiBuildAction:()=>false,completeAction:()=>{}});
 assert.ok(p.cities[0].goods.hightech>=1);
 assert.ok(p.cities[0].goods.industrial>=1);
 assert.ok(p.cities[0].goods.hydrocarbons>=1);
});
