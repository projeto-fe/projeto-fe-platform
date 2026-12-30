-- ============================================================================
-- Testes contra o banco real. Cada bloco falha alto se a garantia quebrar.
-- Dados fictícios.
-- ============================================================================
\set ON_ERROR_STOP on

-- helper de asserção
create or replace function espera(condicao boolean, descricao text)
returns void language plpgsql as $$
begin
  if condicao then
    raise notice 'ok    %', descricao;
  else
    raise exception 'FALHOU: %', descricao;
  end if;
end;
$$;

-- ---------------------------------------------------------------- massa
-- Os perfis nascem pelo trigger em auth.users, como acontece de verdade.
-- O primeiro usuário vira administrador pela regra de bootstrap.
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'admin@projetofe.org', '{"nome":"Admin Teste"}'),
  ('22222222-2222-2222-2222-222222222222', 'coord@projetofe.org', '{"nome":"Coord Teste"}'),
  ('33333333-3333-3333-3333-333333333333', 'volu@projetofe.org',  '{"nome":"Volu Teste"}');

select espera(
  (select is_admin from perfis where id = '11111111-1111-1111-1111-111111111111'),
  'primeiro usuário virou administrador pelo bootstrap'
);

select espera(
  (select count(*) from perfis where is_admin) = 1,
  'apenas o primeiro usuário é administrador'
);

select espera(
  (select nome from perfis where id = '22222222-2222-2222-2222-222222222222') = 'Coord Teste',
  'nome do perfil veio dos metadados do usuário'
);

insert into areas (id, nome, tipo) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Educacional', 'area');
insert into areas (id, nome, parent_id, tipo) values
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Inglês',
   'aaaaaaaa-0000-0000-0000-000000000001', 'atividade');

insert into area_membros (usuario_id, area_id, papel) values
  ('22222222-2222-2222-2222-222222222222', 'aaaaaaaa-0000-0000-0000-000000000001', 'coordenador'),
  ('33333333-3333-3333-3333-333333333333', 'aaaaaaaa-0000-0000-0000-000000000002', 'voluntario');

insert into criancas (id, nome_completo, data_nascimento) values
  ('cccccccc-0000-0000-0000-000000000001', 'Maria Fictícia Exemplo', '2016-05-10');

insert into criancas_dados_sensiveis (crianca_id, logradouro, telefone_principal) values
  ('cccccccc-0000-0000-0000-000000000001', 'Rua Inventada, 100', '(14) 90000-0000');

-- Os motivos vêm do catálogo criado por migration, não do teste.
select espera(
  (select count(*) from motivos_pontuacao where ativo) >= 2,
  'catálogo de motivos veio populado pela migration'
);

select espera(
  (select matricula from criancas where id = 'cccccccc-0000-0000-0000-000000000001') is not null,
  'matrícula é gerada sozinha, sem ninguém preencher'
);

-- =============================================================== teste 1
-- Voluntário não lê dado sensível. Testado no banco, não na interface.
set role authenticated;
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

select espera(
  (select count(*) from criancas_dados_sensiveis) = 0,
  'voluntário não enxerga nenhuma linha de criancas_dados_sensiveis'
);

select espera(
  (select count(*) from criancas) = 1,
  'voluntário enxerga o cadastro básico da criança'
);

-- =============================================================== teste 2
-- Coordenador lê dado sensível.
set "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';

select espera(
  (select count(*) from criancas_dados_sensiveis) = 1,
  'coordenador enxerga dado sensível'
);

-- =============================================================== teste 3
-- Valor do ponto vem do catálogo, nunca do cliente.
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

insert into pontuacao_eventos (crianca_id, motivo_id, valor_aplicado, lancado_por)
values ('cccccccc-0000-0000-0000-000000000001',
        (select id from motivos_pontuacao where rotulo = 'Ajudou um colega'),
        999,
        '33333333-3333-3333-3333-333333333333');

select espera(
  (select valor_aplicado from pontuacao_eventos
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001'
      and estorna_evento_id is null)
    = (select valor from motivos_pontuacao where rotulo = 'Ajudou um colega'),
  'valor 999 enviado pelo cliente foi substituído pelo valor do catálogo'
);

-- =============================================================== teste 4
-- Ninguém atualiza evento de pontuação, nem admin. Só admin exclui (ADR 0016).
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';

do $$
declare deu_erro boolean := false;
begin
  begin
    update pontuacao_eventos set valor_aplicado = 100;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'admin NÃO consegue atualizar evento de pontuação');
end;
$$;

do $$
declare
  novo_id uuid;
  deu_erro boolean := false;
begin
  insert into pontuacao_eventos (crianca_id, motivo_id, valor_aplicado, lancado_por)
  values ('cccccccc-0000-0000-0000-000000000001',
          (select id from motivos_pontuacao where rotulo = 'Ajudou um colega'),
          0,
          '11111111-1111-1111-1111-111111111111')
  returning id into novo_id;

  begin
    delete from pontuacao_eventos where id = novo_id;
  exception when others then deu_erro := true;
  end;

  perform espera(not deu_erro, 'admin consegue excluir evento de pontuação');
  perform espera(
    not exists (select 1 from pontuacao_eventos where id = novo_id),
    'evento excluído por admin realmente sumiu do banco'
  );
end;
$$;

-- RLS bloqueia sem lançar erro (a permissão de DELETE agora existe pra
-- authenticated; quem barra voluntário é a policy, não a ausência de grant).
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

delete from pontuacao_eventos
  where crianca_id = 'cccccccc-0000-0000-0000-000000000001'
    and estorna_evento_id is null;

select espera(
  exists (select 1 from pontuacao_eventos
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001'
      and estorna_evento_id is null),
  'voluntário NÃO consegue excluir evento de pontuação'
);

-- =============================================================== teste 5
-- Lançar em nome de outra pessoa é recusado.
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into pontuacao_eventos (crianca_id, motivo_id, valor_aplicado, lancado_por)
    values ('cccccccc-0000-0000-0000-000000000001',
            (select id from motivos_pontuacao where rotulo = 'Ajudou um colega'), 5,
            '11111111-1111-1111-1111-111111111111');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'voluntário não lança ponto em nome de outra pessoa');
end;
$$;

-- =============================================================== teste 6
-- Voluntário não estorna.
do $$
declare deu_erro boolean := false; alvo uuid;
begin
  select id into alvo from pontuacao_eventos where estorna_evento_id is null limit 1;
  begin
    insert into pontuacao_eventos (crianca_id, valor_aplicado, lancado_por, estorna_evento_id)
    values ('cccccccc-0000-0000-0000-000000000001', 0,
            '33333333-3333-3333-3333-333333333333', alvo);
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'voluntário não estorna lançamento');
end;
$$;

-- =============================================================== teste 7
-- Coordenador estorna, e o estorno zera o efeito.
set "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';

insert into pontuacao_eventos (crianca_id, valor_aplicado, lancado_por, estorna_evento_id)
select 'cccccccc-0000-0000-0000-000000000001', 0,
       '22222222-2222-2222-2222-222222222222', id
  from pontuacao_eventos where estorna_evento_id is null limit 1;

