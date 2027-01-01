// Nobody walks through walls. Checks the walking routes on office layouts of many sizes, with a collision check of its own.
import assert from "node:assert/strict";
import { test } from "node:test";
import { EVERY, batFloor, furniture, layout, lookouts, paths, places } from "../public/office3d.js";

const TEAMS = ["Claude", "Codex", "Gemini", "OpenCode", "Zer"];
const teamOf = (name) => name.split("-")[0], order = (name) => TEAMS.indexOf(name);
const staff = (...counts) => counts.flatMap((n, t) => Array.from({ length: n }, (_, i) => ({ id: `${TEAMS[t]}-${i}`, name: `${TEAMS[t]}-${i}` })));
// The real office has 3 + 3 + 2 + 1 + 4 agents. The others make rooms with 1 to 5 rows.
const OFFICES = [[3, 3, 2, 1, 4], [1], [2, 1], [7, 7], [6, 6, 6], [7, 7, 7, 7], [7, 7, 7, 7, 7], [14, 9, 3, 2, 5]];
const BODY = 0.12; // how close the middle of a body may come to something solid
const hits = (p, blocks, room = BODY) => blocks.find(({ x, z, w, d, face = 0, slow }) => {
  const dx = p.x - x, dz = p.z - z, c = Math.cos(face), s = Math.sin(face);
  return !slow && Math.abs(dx * c - dz * s) < w / 2 + room && Math.abs(dx * s + dz * c) < d / 2 + room;
});
function walk(route, blocks, from, to, what) {
  const way = route(from, to);
  assert.ok(way, `${what}: no way`);
  assert.ok(Math.hypot(way.at(-1).x - to.x, way.at(-1).z - to.z) < 1e-9, `${what}: ends somewhere else`);
  const steps = []; let at = from;
  for (const next of way) {
    const n = Math.ceil(Math.hypot(next.x - at.x, next.z - at.z) / 0.04);
    for (let i = 0; i <= n; i++) steps.push({ x: at.x + ((next.x - at.x) * i) / (n || 1), z: at.z + ((next.z - at.z) * i) / (n || 1) });
    at = next;
  }
  for (const p of steps) { const hit = hits(p, blocks); assert.ok(!hit, `${what}: goes through ${JSON.stringify(hit)} at ${JSON.stringify(p)}`); }
  return steps;
}
const beside = ({ x, z, face }, dx, dz) => ({ x: x + dx * Math.cos(face) + dz * Math.sin(face), z: z - dx * Math.sin(face) + dz * Math.cos(face) });

test("the times the user chose", () => assert.deepEqual(EVERY, { round: 7, toilet: 6, pantry: 25 }));

test("a closed wall gives no route, a gap in it does", () => {
  assert.equal(paths(10, 10, [{ x: 0, z: 0, w: 0.12, d: 10 }])({ x: -2, z: 0 }, { x: 2, z: 0 }), null);
  const gap = [{ x: 0, z: -1.75, w: 0.12, d: 6.5 }, { x: 0, z: 4, w: 0.12, d: 2 }];
  const steps = walk(paths(10, 10, gap), gap, { x: -2, z: 0 }, { x: 2, z: 0 }, "gap");
  assert.ok(steps.filter((p) => Math.abs(p.x) < 0.1).every((p) => p.z > 1.5 && p.z < 3));
});

test("a closed box is not a place to go, and a spot in a wall moves out of it", () => {
  const box = [{ x: 0, z: -1, w: 2, d: 0.1 }, { x: 0, z: 1, w: 2, d: 0.1 }, { x: -1, z: 0, w: 0.1, d: 2 }, { x: 1, z: 0, w: 0.1, d: 2 }], route = paths(10, 10, box);
  assert.equal(route({ x: 3, z: 3 }, { x: 0, z: 0 }), null);
  assert.equal(route({ x: 0, z: 0 }, { x: 3, z: 3 }), null);
  assert.equal(route({ x: 3, z: 3 }, { x: 9, z: 0 }), null, "outside the floor");
  for (const p of [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 9, z: 0 }]) walk(route, box, { x: 3, z: 3 }, route.place(p), "moved spot");
});

