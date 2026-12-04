import { useMemo, useState } from "react";
import { ChevronRight, ChevronDown, Download, FileSpreadsheet, Printer, Pencil, Trash2, Merge, Plus } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { Kpi, Modal, Pill, fmtData, hoje, addDias } from "./rhLib.jsx";
import { mv, somar, plural } from "./finPriv.js";
import { xlsx, csv, baixar, imprimir } from "./finExport.js";
import { nomeCategoria } from "./FinCategorias.jsx";

const TIPOS = { fornecedor: "Fornecedor", cliente: "Cliente", ambos: "Fornecedor e cliente" };
const chave = (s) => (s || "").trim().toLowerCase();

// Escolher o fornecedor/cliente de uma conta e, se faltar, cadastrar ali mesmo
export function CampoPessoa({ fin, tipo, value, onChange }) {
  const quer = tipo === "pagar" ? "fornecedor" : "cliente";
  const lista = (fin.pessoas || []).filter(p => (p.ativo || p.id === value) && (p.tipo === "ambos" || p.tipo === quer));
  const [novo, setNovo] = useState(null); const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false);
  async function criar() {
    const nome = novo.trim(); if (!nome) return setErro("Digite o nome.");
    const ex = (fin.pessoas || []).find(p => chave(p.nome) === chave(nome));
    if (ex) { setNovo(null); return onChange({ pessoa_id: ex.id, pessoa: ex.nome }); }
    setBusy(true); setErro("");
    const { data, error } = await supabase.from("fin_pessoas").insert({ empresa_id: fin.empresa_id, nome, tipo: quer }).select().single();
    setBusy(false); if (error) return setErro(error.message);
    await fin.recarregar(); setNovo(null); onChange({ pessoa_id: data.id, pessoa: data.nome });
  }
  const trava = (e) => { if (e.key === "Enter") { e.preventDefault(); criar(); } };
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label>{tipo === "pagar" ? "Fornecedor (quem vai receber)" : "Cliente (quem vai pagar)"}
        <select value={value || ""} onChange={e => { const v = e.target.value; if (v === "__novo") { setErro(""); setNovo(""); } else { const p = lista.find(x => x.id === v); onChange({ pessoa_id: v || null, pessoa: p ? p.nome : "" }); } }}>
          <option value="">{tipo === "pagar" ? "Sem fornecedor" : "Sem cliente"}</option>
          {lista.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          <option value="__novo">+ Cadastrar {quer} novo…</option>
        </select>
      </label>
      {novo !== null && <div style={{ background: "#f5f8ff", border: "1px solid #c9d8ff", borderRadius: 10, padding: 10, display: "grid", gap: 6 }}>
        <label>Nome do {quer}<input autoFocus value={novo} onChange={e => setNovo(e.target.value)} onKeyDown={trava} /></label>
        {erro && <div className="err">{erro}</div>}
        <div className="row"><button type="button" className="btn sm primary" disabled={busy} onClick={criar}>{busy ? "Salvando..." : "Cadastrar e usar"}</button><button type="button" className="btn sm" onClick={() => setNovo(null)}>Cancelar</button></div>
      </div>}
    </div>
  );
}

// total pago e em aberto de cada cadastro (as contas ligadas pelo id ou, nas antigas, pelo nome)
function totais(fin) {
  const m = new Map();
  const g = (p) => { let r = m.get(p.id); if (!r) { r = { p, pagas: 0, pago: 0, aberto: 0, recebido: 0, areceber: 0 }; m.set(p.id, r); } return r; };
  const porNome = new Map((fin.pessoas || []).map(p => [chave(p.nome), p]));
  for (const x of fin.titulos) {
    const p = (x.pessoa_id && (fin.pessoas || []).find(q => q.id === x.pessoa_id)) || porNome.get(chave(x.pessoa)); if (!p) continue;
    const r = g(p);
    if (x.tipo === "pagar") { if (x.status === "pago") { r.pagas++; r.pago += Number(x.valor_baixa ?? x.valor); } else r.aberto += Number(x.valor); }
    else { if (x.status === "pago") r.recebido += Number(x.valor_baixa ?? x.valor); else r.areceber += Number(x.valor); }
  }
  return m;
}

