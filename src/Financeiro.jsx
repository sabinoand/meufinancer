import { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Plus, Pencil, Trash2, FileText, Wallet, Landmark, PiggyBank, Banknote, ListOrdered } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { mv, definirOculto, lerOculto, gravarOculto, expandirTitulos, nContas } from "./finPriv.js";
import { Estilos, Kpi, Pill, Modal, parseMoney, fmtData, hoje, diasEntre, addMeses, buscarTudo } from "./rhLib.jsx";
import { tituloSecao } from "./secoes.js";
import { CampoPessoa, Pessoas, GastosFornecedor } from "./FinPessoas.jsx";
import { Categorias, Resultado, Repeticoes, CampoCategoria, nomeCategoria } from "./FinCategorias.jsx";
import { Movimentacoes, Fluxo, Conciliar, Exportar } from "./FinMais.jsx";
import { Indicadores, Duplicatas } from "./FinPaineis.jsx";
import Cheques from "./FinCheques.jsx";
import Relatorio from "./FinRelatorio.jsx";

const TIPOS_CONTA = { banco: "Banco", caixa: "Dinheiro vivo (caixa)", cheque: "Cheques em mãos", poupanca: "Poupança / reserva", outro: "Outro" };
const FORMAS = { dinheiro: "Dinheiro", pix: "Pix", cartao: "Cartão", cheque: "Cheque", outro: "Outro" };
const ICONE = { banco: Landmark, caixa: Banknote, cheque: FileText, poupanca: PiggyBank, outro: Wallet };
const R = { // textos de cada lado
  pagar: { titulo: "Contas a pagar", novo: "Nova conta a pagar", acao: "Pagar", feito: "Paga", feitoPl: "Pagas", pessoa: "Fornecedor (quem vai receber)", sinal: "−", cor: "verm" },
  receber: { titulo: "Contas a receber", novo: "Nova conta a receber", acao: "Receber", feito: "Recebida", feitoPl: "Recebidas", pessoa: "Cliente (quem vai pagar)", sinal: "+", cor: "verd" },
};
const soma = (l, k = "valor") => l.reduce((s, x) => s + Number(x[k] || 0), 0);
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

function useFin(perfil) {
  const [d, setD] = useState(null); const [erro, setErro] = useState("");
  const carregar = useCallback(async () => {
    try {
      if (perfil.papel === "fornecedor") await supabase.rpc("fin_gerar_recorrencias", { p_dias: 90 }); // cria as contas que se repetem (quinzena, 5º dia útil...)
      const [contas, titulos, saldos, grupos, categorias, recorrencias, movimentos, cheques, pessoas] = await Promise.all([
        buscarTudo(() => supabase.from("fin_contas").select("*").order("nome")),
        buscarTudo(() => supabase.from("fin_titulos").select("*").order("vencimento").order("created_at")),
        buscarTudo(() => supabase.from("fin_saldos").select("*")),
        buscarTudo(() => supabase.from("fin_grupos").select("*").order("nome")),
        buscarTudo(() => supabase.from("fin_categorias").select("*").order("nome")),
        buscarTudo(() => supabase.from("fin_recorrencias").select("*").order("descricao")),
        buscarTudo(() => supabase.from("fin_movimentos").select("*").order("data", { ascending: false }).order("created_at", { ascending: false })),
        buscarTudo(() => supabase.from("fin_cheques").select("*").order("created_at", { ascending: false })),
        buscarTudo(() => supabase.from("fin_pessoas").select("*").order("nome")),
      ]);
      const ex = expandirTitulos(titulos, cheques); setD({ contas, titulos, titulosEf: ex.ef, efPor: ex.por, grupos, categorias, recorrencias, movimentos, cheques, pessoas, saldo: new Map(saldos.map(s => [s.conta_id, Number(s.saldo)])) }); setErro("");
    } catch (e) { setErro(e.message || "Erro ao carregar."); }
  }, [perfil.papel]);
  useEffect(() => { carregar(); }, [carregar]);
  return { ...(d || {}), carregado: !!d, erro, recarregar: carregar, empresa_id: perfil.empresa_id };
}

export default function Financeiro({ perfil, secao, irPara }) {
  const fin = useFin(perfil);
  const sec = secao || "visao";
  const [oculto, setOculto] = useState(lerOculto); definirOculto(oculto);
  if (!fin.carregado) return <div className="card"><Estilos /><span className="muted">{fin.erro ? "" : "Carregando..."}</span>{fin.erro && <div className="err">{fin.erro}</div>}</div>;
  const p = { fin, irPara };
  return (
    <div className="card">
      <Estilos />
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <h1 style={{ margin: 0 }}>{tituloSecao("financeiro", sec)}</h1>
        <button className="btn sm" aria-pressed={oculto} aria-label={oculto ? "Mostrar valores" : "Ocultar valores"} title={oculto ? "Mostrar valores" : "Ocultar valores"} onClick={() => { gravarOculto(!oculto); setOculto(!oculto); }}>{oculto ? <EyeOff size={16} /> : <Eye size={16} />} {oculto ? "Mostrar valores" : "Ocultar valores"}</button>
      </div>
      {sec === "visao" && <Visao {...p} />}
      {(sec === "pagar" || sec === "receber") && <Titulos key={sec} {...p} tipo={sec} />}
      {sec === "contas" && <Contas {...p} />}
      {sec === "resultado" && <Resultado {...p} />}
      {sec === "categorias" && <Categorias {...p} />}
      {sec === "repeticoes" && <Repeticoes {...p} />}
      {sec === "indicadores" && <Indicadores {...p} />}
      {sec === "duplicatas" && <Duplicatas {...p} />}
      {sec === "pessoas" && <Pessoas {...p} />}
      {sec === "gastos" && <GastosFornecedor {...p} />}
      {sec === "cheques" && <Cheques {...p} />}
      {sec === "movimentos" && <Movimentacoes {...p} />}
      {sec === "fluxo" && <Fluxo {...p} />}
      {sec === "conciliar" && <Conciliar {...p} />}
      {sec === "relatorio" && <Relatorio {...p} />}
      {sec === "exportar" && <Exportar {...p} />}
    </div>
  );
}