select espera(
  (select coalesce(sum(valor_aplicado), 0) from pontuacao_eventos
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001') = 0,
  'estorno zera o efeito e mantém os dois eventos'
);

select espera(
  (select count(*) from pontuacao_eventos
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001') = 2,
  'os dois eventos continuam visíveis no extrato'
);

-- =============================================================== teste 8
-- Mudar o catálogo não reescreve o passado.
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
update motivos_pontuacao set valor = 50 where rotulo = 'Ajudou um colega';

select espera(
  (select valor_aplicado from pontuacao_eventos
    where motivo_id = (select id from motivos_pontuacao where rotulo = 'Ajudou um colega')) = 5
    and (select valor from motivos_pontuacao where rotulo = 'Ajudou um colega') = 50,
  'catálogo mudou para 50 e o lançamento antigo continua valendo 5'
);

-- =============================================================== teste 9
-- Não-admin não se promove a admin.
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

do $$
declare deu_erro boolean := false;
begin
  begin
    update perfis set is_admin = true
      where id = '33333333-3333-3333-3333-333333333333';
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'voluntário não se promove a administrador');
end;
$$;

-- ============================================================== teste 10
-- Ciclo na árvore de áreas é recusado.
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';

do $$
declare deu_erro boolean := false;
begin
  begin
    update areas set parent_id = 'aaaaaaaa-0000-0000-0000-000000000002'
      where id = 'aaaaaaaa-0000-0000-0000-000000000001';
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'mover área para dentro da própria descendência é recusado');
end;
$$;

-- ============================================================== teste 11
-- anon não alcança nada.
reset role;
set role anon;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from criancas;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'anon não lê criancas');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from criancas_dados_sensiveis;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'anon não lê dado sensível');
end;
$$;

reset role;

-- ============================================================== teste 12
-- service_role alcança o necessário para a página pública e a auditoria,
-- e nada além disso.
reset role;
set role service_role;

select espera(
  (select count(*) from ranking_interno) >= 0,
  'service_role lê a view de ranking (página pública)'
);

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into auditoria (acao, entidade, entidade_id, sensivel)
    values ('teste', 'nenhuma', 'x', false);
  exception when others then deu_erro := true;
  end;
  perform espera(not deu_erro, 'service_role grava no log de auditoria');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from criancas_dados_sensiveis;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'service_role NÃO alcança dado sensível de criança');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    delete from auditoria;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'service_role não apaga log de auditoria');
end;
$$;

reset role;

-- ============================================================== teste 13
-- O nome que vai para a internet é derivado, nunca o nome completo.
select espera(
  nome_publico('Maria Fictícia Exemplo') = 'Maria E.',
  'nome público reduz "Maria Fictícia Exemplo" para "Maria E."'
);

select espera(
  nome_publico('Joana') = 'Joana',
  'nome com uma palavra só continua inteiro'
);

select espera(
  (select nome_publico from ranking_interno
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001') = 'Maria E.',
  'a view de ranking expõe o nome derivado'
);


-- ============================================================== teste 14
-- Fluxo de convite: quem abre o link ainda não tem conta, então a leitura
-- acontece pelo papel de serviço. Sem estes privilégios a tela dizia
-- "convite não existe" para um link perfeitamente válido.
reset role;
set role service_role;

select espera(
  (select count(*) from convites) >= 0,
  'service_role lê convites (a tela de aceite depende disso)'
);

do $$
declare deu_erro boolean := false;
begin
  begin
    perform 1 from convites limit 1;
    update convites set aceito_em = now() where false;
  exception when others then deu_erro := true;
  end;
  perform espera(not deu_erro, 'service_role marca convite como aceito');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into area_membros (usuario_id, area_id, papel)
    values ('33333333-3333-3333-3333-333333333333',
            'aaaaaaaa-0000-0000-0000-000000000001', 'voluntario')
    on conflict do nothing;
  exception when others then deu_erro := true;
  end;
  perform espera(not deu_erro, 'service_role aplica o vínculo de área do convite');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from criancas_dados_sensiveis;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'service_role continua sem alcançar dado sensível de criança');
end;
$$;

reset role;

-- ============================================================== teste 15
-- Calendário e presença. "Inglês" (aaaaaaaa...0002) é atividade dentro de
-- "Educacional" (aaaaaaaa...0001); volu está vinculado à atividade, coord à
-- área-mãe. Uma segunda atividade sem ninguém vinculado serve de negativo.
insert into areas (id, nome, tipo) values
  ('aaaaaaaa-0000-0000-0000-000000000003', 'Esportivo', 'area');
insert into areas (id, nome, parent_id, tipo) values
  ('aaaaaaaa-0000-0000-0000-000000000004', 'Futebol',
   'aaaaaaaa-0000-0000-0000-000000000003', 'atividade');

set role authenticated;
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';

insert into atividade_horarios (atividade_id, dia_semana, hora_inicio, hora_fim, local)
values ('aaaaaaaa-0000-0000-0000-000000000002', 2, '14:00', '15:30', 'Sala 3');

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into atividade_horarios (atividade_id, dia_semana, hora_inicio, hora_fim)
    values ('aaaaaaaa-0000-0000-0000-000000000001', 1, '10:00', '11:00');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'horário recorrente recusa área que não é atividade');
end;
$$;

insert into atividade_horarios (atividade_id, frequencia, dia_do_mes, hora_inicio, hora_fim)
values ('aaaaaaaa-0000-0000-0000-000000000002', 'mensal_dia_fixo', 15, '19:00', '20:00');

insert into atividade_horarios (atividade_id, frequencia, dia_semana, semana_do_mes, hora_inicio, hora_fim)
values ('aaaaaaaa-0000-0000-0000-000000000002', 'mensal_ordinal', 2, -1, '19:00', '20:00');

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into atividade_horarios (atividade_id, frequencia, dia_semana, dia_do_mes, hora_inicio, hora_fim)
    values ('aaaaaaaa-0000-0000-0000-000000000002', 'mensal_dia_fixo', 2, 15, '19:00', '20:00');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'horário mensal por dia fixo recusa vir com dia da semana também preenchido');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into atividade_horarios (atividade_id, frequencia, hora_inicio, hora_fim)
    values ('aaaaaaaa-0000-0000-0000-000000000002', 'semanal', '19:00', '20:00');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'horário semanal exige dia da semana');
end;
$$;

set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into atividade_horarios (atividade_id, dia_semana, hora_inicio, hora_fim)
    values ('aaaaaaaa-0000-0000-0000-000000000002', 3, '09:00', '10:00');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'voluntário não cria horário recorrente, só administrador');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into atividade_eventos (atividade_id, data, tipo)
    values ('aaaaaaaa-0000-0000-0000-000000000002', '2026-10-07', 'cancelado');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'voluntário simples não registra exceção, só coordenador ou administrador');
end;
$$;

set "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';

insert into atividade_eventos (atividade_id, data, tipo)
values ('aaaaaaaa-0000-0000-0000-000000000002', '2026-10-13', 'cancelado');

select espera(
  (select count(*) from atividade_eventos where atividade_id = 'aaaaaaaa-0000-0000-0000-000000000002' and tipo = 'cancelado') = 1,
  'coordenador da área-mãe registra exceção na atividade filha'
);

-- Chamada e presença: volu abre a chamada de Inglês e lança presença.
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

insert into chamadas (id, atividade_id, data, aberta_por) values
  ('dddddddd-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002',
   '2026-09-15', '33333333-3333-3333-3333-333333333333');

insert into presencas (chamada_id, crianca_id, status, registrado_por) values
  ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001',
   'presente', '33333333-3333-3333-3333-333333333333');

