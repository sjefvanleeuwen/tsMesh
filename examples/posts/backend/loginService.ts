import { startService, setAuthContext, TokenAuth, GatewayServiceClient } from '../../../packages/runtime/src/index'
import { IUserService } from '../proxies/userProxy'

/**
 * Login Service
 * Handles user authentication and token generation
 * 
 * Calls UserService v1.0.0 through the gateway to verify credentials
 */

// Use explicit version for user service - login service is version-independent
// but calls a specific version of the user service
const userServiceClient = new GatewayServiceClient<IUserService>('user@1.0.0')
const userService = userServiceClient.getProxy()

class LoginService {

  async login(params: { username: string; password: string }): Promise<{ token: string; userId: string; username: string; roles: string[] }> {
    console.log(`  → LoginService.login() called with username: ${params.username}`)
    
    try {
      // Call userService.verifyCredentials through the gateway (type-safe)
      const result = await userService.verifyCredentials({
        username: params.username,
        password: params.password,
      })

      // Check if result is an error
      if ('error' in result) {
        const err: any = new Error(result.error)
        err.code = -32099
        throw err
      }

      const user = result
      const token = TokenAuth.issueToken(String(user.id), user.username, user.roles)
      
      // Set auth context for this user
      setAuthContext({
        userId: String(user.id),
        username: user.username,
        roles: user.roles,
      })

      console.log(`  ✓ User ${user.username} authenticated`)
      
      return {
        token,
        userId: String(user.id),
        username: user.username,
        roles: user.roles,
      }
    } catch (error: any) {
      console.error(`  ✗ Login failed:`, error.message)
      const err: any = new Error(error.message || 'Invalid username or password')
      err.code = -32099
      throw err
    }
  }
}

async function startLoginService() {
  const loginService = new LoginService()
  await startService('login', loginService, { version: '1.0.0' })
}

startLoginService().catch(console.error)
