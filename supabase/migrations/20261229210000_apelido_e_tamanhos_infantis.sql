-- Apelido (como a equipe chama a criança) e tamanhos infantis de uniforme.
-- O apelido é cadastro básico e não aparece na página pública.
set lock_timeout = '10s';

alter table criancas
  add column apelido text check (length(trim(apelido)) between 1 and 40);

alter type tamanho_uniforme add value if not exists '4' before 'PP';
alter type tamanho_uniforme add value if not exists '6' before 'PP';
alter type tamanho_uniforme add value if not exists '8' before 'PP';
alter type tamanho_uniforme add value if not exists '10' before 'PP';
alter type tamanho_uniforme add value if not exists '12' before 'PP';
alter type tamanho_uniforme add value if not exists '14' before 'PP';
alter type tamanho_uniforme add value if not exists '16' before 'PP';
