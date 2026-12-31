import { bare, copyButton, fileChip, markdown, ownFiles, personText, splitFiles } from "./chat.js";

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
        room = createOffice($("stage"), { onPick: openAgent, teamOf: team, teamColour, teamOrder: teamPlace, safeInsets });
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
const OLD = 60 * 60000; // a reading older than this is marked as old
const WINDOW_TEXT = { "5 hours": "5 hours", weekly: "Weekly", monthly: "Monthly" };
const long = (ms) => { const m = Math.max(1, Math.round(ms / 60000)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d} d ${h % 24} h` : h ? `${h} h ${m % 60} min` : `${m} min`; };
const age = (at, now) => `${now - at > OLD ? "Old reading, from" : "Read"} ${long(now - at)} ago`;
const NO_FEED = "The office has no reading yet. Only an OpenBot agent can read this.";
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
  return { id, ...known, rows, rings: [short, far].map((w) => w && !w.over ? w.left : null), note: rows.length ? age(readAt, now) : NO_FEED, old: rows.length > 0 && now - readAt > OLD };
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
  if (innerWidth <= 820 || big) return { left: 10, right: 10, top: 64, bottom: 10 };
  const sideOpen = document.body.classList.contains("agents-open") || document.body.classList.contains("apps-open");
  const left = railOpen ? 250 : sideOpen ? 296 : 14;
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
