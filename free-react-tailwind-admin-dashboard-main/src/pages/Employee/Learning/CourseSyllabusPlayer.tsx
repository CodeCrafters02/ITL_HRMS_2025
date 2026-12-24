import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link, useParams } from 'react-router-dom';
import IconAward from '../../../components/Icon/IconAward';
import IconBook from '../../../components/Icon/IconBook';
import IconCircleCheck from '../../../components/Icon/IconCircleCheck';
import IconClock from '../../../components/Icon/IconClock';
import IconListCheck from '../../../components/Icon/IconListCheck';
import IconLock from '../../../components/Icon/IconLock';
import IconPlayCircle from '../../../components/Icon/IconPlayCircle';
import { Certificate, Enrollment, Lesson, lessonType, minutes, plural, Quiz } from '../../../components/Learning';
import { AdminPage, apiRequest, Button, confirmAction, EmptyState, FilePicker, FormField, FormModal, formatDate, MASTER_CARD, MASTER_FOCUS, masterButton, Notice, notifyError, notifySuccess, SectionCard, usePage } from '../../../components/Master';
import { formatDateTime, LoadError, Loading, ProgressBar, useFetch } from '../../../components/Performance';
import { setQuizActive } from '../../../store/themeConfigSlice';
import { LEARN, StarInput } from './shared';

type Answer = { id: number; question: number; question_text: string; answer_text: string; is_correct: boolean; correct_answer: string | null };
type Attempt = { id: number; assessment: number; attempt_number: number; score: string; is_passed: boolean; submitted_at: string | null; answers: Answer[] };
type Question = { id: number; question_text: string; question_type: string; options: string[]; marks: number };
type Task = { id: number; title: string; description: string; due_date: string; max_marks: number };
type HandIn = { id: number; assignment: number; submitted_file_url: string | null; status: string; marks_obtained: number | null; trainer_comments: string };
type Active = { type: 'lesson' | 'quiz' | 'task' | 'finish'; id: number };
const HAND_IN: Record<string, string> = { submitted: 'Handed in', late: 'Handed in late', graded: 'Graded', resubmit_requested: 'Hand in again' };
const linkButton = masterButton('outline', 'md');

/** The player address of a YouTube or Vimeo link, or null when it can only be opened */
const embedUrl = (url: string) => {
    try {
        const u = new URL(url);
        const host = u.hostname.replace(/^(www|m)\./, '');
        const parts = u.pathname.split('/').filter(Boolean);
        const id = host === 'youtu.be' ? parts[0] : host === 'youtube.com' ? u.searchParams.get('v') || (['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : '') : '';
        if (id && /^[\w-]+$/.test(id)) return `https://www.youtube-nocookie.com/embed/${id}`;
        if (host === 'vimeo.com' && /^\d+$/.test(parts[0] || '')) return `https://player.vimeo.com/video/${parts[0]}`;
    } catch {
        // not a full address
    }
    return null;
};

/** The file server does not allow being shown inside a page, so the PDF is loaded first and shown from memory */
const PdfView = ({ url, title }: { url: string; title: string }) => {
    const [src, setSrc] = useState('');
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const stop = new AbortController();
        let local = '';
        setSrc('');
        setFailed(false);
        fetch(url, { signal: stop.signal, headers: { Authorization: `Bearer ${localStorage.getItem('access_token')}` } })
            .then((r) => (r.ok ? r.blob() : Promise.reject()))
            .then((b) => setSrc((local = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })))))
            .catch(() => !stop.signal.aborted && setFailed(true));
        return () => {
            stop.abort();
            if (local) URL.revokeObjectURL(local);
        };
    }, [url]);
    if (failed) return <p className="p-6 text-sm text-slate-700">This document can’t be shown here. Open it in a new tab.</p>;
    return src ? <iframe src={src} title={title} className="h-[70vh] min-h-[420px] w-full border-0" /> : <Loading rows={4} />;
};

