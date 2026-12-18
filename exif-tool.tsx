"use client";
import { useState } from "react";
import { readExif, exifSummary } from "@/lib/exif";
// Photo metadata inspector: shows what a JPEG reveals (camera, timestamp, GPS) and can strip it before you share the photo.
export default function ExifTool() {
  const [open, setOpen] = useState(false), [name, setName] = useState(""), [summary, setSummary] = useState(""), [gps, setGps] = useState<{ lat: number; lon: number } | null>(null), [clean, setClean] = useState<{ url: string; name: string } | null>(null);
  const btn = { padding: "4px 8px", borderRadius: 8, background: "#111827", color: "#e5e7eb", fontSize: 12 } as const;
  async function pick(f: File) {
    setName(f.name); setClean(null); setGps(null);
    const bytes = new Uint8Array(await f.arrayBuffer());
    setSummary(exifSummary(bytes));
    const t = readExif(bytes); if (t?.gpsLat != null) setGps({ lat: t.gpsLat, lon: t.gpsLon });
    // Strip metadata: redraw through canvas (canvas never copies EXIF) -> clean JPEG.
    try {
      const bmp = await createImageBitmap(new Blob([bytes]));
      const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
      c.getContext("2d")!.drawImage(bmp, 0, 0);
      const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), "image/jpeg", 0.95));
      setClean({ url: URL.createObjectURL(blob), name: f.name.replace(/\.\w+$/, "") + "-cleaned.jpg" });
    } catch {}
  }
  return (
    <>
      <button style={{ ...btn, position: "fixed", left: 8, bottom: 236, zIndex: 50, fontSize: 14, opacity: 0.85 }} title="Photo metadata inspector" aria-label="Photo metadata inspector" onClick={() => setOpen((o) => !o)}>🔍</button>
      {open && (
        <div className="glass" style={{ position: "fixed", left: 8, bottom: 276, width: "min(360px,calc(100% - 16px))", zIndex: 50, padding: 10, borderRadius: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><b style={{ fontSize: 13 }}>Photo metadata inspector</b><button style={btn} aria-label="Close" onClick={() => setOpen(false)}>×</button></div>
          <div style={{ fontSize: 11, opacity: 0.7 }}>See what a photo quietly reveals, and download a cleaned copy with it removed. Runs only in your browser; nothing is uploaded.</div>
          <input type="file" accept="image/jpeg" onChange={(e) => { const f = e.target.files?.[0]; if (f) pick(f); }} />
          {name && <div style={{ fontSize: 12, whiteSpace: "pre-wrap" }}>{summary}</div>}
          {gps && <a style={btn} href={`https://maps.google.com/?q=${gps.lat},${gps.lon}`} target="_blank" rel="noopener noreferrer">Open location in Maps</a>}
          {clean && <a style={btn} href={clean.url} download={clean.name}>Download metadata-free copy</a>}
        </div>
      )}
    </>
  );
}
