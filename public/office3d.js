// The 3D room. It only draws what office.js tells it: who is there and what each one is doing.
import * as THREE from "./vendor/three.module.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { RoundedBoxGeometry } from "./vendor/RoundedBoxGeometry.js";

const HAIR = ["#1d1a19", "#2b211d", "#3a2a22", "#1f242c", "#463226", "#231e1c"];
const SKIN = ["#f2cba8", "#e2ae84", "#c88d61", "#b3774e", "#f6d8bc"];
const LAMP = { free: "#c9c2b2", working: "#3ecf82", queued: "#7fb7e6", team: "#7fb7e6", meeting: "#3ecf82", paused: "#c9c2b2", asking: "#ffb52e", problem: "#e5484d" };
// Where a bottle and boss's Nanostix stand on a desk
const REST = [-0.52, 1.07, 0.66];
const VAPE_REST = [0.54, 1.07, 0.64];
const VAPE_TIP = 0.34;
const HALL = 2.9; // the way around the outer ring of consoles in the command hall
const WING = 5, WC = 4; // the part on the right with the toilet (WC deep) and the med bay
const DECK = 23.8; // the decks right of the command hall: bridge, rec deck, training, teleport and the wing
const PROM = 2.4; // the promenade between the command hall and the front modules
const FORE = 8; // the front modules: the captain's bridge and the pantry
const SOUTH = 7.4; // the hangar and the target range
const LOWER = 19.9; // the front modules go from -LOWER to LOWER, however big the command hall is
// Office life, in minutes of the clock on the wall, so a page refresh does not start the wait again
export const EVERY = { round: 7, toilet: 6, pantry: 25 };
const LEISURE = { phone: "on the phone", game: "playing a game", cards: "playing cards", football: "playing table football", snooker: "playing snooker", ps5: "playing PS5", stretch: "stretching", yawn: "yawning", doze: "dozing off", spin: "swinging on the chair", plant: "watering the plants", window: "looking out into space", water: "getting water", chat: "chatting with a colleague", toilet: "in the toilet", pantry: "in the pantry", snack: "getting food from the pantry", gym: "in the training room", karaoke: "testing the teleport pads", golf: "repairing the ship", dart: "at target practice" };
const RISE = 0.47; // how much higher the hips are when standing
const PACE = 3; // walking speed, units a second
// What people say for fun. The boss joins in and nobody gets told off.
const CHEER = ["Fuh, power la!", "Jom, satu game!", "Relax jap, takpe.", "Good job semua!", "Siapa menang ni?", "Kopi sedap ke?"];
const THANKS = ["Hehe, thanks bos!", "Jom la bos!", "Bos join sekali!", "Ngam, bos!"];

const TABLE = { w: 3.6, d: 2 }; // the snooker table
const STRIDE = 0.36; // how far a thigh swings while walking
const STROKE = 2.5; // seconds from bending down to hitting the ball
const materials = new Map();
const paint = (color, glow = 0) => {
  const key = `${color}${glow}`;
  if (!materials.has(key)) { materials.set(key, new THREE.MeshLambertMaterial({ color, emissive: glow ? color : "#000", emissiveIntensity: glow })); materials.get(key).userData.plain = !glow; }
  return materials.get(key);
};
const shapes = new Map();
const shape = (key, make) => { if (!shapes.has(key)) shapes.set(key, make()); return shapes.get(key); };
const box = (w, h, d, r = 0.05) => shape(`b${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2, h / 2, d / 2)));
const ball = (r, w = 18, h = 14) => shape(`s${r},${w}`, () => new THREE.SphereGeometry(r, w, h));
const tube = (a, b, h, n = 18) => shape(`c${a},${b},${h},${n}`, () => new THREE.CylinderGeometry(a, b, h, n));
const pill = (r, h) => shape(`p${r},${h}`, () => new THREE.CapsuleGeometry(r, h, 4, 12));

function put(parent, geometry, material, x = 0, y = 0, z = 0, shadow = true) {
  const mesh = new THREE.Mesh(geometry, typeof material === "string" ? paint(material) : material);
  mesh.position.set(x, y, z);
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
const live = (node) => { node.userData.live = true; return node; }; // moves or changes by itself, so bake() leaves it alone

// Joins everything that never moves on its own into a few big meshes, so the computer has far less to draw.
const tinted = new THREE.MeshLambertMaterial({ vertexColors: true });
function bake(root) {
  root.updateWorldMatrix(true, true);
  const back = root.matrixWorld.clone().invert(), sets = new Map();
  const visit = (node) => {
    for (const child of [...node.children]) {
      if (child.userData.live) continue;
      visit(child);
      if (!child.isMesh || child.material.map) continue;
      const plain = child.material.userData.plain;
      const key = `${plain ? "plain" : child.material.uuid} ${child.castShadow}`;
      if (!sets.has(key)) sets.set(key, { material: plain ? tinted : child.material, shadow: child.castShadow, parts: [] });
      sets.get(key).parts.push(child);
    }
  };
  visit(root);
  const matrix = new THREE.Matrix4(), turn = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const { material, shadow, parts } of sets.values()) {
    const points = parts.reduce((sum, p) => sum + p.geometry.attributes.position.count, 0);
    const position = new Float32Array(points * 3), normal = new Float32Array(points * 3), color = new Float32Array(points * 3), index = [];
    let at = 0;
    for (const part of parts) {
      const from = part.geometry.attributes, count = from.position.count, order = part.geometry.index;
      matrix.multiplyMatrices(back, part.matrixWorld); turn.getNormalMatrix(matrix);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(from.position, i).applyMatrix4(matrix).toArray(position, (at + i) * 3);
        v.fromBufferAttribute(from.normal, i).applyMatrix3(turn).normalize().toArray(normal, (at + i) * 3);
        part.material.color.toArray(color, (at + i) * 3);
      }
      for (let i = 0, n = order ? order.count : count; i < n; i++) index.push(at + (order ? order.getX(i) : i));
      at += count;
      part.removeFromParent();
    }
    const joined = new THREE.BufferGeometry();
    joined.setAttribute("position", new THREE.BufferAttribute(position, 3));
    joined.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
    if (material === tinted) joined.setAttribute("color", new THREE.BufferAttribute(color, 3));
    joined.setIndex(index);
    put(root, joined, material, 0, 0, 0, shadow);
  }
}
// A drawing on a small canvas, for signs and screens
function picture(w, h, draw) {
  const canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
  draw(canvas.getContext("2d"), w, h);
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}

// The team sign: public/sign.png (1920 x 1080), trimmed top and bottom to the board's 2:1 shape
function signFace() {
  if (!materials.has("sign")) {
    const map = new THREE.TextureLoader().load("/sign.png");
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; map.repeat.set(1, 960 / 1080); map.offset.set(0, 55 / 1080);
    materials.set("sign", new THREE.MeshBasicMaterial({ map }));
  }
  return materials.get("sign");
}

// The H.A.I COFFEE bottle: rounded square, black cap, round pink label. The label faces +z.
const FLAVOURS = {
  latte: { color: "#dc9a35", words: ["ROASTED", "LATTE"] },
  chocolate: { color: "#7d402a", words: ["CHOCOLATE"] },
};
const OPENING = 0.44; // Height of the opening above the bottom, with the cap off
function drinkPaint(flavour, part) {
  const key = `${flavour} ${part}`;
  if (materials.has(key)) return materials.get(key);
  const { color, words } = FLAVOURS[flavour];
  if (part === "body") materials.set(key, new THREE.MeshPhongMaterial({ color, specular: "#8a8a8a", shininess: 70 }));
  else {
    const face = document.createElement("canvas"); face.width = face.height = 256;
    const pen = face.getContext("2d");
    const disc = (r, fill) => { pen.fillStyle = fill; pen.beginPath(); pen.arc(128, 128, r, 0, Math.PI * 2); pen.fill(); };
    disc(128, "#5e2136"); disc(116, "#f2b6c1");
    pen.fillStyle = "#3d1622"; pen.textAlign = "center"; pen.textBaseline = "middle";
    pen.font = "600 23px Georgia, serif"; pen.fillText("H.A.I COFFEE", 128, 66);
    pen.font = `bold ${words.length > 1 ? 42 : 35}px Georgia, serif`;
    words.forEach((word, i) => pen.fillText(word, 128, 128 + (i - (words.length - 1) / 2) * 42, 214));
    pen.fillStyle = "#6b3a22";
    for (let i = 0; i < 5; i++) { pen.beginPath(); pen.ellipse(80 + i * 24, 202 + (i % 2) * 8, 13, 9, i * 0.7, 0, Math.PI * 2); pen.fill(); }
    const map = new THREE.CanvasTexture(face);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    materials.set(key, new THREE.MeshLambertMaterial({ map }));
  }
  return materials.get(key);
}
function bottle(parent, x, y, z, flavour) {
  const g = group(parent, x, y, z);
  put(g, box(0.2, 0.38, 0.2, 0.055), drinkPaint(flavour, "body"), 0, 0.19, 0);
  put(g, tube(0.052, 0.06, 0.07), "#e6e0d4", 0, OPENING - 0.035, 0, false);
  put(g, shape("label", () => new THREE.CircleGeometry(0.088, 32)), drinkPaint(flavour, "label"), 0, 0.19, 0.102, false);
  g.userData.cap = put(g, tube(0.064, 0.064, 0.075, 20), "#1d1d1f", 0, 0.445, 0);
  return g;
}

// Boss's Nanostix pod vape: sleek metallic titanium-blue body, matte-black Nanopod tip, and glowing draw LED.
function nanostix(parent, x, y, z) {
  const g = group(parent, x, y, z);
  const bodyMat = new THREE.MeshPhongMaterial({ color: "#34648f", specular: "#cde2f5", shininess: 110 });
  const podMat = new THREE.MeshPhongMaterial({ color: "#14171c", specular: "#5a636e", shininess: 45 });
  const ledMat = new THREE.MeshBasicMaterial({ color: "#3e5568" });
  put(g, box(0.076, 0.225, 0.044, 0.013), bodyMat, 0, 0.112, 0);
  put(g, box(0.079, 0.016, 0.047, 0.004), "#dde6ef", 0, 0.224, 0, false);
  put(g, box(0.072, 0.072, 0.041, 0.009), podMat, 0, 0.266, 0);
  put(g, box(0.056, 0.042, 0.026, 0.008), podMat, 0, 0.318, 0);
  put(g, box(0.012, 0.082, 0.005, 0.002), "#c6ddf0", 0, 0.152, 0.023, false);
  put(g, box(0.022, 0.022, 0.007, 0.004), ledMat, 0, 0.07, 0.023, false);
  put(g, box(0.022, 0.022, 0.007, 0.004), ledMat, 0, 0.07, -0.023, false);
  g.userData.led = ledMat;
  return g;
}

// Malaysian corporate Batik shirt pattern (created per build so room disposal frees its texture cleanly).
function batikPaint(baseHex) {
  const base = new THREE.Color(baseHex);
  const deep = `#${base.clone().lerp(new THREE.Color("#141b24"), 0.42).getHexString()}`;
  const gold = "#e8c87a";
  const cream = "#f4e6c4";
  const map = picture(128, 128, (pen, w, h) => {
    pen.fillStyle = deep; pen.fillRect(0, 0, w, h);
    pen.fillStyle = baseHex;
    for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) {
      pen.beginPath(); pen.moveTo(x + 16, y + 2); pen.lineTo(x + 30, y + 16); pen.lineTo(x + 16, y + 30); pen.lineTo(x + 2, y + 16); pen.closePath(); pen.fill();
    }
    pen.strokeStyle = gold; pen.lineWidth = 2.2;
    for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) {
      pen.beginPath(); pen.arc(x + 16, y + 16, 7, 0, Math.PI * 2); pen.stroke();
      pen.fillStyle = cream;
      for (const [dx, dy] of [[0, -11], [11, 0], [0, 11], [-11, 0]]) { pen.beginPath(); pen.arc(x + 16 + dx, y + 16 + dy, 2.1, 0, Math.PI * 2); pen.fill(); }
    }
    pen.fillStyle = gold;
    for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) { pen.beginPath(); pen.arc(x + 16, y + 16, 2.5, 0, Math.PI * 2); pen.fill(); }
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(2, 1.5);
  return new THREE.MeshLambertMaterial({ map });
}

// The office is a space station. Each window looks out on another part of space (all original scenes).
function drawSpace(pen, W, H, variant) {
  let seed = [...variant].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) >>> 0;
  const chance = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const disc = (x, y, r, fill) => { pen.fillStyle = fill; pen.beginPath(); pen.arc(x, y, r, 0, Math.PI * 2); pen.fill(); };
  const haze = (x, y, r, color) => { const g = pen.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, color); g.addColorStop(1, "rgba(0,0,0,0)"); pen.fillStyle = g; pen.fillRect(0, 0, W, H); };
  // A round world: bands of colour, lit from the upper left, with thin air around it
  const world = (x, y, r, colors, air) => {
    haze(x, y, r * 1.35, air);
    pen.save(); pen.beginPath(); pen.arc(x, y, r, 0, Math.PI * 2); pen.clip();
    pen.fillStyle = colors[0]; pen.fillRect(x - r, y - r, r * 2, r * 2);
    for (let i = 0; i < 9; i++) { pen.fillStyle = colors[1 + (i % (colors.length - 1))]; pen.beginPath(); pen.ellipse(x + (chance() - 0.5) * r, y - r + (i + 0.5) * (r / 4.5), r * (0.7 + chance() * 0.7), r * (0.05 + chance() * 0.08), -0.12, 0, Math.PI * 2); pen.fill(); }
    const shade = pen.createRadialGradient(x - r * 0.45, y - r * 0.5, r * 0.2, x - r * 0.2, y - r * 0.2, r * 1.35);
    shade.addColorStop(0, "rgba(255,240,215,0.28)"); shade.addColorStop(0.5, "rgba(0,0,0,0)"); shade.addColorStop(1, "rgba(3,5,14,0.92)");
    pen.fillStyle = shade; pen.fillRect(x - r, y - r, r * 2, r * 2); pen.restore();
  };
  const rock = (x, y, r, fill) => { pen.fillStyle = fill; pen.beginPath(); for (let i = 0; i < 9; i++) { const t = (i / 9) * Math.PI * 2, k = r * (0.72 + chance() * 0.4); pen.lineTo(x + Math.cos(t) * k, y + Math.sin(t) * k * 0.8); } pen.closePath(); pen.fill(); };

  const deep = pen.createLinearGradient(0, 0, W, H);
  deep.addColorStop(0, "#04060f"); deep.addColorStop(0.6, "#0a1024"); deep.addColorStop(1, "#130f2a");
  pen.fillStyle = deep; pen.fillRect(0, 0, W, H);
  haze(W * 0.75, H * 0.2, W * 0.45, "rgba(70,60,150,0.35)"); haze(W * 0.15, H * 0.9, W * 0.4, "rgba(20,110,130,0.28)");
  if (variant === "nebula") { haze(W * 0.4, H * 0.45, W * 0.34, "rgba(255,120,90,0.5)"); haze(W * 0.62, H * 0.6, W * 0.32, "rgba(190,80,190,0.5)"); haze(W * 0.5, H * 0.3, W * 0.2, "rgba(255,210,150,0.55)"); haze(W * 0.25, H * 0.62, W * 0.22, "rgba(60,170,190,0.45)"); }
  for (let i = 0; i < 170; i++) disc(chance() * W, chance() * H, 0.5 + chance() ** 5 * 2.2, ["#ffffff", "#ffe6c4", "#cfdcff"][i % 3]);

  if (variant === "rings") { // the coral planet with its rings: half behind it, half in front
    const x = W * 0.56, y = H * 0.54, r = H * 0.31;
    const rings = (from, to) => [[1.55, "#e9c79a"], [1.75, "#c98f6b"], [1.98, "#8d6a76"]].forEach(([k, c]) => { pen.strokeStyle = c; pen.lineWidth = r * 0.12; pen.beginPath(); pen.ellipse(x, y, r * k, r * k * 0.27, -0.24, from, to); pen.stroke(); });
    rings(Math.PI, Math.PI * 2); world(x, y, r, ["#d9705a", "#f0a07c", "#b94f50", "#f6c79b"], "rgba(255,140,100,0.45)"); rings(0, Math.PI);
    disc(W * 0.17, H * 0.27, H * 0.055, "#b9c0cf"); disc(W * 0.182, H * 0.285, H * 0.05, "#5b6378");
  }
  if (variant === "moon") {
    const x = W * 0.36, y = H * 0.62, r = H * 0.44;
    world(x, y, r, ["#a9adb8", "#b8bcc6", "#999dab"], "rgba(190,200,230,0.25)");
    for (const [dx, dy, k] of [[-0.4, -0.3, 0.15], [0.1, -0.5, 0.1], [-0.05, 0, 0.2], [-0.55, 0.2, 0.11], [0.32, -0.12, 0.09], [-0.2, 0.42, 0.13]]) { disc(x + dx * r, y + dy * r, k * r, "rgba(60,64,82,0.55)"); disc(x + dx * r + k * r * 0.18, y + dy * r + k * r * 0.18, k * r * 0.82, "rgba(200,204,214,0.35)"); }
    world(W * 0.83, H * 0.26, H * 0.1, ["#3c8f94", "#6cc2b4", "#2b6b7d"], "rgba(110,220,210,0.4)");
  }
  if (variant === "horizon") { // low over a teal world, with the sun coming up behind it
    haze(W * 0.62, H * 0.52, W * 0.42, "rgba(255,190,110,0.85)"); disc(W * 0.62, H * 0.5, H * 0.05, "#fff6dc");
    world(W * 0.5, H * 2.02, H * 1.5, ["#14545f", "#1f7a7c", "#0f3f50", "#3f9c92"], "rgba(120,230,225,0.75)");
    pen.strokeStyle = "rgba(170,245,240,0.9)"; pen.lineWidth = 3; pen.beginPath(); pen.arc(W * 0.5, H * 2.02, H * 1.5, 0, Math.PI * 2); pen.stroke();
  }
  if (variant === "dock") { // a supply ship on its way in
    world(W * 0.88, H * 0.92, H * 0.42, ["#6a5aa8", "#8b79c9", "#4b3f86"], "rgba(150,130,240,0.4)");
    const x = W * 0.4, y = H * 0.46;
    haze(x - 122, y + 4, 60, "rgba(255,180,90,0.9)");
    pen.fillStyle = "#4a5568"; pen.fillRect(x - 40, y - 52, 60, 104);
    pen.fillStyle = "#c3cad6"; pen.beginPath(); pen.moveTo(x - 110, y - 24); pen.lineTo(x + 70, y - 24); pen.lineTo(x + 128, y + 2); pen.lineTo(x + 70, y + 26); pen.lineTo(x - 110, y + 26); pen.closePath(); pen.fill();
    pen.fillStyle = "#7b8698"; pen.fillRect(x - 110, y + 8, 188, 18); pen.fillStyle = "#c9744a"; pen.fillRect(x - 84, y - 24, 14, 50); pen.fillRect(x - 62, y - 24, 6, 50);
    pen.fillStyle = "#12203a"; pen.beginPath(); pen.moveTo(x + 66, y - 14); pen.lineTo(x + 98, y - 2); pen.lineTo(x + 66, y - 2); pen.closePath(); pen.fill();
    pen.fillStyle = "#ffd58a"; for (let i = 0; i < 6; i++) pen.fillRect(x - 40 + i * 16, y - 12, 8, 7);
    disc(x - 40, y - 52, 3.5, "#ff6a55"); disc(x + 20, y + 52, 3.5, "#6df0b0");
  }
  if (variant === "nebula") for (let i = 0; i < 16; i++) { const r = 4 + chance() ** 2 * 22; rock(W * chance(), H * (0.62 + chance() * 0.36), r, i % 2 ? "#3b3a4c" : "#565369"); }

  // The shine on the glass
  pen.fillStyle = "rgba(200,225,255,0.06)";
  for (const [from, wide] of [[0.14, 0.1], [0.68, 0.06]]) { pen.beginPath(); pen.moveTo(W * from, 0); pen.lineTo(W * (from + wide), 0); pen.lineTo(W * (from + wide - 0.16), H); pen.lineTo(W * (from - 0.16), H); pen.closePath(); pen.fill(); }
}

const TUDUNG = ["#223b5e", "#7d354c", "#1e5952", "#4c3563", "#8a463b", "#2a4c40", "#3a496b"];

// The upper body: a rounded block that is narrower at the waist than at the shoulders
const torso = () => shape("torso", () => {
  const made = new RoundedBoxGeometry(0.5, 0.62, 0.32, 3, 0.09), at = made.attributes.position;
  for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) * THREE.MathUtils.lerp(0.82, 1.04, (at.getY(i) + 0.31) / 0.62));
  made.computeVertexNormals();
  return made;
});

// Original hero costumes, chosen by the first word of an agent's name. Everybody else wears office clothes.
const HEROES = {
  brucewayne: { id: "brucewayne", hero: "Marshal", suit: "#202328", trim: "#17191d", plate: "#363a40", legs: "#202328", glove: "#17191d", boot: "#181a1e", belt: "#ad914f", glow: "#9ca9b5", skin: 1, hair: 0, gear: "cowl", back: "cape", mark: "chevrons" },
  clarkkent: { id: "clarkkent", hero: "Verse", suit: "#12427c", trim: "#c42c38", plate: "#245b96", legs: "#12427c", glove: "#b92532", boot: "#b92532", belt: "#c9a64b", glow: "#80b7df", skin: 0, hair: 2, gear: "none", back: "cape", mark: "columns" },
  barryallen: { id: "barryallen", hero: "Breeze", suit: "#761e28", trim: "#d5ad50", plate: "#9a2c35", legs: "#641922", glove: "#701a24", boot: "#751b25", belt: "#d5ad50", glow: "#f1c65d", skin: 2, hair: 4, gear: "speedcowl", back: "none", mark: "lines" },
  dianaprince: { id: "dianaprince", hero: "Prism", suit: "#951e2b", trim: "#d2a842", plate: "#d9b85d", legs: "#172231", glove: "#c8d0d8", boot: "#921d29", belt: "#d2a842", glow: "#f3d276", skin: 4, hair: 1, gear: "tiara", back: "shield", mark: "hexagon", feminine: true },
  arthurcurry: { id: "arthurcurry", hero: "Prospector", suit: "#a87932", trim: "#24483b", plate: "#c79b4b", legs: "#173c34", glove: "#315344", boot: "#173c34", belt: "#bc9142", glow: "#80b69b", skin: 3, hair: 3, gear: "none", back: "none", mark: "rings" },
};
export const heroOf = (name = "") => { const key = name.trim().split(/[^a-z]/i)[0].toLowerCase(); return Object.hasOwn(HEROES, key) ? HEROES[key] : null; };

// Worn metal, for armour plates
const metal = (color) => {
  const key = `metal ${color}`;
  if (!materials.has(key)) materials.set(key, new THREE.MeshPhongMaterial({ color, specular: "#9a9a9a", shininess: 38 }));
  return materials.get(key);
};

// Cloth that hangs from its top edge and gets wider towards the bottom
const cloth = (top, bottom, long, ragged = false, cape = false) => shape(`cloth${top},${bottom},${long},${ragged},${cape}`, () => {
  const made = new THREE.BoxGeometry(1, long, 0.025, cape ? 36 : 6, cape ? 10 : 6, 1), at = made.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const down = 0.5 - at.getY(i) / long, x = at.getX(i);
    const tooth = ragged ? Math.abs(Math.sin((x + 0.5) * Math.PI * 6)) * 0.075 * down ** 8 : 0;
    at.setXYZ(i, x * THREE.MathUtils.lerp(top, bottom, down), -down * long + tooth, at.getZ(i) + (cape ? (Math.cos(x * Math.PI * 10) - 1) * 0.034 * (0.25 + 0.75 * down) : Math.cos(x * Math.PI * 4) * 0.018 * down));
  }
  made.computeVertexNormals();
  return made;
});

// Each suit keeps its own silhouette and simple, original chest mark. Capes stay live so they fold in chairs.
function heroSuit(body, hero) {
  const { suit, trim, back, mark, plate, glow, id } = hero;
  const belt = hero.belt || trim, dark = `#${new THREE.Color(suit).multiplyScalar(0.52).getHexString()}`;
  const z = 0.186, lit = paint(glow, 0.22), flat = (mesh) => { mesh.rotation.x = Math.PI / 2; return mesh; };
  put(body, tube(0.105, 0.125, 0.07, 16), id === "clarkkent" ? suit : trim, 0, 0.70, 0, false); // collar
  // Narrow, bright waist bands suit the fabric heroes; the utility belt is paneled for the dark-armoured hero.
  put(body, box(0.44, id === "clarkkent" ? 0.038 : 0.062, 0.335, 0.018), id === "brucewayne" ? "#303238" : belt, 0, 0.10, 0.004, false);
  put(body, box(id === "clarkkent" ? 0.072 : 0.09, 0.058, 0.035, 0.012), metal(belt), 0, 0.10, 0.174, false);

  if (id === "brucewayne") {
    // Low-gloss overlapping chest and abdominal plates, with a broad shoulder line.
    for (const side of [-1, 1]) {
      const chest = put(body, box(0.235, 0.25, 0.052, 0.024), paint("#30343a"), side * 0.117, 0.515, 0.149);
      chest.rotation.y = side * 0.12; chest.rotation.z = side * -0.055;
      for (let i = 0; i < 3; i++) put(body, box(0.16, 0.045, 0.035, 0.012), paint("#292d32"), side * 0.072, 0.34 - i * 0.058, 0.155, false).rotation.z = side * 0.08;
      put(body, box(0.14, 0.16, 0.045, 0.02), paint("#2e3238"), side * 0.15, 0.005, 0.132, false).rotation.z = side * 0.08;
    }
    for (let i = 0; i < 5; i++) put(body, box(0.045, 0.072, 0.025, 0.008), metal("#ad914f"), -0.17 + i * 0.085, 0.10, 0.181, false);
    put(body, box(0.12, 0.07, 0.035, 0.012), metal("#c4a45a"), 0, 0.10, 0.193, false);
  }
  if (id === "clarkkent") {
    // Small embossed blue tiles give the suit a woven, scaled texture without making it bulky.
    for (const y of [0.20, 0.255, 0.31, 0.365]) for (const x of [-0.10, 0, 0.10]) {
      const tile = put(body, box(0.055, 0.027, 0.012, 0.008), paint("#1c508b"), x, y, 0.162, false);
      tile.rotation.z = x === 0 ? 0 : x * -0.45;
    }
  }
  if (id === "barryallen") {
    // Thin gold racing seams cross red segmented chest plates and continue down the flanks.
    for (const side of [-1, 1]) {
      const chest = put(body, box(0.20, 0.23, 0.043, 0.025), paint("#8a252f"), side * 0.10, 0.505, 0.153);
      chest.rotation.z = side * -0.045;
      for (let i = 0; i < 3; i++) put(body, box(0.09, 0.025, 0.018, 0.006), metal("#d5ad50"), side * 0.16, 0.43 - i * 0.085, 0.164, false).rotation.z = side * 0.12;
      put(body, box(0.045, 0.30, 0.025, 0.009), metal("#d5ad50"), side * 0.205, 0.37, 0.145, false).rotation.z = side * 0.05;
    }
  }
  if (id === "dianaprince") {
    // Fully covered red breastplate, gold channels and separate blue thigh panels over dark leggings.
    const breast = put(body, box(0.39, 0.30, 0.052, 0.026), paint("#a32230"), 0, 0.51, 0.151);
    breast.rotation.z = 0;
    put(body, box(0.38, 0.025, 0.024, 0.008), metal(plate), 0, 0.655, 0.178, false);
    for (const side of [-1, 1]) {
      put(body, box(0.025, 0.25, 0.025, 0.008), metal(plate), side * 0.185, 0.51, 0.176, false).rotation.z = side * -0.08;
      put(body, box(0.14, 0.26, 0.05, 0.02), paint("#184a70"), side * 0.125, -0.06, 0.145, false).rotation.z = side * 0.08;
      put(body, box(0.12, 0.022, 0.018, 0.006), metal(plate), side * 0.125, -0.19, 0.177, false).rotation.z = side * 0.08;
    }
    put(body, box(0.12, 0.22, 0.048, 0.018), paint("#17436a"), 0, -0.045, 0.157, false);
    // Round shield is fixed close to the back so it clears chairs and the body's joints.
    const shield = put(body, tube(0.205, 0.22, 0.052, 32), metal(plate), 0, 0.43, -0.188, false); shield.rotation.x = Math.PI / 2;
    const ring = put(body, tube(0.17, 0.17, 0.018, 32), metal("#f0d27a"), 0, 0.43, -0.222, false); ring.rotation.x = Math.PI / 2;
    const boss = put(body, box(0.085, 0.085, 0.018, 0.012), paint("#184a70"), 0, 0.43, -0.239, false); boss.rotation.z = Math.PI / 4;
  }
  if (id === "arthurcurry") {
    // Bronze scale rows on the chest, with green side ribs and back armour.
    for (let row = 0; row < 5; row++) for (const x of [-0.12, -0.06, 0, 0.06, 0.12]) {
      if (x === 0 && row > 1 && row < 4) continue;
      const scale = put(body, box(0.055, 0.042, 0.018, 0.014), metal(row % 2 ? "#c19445" : "#d1a653"), x, 0.32 + row * 0.062, 0.159, false);
      scale.rotation.z = x * -0.22;
    }
    for (const side of [-1, 1]) for (let i = 0; i < 3; i++) put(body, box(0.052, 0.19, 0.04, 0.012), paint("#24483b"), side * 0.205, 0.43 - i * 0.09, 0, false);
    for (let row = 0; row < 5; row++) for (const x of [-0.12, -0.06, 0, 0.06, 0.12]) {
      const scale = put(body, box(0.055, 0.042, 0.018, 0.014), metal(row % 2 ? "#aa7e35" : "#c09242"), x, 0.25 + row * 0.068, -0.16, false);
      scale.rotation.z = x * 0.22;
    }
  }

  if (mark === "chevrons") for (let i = 0; i < 3; i++) for (const side of [-1, 1]) put(body, box(0.115, 0.03, 0.02, 0.006), lit, side * 0.043, 0.405 + i * 0.057, 0.204, false).rotation.z = side * 0.55;
  if (mark === "columns") { [0.10, 0.17, 0.13].forEach((h, i) => put(body, box(0.034, h, 0.02, 0.006), lit, (i - 1) * 0.055, 0.42 + h / 2, 0.19, false)); put(body, box(0.19, 0.022, 0.02, 0.006), lit, 0, 0.40, 0.19, false); }
  if (mark === "lines") [0.11, 0.2, 0.11].forEach((w, i) => put(body, box(w, 0.025, 0.02, 0.008), lit, 0, 0.53 - i * 0.055, 0.204, false));
  if (mark === "hexagon") { flat(put(body, tube(0.095, 0.095, 0.02, 6), lit, 0, 0.47, 0.198, false)); flat(put(body, tube(0.055, 0.055, 0.02, 6), suit, 0, 0.47, 0.207, false)); }
  if (mark === "rings") [[0.1, lit], [0.074, suit], [0.045, lit]].forEach(([r, color], i) => flat(put(body, tube(r, r, 0.02, 24), color, 0, 0.47, 0.197 + i * 0.007, false)));

  if (back !== "cape") return null;
  const drape = live(group(body, 0, 0.665, -0.19)), cape = id === "brucewayne" ? "#15171b" : "#b92230";
  for (const side of [-1, 1]) put(body, ball(0.045, 12, 8), id === "brucewayne" ? "#25292e" : "#d33b43", side * 0.225, 0.645, -0.16, false);
  put(drape, cloth(0.56, id === "brucewayne" ? 0.88 : 0.82, id === "brucewayne" ? 1.29 : 1.27, id === "brucewayne", true), cape, 0, 0, 0);
  bake(drape);
  return drape;
}

// A thin layer that follows the skull between two heights: mask, beard or tiara. The eyes sit just in front of it.
const wrap = (head, color, top, bottom, grow, open = Math.PI * 2) => {
  const angle = (y) => Math.acos(THREE.MathUtils.clamp(y / 0.3024, -1, 1)), from = angle(top);
  const made = put(head, shape(`wrap${top},${bottom},${open}`, () => new THREE.SphereGeometry(0.28, 32, 12, Math.PI / 2 - open / 2, open, from, angle(bottom) - from)), color, 0, 0, 0, false);
  made.scale.set(0.9 * grow, 1.08 * grow, 0.92 * grow); return made;
};

// Headwear leaves the eyes and lower face readable; cowl brow pieces sit above the blink group.
function heroGear(head, { suit, trim, plate, gear }) {
  const shell = (color) => { const made = put(head, ball(0.302, 24, 18), color, 0, 0.03, -0.072); made.scale.set(0.95, 1.05, 0.88); };
  const sides = (r, color) => { for (const side of [-1, 1]) put(head, tube(r, r, 0.05, 16), color, side * 0.282, 0.02, -0.03, false).rotation.z = Math.PI / 2; };
  if (gear === "cowl") {
    shell("#202328");
    wrap(head, "#202328", 0.31, -0.045, 1.018); // half mask; the jaw stays open
    for (const side of [-1, 1]) {
      const fin = put(head, shape("cowlFin", () => new THREE.ConeGeometry(0.06, 0.27, 4)), "#25292e", side * 0.17, 0.33, -0.03, false);
      fin.rotation.z = -side * 0.1;
      put(head, box(0.07, 0.17, 0.105, 0.025), "#202328", side * 0.225, -0.04, 0.035, false); // temples stop above the jaw
    }
  }
  if (gear === "speedcowl") {
    shell(suit);
    wrap(head, suit, 0.31, -0.045, 1.018); // half mask; the jaw stays open
    for (const side of [-1, 1]) {
      put(head, box(0.075, 0.15, 0.09, 0.022), suit, side * 0.232, -0.015, 0.04, false);
      const ear = put(head, tube(0.052, 0.052, 0.045, 16), metal(plate), side * 0.282, 0.02, -0.025, false);
      ear.rotation.z = Math.PI / 2;
    }
  }
  if (gear === "tiara") {
    wrap(head, metal(plate), 0.19, 0.145, 1.075, 2.6);
    const stone = put(head, box(0.052, 0.052, 0.036, 0.012), paint("#31587b"), 0, 0.172, 0.236, false); stone.rotation.z = Math.PI / 4;
  }
}

