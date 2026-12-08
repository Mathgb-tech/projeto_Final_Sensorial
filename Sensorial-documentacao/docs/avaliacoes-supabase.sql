-- Conferência somente leitura antes de corrigir o mapeamento de Avaliacao.
-- O SQL de referência prevê id INTEGER como PK e UNIQUE (usuario_id, local_id).
SELECT column_name, data_type, is_nullable, is_identity, identity_generation,
       column_default, character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'avaliacoes'
ORDER BY ordinal_position;

SELECT conname, contype, pg_get_constraintdef(oid) AS definicao
FROM pg_constraint
WHERE conrelid = to_regclass('public.avaliacoes')
ORDER BY contype, conname;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'avaliacoes'
ORDER BY indexname;
