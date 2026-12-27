// Replaces the native modules that cannot load in Node.
// `npm test` preloads this file before the tests.

import { makeMemoryDisklet } from 'disklet'
import Module from 'node:module'

import { airship, emailLink, nativeMethods, platform } from './fakeNative'

const fakes: { [name: string]: unknown } = {
  // A peer dependency, which the host app installs:
  react: {},
  disklet: { makeReactNativeDisklet: () => makeMemoryDisklet() },
  'react-native': {
    NativeModules: { AbcCoreJsUi: nativeMethods },
    Platform: platform
  },
  'react-native-email-link': emailLink,
  'react-native-localize': {
    getLocales: () => [],
    getNumberFormatSettings: () => ({
      decimalSeparator: '.',
      groupingSeparator: ','
    })
  },
  'react-native-permissions': {},
  'react-native-share': {},
  // These render UI:
  '../components/modals/ButtonsModal': {},
  '../components/modals/RequestPermissionsModal': {},
  '../components/services/AirshipInstance': airship
}

const loader: {
  _load: (name: string, ...rest: unknown[]) => unknown
} = Module as any
const originalLoad = loader._load
loader._load = function (name, ...rest) {
  return fakes[name] ?? originalLoad.call(this, name, ...rest)
}
