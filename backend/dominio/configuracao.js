// Padrão global em core_configuracao e personalização das abas em core_equipeaba.
// Sem configuração por equipe, mantém o painel existente. O superusuário conserva
// o acesso; liberação de seção nunca concede nível de administrador ou edição.

import { agoraParaBanco } from "./tempo.js";
import { createHash } from "node:crypto";
import { podeAdministrar } from "./permissoes.js";

/** Mesmos grupos e destinos da navegação; regras de edição continuam no nível da conta. */
export const ABAS_DO_PAINEL = [
  { aba: "visao", rotulo: "Visão geral", grupo: "Operações", rota: "/" },
  { aba: "agenda", rotulo: "Agenda", grupo: "Minha rotina", rota: "/agenda/" },
  { aba: "demandas", rotulo: "Minhas demandas", grupo: "Minha rotina", rota: "/demandas/" },
  { aba: "chamados", rotulo: "Chamados", grupo: "Operações", rota: "/chamados/" },
  { aba: "projetos", rotulo: "Projetos", grupo: "Operações", rota: "/projetos/" },
  { aba: "arquivos", rotulo: "Documentos", grupo: "Recursos", rota: "/arquivos/" },
  { aba: "mural", rotulo: "Comunicados", grupo: "Comunicação", rota: "/mural/" },
  { aba: "chat", rotulo: "Conversas", grupo: "Comunicação", rota: "/chat/" },
  { aba: "metricas", rotulo: "Métricas de canais", grupo: "Marketing", rota: "/metricas/" },
  { aba: "influenciadores", rotulo: "Influenciadores", grupo: "Marketing", rota: "/influenciadores/" },
  { aba: "perfis", rotulo: "Perfis institucionais", grupo: "Marketing", rota: "/perfis/" },
  { aba: "equipe", rotulo: "Colaboradores", grupo: "Recursos", rota: "/equipe/" },
  { aba: "administracao", rotulo: "Administração", grupo: "Gestão", rota: "/administracao/" },
  { aba: "conexoes", rotulo: "Conexões", grupo: "Gestão", rota: "/conexoes/" },
];
export const abaPrincipal = (aba) => ["esteira", "pauta", "fluxo"].includes(aba) ? "projetos" : aba;

/** As abas que podem ficar escondidas: chave da aba -> rotulo. */
export const ABAS_OCULTAVEIS = [
  ["chat", "Conversas"],
  ["conexoes", "Conexões"],
  ["perfis", "Perfis institucionais"],
];

const chaveDaAba = (aba) => `aba_${aba}_visivel`;

/**
 * O Mural é da empresa inteira (03/11/2026): toda conta logada o vê, qualquer que
 * seja o nível ou a configuração das equipes. Nenhuma regra o esconde.
 */
const ABAS_DE_TODOS = new Set(["mural", "chamados"]);

/**
 * Abas em desenvolvimento que são SÓ da Administração. Hoje não há nenhuma: a única era
 * Áreas de trabalho, retirada em 25/11/2026 para ser refeita. Uma aba posta aqui (e em
 * ABAS_OCULTAVEIS) nasce trancada:
 * Enquanto o superusuário não as libera em "Abas em desenvolvimento", quem administra
 * as vê e mais ninguém — nem a equipe que tinha a aba marcada em "Abas por equipe"
 * (nas outras abas ocultáveis, a regra da equipe vale mais que o padrão). Liberada,
 * volta a ser uma aba comum, com as regras das equipes.
 */
const ABAS_SO_DA_ADMINISTRACAO = new Set();
export const soDaAdministracao = (aba, globais) => ABAS_SO_DA_ADMINISTRACAO.has(aba) && !globais?.[aba];

// As fontes das Metricas que uma equipe pode ver (04/11/2026): os tres produtos do RD
// Station e cada canal de core_metrica (as plataformas integradas e os lancados a mao).
// Sem personalizacao (nenhuma linha em core_equipefonte), a equipe ve todas; quem
// administra e o superusuario veem todas; quem nao tem equipe nao ve nenhuma
// (05/11/2026: conta sem equipe nao tem acesso a nada ate entrar numa). Varias equipes: a uniao.
const FONTES_DAS_METRICAS = [
  ["rd_marketing", "RD Station Marketing", "Marketing"],
  ["rd_conversas", "RD Station Conversas", "Atendimento"],
  ["rd_crm", "RD Station Comercial (CRM)", "Vendas"],
  ["trafego", "Tráfego pago (Meta Ads)", "Anúncios"],
  ["google_ads", "Google Ads", "Anúncios"],
  ["youtube", "YouTube", "Canais"],
  ["instagram", "Instagram", "Canais"],
  ["kwai", "Kwai", "Canais"],
  ["podcast", "Podcast", "Canais"],
  ["tiktok", "TikTok", "Canais"],
  ["whatsapp", "WhatsApp", "Canais"],
  ["interno", "Interno", "Canais"],
];
const TODAS_AS_FONTES = new Set(FONTES_DAS_METRICAS.map(([f]) => f));

