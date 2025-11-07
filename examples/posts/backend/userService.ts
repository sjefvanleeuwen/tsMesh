import { startService, applyAuthMiddleware, getAuthContext } from '../../../packages/runtime/src/index'

/**
 * User Service V1 - Self-Registering with Auth
 * 
 * Demonstrates service versioning - this is the v1.0.0 baseline
 * A v2 version (userServiceV2.ts) adds searchUsers capability
 * 
 * Usage:
 * ts-node userService.ts  (defaults to v1.0.0)
 * or to run v2 instead:
 * npx tsx userServiceV2.ts
 */

class UserService {
  private users = new Map<number, { id: number; name: string; email: string; username: string; password: string; roles: string[] }>([
    [1, { id: 1, name: 'Alice', email: 'alice@example.com', username: 'alice', password: 'password123', roles: ['admin'] }],
    [2, { id: 2, name: 'Bob', email: 'bob@example.com', username: 'bob', password: 'password456', roles: ['user'] }],
    [3, { id: 3, name: 'Charlie', email: 'charlie@example.com', username: 'charlie', password: 'password789', roles: ['user'] }]
  ])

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
}

// Create service instance
const userService = new UserService()

// Define auth config for the service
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
]

// Apply auth middleware to service
applyAuthMiddleware(userService, authConfig)

// Start the service with v1.0.0 version
startService('user', userService, { version: '1.0.0' }).catch((err) => {
  console.error('Failed to start User Service:', err)
  setTimeout(() => process.exit(1), 500)
})
