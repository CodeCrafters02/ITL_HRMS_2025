import { useEffect, useState } from 'react';
import { apiRequest, Button, SectionCard, Segmented } from '../../components/Master';
import { LoadError, Loading } from '../../components/Performance';
import { formatMinutes } from '../../utils/dates';

type Range = 'week' | 'month' | 'year';
type Chart = { series: number[]; labels: string[]; holidays: boolean[]; period_label?: string };
const show = (hours: number) => formatMinutes(Math.round(hours * 60));

/** Hours worked per day or month. `version` changes when today's hours changed. */
export const HoursChart = ({ version }: { version: string }) => {
    const [range, setRange] = useState<Range>('week');
    const [offset, setOffset] = useState(0);
    const [data, setData] = useState<Chart | null>(null);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [at, setAt] = useState<number | null>(null);

    useEffect(() => {
        const stop = new AbortController();
        setError('');
        apiRequest<Chart>('/employee/attendance-chart/', { params: { range, offset }, signal: stop.signal })
            .then((d) => {
                setData(d);
                setAt(null);
            })
            .catch((e) => !stop.signal.aborted && setError(e.message));
        return () => stop.abort();
    }, [range, offset, version, retry]);

    const series = data?.series || [];
    const top = Math.max(range === 'year' ? 160 : 8, ...series);
    const every = series.length > 14 ? 5 : 1;
    const total = series.reduce((a, b) => a + b, 0);
    const name = (i: number) => `${data?.labels[i]}: ${show(series[i])}${data?.holidays?.[i] && range !== 'year' ? ', day off' : ''}`;
    return (
        <SectionCard
            title="Hours worked"
            action={
                <Segmented
                    label="Period"
                    value={range}
                    onChange={(v) => {
                        setRange(v);
                        setOffset(0);
                    }}
                    options={[
                        { value: 'week', label: 'Week' },
                        { value: 'month', label: 'Month' },
                        { value: 'year', label: 'Year' },
                    ]}
                />
            }
        >
            {error ? (
                <LoadError message={error} onRetry={() => setRetry((n) => n + 1)} />
            ) : !data ? (
                <Loading />
            ) : (
                <>
                    <p className="text-sm text-slate-600" aria-live="polite">
                        {at === null ? (
                            <>
                                <b className="text-slate-900">{show(total)}</b> in total, {data.period_label}
                            </>
                        ) : (
                            <b className="text-slate-900">{name(at)}</b>
                        )}
                    </p>
                    <ul className={`mt-4 flex h-44 ${series.length > 14 ? 'gap-0.5 sm:gap-1' : 'gap-2 sm:gap-3'}`} onMouseLeave={() => setAt(null)}>
                        {series.map((h, i) => (
                            <li key={i} className="min-w-0 flex-1">
                                <button type="button" aria-label={name(i)} onMouseEnter={() => setAt(i)} onFocus={() => setAt(i)} onClick={() => setAt(i)} className="flex h-full w-full flex-col rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/25">
                                    <span className={`flex w-full flex-1 items-end overflow-hidden rounded-lg ${data.holidays?.[i] && range !== 'year' ? 'bg-amber-50' : 'bg-slate-100'}`}>
                                        <span className={`w-full rounded-lg ${at === i ? 'bg-brand-700' : 'bg-brand'}`} style={{ height: `${h > 0 ? Math.max(3, (h / top) * 100) : 0}%` }} />
                                    </span>
                                    <span className="mt-2 h-4 self-center whitespace-nowrap text-xs font-semibold text-slate-600">{i % every === 0 ? data.labels[i] : ''}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-4 flex justify-between gap-3">
                        <Button size="sm" variant="secondary" onClick={() => setOffset(offset + 1)}>
                            Earlier
                        </Button>
                        <Button size="sm" variant="secondary" disabled={!offset} onClick={() => setOffset(offset - 1)}>
                            Later
                        </Button>
                    </div>
                </>
            )}
        </SectionCard>
    );
};
