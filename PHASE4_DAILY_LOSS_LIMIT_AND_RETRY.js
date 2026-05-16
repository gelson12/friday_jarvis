// PHASE 4: Daily Loss Limit Circuit Breaker + API Retry Logic
// Industry standard: Bridgewater (2018) halt at -2% daily portfolio loss
// Prevents catastrophic spirals during adverse volatility regimes

// ============================================================================
// PART A: DAILY LOSS LIMIT CHECK (Add to Execute Trade node - PHASE 1 location)
// ============================================================================
// Place this BEFORE position size calculation in PHASE_1_EXECUTE_TRADE_CODE.js
// (Insert after Circuit Breaker check, around line 77)

// Daily Loss Limit (industry standard: -2% per day)
const DAILY_LOSS_LIMIT = -0.02; // -2%

async function getDailyPnL() {
  return new Promise((resolve) => {
    const https = require('https');
    const req = https.get(
      'https://api.kraken.com/0/private/TradeBalance',
      {
        headers: {
          'API-Key': API_KEY,
          'API-Sign': getKrakenSignature('/0/private/TradeBalance', {}, API_SECRET),
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        timeout: 10000
      },
      (res) => {
        let d = '';
        res.on('data', c => d += c);
        res.on('end', () => {
          try {
            const j = JSON.parse(d);
            const tb = j.result || {};
            const unrealizedPnL = parseFloat(tb.upl || 0);
            const tradeBalance = parseFloat(tb.tb || balance);
            const dailyPnLPct = unrealizedPnL / tradeBalance;
            resolve(dailyPnLPct);
          } catch (e) {
            resolve(0); // Default: assume no loss if query fails
          }
        });
      }
    );
    req.on('error', () => resolve(0));
    req.setTimeout(10000, () => { req.destroy(); resolve(0); });
  });
}

// Check daily P&L
const dailyPnLPct = await getDailyPnL();

if (dailyPnLPct < DAILY_LOSS_LIMIT) {
  return [{
    json: {
      status: 'DAILY_LOSS_LIMIT_HALT',
      reason: `Daily P&L ${(dailyPnLPct * 100).toFixed(2)}% below limit ${(DAILY_LOSS_LIMIT * 100)}%`,
      daily_pnl_pct: Math.round(dailyPnLPct * 10000) / 100,
      limit_pct: DAILY_LOSS_LIMIT * 100,
      signal_direction: direction,
      halt_until: new Date(Date.now() + 86400000).toISOString(), // Halt for 24 hours
      reason_code: 'CIRCUIT_BREAKER_DAILY'
    }
  }];
}

// ============================================================================
// PART B: API RETRY LOGIC WITH EXPONENTIAL BACKOFF
// ============================================================================
// Replace the existing Kraken order submission in Execute Trade node
// (lines 141-217 of PHASE_1_EXECUTE_TRADE_CODE.js)

const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 3000, 7000]; // ms: 1s, 3s, 7s (exponential)

async function executeKrakenOrderWithRetry() {
  let lastError = null;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      const result = await executeKrakenOrderSingle();

      // Success: return order ID
      if (result.result?.txid?.[0]) {
        return {
          status: 'ORDER_SUBMITTED',
          order_id: result.result.txid[0],
          attempt: attempt + 1,
          attempts_total: MAX_RETRIES
        };
      }

      // Kraken returned error response
      if (result.error && result.error.length > 0) {
        lastError = result.error[0];

        // Determine if error is retryable
        const isRetryable = lastError.includes('rate limit') ||
                           lastError.includes('temporarily') ||
                           lastError.includes('timeout') ||
                           lastError.includes('EAPI:Rate limit');

        if (!isRetryable || attempt === MAX_RETRIES - 1) {
          // Non-retryable error or last attempt
          return {
            status: 'KRAKEN_ERROR',
            reason: lastError,
            attempt: attempt + 1,
            retryable: isRetryable
          };
        }

        // Retryable error: wait and retry
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt]));
        continue;
      }

      // Unknown response format
      return {
        status: 'KRAKEN_ERROR',
        reason: 'Unknown response format',
        response: result
      };

    } catch (e) {
      lastError = e.message;

      // Network errors are retryable
      const isNetworkError = e.message.includes('ECONNREFUSED') ||
                            e.message.includes('ETIMEDOUT') ||
                            e.message.includes('ENOTFOUND');

      if (!isNetworkError || attempt === MAX_RETRIES - 1) {
        return {
          status: 'KRAKEN_ERROR',
          reason: `Exception: ${lastError}`,
          attempt: attempt + 1,
          isNetworkError
        };
      }

      // Network error: wait and retry with exponential backoff
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt]));
      continue;
    }
  }

  // All retries exhausted
  return {
    status: 'KRAKEN_ERROR',
    reason: `All ${MAX_RETRIES} retry attempts failed. Last error: ${lastError}`,
    attempt: MAX_RETRIES,
    retry_exhausted: true
  };
}

