import { ReactNode } from 'react';
import { MASTER_CARD } from '../Master';
import { greetingAt, lightAt, useNow } from './daylight';

export const myFirstName = () => {
    const name = localStorage.getItem('first_name') || (localStorage.getItem('username') || 'there').split(/[@._]/)[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
};

/** Welcome card with today's date and the office in the light of the hour */
export const Greeting = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => {
    const now = useNow();
    const light = lightAt(now.getHours());
    return (
        <section className={`${MASTER_CARD} relative isolate overflow-hidden`}>
            <div className="relative -z-10 h-32 [mask-image:linear-gradient(to_bottom,black_55%,transparent)] md:absolute md:inset-y-0 md:right-0 md:h-auto md:w-[52%] md:[mask-image:linear-gradient(to_right,transparent,black_60%)]" aria-hidden="true">
                <img src="/assets/images/auth/hrms-office.webp" alt="" className="h-full w-full object-cover object-[50%_42%]" />
                {light && <div className="absolute inset-0 mix-blend-multiply" style={{ background: light }} />}
            </div>
            <div className="p-5 max-md:pt-2 sm:p-8 md:max-w-[58%]">
                <p className="text-sm font-semibold text-slate-600">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
                <h2 className="mt-1.5 text-balance text-3xl font-extrabold leading-[1.1] tracking-[-0.03em] text-slate-900 sm:text-4xl">
                    {greetingAt(now.getHours())}, {myFirstName()}
                </h2>
                <p className="mt-3 max-w-md text-pretty text-[15px] leading-relaxed text-slate-700">{children}</p>
                {actions && <div className="mt-5 flex flex-wrap gap-2.5">{actions}</div>}
            </div>
        </section>
    );
};
