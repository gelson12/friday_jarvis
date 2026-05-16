# PHASE 0: Kraken Account Audit — RUN GUIDE

## OBJECTIVE
Find where your BTC/USD balance went over the last 3 months. Answer:
- ✓ Current BTC/USD balance?
- ✓ Any recent withdrawals?
- ✓ Open/pending orders holding capital?
- ✓ Margin/leverage active?
- ✓ Sub-account structure?

---

## OPTION A: Python Script (Local) — 5 minutes

### Prerequisites
```bash
python3 --version  # Need Python 3.6+
```

### Setup
1. Open terminal/PowerShell
2. Navigate to: `C:\Users\Gelson\Downloads\`
3. Set environment variables with your Kraken API credentials:

**Windows PowerShell:**
```powershell
$env:KRAKEN_API_KEY = "YOUR_API_KEY_HERE"
$env:KRAKEN_PRIVATE_KEY = "YOUR_PRIVATE_KEY_HERE"
python PHASE_0_KRAKEN_AUDIT.py
```

**Command Prompt:**
```cmd
set KRAKEN_API_KEY=YOUR_API_KEY_HERE
set KRAKEN_PRIVATE_KEY=YOUR_PRIVATE_KEY_HERE
python PHASE_0_KRAKEN_AUDIT.py
```

**Bash/Linux/Mac:**
```bash
export KRAKEN_API_KEY="YOUR_API_KEY_HERE"
export KRAKEN_PRIVATE_KEY="YOUR_PRIVATE_KEY_HERE"
python3 PHASE_0_KRAKEN_AUDIT.py
```

### Output
You'll see:
```
================================================================================
  KRAKEN ACCOUNT AUDIT — PHASE 0
================================================================================

[1/4] Checking API Connectivity...

[TEST 1] Fetching ALL balances from account...
✓ Connected successfully

Account has 2 asset(s):

  XXBT   (BTC ): 0.00000000
  ZGBP   (GBP ): 84.91000000

⚠️  KEY FINDINGS:
   BTC Balance:  0.0
   USD Balance:  0.0
   GBP Balance:  84.91

...
```

---

## OPTION B: n8n Workflow — 3 minutes

### Setup
1. Log into your n8n instance at: `https://outstanding-blessing-production-1d4b.up.railway.app` (or your Railway domain)
2. Click **+ Create New Workflow**
3. Copy the entire contents of `PHASE_0_KRAKEN_AUDIT_WORKFLOW.json`
4. In n8n, click **JSON** button (top-right)
5. Paste the JSON and click **Save**
6. Ensure you have a PostgreSQL credential configured (or remove the "Save to Audit Log" node)
7. Click **Execute Workflow**

### What Happens
- Parallel calls to Kraken API:
  - `Balance` → All currency balances
  - `Ledger` (withdrawals) → Last 90 days of BTC withdrawals
  - `Ledger` (deposits) → Last 90 days of BTC deposits
  - `OpenOrders` → Any pending orders
  - `TradeBalance` → Margin/leverage info
- Results formatted into readable report
- Saved to audit log in database

---

## CRITICAL: WHERE TO FIND YOUR API CREDENTIALS

### In Kraken Web UI:
1. Log in to https://www.kraken.com
2. Settings (gear icon) → API
3. Click your API key name
4. Copy:
   - **API Key** → `KRAKEN_API_KEY`
   - **Private Key** → `KRAKEN_PRIVATE_KEY`

### In your n8n workflow (if already configured):
The workflow should already have your credentials if you've connected Kraken before.

### In Railway environment (if deployed):
Your credentials are stored in Railway env vars. The n8n workflow will use them automatically.

---

## INTERPRETING THE RESULTS

### Scenario 1: BTC = 0, No Withdrawals
```
BTC Balance:  0.0
BTCWithdrawn: 0.0
BTC Deposited: 0.0
```
→ **ISSUE**: Account never had BTC, or it's in a different sub-account/API key
→ **ACTION**: Check Kraken web for sub-accounts. If BTC is there, generate API key for that sub-account.

---

### Scenario 2: BTC = 0, With Withdrawals
```
BTC Balance:  0.0
BTC Withdrawn: 0.50 (2 months ago)
BTC Deposited: 0.0
```
→ **ISSUE**: BTC was withdrawn 2 months ago and never redeposited
→ **ACTION**: Check withdrawal status on Kraken. If it says "Complete", funds should be in your external wallet.

---

### Scenario 3: BTC > 0
```
BTC Balance:  1.50
USD Balance:  5000.0
Open Orders: 0
```
→ **✓ GOOD**: Account has capital, ready to trade
→ **ACTION**: Proceed to Phase 1 (Kelly Gate fix)

---

### Scenario 4: Open Orders Exist
```
Open Orders: 2
  Order1: BUY 0.50 BTC @ 85000 (pending)
  Order2: SELL 0.50 BTC @ 90000 (pending)
```
→ **⚠️ WARNING**: Capital is tied up in pending orders
→ **ACTION**: Cancel stale orders or wait for fills before trading

---

### Scenario 5: Margin/Leverage Active
```
Margin Ratio: 2.5
```
→ **⚠️ WARNING**: You're using leverage (2.5x)
→ **ACTION**: Reduce leverage before deploying Kelly-based sizing (Kelly assumes spot, not margin)

---

## WHAT TO SEND ME

After running the audit, send me:
1. **Full audit report output** (copy-paste everything)
2. **Key findings section** (the ⚠️ section)
3. **Any error messages** (if API call fails)

This will tell me:
- ✓ Is BTC in this account or somewhere else?
- ✓ Did you withdraw it manually?
- ✓ Is there a sub-account issue?
- ✓ Are there open orders blocking capital?

---

## TROUBLESHOOTING

### Error: "API key/secret are wrong or expired"
```
❌ ERROR: ["EAPI:Invalid nonce"]
```
→ Make sure your local clock is in sync with Kraken servers (within ~5 seconds)
→ Or API key/secret copied incorrectly

### Error: "API key lacks 'Query Funds' permission"
```
❌ ERROR: ["EAPI:Permission Denied"]
```
→ Go to Kraken → Settings → API → Your Key
→ Check permissions: Must have ☑️ "Query Funds" checked
→ Also need: "Query Open Orders & Trades" and "Query Closed Orders & Trades"

### Error: "Connection timeout"
```
❌ ERROR: Connection timeout after 15 seconds
```
→ Kraken API might be slow or down
→ Try again in 30 seconds
→ Or use n8n version (web-based)

---

## NEXT STEPS AFTER AUDIT

1. **If BTC > 0**: Jump to **PHASE 1** (Kelly Gate fix) — I'll guide you
2. **If BTC = 0**: Determine where it is:
   - Sub-account? Get that API key
   - Withdrawn? Check external wallet
   - Never had it? Deposit some capital
3. **If issues found**: Send me the audit output and I'll diagnose

---

## TIME ESTIMATE

- **Python script**: 2-3 minutes to run + 1 minute to interpret
- **n8n workflow**: 1 minute setup + 30 seconds to run
- **Total**: ~5-10 minutes to complete Phase 0

After Phase 0 is complete, we proceed to Phase 1-5 for the full system rebuild.

---

## QUESTIONS?

Ask me anything. This audit reveals the ground truth about your account and tells us exactly what we're working with.
