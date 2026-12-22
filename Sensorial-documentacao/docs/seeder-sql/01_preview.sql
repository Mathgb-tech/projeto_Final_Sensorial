-- Execute o arquivo inteiro. O resultado lista os locais na ordem da seleção.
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
), cenarios (ordem, cenario, perfil_ruido, perfil_iluminacao) AS (
    VALUES (1, 'Sem avaliações', NULL, NULL),
           (2, 'Ruído baixo e iluminação alta', 100, 0),
           (3, 'Intensidades moderadas', 50, 50),
           (4, 'Ruído alto e iluminação baixa', 0, 100),
           (5, 'Dados insuficientes para ambos os perfis', NULL, NULL)
)
SELECT s.ordem, s.id AS local_id, s.nome, s.categoria, s.bairro,
       s.tem_avaliacoes, c.cenario, c.perfil_ruido, c.perfil_iluminacao,
       count(*) OVER () AS total_selecionado,
       count(*) OVER (PARTITION BY s.categoria) AS total_categoria,
       count(*) OVER (PARTITION BY s.bairro) AS total_bairro
FROM selecao s
LEFT JOIN cenarios c ON c.ordem = s.ordem AND NOT s.tem_avaliacoes
ORDER BY s.ordem;
