/**
 * Groq Fallback Signal Generator
 *
 * Used when Claude API times out, rate limits, or returns errors.
 * Fast fallback (<500ms) for crypto trading signals.
 *
 * Input: $json.market_context (from Claude node error handler)
 * Output: {signal, confidence, reasoning, latency_ms, cost_usd}
 */

async function groqFallback() {
  const startTime = Date.now();

  // ===== 1. INPUT VALIDATION =====
  const marketContext = $json.market_context;

  if (!marketContext) {
    return {
      signal: 'HOLD',
      confidence: 0,
      reasoning: 'No market context provided',
      source: 'groq_fallback_error',
      timestamp: new Date().toISOString(),
      error: 'missing_input'
    };
  }

  // ===== 2. GROQ API CONFIGURATION =====
  const GROQ_API_KEY = process.env.GROQ_API_KEY || $env.GROQ_API_KEY;
  const GROQ_MODEL = 'llama-3.3-70b-specdec';
  const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
  const TIMEOUT_MS = 1500;  // 1.5s timeout for fast fallback

  if (!GROQ_API_KEY) {
    return {
      signal: 'HOLD',
      confidence: 0,
      reasoning: 'Groq API key not configured',
      source: 'groq_fallback_error',
      error: 'missing_api_key',
      timestamp: new Date().toISOString()
    };
  }

  // ===== 3. PREPARE REQUEST =====
  const systemPrompt = `You are a fast financial signal analyzer. Respond ONLY with valid JSON (no markdown, no explanations).
JSON format:
{
  "signal": "BUY" or "SELL" or "HOLD",
  "confidence": 0-100 (integer),
  "reasoning": "<max 100 characters>",
  "key_factor": "<1-2 words indicating primary driver>"
}`;

  const userMessage = formatMarketContext(marketContext);

  const requestPayload = {
    model: GROQ_MODEL,
    messages: [
      {
        role: 'system',
        content: systemPrompt
      },
      {
        role: 'user',
        content: userMessage
      }
    ],
    temperature: 0.1,  // Deterministic
    max_tokens: 512,   // Fast response
    top_p: 0.9,
    stream: false
  };

  // ===== 4. MAKE REQUEST WITH TIMEOUT =====
  let response;
  try {
    response = await fetchWithTimeout(
      GROQ_ENDPOINT,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(requestPayload)
      },
      TIMEOUT_MS
    );
  } catch (error) {
    return handleGroqError(error, startTime);
  }

  if (!response.ok) {
    return handleGroqHttpError(response, startTime);
  }

  // ===== 5. PARSE RESPONSE =====
  let data;
  try {
    data = await response.json();
  } catch (error) {
    return {
      signal: 'HOLD',
      confidence: 0,
      reasoning: 'Failed to parse Groq JSON response',
      source: 'groq_fallback_error',
      error: 'json_parse_error',
      timestamp: new Date().toISOString(),
      latency_ms: Date.now() - startTime
    };
  }

  // ===== 6. EXTRACT & VALIDATE SIGNAL =====
  if (!data.choices || !data.choices[0]) {
    return {
      signal: 'HOLD',
      confidence: 0,
      reasoning: 'Empty response from Groq',
      source: 'groq_fallback_error',
      error: 'empty_response',
      timestamp: new Date().toISOString(),
      latency_ms: Date.now() - startTime
    };
  }

  const responseText = data.choices[0].message?.content || '';
  let signal;

  try {
    signal = JSON.parse(responseText);
  } catch (error) {
    return {
      signal: 'HOLD',
      confidence: 0,
      reasoning: 'Groq returned non-JSON response',
      source: 'groq_fallback_error',
      error: 'invalid_signal_format',
      raw_response: responseText.substring(0, 200),
      timestamp: new Date().toISOString(),
      latency_ms: Date.now() - startTime
    };
  }

  // ===== 7. VALIDATE & NORMALIZE SIGNAL =====
  const validSignals = ['BUY', 'SELL', 'HOLD'];
  if (!validSignals.includes(signal.signal)) {
    signal.signal = 'HOLD';
  }

  signal.confidence = Math.max(0, Math.min(100, parseInt(signal.confidence) || 0));

  // ===== 8. CALCULATE COST & METRICS =====
  const latencyMs = Date.now() - startTime;
  const totalTokens = data.usage?.total_tokens || 0;
  const promptTokens = data.usage?.prompt_tokens || 0;
  const completionTokens = data.usage?.completion_tokens || 0;

  // Groq pricing: $0.05 per 1M input, $0.15 per 1M output
  const inputCost = (promptTokens / 1000000) * 0.05;
  const outputCost = (completionTokens / 1000000) * 0.15;
  const totalCost = inputCost + outputCost;

  // ===== 9. RETURN FORMATTED RESPONSE =====
  return {
    signal: signal.signal,
    confidence: signal.confidence,
    reasoning: signal.reasoning || '',
    key_factor: signal.key_factor || '',

    // Metadata
    source: 'groq_fallback',
    model: GROQ_MODEL,
    fallback: true,
    timestamp: new Date().toISOString(),

    // Performance
    latency_ms: latencyMs,
    tokens: {
      prompt: promptTokens,
      completion: completionTokens,
      total: totalTokens
    },

    // Cost tracking
    cost: {
      input_usd: parseFloat(inputCost.toFixed(8)),
      output_usd: parseFloat(outputCost.toFixed(8)),
      total_usd: parseFloat(totalCost.toFixed(8))
    },

    // Quality metrics
    throughput: {
      tokens_per_second: Math.round((totalTokens / latencyMs) * 1000)
    }
  };
}

