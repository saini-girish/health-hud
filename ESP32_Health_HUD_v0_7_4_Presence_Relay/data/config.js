/* Health HUD - user settings (web side). Edit and re-upload the filesystem image. */
window.HUD_CONFIG = {
  /* Optional "Subject" block on the overview. Leave null to show NOT SET. Nothing is invented. */
  subject: { heightCm: null, weightKg: null, age: null, sex: null },
  /* Used only to compute heart-rate zones. ASSUMPTION: 190 if you do not set your own. */
  maxHr: 190,
  /* Seconds without a live heart-rate sample before the feed is shown as STALE. */
  staleAfterS: 10,
  /* Poll intervals (ms). */
  pollLiveMs: 1000,
  pollLatestMs: 15000
};
