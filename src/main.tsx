import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Analytics } from "@vercel/analytics/react"
import './styles.css';

type StationGateline = {
  naptanId: string;
  zone: string;
  mode?: string;
  modes?: string;
};

type Station = {
  name: string;
  zone: string;
  modes: string[];
};

type Fare = {
  time: string;
  message: string;
  cost: number | string;
};

type Concession = {
  name: string;
  capStart: string;
  capKey?: string;
};

type FareResult = {
  from: string;
  to: string;
  routes: FareRoute[];
};

type FareRoute = {
  lowZone?: number,
  highZone?: number,
  name: string;
  description: string;
  fares: Fare[];
};

type ConcessionCaps = {
  rail?: {
    peak?: Record<string, number>;
    'off-peak'?: Record<string, number>;
    weekly?: Record<string, number>;
    monthly?: Record<string, number>;
  };
  bus?: {
    single?: number;
    daily?: number;
    weekly?: number;
    monthly?: number;
  };
};

type CapData = Record<string, ConcessionCaps>;

type Journey = {
  id: number;
  day: number;
  from: string;
  to: string;
  cost: number;
  time: string;
  message: string;
  mode: string;
  zones: string;
  routeName?: string;
  routeDescription?: string;
  capExcluded?: boolean;
};

type StationPickerProps = {
  label: string;
  value: Station | null;
  onChange: (station: Station | null) => void;
  stations: Station[];
  exclude: Station | null;
};

const modeNames: Record<string, string> = {
  T: 'Tube',
  O: 'Overground',
  D: 'DLR',
  E: 'Elizabeth line',
  N: 'National Rail',
};

const fareTypeOptions: Concession[] = [
  { name: 'Adult', capStart: 'none', capKey: 'Adult' },
  { name: '18+ Student / Apprentice', capStart: 'none', capKey: 'Student-Apprentice' },
  { name: '16+ Zip', capStart: 'none', capKey: '16+Zip' },
  { name: '11-15 Zip', capStart: 'none', capKey: '11-15Zip' },
  { name: '5-10 Zip', capStart: 'none', capKey: '5-10Zip' },
  { name: 'Jobcentre Plus', capStart: 'none' },
];

const railcardOptions: Concession[] = [
  { name: 'No railcard', capStart: 'none' },
  { name: 'Railcards and Gold Cards', capStart: '09:30', capKey: 'Railcard' },
  { name: 'Disabled Persons Railcard', capStart: 'none' },
];

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
type AddDay = { label: string; day: number };

function formatTo1DpWithTrailingZero(value: number): string {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return rounded.toFixed(2);
}

function StationPicker({ label, value, onChange, stations, exclude }: StationPickerProps) {
  const [query, setQuery] = useState(value?.name ?? '');
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const matches = stations
    .filter((station) => station.name !== exclude?.name)
    .filter((station) => station.name.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 8);

  const choose = (station: Station) => {
    setQuery(station.name);
    onChange(station);
    setOpen(false);
  };

  const inputChanged = (event: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value);
    onChange(null);
    setOpen(true);
  };

  return (
    <div className={`picker ${open ? 'is-open' : ''}`} ref={wrapperRef}>
      <label htmlFor={label}>{label}</label>
      <div className={`input-shell ${open ? 'is-open' : ''}`}>
        <span className="station-pin" aria-hidden="true" />
        <input
          id={label}
          value={query}
          onChange={inputChanged}
          onFocus={() => setOpen(true)}
          placeholder="Type a station"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
        />
        {value && <span className="selected-mark" aria-label="Station selected">✓</span>}
      </div>
      {open && (
        <div className="results" role="listbox">
          {matches.length ? matches.map((station) => (
            <button className="result" type="button" key={station.name} onClick={() => choose(station)}>
              <span>
                <strong>{station.name}</strong>
                <small>{station.modes.map((mode) => modeNames[mode] ?? mode).join(' · ')}</small>
              </span>
              <span className="zone">Zone {station.zone}</span>
            </button>
          )) : <p className="empty-results">No matching stations</p>}
        </div>
      )}
    </div>
  );
}

function money(value: number) {
  return `£${value.toFixed(2)}`;
}

