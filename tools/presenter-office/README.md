# Conversor Office opcional (local, não implantado no Render)

Objetivo: converter DOCX, PPTX ou XLSX para PDF antes de importar no Zen Presenter, quando a prévia simplificada não preserva a formatação. Não garante fidelidade absoluta (fontes ausentes, animações, planilhas, paginação). Não aceita macros nem documentos executáveis.

Em Linux, a partir da raiz do repositório:

```sh
docker build -t zen-office-converter tools/presenter-office
mkdir -p /tmp/zen-office-output
chmod 700 /tmp/zen-office-output
docker run --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges --memory 1g --cpus 1 --pids-limit 128 --tmpfs /tmp:rw,noexec,nosuid,size=512m --user "$(id -u):$(id -g)" -v "/caminho/documento.docx:/in/documento.docx:ro" -v "/tmp/zen-office-output:/out:rw" zen-office-converter /in/documento.docx
```

Importe o PDF resultante no Zen Presenter. Use pasta de saída exclusiva para cada conversão, verifique o arquivo, limpe os temporários e não monte diretórios corporativos inteiros. Não execute como root. Mantenha a imagem atualizada e use isolamento adicional (VM dedicada) para arquivos de origem não confiável. Limite o tempo de execução externamente (por exemplo, timeout do comando e remoção do contêiner) antes de automatizar. A configuração é uma base de desenvolvimento, não um serviço de conversão integrado e não foi construída/testada no ambiente atual. O Render pessoal continua sem LibreOffice. 

## Fluxo recomendado para homologação

1. Abra o DOCX/PPTX/XLSX no aplicativo de origem, revise o conteúdo e exporte como PDF usando as opções de impressão/páginas desejadas. Se não tiver Office, utilize o conversor isolado acima ou LibreOffice local.
2. No Zen Presenter, selecione **Arquivo do computador** e importe o PDF resultante. O documento original permanece no computador.
3. Se optar pela prévia Office local do Presenter, confirme o aviso de aproximação, confira o conteúdo e a paginação; não confie na prévia como mecanismo para remover informação confidencial.
4. Para materiais recorrentes, salve uma cópia rasterizada na biblioteca corporativa (limites próprios).

A conversão Docker não foi ativada no Render; nenhum serviço de conversão é exposto à rede. A qualidade depende de fontes e recursos do conversor instalado. 
