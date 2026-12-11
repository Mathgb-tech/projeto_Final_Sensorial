# Regras de negócio — MVP v1.0

## Usuários
- RN01: cadastro exige nome, e-mail e senha.
- RN02: e-mail único.
- RN03: senha com no mínimo 8 caracteres, armazenada com hash seguro.
- RN04: consulta de mapa, locais e avaliações sem conta.
- RN05: cadastro de locais, avaliações e comentários somente por usuários autenticados.

## Locais
- RN06: nome, tipo, categoria, latitude e longitude obrigatórios.
- RN07: tipo Estabelecimento ou PontoSensorial.
- RN08: latitude entre -90 e 90; longitude entre -180 e 180.
- RN09: local pode existir sem avaliação.
- RN10: a regra anterior de 10 m foi substituída pela verificação de possível duplicidade definida na RN63. Pontos distintos podem coexistir mesmo dentro do raio quando o usuário confirma que se trata de outro local.

## Avaliações
- RN11: vinculada a usuário e local existentes.
- RN12: avaliação individual de cada característica.
- RN13: intensidades inteiras de 1 a 5 (muito baixa, baixa, moderada, alta, muito alta), não qualidade.
- RN14: característica desconhecida pode ser nula; conforme CHECK existente, ao menos uma característica deve ser informada.
- RN15: comentário textual opcional.
- RN16: data/hora de visita e data de registro obrigatórias.
- RN17: visita não pode ser futura.
- RN18: uma avaliação por usuário e local, atualizável. A restrição única garante a regra inclusive em cadastros concorrentes. A exclusão remove o registro e permite um novo cadastro.
- RN19: somente autor pode editar ou excluir sua avaliação.

Características: ruído, iluminação, aglomeração e odores (1–5 ou nulo); luzes piscantes e espaço tranquilo (sim, não ou desconhecido).

## Perfil do local
- RN20: calculado a partir das avaliações.
- RN21: média aritmética própria para cada característica numérica.
- RN22: excluir valores nulos do denominador de cada característica.
- RN23: refletir imediatamente inserções, alterações e exclusões (cálculo sob demanda).
- RN24: sem avaliações deve exibir estado próprio, nunca nota zero; característica sem dados também fica nula.
- RN25: informar quantidade total e quantidade usada por característica.
- RN26: não criar nota geral de qualidade ou garantia de acessibilidade.

## Mapa
- RN27: somente locais cadastrados possuem marcadores de dados sensoriais próprios.
- RN28: localização atual mediante autorização.
- RN29: recusa não impede uso.
- RN30: marcador abre detalhes, perfil sensorial e comentários.
- RN31: locais sem avaliação têm identificação visual distinta.
- RN32: não armazenar permanentemente a localização atual do usuário.

## Comentários
- RN33: associados à própria avaliação, sem entidade separada.
- RN34: até 500 caracteres.
- RN35: apresentar nome do autor e data da visita, sem expor perfil privado.
- RN36: exclusão da avaliação exclui seu comentário.
- RN37: ordenar por data de registro decrescente.

## Perfil privado
- RN38: selecionar tipo de perfil no cadastro, com opção NaoInformado.
- RN39: nível de suporte apresentado somente a quem se identifica como autista.
- RN40: quando apresentado, responder 1, 2, 3, desconhecido ou prefiro não informar (as duas últimas opções são persistidas como NULL).
- RN41: sensibilidades individuais opcionais.
- RN42: sensibilidades inteiras de 1 a 5 ou NULL.
- RN43: permitir atualização posterior do perfil próprio.
- RN44: informações sensíveis privadas, com consentimento específico; possibilidade de retirada sem perda do acesso básico.
- RN45: não diagnosticar nem atribuir nível de suporte automaticamente.

Perfis aceitos: Autista, SensibilidadeSensorial, FamiliarCuidador, Colaborador, Outro, NaoInformado. Consentimento obrigatório antes de persistir perfil Autista/SensibilidadeSensorial, nível ou qualquer intensidade de sensibilidade, conforme esquema. Não exigir divulgação de condição de saúde para abrir conta. Nível de suporte não equivale à intensidade da sensibilidade.

