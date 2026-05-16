/**
 * COMPREHENSIVE TEST SUITE FOR N8N RISK MANAGEMENT SYSTEM
 *
 * Run with: node n8n-risk-system-tests.js
 * Tests all components: validation, Kelly sizing, position sizing, margin checks, order validation
 */

const {
  RiskValidator,
  KellyCriterion,
  PositionSizer,
  CircuitBreaker,
  StopTakeProfitCalculator,
  MarginChecker,
  OrderValidator,
  TradeLogger,
  ExecuteTradeOrchestrator
} = require('./n8n-risk-management-system.js');

// ============================================================================
// TEST UTILITIES
// ============================================================================

class TestRunner {
  constructor() {
    this.tests = [];
    this.passed = 0;
    this.failed = 0;
    this.results = [];
  }

  addTest(name, fn) {
    this.tests.push({ name, fn });
  }

  async run() {
    console.log('\n' + '='.repeat(80));
    console.log('N8N RISK MANAGEMENT SYSTEM - TEST SUITE');
    console.log('='.repeat(80) + '\n');

    for (const test of this.tests) {
      try {
        console.log(`Testing: ${test.name}`);
        await test.fn();
        this.passed++;
        this.results.push({ name: test.name, status: 'PASSED' });
        console.log('✓ PASSED\n');
      } catch (error) {
        this.failed++;
        this.results.push({ name: test.name, status: 'FAILED', error: error.message });
        console.log(`✗ FAILED: ${error.message}\n`);
      }
    }

    this.printSummary();
  }

