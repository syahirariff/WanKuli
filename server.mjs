// Wan Sdn Bhd: a small local server between the office page and OpenBot's MCP access.
// The API key stays here. It is never sent to the page. No packages needed (Node 18+).
import { createServer, request as httpRequest } from "node:http";
import { readFile } from "node:fs/promises";
import { lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { approvalWatch } from "./approvals.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.OFFICE_PORT || 4317);
const DATA = process.env.OFFICE_DATA_DIR || join(process.env.LOCALAPPDATA || here, "OpenBotOffice");
// The key only ever goes to OpenBot on this computer. The port differs in tests only.
const MCP_URL = `http://127.0.0.1:${Number(process.env.OFFICE_TEST_MCP_PORT || 28418)}/mcp`;
const FINAL = new Set(["completed", "interrupted", "cancelled", "failed"]);
const MAX_THREADS = 200;
// Files the user adds to a message. They stay on this computer, in the folder all agents can read, and the message names the path.
const FILES = process.env.OFFICE_FILES_DIR || join(here, "..", "Transfers", "office");
const MAX_FILE = 25 * 1024 * 1024;
// Agents put pictures for the user here. A message that names one shows it.
const SHARED = process.env.OFFICE_SHARED_DIR || join(here, "..");
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
// Only these are shown in the page. Everything else is a download, so a file can never run here as a page.
const PICTURES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp" };

// Logs that Codex and OpenBot keep on this computer. They show when a Codex agent waits for an approval. Only read, see approvals.mjs.
const LOGS = join(process.env.APPDATA || here, "OpenBot");
const approvals = approvalWatch({
  sessions: process.env.OFFICE_CODEX_DIR || join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions"),
  trace: process.env.OFFICE_TRACE_FILE || join(LOGS, "logs", "trace.ndjson"),
  started: process.env.OFFICE_STARTED_FILE || join(LOGS, "lockfile"),
});

mkdirSync(DATA, { recursive: true });
const readJson = (name, fallback) => {
  try { return JSON.parse(readFileSync(join(DATA, name), "utf8")); } catch { return fallback; }
};
// Plan quota and credits. OpenBot's MCP access for apps gives no such numbers to this server, only an agent can read them.
// So an agent writes what openbot.read_usage (and the balance of openbot.list_media_models) says into quota.json:
// { "readAt": ISO time, "accounts": [as in read_usage], "credits": { "balance": number, "readAt": ISO time } }
// No file, or a part that can't be right, means "no data" on the page. Nothing is guessed here.
const QUOTA = process.env.OFFICE_QUOTA_FILE || join(here, "quota.json");
// An hourly routine of an agent writes the same numbers, without times, to the folder that all agents share:
// { "accounts": [as in read_usage], "credits": { "balance": number } }. The time of the file is the time of the reading, so no agent has to know the clock.
const FEED = process.env.OFFICE_FEED_FILE || (process.env.OFFICE_QUOTA_FILE ? null : join(here, "..", "..", "..", "Shared", "office-limits.json"));
const readFeed = (path) => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
let lastFeed = null; // kept while the file is being written
function feed() {
  if (!FEED) return null;
  try {
    const file = readFeed(FEED), readAt = statSync(FEED).mtime.toISOString();
    if (Array.isArray(file?.accounts)) lastFeed = { readAt, accounts: file.accounts, credits: { balance: file.credits?.balance, readAt } };
  } catch (error) { if (error.code === "ENOENT") lastFeed = null; }
  return lastFeed;
}
function quota() {
  let file = feed();
  if (!file) try { file = readFeed(QUOTA); } catch { return null; }
  const time = (value) => { const at = typeof value === "string" ? Date.parse(value) : NaN; return Number.isFinite(at) ? at : null; };
  const past = (value) => { const at = time(value); return at && at < Date.now() + 300000 ? at : null; };
  const word = (value) => typeof value === "string" ? value.slice(0, 40) : "";
  const readAt = past(file?.readAt), creditsAt = past(file?.credits?.readAt), balance = file?.credits?.balance;
  const accounts = readAt && Array.isArray(file.accounts) ? file.accounts.slice(0, 8).filter((a) => word(a?.provider) && Array.isArray(a.windows)).map((a) => ({
    provider: word(a.provider),
    windows: a.windows.slice(0, 8).filter((w) => word(w?.window) && Number.isFinite(w.percentLeft) && w.percentLeft >= 0 && w.percentLeft <= 100)
      .map((w) => ({ window: word(w.window), models: word(w.models), left: w.percentLeft, resetsAt: time(w.resetsAt) })),
  })) : [];
  return { readAt, accounts, credits: creditsAt && Number.isFinite(balance) && balance >= 0 ? { balance, readAt: creditsAt } : null };
}
const saveJson = (name, value) => {
  const path = join(DATA, name);
  writeFileSync(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
};

let connection = readJson("connection.json", null); // { key }
// Names the key in use without showing it. The page sends it back, so a message written under one key never goes out under another.
const connectionId = () => connection ? createHash("sha256").update(`office ${connection.key}`).digest("hex").slice(0, 16) : "demo";
const checkConnection = (id) => { if (id !== connectionId()) throw new OfficeError("The connection changed since you wrote this. Check in OpenBot that it was not sent already, then send it again.", { status: 409 }); };
let threads = readJson("threads.json", []);
// The office stopped while these were on their way.
for (const thread of threads) for (const message of thread.messages) if (message.state === "sending") message.state = "unconfirmed";
let posts = readJson("posts.json", []); // channel messages OpenBot has not confirmed yet
for (const post of posts) post.state = "unconfirmed";
let live = { at: 0, agents: [], error: null };
let usage = { at: 0, value: null };
let channels = { at: 0, list: [], error: null };
let rooms = new Map(); // channel id -> what was last read from it

class OfficeError extends Error {
  constructor(message, { status = 400, retry = false, unsure = retry } = {}) { super(message); Object.assign(this, { status, retry, unsure }); }
}

const MESSAGES = {
  access_denied: "This key is not allowed to do that. Create a new connection with the right permissions.",
  not_found: "OpenBot can't find that agent or task with this key. Check which agents the key includes.",
  rate_limited: "The hourly task limit of this key is reached. Try again later.",
  concurrency_limited: "Too many tasks are running at once for this key. Wait for one to finish.",
  budget_limited: "The spending limit of this key is reached.",
  waiting_for_person: "This agent is waiting for your answer. Open the task in OpenBot first.",
  outcome_unknown: "OpenBot can't confirm if that message was received. Check the agent's chat before sending it again.",
  request_conflict: "That message clashes with an earlier one. Send it again.",
  operation_failed: "OpenBot could not do that. Its log on this computer has the details.",
};

// One MCP request. OpenBot's endpoint is stateless, so each call stands alone.
// node:http is used because OpenBot refuses requests that carry a browser Origin header.
function mcp({ key }, method, params) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: randomUUID(), method, params });
    const req = httpRequest(MCP_URL, {
      method: "POST",
      timeout: 20000,
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
        authorization: `Bearer ${key}`,
        "content-length": Buffer.byteLength(body),
      },
    }, (res) => {
      const chunks = [];
      let size = 0;
      res.on("data", (chunk) => {
        size += chunk.length;
        if (size > 8 * 1024 * 1024) req.destroy(new Error("reply too large")); else chunks.push(chunk);
      });
      res.on("error", () => reject(new OfficeError("The connection to OpenBot dropped.", { status: 502, retry: true })));
      res.on("end", () => {
        if (res.statusCode === 401) return reject(new OfficeError("OpenBot did not accept the key. It may be mistyped or revoked.", { status: 502 }));
        if (res.statusCode !== 200) return reject(new OfficeError(`OpenBot answered with error ${res.statusCode}. Try again.`, { status: 502, retry: res.statusCode >= 500 || res.statusCode === 429 }));
        try {
          let text = Buffer.concat(chunks).toString("utf8");
          if ((res.headers["content-type"] || "").includes("event-stream"))
            text = text.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).filter(Boolean).at(-1);
          const message = JSON.parse(text);
          if (message.error) return reject(new OfficeError("OpenBot did not understand the request. Its version may be too old.", { status: 502 }));
          resolve(message.result);
        } catch { reject(new OfficeError("OpenBot's reply could not be read. Try again.", { status: 502, unsure: true })); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", () => reject(new OfficeError("Can't reach OpenBot. Check that it is running and that MCP access has a connection.", { status: 502, retry: true })));
    req.end(body);
  });
}

