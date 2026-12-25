import {
  asMaybeNetworkError,
  asMaybePasswordError,
  asMaybeUsernameError,
  EdgeUserInfo,
  NetworkError
} from 'edge-core-js'
import { LinearGradient } from 'expo-linear-gradient'
import * as React from 'react'
import { Keyboard, Platform, View } from 'react-native'
import { cacheStyles } from 'react-native-patina'
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated'
import { SafeAreaView } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons'
import { sprintf } from 'sprintf-js'

import { completeLogin } from '../../actions/LoginCompleteActions'
import { loadTouchState } from '../../actions/TouchActions'
import { FaceIdXml } from '../../assets/xml/FaceId'
import { lstrings } from '../../common/locales/strings'
import { useImports } from '../../hooks/useImports'
import {
  choosePinLogin,
  hasQuickLogin,
  LoginUserInfo,
  useLocalUsers
} from '../../hooks/useLocalUsers'
import { getLoginKey } from '../../keychain'
import { Branding } from '../../types/Branding'
import { useDispatch, useSelector } from '../../types/ReduxTypes'
import { SceneProps } from '../../types/routerTypes'
import { FourDigitDisplay } from '../abSpecific/FourDigitDisplay'
import { LogoImageHeader } from '../abSpecific/LogoImageHeader'
import { PinKeypad } from '../abSpecific/PinKeypad'
import { UserListItem } from '../abSpecific/UserListItem'
import {
  EdgeAnim,
  fadeIn,
  fadeInDown20,
  fadeInDown40,
  fadeInUp40,
  fadeOut,
  LAYOUT_ANIMATION
} from '../common/EdgeAnim'
import { EdgeTouchableOpacity } from '../common/EdgeTouchableOpacity'
import { EdgeTouchableWithoutFeedback } from '../common/EdgeTouchableWithoutFeedback'
import { UnscaledText } from '../common/UnscaledText'
import { ButtonsModal } from '../modals/ButtonsModal'
import { Airship, showError, showToast } from '../services/AirshipInstance'
import { Theme, useTheme } from '../services/ThemeContext'
import { ThemedScene } from '../themed/ThemedScene'

export interface PinLoginParams {
  loginId: string
}

interface Props extends SceneProps<'pinLogin'> {
  branding: Branding
}

interface ErrorInfo {
  message: string
  wait: number
}

const fadeOutDown = { type: 'fadeOutDown' } as const

const getDisplayUsername = (userInfo?: LoginUserInfo | EdgeUserInfo) => {
  return (
    userInfo?.username ??
    sprintf(
      lstrings.guest_account_id_1s,
      userInfo?.loginId.slice(userInfo.loginId.length - 3)
    )
  )
}

