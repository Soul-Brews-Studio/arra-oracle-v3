// Minimal readers for the two archive formats the OpenThai model ships in: a zip (the PyPI wheel, and .npz, which
// is a zip of .npy files) and a .npy array. Only what the model needs: stored and deflated entries, and
// little-endian u1/i4/i8/f4 arrays in C order.
import { inflateRawSync } from 'node:zlib';

export type ZipEntry = { name: string; read: () => Uint8Array };

export function readZip(buf: Uint8Array): ZipEntry[] {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('not a zip archive (no end of central directory)');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out: ZipEntry[] = [];
  for (let k = 0; k < count; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip central directory');
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    out.push({
      name,
      read: () => {
        const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
        const raw = buf.subarray(start, start + csize);
        if (method === 0) return raw;
        if (method === 8) return new Uint8Array(inflateRawSync(raw));
        throw new Error(`${name}: zip method ${method} not supported`);
      },
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

export type NpyArray = { shape: number[]; data: Uint8Array | Int32Array | BigInt64Array | Float32Array };

export function readNpy(bytes: Uint8Array): NpyArray {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const major = bytes[6];
  const hlen = major === 1 ? v.getUint16(8, true) : v.getUint32(8, true);
  const hstart = major === 1 ? 10 : 12;
  const header = new TextDecoder().decode(bytes.subarray(hstart, hstart + hlen));
  const descr = /'descr':\s*'([^']+)'/.exec(header)?.[1];
  if (/'fortran_order':\s*True/.test(header)) throw new Error('npy: fortran order not supported');
  const shape = (/'shape':\s*\(([^)]*)\)/.exec(header)?.[1] ?? '').split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  const body = bytes.slice(hstart + hlen);
  const ab = body.buffer;
  switch (descr) {
    case '|u1': return { shape, data: new Uint8Array(ab) };
    case '<i4': return { shape, data: new Int32Array(ab) };
    case '<i8': return { shape, data: new BigInt64Array(ab) };
    case '<f4': return { shape, data: new Float32Array(ab) };
    default: throw new Error(`npy: dtype ${descr} not supported`);
  }
}

export function readNpz(bytes: Uint8Array): Record<string, NpyArray> {
  return Object.fromEntries(readZip(bytes).map((e) => [e.name.replace(/\.npy$/, ''), readNpy(e.read())]));
}
