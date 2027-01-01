// Runs the real office server against a stand-in that follows the rules of OpenBot's MCP endpoint.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const KEY = "k".repeat(43), MCP = 24318, PORT = 24317;
const data = mkdtempSync(join(tmpdir(), "office-test-")), quotaFile = join(data, "quota.json"), feedFile = join(data, "office-limits.json");
const tasks = new Map();
let hold = null, holdNext = false, seenRefs = new Set(), broken = new Set();
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CHANNEL = { id: "channel-1", name: "General", title: "Team", members: [{ agentId: "agent-1" }], leadAgentId: "agent-1" };
const said = (id, author, text, taskId = null) => ({ id, sequence: room.length + 1, author, text, taskId, replyToMessageId: null, createdAt: "2026-12-29T00:00:00.000Z" });
let team = false, room = [], roomTasks = [], posted = new Map(), noChannels = false;
let starts = 0, dropNext = 0, revoked = false, refuse = null, office;

const fake = createServer(async (req, res) => {
  const end = (status) => { res.writeHead(status); res.end(); };
  if (req.headers.host !== `127.0.0.1:${MCP}` || req.headers.origin !== undefined) return end(403);
  if (req.url !== "/mcp") return end(404);
  if (req.headers.authorization !== `Bearer ${KEY}` || revoked) return end(401);
  if (!req.headers.accept.includes("application/json") || !req.headers.accept.includes("text/event-stream")) return end(406);
  let body = ""; for await (const chunk of req) body += chunk;
  const { id, method, params } = JSON.parse(body);
  assert.equal(method, "tools/call");
  const a = params.arguments;
  let out;
  if (holdNext) { holdNext = false; await new Promise((r) => (hold = r)); }
  if (refuse && params.name !== "list_agents") out = { error: refuse };
  else if (params.name === "list_agents") out = { agents: [{ id: "agent-1", name: "Claude-Opus", title: "Lead", description: "", skills: [], busy: true, activeTasks: 0 }, { id: "agent-2", name: "Gone", title: "", description: "", busy: false, deleting: true }, ...(team ? [{ id: "agent-3", name: "Codex-Astra", title: "", description: "", busy: false }] : [])] };
  else if (params.name === "get_usage") out = { used: starts, runsPerHour: 30 };
  else if (["start_task", "send_task_message"].includes(params.name)) {
    assert.deepEqual(Object.keys(a).sort(), params.name === "start_task" ? ["agentId", "requestId", "text"] : ["requestId", "taskRef", "text"]);
    if (!tasks.has(a.requestId)) { starts++; tasks.set(a.requestId, { receipt: `r-${starts}`, state: "running", answer: null }); }
    if (dropNext) { dropNext--; return req.socket.destroy(); }
    const t = tasks.get(a.requestId); out = { taskRef: a.taskRef ?? t.receipt, receipt: t.receipt, state: "queued" };
  } else if (params.name === "list_channels") out = noChannels ? { error: "access_denied" } : { channels: [CHANNEL] };
  else if (params.name === "read_channel") { const list = room.filter((m) => !a.beforeSequence || m.sequence < a.beforeSequence).slice(-a.limit); out = { messages: list, olderCursor: list[0]?.sequence > 1 ? list[0].sequence : null, tasks: roomTasks }; }
  else if (params.name === "post_channel_message") {
    if (!posted.has(a.requestId)) { posted.set(a.requestId, a); room.push(said(U(900 + room.length), "MCP · office", a.text)); }
    if (dropNext) { dropNext--; return req.socket.destroy(); }
    out = { channelId: a.channelId, revision: 1 };
  } else if (params.name === "get_task_result") { const t = [...tasks.values()].find((x) => x.receipt === a.receipt); seenRefs.add(a.receipt); out = broken.has(a.receipt) ? { error: "not_found" } : { ...t, files: [] }; }
  const result = out.error ? { isError: true, content: [{ type: "text", text: out.error }] } : { content: [{ type: "text", text: JSON.stringify(out) }], structuredContent: out };
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", id, result }));
});

