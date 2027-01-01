import {
  asMaybeChallengeError,
  asMaybeNetworkError,
  EdgeAccount
} from 'edge-core-js'
import * as React from 'react'
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller'
import { cacheStyles } from 'react-native-patina'
import { sprintf } from 'sprintf-js'

import { maybeRouteComplete } from '../../../actions/LoginInitActions'
import { lstrings } from '../../../common/locales/strings'
import { useHandler } from '../../../hooks/useHandler'
import { useImports } from '../../../hooks/useImports'
import { useKeyboardPadding } from '../../../hooks/useKeyboardPadding'
import { Branding } from '../../../types/Branding'
import { useDispatch, useSelector } from '../../../types/ReduxTypes'
import { SceneProps } from '../../../types/routerTypes'
import { EdgeAnim } from '../../common/EdgeAnim'
import { SceneButtons } from '../../common/SceneButtons'
import { ChallengeModal, retryOnChallenge } from '../../modals/ChallengeModal'
import { Airship } from '../../services/AirshipInstance'
import { Theme, useTheme } from '../../services/ThemeContext'
import { EdgeText } from '../../themed/EdgeText'
import { FilledTextInput } from '../../themed/FilledTextInput'
import { ThemedScene } from '../../themed/ThemedScene'
import { AlertCard } from '../../ui4/AlertCard'

export interface NewAccountUsernameParams {
  password?: string
  pin?: string
  username?: string
}

export interface UpgradeUsernameParams {
  account: EdgeAccount
  password?: string
  username?: string
}

const AVAILABILITY_CHECK_DELAY_MS = 400

type Timeout = ReturnType<typeof setTimeout>

interface Props {
  branding: Branding
  initUsername?: string
  title?: string
  warningMessage?: string
  onBack?: () => void
  onNext: (username: string) => void | Promise<void>
}

