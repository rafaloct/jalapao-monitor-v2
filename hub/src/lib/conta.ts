/**
 * Conta pública da estadia `/conta/<token>` (FOL-01 inc. 5) — spec
 * `docs/contracts/folio.md` §9.
 *
 * Mesmo padrão de `/fila/<token>`: o token opaco é a credencial, a
 * projeção é sanitizada e este módulo é o ÚNICO caminho público. O
 * servidor nunca guarda o token em claro: o folio guarda
 * `account_token_verifier` = SHA-256 hex do token (emitido no tablet,
 * `FolioCommands.tokenVerifier`), e aqui comparamos o hash do token
 * apresentado. Token só existe em folio `kind=stay`; agência não tem
 * projeção pública. Revogação = folio terminal (settled/closed_unpaid/
 * transferred) ou TTL vencido — qualquer um dos dois responde
 * `not_found` genérico. LGPD-9: teto de 24h desde a emissão do token
 * vigente (`account_token_issued_at` — abertura ou reemissão do
 * operador, que revoga o anterior trocando o verificador), mesmo que
 * `account_token_expires_at` aponte mais longe. Legado sem
 * `issued_at` (ausente/vazio) só vale até `opened_at + 24h`;
 * `issued_at` presente mas inválido/futuro (além do skew de 5 min), ou legado sem
 * `opened_at` válido, é fail-closed (`not_found`).
 * (anti-enumeração, sem distinguir "não existe" de "revogado").
 *
 * Escrita: somente `order.place`/`order.cancel` do próprio folio,
 * `source=tourist_qr`, `session_id=null` (ator de serviço `svc_hub_conta`
 * — a conta de serviço do Hub, `PB_SERVICE_*`, escreve só esse
 * recorte de `meal_order` pela regra por e-mail exato da migration
 * `1798300000`, sem papel de operação de campo nas regras SEC-3).
 * O hóspede NUNCA informa preço nem rótulo do item: o preço nasce da
 * fonte server-side `menu_items` (PAY-5, por `place_id`), lida aqui —
 * item escolhido por `itemId` opaco ou, sem escolha, o item disponível
 * da categoria do serviço. Sem item precificado no cardápio do place,
 * o pedido é REJEITADO (`ORDER_PRICE_UNAVAILABLE`): preço antes do
 * consumo (Termos) e nunca preço do cliente (jantar a R$ 0).
 *
 * Nunca expõe: folio_ref, reservation_ref, account_token/verificador,
 * actor/device/session ids, guest_name/contact_phone, outros folios.
 */

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import pb from './pb';
import { rethrowIfUnavailable } from './fetch-opts';
import { dateBRTStr } from './tz';

/** Teto de vida do token self (LGPD-9): 24h desde a emissão. */
export const SELF_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** Tolerância p/ relógio do tablet levemente adiantado vs Hub. */
export const TOKEN_CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Token emitido no tablet: 2× traceId hex (32+32) — 256 bits. */
export const ACCOUNT_TOKEN_RE = /^[0-9a-f]{64}$/;

/** Cutoff default da spec (§1.6/§6.8) quando o place não configura. */
export const DEFAULT_MEAL_CUTOFF_LOCAL = '16:00';

export type MealService = 'dinner' | 'lunch' | 'breakfast';
export const MEAL_SERVICES: MealService[] = ['breakfast', 'lunch', 'dinner'];

export function isValidAccountToken(token: string | null | undefined): boolean {
  return !!token && ACCOUNT_TOKEN_RE.test(token.trim());
}

/** Verificador persistido no folio — mesmo algoritmo do tablet. */
export function accountTokenVerifier(token: string): string {
  return createHash('sha256').update(token.trim(), 'utf8').digest('hex');
}

function verifierMatches(token: string, verifier: string): boolean {
  const a = Buffer.from(accountTokenVerifier(token), 'utf8');
  const b = Buffer.from(verifier, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** `cutoff_at` derivado (§6.8): service_date + HH:mm BRT (UTC-3 fixo) → UTC. */
export function cutoffAtFor(serviceDate: string, mealCutoffLocal = DEFAULT_MEAL_CUTOFF_LOCAL): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(serviceDate)) return null;
  const m = /^(\d{2}):(\d{2})$/.exec(mealCutoffLocal);
  if (!m) return null;
  const [y, mo, d] = serviceDate.split('-').map(Number);
  const at = new Date(Date.UTC(y, mo - 1, d, Number(m[1]), Number(m[2])) + 3 * 3600_000);
  // Data civil inexistente (ex.: 2026-02-31) rola no Date.UTC — rejeita.
  return dateBRTStr(at) === serviceDate ? at : null;
}

