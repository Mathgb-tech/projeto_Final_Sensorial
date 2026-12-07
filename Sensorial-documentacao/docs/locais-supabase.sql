-- Referência para conferência manual. Não executar este arquivo inteiro.
-- Etapa 1, somente leitura. Confirme os tipos, nulabilidade e defaults.
SELECT table_name, column_name, data_type, udt_name, character_maximum_length,
       is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name = 'locais' OR (table_name = 'usuarios' AND column_name = 'id'))
ORDER BY table_name, ordinal_position;

SELECT conname, pg_get_constraintdef(oid) AS definicao
FROM pg_constraint
WHERE conrelid = 'public.locais'::regclass
ORDER BY conname;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'locais';

-- Etapa 2, SQL proposto, SOMENTE após revisão e autorização.
-- Se usuario_id estiver ausente e usuarios.id for INTEGER:
-- ALTER TABLE public.locais ADD COLUMN usuario_id INTEGER NULL;
-- Se usuario_id existir, confirme tipo e nulabilidade antes de prosseguir.
-- Se existir uma FK incompatível, revise-a antes de adicionar a FK abaixo.
-- Execute apenas se não existir FK equivalente:
-- ALTER TABLE public.locais ADD CONSTRAINT locais_usuario_id_fk
--   FOREIGN KEY (usuario_id) REFERENCES public.usuarios(id) ON DELETE SET NULL;

-- Confirme os campos de origem existentes antes de adicionar restrições.
-- Execute apenas se não existir restrição/índice equivalente:
-- ALTER TABLE public.locais ADD CONSTRAINT locais_osm_tipo_id_uk UNIQUE (osm_tipo, osm_id);
-- ALTER TABLE public.locais ADD CONSTRAINT locais_origem_osm_ck CHECK (
--   (origem = 'OPENSTREETMAP' AND osm_id IS NOT NULL AND osm_tipo IS NOT NULL
--       AND osm_tipo IN ('node', 'way', 'relation'))
--   OR (origem = 'COMUNIDADE' AND osm_id IS NULL AND osm_tipo IS NULL)
-- );

-- Investigue conflitos ou autores órfãos antes de instalar as restrições.
-- Este roteiro não altera registros antigos nem executa migrations.
