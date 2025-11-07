/**
 * User Service Proxy - Versioned
 * 
 * Type definitions and factories for the User RPC service across versions.
 * 
 * Supports multiple versions:
 * - v1.0.0: Basic user operations (getById, listAll, create, getMe, verifyCredentials)
 * - v2.0.0: Adds searchUsers method for full-text search capability
 * 
 * Usage (v1):
 * const userService = createUserServiceProxyV1(transport)
 * const user = await userService.getById({ id: 1 })
 * 
 * Usage (v2):
 * const userService = createUserServiceProxyV2(transport)
 * const results = await userService.searchUsers({ query: 'alice' })
 */

import { createServiceProxyFactory } from '../../../packages/runtime/src/index'

/**
 * User entity type
 */
export interface User {
  id: number
  name: string
  email: string
  username: string
  roles: string[]
}

/**
 * User service contract - V1 (basic operations)
 */
export interface IUserServiceV1 {
  getById(params: { id: number }): Promise<User | { error: string }>
  listAll(params: {}): Promise<User[]>
  create(params: { name: string; email: string; username: string; password: string; roles?: string[] }): Promise<User>
  getMe(params: {}): Promise<User | { error: string }>
  verifyCredentials(params: { username: string; password: string }): Promise<User | { error: string }>
}

/**
 * User service contract - V2 (extends V1 with search)
 */
export interface IUserServiceV2 extends IUserServiceV1 {
  searchUsers(params: { query: string }): Promise<User[]>
}

/**
 * Default interface (for backward compatibility, points to V1)
 */
export type IUserService = IUserServiceV1

/**
 * Factory to create a typed user service proxy - V1
 */
export const createUserServiceProxyV1 = createServiceProxyFactory<IUserServiceV1>('user')

/**
 * Factory to create a typed user service proxy - V2
 */
export const createUserServiceProxyV2 = createServiceProxyFactory<IUserServiceV2>('user')

/**
 * Default factory (for backward compatibility, points to V1)
 */
export const createUserServiceProxy = createUserServiceProxyV1
