/**
 * N8N RISK MANAGEMENT SYSTEM FOR EXECUTE TRADE NODE
 *
 * Production-ready risk engine with Kelly criterion, circuit breakers,
 * position sizing, margin monitoring, and full trade validation.
 *
 * Input: Blended signal (direction + confidence), Risk Engine data (Kelly, R:R)
 * Output: Safe order execution with stops, TPs, position sizing
 *
 * Account: 5000 USDT | Max Leverage: 2x | Kelly Fraction: 0.25
 */

// ============================================================================
// 1. PRE-ORDER VALIDATION (All checks before execution)
// ============================================================================

class RiskValidator {
  constructor(accountData, riskConfig) {
    this.accountData = accountData;
    this.riskConfig = riskConfig;
    this.validationLog = [];
  }

  /**
   * Execute complete pre-order validation pipeline
   */
  validate(signal, riskEngineData, marketData) {
    const checks = {
      kelly: this.checkKellyPositive(riskEngineData.kelly),
      direction: this.checkDirection(signal.direction),
      confidence: this.checkConfidence(signal.confidence),
      dailyLoss: this.checkDailyLossLimit(this.accountData.dailyPnL),
      consecutiveLosses: this.checkConsecutiveLosses(this.accountData.consecutiveLosses),
      margin: this.checkMarginLevel(this.accountData.marginLevel),
      drawdown: this.checkDrawdown(this.accountData.drawdownPercent),
      leverage: this.checkLeverageCapacity(this.accountData.usedLeverage)
    };

    const allPassed = Object.values(checks).every(c => c.passed);

    return {
      passed: allPassed,
      checks,
      reason: allPassed ? 'All checks passed' : this.getFailureReason(checks),
      validationLog: this.validationLog
    };
  }

  checkKellyPositive(kelly) {
    const passed = kelly > 0;
    this.validationLog.push({
      check: 'Kelly > 0%',
      passed,
      value: kelly,
      threshold: 0,
      severity: 'critical'
    });
    return { passed, kelly };
  }

  checkDirection(direction) {
    const passed = direction !== 'WAIT';
    this.validationLog.push({
      check: 'Direction != WAIT',
      passed,
      value: direction,
      severity: 'critical'
    });
    return { passed, direction };
  }

  checkConfidence(confidence) {
    const threshold = this.riskConfig.confidenceThreshold || 0.55;
    const passed = confidence >= threshold;
    this.validationLog.push({
      check: `Confidence >= ${(threshold * 100).toFixed(0)}%`,
      passed,
      value: (confidence * 100).toFixed(2),
      threshold: (threshold * 100).toFixed(0),
      severity: 'high'
    });
    return { passed, confidence, threshold };
  }

  checkDailyLossLimit(dailyPnL) {
    const dailyLossLimit = this.riskConfig.dailyLossLimit || -0.02; // -2%
    const accountValue = this.accountData.accountValue || 5000;
    const dailyLossUSD = dailyLossLimit * accountValue;
    const passed = dailyPnL > dailyLossUSD;

    this.validationLog.push({
      check: `Daily P&L > ${(dailyLossLimit * 100).toFixed(1)}% (${dailyLossUSD.toFixed(2)} USD)`,
      passed,
      value: dailyPnL.toFixed(2),
      threshold: dailyLossUSD.toFixed(2),
      severity: 'critical'
    });
    return { passed, dailyPnL, dailyLossUSD };
  }

  checkConsecutiveLosses(consecutiveLosses) {
    const maxConsecutive = this.riskConfig.maxConsecutiveLosses || 3;
    const passed = consecutiveLosses < maxConsecutive;
    this.validationLog.push({
      check: `Consecutive losses < ${maxConsecutive}`,
      passed,
      value: consecutiveLosses,
      threshold: maxConsecutive,
      severity: 'high'
    });
    return { passed, consecutiveLosses, maxConsecutive };
  }

  checkMarginLevel(marginLevel) {
    const minMarginLevel = this.riskConfig.minMarginLevel || 2.0;
    const passed = marginLevel >= minMarginLevel;
    this.validationLog.push({
      check: `Margin level >= ${minMarginLevel}x`,
      passed,
      value: marginLevel.toFixed(2),
      threshold: minMarginLevel,
      severity: 'critical',
      note: 'Prevents liquidation (liquidation at 1.25x)'
    });
    return { passed, marginLevel, minMarginLevel };
  }

  checkDrawdown(drawdownPercent) {
    const maxDrawdown = this.riskConfig.maxDrawdown || -0.15; // -15%
    const passed = drawdownPercent > maxDrawdown;
    this.validationLog.push({
      check: `Drawdown > ${(maxDrawdown * 100).toFixed(1)}%`,
      passed,
      value: (drawdownPercent * 100).toFixed(2),
      threshold: (maxDrawdown * 100).toFixed(1),
      severity: 'high'
    });
    return { passed, drawdownPercent, maxDrawdown };
  }

