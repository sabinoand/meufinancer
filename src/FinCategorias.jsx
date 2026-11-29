import { useMemo, useState } from "react";
import { Plus, Pencil, Trash2, Repeat, Pause, Play } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { mv, definirOculto, lerOculto, gravarOculto } from "./finPriv.js";
import { Kpi, Pill, Modal, parseMoney, fmtData, hoje } from "./rhLib.jsx";

const soma = (l, k = "valor") => l.reduce((s, x) => s + Number(x[k] || 0), 0);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const SUGESTOES = {
  pagar: { Pessoal: ["Salários", "Quinzenas", "Encargos e benefícios"], "Despesas fixas": ["Aluguel", "Energia", "Água", "Internet e telefone"], "Produção": ["Tecido e matéria-prima", "Aviamentos", "Manutenção de máquinas"], Impostos: ["Impostos e taxas"], Outros: ["Outros"] },
  receber: { Vendas: ["Pedidos", "Serviços"], Outros: ["Outros"] },
};

// "Grupo › Categoria" de uma conta (ou o texto antigo, se ainda não tiver categoria nova)
export function nomeCategoria(fin, x) {
  const c = x.categoria_id && fin.categorias.find(c => c.id === x.categoria_id);
  if (!c) return x.categoria || "";
  const g = fin.grupos.find(g => g.id === c.grupo_id);
  return g ? `${g.nome} › ${c.nome}` : c.nome;
}


// Escolher a categoria e, se faltar, criar grupo/categoria ali mesmo sem sair do lançamento
export function CampoCategoria({ fin, tipo, value, onChange }) {
  const grupos = fin.grupos.filter(g => g.tipo === tipo);
  const [novo, setNovo] = useState(null); const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false);
  const abrir = () => { setErro(""); setNovo({ grupo: grupos[0]?.id || "__novo", gnome: "", nome: "" }); };
  async function criar() {
    const nome = novo.nome.trim(), gn = novo.gnome.trim();
    if (novo.grupo === "__novo" && !gn) return setErro("Dê um nome ao grupo."); if (!nome) return setErro("Dê um nome à categoria.");
    setBusy(true); setErro("");
    let gid = novo.grupo;
    if (gid === "__novo") {
      const ex = grupos.find(g => g.nome.toLowerCase() === gn.toLowerCase());
      if (ex) gid = ex.id; else {
        const { data, error } = await supabase.from("fin_grupos").insert({ empresa_id: fin.empresa_id, tipo, nome: gn }).select().single();
        if (error) { setBusy(false); return setErro(error.message); } gid = data.id;
      }
    }
    const exc = fin.categorias.find(c => c.grupo_id === gid && c.nome.toLowerCase() === nome.toLowerCase()); let cid = exc && exc.id;
    if (!cid) {
      const { data, error } = await supabase.from("fin_categorias").insert({ empresa_id: fin.empresa_id, grupo_id: gid, nome }).select().single();
      if (error) { setBusy(false); return setErro(error.message); } cid = data.id;
    }
    await fin.recarregar(); setBusy(false); setNovo(null); onChange(cid);
  }
  const travaEnter = (e) => { if (e.key === "Enter") { e.preventDefault(); criar(); } };
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label>Categoria (opcional)
        <select value={value} onChange={e => e.target.value === "__nova" ? abrir() : onChange(e.target.value)}>
          <option value="">Sem categoria</option>
          {grupos.map(g => <optgroup key={g.id} label={g.nome}>{fin.categorias.filter(c => c.grupo_id === g.id).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}
          <option value="__nova">+ Criar nova categoria…</option>
        </select></label>
      {novo && <div style={{ border: "1px solid #dbe3f5", borderRadius: 10, padding: 10, display: "grid", gap: 8, background: "#f7f9ff" }}>
        <b style={{ fontSize: 14 }}>Nova categoria</b>
        <label>Em qual grupo?<select value={novo.grupo} onChange={e => setNovo({ ...novo, grupo: e.target.value })}>{grupos.map(g => <option key={g.id} value={g.id}>{g.nome}</option>)}<option value="__novo">+ Novo grupo…</option></select></label>
        {novo.grupo === "__novo" && <label>Nome do novo grupo<input value={novo.gnome} maxLength={40} onChange={e => setNovo({ ...novo, gnome: e.target.value })} onKeyDown={travaEnter} placeholder="Ex.: Pessoal, Despesas fixas" autoFocus /></label>}
        <label>Nome da categoria<input value={novo.nome} maxLength={40} onChange={e => setNovo({ ...novo, nome: e.target.value })} onKeyDown={travaEnter} placeholder="Ex.: Salários, Energia" autoFocus={novo.grupo !== "__novo"} /></label>
        {erro && <div className="err">{erro}</div>}
        <div className="row"><button type="button" className="btn sm primary" disabled={busy} onClick={criar}>{busy ? "Criando..." : "Criar e usar"}</button><button type="button" className="btn sm" onClick={() => setNovo(null)}>Cancelar</button></div>
      </div>}
    </div>
  );
}