export const ChangeUsernameComponent = (props: Props) => {
  const {
    branding,
    initUsername,
    title,
    warningMessage,
    onBack,
    onNext
  } = props
  const { context } = useImports()
  const theme = useTheme()
  const styles = getStyles(theme)
  const keyboardPadding = useKeyboardPadding()
  const dispatch = useDispatch()

  const lastChallengeId =
    useSelector(state => state.createChallengeId) ?? undefined
  // The availability timer needs the challenge as of when it fires:
  const lastChallengeIdRef = React.useRef(lastChallengeId)
  lastChallengeIdRef.current = lastChallengeId
  const [username, setUsername] = React.useState(initUsername ?? '')
  const [timerId, setTimerId] = React.useState<Timeout | undefined>(undefined)
  const [availableText, setAvailableText] = React.useState<string | undefined>(
    undefined
  )
  const [errorText, setErrorText] = React.useState<string | undefined>(
    undefined
  )
  const [isFetchingAvailability, setIsFetchingAvailability] = React.useState(
    false
  )

  /** The captcha was closed or failed, so Next runs the check again. */
  const [isCaptchaUnsolved, setIsCaptchaUnsolved] = React.useState(false)

  const fetchCounter = React.useRef<number>(0)
  /** Goes up with every text, so an answer about an older one is dropped. */
  const textCounter = React.useRef<number>(0)
  /** The `textCounter` of the text the last answer is about, if any. */
  const checkedTextCounter = React.useRef<number>(0)
  const mounted = React.useRef<boolean>(true)

  React.useEffect(() => {
    if (lastChallengeId != null) return

    // Tag this fetch with a "counter ID" and sync with the outer context
    fetchCounter.current++
    const localCounter = fetchCounter.current

    context
      .fetchChallenge()
      .then(async challenge => {
        const { challengeId, challengeUri } = challenge

        // This fetch is stale, so discard the result.
        // Another fetch began before this one had a chance to finish.
        if (localCounter !== fetchCounter.current) return

        if (challengeUri != null) {
          // The user has left, so don't cover the next scene:
          if (!mounted.current) return

          const result = await Airship.show<boolean | undefined>(bridge => (
            <ChallengeModal bridge={bridge} challengeUri={challengeUri} />
          ))
          if (result !== true) return
        }
        dispatch({ type: 'CREATE_CHALLENGE', data: challengeId })
      })
      .catch((error: unknown) => {
        // Automatic background task, so don't show error
        console.warn('Could not fetch a challenge in advance:', String(error))
      })
  }, [context, dispatch, lastChallengeId])

  React.useEffect(
    () => () => {
      mounted.current = false
    },
    []
  )

  // TODO:
  // Special considerations for the call to action (next) button:
  // 1. We want to avoid making the user wait for a fetch to check username
  //    availability if the fetch was already done prior to pressing the button.
  // 2. If the user quickly tapped next right after their last keyboard input,
  //    before waiting for the username availability check, then we want to
  //    check availability before proceeding past the scene

  const isNextDisabled =
    (errorText != null && !isCaptchaUnsolved) ||
    isFetchingAvailability ||
    timerId != null ||
    username.length === 0

  const handleNext = useHandler(async () => {
    if (isNextDisabled) return

    // A newer text has come, but the scene has not rendered it yet:
    if (checkedTextCounter.current !== textCounter.current) return

    if (isCaptchaUnsolved) {
      checkAvailability(username, textCounter.current)
      return
    }
    await onNext(username)
  })

  /** Asks the server about a text, unless a newer one has come since. */
  const checkAvailability = useHandler((text: string, textCount: number) => {
    const isWanted = (): boolean =>
      mounted.current && textCount === textCounter.current
    if (!isWanted()) return

    // Another press on Next waits for this answer, even before a render:
    checkedTextCounter.current = -1

    // The background challenge fetch is stale once a check begins:
    fetchCounter.current++

    function onCheckDone(
      availableText?: string,
      errorText?: string,
      isUnsolved: boolean = false
    ) {
      // The answer is about an older text, or the user has left:
      if (!isWanted()) return

      checkedTextCounter.current = textCount
      setIsFetchingAvailability(false)
      setTimerId(undefined)
      setAvailableText(availableText)
      setErrorText(errorText)
      setIsCaptchaUnsolved(isUnsolved)
    }

    setErrorText(undefined)
    setIsCaptchaUnsolved(false)
    setIsFetchingAvailability(true)
    retryOnChallenge({
      cancelValue: undefined,
      isWanted,
      saveChallenge(challengeId) {
        dispatch({ type: 'CREATE_CHALLENGE', data: challengeId })
      },
      async task(challengeId = lastChallengeIdRef.current) {
        return await context.usernameAvailable(text, { challengeId })
      }
    }).then(
      isAvailable => {
        if (isAvailable == null) {
          return onCheckDone(undefined, lstrings.failed_captcha_error, true)
        }
        if (isAvailable) {
          return onCheckDone(lstrings.username_available)
        }
        onCheckDone(undefined, lstrings.username_exists_error)
      },
      (error: unknown) => {
        if (asMaybeNetworkError(error) != null) {
          onCheckDone(undefined, lstrings.network_error_generic)
          return
        }
        if (asMaybeChallengeError?.(error) != null) {
          onCheckDone(undefined, lstrings.failed_captcha_error, true)
          return
        }
        onCheckDone(undefined, String(error))
      }
    )
  })

  const handleChangeText = useHandler(async (text: string) => {
    if (!mounted.current) return

    // Clear the previous timer,
    if (timerId != null) {
      clearTimeout(timerId)
      setTimerId(undefined)
    }

    // Save the input and clear out previous text input status messages.
    textCounter.current++
    const localTextCounter = textCounter.current
    setUsername(text)
    setAvailableText(undefined)
    setErrorText(undefined)
    setIsCaptchaUnsolved(false)
    setIsFetchingAvailability(false)

    // An empty field shows no message:
    if (text.length === 0) return

    // Validate username format client-side for length and ASCII-ness
    const invalidErrorMessage = getUsernameFormatError(text)
    if (invalidErrorMessage != null) {
      setAvailableText(undefined)
      setErrorText(invalidErrorMessage)
      return
    }

    // Check if username is available after a short delay after the last
    // typed character has been measured:
    const newTimerId = setTimeout(() => {
      checkAvailability(text, localTextCounter)
    }, AVAILABILITY_CHECK_DELAY_MS)
    setTimerId(newTimerId)
  })

  return (
    <ThemedScene onBack={onBack} title={title}>
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.mainScrollView, keyboardPadding]}
        keyboardShouldPersistTaps="handled"
      >
        <EdgeAnim enter={{ type: 'fadeInUp', distance: 50 }}>
          <EdgeText style={styles.description} numberOfLines={2}>
            {sprintf(
              lstrings.username_desc,
              branding.appName || lstrings.app_name_default
            )}
          </EdgeText>
        </EdgeAnim>
        {warningMessage == null ? null : (
          <EdgeAnim enter={{ type: 'fadeInUp', distance: 50 }}>
            <AlertCard
              type="warning"
              title={lstrings.warning}
              body={warningMessage}
              marginRem={[0, 0.5, 1, 0.5]}
            />
          </EdgeAnim>
        )}
        <EdgeAnim enter={{ type: 'fadeInDown', distance: 25 }}>
          <FilledTextInput
            horizontal={0.5}
            vertical={1}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            placeholder={lstrings.username}
            transformInput={text => text.toLowerCase()}
            onChangeText={handleChangeText}
            onSubmitEditing={handleNext}
            returnKeyType="next"
            value={username ?? ''}
            clearIcon={!isFetchingAvailability}
            showSpinner={isFetchingAvailability}
            error={errorText}
            valid={availableText}
          />
        </EdgeAnim>
        <SceneButtons
          primary={{
            label: lstrings.next_label,
            onPress: handleNext,
            disabled: isNextDisabled
          }}
          animDistanceStart={0}
        />
      </KeyboardAwareScrollView>
    </ThemedScene>
  )
}

