// Initialize the transport and RPC client
let transport;
let gateway;
let currentProfile = 'default';

async function loadAvailableProfiles() {
    try {
        const response = await fetch('http://localhost:4001/api/profiles');
        const data = await response.json();
        
        currentProfile = data.currentProfile;
        const profileSelect = document.getElementById('profileSelect');
        const profileInfo = document.getElementById('profileInfo');
        
        profileSelect.innerHTML = '';
        data.profiles.forEach(profile => {
            const option = document.createElement('option');
            option.value = profile.name;
            option.textContent = profile.description;
            if (profile.name === data.currentProfile) {
                option.selected = true;
            }
            profileSelect.appendChild(option);
        });
        
        if (profileInfo) {
            profileInfo.textContent = `Current: ${data.currentProfile}`;
        }
        
        // Show/hide search box based on profile
        const searchBox = document.getElementById('searchBox');
        if (searchBox) {
            searchBox.style.display = data.currentProfile === 'v2' ? 'flex' : 'none';
        }
        
        console.log('Loaded profiles:', data);
    } catch (error) {
        console.error('Failed to load profiles:', error);
        const profileSelect = document.getElementById('profileSelect');
        profileSelect.innerHTML = '<option value="">Failed to load profiles</option>';
    }
}

async function switchProfile() {
    const profileSelect = document.getElementById('profileSelect');
    const newProfile = profileSelect.value;
    
    if (!newProfile) return;
    
    try {
        const response = await fetch('http://localhost:4001/api/profiles/switch', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ profile: newProfile })
        });
        
        const data = await response.json();
        if (data.success) {
            currentProfile = newProfile;
            const profileInfo = document.getElementById('profileInfo');
            if (profileInfo) {
                profileInfo.textContent = `Current: ${newProfile}`;
            }
            console.log(`Switched to profile: ${newProfile}`);
            
            // Show/hide search box based on profile
            const searchBox = document.getElementById('searchBox');
            if (searchBox) {
                searchBox.style.display = newProfile === 'v2' ? 'flex' : 'none';
            }
            
            // Clear search and reload users to reflect any service changes
            const searchInput = document.getElementById('searchInput');
            if (searchInput) {
                searchInput.value = '';
            }
            allUsers = [];
            loadUsers();
        } else {
            showError('Failed to switch profile: ' + data.error);
        }
    } catch (error) {
        console.error('Error switching profile:', error);
        showError('Error switching profile: ' + error.message);
    }
}

async function initializeClient() {
    try {
        const BinaryWebSocketRpcTransport = window['tsMesh-transports'] && window['tsMesh-transports'].BinaryWebSocketRpcTransport;
        const RetryMiddleware = window['tsMesh-runtime'] && window['tsMesh-runtime'].RetryMiddleware;
        const AuthTokenMiddleware = window['tsMesh-runtime'] && window['tsMesh-runtime'].AuthTokenMiddleware;
        const MiddlewareTransport = window['tsMesh-runtime'] && window['tsMesh-runtime'].MiddlewareTransport;
        const setAuthContext = window['tsMesh-runtime'] && window['tsMesh-runtime'].setAuthContext;

        if (!BinaryWebSocketRpcTransport || !RetryMiddleware || !MiddlewareTransport) {
            throw new Error('Failed to load tsMesh packages. Bundles may not have loaded correctly.');
        }

        // Create a websocket transport and wrap it with the runtime middleware stack
        const baseTransport = new BinaryWebSocketRpcTransport('ws://localhost:4000');
        // ensure connection for transports that expose connect()
        if (typeof baseTransport.connect === 'function') await baseTransport.connect();

        // MiddlewareTransport accepts a base transport and an array of middleware instances
        // AuthTokenMiddleware automatically attaches auth tokens to all requests
        const middlewares = [new RetryMiddleware(3, 200, 5000)];
        if (AuthTokenMiddleware) {
            middlewares.unshift(new AuthTokenMiddleware());
        }
        transport = new MiddlewareTransport(baseTransport, middlewares);
        // gateway variable isn't required for the dynamic proxy-based code; keep it for compatibility
        gateway = transport;
        
        updateStatus('connected');
        
        // Display logged-in user info and set auth context
        const username = localStorage.getItem('username');
        if (username) {
            const userInfoEl = document.getElementById('userInfo');
            if (userInfoEl) {
                const roles = JSON.parse(localStorage.getItem('roles') || '[]');
                userInfoEl.textContent = `👤 ${username} (${roles.join(', ')})`;
            }
            
            // Set auth context for subsequent requests
            if (setAuthContext) {
                setAuthContext({
                    userId: localStorage.getItem('userId'),
                    username: username,
                    roles: JSON.parse(localStorage.getItem('roles') || '[]')
                });
            }
        }
        
        // Load available profiles from gateway
        await loadAvailableProfiles();
        
        console.log('Connected to tsMesh gateway');
    } catch (error) {
        console.error('Failed to initialize client:', error);
        updateStatus('disconnected');
        showError('Failed to connect to tsMesh gateway: ' + error.message);
    }
}

