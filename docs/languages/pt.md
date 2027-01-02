# World Atlas

[![Mapa do World Atlas com a ficha dos Estados Unidos, estrelas de avaliação e países etiquetados](../screenshots/map.png)](../screenshots/map.png)

**Um atlas pessoal para explorar países, comparar estatísticas publicadas e registrar notas de pesquisa.** Use o aplicativo para Windows ou execute o código-fonte em um navegador no computador.

[English](../../README.md) · [Русский](ru.md) · [Français](fr.md) · [Español](es.md) · **Português** · [Deutsch](de.md)

[Primeiros passos](#primeiros-passos) · [Funcionalidades](#funcionalidades) · [Capturas de tela](#capturas-de-tela) · [Dados e armazenamento](#dados-e-armazenamento) · [Histórico de desenvolvimento](#histórico-de-desenvolvimento)

## Primeiros passos

### Execução a partir do código-fonte em um navegador no computador

1. Baixe o [ZIP com o código-fonte de desktop/electron](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/desktop/electron.zip) e selecione **Extrair tudo**. O download tem cerca de **73 MiB** e o código extraído ocupa cerca de **92 MiB**.
2. Instale [Node.js 24 LTS](https://nodejs.org/en/download/) com npm.
3. Se o Windows tiver bloqueado o arquivo baixado **Start World Atlas.bat**, clique com o botão direito e abra **Propriedades**. Na guia **Geral**, marque **Desbloquear** se a opção aparecer e selecione **Aplicar** e **OK**.
4. Clique duas vezes em **Start World Atlas.bat**. Mantenha a janela do iniciador aberta enquanto usa o atlas.

Se a política do Windows impedir a execução de arquivos em lote, abra um terminal na pasta que contém `package.json` e execute `npm.cmd ci` seguido de `npm.cmd start`. O iniciador padrão disponibiliza o [atlas no navegador](http://127.0.0.1:39173/). O iniciador que inclui Node usa a porta 5173 para o perfil de navegador existente.

### Aplicativo para Windows

Baixe a versão mais recente para Windows x64 em [GitHub Releases](https://github.com/albertovichrobert6-ai/world-atlas/releases/latest). Escolha **WorldAtlas-Setup.exe** para instalar ou **WorldAtlas.exe** para usar a versão portátil.

## Funcionalidades

| Visualização | O que você pode fazer |
| --- | --- |
| **Mapa e globo** | Pesquise países, cidades e lugares, volte a países selecionados recentemente e etiquete países e territórios. Abra fichas com informações de fontes, notas, uma avaliação pessoal e um controle de comparação independente. Meça distâncias, desenhe no mapa ou sobreponha contornos de países para comparar seus tamanhos. |
| **Visão geral** | Explore as conexões entre países e territórios etiquetados. Arraste os nós e abra as notas dos países. Os ajustes permitem controlar separadamente a animação de entrada e o movimento dos nós em repouso. |
| **Gráficos** | Veja gráficos das suas avaliações, ordene e filtre países salvos e consulte a linha do tempo de adições e remoções por data. O contador mundial considera os 193 Estados-membros da ONU e os dois Estados observadores. |
| **Comparação** | Compare até seis países por 30 critérios distribuídos em sete seções. Consulte o valor publicado, a unidade, o ano e a cobertura. Alterne entre dados, pesos iguais e avaliações pessoais. Quando a cobertura é limitada, as posições são provisórias e o formato diferencia pontuações próximas. |
| **Etiquetas, tabela e favoritos** | Use categorias por cor, consulte a tabela de países salvos e filtre ou ordene os favoritos. Os favoritos e a comparação têm controles separados. |
| **Notas** | Escreva notas sobre países com texto formatado, imagens, tabelas e desenhos. Reproduza gravações já salvas nas notas ou restauradas de um backup. |
| **Espaços de trabalho** | Organize coleções independentes para mudança, viagens ou estudos. Exporte uma cópia completa do atlas com espaços de trabalho, notas de países, áudio, comparações e configurações. |

## Capturas de tela

### Comparação entre países

Estatísticas publicadas, avaliações pessoais e classificação final de seis países.

[![Comparação entre Irlanda, Austrália, Estados Unidos, Canadá, Japão e Nova Zelândia](../screenshots/comparison-current.png)](../screenshots/comparison-current.png)

### Visão geral do atlas

O grafo agrupa os países e territórios salvos por etiqueta e mostra os favoritos e a nota média.

[![Grafo de países e territórios etiquetados](../screenshots/overview.png)](../screenshots/overview.png)

### Gráfico de anel das avaliações

O gráfico mostra a nota média no centro e as avaliações de cada país ao lado. As cores correspondem às etiquetas.

[![Gráfico de anel com a nota média no centro e as avaliações por país ao lado](../screenshots/charts-ring.png)](../screenshots/charts-ring.png)

### Mais capturas de tela

| Histórico de adições | Avaliações por país |
| --- | --- |
| [![Adições e remoções por dia com o total acumulado em cada data](../screenshots/charts-addition-timeline.png)](../screenshots/charts-addition-timeline.png) | [![Gráfico de linhas das avaliações pessoais e médias móveis de três e sete países](../screenshots/charts.png)](../screenshots/charts.png) |

| Gráfico 3D das avaliações | Editor de notas |
| --- | --- |
| [![Gráfico 3D de avaliações pessoais com a lista de países](../screenshots/charts-3d.png)](../screenshots/charts-3d.png) | [![Editor de notas de países com ferramentas de formatação](../screenshots/notes-current.png)](../screenshots/notes-current.png) |

[Galeria de capturas anteriores e seus originais](../screenshots/gallery.md)

## Dados e armazenamento

- **Dados de países.** O catálogo abrange 250 países e territórios e inclui fichas, bandeiras e fronteiras. Os dados das fichas foram revisados em 4 de dezembro de 2026. [Auditoria das fichas de países](../country-facts-audit.md)
- **Dados de comparação.** O recorte de 5 de dezembro de 2026 abrange 7.500 células de país e critério. Ele contém 6.182 valores publicados, dos quais 5.373 podem ser usados nas pontuações individuais. Dos 30 critérios, 28 entram na pontuação e dois servem de referência. [Auditoria da comparação](../compare-verification/expansion.md) · [Metodologia e API](../comparison-api.md)
- **Perfis locais.** A execução pelo código-fonte usa o perfil atual do navegador. Os pacotes Windows usam `%APPDATA%\WorldAtlas` e mantêm até três cópias de Local Storage e IndexedDB em `Backups`. Use a exportação e a importação em Espaços de trabalho para transferir o atlas completo entre perfis. [Guia para Windows](../windows-desktop.md)
- **Rede.** Contornos de países, bandeiras, o mapa base de reserva e conteúdo pessoal salvo ficam disponíveis localmente. Blocos detalhados do mapa, geocodificação, algumas informações de países e a atualização de estatísticas externas exigem Internet. As estatísticas já baixadas estão sujeitas a limites de disponibilidade e antiguidade.

### Estrutura do projeto

| Caminho | Conteúdo |
| --- | --- |
| `src/` | Interface React, mapa MapLibre, visualizações com D3 e editor de notas Tiptap |
| `server/` | API em Node.js e Express, fontes de comparação e informações de países |
| `desktop/` | Aplicativo Electron, empacotamento e verificações no Windows |
| `public/` e `country-data/` | Recursos gráficos, bandeiras, catálogo de países e dados cartográficos incluídos |
| `scripts/` e `tests/` | Ferramentas de inicialização, auditorias de dados e testes automatizados |
| `docs/` | Guia para Windows, capturas de tela, auditorias de fontes e notas de desempenho |

O armazenamento do navegador e o perfil do Electron são os modos padrão. A sincronização com PostgreSQL está disponível no modo web de usuário único quando configurada explicitamente. [Guia para Windows](../windows-desktop.md) · [Revisão das interações com o mapa](../map-interaction-review.md) · [Notas de desempenho](../performance-2026-11-26.md)

## Histórico de desenvolvimento

O commit mais antigo preservado é de **21 de outubro de 2026**. Até **2 de janeiro de 2027**, os registros disponíveis do World Atlas contabilizam aproximadamente **56 horas e 45 minutos** de atividade do Codex e **2.303.370.688 tokens**, com custo equivalente de API estimado em **US$ 650,71**. Esses dados se referem ao desenvolvimento. O aplicativo funciona sem chave da OpenAI ou download de modelos.

A estimativa atualizada para contratação externa no escopo atual é de **565–980 horas**, ou **US$ 14.125–48.020**. [Detalhamento por modelo, estimativa de esforço e metodologia](../development-history.md)

## Compilação e testes

No Windows x64 com Node.js 24.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run build:desktop
npm.cmd run dist:portable
node desktop/smoke.mjs release/WorldAtlas.exe
npm.cmd run dist:installer
.\desktop\verify-installer.ps1
```

Os arquivos gerados ficam em `dist/` e `release/`. O fluxo de trabalho para Windows no GitHub Actions compila a partir de `desktop/electron`. As tags das versões começam com `desktop-v`. [Guia de compilação e assinatura](../windows-desktop.md)

As bandeiras são fornecidas por Flagpedia / Flagcdn e se baseiam nas ilustrações do Wikimedia Commons. [Ilustrações das bandeiras e atribuição](../flags.md)
