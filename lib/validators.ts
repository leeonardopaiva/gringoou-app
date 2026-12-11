import '@/lib/zod-messages';
import { isValidPhone } from '@/lib/forms/phone';
import {
  BusinessStatus,
  BannerType,
  EventStatus,
  MarketplaceCondition,
  SuggestionCategory,
  SuggestionStatus,
  UserRole,
  VisibilityScope,
} from '@prisma/client';
import { z } from 'zod';
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, USERNAME_PATTERN, isReservedUsername } from '@/lib/username';
import { isValidHttpUrl, normalizeHttpUrlInput } from '@/lib/url';

const emptyToUndefined = (value: string) => {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const optionalString = z.string().transform(emptyToUndefined).optional();
const optionalPhone = optionalString.refine((value) => !value || isValidPhone(value), {
  message: 'Informe um telefone válido, com DDD ou código do país.',
});
const optionalEmail = z
  .string()
  .transform(emptyToUndefined)
  .optional()
  .refine((value) => !value || z.string().email().safeParse(value).success, {
    message: 'Use um email valido',
  });

export const optionalUrl = z
  .string()
  .optional()
  .transform((value) => (typeof value === 'string' ? normalizeHttpUrlInput(value) : undefined))
  .transform((value) => (typeof value === 'string' ? emptyToUndefined(value) : undefined))
  .refine((value) => !value || isValidHttpUrl(value), {
    message: 'Use a valid URL starting with http:// or https://',
  });

const requiredUrl = z
  .string()
  .transform(normalizeHttpUrlInput)
  .refine((value) => value.length > 0, {
    message: 'Informe uma URL valida',
  })
  .refine((value) => isValidHttpUrl(value), {
    message: 'Use uma URL valida iniciando com http:// ou https://',
  });

export const optionalUrlArray = z
  .array(z.string())
  .max(12, 'Use no máximo 12 imagens na galeria')
  .transform((values) =>
    Array.from(
      new Set(
        values
          .map((value) => normalizeHttpUrlInput(value))
          .map((value) => emptyToUndefined(value))
          .filter((value): value is string => Boolean(value)),
      ),
    ),
  )
  .refine((values) => values.every((value) => isValidHttpUrl(value)), {
    message: 'Use URLs validas para a galeria iniciando com http:// ou https://',
  })
  .default([]);

const optionalDate = z
  .string()
  .trim()
  .transform(emptyToUndefined)
  .optional()
  .refine((value) => !value || !Number.isNaN(new Date(value).getTime()), {
    message: 'Use uma data valida.',
  });

const isValidPhoneContact = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 && /^[+\d\s().-]+$/.test(value);
};

const optionalContact = z
  .string()
  .optional()
  .transform((value) => (typeof value === 'string' ? emptyToUndefined(value) : undefined))
  .transform((value) => {
    if (!value || isValidPhoneContact(value)) return value;
    return normalizeHttpUrlInput(value);
  })
  .refine((value) => !value || isValidPhoneContact(value) || isValidHttpUrl(value), {
    message: 'Informe um telefone válido ou uma URL iniciando com http:// ou https://',
  });

const profileGalleryUrls = optionalUrlArray.refine((values) => values.length <= 8, {
  message: 'Use no máximo 8 imagens na galeria do perfil',
});

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN_LENGTH, 'Use ao menos 3 caracteres para seu nome público')
  .max(USERNAME_MAX_LENGTH, `Use no máximo ${USERNAME_MAX_LENGTH} caracteres`)
  .regex(USERNAME_PATTERN, 'Use apenas letras minúsculas, números e hífens')
  .refine((value) => !isReservedUsername(value), {
    message: 'Esse nome está reservado pela plataforma',
  });