select espera(
  (select atividade_id from presencas where chamada_id = 'dddddddd-0000-0000-0000-000000000001') =
    'aaaaaaaa-0000-0000-0000-000000000002',
  'presença copia o atividade_id da chamada, não do que o cliente mandaria'
);

update presencas set status = 'falta', atualizado_em = now()
  where chamada_id = 'dddddddd-0000-0000-0000-000000000001'
    and crianca_id = 'cccccccc-0000-0000-0000-000000000001';

select espera(
  (select status from presencas where chamada_id = 'dddddddd-0000-0000-0000-000000000001') = 'falta',
  'presença se corrige com UPDATE direto, sem estorno'
);

select espera(
  (select count(*) from presencas where chamada_id = 'dddddddd-0000-0000-0000-000000000001') = 1,
  'a correção atualizou a linha existente, não duplicou'
);

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into chamadas (atividade_id, data, aberta_por) values
      ('aaaaaaaa-0000-0000-0000-000000000004', '2026-09-15', '33333333-3333-3333-3333-333333333333');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'sem vínculo com a área, sem abrir chamada naquela atividade');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into presencas (chamada_id, usuario_id, status, registrado_por) values
      ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
       'presente', '33333333-3333-3333-3333-333333333333'),
      ('dddddddd-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111',
       'falta', '33333333-3333-3333-3333-333333333333');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'não dá para lançar duas presenças da mesma pessoa na mesma chamada');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into presencas (chamada_id, status, registrado_por) values
      ('dddddddd-0000-0000-0000-000000000001', 'presente', '33333333-3333-3333-3333-333333333333');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'presença exige uma pessoa: nem criança nem voluntário é recusado');
end;
$$;

reset role;
set role anon;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from chamadas;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'anon não lê chamadas');
end;
$$;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from presencas;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'anon não lê presenças');
end;
$$;

reset role;
set role service_role;

select espera(
  (select count(*) from agenda_horarios) >= 1,
  'service_role lê a agenda pública de horários'
);

select espera(
  (select count(*) from agenda_eventos) >= 1,
  'service_role lê a agenda pública de eventos'
);

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from presencas;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'service_role NÃO alcança presença: a agenda pública nunca precisa disso');
end;
$$;

reset role;

-- ============================================================== teste 16
-- Redefinição de senha: só o service_role mexe, ninguém logado alcança.
set role service_role;

insert into redefinicoes_senha (usuario_id, token_hash, expira_em)
values ('33333333-3333-3333-3333-333333333333', 'hash-de-teste', now() + interval '1 hour');

select espera(
  (select count(*) from redefinicoes_senha where usuario_id = '33333333-3333-3333-3333-333333333333') = 1,
  'service_role cria e lê pedido de redefinição de senha'
);

update redefinicoes_senha set usado_em = now()
  where usuario_id = '33333333-3333-3333-3333-333333333333';

select espera(
  (select usado_em from redefinicoes_senha where usuario_id = '33333333-3333-3333-3333-333333333333') is not null,
  'service_role marca a redefinição como usada'
);

reset role;
set role authenticated;
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from redefinicoes_senha;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'admin logado não alcança a tabela de redefinição de senha');
end;
$$;

reset role;
set role anon;

do $$
declare deu_erro boolean := false;
begin
  begin
    perform count(*) from redefinicoes_senha;
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'anon não alcança a tabela de redefinição de senha');
end;
$$;

reset role;

-- =============================================================== portal
-- Conta de família ou de adolescente não é equipe. Dados fictícios.
insert into auth.users (id, email, raw_user_meta_data) values
  ('44444444-4444-4444-4444-444444444444', 'mae@exemplo.test',  '{"nome":"Responsável Fictícia","conta":"portal"}'),
  ('55555555-5555-5555-5555-555555555555', 'teen@exemplo.test', '{"nome":"Adolescente Fictício","conta":"portal"}');

select espera(
  (select count(*) from perfis where id in
    ('44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555')) = 0,
  'conta do portal não ganha perfil de equipe'
);

insert into criancas (id, nome_completo, data_nascimento) values
  ('cccccccc-0000-0000-0000-000000000002', 'João Inventado Exemplo', '2012-03-01');
insert into contas_portal (id, tipo, nome, email) values
  ('44444444-4444-4444-4444-444444444444', 'responsavel', 'Responsável Fictícia', 'mae@exemplo.test'),
  ('55555555-5555-5555-5555-555555555555', 'adolescente', 'Adolescente Fictício', 'teen@exemplo.test');
insert into conta_criancas values
  ('44444444-4444-4444-4444-444444444444', 'cccccccc-0000-0000-0000-000000000001'),
  ('55555555-5555-5555-5555-555555555555', 'cccccccc-0000-0000-0000-000000000002');

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into contas_portal (id, tipo, nome, email)
    values ('33333333-3333-3333-3333-333333333333', 'responsavel', 'x', 'x@exemplo.test');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'conta da equipe não vira conta do portal');

  deu_erro := false;
  begin
    insert into conta_criancas values
      ('55555555-5555-5555-5555-555555555555', 'cccccccc-0000-0000-0000-000000000001');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'adolescente não ganha um segundo cadastro');
end;
$$;

insert into pedidos_de_cadastro
  (id, nome_completo, data_nascimento, email, responsavel_nome, responsavel_telefone)
values
  ('dddddddd-0000-0000-0000-000000000001', 'Pedro Imaginário', '2011-01-01',
   'pedro@exemplo.test', 'Pai Imaginário', '(14) 90000-0001');

set role authenticated;
set "request.jwt.claim.sub" = '44444444-4444-4444-4444-444444444444';

do $$
declare
  tabela text;
  linhas bigint;
begin
  foreach tabela in array array[
    'perfis','areas','area_membros','criancas','criancas_dados_sensiveis',
    'crianca_atividades','motivos_pontuacao','pontuacao_eventos','convites',
    'auditoria','atividade_horarios','atividade_eventos','chamadas','presencas',
    'pedidos_de_cadastro','convites_portal','convite_portal_criancas','ranking_interno'
  ] loop
    execute format('select count(*) from %I', tabela) into linhas;
    perform espera(linhas = 0, 'conta do portal não lê ' || tabela);
  end loop;
end;
$$;

select espera((select count(*) from contas_portal) = 1, 'conta do portal só vê a própria conta');
select espera((select count(*) from conta_criancas) = 1, 'conta do portal só vê os próprios vínculos');
select espera(
  (select count(*) from portal_minhas_criancas()) = 1,
  'responsável vê só quem está ligado à conta'
);
select espera(
  (select count(*) from portal_extrato('cccccccc-0000-0000-0000-000000000002')) = 0
  and (select count(*) from portal_atividades('cccccccc-0000-0000-0000-000000000002')) = 0,
  'responsável não alcança o cadastro de outra família'
);

do $$
declare deu_erro boolean := false;
begin
  begin
    insert into conta_criancas values
      ('44444444-4444-4444-4444-444444444444', 'cccccccc-0000-0000-0000-000000000002');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'responsável não se liga sozinho a outra criança');

  deu_erro := false;
  begin
    perform aprovar_pedido_de_cadastro(
      'dddddddd-0000-0000-0000-000000000001', 'Pai', current_date, 'x');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'conta do portal não aprova cadastro');
end;
$$;

