import { Imports } from '../../types/ReduxTypes'

/** What the scenes get from the app, around a made-up core context. */
export const makeFakeImports = (context: unknown): Imports => ({
  accountOptions: {},
  context: context as Imports['context'],
  experimentConfig: ({} as unknown) as Imports['experimentConfig'],
  onPerfEvent: () => {}
})
