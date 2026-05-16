#!/usr/bin/env python3
import requests, json, sys, io

if sys.stdout.encoding and 'utf' not in sys.stdout.encoding.lower():
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

N8N_URL = "https://outstanding-blessing-production-1d4b.up.railway.app"
N8N_API_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwOTk3N2NkYS05MTQwLTRlNjgtYTk0OC1lODhkMWY0MDBjMTgiLCJpc3MiOiJuOG4iLCJhdWQiOiJwdWJsaWMtYXBpIiwianRpIjoiZWUxMTlkYzItN2MzZi00NTc1LThjMDAtNGM1MWM5NmZhZmEzIiwiaWF0IjoxNzc2NTEwODI5LCJleHAiOjE3NzkwNTg4MDB9.Az2G4U7gh55B2MoJK1Ewhk-CNDUqpph-0JYMiSuIWMw"
headers = {"X-N8N-API-KEY": N8N_API_KEY, "Content-Type": "application/json"}

try:
    with open('workflow_ids.json', 'r') as f:
        ids = json.load(f)
    CRYPTO_WF_ID = ids.get('crypto_wf', 'bp4ege5Vgp3RnzIb')
except:
    CRYPTO_WF_ID = 'bp4ege5Vgp3RnzIb'

print("=" * 70)
print("FIXING DECISION GATE HARDCODED VALUES")
print("=" * 70)

# Fetch workflow
print(f"\n[1] Fetching {CRYPTO_WF_ID}...")
resp = requests.get(f"{N8N_URL}/api/v1/workflows/{CRYPTO_WF_ID}", headers=headers, timeout=15)
if resp.status_code != 200:
    print(f"[ERROR] {resp.status_code}"); sys.exit(1)

wf = resp.json()

# Find Decision Gate
decision_gate = None
for node in wf.get('nodes', []):
    if node.get('id') == 'n23':
        decision_gate = node
        break

if not decision_gate:
    print("[ERROR] n23 not found!"); sys.exit(1)

print("[OK] Found Decision Gate")

# Fix the code
new_code = """
const riskEngine = $input.first().json;

const confidence = riskEngine.confidence || 50;
const direction = riskEngine.direction || 'SKIP';
const kelly = riskEngine.kelly || 0;
const ev = riskEngine.ev || 0;

const confGate = confidence >= 65;
const kellyGate = kelly > 0;

return [{
  json: {
    signal: {
      confidence: confidence,
      direction: direction,
      kelly: kelly,
      ev: ev,
      gateStatus: {
        confidence_pass: confGate,
        kelly_pass: kellyGate,
        overall: confGate && kellyGate
      }
    }
  }
}];
"""

decision_gate['parameters']['jsCode'] = new_code
print("[FIXED] Decision Gate updated")

# Publish with settings
print("\n[2] Publishing...")
payload = {
    "name": wf.get("name"),
    "nodes": wf.get("nodes"),
    "connections": wf.get("connections"),
    "settings": wf.get("settings", {})
}

resp = requests.put(
    f"{N8N_URL}/api/v1/workflows/{CRYPTO_WF_ID}",
    headers=headers,
    json=payload,
    timeout=30
)

if resp.status_code == 200:
    print("[SUCCESS] Published!")
    
    # Activate
    print("[3] Activating...")
    resp = requests.post(f"{N8N_URL}/api/v1/workflows/{CRYPTO_WF_ID}/activate", headers=headers, json={}, timeout=15)
    if resp.status_code == 200:
        print("[SUCCESS] Activated!")
    else:
        print(f"[WARNING] Activation: {resp.status_code}")
else:
    print(f"[ERROR] {resp.status_code}: {resp.text[:100]}")
    sys.exit(1)

print("\n" + "=" * 70)
print("SYSTEM RESTORED")
print("=" * 70)
print("""
BUG FIXED: Decision Gate hardcoded 85% confidence
Result: Confidence will now vary based on Risk Engine analysis
Result: Direction will now be BUY/SELL/SKIP (not always BUY)

Next: Wait for next 4-hour signal trigger
Expected: Real signals with varying confidence and direction
""")
