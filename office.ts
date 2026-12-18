// Reads .docx, .xlsx and .pptx in the browser (zip files of XML). Nothing is uploaded anywhere.
import { unzipSync, strFromU8 } from "fflate";
const dec = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const col = (r: string) => { let n = 0; for (const ch of r.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const csv = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const num = (a: string, b: string) => parseInt(a.replace(/\D/g, "")) - parseInt(b.replace(/\D/g, ""));
export async function officeText(f: File): Promise<string> {
  const ext = (f.name.split(".").pop() || "").toLowerCase();
  if (!["docx", "xlsx", "pptx"].includes(ext)) throw new Error("Only .docx, .xlsx and .pptx can be read (save older .doc/.xls files in the new format)");
  const z = unzipSync(new Uint8Array(await f.arrayBuffer())), get = (n: string) => (z[n] ? strFromU8(z[n]) : "");
  let out = "";
  if (ext === "docx") {
    out = dec(get("word/document.xml").replace(/<w:tab\/>/g, "\t").replace(/<\/w:tc>/g, " | ").replace(/<\/w:p>|<w:br[^>]*\/>/g, "\n").replace(/<[^>]+>/g, ""));
  } else if (ext === "pptx") {
    Object.keys(z).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(num).forEach((n, i) => {
      out += `--- Slide ${i + 1} ---\n` + dec(get(n).replace(/<\/a:p>/g, "\n").replace(/<[^>]+>/g, "")).trim() + "\n\n";
    });
  } else {
    const shared = [...get("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
    const names = [...get("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => dec(m[1]));
    Object.keys(z).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(num).forEach((n, i) => {
      out += `--- Sheet: ${names[i] || i + 1} ---\n`;
      for (const row of get(n).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells: string[] = [];
        for (const c of row[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const r = /r="([A-Z]+\d+)"/.exec(c[1])?.[1], t = /t="(\w+)"/.exec(c[1])?.[1], body = c[2] || "";
          if (!r) continue;
          const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? "";
          cells[col(r)] = t === "s" ? shared[+v] ?? "" : t === "inlineStr" ? dec([...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")) : dec(v);
        }
        out += Array.from(cells, (x) => csv(x ?? "")).join(",") + "\n";
      }
      out += "\n";
    });
    out += "(Dates appear as Excel serial numbers; formulas show their last saved result.)\n";
  }
  out = out.trim();
  if (!out) throw new Error("No readable text found in this file");
  return out.length > 60000 ? out.slice(0, 60000) + "\n...[truncated at 60,000 characters]" : out;
}
