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

const Core = require('../core');
const Fn = require('../core/fn');
const { By } = require('selenium-webdriver');

/**
 * A metadata to perform operation for in-page data rows.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class Query {

    /**
     * @type {Core}
     */
    parent = null

    /**
     * @type {string[]}
     */
    navigates = []

    /**
     * @type {string}
     */
    group = null

    /**
     * @type {import('./component/page')}
     */
    page = null

    /**
     * Constructor.
     *
     * @param {Core} parent The parent
     * @param {object} data The data
     * @param {object} options The options
     */
    constructor(parent, data, options) {
        this.parent = parent;
        this.data = data;
        this.options = options || {};
        if (this.options.navigates !== undefined) {
            this.navigates = this.options.navigates;
        }
        this.setup();
        this.initialize();
    }

    /**
     * Do setup.
     */
    setup() {
    }

    /**
     * Do initialization.
     */
    initialize() {
    }

    /**
     * @returns {QueryColumn[]}
     */
    get columns() {
        if (this._columns === undefined) {
            this._columns = [];
            const tselectors = {
                [QueryColumn.COL_ACTION]: 'div/button',
                [QueryColumn.COL_ACTION_URL]: 'div/a',
                [QueryColumn.COL_STATUS]: '*/*/*/p',
                [QueryColumn.COL_PROGRESS]: '*/ol/li/*/*[@class="stepProgressBar__step__button__indicator"]',
                [QueryColumn.COL_ICON]: '*/*/*[2]/*[1]',
                [QueryColumn.COL_ICON2]: '*/*/*[2]/*[2]',
                [QueryColumn.COL_SINGLE]: '*/*/span',
                [QueryColumn.COL_TIPPY]: 'div[@class="custom-tippy"]/div/div/div/div[2]/span[1]',
                [QueryColumn.COL_TWOLINE]: 'span[2]',
            }
            const defaultColumns = this.defaultColumns || {};
            // index, withIcon, withTippy
            const columns = {...defaultColumns, ...(this.options.columns || [])};
            for (const [k, v] of Object.entries(columns)) {
                const name = isNaN(k) ? k : (v.name !== undefined ? v.name : null);
                const idx = Array.isArray(v) ? v[0] : (v.col !== undefined ? v.col : (typeof v === 'number' ? v : null));
                const colType = Array.isArray(v) ? v[1] : (v.type !== undefined ? QueryColumn.getType(v.type) : QueryColumn.COL_ICON);
                const withTippy = Array.isArray(v) ? v[2] : (v.tippy !== undefined ? v.tippy : false);
                const selector = typeof v === 'object' && v.selector ? v.selector : tselectors[colType];
                const label = typeof v === 'object' && v.label ? v.label : null;
                const placeholder = typeof v === 'object' && v.placeholder ? v.placeholder : null;
                if (name) {
                    const column = new QueryColumn(name, label ?? name, idx, colType, selector, withTippy, placeholder);
                    if (typeof this.getNormalizer === 'function') {
                        column.setNormalizer(this.getNormalizer(column));
                    }
                    if (typeof this.getStringable === 'function') {
                        column.setStringable(this.getStringable(column));
                    }
                    this._columns.push(column);
                }
            }
        }
        return this._columns;
    }
}

/**
 * Data row colum model.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class QueryColumn {

    /**
     * Constructor.
     *
     * @param {string} name Column name
     * @param {string} label Column label
     * @param {int} idx Column index
     * @param {number} type Column type
     * @param {string} selector Column value element selector
     * @param {boolean} tippy Is tippy column
     * @param {string} placeholder Column filter element placeholder
     */
    constructor(name, label, idx, type, selector, tippy, placeholder) {
        this.name = name;
        this.label = label;
        this.idx = idx;
        this.type = type;
        this.selector = selector;
        this.placeholder = placeholder;
        this.tippy = tippy;
    }

    /**
     * Set value normalizer function.
     *
     * @param {Function|string} fn Normalizer function
     * @returns {QueryColumn}
     */
    setNormalizer(fn) {
        if (typeof fn === 'function') {
            this.normalizer = fn;
        }
        if (typeof fn === 'string' && typeof Fn.normalizers[fn] === 'function') {
            this.normalizer = Fn.normalizers[fn];
        }
        if (this.normalizer === undefined && Fn.normalizers.default) {
            this.normalizer = Fn.normalizers.default;
        }
        return this;
    }

    /**
     * Set value normalizer function.
     *
     * @param {Function|string} fn Normalizer function
     * @returns {QueryColumn}
     */
    setStringable(fn) {
        if (typeof fn === 'function') {
            this.toStr = fn;
        }
        if (typeof fn === 'string' && typeof Fn.stringables[fn] === 'function') {
            this.toStr = Fn.stringables[fn];
        }
        if (this.toStr === undefined && Fn.stringables.default) {
            this.toStr = Fn.stringables.default;
        }
        return this;
    }

    /**
     * Normalize the value.
     *
     * @param {string} value The input value
     * @returns {any}
     */
    normalize(value) {
        if (typeof this.normalizer === 'function') {
            value = this.normalizer(value);
        }
        return value;
    }

    /**
     * Get string representation of value.
     *
     * @param {any} value The input value.
     * @returns {string}
     */
    asString(value) {
        if (value !== undefined && value !== null) {
            if (typeof this.toStr === 'function') {
                value = this.toStr(value);
            }
            if (typeof value === 'string' && value.includes('\n')) {
                value = value.split('\n').join(' ');
            }
        }
        return value;
    }

    /**
     * Get the xpath for value selector.
     *
     * @returns {By}
     */
    get xpath() {
        return this.idx !== undefined && this.idx !== null ?
            By.xpath(`./td[${this.idx}]/${this.selector}`) : By.xpath(this.selector);
    }

    /**
     * Get the xpath for tippy selector.
     *
     * @returns {By}
     */
    get tippyXpath() {
        return this.tippy ? By.xpath(`./td[${this.idx}]/div[@class="custom-tippy"]/div`) : null;
    }

    /**
     * Translate column type from string to number.
     *
     * @param {string|number} type Column type
     * @returns {number}
     */
    static getType(type) {
        if (typeof type === 'string') {
            const types = {
                'action': QueryColumn.COL_ACTION,
                'url': QueryColumn.COL_ACTION_URL,
                'status': QueryColumn.COL_STATUS,
                'progress': QueryColumn.COL_PROGRESS,
                'icon': QueryColumn.COL_ICON,
                'icon2': QueryColumn.COL_ICON2,
                'single': QueryColumn.COL_SINGLE,
                'tippy': QueryColumn.COL_TIPPY,
                'twoline': QueryColumn.COL_TWOLINE,
            }
            if (types[type.toLowerCase()] !== undefined) {
                type = types[type.toLowerCase()];
            }
        }
        return type;
    }

    static get COL_ACTION() { return 1 }
    static get COL_ACTION_URL() { return 2 }
    static get COL_STATUS() { return 3 }
    static get COL_PROGRESS() { return 4 }
    static get COL_ICON() { return 5 }
    static get COL_ICON2() { return 6 }
    static get COL_SINGLE() { return 7 }
    static get COL_TIPPY() { return 8 }
    static get COL_TWOLINE() { return 9 }
}

module.exports = {
    Query,
    QueryColumn,
}