import { useEffect, useState, useMemo } from "react";
import { Search } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { fmtData, hoje } from "./rhLib.jsx";
import { verValores, moeda } from "./permissoes.js";

const css = `
.rs-filtro{display:flex;gap:8px;flex-wrap:wrap;align-items:end;margin-bottom:10px}
.rs-filtro label{display:grid;gap:3px;font-size:12px;color:#6b7385}
.rs-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
.rs-chips button{border:1px solid #d5d9e2;background:#fff;border-radius:99px;padding:5px 12px;font-size:13px;cursor:pointer}
.rs-tot{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.rs-tot div{border-radius:12px;padding:10px 14px;background:#dbeafe}.rs-tot small{display:block;color:#475569;font-size:12px}.rs-tot b{font-size:22px}
.rs-tab{width:100%;border-collapse:collapse;background:#fff;border:1px solid #eceef3;border-radius:12px;overflow:hidden}
.rs-tab th,.rs-tab td{padding:8px 10px;border-bottom:1px solid #f0f1f5;text-align:left;font-size:14px}.rs-tab th{background:#f8f9fc;font-size:12px;color:#6b7385}
.rs-tab .n{text-align:right;white-space:nowrap}
.rs-ck{display:flex;gap:6px;align-items:center;font-size:13px}
`;
const num = (n) => Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const iso = (d) => d.toISOString().slice(0, 10);
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function periodos() {
  const h = new Date(); const y = h.getFullYear(), m = h.getMonth();
  return [
    ["Este mês", iso(new Date(y, m, 1)), hoje()],
    ["Mês passado", iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))],
    ["Últimos 30 dias", iso(new Date(Date.now() - 29 * 864e5)), hoje()],
    ["Este ano", `${y}-01-01`, hoje()],
    ["Tudo", "", ""],
  ];
}

function Filtros({ de, ate, setDe, setAte, busca, setBusca, children, ph }) {
  return <>
    <div className="rs-chips">{periodos().map(([n, a, b]) => <button key={n} onClick={() => { setDe(a); setAte(b); }}>{n}</button>)}</div>
    <div className="rs-filtro">
      <label>De<input type="date" value={de} onChange={e => setDe(e.target.value)} /></label>
      <label>Até<input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label>
      <label style={{ flex: "1 1 200px" }}>Pesquisar<span style={{ position: "relative", display: "block" }}><Search size={14} style={{ position: "absolute", left: 8, top: 10, color: "#6b7385" }} /><input style={{ width: "100%", boxSizing: "border-box", paddingLeft: 28 }} placeholder={ph} value={busca} onChange={e => setBusca(e.target.value)} /></span></label>
      {children}
    </div>
  </>;
}

// ---------- Requisições: quanto material foi retirado ----------
export function ResumoRequisicoes() {
  const [reqs, setReqs] = useState([]); const [itens, setItens] = useState([]); const [erro, setErro] = useState("");
  const p0 = periodos()[0];
  const [de, setDe] = useState(p0[1]); const [ate, setAte] = useState(p0[2]); const [busca, setBusca] = useState(""); const [forn, setForn] = useState("todos");
  useEffect(() => { (async () => {
    const [a, b] = await Promise.all([supabase.from("requisicoes").select("id,numero,data,fornecedor,devolucao").limit(5000), supabase.from("requisicao_itens").select("requisicao_id,descricao,quantidade,unidade,total").limit(20000)]);
    const e = a.error || b.error; if (e) return setErro(e.message);
    setReqs(a.data); setItens(b.data);
  })(); }, []);
  const nomeF = (r) => (r.fornecedor && r.fornecedor.trim()) || "Cel Móveis";
  const fornecedores = useMemo(() => [...new Set(reqs.map(nomeF))].sort((x, y) => x === "Cel Móveis" ? -1 : y === "Cel Móveis" ? 1 : x.localeCompare(y, "pt-BR")), [reqs]);
  const { linhas, totais, nReq } = useMemo(() => {
    const rm = new Map(reqs.filter(r => !r.devolucao && (!de || r.data >= de) && (!ate || r.data <= ate) && (forn === "todos" || nomeF(r) === forn)).map(r => [r.id, r]));
    const q = norm(busca).trim().split(/\s+/).filter(Boolean);
    const g = new Map(); const un = new Map(); const usadas = new Set();
    itens.forEach(i => {
      const r = rm.get(i.requisicao_id); if (!r) return;
      const d = norm(i.descricao); if (q.some(t => !d.includes(t))) return;
      const u = (i.unidade || "").trim() || "un"; const k = d.trim() + "|" + u;
      const x = g.get(k) || { desc: String(i.descricao).trim().toUpperCase(), un: u, qtd: 0, val: 0, reqs: new Set() };
      x.qtd += Number(i.quantidade || 0); x.val += Number(i.total || 0); x.reqs.add(r.id); g.set(k, x);
      const t = un.get(u) || { qtd: 0, val: 0 }; t.qtd += Number(i.quantidade || 0); t.val += Number(i.total || 0); un.set(u, t); usadas.add(r.id);
    });
    return { linhas: [...g.values()].sort((a, b) => b.val - a.val || a.desc.localeCompare(b.desc)), totais: [...un.entries()], nReq: usadas.size };
  }, [reqs, itens, de, ate, busca, forn]);
  const vv = verValores();
  return <div><style>{css}</style>
    {erro && <div className="err">{erro}</div>}
    <Filtros {...{ de, ate, setDe, setAte, busca, setBusca }} ph="Ex.: tecido, grampo, espuma, caixa">
      <label>Fornecedor<select value={forn} onChange={e => setForn(e.target.value)}><option value="todos">Todos</option>{fornecedores.map(f => <option key={f}>{f}</option>)}</select></label>
    </Filtros>
    <div className="rs-tot">
      {totais.map(([u, t]) => <div key={u}><small>Total em {u}</small><b>{num(t.qtd)} {u}</b></div>)}
      {vv && totais.length > 0 && <div style={{ background: "#fef3c7" }}><small>Valor</small><b>{moeda(totais.reduce((a, [, t]) => a + t.val, 0))}</b></div>}
      <div style={{ background: "#f1f4fb" }}><small>Requisições</small><b>{nReq}</b></div>
    </div>
    {linhas.length === 0 ? <div className="card" style={{ padding: 16 }}>Nada encontrado nesse período.</div> :
      <div style={{ overflowX: "auto" }}><table className="rs-tab"><thead><tr><th>Material</th><th className="n">Quantidade</th><th className="n">Requisições</th>{vv && <th className="n">Valor</th>}</tr></thead>
        <tbody>{linhas.map(l => <tr key={l.desc + l.un}><td>{l.desc}</td><td className="n"><b>{num(l.qtd)}</b> {l.un}</td><td className="n">{l.reqs.size}</td>{vv && <td className="n">{moeda(l.val)}</td>}</tr>)}</tbody></table></div>}
    <p style={{ color: "#6b7385", fontSize: 13 }}>Dica: pesquise "tecido" para ver quantos metros foram retirados, ou "grampo" para ver as caixas. Itens com a mesma descrição e unidade são somados.</p>
  </div>;
}

