import { useEffect, useState, useMemo } from "react";
import { History } from "lucide-react";
import { supabase } from "./supabaseClient.js";
import { Modal } from "./rhLib.jsx";
import { moeda, verValores } from "./permissoes.js";

const TIPOS = { material: "Matéria-prima", caixa: "Valor da caixa", peca: "Peça da composição" };
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const dh = (s) => { const d = new Date(s); return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };

export function BotaoHistorico({ tipo, label = "Histórico de preços" }) {
  const [aberto, setAberto] = useState(false);
  if (!verValores()) return null;
  return <>
    <button type="button" className="btn" onClick={() => setAberto(true)}><History size={14} /> {label}</button>
    {aberto && <HistoricoPrecos tipoInicial={tipo} onClose={() => setAberto(false)} />}
  </>;
}

export default function HistoricoPrecos({ tipoInicial = "", onClose }) {
  const [dados, setDados] = useState(null); const [erro, setErro] = useState("");
  const [tipo, setTipo] = useState(tipoInicial); const [busca, setBusca] = useState("");
  useEffect(() => { (async () => {
    const { data, error } = await supabase.from("preco_historico").select("*").order("created_at", { ascending: false }).limit(2000);
    if (error) return setErro(error.message); setDados(data);
  })(); }, []);
  const lista = useMemo(() => (dados || []).filter(x => (!tipo || x.tipo === tipo) && (!busca || norm(x.nome).includes(norm(busca)))), [dados, tipo, busca]);
  const un = (x) => x.tipo === "caixa" ? "" : x.unidade ? ` / ${x.unidade}` : "";
  const v = (n, x) => n == null ? "—" : moeda(n) + un(x);
  return (
    <Modal titulo="Histórico de preços" onClose={onClose}>
      {erro && <div className="err">{erro}</div>}
      <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <select value={tipo} onChange={e => setTipo(e.target.value)}><option value="">Todos os tipos</option>{Object.entries(TIPOS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        <input placeholder="Pesquisar item…" value={busca} onChange={e => setBusca(e.target.value)} style={{ flex: 1, minWidth: 140 }} />
      </div>
      {!dados && !erro && <p>Carregando…</p>}
      {dados && !lista.length && <p className="muted">Nenhuma troca de preço registrada{tipo || busca ? " com esse filtro" : " ainda"}. As trocas feitas daqui para frente aparecem aqui.</p>}
      <div style={{ overflowX: "auto" }}>
        {lista.length > 0 && <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr style={{ textAlign: "left", color: "#6b7385", fontSize: 12 }}><th>Quando</th><th>Item</th><th style={{ textAlign: "right" }}>Antes</th><th style={{ textAlign: "right" }}>Depois</th><th>Quem</th></tr></thead>
          <tbody>{lista.map(x => {
            const dif = x.valor_anterior > 0 && x.valor_novo != null ? (x.valor_novo - x.valor_anterior) / x.valor_anterior * 100 : null;
            return <tr key={x.id} style={{ borderTop: "1px solid #eceef3" }}>
              <td style={{ whiteSpace: "nowrap", padding: "6px 6px 6px 0" }}>{dh(x.created_at)}</td>
              <td>{x.nome}<div className="muted" style={{ fontSize: 12 }}>{TIPOS[x.tipo]}</div></td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{v(x.valor_anterior, x)}</td>
              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}><b>{v(x.valor_novo, x)}</b>{dif != null && <div style={{ fontSize: 12, color: dif > 0 ? "#b91c1c" : "#166534" }}>{dif > 0 ? "▲" : "▼"} {Math.abs(dif).toFixed(1).replace(".", ",")}%</div>}</td>
              <td style={{ padding: "0 0 0 8px" }}>{x.alterado_por_nome || "—"}</td></tr>;
          })}</tbody></table>}
      </div>
    </Modal>
  );
}
