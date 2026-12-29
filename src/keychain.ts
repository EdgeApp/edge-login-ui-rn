import { EdgeAccount, EdgeUserInfo } from 'edge-core-js'
import { NativeModules, Platform } from 'react-native'

import { lstrings } from './common/locales/strings'
import { BiometryType } from './components/publicApi/publicTypes'
import {
  getKeychainStatus,
  readKeychainFile,
  saveKeychainStatus
} from './util/keychainFile'

interface NativeMethods {
  supportsTouchId: () => Promise<boolean>
  getSupportedBiometryType: () => Promise<
    'FaceID' | 'TouchID' | 'Fingerprint' | null
  >

  /**
   * Stores a secret on either iOS and Android.
   */
  setKeychainString: (secret: string, name: string) => Promise<void>

  /**
   * Forgets a secret on either iOS or Android.
   */
  clearKeychain: (name: string) => Promise<void>

  /**
   * Retrieves a stored secret on iOS.
   * Call `authenticateTouchID` to show a fingerprint prompt separately,
   * since this requires no authentication.
   */
  getKeychainString: (name: string) => Promise<string>

  /**
   * Performs a biometric authentication on iOS.
   */
  authenticateTouchID: (
    promptString: string,
    fallbackString: string
  ) => Promise<boolean>

  /**
   * Retrieves a stored secret on Android, with authentication.
   */
  getKeychainStringWithFingerprint: (
    name: string,
    promptString: string
  ) => Promise<string | undefined>
}

const nativeMethods: NativeMethods = NativeModules.AbcCoreJsUi

/**
 * Should be called at login to ensure biometric login is properly enabled.
 * @param account The account that has just logged in.
 */
export async function refreshTouchId(account: EdgeAccount): Promise<void> {
  const supported = await supportsTouchId()
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, account)

  if (supported && status !== false && !account.isDuressAccount) {
    const loginKey = await account.getLoginKey()
    const location =
      typeof status === 'string' ? status : account.rootLoginId + '_loginId'
    await saveLoginKey(loginKey, location)

    // Update the file:
    await saveKeychainStatus(file, account, location)
  }
}

export async function isTouchEnabled(account: EdgeAccount): Promise<boolean> {
  const supported = await supportsTouchId()
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, account)

  return supported && typeof status === 'string'
}

export async function enableTouchId(account: EdgeAccount): Promise<void> {
  const supported = await supportsTouchId()
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, account)

  if (!supported || account.isDuressAccount) {
    throw new Error('TouchIdNotSupportedError')
  }

  const loginKey = await account.getLoginKey()
  const location =
    typeof status === 'string' ? status : account.rootLoginId + '_loginId'
  await saveLoginKey(loginKey, location)

  // Update the file:
  await saveKeychainStatus(file, account, location)
}

export async function disableTouchId(account: EdgeAccount): Promise<void> {
  const supported = await supportsTouchId()
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, account)

  if (supported && typeof status === 'string') {
    await nativeMethods.clearKeychain(status)
  }

  // Update the file:
  await saveKeychainStatus(file, account, false)
}

export async function getSupportedBiometryType(): Promise<BiometryType> {
  try {
    const supported = await supportsTouchId()
    if (!supported) return false
    const biometryType = await nativeMethods.getSupportedBiometryType()
    switch (biometryType) {
      // Keep these as-is:
      case 'FaceID':
      case 'TouchID':
        return biometryType

      // Android sends this one:
      case 'Fingerprint':
        return 'TouchID'

      // Translate anything truthy to 'TouchID':
      default:
        return biometryType ? 'TouchID' : false
    }
  } catch (error) {
    console.log(error)
    return false
  }
}

/**
 * Looks up the stored biometric secret for a user.
 * Returns undefined if there is no secret, or if the user denies the request.
 * Throws if the read fails.
 */
export async function getLoginKey(
  userInfo: EdgeUserInfo,
  promptString: string,
  fallbackString: string
): Promise<string | undefined> {
  const supported = await supportsTouchId()
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, userInfo)

  if (!supported || typeof status !== 'string') {
    return
  }

  if (Platform.OS === 'ios') {
    const loginKey = await nativeMethods.getKeychainString(status)
    if (typeof loginKey !== 'string' || loginKey.length <= 10) {
      return
    }

    const success = await nativeMethods.authenticateTouchID(
      promptString,
      fallbackString
    )
    if (success) return loginKey
  } else if (Platform.OS === 'android') {
    try {
      return await nativeMethods.getKeychainStringWithFingerprint(
        status,
        promptString
      )
    } catch (error: unknown) {
      // The user closed the prompt:
      if (String(error).includes('ErrorFingerprintNoLogin')) return
      throw new Error(lstrings.biometric_login_unavailable)
    }
  }
}

/** The native errors are in English, so this replaces them. */
async function saveLoginKey(loginKey: string, location: string): Promise<void> {
  try {
    await nativeMethods.setKeychainString(loginKey, location)
  } catch (error: unknown) {
    console.log('Cannot save the biometric login:', error)
    throw new Error(lstrings.biometric_save_error)
  }
}

async function supportsTouchId(): Promise<boolean> {
  if (nativeMethods == null) {
    console.warn('Native edge-login-ui-rn methods are missing')
    return false
  }
  const out = await nativeMethods.supportsTouchId()
  return !!out
}
