# Biometric login policy

Biometric login unlocks a saved login key. Anyone who knows the device passcode can enroll their own face or fingerprint, which means a change to the device's biometric enrollment must not carry over access to that key.

## Policy

1. Any biometric enrollment change the operating system reports turns off biometric login for the logins saved on that device.
2. The login screen does not show a biometric action for an account whose biometric login is off.
3. One successful login with a PIN, password, or QR code turns biometric login back on for that account, once the login has been saved. The user does not need to visit settings.
4. Each account recovers separately. A trusted login for one account does not restore another account on the same device.

Turning biometric login off in settings is a separate choice, and a later login does not undo it.

## What counts as an enrollment change

| Change | iOS | Android |
| --- | --- | --- |
| Add a fingerprint | Turns off | Turns off |
| Remove a fingerprint | Turns off | No effect |
| Set up Face ID again | Turns off | n/a |
| Add an alternate appearance | Turns off | n/a |
| Remove all biometrics | Turns off | Turns off |

Each platform decides what it reports, and the two differ on removal. Android keeps the key valid when a fingerprint is removed because no new identity gained access. iOS reports every change without saying what changed, which forces the stricter path.

Face unlock on Android is outside this policy.

## How each platform enforces it

Both platforms expose `hasValidKeychainString`, which reports whether a saved login can still be used. It never prompts and never changes the saved login.

**Android:** the login key is encrypted with a keystore key that the OS permanently invalidates when a biometric is added or the last one is removed. The check tries to initialize a cipher with that key, and a missing key or certificate also counts as invalid, because Whorlwind deletes the saved logins in that case too. It cannot go through Whorlwind, because any Whorlwind read or write on an invalidated key deletes the saved logins of every account on the device and creates a new key. The next trusted login writes that account's login under the new key, and other accounts stay off until their own trusted login.

**iOS:** the login key is a keychain item with no biometric access control, and Face ID or Touch ID is a separate prompt. Saving a login also saves the LocalAuthentication domain state next to it, and the check later compares that value with the current one. This enforcement lives in app logic: the item itself is not bound to the enrollment.

A login saved before this check existed has no saved domain state on iOS. What happens to it after the update depends on the account:

- An account with a username logs in once with a PIN, password, or QR code, and biometric login then returns.
- An account without a username keeps biometric login. Its next login, biometric or not, saves the domain state, and the policy above applies from then on.

`hasUntrackedKeychainString` tells a missing state apart from a changed one, and `isBiometricKeyValid` in `src/keychain.ts` applies this rule. A changed state turns biometric login off for both kinds of account. The OS can also change the domain state across a major iOS update, which costs the user one trusted login.

A saved state stays in place for as long as its login does. If a save finds no current state, or if a login cannot be deleted, the earlier state is kept.

## When a login is saved

A login with a PIN, password, QR code, or account recovery saves the login again for the device's current enrollment. Creating an account and turning biometric login on in settings do the same. A biometric login saves it again only while the check still passes, which includes the first login of an iOS account without a username after the update.

A host app that passes the `fastLogin` prop saves the login itself. It must call `refreshTouchId` as soon as it has the account, since biometric login does not come back until that call finishes.

## When the check runs

The touch state records the invalid logins when the login screen starts, after an account is created, when the app returns from the background while the login screen is showing, and after a refused biometric attempt. `getLoginKey` checks again before every biometric login, which keeps an out of date screen from reaching the secret.

If the native check fails with an error, the login counts as invalid. On Android the read would fail anyway, and on iOS a keychain error (such as a locked device) leaves nothing to compare. The list is rebuilt each time the touch state loads, and a passing error only hides the biometric action until the next load. An account with PIN login turned off goes to its password login meanwhile, and the user can return to it from the account list.
