// O canal de tempo real: Server-Sent Events.
//
// O navegador abre UMA conexao por pagina (GET /eventos/) e o servidor a
// mantem aberta, empurrando um recado curto sempre que algo muda ("a agenda
// mudou"). O navegador entao busca o pedaco de HTML afetado. Nada de perguntar
// de tempos em tempos: a mudanca chega na hora, e sem mudanca nao trafega nada.
//
// Por que SSE e nao WebSocket: aqui o fluxo e so servidor -> navegador (as
// acoes voltam por POST normal), SSE reconecta sozinho, passa por qualquer
// proxy HTTP e nao pede dependencia.
//
// Presenca ("fulano esta editando") sai da propria conexao: enquanto a aba
// esta aberta na tela de edicao, a pessoa consta; fechou a aba, caiu a
// internet, desligou o PC — a conexao cai e ela some NA HORA, sem esperar
// tempo nenhum. Isso e o que a rotina de "bater ponto" tentava imitar.
//
// "Online" (a tela Equipe) tambem sai da conexao: a pessoa esta online enquanto
// tem alguma tela do painel aberta. Trocar de pagina fecha uma conexao e abre
// outra, entao ha uma carencia de alguns segundos antes de considerar que ela
// saiu — sem isso o cartao dela piscaria a cada clique. Sair (logout) vale na
// hora. Quem acompanha o assunto "online" e avisado quando alguem entra ou sai.
//
// Limite conhecido: o estado vive na memoria de UM processo. Para varios
// processos, o proximo passo e propagar `publicar` entre eles (LISTEN/NOTIFY
// do PostgreSQL); a interface deste modulo nao muda.

const BATIMENTO_MS = 20_000;
const MAX_CONEXOES_POR_PESSOA = 12;
const MAX_ENTREGAS_PENDENTES = 100;
const CARENCIA_MS = 8_000;
export const ASSUNTO_ONLINE = "online";

let proximoId = 1;

export class Hub {
  #conexoes = new Map();
  #ouvintes = new Set();
  #batimento;
  // id da conta -> o temporizador da saida pendente (null enquanto ha conexao aberta)
  #online = new Map();

