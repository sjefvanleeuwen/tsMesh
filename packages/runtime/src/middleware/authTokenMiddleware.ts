import { RpcMiddleware } from './middleware'
import { getAuthContext, TokenAuth } from '../auth/index'

/**
 * Auth Token Middleware
 * 
 * Automatically attaches the current auth context as a token to outgoing RPC requests.
 * This allows the server-side auth middleware to verify the caller's identity.
 * 
 * Usage:
 * const transport = new MiddlewareTransport(baseTransport, [
 *   new AuthTokenMiddleware(),
 *   new RetryMiddleware(3, 1000, 10000)
 * ])
 */
export class AuthTokenMiddleware implements RpcMiddleware {
  onRequest(request: any): any {
    const authContext = getAuthContext()
    if (authContext) {
      // Generate a token from the current auth context
      const token = TokenAuth.issueToken(
        authContext.userId,
        authContext.username,
        authContext.roles
      )
      
      // Attach token to the request params
      if (!request.params) {
        request.params = {}
      }
      
      // Add the token to params so server-side middleware can extract it
      request.params._authToken = token
    }
    
    return undefined // Pass through unchanged
  }

  onResponse(): any {
    return undefined // Pass through unchanged
  }

  onError(): boolean {
    return false // Don't intercept errors
  }
}