/** As fontes das Metricas que esta conta ve (um Set de chaves). */
export async function fontesDaConta(banco, usuario) {
  if (!usuario || usuario.is_superuser || (Array.isArray(usuario.grupos) && podeAdministrar(usuario))) return new Set(TODAS_AS_FONTES);
  const equipes = await banco.consultar("SELECT m.equipe_id FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id WHERE r.usuario_id = ?", [usuario.id]);
  if (!equipes.length) return new Set();
  const ids = equipes.map((e) => e.equipe_id);
  const regras = await banco.consultar(`SELECT equipe_id, fonte, liberada FROM core_equipefonte WHERE equipe_id IN (${ids.map(() => "?").join(",")})`, ids);
  const vistas = new Set();
  for (const id of ids) {
    const daEquipe = regras.filter((r) => r.equipe_id === id);
    if (!daEquipe.length) return new Set(TODAS_AS_FONTES); // equipe sem personalizacao: tudo
    for (const r of daEquipe) if (r.liberada && TODAS_AS_FONTES.has(r.fonte)) vistas.add(r.fonte);
  }
  return vistas;
}

export async function gravarConfiguracao(banco, chave, valor) {
  const agora = agoraParaBanco();
  const r = await banco.executar("UPDATE core_configuracao SET valor = ?, atualizado_em = ? WHERE chave = ?", [String(valor), agora, chave]);
  if (!r.alterados) await banco.inserir("core_configuracao", { chave, valor: String(valor), atualizado_em: agora }, { retorno: null });
}

/** { conexoes: false, perfis: true }: o que esta liberado para todo mundo. */
export async function abasLiberadas(banco) {
  const linhas = await banco.consultar("SELECT chave, valor FROM core_configuracao WHERE chave LIKE 'aba_%_visivel'");
  const mapa = new Map(linhas.map((l) => [l.chave, l.valor === "1"]));
  return Object.fromEntries(ABAS_OCULTAVEIS.map(([aba]) => [aba, mapa.get(chaveDaAba(aba)) ?? false]));
}

export async function liberarAba(banco, aba, visivel) {
  // Chaves antigas sao aceitas por ferramentas de manutencao; a esteira agora
  // pertence a Projetos e nao e mais uma aba que possa ser escondida sozinha.
  if (["esteira", "pauta", "fluxo"].includes(aba) || ABAS_DE_TODOS.has(aba)) return;
  if (!ABAS_OCULTAVEIS.some(([a]) => a === aba)) throw new Error(`aba desconhecida: ${aba}`);
  await gravarConfiguracao(banco, chaveDaAba(aba), visivel ? "1" : "0");
}

/** Acesso efetivo da conta, com os aliases antigos das esteiras dentro de Projetos. */
export function veAba(usuario, aba, liberadas) {
  if (!usuario) return false;
  if (usuario.is_superuser) return true;
  if (liberadas?.semEquipe) return false; // conta sem equipe: nada, nem o Mural
  aba = abaPrincipal(aba);
  if (ABAS_DE_TODOS.has(aba)) return true;
  if (aba === "administracao" && !podeAdministrar(usuario)) return false;
  if (Object.hasOwn(liberadas ?? {}, aba)) return Boolean(liberadas[aba]);
  if (!ABAS_OCULTAVEIS.some(([a]) => a === aba)) return true;
  return Boolean(liberadas?.[aba]);
}

const padraoDasAbas = (globais) => Object.fromEntries(ABAS_DO_PAINEL.map(({ aba }) => [aba, ABAS_OCULTAVEIS.some(([a]) => a === aba) ? Boolean(globais[aba]) : true]));

/**
 * Várias equipes: basta uma liberar. Sem personalização, conserva o padrão global.
 * Conta SEM equipe (05/11/2026): não vê aba nenhuma — só o próprio perfil, a senha e
 * sair — até alguém da Administração a pôr numa equipe (`semEquipe: true` no resultado,
 * que `veAba` respeita antes de qualquer outra regra). Quem administra e o superusuário
 * não dependem de equipe.
 */
