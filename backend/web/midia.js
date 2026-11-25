// Quem pode abrir um arquivo de media/ (revisão de segurança de 11/11/2026).
//
// Os nomes são UUID, impossíveis de adivinhar, mas um link vaza (copiado, num print, numa
// conversa). Por isso cada pasta que tem dono confere o dono a cada pedido, com a mesma regra
// da tela: quem não vê o registro recebe 404, como se o arquivo não existisse. As pastas da
// empresa inteira (equipe/, mural/, influenciadores/) só pedem login e a aba.
//
// Usado pelo /media/ (app.js) e pelo ajuste de enquadramento (visoes/ajuste-imagem.js), para
// que ninguém ajuste, nem descubra, a imagem de um registro que não vê.

import { acessoAConversa } from "../dominio/chat.js";
import { alcanceDaAgenda, detalheDoItem } from "../dominio/consultas.js";
import { alcanceDaEquipe, veArquivo, veProjeto } from "../dominio/alcance-equipe.js";
import { acessoAoQuadro, acessoPeloCartao } from "../dominio/quadros.js";

/** Alguma das linhas que usam o arquivo passa no teste? Sem linha nenhuma, não. */
async function algum(linhas, teste) {
  for (const linha of linhas) if (await teste(linha)) return true;
  return false;
}

/**
 * `caminho` já normalizado (sem "..", com "/"). Devolve { pode, privado, anexo }:
 * `privado` = a resposta não pode ficar em cache (o acesso muda com o compartilhamento);
 * `anexo` = a linha do Trello, quando é documento para baixar.
 */
export async function podeVerMidia(banco, usuario, caminho) {
  if (!usuario?.id) return { pode: false, privado: true };
  const pasta = caminho.toLowerCase().split("/")[0];
  switch (pasta) {
    case "agenda": {
      const donos = await banco.consultar("SELECT item_id AS id FROM core_anexoagenda WHERE arquivo = ? UNION SELECT id FROM core_itemagenda WHERE imagem = ?", [caminho, caminho]);
      return { pode: await algum(donos, (d) => detalheDoItem(banco, d.id, alcanceDaAgenda(usuario))), privado: true };
    }
    case "quadros": {
      const donos = await banco.consultar("SELECT cartao_id AS id FROM core_anexocartao WHERE arquivo = ? UNION SELECT id FROM core_cartao WHERE imagem = ?", [caminho, caminho]);
      return { pode: await algum(donos, (d) => acessoPeloCartao(banco, usuario, d.id)), privado: true };
    }
    case "trello": {
      const anexo = await banco.um("SELECT cartao_id, nome, nome_download, tipo FROM core_cartaolink WHERE arquivo = ? AND estado = 'pronto'", [caminho]);
      return { pode: Boolean(anexo && (await acessoPeloCartao(banco, usuario, anexo.cartao_id))), privado: true, anexo };
    }
    case "fundos": {
      // A capa do quadro: é do caderno de quem está no quadro.
      const donos = await banco.consultar("SELECT id FROM core_quadro WHERE capa = ?", [caminho]);
      return { pode: await algum(donos, (d) => acessoAoQuadro(banco, usuario, d.id)), privado: true };
    }
    case "chat": {
      // Um anexo do chat só abre para quem está na conversa (a direta é só dos dois).
      const donos = await banco.consultar("SELECT conversa_id AS id FROM core_mensagem WHERE arquivo = ?", [caminho]);
      return { pode: await algum(donos, (d) => acessoAConversa(banco, usuario, d.id)), privado: true };
    }
    case "projetos": {
      const alcance = await alcanceDaEquipe(banco, usuario);
      const donos = await banco.consultar("SELECT id, equipe_id FROM core_projeto WHERE capa = ?", [caminho]);
      return { pode: donos.some((p) => veProjeto(alcance, p)), privado: true };
    }
    case "arquivos": {
      // A capa e o documento anexado (arquivos/docs/): seguem a equipe do arquivo.
      const alcance = await alcanceDaEquipe(banco, usuario);
      const donos = await banco.consultar("SELECT id, projeto_id, equipe_id FROM core_arquivo WHERE capa = ? OR arquivo = ?", [caminho, caminho]);
      return { pode: await algum(donos, (a) => veArquivo(banco, alcance, a)), privado: true };
    }
    case "equipe":
      return { pode: Boolean(await banco.um("SELECT id FROM core_responsavel WHERE foto = ?", [caminho])), privado: false };
    case "mural":
      return { pode: Boolean(await banco.um("SELECT id FROM core_aviso WHERE capa = ?", [caminho])), privado: false };
    case "influenciadores":
      return { pode: Boolean(await banco.um("SELECT id FROM core_influenciador WHERE capa = ?", [caminho])), privado: false };
    default:
      // Pastas antigas, desconhecidas e arquivos órfãos não têm autorização implícita.
      return { pode: false, privado: true };
  }
}