async function tool(name, args = {}, to = connection) {
  const result = await mcp(to, "tools/call", { name, arguments: args });
  if (result?.isError) {
    const [code, detail] = (result.content || []).map((item) => item.text);
    throw new OfficeError(code === "provider_unavailable" ? detail || "This agent's AI provider can't start." : MESSAGES[code] || "OpenBot refused the request.", { unsure: ["outcome_unknown", "operation_failed"].includes(code) });
  }
  try { return result?.structuredContent ?? JSON.parse(result?.content?.[0]?.text ?? "{}"); }
  catch { throw new OfficeError("OpenBot returned unreadable data.", { status: 502, unsure: true, retry: true }); }
}

// Channels: OpenBot itself keeps the messages, the lead and the hand-offs. The office only shows them.
const DONE = new Set(["completed", "failed", "cancelled"]);
function cleanMessages(list, agents, tasks) {
  const names = new Map(agents.map((agent) => [agent.name, agent.id]));
  const parent = new Map(tasks.map((t) => [t.id, t.parentTaskId])), owner = new Map(tasks.map((t) => [t.id, t.ownerAgentId]));
  const messages = list.flatMap((m) => {
    if (/:(thought|reasoning)(:|$)/.test(m.id)) return []; // private reasoning is not shown
    const authorId = names.get(m.author) ?? null;
    const files = m.id.startsWith("agent-attachments:");
    const text = (m.text || "").trim();
    if (!text && !files) return [];
    const assigned = authorId && text.match(/^Assigned to (.{1,80}?)\.?$/);
    // "Codex-Astra: please check this" is how one agent gives work to another.
    const named = authorId && !assigned && text.match(/^([^:\n]{1,80}): /)?.[1], told = named && named !== m.author ? names.get(named) : null;
    // The answer to such a task goes back to the agent that asked for it.
    const asker = owner.get(parent.get(m.taskId)), isReply = /^(channel-result|[0-9a-f]{8}-[0-9a-f-]{27}$)/.test(m.id);
    const kind = !authorId ? "person" : files && !text ? "files" : assigned ? "assign" : m.id.startsWith("question-prompt:") ? "question"
      : isReply ? told ? "handoff" : "reply" : "note"; // everything else is progress talk
    const toId = kind === "assign" ? names.get(assigned[1]) ?? null : kind === "handoff" ? told : kind === "reply" && asker !== authorId ? asker ?? null : null;
    return [{ id: m.id, sequence: m.sequence, author: m.author, authorId, toId, kind, text, taskId: m.taskId ?? null, replyTo: m.replyToMessageId ?? null, at: Date.parse(m.createdAt) || null }];
  });
  // Some tasks end without a separate result. Their last message is the answer.
  for (const task of tasks) if (task.state === "completed") {
    const own = messages.filter((m) => m.taskId === task.id && m.authorId);
    if (own.length && !own.some((m) => m.kind === "reply") && own.at(-1).kind === "note") own.at(-1).kind = "reply";
  }
  return messages;
}
// What each agent is doing in this channel, from the channel's own task list.
function channelWork(tasks, messages) {
  const open = tasks.filter((t) => !DONE.has(t.state)), work = {};
  const rank = { running: 4, waiting: 3, queued: 2, paused: 1 };
  for (const task of open) {
    if (!task.ownerAgentId || !rank[task.state]) continue;
    const asks = messages.findLast((m) => m.taskId === task.id)?.kind === "question";
    const state = asks ? "asking" : task.state !== "waiting" ? task.state : open.some((t) => t.parentTaskId === task.id) ? "team" : "retry";
    const old = work[task.ownerAgentId];
    const level = asks ? 5 : rank[task.state];
    if (!old || level > old.rank) work[task.ownerAgentId] = { rank: level, state };
  }
  return Object.fromEntries(Object.entries(work).map(([id, { state }]) => [id, state]));
}
// A discussion: agents that wrote to each other in the last minutes, both ways or three and more together, with the work still open.
const TALK_TIME = 150000;
function channelMeetings(tasks, messages, now = Date.now()) {
  const talks = messages.filter((m) => ["handoff", "reply"].includes(m.kind) && m.authorId && m.toId && now - m.at < TALK_TIME);
  const groups = [];
  for (const { authorId, toId } of talks) {
    const joined = groups.filter((g) => g.has(authorId) || g.has(toId)), all = new Set([authorId, toId, ...joined.flatMap((g) => [...g])]);
    for (const g of joined) groups.splice(groups.indexOf(g), 1);
    groups.push(all);
  }
  const both = (g) => talks.some((a) => g.has(a.authorId) && talks.some((b) => b.authorId === a.toId && b.toId === a.authorId));
  return groups.filter((g) => (g.size > 2 || both(g)) && tasks.some((t) => !DONE.has(t.state) && g.has(t.ownerAgentId))).map((g) => [...g]);
}
// Concurrent tabs share one channel poll per connection, including on retries.
let channelPoll;
function loadChannels(current) {
  if (channelPoll?.current === current) return channelPoll.promise;
  const promise = refreshChannels(current).finally(() => {
    if (channelPoll?.promise === promise) channelPoll = null;
  });
  channelPoll = { current, promise };
  return promise;
}
async function refreshChannels(current) {
  if (channels.retryAt > Date.now()) return;
  if (Date.now() - channels.at < 30000) return;
  let next;
  try {
    const { channels: list = [] } = await tool("list_channels", {}, current);
    next = { at: Date.now(), error: null, list: list.map((c) => ({ id: c.id, name: c.name, title: c.title || "", leadId: c.leadAgentId ?? null, memberIds: (c.members || []).map((m) => m.agentId) })) };
  } catch (error) {
    next = error.retry ? { ...channels, retryAt: Date.now() + 3000, error: error.message } : { at: Date.now(), list: [], error: "This key can't open channels. Create a connection that includes the channel permission and every agent in the channel." };
  }
  if (connection === current) channels = next;
}
async function readRoom(id, agents, current = connection, before) {
  const page = await tool("read_channel", { channelId: id, limit: 50, ...(before ? { beforeSequence: before } : {}) }, current);
  return { messages: cleanMessages(page.messages || [], agents, page.tasks || []), older: page.olderCursor ?? null, newest: Math.max(0, ...(page.messages || []).map((m) => m.sequence)), tasks: page.tasks || [] };
}
function loadRoom(id, current) {
  let room = rooms.get(id);
  if (!room) rooms.set(id, (room = { at: 0, messages: [], older: null, newest: 0, work: {}, tasks: [], error: null }));
  if (Date.now() - room.at < 2500) return;
  return (room.loading ??= (async () => {
    try {
      const page = await readRoom(id, live.agents, current);
      Object.assign(room, { messages: page.messages, older: page.older, newest: page.newest, work: channelWork(page.tasks, page.messages), tasks: page.tasks, error: null });
    } catch (error) { room.error = error.message; }
    room.at = Date.now();
  })().finally(() => { room.loading = null; }));
}

