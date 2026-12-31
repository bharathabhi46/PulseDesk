import mongoose from "mongoose";
import Ticket from "../models/Ticket.js";
import Notification from "../models/Notification.js";
import { notify } from "../utils/access.js";
import { ApiError } from "../utils/apiError.js";
import { family, signal } from "./patterns.js";

const id=mongoose.Schema.Types.ObjectId;
const schema=new mongoose.Schema({
  key:String, title:String, category:String, tickets:[{type:id,ref:"Ticket"}], excluded:[id],
  state:{type:String,enum:["active","resolved","dismissed"],default:"active"},
  completedBy:id, completedAt:Date, resolvedTickets:[id],
},{timestamps:true});
schema.index({key:1},{unique:true,partialFilterExpression:{state:"active"}});
export const Major=mongoose.model("MajorIncident",schema);
const active={ $in:["open","in_progress","waiting_on_customer"] };
const recent=()=>new Date(Date.now()-86400000);
const ids=list=>list.map(String);
const alert=(t,title,body)=>({user:t.customer,title,body,type:"system",link:"/tickets/"+t._id});
function emit(io,{tickets,notes}) {
  for (const n of notes) notify(io,n);
  for (const t of tickets) io?.to("user:"+t.customer).emit("tickets:changed");
  if(tickets.length) io?.to("staff").emit("tickets:changed");
}

// Link each report once, including when several submissions cross the threshold together.
export async function correlate(ticket,io) {
  const key=family(ticket);
  if(!key) return;
  const candidates=await Ticket.find({status:active,createdAt:{$gte:recent()}})
    .sort({createdAt:-1}).limit(300).select("customer title description category").lean();
  const group=candidates.filter(t=>family(t)===key);
  if (!group.length) return;
  const blocked=await Major.find({key,state:{$ne:"active"},completedAt:{$gte:recent()}}).select("tickets excluded").lean();
  const skip=new Set(blocked.flatMap(m=>ids([...m.tickets,...m.excluded])));
  let incident=await Major.findOne({key,state:"active"});
  const fresh=group.filter(t=>!skip.has(String(t._id)));
  if(!incident && new Set(fresh.map(t=>String(t.customer))).size<3) return;
  if(!incident) {
    try {
      incident=await Major.findOneAndUpdate({key,state:"active"},{$setOnInsert:{
        title:signal(ticket),category:ticket.category,key,state:"active"
      }},{upsert:true,new:true});
    } catch(e) {
      if(e.code!==11000) throw e;
      incident=await Major.findOne({key,state:"active"});
    }
  }
  if(!incident) return;
  const matches=fresh.filter(t=>!ids([...incident.tickets,...incident.excluded]).includes(String(t._id)));
  if(!matches.length) return;
  const before=await Major.findOneAndUpdate({_id:incident._id,state:"active",
    excluded:{$nin:matches.map(t=>t._id)}},{$addToSet:{tickets:{$each:matches.map(t=>t._id)}}});
  if(before) await announce(before,matches,io);
}
async function announce(before,matches,io) {
  const tickets=matches.filter(t=>!ids(before.tickets).includes(String(t._id)));
  if(!tickets.length) return;
  const notes=await Notification.insertMany(tickets.map(t=>alert(t,"Possible shared incident",
    "Your request matches other reports. Support will check whether they share a cause.")));
  emit(io,{tickets,notes});
}
export async function syncIncident(t,io) {
  try {
    await Major.updateMany({tickets:t._id,state:"active",key:{$ne:family(t)}},
      {$pull:{tickets:t._id},$inc:{__v:1}});
    await correlate(t,io);
  } catch { console.warn("Incident correlation deferred. Use the dashboard scan to retry."); }
}

export async function finish(incidentId,action,selection,actor,io) {
  if(!["resolve","dismiss"].includes(action) || !Array.isArray(selection))
    throw new ApiError(400,"Review incident membership first.");
  // A supervisor must confirm the exact set. A newly linked report needs fresh review.
  const result=await mongoose.connection.transaction(async session=>{
    const item=await Major.findOne({_id:incidentId,state:"active"}).session(session);
    if(!item || ids(item.tickets).sort().join()!==ids(selection).sort().join())
      throw new ApiError(409,"Incident changed. Refresh and review the tickets again.");
    const tickets=await Ticket.find({_id:{$in:item.tickets},status:active}).session(session);
    const resolving=action==="resolve";
    if(resolving && tickets.some(t=>family(t)!==item.key))
      throw new ApiError(409,"A request has changed. Unlink it before resolving.");
    if(resolving && tickets.length) {
      await Ticket.updateMany({_id:{$in:tickets.map(t=>t._id)}},
        {$set:{status:"resolved",resolvedAt:new Date()}},{session});
      item.resolvedTickets=tickets.map(t=>t._id);
    }
    item.state=resolving?"resolved":"dismissed";
    item.completedBy=actor._id;
    item.completedAt=new Date();
    await item.save({session});
    const notes=tickets.length ? await Notification.insertMany(tickets.map(t=>resolving ?
      alert(t,"Service recovery confirmed","Support marked your request resolved. Reply if the problem continues.") :
      alert(t,"Incident review complete","Support will handle your request individually.")),{session}) : [];
    return {tickets,notes};
  });
  emit(io,result);
}