function Abas({ tipo, setTipo }) {
  return <div className="chips" style={{ marginBottom: 10 }}>{[["pagar", "Contas a pagar"], ["receber", "Contas a receber"]].map(([k, n]) => <button key={k} className={tipo === k ? "on" : ""} onClick={() => setTipo(k)}>{n}</button>)}</div>;
}

// ---------- Categorias e grupos ----------
export function Categorias({ fin }) {
  const [tipo, setTipo] = useState("pagar"); const [novoGrupo, setNovoGrupo] = useState(""); const [nova, setNova] = useState({});
  const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const grupos = fin.grupos.filter(g => g.tipo === tipo);
  const uso = (cid) => fin.titulos.filter(x => x.categoria_id === cid).length;
  async function rodar(fn, ok) { setBusy(true); const { error } = await fn(); setBusy(false); if (error) return setMsg(error.code === "23505" ? "Já existe um com esse nome." : error.message); setMsg(ok || ""); fin.recarregar(); }
  const addGrupo = () => { const n = novoGrupo.trim(); if (!n) return; rodar(() => supabase.from("fin_grupos").insert({ empresa_id: fin.empresa_id, tipo, nome: n }), "Grupo criado."); setNovoGrupo(""); };
  const addCat = (g) => { const n = (nova[g.id] || "").trim(); if (!n) return; rodar(() => supabase.from("fin_categorias").insert({ empresa_id: fin.empresa_id, grupo_id: g.id, nome: n }), "Categoria criada."); setNova({ ...nova, [g.id]: "" }); };
  const renomear = (tab, x) => { const n = prompt("Novo nome:", x.nome); if (n && n.trim() && n.trim() !== x.nome) rodar(() => supabase.from(tab).update({ nome: n.trim() }).eq("id", x.id), "Nome alterado."); };
  const delCat = (c) => { if (!confirm(`Excluir a categoria "${c.nome}"?${uso(c.id) ? ` ${uso(c.id)} conta(s) ficarão sem categoria.` : ""}`)) return; rodar(() => supabase.from("fin_categorias").delete().eq("id", c.id), "Categoria excluída."); };
  const delGrupo = (g) => { if (fin.categorias.some(c => c.grupo_id === g.id)) return setMsg("Exclua ou mude as categorias deste grupo antes de excluí-lo."); if (!confirm(`Excluir o grupo "${g.nome}"?`)) return; rodar(() => supabase.from("fin_grupos").delete().eq("id", g.id), "Grupo excluído."); };
  async function sugestoes() {
    setBusy(true);
    for (const [gn, cats] of Object.entries(SUGESTOES[tipo])) {
      let { data: g, error } = await supabase.from("fin_grupos").insert({ empresa_id: fin.empresa_id, tipo, nome: gn }).select().single();
      if (error) { setBusy(false); return setMsg(error.message); }
      const { error: e2 } = await supabase.from("fin_categorias").insert(cats.map(n => ({ empresa_id: fin.empresa_id, grupo_id: g.id, nome: n })));
      if (e2) { setBusy(false); return setMsg(e2.message); }
    }
    setBusy(false); setMsg("Sugestões criadas. Pode renomear, apagar ou acrescentar à vontade."); fin.recarregar();
  }
  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>O <b>grupo</b> junta categorias parecidas (ex.: grupo “Pessoal” com “Salários” e “Quinzenas”). Em “Resultado por grupo” você vê quanto saiu em cada um.</p>
      <Abas tipo={tipo} setTipo={(t) => { setTipo(t); setMsg(""); }} />
      {msg && <div className="alerta" role="status"><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <div className="row" style={{ marginBottom: 12, flexWrap: "wrap" }}>
        <input value={novoGrupo} onChange={e => setNovoGrupo(e.target.value)} onKeyDown={e => e.key === "Enter" && addGrupo()} placeholder="Nome do novo grupo" aria-label="Nome do novo grupo" maxLength={40} style={{ flex: 1, minWidth: 200 }} />
        <button className="btn primary" disabled={busy} onClick={addGrupo}><Plus size={14} /> Novo grupo</button>
      </div>
      {grupos.length === 0 && <div className="alerta"><span>Nenhum grupo de {tipo === "pagar" ? "contas a pagar" : "contas a receber"} ainda. Quer começar com uma lista pronta?</span><button className="btn sm primary" disabled={busy} onClick={sugestoes}>Criar sugestões</button></div>}
      {grupos.map(g => { const cats = fin.categorias.filter(c => c.grupo_id === g.id); return (
        <div key={g.id} className="item" style={{ display: "block", marginBottom: 10 }}>
          <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
            <b style={{ fontSize: 16 }}>{g.nome}</b>
            <span className="row" style={{ gap: 6 }}><button className="btn sm" aria-label="Renomear grupo" onClick={() => renomear("fin_grupos", g)}><Pencil size={14} /></button><button className="btn sm" aria-label="Excluir grupo" onClick={() => delGrupo(g)}><Trash2 size={14} /></button></span>
          </div>
          {cats.length === 0 && <div className="muted" style={{ marginBottom: 6 }}>Sem categorias neste grupo.</div>}
          {cats.map(c => <div key={c.id} className="row" style={{ justifyContent: "space-between", padding: "4px 0", borderTop: "1px solid #eef1f8" }}>
            <span>{c.nome} <span className="muted">· {uso(c.id)} {uso(c.id) === 1 ? "conta" : "contas"}</span></span>
            <span className="row" style={{ gap: 6 }}><button className="btn sm" aria-label={`Renomear ${c.nome}`} onClick={() => renomear("fin_categorias", c)}><Pencil size={14} /></button><button className="btn sm" aria-label={`Excluir ${c.nome}`} onClick={() => delCat(c)}><Trash2 size={14} /></button></span>
          </div>)}
          <div className="row" style={{ marginTop: 8 }}>
            <input value={nova[g.id] || ""} onChange={e => setNova({ ...nova, [g.id]: e.target.value })} onKeyDown={e => e.key === "Enter" && addCat(g)} placeholder={`Nova categoria em ${g.nome}`} aria-label={`Nova categoria em ${g.nome}`} maxLength={40} style={{ flex: 1, minWidth: 0 }} />
            <button className="btn sm" disabled={busy} onClick={() => addCat(g)}><Plus size={14} /> Adicionar</button>
          </div>
        </div>); })}
    </div>
  );
}

