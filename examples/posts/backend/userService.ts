import { startService, applyAuthMiddleware } from '../../../packages/runtime/src/index'

/**
 * User Service - Self-Registering with Auth
 * 
 * Demonstrates configuration-based authorization
 */

class UserService {
  private users = new Map<number, { id: number; name: string; email: string }>([
    [1, { id: 1, name: 'Alice', email: 'alice@example.com' }],
    [2, { id: 2, name: 'Bob', email: 'bob@example.com' }],
    [3, { id: 3, name: 'Charlie', email: 'charlie@example.com' }]
  ])

  async getById(params: { id: number }) {
    return this.users.get(params.id) || { error: 'User not found' }
  }

  async listAll() {
    return Array.from(this.users.values())
  }

  async create(params: { name: string; email: string }) {
    const id = Math.max(...this.users.keys()) + 1
    const user = { id, ...params }
    this.users.set(id, user)
    return user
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
]

// Apply auth middleware to service
applyAuthMiddleware(userService, authConfig)

// Start the service using the factory
startService('user', userService).catch((err) => {
  console.error('Failed to start User Service:', err)
  setTimeout(() => process.exit(1), 500)
})
