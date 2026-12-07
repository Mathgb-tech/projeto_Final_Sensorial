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
- RN10: no MVP, um local é duplicado se tiver o mesmo tipo e nome (ignorando maiúsculas, minúsculas e espaços nas extremidades) e estiver a até 10 m de outro. A distância é calculada por Haversine com as coordenadas na precisão de seis casas decimais do banco. Pontos com nomes distintos ou fora da tolerância podem coexistir no mesmo espaço público.

## Avaliações
- RN11: vinculada a usuário e local existentes.
- RN12: avaliação individual de cada característica.
- RN13: intensidades inteiras de 1 a 5 (muito baixa, baixa, moderada, alta, muito alta), não qualidade.
- RN14: característica desconhecida pode ser nula; conforme CHECK existente, ao menos uma característica deve ser informada.
- RN15: comentário textual opcional.
- RN16: data/hora de visita e data de registro obrigatórias.
- RN17: visita não pode ser futura.
- RN18: uma avaliação ativa por usuário/local, atualizável.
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
