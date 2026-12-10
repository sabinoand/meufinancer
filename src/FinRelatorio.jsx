import { useMemo, useState } from "react";
import { Printer, FileSpreadsheet, Download } from "lucide-react";
import { mv, FORMAS, somar } from "./finPriv.js";
import { Kpi, fmtData, hoje } from "./rhLib.jsx";
import { xlsx, csv, baixar } from "./finExport.js";

const brl = (v) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const iso = (d) => d.toISOString().slice(0, 10);
const pct = (v, t) => t > 0 ? (v / t * 100).toFixed(1).replace(".", ",") + "%" : "—";

function periodos() {
  const h = new Date(), y = h.getFullYear(), m = h.getMonth();
  return [["Este mês", iso(new Date(y, m, 1)), hoje()], ["Mês passado", iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))], ["Últimos 30 dias", iso(new Date(Date.now() - 29 * 864e5)), hoje()], ["Este ano", `${y}-01-01`, hoje()]];
}

// agrupa uma lista de movimentos por grupo › categoria
function porGrupo(lista) {
  const gs = new Map();
  for (const x of lista) {
    const g = gs.get(x.grupo) || { nome: x.grupo, total: 0, n: 0, cats: new Map() }; gs.set(x.grupo, g);
    const c = g.cats.get(x.cat) || { nome: x.cat, total: 0, n: 0 }; g.cats.set(x.cat, c);
    g.total += x.valor; g.n++; c.total += x.valor; c.n++;
  }
  return [...gs.values()].map(g => ({ ...g, cats: [...g.cats.values()].sort((a, b) => b.total - a.total) })).sort((a, b) => (a.nome === "Sem categoria") - (b.nome === "Sem categoria") || b.total - a.total);
}