// Demo office, shown until a key is added.
const demoAgents = [
  ["Claude-Opus", "Lead developer"], ["Claude-Sonnet", "Second coder"], ["Claude-Haiku", "Channel lead"],
  ["Codex-Astra", "Assistant lead"], ["Codex-Sol", "Tester"], ["Codex-Terra", "Research"],
  ["Gemini-Neon", "Image and video"], ["Gemini-Helium", "Neon's helper"], ["OpenCode-Deepseek", "Small checks"],
  ["Zer-Deepseek", "Long drafts"], ["Zer-Qwen", "Sample data"], ["Zer-GLMUncen", "Only when asked"], ["Zer-DeepseekUncen", "Only when asked"],
].map(([name, title]) => ({ id: `demo-${name}`, name, title, description: "" }));
let demoThreads = [];
const demoId = (name) => `demo-${name}`;
const demoChannel = { id: "demo-channel", name: "General", title: "Sample channel", leadId: demoId("Claude-Haiku"), memberIds: demoAgents.map((a) => a.id) };
const demoStart = Date.now();
let demoPosts = [];
// The demo's lead picks by simple words. In the real office the lead agent decides.
function demoPick(text) {
  const rules = [[/image|video|poster|picture|logo/i, "Gemini-Neon"], [/test|check|bug/i, "Codex-Sol"], [/research|compare|proposal|slide/i, "Codex-Terra"], [/excel|sheet|data/i, "Claude-Sonnet"]];
  return demoId(rules.find(([words]) => words.test(text))?.[1] ?? "Claude-Opus");
}
function demoRoom() {
  const messages = [], work = {};
  const add = (id, name, kind, text, at, toId = null) => messages.push({ id, sequence: messages.length + 1, author: name, authorId: kind === "person" ? null : demoId(name), toId, kind, text, taskId: null, at });
  const run = (key, text, at, to, answer, quick) => {
    const age = Date.now() - at, name = demoAgents.find((a) => a.id === to).name;
    add(`${key}-ask`, "You", "person", text, at);
    if (age < 1500 && !quick) { work[demoChannel.leadId] = "running"; return; }
    add(`${key}-assign`, "Claude-Haiku", "assign", `Assigned to ${name}.`, at + 1500, to);
    if (age < 14000 && !quick) work[to] = "running"; else add(`${key}-reply`, name, "reply", answer, at + 14000);
  };
  run("sample", "Check the login page for bugs.", demoStart - 240000, demoId("Codex-Sol"), "This is a **sample reply**. In the real office, the agent's result shows here.", true);
  for (const post of demoPosts) run(post.requestId, post.text, post.at, post.to, "This is a **demo reply**. No agent was contacted. Connect OpenBot to give real tasks.");
  // A sample discussion, 45 seconds of every 90
  const meetings = (Date.now() - demoStart) % 90000 < 45000 ? [["Claude-Opus", "Codex-Astra", "Gemini-Neon", "Claude-Sonnet"].map(demoId)] : [];
  return { ...demoChannel, messages, older: null, newest: messages.length, work, meetings, error: null, pending: [] };
}
function demoState() {
  for (const thread of demoThreads) for (const message of thread.messages)
    if (!FINAL.has(message.state) && Date.now() - message.at > 5000)
      Object.assign(message, { state: "completed", answer: "This is a **demo reply**. No agent was contacted. Connect OpenBot to get real answers." });
  const room = demoRoom();
  const working = new Set(demoThreads.filter((t) => t.messages.some((m) => !FINAL.has(m.state))).map((t) => t.agentId));
  return {
    approvalsWaiting: { count: 0, names: [] }, health: { lastRefresh: null, status: "demo" },
    mcpApps: null, taskList: [], mode: "demo", connection: "demo", error: null, usage: null, quota: quota(), threads: demoThreads, channels: [demoChannel], channelsError: null, channel: room,
    agents: demoAgents.map((agent, index) => ({ ...agent, busy: working.has(agent.id) || room.work[agent.id] === "running" || [5, 7].includes(index), waiting: false })),
  };
}

