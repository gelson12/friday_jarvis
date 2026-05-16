/**
 * SIGNAL BLENDING ENGINE - COMPREHENSIVE TEST SUITE
 *
 * Tests for n8n Code node validation and quarterly recalibration
 * Run these tests to verify engine correctness before production deployment
 */

const {
  signalBlendingEngine,
  calculateWeights,
  blendSignals,
  calculateWilsonCI,
  classifySignalQuality,
  updateICCalibration,
  batchBlendSignals,
  IC_CALIBRATION
} = require('./signal-blending-engine.js');

// ============================================================================
// TEST FRAMEWORK
// ============================================================================

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`✗ FAILED: ${message}`);
    testsFailed++;
    return false;
  }
  console.log(`✓ PASSED: ${message}`);
  testsPassed++;
  return true;
}

function assertAlmostEqual(actual, expected, tolerance = 0.0001, message = '') {
  const diff = Math.abs(actual - expected);
  if (diff > tolerance) {
    console.error(`✗ FAILED: ${message}\n  Expected: ${expected}, Got: ${actual}, Diff: ${diff}`);
    testsFailed++;
    return false;
  }
  console.log(`✓ PASSED: ${message} (diff: ${diff})`);
  testsPassed++;
  return true;
}

function testGroup(name) {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`TEST GROUP: ${name}`);
  console.log('='.repeat(70));
}

function summary() {
  console.log(`\n${'='.repeat(70)}`);
  console.log(`TEST SUMMARY: ${testsPassed} passed, ${testsFailed} failed`);
  console.log('='.repeat(70));
  return testsFailed === 0;
}

// ============================================================================
// UNIT TESTS
// ============================================================================

testGroup('Weight Calculation');

// Test 1: Trending weights normalization
(() => {
  const weights = calculateWeights('trending');
  const sum = weights.strategy + weights.claude + weights.groq;
  assertAlmostEqual(sum, 1.0, 0.0001, 'Trending weights sum to 1.0');
  assert(weights.strategy > 0.25 && weights.strategy < 0.35, 'Strategy weight in expected range');
  assert(weights.claude > 0.33 && weights.claude < 0.38, 'Claude weight in expected range');
  assert(weights.groq > 0.30 && weights.groq < 0.35, 'Groq weight in expected range');
})();

// Test 2: Ranging weights normalization
(() => {
  const weights = calculateWeights('ranging');
  const sum = weights.strategy + weights.claude + weights.groq;
  assertAlmostEqual(sum, 1.0, 0.0001, 'Ranging weights sum to 1.0');
  assert(weights.strategy < weights.claude, 'Strategy underweighted vs Claude in ranging');
})();

// Test 3: Volatile weights normalization
(() => {
  const weights = calculateWeights('volatile');
  const sum = weights.strategy + weights.claude + weights.groq;
  assertAlmostEqual(sum, 1.0, 0.0001, 'Volatile weights sum to 1.0');
  assert(weights.strategy < 0.25, 'Strategy heavily deweighted in volatile regime');
})();

testGroup('Signal Blending');

// Test 4: Equal scores equal weighted average
(() => {
  const result = blendSignals(0.6, 0.6, 0.6, 'trending');
  assertAlmostEqual(result.blendedConfidence, 0.6, 0.0001, 'Equal input scores produce 0.6 output');
})();

// Test 5: 100% confidence inputs
(() => {
  const result = blendSignals(1.0, 1.0, 1.0, 'trending');
  assertAlmostEqual(result.blendedConfidence, 1.0, 0.0001, 'Maximum inputs produce 1.0 output');
})();

// Test 6: 0% confidence inputs
(() => {
  const result = blendSignals(0.0, 0.0, 0.0, 'trending');
  assertAlmostEqual(result.blendedConfidence, 0.0, 0.0001, 'Minimum inputs produce 0.0 output');
})();

// Test 7: Regime adjustment (ranging penalty)
(() => {
  const result = blendSignals(0.75, 0.75, 0.75, 'ranging');
  const expectedBlended = 0.75;
  const expectedAdjusted = 0.75 * 0.85;
  assertAlmostEqual(result.blendedConfidence, expectedBlended, 0.0001, 'Blended confidence before adjustment');
  assertAlmostEqual(result.regimeAdjustedConfidence, expectedAdjusted, 0.0001, 'Ranging regime applies 15% penalty');
})();

// Test 8: Regime adjustment (volatile penalty)
(() => {
  const result = blendSignals(0.75, 0.75, 0.75, 'volatile');
  const expectedAdjusted = 0.75 * 0.70;
  assertAlmostEqual(result.regimeAdjustedConfidence, expectedAdjusted, 0.0001, 'Volatile regime applies 30% penalty');
})();