// Create a dynamic service proxy for RPC calls
// The gateway will handle version routing based on its YAML configuration
function createServiceProxy(transport, serviceName) {
    return new Proxy({}, {
        get: (target, method) => {
            return async (params) => {
                const methodName = `${serviceName}.${method}`;
                
                // Include auth token if available
                const authToken = localStorage.getItem('authToken');
                const requestParams = { ...params };
                if (authToken) {
                    requestParams._auth = authToken;
                }
                
                const request = {
                    jsonrpc: '2.0',
                    method: methodName,
                    params: requestParams,
                    id: Math.random()
                };
                
                try {
                    const response = await transport.call(request);
                    if (response?.error) {
                        throw new Error(response.error.message || 'RPC error');
                    }
                    return response?.result;
                } catch (error) {
                    console.error(`Error calling ${methodName}:`, error);
                    throw error;
                }
            };
        }
    });
}

// UI State
let selectedUser = null;
let allUsers = [];
let allPosts = [];
let selectedCommentAuthor = null;

// Search users (v2 only)
async function searchUsers() {
    const searchInput = document.getElementById('searchInput');
    const query = searchInput.value.trim();
    
    if (!query) {
        // If search is empty, reload all users
        loadUsers();
        return;
    }
    
    try {
        const userService = createServiceProxy(transport, 'user');
        
        // Try to use searchUsers method (v2 has this)
        try {
            allUsers = await userService.searchUsers({ query });
        } catch (error) {
            // Fallback: if searchUsers doesn't exist, do client-side filtering (v1)
            console.log('searchUsers not available, filtering client-side');
            const allUsersList = await userService.listAll({});
            const queryLower = query.toLowerCase();
            allUsers = allUsersList.filter(u => 
                u.name.toLowerCase().includes(queryLower) ||
                u.email.toLowerCase().includes(queryLower) ||
                u.username.toLowerCase().includes(queryLower)
            );
        }
        
        // Render the filtered list
        renderUserList();
    } catch (error) {
        console.error('Error searching users:', error);
        showError('Search failed: ' + error.message);
    }
}

// Clear search
function clearSearch() {
    const searchInput = document.getElementById('searchInput');
    searchInput.value = '';
    loadUsers();
}

// Update connection status
function updateStatus(status) {
    const badge = document.getElementById('statusBadge');
    if (badge) {
        badge.textContent = status === 'connected' ? '🟢 Connected' : '🔴 Disconnected';
        badge.className = `status-badge ${status === 'connected' ? 'connected' : 'disconnected'}`;
    }
}

// Show error messages
function showError(message) {
    const errorBox = document.getElementById('errorBox');
    if (errorBox) {
        errorBox.textContent = message;
        errorBox.style.display = 'block';
        setTimeout(() => {
            errorBox.style.display = 'none';
        }, 5000);
    }
}

// Render user list (extracted from loadUsers)
function renderUserList() {
    const userList = document.getElementById('usersList');
    const authorSelect = document.getElementById('authorSelect');
    
    userList.innerHTML = '';
    authorSelect.innerHTML = '<option value="">Select a user...</option>';
    
    if (allUsers.length === 0) {
        userList.innerHTML = '<li class="empty-state"><p>No users found</p></li>';
        return;
    }
    
    allUsers.forEach((user) => {
        // Add to user list
        const li = document.createElement('li');
        li.className = 'user-item';
        li.dataset.userId = user.id;
        
        li.innerHTML = `
            <div class="user-name">${user.name}</div>
            <div class="user-email">${user.email}</div>
        `;
        
        li.addEventListener('click', () => selectUser(user, li));
        userList.appendChild(li);
        
        // Add to author select
        const option = document.createElement('option');
        option.value = user.id;
        option.textContent = user.name;
        authorSelect.appendChild(option);
    });
}

// Load and display all users
async function loadUsers() {
    try {
        const userService = createServiceProxy(transport, 'user');
        allUsers = await userService.listAll({});
        
        const userList = document.getElementById('usersList');
        const authorSelect = document.getElementById('authorSelect');
        
        userList.innerHTML = '';
        authorSelect.innerHTML = '<option value="">Select a user...</option>';
        
        allUsers.forEach((user) => {
            // Add to user list
            const li = document.createElement('li');
            li.className = 'user-item';
            li.dataset.userId = user.id;
            
            li.innerHTML = `
                <div class="user-name">${user.name}</div>
                <div class="user-email">${user.email}</div>
            `;
            
            li.addEventListener('click', () => selectUser(user, li));
            userList.appendChild(li);
            
            // Add to author select
            const option = document.createElement('option');
            option.value = user.id;
            option.textContent = user.name;
            authorSelect.appendChild(option);
        });
        
        // Auto-select the first user
        if (allUsers.length > 0) {
            const firstUser = allUsers[0];
            selectedUser = firstUser;
            const firstUserLi = userList.querySelector('.user-item');
            if (firstUserLi) {
                firstUserLi.classList.add('active');
            }
            await loadPosts();
        }
    } catch (error) {
        console.error('Error loading users:', error);
        showError('Failed to load users: ' + error.message);
    }
}

// Handle user selection
function selectUser(user, userElement) {
    selectedUser = user;
    
    const userItems = document.querySelectorAll('.user-item');
    userItems.forEach(item => {
        item.classList.remove('active');
    });
    
    if (userElement) {
        userElement.classList.add('active');
    }
    
    loadPosts();
}

