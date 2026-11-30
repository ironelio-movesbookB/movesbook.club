import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const rawLang = searchParams.get('language');

    if (!rawLang) {
      return NextResponse.json(
        { success: false, error: 'Language parameter required' },
        { status: 400 }
      );
    }

    const language = rawLang.toLowerCase().trim().split('-')[0] || 'en';

    const loadRow = async (lang: string) => {
      const defaults = await prisma.toolsDefaults.findUnique({
        where: { language: lang },
      });
      if (!defaults) return null;
      try {
        return JSON.parse(defaults.data);
      } catch {
        return null;
      }
    };

    let toolsData = await loadRow(language);
    let usedLanguage = language;
    let usedEnglishFallback = false;

    if (!toolsData && language !== 'en') {
      toolsData = await loadRow('en');
      if (toolsData) {
        usedLanguage = 'en';
        usedEnglishFallback = true;
      }
    }

    if (toolsData) {
      console.log(
        `✅ Loaded tools defaults from database for language: ${usedLanguage}` +
          (usedEnglishFallback ? ` (fallback from ${language})` : '')
      );

      return NextResponse.json({
        success: true,
        toolsData,
        language: usedLanguage,
        requestedLanguage: language,
        usedEnglishFallback,
      });
    }

    console.log(`ℹ️ No defaults found in database for language: ${language}`);

    return NextResponse.json(
      {
        success: false,
        error: 'No defaults found for this language',
        toolsData: null,
      },
      { status: 404 }
    );
  } catch (error) {
    console.error('Error loading tools defaults:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}
