import { Transport, RpcRequest, RpcResponse } from '@tsmesh/transports'

/**
 * Service Registration Request
 * Services send this to register themselves with the gateway
 */
export interface ServiceRegistration {
  serviceName: string
  methodNames: string[] // e.g., ['getById', 'listAll', 'create']
  transport: Transport
}

/**
 * Service Endpoint (internal)
 */
interface ServiceEndpoint {
  serviceName: string
  methodNames: Set<string>
  transport: Transport
  registeredAt: Date
}

/**
 * Service Discovery Gateway
 * 
 * Services register themselves with the gateway.
 * The gateway automatically discovers and routes requests based on method names.
 * 
 * Usage:
 * const gateway = new ServiceGateway()
 * 
 * // Services register themselves
 * gateway.registerService({
 *   serviceName: 'user',
 *   methodNames: ['getById', 'listAll', 'create'],
 *   transport: userTransport
 * })
 */
export class ServiceGateway {
  private services: Map<string, ServiceEndpoint> = new Map()
  private methodToService: Map<string, string> = new Map() // Maps 'user.getById' -> 'user'
  private requestCounts: Map<string, number> = new Map()

  /**
   * Register a service with the gateway
   * The service provides its own transport and method names
   */
  registerService(registration: ServiceRegistration): void {
    const { serviceName, methodNames, transport } = registration

    // Store service endpoint
    const endpoint: ServiceEndpoint = {
      serviceName,
      methodNames: new Set(methodNames),
      transport,
      registeredAt: new Date()
    }

    this.services.set(serviceName, endpoint)
    this.requestCounts.set(serviceName, 0)

    // Register method-to-service mappings
    for (const methodName of methodNames) {
      const fullMethodName = `${serviceName}.${methodName}`
      this.methodToService.set(fullMethodName, serviceName)
      console.log(`  ✓ ${fullMethodName}`)
    }

    console.log(`✓ Service "${serviceName}" registered with ${methodNames.length} methods\n`)
  }

  /**
   * Unregister a service
   */
  unregisterService(serviceName: string): void {
    const endpoint = this.services.get(serviceName)
    if (endpoint) {
      // Remove method mappings
      for (const methodName of endpoint.methodNames) {
        const fullMethodName = `${serviceName}.${methodName}`
        this.methodToService.delete(fullMethodName)
      }
      this.services.delete(serviceName)
      this.requestCounts.delete(serviceName)
      console.log(`✗ Service "${serviceName}" unregistered`)
    }
  }

  /**
   * Route a single RPC request to appropriate service
   */
  async call<T = unknown>(request: RpcRequest): Promise<RpcResponse<T>> {
    const serviceName = this.findServiceForMethod(request.method)

    if (!serviceName) {
      return {
        jsonrpc: '2.0',
        error: {
          code: -32604,
          message: `No service registered for method: ${request.method}`
        },
        id: request.id
      }
    }

    const endpoint = this.services.get(serviceName)!

    try {
      this.requestCounts.set(serviceName, (this.requestCounts.get(serviceName) || 0) + 1)
      return await endpoint.transport.call<T>(request)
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

  /**
   * Route batch requests to appropriate services
   */
  async batchCall<T = unknown>(requests: RpcRequest[]): Promise<RpcResponse<T>[]> {
    // Group requests by service
    const grouped = new Map<string, RpcRequest[]>()

    for (const request of requests) {
      const serviceName = this.findServiceForMethod(request.method)
      if (!serviceName) {
        continue
      }
      if (!grouped.has(serviceName)) {
        grouped.set(serviceName, [])
      }
      grouped.get(serviceName)!.push(request)
    }

    // Execute batch calls in parallel
    const results: RpcResponse<T>[] = []
    const promises: Promise<RpcResponse<T>[]>[] = []

    for (const [serviceName, reqs] of grouped) {
      const endpoint = this.services.get(serviceName)!
      promises.push(
        endpoint.transport.batchCall<T>(reqs).catch((error: unknown) =>
          reqs.map(req => ({
            jsonrpc: '2.0' as const,
            error: {
              code: -32603,
              message: error instanceof Error ? error.message : 'Internal error'
            },
            id: req.id
          }))
        )
      )
    }

    const allResults = await Promise.all(promises)
    for (const batchResults of allResults) {
      results.push(...batchResults)
    }

    // Sort results back to original order
    return results.sort((a, b) => {
      const aIndex = requests.findIndex(r => r.id === a.id)
      const bIndex = requests.findIndex(r => r.id === b.id)
      return aIndex - bIndex
    })
  }

  /**
   * Get statistics
   */
  getStats(): Record<string, { requestCount: number; registeredAt: string; methods: string[] }> {
    const stats: Record<string, { requestCount: number; registeredAt: string; methods: string[] }> = {}

    for (const [name, endpoint] of this.services) {
      stats[name] = {
        requestCount: this.requestCounts.get(name) || 0,
        registeredAt: endpoint.registeredAt.toISOString(),
        methods: Array.from(endpoint.methodNames)
      }
    }

    return stats
  }

  /**
   * List all registered services
   */
  listServices(): string[] {
    return Array.from(this.services.keys())
  }

  /**
   * Get registered methods for a service
   */
  getServiceMethods(serviceName: string): string[] {
    const endpoint = this.services.get(serviceName)
    return endpoint ? Array.from(endpoint.methodNames) : []
  }

  private findServiceForMethod(method: string): string | null {
    return this.methodToService.get(method) || null
  }
}