// Load and display posts
async function loadPosts() {
    try {
        const postService = createServiceProxy(transport, 'post');
        
        if (selectedUser) {
            allPosts = await postService.getByUserId({ userId: selectedUser.id });
        } else {
            allPosts = [];
        }
        
        await renderFeed();
    } catch (error) {
        console.error('Error loading posts:', error);
        showError('Failed to load posts: ' + error.message);
    }
}

// Render the feed
async function renderFeed() {
    const container = document.getElementById('postsFeed');
    container.innerHTML = '';
    
    if (!selectedUser) {
        container.innerHTML = '<div class="empty-state"><p>Select a user to view their posts</p></div>';
        return;
    }
    
    if (allPosts.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>No posts yet</p></div>';
        return;
    }
    
    for (const post of allPosts) {
        const postDiv = document.createElement('div');
        postDiv.className = 'post';
        
        // Get the user for this post
        const userService = createServiceProxy(transport, 'user');
        const author = await userService.getById({ id: post.userId });
        
        const commentService = createServiceProxy(transport, 'comment');
        const comments = await commentService.getByPostId({ postId: post.id });
        
        // Fetch author info for each comment
        const enrichedComments = await Promise.all(comments.map(async (comment) => {
            const commentAuthor = await userService.getById({ id: comment.userId });
            return { ...comment, author: commentAuthor };
        }));
        
        postDiv.innerHTML = `
            <div class="post-header">
                <div>
                    <div class="post-author">${author?.name || 'Unknown'}</div>
                    <div class="post-user-email">${author?.email || 'unknown@example.com'}</div>
                </div>
            </div>
            <div class="post-title">${post.title}</div>
            <div class="post-content">${post.content}</div>
            <div class="post-meta">Posted on ${new Date(post.createdAt).toLocaleDateString()}</div>
            
            <div class="comments-section">
                <div class="comments-header">💬 Comments (${enrichedComments.length})</div>
                <div class="comments-list">
                    ${enrichedComments.map(comment => `
                        <div class="comment">
                            <div class="comment-author">${comment.author?.name || 'Unknown'}:</div>
                            <div class="comment-text">${comment.content}</div>
                        </div>
                    `).join('')}
                </div>
                
                <div class="add-comment" data-post-id="${post.id}">
                    <select class="comment-author-select" onchange="selectCommentAuthor(this.value)">
                        <option value="">Select author...</option>
                        ${allUsers.map(user => `<option value="${user.id}">${user.name}</option>`).join('')}
                    </select>
                    <input type="text" class="comment-text-input" placeholder="Add a comment...">
                    <button class="add-comment-btn">Comment</button>
                </div>
            </div>
        `;
        
        container.appendChild(postDiv);
        
        // Attach event listener to the comment button
        const commentBtn = postDiv.querySelector('.add-comment-btn');
        if (commentBtn) {
            const postId = postDiv.querySelector('.add-comment').dataset.postId;
            commentBtn.addEventListener('click', () => addComment(postId));
        }
    }
}

// Handle comment author selection
function selectCommentAuthor(userId) {
    selectedCommentAuthor = userId;
}

// Publish a new post
async function publishPost() {
    const authorSelect = document.getElementById('authorSelect');
    const titleInput = document.getElementById('postTitle');
    const contentInput = document.getElementById('postContent');
    const userId = authorSelect.value;
    
    if (!userId) {
        showError('Please select a user');
        return;
    }
    
    if (!titleInput.value.trim() || !contentInput.value.trim()) {
        showError('Please fill in title and content');
        return;
    }
    
    try {
        const postService = createServiceProxy(transport, 'post');
        await postService.create({
            userId: parseInt(userId),
            title: titleInput.value,
            content: contentInput.value
        });
        
        titleInput.value = '';
        contentInput.value = '';
        
        // Refresh the selected user's posts
        const selectedUserId = authorSelect.value;
        const user = allUsers.find(u => u.id === selectedUserId);
        if (user) {
            selectedUser = user;
            loadPosts();
        }
    } catch (error) {
        console.error('Error creating post:', error);
        showError('Failed to create post: ' + error.message);
    }
}

// Add a comment to a post
async function addComment(postId) {
    const addCommentDiv = document.querySelector(`.add-comment[data-post-id="${postId}"]`);
    
    if (!addCommentDiv) {
        showError('Comment input not found');
        return;
    }
    
    const textInput = addCommentDiv.querySelector('.comment-text-input');
    const authorSelect = addCommentDiv.querySelector('.comment-author-select');
    const authorId = authorSelect.value;
    const content = textInput.value.trim();
    
    if (!authorId) {
        showError('Please select an author for the comment');
        return;
    }
    
    if (!content) {
        showError('Please enter comment text');
        return;
    }
    
    try {
        const commentService = createServiceProxy(transport, 'comment');
        await commentService.create({
            postId: parseInt(postId),
            userId: parseInt(authorId),
            content: content
        });
        
        textInput.value = '';
        authorSelect.value = '';
        
        await loadPosts();
    } catch (error) {
        console.error('Error creating comment:', error);
        showError('Failed to create comment: ' + error.message);
    }
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', async () => {
    await initializeClient();
    loadUsers();
});

// Telemetry history for charts (keep last 20 samples)
let telemetryHistory = [];
let requestsChart = null;
let latencyChart = null;
let serviceComparisonChart = null;  // Multi-service comparison
let telemetryListener = null;  // Stores the streaming interval
let telemetryUIInitialized = false;  // Track if UI has been rendered
let serviceMetricsHistory = {};  // Track metrics by service over time

