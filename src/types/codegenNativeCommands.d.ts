// React Native ships this file without types before version 0.80:
declare module 'react-native/Libraries/Utilities/codegenNativeCommands' {
  const codegenNativeCommands: <T extends object>(options: {
    supportedCommands: ReadonlyArray<keyof T>
  }) => T
  export default codegenNativeCommands
}
