// Wan Sdn Bhd's chat: files, stop, replies and the text renderer. Has its own ports, so it can run beside the other tests.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { linkSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

const KEY = "c".repeat(43), MCP = 24328, PORT = 24327;
const data = mkdtempSync(join(tmpdir(), "office-chat-")), filesDir = join(data, "Transfers", "office");
const calls = [], room = [], PIXEL = Buffer.from("iVBORw0KGgo=", "base64");
let drop = 0, stopError = null;
const fake = createServer(async (req, res) => {
  let body = ""; for await (const chunk of req) body += chunk;
  const { id, params: { name, arguments: a } } = JSON.parse(body);
  calls.push([name, a]);
  if (drop && ["post_channel_message", "start_task"].includes(name)) { drop--; return req.socket.destroy(); }
  const out = {
    list_agents: () => ({ agents: [{ id: "a1", name: "Claude-Opus", title: "Lead", busy: false }] }), get_usage: () => ({}),
    list_channels: () => ({ channels: [{ id: "c1", name: "General", members: [{ agentId: "a1" }], leadAgentId: "a1" }] }),
    read_channel: () => ({ messages: room, olderCursor: null, tasks: [] }), post_channel_message: () => ({}),
    start_task: () => ({ taskRef: "ref", receipt: "rec", state: "queued" }), stop_task: () => stopError ? { error: stopError } : {},
    get_task_result: () => ({ state: "completed", answer: "done", files: [{ id: "f1", name: "a/b.html", mimeType: "text/html", size: 8 }] }),
    read_task_file: () => ({ name: "a/b.html", mimeType: "text/html", data: PIXEL.toString("base64") }),
  }[name]();
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ jsonrpc: "2.0", id, result: out.error ? { isError: true, content: [{ type: "text", text: out.error }] } : { structuredContent: out } }));
});
const raw = (path, { method = "GET", headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: "127.0.0.1", port: PORT, path, method, headers }, (res) => { const parts = []; res.on("data", (c) => parts.push(c)); res.on("end", () => { const bytes = Buffer.concat(parts); resolve({ status: res.statusCode, headers: res.headers, bytes, json: () => JSON.parse(bytes) }); }); });
  req.on("error", reject); req.end(body);
});
let conn;
const act = (name, value) => raw(`/api/${name}`, { method: "POST", headers: { "x-office": "1", "content-type": "application/json" }, body: JSON.stringify({ connectionId: conn, ...value }) });
const add = (name, body = PIXEL, headers = { "x-office": "1" }) => raw(`/api/upload?name=${encodeURIComponent(name)}`, { method: "POST", headers, body });
const last = (name) => calls.findLast(([n]) => n === name)[1];
let office;
before(async () => {
  await new Promise((r) => fake.listen(MCP, "127.0.0.1", r));
  office = spawn(process.execPath, [join(import.meta.dirname, "../server.mjs")], { env: { ...process.env, APPDATA: data, OFFICE_PORT: PORT, OFFICE_DATA_DIR: data, OFFICE_FILES_DIR: filesDir, OFFICE_SHARED_DIR: join(data, "Transfers"), OFFICE_CODEX_DIR: join(data, "codex"), OFFICE_TRACE_FILE: join(data, "trace.ndjson"), OFFICE_STARTED_FILE: join(data, "started"), OFFICE_TEST_MCP_PORT: MCP, OFFICE_QUOTA_FILE: join(data, "none") } });
  await new Promise((r) => office.stdout.once("data", r));
  conn = (await act("connect", { key: KEY })).json().connection;
  await raw("/api/state");
});
after(async () => { await new Promise((r) => { office.once("exit", r); office.kill(); }); fake.closeAllConnections(); fake.close(); rmSync(data, { recursive: true, force: true }); });

