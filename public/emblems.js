// The chest logo of each hero, drawn by hand on a canvas around (0, 0). Every logo fits in a square from -52 to 52.
// The 3D suits and the heroes in the mission view use the same drawings.
const both = (points) => [...points, ...points.slice().reverse().map(([x, y]) => [-x, y])]; // the left half mirrors the right half
const path = (pen, points) => { pen.beginPath(); points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.closePath(); };
const fill = (pen, color, edge, wide) => { pen.lineJoin = "round"; if (edge) { pen.strokeStyle = edge; pen.lineWidth = wide * 2; pen.stroke(); } pen.fillStyle = color; pen.fill(); };

const SHIELD = both([[0, -40], [34, -40], [51, -18], [0, 45]]), FIELD = both([[0, -32], [30, -32], [40.5, -17], [0, 33.5]]);
const BOLT = [[37, -50], [-2, -19], [-17, 5], [-5, 5], [-13, 20], [-37, 50], [2, 19], [17, -5], [5, -5], [13, -20]];
const WINGS = [ // two rows of wings that meet in a double W, the lower row first
  both([[0, 8], [-10.5, 33], [-27, -5], [-36, -5], [-42, -14], [-22, -14], [-10.5, 15], [-3.5, -2], [0, -2]].map(([x, y]) => [-x, y])),
  both([[0, -9], [-10.5, 16], [-25, -20], [-43, -20], [-50, -29], [-18.5, -29], [-10, -6], [-3.5, -22], [0, -22]].map(([x, y]) => [-x, y])),
];

const EMBLEMS = {
  clarkkent(pen) { // a red and gold shield with an S
    path(pen, SHIELD); fill(pen, "#c8171e", "#14161c", 2.5);
    path(pen, FIELD); fill(pen, "#ffc81e");
    pen.save(); path(pen, FIELD); pen.clip();
    const s = new Path2D("M31 -13 L31 -27 L25 -24 C12 -33 -27 -33 -30 -17 C-32 -3 -12 -1 2 2 C14 5 12 12 3 12 C-5 12 -10 8 -12 3 L-17 3 L-17 17 C-10 25 20 26 25 10 C29 -4 16 -9 2 -11 C-10 -13 -14 -15 -12 -19 C-9 -25 18 -24 25 -13 Z");
    pen.fillStyle = "#c8171e"; pen.fill(s); pen.restore();
  },
  brucewayne(pen) { // a black bat on a yellow oval
    pen.beginPath(); pen.ellipse(0, 0, 49, 29, 0, 0, Math.PI * 2); fill(pen, "#ffdf1c", "#08090b", 2.5);
    const half = (m) => `L${3 * m} -13 L${5.5 * m} -21 L${8 * m} -11 C${10 * m} -5 ${19 * m} -5 ${20 * m} -12 C${20.5 * m} -16 ${18 * m} -20 ${15 * m} -23 C${34 * m} -21 ${44 * m} -10 ${44 * m} 1 C${44 * m} 9 ${37 * m} 16 ${29 * m} 19 C${30 * m} 12 ${26 * m} 8 ${21 * m} 8 C${16 * m} 8 ${13 * m} 11 ${12 * m} 16 C${8 * m} 11 ${3 * m} 14 0 25 Z`;
    pen.fillStyle = "#08090b"; for (const m of [-1, 1]) pen.fill(new Path2D(`M0 25 L0 -13 ${half(m)}`)); pen.fillRect(-1, -13, 2, 34);
  },
  barryallen(pen) { // a yellow bolt on a white disc
    pen.beginPath(); pen.arc(0, 0, 35, 0, Math.PI * 2); fill(pen, "#ffffff", "#14161c", 3);
    path(pen, BOLT); fill(pen, "#ffe11a", "#14161c", 3);
  },
  dianaprince(pen) { // golden wings in the shape of a double W
    for (const wing of WINGS) { path(pen, wing); fill(pen, "#ffe03a", "#3a0c10", 2.5); }
  },
  arthurcurry(pen) { // a golden arch with a round gate, on sea green
    const arch = new Path2D("M0 -49 C20 -36 40 -6 43 27 L16 49 C25 35 21 6 0 6 C-21 6 -25 35 -16 49 L-43 27 C-40 -6 -20 -36 0 -49 Z");
    pen.lineJoin = "round"; pen.strokeStyle = "#0f3a33"; pen.lineWidth = 9; pen.stroke(arch); pen.fillStyle = "#ffd02e"; pen.fill(arch);
  },
};
export const hasEmblem = (id) => Object.hasOwn(EMBLEMS, id);
export function emblem(pen, id, x, y, size) { // size: the width of the square around the logo
  if (!hasEmblem(id)) return;
  pen.save(); pen.translate(x, y); pen.scale(size / 104, size / 104); EMBLEMS[id](pen); pen.restore();
}
