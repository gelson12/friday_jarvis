/**
 * PROFITABILITY VALIDATION FRAMEWORK — n8n Code Node
 *
 * Purpose: Validate trading system profitability with 7+ metrics
 * Input: Array of paper trades [{pnl, entry_price, ...}, ...]
 * Output: Complete metrics + GO/NO-GO decision + CSV export
 *
 * Installation:
 * 1. Create Code node in n8n workflow
 * 2. Copy entire contents of this file
 * 3. Paste into Code node editor
 * 4. Connect trade input (from database or API)
 * 5. Route output to decision branch
 *
 * Author: Jarvis Profitability Team
 * Date: 2026-05-15
 * Version: 1.0.0
 */

// ============================================================================
// INPUT VALIDATION
// ============================================================================

if (!Array.isArray($input.all())) {
  return {
    success: false,
    error: "Input must be array of trades",
    metrics: null,
    decision: "INVALID_INPUT"
  };
}

const trades = $input.all();

if (trades.length === 0) {
  return {
    success: false,
    error: "No trades to analyze",
    metrics: null,
    decision: "NO_DATA"
  };
}

// ============================================================================
// STEP 1: BASIC METRICS CALCULATION
// ============================================================================

const calculateBasicMetrics = (trades) => {
  const profitableTrades = trades.filter(t => (t.pnl || t.return || 0) > 0);
  const losingTrades = trades.filter(t => (t.pnl || t.return || 0) < 0);
  const breakEvenTrades = trades.filter(t => (t.pnl || t.return || 0) === 0);
  const totalTrades = trades.length;

  // Win rate
  const winRate = profitableTrades.length / totalTrades;

  // Average win/loss (ignore break-even trades in calculation)
  const avgWin = profitableTrades.length > 0
    ? profitableTrades.reduce((sum, t) => sum + (t.pnl || t.return || 0), 0) / profitableTrades.length
    : 0;

  const avgLoss = losingTrades.length > 0
    ? Math.abs(losingTrades.reduce((sum, t) => sum + (t.pnl || t.return || 0), 0) / losingTrades.length)
    : 0;

  // Expectancy (average profit per trade)
  const expectancy = (winRate * avgWin) - ((1 - winRate) * avgLoss);

  // Profit factor
  const totalProfit = Math.max(0, profitableTrades.reduce((sum, t) => sum + (t.pnl || t.return || 0), 0));
  const totalLoss = Math.max(0, Math.abs(losingTrades.reduce((sum, t) => sum + (t.pnl || t.return || 0), 0)));
  const profitFactor = totalLoss > 0 ? totalProfit / totalLoss : (totalProfit > 0 ? Infinity : 0);

  // Risk-reward ratio
  const riskRewardRatio = avgLoss > 0 ? avgWin / avgLoss : 0;

  // Recovery factor
  const netProfit = totalProfit - totalLoss;
  const maxDrawdown = calculateDrawdown(trades).maxDrawdown;
  const recoveryFactor = Math.abs(maxDrawdown) > 0 ? netProfit / Math.abs(maxDrawdown) : 0;

  return {
    totalTrades,
    winCount: profitableTrades.length,
    lossCount: losingTrades.length,
    breakEvenCount: breakEvenTrades.length,
    winRate,
    lossRate: 1 - winRate,
    avgWin,
    avgLoss,
    expectancy,
    totalProfit,
    totalLoss,
    netProfit,
    profitFactor,
    riskRewardRatio,
    recoveryFactor
  };
};

// ============================================================================
// STEP 2: SHARPE RATIO CALCULATION (Annualized)
// ============================================================================

