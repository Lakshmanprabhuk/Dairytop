import { useEffect, useMemo, useState } from 'react';
import { rpc } from './utils/dmisData.js';
import { usageReport } from './utils/usageReport.js';
import { TRACKED_PAGES } from './utils/analytics.js';
import { questionText } from './utils/chatQA.js';

const number = value => value.toLocaleString('en-GB');
const dateLabel = value => { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
const timeLabel = value => new Date(value).toLocaleTimeString('en-GB');
const duration = value => value >= 1000 ? (value / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 }) + ' s' : number(value) + ' ms';
const VISUAL_CSS = `
.ua-visual{height:100%;overflow:auto;padding:4px 6px;color:#1F3741;font:14px Inter,system-ui,sans-serif;}
.ua-visual .ua-visual{height:auto;overflow:visible;padding:0;}
.ua-row{padding:12px 4px;border-bottom:1px solid #EDF2F4;}
.ua-row:last-child{border-bottom:0;}
.ua-row-label{display:flex;align-items:baseline;justify-content:space-between;gap:14px;margin-bottom:8px;}
.ua-row-name{line-height:1.45;overflow-wrap:anywhere;min-width:0;font-weight:600;}
.ua-row-value{flex-shrink:0;text-align:right;font-weight:700;font-variant-numeric:tabular-nums;line-height:1.45;}
.ua-detail{display:block;color:#667D88;font-size:11px;font-weight:400;margin-top:3px;}
.ua-track{height:9px;border-radius:4px;background:#EDF3F6;overflow:hidden;}
.ua-fill{height:100%;border-radius:4px;background:#35AFE1;}
.ua-note{color:#667D88;font-size:11px;margin:8px 4px 0;line-height:1.5;}
.ua-summary{display:flex;gap:10px;flex-wrap:wrap;padding:6px 4px 12px;}
.ua-summary-item{background:#F1F7FA;border-radius:6px;padding:10px 12px;flex:1;min-width:130px;}
.ua-summary-item b{display:block;font-size:19px;font-variant-numeric:tabular-nums;}
.ua-summary-item span{display:block;font-size:11px;line-height:1.5;margin-top:4px;}
.ua-timeline{margin:0;padding:0 4px;list-style:none;}
.ua-timeline li{display:grid;grid-template-columns:75px minmax(0,1fr);gap:16px;padding:12px 0;border-bottom:1px solid #EDF2F4;}
.ua-timeline time{font-size:12px;color:#667D88;font-variant-numeric:tabular-nums;}
.ua-timeline strong{font-size:13px;overflow-wrap:anywhere;}
@media(max-width:600px){.ua-row-label{gap:8px;}.ua-row-value{max-width:45%;}.ua-detail{font-size:11px;}}
`;

function CountBars({ rows, unit, preserveOrder = false, denominator, empty = 'No activity recorded in this period' }) {
  const ordered = preserveOrder ? rows : [...rows].sort((a, b) => b[1] - a[1]);
  const shown = ordered.slice(0, 8);
  const maximum = denominator ?? Math.max(0, ...rows.map(row => row[1]));
  if (!rows.length) return <div className="ug-empty">{empty}</div>;
  return <div className="ua-visual">
    {shown.map(([name, value, detail, display], index) => <div className="ua-row" key={index}>
      <div className="ua-row-label"><span className="ua-row-name">{name}{detail && <span className="ua-detail">{detail}</span>}</span>
        <span className="ua-row-value">{display || number(value) + ' ' + (value === 1 ? unit.replace(/s$/, '') : unit)}</span></div>
      <div className="ua-track" aria-hidden="true"><div className="ua-fill" style={{ width: maximum ? Math.min(100, value / maximum * 100) + '%' : '0%' }} /></div>
    </div>)}
    {rows.length > shown.length && <p className="ua-note">Showing {shown.length} of {rows.length}. Table shows every item.</p>}
  </div>;
}

const MEASURE_NAMES = {
  download: 'Data download', parse: 'Data preparation', sign_in: 'Sign-in',
  page_ready: 'Page display', longtask: 'Busy browser tasks',
  'largest-contentful-paint': 'Browser content display', event: 'Slow interaction samples',
};
const EVENT_NAMES = {
  session_start: 'Signed-in session started', page_open: 'Opened a page', section_seen: 'Viewed a page section',
  section_time: 'Spent time on a page', click: 'Clicked a control', filter: 'Changed a filter', chat: 'Used the chatbot',
  performance: 'Recorded response time', snapshot: 'Loaded a data export', drilldown: 'Opened a detail view',
  exposure: 'Viewed a chart or KPI', filter_result: 'Displayed filtered results', chart: 'Interacted with a chart',
  chat_question: 'Asked a chatbot question', chat_feedback: 'Rated a chatbot answer', error: 'Encountered an error',
};

