import { describe, expect, it } from '@jest/globals'
import { ReduceMotion } from 'react-native-reanimated'

import { getTextInputTiming } from '../../components/themed/textInputMotion'

describe('getTextInputTiming', () => {
  it("plays whatever the system's Reduce Motion says", () => {
    expect(getTextInputTiming()).toEqual({
      duration: 300,
      reduceMotion: ReduceMotion.Never
    })
  })
})
