/**
 * Service Proxy Factory
 * 
 * Generic factory for creating type-safe service proxies.
 * Enables calling remote RPC methods as if they were local.
 */

import { MiddlewareTransport, type RpcMiddleware } from '../middleware'

// Local type definition to avoid circular dependencies
interface Transport {
  call(request: any): Promise<any>
  batchCall(requests: any[]): Promise<any[]>
  connect?(): Promise<void>
  disconnect?(): Promise<void>
}

/**
 * Create a type-safe proxy that looks like a local service
 * but actually calls RPC methods.
 * 
 * Usage:
 * ```typescript
 * interface UserService {
 *   getById(params: { id: number }): Promise<User>
 *   listAll(params: {}): Promise<User[]>
 * }
 * 
 * const userService = createServiceProxy<UserService>(transport, 'user')
 * const user = await userService.getById({ id: 1 })  // Looks local!
 * ```
 * 
 * With middleware:
 * ```typescript
 * const transport = new WebSocketRpcTransport('ws://localhost:4000')
 * const withRetry = new MiddlewareTransport(transport, [new RetryMiddleware()])
 * const userService = createServiceProxy<UserService>(withRetry, 'user')
 * ```
 * 
 * @param transport - RPC transport to use (can be wrapped with middleware)
 * @param namespace - Service namespace (e.g., 'user', 'post')
 * @param middleware - Optional array of middleware to apply
 * @returns Proxy object that looks like a local service
 */
export function createServiceProxy<T extends Record<string, any>>(
  transport: Transport,
  namespace: string,
  middleware?: RpcMiddleware[]
): T {
  // Wrap transport with middleware if provided
  const wrappedTransport = middleware && middleware.length > 0 
    ? new MiddlewareTransport(transport, middleware)
    : transport

  return new Proxy({} as T, {
    get: (_target, method: string | symbol) => {
      if (typeof method !== 'string') return undefined

      // Return an async function that calls the RPC method
      return async (params?: unknown) => {
        const methodName = `${namespace}.${method}`

        const response = await wrappedTransport.call({
          jsonrpc: '2.0',
          method: methodName,
          params: params as Record<string, unknown> | undefined,
          id: Math.random()
        })

        if (response.error) {
          throw new Error(
            `RPC Error calling ${methodName}: ${response.error.message} (code: ${response.error.code})`
          )
        }

        return response.result
      }
    }
  })
}

/**
 * Alternative: Create a service proxy factory for multiple services
 * 
 * Usage:
 * ```typescript
 * const serviceFactory = new ServiceProxyFactory(transport)
 * const users = serviceFactory.create<UserService>('user')
 * const posts = serviceFactory.create<PostService>('post')
 * ```
 * 
 * With middleware (automatically applied to all proxies):
 * ```typescript
 * const serviceFactory = new ServiceProxyFactory(transport, [new RetryMiddleware()])
 * const users = serviceFactory.create<UserService>('user')  // Retry enabled automatically!
 * ```
 */
export class ServiceProxyFactory {
  private cache = new Map<string, any>()
  private middleware: RpcMiddleware[]

  constructor(private transport: Transport, middleware?: RpcMiddleware[]) {
    this.middleware = middleware || []
  }

  /**
   * Create or retrieve a cached proxy for a service
   */
  create<T extends Record<string, any>>(namespace: string): T {
    if (!this.cache.has(namespace)) {
      this.cache.set(namespace, createServiceProxy<T>(this.transport, namespace, this.middleware))
    }
    return this.cache.get(namespace) as T
  }

  /**
   * Clear all cached proxies
   */
  clearCache(): void {
    this.cache.clear()
  }

  /**
   * Invalidate a specific service proxy
   */
  invalidate(namespace: string): void {
    this.cache.delete(namespace)
  }
}