  checkLeverageCapacity(usedLeverage) {
    const maxLeverage = this.riskConfig.maxLeverage || 2.0;
    const passed = usedLeverage <= maxLeverage;
    this.validationLog.push({
      check: `Used leverage <= ${maxLeverage}x`,
      passed,
      value: usedLeverage.toFixed(2),
      threshold: maxLeverage,
      severity: 'high'
    });
    return { passed, usedLeverage, maxLeverage };
  }

  getFailureReason(checks) {
    const failures = Object.entries(checks)
      .filter(([_, result]) => !result.passed)
      .map(([key, _]) => key);
    return `Validation failed: ${failures.join(', ')}`;
  }
}

// ============================================================================
// 2. KELLY CRITERION CALCULATION
// ============================================================================

class KellyCriterion {
  constructor(config = {}) {
    this.kellyFraction = config.kellyFraction || 0.25; // 1/4 Kelly for safety
    this.minPositionSize = config.minPositionSize || 0.001; // 0.1%
    this.maxPositionSize = config.maxPositionSize || 0.01; // 1.0%
  }

  /**
   * Calculate Kelly-based position size
   * f* = (bp - q) / b
   * f = f* × fraction (apply 1/4 Kelly)
   *
   * f* = optimal fraction of bankroll
   * b = odds (reward-to-risk ratio)
   * p = win probability
   * q = loss probability (1 - p)
   */
  calculatePositionSize(kelly, winProbability, rewardRiskRatio, accountValue) {
    // Kelly formula: f* = (bp - q) / b
    const q = 1 - winProbability; // Loss probability
    const p = winProbability;
    const b = rewardRiskRatio; // Reward to risk ratio

    // Raw Kelly
    const kellyFraction = (b * p - q) / b;

    // Apply 1/4 Kelly for safety
    const quarterKelly = kellyFraction * this.kellyFraction;

    // Scale by provided kelly value (0-100% based on signal confidence)
    const scaledKelly = quarterKelly * (kelly / 100);

    // Convert to position size (% of account)
    let positionSize = Math.abs(scaledKelly);

    // Clamp to safe bounds
    positionSize = Math.max(this.minPositionSize, Math.min(this.maxPositionSize, positionSize));

    // Convert to USD
    const positionUSD = positionSize * accountValue;

    return {
      kellyFraction: (kellyFraction * 100).toFixed(2),
      quarterKelly: (quarterKelly * 100).toFixed(4),
      scaledKelly: (scaledKelly * 100).toFixed(4),
      positionSizePercent: (positionSize * 100).toFixed(3),
      positionSizeUSD: positionUSD.toFixed(2),
      raw: {
        p,
        q,
        b,
        kellyFraction,
        quarterKelly,
        scaledKelly,
        positionSize
      }
    };
  }

  /**
   * Adjust position size based on volatility
   */
  adjustForVolatility(positionUSD, currentATR, atrMultiplier = 1.0) {
    // Higher volatility = smaller position
    const volAdjustment = Math.max(0.5, Math.min(1.0, 1.0 / (1 + atrMultiplier * 0.1)));
    const adjustedPosition = positionUSD * volAdjustment;

    return {
      originalPosition: parseFloat(positionUSD),
      volAdjustment: volAdjustment.toFixed(3),
      atrMultiplier,
      adjustedPosition: adjustedPosition.toFixed(2),
      reduction: ((1 - volAdjustment) * 100).toFixed(1)
    };
  }
}

// ============================================================================
// 3. POSITION SIZING CALCULATION (ATR-based, vol-scaled)
// ============================================================================

class PositionSizer {
  constructor(config = {}) {
    this.config = config;
  }

  /**
   * Calculate contract quantity based on position size and ATR
   * Used for futures/derivatives trading
   */
  calculateContractSize(positionUSD, entryPrice, stopPrice, atr) {
    const riskPerContract = Math.abs(entryPrice - stopPrice);

    if (riskPerContract === 0) {
      return {
        error: 'Stop price equals entry price',
        contracts: 0,
        riskPerContract: 0
      };
    }

    const contracts = Math.floor(positionUSD / riskPerContract);

    return {
      positionUSD: parseFloat(positionUSD),
      entryPrice,
      stopPrice,
      riskPerContract: riskPerContract.toFixed(8),
      contracts,
      actualRisk: (contracts * riskPerContract).toFixed(2)
    };
  }

  /**
   * Calculate order quantity for spot trading
   */
  calculateSpotQuantity(positionUSD, entryPrice, minQuantity = 0.001) {
    const quantity = positionUSD / entryPrice;
    const roundedQuantity = Math.floor(quantity * 1000) / 1000; // 3 decimals

    return {
      positionUSD: parseFloat(positionUSD),
      entryPrice,
      quantity: quantity.toFixed(8),
      roundedQuantity: Math.max(minQuantity, roundedQuantity).toFixed(8),
      valueCheck: (roundedQuantity * entryPrice).toFixed(2)
    };
  }