testGroup('Trading Decision Logic');

// Test 9: Trending threshold (55%)
(() => {
  const result1 = blendSignals(0.54, 0.54, 0.54, 'trending');
  const result2 = blendSignals(0.56, 0.56, 0.56, 'trending');
  assert(!result1.shouldTrade, 'Below 55% threshold does not trade in trending');
  assert(result2.shouldTrade, 'Above 55% threshold trades in trending');
})();

// Test 10: Ranging threshold (62%)
(() => {
  const result1 = blendSignals(0.65, 0.65, 0.65, 'ranging');
  const result2 = blendSignals(0.60, 0.60, 0.60, 'ranging');
  // Adjusted: 0.65*0.85 = 0.5525 < 0.62, does not trade
  // Adjusted: 0.60*0.85 = 0.51 < 0.62, does not trade
  assert(!result1.shouldTrade, 'Even high score below 62% adjusted threshold in ranging');
  assert(!result2.shouldTrade, 'Medium score below 62% adjusted threshold in ranging');
})();

// Test 11: Volatile threshold (70%)
(() => {
  const result = blendSignals(1.0, 1.0, 1.0, 'volatile');
  // Adjusted: 1.0 * 0.70 = 0.70, exactly at threshold
  assert(result.shouldTrade, 'Maximum scores barely pass 70% adjusted threshold in volatile');
})();

testGroup('Signal Quality Classification');

// Test 12: High quality signal
(() => {
  const quality = classifySignalQuality(0.80, 'trending');
  assert(quality === 'high', 'Confidence 80% in trending (threshold 55%) is high quality');
})();

// Test 13: Medium quality signal
(() => {
  const quality1 = classifySignalQuality(0.60, 'trending');
  const quality2 = classifySignalQuality(0.50, 'trending');
  assert(quality1 === 'medium', 'Confidence 60% in trending is medium quality');
  assert(quality2 === 'medium', 'Confidence 50% near threshold is medium quality');
})();

// Test 14: Low quality signal
(() => {
  const quality = classifySignalQuality(0.45, 'trending');
  assert(quality === 'low', 'Confidence 45% below threshold in trending is low quality');
})();

testGroup('Wilson Confidence Interval');

// Test 15: Basic CI calculation
(() => {
  const ci = calculateWilsonCI(100, 200, 0.95);
  assert(ci.center === 0.5, 'Center of CI with 100/200 successes is 0.5');
  assert(ci.lower > 0.43 && ci.lower < 0.44, 'Lower bound approximately 0.43');
  assert(ci.upper > 0.56 && ci.upper < 0.57, 'Upper bound approximately 0.57');
  assert(ci.sampleSize === 200, 'Sample size preserved');
  assert(ci.successRate === 0.5, 'Success rate calculated correctly');
})();

// Test 16: CI with extreme success rate
(() => {
  const ci = calculateWilsonCI(0, 100, 0.95);
  assert(ci.center > 0, 'CI center > 0 even with 0 successes (Wilson adjustment)');
  assert(ci.lower >= 0, 'CI lower bound >= 0');
})();

// Test 17: CI with perfect success rate
(() => {
  const ci = calculateWilsonCI(100, 100, 0.95);
  assert(ci.center < 1, 'CI center < 1 even with 100% success (Wilson adjustment)');
  assert(ci.upper <= 1, 'CI upper bound <= 1');
})();

// Test 18: CI with small sample size warning
(() => {
  // Should not throw error but should handle gracefully
  const ci = calculateWilsonCI(10, 15, 0.95);
  assert(ci.center > 0.5, 'CI calculated for small sample');
  assert(!isNaN(ci.center), 'CI produces valid number');
})();

testGroup('Main Engine (signalBlendingEngine)');

// Test 19: Basic engine output structure
(() => {
  const output = signalBlendingEngine({
    strategyScore: 0.65,
    claudeScore: 0.70,
    groqScore: 0.68,
    regime: 'trending'
  });

  assert('blendedConfidence' in output, 'Output has blendedConfidence');
  assert('shouldTrade' in output, 'Output has shouldTrade');
  assert('weights' in output, 'Output has weights');
  assert('signalQuality' in output, 'Output has signalQuality');
  assert('thresholdUsed' in output, 'Output has thresholdUsed');
  assert('calculatedAt' in output, 'Output has calculatedAt timestamp');
})();

// Test 20: Example 1 - Strong buy (trending)
(() => {
  const output = signalBlendingEngine({
    strategyScore: 0.78,
    claudeScore: 0.82,
    groqScore: 0.75,
    regime: 'trending'
  });

  assert(output.shouldTrade === true, 'Strong signals trade in trending');
  assert(output.signalQuality === 'high', 'Strong signals are high quality');
  assert(output.regimeUsed === 'trending', 'Regime preserved in output');
})();

