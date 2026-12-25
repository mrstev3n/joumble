export function errorStatus(
  message: string,
): 400 | 401 | 403 | 404 | 409 | 503 {
  if (message.includes("unauthenticated")) return 401;
  if (message.includes("forbidden")) return 403;
  if (message.includes("not_found")) return 404;
  if (/conflict|full|closed|pending_reviews|invalid_state/.test(message))
    return 409;
  return 400;
}
