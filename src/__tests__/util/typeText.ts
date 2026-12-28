import { act } from '@testing-library/react-native'

import { Instance } from './readTree'

let eventCount = 0
/** Starts a new field, whose first event has the count 1. */
export const resetEventCount = (): void => {
  eventCount = 0
}

export interface ChangeEvent {
  count: number
  /** `null` for an event without a selection. */
  cursor: number | null
  text: string
}

/** One change event, as `TextInput` hands it on: `onChange`, then the text. */
export const handOver = (input: Instance, event: ChangeEvent): void => {
  const { count, cursor, text } = event
  const { onChange, onChangeText } = input.props
  const selection =
    cursor == null ? {} : { selection: { start: cursor, end: cursor } }
  onChange({ nativeEvent: { eventCount: count, text, ...selection } })
  onChangeText(text)
}

/** Types a text, and renders what comes of it. */
export const typeText = (
  input: Instance,
  text: string,
  cursor: number | null = text.length
): void => {
  eventCount += 1
  act(() => {
    handOver(input, { count: eventCount, cursor, text })
  })
}
