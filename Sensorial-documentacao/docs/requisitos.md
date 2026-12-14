# Requisitos funcionais — MVP v1.0

| ID | Funcionalidade |
|---|---|
| RF01 | Cadastro e login; seleção de perfil, nível de suporte condicional e sensibilidades opcionais, com consentimento e atualização privada conforme RN38–45. |
| RF02 | Mapa interativo com MapTiler SDK JS, marcadores para locais ativos e carregamento pela região visível. |
| RF03 | Localização atual com permissão do navegador; mapa utilizável sem permissão. |
| RF04 | Cadastro autenticado de estabelecimentos e pontos sensoriais, com posição escolhida no mapa e verificação de duplicidades. |
| RF05 | Pesquisa pública por nome, CEP armazenado, bairro e endereço, combinável com categoria e tipo. |
| RF06 | Registro, atualização e exclusão da própria avaliação, com comentário opcional. |
| RF07 | Consulta pública dos detalhes do local, perfil sensorial e comentários. |
| RF08 | Cálculo de médias individuais por estímulo e quantidade de avaliações válidas. |
| RF09 | Base inicial de estabelecimentos do OpenStreetMap extraída via Overpass, com referência de origem e atribuição ODbL. |
| RF10 | Validação territorial de Salvador e identificação de bairro no back-end a partir de polígonos do IBGE. |
| RF11 | Consulta e complementação de endereço via ViaCEP. |
| RF12 | Pesquisa autenticada de locais ordenada por compatibilidade sensorial, condicionada ao consentimento e ao perfil atual. Implementada na API e no Angular pelo controle Para mim. |

A API de locais contempla a pesquisa, os limites de região e a verificação de duplicidades. A identificação de bairros e o importador manual de GeoJSON OSM estão implementados. A visualização, a pesquisa e a seleção de posição pelo mapa estão implementadas. O ViaCEP auxilia endereços no cadastro. RF06–RF08 estão implementados na API e no Angular. O painel do mapa oferece cadastro, edição e exclusão da própria avaliação, consulta pública de perfis e experiências, e exibição das médias e contagens calculadas no banco. A validação completa do território segue planejada. Consulte os guias de [locais](locais.md) e [avaliações](avaliacoes.md).

## Fora do MVP (se houver tempo / versões futuras)
Filtros sensoriais, resumo estatístico ampliado, geocodificação externa, avaliações por período, favoritos, denúncias, síntese de comentários por IA, mapas de calor e rotas adaptadas. A compatibilidade sensorial tem contrato próprio. [API de recomendações](recomendacoes.md)
