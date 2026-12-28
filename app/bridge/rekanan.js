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

const Queue = require('../queue');
const RekananSession = require('../session/rekanan');
const { BridgeHandler } = require('.');
const { Role } = require('../role');

/**
 * Bridge which handles partner commands.
 *
 * @author Toha <tohenk@yahoo.com>
 */
class BridgeRekanan extends BridgeHandler {

    /**
     * Query for partner.
     *
     * @param {Queue} queue Queue
     * @returns {Promise<any>}
     */
    queryRekanan(queue) {
        return this.bridge.processQueue({
            queue,
            works: [
                ['bp', w => this.bridge.doAs(Role.BP)],
                ['bp-login', w => w.bp.login()],
                ['bp-rekanan', w => w.bp.listRekanan(queue)],
            ],
            session: RekananSession,
        });
    }
}

module.exports = BridgeRekanan;