let refreshing = null;
let connectTurn = 0;
const checked = new WeakMap(); // message -> when its result was last read
function resetLive() {
  live = { at: 0, agents: [], error: null };
  usage = { at: 0, value: null };
  refreshing = null;
  channels = { at: 0, list: [], error: null };
  rooms = new Map();
}
// Makes room by dropping the oldest finished conversations, never open ones.
function trim(list) {
  for (let i = list.length - 1; i > 0 && list.length > MAX_THREADS; i--)
    if (list[i].messages.every((m) => FINAL.has(m.state) || m.problem)) list.splice(i, 1);
}
function refresh() {
  if (Date.now() - live.at < 3000) return Promise.resolve();
  if (refreshing) return refreshing;
  const run = (async () => {
    const current = connection, list = threads;
    try {
      const agents = (await tool("list_agents", {}, current))?.agents;
      if (connection !== current) return;
      if (!Array.isArray(agents) || agents.some(a => typeof a?.id !== "string" || typeof a.name !== "string"))
        throw new OfficeError("OpenBot returned an invalid agent list.", { status: 502 });
      const lastRefresh = Date.now();
      // The ones not checked for the longest time go first, so each one gets its turn.
      const open = list.flatMap((thread) => thread.messages.filter((m) => m.receipt && !FINAL.has(m.state)))
        .sort((a, b) => (checked.get(a) || 0) - (checked.get(b) || 0));
      let changed = false, taskReadFailed = false;
      await Promise.all(open.slice(0, 20).map(async (message) => {
        checked.set(message, Date.now());
        let next;
        try {
          const result = await tool("get_task_result", { receipt: message.receipt }, current);
          if (typeof result?.state !== "string" || !result.state)
            throw new OfficeError("Missing task status.", { status: 502, retry: true });
          next = { state: result.state, doneAt: stamp(result.completedAt ?? result.finishedAt), answer: result.answer, files: (result.files || []).map(({ id, name, mimeType, size }) => ({ id, name, mimeType, size })), problem: null };
        } catch (error) {
          taskReadFailed = true;
          if (error.retry) return; // a short connection problem: the next check tries again
          next = { problem: error.message };
        }
        if (Object.keys(next).every((k) => JSON.stringify(message[k] ?? null) === JSON.stringify(next[k] ?? null))) return;
        Object.assign(message, next);
        changed = true;
      }));
      if (connection !== current) return;
      if (changed) saveJson("threads.json", list);
      if (Date.now() - usage.at > 60000) {
        const value = await tool("get_usage", {}, current).catch(() => null);
        if (connection !== current) return;
        usage = { at: Date.now(), value };
      }
      live = { at: Date.now(), lastRefresh, agents, taskReadFailed, error: null };
    } catch (error) {
      if (connection === current) live = { ...live, at: Date.now(), error: error instanceof OfficeError ? error.message : "The office can't save its task list on this computer." };
    }
  })().finally(() => { if (refreshing === run) refreshing = null; });
  return (refreshing = run);
}

// Keep only today's completions, scoped to the current connection.
// Observation day is distinct from a source-provided completion timestamp.
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
const stamp = v => typeof v === "number" && Number.isFinite(new Date(v).getTime()) ? v :
  typeof v === "string" ? Date.parse(v) || null : null;