-- voluntário também não aprova; coordenação aprova, e só com autorização
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';
do $$
declare deu_erro boolean := false;
begin
  begin
    perform aprovar_pedido_de_cadastro(
      'dddddddd-0000-0000-0000-000000000001', 'Pai', current_date, 'x');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'voluntário não aprova cadastro');
end;
$$;

set "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';
do $$
declare deu_erro boolean := false;
begin
  begin
    perform aprovar_pedido_de_cadastro(
      'dddddddd-0000-0000-0000-000000000001', '', current_date, 'x');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'sem autorização do responsável não há aprovação');
end;
$$;

select aprovar_pedido_de_cadastro(
  'dddddddd-0000-0000-0000-000000000001', 'Pai Imaginário', current_date,
  'autorizacoes/dddddddd-0000-0000-0000-000000000001');

select espera(
  (select status = 'aprovado' and crianca_id is not null and decidido_por is not null
     from pedidos_de_cadastro where id = 'dddddddd-0000-0000-0000-000000000001'),
  'coordenação aprova e o cadastro é criado'
);

-- conta desativada perde o acesso
reset role;
-- quem desativa é o administrador, como no portal
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
update contas_portal set ativo = false where id = '44444444-4444-4444-4444-444444444444';
update perfis set ativo = false where id = '22222222-2222-2222-2222-222222222222';
set role authenticated;
set "request.jwt.claim.sub" = '44444444-4444-4444-4444-444444444444';
select espera((select count(*) from portal_minhas_criancas()) = 0, 'conta do portal desativada não vê nada');
set "request.jwt.claim.sub" = '22222222-2222-2222-2222-222222222222';
select espera(
  (select count(*) from criancas_dados_sensiveis) = 0
  and not e_coordenador_de_alguma_area(),
  'coordenador desativado perde o papel no banco'
);
reset role;
set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
update perfis set ativo = true where id = '22222222-2222-2222-2222-222222222222';

-- o caminho que deve funcionar: a família enxerga o que é dela
insert into crianca_atividades (crianca_id, atividade_id) values
  ('cccccccc-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002')
  on conflict do nothing;
insert into pontuacao_eventos (crianca_id, motivo_id, valor_aplicado, lancado_por)
values ('cccccccc-0000-0000-0000-000000000001',
        (select id from motivos_pontuacao where ativo limit 1), 0,
        '11111111-1111-1111-1111-111111111111');
update contas_portal set ativo = true where id = '44444444-4444-4444-4444-444444444444';

set role authenticated;
set "request.jwt.claim.sub" = '44444444-4444-4444-4444-444444444444';
select espera(
  (select count(*) from portal_extrato('cccccccc-0000-0000-0000-000000000001')) > 0,
  'responsável vê o extrato de quem está ligado à conta'
);
select espera(
  (select count(*) from portal_atividades('cccccccc-0000-0000-0000-000000000001')) > 0,
  'responsável vê as atividades de quem está ligado à conta'
);
reset role;

-- o formulário público e o aceite do convite usam o papel de serviço
insert into convites_portal (id, tipo, email, nome, token_hash, expira_em) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'responsavel', 'pai@exemplo.test',
   'Pai Fictício', 'hash-de-teste', now() + interval '7 days');
insert into convite_portal_criancas values
  ('eeeeeeee-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001');
insert into auth.users (id, email, raw_user_meta_data) values
  ('66666666-6666-6666-6666-666666666666', 'pai@exemplo.test', '{"conta":"portal"}');

set role service_role;
insert into pedidos_de_cadastro
  (nome_completo, data_nascimento, email, responsavel_nome, responsavel_telefone, origem_hash)
values ('Ana Inventada', '2012-02-02', 'ana@exemplo.test', 'Mãe Inventada', '(14) 90000-0002', 'x');
select espera(
  (select count(*) from pedidos_de_cadastro where origem_hash = 'x') = 1,
  'formulário público registra e conta pedidos'
);
select espera(
  (select count(*) from convites_portal c
     join convite_portal_criancas v on v.convite_id = c.id
    where c.token_hash = 'hash-de-teste') = 1,
  'aceite lê o convite do portal'
);
insert into contas_portal (id, tipo, nome, email)
values ('66666666-6666-6666-6666-666666666666', 'responsavel', 'Pai Fictício', 'pai@exemplo.test');
insert into conta_criancas values
  ('66666666-6666-6666-6666-666666666666', 'cccccccc-0000-0000-0000-000000000001');
update convites_portal set aceito_em = now() where token_hash = 'hash-de-teste';
insert into redefinicoes_senha (usuario_id, token_hash, expira_em)
values ('66666666-6666-6666-6666-666666666666', 'outro-hash', now() + interval '1 hour');
select espera(true, 'aceite cria a conta e ela consegue redefinir a senha');
reset role;

-- ------------------------------------------------------------ dois níveis
do $$
declare deu_erro boolean := false;
begin
  begin
    insert into areas (nome, parent_id, tipo)
    values ('Subárea', 'aaaaaaaa-0000-0000-0000-000000000001', 'area');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'área não entra dentro de área');

  deu_erro := false;
  begin
    insert into areas (nome, parent_id, tipo)
    values ('Turma', 'aaaaaaaa-0000-0000-0000-000000000002', 'atividade');
  exception when others then deu_erro := true;
  end;
  perform espera(deu_erro, 'nada entra dentro de atividade');
end;
$$;

\echo ''
-- ------------------------------------------------------------ uso de imagem
set role authenticated;
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';
do $$
begin
  insert into documentos_crianca (crianca_id, situacao, data)
  values ('cccccccc-0000-0000-0000-000000000001', 'enviada', current_date - 1);
  raise exception 'FALHOU: voluntário registrou documento';
exception when insufficient_privilege then
  raise notice 'ok    voluntário não registra autorização de imagem';
end $$;

set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
do $$
begin
  insert into documentos_crianca (crianca_id, situacao, responsavel_nome, data)
  values ('cccccccc-0000-0000-0000-000000000001', 'autorizada', 'Mãe Fictícia', current_date - 1);
  raise exception 'FALHOU: autorizada sem arquivo';
exception when check_violation then
  raise notice 'ok    autorização sem o termo assinado é recusada';
end $$;

insert into documentos_crianca (crianca_id, situacao, responsavel_nome, data, arquivo)
values ('cccccccc-0000-0000-0000-000000000001', 'autorizada', 'Mãe Fictícia',
        current_date - 1, 'imagem/teste');

set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from documentos_crianca) = 0,
  'voluntário não lê quem assinou nem o arquivo');
select espera(
  (select situacao from situacoes_de_imagem()
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001') = 'autorizada',
  'voluntário vê a situação do uso de imagem');

set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
insert into documentos_crianca (crianca_id, situacao, responsavel_nome, data)
values ('cccccccc-0000-0000-0000-000000000001', 'revogada', 'Mãe Fictícia', current_date - 1);
select espera(
  (select situacao from situacoes_de_imagem()
    where crianca_id = 'cccccccc-0000-0000-0000-000000000001') = 'revogada',
  'a revogação passa a valer');
select espera((select count(*) from documentos_crianca) = 2,
  'a autorização revogada continua registrada');

set "request.jwt.claim.sub" = '44444444-4444-4444-4444-444444444444';
select espera(
  (select situacao from portal_uso_de_imagem('cccccccc-0000-0000-0000-000000000001')) = 'revogada',
  'responsável vê a situação de quem está ligado à conta');
select espera((select count(*) from situacoes_de_imagem()) = 0,
  'conta do portal não vê a situação das outras crianças');
select espera((select count(*) from documentos_crianca) = 0,
  'conta do portal não lê os documentos');
reset role;

-- ------------------------------------------------------------ financeiro
set role authenticated;
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from fin_categorias) = 0, 'voluntário não lê o financeiro');
do $$
begin
  insert into fin_contas (nome) values ('Conta indevida');
  raise exception 'FALHOU: voluntário criou conta';
