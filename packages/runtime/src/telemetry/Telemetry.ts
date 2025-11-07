/**
 * Telemetry - Tracks service metrics and performance
 */
export interface TelemetryMetrics {
  method: string
  serviceName: string
  version?: string
  totalRequests: number
  successfulRequests: number
  failedRequests: number
  totalDuration: number // milliseconds
  averageDuration: number // milliseconds
  minDuration: number // milliseconds
  maxDuration: number // milliseconds
  lastRequestAt: string // ISO timestamp
}

export interface TelemetryEvent {
  method: string
  serviceName: string
  version?: string
  duration: number
  success: boolean
  error?: string
  timestamp: string
}

export class Telemetry {
  private static metrics: Map<string, TelemetryMetrics> = new Map()
  private static events: TelemetryEvent[] = []
  private static maxEvents = 1000 // Keep last 1000 events

  /**
   * Record a service call
   */
  static recordCall(
    method: string,
    serviceName: string,
    duration: number,
    success: boolean,
    error?: string,
    version?: string
  ): void {
    const key = version ? `${serviceName}@${version}.${method}` : `${serviceName}.${method}`

    // Get or create metrics
    let metric = this.metrics.get(key)
    if (!metric) {
      metric = {
        method,
        serviceName,
        version,
        totalRequests: 0,
        successfulRequests: 0,
        failedRequests: 0,
        totalDuration: 0,
        averageDuration: 0,
        minDuration: Infinity,
        maxDuration: 0,
        lastRequestAt: new Date().toISOString(),
      }
      this.metrics.set(key, metric)
    }

    // Update metrics
    metric.totalRequests++
    metric.lastRequestAt = new Date().toISOString()
    metric.totalDuration += duration

    if (success) {
      metric.successfulRequests++
    } else {
      metric.failedRequests++
    }

    metric.minDuration = Math.min(metric.minDuration, duration)
    metric.maxDuration = Math.max(metric.maxDuration, duration)
    metric.averageDuration = Math.round(metric.totalDuration / metric.totalRequests)

    // Sync to global context for gateway access
    if (typeof globalThis !== 'undefined') {
      const allMetrics: Record<string, TelemetryMetrics> = {}
      for (const [k, m] of this.metrics) {
        allMetrics[k] = m
      }
      (globalThis as any).RAFT_TELEMETRY = allMetrics
    }

    // Record event
    const event: TelemetryEvent = {
      method,
      serviceName,
      version,
      duration,
      success,
      error,
      timestamp: new Date().toISOString(),
    }

    this.events.push(event)
    if (this.events.length > this.maxEvents) {
      this.events.shift()
    }
  }

  /**
   * Get metrics for a specific method
   */
  static getMetrics(serviceName: string, version?: string): TelemetryMetrics | null {
    const key = version ? `${serviceName}@${version}` : serviceName
    return this.metrics.get(key) || null
  }

  /**
   * Get all metrics grouped by service/method key
   */
  static getAllMetrics(): Record<string, TelemetryMetrics> {
    // Return metrics as a flat object keyed by service@version.method
    const result: Record<string, TelemetryMetrics> = {}
    for (const [key, metric] of this.metrics) {
      result[key] = metric
    }
    // Sync to global context for gateway access
    if (typeof globalThis !== 'undefined') {
      (globalThis as any).RAFT_TELEMETRY = result
    }
    return result
  }

  /**
   * Get summary statistics
   */
  static getSummary(): {
    totalCalls: number
    successfulCalls: number
    failedCalls: number
    averageLatency: number
    methods: number
  } {
    let totalCalls = 0
    let successfulCalls = 0
    let failedCalls = 0
    let totalDuration = 0

    for (const metric of this.metrics.values()) {
      totalCalls += metric.totalRequests
      successfulCalls += metric.successfulRequests
      failedCalls += metric.failedRequests
      totalDuration += metric.totalDuration
    }

    return {
      totalCalls,
      successfulCalls,
      failedCalls,
      averageLatency: totalCalls > 0 ? Math.round(totalDuration / totalCalls) : 0,
      methods: this.metrics.size,
    }
  }

  /**
   * Get recent events
   */
  static getRecentEvents(limit: number = 100): TelemetryEvent[] {
    return this.events.slice(-limit)
  }

  /**
   * Clear all telemetry data
   */
  static reset(): void {
    this.metrics.clear()
    this.events = []
  }

  /**
   * Get service-level stats
   */
  static getServiceStats(serviceName: string, version?: string): {
    calls: number
    successRate: number
    averageLatency: number
    methods: TelemetryMetrics[]
  } | null {
    const key = version ? `${serviceName}@${version}` : serviceName
    const serviceMetrics = Array.from(this.metrics.values()).filter(
      m => (version ? `${m.serviceName}@${m.version}` : m.serviceName) === key
    )

    if (serviceMetrics.length === 0) return null

    const totalCalls = serviceMetrics.reduce((sum, m) => sum + m.totalRequests, 0)
    const successCalls = serviceMetrics.reduce((sum, m) => sum + m.successfulRequests, 0)
    const totalDuration = serviceMetrics.reduce((sum, m) => sum + m.totalDuration, 0)

    return {
      calls: totalCalls,
      successRate: totalCalls > 0 ? Math.round((successCalls / totalCalls) * 100) : 0,
      averageLatency: totalCalls > 0 ? Math.round(totalDuration / totalCalls) : 0,
      methods: serviceMetrics,
    }
  }
}
