# Runtime Layer (`@tsmesh/runtime`)

Type-safe proxy system and service lifecycle management.

## Overview

The runtime layer provides the abstraction that makes services feel local while they're actually remote. It combines the Proxy pattern for transparent RPC with factory patterns for reusable code generation.

## Core Concepts

### The Proxy Pattern

Type-safe method interception that converts local calls to RPC messages:

```typescript
// Define service interface
export interface IUserService {
  getById(params: { id: number }): Promise<User>
  listAll(params: {}): Promise<User[]>
  create(params: { name: string; email: string }): Promise<User>
}

// Create proxy from transport
const userService = createUserServiceProxy<IUserService>(transport)

// Call looks local, works remote
const user = await userService.getById({ id: 1 })
// Proxy intercepts → builds RpcRequest { method: 'user.getById', params: { id: 1 } }
// → sends via transport → receives RpcResponse → returns typed result
```

**Benefits:**

- ✅ Full IDE autocomplete
- ✅ Type checking at compile time
- ✅ No string-based method names
- ✅ Parameter validation
- ✅ Return type inference

### ServiceAdapter

Introspects a service instance to extract its public async methods:

```typescript
class UserService {
  async getById(params: { id: number }) { ... }
  async listAll() { ... }
  async create(params: { name: string; email: string }) { ... }
  
  private secret() { }  // Not exposed
  normalProperty = 42   // Not exposed
}

const adapter = new ServiceAdapter('user', new UserService())
const methods = adapter.getMethodNames()
// → ['getById', 'listAll', 'create']
```

**Method Discovery:**

```mermaid
graph LR
    Instance["Service Instance"]
    Props["Get Properties<br/>Object.keys()"]
    Filter["Filter<br/>- Not private (_)
- typeof === 'function'
- async only"]
    Result["Method Names"]
    
    Instance --> Props
    Props --> Filter
    Filter --> Result
    
    style Instance fill:#e1f5ff
    style Props fill:#fff3e0
    style Filter fill:#fff3e0
    style Result fill:#c8e6c9
```

## Architecture

### Component Relationships

```mermaid
graph TB
    Client["Client Code"]
    Proxy["Typed Service Proxy<br/>IUserService"]
    Adapter["ServiceAdapter<br/>method discovery"]
    Transport["Transport<br/>RpcRequest/Response"]
    Gateway["Gateway"]
    Service["Service Instance"]
    Client["ServiceClient<br/>registration"]
    
    Client -->|call proxy methods| Proxy
    Proxy -->|intercept calls| Transport
    Adapter -->|extract methods| Service
    Adapter -->|create transport| Transport
    Transport -->|WebSocket| Gateway
    Gateway -->|route| Transport
    Service -->|receive via| Transport
    Service -->|register via| Client
    
    style Client fill:#e1f5ff
    style Proxy fill:#e1f5ff
    style Adapter fill:#fff3e0
    style Transport fill:#f3e5f5
    style Gateway fill:#ffe0b2
    style Service fill:#f3e5f5
    style Client fill:#c8e6c9
```

### Request Flow

```mermaid
sequenceDiagram
    participant App as Application
    participant Proxy as ServiceProxy
    participant Adapter as ServiceAdapter
    participant TX as Transport
    participant GW as Gateway
    participant Svc as Service
    
    App->>Proxy: userService.getById({ id: 1 })
    Proxy->>Proxy: Intercept method call
    Proxy->>Adapter: Convert to RPC request
    Adapter->>TX: Build RpcRequest
    TX->>TX: Apply middleware
    TX->>TX: pack(MessagePack)
    TX->>GW: WebSocket binary frame
    GW->>GW: unpack() & route
    GW->>TX: Forward to service
    TX->>Svc: Receive RpcRequest
    Svc->>Svc: Call method
    Svc->>TX: Return result
    TX->>TX: Create RpcResponse
    TX->>TX: pack(MessagePack)
    TX->>GW: WebSocket binary frame
    GW->>TX: Forward to client
    TX->>TX: unpack() & deserialize
    TX->>Proxy: RpcResponse
    Proxy->>Proxy: Extract result
    Proxy->>App: Return typed result
```

## Key Components

### ServiceProxy

Intercepts method calls via JavaScript Proxy:

```typescript
const proxy = new Proxy(
  {},  // Empty target
  {
    get(target, methodName) {
      return async (...args) => {
        // Build RPC request
        const request: RpcRequest = {
          jsonrpc: '2.0',
          method: `${serviceName}.${methodName}`,
          params: args[0],
          id: generateRequestId()
        }
        
        // Send via transport
        const response = await transport.call(request)
        
        // Handle error
        if (response.error) {
          throw new Error(`${response.error.message} (${response.error.code})`)
        }
        
        // Return typed result
        return response.result as T
      }
    }
  }
)
```

**Proxy Traps:**

- `get()` - Intercept method access → return async function
- No `set()` - Read-only proxy
- No `deleteProperty()` - Can't delete methods

### ServiceAdapter

Extracts method metadata and creates transport:

```typescript
export class ServiceAdapter {
  private methods: Set<string>
  
  constructor(serviceName: string, serviceInstance: any) {
    this.methods = this.discoverMethods(serviceInstance)
  }
  
  private discoverMethods(instance: any): Set<string> {
    const methods = new Set<string>()
    
    for (const key of Object.getOwnPropertyNames(Object.getPrototypeOf(instance))) {
      // Skip constructor, private methods, non-functions
      if (key === 'constructor' || key.startsWith('_')) continue
      
      const descriptor = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(instance),
        key
      )
      
      if (descriptor?.value && typeof descriptor.value === 'function') {
        // Detect async by checking if returns Promise
        const fn = descriptor.value
        if (fn.constructor.name === 'AsyncFunction') {
          methods.add(key)
        }
      }
    }
    
    return methods
  }
  
  getMethodNames(): string[] {
    return Array.from(this.methods)
  }
}
```

