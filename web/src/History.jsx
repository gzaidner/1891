import React from 'react';
import { api, fmtDate, fmtTime } from './api.js';

const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export default function History({ state, setDate, goTab, notify }) {
  const dl = (date, kind) => api.download(date, kind).catch(e => notify(e.message));
  const days = state.days;
  return (
    <div className="page">
      <section className="panel">
        <div className="panel-h"><h2>היסטוריה לפי תאריך</h2></div>
        {!days.length && <div className="empty">עדיין לא הועלו קבצים.</div>}
        <div className="history">
          {days.map(d => (
            <div className="hist-row" key={d.date}>
              <div className="hist-date">
                <b>{fmtDate(d.date)}</b>
                <span className="muted small">יום {WEEKDAYS[new Date(d.date + 'T12:00:00').getDay()]}</span>
              </div>
              <div className="hist-meta muted small">
                <span dir="auto">{d.rawName}</span> · הועלה {fmtTime(d.uploadedAt)}
                {d.generatedAt ? ` · הופק ${fmtTime(d.generatedAt)}` : ' · טרם הופק'}
              </div>
              <div className="hist-actions">
                {d.generatedAt && <button className="btn small" onClick={() => dl(d.date, 'both')}>⬇ דמ"ח + שבצ"ק</button>}
                <button className="btn small link" onClick={() => { setDate(d.date); goTab('daily'); }}>פתח</button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
