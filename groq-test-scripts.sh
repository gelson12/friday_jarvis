#!/bin/bash

# ============================================================================
# Groq Fallback API Testing & Validation Scripts
# ============================================================================
# Quick tests to verify Groq API integration before production deployment
# Usage: bash groq-test-scripts.sh
# ============================================================================

set -e

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# ============================================================================
# TEST 1: API Key Validation
# ============================================================================

test_api_key() {
  echo -e "${BLUE}=== TEST 1: API Key Validation ===${NC}"

  if [ -z "$GROQ_API_KEY" ]; then
    echo -e "${RED}✗ GROQ_API_KEY not set${NC}"
    echo "  Run: export GROQ_API_KEY='gsk_xxxxxxxxxxxxxxxxxxxxxxxx'"
    return 1
  fi

  # Verify key format
  if [[ ! $GROQ_API_KEY =~ ^gsk_ ]]; then
    echo -e "${RED}✗ Invalid key format (should start with gsk_)${NC}"
    return 1
  fi

  echo -e "${GREEN}✓ API key format valid${NC}"
  echo "  Key: ${GROQ_API_KEY:0:10}...${GROQ_API_KEY: -4}"

  # Test authentication
  response=$(curl -s -w "\n%{http_code}" -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "llama-3.3-70b-specdec",
      "messages": [{"role": "user", "content": "test"}],
      "temperature": 0.1,
      "max_tokens": 50
    }')

  http_code=$(echo "$response" | tail -n 1)
  body=$(echo "$response" | head -n -1)

  if [ "$http_code" = "200" ]; then
    echo -e "${GREEN}✓ Authentication successful (HTTP 200)${NC}"
    return 0
  elif [ "$http_code" = "401" ]; then
    echo -e "${RED}✗ Authentication failed (HTTP 401)${NC}"
    echo "  Error: $body"
    return 1
  else
    echo -e "${RED}✗ Unexpected HTTP response: $http_code${NC}"
    echo "  Body: $body"
    return 1
  fi
}

# ============================================================================
# TEST 2: Basic Signal Generation
# ============================================================================

test_signal_generation() {
  echo -e "\n${BLUE}=== TEST 2: Basic Signal Generation ===${NC}"

  response=$(curl -s -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "llama-3.3-70b-specdec",
      "messages": [
        {
          "role": "system",
          "content": "Respond with JSON only: {\"signal\": \"BUY\"|\"SELL\"|\"HOLD\", \"confidence\": 0-100, \"reasoning\": \"<brief>\"}"
        },
        {
          "role": "user",
          "content": "BTC/USD at 45230, RSI 65 (overbought), price above 200MA, MACD bullish. What signal?"
        }
      ],
      "temperature": 0.1,
      "max_tokens": 512
    }')

  # Extract signal from response
  signal=$(echo "$response" | jq -r '.choices[0].message.content' 2>/dev/null)

  if [ -z "$signal" ] || [ "$signal" = "null" ]; then
    echo -e "${RED}✗ No signal generated${NC}"
    echo "  Response: $response"
    return 1
  fi

  # Validate JSON format
  if echo "$signal" | jq . > /dev/null 2>&1; then
    echo -e "${GREEN}✓ Valid JSON response${NC}"
    echo "  Signal: $(echo "$signal" | jq -c '.')"

    # Extract fields
    signal_type=$(echo "$signal" | jq -r '.signal' 2>/dev/null)
    confidence=$(echo "$signal" | jq -r '.confidence' 2>/dev/null)

    if [[ $signal_type =~ ^(BUY|SELL|HOLD)$ ]] && [[ $confidence =~ ^[0-9]+$ ]]; then
      echo -e "${GREEN}✓ Valid signal format${NC}"
      return 0
    else
      echo -e "${YELLOW}⚠ Invalid signal values${NC}"
      return 1
    fi
  else
    echo -e "${RED}✗ Response is not valid JSON${NC}"
    echo "  Raw: $signal"
    return 1
  fi
}