// ── Registros crus (projeção mínima das collections) ────────────────────────

export interface FolioRecord {
  id: string;
  folio_ref: string;
  place_id: string;
  kind: string;
  reservation_ref?: string | null;
  room_label?: string | null;
  subfolios?: string[] | null;
  credit_limit_cents?: number | null;
  account_token_verifier?: string | null;
  /** Emissão do token vigente (abertura/reemissão) — âncora do teto
   * de 24h (LGPD-9). Ausente/vazio = legado pré-reemissão. */
  account_token_issued_at?: string | null;
  account_token_expires_at?: string | null;
  /** Abertura do folio — âncora só do token legado sem `issued_at`. */
  opened_at?: string | null;
  state: string;
}

export interface ChargeRecord {
  label: string;
  qty: number;
  amount_cents: number;
  service_date: string;
  subfolio_ref?: string | null;
  state: string;
}

export interface PaymentRecord {
  method_ref: string;
  amount_cents: number;
  refunded_amount_cents?: number | null;
  state: string;
}

export interface OrderRecord {
  id: string;
  order_ref: string;
  folio_ref: string;
  place_id: string;
  service: string;
  service_date: string;
  covers: number;
  item_label?: string | null;
  unit_amount_cents?: number | null;
  cutoff_at: string;
  state: string;
  source: string;
}

export interface MenuItemRecord {
  item_id: string;
  place_id: string;
  category: string;
  name: string;
  price_cents: number;
  is_available?: boolean | null;
  sort_order?: number | null;
}

export interface StayRecord {
  pax_qty?: number | null;
  status?: string | null;
}

// ── Projeção pública ────────────────────────────────────────────────────────

export interface ContaItem {
  label: string;
  qty: number;
  amountCents: number;
  serviceDate: string;
  subfolioRef: string | null;
}

export interface ContaOrder {
  /** Ref opaco do pedido — necessário p/ cancelar; não identifica hóspede. */
  orderRef: string;
  service: string;
  serviceDate: string;
  covers: number;
  itemLabel: string | null;
  unitAmountCents: number | null;
  state: string;
  cutoffAtIso: string;
}

export interface ContaView {
  status: 'open' | 'not_found';
  roomLabel: string | null;
  items: ContaItem[];
  /** Resumo de acertos: só método + valor (§9), sem detalhe de pagamento. */
  payments: { methodLabel: string; amountCents: number }[];
  balanceCents: number;
  orders: ContaOrder[];
  /** Teto de covers do canal público = pax da estadia (§4). */
  maxCovers: number | null;
  /** Janela de encomenda de hoje (service_date BRT corrente). */
  today: { serviceDate: string; cutoffAtIso: string; orderingOpen: boolean };
  updatedAtIso: string;
}

export type ContaErrorCode =
  | 'not_found'
  | 'ORDER_SERVICE_INVALID'
  | 'ORDER_COVERS_EXCEEDED'
  | 'ORDER_CUTOFF_PASSED'
  | 'STAY_NOT_IN_HOUSE'
  | 'CREDIT_LIMIT_EXCEEDED'
  | 'ORDER_PRICE_UNAVAILABLE'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_ALREADY_FULFILLED'
  | 'FOLIO_NOT_OPEN';

export class ContaError extends Error {
  constructor(
    public code: ContaErrorCode,
    public httpStatus: number,
  ) {
    super(code);
    // Target ES5 quebra instanceof em subclasse de Error sem isto.
    Object.setPrototypeOf(this, ContaError.prototype);
  }
}

// ── Fonte de dados (PocketBase) — injetável para testes ─────────────────────

export interface ContaDataSource {
  findFolioByVerifier(verifier: string): Promise<FolioRecord | null>;
  fetchCharges(folioRef: string): Promise<ChargeRecord[]>;
  fetchPayments(folioRef: string): Promise<PaymentRecord[]>;
  fetchOrders(folioRef: string): Promise<OrderRecord[]>;
  findOrder(orderRef: string): Promise<OrderRecord | null>;
  fetchStay(reservationRef: string): Promise<StayRecord | null>;
  fetchMealCutoffLocal(placeId: string): Promise<string | null>;
  fetchMenuItems(placeId: string): Promise<MenuItemRecord[]>;
  createOrder(record: Record<string, unknown>): Promise<OrderRecord>;
  updateOrder(id: string, patch: Record<string, unknown>): Promise<OrderRecord>;
}

