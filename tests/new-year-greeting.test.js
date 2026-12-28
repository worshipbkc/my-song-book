const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const appSource = fs.readFileSync(
    path.join(__dirname, '..', 'app.js'),
    'utf8'
);

function extractFunction(name) {
    const start = appSource.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `Could not find ${name}`);
    const end = appSource.indexOf('\n}\n', start);
    assert.notEqual(end, -1, `Could not find the end of ${name}`);
    return appSource.slice(start, end + 2);
}

test('New Year greeting expires after January 2, 2027', () => {
    const context = vm.createContext({});
    vm.runInContext(extractFunction('shouldShowNewYearGreeting'), context);

    assert.equal(
        vm.runInContext(
            'shouldShowNewYearGreeting(new Date(2027, 0, 2, 23, 59, 59))',
            context
        ),
        true
    );
    assert.equal(
        vm.runInContext('shouldShowNewYearGreeting(new Date(2027, 0, 3))', context),
        false
    );
});
