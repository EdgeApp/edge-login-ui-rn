import { expect, it, jest } from '@jest/globals'
import { render, screen } from '@testing-library/react-native'
import * as React from 'react'
import { TextInput } from 'react-native'

import { useTextInputSync } from '../../hooks/useTextInputSync'
import { typeText } from '../util/typeText'

jest.unmock('react-native/Libraries/Utilities/codegenNativeCommands')

const mockDispatch = jest.fn()
jest.mock('react-native/Libraries/ReactNative/RendererProxy', () => ({
  ...jest.requireActual<object>(
    'react-native/Libraries/ReactNative/RendererProxy'
  ),
  dispatchCommand: (view: unknown, ...args: unknown[]) => {
    mockDispatch(...args)
  }
}))

const Field: React.FC = () => {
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

// `jestSetup.js` mocks this helper for the other suites. Its place in React
// Native is not public, so this one runs the real thing:
it("sends its command through React Native's own helper", () => {
  render(<Field />)
  typeText(screen.getByTestId('input'), '1.234')
  expect(mockDispatch.mock.calls).toEqual([
    ['setTextAndSelection', [1, '1.23', 4, 4]]
  ])
})
