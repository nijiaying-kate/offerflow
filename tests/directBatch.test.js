import { it, expect } from "vitest";
import { newJob, blankState, upsert } from "../src/model";
import { prepareDirectBatch, applyDirectBatch } from "../src/directBatch";
const row = {company:"Example",role:"Analyst",job_link:"https://example.org/1",next_action:"Prepare",notes:"Test"};
const data = (...items) => ({format:"OfferFlow JP drafts 1",items});
const run = (state, ...items) => applyDirectBatch(state,prepareDirectBatch(state,data(...items)));
it("adds multiple roles, keeps other channels and rejects duplicate links",()=>{
  const old = upsert(blankState(),"jobs",newJob({...row,source:"LinkedIn"}));
  const fresh=run(old,{...row,status:"applied"},{...row,role:"IT",job_link:"https://example.org/2"});
  expect(fresh.jobs.length).toBe(3);
  expect(fresh.jobs[1].status).toBe("to_apply");
  expect(fresh.jobs[0]).toEqual(old.jobs[0]);
  expect(()=>run(fresh,row)).toThrow();
  expect(()=>run(old,row,row)).toThrow();
});
it("guards existing drafts, receipts, and edits since preparation",()=>{
  const fresh=run(blankState(),row);
  const patch={...row,update:true,previous_notes:"Test",previous_action:"Prepare",direct_draft:{files:[],answers:"Example"}};
  const updated=run(fresh,patch);
  expect(updated.jobs[0].id).toBe(fresh.jobs[0].id);
  expect(()=>run(updated,patch)).toThrow();
  expect(()=>run(fresh,{...patch,previous_notes:"Changed"})).toThrow();
  expect(()=>run({...fresh,jobs:[{...fresh.jobs[0],direct_receipt_pending:true}]},patch)).toThrow();
});
