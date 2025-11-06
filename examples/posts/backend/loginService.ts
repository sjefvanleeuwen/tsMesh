import { startService, setAuthContext, TokenAuth } from '../../../packages/runtime/src/index'

/**
 * Login Service
 * Handles user authentication and token generation
 */
class LoginService {
  private users = [
    { id: '1', username: 'alice', password: 'password123', roles: ['admin'] },
    { id: '2', username: 'bob', password: 'password456', roles: ['user'] },
  ]

  async login(params: { username: string; password: string }): Promise<{ token: string; userId: string; username: string; roles: string[] }> {
    console.log(`  → LoginService.login() called with username: ${params.username}`)
    
    const user = this.users.find(u => u.username === params.username && u.password === params.password)
    if (!user) {
      const err: any = new Error('Invalid username or password')
      err.code = -32099
      throw err
    }

    const token = TokenAuth.issueToken(user.id, user.username, user.roles)
    
    // Set auth context for this user
    setAuthContext({
      userId: user.id,
      username: user.username,
      roles: user.roles,
    })

    console.log(`  ✓ User ${user.username} authenticated`)
    
    return {
      token,
      userId: user.id,
      username: user.username,
      roles: user.roles,
    }
  }
}

async function startLoginService() {
  const loginService = new LoginService()
  await startService('login', loginService)
}

startLoginService().catch(console.error)