// ---------- Resultado por grupo ----------
// itens de um lado (pagar/receber): contas pagas (data da baixa), em aberto (vencimento) e lançamentos avulsos com categoria
function itensResultado(fin, tipo) {
  const l = [];
  for (const x of fin.titulos) { if (x.tipo !== tipo) continue; if (x.status === "pago") l.push({ cat: x.categoria_id || null, mes: x.data_baixa.slice(0, 7), pago: Number(x.valor_baixa), aberto: 0 }); else if (x.vencimento) l.push({ cat: x.categoria_id || null, mes: x.vencimento.slice(0, 7), pago: 0, aberto: Number(x.valor) }); }
  for (const m of fin.movimentos || []) if (!m.titulo_id && !m.transferencia_id && m.tipo === (tipo === "pagar" ? "saida" : "entrada")) l.push({ cat: m.categoria_id || null, mes: m.data.slice(0, 7), pago: Number(m.valor), aberto: 0 });
  return l;
}
export function calcularResultado(fin, tipo, mes) {
  const L = itensResultado(fin, tipo).filter(x => x.mes === mes);
  const por = (cid) => { const f = L.filter(x => x.cat === cid); return { pago: soma(f, "pago"), aberto: soma(f, "aberto"), n: f.length }; };
  const gs = fin.grupos.filter(g => g.tipo === tipo).map(g => {
    const cats = fin.categorias.filter(c => c.grupo_id === g.id).map(c => ({ id: c.id, nome: c.nome, ...por(c.id) }));
    return { id: g.id, nome: g.nome, cats, pago: soma(cats, "pago"), aberto: soma(cats, "aberto"), n: cats.reduce((s, c) => s + c.n, 0) };
  });
  const catIds = new Set(fin.categorias.map(c => c.id)), sem = { pago: 0, aberto: 0, n: 0 };
  for (const x of L) if (!x.cat || !catIds.has(x.cat)) { sem.pago += x.pago; sem.aberto += x.aberto; sem.n++; }
  return { gs, sem, totalPago: soma(gs, "pago") + sem.pago, totalAberto: soma(gs, "aberto") + sem.aberto };
}
const CORES = ["#2563eb", "#16a34a", "#d97706", "#9333ea", "#0891b2", "#be185d", "#65a30d", "#64748b"];