export const onboardingSchema = z.object({
  name: z.string().trim().min(2).max(80),
  username: usernameSchema,
  email: z.string().email().optional(),
  phone: optionalPhone,
  regionKey: z.string().trim().min(2, 'Selecione uma região valida'),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'], {
    message: 'Selecione uma opção de gênero',
  }),
  age: z.coerce.number().int().min(18, 'Você deve ter pelo menos 18 anos').max(120, 'Informe uma idade valida'),
  timeAbroad: z.enum(
    ['LESS_THAN_ONE_YEAR', 'ONE_TO_THREE_YEARS', 'THREE_TO_FIVE_YEARS', 'MORE_THAN_FIVE_YEARS'],
    { message: 'Selecione há quanto tempo você está no exterior' },
  ),
  birthCity: z.string().trim().min(2, 'Informe sua cidade natal').max(100),
  referralUsername: z
    .string()
    .trim()
    .nullish()
    .transform((value) => {
      const normalized = value?.trim();
      return normalized ? normalized : undefined;
    }),
});

export const jobSchema = z.object({
  title: z.string().trim().min(3).max(120),
  company: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(5000),
  employmentType: z.string().trim().min(2).max(60),
  locationLabel: z.string().trim().min(2).max(160),
  countryCode: z.string().trim().length(2).transform((value) => value.toUpperCase()).default('US'),
  regionKey: z.string().trim().min(2).max(80).optional(),
  salary: optionalString,
  contactUrl: optionalContact,
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray.refine((values) => values.length <= 6, { message: 'Adicione no máximo 6 fotos.' }),
  businessId: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
});

export const housingSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(5000),
  propertyType: z.string().trim().min(2).max(60),
  locationLabel: z.string().trim().min(2).max(160),
  regionKey: z.string().trim().min(2).max(80).optional(),
  price: z.string().trim().min(1).max(80),
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray.refine((values) => values.length <= 6, { message: 'Adicione no máximo 6 fotos.' }),
  contactUrl: optionalContact,
  isActive: z.boolean().optional(),
});

export const updateRegionSchema = z.object({
  regionKey: z.string().trim().min(2, 'Selecione uma região valida'),
});

export const updateProfileImageSchema = z.object({
  image: optionalUrl,
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  username: usernameSchema,
  email: optionalEmail,
  phone: optionalPhone,
  gender: z.enum(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']).optional(),
  age: z.coerce.number().int().min(18).max(120).optional(),
  timeAbroad: z.enum(
    ['LESS_THAN_ONE_YEAR', 'ONE_TO_THREE_YEARS', 'THREE_TO_FIVE_YEARS', 'MORE_THAN_FIVE_YEARS'],
  ).optional(),
  birthCity: z.string().trim().min(2).max(100).optional(),
  bio: z
    .string()
    .trim()
    .max(220, 'Use no máximo 220 caracteres na apresentação.')
    .nullish()
    .transform((value) => {
      const normalized = value?.trim();
      return normalized ? normalized : undefined;
    }),
  coverImageUrl: optionalUrl,
  galleryUrls: profileGalleryUrls,
  interests: z
    .array(z.string().trim().min(2).max(40))
    .max(8, 'Use no máximo 8 interesses')
    .transform((values) =>
      Array.from(
        new Set(
          values
            .map((value) => value.trim())
            .filter(Boolean),
        ),
      ),
    )
    .default([]),
});

export const requestEmailChangeSchema = z.object({
  email: z.string().trim().email('Use um email valido'),
});

export const updateBusinessMediaSchema = z.object({
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray,
});

export const updateEventMediaSchema = z.object({
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray,
});

const regionKeySchema = z
  .string()
  .trim()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífens');

export const adminRegionSchema = z.object({
  key: regionKeySchema.optional(),
  label: z.string().trim().min(3).max(80),
  city: z.string().trim().min(2).max(60),
  state: z.string().trim().min(2).max(40),
  // País da região (ISO 3166-1 alfa-2): US, CA, PT... Define em que país a comunidade fica.
  countryCode: z
    .string()
    .trim()
    .length(2, 'Informe o país da região (2 letras, ex.: US, CA, PT).')
    .regex(/^[A-Za-z]{2}$/, 'Informe o país da região (2 letras, ex.: US, CA, PT).')
    .transform((value) => value.toUpperCase())
    .default('US'),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  aliases: z.array(z.string().trim().min(2).max(60)).max(20).default([]),
  isActive: z.boolean().default(true),
});

export const adminBannerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  imageUrl: requiredUrl,
  type: z.nativeEnum(BannerType).default(BannerType.LINK),
  targetUrl: optionalUrl,
  regionKey: z.string().trim().transform(emptyToUndefined).optional(),
  isActive: z.boolean().default(true),
  startsAt: optionalDate,
  endsAt: optionalDate,
}).superRefine((data, context) => {
  if (data.type === BannerType.LINK && !data.targetUrl) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['targetUrl'],
      message: 'Informe o link de destino para banners do tipo link.',
    });
  }

  if (data.startsAt && data.endsAt && new Date(data.endsAt) <= new Date(data.startsAt)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['endsAt'],
      message: 'A data final deve ser posterior a data inicial.',
    });
  }
});

