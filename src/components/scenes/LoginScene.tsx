import {
  asMaybeNetworkError,
  asMaybeOtpError,
  asMaybePasswordError,
  asMaybeUsernameError,
  EdgeAccount,
  EdgeUserInfo,
  NetworkError
} from 'edge-core-js'
import * as React from 'react'
import { Keyboard, LayoutChangeEvent, Platform, View } from 'react-native'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import Animated, {
  Easing,
  Extrapolate,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { SvgXml } from 'react-native-svg'
import { sprintf } from 'sprintf-js'

import { launchPasswordRecovery } from '../../actions/LoginAction'
import { completeLogin } from '../../actions/LoginCompleteActions'
import { FaceIdXml } from '../../assets/xml/FaceId'
import { lstrings } from '../../common/locales/strings'
import { useHandler } from '../../hooks/useHandler'
import { useImports } from '../../hooks/useImports'
import { LoginUserInfo, useLocalUsers } from '../../hooks/useLocalUsers'
import { getLoginKey } from '../../keychain'
import { formatNumber } from '../../locales/intl'
import { Branding } from '../../types/Branding'
import { useDispatch, useSelector } from '../../types/ReduxTypes'
import { SceneProps } from '../../types/routerTypes'
import { base58 } from '../../util/base58'
import { attemptLogin, LoginAttempt } from '../../util/loginAttempt'
import { FourDigitDisplay } from '../abSpecific/FourDigitDisplay'
import { LogoImageHeader } from '../abSpecific/LogoImageHeader'
import { PinKeypad } from '../abSpecific/PinKeypad'
import { UserListItem } from '../abSpecific/UserListItem'
import { ButtonsView } from '../buttons/ButtonsView'
import { EdgeAnim } from '../common/EdgeAnim'
import { EdgeTouchableOpacity } from '../common/EdgeTouchableOpacity'
import { UnscaledText } from '../common/UnscaledText'
import {
  ChevronDownIcon,
  ChevronUpIcon,
  FingerprintIcon
} from '../icons/ThemedIcons'
import { ButtonsModal } from '../modals/ButtonsModal'
import { retryOnChallenge } from '../modals/ChallengeModal'
import { GradientFadeOut } from '../modals/GradientFadeout'
import { LoginHelpModal } from '../modals/LoginHelpModal'
import { QrCodeModal } from '../modals/QrCodeModal'
import { TextInputModal } from '../modals/TextInputModal'
import { Airship, showError, showToast } from '../services/AirshipInstance'
import { cacheStyles, Theme, useTheme } from '../services/ThemeContext'
import { FilledTextInput, FilledTextInputRef } from '../themed/FilledTextInput'
import { LoginFlavor, LoginFlavorToggle } from '../themed/LoginFlavorToggle'
import { ThemedScene } from '../themed/ThemedScene'

const MAX_DISPLAYED_LOCAL_USERS = 5

export interface LoginParams {
  loginId?: string
  username?: string
  /**
   * Start in the password flavor even when the selected user has PIN/biometric
   * enabled (used by the `login-password` initial route and the flows that fall
   * back to password entry).
   */
  passwordOnly?: boolean
}

interface Props extends SceneProps<'login'> {
  branding: Branding
}

interface PinErrorInfo {
  message: string
  /** Epoch milliseconds when the lockout ends, or 0 when there is none. */
  lockedUntil: number
}

export const LoginScene = (props: Props): React.ReactElement => {
  const { branding, route } = props
  const {
    loginId: initialLoginId,
    username: initialUsername = '',
    passwordOnly = false
  } = route.params
  const {
    accountOptions,
    context,
    forceLightAccountCreate = false,
    onComplete,
    onLogEvent = () => {},
    onPerfEvent
  } = useImports()

  const dispatch = useDispatch()
  const theme = useTheme()
  const styles = getStyles(theme)

  const localUsers = useLocalUsers()
  const hasMultipleUsers = localUsers.length > 1
  const hasSavedUsers = localUsers.length > 0

  // Resolve the user identified by the route params, used to seed local state:
  const initialUser = React.useMemo<LoginUserInfo | undefined>(
    () => findSeedUser(localUsers, initialLoginId, initialUsername),
    // Only seed on mount; selection afterwards is managed in local state and
    // re-seeded by the route-params effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )

  const initialPinEnabled = hasPinOrBiometric(initialUser)

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------

  const [flavor, setFlavor] = React.useState<LoginFlavor>(
    !passwordOnly && initialPinEnabled ? 'pin' : 'password'
  )
  const [activeLoginId, setActiveLoginId] = React.useState<string | undefined>(
    initialUser?.loginId ?? initialLoginId
  )
  const [activeUsername, setActiveUsername] = React.useState(
    initialUser?.username ?? initialUsername
  )

  const [password, setPassword] = React.useState('')
  const [pin, setPin] = React.useState('')
  const [passwordErrorMessage, setPasswordErrorMessage] = React.useState<
    string | undefined
  >(undefined)
  const [usernameErrorMessage, setUsernameErrorMessage] = React.useState<
    string | undefined
  >(undefined)
  // A lockout belongs to one account and outlives a change of flavor or account,
  // so PIN errors are stored by loginId:
  const [pinErrors, setPinErrors] = React.useState<
    Record<string, PinErrorInfo>
  >({})
  const [now, setNow] = React.useState(Date.now)
  const [spinner, setSpinner] = React.useState(false)
  const [biometricBusy, setBiometricBusy] = React.useState(false)
  const [showUsernameList, setShowUsernameList] = React.useState(false)
  const [inputHeight, setInputHeight] = React.useState(0)
  const [usernameItemHeight, setUsernameItemHeight] = React.useState(0)
  const [isScrollEnabled, setIsScrollEnabled] = React.useState(true)
  const [scrollViewHeight, setScrollViewHeight] = React.useState(0)
  const [contentHeight, setContentHeight] = React.useState(0)

  const passwordInputRef = React.useRef<FilledTextInputRef>(null)
  // Goes up each time the route replaces the account on the scene. A login that
  // started before that must not write its outcome over the new account:
  const seedCountRef = React.useRef(0)
  // Each NAVIGATE stores a fresh params object, so identity detects a repeat
  // navigation even when its values match the ones already seeded (a security
  // alert picking the startup account after the user switched away):
  const lastParams = React.useRef(route.params)
  // Once the user picks a flavor (toggle, user selection, or typing), stop
  // deriving it from the resolved account:
  const hasPickedFlavorRef = React.useRef(false)

  // ---------------------------------------------------------------------
  // Selectors / derived
  // ---------------------------------------------------------------------

  const biometryType = useSelector(state => state.touch.biometryType)

  const activeUser = React.useMemo<LoginUserInfo | undefined>(
    () => findUser(localUsers, activeLoginId, activeUsername),
    [localUsers, activeLoginId, activeUsername]
  )

  // `passwordOnly` picks the STARTING flavor and nothing more: every caller
  // (Landing "Sign in", the startup route, the OTP retry, new-account sign-in)
  // is an ordinary entry point, not a re-auth boundary. Gating `pinEnabled` on
  // it would strand guest accounts, which have no username or password to type.
  const pinEnabled = hasPinOrBiometric(activeUser)

  const pinErrorInfo =
    activeUser != null ? pinErrors[activeUser.loginId] : undefined
  const waitSeconds =
    pinErrorInfo != null
      ? Math.max(0, Math.ceil((pinErrorInfo.lockedUntil - now) / 1000))
      : 0
  const hasWait = waitSeconds > 0

  // A login captures its credentials when it starts, so switching flavor or
  // account mid-request would finish the login for an account the UI no longer
  // shows. Freeze those controls until the in-flight attempt settles:
  const isLoginInFlight = spinner || biometricBusy || pin.length === 4

  const mDropContainerStyle = React.useMemo(() => {
    return { top: inputHeight }
  }, [inputHeight])

  const dropdownButtonPositionStyle = React.useMemo(() => {
    return { top: inputHeight / 2 }
  }, [inputHeight])

  const sAnimationMult = useSharedValue(0)
  const sScrollY = useSharedValue(0)

  // Capture only the count in the worklets below: localUsers entries contain
  // `lastLogin: Date`, and the worklets runtime cannot serialize Date objects
  // (dev-mode "[Worklets] Cannot copy value of type `Date`" render error).
  const localUserCount = localUsers.length

  const dFinalHeight = useDerivedValue(() => {
    return (
      usernameItemHeight * Math.min(localUserCount, MAX_DISPLAYED_LOCAL_USERS)
    )
  }, [usernameItemHeight, localUserCount])

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e: { contentOffset: { y: number } }) => {
      sScrollY.value = e.contentOffset.y
    }
  })

  // Gradually hide the bottom ScrollView gradient as the last item scrolls into
  // view:
  const aGradientOpacity = useAnimatedStyle(() => {
    if (MAX_DISPLAYED_LOCAL_USERS > localUserCount) return { opacity: 0 }

    const minScroll =
      usernameItemHeight * (localUserCount - MAX_DISPLAYED_LOCAL_USERS - 1)
    const maxScroll =
      usernameItemHeight * (localUserCount - MAX_DISPLAYED_LOCAL_USERS)

    return {
      opacity: interpolate(
        sScrollY.value,
        [minScroll, maxScroll],
        [1, 0],
        Extrapolate.CLAMP
      )
    }
  })

  const aDropContainerStyle = useAnimatedStyle(
    () => ({
      height: dFinalHeight.value * sAnimationMult.value,
      opacity: showUsernameList
        ? withTiming(1, { duration: 50, easing: Easing.exp })
        : withTiming(0, { duration: 200, easing: Easing.exp })
    }),
    [showUsernameList]
  )

  // ---------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------

  const clearErrors = useHandler(() => {
    setPinErrors(onlyLockouts)
    setPasswordErrorMessage(undefined)
    setUsernameErrorMessage(undefined)
  })

  const selectUser = useHandler((userInfo: LoginUserInfo | undefined) => {
    setActiveLoginId(userInfo?.loginId)
    setActiveUsername(userInfo?.username ?? '')
    setPassword('')
    setPin('')
    clearErrors()
  })

  const handleScrollViewLayout = useHandler((event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout
    setScrollViewHeight(height)
    setIsScrollEnabled(contentHeight > height)
  })

  const handleContentLayout = useHandler((event: LayoutChangeEvent) => {
    const { height } = event.nativeEvent.layout
    setContentHeight(height)
    setIsScrollEnabled(height > scrollViewHeight)
  })

  const handleUsernameLayout = useHandler((event: LayoutChangeEvent) => {
    setInputHeight(event.nativeEvent.layout.height)
  })

  const handleDropdownItemLayout = useHandler((event: LayoutChangeEvent) => {
    if (event != null && usernameItemHeight === 0) {
      const { height } = event.nativeEvent.layout
      setUsernameItemHeight(height)
    }
  })

  const handleToggleUsernameList = useHandler(() => {
    if (isLoginInFlight) return
    if (!showUsernameList) Keyboard.dismiss()
    setShowUsernameList(!showUsernameList)
  })

  const handleSelectPassword = useHandler(() => {
    // Re-tapping the selected pill must not clear what the user has typed:
    if (isLoginInFlight || flavor === 'password') return
    hasPickedFlavorRef.current = true
    setShowUsernameList(false)
    setFlavor('password')
    clearErrors()
  })

  const handleSelectPin = useHandler(() => {
    if (isLoginInFlight || flavor === 'pin') return
    if (!pinEnabled) {
      showToast(lstrings.pin_not_enabled_enter_password)
      return
    }
    hasPickedFlavorRef.current = true
    setShowUsernameList(false)
    setFlavor('pin')
    setPin('')
    clearErrors()
  })

  const handleSelectUser = useHandler((userInfo: LoginUserInfo) => {
    if (isLoginInFlight) return
    hasPickedFlavorRef.current = true
    setShowUsernameList(false)
    selectUser(userInfo)

    const nextPinEnabled = hasPinOrBiometric(userInfo)
    if (nextPinEnabled && userInfo.username == null) {
      // Guest/light accounts have no username, so password login is impossible:
      // jump straight to the PIN/biometric flavor.
      setFlavor('pin')
    } else if (flavor === 'pin' && !nextPinEnabled) {
      // Auto-toggle back to the password flavor with the selected username:
      setFlavor('password')
      showToast(lstrings.pin_not_enabled_enter_password)
    }
  })

  const handleChangeUsername = useHandler((text: string) => {
    hasPickedFlavorRef.current = true
    setShowUsernameList(false)
    setActiveLoginId(undefined)
    setActiveUsername(text.toLowerCase())
    setPasswordErrorMessage(undefined)
    setUsernameErrorMessage(undefined)
  })

  const handleDelete = useHandler((userInfo: LoginUserInfo) => {
    Keyboard.dismiss()
    Airship.show<'cancel' | 'ok' | undefined>(bridge => (
      <ButtonsModal
        bridge={bridge}
        title={lstrings.forget_account}
        message={sprintf(
          lstrings.forget_username_account,
          getDisplayUsername(userInfo)
        )}
        buttons={{
          ok: { label: lstrings.forget },
          cancel: { label: lstrings.cancel, type: 'secondary' }
        }}
      />
    ))
      .then(async button => {
        if (button !== 'ok') return
        if (context.forgetAccount != null) {
          await context.forgetAccount(userInfo.loginId)
        } else {
          const { username } = userInfo
          if (username == null) throw new Error('No username')
          // @ts-expect-error This legacy method has been removed:
          await context.deleteLocalAccount(username)
        }
        setShowUsernameList(false)

        // If we forgot the active user, move the selection to a remaining
        // account so PIN/biometric login no longer targets the removed loginId:
        // Compare against the resolved user: typing a saved username clears
        // `activeLoginId` but still resolves `activeUser` to that account.
        if (userInfo.loginId === activeUser?.loginId) {
          const nextUser = localUsers.find(
            user => user.loginId !== userInfo.loginId
          )
          // Treat this as a deliberate flavor resolution for the remaining
          // account, so the route-param re-seed effect (which derives flavor
          // from the now-stale `initialLoginId`/`initialUsername`) does not
          // override it and force the password flavor on a PIN-capable account:
          hasPickedFlavorRef.current = true
          selectUser(nextUser)
          const nextPinEnabled = hasPinOrBiometric(nextUser)
          if (nextPinEnabled && nextUser?.username == null) {
            // A remaining guest has no username to type a password for, so
            // match `handleSelectUser` and land on the PIN/biometric flavor:
            setFlavor('pin')
          } else if (flavor === 'pin' && !nextPinEnabled) {
            setFlavor('password')
          }
        }
      })
      .catch((err: unknown) => {
        if (asMaybeNetworkError(err) != null) {
          showError(lstrings.network_error_generic)
          return
        }
        showError(err)
      })
  })

  const handlePasswordChange = useHandler((value: string) => {
    // Typing a password is a deliberate commitment to the password flavor, so
    // stop the route re-seed effect from deriving the flavor (and hiding the
    // password UI) if `localUsers` / biometry state resolves mid-entry:
    hasPickedFlavorRef.current = true
    setPasswordErrorMessage(undefined)
    setPassword(value)
  })

  const handleSubmitUsername = useHandler(() => {
    if (passwordInputRef.current != null) passwordInputRef.current.focus()
  })

  const handleSubmitPassword = useHandler(() => {
    // The keyboard's Done key bypasses the disabled submit button, so repeat its
    // gate here:
    if (spinner || activeUsername === '' || password === '') return

    const otpAttempt: LoginAttempt = {
      type: 'password',
      username: activeUsername,
      password
    }

    const seedCount = seedCountRef.current
    setSpinner(true)
    retryOnChallenge({
      cancelValue: undefined,
      async task(challengeId) {
        Keyboard.dismiss()
        const account = await attemptLogin(
          context,
          otpAttempt,
          {
            ...accountOptions,
            challengeId
          },
          onPerfEvent
        )
        onPerfEvent({ name: 'passwordLoginEnd' })
        onLogEvent('Pasword_Login')
        await dispatch(completeLogin(account))
      }
    })
      .catch(async error => {
        onPerfEvent({ name: 'passwordLoginEnd', error })
        if (seedCount !== seedCountRef.current) return

        const otpError = asMaybeOtpError(error)
        if (otpError != null) {
          dispatch({
            type: 'NAVIGATE',
            data: { name: 'otpError', params: { otpAttempt, otpError } }
          })
          return
        }

        const usernameError = asMaybeUsernameError(error)
        if (usernameError != null) {
          setUsernameErrorMessage(lstrings.invalid_account)
          return
        }

        const passwordError = asMaybePasswordError(error)
        if (passwordError != null) {
          const { wait } = passwordError
          if (wait != null && wait >= 0.1) {
            setPasswordErrorMessage(
              sprintf(
                lstrings.password_wait_1s,
                formatNumber(wait, { maxDecimals: 1 })
              )
            )
          } else {
            setPasswordErrorMessage(lstrings.invalid_credentials)
          }
          return
        }

        if (asMaybeNetworkError(error) != null) {
          setPasswordErrorMessage(lstrings.network_error_generic)
          return
        }

        console.warn('Unknown login error: ', error)
        setPasswordErrorMessage(
          error instanceof Error ? error.message : undefined
        )
      })
      .finally(() => {
        if (seedCount === seedCountRef.current) setSpinner(false)
      })
  })

  const handleCreateAccount = useHandler(() => {
    onLogEvent('Password_Login_Create_Account')
    dispatch({
      type: 'NAVIGATE',
      data: forceLightAccountCreate
        ? { name: 'newAccountPin', params: {} }
        : { name: 'newAccountUsername', params: {} }
    })
  })

  const handleSubmitRecoveryKey = useHandler(
    async (recoveryKey: string): Promise<boolean | string> => {
      recoveryKey = recoveryKey
        .replace('edge://recovery?token=', '')
        .replace('edgesecure://recovery?token=', '')
        .replace('https://deep.edge.app/recovery#', '')
        .replace('https://recovery.edgesecure.co/recovery?token=', '')

      if (base58.parseUnsafe(recoveryKey)?.length !== 32)
        return lstrings.recovery_token_invalid
      dispatch(launchPasswordRecovery(recoveryKey)).catch((err: unknown) => {
        if (asMaybeNetworkError(err) != null) {
          showError(lstrings.network_error_generic)
          return
        }
        showError(err)
      })
      return true
    }
  )

  const handleRecovery = useHandler(
    async (): Promise<void> => {
      onLogEvent('Password_Login_Forgot_Password')
      await Airship.show<string | undefined>(bridge => (
        <TextInputModal
          bridge={bridge}
          onSubmit={handleSubmitRecoveryKey}
          title={lstrings.password_recovery}
          message={lstrings.initiate_password_recovery}
          inputLabel={lstrings.recovery_token}
        />
      ))
    }
  )

  const handleQrModal = useHandler(
    async (): Promise<void> => {
      const account = await Airship.show<EdgeAccount | undefined>(bridge => (
        <QrCodeModal
          bridge={bridge}
          branding={branding}
          accountOptions={accountOptions}
          context={context}
        />
      ))
      if (account != null) await dispatch(completeLogin(account))
    }
  )

  const handleOtherWaysToSignIn = useHandler(() => {
    // Recovery and QR login both complete a login of their own, so starting one
    // while a password/PIN attempt is still settling would race two logins:
    if (isLoginInFlight) return
    Keyboard.dismiss()
    Airship.show<'qr' | 'recovery' | undefined>(bridge => (
      <LoginHelpModal bridge={bridge} />
    ))
      .then(async result => {
        if (result === 'qr') await handleQrModal()
        else if (result === 'recovery') await handleRecovery()
      })
      .catch((err: unknown) => {
        if (asMaybeNetworkError(err) != null) {
          showError(lstrings.network_error_generic)
          return
        }
        showError(err)
      })
  })

  const handlePinLogin = useHandler(
    async (userInfo: LoginUserInfo, newPin: string): Promise<void> => {
      const { loginId } = userInfo
      const seedCount = seedCountRef.current
      try {
        onPerfEvent({ name: 'pinLoginBegin' })
        const account = await context.loginWithPIN(loginId, newPin, {
          ...accountOptions,
          useLoginId: true
        })
        onPerfEvent({ name: 'pinLoginEnd' })
        await dispatch(completeLogin(account))
      } catch (error: unknown) {
        onPerfEvent({ name: 'pinLoginEnd', error })

        const passwordError = asMaybePasswordError(error)
        const usernameError = asMaybeUsernameError(error)
        const networkError = asMaybeNetworkError(error)
        const message =
          passwordError != null
            ? lstrings.invalid_pin
            : usernameError != null
            ? lstrings.pin_not_enabled
            : networkError != null
            ? translateNetworkError(networkError, userInfo)
            : error instanceof Error
            ? error.message
            : String(error)
        const wait = passwordError?.wait ?? 0
        const settledAt = Date.now()
        const isStale = seedCount !== seedCountRef.current
        // A lockout is worth keeping even when its account left the scene:
        if (!isStale || wait > 0) {
          setNow(settledAt)
          setPinErrors(errors => ({
            ...errors,
            [loginId]: {
              message,
              lockedUntil: wait > 0 ? settledAt + wait * 1000 : 0
            }
          }))
        }
        if (isStale) return
        setPin('')
        setBiometricBusy(false)
      }
    }
  )

  const handleBiometricLogin = useHandler(
    async (userInfo: EdgeUserInfo): Promise<void> => {
      if (biometricBusy) return
      const seedCount = seedCountRef.current
      setBiometricBusy(true)

      try {
        const { loginId } = userInfo
        const loginKey = await getLoginKey(
          userInfo,
          `Touch to login user: "${getDisplayUsername(userInfo)}"`,
          lstrings.login_with_password
        )
        if (loginKey == null) return

        const account = await context.loginWithKey(loginId, loginKey, {
          ...accountOptions,
          useLoginId: true
        })
        onLogEvent('Biometric_Login')
        await dispatch(completeLogin(account))
      } finally {
        if (seedCount === seedCountRef.current) setBiometricBusy(false)
      }
    }
  )

  const handleBiometricId = useHandler(() => {
    if (activeUser == null) return
    handleBiometricLogin(activeUser).catch((err: unknown) => {
      if (asMaybeNetworkError(err) != null) {
        showError(lstrings.network_error_generic)
        return
      }
      showError(err)
    })
  })

  const handleKeypadPress = useHandler((value: string) => {
    // `PinKeypad` only forwards `disabled` to its backspace key, so the digits
    // stay pressable during a lockout countdown or an in-flight attempt. Guard
    // here as well, or each re-entry would fire another login at the server:
    if (hasWait || isLoginInFlight) return
    const newPin =
      value === 'back' ? pin.slice(0, -1) : pin.concat(value).slice(0, 4)
    setPin(newPin)
    setPinErrors(onlyLockouts)
    if (newPin.length === 4 && pin.length === 3 && activeUser != null) {
      handlePinLogin(activeUser, newPin)
        .then(() => {
          onLogEvent('Pin_Login')
        })
        .catch(showError)
    }
  })

  const handleBack = useHandler(() => {
    if (onComplete != null) onComplete()
    else {
      dispatch({
        type: 'NAVIGATE',
        data: { name: 'landing', params: {} }
      })
    }
  })

  // ---------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------

  // Animate the username dropdown in/out:
  React.useEffect(() => {
    sAnimationMult.value = withTiming(showUsernameList ? 1 : 0, {
      duration: 250,
      easing: Easing.inOut(Easing.circle)
    })
  }, [sAnimationMult, showUsernameList])

  // Make scene scrollability react to keyboard visibility:
  React.useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      'keyboardDidShow',
      (e: { endCoordinates: { height: number } }) => {
        setIsScrollEnabled(
          contentHeight > scrollViewHeight - e.endCoordinates.height
        )
      }
    )
    const keyboardDidHideListener = Keyboard.addListener(
      'keyboardDidHide',
      () => {
        setIsScrollEnabled(contentHeight > scrollViewHeight)
      }
    )

    return () => {
      keyboardDidShowListener.remove()
      keyboardDidHideListener.remove()
    }
  }, [contentHeight, scrollViewHeight])

  // Re-render each second while a PIN lockout counts down:
  React.useEffect(() => {
    if (!hasWait) return

    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [hasWait, activeUser?.loginId])

  // Re-seed the scene when a new NAVIGATE to `login` arrives, even one whose
  // params repeat the current values
  // (the router reuses this component instance across same-name navigations, so
  // mount-time seeding does not re-run), and keep the default flavor in sync
  // with the resolved account until the user picks one (covers `localUsers` /
  // biometry state resolving after mount):
  React.useEffect(() => {
    const seedUser = findSeedUser(localUsers, initialLoginId, initialUsername)

    if (lastParams.current !== route.params) {
      lastParams.current = route.params
      hasPickedFlavorRef.current = false
      setActiveLoginId(seedUser?.loginId ?? initialLoginId)
      setActiveUsername(seedUser?.username ?? initialUsername)
      setPassword('')
      setPin('')
      clearErrors()
      setSpinner(false)
      setBiometricBusy(false)
      setShowUsernameList(false)
      seedCountRef.current++
    }

    if (!hasPickedFlavorRef.current) {
      const seedPinEnabled = hasPinOrBiometric(seedUser)
      setFlavor(!passwordOnly && seedPinEnabled ? 'pin' : 'password')
    }
  }, [
    clearErrors,
    initialLoginId,
    initialUsername,
    localUsers,
    passwordOnly,
    route.params
  ])

  // For a loginId-only navigation, `activeUsername` starts empty and the user is
  // resolved by `activeLoginId` once `localUsers` loads. Backfill the username so
  // the password flavor (which binds to `activeUsername`) shows it and can log in.
  // The `activeLoginId != null` guard keeps this from clobbering a typed username
  // (typing clears `activeLoginId`):
  React.useEffect(() => {
    if (
      activeLoginId != null &&
      activeUsername === '' &&
      activeUser?.username != null
    ) {
      setActiveUsername(activeUser.username)
    }
  }, [activeUser, activeLoginId, activeUsername])

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  const renderUsername = (): React.ReactElement => {
    // Both flavors share one username control so the "Username" placeholder,
    // sizing and dropdown all behave identically. The PIN flavor is bound to a
    // saved account, so its username is a selection rather than an entry: the
    // field is read-only and a tap anywhere on it opens the account list.
    const isPinFlavor = flavor === 'pin'
    const usernameValue = isPinFlavor
      ? activeUsername !== ''
        ? activeUsername
        : getDisplayUsername(activeUser)
      : activeUsername

    const usernameField = (
      <View
        onLayout={handleUsernameLayout}
        pointerEvents={isPinFlavor ? 'none' : 'auto'}
      >
        <FilledTextInput
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={false}
          selectTextOnFocus
          clearIcon={!isPinFlavor && !hasSavedUsers}
          error={isPinFlavor ? undefined : usernameErrorMessage}
          placeholder={lstrings.username}
          returnKeyType="next"
          testID="usernameFormField"
          value={usernameValue}
          onChangeText={handleChangeUsername}
          onSubmitEditing={handleSubmitUsername}
        />
      </View>
    )

    return (
      <View style={styles.inputWrapper}>
        {isPinFlavor ? (
          <EdgeTouchableOpacity
            accessible
            disabled={!hasMultipleUsers}
            testID="usernameDropdownButton"
            onPress={handleToggleUsernameList}
          >
            {usernameField}
          </EdgeTouchableOpacity>
        ) : (
          usernameField
        )}
        {hasSavedUsers ? (
          // A single saved account has nothing to expand to, so the chevron
          // stays in place (the field keeps its shape) but is inert:
          <EdgeTouchableOpacity
            disabled={!hasMultipleUsers}
            testID="userDropdownIcon"
            style={[styles.dropdownButton, dropdownButtonPositionStyle]}
            onPress={handleToggleUsernameList}
          >
            {showUsernameList ? (
              <ChevronUpIcon size={theme.rem(1.5)} style={styles.iconColor} />
            ) : (
              <ChevronDownIcon
                size={theme.rem(1.5)}
                style={
                  hasMultipleUsers ? styles.iconColor : styles.iconColorDisabled
                }
              />
            )}
          </EdgeTouchableOpacity>
        ) : null}
      </View>
    )
  }

  const renderDropdownList = (): React.ReactElement => {
    return (
      <Animated.View
        style={[styles.dropContainer, mDropContainerStyle, aDropContainerStyle]}
      >
        <Animated.ScrollView
          keyboardShouldPersistTaps="always"
          scrollEventThrottle={1}
          onScroll={scrollHandler}
        >
          {localUsers.map(userInfo => (
            <UserListItem
              key={userInfo.loginId}
              userInfo={userInfo}
              onClick={handleSelectUser}
              onDelete={handleDelete}
              onLayout={handleDropdownItemLayout}
            />
          ))}
        </Animated.ScrollView>

        <Animated.View style={aGradientOpacity}>
          <GradientFadeOut />
        </Animated.View>
      </Animated.View>
    )
  }

  const renderPasswordBody = (): React.ReactElement => {
    return (
      <>
        <EdgeAnim enter={{ type: 'fadeInUp', distance: 20 }}>
          <View style={styles.inputWrapper}>
            <FilledTextInput
              ref={passwordInputRef}
              autoCorrect={false}
              autoFocus={false}
              error={passwordErrorMessage}
              maxLength={100}
              placeholder={lstrings.password}
              returnKeyType="done"
              secureTextEntry
              testID="passwordFormField"
              value={password}
              onChangeText={handlePasswordChange}
              onSubmitEditing={handleSubmitPassword}
            />
          </View>
        </EdgeAnim>
        <View style={styles.buttonsBox}>
          <EdgeAnim enter={{ type: 'fadeInDown', distance: 80 }}>
            <ButtonsView
              primary={{
                label: lstrings.login_button,
                onPress: handleSubmitPassword,
                disabled:
                  activeUsername.length === 0 ||
                  password.length === 0 ||
                  usernameErrorMessage != null ||
                  passwordErrorMessage != null,
                spinner
              }}
              secondary={{
                label: lstrings.landing_create_account_button,
                onPress: handleCreateAccount,
                disabled: spinner
              }}
            />
          </EdgeAnim>
        </View>
      </>
    )
  }

  const renderBiometricImage = (): React.ReactElement | null => {
    if (activeUser == null || !activeUser.touchLoginEnabled) return null

    if (biometryType === 'FaceID') {
      return (
        <EdgeTouchableOpacity
          onPress={handleBiometricId}
          disabled={biometricBusy}
          testID="biometricLogin"
        >
          <SvgXml
            xml={FaceIdXml}
            color={theme.iconTappable}
            width={theme.rem(3)}
            height={theme.rem(3)}
          />
        </EdgeTouchableOpacity>
      )
    }
    if (biometryType === 'TouchID') {
      return (
        <EdgeTouchableOpacity
          onPress={handleBiometricId}
          disabled={biometricBusy}
          testID="biometricLogin"
        >
          <FingerprintIcon size={theme.rem(3)} color={theme.iconTappable} />
        </EdgeTouchableOpacity>
      )
    }
    return null
  }

  const renderBiometricImageText = (): string => {
    if (activeUser == null || !activeUser.touchLoginEnabled) return ''
    if (biometryType === 'FaceID') return lstrings.use_faceId
    if (biometryType === 'TouchID' && Platform.OS === 'ios')
      return lstrings.use_touchId
    if (biometryType === 'TouchID' && Platform.OS !== 'ios')
      return lstrings.use_fingerprint
    return ''
  }

  const renderPinBody = (): React.ReactElement => {
    let errorMessage = ''
    if (pinErrorInfo != null) {
      errorMessage = pinErrorInfo.message
      if (hasWait) {
        errorMessage += ': ' + sprintf(lstrings.account_locked_for, waitSeconds)
      }
    }

    const showKeypad = activeUser != null && activeUser.pinLoginEnabled
    const biometricImage = renderBiometricImage()

    // The PIN dots and the biometric toggle share one slot and are never both
    // visible. The toggle holds the slot until a digit is typed, so a fully
    // empty set of dots is only ever visible when biometric login is
    // unavailable. It stays usable during a PIN error or lockout, whose message
    // replaces the caption below it.
    const showBiometric = biometricImage != null && pin.length === 0

    return (
      <View style={styles.pinBody}>
        <View style={styles.pinPrompt}>
          {showBiometric ? (
            <View style={styles.biometricContainer}>
              <EdgeAnim enter={{ type: 'fadeInDown', distance: 20 }}>
                {biometricImage}
              </EdgeAnim>
              <EdgeAnim
                style={styles.biometricTextContainer}
                enter={{ type: 'fadeInDown', distance: 40 }}
              >
                {errorMessage === '' ? (
                  <UnscaledText style={styles.biometricImageText}>
                    {renderBiometricImageText()}
                  </UnscaledText>
                ) : (
                  <UnscaledText style={styles.pinErrorText} numberOfLines={2}>
                    {errorMessage}
                  </UnscaledText>
                )}
              </EdgeAnim>
            </View>
          ) : !showKeypad ? null : (
            <FourDigitDisplay
              error={errorMessage}
              pin={pin}
              spinner={hasWait || pin.length === 4}
            />
          )}
        </View>
        {!showKeypad ? null : (
          <EdgeAnim enter={{ type: 'fadeInDown', distance: 40 }}>
            <PinKeypad
              disabled={hasWait || pin.length === 4}
              onPress={handleKeypadPress}
            />
          </EdgeAnim>
        )}
      </View>
    )
  }

  return (
    <ThemedScene noUnderline branding={branding} onBack={handleBack}>
      <KeyboardAwareScrollView
        style={styles.container}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={isScrollEnabled}
        onLayout={handleScrollViewLayout}
      >
        <View onLayout={handleContentLayout}>
          <EdgeAnim
            style={styles.logoContainer}
            enter={{ type: 'fadeInUp', distance: 60 }}
          >
            <LogoImageHeader branding={branding} />
          </EdgeAnim>

          <EdgeAnim enter={{ type: 'fadeInUp', distance: 50 }}>
            <LoginFlavorToggle
              flavor={flavor}
              pinEnabled={pinEnabled}
              onSelectPassword={handleSelectPassword}
              onSelectPin={handleSelectPin}
            />
          </EdgeAnim>

          <View style={styles.inputContainer}>
            <EdgeAnim enter={{ type: 'fadeInUp', distance: 40 }}>
              {renderUsername()}
            </EdgeAnim>
            {renderDropdownList()}
            {flavor === 'password' ? renderPasswordBody() : renderPinBody()}
            <EdgeAnim enter={{ type: 'fadeInDown', distance: 80 }}>
              <EdgeTouchableOpacity
                accessible
                disabled={isLoginInFlight}
                testID="otherWaysToSignIn"
                style={styles.otherWaysButton}
                onPress={handleOtherWaysToSignIn}
              >
                <UnscaledText style={styles.otherWaysText}>
                  {lstrings.other_ways_to_sign_in}
                </UnscaledText>
              </EdgeTouchableOpacity>
            </EdgeAnim>
          </View>
        </View>
      </KeyboardAwareScrollView>
    </ThemedScene>
  )
}

