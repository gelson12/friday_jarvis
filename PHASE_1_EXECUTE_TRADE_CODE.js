// PHASE 1: Execute Trade with Kelly Gate Enforcement
// Replaces existing Execute Trade node (n35) JavaScript code
// Industry Standard: Thorp (2006) Quarter Kelly + Carver volatility targeting

const https = require('https');
const crypto = require('crypto');

const API_KEY = process.env.KRAKEN_API_KEY_PRO || '';
const API_SECRET = process.env.KRAKEN_PRIVATE_KEY_PRO || '';

if (!API_KEY || !API_SECRET) {
  return [{
    json: {
      status: 'ERROR_CREDENTIALS',
      reason: 'Missing KRAKEN_API_KEY_PRO or KRAKEN_PRIVATE_KEY_PRO',
      signal_direction: $json.signal?.direction || 'UNKNOWN'
    }
  }];
}

// ============================================================================
// EXTRACT SIGNAL DATA FROM DECISION GATE
// ============================================================================

const signal = $json.signal || {};
const direction = signal.direction || 'WAIT';
const confidence = signal.confidence || 0;

// Kelly metrics from Risk Engine
const kelly = signal.risk?.kellyFraction ||
              signal.risk?.kelly_fraction ||
              signal.kelly?.fraction || 0;

const rr = signal.risk?.rr || signal.risk?.reward_ratio || 1;
const winRate = signal.risk?.winRate || signal.risk?.win_rate || 0.45;
const atrPct = signal.risk?.atrPct || signal.risk?.atr_pct || 0.03;

// Get current balance
const balance = $json.balance || $json.account?.balance || 10000;

// ============================================================================
// KELLY GATE: Hard Stop for Negative EV
// ============================================================================

if (kelly <= 0 || !kelly) {
  return [{
    json: {
      status: 'KELLY_BLOCKED',
      reason: 'Kelly fraction <= 0 (negative expected value)',
      kelly_fraction: kelly,
      win_rate: winRate,
      reward_ratio: rr,
      ev: (winRate * rr) - (1 - winRate),
      signal_direction: direction,
      signal_confidence: confidence,
      timestamp: new Date().toISOString()
    }
  }];
}

// ============================================================================
// CONSECUTIVE LOSS CHECK (3-loss circuit breaker)
// ============================================================================

const recentTrades = $getWorkflowStaticData('recent_trades') || [];
const recentLosses = recentTrades.slice(-3).filter(t => t.result === 'LOSS').length;

if (recentLosses >= 3) {
  return [{
    json: {
      status: 'CIRCUIT_BREAKER_3LOSS',
      reason: 'Three consecutive losses - trading halted temporarily',
      recent_losses: recentLosses,
      signal_direction: direction
    }
  }];
}

// ============================================================================
// KELLY-SCALED POSITION SIZING (Quarter Kelly)
// ============================================================================

// Quarter Kelly: more conservative than full Kelly
const quarterKelly = kelly * 0.25;

// Volatility-scaled sizing (Carver method)
const annualVolTarget = 0.20; // 20% annual portfolio volatility target
const dailyVolTarget = annualVolTarget / Math.sqrt(252); // Convert to daily
const instrumentVol = Math.max(atrPct, 0.001); // Avoid division by zero
const volScaledFraction = dailyVolTarget / instrumentVol;

// Use the more conservative of the two
const effectiveKelly = Math.min(quarterKelly, volScaledFraction);

// Hard cap: never risk more than 5% per trade
const cappedFraction = Math.min(effectiveKelly, 0.05);

// Calculate position size in USD
const positionSizeUsd = balance * cappedFraction;
const minPositionSize = 50; // Minimum $50
const maxPositionSize = balance * 0.10; // Maximum 10% of balance

const finalPositionSize = Math.max(
  minPositionSize,
  Math.min(positionSizeUsd, maxPositionSize)
);

// ============================================================================
// CONFIDENCE GATE
// ============================================================================

const MIN_CONFIDENCE = parseInt(process.env.TRADE_MIN_CONFIDENCE || '65');

if (confidence < MIN_CONFIDENCE) {
  return [{
    json: {
      status: 'CONFIDENCE_TOO_LOW',
      reason: `Signal confidence ${confidence}% below minimum ${MIN_CONFIDENCE}%`,
      signal_direction: direction,
      signal_confidence: confidence,
      required_confidence: MIN_CONFIDENCE
    }
  }];
}

// ============================================================================
// KRAKEN API: SIGN AND EXECUTE ORDER
// ============================================================================

function getKrakenSignature(urlpath, data, secret) {
  const postdata = new URLSearchParams(data).toString();
  const encoded = crypto.createHash('sha256').update(postdata).digest();
  const signature = crypto
    .createHmac('sha512', Buffer.from(secret, 'base64'))
    .update(urlpath)
    .update(encoded)
    .digest('base64');
  return signature;
}

async function executeKrakenOrder() {
  return new Promise((resolve, reject) => {
    // Get current BTC price from market data
    const currentPrice = $json.market?.price || $json.price || 80000;

    // Validate position size is achievable
    const btcAmount = finalPositionSize / currentPrice;

    if (btcAmount < 0.0001) { // Kraken minimum
      resolve({
        status: 'ERROR_MINIMUM_SIZE',
        reason: `Position ${btcAmount} BTC below Kraken minimum (0.0001 BTC)`,
        usd_value: finalPositionSize,
        btc_amount: btcAmount,
        current_price: currentPrice
      });
      return;
    }

    // Prepare order based on signal direction
    let orderType = 'limit';
    let orderSide = direction === 'BUY' ? 'buy' : 'sell';
    let orderPrice = currentPrice;

    // For BUY: slightly below market to get fills
    // For SELL: slightly above market to get fills
    if (direction === 'BUY') {
      orderPrice = currentPrice * 0.995; // 0.5% below
    } else if (direction === 'SELL') {
      orderPrice = currentPrice * 1.005; // 0.5% above
    }

    const orderData = {
      pair: 'XXBTUSDT', // BTC/USD pair on Kraken
      type: orderType,
      ordertype: orderSide,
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
      }
    };

    const postdata = new URLSearchParams(orderData).toString();

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve({ error: data });
        }
      });
    });

    req.on('error', (e) => {
      resolve({ error: e.message });
    });

    req.write(postdata);
    req.end();
  });
}

// Execute order
const krakenResult = await executeKrakenOrder();

// ============================================================================
// RESPONSE: Success or Error
// ============================================================================

if (krakenResult.error && krakenResult.error.length > 0) {
  return [{
    json: {
      status: 'KRAKEN_ERROR',
      reason: krakenResult.error[0] || 'Unknown Kraken error',
      kelly_fraction: kelly,
      position_size_usd: finalPositionSize,
      signal_direction: direction
    }
  }];
}

// Success
const orderId = krakenResult.result?.txid?.[0] || 'UNKNOWN';
const description = `${direction} ${finalPositionSize.toFixed(2)} USD of BTC`;

return [{
  json: {
    status: 'ORDER_SUBMITTED',
    order_id: orderId,
    description: description,
    direction: direction,
    position_size_usd: finalPositionSize,
    kelly_fraction: kelly,
    kelly_fraction_type: 'quarter-kelly-volatility-scaled',
    confidence: confidence,
    win_rate: winRate,
    reward_ratio: rr,
    timestamp: new Date().toISOString(),
    kraken_response: krakenResult
  }
}];
