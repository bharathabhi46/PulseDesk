import jwt from "jsonwebtoken";
import { randomUUID, createHash } from "node:crypto";
import { env } from "../config/env.js";

const sign = (user, kind, expiresIn) =>
  jwt.sign({ id: user._id, kind, version: user.sessionVersion }, env.jwtSecret, {
    expiresIn,
    jwtid: randomUUID(),
  });
export const signToken = (user) => sign(user, "access", env.jwtExpiresIn);
export const signRefreshToken = (user) => sign(user, "refresh", "30d");
export const digest = (token) => createHash("sha256").update(token).digest("hex");
export const verifyToken = (token, kind = "access") => {
  const claims = jwt.verify(token, env.jwtSecret);
  if (claims.kind !== kind) throw new jwt.JsonWebTokenError("Invalid token type");
  return claims;
};
