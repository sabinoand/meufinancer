import { useMemo, useState } from "react";
import { Plus, Trash2, ArrowRightLeft, Download, Printer, FileSpreadsheet, Check } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { Kpi, Modal, parseMoney, fmtData, hoje, diasEntre, addDias } from "./rhLib.jsx";
import { mv, FORMAS, somar, plural } from "./finPriv.js";
import { xlsx, csv, baixar, imprimir } from "./finExport.js";
import { nomeCategoria, Repeticoes, calcularResultado } from "./FinCategorias.jsx";

const nomeConta = (fin, id) => fin.contas.find(c => c.id === id)?.nome || "conta";
const SelCategoria = ({ fin, tipo, value, onChange }) => <select value={value} onChange={e => onChange(e.target.value)}><option value="">Sem categoria</option>
  {fin.grupos.filter(g => g.tipo === tipo).map(g => <optgroup key={g.id} label={g.nome}>{fin.categorias.filter(c => c.grupo_id === g.id).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}</select>;

// ---------- Movimentações: transferência entre contas e lançamento avulso ----------
export function Movimentacoes({ fin }) {
  const h = hoje(); const ativas = fin.contas.filter(c => c.ativa);
  const [filtro, setFiltro] = useState("todos"); const [tr, setTr] = useState(null); const [av, setAv] = useState(null);
  const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [limite, setLimite] = useState(80);
  const itens = useMemo(() => {
    const vistos = new Set(), out = [];
    const ord = fin.movimentos.slice().sort((a, b) => b.data.localeCompare(a.data) || (b.created_at || "").localeCompare(a.created_at || ""));
    for (const m of ord) {
      if (m.transferencia_id) {
        if (vistos.has(m.transferencia_id)) continue; vistos.add(m.transferencia_id);
        const par = fin.movimentos.filter(x => x.transferencia_id === m.transferencia_id), s = par.find(x => x.tipo === "saida"), e = par.find(x => x.tipo === "entrada");
        out.push({ k: "transf", id: m.id, data: m.data, valor: Number(m.valor), desc: `${s ? nomeConta(fin, s.conta_id) : "?"} → ${e ? nomeConta(fin, e.conta_id) : "?"}`, sub: (s?.descricao || "").split(" — ")[1] || "" });
      } else out.push({ k: m.titulo_id ? "conta" : "avulso", id: m.id, data: m.data, valor: Number(m.valor), tipo: m.tipo, desc: m.descricao, sub: `${nomeConta(fin, m.conta_id)}${m.forma ? " · " + FORMAS[m.forma] : ""}${m.categoria_id ? " · " + nomeCategoria(fin, m) : ""}` });
    }
    return out;
  }, [fin]);
  const lista = itens.filter(x => filtro === "todos" || (filtro === "entradas" ? x.k !== "transf" && x.tipo === "entrada" : filtro === "saidas" ? x.k !== "transf" && x.tipo === "saida" : filtro === "transf" ? x.k === "transf" : x.k === "avulso"));
  const mes = h.slice(0, 7), doMes = fin.movimentos.filter(m => m.data.slice(0, 7) === mes && !m.transferencia_id);
  const entMes = somar(doMes.filter(m => m.tipo === "entrada")), saiMes = somar(doMes.filter(m => m.tipo === "saida"));

  function novaTransf() { if (ativas.length < 2) return setMsg("Para transferir, cadastre pelo menos duas contas ativas em “Contas e saldos”."); setErro(""); setTr({ origem: ativas[0].id, destino: ativas[1].id, valor: "", data: h, obs: "" }); }
  function novoAvulso(tipo) { if (!ativas.length) return setMsg("Cadastre uma conta em “Contas e saldos” primeiro."); setErro(""); setAv({ tipo, conta: ativas[0].id, valor: "", data: h, desc: "", forma: tipo === "saida" ? "dinheiro" : "pix", cat: "" }); }
  async function salvarTransf() {
    const v = parseMoney(tr.valor || ""); if (!v || v <= 0) return setErro("Informe o valor."); if (tr.origem === tr.destino) return setErro("Escolha duas contas diferentes.");
    setBusy(true); const { error } = await supabase.rpc("fin_transferir", { p_origem: tr.origem, p_destino: tr.destino, p_valor: v, p_data: tr.data, p_obs: tr.obs.trim() || null }); setBusy(false);
    if (error) return setErro(error.message); setTr(null); setMsg(`Transferência de ${mv(v)} feita. Ela não conta como receita nem despesa.`); fin.recarregar();
  }
  async function salvarAvulso() {
    const v = parseMoney(av.valor || ""); if (!v || v <= 0) return setErro("Informe o valor."); if (!av.desc.trim()) return setErro("Informe a descrição.");
    setBusy(true); const { error } = await supabase.rpc("fin_lancar_avulso", { p_conta: av.conta, p_tipo: av.tipo, p_valor: v, p_data: av.data, p_descricao: av.desc, p_forma: av.forma || null, p_categoria: av.cat || null }); setBusy(false);
    if (error) return setErro(error.message); setAv(null); setMsg(`${av.tipo === "saida" ? "Saída" : "Entrada"} de ${mv(v)} lançada. O saldo já foi atualizado.`); fin.recarregar();
  }
  async function excluir(x) {
    if (!confirm(x.k === "transf" ? `Desfazer a transferência ${x.desc} (${mv(x.valor)})? Os dois saldos voltam ao que eram.` : `Excluir "${x.desc}" (${mv(x.valor)})? O saldo da conta é corrigido.`)) return;
    const { error } = await supabase.rpc("fin_excluir_movimento", { p_id: x.id }); if (error) return setMsg(error.message); setMsg("Lançamento removido. Saldos corrigidos."); fin.recarregar();
  }
  const cs = (id) => ativas.find(c => c.id === id), sOri = tr && cs(tr.origem), sDes = tr && cs(tr.destino), vt = tr ? parseMoney(tr.valor || "") || 0 : 0;
  return (
    <div>
      <div className="kpis">
        <Kpi t="Entrou neste mês" v={mv(entMes)} s="sem contar transferências" c="verd" /><Kpi t="Saiu neste mês" v={mv(saiMes)} s="sem contar transferências" />
      </div>
      {msg && <div className="alerta" role="status" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <div className="row" style={{ marginBottom: 10, flexWrap: "wrap" }}>
        <button className="btn primary" onClick={novaTransf}><ArrowRightLeft size={14} /> Transferir entre contas</button>
        <button className="btn" onClick={() => novoAvulso("saida")}><Plus size={14} /> Saída avulsa</button>
        <button className="btn" onClick={() => novoAvulso("entrada")}><Plus size={14} /> Entrada avulsa</button>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>Transferência move dinheiro de uma conta para outra (ex.: caixa → banco). Lançamento avulso é para o que não tem conta a pagar ou a receber (venda no balcão, café, taxa).</p>
      <div className="chips">{[["todos", "Tudo"], ["entradas", "Entradas"], ["saidas", "Saídas"], ["transf", "Transferências"], ["avulso", "Avulsos"]].map(([k, n]) => <button key={k} className={filtro === k ? "on" : ""} onClick={() => { setFiltro(k); setLimite(80); }}>{n}</button>)}</div>
      {lista.length === 0 && <p className="muted">Nada por aqui ainda.</p>}
      {lista.slice(0, limite).map(x => <div className="item" key={x.id}>
        <div style={{ flex: 1, minWidth: 180 }}><b>{x.desc}</b><div className="muted">{fmtData(x.data)}{x.k === "transf" ? " · transferência" : x.k === "conta" ? " · conta a pagar/receber" : " · avulso"}{x.sub ? ` · ${x.sub}` : ""}</div></div>
        <div className="row" style={{ gap: 8 }}>
          <b style={{ fontSize: 16, color: x.k === "transf" ? "#14213d" : x.tipo === "entrada" ? "#166534" : "#b42318" }}>{x.k === "transf" ? "" : x.tipo === "entrada" ? "+ " : "− "}{mv(x.valor)}</b>
          {x.k !== "conta" && <button className="btn sm" aria-label="Excluir" onClick={() => excluir(x)}><Trash2 size={14} /></button>}
        </div>
      </div>)}
      {lista.length > limite && <button className="btn" onClick={() => setLimite(limite + 80)}>Mostrar mais ({lista.length - limite})</button>}

      {tr && <Modal titulo="Transferir entre contas" onClose={() => setTr(null)} onSubmit={salvarTransf} erro={erro} busy={busy} salvar="Transferir">
        <label>Sai de<select value={tr.origem} onChange={e => setTr({ ...tr, origem: e.target.value })}>{ativas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <label>Vai para<select value={tr.destino} onChange={e => setTr({ ...tr, destino: e.target.value })}>{ativas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <div className="g2"><label>Valor (R$)<input inputMode="decimal" value={tr.valor} onChange={e => setTr({ ...tr, valor: e.target.value })} autoFocus /></label><label>Data<input type="date" value={tr.data} onChange={e => setTr({ ...tr, data: e.target.value })} /></label></div>
        <label>Observação (opcional)<input value={tr.obs} maxLength={100} onChange={e => setTr({ ...tr, obs: e.target.value })} /></label>
        {vt > 0 && sOri && sDes && sOri.id !== sDes.id && <div style={{ background: "#f7f9ff", borderRadius: 8, padding: 10, fontSize: 14 }}>
          <b>{sOri.nome}</b>: {mv(fin.saldo.get(sOri.id) || 0)} → <b>{mv((fin.saldo.get(sOri.id) || 0) - vt)}</b><br /><b>{sDes.nome}</b>: {mv(fin.saldo.get(sDes.id) || 0)} → <b>{mv((fin.saldo.get(sDes.id) || 0) + vt)}</b></div>}
      </Modal>}
      {av && <Modal titulo={av.tipo === "saida" ? "Saída avulsa" : "Entrada avulsa"} onClose={() => setAv(null)} onSubmit={salvarAvulso} erro={erro} busy={busy}>
        <label>Descrição<input value={av.desc} maxLength={120} onChange={e => setAv({ ...av, desc: e.target.value })} placeholder={av.tipo === "saida" ? "Ex.: Lanche da equipe, taxa do banco" : "Ex.: Venda no balcão"} autoFocus /></label>
        <div className="g2"><label>Valor (R$)<input inputMode="decimal" value={av.valor} onChange={e => setAv({ ...av, valor: e.target.value })} /></label><label>Data<input type="date" value={av.data} onChange={e => setAv({ ...av, data: e.target.value })} /></label></div>
        <label>{av.tipo === "saida" ? "Saiu de qual conta?" : "Entrou em qual conta?"}<select value={av.conta} onChange={e => setAv({ ...av, conta: e.target.value })}>{ativas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <div className="g2"><label>Forma<select value={av.forma} onChange={e => setAv({ ...av, forma: e.target.value })}><option value="">Não informada</option>{Object.entries(FORMAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label>Categoria (opcional)<SelCategoria fin={fin} tipo={av.tipo === "saida" ? "pagar" : "receber"} value={av.cat} onChange={v => setAv({ ...av, cat: v })} /></label></div>
      </Modal>}
    </div>
  );
}

// ---------- Folha de pagamento ----------
export function Folha({ fin }) {
  const h = hoje(); const ids = new Set(fin.recorrencias.filter(r => r.folha).map(r => r.id));
  const abertos = fin.titulos.filter(x => x.status === "aberto" && ids.has(x.recorrencia_id) && x.vencimento);
  const agora = abertos.filter(x => x.vencimento <= h).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const prox = abertos.filter(x => x.vencimento > h && diasEntre(h, x.vencimento) <= 15).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const pagoMes = fin.titulos.filter(x => x.status === "pago" && ids.has(x.recorrencia_id) && x.data_baixa.slice(0, 7) === h.slice(0, 7));
  const [sel, setSel] = useState(null); const [pg, setPg] = useState(null); const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const marcados = sel || new Set(agora.map(x => x.id));
  const ativas = fin.contas.filter(c => c.ativa), escolhidos = agora.filter(x => marcados.has(x.id));
  const alternar = (id) => { const n = new Set(marcados); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  function abrir() { if (!ativas.length) return setMsg("Cadastre uma conta em “Contas e saldos” antes de pagar."); setErro(""); setPg({ conta: ativas.find(c => c.tipo === "caixa")?.id || ativas[0].id, forma: "dinheiro", data: h }); }
  async function pagar() {
    setBusy(true); let ok = 0, falha = "";
    for (const x of escolhidos) { const { error } = await supabase.rpc("fin_baixar", { p_titulo: x.id, p_conta: pg.conta, p_data: pg.data, p_valor: x.valor, p_forma: pg.forma }); if (error) { falha = `${x.descricao}: ${error.message}`; break; } ok++; }
    setBusy(false); if (falha) { setErro(`${ok} pago(s) antes do erro. ${falha}`); fin.recarregar(); return; }
    setPg(null); setSel(null); setMsg(`${plural(ok, "pagamento registrado", "pagamentos registrados")} em ${nomeConta(fin, pg.conta)}. O saldo já foi atualizado.`); fin.recarregar();
  }
  const total = somar(escolhidos);
  const Linha = ({ x, check }) => <div className="item" key={x.id} style={{ marginBottom: 6 }}>
    <label style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 180 }}>{check && <input type="checkbox" checked={marcados.has(x.id)} onChange={() => alternar(x.id)} style={{ width: 18, height: 18 }} />}
      <span><b>{x.descricao}</b><div className="muted">{x.vencimento === h ? "hoje" : fmtData(x.vencimento)}{x.vencimento < h ? ` · atrasado ${plural(diasEntre(x.vencimento, h), "dia", "dias")}` : ""}{x.pessoa ? ` · ${x.pessoa}` : ""}</div></span></label>
    <b>{mv(x.valor)}</b></div>;
  return (
    <div>
      <div className="kpis">
        <Kpi t="Para pagar agora" v={mv(somar(agora))} s={plural(agora.length, "pagamento", "pagamentos")} c={agora.length ? "amar" : ""} /><Kpi t="Próximos 15 dias" v={mv(somar(prox))} s={plural(prox.length, "pagamento", "pagamentos")} /><Kpi t="Pago neste mês" v={mv(somar(pagoMes, "valor_baixa"))} s={plural(pagoMes.length, "pagamento", "pagamentos")} c="verd" />
      </div>
      {msg && <div className="alerta" role="status" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <h3 style={{ margin: "6px 0 8px", fontSize: 15 }}>Para pagar hoje ou atrasados</h3>
      {agora.length === 0 ? <p className="muted">Nenhum pagamento de funcionário vencendo hoje.</p> : <>
        {agora.map(x => <Linha key={x.id} x={x} check />)}
        <div className="row" style={{ margin: "8px 0 16px", flexWrap: "wrap" }}><button className="btn primary" disabled={!escolhidos.length} onClick={abrir}><Check size={14} /> Pagar {escolhidos.length} selecionado{escolhidos.length === 1 ? "" : "s"} ({mv(total)})</button></div></>}
      {prox.length > 0 && <><h3 style={{ margin: "6px 0 8px", fontSize: 15 }}>Próximos 15 dias</h3>{prox.map(x => <Linha key={x.id} x={x} />)}</>}
      <h3 style={{ margin: "18px 0 6px", fontSize: 15 }}>Funcionários e regras de pagamento</h3>
      <Repeticoes fin={fin} soFolha />
      {pg && <Modal titulo="Pagar folha" onClose={() => setPg(null)} onSubmit={pagar} erro={erro} busy={busy} salvar={`Confirmar ${escolhidos.length} pagamento(s)`}>
        <div className="muted">{plural(escolhidos.length, "pagamento", "pagamentos")} · total <b>{mv(total)}</b>. Cada um é pago pelo valor cadastrado.</div>
        <label>Como foi pago?<select value={pg.forma} onChange={e => { const f = e.target.value; const c = f === "dinheiro" ? ativas.find(c => c.tipo === "caixa") : null; setPg({ ...pg, forma: f, conta: c ? c.id : pg.conta }); }}>{Object.entries(FORMAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label>Saiu de qual conta?<select value={pg.conta} onChange={e => setPg({ ...pg, conta: e.target.value })}>{ativas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <label>Data do pagamento<input type="date" value={pg.data} onChange={e => setPg({ ...pg, data: e.target.value })} /></label>
        {(fin.saldo.get(pg.conta) || 0) - total < 0 && <div style={{ background: "#fef2f2", borderRadius: 8, padding: 10, fontSize: 14 }}>O saldo de {nomeConta(fin, pg.conta)} ficará negativo ({mv((fin.saldo.get(pg.conta) || 0) - total)}).</div>}
      </Modal>}
    </div>
  );
}

// ---------- Fluxo de caixa projetado ----------
export function Fluxo({ fin }) {
  const h = hoje(); const [dias, setDias] = useState(60);
  const d = useMemo(() => {
    const saldo0 = fin.contas.filter(c => c.ativa || Math.abs(fin.saldo.get(c.id) || 0) > 0.004).reduce((s, c) => s + (fin.saldo.get(c.id) || 0), 0);
    const fim = addDias(h, dias), ev = new Map();
    let semData = 0, atrasadas = { pagar: 0, receber: 0 };
    for (const x of fin.titulos) {
      if (x.status !== "aberto") continue; if (!x.vencimento) { semData++; continue; }
      const dt = x.vencimento < h ? h : x.vencimento; if (dt > fim) continue;
      if (x.vencimento < h) atrasadas[x.tipo] += Number(x.valor);
      const e = ev.get(dt) || { pagar: 0, receber: 0, itens: [] }; e[x.tipo] += Number(x.valor); e.itens.push(x); ev.set(dt, e);
    }
    const serie = []; let s = saldo0, min = { v: saldo0, d: h }, ent = 0, sai = 0;
    for (let i = 0; i <= dias; i++) { const dt = addDias(h, i), e = ev.get(dt); if (e) { s += e.receber - e.pagar; ent += e.receber; sai += e.pagar; } serie.push({ d: dt, s, e }); if (s < min.v) min = { v: s, d: dt }; }
    return { saldo0, serie, min, ent, sai, semData, atrasadas, fim: s };
  }, [fin, dias, h]);
  const W = 720, H = 240, P = { l: 8, r: 8, t: 14, b: 22 };
  const vals = d.serie.map(p => p.s), mx = Math.max(...vals, 0), mn = Math.min(...vals, 0), span = (mx - mn) || 1;
  const X = (i) => P.l + (i / dias) * (W - P.l - P.r), Y = (v) => P.t + (1 - (v - mn) / span) * (H - P.t - P.b);
  const pontos = d.serie.map((p, i) => `${X(i).toFixed(1)},${Y(p.s).toFixed(1)}`);
  const negativo = d.min.v < 0, comEvento = d.serie.filter(p => p.e);
  return (
    <div>
      <div className="chips">{[30, 60, 90].map(n => <button key={n} className={dias === n ? "on" : ""} onClick={() => setDias(n)}>Próximos {n} dias</button>)}</div>
      <div className="kpis">
        <Kpi t="Saldo hoje" v={mv(d.saldo0)} s="somando as contas" /><Kpi t={`Saldo em ${fmtData(addDias(h, dias))}`} v={mv(d.fim)} s="se tudo for pago e recebido em dia" c={d.fim < 0 ? "verm" : "verd"} />
        <Kpi t="Menor saldo no período" v={mv(d.min.v)} s={d.min.d === h ? "hoje" : fmtData(d.min.d)} c={negativo ? "verm" : ""} />
        <Kpi t="Vai entrar" v={mv(d.ent)} s="contas a receber" /><Kpi t="Vai sair" v={mv(d.sai)} s="contas a pagar" />
      </div>
      {negativo ? <div className="err" role="alert">Atenção: o saldo fica negativo a partir de {fmtData(d.serie.find(p => p.s < 0).d)} e chega a {mv(d.min.v)} em {fmtData(d.min.d)}.</div>
        : <div className="alerta" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>O saldo não fica negativo nos próximos {dias} dias.</span></div>}
      {(d.atrasadas.pagar > 0 || d.atrasadas.receber > 0) && <p className="muted">Contas vencidas entram no dia de hoje: {mv(d.atrasadas.pagar)} a pagar e {mv(d.atrasadas.receber)} a receber.</p>}
      {d.semData > 0 && <p className="muted">{plural(d.semData, "conta sem data de vencimento não entra", "contas sem data de vencimento não entram")} na projeção.</p>}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Saldo projetado para os próximos ${dias} dias: de ${mv(d.saldo0)} até ${mv(d.fim)}`} style={{ width: "100%", height: "auto", background: "#fff", border: "1px solid #e3e8f3", borderRadius: 12 }}>
        <line x1={P.l} x2={W - P.r} y1={Y(0)} y2={Y(0)} stroke={negativo ? "#b42318" : "#cbd5e1"} strokeDasharray="4 4" />
        <polygon points={`${X(0)},${Y(0)} ${pontos.join(" ")} ${X(dias)},${Y(0)}`} fill="#2563eb" opacity=".1" />
        <polyline points={pontos.join(" ")} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinejoin="round" />
        {d.serie.map((p, i) => p.e && <circle key={i} cx={X(i)} cy={Y(p.s)} r="3.5" fill={p.e.pagar > p.e.receber ? "#b42318" : "#16a34a"} />)}
        <circle cx={X(d.serie.findIndex(p => p.d === d.min.d))} cy={Y(d.min.v)} r="6" fill="none" stroke={negativo ? "#b42318" : "#14213d"} strokeWidth="2" />
        <text x={P.l} y={H - 6} fontSize="11" fill="#64748b">hoje</text><text x={W - P.r} y={H - 6} fontSize="11" fill="#64748b" textAnchor="end">{fmtData(addDias(h, dias))}</text>
      </svg>
      <p className="muted" style={{ fontSize: 13 }}>Pontos verdes: dias com mais entrada que saída. Vermelhos: dias com mais saída. O círculo marca o menor saldo.</p>
      <h3 style={{ margin: "10px 0 8px", fontSize: 15 }}>Dia a dia</h3>
      {comEvento.length === 0 ? <p className="muted">Nada vence neste período.</p> : <div style={{ overflowX: "auto" }}><table><thead><tr><th>Dia</th><th>O que vence</th><th style={{ textAlign: "right" }}>Saldo depois</th></tr></thead><tbody>
        {comEvento.map(p => <tr key={p.d}><td style={{ whiteSpace: "nowrap" }}>{p.d === h ? "Hoje" : fmtData(p.d)}</td>
          <td>{p.e.itens.map(x => <div key={x.id}><span style={{ color: x.tipo === "pagar" ? "#b42318" : "#166534" }}>{x.tipo === "pagar" ? "−" : "+"} {mv(x.valor)}</span> {x.descricao}</div>)}</td>
          <td style={{ textAlign: "right", fontWeight: 700, color: p.s < 0 ? "#b42318" : undefined }}>{mv(p.s)}</td></tr>)}</tbody></table></div>}
    </div>
  );
}

// ---------- Conciliação com o extrato do banco ----------
const num = (t) => {
  let s = String(t ?? "").trim().replace(/[R$\s]/g, ""); if (!s) return null;
  let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); } if (s.endsWith("-")) { neg = true; s = s.slice(0, -1); } if (s.startsWith("-")) { neg = true; s = s.slice(1); } if (s.startsWith("+")) s = s.slice(1);
  s = s.replace(/[A-Za-z]+$/, "");
  const vir = s.lastIndexOf(","), pto = s.lastIndexOf(".");
  if (vir >= 0 && pto >= 0) s = vir > pto ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (vir >= 0) s = s.replace(",", "."); else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
  const n = parseFloat(s); return Number.isFinite(n) ? (neg ? -n : n) : null;
};
const dt = (t) => {
  const s = String(t ?? "").trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)) || (m = s.match(/^(\d{4})(\d{2})(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${y}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return null;
};
function divide(linha, sep) { const out = []; let cur = "", asp = false; for (const ch of linha) { if (ch === '"') asp = !asp; else if (ch === sep && !asp) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); }
export function lerExtrato(texto) {
  const t = texto.replace(/^﻿/, "");
  if (/<STMTTRN>/i.test(t)) {
    return [...t.matchAll(/<STMTTRN>([\s\S]*?)(?=<\/STMTTRN>|<STMTTRN>|<\/BANKTRANLIST>)/gi)].map(([, b], i) => {
      const g = (k) => (b.match(new RegExp(`<${k}>([^<\\r\\n]*)`, "i")) || [])[1]; const v = num(g("TRNAMT")), d = dt(g("DTPOSTED"));
      return v && d ? { id: i, data: d, valor: v, desc: (g("MEMO") || g("NAME") || "Lançamento").trim() } : null;
    }).filter(Boolean);
  }
  const ls = t.split(/\r?\n/).filter(l => l.trim()); if (!ls.length) return [];
  const cont = (c) => ls.slice(0, 10).reduce((s, l) => s + divide(l, c).length, 0); const sep = [";", "\t", ","].sort((a, b) => cont(b) - cont(a))[0];
  const rows = ls.map(l => divide(l, sep));
  const hi = rows.slice(0, 20).findIndex(r => r.some(c => /^(data|date)/i.test(c)) && r.some(c => /valor|amount|cr[eé]dito|d[eé]bito/i.test(c)));
  let iD = -1, iV = -1, iC = -1, iB = -1, iT = [];
  if (hi >= 0) { const hd = rows[hi]; iD = hd.findIndex(c => /^(data|date)/i.test(c)); iV = hd.findIndex(c => /^(valor|amount)/i.test(c)); iC = hd.findIndex(c => /cr[eé]dito/i.test(c)); iB = hd.findIndex(c => /d[eé]bito/i.test(c)); iT = hd.map((c, i) => /descri|hist[oó]rico|memo|lan[cç]amento|estabelecimento|nome/i.test(c) ? i : -1).filter(i => i >= 0); }
  const out = [];
  rows.slice(hi >= 0 ? hi + 1 : 0).forEach((r, i) => {
    const d = dt(iD >= 0 ? r[iD] : r.find(c => dt(c))); if (!d) return;
    let v = iV >= 0 ? num(r[iV]) : null; if (v === null && (iC >= 0 || iB >= 0)) { const c = num(r[iC]), b = num(r[iB]); v = c ? Math.abs(c) : b ? -Math.abs(b) : null; }
    if (v === null && hi < 0) { for (let k = r.length - 1; k >= 0; k--) { const n = num(r[k]); if (n !== null && !dt(r[k])) { v = n; break; } } }
    if (!v) return; const desc = (iT.length ? iT.map(k => r[k]).filter(Boolean).join(" — ") : r.filter(c => c && !dt(c) && num(c) === null).join(" ")) || "Lançamento";
    out.push({ id: i, data: d, valor: v, desc: desc.slice(0, 120) });
  });
  return out;
}

export function Conciliar({ fin }) {
  const ativas = fin.contas.filter(c => c.ativa); const [conta, setConta] = useState(ativas[0]?.id || ""); const [linhas, setLinhas] = useState(null); const [arq, setArq] = useState("");
  const [forma, setForma] = useState("pix"); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  async function abrir(e) {
    const f = e.target.files[0]; if (!f) return; setMsg("");
    if (f.size > 3e6) return setMsg("Arquivo muito grande (limite 3 MB).");
    const l = lerExtrato(await f.text()); setArq(f.name);
    if (!l.length) { setLinhas(null); return setMsg("Não consegui ler lançamentos neste arquivo. Use o extrato em OFX ou CSV (com colunas de data e valor)."); }
    setLinhas(l.sort((a, b) => a.data.localeCompare(b.data)));
  }
  const r = useMemo(() => {
    if (!linhas || !conta) return null;
    const movs = fin.movimentos.filter(m => m.conta_id === conta), usados = new Set(), ok = [], faltam = [];
    for (const l of linhas) {
      let best = null, bd = 99;
      for (const m of movs) { if (usados.has(m.id) || (m.tipo === "entrada") !== (l.valor > 0) || Math.abs(Number(m.valor) - Math.abs(l.valor)) > 0.005) continue; const dd = Math.abs(diasEntre(m.data, l.data)); if (dd <= 3 && dd < bd) { best = m; bd = dd; } }
      if (best) { usados.add(best.id); ok.push({ l, m: best }); } else {
        const tp = l.valor < 0 ? "pagar" : "receber";
        const sug = fin.titulos.filter(x => x.status === "aberto" && x.tipo === tp && Math.abs(Number(x.valor) - Math.abs(l.valor)) < 0.005).sort((a, b) => Math.abs(diasEntre(a.vencimento || l.data, l.data)) - Math.abs(diasEntre(b.vencimento || l.data, l.data)))[0];
        faltam.push({ l, sug });
      }
    }
    const a = linhas[0].data, z = linhas[linhas.length - 1].data;
    const sobram = movs.filter(m => !usados.has(m.id) && m.data >= addDias(a, -3) && m.data <= addDias(z, 3));
    return { ok, faltam, sobram };
  }, [linhas, conta, fin.movimentos, fin.titulos]);
  async function lancar(l) { const { error } = await supabase.rpc("fin_lancar_avulso", { p_conta: conta, p_tipo: l.valor < 0 ? "saida" : "entrada", p_valor: Math.abs(l.valor), p_data: l.data, p_descricao: l.desc, p_forma: forma, p_categoria: null }); return error; }
  async function baixa(l, x) { const { error } = await supabase.rpc("fin_baixar", { p_titulo: x.id, p_conta: conta, p_data: l.data, p_valor: Math.abs(l.valor), p_forma: forma }); return error; }
  async function um(fn, ok) { setBusy(true); const e = await fn(); setBusy(false); if (e) return setMsg(e.message); setMsg(ok); fin.recarregar(); }
  async function todos() {
    if (!confirm(`Lançar como avulso as ${r.faltam.length} linhas do extrato que não estão no sistema? (Contas em aberto com o mesmo valor NÃO serão baixadas automaticamente.)`)) return;
    setBusy(true); let n = 0; for (const f of r.faltam) { const e = await lancar(f.l); if (e) { setMsg(`${n} lançado(s). Parou em "${f.l.desc}": ${e.message}`); setBusy(false); fin.recarregar(); return; } n++; }
    setBusy(false); setMsg(`${n} lançamentos criados.`); fin.recarregar();
  }
  const sinal = (v) => (v < 0 ? "−" : "+") + " " + mv(Math.abs(v));
  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>Baixe o extrato do app do banco (formato <b>OFX</b> ou <b>CSV</b>) e escolha a conta. O sistema confere linha por linha com o que você lançou e mostra o que está faltando. O arquivo é lido só no seu aparelho.</p>
      {msg && <div className="alerta" role="status"><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      {ativas.length === 0 ? <p className="muted">Cadastre uma conta em “Contas e saldos” primeiro.</p> : <div className="g2">
        <label>Conta do extrato<select value={conta} onChange={e => setConta(e.target.value)}>{ativas.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label>Arquivo do extrato<input type="file" accept=".ofx,.ofc,.csv,.txt" onChange={abrir} /></label></div>}
      {r && <>
        <div className="kpis"><Kpi t="Conferidos" v={String(r.ok.length)} s={`de ${plural(linhas.length, "linha", "linhas")} em ${arq}`} c="verd" /><Kpi t="Faltam no sistema" v={String(r.faltam.length)} s={mv(somar(r.faltam.map(f => ({ v: Math.abs(f.l.valor) })), "v"))} c={r.faltam.length ? "amar" : ""} /><Kpi t="Só no sistema" v={String(r.sobram.length)} s="não aparecem no extrato" /></div>
        {r.faltam.length > 0 && <>
          <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", margin: "8px 0" }}><h3 style={{ margin: 0, fontSize: 15 }}>No extrato, mas não lançado aqui</h3>
            <span className="row" style={{ gap: 8 }}><label style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>Forma<select value={forma} onChange={e => setForma(e.target.value)}>{Object.entries(FORMAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
              <button className="btn sm" disabled={busy} onClick={todos}>Lançar todos como avulso</button></span></div>
          {r.faltam.map(({ l, sug }) => <div className="item" key={l.id} style={{ marginBottom: 6 }}>
            <div style={{ flex: 1, minWidth: 180 }}><b>{l.desc}</b><div className="muted">{fmtData(l.data)}{sug ? ` · parece a conta “${sug.descricao}”${sug.vencimento ? ` (vence ${fmtData(sug.vencimento)})` : ""}` : ""}</div></div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}><b style={{ color: l.valor < 0 ? "#b42318" : "#166534" }}>{sinal(l.valor)}</b>
              {sug && <button className="btn sm primary" disabled={busy} onClick={() => um(() => baixa(l, sug), `Baixa de “${sug.descricao}” registrada.`)}>Dar baixa na conta</button>}
              <button className="btn sm" disabled={busy} onClick={() => um(() => lancar(l), "Lançamento avulso criado.")}>Lançar avulso</button></div></div>)}</>}
        {r.sobram.length > 0 && <><h3 style={{ margin: "14px 0 8px", fontSize: 15 }}>Lançado aqui, mas não está no extrato</h3>
          {r.sobram.map(m => <div className="item" key={m.id} style={{ marginBottom: 6 }}><div style={{ flex: 1 }}><b>{m.descricao}</b><div className="muted">{fmtData(m.data)}</div></div><b>{m.tipo === "saida" ? "−" : "+"} {mv(m.valor)}</b></div>)}
          <p className="muted" style={{ fontSize: 13 }}>Pode ser pagamento ainda não compensado (cheque) ou lançamento com data/valor diferente do banco.</p></>}
        {r.faltam.length === 0 && r.sobram.length === 0 && <div className="alerta" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>Tudo conferido: o extrato bate com os lançamentos.</span></div>}
        {r.ok.length > 0 && <details style={{ marginTop: 10 }}><summary>Ver os {r.ok.length} conferidos</summary>{r.ok.map(({ l, m }) => <div className="muted" key={l.id} style={{ padding: "3px 0" }}>{fmtData(l.data)} · {l.desc} · {sinal(l.valor)} ↔ {m.descricao}</div>)}</details>}
      </>}
    </div>
  );
}

// ---------- Exportar ----------
export function Exportar({ fin }) {
  const h = hoje(); const [conj, setConj] = useState("pagar"); const [de, setDe] = useState(""); const [ate, setAte] = useState(""); const [sit, setSit] = useState("todas"); const [mes, setMes] = useState(h.slice(0, 7));
  const tabela = useMemo(() => {
    const emPeriodo = (d) => (!de || (d && d >= de)) && (!ate || (d && d <= ate));
    if (conj === "pagar" || conj === "receber") {
      const l = fin.titulos.filter(x => x.tipo === conj && (sit === "todas" || (sit === "abertas" ? x.status === "aberto" : x.status === "pago")) && emPeriodo(x.status === "pago" ? x.data_baixa : x.vencimento)).sort((a, b) => (a.vencimento || "9999").localeCompare(b.vencimento || "9999"));
      return { titulo: conj === "pagar" ? "Contas a pagar" : "Contas a receber", colunas: [{ n: "Descrição", tipo: "texto" }, { n: conj === "pagar" ? "Fornecedor" : "Cliente", tipo: "texto" }, { n: "Categoria", tipo: "texto" }, { n: "Vencimento", tipo: "data" }, { n: "Situação", tipo: "texto" }, { n: "Valor", tipo: "moeda" }, { n: "Data da baixa", tipo: "data" }, { n: "Valor da baixa", tipo: "moeda" }, { n: "Conta", tipo: "texto" }, { n: "Forma", tipo: "texto" }],
        linhas: l.map(x => [x.descricao, x.pessoa || "", nomeCategoria(fin, x), fmtData(x.vencimento) || "Sem data", x.status === "pago" ? (conj === "pagar" ? "Paga" : "Recebida") : x.vencimento && x.vencimento < h ? "Vencida" : "Em aberto", Number(x.valor), fmtData(x.data_baixa), x.valor_baixa != null ? Number(x.valor_baixa) : "", x.conta_id ? nomeConta(fin, x.conta_id) : "", x.forma ? FORMAS[x.forma] : ""]),
        total: ["Total", "", "", "", "", somar(l), "", somar(l.filter(x => x.status === "pago"), "valor_baixa"), "", ""] };
    }
    if (conj === "movimentos") {
      const l = fin.movimentos.filter(m => emPeriodo(m.data)).sort((a, b) => a.data.localeCompare(b.data));
      return { titulo: "Movimentações das contas", colunas: [{ n: "Data", tipo: "data" }, { n: "Descrição", tipo: "texto" }, { n: "Conta", tipo: "texto" }, { n: "Origem", tipo: "texto" }, { n: "Forma", tipo: "texto" }, { n: "Valor", tipo: "moeda" }],
        linhas: l.map(m => [fmtData(m.data), m.descricao, nomeConta(fin, m.conta_id), m.titulo_id ? "Conta a pagar/receber" : m.transferencia_id ? "Transferência" : "Avulso", m.forma ? FORMAS[m.forma] : "", m.tipo === "entrada" ? Number(m.valor) : -Number(m.valor)]),
        total: ["Resultado", "", "", "", "", l.filter(m => !m.transferencia_id).reduce((s, m) => s + (m.tipo === "entrada" ? Number(m.valor) : -Number(m.valor)), 0)] };
    }
    if (conj === "saldos") {
      const linhas = fin.contas.map(c => { const ms = fin.movimentos.filter(m => m.conta_id === c.id), e = somar(ms.filter(m => m.tipo === "entrada")), s = somar(ms.filter(m => m.tipo === "saida")); return [c.nome + (c.ativa ? "" : " (inativa)"), Number(c.saldo_inicial), e, s, fin.saldo.get(c.id) || 0]; });
      return { titulo: "Saldo das contas", colunas: [{ n: "Conta", tipo: "texto" }, { n: "Saldo inicial", tipo: "moeda" }, { n: "Entradas", tipo: "moeda" }, { n: "Saídas", tipo: "moeda" }, { n: "Saldo atual", tipo: "moeda" }], linhas, total: ["Total", ...[1, 2, 3, 4].map(i => linhas.reduce((s, l) => s + l[i], 0))] };
    }
    const tp = conj === "res_pagar" ? "pagar" : "receber", R = calcularResultado(fin, tp, mes), linhas = [];
    for (const g of R.gs) { if (!g.n) continue; linhas.push([g.nome, "", g.pago, g.aberto]); for (const c of g.cats) if (c.n) linhas.push(["", c.nome, c.pago, c.aberto]); }
    if (R.sem.n) linhas.push(["Sem categoria", "", R.sem.pago, R.sem.aberto]);
    return { titulo: `Resultado por grupo — ${tp === "pagar" ? "a pagar" : "a receber"} ${mes.split("-").reverse().join("/")}`, colunas: [{ n: "Grupo", tipo: "texto" }, { n: "Categoria", tipo: "texto" }, { n: tp === "pagar" ? "Pago" : "Recebido", tipo: "moeda" }, { n: "Em aberto", tipo: "moeda" }], linhas, total: ["Total", "", R.totalPago, R.totalAberto] };
  }, [fin, conj, de, ate, sit, mes, h]);
  const arquivo = (ext) => `${tabela.titulo.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${h}.${ext}`;
  const periodo = conj.startsWith("res_") ? "" : (de || ate) ? `período ${de ? fmtData(de) : "início"} a ${ate ? fmtData(ate) : "hoje"}` : "todo o período";
  const ehTit = conj === "pagar" || conj === "receber", ehRes = conj.startsWith("res_");
  return (
    <div>
      <p className="muted" style={{ marginTop: 0 }}>Escolha o que quer levar para fora do sistema. Os valores saem sempre completos, mesmo com os valores ocultos na tela.</p>
      <div className="g2">
        <label>O que exportar<select value={conj} onChange={e => setConj(e.target.value)}><option value="pagar">Contas a pagar</option><option value="receber">Contas a receber</option><option value="movimentos">Movimentações das contas (extrato geral)</option><option value="saldos">Saldo de cada conta</option><option value="res_pagar">Resultado por grupo — a pagar</option><option value="res_receber">Resultado por grupo — a receber</option></select></label>
        {ehTit && <label>Situação<select value={sit} onChange={e => setSit(e.target.value)}><option value="todas">Todas</option><option value="abertas">Só em aberto</option><option value="pagas">Só {conj === "pagar" ? "pagas" : "recebidas"}</option></select></label>}
        {ehRes && <label>Mês<input type="month" value={mes} onChange={e => setMes(e.target.value || h.slice(0, 7))} /></label>}
      </div>
      {(ehTit || conj === "movimentos") && <div className="g2"><label>De<input type="date" value={de} onChange={e => setDe(e.target.value)} /></label><label>Até<input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label></div>}
      {ehTit && (de || ate) && <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>O período vale pelo vencimento (contas em aberto) ou pela data da baixa (contas pagas). Contas sem data ficam de fora quando há período.</p>}
      <div style={{ background: "#f7f9ff", borderRadius: 8, padding: 10, margin: "8px 0" }}><b>{tabela.titulo}</b> · {plural(tabela.linhas.length, "linha", "linhas")}</div>
      <div className="row" style={{ flexWrap: "wrap" }}>
        <button className="btn primary" disabled={!tabela.linhas.length} onClick={() => baixar(xlsx(tabela), arquivo("xlsx"))}><FileSpreadsheet size={14} /> Excel (.xlsx)</button>
        <button className="btn" disabled={!tabela.linhas.length} onClick={() => baixar(csv(tabela), arquivo("csv"))}><Download size={14} /> CSV</button>
        <button className="btn" disabled={!tabela.linhas.length} onClick={() => imprimir(tabela, periodo)}><Printer size={14} /> PDF / imprimir</button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>No PDF, na janela de impressão escolha “Salvar como PDF”.</p>
    </div>
  );
}