/** Drops every PIN error except the lockouts that have not ended yet. */
const onlyLockouts = (
  errors: Record<string, PinErrorInfo>
): Record<string, PinErrorInfo> => {
  const now = Date.now()
  return Object.fromEntries(
    Object.entries(errors).filter(([, info]) => info.lockedUntil > now)
  )
}

/** PIN and biometric are one login flavor, so either one enables the pill. */
const hasPinOrBiometric = (user: LoginUserInfo | undefined): boolean =>
  user != null && (user.pinLoginEnabled || user.touchLoginEnabled)

/** Resolve a saved account by loginId, falling back to an exact username. */
const findUser = (
  localUsers: LoginUserInfo[],
  loginId: string | undefined,
  username: string
): LoginUserInfo | undefined => {
  if (loginId != null) {
    const byId = localUsers.find(user => user.loginId === loginId)
    if (byId != null) return byId
  }
  if (username !== '') {
    return localUsers.find(user => user.username === username)
  }
  return undefined
}

const findSeedUser = (
  localUsers: LoginUserInfo[],
  loginId: string | undefined,
  username: string
): LoginUserInfo | undefined => {
  const user = findUser(localUsers, loginId, username)
  if (user != null) return user

  // A username in the route pins the account even when it is not saved locally
  // (an OTP retry re-enters a typed username), so only an empty one may fall
  // back:
  if (username !== '') return undefined

  // Nothing in the route identifies a user, so fall back to the most recently
  // used account (`arrangeUsers` sorts by last login). Without this a device
  // whose only saved account is unnamed leaves `activeUser` unset, which greys
  // out the PIN/biometric flavor the account actually supports.
  return localUsers[0]
}