// Initial load with full UI rendering
async function loadTelemetry() {
    try {
        const request = {
            jsonrpc: '2.0',
            method: 'telemetry.getMetrics',
            params: {},
            id: Math.random()
        };
        const response = await transport.call(request);
        renderTelemetryUI(response?.result);
        telemetryUIInitialized = true;
    } catch (error) {
        console.error('Error loading telemetry:', error);
        const telemetryContent = document.getElementById('telemetryContent');
        telemetryContent.innerHTML = '<div class="error-box">Failed to load telemetry data: ' + error.message + '</div>';
    }
}

let telemetryPollCounter = 0;  // Debug counter
let previousServiceTotals = {};  // Track previous totals to calculate deltas for 10-sec windows

// Listen to telemetry updates via streaming (instead of polling)
async function streamTelemetry() {
    try {
        console.log('Starting telemetry stream...');
        
        // Initial load to render the UI
        const initialRequest = {
            jsonrpc: '2.0',
            method: 'telemetry.getMetrics',
            params: {},
            id: Math.random()
        };
        console.log('📡 Sending initial telemetry request:', initialRequest);
        const initialResponse = await transport.call(initialRequest);
        console.log('✅ Initial telemetry response:', initialResponse);
        console.log('✅ Initial telemetry result:', initialResponse?.result);
        if (!initialResponse?.result) {
            console.warn('⚠️ No telemetry data in response! Full response:', initialResponse);
        }
        renderTelemetryUI(initialResponse?.result);
        telemetryUIInitialized = true;
        
        // Poll for updates every 1 second (just update values, don't re-render)
        telemetryListener = setInterval(async () => {
            telemetryPollCounter++;
            console.log(`⏱️  POLL #${telemetryPollCounter} at`, new Date().toLocaleTimeString());
            try {
                const request = {
                    jsonrpc: '2.0',
                    method: 'telemetry.getMetrics',
                    params: {},
                    id: Math.random()
                };
                const response = await transport.call(request);
                console.log('📊 Poll response at', new Date().toLocaleTimeString(), ':', response?.result);
                // Only update chart and values, don't re-render the whole UI
                updateTelemetryValues(response?.result);
            } catch (error) {
                console.error('Error fetching telemetry stream:', error);
            }
        }, 1000);
        
    } catch (error) {
        console.error('❌ Failed to stream telemetry:', error);
        console.error('Stack trace:', error.stack);
        loadTelemetry();
    }
}

// Stop listening to telemetry stream
function stopTelemetryStream() {
    if (telemetryListener) {
        clearInterval(telemetryListener);
        telemetryListener = null;
    }
}

// Render the full telemetry UI (only called once or on initial load)
function renderTelemetryUI(telemetryData) {
    try {
        console.log('Telemetry data received from telemetry.getMetrics:', telemetryData);
        
        // Convert ServiceMetricsSnapshot objects to flat metrics
        const flatMetrics = {};
        if (telemetryData && typeof telemetryData === 'object') {
            for (const key in telemetryData) {
                const snapshot = telemetryData[key];
                // Skip telemetry service itself
                if (snapshot && snapshot.serviceName === 'telemetry') {
                    continue;
                }
                if (snapshot && snapshot.metrics && typeof snapshot.metrics === 'object') {
                    Object.assign(flatMetrics, snapshot.metrics);
                }
            }
        }
        
        // Also fetch all registered services from gateway to show active services
        // This ensures we show all services even if they haven't reported metrics yet
        fetch('http://localhost:4001/api/registry')
            .then(res => res.json())
            .then(registry => {
                console.log('📋 Registry response:', registry);
                // Create a set of active services from the registry
                const activeServices = new Set();
                if (registry && registry.services) {
                    registry.services.forEach(svc => {
                        // Skip telemetry service
                        if (svc.name === 'telemetry') {
                            return;
                        }
                        const key = svc.version ? `${svc.name}@${svc.version}` : svc.name;
                        activeServices.add(key);
                        console.log(`  Added service: ${key}`);
                    });
                }
                console.log(`📊 Found ${activeServices.size} active services`);
                
                // Add placeholders for active services with no metrics yet
                if (activeServices.size > 0) {
                    activeServices.forEach(key => {
                        if (!flatMetrics[key]) {
                            // Create empty placeholder for this service
                            const [serviceName, version] = key.includes('@') ? key.split('@') : [key, undefined];
                            flatMetrics[key] = {
                                serviceName,
                                version: version,
                                method: 'N/A',
                                totalRequests: 0,
                                successfulRequests: 0,
                                failedRequests: 0,
                                totalDuration: 0,
                                minDuration: 0,
                                maxDuration: 0,
                                lastRequestAt: new Date().toISOString()
                            };
                        }
                        
                        // Initialize service metrics history with this service
                        const serviceKey = key;
                        if (!serviceMetricsHistory[serviceKey]) {
                            serviceMetricsHistory[serviceKey] = [];
                        }
                    });
                }
                
                renderTelemetryMetrics(flatMetrics);
            })
            .catch(err => {
                console.warn('❌ Could not fetch registry, showing only telemetry metrics:', err);
                renderTelemetryMetrics(flatMetrics);
            });
    } catch (error) {
        console.error('❌ Error loading telemetry:', error);
        const telemetryContent = document.getElementById('telemetryContent');
        telemetryContent.innerHTML = '<div class="error-box">Failed to load telemetry data: ' + error.message + '</div>';
    }
}