function person(parent, { shirt, index, trousers = "#252e3a", boss = false, hero = null }) {
  const g = live(group(parent));
  const skin = SKIN[hero ? hero.skin : index % SKIN.length], hair = HAIR[hero ? hero.hair : (index * 5 + 1) % HAIR.length];
  const skinShade = `#${new THREE.Color(skin).lerp(new THREE.Color("#7a462c"), 0.18).getHexString()}`;
  // Authentic Malaysian corporate office attire:
  // 0: Men's long-sleeve dress shirt (kemeja) + team tie + slacks
  // 1: Women's Baju Kurung Moden (tunic + songket hem + modest kain) + contrasting tudung
  // 2: Men's Malaysian Batik long-sleeve shirt + slacks
  // 3: Women's corporate blazer + team blouse + slacks (tudung or neat corporate bun)
  const outfit = boss || hero ? -1 : index % 4;
  const isKurung = outfit === 1;
  const isBatik = outfit === 2;
  const isBlazer = outfit === 3;
  const isFemale = isKurung || isBlazer || Boolean(hero?.feminine);
  const hasTudung = isKurung || (isBlazer && index % 8 === 3);

  const teamCol = new THREE.Color(shirt);
  const pastelShirt = `#${teamCol.clone().lerp(new THREE.Color("#f7f9fc"), 0.72).getHexString()}`;
  const deepTeam = `#${teamCol.clone().lerp(new THREE.Color("#1b2633"), 0.48).getHexString()}`;
  const tudungCol = TUDUNG[index % TUDUNG.length];
  const blazerCol = index % 8 === 7 ? "#2c3440" : "#222e3d";
  const legCol = hero ? hero.legs : boss ? "#192434" : isKurung ? deepTeam : outfit === 2 ? "#252a32" : "#232c38";
  const shoeCol = hero ? (hero.boot || hero.suit) : boss ? "#171a1f" : isBatik ? "#3b261b" : "#1d2026";
  const topCol = hero ? hero.suit : boss ? "#1e2c40" : isBlazer ? blazerCol : outfit === 0 ? pastelShirt : shirt;
  const sleeveCol = hero ? hero.suit : boss ? "#1e2c40" : isBlazer ? blazerCol : outfit === 0 ? pastelShirt : shirt;
  const cuffCol = hero ? hero.trim : boss || isBlazer ? "#ffffff" : isKurung ? "#e8c87a" : sleeveCol;
  const lipCol = isFemale ? "#ba6660" : "#a36557";

  const legs = [-1, 1].map((side) => {
    const hip = live(group(g, side * (isKurung ? 0.11 : 0.13), 0.56, -0.01));
    put(hip, box(isKurung ? 0.21 : 0.18, 0.55, 0.18, isKurung ? 0.05 : 0.07), legCol, 0, -0.23, 0);
    const knee = live(group(hip, 0, -0.48, 0));
    put(knee, box(isKurung ? 0.19 : 0.155, 0.48, 0.165, isKurung ? 0.04 : 0.06), legCol, 0, -0.22, 0);
    // Polished Malaysian office leather shoes / court shoes
    put(knee, box(0.16, 0.10, 0.27, 0.04), shoeCol, 0, -0.49, 0.055);
    if (hero) {
      put(knee, box(0.175, 0.26, 0.185, 0.05), hero.boot || hero.suit, 0, -0.34, 0); // calf-high boots
      if (hero.id !== "clarkkent") {
        const guard = hero.id === "barryallen" ? hero.suit : hero.plate;
        put(knee, box(0.12, 0.2, 0.04, 0.018), metal(guard), 0, -0.35, 0.09, false);
        put(knee, box(0.13, 0.11, 0.06, 0.028), metal(guard), 0, -0.05, 0.08, false);
        put(hip, box(0.13, 0.24, 0.035, 0.016), metal(guard), 0, -0.2, 0.082, false);
      }
      if (hero.id === "clarkkent" || hero.id === "dianaprince") put(knee, box(0.182, 0.035, 0.192, 0.014), hero.belt, 0, -0.215, 0, false);
    }
    bake(knee); bake(hip);
    return { side, hip, knee };
  });

  // Tailored human torso & shoulders (front surface at z = +0.16)
  const body = live(group(g, 0, 0.55, 0));
  if (isBatik) {
    const bMat = batikPaint(shirt);
    put(body, torso(), bMat, 0, 0.38, 0);
    put(body, new RoundedBoxGeometry(0.54, 0.16, 0.30, 2, 0.07), bMat, 0, 0.60, 0);
  } else {
    const torsoMesh = put(body, torso(), topCol, 0, 0.38, 0);
    const shoulderWidth = hero ? (hero.feminine ? 0.51 : 0.62) : 0.54;
    if (hero) torsoMesh.scale.x = hero.feminine ? 0.97 : 1.14;
    put(body, box(shoulderWidth, 0.16, 0.30, 0.07), topCol, 0, 0.60, 0);
  }
  put(body, tube(0.082, 0.098, 0.14, 14), hasTudung ? tudungCol : skin, 0, 0.75, 0);

  const drape = hero ? heroSuit(body, hero) : null;
  if (boss) {
    // Executive navy suit jacket, crisp white collared shirt, red silk tie, gold clip, pocket square & lapels
    put(body, box(0.20, 0.39, 0.04, 0.012), "#ffffff", 0, 0.49, 0.155, false);
    put(body, box(0.066, 0.34, 0.025, 0.008), "#a6222a", 0, 0.46, 0.174, false);
    put(body, box(0.085, 0.062, 0.032, 0.01), "#a6222a", 0, 0.64, 0.172, false);
    put(body, box(0.07, 0.02, 0.028, 0.004), "#e2be67", 0, 0.48, 0.178, false); // gold tie clip
    put(body, box(0.072, 0.032, 0.02, 0.004), "#ffffff", 0.14, 0.55, 0.165, false); // pocket square
    for (const side of [-1, 1]) {
      put(body, box(0.07, 0.42, 0.036, 0.012), "#182334", side * 0.118, 0.49, 0.166, false).rotation.z = side * -0.18;
      put(body, box(0.078, 0.048, 0.03, 0.008), "#ffffff", side * 0.07, 0.68, 0.155, false).rotation.z = side * -0.32;
    }
    put(body, box(0.43, 0.052, 0.33, 0.018), "#171a1f", 0, 0.10, 0.005, false); // dress belt
  } else if (outfit === 0) {
    // Men's formal kemeja + crisp collar + team-coloured tie + leather belt & buckle
    put(body, box(0.062, 0.33, 0.024, 0.008), shirt, 0, 0.46, 0.168, false);
    put(body, box(0.082, 0.06, 0.03, 0.01), shirt, 0, 0.64, 0.166, false);
    for (const side of [-1, 1]) put(body, box(0.082, 0.05, 0.03, 0.008), "#ffffff", side * 0.072, 0.67, 0.152, false).rotation.z = side * -0.32;
    put(body, box(0.43, 0.052, 0.33, 0.018), "#1a1d22", 0, 0.10, 0.005, false);
    put(body, box(0.066, 0.046, 0.028, 0.006), "#cfd6dc", 0, 0.10, 0.168, false);
  } else if (isKurung) {
    // Women's Baju Kurung Moden: tailored longer tunic over hips + gold songket hem border
    put(body, box(0.46, 0.34, 0.35, 0.09), shirt, 0, 0.06, 0);
    put(body, box(0.47, 0.048, 0.36, 0.018), "#e8c87a", 0, -0.09, 0, false); // songket hem trim
  } else if (isBatik) {
    // Men's Malaysian Batik collar + placket + belt
    put(body, box(0.036, 0.35, 0.02, 0.005), deepTeam, 0, 0.47, 0.166, false);
    for (const side of [-1, 1]) put(body, box(0.08, 0.05, 0.03, 0.008), deepTeam, side * 0.07, 0.67, 0.152, false).rotation.z = side * -0.32;
    put(body, box(0.43, 0.052, 0.33, 0.018), "#2f1e15", 0, 0.10, 0.005, false);
    put(body, box(0.066, 0.046, 0.028, 0.006), "#e0b85c", 0, 0.10, 0.168, false);
  } else if (isBlazer) {
    // Women's corporate blazer + crisp team-coloured blouse inside + lapels
    put(body, box(0.20, 0.39, 0.04, 0.012), shirt, 0, 0.49, 0.155, false);
    for (const side of [-1, 1]) put(body, box(0.07, 0.42, 0.036, 0.012), blazerCol, side * 0.118, 0.49, 0.166, false).rotation.z = side * -0.18;
  }

  // Smooth draped tudung shawl over upper chest & shoulders (fits neatly inside arms)
  if (hasTudung) {
    const neckWrap = put(body, tube(0.13, 0.21, 0.20, 18), tudungCol, 0, 0.72, -0.01, false);
    neckWrap.scale.set(1.02, 1, 0.92);
    const shawl = put(body, shape("shawlDrape", () => new THREE.SphereGeometry(0.275, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)), tudungCol, 0, 0.53, 0.005, false);
    shawl.scale.set(1.02, 0.95, 0.72);
    const fold = `#${new THREE.Color(tudungCol).multiplyScalar(0.62).getHexString()}`;
    put(body, box(0.27, 0.03, 0.02, 0.008), fold, -0.02, 0.555, 0.19, false).rotation.z = 0.55;
    put(body, ball(0.024, 10, 8), "#e8c87a", 0.075, 0.62, 0.2, false); // gold kerongsang brooch
  }

  // Staff ID lanyard worn neatly over the front
  if (!boss && !hero) {
    const lz = hasTudung ? 0.192 : 0.172;
    for (const side of [-1, 1]) put(body, box(0.018, 0.26, 0.014, 0.005), shirt, side * 0.046, 0.49, lz, false).rotation.z = side * -0.32;
    put(body, box(0.105, 0.135, 0.018, 0.008), "#fffdf7", 0, 0.30, lz + 0.012, false);
    put(body, box(0.105, 0.028, 0.02, 0.004), shirt, 0, 0.352, lz + 0.013, false);
  }

  // Properly proportioned human head: smooth oval cranium, human eyes/brows/nose/flat lips/ears, hair or smooth tudung
  const head = live(group(body, 0, 0.97, 0));
  head.scale.set(0.64, 0.68, 0.66); // about two thirds of the shoulders, like a grown-up
  const cranium = put(head, ball(0.28, 24, 18), skin);
  cranium.scale.set(0.90, 1.08, 0.92);

  // A soft rounded sweep of hair above the forehead
  const fringe = (wide, x, y, tilt) => {
    const sweep = put(head, ball(0.1, 18, 12), hair, x, y, 0.085);
    sweep.scale.set(wide * 5, 0.55, 0.95); sweep.rotation.z = tilt;
  };
  if (hasTudung) {
    // Inner dark snowcap / anak tudung band across upper forehead
    const inner = put(head, ball(0.286, 20, 14), "#1f2329", 0, 0.055, -0.045);
    inner.scale.set(0.91, 0.96, 0.89);
    // Smooth continuous tudung hood framing the oval face (no boxy side flaps!)
    const hood = put(head, ball(0.302, 24, 18), tudungCol, 0, 0.022, -0.072);
    hood.scale.set(0.95, 1.07, 0.88);
    // Sleek folded awning arc over the forehead
    const awning = put(head, shape("tudungAwning", () => new THREE.TorusGeometry(0.228, 0.036, 10, 24, Math.PI * 0.92)), tudungCol, 0, 0.065, 0.092);
    awning.rotation.z = Math.PI * 0.04;
    awning.rotation.x = -0.32;
    awning.scale.set(1.06, 1.08, 1.15);
    // Soft chin-to-neck scarf tuck
    const chinWrap = put(head, tube(0.145, 0.175, 0.14, 18), tudungCol, 0, -0.25, -0.025, false);
    chinWrap.scale.set(1.05, 1, 0.92);
  } else {
    // Human ears flush against the sides of the head
    for (const side of [-1, 1]) {
      const ear = put(head, ball(0.052, 10, 8), skin, side * 0.246, -0.015, -0.01);
      ear.scale.set(0.38, 1.15, 0.62);
      ear.rotation.y = side * -0.15;
    }
    // Full smooth hair shell covering crown + back of skull (leaves oval face clear)
    const hairShell = put(head, ball(0.288, 22, 16), hair, 0, 0.032, -0.052);
    hairShell.scale.set(0.92, 1.04, 0.88);
    if (boss) {
      // Distinguished executive side-part sweep + neat sideburns
      fringe(0.38, 0.04, 0.265, -0.16);
      for (const side of [-1, 1]) put(head, box(0.036, 0.095, 0.06, 0.015), hair, side * 0.232, 0.035, 0.05);
    } else if (hero?.id === "clarkkent") {
      for (const side of [-1, 1]) put(head, box(0.034, 0.09, 0.058, 0.014), hair, side * 0.232, 0.035, 0.05);
      fringe(0.39, 0.035, 0.26, -0.14);
    } else if (hero?.id === "dianaprince" || hero?.id === "arthurcurry") {
      // Loose shoulder-length hair: a back fall plus two soft locks framing the face.
      const fall = put(head, box(0.44, 0.58, 0.17, 0.075), hair, 0, -0.18, -0.14);
      fall.rotation.z = hero.id === "arthurcurry" ? -0.025 : 0.02;
      for (const side of [-1, 1]) {
        const lock = put(head, ball(0.115, 14, 10), hair, side * 0.22, -0.115, -0.005);
        lock.scale.set(0.62, 2.0, 0.76);
        lock.rotation.z = side * 0.055;
        const strand = put(head, box(0.065, 0.39, 0.085, 0.028), hair, side * 0.21, -0.225, 0.01);
        strand.rotation.z = side * -0.08;
      }
      if (hero.id === "dianaprince") {
        fringe(0.30, 0.075, 0.242, -0.2);
        fringe(0.22, -0.10, 0.245, 0.16);
      } else {
        fringe(0.36, -0.015, 0.253, 0.06);
      }
    } else if (isBlazer) {
      // Sleek women's corporate hairstyle: parted side-swept bangs + smooth back hair + low chignon bun
      fringe(0.26, 0.09, 0.235, -0.28);
      fringe(0.24, -0.1, 0.235, 0.28);
      put(head, box(0.45, 0.26, 0.18, 0.08), hair, 0, -0.10, -0.17);
      put(head, ball(0.115, 14, 10), hair, 0, -0.08, -0.285);
    } else {
      // Neat men's corporate cuts + sideburns
      for (const side of [-1, 1]) put(head, box(0.034, 0.09, 0.058, 0.014), hair, side * 0.232, 0.035, 0.05);
      const style = hero ? -1 : index % 3;
      if (style === 0) fringe(0.38, 0.045, 0.262, -0.16);
      if (style === 1) fringe(0.38, -0.045, 0.265, 0.16);
      if (style === 2) fringe(0.4, 0, 0.272, 0);
    }
  }

  // Human eyes (white sclera + dark iris + catchlight + lash line), grouped for blinking
  const eyes = live(group(head, 0, 0.03, 0));
  for (const side of [-1, 1]) {
    const sclera = put(eyes, ball(0.045, 12, 8), "#ffffff", side * 0.094, 0, 0.246, false);
    sclera.scale.set(1.16, 0.55, 0.26); sclera.rotation.y = side * 0.24;
    const iris = put(eyes, ball(0.02, 10, 8), "#1f1916", side * 0.095, 0, 0.256, false);
    iris.scale.set(1, 1, 0.28); iris.rotation.y = side * 0.24;
    const glint = put(eyes, ball(0.008, 8, 6), "#ffffff", side * 0.095 + 0.007, 0.005, 0.262, false);
    glint.scale.set(1, 1, 0.25);
    const lid = put(eyes, box(0.092, 0.014, 0.014, 0.005), "#1b1614", side * 0.094, 0.023, 0.252, false);
    lid.rotation.y = side * 0.24; lid.rotation.z = side * -0.07;
  }
  // Eyebrows
  const masked = hero?.gear === "cowl" || hero?.gear === "speedcowl";
  if (!masked) for (const side of [-1, 1]) {
    const brow = put(head, box(0.10, 0.018, 0.015, 0.006), hair, side * 0.096, 0.098, 0.245, false);
    brow.rotation.y = side * 0.24; brow.rotation.z = side * -0.07;
  }
  // Subtle sculpted human nose (no muzzle/snout)
  const bridge = put(head, box(0.030, 0.076, 0.036, 0.013), masked ? hero.suit : skinShade, 0, -0.032, 0.257, false);
  bridge.rotation.x = -0.15;
  const noseTip = put(head, ball(0.019, 10, 8), skinShade, 0, -0.068, 0.264, false);
  noseTip.scale.set(1.02, 0.76, 0.68);
  // Small flat human mouth (natural lips, no protruding torus)
  put(head, box(0.082, 0.014, 0.012, 0.005), lipCol, 0, -0.132, 0.236, false);
  put(head, box(0.064, 0.013, 0.012, 0.005), lipCol, 0, -0.143, 0.235, false);
  for (const side of [-1, 1]) {
    const corner = put(head, box(0.018, 0.011, 0.01, 0.004), lipCol, side * 0.042, -0.128, 0.232, false);
    corner.rotation.z = side * 0.26; corner.rotation.y = side * 0.22;
  }
  if (hero?.id === "arthurcurry") {
    wrap(head, hair, -0.095, -0.302, 1.022, Math.PI * 1.15); // beard along the jaw, lips showing
    const chin = put(head, ball(0.12, 16, 12), hair, 0, -0.262, 0.1); chin.scale.set(1.05, 0.95, 0.82);
    for (const side of [-1, 1]) put(head, box(0.07, 0.022, 0.02, 0.009), hair, side * 0.036, -0.105, 0.246, false).rotation.z = side * -0.25; // moustache
  }
  // Neat corporate spectacles for some staff
  if (!hero && index % 5 === 2) {
    for (const side of [-1, 1]) {
      const frame = put(head, shape("glasses", () => new THREE.TorusGeometry(0.064, 0.006, 6, 18)), "#262a30", side * 0.095, 0.03, 0.278, false);
      frame.scale.set(1.12, 0.84, 1);
      put(head, box(0.01, 0.01, 0.24, 0.003), "#262a30", side * 0.175, 0.034, 0.155, false);
    }
    put(head, box(0.052, 0.01, 0.01, 0.003), "#262a30", 0, 0.036, 0.278, false);
  }

  if (hero) heroGear(head, hero);

  // Proper tailored long sleeves with office cuffs & human-proportioned hands
  const arm = (side) => {
    const shoulderX = hero ? (hero.feminine ? 0.275 : 0.33) : 0.285;
    const shoulder = live(group(body, side * shoulderX, 0.56, 0));
    put(shoulder, pill(0.068, 0.20), sleeveCol, 0, -0.14, 0);
    const elbow = live(group(shoulder, 0, -0.29, 0));
    put(elbow, pill(0.058, 0.16), sleeveCol, 0, -0.11, 0);
    put(elbow, tube(0.060, 0.060, 0.042, 12), cuffCol, 0, -0.205, 0, false);
    put(elbow, box(0.065, 0.145, 0.095, 0.03), hero ? hero.glove : skin, 0, -0.275, 0); // palm and fingers
    const thumb = put(elbow, ball(0.022, 10, 8), hero ? hero.glove : skin, -side * 0.035, -0.27, 0.033);
    thumb.scale.set(1, 1.8, 1); thumb.rotation.x = -0.4;
    if (hero && hero.id !== "clarkkent") {
      const armPlate = hero.id === "brucewayne" ? paint("#30343a") : metal(hero.plate);
      if (hero.id === "dianaprince" || hero.id === "arthurcurry") {
        const cap = put(shoulder, box(0.17, 0.11, 0.15, 0.035), armPlate, side * 0.012, 0.005, 0.004);
        cap.rotation.z = side * -0.08;
        if (hero.id === "arthurcurry") for (let i = 0; i < 3; i++) put(shoulder, box(0.05, 0.035, 0.018, 0.01), metal("#d0a14d"), side * (-0.045 + i * 0.045), 0.025, 0.085, false);
      } else {
        const cap = put(shoulder, ball(hero.id === "barryallen" ? 0.082 : 0.105, 14, 10), armPlate, side * 0.012, 0.0, 0); cap.scale.set(1, 0.78, 1.08);
        if (hero.id === "barryallen") put(shoulder, box(0.12, 0.022, 0.016, 0.006), metal(hero.belt), side * 0.012, 0.0, 0.077, false).rotation.z = side * 0.16;
      }
      if (hero.id !== "barryallen") for (let i = 0; i < 2; i++) put(shoulder, box(0.145, 0.05, 0.16, 0.02), armPlate, side * 0.008, -0.095 - i * 0.055, 0, false);
      if (hero.id === "dianaprince") {
        put(elbow, box(0.13, 0.14, 0.14, 0.03), metal("#c8d0d8"), 0, -0.11, 0);
        for (const y of [-0.06, -0.17]) put(elbow, tube(0.067, 0.067, 0.035, 12), metal("#e1e4e8"), 0, y, 0, false);
      } else {
        put(elbow, box(0.135, 0.15, 0.14, 0.03), armPlate, 0, -0.11, 0);
        put(elbow, box(0.142, 0.022, 0.147, 0.008), metal(hero.id === "barryallen" ? hero.belt : hero.plate), 0, -0.06, 0, false);
      }
    }
    bake(elbow); bake(shoulder);
    return { shoulder, elbow };
  };
  let skirt = null;
  if (isKurung) {
    skirt = live(put(g, shape("kain", () => new THREE.CylinderGeometry(0.23, 0.27, 0.88, 20)), legCol, 0, 0.58, -0.005));
    skirt.scale.z = 0.68;
  }
  const made = { g, body, head, eyes, legs, skirt, drape, left: arm(-1), right: arm(1) };
  bake(eyes); bake(head); bake(body);
  legsTo(made, 0);
  return made;
}
// 0 sits, 1 stands. "swing" is the step while walking.
function legsTo({ body, legs, skirt, drape }, stand, swing = 0) {
  const rise = RISE * stand + (swing ? 0.015 * Math.max(0, 1 - Math.abs(swing) / STRIDE) : 0); // highest as the legs pass
  body.position.y = 0.55 + rise;
  const covered = Boolean(skirt) && stand > 0.75; // sitting, the knees must not poke through the kain
  if (skirt) { skirt.visible = covered; skirt.position.y = body.position.y - 0.44; }
  // Sitting, a cape folds up above the seat. Walking, it lifts a little.
  if (drape) { drape.scale.y = 0.58 + 0.42 * stand; drape.rotation.x = 0.05 + Math.abs(swing) * 0.5; }
  for (const { side, hip, knee } of legs) {
    const s = swing * side * (covered ? 0.45 : 1); // small steps in a kain
    hip.position.y = 0.56 + rise;
    hip.rotation.x = (-Math.PI / 2) * (1 - stand) + s;
    knee.rotation.x = (Math.PI / 2) * (1 - stand) + Math.max(0, s) * 0.9;
  }
}

function chair(parent, color) {
  const g = live(group(parent)), metal = "#3a3f44";
  put(g, box(0.76, 0.12, 0.7, 0.06), color, 0, 0.43, -0.02);
  put(g, box(0.68, 0.72, 0.1, 0.05), color, 0, 0.94, -0.42);
  put(g, box(0.1, 0.34, 0.07, 0.03), metal, 0, 0.56, -0.46);
  for (const side of [-1, 1]) { put(g, box(0.07, 0.05, 0.4, 0.02), metal, side * 0.42, 0.72, -0.1); put(g, box(0.05, 0.28, 0.06, 0.02), metal, side * 0.42, 0.58, -0.16); }
  put(g, tube(0.04, 0.04, 0.3, 8), metal, 0, 0.24, 0);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, foot = put(g, box(0.36, 0.04, 0.06, 0.02), metal, Math.cos(a) * 0.18, 0.1, Math.sin(a) * 0.18);
    foot.rotation.y = -a;
    put(g, ball(0.045, 8, 6), "#22262a", Math.cos(a) * 0.35, 0.05, Math.sin(a) * 0.35);
  }
  bake(g);
  return g;
}

function plant(parent, x, z, size = 1) {
  const g = group(parent, x, 0, z);
  put(g, tube(0.29, 0.22, 0.5), "#3a465c", 0, 0.25, 0); put(g, tube(0.275, 0.27, 0.05), paint("#7dffc0", 0.7), 0, 0.42, 0, false);
  for (let i = 0; i < 9; i++) {
    const leaf = put(g, ball(0.2, 10, 8), i % 2 ? "#4f8f60" : "#6aa876", Math.cos(i * 0.9) * 0.2, 0.8 + (i % 3) * 0.26, Math.sin(i * 0.9) * 0.2);
    leaf.scale.set(0.5, 1.8, 0.5);
    leaf.rotation.set(Math.sin(i * 0.9) * 0.6, 0, -Math.cos(i * 0.9) * 0.6);
  }
  g.scale.setScalar(size);
}

// A snooker cue held by a person. It lives in the room, so that it can lie along the shot.
function stick(parent) {
  const g = live(group(parent)); g.visible = false;
  put(g, tube(0.017, 0.026, 0.55, 10), "#2b1a12", 0, -0.575, 0, false); // ebony butt
  put(g, tube(0.009, 0.017, 1.15, 10), "#d9b383", 0, 0.275, 0, false); // ash shaft
  put(g, tube(0.009, 0.009, 0.025, 10), "#efe9da", 0, 0.855, 0, false); put(g, tube(0.009, 0.009, 0.014, 10), "#2f6d9c", 0, 0.874, 0, false);
  return g;
}
// A DualSense-style PS5 controller built from simple shapes.
function controller(parent, ledColor = "#33a8ff") {
  const g = live(group(parent));
  put(g, box(0.16, 0.042, 0.105, 0.016), "#f3f6fa", 0, 0, 0, false);
  put(g, box(0.078, 0.044, 0.056, 0.008), "#1c2026", 0, 0.004, -0.012, false); // touchpad
  put(g, box(0.086, 0.012, 0.012, 0.004), paint(ledColor, 0.85), 0, 0.022, -0.036, false); // lightbar
  for (const side of [-1, 1]) {
    const grip = put(g, box(0.052, 0.046, 0.115, 0.018), "#f3f6fa", side * 0.088, -0.008, 0.044, false);
    grip.rotation.y = side * -0.26;
    const tip = put(g, box(0.044, 0.042, 0.048, 0.014), "#1d2128", side * 0.099, -0.012, 0.086, false);
    tip.rotation.y = side * -0.26;
    put(g, tube(0.014, 0.014, 0.02, 10), "#1c2026", side * 0.034, 0.026, 0.024, false); // analog stick
  }
  bake(g);
  return g;
}
// Draws the PS5 TV screen: calm blue home screen when idle, lively 2-player football match when playing.
function drawPs5Screen(canvas, active, t = 0) {
  const pen = canvas.getContext("2d"), W = canvas.width, H = canvas.height;
  if (!active) {
    const bg = pen.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#07152e"); bg.addColorStop(0.55, "#0d2859"); bg.addColorStop(1, "#071733");
    pen.fillStyle = bg; pen.fillRect(0, 0, W, H);
    pen.strokeStyle = "rgba(85, 185, 255, 0.35)"; pen.lineWidth = 4;
    pen.beginPath(); pen.moveTo(0, H * 0.72); pen.bezierCurveTo(W * 0.3, H * 0.45, W * 0.7, H * 0.88, W, H * 0.56); pen.stroke();
    pen.fillStyle = "#e8f4ff"; pen.font = "bold 36px 'Segoe UI', sans-serif"; pen.textAlign = "center"; pen.textBaseline = "middle";
    pen.fillText("PS5", W / 2, H * 0.44);
    pen.fillStyle = "#7ec8ff"; pen.font = "600 13px 'Segoe UI', sans-serif";
    pen.fillText("PRESS TO PLAY", W / 2, H * 0.67);
    return;
  }
  // Live 2-player football match on screen
  pen.fillStyle = "#1b7a3f"; pen.fillRect(0, 0, W, H);
  pen.fillStyle = "#228b49";
  for (let i = 0; i < 8; i += 2) pen.fillRect(i * (W / 8), 22, W / 8, H - 22);
  pen.strokeStyle = "rgba(255,255,255,0.75)"; pen.lineWidth = 2;
  pen.strokeRect(10, 26, W - 20, H - 34);
  pen.beginPath(); pen.moveTo(W / 2, 26); pen.lineTo(W / 2, H - 8); pen.stroke();
  pen.beginPath(); pen.arc(W / 2, 26 + (H - 34) / 2, 18, 0, Math.PI * 2); pen.stroke();
  pen.strokeRect(10, 56, 22, H - 94); pen.strokeRect(W - 32, 56, 22, H - 94);
  // Top match HUD bar
  pen.fillStyle = "#101826"; pen.fillRect(0, 0, W, 22);
  const p1 = Math.floor(t / 11) % 5, p2 = Math.floor((t + 4.5) / 13) % 5;
  pen.font = "bold 12px 'Segoe UI', sans-serif"; pen.textBaseline = "middle";
  pen.fillStyle = "#59b8ff"; pen.textAlign = "left"; pen.fillText(`P1  ${p1}`, 12, 11);
  pen.fillStyle = "#ffffff"; pen.textAlign = "center"; pen.fillText("PS5 LIVE", W / 2, 11);
  pen.fillStyle = "#ff7866"; pen.textAlign = "right"; pen.fillText(`${p2}  P2`, W - 12, 11);
  // Moving players (blue team vs red team) + zooming ball
  const cy = 26 + (H - 34) / 2;
  const bx = W / 2 + Math.sin(t * 2.1) * (W * 0.34) + Math.sin(t * 4.7) * 14;
  const by = cy + Math.cos(t * 2.6) * (H * 0.28);
  const drawMan = (x, y, col) => {
    pen.fillStyle = "rgba(0,0,0,0.3)"; pen.beginPath(); pen.ellipse(x, y + 7, 6, 3, 0, 0, Math.PI * 2); pen.fill();
    pen.fillStyle = col; pen.beginPath(); pen.arc(x, y, 6.5, 0, Math.PI * 2); pen.fill();
    pen.strokeStyle = "#ffffff"; pen.lineWidth = 1.5; pen.stroke();
  };
  for (let i = 0; i < 3; i++) {
    drawMan(42 + i * 54 + Math.sin(t * 2.3 + i * 1.7) * 26, cy + Math.sin(t * 1.9 + i * 2.1) * 32, "#2f95ff");
    drawMan(W - 42 - i * 54 + Math.cos(t * 2.5 + i * 1.5) * 26, cy + Math.cos(t * 2.1 + i * 1.8) * 32, "#ff5544");
  }
  pen.fillStyle = "rgba(255,255,255,0.45)"; pen.beginPath(); pen.arc(bx - Math.cos(t * 2.1) * 9, by + Math.sin(t * 2.6) * 7, 3.2, 0, Math.PI * 2); pen.fill();
  pen.fillStyle = "#ffffff"; pen.beginPath(); pen.arc(bx, by, 4.8, 0, Math.PI * 2); pen.fill();
  pen.strokeStyle = "#182026"; pen.lineWidth = 1.2; pen.stroke();
  if (Math.abs(bx - W / 2) > W * 0.36 && (t % 3.5) < 0.7) {
    pen.fillStyle = "rgba(16, 24, 38, 0.82)"; pen.fillRect(W / 2 - 54, cy - 16, 108, 32);
    pen.fillStyle = "#ffd452"; pen.font = "bold 20px 'Segoe UI', sans-serif"; pen.textAlign = "center"; pen.fillText("GOAL!", W / 2, cy + 1);
  }
}
// The ball physics, in places on the table: x along it, z across, 0 in the middle
const R = 0.043, SLOW = 0.55, HX = TABLE.w / 2 - 0.17, HZ = TABLE.d / 2 - 0.17;
const POCKETS = [-1, 0, 1].flatMap((x) => [-1, 1].map((z) => [x * HX, z * HZ]));
// Moves the balls for "dt" seconds: cloth slows them, cushions and other balls bounce them, pockets take them.
export function rollBalls(balls, dt) {
  const potted = [], steps = Math.max(1, Math.ceil(dt / 0.006)), h = dt / steps;
  for (let n = 0; n < steps; n++) {
    for (const b of balls) {
      const speed = Math.hypot(b.vx, b.vz);
      if (!b.on || !speed) continue;
      const keep = Math.max(0, speed - (SLOW + speed * 0.25) * h) / speed;
      b.vx *= keep; b.vz *= keep; b.x += b.vx * h; b.z += b.vz * h;
      if (POCKETS.some(([x, z]) => Math.hypot(b.x - x, b.z - z) < 0.105)) { b.on = false; b.vx = b.vz = 0; potted.push(b); continue; }
      if (Math.abs(b.x) > HX - R) { b.x = Math.sign(b.x) * (HX - R); b.vx *= -0.75; b.vz *= 0.95; }
      if (Math.abs(b.z) > HZ - R) { b.z = Math.sign(b.z) * (HZ - R); b.vz *= -0.75; b.vx *= 0.95; }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      if (!a.on || !b.on) continue;
      const dx = b.x - a.x, dz = b.z - a.z, far = Math.hypot(dx, dz);
      if (far >= R * 2 || !far) continue;
      const ux = dx / far, uz = dz / far, apart = (R * 2 - far) / 2, push = ((a.vx - b.vx) * ux + (a.vz - b.vz) * uz) * 0.975;
      a.x -= ux * apart; a.z -= uz * apart; b.x += ux * apart; b.z += uz * apart;
      if (push > 0) { a.vx -= push * ux; a.vz -= push * uz; b.vx += push * ux; b.vz += push * uz; }
    }
  }
  return potted;
}
// Which way to send the white ball (the first one): the easiest pot, not always hit cleanly
export function chooseShot(balls, colour, random = Math.random) {
  const white = balls[0], reds = balls.filter((b) => b.on && b.value === 1), list = !colour && reds.length ? reds : balls.filter((b) => b.on && b.value > 1);
  let best = null;
  for (const target of list) for (const [px, pz] of POCKETS) {
    const out = Math.hypot(px - target.x, pz - target.z) || 1, ox = (px - target.x) / out, oz = (pz - target.z) / out;
    const gx = target.x - ox * R * 2, gz = target.z - oz * R * 2, way = Math.hypot(gx - white.x, gz - white.z) || 1;
    const ux = (gx - white.x) / way, uz = (gz - white.z) / way, cut = ux * ox + uz * oz;
    if (cut < 0.3) continue;
    const worth = cut * 1.5 - (way + out) * 0.25 + random() * 0.5 + (colour ? target.value * 0.05 : 0);
    if (!best || worth > best.worth) best = { worth, ux, uz, value: target.value, speed: Math.sqrt((1 + 2 * 0.9 * out) / (cut * cut) + 2 * 0.9 * way) };
  }
  if (!best) { // no clear pot: roll to the nearest ball
    const near = [...list].sort((a, b) => Math.hypot(a.x - white.x, a.z - white.z) - Math.hypot(b.x - white.x, b.z - white.z))[0] || { x: 0, z: 0 };
    const way = Math.hypot(near.x - white.x, near.z - white.z) || 1;
    best = { ux: (near.x - white.x) / way, uz: (near.z - white.z) / way, speed: 1.4 + way * 0.5, value: near.value };
  }
  const off = (random() - 0.5) * 0.03, c = Math.cos(off), n = Math.sin(off);
  return { ux: best.ux * c - best.uz * n, uz: best.ux * n + best.uz * c, value: best.value, speed: Math.min(3.8, Math.max(0.8, best.speed * (0.95 + random() * 0.2))) };
}
// White first, then six reds (1 point) and the colours (their points)
const BALLS = [["#f7f4ea", 0, -0.9, 0.15], ...[[0, 0], [1, -0.5], [1, 0.5], [2, -1], [2, 0], [2, 1]].map(([row, at]) => ["#c3102f", 1, 0.62 + row * 0.078, at * 0.088]),
  ["#f2c522", 2, -0.8, -0.35], ["#13713c", 3, -0.8, 0.45], ["#75451f", 4, -0.8, 0.05], ["#1c4fb5", 5, 0, 0], ["#e887ad", 6, 0.48, 0], ["#0e1012", 7, 1.28, 0]].map(([color, value, x, z]) => ({ color, value, at: [x, z] }));

