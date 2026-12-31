import express from "express";
import rateLimit from "express-rate-limit";
import Ticket from "../models/Ticket.js";
import User from "../models/User.js";
import Notification from "../models/Notification.js";
import { authorize } from "../middleware/auth.js";
import { ApiError } from "../utils/apiError.js";
import { asyncHandler as wrap } from "../utils/asyncHandler.js";
import { ticketScope, changed, notify } from "../utils/access.js";
import { Major, finish, correlate } from "./major.js";
import { Fix, publish, retrieve, vote } from "./knowledge.js";
import { demoAnalysis } from "./aiService.js";
import { family } from "./patterns.js";

const router=express.Router();
const demoAddress=/^(superadmin|admin|manager|agent|customer)\.[a-f0-9]{8}@pulsedesk\.invalid$/;
const supervisor=authorize("manager","admin","superadmin");
const senior=user=>["manager","admin","superadmin"].includes(user.role);
const limited=rateLimit({windowMs:60000,limit:8,keyGenerator:req=>String(req.user._id),standardHeaders:true,legacyHeaders:false});
async function scoped(req) {
  const ticket=await Ticket.findOne({_id:req.params.id,...ticketScope(req.user)});
  if(!ticket) throw new ApiError(404,"Ticket unavailable.");
  return ticket;
}
router.get("/ops/incidents",supervisor,wrap(async(req,res)=>{
  const rows=await Major.find({state:"active"}).sort({createdAt:-1}).populate("tickets","title status priority");
  const history=await Major.find({state:{$ne:"active"}}).sort({completedAt:-1}).limit(8)
    .select("title state completedAt resolvedTickets");
  res.json({rows,history});
}));
router.post("/ops/scan",supervisor,limited,wrap(async(req,res)=>{
  const active=await Ticket.find({createdAt:{$gte:new Date(Date.now()-86400000)},status:{$nin:["closed","resolved"]}})
    .sort({createdAt:-1}).limit(300);
  const groups=new Map(active.map(t=>[family(t),t]));
  for(const [key,t] of groups) if(key) await correlate(t,req.io);
  res.sendStatus(204);
}));
router.post("/ops/incidents/:id",supervisor,wrap(async(req,res)=>{
  const {action,tickets,ticketId}=req.body;
  if(action==="exclude"){
    if(typeof ticketId!=="string") throw new ApiError(400,"Select a ticket.");
    const item=await Major.findOneAndUpdate({_id:req.params.id,state:"active",tickets:ticketId},
      {$pull:{tickets:ticketId},$addToSet:{excluded:ticketId}});
    if(!item) throw new ApiError(409,"Incident changed.");
    const t=await Ticket.findById(ticketId);
    if(t){
      notify(req.io,await Notification.create({user:t.customer,title:"Request unlinked",type:"system",
        body:"Your request will be investigated separately.",link:"/tickets/"+ticketId}));
      changed(req.io,t);
    }
  }else{
    if(action==="resolve" && req.body.recoveryConfirmed!==true) throw new ApiError(400,"Confirm service recovery.");
    await finish(req.params.id,action,tickets,req.user,req.io);
  }
  req.io?.to("staff").emit("tickets:changed");
  res.sendStatus(204);
}));
router.post("/ops/suggest",limited,wrap(async(req,res)=>{
  const {title,description,category="General"}=req.body;
  if(![title,description,category].every(x=>typeof x==="string") || !title.trim() || !description.trim()
    || title.length>160 || description.length>20000) throw new ApiError(400,"Provide a subject and description.");
  res.json({fixes:await retrieve({title,description,category},req.user)});
}));
router.post("/ops/fixes/:id/vote",limited,wrap(async(req,res)=>{
  await vote(req.params.id,req.body.helpful,req.user);
  res.sendStatus(204);
}));
router.get("/:id/guidance",wrap(async(req,res)=>{
  const ticket=await scoped(req);
  const own=senior(req.user) ? await Fix.findOne({ticket:ticket._id}).select("steps") : null;
  res.json({fixes:await retrieve(ticket,req.user),own,
    demo:senior(req.user) && Boolean(process.env.GEMINI_API_KEY) &&
      Boolean(await User.exists({_id:ticket.customer,email:demoAddress}))});
}));
router.post("/:id/procedure",supervisor,wrap(async(req,res)=>{
  const t=await scoped(req);
  if(req.body.withdraw===true) await Fix.deleteOne({ticket:t._id});
  else {
    if(req.body.publicSafe!==true) throw new ApiError(400,"Confirm this fix is safe to publish.");
    await publish(t,req.body.steps,req.user);
  }
  changed(req.io,t);
  res.sendStatus(204);
}));
router.post("/:id/demo-analysis",supervisor,limited,wrap(async(req,res)=>{
  const t=await scoped(req);
  if(req.body.synthetic!==true || !(await User.exists({_id:t.customer,email:demoAddress})))
    throw new ApiError(403,"Only confirmed synthetic demo requests are allowed.");
  const fixes=await retrieve(t,req.user);
  // Only approved procedures from demo accounts may enter a cloud prompt.
  const sources=await Fix.find({_id:{$in:fixes.map(f=>f.id)}}).populate("ticket","customer");
  const demoUsers=await User.distinct("_id",{_id:{$in:sources.map(f=>f.ticket?.customer).filter(Boolean)},email:demoAddress});
  const safe=sources.filter(f=>demoUsers.some(u=>String(u)===String(f.ticket?.customer)));
  const result=await demoAnalysis(t,safe).catch(()=>null);
  if(!result) throw new ApiError(503,"Gemini unavailable. Local analysis remains available.");
  res.json({analysis:result});
}));
export default router;