  /**
   * Scale position based on confidence level
   */
  scaleByConfidence(basePosition, confidence, confidenceThreshold = 0.55) {
    // Scale from 0.5x at threshold to 1.0x at 100% confidence
    const scale = Math.max(0.5, Math.min(1.0, (confidence - confidenceThreshold) / (1 - confidenceThreshold)));
    const scaledPosition = basePosition * (0.5 + scale * 0.5); // 0.5x to 1.0x

    return {
      basePosition: parseFloat(basePosition),
      confidence: (confidence * 100).toFixed(1),
      scale: scale.toFixed(3),
      scaleFactor: (0.5 + scale * 0.5).toFixed(3),
      scaledPosition: scaledPosition.toFixed(2)
    };
  }
}

// ============================================================================
// 4. CIRCUIT BREAKER LOGIC (Daily loss, consecutive losses, drawdown)
// ============================================================================

class CircuitBreaker {
  constructor(config = {}) {
    this.dailyLossLimit = config.dailyLossLimit || -0.02; // -2%
    this.maxConsecutiveLosses = config.maxConsecutiveLosses || 3;
    this.drawdownLimit = config.drawdownLimit || -0.15; // -15%
    this.hourlyDrawdownLimit = config.hourlyDrawdownLimit || -0.05; // -5%
  }

  /**
   * Determine trading halt/reduction strategy
   */
  evaluateHalt(accountData, tradeHistory) {
    const haltStatus = {
      shouldHalt: false,
      shouldReduce: false,
      reason: 'Trading active',
      severity: 'none',
      actions: []
    };

    // Check daily loss
    const accountValue = accountData.accountValue || 5000;
    const dailyLossUSD = this.dailyLossLimit * accountValue;

    if (accountData.dailyPnL <= dailyLossUSD) {
      haltStatus.shouldHalt = true;
      haltStatus.severity = 'critical';
      haltStatus.reason = `Daily loss limit hit: ${accountData.dailyPnL.toFixed(2)} USD`;
      haltStatus.actions.push('HALT_ALL_TRADING');
    }

    // Check consecutive losses
    if (accountData.consecutiveLosses >= this.maxConsecutiveLosses) {
      haltStatus.shouldHalt = true;
      haltStatus.severity = 'critical';
      haltStatus.reason = `Consecutive loss limit hit: ${accountData.consecutiveLosses} losses`;
      haltStatus.actions.push('HALT_ALL_TRADING');
    }

    // Check drawdown
    if (accountData.drawdownPercent <= this.drawdownLimit) {
      haltStatus.shouldHalt = true;
      haltStatus.severity = 'critical';
      haltStatus.reason = `Drawdown limit exceeded: ${(accountData.drawdownPercent * 100).toFixed(2)}%`;
      haltStatus.actions.push('HALT_ALL_TRADING');
    }

    // Reduce position if approaching limits
    if (!haltStatus.shouldHalt && accountData.dailyPnL <= dailyLossUSD * 0.75) {
      haltStatus.shouldReduce = true;
      haltStatus.severity = 'high';
      haltStatus.reason = 'Approaching daily loss limit';
      haltStatus.actions.push('REDUCE_POSITION_SIZE_50%');
    }

    if (!haltStatus.shouldHalt && accountData.drawdownPercent <= this.drawdownLimit * 0.75) {
      haltStatus.shouldReduce = true;
      haltStatus.severity = 'high';
      haltStatus.reason = 'Approaching drawdown limit';
      haltStatus.actions.push('REDUCE_POSITION_SIZE_50%');
    }

    return haltStatus;
  }

  /**
   * Check if trading should resume (after circuit break)
   */
  canResumeTrading(accountData, haltTimestamp) {
    const timeSinceHalt = Date.now() - haltTimestamp;
    const recoveryPeriodMs = 60 * 60 * 1000; // 1 hour minimum

    return {
      canResume: timeSinceHalt >= recoveryPeriodMs,
      timeSinceHalt: (timeSinceHalt / 1000).toFixed(0),
      recoveryPeriod: recoveryPeriodMs / 1000,
      recoveryComplete: ((timeSinceHalt / recoveryPeriodMs) * 100).toFixed(1)
    };
  }
}

// ============================================================================
// 5. STOP-LOSS + TAKE-PROFIT CALCULATION (ATR-based)
// ============================================================================

class StopTakeProfitCalculator {
  constructor(config = {}) {
    this.slMultiplier = config.slMultiplier || 2.0; // 2× ATR below entry
    this.tpMultiplier = config.tpMultiplier || 1.5; // 1.5× ATR above entry
  }

