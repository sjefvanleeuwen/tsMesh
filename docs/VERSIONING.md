# Service Versioning in tsMesh

## Overview

Service versioning is a critical capability for distributed systems that need to evolve over time without breaking existing clients. tsMesh supports **semantic versioning** for services, allowing multiple versions of the same service to run simultaneously and enabling zero-downtime migrations.

## Key Concepts

### Service Versions

Each service declares a version when it registers with the gateway. This is just metadata - the service doesn't need to know about its dependencies.

```typescript
import { startService } from '@tsmesh/runtime'

class UserService {
  async getUser(params: { id: string }) {
    return { id: params.id, name: 'John' }
  }

  async searchUsers(params: { query: string }) {
    return [] // New in v2
  }
}

const userService = new UserService()

// Start service with version (v2.0.0)
startService('user-service', userService, { version: '2.0.0' })
```

### Service Dependencies & Routing

The **gateway** manages all routing and dependency resolution. Services don't declare dependencies - they just implement methods. The gateway loads version routing rules from a YAML configuration file.

**gateway-config.yaml:**
```yaml
services:
  user-service:
    versions:
      1.0.0: {}
      2.0.0: {}
  
  post-service:
    versions:
      1.0.0:
        dependencies:
          user-service: "^1.0.0"
      2.0.0:
        dependencies:
          user-service: "^2.0.0"

versionResolutionStrategy: "latest"  # Options: latest, specific, compatible
```

**Gateway startup:**
```typescript
import { WebSocketGatewayServer } from '@tsmesh/gateway'
import * as yaml from 'js-yaml'
import * as fs from 'fs'

const config = yaml.load(fs.readFileSync('gateway-config.yaml', 'utf8'))

const gateway = new WebSocketGatewayServer({ port: 4000 })
gateway.loadVersionConfiguration(config)
gateway.start()
```

**Benefits of YAML configuration:**
- No code changes needed to adjust routing
- Clear, human-readable dependency tree
- Easy to version control and review
- Can be deployed independently of services

### Version Resolution Strategies

When a service needs to call another service, the gateway uses a resolution strategy:

1. **latest** (default): Uses the highest available version that satisfies the dependency
2. **specific**: Uses an exact version (if specified in the request)
3. **compatible**: Finds any version matching the semver range

## Scenarios

### Scenario 1: Gradual Migration (New Feature Release)

**Timeline:**
- Day 1: Deploy user-service v2.0.0 (with new `searchUsers` method) alongside v1.0.0
- Day 2-3: Migrate clients one by one to use v2
- Day 4: Retire user-service v1.0.0

**Benefits:**
- Zero downtime
- Gradual client migration
- Can rollback if issues arise
- Old clients keep working

### Scenario 2: Breaking Change with Adapter Pattern

**Timeline:**
- Day 1: Deploy post-service v2.0.0 alongside v1.0.0
- Day 1: Update gateway-config.yaml to specify which post-service version uses which user-service version
- Day 1: Keep post-service v1.0.0 routing to user-service v1.0.0
- Day 2-3: Migrate clients to post-service v2.0.0
- Day 4: Retire old versions, update YAML

**Benefits:**
- Gateway centrally manages what versions talk to what
- Services remain unaware of versioning complexity
- No need to modify or redeploy services during migration
- Easy to adjust routing without redeploying services (just update YAML)

### Scenario 3: Testing Explicit Version Combinations

Different test scenarios for explicit version combinations:

```yaml
services:
  user-service:
    versions:
      1.0.0: {}
      2.0.0: {}
  
  post-service:
    versions:
      1.0.0:
        dependencies:
          user-service: "1.0.0"  # Explicit: v1 only
      2.0.0:
        dependencies:
          user-service: "2.0.0"  # Explicit: v2 only
```

**Testing scenarios:**
- Scenario 1: post-service v1 + user-service v1
- Scenario 2: post-service v2 + user-service v2
- Scenario 3: post-service v1 + user-service v2 (verify incompatibility)
- Scenario 4: post-service v2 + user-service v1 (verify incompatibility)

## Without Version Management

```
Client A → Gateway → user-service v1.0.0 (with old methods)
Client B → Gateway → user-service v1.0.0 (can't use new methods)

Problem: Need to upgrade all clients at once or v1 keeps running forever
```

## With Version Management

```
Client A → Gateway → user-service v1.0.0 (old methods)
Client B → Gateway → user-service v2.0.0 (new methods)

Solution: Each client gets the version it's compatible with
```

## Implementation Patterns

### Pattern 1: Feature Addition (Compatible)

When adding a new method that doesn't break existing code:

**userServiceV1.ts:**
```typescript
class UserService {
  private users = new Map([
    [1, { id: 1, name: 'Alice', email: 'alice@example.com' }],
    [2, { id: 2, name: 'Bob', email: 'bob@example.com' }]
  ])

  async getUser(params: { id: string }) {
    return this.users.get(Number(params.id)) || { error: 'User not found' }
  }

  async listAll() {
    return Array.from(this.users.values())
  }
}

const userService = new UserService()
startService('user-service', userService, { version: '1.0.0' })
```

