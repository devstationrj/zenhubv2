// Quem pode o que. Um lugar so.
//
// Tres niveis, e a linha que separa os dois primeiros importa:
//
//   Administracao  faz o trabalho E gerencia quem entra: cria conta, troca
//                  senha, desliga acesso.
//   Marketing      faz o trabalho do dia — cria e edita demanda, agenda,
//                  projeto, metrica. Nao mexe em conta de ninguem.
//   Diretoria      so le. Acompanha numeros e agenda sem risco de apagar algo.
//
// Separar "mexer no trabalho" de "mexer em quem tem acesso" e o ponto: quem
// edita uma demanda nao precisa poder dar login para alguem de fora.
//
// Superusuario passa por tudo — e a conta de socorro, e ela existe justamente
// para quando a configuracao de grupo der errado. Justamente por isso so um
// superusuario mexe na conta de outro superusuario: se um administrador
// comum pudesse trocar a senha dela, "administrador" seria so outro nome para
// "superusuario".
//
// As telas escondem botao por conveniencia; quem garante a regra e a rota.

export const GRUPO_ADMIN = "Administracao";
export const GRUPO_MARKETING = "Marketing";
export const GRUPO_DIRETORIA = "Diretoria";

/** Do mais poderoso para o menos. A tela usa isto para listar. */
export const NIVEIS = [
  [GRUPO_ADMIN, "Administrador", "faz tudo e gerencia as contas"],
  [GRUPO_MARKETING, "Editor", "cria e edita o trabalho do dia"],
  [GRUPO_DIRETORIA, "Leitura", "acompanha sem alterar"],
];

const estaEm = (usuario, ...nomes) => nomes.some((n) => usuario.grupos.includes(n));

export function podeEditar(usuario) {
  if (!usuario) return false;
  if (usuario.is_superuser) return true;
  return estaEm(usuario, GRUPO_ADMIN, GRUPO_MARKETING);
}

export function podeAdministrar(usuario) {
  if (!usuario) return false;
  if (usuario.is_superuser) return true;
  return estaEm(usuario, GRUPO_ADMIN);
}

/** Pode este `quem` mexer na conta de `alvo`? Superusuario so e mexido por superusuario. */
export function podeMexerNaConta(quem, alvo) {
  if (!podeAdministrar(quem)) return false;
  if (alvo?.is_superuser && !quem.is_superuser) return false;
  return true;
}

/** O rotulo do nivel, para mostrar na tela. */
export function nivelDe(usuario) {
  if (!usuario) return "sem acesso";
  if (usuario.is_superuser) return "Superusuário";
  for (const [grupo, rotulo] of NIVEIS) {
    if (estaEm(usuario, grupo)) return rotulo;
  }
  return "sem nível";
}

// ------------------------------------------------------------- os quadros
//
// Os quadros das Demandas sao de cada conta, e a regra deles nao e a do grupo:
// e ser o dono ou ter sido chamado para o quadro. Por isso a Diretoria, que so
// le o resto do painel, tem os proprios quadros e mexe neles.
//
//   dono    faz tudo: renomeia, compartilha, apaga o quadro.
//   editor  mexe nas listas e nos cartoes.
//   leitor  so ve.
//
// Nem o superusuario entra num quadro que nao e dele: e o lugar das anotacoes
// de cada um, e "passar por tudo" e para socorrer o painel, nao para ler o
// caderno dos outros. Quem nao esta no quadro recebe "nao encontrado", e nao
// "sem permissao": nem a existencia do quadro vaza.

export const PAPEIS_NO_QUADRO = [
  ["dono", "Dono"],
  ["editor", "Pode editar"],
  ["leitor", "Só vê"],
];

/** O papel desta conta no quadro: "dono" | "editor" | "leitor" | null. `membro` e a linha de core_quadromembro (ou null). */
export function papelNoQuadro(usuario, quadro, membro = null) {
  if (!usuario || !quadro) return null;
  if (quadro.dono_id === usuario.id) return "dono";
  if (!membro) return null;
  return membro.pode_editar ? "editor" : "leitor";
}

export const podeEditarNoQuadro = (papel) => papel === "dono" || papel === "editor";
export const podeGerirQuadro = (papel) => papel === "dono";
