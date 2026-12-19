import type { Problem } from '../shared/types';

export interface TestResult { label: string; passed: boolean; actual: string; expected: string; error?: string }

export { browserRunnerLimits } from '../shared/runner-limits';
import { browserRunnerLimits } from '../shared/runner-limits';

const encoder=new TextEncoder();
function bytes(value:string){return encoder.encode(value).byteLength}

function requestPayload(code:string,cases:NonNullable<Problem['testCases']>) {
  if(code.length>browserRunnerLimits.codeUnits)
    throw new Error(`Code exceeds the ${browserRunnerLimits.codeUnits.toLocaleString()}-character browser-runner limit.`);
  if(!Array.isArray(cases)||cases.length>browserRunnerLimits.cases)
    throw new Error(`Example checks exceed the ${browserRunnerLimits.cases}-case browser-runner limit.`);
  for(const value of cases){
    if(!value||typeof value!=='object'||typeof value.label!=='string'||value.label.length<1||
      value.label.length>browserRunnerLimits.labelUnits)
      throw new Error(`Every example check needs a 1-${browserRunnerLimits.labelUnits} character label.`);
  }
  let casesJson:string;
  try{
    casesJson=JSON.stringify(cases);
  }catch{
    throw new Error('Example inputs must be JSON-compatible.');
  }
  if(bytes(casesJson)>browserRunnerLimits.inputBytes)
    throw new Error('Example inputs exceed the 256 KiB serialized browser-runner limit.');
  return casesJson;
}

function resultPayload(value:unknown,cases:NonNullable<Problem['testCases']>):TestResult[] {
  if(typeof value!=='string'||bytes(value)>browserRunnerLimits.responseBytes)
    throw new Error('The code runner returned an oversized result.');
  let parsed:unknown;
  try{parsed=JSON.parse(value);}catch{throw new Error('The code runner returned invalid results.');}
  if(!Array.isArray(parsed)||parsed.length!==cases.length)throw new Error('The code runner returned invalid results.');
  return parsed.map((item,index)=>{
    if(!item||typeof item!=='object'||Array.isArray(item))throw new Error('The code runner returned invalid results.');
    const record=item as Record<string,unknown>,keys=Object.keys(record);
    if(keys.some(key=>!['label','passed','actual','expected','error'].includes(key))||
      record.label!==cases[index].label||typeof record.passed!=='boolean'||typeof record.actual!=='string'||
      typeof record.expected!=='string'||bytes(record.actual)>browserRunnerLimits.valueBytes||
      bytes(record.expected)>browserRunnerLimits.valueBytes||
      (record.error!==undefined&&(typeof record.error!=='string'||record.error.length>browserRunnerLimits.diagnosticUnits)))
      throw new Error('The code runner returned invalid results.');
    return {label:record.label,passed:record.passed,actual:record.actual,expected:record.expected,
      ...(record.error===undefined?{}:{error:record.error})} as TestResult;
  });
}

export function runCode(code: string, cases: NonNullable<Problem['testCases']>): Promise<TestResult[]> {
  let casesJson:string;
  try{casesJson=requestPayload(code,cases);}catch(error){return Promise.reject(error);}
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    const token = crypto.randomUUID();
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('title', 'Isolated code runner');
    frame.src = '/runner';
    const timeout = setTimeout(() => finish(undefined, 'The isolated runner did not respond.'), browserRunnerLimits.responseMilliseconds);
    function finish(results?: TestResult[], error?: string) {
      clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      frame.remove();
      if (error) reject(new Error(error));
      else resolve(results!);
    }
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.ready) frame.contentWindow?.postMessage({ code, casesJson, token }, '*');
      else if (event.data?.token === token) {
        if (event.data.error) finish(undefined, String(event.data.error));
        else try{finish(resultPayload(event.data.payload,cases));}
        catch(error){finish(undefined,error instanceof Error?error.message:'The code runner returned invalid results.');}
      }
    }
    window.addEventListener('message', onMessage);
    document.body.append(frame);
  });
}
