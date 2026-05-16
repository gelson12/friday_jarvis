/**
 * SIGNAL BLENDING FORMULA - N8N CODE NODE
 * López de Prado Weighted Ensemble by Information Coefficient
 *
 * Inputs:
 *   - strategyScore: Rule-based confidence (0-1)
 *   - claudeScore: Claude AI confidence (0-1)
 *   - groqScore: Groq AI fallback confidence (0-1)
 *   - regime: "trending" | "ranging" | "volatile"
 *
 * Output:
 *   {
 *     blendedConfidence: number,
 *     shouldTrade: boolean,
 *     weights: {strategy, claude, groq},
 *     thresholdUsed: number,
 *     wilsonCI: {lower, upper, center},
 *     signalQuality: "high" | "medium" | "low",
 *     regimeAdjustment: number
 *   }
 */

// ============================================================================
// 1. CALIBRATION TABLE: IC VALUES BY REGIME
// ============================================================================
// Information Coefficient (correlation between signal and returns)
// Updated quarterly from historical backtests

const IC_CALIBRATION = {
  trending: {
    strategy: 0.45,    // Rule-based performs well in trends
    claude: 0.52,      // Claude excels with pattern recognition
    groq: 0.48,        // Groq solid fallback
    threshold: 0.55,   // 55% confidence requirement
    regimeWeight: 1.0  // No penalty in trending
  },
  ranging: {
    strategy: 0.32,    // Rule-based struggles in ranges
    claude: 0.48,      // Claude adapts to mean reversion
    groq: 0.45,        // Groq competitive here
    threshold: 0.62,   // Higher threshold (less signal quality)
    regimeWeight: 0.85 // Apply 15% penalty
  },
  volatile: {
    strategy: 0.18,    // Rule-based breaks down
    claude: 0.38,      // Claude struggles with noise
    groq: 0.35,        // Groq also degraded
    threshold: 0.70,   // Very high threshold required
    regimeWeight: 0.70 // Apply 30% penalty
  }
};

// Default regime if not specified
const DEFAULT_REGIME = 'trending';

// ============================================================================
// 2. WEIGHTED ENSEMBLE CALCULATION
// ============================================================================

function calculateWeights(regime) {
  const config = IC_CALIBRATION[regime] || IC_CALIBRATION[DEFAULT_REGIME];

  // Normalize IC values to weights
  const icSum = config.strategy + config.claude + config.groq;

  return {
    strategy: config.strategy / icSum,
    claude: config.claude / icSum,
    groq: config.groq / icSum,
    regime
  };
}

function blendSignals(strategyScore, claudeScore, groqScore, regime = DEFAULT_REGIME) {
  // Validate inputs
  if (![strategyScore, claudeScore, groqScore].every(s =>
    typeof s === 'number' && s >= 0 && s <= 1)) {
    throw new Error('All scores must be numbers between 0 and 1');
  }

  const weights = calculateWeights(regime);
  const config = IC_CALIBRATION[regime] || IC_CALIBRATION[DEFAULT_REGIME];

  // Weighted ensemble: w_i = IC_i / Σ(IC_all)
  const blendedConfidence =
    weights.strategy * strategyScore +
    weights.claude * claudeScore +
    weights.groq * groqScore;

  // Apply regime adjustment to confidence
  const regimeAdjustedConfidence = blendedConfidence * config.regimeWeight;

  // Trading decision threshold
  const threshold = config.threshold;
  const shouldTrade = regimeAdjustedConfidence >= threshold;

  return {
    blendedConfidence,
    regimeAdjustedConfidence,
    shouldTrade,
    weights: {
      strategy: parseFloat(weights.strategy.toFixed(4)),
      claude: parseFloat(weights.claude.toFixed(4)),
      groq: parseFloat(weights.groq.toFixed(4))
    },
    regime,
    thresholdUsed: threshold,
    regimeWeight: config.regimeWeight,
    regimeAdjustment: parseFloat((blendedConfidence - regimeAdjustedConfidence).toFixed(4))
  };
}