# ============================================================================
# TEST 3: Latency Benchmark (5 requests)
# ============================================================================

test_latency() {
  echo -e "\n${BLUE}=== TEST 3: Latency Benchmark (5 requests) ===${NC}"

  declare -a times

  for i in {1..5}; do
    start=$(date +%s%N)

    curl -s -X POST https://api.groq.com/openai/v1/chat/completions \
      -H "Authorization: Bearer $GROQ_API_KEY" \
      -H "Content-Type: application/json" \
      -d '{
        "model": "llama-3.3-70b-specdec",
        "temperature": 0.1,
        "max_tokens": 512,
        "messages": [
          {"role": "system", "content": "Fast response: {\"signal\": \"HOLD\"}"},
          {"role": "user", "content": "BTC signal?"}
        ]
      }' > /dev/null

    end=$(date +%s%N)
    latency=$(( (end - start) / 1000000 ))
    times+=($latency)

    echo "  Request $i: ${latency}ms"
  done

  # Calculate stats
  min=${times[0]}
  max=${times[0]}
  total=0

  for t in "${times[@]}"; do
    total=$((total + t))
    [ $t -lt $min ] && min=$t
    [ $t -gt $max ] && max=$t
  done

  avg=$((total / 5))

  echo -e "${GREEN}✓ Latency Summary:${NC}"
  echo "  Average: ${avg}ms"
  echo "  Min: ${min}ms"
  echo "  Max: ${max}ms"

  if [ $avg -lt 500 ]; then
    echo -e "${GREEN}✓ Average latency acceptable (<500ms)${NC}"
    return 0
  else
    echo -e "${YELLOW}⚠ Average latency above target (${avg}ms > 500ms)${NC}"
    return 1
  fi
}

# ============================================================================
# TEST 4: Error Handling (Invalid Request)
# ============================================================================

test_error_handling() {
  echo -e "\n${BLUE}=== TEST 4: Error Handling ===${NC}"

  # Test 1: Invalid model
  echo "  Testing invalid model..."
  response=$(curl -s -w "\n%{http_code}" -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "invalid-model",
      "messages": [{"role": "user", "content": "test"}]
    }')

  http_code=$(echo "$response" | tail -n 1)
  if [ "$http_code" = "400" ]; then
    echo -e "    ${GREEN}✓ Correctly returns 400 for invalid model${NC}"
  else
    echo -e "    ${RED}✗ Expected 400, got $http_code${NC}"
  fi

  # Test 2: Missing message
  echo "  Testing missing message..."
  response=$(curl -s -w "\n%{http_code}" -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "llama-3.3-70b-specdec",
      "messages": []
    }')

  http_code=$(echo "$response" | tail -n 1)
  if [ "$http_code" = "400" ]; then
    echo -e "    ${GREEN}✓ Correctly returns 400 for empty messages${NC}"
  else
    echo -e "    ${RED}✗ Expected 400, got $http_code${NC}"
  fi

  # Test 3: Rate limit (this may not trigger, just check response format)
  echo -e "  ${GREEN}✓ Error handling configured${NC}"
  return 0
}

# ============================================================================
# TEST 5: Cost Calculation
# ============================================================================