// Separate function to render the metrics display
function renderTelemetryMetrics(flatMetrics) {
    try {
        console.log('📈 renderTelemetryMetrics called with flatMetrics:', flatMetrics);
        
        // Add current snapshot to history for charts
        const timestamp = new Date().toLocaleTimeString();
        const snapshot = {
            timestamp,
            totalRequests: 0,
            totalDuration: 0,
            methodCount: 0
        };
        
        for (const key in flatMetrics) {
            const metrics = flatMetrics[key];
            if (metrics && typeof metrics.totalRequests === 'number') {
                snapshot.totalRequests += metrics.totalRequests;
                snapshot.totalDuration += metrics.totalDuration || 0;
                snapshot.methodCount++;
            }
        }
        
        telemetryHistory.push(snapshot);
        if (telemetryHistory.length > 20) {
            telemetryHistory.shift();
        }
        
        updateCharts();
        
        const telemetryContent = document.getElementById('telemetryContent');
        
        if (!flatMetrics || Object.keys(flatMetrics).length === 0) {
            telemetryContent.innerHTML = '<div class="empty-state"><p>No telemetry data available yet. Make some RPC calls to see metrics.</p></div>';
            console.log('No telemetry data available');
        } else {
            // Group metrics by service@version
            const serviceGroups = {};
            const allKeys = Object.keys(flatMetrics).sort();
            
            for (const key of allKeys) {
                const metrics = flatMetrics[key];
                if (!metrics || typeof metrics.totalRequests !== 'number') {
                    console.warn(`Invalid metrics for ${key}:`, metrics);
                    continue;
                }
                
                const serviceKey = metrics.version 
                    ? `${metrics.serviceName}@${metrics.version}`
                    : metrics.serviceName;
                
                if (!serviceGroups[serviceKey]) {
                    serviceGroups[serviceKey] = {
                        serviceName: metrics.serviceName,
                        version: metrics.version,
                        methods: []
                    };
                }
                
                serviceGroups[serviceKey].methods.push({
                    method: metrics.method,
                    metrics: metrics,
                    key: key
                });
            }
            
            let html = '<div class="telemetry-display-inner">';
            
            Object.keys(serviceGroups).sort().forEach(serviceKey => {
                const group = serviceGroups[serviceKey];
                // Skip telemetry service from UI
                if (group.serviceName === 'telemetry') {
                    return;
                }
                
                const expandId = `expand-${serviceKey}`;
                
                let totalRequests = 0;
                let totalSuccessful = 0;
                let totalFailed = 0;
                let totalDuration = 0;
                
                group.methods.forEach(m => {
                    totalRequests += m.metrics.totalRequests;
                    totalSuccessful += m.metrics.successfulRequests;
                    totalFailed += m.metrics.failedRequests;
                    totalDuration += m.metrics.totalDuration;
                });
                
                const successRate = totalRequests > 0 
                    ? ((totalSuccessful / totalRequests) * 100).toFixed(1)
                    : 0;
                
                const avgDuration = totalRequests > 0
                    ? (totalDuration / totalRequests).toFixed(2)
                    : 0;
                
                html += '<div class="telemetry-service-group">';
                html += `<div class="service-header" onclick="toggleServiceExpand('${expandId}')">`;
                html += `  <span class="expand-icon">▶</span>`;
                html += `  <h3>${group.serviceName}${group.version ? ` v${group.version}` : ''}</h3>`;
                html += `  <span class="service-summary">${group.methods.length} method${group.methods.length !== 1 ? 's' : ''} • <span data-key="${serviceKey}-requests">${totalRequests}</span> requests</span>`;
                html += `</div>`;
                
                html += `<div id="${expandId}" class="service-methods" style="display: none;">`;
                
                group.methods.sort((a, b) => a.method.localeCompare(b.method)).forEach(methodData => {
                    const m = methodData.metrics;
                    const methodSuccessRate = m.totalRequests > 0 
                        ? ((m.successfulRequests / m.totalRequests) * 100).toFixed(1)
                        : 0;
                    
                    const methodAvgDuration = m.totalRequests > 0
                        ? (m.totalDuration / m.totalRequests).toFixed(2)
                        : 0;
                    
                    html += '<div class="telemetry-method-card">';
                    html += `  <div class="method-header">`;
                    html += `    <code style="font-weight: 600; color: #333;">${m.method}</code>`;
                    html += `    <span class="method-stats"><span data-key="${serviceKey}.${m.method}-requests">${m.totalRequests}</span> req • <span data-key="${serviceKey}.${m.method}-successRate">${methodSuccessRate}</span>% success</span>`;
                    html += `  </div>`;
                    
                    html += `  <div class="method-stats-grid">`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Requests</span>`;
                    html += `      <span class="value" data-key="${serviceKey}.${m.method}-totalRequests">${m.totalRequests}</span>`;
                    html += `    </div>`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Success</span>`;
                    html += `      <span class="value" style="color: #4caf50;" data-key="${serviceKey}.${m.method}-successful">${m.successfulRequests}</span>`;
                    html += `    </div>`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Failed</span>`;
                    html += `      <span class="value" style="color: ${m.failedRequests > 0 ? '#f44336' : '#999'};" data-key="${serviceKey}.${m.method}-failed">${m.failedRequests}</span>`;
                    html += `    </div>`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Success Rate</span>`;
                    html += `      <span class="value" style="color: ${methodSuccessRate >= 95 ? '#4caf50' : methodSuccessRate >= 80 ? '#ff9800' : '#f44336'};" data-key="${serviceKey}.${m.method}-successRate">${methodSuccessRate}%</span>`;
                    html += `    </div>`;
                    
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Avg Duration</span>`;
                    html += `      <span class="value" data-key="${serviceKey}.${m.method}-avgDuration">${methodAvgDuration}ms</span>`;
                    html += `    </div>`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Min Duration</span>`;
                    html += `      <span class="value" style="color: #2196f3;">${m.minDuration}ms</span>`;
                    html += `    </div>`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Max Duration</span>`;
                    html += `      <span class="value" style="color: #ff5722;">${m.maxDuration}ms</span>`;
                    html += `    </div>`;
                    html += `    <div class="method-stat">`;
                    html += `      <span class="label">Total Duration</span>`;
                    html += `      <span class="value" data-key="${serviceKey}.${m.method}-totalDuration">${m.totalDuration}ms</span>`;
                    html += `    </div>`;
                    html += `  </div>`;
                    
                    html += `  <div class="method-footer">`;
                    html += `    <small>Last request: ${new Date(m.lastRequestAt).toLocaleString()}</small>`;
                    html += `  </div>`;
                    html += '</div>';
                });
                
                html += '</div>';
                html += '</div>';
            });
            
            html += '</div>';
            telemetryContent.innerHTML = html;
        }
    } catch (error) {
        console.error('Error loading telemetry:', error);
        const telemetryContent = document.getElementById('telemetryContent');
        telemetryContent.innerHTML = '<div class="error-box">Failed to load telemetry data: ' + error.message + '</div>';
    }
}

// Update only the telemetry metric values (no full re-render)
function updateTelemetryValues(telemetryData) {
    try {
        console.log('🔄 updateTelemetryValues called, telemetryHistory length before:', telemetryHistory.length);
        
        const flatMetrics = {};
        if (telemetryData && typeof telemetryData === 'object') {
            for (const key in telemetryData) {
                const snapshot = telemetryData[key];
                if (snapshot && snapshot.metrics && typeof snapshot.metrics === 'object') {
                    Object.assign(flatMetrics, snapshot.metrics);
                }
            }
        }
        
        // Update chart history
        const timestamp = new Date().toLocaleTimeString();
        const snapshot = {
            timestamp,
            totalRequests: 0,
            totalDuration: 0,
            methodCount: 0
        };
        
        // Calculate totals for this window (we'll do this after calculating service-level deltas)
        // For now, we'll update it below after we have the per-window service counts
        let windowTotalRequests = 0;
        let windowTotalDuration = 0;
        let windowMethodCount = 0;
        
        for (const key in flatMetrics) {
            const metrics = flatMetrics[key];

            if (metrics && typeof metrics.totalRequests === 'number') {
                windowTotalRequests += metrics.totalRequests;
                windowTotalDuration += metrics.totalDuration || 0;
                windowMethodCount++;
            }
        }
        
        // Track service-level request counts for comparison chart
        // Include ALL registered services, not just those with metrics
        const serviceRequestCounts = {};
        
        // First, initialize with 0 for all known services
        for (const serviceKey in serviceMetricsHistory) {
            serviceRequestCounts[serviceKey] = 0;
        }
        
        // Group metrics by service and aggregate request counts
        const serviceTotals = {};
        for (const key in flatMetrics) {
            const metrics = flatMetrics[key];
            if (!metrics || typeof metrics.totalRequests !== 'number') continue;
            
            // Skip telemetry service from charts
            if (metrics.serviceName === 'telemetry') continue;
            
            const serviceKey = metrics.version 
                ? `${metrics.serviceName}@${metrics.version}`
                : metrics.serviceName;
            
            if (!serviceTotals[serviceKey]) {
                serviceTotals[serviceKey] = 0;
            }
            serviceTotals[serviceKey] += metrics.totalRequests;
            console.log(`Aggregating: key=${key}, serviceKey=${serviceKey}, requests=${metrics.totalRequests}, total=${serviceTotals[serviceKey]}`);
        }
        
        // Check if this is the first poll (previousServiceTotals is empty)
        const isFirstPoll = Object.keys(previousServiceTotals).length === 0;
        
        // Calculate per-window counts (delta since last poll)
        // This gives us requests in THIS 10-second window, not cumulative
        let windowTotalFromServices = 0;
        for (const [serviceKey, currentTotal] of Object.entries(serviceTotals)) {
            const previousTotal = previousServiceTotals[serviceKey] || 0;
            const windowCount = Math.max(0, currentTotal - previousTotal);  // Requests in this window only
            serviceRequestCounts[serviceKey] = windowCount;
            windowTotalFromServices += windowCount;
            console.log(`📊 Window count for ${serviceKey}: current=${currentTotal}, previous=${previousTotal}, window=${windowCount}`);
        }
        
        // Update previous totals for next window
        previousServiceTotals = { ...serviceTotals };
        
        // If this is the first poll, DON'T add to charts yet - just initialize previousServiceTotals
        if (isFirstPoll) {
            console.log('⏭️  First poll - initializing baseline, skipping chart update');
            // Still initialize service history though
            for (const [serviceKey, count] of Object.entries(serviceRequestCounts)) {
                if (!serviceMetricsHistory[serviceKey]) {
                    serviceMetricsHistory[serviceKey] = [];
                }
                // Don't add to history on first poll - just initialize
            }
            return;  // Skip chart updates on first poll
        }
        
        // Only add to chart if NOT first poll
        snapshot.totalRequests = windowTotalFromServices;
        snapshot.totalDuration = windowTotalDuration;
        snapshot.methodCount = windowMethodCount;
        
        telemetryHistory.push(snapshot);
        if (telemetryHistory.length > 20) {
            telemetryHistory.shift();
        }
        console.log('📈 Snapshot added! telemetryHistory length after:', telemetryHistory.length, 'Total requests in THIS window:', snapshot.totalRequests);
        
        updateCharts();
        
        // Update service metrics history
        for (const [serviceKey, count] of Object.entries(serviceRequestCounts)) {
            if (!serviceMetricsHistory[serviceKey]) {
                serviceMetricsHistory[serviceKey] = [];
            }
            serviceMetricsHistory[serviceKey].push(count);
            console.log(`📊 Service ${serviceKey}: added ${count} requests (total history: ${serviceMetricsHistory[serviceKey].length})`);
            
            // Keep only last 20 samples
            if (serviceMetricsHistory[serviceKey].length > 20) {
                serviceMetricsHistory[serviceKey].shift();
            }
        }
        
        // Update only the metric values, not the structure
        const serviceGroups = {};
        for (const key in flatMetrics) {
            const metrics = flatMetrics[key];
            if (!metrics || typeof metrics.totalRequests !== 'number') continue;
            
            const serviceKey = metrics.version 
                ? `${metrics.serviceName}@${metrics.version}`
                : metrics.serviceName;
            
            if (!serviceGroups[serviceKey]) {
                serviceGroups[serviceKey] = { metrics: [] };
            }
            
            const methodSuccessRate = metrics.totalRequests > 0 
                ? ((metrics.successfulRequests / metrics.totalRequests) * 100).toFixed(1)
                : 0;
            
            const methodAvgDuration = metrics.totalRequests > 0
                ? (metrics.totalDuration / metrics.totalRequests).toFixed(2)
                : 0;
            
            serviceGroups[serviceKey].metrics.push({
                serviceKey,
                method: metrics.method,
                totalRequests: metrics.totalRequests,
                successfulRequests: metrics.successfulRequests,
                failedRequests: metrics.failedRequests,
                successRate: methodSuccessRate,
                avgDuration: methodAvgDuration,
                totalDuration: metrics.totalDuration
            });
        }
        
        // Update DOM elements with data-key attributes
        for (const [serviceKey, group] of Object.entries(serviceGroups)) {
            let totalRequests = 0;
            group.metrics.forEach(m => {
                totalRequests += m.totalRequests;
                
                // Update method-level values
                const reqsElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-requests"]`);
                if (reqsElem) reqsElem.textContent = m.totalRequests;
                
                const successElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-successful"]`);
                if (successElem) successElem.textContent = m.successfulRequests;
                
                const failedElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-failed"]`);
                if (failedElem) failedElem.textContent = m.failedRequests;
                
                const successRateElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-successRate"]`);
                if (successRateElem) successRateElem.textContent = m.successRate;
                
                const avgDurElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-avgDuration"]`);
                if (avgDurElem) avgDurElem.textContent = m.avgDuration + 'ms';
                
                const totalDurElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-totalDuration"]`);
                if (totalDurElem) totalDurElem.textContent = m.totalDuration + 'ms';
                
                const totalReqsElem = document.querySelector(`[data-key="${serviceKey}.${m.method}-totalRequests"]`);
                if (totalReqsElem) totalReqsElem.textContent = m.totalRequests;
            });
            
            // Update service-level requests
            const serviceReqsElem = document.querySelector(`[data-key="${serviceKey}-requests"]`);
            if (serviceReqsElem) serviceReqsElem.textContent = totalRequests;
        }
        
        // Update the multi-service comparison chart with new data
        console.log('🎯 Updating service comparison chart from updateTelemetryValues');
        updateServiceComparisonChart();
        
    } catch (error) {
        console.error('Error updating telemetry values:', error);
    }
}

// Toggle service expansion
function toggleServiceExpand(expandId) {
    const element = document.getElementById(expandId);
    if (element) {
        const isHidden = element.style.display === 'none';
        element.style.display = isHidden ? 'block' : 'none';
        
        // Rotate the expand icon
        const header = element.previousElementSibling;
        if (header) {
            const icon = header.querySelector('.expand-icon');
            if (icon) {
                icon.style.transform = isHidden ? 'rotate(90deg)' : 'rotate(0deg)';
            }
        }
    }
}

function updateCharts() {
    const ctx1 = document.getElementById('requestsChart');
    const ctx2 = document.getElementById('latencyChart');
    
    console.log('🎨 updateCharts called. telemetryHistory length:', telemetryHistory.length, 'ctx1:', ctx1 ? '✅' : '❌', 'ctx2:', ctx2 ? '✅' : '❌');
    
    if (!ctx1 || !ctx2) {
        console.warn('⚠️ Chart elements not found!');
        return;
    }
    
    const labels = telemetryHistory.map(h => h.timestamp);
    const requestsData = telemetryHistory.map(h => h.totalRequests);
    const latencyData = telemetryHistory.map(h => h.totalDuration > 0 ? Math.round(h.totalDuration / h.methodCount) : 0);
    
    console.log('📊 Chart data - labels:', labels.length, 'requests:', requestsData, 'latency:', latencyData);
    
    // If charts exist, just update the data (no rebuild)
    if (requestsChart && latencyChart) {
        console.log('🔄 Updating existing charts...');
        requestsChart.data.labels = labels;
        requestsChart.data.datasets[0].data = requestsData;
        requestsChart.update('none');  // 'none' mode = no animation
        
        latencyChart.data.labels = labels;
        latencyChart.data.datasets[0].data = latencyData;
        latencyChart.update('none');
        console.log('✅ Charts updated');
        return;
    }
    
    // Create requests chart (first time only)
    console.log('🎨 Creating new request chart...');
    requestsChart = new Chart(ctx1, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Total Requests',
                data: requestsData,
                borderColor: '#2196f3',
                backgroundColor: 'rgba(33, 150, 243, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: 4,
                pointBackgroundColor: '#2196f3',
                pointBorderColor: '#fff',
                pointBorderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            animation: false,  // Disable animations on future updates
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        font: { size: 12 }
                    }
                },
                title: {
                    display: true,
                    text: 'Requests Over Time'
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            return Math.round(value);
                        }
                    }
                }
            }
        }
    });
    
    // Create latency chart (first time only)
    latencyChart = new Chart(ctx2, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Avg Latency (ms)',
                data: latencyData,
                borderColor: '#ff9800',
                backgroundColor: 'rgba(255, 152, 0, 0.1)',
                borderWidth: 2,
                fill: true,
                tension: 0.4,
                pointRadius: 4,
                pointBackgroundColor: '#ff9800',
                pointBorderColor: '#fff',
                pointBorderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            animation: false,  // Disable animations on future updates
            plugins: {
                legend: {
                    display: true,
                    labels: {
                        font: { size: 12 }
                    }
                },
                title: {
                    display: true,
                    text: 'Latency Over Time'
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        callback: function(value) {
                            return Math.round(value) + 'ms';
                        }
                    }
                }
            }
        }
    });
    
    // Create or update multi-service comparison chart
    console.log('🎯 About to update service comparison chart');
    // REMOVED - will call this from updateTelemetryValues instead
    // updateServiceComparisonChart();
    console.log('✅ Service comparison chart will be updated separately');
}