  /**
   * Calculate stop-loss and take-profit levels based on ATR
   */
  calculate(entryPrice, atr, direction, riskRewardRatio = 1.5) {
    let stopPrice, takeProfitPrice;

    if (direction === 'BUY') {
      stopPrice = entryPrice - (this.slMultiplier * atr);
      // Use provided R:R ratio for TP
      const riskAmount = entryPrice - stopPrice;
      takeProfitPrice = entryPrice + (riskAmount * riskRewardRatio);
    } else if (direction === 'SELL') {
      stopPrice = entryPrice + (this.slMultiplier * atr);
      const riskAmount = stopPrice - entryPrice;
      takeProfitPrice = entryPrice - (riskAmount * riskRewardRatio);
    }

    const riskAmount = Math.abs(entryPrice - stopPrice);
    const rewardAmount = Math.abs(takeProfitPrice - entryPrice);
    const actualRatio = riskAmount > 0 ? rewardAmount / riskAmount : 0;

    return {
      direction,
      entryPrice: entryPrice.toFixed(8),
      atr: atr.toFixed(8),
      stopPrice: stopPrice.toFixed(8),
      takeProfitPrice: takeProfitPrice.toFixed(8),
      riskAmount: riskAmount.toFixed(8),
      rewardAmount: rewardAmount.toFixed(8),
      actualRatio: actualRatio.toFixed(2),
      expectedRatio: riskRewardRatio.toFixed(2),
      ratioMatch: Math.abs(actualRatio - riskRewardRatio) < 0.1
    };
  }

  /**
   * Adjust SL/TP based on recent price action
   */
  adjustForTrend(entryPrice, stopPrice, takeProfitPrice, recentHigh, recentLow, direction) {
    let adjustedStop = stopPrice;
    let adjustedTP = takeProfitPrice;

    if (direction === 'BUY') {
      // Tighten stop if price moved away from TP
      if (recentHigh > takeProfitPrice * 0.9) {
        adjustedStop = Math.max(stopPrice, recentLow * 0.995);
      }
    } else if (direction === 'SELL') {
      // Tighten stop if price moved away from TP
      if (recentLow < takeProfitPrice * 1.1) {
        adjustedStop = Math.min(stopPrice, recentHigh * 1.005);
      }
    }

    return {
      original: { stopPrice: stopPrice.toFixed(8), takeProfitPrice: takeProfitPrice.toFixed(8) },
      adjusted: { stopPrice: adjustedStop.toFixed(8), takeProfitPrice: takeProfitPrice.toFixed(8) },
      stopAdjustment: ((adjustedStop - stopPrice) / stopPrice * 100).toFixed(3),
      tpAdjustment: 0
    };
  }
}

// ============================================================================
// 6. KRAKEN MARGIN CHECK (>2.0 margin level)
// ============================================================================

class MarginChecker {
  constructor(config = {}) {
    this.minMarginLevel = config.minMarginLevel || 2.0; // 2× buffer to liquidation
    this.liquidationLevel = 1.25; // Kraken liquidates at 1.25x
  }

  /**
   * Check if account has sufficient margin
   */
  checkMarginHealth(krakenAccountData) {
    const marginLevel = krakenAccountData.marginLevel || 0;
    const marginBalance = krakenAccountData.marginBalance || 0;
    const marginUsed = krakenAccountData.marginUsed || 0;
    const marginAvailable = krakenAccountData.marginAvailable || 0;

    const hasBuffer = marginLevel >= this.minMarginLevel;
    const liquidationDistance = ((marginLevel - this.liquidationLevel) / (this.minMarginLevel - this.liquidationLevel)) * 100;

    return {
      marginLevel: marginLevel.toFixed(3),
      marginBalance: marginBalance.toFixed(2),
      marginUsed: marginUsed.toFixed(2),
      marginAvailable: marginAvailable.toFixed(2),
      minRequired: this.minMarginLevel.toFixed(2),
      liquidationLevel: this.liquidationLevel.toFixed(2),
      hasBuffer,
      bufferPercent: Math.max(0, ((marginLevel - this.liquidationLevel) / this.minMarginLevel) * 100).toFixed(1),
      liquidationDistance: liquidationDistance.toFixed(1),
      status: hasBuffer ? 'SAFE' : 'AT_RISK'
    };
  }

  /**
   * Calculate maximum position size based on margin
   */
  maxPositionForMargin(accountEquity, marginLevel, leverage, liquidationBuffer = 1.5) {
    // Available margin = (margin level - liquidation level) / leverage
    const availableMargin = accountEquity * ((marginLevel - this.liquidationLevel) / leverage);
    const maxPosition = Math.max(0, availableMargin);

    return {
      accountEquity: accountEquity.toFixed(2),
      marginLevel: marginLevel.toFixed(2),
      leverage: leverage.toFixed(2),
      maxPosition: maxPosition.toFixed(2),
      margin_info: `Margin level must stay above ${this.minMarginLevel} to avoid liquidation at ${this.liquidationLevel}`
    };
  }

