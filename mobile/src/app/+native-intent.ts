// AuthSession owns the live PKCE exchange. Keep the original form mounted.
// A cold start has no verifier, so return to the app without passing codes to routes.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (/^darzihunar:\/\/{1,2}callback\/?(?:[?#]|$)/i.test(path)) return initial ? '/' : null;
  return path;
}
