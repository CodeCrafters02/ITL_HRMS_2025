import { PointerEvent, ReactNode, useRef } from 'react';
import { lightAt, useNow } from '../../components/Common/daylight';

export const MicrosoftLogo = ({ className = 'h-5 w-5' }: { className?: string }) => (
    <svg className={className} viewBox="0 0 21 21" aria-hidden="true">
        <rect x="1" y="1" width="9" height="9" fill="#F25022" />
        <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
        <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
        <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
    </svg>
);

const STYLES = `
@keyframes ps-rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes ps-open{from{clip-path:inset(0 0 100% 0 round 32px)}to{clip-path:inset(0 0 0 0 round 0)}}
@keyframes ps-settle{from{scale:1.14}to{scale:1.04}}
.ps-rise>*{animation:ps-rise .7s cubic-bezier(.2,.7,.2,1) both}
.ps-rise>*:nth-child(2){animation-delay:.07s}
.ps-rise>*:nth-child(3){animation-delay:.14s}
.ps-rise>*:nth-child(4){animation-delay:.21s}
.ps-rise>*:nth-child(5){animation-delay:.28s}
.ps-open{animation:ps-open 1.1s cubic-bezier(.65,0,.15,1) both}
.ps-photo{scale:1.04;translate:calc(var(--px,0)*-14px) calc(var(--py,0)*-10px);transition:translate .5s cubic-bezier(.2,.7,.2,1);animation:ps-settle 1.8s cubic-bezier(.2,.7,.2,1) both}
.ps-card{transform:perspective(900px) rotateY(calc(var(--px,0)*9deg)) rotateX(calc(var(--py,0)*-9deg)) translate(calc(var(--px,0)*10px),calc(var(--py,0)*8px));transition:transform .5s cubic-bezier(.2,.7,.2,1)}
@media (prefers-reduced-motion:reduce){.ps-rise>*,.ps-open,.ps-photo{animation:none!important}.ps-photo,.ps-card{transition:none;translate:none;transform:none}}
`;

/** Frame for the sign-in page: the form on white, next to the office photo. */
const AuthShell = ({ children, footer }: { children: ReactNode; footer?: ReactNode }) => {
    const now = useNow();
    const scene = useRef<HTMLDivElement>(null);
    const light = lightAt(now.getHours());

    const follow = (e: PointerEvent<HTMLDivElement>) => {
        if (e.pointerType !== 'mouse') return;
        scene.current?.style.setProperty('--px', String((e.clientX / window.innerWidth) * 2 - 1));
        scene.current?.style.setProperty('--py', String((e.clientY / window.innerHeight) * 2 - 1));
    };

    return (
        <div onPointerMove={follow} className="flex min-h-[100dvh] w-full flex-col bg-white font-nunito text-slate-900 lg:flex-row">
            <style>{STYLES}</style>

            {/* Photo: on top for phones, on the right from lg */}
            <aside className="shrink-0 max-lg:[@media(max-height:480px)]:hidden p-2.5 pb-0 sm:p-4 sm:pb-0 lg:sticky lg:top-0 lg:order-2 lg:h-[100dvh] lg:w-[54%] lg:p-4 lg:pl-0 xl:w-[58%]">
                <div ref={scene} className="ps-open relative h-[31dvh] min-h-[200px] overflow-hidden rounded-[24px] bg-sky-100 sm:h-[36dvh] lg:h-full lg:rounded-[32px]">
                    <img
                        src="/assets/images/auth/hrms-office.webp"
                        alt=""
                        {...{ fetchpriority: 'high' }}
                        className="ps-photo absolute inset-0 h-full w-full object-cover object-[60%_38%] lg:object-[72%_center]"
                    />
                    {light && <div className="absolute inset-0 mix-blend-multiply" style={{ background: light }} aria-hidden="true" />}

                    <div className="ps-card absolute bottom-3 left-3 rounded-2xl border border-white/60 bg-white/75 px-4 py-3 shadow-[0_24px_48px_-20px_rgba(15,35,80,0.45)] backdrop-blur-xl sm:bottom-5 sm:left-5 lg:bottom-8 lg:left-8 lg:rounded-3xl lg:px-7 lg:py-6">
                        <p className="text-3xl font-extrabold leading-none tracking-tight text-slate-900 tabular-nums lg:text-[56px]">
                            {now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?[ap]m$/i, '')}
                            <span className="ml-1.5 text-base font-bold text-slate-600 lg:ml-2 lg:text-xl">{now.getHours() < 12 ? 'am' : 'pm'}</span>
                        </p>
                        <p className="mt-1.5 text-[13px] font-semibold text-slate-700 lg:mt-3 lg:text-base">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                    </div>
                </div>
            </aside>

            <main className="flex flex-1 flex-col px-6 sm:px-10 lg:order-1 lg:px-12 xl:px-20">
                <div className="flex flex-1 items-start justify-center py-8 sm:items-center lg:py-12 [@media(max-height:700px)]:py-6">
                    <div className="ps-rise w-full max-w-[420px]">{children}</div>
                </div>
                {footer && <div className="mx-auto w-full max-w-[420px] pb-6 lg:pb-8">{footer}</div>}
            </main>
        </div>
    );
};

export default AuthShell;