  /**
   * Estimate margin impact of opening a position
   */
  estimateMarginImpact(currentMarginLevel, positionSize, leverageUsed, accountEquity) {
    const marginUsedByPosition = (positionSize * leverageUsed) / accountEquity;
    const newMarginLevel = currentMarginLevel - marginUsedByPosition;

    return {
      currentMarginLevel: currentMarginLevel.toFixed(3),
      positionSize: positionSize.toFixed(2),
      leverageUsed: leverageUsed.toFixed(2),
      marginUsedByPosition: marginUsedByPosition.toFixed(3),
      estimatedNewMarginLevel: newMarginLevel.toFixed(3),
      safe: newMarginLevel >= this.minMarginLevel,
      warningIfTrue: newMarginLevel < this.minMarginLevel ? 'Insufficient margin - trade blocked' : 'Margin sufficient'
    };
  }
}

// ============================================================================
// 7. ORDER VALIDATION (Final checks before Kraken API call)
// ============================================================================

class OrderValidator {
  constructor(config = {}) {
    this.minOrderSize = config.minOrderSize || 10; // 10 USDT minimum
    this.maxOrderSize = config.maxOrderSize || 50000; // 50k USDT maximum
    this.priceDeviation = config.priceDeviation || 0.02; // 2% deviation check
  }

  /**
   * Validate complete order before submission to Kraken
   */
  validateOrder(order, currentMarketPrice) {
    const validation = {
      valid: true,
      errors: [],
      warnings: [],
      order
    };

    // Check required fields
    if (!order.pair) validation.errors.push('Missing trading pair');
    if (!order.direction) validation.errors.push('Missing direction (BUY/SELL)');
    if (!order.quantity || order.quantity <= 0) validation.errors.push('Invalid quantity');
    if (!order.entryPrice || order.entryPrice <= 0) validation.errors.push('Invalid entry price');
    if (!order.stopPrice || order.stopPrice <= 0) validation.errors.push('Invalid stop price');
    if (!order.takeProfitPrice || order.takeProfitPrice <= 0) validation.errors.push('Invalid take profit price');

    // Check order size
    if (order.quantity * order.entryPrice < this.minOrderSize) {
      validation.errors.push(`Order too small: ${(order.quantity * order.entryPrice).toFixed(2)} USDT < ${this.minOrderSize} USDT`);
    }
    if (order.quantity * order.entryPrice > this.maxOrderSize) {
      validation.errors.push(`Order too large: ${(order.quantity * order.entryPrice).toFixed(2)} USDT > ${this.maxOrderSize} USDT`);
    }

    // Check price logic
    if (order.direction === 'BUY') {
      if (order.stopPrice >= order.entryPrice) {
        validation.errors.push('BUY order: Stop price must be below entry price');
      }
      if (order.takeProfitPrice <= order.entryPrice) {
        validation.errors.push('BUY order: Take profit price must be above entry price');
      }
    } else if (order.direction === 'SELL') {
      if (order.stopPrice <= order.entryPrice) {
        validation.errors.push('SELL order: Stop price must be above entry price');
      }
      if (order.takeProfitPrice >= order.entryPrice) {
        validation.errors.push('SELL order: Take profit price must be below entry price');
      }
    }

    // Check price deviation from market
    const priceDeviation = Math.abs(order.entryPrice - currentMarketPrice) / currentMarketPrice;
    if (priceDeviation > this.priceDeviation) {
      validation.warnings.push(
        `Entry price ${(priceDeviation * 100).toFixed(2)}% away from market (${currentMarketPrice.toFixed(8)})`
      );
    }

    // Check R:R ratio
    const risk = Math.abs(order.entryPrice - order.stopPrice);
    const reward = Math.abs(order.takeProfitPrice - order.entryPrice);
    const ratio = risk > 0 ? reward / risk : 0;

    if (ratio < 1.0) {
      validation.warnings.push(`Unfavorable R:R ratio: ${ratio.toFixed(2)} (recommend ≥1.5)`);
    }

    validation.valid = validation.errors.length === 0;
    validation.validationSummary = {
      orderSize: (order.quantity * order.entryPrice).toFixed(2),
      risk: risk.toFixed(8),
      reward: reward.toFixed(8),
      riskRewardRatio: ratio.toFixed(2)
    };

    return validation;
  }

  /**
   * Check order doesn't duplicate existing position
   */
  checkDuplicatePosition(newOrder, existingPositions) {
    const duplicates = existingPositions.filter(
      pos => pos.pair === newOrder.pair && pos.direction === newOrder.direction
    );

    return {
      hasDuplicate: duplicates.length > 0,
      duplicateCount: duplicates.length,
      warning: duplicates.length > 0 ? `${duplicates.length} existing position(s) in same direction` : 'No duplicates',
      existingPositions: duplicates
    };
  }

  /**
   * Validate order against account constraints
   */
  validateAccountConstraints(order, accountData) {
    const constraints = {
      valid: true,
      issues: []
    };

    // Check daily trade limit
    if (accountData.tradesClosedToday >= (accountData.maxDailyTrades || 20)) {
      constraints.valid = false;
      constraints.issues.push(`Daily trade limit reached: ${accountData.tradesClosedToday}/${accountData.maxDailyTrades}`);
    }

    // Check account equity
    const orderValue = order.quantity * order.entryPrice;
    if (orderValue > accountData.accountValue * 0.5) {
      constraints.valid = false;
      constraints.issues.push(`Order size (${orderValue.toFixed(2)}) exceeds 50% of account`);
    }

    // Check total open position value
    const totalOpenValue = accountData.totalOpenValue || 0;
    if (totalOpenValue + orderValue > accountData.accountValue * 1.5) {
      constraints.valid = false;
      constraints.issues.push(`Total open value would exceed 150% of account`);
    }

    return constraints;
  }
}

