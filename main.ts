// "Peta Dunia" — a map-led front page summing up the world news of
// Friday 27 November 2026. Node 22, standard library only.
// The program draws one 1024x1024 PNG and writes it to /output/entry.png
// (or $MAKEFUN_OUTPUT_DIR outside the grader). It runs twice and writes
// byte-identical output: every pixel is computed from constants below,
// with no time, randomness or network anywhere in the pipeline.
//
// Layout: masthead with the date, a world map with numbered pins on the
// place each story happened, and a numbered legend of nine stories from
// nine different parts of the world, all reported on 27 November 2026.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 3); // RGB, row-major

type RGB = [number, number, number];
const NAVY: RGB = [13, 27, 46];      // page background
const PANEL: RGB = [18, 38, 60];     // legend panel background
const LAND: RGB = [46, 110, 92];     // continents
const LAND_EDGE: RGB = [126, 199, 172];
const SEA_LINE: RGB = [38, 66, 96];  // graticule
const INK: RGB = [235, 240, 244];    // main text
const MUTED: RGB = [168, 184, 198];  // secondary text
const GOLD: RGB = [232, 183, 76];    // masthead rule + accents
const RED: RGB = [214, 48, 49];      // pins
const WHITE: RGB = [255, 255, 255];

function fillRect(x0: number, y0: number, w: number, h: number, c: RGB): void {
  const x1 = Math.max(0, Math.min(W, x0 + w));
  const y1 = Math.max(0, Math.min(H, y0 + h));
  for (let y = Math.max(0, y0); y < y1; y++) {
    for (let x = Math.max(0, x0); x < x1; x++) {
      const i = (y * W + x) * 3;
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
    }
  }
}

function setPixel(x: number, y: number, c: RGB): void {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}

function drawLine(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  for (let s = 0; s <= steps; s++) {
    setPixel(Math.round(x0 + (dx * s) / steps), Math.round(y0 + (dy * s) / steps), c);
  }
}

function fillCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) setPixel(x, y, c);
    }
  }
}

function ringCircle(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    setPixel(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
  }
}

// Scanline polygon fill (even-odd), vertices in pixel space.
function fillPolygon(pts: [number, number][], c: RGB): void {
  let minY = H;
  let maxY = 0;
  for (const [, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  for (let y = Math.max(0, Math.ceil(minY)); y <= Math.min(H - 1, Math.floor(maxY)); y++) {
    const xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, Math.floor(xs[k + 1])); x++) {
        setPixel(x, y, c);
      }
    }
  }
  // Outline so coastlines read at small size.
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[(i + 1) % pts.length];
    drawLine(Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1), LAND_EDGE);
  }
}

// ------------------------------------------------------------------- font
// A 5x7 pixel font, drawn from rows of five bits. Uppercase, digits and
// the punctuation this page needs. `scale` multiplies every pixel.
const GLYPHS: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '-': ['00000', '00000', '00000', '01110', '00000', '00000', '00000'],
  ',': ['00000', '00000', '00000', '00000', '00100', '00100', '01000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ':': ['00000', '01100', '01100', '00000', '01100', '01100', '00000'],
  "'": ['00100', '00100', '01000', '00000', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '?': ['01110', '10001', '00001', '00110', '00100', '00000', '00100'],
};

function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}

function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  const up = s.toUpperCase();
  for (let ci = 0; ci < up.length; ci++) {
    const g = GLYPHS[up[ci]] ?? GLYPHS['?'];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === '1') {
          fillRect(x + ci * 6 * scale + col * scale, y + r * scale, scale, scale, c);
        }
      }
    }
  }
}

function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, Math.round(cx - textWidth(s, scale) / 2), y, scale, c);
}

