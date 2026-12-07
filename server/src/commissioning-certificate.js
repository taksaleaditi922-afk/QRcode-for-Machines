import { z } from 'zod';

const text = maximum => z.string().trim().max(maximum).default('');
const answer = z.enum(['yes', 'no']);
const voltage = maximum => z.union([z.number(), z.string().trim().min(1)]).pipe(z.coerce.number().finite().min(0).max(maximum));
const signature = z.array(z.array(z.tuple([z.number().finite().min(0).max(1), z.number().finite().min(0).max(1)])).min(2).max(250)).max(28).default([]);

const certificateSchema = z.object({
  certificateDate: z.string().date(),
  commissioningTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a commissioning time.'),
  partNumber: text(120),
  manufacturingNumber: text(120),
  softwareVersion: text(120),
  phase: z.enum(['1', '3']),
  supplyVoltage: voltage(1000),
  neutralEarthVoltage: voltage(1000),
  phaseEarthVoltage: z.preprocess(value => value === '' ? undefined : value, voltage(1000).optional()),
  upsInstalled: answer,
  trainingGiven: answer,
  faqExplained: answer,
  maintenanceTechnician: text(160),
  manualsTechnician: text(160),
  customerSigner: z.string().trim().max(160).optional(),
  engineerSignature: signature,
  customerSignature: signature,
  hardcopy: z.string().regex(/^[a-f0-9]{24}-[a-f0-9-]{36}\.(jpg|png|webp)$/).optional()
});

export function commissioningCertificate(input) {
  if (input == null) throw Object.assign(new Error('Complete the installation and commissioning certificate.'), { status: 422 });
  const parsed = certificateSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw Object.assign(new Error('Certificate ' + issue.path[0] + ' — ' + issue.message), { status: 422 });
  }
  return parsed.data;
}
