// Original vector still life. Only static drawing commands enter the SVG.
let seed = 77;
const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const repeat = (n, cb) => Array.from({ length: n }, (_, i) => cb(i)).join("");
const path = (d, f = "none", s = "none", w = 1, more = "") =>
  `<path d="${d}" fill="${f}" stroke="${s}" stroke-width="${w}" ${more}/>`;
const oval = (x, y, w, h, c, a = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${c}" transform="rotate(${a} ${x} ${y})"/>`;
const g = (x, y, a, s, c) =>
  `<g transform="translate(${x} ${y}) rotate(${a}) scale(${s})">${c}</g>`;
const sparkle = (x, y, s, c = "#da9b61") =>
  g(x, y, 0, s, path("M0 -10Q1 -1 7 0Q1 1 0 10Q-1 1 -7 0Q-1 -1 0 -10", c));
const leaf = (x, y, a, s, c) =>
  g(
    x,
    y,
    a,
    s,
    path("M0 0Q-7 -4 -10 -18Q-11 -27 -6 -40 Q10 -25 8 -13 Q8 -6 0 0Z", c) +
      path("M0 1Q0 -19 -6 -37", "none", "#fff6dc", 0.72, 'opacity=".58"'),
  );
function stem(x, y, tx, ty, b, c) {
  let d = path(
    `M${x} ${y} Q${(x + tx) / 2 + b} ${ty + 15} ${tx} ${ty}`,
    "none",
    c,
    1.55,
  );
  for (let t of [0.33, 0.5, 0.7]) {
    let u = 1 - t,
      cx = u * u * x + 2 * u * t * ((x + tx) / 2 + b) + t * t * tx,
      cy = u * u * y + 2 * u * t * (ty + 15) + t * t * ty;
    d += leaf(
      cx,
      cy,
      (t === 0.5 ? 50 : -47) + (tx - x) / 2,
      rand() * 0.48 + 0.46,
      ["#9eac82", "#76907a", "#b4b589", "#6f8b77"][Math.floor(rand() * 4)],
    );
  }
  return d;
}
function flower(x, y, s, tilt, c, mid, n = 8) {
  return g(
    x,
    y,
    tilt,
    s,
    repeat(n, (i) =>
      g(
        0,
        0,
        (i * 360) / n + rand() * 7,
        0.85 + rand() * 0.28,
        path(
          "M0 2 C-4 -2 -13 -11 -11 -20 C-10 -26 -6 -26 -4 -25 Q-1 -30 3 -26 Q10 -30 11 -21 Q14 -12 0 2 0 2",
          c,
          "#ae55481a",
          0.65,
        ) +
          path(
            "M-2 -5 Q-6 -10 -7 -17 M0 -3Q-1 -13 0 -20 M2 -4Q7 -15 7 -18",
            "none",
            "#b54f5c49",
            0.75,
          ),
      ),
    ) +
      oval(0, 0, 7, 6, mid) +
      repeat(17, (i) =>
        oval(
          Math.sin(i * 2.4) * (rand() * 5 + 2),
          Math.cos(i * 2.4) * (rand() * 5 + 2),
          0.96,
          1.2,
          i % 2 ? "#ffda80" : "#bf742d",
        ),
      ),
  );
}
const pink = "url(#petal)",
  pale = "url(#blush)",
  gold = "#de9f41";
const ink = "#885e54",
  c = "#818c69",
  white = "#fff9ee",
  rose = "#d8837c";
const field =
  repeat(8, (i) => {
    let x = [430, 470, 541, 600, 578, 437, 493, 511][i],
      y = [54, 22, 16, 57, 90, 98, 65, 43][i];
    return (
      stem(515, 136, x, y, (x - 515) * 0.12, c) +
      flower(
        x,
        y,
        [0.53, 0.47, 0.38, 0.48, 0.42, 0.55, 0.61, 0.62][i],
        i * 49,
        i % 3 === 0 ? white : pale,
        gold,
        i % 3 ? 6 : 10,
      )
    );
  }) +
  [
    [465, 64, 1.02, 14, pink],
    [547, 47, 0.94, 27, pink],
    [503, 30, 0.69, 8, white],
    [568, 80, 0.63, -8, white],
    [516, 81, 0.94, -20, pale],
    [479, 100, 0.48, -4, white],
    [425, 80, 0.44, -14, pink],
  ]
    .map(
      ([x, y, s, a, col]) =>
        stem(514, 143, x, y, -5, c) +
        flower(x, y, s, a, col, gold, col === white ? 11 : 7),
    )
    .join("");
const vase = `<g>${oval(510, 194, 61, 6, "#bd7a6729")}
${path("M497 107L531 107L530 122 Q558 140 549 175 Q545 196 528 196 L499 196 Q480 193 477 170 Q473 140 498 122Z", "url(#vase)", "#cf998d", 1.1)}
${repeat(11, (i) => {
  let x = i - 5;
  return path(
    `M${514 + x * 2.86} 110L${514 + x * 2.81} 123 Q${514 + x * 10} 145 ${514 + x * 5.92} 184 Q${514 + x * 5.85} 192 ${514 + x * 3.8} 195`,
    "none",
    i % 2 ? "#fffef595" : "#a6746666",
    i % 2 ? 2.2 : 1,
  );
})}
${oval(514, 108, 18, 3, "#fff9e7aa")}${path("M483 152 Q484 140 492 136 M483 157l0 4 M527 190Q536 189 539 182", "none", "#fffdf2", 3)}
</g>`;
const books = `<g transform="translate(91 155) rotate(-3)">${oval(80, 43, 106, 7, "#cc896e29")}
${path("M4 21h127q14 0 12 12q0 10 -10 10H4q-6 0 -6 -11Q-2 21 4 21", "var(--book)", "#a06b6566")}
${path("M32 24H143q-5 10 -1 16H32Q24 34 32 24", "#fff6db")}
${path("M40 27h94 M29 30h105 M54 35h80", "none", "#dfc8b3", 0.85)}
${path("M19 0h132q12 0 11 10q0 11 -12 11H18Q7 19 9 8Q10 0 19 0", "#94a991", "#7d8b73")}
${path("M48 2H161q-6 10 -1 16H48Q40 10 48 2", "#fff4d7")}
${path("M50 6h101 M48 9h61 M91 13h62", "none", "#d7bea3", 0.8)}
${path("M22 2v16M27 2v16M10 23v18M14 23v17", "none", "#ffe4a6", 1.6)}
${path("M107 10h13l-1 22-6 -6-7 5Z", "#d17d75")}
</g>`;
const coffee = `<g transform="translate(134 100) rotate(-2)">${oval(36, 53, 50, 6, "#76473628")}
${path("M2 12C-24 -1 -23 38 4 36", "none", "#ca9284", 9)}${path("M2 11C-24 -2 -23 37 4 35", "none", "#ffefdc", 6)}
${path("M-3 3Q-2 42 15 51Q32 56 54 50Q70 45 71 4Z", "url(#cup)", "#c88f80", 1.1)}
${oval(34, 4, 37, 8, "#fff6e9")}${oval(34, 5, 33, 5.6, "#b47555")}${oval(34, 5.8, 29, 4.8, "#cb9164")}
${path("M31 7Q21 1 28 3Q35 2 34 5Q41 0 44 4Q41 7 33 8", "#ffeed3")}
${path("M21 -10C-1 -22 33 -24 18 -42 M38 -10C20 -24 55 -25 38 -53", "none", "#fffef6", 2.8, 'opacity=".85"')}
${flower(35, 30, 0.4, 8, "#fff2dc", gold, 6)}
${path("M4 15Q5 24 9 29", "none", "#fff5de", 2)}
</g>`;
const cat = `<g transform="translate(238 96)">${oval(110, 103, 136, 10, "#9b68612e")}
${path("M36 79 C8 53 60 8 115 8 Q164 4 185 35 L190 33 L191 40 C225 79 192 100 150 100 L37 100Z", "url(#fur)", "#c58b75", 1.5)}
${path("M100 11Q120 5 148 12 C160 23 144 34 135 26C126 46 115 36 113 27Q102 26 100 11", "#e9b187")}
${path("M117 12Q119 20 123 22M131 11Q134 16 135 19", "none", "#ce8e67", 3.5)}
${path("M149 51Q170 42 177 61 Q181 89 139 89", "none", "#deb59e", 1.4)}
${path("M186 40C231 73 202 113 147 109 C114 110 80 100 96 86 Q101 81 115 86 Q182 103 186 65", "url(#tail)", "#ce977d", 1.35)}
${path("M193 49Q201 57 207 63L208 72Q196 74 186 66 M204 87Q192 87 184 77L178 84Q180 93 192 98 M176 103Q167 97 167 88L158 90Q156 101 161 107", " #df9569")}
${path("M103 94Q116 99 135 100", "none", "#fff4dc", 3)}
${path("M56 76 C89 72 126 74 122 92 Q118 101 98 97L64 95", "url(#fur)", "#cd9c81", 1.4)}
${path("M107 96Q105 91 109 88 M114 95 Q112 91 115 90", "none", "#c5a18b", 1.3)}
${path("M1 63Q-2 57 6 46 Q3 33 8 14 Q10 8 30 25 Q43 19 60 22 Q77 7 81 9Q88 19 87 41 Q99 57 93 68L97 66Q95 74 88 79Q74 95 39 93Q11 91 4 78L0 78L3 73L-3 68Z", "url(#fur)", "#ba856d", 1.5)}
${path("M6 47Q4 32 9 14 Q10 10 30 26 Q38 23 47 22 Q52 36 31 44Q18 54 6 47 M60 23 L80 10Q87 14 86 42Q73 46 60 23", "#e8aa7b")}
${path("M11 40L12 20L25 31Z M69 27L79 17L82 37Z", "#e78d83")}
${path("M32 27Q35 32 32 35 M40 25L40 31", "none", "#c17d5b", 2.8)}
${oval(14, 68, 8, 4, "#f4bbb0")}${oval(74, 66, 8, 4, "#f4bbb0")}
${path("M17 56 Q23 63 30 56 M56 55Q62 62 69 54 M42 67q-3 6 -8 2M42 67Q46 73 50 68", "none", "#684745", 2.2)}
${path("M38 63Q42 61 46 63Q42 71 38 63", "#ae645c")}
${path("M8 65L-9 62 M9 70L-10 73M80 64L99 58 M81 68L102 69", "none", "#9c7264", 1.1)}
${path("M22 98C15 95 16 86 27 84 Q51 77 63 90 Q69 102 51 102Q30 103 22 98Z", "url(#fur)", "#ca9680", 1.3)}
${path("M29 98Q27 94 30 92 M36 100 Q34 95 37 93", "none", "#c39a81", 1.25)}
</g>`;
const scene = `<svg class="still" viewBox="0 0 638 232" fill="none" xmlns="http://www.w3.org/2000/svg" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><defs>
${[
  ["petal", "#ef958c", "#d25360"],
  ["blush", "#ffd4bf", "#f88e96"],
  ["vase", "#fff0d5", "#dd9e91"],
  ["cup", "#fff2df", "var(--cup)"],
  ["tail", "#f7c395", "#eba16c"],
  ["fur", "#fffef8", "#ffe9d4"],
]
  .map(
    ([id, a, b]) =>
      `<linearGradient id="${id}" x1="0" x2=".52" y1="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`,
  )
  .join("")}