const visibilitySettingsSchema = z
  .object({
    visibilityScope: z.nativeEnum(VisibilityScope).default(VisibilityScope.USER_REGION),
    visibilityRegionKey: z.string().trim().transform(emptyToUndefined).nullish(),
  })
  .superRefine((data, context) => {
    if (data.visibilityScope === VisibilityScope.SPECIFIC_REGION && !data.visibilityRegionKey) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['visibilityRegionKey'],
        message: 'Selecione uma região para a visibilidade específica.',
      });
    }
  });

export const businessSchema = z.object({
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(40),
  description: z.string().trim().min(10).max(600),
  address: z.string().trim().min(5).max(140),
  regionKey: z.string().trim().min(2, 'Selecione uma região valida'),
  phone: optionalPhone,
  whatsapp: optionalPhone,
  website: optionalUrl,
  instagram: optionalString,
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray,
});

export const eventSchema = z.object({
  title: z.string().trim().min(4).max(100),
  description: z.string().trim().min(10).max(700),
  venueName: z.string().trim().min(3).max(100),
  category: z.string().trim().min(2).max(60).default('Outros'),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime().optional(),
  regionKey: z.string().trim().min(2, 'Selecione uma região valida'),
  businessId: z.string().trim().min(1).optional(),
  externalUrl: optionalUrl,
  imageUrl: optionalUrl,
  galleryUrls: optionalUrlArray,
});

export const adminBusinessSchema = businessSchema.merge(visibilitySettingsSchema).extend({
  status: z.nativeEnum(BusinessStatus),
});

export const adminEventSchema = eventSchema.merge(visibilitySettingsSchema).extend({
  status: z.nativeEnum(EventStatus),
});

export const adminUserSchema = z.object({
  name: z.string().trim().min(2).max(80),
  username: usernameSchema,
  email: optionalEmail,
  phone: optionalPhone,
  image: optionalUrl,
  role: z.nativeEnum(UserRole),
  regionKey: z.string().trim().min(2, 'Selecione uma região valida'),
  onboardingCompleted: z.boolean().default(true),
});

export const communityPostSchema = z.object({
  content: z.string().trim().min(5).max(600, 'Use no máximo 600 caracteres'),
  imageUrl: optionalUrl,
  externalUrl: optionalUrl,
  personaMode: z.enum(['personal', 'professional']).default('personal'),
  businessId: z.string().trim().min(1).optional(),
  groupId: z.string().trim().min(1).optional(),
});

export const commentSchema = z.object({
  content: z.string().trim().min(2).max(420),
});

