import { startService, applyAuthMiddleware } from '../../../packages/runtime/src/index'
import { UserService } from './userService'

/**
 * User Service V2 - Extends V1 with Search Capability
 * 
 * Demonstrates service versioning by adding search capability to v1
 * V2 is backward compatible (all v1 methods still work) with NEW searchUsers method
 * 
 * Usage:
 * npx tsx userServiceV2.ts
 */
class UserServiceV2 extends UserService {
  /**
   * Override auth config to add searchUsers permission
   */
  getAuthConfig(): Array<{ method: string; roles: string[] }> {
    // Get base config from parent
    const baseConfig = super.getAuthConfig()
    // Add v2-specific auth rule
    return [
      ...baseConfig,
      {
        method: 'searchUsers',
        roles: ['admin', 'user'], // NEW in v2 - searchUsers requires auth
      },
    ]
  }

  /**
   * V2 NEW METHOD: Search users by name or email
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

    return results.map(u => this.stripPassword(u))
  }
}

// Create service instance
const userService = new UserServiceV2()

// Apply auth middleware to service using the service's auth config
applyAuthMiddleware(userService, userService.getAuthConfig())

// Start the service with v2.0.0 version
startService('user', userService, { version: '2.0.0' }).catch((err) => {
  console.error('Failed to start User Service V2:', err)
  setTimeout(() => process.exit(1), 500)
})
