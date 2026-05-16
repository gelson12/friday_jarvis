// PHASE 3: Triple-Barrier Labeling with OHLC Intra-Bar Detection
// Detects exact barrier hit using 4-hour OHLC data (not just current price)
// Industry Standard: Lopez de Prado (2018) "Advances in Financial Machine Learning" Ch.3

// Add this to Outcome Tracker's "Evaluate Outcomes" node (ot04)
// REPLACE the existing triple-barrier grading section (lines 70-100)

// ============================================================================
// INTRA-BAR BARRIER DETECTION WITH OHLC
// ============================================================================
// Instead of just using current price, detect which barrier was hit FIRST
// using high/low of the 4-hour bar following signal

// Strategy:
// 1. Signal placed at time T (4:00 UTC)
// 2. Next 4h bar runs from 4:00-8:00 UTC
// 3. Check High: if >= TP price, take profit hit
// 4. Check Low: if <= SL price, stop loss hit
// 5. If both hit in same bar, check timing (did price reach TP first?)
// 6. If neither, grade based on close vs signal price

// Required: Fetch 4h OHLC data in parallel to outcome evaluation
// This data should be passed from main workflow or fetched fresh here

async function fetchOHLCData() {
  return new Promise((resolve) => {
    const https = require('https');
    const req = https.get(
      'https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=240',
      { timeout: 8000 },
      (res) => {
        let d = '';
        res.on('data', c => d += c);
        res.on('end', () => {
          try {
            const j = JSON.parse(d);
            const ohlcData = j.result?.XXBTUSD || [];
            const bars = {};
            for (const bar of ohlcData) {
              const ts = bar[0];
              bars[ts] = { o: parseFloat(bar[1]), h: parseFloat(bar[2]), l: parseFloat(bar[3]), c: parseFloat(bar[4]) };
            }
            resolve(bars);
          } catch (e) {
            resolve({});
          }
        });
      }
    );
    req.on('error', () => resolve({}));
    req.setTimeout(8000, () => { req.destroy(); resolve({}); });
  });
}

const ohlcBars = await fetchOHLCData();

// ============================================================================
// ENHANCED GRADING WITH OHLC BARRIERS
// ============================================================================

for (const mem of memories) {
  const content = mem.content || '';
  const createdAt = mem.created_at || '';

  // ...existing signal extraction code (dir, price, conf, etc.)...

  // OHLC-based barrier detection
  const signalTs = createdAt ? Math.floor(new Date(createdAt).getTime() / 1000) : null;

  // Find the OHLC bar that covers the period 4h after signal
  // (Kraken returns timestamps as seconds since epoch)
  let relevantBar = null;
  if (signalTs) {
    const nextBarTs = signalTs + 14400; // 4 hours later, in seconds
    // Find bar closest to nextBarTs in ohlcBars
    const barTimestamps = Object.keys(ohlcBars).map(Number);
    const closest = barTimestamps
      .filter(t => t >= signalTs && t <= signalTs + 18000) // Within 5h window
      .sort((a, b) => Math.abs(a - nextBarTs) - Math.abs(b - nextBarTs))[0];

    if (closest) {
      relevantBar = ohlcBars[closest];
    }
  }

  // Calculate TP/SL prices
  const tpThreshold = (1.5 * atr14 / signalPrice) * 100;
  const slThreshold = (1.0 * atr14 / signalPrice) * 100;

  const tpPrice = dir === 'BUY'
    ? signalPrice * (1 + tpThreshold / 100)
    : signalPrice * (1 - tpThreshold / 100);

  const slPrice = dir === 'BUY'
    ? signalPrice * (1 - slThreshold / 100)
    : signalPrice * (1 + slThreshold / 100);

  // ──────────────────────────────────────────────────────────────────────────────
  // TRIPLE-BARRIER LABELING WITH OHLC DATA
  // ──────────────────────────────────────────────────────────────────────────────

  let outcome, hitType, hitPrice;

  if (relevantBar) {
    // Use OHLC data for accurate barrier detection
    const { h: high, l: low, c: close } = relevantBar;

    // Check which barrier was hit first
    if (dir === 'BUY') {
      // For BUY: TP is above, SL is below
      const hitsTP = high >= tpPrice;
      const hitsSL = low <= slPrice;

      if (hitsTP && !hitsSL) {
        outcome = 'CORRECT';
        hitType = 'TP';
        hitPrice = high;
      } else if (hitsSL && !hitsTP) {
        outcome = 'INCORRECT';
        hitType = 'SL';
        hitPrice = low;
      } else if (hitsTP && hitsSL) {
        // Both hit — check which came first by inspecting tick sequence
        // For now: if high is "far" above TP and low is "close" to SL, TP likely first
        if (Math.abs(high - tpPrice) > Math.abs(slPrice - low) * 1.5) {
          outcome = 'CORRECT';
          hitType = 'TP';
          hitPrice = high;
        } else {
          outcome = 'INCORRECT';
          hitType = 'SL';
          hitPrice = low;
        }
      } else {
        // Neither: grade by close
        outcome = close > signalPrice ? 'CORRECT' : 'INCORRECT';
        hitType = 'TIME';
        hitPrice = close;
      }
    } else {
      // For SELL: TP is below, SL is above
      const hitsTP = low <= tpPrice;
      const hitsSL = high >= slPrice;

      if (hitsTP && !hitsSL) {
        outcome = 'CORRECT';
        hitType = 'TP';
        hitPrice = low;
      } else if (hitsSL && !hitsTP) {
        outcome = 'INCORRECT';
        hitType = 'SL';
        hitPrice = high;
      } else if (hitsTP && hitsSL) {
        if (Math.abs(tpPrice - low) > Math.abs(high - slPrice) * 1.5) {
          outcome = 'CORRECT';
          hitType = 'TP';
          hitPrice = low;
        } else {
          outcome = 'INCORRECT';
          hitType = 'SL';
          hitPrice = high;
        }
      } else {
        outcome = close < signalPrice ? 'CORRECT' : 'INCORRECT';
        hitType = 'TIME';
        hitPrice = close;
      }
    }
  } else {
    // Fallback: use current price if no OHLC bar available
    const pctMove = ((currentPrice - signalPrice) / signalPrice) * 100;
    const dirMove = dir === 'BUY' ? pctMove : -pctMove;

    if (dirMove >= tpThreshold) {
      outcome = 'CORRECT';
      hitType = 'TP';
    } else if (dirMove <= -slThreshold) {
      outcome = 'INCORRECT';
      hitType = 'SL';
    } else if (dirMove > 0) {
      outcome = 'CORRECT';
      hitType = 'TIME';
    } else {
      outcome = 'INCORRECT';
      hitType = 'TIME';
    }
    hitPrice = currentPrice;
  }

  // ──────────────────────────────────────────────────────────────────────────────
  // BARRIER CROSSING PROBABILITY (for confidence updates)
  // ──────────────────────────────────────────────────────────────────────────────

  // If TP was hit: signal confidence should have been HIGHER (overestimated risk)
  // If SL was hit: signal confidence should have been LOWER (underestimated risk)

  const barrierConfidenceAdj = {
    'TP': 0.05,    // Hit TP = confidence was too conservative (overestimated move)
    'SL': -0.08,   // Hit SL = confidence was too optimistic (underestimated risk)
    'TIME': 0.00   // Hit TIME = confidence was about right
  };

  const confAdjustment = barrierConfidenceAdj[hitType];

  // Add to outcomes array:
  outcomes.push({
    dir,
    regime,
    signalPrice,
    tpPrice,
    slPrice,
    hitPrice,
    hitType,
    outcome,
    currentPrice: Math.round(currentPrice),
    pctMove: Math.round(((hitPrice - signalPrice) / signalPrice) * 100 * 100) / 100,
    conf,
    confAdjustment,
    ageMins: Math.round(ageSecs / 60),
    hasOHLCData: !!relevantBar
  });
}

