# HAYLAYN Skill: Full-Stack Payment Flow

## Complete end-to-end flow

This skill documents the full flow from user registration through ledger, FX, and settlement.
Use this when building a complete integration or onboarding flow.

---

## Prerequisites

```bash
# Start the stack
docker compose up -d
npm run dev
# API running at http://localhost:3001

# Bootstrap your API key (once)
curl -X POST http://localhost:3001/api/v1/external-api/bootstrap \
  -H "Content-Type: application/json" \
  -H "X-Bootstrap-Token: $EXTERNAL_API_BOOTSTRAP_TOKEN" \
  -d '{"tenantId":"acme","description":"ops key"}'
# → { "plainKey": "hylk_...", ... }
export API_KEY=hylk_...
```

---

## Step 1: Register a user

```bash
curl -s -X POST http://localhost:3001/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@acme.com","password":"Demo1234!"}' | jq .
# → { "id": "user-uuid", "email": "alice@acme.com", "createdAt": "..." }
```

---

## Step 2: Login → get tokens

```bash
TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@acme.com","password":"Demo1234!"}' | jq -r .accessToken)

REFRESH=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@acme.com","password":"Demo1234!"}' | jq -r .refreshToken)

USER_ID=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"alice@acme.com","password":"Demo1234!"}' | jq -r .user.id)
```

Token lifetime: `accessToken` = 15 min, `refreshToken` = 7 days.

---

## Step 3: Deposit funds (idempotent, JWT-guarded)

```bash
curl -s -X POST http://localhost:3001/banking/deposit \
  -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: dep-alice-001" \
  -H "Content-Type: application/json" \
  -d "{
    \"userId\": \"$USER_ID\",
    \"assetCode\": \"CLP\",
    \"amount\": \"500000\",
    \"externalRef\": \"bank-ref-001\"
  }" | jq .
# → { "ok": true, "tx": { "id": "...", "status": "COMPLETED", ... } }
```

Sending the same request again with the same `Idempotency-Key` returns the cached response — no double-deposit.

---

## Step 4: Check ledger balance

```bash
# List accounts for user
curl -s http://localhost:3001/api/v1/ledger/accounts?userId=$USER_ID \
  -H "X-API-Key: $API_KEY" | jq .

# Get balance for specific account
curl -s "http://localhost:3001/api/v1/ledger/accounts/$ACCOUNT_ID/balance" \
  -H "X-API-Key: $API_KEY" | jq .
# → { "accountId": "...", "balance": "500000", "assetCode": "CLP" }
```

Or in code:
```typescript
const balance = await ledgerService.getAccountBalance(accountId, 'CLP');
console.log(balance.balance.toString()); // "500000"
```

---

## Step 5: Get an FX quote (CLP → USD)

```bash
curl -s -X POST http://localhost:3001/fx/quote \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"userId\": \"$USER_ID\",
    \"fromAsset\": \"CLP\",
    \"toAsset\": \"USD\",
    \"amount\": \"100000\"
  }" | jq .
# → { "ok": true, "quote": { "id": "quote-uuid", "rate": "0.00108", "feeAmount": "...", "expiresAt": "..." } }
```

---

## Step 6: Execute FX trade

```bash
curl -s -X POST http://localhost:3001/fx/execute \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "{
    \"userId\": \"$USER_ID\",
    \"quoteId\": \"quote-uuid\",
    \"autoSettle\": true
  }" | jq .
# → { "ok": true, "trade": { "id": "trade-uuid", "status": "SETTLED" }, "refs": { "entryFrom": "...", "entryTo": "...", "entryFee": "..." } }
```

With `autoSettle: true` (default), the trade posts 3 ledger entries atomically:
- Entry A: DEBIT clearing_from / CREDIT user_from (debit CLP from user)
- Entry B: DEBIT user_to / CREDIT clearing_to (credit USD to user)
- Entry FEE: fee deduction if applicable

---

## Step 7: Initiate USDC settlement payout

```bash
# First, create a settlement wallet (once per tenant)
curl -s -X POST http://localhost:3001/settlement/wallets \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"description":"Acme main payout wallet"}' | jq .
# → { "id": "wallet-uuid", "circleWalletId": "1000...", ... }

# Initiate payout
curl -s -X POST http://localhost:3001/settlement/payments \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d "{
    \"sourceWalletId\": \"wallet-uuid\",
    \"destinationAddress\": \"0xRecipientAddress\",
    \"chain\": \"ETH\",
    \"amount\": \"100.00\",
    \"currency\": \"USD\",
    \"idempotencyKey\": \"payout-2026-01-15-001\"
  }" | jq .
# → { "id": "settlement-uuid", "status": "PENDING_CONFIRMATION", ... }
```

---

## Step 8: Verify via webhook (outbox)

Circle posts a webhook to your endpoint when the transfer is confirmed. HAYLAYN's outbox system handles reliable delivery with HMAC signature verification.

```bash
# Check outbox delivery status
curl -s http://localhost:3001/api/v1/ops/outbox \
  -H "X-API-Key: $API_KEY" | jq .
# → { "delivered": 5, "pending": 0, "failed": 0 }
```

Webhooks include `X-HAYLAYN-Signature: sha256=<hmac>` for verification.

---

## Step 9: Refresh tokens before expiry

```bash
curl -s -X POST http://localhost:3001/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$REFRESH\"}" | jq .
# → { "accessToken": "new-token", "refreshToken": "new-refresh", "expiresIn": 900 }
```

---

## Full NestJS Service Example

```typescript
// Example: deposit + ledger check in one service method
@Injectable()
export class PaymentService {
  constructor(
    private readonly ledger: LedgerService,
    private readonly prisma: PrismaService,
  ) {}

  async deposit(userId: string, assetCode: string, amount: Decimal, externalRef: string) {
    return this.prisma.$transaction(async (tx) => {
      // Ensure accounts exist
      const [clearing, userWallet] = await Promise.all([
        this.ledger.ensurePlatformAccount({ type: 'CLEARING', assetCode }, tx),
        this.ledger.ensureUserWallet({ userId, assetCode }, tx),
      ]);

      // Post balanced entry
      const entry = await this.ledger.postEntry({
        externalRef: `dep-${externalRef}`,
        reasonCode: 'FIAT_DEPOSIT',
        lines: [
          { accountId: clearing.id, direction: 'CREDIT', assetCode, amount },
          { accountId: userWallet.id, direction: 'DEBIT', assetCode, amount },
        ],
      }, tx);

      // Create BusinessTx record
      const bizTx = await tx.businessTx.create({
        data: {
          tenantId: userId,
          externalRef,
          type: 'FIAT_DEPOSIT',
          sourceAmount: amount,
          sourceAsset: assetCode,
          targetAsset: assetCode,
          status: 'COMPLETED',
        },
      });

      return { entry, bizTx };
    });
  }
}
```

---

## Module Map

| Feature | Guard | Base Path |
|---------|-------|-----------|
| Auth | None (public) | `/auth` |
| Banking (deposit/withdraw) | JwtAuthGuard | `/banking` |
| FX (quote/execute/reverse) | JwtAuthGuard | `/fx` |
| Settlement (wallets/payments) | ExternalApiKeyGuard | `/settlement` |
| Recon Suite | ExternalApiKeyGuard | `/api/v1/recon` |
| Ops/health/outbox | ExternalApiKeyGuard | `/api/v1/ops` |
