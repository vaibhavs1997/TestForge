import { performance } from 'node:perf_hooks';
import { pageRows, parseRowPage } from '../backend/dist/application/test-data/RowPage.js';

for (const count of [100, 1000, 10000, 100000]) {
  const rows = Array.from({ length: count }, (_, index) => ({
    id: String(index), projectId: 'benchmark', datasetId: 'benchmark',
    values: { name: 'Customer ' + index }, createdAt: index, updatedAt: index,
  }));
  const options = parseRowPage({ limit: '25', search: 'customer', sortBy: 'value:name' });
  const samples = [];
  for (let iteration = 0; iteration < 6; iteration++) {
    const start = performance.now();
    const result = pageRows(rows, options);
    if (result.items.length !== 25 || result.total !== count) throw new Error('Unexpected page result');
    if (iteration) samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  console.log(count + ' rows: median ' + samples[2].toFixed(2) + ' ms');
}
