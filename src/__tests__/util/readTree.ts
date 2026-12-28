import { jest } from '@jest/globals'
import { screen } from '@testing-library/react-native'
import { StyleSheet, TextInput } from 'react-native'

/** An element of the rendered tree. */
export type Instance = typeof screen.root

/**
 * The style of an element on this frame. `getAnimatedStyle` cannot read those
 * of `styled`, which have several parts and undefined values.
 */
export const styleOf = (instance: Instance): Record<string, any> => {
  const { jestAnimatedStyle, jestInlineStyle, style } = instance.props
  return {
    ...(StyleSheet.flatten(jestInlineStyle ?? style) as object),
    ...jestAnimatedStyle?.value
  }
}

/** The closest element around one, or itself, whose style has a key. */
export const around = (instance: Instance, key: string): Instance => {
  let node = instance
  while (typeof node.type !== 'string' || styleOf(node)[key] == null) {
    node = node.parent!
  }
  return node
}

export type NativeMethods = Record<
  'blur' | 'clear' | 'focus' | 'isFocused' | 'setNativeProps' | 'setSelection',
  jest.Mock
>
/** The native field's own methods, which the Jest preset mocks. */
export const native = (): NativeMethods => {
  const instance = (screen.UNSAFE_getByType(TextInput)
    .instance as unknown) as NativeMethods
  // The preset leaves this one out:
  instance.setSelection ??= jest.fn()
  return instance
}