const isAscii = (text: string): boolean => {
  return /^[\x20-\x7E]*$/.test(text)
}

const getUsernameFormatError = (text: string): null | string => {
  if (text.length < 3) {
    return lstrings.username_3_characters_error
  } else if (!isAscii(text)) {
    return lstrings.username_ascii_error
  } else {
    return null
  }
}

const getStyles = cacheStyles((theme: Theme) => ({
  keyboardAvoidingView: {
    flex: 1
  },
  mainScrollView: {
    flexGrow: 1,
    alignContent: 'flex-start'
  },
  description: {
    fontSize: theme.rem(0.875),
    marginHorizontal: theme.rem(0.5),
    marginBottom: theme.rem(1)
  }
}))

/**
 * The username creation scene for new accounts.
 */
interface NewAccountUsernameProps extends SceneProps<'newAccountUsername'> {
  branding: Branding
}
export const NewAccountUsernameScene = (props: NewAccountUsernameProps) => {
  const { branding, route } = props
  const dispatch = useDispatch()
  const { onLogEvent = () => {} } = useImports()

  const handleBack = useHandler(() => {
    dispatch(
      maybeRouteComplete({
        type: 'NAVIGATE',
        data: { name: 'passwordLogin', params: { username: '' } }
      })
    )
  })

  const handleNext = useHandler((newUsername: string) => {
    onLogEvent(`Signup_Username_Available`)
    dispatch({
      type: 'NAVIGATE',
      data: {
        name: 'newAccountPassword',
        params: { ...route.params, username: newUsername }
      }
    })
  })

  return (
    <ChangeUsernameComponent
      initUsername={route.params.username}
      title={lstrings.choose_title_username}
      branding={branding}
      onBack={handleBack}
      onNext={handleNext}
    />
  )
}

/**
 * The change username scene for (light) accounts.
 */
interface UpgradeUsernameProps extends SceneProps<'upgradeUsername'> {
  branding: Branding
}
export const UpgradeUsernameScene = (props: UpgradeUsernameProps) => {
  const { branding, route } = props
  const dispatch = useDispatch()
  const { onComplete = () => {}, onLogEvent = () => {} } = useImports()

  const handleNext = useHandler(async (newUsername: string) => {
    onLogEvent(`Backup_Username_Available`)
    dispatch({
      type: 'NAVIGATE',
      data: {
        name: 'upgradePassword',
        params: { ...route.params, username: newUsername }
      }
    })
  })

  return (
    <ChangeUsernameComponent
      initUsername=""
      title={lstrings.choose_title_username}
      branding={branding}
      onBack={onComplete}
      onNext={handleNext}
    />
  )
}