  printSummary() {
    console.log('='.repeat(80));
    console.log('TEST SUMMARY');
    console.log('='.repeat(80));
    console.log(`Passed: ${this.passed} | Failed: ${this.failed} | Total: ${this.tests.length}`);
    console.log(`Success Rate: ${((this.passed / this.tests.length) * 100).toFixed(1)}%\n`);

    if (this.failed > 0) {
      console.log('FAILURES:');
      this.results
        .filter(r => r.status === 'FAILED')
        .forEach(r => console.log(`  - ${r.name}: ${r.error}`));
    }
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function assertEquals(actual, expected, message) {
  if (actual !== expected) {
    throw new Error(`${message}\nExpected: ${expected}\nActual: ${actual}`);
  }
}

function assertRange(value, min, max, message) {
  if (value < min || value > max) {
    throw new Error(`${message}\nExpected range: ${min}-${max}\nActual: ${value}`);
  }
}

// ============================================================================
// TEST DEFINITIONS
// ============================================================================

const runner = new TestRunner();

// --- RISK VALIDATOR TESTS ---

runner.addTest('RiskValidator: Kelly > 0 check', () => {
  const validator = new RiskValidator(
    { accountValue: 5000 },
    { confidenceThreshold: 0.55 }
  );

  const result1 = validator.checkKellyPositive(35.5);
  assert(result1.passed === true, 'Kelly 35.5% should pass');

  const result2 = validator.checkKellyPositive(-5.0);
  assert(result2.passed === false, 'Kelly -5% should fail');

  const result3 = validator.checkKellyPositive(0);
  assert(result3.passed === false, 'Kelly 0% should fail');
});

runner.addTest('RiskValidator: Direction check', () => {
  const validator = new RiskValidator({}, {});

  const result1 = validator.checkDirection('BUY');
  assert(result1.passed === true, 'BUY should pass');

  const result2 = validator.checkDirection('SELL');
  assert(result2.passed === true, 'SELL should pass');

  const result3 = validator.checkDirection('WAIT');
  assert(result3.passed === false, 'WAIT should fail');
});

runner.addTest('RiskValidator: Confidence check', () => {
  const validator = new RiskValidator({}, { confidenceThreshold: 0.55 });

  const result1 = validator.checkConfidence(0.72);
  assert(result1.passed === true, 'Confidence 72% should pass (>55%)');

  const result2 = validator.checkConfidence(0.45);
  assert(result2.passed === false, 'Confidence 45% should fail (<55%)');

  const result3 = validator.checkConfidence(0.55);
  assert(result3.passed === true, 'Confidence 55% should pass (at threshold)');
});

runner.addTest('RiskValidator: Daily loss limit check', () => {
  const validator = new RiskValidator(
    { accountValue: 5000, dailyPnL: -50 },
    { dailyLossLimit: -0.02 }
  );

  const result1 = validator.checkDailyLossLimit(-50);
  assert(result1.passed === true, 'Daily loss -50 USD should pass (>-100 USD limit)');

  const result2 = validator.checkDailyLossLimit(-110);
  assert(result2.passed === false, 'Daily loss -110 USD should fail (<-100 USD limit)');
});

runner.addTest('RiskValidator: Consecutive losses check', () => {
  const validator = new RiskValidator({}, { maxConsecutiveLosses: 3 });

  const result1 = validator.checkConsecutiveLosses(1);
  assert(result1.passed === true, '1 consecutive loss should pass');

  const result2 = validator.checkConsecutiveLosses(3);
  assert(result2.passed === false, '3 consecutive losses should fail');

  const result3 = validator.checkConsecutiveLosses(2);
  assert(result3.passed === true, '2 consecutive losses should pass');
});

runner.addTest('RiskValidator: Margin level check', () => {
  const validator = new RiskValidator({}, { minMarginLevel: 2.0 });

  const result1 = validator.checkMarginLevel(3.5);
  assert(result1.passed === true, 'Margin level 3.5x should pass (>2.0x)');

  const result2 = validator.checkMarginLevel(1.8);
  assert(result2.passed === false, 'Margin level 1.8x should fail (<2.0x)');

  const result3 = validator.checkMarginLevel(2.0);
  assert(result3.passed === true, 'Margin level 2.0x should pass (at threshold)');
});

runner.addTest('RiskValidator: Drawdown check', () => {
  const validator = new RiskValidator({}, { maxDrawdown: -0.15 });

  const result1 = validator.checkDrawdown(-0.08);
  assert(result1.passed === true, 'Drawdown -8% should pass (>-15%)');

  const result2 = validator.checkDrawdown(-0.18);
  assert(result2.passed === false, 'Drawdown -18% should fail (<-15%)');

  const result3 = validator.checkDrawdown(-0.15);
  assert(result3.passed === true, 'Drawdown -15% should pass (at threshold)');
});

runner.addTest('RiskValidator: Complete validation pipeline', () => {
  const validator = new RiskValidator(
    {
      accountValue: 5000,
      dailyPnL: -50,
      consecutiveLosses: 1,
      marginLevel: 3.5,
      drawdownPercent: -0.08,
      usedLeverage: 1.5
    },
    {
      confidenceThreshold: 0.55,
      dailyLossLimit: -0.02,
      maxConsecutiveLosses: 3,
      minMarginLevel: 2.0,
      maxDrawdown: -0.15,
      maxLeverage: 2.0
    }
  );

  const signal = { direction: 'BUY', confidence: 0.72 };
  const riskEngineData = { kelly: 35.5 };
  const marketData = {};

  const result = validator.validate(signal, riskEngineData, marketData);
  assert(result.passed === true, 'All checks should pass');
  assert(Object.values(result.checks).every(c => c.passed), 'All individual checks should pass');
});

// --- KELLY CRITERION TESTS ---

runner.addTest('KellyCriterion: Position size calculation', () => {
  const kelly = new KellyCriterion({
    kellyFraction: 0.25,
    minPositionSize: 0.001,
    maxPositionSize: 0.01
  });

  const result = kelly.calculatePositionSize(35.5, 0.58, 1.5, 5000);

  // Verify structure
  assert(result.kellyFraction, 'Should have kelly fraction');
  assert(result.quarterKelly, 'Should have quarter kelly');
  assert(result.positionSizeUSD, 'Should have position size in USD');

  // Verify clamping to bounds
  const positionPercent = parseFloat(result.positionSizePercent) / 100;
  assert(positionPercent >= 0.001 && positionPercent <= 0.01, 'Position should be clamped to 0.1%-1.0%');
});

runner.addTest('KellyCriterion: Volatility adjustment', () => {
  const kelly = new KellyCriterion({});

  const result = kelly.adjustForVolatility(500, 450, 1.5);

  assert(result.originalPosition === 500, 'Should preserve original position');
  assert(parseFloat(result.adjustedPosition) < 500, 'Adjusted position should be lower (volatility penalty)');
  assert(result.volAdjustment < 1.0, 'Vol adjustment should be < 1.0');
});

// --- POSITION SIZER TESTS ---

runner.addTest('PositionSizer: Contract size calculation', () => {
  const sizer = new PositionSizer({});

  const result = sizer.calculateContractSize(190, 67500, 66600, 450);

  assert(result.contracts > 0, 'Should calculate positive contracts');
  assert(result.actualRisk <= 190, 'Risk should not exceed position size');
});

runner.addTest('PositionSizer: Spot quantity calculation', () => {
  const sizer = new PositionSizer({});

  const result = sizer.calculateSpotQuantity(190, 67500, 0.001);

  assert(parseFloat(result.quantity) > 0, 'Should calculate positive quantity');
  assert(
    Math.abs(parseFloat(result.roundedQuantity) * 67500 - 190) < 10,
    'Spot quantity value should match position size (~±10 USDT)'
  );
});

runner.addTest('PositionSizer: Confidence scaling', () => {
  const sizer = new PositionSizer({});

  const result = sizer.scaleByConfidence(290, 0.72, 0.55);

  assert(parseFloat(result.scaledPosition) <= 290, 'Scaled position should not exceed base');
  assert(parseFloat(result.scaledPosition) >= 290 * 0.5, 'Scaled position should not drop below 50% of base');
});

// --- CIRCUIT BREAKER TESTS ---

runner.addTest('CircuitBreaker: Normal trading status', () => {
  const breaker = new CircuitBreaker({
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    drawdownLimit: -0.15
  });

  const accountData = {
    accountValue: 5000,
    dailyPnL: -50,
    consecutiveLosses: 1,
    drawdownPercent: -0.08
  };

  const result = breaker.evaluateHalt(accountData, []);

  assert(!result.shouldHalt, 'Should not halt with normal conditions');
  assert(!result.shouldReduce, 'Should not reduce with normal conditions');
});

runner.addTest('CircuitBreaker: Daily loss limit exceeded', () => {
  const breaker = new CircuitBreaker({
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    drawdownLimit: -0.15
  });

  const accountData = {
    accountValue: 5000,
    dailyPnL: -110, // Exceeds -100 limit
    consecutiveLosses: 1,
    drawdownPercent: -0.08
  };

  const result = breaker.evaluateHalt(accountData, []);

  assert(result.shouldHalt === true, 'Should halt when daily loss limit exceeded');
  assert(result.actions.includes('HALT_ALL_TRADING'), 'Should include HALT action');
});

runner.addTest('CircuitBreaker: Consecutive loss limit exceeded', () => {
  const breaker = new CircuitBreaker({
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    drawdownLimit: -0.15
  });

  const accountData = {
    accountValue: 5000,
    dailyPnL: -50,
    consecutiveLosses: 3, // At limit
    drawdownPercent: -0.08
  };

  const result = breaker.evaluateHalt(accountData, []);

  assert(result.shouldHalt === true, 'Should halt at consecutive loss limit');
});

runner.addTest('CircuitBreaker: Drawdown limit exceeded', () => {
  const breaker = new CircuitBreaker({
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    drawdownLimit: -0.15
  });

  const accountData = {
    accountValue: 5000,
    dailyPnL: -50,
    consecutiveLosses: 1,
    drawdownPercent: -0.18 // Exceeds -15% limit
  };

  const result = breaker.evaluateHalt(accountData, []);

  assert(result.shouldHalt === true, 'Should halt when drawdown limit exceeded');
});

// --- STOP/TP CALCULATOR TESTS ---

runner.addTest('StopTakeProfitCalculator: BUY order stop/TP', () => {
  const calc = new StopTakeProfitCalculator({
    slMultiplier: 2.0,
    tpMultiplier: 1.5
  });

  const result = calc.calculate(67500, 450, 'BUY', 1.5);

  assert(result.stopPrice < 67500, 'Stop should be below entry for BUY');
  assert(result.takeProfitPrice > 67500, 'TP should be above entry for BUY');
  assert(parseFloat(result.actualRatio) >= 1.4 && parseFloat(result.actualRatio) <= 1.6, 'R:R should be ~1.5');
});

runner.addTest('StopTakeProfitCalculator: SELL order stop/TP', () => {
  const calc = new StopTakeProfitCalculator({
    slMultiplier: 2.0,
    tpMultiplier: 1.5
  });

  const result = calc.calculate(67500, 450, 'SELL', 1.5);

  assert(result.stopPrice > 67500, 'Stop should be above entry for SELL');
  assert(result.takeProfitPrice < 67500, 'TP should be below entry for SELL');
  assert(parseFloat(result.actualRatio) >= 1.4 && parseFloat(result.actualRatio) <= 1.6, 'R:R should be ~1.5');
});

// --- MARGIN CHECKER TESTS ---

runner.addTest('MarginChecker: Safe margin status', () => {
  const checker = new MarginChecker({ minMarginLevel: 2.0 });

  const result = checker.checkMarginHealth({
    marginLevel: 3.5,
    marginBalance: 5000,
    marginUsed: 1000,
    marginAvailable: 4000
  });

  assert(result.hasBuffer === true, 'Should have sufficient margin buffer');
  assert(result.status === 'SAFE', 'Status should be SAFE');
});

runner.addTest('MarginChecker: At-risk margin status', () => {
  const checker = new MarginChecker({ minMarginLevel: 2.0 });

  const result = checker.checkMarginHealth({
    marginLevel: 1.8,
    marginBalance: 5000,
    marginUsed: 1200,
    marginAvailable: 3800
  });

  assert(result.hasBuffer === false, 'Should not have sufficient buffer');
  assert(result.status === 'AT_RISK', 'Status should be AT_RISK');
});

runner.addTest('MarginChecker: Max position for margin', () => {
  const checker = new MarginChecker({ minMarginLevel: 2.0 });

  const result = checker.maxPositionForMargin(5000, 3.5, 1.5);

  assert(parseFloat(result.maxPosition) > 0, 'Should calculate positive max position');
  assert(parseFloat(result.maxPosition) <= 5000, 'Max position should not exceed equity');
});

runner.addTest('MarginChecker: Margin impact estimation', () => {
  const checker = new MarginChecker({ minMarginLevel: 2.0 });

  const result = checker.estimateMarginImpact(3.5, 500, 1.0, 5000);

  assert(parseFloat(result.estimatedNewMarginLevel) < 3.5, 'New margin should be lower than current');
  assert(result.safe === true, 'Trade should still be safe');
});

// --- ORDER VALIDATOR TESTS ---

runner.addTest('OrderValidator: Valid order', () => {
  const validator = new OrderValidator({
    minOrderSize: 10,
    maxOrderSize: 50000,
    priceDeviation: 0.02
  });

  const order = {
    pair: 'XBTUSD',
    direction: 'BUY',
    quantity: 0.002815,
    entryPrice: 67500,
    stopPrice: 66600,
    takeProfitPrice: 68850
  };

  const result = validator.validateOrder(order, 67500);

  assert(result.valid === true, 'Valid order should pass');
  assert(result.errors.length === 0, 'Should have no errors');
});

runner.addTest('OrderValidator: Order too small', () => {
  const validator = new OrderValidator({
    minOrderSize: 10,
    maxOrderSize: 50000,
    priceDeviation: 0.02
  });

  const order = {
    pair: 'XBTUSD',
    direction: 'BUY',
    quantity: 0.0001, // Only 6.75 USDT
    entryPrice: 67500,
    stopPrice: 66600,
    takeProfitPrice: 68850
  };

  const result = validator.validateOrder(order, 67500);

  assert(result.valid === false, 'Order too small should fail');
  assert(result.errors.some(e => e.includes('too small')), 'Should mention size error');
});

runner.addTest('OrderValidator: Order too large', () => {
  const validator = new OrderValidator({
    minOrderSize: 10,
    maxOrderSize: 50000,
    priceDeviation: 0.02
  });

  const order = {
    pair: 'XBTUSD',
    direction: 'BUY',
    quantity: 1.0, // 67,500 USDT
    entryPrice: 67500,
    stopPrice: 66600,
    takeProfitPrice: 68850
  };

  const result = validator.validateOrder(order, 67500);

  assert(result.valid === false, 'Order too large should fail');
  assert(result.errors.some(e => e.includes('too large')), 'Should mention size error');
});

runner.addTest('OrderValidator: Invalid stop/TP logic', () => {
  const validator = new OrderValidator({});

  const order = {
    pair: 'XBTUSD',
    direction: 'BUY',
    quantity: 0.002815,
    entryPrice: 67500,
    stopPrice: 68000, // Above entry for BUY - WRONG
    takeProfitPrice: 68850
  };

  const result = validator.validateOrder(order, 67500);

  assert(result.valid === false, 'Invalid stop price should fail');
});

runner.addTest('OrderValidator: Duplicate position check', () => {
  const validator = new OrderValidator({});

  const newOrder = {
    pair: 'XBTUSD',
    direction: 'BUY'
  };

  const existingPositions = [
    { pair: 'XBTUSD', direction: 'BUY', size: 0.001 }
  ];

  const result = validator.checkDuplicatePosition(newOrder, existingPositions);

  assert(result.hasDuplicate === true, 'Should detect duplicate');
  assert(result.duplicateCount === 1, 'Should count 1 duplicate');
});

// --- TRADE LOGGER TESTS ---

runner.addTest('TradeLogger: Format trade log', () => {
  const logger = new TradeLogger();

  const tradeLog = logger.formatTradeLog({
    tradeId: 'TRADE-123',
    signal: { direction: 'BUY', confidence: 0.72 },
    pair: 'XBTUSD',
    quantity: 0.002815,
    entryPrice: 67500,
    leverage: 1.0,
    marginUsed: 0,
    riskEngineData: { kelly: 35.5 },
    stopPrice: 66600,
    takeProfitPrice: 68850,
    riskAmount: 900,
    rewardAmount: 1350,
    riskRewardRatio: 1.5,
    preTradeEquity: 5000,
    preTradeMargin: 3.5,
    dailyPnL: -50,
    consecutiveLosses: 1
  });

  assert(tradeLog.tradeId === 'TRADE-123', 'Should preserve trade ID');
  assert(tradeLog.execution.pair === 'XBTUSD', 'Should have execution pair');
  assert(tradeLog.riskManagement.riskRewardRatio === 1.5, 'Should have R:R ratio');
});

runner.addTest('TradeLogger: Format trade outcome', () => {
  const logger = new TradeLogger();

  const outcome = logger.formatTradeOutcome('TRADE-123', {
    exitType: 'TAKE_PROFIT',
    exitPrice: 68850,
    exitTime: new Date().toISOString(),
    entryTime: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    pnl: 202.5,
    pnlPercent: 0.0405,
    riskAmount: 900
  });

  assert(outcome.tradeId === 'TRADE-123', 'Should have trade ID');
  assert(outcome.exitType === 'TAKE_PROFIT', 'Should have exit type');
  assert(outcome.status === 'WIN', 'Positive PnL should be WIN');
  assert(outcome.durationMinutes === 45, 'Should calculate duration');
});

// --- FULL ORCHESTRATOR TEST ---

runner.addTest('ExecuteTradeOrchestrator: Complete pipeline success', async () => {
  const orchestrator = new ExecuteTradeOrchestrator({
    accountData: {
      accountValue: 5000,
      krakenAccount: { marginLevel: 3.5 },
      dailyPnL: -50,
      consecutiveLosses: 1,
      drawdownPercent: -0.08,
      usedLeverage: 1.5,
      existingPositions: [],
      tradesClosedToday: 5,
      maxDailyTrades: 20
    },
    riskConfig: {
      confidenceThreshold: 0.55,
      dailyLossLimit: -0.02,
      maxConsecutiveLosses: 3,
      minMarginLevel: 2.0,
      maxDrawdown: -0.15,
      maxLeverage: 2.0
    }
  });

  const result = await orchestrator.executeTradeWithRiskManagement(
    { direction: 'BUY', confidence: 0.72, pair: 'XBTUSD' },
    { kelly: 35.5, winProbability: 0.58, rewardRiskRatio: 1.5 },
    { currentPrice: 67500, atr: 450 },
    {
      accountValue: 5000,
      krakenAccount: { marginLevel: 3.5, marginBalance: 5000, marginUsed: 1000, marginAvailable: 4000 },
      dailyPnL: -50,
      consecutiveLosses: 1,
      drawdownPercent: -0.08,
      usedLeverage: 1.5,
      existingPositions: [],
      tradesClosedToday: 5,
      maxDailyTrades: 20
    }
  );

  assert(result.result === 'SUCCESS', `Should succeed, got ${result.result}`);
  assert(result.details.order, 'Should have order details');
  assert(result.details.kraken_order || result.details.krakenOrder, 'Should have Kraken order');
});

// ============================================================================
// RUN ALL TESTS
// ============================================================================

runner.run().catch(console.error);