for (const counts of OFFICES) test(`office of ${counts.join(" + ")}: everybody uses the door`, () => {
  const agents = staff(...counts), real = counts === OFFICES[0], leads = real ? [agents[0], agents.at(-1), null] : [agents[0]];
  for (const lead of leads) {
    const plan = layout(agents, lead?.id, teamOf, order), blocks = furniture(plan), route = paths(plan.width, plan.depth, blocks), { room, you } = plan;
    const east = room.x + room.w / 2, north = room.z - room.d / 2, [from, to] = room.door;
    const inRoom = (p) => p.x < east && p.z > north;
    // Every change between the room and the office has to be in the doorway
    const go = (a, b, what) => {
      const steps = walk(route, blocks, a, b, what); let doors = 0;
      steps.forEach((p, i) => { if (i && inRoom(p) !== inRoom(steps[i - 1])) { doors++; assert.ok(Math.abs(p.x - east) < 0.05 && p.z > from && p.z < to, `${what}: not at the door`); } });
      assert.equal(doors, inRoom(a) === inRoom(b) ? 0 : 1, `${what}: times through the door`);
    };
    const there = (a, b, what) => { go(a, b, what); go(b, a, `${what}, back`); };
    const same = (p, what) => { const q = route.place(p); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 1, `${what} moved far`); return q; };
    const trays = [0.5, -0.4, -1.2].map((dx) => same(beside(you, dx, 2.1), "boss desk spot"));
    assert.ok(trays.every(inRoom));
    const tables = plan.meets.flatMap(({ x, z, rx, rz }) => [2, 3, 5, 8].flatMap((n) => Array.from({ length: n }, (_, i) => { const a = -0.4 + (i / n) * Math.PI * 2; return same({ x: x + Math.cos(a) * rx, z: z + Math.sin(a) * rz }, "meeting spot"); })));
    const [{ x, z, rx }] = plan.meets, look = same({ x: x - rx - 1.25, z: z + 1.3 }, "boss at the meeting");
    assert.ok([...tables, look].every((p) => !inRoom(p)));
    there(you, look, "boss to the meeting");
    let last = look;
    const some = Math.ceil(plan.seats.size / 9); // big offices: 9 desks spread over the rows
    for (const [id, seat] of [...plan.seats].filter((_, i) => real || i % some === 0)) {
      const visit = same(beside(seat, 0.95, -0.85), `visit at ${id}`), gives = [0, 1, 2].map((n) => same(beside(seat, -1.45, 0.35 - 0.75 * n), `hand-over at ${id}`));
      there(you, visit, `round to ${id}`); go(last, visit, `round, next ${id}`); last = visit;
      for (const p of trays) there(seat, p, `result from ${id}`);
      for (const p of gives) there(you, p, `hand-over at ${id}`);
      for (const p of tables.filter((_, i) => i % 9 === 0)) there(seat, p, `${id} to a meeting`);
    }
    for (const [i, p] of tables.entries()) go(p, trays[i % 3], "meeting to the boss");
    // Free time: toilet, pantry and games corner, from and to desks, other places, meetings and the user. Always through their doors.
    const rooms = [plan.toilet, plan.pantry].map((r) => ({ ...r, west: r.x - r.w / 2, north: r.z - r.d / 2, south: r.z + r.d / 2, front: r === plan.toilet }));
    const inside = (p, r) => p.x > r.west && p.z > r.north && p.z < r.south;
    const visit = (a, b, what) => {
      const steps = walk(route, blocks, a, b, what);
      for (const r of rooms) {
        let doors = 0;
        steps.forEach((p, i) => {
          if (!i || inside(p, r) === inside(steps[i - 1], r)) return;
          doors++;
          const [line, along] = r.front ? [p.z - r.south, p.x] : [p.x - r.west, p.z];
          assert.ok(Math.abs(line) < 0.05 && along > r.door[0] && along < r.door[1], `${what}: not at the door`);
        });
        assert.equal(doors, inside(a, r) === inside(b, r) ? 0 : 1, `${what}: times through the door`);
      }
    };
    const both = (a, b, what) => { visit(a, b, what); visit(b, a, `${what}, back`); };
    const spots = Object.fromEntries(Object.entries(places(plan)).map(([name, p]) => [name, [p].flat().map((q) => { const free = same(q, name); assert.ok(Math.hypot(q.x - free.x, q.z - free.z) < 0.35, `${name} is not free: ${JSON.stringify([q, free])}`); return free; })]));
    for (const [name, p] of Object.entries(lookouts(plan))) { const post = same(p, `boss at ${name}`); both(you, post, `boss to ${name}`); }
    for (const p of spots.stalls) { visit(p, spots.sink[0], "toilet to basin"); assert.ok(inside(p, rooms[0])); }
    for (const p of spots.pantry) { visit(spots.counter[0], p, "counter to table"); assert.ok(inside(p, rooms[1])); }
    const all = Object.entries(spots).flatMap(([name, list]) => list.map((p) => [name, p])), seats = [...plan.seats];
    all.forEach(([name, p], i) => { // every place with some desks, a meeting and the user's room
      for (const [id, seat] of real ? [seats[0], seats.at(-1), seats[(i * 5) % seats.length]] : [seats[(i * 5) % seats.length]]) both(seat, p, `${id} and ${name}`);
      both(p, tables[i % tables.length], `${name} and a meeting`); visit(p, trays[i % 3], `${name} to the boss`); both(you, p, `boss and ${name}`);
    });
  }
});

