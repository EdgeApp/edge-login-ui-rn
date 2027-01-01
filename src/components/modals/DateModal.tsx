/**
 * IMPORTANT: Changes in this file MUST be synced between edge-react-gui and
 * edge-login-ui-rn!
 */

import DateTimePicker, {
  DateTimePickerEvent
} from '@react-native-community/datetimepicker'
import * as React from 'react'
import { Appearance, Platform, TextStyle } from 'react-native'
import { AirshipBridge, AirshipModal } from 'react-native-airship'

import { lstrings } from '../../common/locales/strings'
import { EdgeTouchableOpacity } from '../common/EdgeTouchableOpacity'
import { UnscaledText } from '../common/UnscaledText'
import { ThemeProps, withTheme } from '../services/ThemeContext'

export interface Props {
  /** Resolves to `undefined` when the user closes the modal without choosing. */
  bridge: AirshipBridge<Date | undefined>
  initialValue: Date
}

interface State {
  darkMode: boolean
  date: Date
}

/**
 * Shows the native iOS date picker inside a modal.
 */
export class DateModalIos extends React.Component<Props & ThemeProps, State> {
  subscription: { remove: () => void } | undefined

  constructor(props: Props & ThemeProps) {
    super(props)
    this.state = {
      darkMode: Appearance.getColorScheme() === 'dark',
      date: props.initialValue
    }
  }

  componentDidMount() {
    this.subscription = Appearance.addChangeListener(({ colorScheme }) => {
      this.setState({ darkMode: colorScheme === 'dark' })
    })
  }

  componentWillUnmount() {
    if (this.subscription != null) this.subscription.remove()
  }

  /**
   * Wrap the data picker component in an Airship modal.
   * This modal doesn't use the normal theme colors,
   * since the native component inside uses its own phone-based colors.
   */
  render() {
    const { bridge, theme } = this.props
    const { darkMode, date } = this.state

    const textStyle: TextStyle = {
      color: darkMode ? theme.dateModalTextDark : theme.dateModalTextLight,
      fontSize: theme.rem(1),
      textAlign: 'right',
      paddingHorizontal: theme.rem(1),
      paddingVertical: theme.rem(0.5)
    }

    return (
      <AirshipModal
        bridge={bridge}
        onCancel={this.handleCancel}
        borderRadius={0}
        backgroundColor={
          darkMode
            ? theme.dateModalBackgroundDark
            : theme.dateModalBackgroundLight
        }
      >
        <EdgeTouchableOpacity onPress={this.handleDone}>
          <UnscaledText style={textStyle}>{lstrings.done}</UnscaledText>
        </EdgeTouchableOpacity>
        <DateTimePicker
          display="spinner"
          mode="date"
          onChange={this.handleChange}
          value={date}
        />
      </AirshipModal>
    )
  }

  handleCancel = () => {
    this.props.bridge.resolve(undefined)
  }

  handleChange = (_event: unknown, date?: Date) => {
    if (date == null) return
    this.setState({ date })
  }

  handleDone = () => {
    this.props.bridge.resolve(this.state.date)
  }
}

/**
 * Displays the native Android date picker modal,
 * using the Airship system to manage its lifetime.
 */
export function DateModalAndroid(props: Props) {
  const { bridge, initialValue } = props

  return (
    <DateTimePicker
      mode="date"
      onChange={(event: DateTimePickerEvent, date?: Date) => {
        // A dismissed picker still sends the date it opened with:
        bridge.resolve(event.type === 'set' ? date : undefined)
        bridge.remove()
      }}
      value={initialValue}
    />
  )
}

export const DateModal =
  Platform.OS === 'android' ? DateModalAndroid : withTheme(DateModalIos)

/**
 * Turns a date from the dialog into a recovery answer like `1990-7-4`, in the
 * phone's own time zone. The month and day have no zeros in front. This form
 * must not change, since a login has to give the text that setup saved.
 * `parseRecoveryDate` is the inverse.
 */
export function toRecoveryDateString(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`
}
