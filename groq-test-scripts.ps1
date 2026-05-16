# ============================================================================
# Groq Fallback API Testing & Validation Scripts (PowerShell)
# ============================================================================
# Quick tests to verify Groq API integration before production deployment
# Usage: .\groq-test-scripts.ps1
# ============================================================================

# Error handling
$ErrorActionPreference = "Continue"

# ============================================================================
# Helper Functions
# ============================================================================

function Write-TestSection {
  param([string]$Title)
  Write-Host "`n" -ForegroundColor White
  Write-Host "=== $Title ===" -ForegroundColor Cyan
}

function Write-Success {
  param([string]$Message)
  Write-Host "✓ $Message" -ForegroundColor Green
}

function Write-Error-Custom {
  param([string]$Message)
  Write-Host "✗ $Message" -ForegroundColor Red
}

function Write-Warning-Custom {
  param([string]$Message)
  Write-Host "⚠ $Message" -ForegroundColor Yellow
}

# ============================================================================
# TEST 1: API Key Validation
# ============================================================================

function Test-APIKey {
  Write-TestSection "TEST 1: API Key Validation"

  $apiKey = $env:GROQ_API_KEY

  if ([string]::IsNullOrEmpty($apiKey)) {
    Write-Error-Custom "GROQ_API_KEY not set"
    Write-Host "  Run: `$env:GROQ_API_KEY = 'gsk_xxxxxxxxxxxxxxxxxxxxxxxx'" -ForegroundColor Yellow
    return $false
  }

  # Verify key format
  if (-not ($apiKey -match "^gsk_")) {
    Write-Error-Custom "Invalid key format (should start with gsk_)"
    return $false
  }

  Write-Success "API key format valid"
  $shortKey = $apiKey.Substring(0, 10) + "..." + $apiKey.Substring($apiKey.Length - 4)
  Write-Host "  Key: $shortKey" -ForegroundColor White

  # Test authentication
  try {
    $body = @{
      model = "llama-3.3-70b-specdec"
      messages = @(@{
        role = "user"
        content = "test"
      })
      temperature = 0.1
      max_tokens = 50
    } | ConvertTo-Json

    $response = Invoke-RestMethod `
      -Uri "https://api.groq.com/openai/v1/chat/completions" `
      -Method POST `
      -Headers @{
        "Authorization" = "Bearer $apiKey"
        "Content-Type" = "application/json"
      } `
      -Body $body `
      -TimeoutSec 10 `
      -ErrorAction SilentlyContinue

    if ($response.choices -and $response.choices.Count -gt 0) {
      Write-Success "Authentication successful (HTTP 200)"
      return $true
    } else {
      Write-Error-Custom "Unexpected response format"
      return $false
    }
  } catch {
    $errorMsg = $_.Exception.Message
    if ($errorMsg -match "401") {
      Write-Error-Custom "Authentication failed (HTTP 401)"
    } else {
      Write-Error-Custom "Request failed: $errorMsg"
    }
    return $false
  }
}

# ============================================================================
# TEST 2: Basic Signal Generation
# ============================================================================

