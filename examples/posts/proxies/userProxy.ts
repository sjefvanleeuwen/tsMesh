/**
 * User Service Proxy
 * 
 * Type definitions and factory for the User RPC service.
 * 
 * Usage:
 * const userService = createUserServiceProxy(transport)
 * const user = await userService.getById({ id: 1 })
 */

import { createServiceProxyFactory } from '../../../packages/runtime/src/index'

/**
 * User entity type
 */
export interface User {
  id: number
  name: string
  email: string
}

/**
 * User service contract
 */
export interface IUserService {
  getById(params: { id: number }): Promise<User | { error: string }>
  listAll(params: {}): Promise<User[]>
  create(params: { name: string; email: string }): Promise<User>
}

/**
 * Factory to create a typed user service proxy
 */
export const createUserServiceProxy = createServiceProxyFactory<IUserService>('user')