const getDisplayUsername = (
  userInfo?: LoginUserInfo | EdgeUserInfo
): string => {
  return (
    userInfo?.username ??
    sprintf(
      lstrings.guest_account_id_1s,
      userInfo?.loginId.slice(userInfo.loginId.length - 3) ?? ''
    )
  )
}

function translateNetworkError(
  error: NetworkError,
  userInfo: LoginUserInfo
): string {
  if (userInfo.username != null) {
    return sprintf(
      lstrings.network_error_generic_1s,
      lstrings.pin_network_error_full_password
    )
  }
  if (userInfo.keyLoginEnabled) {
    return sprintf(
      lstrings.network_error_generic_1s,
      lstrings.pin_network_error_biometric
    )
  }
  return error.message
}

const getStyles = cacheStyles((theme: Theme) => {
  const spaceAroundInputs = theme.rem(1)
  // The flavor toggle already carries a 0.5rem bottom margin, so this is the
  // other half of the 1rem the design allows between the toggle and the
  // username field. `inputContainer` adds nothing on top of it.
  const spaceAboveInputs = theme.rem(0.5)

  return {
    container: {
      flex: 1,
      paddingTop: theme.rem(2),
      paddingHorizontal: theme.rem(0.5)
    },
    // Adds breathing room below the logo so it does not crowd the flavor
    // toggle / first input. The logo asset carries little internal bottom
    // padding, so an explicit gap is needed for a ~1rem visual separation.
    logoContainer: {
      marginBottom: theme.rem(0.5)
    },
    inputContainer: {
      marginHorizontal: theme.rem(0.5)
    },
    buttonsBox: {
      alignItems: 'center',
      marginTop: theme.rem(1)
    },
    inputWrapper: {
      position: 'relative',
      justifyContent: 'flex-start',
      padding: spaceAroundInputs,
      paddingTop: spaceAboveInputs
    },
    dropContainer: {
      backgroundColor: theme.modal,
      borderRadius: theme.rem(0.5),
      borderColor: theme.cardBorderColor,
      borderWidth: theme.thinLineWidth,
      overflow: 'hidden',
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      margin: theme.rem(1),
      marginTop: spaceAboveInputs + theme.rem(0.5),
      zIndex: 1
    },
    // TODO: Integrate dropdown into FilledTextInput
    dropdownButton: {
      justifyContent: 'center',
      alignItems: 'center',
      position: 'absolute',
      top: 0,
      right: 0,
      width: theme.rem(2),
      height: theme.rem(2),
      marginTop: spaceAboveInputs - theme.rem(1),
      marginRight: spaceAroundInputs + theme.rem(0.5)
    },
    iconColor: {
      color: theme.textInputIconColor
    },
    iconColorDisabled: {
      color: theme.deactivatedText
    },
    pinBody: {
      alignItems: 'center',
      marginTop: theme.rem(1)
    },
    // Fixed height so swapping between the biometric toggle and the PIN dots
    // never shifts the keypad below it:
    pinPrompt: {
      alignItems: 'center',
      justifyContent: 'center',
      height: theme.rem(5.5),
      width: '100%'
    },
    // Puts the center of the 3rem biometric icon at 1.75rem and the text below
    // it at 3.25rem, the same as the dots and error row of `FourDigitDisplay`:
    biometricContainer: {
      alignItems: 'center',
      height: '100%',
      paddingTop: theme.rem(0.25),
      width: '100%'
    },
    biometricTextContainer: {
      alignItems: 'center',
      height: theme.rem(2.25),
      justifyContent: 'center',
      width: '100%'
    },
    biometricImageText: {
      color: theme.iconTappable
    },
    pinErrorText: {
      color: theme.dangerText,
      fontSize: theme.rem(0.75),
      textAlign: 'center'
    },
    otherWaysButton: {
      alignItems: 'center',
      marginTop: theme.rem(1.5)
    },
    otherWaysText: {
      color: theme.linkText,
      fontFamily: theme.fontFaceDefault,
      fontSize: theme.rem(1)
    }
  }
})