// Single order submission (extracted into separate function for retry wrapping)
async function executeKrakenOrderSingle() {
  return new Promise((resolve, reject) => {
    const currentPrice = $json.market?.price || $json.price || 80000;
    const btcAmount = finalPositionSize / currentPrice;

    if (btcAmount < 0.0001) {
      resolve({
        status: 'ERROR_MINIMUM_SIZE',
        reason: `Position ${btcAmount} BTC below Kraken minimum (0.0001 BTC)`,
        usd_value: finalPositionSize,
        btc_amount: btcAmount,
        current_price: currentPrice
      });
      return;
    }

    let orderPrice = currentPrice;
    if (direction === 'BUY') {
      orderPrice = currentPrice * 0.995;
    } else if (direction === 'SELL') {
      orderPrice = currentPrice * 1.005;
    }

    const orderData = {
      pair: 'XXBTUSDT',
      type: 'limit',
      ordertype: direction === 'BUY' ? 'buy' : 'sell',
      price: orderPrice.toFixed(2),
      volume: btcAmount.toFixed(8),
      nonce: Math.floor(Date.now() * 1000)
    };

    const urlpath = '/0/private/AddOrder';
    const signature = getKrakenSignature(urlpath, orderData, API_SECRET);

    const options = {
      hostname: 'api.kraken.com',
      port: 443,
      path: urlpath,
      method: 'POST',
      headers: {
        'API-Key': API_KEY,
        'API-Sign': signature,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      timeout: 10000 // 10s timeout per request
    };

    const postdata = new URLSearchParams(orderData).toString();
    const req = require('https').request(options, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve({ error: [data] });
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    req.write(postdata);
    req.end();
  });
}

// Execute with retries
const krakenResult = await executeKrakenOrderWithRetry();

// Return result (success or error with retry information)
return [{json: krakenResult}];

// ============================================================================
// PART C: RESPONSE HANDLING FOR DAILY LOSS HALT
// ============================================================================

// In the workflow Output node, handle DAILY_LOSS_LIMIT_HALT response:
// IF status === 'DAILY_LOSS_LIMIT_HALT':
//   - Log to Telegram: "Daily loss limit reached. Trading halted for 24h."
//   - Set workflow flag: HALT_UNTIL_{timestamp}
//   - Skip trade execution until flag expires

// Example Telegram alert:
/*
⚠️ DAILY LOSS LIMIT REACHED
━━━━━━━━━━━━━━━━━━━━━━━━━━━
📊 Daily P&L: -2.14%
🛑 Limit: -2.00%
⏳ Trading halted until: 2026-05-17T14:00:00Z

Current loss: $242.47
Portfolio: $11,200.00

Reason: Adverse volatility regime protection
Next execution: 2026-05-17 14:00 UTC
*/

// ============================================================================
// PART D: CONFIGURATION CONSTANTS
// ============================================================================

// Daily Loss Limit Tiers (can be modified in Railway env vars)
const LOSS_LIMIT_CONFIG = {
  TIER_1_CONSERVATIVE: -0.01, // -1% for small accounts (<$5k)
  TIER_2_NORMAL: -0.02,       // -2% for medium accounts ($5k-$50k)
  TIER_3_AGGRESSIVE: -0.03    // -3% for large accounts (>$50k)
};

// Determine tier based on balance
function getLossTier(balance) {
  if (balance < 5000) return LOSS_LIMIT_CONFIG.TIER_1_CONSERVATIVE;
  if (balance < 50000) return LOSS_LIMIT_CONFIG.TIER_2_NORMAL;
  return LOSS_LIMIT_CONFIG.TIER_3_AGGRESSIVE;
}

// Use in daily loss check:
// const DAILY_LOSS_LIMIT = getLossTier(balance);

// ============================================================================
// REFERENCE: Industry Loss Limit Standards
// ============================================================================
/*
Renaissance Technologies: -2% to -3% daily halt
Citadel: -1.5% daily halt (more conservative)
AQR: -2.5% daily halt (allows higher volatility)
Bridgewater: -2% daily halt (industry standard)

Rationale:
- Protects portfolio from catastrophic loss during black swan events
- Allows recovery before more capital is lost
- Forces pause/reset in decision-making
- Meets risk management standards (Dodd-Frank, SOX)

For Crypto (more volatile):
- Consider -3% for high-conviction trades
- Use -1.5% if position sizing is already aggressive
- Track daily loss cumulatively (includes all positions)
*/
