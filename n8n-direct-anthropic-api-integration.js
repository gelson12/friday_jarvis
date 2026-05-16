/**
 * DIRECT ANTHROPIC API INTEGRATION FOR N8N CODE NODE
 * Production-ready with full error handling, fallback logic, and comprehensive logging
 *
 * Model: claude-3-5-sonnet-20241022 (Sonnet for quality) or claude-3-5-haiku-20241022 (Haiku for speed)
 * Max tokens: 1024
 * Timeout: 3 seconds (n8n hard limit)
 *
 * INPUT SCHEMA:
 * {
 *   marketContext: { regime: "bull|bear|sideways", ohlcv: {...}, previousSignals: [...] },
 *   useHaiku: false  // optional: true for haiku (faster), false for sonnet (quality)
 * }
 *
 * OUTPUT SCHEMA:
 * {
 *   signal: "BUY|SELL|HOLD",
 *   confidence: 0-100,
 *   reasoning: "string",
 *   risk_level: "LOW|MEDIUM|HIGH",
 *   model_used: "haiku|sonnet",
 *   input_tokens: number,
 *   processing_time_ms: number,
 *   timestamp: ISO8601,
 *   fallback_used: boolean
 * }
 */

// ============================================================================
// CONSTANTS & CONFIGURATION
// ============================================================================

const ANTHROPIC_API_KEY = $env.ANTHROPIC_API_KEY;
const GROQ_API_KEY = $env.GROQ_API_KEY;
const LOG_LEVEL = $env.N8N_LOG_LEVEL || "info"; // "debug", "info", "warn", "error"

const MODELS = {
  SONNET: "claude-3-5-sonnet-20241022",
  HAIKU: "claude-3-5-haiku-20241022"
};

const TIMEOUTS = {
  FETCH: 3000,        // 3 seconds for n8n hard limit
  GROQ_FALLBACK: 2000 // 2 seconds for Groq fallback
};

const API_ENDPOINTS = {
  ANTHROPIC: "https://api.anthropic.com/v1/messages",
  GROQ: "https://api.groq.com/openai/v1/chat/completions"
};

const SYSTEM_PROMPT = `You are an expert crypto trading signal synthesizer integrated into an algorithmic trading system.

Your task: Analyze market context and generate a trading signal with confidence and risk assessment.

SIGNAL RULES:
- BUY: Bullish momentum with low draw-down risk (confidence 70+, risk LOW/MEDIUM)
- SELL: Bearish momentum or overbought conditions (confidence 70+, risk LOW/MEDIUM)
- HOLD: Uncertain or conflicting signals (confidence < 70)

OUTPUT: Valid JSON only (no markdown, no explanation):
{
  "signal": "BUY|SELL|HOLD",
  "confidence": 0-100,
  "reasoning": "2-3 sentence technical analysis",
  "risk_level": "LOW|MEDIUM|HIGH"
}

Be concise. Reasoning under 150 chars. No commentary.`;

// ============================================================================
// LOGGING UTILITY
// ============================================================================

const logger = {
  debug: (msg, data) => LOG_LEVEL === "debug" && console.log(`[DEBUG] ${msg}`, data),
  info: (msg, data) => (LOG_LEVEL === "debug" || LOG_LEVEL === "info") && console.log(`[INFO] ${msg}`, data),
  warn: (msg, data) => console.warn(`[WARN] ${msg}`, data),
  error: (msg, data) => console.error(`[ERROR] ${msg}`, data)
};

// ============================================================================
// REQUEST/RESPONSE VALIDATORS
// ============================================================================

function validateInput(data) {
  if (!data.marketContext) {
    throw new Error("Missing marketContext in input");
  }
  if (!data.marketContext.regime) {
    throw new Error("Missing regime in marketContext");
  }
  return {
    marketContext: data.marketContext,
    useHaiku: data.useHaiku === true
  };
}

