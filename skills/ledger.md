# HAYLAYN Skill: Double-Entry Ledger

## What it is

`LedgerService` is an immutable, double-entry accounting ledger.
Every financial operation produces a `JournalEntry` with balanced `JournalLine` records — debits always equal credits.
Entries can never be deleted or mutated. Reversals create new entries.

Injected via NestJS DI:
```typescript
import { LedgerService } from 'src/modules/ledger/ledger.service';
```

---

## Prisma Models

```
JournalEntry   — one entry per operation (externalRef unique per tenant)
JournalLine    — DEBIT or CREDIT lines attached to an entry
Account        — ledger account (userId + assetCode + type)
Asset          — asset registry (CLP, USD, USDC, etc.)
BusinessTx     — business-level wrapper that groups ledger entries
```

Account types:
- `USER_AVAILABLE` — spendable balance for a user
- `CLEARING` — platform holding account (in-flight funds)
- `FEES` — platform fee collection
- `SETTLEMENT_WALLET` — tenant Circle wallet account

---

## Methods

### postEntry

Posts a balanced journal entry. Throws if debits ≠ credits or if `externalRef` already exists.

```typescript
await ledger.postEntry({
  externalRef: 'dep-uuid-001',      // unique, idempotent key
  reasonCode: 'FIAT_DEPOSIT',       // optional label
  lines: [
    {
      accountId: clearingAccountId,
      direction: 'CREDIT',
      assetCode: 'CLP',
      amount: new Decimal('10000'),
    },
    {
      accountId: userAccountId,
      direction: 'DEBIT',
      assetCode: 'CLP',
      amount: new Decimal('10000'),
    },
  ],
}, tx);  // optional PrismaTransaction
```

Returns the created `JournalEntry` with lines.

### getAccountBalance

```typescript
const balance = await ledger.getAccountBalance(accountId, 'CLP', tx);
// Returns:
// {
//   accountId: string,
//   accountType: string,
//   assetCode: string,
//   debits: Decimal,
//   credits: Decimal,
//   rawBalance: Decimal,   // debits - credits
//   balance: Decimal,      // same as rawBalance
// }
```

### ensureUserWallet

Creates or retrieves a user ledger account. Safe to call repeatedly.

```typescript
const account = await ledger.ensureUserWallet({
  userId: 'user-uuid',
  assetCode: 'CLP',
  type: 'USER_AVAILABLE',   // optional, defaults to USER_AVAILABLE
}, tx);
// Returns: Account { id, userId, assetCode, type, ... }
```

### ensurePlatformAccount

Creates or retrieves a CLEARING or FEES platform account for an asset.

```typescript
const clearing = await ledger.ensurePlatformAccount({
  type: 'CLEARING',
  assetCode: 'CLP',
}, tx);
```

### listAccounts

```typescript
const accounts = await ledger.listAccounts({ userId: 'user-uuid', assetCode: 'CLP' });
// Returns Account[]
```

### reverseEntryByExternalRef

Reverses an existing journal entry idempotently. Creates a new entry with `rev:{externalRef}`.

```typescript
const reversed = await ledger.reverseEntryByExternalRef(
  'dep-uuid-001',
  { reasonCode: 'REVERSAL', meta: { reason: 'customer request' } },
  tx,
);
// Returns the new reversal JournalEntry
```

### getEntryByExternalRef

```typescript
const entry = await ledger.getEntryByExternalRef('dep-uuid-001', tx);
// Returns JournalEntry | null
```

### getLinesByBusinessTxId / getEntriesByBusinessTxId

```typescript
const lines = await ledger.getLinesByBusinessTxId(businessTxId);
const entries = await ledger.getEntriesByBusinessTxId(businessTxId);
```

---

## Deposit Pattern (CREDIT clearing → DEBIT user)

A fiat deposit credits the clearing account (external funds arriving) and debits the user wallet (user gains balance).

```typescript
// In a NestJS service:
const [clearing, userWallet] = await Promise.all([
  ledger.ensurePlatformAccount({ type: 'CLEARING', assetCode }, prisma),
  ledger.ensureUserWallet({ userId, assetCode }, prisma),
]);

await ledger.postEntry({
  externalRef: `dep-${externalRef}`,
  reasonCode: 'FIAT_DEPOSIT',
  lines: [
    { accountId: clearing.id, direction: 'CREDIT', assetCode, amount },
    { accountId: userWallet.id, direction: 'DEBIT', assetCode, amount },
  ],
}, prisma);
```

## Withdrawal Pattern (DEBIT user → CREDIT clearing)

```typescript
await ledger.postEntry({
  externalRef: `wdw-${externalRef}`,
  reasonCode: 'FIAT_WITHDRAWAL',
  lines: [
    { accountId: userWallet.id, direction: 'CREDIT', assetCode, amount },
    { accountId: clearing.id, direction: 'DEBIT', assetCode, amount },
  ],
}, prisma);
```

---

## Rules

1. Every `postEntry` call must have at least 2 lines.
2. Sum of DEBIT amounts must exactly equal sum of CREDIT amounts.
3. `externalRef` is unique per ledger — use it as an idempotency key.
4. Never delete entries — call `reverseEntryByExternalRef` instead.
5. All money amounts use `Decimal` (from `decimal.js` / Prisma `@db.Decimal`).

---

## Related: BusinessTx

Most operations create a `BusinessTx` that groups ledger entries at the business level:

```typescript
const bizTx = await prisma.businessTx.create({
  data: {
    tenantId,
    externalRef,
    type: 'FIAT_DEPOSIT',    // TxType enum: FIAT_DEPOSIT | FIAT_WITHDRAWAL | FX_CONVERSION | ONCHAIN_SETTLEMENT | P2P_TRANSFER | REVERSAL
    sourceAmount: amount,
    sourceAsset: assetCode,
    targetAsset: assetCode,   // required even when same as source
    status: 'COMPLETED',
  },
});
```
