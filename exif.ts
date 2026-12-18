// Minimal pure-JS EXIF reader for JPEGs (no dependency). Educational/OSINT-awareness use:
// shows people what a photo quietly reveals (camera, timestamp, GPS) so they can strip it before sharing.
type Tags = Record<string, any>;
const TAGNAMES: Record<number, string> = { 0x010f: "Make", 0x0110: "Model", 0x0112: "Orientation", 0x0131: "Software", 0x0132: "ModifyDate", 0x9003: "DateTimeOriginal", 0x8825: "GPSIFD", 0x829a: "ExposureTime", 0x829d: "FNumber", 0x8827: "ISO", 0x920a: "FocalLength" };
const GPSNAMES: Record<number, string> = { 1: "GPSLatitudeRef", 2: "GPSLatitude", 3: "GPSLongitudeRef", 4: "GPSLongitude", 5: "GPSAltitudeRef", 6: "GPSAltitude", 7: "GPSTimeStamp", 29: "GPSDateStamp" };

function readIFD(v: DataView, start: number, tiff: number, le: boolean, names: Record<number, string>, out: Tags) {
  const n = v.getUint16(start, le);
  for (let i = 0; i < n; i++) {
    const o = start + 2 + i * 12, tag = v.getUint16(o, le), type = v.getUint16(o + 2, le), count = v.getUint32(o + 4, le);
    const sz = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1, total = sz * count;
    const vo = total <= 4 ? o + 8 : tiff + v.getUint32(o + 8, le);
    const name = names[tag]; if (!name) continue;
    try {
      if (type === 2) { let s = ""; for (let k = 0; k < count - 1; k++) s += String.fromCharCode(v.getUint8(vo + k)); out[name] = s.trim(); }
      else if (type === 5 || type === 10) { const vals: string[] = []; for (let k = 0; k < count; k++) { const num = v.getUint32(vo + k * 8, le), den = v.getUint32(vo + k * 8 + 4, le); vals.push(den ? (num / den).toString() : "0"); } out[name] = count === 1 ? vals[0] : vals; }
      else if (type === 3) out[name] = v.getUint16(vo, le);
      else if (type === 4) out[name] = v.getUint32(vo, le);
      else if (name === "GPSIFD") out[name] = v.getUint32(vo, le);
    } catch {}
  }
}

export function readExif(bytes: Uint8Array): Tags | null {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint16(0) !== 0xffd8) return null;
  let off = 2;
  while (off < v.byteLength - 4) {
    if (v.getUint8(off) !== 0xff) break;
    const marker = v.getUint8(off + 1), len = v.getUint16(off + 2);
    if (marker === 0xe1 && v.getUint32(off + 4) === 0x45786966) {
      const tiff = off + 10, le = v.getUint16(tiff) === 0x4949;
      const ifd0 = tiff + v.getUint32(tiff + 4, le);
      const out: Tags = {}; readIFD(v, ifd0, tiff, le, TAGNAMES, out);
      if (out.GPSIFD) { const gps: Tags = {}; readIFD(v, tiff + out.GPSIFD, tiff, le, GPSNAMES, gps); delete out.GPSIFD;
        if (gps.GPSLatitude && gps.GPSLongitude) {
          const dms = (a: string[]) => +a[0] + +a[1] / 60 + +a[2] / 3600;
          out.gpsLat = dms(gps.GPSLatitude) * (gps.GPSLatitudeRef === "S" ? -1 : 1);
          out.gpsLon = dms(gps.GPSLongitude) * (gps.GPSLongitudeRef === "W" ? -1 : 1);
        }
      }
      return out;
    }
    off += 2 + len;
  }
  return null;
}

export function exifSummary(bytes: Uint8Array): string {
  const t = readExif(bytes);
  if (!t || !Object.keys(t).length) return "No EXIF metadata found (already stripped, or not a JPEG with EXIF).";
  const lines: string[] = [];
  if (t.Make || t.Model) lines.push(`Camera/phone: ${[t.Make, t.Model].filter(Boolean).join(" ")}`);
  if (t.DateTimeOriginal) lines.push(`Taken: ${t.DateTimeOriginal}`);
  if (t.Software) lines.push(`Software: ${t.Software}`);
  if (t.gpsLat != null) lines.push(`GPS location: ${t.gpsLat.toFixed(6)}, ${t.gpsLon.toFixed(6)} (https://maps.google.com/?q=${t.gpsLat},${t.gpsLon})`);
  if (t.FNumber || t.ExposureTime || t.ISO || t.FocalLength) lines.push(`Shot: f/${t.FNumber ?? "?"} ${t.ExposureTime ?? ""}s ISO${t.ISO ?? "?"} ${t.FocalLength ?? "?"}mm`);
  return lines.length ? lines.join("\n") : "EXIF block found but no readable camera/location tags.";
}