// ============================================================================
// 8. LOGGING FORMAT (Trade record to vault)
// ============================================================================

class TradeLogger {
  /**
   * Format trade for logging to vault
   */
  formatTradeLog(tradeData) {
    const timestamp = new Date().toISOString();

    const tradeLog = {
      timestamp,
      tradeId: tradeData.tradeId || this.generateTradeId(),
      signal: {
        direction: tradeData.signal.direction,
        confidence: (tradeData.signal.confidence * 100).toFixed(2),
        kelly: tradeData.riskEngineData.kelly.toFixed(2)
      },
      execution: {
        pair: tradeData.pair,
        quantity: parseFloat(tradeData.quantity),
        entryPrice: parseFloat(tradeData.entryPrice),
        leverage: parseFloat(tradeData.leverage || 1.0),
        marginUsed: parseFloat(tradeData.marginUsed || 0)
      },
      riskManagement: {
        stopPrice: parseFloat(tradeData.stopPrice),
        takeProfitPrice: parseFloat(tradeData.takeProfitPrice),
        riskAmount: parseFloat(tradeData.riskAmount),
        rewardAmount: parseFloat(tradeData.rewardAmount),
        riskRewardRatio: parseFloat(tradeData.riskRewardRatio)
      },
      account: {
        preTradeEquity: parseFloat(tradeData.preTradeEquity),
        preTradeMargin: parseFloat(tradeData.preTradeMargin),
        dailyPnL: parseFloat(tradeData.dailyPnL),
        consecutiveLosses: tradeData.consecutiveLosses
      },
      validation: {
        allChecksPassed: tradeData.validationResult?.passed || false,
        failedChecks: tradeData.validationResult?.failedChecks || []
      },
      notes: tradeData.notes || ''
    };

    return tradeLog;
  }