function validateAPIResponse(response, isGroq = false) {
  if (isGroq) {
    // Groq OpenAI-compatible format
    if (!response.choices || !response.choices[0]) {
      throw new Error("Invalid Groq response structure");
    }
    const content = response.choices[0].message?.content;
    if (!content) {
      throw new Error("No content in Groq response");
    }
    return content;
  } else {
    // Anthropic format
    if (!response.content || !Array.isArray(response.content) || response.content.length === 0) {
      throw new Error("Invalid Anthropic response structure");
    }
    const textBlock = response.content.find(block => block.type === "text");
    if (!textBlock || !textBlock.text) {
      throw new Error("No text content in Anthropic response");
    }
    return textBlock.text;
  }
}

function parseSignalJSON(jsonStr) {
  try {
    const parsed = JSON.parse(jsonStr.trim());

    // Validate signal field
    if (!["BUY", "SELL", "HOLD"].includes(parsed.signal)) {
      throw new Error(`Invalid signal: ${parsed.signal}`);
    }

    // Validate confidence
    const confidence = parseInt(parsed.confidence, 10);
    if (isNaN(confidence) || confidence < 0 || confidence > 100) {
      throw new Error(`Invalid confidence: ${parsed.confidence}`);
    }

    // Validate risk_level
    if (!["LOW", "MEDIUM", "HIGH"].includes(parsed.risk_level)) {
      throw new Error(`Invalid risk_level: ${parsed.risk_level}`);
    }

    // Validate reasoning
    if (typeof parsed.reasoning !== "string" || parsed.reasoning.length === 0) {
      throw new Error("Invalid reasoning field");
    }

    return parsed;
  } catch (error) {
    logger.error("JSON parse error", { error: error.message, jsonStr: jsonStr.substring(0, 100) });
    throw new Error(`Failed to parse signal JSON: ${error.message}`);
  }
}

// ============================================================================
// ANTHROPIC API CALL (PRIMARY)
// ============================================================================

async function callAnthropicAPI(marketContext, useHaiku = false) {
  const startTime = Date.now();
  const model = useHaiku ? MODELS.HAIKU : MODELS.SONNET;

  if (!ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY not configured in n8n secrets");
  }

  const userMessage = `
Market Context:
- Regime: ${marketContext.regime}
- OHLCV Data: ${JSON.stringify(marketContext.ohlcv || {})}
- Previous Signals: ${JSON.stringify(marketContext.previousSignals || [])}

Generate trading signal.`;

  const payload = {
    model: model,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: userMessage
      }
    ]
  };

  logger.debug("Anthropic request", { model, maxTokens: 1024 });

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUTS.FETCH);

    const response = await fetch(API_ENDPOINTS.ANTHROPIC, {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    // Handle HTTP errors
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));

      if (response.status === 401) {
        throw new Error("Invalid ANTHROPIC_API_KEY - authentication failed");
      }
      if (response.status === 429) {
        throw new Error(`Rate limited (429). Retry-After: ${response.headers.get("retry-after") || "unknown"}`);
      }
      if (response.status === 500 || response.status === 502 || response.status === 503) {
        throw new Error(`Anthropic API error (${response.status}): ${errorData.error?.message || "Service unavailable"}`);
      }

      throw new Error(`HTTP ${response.status}: ${errorData.error?.message || "Unknown error"}`);
    }

    const responseData = await response.json();
    logger.debug("Anthropic response", {
      usage: responseData.usage,
      model: responseData.model
    });

    const textContent = validateAPIResponse(responseData, false);
    const signalData = parseSignalJSON(textContent);

    const processingTime = Date.now() - startTime;

    return {
      ...signalData,
      model_used: useHaiku ? "haiku" : "sonnet",
      input_tokens: responseData.usage?.input_tokens || 0,
      processing_time_ms: processingTime,
      timestamp: new Date().toISOString(),
      fallback_used: false,
      metadata: {
        provider: "anthropic",
        stopReason: responseData.stop_reason
      }
    };
  } catch (error) {
    const processingTime = Date.now() - startTime;
    logger.error("Anthropic API call failed", { error: error.message, duration: processingTime });
    throw error;
  }
}

// ============================================================================
// GROQ FALLBACK API CALL (FALLBACK)
// ============================================================================

