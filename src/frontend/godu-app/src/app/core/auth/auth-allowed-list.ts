export function authAllowedList(apiBaseUrl: string): Array<string | { uri: string; allowAnonymous: boolean }> {
  return [
    { uri: `${apiBaseUrl}/api/public/*`, allowAnonymous: true },
    { uri: `${apiBaseUrl}/api/analytics/*`, allowAnonymous: true },
    { uri: `${apiBaseUrl}/api/samples/*`, allowAnonymous: true },
    { uri: `${apiBaseUrl}/api/images/*`, allowAnonymous: true },
    `${apiBaseUrl}/api/me`,
    `${apiBaseUrl}/api/me/*`,
    `${apiBaseUrl}/api/creator/*`,
    `${apiBaseUrl}/api/admin/*`,
  ];
}
