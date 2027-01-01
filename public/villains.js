// The DC villains of the emergency missions (fan drawings, made in code). office.js gives the pen and its helpers in "kit"
// and gets back the calls, one scene for each villain and a few extra hero powers. A scene draws second s of the mission
// and returns how much power the villain has left, 1 to 0.
export function villainMissions(kit) {
  const { pen, W, H, GROUND, FEET, TURN, clamp, soft, mix, shape, rect, dot, line, at, noise, hero, flame, smoke, boom, city, sea, harbour, tag, beam, sparks, splash, foam, words, punch, head, during, toward, hop, dash, whirl, stage, ground } = kit;
  const now = () => kit.time(), FROM = 3, TO = 15.8, END = 16.6, LEVEL = FEET - 2;

  // ---- drawing
  const RIM = "rgba(200,220,255,.55)"; // a thin light rim, so dark clothes show at night
  const limb = (colour, width, ...points) => { line(RIM, width + 2.2, ...points); line(colour, width, ...points); };
  const form = (colour, draw, rim = RIM) => { pen.beginPath(); draw(); pen.lineJoin = "round"; pen.strokeStyle = rim; pen.lineWidth = 2.2; pen.stroke(); pen.fillStyle = colour; pen.fill(); };
  const poly = (...points) => () => points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y)));
  const glow = (colour, x, y, r, k = 1) => { const g = pen.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, colour); g.addColorStop(1, "rgba(0,0,0,0)"); pen.save(); pen.globalAlpha *= k; pen.fillStyle = g; pen.fillRect(x - r, y - r, r * 2, r * 2); pen.restore(); };
  const sky = (...stops) => { const g = pen.createLinearGradient(0, 0, 0, H); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); pen.fillStyle = g; pen.fillRect(0, 0, W, H); };
  const veil = (colour, k = 1) => { if (k > 0.01) { pen.globalAlpha = k; rect(colour, 0, 0, W, H); pen.globalAlpha = 1; } };
  const bolt = (points, seed, colour = "#ff4a3a", width = 2.6) => { const t = Math.floor(now() * 18), way = points.map(([x, y], j) => [x + (noise(j * 3 + seed + t) - 0.5) * 12, y + (noise(j * 5 + seed + t + 7) - 0.5) * 12]); pen.lineCap = pen.lineJoin = "round"; pen.globalAlpha = 0.35; line(colour, width * 3, ...way); pen.globalAlpha = 1; line(colour, width, ...way); line("#fff", width * 0.4, ...way); };
  function plate(s, name, sub, colour) { // who is it?
    const k = soft(s, 0.3, 0.8) * (1 - soft(s, 2.5, 3)); if (k < 0.02) return;
    pen.globalAlpha = k; pen.textAlign = "left"; const big = "900 34px Bahnschrift, Impact, 'Segoe UI', sans-serif"; pen.font = "700 13px 'Segoe UI', sans-serif"; const small = pen.measureText(sub).width; pen.font = big; const x = 22 - (1 - k) * 40, wide = Math.max(pen.measureText(name).width, small) + 28;
    rect("rgba(6,9,22,.78)", x - 8, 48, wide, 62, 8); rect(colour, x - 8, 48, 5, 62, 2); pen.fillStyle = colour; pen.fillText(name, x + 6, 82); pen.fillStyle = "#e8eefb"; pen.font = "700 13px 'Segoe UI', sans-serif"; pen.fillText(sub, x + 7, 101); pen.globalAlpha = 1;
  }
  const dizzy = (x, y, k) => { if (k > 0.05) for (let i = 0; i < 4; i++) { const a = now() * 3 + i * 1.571; pen.globalAlpha = k; at(x + Math.cos(a) * 19, y + Math.sin(a) * 6, a, 1, () => shape("#ffe04f", () => { for (let j = 0; j < 10; j++) { const r = j % 2 ? 2 : 4.8, q = j * 0.628; pen.lineTo(Math.cos(q) * r, Math.sin(q) * r); } })); pen.globalAlpha = 1; } };

  // ---- a villain: 106 high, drawn looking right and then turned to the heroes on the left. pose: [back elbow and hand, front elbow and hand]
  const POSE = {
    idle: [[-16, -62, -18, -45], [16, -62, 19, -45]], behind: [[-17, -64, -5, -50], [17, -64, 5, -50]], hips: [[-20, -64, -9, -48], [20, -64, 9, -48]], aim: [[-16, -64, -14, -48], [17, -74, 36, -79]],
    raise: [[-16, -64, -14, -48], [20, -88, 24, -108]], guard: [[-12, -66, 15, -72], [18, -66, 27, -82]], wide: [[-21, -80, -36, -95], [21, -80, 36, -95]], claws: [[-18, -72, 10, -66], [20, -76, 30, -90]],
  };
  const blend = (a, b, k) => a.map((arm, i) => arm.map((v, j) => mix(v, b[i][j], k)));
  function figure(x, y, size, { c, bulk: b = 1, pose = POSE.idle, turn = 0, step = 7, run = 0, slim = 1, head: face, behind, chest, front, skirt, back }) {
    const top = 15 * b * slim, hip = 8.5 * b * slim, arm = ([ex, ey, hx, hy], side) => { const from = [side * (top - 3), -76], wide = 7 * Math.sqrt(b) * slim; limb(c.arm || c.torso, wide + 1, from, [ex * Math.sqrt(b), ey], [hx * Math.sqrt(b), hy]); line(c.fore || c.glove, wide + 1.6, [mix(ex, hx, 0.3) * Math.sqrt(b), mix(ey, hy, 0.3)], [hx * Math.sqrt(b), hy]); dot(c.glove, hx * Math.sqrt(b), hy, wide * 0.68); };
    at(x, y, turn, -size, () => {
      pen.lineCap = pen.lineJoin = "round"; behind?.();
      arm(pose[0], -1); if (back) arm(pose[1], 1);
      for (const side of [-1, 1]) {
        const go = run * Math.sin(now() * 22) * side, foot = side * step * Math.sqrt(b) * (1 - run) + go * 19, lift = run * Math.max(0, -go) * 10, wide = 9 * b ** 0.7;
        limb(c.legs, wide, [side * 4.6 * b, -43], [side * 5 * b * (1 - run) + go * 12, -24 - lift * 0.5], [foot, -9 - lift]); limb(c.boot, wide + 0.6, [mix(side * 5 * b * (1 - run) + go * 12, foot, 0.5), -17 - lift], [foot, -4 - lift], [foot + 6, -3 - lift]);
      }
      form(c.torso, () => { pen.moveTo(-top, -79); pen.quadraticCurveTo(0, -86, top, -79); pen.quadraticCurveTo(top + 1, -62, hip, -42); pen.lineTo(-hip, -42); pen.quadraticCurveTo(-top - 1, -62, -top, -79); });
      skirt?.(); chest?.(); line(c.belt, 4.6, [-hip, -43], [hip, -43]);
      line(c.neck || c.skin, 7 * Math.sqrt(b), [0, -83], [0, -90]);
      at(0, -96, 0, 1, face); if (!back) arm(pose[1], 1);
      front?.(pose[1][2] * Math.sqrt(b), pose[1][3]);
    });
  }
  const cape = (colour, lining, wide = 1) => () => { const w = Math.sin(now() * 2.3) * 4; form(lining, () => { pen.moveTo(-12, -80); pen.lineTo(12, -80); pen.quadraticCurveTo(14 * wide, -40, 10 * wide, -4); pen.lineTo(-26 * wide - w, -2); pen.quadraticCurveTo(-22 * wide, -44, -12, -80); }); shape(colour, () => { pen.moveTo(-13, -80); pen.lineTo(-2, -80); pen.quadraticCurveTo(-8, -40, -12 * wide - w * 0.5, -3); pen.lineTo(-26 * wide - w, -2); pen.quadraticCurveTo(-22 * wide, -44, -13, -80); }); };
  const blade = (x, y, turn, long = 46, metal = "#eef4ff", grip = "#d2a842") => at(x, y, turn, 1, () => { line(grip, 4, [-7, -5], [7, -5]); line("#2a2230", 4, [0, 7], [0, -4]); line(metal, 4, [0, -7], [0, -long]); line("#fff", 1.3, [1, -8], [1, -long + 3]); });
  const ropes = (k) => () => { if (k > 0.75) for (const y of [-74, -66, -58]) line("#ffd65c", 3, [-13, y], [13, y + 2]); }; // caught at the end

  // ---- the fight: who hits what, and when
  const ACTS = { clarkkent: ["strong", "heat"], brucewayne: ["scan", "gadgets"], dianaprince: ["lasso", "sword"], barryallen: ["circles", "reflexes"], arthurcurry: ["trident", "octopus"], other: ["jet", "jet"] };
  const HOME = (i, id) => (id === "clarkkent" ? { x: 176, y: 176 } : { x: ground(i, 44, 52), y: FEET });
  function plan(army) { // the first half of the turns beats the army, the rest the boss
    const n = kit.crew().length || 1, all = n * Math.max(2, Math.ceil(4 / n)), gap = (TO - FROM - TURN) / (all - 1), first = army ? all >> 1 : 0, squads = army ? Math.min(first, 5) : 0, ends = [];
    for (let t = 0; t < first; t++) ends[Math.floor((t * squads) / first)] = FROM + t * gap + TURN * 0.5;
    const t = (start) => Math.round((start - FROM) / gap), boss = squads ? ends.at(-1) : FROM;
    return { ends, squads, boss, inArmy: (start) => t(start) < first, squad: (start) => Math.floor((t(start) * squads) / first),
      alive: (s, j) => s < ends[j], power: (s) => (squads ? (0.4 * ends.filter((e) => s < e).length) / squads : 0) + (squads ? 0.6 : 1) * (1 - clamp((s - boss) / (TO - boss))),
      hurt: (s) => { let most = 0; for (let q = first; q < all; q++) { const k = ((s - FROM - q * gap) / TURN - 0.42) / 0.22; if (k > 0 && k < 1) most = Math.max(most, Math.sin(k * Math.PI)); } return most; } };
  }
  const fight = (s, set, acts = {}) => stage(s, { from: FROM, to: TO, end: END, middle: 178, home: HOME, ...set, acts: { ...ACTS, ...acts } });
  // what a power needs to know about a villain of this size on the street
  const target = (x, size = 0.9, more = {}) => { const y = FEET - 66 * size; return { x, y, top: 62, drone: true, eye: { x: x - 8 * size, y: FEET - 96 * size }, grip: { x, y: FEET - 56 * size, rx: 17 * size, ry: 6 }, hold: [{ x: x + 14 * size, y: y + 6 }, { x: x - 13 * size, y: y + 24 }, { x: x + 16 * size, y: y - 14 }], ...more }; };
  const every = (s, gap, long, shift = 0) => { const k = ((s - FROM - shift) % gap) / long; return s > FROM + shift && s < TO - 0.6 && k < 1 ? k : 0; }; // the villain's own attack, again and again
  const shot = (s, n) => 60 + noise(Math.floor(s / 2.9) * 7 + n) * 190; // where it lands

  // ---- DARKSEID and his army
  const DARK = { skin: "#a3a6b1", torso: "#31456f", arm: "#a3a6b1", fore: "#273759", glove: "#8d909c", legs: "#273759", boot: "#3d5587", belt: "#c9a24a", neck: "#8d909c" };
  function darkseid(x, y, size, pose, { turn = 0, eyes = 1, hurt = 0, back = false } = {}) {
    figure(x, y, size, { c: DARK, bulk: 1.55, pose, turn: turn + hurt * 0.06, step: 9, back,
      head: () => {
        form("#a3a6b1", poly([-9, -7], [10, -7], [11, 3], [7, 12], [-3, 12], [-9, 6]));
        form("#2b3d66", () => { pen.moveTo(-12, 9); pen.lineTo(-12, -4); pen.quadraticCurveTo(-11, -16, 1, -16); pen.quadraticCurveTo(12, -16, 12.5, -5); pen.lineTo(5, -4.5); pen.lineTo(-2, -5); pen.lineTo(-4, 9); }); line("#5671ab", 2, [-9, -5], [-7, -11], [1, -13.5]);
        for (const [a, b] of [[[1, 4], [4, 7]], [[9, 5], [7, 8]], [[0, 8], [2, 11]]]) line("#6e7180", 1, a, b); line("#4a4c58", 1.8, [3, 7.5], [9, 7]);
        glow("#ff2a1a", 5, -1, 12, eyes); for (const e of [2.6, 8.4]) { dot("#ff3a22", e, -1, 2.3); dot("#ffe0b0", e, -1, 1); }
      },
      chest: () => {
        shape("#3e5689", poly([-20, -79], [-4, -80], [-3, -60], [-15, -58])); shape("#3e5689", poly([20, -79], [4, -80], [3, -60], [15, -58])); for (const side of [-1, 1]) { line("#22304f", 1.4, [side * 3, -56], [side * 12, -54]); line("#22304f", 1.4, [side * 3, -50], [side * 11, -49]); form("#5671ab", () => pen.ellipse(side * 22, -79, 8, 6, side * 0.4, 0, 7)); }
        glow("#ff3a1e", 0, -69, 13, 0.55); pen.strokeStyle = "#ff6a3a"; pen.lineWidth = 2.4; pen.beginPath(); pen.arc(0, -70, 5, 2.2, 0.94); pen.stroke(); line("#ff6a3a", 2.4, [-6.5, -65.5], [-3, -65.7]); line("#ff6a3a", 2.4, [3, -65.7], [6.5, -65.5]);
      },
      skirt: () => { form("#31456f", poly([-14, -44], [14, -44], [17, -27], [6, -30], [0, -25], [-6, -30], [-17, -27])); } });
  }
  function omega(from, to, k, seed = 0) { // the beams turn corners
    if (k <= 0 || k >= 1) return;
    const points = [[from.x, from.y]], n = 5, go = clamp(k * 1.7), fade = 1 - soft(k, 0.78, 1); for (let i = 1; i < n; i++) { const x = mix(from.x, to.x, i / n), y = mix(from.y, to.y, i / n) + (i % 2 ? -1 : 1) * (26 + noise(seed + i) * 26); points.push([x, points.at(-1)[1]], [x, Math.min(FEET - 8, y)]); } points.push([to.x, points.at(-1)[1]], [to.x, to.y]);
    const long = points.slice(1).map(([x, y], i) => Math.hypot(x - points[i][0], y - points[i][1])); let left = go * long.reduce((a, b) => a + b, 0);
    for (const d of [0, 4]) { let rest = left; for (let i = 0; i < long.length && rest > 0; i++) { const q = Math.min(1, rest / (long[i] || 1)), [x1, y1] = points[i], [x2, y2] = points[i + 1]; beam("#ff2e1a", x1 + d, y1 + d, mix(x1, x2, q) + d, mix(y1, y2, q) + d, 2.6, fade); rest -= long[i]; } }
    if (go >= 1) boom(to.x, to.y, (k - 0.58) / 0.42);
  }
  function tube(x, y, r, k) { // a boom tube: a door of light from Apokolips
    if (k < 0.02) return; r *= k;
    glow("rgba(150,215,255,.95)", x, y, r * 1.9, k); for (let i = 0; i < 6; i++) { const u = 1 - i / 6; shape(["#1a3f8f", "#2f74d0", "#5fb4f5", "#a8e2ff", "#e6f8ff", "#fff"][i], () => pen.ellipse(x, y, r * u * 0.62, r * u, 0, 0, 7)); }
    for (let i = 0; i < 5; i++) { pen.strokeStyle = "rgba(255,255,255,.75)"; pen.lineWidth = 2; const a = now() * (4 + i) + i * 2; pen.beginPath(); pen.ellipse(x, y, r * (0.2 + i * 0.1), r * (0.36 + i * 0.15), 0, a, a + 1.9); pen.stroke(); }
    for (let i = 0; i < 4; i++) { const a = i * 1.571 + Math.floor(now() * 7), px = x + Math.cos(a) * r * 0.62, py = y + Math.sin(a) * r; bolt([[px, py], [px + Math.cos(a) * 14, py + Math.sin(a) * 14], [px + Math.cos(a + 0.4) * 30, py + Math.sin(a + 0.4) * 30]], i * 9, "#9fdcff", 1.8); }
  }
  const demon = (x, y, n, size = 1) => at(x, y + Math.sin(now() * 5 + n * 2) * 4, Math.sin(now() * 3 + n) * 0.12 - 0.12, size, () => { // a parademon
    const flap = Math.sin(now() * 34 + n); pen.lineCap = pen.lineJoin = "round";
    for (const side of [-1, 1]) { pen.globalAlpha = 0.62; form("#d9c27a", () => pen.ellipse(9 + side * 3, -19 - flap * 4 * side, 17, 5.5, -0.75 - side * 0.34 + flap * 0.3, 0, 7), "rgba(255,240,180,.8)"); pen.globalAlpha = 1; }
    limb("#47552f", 5, [2, 3], [7, 11], [13, 15]); limb("#47552f", 5, [-1, 4], [2, 13], [8, 18]); form("#5f7038", () => pen.ellipse(0, -3, 8, 10, 0.25, 0, 7)); line("#c9a24a", 2.2, [-5, 3], [6, 4]); dot("#e05a2c", -1, -5, 2.3);
    limb("#7b7f6a", 4, [-3, -7], [-11, -3], [-17, -5]); rect("#2c2f3a", -29, -8, 16, 4.6, 1.5); dot("#ff5a36", -29, -5.7, 1.8);
    form("#8b8d72", () => pen.ellipse(-4, -16, 6.6, 7, 0, 0, 7)); shape("#3b4726", () => { pen.arc(-4, -17, 7.3, Math.PI, 0); pen.lineTo(3, -14); pen.lineTo(-4, -18); }); for (const e of [-8, -3.4]) dot("#ff3a22", e, -15.6, 2); line("#f0ead0", 1.5, [-9, -11], [-7.4, -9.4], [-6, -11], [-4.4, -9.4], [-3, -11]);
  });
  function darkseidScene(s) {
    const p = plan(true), X = 484, dark = soft(s, 0, 1.6) * (1 - soft(s, 17, 19)), leave = soft(s, 16.2, 17.8), hurt = p.hurt(s), T = target(X, 1.5, { ray: "#ff2e1a", top: 66 });
    const place = (j, at2 = s) => ({ x: 318 + ((j * 97) % 210) + Math.sin(at2 * 0.9 + j) * 10, y: 104 + ((j * 53) % 84) + Math.cos(at2 * 1.1 + j * 2) * 6 }), open = soft(s, 0.1, 0.9) * (1 - soft(s, 17.6, 18.4));
    city(); veil("rgba(150,24,10,.5)", dark); for (let i = 0; i < 5; i++) flame(20 + i * 140, GROUND + 2, dark * (0.8 + noise(i) * 0.6), i); harbour();
    tube(574, 196, 126, open);
    const bossPose = blend(blend(POSE.behind, POSE.hips, soft(s, p.boss, p.boss + 0.6)), POSE.aim, Math.max(hurt * 0.6, during(every(s, 2.9, 1.7), 0, 0.9) * (s > p.boss ? 1 : 0)));
    pen.globalAlpha = 1 - soft(leave, 0.72, 1); darkseid(mix(mix(574, X, soft(s, 0.7, 2.1)), 574, leave) + hurt * 7, FEET - 3 - leave * 60, 1.5 * mix(0.55, 1, soft(s, 0.7, 2.1)) * (1 - leave * 0.55), bossPose, { eyes: 0.7 + Math.sin(now() * 5) * 0.3, hurt, back: s < p.boss }); pen.globalAlpha = 1;
    for (let j = 0; j < p.squads; j++) for (let q = 0; q < (p.squads < 4 ? 5 : 3); q++) {
      const c = place(j), out = soft(s, 1 + j * 0.16 + q * 0.12, 2.4 + j * 0.16 + q * 0.12), dive = every(s, 4.1, 1.5, j * 0.7 + q * 0.3), gone = (s - p.ends[j] - q * 0.09) / 0.8, ring = (q / 3) * 6.28 + j, x = mix(574, c.x + Math.cos(ring) * 34, out) - Math.sin(dive * Math.PI) * 130, y = mix(196, c.y + Math.sin(ring) * 24, out) + Math.sin(dive * Math.PI) * 84;
      if (gone < 0 && out > 0.02) demon(x, y, j * 5 + q, 0.5 + out * 0.55); else boom(x, y, gone * 0.9);
      if (gone < 0 && dive > 0.4 && dive < 0.62) beam("#ffb545", x - 30, y - 5, x - 54, y + 8, 2.4);
    }
    plate(s, "DARKSEID", "Lord of Apokolips, with his demon army", "#ff5a3a"); if (s > 1.4 && s < 3) words("KNEEL!", 520, 118, soft(s, 1.5, 1.9) * (1 - soft(s, 2.6, 3)), "#ff6a4a", -0.08);
    const k = every(s, 2.9, 1.7); if (k) omega({ x: T.eye.x - 6, y: T.eye.y }, { x: shot(s, 1), y: FEET - 4 }, k, Math.floor(s / 2.9));
    fight(s, { enemy: (start) => { if (!p.inArmy(start)) return T; const c = place(p.squad(start)); return { ...c, top: 60, drone: true, eye: { x: c.x - 16, y: c.y }, ray: "#ffb545", edge: 260, hold: [{ x: c.x, y: c.y }] }; }, act: (start) => (p.inArmy(start) ? 0 : 1) },
      { clarkkent: ["heat", "strong"], brucewayne: ["gadgets", "scan"], dianaprince: ["sword", "bracelets"], barryallen: ["reflexes", "rewind"], arthurcurry: ["trident", "octopus"] });
    return p.power(s);
  }

  // ---- STEPPENWOLF: silver spikes, a glowing axe and three Mother Boxes
  function steppenwolf(x, y, size, pose, { turn = 0, hurt = 0, on = 1, swing = 0 } = {}) {
    const spikes = (points, long) => points.forEach(([px, py, a], i) => { const w = Math.sin(now() * 6 + i * 1.7) * 0.12, l = long * (1 + Math.sin(now() * 4 + i) * 0.12); shape(i % 2 ? "#e4ebf6" : "#9fadc4", poly([px + Math.cos(a + 1.57) * 3, py + Math.sin(a + 1.57) * 3], [px + Math.cos(a + w) * l, py + Math.sin(a + w) * l], [px - Math.cos(a + 1.57) * 3, py - Math.sin(a + 1.57) * 3])); });
    figure(x, y, size, { c: { skin: "#a79c97", torso: "#77869f", arm: "#8b9ab4", fore: "#a9b7cf", glove: "#5f6d86", legs: "#5f6d86", boot: "#8b9ab4", belt: "#3b465c", neck: "#77869f" }, bulk: 1.45, pose, turn: turn + hurt * 0.07, step: 9,
      behind: () => spikes([[-20, -82, -2.2], [-12, -86, -1.9], [-22, -72, -2.8], [-22, -60, 3], [20, -82, -0.9]], 17),
      chest: () => { for (let r = 0; r < 4; r++) for (let c = -2; c < 3; c++) shape((r + c) % 2 ? "#c3cfe2" : "#93a2bc", poly([c * 7.4 - 4, -78 + r * 9], [c * 7.4 + 4, -78 + r * 9], [c * 6.6, -66 + r * 9])); spikes([[-21, -80, -2.5], [21, -80, -0.6], [-24, -76, 3], [24, -76, 0.1]], 15); },
      head: () => { form("#a79c97", poly([-8, -8], [8, -8], [10, 2], [6, 12], [-3, 12], [-8, 5])); form("#93a2bc", () => { pen.moveTo(-11, 8); pen.quadraticCurveTo(-13, -14, 0, -15); pen.quadraticCurveTo(9, -15, 10, -6); pen.lineTo(1, -6); pen.lineTo(-4, 9); }); for (const [a, b, d] of [[-9, -11, -1], [6, -14, 1]]) form("#e4ebf6", () => { pen.moveTo(a - 3, b + 3); pen.quadraticCurveTo(a + d * 9, b - 8, a + d * 4, b - 22); pen.quadraticCurveTo(a + d * 16, b - 6, a + 4, b + 2); }); glow("#7fd8ff", 5, -1, 9, 0.8); for (const e of [2.6, 7.6]) dot("#bff0ff", e, -1, 1.9); line("#5c504e", 1.6, [3, 7], [8, 6.5]); },
      front: (hx, hy) => at(hx, hy, 0.35 + swing, 1, () => { limb("#5f6d86", 4, [0, 34], [0, -38]); glow("#ff9a3a", 4, -34, 30, on); form("#dfe7f3", () => { pen.moveTo(-2, -46); pen.quadraticCurveTo(24, -52, 27, -28); pen.quadraticCurveTo(14, -26, -2, -22); }); form("#dfe7f3", poly([0, -42], [-15, -34], [0, -28])); line("#ffb35a", 2.6, [25, -47], [27, -29], [14, -26]); }) });
  }
  function steppenwolfScene(s) {
    const X = 448, p = plan(false), power = p.power(s), hurt = p.hurt(s), down = soft(s, 15.8, 17), on = 1 - soft(s, 15.9, 17.4), T = target(X, 1.35, { ray: "#ff9a3a", top: 66 }), k = every(s, 3.1, 1.6), blow = during(k, 0.25, 0.75);
    sky("#1a0a14", "#5c1a1a", "#c24a24"); for (let i = 0; i < 9; i++) rect("#1a1018", i * 78 - 20, GROUND - 60 - noise(i) * 90, 50, 200); for (const x of [30, 250]) { form("#2b2028", () => { pen.moveTo(x - 4, GROUND); pen.quadraticCurveTo(x + 20, GROUND - 70, x + 12, GROUND - 150); pen.lineTo(x + 58, GROUND - 150); pen.quadraticCurveTo(x + 50, GROUND - 70, x + 74, GROUND); }, "rgba(255,150,90,.25)"); smoke(x + 35, GROUND - 150, 0.9, x); }
    rect("#2a1c22", 0, GROUND, W, 60); for (let i = 0; i < 8; i++) { const x = i * 92 + 20; pen.globalAlpha = 0.35 + on * 0.5; form("#7a1f2c", () => { pen.moveTo(x, GROUND + 8); pen.quadraticCurveTo(x + 14, GROUND - 24 - noise(i) * 26, x + 34, GROUND - 6); pen.quadraticCurveTo(x + 24, GROUND + 4, x + 40, GROUND + 10); }, "rgba(255,90,60,.5)"); pen.globalAlpha = 1; } harbour();
    pen.globalAlpha = on * 0.85; const wide = 26 + Math.sin(now() * 9) * 4, g = pen.createLinearGradient(566 - wide, 0, 566 + wide, 0); g.addColorStop(0, "rgba(255,120,60,0)"); g.addColorStop(0.5, "#fff2d0"); g.addColorStop(1, "rgba(255,120,60,0)"); pen.fillStyle = g; pen.fillRect(566 - wide, 0, wide * 2, GROUND - 10); pen.globalAlpha = 1; form("#3a2a34", poly([520, FEET], [532, GROUND - 22], [600, GROUND - 22], [612, FEET]), "rgba(255,150,90,.4)");
    [0, 1, 2].forEach((i) => { const a = now() * 1.4 + i * 2.1, apart = soft(s, 16.2, 17.6), x = 566 + Math.cos(a) * 27 * (1 + apart), y = mix(GROUND - 66 - i * 24, GROUND - 32, apart) + Math.sin(a) * 4; glow("#ffb35a", x, y, 32, on); at(x, y, Math.sin(a) * 0.3 * on, 1, () => { form("#b9a27c", () => pen.roundRect(-11, -11, 22, 22, 3)); line(on > 0.3 ? "#fff2c0" : "#5c503c", 1.8, [-11, 0], [11, 0]); line(on > 0.3 ? "#fff2c0" : "#5c503c", 1.8, [0, -11], [0, 11]); dot(on > 0.3 ? "#fff" : "#5c503c", 0, 0, 3.4); }); });
    steppenwolf(X + hurt * 7 + (1 - soft(s, 0.3, 1.2)) * 160, FEET, 1.35, blend(blend(POSE.idle, POSE.raise, during(k, 0.02, 0.4)), POSE.aim, blow), { turn: down * 1.45, hurt, on, swing: blow * 1.1 });
    if (blow > 0.05) { const x = mix(X - 60, 110, soft(k, 0.4, 0.95)); pen.globalAlpha = 1 - soft(k, 0.8, 1); for (let i = 0; i < 4; i++) flame(x + i * 15, FEET + 2, 1.2 - i * 0.2, i); pen.globalAlpha = 1; if (k > 0.35 && k < 0.6) words("KRASH!", X - 90, 250, Math.sin(((k - 0.35) / 0.25) * Math.PI) * 0.8, "#ffb35a"); }
    dizzy(X + 116, FEET - 32, down); plate(s, "STEPPENWOLF", "He wants the three Mother Boxes", "#c9d8f0"); if (s > 1.4 && s < 3) words("DARKSEID!", 450, 116, soft(s, 1.5, 1.9) * (1 - soft(s, 2.6, 3)) * 0.95, "#ffb35a", -0.06);
    fight(s, { enemy: () => T }, { clarkkent: ["steel", "freeze"], brucewayne: ["gadgets", "scan"], dianaprince: ["sword", "lasso"], barryallen: ["rewind", "circles"], arthurcurry: ["trident", "octopus"] });
    return power;
  }

  // ---- DEATHSTROKE on a roof in the rain
  function deathstroke(x, y, size, pose, { turn = 0, hurt = 0, gun = 1, tied = 0, sword = 0 } = {}) {
    figure(x, y, size, { c: { skin: "#26282f", torso: "#3f4b78", arm: "#55629a", fore: "#f08a24", glove: "#2d3450", legs: "#3f4b78", boot: "#f08a24", belt: "#f0a544", neck: "#23283a" }, bulk: 1.12, pose, turn: turn + hurt * 0.1, step: 9,
      behind: () => { blade(-14, -86, -0.5, 34, "#d6deec", "#8b6a2a"); blade(-9, -86, -0.2, 32, "#d6deec", "#8b6a2a"); const w = Math.sin(now() * 5) * 4; line("#f08a24", 3.4, [-8, -98], [-20, -94 + w], [-30, -98 - w]); line("#d9731a", 2.6, [-8, -97], [-18, -89 - w], [-27, -86 + w]); },
      chest: () => { shape("#f08a24", poly([-15, -79], [-4, -81], [-8, -62], [-14, -64])); shape("#f08a24", poly([15, -79], [4, -81], [8, -62], [14, -64])); for (let i = 0; i < 4; i++) line("#8791ad", 1.1, [-7, -72 + i * 6], [7, -72 + i * 6]); line("#8b6a2a", 3, [-13, -76], [10, -48]); for (let i = 0; i < 4; i++) rect("#d9b35a", -9 + i * 5, -73 + i * 6, 3, 5, 1); for (const side of [-1, 1]) form("#4a557c", () => pen.ellipse(side * 15, -78, 6.5, 5, side * 0.4, 0, 7)); ropes(tied)(); },
      head: () => { form("#17181d", () => pen.ellipse(0, -1, 9.6, 11.5, 0, 0, 7)); pen.save(); pen.beginPath(); pen.ellipse(0, -1, 9.6, 11.5, 0, 0, 7); pen.clip(); rect("#f08a24", 1.5, -14, 12, 28); pen.restore(); dot("#fff", 6, -2, 2.2); line("#a85408", 1.4, [3, -5.4], [9, -4]); line("#3b3e48", 1.6, [-6, -3], [-2, -2]); line("rgba(0,0,0,.35)", 1, [2, 5], [8, 5]); },
      front: (hx, hy) => { if (gun > 0.5) { rect("#3b4150", hx - 3, hy - 6, 21, 5.5, 1.5); rect("#23262f", hx - 1, hy - 2, 5, 8, 1.5); } else if (tied < 0.5) blade(hx, hy, 0.9 + sword, 52); } });
  }
  function deathstrokeScene(s) {
    const X = 458, p = plan(false), hurt = p.hurt(s), down = soft(s, 15.8, 17), T = target(X, 0.98, { ray: "#ffd27a" }), k = every(s, 2.7, 1.5), gun = Math.floor((s - FROM) / 2.7) % 2 === 0 ? 1 : 0;
    sky("#070b1c", "#141d40", "#2c3768"); dot("#dfe6f5", 520, 92, 34); dot("#c3cde4", 509, 84, 6); dot("#c3cde4", 531, 102, 4);
    for (let i = 0; i < 15; i++) { const x = i * 46 - 14, h = 40 + noise(i * 3) * 96; rect("#10183a", x, 272 - h, 38, 200); for (let r = 0; r < h / 15; r++) for (let c = 0; c < 3; c++) if (noise(i * 31 + r * 7 + c) > 0.62) rect("#ffd98a", x + 6 + c * 10, 280 - h + r * 15, 5, 7); }
    form("#39324a", poly([560, FEET - 20], [560, 232], [632, 232], [632, FEET - 20]), "rgba(200,220,255,.25)"); form("#4a4160", poly([554, 232], [596, 204], [638, 232]), "rgba(200,220,255,.25)"); for (const x of [568, 622]) line("#241f33", 5, [x, FEET - 20], [x, FEET]);
    rect("#2b3149", 0, GROUND - 4, W, 60); rect("#4a5272", 0, GROUND - 10, W, 8); for (let i = 0; i < 12; i++) rect("#232840", i * 56 + 4, GROUND + 12, 46, 12, 2); harbour(); rect("#39415f", 0, FEET + 6, W, 5);
    deathstroke(X + hurt * 9 + (1 - soft(s, 0.4, 1)) * 30, FEET - (1 - soft(s, 0.4, 1.2)) * 190, 0.98, blend(gun ? POSE.idle : POSE.guard, gun ? POSE.aim : POSE.raise, during(k, 0, 0.95)), { turn: down * 1.45, hurt, gun, tied: down, sword: -during(k, 0.3, 0.9) * 2.2 });
    if (k && gun) for (let q = 0; q < 4; q++) { const u = (k - 0.16 - q * 0.17) / 0.26, goal = shot(s, q); if (u > 0 && u < 1) { const x = mix(X - 54, goal, u), y = mix(247, FEET - 6, u); beam("#ffd27a", x, y, x + 12, y - 2, 2); } if (u > 0 && u < 0.3) glow("#ffd27a", X - 56, 246, 24); if (u >= 1 && u < 1.5) sparks(goal, FEET - 2, "#ffd27a", 0.8); }
    if (k && !gun && k > 0.3) { const u = (k - 0.3) / 0.7, x = mix(X - 40, 130, u); pen.globalAlpha = 1 - u; pen.lineCap = "round"; pen.strokeStyle = "#dff0ff"; pen.lineWidth = 6; pen.beginPath(); pen.arc(x + 40, 274, 46, 2.2, 4.1); pen.stroke(); pen.globalAlpha = 1; }
    dizzy(X + 92, FEET - 28, down); pen.lineCap = "round"; for (let i = 0; i < 60; i++) { const u = (now() * 1.5 + noise(i)) % 1, x = noise(i + 70) * (W + 80) - u * 50; line("rgba(190,215,255,.3)", 1.2, [x, 36 + u * 320], [x - 4, 50 + u * 320]); }
    plate(s, "DEATHSTROKE", "The best fighter for money", "#ff9a3a");
    fight(s, { enemy: () => T }, { clarkkent: ["steel", "heat"], brucewayne: ["duel", "gadgets"], dianaprince: ["bracelets", "sword"], barryallen: ["reflexes", "circles"], arthurcurry: ["trident", "trident"] });
    return p.power(s);
  }

  // ---- RA'S AL GHUL, his ninjas and the green pool
  function ras(x, y, size, pose, { turn = 0, hurt = 0, tied = 0, sword = 0 } = {}) {
    figure(x, y, size, { c: { skin: "#dcae86", torso: "#26352f", arm: "#26352f", fore: "#c9a24a", glove: "#dcae86", legs: "#1f2a27", boot: "#3b2e22", belt: "#e0b64e" }, pose, turn: turn + hurt * 0.1, step: 8, behind: cape("#1f7a4a", "#0f4a2c", 1.15),
      skirt: () => form("#26352f", poly([-9, -44], [9, -44], [13, -18], [4, -21], [-13, -16])), chest: () => { line("#e0b64e", 2, [-8, -80], [0, -58], [8, -80]); shape("#dcae86", poly([-4, -82], [4, -82], [0, -71])); for (const side of [-1, 1]) form("#1f7a4a", poly([side * 6, -84], [side * 20, -80], [side * 18, -70], [side * 9, -74]), "#e0b64e"); dot("#7dff9a", 0, -82, 2.6); ropes(tied)(); },
      head: () => { form("#1f7a4a", poly([-10, 12], [-12, -3], [-6, 6], [-3, 12]), "#e0b64e"); form("#dcae86", () => pen.ellipse(1, 0, 8.6, 10.6, 0, 0, 7)); shape("#20242a", () => { pen.moveTo(-9, 3); pen.quadraticCurveTo(-12, -14, 1, -13.5); pen.quadraticCurveTo(10, -13, 9, -5); pen.quadraticCurveTo(3, -10, -3, -7); pen.lineTo(-5, 3); }); line("#d9dde4", 2.6, [-7, -6], [-6.4, 2]); line("#20242a", 1.9, [2, -4], [5.4, -3]); line("#20242a", 1.9, [7, -3.4], [9.4, -4]); dot("#2f9a5a", 4.2, -0.8, 1.4); dot("#2f9a5a", 8, -0.8, 1.2); line("#20242a", 1.8, [3, 5], [8.6, 4.6]); shape("#20242a", poly([3.4, 7], [8, 6.6], [6.4, 15])); },
      front: (hx, hy) => { if (tied < 0.5) blade(hx, hy, 0.75 + sword, 54); } });
  }
  const ninja = (x, y, n, pose = {}) => at(x, y, pose.turn || 0, -1, () => { pen.lineCap = pen.lineJoin = "round"; const go = Math.sin(now() * 14 + n) * (pose.run || 0); limb("#1b2030", 6, [-2, -20], [-5 - go * 7, -2]); limb("#1b2030", 6, [2, -20], [5 + go * 7, -2]); limb("#232a3d", 11, [0, -37], [0, -23]); line("#2fa866", 3.4, [-6, -22], [6, -22]); line("#2fa866", 2.4, [-5, -22], [-12, -14 + Math.sin(now() * 6 + n) * 2]); limb("#232a3d", 5, [4, -38], [12, -36], [18, -42]); blade(19, -42, 0.55 + Math.sin(now() * 5 + n) * 0.25, 29, "#dfe8f5", "#8b6a2a"); dot(RIM, 0, -49, 8.2); dot("#1b2030", 0, -49, 7.3); rect("#e3ad82", 0, -52, 7, 4, 1.5); dot("#101218", 4, -50, 1.2); line("#2fa866", 2, [-6, -52], [-14, -50 + Math.sin(now() * 7 + n) * 2]); });
  function rasScene(s) {
    const p = plan(true), X = 490, hurt = p.hurt(s), down = soft(s, 15.8, 17), T = target(X, 0.98, { ray: "#7dff9a" }), k = s > p.boss ? every(s, 2.8, 1.5) : 0, near = soft(s, p.boss, p.boss + 0.8);
    sky("#0b1a2c", "#1d3a4e", "#4e7a7a"); dot("#eaf3ee", 120, 88, 22); for (const [x, y, w, c] of [[120, 120, 230, "#27445a"], [360, 92, 260, "#21394d"], [560, 130, 220, "#27445a"]]) { shape(c, poly([x - w, GROUND], [x, y], [x + w, GROUND])); shape("#dcebf2", poly([x - w * 0.16, y + 30], [x, y], [x + w * 0.16, y + 30], [x + w * 0.06, y + 23], [x, y + 36], [x - w * 0.07, y + 24])); }
    form("#33283a", poly([330, GROUND], [330, 150], [640, 150], [640, GROUND]), "rgba(200,220,255,.2)"); form("#4a2f38", () => { pen.moveTo(306, 156); pen.quadraticCurveTo(350, 140, 372, 106); pen.lineTo(640, 106); pen.lineTo(640, 156); }, "#c9a24a"); for (const x of [352, 424, 560, 626]) { form("#6b3a3a", () => pen.rect(x - 8, 156, 16, GROUND - 156), "rgba(255,210,130,.35)"); rect("#c9a24a", x - 11, 156, 22, 7); rect("#c9a24a", x - 11, GROUND - 8, 22, 8); } for (const x of [388, 592]) { line("#8b6a2a", 2, [x, 156], [x, 176]); glow("#ffcf70", x, 186, 34, 0.8); form("#ff9a4a", () => pen.ellipse(x, 186, 8, 10, 0, 0, 7), "#c9a24a"); }
    rect("#3b4652", 0, GROUND, W, 60); for (let i = 0; i < 12; i++) line("#2c3540", 2, [i * 60 - 20, FEET + 12], [i * 60 + 6, GROUND]); glow("#5dff9a", 560, GROUND - 4, 110, 0.75 + Math.sin(now() * 2) * 0.15); form("#26313a", () => pen.ellipse(566, GROUND + 4, 62, 12, 0, 0, 7), "#6b7a88"); shape("#3fe07f", () => pen.ellipse(566, GROUND + 3, 53, 8.5, 0, 0, 7)); for (let i = 0; i < 8; i++) { const u = (now() * 0.6 + i / 8) % 1; pen.globalAlpha = 1 - u; dot("#b6ffd0", 524 + noise(i) * 84, GROUND + 2 - u * 46, 2 + (i % 3)); } pen.globalAlpha = 1; harbour();
    ras(mix(566, X, near) + hurt * 8, mix(GROUND + 2, FEET, near), 0.98, blend(near > 0.5 ? POSE.guard : POSE.hips, POSE.raise, during(k, 0, 0.9)), { turn: down * 1.45, hurt, tied: down, sword: near < 0.5 ? 1.9 : -during(k, 0.3, 0.9) * 2 });
    const place = (j) => ({ x: 318 + j * 38, y: FEET - 30 });
    for (let j = 0; j < p.squads; j++) for (let q = 0; q < (p.squads < 4 ? 3 : 2); q++) { const c = place(j), x0 = c.x + q * 19 - 8, inn = soft(s, 0.5 + j * 0.2 + q * 0.1, 1.5 + j * 0.2 + q * 0.1), run = every(s, 3.4, 1.3, j * 0.6 + q * 0.4), gone = (s - p.ends[j] - q * 0.08) / 0.9; if (gone > 1.6) continue; const fall = clamp(gone), jump = Math.sin(run * Math.PI); pen.globalAlpha = 1 - soft(gone, 1, 1.6); ninja(x0 - jump * 74 + fall * 46, FEET - (1 - inn) * 210 - Math.abs(Math.sin(run * 6.28)) * 26 - Math.sin(fall * Math.PI) * 54, j * 3 + q, { run: run > 0 ? 1 : 0, turn: fall * 1.5 }); pen.globalAlpha = 1; if (gone > 0 && gone < 0.5 && !q) words("WHAM!", c.x, c.y - 26, Math.sin(gone * 6.28) * 0.7); }
    if (k > 0.3) { const u = (k - 0.3) / 0.7, x = mix(X - 40, 130, u); pen.globalAlpha = 1 - u; pen.lineCap = "round"; for (const [c, w] of [["rgba(90,255,150,.4)", 15], ["#d8ffe6", 5]]) { pen.strokeStyle = c; pen.lineWidth = w; pen.beginPath(); pen.arc(x + 40, 276, 46, 2.2, 4.1); pen.stroke(); } pen.globalAlpha = 1; }
    dizzy(X + 92, FEET - 28, down); plate(s, "RA'S AL GHUL", "Head of the League of Assassins", "#7dff9a");
    fight(s, { enemy: (start) => (p.inArmy(start) ? { ...target(place(p.squad(start)).x, 0.5), eye: { x: place(p.squad(start)).x, y: FEET - 50 } } : T), act: (start) => (p.inArmy(start) ? 0 : 1) }, { clarkkent: ["freeze", "heat"], brucewayne: ["gadgets", "duel"], dianaprince: ["lasso", "sword"], barryallen: ["circles", "reflexes"], arthurcurry: ["trident", "octopus"] });
    return p.power(s);
  }

  // ---- BRAINIAC: a skull ship that takes the city away in a bottle
  function brainiac(x, y, size, pose, { turn = 0, hurt = 0, on = 1 } = {}) {
    figure(x, y, size, { c: { skin: "#7fce7a", torso: "#43306e", arm: "#43306e", fore: "#8f7cc0", glove: "#7fce7a", legs: "#33245a", boot: "#8f7cc0", belt: "#ff8ae0", neck: "#5a9e57" }, bulk: 1.18, pose, turn: turn + hurt * 0.08, step: 8,
      behind: () => { for (let i = 0; i < 4; i++) { const a = -2.3 - i * 0.28, w = Math.sin(now() * 2.2 + i * 1.3) * 9; pen.lineCap = "round"; const points = Array.from({ length: 9 }, (_, j) => { const u = j / 8; return [-6 + Math.cos(a) * u * 46 + Math.sin(u * 4) * w, -70 + Math.sin(a) * u * 50 - Math.sin(u * 3.1) * 8]; }); limb("#5d6a86", 4.4, ...points); dot(on > 0.3 ? "#ff8ae0" : "#4a5270", ...points[8], 3.4); } },
      chest: () => { shape("#5a4490", poly([-16, -79], [16, -79], [8, -60], [-8, -60])); glow("#ff8ae0", 0, -70, 14, on * 0.9); for (const [a, b] of [[0, -75], [-5, -67], [5, -67]]) { line("#ff8ae0", 1.6, [0, -70], [a, b]); dot(on > 0.3 ? "#ffd6f6" : "#6b5a7c", a, b, 2.7); } for (const side of [-1, 1]) form("#8f7cc0", () => pen.ellipse(side * 17, -78, 7.5, 5.6, side * 0.4, 0, 7)); for (let i = 0; i < 3; i++) line("#2b1e4c", 1.4, [-8, -56 + i * 4.6], [8, -56 + i * 4.6]); },
      head: () => { form("#7fce7a", () => { pen.moveTo(-10, -4); pen.quadraticCurveTo(-10, -16, 0, -16); pen.quadraticCurveTo(11, -16, 10.5, -3); pen.lineTo(9, 5); pen.quadraticCurveTo(5, 12, 0, 11); pen.quadraticCurveTo(-7, 9, -10, -4); }); line("#5a9e57", 1.3, [-7, -1], [-5, 6], [0, 9]); line("#ff8ae0", 1.3, [1, -11], [5, -8], [8.6, -11], [1, -11]); for (const [a, b] of [[1, -11], [8.6, -11], [5, -7.6]]) dot("#ffd6f6", a, b, 1.9); glow("#ff5ad0", 5, -1.6, 9, on * 0.8); for (const e of [2.6, 7.8]) dot(on > 0.3 ? "#ff5ad0" : "#35583a", e, -1.6, 1.9); line("#35583a", 1.7, [2.6, -4.6], [5, -3.4]); line("#35583a", 1.7, [6.4, -3.4], [9.4, -4.6]); line("#35583a", 1.5, [2.6, 6], [7.8, 5.6]); } });
  }
  function skullShip(x, y, size, on) {
    at(x, y, Math.sin(now() * 0.8) * 0.03, size, () => {
      for (let i = 0; i < 6; i++) { const x0 = -62 + i * 25, points = Array.from({ length: 11 }, (_, j) => { const u = j / 10; return [x0 * (1 + u * 0.55) + Math.sin(u * 5 + now() * 1.7 + i) * 12 * u, 34 + u * (62 + (i % 3) * 22)]; }); pen.lineCap = pen.lineJoin = "round"; limb("#58627e", 7 - (i % 2), ...points); dot(on ? "#ff8ae0" : "#4a5270", ...points[10], 4.4); }
      form("#8d9ab8", () => { pen.moveTo(-78, -4); pen.bezierCurveTo(-84, -66, 84, -66, 78, -4); pen.quadraticCurveTo(76, 20, 48, 24); pen.lineTo(42, 50); pen.lineTo(-42, 50); pen.lineTo(-48, 24); pen.quadraticCurveTo(-76, 20, -78, -4); }); shape("#b4c0d8", () => { pen.moveTo(-64, -12); pen.bezierCurveTo(-62, -56, 40, -58, 58, -28); pen.bezierCurveTo(20, -44, -40, -40, -64, -12); });
      for (const side of [-1, 1]) { shape("#1a1430", () => pen.ellipse(side * 31, -2, 20, 16, side * -0.2, 0, 7)); glow("#ff5ad0", side * 31, -2, 30, on ? 0.9 : 0); dot(on ? "#ff8ae0" : "#3a3450", side * 31, -2, 8.5); dot(on ? "#fff" : "#4a4460", side * 31, -2, 3.4); } shape("#1a1430", poly([0, 8], [-8, 22], [8, 22])); for (let i = -3; i < 4; i++) { rect("#dbe3f2", i * 12 - 4.6, 31, 9.4, 15, 2); } line("#58627e", 2, [-42, 38], [42, 38]); for (let i = -2; i < 3; i++) line("#6f7c9c", 1.6, [i * 22, -48 + Math.abs(i) * 5], [i * 26, -26 + Math.abs(i) * 3]);
    });
  }
  function brainiacScene(s) {
    const p = plan(true), X = 450, hurt = p.hurt(s), down = soft(s, 15.8, 17), take = soft(s, 1, 3) * (1 - soft(s, 16.6, 18.2)), crash = soft(s, 15.9, 17.6), T = target(X, 1.08, { ray: "#ff5ad0" }), ship = { x: 476 + Math.sin(now() * 0.7) * 6 * (1 - crash) + crash * 160, y: 122 + Math.sin(now() * 1.3) * 4 - crash * 190 };
    city(); veil("rgba(70,14,90,.34)", 1 - crash);
    pen.fillStyle = "#3a3a66"; pen.globalAlpha = take; rect("#2c2d55", 196, 232, 150, GROUND - 232); pen.globalAlpha = 1; for (let i = 0; i < 4; i++) { const h = (54 + noise(i * 9) * 58) * (1 - take * 0.94), x = 204 + i * 35; if (take < 0.96) { rect("#1d2450", x, GROUND - h, 30, h); for (let r = 0; r < h / 14 - 1; r++) for (let c = 0; c < 2; c++) rect("#ffd98a", x + 6 + c * 11, GROUND - h + 7 + r * 14, 5, 7); } if (s < 4 && take > 0.05 && take < 0.95) { pen.globalAlpha = 0.5; shape("#ff8ae0", poly([ship.x - 30, ship.y + 40], [x, GROUND], [x + 30, GROUND])); pen.globalAlpha = 1; } } harbour(); // the towers go into the bottle and come back at the end
    at(590, FEET + 4, 0, 1, () => { glow("#ff8ae0", 0, -44, 62, take * 0.7); form("#4a5270", () => pen.ellipse(0, 0, 36, 7, 0, 0, 7)); for (let i = 0; i < 5; i++) { const h = (16 + noise(i * 5) * 26) * take; rect("#3b4a86", -24 + i * 10, -4 - h, 8.5, h); for (let r = 0; r < h / 7 - 1; r++) rect("#ffe6a0", -22 + i * 10, -h + r * 7, 4, 3); } pen.globalAlpha = 0.3; shape("#c9f4ff", () => { pen.moveTo(-32, 0); pen.lineTo(-32, -48); pen.quadraticCurveTo(-32, -66, -10, -72); pen.lineTo(-10, -84); pen.lineTo(10, -84); pen.lineTo(10, -72); pen.quadraticCurveTo(32, -66, 32, -48); pen.lineTo(32, 0); }); pen.globalAlpha = 1; pen.strokeStyle = "rgba(225,248,255,.85)"; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(-32, 0); pen.lineTo(-32, -48); pen.quadraticCurveTo(-32, -66, -10, -72); pen.lineTo(-10, -84); pen.lineTo(10, -84); pen.lineTo(10, -72); pen.quadraticCurveTo(32, -66, 32, -48); pen.lineTo(32, 0); pen.stroke(); line("rgba(255,255,255,.8)", 3, [-25, -12], [-25, -46]); rect("#8f7cc0", -12, -91, 24, 9, 3); });
    skullShip(ship.x, ship.y, 0.94, crash < 0.1); smoke(ship.x - 20, ship.y, 1 - p.power(s), 0.1); smoke(ship.x + 34, ship.y - 10, soft(1 - p.power(s), 0.4, 1), 0.5);
    const place = (j) => ({ x: 322 + j * 30 + Math.sin(now() * 1.3 + j * 2) * 7, y: 190 + (j % 2) * 42 + Math.cos(now() * 1.7 + j) * 5 }); // small drones first
    for (let j = 0; j < p.squads; j++) for (let q = 0; q < 2; q++) { const c = place(j), out = soft(s, 1.2 + j * 0.2, 2.4 + j * 0.2), x = mix(ship.x, c.x + q * 22 - 11, out), y = mix(ship.y, c.y - q * 26, out), gone = (s - p.ends[j] - q * 0.1) / 0.8; if (gone < 0) at(x, y, Math.sin(now() * 2 + j) * 0.15, 0.4 + out * 0.5, () => { for (let i = -1; i < 2; i++) limb("#58627e", 3, [i * 6, 8], [i * 9 + Math.sin(now() * 5 + i + j) * 3, 22]); form("#8d9ab8", () => { pen.arc(0, 0, 13, Math.PI * 0.85, Math.PI * 2.15); pen.lineTo(6, 11); pen.lineTo(-6, 11); }); for (const e of [-5, 5]) dot("#ff5ad0", e, -1, 3.4); line("#1a1430", 1.5, [-4, 7], [4, 7]); }); else boom(x, y, gone); const fire = every(s, 3, 0.9, j * 0.5 + q * 0.9); if (gone < 0 && out === 1 && fire > 0.05) beam("#ff5ad0", x - 8, y, mix(x, shot(s, j + q), fire), mix(y, FEET - 4, fire), 1.6, 1 - fire); }
    const k = s > p.boss ? every(s, 2.8, 1.5) : 0; brainiac(X + hurt * 7, FEET - (1 - soft(s, 0.6, 1.8)) * 150 * (s < 2 ? 1 : 0), 1.08, blend(s < p.boss ? POSE.behind : POSE.hips, POSE.wide, during(k, 0, 0.95)), { turn: down * 1.45, hurt, on: 1 - down });
    if (k > 0.15) { const goal = shot(s, 2), on = during(k, 0.15, 0.9); for (const d of [-3, 3]) beam("#ff5ad0", T.eye.x, T.eye.y, mix(T.eye.x, goal + d * 3, clamp(k * 2.4 - 0.3)), mix(T.eye.y, FEET - 4, clamp(k * 2.4 - 0.3)), 2.8, on); boom(goal, FEET - 6, (k - 0.55) / 0.45); }
    dizzy(X + 104, FEET - 30, down); plate(s, "BRAINIAC", "He puts whole cities in a bottle", "#8dff9a"); if (s > 1.5 && s < 3) words("TAKEN!", 276, 188, soft(s, 1.7, 2.1) * (1 - soft(s, 2.6, 3)) * 0.85, "#ff8ae0", 0.05);
    fight(s, { enemy: (start) => { if (!p.inArmy(start)) return T; const c = place(p.squad(start)); return { x: c.x, y: c.y - 12, top: 62, drone: true, eye: { x: c.x - 8, y: c.y }, ray: "#ff5ad0", hold: [c], edge: 250 }; }, act: (start) => (p.inArmy(start) ? 0 : 1) }, { clarkkent: ["heat", "strong"], brucewayne: ["gadgets", "scan"], dianaprince: ["lasso", "bracelets"], barryallen: ["reflexes", "circles"], arthurcurry: ["trident", "octopus"] });
    return p.power(s);
  }

  // ---- THE JOKER at the funfair
  function joker(x, y, size, pose, { turn = 0, hurt = 0, tied = 0, flag = 0 } = {}) {
    figure(x, y, size, { c: { skin: "#f4f4f2", torso: "#6b2f8f", arm: "#6b2f8f", fore: "#7d3ba6", glove: "#f4f4f2", legs: "#56256f", boot: "#2b2230", belt: "#3b2450" }, slim: 0.9, pose, turn: turn + hurt * 0.1 + Math.sin(now() * 3) * 0.03, step: 7,
      skirt: () => form("#6b2f8f", poly([-9, -46], [-3, -46], [-5, -22], [-14, -20])), chest: () => { shape("#f08a24", poly([-5, -81], [6, -81], [5, -44], [-4, -44])); shape("#4fbf5a", poly([-2, -82], [4, -82], [1, -72])); for (let i = 0; i < 3; i++) dot("#ffd65c", 1, -66 + i * 7, 1.3); shape("#56256f", poly([-10, -82], [-4, -82], [-3, -60])); shape("#56256f", poly([10, -82], [5, -82], [4, -60])); dot("#7dff6a", 9, -72, 3.2); dot("#ffd65c", 9, -72, 1.3); ropes(tied)(); },
      head: () => { form("#f4f4f2", () => { pen.moveTo(-8, -6); pen.quadraticCurveTo(0, -14, 8, -6); pen.lineTo(9, 3); pen.lineTo(4, 13); pen.lineTo(0, 12); pen.lineTo(-7, 4); }); form("#3fae4a", () => { pen.moveTo(-9, 2); pen.quadraticCurveTo(-15, -6, -10, -13); pen.quadraticCurveTo(-6, -20, 1, -17); pen.quadraticCurveTo(8, -19, 9.6, -8); pen.quadraticCurveTo(3, -11, -4, -7); pen.lineTo(-5, 2); }); for (const e of [2.6, 7.4]) { dot("#3b3e48", e, -1.6, 2.7); dot("#fff", e, -1.6, 1.3); } line("#2b6b33", 1.5, [1, -6], [4, -5]); line("#2b6b33", 1.5, [6.4, -5], [9, -6.4]); pen.strokeStyle = "#d2202e"; pen.lineWidth = 3.6; pen.beginPath(); pen.moveTo(-1, 3.4); pen.quadraticCurveTo(5, 10, 9.4, 2.4); pen.stroke(); pen.strokeStyle = "#fff"; pen.lineWidth = 1.2; pen.stroke(); },
      front: (hx, hy) => { if (tied > 0.5) return; rect("#8a6a3a", hx - 3, hy - 2, 6, 8, 2); rect("#3b4150", hx - 3, hy - 7, 20, 5.4, 2); } });
    if (flag > 0.02) at(x - 34 * size, y - 84 * size, 0, flag, () => { line("#d9d0c0", 2, [0, 0], [-30, 0]); form("#fff", poly([-10, 0], [-46, 0], [-46, 24], [-10, 24])); pen.textAlign = "center"; pen.font = "900 13px Impact, 'Segoe UI', sans-serif"; pen.fillStyle = "#d2202e"; pen.fillText("BANG!", -28, 17); });
  }
  const gas = (x, y, k, n) => { if (k <= 0 || k >= 1) return; pen.globalAlpha = (1 - k) * 0.62; for (let i = 0; i < 7; i++) dot(i % 2 ? "#8dff6a" : "#5fd94a", x + Math.cos(i * 0.9 + n) * k * 42, y + Math.sin(i * 0.9 + n) * k * 20 - k * 16, 8 + k * 20); pen.globalAlpha = 1; };
  const balloon = (x, y, n, size = 1) => at(x, y, Math.sin(now() * 1.6 + n) * 0.1, size, () => { pen.strokeStyle = "rgba(255,255,255,.6)"; pen.lineWidth = 1.2; pen.beginPath(); pen.moveTo(0, 20); pen.quadraticCurveTo(Math.sin(now() * 2 + n) * 9, 34, 0, 50); pen.stroke(); form(["#8a3fb0", "#3fae4a", "#e0503f"][n % 3], () => pen.ellipse(0, 0, 16, 20, 0, 0, 7)); dot("rgba(255,255,255,.45)", -6, -9, 4); for (const e of [-5, 5]) dot("#fff", e, -3, 2.6); pen.strokeStyle = "#fff"; pen.lineWidth = 2; pen.beginPath(); pen.arc(0, 2, 7, 0.25, 2.9); pen.stroke(); });
  function jokerScene(s) {
    const p = plan(true), X = 474, hurt = p.hurt(s), down = soft(s, 15.8, 17), T = target(X, 0.96, { ray: "#8dff6a" }), k = s > p.boss ? every(s, 2.8, 1.7) : 0;
    sky("#160c2e", "#3c1c5c", "#a8407a"); for (let i = 0; i < 40; i++) dot(`rgba(255,255,255,${0.3 + noise(i) * 0.5})`, noise(i + 5) * W, noise(i + 60) * 200, 0.6 + noise(i));
    at(206, 186, 0, 1, () => { line("#8a7ab0", 5, [0, 0], [-44, 130]); line("#8a7ab0", 5, [0, 0], [44, 130]); pen.strokeStyle = "#c9b8f0"; pen.lineWidth = 3; pen.beginPath(); pen.arc(0, 0, 92, 0, 7); pen.stroke(); for (let i = 0; i < 10; i++) { const a = now() * 0.25 + i * 0.628, x = Math.cos(a) * 92, y = Math.sin(a) * 92; line("rgba(201,184,240,.5)", 1.6, [0, 0], [x, y]); rect(["#e0503f", "#ffc24a", "#3fae9a"][i % 3], x - 9, y + 2, 18, 13, 4); dot((i + Math.floor(now() * 3)) % 2 ? "#fff2b0" : "#ff8ae0", x, y, 2.8); } dot("#ffc24a", 0, 0, 7); });
    const tent = (x, w, h) => { for (let i = 0; i < 8; i++) shape(i % 2 ? "#f4efe6" : "#c9343f", poly([x, GROUND - h - 50], [x - w / 2 + (i * w) / 8, GROUND - h], [x - w / 2 + ((i + 1) * w) / 8, GROUND - h])); for (let i = 0; i < 8; i++) rect(i % 2 ? "#c9343f" : "#e9e2d6", x - w / 2 + 6 + (i * (w - 12)) / 8, GROUND - h, (w - 12) / 8 + 0.5, h); shape("#2b1830", () => { pen.moveTo(x - 20, GROUND); pen.quadraticCurveTo(x - 16, GROUND - h * 0.8, x, GROUND - h * 0.9); pen.quadraticCurveTo(x + 16, GROUND - h * 0.8, x + 20, GROUND); }); shape("#ffc24a", poly([x, GROUND - h - 70], [x + 22, GROUND - h - 62], [x, GROUND - h - 54])); line("#f4efe6", 2, [x, GROUND - h - 48], [x, GROUND - h - 70]); }; tent(552, 176, 86);
    rect("#33244a", 0, GROUND, W, 60); pen.lineCap = "round"; for (let i = 0; i < 22; i++) { const x = i * 31, y = 62 + Math.abs(Math.sin(i * 0.52)) * 26; line("rgba(255,255,255,.3)", 1, [x, y], [x + 31, 62 + Math.abs(Math.sin((i + 1) * 0.52)) * 26]); dot((i + Math.floor(now() * 4)) % 3 ? "#ffe08a" : "#ff6a8a", x, y + 4, 3); } harbour();
    const place = (j) => ({ x: 300 + j * 42 + Math.sin(now() + j * 2) * 8, y: 122 + (j % 2) * 54 + Math.cos(now() * 1.2 + j) * 7 });
    for (let j = 0; j < p.squads; j++) for (let q = 0; q < (p.squads < 4 ? 4 : 3); q++) { const c = place(j), up = soft(s, 0.5 + j * 0.2 + q * 0.1, 2.4 + j * 0.2), x = c.x + Math.cos(q * 2.1 + j) * 23, y = mix(FEET + 30, c.y + Math.sin(q * 2.1 + j) * 20, up), gone = (s - p.ends[j] - q * 0.1) / 1; if (gone < 0) balloon(x, y, j + q, 0.9); else { gas(x, y, gone, q); if (gone < 0.35 && !q) words("POP!", c.x, c.y, Math.sin((gone / 0.35) * Math.PI) * 0.75, "#8dff6a"); } }
    joker(X + hurt * 8, FEET - Math.abs(Math.sin(now() * 4)) * 3 * (1 - down), 0.96, blend(s < p.boss ? POSE.wide : POSE.idle, POSE.aim, during(k, 0.05, 0.95)), { turn: down * 1.45, hurt, tied: down, flag: Math.floor((s - FROM) / 2.8) % 2 ? during(k, 0.25, 0.9) : 0 });
    if (k && Math.floor((s - FROM) / 2.8) % 2 === 0) for (let q = 0; q < 2; q++) { const u = clamp((k - 0.15 - q * 0.15) / 0.4), goal = shot(s, q), c = hop({ x: X - 40, y: 246 }, { x: goal, y: FEET - 10 }, u, 90); if (u > 0 && u < 1) { dot("#3b3e48", c.x, c.y, 8); dot("#8dff6a", c.x - 2, c.y - 1, 4); sparks(c.x + 4, c.y - 10, "#ffd27a", 0.5); } gas(goal, FEET - 14, (k - 0.55 - q * 0.15) / 0.4, q); }
    const ha = (s * 0.9) % 1; if (s < TO) for (let i = 0; i < 3; i++) { const u = (ha + i / 3) % 1; pen.globalAlpha = Math.sin(u * Math.PI); pen.font = `900 ${13 + u * 13}px Bahnschrift, Impact, sans-serif`; pen.textAlign = "center"; pen.fillStyle = "#8dff6a"; pen.fillText("HA!", X + 34 + Math.sin(i * 3 + u * 2) * 15 + u * 24, 228 - u * 74); pen.globalAlpha = 1; }
    dizzy(X + 92, FEET - 28, down); plate(s, "THE JOKER", "His balloons are full of laughing gas", "#8dff6a");
    fight(s, { enemy: (start) => { if (!p.inArmy(start)) return T; const c = place(p.squad(start)); return { ...c, top: 58, drone: true, eye: c, ray: "#8dff6a", hold: [c], edge: 240 }; }, act: (start) => (p.inArmy(start) ? 0 : 1) }, { clarkkent: ["freeze", "steel"], brucewayne: ["gadgets", "duel"], dianaprince: ["sword", "lasso"], barryallen: ["reflexes", "circles"], arthurcurry: ["trident", "octopus"] });
    return p.power(s);
  }

  // ---- LEX LUTHOR in his battle suit, with a green stone against ClarkKent
  const crystal = (x, y, size, on = 1) => { glow("#5dff6a", x, y - 8 * size, 34 * size, on); at(x, y, 0, size, () => { form("#2fbf4a", poly([-9, 0], [-13, -12], [-7, -19], [-3, 0]), "#c9ffd0"); form("#4fe06a", poly([-4, 0], [-5, -22], [1, -31], [6, -20], [5, 0]), "#c9ffd0"); form("#2fbf4a", poly([4, 0], [9, -14], [14, -10], [10, 0]), "#c9ffd0"); line("#d9ffe0", 1.4, [0, -4], [0, -24]); }); };
  function lex(x, y, size, pose, { turn = 0, hurt = 0, on = 1, fly = 0 } = {}) {
    figure(x, y, size, { c: { skin: "#eec09a", torso: "#3b9a4c", arm: "#5b3a8f", fore: "#3b9a4c", glove: "#5b3a8f", legs: "#5b3a8f", boot: "#3b9a4c", belt: "#2b2140", neck: "#5b3a8f" }, bulk: 1.5, pose, turn: turn + hurt * 0.07, step: 10,
      behind: () => { rect("#4a5270", -25, -84, 15, 34, 4); if (fly > 0.02) for (const d of [-21, -14]) at(d, -50, Math.PI, fly, () => flame(0, 0, 1.3, d)); },
      chest: () => { shape("#56c46a", poly([-20, -79], [-5, -81], [-4, -62], [-15, -59])); shape("#56c46a", poly([20, -79], [5, -81], [4, -62], [15, -59])); for (let i = 0; i < 3; i++) line("#246b34", 1.6, [-10, -55 + i * 4.6], [10, -55 + i * 4.6]); glow("#5dff6a", 0, -71, 20, on); dot("#2b2140", 0, -71, 6.6); dot(on > 0.3 ? "#8dffa0" : "#3b4a40", 0, -71, 4.6); for (const side of [-1, 1]) form("#6b47a6", () => pen.ellipse(side * 22, -79, 10, 7.6, side * 0.35, 0, 7)); },
      head: () => { form("#5b3a8f", poly([-12, 12], [-13, 2], [-6, 5], [6, 11], [6, 14])); form("#eec09a", () => { pen.moveTo(-9, -3); pen.quadraticCurveTo(-9, -15, 0, -15); pen.quadraticCurveTo(9.6, -15, 9.4, -3); pen.lineTo(8.4, 6); pen.quadraticCurveTo(5, 12, 1, 11); pen.quadraticCurveTo(-7, 9, -9, -3); }); pen.globalAlpha = 0.5; line("#fff", 2, [-4, -11.5], [2, -12.5]); pen.globalAlpha = 1; for (const e of [3, 7.6]) { dot("#fff", e, -1.4, 1.7); dot("#2b6b33", e + 0.3, -1.4, 1); } line("#8a5a3a", 1.7, [1, -5], [4.6, -3.8]); line("#8a5a3a", 1.7, [6.4, -3.8], [9, -5]); line("#8a4a3a", 1.5, [3, 6], [8, 5]); dot("#d9a37c", -7.4, 0, 2.2); } });
  }
  function lexScene(s) {
    const X = 458, p = plan(false), hurt = p.hurt(s), down = soft(s, 15.8, 17), on = 1 - down, T = target(X, 1.2, { ray: "#5dff6a", top: 62, stone: { x: 556, y: FEET - 2 } }), k = every(s, 2.9, 1.6), rise = Math.sin(now() * 1.5) * 4;
    city(); form("#232a52", poly([512, GROUND], [512, 96], [560, 70], [640, 70], [640, GROUND]), "rgba(141,255,160,.35)"); for (let r = 0; r < 13; r++) for (let c = 0; c < 7; c++) if (noise(r * 9 + c) > 0.35) rect("#7fe0a0", 522 + c * 17, 128 + r * 14, 10, 7); pen.textAlign = "center"; pen.font = "900 20px Bahnschrift, 'Segoe UI', sans-serif"; pen.fillStyle = "#8dffa0"; pen.fillText("LUTHOR", 584, 108); harbour();
    const broken = has("clarkkent") && s > 13; if (!broken && on > 0.05) crystal(556, FEET - 2, 1.15, on); else if (on > 0.05) { shape("#3b6b46", poly([540, FEET], [548, FEET - 8], [556, FEET - 2], [566, FEET - 9], [572, FEET])); }
    lex(X + hurt * 7, FEET - (1 - soft(s, 0.4, 1.8)) * 170 - (down > 0 ? 0 : 7 + rise), 1.2, blend(POSE.hips, POSE.aim, during(k, 0, 0.95)), { turn: down * 1.45, hurt, on, fly: 1 - soft(s, 15.6, 16) });
    if (k > 0.15) { const q = Math.floor((s - FROM) / 2.9) % 2, goal = shot(s, 3), from = { x: X - 54, y: FEET - 102 }; if (q) for (let i = 0; i < 3; i++) { const u = clamp((k - 0.12 - i * 0.12) / 0.5), c = hop({ x: X + 20, y: FEET - 90 }, { x: goal + i * 24 - 24, y: FEET - 8 }, u, 120 - i * 20); if (u > 0 && u < 1) { glow("#ffb545", c.x + 9, c.y - 4, 12); at(c.x, c.y, -0.9 * (1 - u) * 2 + 0.6, 1, () => { form("#dbe3f2", () => pen.ellipse(0, 0, 9, 3.6, 0, 0, 7)); dot("#5dff6a", -6, 0, 2.6); }); } boom(goal + i * 24 - 24, FEET - 8, (k - 0.62 - i * 0.12) / 0.3); } else { beam("#5dff6a", from.x, from.y, mix(from.x, goal, clamp(k * 2.5 - 0.3)), mix(from.y, FEET - 6, clamp(k * 2.5 - 0.3)), 5, during(k, 0.15, 0.9)); boom(goal, FEET - 6, (k - 0.55) / 0.4); } }
    smoke(X + 50 * down, FEET - 60 + down * 30, down, 0.3); dizzy(X + 112, FEET - 30, down); plate(s, "LEX LUTHOR", "He has the green stone that hurts ClarkKent", "#8dffa0");
    fight(s, { enemy: () => T }, { clarkkent: ["krypto", "strong"], brucewayne: ["scan", "gadgets"], dianaprince: ["bracelets", "sword"], barryallen: ["rewind", "circles"], arthurcurry: ["trident", "octopus"] });
    return p.power(s);
  }
  const has = (id) => kit.crew().some((who) => who.hero?.id === id);

  // ---- CHEETAH in the museum
  function cheetah(x, y, size, pose, { turn = 0, hurt = 0, run = 0, tied = 0 } = {}) {
    const spots = (list) => list.forEach(([a, b], i) => { pen.strokeStyle = "#5a3212"; pen.lineWidth = 1.5; pen.beginPath(); pen.arc(a, b, 1.8 + (i % 2) * 0.5, i, i + 4.6); pen.stroke(); });
    figure(x, y, size, { c: { skin: "#e0a04a", torso: "#e0a04a", arm: "#e0a04a", fore: "#d08f3a", glove: "#c07f2e", legs: "#d8963f", boot: "#c07f2e", belt: "#e9c85a" }, slim: 0.9, pose, turn: turn + hurt * 0.1, step: 9, run,
      behind: () => { const w = Math.sin(now() * 3) * 10; pen.lineCap = "round"; const tail = [[-4, -44], [-20, -38], [-34, -48 + w * 0.4], [-42, -66 + w]]; for (const [c, t] of [[RIM, 8.4], ["#e0a04a", 6]]) { pen.strokeStyle = c; pen.lineWidth = t; pen.beginPath(); pen.moveTo(...tail[0]); pen.bezierCurveTo(...tail[1], ...tail[2], ...tail[3]); pen.stroke(); } dot("#5a3212", ...tail[3], 4); form("#a8501f", () => { pen.moveTo(-4, -108); pen.quadraticCurveTo(-22, -100, -18 - w * 0.3, -66); pen.quadraticCurveTo(-8, -72, -3, -84); }); },
      chest: () => { spots([[-9, -76], [-4, -52], [5, -50], [9, -74], [-7, -62]]); form("#7a4a1c", poly([-10, -74], [10, -74], [8, -60], [0, -57], [-8, -60]), "#e9c85a"); dot("#4fe0c0", 0, -66, 2.4); ropes(tied)(); }, skirt: () => { form("#7a4a1c", poly([-9, -45], [9, -45], [11, -31], [0, -28], [-11, -31]), "#e9c85a"); spots([[-6, -24], [6, -22], [-7, -15]]); },
      head: () => { for (const [a, b] of [[-6, -9], [5, -11]]) { form("#e0a04a", poly([a - 4, b + 3], [a - 1, b - 9], [a + 4, b + 1])); shape("#7a3a2a", poly([a - 2, b + 1], [a - 0.6, b - 5], [a + 2, b])); } form("#e0a04a", () => pen.ellipse(0, 0, 9, 10.4, 0, 0, 7)); shape("#f6e2bd", () => pen.ellipse(6, 5, 4.6, 4.2, 0, 0, 7)); dot("#2b1a10", 9, 2.8, 1.5); for (const e of [2.4, 7.4]) { dot("#d8ff6a", e, -2, 2.1); line("#1b1b10", 1.1, [e, -3.6], [e, -0.4]); } line("#2b1a10", 1.5, [2.4, 0.4], [3.4, 6]); line("#2b1a10", 1.3, [4.6, 7], [9, 6.6]); line("#fff", 1.3, [6, 7], [6.4, 9.2]); spots([[-5, -4], [-2, -8], [-5, 3]]); },
      front: (hx, hy) => { for (const d of [-3, 0, 3]) line("#fff", 1.5, [hx + 3, hy + d], [hx + 9, hy + d * 1.5 - 1]); } });
  }
  function cheetahScene(s) {
    const p = plan(false), down = soft(s, 15.8, 17), hurt = p.hurt(s), X = 462, k = every(s, 3, 1.5), T = target(X, 0.94, { ray: "#ffd27a" }), jump = Math.sin(k * Math.PI), x = X + hurt * 8 - jump * 170, y = FEET - Math.abs(Math.sin(k * 6.283)) * 44;
    sky("#241a2c", "#43304a", "#5c4456"); for (let i = 0; i < 5; i++) { const wx = 30 + i * 136; shape("#141c3c", () => { pen.moveTo(wx, 232); pen.lineTo(wx, 110); pen.quadraticCurveTo(wx + 30, 72, wx + 60, 110); pen.lineTo(wx + 60, 232); }); for (let j = 0; j < 8; j++) dot("rgba(255,255,255,.6)", wx + 6 + noise(i * 9 + j) * 48, 112 + noise(i * 5 + j * 3) * 110, 0.9); line("#6b5470", 3, [wx + 30, 92], [wx + 30, 232]); line("#6b5470", 3, [wx, 160], [wx + 60, 160]); }
    for (let i = 0; i < 5; i++) { const px = 112 + i * 136; rect("#d9cdb8", px - 11, 76, 22, GROUND - 76); for (const d of [-6, 0, 6]) line("#b3a58e", 1.6, [px + d, 88], [px + d, GROUND - 12]); rect("#efe5d2", px - 17, 66, 34, 12, 2); rect("#efe5d2", px - 17, GROUND - 12, 34, 12, 2); } rect("#efe5d2", 0, 52, W, 15); rect("#b3a58e", 0, 64, W, 3);
    rect("#6b4a42", 0, GROUND, W, 60); for (let i = 0; i < 14; i++) line("#573a34", 2, [i * 54 - 30, FEET + 12], [i * 50 + 6, GROUND]); rect("#a83240", 0, FEET - 4, W, 9);
    form("#8a7a68", () => pen.rect(566, GROUND - 46, 46, 56), "#efe5d2"); glow("#ffe08a", 589, GROUND - 66, 46, 0.8); form("#ffcf5c", () => { pen.moveTo(575, GROUND - 82); pen.quadraticCurveTo(576, GROUND - 60, 586, GROUND - 58); pen.lineTo(583, GROUND - 47); pen.lineTo(595, GROUND - 47); pen.lineTo(592, GROUND - 58); pen.quadraticCurveTo(602, GROUND - 60, 603, GROUND - 82); }, "#fff2c0"); dot("#e0503f", 589, GROUND - 71, 3.4); pen.globalAlpha = 0.25; rect("#c9f4ff", 568, GROUND - 92, 42, 46, 3); pen.globalAlpha = 1; for (let i = 0; i < 2; i++) { form(["#b5623c", "#3f7a8a"][i], () => { const vx = 340 + i * 62; pen.moveTo(vx - 6, GROUND - 42); pen.quadraticCurveTo(vx - 22, GROUND - 24, vx - 7, GROUND); pen.lineTo(vx + 7, GROUND); pen.quadraticCurveTo(vx + 22, GROUND - 24, vx + 6, GROUND - 42); }); line("#efe5d2", 2, [326 + i * 62, GROUND - 24], [354 + i * 62, GROUND - 24]); } harbour();
    if (k > 0.02) for (const j of [3, 2, 1]) { const u = clamp(k - j * 0.05); pen.globalAlpha = 0.26 - j * 0.06; cheetah(X - Math.sin(u * Math.PI) * 170, FEET - Math.abs(Math.sin(u * 6.283)) * 44, 0.94, POSE.claws, { run: 1 }); } pen.globalAlpha = 1;
    cheetah(x + (1 - soft(s, 0.4, 1)) * 200, y, 0.94, blend(POSE.guard, POSE.claws, soft(k, 0, 0.2)), { turn: down * 1.45 - jump * 0.2, hurt, run: k > 0.02 || s < 1 ? 1 : 0, tied: down });
    if (k > 0.36 && k < 0.72) { const u = (k - 0.36) / 0.36; pen.globalAlpha = 1 - u; pen.lineCap = "round"; for (const d of [-12, 0, 12]) { pen.strokeStyle = "#fff2c0"; pen.lineWidth = 4; pen.beginPath(); pen.moveTo(X - 196 + d, 236); pen.quadraticCurveTo(X - 216 + d, 264, X - 226 + d, 236 + 66 * clamp(u * 2)); pen.stroke(); } pen.globalAlpha = 1; }
    dizzy(X + 90, FEET - 28, down); plate(s, "CHEETAH", "She wants the golden cup of the museum", "#ffc24a"); if (s > 1.4 && s < 3) words("RRRAW!", 440, 196, soft(s, 1.5, 1.9) * (1 - soft(s, 2.6, 3)) * 0.85, "#ffc24a", -0.08);
    fight(s, { enemy: () => T }, { clarkkent: ["steel", "strong"], brucewayne: ["gadgets", "duel"], dianaprince: ["lasso", "sword"], barryallen: ["circles", "reflexes"], arthurcurry: ["trident", "trident"] });
    return p.power(s);
  }

  // ---- BLACK MANTA on his submarine
  function manta(x, y, size, pose, { turn = 0, hurt = 0, on = 1 } = {}) {
    figure(x, y, size, { c: { skin: "#23262f", torso: "#1f222b", arm: "#1f222b", fore: "#8a94a6", glove: "#3b4150", legs: "#1f222b", boot: "#8a94a6", belt: "#c9d1de" }, bulk: 1.12, pose, turn: turn + hurt * 0.1, step: 8,
      behind: () => { rect("#8a94a6", -22, -84, 11, 36, 5); rect("#c9d1de", -22, -76, 11, 4); }, chest: () => { shape("#3b4150", poly([-15, -79], [15, -79], [9, -60], [-9, -60])); line("#c9d1de", 2, [-9, -60], [9, -60]); for (const side of [-1, 1]) { line("#8a94a6", 2, [side * 14, -77], [side * 7, -48]); form("#8a94a6", () => pen.ellipse(side * 15, -78, 6.5, 5, side * 0.4, 0, 7)); } dot("#ff3a2a", 0, -69, 2.4); },
      head: () => { form("#1b1e27", () => { pen.moveTo(-22, 2); pen.quadraticCurveTo(-20, -21, 0, -22); pen.quadraticCurveTo(21, -21, 23, 2); pen.quadraticCurveTo(14, 15, 0, 15); pen.quadraticCurveTo(-14, 15, -22, 2); }, "#aab4c6"); line("#4a5164", 2.4, [-14, -12], [-4, -18], [8, -18]); glow("#ff2a1a", 2, -2, 26, on * 0.9); for (const e of [-7.5, 11]) { dot("#8a94a6", e, -2, 8); dot(on > 0.3 ? "#ff2a1a" : "#5a2420", e, -2, 6.4); dot(on > 0.3 ? "#ffb0a0" : "#6b3a34", e + 1.5, -4, 2.3); } for (const d of [-3, 1.6, 6]) line("#8a94a6", 1.5, [d, 8], [d, 12]); } });
  }
  function mantaScene(s) {
    const X = 470, shore = 292, p = plan(false), hurt = p.hurt(s), down = soft(s, 15.8, 17.2), sink = soft(s, 16.3, 18.6), rise = 1 - soft(s, 0.2, 1.8), deck = 268, bob = Math.sin(now() * 1.5) * 2, off = rise * 110 + sink * 110 + bob, k = every(s, 2.8, 1.5), T = { x: X, y: deck - 58 + bob, top: 62, drone: true, edge: shore - 24, ray: "#ff2a1a", eye: { x: X - 8, y: deck - 88 + bob }, grip: { x: X, y: deck - 50, rx: 16, ry: 6 } };
    city(); sea(shore, FEET - 8); rect("#59627e", shore - 6, FEET - 8, 7, H);
    pen.save(); pen.beginPath(); pen.rect(0, 0, W, LEVEL + 3); pen.clip();
    at(486, off, 0, 1, () => { form("#2b313f", () => { pen.moveTo(-150, 318); pen.quadraticCurveTo(-120, 276, -60, 272); pen.lineTo(70, 272); pen.quadraticCurveTo(130, 276, 160, 300); pen.lineTo(160, 350); pen.lineTo(-130, 350); }, "#8a94a6"); form("#3b4356", () => { pen.moveTo(40, 274); pen.lineTo(50, 238); pen.lineTo(96, 238); pen.lineTo(112, 276); }, "#8a94a6"); line("#8a94a6", 3, [70, 238], [70, 214], [60, 214]); glow("#ff2a1a", -94, 300, 30, 1 - down); for (const e of [-112, -80]) { dot("#8a94a6", e, 300, 11); dot(down < 0.5 ? "#ff2a1a" : "#5a2420", e, 300, 8.4); } for (let i = 0; i < 5; i++) dot("#ffe08a", -40 + i * 24, 296, 4); line("#8a94a6", 2, [-60, 281], [130, 284]); });
    const fall = hop({ x: X, y: deck + off }, { x: X + 84, y: LEVEL + 84 }, down, 60); manta(fall.x + hurt * 8, fall.y + 4, 0.92, blend(POSE.hips, POSE.aim, during(k, 0, 0.95)), { turn: down * 1.9, hurt, on: 1 - down }); pen.restore();
    splash(X + 84, LEVEL, (s - 16.8) / 0.9, 1.5); for (const x of [360, 490, 600]) if (rise < 0.98 && sink < 0.9) foam(x, LEVEL + 1, 34); splash(486, LEVEL, (s - 0.5) / 1.3, 2.2); for (let i = 0; i < 6; i++) if (sink > 0.5) { const u = (now() * 0.9 + i / 6) % 1; pen.globalAlpha = 1 - u; dot("#dff2ff", 450 + i * 16, LEVEL + 10 - u * 12, 2 + u * 4); pen.globalAlpha = 1; }
    if (k > 0.12) { const goal = 40 + noise(Math.floor(s / 2.8) * 5) * 210, go = clamp(k * 2.5 - 0.3), on = during(k, 0.12, 0.9); for (const d of [-9, 8]) beam("#ff2a1a", T.eye.x + d, T.eye.y, mix(T.eye.x + d, goal, go), mix(T.eye.y, FEET - 4, go), 4, on); boom(goal, FEET - 6, (k - 0.55) / 0.42); }
    plate(s, "BLACK MANTA", "ArthurCurry's old enemy, from under the sea", "#ff5a4a");
    fight(s, { enemy: () => T, middle: 146, home: (i, id) => (id === "clarkkent" ? { x: 170, y: 176 } : id === "arthurcurry" ? { x: 330, y: FEET, level: LEVEL } : { x: ground(i, 48, 50), y: FEET }) }, { clarkkent: ["steel", "freeze"], brucewayne: ["gadgets", "scan"], dianaprince: ["bracelets", "lasso"], barryallen: ["reflexes", "funnel"], arthurcurry: ["swim", "whale"] });
    return p.power(s);
  }

  // ---- REVERSE-FLASH: as fast as BarryAllen
  function reverse(x, y, size, pose, { turn = 0, hurt = 0, run = 0, tied = 0, glowing = 1 } = {}) {
    figure(x, y, size, { c: { skin: "#e3ad82", torso: "#f2c230", arm: "#f2c230", fore: "#c9202c", glove: "#c9202c", legs: "#f2c230", boot: "#c9202c", belt: "#c9202c", neck: "#f2c230" }, pose, turn: turn + hurt * 0.1, step: 8, run,
      chest: () => { dot("#1b1418", 0, -68, 7.4); dot("#c9202c", 0, -68, 6.2); shape("#1b1418", poly([-3, -62], [1, -68.4], [-1.6, -68.4], [3, -75], [0.8, -70], [3.4, -70])); line("#d9a31c", 1.2, [-9, -54], [9, -54]); ropes(tied)(); },
      head: () => { form("#e3ad82", () => pen.ellipse(1, 2, 8.4, 9.6, 0, 0, 7)); form("#f2c230", () => { pen.moveTo(-9, 9); pen.quadraticCurveTo(-13, -14, 1, -13.5); pen.quadraticCurveTo(11, -13, 10, 2); pen.lineTo(6, 3); pen.lineTo(1, 3.4); pen.lineTo(-3, 11); }); glow("#ff2a1a", 5, -2, 11, glowing); for (const e of [2.6, 7.6]) dot(glowing > 0.3 ? "#ff3a2a" : "#fff", e, -2, 2.1); line("#7a3a2a", 1.5, [3, 7.4], [8, 6.6]); line("#c9202c", 3, [-8, -3], [-14, -9]); line("#c9202c", 2, [-8, -3], [-3, -2]); } });
  }
  function reverseScene(s) {
    const X = 462, p = plan(false), hurt = p.hurt(s), down = soft(s, 15.8, 17), T = target(X, 0.94, { ray: "#ff3a2a" }), k = s < 2 ? 0 : every(s, 3, 1.35), way = (u) => ({ x: X - Math.sin(clamp(u) * Math.PI) * 400, flip: u > 0.5 }), q = way(k), enter = soft(s, 0.3, 1.1);
    city(); veil("rgba(120,10,20,.3)", 1 - down); for (let i = 0; i < 3; i++) { const u = (now() * 0.7 + i / 3) % 1; if (down < 0.5) bolt(Array.from({ length: 7 }, (_, j) => [380 + i * 90 + noise(i + j + Math.floor(now() * 2)) * 50, 40 + j * 24 * (0.5 + u)]), i * 11, "#ff3a2a", 1.6); } rect("#39415f", 0, GROUND + 6, W, 24); for (let i = 0; i < 9; i++) rect("#dfe6f5", i * 78 + 10, GROUND + 28, 34, 2.6); harbour();
    if (down < 0.9) { const r = 40; pen.globalAlpha = 0.5 * (1 - down); pen.strokeStyle = "#ff6a5a"; pen.lineWidth = 3; pen.beginPath(); pen.arc(574, 120, r, 0, 7); pen.stroke(); for (let i = 0; i < 12; i++) line("#ff6a5a", 2, [574 + Math.cos(i * 0.5236) * r * 0.84, 120 + Math.sin(i * 0.5236) * r * 0.84], [574 + Math.cos(i * 0.5236) * r * 0.94, 120 + Math.sin(i * 0.5236) * r * 0.94]); line("#ffb0a0", 3, [574, 120], [574 + Math.cos(-now() * 7) * 28, 120 + Math.sin(-now() * 7) * 28]); line("#ffb0a0", 4, [574, 120], [574 + Math.cos(-now()) * 18, 120 + Math.sin(-now()) * 18]); pen.globalAlpha = 1; }
    const trail = (from, to, seed) => { for (const up of [-16, -42, -68]) bolt(Array.from({ length: 9 }, (_, j) => [mix(from, to, j / 8), FEET + up]), seed + up, "#ff3a2a", 2.4); };
    const x = mix(W + 120, q.x, enter); if (k > 0.03) trail(way(k - 0.16).x, x, 5); else if (enter > 0 && enter < 1) trail(x + 150, x, 5); else if (down < 0.3) for (const a of [-1, 1]) bolt([[X + a * 10, FEET - 86], [X + a * 24, FEET - 60], [X + a * 16, FEET - 34], [X + a * 26, FEET - 8]], a * 3, "#ff3a2a", 1.5);
    if (k > 0.03) for (const j of [3, 2, 1]) { const u = way(k - j * 0.04); pen.globalAlpha = 0.3 - j * 0.07; reverse(u.x, FEET, u.flip ? -0.94 : 0.94, POSE.guard, { run: 1 }); } pen.globalAlpha = 1;
    reverse(x + hurt * 8, FEET, q.flip && k > 0 ? -0.94 : 0.94, k > 0.03 || enter < 1 ? POSE.guard : POSE.hips, { turn: down * 1.45, hurt, run: k > 0.03 || enter < 1 ? 1 : 0, tied: down, glowing: 1 - down }); if (k > 0.42 && k < 0.6) words("ZOOM!", 118, 250, Math.sin(((k - 0.42) / 0.18) * Math.PI) * 0.85, "#ff6a5a");
    dizzy(X + 90, FEET - 28, down); plate(s, "REVERSE-FLASH", "As fast as BarryAllen, but evil", "#ffd84a");
    fight(s, { enemy: () => T }, { clarkkent: ["freeze", "steel"], brucewayne: ["gadgets", "scan"], dianaprince: ["lasso", "bracelets"], barryallen: ["race", "rewind"], arthurcurry: ["trident", "octopus"] });
    return p.power(s);
  }

  // ---- extra powers for these fights
  const powers = {
    duel(who, h, k, T) { // BruceWayne fights hand to hand: three hits, then a smoke bomb
      const go = soft(k, 0.1, 0.34), back = soft(k, 0.76, 0.96), near = { x: T.x - 42, y: FEET }, p = back > 0 ? hop(near, h, back, 70) : hop(h, near, go, 46), beat = (k - 0.34) / 0.4, hit = beat > 0 && beat < 1 ? Math.abs(Math.sin(beat * Math.PI * 3)) : 0;
      hero(who, p.x + hit * 8, p.y - (beat > 0.66 && beat < 1 ? hit * 16 : 0), { fist: go * (1 - back) * hit, turn: hit * 0.12, glide: Math.max(go * (1 - go) * 4, back * (1 - back) * 4) * 0.9 }); for (let j = 0; j < 3; j++) { const q = (beat - j / 3) * 3; if (q > 0 && q < 1) { sparks(T.x - 12, T.y + [8, -14, 2][j], "#ffe08a", 1 - q * 0.5); punch(["POW!", "BAM!", "THWACK!"][j], T.x + [24, -6, 30][j], T.y - [34, 52, 40][j], q); } }
      if (back > 0) { pen.globalAlpha = (1 - back) * 0.85; for (let j = 0; j < 7; j++) dot(j % 2 ? "#8a94a6" : "#a9b2c4", near.x + Math.cos(j * 0.9) * back * 34, near.y - 20 + Math.sin(j * 0.9) * back * 22, 8 + back * 16); pen.globalAlpha = 1; } tag(who, k < 0.74 ? "MARTIAL ARTS" : "SMOKE BOMB", p.x, p.y, during(k, 0.06, 0.95));
    },
    krypto(who, h, k, T) { // the green stone takes his power; he still breaks it from far away
      const weak = during(k, 0.06, 0.5), on = during(k, 0.5, 0.86), goal = T.stone, lean = mix(0.06, 0.5, weak), p = { x: h.x + 20 * on, y: h.y + weak * 62 }; if (weak > 0.05) { pen.globalAlpha = weak * 0.5; shape("rgba(93,255,106,.5)", () => { pen.moveTo(goal.x, goal.y - 22); pen.lineTo(p.x, p.y - 62); pen.lineTo(p.x, p.y + 4); }); pen.globalAlpha = 1; glow("#5dff6a", p.x, p.y - 30, 48, weak * 0.8); }
      hero(who, p.x + Math.sin(now() * 26) * weak * 1.6, p.y, { turn: lean, hips: on > 0.1 ? 1 : 0 }); const e = head(p, lean); if (on > 0.05) { for (const d of [-2, 2]) beam("#ff3322", e.x, e.y + d, mix(e.x, goal.x, on), mix(e.y, goal.y - 16, on) + d, 2.8); if (on > 0.9) sparks(goal.x, goal.y - 16, "#8dffa0", 1.6); } boom(goal.x, goal.y - 14, (k - 0.82) / 0.18); tag(who, k < 0.5 ? "GREEN STONE: HE IS WEAK" : "HE DOES NOT GIVE UP", p.x, p.y, during(k, 0.06, 0.96));
    },
    race(who, h, k, T) { // two bolts of lightning around each other
      const u = during(k, 0.1, 0.9), path = (v) => { const go = soft(v, 0, 0.16) * (1 - soft(v, 0.86, 1)), a = Math.PI + v * 30; return { x: mix(h.x, 300 + Math.cos(a) * 168, go), y: mix(h.y, FEET + Math.sin(a) * 9, go), flip: go > 0.9 && Math.sin(a) > 0 }; }; if (u > 0.05) { const far = path(k + 0.05); bolt(Array.from({ length: 9 }, (_, j) => { const q = path(k + 0.01 + j * 0.006); return [q.x, q.y - 34]; }), 4, "#ff3a2a", 3); glow("#ff3a2a", far.x, far.y - 34, 30, u * 0.7); whirl(300, FEET, FEET - 70, u * 0.35); } const p = dash(who, path, k, 0.05); punch("FASTER!", 300, 210, (k - 0.5) / 0.3); tag(who, "SPEED FORCE RACE", mix(p.x, 300, u), FEET - 30, during(k, 0.05, 0.96));
    },
  };

  const attack = (scene, title, detail, order, bar, win, face) => ({ kind: "VILLAIN ATTACK", scene, title, detail, order, bar, win, face });
  return {
    powers,
    scenes: { darkseid: darkseidScene, steppenwolf: steppenwolfScene, deathstroke: deathstrokeScene, ras: rasScene, brainiac: brainiacScene, joker: jokerScene, lex: lexScene, cheetah: cheetahScene, manta: mantaScene, reverse: reverseScene },
    // face: the part of the picture for the list, [x, y, width]
    calls: [
      attack("darkseid", "Darkseid is here with his demon army!", "A door of light opens over the city.", "Darkseid and his army. All of us, together!", "DARKSEID'S ARMY", "The army is beaten. Darkseid went back to Apokolips.", [438, 142, 92]),
      attack("steppenwolf", "Steppenwolf found the Mother Boxes!", "He wants to burn the world for Darkseid.", "Three Mother Boxes. Keep them apart!", "STEPPENWOLF", "The Mother Boxes are apart. Steppenwolf is beaten.", [406, 162, 84]),
      attack("deathstroke", "Deathstroke attacks on the roof!", "Somebody paid him to fight the heroes.", "Deathstroke. He is fast, watch his sword.", "DEATHSTROKE", "Deathstroke is caught.", [432, 204, 52]),
      attack("ras", "Ra's al Ghul and his ninjas!", "He wants to use the green pool again.", "The League of Assassins. Eyes open!", "LEAGUE OF ASSASSINS", "The ninjas are beaten and Ra's al Ghul is caught.", [540, 190, 52]),
      attack("brainiac", "Brainiac takes the city away!", "His skull ship puts the towers in a bottle.", "Brainiac has the city in a bottle. Go!", "BRAINIAC", "Brainiac is off. The towers are back in the city.", [424, 194, 54]),
      attack("joker", "The Joker is at the funfair!", "His balloons are full of laughing gas.", "The Joker. Don't breathe the gas!", "JOKER'S BALLOONS", "No gas in the park. The Joker is caught.", [448, 206, 52]),
      attack("lex", "Lex Luthor attacks in his battle suit!", "He has a green stone against ClarkKent.", "Luthor has the green stone. Help ClarkKent!", "LUTHOR'S SUIT", "The green stone is broken. Lex Luthor is beaten.", [424, 174, 68]),
      attack("cheetah", "Cheetah breaks into the museum!", "She is after the golden cup.", "Cheetah is in the museum. Quick and quiet!", "CHEETAH", "The golden cup is safe. Cheetah is caught.", [436, 206, 52]),
      attack("manta", "Black Manta comes out of the sea!", "His submarine fires at the harbour.", "Black Manta at the harbour. ArthurCurry, lead us!", "BLACK MANTA", "The submarine is down. The harbour is safe.", [441, 160, 58]),
      attack("reverse", "Reverse-Flash runs through the city!", "Nobody can see him, he is too fast.", "Only BarryAllen can keep up. We help him!", "REVERSE-FLASH", "BarryAllen was faster. Reverse-Flash is caught.", [436, 208, 52]),
    ],
  };
}
