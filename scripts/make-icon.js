'use strict';
// Draws the app icon (a gauge on a dark rounded tile) as a 256x256 PNG, no dependencies.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const S = 256, SS = 4; // size, supersampling
const BG = [18, 23, 34], TRACK = [38, 46, 64], BLUE = [26, 140, 255], WHITE = [242, 245, 251];

function sample(x, y) {
  // rounded square
  const r = 56, m = 8;
  const qx = Math.max(m + r - x, 0, x - (S - m - r)), qy = Math.max(m + r - y, 0, y - (S - m - r));
  if (qx * qx + qy * qy > r * r) return null;
  const cx = 128, cy = 140, dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy);
  // angle measured clockwise from the bottom-left start of a 270° gauge
  let a = Math.atan2(dy, dx) * 180 / Math.PI;      // -180..180, 0 = right
  let g = (a - 135 + 360) % 360;                   // 0 at 135° (bottom-left)
  if (d >= 70 && d <= 94 && g <= 270) return g <= 270 * 0.68 ? BLUE : TRACK;
  // needle
  const na = (135 + 270 * 0.68) * Math.PI / 180, nx = Math.cos(na), ny = Math.sin(na);
  const t = dx * nx + dy * ny, perp = Math.abs(dx * ny - dy * nx);
  if (t > -6 && t < 60 && perp < 6 - t * 0.06) return WHITE;
  if (d < 12) return WHITE;
  return BG;
}

const raw = Buffer.alloc((S * 4 + 1) * S);
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  for (let x = 0; x < S; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const c = sample(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS);
      if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
    }
    const o = y * (S * 4 + 1) + 1 + x * 4;
    const n = SS * SS;
    raw[o] = a ? r / a : 0; raw[o + 1] = a ? g / a : 0; raw[o + 2] = a ? b / a : 0; raw[o + 3] = Math.round((a / n) * 255);
  }
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
]);
const out = path.join(__dirname, '..', 'build', 'icon.png');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, png);
console.log('wrote', out);
