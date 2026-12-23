/**
 * What a boleto costs when it is paid late: a fine of 2% and interest of 1% a
 * month, by the day. The bank rounds each one on its own.
 */
export function lateCents(cents: number, daysLate: number): number {
  const fine = Math.round((cents * 2) / 100);
  const interest = Math.round((cents * daysLate) / 3000);
  return fine + interest;
}
