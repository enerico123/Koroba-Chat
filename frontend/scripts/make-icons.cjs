// Génère les icônes de l'appli (PNG) sans dépendance : node scripts/make-icons.cjs
// Dégradé bleu + bulle de discussion blanche avec trois points.
const fs = require('fs')
const zlib = require('zlib')
const path = require('path')

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
const png = (size, rgba) => {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4) }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// Distance signée à un rectangle arrondi (centre cx,cy ; demi-dimensions hw,hh ; rayon r)
const sdRound = (x, y, cx, cy, hw, hh, r) => {
  const qx = Math.abs(x - cx) - (hw - r), qy = Math.abs(y - cy) - (hh - r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}
const sdTriangle = (x, y, a, b, c) => { // négatif à l'intérieur
  const e = [[b, a], [c, b], [a, c]]
  let d = Infinity, s = 1
  for (const [p, q] of e) {
    const px = x - q[0], py = y - q[1], ex = p[0] - q[0], ey = p[1] - q[1]
    const t = Math.min(Math.max((px * ex + py * ey) / (ex * ex + ey * ey), 0), 1)
    d = Math.min(d, Math.hypot(px - ex * t, py - ey * t))
    const cross = ex * py - ey * px
    if (cross < 0) s = -1
  }
  const inside = [[a, b], [b, c], [c, a]].every(([p, q]) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= 0)
  return inside ? -d : d
}

// rounded : fond en carré arrondi transparent aux coins ; sinon plein cadre (maskable / iOS)
const render = (size, { rounded, scale }) => {
  const out = Buffer.alloc(size * size * 4)
  const SS = 3
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0, a = 0
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const x = (px + (sx + 0.5) / SS) / size, y = (py + (sy + 0.5) / SS) / size // 0..1
      let cov = 1
      if (rounded && sdRound(x, y, 0.5, 0.5, 0.5, 0.5, 0.22) > 0) cov = 0
      if (!cov) continue
      const t = (x + y) / 2
      let col = [109 + (76 - 109) * t, 141 + (106 - 141) * t, 255 + (232 - 255) * t] // #6d8dff -> #4c6ae8
      // bulle
      const u = (x - 0.5) / scale + 0.5, v = (y - 0.5) / scale + 0.5
      const body = sdRound(u, v, 0.5, 0.44, 0.36, 0.25, 0.14)
      const tail = sdTriangle(u, v, [0.3, 0.58], [0.5, 0.66], [0.3, 0.8])
      if (Math.min(body, tail) < 0) {
        col = [255, 255, 255]
        for (const dx of [-0.13, 0, 0.13]) if (Math.hypot(u - (0.5 + dx), v - 0.44) < 0.042) col = [76, 106, 232]
      }
      r += col[0]; g += col[1]; b += col[2]; a += 255
    }
    const n = SS * SS, i = (py * size + px) * 4
    out[i] = a ? r / (a / 255) : 0; out[i + 1] = a ? g / (a / 255) : 0; out[i + 2] = a ? b / (a / 255) : 0; out[i + 3] = a / n
  }
  return png(size, out)
}

const dir = path.join(__dirname, '..', 'public')
const files = {
  'icon-192.png': render(192, { rounded: true, scale: 0.86 }),
  'icon-512.png': render(512, { rounded: true, scale: 0.86 }),
  'icon-maskable-512.png': render(512, { rounded: false, scale: 0.62 }), // contenu dans la zone sûre (80 %)
  'apple-touch-icon.png': render(180, { rounded: false, scale: 0.8 })
}
for (const [name, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), buf)
console.log('Icônes générées :', Object.keys(files).join(', '))
