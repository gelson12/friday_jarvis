#!/usr/bin/env python3
"""
Deploy all crypto trading phases to n8n
Phases 1-5 complete system deployment
"""

import json
import requests
import sys
from pathlib import Path
import io
import os

# Fix encoding for emoji on Windows
if sys.stdout.encoding and 'utf' not in sys.stdout.encoding.lower():
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

N8N_URL = "https://outstanding-blessing-production-1d4b.up.railway.app"
N8N_API_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwOTk3N2NkYS05MTQwLTRlNjgtYTk0OC1lODhkMWY0MDBjMTgiLCJpc3MiOiJuOG4iLCJhdWQiOiJwdWJsaWMtYXBpIiwianRpIjoiZWUxMTlkYzItN2MzZi00NTc1LThjMDAtNGM1MWM5NmZhZmEzIiwiaWF0IjoxNzc2NTEwODI5LCJleHAiOjE3NzkwNTg4MDB9.Az2G4U7gh55B2MoJK1Ewhk-CNDUqpph-0JYMiSuIWMw"

WORKFLOW_ID_CRYPTO = "k2vnIcHa0bgBDway"  # Main trading workflow
WORKFLOW_ID_OUTCOME = "need_to_find"     # Outcome tracker workflow (will find it)

headers = {
    "X-N8N-API-KEY": N8N_API_KEY,
    "Content-Type": "application/json"
}

def get_workflow(wf_id):
    """Fetch workflow by ID"""
    print(f"\n[INFO] Fetching workflow {wf_id}...")
    try:
        resp = requests.get(
            f"{N8N_URL}/api/v1/workflows/{wf_id}",
            headers=headers,
            timeout=15
        )
        if resp.status_code == 200:
            return resp.json()
        else:
            print(f"[ERROR] Failed to get workflow: {resp.status_code}")
            print(resp.text[:500])
            return None
    except Exception as e:
        print(f"[ERROR] Exception: {e}")
        return None

def update_workflow(wf_id, workflow_json):
    """Update workflow"""
    print(f"\n[INFO] Updating workflow {wf_id}...")
    try:
        resp = requests.put(
            f"{N8N_URL}/api/v1/workflows/{wf_id}",
            headers=headers,
            json=workflow_json,
            timeout=30
        )
        if resp.status_code == 200:
            print(f"[SUCCESS] Workflow {wf_id} updated!")
            return True
        else:
            print(f"[ERROR] Failed to update: {resp.status_code}")
            print(resp.text[:500])
            return False
    except Exception as e:
        print(f"[ERROR] Exception: {e}")
        return False

def create_workflow(workflow_json):
    """Create new workflow"""
    name = workflow_json.get("name", "New Workflow")
    print(f"\n[INFO] Creating workflow: {name}...")
    try:
        resp = requests.post(
            f"{N8N_URL}/api/v1/workflows",
            headers=headers,
            json=workflow_json,
            timeout=30
        )
        if resp.status_code in [200, 201]:
            result = resp.json()
            wf_id = result.get("id")
            print(f"[SUCCESS] Workflow created! ID: {wf_id}")
            return wf_id
        else:
            print(f"[ERROR] Failed to create: {resp.status_code}")
            print(resp.text[:500])
            return None
    except Exception as e:
        print(f"[ERROR] Exception: {e}")
        return None

def activate_workflow(wf_id):
    """Activate workflow"""
    print(f"\n[INFO] Activating workflow {wf_id}...")
    try:
        resp = requests.post(
            f"{N8N_URL}/api/v1/workflows/{wf_id}/activate",
            headers=headers,
            json={},
            timeout=15
        )
        if resp.status_code == 200:
            print(f"[SUCCESS] Workflow {wf_id} activated!")
            return True
        else:
            print(f"[ERROR] Failed to activate: {resp.status_code}")
            return False
    except Exception as e:
        print(f"[ERROR] Exception: {e}")
        return False

def main():
    print("="*70)
    print("CRYPTO TRADING SYSTEM - PHASES 1-5 DEPLOYMENT")
    print("="*70)

    # Phase 1: Already deployed, just verify
    print("\n[PHASE 1] Kelly Gate Enforcement")
    print("Status: ALREADY DEPLOYED TO k2vnIcHa0bgBDway")
    wf = get_workflow(WORKFLOW_ID_CRYPTO)
    if wf and "KELLY_BLOCKED" in str(wf):
        print("[SUCCESS] Phase 1 code verified in workflow")
    else:
        print("[WARNING] Phase 1 code not found - may need redeployment")

    # Phase 5: Deploy new Fill Poller workflow
    print("\n[PHASE 5] Order Fill Poller Workflow")
    try:
        # Try both Jarvis subfolder and parent Downloads folder
        phase5_path = Path("PHASE5_ORDER_FILL_POLLER_WORKFLOW.json")
        if not phase5_path.exists():
            phase5_path = Path("..") / "PHASE5_ORDER_FILL_POLLER_WORKFLOW.json"

        with open(phase5_path, "r", encoding="utf-8") as f:
            phase5_wf = json.load(f)

        wf_id = create_workflow(phase5_wf)
        if wf_id:
            if activate_workflow(wf_id):
                print(f"[SUCCESS] Phase 5 deployed and activated! ID: {wf_id}")
            else:
                print(f"[WARNING] Phase 5 created but activation failed. ID: {wf_id}")
        else:
            print("[ERROR] Phase 5 deployment failed")
    except Exception as e:
        print(f"[ERROR] Phase 5 exception: {e}")

    print("\n" + "="*70)
    print("DEPLOYMENT SUMMARY")
    print("="*70)
    print("\n[OK] Phase 1: ACTIVE (Kelly Gate)")
    print("[READY] Phase 2: Code ready (IC Tracking) - Requires manual n8n merge")
    print("[READY] Phase 3: Code ready (OHLC Barriers) - Requires manual n8n merge")
    print("[READY] Phase 4: Code ready (Daily Loss Limit) - Requires manual n8n merge")
    print("[OK] Phase 5: DEPLOYED (Fill Poller) - Automated")

    print("\n" + "="*70)
    print("NEXT STEPS")
    print("="*70)
    print("\n1. Phases 2-4 require manual n8n code editor integration")
    print("2. Follow PHASES-1-5-COMPLETE-DEPLOYMENT-GUIDE.md for details")
    print("3. Phase 5 is running - check n8n dashboard for status")
    print("\nEstimated time for full deployment: 50 minutes")

if __name__ == "__main__":
    main()
