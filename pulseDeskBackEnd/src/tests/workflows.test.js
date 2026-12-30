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
  const change = (currentPassword) =>
    request(app)
      .post("/api/auth/change-password")
      .set(bearer(user))
      .send({ currentPassword, password: "Updated123!" });
  await change("Wrong123!").expect(403);
  await change(account("customer").password).expect(204);
  await request(app).get("/api/auth/me").set(bearer(user)).expect(401);
  await login().expect(401);
  await request(app).post("/api/auth/login").send({ email: user.email, password: "Updated123!" }).expect(200);
});

it("returns deactivated staff's tickets to the queue", async () => {
  const admin = await User.create(account("admin"));
  const agent = await User.create(account("agent"));
  const ticket = await Ticket.create({
    title: "Invoice",
    description: "Help",
    customer: admin,
    assignedTo: agent,
  });
  await request(app)
    .patch("/api/auth/users/" + agent.id)
    .set(bearer(admin))
    .send({ isActive: false })
    .expect(200);
  expect((await Ticket.findById(ticket.id)).assignedTo).toBeUndefined();
  await request(app).get("/api/auth/me").set(bearer(agent)).expect(401);
});

it("keeps public attachment links out of internal notes", async () => {
  const agent = await User.create(account("agent"));
  const ticket = await Ticket.create({ title: "Billing", description: "Invoice", customer: agent });
  await request(app)
    .post("/api/tickets/" + ticket.id + "/messages")
    .set(bearer(agent))
    .field("isInternal", "true")
    .attach("attachments", Buffer.from("sample"), "sample.txt")
    .expect(400);
});

it("supports provisioning, login and recovery without giving admins control over peers", async () => {
  const admin = await User.create(account("admin"));
  for (const role of ["agent", "manager", "customer"]) {
    const info = account(role);
    const result = await request(app).post("/api/auth/users").set(bearer(admin)).send(info).expect(201);
    const path = "/api/auth/users/" + result.body.user._id;
    const logged = await request(app)
      .post("/api/auth/login")
      .send({ ...info, email: " " + info.email.toUpperCase() + " " })
      .expect(200);
    expect(logged.body.user.role).toBe(role);
    await request(app).patch(path).set(bearer(admin)).send({ role: "admin" }).expect(403);
    await request(app).patch(path).set(bearer(admin)).send({ password: "NewPass123!" }).expect(200);
    await request(app).get("/api/auth/me").auth(logged.body.token, { type: "bearer" }).expect(401);
    await request(app)
      .post("/api/auth/login")
      .send({ ...info, password: "NewPass123!" })
      .expect(200);
  }
  const other = await User.create({ ...account("admin"), email: "peer@test.com" });
  await request(app)
    .patch("/api/auth/users/" + other.id)
    .set(bearer(admin))
    .send({ password: "Example123!" })
    .expect(403);
}, 20000);

it("limits agents to self assignment and managers to the agent directory", async () => {
  const [agent, manager, user] = await User.create([
    account("agent"),
    account("manager"),
    account("customer"),
  ]);
  const t = await Ticket.create({ title: "Access", description: "Login", customer: user });
  const url = "/api/tickets/" + t.id;
  await request(app).get("/api/auth/users").set(bearer(agent)).expect(403);
  const { body } = await request(app).get("/api/auth/users").set(bearer(manager)).expect(200);
  expect(body.users.map((u) => u.role)).toEqual(["agent"]);
  expect(body.users[0].email).toBeUndefined();
  await request(app)
    .patch(url + "/assign")
    .set(bearer(agent))
    .send({ agentId: manager.id })
    .expect(403);
  await request(app).patch(url).set(bearer(agent)).send({ status: "closed" }).expect(403);
  await request(app)
    .patch(url + "/assign")
    .set(bearer(manager))
    .send({ agentId: agent.id })
    .expect(200);
  await request(app)
    .post(url + "/messages")
    .set(bearer(user))
    .send({ body: "Test", isInternal: true })
    .expect(403);
});

it("round trips private files on tickets and replies with access checked on download", async () => {
  const user = await User.create(account("customer"));
  const other = await User.create({ ...account("customer"), email: "other@test.com" });
  const {
    body: { ticket },
  } = await request(app)
    .post("/api/tickets")
    .set(bearer(user))
    .field("title", "Receipt")
    .field("description", "Wrong amount")
    .attach("attachments", Buffer.from("data"), "receipt.pdf")
    .expect(201);
  const url = "/api/tickets/" + ticket._id;
  const reply = await request(app)
    .post(url + "/messages")
    .set(bearer(user))
    .attach("attachments", Buffer.from("data"), "summary.txt")
    .expect(201);
  for (const f of [ticket.attachments[0], reply.body.message.attachments[0]]) {
    expect(f.url).toBeUndefined();
    const path = url + "/files/" + encodeURIComponent(f.publicId);
    await request(app).get(path).expect(401);
    await request(app).get(path).set(bearer(other)).expect(403);
    const response = await request(app).get(path).set(bearer(user)).expect(200);
    expect(response.body.toString()).toBe("data");
  }
});

it("groups related incidents, surfaces precedent and ignores unrelated requests", async () => {
  const { incidents } = await import("../services/incidentService.js");
  const docs = [
    "Payment failed checkout",
    "Checkout payment failure",
    "Payment fails checkout",
    "Update address",
  ].map((title, i) => ({
    _id: i,
    customer: i,
    title,
    description: title,
    status: i === 2 ? "resolved" : "open",
    createdAt: new Date(),
  }));
  const groups = incidents(docs);
  expect(groups).toHaveLength(1);
  expect(groups[0].people).toBe(2);
  expect(groups[0].history[0].id).toBe(2);
  expect(groups[0].related[0].score).toBe(100);
});

it("issues one-use account links only to authorized admins", async () => {
  const [admin, agent, root] = await User.create([account("admin"), account("agent"), account("superadmin")]);
  const setup = (actor, target) =>
    request(app)
      .post("/api/auth/users/" + target.id + "/setup")
      .set(bearer(actor));
  await setup(agent, admin).expect(403);
  await setup(admin, root).expect(403);
  const { body } = await setup(admin, agent).expect(200);
  const reset = () =>
    request(app)
      .post("/api/auth/reset-password")
      .send({ token: body.url.split("#")[1], password: "FreshPass123!" });
  await reset().expect(200);
  await reset().expect(400);
  await request(app)
    .post("/api/auth/login")
    .send({ email: agent.email, password: "FreshPass123!" })
    .expect(200);
  await request(app).post("/api/auth/login").send(account("superadmin")).expect(200);
});