// ============================================================================
// 3. WILSON CONFIDENCE INTERVAL (Statistical Validation)
// ============================================================================
// Provides 95% confidence interval around the blended signal
// Based on Wilson score interval (more accurate than Wald for extreme values)

function calculateWilsonCI(successes, trials, confidenceLevel = 0.95) {
  // Validate inputs
  if (trials <= 0 || successes < 0 || successes > trials) {
    throw new Error('Invalid trial counts for Wilson CI');
  }

  if (trials < 30) {
    console.warn('Warning: Sample size < 30 may produce unreliable CI');
  }

  const p = successes / trials;

  // Z-score for 95% confidence (two-tailed)
  const z = confidenceLevel === 0.95 ? 1.96 :
           confidenceLevel === 0.99 ? 2.576 : 1.96;

  const z2 = z * z;
  const denominator = 1 + z2 / trials;

  const center = (p + z2 / (2 * trials)) / denominator;
  const margin = z * Math.sqrt((p * (1 - p) / trials) + (z2 / (4 * trials * trials))) / denominator;

  return {
    center: parseFloat(center.toFixed(4)),
    lower: parseFloat(Math.max(0, center - margin).toFixed(4)),
    upper: parseFloat(Math.min(1, center + margin).toFixed(4)),
    margin: parseFloat(margin.toFixed(4)),
    sampleSize: trials,
    successRate: parseFloat(p.toFixed(4))
  };
}

// ============================================================================
// 4. SIGNAL QUALITY CLASSIFICATION
// ============================================================================
// Classify signal strength based on blended confidence and regime

function classifySignalQuality(blendedConfidence, regime = DEFAULT_REGIME) {
  const config = IC_CALIBRATION[regime] || IC_CALIBRATION[DEFAULT_REGIME];
  const threshold = config.threshold;

  // Signal quality bands (regime-aware)
  const thresholdDiff = blendedConfidence - threshold;

  if (thresholdDiff >= 0.10) {
    return 'high';      // 10+ percentage points above threshold
  } else if (thresholdDiff >= -0.05) {
    return 'medium';    // Within 5 points below to 10 points above
  } else {
    return 'low';       // More than 5 points below threshold
  }
}

// ============================================================================
// 5. COMPREHENSIVE BLENDING ENGINE (Main Function)
// ============================================================================

function signalBlendingEngine(input) {
  // Input validation
  if (!input || typeof input !== 'object') {
    throw new Error('Input must be an object');
  }

  const {
    strategyScore,
    claudeScore,
    groqScore,
    regime = DEFAULT_REGIME,
    sampleCount = null,    // For historical IC tracking
    successCount = null    // For historical IC tracking
  } = input;

  // Validate required fields
  if (typeof strategyScore !== 'number' ||
      typeof claudeScore !== 'number' ||
      typeof groqScore !== 'number') {
    throw new Error('strategyScore, claudeScore, and groqScore must be numbers');
  }

  // Validate regime
  if (!IC_CALIBRATION[regime]) {
    throw new Error(`Invalid regime: ${regime}. Must be: trending, ranging, or volatile`);
  }

  // Calculate blended signal
  const blendResult = blendSignals(strategyScore, claudeScore, groqScore, regime);

  // Calculate signal quality
  const signalQuality = classifySignalQuality(blendResult.regimeAdjustedConfidence, regime);

  // Calculate Wilson CI if historical data provided
  let wilsonCI = null;
  if (sampleCount !== null && successCount !== null) {
    wilsonCI = calculateWilsonCI(successCount, sampleCount, 0.95);
  }

  // Build comprehensive output
  const output = {
    // Core trading decision
    blendedConfidence: parseFloat(blendResult.blendedConfidence.toFixed(4)),
    regimeAdjustedConfidence: parseFloat(blendResult.regimeAdjustedConfidence.toFixed(4)),
    shouldTrade: blendResult.shouldTrade,

    // Threshold & regime info
    thresholdUsed: blendResult.thresholdUsed,
    regimeUsed: regime,
    regimeWeight: blendResult.regimeWeight,
    regimeAdjustment: blendResult.regimeAdjustment,

    // Component weights (López de Prado normalized)
    weights: blendResult.weights,

    // Input scores for reference
    inputScores: {
      strategy: strategyScore,
      claude: claudeScore,
      groq: groqScore
    },

    // Signal quality assessment
    signalQuality,

    // Statistical validation (optional)
    wilsonCI,

    // IC values used (for audit trail)
    icValues: {
      strategy: IC_CALIBRATION[regime].strategy,
      claude: IC_CALIBRATION[regime].claude,
      groq: IC_CALIBRATION[regime].groq
    },

    // Timestamp for tracking
    calculatedAt: new Date().toISOString()
  };

  return output;
}