const LessonView = ({ lesson }: { lesson: Lesson }) => {
    const { file_url: file, external_url: link, content_type: type, title } = lesson;
    const embed = !file && link ? embedUrl(link) : null;
    const target = file || link;
    const frame = 'overflow-hidden rounded-2xl border border-slate-200 bg-slate-50';
    if (type === 'video' && file) return <video key={lesson.id} src={file} controls playsInline preload="metadata" className="max-h-[70vh] w-full rounded-2xl bg-black" aria-label={title} />;
    if (embed)
        return (
            <div className={`${frame} aspect-video`}>
                <iframe src={embed} title={title} className="h-full w-full border-0" allow="accelerometer; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />
            </div>
        );
    if (type === 'audio' && file) return <audio key={lesson.id} src={file} controls className="w-full" aria-label={title} />;
    if (type === 'pdf' && file)
        return (
            <div className="space-y-3">
                <div className={frame}>
                    <PdfView url={file} title={title} />
                </div>
                <a href={file} target="_blank" rel="noreferrer" className={linkButton}>
                    Open in a new tab
                </a>
            </div>
        );
    return (
        <div className={frame}>
            <EmptyState
                icon={<IconBook />}
                title={target ? lessonType(type) : 'Nothing to open yet'}
                description={target ? 'It opens in a new tab. Come back here when you are done.' : 'Ask your admin to add the file for this lesson.'}
                action={
                    target ? (
                        <a href={target} target="_blank" rel="noreferrer" className={masterButton('primary', 'md')}>
                            Open lesson
                        </a>
                    ) : undefined
                }
            />
        </div>
    );
};

const Result = ({ attempt }: { attempt: Attempt }) => (
    <ol className="divide-y divide-slate-100">
        {attempt.answers.map((a, i) => (
            <li key={a.id} className="py-4 first:pt-0 last:pb-0">
                <p className="whitespace-pre-line text-pretty text-sm font-bold text-slate-900">
                    {i + 1}. {a.question_text}
                </p>
                <p className={`mt-1 text-sm ${a.is_correct ? 'text-emerald-700' : 'text-rose-700'}`}>
                    <b className="font-semibold">{a.is_correct ? 'Correct' : 'Wrong'}:</b> {a.answer_text || 'No answer'}
                </p>
                {!a.is_correct && a.correct_answer && <p className="mt-0.5 text-sm text-slate-700">Right answer: {a.correct_answer}</p>}
            </li>
        ))}
    </ol>
);

