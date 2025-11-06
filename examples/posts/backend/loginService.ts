import { startService, setAuthContext, TokenAuth, GatewayServiceClient } from '../../../packages/runtime/src/index'
import { IUserService } from '../proxies/userProxy'

/**
 * Login Service
 * Handles user authentication and token generation
 * 
 * Calls UserService through the gateway to verify credentials
 */

const userServiceClient = new GatewayServiceClient<IUserService>('user')
const userService = userServiceClient.getProxy()

class LoginService {
  private verifyCredentials = async (username: string, password: string) => {
    // This is a private method that calls userService through the gateway
    // We won't expose this method to RPC
    throw new Error('verifyCredentials is private and should not be called directly')
  }

  async login(params: { username: string; password: string }): Promise<{ token: string; userId: string; username: string; roles: string[] }> {
    console.log(`  → LoginService.login() called with username: ${params.username}`)
    
    try {
      // Call userService.verifyCredentials through the gateway (type-safe)
      const user = await userService.verifyCredentials({
        username: params.username,
        password: params.password,
      })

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
  await startService('login', loginService)
}

startLoginService().catch(console.error)
