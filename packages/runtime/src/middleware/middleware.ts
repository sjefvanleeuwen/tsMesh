/**
 * RPC Middleware - interceptors for request/response lifecycle
 * Enables retry logic, logging, caching, and other cross-cutting concerns
 */

// Local type definitions to avoid circular dependencies
interface RpcRequest {
  jsonrpc: '2.0'
  method: string
  params?: Record<string, unknown> | unknown[]
  id: string | number | null
}

interface RpcResponse<T = unknown> {
  jsonrpc: '2.0'
  result?: T
  error?: { code: number; message: string; data?: unknown }
  id: string | number | null
}

interface Transport {
  call<T = unknown>(request: RpcRequest): Promise<RpcResponse<T>>
  batchCall<T = unknown>(requests: RpcRequest[]): Promise<RpcResponse<T>[]>
}

/**
 * Middleware interface for intercepting and modifying RPC calls
 * Middleware can inspect, modify, log, retry, or transform RPC requests and responses
 */
export interface RpcMiddleware {
  /**
   * Called before a request is sent
   * @param request The RPC request about to be sent
   * @returns Modified request or undefined to use original
   */
  onRequest?(request: RpcRequest): RpcRequest | undefined

  /**
   * Called after a response is received
   * @param request The original RPC request
   * @param response The RPC response received
   * @returns Modified response or undefined to use original
   */
  onResponse?(request: RpcRequest, response: RpcResponse): RpcResponse | undefined

  /**
   * Called if an error occurs during the call
   * @param request The original RPC request
   * @param error The error that occurred
   * @returns true to retry, false to propagate error
   */
  onError?(request: RpcRequest, error: Error): boolean | Promise<boolean>
}

/**
 * Wraps a transport with middleware that intercepts all calls
 * Applies middleware in order, allowing composition of multiple behaviors
 */
export class MiddlewareTransport implements Transport {
  constructor(private transport: Transport, private middleware: RpcMiddleware[]) {}

  async call<T = unknown>(request: RpcRequest): Promise<RpcResponse<T>> {
    let currentRequest = request

    // Apply onRequest hooks
    for (const mw of this.middleware) {
      if (mw.onRequest) {
        const modified = mw.onRequest(currentRequest)
        if (modified) {
          currentRequest = modified
        }
      }
    }

    try {
      const response = await this.transport.call<T>(currentRequest)

      // Apply onResponse hooks
      let currentResponse: RpcResponse<T> = response
      for (const mw of this.middleware) {
        if (mw.onResponse) {
          const modified = mw.onResponse(currentRequest, currentResponse)
          if (modified) {
            currentResponse = modified as RpcResponse<T>
          }
        }
      }

      return currentResponse
    } catch (error) {
      // Apply onError hooks - if any middleware returns true, retry the entire call
      for (const mw of this.middleware) {
        if (mw.onError) {
          const shouldRetry = await mw.onError(currentRequest, error as Error)
          if (shouldRetry) {
            // Retry the call (recurse)
            return this.call<T>(request)
          }
        }
      }

      throw error
    }
  }

  async batchCall<T = unknown>(requests: RpcRequest[]): Promise<RpcResponse<T>[]> {
    const responses: RpcResponse<T>[] = []
    for (const request of requests) {
      responses.push(await this.call<T>(request))
    }
    return responses
  }
}

/**
 * Retry middleware - retries failed RPC calls with exponential backoff
 * Useful for handling transient failures like "Service not available"
 */
export class RetryMiddleware implements RpcMiddleware {
  private attemptCounts = new Map<string | number, number>()

  constructor(
    private maxRetries: number = 10,
    private initialDelayMs: number = 500,
    private maxDelayMs: number = 5000
  ) {}

  onError(request: RpcRequest, error: Error): Promise<boolean> {
    const id = request.id ?? 'unknown'
    const attemptCount = (this.attemptCounts.get(id) || 0) + 1
    this.attemptCounts.set(id, attemptCount)

    // Only retry on service unavailability (-32601) or timeout-like errors
    const isRetryable =
      error.message.includes('Service not available') ||
      error.message.includes('timeout') ||
      error.message.includes('ECONNREFUSED')

    if (!isRetryable || attemptCount >= this.maxRetries) {
      this.attemptCounts.delete(id)
      return Promise.resolve(false)
    }

    // Calculate delay with exponential backoff
    const delay = Math.min(this.maxDelayMs, this.initialDelayMs * Math.pow(2, attemptCount - 1))

    // Log retry attempt
    if (process.env.DEBUG_RETRY !== 'false') {
      console.log(
        `  ⏳ RPC call ${id} failed (${attemptCount}/${this.maxRetries}), retrying in ${delay}ms...`
      )
    }

    return new Promise<boolean>((resolve) => {
      setTimeout(() => {
        resolve(true)
      }, delay)
    })
  }
}

/**
 * Logging middleware - logs all RPC calls and responses
 * Useful for debugging
 */
export class LoggingMiddleware implements RpcMiddleware {
  constructor(private prefix: string = 'RPC') {}

  onRequest(request: RpcRequest): undefined {
    console.log(
      `[${this.prefix}] Request: ${request.method} (id: ${request.id})`,
      request.params
    )
    return undefined
  }

  onResponse(_request: RpcRequest, response: RpcResponse): undefined {
    if (response.result !== undefined) {
      console.log(`[${this.prefix}] Response: id ${response.id} =>`, response.result)
    } else if (response.error) {
      console.log(`[${this.prefix}] Error: id ${response.id} =>`, response.error)
    }
    return undefined
  }
}
