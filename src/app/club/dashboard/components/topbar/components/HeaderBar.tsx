"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    Bell,
    BookmarkPlus,
    FileText,
    Heart,
    Home,
    Info,
    List,
    MessageCircle,
    PlayCircle
} from "lucide-react";
import MubAddCurrentPageModal from "@/components/mub/MubAddCurrentPageModal";


type HeaderBarProps = {
    /** Unread chat messages of the logged-in user ("497 msg(s)" in PHP). */
    unreadCount: number;
};


/** HELP toolbar (PHP specific_head): current URL, unread messages, "FAQs of the Page". */
export default function HeaderBar({
    unreadCount
}: HeaderBarProps) {
    const pathname = usePathname() || '/';
    const faqHref = `/faqs/current-page?url=${encodeURIComponent(pathname)}`;
    const [mubTarget, setMubTarget] = useState<{ url: string; name: string } | null>(null);

    /** "Put in MUB": current URL (with query) and a suggested button name. */
    const openPutInMub = () => {
        const url = `${window.location.pathname}${window.location.search}`;
        const heading = (document.querySelector('main h1') ?? document.querySelector('h1'))?.textContent?.trim();
        const lastSegment = pathname.split('/').filter(Boolean).pop() ?? '';
        const fallback = lastSegment.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        setMubTarget({ url, name: heading || fallback });
    };

    return (
        <div className="h-[120px] w-full bg-[#eeeeee] border-b border-gray-400 flex items-center justify-between px-4 z-10">
            <div className="flex items-center gap-3">
                <div className="w-[55px] h-[70px] flex items-center justify-center">
                    🕘
                </div>
                <div className="flex flex-col gap-2">
                    <div className="h-[40px] w-[220px] bg-[#b8bbd2] rounded pl-3 pr-1 flex items-center gap-1 text-blue-900 text-[14px]">
                        <span className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-ellipsis" title={pathname}>
                            {pathname}
                        </span>
                        <button
                            type="button"
                            onClick={openPutInMub}
                            title="Put this page in MUB"
                            aria-label="Put this page in MUB"
                            className="shrink-0 rounded p-1 text-red-700 hover:bg-white/60"
                        >
                            <BookmarkPlus size={20} />
                        </button>
                    </div>
                    <div className="flex gap-2">
                        <div className="h-[28px] px-3 bg-green-600 text-white rounded flex items-center text-[12px]">
                            2026-12-31 Current
                        </div>
                        <div className="h-[28px] px-3 bg-white rounded border border-gray-300 text-blue-700 flex items-center text-[12px]">
                            {unreadCount} msg(s)
                        </div>
                    </div>
                </div>
            </div>

            <Link
                href={faqHref}
                target="_blank"
                rel="noopener noreferrer"
                title="Open the FAQs of the current page"
                className="h-[78px] w-[155px] bg-[#75a9d8] hover:bg-[#6598c7] text-white rounded text-[14px] flex items-center justify-center text-center px-2"
            >
                FAQs of the Page
            </Link>

            <div className="h-[62px] px-3 bg-[#eeeeee] border border-gray-500 rounded-lg flex items-center gap-3">
                {/* PHP specific_head: fa-comment-o → Notifies from the club staff */}
                <Link
                    href="/users/clubnotification"
                    title="Notifies from the club staff"
                    className="text-gray-800 hover:text-teal-800"
                    aria-label="Notifies from the club staff"
                >
                    <MessageCircle size={23} />
                </Link>
                {/* PHP specific_head: fa-bell → Notifies from Movesbook */}
                <Link
                    href="/users/notification/all/all/movesbook"
                    title="Notifies from Movesbook"
                    className="text-gray-800 hover:text-teal-800"
                    aria-label="Notifies from Movesbook"
                >
                    <Bell size={22} />
                </Link>
                <Info size={22} className="text-blue-500" />
                <PlayCircle size={32} className="text-red-600" />
                <List size={25} />
                <FileText size={22} />

                <div className="h-[35px] border-l border-gray-400" />
                <Heart size={25} />
                <Heart size={22} />
                <Home size={25} />
                <Info size={22} className="text-blue-500" />
                <FileText size={22} />
            </div>

            <MubAddCurrentPageModal
                open={mubTarget !== null}
                onClose={() => setMubTarget(null)}
                url={mubTarget?.url ?? pathname}
                suggestedName={mubTarget?.name ?? ''}
            />
        </div>
    );
}