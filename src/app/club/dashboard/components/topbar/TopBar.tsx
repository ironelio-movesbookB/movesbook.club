"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Settings, Menu, MessageSquare, User } from "lucide-react";

import useTopBarSettings from "./hooks/useTopBarSettings";
import { useChatUnreadCount } from "@/hooks/useChatUnreadCount";
import ChatUnreadBadge from "@/components/chat/ChatUnreadBadge";
import ChatPrivacySettingsButton from "@/components/chat/ChatPrivacySettingsButton";
import ClubAdminMenuDropdown from "@/components/club/topbar/ClubAdminMenuDropdown";
import { writeClubWorkspaceTab } from "@/lib/club/clubWorkspaceTab";
import { useClubWorkspace } from "@/contexts/ClubWorkspaceContext";
import {
    MEMBER_OVERVIEW_TOGGLE,
    readMemberOverviewOpen,
    writeMemberOverviewOpen,
} from "@/lib/club/memberOverviewVisibility";

import CustomizeMenu from "./components/CustomizeMenu";
import GeneralSettingsMenu from "./components/GeneralSettingsMenu";
import SortingMenu from "./components/SortingMenu";
import CheckboxWindow from "./components/CheckboxWindow";
import HorizontalItemsBar from "./components/HorizontalItemsBar";
import ToastContainer from "./components/ToastContainer";
import HeaderBar from "./components/HeaderBar";

type TopBarProps = {
    onChatPanelClick?: () => void;
};