  constructor({ batimentoMs = BATIMENTO_MS, maxPorPessoa = MAX_CONEXOES_POR_PESSOA, carenciaMs = CARENCIA_MS } = {}) {
    this.maxPorPessoa = maxPorPessoa;
    this.carenciaMs = carenciaMs;
    // Um comentario SSE a cada tanto mantem proxies e balanceadores de conexao aberta.
    this.#batimento = setInterval(() => {
      for (const c of this.#conexoes.values()) this.#escrever(c, ": batimento\n\n");
    }, batimentoMs);
    this.#batimento.unref();
  }

  get total() {
    return this.#conexoes.size;
  }

  /** Alguem esta com a tela deste assunto aberta agora? (o agendador so busca nas APIs se sim) */
  temInteressados(assunto) {
    for (const c of this.#conexoes.values()) if (c.assuntos.has(assunto)) return true;
    return false;
  }

  #escrever(conexao, texto) {
    try {
      conexao.res.write(texto);
    } catch {
      this.#remover(conexao);
    }
  }

  #enviar(conexao, evento, dados) {
    const escrever = () => this.#escrever(conexao, `event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
    // A assinatura pode ter sido aberta antes de uma retirada de acesso. Confere
    // novamente antes de transmitir frases, nomes ou sinais de conversas privadas.
    // Uma fila por conexao conserva a ordem mesmo com as consultas assincronas.
    if (!conexao.autorizar || evento === "permissoes") return escrever();
    // Um navegador lento ou uma consulta travada nao pode acumular promessas e
    // copias de mensagens sem limite. Reconectar recarrega a tela pelo acesso atual.
    if (conexao.pendentes >= MAX_ENTREGAS_PENDENTES) {
      this.#escrever(conexao, "event: permissoes\ndata: {}\n\n");
      return this.#remover(conexao, { fechar: true });
    }
    conexao.pendentes++;
    conexao.entregas = conexao.entregas.then(async () => {
      if (!this.#conexoes.has(conexao.id)) return;
      let permitido = false;
      try {
        permitido = await conexao.autorizar(dados.assunto ?? dados.chave, { editando: evento === "presenca", dados });
      } catch { /* Falha na consulta nunca libera conteudo pessoal. */ }
      if (!this.#conexoes.has(conexao.id)) return;
      if (permitido) escrever();
      else {
        this.#escrever(conexao, "event: permissoes\ndata: {}\n\n");
        this.#remover(conexao, { fechar: true });
      }
    }).finally(() => { conexao.pendentes--; });
  }

  /**
   * Abre o canal para uma pagina.
   * @param {object} p  { req, res, usuario, sessao, assuntos: string[], editando: string|null, autorizar?: Function }
   * @returns {object|null} a conexao, ou null se recusou (limite de abas)
   */
  abrir({ req, res, usuario, sessao, assuntos, editando, autorizar = null }) {
    const daPessoa = [...this.#conexoes.values()].filter((c) => c.usuario.id === usuario.id);
    if (daPessoa.length >= this.maxPorPessoa) {
      // Aba esquecida aberta ha dias: a mais antiga cede lugar para a nova.
      this.#remover(daPessoa[0], { fechar: true });
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // nginx nao pode segurar a resposta
    });
    res.write("retry: 3000\n\n");

    const conexao = {
      id: proximoId++,
      res,
      usuario: { id: usuario.id, nome: usuario.nome },
      sessaoHash: sessao?.idHash ?? null,
      assuntos: new Set(assuntos),
      editando,
      autorizar,
      entregas: Promise.resolve(),
      pendentes: 0,
    };
    this.#conexoes.set(conexao.id, conexao);
    req.on("close", () => this.#remover(conexao));
    this.#chegou(usuario.id);

    // Quem acabou de chegar tambem recebe a lista (esta em `editando` ja).
    if (editando) this.#avisarPresenca(editando);
    return conexao;
  }

  /** Esta conta tem alguma tela do painel aberta agora (ou acabou de trocar de pagina)? */
  estaOnline(usuarioId) {
    return this.#online.has(usuarioId);
  }

  // Quando cada conta esteve online pela ultima vez (memoria do processo, como o
  // online): o "visto as HH:MM" do chat. Some ao reiniciar o servidor.
  #vistoEm = new Map();

  /** A ultima vez que a conta esteve online nesta subida do servidor, ou null. */
  vistoEm(usuarioId) {
    return this.#vistoEm.get(usuarioId) ?? null;
  }

  #temConexao(usuarioId) {
    for (const c of this.#conexoes.values()) if (c.usuario.id === usuarioId) return true;
    return false;
  }

  #chegou(usuarioId) {
    clearTimeout(this.#online.get(usuarioId) ?? undefined);
    const novo = !this.#online.has(usuarioId);
    this.#online.set(usuarioId, null);
    if (novo) this.publicar(ASSUNTO_ONLINE);
  }

  /** Uma conexao da conta fechou. `jaSaiu`: foi logout ou bloqueio, nao espera a carencia. */
  #talvezSaiu(usuarioId, { jaSaiu = false } = {}) {
    if (!this.#online.has(usuarioId) || this.#temConexao(usuarioId)) return;
    clearTimeout(this.#online.get(usuarioId) ?? undefined);
    const sair = () => {
      if (!this.#temConexao(usuarioId) && this.#online.delete(usuarioId)) {
        this.#vistoEm.set(usuarioId, new Date());
        this.publicar(ASSUNTO_ONLINE);
      }
    };
    if (jaSaiu || this.carenciaMs <= 0) return sair();
    const espera = setTimeout(sair, this.carenciaMs);
    espera.unref();
    this.#online.set(usuarioId, espera);
  }

  #remover(conexao, { fechar = false, jaSaiu = false } = {}) {
    if (!this.#conexoes.delete(conexao.id)) return;
    if (fechar) {
      try {
        conexao.res.end();
      } catch {
        /* ja fechada */
      }
    }
    if (conexao.editando) this.#avisarPresenca(conexao.editando);
    this.#talvezSaiu(conexao.usuario.id, { jaSaiu });
  }

  /** Um assunto mudou: avisa quem esta olhando. `dados` viaja junto (opcional). */
  recarregarContas(ids, { exceto = null } = {}) {
    const contas = new Set(ids);
    for (const c of this.#conexoes.values()) {
      if (contas.has(c.usuario.id) && c.usuario.id !== exceto) {
        this.#enviar(c, "permissoes", {});
        this.#remover(c, { fechar: true });
      }
    }
  }

  observarPublicacoes(fn) {
    this.#ouvintes.add(fn);
    return () => this.#ouvintes.delete(fn);
  }

  publicar(assunto, dados = {}) {
    for (const fn of this.#ouvintes) { try { fn(assunto); } catch { /* Integrações não podem impedir a publicação. */ } }
    for (const c of this.#conexoes.values()) {
      if (c.assuntos.has(assunto)) this.#enviar(c, "mudou", { assunto, ...dados });
    }
  }

  publicarVarios(assuntos, dados) {
    for (const a of new Set(assuntos)) this.publicar(a, dados);
  }

  /**
   * Um sinal passageiro a quem acompanha o assunto ("fulano esta digitando"):
   * vai como evento proprio, nao como "mudou", entao a tela nao recarrega bloco
   * nenhum. `exceto` nao recebe (quem digita ja sabe).
   */
  sinalizar(assunto, evento, dados = {}, { exceto = null } = {}) {
    for (const c of this.#conexoes.values()) {
      if (c.assuntos.has(assunto) && c.usuario.id !== exceto) this.#enviar(c, evento, { assunto, ...dados });
    }
  }

  /** Nomes de quem mais esta editando este registro (sem repetir, sem contar `paraQuem`). */
  quemEdita(chave, paraQuemId) {
    const nomes = new Map();
    for (const c of this.#conexoes.values()) {
      if (c.editando === chave && c.usuario.id !== paraQuemId) nomes.set(c.usuario.id, c.usuario.nome);
    }
    return [...nomes.values()];
  }

  #enviarPresenca(conexao) {
    const chave = conexao.editando;
    this.#enviar(conexao, "presenca", { chave, outros: this.quemEdita(chave, conexao.usuario.id) });
  }

  /** Alguem entrou ou saiu de `chave`: quem esta nela recebe a lista nova. */
  #avisarPresenca(chave) {
    for (const c of this.#conexoes.values()) {
      if (c.editando === chave) this.#enviarPresenca(c);
    }
  }

  /** Derruba as conexoes de uma conta (logout, senha trocada, acesso desligado). */
  fecharDaConta(usuarioId, { exceto = null } = {}) {
    for (const c of [...this.#conexoes.values()]) {
      if (c.usuario.id === usuarioId && c.sessaoHash !== exceto) this.#remover(c, { fechar: true, jaSaiu: true });
    }
  }

  fecharDaSessao(sessaoHash) {
    for (const c of [...this.#conexoes.values()]) {
      if (c.sessaoHash === sessaoHash) this.#remover(c, { fechar: true, jaSaiu: true });
    }
  }

  encerrar() {
    clearInterval(this.#batimento);
    this.#ouvintes.clear();
    for (const c of [...this.#conexoes.values()]) this.#remover(c, { fechar: true });
    for (const espera of this.#online.values()) clearTimeout(espera ?? undefined);
    this.#online.clear();
  }
}
