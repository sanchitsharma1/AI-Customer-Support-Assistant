const TOKEN_KEY = "ai_support_token";

function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
}

function getToken() {
    return localStorage.getItem(TOKEN_KEY);
}

function logout() {
    localStorage.removeItem(TOKEN_KEY);
    window.location.href = "login.html";
}

async function apiFetch(url, options = {}) {
    const token = getToken();
    
    if (!options.headers) {
        options.headers = {};
    }
    
    if (token) {
        options.headers["Authorization"] = `Bearer ${token}`;
    }
    
    const response = await fetch(url, options);
    
    if (response.status === 401) {
        // Token expired or invalid
        logout();
        throw new Error("Unauthorized");
    }
    
    return response;
}

// Check auth on page load (unless on login/register page)
document.addEventListener("DOMContentLoaded", () => {
    const path = window.location.pathname;
    if (!path.includes("login.html") && !path.includes("register.html") && path !== "/") {
        if (!getToken()) {
            window.location.href = "login.html";
        }
    }
});