export const suggestionSchema = z.object({
  category: z.nativeEnum(SuggestionCategory),
  message: z.string().trim().min(8, 'Descreva melhor a sua sugestão').max(600),
  title: z.string().trim().max(120).optional(),
  module: z.string().trim().max(40).optional(),
  /** Só enviado quando a pessoa autoriza: rota (sem parâmetros) e o id do último erro capturado. */
  context: z.object({ path: z.string().max(200).regex(/^\/[^?#]*$/), errorEventId: z.string().regex(/^[0-9a-f]{32}$/).optional() }).optional(),
});

export const friendRequestCreateSchema = z
  .object({
    recipientId: z.string().trim().min(1).optional(),
    username: z.string().trim().min(1).optional(),
  })
  .refine((value) => Boolean(value.recipientId || value.username), {
    message: 'Informe o perfil que deseja adicionar.',
  });

export const friendRequestDecisionSchema = z.object({
  action: z.enum(['accept', 'decline']),
});

export const communityGroupSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome do grupo').max(80),
  description: z
    .string()
    .trim()
    .max(360, 'Use no máximo 360 caracteres na descrição.')
    .nullish()
    .transform((value) => {
      const normalized = value?.trim();
      return normalized ? normalized : undefined;
    }),
  category: z
    .string()
    .trim()
    .max(40, 'Use no máximo 40 caracteres na categoria.')
    .nullish()
    .transform((value) => {
      const normalized = value?.trim();
      return normalized ? normalized : undefined;
    }),
  regionKey: z
    .string()
    .trim()
    .nullish()
    .transform((value) => {
      const normalized = value?.trim();
      return normalized ? normalized : undefined;
    }),
  imageUrl: optionalUrl,
  coverImageUrl: optionalUrl,
  countryCode: z.string().trim().length(2).transform((value) => value.toUpperCase()).default('US'),
  isPublic: z.boolean().default(true),
});

export const eventUpdateSchema = eventSchema.partial().extend({
  endsAt: z.string().datetime().nullable().optional(),
  externalUrl: optionalUrl.nullable(),
  imageUrl: optionalUrl.nullable(),
});

export const communityGroupMemberActionSchema = z.object({
  action: z.enum(['approve', 'block', 'remove', 'promote', 'demote']),
});

export const adminSuggestionSchema = z.object({
  status: z.nativeEnum(SuggestionStatus),
});

export const businessReviewSchema = z.object({
  action: z.enum(['approve', 'reject', 'suspend']),
});

export const eventReviewSchema = z.object({
  action: z.enum(['approve', 'reject', 'cancel']),
});

export const postReviewSchema = z.object({
  action: z.enum(['approve', 'remove']),
});

export const starRatingSchema = z.object({
  stars: z.coerce.number().int().min(1).max(5),
});

export const analyticsEventSchema = z.object({
  type: z.enum(['disabled_feature_click', 'banner_click', 'banner_registration', 'search_query']),
  targetType: z.enum(['feature', 'banner', 'search']),
  targetKey: z.string().trim().min(2).max(80),
  label: z.string().trim().min(2).max(120),
  sourcePath: z.string().trim().max(160).optional(),
  sourceSection: z.string().trim().max(80).optional(),
  regionKey: z.string().trim().max(80).optional(),
  utm: z
    .object({
      utm_source: z.string().trim().max(100).optional(),
      utm_medium: z.string().trim().max(100).optional(),
      utm_campaign: z.string().trim().max(100).optional(),
      utm_content: z.string().trim().max(100).optional(),
      utm_term: z.string().trim().max(100).optional(),
    })
    .strict()
    .optional(),
});

export const marketplaceItemSchema = z.object({
  title: z.string().trim().min(3, 'Informe um título com ao menos 3 caracteres').max(120),
  description: z.string().trim().min(10, 'Descreva melhor o anúncio').max(4000),
  category: z.string().trim().min(2, 'Selecione uma categoria').max(60),
  priceCents: z.coerce.number().int().min(0).max(100_000_000).nullable().optional(),
  isFree: z.boolean().default(false),
  condition: z.nativeEnum(MarketplaceCondition, { message: 'Selecione a condição do item' }),
  regionKey: z.string().trim().min(2, 'Selecione uma região valida'),
  locationLabel: z.string().trim().max(160).optional(),
  imageUrl: optionalUrl.nullable(),
  galleryUrls: optionalUrlArray,
  latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
  longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
});

export const marketplaceCreateSchema = marketplaceItemSchema.refine(
  (value) => !value.isFree || value.priceCents == null || value.priceCents === 0,
  {
    message: 'Itens gratuitos não devem ter preço.',
    path: ['priceCents'],
  },
);

export const marketplaceUpdateSchema = marketplaceItemSchema.partial().extend({
  status: z
    .enum(['PENDING_REVIEW', 'ACTIVE', 'SOLD', 'UNAVAILABLE', 'REMOVED'])
    .optional(),
});
