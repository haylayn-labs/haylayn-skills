# HAYLAYN Skill: Idempotency

## What it is

HAYLAYN Meridian Core ships a request-level idempotency system.
Any endpoint decorated with `@Idempotent()` will:
1. On first request: execute normally, cache the response
2. On duplicate request (same `Idempotency-Key`): replay the cached response exactly — no re-execution
3. On conflict (same key, different payload): 409 Conflict

---

## How to make an endpoint idempotent

```typescript
import { Idempotent } from 'src/common/idempotency/idempotent.decorator';
import { UseGuards, Post, Body } from '@nestjs/common';
import { JwtAuthGuard } from 'src/modules/auth/guards/jwt-auth.guard';

@Post('deposit')
@UseGuards(JwtAuthGuard)
@Idempotent({ ttlSeconds: 86400 })   // cache for 24 hours
async deposit(@Body() dto: any) {
  // This handler runs only once per unique Idempotency-Key
  return { ok: true, tx: await this.banking.deposit(dto) };
}
```

The `IdempotencyInterceptor` is registered globally in `AppModule` — you don't need to add it per controller.

---

## Client Usage

Every idempotent request must include an `Idempotency-Key` header:

```bash
curl -X POST http://localhost:3001/banking/deposit \
  -H "Authorization: Bearer $TOKEN" \
  -H "Idempotency-Key: dep-2026-01-15-user123-001" \
  -H "Content-Type: application/json" \
  -d '{"userId":"user-uuid","assetCode":"CLP","amount":"10000","externalRef":"ext-001"}'
```

Key requirements:
- Minimum 8 characters
- Must be unique per (key + HTTP method + path) combination
- If same key + same payload: returns cached response
- If same key + different payload: 409 Conflict

---

## IdempotencyService (direct usage)

For non-HTTP flows (e.g. background jobs, webhooks):

```typescript
import { IdempotencyService } from 'src/common/idempotency/idempotency.service';

const result = await idempotency.checkOrCreate({
  key: 'webhook-evt-001',
  method: 'WEBHOOK',
  path: '/internal/webhook',
  requestBody: eventPayload,
  ttlSeconds: 86400,
});

if (result.kind === 'COMPLETED') {
  return JSON.parse(result.body);  // replay cached result
}
if (result.kind === 'IN_PROGRESS') {
  throw new ConflictException('Already processing');
}

// kind === 'NEW' — process normally
const response = await processWebhook(eventPayload);

await idempotency.complete({
  recordId: result.recordId,
  statusCode: 200,
  body: JSON.stringify(response),
});

return response;
```

### checkOrCreate return types

```typescript
{ kind: 'NEW', recordId: string }
{ kind: 'COMPLETED', statusCode: number, body: string, contentType: string }
{ kind: 'FAILED', statusCode: number, body: string, contentType: string }
{ kind: 'IN_PROGRESS' }
```

---

## Conflict Detection

The service hashes the request payload (SHA-256 of stable JSON — sorted keys) to detect mismatches.
If the same key is used with a different body → `ConflictException`.

```
idempotency_miss     — first time this key is seen
idempotency_hit      — cached response returned
idempotency_conflict — same key, different payload
idempotency_replay   — replaying cached response to client
idempotency_in_progress — request already in flight
```

---

## Prisma Model

```prisma
model IdempotencyRecord {
  id           String    @id @default(uuid())
  key          String
  method       String
  path         String
  requestHash  String    // SHA-256 of stable-stringified body
  status       String    // IN_PROGRESS | COMPLETED | FAILED
  responseCode Int?
  responseBody String?
  responseHdrs Json?
  expiresAt    DateTime
  createdAt    DateTime  @default(now())
  updatedAt    DateTime  @updatedAt

  @@unique([key, method, path])
}
```

---

## Default TTL

- Banking (deposit/withdraw/reversal): 24 hours (`ttlSeconds: 86400`)
- FX operations: configured per endpoint
- Minimum key length: 8 characters

---

## @Idempotent decorator options

```typescript
type IdempotencyOptions = {
  ttlSeconds?: number;  // default: 86400 (24h)
};

// Usage:
@Idempotent()                         // 24h TTL
@Idempotent({ ttlSeconds: 3600 })    // 1h TTL
```
