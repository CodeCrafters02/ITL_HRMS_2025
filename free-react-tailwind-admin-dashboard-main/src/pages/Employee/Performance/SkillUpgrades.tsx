import { Link } from 'react-router-dom';
import IconTrendingUp from '../../../components/Icon/IconTrendingUp';
import { AdminPage, Badge, EmptyState, MASTER_CARD, masterButton, SectionCard, usePage } from '../../../components/Master';
import { LoadError, Loading, useFetch } from '../../../components/Performance';

type Skill = { id: number; skill_name: string; category: string; proficiency_level: string; approval_status: string; source: string };
const LEVELS = ['beginner', 'intermediate', 'advanced', 'expert'];

const SkillUpgrades = () => {
    usePage('Skills');
    const { data, loading, error, reload } = useFetch<{ skills: Skill[] } | null>('/employee/performance-dashboard/my/', null);
    const browse = (
        <Link to="/employee/learning-management/course-catalog" className={masterButton('primary', 'md')}>
            Browse courses
        </Link>
    );
    const skills = data?.skills || [];
    return (
        <AdminPage description="Your skills. A certificate from a course adds its skill here on its own." actions={skills.length ? browse : undefined}>
            {error || (!loading && !skills.length) ? (
                <SectionCard>{error ? <LoadError message={error} onRetry={reload} /> : <EmptyState icon={<IconTrendingUp />} title="No skills yet" description="Finish a course to add your first skill." action={browse} />}</SectionCard>
            ) : !data ? (
                <Loading rows={3} />
            ) : (
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {skills.map((s) => {
                        const level = Math.max(1, LEVELS.indexOf(s.proficiency_level.toLowerCase()) + 1);
                        return (
                            <li key={s.id} className={`${MASTER_CARD} p-5`}>
                                <div className="flex items-start justify-between gap-3">
                                    <h2 className="text-pretty font-bold text-slate-900">{s.skill_name}</h2>
                                    {s.approval_status === 'pending' && <Badge tone="warning">Waiting for approval</Badge>}
                                </div>
                                <p className="mt-0.5 text-[13px] text-slate-600">{s.source === 'certificate' ? 'From a certificate' : s.category || 'Added by HR'}</p>
                                <div className="mt-4 flex gap-1.5" aria-hidden="true">
                                    {LEVELS.map((l, i) => (
                                        <span key={l} className={`h-2 flex-1 rounded-full ${i < level ? 'bg-brand' : 'bg-slate-200'}`} />
                                    ))}
                                </div>
                                <p className="mt-2 text-sm font-semibold text-slate-800">{LEVELS[level - 1].charAt(0).toUpperCase() + LEVELS[level - 1].slice(1)}</p>
                            </li>
                        );
                    })}
                </ul>
            )}
        </AdminPage>
    );
};

export default SkillUpgrades;