export function Pessoas({ fin }) {
  const [f, setF] = useState("todos"); const [q, setQ] = useState(""); const [form, setForm] = useState(null); const [mescla, setMescla] = useState(null);
  const [erro, setErro] = useState(""); const [msg, setMsg] = useState(""); const [busy, setBusy] = useState(false);
  const tot = useMemo(() => totais(fin), [fin.titulos, fin.pessoas]); // eslint-disable-line
  const t = q.trim().toLowerCase();
  const lista = (fin.pessoas || []).filter(p => (f === "todos" || (f === "fornecedor" ? p.tipo !== "cliente" : p.tipo !== "fornecedor")) && (!t || p.nome.toLowerCase().includes(t))).sort((a, b) => a.nome.localeCompare(b.nome));
  const novo = () => { setErro(""); setForm({ nome: "", tipo: "fornecedor", documento: "", telefone: "", observacao: "" }); };
  const editar = (p) => { setErro(""); setForm({ id: p.id, nome: p.nome, tipo: p.tipo, documento: p.documento || "", telefone: p.telefone || "", observacao: p.observacao || "", ativo: p.ativo }); };
  async function salvar() {
    const nome = form.nome.trim(); if (!nome) return setErro("Informe o nome.");
    const dados = { nome, tipo: form.tipo, documento: form.documento.trim() || null, telefone: form.telefone.trim() || null, observacao: form.observacao.trim() || null };
    setBusy(true);
    let error;
    if (form.id) {
      ({ error } = await supabase.from("fin_pessoas").update(dados).eq("id", form.id));
      if (!error) await supabase.from("fin_titulos").update({ pessoa: nome }).eq("pessoa_id", form.id); // contas mostram o nome novo
    } else ({ error } = await supabase.from("fin_pessoas").insert({ ...dados, empresa_id: fin.empresa_id }));
    setBusy(false); if (error) return setErro(/duplicate|unique/i.test(error.message) ? "Já existe um cadastro com esse nome." : error.message);
    setForm(null); setMsg(form.id ? "Cadastro atualizado." : "Cadastro criado."); fin.recarregar();
  }
  async function alternarAtivo(p) { const { error } = await supabase.from("fin_pessoas").update({ ativo: !p.ativo }).eq("id", p.id); if (error) setMsg(error.message); else fin.recarregar(); }
  async function excluir(p) {
    const n = fin.titulos.filter(x => x.pessoa_id === p.id).length;
    if (!confirm(`Excluir “${p.nome}”?${n ? `\n\nAs ${n} contas dele continuam existindo, só ficam sem vínculo (o nome fica escrito nelas).` : ""}`)) return;
    const { error } = await supabase.from("fin_pessoas").delete().eq("id", p.id);
    if (error) setMsg(error.message); else { setMsg("Cadastro excluído."); fin.recarregar(); }
  }
  async function mesclar() {
    const de = mescla.de, para = (fin.pessoas || []).find(p => p.id === mescla.para); if (!para) return setErro("Escolha para quem juntar.");
    if (!confirm(`Juntar “${de.nome}” em “${para.nome}”? As contas passam para “${para.nome}” e “${de.nome}” é excluído. Não dá para desfazer.`)) return;
    setBusy(true);
    const a = await supabase.from("fin_titulos").update({ pessoa_id: para.id, pessoa: para.nome }).eq("pessoa_id", de.id);
    if (a.error) { setBusy(false); return setErro(a.error.message); }
    const b = await supabase.from("fin_pessoas").delete().eq("id", de.id);
    setBusy(false); if (b.error) return setErro(b.error.message);
    setMescla(null); setMsg(`“${de.nome}” foi juntado em “${para.nome}”.`); fin.recarregar();
  }
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", marginBottom: 8 }}>
        <div className="chips" style={{ margin: 0 }}>{[["todos", "Todos"], ["fornecedor", "Fornecedores"], ["cliente", "Clientes"]].map(([k, n]) => <button key={k} className={f === k ? "on" : ""} onClick={() => setF(k)}>{n}</button>)}</div>
        <button className="btn primary" onClick={novo}><Plus size={15} /> Novo cadastro</button>
      </div>
      {msg && <div className="alerta" role="status" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>OK</button></div>}
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar pelo nome" aria-label="Buscar" style={{ marginBottom: 8 }} />
      {lista.length === 0 && <p className="muted">{(fin.pessoas || []).length ? "Nenhum cadastro encontrado." : "Nenhum fornecedor ou cliente ainda. Clique em “Novo cadastro” (ou cadastre direto ao lançar uma conta)."}</p>}
      {lista.map(p => { const r = tot.get(p.id) || { pagas: 0, pago: 0, aberto: 0, recebido: 0, areceber: 0 }; return (
        <div key={p.id} className="item" style={{ opacity: p.ativo ? 1 : .55 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b>{p.nome}</b> <Pill c="cinza">{TIPOS[p.tipo]}</Pill>{!p.ativo && <> <Pill c="sem">inativo</Pill></>}
            <div className="muted">{[p.documento, p.telefone].filter(Boolean).join(" · ")}{p.observacao ? ` · ${p.observacao}` : ""}</div>
            <div className="muted">{p.tipo !== "cliente" && <>Pago: <b>{mv(r.pago)}</b>{r.aberto ? ` · a pagar ${mv(r.aberto)}` : ""}</>}{p.tipo === "ambos" ? " · " : ""}{p.tipo !== "fornecedor" && <>Recebido: <b>{mv(r.recebido)}</b>{r.areceber ? ` · a receber ${mv(r.areceber)}` : ""}</>}</div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <button className="btn sm" aria-label={`Editar ${p.nome}`} onClick={() => editar(p)}><Pencil size={14} /></button>
            <button className="btn sm" title="Juntar com outro cadastro" aria-label={`Juntar ${p.nome}`} onClick={() => { setErro(""); setMescla({ de: p, para: "" }); }}><Merge size={14} /></button>
            <button className="btn sm" onClick={() => alternarAtivo(p)}>{p.ativo ? "Inativar" : "Ativar"}</button>
            <button className="btn sm" aria-label={`Excluir ${p.nome}`} onClick={() => excluir(p)}><Trash2 size={14} /></button>
          </div>
        </div>); })}
      {form && <Modal titulo={form.id ? "Editar cadastro" : "Novo fornecedor ou cliente"} onClose={() => setForm(null)} onSubmit={salvar} erro={erro} busy={busy}>
        <label>Nome<input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} autoFocus /></label>
        <label>É<select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value })}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <div className="g2"><label>CNPJ / CPF (opcional)<input value={form.documento} onChange={e => setForm({ ...form, documento: e.target.value })} /></label><label>Telefone (opcional)<input value={form.telefone} onChange={e => setForm({ ...form, telefone: e.target.value })} /></label></div>
        <label>Observação (opcional)<input value={form.observacao} onChange={e => setForm({ ...form, observacao: e.target.value })} /></label>
      </Modal>}
      {mescla && <Modal titulo={`Juntar “${mescla.de.nome}”`} onClose={() => setMescla(null)} onSubmit={mesclar} erro={erro} busy={busy} salvar="Juntar">
        <div className="muted">Use quando o mesmo fornecedor foi cadastrado com dois nomes (ex.: “CEL MOVEIS” e “CELMOVEIS”). Todas as contas de “{mescla.de.nome}” passam para o cadastro que você escolher.</div>
        <label>Juntar em<select value={mescla.para} onChange={e => setMescla({ ...mescla, para: e.target.value })}><option value="">— escolha —</option>{(fin.pessoas || []).filter(p => p.id !== mescla.de.id).sort((a, b) => a.nome.localeCompare(b.nome)).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
      </Modal>}
    </div>
  );
}

