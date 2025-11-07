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
