import request from "supertest";
import {createApp} from "../app.js";
import {signToken} from "../utils/jwt.js";
import User from "../models/User.js";
import Ticket from "../models/Ticket.js";
import Notification from "../models/Notification.js";
import {Major,correlate} from "../services/major.js";
import {incidents} from "../services/incidentService.js";
import {Fix} from "../services/knowledge.js";
import {demoAnalysis} from "../services/aiService.js";
const app=createApp();
const api=(u,method,path)=>request(app)[method]("/api/tickets"+path).auth(signToken(u),{type:"bearer"});
const users=async()=>User.insertMany(["manager","agent","customer","customer","customer","customer","customer"]
 .map((role,i)=>({name:"User "+i,email:"example"+i+"@test.com",password:"unused-test-value",role})));
const titles=["Wi-Fi is not working","Internet connection lost","Router showing red light","Unable to connect to network","Network unavailable"];
const input=title=>({title,description:title});
it("links five different reports, checks supervisor review and resolves only confirmed members",async()=>{
  const [boss,agent,...people]=await users();
  for(const [i,title] of titles.entries()) {
    await api(people[i],"post","").send(input(title)).expect(201);
    if(i===1) expect(await Major.countDocuments()).toBe(0);
  }
  expect(incidents(await Ticket.find())[0].related.length).toBe(4);
  await api(people[0],"get","/ops/incidents").expect(403);
  await api(agent,"get","/ops/incidents").expect(403);
  const {body:{rows}}=await api(boss,"get","/ops/incidents").expect(200);
  expect(rows).toHaveLength(1);
  const tickets=rows[0].tickets.map(t=>t._id);
  expect(tickets).toHaveLength(5);
  await api(boss,"post","/ops/scan").expect(204);
  expect(await Notification.countDocuments({title:"Possible shared incident"})).toBe(5);
  const url="/ops/incidents/"+rows[0]._id;
  await api(boss,"post",url).send({action:"resolve",tickets}).expect(400);
  await api(boss,"post",url).send({action:"exclude",ticketId:tickets[0]}).expect(204);
  const body={action:"resolve",recoveryConfirmed:true,tickets};
  await api(boss,"post",url).send(body).expect(409);
  await api(boss,"post",url).send({...body,tickets:tickets.slice(1)}).expect(204);
  expect(await Ticket.countDocuments({status:"resolved"})).toBe(4);
  expect((await Ticket.findById(tickets[0])).status).toBe("open");
  expect(await Notification.countDocuments({title:"Service recovery confirmed"})).toBe(4);
  await api(boss,"post",url).send(body).expect(409);
});
it("keeps different categories, old reports and duplicate accounts below threshold",async()=>{
 const [a,b,c]=await users();
 const t=await Ticket.create({...input(titles[0]),customer:a});
 await Ticket.create({...input(titles[1]),customer:a});
 await Ticket.create({...input(titles[2]),customer:b});
 await Ticket.create({...input(titles[3]),customer:c,category:"Other"});
 await Ticket.create({...input(titles[4]),customer:c,createdAt:new Date(Date.now()-90000000)});
 await correlate(t);
 expect(await Major.countDocuments()).toBe(0);
});
it("publishes only reviewed fixes, changes votes without duplicating and removes stale guidance",async()=>{
 const [boss,agent,a,b]=await users();
 const ticket=await Ticket.create({...input(titles[0]),customer:a,description:"private@example.org"});
 const path="/"+ticket.id+"/procedure";
 const steps="Check the modem indicator, then reconnect the cable.";
 await api(agent,"post",path).send({steps,publicSafe:true}).expect(403);
 await api(boss,"post",path).send({steps,publicSafe:true}).expect(409);
 ticket.status="resolved"; await ticket.save();
 await api(boss,"post",path).send({steps:"Contact private@example.org",publicSafe:true}).expect(400);
 await api(boss,"post",path).send({steps,publicSafe:true}).expect(204);
 const suggest=()=>api(b,"post","/ops/suggest").send(input(titles[1]));
 const {body}=await suggest().expect(200);
 expect(body.fixes[0].steps).toBe(steps);
 expect(JSON.stringify(body)).not.toContain("private@");
 const vote="/ops/fixes/"+body.fixes[0].id+"/vote";
 for (const helpful of [true,true,false]) await api(b,"post",vote).send({helpful}).expect(204);
 expect((await suggest()).body.fixes[0]).toMatchObject({helpful:0,votes:1,vote:"no"});
 ticket.status="open"; await ticket.save();
 expect((await suggest()).body.fixes).toHaveLength(0);
 await api(boss,"post",path).send({withdraw:true}).expect(204);
 expect(await Fix.countDocuments()).toBe(0);
});
it("blocks cloud analysis for real accounts even when marked as synthetic",async()=>{
 const [boss,,customer]=await users();
 const t=await Ticket.create({...input(titles[0]),customer});
 await api(boss,"post","/"+t.id+"/demo-analysis").send({synthetic:true}).expect(403);
});
it("validates and redacts the Gemini request without a live key", async()=>{
 const old=process.env.GEMINI_API_KEY;
 process.env.GEMINI_API_KEY="mock";
 const answer={topic:"Network",summary:"Service interrupted",cause:"Possible network interruption",reason:"Users affected",nextStep:"Check link",suggestedReply:"Please check the cable.",tone:"negative",detectedPriority:"high"};
 const mock=vi.spyOn(globalThis,"fetch").mockImplementation(async()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:JSON.stringify(answer)}]}}]})}));
 try{
  expect((await demoAnalysis(input("Outage me@example.org"),[])).source).toBe("gemini");
  expect(mock.mock.calls[0][1].body).not.toContain("me@example.org");
  answer.tone="bogus";
  expect(await demoAnalysis(input("Outage"),[])).toBeNull();
 }finally{
  mock.mockRestore();
  if(old===undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY=old;
 }
});
it("uses feedback to rank equivalent fixes and suppresses repeatedly unhelpful procedures",async()=>{
  const [boss,,one,two,three,four]=await users();
  for(const steps of ["Try the first tested procedure.","Try the second tested procedure."]){
    const ticket=await Ticket.create({...input(titles[0]),customer:one,status:"resolved"});
    await api(boss,"post","/"+ticket.id+"/procedure").send({steps,publicSafe:true}).expect(204);
  }
  const results=async()=>(await api(four,"post","/ops/suggest").send(input(titles[1])).expect(200)).body.fixes;
  const target=(await results())[1];
  const path="/ops/fixes/"+target.id+"/vote";
  await api(two,"post",path).send({helpful:true}).expect(204);
  expect((await results())[0].id).toBe(target.id);
  for(const person of [one,two,three]) await api(person,"post",path).send({helpful:false}).expect(204);
  expect(await results()).toHaveLength(1);
});
it("passes only approved demo procedures to the provider and handles outages",async()=>{
  const [boss,,customer]=await users();
  await User.updateOne({_id:customer._id},{email:"customer.abcde123@pulsedesk.invalid"});
  const t=await Ticket.create({...input(titles[0]),customer});
  const past=await Ticket.create({...input(titles[1]),customer,status:"resolved"});
  const steps="Review the router indicator before reconnecting.";
  await api(boss,"post","/"+past.id+"/procedure").send({steps,publicSafe:true}).expect(204);
  const old=process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY="mock";
  const mock=vi.spyOn(globalThis,"fetch").mockResolvedValue({ok:false});
  try {
    const path="/"+t.id+"/demo-analysis";
    await api(boss,"post",path).send({}).expect(403);
    expect(mock).not.toHaveBeenCalled();
    await api(boss,"post",path).send({synthetic:true}).expect(503);
    expect(mock.mock.calls[0][1].body).toContain(steps);
    expect(mock.mock.calls[0][1].body).not.toContain("pulsedesk.invalid");
  } finally {
    mock.mockRestore();
    if(old===undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY=old;
  }
});
