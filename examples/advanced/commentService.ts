import { startService } from '../../packages/runtime/src/index'

/**
 * Comment Service - Self-Registering
 * 
 * Simple service implementation with startService() factory handling
 * all the connection, registration, and shutdown logic.
 */

class CommentService {
  private comments = new Map<number, { id: number; text: string; postId: number; userId: number }>([
    [1, { id: 1, text: 'Great post!', postId: 1, userId: 2 }],
    [2, { id: 2, text: 'Thanks for sharing', postId: 1, userId: 3 }]
  ])

  async getById(params: { id: number }) {
    return this.comments.get(params.id) || { error: 'Comment not found' }
  }

  async getByPostId(params: { postId: number }) {
    return Array.from(this.comments.values()).filter(c => c.postId === params.postId)
  }

  async create(params: { text: string; postId: number; userId: number }) {
    const id = Math.max(...this.comments.keys()) + 1
    const comment = { id, ...params }
    this.comments.set(id, comment)
    return comment
  }
}

// Start the service using the factory
const commentService = new CommentService()
startService('comment', commentService).catch((err) => {
  console.error('Failed to start Comment Service:', err)
  setTimeout(() => process.exit(1), 500)
})
