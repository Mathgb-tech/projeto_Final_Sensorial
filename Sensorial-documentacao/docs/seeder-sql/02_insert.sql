-- Publique a API com isolamento de demonstração antes de executar este arquivo.
-- Substitua somente os três valores COLE_HASH_* pelos hashes gerados localmente.
BEGIN;

DO $seeder$
DECLARE
    hash_avaliadores constant text := 'COLE_HASH_AVALIADORES';
    hash_ruido constant text := 'COLE_HASH_RUIDO';
    hash_iluminacao constant text := 'COLE_HASH_ILUMINACAO';
    semente constant bigint := 42;
    referencia_utc constant date := (transaction_timestamp() AT TIME ZONE 'UTC')::date;
    marcador constant text := '[Sensorial.Seeder v1] Avaliação simulada para homologação.';
    emails text[] := ARRAY(
        SELECT format('seeder-avaliador-%s@sensorial.invalid', n) FROM generate_series(1, 7) n ORDER BY n
    ) || ARRAY['seeder-perfil-ruido@sensorial.invalid', 'seeder-perfil-iluminacao@sensorial.invalid'];
    nomes text[] := ARRAY(
        SELECT format('[TESTE Sensorial.Seeder] Avaliador %s', n) FROM generate_series(1, 7) n ORDER BY n
    ) || ARRAY['[TESTE Sensorial.Seeder] Perfil Ruído', '[TESTE Sensorial.Seeder] Perfil Iluminação'];
    ids_locais integer[];
    ids_usuarios integer[];
    contas_existentes integer;
    relatorio jsonb;
