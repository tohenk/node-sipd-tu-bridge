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

const work = require('@ntlab/work');
const Component = require('.');
const Util = require('../core/util');
const { OperationError } = require('../core/error');
const { By } = require('selenium-webdriver');
const _ = require('@ntlab/ntlib/translator');

const dtag = 'filter';

/**
 * Data filtering component.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class Filter extends Component {

    initialize() {
        this._title = this.getTitle();
        this._filterToggle = this.options.filterToggle !== undefined ?
            this.options.filterToggle : true;
    }

    /**
     * Do setup.
     *
     * @returns {Promise<any>}
     */
    doSetup() {
        this.data = this.options.filter;
        this
            .reset()
            .setPart(Filter.FILTER, this.data.input)
            .setPart(Filter.TOGGLER, this.data.toggler)
            .setPart(Filter.CHOICES, this.data.filter)
            .setPart(Filter.SUBMIT, this.data.submit)
            .setWrapper();
        return this.queryParts();
    }

    /**
     * Apply data filtering on page.
     *
     * @param {string|string[]} value Filter value
     * @param {string} key Filter key
     * @returns {Promise<any>}
     */
    apply(value, key = null) {
        this.applied = {};
        return this.works([
            [w => this._toggler.getAttribute('aria-expanded'), w => this._toggler],
            [w => this.parent.clickExpanded(this._toggler), w => this._toggler && w.getRes(0) === 'false'],
            [w => this._choices.click(), w => this._choices && key],
            [w => this._choices.findElements(By.xpath(`./../*/*/button/span/p[text()="${key}"]/../..`)), w => this._choices && key],
            [w => Promise.reject(OperationError.create('No filter key found for %key%', {key})), w => this._choices && key && !w.getRes(4).length],
            [w => w.getRes(3)[0].click(), w => this._choices && key && w.getRes(3).length],
            [w => new Promise((resolve, reject) => {
                if (Array.isArray(this._filter) && !Array.isArray(value)) {
                    return reject(OperationError.create('Filter value must be an array'));
                }
                const selectors = Array.isArray(this._filter) ? this.data.input : [this.data.input];
                const searches = Array.isArray(this._filter) ? this._filter : [this._filter];
                const values = Array.isArray(this._filter) ? value : [value];
                const labels = Array.isArray(this.data.label) ? this.data.label : [this.data.label];
                const queues = [];
                for (let i = 0; i < searches.length; i++) {
                    queues.push({
                        el: searches[i],
                        value: values[i],
                        selector: selectors[i],
                        label: labels[i],
                    });
                }
                const q = new work.Queue(queues, s => {
                    const data = {
                        elements: [s.el],
                        value: typeof s.value === 'function' ? s.value() : Util.escapeTerm(s.value),
                        clearUsingKey: this.parent.options.clearUsingKey,
                    }
                    this.parent.debug(dtag)(_('Applying filter %filter% with %value%',
                        {filter: s.label, value: data.value}));
                    this.applied[s.label] = data.value;
                    this.parent.fillInFormValue(data)
                        .then(() => q.next())
                        .catch(err => reject(err));
                });
                q.once('done', () => resolve());
            })],
            [w => this._submit.click(), w => this._submit],
            [w => this.parent.waitPageLoad(), w => this._submit],
            [w => this.onfilter(), w => typeof this.onfilter === 'function'],
            [w => this.parent.gotoPageTop(), w => this._toggler && this._filterToggle],
            [w => this.parent.clickExpanded(this._toggler, false), w => this._toggler && this._filterToggle],
        ]);
    }

    static get FILTER() { return 'FILTER' }
    static get TOGGLER() { return 'TOGGLER' }
    static get SUBMIT() { return 'SUBMIT' }
    static get CHOICES() { return 'CHOICES' }
}

module.exports = Filter;