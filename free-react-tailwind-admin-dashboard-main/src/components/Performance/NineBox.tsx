import { MASTER_FOCUS } from '../Master';

/** Wording for the names the server gives each box, keyed by performance then potential */
export const BOXES: Record<string, { name: string; hint: string }> = {
    'low-high': { name: 'Untapped', hint: 'High potential, low results so far. Look for what holds them back.' },
    'medium-high': { name: 'High potential', hint: 'Solid results and room to grow. Offer bigger work.' },
    'high-high': { name: 'Star performer', hint: 'Strong on both. Keep them challenged.' },
    'low-medium': { name: 'Inconsistent', hint: 'Results fall short of ability. Coach and set clear goals.' },
    'medium-medium': { name: 'Core player', hint: 'Dependable. Help them build new skills.' },
    'high-medium': { name: 'High performer', hint: 'Excellent results. Prepare them for a wider role.' },
    'low-low': { name: 'At risk', hint: 'Needs support now. Agree on a plan together.' },
    'medium-low': { name: 'Average performer', hint: 'Meets the basics. Find what motivates them.' },
    'high-low': { name: 'Solid performer', hint: 'Great in the current role. Recognise it.' },
};
const LEVELS = ['low', 'medium', 'high'];
const TINT = ['bg-slate-100', 'bg-brand-50', 'bg-brand-100/70', 'bg-brand-100', 'bg-brand-200/80'];
export const boxOf = (performance: string, potential: string) => `${performance.toLowerCase()}-${potential.toLowerCase()}`;

/** Performance runs left to right, potential bottom to top. */
export const NineBox = ({ counts, active, onPick }: { counts?: Record<string, number>; active?: string; onPick?: (box: string) => void }) => (
    <figure className="m-0">
        <div className="flex gap-2 sm:gap-3">
            <span className="flex items-center justify-center text-[13px] font-semibold text-slate-600 [writing-mode:vertical-rl] rotate-180" aria-hidden="true">
                Potential, low to high
            </span>
            <div className="grid min-w-0 flex-1 grid-cols-3 gap-1.5 sm:gap-2.5">
                {[...LEVELS].reverse().flatMap((potential) =>
                    LEVELS.map((performance) => {
                        const key = `${performance}-${potential}`;
                        const on = active === key;
                        const tint = TINT[LEVELS.indexOf(performance) + LEVELS.indexOf(potential)];
                        const body = (
                            <>
                                {counts && <span className={`block text-2xl font-extrabold tabular-nums tracking-tight sm:text-3xl ${on ? 'text-white' : counts[key] ? 'text-slate-900' : 'text-slate-500'}`}>{counts[key] || 0}</span>}
                                <span className={`mt-0.5 block text-pretty text-xs font-semibold leading-snug sm:text-[13px] ${on ? 'text-white' : 'text-slate-700'}`}>{BOXES[key].name}</span>
                            </>
                        );
                        const cls = `flex min-h-[84px] flex-col justify-center rounded-2xl p-2.5 text-left sm:min-h-[104px] sm:p-4 ${on ? 'bg-brand' : tint}`;
                        return onPick ? (
                            <button key={key} type="button" aria-pressed={on} onClick={() => onPick(key)} className={`${cls} ${MASTER_FOCUS} transition-shadow hover:ring-2 hover:ring-brand/50`}>
                                {body}
                            </button>
                        ) : (
                            <div key={key} className={cls} aria-current={on || undefined}>
                                {body}
                            </div>
                        );
                    })
                )}
            </div>
        </div>
        <figcaption className="mt-2 pl-7 text-center text-[13px] font-semibold text-slate-600">Performance, low to high</figcaption>
    </figure>
);
