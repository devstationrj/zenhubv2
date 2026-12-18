// Migracoes: mudancas no esquema, numeradas, aplicadas uma vez cada.
//
// O que ja foi aplicado fica na tabela `migracoes_node`. Rodar de novo e
// seguro — so o que falta e feito. Mexeu em coluna? Acrescente uma migracao
// nova no fim da lista; nunca edite uma que ja foi aplicada em algum lugar.

import { agoraParaBanco } from "../dominio/tempo.js";
import { ddlChamados } from "./esquema-ti.js";
import { ddlCorporativo } from "./esquema-corporativo.js";
import { separarEsteirasExistentes } from "../dominio/projetos.js";
import {
  ddlAreasTrabalho,
  ddlPesquisaAnonima,
  ddlAgendaConjunta,
  ddlChatFixadas,
  ddlChatArquivadas,
  ddlEquipeSemLider,
  ddlEquipeEditaMural,
  marketingEditaOMural,
  ddlPushInscricoes,
  ddlAbasPorEquipe,
  ddlMidiasTrello,
  ddlOrganizacaoDosQuadros,
  ddlVisaoPessoal,
  ddlEsteirasPorProjeto,
  ddlDemandasCompletas,
  ddlAgendaCompartilhada, ddlAnexos, ddlAnexosDaAgenda, ddlBase, ddlBiografiaDaEquipe, ddlCapasDeProjeto, ddlChatRicoENotificacoes, ddlConversasApagaveis, ddlEquipes,
  ddlAjusteDeImagem, ddlAlcancePorEquipe, ddlArquivosAnexados, atribuirAoMarketing, ddlCapaDeInfluenciador, ddlEsteira, ddlMuralCarrossel, ddlFotoDaEquipe, ddlGruposDoChat, ddlMuralEChat, ddlPedidosDeAcesso, ddlQuadros,
} from "./esquema.js";

// Os tres niveis de acesso. Sao dados do sistema, nao cadastro do dia a dia:
// nascem com o banco, nunca a mao.
export const GRUPOS = ["Administracao", "Marketing", "Diretoria"];

/** As etapas com que a esteira nasce (migracao 0012): [nome, cor, descricao, entregue]. */
const ETAPAS_INICIAIS = [
  ["Pedido", "azul", "O que chegou e ainda não começou.", false],
  ["Roteiro", "roxo", "Texto, pauta e referências sendo escritos.", false],
  ["Produção", "laranja", "Gravação, arte ou edição em andamento.", false],
  ["Revisão", "ciano", "Pronto para alguém conferir.", false],
  ["Aprovação", "rosa", "Esperando o sim de quem aprova.", false],
  ["Publicado", "verde", "No ar. Fim da esteira.", true],
];

async function garantirGrupos(banco) {
  for (const nome of GRUPOS) {
    const existe = await banco.um("SELECT id FROM auth_group WHERE name = ?", [nome]);
    if (!existe) await banco.inserir("auth_group", { name: nome });
  }
}

