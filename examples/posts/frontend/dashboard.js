// Global state
let transport = null;
let userService = null;
let postService = null;
let commentService = null;
let isConnected = false;

// Initialize client
async function initializeClient() {
    try {
        console.log('Initializing tsMesh client...');
        
        // Access the global packages (from UMD bundles loaded above)
        const BinaryWebSocketRpcTransport = window['tsMesh-transports'] && window['tsMesh-transports'].BinaryWebSocketRpcTransport;
        const RetryMiddleware = window['tsMesh-runtime'] && window['tsMesh-runtime'].RetryMiddleware;
        const MiddlewareTransport = window['tsMesh-runtime'] && window['tsMesh-runtime'].MiddlewareTransport;
        
        if (!BinaryWebSocketRpcTransport || !RetryMiddleware || !MiddlewareTransport) {
            throw new Error('Failed to load tsMesh packages. Bundles may not have loaded correctly.');
        }
        
        const baseTransport = new BinaryWebSocketRpcTransport('ws://localhost:4000');
        await baseTransport.connect();
        
        transport = new MiddlewareTransport(baseTransport, [
            new RetryMiddleware(10, 500, 10000)
        ]);

        // Create service proxies
        userService = createServiceProxy(transport, 'user');
        postService = createServiceProxy(transport, 'post');
        commentService = createServiceProxy(transport, 'comment');

        isConnected = true;
        updateStatus(true);
        console.log('✓ Connected to gateway');

        // Wait for services to register
        await new Promise(r => setTimeout(r, 1000));
    } catch (error) {
        console.error('Failed to initialize client:', error);
        updateStatus(false);
        showError('Failed to connect to gateway. Make sure the gateway is running on ws://localhost:4000. Error: ' + error.message);
    }
}

// Create a service proxy that handles dynamic RPC calls
function createServiceProxy(transport, serviceName) {
    return new Proxy({}, {
        get: (target, method) => {
            if (typeof method !== 'string') return undefined;
            
            return async (params) => {
                const methodName = `${serviceName}.${method}`;
                
                const request = {
                    jsonrpc: '2.0',
                    method: methodName,
                    params: params || {},
                    id: Math.random()
                };
                
                console.log('Calling RPC method:', methodName, 'with params:', params);
                
                try {
                    const response = await transport.call(request);
                    console.log('RPC Response:', response);
                    
                    if (response && response.error) {
                        throw new Error(`RPC Error calling ${methodName}: ${response.error.message || response.error}`);
                    }
                    
                    return response && response.result !== undefined ? response.result : response;
                } catch (error) {
                    console.error('RPC Call Error:', error);
                    throw error;
                }
            };
        }
    });
}

// Update connection status
function updateStatus(connected) {
    const badge = document.getElementById('statusBadge');
    if (connected) {
        badge.textContent = 'Connected';
        badge.className = 'status-badge connected';
    } else {
        badge.textContent = 'Disconnected';
        badge.className = 'status-badge disconnected';
    }
}

// Format and display output
function displayOutput(elementId, data) {
    const element = document.getElementById(elementId);
    if (typeof data === 'string') {
        element.textContent = data;
    } else {
        element.textContent = JSON.stringify(data, null, 2);
    }
    element.classList.remove('empty');
}

// Show error message
function showError(message) {
    alert('Error: ' + message);
}

// User Service Methods
window.getUser = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const id = parseInt(document.getElementById('userIdInput').value);
    if (!id) return showError('Please enter a user ID');
    try {
        console.log('Getting user with ID:', id);
        const result = await userService.getById({ id });
        console.log('User result:', result);
        displayOutput('userOutput', result);
    } catch (error) {
        console.error('Error getting user:', error);
        showError(error.message);
        displayOutput('userOutput', 'Error: ' + error.message);
    }
};

window.listAllUsers = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    try {
        console.log('Listing all users');
        const result = await userService.listAll({});
        console.log('Users result:', result);
        displayOutput('userOutput', result);
    } catch (error) {
        console.error('Error listing users:', error);
        showError(error.message);
        displayOutput('userOutput', 'Error: ' + error.message);
    }
};