function Rosca({ fatias, total }) {
  let acc = 0; const R = 15.9155, C = 100;
  return (
    <svg viewBox="0 0 42 42" role="img" aria-label="Participação de cada grupo no total do mês" style={{ width: 150, height: 150, flex: "none" }}>
      <circle cx="21" cy="21" r={R} fill="none" stroke="#eef1f8" strokeWidth="6" />
      {fatias.map((f, i) => { const p = total > 0 ? f.v / total * C : 0, d = <circle key={i} cx="21" cy="21" r={R} fill="none" stroke={f.cor} strokeWidth="6" strokeDasharray={`${Math.max(p - 0.4, 0)} ${C - Math.max(p - 0.4, 0)}`} strokeDashoffset={-acc} transform="rotate(-90 21 21)" />; acc += p; return d; })}
    </svg>
  );
}

export function Resultado({ fin }) {
  const h = hoje(); const [tipo, setTipo] = useState("pagar"); const [mes, setMes] = useState(h.slice(0, 7));
  const [a, m] = mes.split("-").map(Number);
  const mover = (d) => { const t = new Date(a, m - 1 + d, 1); setMes(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`); };
  const linhas = useMemo(() => calcularResultado(fin, tipo, mes), [fin, tipo, mes]);
  const ant = useMemo(() => { const t = new Date(a, m - 2, 1); return calcularResultado(fin, tipo, `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`); }, [fin, tipo, mes]); // eslint-disable-line
  const serie = useMemo(() => { const L = itensResultado(fin, tipo); return Array.from({ length: 6 }, (_, i) => { const t = new Date(a, m - 1 - (5 - i), 1), k = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`, f = L.filter(x => x.mes === k); return { k, nome: MESES[t.getMonth()].slice(0, 3), pago: soma(f, "pago"), aberto: soma(f, "aberto") }; }); }, [fin, tipo, mes]); // eslint-disable-line
  const T = tipo === "pagar" ? { feito: "Pago" } : { feito: "Recebido" };
  const tot = linhas.totalPago + linhas.totalAberto, totAnt = ant.totalPago + ant.totalAberto;
  const gsOrd = linhas.gs.filter(g => g.n > 0).sort((x, y) => (y.pago + y.aberto) - (x.pago + x.aberto));
  const fatias = [...gsOrd.map((g, i) => ({ nome: g.nome, v: g.pago + g.aberto, cor: CORES[i % (CORES.length - 1)] })), ...(linhas.sem.n ? [{ nome: "Sem categoria", v: linhas.sem.pago + linhas.sem.aberto, cor: CORES[7] }] : [])].filter(f => f.v > 0);
  const corDe = (nome) => (fatias.find(f => f.nome === nome) || {}).cor || CORES[7];
  const maxS = Math.max(...serie.map(s => s.pago + s.aberto), 1);
  const dif = totAnt > 0 ? Math.round((tot - totAnt) / totAnt * 100) : null;
  const Linha = ({ nome, pago, aberto, ind, cor }) => <div className="row" style={{ justifyContent: "space-between", padding: ind ? "5px 0 5px 18px" : "8px 0", borderTop: "1px solid #eef1f8", gap: 12 }}>
    <span style={{ flex: 1, minWidth: 0, fontWeight: ind ? 400 : 700 }}>{cor && <i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: cor, marginRight: 8 }} />}{nome}{!ind && tot > 0 && (pago + aberto) > 0 && <span className="muted" style={{ fontWeight: 400 }}> · {Math.round((pago + aberto) / tot * 100)}%</span>}</span>
    <span style={{ width: 92, textAlign: "right" }}>{mv(pago)}</span><span style={{ width: 92, textAlign: "right", color: aberto ? "#a16207" : undefined }}>{mv(aberto)}</span>
  </div>;
  return (
    <div>
      <Abas tipo={tipo} setTipo={setTipo} />
      <div className="row" style={{ marginBottom: 10, gap: 8, flexWrap: "wrap" }}>
        <button className="btn sm" onClick={() => mover(-1)} aria-label="Mês anterior">‹</button>
        <b style={{ minWidth: 150, textAlign: "center" }}>{MESES[m - 1][0].toUpperCase() + MESES[m - 1].slice(1)} de {a}</b>
        <button className="btn sm" onClick={() => mover(1)} aria-label="Próximo mês">›</button>
        <button className="btn sm" onClick={() => setMes(h.slice(0, 7))}>Este mês</button>
      </div>
      <div className="kpis">
        <Kpi t={`${T.feito} no mês`} v={mv(linhas.totalPago)} s="pela data da baixa" c={tipo === "pagar" ? "" : "verd"} />
        <Kpi t="Ainda em aberto" v={mv(linhas.totalAberto)} s="pelo vencimento no mês" c={linhas.totalAberto ? "amar" : ""} />
        <Kpi t="Total do mês" v={mv(tot)} s={dif === null ? "sem mês anterior para comparar" : `${dif > 0 ? "+" : ""}${dif}% sobre o mês anterior (${mv(totAnt)})`} c={dif !== null && dif > 0 && tipo === "pagar" ? "amar" : ""} />
      </div>
      {fin.grupos.filter(g => g.tipo === tipo).length === 0 && <div className="alerta"><span>Crie grupos e categorias para ver o resultado separado.</span></div>}
      {tot > 0 && <div className="g2" style={{ alignItems: "center", margin: "6px 0 14px" }}>
        <div className="row" style={{ gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <Rosca fatias={fatias} total={fatias.reduce((s, f) => s + f.v, 0)} />
          <div style={{ fontSize: 14, display: "grid", gap: 4 }}>{fatias.map(f => <div key={f.nome}><i style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: f.cor, marginRight: 8 }} />{f.nome} <span className="muted">{Math.round(f.v / tot * 100)}%</span></div>)}</div>
        </div>
        <div>
          <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>Últimos 6 meses (pago + em aberto)</div>
          <svg viewBox="0 0 300 120" role="img" aria-label="Total por mês nos últimos seis meses" style={{ width: "100%", height: "auto" }}>
            {serie.map((s, i) => { const x = 8 + i * 48, hp = (s.pago / maxS) * 86, ha = (s.aberto / maxS) * 86, atual = s.k === mes; return <g key={s.k}>
              <rect x={x} y={96 - hp - ha} width="34" height={ha} fill="#d97706" opacity=".55" rx="2" /><rect x={x} y={96 - hp} width="34" height={hp} fill={atual ? "#1d4ed8" : "#93b4f5"} rx="2" />
              <text x={x + 17} y="112" fontSize="10" textAnchor="middle" fill={atual ? "#14213d" : "#64748b"} fontWeight={atual ? 700 : 400}>{s.nome}</text></g>; })}
          </svg>
          <div className="muted" style={{ fontSize: 12 }}>Azul: {T.feito.toLowerCase()} · laranja: em aberto</div>
        </div>
      </div>}
      <div style={{ overflowX: "auto" }}><div style={{ minWidth: 320 }}>
        <div className="row muted" style={{ justifyContent: "space-between", fontSize: 13, gap: 12 }}><span style={{ flex: 1 }}>Grupo / categoria</span><span style={{ width: 92, textAlign: "right" }}>{T.feito}</span><span style={{ width: 92, textAlign: "right" }}>Em aberto</span></div>
        {gsOrd.map(g => <div key={g.id}>
          <Linha nome={g.nome} pago={g.pago} aberto={g.aberto} cor={corDe(g.nome)} />
          {g.cats.filter(c => c.n > 0).sort((x, y) => (y.pago + y.aberto) - (x.pago + x.aberto)).map(c => <Linha key={c.id} ind nome={c.nome} pago={c.pago} aberto={c.aberto} />)}
        </div>)}
        {linhas.sem.n > 0 && <Linha nome="Sem categoria" pago={linhas.sem.pago} aberto={linhas.sem.aberto} cor={CORES[7]} />}
        {tot === 0 && <p className="muted">Nada lançado neste mês.</p>}
        {tot > 0 && <div className="row" style={{ justifyContent: "space-between", borderTop: "2px solid #cbd5e1", paddingTop: 8, marginTop: 6, gap: 12 }}><b style={{ flex: 1 }}>Total</b><b style={{ width: 92, textAlign: "right" }}>{mv(linhas.totalPago)}</b><b style={{ width: 92, textAlign: "right" }}>{mv(linhas.totalAberto)}</b></div>}
      </div></div>
    </div>
  );
}

