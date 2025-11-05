/**
 * Comment Service Proxy
 * 
 * Type definitions and factory for the Comment RPC service.
 * 
 * Usage:
 * const commentService = createCommentServiceProxy(transport)
 * const comment = await commentService.getById({ id: 1 })
 */

import { createServiceProxyFactory } from '../../../packages/runtime/src/index'

/**
 * Comment entity type
 */
export interface Comment {
  id: number
  content: string
  postId: number
  userId: number
  author?: { id: number; name: string; email: string }
}

/**
 * Comment service contract
 */
export interface ICommentService {
  getById(params: { id: number }): Promise<Comment | { error: string }>
  getByPostId(params: { postId: number }): Promise<Comment[]>
  create(params: { content: string; postId: number; userId: number }): Promise<Comment>
}

/**
 * Factory to create a typed comment service proxy
 */
export const createCommentServiceProxy = createServiceProxyFactory<ICommentService>('comment')
