import { deflateSync, inflateSync } from "node:zlib";
import { LevelData, PNG_COLOR_LEGEND } from "./types.js";
import { parseColorCodedRgba } from "./level.js";

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

export function decodePngRgba(pngBytes: Uint8Array): { width: number; height: number; rgba: Uint8Array } {
  if (pngBytes.length < 33) {
    throw new Error("File is too small to be a valid PNG.");
  }
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) {
      throw new Error("Invalid PNG signature.");
    }
  }

  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatParts: Uint8Array[] = [];

  while (offset + 12 <= pngBytes.length) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBytes.length) {
      throw new Error("Truncated PNG chunk.");
    }
    const data = pngBytes.subarray(dataStart, dataEnd);

    if (type === "IHDR") {
      const ihdr = new DataView(data.buffer, data.byteOffset, data.byteLength);
      width = ihdr.getUint32(0, false);
      height = ihdr.getUint32(4, false);
      bitDepth = data[8];
      colorType = data[9];
      const interlace = data[12];
      if (bitDepth !== 8) throw new Error(`Unsupported PNG bit depth ${bitDepth} (expected 8).`);
      if (colorType !== 2 && colorType !== 6) {
        throw new Error(`Unsupported PNG color type ${colorType} (expected RGB=2 or RGBA=6).`);
      }
      if (interlace !== 0) throw new Error("Interlaced PNGs are not supported.");
    } else if (type === "IDAT") {
      idatParts.push(data);
    } else if (type === "IEND") {
      break;
    }

    offset = dataEnd + 4;
  }

  if (width === 0 || height === 0 || idatParts.length === 0) {
    throw new Error("PNG is missing IHDR or IDAT chunks.");
  }

  const totalLen = idatParts.reduce((s, p) => s + p.length, 0);
  const compressed = new Uint8Array(totalLen);
  let pos = 0;
  for (const part of idatParts) {
    compressed.set(part, pos);
    pos += part.length;
  }

  const raw = new Uint8Array(inflateSync(compressed));
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  if (raw.length < height * (stride + 1)) {
    throw new Error("Decompressed PNG image data is shorter than expected.");
  }

  const recon = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const byte = raw[srcOff + x];
      const a = x >= bpp ? recon[dstOff + x - bpp] : 0;
      const b = y > 0 ? recon[dstOff - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstOff - stride + x - bpp] : 0;
      let val = byte;
      if (filter === 1) val = (byte + a) & 0xff;
      else if (filter === 2) val = (byte + b) & 0xff;
      else if (filter === 3) val = (byte + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (byte + paeth(a, b, c)) & 0xff;
      else if (filter !== 0) throw new Error(`Unsupported PNG scanline filter ${filter}.`);
      recon[dstOff + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  if (bpp === 4) {
    rgba.set(recon);
  } else {
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = recon[i * 3];
      rgba[i * 4 + 1] = recon[i * 3 + 1];
      rgba[i * 4 + 2] = recon[i * 3 + 2];
      rgba[i * 4 + 3] = 255;
    }
  }

  return { width, height, rgba };
}

export function decodePngToLevel(pngBytes: Uint8Array, name = "PNG Imported Diorama"): LevelData {
  const { width, height, rgba } = decodePngRgba(pngBytes);
  return parseColorCodedRgba(rgba, width, height, name);
}

export function encodeLevelToPng(level: LevelData, scale = 1): Uint8Array {
  const s = Math.max(1, Math.min(16, Math.floor(scale)));
  const width = level.width * s;
  const height = level.height * s;
  const colorByTile = new Map(PNG_COLOR_LEGEND.map((c) => [c.tile, c.rgb]));

  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));

  for (let y = 0; y < height; y++) {
    const ty = Math.floor(y / s);
    raw[y * (stride + 1)] = 0; // Filter type 0 (None)
    const rowOff = y * (stride + 1) + 1;
    for (let x = 0; x < width; x++) {
      const tx = Math.floor(x / s);
      const tile = level.tiles[ty][tx];
      const rgb = colorByTile.get(tile) ?? [93, 169, 84];
      const pxOff = rowOff + x * 4;
      raw[pxOff] = rgb[0];
      raw[pxOff + 1] = rgb[1];
      raw[pxOff + 2] = rgb[2];
      raw[pxOff + 3] = 255;
    }
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width, false);
  ihdrView.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const idat = new Uint8Array(deflateSync(raw));
  const chunks = [
    PNG_SIG,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", idat),
    makeChunk("IEND", new Uint8Array(0)),
  ];

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}