exception when insufficient_privilege then
  raise notice 'ok    voluntário não lança no financeiro';
end $$;
do $$
begin
  update perfis set financeiro = true where id = '33333333-3333-3333-3333-333333333333';
  raise exception 'FALHOU: liberou o próprio financeiro';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok    ninguém libera o financeiro para si';
end $$;

set "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111111';
update perfis set financeiro = true where id = '33333333-3333-3333-3333-333333333333';
set "request.jwt.claim.sub" = '33333333-3333-3333-3333-333333333333';

insert into fin_contas (id, nome, saldo_inicial) values
  ('f0000000-0000-0000-0000-000000000001', 'Banco', 100000),
  ('f0000000-0000-0000-0000-000000000002', 'Caixa', 0);
insert into fin_cartoes (id, nome, dia_fechamento, dia_vencimento) values
  ('f0000000-0000-0000-0000-000000000003', 'Cartão', 20, 5);
insert into fin_verbas (id, nome) values ('f0000000-0000-0000-0000-000000000004', 'Edital Fictício');

insert into fin_lancamentos (tipo, descricao, valor, data, vencimento, pago_em, conta_id, categoria_id, verba_id)
select 'receita', 'Repasse', 50000, '2026-03-10', '2026-03-10', '2026-03-10',
       'f0000000-0000-0000-0000-000000000001', id, 'f0000000-0000-0000-0000-000000000004'
  from fin_categorias where tipo = 'receita' limit 1;
-- compra depois do fechamento
insert into fin_lancamentos (id, tipo, descricao, valor, data, vencimento, cartao_id, categoria_id, verba_id)
select 'f0000000-0000-0000-0000-000000000005', 'despesa', 'Lanche', 3000, '2026-03-25', '2026-03-25',
       'f0000000-0000-0000-0000-000000000003', id, 'f0000000-0000-0000-0000-000000000004'
  from fin_categorias where tipo = 'despesa' limit 1;

select espera(
  (select fatura_mes = '2026-04-01' and vencimento = '2026-05-05' from fin_lancamentos
    where id = 'f0000000-0000-0000-0000-000000000005'),
  'compra depois do fechamento vai para a fatura seguinte');
select espera(
  (select saldo from fin_saldos() where conta_id = 'f0000000-0000-0000-0000-000000000001') = 150000,
  'compra no cartão não mexe no saldo antes de pagar a fatura');

select fin_pagar_fatura('f0000000-0000-0000-0000-000000000003', '2026-04-01',
                        'f0000000-0000-0000-0000-000000000001', '2026-05-05');
insert into fin_transferencias (de_conta_id, para_conta_id, valor, data) values
  ('f0000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 10000, '2026-05-06');
select espera(
  (select saldo from fin_saldos() where conta_id = 'f0000000-0000-0000-0000-000000000001') = 137000,
  'saldo soma receita, fatura paga e transferência');
select espera(
  (select recebido - gasto - comprometido from fin_resumo_de_verbas()
    where verba_id = 'f0000000-0000-0000-0000-000000000004') = 47000,
  'a verba mostra o que sobrou');

do $$
begin
  update fin_lancamentos set valor = 1 where id = 'f0000000-0000-0000-0000-000000000005';
  raise exception 'FALHOU: mudou fatura paga';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
  raise notice 'ok    lançamento de fatura paga não muda';
end $$;
do $$
begin
  delete from fin_lancamentos;
  raise exception 'FALHOU: apagou lançamento';
exception when insufficient_privilege then
  raise notice 'ok    lançamento não é apagado';
end $$;
do $$
begin
  insert into fin_lancamentos (tipo, descricao, valor, data, vencimento, categoria_id)
  select 'receita', 'Categoria trocada', 100, '2026-03-10', '2026-03-10', id
    from fin_categorias where tipo = 'despesa' limit 1;
  raise exception 'FALHOU: categoria de outro tipo';
exception when foreign_key_violation then
  raise notice 'ok    receita não usa categoria de despesa';
end $$;

set "request.jwt.claim.sub" = '44444444-4444-4444-4444-444444444444';
select espera(
  (select count(*) from fin_lancamentos) = 0 and (select count(*) from fin_extrato) = 0
    and (select count(*) from fin_saldos()) = 0,
  'conta do portal não alcança o financeiro');
reset role;

-- ----------------------------------------------------------------------------
-- Acampamentos: coordenação inscreve e autoriza, equipe vê e confere
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into acampamentos (id, nome, inicio, fim, vagas) values
  ('ac000000-0000-0000-0000-000000000001', 'Acampamento de teste', '2027-01-10', '2027-01-12', 1);
insert into acampamento_participantes (acampamento_id, crianca_id)
select 'ac000000-0000-0000-0000-000000000001', id from criancas order by id limit 1;
insert into acampamento_itens (id, acampamento_id, rotulo) values
  ('ac000000-0000-0000-0000-000000000002', 'ac000000-0000-0000-0000-000000000001', 'Ficha médica');
insert into documentos_crianca (crianca_id, tipo, situacao, responsavel_nome, data, acampamento_id)
select crianca_id, 'saida_acampamento', 'enviada', null, '2026-12-01', acampamento_id
  from acampamento_participantes;

do $$
begin
  insert into acampamento_participantes (acampamento_id, crianca_id)
  select 'ac000000-0000-0000-0000-000000000001', id from criancas order by id offset 1 limit 1;
  raise exception 'FALHOU: passou do número de vagas';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;

-- várias de uma vez também não furam o limite
insert into acampamentos (id, nome, inicio, fim, vagas) values
  ('ac000000-0000-0000-0000-000000000003', 'Segundo de teste', '2027-03-01', '2027-03-02', 1);
do $$
begin
  insert into acampamento_participantes (acampamento_id, crianca_id)
  select 'ac000000-0000-0000-0000-000000000003', id from criancas order by id limit 2;
  raise exception 'FALHOU: lote passou do número de vagas';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select espera(
  (select situacao from situacoes_de_acampamento('ac000000-0000-0000-0000-000000000001')) = 'enviada',
  'voluntário vê a situação da autorização');
select espera(
  (select count(*) from documentos_crianca) = 0,
  'voluntário não lê o documento');
insert into acampamento_marcas (item_id, crianca_id)
select 'ac000000-0000-0000-0000-000000000002', crianca_id from acampamento_participantes;
select espera((select count(*) from acampamento_marcas) = 1, 'voluntário confere item');

do $$
begin
  insert into acampamentos (nome, inicio, fim) values ('Outro', '2027-02-01', '2027-02-02');
  raise exception 'FALHOU: voluntário criou acampamento';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select espera((select count(*) from acampamentos) = 0, 'conta do portal não lê acampamento');
select espera(
  (select count(*) from situacoes_de_acampamento('ac000000-0000-0000-0000-000000000001')) = 0,
  'conta do portal não vê situação');

reset role;

-- ----------------------------------------------------------------------------
-- Boletim: só a coordenação lê e escreve
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select salvar_boletim(id, 2026, 1, '[{"materia":"Matemática","nota":75}]', 'boletim/antigo')
  from criancas order by id limit 1;
select salvar_boletim(id, 2026, 1, '[{"materia":"Português","nota":80}]')
  from criancas order by id limit 1;
select espera((select count(*) from boletins) = 1, 'o mesmo bimestre não duplica');
select espera(
  (select string_agg(materia, ',') from notas_escolares) = 'Português',
  'salvar de novo substitui as notas');
select espera((select arquivo from boletins) = 'boletim/antigo', 'sem foto nova, fica a anterior');

do $$
begin
  perform salvar_boletim(id, 2026, 2, '[{"materia":"Arte","nota":101}]') from criancas order by id limit 1;
  raise exception 'FALHOU: nota acima de dez';
exception when check_violation then null;
end $$;
select espera((select count(*) from boletins) = 1, 'nota inválida não deixa boletim pela metade');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from boletins) = 0, 'voluntário não lê boletim');
select espera((select count(*) from notas_escolares) = 0, 'voluntário não lê nota');
do $$
begin
  perform salvar_boletim(id, 2026, 3, '[]') from criancas order by id limit 1;
  raise exception 'FALHOU: voluntário lançou boletim';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select espera((select count(*) from boletins) = 0, 'conta do portal não lê boletim');