### ServiceClient

Handles service-side connection and RPC invocation:

```typescript
export class ServiceClient {
  constructor(private options: ServiceClientOptions) {}
  
  async start(methodNames: string[]): Promise<void> {
    // Connect to gateway
    const ws = new WebSocket(this.options.gatewayUrl)
    
    // Wait for connection
    await new Promise(resolve => { ws.onopen = resolve })
    
    // Register service
    ws.send(
      msgpackr.pack({
        type: 'register',
        serviceName: this.options.serviceName,
        methods: methodNames
      })
    )
    
    // Handle incoming requests
    ws.onmessage = async (event) => {
      const request = msgpackr.unpack(event.data)
      
      const method = request.method.split('.')[1]
      const fn = this.options.serviceInstance[method]
      
      try {
        const result = await fn.call(this.options.serviceInstance, request.params)
        
        // Send response
        ws.send(msgpackr.pack({
          jsonrpc: '2.0',
          result,
          id: request.id
        }))
      } catch (error) {
        ws.send(msgpackr.pack({
          jsonrpc: '2.0',
          error: { code: -32603, message: error.message },
          id: request.id
        }))
      }
    }
  }
}
```

## Factories

Reusable patterns for generating code.

### createServiceProxyFactory

Generic factory for creating type-safe proxies:

```typescript
export function createServiceProxyFactory<T>(serviceName: string) {
  return (transport: Transport): T => {
    return new Proxy({}, {
      get(_, methodName: string) {
        return async (params: any) => {
          const request: RpcRequest = {
            jsonrpc: '2.0',
            method: `${serviceName}.${methodName}`,
            params,
            id: Math.random()
          }
          const response = await transport.call(request)
          if (response.error) throw new Error(response.error.message)
          return response.result as T
        }
      }
    }) as T
  }
}

// Usage
export const createUserServiceProxy = 
  createServiceProxyFactory<IUserService>('user')

// Creates proxy with type <IUserService>
const userService = createUserServiceProxy(transport)
// → autocomplete for userService.getById, userService.listAll, etc.
```

### startService

Simplified service startup:

```typescript
export async function startService(
  serviceName: string,
  serviceInstance: any,
  gatewayUrl?: string
): Promise<void> {
  // Discover methods
  const adapter = new ServiceAdapter(serviceName, serviceInstance)
  const methods = adapter.getMethodNames()
  
  // Create client
  const client = new ServiceClient({
    serviceName,
    serviceInstance,
    gatewayUrl: gatewayUrl || 'ws://localhost:4000'
  })
  
  // Start and register
  await client.start(methods)
}

// Usage
const userService = new UserService()
await startService('user', userService)
// Service is now registered and listening for RPC calls
```

## Type Safety

### Compile-Time Checking

```typescript
// ✅ Correct - type safe
interface IUserService {
  getById(params: { id: number }): Promise<User>
}

const userService = createUserServiceProxy<IUserService>(transport)
const user = await userService.getById({ id: 1 })  // ✅ Type matches

// ❌ Compile error - type mismatch
const result = await userService.getById({ name: 'Alice' })
// Error: Argument of type '{ name: string }' is not assignable to parameter of type '{ id: number }'

// ❌ Compile error - method doesn't exist
const posts = await userService.getPosts()
// Error: Property 'getPosts' does not exist on type 'IUserService'
```

### Runtime Validation

Frameworks like `zod` or `io-ts` can add runtime validation:

```typescript
import { z } from 'zod'

const GetByIdSchema = z.object({ id: z.number() })

const userService = new Proxy(createUserServiceProxy(transport), {
  get(target, methodName) {
    return async (params) => {
      // Runtime validation
      const validated = GetByIdSchema.parse(params)
      return target[methodName](validated)
    }
  }
})
```

## Middleware Integration

Services benefit from middleware automatically:

```typescript
// Create transport with middleware
const transport = new MiddlewareTransport(baseTransport, [
  new RetryMiddleware(3, 1000, 10000),
  new LoggingMiddleware(),
  new CachingMiddleware()
])

// Create proxy from transport
const userService = createUserServiceProxy(transport)

// All calls automatically:
// - Logged
// - Retried on failure
// - Cached if configured
const user = await userService.getById({ id: 1 })
```

## API Reference

### ServiceAdapter

```typescript
export class ServiceAdapter {
  constructor(serviceName: string, serviceInstance: any)
  
  getMethodNames(): string[]
  
  createTransport(): Transport  // Creates service-side transport
}
```

### ServiceClient

```typescript
export class ServiceClient {
  constructor(options: ServiceClientOptions)
  
  async start(methodNames: string[]): Promise<void>
}

export interface ServiceClientOptions {
  serviceName: string
  serviceInstance: any
  gatewayUrl?: string
  onError?: (error: Error) => void
}
```

### createServiceProxyFactory

```typescript
export function createServiceProxyFactory<T>(serviceName: string): 
  (transport: Transport) => T

// Usage pattern
export const createUserServiceProxy = 
  createServiceProxyFactory<IUserService>('user')
```

### startService

```typescript
export async function startService(
  serviceName: string,
  serviceInstance: any,
  gatewayUrl?: string
): Promise<void>
```

### MiddlewareTransport

```typescript
export class MiddlewareTransport implements Transport {
  constructor(transport: Transport, middleware: RpcMiddleware[])
  
  async call<T>(request: RpcRequest): Promise<RpcResponse<T>>
}
```
