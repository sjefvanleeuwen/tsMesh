import { ServiceAdapter } from '../proxy'
import { ServiceClient } from '../client'

/**
 * Generic service startup factory
 * 
 * Abstracts the common pattern of:
 * 1. Creating a service adapter to extract method names
 * 2. Creating a ServiceClient with the service
 * 3. Starting the client to register with the gateway
 * 4. Setting up graceful shutdown and error handling
 * 
 * Usage:
 * ```typescript
 * class MyService {
 *   async getById(params: { id: number }) { ... }
 *   async create(params: { name: string }) { ... }
 * }
 * 
 * const service = new MyService()
 * await startService('myservice', service)
 * ```
 */
export async function startService(serviceName: string, serviceInstance: any, gatewayUrl?: string): Promise<void> {
  // Extract method names from the service instance
  const adapter = new ServiceAdapter(serviceName, serviceInstance)
  const methodNames = adapter.getMethodNames()

  // Create a service client that handles registration and message forwarding
  const client = new ServiceClient({
    serviceName,
    serviceInstance,
    gatewayUrl
  })

  // Start the client (connects and registers with gateway)
  await client.start(methodNames)

  // Add a safety timeout to force exit if shutdown hangs
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err)
    setTimeout(() => process.exit(1), 500)
  })
}