reset role;

-- ----------------------------------------------------------------------------
-- Famílias, moedas Fé e mercadinho
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into familias (id, nome) values ('fa000000-0000-0000-0000-000000000001', 'Família de Teste');
insert into familia_criancas (crianca_id, familia_id)
  select id, 'fa000000-0000-0000-0000-000000000001' from criancas order by id limit 1;
insert into produtos (id, nome, preco, estoque)
  values ('b0000000-0000-0000-0000-000000000001', 'Arroz', 1, 5);

do $$
declare
  antes integer;
begin
  select saldo into antes from saldos_das_familias;
  begin
    perform registrar_compra('fa000000-0000-0000-0000-000000000001',
      jsonb_build_array(jsonb_build_object('produto_id', 'b0000000-0000-0000-0000-000000000001',
        'quantidade', greatest(antes, 0) + 1)));
    raise exception 'FALHOU: comprou sem saldo ou estoque';
  exception when raise_exception then
    if sqlerrm like 'FALHOU%' then raise; end if;
  end;
end $$;
select espera((select count(*) from compras) = 0, 'compra recusada não deixa rastro');
select espera((select estoque from produtos) = 5, 'compra recusada não baixa estoque');

insert into motivos_pontuacao (id, rotulo, valor) values
  ('d0000000-0000-0000-0000-000000000001', 'Teste ganha', 1000),
  ('d0000000-0000-0000-0000-000000000002', 'Teste perde', -2000);
create temp table base as select saldo from saldos_das_familias;
insert into pontuacao_eventos (crianca_id, motivo_id, valor_aplicado, lancado_por)
  select crianca_id, 'd0000000-0000-0000-0000-000000000001', 0, auth.uid() from familia_criancas;
select registrar_compra('fa000000-0000-0000-0000-000000000001',
  '[{"produto_id":"b0000000-0000-0000-0000-000000000001","quantidade":2}]');
select espera((select saldo from saldos_das_familias) = (select saldo from base) + 998, 'compra desconta do saldo');
select espera((select estoque from produtos) = 3, 'compra baixa o estoque');

insert into pontuacao_eventos (crianca_id, motivo_id, valor_aplicado, lancado_por)
  select crianca_id, 'd0000000-0000-0000-0000-000000000002', 0, auth.uid() from familia_criancas;
select espera((select saldo from saldos_das_familias) = (select saldo from base) - 1002, 'ponto negativo desconta');
select espera((select saldo from saldos_das_familias) < 0, 'saldo pode ficar negativo');

do $$
begin
  insert into compras (familia_id, total) values ('fa000000-0000-0000-0000-000000000001', 1);
  raise exception 'FALHOU: compra gravada por fora da função';
exception when insufficient_privilege then null;
end $$;

select cancelar_compra(id) from compras;
select espera((select saldo from saldos_das_familias) = (select saldo from base) - 1000, 'cancelar devolve as moedas');
drop table base;
select espera((select estoque from produtos) = 5, 'cancelar devolve o estoque');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from familias) = 0, 'voluntário não lê família');
do $$
begin
  perform registrar_compra('fa000000-0000-0000-0000-000000000001', '[]');
  raise exception 'FALHOU: voluntário registrou compra';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select espera((select count(*) from familias) = 0, 'conta do portal não lê família');
reset role;

-- ----------------------------------------------------------------------------
-- Avisos: cada público vê só o seu
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into avisos (titulo, texto, publico) values
  ('Geral', 'x', 'todos'), ('Equipe', 'x', 'equipe'),
  ('Responsáveis', 'x', 'familias'), ('Jovens', 'x', 'adolescentes');
select espera(avisos_nao_lidos() = 0, 'quem escreveu não vê como novo');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from avisos) = 2, 'voluntário vê só os da equipe');
select espera(avisos_nao_lidos() = 2, 'conta os não lidos');
insert into avisos_lidos (aviso_id) select id from avisos where titulo = 'Geral';
select espera(avisos_nao_lidos() = 1, 'lido sai da conta');
do $$
begin
  insert into avisos (titulo, texto, publico) values ('n', 'x', 'todos');
  raise exception 'FALHOU: voluntário publicou aviso';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select espera((select count(*) from avisos) = 0, 'conta do portal não lê a tabela');
select espera((select count(*) from portal_avisos()) = 2, 'conta do portal vê o geral e o do seu tipo');
select espera(
  not exists (select 1 from portal_avisos() where titulo = 'Equipe'),
  'aviso da equipe não vai para o portal');
select portal_ler_aviso(aviso_id) from portal_avisos();
select portal_ler_aviso(aviso_id) from portal_avisos();
select espera((select bool_and(lido) from portal_avisos()), 'portal marca como lido, sem duplicar');
reset role;

-- ----------------------------------------------------------------------------
-- Vínculo e folha
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into vinculos_da_equipe values ('22222222-2222-2222-2222-222222222222', 'voluntario');
insert into fin_colaboradores (nome, salario, dia_pagamento) values ('Pessoa Fictícia', 150000, 5);
insert into fin_colaboradores (perfil_id, nome, salario, dia_pagamento)
  values ('22222222-2222-2222-2222-222222222222', 'Voluntária Fictícia', 100000, 5);
select espera(fin_gerar_folha('2026-03-20') = 1, 'voluntário não entra na folha');
select espera(fin_gerar_folha('2026-03-01') = 0, 'o mês não é lançado duas vezes');
select espera(
  (select count(*) from fin_folha f join fin_lancamentos l on l.id = f.lancamento_id
    where l.valor = 150000 and l.data = '2026-03-05' and l.pago_em is null) = 1,
  'a folha vira despesa a pagar');
update fin_lancamentos set excluido_em = now() where id in (select lancamento_id from fin_folha);
select espera(fin_gerar_folha('2026-03-01') = 1, 'lançamento excluído volta a ser gerado');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select espera((select count(*) from fin_colaboradores) = 0, 'coordenação não vê salário');
do $$
begin
  perform fin_gerar_folha('2026-04-01');
  raise exception 'FALHOU: gerou folha sem acesso';
