const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const outDir = path.join(__dirname, "..", "public", "icons");
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function sdRoundedRect(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function mix(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function generateIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const pad = maskable ? 0.14 : 0.0;
  const scale = 1 - pad * 2;

  // Colors matching the app palette
  const bg = [8, 12, 11];
  const badge = [17, 42, 34];
  const badgeBorder = [24, 183, 122];
  const fg = [29, 211, 146];

  const angle = -Math.PI / 4;
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = bg[0], g = bg[1], b = bg[2], a = 255;

      if (!maskable) {
        const bgDist = sdRoundedRect(x + 0.5, y + 0.5, cx, cy, size * 0.5, size * 0.5, size * 0.22);
        if (bgDist > 0.7) {
          a = 0;
        } else if (bgDist > -0.7) {
          a = Math.round((1 - (bgDist + 0.7) / 1.4) * 255);
        }
      }

      // Inner rounded emerald-tinted badge
      const badgeHalf = size * (maskable ? 0.34 : 0.42);
      const bDist = sdRoundedRect(x + 0.5, y + 0.5, cx, cy, badgeHalf, badgeHalf, badgeHalf * 0.44);
      if (bDist < 1) {
        const t = Math.max(0, Math.min(1, 1 - (bDist + 0.7) / 1.4));
        r = mix(r, badge[0], t);
        g = mix(g, badge[1], t);
        b = mix(b, badge[2], t);
      }
      // Subtle border
      const stroke = Math.abs(bDist + size * 0.006) - size * 0.011;
      if (stroke < 0.7 && !maskable) {
        const t = Math.max(0, Math.min(1, 1 - (stroke + 0.7) / 1.4)) * 0.45;
        r = mix(r, badgeBorder[0], t);
        g = mix(g, badgeBorder[1], t);
        b = mix(b, badgeBorder[2], t);
      }

      // Rotated dumbbell glyph
      const dx = (x + 0.5 - cx) / (size * scale);
      const dy = (y + 0.5 - cy) / (size * scale);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;

      const dBar = sdRoundedRect(rx, ry, 0, 0, 0.24, 0.032, 0.02);
      const dPlateL1 = sdRoundedRect(rx, ry, -0.155, 0, 0.034, 0.145, 0.022);
      const dPlateL2 = sdRoundedRect(rx, ry, -0.23, 0, 0.028, 0.102, 0.02);
      const dPlateR1 = sdRoundedRect(rx, ry, 0.155, 0, 0.034, 0.145, 0.022);
      const dPlateR2 = sdRoundedRect(rx, ry, 0.23, 0, 0.028, 0.102, 0.02);
      const dGlyph = Math.min(dBar, dPlateL1, dPlateL2, dPlateR1, dPlateR2);

      const aa = 1.2 / (size * scale);
      if (dGlyph < aa) {
        const t = Math.max(0, Math.min(1, (aa - dGlyph) / (aa * 2)));
        r = mix(r, fg[0], t);
        g = mix(g, fg[1], t);
        b = mix(b, fg[2], t);
      }

      const idx = (y * size + x) * 4;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  return encodePNG(size, size, buf);
}

fs.writeFileSync(path.join(outDir, "icon-192.png"), generateIcon(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), generateIcon(512, false));
fs.writeFileSync(path.join(outDir, "icon-maskable-512.png"), generateIcon(512, true));
fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), generateIcon(180, true));

console.log("Generated PWA icons in", outDir);
