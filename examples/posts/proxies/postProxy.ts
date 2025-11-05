/**
 * Post Service Proxy
 * 
 * Type definitions and factory for the Post RPC service.
 * 
 * Usage:
 * const postService = createPostServiceProxy(transport)
 * const post = await postService.getById({ id: 1 })
 */

import { createServiceProxyFactory } from '../../../packages/runtime/src/index'

/**
 * Post entity type
 */
export interface Post {
  id: number
  title: string
  content: string
  userId: number
  createdAt: string
  author?: { id: number; name: string; email: string }
}

/**
 * Post service contract
 */
export interface IPostService {
  getById(params: { id: number }): Promise<Post | { error: string }>
  getByUserId(params: { userId: number }): Promise<Post[]>
  create(params: { title: string; content: string; userId: number }): Promise<Post>
}

/**
 * Factory to create a typed post service proxy
 */
export const createPostServiceProxy = createServiceProxyFactory<IPostService>('post')
