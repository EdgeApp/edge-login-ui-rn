import { asMaybeNetworkError, asMaybeOtpError, EdgeAccount } from 'edge-core-js'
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
import { SafeAreaView } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import { sprintf } from 'sprintf-js'

import { launchPasswordRecovery } from '../../actions/LoginAction'
import { completeLogin } from '../../actions/LoginCompleteActions'
import { FaceIdXml } from '../../assets/xml/FaceId'
import { lstrings } from '../../common/locales/strings'
import { useHandler } from '../../hooks/useHandler'
import { useImports } from '../../hooks/useImports'
import { useLocalUsers } from '../../hooks/useLocalUsers'
import { getLoginKey } from '../../keychain'
import { Branding } from '../../types/Branding'
import { useDispatch, useSelector } from '../../types/ReduxTypes'
import { SceneProps } from '../../types/routerTypes'
import { base58 } from '../../util/base58'
import { attemptLogin, LoginAttempt } from '../../util/loginAttempt'
import { logUnknownLoginError } from '../../util/loginErrorLog'
import {
  makeLoginTracker,
  runBiometricLogin,
  settleLogin
} from '../../util/loginTracker'
import {
  findSeedUser,
  findUser,
  getDisplayUsername,
  getSeedFlavor,
  hasPinOrBiometric,
  isSelectedUser,
  LoginFlavor,
  LoginUserInfo,
  pickPinUser,
  pickRemainingUser,
  pickSelectedFlavor
} from '../../util/loginUsers'
import {
  canSubmitPassword,
  getPasswordError,
  PasswordErrorInfo
} from '../../util/passwordErrors'
import { isLoginRunning, PIN_LENGTH, pressPinKey } from '../../util/pinEntry'
import {
  getPinError,
  getWaitSeconds,
  shouldKeepPinError
} from '../../util/pinErrors'
import { FourDigitDisplay } from '../abSpecific/FourDigitDisplay'
import { LogoImageHeader } from '../abSpecific/LogoImageHeader'
import { PinKeypad } from '../abSpecific/PinKeypad'
import { UserListItem } from '../abSpecific/UserListItem'
import { ButtonsView } from '../buttons/ButtonsView'
import { EdgeButton } from '../buttons/EdgeButton'
import { EdgeAnim } from '../common/EdgeAnim'
import { EdgeTouchableOpacity } from '../common/EdgeTouchableOpacity'
import { EdgeTouchableWithoutFeedback } from '../common/EdgeTouchableWithoutFeedback'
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
import { LoginFlavorToggle } from '../themed/LoginFlavorToggle'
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

