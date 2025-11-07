# User Service Versioning Example

This example demonstrates tsMesh service versioning in action using the posts example.

## Services

### User Service V1 (userService.ts)
- **Version**: 1.0.0
- **Methods**: 
  - `getById(id)` - Get user by ID
  - `listAll()` - List all users
  - `create(name, email, username, password, roles)` - Create new user
  - `getMe()` - Get authenticated user
  - `verifyCredentials(username, password)` - Verify login credentials

### User Service V2 (userServiceV2.ts)
- **Version**: 2.0.0
- **All V1 methods** (backward compatible)
- **New V2 methods**:
  - `searchUsers(query)` - NEW! Search users by name, email, or username

## Running Both Versions

You can run both versions simultaneously on different ports. Each registers with the gateway under the same service name (`user`) but different versions.

### Terminal 1: Gateway
```bash
npx tsx examples/posts/backend/gatewayServer.ts
```

### Terminal 2: User Service V1
```bash
npx tsx examples/posts/backend/userService.ts
```

### Terminal 3: User Service V2
```bash
npx tsx examples/posts/backend/userServiceV2.ts
```

### Terminal 4: Other services
```bash
# Start other services as needed
npx tsx examples/posts/backend/loginService.ts
npx tsx examples/posts/backend/postService.ts
npx tsx examples/posts/backend/commentService.ts
```

## Testing Version Routing

Once both versions are running, the gateway will have:
- `user@1.0.0` - The v1 service
- `user@2.0.0` - The v2 service

### Gateway Status
```
✓ Registered service 'user@1.0.0' via socket (5 methods)
✓ Registered service 'user@2.0.0' via socket (6 methods)
  Services available: user@1.0.0, user@2.0.0
```

## Version Resolution

In the current implementation:
- Services register their version automatically
- Gateway stores both versions separately
- Future versions could include dependency configuration to route specific service versions to specific upstream versions

## Future: Version-Aware Routing

Once gateway configuration (YAML-based dependency routing) is implemented, you'll be able to:
1. Specify which versions of `post-service` should use which version of `user-service`
2. Support complex migration scenarios (e.g., post-service v1 using user v1, post-service v2 using user v2)
3. Enable gradual migrations with explicit version control

Example future config:
```yaml
services:
  user:
    versions:
      1.0.0: {}
      2.0.0: {}
  post:
    versions:
      1.0.0:
        dependencies:
          user: "1.0.0"
      2.0.0:
        dependencies:
          user: "2.0.0"
```

## Key Differences Between V1 and V2

| Aspect | V1 | V2 |
|--------|----|----|
| Search capability | ❌ | ✅ searchUsers method |
| Method count | 5 | 6 |
| Backward compatible | N/A | ✅ (all v1 methods unchanged) |
| Auth requirements | Same as v1 | Same as v1 + searchUsers needs auth |

## Implementation Details

Both services:
- Are plain TypeScript classes with async methods
- Use the same `startService()` factory to register
- Pass `{ version: 'X.Y.Z' }` as options to register their version
- Implement the same interface (v2 extends v1's functionality)
- Run on the same gateway simultaneously
