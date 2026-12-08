// Módulos que uma terceirizada pode ter e permissões de cada usuário.
// A liberação por módulo também é garantida no banco (política "modulo_*" e função tem_modulo);
// o "ver valores" esconde preços e totais nas telas.
export const MODULOS = [
  { k: "pedidos", n: "Pedidos", d: "Pedidos de cadeiras e prazos" },
  { k: "calendario", n: "Calendário", d: "Entregas por data" },
  { k: "estoque", n: "Estoque", d: "Produtos prontos" },
  { k: "materia", n: "Matéria-prima", d: "Tecidos, espumas e insumos" },
  { k: "requisicoes", n: "Requisições", d: "Material retirado e valor devido" },
  { k: "fichas", n: "Produtos e fichas", d: "Produtos (caixas) e a composição de cada um" },
  { k: "carregamento", n: "Carregamento", d: "Montagem de cargas" },
  { k: "entregas", n: "Entregas", d: "Comprovante de entrega em 2 vias" },
  { k: "acerto", n: "Acerto", d: "Entregas menos requisições, relatório e lançamento no Financeiro" },
  { k: "solicitacoes", n: "Solicitações", d: "Coletas e entregas de material" },
  { k: "rh", n: "RH", d: "Equipe, ponto, vales e 13º" },
  { k: "financeiro", n: "Financeiro", d: "Contas, cheques e saldos" },
];
export const TODOS = MODULOS.map(m => m.k);

let semValores = false;
export const definirVerValores = (v) => { semValores = !v; };
export const verValores = () => !semValores;
export const moeda = (n) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// mostra o valor ou "R$ ••••" para quem não pode ver preços
export const brlP = (n) => (semValores ? "R$ ••••" : moeda(n));

// módulos que o usuário enxerga: só terceirizada é limitada (empresa ∩ usuário)
export const moduloLiberado = (perfil, modulosEmpresa, k) => {
  if (perfil.papel !== "fornecedor") return true;
  if (!modulosEmpresa || !modulosEmpresa.includes(k)) return false;
  return !perfil.modulos || perfil.modulos.includes(k);
};