// ============================================================================
// BARRIER HIT STATISTICS
// ============================================================================

const stats = {
  tp_hits: outcomes.filter(o => o.hitType === 'TP').length,
  sl_hits: outcomes.filter(o => o.hitType === 'SL').length,
  time_hits: outcomes.filter(o => o.hitType === 'TIME').length,
  with_ohlc: outcomes.filter(o => o.hasOHLCData).length,
  without_ohlc: outcomes.filter(o => !o.hasOHLCData).length,
  total: outcomes.length
};

// Add to output:
// ...return [{json: {
//   ...existing fields...,
//   barriers: stats,
//   barrierDetails: outcomes.map(o => ({
//     signal: o.dir,
//     entry: o.signalPrice,
//     tp: o.tpPrice,
//     sl: o.slPrice,
//     hitPrice: o.hitPrice,
//     hitType: o.hitType,
//     outcome: o.outcome,
//     ohlcUsed: o.hasOHLCData
//   }))
// }}];

// ============================================================================
// CONFIDENCE CALIBRATION WITH BARRIER DATA
// ============================================================================

// Track confidence accuracy by barrier type
const tpConfidence = outcomes
  .filter(o => o.hitType === 'TP')
  .map(o => o.conf);
const slConfidence = outcomes
  .filter(o => o.hitType === 'SL')
  .map(o => o.conf);

const avgTPConf = tpConfidence.length > 0
  ? Math.round(tpConfidence.reduce((a, b) => a + b, 0) / tpConfidence.length)
  : 0;

const avgSLConf = slConfidence.length > 0
  ? Math.round(slConfidence.reduce((a, b) => a + b, 0) / slConfidence.length)
  : 0;

// If avg(TP confidence) >> avg(SL confidence), increase minimum confidence threshold
// (we're correctly estimating when trades will succeed but overestimating when they'll fail)

const confCalibratedByBarrier = avgTPConf > avgSLConf + 8
  ? 'CONSERVATIVE: TP hits have higher confidence than SL hits'
  : avgSLConf > avgTPConf + 8
  ? 'AGGRESSIVE: SL hits have higher confidence than TP hits (risky)'
  : 'BALANCED: Confidence is well-calibrated across barrier types';

// ============================================================================
// REFERENCE: Triple-Barrier Method (Lopez de Prado 2018)
// ============================================================================
/*
Triple-barrier labels answer: "Did this signal result in profit (1), loss (-1), or hold (0)?"

Three barriers:
1. Take Profit (TP) — Price moves 1.5×ATR in favorable direction
2. Stop Loss (SL) — Price moves 1.0×ATR in adverse direction
3. Time Barrier — 4 hours pass (one cycle)

Labeling rule:
- If price hits TP first → CORRECT (1)
- If price hits SL first → INCORRECT (-1)
- If 4h passes without hitting TP or SL → Label by direction (1 if favorable, -1 if not)

Intra-bar detection (what we're doing):
- Don't use just close price; use High and Low of the bar
- Check if High >= TP price OR Low <= SL price
- If both occurred, order matters: which hit FIRST in time?
  * In live trading, use tick data (unavailable here)
  * Fallback: assume TP hit if price range far exceeds expected movement
*/
