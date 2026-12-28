/**
 * The MIT License (MIT)
 *
 * Copyright (c) 2022-2026 Toha <tohenk@yahoo.com>
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy of
 * this software and associated documentation files (the "Software"), to deal in
 * the Software without restriction, including without limitation the rights to
 * use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
 * of the Software, and to permit persons to whom the Software is furnished to do
 * so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const Work = require('@ntlab/work/work');
const Logger = require('../core/logger');
const Timer = require('../core/timer');
const { GeneralError, AbortError } = require('../core/error');
const _ = require('@ntlab/ntlib/translator');

const dtag = 'lock';

/**
 * User lock manager.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class LockManager {

    /**
     * Get lock for user.
     *
     * @param {string} user User id
     * @returns {UserLock}
     */
    static get(user) {
        if (this.locks === undefined) {
            this.locks = {};
        }
        if (this.locks[user] === undefined) {
            this.locks[user] = new UserLock(user, this.store);
        }
        return this.locks[user];
    }

    /**
     * Get lock store.
     *
     * @returns {typeof LockStore}
     */
    static get store() {
        if (this._store === undefined) {
            this._store = LockStoreMemory;
        }
        return this._store;
    }

    /**
     * Set lock store.
     *
     * @param {typeof LockStore} storeClass Store class
     */
    static set store(storeClass) {
        this._store = storeClass;
    }

    static get STALE_MS() {
        return 2 * 6e4; // 2 minutes
    }
}

/**
 * User lock.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class UserLock {

    constructor(user, storeClass) {
        /** @type {string} */
        this.user = user;
        const store = new storeClass(this);
        if (!store instanceof LockStore) {
            throw GeneralError.create('Lock storage must be instance of LockStore');
        }
        /** @type {LockStore} */
        this.store = store;
        /** @type {string[]} */
        this.aborts = [];
    }

    /**
     * Acquire lock.
     *
     * @param {string} lock Id
     * @returns {Promise<any>}
     */
    acquire(lock) {
        return new Promise((resolve, reject) => {
            const timer = new Timer({delta: 60});
            const f = () => {
                if (this.aborts.includes(lock)) {
                    this.aborts.splice(this.aborts.indexOf(lock), 1);
                    return reject(AbortError.create(`Lock %store% %user%:%lock% is aborted`,
                        {store: this.store.name, user: this.user, lock}));
                }
                this.store.free(lock)
                    .then(res => {
                        if (res) {
                            Logger.activity(dtag)(_('Lock %store% %user%:%lock% is acquired...',
                                {store: this.store.name, user: this.user, lock}));
                            resolve();
                        } else {
                            timer.check(t => Logger.activity(dtag)(_('Lock %store% %user%:%lock% is still held after %duration%...',
                                {store: this.store.name, user: this.user, lock, duration: t.elapsedTime})));
                            setTimeout(() => f(), 100);
                        }
                    })
                    .catch(err => reject(err));
            }
            f();
        });
    }

    /**
     * Update lock time.
     *
     * @param {string} lock Id
     * @returns {Promise<boolean>}
     */
    update(lock) {
        return this.store.tick(lock, res => res &&
            Logger.activity(dtag)(_('Lock %store% %user%:%lock% is updated...',
                {store: this.store.name, user: this.user, lock})));
    }

    /**
     * Release lock.
     *
     * @param {string} lock Id
     * @returns {Promise<boolean>}
     */
    release(lock) {
        return Work.works([
            [w => this.store.prune(lock)],
            [w => Promise.resolve(Logger.activity(dtag)(_('Lock %store% %user%:%lock% is released...',
                {store: this.store.name, user: this.user, lock}))), w => w.getRes(0)],
            [w => Promise.resolve(w.getRes(0))],
        ]);
    }

    /**
     * Abort the lock.
     *
     * @param {string} lock Id
     * @returns {this}
     */
    abort(lock) {
        if (!this.aborts.includes(lock)) {
            this.aborts.push(lock);
        }
        return this;
    }
}

