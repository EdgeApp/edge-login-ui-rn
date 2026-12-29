/** Stands in for the native `AbcCoreJsUi` module. Tests replace its methods. */
export const nativeMethods = {
  supportsTouchId: async (): Promise<boolean> => true,
  getSupportedBiometryType: async (): Promise<string | null> => 'FaceID',
  setKeychainString: async (secret: string, name: string): Promise<void> => {},
  getKeychainString: async (name: string): Promise<string> =>
    `secret for ${name}`,
  authenticateTouchID: async (): Promise<boolean> => true,
  getKeychainStringWithFingerprint: async (
    name: string
  ): Promise<string | undefined> => `secret for ${name}`
}

export const platform = { OS: 'ios' }

/** Stands in for `react-native-email-link`. Tests replace its method. */
export const emailLink = {
  openComposer: async (email: { body: string }): Promise<unknown> => undefined
}

/** Stands in for the `AirshipInstance` service. Tests read the errors. */
export const airship = {
  Airship: { clear: (): void => {} },
  shownErrors: [] as unknown[],
  showError(error: unknown): void {
    airship.shownErrors.push(error)
  }
}
