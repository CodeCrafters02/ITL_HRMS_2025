import { useEffect, useState } from 'react';
import { MasterModal, ModalBody } from '../../components/Master';

export type LearningCornerPreviewMedia = {
    id: number | null;
    url: string;
    media_type: 'image' | 'video' | 'document';
    filename: string;
};

export type LearningCornerPreviewResource = {
    id: number;
    title: string;
    description?: string | null;
    links?: { title: string; url: string }[] | null;
    media?: LearningCornerPreviewMedia[];
};

export type LearningCornerLinkRow = { title: string; url: string };

/** Drops empty URL rows (e.g. accidental "Add link") and only keeps safe http(s) URLs. */
export function sanitizeLearningCornerLinks(links: LearningCornerLinkRow[] | null | undefined): LearningCornerLinkRow[] {
    if (!Array.isArray(links)) return [];
    const out: LearningCornerLinkRow[] = [];
    for (const row of links) {
        const raw = (row?.url ?? '').trim();
        if (!raw) continue;
        let url = raw;
        if (!/^https?:\/\//i.test(url)) {
            if (/^[a-z]+:/i.test(url)) continue;
            url = `https://${url}`;
        }
        try {
            const u = new URL(url);
            if (u.protocol !== 'http:' && u.protocol !== 'https:') continue;
        } catch {
            continue;
        }
        out.push({ title: (row?.title ?? '').trim(), url });
    }
    return out;
}


interface Props {
    resource: LearningCornerPreviewResource | null;
    onClose: () => void;
}

const ROUND = 'absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-xl font-bold text-slate-800 shadow-lg hover:bg-white focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/40';

/** Everything in a learning resource: images, videos, documents and links. */
export default function LearningCornerDetailModal({ resource, onClose }: Props) {
    const [index, setIndex] = useState(0);
    useEffect(() => setIndex(0), [resource?.id]);

    const of = (type: LearningCornerPreviewMedia['media_type']) => (resource?.media || []).filter((m) => m.media_type === type);
    const images = of('image');
    const videos = of('video');
    const documents = of('document');
    const links = sanitizeLearningCornerLinks(resource?.links);
    const image = images[index];

    return (
        <MasterModal open={!!resource} onClose={onClose} dismissible size="xl" title={resource?.title || ''}>
            <ModalBody>
                <div className="space-y-7">
                    {image && (
                        <div>
                            <div className="relative overflow-hidden rounded-2xl bg-slate-100">
                                <img src={image.url} alt={image.filename || `Image ${index + 1}`} className="mx-auto max-h-[60vh] w-full object-contain" />
                                {images.length > 1 && (
                                    <>
                                        <button type="button" aria-label="Previous image" className={`${ROUND} left-3`} onClick={() => setIndex((index + images.length - 1) % images.length)}>
                                            ‹
                                        </button>
                                        <button type="button" aria-label="Next image" className={`${ROUND} right-3`} onClick={() => setIndex((index + 1) % images.length)}>
                                            ›
                                        </button>
                                    </>
                                )}
                            </div>
                            {images.length > 1 && (
                                <p className="mt-2 text-center text-[13px] text-slate-500">
                                    Image {index + 1} of {images.length}
                                </p>
                            )}
                        </div>
                    )}
                    {resource?.description && <p className="max-w-prose whitespace-pre-wrap text-[15px] leading-relaxed text-slate-700">{resource.description}</p>}
                    {videos.map((v) => (
                        <figure key={v.id ?? v.url}>
                            <video src={v.url} controls preload="metadata" className="max-h-[60vh] w-full rounded-2xl bg-black" />
                            <figcaption className="mt-2 text-[13px] text-slate-500">{v.filename}</figcaption>
                        </figure>
                    ))}
                    <LinkList title="Documents" items={documents.map((d) => ({ title: d.filename || 'Open document', url: d.url }))} />
                    <LinkList title="Links" items={links} />
                    {!images.length && !videos.length && !documents.length && !links.length && !resource?.description && <p className="py-10 text-center text-sm text-slate-500">Nothing has been added to this resource yet.</p>}
                </div>
            </ModalBody>
        </MasterModal>
    );
}

const LinkList = ({ title, items }: { title: string; items: LearningCornerLinkRow[] }) =>
    items.length ? (
        <section>
            <h3 className="mb-2 font-bold text-slate-900">{title}</h3>
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                {items.map((l, i) => (
                    <li key={`${l.url}-${i}`}>
                        <a href={l.url} target="_blank" rel="noreferrer noopener" className="block break-words px-4 py-3 text-sm font-semibold text-brand hover:underline">
                            {l.title || l.url}
                        </a>
                    </li>
                ))}
            </ul>
        </section>
    ) : null;