function shortTitle(value) {
  if (typeof value !== "string") return "";
  // Prefer an explicit assignment over a preamble containing workspace paths.
  const text = value.split(/\nAttached local files:/i)[0];
  const assignment = text.match(/\b(?:you do|your task is|your part is)\s+([^.\n]+)/i);
  const label = (assignment?.[1] || text).replace(/\([^()\n]*(?:[A-Z]:\\|https?:\/\/)[^()\n]*\)/gi, "")
    .replace(/[A-Z]:\\[^\s]+/gi, "").replace(/\s+/g, " ").trim();
  return label.length > 100 ? label.slice(0,97).trimEnd() + "..." : label;
}
let journal = readJson("task-board.json", null);
let tracking = new Map();
function taskList(asking = new Map()) {
  const day = calendar.format(Date.now()), scope = connectionId();
  if (journal?.scope !== scope) tracking.clear();
  const allowed = new Set(channels.list.map(c => c.id));
  const saved = journal?.scope === scope && journal.day === day ? journal.items : [];
  const done = new Map(saved.map(item => [item.id, item]));
  const active = new Map();
  function record(id, agentId, source, title, at, finished, needsYou) {
    if (!agentId || !source) return;
    // Only work that was given before the approval was asked can be the work that waits for it.
    if (["running", "working"].includes(source) && (stamp(at) ?? 0) <= (asking.get(agentId) ?? -1)) needsYou = true;
    const prior = tracking.get(id) ?? done.get(id);
    const state = source === "completed" ? "done" :
      !needsYou && ["running", "working"].includes(source) ? "working" : "waiting";
    if (["cancelled", "failed", "interrupted"].includes(source)) {
      done.delete(id); tracking.delete(id); return;
    }
    const card = { id, agentId, title: shortTitle(title) || prior?.title || "", state,
      needsYou: state !== "done" && !!needsYou, at: stamp(at) ?? prior?.at ?? null,
      doneAt: state === "done" ? stamp(finished) ?? prior?.doneAt ?? null : null };
    if (state !== "done") {
      done.delete(id); active.set(id, card); tracking.set(id, card);
    } else {
      if (card.doneAt ? calendar.format(card.doneAt) === day :
        done.has(id) || prior?.state === "working" || prior?.state === "waiting" ||
        (card.at && calendar.format(card.at) === day)) done.set(id, card);
      tracking.delete(id);
    }
  }
  for (const [channel, room] of rooms) {
    if (!allowed.has(channel)) continue;
    for (const t of room.tasks) {
      const list = room.messages.filter(m => m.taskId === t.id);
      const request = room.messages.find(m => m.id === t.requestMessageId && !m.id.startsWith("question-prompt:"))
        ?? list.find(m => m.kind === "person" || m.kind === "assign")
        ?? (t.parentTaskId && room.messages.findLast(m => m.taskId === t.parentTaskId &&
          m.kind === "handoff" && m.toId === t.ownerAgentId && (!list.length || m.sequence < list[0].sequence)));
      const reply = list.findLast(m => m.authorId === t.ownerAgentId && m.kind === "reply");
      record("channel:" + channel + ":" + t.id, t.ownerAgentId, t.state, t.title || request?.text,
        t.createdAt ?? request?.at, t.completedAt ?? t.finishedAt ?? reply?.at,
        list.at(-1)?.kind === "question" || ["asking","waiting_for_person","problem"].includes(t.state));
    }
  }
  for (const thread of threads) for (const m of thread.messages)
    record("direct:" + m.requestId, thread.agentId, m.state, m.text, m.at, m.doneAt,
      m.problem || ["waiting_for_person","asking","problem","unconfirmed"].includes(m.state));
  const next = { scope, day, items: [...done.values()] };
  if (JSON.stringify(next) !== JSON.stringify(journal)) {
    try { saveJson("task-board.json", next); journal = next; }
    catch { console.warn("Unable to save today's task board"); }
  }
  return [...active.values(), ...next.items.filter(t => t.id.startsWith("direct:") || allowed.has(t.id.split(":")[1]))]
    .sort((a,b) => Number(b.needsYou) - Number(a.needsYou) || (b.doneAt ?? b.at) - (a.doneAt ?? a.at));
}

// The office key has no list_mcp_servers. OpenBot exposes enabled here,
// but no sign-in state. Never infer authentication or read connection details.
let appsCache;
function mcpApps() {
  if (!appsCache || Date.now() >= appsCache.until)
    appsCache = { value: readApps(), until: Date.now() + 10000 };
  return appsCache.value;
}
function readApps() {
  const Database = process.getBuiltinModule?.("node:sqlite")?.DatabaseSync;
  if (!Database || !process.env.APPDATA) return null;
  try {
    const db = new Database(join(LOGS, "openbot.db"), { readOnly: true });
    try {
      return db.prepare("SELECT name FROM projection_mcp_servers WHERE enabled = 1 ORDER BY position, name")
        .all().filter(row => typeof row.name === "string" && row.name.trim())
        .map(({ name }) => ({ name, status: "enabled" }));
    } finally { db.close(); }
  } catch {
    // Missing, locked or changed OpenBot database: unavailable differs from an empty list.
    return null;
  }
}