  /**
   * Generate unique trade ID
   */
  generateTradeId() {
    return `TRADE-${Date.now()}-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;
  }

  /**
   * Format trade outcome (post-close)
   */
  formatTradeOutcome(tradeId, exitData) {
    const outcome = {
      tradeId,
      timestamp: new Date().toISOString(),
      exitType: exitData.exitType, // STOP_LOSS, TAKE_PROFIT, MANUAL, TIMEOUT
      exitPrice: parseFloat(exitData.exitPrice),
      exitTime: exitData.exitTime,
      durationMinutes: Math.round((new Date(exitData.exitTime) - new Date(exitData.entryTime)) / 60000),
      pnl: {
        absolute: parseFloat(exitData.pnl),
        percent: (exitData.pnlPercent * 100).toFixed(2),
        riskMultiple: (exitData.pnl / Math.abs(exitData.riskAmount)).toFixed(2)
      },
      status: exitData.pnl > 0 ? 'WIN' : 'LOSS',
      fillDetails: {
        entryFill: exitData.entryFill || 'LIMIT',
        exitFill: exitData.exitFill || 'LIMIT',
        slippage: (exitData.slippage || 0).toFixed(8)
      }
    };

    return outcome;
  }

  /**
   * Generate markdown for vault logging
   */
  generateMarkdownEntry(tradeLog, outcome = null) {
    let md = `## Trade ${tradeLog.tradeId}
**Time:** ${tradeLog.timestamp}
**Pair:** ${tradeLog.execution.pair} | **Direction:** ${tradeLog.signal.direction}
**Entry:** ${parseFloat(tradeLog.execution.entryPrice).toFixed(8)} | **Qty:** ${tradeLog.execution.quantity}

**Risk Management:**
- **Stop:** ${parseFloat(tradeLog.riskManagement.stopPrice).toFixed(8)} | **TP:** ${parseFloat(tradeLog.riskManagement.takeProfitPrice).toFixed(8)}
- **Risk:** ${parseFloat(tradeLog.riskManagement.riskAmount).toFixed(8)} | **Reward:** ${parseFloat(tradeLog.riskManagement.rewardAmount).toFixed(8)}
- **R:R:** ${tradeLog.riskManagement.riskRewardRatio}:1

**Signal Quality:**
- **Confidence:** ${tradeLog.signal.confidence}% | **Kelly:** ${tradeLog.signal.kelly}%

**Account State:**
- **Pre-trade Equity:** ${tradeLog.account.preTradeEquity.toFixed(2)} USDT
- **Daily P&L:** ${tradeLog.account.dailyPnL.toFixed(2)} USDT
- **Consecutive Losses:** ${tradeLog.account.consecutiveLosses}

`;

    if (outcome) {
      md += `**Outcome:** ${outcome.status}
- **Exit Type:** ${outcome.exitType} @ ${outcome.exitPrice}
- **Duration:** ${outcome.durationMinutes} minutes
- **P&L:** ${outcome.pnl.absolute.toFixed(2)} USDT (${outcome.pnl.percent}%)
- **Risk Multiple:** ${outcome.pnl.riskMultiple}R

`;
    }

    md += `**Validation:** ${tradeLog.validation.allChecksPassed ? '✓ PASSED' : '✗ FAILED'}
${tradeLog.notes ? `**Notes:** ${tradeLog.notes}` : ''}

---
`;

    return md;
  }
}

// ============================================================================
// 9. MAIN EXECUTION ORCHESTRATOR
// ============================================================================

class ExecuteTradeOrchestrator {
  constructor(config = {}) {
    this.validator = new RiskValidator(config.accountData, config.riskConfig);
    this.kelly = new KellyCriterion(config.kellyConfig);
    this.sizer = new PositionSizer(config.sizeConfig);
    this.circuitBreaker = new CircuitBreaker(config.circuitBreakerConfig);
    this.stopTpCalc = new StopTakeProfitCalculator(config.stopTpConfig);
    this.marginChecker = new MarginChecker(config.marginConfig);
    this.orderValidator = new OrderValidator(config.orderValidatorConfig);
    this.tradeLogger = new TradeLogger();
  }

  /**
   * Execute complete trade pipeline
   */
  async executeTradeWithRiskManagement(signal, riskEngineData, marketData, accountData) {
    const executionPlan = {
      timestamp: new Date().toISOString(),
      signal,
      riskEngineData,
      stage: 'INIT',
      result: 'PENDING',
      details: {}
    };

    try {
      // STAGE 1: Pre-Order Validation
      executionPlan.stage = 'VALIDATION';
      const validation = this.validator.validate(signal, riskEngineData, marketData);

      if (!validation.passed) {
        executionPlan.result = 'REJECTED';
        executionPlan.details.validation = validation;
        return executionPlan;
      }

      executionPlan.details.validation = { status: 'PASSED' };

      // STAGE 2: Circuit Breaker Check
      executionPlan.stage = 'CIRCUIT_BREAKER';
      const haltStatus = this.circuitBreaker.evaluateHalt(accountData, []);

      if (haltStatus.shouldHalt) {
        executionPlan.result = 'HALTED';
        executionPlan.details.haltStatus = haltStatus;
        return executionPlan;
      }

      // STAGE 3: Kelly Calculation
      executionPlan.stage = 'KELLY_SIZING';
      const kellySize = this.kelly.calculatePositionSize(
        riskEngineData.kelly,
        riskEngineData.winProbability,
        riskEngineData.rewardRiskRatio,
        accountData.accountValue
      );

      // STAGE 4: Position Sizing
      executionPlan.stage = 'POSITION_SIZING';
      const scaledPosition = this.sizer.scaleByConfidence(
        parseFloat(kellySize.positionSizeUSD),
        signal.confidence
      );

      // STAGE 5: Stop/TP Calculation
      executionPlan.stage = 'STOP_TP_CALCULATION';
      const stopTp = this.stopTpCalc.calculate(
        marketData.currentPrice,
        marketData.atr,
        signal.direction,
        riskEngineData.rewardRiskRatio
      );

      // STAGE 6: Contract/Quantity Sizing
      executionPlan.stage = 'CONTRACT_SIZING';
      const contractSize = this.sizer.calculateSpotQuantity(
        scaledPosition.scaledPosition,
        marketData.currentPrice
      );

      // STAGE 7: Margin Check
      executionPlan.stage = 'MARGIN_CHECK';
      const marginHealth = this.marginChecker.checkMarginHealth(accountData.krakenAccount);

      if (marginHealth.status === 'AT_RISK') {
        executionPlan.result = 'MARGIN_CHECK_FAILED';
        executionPlan.details.marginHealth = marginHealth;
        return executionPlan;
      }

      // STAGE 8: Build Order Object
      executionPlan.stage = 'ORDER_BUILD';
      const order = {
        pair: signal.pair,
        direction: signal.direction,
        quantity: parseFloat(contractSize.roundedQuantity),
        entryPrice: marketData.currentPrice,
        stopPrice: parseFloat(stopTp.stopPrice),
        takeProfitPrice: parseFloat(stopTp.takeProfitPrice),
        orderType: 'LIMIT', // or MARKET
        timeInForce: 'GTC' // Good til Cancelled
      };

      // STAGE 9: Order Validation
      executionPlan.stage = 'ORDER_VALIDATION';
      const orderValidation = this.orderValidator.validateOrder(order, marketData.currentPrice);

      if (!orderValidation.valid) {
        executionPlan.result = 'INVALID_ORDER';
        executionPlan.details.orderValidation = orderValidation;
        return executionPlan;
      }

      // STAGE 10: Duplicate Check
      executionPlan.stage = 'DUPLICATE_CHECK';
      const duplicateCheck = this.orderValidator.checkDuplicatePosition(order, accountData.existingPositions || []);

      if (duplicateCheck.hasDuplicate && !signal.allowDuplicate) {
        executionPlan.result = 'DUPLICATE_POSITION';
        executionPlan.details.duplicateCheck = duplicateCheck;
        return executionPlan;
      }

      // STAGE 11: Account Constraints Check
      executionPlan.stage = 'ACCOUNT_CONSTRAINTS';
      const constraintCheck = this.orderValidator.validateAccountConstraints(order, accountData);

      if (!constraintCheck.valid) {
        executionPlan.result = 'CONSTRAINT_VIOLATION';
        executionPlan.details.constraintCheck = constraintCheck;
        return executionPlan;
      }

      // STAGE 12: Format for Kraken
      executionPlan.stage = 'KRAKEN_READY';
      const krakenOrder = {
        pair: order.pair,
        type: order.direction.toLowerCase(),
        ordertype: order.orderType.toLowerCase(),
        volume: order.quantity,
        price: order.entryPrice,
        stopprice: order.stopPrice,
        expiretm: '0',
        userref: parseInt(Date.now() / 1000)
      };

      // Build trade log for vault
      const tradeLog = this.tradeLogger.formatTradeLog({
        tradeId: this.tradeLogger.generateTradeId(),
        signal,
        pair: order.pair,
        quantity: order.quantity,
        entryPrice: order.entryPrice,
        leverage: 1.0,
        marginUsed: 0,
        riskEngineData,
        stopPrice: order.stopPrice,
        takeProfitPrice: order.takeProfitPrice,
        riskAmount: orderValidation.validationSummary.risk,
        rewardAmount: orderValidation.validationSummary.reward,
        riskRewardRatio: orderValidation.validationSummary.riskRewardRatio,
        preTradeEquity: accountData.accountValue,
        preTradeMargin: marginHealth.marginLevel,
        dailyPnL: accountData.dailyPnL,
        consecutiveLosses: accountData.consecutiveLosses,
        validationResult: { passed: true, failedChecks: [] }
      });

      executionPlan.result = 'SUCCESS';
      executionPlan.details = {
        validation,
        kellySize,
        scaledPosition,
        stopTp,
        contractSize,
        marginHealth,
        order,
        orderValidation,
        krakenOrder,
        tradeLog
      };

      return executionPlan;

    } catch (error) {
      executionPlan.result = 'ERROR';
      executionPlan.details.error = {
        stage: executionPlan.stage,
        message: error.message,
        stack: error.stack
      };
      return executionPlan;
    }
  }
}

// ============================================================================
// 10. EXPORT FOR N8N
// ============================================================================

module.exports = {
  RiskValidator,
  KellyCriterion,
  PositionSizer,
  CircuitBreaker,
  StopTakeProfitCalculator,
  MarginChecker,
  OrderValidator,
  TradeLogger,
  ExecuteTradeOrchestrator
};

// ============================================================================
// USAGE IN N8N CODE NODE:
// ============================================================================
/*

const {
  RiskValidator,
  KellyCriterion,
  CircuitBreaker,
  StopTakeProfitCalculator,
  MarginChecker,
  OrderValidator,
  TradeLogger,
  ExecuteTradeOrchestrator
} = require('./n8n-risk-management-system.js');

// Input from previous nodes
const signal = $input.first().json.signal; // { direction, confidence, pair }
const riskEngineData = $input.first().json.riskEngineData; // { kelly, winProbability, rewardRiskRatio }
const marketData = $input.first().json.marketData; // { currentPrice, atr }
const accountData = $input.first().json.accountData; // { accountValue, dailyPnL, etc }

// Initialize orchestrator
const orchestrator = new ExecuteTradeOrchestrator({
  accountData,
  riskConfig: {
    confidenceThreshold: 0.55,
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    minMarginLevel: 2.0,
    maxDrawdown: -0.15,
    maxLeverage: 2.0
  },
  kellyConfig: {
    kellyFraction: 0.25,
    minPositionSize: 0.001,
    maxPositionSize: 0.01
  },
  circuitBreakerConfig: {
    dailyLossLimit: -0.02,
    maxConsecutiveLosses: 3,
    drawdownLimit: -0.15
  },
  stopTpConfig: {
    slMultiplier: 2.0,
    tpMultiplier: 1.5
  },
  marginConfig: {
    minMarginLevel: 2.0
  },
  orderValidatorConfig: {
    minOrderSize: 10,
    maxOrderSize: 50000,
    priceDeviation: 0.02
  }
});

// Execute pipeline
const result = await orchestrator.executeTradeWithRiskManagement(
  signal,
  riskEngineData,
  marketData,
  accountData
);

// Output for next node
return {
  execution_status: result.result,
  order_details: result.details.order,
  kraken_order: result.details.krakenOrder,
  trade_log: result.details.tradeLog,
  validation: result.details.validation,
  full_plan: result
};

*/