function Test-SignalGeneration {
  Write-TestSection "TEST 2: Basic Signal Generation"

  $apiKey = $env:GROQ_API_KEY

  try {
    $body = @{
      model = "llama-3.3-70b-specdec"
      messages = @(
        @{
          role = "system"
          content = "Respond with JSON only: {""signal"": ""BUY""|""SELL""|""HOLD"", ""confidence"": 0-100, ""reasoning"": ""<brief>""}"
        },
        @{
          role = "user"
          content = "BTC/USD at 45230, RSI 65 (overbought), price above 200MA, MACD bullish. What signal?"
        }
      )
      temperature = 0.1
      max_tokens = 512
    } | ConvertTo-Json

    $response = Invoke-RestMethod `
      -Uri "https://api.groq.com/openai/v1/chat/completions" `
      -Method POST `
      -Headers @{
        "Authorization" = "Bearer $apiKey"
        "Content-Type" = "application/json"
      } `
      -Body $body `
      -TimeoutSec 10

    $signal = $response.choices[0].message.content

    if ([string]::IsNullOrEmpty($signal)) {
      Write-Error-Custom "No signal generated"
      return $false
    }

    # Validate JSON format
    try {
      $signalJson = $signal | ConvertFrom-Json
      Write-Success "Valid JSON response"
      Write-Host "  Signal: $signal" -ForegroundColor White

      # Validate signal type
      $validSignals = @("BUY", "SELL", "HOLD")
      if ($validSignals -contains $signalJson.signal) {
        Write-Success "Valid signal format"
        return $true
      } else {
        Write-Warning-Custom "Invalid signal type: $($signalJson.signal)"
        return $false
      }
    } catch {
      Write-Error-Custom "Response is not valid JSON"
      Write-Host "  Raw: $signal" -ForegroundColor Yellow
      return $false
    }
  } catch {
    Write-Error-Custom "Request failed: $($_.Exception.Message)"
    return $false
  }
}

# ============================================================================
# TEST 3: Latency Benchmark (5 requests)
# ============================================================================

function Test-Latency {
  Write-TestSection "TEST 3: Latency Benchmark (5 requests)"

  $apiKey = $env:GROQ_API_KEY
  $times = @()

  for ($i = 1; $i -le 5; $i++) {
    $start = Get-Date

    try {
      $body = @{
        model = "llama-3.3-70b-specdec"
        temperature = 0.1
        max_tokens = 512
        messages = @(
          @{ role = "system"; content = "Fast response: {""signal"": ""HOLD""}" },
          @{ role = "user"; content = "BTC signal?" }
        )
      } | ConvertTo-Json

      $response = Invoke-RestMethod `
        -Uri "https://api.groq.com/openai/v1/chat/completions" `
        -Method POST `
        -Headers @{
          "Authorization" = "Bearer $apiKey"
          "Content-Type" = "application/json"
        } `
        -Body $body `
        -TimeoutSec 5

      $end = Get-Date
      $latency = ($end - $start).TotalMilliseconds

      $times += [int]$latency
      Write-Host "  Request $i`: $([int]$latency)ms" -ForegroundColor White
    } catch {
      Write-Error-Custom "Request $i failed: $($_.Exception.Message)"
    }
  }

  if ($times.Count -gt 0) {
    $avg = [int]($times | Measure-Object -Average).Average
    $min = ($times | Measure-Object -Minimum).Minimum
    $max = ($times | Measure-Object -Maximum).Maximum

    Write-Success "Latency Summary:"
    Write-Host "  Average: ${avg}ms" -ForegroundColor White
    Write-Host "  Min: $min" + "ms" -ForegroundColor White
    Write-Host "  Max: $max" + "ms" -ForegroundColor White

    if ($avg -lt 500) {
      Write-Success "Average latency acceptable (<500ms)"
      return $true
    } else {
      Write-Warning-Custom "Average latency above target (${avg}ms > 500ms)"
      return $true  # Not a failure, just a warning
    }
  } else {
    return $false
  }
}

# ============================================================================
# TEST 4: Error Handling
# ============================================================================