window.createUser = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const name = document.getElementById('newUserName').value;
    const email = document.getElementById('newUserEmail').value;
    if (!name || !email) return showError('Please fill in all fields');
    try {
        console.log('Creating user:', { name, email });
        const result = await userService.create({ name, email });
        console.log('Create user result:', result);
        displayOutput('userOutput', result);
        document.getElementById('newUserName').value = '';
        document.getElementById('newUserEmail').value = '';
    } catch (error) {
        console.error('Error creating user:', error);
        showError(error.message);
        displayOutput('userOutput', 'Error: ' + error.message);
    }
};

// Post Service Methods
window.getPost = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const id = parseInt(document.getElementById('postIdInput').value);
    if (!id) return showError('Please enter a post ID');
    try {
        console.log('Getting post with ID:', id);
        const result = await postService.getById({ id });
        console.log('Post result:', result);
        displayOutput('postOutput', result);
    } catch (error) {
        console.error('Error getting post:', error);
        showError(error.message);
        displayOutput('postOutput', 'Error: ' + error.message);
    }
};

window.getPostsByUser = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const userId = parseInt(document.getElementById('userIdForPostInput').value);
    if (!userId) return showError('Please enter a user ID');
    try {
        console.log('Getting posts for user ID:', userId);
        const result = await postService.getByUserId({ userId });
        console.log('User posts result:', result);
        displayOutput('postOutput', result);
    } catch (error) {
        console.error('Error getting user posts:', error);
        showError(error.message);
        displayOutput('postOutput', 'Error: ' + error.message);
    }
};

window.createPost = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const title = document.getElementById('newPostTitle').value;
    const content = document.getElementById('newPostContent').value;
    const userId = parseInt(document.getElementById('newPostUserId').value);
    if (!title || !content || !userId) return showError('Please fill in all fields');
    try {
        console.log('Creating post:', { title, content, userId });
        const result = await postService.create({ title, content, userId });
        console.log('Create post result:', result);
        displayOutput('postOutput', result);
        document.getElementById('newPostTitle').value = '';
        document.getElementById('newPostContent').value = '';
        document.getElementById('newPostUserId').value = '';
    } catch (error) {
        console.error('Error creating post:', error);
        showError(error.message);
        displayOutput('postOutput', 'Error: ' + error.message);
    }
};

// Comment Service Methods
window.getComment = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const id = parseInt(document.getElementById('commentIdInput').value);
    if (!id) return showError('Please enter a comment ID');
    try {
        console.log('Getting comment with ID:', id);
        const result = await commentService.getById({ id });
        console.log('Comment result:', result);
        displayOutput('commentOutput', result);
    } catch (error) {
        console.error('Error getting comment:', error);
        showError(error.message);
        displayOutput('commentOutput', 'Error: ' + error.message);
    }
};

window.getCommentsByPost = async function() {
    if (!isConnected) return showError('Not connected to gateway');
    const postId = parseInt(document.getElementById('postIdForCommentInput').value);
    if (!postId) return showError('Please enter a post ID');
    try {
        console.log('Getting comments for post ID:', postId);
        const result = await commentService.getByPostId({ postId });
        console.log('Post comments result:', result);
        displayOutput('commentOutput', result);
    } catch (error) {
        console.error('Error getting post comments:', error);
        showError(error.message);
        displayOutput('commentOutput', 'Error: ' + error.message);
    }
};

window.handleCreateComment = async function() {
    try {
        if (!isConnected) return showError('Not connected to gateway');
        const contentEl = document.getElementById('newCommentText');
        const postIdEl = document.getElementById('newCommentPostId');
        const userIdEl = document.getElementById('newCommentUserId');
        
        if (!contentEl || !postIdEl || !userIdEl) {
            console.error('Form elements not found');
            return showError('Form elements missing');
        }
        
        const content = contentEl.value;
        const postId = parseInt(postIdEl.value);
        const userId = parseInt(userIdEl.value);
        
        console.log('Comment form values:', { content, postId, userId });
        
        if (!content || !postId || !userId || isNaN(postId) || isNaN(userId)) {
            return showError('Please fill in all fields (content, post ID, user ID)');
        }
        
        console.log('Creating comment:', { content, postId, userId });
        const result = await commentService.create({ content, postId, userId });
        console.log('Create comment result:', result);
        displayOutput('commentOutput', result);
        contentEl.value = '';
        postIdEl.value = '';
        userIdEl.value = '';
    } catch (error) {
        console.error('Error creating comment:', error);
        showError(error.message);
        displayOutput('commentOutput', 'Error: ' + error.message);
    }
};

// Initialize on page load
window.addEventListener('load', initializeClient);
