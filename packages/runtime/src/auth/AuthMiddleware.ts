import { getAuthContext, setAuthContext } from './AuthContext'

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
      // Extract auth token from params if present (_auth field)
      const params = args[0] || {}
      if (params._auth && typeof params._auth === 'string') {
        const { TokenAuth } = require('./TokenAuth')
        TokenAuth.setAuthFromToken(params._auth)
        // Remove _auth from params so it doesn't get passed to the actual method
        delete params._auth
      }

      const context = getAuthContext()

      if (!context) {
        const err: any = new Error('Unauthorized')
        err.code = -32001
        throw err
      }

      if (rule.roles && !rule.roles.some(r => context.roles.includes(r))) {
        const err: any = new Error('Forbidden')
        err.code = -32003
        throw err
      }

      if (rule.check) {
        const allowed = await rule.check(args[0], context)
        if (!allowed) {
          const err: any = new Error('Forbidden')
          err.code = -32003
          throw err
        }
      }

      return original.apply(this, args)
    }
  }
}
