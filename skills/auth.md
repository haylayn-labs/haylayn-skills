# HAYLAYN Skill: JWT Authentication

## What it is

HAYLAYN Meridian Core ships a complete JWT auth system:
- Register + login with bcrypt password hashing
- Access tokens (15 min TTL) + refresh tokens (7 day TTL, SHA-256 stored)
- Refresh token rotation on every `/auth/refresh` call
- `JwtAuthGuard` to protect any endpoint
- `ExternalApiKeyGuard` for ops/service-to-service endpoints

---

## Endpoints

```
POST /auth/register    — Create user account
POST /auth/login       — Authenticate, receive token pair
POST /auth/refresh     — Rotate refresh token
POST /auth/logout      — Invalidate refresh token (requires Bearer token)
```

---

## AuthService Methods

```typescript
import { AuthService } from 'src/modules/auth/auth.service';

// Register
const user = await authService.register({ email, password });
// Returns: { id, email, createdAt }
// Throws: ConflictException if email taken, BadRequestException if invalid input

// Login
const tokens = await authService.login({ email, password });
// Returns: TokenPair

// Refresh
const tokens = await authService.refreshTokens({ refreshToken });
// Returns: TokenPair (old refresh token is invalidated)

// Logout
await authService.logout(userId);
// Returns: { message: 'Logged out' }
```

## TokenPair type

```typescript
{
  accessToken: string,    // JWT, 15 min
  refreshToken: string,   // opaque string, 7 days
  expiresIn: 900,         // seconds
  user: { id: string, email: string }
}
```

---

## Protecting endpoints with JwtAuthGuard

```typescript
import { UseGuards, Req } from '@nestjs/common';
import { JwtAuthGuard } from 'src/modules/auth/guards/jwt-auth.guard';
import { Request } from 'express';

type AuthRequest = Request & { user: { sub: string; email: string } };

@Post('deposit')
@UseGuards(JwtAuthGuard)
async deposit(@Req() req: AuthRequest, @Body() dto: any) {
  const userId = req.user.sub;  // JWT sub claim = user.id
  // ...
}
```

The guard reads `Authorization: Bearer <accessToken>` from the request header.
If missing or expired → 401 Unauthorized.

---

## ExternalApiKeyGuard (for service-to-service / ops endpoints)

Reads `X-API-Key` header, SHA-256 hashes it, looks up in `ExternalApiKey` table.

```typescript
import { UseGuards, Req } from '@nestjs/common';
import { ExternalApiKeyGuard, ExternalActor } from 'src/modules/external-api/external-api-key.guard';
import { Request } from 'express';

type ApiKeyRequest = Request & { externalActor: ExternalActor };
// ExternalActor: { tenantId: string, keyId: string, roles: string[] }

@Get('payments')
@UseGuards(ExternalApiKeyGuard)
listPayments(@Req() req: ApiKeyRequest) {
  const tenantId = req.externalActor.tenantId;
  // ...
}
```

Bootstrap the first API key via:
```bash
POST /api/v1/external-api/bootstrap
X-Bootstrap-Token: <EXTERNAL_API_BOOTSTRAP_TOKEN from .env>
Body: { "tenantId": "acme", "description": "ops key" }
```

---

## curl Examples

```bash
# Register
curl -X POST http://localhost:3001/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@acme.com","password":"Demo1234!"}'

# Login
TOKEN=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@acme.com","password":"Demo1234!"}' | jq -r .accessToken)

# Refresh
REFRESH=$(curl -s -X POST http://localhost:3001/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"dev@acme.com","password":"Demo1234!"}' | jq -r .refreshToken)

curl -X POST http://localhost:3001/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\":\"$REFRESH\"}"

# Logout
curl -X POST http://localhost:3001/auth/logout \
  -H "Authorization: Bearer $TOKEN"
```

---

## Prisma Models

```prisma
model User {
  id             String    @id @default(uuid())
  email          String    @unique
  passwordHash   String
  refreshToken   String?   // SHA-256 hash
  refreshTokenExpiresAt DateTime?
  createdAt      DateTime  @default(now())
}
```

---

## Validation Rules

- `email`: must be valid email format
- `password`: minimum 8 characters
- Duplicate email → 409 Conflict