// ============================================================================
// 6. BATCH PROCESSING & HISTORICAL IC UPDATE
// ============================================================================

function updateICCalibration(regime, newICValues, description = '') {
  /**
   * Quarterly recalibration function
   * Updates IC values based on historical backtesting
   *
   * @param {string} regime - 'trending', 'ranging', or 'volatile'
   * @param {object} newICValues - {strategy: n, claude: n, groq: n, threshold: n}
   * @param {string} description - Change log entry
   */

  if (!IC_CALIBRATION[regime]) {
    throw new Error(`Invalid regime: ${regime}`);
  }

  const originalValues = { ...IC_CALIBRATION[regime] };

  if (newICValues.strategy !== undefined) {
    IC_CALIBRATION[regime].strategy = newICValues.strategy;
  }
  if (newICValues.claude !== undefined) {
    IC_CALIBRATION[regime].claude = newICValues.claude;
  }
  if (newICValues.groq !== undefined) {
    IC_CALIBRATION[regime].groq = newICValues.groq;
  }
  if (newICValues.threshold !== undefined) {
    IC_CALIBRATION[regime].threshold = newICValues.threshold;
  }
  if (newICValues.regimeWeight !== undefined) {
    IC_CALIBRATION[regime].regimeWeight = newICValues.regimeWeight;
  }

  return {
    regime,
    previousValues: originalValues,
    newValues: IC_CALIBRATION[regime],
    changes: {
      strategy: newICValues.strategy !== undefined,
      claude: newICValues.claude !== undefined,
      groq: newICValues.groq !== undefined,
      threshold: newICValues.threshold !== undefined,
      regimeWeight: newICValues.regimeWeight !== undefined
    },
    description,
    updatedAt: new Date().toISOString()
  };
}

function batchBlendSignals(inputArray) {
  /**
   * Process multiple signals in batch
   * Useful for portfolio-level signal aggregation
   */

  if (!Array.isArray(inputArray)) {
    throw new Error('Input must be an array of signal objects');
  }

  const results = inputArray.map((item, index) => {
    try {
      return {
        index,
        success: true,
        result: signalBlendingEngine(item)
      };
    } catch (error) {
      return {
        index,
        success: false,
        error: error.message
      };
    }
  });

  // Summary statistics
  const successful = results.filter(r => r.success);
  const avgConfidence = successful.length > 0
    ? successful.reduce((sum, r) => sum + r.result.regimeAdjustedConfidence, 0) / successful.length
    : 0;

  const buySignals = successful.filter(r => r.result.shouldTrade).length;

  return {
    processed: results.length,
    successful: successful.length,
    failed: results.length - successful.length,
    averageConfidence: parseFloat(avgConfidence.toFixed(4)),
    buySignalCount: buySignals,
    results
  };
}

// ============================================================================
// 7. EXPORT FOR N8N
// ============================================================================

// Main execution for n8n Code node
if (typeof items !== 'undefined') {
  // Running in n8n context
  const item = items[0];
  const input = item.json;

  try {
    const output = signalBlendingEngine(input);
    return [{ json: output }];
  } catch (error) {
    return [{
      json: {
        error: error.message,
        input,
        timestamp: new Date().toISOString()
      }
    }];
  }
}

// Export for direct usage (testing, batch processing)
module.exports = {
  signalBlendingEngine,
  calculateWeights,
  blendSignals,
  calculateWilsonCI,
  classifySignalQuality,
  updateICCalibration,
  batchBlendSignals,
  IC_CALIBRATION
};
