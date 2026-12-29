import request from "supertest";
import { createApp } from "../app.js";
import { env } from "../config/env.js";
import * as mail from "../services/mailService.js";
import User from "../models/User.js";
import Ticket from "../models/Ticket.js";
import { signToken } from "../utils/jwt.js";

const app = createApp();
const account = (role) => ({ name: role, email: role + "@test.com", password: "ValidPass123!", role });
const login = () => request(app).post("/api/auth/login").send(account("customer"));
const bearer = (user) => ({ Authorization: "Bearer " + signToken(user) });

it("separates refresh and access tokens and revokes both on logout", async () => {
  await User.create(account("customer"));
  const {
    body: { token, refreshToken },
  } = await login();
  await request(app).get("/api/auth/me").auth(refreshToken, { type: "bearer" }).expect(401);
  await request(app).post("/api/auth/logout").auth(token, { type: "bearer" }).expect(204);
  await request(app).get("/api/auth/me").auth(token, { type: "bearer" }).expect(401);
  await request(app).post("/api/auth/refresh").send({ refreshToken }).expect(401);
});
it("accepts a mailed reset link once and invalidates old sessions", async () => {
  const user = await User.create(account("customer"));
  const headers = bearer(user);
  env.smtp = { host: "mock", user: "test", pass: "test" };
  const send = vi.spyOn(mail, "sendMail").mockResolvedValue();
  try {
    await request(app).post("/api/auth/forgot-password").send({ email: user.email }).expect(200);
    const token = send.mock.calls[0][0].html.match(/token=([a-f0-9]+)/)[1];
    const reset = () =>
      request(app).post("/api/auth/reset-password").send({ token, password: "Changed123!" });
    await reset().expect(200);
    await reset().expect(400);
    await login().expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ email: user.email, password: "Changed123!" })
      .expect(200);
    await request(app).get("/api/auth/me").set(headers).expect(401);
  } finally {
    send.mockRestore();
    env.smtp = {};
  }
});
it.each(["manager", "superadmin"])(
  "allows %s to manage tickets without exposing notes to customers",
  async (role) => {
    const staff = await User.create(account(role)),
      customer = await User.create(account("customer"));
    const t = await Ticket.create({ title: "Test", description: "Test", customer });
    const url = "/api/tickets/" + t.id;
    await request(app).get("/api/tickets/analytics").set(bearer(staff)).expect(200);
    await request(app).patch(url).set(bearer(staff)).send({ status: "resolved" }).expect(200);
    await request(app)
      .post(url + "/messages")
      .set(bearer(staff))
      .send({ body: "Private", isInternal: true })
      .expect(201);
    await request(app)
      .post(url + "/messages")
      .set(bearer(customer))
      .attach("attachments", Buffer.from("sample"), "test.txt")
      .expect(201);
    const { body } = await request(app).get(url).set(bearer(customer)).expect(200);
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0].attachments[0].originalName).toBe("test.txt");
    expect(body.ticket.status).toBe("open");
    expect(body.ticket.resolvedAt).toBeUndefined();
    expect(body.ticket.firstResponseAt).toBeUndefined();
  },
);
it("keeps an assigned ticket outside other agents' queues and write access", async () => {
  const user = await User.create(account("customer")),
    agent = await User.create(account("agent")),
    admin = await User.create(account("admin"));
  const t = await Ticket.create({ title: "Test", description: "Test", customer: user, assignedTo: admin });
  const url = "/api/tickets/" + t.id;
  await request(app).patch(url).set(bearer(agent)).send({ status: "closed" }).expect(403);
  await request(app)
    .post(url + "/messages")
    .set(bearer(agent))
    .send({ body: "Hi" })
    .expect(403);
  await request(app)
    .patch("/api/auth/users/" + agent.id)
    .set(bearer(admin))
    .send({ role: "superadmin" })
    .expect(403);
});

it("does not classify download as a service outage", async () => {
  const { analyzeTicket } = await import("../services/aiService.js");
  const result = await analyzeTicket({
    title: "Download invoice",
    description: "Where is the download button?",
  });
  expect(result.detectedPriority).toBe("medium");
});

it("lets a signed-in customer change their password without email and revokes existing sessions", async () => {
  const user = await User.create(account("customer"));
  const change = (currentPassword) => request(app).post("/api/auth/change-password")
    .set(bearer(user)).send({ currentPassword, password: "Updated123!" });
  await change("Wrong123!").expect(403);
  await change(account("customer").password).expect(204);
  await request(app).get("/api/auth/me").set(bearer(user)).expect(401);
  await login().expect(401);
  await request(app).post("/api/auth/login").send({email:user.email,password:"Updated123!"}).expect(200);
});

it("returns deactivated staff's tickets to the queue", async () => {
  const admin = await User.create(account("admin"));
  const agent = await User.create(account("agent"));
  const ticket = await Ticket.create({title:"Invoice",description:"Help",customer:admin,assignedTo:agent});
  await request(app).patch("/api/auth/users/" + agent.id).set(bearer(admin)).send({isActive:false}).expect(200);
  expect((await Ticket.findById(ticket.id)).assignedTo).toBeUndefined();
  await request(app).get("/api/auth/me").set(bearer(agent)).expect(401);
});

it("keeps public attachment links out of internal notes", async () => {
  const agent = await User.create(account("agent"));
  const ticket = await Ticket.create({title:"Billing",description:"Invoice",customer:agent});
  await request(app).post("/api/tickets/" + ticket.id + "/messages").set(bearer(agent))
    .field("isInternal","true").attach("attachments",Buffer.from("sample"),"sample.txt").expect(400);
});