export default function TopBar({ onChatPanelClick }: TopBarProps) {
    const router = useRouter();
    const pathname = usePathname();
    const workspace = useClubWorkspace();
    const onMemberOverview = Boolean(pathname?.startsWith("/club/member-overview"));
    const [overviewOpen, setOverviewOpen] = useState(true);

    useEffect(() => {
        setOverviewOpen(readMemberOverviewOpen());
        const onToggle = () => setOverviewOpen(readMemberOverviewOpen());
        window.addEventListener(MEMBER_OVERVIEW_TOGGLE, onToggle);
        return () => window.removeEventListener(MEMBER_OVERVIEW_TOGGLE, onToggle);
    }, []);

    const {
        menuData,
        activeSubMenu,
        checkedItems,
        showSettingsMenu,
        showSortingMenu,
        showGeneralSettingsMenu,
        showItems,
        checkboxWindowState,
        setCheckboxWindowState,
        toasts,
        toggleSettings,
        toggleGeneralSettings,
        openSubMenu,
        handleMainMenuItemClick,
        handleCheckboxChange,
        handleSave,
        handleCancel,
        handleReset,
        swapItem,
        removeToast,
        showHelpInfo,
        toggleHelpInfo,
    } = useTopBarSettings();

    const { unreadCount } = useChatUnreadCount();

    const itemsContainerRef = useRef<HTMLDivElement>(null);

    const scrollItems = (
        direction: "left" | "right"
    ) => {
        if (!itemsContainerRef.current) {
            return;
        }

        const container = itemsContainerRef.current;
        const scrollAmount = 200;

        if (direction === "left") {
            container.scrollLeft = Math.max(
                0,
                container.scrollLeft - scrollAmount
            );
        } else {
            const maxScroll =
                container.scrollWidth -
                container.clientWidth;

            container.scrollLeft = Math.min(
                maxScroll,
                container.scrollLeft + scrollAmount
            );
        }
    };

    const visibleItems =
        showItems
            ? menuData[showItems].items
            : [];

    return (
        <div className="relative z-20 w-full shrink-0">
            {/* Main TopBar — single row; scroll horizontally if the central frame is narrow */}
            {/* overflow-visible so Insert/Archive menus are not clipped; portal also escapes parents */}
            <div className="relative flex h-[44px] w-full flex-nowrap items-center gap-2 overflow-visible border-b border-gray-400 bg-[#eeeeee] px-3">
                <button type="button" className="shrink-0 text-gray-600">
                    <Menu size={24} />
                </button>
                <button
                    type="button"
                    onClick={toggleHelpInfo}
                    className="h-[28px] shrink-0 whitespace-nowrap px-3 bg-white border border-gray-300 rounded-sm text-[13px]"
                >
                    ❓ Help Info
                </button>
                <button
                    type="button"
                    onClick={toggleGeneralSettings}
                    className="shrink-0 text-gray-500 hover:text-gray-700"
                >
                    <Settings size={22} />
                </button>
                {/* On Member Overview the panel tabs own Insert / Archive — hide duplicates here. */}
                {!onMemberOverview ? (
                    <>
                        <ClubAdminMenuDropdown
                            variant="insert"
                            tone="dark"
                            memberId={workspace.selectedMember?.memberId}
                        />
                        <ClubAdminMenuDropdown variant="archive" tone="light" />
                    </>
                ) : null}
                <button
                    type="button"
                    onClick={() => {
                        writeClubWorkspaceTab('my-entity');
                        if (!onMemberOverview) {
                            writeMemberOverviewOpen(true);
                            router.push('/club/member-overview');
                            return;
                        }
                        writeMemberOverviewOpen(!overviewOpen);
                    }}
                    className={`h-[28px] shrink-0 whitespace-nowrap px-3 rounded-sm text-[13px] flex items-center gap-1 ${
                        onMemberOverview && overviewOpen
                            ? 'bg-black text-white'
                            : 'bg-white border border-gray-300 hover:bg-gray-50'
                    }`}
                >
                    <User size={14} className="shrink-0" />
                    Member Overview
                </button>

                <div className="ml-auto flex shrink-0 items-center gap-2">
                    <button
                        type="button"
                        onClick={() => onChatPanelClick?.()}
                        className="h-[28px] shrink-0 whitespace-nowrap px-3 bg-white border border-gray-300 rounded-sm text-[13px] font-medium text-gray-800 hover:bg-gray-100 flex items-center gap-2"
                    >
                        <MessageSquare size={14} className="shrink-0" />
                        Chat panel
                        <ChatUnreadBadge count={unreadCount} />
                    </button>
                    <ChatPrivacySettingsButton className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-sm border border-gray-300 bg-white text-gray-500 hover:bg-gray-100 hover:text-gray-700" />

                    <button
                        type="button"
                        onClick={() => handleMainMenuItemClick("newPosts")}
                        className="h-[28px] shrink-0 whitespace-nowrap px-4 bg-black text-white rounded-sm text-[13px] hover:bg-gray-800"
                    >
                        New Post
                    </button>

                    <button
                        type="button"
                        onClick={() => handleMainMenuItemClick("myPosts")}
                        className="h-[28px] shrink-0 whitespace-nowrap px-4 bg-white border border-gray-300 rounded-sm text-[13px] hover:bg-gray-50"
                    >
                        My Posts
                    </button>

                    <div className="relative shrink-0">
                        <button
                            type="button"
                            onClick={toggleSettings}
                            className="h-[28px] w-[28px] bg-white border border-gray-300 rounded-full flex items-center justify-center"
                        >
                            <Settings size={16} className="text-gray-500" />
                        </button>

                        <CustomizeMenu
                            isOpen={showSettingsMenu}
                            onOpenSubMenu={openSubMenu}
                        />

                        <SortingMenu
                            isOpen={showSortingMenu}
                            activeSubMenu={activeSubMenu}
                            menuData={menuData}
                            checkedItems={checkedItems}
                            onCheckboxChange={handleCheckboxChange}
                            onSwapItem={swapItem}
                            onSave={handleSave}
                            onCancel={handleCancel}
                            onReset={handleReset}
                            onClose={handleCancel}
                        />
                    </div>
                </div>
            </div>

            {/* General Settings Menu (positioned absolutely) */}
            <GeneralSettingsMenu
                isOpen={showGeneralSettingsMenu}
            />

            {/* Checkbox Window Modal */}
            <CheckboxWindow
                isOpen={checkboxWindowState.isOpen}
                itemIndex={checkboxWindowState.itemIndex}
                activeSubMenu={activeSubMenu}
                menuData={menuData}
                checkedItems={checkedItems}
                onToggle={() => {
                    if (checkboxWindowState.itemIndex >= 0) {
                        handleCheckboxChange(
                            checkboxWindowState.itemIndex
                        );
                    }
                }}
                onClose={() => {
                    setCheckboxWindowState({
                        isOpen: false,
                        itemIndex: -1
                    });
                }}
                onToggleClose={() => {
                    if (checkboxWindowState.itemIndex >= 0) {
                        handleCheckboxChange(
                            checkboxWindowState.itemIndex
                        );
                    }
                    setCheckboxWindowState({
                        isOpen: false,
                        itemIndex: -1
                    });
                }}
            />

            {/* Horizontal Items Bar - appears when New Post or My Post is clicked */}
            <HorizontalItemsBar
                visible={!!showItems}
                items={visibleItems}
                onScroll={scrollItems}
                containerRef={itemsContainerRef}
            />

            {/* HeaderBar shown below HorizontalItemsBar when Help Info is clicked */}
            {showHelpInfo && (
                <HeaderBar unreadCount={unreadCount} />
            )}

            {/* Toast Notifications */}
            <ToastContainer
                toasts={toasts}
                onRemove={removeToast}
            />
        </div>
    );
}