exception when insufficient_privilege then null;
end $$;
do $$
begin
  insert into vinculos_da_equipe values ('33333333-3333-3333-3333-333333333333', 'remunerado');
  raise exception 'FALHOU: vínculo sem ser administrador';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ----------------------------------------------------------------------------
-- Extrato do banco e caixa do mês
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into fin_contas (id, nome, saldo_inicial) values
  ('c0000000-0000-0000-0000-00000000000a', 'Conta do contador A', 10000),
  ('c0000000-0000-0000-0000-00000000000b', 'Conta do contador B', 0);
insert into fin_lancamentos (tipo, descricao, valor, data, vencimento, pago_em, conta_id, categoria_id)
select x.tipo::tipo_de_lancamento, x.descricao, x.valor, x.dia, x.dia, x.dia,
       'c0000000-0000-0000-0000-00000000000a', c.id
  from (values
    ('receita', 'Mês anterior', 500, date '2027-04-30'),
    ('receita', 'Doação de maio', 2000, date '2027-05-10'),
    ('despesa', 'Compra de maio', 700, date '2027-05-31'),
    ('despesa', 'Mês seguinte', 100, date '2027-06-01')
  ) as x (tipo, descricao, valor, dia)
  join lateral (select id from fin_categorias where tipo = x.tipo::tipo_de_lancamento limit 1) c on true;
insert into fin_transferencias (de_conta_id, para_conta_id, valor, data) values
  ('c0000000-0000-0000-0000-00000000000a', 'c0000000-0000-0000-0000-00000000000b', 300, '2027-05-15');
select espera(
  (select (saldo_inicial, entradas, saidas, saldo_final) = (10500, 2000, 1000, 11500)
     from fin_caixa_do_mes('2027-05-20') where conta_id = 'c0000000-0000-0000-0000-00000000000a'),
  'caixa do mês fecha: inicial, entradas, saídas e final');
select espera(
  (select sum(total) from fin_categorias_no_caixa('2027-05-01')) = 2700,
  'categorias somam só o que se mexeu no mês');
insert into fin_extratos_bancarios (conta_id, mes, nome_arquivo, caminho)
  values ('c0000000-0000-0000-0000-00000000000a', '2027-05-01', 'maio.ofx', 'extratos/teste');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select espera((select count(*) from fin_extratos_bancarios) = 0, 'coordenação não vê extrato do banco');
do $$
begin
  insert into fin_extratos_bancarios (conta_id, mes, nome_arquivo, caminho)
    values ('c0000000-0000-0000-0000-00000000000a', '2027-05-01', 'x.pdf', 'extratos/x');
  raise exception 'FALHOU: enviou extrato sem acesso';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ----------------------------------------------------------------------------
-- Lançar pelo extrato
-- ----------------------------------------------------------------------------
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into fin_lancamentos (id, tipo, descricao, valor, data, vencimento, categoria_id)
  select 'e0000000-0000-0000-0000-000000000001', 'despesa', 'Em aberto', 900, '2027-07-01', '2027-07-01', id
    from fin_categorias where tipo = 'despesa' limit 1;
create temp table linhas as
  select jsonb_build_array(jsonb_build_object(
           'tipo', 'despesa', 'descricao', 'Do extrato', 'valor', 250, 'data', '2027-07-02',
           'categoria_id', id, 'importado_id', 'linha-1')) as novos,
         '[{"id":"e0000000-0000-0000-0000-000000000001","data":"2027-07-03","importado_id":"linha-2"}]'::jsonb as baixas
    from fin_categorias where tipo = 'despesa' limit 1;
select espera(
  (select fin_importar_extrato('c0000000-0000-0000-0000-00000000000a', novos, baixas) from linhas) = 2,
  'extrato cria o novo e dá baixa no que estava em aberto');
select espera(
  (select fin_importar_extrato('c0000000-0000-0000-0000-00000000000a', novos, baixas) from linhas) = 0,
  'o mesmo extrato não entra duas vezes');
select espera(
  (select pago_em from fin_lancamentos where id = 'e0000000-0000-0000-0000-000000000001') = '2027-07-03',
  'a baixa usa a data do extrato');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
do $$
begin
  perform fin_importar_extrato('c0000000-0000-0000-0000-00000000000a', '[]', '[]');
  raise exception 'FALHOU: importou extrato sem acesso';
exception when insufficient_privilege then null;
end $$;
reset role;

-- ----------------------------------------------------------------------------
-- Inscrição em atividade pelo portal
-- ----------------------------------------------------------------------------
insert into areas (id, nome, tipo) values ('e0000000-0000-0000-0000-000000000001', 'Área das inscrições', 'area');
insert into areas (id, nome, parent_id, tipo) values
  ('e0000000-0000-0000-0000-000000000002', 'Atividade aberta', 'e0000000-0000-0000-0000-000000000001', 'atividade'),
  ('e0000000-0000-0000-0000-000000000003', 'Só para adultos', 'e0000000-0000-0000-0000-000000000001', 'atividade');
insert into criancas (id, nome_completo, data_nascimento) values
  ('e1000000-0000-0000-0000-000000000001', 'Criança Da Conta', current_date - interval '10 years'),
  ('e1000000-0000-0000-0000-000000000002', 'Criança Alheia', current_date - interval '10 years');
insert into conta_criancas (conta_id, crianca_id) values
  ('44444444-4444-4444-4444-444444444444', 'e1000000-0000-0000-0000-000000000001');

set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into inscricao_aberta (atividade_id, vagas, idade_min, idade_max) values
  ('e0000000-0000-0000-0000-000000000002', 1, 6, 17),
  ('e0000000-0000-0000-0000-000000000003', null, 18, null);

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select espera(
  (select array_agg(atividade_nome) = array['Atividade aberta']
     from portal_inscricoes('e1000000-0000-0000-0000-000000000001')),
  'família vê só a atividade aberta para a idade');
select espera((select count(*) from portal_inscricoes('e1000000-0000-0000-0000-000000000002')) = 0,
  'família não consulta criança alheia');
do $$
begin
  perform portal_pedir_inscricao('e1000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002');
  raise exception 'FALHOU: pediu inscrição para criança alheia';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;
select portal_pedir_inscricao('e1000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002');
select portal_pedir_inscricao('e1000000-0000-0000-0000-000000000001', 'e0000000-0000-0000-0000-000000000002');
select espera((select count(*) from pedidos_de_inscricao) = 0, 'família não lê a tabela de pedidos');
select espera(
  (select situacao = 'pendente' from portal_inscricoes('e1000000-0000-0000-0000-000000000001')),
  'pedido fica aguardando a coordenação');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from pedidos_de_inscricao) = 0, 'voluntário não vê pedido');

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select espera((select count(*) from pedidos_de_inscricao) = 1, 'toque repetido não duplica o pedido');

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$
begin
  perform decidir_inscricao('00000000-0000-0000-0000-000000000000', true);
  raise exception 'FALHOU: família decidiu inscrição';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select decidir_inscricao(id, true) from pedidos_de_inscricao;
select espera(
  (select count(*) from crianca_atividades where atividade_id = 'e0000000-0000-0000-0000-000000000002') = 1,
  'aprovação inscreve a criança');
reset role;
insert into conta_criancas (conta_id, crianca_id) values
  ('44444444-4444-4444-4444-444444444444', 'e1000000-0000-0000-0000-000000000002');
