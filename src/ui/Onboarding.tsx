import {type ReactNode, useEffect, useState} from 'react';
import {Icon, Logo} from './ui';

/** Static mock-ups built from the real UI classes, so the tour never drifts from the product. */
function Mock({children}: {children: ReactNode}) {
  return <div className="tour-mock" aria-hidden="true" inert>{children}</div>;
}

const steps = [
  {
    title: 'Lint while you design',
    body: 'Select a frame and TokenLint checks it live. It flags colors, spacing, radii, type, strokes and opacity that use raw values or primitives instead of semantic tokens.',
    art: <Mock>
      <div className="card">
        <div className="card-head is-static"><span className="title">Button / Primary</span></div>
        <div className="issue"><div className="issue-main">
          <span className="field">Fill</span>
          <span className="value"><i className="swatch" style={{backgroundColor: '#3B82F6'}}/>#3B82F6</span>
          <span className="badge" data-tone="danger">Raw value</span></div></div>
        <div className="issue"><div className="issue-main">
          <span className="field">Padding left</span><span className="value">14</span>
          <span className="badge" data-tone="danger">Raw value</span></div></div>
      </div>
    </Mock>
  },
  {
    title: 'Fix it in one click',
    body: 'An exact match shows up as a suggestion: Bind keeps the value and swaps in the token. Values just a little off can be snapped in bulk after you review every change. One ⌘Z undoes the batch.',
    art: <Mock>
      <div className="card">
        <div className="issue"><div className="issue-main">
          <span className="field">Fill</span>
          <span className="value"><i className="swatch" style={{backgroundColor: '#3B82F6'}}/>#3B82F6</span></div>
          <div className="issue-action"><button className="suggest" tabIndex={-1}><span className="token">color/brand/primary</span><span className="go">Bind</span></button></div></div>
        <div className="bulk is-snap"><span>Snap <b>6</b> values to the nearest token</span></div>
      </div>
    </Mock>
  },
  {
    title: 'Point it at your tokens',
    body: 'Mark which variable collections are Semantic. Those are offered when binding; primitives are flagged, never offered. Report mode shows coverage across a page or the whole file.',
    art: <Mock>
      {[['Colors', 'Semantic'], ['Base palette', 'Primitive']].map(([name, role]) => <div className="role-row" key={name}>
        <span className="name">{name}</span>
        <div className="seg">{['Semantic', 'Primitive', 'Other'].map(r => <button key={r} tabIndex={-1} aria-pressed={r === role}>{r}</button>)}</div>
      </div>)}
    </Mock>
  }
];

export function Onboarding({first, done}: {first: boolean; done: () => void}) {
  const [i, setI] = useState(0);
  const last = i === steps.length - 1, step = steps[i];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && done();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [done]);

  return <section className="sheet tour" role="dialog" aria-label="How TokenLint works">
    <header className="tour-top">
      <div className="brand"><Logo size={24}/><strong>TokenLint</strong></div>
      <button className="ghost" onClick={done}>{first ? 'Skip' : 'Close'}</button>
    </header>
    <div className="tour-body" key={i}>
      {step.art}
      <h2>{step.title}</h2>
      <p className="meta">{step.body}</p>
    </div>
    <footer className="tour-foot">
      <span className="meta" role="status">{i + 1} of {steps.length}</span>
      <div className="dots" aria-hidden="true">{steps.map((_, n) => <i key={n} data-on={n === i || undefined}/>)}</div>
      <div className="actions">
        {i > 0 && <button onClick={() => setI(i - 1)}><Icon name="back"/>Back</button>}
        <button className="primary" autoFocus onClick={() => last ? done() : setI(i + 1)}>
          {last ? (first ? 'Set up collections' : 'Done') : 'Next'}</button>
      </div>
    </footer>
  </section>;
}
