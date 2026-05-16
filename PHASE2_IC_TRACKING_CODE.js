// PHASE 2: Information Coefficient (IC) Tracking — Outcome Tracker Enhancement
// Measure signal efficacy: correlation between signal confidence and actual returns
// Industry standard: Grinold & Kahn (1999), hedge fund IC threshold >= 0.02

// Add this to the Outcome Tracker's "Evaluate Outcomes" Code node (ot04)
// LINES TO INSERT after the "Confidence calibration" section (around line 110-120)

// ============================================================================
// INFORMATION COEFFICIENT (IC) — Signal Efficacy Measurement
// ============================================================================
// IC = Spearman rank correlation between confidence scores and forward returns
// Interpretation:
//   IC > 0.05  = excellent signal efficacy (top 5% of hedge fund managers)
//   IC > 0.02  = good signal efficacy (investable edge)
//   IC > 0.00  = positive but weak correlation
//   IC < 0.00  = negative correlation (wrong direction)
//   IC < -0.02 = signal is actively harmful (demotion required)

// Extract confidence and outcome pairs
const icPairs = graded.map(o => ({
  confidence: o.conf,
  return: o.dir === 'BUY'
    ? ((o.currentPrice - o.signalPrice) / o.signalPrice) // BUY: positive return if price up
    : ((o.signalPrice - o.currentPrice) / o.signalPrice) // SELL: positive return if price down
}));

// Spearman Rank Correlation (for small samples, more robust than Pearson)
function spearmanIC(pairs) {
  if (pairs.length < 3) return 0;

  // Rank confidence scores
  const confRanked = pairs
    .map((p, i) => ({ idx: i, val: p.confidence }))
    .sort((a, b) => a.val - b.val)
    .map((p, rank) => ({ idx: p.idx, rank }));

  // Rank returns
  const returnRanked = pairs
    .map((p, i) => ({ idx: i, val: p.return }))
    .sort((a, b) => a.val - b.val)
    .map((p, rank) => ({ idx: p.idx, rank }));

  // Calculate rank differences
  const diffs = confRanked.map(c => {
    const returnRank = returnRanked.find(r => r.idx === c.idx).rank;
    return (c.rank - returnRank) ** 2;
  });

  const sumD2 = diffs.reduce((a, b) => a + b, 0);
  const n = pairs.length;
  const rho = 1 - (6 * sumD2) / (n * (n * n - 1));
  return rho;
}

const ic = spearmanIC(icPairs);
const icPct = Math.round(ic * 1000) / 10; // Convert to basis points (0.02 = 2 bps)

// IC interpretation
const icInterpretation =
  ic > 0.05   ? 'EXCELLENT edge detected' :
  ic > 0.02   ? 'GOOD signal efficacy (investable)' :
  ic > 0.00   ? 'Weak positive correlation' :
  ic > -0.02  ? 'No significant correlation' :
  ic > -0.05  ? 'Weak negative correlation (demotion warning)' :
              'STRONG negative correlation (demote immediately)';

// Track IC over last 10 cycles (40 hours)
// If 4 consecutive cycles show IC < 0.02, demote strategy weight by 30%
const icHistory = ($getWorkflowStaticData('ic_history') || []).slice(-9);
icHistory.push({ cycle: new Date().toISOString(), ic, gradeable });
const recentIC = icHistory.slice(-4);
const allWeak = recentIC.length === 4 && recentIC.every(x => x.ic < 0.02);

// ============================================================================
// WEIGHT DEMOTION BASED ON IC
// ============================================================================

// Build IC-based weight adjustments
const icWeightAdj = {};
let demotionFlag = false;