// Test 21: Example 2 - Medium signal filtered (ranging)
(() => {
  const output = signalBlendingEngine({
    strategyScore: 0.58,
    claudeScore: 0.64,
    groqScore: 0.61,
    regime: 'ranging'
  });

  assert(output.shouldTrade === false, 'Medium signals do not trade in ranging');
  assert(output.signalQuality === 'low', 'Below-threshold signals are low quality');
})();

// Test 22: Wilson CI in engine output
(() => {
  const output = signalBlendingEngine({
    strategyScore: 0.65,
    claudeScore: 0.70,
    groqScore: 0.68,
    regime: 'trending',
    sampleCount: 100,
    successCount: 58
  });

  assert(output.wilsonCI !== null, 'Wilson CI calculated when historical data provided');
  assert('center' in output.wilsonCI, 'Wilson CI has center');
  assert('lower' in output.wilsonCI, 'Wilson CI has lower bound');
  assert('upper' in output.wilsonCI, 'Wilson CI has upper bound');
})();

// Test 23: No Wilson CI when data not provided
(() => {
  const output = signalBlendingEngine({
    strategyScore: 0.65,
    claudeScore: 0.70,
    groqScore: 0.68,
    regime: 'trending'
  });

  assert(output.wilsonCI === null, 'Wilson CI null when historical data not provided');
})();

testGroup('Input Validation');

// Test 24: Invalid score (too high)
(() => {
  try {
    blendSignals(1.5, 0.7, 0.7, 'trending');
    assert(false, 'Should throw error for score > 1.0');
  } catch (error) {
    assert(true, 'Throws error for invalid score > 1.0');
  }
})();

// Test 25: Invalid score (negative)
(() => {
  try {
    blendSignals(-0.1, 0.7, 0.7, 'trending');
    assert(false, 'Should throw error for negative score');
  } catch (error) {
    assert(true, 'Throws error for negative score');
  }
})();

// Test 26: Invalid regime
(() => {
  try {
    signalBlendingEngine({
      strategyScore: 0.65,
      claudeScore: 0.70,
      groqScore: 0.68,
      regime: 'unknown'
    });
    assert(false, 'Should throw error for invalid regime');
  } catch (error) {
    assert(true, 'Throws error for invalid regime');
  }
})();

testGroup('Batch Processing');

// Test 27: Batch with valid inputs
(() => {
  const results = batchBlendSignals([
    { strategyScore: 0.72, claudeScore: 0.78, groqScore: 0.75, regime: 'trending' },
    { strategyScore: 0.58, claudeScore: 0.64, groqScore: 0.61, regime: 'ranging' },
    { strategyScore: 0.55, claudeScore: 0.72, groqScore: 0.68, regime: 'volatile' }
  ]);

  assert(results.processed === 3, 'Batch processes all items');
  assert(results.successful === 3, 'All items processed successfully');
  assert(results.failed === 0, 'No failures in batch');
})();

// Test 28: Batch with mixed valid/invalid
(() => {
  const results = batchBlendSignals([
    { strategyScore: 0.72, claudeScore: 0.78, groqScore: 0.75, regime: 'trending' },
    { strategyScore: 1.5, claudeScore: 0.78, groqScore: 0.75, regime: 'trending' }, // Invalid
    { strategyScore: 0.55, claudeScore: 0.72, groqScore: 0.68, regime: 'volatile' }
  ]);

  assert(results.processed === 3, 'Batch processes all items');
  assert(results.successful === 2, 'Valid items process successfully');
  assert(results.failed === 1, 'Invalid item marked as failed');
})();

testGroup('IC Calibration Updates');

// Test 29: Update trending regime
(() => {
  const originalIC = IC_CALIBRATION.trending.strategy;
  const result = updateICCalibration('trending', {
    strategy: 0.50,
    description: 'Test update'
  });

  assert(result.previousValues.strategy === originalIC, 'Previous value preserved');
  assert(IC_CALIBRATION.trending.strategy === 0.50, 'New value applied');
  assert(result.changes.strategy === true, 'Change recorded');

  // Restore original
  IC_CALIBRATION.trending.strategy = originalIC;
})();

