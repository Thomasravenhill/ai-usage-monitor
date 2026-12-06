'use strict';
// Draws the app icons as PNGs, no dependencies:
//   build/icon.png              1024x1024 app icon (gauge on a dark rounded tile), used for Windows and macOS
//   build/trayTemplate.png      16x16  macOS menu bar icon (black + transparent "template" image)
//   build/trayTemplate@2x.png   32x32  same, for Retina screens
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BG = [18, 23, 34], TRACK = [38, 46, 64], BLUE = [26, 140, 255], WHITE = [242, 245, 251];
const FILL = 0.68;                                   // how far the gauge is filled

// Shapes in a 256x256 design space. Returns [r,g,b] or null (transparent).
// The tile is drawn at 206/256 of the canvas (Apple's icon grid: 824 of 1024 px), so it
// sits at the same size as other Dock icons on macOS and still looks right on Windows.
function appIcon(x, y) {
  const s = 240 / 206;
  return appTile(128 + (x - 128) * s, 128 + (y - 128) * s);
}
function appTile(x, y) {
  const r = 56, m = 8;                               // rounded square
  const qx = Math.max(m + r - x, 0, x - (256 - m - r)), qy = Math.max(m + r - y, 0, y - (256 - m - r));
  if (qx * qx + qy * qy > r * r) return null;
  return gauge(x, y, 128, 140, 70, 94, BLUE, TRACK, WHITE) || BG;
}

// Menu bar version: no tile, full-size gauge, filled part solid, rest faint.
function trayIcon(x, y) {
  const c = gauge(x, y, 128, 142, 78, 112, [0, 0, 0, 255], [0, 0, 0, 90], [0, 0, 0, 255], 9);
  return c || null;
}

function gauge(x, y, cx, cy, rIn, rOut, on, off, needle, needleW = 6) {
  const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  const a = Math.atan2(dy, dx) * 180 / Math.PI;     // 0 = right, clockwise
  const g = (a - 135 + 360) % 360;                   // 0 at bottom-left, sweeping 270°
  if (d >= rIn && d <= rOut && g <= 270) return g <= 270 * FILL ? on : off;
  const na = (135 + 270 * FILL) * Math.PI / 180, nx = Math.cos(na), ny = Math.sin(na);
  const t = dx * nx + dy * ny, perp = Math.abs(dx * ny - dy * nx);
  if (t > -needleW && t < rIn - 10 && perp < needleW - t * 0.06) return needle;
  if (d < needleW * 2) return needle;
  return null;
}

function render(size, shape) {
  const SS = size <= 64 ? 8 : 3;                     // supersampling
  const k = 256 / size;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        n++;
        const c = shape((x + (sx + 0.5) / SS) * k, (y + (sy + 0.5) / SS) * k);
        if (!c) continue;
        const ca = c.length > 3 ? c[3] / 255 : 1;
        r += c[0] * ca; g += c[1] * ca; b += c[2] * ca; a += ca;
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0; raw[o + 3] = Math.round((a / n) * 255);
    }
  }
  return png(size, raw);
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = path.join(__dirname, '..', 'build');
fs.mkdirSync(out, { recursive: true });
for (const [name, size, shape] of [['icon.png', 1024, appIcon], ['trayTemplate.png', 16, trayIcon], ['trayTemplate@2x.png', 32, trayIcon]]) {
  fs.writeFileSync(path.join(out, name), render(size, shape));
  console.log('wrote', path.join('build', name));
}