// Update the multi-service comparison chart
function updateServiceComparisonChart() {
    const ctx3 = document.getElementById('serviceComparisonChart');
    if (!ctx3) return;
    
    // Build datasets for each service from serviceMetricsHistory
    const labels = telemetryHistory.map(h => h.timestamp);
    const datasets = [];
    const colors = [
        '#2196f3', '#f44336', '#4caf50', '#ff9800', '#9c27b0', 
        '#00bcd4', '#ffeb3b', '#795548', '#607d8b', '#e91e63'
    ];
    let colorIndex = 0;
    
    console.log('Building service comparison chart with serviceMetricsHistory:', serviceMetricsHistory);
    console.log('Available services:', Object.keys(serviceMetricsHistory));
    
    // Create a dataset for each service
    Object.keys(serviceMetricsHistory).sort().forEach(serviceKey => {
        const history = serviceMetricsHistory[serviceKey];
        const data = telemetryHistory.map((_, i) => {
            // Pad history arrays to match telemetryHistory length
            return history && history[i] !== undefined ? history[i] : 0;
        });
        
        const color = colors[colorIndex % colors.length];
        console.log(`Adding dataset for service ${serviceKey}:`, data);
        datasets.push({
            label: serviceKey,
            data: data,
            borderColor: color,
            backgroundColor: color.replace('1', '0.1'),  // Make transparent
            borderWidth: 2,
            fill: false,
            tension: 0.4,
            pointRadius: 3,
            pointBackgroundColor: color,
            pointBorderColor: '#fff',
            pointBorderWidth: 1
        });
        colorIndex++;
    });
    
    // If no data yet, show empty message
    if (datasets.length === 0) {
        datasets.push({
            label: 'No services yet',
            data: [],
            borderColor: '#ccc'
        });
    }
    
    // If chart exists, just update the data
    if (serviceComparisonChart) {
        serviceComparisonChart.data.labels = labels;
        serviceComparisonChart.data.datasets = datasets;
        serviceComparisonChart.update('none');
        return;
    }
    
    // Create the chart (first time only)
    serviceComparisonChart = new Chart(ctx3, {
        type: 'line',
        data: {
            labels: labels,
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            animation: false,
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        font: { size: 11 },
                        padding: 10,
                        usePointStyle: true
                    }
                },
                title: {
                    display: true,
                    text: 'Requests by Service Over Time'
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    title: {
                        display: true,
                        text: 'Request Count'
                    }
                }
            }
        }
    });
}