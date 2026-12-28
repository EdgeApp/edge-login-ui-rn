import { expect, it, jest } from '@jest/globals'
import { act, render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { TextInput } from 'react-native'

import { useTextInputSync } from '../../hooks/useTextInputSync'

const mockDispatch = jest.fn()
jest.mock('react-native/Libraries/ReactNative/RendererProxy', () => ({
  ...jest.requireActual<object>(
    'react-native/Libraries/ReactNative/RendererProxy'
  ),
  dispatchCommand: (view: unknown, ...args: unknown[]) => {
    mockDispatch(...args)
  }
}))

const Field = (): JSX.Element => {
  const inputRef = React.useRef<TextInput>(null)
  const { reportText, textProps } = useTextInputSync(inputRef, '1.23')
  return (
    <TextInput
      ref={inputRef}
      testID="input"
      {...textProps}
      onChangeText={raw => reportText(raw, '1.23')}
    />
  )
}

// The suites that check the command mock this helper. Its place in React
// Native is not public, so this one runs the real thing:
it("sends its command through React Native's own helper", () => {
  render(<Field />)
  const { onChange, onChangeText } = screen.getByTestId('input').props
  const selection = { start: 5, end: 5 }
  act(() => {
    onChange({ nativeEvent: { eventCount: 1, selection, text: '1.234' } })
    onChangeText('1.234')
  })
  expect(mockDispatch.mock.calls).toEqual([
    ['setTextAndSelection', [1, '1.23', 4, 4]]
  ])
})
