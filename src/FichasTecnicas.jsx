import { useEffect, useState, useCallback, useMemo } from "react";
import { Plus, Pencil, Trash2, Printer, ArrowLeft, Copy, Check, AlertTriangle } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { verValores, moeda } from "./permissoes.js";
import { BotaoHistorico } from "./HistoricoPrecos.jsx";

const num = (v) => parseFloat(String(v).replace(",", "."));
const qtd = (n) => Number(n || 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const fmtData = (s) => s ? s.split("-").reverse().join("/") : "";
const UNID = ["un", "m", "m²", "kg", "g", "L", "mL", "rolo", "lata", "pacote", "par", "folha"];
const TIPOS = { tecido: "Tecido", espuma: "Espuma", estrutura: "Estrutura", cola: "Cola", outro: "Outro" };
const ORIGEM = { almoxarifado: "Almoxarifado Cel", externa: "Compra externa" };
const origemPadrao = (t) => (t === "espuma" || t === "estrutura") ? "externa" : "almoxarifado";
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const CAIXAS = { "2": { rot: "2 cadeiras", qtd: 2, pre: "" }, "2pe": { rot: "2 cadeiras + pé", qtd: 2, pre: "CAD. " }, "4": { rot: "4 cadeiras", qtd: 4, pre: "04 ASSENTO " } };
const nomeProduto = (base, tipo = "2") => (CAIXAS[tipo]?.pre || "") + base;
const corTxt = (c) => c ? `Tecido ${c.numero}${c.nome ? " – " + c.nome : ""}` : "—";

const css = `
.subtabs{display:flex;gap:6px;margin-bottom:14px;border-bottom:1px solid #eceef3}
.subtabs button{border:0;background:none;padding:9px 14px;cursor:pointer;font-size:14px;color:#6b7385;border-bottom:2px solid transparent}
.subtabs button.on{color:#1d4ed8;border-color:#1d4ed8;font-weight:600}
.cadrow{display:flex;justify-content:space-between;align-items:center;gap:10px;border:1px solid #eceef3;border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;background:#fff}
.cadrow:hover{border-color:#1d4ed8;background:#f7f9ff}
.pill{font-size:12px;padding:2px 9px;border-radius:99px;white-space:nowrap}
.pill.falta{background:#fee2e2;color:#991b1b}.pill.ok{background:#dcfce7;color:#166534}.pill.cinza{background:#e8ebf2;color:#4a5367}
.folha{border:1px solid #d5d9e2;border-radius:10px;padding:16px;background:#fff;margin-top:14px}
.folha h3{margin:0;font-size:13px;letter-spacing:.06em;color:#4a5367}
.folha h1{margin:2px 0 8px}
.linha{border:1px solid #eceef3;border-radius:10px;padding:10px;background:#fff;display:grid;gap:8px}
.wide{max-width:560px !important;max-height:92vh;overflow-y:auto}
.chk{display:flex;gap:8px;align-items:center;border:1px solid #eceef3;border-radius:10px;padding:8px 12px;margin-bottom:6px}
.pre{white-space:pre-wrap;background:#f7f9ff;border-radius:8px;padding:10px;font-size:13px}
@media print{body *{visibility:hidden}.print-area,.print-area *{visibility:visible}.print-area{position:absolute;left:0;top:0;width:100%;border:0}.no-print{display:none !important}}
`;

export default function FichasTecnicas({ perfil, secao }) {
  const aba = secao || "fichas";
  const [cadeiras, setCadeiras] = useState([]); const [excl, setExcl] = useState(new Set());
  const [prod, setProd] = useState(null); // formulário de produto: {id?, base, cor_id, qtd}
  const [fichas, setFichas] = useState([]);
  const [pecas, setPecas] = useState([]);
  const [materias, setMaterias] = useState([]);
  const [grupos, setGrupos] = useState([]);
  const [saldos, setSaldos] = useState([]);
  const [pedidos, setPedidos] = useState([]);
  const [pedItens, setPedItens] = useState([]);
  const [cores, setCores] = useState([]);
  const [copia, setCopia] = useState(null);
  const [valores, setValores] = useState([]); // valor da caixa por produto (da empresa)
  const [pecaTec, setPecaTec] = useState([]); // metragem diferente por tecido
  const [almoxItens, setAlmoxItens] = useState([]);
  const [empresa, setEmpresa] = useState(null);
  const [sel, setSel] = useState(null);
  const [modal, setModal] = useState(null);
  const [f, setF] = useState({});
  const [marcados, setMarcados] = useState(null);
  const [erro, setErro] = useState("");
  const [ok, setOk] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [tecCalc, setTecCalc] = useState(""); // tecido usado no cálculo do custo ("" = média)

  const carregar = useCallback(async () => {
    const rs = await Promise.all([
      supabase.from("cadeiras").select("*").order("nome"),
      supabase.from("fichas").select("*"),
      supabase.from("ficha_pecas").select("*").order("numero").order("created_at"),
      supabase.from("materias").select("*").order("nome"),
      supabase.from("materia_grupos").select("*").order("nome"),
      supabase.from("materia_saldo").select("*"),
      supabase.from("pedidos").select("*").in("status", ["aberto", "parcial"]).order("data_entrega"),
      supabase.from("pedido_itens").select("*"),
      supabase.from("cores").select("*"),
      supabase.from("almox_itens").select("*").order("nome"),
      supabase.from("empresas").select("id,nome"),
      supabase.from("ficha_peca_tecidos").select("*"),
      supabase.from("produto_valores").select("*")
    ]);
    const er = rs.find(r => r.error);
    if (er) return setErro(er.error.message);
    setCadeiras(rs[0].data); setFichas(rs[1].data); setPecas(rs[2].data); setMaterias(rs[3].data); setGrupos(rs[4].data);
    setSaldos(rs[5].data); setPedidos(rs[6].data); setPedItens(rs[7].data); setCores(rs[8].data); setAlmoxItens(rs[9].data);
    setEmpresa(rs[10].data.find(e => e.id === perfil.empresa_id) || null); setPecaTec(rs[11].data || []); setValores(rs[12].data || []);
  }, [perfil.empresa_id]);
  useEffect(() => { carregar(); }, [carregar]);

  const fichaDe = (cid) => fichas.find(x => x.cadeira_id === cid);
  const pecasDe = (cid) => { const fi = fichaDe(cid); return fi ? pecas.filter(p => p.ficha_id === fi.id) : []; };
  const cadSel = sel && cadeiras.find(c => c.id === sel);
  const fichaSel = cadSel && fichaDe(cadSel.id);
  const pecasSel = cadSel ? pecasDe(cadSel.id) : [];
  const saldoDe = (mid) => Number(saldos.find(s => s.materia_id === mid)?.saldo || 0);
  const mat = (id) => materias.find(m => m.id === id);
  // ---------- custo de 1 caixa ----------
  const reCor = (cor) => new RegExp(`(^|\\D)${String(cor.numero).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\D|$)`);
  const matTecido = (cor) => cor ? materias.find(m => m.ativo && reCor(cor).test(m.nome)) : null;
  const vuPeca = (p, m) => {
    if (m && m.unidade !== p.unidade && !(Number(p.valor_unit) > 0)) return { vu: null, motivo: `unidade do estoque (${m.unidade}) é diferente` };
    if (m && m.unidade === p.unidade && Number(m.valor) > 0) return { vu: Number(m.valor), de: "estoque" };
    if (Number(p.valor_unit) > 0) return { vu: Number(p.valor_unit), de: "peça" };
    return { vu: null, motivo: m ? "item do estoque sem valor" : "sem valor" };
  };
  function custoCaixa(cadId, corId) {
    const itens = []; let total = 0, faltam = 0;
    for (const p of pecasDe(cadId)) {
      let custo = null, vu = null, motivo = "", q = Number(p.quantidade), medio = false;
      if (p.tipo !== "tecido") {
        const r = vuPeca(p, p.materia_id ? mat(p.materia_id) : null); vu = r.vu; motivo = r.motivo || "";
        if (vu != null) custo = q * vu;
      } else if (corId) {
        const cor = cores.find(c => c.id === corId), ov = pecaTec.find(x => x.peca_id === p.id && x.cor_id === corId);
        q = Number(ov ? ov.quantidade : p.quantidade);
        const r = vuPeca(p, matTecido(cor)); vu = r.vu; motivo = r.motivo || "";
        if (vu != null) custo = q * vu;
      } else {
        const cs = cores.filter(c => c.ativo).map(c => { const ov = pecaTec.find(x => x.peca_id === p.id && x.cor_id === c.id); const qq = Number(ov ? ov.quantidade : p.quantidade); const r = vuPeca(p, matTecido(c)); return r.vu != null ? qq * r.vu : null; }).filter(x => x != null);
        if (cs.length) { custo = cs.reduce((a, b) => a + b, 0) / cs.length; medio = true; } else motivo = "nenhum tecido com valor";
      }
      if (custo == null) faltam++; else total += custo;
      itens.push({ p, q, vu, custo, motivo, medio });
    }
    return { itens, total, faltam };
  }
  const vendaCaixa = (cadId) => { const v = valores.find(x => x.cadeira_id === cadId && x.empresa_id === perfil.empresa_id); return v ? Number(v.valor) : null; };

  async function excluirProdutos(ids) {
    const nomes = ids.map(id => cadeiras.find(c => c.id === id)?.nome).filter(Boolean);
    if (!ids.length || !confirm(`Excluir ${ids.length === 1 ? `o produto “${nomes[0]}”` : `${ids.length} produtos`}? A composição deles também será apagada e não dá para desfazer.\n\nProdutos já usados em pedidos ou estoque não são excluídos.`)) return;
    let feitos = 0; const falhas = [];
    for (const id of ids) {
      const { error } = await supabase.rpc("excluir_produto", { p_id: id });
      if (error) falhas.push(error.message); else feitos++;
    }
    setExcl(new Set()); setSel(null);
    setOk(feitos ? `${feitos} produto(s) excluído(s).` : ""); setErro(falhas.slice(0, 3).join(" ") + (falhas.length > 3 ? ` (+${falhas.length - 3} não excluídos)` : ""));
    carregar();
  }
  async function salvarProduto(e) {
    e.preventDefault(); const base = prod.base.trim(), q = CAIXAS[prod.tipo]?.qtd;
    if (!base) return setErro("Digite o nome da cadeira.");
    if (!q) return setErro("Escolha o tipo da caixa.");
    const nome = nomeProduto(base, prod.tipo);
    const dados = { nome, nome_base: base, qtd_cadeiras: q, tipo_caixa: prod.tipo };
    const vtxt = String(prod.valor ?? "").trim(), val = vtxt === "" ? null : num(vtxt);
    if (verValores() && vtxt !== "" && (isNaN(val) || val < 0)) return setErro("Valor da caixa inválido.");
    const { data: salvo, error } = prod.id ? await supabase.from("cadeiras").update(dados).eq("id", prod.id).select("id").single() : await supabase.from("cadeiras").insert(dados).select("id").single();
    if (error) return setErro(/duplicate|unique/i.test(error.message) ? "Já existe um produto com esse nome." : error.message);
    if (verValores() && perfil.papel === "fornecedor" && salvo?.id) {
      const r = await supabase.rpc("definir_valor_caixa", { p_cadeira: salvo.id, p_valor: val });
      if (r.error) return setErro(r.error.message);
    }
    if (prod.id) await supabase.from("fichas").update({ por_caixa: q }).eq("cadeira_id", prod.id).eq("empresa_id", perfil.empresa_id);
    setProd(null); setErro(""); setOk(`Produto “${nome}” salvo.`); carregar();
  }
  async function garantirFicha(cadeira_id, por_caixa) {
    const ex = fichaDe(cadeira_id);
    if (ex) return ex;
    const { data, error } = await supabase.from("fichas").insert({ empresa_id: perfil.empresa_id, cadeira_id, por_caixa: por_caixa || 1 }).select().single();
    if (error) throw error;
    return data;
  }
  function abrirPeca(p) {
    setF(p ? { id: p.id, nome: p.nome, tipo: p.tipo, materia_id: p.materia_id || "", qtd: String(p.quantidade), un: p.unidade, origem: p.origem, fornecedor: p.fornecedor || "", obs: p.observacao || "", vu: p.valor_unit ?? "", tec: pecaTec.filter(x => x.peca_id === p.id).map(x => ({ cor_id: x.cor_id, qtd: String(x.quantidade) })) }
           : { nome: "", tipo: "espuma", materia_id: "", qtd: "", un: "un", origem: "externa", fornecedor: "", obs: "", vu: "", tec: [] });
    setErro(""); setModal({ tipo: "peca" });
  }
  function mudarTipo(t) { setF(x => ({ ...x, tipo: t, origem: origemPadrao(t), un: t === "tecido" ? "m" : x.un, materia_id: t === "tecido" ? "" : x.materia_id })); }
  function escolherMateria(id) { const m = mat(id); setF(x => ({ ...x, materia_id: id, un: m ? m.unidade : x.un, nome: x.nome || (m ? m.nome : "") })); }

  async function salvarPeca(e) {
    e.preventDefault();
    const q = num(f.qtd);
    if (!f.nome.trim()) return setErro("Dê um nome para a peça.");
    if (!q || q <= 0) return setErro("Informe a quantidade por caixa.");
    if (!f.un) return setErro("Informe a unidade.");
    const tecOk = (f.tipo === "tecido" ? f.tec || [] : []).filter(t => t.cor_id || t.qtd).map(t => ({ cor_id: t.cor_id, q: num(t.qtd) }));
    if (tecOk.some(t => !t.cor_id || !t.q || t.q <= 0)) return setErro("Em \"metragem por tecido\", escolha o tecido e informe a metragem.");
    if (new Set(tecOk.map(t => t.cor_id)).size !== tecOk.length) return setErro("Tecido repetido na lista de metragem por tecido.");
        setBusy(true);
    try {
      const fi = await garantirFicha(cadSel.id, cadSel.qtd_cadeiras);
      const vuTxt = String(f.vu ?? "").trim(), vu = vuTxt === "" ? null : num(vuTxt);
    if (vuTxt !== "" && (isNaN(vu) || vu < 0)) return setErro("Valor unitário inválido.");
    const dados = { valor_unit: verValores() ? vu : undefined, nome: f.nome.trim(), tipo: f.tipo, materia_id: f.tipo === "tecido" ? null : (f.materia_id || null), quantidade: q, unidade: f.un, origem: f.origem,
        fornecedor: f.origem === "externa" ? (f.fornecedor.trim() || null) : null, observacao: f.obs.trim() || null };
      let pid = f.id, error;
      if (f.id) ({ error } = await supabase.from("ficha_pecas").update(dados).eq("id", f.id));
      else { const r = await supabase.from("ficha_pecas").insert({ ...dados, ficha_id: fi.id, empresa_id: perfil.empresa_id, numero: pecas.filter(p => p.ficha_id === fi.id).length + 1 }).select("id").single(); error = r.error; pid = r.data?.id; }
      if (error) throw error;
      if (pid) {
        const { error: e1 } = await supabase.from("ficha_peca_tecidos").delete().eq("peca_id", pid); if (e1) throw e1;
        if (f.tipo === "tecido" && tecOk.length) {
          const { error: e2 } = await supabase.from("ficha_peca_tecidos").insert(tecOk.map(t => ({ peca_id: pid, empresa_id: perfil.empresa_id, cor_id: t.cor_id, quantidade: t.q })));
          if (e2) throw e2;
        }
      }
      setModal(null); carregar();
    } catch (er) { setErro(er.message); }
    setBusy(false);
  }
  function abrirCopia(modo) { setCopia({ modo, ids: [], subst: modo === "de" ? true : false }); setErro(""); setModal({ tipo: "copia" }); }
  async function copiarComposicao(e) {
    e.preventDefault();
    if (!copia.ids.length) return setErro(copia.modo === "de" ? "Escolha o produto de onde copiar." : "Escolha para quais produtos copiar.");
    setBusy(true);
    try {
      const origem = copia.modo === "de" ? copia.ids[0] : cadSel.id;
      const destinos = copia.modo === "de" ? [cadSel.id] : copia.ids;
      const pOrig = pecasDe(origem);
      if (!pOrig.length) throw new Error("O produto de origem ainda não tem composição.");
      let n = 0;
      for (const did of destinos) {
        const d = cadeiras.find(c => c.id === did);
        const fi = await garantirFicha(did, d?.qtd_cadeiras);
        if (copia.subst) { const { error } = await supabase.from("ficha_pecas").delete().eq("ficha_id", fi.id); if (error) throw error; }
        let num0 = copia.subst ? 0 : pecas.filter(p => p.ficha_id === fi.id).length;
        for (const p of pOrig) {
          const { id, created_at, ficha_id, empresa_id, numero, ...resto } = p;
          const { data: nova, error } = await supabase.from("ficha_pecas").insert({ ...resto, ficha_id: fi.id, empresa_id: perfil.empresa_id, numero: ++num0 }).select("id").single();
          if (error) throw error;
          const ov = pecaTec.filter(x => x.peca_id === p.id);
          if (ov.length) { const { error: e2 } = await supabase.from("ficha_peca_tecidos").insert(ov.map(x => ({ peca_id: nova.id, empresa_id: perfil.empresa_id, cor_id: x.cor_id, quantidade: x.quantidade }))); if (e2) throw e2; }
        }
        n++;
      }
      setModal(null); setCopia(null); setErro(""); setOk(`Composição copiada para ${n} produto${n > 1 ? "s" : ""}.`); carregar();
    } catch (er) { setErro(er.message); }
    setBusy(false);
  }
  async function excluirPeca(p) {
    if (!confirm(`Remover a peça "${p.nome}" da ficha?`)) return;
    const { error } = await supabase.from("ficha_pecas").delete().eq("id", p.id);
    if (error) setErro(error.message); else carregar();
  }

  // ---------- cálculo ----------
  const marcadosEf = marcados || pedidos.map(p => p.id);
  const calc = useMemo(() => {
    const linhas = new Map(); const semFicha = new Set(); let cadeirasTot = 0, cadeirasUn = 0;
    for (const ped of pedidos.filter(p => marcadosEf.includes(p.id))) {
      for (const it of pedItens.filter(i => i.pedido_id === ped.id)) {
        const rest = it.caixas - it.caixas_recebidas; if (rest <= 0) continue;
        const cad = cadeiras.find(c => c.id === it.cadeira_id); const fi = fichaDe(it.cadeira_id);
        const ps = fi ? pecas.filter(p => p.ficha_id === fi.id) : [];
        if (!fi || !ps.length) { semFicha.add(cad?.nome || "?"); continue; }
        const nCad = rest; cadeirasTot += nCad; cadeirasUn += rest * (cad?.qtd_cadeiras || 0);
        const cor = cores.find(c => c.id === it.cor_id);
        for (const p of ps) {
          const ov = p.tipo === "tecido" && cor ? pecaTec.find(x => x.peca_id === p.id && x.cor_id === cor.id) : null;
          const q = nCad * Number(ov ? ov.quantidade : p.quantidade);
          let chave, rotulo, materia = null;
          if (p.tipo === "tecido") {
            chave = `T|${cor?.id}|${p.unidade}`; rotulo = corTxt(cor);
            const re = cor ? new RegExp(`(^|\\D)${String(cor.numero).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\D|$)`) : null;
            materia = re ? materias.find(m => m.ativo && re.test(m.nome)) : null;
          } else {
            chave = p.materia_id ? `M|${p.materia_id}` : `N|${norm(p.nome)}|${p.unidade}`;
            rotulo = p.materia_id ? (mat(p.materia_id)?.nome || p.nome) : p.nome; materia = p.materia_id ? mat(p.materia_id) : null;
          }
          const l = linhas.get(chave) || { chave, rotulo, numero: p.tipo === "tecido" ? cor?.numero : null, tipo: p.tipo, un: p.unidade, origem: p.origem, fornecedor: p.fornecedor, materia, necessario: 0, usos: new Set() };
          l.necessario += q; l.usos.add(`${cad?.nome} (${nCad} cx)`); linhas.set(chave, l);
        }
      }
    }
    const lista = [...linhas.values()].map(l => {
      const saldo = l.materia ? saldoDe(l.materia.id) : 0;
      return { ...l, saldo, falta: Math.max(l.necessario - saldo, 0), vinculado: !!l.materia };
    }).sort((a, b) => (b.falta > 0) - (a.falta > 0) || a.rotulo.localeCompare(b.rotulo));
    return { lista, semFicha: [...semFicha], cadeirasTot, cadeirasUn };
  }, [pedidos, pedItens, marcadosEf, cadeiras, fichas, pecas, pecaTec, cores, materias, saldos]);

  const faltasAlmox = calc.lista.filter(l => l.falta > 0 && l.origem === "almoxarifado");
  const faltasExt = calc.lista.filter(l => l.falta > 0 && l.origem === "externa");
  const reNum = (n) => new RegExp(`(^|\\D)${String(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\D|$)`);
  const casaAlmox = (l) => almoxItens.find(a => a.ativo && norm(a.nome) === norm(l.materia?.nome || l.rotulo))
    || (l.numero ? almoxItens.find(a => a.ativo && reNum(l.numero).test(a.nome)) : null);
  const comMatch = faltasAlmox.filter(casaAlmox), semMatch = faltasAlmox.filter(l => !casaAlmox(l));
  const textoCompra = useMemo(() => {
    const por = new Map();
    faltasExt.forEach(l => { const k = l.fornecedor || "Fornecedor não informado"; por.set(k, [...(por.get(k) || []), l]); });
    return [...por.entries()].map(([forn, ls]) => `PEDIDO DE COMPRA — ${forn}${empresa ? ` (${empresa.nome})` : ""}\n` + ls.map(l => `• ${l.rotulo}: ${qtd(Math.ceil(l.falta * 1000) / 1000)} ${l.un}`).join("\n"));
  }, [faltasExt, empresa]);

  function abrirSolicitar() { setF({ tipo: "coleta", obs: "Material para os pedidos: " + pedidos.filter(p => marcadosEf.includes(p.id)).map(p => "#" + p.numero).join(", ") }); setErro(""); setModal({ tipo: "solicitar" }); }
  async function enviarSolicitacao(e) {
    e.preventDefault(); setBusy(true); setErro("");
    const { error } = await supabase.rpc("criar_solicitacao", {
      p_tipo: f.tipo, p_data: null, p_obs: f.obs,
      p_itens: comMatch.map(l => ({ item_id: casaAlmox(l).id, quantidade: Math.ceil(l.falta * 1000) / 1000 }))
    });
    setBusy(false);
    if (error) return setErro(error.message);
    setModal(null); setOk("Solicitação enviada ao almoxarife! Acompanhe na aba Solicitações."); setTimeout(() => setOk(""), 7000);
  }
  async function copiar(txt, k) { try { await navigator.clipboard.writeText(txt); setCopiado(k); setTimeout(() => setCopiado(""), 2000); } catch { setErro("Não consegui copiar. Selecione o texto e copie manualmente."); } }

  const gruposMat = [...new Set(materias.filter(m => m.ativo).map(m => m.grupo_id || ""))];
  const nomeGr = (id) => grupos.find(g => g.id === id)?.nome || "Sem grupo";

  // ---------- telas ----------
  if (cadSel) {
    const cxSel = custoCaixa(cadSel.id, tecCalc), venda = vendaCaixa(cadSel.id);
    return (
      <div className="card">
        <style>{css}</style>
        <div className="row no-print" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <button className="btn sm" onClick={() => { setSel(null); setErro(""); setOk(""); }}><ArrowLeft size={14} /> Produtos</button>
          <div className="row">
            <button className="btn" onClick={() => abrirCopia("de")}><Copy size={14} /> Copiar de outro produto</button>
            <button className="btn" onClick={() => abrirCopia("para")} disabled={!pecasSel.length}><Copy size={14} /> Copiar para outros</button>
            <button className="btn" onClick={() => window.print()} disabled={!pecasSel.length}><Printer size={14} /> Imprimir ficha</button>
            <button className="btn primary" onClick={() => abrirPeca(null)}><Plus size={14} /> Adicionar peça</button>
          </div>
        </div>
        {erro && !modal && <div className="err no-print" style={{ marginBottom: 10 }}>{erro}</div>}
        {ok && !modal && <div className="no-print" style={{ background: "#dcfce7", color: "#166534", padding: "8px 12px", borderRadius: 8, marginBottom: 10, fontSize: 14 }}>{ok}</div>}
        <div className="folha print-area">
          <h3>COMPOSIÇÃO DA CAIXA{empresa ? ` · ${empresa.nome.toUpperCase()}` : ""}</h3>
          <h1>{cadSel.nome}</h1>
          <div className="muted">{cadSel.qtd_cadeiras ? `${cadSel.qtd_cadeiras} cadeiras por caixa · ` : ""}Composição de 1 caixa · {pecasSel.length} {pecasSel.length === 1 ? "peça" : "peças"}</div>
          {pecasSel.length === 0 && <p className="muted no-print">Ainda não há peças. Clique em "Adicionar peça" (tecido, espuma do assento, espuma do encosto, estrutura, cola...) — tudo por caixa.</p>}
          {pecasSel.length > 0 && verValores() && <div className="no-print row" style={{ marginTop: 10, gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className="muted">Calcular o custo com o tecido:</span>
            <select value={tecCalc} onChange={e => setTecCalc(e.target.value)}>
              <option value="">Média dos tecidos com valor</option>
              {[...cores].filter(c => c.ativo).sort((x, y) => String(x.numero).localeCompare(String(y.numero), "pt", { numeric: true })).map(c => <option key={c.id} value={c.id}>{corTxt(c)}</option>)}
            </select>
          </div>}
          {pecasSel.length > 0 && (
            <div style={{ overflowX: "auto", marginTop: 10 }}>
              <table>
                <thead><tr><th>Nº</th><th>Peça</th><th>Por caixa</th><th>Origem</th><th>Item do estoque</th>{verValores() && <th className="no-print" style={{ textAlign: "right" }}>Custo</th>}<th className="no-print"></th></tr></thead>
                <tbody>
                  {pecasSel.map((p, i) => (
                    <tr key={p.id}>
                      <td>{i + 1}</td>
                      <td><b>{p.nome}</b><div className="muted">{TIPOS[p.tipo]}</div></td>
                      <td>{qtd(p.quantidade)} {p.unidade}{pecaTec.filter(x => x.peca_id === p.id).map(x => <div key={x.id} className="muted">{(corTxt(cores.find(c => c.id === x.cor_id)) || "").replace("Tecido ", "Tec. ")}: {qtd(x.quantidade)} {p.unidade}</div>)}</td>
                      <td>{ORIGEM[p.origem]}{p.fornecedor && <div className="muted">{p.fornecedor}</div>}</td>
                      <td>{p.tipo === "tecido" ? <span className="muted">conforme o tecido do pedido</span> : p.materia_id ? mat(p.materia_id)?.nome : <span className="pill falta">sem vínculo</span>}</td>
                      {verValores() && (() => { const it = cxSel?.itens.find(x => x.p.id === p.id); return <td className="no-print" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {it?.custo != null ? <><b>{moeda(it.custo)}</b><div className="muted" style={{ fontSize: 12 }}>{it.medio ? "média dos tecidos com valor" : `${qtd(it.q)} ${p.unidade} × ${moeda(it.vu)}`}</div></> : <span className="pill falta" title={it?.motivo}>{it?.motivo || "sem valor"}</span>}
                      </td>; })()}
                      <td className="no-print" style={{ whiteSpace: "nowrap" }}>
                        <button className="btn sm" onClick={() => abrirPeca(p)} aria-label="Editar"><Pencil size={13} /></button>{" "}
                        <button className="btn sm" onClick={() => excluirPeca(p)} aria-label="Excluir"><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                {verValores() && cxSel && <tfoot className="no-print"><tr><td colSpan={5} style={{ textAlign: "right" }}><b>Custo da caixa{cxSel.faltam ? " (parcial)" : ""}</b></td><td style={{ textAlign: "right" }}><b>{moeda(cxSel.total)}</b></td><td></td></tr></tfoot>}
              </table>
            </div>
          )}
          {pecasSel.length > 0 && verValores() && cxSel && <div className="no-print" style={{ marginTop: 10, display: "grid", gap: 4 }}>
            {cxSel.faltam > 0 && <div className="muted">Falta valor em {cxSel.faltam} {cxSel.faltam === 1 ? "peça" : "peças"}; o custo acima ainda não está completo. Edite a peça e informe o valor, ou cadastre o valor do item na Matéria-prima.</div>}
            {venda != null && <div>Valor de venda da caixa: <b>{moeda(venda)}</b> · {venda - cxSel.total >= 0 ? "Sobra" : "Prejuízo"}: <b style={{ color: venda - cxSel.total >= 0 ? "#166534" : "#b42318" }}>{moeda(Math.abs(venda - cxSel.total))}</b>{venda > 0 && <> ({((venda - cxSel.total) / venda * 100).toFixed(1).replace(".", ",")}% do valor)</>}</div>}
            {venda == null && <div className="muted">Cadastre o valor da caixa no produto para ver quanto sobra.</div>}
          </div>}
        </div>

        {modal?.tipo === "copia" && copia && (
          <div className="modal-bg"><form onSubmit={copiarComposicao} className="card modal wide" style={{ display: "grid", gap: 10 }}>
            <h2 style={{ margin: 0 }}>{copia.modo === "de" ? `Copiar composição para ${cadSel.nome}` : `Copiar a composição de ${cadSel.nome}`}</h2>
            <div className="muted">{copia.modo === "de" ? "Escolha o produto de onde vem a composição." : "Escolha os produtos que vão receber estas peças."} A metragem por tecido também é copiada.</div>
            <div style={{ maxHeight: 280, overflowY: "auto", display: "grid", gap: 4, border: "1px solid #eceef3", borderRadius: 10, padding: 8 }}>
              {cadeiras.filter(c => c.ativo && c.id !== cadSel.id && (copia.modo === "para" || pecasDe(c.id).length)).map(c => {
                const np = pecasDe(c.id).length, on = copia.ids.includes(c.id);
                return <label key={c.id} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <input type={copia.modo === "de" ? "radio" : "checkbox"} name="orig" checked={on} onChange={() => setCopia(x => ({ ...x, ids: x.modo === "de" ? [c.id] : on ? x.ids.filter(i => i !== c.id) : [...x.ids, c.id] }))} />
                  <span><b>{c.nome}</b> <span className="muted">· {np ? `${np} ${np === 1 ? "peça" : "peças"}` : "sem composição"}</span></span>
                </label>;
              })}
              {!cadeiras.some(c => c.ativo && c.id !== cadSel.id && (copia.modo === "para" || pecasDe(c.id).length)) && <div className="muted">Nenhum outro produto {copia.modo === "de" ? "com composição" : "cadastrado"}.</div>}
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" checked={copia.subst} onChange={e => setCopia({ ...copia, subst: e.target.checked })} />
              {copia.modo === "de" ? "Apagar as peças que este produto já tem" : "Apagar as peças que os produtos escolhidos já têm"} (se desmarcar, as peças copiadas entram depois das existentes)</label>
            {erro && <div className="err">{erro}</div>}
            <div className="row"><button className="btn primary" disabled={busy}>{busy ? "Copiando..." : "Copiar composição"}</button><button type="button" className="btn" onClick={() => { setModal(null); setCopia(null); setErro(""); }}>Cancelar</button></div>
          </form></div>
        )}

        {modal?.tipo === "peca" && (
          <div className="modal-bg"><form onSubmit={salvarPeca} className="card modal wide" style={{ display: "grid", gap: 10 }}>
            <h2 style={{ margin: 0 }}>{f.id ? "Editar peça" : "Nova peça"} — {cadSel.nome}</h2>
            <label>Tipo
              <select value={f.tipo} onChange={e => mudarTipo(e.target.value)}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label>Nome da peça<input value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} placeholder="Ex.: Espuma do assento D23, Estrutura, Tecido, Cola" autoFocus /></label>
            {f.tipo === "tecido"
              ? <div className="muted">O tecido (número e cor) vem do pedido. O sistema procura no seu estoque o item que tenha o número do tecido no nome (ex.: "TECIDO 168").</div>
              : <label>Item do seu estoque de matéria-prima
                  <select value={f.materia_id} onChange={e => escolherMateria(e.target.value)}>
                    <option value="">— sem vínculo (não compara com o estoque) —</option>
                    {gruposMat.map(g => <optgroup key={g || "_"} label={nomeGr(g)}>{materias.filter(m => m.ativo && (m.grupo_id || "") === g).map(m => <option key={m.id} value={m.id}>{m.nome} ({m.unidade})</option>)}</optgroup>)}
                  </select>
                </label>}
            <div className="row">
              <label style={{ flex: 1 }}>Quantidade por caixa<input type="number" step="any" min="0" value={f.qtd} onChange={e => setF({ ...f, qtd: e.target.value })} placeholder="Ex.: 1,2" /></label>
              <label style={{ width: 110 }}>Unidade
                <select value={f.un} onChange={e => setF({ ...f, un: e.target.value })} disabled={!!f.materia_id}>{[...new Set([...UNID, f.un])].map(u => <option key={u} value={u}>{u}</option>)}</select>
              </label>
            </div>
            {f.tipo === "tecido" && <div style={{ border: "1px dashed #c5cbd8", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
              <div className="muted">Metragem diferente para algum tecido (opcional). Para os demais vale a quantidade acima.</div>
              {(f.tec || []).map((t, i) => (
                <div key={i} className="row" style={{ gap: 6 }}>
                  <select value={t.cor_id} onChange={e => setF({ ...f, tec: f.tec.map((x, j) => j === i ? { ...x, cor_id: e.target.value } : x) })} style={{ flex: 1 }}>
                    <option value="">— tecido —</option>
                    {[...cores].filter(c => c.ativo || c.id === t.cor_id).sort((x, y) => String(x.numero).localeCompare(String(y.numero), "pt", { numeric: true })).map(c => <option key={c.id} value={c.id}>{corTxt(c)}</option>)}
                  </select>
                  <input type="number" step="any" min="0" value={t.qtd} placeholder="Metragem" onChange={e => setF({ ...f, tec: f.tec.map((x, j) => j === i ? { ...x, qtd: e.target.value } : x) })} style={{ width: 110 }} />
                  <button type="button" className="btn sm" aria-label="Remover" onClick={() => setF({ ...f, tec: f.tec.filter((_, j) => j !== i) })}><Trash2 size={13} /></button>
                </div>))}
              <div><button type="button" className="btn sm" onClick={() => setF({ ...f, tec: [...(f.tec || []), { cor_id: "", qtd: "" }] })}><Plus size={13} /> Metragem por tecido</button></div>
            </div>}
            {verValores() && (() => { const m = f.materia_id ? mat(f.materia_id) : null; return m && Number(m.valor) > 0
              ? <div className="muted">Valor para o custo: {moeda(m.valor)} por {m.unidade} (vem do estoque)</div>
              : <label>{f.tipo === "tecido" ? "Valor do metro (R$) — usado se o tecido não tiver valor no estoque" : "Valor unitário (R$) — para calcular o custo da caixa"}<input type="number" step="any" min="0" inputMode="decimal" value={f.vu ?? ""} onChange={e => setF({ ...f, vu: e.target.value })} placeholder={f.tipo === "tecido" ? "opcional" : `R$ por ${f.un}`} /></label>; })()}
            <label>De onde vem?
              <select value={f.origem} onChange={e => setF({ ...f, origem: e.target.value })}>{Object.entries(ORIGEM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            {f.origem === "externa" && <label>Fornecedor (opcional — agrupa o pedido de compra)<input value={f.fornecedor} onChange={e => setF({ ...f, fornecedor: e.target.value })} placeholder="Ex.: fornecedor de espuma" /></label>}
            {erro && <div className="err">{erro}</div>}
            <div className="row"><button className="btn primary" disabled={busy}>{busy ? "Salvando..." : "Salvar"}</button><button type="button" className="btn" onClick={() => setModal(null)}>Cancelar</button></div>
          </form></div>
        )}
      </div>
    );
  }

  return (
    <div className="card">
      <style>{css}</style>
      <h2 style={{ margin: 0 }}>Produtos</h2>
      <div className="muted">Cada produto é uma caixa: nome e tipo (2 cadeiras, 2 + pé ou 4). O tecido é escolhido no pedido e no estoque. Dentro dele você monta a composição e calcula o material dos pedidos.</div>
      {!prod && <div style={{ margin: "10px 0" }}><button className="btn primary" onClick={() => setProd({ base: "", tipo: "2", valor: "" })}><Plus size={14} /> Novo produto</button> <BotaoHistorico tipo="caixa" /></div>}
      {prod && <form className="card" style={{ background: "#f7f9ff", margin: "10px 0", display: "grid", gap: 10 }} onSubmit={salvarProduto}>
        <h3 style={{ margin: 0 }}>{prod.id ? "Editar produto" : "Novo produto"}</h3>
        <div><div className="muted" style={{ marginBottom: 4 }}>Tipo da caixa</div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            {Object.entries(CAIXAS).map(([k, v]) => <button key={k} type="button" className={"btn sm" + (prod.tipo === k ? " primary" : "")} onClick={() => setProd({ ...prod, tipo: k })}>{v.rot}</button>)}
          </div></div>
        <label>Nome da cadeira<input autoFocus value={prod.base} onChange={e => setProd({ ...prod, base: e.target.value })} placeholder="Ex.: Luna" /></label>
        {prod.base.trim() && <div className="muted">Vai se chamar: <b>{nomeProduto(prod.base.trim(), prod.tipo)}</b> · {CAIXAS[prod.tipo].qtd} cadeiras por caixa</div>}
        {verValores() && perfil.papel === "fornecedor" && <label>Valor de cada caixa pronta (R$)<input type="number" step="0.01" min="0" inputMode="decimal" value={prod.valor ?? ""} onChange={e => setProd({ ...prod, valor: e.target.value })} placeholder="Ex.: 85,00 — aparece no estoque e na nota de entrega" /></label>}
        <div className="muted">O tecido você escolhe no pedido e no estoque. Depois de salvar, clique no produto para montar a composição (tecido, estrutura, espuma, cola...) por caixa.</div>
        <div className="row"><button className="btn primary">Salvar produto</button><button type="button" className="btn" onClick={() => { setProd(null); setErro(""); }}>Cancelar</button></div>
      </form>}
      
      {erro && <div className="err" style={{ marginBottom: 10 }}>{erro}</div>}
      {ok && <div style={{ background: "#dcfce7", color: "#166534", padding: "8px 12px", borderRadius: 8, marginBottom: 10, fontSize: 14 }}>{ok}</div>}

      {aba === "fichas" && (<>
        {cadeiras.filter(c => c.ativo).length > 0 && <div className="row no-print" style={{ margin: "4px 0 10px", flexWrap: "wrap" }}>
          <label style={{ flexDirection: "row", alignItems: "center", gap: 6, fontSize: 14 }}><input type="checkbox" style={{ width: 18, height: 18 }} checked={excl.size > 0 && excl.size === cadeiras.filter(c => c.ativo).length} onChange={e => setExcl(e.target.checked ? new Set(cadeiras.filter(c => c.ativo).map(c => c.id)) : new Set())} /> Selecionar todos</label>
          {excl.size > 0 && <button className="btn sm" style={{ color: "#b42318" }} onClick={() => excluirProdutos([...excl])}><Trash2 size={14} /> Excluir selecionados ({excl.size})</button>}
        </div>}
        {cadeiras.filter(c => c.ativo).map(c => {
          const n = pecasDe(c.id).length, fi = fichaDe(c.id);
          return (
            <div key={c.id} className="cadrow" onClick={() => { setSel(c.id); setErro(""); }}>
              <input type="checkbox" aria-label={`Selecionar ${c.nome}`} style={{ width: 18, height: 18, flex: "none" }} checked={excl.has(c.id)} onClick={e => e.stopPropagation()} onChange={e => setExcl(m => { const x = new Set(m); e.target.checked ? x.add(c.id) : x.delete(c.id); return x; })} />
              <div style={{ flex: 1 }}><b>{c.nome}</b><div className="muted">{c.qtd_cadeiras ? `${CAIXAS[c.tipo_caixa]?.rot || c.qtd_cadeiras + " cadeiras"} por caixa` : "quantidade de cadeiras não informada"} · {n ? `${n} ${n === 1 ? "peça" : "peças"} na composição` : "sem composição ainda"}{verValores() && perfil.papel === "fornecedor" && (() => { const v = valores.find(x => x.cadeira_id === c.id && x.empresa_id === perfil.empresa_id); return v ? ` · ${moeda(v.valor)} por caixa` : " · sem valor da caixa"; })()}{verValores() && n > 0 && (() => { const cc = custoCaixa(c.id, ""); return ` · custo ${cc.faltam ? "parcial " : ""}${moeda(cc.total)}`; })()}</div></div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn sm" title="Excluir produto" aria-label={`Excluir ${c.nome}`} onClick={e => { e.stopPropagation(); excluirProdutos([c.id]); }}><Trash2 size={14} /></button>
                <button className="btn sm" title="Editar produto" aria-label={`Editar ${c.nome}`} onClick={e => { e.stopPropagation(); setProd({ id: c.id, base: c.nome_base || c.nome, tipo: c.tipo_caixa || (c.qtd_cadeiras === 4 ? "4" : "2"), valor: valores.find(v => v.cadeira_id === c.id && v.empresa_id === perfil.empresa_id)?.valor ?? "" }); window.scrollTo?.({ top: 0, behavior: "smooth" }); }}><Pencil size={14} /></button>
                <span className={"pill " + (n ? "ok" : "cinza")}>{n ? "Composição pronta" : "Montar composição"}</span>
              </div>
            </div>
          );
        })}
        {!cadeiras.filter(c => c.ativo).length && <p className="muted">Nenhum produto cadastrado ainda. Clique em “Novo produto”.</p>}
      </>)}

      {aba === "calcular" && (<>
        <p className="muted" style={{ marginTop: 0 }}>Escolha os pedidos em aberto. O sistema calcula o material do que ainda falta chegar (caixas pedidas menos as já recebidas) e compara com o seu estoque.</p>
        {!pedidos.length && <p className="muted">Nenhum pedido em aberto.</p>}
        {pedidos.map(p => {
          const its = pedItens.filter(i => i.pedido_id === p.id);
          return (
            <label key={p.id} className="chk" style={{ flexDirection: "row" }}>
              <input type="checkbox" checked={marcadosEf.includes(p.id)} onChange={e => setMarcados(e.target.checked ? [...marcadosEf, p.id] : marcadosEf.filter(x => x !== p.id))} />
              <span><b>Pedido #{p.numero}</b> · entrega {fmtData(p.data_entrega)}<span className="muted"> · {its.map(i => `${cadeiras.find(c => c.id === i.cadeira_id)?.nome} ${corTxt(cores.find(c => c.id === i.cor_id)).replace("Tecido ", "")} (${i.caixas - i.caixas_recebidas} cx)`).join(", ")}</span></span>
            </label>
          );
        })}

        {calc.semFicha.length > 0 && <div className="err" style={{ margin: "10px 0" }}><AlertTriangle size={14} /> Sem ficha técnica (não entram no cálculo): {calc.semFicha.join(", ")}</div>}

        {calc.lista.length > 0 && (<>
          <h3 style={{ margin: "16px 0 6px" }}>Material necessário — {calc.cadeirasTot} caixas{calc.cadeirasUn ? ` (${calc.cadeirasUn} cadeiras)` : ""}</h3>
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead><tr><th>Material</th><th>Precisa</th><th>No estoque</th><th>Falta</th><th>Origem</th></tr></thead>
              <tbody>
                {calc.lista.map(l => (
                  <tr key={l.chave}>
                    <td><b>{l.rotulo}</b><div className="muted" style={{ fontSize: 12 }}>{[...l.usos].join(" · ")}</div>
                      {!l.vinculado && <div style={{ fontSize: 12, color: "#92400e" }}>sem item no estoque{l.tipo === "tecido" ? " com o número deste tecido" : " vinculado"}</div>}</td>
                    <td>{qtd(l.necessario)} {l.un}</td>
                    <td>{l.vinculado ? `${qtd(l.saldo)} ${l.un}` : "—"}</td>
                    <td>{l.falta > 0 ? <span className="pill falta">{qtd(Math.ceil(l.falta * 1000) / 1000)} {l.un}</span> : <span className="pill ok">Ok</span>}</td>
                    <td>{ORIGEM[l.origem]}{l.fornecedor && <div className="muted">{l.fornecedor}</div>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {faltasAlmox.length > 0 && (
            <div className="linha" style={{ marginTop: 14 }}>
              <b>Falta material que o almoxarife da Cel fornece</b>
              <div className="muted">{faltasAlmox.map(l => `${l.rotulo}: ${qtd(Math.ceil(l.falta * 1000) / 1000)} ${l.un}`).join(" · ")}</div>
              {semMatch.length > 0 && <div style={{ color: "#92400e", fontSize: 13 }}>Não estão no catálogo do almoxarife (peça para ele cadastrar): {semMatch.map(l => l.rotulo).join(", ")}</div>}
              <div><button className="btn primary" disabled={!comMatch.length} onClick={abrirSolicitar}>Gerar solicitação ao almoxarife ({comMatch.length} {comMatch.length === 1 ? "item" : "itens"})</button></div>
            </div>
          )}
          {textoCompra.map((t, i) => (
            <div className="linha" key={i} style={{ marginTop: 10 }}>
              <div className="pre">{t}</div>
              <div><button className="btn sm" onClick={() => copiar(t, i)}>{copiado === i ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar para enviar ao fornecedor</>}</button></div>
            </div>
          ))}
          {faltasAlmox.length === 0 && faltasExt.length === 0 && <div className="pill ok" style={{ display: "inline-block", marginTop: 12 }}>Tudo que os pedidos precisam está no estoque.</div>}
        </>)}
      </>)}

      {modal?.tipo === "solicitar" && (
        <div className="modal-bg"><form onSubmit={enviarSolicitacao} className="card modal" style={{ display: "grid", gap: 10 }}>
          <h2 style={{ margin: 0 }}>Solicitar ao almoxarife</h2>
          <div className="muted">{comMatch.map(l => `${l.rotulo}: ${qtd(Math.ceil(l.falta * 1000) / 1000)} ${l.un}`).join(" · ")}</div>
          <label>Como vai receber?
            <select value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value })}><option value="coleta">Solicitar coleta (eu busco)</option><option value="entrega">Mandar entregar</option></select>
          </label>
          <label>Observação<input value={f.obs} onChange={e => setF({ ...f, obs: e.target.value })} /></label>
          {erro && <div className="err">{erro}</div>}
          <div className="row"><button className="btn primary" disabled={busy}>{busy ? "Enviando..." : "Enviar solicitação"}</button><button type="button" className="btn" onClick={() => setModal(null)}>Cancelar</button></div>
        </form></div>
      )}
    </div>
  );
}