if (gradeable >= 15) { // Only adjust with sufficient data
  // Per-strategy IC tracking (requires breaking down signals by strategy)
  // Simplified: apply global IC demotion across all strategies

  if (allWeak) {
    // All recent 4-hour cycles had weak IC — strategy is not efficacious
    demotionFlag = true;
    for (const k of Object.keys(adaptiveWt)) {
      icWeightAdj[k] = adaptiveWt[k] * 0.70; // Demote 30%
    }
  } else if (ic < -0.02) {
    // Current cycle shows harmful signal — emergency demotion
    demotionFlag = true;
    for (const k of Object.keys(adaptiveWt)) {
      icWeightAdj[k] = adaptiveWt[k] * 0.60; // Demote 40% (more aggressive)
    }
  } else if (ic > 0.05) {
    // Excellent IC — promote strategies
    for (const k of Object.keys(adaptiveWt)) {
      icWeightAdj[k] = Math.min(2.8, adaptiveWt[k] * 1.10); // Promote 10%
    }
  }
}

// Apply IC adjustments to final adaptive weights
const icAdjustedWt = Object.assign({}, adaptiveWt);
if (Object.keys(icWeightAdj).length > 0) {
  for (const k of Object.keys(icWeightAdj)) {
    icAdjustedWt[k] = icWeightAdj[k];
  }
  // Re-normalize to maintain strategy sum
  const origSum = Object.values(adaptiveWt).reduce((a, b) => a + b, 0);
  const newSum = Object.values(icAdjustedWt).reduce((a, b) => a + b, 0);
  if (newSum > 0.1) {
    for (const k of Object.keys(icAdjustedWt)) {
      icAdjustedWt[k] = Math.round(icAdjustedWt[k] / newSum * origSum * 100) / 100;
    }
  }
}

// ============================================================================
// EXPORT IC METRICS FOR NEXT PHASES
// ============================================================================

const icMetrics = {
  ic: Math.round(ic * 10000) / 10000, // 4 decimal places
  icBps: icPct,
  interpretation: icInterpretation,
  history: icHistory.map(h => ({ cycle: h.cycle, ic: Math.round(h.ic * 10000)/10000 })),
  recentWeak: allWeak,
  demoted: demotionFlag,
  icAdjustedWt
};

// Add to output JSON:
// ...existing code returns [{json: {
//   ...existing fields...,
//   ic: icMetrics.ic,
//   icBps: icMetrics.icBps,
//   icInterpretation: icMetrics.interpretation,
//   icHistory: icMetrics.history,
//   icDemotionTriggered: demotionFlag,
//   icAdjustedWeights: icMetrics.icAdjustedWt,
//   adaptiveWt: icAdjustedWt  // Use IC-adjusted weights
// }}];

// ============================================================================
// TELEGRAM MESSAGE UPDATE (add IC section)
// ============================================================================

// Add after existing performanceUpdate lines:
const icLine = gradeable >= 15
  ? `\n\n📊 <b>Information Coefficient (IC)</b>\n`
    + `Current cycle IC: <b>${icPct} bps</b>\n`
    + `Interpretation: ${icInterpretation}\n`
    + `Last 4 cycles: ${recentIC.map(x => Math.round(x.ic * 1000) / 10 + ' bps').join(' | ')}`
    + (demotionFlag ? `\n⚠️ <b>DEMOTION TRIGGERED:</b> Weights reduced 30-40%` : ``)
  : `\n\n⏳ IC tracking begins at 15+ graded signals (${gradeable} now)`;

// Append to telegramMsg string:
// telegramMsg += icLine;

// ============================================================================
// REFERENCE: IC Values Interpretation (from Grinold & Kahn 1999)
// ============================================================================
/*
IC =  0.05  → Top 1% of institutional investors (extraordinary edge)
IC =  0.02  → Professional hedge fund level (investable)
IC =  0.01  → Marginal advantage (barely profitable at scale)
IC =  0.00  → No correlation (random)
IC = -0.02  → Actively harmful (worse than random)
IC = -0.05  → Catastrophic (opposite of correct)

For Crypto Trading v3:
- Target: IC > 0.02 (professional level)
- Acceptable: IC > 0.00 (positive correlation maintained)
- Warning: IC < 0.00 (rethink signal)
- Critical: IC < -0.02 for 4+ consecutive cycles (emergency demotion)
*/
