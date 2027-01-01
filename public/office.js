import { bare, copyButton, fileChip, markdown, ownFiles, personText, splitFiles } from "./chat.js";
import { emblem, hasEmblem } from "./emblems.js";
import { villainMissions } from "./villains.js";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const TEAM_COLOURS = { Claude: "#d9773f", Codex: "#3f8f8a", Gemini: "#5b78c9", OpenCode: "#8a6bb1", Zer: "#b58a1c" };
const SPARE = ["#5f8f4a", "#b65778", "#4b86a8", "#96683f"];
const FINAL = ["completed", "interrupted", "cancelled", "failed"];
const STATE_TEXT = {
  sending: "Sending", queued: "Waiting to start", starting: "Starting", running: "Working on it",
  waiting_for_person: "Needs your answer. Open this agent's chat in OpenBot to reply.",
  interrupted: "Stopped before finishing.", cancelled: "Cancelled.", failed: "This task failed. Open the agent's chat in OpenBot to see why.",
};
const WORK_TEXT = { free: "Free", meeting: "In a meeting", working: "Working", asking: "Needs you", problem: "Reply can't be read", team: "Waiting for teammates", retry: "Trying again soon", queued: "Next in line", paused: "Paused" };
const load = (name, fallback) => { try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; } };
let office = { mode: "demo", agents: [], threads: [], channels: [], channel: null };
let selected = null; // agent id
let threadId = null; // open conversation, or null for a new task
let online = true;
let pending = null; // keeps one requestId per unsent message, so a retry can't start it twice
let seen = new Set(load("office-seen", []));

const team = (name) => name.includes("-") ? name.split("-")[0] : name;
const teamColour = (name) => TEAM_COLOURS[name] || SPARE[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % SPARE.length];
const teamPlace = (name) => (Object.keys(TEAM_COLOURS).indexOf(name) + 1) || 99;
const nameOf = (id) => office.agents.find((a) => a.id === id)?.name || "an agent";
const agentThreads = (id) => office.threads.filter((thread) => thread.agentId === id);
const unread = (thread) => thread.messages.some((m) => FINAL.includes(m.state) && !seen.has(m.requestId));

// One word for what an agent is doing, from its own tasks and the open channel.
function stateOf(agent) {
  const work = office.channel?.work?.[agent.id];
  if (agent.waiting || work === "asking") return "asking";
  if (agentThreads(agent.id).some((t) => t.messages.some((m) => m.problem && !FINAL.includes(m.state)))) return "problem";
  if (office.channel?.meetings?.some((ids) => ids.includes(agent.id))) return "meeting";
  // A direct task runs beside the agent's main chat, so OpenBot's list does not call them busy for it.
  if (agent.busy || work === "running" || agentThreads(agent.id).some((t) => t.messages.some((m) => m.state === "running"))) return "working";
  return work || "free";
}

// What an agent tells the boss: its newest progress note, or else the task it was given. Real text only.
function doingOf(agent, now) {
  if (now === "free") return "Free now. Ready for a task.";
  if (now !== "working") return `${WORK_TEXT[now]}.`;
  const direct = agentThreads(agent.id).flatMap((t) => t.messages).findLast((m) => !FINAL.includes(m.state) && m.state !== "unconfirmed");
  if (office.channel?.work?.[agent.id] !== "running") return direct ? `On it: ${plain(direct.text, 70)}` : "Working on something in another chat.";
  const list = [...history.messages.values()].sort((a, b) => a.sequence - b.sequence);
  const given = list.findLast((m) => ["assign", "handoff"].includes(m.kind) && m.toId === agent.id), note = list.findLast((m) => m.kind === "note" && m.authorId === agent.id);
  if (note && note.sequence > (given?.sequence ?? 0)) return plain(note.text, 75);
  const brief = given?.kind === "handoff" ? given.text.replace(/^[^:\n]{1,80}: /, "")
    : list.findLast((m) => m.kind === "person" && (given?.taskId ? m.taskId === given.taskId : m.sequence < (given?.sequence ?? Infinity)))?.text;
  return brief ? `On it: ${plain(brief, 70)}` : "Working on it.";
}

async function api(name, body) {
  const response = await fetch(`/api/${name}`, body && { method: "POST", headers: { "content-type": "application/json", "x-office": "1" }, body: JSON.stringify(body) })
    .catch(() => { throw new Error("The office server is not running. Open Start Office again."); });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error);
  return value;
}

// The robot drawing is fixed markup. Only a team colour from the lists above goes in.
function face(name) {
  const mates = office.agents.filter((a) => team(a.name) === team(name)), box = el("span", { className: "face" });
  box.innerHTML = robot(teamColour(team(name)), Math.max(0, mates.findIndex((a) => a.name === name))).replace('viewBox="0 0 160 132"', 'viewBox="44 3 72 60"');
  return box;
}
function robot(colour, variant) {
  const ears = ['<rect x="51" y="35" width="7" height="15" rx="3"/><rect x="102" y="35" width="7" height="15" rx="3"/>',
    '<circle cx="54" cy="42" r="6"/><circle cx="106" cy="42" r="6"/>', '<path d="M58 34 49 42l9 8zM102 34l9 8-9 8z"/>'][variant % 3];
  return `<svg viewBox="0 0 160 132" aria-hidden="true">
  <path d="M46 78q0-14 14-14h40q14 0 14 14v34H46z" fill="#2f3f3e"/>
  <path class="arm-up" d="M106 80 128 38" stroke="${colour}" stroke-width="9" stroke-linecap="round"/>
  <g class="head"><path d="M80 24V12" stroke="#1d2b2a" stroke-width="3"/><circle class="lamp" cx="80" cy="10" r="5"/>
  <g fill="#1d2b2a">${ears}</g><rect x="56" y="22" width="48" height="38" rx="${8 + (variant % 3) * 5}" fill="${colour}"/>
  <rect x="62" y="30" width="36" height="20" rx="8" fill="#1d2b2a"/><circle cx="73" cy="39" r="3.2" fill="#ffe7a8"/><circle cx="87" cy="39" r="3.2" fill="#ffe7a8"/><path d="M76 45q4 3 8 0" stroke="#ffe7a8" stroke-width="1.8" fill="none"/></g>
  <rect x="58" y="63" width="44" height="42" rx="12" fill="${colour}"/>
  <rect x="8" y="104" width="144" height="10" rx="3" fill="#8b5e3c"/><path d="M18 114h8v18h-8zM134 114h8v18h-8z" fill="#6f4a2f"/>
  <circle class="hand" cx="55" cy="99" r="6" fill="${colour}"/><circle class="hand" cx="105" cy="99" r="6" fill="${colour}"/>
  <rect x="60" y="78" width="40" height="26" rx="3" fill="#cfd6d2"/><circle class="screen" cx="80" cy="91" r="4" fill="#8f9b97"/>
  <rect x="122" y="91" width="13" height="13" rx="2" fill="#fffdf7" stroke="#1d2b2a" stroke-width="1.5"/><path d="M135 94q6 1 5 5t-5 3" fill="none" stroke="#1d2b2a" stroke-width="1.5"/>
  <g class="steam" fill="none" stroke="#7d8c89" stroke-width="1.8" stroke-linecap="round"><path d="M126 87q-3-4 0-8"/><path d="M131 87q3-4 0-8"/></g>
  <g class="typing"><rect x="112" y="12" width="40" height="20" rx="10" fill="#fffdf7" stroke="#1d2b2a" stroke-width="1.5"/><g fill="#1d2b2a"><circle cx="123" cy="22" r="2.4"/><circle cx="132" cy="22" r="2.4"/><circle cx="141" cy="22" r="2.4"/></g></g></svg>`;
}

const desks = new Map();
function drawFloor() {
  const key = office.agents.map((a) => `${a.id}${a.name}`).join();
  if ($("floor").dataset.key !== key) {
    $("floor").dataset.key = key;
    desks.clear();
    const rooms = new Map();
    for (const agent of office.agents) rooms.set(team(agent.name), [...(rooms.get(team(agent.name)) || []), agent]);
    $("floor").replaceChildren(...[...rooms].sort((a, b) => teamPlace(a[0]) - teamPlace(b[0])).map(([name, agents]) => {
      const room = el("section", { className: "room" }, el("h2", { textContent: name }));
      room.style.setProperty("--team", teamColour(name));
      room.style.flexGrow = agents.length;
      room.append(el("div", { className: "desks" }, ...agents.map((agent, index) => {
        const button = el("button", { type: "button", className: "desk", onclick: () => openAgent(agent.id) });
        button.innerHTML = robot(teamColour(name), index);
        const title = el("small"), status = el("span", { className: "status" });
        button.append(el("b", { textContent: agent.name }), title, status);
        desks.set(agent.id, { button, title, status });
        return button;
      })));
      return room;
    }));
  }
  for (const agent of office.agents) {
    const { button, title, status } = desks.get(agent.id);
    const fresh = agentThreads(agent.id).some(unread), now = stateOf(agent), lead = agent.id === office.channel?.leadId;
    button.className = `desk${now === "asking" || now === "problem" ? " waiting" : ["working", "meeting"].includes(now) ? " busy" : ""}${fresh ? " new" : ""}`;
    button.setAttribute("aria-pressed", agent.id === selected);
    title.textContent = lead ? `Lead of ${office.channel.name}` : agent.title || "";
    status.textContent = fresh ? "New reply" : WORK_TEXT[now];
  }
}

function drawTop() {
  const busy = office.agents.filter((a) => ["working", "meeting"].includes(stateOf(a))).length;
  const demo = office.mode === "demo";
  // Set only when it changes, because screen readers read this line out.
  const names = online && office.approvalsWaiting?.names || [], health = office.health, stale = online && !demo && !office.error && health?.status === "degraded";
  const summary = !online ? "Office server stopped" : !office.agents.length ? "No agents to show yet"
    : `${busy} of ${office.agents.length} agents working${names.length ? ` · Approval needed: ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` and ${names.length - 2} more` : ""}` : ""}`;
  if ($("summary").textContent !== summary) $("summary").textContent = summary;
  $("summary").classList.toggle("needs", names.length > 0);
  $("connection").textContent = demo ? "Connect OpenBot" : office.error || !online ? "Connection problem" : stale ? "Some data may be old" : "Connected to OpenBot";
  $("connection").classList.toggle("stale", stale);
  $("connection").title = !demo && health?.lastRefresh ? `Agents last read at ${new Date(health.lastRefresh).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "";
  $("disconnect").hidden = demo;
  const notice = $("notice");
  notice.hidden = online && !demo && !office.error;
  notice.classList.toggle("bad", !demo || !online);
  notice.textContent = !online ? "The office server is not running. Open Start Office again."
    : demo ? "Demo office. The status and replies here are samples. Connect OpenBot to see your real agents." : office.error || "";
}

// Replies are untrusted text: everything is added as text nodes, never as HTML.
// One message as a line: the agent's face on the left, or your own on the right, with small tools that show on hover.
function line({ own, name, first = true, by, bubble, copy, tools = [] }) {
  const row = el("div", { className: `line${own ? " own" : ""}${first ? " first" : ""}` });
  if (!own) row.append(first ? face(name) : el("span", { className: "face" }));
  row.style.setProperty("--team", teamColour(team(name || "")));
  row.append(el("div", { className: "said" }, ...(first && by ? [by] : []), bubble, el("div", { className: "acts" }, ...tools, ...(copy ? [copyButton(copy)] : []))));
  return row;
}
function mine(value) {
  const { text, files } = splitFiles(value), box = el("div", { className: "mine" });
  if (text) personText(box, text, office.agents.map((a) => a.name));
  if (files.length) box.append(ownFiles(files));
  return box;
}
function reply(message, thread) {
  const box = el("div", { className: "reply" });
  if (message.state === "unconfirmed") {
    const again = el("button", { type: "button", textContent: "Try again" });
    again.onclick = async () => {
      again.disabled = true;
      try { await api("send", { connectionId: office.connection, agentId: thread.agentId, threadId: thread.id, text: message.text, requestId: message.requestId }); }
      catch (error) { alert(error.message); }
      await update();
      drawPanel(true);
    };
    box.append(el("p", { textContent: "OpenBot did not confirm this message. Trying again is safe, the task won't start twice." }), again);
    return box;
  }
  if (message.problem && !FINAL.includes(message.state)) {
    box.append(el("p", { textContent: `The reply can't be read: ${message.problem}` }));
    return box;
  }
  if (message.state !== "completed") {
    box.append(el("p", { className: "muted", textContent: STATE_TEXT[message.state] || message.state }));
    return box;
  }
  if (!message.answer) box.append(el("p", { className: "muted", textContent: "Finished without a text reply. Check the agent's chat in OpenBot." }));
  else markdown(box, message.answer);
  // Older replies were saved with the names only.
  if (message.files?.length) box.append(el("div", { className: "files" }, ...message.files.map((f) => typeof f === "string" ? fileChip({ name: f, note: "In OpenBot" })
    : fileChip({ ...f, url: f.size <= 4194304 && `/api/reply-file?request=${encodeURIComponent(message.requestId)}&id=${encodeURIComponent(f.id)}`, note: "Too big for here. Open in OpenBot" }))));
  return box;
}

let drawn = "";
function drawPanel(force) {
  const agent = office.agents.find((a) => a.id === selected);
  $("panel").hidden = !agent;
  $("chat").hidden = Boolean(agent);
  if (!agent) return;
  const list = agentThreads(agent.id);
  const thread = list.find((t) => t.id === threadId);
  if (thread && !document.hidden) {
    for (const m of thread.messages) if (FINAL.includes(m.state)) seen.add(m.requestId);
    localStorage.setItem("office-seen", JSON.stringify([...seen].slice(-500)));
  }
  const now = stateOf(agent), channel = office.channel;
  const key = JSON.stringify([agent, now, list, threadId, office.mode, channel?.name, list.map(unread)]);
  if (!force && key === drawn) return;
  drawn = key;
  $("panel-name").textContent = agent.name;
  $("panel-title").textContent = [WORK_TEXT[now], agent.title].filter(Boolean).join(". ");
  $("panel-channel").hidden = !channel?.memberIds.includes(agent.id);
  $("panel-channel").textContent = `Give a task in #${channel?.name}`;
  const tab = (label, id) => {
    const button = el("button", { type: "button", textContent: label, title: label, onclick: () => { threadId = id; $("send-error").textContent = ""; drawPanel(true); $("task").focus(); } });
    button.setAttribute("aria-pressed", id === threadId);
    return button;
  };
  $("tabs").replaceChildren(tab("New task", null), ...list.map((t) => tab(`${unread(t) ? "● " : ""}${bare(t.messages[0].text).slice(0, 40)}`, t.id)));
  $("messages").replaceChildren(...(thread
    ? thread.messages.flatMap((m) => [line({ own: true, by: el("div", { className: "by" }, el("small", { textContent: when(m.at) })), bubble: mine(m.text), copy: splitFiles(m.text).text }), line({ name: agent.name, by: el("div", { className: "by" }, el("b", { textContent: agent.name })), bubble: reply(m, thread), copy: m.state === "completed" && m.answer })])
    : [el("p", { className: "muted", textContent: `A direct task goes only to ${agent.name}, outside the channel. The reply shows here.` })]));
  $("messages").scrollTop = $("messages").scrollHeight;
  $("task-label").textContent = thread ? "Continue this task" : "New task";
  $("send").textContent = thread ? "Send" : "Give task";
  $("stop").hidden = !thread?.messages.some((m) => !FINAL.includes(m.state) && !["sending", "unconfirmed"].includes(m.state));
}

function openAgent(id) {
  if (selected !== id) { $("task").value = ""; trays.task.list = []; drawTray("task"); pending = null; $("send-error").textContent = ""; }
  selected = id;
  threadId = agentThreads(id)[0]?.id ?? null;
  if (chatMin) setChatMin(false);
  drawAll();
  room?.zoomTo(id);
  window.dispatchEvent(new CustomEvent("office:selected", { detail: { id: selected } }));
  $("task").focus({ preventScroll: true });
  if (innerWidth <= 820) $("panel").scrollIntoView({ behavior: "smooth" });
}
function closePanel() {
  const before = selected;
  selected = null;
  drawPanel(true);
  drawFloor();
  drawRoom();
  room?.restore();
  window.dispatchEvent(new CustomEvent("office:selected", { detail: { id: null } }));
  if (room) room.focus(before); else desks.get(before)?.button.focus();
}

// The channel: OpenBot's own chat, lead and hand-offs, shown as they are.
let channelId = load("office-channel", null);
const emptyHistory = (id = null, older = null) => ({ id, older, newest: 0, messages: new Map() });
let history = emptyHistory();
let last = null; // newest message already shown, so only later ones move in the room
let talkDrawn = "", switching = false; // switching: another channel was selected and is still loading
// Each channel keeps its own unsent message. "unsent" holds its requestId, so a retry can't post it twice.
const drafts = new Map();
const newDraft = () => ({ text: "", sendTo: "", replyTo: null, files: [], unsent: null, error: "" });
let draft = newDraft();
const openNotes = new Set();

