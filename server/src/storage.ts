import { createReadStream, createWriteStream, existsSync, promises as fs, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { all, newId, one, run } from './db.ts';
import { config } from './config.ts';
import { AppError, need } from './errors.ts';

sharp.cache({ memory: 128 }); sharp.concurrency(2);
const media = (id: string) => join(config.dataDir, 'media', id), thumb = (id: string, w: number) => join(config.dataDir, 'thumbs', `${id}_${w}.webp`);
export type Asset = { id: string; mime: string; w: number | null; h: number | null; size: number };
/** Marca estándar (IPTC) de imagen creada con IA. */
const XMP = (kind: string) => `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="BeAModel" Iptc4xmpExt:DigitalSourceType="http://cv.iptc.org/newscodes/digitalsourcetype/${kind}"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
export type Origin = 'camera' | 'ai' | '3d';

async function write(id: string, b: Buffer) { const t = join(config.dataDir, 'tmp', id); await fs.writeFile(t, b, { mode: 0o600 }); await fs.rename(t, media(id)); }
export async function saveRaw(user: string, kind: string, mime: string, b: Buffer, w: number | null = null, h: number | null = null): Promise<Asset> { const id = newId(); await write(id, b); run('INSERT INTO assets VALUES(?,?,?,?,?,?,?,?)', id, user, kind, mime, w, h, b.length, Date.now()); return { id, mime, w, h, size: b.length }; }
/**
 * Toda imagen que entra se descodifica y se vuelve a codificar: desaparecen metadatos (GPS incluido)
 * y cualquier contenido escondido en el archivo. El tipo declarado por el cliente no se usa.
 */
export async function saveImage(user: string, kind: string, b: Buffer, origin: Origin = 'camera', max = 4096): Promise<Asset> {
  try {
    const m = await sharp(b, { limitInputPixels: 9e7, failOn: 'error' }).metadata(); if (!['jpeg', 'png', 'webp', 'avif', 'heif', 'gif', 'tiff'].includes(m.format ?? '')) throw new Error('formato');
    let s = sharp(b, { limitInputPixels: 9e7, failOn: 'error' }).rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true }).toColourspace('srgb'); const png = !!m.hasAlpha; if (origin !== 'camera') s = s.withXmp(XMP(origin === 'ai' ? 'compositeWithTrainedAlgorithmicMedia' : 'compositeSynthetic'));
    const { data, info } = await (png ? s.png({ compressionLevel: 7 }) : s.jpeg({ quality: 95, chromaSubsampling: '4:4:4' })).toBuffer({ resolveWithObject: true }); return saveRaw(user, kind, png ? 'image/png' : 'image/jpeg', data, info.width, info.height);
  } catch (e) { if (e instanceof AppError) throw e; throw new AppError(415, 'No se pudo leer la imagen. Usa JPG, PNG o WebP.'); }
}
export const assetOf = (user: string, id: string) => need(one('SELECT * FROM assets WHERE id=? AND user_id=?', id, user)) as Asset & { kind: string };
export const pathOf = (id: string) => media(id);
export const readAsset = (id: string) => fs.readFile(media(id));
export async function thumbOf(id: string, w: number) { const p = thumb(id, w); if (!existsSync(p)) { const b = await sharp(media(id)).resize({ width: w, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer(); await fs.writeFile(p, b, { mode: 0o600 }); } return p; }
export const stream = (p: string, o?: { start: number; end: number }) => createReadStream(p, o);
export const sizeOf = (p: string) => statSync(p).size;
export function dropAssets(ids: (string | null | undefined)[]) { for (const id of new Set(ids)) if (id) { run('DELETE FROM assets WHERE id=?', id); rmSync(media(id), { force: true }); for (const w of [320, 800, 1600]) rmSync(thumb(id, w), { force: true }); } }
export const usage = (user: string) => (one('SELECT COALESCE(SUM(size),0) n FROM assets WHERE user_id=?', user)!.n as number);
/** Convierte una foto para descargarla en el formato elegido. */
export async function exportImage(id: string, format: 'jpeg' | 'png' | 'webp', quality: number, origin: Origin, keepMark: boolean) { let s = sharp(media(id)); if (origin !== 'camera' && keepMark) s = s.withXmp(XMP(origin === 'ai' ? 'compositeWithTrainedAlgorithmicMedia' : 'compositeSynthetic')); if (format === 'jpeg') s = s.flatten({ background: '#ffffff' }); return s.toFormat(format, { quality }).toBuffer(); }

/** ZIP sin compresión (las fotos ya lo están), escrito en streaming. */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), crc = (b: Buffer) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]!) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export async function* zip(files: AsyncIterable<{ name: string; data: Buffer }>): AsyncGenerator<Buffer> { const dir: Buffer[] = []; let off = 0, n = 0; for await (const f of files) { const nm = Buffer.from(f.name), c = crc(f.data), h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x800, 6); h.writeUInt16LE(0x5a21, 12); h.writeUInt32LE(c, 14); h.writeUInt32LE(f.data.length, 18); h.writeUInt32LE(f.data.length, 22); h.writeUInt16LE(nm.length, 26); yield h; yield nm; yield f.data; const d = Buffer.alloc(46); d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(0x800, 8); d.writeUInt16LE(0x5a21, 14); d.writeUInt32LE(c, 16); d.writeUInt32LE(f.data.length, 20); d.writeUInt32LE(f.data.length, 24); d.writeUInt16LE(nm.length, 28); d.writeUInt32LE(off, 42); dir.push(d, nm); off += 30 + nm.length + f.data.length; n++; } const D = Buffer.concat(dir), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(n, 8); e.writeUInt16LE(n, 10); e.writeUInt32LE(D.length, 12); e.writeUInt32LE(off, 16); yield D; yield e; }
export { createWriteStream, all };
