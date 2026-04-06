# HAYLAYN Skill: Settlement Rail (Circle USDC)

## What it is

The Settlement Rail extension adds Circle USDC payouts to HAYLAYN Meridian Core.
Each tenant gets their own Circle wallet. Payouts debit the ledger and submit to Circle.
Smart routing decides fiat vs USDC per payment based on configurable rules.

Requires: `X-API-Key` header (ExternalApiKeyGuard). `tenantId` comes from the API key record.

Base path: `/settlement`

---

## Settlement Wallet

Each tenant must create one Circle wallet before initiating payments.

```bash
# Create wallet
POST /settlement/wallets
X-API-Key: $API_KEY
Body: { "description": "Acme main payout wallet" }

# Response:
{
  "id": "wallet-uuid",
  "tenantId": "acme",
  "circleWalletId": "1000123456",
  "description": "Acme main payout wallet",
  "createdAt": "2026-01-01T00:00:00.000Z"
}
```

The wallet also creates a `SETTLEMENT_WALLET` ledger account for fund tracking.

---

## Initiate Payment

```bash
POST /settlement/payments
X-API-Key: $API_KEY
Content-Type: application/json

{
  "sourceWalletId": "wallet-uuid",
  "destinationAddress": "0xRecipientAddress",
  "chain": "ETH",
  "amount": "100.00",
  "currency": "USD",
  "idempotencyKey": "payout-2026-01-15-001",
  "description": "January payout"
}
```

Response:
```json
{
  "id": "settlement-uuid",
  "tenantId": "acme",
  "status": "PENDING_CONFIRMATION",
  "circleTransferId": "circle-transfer-id",
  "amount": "100.00",
  "currency": "USD"
}
```

### Payment Flow (internal)

1. Verify `sourceWalletId` belongs to tenant
2. Check ledger balance ≥ amount (insufficient → 422)
3. Create `Settlement` record with status `INITIATED`
4. Post ledger entry: CREDIT settlement_wallet / DEBIT clearing (reserve funds)
5. Call `Circle.createTransfer()`
6. On success: update status → `PENDING_CONFIRMATION`
7. On failure: reverse ledger entry, mark `FAILED`, throw 422

Status lifecycle: `INITIATED` → `PENDING_CONFIRMATION` → `COMPLETED` (via webhook) or `FAILED`

---

## List / Get Payments

```bash
GET /settlement/payments
GET /settlement/payments/:id
X-API-Key: $API_KEY
```

---

## Smart Routing

Routing rules decide whether a payment uses fiat or USDC settlement.

```bash
# Create rule
POST /settlement/routing/rules
X-API-Key: $API_KEY
{
  "name": "High value → USDC",
  "currency": "USD",
  "minAmount": "1000",
  "rail": "USDC",
  "priority": 10
}

# Route a payment (dry-run decision)
POST /settlement/routing/route
X-API-Key: $API_KEY
{
  "amount": "5000",
  "currency": "USD",
  "destinationCountry": "US"
}
# Returns: { "rail": "USDC", "matchedRule": {...} }

# List rules
GET /settlement/routing/rules

# Update rule
PUT /settlement/routing/rules/:id

# Delete rule
DELETE /settlement/routing/rules/:id
```

---

## Health Check

```bash
GET /settlement/ping
X-API-Key: $API_KEY
# Returns: { "ok": true }
```

---

## Prisma Models

```prisma
model SettlementWallet {
  id              String  @id @default(uuid())
  tenantId        String
  circleWalletId  String  @unique
  description     String?
  // + relation to Settlement[]
}

model Settlement {
  id               String  @id @default(uuid())
  tenantId         String
  sourceWalletId   String
  destinationAddress String
  chain            String
  amount           Decimal
  currency         String
  status           SettlementStatus  // INITIATED | PENDING_CONFIRMATION | COMPLETED | FAILED
  circleTransferId String?
  idempotencyKey   String
  description      String?
  createdAt        DateTime
}

model RoutingRule {
  id          String   @id @default(uuid())
  tenantId    String
  name        String
  currency    String?
  minAmount   Decimal?
  maxAmount   Decimal?
  rail        String   // FIAT | USDC
  priority    Int
  active      Boolean  @default(true)
}
```

---

## Env Variables Required

```
CIRCLE_API_KEY=<your Circle API key>
CIRCLE_BASE_URL=https://api-sandbox.circle.com  # or production URL
```
