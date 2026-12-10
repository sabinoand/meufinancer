// Seções do menu lateral de cada módulo. {h} = título de grupo, {k,n} = item.
const EST = [{ k: "estoque", n: "Estoque" }, { k: "historico", n: "Histórico" }];
export const SECOES = {
  estoque: EST, materia: EST, almoxarifado: EST,
  carregamento: [{ k: "plano", n: "Planejar" }, { k: "hist", n: "Salvos" }, { h: "Cadastros" }, { k: "cam", n: "Caminhões" }, { k: "cx", n: "Tipos de caixa" }],
  financeiro: [{ k: "indicadores", n: "Indicadores" }, { k: "visao", n: "Visão geral" }, { h: "Contas" }, { k: "pagar", n: "Contas a pagar" }, { k: "receber", n: "Contas a receber" }, { k: "duplicatas", n: "Duplicatas por cliente/fornecedor" }, { k: "pessoas", n: "Fornecedores e clientes" }, { k: "repeticoes", n: "Repetições automáticas" }, { h: "Caixa e bancos" }, { k: "contas", n: "Contas e saldos" }, { k: "cheques", n: "Cheques" }, { k: "movimentos", n: "Transferências e avulsos" }, { k: "conciliar", n: "Conciliar com o extrato" }, { h: "Análises" }, { k: "gastos", n: "Gastos por fornecedor" }, { k: "fluxo", n: "Fluxo projetado" }, { k: "relatorio", n: "Relatório do período" }, { k: "resultado", n: "Resultado por grupo" }, { k: "categorias", n: "Categorias e grupos" }, { k: "exportar", n: "Exportar" }],
  acerto: [{ k: "novo", n: "Novo acerto" }, { k: "hist", n: "Acertos fechados" }],
  requisicoes: [{ k: "lista", n: "Requisições" }, { k: "resumo", n: "Quanto retirei" }],
  entregas: [{ k: "lista", n: "Entregas" }, { k: "resumo", n: "Quanto entreguei" }, { k: "dados", n: "Dados do documento" }],
  fichas: [{ k: "fichas", n: "Produtos e composição" }, { k: "calcular", n: "Calcular pedidos" }],
  rh: [
    { k: "visao", n: "Visão geral" },
    { h: "Equipe" }, { k: "func", n: "Funcionários" }, { k: "setores", n: "Setores" },
    { h: "Contratações e demissões" }, { k: "turn", n: "Turnover" }, { k: "adm", n: "Contratações" }, { k: "des", n: "Demissões" },
    { h: "Experiência" }, { k: "exp", n: "Em andamento" }, { k: "exp_hist", n: "Avaliados" },
    { h: "Ausências" }, { k: "aus", n: "Atestados e faltas" },
    { h: "Saúde e segurança" }, { k: "exames", n: "Exames" }, { k: "epi", n: "Controle de EPI" }, { k: "epi_fichas", n: "Fichas de entrega" }, { k: "epi_tipos", n: "Tipos de EPI" },
    { h: "Ponto" }, { k: "ponto", n: "Cartão individual" }, { k: "ponto_res", n: "Resumo do mês" },
    { h: "Dinheiro" }, { k: "folha", n: "Folha do mês" }, { k: "vales", n: "Vales" }, { k: "dec", n: "13º salário" }
  ]
};
export const tituloSecao = (mod, k) => (SECOES[mod] || []).find(x => x.k === k)?.n || "";