const HEROES = ["DianaPrince : GPT", "ArthurCurry : DeepSeek", "BruceWayne : Opus", "BarryAllen : Haiku", "ClarkKent : Sonnet"], crew = (names) => names.map((name) => ({ id: name, name }));
test("the Batcave computer: nobody but BruceWayne has it", () => {
  assert.ok([...layout(crew(HEROES.filter((n) => !n.startsWith("Bruce"))), HEROES[0], () => "A", () => 0).seats.values()].every((s) => !s.bat));
});
for (const names of [["BruceWayne"], HEROES, [...HEROES, ...Array.from({ length: 16 }, (_, i) => `Codex-${i}`)]]) test(`the Batcave computer in an office of ${names.length}: everybody gets there and back`, () => {
  for (const lead of new Set([names.find((n) => n.startsWith("Bruce")), names[0], null])) {
    const plan = layout(crew(names), lead, () => "A", () => 0), blocks = furniture(plan), route = paths(plan.width, plan.depth, blocks), bats = [...plan.seats].filter(([, s]) => s.bat);
    assert.equal(plan.seats.size, names.length); assert.deepEqual(bats.map(([id]) => id.slice(0, 10)), ["BruceWayne"]);
    const [[, seat]] = bats, there = (a, b, what) => { walk(route, blocks, a, b, what); walk(route, blocks, b, a, `${what}, back`); };
    assert.ok(Math.abs(batFloor(seat, seat) - 0.24) < 1e-9, "he sits on the deck"); assert.equal(batFloor(seat, { x: 0, z: 0 }), 0); assert.equal(batFloor(null, seat), 0);
    // Visitors: side by side on the round plate behind the chair (see beside() in office3d.js)
    for (const dx of [-0.95, 0, 0.95]) {
      const spot = beside(seat, dx, -1.95), free = route.place(spot);
      assert.ok(Math.hypot(free.x - spot.x, free.z - spot.z) < 0.35, "no place for a visitor"); there(plan.you, free, "visit"); there(seat, free, "from his chair");
    }
    for (const [id, other] of plan.seats) if (!other.bat) there(other, seat, `${id} and his chair`);
    for (const p of Object.values(places(plan)).flat()) there(seat, route.place(p), "free time");
  }
});
