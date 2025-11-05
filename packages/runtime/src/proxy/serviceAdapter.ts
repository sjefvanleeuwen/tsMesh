import { Transport, RpcRequest, RpcResponse } from '@tsmesh/transports'

/**
 * Service Adapter
 * Allows a service to register itself with a gateway
 * 
 * Usage in a service:
 * const adapter = new ServiceAdapter('user', userService)
 * const transport = adapter.createTransport()
 * await gateway.registerService({
 *   serviceName: 'user',
 *   methodNames: ['getById', 'listAll', 'create'],
 *   transport
 * })
 */
export class ServiceAdapter {
  private methods: Map<string, Function> = new Map()

  constructor(serviceName: string, serviceInstance: any) {
    // Extract public methods from service instance
    const proto = Object.getPrototypeOf(serviceInstance)
    const methodNames = Object.getOwnPropertyNames(proto)

    for (const methodName of methodNames) {
      if (methodName === 'constructor') continue
      if (methodName.startsWith('_')) continue // Skip private methods

      const method = proto[methodName]
      if (typeof method === 'function') {
        this.methods.set(methodName, method.bind(serviceInstance))
      }
    }
  }

  /**
   * Get list of public method names
   */
  getMethodNames(): string[] {
    return Array.from(this.methods.keys())
  }

  /**
   * Create a transport that handles RPC calls to this service
   */
  createTransport(): Transport {
    const callImpl = async <T = unknown>(request: RpcRequest): Promise<RpcResponse<T>> => {
      const method = this.extractMethod(request.method)
      const fn = this.methods.get(method)

      if (!fn) {
        return {
          jsonrpc: '2.0',
          error: {
            code: -32601,
            message: `Method not found: ${request.method}`
          },
          id: request.id
        }
      }

      try {
        const params = request.params || {}
        const result = await fn(params)
        return {
          jsonrpc: '2.0',
          result: result as T,
          id: request.id
        }
      } catch (error) {
        return {
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: error instanceof Error ? error.message : 'Internal error'
          },
          id: request.id
        }
      }
    }

    return {
      call: callImpl,

      batchCall: async <T = unknown>(requests: RpcRequest[]): Promise<RpcResponse<T>[]> => {
        const promises = requests.map(req =>
          callImpl<T>(req).catch((err: any) => ({
            jsonrpc: '2.0' as const,
            error: {
              code: -32603,
              message: err instanceof Error ? err.message : 'Internal error'
            },
            id: req.id
          }))
        )
        return Promise.all(promises)
      }
    }
  }

  private extractMethod(fullMethod: string): string {
    // Extract method name from "service.methodName"
    const parts = fullMethod.split('.')
    return parts[parts.length - 1]
  }
}