// Test 30: Update multiple values at once
(() => {
  const originalValues = {
    strategy: IC_CALIBRATION.ranging.strategy,
    claude: IC_CALIBRATION.ranging.claude,
    threshold: IC_CALIBRATION.ranging.threshold
  };

  const result = updateICCalibration('ranging', {
    strategy: 0.35,
    claude: 0.50,
    threshold: 0.60,
    description: 'Q1 2026 Recalibration'
  });

  assert(result.changes.strategy === true, 'Strategy change recorded');
  assert(result.changes.claude === true, 'Claude change recorded');
  assert(result.changes.threshold === true, 'Threshold change recorded');
  assert(result.changes.groq === false, 'Groq no-change recorded');

  // Restore originals
  IC_CALIBRATION.ranging.strategy = originalValues.strategy;
  IC_CALIBRATION.ranging.claude = originalValues.claude;
  IC_CALIBRATION.ranging.threshold = originalValues.threshold;
})();

testGroup('Edge Cases');

// Test 31: Boundary condition (exactly at threshold)
(() => {
  // Create signal that blends to exactly trending threshold (55%)
  // Using equal weights for simplicity: all = 0.55
  const result = blendSignals(0.55, 0.55, 0.55, 'trending');
  assert(result.shouldTrade === true, 'Signal exactly at threshold should trade (>=)');
})();

// Test 32: Just below threshold
(() => {
  const result = blendSignals(0.5499, 0.5499, 0.5499, 'trending');
  assert(result.shouldTrade === false, 'Signal just below threshold should not trade');
})();

// Test 33: Regime default fallback
(() => {
  const result = signalBlendingEngine({
    strategyScore: 0.65,
    claudeScore: 0.70,
    groqScore: 0.68
    // No regime specified; should use default
  });

  assert(result.regimeUsed === 'trending', 'Default regime is trending when not specified');
})();

testGroup('Performance Validations');

// Test 34: All regimes have increasing thresholds
(() => {
  const t = IC_CALIBRATION.trending.threshold;
  const r = IC_CALIBRATION.ranging.threshold;
  const v = IC_CALIBRATION.volatile.threshold;

  assert(t < r && r < v, 'Thresholds increase with regime difficulty');
})();

// Test 35: All regimes have decreasing regime weights
(() => {
  const t = IC_CALIBRATION.trending.regimeWeight;
  const r = IC_CALIBRATION.ranging.regimeWeight;
  const v = IC_CALIBRATION.volatile.regimeWeight;

  assert(t > r && r > v, 'Regime weights decrease with regime difficulty');
})();

// Test 36: IC values in acceptable range
(() => {
  const regimes = ['trending', 'ranging', 'volatile'];
  let valid = true;

  regimes.forEach(regime => {
    const config = IC_CALIBRATION[regime];
    [config.strategy, config.claude, config.groq].forEach(ic => {
      if (ic < 0.15 || ic > 0.65) {
        console.error(`IC value ${ic} in ${regime} outside expected range [0.15, 0.65]`);
        valid = false;
      }
    });
  });

  assert(valid, 'All IC values in acceptable range [0.15, 0.65]');
})();

// ============================================================================
// INTEGRATION TESTS
// ============================================================================

testGroup('Integration: Full Workflow');

// Test 37: Complete signal flow with Wilson CI
(() => {
  const input = {
    strategyScore: 0.68,
    claudeScore: 0.75,
    groqScore: 0.72,
    regime: 'trending',
    sampleCount: 250,
    successCount: 145
  };

  const output = signalBlendingEngine(input);

  // Verify all components
  assert(0.71 < output.blendedConfidence && output.blendedConfidence < 0.73, 'Blended confidence in expected range');
  assert(output.shouldTrade === true, 'Produces trading signal');
  assert(output.signalQuality === 'high', 'High quality classification');
  assert(output.wilsonCI.center > 0.57 && output.wilsonCI.center < 0.59, 'Wilson CI center correct');
  assert(output.weights.strategy + output.weights.claude + output.weights.groq > 0.9999, 'Weights normalized');
})();

// Test 38: Regime transition impact
(() => {
  const input = {
    strategyScore: 0.70,
    claudeScore: 0.75,
    groqScore: 0.72
  };

  const trending = signalBlendingEngine({ ...input, regime: 'trending' });
  const ranging = signalBlendingEngine({ ...input, regime: 'ranging' });
  const volatile = signalBlendingEngine({ ...input, regime: 'volatile' });

  // Same input scores, different regimes
  assert(trending.shouldTrade === true, 'Signal trades in trending');
  assert(ranging.shouldTrade === false, 'Same signal does not trade in ranging');
  assert(volatile.shouldTrade === false, 'Same signal does not trade in volatile');
})();

// ============================================================================
// SUMMARY
// ============================================================================

console.log(`\n${'='.repeat(70)}`);
console.log('FINAL RESULTS');
summary();

const allTestsPassed = testsFailed === 0;
if (!allTestsPassed) {
  console.error(`\n${testsFailed} test(s) failed. Review before production deployment.`);
  process.exit(1);
} else {
  console.log(`\nAll tests passed! Engine is ready for production.`);
  process.exit(0);
}