// Like the page, each send names the connection it was written under.
let conn = "demo";
const call = async (path, body, headers) => {
  const res = await raw(path, body && { connectionId: conn, ...body }, headers);
  if (path === "/api/connect" && res.status === 200) conn = res.json().connection;
  if (path === "/api/disconnect" && res.status === 200) conn = "demo";
  return res;
};
const raw = (path, body, headers = {}) => new Promise((resolve, reject) => {
  const req = request({ host: "127.0.0.1", port: PORT, path, method: body ? "POST" : "GET", headers: { ...(body ? { "content-type": "application/json", "x-office": "1" } : {}), ...headers } }, (res) => {
    let text = ""; res.on("data", (c) => (text += c)); res.on("end", () => resolve({ status: res.statusCode, text, json: () => JSON.parse(text) }));
  });
  req.on("error", reject); req.end(body && JSON.stringify(body));
});
const fresh = async () => { await new Promise((r) => setTimeout(r, 3100)); return (await call("/api/state")).json(); };
const startOffice = () => new Promise((resolve) => {
  office = spawn(process.execPath, [join(import.meta.dirname, "../server.mjs")], { env: { ...process.env, APPDATA: data, OFFICE_PORT: PORT, OFFICE_DATA_DIR: data, OFFICE_CODEX_DIR: join(data, "codex"), OFFICE_TRACE_FILE: join(data, "trace.ndjson"), OFFICE_STARTED_FILE: join(data, "started"), OFFICE_TEST_MCP_PORT: MCP, OFFICE_QUOTA_FILE: quotaFile, OFFICE_FEED_FILE: feedFile } });
  office.stdout.once("data", resolve);
});
const stopOffice = () => new Promise((resolve) => { office.once("exit", resolve); office.kill(); });

before(async () => { await new Promise((r) => fake.listen(MCP, "127.0.0.1", r)); await startOffice(); });
after(async () => { await stopOffice(); fake.closeAllConnections(); fake.close(); rmSync(data, { recursive: true, force: true }); });