const QuizView = ({ quiz, joined, attempts, onDone }: { quiz: Quiz; joined: number; attempts: Attempt[]; onDone: () => void }) => {
    const dispatch = useDispatch();
    const [questions, setQuestions] = useState<Question[] | null>(null);
    const [answers, setAnswers] = useState<Record<number, string>>({});
    const [until, setUntil] = useState(0);
    const [left, setLeft] = useState(0);
    const [busy, setBusy] = useState(false);
    const last = attempts[0];
    const passed = attempts.some((a) => a.is_passed);
    const remaining = Math.max(0, quiz.max_attempts - attempts.length);
    const running = !!questions;

    useEffect(() => {
        dispatch(setQuizActive(running));
        const warn = (e: BeforeUnloadEvent) => e.preventDefault();
        if (running) window.addEventListener('beforeunload', warn);
        return () => {
            dispatch(setQuizActive(false));
            window.removeEventListener('beforeunload', warn);
        };
    }, [running, dispatch]);

    const start = async () => {
        setBusy(true);
        try {
            const d = await apiRequest<any>(`/employee/assessment-questions/?assessment_id=${quiz.id}`);
            const rows: Question[] = Array.isArray(d) ? d : d.results || [];
            if (!rows.length) throw new Error('This quiz has no questions yet.');
            setAnswers({});
            setQuestions(rows);
            setUntil(quiz.time_limit_minutes ? Date.now() + quiz.time_limit_minutes * 60000 : 0);
            setLeft(quiz.time_limit_minutes ? quiz.time_limit_minutes * 60 : 0);
        } catch (e: any) {
            notifyError(e?.message, 'The quiz did not open');
        } finally {
            setBusy(false);
        }
    };
    const send = useCallback(
        async (timeUp: boolean) => {
            if (!questions) return;
            setBusy(true);
            try {
                const r = await apiRequest<Attempt>('/employee/assessment-attempts/', { method: 'POST', body: { assessment: quiz.id, enrollment: joined, answers: questions.map((q) => ({ question: q.id, answer: answers[q.id] || '' })) } });
                setUntil(0);
                setQuestions(null);
                if (timeUp) notifyError(`Your answers were handed in. You scored ${Math.round(Number(r.score))}%.`, 'Time is up');
                else notifySuccess(r.is_passed ? 'You passed the quiz' : 'Quiz handed in');
                onDone();
            } catch (e: any) {
                setUntil(0); // keep the answers on screen so they can be handed in again
                notifyError(e?.message, 'The quiz was not handed in');
            } finally {
                setBusy(false);
            }
        },
        [questions, answers, quiz.id, joined, onDone]
    );
    const submit = useRef(send);
    submit.current = send;
    useEffect(() => {
        if (!until) return;
        const tick = window.setInterval(() => {
            const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
            setLeft(s);
            if (!s) {
                window.clearInterval(tick);
                submit.current(true);
            }
        }, 500);
        return () => window.clearInterval(tick);
    }, [until]);

    if (questions) {
        const open = questions.filter((q) => !(answers[q.id] || '').trim()).length;
        return (
            <SectionCard title={quiz.title} description={`${questions.length - open} of ${questions.length} answered`}>
                {until > 0 && (
                    <p role="timer" className={`sticky top-20 z-10 mb-5 flex w-fit items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold tabular-nums ${left <= 60 ? 'bg-rose-100 text-rose-800' : 'bg-brand-50 text-brand-700'}`}>
                        <IconClock className="h-4 w-4" /> {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left
                    </p>
                )}
                <form
                    onSubmit={async (e) => {
                        e.preventDefault();
                        if (!open || (await confirmAction(`${plural(open, 'question')} without an answer`, 'Questions without an answer count as wrong.', 'Hand in anyway'))) send(false);
                    }}
                >
                    <ol className="space-y-8">
                        {questions.map((q, i) => {
                            const options = q.question_type === 'true_false' && !q.options?.length ? ['True', 'False'] : q.options || [];
                            const pick = (v: string) => setAnswers((a) => ({ ...a, [q.id]: v }));
                            return (
                                <li key={q.id}>
                                    {options.length ? (
                                        <fieldset>
                                            <legend className="whitespace-pre-line text-pretty text-[15px] font-bold text-slate-900">
                                                {i + 1}. {q.question_text}
                                            </legend>
                                            <div className="mt-3 grid gap-2">
                                                {options.map((o) => (
                                                    <label key={o} className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 text-[15px] ${answers[q.id] === o ? 'border-brand bg-brand-50 font-semibold text-slate-900' : 'border-slate-200 text-slate-800 hover:bg-slate-50'}`}>
                                                        <input type="radio" name={`q${q.id}`} className="form-radio h-5 w-5 shrink-0" checked={answers[q.id] === o} onChange={() => pick(o)} />
                                                        {o}
                                                    </label>
                                                ))}
                                            </div>
                                        </fieldset>
                                    ) : (
                                        <>
                                            <label htmlFor={`q${q.id}`} className="whitespace-pre-line text-pretty text-[15px] font-bold text-slate-900">
                                                {i + 1}. {q.question_text}
                                            </label>
                                            <input id={`q${q.id}`} autoComplete="off" className="form-input mt-3" value={answers[q.id] || ''} onChange={(e) => pick(e.target.value)} />
                                        </>
                                    )}
                                </li>
                            );
                        })}
                    </ol>
                    <div className="mt-8 flex flex-wrap justify-end gap-2.5 border-t border-slate-100 pt-5 max-sm:[&>button]:flex-1">
                        <Button variant="secondary" disabled={busy} onClick={async () => (await confirmAction('Leave this quiz?', 'Your answers are lost. It does not use up an attempt.', 'Leave quiz')) && (setUntil(0), setQuestions(null))}>
                            Leave quiz
                        </Button>
                        <Button type="submit" loading={busy}>
                            Hand in quiz
                        </Button>
                    </div>
                </form>
            </SectionCard>
        );
    }
    return (
        <SectionCard title={quiz.title}>
            <ul className="space-y-1.5 text-[15px] text-slate-700">
                <li>{plural(quiz.questions_count, 'question')}</li>
                <li>{quiz.pass_marks}% to pass</li>
                <li>{quiz.time_limit_minutes ? `${minutes(quiz.time_limit_minutes)}. It is handed in by itself when time is up.` : 'No time limit'}</li>
                {!passed && <li>{remaining ? `${plural(remaining, 'attempt')} left` : 'No attempts left'}</li>}
            </ul>
            {last && (
                <div className="mt-6 border-t border-slate-100 pt-5">
                    <p className="mb-4 text-lg font-extrabold text-slate-900">
                        {passed ? 'You passed' : 'Not passed yet'}
                        <span className="block text-sm font-normal text-slate-600">
                            Your last attempt scored {Math.round(Number(last.score))}%{last.submitted_at ? ` on ${formatDate(last.submitted_at)}` : ''}.
                        </span>
                    </p>
                    <Result attempt={last} />
                </div>
            )}
            {!passed && !remaining && <p className="mt-5 text-sm text-slate-700">You have used every attempt. Ask your admin to allow another one.</p>}
            {!passed && remaining > 0 && (
                <Button className="mt-6 w-full sm:w-auto" loading={busy} onClick={start}>
                    {last ? 'Try again' : 'Start quiz'}
                </Button>
            )}
        </SectionCard>
    );
};

const TaskView = ({ task, work, onDone }: { task: Task; work?: HandIn; onDone: () => void }) => {
    const [file, setFile] = useState<File | null>(null);
    const [busy, setBusy] = useState(false);
    const send = async () => {
        if (!file) return;
        const d = new FormData();
        d.append('assignment', String(task.id));
        d.append('submitted_file', file);
        setBusy(true);
        try {
            await apiRequest(`/employee/assignment-submissions/${work ? `${work.id}/` : ''}`, { method: work ? 'PATCH' : 'POST', body: d });
            notifySuccess('Work handed in');
            setFile(null);
            onDone();
        } catch (e: any) {
            notifyError(e?.message, 'The work was not handed in');
        } finally {
            setBusy(false);
        }
    };
    return (
        <SectionCard title={task.title} description={`Hand in by ${formatDateTime(task.due_date)}. Up to ${plural(task.max_marks, 'mark')}.`}>
            {task.description && <p className="mb-5 max-w-3xl whitespace-pre-line text-pretty text-[15px] text-slate-800">{task.description}</p>}
            {work && (
                <div className="mb-5 rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
                    <p className="font-bold text-slate-900">
                        {HAND_IN[work.status] || work.status}
                        {work.marks_obtained !== null && `, ${work.marks_obtained} of ${task.max_marks} marks`}
                    </p>
                    {work.trainer_comments && <p className="mt-1 whitespace-pre-line">{work.trainer_comments}</p>}
                    {work.submitted_file_url && (
                        <a href={work.submitted_file_url} target="_blank" rel="noreferrer" className="mt-2 inline-block font-bold text-brand hover:underline">
                            Open your file
                        </a>
                    )}
                </div>
            )}
            {work?.status !== 'graded' && (
                <div className="space-y-4">
                    <FilePicker id="task_file" accept="" file={file} onPick={setFile} hint={work ? 'Replaces the file you handed in' : 'The file with your work'} />
                    <Button loading={busy} disabled={!file} onClick={send}>
                        {work ? 'Replace file' : 'Hand in work'}
                    </Button>
                </div>
            )}
        </SectionCard>
    );
};

const CourseSyllabusPlayer = () => {
    const { id = '' } = useParams<{ id: string }>();
    const joined = useFetch<Enrollment | null>(`/employee/enrollments/${id}/`, null);
    const course = joined.data?.course;
    usePage(joined.data?.course_title || 'Course');
    const at = (path: string) => (course ? `/employee/${path}` : '');
    const lessons = useFetch<Lesson[]>(at(`course-contents/?course_id=${course}`), []);
    const progress = useFetch<{ content: number; is_completed: boolean }[]>(at(`lesson-progresses/?enrollment=${id}`), []);
    const allQuizzes = useFetch<Quiz[]>(at(`assessments/?course=${course}&limit=100`), []);
    const attempts = useFetch<Attempt[]>(at('assessment-attempts/'), []);
    const tasks = useFetch<Task[]>(at(`assignments/?course=${course}`), []);
    const work = useFetch<HandIn[]>(at('assignment-submissions/'), []);
    const certificate = useFetch<Certificate[]>(at(`certificates/?mine=true&course=${course}`), []);
    const review = useFetch<{ id: number }[]>(at(`course-reviews/?mine=true&course_id=${course}`), []);
    const [active, setActive] = useState<Active | null>(null);
    const [busy, setBusy] = useState(false);
    const [reviewing, setReviewing] = useState(false);
    const [form, setForm] = useState({ rating: 0, text: '' });
    const top = useRef<HTMLDivElement>(null);

    const parts = [lessons, progress, allQuizzes, attempts, tasks, work];
    const error = joined.error || parts.find((p) => p.error)?.error;
    // Reloading after an action must not blank the page, so only the first load counts
    const [ready, setReady] = useState(false);
    const loading = !course || parts.some((p) => p.loading);
    useEffect(() => {
        if (!loading) setReady(true);
    }, [loading]);

    const quizzes = allQuizzes.data.filter((q) => q.questions_count > 0);
    const done = new Set(progress.data.filter((p) => p.is_completed).map((p) => p.content));
    const lessonsDone = lessons.data.filter((l) => done.has(l.id)).length;
    const allLessons = lessonsDone === lessons.data.length;
    const passed = (q: Quiz) => attempts.data.some((a) => a.assessment === q.id && a.is_passed);
    const allPassed = quizzes.every(passed);
    const finished = lessons.data.length > 0 && allLessons && allPassed;
    const nextLesson = lessons.data.find((l) => !done.has(l.id));
    const nextQuiz = quizzes.find((q) => !passed(q));
    const following = (): Active => (nextLesson ? { type: 'lesson', id: nextLesson.id } : nextQuiz ? { type: 'quiz', id: nextQuiz.id } : { type: 'finish', id: 0 });

    useEffect(() => {
        if (ready && !active) setActive(following());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [ready]);

    const open = (a: Active) => {
        setActive(a);
        top.current?.scrollIntoView({ block: 'start' });
    };
    const lesson = active?.type === 'lesson' ? lessons.data.find((l) => l.id === active.id) : undefined;
    const quiz = active?.type === 'quiz' ? quizzes.find((q) => q.id === active.id) : undefined;
    const task = active?.type === 'task' ? tasks.data.find((t) => t.id === active.id) : undefined;

    const complete = async (l: Lesson) => {
        setBusy(true);
        try {
            await apiRequest('/employee/lesson-progresses/', { method: 'POST', body: { enrollment: Number(id), content: l.id } });
            const i = lessons.data.findIndex((x) => x.id === l.id);
            const open2 = [...lessons.data.slice(i + 1), ...lessons.data.slice(0, i)].find((x) => !done.has(x.id));
            progress.reload();
            if (!open2) {
                joined.reload();
                certificate.reload();
            }
            open(open2 ? { type: 'lesson', id: open2.id } : nextQuiz ? { type: 'quiz', id: nextQuiz.id } : { type: 'finish', id: 0 });
        } catch (e: any) {
            notifyError(e?.message, 'The lesson was not saved');
        } finally {
            setBusy(false);
        }
    };
    const afterQuiz = useCallback(() => {
        attempts.reload();
        certificate.reload();
        joined.reload();
    }, [attempts.reload, certificate.reload, joined.reload]);
    const sendReview = async () => {
        if (!form.rating) return notifyError('Choose 1 to 5 stars.', 'No rating chosen');
        setBusy(true);
        try {
            await apiRequest('/employee/course-reviews/', { method: 'POST', body: { course, rating: form.rating, review_text: form.text.trim() } });
            notifySuccess('Review posted');
            setReviewing(false);
            review.reload();
        } catch (e: any) {
            notifyError(e?.message, 'The review was not posted');
        } finally {
            setBusy(false);
        }
    };

    const back = (
        <Link to={`${LEARN}/my-learning`} className={masterButton('secondary', 'md')}>
            My courses
        </Link>
    );
    if (error || !ready)
        return (
            <AdminPage actions={back}>
                {error ? (
                    <SectionCard>
                        <LoadError
                            message={error}
                            onRetry={() => {
                                joined.reload();
                                parts.forEach((p) => p.reload());
                            }}
                        />
                    </SectionCard>
                ) : (
                    <Loading rows={5} />
                )}
            </AdminPage>
        );

    const step = (a: Active, icon: ReactNode, title: string, text: string, locked = false) => {
        const on = active?.type === a.type && active.id === a.id;
        return (
            <li key={`${a.type}${a.id}`}>
                <button type="button" disabled={locked} aria-current={on ? 'step' : undefined} onClick={() => open(a)} className={`flex min-h-[48px] w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left disabled:cursor-not-allowed ${MASTER_FOCUS} ${on ? 'bg-brand-50' : 'enabled:hover:bg-slate-50'}`}>
                    <span className="mt-0.5 shrink-0 [&_svg]:h-5 [&_svg]:w-5">{icon}</span>
                    <span className="min-w-0">
                        <span className={`block text-pretty text-sm font-semibold ${on ? 'text-brand-700' : locked ? 'text-slate-600' : 'text-slate-900'}`}>{title}</span>
                        <span className="block text-[13px] text-slate-600">{text}</span>
                    </span>
                </button>
            </li>
        );
    };
    const tick = <IconCircleCheck className="text-emerald-600" />;
    const heading = 'mb-1 mt-5 px-3 text-[13px] font-semibold text-slate-600';
    const cert = certificate.data[0];
    return (
        <AdminPage>
            <section className={`${MASTER_CARD} flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:p-6`}>
                <div className="min-w-0 flex-1">
                    <h2 className="text-pretty text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">{joined.data?.course_title}</h2>
                    <div className="mt-3 max-w-md">
                        <ProgressBar value={lessons.data.length ? (lessonsDone / lessons.data.length) * 100 : 0} label="Lessons finished" />
                        <p className="mt-1.5 text-sm text-slate-600">
                            {lessonsDone} of {plural(lessons.data.length, 'lesson')} finished
                            {quizzes.length > 0 && `, ${quizzes.filter(passed).length} of ${plural(quizzes.length, 'quiz', 'quizzes')} passed`}
                        </p>
                    </div>
                </div>
                {back}
            </section>
            <div ref={top} className="grid scroll-mt-24 items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0 space-y-4 sm:space-y-6">
                    {lesson && (
                        <SectionCard title={lesson.title} description={`${lessonType(lesson.content_type)}${lesson.duration_minutes ? `, ${minutes(lesson.duration_minutes)}` : ''}`}>
                            <LessonView lesson={lesson} />
                            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
                                <p className="text-sm text-slate-600">{done.has(lesson.id) ? 'You finished this lesson.' : 'Mark it as finished when you are done.'}</p>
                                {done.has(lesson.id) ? (
                                    <Button variant="outline" onClick={() => open(following())}>
                                        {nextLesson ? 'Next lesson' : nextQuiz ? 'Go to the quiz' : 'See your result'}
                                    </Button>
                                ) : (
                                    <Button loading={busy} onClick={() => complete(lesson)}>
                                        Mark as finished
                                    </Button>
                                )}
                            </div>
                        </SectionCard>
                    )}
                    {quiz && <QuizView key={quiz.id} quiz={quiz} joined={Number(id)} attempts={attempts.data.filter((a) => a.assessment === quiz.id)} onDone={afterQuiz} />}
                    {quiz && finished && (
                        <Button className="w-full sm:w-auto" onClick={() => open({ type: 'finish', id: 0 })}>
                            See your result
                        </Button>
                    )}
                    {task && <TaskView key={task.id} task={task} work={work.data.find((w) => w.assignment === task.id)} onDone={work.reload} />}
                    {active?.type === 'finish' &&
                        (lessons.data.length ? (
                            <SectionCard>
                                <EmptyState
                                    icon={<IconAward />}
                                    title={finished ? 'You finished this course' : 'Almost there'}
                                    description={!finished ? 'Finish every lesson and pass the quizzes to complete the course.' : cert ? 'Your certificate is ready.' : 'Your certificate is being made. Look under Certificates in a moment.'}
                                    action={
                                        finished ? (
                                            <div className="flex flex-wrap justify-center gap-2.5">
                                                {cert?.certificate_file_url && (
                                                    <a href={cert.certificate_file_url} target="_blank" rel="noreferrer" className={masterButton('primary', 'md')}>
                                                        Open certificate
                                                    </a>
                                                )}
                                                {!review.loading && !review.data.length && (
                                                    <Button
                                                        variant="outline"
                                                        onClick={() => {
                                                            setForm({ rating: 0, text: '' });
                                                            setReviewing(true);
                                                        }}
                                                    >
                                                        Review this course
                                                    </Button>
                                                )}
                                            </div>
                                        ) : undefined
                                    }
                                />
                            </SectionCard>
                        ) : (
                            <Notice tone="info" title="No lessons yet">
                                Your admin has not added lessons to this course. Come back later.
                            </Notice>
                        ))}
                </div>
                <nav aria-label="Course contents" className={`${MASTER_CARD} p-3 pb-4 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto`}>
                    <p className={`${heading} mt-2`}>Lessons</p>
                    <ol>{lessons.data.map((l, i) => step({ type: 'lesson', id: l.id }, done.has(l.id) ? tick : <IconPlayCircle className="text-slate-500" />, `${i + 1}. ${l.title}`, `${lessonType(l.content_type)}${done.has(l.id) ? ', finished' : l.duration_minutes ? `, ${minutes(l.duration_minutes)}` : ''}`))}</ol>
                    {quizzes.length > 0 && (
                        <>
                            <p className={heading}>Quizzes</p>
                            <ol>{quizzes.map((q) => step({ type: 'quiz', id: q.id }, passed(q) ? tick : allLessons ? <IconListCheck className="text-slate-500" /> : <IconLock className="text-slate-500" />, q.title, passed(q) ? 'Passed' : allLessons ? plural(q.questions_count, 'question') : 'Finish all lessons first', !allLessons))}</ol>
                        </>
                    )}
                    {tasks.data.length > 0 && (
                        <>
                            <p className={heading}>Work to hand in</p>
                            <ol>
                                {tasks.data.map((t) => {
                                    const w = work.data.find((x) => x.assignment === t.id);
                                    return step({ type: 'task', id: t.id }, w && w.status !== 'resubmit_requested' ? tick : <IconBook className="text-slate-500" />, t.title, w ? HAND_IN[w.status] || w.status : `Due ${formatDate(t.due_date)}`);
                                })}
                            </ol>
                        </>
                    )}
                    {finished && (
                        <ol className="mt-3 border-t border-slate-100 pt-3">{step({ type: 'finish', id: 0 }, <IconAward className="text-amber-600" />, 'Result and certificate', 'Course completed')}</ol>
                    )}
                </nav>
            </div>
            <FormModal open={reviewing} onClose={() => setReviewing(false)} title="Review this course" description={joined.data?.course_title} saving={busy} submitLabel="Post review" onSubmit={sendReview}>
                <div className="space-y-5">
                    <StarInput value={form.rating} onChange={(rating) => setForm({ ...form, rating })} />
                    <FormField label="Comment" htmlFor="player_review">
                        <textarea id="player_review" rows={4} className="form-textarea" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
                    </FormField>
                </div>
            </FormModal>
        </AdminPage>
    );
};

export default CourseSyllabusPlayer;