async function callGroqFallback(marketContext) {
  const startTime = Date.now();

  if (!GROQ_API_KEY) {
    logger.warn("GROQ_API_KEY not configured - cannot use Groq fallback");
    return null;
  }

  const userMessage = `
Market Context:
- Regime: ${marketContext.regime}
- OHLCV Data: ${JSON.stringify(marketContext.ohlcv || {})}
- Previous Signals: ${JSON.stringify(marketContext.previousSignals || [])}

Generate trading signal in JSON format only.`;

  const payload = {
    model: "mixtral-8x7b-32768",
    messages: [
      {
        role: "system",
        content: SYSTEM_PROMPT
      },
      {
        role: "user",
        content: userMessage
      }
    ],
    temperature: 0.7,
    max_tokens: 512
  };

  logger.info("Fallback: Calling Groq API", { model: "mixtral-8x7b-32768" });

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUTS.GROQ_FALLBACK);

    const response = await fetch(API_ENDPOINTS.GROQ, {
      method: "POST",
      headers: {
        "authorization": `Bearer ${GROQ_API_KEY}`,
        "content-type": "application/json"
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(`Groq error (${response.status}): ${errorData.error?.message || "Unknown"}`);
    }

    const responseData = await response.json();
    const textContent = validateAPIResponse(responseData, true);
    const signalData = parseSignalJSON(textContent);

    const processingTime = Date.now() - startTime;

    return {
      ...signalData,
      model_used: "groq-mixtral",
      input_tokens: responseData.usage?.prompt_tokens || 0,
      processing_time_ms: processingTime,
      timestamp: new Date().toISOString(),
      fallback_used: true,
      metadata: {
        provider: "groq",
        stopReason: responseData.choices[0]?.finish_reason
      }
    };
  } catch (error) {
    const processingTime = Date.now() - startTime;
    logger.error("Groq fallback failed", { error: error.message, duration: processingTime });
    return null;
  }
}

// ============================================================================
// ERROR RESPONSE BUILDERS (When everything fails)
// ============================================================================

function buildErrorResponse(error, context) {
  logger.error("Building error response", { error: error.message, context });

  // Return a safe, always-valid response
  return {
    signal: "HOLD",  // Conservative default
    confidence: 0,
    reasoning: `System error: ${error.message.substring(0, 80)}. Manual review required.`,
    risk_level: "HIGH",
    model_used: "error-fallback",
    input_tokens: 0,
    processing_time_ms: 0,
    timestamp: new Date().toISOString(),
    fallback_used: true,
    error: {
      message: error.message,
      type: error.name,
      context: context
    }
  };
}

// ============================================================================
// MAIN ENTRY POINT
// ============================================================================

async function main() {
  const executionStart = Date.now();

  try {
    logger.info("Starting Direct Anthropic API integration");

    // Step 1: Validate input
    const { marketContext, useHaiku } = validateInput($input.first());
    logger.debug("Input validated", { regime: marketContext.regime, useHaiku });

    // Step 2: Try primary Anthropic API
    try {
      const result = await callAnthropicAPI(marketContext, useHaiku);
      logger.info("Anthropic API success", {
        signal: result.signal,
        confidence: result.confidence,
        tokens: result.input_tokens,
        time: result.processing_time_ms
      });
      return [result];
    } catch (anthropicError) {
      logger.warn("Anthropic API failed, attempting Groq fallback", {
        error: anthropicError.message
      });

      // Step 3: Try Groq fallback
      const groqResult = await callGroqFallback(marketContext);
      if (groqResult) {
        logger.info("Groq fallback success", {
          signal: groqResult.signal,
          confidence: groqResult.confidence
        });
        return [groqResult];
      }

      // Step 4: Both APIs failed - return error response
      logger.error("Both APIs failed", {
        anthropic: anthropicError.message,
        groq: "no fallback available"
      });
      return [buildErrorResponse(anthropicError, "both-apis-failed")];
    }
  } catch (error) {
    // Top-level error handling (should not reach here in normal flow)
    logger.error("Unexpected error in main", { error: error.message });
    return [buildErrorResponse(error, "unexpected-error")];
  }
}

// ============================================================================
// EXECUTION
// ============================================================================

return await main();
