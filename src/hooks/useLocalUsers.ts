import * as React from 'react'

import { useSelector } from '../types/ReduxTypes'
import { arrangeUsers, LoginUserInfo, upgradeUser } from '../util/loginUsers'
import { useImports } from './useImports'
import { useWatch } from './useWatch'

export function useLocalUsers(): LoginUserInfo[] {
  const { context } = useImports()
  const localUsers = useWatch(context, 'localUsers')
  const touchState = useSelector(state => state.touch)

  return React.useMemo(
    () => arrangeUsers(localUsers).map(info => upgradeUser(info, touchState)),
    [localUsers, touchState]
  )
}