function escapeFilter(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export const pocketbaseContaSource: ContaDataSource = {
  async findFolioByVerifier(verifier) {
    try {
      return await pb
        .collection('guest_folio')
        .getFirstListItem<FolioRecord>(`account_token_verifier = "${escapeFilter(verifier)}"`);
    } catch (err) {
      rethrowIfUnavailable(err, { strict: true });
      return null;
    }
  },
  fetchCharges(folioRef) {
    return pb.collection('folio_charge').getFullList<ChargeRecord>({
      filter: `folio_ref = "${escapeFilter(folioRef)}"`,
      sort: 'service_date,posted_at',
      fields: 'label,qty,amount_cents,service_date,subfolio_ref,state',
    });
  },
  async fetchPayments(folioRef) {
    try {
      return await pb.collection('payments').getFullList<PaymentRecord>({
        filter: `linked_ref = "${escapeFilter(folioRef)}"`,
        fields: 'method_ref,amount_cents,refunded_amount_cents,state',
      });
    } catch (err) {
      // Servidor sem a collection payments: saldo = só charges (o acerto
      // continua visível no tablet); indisponibilidade real sobe.
      rethrowIfUnavailable(err, { strict: true });
      return [];
    }
  },
  fetchOrders(folioRef) {
    return pb.collection('meal_order').getFullList<OrderRecord>({
      filter: `folio_ref = "${escapeFilter(folioRef)}"`,
      sort: 'service_date,placed_at',
    });
  },
  async findOrder(orderRef) {
    try {
      return await pb
        .collection('meal_order')
        .getFirstListItem<OrderRecord>(`order_ref = "${escapeFilter(orderRef)}"`);
    } catch (err) {
      rethrowIfUnavailable(err, { strict: true });
      return null;
    }
  },
  async fetchStay(reservationRef) {
    try {
      // Só pax/status: guest_name/contact_phone nunca saem da reserva.
      return await pb
        .collection('reservations')
        .getOne<StayRecord>(reservationRef, { fields: 'pax_qty,status' });
    } catch (err) {
      rethrowIfUnavailable(err, { strict: true });
      return null;
    }
  },
  async fetchMealCutoffLocal(placeId) {
    try {
      const place = await pb
        .collection('places')
        .getOne<{ meal_cutoff_local?: string | null }>(placeId, {
          fields: 'meal_cutoff_local',
        });
      return place.meal_cutoff_local || null;
    } catch {
      return null; // sem config legível → default da spec
    }
  },
  async fetchMenuItems(placeId) {
    try {
      return await pb.collection('menu_items').getFullList<MenuItemRecord>({
        filter: `place_id = "${escapeFilter(placeId)}" && is_available = true`,
        sort: 'sort_order',
        fields: 'item_id,place_id,category,name,price_cents,is_available,sort_order',
      });
    } catch (err) {
      rethrowIfUnavailable(err, { strict: true });
      return [];
    }
  },
  createOrder(record) {
    return pb.collection('meal_order').create<OrderRecord>(record);
  },
  updateOrder(id, patch) {
    return pb.collection('meal_order').update<OrderRecord>(id, patch);
  },
};

// ── Núcleo ──────────────────────────────────────────────────────────────────

/**
 * Resolve o token para o folio vigente ou `null` (genérico): formato,
 * verificador, `kind=stay`, estado `open` e TTL — revogação por desfecho
 * e expiração são indistinguíveis de token inexistente (§9).
 */
export async function resolveFolio(
  token: string | null | undefined,
  source: ContaDataSource,
  now: Date,
): Promise<FolioRecord | null> {
  if (!isValidAccountToken(token)) return null;
  const folio = await source.findFolioByVerifier(accountTokenVerifier(token!));
  if (!folio) return null;
  if (!folio.account_token_verifier || !verifierMatches(token!, folio.account_token_verifier)) {
    return null;
  }
  if (folio.kind !== 'stay' || folio.state !== 'open') return null;
  const expires = folio.account_token_expires_at
    ? Date.parse(folio.account_token_expires_at.replace(' ', 'T'))
    : NaN;
  if (!Number.isFinite(expires) || expires <= now.getTime()) return null;
  // Teto LGPD-9: 24h desde a emissão do token vigente, ainda que o
  // expires_at (legado de 7 dias ou adulterado) esteja no futuro.
  const issuedRaw = folio.account_token_issued_at?.trim();
  if (issuedRaw) {
    // Reemitido (ou abertura nova): a âncora é issued_at. Presente mas
    // inválido ou no futuro não prova idade → fail-closed, sem cair
    // para o opened_at (que ressuscitaria token já revogado/vencido).
    const issued = Date.parse(issuedRaw.replace(' ', 'T'));
    if (
      !Number.isFinite(issued) ||
      issued > now.getTime() + TOKEN_CLOCK_SKEW_MS ||
      issued + SELF_TOKEN_MAX_AGE_MS <= now.getTime()
    ) {
      return null;
    }
    return folio;
  }
  // Legado sem issued_at: só até opened_at + 24h. opened_at
  // ausente/inválido/futuro não prova idade → fail-closed.
  const opened = folio.opened_at
    ? Date.parse(folio.opened_at.replace(' ', 'T'))
    : NaN;
  if (
    !Number.isFinite(opened) ||
    opened > now.getTime() + TOKEN_CLOCK_SKEW_MS ||
    opened + SELF_TOKEN_MAX_AGE_MS <= now.getTime()
  ) {
    return null;
  }
  return folio;
}

/** Saldo derivado (§1.3): charges posted − payments settled líquidos. */
export function balanceCents(charges: ChargeRecord[], payments: PaymentRecord[]): number {
  const debits = charges
    .filter((c) => c.state === 'posted')
    .reduce((s, c) => s + (c.amount_cents || 0), 0);
  const credits = payments
    .filter((p) => p.state === 'settled')
    .reduce((s, p) => s + (p.amount_cents || 0) - (p.refunded_amount_cents || 0), 0);
  return debits - credits;
}

function toContaOrder(o: OrderRecord): ContaOrder {
  return {
    orderRef: o.order_ref,
    service: o.service,
    serviceDate: o.service_date,
    covers: o.covers,
    itemLabel: o.item_label || null,
    unitAmountCents: o.unit_amount_cents ?? null,
    state: o.state,
    cutoffAtIso: new Date(o.cutoff_at.replace(' ', 'T')).toISOString(),
  };
}

export async function resolveConta(
  token: string | null | undefined,
  source: ContaDataSource = pocketbaseContaSource,
  now: Date = new Date(),
): Promise<ContaView> {
  const todayKey = dateBRTStr(now);
  const empty: ContaView = {
    status: 'not_found',
    roomLabel: null,
    items: [],
    payments: [],
    balanceCents: 0,
    orders: [],
    maxCovers: null,
    today: {
      serviceDate: todayKey,
      cutoffAtIso: cutoffAtFor(todayKey)!.toISOString(),
      orderingOpen: false,
    },
    updatedAtIso: now.toISOString(),
  };
  const folio = await resolveFolio(token, source, now);
  if (!folio) return empty;

  const [charges, payments, orders, stay, cutoffLocal] = await Promise.all([
    source.fetchCharges(folio.folio_ref),
    source.fetchPayments(folio.folio_ref),
    source.fetchOrders(folio.folio_ref),
    folio.reservation_ref ? source.fetchStay(folio.reservation_ref) : Promise.resolve(null),
    source.fetchMealCutoffLocal(folio.place_id),
  ]);
  const cutoffAt = cutoffAtFor(todayKey, cutoffLocal || DEFAULT_MEAL_CUTOFF_LOCAL)!;

  return {
    status: 'open',
    roomLabel: folio.room_label || null,
    items: charges
      .filter((c) => c.state === 'posted')
      .map((c) => ({
        label: c.label,
        qty: c.qty,
        amountCents: c.amount_cents,
        serviceDate: c.service_date,
        subfolioRef: c.subfolio_ref || null,
      })),
    payments: payments
      .filter((p) => p.state === 'settled')
      .map((p) => ({
        methodLabel: p.method_ref,
        amountCents: (p.amount_cents || 0) - (p.refunded_amount_cents || 0),
      })),
    balanceCents: balanceCents(charges, payments),
    orders: orders.map(toContaOrder),
    maxCovers: stay?.pax_qty ?? null,
    today: {
      serviceDate: todayKey,
      cutoffAtIso: cutoffAt.toISOString(),
      orderingOpen: now < cutoffAt && stay?.status === 'no_local',
    },
    updatedAtIso: now.toISOString(),
  };
}

export interface PlaceOrderInput {
  service: string;
  covers: number;
  serviceDate?: string | null;
  notes?: string | null;
  /** Item do cardápio escolhido (id opaco); preço/rótulo vêm do servidor. */
  itemId?: string | null;
  idempotencyKey?: string | null;
}

const GENERATED_REF = /^[a-z]{3}_[a-z0-9]{11}$/;
const POCKETBASE_ID = /^[a-z0-9]{15}$/;

function fnv1aHex(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/**
 * Id do record PocketBase (`^[a-z0-9]{15}$`) para um ref do folio.
 * O PB 0.40.6 recusa `id = "ord_..."` (400 validation_invalid_format),
 * então o ref segue `ord_*` no domínio e só o `id` é derivado — mesma
 * regra do tablet (`lib/services/folio/folio_record_id.dart`), para o
 * `SyncService` do tablet achar o pedido ao confirmar/servir/cancelar:
 * ref gerado (`xxx_` + 11) → `0` + ref sem underscore; id já válido
 * passa direto; outro ref → prefixo legível + FNV-1a do ref.
 */
export function folioRecordId(ref: string): string {
  if (POCKETBASE_ID.test(ref)) return ref;
  if (GENERATED_REF.test(ref)) return `0${ref.replace(/_/g, '')}`;
  const stripped = ref.toLowerCase().replace(/[^a-z0-9]/g, '');
  const prefix = (stripped || 'folio').padEnd(7, '0');
  return `${prefix.slice(0, 7)}${fnv1aHex(ref)}`;
}

/** `ord_` + 11 chars — ref do domínio; o id do record vem de `folioRecordId`. */
function newOrderRef(idempotencyKey?: string | null): string {
  if (idempotencyKey) {
    const h = createHash('sha256').update(idempotencyKey, 'utf8').digest('hex');
    return `ord_${h.slice(0, 11)}`;
  }
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = randomBytes(11);
  return `ord_${Array.from(bytes).map((b) => chars[b % chars.length]).join('')}`;
}

const SERVICE_CATEGORY_ALIASES: Record<MealService, string[]> = {
  dinner: ['dinner', 'jantar'],
  lunch: ['lunch', 'almoco', 'almoço'],
  breakfast: ['breakfast', 'cafe', 'café', 'cafe_da_manha', 'café da manhã'],
};

/**
 * Preço server-side: item do `menu_items` do place, disponível e com
 * `price_cents` inteiro > 0. Com `itemId`, exige esse item; sem, o
 * primeiro (sort_order) da categoria do serviço. `null` = sem preço.
 */
export function resolveMenuPrice(
  items: MenuItemRecord[],
  service: MealService,
  itemId?: string | null,
): MenuItemRecord | null {
  const priced = items.filter(
    (i) => i.is_available !== false && Number.isInteger(i.price_cents) && i.price_cents > 0,
  );
  if (itemId) return priced.find((i) => i.item_id === itemId) ?? null;
  const aliases = SERVICE_CATEGORY_ALIASES[service];
  return priced.find((i) => aliases.includes((i.category || '').trim().toLowerCase())) ?? null;
}

/**
 * `order.place` do canal público (§6.7/§9): folio open kind=stay, estadia
 * `no_local`, covers ≤ pax_qty, antes do cutoff, preço do cardápio
 * server-side (`menu_items`) e teto de crédito sobre o saldo projetado
 * já incluindo covers × preço. Replay com a mesma idempotencyKey devolve o pedido já
 * criado, nunca duplica.
 */
export async function placeContaOrder(
  token: string | null | undefined,
  input: PlaceOrderInput,
  source: ContaDataSource = pocketbaseContaSource,
  now: Date = new Date(),
): Promise<ContaOrder> {
  const folio = await resolveFolio(token, source, now);
  if (!folio) throw new ContaError('not_found', 404);
  if (!MEAL_SERVICES.includes(input.service as MealService)) {
    throw new ContaError('ORDER_SERVICE_INVALID', 422);
  }
  if (!Number.isInteger(input.covers) || input.covers < 1) {
    throw new ContaError('ORDER_SERVICE_INVALID', 422);
  }
  const serviceDate = input.serviceDate || dateBRTStr(now);
  const cutoffLocal = (await source.fetchMealCutoffLocal(folio.place_id)) || DEFAULT_MEAL_CUTOFF_LOCAL;
  const cutoffAt = cutoffAtFor(serviceDate, cutoffLocal);
  if (!cutoffAt) throw new ContaError('ORDER_SERVICE_INVALID', 422);

  const orderRef = newOrderRef(
    input.idempotencyKey ? `${folio.folio_ref}:${input.idempotencyKey}` : null,
  );
  if (input.idempotencyKey) {
    const existing = await source.findOrder(orderRef);
    if (existing && existing.folio_ref === folio.folio_ref) return toContaOrder(existing);
  }

  const stay = folio.reservation_ref ? await source.fetchStay(folio.reservation_ref) : null;
  if (!stay || stay.status !== 'no_local') throw new ContaError('STAY_NOT_IN_HOUSE', 409);
  if (stay.pax_qty == null || input.covers > stay.pax_qty) {
    throw new ContaError('ORDER_COVERS_EXCEEDED', 422);
  }
  if (now >= cutoffAt) throw new ContaError('ORDER_CUTOFF_PASSED', 409);

  const menuItem = resolveMenuPrice(
    await source.fetchMenuItems(folio.place_id),
    input.service as MealService,
    input.itemId,
  );
  if (!menuItem) throw new ContaError('ORDER_PRICE_UNAVAILABLE', 409);

  if (folio.credit_limit_cents != null) {
    const [charges, payments] = await Promise.all([
      source.fetchCharges(folio.folio_ref),
      source.fetchPayments(folio.folio_ref),
    ]);
    if (balanceCents(charges, payments) + input.covers * menuItem.price_cents > folio.credit_limit_cents) {
      throw new ContaError('CREDIT_LIMIT_EXCEEDED', 409);
    }
  }

  const notes = (input.notes || '').trim().slice(0, 200);
  let created: OrderRecord;
  try {
    created = await source.createOrder({
      id: folioRecordId(orderRef),
      order_ref: orderRef,
      folio_ref: folio.folio_ref,
      place_id: folio.place_id,
      session_id: '',
      service: input.service,
      service_date: serviceDate,
      covers: input.covers,
      item_label: menuItem.name.slice(0, 80),
      unit_amount_cents: menuItem.price_cents,
      cutoff_at: cutoffAt.toISOString(),
      notes,
      source: 'tourist_qr',
      state: 'placed',
      placed_at: now.toISOString(),
    });
  } catch (err) {
    // Corrida de replay: outra requisição com a mesma idempotencyKey
    // criou o pedido entre o findOrder e o create (id duplicado no PB).
    // Devolve o existente em vez de 503 — idempotência de verdade.
    if (input.idempotencyKey) {
      const existing = await source.findOrder(orderRef).catch(() => null);
      if (existing && existing.folio_ref === folio.folio_ref) {
        return toContaOrder(existing);
      }
    }
    throw err;
  }
  return toContaOrder(created);
}

/**
 * `order.cancel` do canal público (§6.8): só pedido do próprio folio,
 * `placed|confirmed` → `cancelled`. Já cancelado é replay seguro;
 * `fulfilled` não cancela (caminho é `charge.void` pelo operador).
 * O motivo não tem campo na collection (mesma decisão do inc. 3).
 */
export async function cancelContaOrder(
  token: string | null | undefined,
  orderRef: string,
  source: ContaDataSource = pocketbaseContaSource,
  now: Date = new Date(),
): Promise<ContaOrder> {
  const folio = await resolveFolio(token, source, now);
  if (!folio) throw new ContaError('not_found', 404);
  const order = await source.findOrder(orderRef);
  // Pedido de outro folio é indistinguível de inexistente (escopo do token).
  if (!order || order.folio_ref !== folio.folio_ref) {
    throw new ContaError('ORDER_NOT_FOUND', 404);
  }
  if (order.state === 'cancelled') return toContaOrder(order);
  if (order.state === 'fulfilled') throw new ContaError('ORDER_ALREADY_FULFILLED', 409);
  // Cancelamento sem custo pelo canal público só até o cutoff (Termos
  // item 3); depois dele a cozinha já contou os covers e o cancelamento
  // é decisão do operador (política informada), não do link do hóspede.
  const cutoffAt = Date.parse(order.cutoff_at.replace(' ', 'T'));
  if (Number.isFinite(cutoffAt) && now.getTime() >= cutoffAt) {
    throw new ContaError('ORDER_CUTOFF_PASSED', 409);
  }
  const updated = await source.updateOrder(order.id, {
    state: 'cancelled',
    cancelled_at: now.toISOString(),
  });
  return toContaOrder(updated);
}