**userServiceV2.ts:**
```typescript
class UserService {
  private users = new Map([
    [1, { id: 1, name: 'Alice', email: 'alice@example.com' }],
    [2, { id: 2, name: 'Bob', email: 'bob@example.com' }]
  ])

  async getUser(params: { id: string }) {
    return this.users.get(Number(params.id)) || { error: 'User not found' }
  }

  async listAll() {
    return Array.from(this.users.values())
  }

  // NEW in v2 - search capability
  async searchUsers(params: { query: string }) {
    const query = params.query.toLowerCase()
    return Array.from(this.users.values()).filter(u =>
      u.name.toLowerCase().includes(query) ||
      u.email.toLowerCase().includes(query)
    )
  }
}

const userService = new UserService()
startService('user-service', userService, { version: '2.0.0' })
```

**Running both:**
```bash
# Terminal 1 - v1.0.0
node userServiceV1.ts

# Terminal 2 - v2.0.0
node userServiceV2.ts
```

**What's different:**
- Both register as `user-service` with gateway
- v1 has 2 methods: `getUser`, `listAll`
- v2 adds `searchUsers` method (new capability)
- Existing methods unchanged (backward compatible)
- Gateway routes requests to correct version based on client/caller needs

### Pattern 2: Parameter Changes (Breaking)

When changing method signatures, gateway manages which version gets called:

```typescript
// v1.0.0
class PostServiceV1 {
  async getPosts(userId: string) {
    return posts  // Positional parameter
  }
}

// v2.0.0 - Change to object parameter
class PostServiceV2 {
  async getPosts(params: { userId: string; limit?: number; offset?: number }) {
    return posts.slice(params.offset || 0, (params.offset || 0) + (params.limit || 10))
  }
}

// Gateway configuration handles routing
const versionDependencies = {
  'old-client:1.0.0': {
    'post-service': '1.0.0'  // Still use v1
  },
  'new-client:1.0.0': {
    'post-service': '^2.0.0'  // Switch to v2
  }
}
```

### Pattern 3: Multiple Parallel Versions

```typescript
// All running simultaneously on different ports
user-service v1.0.0 on port 3001
user-service v2.0.0 on port 3002

// Both registered with gateway via startService
startService('user-service', v1Service, { version: '1.0.0' })
startService('user-service', v2Service, { version: '2.0.0' })

// Gateway decides based on:
1. Service version requesting it
2. Gateway dependency configuration
3. Available versions of target service
```

## Best Practices

### 1. Use Semantic Versioning
- Major (breaking changes): 1.0.0 → 2.0.0
- Minor (new features): 1.0.0 → 1.1.0
- Patch (bug fixes): 1.0.0 → 1.0.1

### 2. Plan Migrations
- Announce version deprecation 1-2 weeks ahead
- Support multiple versions during transition period
- Set clear deadline for old version retirement

### 3. Make Dependencies Flexible
- Use `^X.Y.Z` ranges instead of exact versions when possible
- This reduces the cascading version requirements
- Example: `^1.0.0` not `1.0.0`

### 4. Test Compatibility
- Test new version with old clients
- Test old version with new clients
- Test mixed versions together

### 5. Monitor Version Usage
- Track which versions are being called
- Alert when deprecated versions still have traffic
- Catch migration issues early

## Dependency Resolution Examples

These examples show how the **gateway** (configured via YAML) manages version routing:

### Example 1: Gateway Routes Based on Configuration

**gateway-config.yaml:**
```yaml
services:
  user-service:
    versions:
      1.0.0: {}
      2.0.0: {}
  post-service:
    versions:
      1.0.0:
        dependencies:
          user-service: "1.0.0"
      2.0.0:
        dependencies:
          user-service: "2.0.0"
```

**Routing behavior:**
```
post-service v1.0.0 calls user-service:
  Config says: 'user-service': '1.0.0'
  → Gateway routes to v1.0.0

post-service v2.0.0 calls user-service:
  Config says: 'user-service': '2.0.0'
  → Gateway routes to v2.0.0

Explicit version matching prevents incompatible combinations
```

### Example 2: Testing Different Version Combinations

**gateway-config.yaml for testing v1+v2:**
```yaml
services:
  user-service:
    versions:
      1.0.0: {}
      2.0.0: {}
  post-service:
    versions:
      1.0.0:
        dependencies:
          user-service: "2.0.0"  # Test: post v1 with user v2
```

**Result:**
- post-service v1.0.0 calls user-service
- Gateway routes to v2.0.0 (per explicit config)
- Can verify behavior with version mismatch

This allows testing incompatible combinations without code changes, just by updating YAML.

## Migration Checklist

- [ ] Plan the migration timeline
- [ ] Deploy new version alongside old
- [ ] Update documentation with version info
- [ ] Create migration guide for clients
- [ ] Monitor version adoption
- [ ] Set deprecation deadline
- [ ] Retire old version after deadline
- [ ] Update documentation

## Troubleshooting

### Issue: Clients can't find a service
**Cause:** Service version not registered with gateway
**Solution:** Check that service.start() completes successfully and sends register message

### Issue: Service calls route to wrong version
**Cause:** Version resolution strategy picking unexpected version
**Solution:** Verify dependency declarations and resolution strategy configuration

### Issue: Version conflicts between dependencies
**Cause:** Multiple services need incompatible versions
**Solution:** Either update one service to be flexible (use ranges), or deprecate incompatible versions

## Future Enhancements

- Automatic semver matching with npm semver library integration
- Version health monitoring and metrics
- Canary deployments with percentage-based routing
- Schema evolution and backward compatibility validation
- Version deprecation policies and automatic alerts
