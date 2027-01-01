/* global jest */

// These reach for native code that is missing here:
jest.mock('disklet', () => {
  const disklet = jest.requireActual('disklet')
  return { ...disklet, makeReactNativeDisklet: disklet.makeMemoryDisklet }
})
jest.mock('expo-blur', () => ({ BlurTargetView: 'View', BlurView: 'View' }))
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'View' }))
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: jest.requireActual('react-native').ScrollView
}))
jest.mock('react-native-localize', () => ({
  getLocales: () => [{ languageTag: 'en-US' }],
  getNumberFormatSettings: () => ({
    decimalSeparator: '.',
    groupingSeparator: ','
  })
}))
jest.mock('react-native-permissions', () =>
  require('react-native-permissions/mock')
)
jest.mock('react-native/Libraries/Utilities/codegenNativeCommands', () =>
  jest
    .requireActual('./src/__tests__/util/fakeTextField')
    .makeFakeNativeCommands()
)
jest.mock('react-native-webview', () => ({ WebView: () => null }))

jest.useFakeTimers()