function takeChannel() {
  const channel = office.channel;
  const id = channel ? `${office.connection} ${channel.id}` : null;
  if (history.id !== id) {
    history = emptyHistory(id, channel?.older);
    last = null; openNotes.clear();
    if (id && !drafts.has(id)) drafts.set(id, newDraft());
    draft = drafts.get(id) ?? newDraft();
    $("say").value = draft.text;
    $("chat-error").textContent = draft.error;
    trays.say.list = draft.files;
    closePeople(); closeFind(); drawTray("say");
  }
  if (!channel) return;
  // More arrived than one page holds: start again from this page, so Earlier messages has no hole.
  if (history.newest && channel.older > history.newest + 1) history = emptyHistory(id, channel.older);
  history.newest = Math.max(history.newest, channel.newest);
  for (const message of channel.messages) history.messages.set(message.id, message);
  if (channel.error && !channel.messages.length) return;
  const fresh = last === null ? [] : channel.messages.filter((m) => m.sequence > last);
  last = Math.max(last ?? 0, ...channel.messages.map((m) => m.sequence));
  if (room) arrived.push(...fresh);
}
let arrived = []; // new messages whose movement still has to start
function playMoves() {
  for (const m of room ? arrived : []) {
    if ((m.kind === "assign" || m.kind === "handoff") && m.toId) room.walk(m.authorId, m.toId);
    else if (m.kind === "reply") room.walk(m.authorId, m.toId, plain(m.text, 90));
    else if (m.kind === "question") room.say(m.authorId, plain(m.text, 90));
  }
  arrived = [];
}
const plain = (text, max) => { const one = bare(text); return one.length > max ? `${one.slice(0, max).trimEnd()}…` : one; };
const when = (at) => at ? new Date(at).toLocaleString([], new Date(at).toDateString() === new Date().toDateString() ? { hour: "numeric", minute: "2-digit" } : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

const inOffice = (m) => m.author.startsWith("MCP");
function talkLine(m, first) {
  if (m.kind === "assign") return el("p", { className: "event" }, "Assigned to ", el("b", { textContent: m.toId ? nameOf(m.toId) : plain(m.text.replace(/^Assigned to /, ""), 80) }), ` by ${m.author}, ${when(m.at)}`);
  const own = m.kind === "person", by = el("div", { className: "by" }, el("b", { textContent: own ? inOffice(m) ? "You, from the office" : m.author : m.author }));
  if (m.toId) by.append(el("small", { textContent: `to ${nameOf(m.toId)}` }));
  by.append(el("small", { textContent: when(m.at) }));
  const box = own ? mine(m.text) : el("div", { className: `reply${m.kind === "question" ? " question" : ""}` }), asked = m.replyTo && history.messages.get(m.replyTo);
  if (!own) {
    if (m.kind === "files") box.append(el("p", { className: "muted", textContent: "Sent files. Open them in OpenBot." }));
    else markdown(box, m.text);
    if (m.kind === "question") box.append(el("p", { className: "muted", textContent: "Answer this one in OpenBot." }));
  }
  if (asked) box.prepend(el("button", { type: "button", className: "quote", onclick: () => showMessage(asked.id) }, el("b", { textContent: asked.kind === "person" ? "You" : asked.author }), plain(asked.text, 110)));
  // Reply on any message from someone else that has an author (not on your own messages).
  const tools = !own && m.authorId ? [el("button", { type: "button", textContent: "Reply", onclick: () => { draft.replyTo = { id: m.id, name: m.author }; draft.sendTo = m.authorId; drawComposer(); $("say").focus(); } })] : [];
  const row = line({ own, name: m.author, first, by, bubble: box, copy: splitFiles(m.text).text, tools });
  row.dataset.id = m.id;
  return row;
}
function showMessage(id) {
  if (find) closeFind();
  const row = [...$("talk").children].find((n) => n.dataset.id === id);
  row?.scrollIntoView({ block: "center" });
  row?.classList.remove("found"); void row?.offsetWidth; row?.classList.add("found");
}
// A line that did not change keeps its element, so selected text, open pictures and focus stay while new messages come in.
let kept = new Map();
function talkLines(list) {
  const lines = [], next = new Map();
  const keep = (id, key, make) => { const old = kept.get(id), node = old?.key === key ? old.node : make(); next.set(id, { key, node }); lines.push(node); };
  const names = office.agents.map((a) => a.name).join();
  let day = "", before = null;
  for (let i = 0; i < list.length; i++) {
    const m = list[i], date = m.at ? new Date(m.at) : null;
    if (date && date.toDateString() !== day) {
      day = date.toDateString(); before = null;
      const ago = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(m.at).setHours(0, 0, 0, 0)) / 86400000);
      const text = ago === 0 ? "Today" : ago === 1 ? "Yesterday" : date.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
      keep(`day ${day}`, text, () => el("p", { className: "day", textContent: text }));
    }
    if (m.kind !== "note") {
      // Messages of one writer that follow each other within five minutes share one name.
      const first = !(before && m.kind !== "assign" && before.kind !== "assign" && before.author === m.author && before.toId === m.toId && m.at - before.at < 300000);
      keep(m.id, JSON.stringify([m, first, names, m.replyTo && history.messages.has(m.replyTo)]), () => talkLine(m, first));
      before = m;
      continue;
    }
    // Progress notes that follow each other fold into one line.
    const run = [m];
    while (list[i + 1]?.kind === "note" && list[i + 1].author === m.author) run.push(list[++i]);
    before = null;
    keep(m.id, JSON.stringify(run), () => {
      const box = el("details", { className: "notes", open: openNotes.has(m.id) }, el("summary", { textContent: `${m.author}: ${plain(run.at(-1).text, 120)}` }), ...run.map((n) => markdown(el("div", { className: "note" }), n.text)));
      box.ontoggle = () => { if (box.open) openNotes.add(m.id); else openNotes.delete(m.id); };
      return box;
    });
  }
  kept = next;
  return lines;
}
function workingLines() {
  if (find) return [];
  return Object.entries(office.channel?.work || {}).filter(([, now]) => now === "running").map(([id]) => {
    const name = nameOf(id);
    return el("div", { className: "line first live" }, face(name), el("p", {}, el("b", { textContent: name }), " is working on it", el("i"), el("i"), el("i")));
  });
}
function fill(box, nodes) {
  nodes.forEach((node, i) => { if (box.children[i] !== node) box.insertBefore(node, box.children[i] ?? null); });
  while (box.children.length > nodes.length) box.lastElementChild.remove();
}
function pendingLine(post) {
  const box = mine(post.text);
  if (post.state === "sending") return box.append(el("p", { className: "muted", textContent: "Sending" })), box;
  const act = (label, run) => { const b = el("button", { type: "button", textContent: label }); b.onclick = async () => { b.disabled = true; try { await run(); } catch (error) { $("chat-error").textContent = error.message; } await update(); }; return b; };
  box.append(el("p", { className: "muted", textContent: "OpenBot did not confirm this message. Trying again is safe, it won't be posted twice." }),
    act("Try again", () => api("post", { connectionId: office.connection, requestId: post.requestId, text: post.text })), " ", act("Hide", () => api("forget", { requestId: post.requestId })));
  return box;
}
function drawComposer() {
  const channel = office.channel, select = $("to");
  $("chat-form").hidden = !channel;
  $("say").readOnly = select.disabled = switching;
  if (!channel) return;
  const members = office.agents.filter((a) => channel.memberIds.includes(a.id));
  const options = [["", channel.leadId ? `${nameOf(channel.leadId)} (lead) picks the agent` : "The channel decides"], ...members.map((a) => [a.id, a.id === channel.leadId ? `Only ${a.name}` : a.name])];
  if (select.dataset.key !== JSON.stringify(options)) {
    select.dataset.key = JSON.stringify(options);
    select.replaceChildren(...options.map(([value, textContent]) => el("option", { value, textContent })));
  }
  if (!options.some(([value]) => value === draft.sendTo)) { draft.sendTo = ""; draft.replyTo = null; }
  select.value = draft.sendTo;
  drawHint();
  $("replying").hidden = !draft.replyTo;
  $("replying").firstElementChild.textContent = draft.replyTo ? `Replying to ${draft.replyTo.name}` : "";
}
function drawTalk() {
  const channel = office.channel;
  $("chat-name").textContent = channel ? `#${channel.name}` : "Channel";
  $("chat-lead").textContent = channel?.leadId ? `Lead: ${nameOf(channel.leadId)}` : channel ? "This channel has no lead" : "";
  drawComposer();
  const list = [...history.messages.values()].sort((a, b) => a.sequence - b.sequence);
  const key = JSON.stringify([history.id, history.older, list, channel?.pending, channel?.error, office.channelsError, channel?.work, find, new Date().toDateString()]);
  if (key === talkDrawn) return;
  const box = $("talk"), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 60 || !talkDrawn.startsWith(JSON.stringify([history.id]).slice(0, -1));
  talkDrawn = key;
  const top = [];
  if (history.older) top.push(el("button", { type: "button", textContent: "Earlier messages", onclick: earlier }));
  if (channel?.error) top.push(el("p", { className: "muted", textContent: `This channel can't be read right now: ${channel.error}` }));
  if (!channel) top.push(el("p", { className: "muted", textContent: office.channelsError || "This key has no channel yet. A channel shows here when the key includes every agent in it. You can still select an agent for a direct task." }));
  else if (!list.length && !channel.error) top.push(el("p", { className: "muted", textContent: "No messages yet." }));
  const place = box.scrollTop;
  const shown = find ? list.filter((m) => `${m.author} ${m.text}`.toLowerCase().includes(find)) : list;
  $("find-count").textContent = find ? `${shown.length} of ${list.length} loaded messages` : "";
  fill(box, [...top, ...talkLines(shown), ...workingLines(), ...(find ? [] : channel?.pending || []).map(pendingLine)]);
  box.scrollTop = atEnd ? box.scrollHeight : place;
  drawJump();
}
async function earlier(event) {
  const mine = history;
  event.target.disabled = true;
  try {
    const page = await api("older", { channelId: office.channel.id, before: history.older });
    if (history !== mine) return;
    for (const m of page.messages) if (!history.messages.has(m.id)) history.messages.set(m.id, m);
    history.older = page.older;
    const box = $("talk"), fromEnd = box.scrollHeight - box.scrollTop;
    drawTalk();
    box.scrollTop = box.scrollHeight - fromEnd;
  } catch (error) { $("chat-error").textContent = error.message; event.target.disabled = false; }
}
let railDrawn = "";
function drawChannels() {
  const key = JSON.stringify([office.channels, office.agents.map((a) => a.name), office.channel?.id]);
  if (key === railDrawn) return;
  railDrawn = key;
  const focused = $("channels").contains(document.activeElement) ? document.activeElement.dataset.id : null;
  $("channels").replaceChildren(...office.channels.map((c) => {
    const button = el("button", { type: "button", onclick: () => {
      channelId = c.id; localStorage.setItem("office-channel", JSON.stringify(c.id));
      if (chatMin) setChatMin(false);
      else if (chatUnread) { chatUnread = false; showChatMin(); }
      if (selected) { closePanel(); button.focus(); }
      switching = c.id !== office.channel?.id; drawComposer(); update();
    } },
      `#${c.name}`, el("small", { textContent: c.leadId ? `Lead: ${nameOf(c.leadId)}` : "No lead" }));
    button.dataset.id = c.id;
    button.setAttribute("aria-pressed", c.id === office.channel?.id);
    if (c.id === focused) queueMicrotask(() => button.focus({ preventScroll: true }));
    return button;
  }));
}
function drawRail() {
  drawChannels();
  $("channels-error").hidden = !office.channelsError;
  $("channels-error").textContent = office.channelsError || "";
  const active = office.agents.map((a) => [a, stateOf(a)]).filter(([, now]) => now !== "free");
  $("working").replaceChildren(...(active.length ? active.map(([a, now]) => el("li", {}, a.name, el("small", { textContent: WORK_TEXT[now] }))) : [el("li", { className: "muted", textContent: "Everyone is free" })]));
  const events = [...history.messages.values()].filter((m) => ["assign", "handoff", "reply"].includes(m.kind)).sort((a, b) => b.sequence - a.sequence).slice(0, 6);
  $("activity").replaceChildren(...(events.length ? events.map((m) => el("li", {}, m.kind !== "reply" ? `${m.author} to ${m.toId ? nameOf(m.toId) : plain(m.text.replace(/^Assigned to /, ""), 40)}` : `${m.author} replied`, el("small", { textContent: when(m.at) }))) : [el("li", { className: "muted", textContent: "None yet" })]));
  $("usage").hidden = !office.usage;
  if (office.usage) {
    $("usage-text").textContent = `${office.usage.used} of ${office.usage.limit}`;
    Object.assign($("usage-bar"), { max: office.usage.limit || 1, value: office.usage.used });
  }
}

// The 3D room is loaded only when it is shown. If this computer can't draw it, the simple view stays.
let emergency = null;
let room = null, view = load("office-view", innerWidth <= 820 ? "simple" : "room"), opening = false;
async function showView() {
  const wants = view === "room";
  if (!wants && room) { room.dispose(); room = null; }
  if (wants && !room && !opening) {
    opening = true;
    try {
      const { createOffice } = await import("./office3d.js");
      $("stage").hidden = false;
      if (view === "room") {
        room = createOffice($("stage"), { onPick: openAgent, teamOf: team, teamColour, teamOrder: teamPlace, safeInsets, onEmergency: (...now) => emergency?.onEmergency(...now), onMission: (...now) => emergency?.onMission(...now) });
        $("stage").querySelector("canvas").addEventListener("webglcontextlost", () => { if (room) { view = "simple"; showView(); } });
      }
    } catch (error) { console.error("3D room did not open:", error); room = null; view = "simple"; $("view").title = "The 3D room did not open. Reload the page to try again."; }
    opening = false;
  }
  $("stage").hidden = $("tools").hidden = !room;
  $("floor").hidden = Boolean(room);
  document.querySelector("main").classList.toggle("three", Boolean(room));
  $("view").textContent = room ? "Simple view" : "3D view";
  drawRoom();
  drawFloor();
}
function drawRoom() {
  if (!room || !office.agents.length) return;
  room.update(office.agents.map((agent) => {
    const fresh = agentThreads(agent.id).some(unread), now = stateOf(agent);
    return { id: agent.id, name: agent.name, fresh, state: now === "retry" ? "queued" : now, status: fresh ? "New reply" : WORK_TEXT[now], doing: doingOf(agent, now) };
  }), office.channel?.leadId ?? null, selected, (office.channel?.meetings || []).map((ids) => ids.filter((id) => office.agents.some((a) => a.id === id && stateOf(a) === "meeting"))).filter((ids) => ids.length > 1));
  playMoves(); // after the update, so a new agent already has a desk
}

// Quota rings: outer ring the short window, inner ring the long one, both filled by what is left. Only numbers from the server, else grey.
// The logos are simple drawings of our own.
const spokes = Array.from({ length: 12 }, (_, i) => `<path d="M0-1.6V-${i % 2 ? 6 : 7}" transform="rotate(${i * 30})"/>`).join("");
const loops = Array.from({ length: 6 }, (_, i) => `<path d="M-1.2-3.2 2-5.1Q5.6-5.6 5.5-1.6" transform="rotate(${i * 60})"/>`).join("");
const SPARK = "M0-7Q.9-.9 7 0 .9.9 0 7-.9.9-7 0-.9-.9 0-7Z";
const PROVIDERS = {
  claude: { name: "Claude", ring: "#e08a63", logo: `<g stroke="#e08a63" stroke-width="1.7" stroke-linecap="round">${spokes}</g>` },
  codex: { name: "Codex (OpenAI)", ring: "#a9a4f0", logo: `<g fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${loops}</g>` },
  opencode: { name: "OpenCode", ring: "#4fc08a", logo: '<path d="M-5-6.5H5V6.5H-5ZM-2.2-3.7V3.7H2.2V-3.7Z" fill="#fff" fill-rule="evenodd"/>' },
  antigravity: { name: "Antigravity (Gemini)", ring: "#4fc08a", logo: `<path d="${SPARK}" fill="#a78bfa"/>` },
};
const OLD = 75 * 60000; // a reading older than this is marked as old. A new one comes every hour
const WINDOW_TEXT = { "5 hours": "5 hours", weekly: "Weekly", monthly: "Monthly" };
const long = (ms) => { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d} d ${h % 24} h` : h ? `${h} h ${m % 60} min` : `${m} min`; };
const age = (at, now) => `${now - at > OLD ? "Old reading, from" : "Read"} ${long(now - at)} ago`;
const NO_FEED = "The office has no reading yet. Only an OpenBot agent can read this.", NOT_GIVEN = "OpenBot gives no limits for this one.";
let quotaDrawn = "", tipFor = null;
// What the ring and its text say about one account. A window that has started again since the reading is unknown until the next one.
function quotaCard(id, account, readAt, now) {
  const known = PROVIDERS[id] || { name: id, ring: "#9fb3bd", logo: "" };
  const rows = (account?.windows || []).map((w) => {
    const over = w.resetsAt !== null && w.resetsAt <= now;
    return { ...w, over, title: `${WINDOW_TEXT[w.window] || w.window}${w.models ? `, ${w.models}` : ""}`, value: over ? "Not known" : `${w.left}% left`,
      reset: w.resetsAt === null ? "Reset time not known" : over ? `Started again ${when(w.resetsAt)}, no new reading yet` : `Resets ${when(w.resetsAt)}, in ${long(w.resetsAt - now)}` };
  });
  const own = rows.filter((w) => w.models === rows[0].models), short = own.find((w) => w.window === "5 hours"), far = own.find((w) => w.window === "weekly") || own.find((w) => w !== short);
  return { id, ...known, rows, rings: [short, far].map((w) => w && !w.over ? w.left : null), note: rows.length ? age(readAt, now) : readAt ? NOT_GIVEN : NO_FEED, old: rows.length > 0 && now - readAt > OLD };
}
function drawQuota() {
  const now = Date.now(), quota = office.quota || null, accounts = quota?.accounts || [];
  const cards = [...Object.keys(PROVIDERS).flatMap((id) => { const mine = accounts.filter((a) => a.provider === id); return mine.length ? mine.map((a) => [id, a]) : [[id, null]]; }), ...accounts.filter((a) => !Object.hasOwn(PROVIDERS, a.provider)).map((a) => [a.provider, a])]
    .map(([id, account]) => quotaCard(id, account, quota?.readAt, now));
  const credits = quota?.credits || null;
  cards.push({ id: "credits", name: "OpenBot credits", old: Boolean(credits) && now - credits.readAt > OLD, note: credits ? age(credits.readAt, now) : NO_FEED,
    rows: credits ? [{ title: "Credits left", value: String(credits.balance), reset: "For pictures, videos and voices. Credits have no reset time here" }] : [], balance: credits?.balance });
  const key = JSON.stringify(cards);
  if (key === quotaDrawn) return;
  quotaDrawn = key;
  const row = $("quota-row");
  while (row.children.length > cards.length) row.lastChild.remove();
  while (row.children.length < cards.length) row.append(el("button", { type: "button" }));
  cards.forEach((card, i) => {
    const button = row.children[i], none = card.id === "credits" ? !card.rows.length : card.rings.every((left) => left === null);
    button.className = `${none ? "none" : ""} ${card.old ? "old" : ""}`.trim();
    button.id = card.id === "credits" ? "credits" : "";
    button.ariaLabel = [card.name, ...card.rows.map((r) => `${r.title}: ${r.value}. ${r.reset}`), card.rows.length ? "" : "No data", card.note].filter(Boolean).join(". ");
    // Fixed markup. From the data only numbers go in.
    if (card.id === "credits") { button.innerHTML = `<svg viewBox="-9 -9 18 18" aria-hidden="true"><path d="${SPARK}" fill="#b9b4f5"/></svg><b></b>`; button.lastChild.textContent = none ? "no data" : card.balance.toLocaleString([], { maximumFractionDigits: 2 }); }
    else {
      button.style.setProperty("--ring", card.ring);
      button.innerHTML = `<svg viewBox="-20 -20 40 40" aria-hidden="true">${[18, 13.2].map((r, n) => { const left = card.rings[n]; return `<circle r="${r}"/>${left ? `<circle class="left${left <= 15 ? " low" : ""}" r="${r}" pathLength="100" stroke-dasharray="${Number(left)} 100" style="transform-origin:0 0"/>` : ""}`; }).join("")}<g class="logo">${card.logo}</g></svg>`;
      if (!card.logo) button.querySelector(".logo").append(Object.assign(document.createElementNS("http://www.w3.org/2000/svg", "text"), { textContent: card.name[0].toUpperCase() }));
    }
    button.onpointerenter = button.onfocus = button.onclick = () => { if (dragging) return; tipFor = i; drawTip(cards); };
    button.onpointerleave = (event) => { if (event.pointerType === "mouse" && document.activeElement !== button) { tipFor = null; drawTip(cards); } };
    button.onblur = () => { tipFor = null; drawTip(cards); };
    button.onkeydown = (event) => { if (event.key === "Escape") { tipFor = null; drawTip(cards); } };
  });
  drawTip(cards);
  placeQuota();
}
// The quota bar can be moved. Its place is kept as a share of the free room, so it stays on the page in every window size.
const quotaBar = $("quota"), quotaRow = $("quota-row");
let quotaAt = load("office-quota", null), dragging = false;
if (!(quotaAt?.x >= 0 && quotaAt.x <= 1 && quotaAt.y >= 0 && quotaAt.y <= 1)) quotaAt = null;
function placeQuota() {
  quotaBar.classList.toggle("moved", Boolean(quotaAt));
  if (!quotaAt) { quotaBar.style.left = quotaBar.style.top = ""; quotaBar.classList.remove("up", "right"); return; }
  quotaBar.style.left = `${6 + quotaAt.x * Math.max(0, document.documentElement.clientWidth - quotaRow.offsetWidth - 12)}px`;
  quotaBar.style.top = `${6 + quotaAt.y * Math.max(0, innerHeight - quotaRow.offsetHeight - 12)}px`;
  quotaBar.classList.toggle("up", quotaAt.y > 0.5);
  quotaBar.classList.toggle("right", quotaAt.x > 0.5);
}
function moveQuota(left, top) {
  const share = (value, room) => room > 0 ? Math.min(1, Math.max(0, (value - 6) / room)) : 0;
  quotaAt = { x: share(left, document.documentElement.clientWidth - quotaRow.offsetWidth - 12), y: share(top, innerHeight - quotaRow.offsetHeight - 12) };
  placeQuota();
}
const saveQuota = () => { if (quotaAt) localStorage.setItem("office-quota", JSON.stringify(quotaAt)); else localStorage.removeItem("office-quota"); };
let grip = null; // where the pointer took the bar
quotaRow.onpointerdown = (event) => {
  if (event.button) return;
  const { left, top } = quotaRow.getBoundingClientRect();
  grip = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top };
};
addEventListener("pointermove", (event) => {
  if (grip?.id !== event.pointerId) return;
  const x = event.clientX - grip.x, y = event.clientY - grip.y;
  if (!dragging) {
    if (Math.hypot(x, y) < 5) return; // a small slip is still a click
    dragging = true;
    quotaRow.setPointerCapture(event.pointerId);
    quotaBar.classList.add("dragging");
    if (quotaRow.contains(document.activeElement)) document.activeElement.blur();
    tipFor = null; $("quota-tip").hidden = true;
  }
  moveQuota(grip.left + x, grip.top + y);
});
const letGo = (event) => {
  if (grip?.id !== event.pointerId) return;
  grip = null;
  if (!dragging) return;
  quotaBar.classList.remove("dragging");
  saveQuota();
  setTimeout(() => { dragging = false; }); // the click that ends a drag opens nothing
};
addEventListener("pointerup", letGo);
addEventListener("pointercancel", letGo);
quotaRow.ondblclick = () => { quotaAt = null; saveQuota(); placeQuota(); };
quotaRow.addEventListener("keydown", (event) => {
  const step = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
  if (!step) return;
  event.preventDefault();
  const { left, top } = quotaRow.getBoundingClientRect();
  moveQuota(left + step[0], top + step[1]); saveQuota();
});
addEventListener("resize", placeQuota);
function drawTip(cards) {
  const card = cards[tipFor], tip = $("quota-tip");
  tip.hidden = !card;
  if (card) tip.replaceChildren(el("b", { textContent: card.name }), ...card.rows.map((r) => el("p", {}, r.title, el("strong", { textContent: r.value }), el("small", { textContent: r.reset }))),
    ...(card.rows.length ? [] : [el("p", { textContent: "No data" })]), el("small", { textContent: card.note }));
}

function drawAll() { drawQuota(); drawPanel(); drawTalk(); drawRail(); drawFloor(); drawRoom(); drawTop(); }
// A channel snapshot is a baseline, not a batch of new messages.
// Notes can become replies without a change of sequence number.
function alertTracker() {
  let scope, newest, notes, replies, direct, states;
  return (data, status) => {
    const c = data.channel;
    const key = JSON.stringify([data.mode, data.connection, c?.id]);
    const reset = key !== scope;
    if (reset) {
      scope = key; newest = null; notes = new Set(); replies = new Set();
      direct = new Set(); states = new Map();
    }
    const events = [];
    for (const t of data.threads) for (const m of t.messages) {
      if (m.state !== "completed" || direct.has(m.requestId)) continue;
      direct.add(m.requestId);
      if (!reset) events.push(["done", t.agentId]);
    }
    if (!c?.error && !data.channelsError) {
      for (const m of c?.messages || []) {
        if (m.kind !== "reply" || !m.authorId || replies.has(m.id)) continue;
        replies.add(m.id);
        if (newest !== null && (m.sequence > newest || notes.has(m.id))) events.push(["done", m.authorId]);
      }
      if (c) {
        newest = Math.max(newest ?? 0, c.newest, ...c.messages.map(m => m.sequence));
        notes = new Set(c.messages.filter(m => m.kind === "note").map(m => m.id));
      }
      for (const a of data.agents) {
        const current = status(a);
        if (states.has(a.id) && states.get(a.id) !== current && ["asking", "problem"].includes(current))
          events.push(["needs", a.id]);
        states.set(a.id, current);
      }
    }
    return events;
  };
}

const changes = alertTracker();
const alerts = $("alerts"), alertKey = "office-alerts";
let enabled = load(alertKey, false) === true, audio, sounds;
function showAlerts() {
  alerts.setAttribute("aria-pressed", String(enabled));
  alerts.textContent = enabled ? "Alerts on" : "Alerts off";
  const popup = window.Notification?.permission === "granted";
  alerts.title = (enabled ? "Mute alerts" + (popup ? "" : " (sound only, allow notifications in site settings)") :
    "Enable sounds and desktop notifications") + " \u00B7 Sounds: elevenlabs.io";
}
function unlockAudio() {
  if (!enabled || !window.AudioContext) return;
  try {
    audio ??= new AudioContext();
    audio.resume().catch(() => {});
    sounds ??= Object.fromEntries(["done", "needs"].map(kind => [kind,
      fetch("/" + kind + ".mp3").then(r => r.arrayBuffer()).then(b => audio.decodeAudioData(b)).catch(() => null)]));
  } catch { /* Desktop notifications can still work. */ }
}
alerts.onclick = () => {
  enabled = !enabled;
  try { localStorage.setItem(alertKey, JSON.stringify(enabled)); } catch { /* session only */ }
  showAlerts();
  if (!enabled) { audio?.suspend().catch(() => {}); return; }
  unlockAudio();
  if (window.Notification?.permission === "default")
    Notification.requestPermission().then(showAlerts).catch(showAlerts);
};
// After reload a browser may require another gesture before allowing audio.
for (const event of ["click", "keydown"]) document.addEventListener(event, () => {
  if (enabled && audio?.state !== "running") unlockAudio();
}, true);
showAlerts();
if (enabled) unlockAudio();

function announceChanges() {
  const events = changes(office, stateOf);
  if (chatMin && !big && innerWidth > 820 && events.some(([k]) => k === "done")) {
    chatUnread = true;
    showChatMin();
  }
  if (!enabled || !events.length) return;
  // One chime per poll, giving urgent requests priority.
  const kind = events.some(([k]) => k === "needs") ? "needs" : "done";
  sounds?.[kind]?.then(buffer => {
    if (!enabled || !buffer || audio.state !== "running") return;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
  }).catch(() => {});
  if (window.Notification?.permission !== "granted") return;
  for (const [type, id] of events) {
    try {
      const note = new Notification(nameOf(id) + (type === "needs" ? " needs you" : " replied"),
        { body: "Wan Sdn Bhd", silent: true });
      note.onclick = () => { window.focus(); note.close(); };
    } catch { /* Windows notifications can be unavailable. */ }
  }
}

// Light mode: no shadows (set in office3d.js) and checks every 10 seconds instead of 4.
const light = $("light"), lightKey = "office-light";
let lightOn = load(lightKey, false) === true;
function showLight() {
  light.setAttribute("aria-pressed", String(lightOn));
  light.textContent = lightOn ? "Light mode on" : "Light mode off";
}
light.onclick = () => {
  lightOn = !lightOn;
  try { localStorage.setItem(lightKey, JSON.stringify(lightOn)); } catch { /* session only */ }
  location.reload(); // shadows are set when the 3D room is built
};
showLight();

let timer, asked = 0;
async function update() {
  clearTimeout(timer);
  const turn = ++asked;
  let next = null;
  try { next = await api(`state${channelId ? `?channel=${encodeURIComponent(channelId)}` : ""}`); } catch { /* shown as stopped below */ }
  if (turn !== asked) return; // a newer check is on its way
  // Check often only while the page is in view. Set before drawing, so a drawing problem can't stop the checks.
  timer = setTimeout(update, document.hidden && !enabled ? 30000 : lightOn ? 10000 : 4000);
  online = Boolean(next);
  if (next) { office = next; switching = false; takeChannel(); announceChanges(); }
  drawAll();
  if (next) {
    window.__officeState = office;
    window.dispatchEvent(new CustomEvent("office:state", { detail: office }));
  }
}

$("chat-form").onsubmit = async (event) => {
  event.preventDefault();
  if ($("chat-send").disabled || switching) return;
  const mine = draft, connectionId = office.connection, lead = office.channel.leadId, name = office.channel.name;
  const text = $("say").value.trim(), files = readyFiles("say");
  if (!files) return;
  if (!text && !files.length) { $("chat-error").textContent = "Write a message first."; return; }
  const to = { channelId: office.channel.id, recipientAgentId: mine.sendTo || named(text) || undefined, replyToMessageId: mine.replyTo?.id };
  const key = JSON.stringify([to, text, files]);
  if (mine.unsent?.key !== key) mine.unsent = { key, requestId: crypto.randomUUID() };
  $("chat-send").disabled = true;
  $("chat-error").textContent = mine.error = "";
  try {
    const sent = await api("post", { ...to, connectionId, text, files, requestId: mine.unsent.requestId });
    // Only the message that was sent is cleared, also when another channel is open by now.
    Object.assign(mine, { unsent: null }, mine.text.trim() === text && { text: "", replyTo: null, sendTo: "" });
    mine.files.splice(0, mine.files.length, ...mine.files.filter((f) => !files.includes(f.id)));
    if (draft === mine) {
      drawTray("say"); drawHint();
      if ($("say").value !== mine.text) $("say").value = mine.text;
      if (sent.confirmed) room?.fly(to.recipientAgentId || lead);
      $("talk").scrollTop = $("talk").scrollHeight;
    }
    await update();
  } catch (error) {
    mine.error = error.message;
    $("chat-error").textContent = draft === mine ? error.message : `Not sent in #${name}: ${error.message}`;
  }
  $("chat-send").disabled = false;
};
$("say").oninput = () => { draft.text = $("say").value; drawHint(); drawPeople(); };
$("to").onchange = () => { draft.sendTo = $("to").value; draft.replyTo = null; drawComposer(); };
$("reply-cancel").onclick = () => { draft.replyTo = null; draft.sendTo = ""; drawComposer(); };
// Enter sends. Alt+Enter (or Shift+Enter) starts a new line. While a word is still being composed, Enter only accepts it.
const enterSends = (form) => (event) => {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
  event.preventDefault();
  if (event.altKey) document.execCommand("insertText", false, "\n"); // keeps Undo working
  else if (!event.repeat) $(form).requestSubmit();
};
const sendSay = enterSends("chat-form");
$("say").onkeydown = (event) => { if (!peopleKey(event)) sendSay(event); };
$("say").onblur = () => closePeople();