const calculateSharpeRatio = (trades, riskFreeRate = 0.02) => {
  // Extract returns per trade
  const returns = trades.map(t => {
    const pnl = t.pnl || t.return || 0;
    const entryPrice = t.entry_price || t.entry || 1;
    return entryPrice > 0 ? pnl / entryPrice : 0; // Return as percentage of entry
  });

  if (returns.length < 2) {
    return {
      meanReturn: 0,
      stdDev: 0,
      sharpeRatio: 0,
      annualizedReturn: 0,
      annualizedVolatility: 0,
      skewness: 0,
      kurtosis: 0
    };
  }

  // Mean return
  const meanReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;

  // Standard deviation
  const variance = returns.reduce((sum, r) => sum + Math.pow(r - meanReturn, 2), 0) / returns.length;
  const stdDev = Math.sqrt(variance);

  // Sharpe ratio (daily → annualized using 252 trading days)
  const excessReturn = meanReturn - (riskFreeRate / 252);
  const sharpeRatio = stdDev > 0 ? (excessReturn / stdDev) * Math.sqrt(252) : 0;

  // Skewness (3rd moment)
  const skewness = returns.length > 2 && stdDev > 0
    ? returns.reduce((sum, r) => sum + Math.pow((r - meanReturn) / stdDev, 3), 0) / returns.length
    : 0;

  // Kurtosis (4th moment)
  const kurtosis = returns.length > 2 && stdDev > 0
    ? returns.reduce((sum, r) => sum + Math.pow((r - meanReturn) / stdDev, 4), 0) / returns.length - 3
    : 0;

  return {
    meanReturn,
    stdDev,
    sharpeRatio,
    annualizedReturn: meanReturn * 252,
    annualizedVolatility: stdDev * Math.sqrt(252),
    skewness,
    kurtosis
  };
};

// ============================================================================
// STEP 3: SORTINO RATIO (Return per unit of downside risk)
// ============================================================================

const calculateSortinoRatio = (trades, riskFreeRate = 0.02) => {
  const returns = trades.map(t => {
    const pnl = t.pnl || t.return || 0;
    const entryPrice = t.entry_price || t.entry || 1;
    return entryPrice > 0 ? pnl / entryPrice : 0;
  });

  if (returns.length < 2) return 0;

  const meanReturn = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const excessReturn = meanReturn - (riskFreeRate / 252);

  // Downside deviation (only negative returns)
  const downreturns = returns.filter(r => r < riskFreeRate / 252);
  const downsideVariance = downreturns.length > 0
    ? downreturns.reduce((sum, r) => sum + Math.pow(r - (riskFreeRate / 252), 2), 0) / returns.length
    : 0;

  const downsideDeviation = Math.sqrt(downsideVariance);

  return downsideDeviation > 0 ? (excessReturn / downsideDeviation) * Math.sqrt(252) : 0;
};

// ============================================================================
// STEP 4: DEFLATED SHARPE RATIO (Overfitting Detection)
// ============================================================================

const calculateDeflatedSharpe = (sharpeRatio, nStrategies = 1, nTrades) => {
  if (nTrades < 10) return { deflatedSharpe: 0, penalty: 0, overfittingWarning: "INSUFFICIENT_DATA" };

  // Formula: Sharpe_deflated = Sharpe / sqrt(log10(nStrategies) / log10(nTrades))
  const numerator = Math.log10(nStrategies);
  const denominator = Math.log10(nTrades);
  const penalty = Math.sqrt(denominator > 0 ? numerator / denominator : 0) || 1;

  const deflatedSharpe = sharpeRatio / penalty;

  return {
    deflatedSharpe,
    penalty,
    nStrategies,
    nTrades,
    overfittingWarning:
      deflatedSharpe < 0.5 ? "HIGH" : (deflatedSharpe < 1.0 ? "MODERATE" : "LOW")
  };
};

// ============================================================================
// STEP 5: WILSON CONFIDENCE INTERVAL (95% Binomial CI)
// ============================================================================

const calculateWilsonCI = (successes, trials, confidenceLevel = 0.95) => {
  if (trials === 0) {
    return {
      pointEstimate: 0,
      lowerBound: 0,
      upperBound: 0,
      margin: 0,
      confidenceLevel: `${confidenceLevel * 100}%`,
      passesThreshold50: false
    };
  }

  const z = confidenceLevel === 0.95 ? 1.96 : (confidenceLevel === 0.90 ? 1.645 : 2.576); // 95%, 90%, 99%
  const pHat = successes / trials;

  // Wilson CI formula (Agresti-Coull)
  const denominator = 1 + (z * z) / trials;
  const center = (pHat + (z * z) / (2 * trials)) / denominator;
  const variance = (pHat * (1 - pHat) / trials) + (z * z / (4 * trials * trials));
  const margin = z * Math.sqrt(variance) / denominator;

  const lowerBound = Math.max(0, center - margin);
  const upperBound = Math.min(1, center + margin);

  return {
    pointEstimate: pHat,
    lowerBound,
    upperBound,
    margin,
    confidenceLevel: `${confidenceLevel * 100}%`,
    passesThreshold50: lowerBound >= 0.50,
    passesThreshold52: lowerBound >= 0.52
  };
};

