-- Remove a massa do Seeder, seja ela criada pelo .NET ou pelo SQL.
BEGIN;

DO $seeder$
DECLARE
    marcador constant text := '[Sensorial.Seeder v1] Avaliação simulada para homologação.';
    emails text[] := ARRAY(
        SELECT format('seeder-avaliador-%s@sensorial.invalid', n) FROM generate_series(1, 7) n ORDER BY n
    ) || ARRAY['seeder-perfil-ruido@sensorial.invalid', 'seeder-perfil-iluminacao@sensorial.invalid'];
    nomes text[] := ARRAY(
        SELECT format('[TESTE Sensorial.Seeder] Avaliador %s', n) FROM generate_series(1, 7) n ORDER BY n
    ) || ARRAY['[TESTE Sensorial.Seeder] Perfil Ruído', '[TESTE Sensorial.Seeder] Perfil Iluminação'];
    ids integer[];
    ids_avaliadores integer[];
    avaliacoes_removidas integer;
    usuarios_removidos integer;
BEGIN
    PERFORM pg_advisory_xact_lock(233092024, 2);
    PERFORM id FROM public.usuarios WHERE lower(email) = ANY(emails) ORDER BY id FOR UPDATE;

    IF EXISTS (
        SELECT 1 FROM public.usuarios u
        WHERE lower(u.email) = ANY(emails)
          AND (u.email <> lower(u.email) OR u.nome IS DISTINCT FROM nomes[array_position(emails, u.email)])
    ) THEN
        RAISE EXCEPTION 'Há colisão com uma conta reservada. Limpeza cancelada.';
    END IF;

    -- Chaves estrangeiras adicionais com ações destrutivas precisam de revisão.
    IF EXISTS (
        SELECT 1 FROM pg_constraint c
        WHERE c.contype = 'f' AND c.confdeltype IN ('c', 'n', 'd')
          AND c.confrelid IN ('public.usuarios'::regclass, 'public.avaliacoes'::regclass)
          AND NOT (
              c.confrelid = 'public.usuarios'::regclass AND c.conrelid = 'public.locais'::regclass
              AND c.confdeltype = 'n'
              AND c.conkey = ARRAY[(SELECT attnum FROM pg_attribute
                  WHERE attrelid = 'public.locais'::regclass AND attname = 'usuario_id' AND NOT attisdropped)]
              AND c.confkey = ARRAY[(SELECT attnum FROM pg_attribute
                  WHERE attrelid = 'public.usuarios'::regclass AND attname = 'id' AND NOT attisdropped)]
          )
    ) THEN
        RAISE EXCEPTION 'A base possui chaves estrangeiras adicionais com regras de exclusão. Limpeza cancelada.';
    END IF;

    SELECT coalesce(array_agg(id), '{}'),
           coalesce(array_agg(id) FILTER (WHERE email = ANY(emails[1:7])), '{}')
    INTO ids, ids_avaliadores
    FROM public.usuarios WHERE email = ANY(emails);

    DELETE FROM public.avaliacoes a
    WHERE a.usuario_id = ANY(ids_avaliadores) AND a.comentario = marcador;
    GET DIAGNOSTICS avaliacoes_removidas = ROW_COUNT;

    DELETE FROM public.usuarios u
    WHERE u.id = ANY(ids)
      AND NOT EXISTS (SELECT 1 FROM public.avaliacoes a WHERE a.usuario_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM public.locais l WHERE l.usuario_id = u.id);
    GET DIAGNOSTICS usuarios_removidos = ROW_COUNT;

    PERFORM set_config('sensorial_demo.relatorio', jsonb_build_object(
        'avaliacoes_removidas', avaliacoes_removidas, 'usuarios_removidos', usuarios_removidos,
        'contas_preservadas_por_vinculo', cardinality(ids) - usuarios_removidos
    )::text, false);
END
$seeder$;

COMMIT;
SELECT current_setting('sensorial_demo.relatorio')::jsonb AS relatorio;