export default function AdvancedUsage({ range, user, nonce, Panel, pageLabel, liveData, users = [] }) {
  const [events, setEvents] = useState([]), [state, setState] = useState('loading');
  const [selected, setSelected] = useState('');
  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState('loading');
    const to = new Date(), from = new Date(to);
    if (range === 'today') {
      from.setTime(Math.floor((to.getTime() + 19800000) / 86400000) * 86400000 - 19800000);
    } else from.setTime(to.getTime() - Math.min(180, Number(range) || 30) * 86400000);
    (async () => {
      const collected = [];
      let after = 0, more = true;
      while (more && collected.length < 50000 && active) {
        const batch = await rpc('dmis_usage_events', { p_from: from.toISOString(), p_to: to.toISOString(), p_user: user || null, p_after: after });
        if (!Array.isArray(batch)) throw new Error('Invalid analytics response');
        collected.push(...batch);
        more = batch.length === 1000;
        after = batch.at(-1)?.id || after;
      }
      if (active) { setEvents(collected); setState(more ? 'limited' : 'ready'); }
    })().catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, [range, user, nonce]);
  const report = useMemo(() => usageReport(events), [events]);
  const label = id => TRACKED_PAGES.includes(id) ? pageLabel(TRACKED_PAGES.indexOf(id) + 1) : id;
  const component = value => {
    const [page, ...rest] = value.split(' / ');
    return [label(page), ...rest].join(' / ');
  };
  const session = report.sessions.find(item => item.id === selected);
  const funnel = report.funnel.map((count, index) => [
    ['Opened a page', 'Then changed a filter', 'Then opened a detail view'][index], count,
    index && report.funnel[index - 1] ? Math.round(count / report.funnel[index - 1] * 100) + '%' : '\u2014',
  ]);
  const funnelBars = funnel.map(([name, count, rate], index) => [
    name, count, index ? rate === '\u2014' ? 'No sessions reached the previous step' : rate + ' of sessions at the previous step continued' : 'Starting point',
  ]);
  const paths = report.paths.filter(([path]) => { const [from, to] = path.split(' \u2192 '); return from !== to; }).map(([path, count]) => [path.split(' \u2192 ').map(label).join(' \u2192 '), count]);
  const filters = [
    ['Sessions using filters', report.filterVisits], ['Sessions with 3+ filter changes', report.repeatedFilters],
    ['Empty result measurements', report.emptyResults], ...report.filters.map(([name, count]) => [component(name), count]),
  ];
  const panels = report.exposures.map(([name, count]) => [component(name), count]);
  const adoption = report.adoption.map(([page, ...counts]) => [label(page), ...counts]);
  const snapshots = [...report.snapshots.map(([date, count]) => [dateLabel(date), count]), ['Sessions with an export over 2 days old', report.staleSessions]];
  const feedback = report.feedback.map(([name, count]) => {
    const split = name.lastIndexOf(' / ');
    const id = name.slice(0, split), action = name.slice(split + 3);
    let question = 'Chatbot question';
    try { question = questionText(liveData, id, 'en') || question; } catch { /* old or unavailable question */ }
    const rating = { asked: 'Asked', up: 'Positive feedback', down: 'Negative feedback', like: 'Positive feedback', dislike: 'Negative feedback' }[action] || action;
    return [question + ' \u2014 ' + rating, count];
  });
  const releaseRows = report.releases.map(([release, ...values]) => {
    const firstEvent = events.filter(event => (event.detail?.release || 'Before instrumentation') === release)
      .reduce((first, event) => first && first < event.at ? first : event.at, '');
    return [release === 'Before instrumentation' ? 'Before the tracking upgrade' : 'First seen ' + dateLabel(firstEvent) + ', ' + timeLabel(firstEvent), ...values];
  });
  const timeline = session?.events.map(event => [
    timeLabel(event.at), label(event.page_id || '\u2014'), event.event, event.detail?.kind || event.target || '\u2014',
  ]) || [];
  const empty = state === 'loading' ? 'Loading activity\u2026' : 'No activity recorded in this period';
  const reports = [
    {
      title: 'From Page View to Detail', subtitle: 'Recorded steps in order within the same session',
      headers: ['Step', 'Sessions', 'Continued from previous step'], rows: funnel,
      visual: <CountBars rows={funnelBars} unit="sessions" preserveOrder denominator={report.funnel[0]} />,
    },
    {
      title: 'Most Common Page Moves', subtitle: 'Moves between different pages, from start to destination',
      headers: ['From page \u2192 next page', 'Moves'], rows: paths,
      visual: <CountBars rows={paths} unit="moves" empty={empty} />,
    },
    {
      title: 'People Using Each Page', subtitle: 'Distinct users during the selected period',
      headers: ['Page', 'Users', 'Page opens', 'Users in last 7 days'], rows: adoption,
      visual: <CountBars rows={adoption.map(row => [row[0], row[1], number(row[2]) + ' page opens'])} unit="users" empty={empty} />,
    },
    {
      title: 'People Who Came Back', subtitle: 'People returning the following week, grouped by first activity in this period',
      headers: ['Week first seen (UTC)', 'People', 'Returned the following week'], rows: report.cohorts.map(([date, total, returned]) => [dateLabel(date), total, returned === 'Pending' ? 'Available after ' + dateLabel(Date.parse(date) + 14 * 86400000) : returned]),
      visual: <div className="ua-visual">{report.cohorts.length ? report.cohorts.map(([date, total, returned]) => (
        <div className="ua-row" key={date}><div className="ua-row-label"><span className="ua-row-name">Week of {dateLabel(date)}<span className="ua-detail">{number(total)} {total === 1 ? 'person' : 'people'} first seen</span></span>
          <span className="ua-row-value">{returned === 'Pending' ? 'Available after ' + dateLabel(Date.parse(date) + 14 * 86400000) : number(returned) + ' of ' + number(total) + ' returned'}{returned !== 'Pending' && <span className="ua-detail">{Math.round(returned / total * 100)}% returned the following week</span>}</span></div>
          {returned !== 'Pending' && <div className="ua-track" aria-hidden="true"><div className="ua-fill" style={{ width: returned / total * 100 + '%' }} /></div>}
        </div>)) : <div className="ug-empty">{empty}</div>}</div>,
    },
    {
      title: 'How People Use Filters', subtitle: 'Recorded filter changes; an empty result can be a valid search',
      headers: ['Measure', 'Count'], rows: filters,
      visual: <div className="ua-visual"><div className="ua-summary">
        <div className="ua-summary-item"><b>{number(report.filterVisits)}</b><span>sessions used filters</span></div>
        <div className="ua-summary-item"><b>{number(report.repeatedFilters)}</b><span>sessions changed filters 3+ times</span></div>
        <div className="ua-summary-item"><b>{number(report.emptyResults)}</b><span>empty result measurements</span></div>
      </div><CountBars rows={report.filters.map(([name, count]) => [component(name), count])} unit="changes" empty="No filter changes recorded" /></div>,
    },
    {
      title: 'Charts & KPIs People Saw', subtitle: 'Counted once per page visit when at least half was visible',
      headers: ['Page / component', 'Page visits'], rows: panels,
      visual: <CountBars rows={panels} unit="visits" empty={empty} />,
    },
    {
      title: 'Chatbot Questions & Feedback', subtitle: 'Question selections and feedback clicks',
      headers: ['Question / interaction', 'Count'], rows: feedback,
      visual: <CountBars rows={feedback} unit="selections" empty="No questions or feedback recorded yet" />,
    },
    {
      title: 'Data Exports People Viewed', subtitle: 'Number of sessions that loaded each export date',
      headers: ['Export date', 'Sessions'], rows: snapshots,
      visual: <div className="ua-visual"><div className="ua-summary"><div className="ua-summary-item"><b>{number(report.staleSessions)}</b><span>sessions loaded data more than 2 days old</span></div></div>
        <CountBars rows={report.snapshots.map(([date, count]) => [dateLabel(date), count])} unit="sessions" empty={empty} /></div>,
    },
    {
      title: 'Loading & Response Speed', subtitle: 'Typical recorded time \u00b7 shorter bars mean faster responses',
      headers: ['Measurement', 'Samples', 'Typical time (median)', '95% of samples finished within'], rows: report.performance.map(([name, count, median, p95]) => [MEASURE_NAMES[name] || name, count, duration(median), duration(p95)]),
      visual: <CountBars rows={report.performance.map(([name, count, median]) => [MEASURE_NAMES[name] || name, median, number(count) + ' samples', duration(median)])} unit="ms" empty={empty} />,
    },
    {
      title: 'Problems People Encountered', subtitle: 'Recorded failures during use',
      headers: ['Category / status', 'Occurrences'], rows: report.errors,
      visual: <CountBars rows={report.errors.map(([name, count]) => {
        const category = name.split(' / ')[0];
        return [({ javascript: 'Page error', unhandled_promise: 'Background action failed', data_load: 'Data could not load', sign_in: 'Sign-in failed' })[category] || category, count];
      })} unit="errors" empty="No errors recorded in this period" />,
    },
    {
      title: 'Visits by App Version', subtitle: 'Versions are labelled by when they first appear in the selected period',
      headers: ['Version first seen', 'Sessions', 'Errors', 'Sessions opening details', 'Download time (95% of samples)', 'Release ID'],
      rows: releaseRows.map((row, index) => [...row.slice(0, 4), typeof row[4] === 'number' ? duration(row[4]) : row[4], report.releases[index][0]]),
      visual: <CountBars rows={releaseRows.map(row => [row[0], row[1], number(row[2]) + ' errors recorded \u00b7 ' + number(row[3]) + (row[3] === 1 ? ' session opened details' : ' sessions opened details')])} unit="sessions" empty={empty} />,
    },
  ];
  const renderPanel = report => <Panel key={report.title} title={report.title} subtitle={report.subtitle} height={400}
    className="fin-fixed ug-panel" style={{ flex: 1 }} tableHeaders={report.headers} tableRows={report.rows} noZoom>
    {report.visual}
  </Panel>;
  const sessionName = item => users.find(person => person.id === item.user)?.name || 'User ' + item.user.slice(0, 8);
  const visibleEvents = session?.events.filter(event => !['section_time', 'performance', 'exposure'].includes(event.detail?.kind || event.event)) || [];
  return <>
    <style>{VISUAL_CSS}</style>
    {state === 'error' && <div className="ug-bar" role="alert">Could not load analytics. Use Refresh to retry.</div>}
    {state === 'limited' && <div className="ug-bar" role="status">Showing the first 50,000 events. Choose a shorter period for complete totals.</div>}
    {report.alerts.length > 0 && <div className="ug-bar" role="status"><span className="ug-lbl">Alerts</span><span>{report.alerts.join(' \u00b7 ')}</span></div>}
    {Array.from({ length: Math.ceil(reports.length / 2) }, (_, index) => (
      <div className="charts-row" key={index}>{reports.slice(index * 2, index * 2 + 2).map(renderPanel)}</div>
    ))}
    <div className="charts-row">
      <Panel title="What Happened During a Session" subtitle="Actions shown in time order; Table includes every measurement" height={420}
        className="fin-fixed ug-panel" style={{ flex: 1 }} noZoom tableHeaders={['Time', 'Page', 'Event', 'Measurement']} tableRows={timeline}
        controls={<label className="ug-session-control"><span className="ug-lbl">Session</span>
          <select className="ug-sel ug-session-select" aria-label="Session event timeline" value={session ? selected : ''} onChange={event => setSelected(event.target.value)}>
            <option value="">Choose a session</option>
            {report.sessions.slice(0, 100).map(item => <option key={item.id} value={item.id}>
              {new Date(item.at).toLocaleString('en-GB')}{' \u00b7 '}{sessionName(item)}{' \u00b7 '}{item.pages.length} page opens
            </option>)}
          </select>
        </label>}>
        {!session ? <div className="ug-empty">Choose a session to see what happened</div>
          : <div className="ua-visual">{visibleEvents.length ? <ol className="ua-timeline">{visibleEvents.map(event => (
            <li key={event.id}><time>{timeLabel(event.at)}</time><div>
              <strong>{EVENT_NAMES[event.detail?.kind || event.event] || 'Recorded activity'}</strong>
              <span className="ua-detail">{event.page_id ? label(event.page_id) : sessionName(session)}</span>
            </div></li>
          ))}</ol> : <div className="ug-empty">Only background measurements were recorded. Table shows the details.</div>}</div>}
      </Panel>
    </div>
  </>;
}