BEGIN
    IF EXISTS (
        SELECT 1 FROM unnest(ARRAY[hash_avaliadores, hash_ruido, hash_iluminacao]) AS hash
        WHERE hash !~ '^[$]2a[$]11[$][./A-Za-z0-9]{53}$'
    ) THEN
        RAISE EXCEPTION 'Preencha os três hashes BCrypt com a saída do gerador local.';
    END IF;

    -- Serializa esta operação com o Seeder .NET e com a limpeza.
    PERFORM pg_advisory_xact_lock(233092024, 2);

    SELECT count(*) INTO contas_existentes FROM public.usuarios u WHERE lower(u.email) = ANY(emails);
    IF contas_existentes > 0 THEN
        IF contas_existentes = 9 AND NOT EXISTS (
            SELECT 1 FROM public.usuarios u
            WHERE lower(u.email) = ANY(emails)
              AND (u.email <> lower(u.email) OR u.nome IS DISTINCT FROM nomes[array_position(emails, u.email)])
        ) AND EXISTS (
            SELECT 1 FROM public.avaliacoes a JOIN public.usuarios u ON u.id = a.usuario_id
            WHERE u.email = ANY(emails[1:7]) AND a.comentario = marcador
        ) THEN
            PERFORM set_config('sensorial_demo.relatorio', jsonb_build_object(
                'estado', 'Massa sintética já presente', 'usuarios_inseridos', 0, 'avaliacoes_inseridas', 0
            )::text, false);
            RETURN;
        END IF;
        RAISE EXCEPTION 'Há colisão ou contas reservadas incompletas. Operação cancelada.';
    END IF;

    -- Mesma ordenação do preview. Salva apenas os IDs e preserva a ordem.
    WITH candidatos AS (
        SELECT l.id, l.nome, l.categoria, l.bairro,
               EXISTS (SELECT 1 FROM public.avaliacoes a WHERE a.local_id = l.id) AS tem_avaliacoes
        FROM public.locais l
        WHERE l.ativo AND l.tipo = 'Estabelecimento'
    ), por_bairro AS (
        SELECT *, row_number() OVER (
            PARTITION BY tem_avaliacoes, categoria COLLATE "C", bairro COLLATE "C" ORDER BY id
        ) AS rodada_bairro
        FROM candidatos
    ), por_categoria AS (
        SELECT *, row_number() OVER (
            PARTITION BY tem_avaliacoes, categoria COLLATE "C"
            ORDER BY rodada_bairro, bairro COLLATE "C" NULLS FIRST, id
        ) AS rodada_categoria
        FROM por_bairro
    ), selecao AS (
        SELECT *, row_number() OVER (ORDER BY tem_avaliacoes, rodada_categoria, categoria COLLATE "C", id) AS ordem
        FROM por_categoria
        ORDER BY ordem
        LIMIT 2000
    )
    SELECT array_agg(id ORDER BY ordem) INTO ids_locais FROM selecao;

    IF ids_locais IS NULL OR (cardinality(ids_locais) = 1 AND NOT EXISTS (
        SELECT 1 FROM public.avaliacoes WHERE local_id = ids_locais[1]
    )) THEN
        PERFORM set_config('sensorial_demo.relatorio', jsonb_build_object(
            'estado', 'Sem locais elegíveis para gerar avaliações', 'locais_selecionados', coalesce(cardinality(ids_locais), 0),
            'local_reservado_sem_avaliacoes', ids_locais[1], 'usuarios_inseridos', 0, 'avaliacoes_inseridas', 0
        )::text, false);
        RETURN;
    END IF;

    -- Bloqueia novos vínculos e alterações dos locais enquanto recalcula os cenários.
    PERFORM id FROM public.locais WHERE id = ANY(ids_locais) ORDER BY id FOR UPDATE;

    WITH inseridos AS (
        INSERT INTO public.usuarios (
            nome, email, senha_hash, tipo_perfil, sensibilidade_ruido, sensibilidade_iluminacao, consentimento_perfil_em
        )
        SELECT nomes[n], emails[n], CASE n WHEN 8 THEN hash_ruido WHEN 9 THEN hash_iluminacao ELSE hash_avaliadores END,
               'NaoInformado', CASE WHEN n = 8 THEN 5 END, CASE WHEN n = 9 THEN 5 END,
               CASE WHEN n >= 8 THEN transaction_timestamp() END
        FROM generate_series(1, 9) n
        RETURNING id, email
    )
    SELECT array_agg(id ORDER BY array_position(emails, email)) INTO ids_usuarios FROM inseridos;

    WITH locais AS (
        SELECT l.id, l.categoria, s.ordem,
               s.ordem <= 5 AND NOT EXISTS (SELECT 1 FROM public.avaliacoes a WHERE a.local_id = l.id) AS controlado
        FROM unnest(ids_locais) WITH ORDINALITY AS s(id, ordem)
        JOIN public.locais l ON l.id = s.id AND l.ativo AND l.tipo = 'Estabelecimento'
    ), plano AS (
        SELECT *, CASE
            WHEN controlado AND ordem = 1 THEN 0
            WHEN controlado THEN 5
            ELSE 3 + (hashtextextended(id || ':quantidade', semente) & 2147483647) % 5
        END AS quantidade,
        CASE lower(categoria)
            WHEN 'alimentação' THEN ARRAY[4,3,4,5,12,25]
            WHEN 'comércio' THEN ARRAY[3,4,4,2,35,20]
            WHEN 'saúde' THEN ARRAY[2,4,2,3,5,65]
            WHEN 'educação' THEN ARRAY[3,3,3,1,8,50]
            WHEN 'lazer' THEN ARRAY[4,3,4,2,40,35]
            WHEN 'cultura' THEN ARRAY[4,3,4,2,40,35]
            WHEN 'hospedagem' THEN ARRAY[2,2,2,2,5,75]
            ELSE ARRAY[3,3,3,3,18,45]
        END AS padrao
        FROM locais
    ), inseridas AS (
        INSERT INTO public.avaliacoes (
            usuario_id, local_id, nivel_ruido, nivel_iluminacao, nivel_aglomeracao, nivel_odores,
            luzes_piscantes, espaco_tranquilo, comentario, data_visita, data_registro
        )
        SELECT ids_usuarios[autor.n], p.id,
               CASE WHEN p.controlado THEN CASE p.ordem WHEN 2 THEN 1 WHEN 3 THEN 3 WHEN 4 THEN 5 END
                    ELSE least(5, greatest(1, p.padrao[1] + sorteio.v[1] % 3 - 1)) END,
               CASE WHEN p.controlado THEN CASE p.ordem WHEN 2 THEN 5 WHEN 3 THEN 3 WHEN 4 THEN 1 END
                    WHEN sorteio.v[5] % 10 <> 0 THEN least(5, greatest(1, p.padrao[2] + sorteio.v[2] % 3 - 1)) END,
               CASE WHEN p.controlado THEN CASE p.ordem WHEN 2 THEN 1 WHEN 3 THEN 3 WHEN 4 THEN 5 END
                    WHEN sorteio.v[6] % 10 <> 0 THEN least(5, greatest(1, p.padrao[3] + sorteio.v[3] % 3 - 1)) END,
               CASE WHEN p.controlado THEN CASE p.ordem WHEN 2 THEN 1 WHEN 3 THEN 3 WHEN 4 THEN 5 WHEN 5 THEN 2 END
                    WHEN sorteio.v[7] % 10 <> 0 THEN least(5, greatest(1, p.padrao[4] + sorteio.v[4] % 3 - 1)) END,
               CASE WHEN p.controlado AND p.ordem BETWEEN 2 AND 4 THEN false
                    WHEN NOT p.controlado AND sorteio.v[8] % 10 <> 0 THEN sorteio.v[9] % 100 < p.padrao[5] END,
               CASE WHEN p.controlado AND p.ordem BETWEEN 2 AND 4 THEN p.ordem <= 3
                    WHEN NOT p.controlado AND sorteio.v[10] % 10 <> 0 THEN sorteio.v[11] % 100 < p.padrao[6] END,
               marcador,
               (referencia_utc - (1 + sorteio.v[12] % 180)::integer
                   + make_time(0, 0, 0) + (sorteio.v[13] % 1440) * interval '1 minute') AT TIME ZONE 'UTC',
               transaction_timestamp()
        FROM plano p
        CROSS JOIN LATERAL (
            SELECT n FROM generate_series(1, 7) n
            ORDER BY hashtextextended(p.id || ':autor:' || n, semente), n
            LIMIT p.quantidade
        ) autor
        CROSS JOIN LATERAL (
            SELECT array_agg(hashtextextended(format('%s:%s:%s', p.id, autor.n, i), semente) & 2147483647 ORDER BY i) AS v
            FROM generate_series(1, 13) i
        ) sorteio
        RETURNING local_id
    ), categorias AS (
        SELECT p.categoria, count(*) AS locais, sum(p.quantidade) AS avaliacoes
        FROM plano p GROUP BY p.categoria
    )
    SELECT jsonb_build_object(
        'estado', 'Inserção concluída',
        'semente', semente, 'referencia_utc', referencia_utc,
        'locais_selecionados', (SELECT count(*) FROM plano),
        'usuarios_inseridos', cardinality(ids_usuarios),
        'avaliacoes_inseridas', (SELECT count(*) FROM inseridas),
        'por_categoria', (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.categoria) FROM categorias c),
        'cenarios_por_ordem', (SELECT jsonb_object_agg(ordem, id) FROM plano WHERE controlado)
    ) INTO relatorio;

    IF (relatorio ->> 'avaliacoes_inseridas')::int = 0 THEN
        RAISE EXCEPTION 'Nenhuma avaliação foi gerada. Transação cancelada.';
    END IF;
    PERFORM set_config('sensorial_demo.relatorio', relatorio::text, false);
END
$seeder$;

COMMIT;
SELECT current_setting('sensorial_demo.relatorio')::jsonb AS relatorio;