export const LoginScene = (props: Props): React.ReactElement => {
  const { branding, route } = props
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

  // The account the route names. `Router` mounts a fresh scene for every
  // navigation, and selection afterwards is managed in local state:
  const [initialUser] = React.useState(() =>
    findSeedUser(localUsers, route.params)
  )

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------

  const [flavor, setFlavor] = React.useState<LoginFlavor>(
    getSeedFlavor(initialUser, route.params)
  )
  const [activeLoginId, setActiveLoginId] = React.useState<string | undefined>(
    initialUser?.loginId ?? route.params.loginId
  )
  const [enteredUsername, setEnteredUsername] = React.useState(
    initialUser?.username ?? route.params.username ?? ''
  )

  const [password, setPassword] = React.useState('')
  const [pin, setPin] = React.useState('')
  const [passwordError, setPasswordError] = React.useState<
    PasswordErrorInfo | undefined
  >(undefined)
  // A lockout belongs to one account and outlives this scene, so PIN errors are
  // stored in redux by loginId:
  const pinErrors = useSelector(state => state.pinErrors)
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
  // Focuses the password field once the password flavor has rendered:
  const shouldFocusPasswordRef = React.useRef(false)
  // Disowns the running login when the user leaves the scene:
  const [loginTracker] = React.useState(makeLoginTracker)
  // Once the user picks a flavor (toggle, user selection, or typing), stop
  // deriving it from the resolved account:
  const hasPickedFlavorRef = React.useRef(false)

  // ---------------------------------------------------------------------
  // Selectors / derived
  // ---------------------------------------------------------------------

  const biometryType = useSelector(state => state.touch.biometryType)

  const activeUser = React.useMemo<LoginUserInfo | undefined>(
    () => findUser(localUsers, activeLoginId, enteredUsername),
    [localUsers, activeLoginId, enteredUsername]
  )

  // A route can name an account by loginId alone, and `localUsers` can load
  // after mount, so an account selected by loginId supplies its own username:
  const activeUsername =
    activeLoginId != null
      ? activeUser?.username ?? enteredUsername
      : enteredUsername

  // `passwordOnly` picks the STARTING flavor and nothing more: every caller
  // (Landing "Sign in", the startup route, the OTP retry, new-account sign-in)
  // is an ordinary entry point, not a re-auth boundary. Gating `pinEnabled` on
  // it would strand guest accounts, which have no username or password to type:
  const pinUser = pickPinUser(localUsers, activeUser, activeUsername)
  const pinEnabled = hasPinOrBiometric(pinUser)

  const pinErrorInfo =
    activeUser != null ? pinErrors[activeUser.loginId] : undefined
  const waitSeconds = getWaitSeconds(pinErrorInfo, now)
  const hasWait = waitSeconds > 0

  // A login captures its credentials when it starts, so switching flavor or
  // account mid-request would finish the login for an account the UI no longer
  // shows. Freeze those controls until the in-flight attempt settles:
  const isLoginInFlight = isLoginRunning(spinner || biometricBusy, pin)

  const isPasswordReady = canSubmitPassword(
    activeUsername,
    password,
    passwordError
  )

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
    dispatch({ type: 'CLEAR_PIN_ERRORS', data: { now: Date.now() } })
    setPasswordError(undefined)
  })

  const selectUser = useHandler((userInfo: LoginUserInfo | undefined) => {
    setActiveLoginId(userInfo?.loginId)
    setEnteredUsername(userInfo?.username ?? '')
    setPassword('')
    setPin('')
    clearErrors()
  })

  const selectRemainingUser = useHandler((remaining: LoginUserInfo[]) => {
    const next = pickRemainingUser(remaining, flavor)
    // The route may still name the account that left, so stop following it:
    hasPickedFlavorRef.current = true
    selectUser(next.user)
    setFlavor(next.flavor)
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

  const handleCloseUsernameList = useHandler(() => {
    setShowUsernameList(false)
  })

  const handleToggleUsernameList = useHandler(() => {
    if (isLoginInFlight) return
    if (!showUsernameList) Keyboard.dismiss()
    setShowUsernameList(!showUsernameList)
  })

  const handleSelectPassword = useHandler(() => {
    if (isLoginInFlight) return
    setShowUsernameList(false)
    hasPickedFlavorRef.current = true
    // Re-tapping the selected pill must not clear what the user has typed:
    if (flavor === 'password') return
    setFlavor('password')
    clearErrors()
  })

  const handleSelectPin = useHandler(() => {
    if (isLoginInFlight) return
    setShowUsernameList(false)
    if (flavor === 'pin') return
    if (!pinEnabled) {
      showToast(lstrings.pin_not_enabled_enter_password)
      return
    }
    Keyboard.dismiss()
    hasPickedFlavorRef.current = true
    selectUser(pinUser)
    setFlavor('pin')
  })

  const handleSelectUser = useHandler((userInfo: LoginUserInfo) => {
    if (isLoginInFlight) return
    hasPickedFlavorRef.current = true
    setShowUsernameList(false)
    selectUser(userInfo)

    const nextFlavor = pickSelectedFlavor(userInfo, flavor)
    setFlavor(nextFlavor)
    if (nextFlavor === 'pin') return
    if (flavor === 'password') {
      passwordInputRef.current?.focus()
      return
    }
    shouldFocusPasswordRef.current = true
    showToast(lstrings.pin_not_enabled_enter_password)
  })

  const handleChangeUsername = useHandler((text: string) => {
    // The keyboard can still be open on this field when a login starts:
    if (isLoginInFlight) return
    hasPickedFlavorRef.current = true
    setShowUsernameList(false)
    setActiveLoginId(undefined)
    setEnteredUsername(text.toLowerCase())
    setPasswordError(undefined)
  })

  // Runs after the forget request settles, so it needs the values of the latest
  // render rather than the ones `handleDelete` started with:
  const handleAccountForgotten = useHandler((userInfo: LoginUserInfo) => {
    setShowUsernameList(false)

    if (!isSelectedUser(userInfo, activeLoginId, activeUsername)) return
    selectRemainingUser(
      localUsers.filter(user => user.loginId !== userInfo.loginId)
    )
  })

  const handleDelete = useHandler((userInfo: LoginUserInfo) => {
    if (isLoginInFlight) return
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
        handleAccountForgotten(userInfo)
      })
      .catch((error: unknown) => {
        showLoginError(error)
      })
  })

  const handlePasswordChange = useHandler((value: string) => {
    // A failure of the running login must not land on a password it never sent:
    if (isLoginInFlight) return
    // Typing a password commits to the password flavor. Without this, saved
    // accounts or biometry state that resolve mid-entry could hide the field:
    hasPickedFlavorRef.current = true
    // Only a new username can fix an error on that field:
    if (passwordError?.field === 'password') setPasswordError(undefined)
    setPassword(value)
  })

  const handleSubmitUsername = useHandler(() => {
    if (passwordInputRef.current != null) passwordInputRef.current.focus()
  })

  const handleSubmitPassword = useHandler(() => {
    // The keyboard's Done key bypasses the disabled submit button:
    if (spinner || !isPasswordReady) return

    const otpAttempt: LoginAttempt = {
      type: 'password',
      username: activeUsername,
      password
    }

    const isAbandoned = loginTracker.start()
    setPasswordError(undefined)
    setSpinner(true)
    retryOnChallenge({
      cancelValue: undefined,
      isAbandoned,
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
        await settleLogin(account, isAbandoned, async () => {
          onLogEvent('Pasword_Login')
          await dispatch(completeLogin(account, isAbandoned))
        })
      }
    })
      .catch((error: unknown) => {
        onPerfEvent({ name: 'passwordLoginEnd', error })
        if (isAbandoned()) return

        const otpError = asMaybeOtpError(error)
        if (otpError != null) {
          dispatch({
            type: 'NAVIGATE',
            data: { name: 'otpError', params: { otpAttempt, otpError } }
          })
          return
        }

        logUnknownLoginError(error)
        setPasswordError(getPasswordError(error))
      })
      .finally(() => {
        setSpinner(false)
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
      dispatch(launchPasswordRecovery(recoveryKey)).catch((error: unknown) => {
        showLoginError(error)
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
      if (account == null) return

      const isAbandoned = loginTracker.start()
      setSpinner(true)
      try {
        await dispatch(completeLogin(account, isAbandoned))
      } finally {
        setSpinner(false)
      }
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
      .catch((error: unknown) => {
        showLoginError(error)
      })
  })

  const handlePinLogin = useHandler(
    async (userInfo: LoginUserInfo, newPin: string): Promise<void> => {
      const { loginId } = userInfo
      const isAbandoned = loginTracker.start()

      let account: EdgeAccount
      try {
        onPerfEvent({ name: 'pinLoginBegin' })
        account = await context.loginWithPIN(loginId, newPin, {
          ...accountOptions,
          useLoginId: true
        })
        onPerfEvent({ name: 'pinLoginEnd' })
      } catch (error: unknown) {
        onPerfEvent({ name: 'pinLoginEnd', error })
        logUnknownLoginError(error)

        const settledAt = Date.now()
        const info = getPinError(error, userInfo, settledAt)
        if (shouldKeepPinError(info, isAbandoned())) {
          dispatch({ type: 'SET_PIN_ERROR', data: { loginId, info } })
        }
        setNow(settledAt)
        setPin('')
        return
      }

      try {
        await settleLogin(account, isAbandoned, async () => {
          onLogEvent('Pin_Login')
          await dispatch(completeLogin(account, isAbandoned))
        })
      } catch (error: unknown) {
        setPin('')
        if (!isAbandoned()) throw error
      }
    }
  )

  const handleBiometricLogin = useHandler(
    async (
      userInfo: LoginUserInfo,
      isAbandoned: () => boolean
    ): Promise<void> => {
      const { loginId } = userInfo
      await runBiometricLogin({
        getLoginKey: async () =>
          await getLoginKey(
            userInfo,
            sprintf(lstrings.biometric_prompt_1s, getDisplayUsername(userInfo)),
            lstrings.login_with_password
          ),
        isAbandoned,
        login: async loginKey =>
          await context.loginWithKey(loginId, loginKey, {
            ...accountOptions,
            useLoginId: true
          }),
        async onLogin(account) {
          onLogEvent('Biometric_Login')
          await dispatch(completeLogin(account, isAbandoned))
        }
      })
    }
  )

  const handleBiometricId = useHandler(() => {
    if (activeUser == null || isLoginInFlight) return
    const isAbandoned = loginTracker.start()
    setBiometricBusy(true)
    handleBiometricLogin(activeUser, isAbandoned)
      .catch((error: unknown) => {
        if (!isAbandoned()) showLoginError(error)
      })
      .finally(() => {
        setBiometricBusy(false)
      })
  })

  const handleKeypadPress = useHandler((value: string) => {
    const newPin = pressPinKey(pin, value, hasWait || isLoginInFlight)
    if (newPin == null) return
    setPin(newPin)
    dispatch({ type: 'CLEAR_PIN_ERRORS', data: { now: Date.now() } })
    if (newPin.length === PIN_LENGTH && activeUser != null) {
      handlePinLogin(activeUser, newPin).catch((error: unknown) => {
        showLoginError(error)
      })
    }
  })

  const handleBack = useHandler(() => {
    loginTracker.abandon()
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

  // Focus the password field after a selection switches to the password flavor.
  // The field only mounts with that flavor, so a handler cannot focus it:
  React.useEffect(() => {
    if (flavor !== 'password' || !shouldFocusPasswordRef.current) return
    shouldFocusPasswordRef.current = false
    passwordInputRef.current?.focus()
  }, [flavor])

  // A login can outlive the scene. Lockouts do too, but older errors do not:
  React.useEffect(() => {
    dispatch({ type: 'CLEAR_PIN_ERRORS', data: { now: Date.now() } })
    return () => loginTracker.abandon()
  }, [dispatch, loginTracker])

  // The selected account can leave the device, or lose its PIN:
  React.useEffect(() => {
    if (flavor !== 'pin' || hasPinOrBiometric(activeUser)) return
    if (activeUser == null) {
      selectRemainingUser(localUsers)
    } else {
      setFlavor('password')
      showToast(lstrings.pin_not_enabled_enter_password)
    }
  }, [activeUser, flavor, localUsers, selectRemainingUser])

  // `localUsers` and the biometry state can resolve after mount, so keep the
  // default flavor in sync with the account until the user picks one:
  React.useEffect(() => {
    if (hasPickedFlavorRef.current) return
    setFlavor(
      getSeedFlavor(findSeedUser(localUsers, route.params), route.params)
    )
  }, [localUsers, route.params])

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
        pointerEvents={isPinFlavor || isLoginInFlight ? 'none' : 'auto'}
      >
        <FilledTextInput
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={false}
          selectTextOnFocus
          clearIcon={!isPinFlavor && !hasSavedUsers}
          error={
            !isPinFlavor && passwordError?.field === 'username'
              ? passwordError.message
              : undefined
          }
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
            accessibilityHint={lstrings.username}
            accessibilityLabel={usernameValue}
            accessibilityRole="button"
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
            accessibilityRole="button"
            accessibilityState={{
              disabled: !hasMultipleUsers,
              expanded: showUsernameList
            }}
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
              error={
                passwordError?.field === 'password'
                  ? passwordError.message
                  : undefined
              }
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
                disabled: !isPasswordReady,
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

    const icon =
      biometryType === 'FaceID' ? (
        <SvgXml
          xml={FaceIdXml}
          color={theme.iconTappable}
          width={theme.rem(3)}
          height={theme.rem(3)}
        />
      ) : biometryType === 'TouchID' ? (
        <FingerprintIcon size={theme.rem(3)} color={theme.iconTappable} />
      ) : null
    if (icon == null) return null

    return (
      <EdgeTouchableOpacity
        onPress={handleBiometricId}
        disabled={biometricBusy}
        testID="biometricLogin"
      >
        {icon}
      </EdgeTouchableOpacity>
    )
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
              spinner={hasWait || pin.length === PIN_LENGTH}
            />
          )}
        </View>
        {!showKeypad ? null : (
          <EdgeAnim enter={{ type: 'fadeInDown', distance: 40 }}>
            <PinKeypad
              disabled={hasWait || isLoginInFlight}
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
        <View style={styles.content} onLayout={handleContentLayout}>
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
            {showUsernameList ? (
              // Catches taps on the controls below the username field, so an
              // outside tap closes the list instead of pressing one of them:
              <EdgeTouchableWithoutFeedback
                accessible={false}
                testID="usernameListBackdrop"
                onPress={handleCloseUsernameList}
              >
                <View style={[styles.backdrop, mDropContainerStyle]} />
              </EdgeTouchableWithoutFeedback>
            ) : null}
            {flavor === 'password' ? renderPasswordBody() : renderPinBody()}
            <EdgeAnim enter={{ type: 'fadeInDown', distance: 80 }}>
              <EdgeButton
                type="tertiary"
                disabled={isLoginInFlight}
                label={lstrings.other_ways_to_sign_in}
                marginRem={[1.5, 0, 0.5, 0]}
                testID="otherWaysToSignIn"
                onPress={handleOtherWaysToSignIn}
              />
            </EdgeAnim>
          </View>
          {Platform.OS === 'android' ? (
            // `ThemedScene` only applies the safe area on iOS:
            <SafeAreaView edges={['bottom']} />
          ) : null}
        </View>
      </KeyboardAwareScrollView>
    </ThemedScene>
  )
}

const showLoginError = (error: unknown): void => {
  if (asMaybeNetworkError(error) != null) {
    showError(lstrings.network_error_generic)
    return
  }
  // `showError` logs its argument, and an OTP error carries login tokens:
  const otpError = asMaybeOtpError(error)
  showError(otpError != null ? otpError.message : error)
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
      paddingHorizontal: theme.rem(0.5)
    },
    // The measured content includes this space, which decides if it scrolls:
    content: {
      paddingTop: theme.rem(2)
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
    backdrop: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      zIndex: 1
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
      zIndex: 2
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
    // Dimmed with opacity, since light themes give `deactivatedText` the same
    // color as the enabled icon:
    iconColorDisabled: {
      color: theme.textInputIconColor,
      opacity: 0.3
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
    }
  }
})
