import { startService, applyAuthMiddleware, getAuthContext } from '../../../packages/runtime/src/index'

/**
 * User Service V2 - Self-Registering with Auth + Search
 * 
 * Demonstrates service versioning by adding search capability to v1
 * V2 is backward compatible (all v1 methods still work) with NEW searchUsers method
 * 
 * Usage:
 * USER_VERSION=2.0.0 ts-node userServiceV2.ts
 * or
 * npx tsx --env-file=.env userServiceV2.ts (with USER_VERSION=2.0.0 in .env)
 */

class UserServiceV2 {
  private users = new Map<number, { id: number; name: string; email: string; username: string; password: string; roles: string[] }>([
    [1, { id: 1, name: 'Alice', email: 'alice@example.com', username: 'alice', password: 'password123', roles: ['admin'] }],
    [2, { id: 2, name: 'Bob', email: 'bob@example.com', username: 'bob', password: 'password456', roles: ['user'] }],
    [3, { id: 3, name: 'Charlie', email: 'charlie@example.com', username: 'charlie', password: 'password789', roles: ['user'] }]
  ])

  // ===== V1 METHODS (backward compatible) =====

  async getById(params: { id: number }) {
    return this.users.get(params.id) || { error: 'User not found' }
  }

  async listAll() {
    return Array.from(this.users.values()).map(u => {
      const { password, ...userWithoutPassword } = u
      return userWithoutPassword
    })
  }

  async create(params: { name: string; email: string; username: string; password: string; roles?: string[] }) {
    const id = Math.max(...this.users.keys()) + 1
    const user = { id, ...params, roles: params.roles || ['user'] }
    this.users.set(id, user)
    const { password, ...userWithoutPassword } = user
    return userWithoutPassword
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
    const { password, ...userWithoutPassword } = user
    return userWithoutPassword
  }

  async verifyCredentials(params: { username: string; password: string }) {
    const user = Array.from(this.users.values()).find(u => u.username === params.username)
    if (!user || user.password !== params.password) {
      const err: any = new Error('Invalid credentials')
      err.code = -32099
      throw err
    }
    // Return user data without password for token generation
    const { password, ...userWithoutPassword } = user
    return userWithoutPassword
  }

  // ===== V2 NEW METHODS =====

  /**
   * Search users by name or email
   * NEW in v2.0.0 - allows full-text search across user database
   */
  async searchUsers(params: { query: string }) {
    const query = params.query.toLowerCase()
    const results = Array.from(this.users.values()).filter(u => {
      const matchesName = u.name.toLowerCase().includes(query)
      const matchesEmail = u.email.toLowerCase().includes(query)
      const matchesUsername = u.username.toLowerCase().includes(query)
      return matchesName || matchesEmail || matchesUsername
    })

    return results.map(u => {
      const { password, ...userWithoutPassword } = u
      return userWithoutPassword
    })
  }
}

// Create service instance
const userService = new UserServiceV2()

// Define auth config for the service (includes new searchUsers method)
const authConfig = [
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
  {
    method: 'searchUsers',
    roles: ['admin', 'user'], // NEW in v2 - searchUsers requires auth
  },
]

// Apply auth middleware to service
applyAuthMiddleware(userService, authConfig)

// Start the service with v2.0.0 version
startService('user', userService, { version: '2.0.0' }).catch((err) => {
  console.error('Failed to start User Service V2:', err)
  setTimeout(() => process.exit(1), 500)
})