export const MIGRACOES = [
  {
    id: "0001_base",
    descricao: "Tabelas do painel, contas, sessoes e os grupos de acesso.",
    async aplicar(tx) {
      await tx.executarDdl(ddlBase(tx.dialeto));
      await garantirGrupos(tx);
    },
  },
  {
    id: "0002_anexos",
    descricao: "Varias imagens por demanda; a arte que ja existia vira o primeiro anexo (e continua de capa).",
    async aplicar(tx) {
      await tx.executarDdl(ddlAnexos(tx.dialeto));
      await tx.executar(
        `INSERT INTO core_anexo (demanda_id, arquivo, nome, criado_em, usuario_id)
         SELECT id, imagem, 'arte', atualizado_em, NULL FROM core_demanda WHERE imagem <> ''`,
      );
    },
  },
  {
    id: "0003_imagens_da_agenda",
    descricao: "Imagens no item da agenda, com capa no cartão — como na demanda.",
    async aplicar(tx) {
      await tx.executarDdl(ddlAnexosDaAgenda(tx.dialeto));
    },
  },
  {
    id: "0004_sem_21live_e_novelinhas",
    descricao: "A 21 Live e as novelinhas saíram da central: a tabela das novelinhas some, e o canal delas sai de onde estava.",
    async aplicar(tx) {
      const fora = ["21live", "novelinhas"];
      await tx.executar("DELETE FROM core_metrica WHERE canal IN (?, ?)", fora);
      await tx.executar("UPDATE core_demanda SET canal = '' WHERE canal IN (?, ?)", fora);
      await tx.executar("UPDATE core_itemagenda SET canal = '' WHERE canal IN (?, ?)", fora);
      await tx.executar("UPDATE core_influenciador SET rede = '' WHERE rede IN (?, ?)", fora);
      await tx.executar("UPDATE core_perfildiretor SET rede = '' WHERE rede IN (?, ?)", fora);
      await tx.executarDdl(["DROP TABLE IF EXISTS core_novelinha"]);
    },
  },
  {
    id: "0005_foto_e_lider_da_equipe",
    descricao: "A pessoa da equipe ganha foto, e uma delas pode ser marcada como líder (aparece no topo da tela Equipe).",
    async aplicar(tx) {
      await tx.executarDdl(ddlFotoDaEquipe(tx.dialeto));
    },
  },
  {
    id: "0006_biografia_da_equipe",
    descricao: "A pessoa da equipe ganha uma biografia curta, mostrada no cartão dela.",
    async aplicar(tx) {
      await tx.executarDdl(ddlBiografiaDaEquipe(tx.dialeto));
    },
  },
  {
    id: "0007_quadros_pessoais",
    descricao:
      "As Demandas recomeçam do zero como quadros pessoais (listas, cartões de demanda e de anotação, " +
      "compartilháveis). O quadro antigo do time, o histórico e as imagens das demandas saem. " +
      "Os arquivos antigos ficam em media/demandas/ e podem ser apagados à mão.",
    async aplicar(tx) {
      await tx.executarDdl(ddlQuadros(tx.dialeto));
    },
  },
  {
    id: "0008_pedidos_de_acesso",
    descricao: "Quem não tem conta pede acesso pelo e-mail na tela de entrar; quem administra aceita ou recusa na Administração.",
    async aplicar(tx) {
      await tx.executarDdl(ddlPedidosDeAcesso(tx.dialeto));
    },
  },
  {
    id: "0009_equipes_e_configuracao",
    descricao: "Equipes (setores com líder e membros, uma pessoa em várias) e a configuração do painel (abas em desenvolvimento).",
    async aplicar(tx) {
      await tx.executarDdl(ddlEquipes(tx.dialeto));
    },
  },
  {
    id: "0010_capas_de_projeto",
    descricao: "O cartão do projeto ganha capa, cor, borda e fonte do título; o arquivo ganha capa.",
    async aplicar(tx) {
      await tx.executarDdl(ddlCapasDeProjeto(tx.dialeto));
    },
  },
  {
    id: "0011_agenda_compartilhada",
    descricao: "O item da agenda diz quem o vê: todo mundo, só uma equipe ou só quem criou.",
    async aplicar(tx) {
      await tx.executarDdl(ddlAgendaCompartilhada(tx.dialeto));
    },
  },
  {
    id: "0012_esteira",
    descricao: "A esteira de produção: as etapas do trabalho (com a equipe que recebe em cada passo) e os trabalhos que andam por elas.",
    async aplicar(tx) {
      await tx.executarDdl(ddlEsteira(tx.dialeto));
      // As etapas iniciais; cada uma pode ser renomeada, movida ou apagada no Zen Fluxo.
      const agora = agoraParaBanco();
      for (const [posicao, [nome, cor, descricao, entregue]] of ETAPAS_INICIAIS.entries()) {
        await tx.inserir("core_etapa", { nome, cor, descricao, posicao, entregue: entregue ? 1 : 0, equipe_id: null, atualizado_em: agora });
      }
    },
  },
  {
    id: "0013_mural_e_chat",
    descricao: "O Mural (avisos para toda a empresa ou para uma equipe) e o Chat (conversa geral, por equipe e entre duas pessoas).",
    async aplicar(tx) {
      await tx.executarDdl(ddlMuralEChat(tx.dialeto));
      await tx.inserir("core_conversa", { tipo: "geral", nome: "Geral", equipe_id: null, atualizado_em: agoraParaBanco() });
    },
  },
  {
    id: "0014_chat_rico_e_notificacoes",
    descricao: "Chat com figurinhas, anexos (foto, vídeo, arquivo), demandas e trabalhos compartilhados e reações; o sino de notificações de cada conta.",
    async aplicar(tx) {
      await tx.executarDdl(ddlChatRicoENotificacoes(tx.dialeto));
    },
  },
  {
    id: "0015_conversas_apagaveis",
    descricao: "Apagar ou limpar uma conversa só para mim (a outra pessoa mantém o histórico).",
    async aplicar(tx) {
      await tx.executarDdl(ddlConversasApagaveis(tx.dialeto));
    },
  },
  {
    id: "0016_grupos_do_chat",
    descricao: "Grupos no chat: membros por pessoa, grupos entre equipes (acompanham quem entra e sai), encerramento e chat temporário.",
    async aplicar(tx) {
      await tx.executarDdl(ddlGruposDoChat(tx.dialeto));
    },
  },
  {
    id: "0017_capa_de_influenciador",
    descricao: "Capa (foto ou print do perfil) no cadastro de influenciador.",
    async aplicar(tx) {
      await tx.executarDdl(ddlCapaDeInfluenciador(tx.dialeto));
    },
  },
  {
    id: "0018_demandas_completas",
    descricao: "Quadros com capa e cor, separadores, etiquetas, checklist, comentarios, historico e importacao do Trello.",
    async aplicar(tx) {
      await tx.executarDdl(ddlDemandasCompletas(tx.dialeto));
    },
  },
  {
    id: "0019_visao_pessoal",
    descricao: "Preferencia da Visao geral e uso agregado das areas por conta.",
    async aplicar(tx) {
      await tx.executarDdl(ddlVisaoPessoal(tx.dialeto));
    },
  },
  {
    id: "0020_esteiras_por_projeto",
    descricao: "Cada projeto com suas etapas e sua esteira; preserva os trabalhos existentes.",
    async aplicar(tx) {
      await tx.executarDdl(ddlEsteirasPorProjeto(tx.dialeto));
      await separarEsteirasExistentes(tx);
    },
  },
  {
    id: "0021_organizacao_dos_quadros",
    descricao: "Ordem pessoal dos quadros e compartilhamento de listas sem abrir o restante do quadro.",
    async aplicar(tx) { await tx.executarDdl(ddlOrganizacaoDosQuadros(tx.dialeto)); },
  },
  {
    id: "0022_midias_trello",
    descricao: "Cópias locais, capas e retomada dos arquivos trazidos do Trello.",
    async aplicar(tx) { await tx.executarDdl(ddlMidiasTrello()); },
  },
  {
    id: "0023_abas_por_equipe",
    descricao: "Liberação de abas por equipe, preservando o padrão atual até personalizar.",
    async aplicar(tx) { await tx.executarDdl(ddlAbasPorEquipe(tx.dialeto)); },
  },
  {
    id: "0024_agenda_conjunta",
    descricao: "Compromissos únicos compartilhados com equipes escolhidas.",
    async aplicar(tx) { await tx.executarDdl(ddlAgendaConjunta()); },
  },
  {
    id: "0025_chat_fixadas",
    descricao: "Conversas fixadas no topo do chat, por conta.",
    async aplicar(tx) { await tx.executarDdl(ddlChatFixadas(tx.dialeto)); },
  },
  {
    id: "0026_push_e_demandas_no_sino",
    descricao: "Avisos no celular (Web Push) e as demandas no sino.",
    async aplicar(tx) { await tx.executarDdl(ddlPushInscricoes(tx.dialeto)); },
  },
  {
    id: "0027_mural_carrossel",
    descricao: "O Mural em carrossel: o aviso ganha imagem de capa.",
    async aplicar(tx) { await tx.executarDdl(ddlMuralCarrossel(tx.dialeto)); },
  },
  {
    id: "0028_ajuste_de_imagem",
    descricao: "O enquadramento (foco e zoom) das imagens personalizadas, por arquivo.",
    async aplicar(tx) { await tx.executarDdl(ddlAjusteDeImagem(tx.dialeto)); },
  },
  {
    id: "0029_alcance_por_equipe",
    descricao: "Projetos, arquivos e fontes de Métricas por equipe (cada equipe vê só o que é dela) e a hierarquia das equipes.",
    async aplicar(tx) { await tx.executarDdl(ddlAlcancePorEquipe(tx.dialeto)); },
  },
  {
    id: "0030_arquivos_anexados",
    descricao: "Arquivo anexado de verdade na aba Arquivos; o que estava sem equipe vai para o Marketing.",
    async aplicar(tx) { await tx.executarDdl(ddlArquivosAnexados(tx.dialeto)); await atribuirAoMarketing(tx); },
  },
  {
    id: "0031_chat_arquivadas",
    descricao: "Arquivar conversa no chat, por conta (some da lista e fica em Arquivados).",
    async aplicar(tx) { await tx.executarDdl(ddlChatArquivadas(tx.dialeto)); },
  },
  {
    id: "0032_equipe_sem_lider",
    descricao: "Equipe que não tem líder: o organograma deixa de mostrar a vaga.",
    async aplicar(tx) { await tx.executarDdl(ddlEquipeSemLider()); },
  },
  {
    id: "0033_equipe_edita_mural",
    descricao: "Equipe que edita o Mural (publica, edita, exclui e fixa qualquer aviso); a Marketing já nasce marcada.",
    async aplicar(tx) {
      await tx.executarDdl(ddlEquipeEditaMural());
      await marketingEditaOMural(tx);
    },
  },
  {
    id: "0034_areas_de_trabalho",
    descricao: "Áreas por equipe, importação de planilhas CSV e dashboards interativos.",
    async aplicar(tx) { await tx.executarDdl(ddlAreasTrabalho(tx.dialeto)); },
  },
  {
    id: "0035_tipo_da_demanda",
    descricao: "Tipo da demanda, incluindo Evento, sem alterar os cartões e seus dados.",
    async aplicar(tx) {
      await tx.executarDdl(["ALTER TABLE core_cartao ADD COLUMN tipo_demanda varchar(20) NOT NULL DEFAULT 'geral'"]);
    },
  },
  {
    id: "0036_pesquisa_anonima",
    descricao: "Pesquisa anônima da equipe: só as notas e o mês, sem conta, sem pessoa e sem data.",
    async aplicar(tx) { await tx.executarDdl(ddlPesquisaAnonima(tx.dialeto)); },
  },
  {
    id: "0037_pesquisa_observacoes_plano",
    descricao: "Pesquisa anônima: observações sobre o plano de saúde (também sem nada que identifique).",
    async aplicar(tx) { await tx.executarDdl(["ALTER TABLE core_respostapesquisa ADD COLUMN plano_obs text NULL"]); },
  },
  {
    id: "0038_percepcoes_da_pesquisa",
    descricao: "Perguntas abertas sobre empresa, ambiente, lideranças, melhorias e pontos fortes na pesquisa anônima.",
    async aplicar(tx) {
      await tx.executarDdl([
        "ALTER TABLE core_respostapesquisa ADD COLUMN sentimento_empresa text NULL",
        "ALTER TABLE core_respostapesquisa ADD COLUMN melhorias_recentes text NULL",
        "ALTER TABLE core_respostapesquisa ADD COLUMN ambiente_trabalho text NULL",
        "ALTER TABLE core_respostapesquisa ADD COLUMN lideranca_setor text NULL",
        "ALTER TABLE core_respostapesquisa ADD COLUMN lideranca_corporativa text NULL",
        "ALTER TABLE core_respostapesquisa ADD COLUMN pontos_fortes text NULL",
      ]);
    },
  },
  {
    id: "0039_obstaculos_na_pesquisa",
    descricao: "Pesquisa anônima: o que atrapalha o desempenho no setor ou na empresa (também sem nada que identifique).",
    async aplicar(tx) { await tx.executarDdl(["ALTER TABLE core_respostapesquisa ADD COLUMN obstaculos text NULL"]); },
  },
  {
    id: "0040_senha_inicial_provisoria",
    descricao: "Senha inicial definida pela Administração exige uma senha pessoal antes de acessar o painel.",
    async aplicar(tx) { await tx.executarDdl(["ALTER TABLE auth_user ADD COLUMN senha_provisoria smallint NOT NULL DEFAULT 0"]); },
  },
  {
    id: "0041_grupos_com_participacao_explicita",
    descricao: "Participantes de grupos privados ficam em convites individuais, sem acesso automático por alterações administrativas das equipes.",
    async aplicar(tx) {
      await tx.executarDdl(["ALTER TABLE core_conversapessoa ADD COLUMN usuario_id integer NULL REFERENCES auth_user (id) ON DELETE CASCADE"]);
      const pessoas = await tx.consultar("SELECT id, usuario_id FROM core_responsavel WHERE usuario_id IS NOT NULL");
      for (const pessoa of pessoas) await tx.executar("UPDATE core_conversapessoa SET usuario_id = ? WHERE pessoa_id = ?", [pessoa.usuario_id, pessoa.id]);
      const atuais = await tx.consultar(`SELECT DISTINCT ce.conversa_id, m.pessoa_id, r.usuario_id, c.criada_em
        FROM core_conversaequipe ce JOIN core_conversa c ON c.id = ce.conversa_id
        JOIN core_equipemembro m ON m.equipe_id = ce.equipe_id
        JOIN core_responsavel r ON r.id = m.pessoa_id WHERE c.tipo = 'grupo' AND r.ativo = 1 AND r.usuario_id IS NOT NULL`);
      const existentes = new Set((await tx.consultar("SELECT conversa_id, pessoa_id FROM core_conversapessoa")).map((p) => `${p.conversa_id}:${p.pessoa_id}`));
      for (const membro of atuais) {
        const chave = `${membro.conversa_id}:${membro.pessoa_id}`;
        if (existentes.has(chave)) continue; // inclusive saiu_em: nunca readmite quem saiu
        await tx.inserir("core_conversapessoa", { conversa_id: membro.conversa_id, pessoa_id: membro.pessoa_id, usuario_id: membro.usuario_id, entrou_em: membro.criada_em ?? agoraParaBanco(), saiu_em: null }, { retorno: null });
        existentes.add(chave);
      }
    },
  },
  {
    id: "0042_chamados_ti",
    descricao: "Módulo nativo de chamados e autorizações de suporte por setor.",
    async aplicar(tx) { await tx.executarDdl(ddlChamados(tx.dialeto)); },
  },
  { id:"0043_expansao_corporativa", descricao:"Perfis explícitos, demandas intersetoriais e histórico.", async aplicar(tx){await tx.executarDdl(ddlCorporativo(tx.dialeto));} },
  { id:"0044_organograma_delegado", descricao:"Permissão explícita para edição da estrutura organizacional.", async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_org_editor (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, concedido_por integer REFERENCES auth_user(id) ON DELETE SET NULL, criado_em text NOT NULL)"]);
  } },
  { id:"0045_reunioes_agendadas", descricao:"Convites e horários persistentes de reuniões internas.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_agenda (id varchar(36) PRIMARY KEY, titulo varchar(100) NOT NULL, host_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, inicio bigint NOT NULL, fim bigint NOT NULL, limite integer NOT NULL, encerrada integer NOT NULL DEFAULT 0)",
      "CREATE TABLE core_meet_convite (reuniao_id varchar(36) NOT NULL REFERENCES core_meet_agenda(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, PRIMARY KEY(reuniao_id,usuario_id))",
      "CREATE INDEX core_meet_convite_usuario ON core_meet_convite(usuario_id)"
    ]);
  } },
  { id:"0046_chat_setores_fixos", descricao:"Um contato permanente por solicitante e setor, sem expor os grupos internos.", async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_chat_setor (usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, setor varchar(30) NOT NULL, conversa_id integer NOT NULL UNIQUE REFERENCES core_conversa(id) ON DELETE CASCADE, PRIMARY KEY(usuario_id,setor))"]);
  } },
  { id:"0047_agenda_reunioes_equipes", descricao:"Vínculos de reuniões com os calendários das equipes.", async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_meet_equipe (reuniao_id varchar(36) NOT NULL REFERENCES core_meet_agenda(id) ON DELETE CASCADE, equipe_id integer NOT NULL REFERENCES core_equipe(id) ON DELETE CASCADE, PRIMARY KEY(reuniao_id,equipe_id))","CREATE INDEX core_meet_equipe_equipe ON core_meet_equipe(equipe_id)"]);
    await tx.executar("INSERT INTO core_meet_equipe(reuniao_id,equipe_id) SELECT DISTINCT c.reuniao_id,m.equipe_id FROM core_meet_convite c JOIN core_responsavel r ON r.usuario_id=c.usuario_id JOIN core_equipemembro m ON m.pessoa_id=r.id");
  } },
  { id:"0048_gestao_sessoes", descricao:"Identificação aproximada de dispositivo e revogação de passes lembrados.", async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE sessoes ADD COLUMN dispositivo varchar(100) NOT NULL DEFAULT ''",
      "ALTER TABLE auth_user ADD COLUMN versao_passe integer NOT NULL DEFAULT 0"
    ]);
  } },
  { id:"0049_mfa_totp", descricao:"Segredos cifrados, desafios temporários e códigos de recuperação.", async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE auth_user ADD COLUMN mfa_secret text NULL",
      "ALTER TABLE auth_user ADD COLUMN mfa_last_step bigint NOT NULL DEFAULT -1",
      "ALTER TABLE auth_user ADD COLUMN mfa_fail integer NOT NULL DEFAULT 0",
      "ALTER TABLE auth_user ADD COLUMN mfa_lock_until bigint NOT NULL DEFAULT 0",
      "CREATE TABLE core_mfa_pending (sessao_id varchar(64) PRIMARY KEY REFERENCES sessoes(id_hash) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, tipo varchar(12) NOT NULL, prova varchar(64) NOT NULL, segredo text NULL, expira bigint NOT NULL, tentativas integer NOT NULL DEFAULT 0, destino text NOT NULL DEFAULT '')",
      "CREATE TABLE core_mfa_recovery (usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, codigo_hash varchar(64) NOT NULL, PRIMARY KEY(usuario_id,codigo_hash))"
    ]);
  } },
  { id:"0050_dispositivos_reconhecidos", descricao:"Reconhecimento opcional de navegador sem dispensar segundo fator.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_dispositivo_confiavel (id_hash varchar(64) PRIMARY KEY, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, dispositivo varchar(100) NOT NULL, criado bigint NOT NULL, ultimo bigint NOT NULL, expira bigint NOT NULL, prova varchar(64) NOT NULL)",
      "CREATE INDEX core_dispositivo_conta ON core_dispositivo_confiavel(usuario_id)"
    ]);
  } },
  { id:"0052_meet_links_externos", descricao:"Política e hash de convite externo por reunião.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_externo (reuniao_id varchar(36) PRIMARY KEY REFERENCES core_meet_agenda(id) ON DELETE CASCADE, token_hash varchar(64) NOT NULL UNIQUE, modo varchar(12) NOT NULL, criado bigint NOT NULL)"
    ]);
  } },
  { id:"0053_meet_historico_apresentacoes", descricao:"Histórico de metadados de apresentações, sem arquivo.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_apresentacao_historico (reuniao_id varchar(36) NOT NULL REFERENCES core_meet_agenda(id) ON DELETE CASCADE, documento varchar(36) NOT NULL, nome varchar(160) NOT NULL, total integer NOT NULL, primeira bigint NOT NULL, ultima bigint NOT NULL, PRIMARY KEY(reuniao_id,documento))"
    ]);
  } },
  { id:"0054_meet_convites_ampliaveis", descricao:"Autoriza ampliar convites somente em reuniões novas sem origem restrita a conversa.", async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_meet_ampliavel (reuniao_id varchar(36) PRIMARY KEY REFERENCES core_meet_agenda(id) ON DELETE CASCADE)"]);
  } },
  { id:"0055_meet_biblioteca_quadros", descricao:"Biblioteca privada ou por setor de quadros editáveis.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_quadro_salvo (id varchar(36) PRIMARY KEY, owner_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 20), titulo varchar(100) NOT NULL, setor varchar(30), conteudo text NOT NULL, tamanho integer NOT NULL CHECK(tamanho BETWEEN 1 AND 262144), objetos integer NOT NULL CHECK(objetos BETWEEN 1 AND 250), criado bigint NOT NULL, UNIQUE(owner_id,slot))",
      "CREATE INDEX core_meet_quadro_setor ON core_meet_quadro_salvo(setor,criado)"
    ]);
  } },
  { id:"0056_meet_biblioteca_apresentacoes", descricao:"Cópias rasterizadas de apresentações, privadas ou por setor.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_deck_salvo (id varchar(36) PRIMARY KEY, owner_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 5), titulo varchar(100) NOT NULL, setor varchar(30), conteudo text NOT NULL, tamanho integer NOT NULL CHECK(tamanho BETWEEN 1 AND 2097152), paginas integer NOT NULL CHECK(paginas BETWEEN 1 AND 30), criado bigint NOT NULL, UNIQUE(owner_id,slot))",
      "CREATE INDEX core_meet_deck_setor ON core_meet_deck_salvo(setor,criado)"
    ]);
  } },
  { id:"0057_meet_biblioteca_individual", descricao:"Compartilhamentos individuais de quadros e apresentações.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_quadro_acesso (item_id varchar(36) NOT NULL REFERENCES core_meet_quadro_salvo(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 20), PRIMARY KEY(item_id,usuario_id), UNIQUE(item_id,slot))",
      "CREATE INDEX core_meet_quadro_acesso_usuario ON core_meet_quadro_acesso(usuario_id)",
      "CREATE TABLE core_meet_deck_acesso (item_id varchar(36) NOT NULL REFERENCES core_meet_deck_salvo(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 20), PRIMARY KEY(item_id,usuario_id), UNIQUE(item_id,slot))",
      "CREATE INDEX core_meet_deck_acesso_usuario ON core_meet_deck_acesso(usuario_id)"
    ]);
  } },
  { id:"0058_meet_originais", descricao:"Documentos originais privados, versões limitadas e ACL própria.", async aplicar(tx){
    const binary=tx.dialeto==="sqlite"?"BLOB":"BYTEA";
    await tx.executarDdl([
      "CREATE TABLE core_meet_original_salvo (id varchar(36) PRIMARY KEY, owner_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 3), titulo varchar(160) NOT NULL, setor varchar(30), tamanho integer NOT NULL CHECK(tamanho BETWEEN 1 AND 2097152), versoes integer NOT NULL CHECK(versoes BETWEEN 1 AND 3), ext varchar(4) NOT NULL, criado bigint NOT NULL, UNIQUE(owner_id,slot))",
      "CREATE INDEX core_meet_original_setor ON core_meet_original_salvo(setor,criado)",
      "CREATE TABLE core_meet_original_versao (item_id varchar(36) NOT NULL REFERENCES core_meet_original_salvo(id) ON DELETE CASCADE, versao integer NOT NULL CHECK(versao BETWEEN 1 AND 3), global_slot integer NOT NULL UNIQUE CHECK(global_slot BETWEEN 1 AND 100), nome varchar(160) NOT NULL, tamanho integer NOT NULL CHECK(tamanho BETWEEN 1 AND 2097152), hash varchar(64) NOT NULL, conteudo "+binary+" NOT NULL, criado bigint NOT NULL, PRIMARY KEY(item_id,versao))",
      "CREATE TABLE core_meet_original_acesso (item_id varchar(36) NOT NULL REFERENCES core_meet_original_salvo(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, slot integer NOT NULL CHECK(slot BETWEEN 1 AND 20), PRIMARY KEY(item_id,usuario_id), UNIQUE(item_id,slot))",
      "CREATE INDEX core_meet_original_acesso_usuario ON core_meet_original_acesso(usuario_id)"
    ]);
  } },
  { id:"0059_meet_seguranca_eventos", descricao:"Trilha limitada de eventos de segurança do Meetings.", async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_meet_seguranca_evento (id varchar(36) PRIMARY KEY, criado bigint NOT NULL, ator bigint NOT NULL, evento varchar(40) NOT NULL, tipo varchar(20) NOT NULL, alvo varchar(36), status integer NOT NULL)",
      "CREATE INDEX core_meet_seguranca_criado ON core_meet_seguranca_evento(criado,id)"
    ]);
  } },
  { id:"0060_meet_originais_cifra", descricao:"Identificador de chave para originais cifrados.", async aplicar(tx){
    await tx.executarDdl(["ALTER TABLE core_meet_original_versao ADD COLUMN chave_id varchar(32)"]);
  } },
  {id:"0061_agenda_grupos",descricao:"Compartilhamento individual e grupos personalizados de agenda.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_agendacolaborador (item_id integer NOT NULL REFERENCES core_itemagenda(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, PRIMARY KEY(item_id,usuario_id))",
      "CREATE INDEX idx_agendacolaborador_usuario ON core_agendacolaborador(usuario_id,item_id)",
      "CREATE TABLE core_agendagrupo (id varchar(36) PRIMARY KEY, dono_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, nome varchar(80) NOT NULL)",
      "CREATE INDEX idx_agendagrupo_dono ON core_agendagrupo(dono_id)",
      "CREATE TABLE core_agendagrupomembro (grupo_id varchar(36) NOT NULL REFERENCES core_agendagrupo(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, PRIMARY KEY(grupo_id,usuario_id))"
    ]);
  }},
  {id:"0062_google_agenda_oauth",descricao:"Vínculo Google Calendar por usuário, OAuth temporário e projeções idempotentes.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_google_agenda_oauth (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, sessao_hash varchar(128) NOT NULL, state_hash varchar(64) NOT NULL, verifier varchar(100) NOT NULL, expira bigint NOT NULL)",
      "CREATE TABLE core_google_agenda (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, vinculo varchar(36) NOT NULL UNIQUE, calendar_id varchar(512) NOT NULL, refresh_cifrado text NOT NULL, estado varchar(24) NOT NULL, tentativa bigint NOT NULL DEFAULT 0, sucesso bigint NOT NULL DEFAULT 0, pendentes integer NOT NULL DEFAULT 0)",
      "CREATE TABLE core_google_agenda_evento (usuario_id integer NOT NULL REFERENCES core_google_agenda(usuario_id) ON DELETE CASCADE, origem varchar(100) NOT NULL, google_id varchar(64) NOT NULL, hash varchar(64) NOT NULL, PRIMARY KEY(usuario_id,origem), UNIQUE(usuario_id,google_id))"
    ]);
  }},
  {id:"0063_apple_agenda_assinatura",descricao:"Assinatura privada e revogável de calendário por usuário.",async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_apple_agenda (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, nonce varchar(64) NOT NULL, token_hash varchar(64) NOT NULL UNIQUE)"]);
  }},
  {id:"0064_agenda_confirmacoes",descricao:"Confirmação individual de inclusão de compromissos recebidos e reuniões.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_agenda_confirmacao (item_id integer NOT NULL REFERENCES core_itemagenda(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, estado varchar(10) NOT NULL CHECK(estado IN ('aceito','recusado')), respondido bigint NOT NULL, PRIMARY KEY(item_id,usuario_id))",
      "CREATE INDEX idx_agenda_confirmacao_usuario ON core_agenda_confirmacao(usuario_id,estado)",
      "CREATE TABLE core_meet_confirmacao (reuniao_id varchar(36) NOT NULL REFERENCES core_meet_agenda(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, estado varchar(10) NOT NULL CHECK(estado IN ('aceito','recusado')), respondido bigint NOT NULL, PRIMARY KEY(reuniao_id,usuario_id))",
      "CREATE INDEX idx_meet_confirmacao_usuario ON core_meet_confirmacao(usuario_id,estado)"
    ]);
  }},
  {id:"0065_agenda_lembretes",descricao:"Preferências individuais de alerta e deduplicação persistente de lembretes.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_agenda_preferencia (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, minutos integer NOT NULL CHECK(minutos IN (0,5,10,15,30,60)))",
      "CREATE TABLE core_agenda_lembrete (usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, origem varchar(100) NOT NULL, inicio bigint NOT NULL, enviado bigint NOT NULL, PRIMARY KEY(usuario_id,origem,inicio))",
      "CREATE INDEX idx_agenda_lembrete_enviado ON core_agenda_lembrete(enviado)"
    ]);
  }},
  {id:"0066_agenda_aniversarios",descricao:"Dia e mês de aniversário por colaborador, com autorização individual de compartilhamento.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_perfil_aniversario (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, dia integer NOT NULL CHECK(dia BETWEEN 1 AND 31), mes integer NOT NULL CHECK(mes BETWEEN 1 AND 12), compartilhar integer NOT NULL CHECK(compartilhar IN (0,1)))"
    ]);
  }},
  {id:"0067_corp_processos",descricao:"Aprovações individuais e encaminhamentos de processos corporativos.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_corp_aprovacao (demanda_id integer PRIMARY KEY REFERENCES core_corp_demanda(id) ON DELETE CASCADE, estado varchar(15) NOT NULL CHECK(estado IN ('pendente','aprovada','recusada')), decisor_id integer REFERENCES auth_user(id) ON DELETE SET NULL, motivo text, decidido_em text)",
      "CREATE TABLE core_corp_etapa (demanda_id integer PRIMARY KEY REFERENCES core_corp_demanda(id) ON DELETE CASCADE, anterior_id integer NOT NULL UNIQUE REFERENCES core_corp_demanda(id) ON DELETE RESTRICT, CHECK(demanda_id<>anterior_id))"
    ]);
  }},
  {id:"0068_corp_conhecimento",descricao:"Conhecimento versionado, confirmações de leitura e comunicados.",async aplicar(tx){
    const pk=tx.dialeto==="sqlite"?"INTEGER PRIMARY KEY AUTOINCREMENT":"SERIAL PRIMARY KEY";
    await tx.executarDdl([
      "CREATE TABLE core_zen_conhecimento (id "+pk+", setor varchar(30) NOT NULL, categoria varchar(20) NOT NULL CHECK(categoria IN ('procedimento','politica','treinamento','onboarding')), versao integer NOT NULL DEFAULT 1, arquivado integer NOT NULL DEFAULT 0 CHECK(arquivado IN (0,1)), criado_por integer REFERENCES auth_user(id) ON DELETE SET NULL)",
      "CREATE TABLE core_zen_conhecimento_versao (artigo_id integer NOT NULL REFERENCES core_zen_conhecimento(id) ON DELETE CASCADE, versao integer NOT NULL, titulo varchar(140) NOT NULL, conteudo text NOT NULL, autor_id integer REFERENCES auth_user(id) ON DELETE SET NULL, publicado_em text NOT NULL, PRIMARY KEY(artigo_id,versao))",
      "CREATE TABLE core_zen_conhecimento_leitura (artigo_id integer NOT NULL, versao integer NOT NULL, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, lido_em text NOT NULL, PRIMARY KEY(artigo_id,versao,usuario_id), FOREIGN KEY(artigo_id,versao) REFERENCES core_zen_conhecimento_versao(artigo_id,versao) ON DELETE CASCADE)",
      "CREATE TABLE core_zen_aviso_leitura (aviso_id integer NOT NULL REFERENCES core_aviso(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, revisao varchar(64) NOT NULL, lido_em text NOT NULL, PRIMARY KEY(aviso_id,usuario_id,revisao))"
    ]);
  }},
  {id:"0069_ti_atendimento",descricao:"Categoria, impacto informado, evidências privadas e feedback de chamados.",async aplicar(tx){
    const pk=tx.dialeto==="sqlite"?"INTEGER PRIMARY KEY AUTOINCREMENT":"SERIAL PRIMARY KEY";
    await tx.executarDdl([
      "ALTER TABLE core_ti_chamado ADD COLUMN categoria varchar(30) NOT NULL DEFAULT 'outros'",
      "ALTER TABLE core_ti_chamado ADD COLUMN impacto_informado varchar(15) NOT NULL DEFAULT ''",
      "ALTER TABLE core_ti_chamado ADD COLUMN feedback text NOT NULL DEFAULT ''",
      "CREATE TABLE core_ti_evidencia (id "+pk+", chamado_id integer NOT NULL REFERENCES core_ti_chamado(id) ON DELETE CASCADE, nome varchar(160) NOT NULL, mime varchar(30) NOT NULL, conteudo text NOT NULL, tamanho integer NOT NULL)",
      "CREATE INDEX idx_ti_evidencia ON core_ti_evidencia(chamado_id)"
    ]);
  }},
  {id:"0070_ti_qualidade",descricao:"Avaliação única do solicitante e contagem estruturada de reaberturas.",async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE core_ti_chamado ADD COLUMN avaliacao smallint CHECK(avaliacao BETWEEN 1 AND 5)",
      "ALTER TABLE core_ti_chamado ADD COLUMN avaliado_em text",
      "ALTER TABLE core_ti_chamado ADD COLUMN reaberturas integer NOT NULL DEFAULT 0 CHECK(reaberturas>=0)"
    ]);
  }},
  {id:"0071_insights_tv",descricao:"Conta de exibição TV com setor fixo e revogação sem retorno a privilégios comuns.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_insights_tv (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, setor varchar(30) NOT NULL, ativo smallint NOT NULL DEFAULT 1 CHECK(ativo IN (0,1)), atualizado_em text NOT NULL)"
    ]);
  }},
  {id:"0072_automacoes_base",descricao:"Regras declarativas em rascunho e simulações auditáveis, sem efeitos reais.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_automacao_regra (id varchar(36) PRIMARY KEY, nome varchar(100) NOT NULL, gatilho varchar(30) NOT NULL CHECK(gatilho IN ('chamado_aberto','demanda_recebida')), campo varchar(30) NOT NULL, valor varchar(40) NOT NULL, acao varchar(30) NOT NULL CHECK(acao IN ('sugerir_prioridade','sugerir_fila')), alvo varchar(40) NOT NULL, criado_por integer REFERENCES auth_user(id) ON DELETE SET NULL, criado bigint NOT NULL, arquivado bigint, arquivado_por integer REFERENCES auth_user(id) ON DELETE SET NULL)",
      "CREATE TABLE core_automacao_simulacao (id varchar(36) PRIMARY KEY, regra_id varchar(36) NOT NULL REFERENCES core_automacao_regra(id) ON DELETE RESTRICT, ator_id integer REFERENCES auth_user(id) ON DELETE SET NULL, valor varchar(40) NOT NULL, corresponde integer NOT NULL CHECK(corresponde IN (0,1)), criado bigint NOT NULL)",
      "CREATE INDEX idx_automacao_simulacao_regra ON core_automacao_simulacao(regra_id,criado)",
      "CREATE INDEX idx_automacao_simulacao_criado ON core_automacao_simulacao(criado,id)"
    ]);
  }},
  {id:"0073_demandas_recorrentes",descricao:"Rotinas explícitas, cursor de calendário e histórico idempotente de ocorrências.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_automacao_recorrencia (id varchar(36) PRIMARY KEY, titulo varchar(140) NOT NULL, descricao text NOT NULL, categoria varchar(60) NOT NULL, setor varchar(30) NOT NULL, prioridade varchar(15) NOT NULL CHECK(prioridade IN ('baixa','normal','alta')), frequencia varchar(15) NOT NULL CHECK(frequencia IN ('diaria','semanal','quinzenal','mensal')), inicio varchar(10) NOT NULL, proxima varchar(10) NOT NULL, dias_prazo integer NOT NULL CHECK(dias_prazo BETWEEN 0 AND 90), autor_id integer REFERENCES auth_user(id) ON DELETE SET NULL, responsavel_id integer REFERENCES auth_user(id) ON DELETE SET NULL, ativo integer NOT NULL DEFAULT 1 CHECK(ativo IN (0,1)), motivo_pausa varchar(40), criado bigint NOT NULL, pausado bigint, pausado_por integer REFERENCES auth_user(id) ON DELETE SET NULL)",
      "CREATE INDEX idx_automacao_recorrencia_devida ON core_automacao_recorrencia(ativo,proxima,id)",
      "CREATE TABLE core_automacao_ocorrencia (rotina_id varchar(36) NOT NULL REFERENCES core_automacao_recorrencia(id) ON DELETE RESTRICT, data varchar(10) NOT NULL, demanda_id integer UNIQUE REFERENCES core_corp_demanda(id) ON DELETE SET NULL, resultado varchar(20) NOT NULL CHECK(resultado IN ('criada','ignorada','bloqueada')), acumuladas integer NOT NULL CHECK(acumuladas>=0), criado bigint NOT NULL, PRIMARY KEY(rotina_id,data))",
      "CREATE INDEX idx_automacao_ocorrencia_criado ON core_automacao_ocorrencia(criado,rotina_id)"
    ]);
  }},
  {id:"0074_lembretes_corporativos",descricao:"Deduplicação por demanda, responsável, prazo e estágio dos lembretes internos.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_corp_lembrete (demanda_id integer NOT NULL REFERENCES core_corp_demanda(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, prazo varchar(10) NOT NULL, etapa varchar(10) NOT NULL CHECK(etapa IN ('proximo','hoje','vencido')), notificacao_id integer UNIQUE REFERENCES core_notificacao(id) ON DELETE SET NULL, criado bigint NOT NULL, PRIMARY KEY(demanda_id,usuario_id,prazo,etapa))",
      "CREATE INDEX idx_corp_lembrete_usuario ON core_corp_lembrete(usuario_id,notificacao_id)",
      "CREATE INDEX idx_corp_demanda_prazo ON core_corp_demanda(prazo,estado)"
    ]);
  }},
  {id:"0075_reunioes_remover_agenda",descricao:"Remoção de reuniões da agenda sem apagar histórico de apresentações.",async aplicar(tx){
    await tx.executarDdl(["ALTER TABLE core_meet_agenda ADD COLUMN oculta_agenda integer NOT NULL DEFAULT 0 CHECK(oculta_agenda IN (0,1))"]);
  }},
  {id:"0076_ti_escalonamento",descricao:"Alertas idempotentes de escalonamento para Gestão de TI, sem alterar a classificação.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_ti_escalonamento (chamado_id integer NOT NULL REFERENCES core_ti_chamado(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, etapa varchar(20) NOT NULL CHECK(etapa IN ('p1','resposta','solucao')), marco varchar(40) NOT NULL, notificacao_id integer UNIQUE REFERENCES core_notificacao(id) ON DELETE SET NULL, criado bigint NOT NULL, PRIMARY KEY(chamado_id,usuario_id,etapa,marco))",
      "CREATE INDEX idx_ti_escalonamento_usuario ON core_ti_escalonamento(usuario_id,notificacao_id)"
    ]);
  }},
  {id:"0077_corp_aprovacao_etapas",descricao:"Aprovações sequenciais e exclusivas da Diretoria.",async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE core_corp_aprovacao ADD COLUMN politica varchar(25) NOT NULL DEFAULT 'unica' CHECK(politica IN ('unica','diretoria','dupla'))",
      "ALTER TABLE core_corp_aprovacao ADD COLUMN etapa varchar(15) NOT NULL DEFAULT 'unica' CHECK(etapa IN ('unica','origem','diretoria'))",
      "ALTER TABLE core_corp_aprovacao ADD COLUMN origem_decisor_id integer REFERENCES auth_user(id) ON DELETE SET NULL",
      "ALTER TABLE core_corp_aprovacao ADD COLUMN origem_decidido_em text",
      "ALTER TABLE core_corp_aprovacao ADD COLUMN origem_motivo text"
    ]);
  }},
  {id:"0078_corp_notificacoes",descricao:"Avisos condicionais vinculados a eventos corporativos e destinatários.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_corp_aviso (evento_id integer NOT NULL REFERENCES core_corp_evento(id) ON DELETE CASCADE, demanda_id integer NOT NULL REFERENCES core_corp_demanda(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, motivo varchar(20) NOT NULL CHECK(motivo IN ('aprovar','receber','atribuicao','decisao','andamento')), etapa varchar(15), notificacao_id integer UNIQUE REFERENCES core_notificacao(id) ON DELETE SET NULL, PRIMARY KEY(evento_id,usuario_id,motivo))",
      "CREATE INDEX idx_corp_aviso_usuario ON core_corp_aviso(usuario_id,notificacao_id)"
    ]);
  }},
  {id:"0079_auditoria_corporativa",descricao:"Trilha mínima de segurança e administração, sem dados de conteúdo.",async aplicar(tx){
    const pk=tx.dialeto==="sqlite"?"INTEGER PRIMARY KEY AUTOINCREMENT":"SERIAL PRIMARY KEY";
    await tx.executarDdl([
      "CREATE TABLE core_auditoria (id "+pk+", categoria varchar(25) NOT NULL, evento varchar(80) NOT NULL, usuario_id integer, alvo_id integer, criado_em text NOT NULL)",
      "CREATE INDEX idx_auditoria_categoria_id ON core_auditoria(categoria,id)"
    ]);
  }},
  {id:"0080_wikizen_estrutura",descricao:"Subpáginas no mesmo público e rascunho privado por autor.",async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE core_zen_conhecimento ADD COLUMN pai_id integer REFERENCES core_zen_conhecimento(id) ON DELETE SET NULL",
      "CREATE INDEX idx_zen_conhecimento_pai ON core_zen_conhecimento(pai_id,setor,arquivado)",
      "CREATE TABLE core_zen_conhecimento_rascunho (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, setor varchar(30) NOT NULL, categoria varchar(20) NOT NULL CHECK(categoria IN ('procedimento','politica','treinamento','onboarding')), pai_id integer REFERENCES core_zen_conhecimento(id) ON DELETE SET NULL, titulo varchar(140) NOT NULL, conteudo text NOT NULL, atualizado_em text NOT NULL)"
    ]);
  }},
  {id:"0081_dependencias_cartoes",descricao:"Dependências informativas entre demandas do mesmo quadro.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_cartao_dependencia (cartao_id integer NOT NULL REFERENCES core_cartao(id) ON DELETE CASCADE, requisito_id integer NOT NULL REFERENCES core_cartao(id) ON DELETE CASCADE, PRIMARY KEY(cartao_id,requisito_id), CHECK(cartao_id<>requisito_id))",
      "CREATE INDEX idx_cartao_dependencia_requisito ON core_cartao_dependencia(requisito_id)"
    ]);
  }},
  {id:"0082_central_notificacoes",descricao:"Preferências individuais e adiamento temporário de avisos.",async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE core_notificacao ADD COLUMN adiada_ate bigint NOT NULL DEFAULT 0",
      "CREATE TABLE core_notificacao_preferencia (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE, silencio_ate bigint NOT NULL DEFAULT 0, agrupar integer NOT NULL DEFAULT 1 CHECK(agrupar IN (0,1)))",
      "CREATE INDEX idx_notificacao_adiada ON core_notificacao(usuario_id,lida,adiada_ate)"
    ]);
  }},
  {id:"0083_chamado_conhecimento",descricao:"Referência opcional de chamado a procedimento publicado.",async aplicar(tx){
    await tx.executarDdl(["ALTER TABLE core_ti_chamado ADD COLUMN artigo_conhecimento_id integer REFERENCES core_zen_conhecimento(id) ON DELETE SET NULL"]);
  }},
  {id:"0084_onboarding_pessoal",descricao:"Checklist e visibilidade do guia de primeiros passos por conta.",async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_onboarding_pessoal (usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, etapa varchar(20) NOT NULL CHECK(etapa IN ('perfil','seguranca','equipe','preferencias','ocultar')), PRIMARY KEY(usuario_id,etapa))"]);
  }},
  {id:"0085_governanca_setor",descricao:"Vínculo explícito de setor à equipe oficial.",async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_org_setor_oficial (setor varchar(30) PRIMARY KEY, equipe_id integer UNIQUE REFERENCES core_equipe(id) ON DELETE SET NULL)"]);
  }},
  {id:"0086_wiki_editores",descricao:"Delegações editoriais de rascunho vinculadas a setor e equipe oficial.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_wiki_editor (setor varchar(30) NOT NULL REFERENCES core_org_setor_oficial(setor) ON DELETE CASCADE, equipe_id integer NOT NULL REFERENCES core_equipe(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, concedido_por integer REFERENCES auth_user(id) ON DELETE SET NULL, criado_em text NOT NULL, PRIMARY KEY(setor,usuario_id))",
      "CREATE INDEX idx_wiki_editor_usuario ON core_wiki_editor(usuario_id)"
    ]);
  }},
  {id:"0087_wiki_revisoes",descricao:"Submissões editoriais versionadas por tentativa, com decisão e vínculo de publicação.",async aplicar(tx){
    const pk=tx.dialeto==="sqlite"?"INTEGER PRIMARY KEY AUTOINCREMENT":"SERIAL PRIMARY KEY";
    await tx.executarDdl([
      "CREATE TABLE core_wiki_revisao (id "+pk+", setor varchar(30) NOT NULL, equipe_id integer REFERENCES core_equipe(id) ON DELETE SET NULL, autor_id integer REFERENCES auth_user(id) ON DELETE SET NULL, anterior_id integer UNIQUE REFERENCES core_wiki_revisao(id) ON DELETE SET NULL, pai_id integer REFERENCES core_zen_conhecimento(id) ON DELETE SET NULL, categoria varchar(20) NOT NULL CHECK(categoria IN ('procedimento','politica','treinamento','onboarding')), titulo varchar(140) NOT NULL, conteudo text NOT NULL, estado varchar(15) NOT NULL DEFAULT 'pendente' CHECK(estado IN ('pendente','devolvido','publicado')), criado_em text NOT NULL, decisor_id integer REFERENCES auth_user(id) ON DELETE SET NULL, decidido_em text, motivo text, artigo_id integer UNIQUE REFERENCES core_zen_conhecimento(id) ON DELETE SET NULL)",
      "CREATE INDEX idx_wiki_revisao_setor ON core_wiki_revisao(setor,estado,id)",
      "CREATE INDEX idx_wiki_revisao_autor ON core_wiki_revisao(autor_id,id)"
    ]);
  }},
  {id:"0088_wiki_atualizacoes",descricao:"Propostas sobre versões publicadas e origem de restauração.",async aplicar(tx){
    await tx.executarDdl([
      "ALTER TABLE core_wiki_revisao ADD COLUMN alvo_id integer REFERENCES core_zen_conhecimento(id) ON DELETE RESTRICT",
      "ALTER TABLE core_wiki_revisao ADD COLUMN versao_base integer CHECK(versao_base>0)",
      "ALTER TABLE core_wiki_revisao ADD COLUMN versao_publicada integer CHECK(versao_publicada>0)",
      "ALTER TABLE core_zen_conhecimento_versao ADD COLUMN restaurada_de integer CHECK(restaurada_de>0)",
      "CREATE INDEX idx_wiki_revisao_alvo ON core_wiki_revisao(alvo_id,estado,id)"
    ]);
  }},
  {id:"0089_wiki_avisos",descricao:"Avisos editoriais privados vinculados a tentativas e destinatários.",async aplicar(tx){
    await tx.executarDdl([
      "CREATE TABLE core_wiki_aviso (revisao_id integer NOT NULL REFERENCES core_wiki_revisao(id) ON DELETE CASCADE, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, evento varchar(15) NOT NULL CHECK(evento IN ('pendente','devolvido','publicado')), notificacao_id integer UNIQUE REFERENCES core_notificacao(id) ON DELETE SET NULL, PRIMARY KEY(revisao_id,usuario_id,evento))",
      "CREATE TABLE core_wiki_aviso_leitura (artigo_id integer NOT NULL, versao integer NOT NULL, usuario_id integer NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE, notificacao_id integer UNIQUE REFERENCES core_notificacao(id) ON DELETE SET NULL, PRIMARY KEY(artigo_id,versao,usuario_id), FOREIGN KEY(artigo_id,versao) REFERENCES core_zen_conhecimento_versao(artigo_id,versao) ON DELETE CASCADE)"
    ]);
  }},
  {id:"0090_superusuario_do_setor_ti",descricao:"Quem está no setor de T.I. é superusuário; a tabela guarda quem recebeu a marca pelo setor.",async aplicar(tx){
    await tx.executarDdl(["CREATE TABLE core_superusuario_setor (usuario_id integer PRIMARY KEY REFERENCES auth_user(id) ON DELETE CASCADE)"]);
    // As contas que já estavam em T.I. Conta de exibição em TV fica de fora; superusuário de socorro não é marcado.
    const contas=await tx.consultar("SELECT u.id FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id LEFT JOIN core_insights_tv t ON t.usuario_id=u.id WHERE u.is_superuser=0 AND p.setor='ti' AND t.usuario_id IS NULL");
    for(const c of contas){
      await tx.executar("INSERT INTO core_superusuario_setor(usuario_id) VALUES (?)",[c.id]);
      await tx.executar("UPDATE auth_user SET is_superuser=1 WHERE id=?",[c.id]);
    }
  }},
  {id:"0091_ordem_dos_cards_do_inicio",descricao:"A ordem em que cada conta arrumou os cards do Início (arrastar e soltar).",async aplicar(tx){
    await tx.executarDdl(["ALTER TABLE core_preferenciavisao ADD COLUMN ordem_inicio varchar(600) NOT NULL DEFAULT ''"]);
  }},
  {id:"0092_responder_mensagem_no_chat",descricao:"Responder uma mensagem do chat citando-a, como no WhatsApp. Sem chave estrangeira: a original pode ser apagada.",async aplicar(tx){
    await tx.executarDdl(["ALTER TABLE core_mensagem ADD COLUMN responde_a integer NULL"]);
  }},
];

/** Aplica o que falta. Devolve os ids que rodaram agora. */
export async function migrar(banco) {
  const dataHora = banco.dialeto === "sqlite" ? "datetime" : "TIMESTAMP";
  await banco.executarDdl([
    `CREATE TABLE IF NOT EXISTS migracoes_node (
       id varchar(100) PRIMARY KEY,
       aplicada_em ${dataHora} NOT NULL)`,
  ]);

  const feitas = new Set((await banco.consultar("SELECT id FROM migracoes_node")).map((l) => l.id));
  const agora = [];
  for (const migracao of MIGRACOES) {
    if (feitas.has(migracao.id)) continue;
    await banco.transacao(async (tx) => {
      await migracao.aplicar(tx);
      await tx.executar("INSERT INTO migracoes_node (id, aplicada_em) VALUES (?, ?)", [
        migracao.id,
        agoraParaBanco(),
      ]);
    });
    agora.push(migracao.id);
  }
  return agora;
}
