# PHASE 1 DATABASE SETUP SCRIPT
# Purpose: Initialize SQLite database with trading tables
# Usage: ./setup_phase1_db.ps1 -DbPath ./phase1_trading.db

param(
    [string]$DbPath = "./phase1_trading.db",
    [string]$DbType = "sqlite"
)

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "PHASE 1 DATABASE SETUP" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

if ($DbType -eq "sqlite") {
    # SQLite setup
    Write-Host "Setting up SQLite database at: $DbPath" -ForegroundColor Yellow

    # Create SQL schema
    $schema = @"
-- Trades Table: Records all paper trading signals and results
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL,
  signal TEXT NOT NULL CHECK(signal IN ('BUY', 'SELL', 'HOLD')),
  signal_source TEXT,
  confidence REAL NOT NULL CHECK(confidence >= 0 AND confidence <= 1),
  position_size REAL,
  current_price REAL,
  entry_price REAL,
  stop_loss REAL,
  take_profit REAL,
  units REAL,
  kelly_fraction REAL,
  risk_amount REAL,
  status TEXT DEFAULT 'OPEN' CHECK(status IN ('OPEN', 'CLOSED', 'CANCELLED')),
  exit_price REAL,
  exit_time TEXT,
  pnl REAL,
  pnl_percent REAL,
  win_loss INTEGER,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Signals Table: History of signal generation for analysis
CREATE TABLE IF NOT EXISTS signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL,
  source TEXT NOT NULL,
  signal TEXT NOT NULL,
  confidence REAL NOT NULL,
  reasoning TEXT,
  processing_time_ms INTEGER,
  fallback_used BOOLEAN DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Metrics Table: Daily aggregated metrics
CREATE TABLE IF NOT EXISTS metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  total_trades INTEGER,
  winning_trades INTEGER,
  losing_trades INTEGER,
  win_rate REAL,
  avg_win REAL,
  avg_loss REAL,
  profit_factor REAL,
  expectancy REAL,
  max_drawdown REAL,
  sharpe_ratio REAL,
  total_pnl REAL,
  status TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Alerts Table: Alert history for debugging
CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL,
  alert_type TEXT NOT NULL,
  alert_level TEXT,
  message TEXT,
  sent_via TEXT,
  sent_status TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Account Balance Log: Track simulated account balance over time
CREATE TABLE IF NOT EXISTS account_balance_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL,
  balance REAL NOT NULL,
  drawdown REAL,
  max_balance REAL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Configuration Log: Track parameter changes
CREATE TABLE IF NOT EXISTS config_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL,
  parameter TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  changed_by TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_trades_timestamp ON trades(timestamp);
CREATE INDEX IF NOT EXISTS idx_trades_signal ON trades(signal);
CREATE INDEX IF NOT EXISTS idx_trades_status ON trades(status);
CREATE INDEX IF NOT EXISTS idx_signals_timestamp ON signals(timestamp);
CREATE INDEX IF NOT EXISTS idx_signals_source ON signals(source);
CREATE INDEX IF NOT EXISTS idx_metrics_date ON metrics(date);
CREATE INDEX IF NOT EXISTS idx_alerts_timestamp ON alerts(timestamp);
"@

    # Write SQL to temp file
    $tempSql = "$env:TEMP\phase1_schema.sql"
    Set-Content -Path $tempSql -Value $schema -Encoding UTF8

    try {
        # Execute SQL using sqlite3
        & sqlite3 $DbPath < $tempSql
        Write-Host "SUCCESS: Database schema created" -ForegroundColor Green

        # Verify tables
        Write-Host "Verifying tables..." -ForegroundColor Yellow
        $tables = & sqlite3 $DbPath "SELECT name FROM sqlite_master WHERE type='table';" | Out-String
        Write-Host $tables -ForegroundColor Cyan

        # Initialize sample data
        Write-Host "Initializing sample configuration..." -ForegroundColor Yellow

        $init_data = @"
INSERT INTO config_log (timestamp, parameter, old_value, new_value, changed_by)
VALUES (datetime('now'), 'INITIAL_SETUP', NULL, '2026-05-15', 'setup_script');

INSERT INTO account_balance_log (timestamp, balance, drawdown, max_balance)
VALUES (datetime('now'), 50000, 0, 50000);
"@

        $tempInit = "$env:TEMP\phase1_init.sql"
        Set-Content -Path $tempInit -Value $init_data -Encoding UTF8
        & sqlite3 $DbPath < $tempInit

        Write-Host "SUCCESS: Database initialized with default configuration" -ForegroundColor Green

        # Cleanup
        Remove-Item $tempSql, $tempInit -Force

    } catch {
        Write-Host "ERROR: Failed to create database - $_" -ForegroundColor Red
        exit 1
    }

} elseif ($DbType -eq "postgres") {
    Write-Host "Postgres setup requires manual execution of schema.sql" -ForegroundColor Yellow
    Write-Host "Please use pg_dump or execute via psql CLI" -ForegroundColor Cyan
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "DATABASE READY FOR PHASE 1" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Yellow
Write-Host "1. Update .env-phase1 with database path" -ForegroundColor White
Write-Host "2. Import n8n workflow" -ForegroundColor White
Write-Host "3. Configure n8n database node with: $DbPath" -ForegroundColor White
Write-Host "4. Run test_phase1.ps1 to verify" -ForegroundColor White
