import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const source = await readFile(new URL("../src/lib/follow-up-status.ts", import.meta.url), "utf8");
const javascript = ts.transpile(source, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 });
const { getFollowUpStatus } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

function monthsAgo(months) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - months, 1).toISOString().slice(0, 10);
}
const person = { bible_study: true, created_at: monthsAgo(0), last_visited: null };
assert.equal(getFollowUpStatus({ ...person, date_recorded: monthsAgo(1) }).color, "green");
assert.equal(getFollowUpStatus({ ...person, date_recorded: monthsAgo(2) }).color, "yellow");
assert.equal(getFollowUpStatus({ ...person, date_recorded: monthsAgo(6) }).color, "orange");
assert.equal(getFollowUpStatus({ ...person, date_recorded: monthsAgo(12) }).color, "red");
assert.equal(getFollowUpStatus({ ...person, bible_study: false, date_recorded: monthsAgo(1) }).color, "blue");
assert.equal(getFollowUpStatus({ ...person, bible_study: false, date_recorded: monthsAgo(2) }).color, "yellow");
assert.equal(getFollowUpStatus({ ...person, bible_study: false, date_recorded: monthsAgo(6) }).color, "orange");
assert.equal(getFollowUpStatus({ ...person, bible_study: false, date_recorded: monthsAgo(12) }).color, "red");
assert.equal(getFollowUpStatus({ ...person, date_recorded: monthsAgo(3), last_visited: monthsAgo(0) }).color, "green");
assert.equal(getFollowUpStatus({ ...person, date_recorded: monthsAgo(3), interest_status: "not_interested" }).color, "gray");
assert.equal(getFollowUpStatus({ ...person, created_at: monthsAgo(2) }).color, "yellow");
console.log("Follow-up status checks passed.");
