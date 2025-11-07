import type { RpcMiddleware } from '../middleware/middleware'
import { Telemetry } from './Telemetry'

/**
 * Telemetry Middleware - Automatically tracks metrics for all RPC calls
 * Records call duration, success/failure, and aggregates statistics
 */
export class TelemetryMiddleware implements RpcMiddleware {
  private serviceName: string
  private version?: string

  constructor(serviceName: string, version?: string) {
    this.serviceName = serviceName
    this.version = version
  }

  onRequest(request: any): any {
    // Mark the start time for duration tracking
    request.__startTime = Date.now()
    return undefined // Don't modify the request
  }

  onResponse(request: any, response: any): any {
    // Extract method name from the full method path
    // e.g., 'user.getById' -> 'getById'
    const methodName = request.method.split('.').pop() || request.method

    // Calculate duration
    const startTime = request.__startTime || Date.now()
    const duration = Date.now() - startTime
    const success = !response.error
    const error = response.error?.message

    Telemetry.recordCall(methodName, this.serviceName, duration, success, error, this.version)

    return undefined // Don't modify the response
  }
}
