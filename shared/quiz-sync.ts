/** Network policy, independent of the dashboard's game timings. */
export const QUIZ_SYNC = {
  recoveryMs: 60_000,
  degradedMs: 10_000,
  staffDebounceMs: 1000,
  staffPresenceMs: 3000,
  participantDebounceMs: 250,
  pingMs: 30_000,
  ticketMs: 45_000,
  authorizationMs: 300_000,
} as const;