// Typing @ offers the agents of the channel, as in OpenBot. One named agent gets the message itself, with more of them the lead hands it out.
let people = null; // { at, list, index } while the list is open
const members = () => office.agents.filter((a) => office.channel?.memberIds.includes(a.id));
function named(text) {
  const found = members().filter((a) => new RegExp(`(^|[^\\w@])@${a.name.replace(/[^\w-]/g, "\\$&")}(?![\\w-])`, "i").test(text));
  return found.length === 1 ? found[0].id : null;
}
function drawHint() {
  const one = !draft.sendTo && named($("say").value);
  $("chat-hint").textContent = one ? `This goes to ${nameOf(one)}` : "Enter to send, Alt + Enter for a new line, @ to name an agent";
}
function closePeople() { people = null; $("people").hidden = true; $("say").removeAttribute("aria-activedescendant"); }
function drawPeople(index = 0) {
  const box = $("say"), typed = box.value.slice(0, box.selectionStart).match(/(?:^|\s)@([\w-]{0,60})$/);
  const list = typed && !switching ? members().filter((a) => a.name.toLowerCase().includes(typed[1].toLowerCase())) : [];
  if (!list.length || (list.length === 1 && list[0].name === typed[1])) return closePeople();
  people = { at: box.selectionStart - typed[1].length, list, index: (index + list.length) % list.length };
  $("people").hidden = false;
  $("people").replaceChildren(...list.map((a, i) => {
    const row = el("div", { id: `person-${i}`, role: "option", ariaSelected: String(i === people.index), onpointerdown: (event) => { event.preventDefault(); pickPerson(i); } }, face(a.name), el("b", { textContent: a.name }), el("small", { textContent: a.title || "" }));
    return row;
  }));
  $("people").children[people.index].scrollIntoView({ block: "nearest" });
  box.setAttribute("aria-activedescendant", `person-${people.index}`);
}
function pickPerson(index) {
  const box = $("say");
  box.setSelectionRange(people.at, box.selectionStart);
  document.execCommand("insertText", false, `${people.list[index].name} `); // keeps Undo working
  closePeople();
}
function peopleKey(event) {
  if (!people || event.isComposing) return false;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") drawPeople(people.index + (event.key === "ArrowDown" ? 1 : -1));
  else if ((event.key === "Enter" && !event.altKey && !event.shiftKey) || event.key === "Tab") pickPerson(people.index);
  else if (event.key === "Escape") { closePeople(); event.stopPropagation(); }
  else return false;
  event.preventDefault();
  return true;
}

// Files for the message that is being written: chosen, pasted or dropped. They are saved on this computer when they are added.
const trays = { say: { list: draft.files, error: "chat-error" }, task: { list: [], error: "send-error" } };
function drawTray(which) {
  const { list } = trays[which];
  $(`${which}-files`).replaceChildren(...list.map((item) => {
    const remove = el("button", { type: "button", ariaLabel: `Remove ${item.name}`, textContent: "×", onclick: () => { const at = list.indexOf(item); if (at >= 0) list.splice(at, 1); drawTray(which); } });
    return el("span", { className: `added${item.problem ? " bad" : ""}` }, fileChip({ ...item, url: item.id && `/api/file?id=${item.id}`, note: item.problem || "Adding" }), remove);
  }));
}
async function addFiles(which, files) {
  const { list, error } = trays[which];
  if (which === "say" && (switching || !office.channel)) return;
  $(error).textContent = "";
  await Promise.all([...files].map(async (file) => {
    if (list.length >= 10) { $(error).textContent = "Add at most 10 files to one message."; return; }
    const item = { name: file.name || "file", size: file.size };
    list.push(item);
    drawTray(which);
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error("Too big, the limit is 25 MB");
      const response = await fetch(`/api/upload?name=${encodeURIComponent(item.name.toWellFormed?.() ?? item.name)}`, { method: "POST", headers: { "x-office": "1", "content-type": "application/octet-stream" }, body: file }).catch(() => { throw new Error("Could not be added"); });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      Object.assign(item, value);
    } catch (problem) { item.problem = problem.message; }
    drawTray(which);
  }));
}
// The ids to send, or null when a file is not ready.
function readyFiles(which) {
  const { list, error } = trays[which];
  if (list.every((f) => f.id)) return list.map((f) => f.id);
  $(error).textContent = list.some((f) => f.problem) ? "Remove the file that could not be added first." : "A file is still being added. Try again in a moment.";
  return null;
}
for (const [which, area] of [["say", "chat"], ["task", "panel"]]) {
  $(`${which}-attach`).onclick = () => $(`${which}-pick`).click();
  $(`${which}-pick`).onchange = (event) => { addFiles(which, [...event.target.files]); event.target.value = ""; $(which).focus(); };
  $(which).addEventListener("paste", (event) => {
    // Cells from a sheet come as text and as a picture. Then the text is meant.
    if (!event.clipboardData.files.length || event.clipboardData.types.includes("text/plain")) return;
    event.preventDefault();
    addFiles(which, event.clipboardData.files);
  });
  const hasFiles = (event) => event.dataTransfer?.types.includes("Files");
  $(area).addEventListener("dragover", (event) => { if (hasFiles(event)) $(area).classList.add("drop"); });
  $(area).addEventListener("dragleave", (event) => { if (!$(area).contains(event.relatedTarget)) $(area).classList.remove("drop"); });
  $(area).addEventListener("drop", (event) => { $(area).classList.remove("drop"); if (hasFiles(event)) addFiles(which, event.dataTransfer.files); });
}
// A file that is dropped beside the chat must not open in place of the office.
for (const name of ["dragover", "drop"]) addEventListener(name, (event) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); });

// Speaking instead of typing uses the browser's own speech service, only after a click.
const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
let listening = null;
for (const which of Speech ? ["say", "task"] : []) {
  const button = $(`${which}-mic`), error = trays[which].error;
  button.hidden = false;
  button.onclick = () => {
    if (listening) { listening.stop(); return; }
    if (!load("office-mic", false)) {
      if (!confirm("Your browser turns speech into text. To do that, it can send the sound to its maker, such as Google or Microsoft. Continue?")) return;
      localStorage.setItem("office-mic", "true");
    }
    const speech = listening = new Speech();
    Object.assign(speech, { continuous: true, lang: navigator.language });
    speech.onresult = (event) => {
      const words = [...event.results].slice(event.resultIndex).filter((r) => r.isFinal).map((r) => r[0].transcript.trim()).join(" ");
      const box = $(which);
      if (!words) return;
      box.value += `${box.value && !/\s$/.test(box.value) ? " " : ""}${words}`;
      box.dispatchEvent(new Event("input"));
    };
    speech.onerror = (event) => { if (!["no-speech", "aborted"].includes(event.error)) $(error).textContent = event.error === "not-allowed" ? "The browser does not allow the microphone here." : "Speech did not work. Type the message instead."; };
    speech.onend = () => { listening = null; button.setAttribute("aria-pressed", "false"); };
    button.setAttribute("aria-pressed", "true");
    try { speech.start(); } catch { speech.onend(); }
  };
}

// Search looks at the messages that are loaded here.
let find = "";
function closeFind() { find = ""; $("find").value = ""; $("find-bar").hidden = true; $("find-open").setAttribute("aria-expanded", "false"); }
$("find-open").onclick = () => {
  if (!$("find-bar").hidden) { closeFind(); drawTalk(); return; }
  $("find-bar").hidden = false; $("find-open").setAttribute("aria-expanded", "true"); $("find").focus();
};
$("find").oninput = () => { find = $("find").value.trim().toLowerCase(); drawTalk(); };
$("find").onkeydown = (event) => { if (event.key === "Escape") { event.stopPropagation(); closeFind(); drawTalk(); $("find-open").focus(); } };

const nearEnd = (box) => box.scrollHeight - box.scrollTop - box.clientHeight < 60;
function drawJump() { $("jump").hidden = nearEnd($("talk")); }
$("jump").onclick = () => { $("talk").scrollTop = $("talk").scrollHeight; };
// A picture gets its height only when it is loaded. The end of the chat stays in view then.
for (const id of ["talk", "messages"]) {
  let end = true;
  $(id).addEventListener("scroll", () => { end = nearEnd($(id)); if (id === "talk") drawJump(); });
  $(id).addEventListener("load", (event) => { if (end || event.target.closest(".line") === $(id).lastElementChild) $(id).scrollTop = $(id).scrollHeight; }, true);
}

// Floating desktop panels: left channels drawer (hidden by default) and minimisable bottom-right chat card.
let railOpen = load("office-rail", false) === true;
let chatMin = load("office-chat-min", false) === true;
let chatUnread = false;
function safeInsets() {
  if (innerWidth <= 820 || big) return { left: 10, right: 10, top: 64, bottom: !big && document.body.classList.contains("lab-open") ? 20 + $("lab").offsetHeight : 10 };
  const sideOpen = document.body.classList.contains("agents-open") || document.body.classList.contains("apps-open");
  const left = railOpen ? 250 : document.body.classList.contains("lab-open") ? 330 : sideOpen ? 296 : 14;
  const top = document.body.classList.contains("top-pills-wrap") ? 104 : 68;
  return { left, right: chatMin ? 14 : 348, top, bottom: 14 };
}
function showRail() {
  document.body.classList.toggle("rail-open", railOpen);
  $("rail-toggle").setAttribute("aria-expanded", String(railOpen));
  $("rail-toggle").title = railOpen ? "Hide channels (Esc)" : "Show channels";
  room?.nudge?.();
}
function setRailOpen(next) {
  railOpen = Boolean(next);
  try { localStorage.setItem("office-rail", JSON.stringify(railOpen)); } catch { /* session only */ }
  if (railOpen) window.dispatchEvent(new CustomEvent("office:rail-opened"));
  showRail();
}
function showChatMin() {
  const collapsed = chatMin && !big;
  document.body.classList.toggle("chat-min", collapsed);
  $("chat-toggle").querySelector(".dot").hidden = !chatUnread;
  const label = chatUnread ? "Open chat (new reply)" : "Open chat";
  $("chat-toggle").setAttribute("aria-label", label);
  $("chat-toggle").title = label;
  room?.nudge?.();
}
function setChatMin(next) {
  chatMin = Boolean(next);
  if (!chatMin) chatUnread = false;
  if (chatMin && big) {
    big = false;
    try { localStorage.setItem("office-big", "false"); } catch { /* session only */ }
    showBig();
  }
  try { localStorage.setItem("office-chat-min", JSON.stringify(chatMin)); } catch { /* session only */ }
  showChatMin();
}
$("rail-toggle").onclick = () => setRailOpen(!railOpen);
$("chat-min").onclick = $("panel-min").onclick = () => setChatMin(true);
$("chat-toggle").onclick = () => {
  const hadUnread = chatUnread;
  setChatMin(false);
  if (hadUnread) { const box = selected ? $("messages") : $("talk"); box.scrollTop = box.scrollHeight; }
  drawJump();
};
$("chat-toggle").addEventListener("dragenter", (event) => { if (event.dataTransfer?.types.includes("Files")) setChatMin(false); });

// The chat can take the whole page. The channels stay beside it when open.
let big = load("office-big", false) === true;
function showBig() {
  const ends = ["talk", "messages"].filter((id) => nearEnd($(id)));
  document.body.classList.toggle("big", big);
  if (big) chatUnread = false;
  for (const id of ["chat-big", "panel-big"]) {
    const text = big ? "Make the chat smaller (Esc)" : "Maximise the chat";
    $(id).setAttribute("aria-pressed", big); $(id).title = text; $(id).lastElementChild.textContent = text;
  }
  showChatMin();
  for (const id of ends) $(id).scrollTop = $(id).scrollHeight;
  drawJump(); placeQuota();
}
$("chat-big").onclick = $("panel-big").onclick = () => { big = !big; localStorage.setItem("office-big", JSON.stringify(big)); showBig(); };
$("panel-channel").onclick = () => { draft.sendTo = selected; draft.replyTo = null; closePanel(); drawComposer(); $("say").focus(); };
$("view").onclick = () => { view = room ? "simple" : "room"; localStorage.setItem("office-view", JSON.stringify(view)); showView(); };
$("recentre").onclick = () => room?.reset();
$("inspect").onclick = () => room?.inspect();

