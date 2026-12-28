// Exact compatibility allowlist from shared-format.js (v555 / v296)
export const UNIFIED_KEYS = Object.freeze([
  'wlt1', 'basira_egx_state_v1', 'mf_decision_journal_v1',
  'u_flows_v1', 'mf_egx_flows_v1', 'mf_egx_flows_ts_v1', 'mf_egx_hist_v1',
  'mf_wealth_snaps_v1', 'mf_inf_v1', 'mf_inf_auto_v1', 'mf_inf_manual_v1', 'u_inf_v1',
  'mf_fx_tv_src_v1', 'mf_fx_tv_ts_v1',
  'mf_daily_companion_v1', 'mf_daily_companion_priv_v1', 'mf_daily_ai_auto_v1',
  'mf_daily_ai_model_v1', 'mf_daily_ai_last_v1',
  'mf_basira_sync_ts', 'mf_auto_pause_v1', 'lastBackup', 'lastRestore',
  'mf_auto_bk_enabled_v1', 'mf_auto_bk_last_v1',
  'mf_notif_prefs_v1', 'bs_notif_prefs_v1', 'dl_notif_prefs_v1',
  'mf_notif_prefs_v2', 'bs_notif_prefs_v2', 'dl_notif_prefs_v2',
  'suite_privacy_v1', 'theme', 'pv', 'mf_hero_cur',
  'mf_ov_layer_v1', 'mf_v3_alerts_open', 'mf_v3_spark_mode'
]);

export const EXCLUDED_SECRETS = Object.freeze(['mf_daily_ai_key_v1', 'wlt1_lock']);
export const EXCLUDED_LOG_RE = /_notif_log_v\d+$/;
const ALLOWED_SET = new Set(UNIFIED_KEYS);
const SECRET_SET = new Set(EXCLUDED_SECRETS);

export function isAllowedKey(key) {
  if (!key || typeof key !== 'string') return false;
  if (SECRET_SET.has(key)) return false;
  if (EXCLUDED_LOG_RE.test(key)) return false;
  return ALLOWED_SET.has(key);
}
