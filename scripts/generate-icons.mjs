/**
 * Generates the PWA icons referenced by the manifest.
 *
 * Hand-rolled PNG encoding rather than a dependency: this runs once, the output
 * is committed, and adding a 40 MB image toolchain to devDependencies for two
 * files would be a poor trade. Node's zlib does the only hard part.
 *
 *   node scripts/generate-icons.mjs
 */

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const OUT_DIR = join(import.meta.dirname, '..', 'public');

// Palette mirrors src/styles/index.css so the icon matches the app.
const ABYSS = [6, 11, 20];
const HULL = [20, 34, 52];
const SONAR = [34, 211, 238];
const GLOW = [103, 232, 249];

function crc32(buffer) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[i] = c;
    }
  }
  let crc = -1;
  for (const byte of buffer) crc = (crc >>> 8) ^ table[(crc ^ byte) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** Encodes RGB pixel data as a PNG. */
function encodePng(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // colour type: truecolour
  // 10..12 stay 0: deflate, adaptive filtering, no interlace

  // Each scanline is prefixed with its filter type (0 = none).
  const raw = Buffer.alloc(size * (size * 3 + 1));
  let offset = 0;
  for (let y = 0; y < size; y++) {
    raw[offset++] = 0;
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 3;
      raw[offset++] = pixels[i];
      raw[offset++] = pixels[i + 1];
      raw[offset++] = pixels[i + 2];
    }
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * Math.min(1, Math.max(0, t))));

/**
 * Draws the icon: a dark sonar screen with a radar ring, crosshair and a ship
 * silhouette. Everything is computed per pixel so it scales to any size.
 */
function drawIcon(size) {
  const pixels = new Uint8Array(size * size * 3);
  const c = size / 2;
  const unit = size / 512; // design is authored at 512 and scaled

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      const dist = Math.hypot(dx, dy);

      // Background with a soft glow toward the centre.
      let colour = mix(ABYSS, HULL, 1 - dist / (size * 0.7));

      // Two radar rings.
      for (const r of [0.28, 0.42]) {
        const ring = Math.abs(dist - size * r);
        if (ring < 2.5 * unit) colour = mix(colour, SONAR, 1 - ring / (2.5 * unit));
      }

      // Crosshair, broken at the very centre so it reads as a reticle.
      const onAxis = Math.min(Math.abs(dx), Math.abs(dy));
      if (onAxis < 1.5 * unit && dist > size * 0.06 && dist < size * 0.46) {
        colour = mix(colour, SONAR, 0.75);
      }

      // Ship silhouette: hull wedge plus a superstructure block.
      const hullTop = c + 14 * unit;
      const hullBottom = c + 42 * unit;
      const hullHalf = (90 - ((y - hullTop) / (hullBottom - hullTop)) * 55) * unit;
      const inHull = y >= hullTop && y <= hullBottom && Math.abs(dx) <= hullHalf;
      const inTower =
        y >= c - 34 * unit && y < hullTop && dx >= -26 * unit && dx <= 14 * unit;
      const inMast = y >= c - 62 * unit && y < c - 34 * unit && Math.abs(dx + 6 * unit) <= 5 * unit;

      if (inHull || inTower || inMast) colour = GLOW;

      const i = (y * size + x) * 3;
      pixels[i] = colour[0];
      pixels[i + 1] = colour[1];
      pixels[i + 2] = colour[2];
    }
  }
  return pixels;
}

mkdirSync(OUT_DIR, { recursive: true });
for (const size of [192, 512]) {
  const file = join(OUT_DIR, `icon-${size}.png`);
  writeFileSync(file, encodePng(size, drawIcon(size)));
  console.log(`wrote ${file}`);
}
