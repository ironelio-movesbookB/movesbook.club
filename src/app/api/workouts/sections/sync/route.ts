import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(request: NextRequest) {
  try {
    // Verify authentication
    const authHeader = request.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.split(' ')[1];
    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) {
      return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }

    // Safely parse JSON with error handling
    let sections;
    try {
      const body = await request.json();
      sections = body.sections;
    } catch (parseError) {
      console.error('❌ Error parsing request body:', parseError);
      return NextResponse.json({ 
        error: 'Invalid request body', 
        details: parseError instanceof Error ? parseError.message : 'Unable to parse JSON'
      }, { status: 400 });
    }
    
    // Handle fallback admin - accept but don't save
    if (decoded.userId === 'admin') {
      return NextResponse.json({
        success: true,
        sections: sections || [],
        message: 'Admin sections accepted (not persisted to database)'
      });
    }

    if (!Array.isArray(sections)) {
      return NextResponse.json({ error: 'Sections must be an array' }, { status: 400 });
    }

    // Handle fallback admin (userId === 'admin') - not allowed to sync sections
    if (decoded.userId === 'admin') {
      return NextResponse.json({ error: 'Fallback admin cannot sync sections. Please use a real user account.' }, { status: 403 });
    }

    // Verify user exists in database
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true }
    });

    if (!user) {
      console.error(`❌ User ${decoded.userId} not found in database`);
      return NextResponse.json({ error: 'User not found' }, { status: 401 });
    }

    console.log(`🔄 Syncing ${sections.length} workout sections for user ${decoded.userId}`);
    console.log('📋 Sections with order:', sections.map((s: any) => ({ 
      name: s.title || s.name, 
      order: s.order 
    })));

    // Get existing sections from database
    const existingSections = await prisma.workoutSection.findMany({
      where: { userId: decoded.userId }
    });

    const existingIds = new Set(existingSections.map(s => s.id));
    const incomingIds = new Set(sections.map((s: any) => s.id).filter((id: string) => id && !id.startsWith('temp_')));

    // 1. Soft-archive or hard-delete sections no longer in the incoming list.
    //    Never hard-delete sections that are already used by moveframes —
    //    plan history must keep those terms (no data gaps).
    const sectionsToRemove = existingSections.filter(s => !incomingIds.has(s.id));
    const retainedBecauseUsed: string[] = [];
    if (sectionsToRemove.length > 0) {
      const usage = await prisma.moveframe.groupBy({
        by: ['sectionId'],
        where: { sectionId: { in: sectionsToRemove.map((s) => s.id) } },
        _count: { _all: true },
      });
      const usedIds = new Set(usage.filter((u) => u._count._all > 0).map((u) => u.sectionId));

      const safeToDelete = sectionsToRemove.filter((s) => !usedIds.has(s.id));
      const usedToArchive = sectionsToRemove.filter((s) => usedIds.has(s.id));

      if (safeToDelete.length > 0) {
        await prisma.workoutSection.deleteMany({
          where: {
            id: { in: safeToDelete.map((s) => s.id) },
            userId: decoded.userId,
          },
        });
        console.log(`🗑️  Deleted ${safeToDelete.length} unused workout sections`);
      }
      if (usedToArchive.length > 0) {
        await prisma.workoutSection.updateMany({
          where: {
            id: { in: usedToArchive.map((s) => s.id) },
            userId: decoded.userId,
          },
          data: { archived: true },
        });
        for (const s of usedToArchive) retainedBecauseUsed.push(s.name);
        console.log(
          `🔒 Archived ${usedToArchive.length} section(s) still used in workout plans:`,
          retainedBecauseUsed
        );
      }
    }

    // Re-activate any previously archived section that is being restored to the list
    const reactivateIds = sections
      .map((s: any) => s.id)
      .filter((id: string) => id && !id.startsWith('temp_') && existingIds.has(id));
    if (reactivateIds.length > 0) {
      await prisma.workoutSection.updateMany({
        where: { id: { in: reactivateIds }, userId: decoded.userId, archived: true },
        data: { archived: false },
      });
    }

    // 2. Update or create sections
    for (let i = 0; i < sections.length; i++) {
      const section = sections[i];
      const sectionName = section.title || section.name;
      if (!sectionName || typeof sectionName !== 'string' || sectionName.trim() === '') {
        console.warn('⚠️ Skipping section with missing or invalid name:', section);
        continue;
      }

      const sectionBase = {
        userId: decoded.userId,
        name: sectionName.trim(),
        code: section.code && typeof section.code === 'string' && section.code.length <= 5 ? section.code.trim() : null,
        description: section.description && typeof section.description === 'string' ? section.description : '',
        color: section.color && typeof section.color === 'string' ? section.color : '#3b82f6',
        displayOrder: section.order !== undefined ? section.order : i // Use order from client or index
      };

      const translationPatch: {
        descriptionTranslations?: string | null;
        nameTranslations?: string | null;
      } = {};

      if (section.descriptionByLanguage !== undefined && section.descriptionByLanguage !== null) {
        const descByLang = section.descriptionByLanguage;
        let descriptionTranslations: string | null = null;
        if (descByLang && typeof descByLang === 'object') {
          const cleaned: Record<string, string> = {};
          for (const [k, v] of Object.entries(descByLang)) {
            if (typeof v === 'string' && v.trim()) cleaned[k] = v.trim().slice(0, 2000);
          }
          if (Object.keys(cleaned).length > 0) descriptionTranslations = JSON.stringify(cleaned);
        }
        translationPatch.descriptionTranslations = descriptionTranslations;
      }

      if (section.titleByLanguage !== undefined && section.titleByLanguage !== null) {
        const titlesByLang = section.titleByLanguage;
        let nameTranslations: string | null = null;
        if (titlesByLang && typeof titlesByLang === 'object') {
          const cleaned: Record<string, string> = {};
          for (const [k, v] of Object.entries(titlesByLang)) {
            if (typeof v === 'string' && v.trim()) cleaned[k] = v.trim().slice(0, 255);
          }
          if (Object.keys(cleaned).length > 0) nameTranslations = JSON.stringify(cleaned);
        }
        translationPatch.nameTranslations = nameTranslations;
      }

      const sectionData = { ...sectionBase, ...translationPatch, archived: false };

      // If section has an ID and it exists in database, update it
      if (section.id && existingIds.has(section.id)) {
        await prisma.workoutSection.update({
          where: { id: section.id },
          data: sectionData
        });
        console.log(`✏️  Updated workout section: ${sectionData.name} (Code: ${sectionData.code || 'N/A'}, order: ${sectionData.displayOrder})`);
      } 
      // Otherwise, create a new section
      else {
        await prisma.workoutSection.create({
          data: sectionData
        });
        console.log(`➕ Created new workout section: ${sectionData.name} (Code: ${sectionData.code || 'N/A'}, order: ${sectionData.displayOrder})`);
      }
    }

    // Fetch updated active list (hide archived-but-still-referenced sections from Personal Tools)
    const updatedSections = await prisma.workoutSection.findMany({
      where: { userId: decoded.userId, archived: false },
      orderBy: { displayOrder: 'asc' }
    });

    console.log(`✅ Sync complete. Total workout sections: ${updatedSections.length}`);

    return NextResponse.json({ 
      success: true,
      sections: updatedSections,
      retainedBecauseUsed,
      message:
        retainedBecauseUsed.length > 0
          ? `Kept ${retainedBecauseUsed.length} section(s) still used in workout plans so history is not broken.`
          : undefined,
    });

  } catch (error) {
    console.error('❌ Error syncing workout sections:', error);
    const errorDetails = error instanceof Error 
      ? { message: error.message, stack: error.stack, name: error.name }
      : { message: 'Unknown error', error: String(error) };
    console.error('❌ Error details:', JSON.stringify(errorDetails, null, 2));
    return NextResponse.json(
      { error: 'Failed to sync workout sections', details: errorDetails },
      { status: 500 }
    );
  }
}

