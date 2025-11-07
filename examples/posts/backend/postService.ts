import { startService } from '../../../packages/runtime/src/index'

/**
 * Post Service - Self-Registering
 * 
 * Simple service implementation with startService() factory handling
 * all the connection, registration, and shutdown logic.
 */

class PostService {
  private posts = new Map<number, { id: number; title: string; content: string; userId: number; createdAt: string }>([
    [1, { id: 1, title: 'First Post', content: 'Hello World', userId: 1, createdAt: new Date().toISOString() }],
    [2, { id: 2, title: 'Second Post', content: 'TypeScript RPC', userId: 2, createdAt: new Date().toISOString() }]
  ])

  async getById(params: { id: number }) {
    return this.posts.get(params.id) || { error: 'Post not found' }
  }

  async getByUserId(params: { userId: number }) {
    return Array.from(this.posts.values()).filter(p => p.userId === params.userId)
  }

  async create(params: { title: string; content: string; userId: number }) {
    const id = Math.max(...this.posts.keys()) + 1
    const post = { id, ...params, createdAt: new Date().toISOString() }
    this.posts.set(id, post)
    return post
  }
}

// Start the service using the factory with explicit version
const postService = new PostService()
startService('post', postService, { version: '1.0.0' }).catch((err: any) => {
  console.error('Failed to start Post Service:', err)
  setTimeout(() => process.exit(1), 500)
})
