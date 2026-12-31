import { test } from "node:test";
import assert from "node:assert/strict";
import { triage } from "./triage.js";

for (const [title, body, topic, priority] of [
  ["Wifi not working", "The router is showing a red light.", "Network", "high"],
  ["Outage", "All users cannot login to the database.", "Service reliability", "urgent"],
  ["Download invoice", "Where is the download button?", "Billing", "medium"],
  ["Account hacked", "Unauthorized access to my account.", "Security", "urgent"],
  ["Locked out", "Cannot sign in with my password.", "Account access", "high"],
  ["Feature request", "A cosmetic improvement.", "Product feedback", "low"],
  ["PDF upload", "The attachment failed.", "Files", "high"],
  ["Email", "Missing notification in my inbox.", "Messaging", "medium"],
  ["Help", "Can you help?", "General", "medium"],
  ["No outage", "How do I scroll down?", "General", "medium"],
]) {
  test(title, () => {
    const result = triage(title, body);
    assert.equal(result.topic, topic);
    assert.equal(result.detectedPriority, priority);
    assert.ok(result.reason && result.nextStep && result.suggestedReply);
  });
}
