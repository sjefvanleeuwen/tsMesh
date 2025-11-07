import { startService, applyAuthMiddleware, getAuthContext } from '../../../packages/runtime/src/index'

/**
 * User Service V1 - Base Implementation with Auth
 * 
 * Demonstrates service versioning - this is the v1.0.0 baseline
 * A v2 version (userServiceV2.ts) extends this with searchUsers capability
 * 
 * Usage:
 * ts-node userService.ts  (defaults to v1.0.0)
 * or to run v2 instead:
 * npx tsx userServiceV2.ts
 */
class UserService {
  protected users = new Map<number, { id: number; name: string; email: string; username: string; password: string; roles: string[] }>([
    [1, { id: 1, name: 'Alice', email: 'alice@example.com', username: 'alice', password: 'password123', roles: ['admin'] }],
    [2, { id: 2, name: 'Bob', email: 'bob@example.com', username: 'bob', password: 'password456', roles: ['user'] }],
    [3, { id: 3, name: 'Charlie', email: 'charlie@example.com', username: 'charlie', password: 'password789', roles: ['user'] }]
  ])

  protected stripPassword(user: any) {
    const { password, ...userWithoutPassword } = user
    return userWithoutPassword
  }

  /**
   * Get auth configuration for this service version
   * Override in subclasses to add version-specific auth rules
   */
  getAuthConfig(): Array<{ method: string; roles: string[] }> {
    return [
      {
        method: 'listAll',
        roles: ['admin'],
      },
      {
        method: 'getById',
        roles: ['admin', 'user'],
      },
      {
        method: 'create',
        roles: ['admin'],
      },
      {
        method: 'getMe',
        roles: ['admin', 'user'],
      },
      {
        method: 'verifyCredentials',
        roles: [], // Public method, no auth required (for login service)
      },
    ]
  }

  async getById(params: { id: number }) {
    return this.users.get(params.id) || { error: 'User not found' }
  }

  async listAll() {
    return Array.from(this.users.values()).map(u => this.stripPassword(u))
  }

  async create(params: { name: string; email: string; username: string; password: string; roles?: string[] }) {
    const id = Math.max(...this.users.keys()) + 1
    const user = { id, ...params, roles: params.roles || ['user'] }
    this.users.set(id, user)
    return this.stripPassword(user)
  }

  async getMe() {
    const authContext = getAuthContext()
    if (!authContext || !authContext.userId) {
      throw new Error('Not authenticated')
    }
    const user = this.users.get(Number(authContext.userId))
    if (!user) {
      return { error: 'User not found' }
    }
    return this.stripPassword(user)
  }

  async verifyCredentials(params: { username: string; password: string }) {
    const user = Array.from(this.users.values()).find(u => u.username === params.username)
    if (!user || user.password !== params.password) {
      const err: any = new Error('Invalid credentials')
      err.code = -32099
      throw err
    }
    // Return user data without password for token generation
    return this.stripPassword(user)
  }
}

// Create service instance
const userService = new UserService()

// Apply auth middleware to service
applyAuthMiddleware(userService, userService.getAuthConfig())

// Start the service with v1.0.0 version
startService('user', userService, { version: '1.0.0' }).catch((err) => {
  console.error('Failed to start User Service:', err)
  setTimeout(() => process.exit(1), 500)
})

export { UserService }
