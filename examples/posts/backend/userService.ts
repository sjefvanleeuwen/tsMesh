import { startService } from '../../../packages/runtime/src/index'

/**
 * User Service - Self-Registering
 * 
 * Simple service implementation with startService() factory handling
 * all the connection, registration, and shutdown logic.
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

// Start the service using the factory
const userService = new UserService()
startService('user', userService).catch((err) => {
  console.error('Failed to start User Service:', err)
  setTimeout(() => process.exit(1), 500)
})