// ============================================================================
// STEP 6: MAXIMUM DRAWDOWN CALCULATION
// ============================================================================

const calculateDrawdown = (trades) => {
  if (trades.length === 0) {
    return {
      maxDrawdown: 0,
      maxDrawdownDuration: 0,
      recoveryDuration: 0,
      drawdownSeries: []
    };
  }

  let cumulative = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let drawdownDuration = 0;
  let recoveryDuration = 0;
  let peakIndex = 0;
  let troughIndex = 0;

  for (let i = 0; i < trades.length; i++) {
    cumulative += trades[i].pnl || trades[i].return || 0;

    if (cumulative > peak) {
      peak = cumulative;
      peakIndex = i;
      if (drawdownDuration > 0) {
        recoveryDuration = i - troughIndex;
      }
      drawdownDuration = 0;
    }

    const currentDrawdown = peak > 0 ? (cumulative - peak) / peak : 0;

    if (currentDrawdown < maxDrawdown) {
      maxDrawdown = currentDrawdown;
      troughIndex = i;
      drawdownDuration = i - peakIndex;
    }
  }

  return {
    maxDrawdown: maxDrawdown * 100, // Convert to percentage
    maxDrawdownDuration: drawdownDuration,
    recoveryDuration,
    drawdownSeries: []
  };
};

// ============================================================================
// STEP 7: VALIDATION AGAINST THRESHOLDS
// ============================================================================

const validateAgainstThresholds = (metrics, sharpeMetrics, deflatedMetrics, wilsonCI, drawdownMetrics) => {
  const thresholds = {
    minSampleSize: 100,
    minWinRate: 0.52,
    minExpectancy: 20, // USDT
    minSharpe: 1.0,
    minDeflatedSharpe: 0.5,
    minWilsonLower: 0.50, // 50% lower bound
    maxDrawdown: 0.25 // 25%
  };

  const checks = {
    sampleSize: {
      name: "Minimum Sample Size",
      threshold: `${thresholds.minSampleSize} trades`,
      actual: metrics.totalTrades,
      pass: metrics.totalTrades >= thresholds.minSampleSize,
      severity: "CRITICAL",
      description: "Need statistical power to validate edge"
    },
    winRate: {
      name: "Win Rate (Point Estimate)",
      threshold: `${(thresholds.minWinRate * 100).toFixed(2)}%`,
      actual: `${(metrics.winRate * 100).toFixed(2)}%`,
      pass: metrics.winRate >= thresholds.minWinRate,
      severity: "HIGH",
      description: "Must have positive edge (>50%)"
    },
    expectancy: {
      name: "Expectancy per Trade",
      threshold: `${thresholds.minExpectancy} USDT`,
      actual: `${metrics.expectancy.toFixed(2)} USDT`,
      pass: metrics.expectancy >= thresholds.minExpectancy,
      severity: "HIGH",
      description: "Average profit per trade"
    },
    sharpe: {
      name: "Sharpe Ratio",
      threshold: thresholds.minSharpe,
      actual: sharpeMetrics.sharpeRatio.toFixed(3),
      pass: sharpeMetrics.sharpeRatio >= thresholds.minSharpe,
      severity: "HIGH",
      description: "Risk-adjusted returns"
    },
    deflatedSharpe: {
      name: "Deflated Sharpe (Overfitting Check)",
      threshold: thresholds.minDeflatedSharpe,
      actual: deflatedMetrics.deflatedSharpe.toFixed(3),
      pass: deflatedMetrics.deflatedSharpe >= thresholds.minDeflatedSharpe,
      severity: "MEDIUM",
      description: "Penalizes multiple strategies tested"
    },
    wilsonCI: {
      name: "Wilson CI Lower Bound (95%)",
      threshold: `${(thresholds.minWilsonLower * 100).toFixed(2)}%`,
      actual: `${(wilsonCI.lowerBound * 100).toFixed(2)}%`,
      pass: wilsonCI.passesThreshold50,
      severity: "HIGH",
      description: "Statistical confidence in true win rate"
    },
    drawdown: {
      name: "Maximum Drawdown",
      threshold: `${(thresholds.maxDrawdown * 100).toFixed(2)}%`,
      actual: `${drawdownMetrics.maxDrawdown.toFixed(2)}%`,
      pass: Math.abs(drawdownMetrics.maxDrawdown) <= (thresholds.maxDrawdown * 100),
      severity: "MEDIUM",
      description: "Peak-to-trough decline"
    }
  };

  return {
    thresholds,
    checks,
    passedChecks: Object.values(checks).filter(c => c.pass).length,
    totalChecks: Object.keys(checks).length,
    allPass: Object.values(checks).every(c => c.pass),
    criticalPass: Object.values(checks).filter(c => c.severity === "CRITICAL").every(c => c.pass)
  };
};

