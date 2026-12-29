import { EdgeAccount, EdgeUserInfo } from 'edge-core-js'
import { NativeModules, Platform } from 'react-native'

import { BiometryType } from './components/publicApi/publicTypes'
import {
  getKeychainStatus,
  KeychainInfo,
  readKeychainFile,
  saveKeychainStatus
} from './util/keychainFile'

interface NativeMethods {
  supportsTouchId: () => Promise<boolean>
  getSupportedBiometryType: () => Promise<
    'FaceID' | 'TouchID' | 'Fingerprint' | null
  >

  /**
   * Stores a secret on either iOS or Android. On iOS, this also stores the
   * current biometric enrollment state beside it.
   * Rejects if anything could not be stored.
   */
  setKeychainString: (secret: string, name: string) => Promise<void>

  /**
   * Forgets a secret on either iOS or Android.
   * Android rejects if this fails, but iOS always resolves.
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

  /**
   * True if a secret exists and the current biometric enrollment may read it.
   * This never prompts and never changes the stored secret.
   * Android keeps an empty entry after `clearKeychain`, which still counts,
   * so check the keychain file first. On iOS, a secret with no enrollment
   * state saved beside it is not valid.
   */
  hasValidKeychainString: (name: string) => Promise<boolean>

  /**
   * True if a secret exists on iOS with no enrollment state saved beside it,
   * which means it was saved before the state was. Android has no such method.
   */
  hasUntrackedKeychainString: (name: string) => Promise<boolean>
}

const nativeMethods: NativeMethods = NativeModules.AbcCoreJsUi

/**
 * Should be called at login to ensure biometric login is properly enabled.
 * This saves the login for the biometric enrollment the device has now.
 * A biometric login only does so while its own saved login is still valid.
 * @param account The account that has just logged in.
 */
export async function refreshTouchId(account: EdgeAccount): Promise<void> {
  await runInOrder(async () => {
    const supported = await supportsTouchId()
    const file = await readKeychainFile()
    const status = getKeychainStatus(file, account)

    if (supported && status !== false && !account.isDuressAccount) {
      // Any login except a biometric one renews a login that is not valid:
      if (
        account.keyLogin &&
        typeof status === 'string' &&
        !(await isBiometricKeyValid(status, account))
      ) {
        return
      }

      await saveLoginKey(file, account)
    }
  })
}

/**
 * True if biometric login is turned on for a logged-in account.
 * This waits for the changes already requested, since the file still
 * holds the earlier choice until they finish.
 */
export async function isTouchEnabled(account: EdgeAccount): Promise<boolean> {
  const supported = await supportsTouchId()
  await lastChange.catch(() => {}) // Its own caller handles the error
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, account)

  return supported && typeof status === 'string'
}

/**
 * Turns biometric login on for a logged-in account,
 * and saves the login for the biometric enrollment the device has now.
 */
export async function enableTouchId(account: EdgeAccount): Promise<void> {
  await runInOrder(async () => {
    const supported = await supportsTouchId()
    const file = await readKeychainFile()

    if (!supported || account.isDuressAccount) {
      throw new Error('TouchIdNotSupportedError')
    }

    await saveLoginKey(file, account)
  })
}

export async function disableTouchId(account: EdgeAccount): Promise<void> {
  await runInOrder(async () => {
    const supported = await supportsTouchId()
    const file = await readKeychainFile()
    const status = getKeychainStatus(file, account)

    // Update the file first, so that biometric login is off
    // even if the secret cannot be cleared:
    await saveKeychainStatus(file, account, false)

    if (supported && typeof status === 'string') {
      await nativeMethods.clearKeychain(status).catch((error: unknown) => {
        console.log(error) // Nothing uses the secret now
      })
    }
  })
}

/**
 * Saves the login for the biometric enrollment the device has now,
 * and records it in the keychain file.
 */
async function saveLoginKey(
  file: KeychainInfo[],
  account: EdgeAccount
): Promise<void> {
  const status = getKeychainStatus(file, account)
  const loginKey = await account.getLoginKey()
  const location =
    typeof status === 'string' ? status : account.rootLoginId + '_loginId'
  await nativeMethods.setKeychainString(loginKey, location)
  await saveKeychainStatus(file, account, location)
}

let lastChange: Promise<void> = Promise.resolve()

/**
 * Runs changes to the saved logins one at a time, in the order they were
 * requested. Each one reads the keychain file, waits for a native write that
 * can be slow, and then writes the file back, so they must not overlap.
 */
async function runInOrder(change: () => Promise<void>): Promise<void> {
  lastChange = lastChange.then(change, change)
  await lastChange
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
 * Returns undefined if there is no valid secret, or the user denies the request.
 * Like `isTouchEnabled`, this waits for the changes already requested.
 */
export async function getLoginKey(
  userInfo: EdgeUserInfo,
  promptString: string,
  fallbackString: string
): Promise<string | undefined> {
  const supported = await supportsTouchId()
  await lastChange.catch(() => {}) // Its own caller handles the error
  const file = await readKeychainFile()
  const status = getKeychainStatus(file, userInfo)

  if (!supported || typeof status !== 'string') {
    return
  }

  // Redux can be stale, so a tap cannot rely on the icon having been hidden:
  if (!(await isBiometricKeyValid(status, userInfo))) {
    console.log('The saved biometric login is not valid')
    return
  }

  if (Platform.OS === 'ios') {
    const loginKey = await nativeMethods.getKeychainString(status)
    if (typeof loginKey !== 'string' || loginKey.length <= 10) {
      console.log('No valid loginKey for TouchID')
      return
    }

    console.log('loginKey valid. Launching TouchID modal...')
    const success = await nativeMethods.authenticateTouchID(
      promptString,
      fallbackString
    )
    if (success) return loginKey
    console.log('Failed to authenticate TouchID')
  } else if (Platform.OS === 'android') {
    try {
      return await nativeMethods.getKeychainStringWithFingerprint(
        status,
        promptString
      )
    } catch (error) {
      console.log(error) // showError?
    }
  }
}

/**
 * Lists the keychain entries of the accounts on this device whose biometric
 * login is off under docs/biometric-login-policy.md. This includes any entry
 * that could not be checked.
 */
export async function getInvalidBiometricKeys(
  file: KeychainInfo[],
  localUsers: EdgeUserInfo[]
): Promise<string[]> {
  const keys = await Promise.all(
    localUsers.map(async userInfo => {
      const key = getKeychainStatus(file, userInfo)
      if (typeof key !== 'string') return
      if (!(await isBiometricKeyValid(key, userInfo))) return key
    })
  )
  return keys.filter((key): key is string => key != null)
}

/**
 * Checks a secret against docs/biometric-login-policy.md.
 *
 * On iOS, a secret from before the enrollment state was saved still works
 * for an account without a username, and its next login saves the state.
 *
 * A native failure hides biometric login, since the read it guards would
 * fail or could not be trusted. The list is rebuilt on every load, so a
 * transient failure only hides the button until the next one. An account
 * with no PIN login goes to its password login meanwhile, and a later load
 * does not bring it back to the PIN scene.
 */
async function isBiometricKeyValid(
  key: string,
  user: EdgeAccount | EdgeUserInfo
): Promise<boolean> {
  try {
    if (await nativeMethods.hasValidKeychainString(key)) return true
    return (
      Platform.OS === 'ios' &&
      user.username == null &&
      (await nativeMethods.hasUntrackedKeychainString(key))
    )
  } catch (error: unknown) {
    console.log(error)
    return false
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
