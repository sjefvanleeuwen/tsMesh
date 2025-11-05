/**
 * Common RPC Transport interface
 * 
 * Used by service proxies to type the transport parameter.
 */

import { createServiceProxy } from './serviceProxy'

export interface Transport {
  call(request: any): Promise<any>
  batchCall(requests: any[]): Promise<any[]>
}

/**
 * Generic service proxy factory
 * 
 * Eliminates boilerplate when creating typed service proxies.
 * 
 * Usage:
 * export const createUserServiceProxy = createServiceProxyFactory<IUserService>('user')
 */
export function createServiceProxyFactory<TService extends Record<string, any>>(
  serviceName: string
) {
  return (transport: Transport): TService => {
    return createServiceProxy<TService>(transport, serviceName)
  }
}