async function state(wanted) {
  if (!connection) return demoState();
  const current = connection;
  await Promise.all([refresh(), loadChannels(current)]);
  if (!connection) return demoState();
  const chosen = channels.list.find((c) => c.id === wanted) || channels.list[0] || null;
  if (chosen && connection === current) {
    await loadRoom(chosen.id, current);
    // Rotate through the other authorised channels without delaying chat.
    if (connection === current) {
      const other = channels.list.filter(c => c.id !== chosen.id && Date.now() - (rooms.get(c.id)?.at || 0) > 20000)
        .sort((a,b) => (rooms.get(a.id)?.at || 0) - (rooms.get(b.id)?.at || 0))[0];
      if (other) void loadRoom(other.id, current);
    }
  }
  if (!connection) return demoState();
  // Check after network reads, so an answer during a slow request takes effect immediately.
  const asking = await approvals();
  if (current !== connection) throw new OfficeError("Connection changed. Refresh the office.", { status: 409 });
  const visible = live.agents.filter(a => !a.deleting);
  const names = visible.filter(a => asking.has(a.id)).map(a => a.name);
  const room = chosen && rooms.get(chosen.id);
  // Keep the last successful agent timestamp even when a later poll fails.
  const health = {
    lastRefresh: live.lastRefresh ?? null,
    status: live.error ? "offline" : live.taskReadFailed || channels.error || room?.error || Date.now() - live.lastRefresh > 15000 ? "degraded" : "ok",
  };
  const waiting = new Set(threads.filter((t) => t.messages.some((m) => m.state === "waiting_for_person" && !m.problem)).map((t) => t.agentId));
  for (const id of asking.keys()) waiting.add(id);
  return {
    approvalsWaiting: { count: names.length, names }, health,
    mcpApps: mcpApps(), taskList: taskList(asking), mode: "live", connection: connectionId(), error: live.error, threads, channels: channels.list, channelsError: channels.error,
    channel: room ? { ...chosen, messages: room.messages, older: room.older, newest: room.newest, work: room.work, meetings: channelMeetings(room.tasks, room.messages), error: room.error, pending: posts.filter((p) => p.channelId === chosen.id).map(({ requestId, text, state, at }) => ({ requestId, text, state, at })) } : null,
    usage: Number.isFinite(usage.value?.runsPerHour) && Number.isFinite(usage.value.used) && { used: usage.value.used, limit: usage.value.runsPerHour },
    quota: quota(),
    agents: visible.map(({ id, name, title, description, busy }) => ({ id, name, title, description, busy: Boolean(busy), waiting: waiting.has(id) })),
  };
}

// The page names a file only by its id. The path always comes from here.
function findFile(id) {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  try {
    const dir = join(FILES, id);
    if (!lstatSync(dir).isDirectory()) return null;
    const entries = readdirSync(dir);
    if (entries.length !== 1) return null;
    const name = entries[0], path = join(dir, name), info = lstatSync(path);
    if (!info.isFile() || info.nlink !== 1 || info.size > MAX_FILE) return null;
    return { id, name, path };
  } catch { return null; }
}
// A picture in the shared folder, by its path. Nothing outside it and no other kind of file.
async function sharedPicture(value) {
  const local = path => process.platform === "win32" ? path.toLowerCase() : path;
  const inside = (path, root) => local(path).startsWith(local(root) + sep);
  try {
    const asked = resolve(String(value || ""));
    if (!inside(asked, resolve(SHARED))) return null; // checked first, so a network path is never opened
    const path = realpathSync(asked);
    if (!inside(path, realpathSync(SHARED)) || !PICTURES[extname(path).toLowerCase()]) return null;
    const info = statSync(path);
    if (!info.isFile() || info.nlink !== 1 || info.size > MAX_FILE) return null;
    return { name: basename(path), bytes: await readFile(path) };
  } catch { return null; }
}
// Windows does not allow some characters and names in a file name.
function safeName(value) {
  const clean = String(value || "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>:"/\\|?*]/g, "_").trim();
  const end = extname(clean).slice(0, 12), name = `${clean.slice(0, clean.length - extname(clean).length).slice(0, 90)}${end}`.replace(/[\ud800-\udfff]/gu, "_").replace(/[. ]+$/, "");
  return !name.trim() || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `file_${name}` : name;
}
// The text that goes to the agent, with OpenBot's own way to name attached files.
function compose(value, files, requestId) {
  if (files !== undefined && (!Array.isArray(files) || files.length > 10)) throw new OfficeError("Add at most 10 files to one message.");
  const found = (files || []).map(findFile);
  if (found.includes(null)) throw new OfficeError("A file is no longer here. Remove it and add it again.");
  const text = checkText(value, requestId, found.length > 0);
  return found.length ? `${text}\n\nAttached local files:\n${found.map((f) => `- ${f.name}: ${f.path}`).join("\n")}`.trim() : text;
}
function checkText(value, requestId, empty = false) {
  const text = String(value || "").trim();
  if (!text && !empty) throw new OfficeError("Write a task first.");
  if (text.length > 20000) throw new OfficeError("That task is too long. Keep it under 20,000 characters.");
  if (!/^[A-Za-z0-9-]{8,64}$/.test(requestId || "")) throw new OfficeError("Reload the page and try again.");
  return text;
}

