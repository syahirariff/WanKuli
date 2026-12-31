// Daily summary ("Today") button and floating glass panel for Wan Sdn Bhd.
// Uses only real server data from state.taskList via the shared "office:state" event.

const TEAM_COLOURS = { Claude: "#d9773f", Codex: "#3f8f8a", Gemini: "#5b78c9", OpenCode: "#8a6bb1", Zer: "#b58a1c" };
const SPARE = ["#5f8f4a", "#b65778", "#4b86a8", "#96683f"];

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const teamOf = (name) => (name && name.includes("-") ? name.split("-")[0] : name || "");
const teamColour = (name) => {
  const group = teamOf(name);
  if (!group) return "#6b7a75";
  return TEAM_COLOURS[group] || SPARE[[...group].reduce((sum, c) => sum + c.charCodeAt(0), 0) % SPARE.length];
};

function isToday(ms) {
  if (!Number.isFinite(ms)) return false;
  const d = new Date(ms);
  const now = new Date();
  return d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate();
}

function formatTime(ms) {
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return d.toLocaleString(
    [],
    isToday(ms)
      ? { hour: "numeric", minute: "2-digit" }
      : { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" },
  );
}

function todayLabel() {
  return new Date().toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
}

let latestState = window.__officeState || null;
let isOpen = false;
const expandedAgents = new Set();

// Build the Today toggle button and place it right after the Channels toggle inside .layout.
const toggleBtn = el(
  "button",
  {
    id: "today-toggle",
    type: "button",
    title: "Daily summary",
  },
  el("span", { textContent: "Today" }),
);
toggleBtn.setAttribute("aria-expanded", "false");
toggleBtn.setAttribute("aria-controls", "today-panel");

const pill = el("span", { className: "today-pill", hidden: true });
const alertDot = el("span", { className: "today-alert-dot", hidden: true });
alertDot.setAttribute("aria-hidden", "true");
toggleBtn.append(pill, alertDot);

const railToggle = document.getElementById("rail-toggle");
const layout = document.querySelector(".layout");
if (railToggle && railToggle.parentNode) {
  railToggle.insertAdjacentElement("afterend", toggleBtn);
} else if (layout) {
  layout.prepend(toggleBtn);
}

function placeToggle() {
  if (window.innerWidth <= 820 || !railToggle || !railToggle.offsetWidth) {
    toggleBtn.style.left = "";
    return;
  }
  toggleBtn.style.left = `${railToggle.offsetLeft + railToggle.offsetWidth + 8}px`;
}

if (typeof ResizeObserver === "function" && railToggle) {
  new ResizeObserver(placeToggle).observe(railToggle);
}
window.addEventListener("resize", placeToggle);
requestAnimationFrame(placeToggle);

// Build the glass summary panel and backdrop.
const titleEl = el("h2", { id: "today-title", textContent: "Today" });
const subEl = el("p", { className: "today-sub", textContent: todayLabel() });
const closeBtn = el("button", {
  id: "today-close",
  type: "button",
  textContent: "×",
  title: "Close (Esc)",
});
closeBtn.setAttribute("aria-label", "Close daily summary");

const bodyEl = el("div", { className: "today-body" });
const footEl = el("p", {
  className: "today-foot",
  textContent: "Covers channel tasks and tasks sent from the office. Tasks finished while the office was off may be missing.",
});

const panel = el(
  "section",
  { id: "today-panel", role: "dialog", tabIndex: -1 },
  el("div", { className: "today-head" }, el("div", {}, titleEl, subEl), closeBtn),
  bodyEl,
  footEl,
);
panel.setAttribute("aria-modal", "true");
panel.setAttribute("aria-labelledby", "today-title");

const backdrop = el("div", { id: "today-backdrop", hidden: true }, panel);
document.body.append(backdrop);

function agentInfo(state, agentId) {
  if (!agentId) return { key: "__unassigned", name: "Unassigned", colour: "#6b7a75" };
  const found = (state?.agents || []).find((a) => a.id === agentId);
  const name = found?.name || "Unknown agent";
  return { key: agentId, name, colour: teamColour(found?.name || "") };
}

function classifyTasks(state) {
  if (!state) return { status: "loading", doneToday: [], needsYou: [], openOther: [] };
  if (!Array.isArray(state.taskList)) return { status: "missing", doneToday: [], needsYou: [], openOther: [] };

  const doneToday = [];
  const needsYou = [];
  const openOther = [];

  for (const raw of state.taskList) {
    if (!raw || typeof raw !== "object") continue;
    const item = {
      id: typeof raw.id === "string" ? raw.id : "",
      agentId: typeof raw.agentId === "string" ? raw.agentId : null,
      title: typeof raw.title === "string" ? raw.title.trim() : "",
      state: typeof raw.state === "string" ? raw.state : "waiting",
      needsYou: Boolean(raw.needsYou),
      at: Number.isFinite(raw.at) ? raw.at : null,
      doneAt: Number.isFinite(raw.doneAt) ? raw.doneAt : null,
    };

    if (item.state === "done") {
      // Include tasks finished today; if doneAt is missing, trust the server's today list.
      const finishedToday = item.doneAt !== null ? isToday(item.doneAt) : true;
      if (finishedToday) doneToday.push(item);
    } else if (item.needsYou) {
      needsYou.push(item);
    } else {
      openOther.push(item);
    }
  }

  doneToday.sort((a, b) => (b.doneAt ?? b.at ?? 0) - (a.doneAt ?? a.at ?? 0));
  needsYou.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  openOther.sort((a, b) => {
    const rank = (s) => (s === "working" ? 0 : 1);
    const diff = rank(a.state) - rank(b.state);
    return diff !== 0 ? diff : (b.at ?? 0) - (a.at ?? 0);
  });

  return { status: "ready", doneToday, needsYou, openOther };
}

function updateToggleBadge(data) {
  if (data.status !== "ready") {
    pill.hidden = true;
    alertDot.hidden = true;
    toggleBtn.setAttribute("aria-label", "Today, daily summary");
    placeToggle();
    return;
  }

  const doneCount = data.doneToday.length;
  const openCount = data.needsYou.length + data.openOther.length;
  const needsCount = data.needsYou.length;

  pill.hidden = doneCount === 0;
  pill.textContent = String(doneCount);
  alertDot.hidden = needsCount === 0;

  const parts = ["Today"];
  if (doneCount) parts.push(`${doneCount} finished`);
  if (needsCount) parts.push(`${needsCount} needs you`);
  else if (openCount) parts.push(`${openCount} open`);
  toggleBtn.setAttribute("aria-label", parts.join(", "));
  placeToggle();
}

function makeTaskItem(item, state, variant) {
  const agent = agentInfo(state, item.agentId);
  const li = el("li", { className: `today-item${variant === "needs" ? " needs" : ""}` });
  li.style.setProperty("--team", agent.colour);

  const badgeText = variant === "needs"
    ? "Needs you"
    : item.state === "working"
      ? "In progress"
      : item.state === "waiting"
        ? "Waiting"
        : item.state;
  const badgeClass = variant === "needs"
    ? "needs"
    : item.state === "working"
      ? "working"
      : "waiting";

  const top = el(
    "div",
    { className: "today-item-top" },
    el("i", { className: "today-dot" }),
    el("b", { textContent: agent.name }),
  );
  const stamp = formatTime(item.at);
  if (stamp) top.append(el("time", { textContent: stamp }));
  top.append(el("span", { className: `today-badge ${badgeClass}`, textContent: badgeText }));

  const title = item.title
    ? el("p", { className: "today-item-title", textContent: item.title })
    : el("p", { className: "today-item-title today-untitled", textContent: "Untitled task" });

  li.append(top, title);
  return li;
}

function renderPanel() {
  if (!isOpen) return;
  const data = classifyTasks(latestState);
  subEl.textContent = latestState?.mode === "demo"
    ? `${todayLabel()} · Demo office`
    : todayLabel();

  const prevScroll = bodyEl.scrollTop;

  if (data.status === "loading") {
    bodyEl.replaceChildren(el("p", { className: "today-empty", textContent: "Waiting for office data…" }));
    return;
  }

  if (data.status === "missing") {
    bodyEl.replaceChildren(
      el("p", {
        className: "today-empty",
        textContent: "Daily task data is not available from the office server yet. Once the server sends state.taskList, finished and open tasks will appear here.",
      }),
    );
    return;
  }

  const totalOpen = data.needsYou.length + data.openOther.length;
  const nodes = [];

  // Summary counters
  const stats = el(
    "div",
    { className: "today-stats" },
    el("div", { className: "today-stat done" }, el("strong", { textContent: String(data.doneToday.length) }), el("span", { textContent: "Finished today" })),
    el("div", { className: "today-stat" }, el("strong", { textContent: String(totalOpen) }), el("span", { textContent: "Still open" })),
    el(
      "div",
      { className: `today-stat${data.needsYou.length ? " needs" : ""}` },
      el("strong", { textContent: String(data.needsYou.length) }),
      el("span", { textContent: "Needs you" }),
    ),
  );
  nodes.push(stats);

  if (latestState.taskList.length === 0) {
    nodes.push(
      el("p", {
        className: "today-empty",
        textContent: "No tasks recorded today yet. Channel tasks and direct office tasks will show up here as they run.",
      }),
    );
    bodyEl.replaceChildren(...nodes);
    bodyEl.scrollTop = prevScroll;
    return;
  }

  // Needs you section (only shown when non-empty, placed first so urgent items stand out)
  if (data.needsYou.length) {
    const needsSec = el(
      "section",
      { className: "today-section" },
      el("h3", {}, "Needs you", el("small", { textContent: String(data.needsYou.length) })),
      el("ul", { className: "today-list" }, ...data.needsYou.map((t) => makeTaskItem(t, latestState, "needs"))),
    );
    nodes.push(needsSec);
  }

  // Finished today by agent
  const doneSec = el(
    "section",
    { className: "today-section" },
    el("h3", {}, "Finished today", el("small", { textContent: String(data.doneToday.length) })),
  );
  if (!data.doneToday.length) {
    doneSec.append(el("p", { className: "today-empty", textContent: "No tasks finished today yet." }));
  } else {
    const groups = new Map();
    for (const item of data.doneToday) {
      const info = agentInfo(latestState, item.agentId);
      const entry = groups.get(info.key) || { ...info, tasks: [] };
      entry.tasks.push(item);
      groups.set(info.key, entry);
    }
    const sorted = [...groups.values()].sort((a, b) => b.tasks.length - a.tasks.length || a.name.localeCompare(b.name));
    const maxCount = Math.max(1, ...sorted.map((g) => g.tasks.length));

    const list = el(
      "div",
      { className: "today-agents" },
      ...sorted.map((group) => {
        const details = el("details", { className: "today-agent", open: expandedAgents.has(group.key) });
        details.style.setProperty("--team", group.colour);
        details.ontoggle = () => {
          if (details.open) expandedAgents.add(group.key);
          else expandedAgents.delete(group.key);
        };

        const fill = el("i");
        fill.style.width = `${Math.max(12, Math.round((group.tasks.length / maxCount) * 100))}%`;

        const summary = el(
          "summary",
          {},
          el("i", { className: "today-dot" }),
          el("span", { className: "today-agent-name", textContent: group.name }),
          el("span", { className: "today-bar" }, fill),
          el("span", { className: "today-count", textContent: String(group.tasks.length) }),
        );

        const taskUl = el(
          "ul",
          { className: "today-agent-tasks" },
          ...group.tasks.map((task) => {
            const li = el(
              "li",
              {},
              task.title
                ? el("span", { textContent: task.title })
                : el("span", { className: "today-untitled", textContent: "Untitled task" }),
            );
            const stamp = formatTime(task.doneAt ?? task.at);
            if (stamp) li.append(el("time", { textContent: stamp }));
            return li;
          }),
        );

        details.append(summary, taskUl);
        return details;
      }),
    );
    doneSec.append(list);
  }
  nodes.push(doneSec);

  // Still open section
  const openSec = el(
    "section",
    { className: "today-section" },
    el("h3", {}, data.needsYou.length ? "Other open tasks" : "Still open", el("small", { textContent: String(data.openOther.length) })),
  );
  if (!data.openOther.length) {
    openSec.append(
      el("p", {
        className: "today-empty",
        textContent: data.needsYou.length
          ? "No other open tasks right now."
          : "Nothing open or waiting on you right now.",
      }),
    );
  } else {
    openSec.append(el("ul", { className: "today-list" }, ...data.openOther.map((t) => makeTaskItem(t, latestState, "open"))));
  }
  nodes.push(openSec);

  bodyEl.replaceChildren(...nodes);
  bodyEl.scrollTop = prevScroll;
}

function setOpen(next) {
  isOpen = Boolean(next);
  backdrop.hidden = !isOpen;
  toggleBtn.setAttribute("aria-expanded", String(isOpen));
  if (isOpen) {
    renderPanel();
    panel.focus({ preventScroll: true });
  } else {
    toggleBtn.focus({ preventScroll: true });
  }
}

toggleBtn.addEventListener("click", () => setOpen(!isOpen));
closeBtn.addEventListener("click", () => setOpen(false));
backdrop.addEventListener("click", (event) => {
  if (event.target === backdrop) setOpen(false);
});

// Capture phase so Escape closes only the Today panel without toggling drawers/chat underneath.
document.addEventListener(
  "keydown",
  (event) => {
    if (!isOpen || event.key !== "Escape" || event.isComposing) return;
    const setup = document.getElementById("setup");
    if (setup?.open) return;
    event.preventDefault();
    event.stopPropagation();
    setOpen(false);
  },
  true,
);

function handleState(state) {
  latestState = state;
  updateToggleBadge(classifyTasks(latestState));
  if (isOpen) renderPanel();
}

window.addEventListener("office:state", (event) => handleState(event.detail));
if (latestState) handleState(latestState);