// ---------- Entregas: quantas caixas de cada produto ----------
export function ResumoEntregas() {
  const [ents, setEnts] = useState([]); const [itens, setItens] = useState([]); const [erro, setErro] = useState("");
  const p0 = periodos()[0];
  const [de, setDe] = useState(p0[1]); const [ate, setAte] = useState(p0[2]); const [busca, setBusca] = useState(""); const [porTecido, setPorTecido] = useState(false);
  useEffect(() => { (async () => {
    const [a, b] = await Promise.all([supabase.from("entregas").select("id,numero,data,status").neq("status", "cancelada").limit(5000), supabase.from("entrega_itens").select("entrega_id,produto,tecido,caixas,cadeiras,valor_unit").limit(20000)]);
    const e = a.error || b.error; if (e) return setErro(e.message);
    setEnts(a.data); setItens(b.data);
  })(); }, []);
  const { linhas, totCx, totCad, totVal, nEnt } = useMemo(() => {
    const em = new Map(ents.filter(e => (!de || e.data >= de) && (!ate || e.data <= ate)).map(e => [e.id, e]));
    const q = norm(busca).trim().split(/\s+/).filter(Boolean);
    const g = new Map(); const usadas = new Set(); let cx = 0, cad = 0, val = 0;
    itens.forEach(i => {
      const e = em.get(i.entrega_id); if (!e) return;
      const txt = norm(i.produto + " " + (i.tecido || "")); if (q.some(t => !txt.includes(t))) return;
      const k = porTecido ? i.produto + "|" + (i.tecido || "") : i.produto;
      const x = g.get(k) || { produto: i.produto, tecido: porTecido ? (i.tecido || "—") : null, cx: 0, cad: 0, val: 0, ents: new Set() };
      x.cx += i.caixas; x.cad += i.cadeiras || 0; x.val += i.caixas * Number(i.valor_unit || 0); x.ents.add(e.id); g.set(k, x);
      cx += i.caixas; cad += i.cadeiras || 0; val += i.caixas * Number(i.valor_unit || 0); usadas.add(e.id);
    });
    return { linhas: [...g.values()].sort((a, b) => b.cx - a.cx), totCx: cx, totCad: cad, totVal: val, nEnt: usadas.size };
  }, [ents, itens, de, ate, busca, porTecido]);
  const vv = verValores();
  return <div><style>{css}</style>
    {erro && <div className="err">{erro}</div>}
    <Filtros {...{ de, ate, setDe, setAte, busca, setBusca }} ph="Ex.: napole, assento, tecido 84">
      <label className="rs-ck" style={{ alignSelf: "end", paddingBottom: 8 }}><input type="checkbox" checked={porTecido} onChange={e => setPorTecido(e.target.checked)} /> Separar por tecido</label>
    </Filtros>
    <div className="rs-tot">
      <div><small>Caixas entregues</small><b>{num(totCx)}</b></div>
      {totCad > 0 && <div style={{ background: "#f1f4fb" }}><small>Cadeiras</small><b>{num(totCad)}</b></div>}
      {vv && <div style={{ background: "#fef3c7" }}><small>Valor</small><b>{moeda(totVal)}</b></div>}
      <div style={{ background: "#f1f4fb" }}><small>Entregas</small><b>{nEnt}</b></div>
    </div>
    {linhas.length === 0 ? <div className="card" style={{ padding: 16 }}>Nada encontrado nesse período.</div> :
      <div style={{ overflowX: "auto" }}><table className="rs-tab"><thead><tr><th>Produto</th>{porTecido && <th>Tecido</th>}<th className="n">Caixas</th><th className="n">Entregas</th>{vv && <th className="n">Valor</th>}</tr></thead>
        <tbody>{linhas.map(l => <tr key={l.produto + (l.tecido || "")}><td>{l.produto}</td>{porTecido && <td>{l.tecido}</td>}<td className="n"><b>{num(l.cx)}</b></td><td className="n">{l.ents.size}</td>{vv && <td className="n">{moeda(l.val)}</td>}</tr>)}</tbody></table></div>}
  </div>;
}