// ---------- Visão geral ----------
function Visao({ fin, irPara }) {
  const h = hoje();
  const ativas = fin.contas.filter(c => c.ativa), inativasComSaldo = fin.contas.filter(c => !c.ativa && Math.abs(fin.saldo.get(c.id) || 0) > 0.004);
  const mostradas = [...ativas, ...inativasComSaldo];
  const total = mostradas.reduce((s, c) => s + (fin.saldo.get(c.id) || 0), 0);
  const ab = (t) => fin.titulosEf.filter(x => x.tipo === t);
  const pagar = ab("pagar"), receber = ab("receber");
  const venc = (l) => l.filter(x => x.vencimento < h);
  const prox = (l, n) => l.filter(x => x.vencimento >= h && diasEntre(h, x.vencimento) <= n).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const previsto = total + soma(receber) - soma(pagar);
  return (
    <div>
      {fin.contas.length === 0 && <div className="alerta"><span>Comece cadastrando onde está o seu dinheiro (banco, caixa, poupança...).</span><button className="btn sm primary" onClick={() => irPara && irPara("contas")}>Cadastrar conta</button></div>}
      <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
        <Kpi t="Saldo total" v={mv(total)} s={mostradas.length ? `somando ${plural(mostradas.length, "conta", "contas")}` : "nenhuma conta ainda"} c={total < 0 ? "verm" : "verd"} />
      </div>
      {mostradas.length > 0 && <>
        <h3 style={{ margin: "4px 0 8px", fontSize: 15 }}>Saldo de cada conta</h3>
        <div className="kpis">
          {mostradas.map(c => { const s = fin.saldo.get(c.id) || 0; const I = ICONE[c.tipo] || Wallet; return (
            <div key={c.id} className={"kpi " + (s < 0 ? "verm" : "")} style={{ cursor: "pointer" }} onClick={() => irPara && irPara("contas")}>
              <div className="t" style={{ display: "flex", alignItems: "center", gap: 6 }}><I size={14} /> {c.nome}{!c.ativa && " (inativa)"}</div>
              <div className="v">{mv(s)}</div><div className="s">{TIPOS_CONTA[c.tipo]}</div>
            </div>); })}
        </div></>}
      <h3 style={{ margin: "14px 0 8px", fontSize: 15 }}>O que vem pela frente</h3>
      <div className="kpis">
        <Kpi t="A pagar (em aberto)" v={mv(soma(pagar))} s={plural(nContas(pagar), "conta", "contas")} />
        <Kpi t="Vencidas a pagar" v={mv(soma(venc(pagar)))} s={plural(nContas(venc(pagar)), "conta", "contas")} c={venc(pagar).length ? "verm" : ""} />
        <Kpi t="A receber (em aberto)" v={mv(soma(receber))} s={plural(nContas(receber), "conta", "contas")} />
        <Kpi t="Atrasadas a receber" v={mv(soma(venc(receber)))} s={plural(nContas(venc(receber)), "conta", "contas")} c={venc(receber).length ? "amar" : ""} />
        <Kpi t="Saldo previsto" v={mv(previsto)} s="saldo + a receber − a pagar" c={previsto < 0 ? "verm" : ""} />
      </div>
      <div className="g2" style={{ alignItems: "start" }}>
        <Proximos titulo="Para pagar nos próximos 7 dias" lista={prox(pagar, 7)} tipo="pagar" irPara={irPara} />
        <Proximos titulo="Para receber nos próximos 7 dias" lista={prox(receber, 7)} tipo="receber" irPara={irPara} />
      </div>
    </div>
  );
}
function Proximos({ titulo, lista, tipo, irPara }) {
  const h = hoje();
  return (
    <div>
      <h3 style={{ margin: "6px 0 8px", fontSize: 15 }}>{titulo}</h3>
      {lista.length === 0 ? <p className="muted">Nada nos próximos 7 dias.</p> : lista.slice(0, 6).map(x => (
        <div className="item" key={x.id} style={{ marginBottom: 6 }}>
          <div><b>{x.descricao}{x.__cheque ? ` · cheque${x.__cheque.numero ? " nº " + x.__cheque.numero : ""}` : ""}</b><div className="muted">{x.vencimento === h ? "hoje" : fmtData(x.vencimento)}{x.pessoa ? ` · ${x.pessoa}` : ""}</div></div><b>{mv(x.valor)}</b>
        </div>))}
      {lista.length > 6 && <button className="btn sm" onClick={() => irPara && irPara(tipo)}>Ver todas ({lista.length})</button>}
    </div>
  );
}

// ---------- Contas a pagar / a receber ----------
function situacao(x, tipo, dataEf) {
  const h = hoje(), venc = dataEf !== undefined ? dataEf : x.vencimento;
  if (x.status === "pago") return { cls: "ok", txt: `${R[tipo].feito} em ${fmtData(x.data_baixa)}` };
  if (!venc) return { cls: "sem", txt: "Sem data" };
  const d = diasEntre(h, venc);
  if (d < 0) return { cls: "falta", txt: `Vencida há ${plural(-d, "dia", "dias")}` };
  if (d === 0) return { cls: "amar", txt: "Vence hoje" };
  if (d <= 7) return { cls: "amar", txt: `Vence em ${plural(d, "dia", "dias")}` };
  return { cls: "cinza", txt: "A vencer" };
}

