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
// Limite conhecido: o estado vive na memoria de UM processo. Para varios
// processos, o proximo passo e propagar `publicar` entre eles (LISTEN/NOTIFY
// do PostgreSQL); a interface deste modulo nao muda.

const BATIMENTO_MS = 20_000;
const MAX_CONEXOES_POR_PESSOA = 12;

let proximoId = 1;

export class Hub {
  #conexoes = new Map();
  #batimento;

  constructor({ batimentoMs = BATIMENTO_MS, maxPorPessoa = MAX_CONEXOES_POR_PESSOA } = {}) {
    this.maxPorPessoa = maxPorPessoa;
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
    this.#escrever(conexao, `event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
  }

  /**
   * Abre o canal para uma pagina.
   * @param {object} p  { req, res, usuario, sessao, assuntos: string[], editando: string|null }
   * @returns {object|null} a conexao, ou null se recusou (limite de abas)
   */
  abrir({ req, res, usuario, sessao, assuntos, editando }) {
    const daPessoa = [...this.#conexoes.values()].filter((c) => c.usuario.id === usuario.id);
    if (daPessoa.length >= this.maxPorPessoa) {
      // Aba esquecida aberta ha dias: a mais antiga cede lugar para a nova.
      this.#remover(daPessoa[0], { fechar: true });
    }

    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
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
    };
    this.#conexoes.set(conexao.id, conexao);
    req.on("close", () => this.#remover(conexao));

    // Quem acabou de chegar tambem recebe a lista (esta em `editando` ja).
    if (editando) this.#avisarPresenca(editando);
    return conexao;
  }

  #remover(conexao, { fechar = false } = {}) {
    if (!this.#conexoes.delete(conexao.id)) return;
    if (fechar) {
      try {
        conexao.res.end();
      } catch {
        /* ja fechada */
      }
    }
    if (conexao.editando) this.#avisarPresenca(conexao.editando);
  }

  /** Um assunto mudou: avisa quem esta olhando. `dados` viaja junto (opcional). */
  publicar(assunto, dados = {}) {
    for (const c of this.#conexoes.values()) {
      if (c.assuntos.has(assunto)) this.#enviar(c, "mudou", { assunto, ...dados });
    }
  }

  publicarVarios(assuntos, dados) {
    for (const a of new Set(assuntos)) this.publicar(a, dados);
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
      if (c.usuario.id === usuarioId && c.sessaoHash !== exceto) this.#remover(c, { fechar: true });
    }
  }

  fecharDaSessao(sessaoHash) {
    for (const c of [...this.#conexoes.values()]) {
      if (c.sessaoHash === sessaoHash) this.#remover(c, { fechar: true });
    }
  }

  encerrar() {
    clearInterval(this.#batimento);
    for (const c of [...this.#conexoes.values()]) this.#remover(c, { fechar: true });
  }
}
