import { Transport, RpcRequest, RpcResponse } from '@tsmesh/transports'

/**
 * Service Registration Request
 * Services send this to register themselves with the gateway
 */
export interface ServiceRegistration {
  serviceName: string
  version?: string // e.g., '1.0.0', '2.0.0'
  methodNames: string[] // e.g., ['getById', 'listAll', 'create']
  transport: Transport
}

/**
 * Service Endpoint (internal)
 */
interface ServiceEndpoint {
  serviceName: string
  version?: string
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
  private methodToService: Map<string, string> = new Map() // Maps 'user.getById' -> 'user@1.0.0'
  private requestCounts: Map<string, number> = new Map()
  private serviceVersionMap: Map<string, string> = new Map() // Maps 'user' -> '1.0.0' (for config-based routing)
  private availableProfiles: Map<string, any> = new Map() // Profiles from config
  private currentProfile: string = 'default'

  /**
   * Register a service with the gateway
   * The service provides its own transport and method names
   */
  registerService(registration: ServiceRegistration): void {
    const { serviceName, version, methodNames, transport } = registration

    // Service key includes version if provided (e.g., 'user' or 'user@1.0.0')
    const serviceKey = version ? `${serviceName}@${version}` : serviceName

    // Store service endpoint
    const endpoint: ServiceEndpoint = {
      serviceName,
      version,
      methodNames: new Set(methodNames),
      transport,
      registeredAt: new Date()
    }

    this.services.set(serviceKey, endpoint)
    this.requestCounts.set(serviceKey, 0)

    // Register method-to-service mappings (including version)
    for (const methodName of methodNames) {
      const fullMethodName = `${serviceName}.${methodName}`
      this.methodToService.set(fullMethodName, serviceKey)
      console.log(`  ✓ ${fullMethodName}`)
    }

    console.log(`✓ Service "${serviceKey}" registered with ${methodNames.length} methods\n`)
  }

  /**
   * Unregister a service (supports version in key)
   */
  unregisterService(serviceKey: string): void {
    const endpoint = this.services.get(serviceKey)
    if (endpoint) {
      // Remove method mappings
      const serviceName = endpoint.serviceName
      for (const methodName of endpoint.methodNames) {
        const fullMethodName = `${serviceName}.${methodName}`
        this.methodToService.delete(fullMethodName)
      }
      this.services.delete(serviceKey)
      this.requestCounts.delete(serviceKey)
      console.log(`✗ Service "${serviceKey}" unregistered`)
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

  /**
   * Find the versioned service key for a method (public for WebSocket gateway routing)
   * e.g., 'user.getById' -> 'user@1.0.0'
   */
  findServiceForMethod(method: string): string | null {
    return this.methodToService.get(method) || null
  }

  /**
   * Set the default version for a service (used for config-based routing)
   * e.g., setServiceVersion('user', '1.0.0')
   */
  setServiceVersion(serviceName: string, version: string): void {
    this.serviceVersionMap.set(serviceName, version)
  }

  /**
   * Resolve a service name to a versioned key using config mappings
   * e.g., resolveServiceName('user') -> 'user@1.0.0' (based on config)
   */
  resolveServiceName(serviceName: string): string | null {
    // First check if there's a configured version for this service
    const configuredVersion = this.serviceVersionMap.get(serviceName)
    if (configuredVersion) {
      const versionedKey = `${serviceName}@${configuredVersion}`
      // Verify this versioned service is actually registered
      if (this.services.has(versionedKey)) {
        return versionedKey
      }
    }

    // Fallback: look for any registered version of this service
    for (const key of this.services.keys()) {
      if (key === serviceName || key.startsWith(`${serviceName}@`)) {
        return key
      }
    }

    return null
  }

  /**
   * Store available profiles from config (called by gateway server during initialization)
   */
  setAvailableProfiles(profiles: Map<string, any>, currentProfile: string): void {
    this.availableProfiles = profiles
    this.currentProfile = currentProfile
  }

  /**
   * Get available profiles and current profile
   * Returns profile names and descriptions for UI selection
   */
  getAvailableProfiles(): { profiles: { name: string; description: string }[]; currentProfile: string } {
    const profiles = Array.from(this.availableProfiles.entries()).map(([name, config]) => ({
      name,
      description: (config as any).description || `Profile: ${name}`
    }))

    return {
      profiles,
      currentProfile: this.currentProfile
    }
  }

  /**
   * Switch to a different profile and update service version mappings
   */
  switchProfile(profileName: string): boolean {
    const profile = this.availableProfiles.get(profileName)
    if (!profile || !profile.services) {
      return false
    }

    // Update service version mappings for the new profile
    for (const [serviceName, serviceConfig] of Object.entries(profile.services)) {
      const version = (serviceConfig as any).defaultVersion || '1.0.0'
      this.setServiceVersion(serviceName, version)
    }

    this.currentProfile = profileName
    return true
  }
}