const actions = {
  async connect({ key }) {
    const turn = ++connectTurn;
    const next = { key: String(key || "").trim().replace(/^Bearer\s+/i, "") };
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(next.key)) throw new OfficeError("That doesn't look like an OpenBot key. Copy it again from MCP access.");
    const { agents } = await tool("list_agents", {}, next);
    // Remove key, or a newer Connect, wins over an attempt that was still waiting.
    if (turn !== connectTurn) throw new OfficeError("This connection attempt was replaced or cancelled.");
    if (!agents?.length) throw new OfficeError("Connected, but this key has no agents. Create a new connection and select the agents.");
    // Receipts belong to one key, so an old key's threads can't be continued.
    if (connection?.key !== next.key) {
      if (posts.length) throw new OfficeError("Some channel messages are not confirmed yet. Select Try again or Hide on them before you change the key, or select Remove key first.");
      threads = [];
      posts = [];
      saveJson("threads.json", threads);
      saveJson("posts.json", posts);
      connection = next;
      saveJson("connection.json", connection);
    }
    resetLive();
    return { ok: true, agents: agents.length, connection: connectionId() };
  },
  async disconnect() {
    connectTurn++;
    connection = null;
    threads = [];
    posts = [];
    journal = null; tracking.clear();
    demoThreads = [];
    demoPosts = [];
    resetLive();
    for (const name of ["connection.json", "threads.json", "posts.json", "task-board.json"]) rmSync(join(DATA, name), { force: true });
    return { ok: true };
  },
  // Earlier messages of a channel.
  async older({ channelId, before }) {
    if (!connection) return { messages: [], older: null };
    if (!Number.isSafeInteger(before) || !channels.list.some((c) => c.id === channelId)) throw new OfficeError("Reload the page and try again.");
    const current = connection;
    const { messages, older } = await readRoom(channelId, live.agents, current, before);
    if (connection !== current) throw new OfficeError("Connection changed.", { status: 409 });
    return { messages, older };
  },
  // A message for a channel. Without a named agent, the channel's lead gets it and hands it out.
  async post({ connectionId: from, channelId, text, files, recipientAgentId, replyToMessageId, requestId }) {
    checkConnection(from);
    const current = connection, list = posts;
    let post = list.find((p) => p.requestId === requestId);
    if (!post) text = compose(text, files, requestId);
    if (post?.state === "sending") return { ok: true, confirmed: false };
    if (!post) {
      const channel = current ? channels.list.find((c) => c.id === channelId) : channelId === demoChannel.id && demoChannel;
      if (!channel) throw new OfficeError("That channel is not available with this key.");
      if (recipientAgentId && !channel.memberIds.includes(recipientAgentId)) throw new OfficeError("That agent is not in this channel.");
      if (!current) {
        if (!demoPosts.some((p) => p.requestId === requestId)) demoPosts.push({ requestId, text, at: Date.now(), to: recipientAgentId || demoPick(text) });
        return { ok: true, confirmed: true };
      }
      post = { requestId, channelId, text, recipientAgentId: recipientAgentId || undefined, replyToMessageId: replyToMessageId ? String(replyToMessageId) : undefined, at: Date.now() };
      list.push(post);
    }
    post.state = "sending";
    const remove = () => { const at = list.indexOf(post); if (at >= 0) list.splice(at, 1); };
    // Saved before it is sent, so a restart still knows the requestId.
    try { saveJson("posts.json", list); } catch (error) { remove(); throw error; }
    const { state: _state, at: _at, ...args } = post;
    const call = () => tool("post_channel_message", args, current);
    const moved = () => { if (connection !== current) throw new OfficeError("The connection changed while sending. Check the channel in OpenBot before you send it again."); };
    try {
      // The same requestId makes a retry safe: OpenBot does not post it twice.
      await call().catch((error) => { moved(); if (error.retry) return call(); throw error; });
      moved();
      remove();
    } catch (error) {
      moved();
      if (error instanceof OfficeError && !error.unsure) { remove(); saveJson("posts.json", list); throw error; }
      post.state = "unconfirmed";
    }
    saveJson("posts.json", list);
    live.at = 0;
    if (rooms.has(post.channelId)) rooms.get(post.channelId).at = 0;
    return { ok: true, confirmed: post.state !== "unconfirmed" };
  },
  // Hides a channel message that never got confirmed. It does not take anything back in OpenBot.
  async forget({ requestId }) {
    const at = posts.findIndex((p) => p.requestId === requestId && p.state !== "sending");
    if (at >= 0) posts.splice(at, 1);
    saveJson("posts.json", posts);
    return { ok: true };
  },
  async send({ connectionId: from, agentId, threadId, text, files, requestId }) {
    checkConnection(from);
    // The whole send stays with the connection and list it began with.
    const current = connection, list = current ? threads : demoThreads;
    let thread = list.find((t) => t.messages.some((m) => m.requestId === requestId));
    let message = thread?.messages.find((m) => m.requestId === requestId);
    if (message && message.state !== "unconfirmed") return { threadId: thread.id };
    if (message) message.state = "sending";
    else {
      text = compose(text, files, requestId);
      if (!current && !demoAgents.some((agent) => agent.id === agentId)) throw new OfficeError("That agent is not in the demo.");
      thread = threadId ? list.find((t) => t.id === threadId && t.agentId === agentId) : null;
      if (threadId && !thread) throw new OfficeError("That conversation is no longer here. Start a new task.");
      if (current && thread && !thread.taskRef) throw new OfficeError("The first message is not confirmed yet. Select Try again on it first.");
      message = { requestId, text, at: Date.now(), state: current ? "sending" : "queued", answer: null, files: [] };
      if (!thread) { thread = { id: randomUUID(), agentId, messages: [] }; list.unshift(thread); trim(list); }
      thread.messages.push(message);
    }
    if (!current) return { threadId: thread.id };
    const drop = () => {
      thread.messages.splice(thread.messages.indexOf(message), 1);
      if (!thread.messages.length) list.splice(list.indexOf(thread), 1);
    };
    // Saved before it is sent, so a restart still knows the requestId.
    try { saveJson("threads.json", list); } catch (error) { drop(); throw error; }
    const call = () => thread.taskRef
      ? tool("send_task_message", { taskRef: thread.taskRef, text: message.text, requestId }, current)
      : tool("start_task", { agentId: thread.agentId, text: message.text, requestId }, current);
    const moved = () => { if (connection !== current) throw new OfficeError("The connection changed while sending. Check the agent's chat in OpenBot before you send it again."); };
    try {
      // The same requestId makes a retry safe: OpenBot does not start the task twice.
      const sent = await call().catch((error) => { moved(); if (error.retry) return call(); throw error; });
      moved();
      Object.assign(message, { receipt: sent.receipt, state: sent.state });
      thread.taskRef ??= sent.taskRef;
      usage.at = 0;
    } catch (error) {
      moved();
      // A clear refusal removes the message. Otherwise it stays, and Try again uses the same requestId.
      if (error instanceof OfficeError && !error.unsure) { drop(); saveJson("threads.json", list); throw error; }
      message.state = "unconfirmed";
    }
    saveJson("threads.json", list);
    live.at = 0;
    return { threadId: thread.id };
  },
  // Stops a direct task. The next check shows how it ended.
  async stop({ connectionId: from, threadId }) {
    checkConnection(from);
    const thread = (connection ? threads : demoThreads).find((t) => t.id === threadId);
    if (!thread) throw new OfficeError("That conversation is no longer here.");
    if (!connection) for (const m of thread.messages) { if (!FINAL.has(m.state)) m.state = "cancelled"; }
    else if (!thread.taskRef) throw new OfficeError("The first message is not confirmed yet, so it can't be stopped from here. Check the agent's chat in OpenBot.");
    else await tool("stop_task", { taskRef: thread.taskRef });
    live.at = 0;
    return { ok: true };
  },
};

