import { asMaybeOtpError, asMaybePasswordError, OtpError } from 'edge-core-js'
import * as React from 'react'
import { useState } from 'react'
import { View } from 'react-native'
import { cacheStyles } from 'react-native-patina'
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated'
import { sprintf } from 'sprintf-js'

import { completeLogin } from '../../actions/LoginCompleteActions'
import { lstrings } from '../../common/locales/strings'
import { useImports } from '../../hooks/useImports'
import { useDispatch } from '../../types/ReduxTypes'
import { SceneProps } from '../../types/routerTypes'
import { attemptLogin, LoginAttempt } from '../../util/loginAttempt'
import {
  getQuestionMinLength,
  getQuestionText,
  isDateQuestion,
  parseRecoveryDate
} from '../../util/recoveryAnswers'
import { smallLayout } from '../common/smallMotion'
import { SmoothScrollView } from '../common/SmoothScrollView'
import { Tile } from '../common/Tile'
import { WarningCard } from '../common/WarningCard'
import { DateModal, toRecoveryDateString } from '../modals/DateModal'
import { TextInputModal } from '../modals/TextInputModal'
import { Airship, showError } from '../services/AirshipInstance'
import { Theme, useTheme } from '../services/ThemeContext'
import { MainButton } from '../themed/MainButton'
import { ThemedScene } from '../themed/ThemedScene'

export interface RecoveryLoginParams {
  username: string
  recoveryKey: string
  userQuestions: string[]
}

export const RecoveryLoginScene = (props: SceneProps<'recoveryLogin'>) => {
  const { route } = props
  const { recoveryKey, userQuestions: questions, username } = route.params
  const theme = useTheme()
  const styles = getStyles(theme)
  const dispatch = useDispatch()
  const { accountOptions, context, onPerfEvent } = useImports()

  const answerPrompt = lstrings.your_answer_label
  const showCaseSensitivityWarning = questions.some(
    question => !isDateQuestion(question)
  )
  const [answers, setAnswers] = useState<Array<string | null>>([])
  const [hasOpenedAnswer, setHasOpenedAnswer] = useState(false)

  const saveOtpError = (otpAttempt: LoginAttempt, otpError: OtpError) => {
    dispatch({
      type: 'NAVIGATE',
      data: { name: 'otpError', params: { otpAttempt, otpError } }
    })
  }

  const showDatePickerModal = (index: number) => {
    const initialValue = parseRecoveryDate(answers[index] ?? '') ?? new Date()
    Airship.show<Date | undefined>(bridge => (
      <DateModal bridge={bridge} initialValue={initialValue} />
    )).then(date => {
      if (date == null) return
      const answer = toRecoveryDateString(date)
      answers[index] = answer
      setAnswers([...answers])
    })
  }

  const showTextInputModal = async (index: number) => {
    const minLength = getQuestionMinLength(questions[index])

    const validateAnswer = async (answer: string) => {
      return answer.length >= minLength
        ? true
        : sprintf(lstrings.min_length_error, minLength)
    }

    const text = await Airship.show<string | undefined>(bridge => (
      <TextInputModal
        bridge={bridge}
        title={sprintf(lstrings.recovery_answer, index + 1)}
        inputLabel={lstrings.recovery_answer_placeholder}
        returnKeyType="go"
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        onSubmit={validateAnswer}
      />
    ))

    if (text == null) return
    answers[index] = text
    setAnswers([...answers])
  }
  const handleAnswer = (index: number) => async () => {
    if (questions[index] == null) return
    setHasOpenedAnswer(true)
    if (isDateQuestion(questions[index])) {
      showDatePickerModal(index)
    } else {
      showTextInputModal(index)
    }
  }

  const handleSubmit = async () => {
    const okAnswers = answers.filter((a): a is string => a != null)
    const attempt: LoginAttempt = {
      type: 'recovery',
      recoveryKey,
      username,
      answers: okAnswers
    }
    try {
      const account = await attemptLogin(
        context,
        attempt,
        accountOptions,
        onPerfEvent
      )
      await dispatch(completeLogin(account))
    } catch (error: unknown) {
      const otpError = asMaybeOtpError(error)
      if (otpError != null) {
        return saveOtpError(attempt, otpError)
      }

      const passwordError = asMaybePasswordError(error)
      if (passwordError != null) {
        return showError(lstrings.recovery_error)
      }

      showError(error instanceof Error ? error.message : 'Unknown error')
    }
  }
  const renderQuestionAnswer = (index: number) => {
    const question = questions[index]
    return (
      <Animated.View layout={smallLayout}>
        <Tile
          type="static"
          title={sprintf(lstrings.recovery_question, index + 1)}
          body={
            question == null
              ? sprintf(lstrings.recovery_question, index + 1)
              : getQuestionText(question)
          }
        />
        <Tile
          type="touchable"
          title={sprintf(lstrings.recovery_answer, index + 1)}
          body={answers[index] ?? answerPrompt}
          onPress={handleAnswer(index)}
        />
      </Animated.View>
    )
  }
  const renderForm = () => {
    return (
      <View style={styles.formContainer}>
        {renderQuestionAnswer(0)}
        {renderQuestionAnswer(1)}
        {renderWarning()}
      </View>
    )
  }
  const renderWarning = () => {
    return showCaseSensitivityWarning ? (
      <Animated.View layout={smallLayout}>
        <WarningCard title={lstrings.answer_case_sensitive} marginRem={1} />
      </Animated.View>
    ) : null
  }

  const renderSubmitButton = () => {
    return (
      <Animated.View
        // An iPhone's insets arrive just after the scene opens, and move this.
        // That must not play, and only an answer can move it later:
        layout={hasOpenedAnswer ? smallLayout : undefined}
        style={styles.buttonsContainer}
      >
        <MainButton
          label={lstrings.submit}
          marginRem={[1, 0.5]}
          onPress={handleSubmit}
          disabled={
            answers.length < questions.length || answers.some(a => a == null)
          }
          type="primary"
        />
      </Animated.View>
    )
  }

  return (
    <ThemedScene
      paddingRem={0}
      onBack={() =>
        dispatch({
          type: 'NAVIGATE',
          data: { name: 'passwordLogin', params: { username } }
        })
      }
    >
      <LayoutAnimationConfig skipEntering skipExiting>
        <SmoothScrollView contentStyle={styles.content}>
          {renderForm()}
          {renderSubmitButton()}
        </SmoothScrollView>
      </LayoutAnimationConfig>
    </ThemedScene>
  )
}

const getStyles = cacheStyles((theme: Theme) => ({
  content: {
    justifyContent: 'space-between',
    paddingTop: theme.rem(1.5)
  },
  formContainer: {
    width: '100%',
    marginBottom: theme.rem(1)
  },
  buttonsContainer: {
    marginHorizontal: theme.rem(1),
    marginBottom: theme.rem(1)
  }
}))
