import {useState} from 'react';
import type {Report, ReportScope} from '../shared/report';
import {toCsv, toMarkdown} from '../shared/report';
import {Icon} from './ui';

export type Progress = {layers: number; page?: string; step?: number; of?: number};

/** Clipboard API is unavailable in plugin iframes; a selected textarea works. */
function copy(text: string) {
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}
function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], {type: 'text/csv;charset=utf-8'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const pct = (p: number|null) => p === null ? '—' : Math.round(p) + '%';
const slug = (s: string) => s.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'file';

function Meter({value}: {value: number|null}) {
  // Same thresholds everywhere so a glance reads as good, attention or poor.
  const tone = value === null ? 'neutral' : value >= 75 ? 'success' : value >= 50 ? 'warning' : 'danger';
  return <div className="meter" data-tone={tone} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value ?? 0)}>
    <i style={{width: (value ?? 0) + '%'}}/>
  </div>;
}

export function ReportView({report, busy, progress, run, cancel, notify}: {
  report: Report|null;
  busy: boolean;
  progress: Progress;
  run: (scope: ReportScope) => void;
  cancel: () => void;
  notify: (text: string, ok: boolean) => void;
}) {
  const [scope, setScope] = useState<ReportScope>(report?.scope ?? 'file');
  const [allFrames, showAllFrames] = useState(false);

  return <>
    <section className="scanbar">
      <div className="seg" role="group" aria-label="Report scope">
        <button aria-pressed={scope === 'page'} onClick={() => setScope('page')}>This page</button>
        <button aria-pressed={scope === 'file'} onClick={() => setScope('file')}>Whole file</button>
      </div>
      {busy ? <div className="scan-state">
        <span className="meta pulse truncate">{progress.of && progress.of > 1 ? 'Page ' + progress.step + ' of ' + progress.of + ' · ' : ''}
          {progress.layers} layers</span>
        <button onClick={cancel}>Cancel</button>
      </div> : <button className="primary" onClick={() => run(scope)}>{report ? 'Create again' : 'Create report'}</button>}
    </section>

    {!report ? <section className="empty intro">
      <h2>Report for design system owners</h2>
      <p className="meta">A read-only summary: coverage by category and by frame, the raw values that repeat most
        (often a missing token), and primitives used directly. Export it as Markdown or CSV.
        {scope === 'file' && ' Checking every page of a large file can take a while.'}</p>
    </section> : <div className={'report' + (busy ? ' is-stale' : '')}>
      <section className="summary">
        <p className="meta truncate">{report.file} · {report.scope === 'file' ? report.pages + (report.pages === 1 ? ' page' : ' pages') : 'one page'}
          {' '}· {new Date(report.date).toLocaleString()}</p>
        <div className="score">
          <strong>{pct(report.total.percentage)}</strong><span>token coverage</span>
        </div>
        <Meter value={report.total.percentage}/>
        <p className="meta">{report.total.valid} of {report.total.eligible} properties use semantic tokens · {report.layers} layers
          {report.total.ignored > 0 && ' · ' + report.total.ignored + ' ignored'}</p>
      </section>

      <section className="block">
        <h3>By category</h3>
        <div className="bars">{report.groups.map(g => <div key={g.group} className="bar-row">
          <span>{g.group}</span><Meter value={g.percentage}/><b>{pct(g.percentage)}</b>
          <span className="meta">{g.issues} issues</span>
        </div>)}</div>
      </section>

      {report.frames.length > 0 && <section className="block">
        <h3>Lowest coverage</h3>
        <ol className="ranked">{report.frames.slice(0, allFrames ? 50 : 8).map(f => <li key={f.page + f.frame}>
          <span className="truncate">{report.scope === 'file' && <span className="meta">{f.page} / </span>}{f.frame}</span>
          <b>{pct(f.percentage)}</b><span className="meta count-col">{f.issues} issues</span>
        </li>)}</ol>
        {report.frames.length > 8 && <button className="link" onClick={() => showAllFrames(!allFrames)}>
          {allFrames ? 'Show fewer' : 'Show all ' + report.frames.length}</button>}
      </section>}

      {report.raw.length > 0 && <section className="block">
        <h3>Most repeated raw values</h3>
        <p className="meta">Values without a variable. “No token nearby” often means the system is missing one.</p>
        <ul className="ranked raw">{report.raw.map(v => <li key={v.key}>
          <span className="value">{v.value.startsWith('#') && <i className="swatch" style={{backgroundColor: v.value}}/>}
            <span className="truncate">{v.value}</span></span>
          <span className="meta truncate">{v.category}</span>
          <b>{v.count}×</b>
          {!v.suggestion ? <span className="badge" data-tone="warning">No token nearby</span> :
            v.suggestion.match === 'exact' ? <span className="badge" data-tone="success" title="Exact match exists">{v.suggestion.name}</span> :
              <span className="badge" data-tone="neutral" title={v.suggestion.explanation}>≈ {v.suggestion.name}</span>}
        </li>)}</ul>
      </section>}

      {report.primitives.length > 0 && <section className="block">
        <h3>Primitives used directly</h3>
        <p className="meta">Candidates for a semantic alias.</p>
        <ul className="ranked">{report.primitives.map(p => <li key={p.variable}>
          <span className="token truncate">{p.variable}</span><b>{p.count}×</b>
        </li>)}</ul>
      </section>}
    </div>}

    {report && !busy && <div className="export-bar">
      <span className="meta">Export</span>
      <span className="spacer"/>
      <button onClick={() => notify(copy(toMarkdown(report)) ? 'Summary copied as Markdown.' : 'Copy failed.', true)}>
        Copy summary</button>
      <button onClick={() => {
        try {
          download('token-report-' + slug(report.file) + '.csv', toCsv(report));
        } catch {
          notify(copy(toCsv(report)) ? 'Download unavailable here, so the CSV was copied instead.' : 'Export failed.', false);
        }
      }}><Icon name="download"/>Download CSV</button>
    </div>}
  </>;
}