export function PinLoginScene(props: Props) {
  const { branding, route } = props
  const { loginId } = route.params
  const {
    accountOptions,
    context,
    onLogEvent = () => {},
    onPerfEvent
  } = useImports()
  const dispatch = useDispatch()
  const theme = useTheme()
  const styles = getStyles(theme)

  // ---------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------

  const [pin, setPin] = React.useState('')
  const [showUserList, setShowUserList] = React.useState(false)
  const [biometricBusy, setBiometricBusy] = React.useState(false)
  // Error state:
  const [errorInfo, setErrorInfo] = React.useState<ErrorInfo | undefined>()
  const hasWait = errorInfo != null && errorInfo.wait > 0

  // Pin login state:
  const biometryType = useSelector(state => state.touch.biometryType)
  const isBiometricDisabled = pin.length === 4 || biometricBusy

  // User list:
  const localUsers = useLocalUsers()
  const dropdownItems = React.useMemo(() => localUsers.filter(hasQuickLogin), [
    localUsers
  ])

  // An account without a username only shows a name if there are others.
  // Once shown, the name stays, even if the other accounts leave the list:
  const [showGuestName, setShowGuestName] = React.useState(false)
  if (dropdownItems.length > 1 && !showGuestName) setShowGuestName(true)

  // Active user:
  const { userInfo, nextRoute } = React.useMemo(
    () => choosePinLogin(localUsers, loginId),
    [localUsers, loginId]
  )

  // ---------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------

  React.useEffect(() => {
    if (nextRoute == null) return
    dispatch({ type: 'NAVIGATE', data: nextRoute })

    if (nextRoute.name === 'pinLogin') {
      // The scene stays mounted, so clear the forgotten account's input,
      // but keep four digits, which mark a login that is still running:
      setErrorInfo(undefined)
      setPin(pin => (pin.length === 4 ? pin : ''))
    } else if (userInfo?.username != null) {
      // An account without a username has no password to enter:
      showToast(lstrings.biometric_unavailable_enter_password)
    }
  }, [dispatch, nextRoute, userInfo])

  // Countdown timer:
  React.useEffect(() => {
    if (errorInfo == null || errorInfo.wait <= 0) return

    const id = setTimeout(() => {
      setErrorInfo({ ...errorInfo, wait: errorInfo.wait - 1 })
    }, 1000)

    return () => clearTimeout(id)
  }, [errorInfo])

  // ---------------------------------------------------------------------
  // Handlers
  // ---------------------------------------------------------------------

  const handleBack = () => {
    dispatch({
      type: 'NAVIGATE',
      data: {
        name: 'passwordLogin',
        params: { username: userInfo?.username ?? '' }
      }
    })
  }

  const handleDelete = async (userInfo: LoginUserInfo) => {
    setShowUserList(false)
    Keyboard.dismiss()

    const button = await Airship.show<'cancel' | 'ok' | undefined>(bridge => (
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

    if (button !== 'ok') return
    if (context.forgetAccount != null) {
      await context.forgetAccount(userInfo.loginId)
    } else {
      const { username } = userInfo
      if (username == null) throw new Error('No username')
      // @ts-expect-error This legacy method has been removed:
      await context.deleteLocalAccount(username)
    }
  }

  const handlePinLogin = async (
    userInfo: LoginUserInfo,
    pin: string
  ): Promise<void> => {
    try {
      const { loginId } = userInfo
      onPerfEvent({ name: 'pinLoginBegin' })
      const account = await context.loginWithPIN(loginId, pin, {
        ...accountOptions,
        useLoginId: true
      })
      onPerfEvent({ name: 'pinLoginEnd' })
      await dispatch(completeLogin(account))
    } catch (error: unknown) {
      onPerfEvent({ name: 'pinLoginEnd', error })

      console.log('LOG IN WITH PIN ERROR ', error)

      const passwordError = asMaybePasswordError(error)
      const usernameError = asMaybeUsernameError(error)
      const networkError = asMaybeNetworkError(error)
      setErrorInfo({
        message:
          passwordError != null
            ? lstrings.invalid_pin
            : usernameError != null
            ? lstrings.pin_not_enabled
            : networkError != null
            ? translateNetworkError(networkError, userInfo)
            : error instanceof Error
            ? error.message
            : String(error),
        wait: Math.ceil(passwordError?.wait ?? 0)
      })
      setPin('')
      setBiometricBusy(false)
    }
  }

  const handleBiometricLogin = async (
    userInfo: EdgeUserInfo
  ): Promise<void> => {
    if (biometricBusy) return
    setBiometricBusy(true)

    try {
      const { loginId } = userInfo
      const loginKey = await getLoginKey(
        userInfo,
        `Touch to login user: "${getDisplayUsername(userInfo)}"`,
        lstrings.login_with_password
      )
      if (loginKey == null) {
        // The refusal may mean the enrollment changed, so drop a stale icon:
        await dispatch(loadTouchState())
        return
      }

      const account = await context.loginWithKey(loginId, loginKey, {
        ...accountOptions,
        useLoginId: true
      })
      onLogEvent('Biometric_Login')
      await dispatch(completeLogin(account))
    } finally {
      setBiometricBusy(false)
    }
  }

  const handleBiometricId = () => {
    if (userInfo == null) return
    handleBiometricLogin(userInfo).catch(showError)
  }

  const handlePress = (value: string) => {
    const newPin =
      value === 'back' ? pin.slice(0, -1) : pin.concat(value).slice(0, 4)
    setPin(newPin)
    setErrorInfo(undefined)
    if (newPin.length === 4 && pin.length === 3 && userInfo != null) {
      handlePinLogin(userInfo, newPin)
        .then(() => {
          onLogEvent('Pin_Login')
        })
        .catch(showError)
    }
  }

  const handleSelectUser = (userInfo: LoginUserInfo) => {
    setShowUserList(false)
    dispatch({
      type: 'NAVIGATE',
      data: { name: 'pinLogin', params: { loginId: userInfo.loginId } }
    })
    setErrorInfo(undefined)
    // Four digits mark a login that is still running, so keep those:
    setPin(pin => (pin.length === 4 ? pin : ''))
  }

  const handleShowDrop = () => {
    setShowUserList(true)
  }

  const handleHideDrop = () => {
    setShowUserList(false)
  }

  // ---------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------

  const renderBottomHalf = () => {
    if (showUserList) {
      return (
        <View style={styles.innerView}>
          <Animated.FlatList
            style={styles.listView}
            data={dropdownItems}
            itemLayoutAnimation={LAYOUT_ANIMATION}
            skipEnteringExitingAnimations
            // Android would cut off rows that fade or move past the new end:
            removeClippedSubviews={false}
            renderItem={renderItems}
            keyExtractor={item => item.loginId}
          />
        </View>
      )
    }

    let errorMessage = ''
    if (errorInfo != null) {
      errorMessage = errorInfo.message
      if (errorInfo.wait > 0) {
        errorMessage +=
          ': ' + sprintf(lstrings.account_locked_for, errorInfo.wait)
      }
    }

    const isSingleSavedUser = dropdownItems.length === 1
    let usernameLabel = ''
    if (userInfo?.username != null) {
      // Normal account: show username
      usernameLabel = userInfo.username
    } else if (showGuestName) {
      usernameLabel = getDisplayUsername(userInfo)
    }

    const showBiometric = userInfo?.touchLoginEnabled === true

    return (
      <View style={styles.innerView}>
        {/* The key fades in a name that arrives after the scene opens: */}
        <EdgeAnim
          key={usernameLabel === '' ? 'noName' : 'name'}
          enter={fadeInUp40}
        >
          <EdgeTouchableOpacity
            testID="usernameDropdownButton"
            style={styles.usernameShadow}
            onPress={isSingleSavedUser ? undefined : handleShowDrop}
            activeOpacity={isSingleSavedUser ? 1 : undefined}
          >
            <LinearGradient
              colors={theme.pinUsernameButton}
              start={theme.pinUsernameButtonColorStart}
              end={theme.pinUsernameButtonColorEnd}
              style={[styles.linearGradient, styles.usernameButton]}
            >
              <UnscaledText
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                numberOfLines={1}
                style={styles.usernameText}
              >
                {usernameLabel}
              </UnscaledText>
            </LinearGradient>
          </EdgeTouchableOpacity>
        </EdgeAnim>
        {userInfo == null || !userInfo.pinLoginEnabled ? (
          <View style={styles.spacer} />
        ) : (
          <FourDigitDisplay
            error={errorMessage}
            pin={pin}
            spinner={hasWait || pin.length === 4}
          />
        )}
        {/* Leaving the scene should not fade these over the next one: */}
        <LayoutAnimationConfig skipExiting>
          <EdgeAnim
            enter={fadeInDown20}
            exit={fadeOutDown}
            visible={showBiometric}
          >
            {renderBiometricImage()}
          </EdgeAnim>
          <EdgeAnim
            enter={fadeInDown40}
            exit={fadeOutDown}
            visible={showBiometric}
          >
            <UnscaledText style={styles.biometricImageText}>
              {renderBiometricImageText()}
            </UnscaledText>
          </EdgeAnim>
        </LayoutAnimationConfig>
      </View>
    )
  }

  const renderItems = (item: { item: LoginUserInfo }) => {
    return (
      <EdgeAnim enter={fadeIn} exit={fadeOut}>
        <UserListItem
          userInfo={item.item}
          onClick={handleSelectUser}
          onDelete={handleDelete}
          // TODO: New dropdown visual design for this scene OR
          // New design for combined password/pin scene
          onLayout={() => {}}
        />
      </EdgeAnim>
    )
  }

  const renderBiometricImage = () => {
    if (biometryType === 'FaceID') {
      return (
        <EdgeTouchableOpacity
          onPress={handleBiometricId}
          disabled={isBiometricDisabled}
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
          disabled={isBiometricDisabled}
          testID="biometricLogin"
        >
          <MaterialCommunityIcons
            name="fingerprint"
            size={theme.rem(3)}
            color={theme.iconTappable}
          />
        </EdgeTouchableOpacity>
      )
    }
    return null
  }

  const renderBiometricImageText = () => {
    if (biometryType === 'FaceID') {
      return lstrings.use_faceId
    }
    if (biometryType === 'TouchID' && Platform.OS === 'ios') {
      return lstrings.use_touchId
    }
    if (biometryType === 'TouchID' && Platform.OS !== 'ios') {
      return lstrings.use_fingerprint
    }
    return ''
  }

  return (
    <ThemedScene
      backButtonText={lstrings.exit_pin}
      onBack={handleBack}
      noUnderline
      branding={branding}
    >
      <View style={styles.featureBoxContainer}>
        <EdgeTouchableWithoutFeedback
          accessible={false}
          onPress={handleHideDrop}
        >
          <View style={styles.featureBox}>
            <EdgeAnim
              style={styles.logoSpacing}
              enter={{ type: 'fadeInUp', distance: 60 }}
            >
              <LogoImageHeader branding={branding} />
            </EdgeAnim>
            <View style={styles.featureBoxBody}>{renderBottomHalf()}</View>
          </View>
        </EdgeTouchableWithoutFeedback>
        <View style={styles.spacer_full} />
        {userInfo == null || !userInfo.pinLoginEnabled ? null : (
          <EdgeAnim enter={{ type: 'fadeInDown', distance: 40 }}>
            <PinKeypad
              disabled={hasWait || pin.length === 4}
              onPress={handlePress}
            />
          </EdgeAnim>
        )}
        <SafeAreaView edges={['bottom']} />
      </View>
    </ThemedScene>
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
  if (userInfo.touchLoginEnabled) {
    return sprintf(
      lstrings.network_error_generic_1s,
      lstrings.pin_network_error_biometric
    )
  }
  return error.message
}

const getStyles = cacheStyles((theme: Theme) => ({
  listView: {
    height: theme.rem(16),
    width: theme.rem(10),
    backgroundColor: theme.modal
  },
  featureBoxContainer: {
    flex: 1,
    flexDirection: 'column',
    justifyContent: 'space-around',
    paddingTop: theme.rem(2),
    width: '100%'
  },
  featureBox: {
    width: '100%',
    alignItems: 'center'
  },
  featureBoxBody: {
    height: theme.rem(15),
    width: '100%'
  },
  logoSpacing: {
    marginBottom: theme.rem(1.5)
  },
  innerView: {
    height: '100%',
    width: '100%',
    justifyContent: 'flex-start',
    alignItems: 'center'
  },
  biometricImageText: {
    marginTop: theme.rem(0.5),
    color: theme.iconTappable
  },
  usernameText: {
    fontFamily: theme.pinUsernameButtonFont,
    color: theme.pinUsernameButtonText,
    fontSize: theme.rem(theme.pinUsernameButtonFontSizeRem),
    paddingHorizontal: theme.rem(1),
    paddingVertical: theme.rem(0.5)
  },
  usernameButton: {
    borderColor: theme.pinUsernameButtonOutline,
    borderWidth: theme.pinUsernameButtonOutlineWidth
  },
  usernameShadow: { ...theme.pinUsernameButtonShadow },
  linearGradient: {
    // flex: 1,
    paddingLeft: 0,
    paddingRight: 0,
    borderRadius: theme.rem(theme.pinUsernameButtonBorderRadiusRem)
  },
  spacer: {
    marginTop: theme.rem(2)
  },
  spacer_full: {
    flex: 1,
    zIndex: -100
  }
}))
