const SUPABASE_URL="https://nqtifxtnkmenftyrqbxz.supabase.co";
const SUPABASE_KEY="sb_publishable_RzF4fuuS8V82f5ph8hDQyg_74ftYI7s";

async function insertRows(table,rows){
 if(!rows.length)return;
 const response=await fetch(`${SUPABASE_URL}/rest/v1/${table}`,{
  method:"POST",
  headers:{
   "apikey":SUPABASE_KEY,
   "Authorization":`Bearer ${SUPABASE_KEY}`,
   "Content-Type":"application/json",
   "Prefer":"return=minimal"
  },
  body:JSON.stringify(rows)
 });
 if(!response.ok)throw new Error(`Supabase ${table} insert failed (${response.status}): ${await response.text()}`);
}

export async function saveCompletedGame(game,{mode,difficulty}){
 const endedAt=new Date().toISOString();
 const startedAt=game._loggingStartedAt||endedAt;
 const players=game.players.map((p,index)=>({
  game_id:game._loggingId,
  player_index:index,
  player_name:p.name,
  is_human:!!p.human,
  score:p.score||0,
  city_count:(p.cities||[]).length,
  upgrade_count:(p.upgrades||[]).length,
  snapshot:{
   cities:p.cities||[],
   upgrades:p.upgrades||[],
   charge:p.charge||{},
   hand:(p.hand||[]).map(card=>({name:card.name,color:card.color,chargeSteps:card.chargeSteps||[],faceUp:!!card.faceUp})),
   completedActions:p.completedActions||[]
  }
 }));
 const events=(game.log||[]).map((message,index)=>({
  game_id:game._loggingId,
  event_index:index,
  message:String(message)
 }));
 const winner=Number.isInteger(game.winner)?game.players[game.winner]:null;
 const gameRow={
  game_id:game._loggingId,
  started_at:startedAt,
  ended_at:endedAt,
  duration_seconds:Math.max(0,(Date.now()-(game._loggingStartedMs||Date.now()))/1000),
  player_count:game.players.length,
  game_mode:mode,
  difficulty,
  selected_moons:game.moons||[game.moon],
  rounds_completed:Math.max(0,Number(game.round)||0),
  winner_index:Number.isInteger(game.winner)?game.winner:null,
  winner_name:winner?.name||null,
  result:winner?"complete":"draw",
  event_count:events.length,
  final_state:{
   moon:game.moon,
   moons:game.moons||[game.moon],
   boards:game.boards,
   links:game.links||[],
   firstPlayer:game.firstPlayer,
   players:game.players.map(p=>({name:p.name,score:p.score,cities:p.cities,upgrades:p.upgrades,charge:p.charge})),
   rolled:game.rolled||[]
  }
 };
 await insertRows("saturn_moons_games",[gameRow]);
 await insertRows("saturn_moons_players",players);
 await insertRows("saturn_moons_events",events);
 return {gameId:game._loggingId,eventCount:events.length};
}
