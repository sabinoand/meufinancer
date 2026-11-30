import { useMemo, useState } from "react";
import { ChevronRight, ChevronDown, Download, FileSpreadsheet, Printer } from "lucide-react";
import { Kpi, fmtData, hoje, diasEntre, addDias } from "./rhLib.jsx";
import { mv, somar, plural } from "./finPriv.js";
import { xlsx, csv, baixar, imprimir } from "./finExport.js";

// Tudo o que ainda vai entrar ou sair, dia a dia. Contas vencidas contam no dia de hoje.
// Cheque em aberto também entra (na data "bom para"), a não ser que já esteja ligado a uma conta a pagar/receber, que já é contada.
export function eventosFluxo(fin, h, fim) {
  const ev = [];
  for (const x of fin.titulos) {
    if (x.status !== "aberto" || !x.vencimento) continue;
    const d = x.vencimento < h ? h : x.vencimento; if (d > fim) continue;
    ev.push({ d, tipo: x.tipo, valor: Number(x.valor), desc: x.descricao, atrasada: x.vencimento < h });
  }
  for (const c of fin.cheques || []) {
    if (c.titulo_id || !["carteira", "depositado", "emitido"].includes(c.status)) continue;
    const base = c.bom_para || h, d = base < h ? h : base; if (d > fim) continue;
    ev.push({ d, tipo: c.tipo === "recebido" ? "receber" : "pagar", valor: Number(c.valor), desc: `Cheque ${c.numero || ""} ${c.pessoa || ""}`.trim(), cheque: true, atrasada: base < h });
  }
  return ev;
}
export const saldoTotal = (fin) => fin.contas.filter(c => c.ativa || Math.abs(fin.saldo.get(c.id) || 0) > 0.004).reduce((s, c) => s + (fin.saldo.get(c.id) || 0), 0);
export function serieFluxo(fin, h, dias) {
  const ev = eventosFluxo(fin, h, addDias(h, dias)), por = new Map();
  for (const e of ev) { const o = por.get(e.d) || { receber: 0, pagar: 0, itens: [] }; o[e.tipo] += e.valor; o.itens.push(e); por.set(e.d, o); }
  let s = saldoTotal(fin); const serie = [];
  for (let i = 0; i <= dias; i++) { const d = addDias(h, i), o = por.get(d); if (o) s += o.receber - o.pagar; serie.push({ d, s, e: o }); }
  return serie;
}
const compacto = (v) => { const a = Math.abs(v), s = v < 0 ? "-" : ""; return a >= 1e6 ? `${s}${(a / 1e6).toFixed(2).replace(".", ",")}M` : a >= 1e3 ? `${s}${(a / 1e3).toFixed(1).replace(".", ",")}K` : `${s}${Math.round(a)}`; };

// barras do saldo acumulado: verde quando positivo, vermelho quando negativo
export function Barras({ serie, titulo, altura = 210 }) {
  const W = 720, H = altura, P = { l: 6, r: 6, t: 16, b: 24 }, n = serie.length;
  const mx = Math.max(...serie.map(p => p.s), 0), mn = Math.min(...serie.map(p => p.s), 0), span = (mx - mn) || 1;
  const Y = (v) => P.t + (1 - (v - mn) / span) * (H - P.t - P.b), bw = (W - P.l - P.r) / n, z = Y(0);
  const marcas = [0, Math.floor(n / 2), n - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={titulo} style={{ width: "100%", height: "auto", background: "#fff", border: "1px solid #e3e8f3", borderRadius: 12 }}>
      {serie.map((p, i) => { const y = Y(p.s), ytop = Math.min(y, z), alt = Math.max(Math.abs(y - z), 1); return <rect key={p.d} x={P.l + i * bw + bw * 0.12} y={ytop} width={Math.max(bw * 0.76, 1)} height={alt} rx="1.5" fill={p.s < 0 ? "#dc2626" : "#0d9488"}><title>{`${fmtData(p.d)}: ${mv(p.s)}`}</title></rect>; })}
      <line x1={P.l} x2={W - P.r} y1={z} y2={z} stroke="#94a3b8" strokeWidth=".8" />
      {marcas.map((i, k) => <text key={i} x={P.l + i * bw + bw / 2} y={H - 7} fontSize="11" fill="#64748b" textAnchor={k === 0 ? "start" : k === 2 ? "end" : "middle"}>{i === 0 ? "hoje" : fmtData(serie[i].d).slice(0, 5)}</text>)}
      <text x={W - P.r} y="12" fontSize="11" fill="#475569" textAnchor="end">{`R$ ${compacto(serie[n - 1].s)} no fim`}</text>
    </svg>
  );
}