function Titulos({ fin, tipo, irPara }) {
  const T = R[tipo], h = hoje(), mes = h.slice(0, 7);
  const [filtro, setFiltro] = useState("abertas"); const [q, setQ] = useState(""); const [fcat, setFcat] = useState("");
  const gruposT = fin.grupos.filter(g => g.tipo === tipo), nomeCat = (x) => nomeCategoria(fin, x);
  const [form, setForm] = useState(null); const [baixa, setBaixa] = useState(null); const [chqAberto, setChqAberto] = useState({}); const [comp, setComp] = useState(null);
  const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const todas = useMemo(() => fin.titulos.filter(x => x.tipo === tipo), [fin.titulos, tipo]);
  const abertas = todas.filter(x => x.status === "aberto"), feitas = todas.filter(x => x.status === "pago");
  // o que falta de cada conta aberta, por data (conta paga com cheque: um item por cheque em aberto)
  const itensDe = (x) => (fin.efPor && fin.efPor.get(x.id)) || [{ data: x.vencimento || null, valor: Number(x.valor) }];
  const itAb = abertas.flatMap(x => itensDe(x).map(i => ({ ...i, x })));
  const proxDe = (x) => itensDe(x).find(i => i.data) || null;
  const restante = (x) => itensDe(x).reduce((a, i) => a + i.valor, 0);
  const kpiMes = soma(feitas.filter(x => x.data_baixa.slice(0, 7) === mes), "valor_baixa");
  const FILTROS = [["abertas", "Em aberto"], ["vencidas", "Vencidas"], ["7", "Próximos 7 dias"], ["mes", "Vencem neste mês"], ["pagas", T.feitoPl], ["todas", "Todas"]];
  const lista = useMemo(() => {
    let l = todas;
    if (filtro === "abertas") l = abertas; else if (filtro === "vencidas") l = abertas.filter(x => itensDe(x).some(i => i.data && i.data < h));
    else if (filtro === "7") l = abertas.filter(x => itensDe(x).some(i => i.data && i.data >= h && diasEntre(h, i.data) <= 7));
    else if (filtro === "mes") l = abertas.filter(x => itensDe(x).some(i => (i.data || "").slice(0, 7) === mes)); else if (filtro === "pagas") l = feitas;
    if (fcat.startsWith("g:")) { const ids = new Set(fin.categorias.filter(c => c.grupo_id === fcat.slice(2)).map(c => c.id)); l = l.filter(x => ids.has(x.categoria_id)); }
    else if (fcat.startsWith("c:")) l = l.filter(x => x.categoria_id === fcat.slice(2)); else if (fcat === "sem") l = l.filter(x => !x.categoria_id);
    const t = q.trim().toLowerCase();
    if (t) l = l.filter(x => [x.descricao, x.pessoa, nomeCat(x), x.observacao].some(s => (s || "").toLowerCase().includes(t)));
    const V = (x) => x.status === "aberto" ? ((proxDe(x) || {}).data || "9999-12-31") : (x.vencimento || "9999-12-31");
    return l.slice().sort((a, b) => filtro === "pagas" ? b.data_baixa.localeCompare(a.data_baixa) : filtro === "todas" ? V(b).localeCompare(V(a)) : V(a).localeCompare(V(b)));
  }, [todas, filtro, q, fcat, fin.categorias, fin.efPor]); // eslint-disable-line
  const contasAtivas = fin.contas.filter(c => c.ativa);

  function novo() { setErro(""); setForm({ tipo, descricao: "", pessoa: "", pessoa_id: "", valor: "", vencimento: h, categoria_id: "", obs: "", modo: "uma", qtd: "2", cheque: false, chBanco: "", chPrimeiro: "", chQtd: "1", chItens: {} }); }
  function editar(x) { setErro(""); setForm({ id: x.id, tipo, pago: x.status === "pago", descricao: x.descricao, pessoa: x.pessoa || "", pessoa_id: x.pessoa_id || "", valor: String(x.valor).replace(".", ","), vencimento: x.vencimento || "", categoria_id: x.categoria_id || "", obs: x.observacao || "", modo: "uma", qtd: "1", conta_id: x.conta_id || "", forma: x.forma || "", data_baixa: x.data_baixa || "", valor_baixa: x.valor_baixa != null ? String(x.valor_baixa).replace(".", ",") : "" }); }
  const nChq = (form && !form.id) ? (form.modo === "uma" ? Math.max(1, Math.min(60, parseInt(form.chQtd, 10) || 1)) : Math.max(0, Math.min(120, parseInt(form.qtd, 10) || 0))) : 0;
  const incNum = (base, i) => { const m = /^(.*?)(\d+)$/.exec((base || "").trim()); if (!m) return i === 0 ? (base || "").trim() : ""; return m[1] + String(Number(m[2]) + i).padStart(m[2].length, "0"); };
  const chqLinhas = (valorTotal) => {
    const n = nChq, cent = Math.round(valorTotal * 100), b = n ? Math.floor(cent / n) : 0;
    return Array.from({ length: n }, (_, i) => {
      const it = form.chItens[i] || {};
      return { numero: it.numero != null ? it.numero : incNum(form.chPrimeiro, i), bom: it.bom != null ? it.bom : (form.vencimento ? addMeses(form.vencimento, i) : ""),
        valor: form.modo === "mensal" ? valorTotal : it.valor != null ? (parseMoney(it.valor) || 0) : (i === n - 1 ? cent - b * (n - 1) : b) / 100 };
    });
  };
  function setChq(i, campo, v) { setForm({ ...form, chItens: { ...form.chItens, [i]: { ...(form.chItens[i] || {}), [campo]: v } } }); }
  async function salvar() {
    const valor = parseMoney(form.valor || ""); const n = form.modo === "uma" ? 1 : parseInt(form.qtd, 10);
    if (!form.descricao.trim()) return setErro("Informe a descrição."); if (!valor || valor <= 0) return setErro("Informe o valor.");
    if (!form.vencimento && n > 1) return setErro("Informe o primeiro vencimento."); if (!n || n < 1 || n > 120) return setErro("Quantidade de vezes inválida (1 a 120).");
    const base = { descricao: form.descricao.trim(), pessoa: (form.pessoa || "").trim() || null, pessoa_id: form.pessoa_id || null, categoria_id: form.categoria_id || null, observacao: form.obs.trim() || null };
    setBusy(true); let error;
    if (form.id) {
      ({ error } = await supabase.from("fin_titulos").update({ ...base, vencimento: form.vencimento || null, ...(form.pago ? {} : { valor }) }).eq("id", form.id));
      if (!error && form.pago) {
        const orig = fin.titulos.find(q => q.id === form.id), vb = parseMoney(form.valor_baixa || "");
        if (!vb || vb <= 0 || !form.data_baixa || !form.conta_id) { setBusy(false); return setErro("Confira a conta, a data e o valor da baixa."); }
        if (orig && (orig.conta_id !== form.conta_id || (orig.forma || "") !== form.forma || orig.data_baixa !== form.data_baixa || Number(orig.valor_baixa) !== vb))
          ({ error } = await supabase.rpc("fin_mudar_baixa", { p_titulo: form.id, p_conta: form.conta_id, p_data: form.data_baixa, p_valor: vb, p_forma: form.forma || null }));
      }
    } else {
      const cent = Math.round(valor * 100), b = Math.floor(cent / n);
      const linhas = Array.from({ length: n }, (_, i) => ({
        ...base, empresa_id: fin.empresa_id, tipo, descricao: n > 1 ? `${base.descricao} (${i + 1}/${n})` : base.descricao,
        valor: form.modo === "parcelado" ? (i === n - 1 ? cent - b * (n - 1) : b) / 100 : valor, vencimento: form.vencimento ? addMeses(form.vencimento, i) : null,
      }));
      if (!form.cheque) ({ error } = await supabase.from("fin_titulos").insert(linhas));
      else {
        const cl = chqLinhas(valor);
        if (form.modo === "uma" && Math.round(cl.reduce((a, c) => a + c.valor, 0) * 100) !== Math.round(valor * 100)) { setBusy(false); return setErro(`Os cheques somam ${mv(cl.reduce((a, c) => a + c.valor, 0))}, mas a conta é de ${mv(valor)}. Ajuste os valores.`); }
        const r = await supabase.from("fin_titulos").insert(linhas).select("id,descricao"); error = r.error;
        if (!error) {
          const idPor = new Map((r.data || []).map(t => [t.descricao, t.id]));
          const chs = cl.map((c, i) => ({ empresa_id: fin.empresa_id, tipo: tipo === "pagar" ? "emitido" : "recebido", status: tipo === "pagar" ? "emitido" : "carteira",
            numero: (c.numero || "").trim() || null, banco: form.chBanco.trim() || null, pessoa: base.pessoa, valor: c.valor, data_emissao: h, bom_para: c.bom || null, titulo_id: idPor.get(linhas[form.modo === "uma" ? 0 : i].descricao) || null }));
          const r2 = await supabase.from("fin_cheques").insert(chs);
          if (r2.error) { setBusy(false); setForm(null); fin.recarregar(); return setMsg(`As contas foram lançadas, mas os cheques não: ${r2.error.message} Cadastre-os em Cheques.`); }
        }
      }
    }
    setBusy(false); if (error) return setErro(error.message);
    setForm(null); setMsg(form.id ? "Conta atualizada." : (n > 1 ? `${n} contas lançadas` : "Conta lançada") + (form.cheque ? ` com ${nChq > 1 ? nChq + " cheques cadastrados" : "o cheque cadastrado"}.` : ".")); fin.recarregar();
  }
  function abrirBaixa(x) {
    setErro("");
    if (!contasAtivas.length) return setMsg("Cadastre uma conta (banco ou caixa) em “Contas e saldos” antes de dar baixa.");
    const ultima = [...feitas].sort((a, b) => b.data_baixa.localeCompare(a.data_baixa))[0];
    const conta = contasAtivas.find(c => ultima && c.id === ultima.conta_id) || contasAtivas[0];
    setBaixa({ x, conta_id: conta.id, data: h, valor: String(x.valor).replace(".", ","), forma: (ultima && ultima.forma) || "pix" });
  }
  function abrirComp(c, x) {
    if (!contasAtivas.length) return setMsg("Cadastre uma conta (banco ou caixa) em “Contas e saldos” antes de dar baixa.");
    setErro(""); const ultima = [...feitas].sort((a, b) => b.data_baixa.localeCompare(a.data_baixa))[0];
    setComp({ c, x, conta: (contasAtivas.find(k => ultima && k.id === ultima.conta_id) || contasAtivas[0]).id, data: c.bom_para && c.bom_para <= h ? c.bom_para : h });
  }
  async function compensar() {
    setBusy(true); const { error } = await supabase.rpc("fin_cheque_compensar", { p_cheque: comp.c.id, p_conta: comp.conta, p_data: comp.data }); setBusy(false);
    if (error) return setErro(error.message);
    const resta = (fin.efPor.get(comp.x.id) || []).length - 1;
    setMsg(`Cheque ${comp.c.numero ? "nº " + comp.c.numero + " " : ""}baixado: ${mv(comp.c.valor)} ${tipo === "pagar" ? "saíram de" : "entraram em"} ${fin.contas.find(k => k.id === comp.conta)?.nome}.${resta > 0 ? ` Ainda faltam ${resta} para fechar a conta.` : " A conta foi paga."}`); setComp(null); fin.recarregar();
  }
  async function desfazerCheque(c) {
    if (!confirm(`Desfazer a baixa do cheque ${c.numero || ""} (${mv(c.valor)})? O saldo volta ao que era.`)) return;
    setBusy(true); const { error } = await supabase.rpc("fin_cheque_desfazer", { p_cheque: c.id }); setBusy(false);
    if (error) return setMsg(error.message); setMsg("Baixa do cheque desfeita."); fin.recarregar();
  }
  async function confirmarBaixa() {
    const v = parseMoney(baixa.valor || ""); if (!v || v <= 0) return setErro("Informe o valor."); if (!baixa.data) return setErro("Informe a data.");
    setBusy(true);
    const { error } = await supabase.rpc("fin_baixar", { p_titulo: baixa.x.id, p_conta: baixa.conta_id, p_data: baixa.data, p_valor: v, p_forma: baixa.forma });
    setBusy(false); if (error) return setErro(error.message);
    const c = fin.contas.find(c => c.id === baixa.conta_id);
    setBaixa(null); setMsg(`${tipo === "pagar" ? "Pagamento" : "Recebimento"} de ${mv(v)} registrado em ${c ? c.nome : "conta"}. O saldo já foi atualizado.`); fin.recarregar();
  }
  async function estornar(x) {
    const c = fin.contas.find(c => c.id === x.conta_id);
    if (!confirm(`Desfazer a baixa de "${x.descricao}"? ${mv(x.valor_baixa)} ${tipo === "pagar" ? "voltam para" : "saem de"} ${c ? c.nome : "a conta"} e a conta volta para "em aberto".`)) return;
    const { error } = await supabase.rpc("fin_estornar", { p_titulo: x.id });
    if (error) return setMsg(error.message); setMsg("Baixa desfeita. O saldo foi corrigido."); fin.recarregar();
  }
  async function excluir(x) {
    if (!confirm(`Excluir "${x.descricao}" (${mv(x.valor)})?`)) return;
    const { error } = await supabase.from("fin_titulos").delete().eq("id", x.id);
    if (error) return setMsg(error.message); setMsg("Conta excluída."); fin.recarregar();
  }

  const venc = itAb.filter(i => i.data && i.data < h), prox7 = itAb.filter(i => i.data && i.data >= h && diasEntre(h, i.data) <= 7), nc = (l) => new Set(l.map(i => i.x.id)).size;
  const vForm = parseMoney(form?.valor || ""); const nForm = form && form.modo !== "uma" ? parseInt(form.qtd, 10) : 0;
  const previa = form && !form.id && nForm > 1 && vForm > 0 ? (form.modo === "parcelado" ? (() => { const c = Math.round(vForm * 100), b = Math.floor(c / nForm), u = c - b * (nForm - 1); return u === b ? `${nForm}× de ${mv(b / 100)}` : `${nForm - 1}× de ${mv(b / 100)} + 1× de ${mv(u / 100)}`; })() : `${nForm}× de ${mv(vForm)}, um por mês`) + `, a partir de ${fmtData(form.vencimento)}.` : "";
  const cb = baixa && fin.contas.find(c => c.id === baixa.conta_id); const vb = baixa ? parseMoney(baixa.valor || "") || 0 : 0;
  const saldoApos = cb ? (fin.saldo.get(cb.id) || 0) + (tipo === "pagar" ? -vb : vb) : 0;

  return (
    <div>
      <div className="kpis">
        <Kpi t={`${T.titulo.replace("Contas ", "")} em aberto`.replace(/^./, c => c.toUpperCase())} v={mv(soma(itAb))} s={plural(abertas.length, "conta", "contas")} />
        <Kpi t="Vencidas" v={mv(soma(venc))} s={plural(nc(venc), "conta", "contas")} c={venc.length ? (tipo === "pagar" ? "verm" : "amar") : ""} />
        <Kpi t="Próximos 7 dias" v={mv(soma(prox7))} s={plural(nc(prox7), "conta", "contas")} />
        <Kpi t={`${T.feitoPl} neste mês`} v={mv(kpiMes)} c="verd" />
      </div>
      {msg && <div className="alerta" role="status" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <div className="row" style={{ marginBottom: 10, flexWrap: "wrap" }}>
        <button className="btn primary" onClick={novo}><Plus size={14} /> {T.novo}</button>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar descrição, nome ou categoria" aria-label="Buscar" style={{ flex: 1, minWidth: 200 }} />
        {gruposT.length > 0 && <select value={fcat} onChange={e => setFcat(e.target.value)} aria-label="Filtrar por categoria" style={{ minWidth: 190 }}>
          <option value="">Todas as categorias</option><option value="sem">Sem categoria</option>
          {gruposT.map(g => <optgroup key={g.id} label={g.nome}><option value={"g:" + g.id}>Todo o grupo {g.nome}</option>{fin.categorias.filter(c => c.grupo_id === g.id).map(c => <option key={c.id} value={"c:" + c.id}>{c.nome}</option>)}</optgroup>)}
        </select>}
      </div>
      <div className="chips">{FILTROS.map(([k, n]) => <button key={k} className={filtro === k ? "on" : ""} onClick={() => setFiltro(k)}>{n}</button>)}</div>
      {lista.length === 0 && <p className="muted">{todas.length === 0 ? `Nenhuma ${tipo === "pagar" ? "conta a pagar" : "conta a receber"} lançada ainda.` : "Nenhuma conta neste filtro."}</p>}
      {lista.map(x => { const px = x.status === "aberto" ? proxDe(x) : null, comChq = x.status === "aberto" && itensDe(x).some(i => i.cheque), s = situacao(x, tipo, px ? px.data : undefined); return (
        <div className="item" key={x.id}>
          <div style={{ minWidth: 190, flex: 1 }}>
            <b>{x.descricao}</b>
            <div className="muted">{comChq ? `Próximo vencimento: ${px ? fmtData(px.data) : "sem data"} · ${mv(px ? px.valor : 0)}${px && px.cheque ? ` (cheque${px.cheque.numero ? " nº " + px.cheque.numero : ""})` : ""}` : x.vencimento ? `Vence ${fmtData(x.vencimento)}` : "Sem data de vencimento"}{x.pessoa ? ` · ${x.pessoa}` : ""}{nomeCat(x) ? ` · ${nomeCat(x)}` : ""}{x.recorrencia_id ? " · repete" : ""}{x.observacao ? ` · ${x.observacao}` : ""}</div>
            {x.status === "aberto" && (() => {
              const todos = fin.cheques.filter(c => c.titulo_id === x.id && c.status !== "cancelado").sort((a, b) => (a.bom_para || "9999").localeCompare(b.bom_para || "9999") || (a.numero || "").localeCompare(b.numero || ""));
              if (!todos.length) return null;
              const emAb = todos.filter(c => ["carteira", "depositado", "emitido"].includes(c.status)), prox = emAb[0] || todos[0], aberto = !!chqAberto[x.id];
              const ST = { carteira: "Em carteira", depositado: "Depositado", emitido: "Emitido", compensado: "Compensado", devolvido: "Devolvido", repassado: "Repassado" };
              return <div>
                <button type="button" className="btn sm" aria-expanded={aberto} onClick={() => setChqAberto({ ...chqAberto, [x.id]: !aberto })} style={{ marginTop: 4 }}>
                  {aberto ? "▾" : "▸"} {todos.length > 1 ? `${todos.length} cheques` : "1 cheque"} · próximo: nº {prox.numero || "s/n"}, bom para {prox.bom_para ? fmtData(prox.bom_para) : "sem data"}{(() => { const v = emAb.filter(c => c.bom_para && c.bom_para < h); return v.length ? ` · ${v.length} vencido${v.length > 1 ? "s" : ""} (${mv(soma(v))})` : ""; })()}
                </button>
                {aberto && <div style={{ marginTop: 6, border: "1px solid #dbe3f5", borderRadius: 10, background: "#f7f9ff", padding: "4px 10px" }}>
                  {todos.map(c => { const ab = ["carteira", "depositado", "emitido"].includes(c.status), d = c.bom_para ? diasEntre(h, c.bom_para) : null;
                    const pz = !ab ? null : d === null ? { cls: "sem", t: "Sem data" } : d < 0 ? { cls: "falta", t: `Vencido há ${plural(-d, "dia", "dias")}` } : d === 0 ? { cls: "amar", t: "Vence hoje" } : d === 1 ? { cls: "amar", t: "Vence amanhã" } : { cls: d <= 7 ? "amar" : "cinza", t: `Vence em ${plural(d, "dia", "dias")}` };
                    return <div key={c.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "7px 0", borderBottom: "1px solid #e8edf8", flexWrap: "wrap" }}>
                      <div style={{ minWidth: 200, flex: 1 }}>
                        <b>Nº {c.numero || "s/n"}</b>{c.banco ? ` · ${c.banco}` : ""}
                        <div className="muted" style={{ fontSize: 13 }}>{c.bom_para ? `Bom para ${fmtData(c.bom_para)}${new Date(c.bom_para + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long" }) ? ` (${new Date(c.bom_para + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long" })})` : ""}` : "Sem data"} · {ST[c.status] || c.status}{c.status === "compensado" && c.data_compensacao ? ` em ${fmtData(c.data_compensacao)}` : ""}</div>
                      </div>
                      <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
                        {pz && <Pill cls={pz.cls}>{pz.t}</Pill>}{c.status === "compensado" && <Pill cls="ok">Baixado</Pill>}
                        <b style={{ minWidth: 96, textAlign: "right" }}>{mv(c.valor)}</b>
                        {ab && <button type="button" className="btn sm primary" disabled={busy} onClick={() => abrirComp(c, x)}>Dar baixa</button>}
                        {c.status === "compensado" && <button type="button" className="btn sm" disabled={busy} onClick={() => desfazerCheque(c)}>Desfazer</button>}
                      </span>
                    </div>; })}
                  <div className="muted" style={{ fontSize: 13, padding: "5px 0" }}>Dê baixa em cada cheque quando ele descontar. A conta fecha sozinha no último.</div>
                </div>}
              </div>;
            })()}
            {x.status === "pago" && <div className="muted">{mv(x.valor_baixa)} {tipo === "pagar" ? "saíram de" : "entraram em"} {fin.contas.find(c => c.id === x.conta_id)?.nome || "conta"}{x.forma ? ` · ${FORMAS[x.forma]}` : ""}{Number(x.valor_baixa) !== Number(x.valor) ? ` (valor da conta: ${mv(x.valor)})` : ""}</div>}
          </div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <span style={{ textAlign: "right" }}><b style={{ fontSize: 16 }}>{mv(x.status === "pago" ? x.valor_baixa : comChq ? restante(x) : x.valor)}</b>{comChq && <div className="muted" style={{ fontSize: 12 }}>falta pagar</div>}</span>
            <Pill cls={s.cls}>{s.txt}</Pill>
            {x.status === "aberto" ? (comChq ? (px && px.cheque ? <button className="btn sm primary" onClick={() => abrirComp(px.cheque, x)}>Baixar cheque{px.cheque.numero ? ` nº ${px.cheque.numero}` : ""}</button> : null) : <button className="btn sm primary" onClick={() => abrirBaixa(x)}>{T.acao}</button>) : <button className="btn sm" onClick={() => estornar(x)}>Desfazer baixa</button>}
            <button className="btn sm" aria-label="Editar" onClick={() => editar(x)}><Pencil size={14} /></button>
            {x.status === "aberto" && <button className="btn sm" aria-label="Excluir" onClick={() => excluir(x)}><Trash2 size={14} /></button>}
          </div>
        </div>); })}
      {lista.length > 0 && <p className="muted" style={{ textAlign: "right" }}>{plural(lista.length, "conta", "contas")} · total {mv(lista.reduce((a, x) => a + (x.status === "pago" ? Number(x.valor_baixa) : restante(x)), 0))}</p>}

      {comp && <Modal titulo="Dar baixa no cheque" onClose={() => setComp(null)} onSubmit={compensar} erro={erro} busy={busy} salvar="Dar baixa">
        <div className="muted">{comp.x.descricao} · cheque {comp.c.numero ? `nº ${comp.c.numero} ` : ""}· bom para {comp.c.bom_para ? fmtData(comp.c.bom_para) : "sem data"} · <b>{mv(comp.c.valor)}</b></div>
        <label>{tipo === "pagar" ? "Saiu de qual conta?" : "Entrou em qual conta?"}<select value={comp.conta} onChange={e => setComp({ ...comp, conta: e.target.value })}>{contasAtivas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <label>Data em que descontou<input type="date" value={comp.data} onChange={e => setComp({ ...comp, data: e.target.value })} /></label>
        <div className="muted" style={{ fontSize: 13 }}>Só este cheque é baixado; a conta continua em aberto com o que falta.</div>
      </Modal>}
      {form && <Modal titulo={form.id ? "Editar conta" : T.novo} onClose={() => setForm(null)} onSubmit={salvar} erro={erro} busy={busy}>
        <label>Descrição<input value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })} placeholder={tipo === "pagar" ? "Ex.: Energia, aluguel, tecido..." : "Ex.: Pedido 123, serviço..."} autoFocus /></label>
        <CampoPessoa fin={fin} tipo={tipo} value={form.pessoa_id} onChange={v => setForm({ ...form, ...v })} />
        <div className="g2">
          <label>Valor (R$){form.pago && <span className="muted"> — para mudar, desfaça a baixa</span>}<input inputMode="decimal" value={form.valor} disabled={form.pago} onChange={e => setForm({ ...form, valor: e.target.value })} /></label>
          <label>{form.id || form.modo === "uma" ? "Vencimento (pode ficar em branco)" : "Primeiro vencimento"}<input type="date" value={form.vencimento} onChange={e => setForm({ ...form, vencimento: e.target.value })} /></label>
        </div>
        {!form.id && <div className="g2">
          <label>Como lançar<select value={form.modo} onChange={e => setForm({ ...form, modo: e.target.value })}><option value="uma">Uma vez só</option><option value="parcelado">Parcelado (divide o valor)</option><option value="mensal">Repete todo mês (mesmo valor)</option></select></label>
          {form.modo !== "uma" && <label>Quantas vezes<input type="number" min="2" max="120" value={form.qtd} onChange={e => setForm({ ...form, qtd: e.target.value })} /></label>}
        </div>}
        {previa && <div style={{ background: "#f7f9ff", borderRadius: 8, padding: 10, fontSize: 14 }}>{previa}</div>}
        {!form.id && <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={!!form.cheque} onChange={e => setForm({ ...form, cheque: e.target.checked })} /> {tipo === "pagar" ? "Vou pagar com cheque" : "Vou receber com cheque"} <span className="muted">— cadastra os cheques junto</span></label>}
        {!form.id && form.cheque && (() => { const vv = parseMoney(form.valor || "") || 0; const cl = vv > 0 && nChq > 0 ? chqLinhas(vv) : []; return (
          <div style={{ border: "1px solid #dbe3f5", borderRadius: 10, padding: 10, display: "grid", gap: 8, background: "#f7f9ff" }}>
            <b style={{ fontSize: 14 }}>{nChq > 1 ? `Os ${nChq} cheques` : "O cheque"}</b>
            <div className="g2">
              <label>Banco (opcional)<input value={form.chBanco} maxLength={40} onChange={e => setForm({ ...form, chBanco: e.target.value })} /></label>
              {form.modo === "uma" && <label>Quantos cheques para esta conta?<input type="number" min="1" max="60" value={form.chQtd} onChange={e => setForm({ ...form, chQtd: e.target.value, chItens: {} })} /></label>}
              <label>Nº do {nChq > 1 ? "1º cheque" : "cheque"}<input value={form.chPrimeiro} maxLength={20} onChange={e => setForm({ ...form, chPrimeiro: e.target.value, chItens: Object.fromEntries(Object.entries(form.chItens).map(([k, v]) => [k, { ...v, numero: undefined }])) })} placeholder={nChq > 1 ? "Os seguintes contam sozinhos" : ""} /></label>
            </div>
            {cl.length === 0 ? <div className="muted" style={{ fontSize: 13 }}>Informe o valor{nChq === 0 ? " e a quantidade" : ""} para ver os cheques.</div> :
              <div style={{ display: "grid", gap: 6 }}>{cl.map((c, i) => <div key={i} style={{ display: "grid", gridTemplateColumns: "28px 1fr 1fr 110px", gap: 6, alignItems: "center" }}>
                <span className="muted">{i + 1}</span>
                <input aria-label={`Número do cheque ${i + 1}`} value={c.numero} maxLength={20} placeholder="Nº" onChange={e => setChq(i, "numero", e.target.value)} />
                <input aria-label={`Bom para do cheque ${i + 1}`} type="date" value={c.bom} onChange={e => setChq(i, "bom", e.target.value)} />
                {form.modo === "uma" && nChq > 1 ? <input aria-label={`Valor do cheque ${i + 1}`} inputMode="decimal" style={{ textAlign: "right" }} value={form.chItens[i] && form.chItens[i].valor != null ? form.chItens[i].valor : String(c.valor).replace(".", ",")} onChange={e => setChq(i, "valor", e.target.value)} /> : <b style={{ textAlign: "right" }}>{mv(c.valor)}</b>}
              </div>)}
              {form.modo === "uma" && nChq > 1 && <div className="muted" style={{ fontSize: 13 }}>Soma dos cheques: <b>{mv(cl.reduce((a, c) => a + c.valor, 0))}</b> · valor da conta: <b>{mv(vv)}</b></div>}</div>}
            <div className="muted" style={{ fontSize: 13 }}>Cada cheque fica ligado à conta e só mexe no saldo quando for compensado, em Financeiro › Cheques. A conta é baixada quando o último cheque dela for compensado.</div>
          </div>); })()}
        {form.pago && <div style={{ border: "1px solid #dbe3f5", borderRadius: 10, padding: 10, display: "grid", gap: 8, background: "#f7f9ff" }}>
          <b style={{ fontSize: 14 }}>{tipo === "pagar" ? "De qual conta saiu o dinheiro" : "Para qual conta foi o dinheiro"}</b>
          <label>Conta<select value={form.conta_id} onChange={e => setForm({ ...form, conta_id: e.target.value })}>{fin.contas.filter(c => c.ativa || c.id === form.conta_id).map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
          <label>{tipo === "pagar" ? "Como foi pago?" : "Como foi recebido?"}<select value={form.forma} onChange={e => setForm({ ...form, forma: e.target.value })}><option value="">Não informado</option>{Object.entries(FORMAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <div className="g2">
            <label>{tipo === "pagar" ? "Valor pago (R$)" : "Valor recebido (R$)"}<input inputMode="decimal" value={form.valor_baixa} onChange={e => setForm({ ...form, valor_baixa: e.target.value })} /></label>
            <label>Data da baixa<input type="date" value={form.data_baixa} onChange={e => setForm({ ...form, data_baixa: e.target.value })} /></label>
          </div>
          <div className="muted" style={{ fontSize: 13 }}>Ao trocar a conta, o saldo das duas contas é corrigido.</div>
        </div>}
        <CampoCategoria fin={fin} tipo={tipo} value={form.categoria_id} onChange={v => setForm({ ...form, categoria_id: v })} />
        <label>Observação (opcional)<input value={form.obs} onChange={e => setForm({ ...form, obs: e.target.value })} /></label>
      </Modal>}

      {baixa && <Modal titulo={`${T.acao}: ${baixa.x.descricao}`} onClose={() => setBaixa(null)} onSubmit={confirmarBaixa} erro={erro} busy={busy} salvar={`Confirmar ${tipo === "pagar" ? "pagamento" : "recebimento"}`}>
        <div className="muted">Valor da conta: <b>{mv(baixa.x.valor)}</b> {baixa.x.vencimento ? ` · vence ${fmtData(baixa.x.vencimento)}` : ""}</div>
        <label>{tipo === "pagar" ? "Como foi pago?" : "Como foi recebido?"}
          <select value={baixa.forma} onChange={e => { const f = e.target.value; const sug = f === "dinheiro" ? contasAtivas.find(c => c.tipo === "caixa") : f === "cheque" && tipo === "receber" ? contasAtivas.find(c => c.tipo === "cheque") : null; setBaixa({ ...baixa, forma: f, conta_id: sug ? sug.id : baixa.conta_id }); }}>
            {Object.entries(FORMAS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
        <label>{tipo === "pagar" ? "Saiu de qual conta?" : "Entrou em qual conta?"}
          <select value={baixa.conta_id} onChange={e => setBaixa({ ...baixa, conta_id: e.target.value })}>{contasAtivas.map(c => <option key={c.id} value={c.id}>{c.nome} — saldo {mv(fin.saldo.get(c.id) || 0)}</option>)}</select></label>
        <div className="g2">
          <label>{tipo === "pagar" ? "Valor pago (R$)" : "Valor recebido (R$)"}<input inputMode="decimal" value={baixa.valor} onChange={e => setBaixa({ ...baixa, valor: e.target.value })} autoFocus /></label>
          <label>Data<input type="date" value={baixa.data} onChange={e => setBaixa({ ...baixa, data: e.target.value })} /></label>
        </div>
        {vb > 0 && cb && <div style={{ background: saldoApos < 0 ? "#fef2f2" : "#f7f9ff", borderRadius: 8, padding: 10, fontSize: 14 }}>
          Saldo de <b>{cb.nome}</b>: {mv(fin.saldo.get(cb.id) || 0)} → <b>{mv(saldoApos)}</b>{saldoApos < 0 && " (ficará negativo)"}
          {vb !== Number(baixa.x.valor) && <div className="muted">Valor diferente do da conta ({mv(baixa.x.valor)}): juros ou desconto ficam registrados no valor pago.</div>}
        </div>}
      </Modal>}
    </div>
  );
}

// ---------- Contas e saldos ----------
function Contas({ fin }) {
  const [form, setForm] = useState(null); const [ext, setExt] = useState(null); const [erro, setErro] = useState(""); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const total = fin.contas.reduce((s, c) => s + (fin.saldo.get(c.id) || 0), 0);
  function nova() { setErro(""); setForm({ nome: "", tipo: "banco", saldo: "", obs: "", ativa: true }); }
  function editar(c) { setErro(""); setForm({ id: c.id, nome: c.nome, tipo: c.tipo, saldo: String(c.saldo_inicial).replace(".", ","), obs: c.observacao || "", ativa: c.ativa }); }
  async function salvar() {
    if (!form.nome.trim()) return setErro("Informe o nome da conta.");
    const neg = form.saldo.trim().startsWith("-"), pm = form.saldo.trim() === "" ? 0 : parseMoney(form.saldo.replace(/^-/, ""));
    if (pm == null) return setErro("Saldo inicial inválido.");
    const sv = neg ? -pm : pm;
    const dados = { nome: form.nome.trim(), tipo: form.tipo, saldo_inicial: sv, observacao: form.obs.trim() || null, ativa: form.ativa };
    setBusy(true);
    const { error } = form.id ? await supabase.from("fin_contas").update(dados).eq("id", form.id) : await supabase.from("fin_contas").insert({ ...dados, empresa_id: fin.empresa_id });
    setBusy(false); if (error) return setErro(error.code === "23505" ? "Já existe uma conta com esse nome." : error.message);
    setForm(null); setMsg(form.id ? "Conta atualizada." : "Conta criada."); fin.recarregar();
  }
  async function excluir(c) {
    if (!confirm(`Excluir a conta "${c.nome}"?`)) return;
    const { error } = await supabase.from("fin_contas").delete().eq("id", c.id);
    if (error) return setMsg(error.code === "23503" ? "Esta conta já tem movimentações. Em vez de excluir, edite e desmarque “conta ativa”." : error.message);
    setMsg("Conta excluída."); fin.recarregar();
  }
  async function abrirExtrato(c) {
    setExt({ c, mov: null });
    const { data, error } = await supabase.from("fin_movimentos").select("*").eq("conta_id", c.id).order("data", { ascending: false }).order("created_at", { ascending: false }).limit(300);
    setExt({ c, mov: data || [], erro: error ? error.message : "" });
  }
  return (
    <div>
      <div className="kpis" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}><Kpi t="Saldo total" v={mv(total)} s={`${plural(fin.contas.length, "conta", "contas")}`} c={total < 0 ? "verm" : "verd"} /></div>
      {msg && <div className="alerta" role="status" style={{ borderColor: "#16a34a", background: "#f0fdf4" }}><span>{msg}</span><button className="btn sm" onClick={() => setMsg("")}>Ok</button></div>}
      <div className="row" style={{ marginBottom: 10 }}><button className="btn primary" onClick={nova}><Plus size={14} /> Nova conta</button></div>
      <p className="muted" style={{ marginTop: 0 }}>Cada conta é um lugar onde você guarda dinheiro (banco, caixa da empresa, poupança...). O saldo muda sozinho quando você dá baixa numa conta a pagar ou a receber.</p>
      {fin.contas.length === 0 && <p className="muted">Nenhuma conta cadastrada. Crie a primeira para começar.</p>}
      {fin.contas.map(c => { const s = fin.saldo.get(c.id) || 0; const I = ICONE[c.tipo] || Wallet; return (
        <div className="item" key={c.id} style={{ opacity: c.ativa ? 1 : 0.6 }}>
          <div style={{ minWidth: 180, flex: 1 }}><b style={{ display: "flex", alignItems: "center", gap: 6 }}><I size={16} /> {c.nome}</b>
            <div className="muted">{TIPOS_CONTA[c.tipo]}{!c.ativa ? " · inativa" : ""} · saldo inicial {mv(c.saldo_inicial)}{c.observacao ? ` · ${c.observacao}` : ""}</div></div>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <b style={{ fontSize: 18, color: s < 0 ? "#b42318" : "#14213d" }}>{mv(s)}</b>
            <button className="btn sm" onClick={() => abrirExtrato(c)}><ListOrdered size={14} /> Extrato</button>
            <button className="btn sm" aria-label="Editar" onClick={() => editar(c)}><Pencil size={14} /></button>
            <button className="btn sm" aria-label="Excluir" onClick={() => excluir(c)}><Trash2 size={14} /></button>
          </div>
        </div>); })}

      {form && <Modal titulo={form.id ? "Editar conta" : "Nova conta"} onClose={() => setForm(null)} onSubmit={salvar} erro={erro} busy={busy}>
        <label>Nome<input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} placeholder="Ex.: Banco do Brasil, Caixa da empresa" autoFocus /></label>
        <div className="g2">
          <label>Tipo<select value={form.tipo} onChange={e => setForm({ ...form, tipo: e.target.value })}>{Object.entries(TIPOS_CONTA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label>Saldo inicial (R$)<input inputMode="decimal" value={form.saldo} onChange={e => setForm({ ...form, saldo: e.target.value })} placeholder="0,00" /></label>
        </div>
        <div className="muted" style={{ fontSize: 13 }}>Saldo inicial é quanto já tem na conta hoje, antes de lançar as baixas aqui.</div>
        <label>Observação (opcional)<input value={form.obs} onChange={e => setForm({ ...form, obs: e.target.value })} /></label>
        {form.id && <label style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><input type="checkbox" checked={form.ativa} onChange={e => setForm({ ...form, ativa: e.target.checked })} style={{ width: 18, height: 18 }} /> Conta ativa (aparece na hora de dar baixa)</label>}
      </Modal>}

      {ext && <Modal titulo={`Extrato — ${ext.c.nome}`} onClose={() => setExt(null)}>
        {ext.erro && <div className="err">{ext.erro}</div>}
        {!ext.mov ? <span className="muted">Carregando...</span> : <>
          <div className="muted">Saldo atual: <b>{mv(fin.saldo.get(ext.c.id) || 0)}</b> · saldo inicial {mv(ext.c.saldo_inicial)}</div>
          {ext.mov.length === 0 ? <p className="muted">Nenhuma movimentação ainda.</p> :
            <div style={{ overflowX: "auto" }}><table><thead><tr><th>Data</th><th>Descrição</th><th style={{ textAlign: "right" }}>Valor</th></tr></thead>
              <tbody>{ext.mov.map(m => <tr key={m.id}><td>{fmtData(m.data)}</td><td>{m.descricao}{m.forma && <span className="muted"> · {FORMAS[m.forma]}</span>}</td><td style={{ textAlign: "right", color: m.tipo === "entrada" ? "#166534" : "#b42318" }}>{m.tipo === "entrada" ? "+" : "−"}{mv(m.valor)}</td></tr>)}</tbody></table></div>}
        </>}
      </Modal>}
    </div>
  );
}