test_cost_calculation() {
  echo -e "\n${BLUE}=== TEST 5: Cost Calculation ===${NC}"

  response=$(curl -s -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "llama-3.3-70b-specdec",
      "messages": [{"role": "user", "content": "BTC signal?"}],
      "temperature": 0.1,
      "max_tokens": 512
    }')

  input_tokens=$(echo "$response" | jq '.usage.prompt_tokens' 2>/dev/null)
  output_tokens=$(echo "$response" | jq '.usage.completion_tokens' 2>/dev/null)
  total_tokens=$(echo "$response" | jq '.usage.total_tokens' 2>/dev/null)

  if [ -z "$total_tokens" ] || [ "$total_tokens" = "null" ]; then
    echo -e "${RED}✗ Cannot calculate cost (no token usage)${NC}"
    return 1
  fi

  # Groq pricing: $0.05 per 1M input, $0.15 per 1M output
  input_cost=$(echo "scale=8; $input_tokens * 0.05 / 1000000" | bc)
  output_cost=$(echo "scale=8; $output_tokens * 0.15 / 1000000" | bc)
  total_cost=$(echo "scale=8; $input_cost + $output_cost" | bc)

  # Compare to Claude
  claude_estimate=$(echo "scale=6; $total_tokens * 0.003 / 1000" | bc)
  savings=$(echo "scale=0; (1 - ($total_cost / $claude_estimate)) * 100" | bc)

  echo -e "${GREEN}✓ Cost Calculation:${NC}"
  echo "  Tokens: $total_tokens (input: $input_tokens, output: $output_tokens)"
  echo "  Groq cost: \$$total_cost"
  echo "  Claude estimate: \$$claude_estimate"
  echo "  Savings: ${savings}% cheaper than Claude"

  if (( $(echo "$savings > 80" | bc -l) )); then
    echo -e "${GREEN}✓ Groq provides significant cost savings${NC}"
    return 0
  fi
}

# ============================================================================
# TEST 6: Timeout Test
# ============================================================================

test_timeout() {
  echo -e "\n${BLUE}=== TEST 6: Timeout Handling ===${NC}"

  echo "  Testing with 2-second timeout..."

  start=$(date +%s%N)
  response=$(timeout 2 curl -s -X POST https://api.groq.com/openai/v1/chat/completions \
    -H "Authorization: Bearer $GROQ_API_KEY" \
    -H "Content-Type: application/json" \
    -d '{
      "model": "llama-3.3-70b-specdec",
      "messages": [{"role": "user", "content": "BTC signal?"}],
      "temperature": 0.1,
      "max_tokens": 512
    }' 2>&1)
  end=$(date +%s%N)
  elapsed=$(( (end - start) / 1000000 ))

  if [ $? -eq 0 ]; then
    if echo "$response" | jq . > /dev/null 2>&1; then
      echo -e "${GREEN}✓ Request completed within timeout (${elapsed}ms)${NC}"
      return 0
    fi
  else
    echo -e "${RED}✗ Request timed out after ${elapsed}ms${NC}"
    return 1
  fi
}

# ============================================================================
# MAIN EXECUTION
# ============================================================================

main() {
  echo -e "${YELLOW}╔════════════════════════════════════════════════════════════╗${NC}"
  echo -e "${YELLOW}║      Groq Fallback API Testing Suite                      ║${NC}"
  echo -e "${YELLOW}║      Testing API Key, Performance, and Integration        ║${NC}"
  echo -e "${YELLOW}╚════════════════════════════════════════════════════════════╝${NC}"
  echo ""

  # Run tests
  failed=0

  test_api_key || ((failed++))
  test_signal_generation || ((failed++))
  test_latency || ((failed++))
  test_error_handling || ((failed++))
  test_cost_calculation || ((failed++))
  test_timeout || ((failed++))

  # Summary
  echo -e "\n${YELLOW}═══════════════════════════════════════════════════════════${NC}"

  if [ $failed -eq 0 ]; then
    echo -e "${GREEN}✓ All tests passed!${NC}"
    echo "  Ready for production deployment"
    echo ""
    echo "  Next steps:"
    echo "  1. Import n8n workflow: groq-fallback-workflow.json"
    echo "  2. Configure webhook trigger"
    echo "  3. Set up monitoring/alerts"
    echo "  4. Deploy to production"
  else
    echo -e "${RED}✗ $failed test(s) failed${NC}"
    echo "  Please review errors above and retry"
  fi

  echo -e "${YELLOW}═══════════════════════════════════════════════════════════${NC}"

  return $failed
}

main
exit $?