// ---------- Indicadores ----------
export function Indicadores({ fin, irPara }) {
  const h = hoje();
  const d = useMemo(() => {
    const ab = (t) => fin.titulos.filter(x => x.tipo === t && x.status === "aberto");
    const rec = ab("receber"), pag = ab("pagar"), venc = (l) => l.filter(x => x.vencimento && x.vencimento < h), em30 = (l) => l.filter(x => x.vencimento && x.vencimento >= h && diasEntre(h, x.vencimento) <= 30);
    const cheques = (fin.cheques || []).filter(c => ["carteira", "depositado", "emitido"].includes(c.status));
    const serie = serieFluxo(fin, h, 30);
    return { rec, pag, vr: venc(rec), vp: venc(pag), r30: em30(rec), p30: em30(pag), totR: somar(rec), totP: somar(pag), serie, saldo: saldoTotal(fin),
      chCart: somar(cheques.filter(c => c.tipo === "recebido")), chEmit: somar(cheques.filter(c => c.tipo === "emitido")) };
  }, [fin, h]);
  const inad = d.totR > 0 ? somar(d.vr) / d.totR * 100 : 0, cob = d.totP > 0 ? d.totR / d.totP * 100 : null, tot = d.totR + d.totP;
  const ir = (k) => irPara && irPara(k);
  const Bloco = ({ nome, total, venc, avenc, cor, k }) => <div role="button" tabIndex={0} onClick={() => ir(k)} onKeyDown={e => e.key === "Enter" && ir(k)} style={{ flex: Math.max(total, tot * 0.12) || 1, minWidth: 130, background: cor, borderRadius: 12, padding: 12, color: "#fff", cursor: "pointer", display: "flex", flexDirection: "column", justifyContent: "space-between", minHeight: 140 }}>
    <div style={{ fontWeight: 700 }}>{nome}</div>
    <div><div style={{ fontSize: 22, fontWeight: 800 }}>{mv(total)}</div><div style={{ fontSize: 13, opacity: .95 }}>vencido {mv(venc)} · próx. 30 dias {mv(avenc)}</div></div></div>;
  return (
    <div>
      {fin.contas.length === 0 && <div className="alerta"><span>Comece cadastrando onde está o seu dinheiro.</span><button className="btn sm primary" onClick={() => ir("contas")}>Cadastrar conta</button></div>}
      <div className="kpis">
        <Kpi t="A receber" v={mv(d.totR)} s={`vencido ${mv(somar(d.vr))} · 30 dias ${mv(somar(d.r30))}`} c="verd" />
        <Kpi t="A pagar" v={mv(d.totP)} s={`vencido ${mv(somar(d.vp))} · 30 dias ${mv(somar(d.p30))}`} c={d.vp.length ? "verm" : ""} />
        <Kpi t="Saldo das contas" v={mv(d.saldo)} s="somando todas as contas" c={d.saldo < 0 ? "verm" : ""} />
        <Kpi t="Inadimplência" v={`${inad.toFixed(1).replace(".", ",")}%`} s="vencido sobre o total a receber" c={inad > 10 ? "verm" : inad > 0 ? "amar" : ""} />
        <Kpi t="Cobertura" v={cob === null ? "—" : `${cob.toFixed(0)}%`} s="a receber ÷ a pagar" c={cob !== null && cob < 100 ? "amar" : ""} />
        <Kpi t="Cheques em aberto" v={mv(d.chCart)} s={`a compensar. Emitidos ${mv(d.chEmit)}`} />
      </div>
      <h3 style={{ margin: "14px 0 6px", fontSize: 15 }}>Fluxo dos próximos 30 dias</h3>
      <p className="muted" style={{ margin: "0 0 6px", fontSize: 13 }}>Saldo acumulado por dia, começando no saldo das contas ({mv(d.saldo)}).</p>
      <Barras serie={d.serie} titulo={`Saldo acumulado nos próximos 30 dias, de ${mv(d.saldo)} até ${mv(d.serie[d.serie.length - 1].s)}`} />
      <h3 style={{ margin: "16px 0 8px", fontSize: 15 }}>Pagar x Receber</h3>
      {tot === 0 ? <p className="muted">Nada em aberto.</p> : <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Bloco nome="Receber" total={d.totR} venc={somar(d.vr)} avenc={somar(d.r30)} cor="#0891b2" k="duplicatas" />
        <Bloco nome="Pagar" total={d.totP} venc={somar(d.vp)} avenc={somar(d.p30)} cor="#be185d" k="duplicatas" />
      </div>}
      <p className="muted" style={{ fontSize: 13 }}>O tamanho de cada bloco é proporcional ao valor em aberto. Toque para ver por cliente e fornecedor.</p>
    </div>
  );
}