$("composer").onsubmit = async (event) => {
  event.preventDefault();
  if ($("send").disabled) return;
  const text = $("task").value.trim(), files = readyFiles("task"), tray = trays.task.list;
  if (!files) return;
  if (!text && !files.length) { $("send-error").textContent = "Write a task first."; return; }
  const to = { agentId: selected, threadId }, connectionId = office.connection;
  const here = () => selected === to.agentId && threadId === to.threadId;
  const key = JSON.stringify([to, text, files]);
  if (pending?.key !== key) pending = { key, requestId: crypto.randomUUID() };
  $("send").disabled = true;
  $("send-error").textContent = "";
  try {
    const sent = await api("send", { ...to, connectionId, text, files, requestId: pending.requestId });
    pending = null;
    tray.splice(0, tray.length, ...tray.filter((f) => !files.includes(f.id)));
    drawTray("task");
    // Leave a draft or conversation alone when the user moved on while it was sending.
    if (here() && $("task").value.trim() === text) { $("task").value = ""; threadId = sent.threadId; }
    await update();
  } catch (error) {
    if (here()) $("send-error").textContent = error.message;
    else alert(`This task was not sent: "${text.slice(0, 120)}"\n\n${error.message}`);
  }
  $("send").disabled = false;
};
$("task").onkeydown = enterSends("composer");
$("stop").onclick = async () => {
  if (!threadId) return;
  $("stop").disabled = true;
  $("send-error").textContent = "";
  try { await api("stop", { connectionId: office.connection, threadId }); await update(); }
  catch (error) { $("send-error").textContent = error.message; }
  $("stop").disabled = false;
};
$("panel-close").onclick = closePanel;
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || $("setup").open || event.isComposing) return;
  const inRail = $("rail").contains(document.activeElement) || document.activeElement === $("rail-toggle");
  if (big) $("chat-big").onclick();
  else if (inRail && railOpen && innerWidth > 820) { setRailOpen(false); $("rail-toggle").focus(); }
  else if (selected) closePanel();
  else if (railOpen && innerWidth > 820) { setRailOpen(false); $("rail-toggle").focus(); }
});
$("connection").onclick = () => { $("setup-error").textContent = ""; $("setup").showModal(); };
$("setup-close").onclick = () => $("setup").close();
$("setup").onclose = () => { $("key").value = ""; };
$("setup-form").onsubmit = async (event) => {
  event.preventDefault();
  $("setup-save").disabled = true;
  $("setup-error").textContent = "";
  try {
    await api("connect", { key: $("key").value });
    drawn = talkDrawn = "";
    selected = threadId = null;
    $("setup").close();
    await update();
  } catch (error) { $("setup-error").textContent = error.message; }
  $("setup-save").disabled = false;
};
$("disconnect").onclick = async () => {
  if (!confirm("Remove the saved key and the office's task list? Your chats in OpenBot stay.")) return;
  try { await api("disconnect", {}); selected = threadId = null; $("setup").close(); await update(); }
  catch (error) { $("setup-error").textContent = error.message; }
};
document.addEventListener("visibilitychange", () => { if (!document.hidden) update(); });

function tick() {
  const now = new Date();
  $("clock").textContent = now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
tick();
setInterval(tick, 10000);
showRail();
showBig();
showView();
window.__officeAgentStatus = (agent) => {
  const fresh = agentThreads(agent.id).some(unread), now = stateOf(agent);
  return {
    state: fresh ? "new" : now,
    status: fresh ? "New reply" : WORK_TEXT[now] || now,
    lead: agent.id === office.channel?.leadId,
    selected: agent.id === selected,
  };
};
window.addEventListener("office:pick-agent", (event) => {
  const id = event.detail?.id;
  if (id && office.agents.some((a) => a.id === id)) openAgent(id);
});
window.addEventListener("office:close-rail", () => { if (railOpen) setRailOpen(false); });
window.addEventListener("office:layout", () => room?.nudge?.());
update();

// New Year fireworks in the sky behind the office. A button on 31 December and 1 January, and a 5-minute show at midnight.
{
  const SHOW = 5 * 60000, still = matchMedia("(prefers-reduced-motion: reduce)");
  const COLOURS = ["#ffd479", "#ff6b5e", "#7be0ff", "#8dff9e", "#ff8ff0", "#b79bff", "#ffffff"];
  const sky = Object.assign(document.createElement("canvas"), { id: "fireworks", hidden: true });
  sky.setAttribute("aria-hidden", "true");
  const banner = Object.assign(document.createElement("p"), { id: "new-year", hidden: true });
  banner.setAttribute("role", "status");
  const button = Object.assign(document.createElement("button"), { id: "fireworks-on", type: "button", textContent: "Fireworks", hidden: true });
  document.body.prepend(sky);
  document.body.append(banner);
  $("tools").prepend(button);
  const pen = sky.getContext("2d"), any = (low, high) => low + Math.random() * (high - low);
  let until = 0, running = false, last = 0, next = 0, rockets = [], sparks = [];

  function burst({ x, y, colour }) {
    const n = lightOn ? 40 : 90, speed = any(150, 270), ring = Math.random() < 0.3, second = COLOURS[Math.floor(any(0, COLOURS.length))];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, v = speed * (ring ? 1 : Math.sqrt(Math.random()));
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: any(1.1, 2), colour: i % 3 ? colour : second });
    }
  }
  function draw(time) {
    const dt = Math.min(0.05, (time - last) / 1000 || 0), w = innerWidth, h = innerHeight, scale = Math.min(devicePixelRatio || 1, 2);
    last = time;
    if (sky.width !== Math.round(w * scale) || sky.height !== Math.round(h * scale)) { sky.width = Math.round(w * scale); sky.height = Math.round(h * scale); }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.globalCompositeOperation = "lighter";
    pen.lineCap = "round";
    if (Date.now() < until && time > next) {
      // Mostly at the sides, where the building does not hide the sky
      const x = w * (Math.random() < 0.8 ? (Math.random() < 0.5 ? any(0.04, 0.27) : any(0.73, 0.96)) : any(0.27, 0.73));
      rockets.push({ x, y: h, top: h * any(0.14, 0.5), colour: COLOURS[Math.floor(any(0, COLOURS.length))] });
      next = time + (lightOn ? any(700, 1300) : any(250, 700));
    }
    rockets = rockets.filter((r) => {
      r.y -= h * 0.85 * dt;
      pen.globalAlpha = 0.8; pen.strokeStyle = "#ffe6b0"; pen.lineWidth = 2;
      pen.beginPath(); pen.moveTo(r.x, r.y); pen.lineTo(r.x, r.y + 16); pen.stroke();
      if (r.y > r.top) return true;
      burst(r);
      return false;
    });
    sparks = sparks.filter((s) => {
      s.age += dt;
      if (s.age >= s.life) return false;
      const slow = Math.exp(-1.5 * dt);
      s.vx *= slow; s.vy = s.vy * slow + 55 * dt; s.x += s.vx * dt; s.y += s.vy * dt;
      pen.globalAlpha = (1 - s.age / s.life) ** 0.7; pen.strokeStyle = s.colour; pen.lineWidth = 2.2;
      pen.beginPath(); pen.moveTo(s.x, s.y); pen.lineTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07); pen.stroke();
      return true;
    });
    pen.globalAlpha = 1;
    if (Date.now() < until || rockets.length || sparks.length) requestAnimationFrame(draw);
    else { running = false; sky.hidden = true; }
  }
  function launch(end) {
    until = Math.max(until, end);
    if (running || still.matches) return;
    running = true; sky.hidden = false; last = performance.now(); next = 0;
    requestAnimationFrame(draw);
  }
  function say(text) {
    if (banner.textContent !== text) banner.textContent = text;
    banner.hidden = !text;
  }
  function check() {
    const now = new Date(), day = now.getDate(), eve = now.getMonth() === 11 && day === 31, first = now.getMonth() === 0 && day === 1;
    button.hidden = still.matches || !(eve || first);
    const left = Math.ceil((new Date(now.getFullYear() + 1, 0, 1) - now) / 1000), end = new Date(now.getFullYear(), 0, 1).getTime() + SHOW;
    if (first && now < end) { say(`Happy New Year ${now.getFullYear()}!`); launch(end); }
    else say(eve && left <= 10 ? String(left) : "");
  }
  button.onclick = () => launch(Date.now() + 20000);
  check();
  setInterval(check, 500);
}