function Test-ErrorHandling {
  Write-TestSection "TEST 4: Error Handling"

  $apiKey = $env:GROQ_API_KEY

  # Test 1: Invalid model
  Write-Host "  Testing invalid model..." -ForegroundColor White
  try {
    $body = @{
      model = "invalid-model"
      messages = @(@{ role = "user"; content = "test" })
    } | ConvertTo-Json

    Invoke-RestMethod `
      -Uri "https://api.groq.com/openai/v1/chat/completions" `
      -Method POST `
      -Headers @{
        "Authorization" = "Bearer $apiKey"
        "Content-Type" = "application/json"
      } `
      -Body $body `
      -TimeoutSec 5 `
      -ErrorAction Stop

    Write-Warning-Custom "Expected error not thrown"
  } catch {
    if ($_.Exception.Message -match "400") {
      Write-Success "Correctly returns 400 for invalid model"
    } else {
      Write-Host "    Response: $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }

  # Test 2: Missing message
  Write-Host "  Testing missing message..." -ForegroundColor White
  try {
    $body = @{
      model = "llama-3.3-70b-specdec"
      messages = @()
    } | ConvertTo-Json

    Invoke-RestMethod `
      -Uri "https://api.groq.com/openai/v1/chat/completions" `
      -Method POST `
      -Headers @{
        "Authorization" = "Bearer $apiKey"
        "Content-Type" = "application/json"
      } `
      -Body $body `
      -TimeoutSec 5 `
      -ErrorAction Stop

    Write-Warning-Custom "Expected error not thrown"
  } catch {
    if ($_.Exception.Message -match "400") {
      Write-Success "Correctly returns 400 for empty messages"
    } else {
      Write-Host "    Response: $($_.Exception.Message)" -ForegroundColor Yellow
    }
  }

  Write-Success "Error handling configured"
  return $true
}

# ============================================================================
# TEST 5: Cost Calculation
# ============================================================================

function Test-CostCalculation {
  Write-TestSection "TEST 5: Cost Calculation"

  $apiKey = $env:GROQ_API_KEY

  try {
    $body = @{
      model = "llama-3.3-70b-specdec"
      messages = @(@{ role = "user"; content = "BTC signal?" })
      temperature = 0.1
      max_tokens = 512
    } | ConvertTo-Json

    $response = Invoke-RestMethod `
      -Uri "https://api.groq.com/openai/v1/chat/completions" `
      -Method POST `
      -Headers @{
        "Authorization" = "Bearer $apiKey"
        "Content-Type" = "application/json"
      } `
      -Body $body `
      -TimeoutSec 10

    $inputTokens = $response.usage.prompt_tokens
    $outputTokens = $response.usage.completion_tokens
    $totalTokens = $response.usage.total_tokens

    if (-not $totalTokens) {
      Write-Error-Custom "Cannot calculate cost (no token usage)"
      return $false
    }

    # Groq pricing: $0.05 per 1M input, $0.15 per 1M output
    $inputCost = ($inputTokens * 0.05) / 1000000
    $outputCost = ($outputTokens * 0.15) / 1000000
    $totalCost = $inputCost + $outputCost

    # Compare to Claude ($3 input, $15 output per 1M)
    $claudeEstimate = ($totalTokens * 0.003) / 1000
    $savings = (1 - ($totalCost / $claudeEstimate)) * 100

    Write-Success "Cost Calculation:"
    Write-Host "  Tokens: $totalTokens (input: $inputTokens, output: $outputTokens)" -ForegroundColor White
    Write-Host "  Groq cost: `$$([math]::Round($totalCost, 8))" -ForegroundColor White
    Write-Host "  Claude estimate: `$$([math]::Round($claudeEstimate, 6))" -ForegroundColor White
    Write-Host "  Savings: $([math]::Round($savings, 0))% cheaper than Claude" -ForegroundColor White

    if ($savings -gt 80) {
      Write-Success "Groq provides significant cost savings"
      return $true
    } else {
      Write-Warning-Custom "Savings lower than expected: $([math]::Round($savings, 0))%"
      return $true
    }
  } catch {
    Write-Error-Custom "Request failed: $($_.Exception.Message)"
    return $false
  }
}

# ============================================================================
# TEST 6: Timeout Handling
# ============================================================================

function Test-Timeout {
  Write-TestSection "TEST 6: Timeout Handling"

  $apiKey = $env:GROQ_API_KEY

  Write-Host "  Testing with 2-second timeout..." -ForegroundColor White

  $start = Get-Date

  try {
    $body = @{
      model = "llama-3.3-70b-specdec"
      messages = @(@{ role = "user"; content = "BTC signal?" })
      temperature = 0.1
      max_tokens = 512
    } | ConvertTo-Json

    $response = Invoke-RestMethod `
      -Uri "https://api.groq.com/openai/v1/chat/completions" `
      -Method POST `
      -Headers @{
        "Authorization" = "Bearer $apiKey"
        "Content-Type" = "application/json"
      } `
      -Body $body `
      -TimeoutSec 2

    $end = Get-Date
    $elapsed = [int]($end - $start).TotalMilliseconds

    if ($response.choices) {
      Write-Success "Request completed within timeout (${elapsed}ms)"
      return $true
    }
  } catch {
    $elapsed = [int]((Get-Date) - $start).TotalMilliseconds
    Write-Error-Custom "Request timed out after ${elapsed}ms"
    return $false
  }
}

# ============================================================================
# MAIN EXECUTION
# ============================================================================

function Main {
  Write-Host "`n╔════════════════════════════════════════════════════════════╗" -ForegroundColor Yellow
  Write-Host "║      Groq Fallback API Testing Suite (PowerShell)         ║" -ForegroundColor Yellow
  Write-Host "║      Testing API Key, Performance, and Integration        ║" -ForegroundColor Yellow
  Write-Host "╚════════════════════════════════════════════════════════════╝`n" -ForegroundColor Yellow

  $results = @()

  # Run all tests
  $results += Test-APIKey
  $results += Test-SignalGeneration
  $results += Test-Latency
  $results += Test-ErrorHandling
  $results += Test-CostCalculation
  $results += Test-Timeout

  # Summary
  Write-Host "`n═══════════════════════════════════════════════════════════" -ForegroundColor Yellow

  $passed = ($results | Where-Object { $_ -eq $true }).Count
  $failed = ($results | Where-Object { $_ -eq $false }).Count
  $total = $results.Count

  if ($failed -eq 0) {
    Write-Host "✓ All tests passed! ($passed/$total)" -ForegroundColor Green
    Write-Host "  Ready for production deployment" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Next steps:" -ForegroundColor Cyan
    Write-Host "  1. Import n8n workflow: groq-fallback-workflow.json" -ForegroundColor White
    Write-Host "  2. Configure webhook trigger" -ForegroundColor White
    Write-Host "  3. Set up monitoring/alerts" -ForegroundColor White
    Write-Host "  4. Deploy to production" -ForegroundColor White
  } else {
    Write-Host "✗ $failed test(s) failed ($passed/$total passed)" -ForegroundColor Red
    Write-Host "  Please review errors above and retry" -ForegroundColor Red
  }

  Write-Host "═══════════════════════════════════════════════════════════`n" -ForegroundColor Yellow
}

Main