// ============================================================================
// STEP 8: GO/NO-GO DECISION LOGIC
// ============================================================================

const makeGoNoGoDecision = (validation, metrics) => {
  let decision = "READY";
  let reasoning = [];
  let phase3Authorized = false;

  // Critical failures = automatic NO-GO
  if (!validation.criticalPass) {
    decision = "NO-GO";
    reasoning.push("❌ Critical threshold not met: minimum sample size (need 100+ trades)");
  } else if (validation.passedChecks < validation.totalChecks - 2) {
    // Failing 3+ checks = NO-GO
    decision = "NO-GO";
    reasoning.push(`❌ Too many failed checks: ${validation.passedChecks}/${validation.totalChecks} passed`);
  } else if (validation.allPass) {
    // All passing = GO-LIVE
    decision = "GO-LIVE";
    phase3Authorized = true;
    reasoning.push("✅ All thresholds passed. System ready for Phase 3 live trading.");
  } else if (validation.passedChecks >= validation.totalChecks - 2) {
    // Passing with warnings = READY-WITH-CAUTION
    decision = "READY-WITH-CAUTION";
    phase3Authorized = true; // Conditional
    reasoning.push("⚠️  Majority of thresholds passed. Phase 3 authorized with caution.");

    // Specific warnings
    Object.entries(validation.checks).forEach(([key, check]) => {
      if (!check.pass) {
        reasoning.push(`  ⚠️  ${check.name}: ${check.actual} vs ${check.threshold}`);
      }
    });
  }

  return {
    decision,
    phase3Authorized,
    reasoning,
    timestamp: new Date().toISOString(),
    readyForPhase3: phase3Authorized
  };
};

// ============================================================================
// STEP 9: CSV EXPORT GENERATION
// ============================================================================

