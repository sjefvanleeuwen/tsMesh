import { startService } from '../../../packages/runtime/src/index'

/**
 * Comment Service - Self-Registering
 * 
 * Simple service implementation with startService() factory handling
 * all the connection, registration, and shutdown logic.
 */

class CommentService {
  private comments = new Map<number, any>([
    [1, { id: 1, content: 'Great post!', postId: 1, userId: 2 }],
    [2, { id: 2, content: 'Thanks for sharing', postId: 1, userId: 3 }]
  ])

  async getById(params: { id: number }) {
    return this.comments.get(params.id) || { error: 'Comment not found' }
  }

  async getByPostId(params: { postId: number }) {
    const results = Array.from(this.comments.values()).filter(c => c.postId === params.postId)
    console.log(`[CommentService] getByPostId(${params.postId}): found ${results.length} comments`, results)
    return results
  }

  async create(params: { content: string; postId: number; userId: number }) {
    const id = Math.max(...this.comments.keys()) + 1
    const comment = { id, ...params }
    this.comments.set(id, comment)
    console.log(`[CommentService] create: created comment ${id}`, comment)
    console.log(`[CommentService] total comments now:`, Array.from(this.comments.values()))
    return comment
  }
}

// Start the service using the factory with explicit version
const commentService = new CommentService()
startService('comment', commentService, { version: '1.0.0' }).catch((err: any) => {
  console.error('Failed to start Comment Service:', err)
  setTimeout(() => process.exit(1), 500)
})