export async function abasDaConta(banco, usuario, globais) {
  const padrao = padraoDasAbas(globais);
  if (!usuario || usuario.is_superuser || (Array.isArray(usuario.grupos) && podeAdministrar(usuario))) {
    return { ...padrao, ...Object.fromEntries([...ABAS_SO_DA_ADMINISTRACAO].map((aba) => [aba, true])) };
  }
  const equipes = await banco.consultar(`SELECT m.equipe_id FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id WHERE r.usuario_id = ?`, [usuario.id]);
  if (!equipes.length) return { ...Object.fromEntries(ABAS_DO_PAINEL.map(({ aba }) => [aba, false])), semEquipe: true };
  const ids = equipes.map((e) => e.equipe_id);
  const regras = await banco.consultar(`SELECT equipe_id, aba, liberada FROM core_equipeaba WHERE equipe_id IN (${ids.map(() => "?").join(",")})`, ids);
  return Object.fromEntries(ABAS_DO_PAINEL.map(({ aba }) => [aba, ABAS_DE_TODOS.has(aba) || (!soDaAdministracao(aba, globais) && ids.some((id) => {
    const regra = regras.find((r) => r.equipe_id === id && r.aba === aba);
    return regra ? Boolean(regra.liberada) : padrao[aba];
  }))]));
}

export async function acessosDaEquipe(banco, equipeId) {
  const equipe = await banco.um("SELECT id, nome, cor FROM core_equipe WHERE id = ?", [equipeId]);
  if (!equipe) return null;
  const regras = await banco.consultar("SELECT aba, liberada, atualizado_em FROM core_equipeaba WHERE equipe_id = ? ORDER BY aba", [equipeId]);
  const regrasDeFonte = await banco.consultar("SELECT fonte, liberada, atualizado_em FROM core_equipefonte WHERE equipe_id = ? ORDER BY fonte", [equipeId]);
  const fontes = FONTES_DAS_METRICAS.map(([fonte, rotulo, grupo]) => ({
    fonte, rotulo, grupo,
    liberada: regrasDeFonte.length ? Boolean(regrasDeFonte.find((r) => r.fonte === fonte)?.liberada) : true,
  }));
  const globais = await abasLiberadas(banco);
  const padrao = padraoDasAbas(globais);
  const abas = ABAS_DO_PAINEL.map((a) => ({
    ...a,
    de_todos: ABAS_DE_TODOS.has(a.aba),
    so_administracao: soDaAdministracao(a.aba, globais),
    liberada: ABAS_DE_TODOS.has(a.aba) || (!soDaAdministracao(a.aba, globais) && regras.some((r) => r.aba === a.aba) ? Boolean(regras.find((r) => r.aba === a.aba).liberada) : padrao[a.aba]),
  }));
  const versao = createHash("sha256").update(JSON.stringify([regras, padrao, regrasDeFonte])).digest("hex");
  return { equipe, abas, fontes, versao, personalizada: regras.length > 0 || regrasDeFonte.length > 0 };
}

/** Snapshot completo e bloqueio do registro da equipe: duas telas não sobrescrevem uma à outra. */
export async function salvarAbasDaEquipe(banco, equipeId, permitidas, versao, restaurar = false, fontesPermitidas = null) {
  if (!Array.isArray(permitidas) || permitidas.some((aba) => !ABAS_DO_PAINEL.some((a) => a.aba === aba))) return { invalido: true };
  if (fontesPermitidas !== null && (!Array.isArray(fontesPermitidas) || fontesPermitidas.some((f) => !TODAS_AS_FONTES.has(f)))) return { invalido: true };
  return banco.transacao(async (tx) => {
    await tx.executar("UPDATE core_equipe SET atualizado_em = atualizado_em WHERE id = ?", [equipeId]);
    const atual = await acessosDaEquipe(tx, equipeId);
    if (!atual) return { inexistente: true };
    if (atual.versao !== versao) return { conflito: true };
    await tx.executar("DELETE FROM core_equipeaba WHERE equipe_id = ?", [equipeId]);
    if (!restaurar) for (const { aba } of ABAS_DO_PAINEL) await tx.inserir("core_equipeaba", { equipe_id: equipeId, aba, liberada: Number(ABAS_DE_TODOS.has(aba) || permitidas.includes(aba) || atual.abas.some((a) => a.aba === aba && a.so_administracao)), atualizado_em: agoraParaBanco() }, { retorno: null });
    // As fontes das Metricas: sem a lista (null) nao mexe; com ela, personaliza (ou restaura, apagando).
    if (restaurar || fontesPermitidas !== null) await tx.executar("DELETE FROM core_equipefonte WHERE equipe_id = ?", [equipeId]);
    if (!restaurar && fontesPermitidas !== null) for (const [fonte] of FONTES_DAS_METRICAS) await tx.inserir("core_equipefonte", { equipe_id: equipeId, fonte, liberada: Number(fontesPermitidas.includes(fonte)), atualizado_em: agoraParaBanco() }, { retorno: null });
    return { ok: true };
  });
}
