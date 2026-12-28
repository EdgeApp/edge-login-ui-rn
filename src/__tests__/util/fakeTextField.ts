import { jest } from '@jest/globals'

/**
 * What the suites of the text fields and of their motion mock. A suite hands
 * `makeFakeNativeCommands` to `jest.mock` through `jest.requireActual`, since
 * Jest moves its mocks above the imports. So this file imports nothing of
 * React Native, which may still be loading then.
 */

const { ReducedMotionManager } = jest.requireActual<{
  ReducedMotionManager: { setEnabled: (enabled: boolean) => void }
}>('react-native-reanimated/lib/module/ReducedMotion')

/** The system's Reduce Motion, as Reanimated follows it. */
export const setReducedMotion = (enabled: boolean): void => {
  ReducedMotionManager.setEnabled(enabled)
}

/** Each `setTextAndSelection` sent to a native field, without its view. */
export const mockCommand = jest.fn<(...args: any[]) => void>()

/** For React Native's `codegenNativeCommands`. */
export const makeFakeNativeCommands = (): object => ({
  __esModule: true,
  default: () => ({
    setTextAndSelection: (view: unknown, ...args: unknown[]) => {
      mockCommand(...args)
    }
  })
})
