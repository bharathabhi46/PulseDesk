import request from "supertest";
import { createApp } from "../app.js";
import User from "../models/User.js";
import Ticket from "../models/Ticket.js";
import { signToken } from "../utils/jwt.js";

const app = createApp();
const account = (role, name = role) =>
  User.create({ name, email: name + "@example.com", role, password: "TestOnly123!" });
const auth = user => ({ Authorization: "Bearer " + signToken(user) });
const submit = async user => (await request(app).post("/api/tickets").set(auth(user))
  .send({ title: "Wifi", description: "Red light" }).expect(201)).body.ticket;
const edit = (actor, t, fields = {}) => request(app).patch("/api/tickets/" + t._id + "/request")
  .set(auth(actor)).send({title: "WiFi outage", description: "Router shows red light", updatedAt:t.updatedAt, ...fields});

it("allows an owner named Admin to correct text, preserves history and rejects stale edits", async () => {
  const customer = await account("customer","Admin");
  const ticket = await submit(customer);
  await edit(customer,ticket,{title:" "}).expect(400);
  await edit(customer,ticket,{priority:"urgent"}).expect(403);
  await edit(customer,ticket).expect(204);
  await edit(customer,ticket).expect(409);
  const {body} = await request(app).get("/api/tickets/"+ticket._id).set(auth(customer)).expect(200);
  expect(body.ticket.title).toBe("WiFi outage");
  expect(body.ticket.description).toBe("Router shows red light");
  expect(body.ticket.priority).toBe(ticket.priority);
  expect(body.ticket.ai).toBeUndefined();
  expect(body.messages[0].body).toBe("Red light");
  await request(app).patch("/api/tickets/"+ticket._id).set(auth(customer)).send({status:"closed"}).expect(403);
});

it("rejects other customers and locks edits on assignment, reply or resolution", async () => {
  const owner = await account("customer"), other = await account("customer","other");
  const t = await submit(owner);
  await edit(other,t).expect(409);
  for(const change of [{assignedTo:other._id},{assignedTo:null,firstResponseAt:new Date()},{firstResponseAt:null,status:"resolved"}]){
    const updated = await Ticket.findByIdAndUpdate(t._id, change, {new:true});
    await edit(owner,updated).expect(409);
  }
});

it.each(["agent","manager","admin","superadmin"])("keeps %s workflow permissions separate from requester text",async role=>{
  const staff = await account(role), owner = await account("customer");
  const t = await submit(owner);
  await edit(staff,t).expect(403);
  const url="/api/tickets/"+t._id;
  await request(app).patch(url).set(auth(staff)).send({status:"closed"}).expect(role==="agent"?403:200);
  await request(app).get("/api/auth/users").set(auth(staff)).expect(role==="agent"?403:200);
});
