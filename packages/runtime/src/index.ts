// Proxy pattern - service proxies and adapters
export { createServiceProxy, ServiceProxyFactory } from './proxy'
export { ServiceAdapter } from './proxy'
export { createServiceProxyFactory, type Transport } from './proxy'

// Middleware - chainable RPC interceptors
export { MiddlewareTransport, RetryMiddleware, LoggingMiddleware, AuthTokenMiddleware, type RpcMiddleware } from './middleware'

// Client patterns
export { ServiceClient, type ServiceClientOptions, GatewayServiceClient } from './client'

// Factories
export { startService } from './factories'

// Authentication
export { setAuthContext, getAuthContext, clearAuthContext, TokenAuth, applyAuthMiddleware } from './auth'
export type { AuthContext, TokenPayload, ServiceAuthConfig, MethodAuthRule } from './auth'

// Telemetry - metrics and tracking
export { Telemetry, TelemetryMiddleware } from './telemetry'
export type { TelemetryMetrics, TelemetryEvent } from './telemetry'
