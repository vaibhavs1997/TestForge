import { ValidationError } from '../../shared/errors.js';

type ObjectValue = Record<string, unknown>;
export interface ContractChange {
  method: string;
  path: string;
  kind: string;
  location: string;
  severity: 'breaking' | 'review' | 'compatible';
}
const methods = new Set(['get','put','post','delete','options','head','patch','trace']);
function object(value: unknown): ObjectValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
}
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
}
function operations(contract: ObjectValue) {
  const result = new Map<string, ObjectValue>();
  for (const [path, item] of Object.entries(object(contract.paths))) {
    for (const [method, operation] of Object.entries(object(item))) {
      if (methods.has(method.toLowerCase())) result.set(method.toUpperCase() + ' ' + path, object(operation));
    }
  }
  return result;
}
export function compareContracts(previous: ObjectValue, candidate: ObjectValue): ContractChange[] {
  if (!candidate || !candidate.paths || typeof candidate.paths !== 'object' || Array.isArray(candidate.paths)) {
    throw new ValidationError('An OpenAPI contract with paths is required.');
  }
  const old = operations(previous), next = operations(candidate);
  const changes: ContractChange[] = [];
  for (const [key, before] of old) {
    const separator = key.indexOf(' ');
    const method = key.slice(0,separator), path = key.slice(separator+1);
    const add = (kind: string, location: string, severity: ContractChange['severity']) =>
      changes.push({ method, path, kind, location, severity });
    const after = next.get(key);
    if (!after) { add('operation-removed','operation','breaking'); continue; }
    const params = (op: ObjectValue) => new Map((Array.isArray(op.parameters) ? op.parameters : [])
      .map(p => { const v = object(p); return [String(v.in) + ':' + String(v.name), v] as const; }));
    const oldParams = params(before), newParams = params(after);
    for (const [name, param] of newParams) {
      const prior = oldParams.get(name);
      if (param.required === true && prior?.required !== true) add('required-parameter-added', 'parameters/' + name, 'breaking');
      if (prior && object(prior.schema).type !== object(param.schema).type) add('parameter-type-changed', 'parameters/' + name, 'breaking');
    }
    const schemaDiff = (a: unknown, b: unknown, location: string, request: boolean, depth = 0) => {
      if (depth > 20) { add('schema-depth-limit', location, 'review'); return; }
      const left = object(a), right = object(b);
      if (left.$ref || right.$ref) {
        if (left.$ref !== right.$ref) add('schema-reference-changed', location, 'review');
        return;
      }
      if (left.type && right.type && left.type !== right.type) add('schema-type-changed', location, 'breaking');
      const oldRequired = strings(left.required), newRequired = strings(right.required);
      for (const field of newRequired) if (request && !oldRequired.includes(field)) add('required-field-added', location + '/' + field, 'breaking');
      for (const field of oldRequired) if (!request && !newRequired.includes(field)) add('response-required-removed', location + '/' + field, 'breaking');
      const lp = object(left.properties), rp = object(right.properties);
      for (const field of Object.keys(lp)) {
        if (!(field in rp)) add('field-removed', location + '/' + field, request ? 'review' : 'breaking');
        else schemaDiff(lp[field], rp[field], location + '/' + field, request, depth+1);
      }
      if (left.items && right.items) schemaDiff(left.items,right.items,location + '/items',request,depth+1);
      const le = strings(left.enum), re = strings(right.enum);
      if (le.length && re.length && le.some(v => !re.includes(v))) add('enum-narrowed',location,'breaking');
    };
    const contentDiff = (a: unknown, b: unknown, location: string, request: boolean) => {
      const lc = object(object(a).content), rc = object(object(b).content);
      for (const type of Object.keys(lc)) {
        if (!(type in rc)) add('media-type-removed',location + '/' + type,'breaking');
        else schemaDiff(object(lc[type]).schema,object(rc[type]).schema,location + '/' + type,request);
      }
    };
    if (object(after.requestBody).required === true && object(before.requestBody).required !== true)
      add('request-body-required','requestBody','breaking');
    contentDiff(before.requestBody,after.requestBody,'requestBody',true);
    const lr = object(before.responses), rr = object(after.responses);
    for (const status of Object.keys(lr)) {
      if (!(status in rr)) add('response-removed','responses/' + status,'breaking');
      else contentDiff(lr[status],rr[status],'responses/' + status,false);
    }
  }
  for (const key of next.keys()) if (!old.has(key)) {
    const i = key.indexOf(' ');
    changes.push({ method:key.slice(0,i), path:key.slice(i+1), kind:'operation-added', location:'operation', severity:'compatible' });
  }
  return changes;
}
