import { getDatabase } from "@/lib/database";
import { CLASSIC_LOG_PATTERN } from "@/lib/spin-unlock";

export function readLogPattern() {
  const row = getDatabase().prepare("SELECT value FROM app_meta WHERE key = 'log_spin_pattern'").get();
  return row ? String(row.value) : CLASSIC_LOG_PATTERN;
}

export function saveLogPattern(pattern: string) {
  getDatabase().prepare("INSERT INTO app_meta(key, value) VALUES ('log_spin_pattern', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(pattern);
}