// An emergency call for the heroes: a villain attacks or somebody needs help. The 3D room moves the heroes and the jet,
// this part shows the message and draws the mission. By the button, and by itself now and then.
{
  const CALLS = [
    { kind: "VILLAIN ATTACK", scene: "robot", title: "Captain Rust attacks the city!", detail: "His giant robot is breaking the towers.", order: "A giant robot in the city. Everyone, to the jet!", bar: "ROBOT POWER", win: "The robot is broken. The city is safe.", face: [392, 62, 120] },
    { kind: "VILLAIN ATTACK", scene: "ships", title: "Queen Zorbina is attacking!", detail: "Three of her ships are over the city.", order: "Three enemy ships. We stop them now!", bar: "ENEMY SHIPS", win: "All three ships are down. The city is safe.", face: [320, 50, 112] },
    { kind: "HELP NEEDED", scene: "fire", title: "Fire in a tall building!", detail: "Five people are stuck on the roof.", order: "Five people need us. Move, move!", bar: "PEOPLE STILL ON THE ROOF", win: "All five people are safe." },
    { kind: "HELP NEEDED", scene: "bridge", title: "A bus hangs from a broken bridge!", detail: "There are children on the bus.", order: "Children on that bus. No time to lose!", bar: "BUS IN DANGER", win: "The bus and all the children are safe." },
  ];
  const W = 640, H = 360, SKIN = ["#f0c39c", "#e3ad82", "#f3cfae", "#c98f63", "#d9a379", "#a86f49"], HAIR = ["#17181b", "#2a1c14", "#1d1f26", "#6b4424", "#b98a3e"];
  const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v)), soft = (v, a, b) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); }, mix = (a, b, k) => a + (b - a) * k;
  const make = (tag, set, ...kids) => { const node = Object.assign(document.createElement(tag), set); node.append(...kids); return node; };
  const edge = make("div", { id: "crisis-edge", hidden: true }); edge.setAttribute("aria-hidden", "true");
  const kind = make("b", {}), title = make("strong", {}), detail = make("span", {}), text = make("div", {}, kind, title, detail);
  const stop = make("button", { type: "button", textContent: "Stop" });
  const box = make("section", { id: "crisis", hidden: true }, text, stop); text.setAttribute("role", "status"); box.setAttribute("aria-label", "Emergency call");
  const canvas = make("canvas", { width: W * 2, height: H * 2 }), view = make("figure", { id: "mission", hidden: true }, canvas); canvas.setAttribute("role", "img");
  const button = make("button", { id: "emergency-on", type: "button", textContent: "Emergency", title: "Send the free heroes on a mission" });
  document.querySelector("main").append(edge, view, box);
  $("tools").prepend(button);
  const pen = canvas.getContext("2d");
  let call = null, crew = [], stars = 0, time = 0, siren = 0, hide = 0, lastCall = -1;

  // ---- drawing helpers
  const shape = (colour, draw) => { pen.fillStyle = colour; pen.beginPath(); draw(); pen.fill(); };
  const rect = (colour, x, y, w, h, r = 0) => shape(colour, () => pen.roundRect(x, y, w, h, r));
  const dot = (colour, x, y, r) => shape(colour, () => pen.arc(x, y, r, 0, 7));
  const line = (colour, width, ...points) => { pen.strokeStyle = colour; pen.lineWidth = width; pen.beginPath(); points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.stroke(); };
  const at = (x, y, turn, size, draw) => { pen.save(); pen.translate(x, y); pen.rotate(turn); pen.scale(size, Math.abs(size)); draw(); pen.restore(); };
  const noise = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
  // One hero, about 60 high, looking to the right. fly: 0 stands, 1 flies flat. fist: 0 to 1. hips, block: the arms. glide: a wide cape. pack: a jet pack. hold: a trident or a sword.
  function hero(who, x, y, { fly = 0, fist = 0, size = 1, turn = 0, cheer = 0, run = 0, hips = 0, block = 0, glide = 0, pack = 0, stab = 0, hold = "" } = {}) {
    const h = who?.hero, suit = h?.suit || who?.color || "#4c6a94", trim = h?.trim || "#e8edf5", glove = h?.glove || trim, boot = h?.boot || "#2b3448", skin = SKIN[h?.skin ?? 0], hair = HAIR[h?.hair ?? 1], sway = Math.sin(time * 9 + x * 0.05);
    const line2 = (colour, width, ...points) => { line("rgba(190,214,255,.55)", width + 2, ...points); line(colour, width, ...points); }; // a thin light rim, so a dark suit shows at night
    at(x, y, turn + fly * 1.15, size, () => {
      pen.lineCap = pen.lineJoin = "round";
      if (h?.back === "cape") shape(h.id === "brucewayne" ? "#2c313b" : trim, () => { pen.moveTo(-5, -44); pen.lineTo(5, -44); pen.quadraticCurveTo(-4, -20, -8 - sway * 2, 6 + fly * 14 - glide * 10); pen.lineTo(-17 - sway * 3 - glide * 14, 2 + fly * 18 - glide * 14); pen.lineTo(-24 - fly * 4 + sway * 3 - glide * 24, 6 + fly * 8 - glide * 28); pen.quadraticCurveTo(-14, -24, -5, -44); });
      if (pack) { shape("#ffb545", () => { pen.moveTo(-13, -22); pen.lineTo(-9, -22 + 26 * pack * (0.8 + Math.sin(time * 40) * 0.2)); pen.lineTo(-5, -22); }); rect("#c3cad6", -14, -42, 9, 21, 4); }
      const step = (1 - fly) * 4;
      for (const side of [-1, 1]) { const go = run * Math.sin(time * 24) * side, foot = side * step * (1 - run) - fly * 1.5 + go * 11, up = -2 - run * Math.max(0, -go) * 5; line2(h?.legs || suit, 7, [side * 2.5, -20], [foot, up - 1]); line2(boot, 7.5, [foot, up - 7], [foot, up]); }
      if (h?.back === "shield") { dot("#d2a842", -7, -32, 9.5); dot("#951e2b", -7, -32, 7); dot("#d9b85d", -7, -32, 3); }
      line2(suit, 13, [0, -39], [0, -24]); line(h?.belt || trim, 3.4, [-6, -21], [6, -21]);
      if (hasEmblem(h?.id)) at(1, -33.5, 0, size < 0 ? -1 : 1, () => emblem(pen, h.id, 0, 0, 13)); // never mirrored
      else dot("#cfe6ff", 1.5, -36, 2.6);
      const up = -cheer * 24, reach = 7 + fist * 12; // the arms
      const hand = [6 + reach, -33 - fist * 10 + up * 0.95];
      if (hold === "trident") at(hand[0], hand[1], -0.1 + stab * 1.35, 1, () => { line("#f1cf6a", 3, [0, 30], [0, -30]); line("#f1cf6a", 2.6, [-7, -42], [-7, -31], [7, -31], [7, -42]); line("#fff0b8", 2.6, [0, -30], [0, -46]); });
      if (hold === "sword") at(hand[0], hand[1], 0.75, 1, () => { line("#d2a842", 3.4, [-6, -4], [6, -4]); line("#eef4ff", 4, [0, -5], [0, -36]); line("#fff", 1.4, [0, -5], [0, -34]); });
      if (hips && !cheer) for (const side of [-1, 1]) { line2(suit, 5.5, [side * 5, -40], [side * 13, -31], [side * 7, -24]); dot(glove, side * 7, -24, 3.4); }
      else if (block) { line2(suit, 5.5, [-4, -40], [8, -34], [13, -44]); line2(suit, 5.5, [5, -40], [13, -33], [11, -46]); line("#e9eef6", 6, [11, -38], [13, -43]); dot(glove, 12, -47, 3.8); }
      else {
      line2(suit, 5.5, [-5, -40], [-11 + cheer * 1, -30 + up * 0.9]); dot(glove, -12 + cheer, -27 + up * 1.15, 3.6);
      line2(suit, 5.5, [5, -40], [5 + reach * 0.9, -34 - fist * 8 + up * 0.7]); dot(glove, ...hand, 4);
      }
      dot("rgba(190,214,255,.55)", 0, -52, 8.6); dot(skin, 0, -52, 7.6);
      if (h?.gear === "cowl" || h?.gear === "speedcowl") {
        shape(h.gear === "cowl" ? "#2a2e36" : h.suit, () => { pen.arc(0, -52, 8, Math.PI * 0.86, Math.PI * 2.1); pen.lineTo(1, -50); pen.closePath(); });
        if (h.gear === "cowl") for (const side of [-5, 4]) shape("#2a2e36", () => { pen.moveTo(side - 2.6, -57); pen.lineTo(side, -66); pen.lineTo(side + 2.6, -57); });
        else line(h.trim, 2, [-3, -55], [-9, -58]);
        dot("#fff", 3.6, -53, 1.4);
      } else {
        shape(hair, () => { pen.arc(0, -53.5, 8, Math.PI * 0.8, Math.PI * 1.95); pen.closePath(); });
        if (h?.feminine || h?.hair === 3) shape(hair, () => { pen.moveTo(-7.6, -55); pen.quadraticCurveTo(-13 - sway, -44, -9 - sway * 2, -36); pen.lineTo(-3, -44); pen.closePath(); });
        if (h?.gear === "tiara") line("#f3d276", 2, [-5, -57], [7, -56]);
        dot("#1b2230", 4, -52, 1.1);
      }
    });
  }
  function person(x, y, colour, wave = 0) { dot("#f0c39c", x, y - 17, 3.6); line(colour, 6, [x, y - 11], [x, y - 5]); line("#26334a", 2.6, [x - 1.6, y - 4], [x - 1.6, y]); line("#26334a", 2.6, [x + 1.6, y - 4], [x + 1.6, y]); for (const side of [-1, 1]) line(colour, 2.4, [x + side * 2.5, y - 11], [x + side * 6, y - (wave ? 18 + Math.sin(time * 8 + x) * 2.5 : 6)]); }
  function words(say, x, y, size, colour = "#ffd84a", turn = -0.12) {
    if (size <= 0) return;
    at(x, y, turn, size, () => {
      shape("#fff", () => { for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, r = i % 2 ? 25 : 40; pen.lineTo(Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.75); } });
      pen.font = "900 26px Bahnschrift, Impact, 'Segoe UI', sans-serif"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.lineWidth = 6; pen.strokeStyle = "#a32020"; pen.strokeText(say, 0, 1); pen.fillStyle = colour; pen.fillText(say, 0, 1); pen.textBaseline = "alphabetic";
    });
  }
  const flame = (x, y, size, n) => { if (size > 0.03) for (const [k, colour] of [[1, "#e8501f"], [0.68, "#ff9b2e"], [0.36, "#ffe27a"]]) shape(colour, () => { const top = y - size * 34 * k * (0.86 + Math.sin(time * 7 + n * 2.1) * 0.14), wide = size * 11 * k; pen.moveTo(x - wide, y); pen.quadraticCurveTo(x - wide * 1.3, y - size * 13 * k, x + Math.sin(time * 5 + n) * 4 * size, top); pen.quadraticCurveTo(x + wide * 1.3, y - size * 13 * k, x + wide, y); }); };
  const smoke = (x, y, size, n) => { for (let i = 0; i < 5; i++) { const u = (time * 0.35 + i / 5 + n) % 1; dot(`rgba(70,76,92,${0.42 * (1 - u) * size})`, x + Math.sin(u * 5 + n * 9 + i) * 9, y - u * 62, 5 + u * 15); } };
  const boom = (x, y, k) => { if (k <= 0 || k >= 1) return; const r = 12 + Math.sqrt(k) * 42; pen.globalAlpha = 1 - k; dot("#ff7a2e", x, y, r); dot("#ffc24a", x, y, r * 0.68); dot("#fff1c0", x, y, r * 0.35); for (let i = 0; i < 9; i++) { const a = i * 0.7; line("#ffc24a", 3, [x + Math.cos(a) * r, y + Math.sin(a) * r], [x + Math.cos(a) * (r + 13), y + Math.sin(a) * (r + 13)]); } pen.globalAlpha = 1; };
  const GROUND = 312, FEET = GROUND + 14, LONG = 22; // LONG: seconds of a mission (AWAY in office3d.js)
  function city(gap) {
    const sky = pen.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#0d1636"); sky.addColorStop(0.65, "#3a3a78"); sky.addColorStop(1, "#c46a5e"); pen.fillStyle = sky; pen.fillRect(0, 0, W, H);
    for (let i = 0; i < 46; i++) dot(`rgba(255,255,255,${0.35 + noise(i + 3) * 0.5})`, noise(i) * W, noise(i + 90) * 170, 0.6 + noise(i + 40));
    dot("#f7ecc8", 92, 74, 25); dot("#e6d6a6", 84, 68, 5); dot("#e6d6a6", 100, 84, 3.5);
    for (const [far, colour, lamp] of [[0, "#1c2450", "#5d6aa8"], [1, "#141a3a", "#ffd98a"]]) for (let i = 0; i < 15; i++) {
      const x = i * 46 - 14 + far * 17, h = 58 + noise(i * 3 + far * 50) * (far ? 74 : 124);
      if (gap && far) continue;
      rect(colour, x, GROUND - h, 38, h);
      for (let row = 0; row < h / 15 - 1; row++) for (let c = 0; c < 3; c++) if (noise(i * 31 + row * 7 + c + far * 400) > 0.5) rect(lamp, x + 6 + c * 10, GROUND - h + 8 + row * 15, 5, 7);
    }
    if (!gap) rect("#2a3047", 0, GROUND, W, H - GROUND);
  }
  function sea(x, y, wide = W - x) { rect("#17406b", x, y, wide, H - y); for (let i = 0; i < wide / 44; i++) for (let r = 0; r < (H - y) / 15; r++) { const from = x + 8 + i * 44 + (r % 2) * 18 + Math.sin(time + i + r) * 5; if (from + 20 < x + wide) line("rgba(160,215,255,.38)", 1.6, [from, y + 7 + r * 14], [from + 20, y + 7 + r * 14]); } }
  const harbour = () => { rect("#59627e", 0, FEET + 9, W, 5); sea(0, FEET + 14); }; // water in front of the street, for ArthurCurry's friends

  // ---- What each hero can do. Only ClarkKent flies.
  const tags = [], idOf = (who) => who.hero?.id || "other", has = (id) => crew.some((who) => idOf(who) === id);
  const during = (k, a, b) => soft(k, a, a + 0.08) * (1 - soft(k, b - 0.08, b)), trip = (k) => soft(k, 0.02, 0.26) * (1 - soft(k, 0.8, 1));
  const toward = (a, b, k) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) }), hop = (a, b, k, high) => ({ x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) - Math.sin(k * Math.PI) * high });
  const TAG = { clarkkent: "#8fc8ff", brucewayne: "#d5deee", dianaprince: "#ffcf70", barryallen: "#ffef7a", arthurcurry: "#7ff0c4", other: "#e8edf5" };
  const tag = (who, say, x, y, k) => { if (k > 0.03) tags.push({ say, x, y: y - 80, colour: TAG[idOf(who)], k }); }; // the name of the power, over the hero
  function drawTags() {
    const done = [];
    pen.font = "800 13px 'Segoe UI', sans-serif"; pen.textAlign = "center";
    for (const t of tags.splice(0)) {
      const w = pen.measureText(t.say).width + 20, x = clamp(t.x, w / 2 + 6, W - w / 2 - 6); let y = clamp(t.y, 52, H - 14);
      for (let i = 0; i < 6 && done.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 4 && Math.abs(o.y - y) < 23); i++) y += 23;
      done.push({ x, y, w }); pen.globalAlpha = t.k; rect(t.colour, x - w / 2 - 1.5, y - 12.5, w + 3, 23, 11.5); rect("#0b1226", x - w / 2, y - 11, w, 20, 10); pen.fillStyle = t.colour; pen.fillText(t.say, x, y + 3.8); pen.globalAlpha = 1;
    }
  }
  const beam = (colour, x1, y1, x2, y2, width, k = 1) => { pen.lineCap = "round"; pen.globalAlpha = 0.35 * k; line(colour, width * 3.4, [x1, y1], [x2, y2]); pen.globalAlpha = k; line(colour, width, [x1, y1], [x2, y2]); line("#fff", width * 0.4, [x1, y1], [x2, y2]); pen.globalAlpha = 1; };
  const sparks = (x, y, colour, k) => { pen.lineCap = "round"; for (let i = 0; i < 9; i++) { const a = i * 0.7 + Math.floor(time * 12) * 1.3, r = 7 + noise(i + Math.floor(time * 12)) * 15; line(colour, 2.2 * k, [x + Math.cos(a) * 5, y + Math.sin(a) * 5], [x + Math.cos(a) * r, y + Math.sin(a) * r]); } dot("#fff", x, y, 5 * k); };
  function spray(x1, y1, x2, y2, high, colour, size, n = 26) { for (let q = 0; q < n; q++) { const u = (time * 1.3 + q / n) % 1; pen.globalAlpha = 0.9 - u * 0.45; dot(colour, mix(x1, x2, u) + Math.sin(q * 3) * u * 6, mix(y1, y2, u) - Math.sin(u * Math.PI) * high + Math.cos(q * 5) * u * 7, size * (0.6 + u * 1.3)); } pen.globalAlpha = 1; }
  const splash = (x, y, k, size = 1) => { if (k <= 0 || k >= 1) return; pen.globalAlpha = 1 - k; for (let i = 0; i < 13; i++) { const a = -Math.PI * (0.12 + (i / 12) * 0.76), r = Math.sqrt(k) * (28 + noise(i) * 30) * size; dot("#c9ecff", x + Math.cos(a) * r, y + Math.sin(a) * r * 1.3 + k * k * 42 * size, 4 * size * (1 - k * 0.5)); } pen.globalAlpha = 1; };
  const foam = (x, y, wide = 20) => { pen.lineCap = "round"; line("rgba(225,245,255,.85)", 2.6, [x - wide, y + 1], [x - wide * 0.4, y - 1], [x + wide * 0.4, y + 1], [x + wide, y - 1]); };
  const rope = (x1, y1, x2, y2, colour, width, wave = 0) => { const points = Array.from({ length: 17 }, (_, j) => { const u = j / 16; return [mix(x1, x2, u), mix(y1, y2, u) + Math.sin(u * 13 - time * 9) * wave * Math.sin(u * Math.PI)]; }); pen.lineCap = pen.lineJoin = "round"; line(colour, width, ...points); };
  function lasso(x, y, goal, k) { // thrown by k, golden and glowing
    const tip = toward({ x, y }, goal, k), wave = 13 * (1 - soft(k, 0.8, 1)); if (k < 0.03) return;
    rope(x, y, tip.x, tip.y, "rgba(255,205,80,.35)", 9, wave); rope(x, y, tip.x, tip.y, "#ffd65c", 3, wave); rope(x, y, tip.x, tip.y, "#fff6cf", 1, wave);
    for (const [colour, width] of [["rgba(255,205,80,.35)", 8], ["#ffd65c", 3]]) { pen.strokeStyle = colour; pen.lineWidth = width; pen.beginPath(); pen.ellipse(tip.x, tip.y, goal.rx || 20, goal.ry || 8, goal.lean || 0, 0, 7); pen.stroke(); }
  }
  function jagged(points, seed) { const now = Math.floor(time * 18); points = points.map(([x, y], j) => [x + (noise(j * 3 + seed + now) - 0.5) * 11, y + (noise(j * 5 + seed + now + 7) - 0.5) * 13]); pen.lineCap = pen.lineJoin = "round"; line("rgba(255,214,70,.3)", 7, ...points); line("#ffe04f", 2.4, ...points); line("#fff", 0.9, ...points); }
  // BarryAllen on a path: lightning and pale copies behind him
  function dash(who, path, u, back = 0.16, pose = {}) {
    const p = path(clamp(u)), lay = (q, up) => [q.x + up * Math.sin(-(q.turn || 0)), q.y + up * Math.cos(q.turn || 0)];
    for (const up of [-12, -28, -44]) jagged(Array.from({ length: 9 }, (_, j) => lay(path(clamp(u - back * (1 - j / 8))), up)), up);
    for (const j of [3, 2, 1]) { const q = path(clamp(u - back * 0.24 * j)); pen.globalAlpha = 0.34 - j * 0.08; hero(who, q.x, q.y, { run: 1, turn: q.turn || 0, size: q.flip ? -1 : 1 }); }
    pen.globalAlpha = 1; hero(who, p.x, p.y, { run: 1, fist: 0.3, turn: (p.turn || 0) + (p.flip ? -0.16 : 0.16), size: p.flip ? -1 : 1, ...pose });
    return p;
  }
  function along(points) { // a path over corners; he runs up walls too
    const far = [0]; points.forEach(([x, y], j) => { if (j) far.push(far[j - 1] + Math.hypot(x - points[j - 1][0], y - points[j - 1][1])); });
    return (u) => { const d = u * far.at(-1); let j = 1; while (j < points.length - 1 && far[j] < d) j++; const [a, b] = [points[j - 1], points[j]], k = clamp((d - far[j - 1]) / (far[j] - far[j - 1] || 1)), wall = Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]); return { x: mix(a[0], b[0], k), y: mix(a[1], b[1], k), turn: wall ? -Math.PI / 2 : 0, flip: wall ? b[1] > a[1] : b[0] < a[0] }; };
  }
  function whirl(x, y, top, k) { pen.lineCap = "round"; for (let j = 0; j < 12; j++) { const u = j / 11, r = 14 + u * 34, a = time * 14 + j * 0.8; pen.strokeStyle = `rgba(214,232,255,${0.6 * k})`; pen.lineWidth = 3; pen.beginPath(); pen.ellipse(x + Math.sin(time * 5 + j * 0.6) * 5, mix(y, top, u), r, r * 0.24, 0, a, a + 4.4); pen.stroke(); } }
  function clock(x, y, r, k) { // time runs back: a blue light and a clock with its hands turning the wrong way
    if (k < 0.02) return;
    rect(`rgba(40,120,255,${0.26 * k})`, 0, 0, W, H); pen.globalAlpha = k * 0.85; dot("rgba(8,22,62,.72)", x, y, r); pen.strokeStyle = "#9fe0ff"; pen.lineWidth = 4; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.stroke();
    for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; line("#9fe0ff", i % 3 ? 2 : 4, [x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82], [x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92]); }
    pen.lineCap = "round"; for (const [speed, long, width] of [[-9, 0.72, 3], [-1.4, 0.48, 5]]) line("#fff", width, [x, y], [x + Math.cos(time * speed) * r * long, y + Math.sin(time * speed) * r * long]); dot("#ffe04f", x, y, 5); pen.globalAlpha = 1;
  }
  const calls = (x, y, k) => { for (let j = 0; j < 3; j++) { const u = (time * 1.1 + j / 3) % 1; pen.strokeStyle = `rgba(127,240,196,${(1 - u) * k})`; pen.lineWidth = 2.6; pen.beginPath(); pen.arc(x, y, 12 + u * 38, 0, 7); pen.stroke(); } }; // ArthurCurry talks to the sea
  const whale = (x, y, turn, size) => at(x, y, turn, size, () => {
    shape("#2f527f", () => { pen.moveTo(-58, -2); pen.quadraticCurveTo(-84, -8, -92, -28); pen.quadraticCurveTo(-78, -26, -72, -17); pen.quadraticCurveTo(-70, -30, -56, -36); pen.quadraticCurveTo(-60, -18, -48, -8); });
    shape("#3d6aa0", () => { pen.moveTo(-62, -4); pen.bezierCurveTo(-30, -38, 34, -40, 60, -12); pen.bezierCurveTo(68, 4, 50, 22, 18, 23); pen.bezierCurveTo(-14, 24, -44, 10, -62, -4); });
    shape("#c5dcee", () => { pen.moveTo(63, -2); pen.bezierCurveTo(56, 18, 30, 24, 8, 22); pen.bezierCurveTo(-6, 21, -20, 16, -28, 11); pen.quadraticCurveTo(24, 16, 63, -2); }); for (let i = 0; i < 4; i++) line("#8fb2cf", 1.2, [10 + i * 11, 11 - i * 2.6], [6 + i * 11, 20 - i * 2]);
    shape("#2f527f", () => { pen.moveTo(12, 10); pen.quadraticCurveTo(2, 34, -14, 36); pen.quadraticCurveTo(-8, 20, -4, 9); }); dot("#fff", 42, -7, 3.4); dot("#10203a", 43, -7, 2);
  });
  const dolphin = (x, y, turn, size) => at(x, y, turn, size, () => { shape("#8fa9c4", () => { pen.moveTo(-26, 2); pen.bezierCurveTo(-12, -13, 14, -13, 24, -3); pen.lineTo(34, 0); pen.lineTo(24, 4); pen.bezierCurveTo(10, 10, -10, 8, -26, 2); }); shape("#6f8cab", () => { pen.moveTo(-24, 1); pen.lineTo(-37, -8); pen.lineTo(-33, 2); pen.lineTo(-38, 10); pen.moveTo(-2, -9); pen.lineTo(-9, -20); pen.lineTo(8, -9); }); dot("#10203a", 20, -3, 1.6); });
  const leap = (x, y, k, wide, high, size, draw) => { if (k <= 0 || k >= 1) return; pen.save(); pen.beginPath(); pen.rect(0, 0, W, y); pen.clip(); draw(x + (k - 0.5) * wide, y + 34 * size - Math.sin(k * Math.PI) * high, (k - 0.5) * 2.1, size); pen.restore(); splash(x - wide * 0.42, y, k * 2.4, size); splash(x + wide * 0.42, y, (k - 0.72) * 3.4, size); }; // out of the water and back
  function octopus(x, y, k, hold) { // two arms hold the target
    if (k < 0.02) return;
    const up = y + 44 * (1 - k); pen.save(); pen.beginPath(); pen.rect(0, 0, W, y); pen.clip(); pen.lineCap = pen.lineJoin = "round";
    hold.forEach((goal, j) => { const from = { x: x + (j - (hold.length - 1) / 2) * 34, y: y + 8 }, points = Array.from({ length: 15 }, (_, q) => { const u = (q / 14) * k; return [mix(from.x, goal.x, u) + Math.sin(u * 5 + time * 2.4 + j) * 15 * (1 - u * 0.5) + Math.sin(u * Math.PI) * (j % 2 ? 34 : -34), mix(from.y, goal.y, u)]; }); line("#7a3a92", 15, ...points); line("#a55fc0", 9, ...points); for (let q = 1; q < 14; q += 2) dot("#efc3ff", points[q][0], points[q][1], 2.2); });
    dot("#8c47a6", x, up - 18, 27); shape("#8c47a6", () => pen.ellipse(x, up, 33, 18, 0, 0, 7)); for (const side of [-1, 1]) { dot("#fff", x + side * 10, up - 16, 6.5); dot("#1d1030", x + side * 10 - 2, up - 15, 3.2); } pen.restore(); foam(x, y, 42);
  }
  function wet(who, x, level, pose = {}) { pen.save(); pen.beginPath(); pen.rect(0, 0, W, level); pen.clip(); hero(who, x, level + 25 + Math.sin(time * 2.4 + x) * 2, { hold: "trident", ...pose }); pen.restore(); foam(x, level); } // in the water up to the hips
  const punch = (say, x, y, k) => { if (k > 0 && k < 1) words(say, x, y, Math.sin(k * Math.PI) * 0.9); };
  const head = (p, turn) => ({ x: p.x + 4 * Math.cos(turn) + 52 * Math.sin(turn), y: p.y + 4 * Math.sin(turn) - 52 * Math.cos(turn) });

  // One turn of a hero. h: where the hero waits, k: 0 to 1 of the turn, T: the enemy
  const POWER = {
    heat(who, h, k, T) { const m = trip(k), p = toward(h, { x: T.x - 180, y: T.y + 48 }, m), lean = 0.16 + m * (1 - m) * 3, on = during(k, 0.3, 0.8), e = head(p, lean); hero(who, p.x, p.y, { turn: lean, hips: 1 }); if (on > 0.05) { for (const d of [-2, 2]) beam("#ff3322", e.x, e.y + d, mix(e.x, T.x, on), mix(e.y, T.y, on) + d, 2.6); if (on > 0.9) sparks(T.x, T.y, "#ffb060", 1); } tag(who, "HEAT VISION", p.x, p.y, during(k, 0.1, 0.96)); },
    freeze(who, h, k, T) { const m = trip(k), p = toward(h, { x: T.x - 150, y: T.y + 46 }, m), lean = 0.16 + m * (1 - m) * 3, on = during(k, 0.28, 0.82), e = head(p, lean); hero(who, p.x, p.y, { turn: lean, hips: 1 }); if (on > 0.05) { pen.globalAlpha = on; spray(e.x + 5, e.y + 3, T.x, T.y, 0, "#e6f8ff", 5, 34); pen.globalAlpha = on * 0.7; shape("#d9f4ff", () => pen.ellipse(T.x, T.y, T.rx || 46, T.ry || 17, 0, 0, 7)); pen.globalAlpha = 1; for (let j = 0; j < 7; j++) shape("#f4fcff", () => { const x = T.x - 36 + j * 12; pen.moveTo(x - 4, T.y + 8); pen.lineTo(x + 4, T.y + 8); pen.lineTo(x, T.y + 8 + on * (12 + (j % 3) * 7)); }); } tag(who, "FREEZE BREATH", p.x, p.y, during(k, 0.1, 0.96)); },
    steel(who, h, k, T) { // the enemy's ray does nothing to him, then he hits back
      const m = trip(k), hit = soft(k, 0.58, 0.68) * (1 - soft(k, 0.76, 0.84)), p = toward(toward(h, { x: T.x - 128, y: T.y + 40 }, m), { x: T.x - 34, y: T.y + 30 }, hit), on = during(k, 0.26, 0.56);
      hero(who, p.x, p.y, { fly: hit * 0.8 + m * (1 - m) * 2.4, hips: hit > 0.05 ? 0 : 1, fist: hit }); if (on > 0.05) { beam(T.ray || "#ff9a2e", T.eye.x, T.eye.y, p.x + 8, p.y - 34, 6, on); sparks(p.x + 9, p.y - 34, "#ffe08a", 1.3); }
      punch("POW!", T.x + 10, T.y - 34, (k - 0.62) / 0.2); tag(who, k < 0.57 ? "NOTHING HURTS HIM" : "SUPER STRENGTH", p.x, p.y, during(k, 0.1, 0.96));
    },
    strong(who, h, k, T) { const hit = soft(k, 0.1, 0.4) * (1 - soft(k, 0.6, 0.95)), p = toward(h, { x: T.x - 38, y: T.y + 26 }, hit); hero(who, p.x, p.y, { fly: k < 0.5 ? 0.9 * Math.min(1, k * 8) : 0.5 * hit, fist: k < 0.6 ? 1 : 0.3 }); punch("POW!", T.x + 6, T.y - 30, (k - 0.36) / 0.28); tag(who, "FLIGHT + SUPER STRENGTH", p.x, p.y, during(k, 0.06, 0.94)); },
    scan(who, h, k, T) { // finds the weak spot for the others
      const on = during(k, 0.12, 0.96), x = h.x + 19, y = h.y - 38, r = 34 - 10 * soft(k, 0.2, 0.5); hero(who, h.x, h.y, { fist: 0.45 }); rect("#2b3340", x - 4, y - 6, 9, 12, 2); dot("#7dffcf", x + 1, y - 2, 2.4);
      pen.globalAlpha = 0.17 * on; shape("#7dffcf", () => { pen.moveTo(x + 4, y); pen.lineTo(T.x - 6, T.y - 34); pen.lineTo(T.x - 6, T.y + 34); }); pen.globalAlpha = on; at(T.x, T.y, time * 0.9, 1, () => { pen.strokeStyle = "#7dffcf"; pen.lineWidth = 3; for (let j = 0; j < 4; j++) { pen.beginPath(); pen.arc(0, 0, r, j * 1.571, j * 1.571 + 0.95); pen.stroke(); } }); for (const [a, b] of [[1, 0], [0, 1]]) for (const side of [-1, 1]) line("#7dffcf", 2, [T.x + a * side * 8, T.y + b * side * 8], [T.x + a * side * (r + 9), T.y + b * side * (r + 9)]);
      if (k > 0.35) { const wide = 86; rect("rgba(6,34,34,.86)", T.x + r + 8, T.y - 42, wide, 19, 4); pen.font = "800 12px 'Segoe UI', sans-serif"; pen.textAlign = "center"; pen.fillStyle = "#7dffcf"; pen.fillText("WEAK SPOT", T.x + r + 8 + wide / 2, T.y - 28); } pen.globalAlpha = 1; tag(who, "DETECTIVE + SCANNER", h.x, h.y, on);
    },
    gadgets(who, h, k, T) { // swings on his line and throws
      const u = soft(k, 0.08, 0.92), top = { x: T.x - 34, y: T.top ?? T.y - 60 }, out = Math.sin(u * Math.PI), p = { x: mix(h.x, top.x - 84, out), y: mix(h.y, T.y + 40, out) }, on = during(k, 0.06, 0.94), lean = (u - 0.5) * 0.5; if (T.drone) drone(top.x, top.y - 5, on); if (on > 0.05) line("#dfe8f5", 1.8, [p.x + 14, p.y - 44], [mix(p.x + 14, top.x, on), mix(p.y - 44, top.y, on)]);
      hero(who, p.x, p.y, { turn: lean, fist: 0.9, glide: out }); for (let j = 0; j < 3; j++) { const q = (k - 0.34 - j * 0.1) / 0.2; if (q > 0 && q < 1) at(mix(p.x + 12, T.x, q), mix(p.y - 36, T.y + (j - 1) * 18, q) - Math.sin(q * Math.PI) * 20, time * 26, 1, () => { shape("#e9eef6", () => { pen.moveTo(-10, 0); pen.lineTo(0, -4); pen.lineTo(10, 0); pen.lineTo(0, 4); }); dot("#ff5040", 0, 0, 2.2); }); boom(T.x + (j - 1) * 14, T.y + (j - 1) * 18, (q - 1) / 1.5); } tag(who, "GRAPPLE + GADGETS", p.x, p.y, during(k, 0.06, 0.95));
    },
    lasso(who, h, k, T) { const m = trip(k), goal = T.grip || T, p = toward(h, { x: Math.max(h.x, Math.min(goal.x - 120, T.edge ?? 999)), y: h.y }, m), on = soft(k, 0.2, 0.42) * (1 - soft(k, 0.84, 0.94)), pull = during(k, 0.42, 0.86); hero(who, p.x - pull * 7, p.y, { fist: 0.8, turn: -0.24 * pull, run: m * (1 - m) * 3 }); lasso(p.x + 19 - pull * 14, p.y - 45, goal, on); tag(who, "MAGIC LASSO", p.x, p.y, during(k, 0.08, 0.96)); },
    sword(who, h, k, T) { // leaps, she does not fly
      const go = soft(k, 0.12, 0.5), back = soft(k, 0.62, 0.95), hit = { x: T.x - 44, y: T.y + 34 }, p = back > 0 ? hop(hit, h, back, 26) : hop(h, hit, go, 60), cut = (k - 0.42) / 0.24; hero(who, p.x, p.y, { fist: 0.9, hold: "sword", turn: 0.22 * go * (1 - back), size: back > 0.02 && back < 0.98 ? -1 : 1 });
      if (cut > 0 && cut < 1) { pen.lineCap = "round"; for (const [colour, width] of [["rgba(255,205,80,.4)", 15], ["#fff0b0", 5]]) { pen.globalAlpha = 1 - cut; pen.strokeStyle = colour; pen.lineWidth = width; pen.beginPath(); pen.arc(T.x - 30, T.y, 46, -1.5, -1.5 + 2.7 * Math.min(1, cut * 1.8)); pen.stroke(); } pen.globalAlpha = 1; } punch("SLASH!", T.x + 26, T.y - 36, cut); tag(who, "SUPER JUMP + MAGIC SWORD", p.x, p.y, during(k, 0.06, 0.95));
    },
    bracelets(who, h, k, T) { // the ray comes back to the enemy
      const on = during(k, 0.18, 0.86), x = h.x + 14, y = h.y - 40; hero(who, h.x, h.y, { block: 1 }); if (on > 0.05) { beam(T.ray || "#d678ff", T.x, T.y + 10, x, y, 4, on); if (k > 0.34) { beam("#ffd65c", x + 2, y - 3, T.x + 16, T.y + 4, 4, on); sparks(T.x + 16, T.y + 4, "#ffe08a", 1.4); } sparks(x, y, "#ffe9a8", 1.3); } tag(who, "MAGIC BRACELETS", h.x, h.y, during(k, 0.06, 0.96));
    },
    circles(who, h, k, T) { // around the enemy's legs
      const path = (u) => { const go = soft(u, 0, 0.14) * (1 - soft(u, 0.86, 1)), a = Math.PI + u * 34, at2 = { x: T.x + Math.cos(a) * 88, y: FEET + Math.sin(a) * 10 }; return { ...toward(h, at2, go), flip: go > 0.9 && Math.sin(a) > 0 }; }, on = during(k, 0.16, 0.86); if (on > 0.05) whirl(T.x, FEET, FEET - 90, on * 0.75); const p = dash(who, path, k, 0.055); tag(who, "SUPER SPEED", mix(p.x, T.x, on), FEET - 34, during(k, 0.05, 0.96));
    },
    rewind(who, h, k, T) { // a car flies at the team; he turns the time back and it goes home to the robot
      const back = during(k, 0.36, 0.86), u = k < 0.36 ? soft(k, 0.04, 0.4) * 0.92 : 0.92 * (1 - soft(k, 0.46, 0.78)), p = hop({ x: T.x - 30, y: T.y + 20 }, { x: h.x + 50, y: h.y - 30 }, u, 64); clock(304, 128, 54, back);
      if (k < 0.8) { if (back > 0.3) for (const j of [3, 2, 1]) { const q = hop({ x: T.x - 30, y: T.y + 20 }, { x: h.x + 50, y: h.y - 30 }, clamp(u + j * 0.07), 64); pen.globalAlpha = 0.3 - j * 0.07; car(q.x, q.y, u * 5 + j * 0.35); } pen.globalAlpha = 1; car(p.x, p.y, u * 5); } boom(T.x - 24, T.y + 16, (k - 0.78) / 0.2);
      dash(who, (v) => ({ x: h.x + Math.sin(v * 60) * 20 * back, y: h.y, flip: back > 0.3 && Math.cos(v * 60) < 0 }), k, 0.03 + back * 0.03); tag(who, "TIME TRAVEL", h.x, h.y, during(k, 0.1, 0.96));
    },
    reflexes(who, h, k, T) { // no shot can hit him, and he sends one back
      const path = (v) => ({ x: h.x + Math.sin(v * 41) * 34, y: h.y, flip: Math.cos(v * 41) < 0 }); for (let j = 0; j < 6; j++) { const q = (k - 0.1 - j * 0.09) / 0.2, goal = h.x - 34 + ((j * 47) % 80); if (q > 0 && q < 1) { const x = mix(T.x, goal, q), y = mix(T.y + 10, h.y - 4, q); beam(T.ray || "#d678ff", x, y, x + (T.x - goal) * 0.07, y - (h.y - T.y) * 0.07, 4); } if (q >= 1 && q < 1.6) sparks(goal, h.y - 2, T.ray || "#d678ff", 1); }
      const p = dash(who, path, k, 0.07), q = (k - 0.74) / 0.16; if (q > 0 && q < 1) jagged(Array.from({ length: 8 }, (_, j) => [mix(p.x + 12, T.x, (j / 7) * Math.min(1, q * 2)), mix(p.y - 38, T.y, (j / 7) * Math.min(1, q * 2))]), 3); boom(T.x, T.y, (k - 0.8) / 0.18); tag(who, "FAST REFLEXES", h.x, h.y, during(k, 0.05, 0.96));
    },
    funnel(who, h, k, T) { // runs on the water in circles: a whirlwind catches the ship
      const on = during(k, 0.2, 0.88), path = (u) => { const go = soft(u, 0, 0.16) * (1 - soft(u, 0.86, 1)), a = Math.PI + u * 34; return { ...toward(h, { x: T.x + Math.cos(a) * 44, y: FEET + 2 + Math.sin(a) * 8 }, go), flip: go > 0.9 && Math.sin(a) > 0 }; }; if (on > 0.05) whirl(T.x, FEET, Math.min(T.y + 8, FEET - 20), on); dash(who, path, k, 0.055); tag(who, "SUPER SPEED", mix(h.x, T.x, on), FEET - 16, during(k, 0.05, 0.96));
    },
    trident(who, h, k, T) { const go = soft(k, 0.14, 0.48), back = soft(k, 0.64, 0.96), hit = { x: T.x - 58, y: T.y + 42 }, p = back > 0 ? hop(hit, h, back, 20) : hop(h, hit, go, 48), on = during(k, 0.42, 0.7); hero(who, p.x, p.y, { fist: 1, hold: "trident", stab: go * (1 - back), turn: 0.15 * go * (1 - back), size: back > 0.02 && back < 0.98 ? -1 : 1 }); if (on > 0.05) sparks(T.x - 8, T.y, "#7ff0c4", 1.7); punch("KRAK!", T.x + 26, T.y - 36, (k - 0.44) / 0.24); tag(who, "SUPER STRENGTH + TRIDENT", p.x, p.y, during(k, 0.06, 0.95)); },
    octopus(who, h, k, T) { // jumps in and calls a friend
      const go = soft(k, 0.04, 0.2), out = soft(k, 0.86, 1), pool = { x: h.x + 34, y: FEET + 24 }, on = during(k, 0.26, 0.9); if (go < 1) { const p = hop(h, pool, go, 34); hero(who, p.x, p.y, { hold: "trident", fist: 0.6 }); } else if (out > 0) { const p = hop(pool, h, out, 40); hero(who, p.x, p.y, { hold: "trident", size: -1 }); } else { wet(who, pool.x, FEET + 16, { cheer: 0.3 }); calls(pool.x, FEET - 36, during(k, 0.2, 0.6)); } splash(pool.x, FEET + 16, (k - 0.19) / 0.2);
      octopus(T.x + 96, FEET + 18, on, T.hold || [{ x: T.x + 40, y: T.y + 34 }, { x: T.x - 10, y: T.y + 92 }, { x: T.x + 66, y: T.y - 6 }]); tag(who, "SEA FRIENDS: OCTOPUS", pool.x, FEET + 12, during(k, 0.06, 0.96));
    },
    swim(who, h, k, T) { // very fast under water, then up at the ship
      const level = FEET - 2, go = soft(k, 0.06, 0.4), up = (k - 0.4) / 0.36, back = soft(k, 0.78, 1); if (go < 1) { const x = mix(h.x, T.x - 30, go); pen.globalAlpha = 0.75; hero(who, x - 26, level + 24, { fly: 1, turn: 0.4, hold: "trident", fist: 1 }); pen.globalAlpha = 1; pen.lineCap = "round"; for (const j of [0, 1, 2]) line(`rgba(225,245,255,${0.8 - j * 0.2})`, 3 - j * 0.6, [Math.max(h.x - 12, x - 100 - j * 16), level + 1 + j * 9], [x - 10 - j * 12, level + 1 + j * 9]); splash(x, level, ((time * 2.6) % 1) * 0.9 + 0.02, 0.5); for (let j = 0; j < 5; j++) dot("rgba(214,240,255,.7)", x - 30 - j * 13 + Math.sin(time * 8 + j) * 3, level + 14 + (j % 2) * 7, 2 + (j % 3)); }
      else if (up < 1) { const y = mix(level + 25, T.y + 42, Math.sin(up * Math.PI)); pen.save(); pen.beginPath(); pen.rect(0, 0, W, level); pen.clip(); hero(who, T.x - 34, y, { hold: "trident", stab: 1, fist: 1, turn: 0.1 }); pen.restore(); splash(T.x - 34, level, up * 2.2, 1.1); punch("WHAM!", T.x + 22, T.y - 32, (up - 0.36) / 0.4); } else wet(who, mix(T.x - 34, h.x, back), level, { size: back < 1 ? -1 : 1 }); tag(who, k < 0.4 ? "FAST SWIMMING" : "SUPER STRENGTH + TRIDENT", k < 0.4 ? mix(h.x, T.x - 30, go) : T.x - 34, FEET - 6, during(k, 0.05, 0.95));
    },
    whale(who, h, k, T) { const level = FEET - 2; wet(who, h.x, level, { cheer: during(k, 0.1, 0.7) * 0.7 }); calls(h.x, level - 28, during(k, 0.04, 0.5)); leap(T.x, level, (k - 0.26) / 0.62, 150, 34 + level - T.y - 14, 1, whale); punch("SPLASH!", T.x + 8, T.y - 34, (k - 0.48) / 0.24); tag(who, "SEA FRIENDS: WHALE", h.x, FEET - 6, during(k, 0.05, 0.96)); },
    jet(who, h, k, T) { const hit = soft(k, 0.1, 0.4) * (1 - soft(k, 0.6, 0.95)), p = toward(h, { x: T.x - 38, y: T.y + 26 }, hit); hero(who, p.x, p.y, { fly: 0.5 * hit, fist: hit, pack: 0.4 + hit }); punch("BAM!", T.x + 6, T.y - 30, (k - 0.36) / 0.28); tag(who, "JET PACK", p.x, p.y, during(k, 0.06, 0.94)); }, // for a helper who is not a hero
  };
  const car = (x, y, turn) => at(x, y, turn, 1, () => { rect("#d94f3d", -22, -9, 44, 13, 5); rect("#d94f3d", -12, -18, 24, 12, 5); rect("#bfe4ff", -9, -16, 8, 7, 2); rect("#bfe4ff", 2, -16, 8, 7, 2); for (const w of [-12, 12]) { dot("#14161d", w, 5, 5.5); dot("#9aa3b2", w, 5, 2.4); } });
  const drone = (x, y, k) => { pen.globalAlpha = k; pen.lineCap = "round"; shape("#2c313b", () => { pen.moveTo(x, y + 6); pen.lineTo(x - 9, y + 2); pen.lineTo(x - 26, y + 5); pen.quadraticCurveTo(x - 22, y - 7, x - 7, y - 5); pen.lineTo(x - 4, y - 10); pen.lineTo(x + 4, y - 10); pen.lineTo(x + 7, y - 5); pen.quadraticCurveTo(x + 22, y - 7, x + 26, y + 5); pen.lineTo(x + 9, y + 2); }); for (const side of [-1, 1]) line("rgba(220,232,250,.8)", 2, [x + side * 19 - Math.cos(time * 40) * 9, y - 8], [x + side * 19 + Math.cos(time * 40) * 9, y - 8]); dot("#8fdcff", x, y - 2, 2.2); pen.globalAlpha = 1; }; // BruceWayne's line hangs on it where no roof is near
  // Everybody comes in their own way
  function arrive(who, id, h, u) {
    const e = 1 - (1 - u) ** 2;
    if (id === "clarkkent") hero(who, mix(-90, h.x, e), mix(h.y - 50, h.y, e), { fly: 1 - soft(u, 0.6, 1) * 0.94, fist: 0.9 * (1 - e) });
    else if (id === "brucewayne") { const a = mix(-1.1, 0, e), long = h.y - 34, x = h.x + Math.sin(a) * long, y = 34 + Math.cos(a) * long; if (u < 0.92) line("#dfe8f5", 1.8, [h.x, 34], [mix(h.x, x, 0.86) + 4, mix(34, y, 0.86)]); hero(who, x, y, { turn: -a * 0.8, cheer: 0.8 * (1 - soft(u, 0.8, 1)), glide: 1 - u }); }
    else if (id === "barryallen") { dash(who, (v) => ({ x: mix(-560, h.x, v), y: h.y }), e, 0.18); }
    else if (id === "arthurcurry" && h.level) { splash(h.x, h.level, u * 1.1, 1.2); if (u > 0.2) wet(who, h.x, h.level + 30 * (1 - soft(u, 0.2, 0.7)), {}); }
    else if (id === "other") hero(who, mix(-90, h.x, e), mix(h.y - 90, h.y, e), { fly: 0.4 * (1 - e), pack: 1 });
    else { const p = hop({ x: -70, y: h.y }, h, e, 120); hero(who, p.x, p.y, { fist: 0.5, turn: 0.25 * (1 - e), hold: id === "arthurcurry" ? "trident" : "" }); }
  }
  const wait = (who, id, h, i) => { if (h.level) wet(who, h.x, h.level); else if (id === "clarkkent") hero(who, h.x + Math.sin(time * 1.1) * 4, h.y + Math.sin(time * 1.9) * 5, { hips: 1, turn: 0.06 }); else hero(who, h.x, h.y - Math.abs(Math.sin(time * 2 + i)) * 1.2, { fist: 0.25, hold: id === "arthurcurry" ? "trident" : "", pack: id === "other" ? 0.2 : 0 }); };
  function finish(who, id, h, goal, k, cheer) { // to the line, then they cheer
    const p = h.level ? hop({ x: h.x, y: h.level + 25 }, goal, k, 50) : id === "clarkkent" ? toward(h, goal, k) : { x: mix(h.x, goal.x, k), y: mix(h.y, goal.y, k) }, moving = k > 0.01 && k < 0.99 && Math.abs(h.x - goal.x) > 3;
    if (id === "barryallen" && moving) dash(who, (v) => ({ x: mix(h.x, goal.x, v), y: mix(h.y, goal.y, v), flip: goal.x < h.x }), k, 0.5);
    else hero(who, p.x, p.y, { run: moving && !["clarkkent", "arthurcurry"].includes(id) ? 1 : 0, size: moving && goal.x < h.x - 3 ? -1 : 1, cheer: cheer * (0.86 + Math.sin(time * 6 + p.x) * 0.14), hold: id === "arthurcurry" ? "trident" : "" });
  }
  // Whose turn it is between "from" and "to": two or three at a time, everybody at least twice
  const TURN = 2.6;
  function turnOf(s, i, from, to) { const n = crew.length, all = n * Math.max(2, Math.ceil(4 / n)), gap = (to - from - TURN) / (all - 1); for (let t = i; t < all; t += n) { const start = from + t * gap, k = (s - start) / TURN; if (k > 0 && k < 1) return { act: Math.floor(t / n) % 2, k, start }; } return null; }
  const ground = (i, first, gap) => first + crew.slice(0, i).filter((who) => idOf(who) !== "clarkkent").length * gap;
  function stage(s, { from, to, end, home, acts, enemy, middle, act }) { // act: picks the power by the time, not by the turn
    const n = crew.length, now = crew.map((who, i) => (s >= from && s < end ? turnOf(s, i, from, to) : null)), order = crew.map((_, i) => i).sort((a, b) => Boolean(now[a]) - Boolean(now[b]));
    for (const i of order) {
      const who = crew[i], id = idOf(who), h = home(i, id), u = (s - 0.3 - i * 0.3) / 1.4, land = soft(s, end + i * 0.1, end + 1.3 + i * 0.1);
      if (u < 1) { if (u > 0) arrive(who, id, h, u); } else if (land > 0) finish(who, id, h, { x: middle + (i - (n - 1) / 2) * Math.min(58, 280 / n), y: FEET }, land, soft(s, end + 1.6, end + 2.1));
      else if (now[i]) POWER[acts[id][act ? act(now[i].start) : now[i].act]](who, h, now[i].k, enemy(now[i].start)); else wait(who, id, h, i);
    }
  }
  const SCENES = {
    robot(s) {
      const X = 452, end = 16.6, power = 1 - clamp((s - 3) / 12.8), down = soft(s, 15.8, 17.2), shake = power > 0 && s > 3 ? Math.sin(time * 22) * 1.4 : 0, T = { x: X, y: 164, top: 84, eye: { x: X - 14, y: 97 }, grip: { x: X - 60, y: 206, rx: 21, ry: 8, lean: -0.3 } };
      city(); harbour();
      at(X + shake + down * 30, GROUND + 10, down * 1.35, 1, () => {
        const swing = Math.sin(time * 2.1) * (1 - down) * 0.6, metal = "#7d6a63", dark = "#4a3d3b", rust = "#b5683c";
        for (const side of [-1, 1]) { rect(dark, side * 30 - 13, -78, 26, 62, 6); rect(metal, side * 30 - 20, -20 - Math.max(0, swing * side) * 7, 40, 20, 5); }
        for (const side of [-1, 1]) at(side * 58, -178, side * -0.12 + swing * 0.3 * side, 1, () => { rect(dark, -11, 0, 22, 66, 8); rect(rust, -16, 56, 32, 34, 8); dot(metal, 0, 0, 17); });
        rect(metal, -52, -196, 104, 124, 14); rect(rust, -52, -112, 104, 11); rect(dark, -34, -178, 68, 50, 8);
        dot("#2b1210", 0, -158, 19); dot(power > 0 ? "#ff5a36" : "#5a3a34", 0, -158, 13 + Math.sin(time * 4) * 1.5); dot(power > 0 ? "#ffd08a" : "#6a4a44", 0, -158, 6);
        rect(metal, -30, -242, 60, 44, 9); rect(dark, -23, -230, 46, 15, 4); for (const side of [-1, 1]) dot(power > 0 ? "#ff3b30" : "#40302f", side * 11, -222.5, 5.5); rect("#d8c3a8", -16, -209, 32, 5); line(rust, 4, [0, -242], [0, -258]); dot("#ff8a3c", 0, -260, 5);
        for (let i = 0; i < 6; i++) dot("#3b302e", -42 + (i % 2) * 84, -186 + Math.floor(i / 2) * 32, 3);
        if (s < 3) words("ROAR!", -96, -236, soft(s, 0.6, 1.1) * (1 - soft(s, 2.4, 2.9)), "#ff6a4a", -0.1);
      });
      smoke(X - 8, 172 + down * 100, 1 - power, 0.2); smoke(X + 34, 210 + down * 70, soft(1 - power, 0.4, 1), 0.6);
      boom(X, 180, s - 15.6); boom(X + 42, 260, s - 16.3); boom(X - 38, 280, s - 16.8);
      stage(s, { from: 3, to: 15.8, end, middle: 190, enemy: () => T, home: (i, id) => (id === "clarkkent" ? { x: 176, y: 168 } : { x: ground(i, 44, 54), y: FEET }),
        acts: { clarkkent: ["heat", "steel"], brucewayne: ["scan", "gadgets"], dianaprince: ["lasso", "sword"], barryallen: ["circles", "rewind"], arthurcurry: ["octopus", "trident"], other: ["jet", "jet"] } });
      return power;
    },
    ships(s) {
      const ends = [7, 11.2, 15.4], shore = 292, level = FEET - 2;
      const ship = (i) => { const drop = clamp((s - ends[i]) / 1.4); return { drop, x: 372 + i * 92 + Math.sin(time * 0.9 + i * 2) * 14 * (1 - drop) + drop * 10, y: 108 + (i % 2) * 40 + Math.sin(time * 1.6 + i) * 8 * (1 - drop) + drop * drop * (214 - (i % 2) * 40), edge: shore - 24 }; };
      city(); sea(shore, FEET - 8); rect("#59627e", shore - 6, FEET - 8, 7, H);
      ends.forEach((end, i) => {
        const { x, y, drop } = ship(i);
        if (!drop && s > 1.2) { const wide = 13 + Math.sin(time * 2 + i) * 4; pen.fillStyle = "rgba(214,120,255,.22)"; pen.beginPath(); pen.moveTo(x - 9, y + 8); pen.lineTo(x + 9, y + 8); pen.lineTo(x + wide * 1.7, level); pen.lineTo(x - wide * 1.7, level); pen.fill(); }
        pen.save(); if (drop >= 1) { pen.beginPath(); pen.rect(0, 0, W, level); pen.clip(); }
        at(x, y + (drop >= 1 ? Math.sin(time * 2 + i) * 2 : 0), Math.sin(time * 1.2 + i) * 0.07 + drop * 0.42, 1, () => { shape(drop ? "rgba(110,130,150,.85)" : "rgba(170,245,220,.85)", () => pen.arc(0, -7, 18, Math.PI, 0)); dot("#5b3a86", 0, -13, 6); dot("#fff", 2, -14, 1.7); shape("#6b5a94", () => pen.ellipse(0, 0, 46, 14, 0, 0, 7)); shape("#8f7cc0", () => pen.ellipse(0, -3, 40, 8, 0, 0, 7)); for (let j = -2; j < 3; j++) dot(drop ? "#4d4468" : (Math.floor(time * 1.5) + j) % 2 ? "#ffd479" : "#ff7ad9", j * 15, 4, 2.8); });
        pen.restore(); if (drop) smoke(x, y - 6, drop < 1 ? 1 : 0.6, i * 0.3); if (drop >= 1) foam(x, level, 44);
        boom(x, y, (s - end) / 0.9); splash(x, level, (s - end - 1.35) / 0.9, 1.7);
      });
      stage(s, { from: 3, to: 15.8, end: 16.9, middle: 146, enemy: (start) => { const n = ends.findIndex((e) => start + TURN * 0.55 < e); return ship(n < 0 ? 2 : n); }, home: (i, id) => (id === "clarkkent" ? { x: 170, y: 176 } : id === "arthurcurry" ? { x: 330, y: FEET, level } : { x: ground(i, 48, 50), y: FEET }),
        acts: { clarkkent: ["freeze", "strong"], brucewayne: ["gadgets", "scan"], dianaprince: ["bracelets", "lasso"], barryallen: ["funnel", "reflexes"], arthurcurry: ["whale", "swim"], other: ["jet", "jet"] } });
      return ends.filter((e) => s < e).length / 3;
    },
    fire(s) {
      const out = 1 - 0.3 * soft(s, 4, 13) - 0.7 * soft(s, 13.6, 16.4), top = 118, LAST = 2.5, n = crew.length, COLOURS = ["#e7c15f", "#d9694a", "#5b9ad9", "#7bc48a", "#c98fe0"];
      const roof = (j) => 398 + j * 31, start = (j) => 3 + j * 2.05, safe = (j) => ({ x: 18 + j * 21, y: GROUND + 10 }), home = (i, id) => (id === "clarkkent" ? { x: 226, y: 172 } : { x: ground(i, 146, 50), y: FEET });
      city(); harbour();
      rect("#5b4a52", 380, top, 160, GROUND - top); rect("#43363e", 372, top - 8, 176, 12, 2);
      for (let r = 0; r < 6; r++) for (let c = 0; c < 4; c++) { const hot = (r + c) % 2 === 0; rect(hot && out > 0.15 ? "#ffb04a" : "#232338", 394 + c * 37, top + 18 + r * 29, 21, 18, 2); if (hot) flame(404 + c * 37, top + 36 + r * 29, out * (0.55 + noise(r * 5 + c) * 0.4), r * 4 + c); }
      for (const x of [388, 460, 532]) smoke(x, top + 8, out, x / 99);
      const job = new Map(), put = new Map(); // who carries whom now
      for (let j = 0; j < 5; j++) { const k = (s - start(j)) / LAST; if (k > 0 && k < 1 && n) job.set(j % n, { j, k }); else put.set(j, k >= 1 ? safe(j) : { x: roof(j), y: top - 8 }); }
      for (const [j, p] of put) person(p.x, p.y, COLOURS[j], 1);
      const BRING = {
        clarkkent(who, h, k, j) { const up = soft(k, 0, 0.32), down = soft(k, 0.42, 0.86), back = soft(k, 0.88, 1), p = toward(hop(toward(h, { x: roof(j) - 14, y: top - 4 }, up), safe(j), down, 40), h, back); hero(who, p.x, p.y, { fly: k < 0.36 ? 0.9 * (1 - soft(k, 0.24, 0.34)) : 0.14, fist: 0.6 }); tag(who, "FLIGHT", p.x, p.y, during(k, 0.05, 0.97)); return k < 0.38 ? null : k < 0.86 ? { x: p.x + 17, y: p.y - 14 } : safe(j); },
        brucewayne(who, h, k, j) { const top2 = { x: roof(j) - 16, y: top - 6 }, foot = { x: safe(j).x + 14, y: FEET }, up = soft(k, 0.14, 0.38), down = soft(k, 0.46, 0.84), back = soft(k, 0.88, 1), p = back > 0 ? toward(foot, h, back) : down > 0 ? toward(top2, foot, down) : toward(h, top2, up); if (k > 0.04 && k < 0.44) line("#dfe8f5", 1.8, [p.x + 12, p.y - 42], [mix(p.x + 12, roof(j) - 10, soft(k, 0.04, 0.14)), mix(p.y - 42, top - 60, soft(k, 0.04, 0.14))]); if (k > 0.4 && k < 0.88) { line("#dfe8f5", 2, [roof(j) + 4, top - 58], [foot.x - 20, FEET - 50]); line("#8a94a6", 5, [roof(j) + 4, top - 8], [roof(j) + 4, top - 60]); } hero(who, p.x, p.y, { cheer: during(k, 0.42, 0.88) * 0.9, fist: 0.8, glide: up * (1 - down), size: down > 0.02 && down < 1 ? -1 : 1, run: back > 0 && back < 1 ? 1 : 0 }); tag(who, "GRAPPLE LINE", p.x, p.y, during(k, 0.05, 0.97)); return k < 0.43 ? null : k < 0.84 ? { x: p.x + 14, y: p.y - 12 } : safe(j); },
        dianaprince(who, h, k, j) { const x = Math.max(h.x, 250), p = { x: mix(h.x, x, trip(k)), y: FEET }, down = soft(k, 0.44, 0.88), q = hop({ x: roof(j), y: top - 8 }, safe(j), down, 46); hero(who, p.x, p.y, { fist: 1, size: down > 0.6 && k < 0.97 ? -1 : 1, turn: -0.1 }); lasso(p.x + (down > 0.6 ? -20 : 20), p.y - 44, { x: q.x, y: q.y - 8, rx: 9, ry: 4 }, soft(k, 0.1, 0.38) * (1 - soft(k, 0.9, 0.97))); tag(who, "MAGIC LASSO", p.x, p.y, during(k, 0.05, 0.97)); return q; },
        barryallen(who, h, k, j) { const wall = 366, go = along([[h.x, FEET], [wall, FEET], [wall, top - 8], [roof(j) - 14, top - 8]]), back = along([[roof(j) - 14, top - 8], [wall, top - 8], [wall, FEET], [safe(j).x + 12, FEET]]), home2 = (v) => ({ x: mix(safe(j).x + 12, h.x, v), y: FEET }), a = (k - 0.06) / 0.34, b = (k - 0.46) / 0.34, c = (k - 0.86) / 0.12, p = c > 0 ? dash(who, home2, c, 0.4) : b > 0 ? dash(who, back, b, 0.26) : dash(who, go, a, 0.26); tag(who, "SUPER SPEED", p.x, p.y, during(k, 0.05, 0.97)); return k < 0.46 ? null : b < 1 ? { x: p.x + (p.turn ? -20 : -14), y: p.y - (p.turn ? -4 : 14) } : safe(j); },
        arthurcurry(who, h, k, j) { const top2 = { x: roof(j) - 16, y: top - 8 }, foot = { x: safe(j).x + 14, y: FEET }, up = soft(k, 0.08, 0.38), down = soft(k, 0.48, 0.84), back = soft(k, 0.88, 1), p = back > 0 ? toward(foot, h, back) : down > 0 ? hop(top2, foot, down, 40) : hop(h, top2, up, 34); hero(who, p.x, p.y, { fist: 0.6, cheer: down > 0 && back <= 0 ? 0.6 : 0, size: down > 0.02 && down < 1 ? -1 : 1, run: back > 0 && back < 1 ? 1 : 0 }); if (k > 0.84 && k < 0.95) line("#c8cddd", 2, [p.x - 22, FEET + 3], [p.x + 22, FEET + 3]); tag(who, "SUPER STRENGTH: BIG JUMP", p.x, p.y, during(k, 0.05, 0.97)); return k < 0.42 ? null : k < 0.84 ? { x: p.x - 2, y: p.y - 52 } : safe(j); },
        other(who, h, k, j) { const up = soft(k, 0, 0.34), down = soft(k, 0.44, 0.86), back = soft(k, 0.88, 1), p = toward(hop(toward(h, { x: roof(j) - 14, y: top - 4 }, up), safe(j), down, 30), h, back); hero(who, p.x, p.y, { pack: 1, fist: 0.6 }); tag(who, "JET PACK", p.x, p.y, during(k, 0.05, 0.97)); return k < 0.4 ? null : k < 0.86 ? { x: p.x + 17, y: p.y - 14 } : safe(j); },
      };
      const COOL = { // how each of them fights the fire
        clarkkent(who, h, on, t) { const p = { x: h.x + 34 * on, y: h.y + Math.sin(time * 1.9) * 4 }; hero(who, p.x, p.y, { hips: 1, turn: 0.16 }); const e = head(p, 0.16); for (const y of [150, 214, 270]) spray(e.x + 5, e.y + 3, 440 + Math.sin(time + y) * 20, y, 0, "#e6f8ff", 5 * on, 18); tag(who, "FREEZE BREATH", p.x, p.y, t); },
        brucewayne(who, h, on, t) { hero(who, h.x, h.y, { fist: 0.5 + Math.sin(time * 9) * 0.5 }); for (let q = 0; q < 4; q++) { const u = (time * 0.9 + q / 4) % 1, x = mix(h.x + 16, 410 + q * 34, Math.min(1, u * 1.7)), y = mix(h.y - 40, 160 + (q % 3) * 48, Math.min(1, u * 1.7)); if (u < 0.58) at(x, y - Math.sin(u * 1.7 * Math.PI) * 50, time * 20, on, () => { rect("#e9eef6", -6, -3.5, 12, 7, 3); dot("#ff5040", 0, 0, 2); }); else { pen.globalAlpha = (1 - u) * 2.2 * on; for (const [a, b, r] of [[0, 0, 17], [-14, 6, 12], [14, 5, 13], [2, -12, 11]]) dot("#f4f8ff", x + a, y + b, r * (0.5 + (u - 0.58) * 2)); pen.globalAlpha = 1; } } tag(who, "FOAM GADGETS", h.x, h.y, t); },
        dianaprince(who, h, on, t) { const x = h.x + 26; rect("#d8423a", x - 6, FEET - 24, 12, 24, 3); rect("#d8423a", x - 9, FEET - 18, 18, 6, 2); hero(who, h.x, h.y, { fist: 0.5 }); spray(x + 6, FEET - 24, 452, 196, 70, "#8fd8ff", 4.6 * on, 36); tag(who, "SUPER STRENGTH: OPENS THE WATER", h.x, h.y, t); },
        barryallen(who, h, on, t) { dash(who, (v) => ({ x: h.x + Math.sin(v * 60) * 12, y: FEET, flip: Math.cos(v * 60) < 0 }), (time * 0.4) % 1, 0.03); pen.lineCap = "round"; for (let q = 0; q < 9; q++) { const u = (time * 1.6 + q / 9) % 1, x = mix(h.x + 20, 470, u), y = mix(FEET - 34, 150 + (q % 4) * 42, u); pen.strokeStyle = `rgba(220,236,255,${0.75 * on * (1 - u * 0.6)})`; pen.lineWidth = 3; pen.beginPath(); pen.ellipse(x, y, 7 + u * 12, 12 + u * 24, -0.35, time * 9, time * 9 + 4.2); pen.stroke(); } tag(who, "SUPER SPEED WIND", h.x, h.y, t); },
        arthurcurry(who, h, on, t) { hero(who, h.x, h.y, { cheer: 0.6 * on, hold: "trident" }); calls(h.x, h.y - 52, on); const x = 292, y = H + 6 - on * 12; whale(x, y, 0, 0.92); spray(x + 8, y - 28, 462, 170, 84, "#a8e2ff", 5 * on, 40); foam(x, H - 5, 62); tag(who, "SEA FRIENDS: WHALE", h.x, h.y, t); },
        other(who, h, on, t) { hero(who, h.x, h.y, { fist: 1, pack: 0.2 }); spray(h.x + 20, h.y - 42, 440, 210, 44, "#8fd8ff", 4 * on, 30); tag(who, "WATER HOSE", h.x, h.y, t); },
      };
      const line2 = []; // people in a hero's hands come last
      crew.forEach((who, i) => {
        const id = idOf(who), h = home(i, id), u = (s - 0.3 - i * 0.3) / 1.4, busy = job.get(i), land = soft(s, 17.2 + i * 0.1, 18.5 + i * 0.1), from = 13.3 + i * 0.12, early = n > 2 ? start((i + 2) % n) : 99, first = (s - early) / 2, last = (s - from) / 3.3;
        if (u < 1) { if (u > 0) arrive(who, id, h, u); } else if (busy) line2.push([BRING[id], who, h, busy]);
        else if (land > 0) finish(who, id, h, { x: 246 + (i - (n - 1) / 2) * Math.min(52, 260 / n), y: FEET }, land, soft(s, 18.6, 19.1));
        else if (last > 0 && last < 1) COOL[id](who, h, during(last, 0, 1), during(last, 0.02, 0.98)); else if (first > 0 && first < 1 && early < 13) COOL[id](who, h, during(first, 0, 1), during(first, 0.02, 0.98)); else wait(who, id, h, i);
      });
      for (const [bring, who, h, { j, k }] of line2) { const p = bring(who, h, k, j) || { x: roof(j), y: top - 8 }; person(p.x, p.y, COLOURS[j], 1); }
      return [0, 1, 2, 3, 4].filter((j) => s < start(j) + LAST).length / 5;
    },
    bridge(s) {
      const barry = has("barryallen"), alone = barry && crew.length === 1, deck = 214, level = 304, fall = barry ? soft(s, 5.6, 7) * (1 - soft(s, 7.5, 9)) : 0, back = barry ? during((s - 7) / (alone ? 9.4 : 2.4), 0, 1) : 0, lift = soft(s, 9.4, 13), over = soft(s, 13.2, 16), shake = (1 - soft(s, 8, 9.4)) * Math.sin(time * 3.4) * 0.035;
      city(true); sea(0, 296);
      for (const [x, w] of [[0, 300], [432, 208]]) { rect("#5d6a86", x, deck, w, 17); rect("#8a99b8", x, deck, w, 4); }
      for (const x of [84, 232, 500, 604]) { rect("#4a5670", x, deck + 17, 24, 100); }
      for (const x of [96, 512]) { rect("#c9604a", x - 5, 84, 12, deck - 84); for (let i = 1; i < 5; i++) for (const side of [-1, 1]) line("rgba(220,228,245,.55)", 1.6, [x + 1, 92], [x + side * i * 28, deck]); }
      shape("#5d6a86", () => { pen.moveTo(300, deck); pen.lineTo(318, deck + 7); pen.lineTo(304, deck + 11); pen.lineTo(312, deck + 17); pen.lineTo(300, deck + 17); }); shape("#5d6a86", () => { pen.moveTo(432, deck); pen.lineTo(416, deck + 9); pen.lineTo(432, deck + 17); });
      for (let i = 0; i < 4; i++) { const u = (time * 0.45 + i / 4) % 1; if (s < 9) rect("#6b7894", 306 + i * 6 + u * 5, deck + 16 + u * 74, 5, 5); }
      const x = mix(mix(288, 352, lift), 168, over) + fall * 38, y = mix(mix(deck + 3, deck - 50, lift), deck - 1, over) - Math.sin(over * Math.PI) * 26 + fall * 58, turn = mix(0.42 + shake, 0, lift) + fall * 0.35;
      const on = (dx, dy) => ({ x: x + dx * Math.cos(turn) - dy * Math.sin(turn), y: y + dx * Math.sin(turn) + dy * Math.cos(turn) }), hold = soft(s, 3, 4.6) * (1 - soft(s, 15.6, 16.4)), out = (q) => 9.7 + q * 0.85, kids = [0, 1, 2, 3].map((q) => barry && !alone && s > out(q) + 0.42);
      const DO = {
        clarkkent(who) { const p = on(6, 0), k = soft(s, 2.6, 4.4), free = soft(s, 16, 17.2), q = toward(toward({ x: 210, y: 120 }, { x: p.x, y: p.y + 60 }, k), { x: 372, y: 182 }, free); hero(who, q.x, q.y, { fly: 0.8 * k * (1 - k) * 4 * (s < 9 ? 1 : 0), cheer: Math.max(k * (1 - free), cheer(who)) }); tag(who, "FLIGHT + SUPER STRENGTH", q.x + 40, q.y + 88, during((s - 3.4) / 11, 0, 1)); },
        dianaprince(who) { const px = mix(166, 66, over), grip = on(-52, -26); lasso(px + 16, deck - 46, { ...grip, rx: 8, ry: 23, lean: turn }, soft(s, 3, 4) * (1 - soft(s, 15.6, 16.2))); hero(who, px, deck, { fist: 0.9, turn: -0.26 * hold, cheer: cheer(who) }); tag(who, "MAGIC LASSO", px, deck, during((s - 3.2) / 11.6, 0, 1)); },
        brucewayne(who) { const grip = on(50, -30), k = soft(s, 3.4, 4.2) * (1 - soft(s, 13.4, 14)); if (k > 0.02) for (const d of [0, 7]) line("#dfe8f5", 2, [512, 90 + d], [mix(512, grip.x, k), mix(90 + d, grip.y + d, k)]); if (k > 0.02) line("#dfe8f5", 1.6, [512, 90], [476, deck - 44]); hero(who, 462, deck, { size: 1, fist: 0.8 * hold, turn: -0.12 * hold, cheer: cheer(who) }); tag(who, s < 9 ? "SMART PLAN: STEEL CABLES" : "GADGET WINCH", 500, deck, during((s - 3.4) / 10.6, 0, 1)); },
        arthurcurry(who) { const k = soft(s, 3.2, 5) * (1 - soft(s, 14.4, 16)), under = on(0, 0), wx = mix(330, 352, lift) + fall * 20, wy = 372 - k * 42 + Math.sin(time * 1.8) * 3; if (k > 0.02) { pen.save(); pen.beginPath(); pen.rect(0, 0, W, H); pen.clip(); if (s > 4.4) for (const d of [-13, 0, 13]) spray(wx + 8, wy - 26, under.x + d * 1.6, under.y + 8, 0, "#c4ecff", 4.6 * k, 18); whale(wx, wy, 0, 1); pen.restore(); foam(wx - 4, wy + 8, 72); } [[140, 0], [560, 0.45], [214, 0.7]].forEach(([dx, d]) => { const u = ((time * 0.33 + d) % 1) * 1.7; if (s > 3.4 && s < 20) leap(dx, 330, u, 96, 62, 0.95, dolphin); }); const under2 = s > 8.2 && s < 13.6; if (under2) { const sx = 178 + Math.cos((s - 8.2) * 1.75) * 90, left = Math.sin((s - 8.2) * 1.75) > 0; pen.globalAlpha = 0.85; hero(who, sx, 345, { fly: 1, turn: left ? -2.7 : 0.4, size: left ? -1 : 1, fist: 1, hold: "trident" }); pen.globalAlpha = 1; for (let q = 0; q < 6; q++) { const u = (time * 0.7 + q / 6) % 1; dot("rgba(224,244,255,.75)", sx + (left ? -46 : 46) + Math.sin(u * 9 + q) * 4, 330 - u * 24, 1.6 + (q % 3)); } } else wet(who, 268, level + 22, { cheer: Math.max(0.55 * k, cheer(who)) });
          splash(268, level + 22, (s - 8.1) / 0.8); splash(268, level + 22, (s - 13.5) / 0.8); calls(268, level - 8, during((s - 2.8) / 2.6, 0, 1)); tag(who, s < 8.2 ? "SEA FRIENDS: WHALE + DOLPHINS" : "BREATHES UNDER WATER", 236, level + 30, during((s - 3) / 12.4, 0, 1)); },
        barryallen(who) {
          const spot2 = { x: 104, y: deck }, bus = on(-30, -48);
          for (let q = 0; q < 4 && !alone; q++) { const k = (s - out(q)) / 0.85; if (k > 0 && k < 1) { const way = along([[spot2.x, deck], [232, deck], [bus.x, bus.y]]), p = dash(who, k < 0.5 ? way : (v) => ({ ...way(1 - v), flip: true }), k < 0.5 ? k * 2 : k * 2 - 1, 0.5); tag(who, "SUPER SPEED", spot2.x, deck, 1); if (k > 0.5) person(p.x - 14, p.y - 12, KIDS[q], 1); return; } }
          const till = alone ? 16.4 : 9.6; // alone, he turns the time back until the bus is on the road again
          if (s > 6.6 && s < till) { dash(who, (v) => ({ x: spot2.x + Math.sin(v * 60) * 26, y: deck, flip: Math.cos(v * 60) < 0 }), (time * 0.3) % 1, 0.05); tag(who, "TIME TRAVEL", spot2.x, deck, during((s - 6.6) / (till - 6.6), 0, 1)); return; }
          hero(who, mix(spot2.x, 100, over), deck, { fist: 0.2, cheer: cheer(who) });
        },
        other(who, i) { const p = on(-34 + ((i * 37) % 70), 0), k = soft(s, 2.8, 4.6), free = soft(s, 16, 17.2), q = toward(toward({ x: 90 + i * 40, y: 130 }, { x: p.x, y: p.y + 60 }, k), { x: 330 + i * 30, y: 140 }, free); hero(who, q.x, q.y, { pack: 1, cheer: Math.max(k * (1 - free), cheer(who)) }); tag(who, "JET PACK", q.x, q.y + 88, during((s - 3.4) / 9, 0, 1)); },
      };
      const KIDS = ["#e7c15f", "#5b9ad9", "#d9694a", "#7bc48a"], cheer = (who) => soft(s, 17.4, 17.9) * (0.86 + Math.sin(time * 6 + who.name.length) * 0.14), PLACE = { clarkkent: { x: 210, y: 120 }, dianaprince: { x: 166, y: deck }, brucewayne: { x: 462, y: deck }, arthurcurry: { x: 268, y: level, level: level + 22 }, barryallen: { x: 104, y: deck } };
      const bus = () => at(x, y, turn, 1, () => { rect("#f0b62e", -56, -46, 112, 40, 8); rect("#d9982a", -56, -20, 112, 6); for (let i = 0; i < 5; i++) { rect("#2b3a58", -48 + i * 20, -39, 15, 14, 2); if (i < 4 && !kids[i]) { dot("#f0c39c", -40.5 + i * 20, -30 + Math.sin(time * 6 + i) * 1.3, 4.2); if (over > 0.95) line("#f0c39c", 2, [-37 + i * 20, -30], [-34 + i * 20, -37]); } } for (const w of [-34, 34]) { dot("#14161d", w, -5, 9); dot("#8f98a8", w, -5, 4); } rect("#fff", 50, -18, 7, 6, 2); });
      bus();
      kids.forEach((free, q) => { if (free && s > out(q) + 0.85) person(9 + q * 12, deck, KIDS[q], 1); });
      clock(330, 122, 58, back);
      crew.forEach((who, i) => { const id = idOf(who), h = PLACE[id] || { x: 90 + i * 40, y: 130 }, u = (s - 0.3 - i * 0.3) / 1.4; if (u < 1) { if (u > 0) arrive(who, id, h, u); } else DO[id](who, i); });
      if (s > 1 && s < 3.4) words("HELP!", 356, 148, soft(s, 1, 1.5) * (1 - soft(s, 2.9, 3.4)), "#7be0ff", 0.08);
      if (barry) punch("OH NO!", 420, 150, (s - 5.8) / 1.5);
      return 1 - Math.max(lift * 0.6, over);
    },
  };
  const dc = villainMissions({ pen, W, H, GROUND, FEET, TURN, clamp, soft, mix, shape, rect, dot, line, at, noise, hero, flame, smoke, boom, city, sea, harbour, tag, beam, sparks, splash, foam, words, punch, head, during, toward, hop, dash, whirl, stage, ground, time: () => time, crew: () => crew });
  Object.assign(POWER, dc.powers); Object.assign(SCENES, dc.scenes); CALLS.push(...dc.calls);
  function portrait(n) { // a picture of the villain for the list, cut out of the scene before the heroes come
    const face = make("canvas", { width: 168, height: 168 }), [x, y, wide] = CALLS[n].face, was = [crew, time], full = canvas.width / W; crew = []; time = 1;
    pen.setTransform(full, 0, 0, canvas.height / H, 0, 0); pen.globalAlpha = 1; SCENES[CALLS[n].scene](2.999); tags.length = 0; [crew, time] = was;
    face.getContext("2d").drawImage(canvas, x * full, y * full, wide * full, wide * full, 0, 0, 168, 168); face.setAttribute("aria-hidden", "true"); return face;
  }
  // The whole picture. k: 0 to 1 of the mission.
  function draw(k, dt) {
    if (!call) return;
    time += dt;
    const s = k * LONG, wide = W;
    pen.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); pen.globalAlpha = 1;
    const left = SCENES[call.scene](s), won = soft(s, 18.4, 19.1);
    drawTags();
    rect("rgba(8,13,30,.78)", 0, 0, wide, 36); dot("#ff4a3a", 18, 18, 5); pen.textAlign = "left"; pen.fillStyle = "#fff"; pen.font = "700 15px 'Segoe UI', sans-serif"; pen.fillText("MISSION VIEW", 31, 23.5);
    pen.textAlign = "right"; pen.font = "700 12px 'Segoe UI', sans-serif"; pen.fillStyle = "#cfdcf0"; pen.fillText(call.bar, 470, 22.5); rect("rgba(255,255,255,.2)", 482, 12, 140, 12, 6); if (left > 0.01) rect(left > 0.35 ? "#ff5a4a" : "#ffb545", 482, 12, Math.max(12, 140 * left), 12, 6);
    if (won) { pen.globalAlpha = won; rect("rgba(10,40,30,.86)", 130, 50, 380, 46, 23); pen.textAlign = "center"; pen.fillStyle = "#8dffc0"; pen.font = "800 25px Bahnschrift, 'Segoe UI', sans-serif"; pen.fillText(`MISSION COMPLETE ${"\u2605".repeat(stars)}`, W / 2, 82); pen.globalAlpha = 1; }
  }
  // ---- the message and the sound
  function show(red, head, line1, line2, canStop = true) {
    clearTimeout(hide); box.hidden = false; box.dataset.red = red; stop.hidden = !canStop;
    if (kind.textContent !== head) kind.textContent = head; if (title.textContent !== line1) title.textContent = line1; if (detail.textContent !== line2) detail.textContent = line2;
    place();
  }
  function place() { // in the middle of the free part of the room
    const { left, right } = safeInsets(), { clientWidth: whole, clientHeight: tall } = document.querySelector("main"), mid = `${(left + whole - right) / 2}px`, room = `${Math.max(240, whole - left - right - 20)}px`;
    for (const node of [box, view]) { node.style.left = mid; node.style.setProperty("--room", room); }
    const top = box.offsetTop + box.offsetHeight + 8; view.style.top = `${top}px`; view.style.setProperty("--fit", `${Math.max(240, (tall - top - 14) * W / H)}px`); // always inside the window
  }
  function alarm() { // three soft tones, only with "Alerts on"
    if (!enabled || audio?.state !== "running") return;
    for (let i = 0; i < 3; i++) {
      const from = audio.currentTime + i * 0.85, tone = audio.createOscillator(), level = audio.createGain();
      tone.frequency.setValueAtTime(440, from); tone.frequency.linearRampToValueAtTime(660, from + 0.55);
      level.gain.setValueAtTime(0, from); level.gain.linearRampToValueAtTime(0.05, from + 0.08); level.gain.linearRampToValueAtTime(0, from + 0.7);
      tone.connect(level).connect(audio.destination); tone.start(from); tone.stop(from + 0.75);
    }
  }
  const names = (list) => list.map((c) => c.name.split(" : ")[0]).join(", ");
  function onEmergency(name, info) {
    if (info.crew) { crew = info.crew; stars = info.stars || 0; }
    const grade = stars ? ` ${"\u2605".repeat(stars)}${"\u2606".repeat(3 - stars)}` : ""; // from the levels in the Power Lab
    edge.hidden = !["alarm", "brief", "run"].includes(name);
    if (name !== "mission") view.hidden = true;
    if (name === "alarm") { show(true, `EMERGENCY CALL \u00B7 ${call.kind}`, call.title, call.detail); alarm(); }
    else if (name === "run") show(true, "HEROES ON THE MOVE", call.title, `${names(crew)} to the jet!`);
    else if (name === "launch") show(true, "THE JET IS LEAVING", call.title, names(crew));
    else if (name === "mission") { time = 0; canvas.ariaLabel = `${call.title} ${call.detail} ${call.win}`; view.hidden = false; draw(0, 0); show(true, call.kind, call.title, names(crew)); }
    else if (name === "back") show(false, `MISSION COMPLETE${grade}`, call.win, "The heroes are flying home.");
    else if (name === "done") show(false, `MISSION COMPLETE${grade}`, call.win, crew.length ? `Welcome back, ${names(crew)}!${stars < 3 ? " More training gives more stars." : ""}` : "", false);
    else if (name === "off") { call = null; box.hidden = true; button.disabled = false; }
  }
  // ---- the button, and by itself about every 20 minutes while the office is open
  const KEY = "office-emergency-next", later = () => Date.now() + (12 + Math.random() * 16) * 60000;
  const plan = (when) => { next = when; try { localStorage.setItem(KEY, JSON.stringify(when)); } catch { /* session only */ } };
  let next = Number(load(KEY, 0));
  if (!(next > Date.now() + 120000 && next < Date.now() + 28 * 60000)) plan(Date.now() + (3 + Math.random() * 9) * 60000); // never right after opening the page
  let bag = []; // every mission comes once before one comes again
  function start(byHand, pick) {
    if (call || !room) return;
    if (!bag.length) { bag = CALLS.map((_, n) => n).sort(() => Math.random() - 0.5); if (bag[0] === lastCall) bag.push(bag.shift()); }
    const n = pick ?? bag[0];
    call = CALLS[n];
    if (room.emergency(call, byHand)) { lastCall = n; bag = bag.filter((m) => m !== n); button.disabled = true; plan(later()); return; }
    call = null;
    if (byHand) { show(true, "NO HERO IS FREE", "Everybody is busy with real work.", "Try again when somebody is free.", false); hide = setTimeout(() => { box.hidden = true; }, 6000); }
    else plan(Date.now() + 3 * 60000);
  }
  button.onclick = () => start(true);
  // The list of villains: a click on one starts this mission
  const wanted = make("button", { id: "villains-on", type: "button", textContent: "Villains", title: "Choose the villain for the heroes to fight" }), shut = make("button", { type: "button", className: "villains-close", textContent: "\u00D7", title: "Close" }), grid = make("div", { className: "villains-grid" });
  const hint = make("p"), list = make("dialog", { id: "villains" }, make("div", { className: "villains-head" }, make("div", {}, make("h2", { id: "villains-title", textContent: "Choose a villain" }), hint), shut), grid);
  list.setAttribute("aria-labelledby", "villains-title"); shut.setAttribute("aria-label", "Close the villains"); wanted.setAttribute("aria-haspopup", "dialog");
  document.body.append(list); button.after(wanted);
  const NAMES = { robot: "Captain Rust", ships: "Queen Zorbina", darkseid: "Darkseid", steppenwolf: "Steppenwolf", deathstroke: "Deathstroke", ras: "Ra's al Ghul", brainiac: "Brainiac", joker: "The Joker", lex: "Lex Luthor", cheetah: "Cheetah", manta: "Black Manta", reverse: "Reverse-Flash" };
  wanted.onclick = () => {
    if (!grid.children.length) for (const n of CALLS.map((_, i) => i).filter((i) => CALLS[i].face).sort((a, b) => (a < 4) - (b < 4) || a - b)) {
      const card = make("button", { type: "button" }, portrait(n), make("b", { textContent: NAMES[CALLS[n].scene] }), make("small", { textContent: CALLS[n].detail }));
      card.onclick = () => { list.close(); start(true, n); }; grid.append(card);
    }
    hint.textContent = call ? "A mission is running. Choose again when it is over." : "The free heroes fly out at once."; for (const card of grid.children) card.disabled = Boolean(call);
    list.showModal();
  };
  shut.onclick = () => list.close();
  list.addEventListener("click", (e) => { if (e.target === list) list.close(); });
  stop.onclick = () => room?.stopEmergency();
  addEventListener("resize", () => { if (!box.hidden) place(); });
  addEventListener("office:layout", () => { if (!box.hidden) place(); });
  setInterval(() => {
    if (!box.hidden) place();
    if (Date.now() < next || document.hidden || !room || call) return;
    const now = new Date(), minute = now.getHours() * 60 + now.getMinutes(), eve = now.getMonth() === 11 && now.getDate() === 31 && minute >= 1430, first = now.getMonth() === 0 && now.getDate() === 1 && minute < 10;
    if (eve || first) plan(Date.now() + 15 * 60000); // the New Year show comes first
    else start(false);
  }, 2000);
  emergency = { onEmergency, onMission: draw };
}