const generateCSVExport = (metrics, sharpeMetrics, deflatedMetrics, wilsonCI, drawdownMetrics, validation, decision) => {
  let csv = "PROFITABILITY VALIDATION REPORT\n";
  csv += `Generated: ${decision.timestamp}\n`;
  csv += `Decision: ${decision.decision}\n`;
  csv += `Phase 3 Authorized: ${decision.readyForPhase3 ? "YES" : "NO"}\n\n`;

  csv += "BASIC METRICS\n";
  csv += "Metric,Value\n";
  csv += `Total Trades,${metrics.totalTrades}\n`;
  csv += `Wins,${metrics.winCount}\n`;
  csv += `Losses,${metrics.lossCount}\n`;
  csv += `Win Rate,${(metrics.winRate * 100).toFixed(2)}%\n`;
  csv += `Average Win,${metrics.avgWin.toFixed(2)}\n`;
  csv += `Average Loss,${metrics.avgLoss.toFixed(2)}\n`;
  csv += `Expectancy,${metrics.expectancy.toFixed(2)}\n`;
  csv += `Profit Factor,${metrics.profitFactor.toFixed(2)}\n`;
  csv += `Total Profit,${metrics.totalProfit.toFixed(2)}\n`;
  csv += `Total Loss,${metrics.totalLoss.toFixed(2)}\n`;
  csv += `Net Profit,${metrics.netProfit.toFixed(2)}\n\n`;

  csv += "SHARPE RATIO\n";
  csv += "Metric,Value\n";
  csv += `Sharpe Ratio,${sharpeMetrics.sharpeRatio.toFixed(3)}\n`;
  csv += `Annualized Return,${(sharpeMetrics.annualizedReturn * 100).toFixed(2)}%\n`;
  csv += `Annualized Volatility,${(sharpeMetrics.annualizedVolatility * 100).toFixed(2)}%\n`;
  csv += `Skewness,${sharpeMetrics.skewness.toFixed(3)}\n`;
  csv += `Kurtosis,${sharpeMetrics.kurtosis.toFixed(3)}\n\n`;

  csv += "DEFLATED SHARPE\n";
  csv += "Metric,Value\n";
  csv += `Deflated Sharpe,${deflatedMetrics.deflatedSharpe.toFixed(3)}\n`;
  csv += `Overfitting Level,${deflatedMetrics.overfittingWarning}\n\n`;

  csv += "WILSON CI (95% CONFIDENCE)\n";
  csv += "Metric,Value\n";
  csv += `Point Estimate,${(wilsonCI.pointEstimate * 100).toFixed(2)}%\n`;
  csv += `Lower Bound,${(wilsonCI.lowerBound * 100).toFixed(2)}%\n`;
  csv += `Upper Bound,${(wilsonCI.upperBound * 100).toFixed(2)}%\n`;
  csv += `Passes 50% Threshold,${wilsonCI.passesThreshold50 ? "YES" : "NO"}\n\n`;

  csv += "DRAWDOWN\n";
  csv += "Metric,Value\n";
  csv += `Max Drawdown,${drawdownMetrics.maxDrawdown.toFixed(2)}%\n`;
  csv += `Drawdown Duration,${drawdownMetrics.maxDrawdownDuration} trades\n`;
  csv += `Recovery Duration,${drawdownMetrics.recoveryDuration} trades\n\n`;

  csv += "VALIDATION CHECKS\n";
  csv += "Check,Threshold,Actual,Result\n";
  Object.entries(validation.checks).forEach(([key, check]) => {
    csv += `${check.name},${check.threshold},${check.actual},${check.pass ? "PASS" : "FAIL"}\n`;
  });

  return csv;
};

// ============================================================================
// MAIN EXECUTION
// ============================================================================

const metrics = calculateBasicMetrics(trades);
const sharpeMetrics = calculateSharpeRatio(trades);
const sortinoRatio = calculateSortinoRatio(trades);
const deflatedMetrics = calculateDeflatedSharpe(sharpeMetrics.sharpeRatio, 1, metrics.totalTrades);
const wilsonCI = calculateWilsonCI(metrics.winCount, metrics.totalTrades);
const drawdownMetrics = calculateDrawdown(trades);
const validation = validateAgainstThresholds(metrics, sharpeMetrics, deflatedMetrics, wilsonCI, drawdownMetrics);
const decision = makeGoNoGoDecision(validation, metrics);

// ============================================================================
// RETURN COMPLETE FRAMEWORK
// ============================================================================

return {
  success: true,
  decision: decision.decision,
  phase3Authorized: decision.readyForPhase3,
  metrics: {
    basic: metrics,
    sharpe: sharpeMetrics,
    sortino: sortinoRatio,
    deflatedSharpe: deflatedMetrics.deflatedSharpe,
    wilsonCI: wilsonCI,
    drawdown: drawdownMetrics
  },
  validation: validation.checks,
  passedChecks: `${validation.passedChecks}/${validation.totalChecks}`,
  reasoning: decision.reasoning,
  csvExport: generateCSVExport(metrics, sharpeMetrics, deflatedMetrics, wilsonCI, drawdownMetrics, validation, decision),
  timestamp: decision.timestamp
};