test("starts as a labelled demo", async () => {
  const s = (await call("/api/state")).json();
  assert.deepEqual(s.health, {lastRefresh:null, status:"demo"});
  assert.deepEqual(s.approvalsWaiting, {count:0,names:[]});
  assert.equal(s.mcpApps, null); assert.equal(s.mode, "demo"); assert.equal(s.agents.length, 13);
});
test("quota and credits come only from a valid reading", async () => {
  const quota = async (value) => { if (value !== undefined) writeFileSync(quotaFile, typeof value === "string" ? value : JSON.stringify(value)); return (await call("/api/state")).json().quota; };
  const readAt = new Date(Date.now() - 60000).toISOString(), at = Date.parse(readAt), resetsAt = "2030-01-01T00:00:00.000Z";
  const good = { window: "5 hours", models: "Gemini Models", percentLeft: 0, resetsAt };
  assert.equal(await quota(), null, "no file, no numbers");
  assert.equal(await quota("{ half a fi"), null);
  assert.deepEqual(await quota("null"), { readAt: null, accounts: [], credits: null });
  assert.deepEqual(await quota({ accounts: [{ provider: "claude", windows: [good] }], credits: { balance: 9 } }), { readAt: null, accounts: [], credits: null }, "without a time it can't be trusted");
  assert.deepEqual(await quota({ readAt: new Date(Date.now() + 9e6).toISOString(), accounts: [{ provider: "claude", windows: [good] }] }), { readAt: null, accounts: [], credits: null }, "a time to come");
  const bad = [{ ...good, percentLeft: 120 }, { ...good, percentLeft: "50" }, { ...good, percentLeft: null }, { ...good, window: 5 }, null];
  assert.deepEqual(await quota("\uFEFF" + JSON.stringify({ readAt, accounts: [{ provider: "claude", providerAccountId: "secret-id", windows: [good, ...bad] }, { windows: [good] }, null], credits: { balance: -1, readAt } })),
    { readAt: at, accounts: [{ provider: "claude", windows: [{ window: "5 hours", models: "Gemini Models", left: 0, resetsAt: Date.parse(resetsAt) }] }], credits: null });
  assert.deepEqual((await quota({ credits: { balance: 0.25, readAt } })).credits, { balance: 0.25, readAt: at });
  rmSync(quotaFile);
});
test("the shared limits file counts from the time it was written", async () => {
  const quota = async () => (await call("/api/state")).json().quota, resetsAt = "2030-01-01T00:00:00.000Z";
  writeFileSync(quotaFile, JSON.stringify({ readAt: new Date(Date.now() - 9e6).toISOString(), accounts: [] }));
  writeFileSync(feedFile, JSON.stringify({ accounts: [{ provider: "claude", windows: [{ window: "weekly", percentLeft: 33, resetsAt }] }], credits: { balance: 10 } }));
  const first = await quota();
  assert.ok(Math.abs(first.readAt - Date.now()) < 5000);
  assert.deepEqual(first.accounts, [{ provider: "claude", windows: [{ window: "weekly", models: "", left: 33, resetsAt: Date.parse(resetsAt) }] }]);
  assert.deepEqual(first.credits, { balance: 10, readAt: first.readAt });
  writeFileSync(feedFile, '{ "accounts": [');
  assert.deepEqual(await quota(), first, "half a file keeps the last reading and its time");
  rmSync(feedFile);
  assert.deepEqual((await quota()).accounts, [], "without the file the office uses quota.json again");
  rmSync(quotaFile);
});
test("the demo lead hands a message to an agent", async () => {
  assert.equal((await call("/api/post", { channelId: "demo-channel", text: "make a poster image", requestId: "demo-post-1" })).status, 200);
  await new Promise((r) => setTimeout(r, 1600));
  const { channel } = (await call("/api/state")).json(), given = channel.messages.at(-1);
  assert.equal(given.kind, "assign"); assert.equal(given.authorId, channel.leadId); assert.equal(given.toId, "demo-Gemini-Neon");
  assert.equal(channel.work["demo-Gemini-Neon"], "running");
});
test("blocks other websites and unknown paths", async () => {
  assert.equal((await call("/api/state", null, { host: "evil.example" })).status, 403);
  assert.equal((await call("/api/state", null, { origin: "https://evil.example" })).status, 403);
  assert.equal((await call("/api/send", {}, { "x-office": "" })).status, 403);
  assert.equal((await call("/../server.mjs")).status, 404);
  assert.equal((await call("/api/constructor", {})).status, 404);
});
test("refuses bad keys without saving them", async () => {
  for (const body of [{ key: "short" }, { key: "x".repeat(43) }])
    assert.notEqual((await call("/api/connect", body)).status, 200);
  assert.equal(existsSync(join(data, "connection.json")), false);
});
test("connects only to OpenBot on this computer, shows live agents and never returns the key", async () => {
  assert.equal((await call("/api/connect", { url: "http://10.0.0.5/mcp", key: `Bearer ${KEY}` })).status, 200);
  const res = await call("/api/state"); const s = res.json();
  assert.equal(s.health.status, "ok"); assert.ok(s.health.lastRefresh > 0);
  assert.equal(s.mode, "live"); assert.deepEqual(s.agents.map((a) => [a.name, a.busy]), [["Claude-Opus", true]]);
  assert.ok(!res.text.includes(KEY));
});
test("apps return only enabled names and status, or null if unavailable", async t => {
  const apps = async () => (await call("/api/state")).json().mcpApps;
  assert.equal(await apps(), null);
  for (const file of ["/agents.js", "/agents.css"]) assert.equal((await call(file)).status, 200);
  const Database = process.getBuiltinModule?.("node:sqlite")?.DatabaseSync;
  if (!Database) return t.skip("SQLite unavailable");
  const dir = join(data, "OpenBot");
  mkdirSync(dir, { recursive: true });
  const db = new Database(join(dir, "openbot.db"));
  try {
    db.exec("CREATE TABLE projection_mcp_servers(name, enabled, position, headers_json)");
    await stopOffice(); await startOffice(); // clear the short app cache
    assert.deepEqual(await apps(), []);
    db.exec("INSERT INTO projection_mcp_servers VALUES ('A',1,2,'hidden'),('B',0,1,'hidden'),('C',1,0,'hidden')");
    await stopOffice(); await startOffice();
    assert.deepEqual(await apps(), [{name:"C",status:"enabled"}, {name:"A",status:"enabled"}]);
  } finally { db.close(); }
});
let threadId;
test("a dropped reply is retried without a second task", async () => {
  dropNext = 1;
  const body = { agentId: "agent-1", text: "hello", requestId: "request-0001" };
  const sent = await call("/api/send", body); assert.equal(sent.status, 200);
  threadId = sent.json().threadId;
  assert.equal((await call("/api/send", body)).json().threadId, threadId);
  assert.equal(starts, 1);
});
test("shows an agent that needs a person, then its answer", async () => {
  tasks.get("request-0001").state = "waiting_for_person";
  const pending = await fresh();
  assert.equal(pending.agents[0].waiting, true);
  assert.equal(pending.taskList.find(t => t.id === "direct:request-0001").needsYou, true);
  Object.assign(tasks.get("request-0001"), { state: "completed", answer: "done" });
  const s = await fresh();
  assert.deepEqual(s.taskList.filter(t => t.id === "direct:request-0001").map(t => [t.title,t.state,t.needsYou,t.doneAt]), [["hello","done",false,null]]);
  assert.equal(s.threads[0].messages[0].answer, "done"); assert.equal(s.agents[0].waiting, false);
});
test("continues the same task", async () => {
  assert.equal((await call("/api/send", { agentId: "agent-1", threadId, text: "more", requestId: "request-0002" })).status, 200);
  const s = (await call("/api/state")).json();
  assert.equal(s.threads.length, 1); assert.equal(s.threads[0].messages.length, 2);
});
test("explains OpenBot's refusals", async () => {
  refuse = "rate_limited";
  const res = await call("/api/send", { agentId: "agent-1", text: "x", requestId: "request-0003" });
  refuse = null;
  assert.equal(res.status, 400); assert.match(res.json().error, /hourly/);
});
test("keeps the connection and tasks after a restart", async () => {
  await stopOffice(); await startOffice();
  const s = (await call("/api/state")).json();
  assert.equal(s.mode, "live"); assert.equal(s.threads[0].messages.length, 2);
  assert.equal(s.taskList.filter(t => t.id === "direct:request-0001" && t.state === "done").length, 1);
});
test("shows a revoked key as a problem", async () => {
  const previous = (await call("/api/state")).json().health.lastRefresh;
  revoked = true; const s = await fresh(); revoked = false;
  assert.deepEqual(s.health, {lastRefresh:previous, status:"offline"});
  assert.match(s.error, /key/);
});
const until = async (check) => { for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(check()); };
const send = (requestId, extra = {}) => call("/api/send", { agentId: "agent-1", text: requestId, requestId, ...extra });
const find = async (requestId) => (await call("/api/state")).json().threads.flatMap((t) => t.messages.map((m) => ({ ...m, thread: t.id }))).filter((m) => m.requestId === requestId);
const channel = async () => (await fresh()).channel;
test("serves the 3D files and nothing else from the folder", async () => {
  for (const path of ["/office3d.js", "/vendor/three.module.js", "/vendor/three.core.js"]) assert.equal((await call(path)).status, 200);
  for (const path of ["/vendor/", "/vendor/three-LICENSE.txt", "/vendor/..%2f..%2fserver.mjs", "/vendor/constructor"]) assert.equal((await call(path)).status, 404);
});
test("shows the channel, its lead, hand-offs and work without private reasoning", async () => {
  room = []; const add = (...m) => room.push(said(...m));
  add(U(1), "You", "please fix it"); add(U(2), "Claude-Opus", "Assigned to Claude-Opus.");
  add("a:thought:1", "Claude-Opus", "SECRET-THOUGHT", "t1"); add("a:reasoning", "Claude-Opus", "SECRET-THOUGHT", "t1");
  add("a:narration:1", "Claude-Opus", "looking", "t1"); add("channel-result-1", "Claude-Opus", "fixed", "t1");
  add("msg_1", "Claude-Opus", "short answer", "t2"); add("question-prompt:1", "Claude-Opus", "Which one?", "t3");
  roomTasks = [{ id: "t1", ownerAgentId: "agent-1", state: "completed", parentTaskId: null }, { id: "t2", ownerAgentId: "agent-1", state: "completed", parentTaskId: null }, { id: "t3", ownerAgentId: "agent-1", state: "running", parentTaskId: null }];
  const c = await channel();
  const cards = (await (await call("/api/state")).json()).taskList;
  assert.equal(cards.find(t => t.id.endsWith(":t3")).needsYou, true);
  assert.ok(!JSON.stringify(cards).includes("SECRET"));
  assert.equal(c.leadId, "agent-1"); assert.ok(!JSON.stringify(c).includes("SECRET"));
  assert.deepEqual(c.messages.map((m) => m.kind), ["person", "assign", "note", "reply", "reply", "question"]);
  assert.equal(c.messages[1].toId, "agent-1"); assert.deepEqual(c.work, { "agent-1": "asking" });
  roomTasks = [{ id: "t4", ownerAgentId: "agent-1", state: "waiting", parentTaskId: null }, { id: "t5", ownerAgentId: "agent-9", state: "running", parentTaskId: "t4" }];
  assert.deepEqual((await channel()).work, { "agent-1": "team", "agent-9": "running" });
  roomTasks = [];
});
test("shows agent-to-agent hand-offs, answers and discussions", async () => {
  const now = (m) => ({ ...m, createdAt: new Date().toISOString() });
  team = true; room = [];
  room.push(now(said(U(1), "You", "Note: build it"))); room.push(now(said(U(2), "Claude-Opus", "Codex-Astra: please review it", "p")));
  roomTasks = [{ id: "p", ownerAgentId: "agent-1", state: "waiting", parentTaskId: null }, { id: "c", ownerAgentId: "agent-3", state: "running", parentTaskId: "p" }];
  let c = await channel();
  assert.deepEqual(c.messages.map((m) => [m.kind, m.toId]), [["person", null], ["handoff", "agent-3"]]);
  assert.deepEqual(c.meetings, []); // giving work is not a discussion yet
  room.push(now(said("channel-result-2", "Codex-Astra", "Two problems: see below", "c"))); roomTasks[1].state = "completed";
  c = await channel();
  assert.deepEqual([c.messages[2].kind, c.messages[2].toId], ["reply", "agent-1"]);
  assert.deepEqual(c.meetings.map((ids) => ids.sort()), [["agent-1", "agent-3"]]);
  roomTasks[0].state = "completed"; assert.deepEqual((await channel()).meetings, []); // the work is done
  roomTasks[0].state = "running"; for (const m of room) m.createdAt = "2026-12-29T00:00:00.000Z";
  assert.deepEqual((await channel()).meetings, []); // they talked long ago
  team = false; room = []; roomTasks = [];
});
const post = (requestId, extra = {}) => call("/api/post", { channelId: "channel-1", text: requestId, requestId, ...extra });
test("a message without a name goes to the lead, a named one to that agent", async () => {
  assert.equal((await post("post-to-lead")).status, 200);
  assert.deepEqual(Object.keys(posted.get("post-to-lead")).sort(), ["channelId", "requestId", "text"]);
  await post("post-to-agent", { recipientAgentId: "agent-1", replyToMessageId: U(1) });
  assert.equal(posted.get("post-to-agent").recipientAgentId, "agent-1"); assert.equal(posted.get("post-to-agent").replyToMessageId, U(1));
  assert.equal((await post("post-stranger", { recipientAgentId: "agent-2" })).status, 400);
  assert.equal((await post("post-elsewhere", { channelId: "channel-2" })).status, 400);
  assert.equal(posted.size, 2);
});
test("an unconfirmed channel message survives a restart and is posted once", async () => {
  const before = room.length; dropNext = 2;
  await post("post-lost"); await stopOffice(); await startOffice();
  assert.deepEqual((await channel()).pending.map((p) => [p.requestId, p.state]), [["post-lost", "unconfirmed"]]);
  await call("/api/post", { requestId: "post-lost", text: "post-lost" });
  assert.equal(room.length, before + 1); assert.deepEqual((await channel()).pending, []);
  dropNext = 2; await post("post-hidden"); await call("/api/forget", { requestId: "post-hidden" });
  assert.deepEqual((await channel()).pending, []);
});
test("a refused channel message is explained and not kept", async () => {
  refuse = "access_denied"; const res = await post("post-refused"); refuse = null;
  assert.match(res.json().error, /not allowed/); assert.deepEqual((await channel()).pending, []);
});
test("a message written under another key is not sent", async () => {
  const size = posted.size, before = starts;
  assert.equal((await post("post-stale", { connectionId: "other" })).status, 409);
  assert.equal((await call("/api/send", { connectionId: "other", agentId: "agent-1", text: "x", requestId: "send-stale" })).status, 409);
  assert.equal(posted.size, size); assert.equal(starts, before);
});
test("loads earlier channel messages", async () => {
  room = []; for (let i = 0; i < 60; i++) room.push(said(U(i), "You", `m${i}`));
  const c = await channel(); assert.equal(c.messages.length, 50); assert.equal(c.older, 11); assert.equal(c.newest, 60);
  const page = (await call("/api/older", { channelId: "channel-1", before: c.older })).json();
  assert.equal(page.messages.length, 10); assert.equal(page.older, null);
});
test("a key without channels still shows the agents", async () => {
  noChannels = true; await stopOffice(); await startOffice();
  const s = (await call("/api/state")).json(); noChannels = false;
  assert.equal(s.health.status, "degraded");
  assert.equal(s.agents.length, 1); assert.equal(s.error, null); assert.equal(s.channel, null); assert.match(s.channelsError, /channel/);
  await stopOffice(); await startOffice();
});
test("two sends of one request make one task", async () => {
  const before = starts;
  await Promise.all([send("request-same"), send("request-same")]);
  assert.equal(starts, before + 1); assert.equal((await find("request-same")).length, 1);
});
test("an unconfirmed task survives a restart and does not start twice", async () => {
  const before = starts; dropNext = 2;
  assert.equal((await send("request-lost")).status, 200);
  await stopOffice(); await startOffice();
  const [m] = await find("request-lost"); assert.equal(m.state, "unconfirmed");
  assert.equal((await send("request-more", { threadId: m.thread })).status, 400);
  await send("request-lost");
  assert.notEqual((await find("request-lost"))[0].state, "unconfirmed"); assert.equal(starts, before + 1);
});
test("a stop in the middle of sending keeps the request", async () => {
  await fresh(); holdNext = true; hold = null;
  const sending = send("request-stop").catch(() => {});
  await until(() => hold); await stopOffice(); await sending; hold(); await startOffice();
  assert.equal((await find("request-stop"))[0].state, "unconfirmed");
  await send("request-stop");
});
test("shows an unreadable reply and still checks more than 20 open tasks", async () => {
  for (let i = 0; i < 25; i++) await send(`request-bulk-${i}`);
  const receipts = Array.from({ length: 25 }, (_, i) => tasks.get(`request-bulk-${i}`).receipt);
  broken = new Set(receipts); seenRefs.clear();
  await fresh(); await fresh(); await fresh();
  assert.equal((await call("/api/state")).json().health.status, "degraded");
  for (const r of receipts) assert.ok(seenRefs.has(r));
  assert.match((await find("request-bulk-3"))[0].problem, /can't find/);
  broken = new Set(); await fresh(); await fresh();
  assert.equal((await call("/api/state")).json().health.status, "ok");
  assert.equal((await find("request-bulk-3"))[0].problem, null);
});
test("a connect that finishes after Remove key does not bring the key back", async () => {
  await fresh(); holdNext = true; hold = null;
  const connecting = call("/api/connect", { key: KEY });
  await until(() => hold); await call("/api/disconnect", {}); hold();
  assert.equal((await connecting).status, 400);
  assert.equal(existsSync(join(data, "connection.json")), false);
});
test("a send that ends after the key changed stays out of the new list", async () => {
  await call("/api/connect", { key: KEY }); await call("/api/state");
  holdNext = true; hold = null;
  const sending = send("request-switch");
  await until(() => hold); await call("/api/disconnect", {}); await call("/api/connect", { key: KEY }); hold();
  assert.match((await sending).json().error, /connection changed/);
  assert.equal((await find("request-switch")).length, 0);
});
test("disconnect deletes the key", async () => {
  assert.ok(readFileSync(join(data, "connection.json"), "utf8").includes(KEY));
  await call("/api/disconnect", {});
  assert.equal(existsSync(join(data, "connection.json")), false);
  assert.equal((await call("/api/state")).json().mode, "demo");
});