test("the page is called Wan Sdn Bhd and serves the chat code", async () => {
  const page = (await raw("/")).bytes.toString();
  assert.match(page, /<title>Wan Sdn Bhd<\/title>/); assert.match(page, /<h1>Wan Sdn Bhd<\/h1>/); assert.doesNotMatch(page, /Kuli Luqmansaib/);
  assert.equal((await raw("/chat.js")).status, 200);
});
test("saves an added file under a safe name and gives only pictures back as pictures", async () => {
  const picture = (await add("my photo é.png")).json();
  assert.equal(picture.name, "my photo é.png");
  const shown = await raw(`/api/file?id=${picture.id}`);
  assert.equal(shown.headers["content-type"], "image/png"); assert.deepEqual(shown.bytes, PIXEL); assert.equal(shown.headers["cross-origin-resource-policy"], "same-origin");
  const page = (await add("x.html")).json(), given = await raw(`/api/file?id=${page.id}`);
  assert.equal(given.headers["content-type"], "application/octet-stream"); assert.match(given.headers["content-disposition"], /^attachment/);
  for (const [name, clean] of [["..\\..\\evil.cmd", ".._.._evil.cmd"], ["con.txt", "file_con.txt"], ["a: C:\\b\n- c: d", "a_ C__b_- c_ d"], ["", "file_"], ["..", "file_"], ["\u202Egnp.exe", "_gnp.exe"]]) {
    const saved = (await add(name)).json();
    assert.equal(saved.name, clean); assert.ok(existsSync(join(filesDir, saved.id, clean)));
  }
});
test("refuses other websites, empty and too big files, and unknown ids", async () => {
  assert.equal((await add("a.txt", PIXEL, {})).status, 403);
  assert.equal((await add("a.txt", PIXEL, { "x-office": "1", origin: "https://evil.example" })).status, 403);
  assert.equal((await add("a.txt", "")).status, 400);
  assert.equal((await add("a.txt", Buffer.alloc(25 * 1024 * 1024 + 1))).status, 413);
  for (const id of ["..", "../../server.mjs", crypto.randomUUID(), ""]) assert.equal((await raw(`/api/file?id=${encodeURIComponent(id)}`)).status, 404);
});
test("rejects malformed and oversized action bodies with a readable error", async () => {
  const post = body => raw("/api/send", {method:"POST", headers:{"x-office":"1","content-type":"application/json"}, body});
  for (const value of ["null", "[]", "{"]) assert.equal((await post(value)).status,400);
  assert.equal((await post("x".repeat(100001))).status,413);
});
test("refuses a saved upload linked outside the shared folder", async () => {
  const file = await add("link.png").then(r => r.json());
  const path = join(filesDir,file.id,file.name);
  linkSync(path,join(data,"second.png"));
  assert.equal((await raw("/api/file?id="+file.id)).status,404);
  assert.equal((await raw("/api/picture?path="+encodeURIComponent(path))).status,404);
});
test("shows a picture from the shared folder and nothing else", async () => {
  const picture = (await add("p.png")).json(), text = (await add("p.txt")).json(), at = (path) => raw(`/api/picture?path=${encodeURIComponent(path)}`);
  const shown = await at(join(filesDir, picture.id, "p.png"));
  assert.equal(shown.headers["content-type"], "image/png"); assert.deepEqual(shown.bytes, PIXEL);
  for (const bad of [join(filesDir, text.id, "p.txt"), join(filesDir, "..", "..", "connection.json"), join(data, "x.png"), "\\\\host\\share\\x.png", ""]) assert.equal((await at(bad)).status, 404, bad);
});
test("a channel message names its files the way OpenBot does", async () => {
  const file = (await add("list.csv", "a,b")).json(), path = join(filesDir, file.id, "list.csv");
  assert.equal((await act("post", { channelId: "c1", text: "check this", files: [file.id], requestId: "post-0001" })).status, 200);
  assert.equal(last("post_channel_message").text, `check this\n\nAttached local files:\n- list.csv: ${path}`);
  assert.equal(readFileSync(path, "utf8"), "a,b");
  assert.equal((await act("post", { channelId: "c1", text: "", files: [file.id], requestId: "post-0002" })).status, 200, "files alone are enough");
  assert.equal(last("post_channel_message").text, `Attached local files:\n- list.csv: ${path}`);
  const before = calls.length;
  for (const files of [["C:\\Windows\\win.ini"], [crypto.randomUUID()], [null], "x", Array(11).fill(file.id)]) assert.equal((await act("post", { channelId: "c1", text: "hi", files, requestId: "post-0003" })).status, 400);
  assert.equal((await act("post", { channelId: "c1", text: " ", files: [], requestId: "post-0004" })).status, 400);
  assert.equal(calls.length, before, "nothing was sent");
});
test("Try again sends the same message with its files, also when it is long", async () => {
  const file = (await add("a.txt")).json(), text = "x".repeat(20000);
  drop = 2;
  assert.equal((await act("post", { channelId: "c1", text, files: [file.id], requestId: "post-0005" })).json().confirmed, false);
  const first = last("post_channel_message"), waiting = (await raw("/api/state")).json().channel.pending[0];
  assert.equal((await act("post", { channelId: "c1", text: waiting.text, requestId: "post-0005" })).json().confirmed, true);
  assert.deepEqual(last("post_channel_message"), first);
});
test("a reply knows which message it answers", async () => {
  room.push({ id: "m1", sequence: 1, author: "You", text: "hi", createdAt: "2026-12-29T00:00:00Z", taskId: null }, { id: "m2", sequence: 2, author: "Claude-Opus", text: "hello", replyToMessageId: "m1", createdAt: "2026-12-29T00:00:01Z", taskId: null });
  await new Promise((r) => setTimeout(r, 2600));
  assert.deepEqual((await raw("/api/state")).json().channel.messages.map((m) => m.replyTo), [null, "m1"]);
});
test("a direct task takes files, can be stopped, and its reply files are downloads", async () => {
  const file = (await add("a.txt")).json(), { threadId } = (await act("send", { agentId: "a1", threadId: null, text: "do it", files: [file.id], requestId: "send-0001" })).json();
  assert.match(last("start_task").text, /^do it\n\nAttached local files:\n- a\.txt: /);
  assert.equal((await act("stop", { threadId })).status, 200); assert.deepEqual(last("stop_task"), { taskRef: "ref" });
  stopError = "access_denied"; assert.equal((await act("stop", { threadId })).status, 400); stopError = null;
  assert.equal((await act("stop", { threadId: "other" })).status, 400);
  await new Promise((r) => setTimeout(r, 3100));
  const message = (await raw("/api/state")).json().threads[0].messages[0];
  assert.deepEqual(message.files, [{ id: "f1", name: "a/b.html", mimeType: "text/html", size: 8 }]);
  const got = await raw("/api/reply-file?request=send-0001&id=f1");
  assert.deepEqual(got.bytes, PIXEL); assert.match(got.headers["content-disposition"], /^attachment; filename\*=UTF-8''a_b\.html$/);
  assert.equal((await raw("/api/reply-file?request=send-0001&id=f2")).status, 404);
});

