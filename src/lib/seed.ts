import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicClasses,
  departments,
  institutionConfig,
} from '../db/schema.ts';

let catalogSeeded = false;

export async function ensureBaseCatalogSeeded(): Promise<void> {
  if (catalogSeeded) return;
  try {
    const [deptCount] = await db.select({ total: count() }).from(departments);
    if ((deptCount?.total ?? 0) === 0) {
      const insertedDepts = await db
        .insert(departments)
        .values([
          {
            name: 'Computer Science & Engineering',
            code: 'CSE',
            description: 'Algorithms, systems architecture, software engineering, and data science.',
            isActive: true,
          },
          {
            name: 'Electronics & Communication',
            code: 'ECE',
            description: 'Embedded systems, VLSI, digital signal processing, and communications.',
            isActive: true,
          },
          {
            name: 'Applied Mathematics & Computing',
            code: 'AMC',
            description: 'Discrete mathematics, linear algebra, optimization, and scientific computing.',
            isActive: true,
          },
          {
            name: 'Electrical and Electronic Engineering',
            code: 'EEE',
            description: 'Power systems, control engineering, analog and digital electronics, and machines.',
            isActive: true,
          },
        ])
        .returning();

      const cse = insertedDepts.find((d) => d.code === 'CSE');
      const ece = insertedDepts.find((d) => d.code === 'ECE');
      const amc = insertedDepts.find((d) => d.code === 'AMC');
      const eee = insertedDepts.find((d) => d.code === 'EEE');

      const classesToInsert: Array<{
        name: string;
        code: string;
        departmentId: number;
        semester: number;
        academicYear: string;
      }> = [];

      if (cse) {
        classesToInsert.push(
          { name: 'CSE Sem 4 — Section A', code: 'CSE-4A', departmentId: cse.id, semester: 4, academicYear: '2026-27' },
          { name: 'CSE Sem 6 — Section A', code: 'CSE-6A', departmentId: cse.id, semester: 6, academicYear: '2026-27' },
        );
      }
      if (ece) {
        classesToInsert.push({
          name: 'ECE Sem 4 — Section A',
          code: 'ECE-4A',
          departmentId: ece.id,
          semester: 4,
          academicYear: '2026-27',
        });
      }
      if (amc) {
        classesToInsert.push({
          name: 'AMC Sem 2 — Section A',
          code: 'AMC-2A',
          departmentId: amc.id,
          semester: 2,
          academicYear: '2026-27',
        });
      }
      if (eee) {
        classesToInsert.push({
          name: 'EEE Sem 4 — Section A',
          code: 'EEE-4A',
          departmentId: eee.id,
          semester: 4,
          academicYear: '2026-27',
        });
      }

      if (classesToInsert.length > 0) {
        await db.insert(academicClasses).values(classesToInsert).onConflictDoNothing();
      }
    }

    const [cfgCount] = await db.select({ total: count() }).from(institutionConfig);
    if ((cfgCount?.total ?? 0) === 0) {
      await db.insert(institutionConfig).values({
        institutionName: 'RoutineX Academic Institute',
        currentAcademicYear: '2026-27',
        currentAcademicWeek: 12,
        requireEmailVerification: false,
        workingDays: [1, 2, 3, 4, 5, 6],
      });
    }

    catalogSeeded = true;
  } catch (error) {
    console.error('Base catalog seed check failed:', error);
  }
}
