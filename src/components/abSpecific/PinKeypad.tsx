import * as React from 'react'
import { View } from 'react-native'
import { cacheStyles } from 'react-native-patina'
import MaterialIcon from 'react-native-vector-icons/MaterialIcons'

import { lstrings } from '../../common/locales/strings'
import { EdgeTouchableWithoutFeedback } from '../common/EdgeTouchableWithoutFeedback'
import { Theme, useTheme } from '../services/ThemeContext'
import { PinButton } from '../themed/PinButton'

type Key = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'back'

interface Props {
  disabled?: boolean
  onPress: (key: Key) => void
}

export function PinKeypad(props: Props): JSX.Element {
  const { disabled, onPress } = props
  const theme = useTheme()
  const styles = getStyles(theme)

  return (
    <View collapsable={false} style={styles.keypadContainer} testID="pinKeypad">
      <View style={styles.keypadInner}>
        <View style={styles.keypadRow}>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_one}
              testID="pinKeypad.key.1"
              onPress={() => onPress('1')}
            />
          </View>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_two}
              testID="pinKeypad.key.2"
              onPress={() => onPress('2')}
            />
          </View>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_three}
              testID="pinKeypad.key.3"
              onPress={() => onPress('3')}
            />
          </View>
        </View>
        <View style={styles.keypadRow}>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_four}
              testID="pinKeypad.key.4"
              onPress={() => onPress('4')}
            />
          </View>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_five}
              testID="pinKeypad.key.5"
              onPress={() => onPress('5')}
            />
          </View>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_six}
              testID="pinKeypad.key.6"
              onPress={() => onPress('6')}
            />
          </View>
        </View>
        <View style={styles.keypadRow}>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_seven}
              testID="pinKeypad.key.7"
              onPress={() => onPress('7')}
            />
          </View>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_eight}
              testID="pinKeypad.key.8"
              onPress={() => onPress('8')}
            />
          </View>
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_nine}
              testID="pinKeypad.key.9"
              onPress={() => onPress('9')}
            />
          </View>
        </View>
        <View style={styles.keypadRow}>
          <View style={styles.keypadColumnBlank} />
          <View style={styles.keypadBox}>
            <PinButton
              label={lstrings.keypad_zero}
              testID="pinKeypad.key.0"
              onPress={() => onPress('0')}
            />
          </View>
          <EdgeTouchableWithoutFeedback
            testID="pinKeypad.backspaceKey"
            onPress={() => onPress('back')}
            disabled={disabled}
          >
            <View style={styles.keypadColumnBack}>
              <MaterialIcon name="backspace" style={styles.keypadKeysBack} />
            </View>
          </EdgeTouchableWithoutFeedback>
        </View>
      </View>
    </View>
  )
}

const getStyles = cacheStyles((theme: Theme) => ({
  keypadContainer: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center'
  },
  keypadInner: {
    flex: 1,
    maxWidth: theme.rem(22),
    height: theme.rem(13),
    maxHeight: theme.rem(19)
  },
  keypadRow: {
    flex: 1,
    flexDirection: 'row'
  },
  keypadBox: {
    flex: 1,
    margin: theme.rem(0.125),
    // borderColor: 'red',
    // borderWidth: 0.5,
    justifyContent: 'center',
    alignItems: 'center'
  },
  keypadColumnBack: {
    flex: 1,
    margin: theme.rem(0.125),
    justifyContent: 'center',
    alignItems: 'center'
  },
  keypadColumnBlank: {
    flex: 1,
    margin: theme.rem(0.125)
  },
  keypadKeysBack: {
    textAlign: 'center',
    fontSize: theme.rem(2),
    color: theme.secondaryButtonOutline
  }
}))