// A small stand-in for the page, enough to see which elements the renderer makes.
class Node { constructor(tag) { this.tag = tag; this.kids = []; this.style = {}; } append(...kids) { this.kids.push(...kids); } setAttribute(name, value) { this[name] = value; } replaceChildren(...kids) { this.kids = kids; } }
const show = (node) => typeof node === "string" ? node : `<${node.tag}${node.href ? ` ${node.href}` : ""}${node.src ? ` src=${node.src}` : ""}>${node.textContent ?? node.kids.map(show).join("")}</${node.tag}>`;
globalThis.document = { createElement: (tag) => new Node(tag), createElementNS: (_, tag) => new Node(tag) };
const { markdown, splitFiles, bare, personText } = await import("../public/chat.js");
const html = (text) => markdown(new Node("x"), text).kids.map(show).join("");
test("draws the text marks OpenBot uses", () => {
  assert.equal(html("# Big\ntext **bold `x`** *slant* ~~old~~"), "<h3>Big</h3><p>text <b>bold <code>x</code></b> <em>slant</em> <s>old</s></p>");
  assert.equal(html("- a\n  - b\n- c\n\n1. d\n2. e"), "<ul><li><p>a</p><ul><li><p>b</p></li></ul></li><li><p>c</p></li></ul><ol><li><p>d</p></li><li><p>e</p></li></ol>");
  assert.equal(html("- [x] done"), "<ul><li><input></input><p>done</p></li></ul>");
  assert.equal(html("| a | b |\n|---|--:|\n| 1 | 2 |"), "<div><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></div>");
  assert.equal(html("> quote\n\n---"), "<blockquote><p>quote</p></blockquote><hr></hr>");
  assert.match(html("```js\na < b\n```"), /<pre><code>a < b<\/code><\/pre>/); assert.match(html("```\nnot closed"), /not closed/);
  assert.match(html("```chart\ntype: bar\nday,n\nMon,4\nTue,2\n```"), /<figure>.*Mon.*4.*Tue/); assert.match(html("```chart\ntype: line\nday,n\nMon,4\nTue,2\n```"), /<polyline>/);
  assert.equal(html("file_name_here and 2 * 3 * 4"), "<p>file_name_here and 2 * 3 * 4</p>");
});
test("opens only safe addresses and never makes elements from text", () => {
  assert.equal(html("[a](https://x.y/z) https://q.w/e(1)."), "<p><a https://x.y/z>a</a> <a https://q.w/e(1)>https://q.w/e(1)</a>.</p>");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "file:///C:/x", "C:\\x\\y.txt", " javascript:x"]) assert.doesNotMatch(html(`[a](${bad}) [b](<${bad}>)`), /<a /);
  assert.doesNotMatch(html("![pic](https://track.example/x.png)"), /<img/, "a picture of another website is not loaded");
  assert.equal(html("<img src=x onerror=alert(1)>"), "<p><img src=x onerror=alert(1)></p>"); // one text node
  assert.equal(markdown(new Node("x"), "<img src=x>").kids[0].kids.every((k) => typeof k === "string"), true);
});
test("a picture path in a message shows the picture", () => {
  assert.match(html("![Samples](<C:\\Shared\\logo.png>)"), /<img src=\/api\/picture\?path=C%3A%5CShared%5Clogo\.png>/);
});
test("shows files as files, without their paths", () => {
  const id = "0b9d5b0e-1111-4222-8333-444455556666", text = `look\n\nAttached local files:\n- a.png: C:\\Shared\\Transfers\\office\\${id}\\a.png\n- b.txt: D:\\b.txt`;
  assert.deepEqual(splitFiles(text), { text: "look", files: [{ name: "a.png", id }, { name: "b.txt", id: null }] });
  assert.deepEqual(splitFiles("I read Attached local files:\n- a: b").files, []);
  assert.match(html(text), new RegExp(`src=/api/file\\?id=${id}`)); assert.doesNotMatch(html(text), /D:/);
  assert.equal(bare("fix **this** @[image.png](attachment:abc)"), "fix this image.png");
  assert.equal(personText(new Node("x"), "@Claude-Opus see @[i.png](attachment:q) *as is*", ["Claude-Opus"]).kids.map(show).join(""), "<b>@Claude-Opus</b> see <span><b>i.png</b><small>Open in OpenBot</small></span> *as is*");
});
test("long or odd text does not hang the page", () => {
  const start = performance.now();
  for (const text of ["*".repeat(50000), "`a".repeat(20000), "[".repeat(50000), "**a ".repeat(20000), "> ".repeat(5000), "- ".repeat(20000), "|".repeat(50000), "_a".repeat(30000), "![a](".repeat(15000), "  ".repeat(200) + "- x\n".repeat(5000), "https://".repeat(9000), "#".repeat(50000), "- a\n".repeat(20000), "~~a".repeat(20000)]) {
    const t = performance.now(); html(text); const took = performance.now() - t; assert.ok(took < 1500, `${text.slice(0, 8)} took ${Math.round(took)} ms`);
  }
  assert.ok(performance.now() - start < 6000);
});