## Delimitação geográfica
- RN46: a área inicial de atendimento é o município de Salvador, Bahia.
- RN47: todos os locais devem possuir coordenadas válidas e pertencer à área atendida.
- RN48: a identificação de bairros é automática a partir das coordenadas e dos polígonos do GeoJSON do IBGE.
- RN49: a validação territorial definitiva é responsabilidade do back-end.
- RN50: a geolocalização atual do usuário é opcional e depende de autorização, conforme RN28–RN29.

## Importação de locais preexistentes
- RN51: a base inicial de estabelecimentos virá do OpenStreetMap.
- RN52: cada local possui identificador interno único, independentemente da origem.
- RN53: a origem é OPENSTREETMAP ou COMUNIDADE.
- RN54: a importação preserva o identificador e o tipo do elemento original.
- RN55: a combinação osm_tipo e osm_id é única. Os tipos OSM aceitos são node, way e relation.
- RN56: locais importados podem existir sem usuário responsável.
- RN57: locais recém-importados começam sem avaliações sensoriais.
- RN58: importações posteriores preservam as avaliações da comunidade e o identificador interno dos locais.
- RN59: preservam-se a atribuição ao OpenStreetMap, a procedência, a separabilidade dos dados importados e as obrigações aplicáveis da ODbL.

## Cadastro colaborativo
- RN60: somente usuários autenticados podem cadastrar novos locais.
- RN61: o cadastro colaborativo destina-se a locais ainda ausentes na base.
- RN62: o usuário seleciona a posição no mapa, sem digitar coordenadas.
- RN63: a API verifica nomes semelhantes num raio de até 50 m. A categoria é complementar. Havendo candidatos, o cadastro exige confirmação explícita de que se trata de outro local.
- RN64: nome, categoria, tipo e coordenadas são obrigatórios.
- RN65: dados complementares de endereço podem ser opcionais.
- RN66: novos locais comunitários são vinculados pelo back-end ao usuário autenticado. Registros legados podem ter autoria nula.
- RN67: após a validação, o local fica disponível para consulta e avaliação.
- RN68: podem ser cadastrados estabelecimentos e pontos sensoriais específicos em espaços públicos ou abertos.

## Consulta e mapa
- RN69: mapa e consultas de locais são públicos.
- RN70: locais ativos são apresentados independentemente de origem ou da existência de avaliações.
- RN71: a pesquisa aceita nome, CEP, bairro e endereço, combináveis com categoria e tipo.
- RN72: o mapa envia automaticamente os limites da região visível. A pesquisa por texto também pode consultar toda a área atendida.
- RN73: o mapa diferencia locais avaliados de locais ainda sem avaliações.
- RN74: ao selecionar um local, o usuário consulta seus dados e, quando disponível, o perfil sensorial.
- RN75: sem avaliações, a interface informa que ainda não há dados sensoriais, sem notas fictícias ou valores padrão.

## Avaliações por local
- RN76: qualquer local pode receber avaliações, independentemente da origem.
- RN77: avaliações são associadas ao identificador interno do local.
- RN78: cada média sensorial considera as respostas válidas informadas para aquela característica nas avaliações existentes do local, segundo RN20–RN26.
- RN79: as médias refletem cadastro, edição e exclusão de avaliações permitidos.
- RN80: as avaliações são independentes dos dados externos de importação.

## Recomendações por compatibilidade sensorial

- RN81: somente o usuário autenticado com consentimento e pelo menos uma sensibilidade registrada pode consultar recomendações. A API lê o perfil atual em cada consulta.
- RN82: a exposição ponderada usa as sensibilidades declaradas, as quatro médias ambientais e a proporção válida de luzes piscantes. Tipo de perfil, nível de suporte e espaço tranquilo ficam fora do cálculo.
- RN83: o índice é apresentado somente com cobertura completa. Resultados incompletos permanecem disponíveis com contagens e características ausentes.
- RN84: a ordem considera cobertura completa, índice decrescente, menor contagem de respostas comparáveis em ordem decrescente, nome e ID. A paginação ocorre após a ordenação.
- RN85: o índice indica compatibilidade estimada, sem interpretação clínica ou garantia de conforto. A API protege as respostas personalizadas contra armazenamento em cache.

[Guia de locais](locais.md) · [API de recomendações](recomendacoes.md)
