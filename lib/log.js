'use strict';
// Einzeilige Protokollausgabe (für docker logs, fail2ban, CrowdSec). Werte werden JSON-kodiert → keine Log-Injection.
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const min = LEVELS[String(process.env.LOG_LEVEL || 'info').toLowerCase()] || LEVELS.info;

function log(level, msg, fields) {
  if ((LEVELS[level] || 20) < min) return;
  let line = `${new Date().toISOString()} ${level.toUpperCase().padEnd(5)} ${msg}`;
  if (fields) for (const [k, v] of Object.entries(fields)) if (v !== undefined) line += ` ${k}=${JSON.stringify(v)}`;
  (LEVELS[level] >= LEVELS.warn ? console.error : console.log)(line);
}

module.exports = {
  debug: (m, f) => log('debug', m, f),
  info: (m, f) => log('info', m, f),
  warn: (m, f) => log('warn', m, f),
  error: (m, f) => log('error', m, f),
};
