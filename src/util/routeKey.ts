/**
 * Names navigations, so React can give each one a fresh scene. Every NAVIGATE
 * stores a new route object, even when it repeats the current scene.
 */
export function makeRouteKeys(): (route: object) => string {
  let lastKey = 0
  const routeKeys = new WeakMap<object, string>()

  return route => {
    const oldKey = routeKeys.get(route)
    if (oldKey != null) return oldKey

    const key = String(++lastKey)
    routeKeys.set(route, key)
    return key
  }
}
