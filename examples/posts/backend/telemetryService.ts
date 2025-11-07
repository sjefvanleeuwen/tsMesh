/**
 * Telemetry Service - Centralized metrics collection
 * 
 * Services call this service to record their metrics
 * Clients can subscribe to real-time telemetry updates
 * 
 * Methods:
 * - recordMetrics(serviceName, version, metrics) - Record metrics from a service
 * - getMetrics() - Get all current metrics
 * - getMetricsForService(serviceName, version) - Get metrics for a specific service
 */

interface ServiceMetricsSnapshot {
  serviceName: string
  version?: string
  metrics: Record<string, any>
  timestamp: string
}

class TelemetryService {
  metrics: Map<string, ServiceMetricsSnapshot> = new Map()
  private subscribers: Set<(data: ServiceMetricsSnapshot) => void> = new Set()

  /**
   * Record metrics from a service
   */
  async recordMetrics(params: {
    serviceName: string
    version?: string
    metrics: Record<string, any>
  }): Promise<{ success: boolean }> {
    const key = params.version ? `${params.serviceName}@${params.version}` : params.serviceName

    const snapshot: ServiceMetricsSnapshot = {
      serviceName: params.serviceName,
      version: params.version,
      metrics: params.metrics,
      timestamp: new Date().toISOString(),
    }

    console.log(`📊 TelemetryService received metrics from ${key}`)
    console.log(`   Metrics keys: ${Object.keys(params.metrics || {}).join(', ')}`)
    console.log(`   Sample metric: ${JSON.stringify(Object.values(params.metrics || {})[0])}`)
    this.metrics.set(key, snapshot)
    console.log(`   Stored snapshot. Total snapshots: ${this.metrics.size}`)

    // Broadcast to all subscribers
    this.subscribers.forEach((callback) => {
      try {
        callback(snapshot)
      } catch (err) {
        // Silently ignore subscriber errors
      }
    })

    return { success: true }
  }

  /**
   * Get all metrics
   */
  async getMetrics(): Promise<Record<string, ServiceMetricsSnapshot>> {
    const result: Record<string, ServiceMetricsSnapshot> = {}
    for (const [key, value] of this.metrics) {
      result[key] = value
    }
    return result
  }

  /**
   * Get metrics for a specific service
   */
  async getMetricsForService(params: {
    serviceName: string
    version?: string
  }): Promise<ServiceMetricsSnapshot | null> {
    const key = params.version ? `${params.serviceName}@${params.version}` : params.serviceName
    return this.metrics.get(key) || null
  }

  /**
   * Subscribe to real-time metrics updates
   * Returns an unsubscribe function
   */
  subscribe(callback: (data: ServiceMetricsSnapshot) => void): () => void {
    this.subscribers.add(callback)
    return () => {
      this.subscribers.delete(callback)
    }
  }

  /**
   * Get auth configuration for this service
   */
  getAuthConfig(): Array<{ method: string; roles: string[] }> {
    return [
      {
        method: 'recordMetrics',
        roles: [], // Public method - any service can record
      },
      {
        method: 'getMetrics',
        roles: [], // Public method - anyone can read
      },
      {
        method: 'getMetricsForService',
        roles: [], // Public method - anyone can read
      },
    ]
  }
}

// Create and export the singleton telemetry service
const telemetryService = new TelemetryService()

// Make it available globally for WebSocket subscriptions
;(globalThis as any).RAFT_TELEMETRY_SERVICE = telemetryService

// Apply auth middleware if available
import { startService, applyAuthMiddleware } from '../../../packages/runtime/src/index'

applyAuthMiddleware(telemetryService, telemetryService.getAuthConfig())

// Start the service
startService('telemetry', telemetryService, { version: '1.0.0' }).catch((err) => {
  console.error('Failed to start Telemetry Service:', err)
  setTimeout(() => process.exit(1), 500)
})

export { TelemetryService, telemetryService, ServiceMetricsSnapshot }
