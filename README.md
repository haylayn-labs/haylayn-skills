# HAYLAYN Skills

> Teach your AI coding assistant to build payment infrastructure.

HAYLAYN Skills are context files that enable Claude Code, Cursor, and other
AI coding assistants to generate HAYLAYN Meridian integrations automatically.

## Quick Start

```bash
# Install all skills
npx haylayn-skills add all

# Or install specific skills
npx haylayn-skills add ledger
npx haylayn-skills add settlement
npx haylayn-skills add recon
```

This creates `.haylayn/skills/` in your project with markdown files that
your AI assistant reads automatically.

## Available Skills

| Skill | Description |
|-------|-------------|
| `ledger` | Double-entry immutable ledger — postEntry, balance, reversals |
| `auth` | JWT authentication — register, login, refresh, guards |
| `settlement` | Circle USDC settlement — wallets, payouts, smart routing |
| `recon` | Reconciliation engine — CSV import, matching, discrepancies |
| `idempotency` | Idempotency patterns — decorator, interceptor, replay |
| `full-stack` | Complete flow — register → deposit → FX → settle (with curls) |

## How It Works

1. Run `npx haylayn-skills add <skill>`
2. A `.haylayn/skills/<skill>.md` file is created in your project
3. When you ask Claude Code or Cursor to "add a deposit endpoint using HAYLAYN",
   it reads the skill file and generates correct code

## Example

```
You: "Create an idempotent deposit endpoint that posts to the ledger"

Claude Code reads .haylayn/skills/ledger.md and .haylayn/skills/idempotency.md,
then generates a correct NestJS controller with @Idempotent() decorator,
LedgerService.postEntry() call, and balanced DEBIT/CREDIT lines.
```

## Works With

- [Claude Code](https://claude.ai/code) by Anthropic
- [Cursor](https://cursor.sh)
- Any AI coding assistant that reads project files

## Get HAYLAYN Meridian

| Product | Price |
|---------|-------|
| [Meridian Core](https://haylayn.com) — NestJS + Prisma financial backend | $299 |
| [Settlement Rail](https://haylayn.com) — Circle USDC payouts + smart routing | $549 |
| [Recon Suite](https://haylayn.com) — Automated reconciliation engine | $799 |

## License

MIT — use freely in any project.

---

*Built by [HAYLAYN](https://haylayn.com) · Financial infrastructure for modern teams.*