// The plan of a space headquarters. In the middle of it: a command hall with eight sides. A round table stands in its centre and the
// consoles stand in rings around it, all facing it; the lead has the platform under the big screen. A bridge leads to the rec deck,
// the training room, the teleport bay and the wing with toilet and med bay. The promenade in front leads to the captain's bridge
// (the user's room) and the pantry with all food and supplies, and behind those are the hangar and the target range.
export function layout(agents, leadId, teamOf, order) {
  const lead = agents.find((a) => a.id === leadId) || null;
  const teams = new Map();
  for (const agent of agents) if (agent !== lead) teams.set(teamOf(agent.name), [...(teams.get(teamOf(agent.name)) || []), agent]);
  const blocks = [...teams].sort((a, b) => order(a[0]) - order(b[0]))
    .flatMap(([name, list]) => Array.from({ length: Math.ceil(list.length / 7) }, (_, i) => ({ name, list: list.slice(i * 7, i * 7 + 7) })));
  const flat = blocks.flatMap((block) => block.list.map((agent) => ({ agent, name: block.name })));
  // Rings of consoles: angles from the middle of the hall. The place at the back corner is the lead's.
  const slots = [], turn = Math.PI / 4, LEAD_AT = -3 * turn;
  let far = 5.1;
  for (const k of [-2, 4, -1, 3, 0, 2, 1]) slots.push([far, k * turn]);
  while (slots.length < flat.length) {
    far += 3.3;
    const n = Math.floor((2 * Math.PI * (far - 1.5)) / 2.95);
    for (let i = 0; i < n; i++) slots.push([far, LEAD_AT + ((i + 0.5) / n) * Math.PI * 2]);
  }
  const A = far + HALL, cut = A * 0.525; // half the width of the hall, and how much its corners are cut
  const width = Math.max(2 * LOWER, 2 * A + DECK), depth = 2 * A + PROM + FORE + SOUTH, northEdge = -depth / 2;
  const mainSouth = northEdge + 2 * A, cn = mainSouth + PROM, fz0 = cn + FORE, fz1 = fz0 + SOUTH;
  const hall = { x: -width / 2 + A, z: northEdge + A, half: A, cut, side: A - cut, corner: (2 * A - cut) / Math.SQRT2 }, mid = hall.x;
  const ring = ([r, a]) => ({ x: hall.x + Math.cos(a) * r, z: hall.z + Math.sin(a) * r, face: Math.atan2(-Math.cos(a), -Math.sin(a)), table: true });
  const ends = slots.map(ring), seats = new Map(), tables = ends.map((s) => ({ x: s.x + Math.sin(s.face) * 0.95, z: s.z + Math.cos(s.face) * 0.95, w: 2.2, d: 1.1, face: s.face }));
  flat.forEach(({ agent }, i) => seats.set(agent.id, ends[i]));
  const free = ends.slice(flat.length);
  if (lead) seats.set(lead.id, { ...ring([5.1, LEAD_AT]), table: false });
  const recWest = width / 2 - 21.1, right = width / 2;
  // Open space between the decks: nobody walks there
  const voids = [[mid + A, recWest, northEdge, hall.z - 1.8], [mid + A, recWest, hall.z + 1.8, mainSouth], [18.5, right, cn, fz0]];
  if (width > 2 * LOWER) voids.push([-right, -LOWER, cn, fz1], [LOWER, right, fz0, fz1]);
  const room = { w: 5.9, d: FORE, x: -LOWER + 2.95, z: cn + FORE / 2, door: [cn + 4.7, cn + 6.2] };
  const px = right - WING / 2;
  const toilet = { w: WING, d: WC, x: px, z: northEdge + WC / 2, door: [px - 0.2, px + 1.2], stalls: [-0.37, 0.8, 1.97].map((dx) => px + dx) };
  const med = [6.4, 8.3, 10.2, 12.1].map((dz) => ({ x: right - 1.15, z: northEdge + dz })), medBay = { x: right - 1.6, z: northEdge + 9.8, w: 3.1, d: 9.9, cabinet: { x: right - 0.55, z: northEdge + 13.9, w: 0.7, d: 1.4 } };
  const zone = recWest + 3.6, tx = right - 9.5; // the rec deck, and the training room with the teleport bay in front of it
  const games = { snooker: { x: zone, z: northEdge + 3.4 }, cards: { x: zone, z: mainSouth - 4.6 }, football: { x: zone, z: mainSouth - 1.7 }, ps5: { x: zone, z: northEdge + 8.1 } };
  // The pantry: along the back wall a counter, a fridge, cold drinks, fresh food and five tall racks; then low shelves, pallets and tables
  const rack = (x, name, color, tiers) => ({ x, w: 2.65, name, color, tiers }), row = (x, dz, name, color, tiers) => ({ x, z: cn + dz, w: 3.2, d: 0.85, name, color, tiers });
  const pantry = {
    x: 4.75, z: cn + FORE / 2, w: 27.5, d: FORE, door: [cn + 4.3, cn + 6.3],
    bar: { x: -6.3, w: 4.2 }, fridge: { x: -3.25 }, chiller: { x: -0.7 }, fresh: { x: 2.4 }, water: { x: -8.6, z: cn + 2.6 },
    racks: [
      rack(5.2, "RICE & CEREAL", "#b8862c", ["sacks", "sacks", "boxes", "boxes"]), rack(7.95, "CANNED FOOD", "#a8433a", ["cans", "cans", "jars", "cans"]),
      rack(10.7, "SAUCES & SPREADS", "#3d7d5a", ["jars", "cans", "jars", "jars"]), rack(13.45, "CLEANING", "#2f7f93", ["rolls", "sprays", "rolls", "sprays"]),
      rack(16.2, "FIRST AID & TOOLS", "#4d5f8c", ["crates", "crates", "medicine", "medicine"]),
    ],
    rows: [
      row(6.9, 3.5, "NOODLES", "#c9793f", ["cups", "cups", "cups"]), row(11.1, 3.5, "SNACKS", "#2f6fa8", ["snacks", "snacks", "snacks"]), row(15.3, 3.5, "OFFICE SUPPLIES", "#4d5f8c", ["crates", "rolls", "boxes"]),
      row(6.9, 5.9, "FRUIT & VEG", "#3d8c4a", ["fruit", "fruit", "fruit"]), row(11.1, 5.9, "BISCUITS", "#a34a68", ["boxes", "snacks", "boxes"]), row(15.3, 5.9, "SPACE RATIONS", "#c9793f", ["crates", "cans", "sacks"]),
    ],
    stock: [[17.75, cn + 3.3, 1.1, 1.4], [17.75, cn + 5.6, 1.1, 1.4]],
    tables: [-5.5, -1.5, 2.5].map((x) => ({ x, z: cn + 5.2 })),
  };
  // Free time: "gym" is the training room, "karaoke" the teleport bay, "golf" the hangar with the ship and "dart" the target range
  const gz = northEdge + 0.8, pz = northEdge + 12.2, ship = { x: -3.4, z: fz0 + 3.3 }, pod = { x: -15.6, z: fz0 + 3.4 };
  const fun = {
    gym: { x: tx, z: northEdge + 3.9, w: 7, d: 7.4,
      solid: [[tx - 2.2, gz + 1.2, 0.9, 1.9], [tx + 0.6, gz + 2.6, 1.3, 0.6], [tx - 2.0, gz + 4.4, 1.1, 0.7], [tx + 2.6, gz + 4.2, 0.4, 1.6]],
      spots: [{ x: tx - 2.2, z: gz + 3.1, look: { x: tx - 2.2, z: gz + 1.2 } }, { x: tx + 0.6, z: gz + 3.6, look: { x: tx + 0.6, z: gz + 2.6 } }, { x: tx - 2.0, z: gz + 5.6, look: { x: tx - 2.0, z: gz + 4.4 } }] },
    karaoke: { x: tx, z: pz, w: 7, d: 7,
      solid: [[tx, pz - 2.7, 5.6, 0.7]],
      spots: [-1.75, 1.75].map((dx) => ({ x: tx + dx, z: pz + 0.1, look: { x: tx + dx * 0.4, z: pz + 6 } })) },
    golf: { x: (6.7 - LOWER) / 2, z: fz0 + SOUTH / 2, w: LOWER + 6.7, d: SOUTH, ship, pod,
      solid: [[ship.x, ship.z, 1.8, 5.6], [ship.x, ship.z - 0.9, 7.4, 2], [pod.x, pod.z, 2.8, 2.8], [5.2, fz0 + 1, 1.6, 1.2]],
      spots: [-1, 1].map((side) => ({ x: ship.x + side * 1.6, z: ship.z + 1.7, look: { x: ship.x, z: ship.z + 1.5 } })) },
    dart: { x: (LOWER + 6.7) / 2, z: fz0 + SOUTH / 2, w: LOWER - 6.7, d: SOUTH, targets: [1.5, 3.7, 5.9].map((dz) => ({ x: 8.2, z: fz0 + dz })),
      solid: [...[1.5, 3.7, 5.9].map((dz) => [8.2, fz0 + dz, 0.4, 0.8]), [19.3, fz0 + 2.2, 0.6, 2.6]],
      spots: [{ x: 15.2, z: fz0 + 2.6, look: { x: 8.2, z: fz0 + 1.5 } }, { x: 15.2, z: fz0 + 4.8, look: { x: 8.2, z: fz0 + 5.9 } }] },
  };
  const printer = { x: hall.x + (hall.corner - 0.75) / Math.SQRT2, z: hall.z - (hall.corner - 0.75) / Math.SQRT2, face: -turn };
  return { width, depth, mainSouth, cn, fz0, fz1, mid, hall, recWest, voids, med, printer, seats, free, tables, lead, room, toilet, pantry, games, fun, medBay,
    starMap: { x: room.x - 1.5, z: cn + 6.6 }, you: { x: room.x - 1.6, z: cn + 3.7, face: Math.PI / 2 }, meets: [{ x: hall.x, z: hall.z, rx: 2.35, rz: 2.35 }, { x: 9.5, z: cn - PROM / 2, rx: 1, rz: 0.85 }] };
}
// The eight corners of the command hall, and the four cut corners themselves: [middle x, middle z, turn]
const hallShape = ({ x, z, half: a, side: s }) => [[-s, -a], [s, -a], [a, -s], [a, s], [s, a], [-s, a], [-a, s], [-a, -s]].map(([dx, dz]) => [x + dx, z + dz]);
const hallCorners = ({ x, z, half, cut }) => [[-1, -1], [1, 1], [1, -1], [-1, 1]].map(([sx, sz]) => [x + sx * (half - cut / 2), z + sz * (half - cut / 2), sx * sz * (Math.PI / 4)]);
// Where people stand or sit in their free time. "sit" ones have a stool, sofa or toilet under them.
export function places({ toilet, pantry, games, fun }) {
  const round = ({ x, z }, far) => [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dz]) => ({ x: x + dx * far, z: z + dz * far, look: { x, z }, sit: true }));
  const back = toilet.z - toilet.d / 2, north = pantry.z - pantry.d / 2;
  return {
    stalls: toilet.stalls.map((x) => ({ x, z: back + 0.6, look: { x, z: back + 9 }, sit: true })),
    sink: { x: toilet.x - 1.55, z: back + 2.05, look: { x: toilet.x - 9, z: back + 2.05 } },
    counter: [-1.5, -0.5, 0.5, 1.5].map((dx) => ({ x: pantry.bar.x + dx, z: north + 1.55, look: { x: pantry.bar.x + dx, z: north } })),
    pantry: pantry.tables.flatMap((t) => round(t, 0.98)), cards: round(games.cards, 0.98), gym: fun.gym.spots, karaoke: fun.karaoke.spots, golf: fun.golf.spots, dart: fun.dart.spots,
    snooker: [-1, 1].map((side) => ({ x: games.snooker.x + side * 2.4, z: games.snooker.z, look: games.snooker })),
    football: [-1, 1].map((side) => ({ x: games.football.x, z: games.football.z + side * 0.78, look: games.football })),
    ps5: [-0.44, 0.44].map((dx, seat) => ({ x: games.ps5.x + dx, z: games.ps5.z + 0.54, look: { x: games.ps5.x + dx, z: games.ps5.z - 1.05 }, sit: true, seat })),
    // In front of the fridges, the racks and the low shelves
    snack: [...[pantry.chiller, pantry.fresh, ...pantry.racks].map(({ x }) => ({ x, z: north + 1.65, look: { x, z: north } })), ...pantry.rows.slice(0, 2).map(({ x, z }) => ({ x: x - 0.6, z: z + 1.05, look: { x: x - 0.6, z } })), ...pantry.rows.slice(3).map(({ x, z }) => ({ x: x + 0.6, z: z + 1.05, look: { x: x + 0.6, z } }))],
  };
}
// Where the boss stands to watch a group: next to it, never in the way of the furniture
export function lookouts({ pantry, games: { snooker, cards, football, ps5 } }) {
  const near = (look, dx, dz) => ({ x: look.x + dx, z: look.z + dz, look });
  return {
    snooker: near(snooker, 0, 1.75), cards: near(cards, -1.95, 0), football: near(football, -1.45, 0), ps5: near(ps5, 1.65, -0.2), pantry: near(pantry.tables[1], -1.95, 0.2),
  };
}

// Everything on the floor that people walk around: walls, the open glass door, desks and other furniture. "slow" ones (chairs)
// only when there is no other way. build() draws the same things at the same places: change both together.
export function furniture(plan) {
  const { mainSouth, cn, fz0, fz1, hall, seats, room, you, meets, toilet, pantry, games } = plan;
  const solid = [], block = (x, z, bw, bd, face = 0, slow = false) => solid.push({ x, z, w: bw, d: bd, face, slow });
  const desk = ({ x, z, face }, wide, deep, ahead) => {
    block(x + ahead * Math.sin(face), z + ahead * Math.cos(face), wide, deep, face);
    block(x - 0.1 * Math.sin(face), z - 0.1 * Math.cos(face), 0.8, 0.9, face, true);
  };
  // Row tables: the lead keeps a desk of its own; every seat keeps its chair, used or empty
  const chairAt = (s) => block(s.x - 0.1 * Math.sin(s.face), s.z - 0.1 * Math.cos(s.face), 0.8, 0.9, s.face, true);
  for (const seat of seats.values()) if (seat.table) chairAt(seat); else desk(seat, 1.9, 0.98, 0.98);
  for (const t of plan.tables) block(t.x, t.z, t.w, t.d, t.face);
  for (const seat of plan.free) chairAt(seat);
  // The user's room: back glass, east glass with open door, south glass separating the decorative courtyard, desk, files, sofa
  const west = room.x - room.w / 2, east = room.x + room.w / 2, north = room.z - room.d / 2, south = room.z + room.d / 2, [doorFrom, doorTo] = room.door;
  block(room.x, north, room.w, 0.12);
  block(room.x, south, room.w, 0.12);
  block(east, (north + doorFrom) / 2, 0.12, doorFrom - north); block(east, (doorTo + south) / 2, 0.12, south - doorTo);
  block(east - 0.7, doorTo + 0.02, 1.3, 0.05);
  desk(you, 2.7, 1, 0.95);
  block(west + 1.41, north + 0.45, 2, 0.7); block(east - 1.45, north + 0.72, 2.2, 1);
  block(plan.starMap.x, plan.starMap.z, 1.5, 1.5);
  for (const zone of [plan.fun.gym, plan.fun.karaoke, plan.fun.golf, plan.fun.dart]) for (const [x, z, bw, bd] of zone.solid) block(x, z, bw, bd);
  // The station itself: the cut corners of the hall, the rails along the promenade, open space between the decks, the cut front corners
  for (const [x, z, face] of hallCorners(hall)) block(x, z, hall.cut * Math.SQRT2, 0.12, face);
  for (const side of [-1, 1]) block(hall.x + side * (hall.half - hall.cut / 2), mainSouth, hall.cut, 0.12);
  for (const [x0, x1, z0, z1] of plan.voids) block((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0);
  for (const side of [-1, 1]) block(side * (LOWER - CHAMFER / 2), fz1 - CHAMFER / 2, CHAMFER * Math.SQRT2, 0.12, side * (Math.PI / 4));
  block(pantry.x, fz0, pantry.w, 0.12); // the rail between the pantry and the hangar
  // The round table in the middle of the hall, the med pods, the printer, plants
  for (const face of [0, Math.PI / 4]) block(hall.x, hall.z, 2.3, 2.3, face);
  for (const { x, z } of plan.med) block(x, z, 2.1, 1.1);
  { const { x, z, w: cabW, d: cabD } = plan.medBay.cabinet; block(x, z, cabW, cabD); }
  block(plan.printer.x, plan.printer.z, 0.8, 0.9, plan.printer.face);
  for (const [x, z] of plants(plan)) block(x, z, 0.5, 0.5);
  // Toilet: glass on the left and in front, its open door, the cubicle walls, the wash basins. The cubicle doors open for whoever comes.
  const tw = toilet.x - toilet.w / 2, te = tw + toilet.w, tn = toilet.z - toilet.d / 2, ts = tn + toilet.d, [inFrom, inTo] = toilet.door;
  block(tw, toilet.z, 0.12, toilet.d); block((tw + inFrom) / 2, ts, inFrom - tw, 0.12); block((inTo + te) / 2, ts, te - inTo, 0.12);
  block(inTo + 0.02, ts - 0.65, 0.05, 1.2);
  for (const x of [...toilet.stalls.map((s) => s - 0.585), toilet.stalls.at(-1) + 0.585]) block(x, tn + 0.8, 0.06, 1.6);
  for (const x of toilet.stalls) block(x, tn + 0.45, 0.5, 0.8, 0, true);
  block(tw + 0.33, tn + 2.05, 0.55, 1.9);
  // Pantry: a wall at the back, glass on the left with an open door, everything along the back wall, shelves, pallets, water, tables with stools
  const pw = pantry.x - pantry.w / 2, pn = pantry.z - pantry.d / 2, ps = pn + pantry.d, [upFrom, upTo] = pantry.door, wallEnd = pantry.racks.at(-1).x + pantry.racks.at(-1).w / 2;
  block(pantry.x, pn + 0.05, pantry.w, 0.2); block(pw, (pn + upFrom) / 2, 0.12, upFrom - pn); block(pw, (upTo + ps) / 2, 0.12, ps - upTo);
  block(pw + 0.65, upTo + 0.02, 1.2, 0.05);
  block((pw + 0.5 + wallEnd) / 2, pn + 0.55, wallEnd - pw - 0.5, 0.95); block(pantry.water.x, pantry.water.z, 0.5, 0.5);
  for (const r of pantry.rows) block(r.x, r.z, r.w, r.d);
  for (const [x, z, sw, sd] of pantry.stock) block(x, z, sw, sd);
  // Games corner
  for (const { x, z } of [...pantry.tables, games.cards]) block(x, z, 1.1, 1.1);
  const { pantry: chairs, cards } = places(plan);
  for (const { x, z } of [...chairs, ...cards]) block(x, z, 0.44, 0.44, 0, true);
  block(games.snooker.x, games.snooker.z, TABLE.w, TABLE.d);
  block(games.football.x, games.football.z, 1.6, 0.86);
  // PS5 corner: TV cabinet solid; sofa backrest and armrests form a solid barrier, seat cushions are slow so players sit cleanly
  const { x: p5x, z: p5z } = games.ps5;
  block(p5x, p5z - 1.05, 1.94, 0.48);
  block(p5x, p5z + 1.02, 2.16, 0.26);
  block(p5x - 0.98, p5z + 0.72, 0.2, 0.78);
  block(p5x + 0.98, p5z + 0.72, 0.2, 0.78);
  block(p5x, p5z + 0.62, 1.76, 0.56, 0, true);
  return solid;
}
const CHAMFER = 2.6; // the cut front corners of the station
const plants = ({ width: w, hall: { x, z, half, side }, mainSouth }) => [[x - side + 0.4, z - half + 0.7, 1], [x + side - 0.4, z - half + 0.7, 1], [-w / 2 + 0.7, mainSouth + 0.7, 1.1], [w / 2 - 0.7, mainSouth + 0.9, 1.1]];

// Finds a way around the "blocks". The result is a list of points that ends exactly at "to", or null when there is no way:
// never a line through a wall. route.place(point) gives the nearest place where someone can stand and walk to.
export function paths(width, depth, blocks) {
  const STEP = 0.3, EDGE = 0.28, TIGHT = 0.14, nx = Math.floor((width - 0.8) / STEP) + 1, nz = Math.floor((depth - 0.8) / STEP) + 1;
  const point = (c) => ({ x: -width / 2 + 0.4 + (c % nx) * STEP, z: -depth / 2 + 0.4 + Math.floor(c / nx) * STEP });
  const boxes = blocks.map(({ x, z, w, d, face = 0, slow = false }) => ({ x, z, w: w / 2, d: d / 2, c: Math.cos(face), s: Math.sin(face), slow }));
  const solid = boxes.filter((b) => !b.slow);
  // Does the line from a to b stay "edge" away from every box?
  const clear = (a, b, edge, list) => list.every((o) => {
    const ax = (a.x - o.x) * o.c - (a.z - o.z) * o.s, az = (a.x - o.x) * o.s + (a.z - o.z) * o.c;
    const bx = (b.x - o.x) * o.c - (b.z - o.z) * o.s, bz = (b.x - o.x) * o.s + (b.z - o.z) * o.c;
    let from = 0, to = 1;
    for (const [p, q, half] of [[ax, bx - ax, o.w + edge], [az, bz - az, o.d + edge]]) {
      if (Math.abs(q) < 1e-9) { if (Math.abs(p) >= half) return true; continue; }
      const one = (-half - p) / q, two = (half - p) / q;
      from = Math.max(from, Math.min(one, two)); to = Math.min(to, Math.max(one, two));
    }
    return from >= to;
  });
  const inside = (p) => Math.abs(p.x) <= width / 2 - 0.25 && Math.abs(p.z) <= depth / 2 - 0.25;
  const cost = Uint8Array.from({ length: nx * nz }, (_, c) => { const p = point(c); return !clear(p, p, EDGE, solid) ? 0 : clear(p, p, EDGE, boxes) ? 1 : 6; });
  function* around(c) {
    const i = c % nx, k = (c - i) / nx;
    for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
      const a = i + di, b = k + dk;
      if ((!di && !dk) || a < 0 || b < 0 || a >= nx || b >= nz || !cost[b * nx + a]) continue;
      if (di && dk && (!cost[k * nx + a] || !cost[b * nx + i])) continue; // no cutting of corners
      yield [b * nx + a, di && dk ? 1.414 : 1];
    }
  }
  // Which places belong together. The biggest area is the office itself; closed-off corners are not a place to go.
  const area = new Int32Array(nx * nz), sizes = [0];
  for (let c = 0; c < area.length; c++) if (cost[c] && !area[c]) {
    const list = [c]; area[c] = sizes.length;
    for (const now of list) for (const [next] of around(now)) if (!area[next]) { area[next] = sizes.length; list.push(next); }
    sizes.push(list.length);
  }
  const office = sizes.indexOf(Math.max(...sizes.slice(1)));
  // The grid places next to a point, without anything solid in between
  const near = (p) => {
    const list = [];
    if (inside(p)) for (let c = 0; c < cost.length; c++) if (cost[c]) { const q = point(c), far = Math.hypot(p.x - q.x, p.z - q.z); if (far < STEP * 2 && clear(p, q, TIGHT, solid)) list.push([c, far / STEP]); }
    return list;
  };
  const route = (from, to) => {
    const ends = new Map(near(to)), starts = near(from).filter(([c]) => [...ends.keys()].some((e) => area[e] === area[c]));
    if (!starts.length) return null;
    const far = new Float32Array(cost.length).fill(Infinity), via = new Int32Array(cost.length).fill(-1), edge = new Set(), done = new Uint8Array(cost.length);
    const guess = (c) => { const p = point(c); return Math.hypot(p.x - to.x, p.z - to.z) / STEP; };
    for (const [c, way] of starts) { far[c] = way * cost[c]; edge.add(c); }
    let end = -1, whole = Infinity;
    while (edge.size) {
      let now = -1, least = Infinity;
      for (const c of edge) { const total = far[c] + guess(c); if (total < least) { least = total; now = c; } }
      if (least >= whole) break;
      if (ends.has(now) && far[now] + ends.get(now) < whole) { whole = far[now] + ends.get(now); end = now; }
      edge.delete(now); done[now] = 1;
      for (const [next, long] of around(now)) {
        const total = far[now] + long * cost[next];
        if (!done[next] && total < far[next]) { far[next] = total; via[next] = now; edge.add(next); }
      }
    }
    if (end < 0) return null;
    const line = [{ x: to.x, z: to.z }];
    for (let c = end; c !== -1; c = via[c]) line.unshift(point(c));
    line.unshift({ x: from.x, z: from.z });
    // Straight lines instead of steps where nothing is in the way
    const way = [];
    for (let i = 0; i < line.length - 1;) {
      let j = line.length - 1;
      while (j > i + 1 && !clear(line[i], line[j], EDGE - 0.01, boxes)) j--;
      way.push(line[j]); i = j;
    }
    return way;
  };
  route.place = ({ x, z }) => {
    const p = { x, z };
    if (inside(p) && clear(p, p, EDGE - 0.03, solid) && near(p).some(([c]) => area[c] === office)) return p;
    let best = null, least = Infinity;
    for (let c = 0; c < cost.length; c++) if (cost[c] === 1 && area[c] === office) {
      const q = point(c), far = Math.hypot(x - q.x, z - q.z) + (clear(p, q, 0, solid) ? 0 : 100); // this side of the wall first
      if (far < least) { least = far; best = q; }
    }
    return best || p;
  };
  return route;
}

