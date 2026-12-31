import mongoose from "mongoose";
import Ticket from "../models/Ticket.js";
import { relevance, area } from "./patterns.js";
import { ApiError } from "../utils/apiError.js";

const id = mongoose.Schema.Types.ObjectId;
const fixSchema = new mongoose.Schema({
  ticket: {type:id, ref:"Ticket", unique:true, required:true}, approvedBy:id,
  steps: {type:String, required:true, maxlength:700},
  positive:[id], negative:[id],
}, {timestamps:true});
export const Fix = mongoose.model("Resolution", fixSchema);
const finished = ["resolved","closed"];

export function sanitize(text) {
  return text.replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b(?:password|otp|token|api[ _-]?key|secret|authorization)\s*(?:is|[=:])?\s*\S+|\b[\w-]{22,}\b|\+?\d[\d ().-]{6,}\d/gi,"[removed]");
}
export async function publish(ticket, steps, user) {
  if (!finished.includes(ticket.status)) throw new ApiError(409,"Resolve the source ticket first.");
  if (typeof steps!=="string" || steps.trim().length<15 || steps.length>700 || sanitize(steps)!==steps)
    throw new ApiError(400,"Enter 15–700 characters without secrets, identifiers, URLs or contact details.");
  return Fix.findOneAndUpdate({ticket:ticket._id},
    {steps:steps.trim(), approvedBy:user._id,positive:[],negative:[]},
    {upsert:true,new:true,runValidators:true});
}
// Only a separately reviewed, public procedure can cross customer boundaries.
export async function retrieve(input, user) {
  const fixes=await Fix.find({}).sort({updatedAt:-1}).limit(250).lean();
  if (!fixes.length) return [];
  const docs=await Ticket.find({_id:{$in:fixes.map(f=>f.ticket)},status:{$in:finished}})
    .select("title description category").lean();
  const byId=new Map(docs.map(t=>[String(t._id),t]));
  return fixes.flatMap(f=>{
    const source=byId.get(String(f.ticket));
    if (!source || String(source._id)===String(input._id) || area(input)!==area(source)) return [];
    const similarity=relevance(input,source);
    if (!similarity) return [];
    const yes=f.positive.length, no=f.negative.length;
    const quality=(yes+1)/(yes+no+2);
    if (no>=3 && quality<.3) return [];
    const voted=list=>list.some(u=>String(u)===String(user?._id));
    return [{id:f._id, steps:f.steps, helpful:yes, votes:yes+no,
      vote:voted(f.positive)?"yes":voted(f.negative)?"no":null,
      rank:.8*similarity+.2*quality}];
  }).sort((a,b)=>b.rank-a.rank).slice(0,3);
}

export async function vote(id, helpful, user) {
  if(typeof helpful!=="boolean") throw new ApiError(400,"Choose helpful or unhelpful.");
  const update = {$addToSet:{[helpful?"positive":"negative"]:user._id},
    $pull:{[helpful?"negative":"positive"]:user._id}};
  const result=await Fix.updateOne({_id:id},update,{timestamps:false});
  if(!result.matchedCount) throw new ApiError(404,"Fix unavailable");
}
