import { useMemo, useState } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { Kpi, Pill, Modal, parseMoney, fmtData, hoje, diasEntre, addDias } from "./rhLib.jsx";
import { mv, somar, plural } from "./finPriv.js";

const ST = {
  carteira: { n: "Em carteira", cls: "amar" }, depositado: { n: "Depositado", cls: "amar" }, emitido: { n: "Emitido", cls: "amar" },
  compensado: { n: "Compensado", cls: "ok" }, devolvido: { n: "Devolvido", cls: "falta" }, repassado: { n: "Repassado", cls: "cinza" }, cancelado: { n: "Cancelado", cls: "cinza" },
};
const ABERTOS = ["carteira", "depositado", "emitido"];
const FILTROS = [["abertos", "Em aberto"], ["recebido", "Recebidos"], ["emitido", "Emitidos"], ["compensado", "Compensados"], ["devolvido", "Devolvidos"], ["todos", "Todos"]];

export default function Cheques({ fin }) {
  const h = hoje(); const ativas = fin.contas.filter(c => c.ativa);
  const [filtro, setFiltro] = useState("abertos"); const [q, setQ] = useState(""); const [form, setForm] = useState(null); const [comp, setComp] = useState(null);
  const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const todos = fin.cheques;
  const lista = useMemo(() => {
    let l = todos.filter(c => filtro === "todos" || (filtro === "abertos" ? ABERTOS.includes(c.status) : filtro === "recebido" || filtro === "emitido" ? c.tipo === filtro : filtro === "compensado" ? c.status === "compensado" : c.status === "devolvido"));
    const t = q.trim().toLowerCase(); if (t) l = l.filter(c => [c.numero, c.banco, c.pessoa, c.observacao].some(v => (v || "").toLowerCase().includes(t)));
    return l.sort((a, b) => (a.bom_para || "9999").localeCompare(b.bom_para || "9999") || b.created_at.localeCompare(a.created_at));
  }, [todos, filtro, q]);
  const aberto = todos.filter(c => ABERTOS.includes(c.status));
  const cart = aberto.filter(c => c.status === "carteira"), dep = aberto.filter(c => c.status === "depositado"), emit = aberto.filter(c => c.tipo === "emitido"), dev = todos.filter(c => c.status === "devolvido");
  const venc7 = aberto.filter(c => c.bom_para && c.bom_para <= addDias(h, 7));
  const nomeTit = (id) => { const t = fin.titulos.find(x => x.id === id); return t ? t.descricao : ""; };

  async function rodar(fn, ok) { setBusy(true); const { error } = await fn(); setBusy(false); if (error) { setMsg(error.message); return false; } setMsg(ok); fin.recarregar(); return true; }
  const mudar = (c, status, ok) => rodar(() => supabase.from("fin_cheques").update({ status }).eq("id", c.id), ok);

  function novo(tipo) { setErro(""); setForm({ tipo, numero: "", banco: "", pessoa: "", valor: "", emissao: h, bom: h, titulo: "", obs: "" }); }
  function editar(c) { setErro(""); setForm({ id: c.id, tipo: c.tipo, numero: c.numero || "", banco: c.banco || "", pessoa: c.pessoa || "", valor: String(c.valor).replace(".", ","), emissao: c.data_emissao || "", bom: c.bom_para || "", titulo: c.titulo_id || "", obs: c.observacao || "" }); }
  const titulosOpcao = form ? fin.titulos.filter(x => x.tipo === (form.tipo === "recebido" ? "receber" : "pagar") && (x.status === "aberto" || x.id === form.titulo)) : [];
  function escolherTitulo(id) {
    const x = fin.titulos.find(t => t.id === id); if (!x) return setForm({ ...form, titulo: "" });
    setForm({ ...form, titulo: id, pessoa: form.pessoa || x.pessoa || "", valor: form.valor || String(x.valor).replace(".", ","), bom: form.bom || x.vencimento || "" });
  }
  async function salvar() {
    const valor = parseMoney(form.valor || ""); if (!valor || valor <= 0) return setErro("Informe o valor do cheque.");
    const base = { numero: form.numero.trim() || null, banco: form.banco.trim() || null, pessoa: form.pessoa.trim() || null, valor, data_emissao: form.emissao || null, bom_para: form.bom || null, titulo_id: form.titulo || null, observacao: form.obs.trim() || null };
    setBusy(true);
    const { error } = form.id ? await supabase.from("fin_cheques").update(base).eq("id", form.id) : await supabase.from("fin_cheques").insert({ ...base, empresa_id: fin.empresa_id, tipo: form.tipo, status: form.tipo === "recebido" ? "carteira" : "emitido" });
    setBusy(false); if (error) return setErro(error.message);
    setForm(null); setMsg(form.id ? "Cheque atualizado." : "Cheque cadastrado."); fin.recarregar();
  }
  function abrirComp(c) { if (!ativas.length) return setMsg("Cadastre uma conta em “Contas e saldos” antes de compensar."); setErro(""); setComp({ c, conta: c.conta_id || ativas[0].id, data: c.bom_para && c.bom_para <= h ? c.bom_para : h }); }
  async function compensar() {
    setBusy(true); const { error } = await supabase.rpc("fin_cheque_compensar", { p_cheque: comp.c.id, p_conta: comp.conta, p_data: comp.data }); setBusy(false);
    if (error) return setErro(error.message);
    setMsg(`Cheque compensado: ${comp.c.tipo === "recebido" ? "entrou em" : "saiu de"} ${fin.contas.find(c => c.id === comp.conta)?.nome}. Saldo atualizado.`); setComp(null); fin.recarregar();
  }
  async function desfazer(c) { if (!confirm(`Desfazer a compensação do cheque ${c.numero || ""} (${mv(c.valor)})? O saldo volta ao que era.`)) return; await rodar(() => supabase.rpc("fin_cheque_desfazer", { p_cheque: c.id }), "Compensação desfeita. O cheque voltou para em aberto."); }
  async function excluir(c) { if (!confirm(`Excluir o cheque ${c.numero || ""} de ${c.pessoa || "sem nome"} (${mv(c.valor)})?`)) return; await rodar(() => supabase.from("fin_cheques").delete().eq("id", c.id), "Cheque excluído."); }

  const prazo = (c) => { if (!c.bom_para || !ABERTOS.includes(c.status)) return null; const d = diasEntre(h, c.bom_para); return d < 0 ? { cls: "falta", t: `Passou há ${plural(-d, "dia", "dias")}` } : d === 0 ? { cls: "amar", t: "Bom para hoje" } : { cls: d <= 7 ? "amar" : "cinza", t: `Bom para ${fmtData(c.bom_para)}` }; };
  return (
    <div>
      <div className="kpis">
        <Kpi t="Em carteira" v={mv(somar(cart))} s={plural(cart.length, "cheque", "cheques")} />
        <Kpi t="Depositados" v={mv(somar(dep))} s="esperando compensar" />
        <Kpi t="Emitidos em aberto" v={mv(somar(emit))} s={plural(emit.length, "cheque", "cheques")} />
        <Kpi t="Vencem em 7 dias" v={mv(somar(venc7))} s={plural(venc7.length, "cheque", "cheques")} c={venc7.length ? "amar" : ""} />
        <Kpi t="Devolvidos" v={mv(somar(dev))} s={plural(dev.length, "cheque", "cheques")} c={dev.length ? "verm" : ""} />
      </div>
      {msg && <div className="alerta" role="status"><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <div className="row" style={{ marginBottom: 10, flexWrap: "wrap" }}>
        <button className="btn primary" onClick={() => novo("recebido")}><Plus size={14} /> Cheque recebido</button>
        <button className="btn" onClick={() => novo("emitido")}><Plus size={14} /> Cheque emitido</button>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar número, banco ou nome" aria-label="Buscar" style={{ flex: 1, minWidth: 200 }} />
      </div>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>O cheque só mexe no saldo quando é <b>compensado</b>. Enquanto isso ele aparece no fluxo projetado na data “bom para”. Se o cheque paga uma conta a pagar ou a receber, ligue os dois: ao compensar, a conta recebe a baixa sozinha.</p>
      <div className="chips">{FILTROS.map(([k, n]) => <button key={k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{n}</button>)}</div>
      {lista.length === 0 && <p className="muted">Nenhum cheque nesta lista.</p>}
      {lista.map(c => { const p = prazo(c), s = ST[c.status]; return (
        <div className="item" key={c.id}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <b>{c.tipo === "recebido" ? "Recebido de " : "Emitido para "}{c.pessoa || "sem nome"}</b> <Pill cls={s.cls}>{s.n}</Pill> {p && <Pill cls={p.cls}>{p.t}</Pill>}
            <div className="muted">{c.numero ? `Nº ${c.numero}` : "Sem número"}{c.banco ? ` · ${c.banco}` : ""}{c.data_emissao ? ` · emitido ${fmtData(c.data_emissao)}` : ""}{c.titulo_id ? ` · paga “${nomeTit(c.titulo_id)}”` : ""}{c.status === "compensado" ? ` · compensado ${fmtData(c.data_compensacao)} em ${fin.contas.find(x => x.id === c.conta_id)?.nome || "conta"}` : ""}{c.observacao ? ` · ${c.observacao}` : ""}</div>
          </div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <b style={{ fontSize: 16, marginRight: 4 }}>{mv(c.valor)}</b>
            {ABERTOS.includes(c.status) && <button className="btn sm primary" disabled={busy} onClick={() => abrirComp(c)}>Compensar</button>}
            {c.status === "carteira" && <><button className="btn sm" disabled={busy} onClick={() => mudar(c, "depositado", "Marcado como depositado.")}>Depositei</button><button className="btn sm" disabled={busy} onClick={() => mudar(c, "repassado", "Marcado como repassado.")}>Repassei</button></>}
            {c.status === "depositado" && <button className="btn sm" disabled={busy} onClick={() => mudar(c, "carteira", "Voltou para a carteira.")}>Voltar p/ carteira</button>}
            {ABERTOS.includes(c.status) && <button className="btn sm" disabled={busy} onClick={() => mudar(c, "devolvido", "Marcado como devolvido.")}>Devolvido</button>}
            {c.status === "emitido" && <button className="btn sm" disabled={busy} onClick={() => mudar(c, "cancelado", "Cheque cancelado.")}>Cancelar</button>}
            {["devolvido", "repassado", "cancelado"].includes(c.status) && <button className="btn sm" disabled={busy} onClick={() => mudar(c, c.tipo === "recebido" ? "carteira" : "emitido", "Cheque reaberto.")}>Reabrir</button>}
            {c.status === "compensado" && <button className="btn sm" disabled={busy} onClick={() => desfazer(c)}>Desfazer compensação</button>}
            {c.status !== "compensado" && <><button className="btn sm" aria-label="Editar" onClick={() => editar(c)}><Pencil size={14} /></button><button className="btn sm" aria-label="Excluir" onClick={() => excluir(c)}><Trash2 size={14} /></button></>}
          </div>
        </div>); })}

      {form && <Modal titulo={form.id ? "Editar cheque" : form.tipo === "recebido" ? "Cheque recebido" : "Cheque emitido"} onClose={() => setForm(null)} onSubmit={salvar} erro={erro} busy={busy}>
        <div className="g2"><label>Número<input value={form.numero} maxLength={20} onChange={e => setForm({ ...form, numero: e.target.value })} autoFocus /></label><label>Banco<input value={form.banco} maxLength={40} onChange={e => setForm({ ...form, banco: e.target.value })} /></label></div>
        <label>{form.tipo === "recebido" ? "Quem entregou o cheque" : "Para quem foi emitido"}<input value={form.pessoa} maxLength={80} onChange={e => setForm({ ...form, pessoa: e.target.value })} /></label>
        <div className="g2"><label>Valor (R$)<input inputMode="decimal" value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></label><label>Bom para (data)<input type="date" value={form.bom} onChange={e => setForm({ ...form, bom: e.target.value })} /></label></div>
        <label>Data de emissão<input type="date" value={form.emissao} onChange={e => setForm({ ...form, emissao: e.target.value })} /></label>
        <label>Paga qual conta? (opcional)<select value={form.titulo} onChange={e => escolherTitulo(e.target.value)}><option value="">Nenhuma (cheque avulso)</option>
          {titulosOpcao.map(x => <option key={x.id} value={x.id}>{x.descricao}{x.pessoa ? ` — ${x.pessoa}` : ""} — {mv(x.valor)}{x.vencimento ? ` — vence ${fmtData(x.vencimento)}` : ""}</option>)}</select></label>
        <label>Observação (opcional)<input value={form.obs} maxLength={300} onChange={e => setForm({ ...form, obs: e.target.value })} /></label>
      </Modal>}
      {comp && <Modal titulo="Compensar cheque" onClose={() => setComp(null)} onSubmit={compensar} erro={erro} busy={busy} salvar="Compensar">
        <div className="muted">Cheque {comp.c.numero || ""} {comp.c.tipo === "recebido" ? "de" : "para"} {comp.c.pessoa || "sem nome"} · <b>{mv(comp.c.valor)}</b>{comp.c.titulo_id ? ` · dá baixa em “${nomeTit(comp.c.titulo_id)}”` : ""}</div>
        <label>{comp.c.tipo === "recebido" ? "Entrou em qual conta?" : "Saiu de qual conta?"}<select value={comp.conta} onChange={e => setComp({ ...comp, conta: e.target.value })}>{ativas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <label>Data da compensação<input type="date" value={comp.data} onChange={e => setComp({ ...comp, data: e.target.value })} /></label>
      </Modal>}
    </div>
  );
}
