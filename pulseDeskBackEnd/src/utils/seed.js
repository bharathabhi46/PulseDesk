import { connectDB } from "../config/db.js";
import User from "../models/User.js";

if (
  process.env.NODE_ENV === "production" ||
  !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(process.env.MONGO_URI || "mongodb://localhost/")
)
  throw new Error("Demo accounts require local development MongoDB");
await connectDB();

const users = [
  {
    name: "Super Admin User",
    email: "superadmin@pulsedesk.dev",
    password: "SuperAdmin123!",
    role: "superadmin",
    department: "Executive",
  },
  {
    name: "Admin User",
    email: "admin@pulsedesk.dev",
    password: "Admin123!",
    role: "admin",
    department: "Operations",
  },
  {
    name: "Support Manager",
    email: "manager@pulsedesk.dev",
    password: "Manager123!",
    role: "manager",
    department: "Customer Success",
  },
  {
    name: "Support Agent",
    email: "agent@pulsedesk.dev",
    password: "Agent123!",
    role: "agent",
    department: "Support",
  },
  {
    name: "Customer User",
    email: "customer@pulsedesk.dev",
    password: "Customer123!",
    role: "customer",
    department: "Client Services",
  },
];

for (const user of users) {
  const existing = await User.findOne({ email: user.email });
  if (!existing) {
    await User.create(user);
  }
}

console.log("Demo setup complete. Existing accounts left unchanged.");
process.exit(0);