// ---------- Duplicatas: em aberto por cliente / fornecedor ----------
export function Duplicatas({ fin }) {
  const h = hoje(); const [tipo, setTipo] = useState("receber"); const [q, setQ] = useState(""); const [aberto, setAberto] = useState(new Set());
  const grupos = useMemo(() => {
    const m = new Map();
    for (const x of fin.titulos) {
      if (x.tipo !== tipo || x.status !== "aberto") continue;
      const nome = (x.pessoa || "").trim() || "(sem nome)", g = m.get(nome) || { nome, itens: [], total: 0, venc: 0, avenc: 0, semdata: 0 };
      const v = Number(x.valor); g.itens.push(x); g.total += v;
      if (!x.vencimento) g.semdata += v; else if (x.vencimento < h) g.venc += v; else g.avenc += v; m.set(nome, g);
    }
    return [...m.values()].sort((a, b) => b.total - a.total);
  }, [fin.titulos, tipo, h]);
  const t = q.trim().toLowerCase(), lista = t ? grupos.filter(g => g.nome.toLowerCase().includes(t) || g.itens.some(x => (x.descricao || "").toLowerCase().includes(t))) : grupos;
  const T = { total: somar(lista, "total"), venc: somar(lista, "venc"), avenc: somar(lista, "avenc"), semdata: somar(lista, "semdata") };
  const alternar = (n) => { const s = new Set(aberto); s.has(n) ? s.delete(n) : s.add(n); setAberto(s); };
  const rot = tipo === "receber" ? "A receber" : "A pagar", quem = tipo === "receber" ? "Cliente" : "Fornecedor";
  const tabela = { titulo: `Duplicatas ${tipo === "receber" ? "a receber" : "a pagar"} por ${quem.toLowerCase()}`, colunas: [{ n: quem, tipo: "texto" }, { n: "Contas", tipo: "texto" }, { n: rot, tipo: "moeda" }, { n: "Vencidas", tipo: "moeda" }, { n: "A vencer", tipo: "moeda" }, { n: "Sem data", tipo: "moeda" }],
    linhas: lista.map(g => [g.nome, String(g.itens.length), g.total, g.venc, g.avenc, g.semdata]), total: ["Total geral", String(lista.reduce((s, g) => s + g.itens.length, 0)), T.total, T.venc, T.avenc, T.semdata] };
  const nomeArq = (e) => `duplicatas-${tipo}-${h}.${e}`;
  const col = { width: 112, textAlign: "right", flex: "none" };
  return (
    <div>
      <div className="chips">{[["receber", "Duplicatas a receber"], ["pagar", "Duplicatas a pagar"]].map(([k, n]) => <button key={k} className={tipo === k ? "on" : ""} onClick={() => { setTipo(k); setAberto(new Set()); }}>{n}</button>)}</div>
      <div className="kpis">
        <Kpi t={rot} v={mv(T.total)} s={plural(lista.length, quem.toLowerCase(), tipo === "receber" ? "clientes" : "fornecedores")} />
        <Kpi t="Vencidas" v={mv(T.venc)} s={T.total ? `${Math.round(T.venc / T.total * 100)}% do total` : ""} c={T.venc ? "verm" : ""} />
        <Kpi t="A vencer" v={mv(T.avenc)} s={T.total ? `${Math.round(T.avenc / T.total * 100)}% do total` : ""} />
      </div>
      <div className="row" style={{ margin: "8px 0", flexWrap: "wrap" }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={`Buscar ${quem.toLowerCase()} ou descrição`} aria-label="Buscar" style={{ flex: 1, minWidth: 200 }} />
        <button className="btn sm" disabled={!lista.length} onClick={() => baixar(xlsx(tabela), nomeArq("xlsx"))}><FileSpreadsheet size={14} /> Excel</button>
        <button className="btn sm" disabled={!lista.length} onClick={() => baixar(csv(tabela), nomeArq("csv"))}><Download size={14} /> CSV</button>
        <button className="btn sm" disabled={!lista.length} onClick={() => imprimir(tabela, "contas em aberto")}><Printer size={14} /> PDF</button>
      </div>
      {lista.length === 0 ? <p className="muted">Nada em aberto.</p> : <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
        <div className="row muted" style={{ fontSize: 13, gap: 10, padding: "0 4px" }}><span style={{ flex: 1 }}>{quem}</span><span style={col}>{rot}</span><span style={col}>Vencidas</span><span style={col}>A vencer</span></div>
        {lista.map(g => { const ab = aberto.has(g.nome) || !!t; return (
          <div key={g.nome} style={{ borderTop: "1px solid #eef1f8" }}>
            <button type="button" onClick={() => alternar(g.nome)} aria-expanded={ab} style={{ all: "unset", display: "flex", alignItems: "center", gap: 10, width: "100%", boxSizing: "border-box", padding: "9px 4px", cursor: "pointer" }}>
              <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>{ab ? <ChevronDown size={15} /> : <ChevronRight size={15} />}<span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{g.nome}</span><span className="muted" style={{ fontWeight: 400 }}>({g.itens.length})</span></span>
              <span style={col}>{mv(g.total)}</span><span style={{ ...col, color: g.venc ? "#b42318" : undefined }}>{mv(g.venc)}</span><span style={col}>{mv(g.avenc)}</span></button>
            {ab && g.itens.slice().sort((a, b) => (a.vencimento || "9999").localeCompare(b.vencimento || "9999")).map(x => <div key={x.id} className="row" style={{ gap: 10, padding: "4px 4px 4px 26px", fontSize: 14 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{x.descricao}<span className="muted"> · {x.vencimento ? (x.vencimento < h ? `venceu ${fmtData(x.vencimento)} (${plural(diasEntre(x.vencimento, h), "dia", "dias")})` : `vence ${fmtData(x.vencimento)}`) : "sem data"}</span></span>
              <span style={col}>{mv(x.valor)}</span><span style={col} /><span style={col} /></div>)}
          </div>); })}
        <div className="row" style={{ gap: 10, padding: "10px 4px", background: "#0d9488", color: "#fff", borderRadius: 8, marginTop: 8, fontWeight: 700 }}><span style={{ flex: 1 }}>Total geral</span><span style={col}>{mv(T.total)}</span><span style={col}>{mv(T.venc)}</span><span style={col}>{mv(T.avenc)}</span></div>
      </div></div>}
      {T.semdata > 0 && <p className="muted" style={{ fontSize: 13 }}>{mv(T.semdata)} estão em contas sem data de vencimento (contam no total, mas não em vencidas nem a vencer).</p>}
    </div>
  );
}

// ---------- Fluxo por período: Ano > Mês > Dia ----------
const NOMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export function FluxoPeriodo({ fin, dias }) {
  const h = hoje(); const [aberto, setAberto] = useState(new Set());
  const arvore = useMemo(() => {
    const serie = serieFluxo(fin, h, dias), anos = new Map(); const saldo0 = saldoTotal(fin);
    for (const p of serie) {
      if (!p.e) continue; const [a, m] = p.d.split("-"), ya = anos.get(a) || { k: a, nome: a, rec: 0, pag: 0, fluxo: 0, filhos: new Map() }, ym = ya.filhos.get(m) || { k: a + m, nome: NOMES[+m - 1], rec: 0, pag: 0, fluxo: 0, filhos: [] };
      const dia = { k: p.d, nome: p.d === h ? "Hoje" : fmtData(p.d).slice(0, 5), rec: p.e.receber, pag: p.e.pagar, fluxo: p.s, itens: p.e.itens };
      ym.filhos.push(dia); ym.rec += dia.rec; ym.pag += dia.pag; ym.fluxo = p.s; ya.rec += dia.rec; ya.pag += dia.pag; ya.fluxo = p.s; ya.filhos.set(m, ym); anos.set(a, ya);
    }
    return { anos: [...anos.values()], saldo0, fim: serie[serie.length - 1].s, rec: somar([...anos.values()], "rec"), pag: somar([...anos.values()], "pag") };
  }, [fin, dias, h]);
  const alternar = (k) => { const s = new Set(aberto); s.has(k) ? s.delete(k) : s.add(k); setAberto(s); };
  const col = { width: 104, textAlign: "right", flex: "none" };
  const Linha = ({ n, nivel, filhos }) => { const chave = nivel === 0 ? "x" + n.k : n.k, ab = nivel === 0 ? !aberto.has(chave) : aberto.has(chave); const dif = n.rec - n.pag; return <>
    <div className="row" style={{ gap: 8, padding: "7px 4px", paddingLeft: 4 + nivel * 18, borderTop: "1px solid #eef1f8", fontWeight: nivel < 2 ? 700 : 400 }}>
      <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 4 }}>{filhos ? <button type="button" aria-label={ab ? "Fechar" : "Abrir"} aria-expanded={ab} onClick={() => alternar(chave)} style={{ all: "unset", cursor: "pointer", display: "grid", placeItems: "center" }}>{ab ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button> : <span style={{ width: 15 }} />}{n.nome}</span>
      <span style={{ ...col, color: n.rec ? "#166534" : "#94a3b8" }}>{mv(n.rec)}</span><span style={{ ...col, color: n.pag ? "#b42318" : "#94a3b8" }}>{mv(n.pag)}</span><span style={{ ...col, color: dif < 0 ? "#b42318" : undefined }}>{mv(dif)}</span><span style={{ ...col, color: n.fluxo < 0 ? "#b42318" : undefined }}>{mv(n.fluxo)}</span></div>
    {ab && filhos}
    {ab && n.itens && n.itens.map((e, i) => <div key={i} className="muted" style={{ fontSize: 13, padding: "2px 4px 2px " + (30 + nivel * 18) + "px" }}>{e.tipo === "receber" ? "+" : "−"} {mv(e.valor)} · {e.desc}{e.atrasada ? " (vencida)" : ""}</div>)}
  </>; };
  const mesesDe = (a) => [...a.filhos.values()];
  return (
    <div>
      <h3 style={{ margin: "14px 0 4px", fontSize: 15 }}>Fluxo por período</h3>
      <p className="muted" style={{ margin: "0 0 6px", fontSize: 13 }}>Ano › Mês › Dia. “Fluxo” é o saldo no fim de cada período, começando em {mv(arvore.saldo0)}.</p>
      {arvore.anos.length === 0 ? <p className="muted">Nada vence neste período.</p> : <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
        <div className="row muted" style={{ fontSize: 13, gap: 8, padding: "0 4px" }}><span style={{ flex: 1 }}>Período</span><span style={col}>Receber</span><span style={col}>Pagar</span><span style={col}>Diferença</span><span style={col}>Fluxo</span></div>
        {arvore.anos.map(a => <Linha key={a.k} n={a} nivel={0} filhos={mesesDe(a).map(m => <Linha key={m.k} n={m} nivel={1} filhos={m.filhos.map(d => <Linha key={d.k} n={d} nivel={2} />)} />)} />)}
        <div className="row" style={{ gap: 8, padding: "10px 4px", background: "#0d9488", color: "#fff", borderRadius: 8, marginTop: 8, fontWeight: 700 }}><span style={{ flex: 1 }}>Total geral</span><span style={col}>{mv(arvore.rec)}</span><span style={col}>{mv(arvore.pag)}</span><span style={col}>{mv(arvore.rec - arvore.pag)}</span><span style={col}>{mv(arvore.fim)}</span></div>
      </div></div>}
    </div>
  );
}