export default function Relatorio({ fin }) {
  const p0 = periodos()[0];
  const [de, setDe] = useState(p0[1]); const [ate, setAte] = useState(p0[2]); const [conta, setConta] = useState("");
  const [lim, setLim] = useState(200);

  const dados = useMemo(() => {
    const tit = new Map(fin.titulos.map(t => [t.id, t]));
    const L = fin.movimentos.filter(m => !m.transferencia_id && (!de || m.data >= de) && (!ate || m.data <= ate) && (!conta || m.conta_id === conta)).map(m => {
      const t = m.titulo_id ? tit.get(m.titulo_id) : null;
      const cid = m.categoria_id || t?.categoria_id; const c = cid && fin.categorias.find(x => x.id === cid); const g = c && fin.grupos.find(x => x.id === c.grupo_id);
      return { id: m.id, data: m.data, desc: m.descricao, pessoa: t?.pessoa || "", cat: c ? c.nome : "Sem categoria", grupo: g ? g.nome : c ? "Sem grupo" : "Sem categoria", conta: fin.contas.find(a => a.id === m.conta_id)?.nome || "—", forma: m.forma ? FORMAS[m.forma] : "", entrada: m.tipo === "entrada", valor: Number(m.valor) };
    }).sort((a, b) => a.data.localeCompare(b.data) || a.desc.localeCompare(b.desc));
    const ent = L.filter(x => x.entrada), sai = L.filter(x => !x.entrada);
    const porConta = fin.contas.map(c => { const ms = L.filter(x => x.conta === c.nome); return { nome: c.nome, e: somar(ms.filter(x => x.entrada), "valor"), s: somar(ms.filter(x => !x.entrada), "valor"), n: ms.length }; }).filter(c => c.n);
    return { L, ent, sai, te: somar(ent, "valor"), ts: somar(sai, "valor"), gSai: porGrupo(sai), gEnt: porGrupo(ent), porConta };
  }, [fin, de, ate, conta]);

  const resultado = dados.te - dados.ts;
  const nomeConta = conta ? fin.contas.find(c => c.id === conta)?.nome : "";
  const periodo = `${de ? fmtData(de) : "início"} a ${ate ? fmtData(ate) : "hoje"}${nomeConta ? ` · conta ${nomeConta}` : ""}`;

  const tabela = () => ({ titulo: "Entradas e saídas do período", colunas: [{ n: "Data", tipo: "texto" }, { n: "Descrição", tipo: "texto" }, { n: "Fornecedor/cliente", tipo: "texto" }, { n: "Grupo", tipo: "texto" }, { n: "Categoria", tipo: "texto" }, { n: "Conta", tipo: "texto" }, { n: "Forma", tipo: "texto" }, { n: "Entrada", tipo: "moeda" }, { n: "Saída", tipo: "moeda" }],
    linhas: dados.L.map(x => [fmtData(x.data), x.desc, x.pessoa, x.grupo, x.cat, x.conta, x.forma, x.entrada ? x.valor : "", x.entrada ? "" : x.valor]), total: ["Total", "", "", "", "", "", "", dados.te, dados.ts] });
  const arq = (e) => `relatorio-financeiro-${de || "inicio"}-a-${ate || "hoje"}.${e}`;

  function imprimir() {
    const blocoGrupos = (gs, total, tit) => gs.length ? `<h2>${tit}</h2><table><thead><tr><th>Grupo / categoria</th><th class="n">Lançamentos</th><th class="n">Valor</th><th class="n">%</th></tr></thead><tbody>${gs.map(g => `<tr class="g"><td>${esc(g.nome)}</td><td class="n">${g.n}</td><td class="n">${brl(g.total)}</td><td class="n">${pct(g.total, total)}</td></tr>${g.cats.map(c => `<tr><td style="padding-left:18px">${esc(c.nome)}</td><td class="n">${c.n}</td><td class="n">${brl(c.total)}</td><td class="n">${pct(c.total, total)}</td></tr>`).join("")}`).join("")}<tr class="t"><td>Total</td><td></td><td class="n">${brl(total)}</td><td></td></tr></tbody></table>` : "";
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório financeiro</title><style>
      body{font:11px/1.4 Arial,sans-serif;color:#111;margin:0}h1{font-size:18px;margin:0}h2{font-size:13px;margin:16px 0 4px;border-bottom:2px solid #111;padding-bottom:2px}p{margin:2px 0 8px;color:#444}
      table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #ccc;padding:3px 5px;text-align:left;vertical-align:top}th{background:#eef1f8}.n{text-align:right;white-space:nowrap}tr{break-inside:avoid}
      tr.g td{font-weight:700;background:#f6f7fb}tr.t td{font-weight:700;border-top:2px solid #111}.res{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:8px 0}.res div{border:1px solid #999;padding:6px 10px}.res b{display:block;font-size:16px}
      .ent{color:#166534}.sai{color:#b91c1c}@page{size:A4;margin:12mm}</style></head><body>
      <h1>Relatório financeiro — entradas e saídas</h1><p>Período: ${esc(periodo)} · emitido em ${new Date().toLocaleDateString("pt-BR")}</p>
      <div class="res"><div>Entrou<b class="ent">${brl(dados.te)}</b></div><div>Saiu<b class="sai">${brl(dados.ts)}</b></div><div>Resultado do período<b class="${resultado >= 0 ? "ent" : "sai"}">${brl(resultado)}</b></div></div>
      ${blocoGrupos(dados.gSai, dados.ts, "Para onde foi o dinheiro — saídas por grupo")}${blocoGrupos(dados.gEnt, dados.te, "De onde veio — entradas por grupo")}
      ${dados.porConta.length > 1 ? `<h2>Por conta</h2><table><thead><tr><th>Conta</th><th class="n">Entrou</th><th class="n">Saiu</th><th class="n">Resultado</th></tr></thead><tbody>${dados.porConta.map(c => `<tr><td>${esc(c.nome)}</td><td class="n">${brl(c.e)}</td><td class="n">${brl(c.s)}</td><td class="n">${brl(c.e - c.s)}</td></tr>`).join("")}</tbody></table>` : ""}
      <h2>Tudo que entrou e saiu (${dados.L.length} lançamentos)</h2>
      <table><thead><tr><th>Data</th><th>Descrição</th><th>Fornecedor/cliente</th><th>Grupo › categoria</th><th>Conta</th><th class="n">Entrada</th><th class="n">Saída</th></tr></thead><tbody>${dados.L.map(x => `<tr><td>${fmtData(x.data)}</td><td>${esc(x.desc)}</td><td>${esc(x.pessoa)}</td><td>${esc(x.grupo)} › ${esc(x.cat)}</td><td>${esc(x.conta)}${x.forma ? " · " + esc(x.forma) : ""}</td><td class="n ent">${x.entrada ? brl(x.valor) : ""}</td><td class="n sai">${x.entrada ? "" : brl(x.valor)}</td></tr>`).join("")}
      <tr class="t"><td colspan="5">Total</td><td class="n">${brl(dados.te)}</td><td class="n">${brl(dados.ts)}</td></tr></tbody></table></body></html>`;
    const f = document.createElement("iframe"); f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"; document.body.appendChild(f);
    f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
    setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => f.remove(), 60000); } }, 300);
  }

  const Grupos = ({ gs, total, cor }) => !gs.length ? <p className="muted">Nada no período.</p> : (
    <div style={{ display: "grid", gap: 6 }}>{gs.map(g => (
      <details key={g.nome} style={{ border: "1px solid #eceef3", borderRadius: 10, padding: "8px 12px" }}>
        <summary style={{ cursor: "pointer", display: "grid", gridTemplateColumns: "1fr auto auto", gap: 10 }}><b>{g.nome}</b><span style={{ color: "#6b7385" }}>{pct(g.total, total)}</span><b style={{ color: cor }}>{mv(g.total)}</b></summary>
        <div style={{ height: 6, background: "#eef1f8", borderRadius: 4, margin: "8px 0" }}><div style={{ height: 6, width: `${total > 0 ? g.total / total * 100 : 0}%`, background: cor, borderRadius: 4 }} /></div>
        {g.cats.map(c => <div key={c.nome} style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 10, fontSize: 14, padding: "2px 0 2px 12px" }}><span>{c.nome} <span className="muted">({c.n})</span></span><span style={{ color: "#6b7385" }}>{pct(c.total, total)}</span><span>{mv(c.total)}</span></div>)}
      </details>))}</div>);

  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>Tudo o que realmente entrou e saiu das contas no período (contas pagas e recebidas e lançamentos avulsos). Transferências entre suas contas não entram.</p>
      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 8 }}>{periodos().map(([n, a, b]) => <button key={n} className="btn sm" onClick={() => { setDe(a); setAte(b); setLim(200); }}>{n}</button>)}<button className="btn sm" onClick={() => { setDe(""); setAte(""); }}>Tudo</button></div>
      <div className="g2">
        <label>De<input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
        <label>Até<input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
        <label>Conta<select value={conta} onChange={e => setConta(e.target.value)}><option value="">Todas as contas</option>{fin.contas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      </div>
      <div className="kpis" style={{ margin: "10px 0" }}>
        <Kpi t="Entrou" v={mv(dados.te)} s={`${dados.ent.length} lançamentos`} c="verd" />
        <Kpi t="Saiu" v={mv(dados.ts)} s={`${dados.sai.length} lançamentos`} c="verm" />
        <Kpi t="Resultado do período" v={mv(resultado)} s={resultado >= 0 ? "sobrou" : "faltou"} c={resultado >= 0 ? "verd" : "verm"} />
      </div>
      <div className="row" style={{ flexWrap: "wrap", marginBottom: 12 }}>
        <button className="btn primary" disabled={!dados.L.length} onClick={imprimir}><Printer size={14} /> Imprimir / PDF</button>
        <button className="btn" disabled={!dados.L.length} onClick={() => baixar(xlsx(tabela()), arq("xlsx"))}><FileSpreadsheet size={14} /> Excel</button>
        <button className="btn" disabled={!dados.L.length} onClick={() => baixar(csv(tabela()), arq("csv"))}><Download size={14} /> CSV</button>
      </div>

      <h3 style={{ margin: "14px 0 6px" }}>Para onde foi o dinheiro — saídas por grupo</h3>
      <Grupos gs={dados.gSai} total={dados.ts} cor="#b91c1c" />
      <h3 style={{ margin: "16px 0 6px" }}>De onde veio — entradas por grupo</h3>
      <Grupos gs={dados.gEnt} total={dados.te} cor="#166534" />

      {dados.porConta.length > 1 && <>
        <h3 style={{ margin: "16px 0 6px" }}>Por conta</h3>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}><thead><tr style={{ textAlign: "left", color: "#6b7385", fontSize: 12 }}><th>Conta</th><th style={{ textAlign: "right" }}>Entrou</th><th style={{ textAlign: "right" }}>Saiu</th><th style={{ textAlign: "right" }}>Resultado</th></tr></thead>
          <tbody>{dados.porConta.map(c => <tr key={c.nome} style={{ borderTop: "1px solid #eceef3" }}><td>{c.nome}</td><td style={{ textAlign: "right" }}>{mv(c.e)}</td><td style={{ textAlign: "right" }}>{mv(c.s)}</td><td style={{ textAlign: "right" }}><b>{mv(c.e - c.s)}</b></td></tr>)}</tbody></table></div></>}

      <h3 style={{ margin: "16px 0 6px" }}>Tudo que entrou e saiu</h3>
      {!dados.L.length ? <p className="muted">Nenhum lançamento no período.</p> : <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}><thead><tr style={{ textAlign: "left", color: "#6b7385", fontSize: 12 }}><th>Data</th><th>Descrição</th><th>Grupo › categoria</th><th>Conta</th><th style={{ textAlign: "right" }}>Entrada</th><th style={{ textAlign: "right" }}>Saída</th></tr></thead>
          <tbody>{dados.L.slice(0, lim).map(x => <tr key={x.id} style={{ borderTop: "1px solid #eceef3" }}><td style={{ whiteSpace: "nowrap" }}>{fmtData(x.data)}</td><td>{x.desc}{x.pessoa && <div className="muted" style={{ fontSize: 12 }}>{x.pessoa}</div>}</td><td>{x.grupo} › {x.cat}</td><td>{x.conta}{x.forma && <div className="muted" style={{ fontSize: 12 }}>{x.forma}</div>}</td><td style={{ textAlign: "right", color: "#166534" }}>{x.entrada ? mv(x.valor) : ""}</td><td style={{ textAlign: "right", color: "#b91c1c" }}>{x.entrada ? "" : mv(x.valor)}</td></tr>)}</tbody></table>
        {dados.L.length > lim && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setLim(lim + 300)}>Mostrar mais ({dados.L.length - lim} restantes)</button>}
      </div>}
    </div>
  );
}
