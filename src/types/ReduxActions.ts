import { PinErrorInfo, PinErrorState } from '../reducers/PinErrorReducer'
import { SceneState } from '../reducers/SceneReducer'
import { TouchState } from '../reducers/TouchReducer'

export type Action =
  // Actions with no payload:
  | { type: 'RESET_APP' }
  // Actions with known payloads:
  | { type: 'CLEAR_PIN_ERRORS'; data: { now: number } }
  | { type: 'CREATE_CHALLENGE'; data: string }
  | { type: 'NAVIGATE'; data: SceneState }
  | { type: 'PIN_CHANGED'; data: { loginId: string } }
  | { type: 'SET_PIN_ERROR'; data: { loginId: string; info: PinErrorInfo } }
  | { type: 'SET_TOUCH'; data: TouchState }
  | { type: 'SYNC_PIN_LOCKOUTS'; data: PinErrorState }
