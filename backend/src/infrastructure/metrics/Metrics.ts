interface Sample { name: string; labels: Record<string, string>; value: number }
interface Distribution { name: string; labels: Record<string, string>; sum: number; count: number; buckets: number[] }

export class MetricsCollector {
  private counters = new Map<string, Sample>();
  private gauges = new Map<string, Sample>();
  private histograms = new Map<string, Distribution>();
  private start = Date.now();
  private readonly bounds = [0.05, 0.1, 0.5, 1, 5, 30];
  private key(name: string, labels: Record<string,string>) {
    return JSON.stringify([name, Object.entries(labels).sort(([a],[b]) => a.localeCompare(b))]);
  }
  increment(name: string, labels: Record<string,string> = {}, value = 1) {
    const key = this.key(name, labels);
    const sample = this.counters.get(key) ?? { name, labels: { ...labels }, value: 0 };
    sample.value += value; this.counters.set(key, sample);
  }
  setGauge(name: string, value: number, labels: Record<string,string> = {}) {
    this.gauges.set(this.key(name, labels), { name, labels: { ...labels }, value });
  }
  observe(name: string, value: number, labels: Record<string,string> = {}) {
    const key = this.key(name, labels);
    const h = this.histograms.get(key) ?? { name, labels: { ...labels }, sum: 0, count: 0, buckets: this.bounds.map(() => 0) };
    h.sum += value; h.count++;
    this.bounds.forEach((bound, i) => { if (value <= bound) h.buckets[i]++; });
    this.histograms.set(key, h);
  }
  private labels(labels: Record<string,string>) {
    const entries = Object.entries(labels);
    return entries.length ? '{' + entries.map(([k,v]) => k + '=' + JSON.stringify(v)).join(',') + '}' : '';
  }
  getMetrics() {
    const lines = ['# TYPE testforge_uptime_seconds gauge', 'testforge_uptime_seconds ' + Math.floor((Date.now()-this.start)/1000)];
    const declared = new Set<string>();
    for (const [type, samples] of [['counter',this.counters],['gauge',this.gauges]] as const) {
      for (const s of samples.values()) {
        const name = 'testforge_' + s.name;
        if (!declared.has(name)) { lines.push('# TYPE ' + name + ' ' + type); declared.add(name); }
        lines.push(name + this.labels(s.labels) + ' ' + s.value);
      }
    }
    for (const h of this.histograms.values()) {
      const name = 'testforge_' + h.name;
      if (!declared.has(name)) { lines.push('# TYPE ' + name + ' histogram'); declared.add(name); }
      this.bounds.forEach((bound,i) => lines.push(name + '_bucket' + this.labels({ ...h.labels, le: String(bound) }) + ' ' + h.buckets[i]));
      lines.push(name + '_bucket' + this.labels({ ...h.labels, le: '+Inf' }) + ' ' + h.count);
      lines.push(name + '_sum' + this.labels(h.labels) + ' ' + h.sum, name + '_count' + this.labels(h.labels) + ' ' + h.count);
    }
    return lines.join('\n') + '\n';
  }
  reset() { this.counters.clear(); this.gauges.clear(); this.histograms.clear(); this.start = Date.now(); }
}
export const metrics = new MetricsCollector();
export default metrics;