set role authenticated;
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
do $$
begin
  perform portal_pedir_inscricao('e1000000-0000-0000-0000-000000000002', 'e0000000-0000-0000-0000-000000000002');
  raise exception 'FALHOU: pediu vaga em atividade lotada';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;
reset role;

-- Rateio, comprovante e planilha: só o financeiro.
set role authenticated;
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into fin_campanhas (id, nome) values ('ca000000-0000-0000-0000-000000000001', 'Campanha de teste');
insert into fin_lancamentos (id, tipo, descricao, valor, data, vencimento, categoria_id)
select 'fb000000-0000-0000-0000-000000000001', 'despesa', 'Rateada', 1000, '2026-03-10', '2026-03-10', id
  from fin_categorias where tipo = 'despesa' limit 1;

do $$
begin
  perform fin_ratear(array['fb000000-0000-0000-0000-000000000001'::uuid],
    '[{"lancamento_id":"fb000000-0000-0000-0000-000000000001","valor":999}]');
  raise exception 'FALHOU: rateio que não fecha foi aceito';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;

select fin_ratear(array['fb000000-0000-0000-0000-000000000001'::uuid],
  '[{"lancamento_id":"fb000000-0000-0000-0000-000000000001","campanha_id":"ca000000-0000-0000-0000-000000000001","valor":600},
    {"lancamento_id":"fb000000-0000-0000-0000-000000000001","valor":400}]');
select espera(
  (select count(*) = 2 and sum(valor) = 1000 from fin_por_centro
    where lancamento_id = 'fb000000-0000-0000-0000-000000000001'),
  'rateio divide o lançamento sem contar duas vezes');
update fin_lancamentos set valor = 1200 where id = 'fb000000-0000-0000-0000-000000000001';
select espera((select count(*) from fin_rateios) = 0, 'mudar o valor desfaz o rateio antigo');

select espera(fin_importar_planilha(
  '[{"tipo":"despesa","descricao":"Da planilha","valor":500,"data":"2026-03-01","categoria":"Categoria Nova",
     "parceiro":"Fornecedor Novo","importado_id":"planilha|a|1"}]') = 1, 'planilha importa');
select espera(fin_importar_planilha(
  '[{"tipo":"despesa","descricao":"Da planilha","valor":500,"data":"2026-03-01","categoria":"categoria nova",
     "importado_id":"planilha|a|1"}]') = 0, 'planilha não duplica');
select espera((select count(*) from fin_categorias where lower(nome) = 'categoria nova') = 1,
  'categoria da planilha criada uma vez');

set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
select espera((select count(*) from fin_por_centro) = 0, 'coordenação sem financeiro não vê centro de custo');
select espera((select count(*) from fin_campanhas) = 0, 'coordenação sem financeiro não vê campanha');
do $$
begin
  perform fin_importar_planilha('[]');
  raise exception 'FALHOU: importou planilha sem o financeiro';
exception when insufficient_privilege then null;
end $$;

-- Notificação: cada um guarda o próprio aparelho, e a lista de destinos é do servidor.
select push_assinar('https://fcm.googleapis.com/fcm/send/voluntario');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select push_assinar('https://web.push.apple.com/familia');
select espera((select count(*) from push_assinaturas) = 1, 'cada conta só vê o próprio aparelho');
do $$
begin
  perform push_assinar('https://exemplo.test/interno');
  raise exception 'FALHOU: endereço fora dos serviços de push';
exception when check_violation then null;
end $$;
do $$
begin
  perform push_destinos_do_pedido('e0000000-0000-0000-0000-000000000002');
  raise exception 'FALHOU: família listou aparelhos';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
insert into avisos (id, titulo, texto, publico)
values ('a5000000-0000-0000-0000-000000000001', 'Para famílias', 'Teste', 'familias');
reset role;
set role service_role;
select espera(
  (select array_agg(endpoint) = array['https://web.push.apple.com/familia']
     from push_destinos_do_aviso('a5000000-0000-0000-0000-000000000001')),
  'aviso para famílias só chega nas famílias');
reset role;

-- Portal das famílias: envio de autorização, notas, acampamentos e ajudas.
set role authenticated;
set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
do $$
begin
  perform portal_enviar_autorizacao(
    'b1000000-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001', 'Adolescente Fictício');
  raise exception 'FALHOU: adolescente autorizou o próprio uso de imagem';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select portal_enviar_autorizacao(
  'b1000000-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001', 'Responsável Fictícia');
select espera(
  (select status = 'pendente' from portal_envio_de_autorizacao('cccccccc-0000-0000-0000-000000000001')),
  'responsável vê o envio pendente');
select espera((select count(*) from envios_de_autorizacao) = 0, 'família não lê a tabela de envios');
select espera((select count(*) from familia_ajudas) = 0, 'família não lê as ajudas');
do $$
begin
  perform decidir_envio_de_autorizacao('b1000000-0000-0000-0000-000000000002', true);
  raise exception 'FALHOU: família aprovou o próprio envio';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select decidir_envio_de_autorizacao('b1000000-0000-0000-0000-000000000002', true);
select espera(
  (select count(*) from documentos_crianca
    where arquivo = 'imagem/b1000000-0000-0000-0000-000000000002' and situacao = 'autorizada') = 1,
  'aprovar o envio registra a autorização com o arquivo');
do $$
begin
  perform decidir_envio_de_autorizacao('b1000000-0000-0000-0000-000000000002', true);
  raise exception 'FALHOU: envio conferido duas vezes';
exception when raise_exception then
  if sqlerrm like 'FALHOU%' then raise; end if;
end $$;

set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select portal_enviar_autorizacao(
  'b1000000-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000001', 'Responsável Fictícia');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';
select decidir_envio_de_autorizacao('b1000000-0000-0000-0000-000000000003', false, 'Sem assinatura');
select espera(
  (select count(*) from documentos_crianca where arquivo = 'imagem/b1000000-0000-0000-0000-000000000003') = 0,
  'recusar o envio não grava autorização');
set request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';
select espera(
  (select status = 'recusado' and motivo = 'Sem assinatura'
     from portal_envio_de_autorizacao('cccccccc-0000-0000-0000-000000000001')),
  'responsável vê a recusa e o motivo');
set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

insert into familias (id, nome) values ('fa000000-0000-0000-0000-000000000009', 'Família da Ajuda');
insert into familia_ajudas (familia_id, descricao, data, moedas)
values ('fa000000-0000-0000-0000-000000000009', 'Mutirão', current_date, 30);
select espera(
  (select saldo = 30 from saldos_das_familias where familia_id = 'fa000000-0000-0000-0000-000000000009'),
  'ajuda soma moedas no saldo da família');

set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select espera((select count(*) from envios_de_autorizacao) = 0, 'voluntário não vê envio de autorização');
do $$
begin
  insert into familia_ajudas (familia_id, descricao, data, moedas)
  values ('fa000000-0000-0000-0000-000000000009', 'Indevida', current_date, 5);
  raise exception 'FALHOU: voluntário registrou ajuda';
exception when insufficient_privilege then null;
end $$;

set request.jwt.claim.sub = '55555555-5555-5555-5555-555555555555';
select espera(
  (select count(*) from portal_boletins('cccccccc-0000-0000-0000-000000000002')) = 0
  and (select count(*) from portal_acampamentos('cccccccc-0000-0000-0000-000000000002')) = 0,
  'portal não mostra notas nem acampamentos de outra criança');
reset role;

\echo 'Todos os testes passaram.'
