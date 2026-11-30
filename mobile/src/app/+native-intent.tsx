/**
 * Incoming links. The Google sign-in sheet returns to xcel360://auth?code=... and
 * expo-web-browser picks that up itself, so the router must not try to open an
 * "/auth" screen (there is none). Every other link opens as usual.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  const isAuthReturn = /(^|\/)auth\/?(\?|$)/.test(path.replace(/^[\w+.-]+:\/\/(\/--\/)?/, '').replace(/^[^/?]*\/--\//, '')) && /[?&](code|error)=/.test(path)
  if (isAuthReturn) return initial ? '/' : (null as unknown as string)
  return path
}