// ---------- Gastos por fornecedor ----------
const PER = [["mes", "Este mês"], ["mesant", "Mês passado"], ["3m", "Últimos 3 meses"], ["ano", "Este ano"], ["tudo", "Tudo"], ["custom", "Escolher datas"]];
function intervalo(per, de, ate) {
  const h = hoje(), ini = h.slice(0, 7) + "-01";
  if (per === "mes") return [ini, h];
  if (per === "mesant") { const d = new Date(h.slice(0, 4), Number(h.slice(5, 7)) - 2, 1), a = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; return [a + "-01", addDias(ini, -1)]; }
  if (per === "3m") { const d = new Date(h.slice(0, 4), Number(h.slice(5, 7)) - 3, 1); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`, h]; }
  if (per === "ano") return [h.slice(0, 4) + "-01-01", h];
  if (per === "custom") return [de || "0000-01-01", ate || "9999-12-31"];
  return ["0000-01-01", "9999-12-31"];
}

export function GastosFornecedor({ fin }) {
  const h = hoje(); const [per, setPer] = useState("mes"); const [de, setDe] = useState(h.slice(0, 7) + "-01"); const [ate, setAte] = useState(h);
  const [aberto, setAberto] = useState(new Set()); const [cat, setCat] = useState("");
  const [ini, fim] = intervalo(per, de, ate);
  const base = useMemo(() => {
    const m = new Map(); const porNome = new Map((fin.pessoas || []).map(p => [chave(p.nome), p]));
    const quem = (id, nome) => { const p = (id && (fin.pessoas || []).find(q => q.id === id)) || porNome.get(chave(nome)); return p ? { k: p.id, nome: p.nome } : { k: "n:" + chave(nome), nome: (nome || "").trim() || "(sem fornecedor)" }; };
    const g = (w) => m.get(w.k) || (m.set(w.k, { ...w, itens: [], pago: 0, aberto: 0, qtd: 0 }), m.get(w.k));
    for (const x of fin.titulos) {
      if (x.tipo !== "pagar") continue;
      if (cat && x.categoria_id !== cat) continue;
      const r = g(quem(x.pessoa_id, x.pessoa));
      if (x.status === "pago") { if (x.data_baixa >= ini && x.data_baixa <= fim) { const v = Number(x.valor_baixa ?? x.valor); r.pago += v; r.qtd++; r.itens.push({ id: x.id, data: x.data_baixa, desc: x.descricao, cat: nomeCategoria(fin, x), valor: v }); } }
      else r.aberto += Number(x.valor);
    }
    if (!cat) for (const c of fin.cheques || []) { // cheque emitido já compensado também é gasto
      if (c.tipo !== "emitido" || c.status !== "compensado" || c.titulo_id || !c.data_compensacao || c.data_compensacao < ini || c.data_compensacao > fim) continue;
      const r = g(quem(null, c.pessoa)); const v = Number(c.valor); r.pago += v; r.qtd++; r.itens.push({ id: "c" + c.id, data: c.data_compensacao, desc: `Cheque ${c.numero || ""}`.trim(), cat: "", valor: v });
    }
    return [...m.values()].filter(r => r.pago > 0 || r.aberto > 0).sort((a, b) => b.pago - a.pago || b.aberto - a.aberto);
  }, [fin.titulos, fin.pessoas, fin.cheques, fin.categorias, ini, fim, cat]); // eslint-disable-line
  const total = somar(base, "pago"), totAb = somar(base, "aberto"), maior = base[0]?.pago || 0;
  const nomePer = per === "custom" ? `${fmtData(ini)} a ${fmtData(fim)}` : PER.find(x => x[0] === per)[1].toLowerCase();
  const tabela = { titulo: `Gastos por fornecedor — ${nomePer}`, colunas: [{ n: "Fornecedor", tipo: "texto" }, { n: "Pagamentos", tipo: "texto" }, { n: "Total pago", tipo: "moeda" }, { n: "% do total", tipo: "texto" }, { n: "A pagar (em aberto)", tipo: "moeda" }],
    linhas: base.map(r => [r.nome, String(r.qtd), r.pago, total ? Math.round(r.pago / total * 100) + "%" : "", r.aberto]), total: ["Total", String(base.reduce((s, r) => s + r.qtd, 0)), total, "", totAb] };
  const alternar = (k) => { const s = new Set(aberto); s.has(k) ? s.delete(k) : s.add(k); setAberto(s); };
  const grupos = fin.grupos.filter(g => g.tipo === "pagar");
  const col = { width: 112, textAlign: "right", flex: "none" };
  return (
    <div>
      <div className="chips">{PER.map(([k, n]) => <button key={k} className={per === k ? "on" : ""} onClick={() => setPer(k)}>{n}</button>)}</div>
      <div className="row" style={{ flexWrap: "wrap", marginBottom: 8 }}>
        {per === "custom" && <><label>De<input type="date" value={de} onChange={e => setDe(e.target.value)} /></label><label>Até<input type="date" value={ate} onChange={e => setAte(e.target.value)} /></label></>}
        <label style={{ minWidth: 200 }}>Categoria<select value={cat} onChange={e => setCat(e.target.value)}><option value="">Todas</option>{grupos.map(g => <optgroup key={g.id} label={g.nome}>{fin.categorias.filter(c => c.grupo_id === g.id).map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}</optgroup>)}</select></label>
      </div>
      <div className="kpis">
        <Kpi t="Total pago" v={mv(total)} s={nomePer} c="verm" />
        <Kpi t="Fornecedores pagos" v={String(base.filter(r => r.pago > 0).length)} s={base[0] && base[0].pago > 0 ? `maior: ${base[0].nome}` : ""} />
        <Kpi t="A pagar (em aberto)" v={mv(totAb)} s="de todos os períodos" />
      </div>
      <div className="row" style={{ margin: "8px 0", justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button className="btn sm" disabled={!base.length} onClick={() => baixar(xlsx(tabela), `gastos-por-fornecedor-${h}.xlsx`)}><FileSpreadsheet size={14} /> Excel</button>
        <button className="btn sm" disabled={!base.length} onClick={() => baixar(csv(tabela), `gastos-por-fornecedor-${h}.csv`)}><Download size={14} /> CSV</button>
        <button className="btn sm" disabled={!base.length} onClick={() => imprimir(tabela, nomePer)}><Printer size={14} /> PDF</button>
      </div>
      {base.length === 0 ? <p className="muted">Nenhum pagamento neste período. Os gastos aparecem quando você dá baixa em uma conta a pagar.</p> : <div style={{ overflowX: "auto" }}><div style={{ minWidth: 560 }}>
        <div className="row muted" style={{ fontSize: 13, gap: 10, padding: "0 4px" }}><span style={{ flex: 1 }}>Fornecedor</span><span style={col}>Total pago</span><span style={col}>% do total</span><span style={col}>A pagar</span></div>
        {base.map(r => { const ab = aberto.has(r.k); return (
          <div key={r.k} style={{ borderTop: "1px solid #eef1f8" }}>
            <button type="button" onClick={() => alternar(r.k)} aria-expanded={ab} style={{ all: "unset", display: "flex", alignItems: "center", gap: 10, width: "100%", boxSizing: "border-box", padding: "9px 4px", cursor: "pointer" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>{ab ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{r.nome}<span className="muted" style={{ fontWeight: 400 }}>· {plural(r.qtd, "pagamento", "pagamentos")}</span></span>
                <span style={{ display: "block", height: 6, borderRadius: 4, background: "#eef1f8", margin: "4px 0 0 21px" }}><span style={{ display: "block", height: 6, borderRadius: 4, background: "#ef4444", width: maior ? `${Math.max(2, r.pago / maior * 100)}%` : 0 }} /></span>
              </span>
              <span style={{ ...col, fontWeight: 700 }}>{mv(r.pago)}</span><span style={col}>{total ? Math.round(r.pago / total * 100) + "%" : ""}</span><span style={col}>{r.aberto ? mv(r.aberto) : "—"}</span></button>
            {ab && r.itens.slice().sort((a, b) => b.data.localeCompare(a.data)).map(i => <div key={i.id} className="row" style={{ gap: 10, padding: "4px 4px 4px 26px", fontSize: 14 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{i.desc}<span className="muted"> · {fmtData(i.data)}{i.cat ? ` · ${i.cat}` : ""}</span></span><span style={col}>{mv(i.valor)}</span><span style={col} /><span style={col} /></div>)}
          </div>); })}
        <div className="row" style={{ gap: 10, padding: "10px 4px", background: "#0d9488", color: "#fff", borderRadius: 8, marginTop: 8, fontWeight: 700 }}><span style={{ flex: 1 }}>Total</span><span style={col}>{mv(total)}</span><span style={col} /><span style={col}>{mv(totAb)}</span></div>
      </div></div>}
    </div>
  );
}
