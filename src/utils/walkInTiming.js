export const WALKIN_REMINDER_MS = 30 * 1000;

/**
 * True once a pending walk-in request is old enough for the one-time reminder.
 * Timeout itself is driven by the stored expiresAt, not this helper.
 */
export function shouldSendReminder(requestedAt, now = new Date()) {
  return now.getTime() - new Date(requestedAt).getTime() >= WALKIN_REMINDER_MS;
}
