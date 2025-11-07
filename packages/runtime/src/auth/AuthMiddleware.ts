import { getAuthContext } from './AuthContext'

export interface MethodAuthRule {
  method: string
  roles?: string[]
  check?: (params: any, context: any) => boolean | Promise<boolean>
}

export type ServiceAuthConfig = MethodAuthRule[]

export function applyAuthMiddleware(service: any, config: ServiceAuthConfig): void {
  for (const rule of config) {
    const original = service[rule.method]
    if (typeof original !== 'function') continue

    service[rule.method] = async function (...args: any[]) {
      // Extract auth token from params if present (_auth or _authToken field)
      const params = args[0] || {}
      
      // Check for _authToken (from AuthTokenMiddleware) or _auth (manual token)
      const token = params._authToken || params._auth
      if (token && typeof token === 'string') {
        const { TokenAuth } = require('./TokenAuth')
        TokenAuth.setAuthFromToken(token)
        // Remove tokens from params so they don't get passed to the actual method
        delete params._authToken
        delete params._auth
      }

      // If roles is defined (even as empty array), perform auth check
      if (rule.roles !== undefined) {
        const context = getAuthContext()

        // If roles array is not empty, user must have one of those roles
        if (rule.roles.length > 0) {
          if (!context) {
            const err: any = new Error('Unauthorized')
            err.code = -32001
            throw err
          }

          if (!rule.roles.some(r => context.roles.includes(r))) {
            const err: any = new Error('Forbidden')
            err.code = -32003
            throw err
          }
        }
        // If roles array is empty, method is public (no auth required)

        if (rule.check) {
          const allowed = await rule.check(args[0], context)
          if (!allowed) {
            const err: any = new Error('Forbidden')
            err.code = -32003
            throw err
          }
        }
      }

      return original.apply(this, args)
    }
  }
}
