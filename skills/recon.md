# HAYLAYN Skill: Recon Suite

## What it is

Recon Suite automates reconciliation between your internal ledger (`BusinessTx`) and external sources (bank CSVs, processor exports).

3-phase matching pipeline:
1. **Exact match** — `externalRef === sourceRef` (case-insensitive), confidence 1.0
2. **Fuzzy match** — scored on amount ± tolerance, date ± window, currency, counterparty. Min confidence 0.7
3. **Discrepancy generation** — anything unmatched becomes a typed discrepancy

Requires: `X-API-Key` header (ExternalApiKeyGuard). `tenantId` from API key.

Base path: `/api/v1/recon`

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/recon/jobs` | Create reconciliation job |
| GET | `/recon/jobs` | List jobs |
| GET | `/recon/jobs/:id` | Job detail + live stats |
| POST | `/recon/jobs/:id/run` | Run matching engine |
| POST | `/recon/import/csv` | Import external transactions from CSV |
| POST | `/recon/import/config` | Save column mapping config |
| GET | `/recon/import/config` | Get saved config |
| GET | `/recon/matches` | List matches (filter by jobId, type) |
| GET | `/recon/discrepancies` | List discrepancies (filter by jobId, resolution) |
| GET | `/recon/discrepancies/:id` | Discrepancy detail |
| POST | `/recon/discrepancies/:id/resolve` | Resolve discrepancy |
| POST | `/recon/rules` | Create matching rule |
| GET | `/recon/rules` | List rules |
| PUT | `/recon/rules/:id` | Update rule |
| DELETE | `/recon/rules/:id` | Delete rule |

---

## Step-by-step Reconciliation

### 1. Create a Job

```bash
POST /api/v1/recon/jobs
X-API-Key: $API_KEY
{
  "sourceType": "csv",
  "startDate": "2026-01-01T00:00:00.000Z",
  "endDate": "2026-01-31T23:59:59.000Z"
}
# → { "id": "job-uuid", "status": "PENDING", ... }
```

### 2. Import CSV

```bash
POST /api/v1/recon/import/csv
X-API-Key: $API_KEY
{
  "reconJobId": "job-uuid",
  "csvContent": "ref,amount,currency,date\nTXN-001,100.00,USD,2026-01-15",
  "columnMap": {
    "sourceRef": "ref",
    "amount": "amount",
    "currency": "currency",
    "date": "date"
  }
}
# → { "imported": 1, "errors": [] }
```

Optional column map keys: `sourceRef`, `amount`, `currency`, `date`, `counterparty`, `description`

### 3. Run Matching Engine

```bash
POST /api/v1/recon/jobs/job-uuid/run
X-API-Key: $API_KEY
# → { "status": "COMPLETED", "stats": { "exactMatches": 1, "fuzzyMatches": 0, "discrepancies": 0, ... } }
```

Job transitions: `PENDING` → `RUNNING` → `COMPLETED` or `FAILED`

Running a `COMPLETED` job returns 400.

### 4. View Matches

```bash
GET /api/v1/recon/matches?jobId=job-uuid&limit=50&offset=0
X-API-Key: $API_KEY
# → [{ matchType: "EXACT", confidence: 1.0, internalTxId, externalTxId, ... }]
```

Filter by type: `?matchType=EXACT` or `?matchType=FUZZY`

### 5. View Discrepancies

```bash
GET /api/v1/recon/discrepancies?reconJobId=job-uuid&resolution=UNRESOLVED
X-API-Key: $API_KEY
```

### 6. Resolve Discrepancy

```bash
POST /api/v1/recon/discrepancies/:id/resolve
X-API-Key: $API_KEY
{
  "resolution": "MATCHED_MANUALLY",
  "note": "Confirmed with bank statement"
}
```

Resolution values: `MATCHED_MANUALLY` | `IGNORED` | `ADJUSTED` | `INVESTIGATED`

---

## Discrepancy Types

| Type | Meaning |
|------|---------|
| `MISSING_INTERNAL` | In bank CSV, not in ledger |
| `MISSING_EXTERNAL` | In ledger, not in bank CSV |
| `AMOUNT_MISMATCH` | Match found but amounts differ beyond tolerance |
| `DATE_MISMATCH` | Match found but dates differ beyond tolerance |
| `DUPLICATE` | Same reference appears more than once |

---

## Matching Rules (per-tenant tolerances)

```bash
POST /api/v1/recon/rules
X-API-Key: $API_KEY
{
  "name": "Bank CSV rule",
  "sourceType": "csv",
  "matchFields": ["amount", "date", "currency"],
  "amountTolerance": "0.01",    // 1%
  "dateTolerance": 2,           // days
  "priority": 10
}
```

---

## Fuzzy Scoring

| Signal | Exact match | Within tolerance |
|--------|-------------|-----------------|
| Amount | +0.5 | +0.4 |
| Date | +0.4 | +0.3 |
| Currency | +0.1 | — |
| Counterparty | +0.1 | — |

Minimum passing score: **0.7**

---

## Prisma Models

```prisma
model ReconJob           // id, tenantId, status, sourceType, startDate, endDate, stats
model ExternalTransaction // id, reconJobId, sourceRef, amount, currency, date, matchStatus
model ReconMatch         // id, reconJobId, internalTxId, externalTxId, matchType, confidence
model ReconDiscrepancy   // id, reconJobId, tenantId, type, resolution, resolvedBy, resolvedNote
model ReconRule          // id, tenantId, sourceType, matchFields, amountTolerance, dateTolerance
model ImportConfig       // id, tenantId, sourceType, config (column mappings)
```
