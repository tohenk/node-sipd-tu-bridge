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
const NpdKegActivitySelector = require('./activity/npd-keg');
const NpdSubKegActivitySelector = require('./activity/npd-subkeg');
const Queue = require('../queue');
const RekananSession = require('./rekanan');
const LpjReader = require('./reader/lpj');
const TbpReader = require('./reader/tbp');
const { QueryBase } = require('./query');
const { QueryNpd } = require('./query/npd');
const { QueryTbp } = require('./query/tbp');
const { QueryLpj } = require('./query/lpj');
const { By } = require('selenium-webdriver');
const _ = require('@ntlab/ntlib/translator');

const dtag = 'lpjsession';

/**
 * Provides LPJ functionality.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class LpjSession extends RekananSession {

    partial = 25

    doInitialize() {
        this.createAfektasi('npd');
        this.kegSelector = NpdKegActivitySelector;
        this.subkegSelector = NpdSubKegActivitySelector;
    }

    /**
     * Create LPJ iterator.
     *
     * @param {QueryBase} query
     * @param {Queue} queue
     * @returns {Function}
     */
    createLpjIterator(query, queue) {
        const reader = new LpjReader(this.core);
        return (el, values, result) => {
            if (values?.url) {
                const url = values.url;
                delete values.url;
                return this.works([
                    [w => query.getRowState(values)],
                    [w => this.core.doOpenInNewTab(url, [
                        [w => reader.extract()],
                        [w => new Promise((resolve, reject) => {
                            const queues = [...w.res.tbp];
                            const parts = [];
                            const q = new work.Queue(queues, tbp => {
                                const tbpQueue = Queue.createWithMap(queue.maps)
                                    .setData({
                                        [queue.getMap('info.tbp')]: tbp.NO_TBP,
                                        [queue.getMap('npd.npd:TGL')]: tbp.TGL_TBP,
                                        [queue.getMap('npd.npd:NOMINAL')]: tbp.AFEKTASI,
                                        [queue.getMap('npd.npd:UNTUK')]: tbp.URAIAN,
                                    });
                                this.checkTbp(tbpQueue, {detail: true})
                                    .then(res => {
                                        Object.assign(tbp, tbpQueue.values[TbpReader.KEY]);
                                        if (this.partial) {
                                            parts.push(tbp);
                                            if (parts.length === this.partial) {
                                                queue.sendResult([{...values, [LpjReader.KEY]: parts}]);
                                                parts.splice(0);
                                            }
                                        }
                                        q.next();
                                    })
                                    .catch(err => {
                                        this.core.isContinueable()
                                            .then(() => {
                                                this.debug(dtag)(_('TBP error: %err%', {err}));
                                                q.next();
                                            })
                                            .catch(err => q.done());
                                    });
                            });
                            q.once('done', () => resolve({...values, ...w.res}));
                        })],
                    ]), w => w.getRes(0)],
                ], {alwaysResolved: true});
            } else {
                return Promise.resolve(values);
            }
        }
    }

    /**
     * Query for NPD.
     *
     * @param {Queue} queue Queue
     * @param {object} options Options
     * @returns {Promise<any>}
     */
    queryNpd(queue, options) {
        return this.doQuery(new QueryNpd(this.core, queue, options || {}));
    }

    /**
     * Check for NPD.
     *
     * @param {Queue} queue Queue
     * @param {object} options Options
     * @returns {Promise<any>}
     */
    checkNpd(queue, options = null) {
        return this.queryNpd(queue, options || {});
    }

    /**
     * Create NPD.
     *
     * @param {Queue} queue Queue
     * @returns {Promise<any>}
     */
    createNpd(queue) {
        const allowChange = this.isEditable(queue);
        return this.works([
            [w => this.checkNpd(queue)],
            [w => this.core.gotoPageTop(), w => !w.getRes(0) && allowChange],
            [w => this.core.waitAndClick(By.xpath('//a/button[text()="Tambah"]/..')), w => !w.getRes(0) && allowChange],
            [w => this.fillForm(queue, 'npd',
                By.xpath('//h1[text()="Pengajuan | Nota Pencairan Dana"]/../../..'),
                By.xpath('//button/span/span[text()="Konfirmasi"]/../..')), w => allowChange && !w.getRes(0) && allowChange],
            [w => this.core.confirmSubmission(By.xpath('//button[text()="Tambah Sekarang"]'), {spinner: true}), w => !w.getRes(0) && allowChange],
            [w => this.queryNpd(queue, {exist: true}), w => !w.getRes(0) && allowChange],
        ]);
    }

    /**
     * Do NPD approval.
     *
     * @param {Queue} queue Queue
     * @param {string} status Status
     * @returns {Promise<any>}
     */
    setujuiNpd(queue, status = 'Baru') {
        const allowChange = this.isEditable(queue);
        return this.works([
            [w => this.checkNpd(queue, {exist: true})],
            [w => this.executeAction(queue, 'Persetujuan', status), w => w.getRes(0) && allowChange],
            [w => this.fillForm(queue, 'setuju-npd',
                By.xpath('//header/span[contains(text(),"Setujui Pengajuan (NPD)")]/../../div[contains(@class,"chakra-modal__body")]'),
                By.xpath('//button[text()="Setujui Sekarang"]')), w => w.getRes(1)],
            [w => this.core.waitSpinner(w.getRes(2)), w => w.getRes(1)],
            [w => this.queryNpd(queue, {exist: true}), w => w.getRes(1)],
        ]);
    }

    /**
     * Do NPD validation.
     *
     * @param {Queue} queue Queue
     * @param {string} status Status
     * @returns {Promise<any>}
     */
    validasiNpd(queue, status = 'Persetujuan') {
        const allowChange = this.isEditable(queue);
        return this.works([
            [w => this.checkNpd(queue, {exist: true})],
            [w => this.executeAction(queue, 'Validasi', status), w => w.getRes(0) && allowChange],
            [w => this.fillForm(queue, 'validasi-npd',
                By.xpath('//header/span[contains(text(),"Validasi Pengajuan (NPD)")]/../../div[contains(@class,"chakra-modal__body")]'),
                By.xpath('//button[text()="Validasi Sekarang"]')), w => w.getRes(1)],
            [w => this.core.waitSpinner(w.getRes(2)), w => w.getRes(1)],
            [w => this.queryNpd(queue, {exist: true}), w => w.getRes(1)],
        ]);
    }

    /**
     * Query for TBP.
     *
     * @param {Queue} queue Queue
     * @param {object} options Options
     * @returns {Promise<any>}
     */
    queryTbp(queue, options) {
        const query = new QueryTbp(this.core, queue, options || {});
        if (options.detail) {
            this.createReader(query, TbpReader);
        }
        return this.doQuery(query);
    }

    /**
     * Check for TBP.
     *
     * @param {Queue} queue Queue
     * @param {object} options Options
     * @returns {Promise<any>}
     */
    checkTbp(queue, options = null) {
        return this.queryTbp(queue, options || {});
    }

    /**
     * Create TBP.
     *
     * @param {Queue} queue Queue
     * @returns {Promise<any>}
     */
    createTbp(queue) {
        const allowChange = this.isEditable(queue);
        return this.works([
            [w => this.checkTbp(queue)],
            [w => this.core.gotoPageTop(), w => !w.getRes(0) && allowChange],
            [w => this.core.waitAndClick(By.xpath('//a/button[text()="Tambah"]/..')), w => !w.getRes(0) && allowChange],
            [w => this.fillForm(queue, 'tbp',
                By.xpath('//h1[text()="Tanda Bukti Pembayaran (TBP)"]/../../../../..'),
                By.xpath('//button/span/span[text()="Konfirmasi"]/../..')), w => allowChange && !w.getRes(0) && allowChange],
            [w => this.core.confirmSubmission(By.xpath('//button[text()="Tambah Sekarang"]'), {spinner: true}), w => !w.getRes(0) && allowChange],
            [w => this.queryTbp(queue, {exist: true}), w => !w.getRes(0) && allowChange],
        ]);
    }

    /**
     * List LPJ.
     *
     * @param {Queue} queue Queue
     * @returns {Promise<object[]>}
     */
    listLpj(queue) {
        const query = new QueryLpj(this.core, queue, {jenis: 'Diverifikasi'});
        return this.doQuery(query, this.createLpjIterator(query, queue));
    }
}

module.exports = LpjSession;