# Dados de saúde no painel

A cópia XLS-004 foi baixada do Excel on-line em 02/12/2026. O arquivo `Book 4.xlsx` fica em `fontes/originais/`, fora dos arquivos publicados. O JSON público contém apenas os recortes agregados, suas células de origem, os totais e o SHA-256 do XLSX local.

| Tema | Origem declarada na planilha | Indicador | Linhas por recorte, sem os totais |
| --- | --- | --- | --- |
| Transtorno falciforme (D57) | SIM | Óbitos por residência | 9 anuais, 12 mensais, 6 territoriais, incluindo Ignorado |
| Fibrose cística (E84) | SIM | Óbitos por residência | 9 anuais, 12 mensais, 5 territoriais |
| Anomalias congênitas | SINASC | Nascidos vivos com anomalia registrada por residência da mãe | 9 anuais, 12 mensais, 5 territoriais, 8 por idade da mãe |

O período é 2018–2026. As três abas informam 2025 como preliminar e 2026 como 2ª prévia parcial. A distribuição mensal reúne meses homônimos de todo o período. Cada distribuição soma ao total de sua própria aba. Os percentuais de D57 são transcritos da planilha. Para E84 e anomalias, a participação é calculada como a contagem da categoria dividida pelo total do recorte. Os totais são absolutos. A planilha não traz denominadores, recortes municipais, séries cruzadas ou valores desagregados por subtipo.

## Cruzamento para os gráficos de detalhe

O detalhe e os gráficos de evolução foram calculados em 02/12/2026 a partir de 18 arquivos nacionais CSV do Portal de Dados Abertos do SUS, nove por sistema. A série usa Goiás por residência, inclusive quando o evento ocorreu em outra UF brasileira. Para o SIM, entram óbitos não fetais (`TIPOBITO = 2`) cuja causa básica (`CAUSABAS`) começa com D57 ou E84. Para o SINASC, entram nascidos vivos com anomalia identificada (`IDANOMAL = 1`), por residência da mãe. Agrupamento por mês e ano de `DTOBITO` ou `DTNASC` e por macrorregião do município de residência (`CODMUNRES`). O JSON público contém somente contagens agregadas. O manifesto registra os recursos, versões e SHA-256 dos ZIPs. [Manifesto](fontes-saude-detalhes.json) · [SIM](https://dadosabertos.saude.gov.br/dataset/sim) · [SINASC](https://dadosabertos.saude.gov.br/dataset/sistema-de-informacao-sobre-nascidos-vivos-sinasc)

Na extração analisada, o SIM tem registros gerais em Goiás até agosto de 2025 e de 2026. O SINASC tem os 12 meses de 2025 e registros até agosto em 2026. Um mês sem registros gerais no arquivo fica como lacuna. Zero indica mês com cobertura no arquivo e nenhum registro com aquele critério, naquela área. O calendário muda de escala entre localidades. Para cada série, os segmentos até 2024 aparecem com linha contínua. Os segmentos que chegam a 2025 e 2026, preliminar e parcial, aparecem tracejados. Comparações de totais anuais devem considerar a cobertura disponível.

As tabelas da planilha e as contagens do Portal permanecem identificadas por fonte. O mapa e as barras de ano, mês e macrorregião compartilham a série oficial. A tabela, o CSV e a distribuição de idade materna usam a planilha. Na conferência anual, houve três divergências. Para D57 em 2024, a planilha registrava 31 e a extração do Portal trouxe 30. Em 2025, a planilha registrava 16 para D57 e 6 para E84, enquanto a extração do Portal até agosto trouxe 12 e 2. As demais 24 comparações anuais coincidiram.

## Referências de visualização

- O manual do Mapa da Saúde de Goiás mostra mapas por escala territorial e documentação junto do indicador. No painel do projeto, o mapa de detalhe acompanha a contagem de cada macrorregião e identifica o período consultado. [SES-GO, Manual Mapa da Saúde](https://goias.gov.br/saude/wp-content/uploads/sites/34/2024/01/Manual-Mapa-da-Saude.pdf#page=10)
- A OPAS usa séries temporais, gráficos de barras e matrizes de cor. O painel do GAT 1 oferece linha para evolução anual, barras para comparar contagens e calendário de ano × mês para localizar um período específico. [OPAS, Visualizações de Indicadores Básicos](https://opendata.paho.org/en/core-indicators/visualizations) · [OPAS, principais causas de morte](https://www.paho.org/en/enlace/leading-causes-death-and-disability)
- O DATASUS identifica diferenças entre anos oficiais, preliminares e parciais. O CDC WONDER separa contagens de taxas. O painel do GAT 1 mostra contagens, percentuais de composição da distribuição e o estado de cobertura, sem calcular taxas sem denominador. [DATASUS, painéis de monitoramento](https://datasus.saude.gov.br/paineis-de-monitoramento-svs/) · [CDC WONDER, mortalidade por causa básica](https://wonder.cdc.gov/deaths-by-underlying-cause.html)

## Cartografia

`macrorregioes-saude.csv` associa os 246 códigos municipais do IBGE às cinco macrorregiões de saúde usadas na planilha. O painel usa a união das geometrias da malha municipal do IBGE, agrupadas por código de macrorregião. Os totais territoriais da planilha cobrem todo o período. As cores partem de faixas absolutas, próprias de cada indicador, e não representam taxas.

- Relação da SES-GO consultada em 02/12/2026. A lista agrega 72 municípios no Centro-Oeste, 60 no Centro-Norte, 55 no Centro-Sudeste, 31 no Nordeste e 28 no Sudoeste. [Regionais de Saúde](https://goias.gov.br/saude/regionais-de-saude/)
- Santa Rita do Novo Destino consta em São Patrício II, Centro-Norte, na Resolução CIB 276/2025. A listagem geral indicava 60 no Centro-Norte e enumerava 59. [Resolução CIB 276/2025, p. 9](https://goias.gov.br/saude/wp-content/uploads/sites/34/cib/resolucoes/2025/1%20a%20999/Resolu%C3%A7%C3%A3o%20n%C2%BA%20276.2025%20-%20Pactua%20a%20distribui%C3%A7%C3%A3o%20do%20recurso%20do%20Programa%20Mais%20Acesso%20a%20Especialistas%20PMAE.pdf#page=9)
- Padronização dos nomes abreviado e divergente na listagem geral. Alto Paraíso de Goiás integra Entorno Norte e Doverlândia integra Sudoeste II. Os códigos e nomes foram conferidos no IBGE. [SES-GO, SAMU 192](https://goias.gov.br/saude/regulacao-estadual/samu-192/) · [Municípios de Goiás na API do IBGE](https://servicodados.ibge.gov.br/api/v1/localidades/estados/52/municipios)