const FUN = { phone: "\u{1F4F1}", game: "\u{1F3AE}", cards: "\u{1F0CF}", football: "\u26BD", snooker: "\u{1F3B1}", ps5: "PS5", stretch: "\u{1F646}", yawn: "\u{1F971}", doze: "\u{1F4A4}", spin: "\u{1F300}", plant: "\u{1FAB4}", window: "\u{1FA90}", water: "\u{1F4A7}", chat: "\u{1F4AC}", toilet: "\u{1F6BD}", pantry: "\u2615", snack: "\u{1F35C}", gym: "\u{1F4AA}", karaoke: "\u2728", golf: "\u{1F527}", dart: "\u{1F3AF}" };
const GLYPHS = ["</>", "{ }", "✓", "Aa"];
function glyph(kind) {
  return shape(`glyph ${kind}`, () => picture(128, 96, (pen) => {
    const fun = FUN[kind], talk = kind === "talk" || fun;
    pen.fillStyle = talk ? "#ffffff" : "#205c3c";
    pen.beginPath(); pen.roundRect(6, 8, 116, 64, talk ? 30 : 18); pen.fill();
    if (talk) { pen.beginPath(); pen.moveTo(34, 64); pen.lineTo(30, 92); pen.lineTo(62, 68); pen.fill(); }
    pen.fillStyle = kind === "ps5" ? "#1d5fd6" : talk ? "#26332f" : "#ffffff";
    if (kind === "ps5") { pen.font = "bold 32px 'Segoe UI', 'Segoe UI Emoji', sans-serif"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText("\u{1F3AE} PS5", 64, 42); }
    else if (fun) { pen.font = "42px 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText(fun, 64, 43); }
    else if (talk) for (const x of [38, 64, 90]) { pen.beginPath(); pen.arc(x, 40, 8, 0, 7); pen.fill(); }
    else { pen.font = "bold 40px Consolas, monospace"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText(kind, 64, 42); }
  }));
}
function sprite(parent, kind, size) {
  const s = live(new THREE.Sprite(new THREE.SpriteMaterial({ map: glyph(kind), transparent: true, depthWrite: false })));
  s.scale.set(size, size * 0.75, 1); s.visible = false;
  parent.add(s);
  return s;
}

export function createOffice(stage, { onPick, teamOf, teamColour, teamOrder, safeInsets }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  // Light mode (set from the header button): no shadows, which is the heaviest drawing work.
  let lightMode = false;
  try { lightMode = JSON.parse(localStorage.getItem("office-light")) === true; } catch { /* default: shadows on */ }
  renderer.shadowMap.enabled = !lightMode;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  const labels = document.createElement("div");
  labels.className = "labels";
  stage.replaceChildren(canvas, labels);

  const DEFAULT_POS = new THREE.Vector3(30, 27, 30);
  const DEFAULT_TARGET = new THREE.Vector3(0, 0.6, 0);
  const DEFAULT_ZOOM = 1, FOCUS_ZOOM = 2.5, GLIDE_MS = 550;
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 120);
  camera.position.copy(DEFAULT_POS);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: false, zoomToCursor: true, minAzimuthAngle: 0.25, maxAzimuthAngle: 1.32, minPolarAngle: 0.6, maxPolarAngle: 1.25, minZoom: 0.8, maxZoom: 5 });

  // Floating info card that follows the clicked agent (name, status, and real task text from doingOf()).
  const card = document.createElement("div");
  card.className = "agent-card";
  card.hidden = true;
  card.setAttribute("aria-live", "polite");
  const cardHead = document.createElement("div");
  cardHead.className = "agent-card-head";
  const cardDot = document.createElement("i");
  const cardName = document.createElement("b");
  const cardStatus = document.createElement("span");
  cardHead.append(cardDot, cardName, cardStatus);
  const cardDoing = document.createElement("p");
  card.append(cardHead, cardDoing);
  let selectedId = null, cardDirty = false, savedView = null, glide = null;
  const sun = new THREE.DirectionalLight("#f3f0ff", 1.9);
  sun.position.set(12, 23, 16);
  sun.castShadow = !lightMode;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 26, bottom: -26, near: 1, far: 80 });
  scene.add(new THREE.HemisphereLight("#e6eeff", "#8f98ad", 2), sun);

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const clearGlass = new THREE.MeshLambertMaterial({ color: "#bfe0e2", transparent: true, opacity: 0.3, depthWrite: false });
  let taskWall = null;
  let room = null, key = "", desks = new Map(), you = null, flights = [], span = 20, route = null, meets = [], board = null, boardText = "";
  let spots = null, posts = null, stalls = [], football = null, ps5 = null, nextPlay = 0, matches = [];
  let snooker = null, score = null, scoreText = "", nextWander = 0, nextBoss = 0;
  let roomCenters = {}, globe = null;
  // EVERY is the average. Each time is rolled anew, and kept so that a page refresh does not start the wait again.
  const later = (name) => Date.now() + EVERY[name] * 60000 * (0.5 + Math.random());
  const read = (name) => { try { return JSON.parse(localStorage.getItem(name)) || {}; } catch { return {}; } };
  const write = (name, value) => { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* private window */ } };
  const stored = read("office-next"), wins = read("office-snooker");
  const next = Object.fromEntries(Object.keys(EVERY).map((name) => [name, stored[name] > 0 && stored[name] < Date.now() + EVERY[name] * 90000 ? stored[name] : later(name)]));
  const due = (name) => Date.now() >= next[name], done = (name) => { next[name] = later(name); write("office-next", next); };
  write("office-next", next);

  // Frees the graphics memory of everything inside. Shared shapes load again by themselves when they are used next.
  function free(part) {
    part.traverse(({ geometry, material }) => { geometry?.dispose(); material?.map?.dispose(); material?.dispose(); });
  }
  function drawBoard(counts) {
    const text = JSON.stringify(counts);
    if (!board || text === boardText) return;
    boardText = text;
    const pen = board.map.image.getContext("2d");
    pen.fillStyle = "#15262b"; pen.fillRect(0, 0, 512, 256);
    pen.fillStyle = "#ffffff"; pen.font = "600 34px 'Segoe UI', sans-serif"; pen.textAlign = "left"; pen.fillText("Office now", 28, 52);
    counts.forEach(([label, count, color], i) => {
      pen.textAlign = "center"; pen.fillStyle = color; pen.font = "bold 92px 'Segoe UI', sans-serif"; pen.fillText(count, 98 + i * 158, 162);
      pen.fillStyle = "#cfdcdc"; pen.font = "28px 'Segoe UI', sans-serif"; pen.fillText(label, 98 + i * 158, 212);
    });
    board.map.needsUpdate = true;
  }
  function build(agents, leadId) {
    if (room) { free(room); scene.remove(room); labels.replaceChildren(); for (const f of flights) scene.remove(f.mesh); flights = []; }
    labels.append(card);
    card.hidden = true; savedView = null; glide = null;
    desks = new Map(); boardText = ""; scoreText = ""; roomCenters = {};
    room = group(scene);
    const plan = layout(agents, leadId, teamOf, teamOrder), { width: w, depth: d, mid, hall, cn, fz0, fz1, mainSouth, recWest } = plan, north0 = -d / 2; // what stands on the floor is also in furniture()
    // A space station: deck plates on a hull, with lamps, engines and solar wings around it
    const HULL = "#2a3242", RIB = "#1d2431", COPPER = "#c07a4c", AMBER = paint("#ffb45e", 0.9), ICE = paint("#8fdcff", 0.85);
    // Every deck of the station is a plate with its own hull and floor. Between the decks you look down into space.
    const deck = picture(256, 256, (pen) => {
      for (let i = 0; i < 4; i++) {
        const x = (i % 2) * 128, y = (i >> 1) * 128;
        pen.fillStyle = ["#66738a", "#5f6c82", "#5c687e", "#69768d"][i]; pen.fillRect(x, y, 128, 128);
        pen.strokeStyle = "#414c60"; pen.lineWidth = 4; pen.strokeRect(x, y, 128, 128);
        pen.strokeStyle = "rgba(255,255,255,0.1)"; pen.lineWidth = 2; pen.strokeRect(x + 5, y + 5, 118, 118);
        pen.fillStyle = "#414c60"; for (const dx of [14, 114]) for (const dy of [14, 114]) { pen.beginPath(); pen.arc(x + dx, y + dy, 3, 0, Math.PI * 2); pen.fill(); }
      }
      pen.fillStyle = "#4a556a"; for (let i = 0; i < 6; i++) pen.fillRect(160, 164 + i * 10, 64, 4); // an air grille
    });
    deck.wrapS = deck.wrapT = THREE.RepeatWrapping; deck.repeat.set(0.2, 0.2);
    const deckPaint = new THREE.MeshLambertMaterial({ map: deck });
    const plate = (points, grow = 0) => { // a flat shape seen from above; "grow" makes it bigger on all sides
      const cx = points.reduce((n, [x]) => n + x, 0) / points.length, cz = points.reduce((n, [, z]) => n + z, 0) / points.length;
      return new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x + Math.sign(x - cx) * grow, -(z + Math.sign(z - cz) * grow))));
    };
    const slab = (points, grow, thick, top, color) => {
      const mesh = live(put(room, new THREE.ExtrudeGeometry(plate(points, grow), { depth: thick, bevelEnabled: false }), color, 0, top - thick, 0, false));
      mesh.rotation.x = -Math.PI / 2;
    };
    const module = (points) => {
      live(put(room, new THREE.ShapeGeometry(plate(points)), deckPaint, 0, 0, 0, false)).rotation.x = -Math.PI / 2;
      slab(points, 0.1, 0.5, -0.02, HULL); slab(points, 0.13, 0.07, -0.2, AMBER); slab(points, -0.6, 0.7, -0.5, RIB); slab(points, -0.2, 0.25, -1.15, "#394357");
    };
    const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    module(hallShape(hall));
    module(rect(mid + hall.half, recWest, hall.z - 1.8, hall.z + 1.8)); // the bridge
    module(rect(recWest, w / 2, north0, mainSouth));
    module(rect(-w / 2, w / 2, mainSouth, cn));
    module(rect(-LOWER, 18.5, cn, fz0));
    module([[-LOWER, fz0], [LOWER, fz0], [LOWER, fz1 - CHAMFER], [LOWER - CHAMFER, fz1], [CHAMFER - LOWER, fz1], [-LOWER, fz1 - CHAMFER]]);
    for (const x of [-13, -4.5, 4.5, 13]) { const jet = put(room, tube(0.75, 0.5, 1, 20), "#566178", x, -1.5, fz1 - 0.4, false); jet.rotation.x = Math.PI / 2 - 0.5; put(room, tube(0.5, 0.5, 0.06, 20), ICE, x, -1.86, fz1 + 0.13, false).rotation.x = Math.PI / 2 - 0.5; }
    const wing = (x, z, turn) => {
      const g = group(room, x, -0.7, z); g.rotation.y = turn;
      put(g, box(0.18, 0.18, 1.2, 0.04), "#8d98ab", 0, 0, 0.6, false);
      put(g, box(5.2, 0.1, 2.3, 0.03), COPPER, 0, 0, 2.2, false);
      for (let i = 0; i < 6; i++) for (const lane of [0, 1]) put(g, box(0.76, 0.05, 1, 0.01), i % 2 ? "#23407a" : "#2c4d8f", -2.1 + i * 0.84, 0.06, 1.65 + lane * 1.1, false);
    };
    wing(w / 2, north0 + 4, Math.PI / 2); wing(w / 2, mainSouth - 3.2, Math.PI / 2); wing(-LOWER, fz0 - 1, -Math.PI / 2);
    // Rails with a line of light, where a deck ends
    const railing = (x, z, long, turn = 0, y = 0.95) => {
      const g = group(room, x, 0, z); g.rotation.y = turn;
      put(g, box(long, 0.09, 0.12, 0.03), "#39445a", 0, y, 0); put(g, box(long, 0.03, 0.05, 0.01), ICE, 0, y + 0.055, 0, false); put(g, box(long, y - 0.14, 0.03, 0.005), clearGlass, 0, y / 2, 0, false);
      const n = Math.max(1, Math.round(long / 1.4)); for (let i = 0; i <= n; i++) put(g, box(0.07, y, 0.09, 0.02), RIB, -long / 2 + (i * long) / n, y / 2, 0);
    };
    const edge = Math.PI / 2, corners = hallCorners(hall), slant = hall.cut * Math.SQRT2;
    railing(...corners[1].slice(0, 2), slant, corners[1][2]); railing(...corners[3].slice(0, 2), slant, corners[3][2]);
    for (const side of [-1, 1]) {
      railing(side * (LOWER - CHAMFER / 2), fz1 - CHAMFER / 2, CHAMFER * Math.SQRT2, side * (Math.PI / 4));
      railing((mid + hall.half + recWest) / 2, hall.z + side * 1.8, recWest - mid - hall.half, 0);
      const x0 = mid + hall.half, long = hall.side - 1.8; railing(x0, hall.z + side * (1.8 + long / 2), long, edge);
      const deep = hall.half - 1.8; railing(recWest, hall.z + side * (1.8 + deep / 2), deep, edge);
    }
    railing(mid - hall.half + hall.cut / 2, mainSouth, hall.cut); railing((mid + hall.side + recWest) / 2, mainSouth, recWest - mid - hall.side);
    railing(-w / 2, mainSouth + PROM / 2, PROM, edge); railing(18.5, (cn + fz0) / 2, FORE, edge); railing(LOWER, (fz0 + fz1 - CHAMFER) / 2, SOUTH - CHAMFER, edge);
    railing(plan.pantry.x, fz0, plan.pantry.w, 0, 0.8);
    for (const [x, z, long, turn] of [[(mid + hall.half + recWest) / 2, hall.z, recWest - mid - hall.half, 0], [0, mainSouth + PROM / 2, w - 1, 0]])
      for (const side of [-1, 1]) put(room, box(long, 0.02, 0.07, 0.005), AMBER, x, 0.015, z + side * (turn ? 0 : 0.95), false); // lights that show the way

    // Walls with windows into space. A wall is a group: x goes along it, y up, z into the room.
    const wallAt = (x, z, turn, long, tall) => {
      const g = group(room, x, 0, z); g.rotation.y = turn;
      put(g, box(long + 0.1, tall, 0.3, 0.06), turn ? "#434e63" : "#4b576d", 0, tall / 2, -0.15);
      put(g, box(long, 0.3, 0.06, 0.02), RIB, 0, 0.15, 0.03, false); put(g, box(long, 0.05, 0.03, 0.01), AMBER, 0, 0.36, 0.03, false);
      put(g, box(long + 0.3, 0.16, 0.5, 0.05), RIB, 0, tall, -0.15, false); put(g, box(long, 0.06, 0.05, 0.01), ICE, 0, tall - 0.14, 0.04, false);
      return { g, tall };
    };
    const on = (wall, along, y) => group(wall.g, along, y, 0);
    const rib = (wall, along) => { // a frame of the hull, flat against the wall
      const g = on(wall, along, 0), { tall } = wall;
      put(g, box(0.34, tall, 0.12, 0.03), RIB, 0, tall / 2, 0.05, false); put(g, box(0.08, tall - 0.9, 0.05, 0.02), COPPER, 0, tall / 2, 0.12, false);
      for (const y of [0.6, tall - 0.4]) for (const x of [-0.1, 0.1]) put(g, ball(0.035, 8, 6), "#8d98ab", x, y, 0.11, false);
    };
    const windowAt = (wall, along, y, wide, variant) => {
      const g = on(wall, along, y);
      put(g, box(wide + 0.16, 2.24, 0.1, 0.05), RIB, 0, 0, 0.03, false);
      put(g, new THREE.PlaneGeometry(wide - 0.14, 1.94), new THREE.MeshBasicMaterial({ map: picture(512, 296, (pen, W, H) => drawSpace(pen, W, H, variant)) }), 0, 0, 0.088, false);
      for (const side of [-1, 1]) {
        put(g, box(wide + 0.16, 0.12, 0.16, 0.03), "#6d7a91", 0, side * 1.04, 0.09, false); put(g, box(0.12, 2.2, 0.16, 0.03), "#6d7a91", side * (wide / 2 + 0.02), 0, 0.09, false);
        for (const y of [-1, 1]) put(g, box(0.5, 0.09, 0.14, 0.02), RIB, side * (wide / 2 - 0.16), y * 0.88, 0.1, false).rotation.z = side * y * -0.78; // cut corners
      }
      put(g, box(wide * 0.6, 0.04, 0.04, 0.01), AMBER, 0, -1.04, 0.18, false);
    };
    // The command hall: three tall walls. The big screen (the task wall) is in the back corner, above the lead's platform.
    const TALL = 4.7, back = wallAt(mid, north0, 0, hall.side * 2, TALL), left = wallAt(mid - hall.half, hall.z, edge, hall.side * 2, TALL), high = wallAt(corners[0][0], corners[0][1], Math.PI / 4, slant, TALL);
    const mount = on(high, 0, 2.75);
    put(mount, box(5.5, 3.42, 0.12, 0.05), RIB, 0, 0, 0.05); put(mount, box(5.36, 3.28, 0.04, 0.02), ICE, 0, 0, 0.1, false);
    const map = picture(1200, 720, () => {});
    taskWall = live(put(mount, new THREE.PlaneGeometry(5.2, 3.12), new THREE.MeshBasicMaterial({ map }), 0, 0, 0.14, false));
    window.dispatchEvent(new CustomEvent("office:wall", { detail: map }));
    const half = hall.side / 2, tv = on(back, half, 2.55);
    put(tv, box(3.3, 1.75, 0.1, 0.04), RIB, 0, 0, 0.06); put(tv, box(3.22, 1.66, 0.04, 0.02), ICE, 0, 0, 0.09, false);
    board = new THREE.MeshBasicMaterial({ map: picture(512, 256, () => {}) });
    put(tv, new THREE.PlaneGeometry(3.12, 1.56), board, 0, 0, 0.12, false);
    windowAt(back, -half, 2.55, 3.2, "rings"); windowAt(left, half, 2.55, 3.2, "moon"); rib(back, 0); rib(left, 0);
    const sign = on(left, -half, 2.75);
    put(sign, box(3.5, 1.75, 0.08, 0.03), "#08171c", 0, 0, 0.05);
    put(sign, new THREE.PlaneGeometry(3.4, 1.7), signFace(), 0, 0, 0.1, false); // the lamp-tube logo, lit by itself
    for (const [wall, end] of [[back, hall.side], [left, hall.side]]) for (const side of [-1, 1]) rib(wall, side * (end - 0.12));
    // Round lights in the floor, and lines from the middle to the walls
    const halo = (x, z, r, wide, material, y = 0.02) => { put(room, new THREE.RingGeometry(r - wide, r, 64), material, x, y, z, false).rotation.x = -edge; };
    const disc = (x, z, r, color, y) => { put(room, new THREE.CircleGeometry(r, 64), paint(color), x, y, z, false).rotation.x = -edge; };
    disc(mid, hall.z, 6.3, "#4a566d", 0.008); disc(mid, hall.z, 3.2, "#333e55", 0.012);
    halo(mid, hall.z, 3.2, 0.1, ICE); halo(mid, hall.z, 6.3, 0.12, AMBER); halo(mid, hall.z, hall.half - 0.5, 0.07, ICE);
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * (Math.PI / 4), g = group(room, mid, 0.018, hall.z); g.rotation.y = -a; put(g, box(3, 0.014, 0.06, 0.004), ICE, 4.75, 0, 0, false); }
    // The wall behind the rec deck, the training room and the wing
    const far = wallAt((recWest + w / 2) / 2, north0, 0, w / 2 - recWest, 3.7), along = (x) => x - (recWest + w / 2) / 2;
    const wall = on(far, along(plan.games.snooker.x), 2.25);
    put(wall, box(3.7, 1.95, 0.1, 0.04), RIB, 0, 0, 0.06);
    score = new THREE.MeshBasicMaterial({ map: picture(512, 264, () => {}) });
    put(wall, new THREE.PlaneGeometry(3.52, 1.8), score, 0, 0, 0.12, false);
    const gymX = plan.fun.gym.x;
    windowAt(far, along(gymX), 2.25, 4.2, "nebula"); for (const x of [recWest + 0.2, (recWest + 7.2 + gymX - 3.5) / 2, gymX + 3.95, w / 2 - 0.2]) rib(far, along(x));
    // The captain's bridge has the best view
    const helm = wallAt(-LOWER, (cn + fz0) / 2, edge, FORE, 3.3); windowAt(helm, -1.6, 2, 4.2, "horizon"); windowAt(helm, 2.5, 2, 2.3, "dock"); rib(helm, 0.95);

    // The consoles of the hall, one per seat, in rings around the round table
    for (const t of plan.tables) {
      const g = group(room, t.x, 0, t.z); g.rotation.y = t.face;
      put(g, box(t.w, 0.09, t.d, 0.03), "#8f9cb2", 0, 1.03, 0); put(g, box(t.w + 0.03, 0.03, t.d + 0.03, 0.01), ICE, 0, 0.985, 0, false);
      for (const side of [-1, 1]) { put(g, box(0.1, 0.96, t.d - 0.12, 0.03), "#2f3a50", side * (t.w / 2 - 0.08), 0.49, 0); put(g, box(0.03, 0.5, 0.06, 0.01), AMBER, side * (t.w / 2 - 0.02), 0.5, 0, false); }
    }
    // Empty seats: the chair turns to its table like the others
    for (const s of plan.free) { const fc = group(room, s.x, 0, s.z); fc.rotation.y = s.face; chair(fc, "#39445a"); halo(s.x, s.z, 1.12, 0.05, ICE, 0.024); }

    const holo = new THREE.MeshBasicMaterial({ color: "#8fdcff", transparent: true, opacity: 0.5, depthWrite: false });
    agents.forEach((agent, index) => {
      const seat = plan.seats.get(agent.id), color = teamColour(teamOf(agent.name)), isLead = agent === plan.lead;
      const g = group(room, seat.x, 0, seat.z);
      g.rotation.y = seat.face;
      if (isLead) { put(g, tube(2.1, 2.1, 0.03, 48), AMBER, 0, 0.022, 0.3, false); put(g, tube(1.98, 1.98, 0.04, 48), "#3a465e", 0, 0.022, 0.3, false); } // the commander's platform
      else { halo(seat.x, seat.z, 1.12, 0.1, paint(color, 0.7), 0.026); }
      const seatChair = chair(g, isLead ? "#22304c" : "#39445a");
      const body = person(room, { shirt: color, index, hero: heroOf(agent.name) });
      body.g.position.set(seat.x, 0, seat.z); body.g.rotation.y = seat.face;
      // Desk with metal legs, drawers, a screen in the team's colour, laptop, bottle, papers and status lamp
      // A row table draws the top and legs for its seats; only the lead keeps a desk of its own
      if (!seat.table) put(g, box(1.9, 0.08, 0.9, 0.025), "#8f9cb2", 0, 1.03, 0.95); if (isLead) put(g, box(1.94, 0.03, 0.94, 0.01), AMBER, 0, 0.985, 0.95, false);
      if (!seat.table) for (const x of [-0.88, 0.88]) { put(g, box(0.06, 0.98, 0.06, 0.01), "#4a5157", x, 0.5, 0.6); put(g, box(0.06, 0.98, 0.06, 0.01), "#4a5157", x, 0.5, 1.3); put(g, box(0.06, 0.05, 0.76, 0.01), "#4a5157", x, 0.05, 0.95); }
      put(g, box(0.4, 0.66, 0.6, 0.03), "#56637a", 0.6, 0.36, 0.98);
      for (const y of [0.2, 0.42, 0.6]) put(g, box(0.14, 0.03, 0.03, 0.01), "#6f787c", 0.6, y, 1.29, false);
      put(g, box(1.86, 0.62, 0.05, 0.02), `#${new THREE.Color(color).lerp(new THREE.Color("#8b9498"), 0.35).getHexString()}`, 0, 0.92, 1.43);
      put(g, box(0.74, 0.03, 0.46, 0.014), "#aeb5b8", 0, 1.085, 0.86);
      const lid = group(g, 0, 1.09, 1.1); lid.rotation.x = 0.32;
      put(lid, box(0.74, 0.44, 0.03, 0.014), "#aeb5b8", 0, 0.22, 0);
      const screen = new THREE.MeshBasicMaterial({ color: "#3b4446" }), logo = new THREE.MeshBasicMaterial({ color: "#8f989b" });
      put(lid, box(0.66, 0.37, 0.01, 0.004), screen, 0, 0.22, -0.02, false);
      put(lid, tube(0.06, 0.06, 0.012, 16), logo, 0, 0.23, 0.018, false).rotation.x = Math.PI / 2;
      const cup = live(bottle(g, ...REST, index % 2 ? "chocolate" : "latte"));
      put(g, box(0.3, 0.2, 0.012, 0.004), holo, -0.62, 1.42, 1.36, false).rotation.y = 0.35; put(g, box(0.02, 0.2, 0.02, 0.004), "#2f3a50", -0.62, 1.2, 1.36, false);
      const lamp = new THREE.MeshBasicMaterial({ color: LAMP.free });
      put(g, tube(0.08, 0.1, 0.05), "#4a5157", 0.8, 1.095, 1.22); put(g, tube(0.018, 0.018, 0.22, 6), "#4a5157", 0.8, 1.2, 1.22, false);
      put(g, ball(0.09, 14, 10), lamp, 0.8, 1.36, 1.22, false);
      const pile = live(group(g, 0.6, 1.07, 0.78));
      for (let i = 0; i < 4; i++) put(pile, box(0.3, 0.02, 0.38, 0.005), i % 2 ? "#ffffff" : "#e9edf0", (i % 2) * 0.02, 0.012 + i * 0.024, 0, i === 3).rotation.y = (i - 1.5) * 0.07;
      bake(pile);
      if (index % 3 === 0) { put(g, tube(0.07, 0.055, 0.1, 12), "#f4f1ea", -0.76, 1.12, 1.18); put(g, ball(0.1, 8, 6), "#5f9e6e", -0.76, 1.24, 1.18); }
      if (index % 3 === 1) { put(g, box(0.2, 0.24, 0.03, 0.01), "#2f3a50", -0.72, 1.19, 1.24).rotation.x = -0.15; put(g, box(0.15, 0.19, 0.03, 0.005), "#f2c9a0", -0.72, 1.19, 1.225, false).rotation.x = -0.15; }
      if (index % 3 === 2) for (let i = 0; i < 3; i++) put(g, box(0.05 + (i % 2) * 0.02, 0.26, 0.2, 0.01), ["#6f8fb8", "#d9806a", "#e7c15f"][i], -0.82 + i * 0.075, 1.2, 1.2);
      put(g, tube(0.15, 0.12, 0.32, 12), "#5c666b", -1.12, 0.16, 1.05); // bin
      const target = live(put(g, shape("hit", () => new THREE.BoxGeometry(2.2, 2.6, 2)), new THREE.MeshBasicMaterial({ visible: false }), 0, 1.2, 0.4, false));
      target.receiveShadow = false;
      target.userData.id = agent.id;
      const personTarget = live(put(body.g, shape("personHit", () => new THREE.BoxGeometry(1.1, 2.2, 1.1)), new THREE.MeshBasicMaterial({ visible: false }), 0, 1.15, 0, false));
      personTarget.receiveShadow = false;
      personTarget.userData.id = agent.id;

      // Things in the hands, shown only when they are used
      const doc = live(group(body.body, 0, 0.42, 0.44)); doc.rotation.x = -0.9; doc.visible = false;
      put(doc, box(0.36, 0.46, 0.02, 0.008), "#ffffff"); put(doc, box(0.38, 0.1, 0.025, 0.008), color, 0, 0.19, 0, false);
      const phone = live(put(body.left.elbow, box(0.08, 0.05, 0.24, 0.02), "#22262a", 0, -0.33, 0, false)); phone.visible = false;
      const gadget = live(group(body.body, 0, 0.42, 0.4)); gadget.rotation.x = 1.15; gadget.visible = false;
      put(gadget, box(0.15, 0.27, 0.025, 0.01), "#22262a", 0, 0, 0, false); put(gadget, box(0.125, 0.23, 0.01, 0.004), paint("#8fd8ff", 0.8), 0, 0, -0.014, false);
      const fan = live(group(body.body, -0.06, 0.52, 0.42)); fan.visible = false; // playing cards in the hand
      for (let i = 0; i < 5; i++) { const card = group(fan, 0, -0.1, i * 0.006); card.rotation.z = (2 - i) * 0.24; put(card, box(0.12, 0.2, 0.005, 0.002), i % 2 ? "#ffffff" : "#c8323c", 0, 0.14, 0, false); }
      bake(fan);
      const mug = live(group(body.body)); mug.visible = false;
      put(mug, tube(0.075, 0.06, 0.15, 14), ["#d9694a", "#e7c15f", "#5b78c9", "#f4f1ea"][index % 4]); put(mug, tube(0.062, 0.062, 0.01, 12), "#4a2c1b", 0, 0.072, 0, false); bake(mug);
      const pad = live(controller(body.body, index % 2 ? "#ff5e4d" : "#33a8ff")); pad.visible = false;
      const mood = sprite(room, "phone", 0.7);
      const notes = [0, 1, 2].map((i) => sprite(g, GLYPHS[(index + i) % GLYPHS.length], 0.52)), talk = sprite(room, "talk", 0.8);

      const label = document.createElement("button");
      label.type = "button";
      label.className = `tag${isLead ? " lead" : ""}`;
      label.style.setProperty("--team", color);
      const dot = document.createElement("i"), name = document.createElement("b"), status = document.createElement("span");
      // Small screens drop the team part of the name. The colour already shows the team.
      const cut = agent.name.indexOf("-") + 1, prefix = document.createElement("em");
      prefix.textContent = agent.name.slice(0, cut);
      // Two agents can share a short name (OpenCode-Deepseek, Zer-Deepseek): those keep the first part.
      prefix.className = agents.some((a) => a !== agent && a.name.slice(a.name.indexOf("-") + 1) === agent.name.slice(cut)) ? "keep" : "";
      name.append(prefix, agent.name.slice(cut));
      label.append(dot, name, status);
      label.ariaLabel = agent.name;
      label.onclick = () => onPick(agent.id);
      const bubble = document.createElement("div");
      bubble.className = "bubble"; bubble.hidden = true;
      labels.append(label, bubble);
      const hash = [...agent.name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
      const cue = stick(room);
      desks.set(agent.id, {
        name: agent.name, color, cue, pace: 0.8 + (hash % 9) * 0.05, habit: ["phone", "game", "doze", "stretch", "spin", "yawn"][hash % 6], hobby: ["plant", "window", "water", "chat"][(hash >>> 3) % 4],
        id: agent.id, g, body, cup, screen, logo, lamp, target, personTarget, label, status, bubble, doc, phone, notes, talk, pile, chair: seatChair, state: "free", phase: index * 1.7, bubbleUntil: 0,
        seat, at: { x: seat.x, z: seat.z }, face: seat.face, stand: 0, stride: 0, speed: 0, trips: [], meet: null, goal: seat, path: null, act: 0, gadget, fan, mug, pad, mood, life: null, idle: null, idleUntil: performance.now() + 2000 + Math.random() * 9000, top: new THREE.Vector3(seat.x, 2.45, seat.z), baseStatus: "Free",
      });
    });

    // The user's own room in the front corner: glass walls, a big desk, files and a sofa for guests
    const { x: bx, z: bz, w: bw, d: bd } = plan.room, east = bx + bw / 2, north = bz - bd / 2, south = bz + bd / 2, HIGH = 2.5;
    put(room, box(bw, 0.03, bd, 0.01), "#4a566c", bx, 0.02, bz, false);
    put(room, box(3.7, 0.03, 3.1, 0.01), COPPER, bx - 0.5, 0.04, bz + 0.3, false); put(room, box(3.45, 0.03, 2.85, 0.01), "#33405a", bx - 0.5, 0.045, bz + 0.3, false);
    const pane = (x, z, long, across) => {
      const g = group(room, x, 0, z); g.rotation.y = across ? 0 : Math.PI / 2;
      for (const y of [0.05, HIGH]) put(g, box(long, 0.08, 0.08, 0.01), "#262e3d", 0, y, 0);
      const parts = Math.max(1, Math.round(long / 1.5));
      for (let i = 0; i <= parts; i++) put(g, box(0.07, HIGH, 0.07, 0.01), "#262e3d", -long / 2 + (i * long) / parts, HIGH / 2, 0);
      put(g, box(long, HIGH - 0.1, 0.03, 0.005), clearGlass, 0, HIGH / 2, 0, false);
    };
    const [doorFrom, doorTo] = plan.room.door;
    pane(bx, north, bw, true); pane(bx, south, bw, true); pane(east, (north + doorFrom) / 2, doorFrom - north, false); pane(east, (doorTo + south) / 2, south - doorTo, false);
    put(room, box(0.1, 0.42, doorTo - doorFrom + 0.1, 0.02), "#1b2435", east, HIGH + 0.17, (doorFrom + doorTo) / 2);
    const bossSign = put(room, new THREE.PlaneGeometry(1.5, 0.36), new THREE.MeshLambertMaterial({ map: picture(384, 92, (pen) => {
      pen.fillStyle = "#1b2435"; pen.fillRect(0, 0, 384, 92); pen.textAlign = "center"; pen.fillStyle = "#ffd479"; pen.font = "bold 66px Bahnschrift, 'Segoe UI', sans-serif"; pen.fillText("BRIDGE", 192, 70);
    }) }), east + 0.06, HIGH + 0.17, (doorFrom + doorTo) / 2, false);
    bossSign.rotation.y = Math.PI / 2;
    // The glass door stands open, inside the room
    put(room, box(1.3, HIGH - 0.2, 0.05, 0.01), clearGlass, east - 0.7, HIGH / 2, doorTo + 0.02, false); put(room, box(0.06, 0.4, 0.12, 0.02), "#d5d9da", east - 1.2, 1.15, doorTo + 0.02, false);

    const spot = group(room, plan.you.x, 0, plan.you.z);
    spot.rotation.y = plan.you.face;
    const throne = chair(spot, "#1f2b45");
    put(throne, box(0.8, 0.5, 0.13, 0.06), "#1f2b45", 0, 1.3, -0.43); // a high back
    put(spot, box(2.74, 0.03, 1.04, 0.01), AMBER, 0, 0.975, 0.95, false); put(spot, box(2.7, 0.1, 1, 0.03), "#3a465e", 0, 1.02, 0.95); put(spot, box(2.5, 0.86, 0.06, 0.02), "#2f3a50", 0, 0.52, 1.36);
    for (const side of [-1, 1]) { put(spot, box(0.5, 0.94, 0.86, 0.03), "#27324a", side * 1.06, 0.5, 0.95); put(spot, box(0.16, 0.03, 0.03, 0.01), "#e0b85c", side * 1.06, 0.75, 0.5, false); }
    put(spot, box(2.1, 0.04, 0.02, 0.005), "#e0b85c", 0, 0.86, 1.4, false);
    put(spot, box(0.78, 0.03, 0.48, 0.014), "#3a4145", 0, 1.085, 0.86);
    const cover = group(spot, 0, 1.09, 1.1); cover.rotation.x = 0.32; put(cover, box(0.78, 0.46, 0.03, 0.014), "#3a4145", 0, 0.23, 0); put(cover, box(0.7, 0.39, 0.01, 0.004), new THREE.MeshBasicMaterial({ color: "#bff3e4" }), 0, 0.23, -0.02, false);
    put(spot, box(0.36, 0.05, 0.44, 0.01), "#33393d", 0.92, 1.1, 0.95); put(spot, box(0.3, 0.02, 0.38, 0.005), "#ffffff", 0.92, 1.135, 0.95, false); // the tray where agents leave their results
    put(spot, tube(0.13, 0.15, 0.04), "#e0b85c", -1.05, 1.09, 1.1); put(spot, tube(0.02, 0.02, 0.42, 8), "#e0b85c", -1.05, 1.3, 1.1); put(spot, tube(0.1, 0.2, 0.2), paint("#f5d58c", 0.35), -1.05, 1.56, 1.1, false);
    const me = person(room, { shirt: "#1e2c40", index: 7, trousers: "#192434", boss: true });
    const drink = live(bottle(spot, ...REST, "latte"));
    // Boss's Nanostix dock + pod vape + wispy vapor puff pool
    put(spot, tube(0.052, 0.058, 0.016, 16), "#1b2026", VAPE_REST[0], VAPE_REST[1] + 0.008, VAPE_REST[2], false);
    const vape = live(nanostix(spot, ...VAPE_REST));
    const puffTex = picture(64, 64, (pen) => {
      const grad = pen.createRadialGradient(32, 32, 3, 32, 32, 30);
      grad.addColorStop(0, "rgba(255,255,255,0.92)");
      grad.addColorStop(0.5, "rgba(235,244,248,0.52)");
      grad.addColorStop(1, "rgba(235,244,248,0)");
      pen.fillStyle = grad; pen.fillRect(0, 0, 64, 64);
    });
    const puffs = Array.from({ length: 8 }, () => {
      const p = live(new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })));
      p.visible = false; spot.add(p); return p;
    });
    const face = plan.you.face;
    const myCue = stick(room), myMug = live(group(me.body)), myTalk = sprite(room, "talk", 0.8), myPad = live(controller(me.body, "#ff5e4d"));
    put(myMug, tube(0.075, 0.06, 0.15, 14), "#e0b85c"); myMug.visible = false; myTalk.visible = false; myPad.visible = false;

    // Along its back glass: files, then the sofa
    for (let i = 0; i < 3; i++) {
      const x = bx - bw / 2 + 0.75 + i * 0.66;
      put(room, box(0.62, 1.3, 0.6, 0.03), "#5f6b81", x, 0.65, north + 0.45);
      for (let k = 0; k < 3; k++) { put(room, box(0.54, 0.36, 0.02, 0.005), "#76839b", x, 0.26 + k * 0.41, north + 0.76, false); put(room, box(0.18, 0.03, 0.03, 0.005), "#5c666b", x, 0.34 + k * 0.41, north + 0.78, false); }
    }
    ["#6f8fb8", "#d9806a", "#e7c15f", "#7fb08a", "#6f8fb8"].forEach((c, i) => put(room, box(0.1, 0.36, 0.34, 0.01), c, bx - bw / 2 + 0.6 + i * 0.12, 1.48, north + 0.45));
    put(room, tube(0.07, 0.1, 0.1), "#2f3a50", bx - bw / 2 + 1.8, 1.35, north + 0.45); put(room, tube(0.14, 0.05, 0.24), "#e0b85c", bx - bw / 2 + 1.8, 1.52, north + 0.45); // a trophy
    const sofa = group(room, east - 1.45, 0, north + 0.72);
    put(sofa, box(2, 0.42, 0.85, 0.14), "#33507a", 0, 0.28, 0); put(sofa, box(2, 0.9, 0.28, 0.13), "#33507a", 0, 0.65, -0.38);
    for (const side of [-1, 1]) { put(sofa, box(0.24, 0.6, 0.9, 0.11), "#294266", side * 1.02, 0.42, 0); put(sofa, box(0.4, 0.36, 0.14, 0.06), "#f2c57c", side * 0.55, 0.66, -0.16).rotation.x = -0.25; }

    // The star map: a round table with a small galaxy of light
    {
      const { x, z } = plan.starMap;
      put(room, tube(0.72, 0.5, 0.85, 8), "#2f3a50", x, 0.43, z); put(room, tube(0.78, 0.78, 0.07, 8), "#8f9cb2", x, 0.88, z); put(room, tube(0.62, 0.62, 0.02, 32), paint("#12305c", 0.6), x, 0.925, z, false);
      for (let i = 0; i < 26; i++) { const r = 0.1 + i * 0.021, a = i * 0.62; put(room, ball(0.022 + (i % 3) * 0.008, 6, 5), i % 4 ? ICE : AMBER, x + Math.cos(a) * r, 1.35 + Math.sin(i * 1.7) * 0.07, z + Math.sin(a) * r, false); }
    }

    const youTag = document.createElement("span");
    youTag.className = "tag you"; youTag.textContent = "You, the boss";
    const youBubble = document.createElement("div");
    youBubble.className = "bubble"; youBubble.hidden = true;
    labels.append(youTag, youBubble);
    you = {
      id: "boss", name: "Boss", cue: myCue, mug: myMug, pad: myPad, talk: myTalk, state: "free", life: null, phase: 0, pace: 1,
      body: me, drink, vape, puffs, label: youTag, bubble: youBubble, bubbleUntil: 0, g: spot, chair: throne, seat: plan.you, at: { x: plan.you.x, z: plan.you.z }, face, stand: 0, stride: 0, speed: 0, trips: [], meet: null, goal: plan.you, path: null, act: 0,
      top: new THREE.Vector3(plan.you.x, 2.45, plan.you.z), seen: [],
    };

    // The round table in the middle of the hall, where meetings are held. The planet above it is made of light.
    meets = plan.meets;
    const { x: mx, z: mz } = meets[0];
    const beam = new THREE.MeshBasicMaterial({ color: "#8fdcff", transparent: true, opacity: 0.13, depthWrite: false }), wire = new THREE.MeshBasicMaterial({ color: "#a9e6ff", wireframe: true, transparent: true, opacity: 0.55 });
    put(room, tube(0.95, 0.6, 0.98, 8), "#2f3a50", mx, 0.5, mz); put(room, tube(1.4, 1.2, 0.16, 48), "#8f9cb2", mx, 1.04, mz); put(room, tube(1.43, 1.43, 0.04, 48), ICE, mx, 1.0, mz, false);
    put(room, tube(0.98, 0.98, 0.02, 48), "#1b2435", mx, 1.13, mz, false); halo(mx, mz, 0.98, 0.05, AMBER, 1.145);
    for (let i = 0; i < 8; i++) { const a = i * (Math.PI / 4), g = group(room, mx, 1.135, mz); g.rotation.y = -a; put(g, box(0.26, 0.02, 0.5, 0.006), paint("#12305c", 0.5), 1.18, 0, 0, false); put(g, box(0.16, 0.012, 0.05, 0.004), i % 2 ? ICE : AMBER, 1.18, 0.012, 0.12, false); }
    put(room, tube(0.85, 0.3, 0.9, 32), beam, mx, 1.6, mz, false);
    const planet = live(group(room, mx, 2.02, mz)); planet.rotation.z = 0.35; planet.scale.setScalar(0.78); globe = planet;
    put(planet, ball(0.72, 20, 14), wire, 0, 0, 0, false); put(planet, ball(0.6, 20, 14), new THREE.MeshBasicMaterial({ color: "#3f9fe0", transparent: true, opacity: 0.35, depthWrite: false }), 0, 0, 0, false);
    const orbit = shape("orbit", () => new THREE.TorusGeometry(1.02, 0.018, 6, 64)); put(planet, orbit, AMBER, 0, 0, 0, false).rotation.x = edge - 0.35;
    put(planet, ball(0.07, 10, 8), AMBER, 1.02, 0, 0, false);

    // A sign on a glass wall. "side" turns it to the right instead of to the front.
    const nameplate = (x, y, z, wide, text, side) => {
      const p = put(room, new THREE.PlaneGeometry(wide, 0.36), new THREE.MeshLambertMaterial({ map: picture(384, 92, (pen) => {
        pen.fillStyle = "#1b2435"; pen.fillRect(0, 0, 384, 92); pen.textAlign = "center"; pen.fillStyle = "#ffd479"; pen.font = "bold 60px Bahnschrift, 'Segoe UI', sans-serif"; pen.fillText(text, 192, 68);
      }) }), x, y, z, false);
      p.rotation.y = side ? Math.PI / 2 : 0;
    };
    const stool = (x, z, color) => { put(room, tube(0.22, 0.22, 0.08, 20), color, x, 0.45, z); put(room, tube(0.035, 0.035, 0.4, 8), "#4a5157", x, 0.22, z); put(room, tube(0.18, 0.2, 0.03, 16), "#4a5157", x, 0.03, z); };
    const roundTable = ({ x, z }, color) => { put(room, tube(0.62, 0.62, 0.06, 32), color, x, 0.93, z); put(room, tube(0.06, 0.06, 0.9, 10), "#4a5157", x, 0.46, z); put(room, tube(0.32, 0.36, 0.04, 20), "#4a5157", x, 0.04, z); };
    const at = places(plan), { toilet, pantry, games } = plan;

    // Toilet: frosted glass, three cubicles with doors that open for whoever comes, wash basins with a mirror
    const tw = toilet.x - WING / 2, te = tw + WING, tn = toilet.z - WC / 2, ts = tn + WC, [inFrom, inTo] = toilet.door;
    const frost = new THREE.MeshLambertMaterial({ color: "#e3f0f2", transparent: true, opacity: 0.42, depthWrite: false });
    const milky = (x, z, long, across) => {
      const g = group(room, x, 0, z); g.rotation.y = across ? 0 : Math.PI / 2;
      for (const y of [0.05, HIGH]) put(g, box(long, 0.08, 0.08, 0.01), "#262e3d", 0, y, 0);
      for (const side of [-1, 1]) put(g, box(0.07, HIGH, 0.07, 0.01), "#262e3d", (side * long) / 2, HIGH / 2, 0);
      put(g, box(long, HIGH - 0.1, 0.03, 0.005), frost, 0, HIGH / 2, 0, false);
    };
    put(room, box(WING, 0.03, WC, 0.01), "#8794aa", toilet.x, 0.02, toilet.z, false);
    for (let i = 0; i < 10; i++) for (let k = i % 2; k < WC * 2; k += 2) put(room, box(0.5, 0.01, 0.5, 0.002), "#7a879d", tw + i * 0.5 + 0.25, 0.036, tn + k * 0.5 + 0.25, false);
    put(room, box(WING, 2.3, 0.03, 0.005), "#95a3b8", toilet.x, 1.15, tn + 0.02, false); // tiles on the back wall
    milky(tw, toilet.z, WC, false); milky((tw + inFrom) / 2, ts, inFrom - tw, true); milky((inTo + te) / 2, ts, te - inTo, true);
    put(room, box(inTo - inFrom + 0.1, 0.42, 0.1, 0.02), "#1b2435", (inFrom + inTo) / 2, HIGH + 0.17, ts);
    nameplate((inFrom + inTo) / 2, HIGH + 0.17, ts + 0.06, 1.4, "TOILET", false);
    put(room, box(0.05, HIGH - 0.2, 1.2, 0.01), frost, inTo + 0.02, HIGH / 2, ts - 0.65, false); put(room, box(0.12, 0.4, 0.06, 0.02), "#d5d9da", inTo + 0.02, 1.15, ts - 1.15, false);
    const partition = "#7fa9a6";
    for (const x of [...toilet.stalls.map((c) => c - 0.585), toilet.stalls.at(-1) + 0.585]) put(room, box(0.06, 1.85, 1.6, 0.01), partition, x, 1.03, tn + 0.8);
    stalls = toilet.stalls.map((x) => {
      put(room, box(0.42, 0.42, 0.2, 0.05), "#ffffff", x, 0.72, tn + 0.14); put(room, tube(0.2, 0.15, 0.4, 20), "#ffffff", x, 0.22, tn + 0.5); put(room, tube(0.22, 0.22, 0.05, 20), "#eef3f4", x, 0.44, tn + 0.5);
      const door = live(group(room, x - 0.54, 0, tn + 1.6)), light = new THREE.MeshBasicMaterial({ color: "#3ecf82" });
      put(door, box(1.06, 1.7, 0.045, 0.01), "#9cc3bf", 0.54, 1, 0); put(door, box(0.06, 0.14, 0.05, 0.02), "#d5d9da", 0.95, 1, 0.04, false); put(door, ball(0.05, 10, 8), light, 0.95, 1.25, 0.03, false);
      return { x, z: tn + 0.6, door, light, open: 0 };
    });
    put(room, box(0.55, 0.12, 1.9, 0.03), "#f6f4ef", tw + 0.33, 0.95, tn + 2.05); put(room, box(0.45, 0.85, 1.8, 0.03), partition, tw + 0.3, 0.45, tn + 2.05);
    for (const dz of [-0.45, 0.45]) { put(room, tube(0.19, 0.13, 0.04, 20), "#c6dde2", tw + 0.36, 1.01, tn + 2.05 + dz, false); put(room, box(0.18, 0.04, 0.04, 0.01), "#9aa5a9", tw + 0.2, 1.17, tn + 2.05 + dz, false); }
    put(room, box(0.03, 0.9, 1.7, 0.01), "#d8eef3", tw + 0.08, 1.75, tn + 2.05, false);

    // Games corner: a card table and table football
    const { x: gx, z: gz } = games.cards, { x: fx, z: fz } = games.football;
    put(room, box(4.2, 0.03, 6.7, 0.01), ICE, gx, 0.02, (gz + fz) / 2 - 0.05, false); put(room, box(3.95, 0.03, 6.45, 0.01), "#34405a", gx, 0.025, (gz + fz) / 2 - 0.05, false);
    roundTable(games.cards, "#2f6a7d"); for (const p of at.cards) stool(p.x, p.z, "#c9793f");
    put(room, box(0.13, 0.05, 0.19, 0.005), "#c8323c", gx - 0.1, 0.985, gz, false); for (let i = 0; i < 3; i++) put(room, box(0.12, 0.008, 0.18, 0.002), "#ffffff", gx + 0.14 + i * 0.03, 0.966 + i * 0.008, gz + i * 0.03, false).rotation.y = 0.3 + i * 0.5;
    put(room, box(1.6, 0.3, 0.86, 0.03), "#39445a", fx, 0.8, fz); put(room, box(1.46, 0.02, 0.72, 0.004), "#3f9b5a", fx, 0.952, fz, false); put(room, box(0.02, 0.01, 0.72, 0.002), "#ffffff", fx, 0.966, fz, false);
    for (const x of [-0.7, 0.7]) for (const z of [-0.33, 0.33]) put(room, box(0.1, 0.68, 0.1, 0.02), "#2a3348", fx + x, 0.34, fz + z);
    [-0.52, -0.18, 0.18, 0.52].forEach((x, i) => {
      put(room, tube(0.014, 0.014, 1.2, 8), "#c9d0d3", fx + x, 1.06, fz, false).rotation.x = Math.PI / 2;
      put(room, tube(0.028, 0.028, 0.12, 8), "#1d1d1f", fx + x, 1.06, fz + (i % 2 ? 0.58 : -0.58), false).rotation.x = Math.PI / 2;
      for (const z of [-0.2, 0, 0.2]) put(room, box(0.05, 0.14, 0.05, 0.015), i % 2 ? "#d9694a" : "#5b78c9", fx + x, 1.04, fz + z, false);
    });
    football = { x: fx, z: fz, ball: live(put(room, ball(0.035, 10, 8), "#ffffff", fx, 0.99, fz, false)) };

    // PS5 corner: modern rug, media cabinet, animated TV, upright white PS5 console, 2 resting controllers, 2-seat sofa
    const { x: p5x, z: p5z } = games.ps5;
    put(room, box(2.75, 0.028, 2.85, 0.01), "#283a5c", p5x, 0.018, p5z - 0.05, false);
    put(room, box(2.55, 0.03, 2.65, 0.01), "#364f7c", p5x, 0.023, p5z - 0.05, false);
    // Media console cabinet + big flat-screen TV + upright white PS5 console (facing +z toward the sofa)
    const tvUnit = group(room, p5x, 0, p5z - 1.05);
    put(tvUnit, box(1.9, 0.38, 0.44, 0.03), "#2c3238", 0, 0.3, 0);
    put(tvUnit, box(1.94, 0.05, 0.46, 0.02), "#8f9cb2", 0, 0.515, 0);
    for (const lx of [-0.82, 0.82]) for (const lz of [-0.15, 0.15]) put(tvUnit, box(0.06, 0.12, 0.06, 0.01), "#1f2428", lx, 0.06, lz);
    for (const dx of [-0.5, 0.42]) put(tvUnit, box(0.24, 0.025, 0.025, 0.008), "#c8b282", dx, 0.34, 0.225, false);
    // TV stand, bezel and live screen
    put(tvUnit, box(0.42, 0.03, 0.22, 0.01), "#1b1f24", -0.22, 0.555, -0.02);
    put(tvUnit, box(0.1, 0.22, 0.06, 0.015), "#22272e", -0.22, 0.67, -0.04);
    put(tvUnit, box(1.46, 0.86, 0.06, 0.022), "#15191e", -0.22, 1.18, -0.02);
    const ps5Screen = new THREE.MeshBasicMaterial({ map: picture(256, 144, () => {}) });
    drawPs5Screen(ps5Screen.map.image, false, 0); ps5Screen.map.needsUpdate = true;
    live(put(tvUnit, new THREE.PlaneGeometry(1.36, 0.77), ps5Screen, -0.22, 1.18, 0.016, false));
    // Upright white PS5 console beside the TV
    const consoleG = group(tvUnit, 0.72, 0.54, 0.02);
    put(consoleG, tube(0.11, 0.12, 0.024, 18), "#15181d", 0, 0.012, 0); // circular base
    put(consoleG, box(0.088, 0.41, 0.23, 0.018), "#14181f", 0, 0.23, 0); // glossy black center core
    for (const side of [-1, 1]) {
      const plate = put(consoleG, box(0.026, 0.44, 0.255, 0.012), "#f5f7fb", side * 0.056, 0.245, 0);
      plate.rotation.z = side * -0.07; // iconic flared white PS5 side plates
    }
    const ps5Led = new THREE.MeshBasicMaterial({ color: "#ff9e2c" });
    for (const side of [-1, 1]) live(put(consoleG, box(0.012, 0.29, 0.016, 0.004), ps5Led, side * 0.044, 0.29, 0.116, false));
    // Two resting DualSense controllers on the console (hide when picked up by players)
    const restPad0 = live(controller(tvUnit, "#33a8ff")); restPad0.position.set(-0.56, 0.565, 0.13); restPad0.rotation.y = 0.28;
    const restPad1 = live(controller(tvUnit, "#ff5e4d")); restPad1.position.set(0.24, 0.565, 0.13); restPad1.rotation.y = -0.32;
    ps5 = { screen: ps5Screen, led: ps5Led, pads: [restPad0, restPad1], active: false, drawnAt: 0 };
    // 2-seat sofa facing the TV (-z)
    const couch = group(room, p5x, 0, p5z + 0.72);
    for (const lx of [-0.94, 0.94]) for (const lz of [-0.28, 0.28]) put(couch, box(0.08, 0.12, 0.08, 0.015), "#2a3348", lx, 0.06, lz);
    put(couch, box(2.04, 0.22, 0.76, 0.06), "#344454", 0, 0.21, 0); // lower base
    for (const side of [-1, 1]) {
      put(couch, box(0.88, 0.18, 0.62, 0.07), "#44576b", side * 0.45, 0.38, -0.05); // 2 distinct seat cushions (top y = 0.47)
      put(couch, box(0.86, 0.48, 0.18, 0.07), "#44576b", side * 0.45, 0.68, 0.22); // 2 back cushions
      put(couch, box(0.2, 0.54, 0.78, 0.08), "#2c3a48", side * 0.98, 0.39, 0); // armrests
      put(couch, box(0.3, 0.26, 0.1, 0.045), side < 0 ? "#3b7ddd" : "#e5b961", side * 0.72, 0.59, 0.08).rotation.set(0.22, side * -0.4, side * 0.18); // throw pillows
    }
    put(couch, box(2.06, 0.78, 0.22, 0.09), "#344454", 0, 0.56, 0.3); // backrest frame

    // Snooker: cloth, cushions, six pockets and the balls
    const { x: sx, z: sz } = games.snooker, { w: tw2, d: td2 } = TABLE;
    put(room, box(6.4, 0.03, 5, 0.01), COPPER, sx, 0.018, sz, false); put(room, box(6.15, 0.03, 4.75, 0.01), "#3c4a66", sx, 0.024, sz, false);
    const oak = "#2a3348", rail = "#46536d", cloth = "#14653c", cushion = "#0f5431", brass = paint("#c9a24e", 0.15);
    put(room, box(tw2 - 0.08, 0.17, td2 - 0.08, 0.02), oak, sx, 0.79, sz); put(room, box(tw2 - 0.34, 0.04, td2 - 0.34, 0.004), cloth, sx, 0.88, sz, false);
    for (const side of [-1, 1]) {
      put(room, box(tw2, 0.07, 0.12, 0.025), rail, sx, 0.925, sz + side * (td2 / 2 - 0.06)); put(room, box(0.12, 0.07, td2, 0.025), rail, sx + side * (tw2 / 2 - 0.06), 0.925, sz);
      for (const half of [-1, 1]) put(room, box(HX - 0.17, 0.045, 0.05, 0.012), cushion, sx + (half * HX) / 2, 0.922, sz + side * (HZ + 0.025), false);
      put(room, box(0.05, 0.045, HZ * 2 - 0.2, 0.012), cushion, sx + side * (HX + 0.025), 0.922, sz, false);
    }
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) { // turned legs
      const lx = sx + x * (tw2 / 2 - 0.22), lz = sz + z * (td2 / 2 - 0.2);
      put(room, tube(0.1, 0.075, 0.16, 14), oak, lx, 0.63, lz); put(room, tube(0.055, 0.085, 0.34, 14), oak, lx, 0.39, lz); put(room, tube(0.09, 0.055, 0.18, 14), oak, lx, 0.13, lz); put(room, tube(0.075, 0.085, 0.05, 14), brass, lx, 0.03, lz);
    }
    for (const [x, z] of POCKETS) { // pocket, brass collar and net
      put(room, tube(0.082, 0.082, 0.012, 18), "#050706", sx + x, 0.903, sz + z, false);
      put(room, shape("pocket", () => new THREE.TorusGeometry(0.09, 0.017, 8, 24)), brass, sx + x, 0.962, sz + z, false).rotation.x = Math.PI / 2;
      put(room, tube(0.075, 0.035, 0.17, 10), "#2a201a", sx + x * 1.04, 0.68, sz + z * 1.06, false);
    }
    // The long lamp over the table
    put(room, box(2.3, 0.035, 0.035, 0.008), brass, sx, 2.36, sz, false);
    for (const x of [-0.85, 0, 0.85]) { put(room, tube(0.07, 0.19, 0.14, 18), "#1d5b44", sx + x, 2.27, sz, false); put(room, ball(0.055, 10, 8), paint("#fff2c4", 0.95), sx + x, 2.2, sz, false); }
    for (const x of [-1.15, 1.15]) put(room, tube(0.008, 0.008, 0.6, 6), brass, sx + x, 2.66, sz, false);
    snooker = { x: sx, z: sz, balls: BALLS.map((b) => ({ ...b, x: b.at[0], z: b.at[1], vx: 0, vz: 0, on: true, mesh: live(put(room, ball(R, 18, 14), new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.16 }), sx + b.at[0], 0.9 + R, sz + b.at[1], false)) })) };
    drawScore();

    // The printer, in the back corner of the hall
    const printer = group(room, plan.printer.x, 0, plan.printer.z); printer.rotation.y = plan.printer.face;
    put(printer, box(0.8, 0.95, 0.9, 0.05), "#8f9cb2", 0, 0.48, 0); put(printer, box(0.82, 0.18, 0.92, 0.04), "#2f3a50", 0, 1.03, 0); put(printer, box(0.3, 0.05, 0.3, 0.01), ICE, 0.2, 1.13, 0.22, false); put(printer, box(0.3, 0.03, 0.4, 0.01), "#ffffff", 0.45, 0.72, 0);
    for (const [x, z, size] of plants(plan)) { plant(room, x, z, size); halo(x, z, 0.5, 0.05, paint("#d58cff", 0.8), 0.024); }
    // The med bay: a lit floor with its name, four pods and a cabinet
    {
      const { x, z, w: mw, d: md, cabinet: cab } = plan.medBay;
      put(room, box(mw, 0.02, md, 0.005), "#33405a", x, 0.012, z, false); for (const side of [-1, 1]) { put(room, box(0.05, 0.012, md, 0.003), ICE, x + (side * mw) / 2, 0.026, z, false); put(room, box(mw, 0.012, 0.05, 0.003), ICE, x, 0.026, z + (side * md) / 2, false); }
      const name = put(room, new THREE.PlaneGeometry(1.9, 0.5), new THREE.MeshBasicMaterial({ transparent: true, map: picture(384, 100, (pen) => { pen.clearRect(0, 0, 384, 100); pen.fillStyle = "#7be0ad"; pen.textAlign = "center"; pen.font = "bold 76px Bahnschrift, 'Segoe UI', sans-serif"; pen.fillText("MED BAY", 192, 76); }) }), x - mw / 2 + 0.4, 0.03, z + md / 2 - 1.6, false); name.rotation.set(-edge, 0, edge);
      put(room, box(cab.w, 1.5, cab.d, 0.04), "#e6edf5", cab.x, 0.75, cab.z); put(room, box(0.02, 1.3, 0.02, 0.005), "#8d979b", cab.x - cab.w / 2 - 0.005, 0.75, cab.z, false);
      put(room, box(0.02, 0.36, 0.1, 0.005), "#d9382e", cab.x, 1.72, cab.z, false); put(room, box(0.02, 0.1, 0.36, 0.005), "#d9382e", cab.x, 1.72, cab.z, false);
      put(room, box(0.1, 0.36, 0.02, 0.005), "#d9382e", cab.x, 1.0, cab.z + cab.d / 2 + 0.01, false); put(room, box(0.36, 0.1, 0.02, 0.005), "#d9382e", cab.x, 1.0, cab.z + cab.d / 2 + 0.01, false);
    }
    for (const { x, z } of plan.med) {
      const g = group(room, x, 0, z);
      put(g, box(2.1, 0.5, 1.05, 0.2), "#56637a", 0, 0.3, 0); put(g, box(1.9, 0.12, 0.85, 0.05), "#e6edf5", 0, 0.58, 0); put(g, box(0.4, 0.1, 0.6, 0.05), "#8fc4e8", 0.62, 0.68, 0);
      const lid = put(g, tube(0.5, 0.5, 1.85, 20), new THREE.MeshLambertMaterial({ color: "#8fe6d8", transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.62, 0, false); lid.rotation.z = edge;
      put(g, box(0.16, 1.25, 1.05, 0.05), "#39445a", 1, 0.63, 0); put(g, box(0.02, 0.3, 0.09, 0.005), paint("#4be08a", 0.9), 0.91, 1.05, 0, false); put(g, box(0.02, 0.09, 0.3, 0.005), paint("#4be08a", 0.9), 0.91, 1.05, 0, false);
      put(g, box(1.7, 0.04, 0.03, 0.01), paint("#4be08a", 0.9), -0.05, 0.36, 0.53, false);
    }

    // ---- TRAINING ROOM, TELEPORT BAY, HANGAR and TARGET RANGE ----
    {
    const { gym, karaoke: port, golf: bay, dart: range } = plan.fun;
    const roomSign = (text, x, y, z, w) => { // a sign on two thin legs or on a beam
      put(room, box(w + 0.1, 0.52, 0.08, 0.02), RIB, x, y, z - 0.05, false);
      put(room, new THREE.PlaneGeometry(w, 0.42), new THREE.MeshBasicMaterial({ map: picture(512, 80, (pen, W, H) => {
        pen.fillStyle = "#101a2c"; pen.fillRect(0, 0, W, H); pen.fillStyle = "#8fdcff"; pen.fillRect(0, H - 6, W, 6); pen.fillRect(0, 0, W, 4);
        pen.fillStyle = "#ffd479"; pen.font = "bold 46px Bahnschrift, 'Segoe UI', sans-serif"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText(text, W / 2, H / 2 + 2);
      }) }), x, y, z, false);
    };
    // A gate: two posts, a beam and the name of the room, over its back edge
    const gate = (text, x, z, wide, y = 2.6) => { for (const side of [-1, 1]) { put(room, box(0.18, y, 0.18, 0.04), "#39445a", x + side * wide / 2, y / 2, z); put(room, box(0.04, y - 0.6, 0.02, 0.005), ICE, x + side * wide / 2, y / 2, z + 0.1, false); } roomSign(text, x, y, z + 0.1, wide - 0.1); };
    // Training room: dark mat with a hexagon grid of light, running deck, lifting rig, a training robot and a rack
    put(room, box(gym.w - 0.1, 0.03, gym.d - 0.1, 0.01), "#28324a", gym.x, 0.02, gym.z, false);
    for (let i = 0; i <= 4; i++) put(room, box(gym.w - 0.3, 0.012, 0.04, 0.003), ICE, gym.x, 0.035, gym.z - gym.d / 2 + 0.2 + i * (gym.d - 0.4) / 4, false);
    for (let i = 0; i <= 4; i++) put(room, box(0.04, 0.012, gym.d - 0.3, 0.003), ICE, gym.x - gym.w / 2 + 0.2 + i * (gym.w - 0.4) / 4, 0.035, gym.z, false);
    const [tx, tz] = gym.solid[0];
    put(room, box(0.9, 0.14, 1.9, 0.04), "#46536d", tx, 0.16, tz); put(room, box(0.6, 0.02, 1.7, 0.005), ICE, tx, 0.235, tz, false); put(room, box(0.9, 0.3, 0.14, 0.04), "#1f2737", tx, 0.4, tz - 0.9);
    for (const sx of [-0.38, 0.38]) put(room, tube(0.025, 0.025, 1.0, 8), "#c9ced6", tx + sx, 0.7, tz - 0.9);
    put(room, box(0.7, 0.36, 0.03, 0.01), holo, tx, 1.35, tz - 0.9, false);
    const [bx2, bz2] = gym.solid[1];
    put(room, box(1.3, 0.12, 0.5, 0.04), "#c9793f", bx2, 0.5, bz2);
    for (const sx of [-0.55, 0.55]) put(room, box(0.12, 0.92, 0.12, 0.02), "#4a556a", bx2 + sx, 0.46, bz2 - 0.35);
    put(room, tube(0.03, 0.03, 1.5, 8), "#c9ced6", bx2, 1.0, bz2 - 0.35).rotation.z = edge;
    for (const sx of [-0.68, 0.68]) put(room, tube(0.24, 0.24, 0.12, 20), AMBER, bx2 + sx, 1.0, bz2 - 0.35).rotation.z = edge;
    const [cx, cz] = gym.solid[2]; // the training robot
    put(room, tube(0.42, 0.5, 0.12, 24), "#2f3a50", cx, 0.08, cz); put(room, tube(0.09, 0.09, 0.6, 10), "#8f9cb2", cx, 0.42, cz); put(room, box(0.62, 0.72, 0.4, 0.14), "#8f9cb2", cx, 1.05, cz); put(room, tube(0.13, 0.13, 0.05, 20), AMBER, cx, 1.12, cz + 0.2, false).rotation.x = edge;
    put(room, box(0.36, 0.32, 0.34, 0.1), "#46536d", cx, 1.62, cz); put(room, box(0.28, 0.07, 0.02, 0.01), paint("#ff5a4a", 0.95), cx, 1.65, cz + 0.17, false);
    for (const side of [-1, 1]) { put(room, ball(0.13, 12, 10), "#46536d", cx + side * 0.42, 1.28, cz); put(room, box(0.14, 0.14, 0.55, 0.06), "#56637a", cx + side * 0.44, 1.18, cz + 0.28); }
    const [wx, wz] = gym.solid[3];
    put(room, box(0.4, 1.4, 1.6, 0.03), "#2f3a50", wx, 0.7, wz);
    for (let i = 0; i < 4; i++) for (const dz of [-0.5, 0, 0.5]) put(room, box(0.2, 0.12, 0.34, 0.05), i % 2 ? "#c9793f" : "#8f9cb2", wx - 0.16, 0.28 + i * 0.32, wz + dz);
    gate("TRAINING", gym.x, gym.z + gym.d / 2 + 0.1, 4.4, 2.5);

    // Teleport bay: a dais with three pads of light in front of the control bank
    const { x: px3, z: pz3 } = port;
    disc(px3, pz3, 3.3, "#28324a", 0.02); halo(px3, pz3, 3.3, 0.1, ICE, 0.028); halo(px3, pz3, 2.95, 0.04, AMBER, 0.028);
    const ray = new THREE.MeshBasicMaterial({ color: "#8fdcff", transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    for (const [x, z] of [...port.spots.map((p) => [p.x, p.z]), [px3, pz3 + 1.7]]) {
      put(room, tube(0.72, 0.8, 0.05, 32), "#46536d", x, 0.035, z, false); halo(x, z, 0.66, 0.1, ICE, 0.066); put(room, tube(0.4, 0.4, 0.01, 24), paint("#4fb8ea", 0.8), x, 0.062, z, false);
      put(room, tube(0.62, 0.62, 2.3, 24), ray, x, 1.2, z, false); for (const y of [0.7, 1.5, 2.25]) put(room, shape("beamring", () => new THREE.TorusGeometry(0.64, 0.014, 6, 40)), ICE, x, y, z, false).rotation.x = edge;
    }
    const [bankX, bankZ] = port.solid[0];
    put(room, box(5.6, 0.95, 0.6, 0.06), "#2f3a50", bankX, 0.48, bankZ); put(room, box(5.64, 0.06, 0.66, 0.02), "#8f9cb2", bankX, 0.98, bankZ); put(room, box(5.5, 0.04, 0.03, 0.01), AMBER, bankX, 0.8, bankZ + 0.31, false);
    for (let i = 0; i < 9; i++) put(room, box(0.4, 0.03, 0.24, 0.01), [ICE, AMBER, paint("#4be08a", 0.8)][i % 3], bankX - 2.4 + i * 0.6, 1.02, bankZ, false);
    for (const side of [-1, 1]) put(room, box(0.5, 2.9, 0.5, 0.12), "#46536d", bankX + side * 2.75, 1.45, bankZ);
    put(room, box(6, 0.34, 0.5, 0.1), "#46536d", bankX, 2.9, bankZ); put(room, box(5.2, 0.05, 0.03, 0.01), ICE, bankX, 2.78, bankZ + 0.26, false); roomSign("TELEPORT BAY", bankX, 2.35, bankZ + 0.22, 3.4);

    // Hangar: a landing pad with the team's jet, a small pod, crates and the light field that keeps the air in
    slab([[-LOWER + 0.25, fz0 + 0.2], [bay.x + bay.w / 2 - 0.2, fz0 + 0.2], [bay.x + bay.w / 2 - 0.2, fz1 - 0.2], [CHAMFER - LOWER + 0.1, fz1 - 0.2], [-LOWER + 0.25, fz1 - CHAMFER - 0.05]], 0, 0.02, 0.014, "#4a566d");
    const { ship, pod } = bay;
    disc(ship.x, ship.z + 0.1, 3.45, "#333e55", 0.022); halo(ship.x, ship.z + 0.1, 3.45, 0.14, AMBER, 0.03); halo(ship.x, ship.z + 0.1, 2.9, 0.05, ICE, 0.03);
    disc(pod.x, pod.z, 2.1, "#333e55", 0.022); halo(pod.x, pod.z, 2.1, 0.1, AMBER, 0.03);
    for (let i = 0; i < 9; i++) put(room, box(0.5, 0.02, 0.16, 0.005), i % 2 ? "#1a2130" : AMBER, -11.6 + i * 0.5, 0.03, fz1 - 0.5, false);
    const flat = (points, thick) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, z))), { depth: thick, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.06, bevelSegments: 2 });
    const jet = group(room, ship.x, 0, ship.z), SKIN = "#5b6780", DARK = "#232c3f"; // its nose points to the front
    for (const [x, z] of [[0, 1.9], [-0.9, -1], [0.9, -1]]) { put(jet, tube(0.05, 0.05, 0.6, 8), "#8f9cb2", x, 0.35, z); put(jet, box(0.2, 0.12, 0.4, 0.05), DARK, x, 0.08, z); }
    const hull = put(jet, pill(0.62, 3.9), SKIN, 0, 0.98, 0.1); hull.rotation.x = edge; hull.scale.set(1.15, 1, 0.8);
    const nose = put(jet, new THREE.ConeGeometry(0.5, 1.4, 20), DARK, 0, 0.93, 2.55); nose.rotation.x = edge; nose.scale.set(1.15, 1, 0.75);
    live(put(jet, flat([[0.3, 1.3], [3.5, -1.3], [3.6, -1.9], [0.3, -1.7], [-0.3, -1.7], [-3.6, -1.9], [-3.5, -1.3], [-0.3, 1.3]], 0.1), SKIN, 0, 0.92, 0)).rotation.x = edge;
    live(put(jet, flat([[0.6, 0.7], [2.9, -1.15], [2.9, -1.4], [0.6, -0.9], [-0.6, -0.9], [-2.9, -1.4], [-2.9, -1.15], [-0.6, 0.7]], 0.02), DARK, 0, 1.0, 0)).rotation.x = edge;
    const cockpit = put(jet, ball(0.45, 20, 14), new THREE.MeshLambertMaterial({ color: "#7fd0f5", emissive: "#2b6d99", emissiveIntensity: 0.6 }), 0, 1.36, 1.15); cockpit.scale.set(0.95, 0.75, 1.9);
    put(jet, box(0.09, 0.06, 1.7, 0.02), DARK, 0, 1.71, 1.1, false);
    for (const side of [-1, 1]) {
      const engine = put(jet, tube(0.36, 0.42, 1.9, 20), DARK, side * 1.05, 1.18, -1.4); engine.rotation.x = edge; put(jet, tube(0.29, 0.29, 0.05, 20), paint("#5cc8ff", 1), side * 1.05, 1.18, -2.36, false).rotation.x = edge; put(jet, tube(0.27, 0.27, 0.05, 20), paint("#ffb45e", 0.8), side * 1.05, 1.18, -0.45, false).rotation.x = edge;
      const fin = live(put(jet, flat([[0, 0], [1.1, 0], [0.25, 1.15], [-0.1, 1.15]], 0.06), SKIN, side * 1.32, 1.4, -1.3)); fin.rotation.set(0, edge, side * -0.3);
      put(jet, box(0.07, 0.07, 0.5, 0.02), side < 0 ? paint("#ff5a4a", 1) : paint("#4be08a", 1), side * 3.52, 0.95, -1.55, false);
      for (let i = 0; i < 3; i++) put(jet, box(0.5, 0.02, 0.09, 0.005), AMBER, side * (1.7 + i * 0.42), 1.045, -0.75 - i * 0.2, false);
    }
    const small = group(room, pod.x, 0, pod.z); small.rotation.y = 0.5; // a pod for two
    for (const [x, z] of [[-0.6, 0.6], [0.6, 0.6], [0, -0.8]]) put(small, tube(0.05, 0.07, 0.5, 8), "#8f9cb2", x, 0.25, z);
    const shell = put(small, ball(0.95, 24, 16), "#a9b5c8", 0, 1.05, 0); shell.scale.set(1, 0.72, 1.25);
    const glass = put(small, ball(0.62, 20, 14), new THREE.MeshLambertMaterial({ color: "#7fd0f5", emissive: "#2b6d99", emissiveIntensity: 0.6 }), 0, 1.35, 0.5); glass.scale.set(1.05, 0.75, 1.05);
    for (const side of [-1, 1]) { put(small, tube(0.2, 0.26, 1.2, 16), "#46536d", side * 1.05, 0.95, -0.35).rotation.x = edge; put(small, tube(0.18, 0.18, 0.04, 16), paint("#5cc8ff", 1), side * 1.05, 0.95, -0.97, false).rotation.x = edge; }
    const [boxX, boxZ] = bay.solid[3];
    for (const [dx, y, dz, size, color] of [[-0.35, 0.36, 0.1, 0.72, "#46536d"], [0.42, 0.36, -0.1, 0.72, "#c9793f"], [-0.05, 1.02, 0, 0.6, "#56637a"]]) { put(room, box(size, size, size, 0.06), color, boxX + dx, y, boxZ + dz); put(room, box(size * 0.6, 0.05, 0.02, 0.005), ICE, boxX + dx, y + 0.1, boxZ + dz + size / 2, false); }
    const field = new THREE.MeshBasicMaterial({ color: "#6fd0ff", transparent: true, opacity: 0.09, depthWrite: false, side: THREE.DoubleSide }), fieldLong = 6.4 + LOWER - CHAMFER;
    put(room, new THREE.PlaneGeometry(fieldLong, 2.2), field, 6.4 - fieldLong / 2, 1.1, fz1 - 0.06, false); put(room, box(fieldLong, 0.06, 0.1, 0.02), ICE, 6.4 - fieldLong / 2, 0.04, fz1 - 0.06, false);
    for (const x of [6.4 - fieldLong, 6.4]) { put(room, box(0.3, 2.5, 0.3, 0.08), "#39445a", x, 1.25, fz1 - 0.15); put(room, box(0.05, 2.1, 0.02, 0.005), ICE, x, 1.25, fz1 + 0.01, false); }
    gate("HANGAR", (plan.room.x + plan.room.w / 2 + plan.pantry.x - plan.pantry.w / 2) / 2, fz0 + 0.1, 4.6, 2.5);

    // Target range: three floating targets on the left, the firing line on the right, a rack with training gear
    slab([[range.x - range.w / 2 + 0.2, fz0 + 0.2], [LOWER - 0.4, fz0 + 0.2], [LOWER - 0.4, fz1 - CHAMFER - 0.05], [LOWER - CHAMFER - 0.25, fz1 - 0.2], [range.x - range.w / 2 + 0.2, fz1 - 0.2]], 0, 0.02, 0.016, "#28324a");
    const targetMap = picture(128, 128, (pen) => { for (const [r, c] of [[62, "#101a2c"], [56, "#8fdcff"], [46, "#13243f"], [36, "#8fdcff"], [27, "#13243f"], [17, "#ffb45e"], [7, "#ffffff"]]) { pen.fillStyle = c; pen.beginPath(); pen.arc(64, 64, r, 0, 7); pen.fill(); } });
    range.targets.forEach(({ x, z }, i) => {
      put(room, tube(0.28, 0.36, 0.16, 16), "#46536d", x, 0.08, z); put(room, tube(0.05, 0.05, 1, 8), "#8f9cb2", x, 0.6, z);
      put(room, tube(0.56, 0.56, 0.08, 32), RIB, x - 0.05, 1.45, z).rotation.z = edge; put(room, new THREE.CircleGeometry(0.54, 40), new THREE.MeshBasicMaterial({ map: targetMap }), x + 0.01, 1.45, z, false).rotation.y = edge;
      put(room, box(6.6, 0.012, 0.05, 0.004), i === 1 ? AMBER : ICE, 11.8, 0.03, z, false);
    });
    put(room, box(0.09, 0.02, 6, 0.004), AMBER, 14.6, 0.03, range.z, false);
    for (const [i, { x, z }] of range.spots.entries()) halo(x, z, 0.62, 0.06, i ? AMBER : ICE, 0.03);
    const [rackX, rackZ, rackW, rackD] = range.solid[3];
    put(room, box(rackW, 1.5, rackD, 0.05), "#2f3a50", rackX, 0.75, rackZ);
    for (let i = 0; i < 5; i++) { put(room, tube(0.17, 0.17, 0.05, 20), i % 2 ? AMBER : ICE, rackX - 0.32, 1.1, rackZ - 1 + i * 0.5, false).rotation.z = edge; put(room, box(0.06, 0.5, 0.12, 0.03), "#8f9cb2", rackX - 0.32, 0.52, rackZ - 1 + i * 0.5, false); }
    gate("TARGET RANGE", 12.6, fz0 + 0.1, 3.8, 1.75);
    }

    // ---- PANTRY: one big room with all food and supplies. Everything on the back wall faces the room, shelves stand on the right,
    // tables on the left. The front has only a low rail, so you can look in from the hangar.
    {
    const { chiller: cold, fresh, racks, rows, stock, tables } = pantry;
    const west = pantry.x - pantry.w / 2, back = pantry.z - pantry.d / 2, front = back + pantry.d, [upFrom, upTo] = pantry.door;
    for (const [name, at] of Object.entries({ hall, bridge: plan.room, rec: plan.games.ps5, training: plan.fun.gym, teleport: plan.fun.karaoke, hangar: plan.fun.golf.ship, range: plan.fun.dart, pantry, tables: tables[1], medbay: plan.medBay })) roomCenters[name] = { x: at.x, y: 1.0, z: at.z };
    const label = (parent, text, x, y, z, wide, high, color, ink = "#ffffff") => put(parent, new THREE.PlaneGeometry(wide, high), new THREE.MeshBasicMaterial({ map: picture(Math.round((64 * wide) / high), 64, (pen, W, H) => {
      pen.fillStyle = color; pen.fillRect(0, 0, W, H);
      pen.fillStyle = ink; pen.font = "bold 42px Bahnschrift, 'Segoe UI', sans-serif"; pen.textAlign = "center"; pen.textBaseline = "middle"; pen.fillText(text, W / 2, H / 2 + 3, W - 16);
    }) }), x, y, z, false);
    put(room, box(pantry.w, 0.03, pantry.d, 0.01), "#66738a", pantry.x, 0.02, pantry.z, false);
    for (let i = 0; i < Math.floor(pantry.w); i++) for (let k = i % 2; k < pantry.d; k += 2) put(room, box(1, 0.01, 1, 0.002), "#5b677e", west + i + 0.5, 0.036, back + k + 0.5, false);
    // Back wall with the name of the room, glass on the left with an open door
    put(room, box(pantry.w, HIGH + 0.1, 0.14, 0.02), "#4b576d", pantry.x, (HIGH + 0.1) / 2, back + 0.07); put(room, box(pantry.w, 0.14, 0.22, 0.02), AMBER, pantry.x, HIGH + 0.12, back + 0.1);
    put(room, box(5.4, 0.78, 0.2, 0.04), "#1b2435", pantry.x, HIGH + 0.52, back + 0.1); label(room, "PANTRY", pantry.x, HIGH + 0.52, back + 0.21, 5.2, 0.62, "#101a2c", "#ffd479");
    pane(west, (back + upFrom) / 2, upFrom - back, false); pane(west, (upTo + front) / 2, front - upTo, false);
    put(room, box(0.1, 0.42, upTo - upFrom + 0.1, 0.02), "#1b2435", west, HIGH + 0.17, (upFrom + upTo) / 2); nameplate(west + 0.06, HIGH + 0.17, (upFrom + upTo) / 2, 1.5, "PANTRY", true);
    put(room, box(1.2, HIGH - 0.2, 0.05, 0.01), clearGlass, west + 0.65, HIGH / 2, upTo + 0.02, false); put(room, box(0.06, 0.4, 0.12, 0.02), "#d5d9da", west + 1.15, 1.15, upTo + 0.02, false);

    // Counter: coffee machine, toaster, kettle, bottles, bread and fruit, with cupboards above it
    const bar = group(room, pantry.bar.x, 0, back + 0.56), long = pantry.bar.w;
    put(bar, box(long, 0.95, 0.8, 0.04), "#4b576d", 0, 0.48, 0); put(bar, box(long + 0.06, 0.08, 0.88, 0.02), "#a9b5c8", 0, 0.99, 0); put(bar, box(long, 0.025, 0.02, 0.01), ICE, 0, 0.92, 0.42, false);
    for (let i = 0; i < 4; i++) { const x = -long / 2 + (i + 0.5) * (long / 4); put(bar, box(long / 4 - 0.06, 0.7, 0.02, 0.01), "#5b6880", x, 0.48, 0.41, false); put(bar, box(0.3, 0.03, 0.03, 0.01), "#cfd6d8", x, 0.75, 0.43, false); }
    put(bar, box(long, 0.62, 0.42, 0.03), "#5b6880", 0, 2.05, -0.2); for (let i = 0; i < 4; i++) put(bar, box(long / 4 - 0.06, 0.54, 0.02, 0.01), "#76839b", -long / 2 + (i + 0.5) * (long / 4), 2.05, 0.02, false);
    put(bar, box(long - 0.2, 0.03, 0.05, 0.01), AMBER, 0, 1.72, -0.05, false);
    put(bar, box(0.6, 0.6, 0.5, 0.06), "#33393d", -1.6, 1.33, -0.05); put(bar, box(0.34, 0.1, 0.08, 0.02), "#d9694a", -1.6, 1.46, 0.22, false); put(bar, tube(0.07, 0.055, 0.12, 12), "#ffffff", -1.6, 1.12, 0.24, false);
    put(bar, tube(0.13, 0.16, 0.26, 16), "#cfd6d8", -0.98, 1.16, 0); put(bar, box(0.42, 0.26, 0.26, 0.06), "#c9793f", -0.44, 1.16, 0); for (const z of [-0.05, 0.05]) put(bar, box(0.24, 0.1, 0.04, 0.02), "#e2b06a", -0.44, 1.31, z, false);
    [0.05, 0.3, 0.55].forEach((x, i) => bottle(bar, x, 1.035, 0.05, i % 2 ? "chocolate" : "latte"));
    put(bar, box(0.5, 0.12, 0.36, 0.03), "#b3814f", 1.08, 1.09, 0); for (const x of [0.94, 1.08, 1.22]) put(bar, box(0.12, 0.12, 0.3, 0.05), "#d9923b", x, 1.18, 0, false);
    put(bar, tube(0.26, 0.16, 0.1, 20), "#d5d9da", 1.72, 1.08, 0); [["#d9382e", -0.1, 0], ["#e7c15f", 0.1, 0.02], ["#4bb35a", 0, 0.1], ["#f08a2c", 0.01, -0.1]].forEach(([c, x, z]) => put(bar, ball(0.095, 10, 8), c, 1.72 + x, 1.17, z, false));

    // Steel fridge with two doors
    const fridge = group(room, pantry.fridge.x, 0, back + 0.55);
    put(fridge, box(1.4, 2.15, 0.82, 0.05), "#cfd6d8", 0, 1.08, 0); put(fridge, box(0.02, 2.05, 0.02, 0.005), "#7f8b92", 0, 1.08, 0.41, false);
    for (const side of [-1, 1]) put(fridge, box(0.04, 0.8, 0.05, 0.015), "#6f787c", side * 0.1, 1.2, 0.44, false);
    put(fridge, box(0.24, 0.34, 0.02, 0.01), ICE, -0.4, 1.45, 0.42, false);

    // Cold drinks behind glass
    const chiller = group(room, cold.x, 0, back + 0.55);
    put(chiller, box(3.4, 2.22, 0.12, 0.02), "#5f6b81", 0, 1.11, -0.34); put(chiller, box(3.4, 0.34, 0.8, 0.03), "#76839b", 0, 0.17, 0);
    for (const side of [-1, 1]) put(chiller, box(0.1, 2.22, 0.8, 0.02), "#76839b", side * 1.65, 1.11, 0);
    put(chiller, box(3.22, 1.66, 0.04, 0.008), paint("#e6f7ff", 0.65), 0, 1.14, -0.26, false); put(chiller, box(3.42, 0.26, 0.82, 0.02), "#2f6fa8", 0, 2.12, 0.01); label(chiller, "COLD DRINKS", 0, 2.12, 0.43, 2.4, 0.22, "#2f6fa8");
    const DRINK_COLS = ["#2ea852", "#d9382e", "#2b7fd9", "#f0b429", "#78442a", "#48b8c9", "#ffffff"];
    for (let row = 0; row < 4; row++) {
      const sy = 0.42 + row * 0.39;
      put(chiller, box(3.18, 0.03, 0.54, 0.006), "#c7d6dc", 0, sy, 0.04, false);
      for (let col = 0; col < 11; col++) { put(chiller, tube(0.058, 0.058, 0.23, 8), DRINK_COLS[(row * 5 + col) % DRINK_COLS.length], -1.35 + col * 0.27, sy + 0.135, 0.16, false); put(chiller, tube(0.035, 0.04, 0.045, 8), "#ffffff", -1.35 + col * 0.27, sy + 0.26, 0.16, false); }
    }
    for (const dx of [-1.06, 0, 1.06]) { put(chiller, box(1, 1.64, 0.025, 0.006), clearGlass, dx, 1.16, 0.39, false); put(chiller, box(0.03, 1.64, 0.03, 0.006), "#9cb0b8", dx - 0.5, 1.16, 0.39, false); put(chiller, box(0.032, 0.46, 0.04, 0.01), "#55646b", dx + 0.41, 1.16, 0.42, false); }

    // Ready meals: rice triangles on top, lunch boxes below
    const meals = group(room, fresh.x, 0, back + 0.55);
    put(meals, box(2.5, 2.15, 0.12, 0.02), "#5f6b81", 0, 1.08, -0.34); put(meals, box(2.5, 0.52, 0.8, 0.03), "#76839b", 0, 0.26, 0);
    for (const side of [-1, 1]) put(meals, box(0.09, 2.15, 0.8, 0.02), "#76839b", side * 1.2, 1.08, 0);
    put(meals, box(2.34, 1.48, 0.04, 0.008), paint("#f2fff7", 0.55), 0, 1.24, -0.26, false); put(meals, box(2.52, 0.26, 0.82, 0.02), "#c9793f", 0, 2.12, 0.01); label(meals, "FRESH FOOD", 0, 2.12, 0.43, 2.2, 0.22, "#c9793f");
    const triangle = shape("onigiri", () => new THREE.CylinderGeometry(0.10, 0.10, 0.07, 3));
    for (const sy of [1.46, 1.06]) {
      put(meals, box(2.3, 0.03, 0.54, 0.008), "#c9d9d2", 0, sy, 0.06, false);
      for (let i = 0; i < 8; i++) { const x = -0.96 + i * 0.27; put(meals, triangle, "#ffffff", x, sy + 0.1, 0.22, false).rotation.x = Math.PI / 2; put(meals, box(0.1, 0.085, 0.076, 0.006), "#1c2b21", x, sy + 0.065, 0.22, false); }
    }
    put(meals, box(2.3, 0.03, 0.56, 0.008), "#c9d9d2", 0, 0.62, 0.06, false);
    for (let i = 0; i < 5; i++) { put(meals, box(0.36, 0.09, 0.3, 0.015), "#22262b", -0.84 + i * 0.42, 0.68, 0.18, false); put(meals, box(0.31, 0.035, 0.25, 0.008), ["#f2c14e", "#d95b43", "#58a862", "#f5ead6", "#d98236"][i], -0.84 + i * 0.42, 0.735, 0.18, false); }

    // One thing on a shelf. "y" is the top of the shelf.
    const BRIGHT = ["#d9382e", "#f2b830", "#e86f2c", "#2b82c9", "#3ca358", "#8f4ca6"];
    const item = {
      sacks: (g, x, y, z, n) => { put(g, box(0.27, 0.27, 0.24, 0.09), ["#e8dcc0", "#d8c49a", "#c9ab78"][n % 3], x, y + 0.14, z, false); put(g, box(0.15, 0.1, 0.02, 0.005), BRIGHT[n % 6], x, y + 0.14, z + 0.12, false); },
      boxes: (g, x, y, z, n) => { put(g, box(0.22, 0.3, 0.13, 0.015), BRIGHT[n % 6], x, y + 0.16, z, false); put(g, box(0.14, 0.09, 0.01, 0.003), "#fff6e0", x, y + 0.2, z + 0.066, false); },
      cans: (g, x, y, z, n) => { put(g, tube(0.085, 0.085, 0.2, 12), "#c4ccd2", x, y + 0.11, z, false); put(g, tube(0.088, 0.088, 0.13, 12), BRIGHT[(n * 5) % 6], x, y + 0.11, z, false); },
      jars: (g, x, y, z, n) => { put(g, tube(0.08, 0.08, 0.2, 12), ["#c98236", "#a83c2c", "#e2c14a", "#6f8f3a"][n % 4], x, y + 0.11, z, false); put(g, tube(0.083, 0.083, 0.045, 12), "#e6e9ec", x, y + 0.23, z, false); },
      cups: (g, x, y, z, n) => { put(g, tube(0.088, 0.065, 0.17, 10), BRIGHT[n % 6], x, y + 0.1, z, false); put(g, tube(0.09, 0.09, 0.018, 10), "#ffffff", x, y + 0.19, z, false); },
      snacks: (g, x, y, z, n) => put(g, box(0.21, 0.24, 0.13, 0.03), ["#f0544f", "#3fa34d", "#3b8beb", "#f5b82e", "#e87ea1", "#7c5cbf"][(n * 5) % 6], x, y + 0.14, z, false),
      fruit: (g, x, y, z, n) => { const c = ["#d9382e", "#f08a2c", "#4bb35a", "#f2c94c"][n % 4]; put(g, box(0.28, 0.09, 0.3, 0.015), "#b3814f", x, y + 0.05, z, false); for (const [dx, dz] of [[-0.065, -0.07], [0.065, -0.07], [-0.065, 0.07], [0.065, 0.07]]) put(g, ball(0.07, 8, 6), c, x + dx, y + 0.13, z + dz, false); },
      rolls: (g, x, y, z) => { put(g, tube(0.1, 0.1, 0.2, 14), "#f4f6f8", x, y + 0.11, z, false); put(g, tube(0.035, 0.035, 0.205, 8), "#b3a08a", x, y + 0.11, z, false); },
      sprays: (g, x, y, z, n) => { const c = ["#48b8c9", "#7be0ad", "#f2b830"][n % 3]; put(g, tube(0.06, 0.075, 0.18, 10), c, x, y + 0.1, z, false); put(g, box(0.05, 0.06, 0.12, 0.015), "#ffffff", x, y + 0.22, z + 0.02, false); },
      crates: (g, x, y, z, n) => { put(g, box(0.27, 0.25, 0.32, 0.02), n % 2 ? "#c9793f" : "#56637a", x, y + 0.14, z, false); put(g, box(0.12, 0.03, 0.01, 0.003), ICE, x, y + 0.17, z + 0.163, false); },
      medicine: (g, x, y, z) => { put(g, box(0.27, 0.2, 0.2, 0.03), "#f4f6f8", x, y + 0.11, z, false); put(g, box(0.12, 0.04, 0.01, 0.003), "#d9382e", x, y + 0.11, z + 0.102, false); put(g, box(0.04, 0.12, 0.01, 0.003), "#d9382e", x, y + 0.11, z + 0.102, false); },
    };
    // Tall racks along the back wall
    for (const { x, w: wide, name, color, tiers } of racks) {
      const g = group(room, x, 0, back + 0.55);
      put(g, box(wide, 2.15, 0.06, 0.01), "#4a566c", 0, 1.08, -0.36); put(g, box(wide, 0.14, 0.76, 0.02), "#2f3a50", 0, 0.07, 0);
      for (const side of [-1, 1]) put(g, box(0.06, 2.15, 0.76, 0.015), "#5f6b81", side * (wide / 2 - 0.03), 1.08, 0);
      put(g, box(wide, 0.26, 0.8, 0.02), color, 0, 2.12, 0); label(g, name, 0, 2.12, 0.41, wide - 0.3, 0.22, color);
      tiers.forEach((kind, row) => {
        const y = 0.16 + row * 0.46, n = Math.floor((wide - 0.2) / 0.31);
        if (row) put(g, box(wide - 0.1, 0.035, 0.7, 0.008), "#a9b5c8", 0, y - 0.018, 0, false);
        put(g, box(wide - 0.1, 0.03, 0.02, 0.004), color, 0, y - 0.02, 0.36, false);
        for (let i = 0; i < n; i++) for (const z of [-0.14, 0.18]) item[kind](g, (i - (n - 1) / 2) * 0.31, y, z, row * 2 + i + (z > 0 ? 1 : 0));
      });
    }
    // Low shelves in the room, full on both sides
    for (const { x, z, w: wide, d: deep, name, color, tiers } of rows) {
      const g = group(room, x, 0, z);
      put(g, box(wide, 1.4, 0.06, 0.01), "#76839b", 0, 0.7, 0); put(g, box(wide, 0.14, deep, 0.02), "#2f3a50", 0, 0.07, 0);
      for (const side of [-1, 1]) put(g, box(0.06, 1.4, deep, 0.015), "#5f6b81", side * (wide / 2 - 0.03), 0.7, 0);
      put(g, box(2.1, 0.26, 0.08, 0.015), color, 0, 1.55, 0); label(g, name, 0, 1.55, 0.045, 2, 0.22, color); label(g, name, 0, 1.55, -0.045, 2, 0.22, color).rotation.y = Math.PI;
      tiers.forEach((kind, row) => {
        const y = 0.16 + row * 0.44, n = Math.floor((wide - 0.2) / 0.31);
        if (row) put(g, box(wide - 0.1, 0.035, deep - 0.04, 0.008), "#a9b5c8", 0, y - 0.018, 0, false);
        for (const side of [-1, 1]) { put(g, box(wide - 0.1, 0.03, 0.02, 0.004), color, 0, y - 0.02, side * (deep / 2 - 0.02), false); for (let i = 0; i < n; i++) item[kind](g, (i - (n - 1) / 2) * 0.31, y, side * 0.22, row * 2 + i); }
      });
    }
    // Pallets: water, rice sacks and boxes
    stock.forEach(([x, z, wide, deep], n) => {
      const g = group(room, x, 0, z);
      put(g, box(wide, 0.12, deep, 0.02), "#9a6b42", 0, 0.08, 0);
      if (n === 0) for (let y = 0; y < 3; y++) for (const dx of [-0.25, 0.25]) for (const dz of [-0.33, 0.33]) { put(g, box(0.46, 0.34, 0.6, 0.04), "#7fc4ec", dx, 0.32 + y * 0.36, dz, dz > 0); put(g, box(0.47, 0.1, 0.61, 0.03), "#f4f8fb", dx, 0.32 + y * 0.36, dz, false); }
      else for (let y = 0; y < 4; y++) for (const dz of [-0.33, 0.33]) { put(g, box(0.96, 0.22, 0.6, 0.1), y % 2 ? "#e8dcc0" : "#d8c49a", 0, 0.26 + y * 0.21, dz); put(g, box(0.02, 0.1, 0.26, 0.005), "#c9793f", 0.48, 0.26 + y * 0.21, dz, false); }
    });
    // Water, and round tables to eat at
    const water = group(room, pantry.water.x, 0, pantry.water.z);
    put(water, box(0.5, 1.05, 0.5, 0.05), "#ffffff", 0, 0.53, 0); put(water, tube(0.2, 0.2, 0.42), clearGlass, 0, 1.3, 0, false); put(water, tube(0.19, 0.19, 0.28), "#8cc7e6", 0, 1.23, 0, false);
    put(water, box(0.03, 0.06, 0.06, 0.01), "#5b78c9", 0.26, 0.85, -0.1, false); put(water, box(0.03, 0.06, 0.06, 0.01), "#d9694a", 0.26, 0.85, 0.1, false);
    for (const [n, t] of tables.entries()) {
      halo(t.x, t.z, 1.42, 0.05, n % 2 ? AMBER : ICE, 0.045); roundTable(t, "#a9b5c8");
      put(room, tube(0.2, 0.14, 0.05, 20), "#ffffff", t.x, 0.985, t.z); for (let i = 0; i < 5; i++) put(room, box(0.1, 0.05, 0.07, 0.02), i % 2 ? "#e7c15f" : "#c98d4a", t.x + Math.cos(i * 1.26) * 0.1, 1.03, t.z + Math.sin(i * 1.26) * 0.1, false).rotation.y = i;
      for (const [dx, dz, c] of [[-0.36, 0.18, "#d9694a"], [0.34, -0.2, "#5b78c9"]]) put(room, tube(0.06, 0.05, 0.12, 12), c, t.x + dx, 1.02, t.z + dz, false);
    }
    for (const p of at.pantry) stool(p.x, p.z, "#c9793f");
    }

    bake(room);

    route = paths(w, d, furniture(plan));
    const spot3 = (p) => ({ ...stop(p, p.look), sit: Boolean(p.sit), ...(p.seat !== undefined ? { seat: p.seat } : {}) });
    spots = Object.fromEntries(Object.entries(at).map(([name, p]) => [name, Array.isArray(p) ? p.map(spot3) : spot3(p)]));
    const look = (x, z, lx, lz) => stop({ x, z }, { x: lx, z: lz });
    spots.plant = plants(plan).map(([x, z]) => look(x + (x > mid ? -0.7 : 0.7), z + 0.35, x, z));
    spots.window = [look(mid - hall.half + 0.65, hall.z - hall.side / 2, -w, hall.z - hall.side / 2), look(mid - hall.side / 2, north0 + 0.65, mid - hall.side / 2, -d), look(-LOWER + 0.7, fz0 + 2.2, -w, fz0 + 2.2)];
    spots.water = [look(pantry.water.x + 0.9, pantry.water.z, pantry.water.x, pantry.water.z)];
    posts = Object.fromEntries(Object.entries(lookouts(plan)).map(([name, p]) => [name, stop(p, p.look)]));
    matches = []; nextPlay = performance.now() + 4000; nextWander = performance.now() + 2500; nextBoss = performance.now() + 20000;
    drawScore();
    span = (w + d) * 0.7071;
    controls.target.set(0, 0.6, 0);
    resize();
  }

  const mix = THREE.MathUtils.lerp, ramp = THREE.MathUtils.smoothstep;
  // Walking. An agent goes to the first of: a hand-over, the meeting, a free-time place, the own desk.
  const beside = ({ x, z, face }, dx, dz) => {
    const at = { x: x + dx * Math.cos(face) + dz * Math.sin(face), z: z - dx * Math.sin(face) + dz * Math.cos(face) };
    return stop(at, { x, z });
  };
  // A place to stand, free of walls and furniture, looking at something
  const stop = (at, look) => { const p = route.place(at); return { ...p, face: Math.atan2(look.x - p.x, look.z - p.z) }; };
  function turn(desk, face, dt) {
    const off = Math.atan2(Math.sin(face - desk.face), Math.cos(face - desk.face));
    desk.face += Math.sign(off) * Math.min(Math.abs(off), dt * 7);
    return Math.abs(off) < 0.05;
  }
  function given(desk, trip) {
    trip.given = true;
    if (trip.text) say(desk, trip.text);
    if (desk === you) { // looking at the staff: the boss asks, the agent answers with its real work
      if (trip.ask) say(you, trip.ask, 1500);
      const staff = desks.get(trip.visit);
      if (staff && staff.goal === staff.seat) staff.answer = performance.now() + (calm.matches ? 0 : 1500);
      return;
    }
    const to = trip.toId ? desks.get(trip.toId)?.g : you.g;
    if (calm.matches || !to) return;
    const mesh = sheet.clone(); mesh.visible = false; scene.add(mesh);
    const end = trip.toId ? new THREE.Vector3(0.6, 1.15, 0.78) : new THREE.Vector3(0.92, 1.16, 0.95);
    flights.push({ mesh, from: new THREE.Vector3(desk.at.x + Math.sin(desk.face) * 0.5, 1.5, desk.at.z + Math.cos(desk.face) * 0.5), to: to.localToWorld(end), start: performance.now(), time: 650, high: 0.35 });
  }
  function step(desk, dt) {
    if (calm.matches) { // no walking: just be there
      for (const trip of desk.trips.splice(0)) given(desk, trip);
      desk.life = null;
      const goal = desk.goal = desk.report || desk.meet || desk.seat;
      Object.assign(desk, { at: { x: goal.x, z: goal.z }, face: goal.face, stand: goal === desk.seat ? 0 : 1, speed: 0, path: null });
      return;
    }
    const trip = desk.trips[0], life = !trip && !desk.report && !desk.meet && desk.life && desk.life.from < performance.now() ? desk.life : null, goal = trip || desk.report || desk.meet || life?.steps[life.i] || desk.seat;
    if (goal !== desk.goal) Object.assign(desk, { goal, path: null, act: 0 });
    desk.speed = 0;
    if (Math.hypot(goal.x - desk.at.x, goal.z - desk.at.z) > 0.01) {
      if (desk.stand < 1) { desk.stand = Math.min(1, desk.stand + dt * 2.6); return; }
      if (!desk.path) {
        desk.path = route(desk.at, goal);
        // No way to get there: never through a wall. A paper stays undelivered, else wait here for the next plan.
        if (!desk.path) { if (trip) { desk.trips.shift(); if (trip.text) say(desk, trip.text); } else if (life) desk.life = null; else desk.path = []; return; }
      }
      if (!desk.path.length) return;
      let left = PACE * desk.pace * dt;
      while (left > 0 && desk.path.length) {
        const [next] = desk.path, dx = next.x - desk.at.x, dz = next.z - desk.at.z, far = Math.hypot(dx, dz);
        if (far > 0.05) turn(desk, Math.atan2(dx, dz), dt);
        const go = Math.min(far, left);
        if (far > 0) { desk.at.x += (dx / far) * go; desk.at.z += (dz / far) * go; }
        left -= go;
        if (go === far) desk.path.shift();
      }
      desk.speed = 1; desk.stride += dt * PACE * desk.pace * ((Math.PI * 2) / 1.35); // two steps every 1.35 units, so feet do not slide
      return;
    }
    const faced = turn(desk, goal.face, dt);
    if (trip) {
      desk.act += dt;
      if (desk.act > 0.5 && !trip.given) given(desk, trip);
      if (desk.act > (trip.stay || 1.3)) desk.trips.shift();
    } else if (life) {
      desk.act += dt;
      if (goal.sit && faced) desk.stand = Math.max(0, desk.stand - dt * 2.6);
      if (desk.act > goal.stay && ++life.i === life.steps.length) desk.life = null;
    } else if (goal === desk.seat && faced) {
      desk.stand = Math.max(0, desk.stand - dt * 2.6);
    }
  }
  // Whoever needs the boss gets up and waits in front of the boss's desk until answered. Three fit; more wait at their desks.
  function queueForBoss() {
    const all = [...desks.values()];
    for (const desk of all) if (desk.state !== "asking") desk.report = null;
    for (const desk of all) {
      if (desk.state !== "asking" || desk.report) continue;
      const slot = [0, 1, 2].find((n) => !all.some((d) => d.report?.slot === n));
      if (slot !== undefined) desk.report = { ...beside(you.seat, [0.5, -0.4, -1.2][slot], 2.1), slot };
    }
  }
  // Puts everyone of a discussion around a table. Two discussions fit; more stay at their desks.
  function gather(groups) {
    const places = new Map();
    groups.slice(0, meets.length).forEach((ids, n) => {
      const here = ids.filter((id) => desks.has(id)), { x, z, rx, rz } = meets[n];
      here.forEach((id, i) => {
        const a = -0.4 + (i / here.length) * Math.PI * 2;
        places.set(id, { ...stop({ x: x + Math.cos(a) * rx, z: z + Math.sin(a) * rz }, { x, z }), group: here, turn: i, table: n });
      });
    });
    for (const [id, desk] of desks) {
      const next = places.get(id) || null;
      if (JSON.stringify(next) !== JSON.stringify(desk.meet)) desk.meet = next;
    }
  }

  // Office life: only agents without work do it, and it is only drawing. Work, papers and meetings end it at once.
  const out = (desk) => desk.life !== null || desk.goal !== desk.seat;
  const expects = (desk) => you.trips.some((trip) => trip.visit === desk.id) || [...desks.values()].some((d) => d.trips.some((trip) => trip.toId === desk.id && !trip.given));
  const settled = (desk) => { const goal = desk.life?.steps[desk.life.i]; return Boolean(goal) && goal === desk.goal && !desk.speed && desk.act > 0; };
  const one = (list) => list[Math.floor(Math.random() * list.length)];
  function pick(count) { // random free agents, first those at their desk, else those who play
    const free = [...desks.values()].filter((d) => d.state === "free" && !d.trips.length && !d.meet && !expects(d)).map((d) => [Math.random(), d]).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
    const home = free.filter((d) => !out(d));
    return (home.length ? home : free.filter((d) => d.life?.match && d.life.kind !== "snooker")).slice(0, count);
  }
  const shuffled = (list) => list.map((p) => [Math.random(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
  const send = (crew, kind, steps, match = null) => crew.forEach((desk, i) => { desk.life = { kind, steps: steps(i), i: 0, from: performance.now() + i * 700, crew: crew.map((d) => d.id), match }; });
  const idleBoss = () => you && !you.life && !you.trips.length && you.goal === you.seat && !you.stand;

  // What a free agent does at the desk, for a while. Everybody has a favourite.
  function fidget(desk, now) {
    const kinds = [null, null, "phone", "game", "stretch", "yawn", "doze", "spin", desk.habit, desk.habit, desk.hobby, desk.hobby, "chat", "window"];
    desk.idle = one(kinds);
    const [from, to] = { stretch: [3, 6], yawn: [3, 5], spin: [4, 8], doze: [10, 25], phone: [12, 40], game: [15, 45] }[desk.idle] || [5, 30];
    desk.idleUntil = now + (from + Math.random() * (to - from)) * 1000;
  }
  // Something from the shelves of the pantry, and then a seat at one of its tables when there is a free one
  const freeSeats = () => { const used = [...desks.values()].map((d) => d.life?.steps[1]?.seatAt); return shuffled(spots.pantry.map((p, seatAt) => ({ ...p, seatAt })).filter((p) => !used.includes(p.seatAt))); };
  function getSnack(desk) {
    const taken = [...desks.values()].filter((d) => d.life?.kind === "snack").map((d) => d.life.steps[0].spot), [shelf] = shuffled(spots.snack.map((p, spot) => ({ ...p, spot })).filter((p) => !taken.includes(p.spot))), [seat] = freeSeats();
    if (shelf) send([desk], "snack", () => [{ ...shelf, stay: 5 + Math.random() * 4 }, ...(seat ? [{ ...seat, stay: 16 + Math.random() * 16 }] : [])]);
  }
  // A short walk for no big reason: a plant, a window, some water or a chat at somebody's desk
  function wander(desk) {
    const kind = Math.random() < 0.4 ? desk.hobby : one(["plant", "window", "water", "chat", "snack", "snack", "gym", "karaoke", "golf", "dart"]);
    if (kind === "snack") { getSnack(desk); return; }
    if (kind === "chat") {
      const friend = one([...desks.values()].filter((d) => d !== desk && !out(d) && !d.meet));
      if (friend) { send([desk], kind, () => [{ ...beside(friend.seat, -1.45, -0.4), stay: 8 + Math.random() * 12 }]); desk.life.friend = friend.id; }
      return;
    }
    const taken = [...desks.values()].filter((d) => d.life?.kind === kind).map((d) => d.life.steps[0].spot), free = spots[kind].map((p, spot) => ({ ...p, spot })).filter((p) => !taken.includes(p.spot));
    if (free.length) send([desk], kind, () => [{ ...one(free), stay: 6 + Math.random() * 10 }]);
  }
  // Now and then the boss leaves the desk to join in: a kopi, something from the pantry, or a look at a game with a friendly word
  function bossJoins() {
    const match = one(matches.filter((m) => m.kind !== "snooker"));
    if (match && Math.random() < 0.55) {
      you.life = { kind: "watch", steps: [{ ...posts[match.kind], cheer: true, stay: 10 + Math.random() * 10 }], i: 0, from: performance.now(), crew: ["boss"] };
      return;
    }
    const pickRoom = one(["pantry", "snack", "gym", "karaoke", "golf", "dart"]);
    if (pickRoom === "pantry") {
      you.life = { kind: "pantry", steps: [{ ...spots.counter[3], stay: 10 + Math.random() * 10 }], i: 0, from: performance.now(), crew: ["boss"] };
    } else {
      you.life = { kind: pickRoom, steps: [{ ...one(spots[pickRoom]), stay: 8 + Math.random() * 10 }], i: 0, from: performance.now(), crew: ["boss"] };
    }
  }

  // ---- snooker: the players walk around the table, aim and shoot. The scores are just for fun.
  function startSnooker(crew) {
    const match = { kind: "snooker", least: 2, left: Infinity, players: crew.map((d) => d.id), names: crew.map((d) => d.name), score: [0, 0], turn: Math.floor(Math.random() * 2), phase: "walk", t: 0, shot: null, colour: false, over: false };
    snooker.balls.forEach(spot); showBalls();
    match.shots = 0;
    matches.push(match);
    send(crew, "snooker", (i) => [{ ...spots.snooker[i], stay: Infinity }], match);
  }
  const showBalls = () => { for (const b of snooker.balls) { b.mesh.visible = b.on; b.mesh.position.set(snooker.x + b.x, 0.9 + R, snooker.z + b.z); } };
  // Back on its own spot, or a little further along when another ball is there
  function spot(b) {
    let [x] = b.at; const z = b.at[1];
    while (x > -HX + R && snooker.balls.some((o) => o !== b && o.on && Math.hypot(o.x - x, o.z - z) < R * 2.1)) x -= 0.1;
    Object.assign(b, { x, z, vx: 0, vz: 0, on: true });
  }
  function aimShot(m, shooter, other) {
    const white = snooker.balls[0], shot = chooseShot(snooker.balls, m.colour), { ux, uz } = shot;
    const x = snooker.x + white.x, z = snooker.z + white.z;
    // Behind the white ball, just off the table, with the cue under the right shoulder
    const edge = (p, u, half) => (Math.abs(u) < 1e-3 ? Infinity : (half + u * p) / Math.abs(u));
    const back = Math.max(0.6, Math.min(edge(white.x, ux, TABLE.w / 2 + 0.24), edge(white.z, uz, TABLE.d / 2 + 0.24)));
    const stand = route.place({ x: x - ux * back - uz * 0.17, z: z - uz * back + ux * 0.17 });
    shooter.life.steps[0] = { ...stand, face: Math.atan2(ux, uz), stay: Infinity };
    const side = other === you ? 1 : -1, wait = spots.snooker[stand.x < snooker.x ? 1 : 0];
    other.life.steps[0] = { ...wait, z: wait.z + side * 0.3, stay: Infinity };
    m.shot = { ...shot, x, z, potted: [] };
  }
  function playSnooker(m, players, dt) {
    const crew = m.players.map((id) => players.find((d) => d.id === id)), shooter = crew[m.turn], other = crew[1 - m.turn];
    if (m.over) { m.t += dt; if (m.t > 5) m.left = 0; return; }
    if (!m.shot) { m.phase = "walk"; aimShot(m, shooter, other); return; }
    if (m.phase === "walk") { if (settled(shooter)) { m.phase = "aim"; m.t = 0; } return; }
    m.t += dt;
    const white = snooker.balls[0];
    if (m.phase === "aim") { if (m.t > STROKE) { m.phase = "roll"; m.t = 0; white.vx = m.shot.ux * m.shot.speed; white.vz = m.shot.uz * m.shot.speed; } return; }
    m.shot.potted.push(...rollBalls(snooker.balls, Math.min(dt, 0.1)));
    showBalls();
    if (m.t < 1.3 || snooker.balls.some((b) => b.on && (b.vx || b.vz))) return;
    // Real rule: a foul scores nothing for the shooter, the opponent gets the penalty: at least 4, or the value of the ball aimed at if higher. The shooter keeps their own score.
    const { potted, value: aimed } = m.shot, foul = potted.includes(white), good = foul ? [] : potted.filter((b) => (m.colour ? b.value > 1 : b.value === 1));
    const penalty = Math.max(4, aimed || 0);
    const points = m.colour ? good[0]?.value || 0 : good.length;
    m.score[m.turn] += points;
    if (foul) m.score[1 - m.turn] += penalty;
    // Callouts: a visit is one player's run of pots with no miss. Break and run = a visit that reaches 10 points.
    m.visit = points ? (m.visit || 0) + points : 0;
    m.maxBehind ??= [0, 0];
    for (const i of [0, 1]) m.maxBehind[i] = Math.max(m.maxBehind[i], m.score[1 - i] - m.score[i]);
    if (m.visit >= 10 && m.visit - points < 10) say(shooter, "Break and run!", 3000);
    for (const b of potted) if (b.value !== 1) spot(b); // the white and the colours come back
    showBalls();
    if (good.some((b) => b.value >= 5)) say(shooter, one(["Fuh! Masuk!", "Tengok tu!", "Cun!"]), 2500);
    else if (foul) say(other, "Foul! Putih masuk.", 2500);
    else if (!points && Math.random() < 0.2) say(other, one(["Haha, lari!", "Giliran saya!", "Sikit lagi tu."]), 2500);
    m.colour = points > 0 && !m.colour;
    if (!points) m.turn = 1 - m.turn;
    m.shot = null;
    if ((!m.colour && !snooker.balls.some((b) => b.on && b.value === 1)) || ++m.shots >= 40) { // the frame is over
      if (m.score[0] === m.score[1]) m.score[m.turn] += 7; // the black decides
      const best = m.score[0] > m.score[1] ? 0 : 1;
      m.over = true; m.t = 0; wins[m.names[best]] = (wins[m.names[best]] || 0) + 1; write("office-snooker", wins);
      // Dish: the winner leads by 20 or more at the end. Reverse dish: the winner was 10 or more behind at some point and still won. Run out: the winner's last visit was unbroken to the end.
      const lines = [];
      if ((m.maxBehind?.[best] ?? 0) >= 10) lines.push("Reverse dish!");
      if (m.score[best] - m.score[1 - best] >= 20) lines.push("Dish!");
      if (m.visit > 0 && m.turn === best) lines.push("Run out!");
      say(crew[best], [...lines, "Menang! \u{1F3C6}"].join(" "), 4000);
    }
  }
  function drawScore() {
    const m = matches.find((x) => x.kind === "snooker");
    const top = Object.entries(wins).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const text = JSON.stringify([m?.names, m?.score, m?.turn, m?.over, top]);
    if (!score || text === scoreText) return;
    scoreText = text;
    const pen = score.map.image.getContext("2d"), write3 = (words, x, y, size, color, align = "center") => { pen.font = `bold ${size}px 'Segoe UI', sans-serif`; pen.fillStyle = color; pen.textAlign = align; pen.fillText(words, x, y, 240); };
    pen.fillStyle = "#12302a"; pen.fillRect(0, 0, 512, 264);
    write3("\u{1F3B1} SNOOKER", 256, 42, 34, "#ffd479");
    if (m) {
      m.names.forEach((name, i) => {
        const x = 130 + i * 252, short = name.length > 13 ? name.slice(name.indexOf("-") + 1) : name;
        write3(short, x, 90, 32, !m.over && m.turn === i ? "#7be0ad" : "#ffffff"); write3(String(m.score[i]), x, 186, 92, "#ffffff"); write3(`Wins ${wins[name] || 0}`, x, 236, 28, "#cfdcdc");
      });
      write3("vs", 256, 160, 28, "#cfdcdc");
    } else {
      write3(top.length ? "Top players" : "Table is free", 256, 90, 30, "#ffffff");
      top.forEach(([name, n], i) => { write3(name, 70, 138 + i * 44, 30, "#ffffff", "left"); write3(`${n} win${n > 1 ? "s" : ""}`, 444, 138 + i * 44, 30, "#7be0ad", "right"); });
    }
    score.map.needsUpdate = true;
  }

  function life(dt) {
    const now = performance.now(), all = [...desks.values()], crowd = [...all, you];
    for (const d of all) {
      if (d.life && (d.state !== "free" || d.trips.length || d.meet || expects(d))) {
        if (d.life.kind === "ps5" && d.bubble.textContent === "playing PS5") { d.bubble.hidden = true; d.bubbleUntil = 0; }
        d.life = null;
      }
      if (now > d.idleUntil) fidget(d, now);
      const pastime = d.state === "free" && !calm.matches && LEISURE[d.life?.kind || d.idle];
      const nextText = pastime ? `${d.baseStatus || "Free"}, ${pastime}` : (d.baseStatus || "Free");
      if (d.status.textContent !== nextText && d.label.dataset.state !== "new") {
        d.status.textContent = nextText;
        d.label.ariaLabel = `${d.name}, ${nextText}`;
        if (d.id === selectedId) syncCard();
      }
    }
    if (you.life && you.trips.length) you.life = null;
    // A match ends when its time is over or when nobody is left to play with
    matches = matches.filter((m) => {
      const players = crowd.filter((d) => d.life?.match === m);
      if (players.length >= m.least) { if (m.kind === "snooker") playSnooker(m, players, dt); else if (players.every(settled)) m.left -= dt; }
      if (players.length >= m.least && m.left > 0) return true;
      for (const d of players) d.life = null;
      return false;
    });
    drawScore();
    if (due("round") && (you.trips.length || round())) done("round");
    if (due("toilet")) {
      const crew = pick(1), busy = all.filter((d) => d.life?.kind === "toilet").map((d) => d.life.steps[0].place), [free] = shuffled(spots.stalls.filter((p) => !busy.includes(p)));
      if (crew.length && free) { send(crew, "toilet", () => [{ ...free, place: free, stay: 9 + Math.random() * 12 }, { ...spots.sink, stay: 4 }]); done("toilet"); }
    }
    if (due("pantry") && !all.some((d) => d.life?.kind === "pantry")) { // alone, or with two to four
      const crew = pick(Math.random() < 0.4 ? 1 : 2 + Math.floor(Math.random() * 3)), seats = freeSeats();
      if (crew.length && seats.length >= crew.length) { send(crew, "pantry", (i) => [{ ...spots.counter[i], stay: 4 }, { ...seats[i], stay: 30 + Math.random() * 30 }]); done("pantry"); }
    }
    const free = all.filter((d) => d.state === "free"), room = Math.ceil(free.length / 2) - free.filter(out).length; // at least half stay at their desks
    if (now > nextWander) {
      nextWander = now + 3000 + Math.random() * 11000;
      const [desk] = room > 0 ? pick(1) : [];
      if (desk && !out(desk)) wander(desk);
    }
    if (now > nextPlay) {
      nextPlay = now + 6000 + Math.random() * 14000;
      const canSnooker = !matches.some((m) => m.kind === "snooker"), canPs5 = !matches.some((m) => m.kind === "ps5");
      // Snooker and PS5: agent against agent, or against the boss
      if (canPs5 && (!canSnooker || Math.random() < 0.5) && Math.random() < 0.7) {
        const boss = idleBoss() && Math.random() < 0.45, crew = pick(boss ? 1 : 2).filter((d) => !out(d));
        if (boss) crew.push(you);
        if (crew.length === 2) {
          const match = { kind: "ps5", least: 2, left: 35 + Math.random() * 55 };
          matches.push(match);
          send(crew, "ps5", (i) => [{ ...spots.ps5[i], stay: Infinity }], match);
          if (boss) say(you, "Jom PS5!", 3000);
        }
      } else if (canSnooker && Math.random() < 0.65) {
        const boss = idleBoss() && Math.random() < 0.5, crew = pick(boss ? 1 : 2).filter((d) => !out(d));
        if (boss) crew.push(you);
        if (crew.length === 2) { startSnooker(crew); if (boss) say(you, "Jom snooker!", 3000); }
      } else {
        const open = shuffled([["cards", 2, 4], ["football", 2, 2], ["ps5", 2, 2]]).filter(([kind, least]) => least <= room && !matches.some((m) => m.kind === kind))[0];
        if (open) {
          const [kind, least, most] = open, crew = pick(Math.min(room, least + Math.floor(Math.random() * (most - least + 1))));
          if (crew.length >= least && !crew.some(out)) { const match = { kind, least, left: 30 + Math.random() * 60 }, at = spots[kind]; matches.push(match); send(crew, kind, (i) => [{ ...at[i], stay: Infinity }], match); }
        }
      }
    }
    if (now > nextBoss) { nextBoss = now + 25000 + Math.random() * 45000; if (idleBoss()) bossJoins(); }
    // A cubicle door opens inwards for someone who comes or goes, and closes behind whoever is in
    for (const s of stalls) {
      const here = all.filter((d) => Math.abs(d.at.x - s.x) < 0.5 && d.at.z < s.z + 2.1), taken = here.some((d) => settled(d) && d.life.kind === "toilet" && d.life.i === 0), want = here.length && !taken ? 1 : 0;
      s.open += Math.sign(want - s.open) * Math.min(Math.abs(want - s.open), dt * 4);
      s.door.rotation.y = s.open * 1.5; s.light.color.set(taken ? "#e5484d" : "#3ecf82");
    }
    const playing = all.some((d) => d.life?.kind === "football" && settled(d)), u = now / 1000;
    if (playing) football.ball.position.set(football.x + Math.sin(u * 3.1) * 0.5 + Math.sin(u * 7.3) * 0.15, 0.99, football.z + Math.sin(u * 4.7) * 0.28);
    // PS5 corner: update resting controllers, console LED, animated TV screen and playing PS5 bubble/status
    if (ps5) {
      const ps5Players = crowd.filter((d) => d.life?.kind === "ps5" && settled(d));
      for (const d of ps5Players) {
        const cur = d.life.steps[d.life.i];
        if (!cur.announced) { cur.announced = true; say(d, "playing PS5", 5000); }
      }
      const takenSeats = new Set(ps5Players.map((d) => d.life.steps[d.life.i].seat));
      ps5.pads.forEach((pad, i) => { pad.visible = !takenSeats.has(i); });
      const active = ps5Players.length > 0;
      ps5.led.color.set(active ? "#33a8ff" : "#ff9e2c");
      if (active) {
        if (!ps5.active || now - ps5.drawnAt > 80) {
          ps5.active = true; ps5.drawnAt = now;
          drawPs5Screen(ps5.screen.map.image, true, u);
          ps5.screen.map.needsUpdate = true;
        }
      } else if (ps5.active) {
        ps5.active = false;
        drawPs5Screen(ps5.screen.map.image, false, 0);
        ps5.screen.map.needsUpdate = true;
      }
      const bossTag = you.life?.kind === "ps5" ? "You, the boss · playing PS5" : "You, the boss";
      if (you.label.textContent !== bossTag) you.label.textContent = bossTag;
    }
  }
  // Puts a hand on a point in the room: bends the elbow to the right length, then turns the shoulder to it
  const UPPER = 0.29, FORE = 0.275, point = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function reach(body, arm, target, share) {
    const to = body.worldToLocal(point.copy(target)).sub(arm.shoulder.position), far = Math.min(UPPER + FORE - 0.005, Math.max(0.16, to.length()));
    const bend = Math.acos(Math.max(-1, Math.min(1, (far * far - UPPER * UPPER - FORE * FORE) / (2 * UPPER * FORE))));
    const have = new THREE.Vector3(0, -UPPER - FORE * Math.cos(bend), FORE * Math.sin(bend)).normalize();
    arm.shoulder.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(have, to.normalize()), share);
    arm.elbow.rotation.set(mix(arm.elbow.rotation.x, -bend, share), 0, 0);
  }
  // The cue: upright at the side while waiting or walking. To shoot, the player bends down slowly, takes a
  // few practice strokes, draws back, follows through and stands up again.
  function holdCue(desk, t) {
    const m = desk.life?.match, { body, cue } = desk;
    cue.visible = desk.life?.kind === "snooker";
    if (!cue.visible) return;
    const mine = m.players[m.turn] === desk.id && settled(desk) && !m.over && m.shot;
    const down = !mine ? 0 : m.phase === "aim" ? ramp(m.t, 0, 0.8) : m.phase === "roll" ? 1 - ramp(m.t, 0.7, 1.3) : 0;
    const face = body.g.rotation.y, at = (x, y, z) => new THREE.Vector3(desk.at.x + x * Math.cos(face) + z * Math.sin(face), y, desk.at.z - x * Math.sin(face) + z * Math.cos(face));
    const upright = at(-0.42, 0.9, 0.18);
    if (!down) {
      if (!desk.speed) arms(body, -0.45, -0.6, -0.1, -0.15, 0.08);
      cue.position.copy(upright); cue.quaternion.identity();
      if (m.over && m.score[m.players.indexOf(desk.id)] === Math.max(...m.score)) arms(body, -0.4, -0.2, -2.8, -0.2, 0.3);
      return;
    }
    const { x, z, ux, uz } = m.shot;
    // How far the tip is behind the white ball
    let gap = 0.07;
    if (m.phase === "aim") {
      if (m.t < 1.9) gap += Math.max(0, Math.sin((m.t - 0.8) * 8)) * 0.16 * ramp(m.t, 0.8, 1);
      else if (m.t < 2.35) gap += 0.24 * ramp(m.t, 1.9, 2.25);
      else gap = mix(0.31, -0.03, ramp(m.t, 2.35, STROKE));
    } else gap = mix(-0.03, -0.2, ramp(m.t, 0, 0.25));
    const tip = new THREE.Vector3(x - ux * (R + gap), 0.9 + R, z - uz * (R + gap)), along = new THREE.Vector3(ux, -0.11, uz).normalize();
    cue.position.copy(tip).addScaledVector(along, -0.88).lerp(upright, 1 - down);
    cue.quaternion.setFromUnitVectors(UP, along).slerp(new THREE.Quaternion(), 1 - down);
    body.body.rotation.set(0.95 * down, 0, 0); body.head.rotation.set(-0.75 * down, 0, 0);
    body.body.updateWorldMatrix(true, false);
    // One hand bridges near the ball, the other holds the butt and moves with the stroke
    const feet = Math.max(0.3, (x - desk.at.x) * ux + (z - desk.at.z) * uz), grip = Math.min(1.55, Math.max(0.6, feet - 0.1)), bridge = Math.max(0.2, grip - 0.6);
    const onCue = (far) => new THREE.Vector3(x - ux * far, 0.9 + R + 0.11 * far, z - uz * far);
    reach(body.body, body.left, onCue(bridge), down);
    reach(body.body, body.right, onCue(grip + gap), down);
  }
  // What someone does with the hands at a free-time place
  function leisure(desk, t, p) {
    const { body, life } = desk, { left, right, head } = body, s = Math.sin, { kind } = life;
    if (kind === "toilet" && life.i === 0) { arms(body, -0.72, -1.25, -0.72 + s(p * 3) * 0.05, -1.25, -0.2); desk.gadget.visible = true; head.rotation.x = 0.3; }
    else if (kind === "toilet") { arms(body, -0.85 + s(p * 9) * 0.1, -0.45, -0.85 - s(p * 9) * 0.1, -0.45, -0.28); head.rotation.x = 0.22; }
    else if (kind === "pantry" && life.i === 0) { arms(body, -0.6, -0.6, -1.15 + s(p * 3) * 0.15, -0.4, 0.05); head.rotation.x = 0.12; }
    else if (kind === "pantry") {
      const lift = drinking((p % 9) / 4)[1], talkers = life.crew.filter((id) => { const d = desks.get(id); return d?.life?.kind === "pantry" && d.life.i === 1 && settled(d); });
      arms(body, -0.55, -0.95, -0.55, -0.95, 0.1); aim(right, 1, 1, lift);
      desk.mug.visible = true; desk.mug.position.set(mix(0.5, 0.03, lift), mix(0.5, 0.9, lift), mix(0.6, 0.36, lift)); desk.mug.rotation.x = -0.9 * lift;
      if (talkers.length > 1 && talkers[Math.floor(t / 3) % talkers.length] === desk.id && !lift) {
        left.shoulder.rotation.x = -0.85 + s(p * 5) * 0.28; left.elbow.rotation.x = -0.9 + s(p * 4) * 0.3; head.rotation.set(s(p * 6) * 0.05, s(p * 1.4) * 0.4, 0);
        desk.talk.visible = true; desk.talk.position.set(desk.at.x + 0.4, 2.1 + s(p * 5) * 0.03, desk.at.z - 0.4);
      } else head.rotation.set(-0.12 * lift, s(p * 0.7) * 0.3 * (1 - lift), 0);
    } else if (kind === "cards") {
      const play = ramp(p % 6, 0.2, 0.7) * (1 - ramp(p % 6, 1, 1.6)); // puts a card on the table now and then
      arms(body, -0.95, -0.95, mix(-0.8, -1.35, play), mix(-1.1, -0.25, play), -0.2); desk.fan.visible = true;
      head.rotation.set(0.16 - 0.1 * play, s(p * 0.8) * 0.45, 0);
    } else if (kind === "snooker") { // holdCue() does it
    } else if (kind === "window") {
      arms(body, 0.55, -0.55, 0.55, -0.55, 0.4); head.rotation.set(-0.1, s(p * 0.5) * 0.5, 0);
    } else if (kind === "plant") {
      arms(body, -0.1, -0.2, -0.95 + s(p * 1.6) * 0.12, -0.45, -0.05); body.body.rotation.x = 0.16; head.rotation.x = 0.25;
      desk.mug.visible = true; desk.mug.position.set(0.3, 0.3, 0.55); desk.mug.rotation.set(0.9 + s(p * 1.6) * 0.2, 0, 0);
    } else if (kind === "water") {
      const lift = drinking((p % 6) / 4)[1];
      arms(body, -0.1, -0.2, -0.55, -0.95, 0.05); aim(right, 1, 1, lift);
      desk.mug.visible = true; desk.mug.position.set(mix(0.5, 0.03, lift), mix(0.5, 0.9, lift), mix(0.6, 0.36, lift)); desk.mug.rotation.set(-0.9 * lift, 0, 0);
    } else if (kind === "chat" || kind === "watch") {
      const speak = Math.floor((t + (desk.phase || 0)) / 3) % 2 === 0;
      if (speak) { arms(body, -0.75 + s(p * 5) * 0.3, -1.05 + s(p * 4) * 0.3, -0.1, -0.3, -0.05); head.rotation.set(s(p * 6) * 0.06, s(p * 1.4) * 0.25, 0); desk.talk.visible = true; desk.talk.position.set(desk.at.x + 0.45, 2.15 + s(p * 5) * 0.03, desk.at.z - 0.45); }
      else if (kind === "watch" && p % 8 < 2) { arms(body, -1.2, -1.5 + s(p * 16) * 0.2, -1.2, -1.5 - s(p * 16) * 0.2, -0.25); head.rotation.x = -0.1; } // claps
      else { arms(body, -0.55, -1.75, -0.6, -1.6, 0.5); head.rotation.x = Math.max(0, s(p * 2.6)) * 0.14; }
    } else if (kind === "football") {
      const fast = 8;
      arms(body, -0.72 + s(p * fast) * 0.12, -0.55 + s(p * fast * 0.7) * 0.2, -0.72 + s(p * fast * 0.8 + 2) * 0.12, -0.55 + s(p * fast * 0.9) * 0.2, 0.06);
      body.body.rotation.set(0.14, s(p * 2.1) * 0.12, s(p * 2.7) * 0.05); head.rotation.x = 0.28;
    } else if (kind === "ps5") {
      const fast = 7.5;
      arms(body, -0.76 + s(p * fast) * 0.06, -1.08 + s(p * fast * 1.1) * 0.08, -0.76 + s(p * fast + 1.4) * 0.06, -1.08 + s(p * fast * 0.9 + 1) * 0.08, -0.18);
      body.body.rotation.set(0.14 + s(p * 2.2) * 0.04, s(p * 1.8) * 0.07, s(p * 2.9) * 0.06);
      head.rotation.set(0.08 + s(p * 3.1) * 0.05, s(p * 1.9) * 0.14, s(p * 2.5) * 0.05);
      desk.pad.visible = true;
      desk.pad.position.set(s(p * 2.9) * 0.02, 0.42 + s(p * 6.5) * 0.015, 0.42);
      desk.pad.rotation.set(0.45 + s(p * 5) * 0.08, s(p * 2.6) * 0.12, s(p * 3.4) * 0.14);
    } else if (kind === "gym") {
      // Three stations: treadmill (0), bench press (1), cross trainer (2)
      const station = life.steps[0].spot;
      if (station === 1) { const press = (1 + s(p * 2.4)) / 2; arms(body, mix(-0.9, -1.5, press), mix(-1.5, -0.2, press), mix(-0.9, -1.5, press), mix(-1.5, -0.2, press), 0.1); head.rotation.set(-0.1, 0, 0); }
      else if (station === 2) { arms(body, -0.7 + s(p * 2.4) * 0.5, -0.7, -0.7 - s(p * 2.4) * 0.5, -0.7, 0.1); body.body.rotation.x = 0.2; head.rotation.x = 0.25; }
      else { arms(body, -0.5 + s(p * 4) * 0.4, -0.9, -0.5 - s(p * 4) * 0.4, -0.9, 0.12); body.body.rotation.x = 0.08 + Math.abs(s(p * 4)) * 0.03; head.rotation.set(0.1, 0, 0); }
    } else if (kind === "karaoke") {
      // On a teleport pad: arms a little out, looking at the light around the hands
      arms(body, -0.45 + s(p * 1.1) * 0.12, -0.5, -0.45 + s(p * 1.1 + 0.6) * 0.12, -0.5, 0.42 + s(p * 0.7) * 0.08);
      head.rotation.set(0.05 + s(p * 0.8) * 0.12, s(p * 0.5) * 0.45, 0);
    } else if (kind === "golf") {
      // Repairing the ship: one hand holds the panel, the other turns a tool
      arms(body, -1.25, -0.35, -1.2 + s(p * 5) * 0.12, -0.7 + s(p * 5) * 0.2, 0.12); body.body.rotation.x = 0.14; head.rotation.set(0.12, s(p * 0.6) * 0.12, 0);
    } else if (kind === "dart") {
      // Throwing: a snap of the arm every few seconds
      const throwing = ramp(p % 4, 0.3, 0.6) * (1 - ramp(p % 4, 0.9, 1.4));
      arms(body, -0.6, -0.9, mix(-0.5, -1.9, throwing), mix(-1.2, -0.1, throwing), 0.1); body.body.rotation.x = 0.12; head.rotation.x = 0.1;
    } else if (kind === "snack" && life.i === 0) {
      // Looking along the shelves and taking something
      arms(body, -0.35, -0.7, -0.95 + s(p * 2.2) * 0.2, -0.55 + s(p * 2.2) * 0.15, 0.06);
      head.rotation.set(s(p * 1.3) * 0.12, s(p * 0.9) * 0.36, 0);
    } else if (kind === "snack") {
      // Sitting at a pantry table enjoying food/drinks and chatting
      const lift = drinking((p % 8) / 4)[1];
      arms(body, -0.62 + s(p * 2.6) * 0.08, -0.95, -0.62, -0.95, 0.08); aim(right, 1, 1, lift);
      if (desk.mug) { desk.mug.visible = true; desk.mug.position.set(mix(0.44, 0.03, lift), mix(0.48, 0.9, lift), mix(0.56, 0.36, lift)); desk.mug.rotation.x = -0.9 * lift; }
      head.rotation.set(0.1 - 0.16 * lift, s(p * 0.9) * 0.32 * (1 - lift), 0);
    }
  }

  // Drinking takes 4 seconds: reach for the bottle, lift it to the mouth, put it back. "u" goes from 0 to 1.
  const drinking = (u) => (u < 1 ? [ramp(u, 0, 0.18) * (1 - ramp(u, 0.84, 1)), ramp(u, 0.18, 0.4) * (1 - ramp(u, 0.64, 0.84))] : [0, 0]);
  function aim({ shoulder, elbow }, side, reach, lift) {
    const turn = shoulder.rotation;
    turn.x = mix(mix(turn.x, -1.84, reach), -2.2, lift);
    turn.z = mix(mix(turn.z, side * 0.31, reach), side * -0.35, lift);
    elbow.rotation.x = mix(mix(elbow.rotation.x, 0, reach), 0, lift);
  }
  // Moves the bottle from its resting place until its opening is at the mouth. The cap is off while it moves.
  function carry(drink, [x, y, z], mouth, lift) {
    const tilt = -1.7 * lift;
    drink.position.set(mix(x, 0, lift), mix(y, 1.43 - OPENING * Math.cos(-1.7), lift), mix(z, mouth + OPENING * Math.sin(1.7), lift));
    drink.rotation.set(tilt, 0.5 * (1 - lift), 0);
    drink.userData.cap.visible = lift < 0.02;
  }
  const arms = ({ left, right }, l, le, r, re, out = 0.08) => {
    left.shoulder.rotation.set(l, 0, out); right.shoulder.rotation.set(r, 0, -out);
    left.elbow.rotation.set(le, 0, 0); right.elbow.rotation.set(re, 0, 0);
  };

  // Poses. "t" is the time in seconds, 0 when the user prefers no motion.
  function pose(desk, t) {
    const { body, state, goal } = desk, s = Math.sin, p = t + desk.phase;
    const { left, right, head } = body, trip = desk.trips[0], away = desk.stand > 0 || goal !== desk.seat;
    let reach = 0, lift = 0;
    const swing = desk.speed ? s(desk.stride) * STRIDE : 0;
    body.g.position.set(desk.at.x, 0, desk.at.z); body.g.rotation.y = desk.face;
    body.body.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    legsTo(body, desk.stand, swing);
    const atSeat = Math.hypot(desk.at.x - desk.seat.x, desk.at.z - desk.seat.z) < 0.02, funny = !away && state === "free" && t ? desk.idle : null;
    desk.chair.position.z = -0.45 * (atSeat ? Math.min(1, desk.stand * 1.5) : 1); // pushed back when its owner gets up
    desk.doc.visible = Boolean(trip && !trip.given); desk.doc.position.z = 0.44;
    desk.phone.visible = desk.talk.visible = desk.gadget.visible = desk.fan.visible = desk.mug.visible = desk.pad.visible = false;
    desk.chair.rotation.y = 0; desk.mug.rotation.set(0, 0, 0);
    const busy = state === "working" && !away;
    if (away) {
      if (trip && desk.act) { // hands the paper over
        const out = ramp(desk.act, 0.1, 0.45) * (1 - ramp(desk.act, 0.7, 1.1));
        arms(body, mix(-0.55, -1.25, out), mix(-0.95, -0.2, out), mix(-0.55, -1.25, out), mix(-0.95, -0.2, out), 0.18);
        desk.doc.position.z = 0.44 + 0.16 * out; head.rotation.x = 0.12 * out;
      } else if (desk.doc.visible) arms(body, -0.55 + swing * 0.08, -0.95, -0.55 - swing * 0.08, -0.95, 0.18);
      else if (desk.speed) arms(body, swing * 0.67, -0.22, -swing * 0.67, -0.22, -0.06);
      else arms(body, -0.05, -0.2, -0.05, -0.2, -0.06);
      if (desk.speed) body.body.rotation.x = 0.06;
      if (settled(desk)) leisure(desk, t, p);
      if (desk.report && goal === desk.report && !desk.speed) { // pressing the boss for an answer: hops and waves, then points and leans in
        if (p % 6 < 4) {
          arms(body, -0.55, -0.9, -2.95, -0.1, 0.1); right.shoulder.rotation.z = 0.12 + s(p * 10) * 0.38; head.rotation.x = -0.12;
          body.g.position.y = Math.abs(s(p * 7)) * 0.1;
        } else {
          arms(body, -0.3, -1.5, -1.35 + s(p * 12) * 0.22, -0.25, 0.3); body.body.rotation.x = 0.16; head.rotation.set(0.05, s(p * 9) * 0.16, 0);
        }
      }
      if (goal === desk.meet && !desk.speed && desk.stand === 1) {
        // Everyone gets a turn to talk, the others look at the speaker and nod.
        const talking = desk.meet.group[Math.floor(t / 3) % desk.meet.group.length], speaker = desks.get(talking);
        if (talking === desk.id) {
          arms(body, -0.75 + s(p * 5) * 0.3, -1.05 + s(p * 4 + 1) * 0.35, -0.75 + s(p * 5 + 2.2) * 0.3, -1.05 + s(p * 4 + 3) * 0.35, -0.12);
          head.rotation.set(s(p * 6) * 0.06, s(p * 1.4) * 0.4, 0); body.body.rotation.y = s(p * 1.4) * 0.12;
          desk.talk.visible = true; desk.talk.position.set(desk.at.x + 0.45, 2.15 + s(p * 5) * 0.03, desk.at.z - 0.45);
        } else {
          arms(body, -0.55, -1.75, -0.6, -1.6, 0.5); // arms folded
          const look = Math.atan2(speaker.at.x - desk.at.x, speaker.at.z - desk.at.z) - desk.face;
          head.rotation.y = Math.max(-0.7, Math.min(0.7, Math.atan2(s(look), Math.cos(look)))); head.rotation.x = Math.max(0, s(p * 2.6)) * 0.12;
        }
      }
    } else if (busy) {
      // Busy: types fast, goes through papers, types again, takes a call while typing.
      const part = p % 15, paper = t ? ramp(part, 5.5, 6) * (1 - ramp(part, 7.8, 8.3)) : 0, call = t ? ramp(part, 11, 11.5) * (1 - ramp(part, 14.2, 14.7)) : 0;
      arms(body, -0.78 + s(p * 19) * 0.07, -0.75 + s(p * 19) * 0.2, -0.78 + s(p * 19 + 2.6) * 0.07, -0.75 + s(p * 19 + 2.6) * 0.2, 0.12);
      right.shoulder.rotation.x = mix(right.shoulder.rotation.x, -1.15 + s(p * 7) * 0.22, paper); right.shoulder.rotation.z = mix(-0.12, 0.42, paper); right.elbow.rotation.x = mix(right.elbow.rotation.x, -0.35 + s(p * 7 + 1) * 0.25, paper);
      left.shoulder.rotation.x = mix(left.shoulder.rotation.x, -1.9, call); left.shoulder.rotation.z = mix(0.12, -0.35, call); left.elbow.rotation.x = mix(left.elbow.rotation.x, -1.5, call);
      desk.phone.visible = call > 0.5;
      head.rotation.set(0.17 + s(p * 9) * 0.025, s(p * 2.3) * 0.17 * (1 - paper) + 0.5 * paper, -0.12 * call);
      body.body.rotation.set(0.11 + s(p * 4.5) * 0.02, 0.14 * paper, s(p * 3) * 0.015);
      desk.pile.scale.y = 1 + (1 - ((p * 0.07) % 1)) * 1.8; // work gets done, then more comes in
    } else if (state === "asking") {
      arms(body, -0.7, -0.8, -2.95, -0.1, 0.1);
      right.shoulder.rotation.z = 0.12 + s(p * 5) * 0.16;
      head.rotation.x = -0.08;
    } else if (funny === "phone") {
      arms(body, -0.78, -1.15, -0.78 + s(p * 4) * 0.06, -1.15 + s(p * 8) * 0.05, -0.2); desk.gadget.visible = true;
      head.rotation.set(0.32, s(p * 0.5) * 0.08, 0); body.body.rotation.x = -0.06;
      if (p % 11 < 1.6) head.rotation.x = 0.1 + Math.abs(s(p * 9)) * 0.08; // laughs at something
    } else if (funny === "stretch") {
      arms(body, -2.95, -0.15, -2.95, -0.15, 0.4 + s(p * 1.5) * 0.15); body.body.rotation.set(-0.2, 0, s(p * 1.2) * 0.12); head.rotation.x = -0.25;
    } else if (funny === "yawn") {
      arms(body, -0.5, -1, -1.45, -2.1, -0.12); head.rotation.x = -0.2 - Math.max(0, s(p * 1.6)) * 0.2; body.body.rotation.x = -0.12;
    } else if (funny === "doze") {
      arms(body, -0.3, -0.55, -0.3, -0.55, 0.05); body.body.rotation.set(0.14 + s(p * 1.1) * 0.03, 0, 0.06);
      head.rotation.set(0.42 + (p % 7 < 6 ? (p % 7) * 0.035 : 0), 0, 0.18); // the head sinks, then jerks up
    } else if (funny === "spin") {
      const swing = s(p * 2.1) * 1.15;
      arms(body, -0.35, -0.6, -0.35, -0.6, 0.45); body.g.rotation.y = desk.face + swing; desk.chair.rotation.y = swing; head.rotation.x = -0.15;
    } else if (funny === "game") {
      arms(body, -0.8 + s(p * 13) * 0.05, -0.75 + s(p * 15) * 0.12, -0.8 + s(p * 5) * 0.08, -0.75, 0.12);
      body.body.rotation.set(0.12, 0, s(p * 2.4) * 0.1); head.rotation.set(0.08, 0, s(p * 2.4) * 0.12);
      if (p % 13 > 11.8) arms(body, -2.7, -0.3, -2.7, -0.3, 0.3); // wins
    } else {
      // Free or waiting: looks around, and the free ones drink from their bottle now and then.
      arms(body, -0.5, -1, -0.5, -1);
      if (state === "free" && t) [reach, lift] = drinking((p % 14) / 4);
      head.rotation.y = s(p * 0.45) * 0.32 * (1 - reach); head.rotation.x = -0.12 * lift;
      body.body.rotation.x = -0.05 + s(p * 1.3) * 0.012;
      aim(left, -1, reach, lift);
    }
    holdCue(desk, t);
    const visitor = !away && state === "free" && [...desks.values()].find((d) => d.life?.friend === desk.id && settled(d));
    if (visitor) { // turns to whoever came for a chat
      const look = Math.atan2(visitor.at.x - desk.at.x, visitor.at.z - desk.at.z) - desk.face;
      head.rotation.set(Math.max(0, s(p * 2.6)) * 0.1, Math.max(-1.1, Math.min(1.1, Math.atan2(s(look), Math.cos(look)))), 0);
    }
    if (!busy) desk.pile.scale.y = 1;
    if (funny === "game") { desk.screen.color.setHSL((p * 0.23) % 1, 0.75, 0.62); desk.logo.color.copy(desk.screen.color); desk.gaming = true; }
    else if (desk.gaming) { desk.gaming = false; desk.screen.color.set(state === "working" ? "#bff3e4" : "#3b4446"); desk.logo.color.set(state === "working" ? "#ffffff" : "#8f989b"); }
    // A small picture above the head, now and then, tells what it is
    const kind = funny || (state === "free" && settled(desk) && desk.life.kind);
    desk.mood.visible = Boolean(kind) && t > 0 && p % 9 < 4 && !desk.talk.visible && desk.bubble.hidden && desk.id !== selectedId;
    if (desk.mood.visible) { desk.mood.material.map = glyph(kind); desk.mood.position.set(desk.at.x + 0.42, 2.05 + RISE * desk.stand + s(p * 2) * 0.04, desk.at.z - 0.42); }
    if (!away && you?.act && !you.speed && you.trips[0]?.visit === desk.id) { // looks up at the boss
      const look = Math.atan2(you.at.x - desk.at.x, you.at.z - desk.at.z) - desk.face;
      head.rotation.set(-0.12, Math.max(-1.1, Math.min(1.1, Math.atan2(s(look), Math.cos(look)))) * ramp(you.act, 0.4, 0.9), 0);
    }
    desk.notes.forEach((note, i) => { // small signs rise from the laptop while the agent works
      const u = (p * 0.36 + i / 3) % 1;
      note.visible = busy && (t > 0 || i === 0);
      note.position.set(-0.3 + s(p + i * 2) * 0.08, 1.45 + u * 1.2, 1.1); note.material.opacity = t ? Math.min(1, s(u * Math.PI) * 1.6) : 1;
    });
    carry(desk.cup, REST, 0.17, lift);
    body.eyes.scale.y = (funny === "doze") || (t && p % 4.3 < 0.13) ? 0.1 : 1;
  }
  function poseYou(t) {
    const s = Math.sin, { body: b, seat, goal } = you, { left, right, head } = b, trip = you.trips[0], away = you.stand > 0 || goal !== seat;
    // Boss alternates between a Nanostix puff (right hand) and H.A.I COFFEE sip (left hand) while at the desk
    const cycle = t % 11.5;
    const v = !away && t && cycle >= 0.3 && cycle < 6.8 ? (cycle - 0.3) / 6.5 : 0;
    const reachV = v ? ramp(v, 0, 0.12) * (1 - ramp(v, 0.54, 0.66)) : 0;
    const liftV = v ? ramp(v, 0.12, 0.25) * (1 - ramp(v, 0.44, 0.56)) : 0;
    const inhale = v ? ramp(v, 0.22, 0.28) * (1 - ramp(v, 0.43, 0.48)) : 0;
    const exhale = v > 0.44 ? (v - 0.44) / 0.56 : 0;
    const [reach, lift] = !away && t && cycle >= 7.2 ? drinking((cycle - 7.2) / 4) : [0, 0];
    const swing = you.speed ? s(you.stride) * STRIDE : 0;
    b.g.position.set(you.at.x, 0, you.at.z); b.g.rotation.y = you.face;
    b.body.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    legsTo(b, you.stand, swing);
    const atSeat = Math.hypot(you.at.x - seat.x, you.at.z - seat.z) < 0.02;
    you.chair.position.z = -0.45 * (atSeat ? Math.min(1, you.stand * 1.5) : 1);
    you.mug.visible = you.talk.visible = you.pad.visible = false; you.mug.rotation.set(0, 0, 0);
    if (away) {
      arms(b, 0.62, -0.5, 0.62, -0.5, 0.42); // hands behind the back
      b.body.rotation.x = -0.04;
      if (you.speed) head.rotation.y = s(t * 1.3) * 0.45; // looks around on the way
      else if (trip && you.act) {
        const point = t ? ramp(you.act, 1, 1.4) * (1 - ramp(you.act, 2.6, 3)) : 0;
        right.shoulder.rotation.x = mix(0.62, -1.15 + s(t * 7) * 0.12, point); right.shoulder.rotation.z = mix(-0.42, 0.1, point); right.elbow.rotation.x = mix(-0.5, -0.25, point);
        head.rotation.x = 0.14 + Math.max(0, s(t * 5)) * 0.12 * ramp(you.act, 3, 3.4);
      }
    } else {
      // At the desk: types calmly, puffs Nanostix with right hand, or sips coffee with left hand.
      arms(b, -0.74 + s(t * 6) * 0.04, -0.8 + s(t * 6) * 0.08, -0.74 + s(t * 6 + 2) * 0.04, -0.8 + s(t * 6 + 2) * 0.08, 0.12);
      aim(left, -1, reach, lift);
      aim(right, 1, reachV, liftV);
      const calmHead = 1 - Math.max(reach, reachV);
      const tiltBack = exhale ? Math.sin(Math.min(1, exhale * 1.5) * Math.PI) * 0.16 : 0;
      head.rotation.set(0.1 * calmHead - 0.12 * lift - 0.08 * liftV - tiltBack, s(t * 0.5) * 0.3 * calmHead, 0);
    }
    if (you.life && settled(you)) {
      if (you.life.kind === "pantry") { // a kopi and a chat at the counter
        const up = drinking((t % 7) / 4)[1];
        arms(b, -0.6, -0.8, -0.55, -0.95, 0.05); aim(right, 1, 1, up);
        you.mug.visible = true; you.mug.position.set(mix(0.5, 0.03, up), mix(0.5, 0.9, up), mix(0.6, 0.36, up)); you.mug.rotation.x = -0.9 * up;
      } else leisure(you, t, t);
    }
    holdCue(you, t);
    carry(you.drink, REST, 0.17, lift);
    // Nanostix pose + glowing draw LED + rising wispy vapor puffs
    const tiltV = -1.25 * liftV;
    you.vape.position.set(mix(VAPE_REST[0], 0.02, liftV), mix(VAPE_REST[1], 1.44 - VAPE_TIP * Math.cos(tiltV), liftV), mix(VAPE_REST[2], 0.21 + VAPE_TIP * Math.sin(-tiltV), liftV));
    you.vape.rotation.set(tiltV, -0.35 * (1 - liftV * 0.4), 0.14 * liftV);
    you.vape.userData.led.color.set(inhale > 0.2 ? "#5efce8" : "#3e5568");
    you.puffs.forEach((p, i) => {
      const u = exhale ? (exhale - i * 0.055) / 0.58 : 0;
      if (u <= 0 || u >= 1 || away || !t) { p.visible = false; return; }
      p.visible = true;
      p.position.set(Math.sin(u * 4.5 + i * 1.4) * (0.04 + u * 0.18), 1.48 + u * 1.15 + i * 0.025, 0.27 + u * 0.78);
      const sc = 0.22 + u * 0.58 + (i % 3) * 0.06;
      p.scale.set(sc, sc, 1);
      p.material.opacity = Math.sin(u * Math.PI) * 0.85;
    });
    b.eyes.scale.y = t && t % 5 < 0.13 ? 0.1 : 1;
  }
  const HELLO = ["How's it going?", "What are you on now?", "All good here?", "Show me the progress."];
  // The boss leaves the room to look at the staff: a running discussion first, then three or four desks, busy ones first.
  function round() {
    if (!you || you.trips.length) return false;
    you.life = null; // the game can wait
    const home = [...desks.values()].filter((d) => !out(d) && !d.trips.length && !d.meet);
    const score = (d) => (["working", "asking"].includes(d.state) ? 0 : 20) + (you.seen.includes(d.id) ? 10 : 0) + Math.random();
    const picked = home.map((d) => [score(d), d]).sort((a, b) => a[0] - b[0]).slice(0, 4).map(([, d]) => d);
    you.seen = [...picked.map((d) => d.id), ...you.seen].slice(0, Math.max(4, desks.size - 4));
    // The shortest way through the room, not back and forth
    const stops = []; let at = you.at;
    while (picked.length) { picked.sort((a, b) => Math.hypot(a.seat.x - at.x, a.seat.z - at.z) - Math.hypot(b.seat.x - at.x, b.seat.z - at.z)); at = picked[0].seat; stops.push(picked.shift()); }
    if ([...desks.values()].some((d) => d.meet?.table === 0)) { const { x, z, rx } = meets[0]; you.trips.push({ ...stop({ x: x - rx - 1.25, z: z + 1.3 }, { x, z }), stay: 4.5, visit: null }); }
    stops.forEach((d, i) => you.trips.push({ ...beside(d.seat, 0.95, -0.85), stay: 4.6, visit: d.id, ask: HELLO[(i + you.seen.length) % HELLO.length] }));
    if (!you.trips.length) { const { x, z } = spots.cards[2]; you.trips.push({ ...stop({ x: x - 1, z }, { x: x + 1, z }), stay: 4.6, visit: null }); } // nobody at a desk: a look at the games corner
    return true;
  }

  const spotV = new THREE.Vector3();
  const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function syncCard() {
    const desk = selectedId ? desks.get(selectedId) : null;
    if (!desk) { card.hidden = true; return; }
    card.hidden = false;
    card.style.setProperty("--team", desk.color);
    card.dataset.state = desk.label.dataset.state || desk.state || "free";
    if (cardName.textContent !== desk.name) cardName.textContent = desk.name;
    const statusText = desk.status.textContent || desk.baseStatus || "Free";
    if (cardStatus.textContent !== statusText) cardStatus.textContent = statusText;
    const doingText = desk.doing || statusText;
    if (cardDoing.textContent !== doingText) cardDoing.textContent = doingText;
    cardDirty = true;
  }
  function place(node, top, up = 0) {
    spotV.copy(top).project(camera);
    node.style.transform = `translate(-50%,-100%) translate(${Math.round((spotV.x + 1) / 2 * size.w)}px,${Math.round((1 - spotV.y) / 2 * size.h - up)}px)`;
  }
  const insets = () => (safeInsets ? safeInsets() : { left: 10, right: 10, top: 10, bottom: 10 });
  function focusTargetFor(desk, toZoom, offset) {
    const target = new THREE.Vector3(desk.at.x, 1.55 + RISE * desk.stand, desk.at.z);
    const ins = insets(), usableW = size.w - ins.left - ins.right;
    const worldPerPx = (camera.right - camera.left) / Math.max(1, size.w * toZoom);
    const forward = offset.clone().negate().normalize();
    const right = new THREE.Vector3().crossVectors(forward, UP).normalize();
    const camUp = new THREE.Vector3().crossVectors(right, forward).normalize();
    if (usableW >= 260) {
      const dxPx = (ins.left + (size.w - ins.right)) / 2 - size.w / 2;
      target.addScaledVector(right, -dxPx * worldPerPx);
    }
    if (ins.top > 40) target.addScaledVector(camUp, 20 * worldPerPx);
    return target;
  }
  function placeCard(desk) {
    if (!desk || card.hidden) return;
    spotV.copy(desk.top).project(camera);
    const off = spotV.x < -1.15 || spotV.x > 1.15 || spotV.y < -1.15 || spotV.y > 1.15;
    card.style.visibility = off ? "hidden" : "";
    if (off) return;
    const rawX = Math.round(((spotV.x + 1) / 2) * size.w);
    const rawY = Math.round(((1 - spotV.y) / 2) * size.h - 10);
    const halfW = (card.offsetWidth || 180) / 2;
    const cardH = card.offsetHeight || 58;
    const ins = insets();
    const fitSafe = size.w - ins.left - ins.right >= halfW * 2 + 12;
    const minX = (fitSafe ? ins.left : 10) + halfW;
    const maxX = Math.max(minX, size.w - (fitSafe ? ins.right : 10) - halfW);
    const x = Math.max(minX, Math.min(maxX, rawX));
    const minY = Math.max(cardH + 10, ins.top + cardH);
    const maxY = Math.max(minY, size.h - Math.max(10, ins.bottom));
    const y = Math.max(minY, Math.min(maxY, rawY));
    card.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`;
    card.style.setProperty("--arrow", `${Math.max(-halfW + 16, Math.min(halfW - 16, rawX - x))}px`);
  }
  function startGlide({ toPos, toTarget, toZoom, followId = null, offset = null, clearSaved = false }) {
    const nextPos = toPos.clone(), nextTarget = toTarget.clone();
    const nextZoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, toZoom));
    if (calm.matches) {
      glide = null;
      if (clearSaved) savedView = null;
      camera.position.copy(nextPos);
      controls.target.copy(nextTarget);
      camera.zoom = nextZoom;
      camera.updateProjectionMatrix();
      controls.update();
      dirty = true;
      return;
    }
    glide = {
      start: performance.now(), duration: GLIDE_MS,
      fromPos: camera.position.clone(), fromTarget: controls.target.clone(), fromZoom: camera.zoom,
      toPos: nextPos, toTarget: nextTarget, toZoom: nextZoom,
      followId, offset: offset ? offset.clone() : null, clearSaved,
    };
    dirty = true;
  }
  let size = { w: 1, h: 1 }, dirty = true;
  const BAR = 48; // pixels kept free at the top
  function resize() {
    size = { w: Math.max(1, stage.clientWidth), h: Math.max(1, stage.clientHeight) };
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(size.w, size.h);
    // Fit the whole station: it is wide as a diamond and, with its cut corners, about half as high.
    const high = span * 0.5 + 6.5, half = Math.max(span / 2 + 0.4, (high / 2) * (size.w / Math.max(1, size.h - BAR))), unit = half / size.w;
    Object.assign(camera, { left: -half, right: half, top: unit * (size.h + BAR), bottom: unit * (BAR - size.h) }); // a bit lower, under the quota bar
    camera.updateProjectionMatrix();
    dirty = true;
    renderer.render(scene, camera); // A new size clears the picture.
  }
  controls.addEventListener("start", () => { if (glide?.clearSaved) savedView = null; glide = null; });
  controls.addEventListener("change", () => { dirty = true; });
  const watch = new ResizeObserver(resize);
  watch.observe(stage);

  function greet() {
    const goal = you.life?.steps[you.life.i];
    if (!goal?.cheer || goal.said || !settled(you)) return;
    goal.said = true; say(you, one(CHEER), 4000);
    const players = shuffled([...desks.values()].filter((d) => d.life?.match && settled(d)));
    if (players[0]) setTimeout(() => say(players[0], one(THANKS), 3000), 1500);
  }
  function frame(t, dt) {
    const now = performance.now();
    if (you) {
      if (t) { life(dt); greet(); }
      step(you, dt);
    }
    for (const desk of desks.values()) step(desk, dt);
    if (glide) {
      const k = Math.min(1, (now - glide.start) / glide.duration), e = easeInOut(k);
      if (glide.followId) {
        const d = desks.get(glide.followId);
        if (d) {
          glide.toTarget.copy(focusTargetFor(d, glide.toZoom, glide.offset));
          glide.toPos.copy(glide.toTarget).add(glide.offset);
        }
      }
      camera.position.lerpVectors(glide.fromPos, glide.toPos, e);
      controls.target.lerpVectors(glide.fromTarget, glide.toTarget, e);
      camera.zoom = mix(glide.fromZoom, glide.toZoom, e);
      camera.updateProjectionMatrix();
      dirty = true;
      if (k >= 1) { if (glide.clearSaved) savedView = null; glide = null; }
    }
    controls.update();
    for (const desk of desks.values()) pose(desk, t);
    if (you) poseYou(t);
    if (globe && t) globe.rotation.y = t * 0.25;
    flights = flights.filter((f) => {
      const k = Math.min(1, (now - f.start) / f.time);
      if (k < 0) { f.mesh.visible = false; return true; }
      if (k === 1) { scene.remove(f.mesh); return false; }
      f.mesh.visible = true;
      const ease = k * k * (3 - 2 * k), last = f.mesh.position.clone();
      f.mesh.position.lerpVectors(f.from, f.to, ease); f.mesh.position.y += Math.sin(ease * Math.PI) * f.high;
      if (f.high > 1) f.mesh.lookAt(f.mesh.position.clone().multiplyScalar(2).sub(last));
      return true;
    });
    if (dirty) {
      const scale = (size.w / (camera.right - camera.left)) * camera.zoom;
      labels.classList.toggle("small", scale < 36); labels.classList.toggle("tiny", scale < 15);
    }
    for (const desk of you ? [...desks.values(), you] : []) { // names stay with their people
      const { x, y, z } = desk.top;
      desk.top.set(desk.at.x, 2.45 + RISE * desk.stand, desk.at.z);
      const moved = x !== desk.top.x || y !== desk.top.y || z !== desk.top.z;
      const isSelected = desk.id && desk.id === selectedId && !card.hidden;
      if (dirty || moved || (isSelected && cardDirty)) {
        place(desk.label, desk.top);
        if (isSelected) { placeCard(desk); cardDirty = false; }
        place(desk.bubble, desk.top, isSelected ? (card.offsetHeight || 58) + 22 : 30);
      }
      if (desk.answer && now > desk.answer) { desk.answer = 0; say(desk, desk.doing || desk.status.textContent, 5000); }
      if (desk.id && desk.state === "asking") { // keeps asking until answered
        const ask = "\u270B Boss! Need approval!";
        if (desk.bubble.hidden || desk.bubble.textContent !== ask) { desk.bubble.classList.add("urgent"); say(desk, ask); }
        desk.bubbleUntil = performance.now() + 1000;
      } else if (desk.bubble.classList.contains("urgent")) { desk.bubble.classList.remove("urgent"); desk.bubble.hidden = true; desk.bubbleUntil = 0; dirty = true; }
      if (desk.bubbleUntil && now > desk.bubbleUntil) { desk.bubble.hidden = true; desk.bubbleUntil = 0; }
    }
    if (dirty || flights.length || t) renderer.render(scene, camera);
    dirty = false;
  }
  // About 30 pictures a second is smooth enough here and keeps the laptop cool.
  let handle = 0, last = 0, stopped = false;
  function loop(now) {
    handle = requestAnimationFrame(loop);
    if (now - last < 31) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!stage.clientWidth) return; // hidden, so there is nothing to draw
    frame(calm.matches ? 0 : now / 1000, dt);
  }
  handle = requestAnimationFrame(loop);

  // A click picks a desk or 3D figure, a drag turns the room.
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  const hit = (event) => {
    const area = canvas.getBoundingClientRect();
    mouse.set(((event.clientX - area.left) / area.width) * 2 - 1, 1 - ((event.clientY - area.top) / area.height) * 2);
    ray.setFromCamera(mouse, camera);
    if (taskWall && ray.intersectObject(taskWall, false).length) return taskWall;
    return ray.intersectObjects([...desks.values()].flatMap((d) => [d.personTarget, d.target]))[0]?.object.userData.id;
  };
  let down = null;
  canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener("pointerup", (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) { const id = hit(e); if (id === taskWall && id) window.dispatchEvent(new Event("office:board")); else if (id) onPick(id); }
    down = null;
  });
  canvas.addEventListener("pointermove", (e) => { if (!e.buttons) canvas.style.cursor = hit(e) ? "pointer" : "grab"; });

  const onFocusRoom = (e) => {
    const name = e.detail?.name, c = roomCenters[name];
    if (!c) return;
    const zoom = e.detail?.zoom || 2.8, offset = camera.position.clone().sub(controls.target);
    const toTarget = new THREE.Vector3(c.x, c.y, c.z);
    if (e.detail?.instant) {
      glide = null;
      camera.position.copy(toTarget).add(offset);
      controls.target.copy(toTarget);
      camera.zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, zoom));
      camera.updateProjectionMatrix();
      controls.update();
      dirty = true;
      renderer.render(scene, camera);
    } else startGlide({ toPos: toTarget.clone().add(offset), toTarget, toZoom: zoom });
  };
  window.addEventListener("office:focus-room", onFocusRoom);

  const paper = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 3), paint("#ffffff", 0.35));
  plane.rotation.x = Math.PI / 2; plane.scale.set(1, 1, 0.35);
  paper.add(plane);
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.46), paint("#ffffff", 0.2));
  function say(desk, text, time = 9000) { desk.bubble.textContent = text; desk.bubble.hidden = false; desk.bubbleUntil = performance.now() + time; dirty = true; }

  return {
    // agents: [{ id, name, state, status, fresh, doing }]. doing: what the agent tells the boss. meetings: a list of agent ids for each discussion.
    update(agents, leadId, selected, meetings = []) {
      const next = JSON.stringify([agents.map((a) => [a.id, a.name]), leadId]);
      if (next !== key) { key = next; build(agents, leadId); }
      selectedId = selected && desks.has(selected) ? selected : null;
      for (const agent of agents) {
        const desk = desks.get(agent.id);
        desk.state = agent.state; desk.doing = agent.doing; desk.baseStatus = agent.status;
        const pastime = agent.state === "free" && !agent.fresh && !calm.matches && LEISURE[desk.life?.kind || desk.idle];
        desk.status.textContent = pastime ? `${agent.status}, ${pastime}` : agent.status;
        desk.label.ariaLabel = `${agent.name}, ${desk.status.textContent}`;
        desk.label.dataset.state = agent.fresh ? "new" : agent.state;
        desk.label.setAttribute("aria-pressed", agent.id === selectedId);
        desk.label.classList.toggle("picked", agent.id === selectedId);
        desk.lamp.color.set(LAMP[agent.state] || LAMP.free);
        desk.screen.color.set(agent.state === "working" ? "#bff3e4" : "#3b4446");
        desk.logo.color.set(agent.state === "working" ? "#ffffff" : "#8f989b");
      }
      syncCard();
      gather(meetings);
      queueForBoss();
      const count = (...states) => agents.filter((a) => states.includes(a.state)).length;
      drawBoard([["Working", count("working"), "#7be0ad"], ["Meeting", count("meeting"), "#ffd479"], ["Others", count("free", "queued", "team", "paused", "asking", "problem"), "#ffffff"]]);
      dirty = true;
    },
    // A paper plane from the user to a desk
    fly(toId) {
      const to = desks.get(toId)?.g;
      if (!to || !you || calm.matches) return;
      const mesh = paper.clone(); mesh.visible = false;
      const at = (p) => new THREE.Vector3(p.x, 1.6, p.z);
      mesh.position.copy(at(you.at)); scene.add(mesh);
      flights.push({ mesh, from: at(you.at), to: at(to.position), start: performance.now(), time: 1500, high: 2.6 });
    },
    // An agent gets up and brings a paper to another agent's desk, or to the user when there is no toId.
    walk(fromId, toId, text = "") {
      const desk = desks.get(fromId), to = toId ? desks.get(toId) : null;
      if (!desk || (toId && !to) || fromId === toId) return;
      const waiting = [...desks.values()].filter((d) => d.trips.some((trip) => trip.toId === (toId || null))).length;
      const spot = to ? beside(to.seat, -1.45, 0.35 - 0.75 * (waiting % 3)) : beside(you.seat, [0.5, -0.4, -1.2][waiting % 3], 2.1);
      if (desk.trips.length > 2) desk.trips.splice(1, 1); // a long queue would show old news
      desk.trips.push({ ...spot, toId: toId || null, text });
    },
    // The user goes to look at the staff now. False when already on the way.
    inspect: () => round(),
    say(id, text) { const desk = desks.get(id); if (desk) say(desk, text); },
    zoomTo(id) {
      const desk = desks.get(id);
      if (!desk) return;
      if (!savedView) savedView = { pos: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
      const offset = camera.position.clone().sub(controls.target);
      const toZoom = Math.max(FOCUS_ZOOM, Math.min(3.2, camera.zoom));
      const toTarget = focusTargetFor(desk, toZoom, offset);
      startGlide({ toPos: toTarget.clone().add(offset), toTarget, toZoom, followId: id, offset });
    },
    nudge() { cardDirty = true; dirty = true; },
    restore() {
      if (!savedView) return;
      const back = savedView;
      startGlide({ toPos: back.pos, toTarget: back.target, toZoom: back.zoom, clearSaved: true });
    },
    reset() {
      savedView = null;
      startGlide({ toPos: DEFAULT_POS, toTarget: DEFAULT_TARGET, toZoom: DEFAULT_ZOOM });
    },
    focus(id) { desks.get(id)?.label.focus(); },
    dispose() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(handle); watch.disconnect(); window.removeEventListener("office:focus-room", onFocusRoom); controls.dispose(); free(scene); free(paper); free(sheet); sun.dispose(); renderer.dispose(); renderer.forceContextLoss(); stage.replaceChildren();
    },
    stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
    where: () => [...desks.values()].map(({ id, at, stand, trips, goal, seat }) => ({ id, x: at.x, z: at.z, stand, trips: trips.length, home: goal === seat })),
    leisure: () => [...desks.values()].map((d) => ({ id: d.id, state: d.state, kind: d.life?.kind || null, step: d.life?.i ?? null, there: settled(d), idle: d.idle, meet: Boolean(d.meet) })),
    boss: () => you && { ...you.at, stand: you.stand, trips: you.trips.length, home: you.goal === you.seat, doing: you.life?.kind || null },
    snooker: () => ({ match: matches.filter((m) => m.kind === "snooker").map((m) => ({ names: m.names, score: m.score, turn: m.turn, phase: m.phase, over: m.over }))[0] || null, wins }),
    focusRoom(name, zoom = 2.6) {
      const c = roomCenters[name];
      if (!c) return false;
      const offset = camera.position.clone().sub(controls.target);
      const toTarget = new THREE.Vector3(c.x, c.y, c.z);
      startGlide({ toPos: toTarget.clone().add(offset), toTarget, toZoom: zoom });
      return true;
    },
    rooms: () => ({ ...roomCenters }),
  };
}
