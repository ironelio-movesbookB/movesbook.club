"use client";

import { Menu, Settings, ChevronDown } from "lucide-react";


type TopBarActionsProps = {
    onGeneralSettings: () => void;
    onHelpInfo: () => void;
};


export default function TopBarActions({
    onGeneralSettings,
    onHelpInfo
}: TopBarActionsProps) {

    return (
        <div className="flex flex-nowrap items-center gap-2">
            <button type="button" className="shrink-0 text-gray-600">
                <Menu size={24} />
            </button>
            <button
                type="button"
                onClick={onHelpInfo}
                className="h-[28px] shrink-0 whitespace-nowrap px-3 bg-white border border-gray-300 rounded-sm text-[13px]"
            >
                ❓ Help Info
            </button>
            <button type="button" onClick={onGeneralSettings} className="shrink-0 text-gray-500">
                <Settings size={22} />
            </button>
            <button
                type="button"
                className="h-[28px] shrink-0 whitespace-nowrap px-3 bg-[#333333] text-white rounded-sm text-[13px] flex items-center gap-1"
            >
                Insert data
                <ChevronDown size={14} className="shrink-0" />
            </button>
            <button
                type="button"
                className="h-[28px] shrink-0 whitespace-nowrap px-3 bg-white border border-gray-300 rounded-sm text-[13px] flex items-center gap-1"
            >
                Archive data
                <ChevronDown size={14} className="shrink-0" />
            </button>
        </div>
    );
}