/**
 * Lock store.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class LockStore {

    constructor(owner) {
        /** @type {string} */
        this.user = owner.user;
        /** @type {[{lock: string, time: number}]} */
        this.locks = [];
        this.initialize();
    }

    /**
     * Do initialization.
     */
    initialize() {
    }

    /**
     * Find lock index position.
     *
     * @param {string} lock Lock id
     * @returns {number}
     */
    getIndex(lock) {
        return this.locks.findIndex(item => item.lock === lock);
    }

    /**
     * Perform refresh and purge stale locks.
     *
     * @param {boolean} clean Purge stale locks
     */
    async refresh(clean = true) {
        if (typeof this.doRefresh === 'function') {
            await this.doRefresh();
        }
        if (clean) {
            this.stale = [];
            const time = LockStore.getTime() - LockManager.STALE_MS;
            while (true) {
                if (!this.locks.length || this.locks[0].time > time) {
                    break;
                }
                this.stale.push(...this.locks.splice(0, 1).map(a => a.lock));
            }
            if (this.stale.length) {
                Logger.activity(dtag)(_('Cleaned stale %store% lock %user%:%lock%...',
                    {store: this.name, user: this.user, lock: this.stale.join(', ')}));
            }
        }
    }

    /**
     * Do check an operation on lock.
     *
     * @param {string} lock Lock id
     * @param {Function} op Operation callback
     * @param {Function} cb Result callback
     * @returns {Promise<boolean>}
     */
    async check(lock, op, cb) {
        let res = false, updated = false;
        await this.refresh(false);
        if (this.getIndex(lock) === 0) {
            if (typeof op === 'function') {
                updated = op();
                if (typeof cb === 'function') {
                    cb(updated);
                }
            }
            res = true;
        }
        if (updated && typeof this.doStore === 'function') {
            await this.doStore();
        }
        return res;
    }

    /**
     * Check if lock is free.
     *
     * @param {string} lock Lock id
     * @returns {Promise<boolean>}
     */
    async free(lock) {
        await this.refresh();
        const idx = this.getIndex(lock);
        if (idx !== 0) {
            if (idx < 0) {
                this.locks.push(LockStore.create(lock));
            } else {
                this.locks[idx].time = LockStore.getTime();
            }
        }
        if (((Array.isArray(this.stale) && this.stale.length) || idx !== 0) && typeof this.doStore === 'function') {
            await this.doStore();
        }
        return this.getIndex(lock) === 0;
    }

    /**
     * Update lock time.
     *
     * @param {string} lock Lock id
     * @param {Function} cb Result callback
     * @returns {Promise<boolean>}
     */
    async tick(lock, cb) {
        return this.check(lock, () => (this.locks[0].time = LockStore.getTime(), true), cb);
    }

    /**
     * Prune lock and return true if successful, false otherwise.
     *
     * @param {string} lock Lock id
     * @returns {Promise<boolean>}
     */
    async prune(lock) {
        return this.check(lock, () => (this.locks.splice(0, 1), true));
    }

    /**
     * Get current time.
     *
     * @returns {number}
     */
    static getTime() {
        return new Date().getTime();
    }

    /**
     * Create lock data.
     *
     * @param {string} lock Lock id
     * @returns {{lock: string, time: number}}
     */
    static create(lock) {
        return {lock, time: this.getTime()};
    }
}

/**
 * Lock store in memory.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class LockStoreMemory extends LockStore {

    initialize() {
        this.name = 'memory';
    }
}

/**
 * Lock store in Redis.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class LockStoreRedis extends LockStore {

    initialize() {
        this.name = 'redis';
        this.key = `sipd:${this.user}:locks`;
        this.refreshInterval = 10;
        this.storeInterval = 10;
        this.getRedis = async () => {
            if (this.redis === undefined) {
                if (!LockStoreRedis._con) {
                    throw GeneralError.create('Redis connection string is not set');
                }
                this._ready = false;
                const { createClient } = require('redis');
                this.redis = createClient({url: LockStoreRedis._con});
                this.redis
                    .on('error', err => {
                        if (this._ready) {
                            this._ready = false;
                        }
                    })
                    .on('ready', () => {
                        this._ready = true;
                    })
                    .connect();
            }
            await new Promise(resolve => {
                const timer = new Timer({delta: 60});
                const f = () => {
                    if (this._ready) {
                        resolve();
                    } else {
                        timer.check(t => Logger.activity(dtag)(_('Still waiting Redis connection to be ready after %duration%...',
                            {duration: t.elapsedTime})));
                        setTimeout(() => f(), 1000);
                    }
                }
                f();
            });
        }
        this.doRefresh = async () => {
            const time = LockStore.getTime();
            if (this.refreshTime === undefined || this.refreshTime + this.refreshInterval < time) {
                this.refreshTime = time;
                await this.getRedis();
                const value = await this.redis.get(this.key);
                this.locks = value ? JSON.parse(value) : [];
            }
        }
        this.doStore = async () => {
            const time = LockStore.getTime();
            if (this.storeTime === undefined || this.storeTime + this.storeInterval < time) {
                this.storeTime = time;
                await this.redis.set(this.key, JSON.stringify(this.locks));
            }
        }
    }

    /**
     * Set Redis connection string.
     *
     * @param {string} con Connection string
     * @returns {typeof LockStoreRedis}
     */
    static setConnection(con) {
        this._con = con;
        return this;
    }
}

module.exports = { LockManager, UserLock, LockStore, LockStoreMemory, LockStoreRedis };