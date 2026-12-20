# Autocadastro do atrativo (AUT-1)

Funil automatizado de captação: campanha aponta para `/cadastro-atrativo`
(Hub), o dono entra, reivindica/cria o perfil e assume a alimentação
depois de verificação mínima. Rafael em campo ou não, o funil recebe.

## Fluxo

1. **Conta** — Google OAuth2 do PocketBase quando o provedor estiver
   habilitado no PB (Admin → Settings → Auth providers → Google, com
   client id/secret do Google Cloud; gate do mantenedor, segredo fora do
   repo). Fallback já funcional: e-mail/senha em
   `POST /api/autocadastro/conta` (sessão em cookie httpOnly).
2. **Reivindicação** — `POST /api/autocadastro` autenticado:
   `claim_existing` (perfil já no guia) ou `create_new` (place nasce
   `pending`). Grava `place_claims` `pending` com WhatsApp, relação
   declarada, declaração de responsabilidade e flags anti-fraude
   (`email_unverified`, `duplicate_suspect` por nome normalizado).
   Conta já vinculada a outro place e reivindicação pendente duplicada
   são barradas. **Autocadastro nunca aprova sozinho** — é isso que
   impede roubo de perfil de atrativo já cadastrado.
3. **Verificação mínima** — equipe confirma pelo WhatsApp informado
   (quem é, relação com o local, flags). Sem documento nesta fatia;
   escalar prova só se houver disputa de perfil.
4. **Aprovação** — `POST /api/autocadastro/aprovar` (gestão): claim
   `approved`, place `active`, `users.place_id` vinculado e chave trial
   de 14 dias emitida (só hash no servidor; chave em claro volta uma vez
   para entregar ao dono). A partir daí o dono alimenta o perfil e usa
   o app com a chave, sem MDM.
5. **Dinheiro padrão** — checkout acumulado TrioVia gravado na
   reivindicação (`payout_method=triovia_checkout`), repasse
   7/15/30 dias a 2,5%/1,75%/1% à escolha do dono (padrão 30d).
   Seller Mercado Pago próprio é ato posterior.

## Gates que continuam humanos

- Habilitar provedor Google no PocketBase de cada ambiente (client
  id/secret) e aplicar a migration `1799300000` em staging/produção.
- Revisar/aprovar reivindicações (verificação pelo WhatsApp).
- Deploy: merge em `main` segue o fluxo normal; esta fatia não faz
  deploy de produção por si.
