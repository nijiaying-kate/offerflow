import {accumulate} from "./daily";
import Dexie from "dexie";
import { blankState, stateSchema } from "./model";

export const db = new Dexie("offerflow");
db.version(1).stores({ workspace: "id" });
export async function readState() {
  const row = await db.workspace.get("main");
  return row ? stateSchema.parse(row.data) : blankState();
}
function withoutRatings(state) {
  return JSON.stringify({...state, jobs:state.jobs.map(j => {
    if (!j.r_agent) return j;
    const {analysis, analysis_hash, ...rest} = j.r_agent;
    return {...j, r_agent:rest};
  })});
}
export async function changeState(transform, {ratingsOnly=false,replaceUsage}={}) {
  return db.transaction("rw", db.workspace, async () => {
    const current = await readState();
    const before = ratingsOnly && withoutRatings(current);
    if (ratingsOnly) await db.workspace.put({id:"before-rescore",data:current});
    const prior=new Map(current.jobs.map(j=>[j.id,j.r_agent?.observed]))
    const next = stateSchema.parse(transform(current));
    if(!ratingsOnly && replaceUsage===undefined){
      for(const job of next.jobs){
        if(job.r_agent?.observed==="requested" && !job.requested_at && prior.get(job.id)!=="requested")job.requested_at=new Date().toISOString()
      }
    }
    if(replaceUsage!==undefined)await db.workspace.put({id:"daily-usage",days:replaceUsage,until:Date.now()});
    await db.workspace.put({ id: "main", data: next });
    if (ratingsOnly && withoutRatings(await readState()) !== before)
      throw new Error("Non-rating data changed; rescore rolled back.");
    return next;
  });
}

export async function readUsage(){
 return (await db.workspace.get("daily-usage"))?.days||{}
}
export function recordUsage(start,end){
 return db.transaction("rw",db.workspace,async()=>{
 const usage=await db.workspace.get("daily-usage")||{id:"daily-usage",days:{}}
 await db.workspace.put(accumulate(usage,start,end))
 })
}
