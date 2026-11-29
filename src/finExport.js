// Exportação do Financeiro: CSV, Excel (.xlsx de verdade, sem biblioteca) e PDF (impressão do navegador).
const crcTab = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTab[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const enc = new TextEncoder();
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

// zip sem compressão (suficiente para o Excel abrir)
function zip(files) {
  const parts = [], cen = []; let off = 0;
  const u16 = (n) => [n & 255, (n >> 8) & 255], u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
  for (const [nome, txt] of files) {
    const nb = enc.encode(nome), db = enc.encode(txt), crc = crc32(db);
    const head = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(db.length), ...u32(db.length), ...u16(nb.length), 0, 0]);
    parts.push(head, nb, db);
    cen.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0, ...u32(crc), ...u32(db.length), ...u32(db.length), ...u16(nb.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u32(off)]), nb);
    off += head.length + nb.length + db.length;
  }
  const cenLen = cen.reduce((s, x) => s + x.length, 0), n = files.length;
  const fim = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(n), ...u16(n), ...u32(cenLen), ...u32(off), 0, 0]);
  return new Blob([...parts, ...cen, fim], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
const col = (i) => { let s = ""; i++; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };

// tabela = { titulo, colunas: [{ n, tipo: "texto"|"moeda"|"data" }], linhas: [[...]] , total?: [...] }
export function xlsx(tabela) {
  const { colunas, linhas } = tabela;
  const cel = (v, c, r, head) => {
    const ref = col(c) + r;
    if (head) return `<c r="${ref}" s="1" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
    if (v === null || v === undefined || v === "") return "";
    if (colunas[c].tipo === "moeda" && typeof v === "number") return `<c r="${ref}" s="2"><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
  };
  const todas = [colunas.map(c => c.n), ...linhas, ...(tabela.total ? [tabela.total] : [])];
  const rows = todas.map((l, i) => `<row r="${i + 1}">${l.map((v, c) => cel(v, c, i + 1, i === 0)).join("")}</row>`).join("");
  const largura = colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.tipo === "texto" ? 34 : 16}" customWidth="1"/>`).join("");
  const nome = esc((tabela.titulo || "Planilha").replace(/[\\/?*[\]:]/g, " ").slice(0, 31));
  return zip([
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${nome}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${largura}</cols><sheetData>${rows}</sheetData></worksheet>`],
  ]);
}

const txtCsv = (v, c) => { if (v === null || v === undefined) return ""; if (typeof v === "number") return String(v).replace(".", ","); const s = String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function csv(tabela) {
  const linhas = [tabela.colunas.map(c => c.n), ...tabela.linhas, ...(tabela.total ? [tabela.total] : [])];
  return new Blob(["﻿" + linhas.map(l => l.map(txtCsv).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
}

export function baixar(blob, nome) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

const brl = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export function imprimir(tabela, subtitulo) {
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  const cel = (v, c) => `<td style="${tabela.colunas[c].tipo === "moeda" ? "text-align:right;white-space:nowrap" : ""}">${esc(typeof v === "number" && tabela.colunas[c].tipo === "moeda" ? brl(v) : v)}</td>`;
  f.contentDocument.open();
  f.contentDocument.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(tabela.titulo)}</title><style>
    body{font:12px/1.4 Arial,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0 0 2px}p{margin:0 0 12px;color:#555}
    table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;padding:5px 6px;text-align:left;vertical-align:top}th{background:#eef1f8;font-weight:700}
    tfoot td{font-weight:700;border-top:2px solid #999}@page{margin:14mm}</style></head><body>
    <h1>${esc(tabela.titulo)}</h1><p>${esc(subtitulo || "")} · emitido em ${new Date().toLocaleDateString("pt-BR")}</p>
    <table><thead><tr>${tabela.colunas.map((c, i) => `<th style="${c.tipo === "moeda" ? "text-align:right" : ""}">${esc(c.n)}</th>`).join("")}</tr></thead>
    <tbody>${tabela.linhas.map(l => `<tr>${l.map(cel).join("")}</tr>`).join("")}</tbody>
    ${tabela.total ? `<tfoot><tr>${tabela.total.map(cel).join("")}</tr></tfoot>` : ""}</table></body></html>`);
  f.contentDocument.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60000); } }, 250);
}