function FareResults({ result, start, end, addDays, onAdd }: {
  result: FareResult | null;
  start: Station | null;
  end: Station | null;
  addDays: AddDay[];
  onAdd: (fare: Fare, route: FareRoute, period: string, day: number) => void;
}) {
  const [peakPeriod, setPeakPeriod] = useState('Morning peak');
  const [offPeakPeriod, setOffPeakPeriod] = useState('Off peak');
  if (!result) {
    return (
      <section className="fare-results fare-results-empty" aria-live="polite">
        <p className="eyebrow">Pay as you go</p>
        <p className="empty-fares-copy">Select stations and click 'Find single journey fare' to view routes and add journeys to your week.</p>
      </section>
    );
  }
  return (
    <section className="fare-results" aria-live="polite">
      <div className="result-heading">
        <div>
          <p className="eyebrow">Pay as you go</p>
          <h2>{result.from} <span>to</span> {result.to}</h2>
        </div>
        {/* <span className="success-dot">Route found</span> */}
      </div>
      {result.routes.map((route, routeIndex) => (
        <div className="fare-route" key={`${route.name}-${routeIndex}`}>
          <div className="fare-route-heading">
            <strong>{route.name}</strong>
            {route.description && route.description.trim().toLowerCase() !== 'default route' && (
              <span className="fare-route-description">{route.description}</span>
            )}
          </div>
          <div className="fare-list">
            {[...route.fares].sort((a, b) => {
              const periodOrder = (time: string) => {
                const normalized = time.toLowerCase().replace(/-/g, ' ').trim().replace(/\s+/g, ' ');
                return ({ 'peak': 0, 'off peak': 1 } as Record<string, number>)[normalized] ?? 2;
              };
              return periodOrder(a.time) - periodOrder(b.time);
            }).map((fare, index) => (
              <article className="fare-card" key={`${route.name}-${fare.time}-${index}`}>
                <div>
                  <p className="fare-time">{fare.time}</p>
                  <p className="fare-message">{fare.message}</p>
                </div>
                <div className="fare-card-footer">
                  <div className="fare-card-controls">
                    <strong className="fare-price">£{fare.cost}</strong>
                    {normalizedPeriod(fare.time) === 'peak' && <select className="fare-period-select" value={peakPeriod} onChange={(event) => setPeakPeriod(event.target.value)} aria-label="Peak period">
                      <option>Morning peak</option>
                      <option>Evening peak</option>
                    </select>}
                    {normalizedPeriod(fare.time) === 'off peak' && <select className="fare-period-select" value={offPeakPeriod} onChange={(event) => setOffPeakPeriod(event.target.value)} aria-label="Off-peak period">
                      <option>Off peak</option>
                      <option>Off peak (before 06:30)</option>
                    </select>}
                    {start && end && <div className="add-day-buttons">{addDays.map(({ label, day }) => {
                      const isPeakCard = normalizedPeriod(fare.time) === 'peak';
                      const isOffPeakCard = normalizedPeriod(fare.time) === 'off peak';
                      const chosenPeriod = isPeakCard ? peakPeriod : isOffPeakCard ? offPeakPeriod : fare.time;
                      const weekendDisabled = isPeakCard && isWeekendDay(day);
                      return <button type="button" className="add-fare" key={day} disabled={weekendDisabled} onClick={() => onAdd(fare, route, chosenPeriod, day)}>Add to {label.slice(0, 3)}</button>;
                    })}</div>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function stationZones(zone: string): number[] {
  const zones = zone.match(/\d+/g)?.map(Number) ?? [];
  return zones.length ? zones : [2];
}

function highestZone(zone: string) {
  return Math.max(...stationZones(zone));
}

function zoneBand(start: Station, end: Station) {
  const startZones = stationZones(start.zone);
  const endZones = stationZones(end.zone);
  let bestStart = startZones[0];
  let bestEnd = endZones[0];
  let bestSpan = Infinity;
  let bestMax = Infinity;

  for (const a of startZones) {
    for (const b of endZones) {
      const span = Math.abs(a - b);
      const high = Math.max(a, b);
      if (span < bestSpan || (span === bestSpan && high < bestMax)) {
        bestSpan = span;
        bestMax = high;
        bestStart = a;
        bestEnd = b;
      }
    }
  }

  const low = Math.min(bestStart, bestEnd);
  const high = Math.max(bestStart, bestEnd);
  return low === high ? `${low}` : `${low}-${high}`;
}

function journeyMode(start: Station, end: Station) {
  const shared = start.modes.filter((mode) => end.modes.includes(mode));
  const modes = shared.length ? shared : start.modes;
  return modes.map((mode) => modeNames[mode] ?? mode).join(' / ') || 'Journey';
}

function normalizedPeriod(period: string) {
  return period.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ').trim();
}

function fareMatchesPeriod(fare: Fare, period: string) {
  const requested = normalizedPeriod(period);
  const text = normalizedPeriod(`${fare.time} ${fare.message}`);
  if (requested === 'off peak' || requested === 'off peak (before 06:30)') return text.includes('off peak');
  if (requested === 'morning peak') return text.includes('morning') || text.includes('06:30') || text.includes('09:30') || text.includes('0630') || text.includes('0930');
  if (requested === 'evening peak') return text.includes('evening') || text.includes('16:00') || text.includes('19:00') || text.includes('1600') || text.includes('1900');
  return text.includes(requested);
}

function isCapExcludedText(text: string) {
  return text.toLowerCase().includes('not included in caps and travelcards');
}

function chooseFare(
  result: FareResult,
  period: string,
  route?: Pick<FareRoute, 'name' | 'description'>,
) {
  const matchedRoute = route
    ? result.routes.find((candidate) => candidate.name === route.name && candidate.description === route.description)
    ?? result.routes.find((candidate) => candidate.description === route.description)
    ?? result.routes.find((candidate) => candidate.name === route.name)
    : undefined;
  const targetRoutes = matchedRoute ? [matchedRoute] : result.routes;
  const fares = targetRoutes.flatMap((item) => item.fares);
  const requested = normalizedPeriod(period);
  if (requested === 'morning peak' || requested === 'evening peak') {
    const peak = fares.find((fare) => fareMatchesPeriod(fare, period) && normalizedPeriod(fare.time).includes('peak'));
    if (peak) return { fare: peak, route: matchedRoute ?? targetRoutes[0] };
    const fallback = fares.find((fare) => normalizedPeriod(fare.time).includes('off peak')) ?? fares[0];
    return fallback ? { fare: fallback, route: matchedRoute ?? targetRoutes[0] } : undefined;
  }
  const selected = fares.find((fare) => fareMatchesPeriod(fare, period))
    ?? fares.find((fare) => normalizedPeriod(fare.time) === normalizedPeriod(period))
    ?? fares[0];
  return selected ? { fare: selected, route: matchedRoute ?? targetRoutes[0] } : undefined;
}

async function requestFare(from: string, to: string, concession: Concession) {
  const response = await fetch('/api/fares', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ start: from, end: to, concession: concession.name }),
  });
  const data = await response.json() as FareResult & { error?: string };
  if (!response.ok) throw new Error(data.error || 'Fare lookup failed.');
  return data;
}

function getConcessionCaps(caps: CapData | null, concession: Concession): ConcessionCaps | undefined {
  if (!caps) return undefined;
  return caps[concession.capKey ?? concession.name];
}

function isWeekendDay(day: number) {
  return day === 5 || day === 6;
}

function normalizeDisplayPeriod(period: string) {
  const normalized = normalizedPeriod(period);
  if (normalized === 'off peak (before 06:30)') return 'Off peak (before 06:30)';
  if (normalized === 'off peak') return 'Off peak';
  if (normalized === 'morning peak' || normalized === 'peak') return 'Morning peak';
  if (normalized === 'evening peak') return 'Evening peak';
  return period;
}

function isPeakCapPeriod(period: string) {
  const normalized = normalizedPeriod(period);
  return normalized === 'morning peak' || normalized === 'peak' || normalized === 'off peak (before 06:30)';
}

function toPence(amount: number) {
  return Math.round(amount * 100);
}

function cappedJourneys(
  entries: Journey[],
  dailyCap: number | undefined,
  busDailyCap: number | undefined,
  excludePeakRailFromCap = false,
) {
  let remainingPence = dailyCap !== undefined ? toPence(dailyCap) : Infinity;
  let busRemainingPence = busDailyCap !== undefined ? toPence(busDailyCap) : Infinity;
  return entries.map((journey) => {
    const costPence = toPence(journey.cost);
    if (journey.capExcluded || (excludePeakRailFromCap && journey.zones && isPeakCapPeriod(journey.time))) {
      return { journey, charged: costPence / 100 };
    }
    const maxPence = journey.mode === 'Bus'
      ? Math.min(remainingPence, busRemainingPence)
      : remainingPence;
    const chargedPence = Math.min(costPence, Math.max(0, maxPence));
    if (Number.isFinite(remainingPence)) remainingPence -= chargedPence;
    if (journey.mode === 'Bus' && Number.isFinite(busRemainingPence)) busRemainingPence -= chargedPence;
    return { journey, charged: chargedPence / 100 };
  });
}

function summarizeDay(
  day: number,
  dayJourneys: Journey[],
  concessionCaps: ConcessionCaps | undefined,
) {
  const eligibleJourneys = dayJourneys.filter((journey) => !journey.capExcluded);
  const zonedJourneys = eligibleJourneys.filter((journey) => journey.zones);
  const busJourneys = eligibleJourneys.filter((journey) => journey.mode === 'Bus');
  const busDailyCap = concessionCaps?.bus?.daily;

  let dailyCap: number | undefined;
  let capLabel: string | undefined;
  let chargedJourneys = cappedJourneys(dayJourneys, undefined, busDailyCap);

  if (zonedJourneys.length > 0) {
    const dayZone = zonedJourneys.reduce((zone, journey) => Math.max(zone, highestZone(journey.zones)), 2);
    const hasPeakRail = !isWeekendDay(day) && zonedJourneys.some((journey) => isPeakCapPeriod(journey.time));
    const peakCap = concessionCaps?.rail?.peak?.[`1-${dayZone}`];
    const offPeakCap = concessionCaps?.rail?.['off-peak']?.[`1-${dayZone}`];

    if (!hasPeakRail) {
      dailyCap = offPeakCap;
      capLabel = `Zones 1–${dayZone} (off-peak)`;
      chargedJourneys = cappedJourneys(dayJourneys, dailyCap, busDailyCap);
    } else {
      const peakCharged = cappedJourneys(dayJourneys, peakCap, busDailyCap);
      const peakEligiblePence = peakCharged
        .filter((item) => !item.journey.capExcluded)
        .reduce((sum, item) => sum + toPence(item.charged), 0);

      const offPeakPlusCharged = offPeakCap !== undefined
        ? cappedJourneys(dayJourneys, offPeakCap, busDailyCap, true)
        : undefined;
      const offPeakPlusEligiblePence = offPeakPlusCharged
        ?.filter((item) => !item.journey.capExcluded)
        .reduce((sum, item) => sum + toPence(item.charged), 0);

      if (
        offPeakPlusCharged &&
        offPeakPlusEligiblePence !== undefined &&
        offPeakPlusEligiblePence < peakEligiblePence
      ) {
        const peakRailPence = zonedJourneys
          .filter((journey) => isPeakCapPeriod(journey.time))
          .reduce((sum, journey) => sum + toPence(journey.cost), 0);
        dailyCap = (peakRailPence + toPence(offPeakCap!)) / 100;
        capLabel = `Zones 1–${dayZone} (off-peak cap + peak extension)`;
        chargedJourneys = offPeakPlusCharged;
      } else {
        dailyCap = peakCap;
        capLabel = `Zones 1–${dayZone} (peak)`;
        chargedJourneys = peakCharged;
      }
    }
  } else if (busJourneys.length > 0) {
    dailyCap = busDailyCap;
    capLabel = 'Bus only';
    chargedJourneys = cappedJourneys(dayJourneys, dailyCap, busDailyCap);
  }
  const eligibleTotalPence = chargedJourneys
    .filter((item) => !item.journey.capExcluded)
    .reduce((sum, item) => sum + toPence(item.charged), 0);
  const excludedTotalPence = chargedJourneys
    .filter((item) => item.journey.capExcluded)
    .reduce((sum, item) => sum + toPence(item.charged), 0);
  const dayTotalPence = eligibleTotalPence + excludedTotalPence;
  const eligibleUncappedPence = eligibleJourneys.reduce((sum, journey) => sum + toPence(journey.cost), 0);
  const uncappedTotalPence = dayJourneys.reduce((sum, journey) => sum + toPence(journey.cost), 0);
  return {
    day,
    dayJourneys,
    hasEligible: eligibleJourneys.length > 0,
    dailyCap,
    capLabel,
    chargedJourneys,
    dayTotal: dayTotalPence / 100,
    dayTotalPence,
    eligibleTotalPence,
    excludedTotalPence,
    eligibleUncappedPence,
    uncappedTotal: uncappedTotalPence / 100,
    uncappedTotalPence,
  };
}

function minPenceOf(values: Array<number | undefined>) {
  const available = values.filter((value): value is number => value !== undefined);
  return available.length >= 2 ? Math.min(...available) : undefined;
}

function BudgetLedger({ journeys, caps, concession, firstDay, onFirstDayChange, onMove, onPeriodChange, onRenameBus, onDuplicate, onReverse, onRemove, onResetDay, onResetAll, onAddBus }: {
  journeys: Journey[];
  caps: CapData | null;
  concession: Concession;
  firstDay: number;
  onFirstDayChange: (day: number) => void;
  onMove: (id: number, day: number) => void;
  onPeriodChange: (id: number, period: string) => void;
  onRenameBus: (id: number, label: string) => void;
  onDuplicate: (journey: Journey) => void;
  onReverse: (journey: Journey) => void;
  onRemove: (id: number) => void;
  onResetDay: (day: number) => void;
  onResetAll: () => void;
  onAddBus: (day: number, hopper: boolean) => void;
}) {
  const concessionCaps = getConcessionCaps(caps, concession);
  const busSingle = concessionCaps?.bus?.single;
  const days = Array.from({ length: 7 }, (_, index) => (firstDay + index) % 7);
  const daySummaries = days.map((day) => summarizeDay(day, journeys.filter((journey) => journey.day === day), concessionCaps));

  return (
    <section className="budget-panel">
      <div className="budget-heading">
        <div>
          <p className="eyebrow">Your travel budget</p>
          <h2>Build your week</h2>
        </div>
        <div className="budget-heading-controls">
          <label className="setting-label week-starts-setting">
            Week starts
            <select className="control-select week-starts-select" value={firstDay} onChange={(event) => onFirstDayChange(Number(event.target.value))}>
              {weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}
            </select>
          </label>
          <button type="button" className="reset-button" onClick={onResetAll} disabled={journeys.length === 0}>Reset all</button>
        </div>
      </div>
      <div className="ledger">
        {daySummaries.map(({ day, dayJourneys, hasEligible, dailyCap, capLabel, chargedJourneys, dayTotal, eligibleTotalPence, excludedTotalPence, eligibleUncappedPence, uncappedTotal }) => {
          const dailyCapPence = dailyCap !== undefined ? toPence(dailyCap) : undefined;
          const mainCapReached = dailyCapPence !== undefined && eligibleTotalPence >= dailyCapPence;
          const anyCapReached = mainCapReached || eligibleTotalPence < eligibleUncappedPence;
          const weekend = isWeekendDay(day);
          const excludedNote = excludedTotalPence > 0 ? ` · ${money(excludedTotalPence / 100)} not in caps` : '';
          return (
            <article className="day-block" key={day}>
              <div className="day-heading"><h3>{weekdays[day]}</h3><div className="day-heading-actions"><button type="button" className="bus-button" onClick={() => onAddBus(day, false)} disabled={busSingle === undefined}>Add bus journey <span>{busSingle !== undefined ? money(busSingle) : '-'}</span></button><button type="button" className="bus-button" onClick={() => onAddBus(day, true)} disabled={dayJourneys[dayJourneys.length - 1]?.mode !== 'Bus'}>Add hopper <span>£0.00</span></button><button type="button" className="reset-button day-reset" onClick={() => onResetDay(day)} disabled={dayJourneys.length === 0}>Reset</button></div></div>
              {dayJourneys.length === 0 ? (
                <p className="day-empty">No journeys</p>
              ) : (
                <>
                  <div className="day-journeys">
                    {chargedJourneys.map(({ journey, charged }) => {
                      const isBus = journey.mode === 'Bus';
                      const periodValue = isBus ? journey.time : normalizeDisplayPeriod(journey.time);
                      return (
                        <div className="journey-row" key={journey.id}>
                          <div>
                            {isBus ? (
                              <input
                                type="text"
                                className="bus-label-input"
                                value={journey.from === 'Bus journey' ? '' : journey.from}
                                placeholder="Bus journey (type to add route)"
                                aria-label="Bus route label"
                                onChange={(event) => onRenameBus(journey.id, event.target.value)}
                              />
                            ) : (
                              <strong>{journey.from} {journey.to && <span>to</span>} {journey.to}</strong>
                            )}
                            <div className="journey-meta">
                              <span>{isBus ? 'Bus' : 'Rail'}</span>
                              {journey.zones && <span>Zone{journey.zones.includes('-') ? 's' : ''} {journey.zones}</span>}
                              <span>{periodValue}{journey.capExcluded ? ' · Not included in caps' : ''}</span>
                              {journey.message && <span>{journey.message}</span>}
                            </div>
                          </div>
                          <div className="journey-right">
                            <div className="journey-actions">
                              <div className="journey-actions-row">
                                <select className="row-select row-day-select" value={journey.day} onChange={(event) => onMove(journey.id, Number(event.target.value))} aria-label="Move journey to day">{weekdays.map((weekday, index) => <option key={weekday} value={index}>{weekday.slice(0, 3)}</option>)}</select>
                                <select className="row-select row-period-select" value={periodValue} onChange={(event) => onPeriodChange(journey.id, event.target.value)} aria-label="Fare period" disabled={isBus}>
                                  {isBus ? (
                                    <option value={periodValue}>{periodValue}</option>
                                  ) : (
                                    <>
                                      <option value="Morning peak" disabled={weekend}>Morning peak</option>
                                      <option value="Evening peak" disabled={weekend}>Evening peak</option>
                                      <option value="Off peak">Off peak</option>
                                      <option value="Off peak (before 06:30)" disabled={weekend}>Off peak (before 06:30)</option>
                                      {periodValue !== 'Morning peak' && periodValue !== 'Evening peak' && periodValue !== 'Off peak' && periodValue !== 'Off peak (before 06:30)' && (
                                        <option value={periodValue}>{periodValue}</option>
                                      )}
                                    </>
                                  )}
                                </select>
                              </div>
                              <div className="journey-actions-row">
                                <button type="button" onClick={() => onDuplicate(journey)}>Duplicate</button>
                                <button type="button" onClick={() => onReverse(journey)} disabled={!journey.to}>Add reverse</button>
                                <button type="button" onClick={() => onRemove(journey.id)} aria-label="Remove journey">×</button>
                              </div>
                            </div>
                            <b className={charged < journey.cost ? 'capped-price' : ''}>{money(charged)}</b>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="day-footer">
                    <span className="day-cap-details">
                      {!hasEligible
                        ? 'Not included in caps or Travelcards'
                        : mainCapReached && dailyCap !== undefined
                          ? `Original: ${money(uncappedTotal)} · ${capLabel} cap reached${excludedNote}`
                          : anyCapReached
                            ? `Original: ${money(uncappedTotal)} · Bus only cap applied${dailyCapPence !== undefined ? ` (${money((dailyCapPence - eligibleTotalPence) / 100)} left before ${capLabel} cap)` : ''}${excludedNote}`
                            : dailyCapPence !== undefined
                              ? `${money((dailyCapPence - eligibleTotalPence) / 100)} left before ${capLabel} cap${excludedNote}`
                              : `${capLabel ?? 'Daily'} cap: -${excludedNote}`}
                    </span>
                    <strong className={`day-total ${anyCapReached ? 'is-capped' : ''}`}>{money(dayTotal)}</strong>
                  </div>
                </>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function BudgetSummary({ journeys, caps, concession, fareType, firstDay }: {
  journeys: Journey[];
  caps: CapData | null;
  concession: Concession;
  fareType: Concession;
  firstDay: number;
}) {
  const dailyCaps = getConcessionCaps(caps, concession);
  const seasonCaps = getConcessionCaps(caps, fareType);
  const days = Array.from({ length: 7 }, (_, index) => (firstDay + index) % 7);
  const eligibleJourneys = journeys.filter((journey) => !journey.capExcluded);
  const zonedJourneys = eligibleJourneys.filter((journey) => journey.zones);
  const busJourneys = eligibleJourneys.filter((journey) => journey.mode === 'Bus');
  const hasEligible = zonedJourneys.length > 0 || busJourneys.length > 0;
  const highest = zonedJourneys.reduce((zone, journey) => Math.max(zone, highestZone(journey.zones)), 2);
  const capKey = `1-${highest}`;
  const isRail = zonedJourneys.length > 0;
  const zoneLabel = `Zones ${capKey.replace('-', '–')}`;
  const weeklyTravelcardPrice = !hasEligible ? undefined : isRail ? seasonCaps?.rail?.weekly?.[capKey] : seasonCaps?.bus?.weekly;
  const monthlyTravelcardPrice = !hasEligible ? undefined : isRail ? seasonCaps?.rail?.monthly?.[capKey] : seasonCaps?.bus?.monthly;
  const daySummaries = days.map((day) => summarizeDay(day, journeys.filter((journey) => journey.day === day), dailyCaps));
  const totalPence = daySummaries.reduce((sum, summary) => sum + summary.dayTotalPence, 0);
  const eligibleTotalPence = daySummaries.reduce((sum, summary) => sum + summary.eligibleTotalPence, 0);
  const excludedTotalPence = daySummaries.reduce((sum, summary) => sum + summary.excludedTotalPence, 0);
  const total = totalPence / 100;

  const monSunWindows = firstDay === 0
    ? [daySummaries]
    : [
      daySummaries.filter((summary) => summary.day >= firstDay),
      daySummaries.filter((summary) => summary.day < firstDay),
    ];
  const activeWindows = monSunWindows.filter((windowDays) => windowDays.some((summary) => summary.hasEligible));
  const windowCaps = activeWindows.map((windowDays) => {
    const windowEligible = windowDays.flatMap((summary) => summary.dayJourneys.filter((journey) => !journey.capExcluded));
    const windowZoned = windowEligible.filter((journey) => journey.zones);
    if (windowZoned.length > 0) {
      const windowZone = windowZoned.reduce((zone, journey) => Math.max(zone, highestZone(journey.zones)), 2);
      return seasonCaps?.rail?.weekly?.[`1-${windowZone}`];
    }
    return seasonCaps?.bus?.weekly;
  });
  const weeklyPaygCapPrice = windowCaps.length > 0 && windowCaps.every((cap) => cap !== undefined)
    ? windowCaps.reduce<number>((sum, cap) => sum + cap!, 0)
    : undefined;
  const effectiveEligibleWeeklyPaygPence = activeWindows.reduce((sum, windowDays, index) => {
    const windowEligiblePence = windowDays.reduce((windowSum, summary) => windowSum + summary.eligibleTotalPence, 0);
    const cap = windowCaps[index];
    return sum + (cap !== undefined ? Math.min(windowEligiblePence, toPence(cap)) : windowEligiblePence);
  }, 0);
  const estimatedMonthlyEligiblePayg = formatTo1DpWithTrailingZero((effectiveEligibleWeeklyPaygPence / 100) * 4.333);
  const estimatedMonthlyEligiblePaygPence = toPence(Number(estimatedMonthlyEligiblePayg));
  const estimatedMonthlyPayg = formatTo1DpWithTrailingZero(((effectiveEligibleWeeklyPaygPence + excludedTotalPence) / 100) * 4.333);
  const weeklyCapPence = weeklyPaygCapPrice !== undefined ? toPence(weeklyPaygCapPrice) : undefined;
  const weeklyTravelcardPence = weeklyTravelcardPrice !== undefined ? toPence(weeklyTravelcardPrice) : undefined;
  const monthlyTravelcardPence = monthlyTravelcardPrice !== undefined ? toPence(monthlyTravelcardPrice) : undefined;

  const cheapestWeeklyPence = minPenceOf([eligibleTotalPence, weeklyCapPence, weeklyTravelcardPence]);
  const cheapestMonthlyPence = minPenceOf([estimatedMonthlyEligiblePaygPence, monthlyTravelcardPence]);

  return (
    <aside className="budget-total" aria-label="Weekly and monthly totals">
      {journeys.length === 0 ? (
        <>
          <span>Weekly total</span>
          <strong>{money(0)}</strong>
          <small>Add journeys to compare PAYG caps and Travelcards</small>
        </>
      ) : (
        <>
          <div className="budget-breakdown">
            <div className="budget-section">
              <div className={`budget-line ${cheapestWeeklyPence === eligibleTotalPence ? 'is-cheapest' : ''}`}>
                <span>Weekly PAYG cost</span>
                <b>{money(total)}</b>
              </div>
              <div className={`budget-line ${weeklyCapPence !== undefined && cheapestWeeklyPence === weeklyCapPence ? 'is-cheapest' : ''}`}>
                <span>Weekly PAYG cap price {activeWindows.length > 1 ? `(${activeWindows.length} Mon–Sun weeks)` : '(Mon–Sun)'}</span>
                <b>{weeklyPaygCapPrice !== undefined ? money(weeklyPaygCapPrice) : '-'}</b>
              </div>
              <div className={`budget-line ${weeklyTravelcardPence !== undefined && cheapestWeeklyPence === weeklyTravelcardPence ? 'is-cheapest' : ''}`}>
                <span>{!hasEligible ? 'Weekly Travelcard price' : isRail ? `Weekly Travelcard price (${zoneLabel})` : 'Weekly Bus & Tram Pass'}</span>
                <b>{weeklyTravelcardPrice !== undefined ? money(weeklyTravelcardPrice) : '-'}</b>
              </div>
            </div>
            <div className="budget-section">
              <div className={`budget-line ${cheapestMonthlyPence === estimatedMonthlyEligiblePaygPence ? 'is-cheapest' : ''}`}>
                <span>Estimated monthly PAYG cost (30 days)</span>
                <b>£{estimatedMonthlyPayg}</b>
              </div>
              <div className={`budget-line ${monthlyTravelcardPence !== undefined && cheapestMonthlyPence === monthlyTravelcardPence ? 'is-cheapest' : ''}`}>
                <span>{!hasEligible ? 'Monthly Travelcard price' : isRail ? `Monthly Travelcard price (${zoneLabel})` : 'Monthly Bus & Tram Pass'}</span>
                <b>{monthlyTravelcardPrice !== undefined ? money(monthlyTravelcardPrice) : '-'}</b>
              </div>
            </div>
          </div>
          {excludedTotalPence > 0 && (
            <small>
              Includes {money(excludedTotalPence / 100)}/wk not in caps or Travelcards (cap-eligible PAYG: {money(eligibleTotalPence / 100)}/wk)
            </small>
          )}
        </>
      )}
    </aside>
  );
}

function App() {
  const [stations, setStations] = useState<Station[]>([]);
  const [start, setStart] = useState<Station | null>(null);
  const [end, setEnd] = useState<Station | null>(null);
  const [result, setResult] = useState<FareResult | null>(null);
  const [fareType, setFareType] = useState<Concession>(fareTypeOptions[0]);
  const [railcard, setRailcard] = useState<Concession>(railcardOptions[0]);
  const concession = railcard.name !== 'No railcard' ? railcard : fareType;
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(false);
  const [caps, setCaps] = useState<CapData | null>(null);
  const [journeys, setJourneys] = useState<Journey[]>([]);
  const [firstDay, setFirstDay] = useState(0);

  useEffect(() => {
    fetch('/stations.json')
      .then((response) => {
        if (!response.ok) throw new Error('Station data unavailable.');
        return response.json() as Promise<Record<string, StationGateline[]>>;
      })
      .then((data) => {
        const catalog = Object.entries(data).map(([name, gatelines]) => {
          const modes = gatelines.flatMap((gateline) => (gateline.mode ?? gateline.modes ?? '').split(''));
          return {
            name,
            zone: gatelines[0]?.zone ?? '',
            modes: [...new Set(modes)],
          };
        });
        setStations(catalog.sort((a, b) => a.name.localeCompare(b.name)));
      })
      .catch(() => setStatus('Stations could not be loaded. Is the server running?'));
  }, []);

  useEffect(() => {
    fetch('/caps.json')
      .then((response) => {
        if (!response.ok) throw new Error('Cap data unavailable.');
        return response.json() as Promise<CapData>;
      })
      .then(setCaps)
      .catch(() => setCaps(null));
  }, []);

  const findFare = async () => {
    if (!start || !end) {
      setStatus('Choose a station from each result list first.');
      return;
    }
    setLoading(true);
    setStatus('');
    setResult(null);
    try {
      const data = await requestFare(start.name, end.name, concession);
      setResult(data);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Fare lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (start && end) void findFare();
    if (journeys.length === 0) return;

    let cancelled = false;
    const busSingle = getConcessionCaps(caps, concession)?.bus?.single;

    const refreshJourneys = async () => {
      const uniquePairs = new Map<string, { from: string; to: string }>();
      for (const journey of journeys) {
        if (journey.to) {
          const key = `${journey.from}\0${journey.to}`;
          if (!uniquePairs.has(key)) uniquePairs.set(key, { from: journey.from, to: journey.to });
        }
      }

      const fareCache = new Map<string, FareResult>();
      await Promise.all(
        [...uniquePairs.entries()].map(async ([key, pair]) => {
          try {
            const data = await requestFare(pair.from, pair.to, concession);
            fareCache.set(key, data);
          } catch {
            // Keep existing fare if lookup fails for a pair
          }
        }),
      );

      if (cancelled) return;

      setJourneys((current) => current.map((journey) => {
        if (journey.mode === 'Bus') {
          if (journey.time === 'Hopper fare' || busSingle === undefined) return journey;
          return { ...journey, cost: busSingle };
        }
        if (!journey.to) return journey;
        const fareResult = fareCache.get(`${journey.from}\0${journey.to}`);
        if (!fareResult) return journey;
        const routeHint = journey.routeName !== undefined
          ? { name: journey.routeName, description: journey.routeDescription ?? '' }
          : undefined;
        const picked = chooseFare(fareResult, journey.time, routeHint);
        if (!picked) return journey;
        const capExcluded = isCapExcludedText(`${picked.route.name} ${picked.route.description} ${picked.fare.message}`);
        return {
          ...journey,
          cost: Number(picked.fare.cost) || 0,
          message: picked.fare.message,
          capExcluded,
        };
      }));
    };

    void refreshJourneys();
    return () => {
      cancelled = true;
    };
  }, [concession.name]);

  const addJourney = async (fare: Fare, route: FareRoute, period: string, day: number) => {
    if (!start || !end) return;
    const effectivePeriod = isWeekendDay(day) ? 'Off peak' : normalizeDisplayPeriod(period);
    try {
      const refreshed = await requestFare(start.name, end.name, concession);
      const picked = chooseFare(refreshed, effectivePeriod, route);
      const selected = picked?.fare ?? fare;
      const selectedRoute = picked?.route ?? route;
      const capExcluded = isCapExcludedText(`${selectedRoute.name} ${selectedRoute.description} ${selected.message}`);
      setJourneys((current) => [...current, {
        id: Date.now() + current.length,
        day,
        from: start.name,
        to: end.name,
        cost: Number(selected.cost) || 0,
        time: effectivePeriod,
        message: selected.message,
        mode: journeyMode(start, end),
        zones: zoneBand(start, end),
        routeName: selectedRoute.name,
        routeDescription: selectedRoute.description,
        capExcluded,
      }]);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Fare lookup failed.');
    }
  };

  const addBus = (day: number, hopper: boolean) => setJourneys((current) => {
    const dayJourneys = current.filter((journey) => journey.day === day);
    if (hopper && dayJourneys[dayJourneys.length - 1]?.mode !== 'Bus') return current;
    const busSingle = getConcessionCaps(caps, concession)?.bus?.single;
    if (!hopper && busSingle === undefined) return current;
    return [...current, {
      id: Date.now() + current.length,
      day,
      from: 'Bus journey',
      to: '',
      cost: hopper ? 0 : busSingle!,
      time: hopper ? 'Hopper fare' : 'Flat fare',
      message: '',
      mode: 'Bus',
      zones: '',
    }];
  });

  const duplicateJourney = (journey: Journey) => setJourneys((current) => [...current, { ...journey, id: Date.now() + current.length }]);
  const reverseJourney = async (journey: Journey) => {
    if (!journey.to) return;
    const routeHint = journey.routeName !== undefined ? { name: journey.routeName, description: journey.routeDescription ?? '' } : undefined;
    try {
      const refreshed = await requestFare(journey.to, journey.from, concession);
      const picked = chooseFare(refreshed, journey.time, routeHint);
      if (!picked) return;
      const capExcluded = isCapExcludedText(`${picked.route.name} ${picked.route.description} ${picked.fare.message}`);
      setJourneys((current) => [...current, {
        ...journey,
        id: Date.now() + current.length,
        from: journey.to,
        to: journey.from,
        cost: Number(picked.fare.cost) || 0,
        message: picked.fare.message,
        routeName: picked.route.name,
        routeDescription: picked.route.description,
        capExcluded,
      }]);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Fare lookup failed.');
    }
  };
  const moveJourney = async (id: number, day: number) => {
    const journey = journeys.find((item) => item.id === id);
    if (!journey) return;
    if (!journey.to || !isWeekendDay(day) || normalizedPeriod(journey.time) === 'off peak') {
      setJourneys((current) => current.map((item) => item.id === id ? { ...item, day } : item));
      return;
    }
    const routeHint = journey.routeName !== undefined ? { name: journey.routeName, description: journey.routeDescription ?? '' } : undefined;
    setJourneys((current) => current.map((item) => item.id === id ? { ...item, day, time: 'Off peak' } : item));
    try {
      const refreshed = await requestFare(journey.from, journey.to, concession);
      const picked = chooseFare(refreshed, 'Off peak', routeHint);
      if (!picked) return;
      const capExcluded = isCapExcludedText(`${picked.route.name} ${picked.route.description} ${picked.fare.message}`);
      setJourneys((current) => current.map((item) => item.id === id ? {
        ...item,
        day,
        time: 'Off peak',
        cost: Number(picked.fare.cost) || 0,
        message: picked.fare.message,
        capExcluded,
      } : item));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Fare lookup failed.');
    }
  };
  const changePeriod = async (id: number, time: string) => {
    const journey = journeys.find((item) => item.id === id);
    if (!journey || !journey.to) return;
    const effectiveTime = isWeekendDay(journey.day) ? 'Off peak' : normalizeDisplayPeriod(time);
    const routeHint = journey.routeName !== undefined ? { name: journey.routeName, description: journey.routeDescription ?? '' } : undefined;
    try {
      const refreshed = await requestFare(journey.from, journey.to, concession);
      const picked = chooseFare(refreshed, effectiveTime, routeHint);
      if (!picked) return;
      const capExcluded = isCapExcludedText(`${picked.route.name} ${picked.route.description} ${picked.fare.message}`);
      setJourneys((current) => current.map((item) => item.id === id ? {
        ...item,
        time: effectiveTime,
        cost: Number(picked.fare.cost) || 0,
        message: picked.fare.message,
        capExcluded,
      } : item));
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Fare lookup failed.');
    }
  };
  const addDays = Array.from({ length: 7 }, (_, index) => {
    const day = (firstDay + index) % 7;
    return { label: weekdays[day], day };
  });

  return (
    <main>
      <Analytics />
      <header className="topbar">
        <div className="topbar-title">
          <h1>London fare capper</h1>
        </div>
      </header>
      <section className="instructions-slot" aria-label="Usage instructions">
        <p>Budget your London public transport spending against TfL caps and Travelcards</p>
        <p>For rail journeys, input your origin and destination stations, then click 'Find single journey fare' to get the single fare.</p>
        <p>For bus journeys, use the 'Add bus journey' button at the top of each day. There is also a Hopper fare button for consecutive bus journeys within 1 hour. </p>
        <p>Concessions currently supported: Adult, 18+ Student / Apprentice, 16+ Zip, 11-15 Zip, National Railcards.</p>
        <p>-</p>
        <p>Full concession coverage and stations beyond Greater London will be added soon!</p>
        <p>Powered by TfL Open Data</p>
      </section>
      <section className="concession-picker" aria-label="Fare type and railcard">
        <label className="setting-label">
          Fare type
          <select
            className="control-select"
            value={fareType.name}
            onChange={(event) => {
              const selected = fareTypeOptions.find((option) => option.name === event.target.value);
              if (selected) setFareType(selected);
            }}
          >
            {fareTypeOptions.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}
          </select>
        </label>
        <label className="setting-label">
          Railcard
          <select
            className="control-select"
            value={railcard.name}
            onChange={(event) => {
              const selected = railcardOptions.find((option) => option.name === event.target.value);
              if (selected) setRailcard(selected);
            }}
          >
            {railcardOptions.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}
          </select>
        </label>
      </section>
      <div className="finder-row">
        <section className="finder-panel">
          <div className="route-label"><span />Choose your journey</div>
          <form onSubmit={(event) => { event.preventDefault(); void findFare(); }}>
            <StationPicker label="From" value={start} onChange={setStart} stations={stations} exclude={end} />
            <div className="route-connector" aria-hidden="true"><span /></div>
            <StationPicker label="To" value={end} onChange={setEnd} stations={stations} exclude={start} />
            <button className="find-button" type="submit" disabled={loading || !stations.length}>
              {loading ? 'Checking fares...' : 'Find single journey fare'} <span aria-hidden="true">→</span>
            </button>
          </form>
          {status && <p className="status" role="alert">{status}</p>}
        </section>
        <FareResults result={result} start={start} end={end} addDays={addDays} onAdd={addJourney} />
      </div>
      <BudgetLedger journeys={journeys} caps={caps} concession={concession} firstDay={firstDay} onFirstDayChange={setFirstDay} onMove={moveJourney} onPeriodChange={changePeriod} onRenameBus={(id, label) => setJourneys((current) => current.map((journey) => journey.id === id ? { ...journey, from: label || 'Bus journey' } : journey))} onDuplicate={duplicateJourney} onReverse={reverseJourney} onRemove={(id) => setJourneys((current) => current.filter((journey) => journey.id !== id))} onResetDay={(day) => setJourneys((current) => current.filter((journey) => journey.day !== day))} onResetAll={() => setJourneys([])} onAddBus={addBus} />
      <BudgetSummary journeys={journeys} caps={caps} concession={concession} fareType={fareType} firstDay={firstDay} />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);