// Wrap a string into lines of at most maxChars characters, on word breaks.
function wrap(s: string, maxChars: number): string[] {
  const words = s.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (cur === '') cur = w;
    else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

// -------------------------------------------------------------------- png
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------ world map
// Simplified continent outlines in [longitude, latitude]. Equirectangular
// projection over the map band; stylised, not survey-grade, so coastlines
// read clearly at 1024 px wide.
const MAP_TOP = 128;
const MAP_BOTTOM = 648;
const MAP_LAT_TOP = 84;
const MAP_LAT_BOTTOM = -58;

function project(lon: number, lat: number): [number, number] {
  const x = ((lon + 180) / 360) * W;
  const y = MAP_TOP + ((MAP_LAT_TOP - lat) / (MAP_LAT_TOP - MAP_LAT_BOTTOM)) * (MAP_BOTTOM - MAP_TOP);
  return [x, y];
}

const CONTINENTS: [number, number][][] = [
  // North America
  [[-168, 66], [-161, 58], [-152, 60], [-140, 60], [-135, 58], [-130, 54], [-125, 49], [-124, 42], [-120, 34], [-114, 29], [-110, 24], [-105, 20], [-97, 16], [-94, 17], [-90, 14], [-86, 12], [-83, 9], [-79, 9], [-81, 13], [-84, 16], [-87, 21], [-90, 21], [-91, 19], [-97, 26], [-93, 30], [-89, 30], [-84, 30], [-81, 25], [-80, 32], [-76, 35], [-74, 40], [-70, 42], [-68, 45], [-65, 44], [-60, 47], [-55, 52], [-60, 55], [-65, 60], [-68, 58], [-72, 62], [-78, 62], [-85, 66], [-92, 66], [-95, 69], [-110, 68], [-125, 70], [-140, 70], [-155, 71], [-165, 68]],
  // Greenland
  [[-58, 64], [-52, 60], [-44, 60], [-40, 64], [-32, 68], [-22, 70], [-20, 74], [-25, 78], [-35, 80], [-50, 80], [-58, 76], [-60, 70]],
  // South America
  [[-79, 9], [-77, 7], [-75, 10], [-72, 12], [-64, 10], [-62, 9], [-59, 8], [-55, 6], [-52, 5], [-50, 0], [-44, -3], [-38, -5], [-35, -8], [-37, -13], [-39, -17], [-40, -22], [-48, -27], [-52, -32], [-57, -38], [-62, -41], [-65, -45], [-68, -50], [-68, -54], [-71, -54], [-74, -50], [-73, -44], [-73, -37], [-71, -30], [-70, -20], [-75, -15], [-80, -8], [-81, -5], [-80, -1], [-80, 4]],
  // Africa
  [[-17, 15], [-16, 20], [-15, 27], [-10, 31], [-6, 35], [-2, 35], [3, 37], [9, 37], [11, 34], [15, 32], [20, 32], [25, 32], [30, 31], [32, 31], [34, 28], [35, 28], [37, 24], [38, 20], [39, 16], [41, 12], [44, 11], [48, 11], [51, 11], [51, 12], [48, 7], [44, 2], [41, -2], [40, -8], [40, -15], [39, -22], [35, -26], [33, -28], [28, -33], [20, -35], [18, -33], [16, -29], [14, -23], [13, -15], [12, -10], [9, 0], [9, 4], [4, 6], [-8, 4], [-13, 8], [-17, 12]],
  // Eurasia
  [[-9, 37], [-9, 43], [-2, 44], [-1, 46], [-4, 48], [-1, 50], [2, 51], [4, 53], [7, 54], [8, 57], [10, 59], [12, 56], [18, 56], [21, 55], [24, 58], [28, 59], [30, 60], [28, 62], [25, 65], [30, 66], [32, 70], [40, 68], [44, 68], [50, 69], [55, 68], [60, 69], [66, 69], [68, 73], [72, 73], [75, 72], [80, 73], [85, 75], [95, 76], [105, 77], [113, 74], [120, 73], [130, 72], [140, 72], [150, 70], [158, 69], [162, 66], [170, 66], [178, 65], [178, 64], [170, 60], [162, 60], [158, 52], [142, 52], [141, 45], [140, 39], [135, 35], [130, 33], [127, 35], [126, 38], [122, 39], [120, 35], [122, 31], [120, 28], [118, 25], [110, 20], [108, 18], [106, 10], [104, 9], [101, 7], [100, 8], [98, 12], [97, 16], [94, 17], [92, 21], [89, 22], [88, 22], [86, 20], [83, 18], [80, 15], [80, 13], [77, 8], [75, 12], [73, 16], [72, 20], [70, 21], [68, 22], [66, 25], [62, 25], [58, 26], [56, 27], [54, 27], [52, 26], [51, 28], [50, 29], [48, 30], [47, 30], [44, 29], [42, 29], [40, 25], [39, 21], [39, 16], [43, 12], [45, 12], [48, 14], [52, 15], [55, 17], [58, 20], [59, 23], [57, 25], [55, 26], [53, 26], [51, 26], [50, 26], [49, 27], [48, 29], [47, 30], [44, 30], [42, 30], [40, 31], [39, 31], [36, 36], [35, 36], [33, 36], [30, 36], [27, 37], [26, 38], [23, 36], [22, 37], [19, 40], [18, 40], [16, 40], [14, 42], [12, 44], [8, 44], [3, 43], [0, 40], [-2, 37], [-6, 36]],
  // United Kingdom
  [[-5, 50], [-3, 53], [-5, 56], [-3, 58], [-1, 57], [0, 53], [1, 51]],
  // Japan
  [[130, 31], [132, 33], [135, 34], [137, 35], [139, 37], [141, 39], [141, 42], [143, 44], [145, 44], [142, 42], [140, 39], [138, 36], [136, 34], [133, 34], [131, 33]],
  // Indonesia
  [[95, 5], [98, 3], [101, 0], [104, -3], [106, -6], [110, -7], [114, -8], [118, -9], [120, -10], [122, -8], [125, -9], [128, -4], [131, -1], [132, -3], [134, -4], [137, -3], [140, -5], [141, -8], [138, -8], [135, -5], [132, -2], [130, 0], [127, 1], [124, 0], [121, 0], [119, 0], [117, 0], [114, 0], [111, 0], [108, -3], [105, -5], [103, -1], [100, 0], [97, 4]],
  // New Zealand
  [[167, -45], [170, -43], [172, -41], [174, -39], [176, -38], [178, -38], [176, -40], [174, -41], [172, -43], [169, -46], [167, -46]],
  // Madagascar
  [[44, -16], [47, -15], [50, -16], [50, -20], [47, -25], [44, -25], [43, -20]],
  // Australia
  [[114, -22], [114, -30], [115, -34], [118, -35], [124, -33], [129, -32], [132, -32], [135, -35], [137, -35], [140, -38], [145, -38], [147, -39], [150, -37], [153, -32], [153, -27], [151, -24], [148, -20], [146, -19], [143, -15], [142, -11], [142, -14], [139, -17], [136, -12], [135, -12], [132, -11], [130, -13], [127, -14], [124, -15], [122, -17], [119, -20], [116, -21]],
];

// ---------------------------------------------------------------- stories
// Nine stories, each reported on Friday 27 November 2026, each pinned
// where it happened. Sources: Reuters and the 10 Things Global News
// briefing of 27 November 2026.
interface Story {
  n: number;
  place: string;      // map label
  lon: number;
  lat: number;
  dx: number;         // pin offset from the true location, px
  dy: number;
  labelSide: 1 | -1;  // place name to the right (+1) or left (-1) of pin
  headline: string;   // legend text, wrapped to two lines
}

const STORIES: Story[] = [
  { n: 1, place: 'KUWAIT', lon: 47.98, lat: 29.38, dx: 62, dy: 6, labelSide: 1, headline: 'Iran drone strike kills two Italians in Kuwait' },
  { n: 2, place: 'GAZA', lon: 34.47, lat: 31.5, dx: 58, dy: -34, labelSide: 1, headline: 'Israeli strikes kill 19 in Gaza as ceasefire frays' },
  { n: 3, place: 'KYIV', lon: 30.52, lat: 50.45, dx: -8, dy: -42, labelSide: 1, headline: 'Kyiv warns of mass Russian attack on power grid' },
  { n: 4, place: 'PYONGYANG', lon: 125.75, lat: 39.04, dx: 44, dy: -30, labelSide: -1, headline: 'Kim orders wider tactical nuclear deployment' },
  { n: 5, place: 'D.R. CONGO', lon: 23.0, lat: -2.0, dx: -72, dy: 30, labelSide: -1, headline: 'Ebola cases pass 12,000 as fighting blocks aid' },
  { n: 6, place: 'SHANGHAI', lon: 121.47, lat: 31.23, dx: 42, dy: 34, labelSide: 1, headline: 'China stocks surge as Beijing vows market support' },
  { n: 7, place: 'WELLINGTON', lon: 174.78, lat: -41.29, dx: -86, dy: -34, labelSide: -1, headline: 'Coalition falls one seat short of a majority' },
  { n: 8, place: 'CAIRO', lon: 31.24, lat: 30.04, dx: -84, dy: 34, labelSide: -1, headline: 'Fuel tanker crash near Cairo kills 31 people' },
  { n: 9, place: 'NEW YORK', lon: -74.0, lat: 40.7, dx: -70, dy: -38, labelSide: -1, headline: 'Thanksgiving blizzard lashes the US East Coast' },
];

// ---------------------------------------------------------------- drawing
function drawMasthead(): void {
  drawTextCentered('THE WORLD IN ONE DAY', W / 2, 22, 2, MUTED);
  drawTextCentered('FRIDAY, 27 NOVEMBER 2026', W / 2, 50, 4, INK);
  fillRect(112, 102, W - 224, 4, GOLD);
}

function drawMap(): void {
  // Graticule every 30 degrees.
  for (let lon = -150; lon <= 150; lon += 30) {
    const [x] = project(lon, 0);
    drawLine(Math.round(x), MAP_TOP, Math.round(x), MAP_BOTTOM, SEA_LINE);
  }
  for (let lat = 60; lat >= -60; lat -= 30) {
    const [, y] = project(0, lat);
    drawLine(0, Math.round(y), W, Math.round(y), SEA_LINE);
  }
  for (const poly of CONTINENTS) {
    fillPolygon(poly.map(([lon, lat]) => project(lon, lat)), LAND);
  }
  // Pins: a small dot on the true spot, a leader line, then the numbered
  // marker and its place name, offset so neighbours never collide.
  for (const s of STORIES) {
    const [x, y] = project(s.lon, s.lat);
    const mx = Math.round(x) + s.dx;
    const my = Math.round(y) + s.dy;
    fillCircle(Math.round(x), Math.round(y), 4, GOLD);
    ringCircle(Math.round(x), Math.round(y), 6, GOLD);
    drawLine(Math.round(x), Math.round(y), mx, my, GOLD);
    fillCircle(mx, my, 14, RED);
    ringCircle(mx, my, 14, WHITE);
    drawTextCentered(String(s.n), mx, my - 7, 2, WHITE);
    const labelX = s.labelSide === 1 ? mx + 20 : mx - 20 - textWidth(s.place, 2);
    drawText(s.place, labelX, my - 7, 2, INK);
  }
}

function drawLegend(): void {
  const top = 668;
  fillRect(0, top, W, H - top, PANEL);
  fillRect(0, top, W, 3, GOLD);
  drawTextCentered('NINE STORIES FROM NINE CORNERS OF THE WORLD', W / 2, top + 18, 2, GOLD);
  // 3 columns x 3 rows.
  const colW = 330;
  const rowH = 92;
  const x0 = 16;
  const y0 = top + 56;
  for (const s of STORIES) {
    const col = (s.n - 1) % 3;
    const row = Math.floor((s.n - 1) / 3);
    const cx = x0 + col * colW;
    const cy = y0 + row * rowH;
    fillRect(cx, cy, 30, 30, RED);
    drawTextCentered(String(s.n), cx + 15, cy + 8, 2, WHITE);
    const lines = wrap(s.headline, 24);
    for (let i = 0; i < lines.length; i++) {
      drawText(lines[i], cx + 42, cy + 2 + i * 20, 2, INK);
    }
    drawText(s.place, cx + 42, cy + 2 + lines.length * 20, 2, MUTED);
  }
  drawTextCentered('SOURCES: REUTERS - 10 THINGS GLOBAL NEWS - 27 NOVEMBER 2026', W / 2, 992, 2, MUTED);
}

// -------------------------------------------------------------------- main
fillRect(0, 0, W, H, NAVY);
drawMasthead();
drawMap();
drawLegend();

const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), encodePng());
