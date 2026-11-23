# World Atlas

[Русский](README.md) · [English](README.en.md) · [Français](README.fr.md) · [Español](README.es.md) · **Português** · [Deutsch](README.de.md)

**Um atlas pessoal para explorar países, comparar condições de vida e fazer anotações.** O World Atlas funciona no navegador do computador, com interface em inglês e russo.

[Recursos](#recursos) · [Capturas de tela](#capturas-de-tela) · [Desenvolvimento](#desenvolvimento) · [Como começar](#como-começar)

[![Mapa-múndi com a ficha dos Estados Unidos](docs/screenshots/map.png)](docs/screenshots/map.png)

## Recursos

| Seção | O que você pode fazer |
| --- | --- |
| **Mapa e globo** | Pesquise países, cidades e outros lugares. Consulte a ficha de um país, salve um lugar em uma categoria, meça distâncias, desenhe no mapa e sobreponha contornos de países. |
| **Overview** | Explore o grafo de países e territórios salvos, arraste os nós e abra as anotações associadas. |
| **Charts** | Ordene e filtre suas avaliações, explore o gráfico em anel e selecione um período na linha do tempo de adições. |
| **Compare** | Compare até seis países. Consulte valores, unidades, anos, fontes e cobertura dos indicadores. Classifique os países por dados publicados, avaliações pessoais ou por uma média com pesos iguais. |
| **Notes** | Formate anotações com imagens, tabelas, desenhos e gravações de áudio. A barra lateral pode ser reduzida a uma coluna de bandeiras. O ditado funciona localmente após a instalação do modelo. |
| **Tags, Table e Favorites** | Organize lugares em categorias com cores próprias, visualize-os em tabela e abra seus favoritos. |
| **Workspaces** | Mantenha lugares, anotações e comparações de projetos distintos em espaços de trabalho separados. |

A cópia JSON de dados dos países inclui os lugares salvos, os favoritos, as anotações, o áudio e todas as categorias, com suas cores e sua ordem. A cópia de configurações transfere as preferências e as categorias sem alterar os países salvos. As duas importações aplicam-se ao espaço de trabalho escolhido.

## Capturas de tela

Selecione uma imagem para abri-la em tamanho original.

| Comparação de países | Gráfico em anel |
| --- | --- |
| [![Comparação de países](docs/screenshots/comparison-current.png)](docs/screenshots/comparison-current.png) | [![Gráfico em anel](docs/screenshots/charts-ring.png)](docs/screenshots/charts-ring.png) |

| Editor de anotações | Linha do tempo de adições |
| --- | --- |
| [![Editor de anotações](docs/screenshots/notes-current.png)](docs/screenshots/notes-current.png) | [![Linha do tempo de adições](docs/screenshots/charts-addition-timeline.png)](docs/screenshots/charts-addition-timeline.png) |

| Grafo de lugares | Avaliações por país |
| --- | --- |
| [![Grafo de lugares](docs/screenshots/overview.png)](docs/screenshots/overview.png) | [![Avaliações por país](docs/screenshots/charts.png)](docs/screenshots/charts.png) |

## Arquitetura

A interface usa React, TypeScript e Vite. MapLibre GL JS, OpenFreeMap, D3, Recharts e Canvas compõem o mapa e as visualizações. Quando o mapa-base principal falha, o aplicativo tenta uma fonte alternativa e, por fim, utiliza os contornos de países incluídos no projeto. A área do mapa se ajusta à altura do painel inferior. O grafo usa uma grade espacial e armazena os rótulos em cache. [Medições de desempenho](docs/performance-2026-11-14.md) · [Interações com o mapa](docs/map-interaction-review.md)

O índice Atlos usa os indicadores em comum entre os países comparados e atribui o mesmo peso a cada seção. Os indicadores informativos também ficam visíveis. As principais fontes são as bases WDI e WGI do Banco Mundial e os dados HDR do PNUD. [Metodologia e API](docs/comparison-api.md) · [Análise das fontes](docs/comparison-source-review-2026-11-05.md)

O editor usa Tiptap e ProseMirror. O servidor usa Node.js e Express, com armazenamento no navegador e PostgreSQL opcional. Cada espaço de trabalho tem suas próprias chaves de armazenamento. O ditado local usa whisper.cpp com o modelo Whisper Small.

## Desenvolvimento

O primeiro commit preservado é de **21 de outubro de 2026**. Em **22 de novembro de 2026**, a branch `main` tinha **73 commits** antes da atualização da documentação.

Os registros de **4 a 21 de novembro** indicam cerca de **19 h 48 min de atividade do Codex**, incluindo 14 h 35 min do levantamento anterior e cerca de 5 h 13 min adicionais. Os períodos sobrepostos são contados uma vez, e pausas superiores a 15 minutos ficam fora do cálculo. O trabalho manual e as conversas indisponíveis não foram medidos.

## Modelos e tokens

Os registros disponíveis confirmam **pelo menos 924.771.545 tokens** em sete modelos, incluindo **321.460.031** de 18 a 21 de novembro. Os tokens em cache fazem parte das entradas, e os de raciocínio fazem parte das saídas. Os valores foram calculados a partir das variações nos contadores cumulativos, com a exclusão de medições repetidas.

| Modelo | Entrada | Em cache | Saída | Raciocínio | Total | Estimativa pela API, USD |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `gpt-6.2-sol` | 381.986.992 | 376.881.792 | 685.976 | 169.821 | 382.672.968 | 88,64 |
| `gpt-6.1-sol` | 345.613.374 | 338.555.008 | 1.286.244 | 571.626 | 346.899.618 | 89,93 |
| `gpt-6.1-terra` | 154.409.180 | 151.439.232 | 140.612 | 22.127 | 154.549.792 | 17,84 |
| `gpt-6-astra` | 25.560.153 | 23.577.344 | 40.538 | 5.183 | 25.600.691 | 45,43 |
| `gpt-6-sol` | 7.578.422 | 7.296.768 | 19.886 | 7.881 | 7.598.308 | 2,22 |
| `gpt-6-luna` | 7.028.788 | 6.619.648 | 10.173 | 3.504 | 7.038.961 | 0,07 |
| `gpt-6.2-astra` | 410.246 | 320.384 | 961 | 94 | 411.207 | 0,89 |
| **Total** | **922.587.155** | **904.690.176** | **2.184.390** | **780.236** | **924.771.545** | **245,01** |

O custo equivalente estimado pelos preços Standard da API é de **US$ 245,01**, dos quais US$ 163,44 correspondem ao levantamento anterior e US$ 81,57 ao período de 18 a 21 de novembro. A estimativa considera entrada, cache, saída e contexto longo. Os custos efetivos do Codex e da assinatura são desconhecidos. [Preços da API OpenAI](https://developers.openai.com/api/docs/pricing)

## Custo de desenvolvimento

Desenvolver um aplicativo semelhante do zero levaria aproximadamente **500 a 900 horas**, com um custo estimado de **US$ 12.500 a US$ 44.100**, a uma tarifa de US$ 25 a US$ 49 por hora. O cálculo inclui mapa, comparações, gráficos, anotações, ditado, espaços de trabalho, design e testes. Incluindo o equivalente em chamadas de API, o total estimado seria de **US$ 12.750 a US$ 44.350**. Hospedagem e manutenção têm custos próprios. [Referência de preços da Clutch](https://clutch.co/developers/pricing)

## Como começar

Com o Node.js instalado, abra `Start World Atlas.bat` se o Windows permitir sua execução. O arquivo instala as dependências no primeiro uso e abre o atlas no navegador. Se o Controle Inteligente de Aplicativos bloquear o arquivo, use os comandos abaixo.

1. Baixe e extraia o [ZIP do GitHub](https://github.com/albertovichrobert6-ai/world-atlas/archive/refs/heads/main.zip) ou clone o repositório.
2. Instale o [Node.js 24 LTS](https://nodejs.org/en/download/) e o npm com o instalador oficial do Windows (.msi).
3. Abra no Explorador a pasta que contém `package.json`, digite `cmd` na barra de endereço e pressione Enter.

```bat
npm.cmd ci
npm.cmd start
```

Abra [o atlas no navegador](http://127.0.0.1:39173/) e mantenha o terminal aberto. Nos próximos usos, execute `npm.cmd start`. O arquivo [Start Here.html](Start%20Here.html) também inclui instruções de instalação.

A versão baixada usa a porta 39173, separada da porta 5173 do servidor de desenvolvimento. A API usa a porta 39174. Os dados ficam no perfil do navegador. Um perfil novo começa com um atlas vazio. Use as cópias JSON para transferir dados entre perfis ou espaços de trabalho. A sincronização opcional com PostgreSQL é destinada a um único usuário e usa `ATLAS_SINGLE_USER_SYNC=1`, `DATABASE_URL` e `npm.cmd run dev`. Mapas detalhados e atualizações de fontes dependem de internet. Para instalar o ditado local no Windows x64, execute `npm.cmd run setup:speech`. Para compilar, use `npm.cmd run build`.
