import { browserRunnerLimits } from './runner-limits';

/**
 * The isolated code runner, served from /runner into a sandboxed iframe
 * without allow-same-origin, so it runs in an opaque origin under its own
 * policy (no network, inline and eval allowed only here). Learner code runs in
 * a blob worker inside it with a hard execution deadline.
 */
export const runnerPolicy = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

export function runnerDocument() {
  return `<!doctype html><script>
      let active = false;
      addEventListener('message', event => {
        if (event.source !== parent || active) return;
        active = true;
        const {code, casesJson, token} = event.data;
        const workerSource = \`onmessage = event => {
          const {code, casesJson} = event.data, reply = event.ports[0];
          const send = reply.postMessage.bind(reply);
          const limits = ${JSON.stringify(browserRunnerLimits)};
          const safeParse = JSON.parse.bind(JSON), safeStringify = JSON.stringify.bind(JSON);
          const arrayIsArray = Array.isArray.bind(Array), objectKeys = Object.keys.bind(Object);
          const objectPrototype = Object.prototype, getPrototype = Object.getPrototypeOf.bind(Object);
          const objectCreate = Object.create.bind(Object), setPrototype = Object.setPrototypeOf.bind(Object);
          const SafeArray = Array, SafeWeakSet = WeakSet, RunnerError = Error, toString = String;
          const finite = Number.isFinite.bind(Number), utf8 = new TextEncoder();
          const encode = utf8.encode.bind(utf8), size = value => encode(value).byteLength;
          const slice = Function.call.bind(String.prototype.slice);
          const diagnostic = error => slice(toString(error && error.message || error), 0, limits.diagnosticUnits);
          function boundedJson(value) {
            if (value === undefined) return 'undefined';
            let nodes = 0;
            const seen = new SafeWeakSet();
            function visit(current, depth) {
              if (depth > limits.valueDepth) throw new RunnerError('Result exceeded the browser-runner structure depth limit.');
              if (++nodes > limits.valueNodes) throw new RunnerError('Result exceeded the browser-runner structure size limit.');
              if (current === null || typeof current === 'boolean') return current;
              if (typeof current === 'string') {
                if (size(current) > limits.valueBytes) throw new RunnerError('Result exceeded the 64 KiB per-value browser-runner limit.');
                return current;
              }
              if (typeof current === 'number') return finite(current) ? current : null;
              if (typeof current !== 'object') throw new RunnerError('Result must contain only JSON-compatible values.');
              if (seen.has(current)) throw new RunnerError('Result cannot contain circular references.');
              seen.add(current);
              let result;
              if (arrayIsArray(current)) {
                if (current.length > limits.valueNodes - nodes)
                  throw new RunnerError('Result exceeded the browser-runner structure size limit.');
                result = new SafeArray(current.length);
                setPrototype(result, null);
                for (let index = 0; index < current.length; index++) result[index] = visit(current[index], depth + 1);
              } else {
                const prototype = getPrototype(current);
                if (prototype !== objectPrototype && prototype !== null)
                  throw new RunnerError('Result must contain only plain JSON objects and arrays.');
                result = objectCreate(null);
                const keys = objectKeys(current);
                for (let index = 0; index < keys.length; index++) result[keys[index]] = visit(current[keys[index]], depth + 1);
              }
              seen.delete(current);
              return result;
            }
            const encoded = safeStringify(visit(value, 0));
            if (size(encoded) > limits.valueBytes) throw new RunnerError('Result exceeded the 64 KiB per-value browser-runner limit.');
            return encoded;
          }
          try {
            const cases = safeParse(casesJson);
            const solve = new Function(code + '\\\\n; return solve;')(), results = new SafeArray(cases.length);
            setPrototype(results, null);
            for (let index = 0; index < cases.length; index++) {
              const test = cases[index];
              try {
                const actual = solve(test.input);
                if (actual && typeof actual.then === 'function') throw new RunnerError('Use a synchronous solve(input) function.');
                const encodedActual = boundedJson(actual), encodedExpected = boundedJson(test.expected);
                const result = objectCreate(null);
                result.label = test.label; result.passed = encodedActual === encodedExpected;
                result.actual = encodedActual; result.expected = encodedExpected; results[index] = result;
              } catch(error) {
                let expected = '';
                try { expected = boundedJson(test.expected); } catch {}
                const result = objectCreate(null);
                result.label = test.label; result.passed = false; result.actual = ''; result.expected = expected;
                result.error = diagnostic(error); results[index] = result;
              }
            }
            const payload = safeStringify(results);
            if (size(payload) > limits.responseBytes) throw new RunnerError('Combined results exceeded the 256 KiB browser-runner limit.');
            send({payload});
          } catch(error) { send({error:diagnostic(error)}); }
        }\`;
        let worker, workerUrl, workerTimeout, settled = false;
        const channel = new MessageChannel();
        const finish = data => {
          if (settled) return;
          settled = true;
          clearTimeout(workerTimeout);
          channel.port1.close();
          worker && worker.terminate();
          if (workerUrl) URL.revokeObjectURL(workerUrl);
          parent.postMessage({token,...data}, '*');
        };
        try {
          workerUrl = URL.createObjectURL(new Blob([workerSource], {type:'text/javascript'}));
          worker = new Worker(workerUrl);
          URL.revokeObjectURL(workerUrl); workerUrl = undefined;
          workerTimeout = setTimeout(() => finish({error:'Execution exceeded the 2-second limit.'}), ${browserRunnerLimits.executionMilliseconds});
          channel.port1.onmessage = result => finish(result.data && typeof result.data === 'object'
            ? result.data : {error:'The code runner returned invalid results.'});
          worker.onerror = error => finish({error:String(error.message || 'Code execution failed.').slice(0, ${browserRunnerLimits.diagnosticUnits})});
          worker.postMessage({code,casesJson}, [channel.port2]);
        } catch(error) { finish({error:String(error && error.message || error).slice(0, ${browserRunnerLimits.diagnosticUnits})}); }
      });
      parent.postMessage({ready:true}, '*');
    </script>`;
}
