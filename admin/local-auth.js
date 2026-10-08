const crypto = require('node:crypto');

const sessions = new Map();

function credentials() {
    return [
        {
            username: process.env.ADMIN_USERNAME || 'admin',
            password: process.env.ADMIN_PASSWORD || 'admin123',
            role: 'admin',
            displayName: 'Operations admin'
        },
        {
            username: process.env.SALESMAN_USERNAME || 'salesman',
            password: process.env.SALESMAN_PASSWORD || 'salesman123',
            role: 'salesman',
            displayName: 'Field salesman'
        }
    ];
}

function createSession(account) {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, { ...account, createdAt: Date.now() });
    return token;
}

function getSession(token) {
    return token ? sessions.get(token) : undefined;
}

function destroySession(token) {
    if (token) sessions.delete(token);
}

function findAccount(username, password) {
    return credentials().find(account => account.username === username && account.password === password);
}

module.exports = { createSession, getSession, destroySession, findAccount };
