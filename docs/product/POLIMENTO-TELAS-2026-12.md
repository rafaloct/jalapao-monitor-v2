# Polimento das telas — dezembro de 2026

Levantamento feito em 16/12/2026 no Hub publicado (jalapao.triovia.org), em
celular (390–500 px), notebook (1440 px) e telão (1920 px). As capturas de antes
ficam fora do repositório, com a equipe do projeto.

Legenda: **feito** = neste PR · **proposto** = precisa de decisão ou de outro PR.

## Gestão (`/login`, `/painel`, `/pagamentos`)

- **feito** `/login` no mesmo visual do portal (fundo areia, cartão claro,
  botão terracota, alvos de 48 px), com volta para o Início, rodapé
  institucional e título de aba próprio ("Entrar no painel").
- **feito** Mensagens de erro do login em linguagem comum ("E-mail ou senha
  não conferem") no lugar de "Credenciais inválidas".
- **feito** Aviso no login para quem trabalha no posto: o registro é no app,
  com link para `/baixar`.
- **proposto** `/pagamentos` ainda usa o visual antigo; fica para depois do
  PR #285, que mexe no mesmo arquivo.
- **proposto** Só a aba Cockpit do `/painel` tem tela no Figma; desenhar as
  abas Capacidade, Fluxo, Registros, Governança e Tablets.

## Captação (app do posto, `/baixar`, adesão de atrativos)

- **feito** `/baixar` explica os três estados do aviso de envio ("Sync OK",
  "N pend.", "Offline") e que tocar nele envia na hora.
- **proposto** No app, trocar "Sync OK" / "N pend." por palavras do dia a dia
  ("Tudo enviado", "3 a enviar", "Sem sinal"). Muda o APK, então só entra numa
  versão nova do app, com o `/baixar` atualizado junto.
- **proposto** Mostrar a versão do app em `/baixar` (precisa da variável
  `APP_APK_VERSION` no Hub).

## Apresentação (portal `/`, telão `/tv`)

- **feito** Portal: o último cartão de perfil ocupa a linha inteira quando a
  quantidade é ímpar, sem buraco ao lado do "Telão da recepção".
- **feito** Título da aba do telão sem jargão: "Telão dos atrativos" no lugar
  de "Painel TV Kiosk".
- **proposto** Telão conta 38 locais e `/atrativos` conta 34 atrativos; há um
  fervedouro repetido ("Beija Flor" e "Beija-Flor") e Dunas, Serras e Pedra
  Furada aparecem como "Atrativo Cultural" (W10, W18). É cadastro, não tela.
- **proposto** Texto de carregamento do telão ("Sincronizando ocupação e
  fluxo…") fica para depois do PR #283, que mexe no mesmo arquivo.

## Turista (`/atrativos`, detalhe, `/fila`, `/guia`)

- **feito** Plural de verdade: "1 pessoa aguardando", "1 grupo, 1 pessoa",
  "1 grupo à frente", "Falta 1 grupo na sua frente" (antes "1 pessoas",
  "1 grupo(s)").
- **feito** Leitor de tela lê "0 banhistas" com espaço (antes "0banhistas").
- **proposto** O mapa de `/atrativos` tem visual próprio (bordas pretas,
  letras de máquina) e fica em português mesmo com EN/ES escolhido
  ("MAPA DO TERRITÓRIO", "Legenda", "Camadas"). Traduzir os rótulos do mapa e
  decidir se ele segue o visual do restante.
- **observado** O elemento vazio com papel de alerta em toda página é o aviso
  de mudança de rota do próprio Next.js, não um erro da tela (W17 encerrado).
