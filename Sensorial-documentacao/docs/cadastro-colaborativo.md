# Cadastro colaborativo de locais

A partir do mapa, use **Cadastrar novo local**. A ação é visível a visitantes. O login retoma a intenção de cadastro por uma rota interna fixa. Se a sessão expirar, a aplicação pede nova autenticação e preserva em memória o ponto e os campos preenchidos. Recarregar a página limpa o rascunho e a sessão.

1. **Localização**. Clique no mapa ou mova-o por teclado e acione **Usar centro do mapa**. O marcador dourado é temporário. Confirme a posição ou volte para ajustá-la. A API recebe as coordenadas selecionadas.
2. **Informações**. Preencha nome, tipo e categoria. Endereço, CEP, número e descrição são opcionais. **Consultar CEP** consulta o ViaCEP com oito dígitos e sugere o logradouro. Um CEP de outro município ou UF precisa ser corrigido ou removido. Se a consulta falhar, use o endereço manual. O bairro do ViaCEP vale como referência e a API resolve o bairro pelo polígono do ponto.
3. **Revisão**. A API consulta possíveis duplicidades. Abra um candidato existente, edite os dados, cancele ou confirme que é outro local. O envio inicial pede que a API revalide sem `confirmarLocalDistinto`. Se houver 409, revise os candidatos retornados e confirme explicitamente para reenviar com `confirmarLocalDistinto: true`. Voltar ou alterar nome, categoria ou posição invalida a confirmação anterior.

Após o 201, a interface remove o marcador temporário, centraliza a vista, abre os detalhes do local e atualiza a região. Filtros ativos são limpos com aviso para dar visibilidade ao cadastro. O local recém-criado é destacado e deduplicado por ID na fonte do mapa. A consulta regional segue limitada a 600 locais.

## Cobertura provisória

A base atual tem os polígonos do IBGE para bairros conhecidos, sem uma malha municipal oficial separada. Por enquanto, **POST /api/locais** e **POST /api/locais/possiveis-duplicados** só aceitam coordenadas cobertas pelos polígonos de bairros, inclusive suas bordas. Fora da cobertura retornam **400**, com a mensagem em `errors.localizacao`. Isso é uma restrição conservadora e pode rejeitar pontos que estejam dentro do município, mas fora dos polígonos disponíveis. A malha municipal oficial deve futuramente validar o território de forma independente da identificação do bairro.

A API valida o ponto selecionado antes de arredondar para as seis casas decimais do banco. A validação não altera locais existentes, inclusive registros com bairro nulo. A transação de prevenção de duplicidade, a origem comunitária e a autoria pelo sub do JWT continuam no servidor.

## Pendência de avaliações

A referência `database.sql` define `avaliacoes.id` como chave primária inteira independente, com unicidade em `(usuario_id, local_id)`. O EF atual usa `UsuarioId` como chave, configuração incompatível com múltiplos locais por usuário. Antes de mudar o mapeamento, confirme no Supabase as colunas, chaves, relacionamentos e índices executando apenas as consultas de [avaliacoes-supabase.sql](avaliacoes-supabase.sql). O esquema remoto não foi confirmado nesta etapa. Modelo e mapeamento aguardam essa confirmação.
