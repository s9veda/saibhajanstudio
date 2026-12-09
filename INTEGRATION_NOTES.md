# SaiCommons Integration Notes

## Current Status

The project has been set up with the following infrastructure for saicommons integration:

### Services Created
1. **src/services/saicommons.ts** - API client for saicommons endpoints
   - Manages token storage (platform-aware: sessionStorage for web, SecureStore for native)
   - Provides typed interfaces for SaiCommonsUser, SaiCommonsCenter
   - Implements error handling with SaiCommonsApiError class
   - API methods: users(), saveUser(), deleteUser(), centers(), session(), genders()

2. **src/context/AuthContext.tsx** - Cross-platform auth context
   - Wraps saicommons authentication
   - Handles token lifecycle (login, logout, refresh)
   - Platform-aware token storage
   - Provides useAuth() hook for components

### Web Components
- **src/web/components/ProfileDrawer.tsx** - Already exists with singer-based auth
- **src/web/contexts/AuthContext.tsx** - Existing singer-based context

### Current Architecture

The app currently uses a **local singer-based authentication system** (Turso database):
- src/web/lib/singers.ts handles singer session management
- src/web/contexts/AuthContext.tsx manages authentication state
- ProfileDrawer displays singer account information

### Options for saicommons Integration

**Option A: Parallel Systems (Recommended for gradual migration)**
- Keep existing singer system for Turso database
- Add saicommons context separately at root level
- Use saicommons for user management (profile, permissions)
- Use singers for session/performance tracking in Turso

**Option B: Full Migration (Breaking change)**
- Replace singer authentication with saicommons users
- Use saicommons for all user data
- Remove singer-based auth system
- Requires updating all dependent components

### API Endpoints

**Singers Endpoint (src/api/routes/singers.ts)**
- Currently uses local Turso database
- Could delegate to saicommons users endpoint:
  ```
  - GET /v1/admin/users → saicommons users API
  - POST/PUT/DELETE operations → saicommons users API
  ```
- Decision: Keep local singers table for Turso-specific data, or migrate to saicommons?

### Next Steps

1. **Determine Integration Strategy**
   - Decide between Option A (parallel) or Option B (full migration)
   - Consider backward compatibility and data migration needs

2. **Update App Root**
   - Add AuthProvider to App.tsx or Expo Router root layout
   - Choose which auth system to use (singer-based or saicommons)

3. **Configure Environment Variables**
   - Set EXPO_PUBLIC_SAICOMMONS_API_URL
   - Set EXPO_PUBLIC_SAICOMMONS_API_KEY
   - Add these to .env files for local development and EAS builds

4. **Create Shared ProfileDrawer**
   - Wrapper component that works across web, iOS, Android
   - Integrates with saicommons drawer package
   - Handles both authentication systems

5. **Update Singers Endpoint (if Option B)**
   - Modify src/api/routes/singers.ts to call saicommons API
   - Remove local Turso queries
   - Add saicommons API key/URL to env.ts

### Files to Update

- [ ] src/App.tsx - Add context providers
- [ ] src/app.json - Add env vars if using EAS
- [ ] env/.dev.vars, env/.prod.vars - Add saicommons credentials
- [ ] src/api/env.ts - Add SAICOMMONS_API_URL, SAICOMMONS_API_KEY
- [ ] src/api/routes/singers.ts - Optional: delegate to saicommons
- [ ] src/services/saicommons.ts - Already created, ready to use
- [ ] src/context/AuthContext.tsx - Already created, ready to use

### Vendor Package

The @saicommons/drawer package (v0.1.1-localization-v2) is installed via:
```json
"@saicommons/drawer": "file:vendor/saicommons-drawer-0.1.1-localization-v2.tgz"
```

This provides:
- ProfileDrawer component with localization support
- Token management utilities
- Drawer API client configuration