// The Power Lab: training on dummy bots. A click on a bot, on the big screen or on "Training" opens this panel.
{
  const make = (tag, set = {}, ...kids) => { const node = Object.assign(document.createElement(tag), set); node.append(...kids); return node; };
  const set = (node, name, value) => { if (node[name] !== value) node[name] = value; };
  const stars = (n) => "\u2605".repeat(n) + "\u2606".repeat(3 - n);
  const button = make("button", { id: "lab-on", type: "button", textContent: "Training", title: "Train the heroes on dummy bots in the Power Lab" });
  button.setAttribute("aria-expanded", "false"); button.setAttribute("aria-controls", "lab");
  const close = make("button", { type: "button", className: "drawer-close", textContent: "\u00D7", title: "Close" }); close.setAttribute("aria-label", "Close Power Lab");
  const teamLine = make("p", { className: "lab-team" }), goal = make("p", { className: "lab-tip" }), tip = make("p", { className: "lab-tip" }), modes = make("div", { className: "lab-modes" }), list = make("div", { className: "lab-list" });
  modes.setAttribute("role", "group"); modes.setAttribute("aria-label", "How strong the dummy bots are");
  const everyone = make("button", { type: "button", className: "lab-go", textContent: "Train the whole team" }), nobody = make("button", { type: "button", textContent: "Stop all" });
  const panel = make("section", { id: "lab", className: "glass-drawer", hidden: true, tabIndex: -1 },
    make("div", { className: "drawer-head" }, make("div", { className: "drawer-head-text" }, make("h2", { textContent: "Power Lab" }), make("p", { className: "drawer-sub", textContent: "Beat the bots, level up, win more mission stars." })), close),
    make("div", { className: "drawer-body" }, teamLine, goal, modes, make("div", { className: "lab-all" }, everyone, nobody), list, tip));
  panel.setAttribute("aria-label", "Power Lab");
  document.querySelector("main").append(panel);
  $("tools").prepend(button);
  const rows = new Map();
  let clock = 0;

  function rowOf(agent) {
    const key = `${agent.name}|${agent.drills}`, old = rows.get(agent.id);
    if (old?.key === key) return old;
    old?.node.remove();
    const name = make("b", { textContent: agent.name }), level = make("span", { className: "lab-level" }), fill = make("i"), bar = make("div", { className: "lab-bar" }, fill), facts = make("small"), now = make("small", { className: "lab-now" });
    const attack = make("select", {}, make("option", { value: "", textContent: "All attacks" }), ...agent.drills.map((drill, n) => make("option", { value: n, textContent: drill }))), act = make("button", { type: "button" });
    attack.setAttribute("aria-label", `Attack for ${agent.name}`); attack.hidden = agent.drills.length < 2;
    attack.onchange = () => { room?.pickAttack(agent.id, attack.value === "" ? null : Number(attack.value)); draw(); };
    act.onclick = () => { if (act.dataset.act === "stop") room?.stopTraining(agent.id); else room?.train([agent.id]); draw(); };
    bar.setAttribute("role", "progressbar");
    const node = make("div", { className: "lab-row" }, make("div", { className: "lab-name" }, name, level), bar, facts, now, make("div", { className: "lab-acts" }, attack, act));
    node.style.setProperty("--who", agent.color);
    const row = { key, node, level, fill, bar, facts, now, attack, act }; rows.set(agent.id, row);
    return row;
  }
  function draw() {
    const lab = room?.training(); if (!lab) return;
    set(teamLine, "textContent", `Team level ${lab.level.toFixed(1)}  ${stars(lab.stars)}`); set(goal, "textContent", lab.stars < 3 ? `Next mission star at team level ${lab.stars < 2 ? 3 : 6}` : "All 3 mission stars reached"); teamLine.title = `A mission gets ${lab.stars} of 3 stars with this team. Level 3 gives 2 stars, level 6 gives 3.`;
    if (!modes.children.length) for (const mode of lab.modes) { const b = make("button", { type: "button" }, make("b", { textContent: mode.name }), make("small", { textContent: { easy: "stands still", normal: "moves", hard: "moves, shoots" }[mode.id] }), make("small", { textContent: `points \u00D7${mode.times}` })); b.dataset.mode = mode.id; b.onclick = () => { room?.setBots(mode.id); draw(); }; modes.append(b); }
    for (const b of modes.children) b.setAttribute("aria-pressed", String(b.dataset.mode === lab.mode));
    const ids = new Set(lab.agents.map((a) => a.id)); for (const [id, row] of rows) if (!ids.has(id)) { row.node.remove(); rows.delete(id); }
    lab.agents.forEach((a, n) => {
      const row = rowOf(a), part = a.to ? (a.points - a.from) / (a.to - a.from) : 1, on = ["training", "going", "waiting", "stopping"].includes(a.state);
      if (list.children[n] !== row.node) list.insertBefore(row.node, list.children[n] || null);
      set(row.level, "textContent", `Level ${a.level}`); row.fill.style.width = `${Math.round(part * 100)}%`; row.bar.setAttribute("aria-valuenow", String(Math.round(part * 100))); row.bar.setAttribute("aria-label", `${a.name}, way to the next level`);
      set(row.facts, "textContent", a.to ? `${a.points} / ${a.to} points \u00B7 ${a.bots} bot${a.bots === 1 ? "" : "s"} beaten \u00B7 best ${a.best}` : `${a.points} points, top level \u00B7 ${a.bots} bot${a.bots === 1 ? "" : "s"} beaten \u00B7 best ${a.best}`);
      set(row.now, "textContent", { training: `Lane ${a.lane + 1}: ${a.drill || "get ready"} \u00B7 score ${a.score} \u00B7 ${a.left} s left`, going: "On the way to the lab", waiting: "Waits for a free lane", stopping: "Finishes the last attack", busy: "Busy, comes later" }[a.state] || ""); row.now.hidden = !row.now.textContent;
      if (document.activeElement !== row.attack) set(row.attack, "value", a.pick === null ? "" : String(a.pick));
      row.act.dataset.act = on ? "stop" : "train"; set(row.act, "textContent", on ? "Stop" : "Train"); row.act.disabled = !lab.can || a.state === "busy" || a.state === "stopping"; row.act.setAttribute("aria-label", `${row.act.textContent} ${a.name}`);
      row.node.dataset.on = String(a.state === "training");
    });
    everyone.disabled = !lab.can || !lab.agents.some((a) => a.id !== "boss" && a.state === "free"); nobody.disabled = !lab.agents.some((a) => ["training", "going", "waiting"].includes(a.state));
    set(tip, "textContent", !lab.can ? "Training is off, because your computer asks for less motion." : `${lab.next ? `Tip: train ${lab.next} next. ` : ""}A finished real task gives 150 points too. Levels are saved in this browser.`);
  }
  function show(open) {
    if (open === !panel.hidden) return;
    if (open) { if (railOpen) setRailOpen(false); window.dispatchEvent(new CustomEvent("office:rail-opened")); } // one panel on the left at a time
    panel.hidden = !open; document.body.classList.toggle("lab-open", open); button.setAttribute("aria-expanded", String(open)); clearInterval(clock);
    if (open) { draw(); clock = setInterval(() => { if (!room || railOpen || document.body.classList.contains("agents-open") || document.body.classList.contains("apps-open")) show(false); else draw(); }, 500); panel.focus({ preventScroll: true }); room?.showLab(); }
    window.dispatchEvent(new Event("office:layout"));
  }
  button.onclick = () => show(panel.hidden);
  close.onclick = () => { show(false); button.focus(); };
  panel.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); show(false); button.focus(); } });
  everyone.onclick = () => { const lab = room?.training(); if (lab) room.train(lab.agents.filter((a) => a.id !== "boss").sort((a, b) => a.points - b.points).map((a) => a.id)); draw(); };
  nobody.onclick = () => { room?.stopTraining(); draw(); };
  addEventListener("office:lab", () => show(true));
}