/**
 * Helper: Format market context into readable message
 */
function formatMarketContext(context) {
  if (typeof context === 'string') {
    return context;
  }

  let message = '';

  if (context.symbol) {
    message += `Symbol: ${context.symbol}\n`;
  }
  if (context.price !== undefined) {
    message += `Price: ${context.price}\n`;
  }
  if (context['24h_change'] !== undefined) {
    message += `24h Change: ${context['24h_change']}%\n`;
  }
  if (context.volume) {
    message += `Volume: ${formatNumber(context.volume)}\n`;
  }
  if (context.rsi !== undefined) {
    message += `RSI: ${context.rsi}\n`;
  }
  if (context.macd) {
    message += `MACD: ${context.macd}\n`;
  }
  if (context.moving_avg_200) {
    message += `200-Day MA: ${context.moving_avg_200}\n`;
  }
  if (context.analysis_request) {
    message += `\nRequest: ${context.analysis_request}\n`;
  }

  return message || JSON.stringify(context);
}

/**
 * Helper: Format large numbers with commas
 */
function formatNumber(num) {
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
}

/**
 * Helper: Fetch with timeout support
 */
async function fetchWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Helper: Handle Groq network/timeout errors
 */
function handleGroqError(error, startTime) {
  let reason = 'Groq API error';
  let errorType = 'unknown_error';

  if (error.name === 'AbortError') {
    reason = 'Groq API timeout (>1.5s)';
    errorType = 'timeout';
  } else if (error.message?.includes('fetch')) {
    reason = 'Network error calling Groq API';
    errorType = 'network_error';
  }

  return {
    signal: 'HOLD',
    confidence: 0,
    reasoning: reason,
    source: 'groq_fallback_error',
    error: errorType,
    timestamp: new Date().toISOString(),
    latency_ms: Date.now() - startTime
  };
}

/**
 * Helper: Handle Groq HTTP error responses
 */
function handleGroqHttpError(response, startTime) {
  const statusCode = response.status;
  let reason = `Groq API error: ${statusCode}`;
  let errorType = 'http_error';

  const statusReasons = {
    400: 'Invalid request parameters',
    401: 'Invalid API key',
    403: 'Insufficient permissions',
    429: 'Rate limit exceeded',
    500: 'Groq server error',
    503: 'Groq service unavailable'
  };

  if (statusReasons[statusCode]) {
    reason = statusReasons[statusCode];
    errorType = statusCode === 429 ? 'rate_limit' : errorType;
  }

  return {
    signal: 'HOLD',
    confidence: 0,
    reasoning: reason,
    source: 'groq_fallback_error',
    error: errorType,
    http_status: statusCode,
    timestamp: new Date().toISOString(),
    latency_ms: Date.now() - startTime
  };
}

// ===== EXECUTE =====
return await groqFallback();
