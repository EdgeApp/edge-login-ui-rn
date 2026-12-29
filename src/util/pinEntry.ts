export const PIN_LENGTH = 4

/**
 * True while a login request is running. A PIN login starts with the last digit
 * and clears the PIN once it settles.
 */
export function isLoginRunning(isBusy: boolean, pin: string): boolean {
  return isBusy || pin.length === PIN_LENGTH
}

/**
 * Returns the PIN after a keypad press, or undefined if the press must be
 * ignored. A locked keypad covers a lockout countdown and a running login,
 * where another entry would send a second login to the server.
 */
export function pressPinKey(
  pin: string,
  key: string,
  isLocked: boolean
): string | undefined {
  if (isLocked || pin.length >= PIN_LENGTH) return undefined
  return key === 'back' ? pin.slice(0, -1) : pin + key
}