// ---------- Repetições ----------
const REGRAS = { quinzenal: "A cada 15 dias corridos", dia_util: "Em um dia útil do mês", mensal: "Todo mês, em um dia fixo" };
const resumoRegra = (r) => r.regra === "quinzenal" ? "A cada 15 dias corridos" : r.regra === "dia_util" ? `${r.n_util}º dia útil de cada mês` : `Todo dia ${r.dia} do mês`;

export function Repeticoes({ fin, soFolha }) {
  const h = hoje(); const [form, setForm] = useState(null); const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const proximas = (r) => fin.titulos.filter(x => x.recorrencia_id === r.id && x.status === "aberto" && x.vencimento >= h).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  function novo() { setErro(""); setForm({ folha: !!soFolha, tipo: "pagar", descricao: "", pessoa: "", valor: "", categoria_id: "", regra: "quinzenal", n_util: "5", dia: "10", inicio: h }); }
  function editar(r) { setErro(""); setForm({ folha: !!r.folha, id: r.id, tipo: r.tipo, descricao: r.descricao, pessoa: r.pessoa || "", valor: String(r.valor).replace(".", ","), categoria_id: r.categoria_id || "", regra: r.regra, n_util: String(r.n_util || 5), dia: String(r.dia || 10), inicio: r.inicio }); }
  async function salvar() {
    const valor = parseMoney(form.valor || ""); if (!form.descricao.trim()) return setErro("Informe a descrição (ex.: o nome do funcionário)."); if (!valor || valor <= 0) return setErro("Informe o valor.");
    const nu = parseInt(form.n_util, 10), di = parseInt(form.dia, 10);
    if (!form.id) { if (!form.inicio) return setErro("Informe quando começa."); if (form.regra === "dia_util" && !(nu >= 1 && nu <= 23)) return setErro("Dia útil de 1 a 23."); if (form.regra === "mensal" && !(di >= 1 && di <= 31)) return setErro("Dia do mês de 1 a 31."); }
    const base = { descricao: form.descricao.trim(), pessoa: form.pessoa.trim() || null, valor, categoria_id: form.categoria_id || null, folha: form.tipo === "pagar" && !!form.folha };
    setBusy(true); let error;
    if (form.id) {
      ({ error } = await supabase.from("fin_recorrencias").update(base).eq("id", form.id));
      if (!error) ({ error } = await supabase.from("fin_titulos").update({ descricao: base.descricao, pessoa: base.pessoa, valor, categoria_id: base.categoria_id }).eq("recorrencia_id", form.id).eq("status", "aberto").gte("vencimento", h));
    } else {
      ({ error } = await supabase.from("fin_recorrencias").insert({ ...base, empresa_id: fin.empresa_id, tipo: form.tipo, regra: form.regra, inicio: form.inicio, n_util: form.regra === "dia_util" ? nu : null, dia: form.regra === "mensal" ? di : null }));
      if (!error) await supabase.rpc("fin_gerar_recorrencias", { p_dias: 60 });
    }
    setBusy(false); if (error) return setErro(error.message);
    setForm(null); setMsg(form.id ? "Repetição atualizada (inclusive as contas futuras ainda em aberto)." : "Repetição criada. As próximas contas já foram lançadas."); fin.recarregar();
  }
  async function alternar(r) { const { error } = await supabase.from("fin_recorrencias").update({ ativa: !r.ativa }).eq("id", r.id); if (error) return setMsg(error.message); setMsg(r.ativa ? "Repetição pausada: nenhuma conta nova será criada." : "Repetição retomada."); fin.recarregar(); }
  async function excluir(r) {
    const fut = proximas(r).length;
    if (!confirm(`Excluir a repetição "${r.descricao}"?${fut ? ` As ${fut} contas futuras em aberto também serão apagadas.` : ""} As contas já pagas continuam no histórico.`)) return;
    let { error } = await supabase.from("fin_titulos").delete().eq("recorrencia_id", r.id).eq("status", "aberto").gte("vencimento", h);
    if (!error) ({ error } = await supabase.from("fin_recorrencias").delete().eq("id", r.id));
    if (error) return setMsg(error.message); setMsg("Repetição excluída."); fin.recarregar();
  }
  async function gerar() { const { data, error } = await supabase.rpc("fin_gerar_recorrencias", { p_dias: 60 }); if (error) return setMsg(error.message); setMsg(data ? `${data} conta(s) nova(s) lançada(s).` : "Tudo em dia: não havia contas novas para lançar."); fin.recarregar(); }
  const lista = soFolha ? fin.recorrencias.filter(r => r.folha) : fin.recorrencias;
  const gruposT = form ? fin.grupos.filter(g => g.tipo === form.tipo) : [];
  const prevDatas = form && !form.id && form.regra === "quinzenal" && form.inicio ? [0, 1, 2].map(i => { const d = new Date(form.inicio + "T12:00:00"); d.setDate(d.getDate() + 15 * i); return fmtData(d.toISOString().slice(0, 10)); }).join(", ") : "";
  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>Cadastre uma vez e o sistema lança as contas sozinho, 90 dias à frente. Serve para quem recebe de <b>15 em 15 dias</b>, no <b>5º dia útil</b> ou todo mês no mesmo dia.</p>
      {msg && <div className="alerta" role="status"><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <div className="row" style={{ marginBottom: 12, flexWrap: "wrap" }}><button className="btn primary" onClick={novo}><Plus size={14} /> {soFolha ? "Novo funcionário" : "Nova repetição"}</button><button className="btn" onClick={gerar}><Repeat size={14} /> Lançar contas que faltam</button></div>
      {lista.length === 0 && <p className="muted">{soFolha ? "Nenhum funcionário cadastrado ainda. Cadastre quem você paga a cada 15 dias ou no 5º dia útil." : "Nenhuma repetição cadastrada ainda."}</p>}
      {lista.map(r => { const px = proximas(r); return (
        <div className="item" key={r.id} style={{ opacity: r.ativa ? 1 : .6 }}>
          <div style={{ flex: 1, minWidth: 190 }}>
            <b>{r.descricao}</b> <span className="muted">· {r.tipo === "pagar" ? "a pagar" : "a receber"}</span>
            <div className="muted">{resumoRegra(r)}{r.pessoa ? ` · ${r.pessoa}` : ""}{nomeCategoria(fin, r) ? ` · ${nomeCategoria(fin, r)}` : ""}</div>
            <div className="muted">{r.ativa ? (px.length ? `Próximas: ${px.slice(0, 3).map(x => fmtData(x.vencimento)).join(", ")}` : "Sem contas futuras lançadas") : "Pausada"}</div>
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <b style={{ fontSize: 16 }}>{mv(r.valor)}</b>{!r.ativa && <Pill cls="cinza">Pausada</Pill>}
            <button className="btn sm" aria-label={r.ativa ? "Pausar" : "Retomar"} onClick={() => alternar(r)}>{r.ativa ? <Pause size={14} /> : <Play size={14} />}</button>
            <button className="btn sm" aria-label="Editar" onClick={() => editar(r)}><Pencil size={14} /></button>
            <button className="btn sm" aria-label="Excluir" onClick={() => excluir(r)}><Trash2 size={14} /></button>
          </div>
        </div>); })}
      {form && <Modal titulo={form.id ? "Editar repetição" : "Nova repetição"} onClose={() => setForm(null)} onSubmit={salvar} erro={erro} busy={busy}>
        {!form.id && !soFolha && <label>Tipo<select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value, categoria_id: "" })}><option value="pagar">Conta a pagar</option><option value="receber">Conta a receber</option></select></label>}
        <label>Descrição<input value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} placeholder="Ex.: Quinzena do João, Salário da Maria" autoFocus /></label>
        {form.tipo === "pagar" && !soFolha && <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><input type="checkbox" checked={!!form.folha} onChange={e => setForm({ ...form, folha: e.target.checked })} style={{ width: 18, height: 18 }} /> É pagamento de funcionário (aparece em “Folha de pagamento”)</label>}
        <label>{form.tipo === "pagar" ? "Quem recebe (opcional)" : "Quem paga (opcional)"}<input value={form.pessoa} onChange={e => setForm({ ...form, pessoa: e.target.value })} /></label>
        <label>Valor de cada vez (R$)<input inputMode="decimal" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></label>
        <CampoCategoria fin={fin} tipo={form.tipo} value={form.categoria_id} onChange={v => setForm({ ...form, categoria_id: v })} />
        {!form.id ? <>
          <label>Quando se repete<select value={form.regra} onChange={e => setForm({ ...form, regra: e.target.value })}>{Object.entries(REGRAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          {form.regra === "dia_util" && <label>Qual dia útil do mês?<input type="number" min="1" max="23" value={form.n_util} onChange={e => setForm({ ...form, n_util: e.target.value })} /><span className="muted" style={{ fontSize: 13 }}>Conta de segunda a sábado, sem feriados nacionais. Ex.: 5 = 5º dia útil.</span></label>}
          {form.regra === "mensal" && <label>Dia do mês<input type="number" min="1" max="31" value={form.dia} onChange={e => setForm({ ...form, dia: e.target.value })} /><span className="muted" style={{ fontSize: 13 }}>Em meses mais curtos vai para o último dia.</span></label>}
          <label>{form.regra === "quinzenal" ? "Primeiro pagamento" : "Começa a valer em"}<input type="date" value={form.inicio} onChange={e => setForm({ ...form, inicio: e.target.value })} /></label>
          {prevDatas && <div style={{ background: "#f7f9ff", borderRadius: 8, padding: 10, fontSize: 14 }}>Datas: {prevDatas}… sempre 15 dias depois da anterior.</div>}
        </> : <div className="muted" style={{ fontSize: 13 }}>{resumoRegra({ regra: form.regra, n_util: form.n_util, dia: form.dia })}. Para mudar a regra, crie uma nova repetição. Valor e categoria também atualizam as contas futuras em aberto.</div>}
      </Modal>}
    </div>
  );
}