async function upload(req, name) {
  if (Number(req.headers["content-length"]) > MAX_FILE) { req.resume(); throw new OfficeError("That file is too big. The limit is 25 MB.", { status: 413 }); }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_FILE) throw new OfficeError("That file is too big. The limit is 25 MB.", { status: 413 });
    chunks.push(chunk);
  }
  if (!size) throw new OfficeError("That file is empty.");
  const id = randomUUID(), clean = safeName(name);
  mkdirSync(join(FILES, id), { recursive: true });
  writeFileSync(join(FILES, id, clean), Buffer.concat(chunks));
  return { id, name: clean, size };
}
// A file of a direct task's reply.
async function replyFile(requestId, fileId) {
  const message = threads.flatMap((t) => t.messages).find((m) => m.requestId === requestId);
  if (!connection || !message?.receipt || !message.files?.some((f) => f.id && f.id === fileId)) return null;
  const current = connection;
  const { name, data } = await tool("read_task_file", { receipt: message.receipt, fileId });
  if (connection !== current) return null;
  return { name: safeName(name), bytes: Buffer.from(data, "base64") };
}
function sendFile(res, name, bytes) {
  const picture = PICTURES[extname(name).toLowerCase()];
  res.writeHead(200, {
    "content-type": picture || "application/octet-stream", "content-length": bytes.length,
    "cache-control": "private, max-age=3600", "cross-origin-resource-policy": "same-origin",
    "content-disposition": `${picture ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
  });
  res.end(bytes);
}

const pages = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/office.css": ["office.css", "text/css; charset=utf-8"],
  "/done.mp3": ["done.mp3", "audio/mpeg"],
  "/needs.mp3": ["needs.mp3", "audio/mpeg"],
  "/agents.css": ["agents.css", "text/css; charset=utf-8"],
  "/board.css": ["board.css", "text/css; charset=utf-8"],
  "/today.css": ["today.css", "text/css; charset=utf-8"],
  "/sign.png": ["sign.png", "image/png"],
  "/heroes.jpg": ["heroes.jpg", "image/jpeg"],
  ...Object.fromEntries(["agents.js", "board.js", "today.js", "office.js", "chat.js", "office3d.js", "emblems.js", "villains.js", "vendor/three.module.js", "vendor/three.core.js", "vendor/OrbitControls.js", "vendor/RoundedBoxGeometry.js"]
    .map((file) => [`/${file}`, [file, "text/javascript; charset=utf-8"]])),
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      if (body === null) return;
      body += chunk;
      if (body.length > 100000) { body = null; reject(new OfficeError("Too much text.", { status: 413 })); }
    });
    req.on("end", () => { try {
      const value = JSON.parse(body);
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
      resolve(value);
    } catch { reject(new OfficeError("Bad request.")); } });
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const json = (status, value) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(value)); };
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("referrer-policy", "no-referrer");
  res.setHeader("content-security-policy", "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; media-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  try {
    // Only this computer's own office page may talk to the server (stops other websites from using it).
    const hosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
    if (!hosts.includes(req.headers.host)) return json(403, { error: "Not allowed." });
    if (req.headers.origin && !hosts.some((host) => req.headers.origin === `http://${host}`)) return json(403, { error: "Not allowed." });
    const { pathname: path, searchParams } = new URL(req.url, "http://office");
    if (req.method === "GET" && Object.hasOwn(pages, path)) {
      const [file, type] = pages[path];
      const bytes = await readFile(join(here, "public", file));
      res.writeHead(200, { "content-type": type });
      return res.end(bytes);
    }
    if (req.method === "GET" && path === "/api/state") return json(200, await state(searchParams.get("channel")));
    if (req.method === "GET" && ["/api/file", "/api/reply-file"].includes(path)) {
      const own = path === "/api/file" && findFile(searchParams.get("id"));
      const file = own ? { name: own.name, bytes: await readFile(own.path) } : path === "/api/reply-file" ? await replyFile(searchParams.get("request"), searchParams.get("id")) : null;
      return file ? sendFile(res, file.name, file.bytes) : json(404, { error: "Not found." });
    }
    if (req.method === "GET" && path === "/api/picture") {
      const file = await sharedPicture(searchParams.get("path"));
      return file ? sendFile(res, file.name, file.bytes) : json(404, { error: "Not found." });
    }
    if (req.method === "POST" && path === "/api/upload") {
      if (req.headers["x-office"] !== "1") return json(403, { error: "Not allowed." });
      return json(200, await upload(req, searchParams.get("name")));
    }
    const name = path.replace("/api/", "");
    if (req.method === "POST" && path.startsWith("/api/") && Object.hasOwn(actions, name)) {
      if (req.headers["x-office"] !== "1" || !(req.headers["content-type"] || "").startsWith("application/json")) return json(403, { error: "Not allowed." });
      return json(200, await actions[name](await readBody(req)));
    }
    json(404, { error: "Not found." });
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (!(error instanceof OfficeError)) console.error("Office error:", error.name, error.code || "");
    json(error.status || 500, { error: error instanceof OfficeError ? error.message : "Something went wrong in the office server." });
  }
});
server.on("error", (error) => {
  console.error(error.code === "EADDRINUSE" ? `Wan Sdn Bhd is already open: http://127.0.0.1:${PORT}` : error.message);
  process.exit(1);
});
server.listen(PORT, "127.0.0.1", () => console.log(`Wan Sdn Bhd is open: http://127.0.0.1:${PORT}  (close this window to stop it)`));
