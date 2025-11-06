export interface AuthContext {
  userId: string
  username: string
  roles: string[]
}

let currentAuthContext: AuthContext | null = null

export function setAuthContext(context: AuthContext | null): void {
  currentAuthContext = context
}

export function getAuthContext(): AuthContext | null {
  return currentAuthContext
}

export function clearAuthContext(): void {
  currentAuthContext = null
}