<linearGradient id="table"><stop stop-color="#fff9e5" stop-opacity="0"/><stop offset=".35" stop-color="#fff4e0" stop-opacity=".8"/><stop offset="1" stop-color="#f7ceac" stop-opacity=".45"/></linearGradient>
<filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".6" numOctaves="3" stitchTiles="stitch"/></filter>
</defs>
${path("M345 0L198 167H103L258 0 M397 0L250 167H227L374 0 M584 0L440 167H324L461 0", "#fffefb55")}
${path("M0 163L638 151V232H0Z", "url(#table)")}
${path("M342 221L631 186 M143 212L73 215 M448 171L579 167 M401 199L655 173", "none", "#fff4df91", 2)}
${field}${vase}${books}${coffee}${cat}
${sparkle(95, 89, 0.82)}${sparkle(282, 62, 1.12)}${sparkle(304, 48, 0.46)}${sparkle(584, 134, 0.6)}${sparkle(394, 29, 0.8, "white")}
${[
  [110, 41, 48],
  [223, 99, 24],
  [363, 77, 57],
  [557, 201, 76],
  [456, 216, 72],
  [213, 206, 86],
  [70, 181, -65],
  [71, 149, -70],
  [417, 44, 44],
]
  .map(([x, y, a], i) =>
    g(
      x,
      y,
      a,
      i % 2 ? 0.8 : 1.1,
      path(
        "M0 0Q-10 -12 -4 -14Q3 -20 3 -10Z",
        i % 2 ? "#ea928794" : "#f1a395a6",
      ),
    ),
  )
  .join("")}
<rect width="100%" height="100%" filter="url(#paper)" opacity=".07" style="mix-blend-mode:multiply"/></svg>`;

const colors = {
  pink: ["#de8984", "#e58e90"],
  green: ["#dba281", "#91b29e"],
  purple: ["#ae91c6", "#d9acd3"],
};
export const scenes = Object.fromEntries(
  Object.entries(colors).map(([key, [book, cup]]) => [
    key,
    "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(
        scene.replaceAll("var(--book)", book).replaceAll("var(--cup)", cup),
      ),
  ]),
);
